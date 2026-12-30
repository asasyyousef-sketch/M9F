import express from "express";
import path from "path";
import fs from "fs";
import os from "os";
import http from "http";
import https from "https";
import net from "net";
import crypto from "crypto";
import { spawn, execSync, execFile } from "child_process";
import { promisify } from "util";
const execFileAsync = promisify(execFile);
import { createServer as createViteServer } from "vite";
import { fileURLToPath } from "url";
import multer from "multer";
import { pipeline } from "stream";
import JSZip from "jszip";
import { initialFolders, initialCards } from "./src/data/seed";
import { getSupabase, SUPABASE_SQL_SCHEMA } from "./src/supabaseClient";
import { formatSubtitleTrackProtocol } from "./src/utils/subtitleNaming";
import { GoogleGenAI, Type } from "@google/genai";
import { authMiddleware, registerAuthRoutes, loadUsers, syncUsersWithSupabase } from "./serverAuth";
import { registerWritingDuelRoutes, attachWritingDuelWebSocket } from "./serverWritingDuel";
import { registerReelsRoutes } from "./serverReels";
import { registerAsrRoutes } from "./serverAsr";
import { supertonic3Manager } from "./supertonic3Service";

// ─── Crash & Unhandled Rejection Immunity ───────────────────────────────────────
// Prevents server crashes from remote sockets (e.g. Gradio / Python / Whisper server disconnecting mid-stream)
process.on("uncaughtException", (err: any) => {
  const code = err?.code || "";
  const msg = err?.message || String(err);
  if (
    code === "UND_ERR_SOCKET" ||
    code === "ECONNRESET" ||
    code === "EPIPE" ||
    code === "ETIMEDOUT" ||
    msg.includes("terminated") ||
    msg.includes("other side closed") ||
    msg.includes("aborted")
  ) {
    console.warn("[Network Stream Warning (Non-Fatal)] Remote socket closed or aborted:", msg);
    return;
  }
  console.error("[Uncaught Exception]", err);
});

process.on("unhandledRejection", (reason: any) => {
  const msg = reason?.message || String(reason);
  if (
    msg.includes("terminated") ||
    msg.includes("other side closed") ||
    msg.includes("UND_ERR_SOCKET") ||
    msg.includes("aborted")
  ) {
    console.warn("[Unhandled Rejection Warning (Non-Fatal)] Connection dropped by remote server:", msg);
    return;
  }
  console.error("[Unhandled Rejection]", reason);
});

function extractRateLimitHeaders(headers: Headers): Record<string, string> {
  const result: Record<string, string> = {};
  try {
    headers.forEach((value, key) => {
      const k = key.toLowerCase();
      if (
        k.includes("ratelimit") ||
        k.includes("quota") ||
        k.includes("limit") ||
        k.includes("remaining") ||
        k.includes("reset") ||
        k.includes("requests") ||
        k.includes("tokens")
      ) {
        result[key] = value;
      }
    });
  } catch (e) {
    console.error("Error extracting rate limit headers:", e);
  }
  return result;
}

// Global cache for actual intercepted rate limits of AI providers
const globalRateLimitsCache = {
  gemini: null as any,
  groq: null as any,
  lastUpdated: null as string | null
};

function formatStrictModelError(err: any, modelName: string): { status: number; message: string } {
  let raw = err?.message || (typeof err === "string" ? err : JSON.stringify(err || {})) || "";
  // Extract readable inner message if Gemini/Groq returned a JSON error payload string
  if (raw.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.error?.message) {
        raw = parsed.error.message;
      } else if (parsed?.message) {
        raw = parsed.message;
      }
    } catch {}
  }
  const lower = raw.toLowerCase();
  const label = modelName || "الموديل المحدد";

  if (
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("try again later")
  ) {
    return {
      status: 503,
      message: `خوادم الموديل (${label}) مزدحمة حالياً (503). جرّب موديلاً آخر أو أعد المحاولة بعد قليل.`
    };
  }

  if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests")
  ) {
    return {
      status: 429,
      message: `تم تجاوز حصة الطلبات للموديل (${label}) حالياً (429): ${raw}`
    };
  }

  if (
    lower.includes("404") ||
    lower.includes("not_found") ||
    lower.includes("not found") ||
    lower.includes("is not supported") ||
    lower.includes("deprecated")
  ) {
    return {
      status: 400,
      message: `الموديل (${label}) غير متوفر أو غير مدعوم حالياً (${raw}). يرجى اختيار موديل آخر.`
    };
  }

  if (
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("api_key_invalid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission_denied") ||
    lower.includes("api key")
  ) {
    return {
      status: 401,
      message: `مفتاح API غير صالح أو يفتقر للصلاحية للموديل (${label}): ${raw}`
    };
  }

  if (
    lower.includes("fetch failed") ||
    lower.includes("econnrefused") ||
    lower.includes("etimedout") ||
    lower.includes("timeout") ||
    lower.includes("aborted") ||
    lower.includes("network")
  ) {
    return {
      status: 504,
      message: `تعذر الاتصال بخادم المزوّد للموديل (${label}): ${raw}`
    };
  }

  return {
    status: 500,
    message: `خطأ من الموديل (${label}): ${raw || "فشل غير متوقع من الخادم"}`
  };
}


// Detect base directory path safely for both ESM (development) and CommonJS (bundled production) environments
let resolvedDirname = process.cwd();

try {
  // ESM environment detection (like tsx in local development)
  if (typeof import.meta !== "undefined" && import.meta.url) {
    resolvedDirname = path.dirname(fileURLToPath(import.meta.url));
  } else if (typeof __dirname !== "undefined") {
    // CommonJS environment detection (like the compiled dist/server.cjs bundle on Railway)
    resolvedDirname = __dirname;
  }
} catch (e) {
  // Safe fallback to current working directory
  resolvedDirname = process.cwd();
}

interface UsageLog {
  timestamp: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  provider: string;
}

function loadUsageLogs(): UsageLog[] {
  try {
    const filePath = path.join(process.cwd(), "ai_usage_logs.json");
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, "utf-8").trim();
      if (!data) {
        return [];
      }
      try {
        return JSON.parse(data);
      } catch (parseErr) {
        // Heal corrupt file
        try {
          fs.writeFileSync(filePath, "[]", "utf-8");
        } catch (writeErr) {
          // ignore write errors here
        }
        return [];
      }
    }
  } catch (e) {
    console.error("Failed to load usage logs due to read error:", e);
  }
  return [];
}

function saveUsageLogs(logs: UsageLog[]) {
  try {
    const filePath = path.join(process.cwd(), "ai_usage_logs.json");
    fs.writeFileSync(filePath, JSON.stringify(logs, null, 2), "utf-8");
  } catch (e) {
    console.error("Failed to save usage logs:", e);
  }
}

function addUsageLog(promptTokens: number, completionTokens: number, totalTokens: number, provider: string) {
  try {
    const logs = loadUsageLogs();
    logs.push({
      timestamp: new Date().toISOString(),
      promptTokens: promptTokens || 0,
      completionTokens: completionTokens || 0,
      totalTokens: totalTokens || 0,
      provider
    });
    // Keep logs within 24 hours + some buffer
    const cutoff = Date.now() - 48 * 60 * 60 * 1000;
    const filtered = logs.filter(l => new Date(l.timestamp).getTime() > cutoff);
    saveUsageLogs(filtered);
  } catch (e) {
    console.error("Failed to add usage log:", e);
  }
}

function getSlidingWindowStatus() {
  try {
    const logs = loadUsageLogs();
    const now = Date.now();
    const oneDayAgo = now - 24 * 60 * 60 * 1000;
    
    // Filter logs in the last 24 hours
    const activeLogs = logs.filter(l => new Date(l.timestamp).getTime() >= oneDayAgo);
    
    let totalTokens24h = 0;
    let totalRequests24h = 0;
    for (const log of activeLogs) {
      totalTokens24h += (log.totalTokens || 0);
      totalRequests24h += 1;
    }
    
    const tokenLimit = 100000;
    const requestLimit = 1000;
    
    const isBlocked = totalTokens24h >= tokenLimit || totalRequests24h >= requestLimit;
    
    let resetInSeconds = 0;
    if (isBlocked && activeLogs.length > 0) {
      const oldestTimestamp = new Date(activeLogs[0].timestamp).getTime();
      const timePassedSinceOldest = now - oldestTimestamp;
      resetInSeconds = Math.max(0, Math.ceil((24 * 60 * 60 * 1000 - timePassedSinceOldest) / 1000));
    }
    
    let resetInFormatted = "";
    if (resetInSeconds > 0) {
      const hours = Math.floor(resetInSeconds / 3600);
      const minutes = Math.floor((resetInSeconds % 3600) / 60);
      const seconds = resetInSeconds % 60;
      if (hours > 0) {
        resetInFormatted = `${hours}h${minutes}m`;
      } else if (minutes > 0) {
        resetInFormatted = `${minutes}m${seconds}s`;
      } else {
        resetInFormatted = `${seconds}s`;
      }
    } else {
      resetInFormatted = "0s";
    }
    
    return {
      totalTokens24h,
      totalRequests24h,
      tokenLimit,
      requestLimit,
      isBlocked,
      resetInSeconds,
      resetInFormatted,
      activeLogs
    };
  } catch (e) {
    console.error("Error calculating sliding window status:", e);
    return {
      totalTokens24h: 0,
      totalRequests24h: 0,
      tokenLimit: 100000,
      requestLimit: 1000,
      isBlocked: false,
      resetInSeconds: 0,
      resetInFormatted: "0s",
      activeLogs: []
    };
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "10mb" }));

  // Enable CORS middleware for absolute localhost:3000 calls from custom frontend ports
  app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Headers", "*");
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    if (req.method === "OPTIONS") {
      return res.sendStatus(200);
    }
    next();
  });

  const DB_PATH = path.join(process.cwd(), "db.json");
  const OLD_DB_PATH = path.join(process.cwd(), "src", "data", "db.json");

  // Mount Auth Middleware & Register Auth Routes
  app.use(authMiddleware);
  registerAuthRoutes(app, DB_PATH, (adminId: string) => {
    // Crucial rule: First account always inherits and links all current original data
    try {
      if (fs.existsSync(DB_PATH)) {
        const fileContent = fs.readFileSync(DB_PATH, "utf-8");
        const parsed = JSON.parse(fileContent);
        parsed.folders = (parsed.folders || []).map((f: any) => ({ ...f, userId: adminId }));
        parsed.cards = (parsed.cards || []).map((c: any) => ({ ...c, userId: adminId }));
        parsed.transcripts = (parsed.transcripts || []).map((t: any) => ({ ...t, userId: adminId }));
        fs.writeFileSync(DB_PATH, JSON.stringify(parsed, null, 2), "utf-8");
        console.log(`⚡ [Auth Setup] Successfully linked ${parsed.folders.length} folders and ${parsed.cards.length} cards to primary admin (${adminId})`);
      }
    } catch (e) {
      console.error("Failed to link existing data to primary admin:", e);
    }
  });

  // Migrate old db.json if it exists
  if (!fs.existsSync(DB_PATH) && fs.existsSync(OLD_DB_PATH)) {
    try {
      fs.copyFileSync(OLD_DB_PATH, DB_PATH);
      console.log("⚡ [Data Migration] Migrated src/data/db.json to root db.json successfully!");
    } catch (err) {
      console.error("❌ [Data Migration Failure]", err);
    }
  }

  // Ensure data directory exists (just in case)
  const dataDir = path.dirname(DB_PATH);
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  // Attempt background sync of users from Supabase on startup
  syncUsersWithSupabase(DB_PATH).catch((e) => {
    console.warn("[Server Startup] Background Supabase user sync notice:", e.message || e);
  });

  // Initialize DB with seed data if empty
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(
      DB_PATH,
      JSON.stringify({ folders: initialFolders, cards: initialCards }, null, 2),
      "utf-8"
    );
  }

  // Print SQL schema helper on startup if Supabase is active
  const startSupabase = getSupabase();
  if (startSupabase) {
    console.log("\n==================================================");
    console.log("⚡ SUPABASE INTEGRATION IS ACTIVE!");
    console.log("Please copy-paste the following SQL script into your Supabase SQL Editor to set up tables:\n");
    console.log(SUPABASE_SQL_SCHEMA.trim());
    console.log("==================================================\n");
  } else {
    console.log("\n💡 Supabase is running in local fallback mode (default placeholders are set). To enable real-time cloud sync, replace the placeholders in /.env with your real Supabase credentials!\n");
  }

  // ==========================================
  // 🎬 MEDIA PLAYER STORAGE & API ROUTES (Audio & Video)
  // ==========================================
  const MEDIA_DIR = path.join(process.cwd(), "uploads", "media");
  const MEDIA_COVERS_DIR = path.join(process.cwd(), "uploads", "media_covers");
  const CHARACTER_AVATARS_DIR = path.join(process.cwd(), "uploads", "character_avatars");
  const BOOKS_DIR = path.join(process.cwd(), "uploads", "books");
  const MEDIA_META_PATH = path.join(process.cwd(), "media_files.json");
  const MEDIA_FOLDERS_PATH = path.join(process.cwd(), "media_folders.json");
  const MEDIA_CHARACTERS_PATH = path.join(process.cwd(), "media_characters.json");
  const BOOKS_META_PATH = path.join(process.cwd(), "books.json");

  if (!fs.existsSync(MEDIA_DIR)) {
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
  }
  if (!fs.existsSync(MEDIA_COVERS_DIR)) {
    fs.mkdirSync(MEDIA_COVERS_DIR, { recursive: true });
  }
  if (!fs.existsSync(CHARACTER_AVATARS_DIR)) {
    fs.mkdirSync(CHARACTER_AVATARS_DIR, { recursive: true });
  }
  if (!fs.existsSync(BOOKS_DIR)) {
    try {
      fs.mkdirSync(BOOKS_DIR, { recursive: true });
    } catch (e) {}
  }

  function unlinkMediaCoverIfLocal(urlPath?: string) {
    if (!urlPath || typeof urlPath !== "string") return;
    const prefix = "/uploads/media_covers/";
    if (!urlPath.startsWith(prefix)) return;
    const safeName = path.basename(urlPath.slice(prefix.length).split("?")[0]);
    if (!safeName) return;
    const targetPath = path.join(MEDIA_COVERS_DIR, safeName);
    if (targetPath.startsWith(path.resolve(MEDIA_COVERS_DIR)) && fs.existsSync(targetPath)) {
      try {
        fs.unlinkSync(targetPath);
      } catch (e) {}
    }
  }

  function unlinkCharacterAvatarIfLocal(urlPath?: string) {
    if (!urlPath || typeof urlPath !== "string") return;
    const prefix = "/uploads/character_avatars/";
    if (!urlPath.startsWith(prefix)) return;
    const safeName = path.basename(urlPath.slice(prefix.length).split("?")[0]);
    if (!safeName) return;
    const targetPath = path.join(CHARACTER_AVATARS_DIR, safeName);
    if (targetPath.startsWith(path.resolve(CHARACTER_AVATARS_DIR)) && fs.existsSync(targetPath)) {
      try {
        fs.unlinkSync(targetPath);
      } catch (e) {}
    }
  }

  interface ServerMediaCharacter {
    id: string;
    name: string;
    avatarUrl: string;
    gender?: "male" | "female";
    createdAt: string;
    updatedAt?: string;
  }

  function loadMediaCharacters(): ServerMediaCharacter[] {
    try {
      if (fs.existsSync(MEDIA_CHARACTERS_PATH)) {
        const raw = fs.readFileSync(MEDIA_CHARACTERS_PATH, "utf-8").trim();
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return parsed.filter((c) => c && typeof c.id === "string" && typeof c.name === "string" && typeof c.avatarUrl === "string");
          }
        }
      }
    } catch (e) {
      console.error("Error reading media_characters.json:", e);
    }
    return [];
  }

  function saveMediaCharacters(chars: ServerMediaCharacter[]) {
    try {
      fs.writeFileSync(MEDIA_CHARACTERS_PATH, JSON.stringify(chars, null, 2), "utf-8");
    } catch (e) {
      console.error("Error saving media_characters.json:", e);
    }
  }

  interface ServerSubtitleCue {
    id: string;
    startTime: number;
    endTime: number;
    text: string;
    characterId?: string;
    characterName?: string;
    characterAvatarUrl?: string;
  }

  interface ServerSubtitleTrack {
    id: string;
    label: string;
    language?: string;
    cues: ServerSubtitleCue[];
    source?: "uploaded" | "ai" | "manual" | "transcribe";
    uploadedAt?: string;
  }

  function normalizeServerSubtitleCues(rawCues: ServerSubtitleCue[]): ServerSubtitleCue[] {
    if (!Array.isArray(rawCues) || rawCues.length === 0) return [];
    const sanitized = rawCues
      .map((c, idx) => {
        const start = Math.max(0, Number.isFinite(c.startTime) ? c.startTime : 0);
        const rawEnd = Number.isFinite(c.endTime) ? c.endTime : start + 3;
        const end = rawEnd > start ? rawEnd : start + 0.5;
        const normalized: ServerSubtitleCue & { _origIdx: number } = {
          id: c.id || `cue-${idx + 1}`,
          startTime: start,
          endTime: end,
          text: (c.text || "").trim(),
          _origIdx: idx
        };
        if (typeof c.characterId === "string" && c.characterId.trim()) {
          normalized.characterId = c.characterId.trim();
        }
        if (typeof c.characterName === "string" && c.characterName.trim()) {
          normalized.characterName = c.characterName.trim();
        }
        if (typeof c.characterAvatarUrl === "string" && c.characterAvatarUrl.trim()) {
          normalized.characterAvatarUrl = c.characterAvatarUrl.trim();
        }
        return normalized;
      })
      .filter((c) => c.text.length > 0);

    sanitized.sort((a, b) => {
      const diff = a.startTime - b.startTime;
      if (Math.abs(diff) > 0.0001) return diff;
      return a._origIdx - b._origIdx;
    });

    const result: ServerSubtitleCue[] = sanitized.map(({ _origIdx, ...cue }) => cue);
    for (let i = 0; i < result.length - 1; i++) {
      const cur = result[i];
      const next = result[i + 1];
      if (next.startTime <= cur.startTime) {
        next.startTime = Math.round((cur.startTime + 0.05) * 1000) / 1000;
        if (next.endTime <= next.startTime) {
          next.endTime = Math.round((next.startTime + 0.25) * 1000) / 1000;
        }
      }
      if (cur.endTime > next.startTime) {
        const gap = next.startTime - cur.startTime;
        cur.endTime = gap > 0.03
          ? Math.round((next.startTime - 0.01) * 1000) / 1000
          : next.startTime;
      }
    }
    return result;
  }

  interface ServerMediaFolder {
    id: string;
    name: string;
    color?: string;
    createdAt: string;
    parentId?: string | null;
    userId?: string;
  }

  interface ServerMediaFoldersData {
    folders: ServerMediaFolder[];
    fileFolderMap: Record<string, string>;
  }

  function loadMediaFoldersData(): ServerMediaFoldersData {
    try {
      if (fs.existsSync(MEDIA_FOLDERS_PATH)) {
        const raw = fs.readFileSync(MEDIA_FOLDERS_PATH, "utf-8").trim();
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return { folders: parsed, fileFolderMap: {} };
          } else if (parsed && typeof parsed === "object") {
            return {
              folders: Array.isArray(parsed.folders) ? parsed.folders : [],
              fileFolderMap: parsed.fileFolderMap && typeof parsed.fileFolderMap === "object" ? parsed.fileFolderMap : {}
            };
          }
        }
      }
    } catch (e) {
      console.error("Error reading media_folders.json:", e);
    }
    return { folders: [], fileFolderMap: {} };
  }

  function saveMediaFoldersData(data: ServerMediaFoldersData) {
    try {
      fs.writeFileSync(MEDIA_FOLDERS_PATH, JSON.stringify(data, null, 2), "utf-8");
    } catch (e) {
      console.error("Error saving media_folders.json:", e);
    }
  }

  interface ServerMediaFile {
    id: string;
    filename: string;
    originalName: string;
    title: string;
    size: number;
    mimeType: string;
    type: "video" | "audio";
    uploadedAt: string;
    url: string;
    thumbnailUrl?: string;
    author?: string;
    description?: string;
    duration?: number;
    subtitles?: ServerSubtitleTrack[];
    primaryTrackId?: string;
    secondaryTrackId?: string;
    showDualSubtitles?: boolean;
    folderId?: string;
    userId?: string;
  }

  function loadMediaMeta(): ServerMediaFile[] {
    try {
      if (fs.existsSync(MEDIA_META_PATH)) {
        const raw = fs.readFileSync(MEDIA_META_PATH, "utf-8").trim();
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            let dirty = false;
            const seenIds = new Set<string>();
            const seenFilenames = new Set<string>();

            // Every media item MUST physically exist in MEDIA_DIR on local disk, not be a book track, and have unique id & filename
            const valid = parsed.filter((item: ServerMediaFile) => {
              if (!item || !item.filename) return false;
              const isBookEntry =
                (typeof item.id === "string" && item.id.startsWith("book-media-")) ||
                (typeof item.url === "string" && item.url.includes("/uploads/books/")) ||
                Boolean((item as any).isBookMedia) ||
                (item.size === 0 && typeof item.id === "string" && !item.id.startsWith("media-"));
              if (isBookEntry) {
                dirty = true;
                return false;
              }
              if (seenIds.has(item.id) || seenFilenames.has(item.filename)) {
                dirty = true;
                return false;
              }
              const filePath = path.join(MEDIA_DIR, item.filename);
              const exists = fs.existsSync(filePath);
              if (!exists) {
                dirty = true;
                return false;
              }
              seenIds.add(item.id);
              seenFilenames.add(item.filename);
              // Ensure its url points to local stream, cancelling external streaming
              if (!item.url || item.url.startsWith("http://") || item.url.startsWith("https://")) {
                item.url = `/api/media/stream/${encodeURIComponent(item.filename)}`;
                dirty = true;
              }
              return true;
            });
            if (dirty) {
              saveMediaMeta(valid);
            }
            return valid;
          }
        }
      }
    } catch (e) {
      console.error("Error reading media_files.json:", e);
    }
    return [];
  }

  function saveMediaMeta(list: ServerMediaFile[]) {
    try {
      fs.writeFileSync(MEDIA_META_PATH, JSON.stringify(list, null, 2), "utf-8");
    } catch (e) {
      console.error("Error saving media_files.json:", e);
    }
  }

  const mediaStorage = multer.diskStorage({
    destination: (req, file, cb) => {
      if (!fs.existsSync(MEDIA_DIR)) {
        fs.mkdirSync(MEDIA_DIR, { recursive: true });
      }
      cb(null, MEDIA_DIR);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || "";
      const rawBase = path.basename(file.originalname, ext);
      const safeBase = rawBase.replace(/[^\w\u0600-\u06FF\s-]/g, "_").trim().slice(0, 60) || "media";
      const unique = Date.now() + "-" + Math.round(Math.random() * 1e6);
      cb(null, `${safeBase}-${unique}${ext}`);
    }
  });

  const mediaUpload = multer({
    storage: mediaStorage,
    limits: { fileSize: 1024 * 1024 * 1024 } // 1GB max per file
  });

  // Serve static files in /uploads/media and /uploads/media_covers
  app.use("/uploads/media", express.static(MEDIA_DIR, {
    setHeaders: (res) => {
      res.setHeader("Accept-Ranges", "bytes");
    }
  }));
  app.use("/uploads/media_covers", express.static(MEDIA_COVERS_DIR, {
    setHeaders: (res) => {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    }
  }));
  app.use("/uploads/character_avatars", express.static(CHARACTER_AVATARS_DIR, {
    setHeaders: (res) => {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    }
  }));

  // Helper to extract user for media & folder operations
  // Note: Media player is completely public for everyone ("عام للجميع"). No login required!
  function getMediaAuthUser(req: any) {
    const currentUser = (req as any).user;
    const currentUserId: string = currentUser ? (currentUser.userId || currentUser.id) : "public";
    return { currentUserId, isAdmin: true, currentUser };
  }

  // 1. Get media files (Public for everyone - عام للجميع)
  app.get("/api/media/files", (req, res) => {
    try {
      const list = loadMediaMeta();
      // Sort newest first
      list.sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime());
      res.json({ files: list });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "Failed to load media files" });
    }
  });

  // 2. Upload media files (Public for everyone - عام للجميع)
  app.post("/api/media/upload", mediaUpload.array("files", 10), (req, res) => {
    try {
      const { currentUserId } = getMediaAuthUser(req);
      const uploadedFiles = req.files as Express.Multer.File[];
      if (!uploadedFiles || uploadedFiles.length === 0) {
        return res.status(400).json({ error: "لم يتم اختيار أي ملفات للرفع" });
      }

      const currentList = loadMediaMeta();
      const newItems: ServerMediaFile[] = [];

      for (const file of uploadedFiles) {
        const ext = path.extname(file.originalname).toLowerCase();
        const isVideo = file.mimetype.startsWith("video/") ||
          [".mp4", ".webm", ".mkv", ".mov", ".avi", ".m4v", ".wmv", ".flv", ".3gp", ".ogv"].includes(ext);

        const isAudio = file.mimetype.startsWith("audio/") ||
          [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac", ".wma", ".opus"].includes(ext);

        const mediaType: "video" | "audio" = isVideo ? "video" : "audio";
        const titleWithoutExt = path.basename(file.originalname, ext);

        const item: ServerMediaFile = {
          id: "media-" + Date.now() + "-" + Math.random().toString(36).substring(2, 9),
          filename: file.filename,
          originalName: file.originalname,
          title: titleWithoutExt,
          size: file.size,
          mimeType: file.mimetype || (isVideo ? "video/mp4" : "audio/mpeg"),
          type: mediaType,
          uploadedAt: new Date().toISOString(),
          url: `/api/media/stream/${file.filename}`,
          userId: currentUserId
        };

        newItems.push(item);
        currentList.unshift(item);
      }

      saveMediaMeta(currentList);

      res.json({
        success: true,
        message: `تم رفع ${newItems.length} ملف بنجاح!`,
        files: newItems
      });
    } catch (e: any) {
      console.error("Upload error:", e);
      res.status(500).json({ error: e.message || "حدث خطأ أثناء رفع الملف" });
    }
  });

  // 3. Delete media file (Directly unlinks physical file permanently)
  app.delete("/api/media/files/:id", (req, res) => {
    try {
      const { id } = req.params;
      const list = loadMediaMeta();
      const targetIndex = list.findIndex((m) => m.id === id || m.filename === id);

      if (targetIndex === -1) {
        return res.status(404).json({ error: "الملف غير موجود أو تم حذفه مسبقاً" });
      }

      const targetFile = list[targetIndex];
      unlinkMediaCoverIfLocal(targetFile.thumbnailUrl);
      list.splice(targetIndex, 1);
      saveMediaMeta(list);

      const removedFilename = targetFile.filename;

      // Directly remove physical files from MEDIA_DIR so files never pile up
      const filesToUnlink = new Set([
        removedFilename,
        id,
        path.basename(removedFilename),
        `${removedFilename}.part`,
        `${removedFilename}.tmp`,
        `${id}.part`,
        `${id}.tmp`
      ]);

      let unlinkedAny = false;
      for (const fName of filesToUnlink) {
        const filePath = path.join(MEDIA_DIR, fName);
        if (fs.existsSync(filePath)) {
          try {
            fs.unlinkSync(filePath);
            unlinkedAny = true;
            console.log(`[Media Delete] File removed from server disk: ${filePath}`);
          } catch (unlinkErr) {
            console.error(`[Media Delete] Failed to delete file ${filePath} from disk:`, unlinkErr);
          }
        }
      }

      // Clean up file from media_folders mapping
      try {
        const foldersData = loadMediaFoldersData();
        if (foldersData.fileFolderMap) {
          let dirty = false;
          if (foldersData.fileFolderMap[id]) {
            delete foldersData.fileFolderMap[id];
            dirty = true;
          }
          if (foldersData.fileFolderMap[removedFilename]) {
            delete foldersData.fileFolderMap[removedFilename];
            dirty = true;
          }
          if (dirty) {
            saveMediaFoldersData(foldersData);
          }
        }
      } catch (e) {
        console.error("Error cleaning folder map on file delete:", e);
      }

      res.json({ success: true, message: "تم حذف الملف نهائياً من السيرفر والمجلد بنجاح", id, unlinked: unlinkedAny });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "فشل حذف الملف" });
    }
  });

  // 3.1 Batch delete media files directly from server folder and metadata
  app.post("/api/media/files/batch-delete", (req, res) => {
    try {
      const { fileIds } = req.body;
      if (!Array.isArray(fileIds) || fileIds.length === 0) {
        return res.status(400).json({ error: "قائمة معرفات الملفات مطلوبة" });
      }

      const list = loadMediaMeta();
      const idsSet = new Set(fileIds);
      const remaining: ServerMediaFile[] = [];
      const removedFiles: ServerMediaFile[] = [];

      for (const item of list) {
        if (idsSet.has(item.id) || idsSet.has(item.filename)) {
          removedFiles.push(item);
        } else {
          remaining.push(item);
        }
      }

      saveMediaMeta(remaining);

      // Direct unlinking of all files from server folder
      let unlinkedCount = 0;
      for (const item of removedFiles) {
        unlinkMediaCoverIfLocal(item.thumbnailUrl);
        const candidates = [
          item.filename,
          `${item.filename}.part`,
          `${item.filename}.tmp`,
          item.id
        ];
        for (const c of candidates) {
          const p = path.join(MEDIA_DIR, c);
          if (fs.existsSync(p)) {
            try {
              fs.unlinkSync(p);
              unlinkedCount++;
              console.log(`[Media Batch Delete] File removed from server disk: ${p}`);
            } catch (e) {}
          }
        }
      }

      for (const fid of fileIds) {
        const directPath = path.join(MEDIA_DIR, path.basename(fid));
        if (fs.existsSync(directPath)) {
          try {
            fs.unlinkSync(directPath);
            unlinkedCount++;
          } catch (e) {}
        }
      }

      try {
        const foldersData = loadMediaFoldersData();
        if (foldersData.fileFolderMap) {
          let dirty = false;
          for (const item of removedFiles) {
            if (foldersData.fileFolderMap[item.id]) {
              delete foldersData.fileFolderMap[item.id];
              dirty = true;
            }
            if (foldersData.fileFolderMap[item.filename]) {
              delete foldersData.fileFolderMap[item.filename];
              dirty = true;
            }
          }
          if (dirty) {
            saveMediaFoldersData(foldersData);
          }
        }
      } catch (e) {}

      res.json({
        success: true,
        message: `تم حذف ${removedFiles.length} ملف نهائياً من السيرفر والقرص`,
        deletedCount: removedFiles.length
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "فشل الحذف الجماعي" });
    }
  });

  // 4. Update title / rename media file
  app.patch("/api/media/files/:id", (req, res) => {
    try {
      const { id } = req.params;
      const { title } = req.body;
      if (!title || typeof title !== "string") {
        return res.status(400).json({ error: "عنوان الملف مطلوب" });
      }

      const list = loadMediaMeta();
      const item = list.find((m) => m.id === id || m.filename === id);
      if (!item) {
        return res.status(404).json({ error: "الملف غير موجود" });
      }

      item.title = title.trim();
      saveMediaMeta(list);
      res.json({ success: true, file: item });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "فشل تعديل الاسم" });
    }
  });

  const mediaCoverUploadMulter = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 }
  });

  // 4.1 Upload & persist custom cover/background image for an audio/media item (media_files.json + books.json)
  app.post("/api/media/:id(*)/thumbnail", mediaCoverUploadMulter.single("image"), (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      try {
        rawId = decodeURIComponent(rawId);
      } catch (e) {}
      const cleanId = rawId.replace(/^book-media-/, "");

      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: "الرجاء اختيار صورة صالحة" });
      }

      const allowedExts = [".jpg", ".jpeg", ".png", ".webp", ".gif"];
      let ext = path.extname(req.file.originalname || "").toLowerCase();
      if (!allowedExts.includes(ext)) {
        const mime = (req.file.mimetype || "").toLowerCase();
        if (mime.includes("png")) ext = ".png";
        else if (mime.includes("webp")) ext = ".webp";
        else if (mime.includes("gif")) ext = ".gif";
        else if (mime.includes("jpeg") || mime.includes("jpg")) ext = ".jpg";
        else ext = ".jpg";
      }

      if (!fs.existsSync(MEDIA_COVERS_DIR)) {
        fs.mkdirSync(MEDIA_COVERS_DIR, { recursive: true });
      }

      const coverFileName = `cover-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
      const coverDiskPath = path.join(MEDIA_COVERS_DIR, coverFileName);
      fs.writeFileSync(coverDiskPath, req.file.buffer);
      const nextThumbnailUrl = `/uploads/media_covers/${coverFileName}`;

      const oldUrlsToRemove = new Set<string>();
      let updatedBook = false;
      let updatedMediaFile: ServerMediaFile | null = null;

      // 1. Update matching track in books.json if this belongs to an interactive book
      try {
        const books = loadBooksJson();
        for (const b of books) {
          let bDirty = false;
          const applyThumb = (m: any) => {
            const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
            if (
              m.id === rawId ||
              m.id === cleanId ||
              m.fileName === rawId ||
              m.fileName === cleanId ||
              m.title === rawId ||
              m.title === cleanId ||
              (urlTail && (urlTail === cleanId || urlTail === rawId))
            ) {
              if (typeof m.thumbnailUrl === "string" && m.thumbnailUrl !== nextThumbnailUrl) {
                oldUrlsToRemove.add(m.thumbnailUrl);
              }
              m.thumbnailUrl = nextThumbnailUrl;
              bDirty = true;
              updatedBook = true;
            }
          };
          if (Array.isArray(b.allMedia)) {
            for (const m of b.allMedia) applyThumb(m);
          }
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) {
                for (const m of p.media) applyThumb(m);
              }
            }
          }
          if (bDirty) {
            saveBooksJson(books);
          }
        }
      } catch (bErr) {
        console.error("Error updating book media thumbnail:", bErr);
      }

      // 2. Update matching item in media_files.json
      const list = loadMediaMeta();
      const item = list.find(
        (m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId
      );
      if (item) {
        if (typeof item.thumbnailUrl === "string" && item.thumbnailUrl !== nextThumbnailUrl) {
          oldUrlsToRemove.add(item.thumbnailUrl);
        }
        item.thumbnailUrl = nextThumbnailUrl;
        saveMediaMeta(list);
        updatedMediaFile = item;
      }

      if (!item && !updatedBook) {
        // Fallback: if audio file exists in MEDIA_DIR without a meta entry, or create minimal linkage only if file exists
        const candidatePath = path.join(MEDIA_DIR, path.basename(cleanId));
        if (!fs.existsSync(candidatePath)) {
          unlinkMediaCoverIfLocal(nextThumbnailUrl);
          return res.status(404).json({ error: "الملف الصوتي غير موجود على السيرفر" });
        }
      }

      for (const oldUrl of oldUrlsToRemove) {
        unlinkMediaCoverIfLocal(oldUrl);
      }

      res.json({
        success: true,
        thumbnailUrl: nextThumbnailUrl,
        file: updatedMediaFile || { id: rawId, thumbnailUrl: nextThumbnailUrl }
      });
    } catch (e: any) {
      console.error("Error saving media thumbnail:", e);
      res.status(500).json({ error: e?.message || "فشل حفظ صورة الصوت على السيرفر" });
    }
  });

  // 4.2 Delete custom cover/background image from an audio/media item
  app.delete("/api/media/:id(*)/thumbnail", (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      try {
        rawId = decodeURIComponent(rawId);
      } catch (e) {}
      const cleanId = rawId.replace(/^book-media-/, "");

      const oldUrlsToRemove = new Set<string>();

      try {
        const books = loadBooksJson();
        for (const b of books) {
          let bDirty = false;
          const clearThumb = (m: any) => {
            const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
            if (
              m.id === rawId ||
              m.id === cleanId ||
              m.fileName === rawId ||
              m.fileName === cleanId ||
              m.title === rawId ||
              m.title === cleanId ||
              (urlTail && (urlTail === cleanId || urlTail === rawId))
            ) {
              if (typeof m.thumbnailUrl === "string") {
                oldUrlsToRemove.add(m.thumbnailUrl);
                delete m.thumbnailUrl;
                bDirty = true;
              }
            }
          };
          if (Array.isArray(b.allMedia)) {
            for (const m of b.allMedia) clearThumb(m);
          }
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) {
                for (const m of p.media) clearThumb(m);
              }
            }
          }
          if (bDirty) {
            saveBooksJson(books);
          }
        }
      } catch (bErr) {
        console.error("Error clearing book media thumbnail:", bErr);
      }

      const list = loadMediaMeta();
      const item = list.find(
        (m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId
      );
      if (item && typeof item.thumbnailUrl === "string") {
        oldUrlsToRemove.add(item.thumbnailUrl);
        delete item.thumbnailUrl;
        saveMediaMeta(list);
      }

      for (const oldUrl of oldUrlsToRemove) {
        unlinkMediaCoverIfLocal(oldUrl);
      }

      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "فشل حذف صورة الصوت من السيرفر" });
    }
  });

  // ==========================================
  // 📂 MEDIA FOLDERS MANAGEMENT (Public for everyone - عام للجميع)
  // ==========================================
  // 1. Get all folders and file-to-folder mapping
  app.get("/api/media/folders", (req, res) => {
    try {
      const data = loadMediaFoldersData();
      res.json({
        success: true,
        folders: data.folders || [],
        fileFolderMap: data.fileFolderMap || {}
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "فشل في جلب قائمة المجلدات" });
    }
  });

  // 2. Create a new folder
  app.post("/api/media/folders", (req, res) => {
    try {
      const { id, name, parentId, color } = req.body;
      const { currentUserId } = getMediaAuthUser(req);
      if (!name || typeof name !== "string") {
        return res.status(400).json({ error: "اسم المجلد مطلوب" });
      }

      const cleanName = name.trim();
      const data = loadMediaFoldersData();
      const folderId = id || `folder-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

      const newFolder: ServerMediaFolder = {
        id: folderId,
        name: cleanName,
        parentId: parentId || null,
        color: color || "#3b82f6",
        createdAt: new Date().toISOString(),
        userId: currentUserId
      };

      data.folders.push(newFolder);
      saveMediaFoldersData(data);

      res.json({
        success: true,
        message: `تم إنشاء مجلد "${cleanName}" بنجاح`,
        folder: newFolder,
        folders: data.folders,
        fileFolderMap: data.fileFolderMap
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "فشل إنشاء المجلد" });
    }
  });

  // 3. Update / Rename folder
  app.patch("/api/media/folders/:id", (req, res) => {
    try {
      const { id } = req.params;
      const { name, color, parentId } = req.body;

      const data = loadMediaFoldersData();
      const folder = data.folders.find((f) => f.id === id);
      if (!folder) {
        return res.status(404).json({ error: "المجلد غير موجود" });
      }

      if (name && typeof name === "string") folder.name = name.trim();
      if (color && typeof color === "string") folder.color = color;
      if (parentId !== undefined) folder.parentId = parentId;

      saveMediaFoldersData(data);

      res.json({
        success: true,
        folder,
        folders: data.folders,
        fileFolderMap: data.fileFolderMap
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "فشل تعديل المجلد" });
    }
  });

  // 4. Delete folder (and all its subfolders recursively)
  app.delete("/api/media/folders/:id", (req, res) => {
    try {
      const { id } = req.params;
      const data = loadMediaFoldersData();
      const targetFolder = data.folders.find((f) => f.id === id);
      if (!targetFolder) {
        return res.status(404).json({ error: "المجلد غير موجود" });
      }

      // Recursive descendant helper
      const getDescendants = (targetId: string, all: ServerMediaFolder[]): string[] => {
        const children = all.filter((f) => f.parentId === targetId);
        return [targetId, ...children.flatMap((c) => getDescendants(c.id, all))];
      };

      const idsToDelete = new Set(getDescendants(id, data.folders));
      data.folders = data.folders.filter((f) => !idsToDelete.has(f.id));

      // Unassign files in deleted folders
      Object.keys(data.fileFolderMap).forEach((fileId) => {
        if (idsToDelete.has(data.fileFolderMap[fileId])) {
          delete data.fileFolderMap[fileId];
        }
      });

      saveMediaFoldersData(data);

      res.json({
        success: true,
        message: "تم حذف المجلد وتفريغ الملفات للمجلد الرئيسي",
        deletedFolderIds: Array.from(idsToDelete),
        folders: data.folders,
        fileFolderMap: data.fileFolderMap
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "فشل حذف المجلد" });
    }
  });

  // 5. Move files to target folder
  app.post("/api/media/folders/move-files", (req, res) => {
    try {
      const { fileIds, targetFolderId } = req.body;
      if (!Array.isArray(fileIds) || fileIds.length === 0) {
        return res.status(400).json({ error: "قائمة الملفات مطلوبة" });
      }

      const data = loadMediaFoldersData();
      for (const fileId of fileIds) {
        if (!targetFolderId || targetFolderId === "uncategorized") {
          delete data.fileFolderMap[fileId];
        } else {
          data.fileFolderMap[fileId] = targetFolderId;
        }
      }

      saveMediaFoldersData(data);

      res.json({
        success: true,
        message: `تم نقل ${fileIds.length} ملف بنجاح`,
        fileFolderMap: data.fileFolderMap,
        folders: data.folders
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "فشل نقل الملفات" });
    }
  });

  // 6. Full sync for folders and file-to-folder mapping
  app.post("/api/media/folders/sync", (req, res) => {
    try {
      const { folders, fileFolderMap } = req.body;
      const { currentUserId } = getMediaAuthUser(req);

      const incomingFolders: ServerMediaFolder[] = Array.isArray(folders)
        ? folders.map((f: any) => ({ ...f, userId: f.userId || currentUserId }))
        : [];

      saveMediaFoldersData({
        folders: incomingFolders,
        fileFolderMap: fileFolderMap || {}
      });

      res.json({
        success: true,
        message: "تمت مزامنة المجلدات على السيرفر بنجاح",
        folders: incomingFolders,
        fileFolderMap: fileFolderMap || {}
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "فشل مزامنة المجلدات" });
    }
  });

  // 7. Add Media File directly from YouTube / External source with Subtitles (Downloaded locally)
  app.post("/api/media/from-youtube", async (req, res) => {
    try {
      const { title, videoUrl, videoId, srtText, cues, duration, thumbnailUrl, formatId, author, description } = req.body;
      const { currentUserId } = getMediaAuthUser(req);
      if (!currentUserId) {
        return res.status(401).json({ error: "يجب تسجيل الدخول لتنزيل وحفظ الفيديو" });
      }

      if (!title && !videoId) {
        return res.status(400).json({ error: "بيانات الفيديو غير مكتملة" });
      }

      const currentList = loadMediaMeta();
      const cleanTitle = (title || `فيديو يوتيوب ${videoId || ""}`).trim();
      const isAudioOnly = formatId === "audio_only";
      const targetFilename = `youtube_${videoId || Date.now()}_${Math.random().toString(36).substring(2, 6)}.${isAudioOnly ? "mp3" : "mp4"}`;
      const targetFilePath = path.join(MEDIA_DIR, targetFilename);

      if (!fs.existsSync(MEDIA_DIR)) {
        fs.mkdirSync(MEDIA_DIR, { recursive: true });
      }

      // 1. Download video directly onto our server disk
      let localFileSize = 0;
      if (videoUrl && (videoUrl.startsWith("http://") || videoUrl.startsWith("https://"))) {
        console.log(`[Media Download] Fetching remote video to local server: ${videoUrl} -> ${targetFilePath}`);
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 15 * 60 * 1000); // 15 mins max for large video

        try {
          const dlRes = await fetch(videoUrl, {
            signal: controller.signal,
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            }
          });
          clearTimeout(timeoutId);

          if (!dlRes.ok) {
            throw new Error(`تعذر جلب ملف الفيديو من السيرفر الخارجي (رمز ${dlRes.status} ${dlRes.statusText})`);
          }

          if (dlRes.body) {
            const fileStream = fs.createWriteStream(targetFilePath);
            const { Readable } = await import("stream");
            const nodeStream = Readable.fromWeb(dlRes.body as any);
            nodeStream.pipe(fileStream);

            await new Promise<void>((resolve, reject) => {
              fileStream.on("finish", () => resolve());
              fileStream.on("error", (err) => reject(err));
            });

            if (fs.existsSync(targetFilePath)) {
              const stat = fs.statSync(targetFilePath);
              localFileSize = stat.size;
              console.log(`[Media Download] Successfully stored video on server: ${targetFilename} (${localFileSize} bytes)`);
            }
          }
        } catch (dlErr: any) {
          clearTimeout(timeoutId);
          console.error("[Media Download] Error downloading video to local storage:", dlErr);
          if (fs.existsSync(targetFilePath)) {
            try { fs.unlinkSync(targetFilePath); } catch (e) {}
          }
          return res.status(500).json({
            error: `فشل تنزيل ملف الفيديو إلى سيرفر الموقع: ${dlErr.message || "خطأ في الاتصال"}. تأكد من بقاء سيرفر التفريغ يعمل أثناء عملية التنزيل.`
          });
        }
      } else {
        return res.status(400).json({ error: "رابط تحميل ملف الفيديو غير متوفر لتنزيله محلياً" });
      }

      if (localFileSize === 0 || !fs.existsSync(targetFilePath)) {
        return res.status(500).json({ error: "لم يتم حفظ ملف الفيديو على السيرفر بنجاح أو أن حجم الملف فارغ" });
      }

      // 2. Parse cues if needed
      let cleanCues: ServerSubtitleCue[] = [];
      if (Array.isArray(cues) && cues.length > 0) {
        cleanCues = cues.map((c: any, idx: number) => ({
          id: c.id || `cue-${idx + 1}`,
          startTime: Math.max(0, parseFloat(c.startTime) || 0),
          endTime: Math.max(0.1, parseFloat(c.endTime) || 1),
          text: (c.text || "").trim()
        })).filter(c => c.text.length > 0);
      } else if (srtText && typeof srtText === "string") {
        // Simple srt parser
        const blocks = srtText.trim().split(/\n\s*\n/);
        cleanCues = blocks.map((b, idx) => {
          const lines = b.trim().split("\n");
          const timeLine = lines.find(l => l.includes("-->")) || "";
          const textLines = lines.filter(l => !l.includes("-->") && !/^\d+$/.test(l.trim()));
          const [startStr, endStr] = timeLine.split("-->").map(s => s?.trim());
          const parseTime = (t?: string) => {
            if (!t) return 0;
            const parts = t.replace(",", ".").split(":");
            if (parts.length === 3) {
              return parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
            }
            return 0;
          };
          return {
            id: `cue-${idx + 1}`,
            startTime: parseTime(startStr),
            endTime: parseTime(endStr) || parseTime(startStr) + 3,
            text: textLines.join(" ").trim()
          };
        }).filter(c => c.text.length > 0);
      }

      cleanCues = normalizeServerSubtitleCues(cleanCues);

      const subTrack: ServerSubtitleTrack = {
        id: "sub-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
        label: formatSubtitleTrackProtocol("TRN", "de"),
        language: "de",
        cues: cleanCues,
        source: "ai",
        uploadedAt: new Date().toISOString()
      };

      // 3. Local direct stream URL only (External streaming cancelled)
      const localStreamUrl = `/api/media/stream/${encodeURIComponent(targetFilename)}`;

      const newItem: ServerMediaFile = {
        id: "media-yt-" + (videoId || Date.now()) + "-" + Math.random().toString(36).substring(2, 6),
        filename: targetFilename,
        originalName: `${cleanTitle}.${isAudioOnly ? "mp3" : "mp4"}`,
        title: cleanTitle,
        size: localFileSize,
        mimeType: isAudioOnly ? "audio/mpeg" : "video/mp4",
        type: isAudioOnly ? "audio" : "video",
        uploadedAt: new Date().toISOString(),
        url: localStreamUrl,
        duration: duration || undefined,
        thumbnailUrl: thumbnailUrl || (videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : undefined),
        author: author || undefined,
        description: description || undefined,
        subtitles: cleanCues.length > 0 ? [subTrack] : [],
        primaryTrackId: cleanCues.length > 0 ? subTrack.id : undefined,
        userId: currentUserId
      };

      currentList.unshift(newItem);
      saveMediaMeta(currentList);

      res.json({
        success: true,
        message: "تم تنزيل وتخزين الفيديو محلياً على السيرفر وحفظ التفريغ بنجاح!",
        file: newItem
      });
    } catch (e: any) {
      console.error("Save from YouTube error:", e);
      res.status(500).json({ error: e.message || "حدث خطأ أثناء حفظ فيديو اليوتيوب" });
    }
  });

  // 5. Stream media file with HTTP Range support for instant seeking & scrubbing (Supports GET & HEAD for iPad Safari)
  app.all("/api/media/stream/:filename(*)", async (req, res) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") {
        return res.sendStatus(405);
      }

      let rawParam = req.params.filename || (req.params as any)[0] || "";
      try {
        rawParam = decodeURIComponent(rawParam);
      } catch (e) {}

      const filename = path.basename(rawParam);
      let filePath = path.join(MEDIA_DIR, filename);

      // Always set CORS headers for media streaming
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Range, Content-Type, Accept");

      // If file not found directly in MEDIA_DIR, check inside BOOKS_DIR
      if (!fs.existsSync(filePath)) {
        // 1. Check direct relative path inside BOOKS_DIR
        const directBookPath = path.join(BOOKS_DIR, rawParam);
        if (fs.existsSync(directBookPath) && fs.statSync(directBookPath).isFile()) {
          filePath = directBookPath;
        } else {
          // 2. Search recursively inside BOOKS_DIR for this filename
          const findInDir = (dir: string): string | null => {
            if (!fs.existsSync(dir)) return null;
            const entries = fs.readdirSync(dir, { withFileTypes: true });
            for (const ent of entries) {
              const full = path.join(dir, ent.name);
              if (ent.isDirectory()) {
                const sub = findInDir(full);
                if (sub) return sub;
              } else {
                const entNameLower = ent.name.toLowerCase();
                const targetLower = filename.toLowerCase();
                if (
                  entNameLower === targetLower ||
                  entNameLower.replace(/[^a-z0-9]/g, "") === targetLower.replace(/[^a-z0-9]/g, "")
                ) {
                  return full;
                }
              }
            }
            return null;
          };

          const foundInBook = findInDir(BOOKS_DIR);
          if (foundInBook) {
            filePath = foundInBook;
          }
        }
      }

      // 3. Fallback: check books.json metadata mapping
      if (!fs.existsSync(filePath)) {
        try {
          const books = loadBooksJson();
          for (const b of books) {
            if (Array.isArray(b.allMedia)) {
              const matched = b.allMedia.find((m: any) =>
                m.fileName === filename ||
                m.fileName === rawParam ||
                (m.fileName && m.fileName.toLowerCase() === filename.toLowerCase())
              );
              if (matched && matched.url && matched.url.startsWith("/uploads/")) {
                const localOnDisk = path.join(process.cwd(), matched.url.replace(/^\/+/, ""));
                if (fs.existsSync(localOnDisk) && fs.statSync(localOnDisk).isFile()) {
                  filePath = localOnDisk;
                  break;
                }
              }
            }
          }
        } catch (e) {}
      }

      if (!fs.existsSync(filePath)) {
        // Check if this is an external/YouTube media file with a remote URL
        const list = loadMediaMeta();
        const found = list.find(m => m.filename === filename || m.id === filename || m.originalName === filename);
        if (found && found.url && (found.url.startsWith("http://") || found.url.startsWith("https://"))) {
          try {
            const range = req.headers.range;
            const remoteHeaders: Record<string, string> = {};
            if (range) remoteHeaders["Range"] = range;
            const remoteRes = await fetch(found.url, { headers: remoteHeaders });
            
            res.status(remoteRes.status);
            remoteRes.headers.forEach((value, key) => {
              if (["content-type", "content-length", "content-range", "accept-ranges"].includes(key.toLowerCase())) {
                res.setHeader(key, value);
              }
            });
            if (remoteRes.body) {
              const { Readable } = await import("stream");
              const streamReadable = Readable.fromWeb(remoteRes.body as any);
              streamReadable.on("error", (sErr: any) => {
                console.warn("[Media Stream Proxy Notice] Upstream socket ended or closed:", sErr?.message);
              });
              res.on("close", () => {
                streamReadable.destroy();
              });
              streamReadable.pipe(res);
              return;
            }
          } catch (proxyErr) {
            console.warn("Proxy stream fallback to redirect:", proxyErr);
          }
          return res.redirect(found.url);
        }
        return res.status(404).send("File not found");
      }

      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      const range = req.headers.range;

      const ext = path.extname(filename).toLowerCase();
      let contentType = "application/octet-stream";
      if (ext === ".mp4") contentType = "video/mp4";
      else if (ext === ".webm") contentType = "video/webm";
      else if (ext === ".mkv") contentType = "video/x-matroska";
      else if (ext === ".mov") contentType = "video/quicktime";
      else if (ext === ".mp3") contentType = "audio/mpeg";
      else if (ext === ".wav") contentType = "audio/wav";
      else if (ext === ".ogg") contentType = "audio/ogg";
      else if (ext === ".m4a") contentType = "audio/mp4";
      else if (ext === ".flac") contentType = "audio/flac";
      else if (ext === ".aac") contentType = "audio/aac";

      // Enable CORS and byte-range headers
      res.setHeader("Accept-Ranges", "bytes");

      // Handle HEAD request for immediate metadata probe on iPad/Safari
      if (req.method === "HEAD") {
        const head = {
          "Content-Length": fileSize,
          "Content-Type": contentType,
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=86400, no-transform",
          "Access-Control-Allow-Origin": "*"
        };
        res.writeHead(200, head);
        return res.end();
      }

      if (range) {
        const parts = range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        
        // Use 4MB initial chunk for start=0 (instant load on iPad/mobile), and 8MB for scrubbing
        const CHUNK_SIZE = start === 0 ? 1024 * 1024 * 4 : 1024 * 1024 * 8;
        const requestedEnd = parts[1] ? parseInt(parts[1], 10) : NaN;
        const end = !isNaN(requestedEnd) ? Math.min(requestedEnd, fileSize - 1) : Math.min(start + CHUNK_SIZE, fileSize - 1);
        
        const chunksize = end - start + 1;
        const fileStream = fs.createReadStream(filePath, { start, end });
        
        const head = {
          "Content-Range": `bytes ${start}-${end}/${fileSize}`,
          "Accept-Ranges": "bytes",
          "Content-Length": chunksize,
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=31536000, immutable",
          "Access-Control-Allow-Origin": "*"
        };
        
        res.writeHead(206, head);
        fileStream.pipe(res);
        
        req.on("close", () => {
          fileStream.destroy();
        });
      } else {
        const head = {
          "Content-Length": fileSize,
          "Content-Type": contentType,
          "Accept-Ranges": "bytes",
          "Cache-Control": "public, max-age=86400, no-transform",
          "Access-Control-Allow-Origin": "*"
        };
        res.writeHead(200, head);
        const fullStream = fs.createReadStream(filePath);
        fullStream.pipe(res);
        req.on("close", () => {
          fullStream.destroy();
        });
      }
    } catch (e: any) {
      console.error("Streaming error:", e);
      if (!res.headersSent) {
        res.status(500).send("Error streaming media file");
      }
    }
  });

  // 5.1 Stream remote or Gradio media URL with full HTTP Range support, CORS, and chunking
  app.get("/api/media/stream-proxy", async (req, res) => {
    try {
      const targetUrl = req.query.url as string;
      if (!targetUrl || (!targetUrl.startsWith("http://") && !targetUrl.startsWith("https://"))) {
        return res.status(400).send("Invalid target URL");
      }

      // Universal CORS headers so the browser video player never gets blocked
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Range, Content-Type, Accept");
      res.setHeader("Accept-Ranges", "bytes");

      const range = req.headers.range;
      const headers: Record<string, string> = {};
      if (range) {
        headers["Range"] = range;
      }

      const remoteRes = await fetch(targetUrl, { headers });

      res.status(remoteRes.status);
      remoteRes.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (["content-type", "content-length", "content-range", "accept-ranges", "cache-control", "last-modified", "etag"].includes(lower)) {
          res.setHeader(key, value);
        }
      });

      if (!res.getHeader("Content-Type")) {
        const lowerUrl = targetUrl.toLowerCase();
        if (lowerUrl.endsWith(".mp4")) res.setHeader("Content-Type", "video/mp4");
        else if (lowerUrl.endsWith(".webm")) res.setHeader("Content-Type", "video/webm");
        else if (lowerUrl.endsWith(".mkv")) res.setHeader("Content-Type", "video/x-matroska");
        else if (lowerUrl.endsWith(".mp3")) res.setHeader("Content-Type", "audio/mpeg");
        else if (lowerUrl.endsWith(".wav")) res.setHeader("Content-Type", "audio/wav");
      }

      if (remoteRes.body) {
        const { Readable } = await import("stream");
        const streamReadable = Readable.fromWeb(remoteRes.body as any);
        streamReadable.on("error", (sErr: any) => {
          console.warn("[Media Stream Proxy Notice] Upstream target closed or aborted:", sErr?.message);
        });
        res.on("close", () => {
          streamReadable.destroy();
        });
        streamReadable.pipe(res);
      } else {
        res.end();
      }
    } catch (err: any) {
      console.error("Stream proxy error:", err);
      if (!res.headersSent) {
        res.status(500).send("Failed to proxy media stream");
      }
    }
  });

  // 6. Download media file (Supports regular media and interactive book media)
  app.get("/api/media/download/:id(*)", (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      try {
        rawId = decodeURIComponent(rawId);
      } catch (e) {}

      const cleanId = rawId.replace(/^book-media-/, "");
      const list = loadMediaMeta();
      const item = list.find((m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId);
      if (item) {
        const filePath = path.join(MEDIA_DIR, item.filename);
        if (fs.existsSync(filePath)) {
          return res.download(filePath, item.originalName || item.filename);
        }
      }

      // Check in books.json metadata
      try {
        const books = loadBooksJson();
        for (const b of books) {
          const matched = (b.allMedia || []).find((m: any) =>
            m.id === rawId ||
            m.id === cleanId ||
            m.fileName === rawId ||
            m.fileName === cleanId ||
            m.title === rawId
          );
          if (matched) {
            if (matched.url && matched.url.startsWith("/uploads/")) {
              const localOnDisk = path.join(process.cwd(), matched.url.replace(/^\/+/, ""));
              if (fs.existsSync(localOnDisk) && fs.statSync(localOnDisk).isFile()) {
                return res.download(localOnDisk, matched.fileName || path.basename(localOnDisk));
              }
            }
          }
        }
      } catch (e) {}

      // Search inside BOOKS_DIR recursively
      const filename = path.basename(cleanId);
      const findInDir = (dir: string): string | null => {
        if (!fs.existsSync(dir)) return null;
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, ent.name);
          if (ent.isDirectory()) {
            const sub = findInDir(full);
            if (sub) return sub;
          } else {
            const entLower = ent.name.toLowerCase();
            const targetLower = filename.toLowerCase();
            if (entLower === targetLower || entLower.replace(/[^a-z0-9]/g, "") === targetLower.replace(/[^a-z0-9]/g, "")) {
              return full;
            }
          }
        }
        return null;
      };

      const foundBookPath = findInDir(BOOKS_DIR);
      if (foundBookPath && fs.existsSync(foundBookPath)) {
        return res.download(foundBookPath, path.basename(foundBookPath));
      }

      return res.status(404).send("File not found");
    } catch (e: any) {
      console.error("Download media error:", e);
      res.status(500).send("Failed to download file");
    }
  });

  // 6b. Fast segment waveform peak extraction (uses ffmpeg on server disk to extract real detailed peaks in ~30ms)
  const waveformSegmentCache = new Map<string, number[]>();

  function resolveLocalMediaDiskPath(rawUrl: string): string | null {
    if (!rawUrl || typeof rawUrl !== "string") return null;
    let urlPath = rawUrl.trim();
    if (urlPath.startsWith("http://") || urlPath.startsWith("https://")) {
      try {
        urlPath = new URL(urlPath).pathname;
      } catch {
        return null;
      }
    }
    urlPath = urlPath.split("?")[0].split("#")[0];
    try {
      urlPath = decodeURIComponent(urlPath);
    } catch {}

    const rootDir = path.resolve(process.cwd());

    if (urlPath.startsWith("/uploads/")) {
      const rel = urlPath.replace(/^\/+/, "");
      const directPath = path.resolve(rootDir, rel);
      if (directPath.startsWith(rootDir) && fs.existsSync(directPath) && fs.statSync(directPath).isFile()) {
        return directPath;
      }
      const publicPath = path.resolve(rootDir, "public", rel);
      if (publicPath.startsWith(rootDir) && fs.existsSync(publicPath) && fs.statSync(publicPath).isFile()) {
        return publicPath;
      }
    }

    if (urlPath.startsWith("/api/media/stream/")) {
      const rawParam = urlPath.slice("/api/media/stream/".length).replace(/^\/+/, "");
      const filename = path.basename(rawParam);
      const mediaPath = path.resolve(MEDIA_DIR, filename);
      if (mediaPath.startsWith(path.resolve(MEDIA_DIR)) && fs.existsSync(mediaPath) && fs.statSync(mediaPath).isFile()) {
        return mediaPath;
      }
      const directBookPath = path.resolve(BOOKS_DIR, rawParam);
      if (directBookPath.startsWith(path.resolve(BOOKS_DIR)) && fs.existsSync(directBookPath) && fs.statSync(directBookPath).isFile()) {
        return directBookPath;
      }
      const findInDir = (dir: string): string | null => {
        if (!fs.existsSync(dir)) return null;
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const ent of entries) {
          const full = path.join(dir, ent.name);
          if (ent.isDirectory()) {
            const sub = findInDir(full);
            if (sub) return sub;
          } else {
            const entLower = ent.name.toLowerCase();
            const targetLower = filename.toLowerCase();
            if (entLower === targetLower || entLower.replace(/[^a-z0-9]/g, "") === targetLower.replace(/[^a-z0-9]/g, "")) {
              return full;
            }
          }
        }
        return null;
      };
      const foundBook = findInDir(BOOKS_DIR);
      if (foundBook) return foundBook;
    }

    return null;
  }

  app.get("/api/media/waveform-segment", async (req, res) => {
    try {
      const mediaUrl = (req.query.url as string) || "";
      const startTime = Math.max(0, parseFloat(req.query.startTime as string) || 0);
      const rawEnd = parseFloat(req.query.endTime as string);
      const endTime = !isNaN(rawEnd) && rawEnd > startTime ? rawEnd : startTime + 2.5;
      const duration = Math.min(120, Math.max(0.2, endTime - startTime));
      const bars = Math.min(160, Math.max(20, parseInt(req.query.bars as string, 10) || 80));

      const diskPath = resolveLocalMediaDiskPath(mediaUrl);
      if (!diskPath) {
        return res.json({ success: false, peaks: [] });
      }

      const cacheKey = `${diskPath}|${startTime.toFixed(3)}|${duration.toFixed(3)}|${bars}`;
      const cached = waveformSegmentCache.get(cacheKey);
      if (cached && cached.length > 0) {
        return res.json({ success: true, peaks: cached });
      }

      const { stdout } = await execFileAsync(
        "ffmpeg",
        [
          "-hide_banner",
          "-loglevel", "error",
          "-ss", startTime.toFixed(3),
          "-t", duration.toFixed(3),
          "-i", diskPath,
          "-vn",
          "-ac", "1",
          "-ar", "4000",
          "-f", "s16le",
          "pipe:1"
        ],
        {
          encoding: "buffer",
          maxBuffer: 8 * 1024 * 1024,
          timeout: 8000
        }
      );

      const pcmBuf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || "");
      const totalSamples = Math.floor(pcmBuf.length / 2);
      if (totalSamples < bars) {
        return res.json({ success: false, peaks: [] });
      }

      const blockSize = Math.floor(totalSamples / bars);
      const rawEnergy: number[] = [];
      let maxEnergy = 0.0005;

      for (let i = 0; i < bars; i++) {
        const startIdx = i * blockSize;
        const endIdx = Math.min(startIdx + blockSize, totalSamples);
        let sumSq = 0;
        let maxAbs = 0;
        for (let j = startIdx; j < endIdx; j++) {
          const sample = pcmBuf.readInt16LE(j * 2) / 32768;
          const absVal = Math.abs(sample);
          sumSq += sample * sample;
          if (absVal > maxAbs) maxAbs = absVal;
        }
        const count = endIdx - startIdx || 1;
        const rms = Math.sqrt(sumSq / count);
        const energy = rms * 0.65 + maxAbs * 0.35;
        rawEnergy.push(energy);
        if (energy > maxEnergy) maxEnergy = energy;
      }

      const peaks = rawEnergy.map((e) => {
        const ratio = Math.min(1, e / maxEnergy);
        const detailed = Math.pow(ratio, 0.85);
        const val = 0.1 + detailed * 0.88;
        return parseFloat(Math.max(0.1, Math.min(0.98, val)).toFixed(2));
      });

      if (waveformSegmentCache.size > 1000) {
        const firstKey = waveformSegmentCache.keys().next().value;
        if (firstKey) waveformSegmentCache.delete(firstKey);
      }
      waveformSegmentCache.set(cacheKey, peaks);

      return res.json({ success: true, peaks });
    } catch (err: any) {
      console.warn("[Waveform Segment] Extraction fallback:", err?.message || err);
      return res.json({ success: false, peaks: [] });
    }
  });

  // 7. Save / Add / Update Subtitle Track on a Media File or Book Media Track
  app.post("/api/media/:id(*)/subtitles", (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      try {
        rawId = decodeURIComponent(rawId);
      } catch (e) {}

      const cleanId = rawId.replace(/^book-media-/, "");
      const { label, language, cues, source, trackId, asPrimary } = req.body;

      if (!Array.isArray(cues) || cues.length === 0) {
        return res.status(400).json({ error: "قائمة مقاطع الترجمة (Cues) غير صالحة أو فارغة" });
      }

      const cleanCues: ServerSubtitleCue[] = normalizeServerSubtitleCues(
        cues.map((c: any, idx: number) => ({
          id: c.id || `cue-${idx + 1}`,
          startTime: Math.max(0, parseFloat(c.startTime) || 0),
          endTime: Math.max(0.1, parseFloat(c.endTime) || 1),
          text: (c.text || "").trim(),
          ...(c.characterId ? { characterId: String(c.characterId) } : {}),
          ...(c.characterName ? { characterName: String(c.characterName) } : {}),
          ...(c.characterAvatarUrl ? { characterAvatarUrl: String(c.characterAvatarUrl) } : {})
        }))
      );

      const targetLanguage = language || (source === "transcribe" || label?.includes("_TRN_") ? "de" : "de");
      const newTrack: ServerSubtitleTrack = {
        id: trackId || ("sub-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7)),
        label: label?.trim() || formatSubtitleTrackProtocol(source || "UPL", targetLanguage),
        language: targetLanguage,
        cues: cleanCues,
        source: source || "uploaded",
        uploadedAt: new Date().toISOString()
      };

      // 1. Check if this is an interactive book media track in books.json
      let bookUpdated = false;
      let bookSnapshot: any = null;
      const shouldBePrimaryTrack = asPrimary === true || source === "transcribe" || Boolean(label && label.includes("_TRN_"));
      try {
        const books = loadBooksJson();
        for (const b of books) {
          let bDirty = false;
          const updateMediaItem = (m: any) => {
            const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
            if (
              m.id === rawId ||
              m.id === cleanId ||
              m.fileName === rawId ||
              m.fileName === cleanId ||
              m.title === rawId ||
              m.title === cleanId ||
              (urlTail && (urlTail === cleanId || urlTail === rawId))
            ) {
              if (!Array.isArray(m.subtitles)) {
                m.subtitles = [];
              }
              const existingIdx = m.subtitles.findIndex((t: any) => t.id === newTrack.id);
              if (existingIdx !== -1) {
                m.subtitles[existingIdx] = newTrack;
              } else {
                m.subtitles.push(newTrack);
                if (shouldBePrimaryTrack) {
                  const oldPrimary = m.primaryTrackId;
                  m.primaryTrackId = newTrack.id;
                  if (oldPrimary && oldPrimary !== newTrack.id) {
                    m.secondaryTrackId = oldPrimary;
                    m.showDualSubtitles = true;
                  }
                } else if (!m.primaryTrackId) {
                  m.primaryTrackId = newTrack.id;
                } else if (!m.secondaryTrackId && m.subtitles.length >= 2) {
                  m.secondaryTrackId = newTrack.id;
                  m.showDualSubtitles = true;
                }
              }
              bookSnapshot = {
                id: rawId,
                subtitles: m.subtitles,
                primaryTrackId: m.primaryTrackId,
                secondaryTrackId: m.secondaryTrackId,
                showDualSubtitles: m.showDualSubtitles
              };
              bDirty = true;
              bookUpdated = true;
            }
          };

          if (Array.isArray(b.allMedia)) {
            for (const m of b.allMedia) updateMediaItem(m);
          }
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) {
                for (const m of p.media) updateMediaItem(m);
              }
            }
          }

          if (bDirty) {
            saveBooksJson(books);
          }
        }
      } catch (bErr) {
        console.error("Error updating book subtitles:", bErr);
      }

      // 2. Check in standard media_files.json
      const list = loadMediaMeta();
      let item = list.find((m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId);

      if (item) {
        if (!item.subtitles) {
          item.subtitles = [];
        }

        const existingTrackIndex = trackId
          ? item.subtitles.findIndex((t) => t.id === trackId)
          : -1;

        if (existingTrackIndex !== -1) {
          const existing = item.subtitles[existingTrackIndex];
          existing.cues = cleanCues;
          if (label?.trim()) existing.label = label.trim();
          if (language) existing.language = language;
          saveMediaMeta(list);
          return res.json({
            success: true,
            message: "تم تحديث مسار الترجمة وحفظ التغييرات بنجاح!",
            track: existing,
            file: item
          });
        }

        const shouldBePrimary = shouldBePrimaryTrack;
        if (shouldBePrimary) {
          const oldPrimary = item.primaryTrackId;
          item.primaryTrackId = newTrack.id;
          if (oldPrimary && oldPrimary !== newTrack.id) {
            item.secondaryTrackId = oldPrimary;
            item.showDualSubtitles = true;
          }
        } else if (!item.primaryTrackId) {
          item.primaryTrackId = newTrack.id;
        } else if (!item.secondaryTrackId && item.subtitles.length >= 1) {
          item.secondaryTrackId = newTrack.id;
          item.showDualSubtitles = true;
        }

        item.subtitles.push(newTrack);
        saveMediaMeta(list);

        return res.json({
          success: true,
          message: "تم حفظ ملف الترجمة بنجاح!",
          track: newTrack,
          file: item
        });
      }

      const isBookMediaRequest = rawId.startsWith("book-media-") || Boolean(req.body?.isBookMedia);
      if (bookUpdated || isBookMediaRequest) {
        return res.json({
          success: true,
          message: "تم حفظ الترجمة في الكتاب الرقمي بنجاح!",
          track: newTrack,
          file: bookSnapshot || {
            id: rawId,
            subtitles: [newTrack],
            primaryTrackId: newTrack.id
          }
        });
      }

      // 3. Auto-create entry in media_files.json only for non-book media files
      const { currentUserId } = getMediaAuthUser(req);
      const autoItem: ServerMediaFile = {
        id: rawId,
        filename: cleanId,
        originalName: cleanId,
        title: cleanId,
        size: 0,
        mimeType: "audio/mpeg",
        type: "audio",
        uploadedAt: new Date().toISOString(),
        url: `/api/media/stream/${encodeURIComponent(cleanId)}`,
        subtitles: [newTrack],
        primaryTrackId: newTrack.id,
        userId: currentUserId || undefined
      };
      list.unshift(autoItem);
      saveMediaMeta(list);

      return res.json({
        success: true,
        message: "تم حفظ وتجهيز مسار الترجمة بنجاح",
        track: newTrack,
        file: autoItem
      });
    } catch (e: any) {
      console.error("Save subtitles error:", e);
      res.status(500).json({ error: e.message || "فشل حفظ الترجمة" });
    }
  });

  // 7.1. Update Specific Subtitle Track
  app.put("/api/media/:id(*)/subtitles/:trackId(*)", (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      let trackId = req.params.trackId || (req.params as any)[1] || "";
      try { rawId = decodeURIComponent(rawId); } catch (e) {}
      try { trackId = decodeURIComponent(trackId); } catch (e) {}
      const cleanId = rawId.replace(/^book-media-/, "");

      const { label, language, cues } = req.body;

      if (!Array.isArray(cues)) {
        return res.status(400).json({ error: "قائمة مقاطع الترجمة (Cues) غير صالحة" });
      }

      const cleanCues: ServerSubtitleCue[] = normalizeServerSubtitleCues(
        cues.map((c: any, idx: number) => ({
          id: c.id || `cue-${idx + 1}`,
          startTime: Math.max(0, parseFloat(c.startTime) || 0),
          endTime: Math.max(0.1, parseFloat(c.endTime) || 1),
          text: (c.text || "").trim(),
          ...(c.characterId ? { characterId: String(c.characterId) } : {}),
          ...(c.characterName ? { characterName: String(c.characterName) } : {}),
          ...(c.characterAvatarUrl ? { characterAvatarUrl: String(c.characterAvatarUrl) } : {})
        }))
      );

      let bookUpdated = false;
      let updatedBookTrack: any = null;
      let updatedBookSnapshot: any = null;
      try {
        const books = loadBooksJson();
        for (const b of books) {
          let bDirty = false;
          const updateMediaItem = (m: any) => {
            if (
              m.id === rawId ||
              m.id === cleanId ||
              m.fileName === rawId ||
              m.fileName === cleanId ||
              m.title === rawId ||
              m.title === cleanId
            ) {
              if (!Array.isArray(m.subtitles)) m.subtitles = [];
              const target = m.subtitles.find((t: any) => t.id === trackId);
              if (target) {
                target.cues = cleanCues;
                if (label?.trim()) target.label = label.trim();
                if (language) target.language = language;
                updatedBookTrack = target;
                updatedBookSnapshot = {
                  id: rawId,
                  subtitles: m.subtitles,
                  primaryTrackId: m.primaryTrackId,
                  secondaryTrackId: m.secondaryTrackId,
                  showDualSubtitles: m.showDualSubtitles
                };
                bDirty = true;
                bookUpdated = true;
              }
            }
          };
          if (Array.isArray(b.allMedia)) for (const m of b.allMedia) updateMediaItem(m);
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) for (const m of p.media) updateMediaItem(m);
            }
          }
          if (bDirty) saveBooksJson(books);
        }
      } catch (bErr) {
        console.error("Error updating book subtitle track:", bErr);
      }

      const list = loadMediaMeta();
      const item = list.find((m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId);

      if (item) {
        if (!item.subtitles) {
          item.subtitles = [];
        }

        const targetTrack = item.subtitles.find((t) => t.id === trackId);
        if (targetTrack) {
          targetTrack.cues = cleanCues;
          if (label?.trim()) targetTrack.label = label.trim();
          if (language) targetTrack.language = language;
          saveMediaMeta(list);
          return res.json({
            success: true,
            message: "تم تحديث مسار الترجمة بنجاح!",
            track: targetTrack,
            file: item
          });
        }
      }

      if (bookUpdated && updatedBookTrack) {
        return res.json({
          success: true,
          message: "تم تحديث مسار الترجمة بنجاح!",
          track: updatedBookTrack,
          file: updatedBookSnapshot
        });
      }

      return res.status(404).json({ error: item ? "مسار الترجمة غير موجود" : "الملف غير موجود" });
    } catch (e: any) {
      console.error("Update track error:", e);
      res.status(500).json({ error: e.message || "فشل تحديث الترجمة" });
    }
  });

  // 7.2. Update Subtitle Preferences (Primary track, Secondary track, Dual Subtitles) per file
  app.patch("/api/media/:id(*)/subtitle-preferences", (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      try { rawId = decodeURIComponent(rawId); } catch (e) {}
      const cleanId = rawId.replace(/^book-media-/, "");

      const { primaryTrackId, secondaryTrackId, showDualSubtitles, isBookMedia } = req.body;
      const isBookMediaRequest = rawId.startsWith("book-media-") || Boolean(isBookMedia);

      let bookUpdated = false;
      let bookSnapshot: any = null;
      try {
        const books = loadBooksJson();
        for (const b of books) {
          let bDirty = false;
          const updateMediaItem = (m: any) => {
            const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
            if (
              m.id === rawId ||
              m.id === cleanId ||
              m.fileName === rawId ||
              m.fileName === cleanId ||
              m.title === rawId ||
              m.title === cleanId ||
              (urlTail && (urlTail === cleanId || urlTail === rawId))
            ) {
              if (primaryTrackId !== undefined) m.primaryTrackId = primaryTrackId || undefined;
              if (secondaryTrackId !== undefined) m.secondaryTrackId = secondaryTrackId || undefined;
              if (showDualSubtitles !== undefined) m.showDualSubtitles = Boolean(showDualSubtitles);
              bookSnapshot = {
                id: rawId,
                subtitles: Array.isArray(m.subtitles) ? m.subtitles : [],
                primaryTrackId: m.primaryTrackId,
                secondaryTrackId: m.secondaryTrackId,
                showDualSubtitles: m.showDualSubtitles
              };
              bDirty = true;
              bookUpdated = true;
            }
          };
          if (Array.isArray(b.allMedia)) for (const m of b.allMedia) updateMediaItem(m);
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) for (const m of p.media) updateMediaItem(m);
            }
          }
          if (bDirty) saveBooksJson(books);
        }
      } catch (bErr) {
        console.error("Error updating book subtitle preferences:", bErr);
      }

      const list = loadMediaMeta();
      let item = list.find((m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId);
      if ((!item && bookUpdated) || isBookMediaRequest) {
        return res.json({
          success: true,
          message: "تم حفظ خيارات ومسارات الترجمة للملف بنجاح",
          file: bookSnapshot || {
            id: rawId,
            primaryTrackId: primaryTrackId || undefined,
            secondaryTrackId: secondaryTrackId || undefined,
            showDualSubtitles: showDualSubtitles !== undefined ? Boolean(showDualSubtitles) : undefined
          }
        });
      }

      if (!item) {
        return res.status(404).json({ error: "الملف غير موجود" });
      }

      if (primaryTrackId !== undefined) {
        item.primaryTrackId = primaryTrackId || undefined;
      }
      if (secondaryTrackId !== undefined) {
        item.secondaryTrackId = secondaryTrackId || undefined;
      }
      if (showDualSubtitles !== undefined) {
        item.showDualSubtitles = Boolean(showDualSubtitles);
      }

      saveMediaMeta(list);
      res.json({
        success: true,
        message: "تم حفظ خيارات ومسارات الترجمة للملف بنجاح",
        file: item
      });
    } catch (e: any) {
      console.error("Update subtitle preferences error:", e);
      res.status(500).json({ error: e.message || "فشل حفظ إعدادات الترجمة" });
    }
  });

  // 8. Delete Subtitle Track (supports both Media Explorer files and Interactive Book tracks)
  app.delete("/api/media/:id(*)/subtitles/:trackId(*)", (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      let trackId = req.params.trackId || (req.params as any)[1] || "";
      try { rawId = decodeURIComponent(rawId); } catch (e) {}
      try { trackId = decodeURIComponent(trackId); } catch (e) {}
      const cleanId = rawId.replace(/^book-media-/, "");

      let bookUpdated = false;
      let bookSnapshot: any = null;
      try {
        const books = loadBooksJson();
        for (const b of books) {
          let bDirty = false;
          const deleteFromBookMedia = (m: any) => {
            const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
            const isMatch =
              m.id === rawId ||
              m.id === cleanId ||
              m.fileName === rawId ||
              m.fileName === cleanId ||
              m.title === rawId ||
              m.title === cleanId ||
              (urlTail && (urlTail === cleanId || urlTail === rawId));

            if (isMatch) {
              if (!Array.isArray(m.subtitles)) m.subtitles = [];
              const prevLen = m.subtitles.length;
              m.subtitles = m.subtitles.filter((t: any) => t.id !== trackId);
              if (m.primaryTrackId === trackId) {
                m.primaryTrackId = m.subtitles[0]?.id || undefined;
              }
              if (m.secondaryTrackId === trackId) {
                m.secondaryTrackId = m.subtitles.find((t: any) => t.id !== m.primaryTrackId)?.id || undefined;
              }
              if (!m.secondaryTrackId) {
                m.showDualSubtitles = false;
              }
              if (m.subtitles.length !== prevLen || prevLen >= 0) {
                bDirty = true;
                bookUpdated = true;
                bookSnapshot = {
                  id: rawId,
                  subtitles: m.subtitles,
                  primaryTrackId: m.primaryTrackId,
                  secondaryTrackId: m.secondaryTrackId,
                  showDualSubtitles: m.showDualSubtitles
                };
              }
            }
          };

          if (Array.isArray(b.allMedia)) for (const m of b.allMedia) deleteFromBookMedia(m);
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) for (const m of p.media) deleteFromBookMedia(m);
            }
          }

          if (bDirty) saveBooksJson(books);
        }
      } catch (bErr) {
        console.error("Error deleting subtitle from book media:", bErr);
      }

      const list = loadMediaMeta();
      const item = list.find((m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId);

      if (item && item.subtitles) {
        item.subtitles = item.subtitles.filter((t) => t.id !== trackId);

        // Re-adjust primary & secondary tracks if the deleted track was selected
        if (item.primaryTrackId === trackId) {
          item.primaryTrackId = item.subtitles[0]?.id || undefined;
        }
        if (item.secondaryTrackId === trackId) {
          item.secondaryTrackId = item.subtitles.find((t) => t.id !== item.primaryTrackId)?.id || undefined;
        }
        if (!item.secondaryTrackId) {
          item.showDualSubtitles = false;
        }

        saveMediaMeta(list);
      }

      if (!item && !bookUpdated) {
        return res.status(404).json({ error: "الملف غير موجود" });
      }

      res.json({
        success: true,
        message: "تم حذف مسار الترجمة",
        file: item || bookSnapshot
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message || "فشل حذف الترجمة" });
    }
  });

  // 9. Generate AI Subtitles with Gemini
  app.post("/api/media/:id(*)/generate-subtitles", async (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      try { rawId = decodeURIComponent(rawId); } catch (e) {}
      const cleanId = rawId.replace(/^book-media-/, "");

      const { language = "ar", promptHint = "", fullText = "", selectedModel = "gemini-3.6-flash", customApiKey, geminiApiKey } = req.body;

      const list = loadMediaMeta();
      const item = list.find((m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId);
      if (!item) {
        return res.status(404).json({ error: "الملف غير موجود" });
      }

      const headerAuth = req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.slice(7).trim()
        : "";
      const headerKey = (req.headers["x-gemini-key"] as string) || "";
      const effectiveGeminiKey =
        (customApiKey && customApiKey.trim()) ||
        (geminiApiKey && geminiApiKey.trim()) ||
        (req.body.userApiKey && req.body.userApiKey.trim()) ||
        (req.body.apiKey && req.body.apiKey.trim()) ||
        headerKey.trim() ||
        headerAuth ||
        process.env.GEMINI_API_KEY ||
        "";
      if (!effectiveGeminiKey) {
        return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير متوفر. يرجى إدخال المفتاح في الإعدادات أو على السيرفر." });
      }

      const aiClient = new GoogleGenAI({ apiKey: effectiveGeminiKey });
      const prompt = `أنت خبير في إنشاء وتزامن الترجمات وملفات SRT/VTT لمقاطع الفيديو والصوتيات التعليمية.
معلومات الملف:
- اسم الملف: ${item.title} (${item.originalName})
- نوع الملف: ${item.type === "video" ? "فيديو" : "ملف صوتي"}
- اللغة المستهدفة: ${language}
${promptHint ? `- ملاحظات أو موضوع المقطع: ${promptHint}` : ""}
${fullText ? `- النص الكامل أو التفريغ المتاح: ${fullText}` : ""}

المطلوب:
قم بتوليد قائمة مقاطع ترجمة دقيقة ومتزامنة (Subtitle Cues) تناسب هذا الملف أو النص المزود.
يجب أن ترجع النتيجة كـ JSON Array حصراً بالتنسيق التالي:
[
  {
    "startTime": 0.0,
    "endTime": 3.5,
    "text": "النص أو الجملة المنطوقة هنا"
  },
  {
    "startTime": 4.0,
    "endTime": 8.2,
    "text": "الجملة التالية بالتسلسل الزمني الدقيق"
  }
]
`;

      const primaryModel = (selectedModel && selectedModel.trim()) || "gemini-3.6-flash";
      let rawJson = "[]";
      let usedModel = primaryModel;

      const response = await aiClient.models.generateContent({
        model: primaryModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json"
        }
      });
      if (response.text) {
        rawJson = response.text;
      }

      let parsedCues: any[] = [];
      try {
        parsedCues = JSON.parse(rawJson);
      } catch (err) {
        console.error("Failed to parse Gemini subtitles JSON:", err);
      }

      if (!Array.isArray(parsedCues) || parsedCues.length === 0) {
        return res.status(500).json({ error: "لم يتمكن الذكاء الاصطناعي من توليد الترجمة بشكل صحيح" });
      }

      const newTrack: ServerSubtitleTrack = {
        id: "sub-ai-" + Date.now(),
        label: formatSubtitleTrackProtocol("GEM", language || "de"),
        language,
        cues: normalizeServerSubtitleCues(
          parsedCues.map((c, idx) => ({
            id: `cue-${idx + 1}`,
            startTime: Math.max(0, parseFloat(c.startTime) || 0),
            endTime: Math.max(0.1, parseFloat(c.endTime) || (parseFloat(c.startTime) || 0) + 3),
            text: (c.text || "").trim()
          }))
        ),
        source: "ai",
        uploadedAt: new Date().toISOString()
      };

      if (!item.subtitles) item.subtitles = [];
      item.subtitles.unshift(newTrack);
      saveMediaMeta(list);

      res.json({
        success: true,
        message: `تم توليد الترجمة الذكية بنجاح عبر نموذج ${usedModel}!`,
        track: newTrack,
        file: item
      });
    } catch (e: any) {
      console.error("Generate subtitles error:", e);
      res.status(500).json({ error: e.message || "حدث خطأ أثناء توليد الترجمة بالذكاء الاصطناعي" });
    }
  });

  // 10. Translate Existing Subtitle Track with Gemini (Dual Subtitle Translation)
  app.post("/api/media/:id(*)/translate-subtitles", async (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      try {
        rawId = decodeURIComponent(rawId);
      } catch (e) {}

      const cleanId = rawId.replace(/^book-media-/, "");
      const { trackId, targetLanguage = "ar", sourceLanguage = "de", selectedModel = "gemini-3.6-flash", customPrompt = "", extraPrompt = "", customApiKey, geminiApiKey, cues: clientCues } = req.body;
      const resolvedCustomPrompt = (typeof customPrompt === "string" ? customPrompt : typeof extraPrompt === "string" ? extraPrompt : "").trim().slice(0, 1500);

      const list = loadMediaMeta();
      const libraryItem = list.find((m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId);
      let item: ServerMediaFile | undefined = libraryItem;
      const isBookMediaRequest = rawId.startsWith("book-media-") || Boolean(req.body?.isBookMedia);

      // Search inside books if not found in media list
      let bookMatch: any = null;
      try {
        const books = loadBooksJson();
        for (const b of books) {
          const matchFn = (m: any) => {
            const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
            return (
              m.id === rawId ||
              m.id === cleanId ||
              m.fileName === rawId ||
              m.fileName === cleanId ||
              m.title === rawId ||
              m.title === cleanId ||
              (urlTail && (urlTail === cleanId || urlTail === rawId))
            );
          };

          if (Array.isArray(b.allMedia)) {
            const found = b.allMedia.find(matchFn);
            if (found) { bookMatch = found; break; }
          }
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) {
                const found = p.media.find(matchFn);
                if (found) { bookMatch = found; break; }
              }
            }
          }
          if (bookMatch) break;
        }
      } catch (bErr) {
        console.error("Error finding media in books for translation:", bErr);
      }

      // Transient in-memory working item for book tracks (NEVER saved to media_files.json)
      if (!item && (bookMatch || isBookMediaRequest)) {
        item = {
          id: rawId,
          filename: cleanId,
          originalName: bookMatch?.title || bookMatch?.fileName || cleanId,
          title: bookMatch?.title || cleanId,
          size: 0,
          mimeType: "audio/mpeg",
          type: "audio",
          uploadedAt: new Date().toISOString(),
          url: bookMatch?.url || `/api/media/stream/${encodeURIComponent(cleanId)}`,
          subtitles: Array.isArray(bookMatch?.subtitles) ? [...bookMatch.subtitles] : [],
          primaryTrackId: bookMatch?.primaryTrackId || bookMatch?.subtitles?.[0]?.id
        };
      }

      if (!item && Array.isArray(clientCues) && clientCues.length > 0 && !isBookMediaRequest) {
        item = {
          id: rawId,
          filename: cleanId,
          originalName: cleanId,
          title: cleanId,
          size: 0,
          mimeType: "audio/mpeg",
          type: "audio",
          uploadedAt: new Date().toISOString(),
          url: `/api/media/stream/${encodeURIComponent(cleanId)}`,
          subtitles: [{
            id: trackId || "sub-" + Date.now(),
            label: formatSubtitleTrackProtocol("TRN", sourceLanguage || "de"),
            language: sourceLanguage || "de",
            cues: clientCues,
            source: "transcribe",
            uploadedAt: new Date().toISOString()
          }],
          primaryTrackId: trackId || "sub-" + Date.now()
        };
      }

      if (!item) {
        return res.status(404).json({ error: "الملف غير موجود" });
      }

      // Find source track from item, or bookMatch, or clientCues
      let sourceTrack = item.subtitles?.find((t) => t.id === trackId) || item.subtitles?.[0];
      if (!sourceTrack && bookMatch && Array.isArray(bookMatch.subtitles)) {
        sourceTrack = bookMatch.subtitles.find((t: any) => t.id === trackId) || bookMatch.subtitles[0];
      }

      if ((!sourceTrack || !Array.isArray(sourceTrack.cues) || sourceTrack.cues.length === 0) && Array.isArray(clientCues) && clientCues.length > 0) {
        sourceTrack = {
          id: trackId || "sub-" + Date.now(),
          label: formatSubtitleTrackProtocol("TRN", sourceLanguage || "de"),
          language: sourceLanguage || "de",
          cues: clientCues,
          source: "transcribe",
          uploadedAt: new Date().toISOString()
        };
        if (!item.subtitles) item.subtitles = [];
        item.subtitles.push(sourceTrack);
      }

      if (!sourceTrack || !Array.isArray(sourceTrack.cues) || sourceTrack.cues.length === 0) {
        return res.status(400).json({ error: "لا يوجد مسار ترجمة أصلي أو مقاطع تفريغ لترجمتها" });
      }

      const headerAuth = req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.slice(7).trim()
        : "";
      const headerKey = (req.headers["x-gemini-key"] as string) || "";
      const effectiveGeminiKey =
        (customApiKey && customApiKey.trim()) ||
        (geminiApiKey && geminiApiKey.trim()) ||
        (req.body.userApiKey && req.body.userApiKey.trim()) ||
        (req.body.apiKey && req.body.apiKey.trim()) ||
        headerKey.trim() ||
        headerAuth ||
        process.env.GEMINI_API_KEY ||
        "";
      if (!effectiveGeminiKey) {
        return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير متوفر. يرجى إدخال المفتاح في الإعدادات أو على السيرفر." });
      }

      const aiClient = new GoogleGenAI({ apiKey: effectiveGeminiKey });
      
      const langNameMap: Record<string, string> = {
        ar: "العربية",
        en: "الإنجليزية (English)",
        de: "الألمانية (Deutsch)",
        fr: "الفرنسية (Français)",
        es: "الإسبانية (Español)",
        tr: "التركية (Türkçe)",
        it: "الإيطالية (Italiano)"
      };

      const targetLangName = langNameMap[targetLanguage] || targetLanguage;
      const sourceLangName = langNameMap[sourceLanguage] || sourceLanguage;

      const prompt = `أنت مترجم فوري ومحترف لترجمة محتوى الفيديو والملفات الصوتية بدقة لغوية وتعبيرية وسياقية فائقة.
المهمة:
قم بترجمة مقاطع الترجمة التالية بدقة من ${sourceLangName} إلى ${targetLangName}.
حافظ بدقة على نفس أوقات البداية والنهاية (startTime و endTime) ونفس المعرفات (id).
${resolvedCustomPrompt ? `
تعليمات وأسلوب إضافي مطلوب من المستخدم (التزم به في الصياغة والأسلوب دون تغيير بنية JSON أو المعرفات أو التوقيت):
${resolvedCustomPrompt}
` : ""}
المقاطع الأصلية المطلوب ترجمتها:
${JSON.stringify(sourceTrack.cues.map(c => ({ id: c.id, startTime: c.startTime, endTime: c.endTime, text: c.text })), null, 2)}

الشروط:
1. حافظ على المعنى السياقي السليم والمناسب للترجمة المرئية${resolvedCustomPrompt ? " مع تطبيق تعليمات المستخدم الإضافية أعلاه" : ""}.
2. أرجع النتيجة حصراً كمصفوفة JSON بالتنسيق التالي:
[
  {
    "id": "معرف المقطع",
    "startTime": 0.0,
    "endTime": 3.5,
    "text": "الترجمة هنا باللغة المستهدفة"
  }
]`;

      const primaryModel = (selectedModel && selectedModel.trim()) || "gemini-3.6-flash";
      let rawJson = "[]";
      let usedModel = primaryModel;

      const response = await aiClient.models.generateContent({
        model: primaryModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json"
        }
      });
      if (response.text) {
        rawJson = response.text;
      }

      let translatedCues: any[] = [];
      try {
        translatedCues = JSON.parse(rawJson);
      } catch (err) {
        console.error("Failed to parse Gemini translation JSON:", err);
      }

      if (!Array.isArray(translatedCues) || translatedCues.length === 0) {
        return res.status(500).json({ error: "لم يتمكن الذكاء الاصطناعي من ترجمة المقاطع بشكل صحيح" });
      }

      const sourceCueById = new Map(sourceTrack.cues.map((sc) => [sc.id, sc]));
      const translatedTrack: ServerSubtitleTrack = {
        id: "sub-trans-" + Date.now(),
        label: formatSubtitleTrackProtocol("GEM", targetLanguage || "ar"),
        language: targetLanguage,
        cues: translatedCues.map((c, idx) => {
          const cid = c.id || `cue-trans-${idx + 1}`;
          const matchedSrc = sourceCueById.get(cid);
          return {
            id: cid,
            startTime: Math.max(0, parseFloat(c.startTime) || 0),
            endTime: Math.max(0.1, parseFloat(c.endTime) || (parseFloat(c.startTime) || 0) + 3),
            text: (c.text || "").trim(),
            ...(matchedSrc?.characterId ? { characterId: matchedSrc.characterId } : {}),
            ...(matchedSrc?.characterName ? { characterName: matchedSrc.characterName } : {}),
            ...(matchedSrc?.characterAvatarUrl ? { characterAvatarUrl: matchedSrc.characterAvatarUrl } : {})
          };
        }).filter(c => c.text.length > 0),
        source: "ai",
        uploadedAt: new Date().toISOString()
      };

      if (!item.subtitles) item.subtitles = [];
      // Keep original source track as primary, append translated track as secondary track
      item.subtitles.push(translatedTrack);
      item.primaryTrackId = sourceTrack.id;
      item.secondaryTrackId = translatedTrack.id;
      item.showDualSubtitles = true;
      if (libraryItem && !isBookMediaRequest) {
        saveMediaMeta(list);
      }

      // Sync both sourceTrack and translatedTrack back into the book if this audio is from a book
      try {
        const books = loadBooksJson();
        let bookChanged = false;
        const updateMediaSubtitles = (m: any) => {
          const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
          if (
            m.id === rawId ||
            m.id === cleanId ||
            m.fileName === rawId ||
            m.fileName === cleanId ||
            m.title === rawId ||
            m.title === cleanId ||
            (urlTail && (urlTail === cleanId || urlTail === rawId))
          ) {
            if (!Array.isArray(m.subtitles)) {
              m.subtitles = [];
            }
            if (sourceTrack) {
              const srcIdx = m.subtitles.findIndex((t: any) => t.id === sourceTrack.id);
              if (srcIdx === -1) m.subtitles.push(sourceTrack);
            }
            const transIdx = m.subtitles.findIndex((t: any) => t.id === translatedTrack.id);
            if (transIdx !== -1) {
              m.subtitles[transIdx] = translatedTrack;
            } else {
              m.subtitles.push(translatedTrack);
            }
            m.primaryTrackId = sourceTrack.id;
            m.secondaryTrackId = translatedTrack.id;
            m.showDualSubtitles = true;
            bookChanged = true;
          }
        };

        for (const b of books) {
          if (Array.isArray(b.allMedia)) {
            for (const m of b.allMedia) updateMediaSubtitles(m);
          }
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) {
                for (const m of p.media) updateMediaSubtitles(m);
              }
            }
          }
        }
        if (bookChanged) {
          saveBooksJson(books);
        }
      } catch (bErr) {
        console.error("Error saving translated subtitles to book:", bErr);
      }

      res.json({
        success: true,
        message: `تمت ترجمة المسار إلى ${targetLangName} بنجاح عبر نموذج ${usedModel}! ⚡`,
        track: translatedTrack,
        file: item
      });
    } catch (e: any) {
      console.error("Translate subtitles error:", e);
      res.status(500).json({ error: e.message || "حدث خطأ أثناء ترجمة المسار عبر الذكاء الاصطناعي" });
    }
  });

  // 10.1 Characters Registry (Public on Server for All Users - Name + Avatar Image ONLY)
  const characterAvatarMulter = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }
  });

  app.get("/api/media/characters", (req, res) => {
    try {
      const characters = loadMediaCharacters();
      res.json({ success: true, characters });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "فشل جلب قائمة الشخصيات" });
    }
  });

  app.post("/api/media/characters", characterAvatarMulter.single("avatar"), (req, res) => {
    try {
      const cleanName = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      if (!cleanName) {
        return res.status(400).json({ error: "اسم الشخصية مطلوب" });
      }
      const rawGender = typeof req.body?.gender === "string" ? req.body.gender.trim().toLowerCase() : "";
      if (rawGender !== "male" && rawGender !== "female") {
        return res.status(400).json({ error: "يرجى تحديد جنس الشخصية (ذكر أم أنثى)" });
      }
      const gender: "male" | "female" = rawGender;
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: "صورة الشخصية مطلوبة" });
      }

      const allowedExts = [".jpg", ".jpeg", ".png", ".webp", ".gif"];
      let ext = path.extname(req.file.originalname || "").toLowerCase();
      if (!allowedExts.includes(ext)) {
        const mime = (req.file.mimetype || "").toLowerCase();
        if (mime.includes("png")) ext = ".png";
        else if (mime.includes("webp")) ext = ".webp";
        else if (mime.includes("gif")) ext = ".gif";
        else ext = ".jpg";
      }

      if (!fs.existsSync(CHARACTER_AVATARS_DIR)) {
        fs.mkdirSync(CHARACTER_AVATARS_DIR, { recursive: true });
      }

      const fileName = `char-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
      const diskPath = path.join(CHARACTER_AVATARS_DIR, fileName);
      fs.writeFileSync(diskPath, req.file.buffer);
      const avatarUrl = `/uploads/character_avatars/${fileName}`;

      const chars = loadMediaCharacters();
      const now = new Date().toISOString();
      const newChar: ServerMediaCharacter = {
        id: `char-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        name: cleanName.slice(0, 80),
        avatarUrl,
        gender,
        createdAt: now,
        updatedAt: now
      };
      chars.unshift(newChar);
      saveMediaCharacters(chars);

      res.json({
        success: true,
        message: `تمت إضافة الشخصية "${newChar.name}" وحفظها على السيرفر للجميع`,
        character: newChar,
        characters: chars
      });
    } catch (e: any) {
      console.error("Create character error:", e);
      res.status(500).json({ error: e?.message || "فشل حفظ الشخصية على السيرفر" });
    }
  });

  app.patch("/api/media/characters/:charId", characterAvatarMulter.single("avatar"), (req, res) => {
    try {
      const { charId } = req.params;
      const chars = loadMediaCharacters();
      const target = chars.find((c) => c.id === charId);
      if (!target) {
        return res.status(404).json({ error: "الشخصية غير موجودة" });
      }

      const cleanName = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      if (cleanName) {
        target.name = cleanName.slice(0, 80);
      }

      if (typeof req.body?.gender === "string") {
        const rawGender = req.body.gender.trim().toLowerCase();
        if (rawGender === "male" || rawGender === "female") {
          target.gender = rawGender;
        } else if (rawGender !== "") {
          return res.status(400).json({ error: "يرجى تحديد جنس الشخصية (ذكر أم أنثى)" });
        }
      }

      let oldAvatarToUnlink: string | undefined;
      if (req.file && req.file.buffer) {
        const allowedExts = [".jpg", ".jpeg", ".png", ".webp", ".gif"];
        let ext = path.extname(req.file.originalname || "").toLowerCase();
        if (!allowedExts.includes(ext)) {
          const mime = (req.file.mimetype || "").toLowerCase();
          if (mime.includes("png")) ext = ".png";
          else if (mime.includes("webp")) ext = ".webp";
          else if (mime.includes("gif")) ext = ".gif";
          else ext = ".jpg";
        }
        if (!fs.existsSync(CHARACTER_AVATARS_DIR)) {
          fs.mkdirSync(CHARACTER_AVATARS_DIR, { recursive: true });
        }
        const fileName = `char-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`;
        const diskPath = path.join(CHARACTER_AVATARS_DIR, fileName);
        fs.writeFileSync(diskPath, req.file.buffer);
        oldAvatarToUnlink = target.avatarUrl;
        target.avatarUrl = `/uploads/character_avatars/${fileName}`;
      }

      target.updatedAt = new Date().toISOString();
      saveMediaCharacters(chars);

      if (oldAvatarToUnlink && oldAvatarToUnlink !== target.avatarUrl) {
        unlinkCharacterAvatarIfLocal(oldAvatarToUnlink);
      }

      // Propagate updated name/avatar to existing classified cues in media_files.json & books.json
      try {
        const patchTracks = (subs: any[]) => {
          let dirty = false;
          for (const t of subs) {
            if (!Array.isArray(t?.cues)) continue;
            for (const c of t.cues) {
              if (c && c.characterId === target.id) {
                c.characterName = target.name;
                c.characterAvatarUrl = target.avatarUrl;
                dirty = true;
              }
            }
          }
          return dirty;
        };

        const mediaList = loadMediaMeta();
        let mediaDirty = false;
        for (const m of mediaList) {
          if (Array.isArray(m.subtitles) && patchTracks(m.subtitles)) {
            mediaDirty = true;
          }
        }
        if (mediaDirty) saveMediaMeta(mediaList);

        const books = loadBooksJson();
        let booksDirty = false;
        for (const b of books) {
          if (Array.isArray(b.allMedia)) {
            for (const m of b.allMedia) {
              if (Array.isArray(m.subtitles) && patchTracks(m.subtitles)) booksDirty = true;
            }
          }
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) {
                for (const m of p.media) {
                  if (Array.isArray(m.subtitles) && patchTracks(m.subtitles)) booksDirty = true;
                }
              }
            }
          }
        }
        if (booksDirty) saveBooksJson(books);
      } catch (syncErr) {
        console.warn("Propagate character update warning:", syncErr);
      }

      res.json({
        success: true,
        message: `تم تحديث الشخصية "${target.name}" بنجاح`,
        character: target,
        characters: chars
      });
    } catch (e: any) {
      console.error("Update character error:", e);
      res.status(500).json({ error: e?.message || "فشل تحديث الشخصية" });
    }
  });

  app.delete("/api/media/characters/:charId", (req, res) => {
    try {
      const { charId } = req.params;
      const chars = loadMediaCharacters();
      const idx = chars.findIndex((c) => c.id === charId);
      if (idx === -1) {
        return res.status(404).json({ error: "الشخصية غير موجودة" });
      }
      const [removed] = chars.splice(idx, 1);
      saveMediaCharacters(chars);
      unlinkCharacterAvatarIfLocal(removed.avatarUrl);

      res.json({
        success: true,
        message: `تم حذف الشخصية "${removed.name}"`,
        characters: chars
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "فشل حذف الشخصية" });
    }
  });

  // 10.2 AI Character Classification for Transcript Cues (Classifies each sentence to one of the user-selected characters without translating)
  app.post("/api/media/:id(*)/classify-characters", async (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      try {
        rawId = decodeURIComponent(rawId);
      } catch (e) {}

      const cleanId = rawId.replace(/^book-media-/, "");
      const {
        trackId,
        characterIds,
        selectedModel = "gemini-4-hydrogen",
        customPrompt = "",
        customApiKey,
        geminiApiKey,
        groqApiKey,
        cues: clientCues
      } = req.body || {};

      // STRICT REQUIREMENT: Must select at least 1 character from saved server characters before requesting AI classification
      if (!Array.isArray(characterIds) || characterIds.length === 0) {
        return res.status(400).json({
          error: "لا يمكن تنفيذ الطلب بدون تحديد شخصية واحدة على الأقل. يرجى تحديد الشخصيات أولاً."
        });
      }

      const allCharacters = loadMediaCharacters();
      const charById = new Map(allCharacters.map((c) => [c.id, c]));
      const seenCharIds = new Set<string>();
      const selectedCharacters: ServerMediaCharacter[] = [];
      for (const cid of characterIds) {
        if (typeof cid === "string" && charById.has(cid) && !seenCharIds.has(cid)) {
          seenCharIds.add(cid);
          selectedCharacters.push(charById.get(cid)!);
        }
      }

      if (selectedCharacters.length === 0) {
        return res.status(400).json({
          error: "لم يتم العثور على الشخصيات المحددة. يرجى إضافة أو اختيار شخصية واحدة على الأقل قبل إرسال الطلب."
        });
      }

      const list = loadMediaMeta();
      const libraryItem = list.find((m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId);
      let item: ServerMediaFile | undefined = libraryItem;
      const isBookMediaRequest = rawId.startsWith("book-media-") || Boolean(req.body?.isBookMedia);

      // Search inside books.json if this belongs to an audiobook / digital book
      let bookMatch: any = null;
      try {
        const books = loadBooksJson();
        for (const b of books) {
          const matchFn = (m: any) => {
            const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
            return (
              m.id === rawId ||
              m.id === cleanId ||
              m.fileName === rawId ||
              m.fileName === cleanId ||
              m.title === rawId ||
              m.title === cleanId ||
              (urlTail && (urlTail === cleanId || urlTail === rawId))
            );
          };
          if (Array.isArray(b.allMedia)) {
            const found = b.allMedia.find(matchFn);
            if (found) { bookMatch = found; break; }
          }
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) {
                const found = p.media.find(matchFn);
                if (found) { bookMatch = found; break; }
              }
            }
          }
          if (bookMatch) break;
        }
      } catch (bErr) {
        console.error("Error finding media in books for character classification:", bErr);
      }

      if (!item && (bookMatch || isBookMediaRequest)) {
        item = {
          id: rawId,
          filename: cleanId,
          originalName: bookMatch?.title || bookMatch?.fileName || cleanId,
          title: bookMatch?.title || cleanId,
          size: 0,
          mimeType: bookMatch?.type === "video" ? "video/mp4" : "audio/mpeg",
          type: bookMatch?.type || "audio",
          uploadedAt: new Date().toISOString(),
          url: bookMatch?.url || `/api/media/stream/${encodeURIComponent(cleanId)}`,
          subtitles: Array.isArray(bookMatch?.subtitles) ? [...bookMatch.subtitles] : [],
          primaryTrackId: bookMatch?.primaryTrackId || bookMatch?.subtitles?.[0]?.id
        };
      }

      if (!item && Array.isArray(clientCues) && clientCues.length > 0 && !isBookMediaRequest) {
        item = {
          id: rawId,
          filename: cleanId,
          originalName: cleanId,
          title: cleanId,
          size: 0,
          mimeType: "audio/mpeg",
          type: "audio",
          uploadedAt: new Date().toISOString(),
          url: `/api/media/stream/${encodeURIComponent(cleanId)}`,
          subtitles: [{
            id: trackId || "sub-" + Date.now(),
            label: formatSubtitleTrackProtocol("TRN", "de"),
            language: "de",
            cues: normalizeServerSubtitleCues(clientCues),
            source: "transcribe",
            uploadedAt: new Date().toISOString()
          }],
          primaryTrackId: trackId || "sub-" + Date.now()
        };
      }

      if (!item) {
        return res.status(404).json({ error: "الملف الصوتي غير موجود" });
      }

      let sourceTrack = item.subtitles?.find((t) => t.id === trackId) || item.subtitles?.[0];
      if (!sourceTrack && bookMatch && Array.isArray(bookMatch.subtitles)) {
        sourceTrack = bookMatch.subtitles.find((t: any) => t.id === trackId) || bookMatch.subtitles[0];
        if (sourceTrack) {
          if (!item.subtitles) item.subtitles = [];
          item.subtitles.push(sourceTrack);
        }
      }

      if ((!sourceTrack || !Array.isArray(sourceTrack.cues) || sourceTrack.cues.length === 0) && Array.isArray(clientCues) && clientCues.length > 0) {
        sourceTrack = {
          id: trackId || "sub-" + Date.now(),
          label: formatSubtitleTrackProtocol("TRN", "de"),
          language: "de",
          cues: normalizeServerSubtitleCues(clientCues),
          source: "transcribe",
          uploadedAt: new Date().toISOString()
        };
        if (!item.subtitles) item.subtitles = [];
        item.subtitles.push(sourceTrack);
      }

      if (!sourceTrack || !Array.isArray(sourceTrack.cues) || sourceTrack.cues.length === 0) {
        return res.status(400).json({ error: "لا يوجد نص تفريغ أو جمل لتصنيفها في هذا المسار" });
      }

      const requestedModel = (typeof selectedModel === "string" ? selectedModel.trim() : "") || "gemini-4-hydrogen";
      const isGroq = requestedModel.includes("groq") || requestedModel === "groq-llama-3.3-70b";

      const headerAuth = req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.slice(7).trim()
        : "";
      const bearerApiKey = headerAuth.startsWith("AIza") ? headerAuth : "";
      const headerKey = (req.headers["x-gemini-key"] as string) || "";
      const effectiveGeminiKey =
        (customApiKey && !isGroq && String(customApiKey).trim()) ||
        (geminiApiKey && String(geminiApiKey).trim()) ||
        (req.body.userApiKey && String(req.body.userApiKey).trim()) ||
        (req.body.apiKey && String(req.body.apiKey).trim()) ||
        headerKey.trim() ||
        bearerApiKey ||
        process.env.GEMINI_API_KEY ||
        "";

      const effectiveGroqKey =
        (groqApiKey && String(groqApiKey).trim()) ||
        (customApiKey && isGroq && String(customApiKey).trim()) ||
        process.env.GROQ_API_KEY ||
        "";

      if (isGroq && !effectiveGroqKey) {
        return res.status(500).json({ error: "مفتاح GROQ_API_KEY غير متوفر. يرجى ضبطه أو اختيار نموذج Gemini." });
      }
      if (!isGroq && !effectiveGeminiKey) {
        return res.status(500).json({ error: "مفتاح GEMINI_API_KEY غير متوفر على السيرفر." });
      }

      // Map any legacy/deprecated model identifiers to active supported models
      const resolveActiveGeminiModel = (m: string): string => {
        const lower = m.toLowerCase();
        if (
          !m ||
          lower.includes("1.5") ||
          lower.includes("2.0") ||
          lower === "gemini-pro" ||
          lower.includes("grok")
        ) {
          return "gemini-4-hydrogen";
        }
        return m;
      };

      const activeGeminiModel = resolveActiveGeminiModel(requestedModel);
      const aiClient = !isGroq
        ? new GoogleGenAI({
            apiKey: effectiveGeminiKey,
            httpOptions: {
              headers: {
                "User-Agent": "aistudio-build"
              }
            }
          })
        : null;

      const resolvedCustomPrompt = (typeof customPrompt === "string" ? customPrompt : "").trim().slice(0, 1200);
      const allowedCharMap = new Map(selectedCharacters.map((c) => [c.id, c]));
      const allowedCharByName = new Map(selectedCharacters.map((c) => [c.name.trim().toLowerCase(), c]));
      const charactersListPayload = selectedCharacters.map((c, idx) => ({
        index: idx + 1,
        characterId: c.id,
        name: c.name,
        ...(c.gender ? { gender: c.gender === "male" ? "ذكر (male)" : "أنثى (female)" } : {})
      }));

      const allCues = sourceTrack.cues;
      const BATCH_SIZE = 75;
      const assignmentsByCueId = new Map<string, ServerMediaCharacter>();

      for (let start = 0; start < allCues.length; start += BATCH_SIZE) {
        const batchCues = allCues.slice(start, start + BATCH_SIZE);
        const contextBefore = start > 0 ? allCues.slice(Math.max(0, start - 6), start) : [];

        const systemInstruction = `أنت محلل سياق وحوار متخصص في تصنيف الجمل الصوتية وتحديد المتحدث لكل جملة.
قواعد صارمة جداً:
1. لا تقم بترجمة الجمل ولا تعديل نصوصها أبداً. مهمتك الوحيدة هي تصنيف كل جملة وتحديد الشخصية التي تنطقها من سياق الحوار.
2. يجب أن تختار characterId حصراً من قائمة الشخصيات المحددة أدناه فقط، ولا تخترع أي شخصية أخرى.
3. اعتمد على تسلسل الحوار، الضمائر، جنس الشخصية (ذكر/أنثى)، المخاطبة، نبرة الكلام، والانتقال المنطقي بين الجمل لتحديد المتحدث بدقة لكل جملة.
4. أرجع جميع معرفات الجمل المطلوبة بنفس عددها ومعرفاتها.`;

        const outputFormatHint = isGroq
          ? `أرجع كائن JSON بالشكل التالي:
{ "items": [ { "id": "معرف الجملة", "characterId": "معرف الشخصية من القائمة أعلاه" } ] }`
          : `أرجع مصفوفة JSON تحتوي لكل جملة على:
{ "id": "معرف الجملة", "characterId": "معرف الشخصية من القائمة أعلاه" }`;

        const userPrompt = `الشخصيات المحددة المتاحة لهذا الحوار (مسموح التصنيف ضمنها فقط):
${JSON.stringify(charactersListPayload, null, 2)}
${resolvedCustomPrompt ? `\nملاحظات سياقية إضافية من المستخدم:\n${resolvedCustomPrompt}\n` : ""}
${contextBefore.length > 0 ? `\nجمل سابقة للربط السياقي فقط (لا تُدرجها في الناتج):\n${JSON.stringify(contextBefore.map((c) => ({
  id: c.id,
  text: c.text,
  assignedCharacterId: assignmentsByCueId.get(c.id)?.id || c.characterId || null
})), null, 2)}\n` : ""}
الجمل المطلوب تصنيفها الآن:
${JSON.stringify(batchCues.map((c, idx) => ({ order: start + idx + 1, id: c.id, text: c.text })), null, 2)}

${outputFormatHint}`;

        let rawText = "[]";
        if (isGroq) {
          const resGroq = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${effectiveGroqKey}`
            },
            body: JSON.stringify({
              model: "llama-3.3-70b-versatile",
              temperature: 0.1,
              messages: [
                { role: "system", content: systemInstruction },
                { role: "user", content: userPrompt }
              ],
              response_format: { type: "json_object" }
            })
          });
          if (!resGroq.ok) {
            const errBody = await resGroq.text().catch(() => "");
            throw new Error(`Groq Error (${resGroq.status}): ${errBody}`);
          }
          const groqJson: any = await resGroq.json();
          rawText = groqJson?.choices?.[0]?.message?.content || "[]";
        } else {
          const response = await aiClient!.models.generateContent({
            model: activeGeminiModel,
            contents: userPrompt,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING, description: "The exact cue id from the input list." },
                    characterId: { type: Type.STRING, description: "Exact characterId from the provided characters list." }
                  },
                  required: ["id", "characterId"]
                }
              }
            }
          });
          rawText = (response.text ?? "[]").trim();
        }

        const parsedRaw = safeExtractAndParseJSON<any>(rawText, []);
        const parsedList = Array.isArray(parsedRaw)
          ? parsedRaw
          : Array.isArray(parsedRaw?.items)
          ? parsedRaw.items
          : Array.isArray(parsedRaw?.classifications)
          ? parsedRaw.classifications
          : Array.isArray(parsedRaw?.results)
          ? parsedRaw.results
          : [];
        if (Array.isArray(parsedList)) {
          for (const entry of parsedList) {
            if (!entry || typeof entry !== "object") continue;
            const cueId = typeof entry.id === "string" ? entry.id.trim() : "";
            const rawCharId = typeof entry.characterId === "string" ? entry.characterId.trim() : "";
            const rawCharName = typeof entry.characterName === "string" ? entry.characterName.trim().toLowerCase() : "";
            let matchedChar = allowedCharMap.get(rawCharId);
            if (!matchedChar && rawCharId) {
              matchedChar = allowedCharByName.get(rawCharId.toLowerCase());
            }
            if (!matchedChar && rawCharName) {
              matchedChar = allowedCharByName.get(rawCharName);
            }
            if (cueId && matchedChar) {
              assignmentsByCueId.set(cueId, matchedChar);
            }
          }
        }
      }

      if (assignmentsByCueId.size === 0) {
        return res.status(500).json({ error: "لم يتمكن الذكاء الاصطناعي من تصنيف الجمل بالشخصيات المحددة. جرّب إعادة المحاولة." });
      }

      // Attach characterId, characterName, characterAvatarUrl onto every classified cue in sourceTrack (preserving text & timings untouched)
      sourceTrack.cues = sourceTrack.cues.map((cue) => {
        const assigned = assignmentsByCueId.get(cue.id);
        if (!assigned) return cue;
        return {
          ...cue,
          characterId: assigned.id,
          characterName: assigned.name,
          characterAvatarUrl: assigned.avatarUrl
        };
      });

      // Mirror character classification onto paired tracks in the same file whose cue IDs match (e.g., Arabic translation track)
      if (Array.isArray(item.subtitles)) {
        for (const t of item.subtitles) {
          if (!t || t.id === sourceTrack.id || !Array.isArray(t.cues)) continue;
          t.cues = t.cues.map((c) => {
            const assigned = assignmentsByCueId.get(c.id);
            if (!assigned) return c;
            return {
              ...c,
              characterId: assigned.id,
              characterName: assigned.name,
              characterAvatarUrl: assigned.avatarUrl
            };
          });
        }
      }

      if (libraryItem && !isBookMediaRequest) {
        saveMediaMeta(list);
      }

      // Sync classified track back into books.json so every user viewing the audiobook sees character avatars & names
      try {
        const books = loadBooksJson();
        let bookChanged = false;
        const syncBookMedia = (m: any) => {
          const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
          if (
            m.id === rawId ||
            m.id === cleanId ||
            m.fileName === rawId ||
            m.fileName === cleanId ||
            m.title === rawId ||
            m.title === cleanId ||
            (urlTail && (urlTail === cleanId || urlTail === rawId))
          ) {
            if (!Array.isArray(m.subtitles)) m.subtitles = [];
            const srcIdx = m.subtitles.findIndex((t: any) => t.id === sourceTrack!.id);
            if (srcIdx !== -1) {
              m.subtitles[srcIdx] = sourceTrack;
            } else {
              m.subtitles.push(sourceTrack);
            }
            for (const t of m.subtitles) {
              if (!Array.isArray(t?.cues) || t.id === sourceTrack!.id) continue;
              t.cues = t.cues.map((c: any) => {
                const assigned = assignmentsByCueId.get(c.id);
                if (!assigned) return c;
                return {
                  ...c,
                  characterId: assigned.id,
                  characterName: assigned.name,
                  characterAvatarUrl: assigned.avatarUrl
                };
              });
            }
            bookChanged = true;
          }
        };

        for (const b of books) {
          if (Array.isArray(b.allMedia)) {
            for (const m of b.allMedia) syncBookMedia(m);
          }
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) {
                for (const m of p.media) syncBookMedia(m);
              }
            }
          }
        }
        if (bookChanged) saveBooksJson(books);
      } catch (bErr) {
        console.error("Error syncing classified characters to books.json:", bErr);
      }

      res.json({
        success: true,
        message: `تم تصنيف ${assignmentsByCueId.size} جملة حسب الشخصيات المحددة بنجاح!`,
        classifiedCount: assignmentsByCueId.size,
        track: sourceTrack,
        file: item
      });
    } catch (e: any) {
      console.error("Classify characters error:", e);
      const errInfo = formatStrictModelError(e, req.body?.selectedModel || "gemini-4-hydrogen");
      res.status(errInfo.status).json({ error: errInfo.message });
    }
  });

  // 10.3 Manually Assign or Clear Character on a Single Cue (Saved permanently for all users)
  app.patch("/api/media/:id(*)/cues/:cueId(*)/character", (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      let cueId = req.params.cueId || (req.params as any)[1] || "";
      try { rawId = decodeURIComponent(rawId); } catch {}
      try { cueId = decodeURIComponent(cueId); } catch {}
      const cleanId = rawId.replace(/^book-media-/, "");

      const { trackId, characterId } = req.body || {};
      let assignedChar: ServerMediaCharacter | null = null;
      if (characterId) {
        const chars = loadMediaCharacters();
        assignedChar = chars.find((c) => c.id === characterId) || null;
        if (!assignedChar) {
          return res.status(404).json({ error: "الشخصية المحددة غير موجودة" });
        }
      }

      const patchCue = (c: any) => {
        if (!c || c.id !== cueId) return c;
        const copy = { ...c };
        if (assignedChar) {
          copy.characterId = assignedChar.id;
          copy.characterName = assignedChar.name;
          copy.characterAvatarUrl = assignedChar.avatarUrl;
        } else {
          delete copy.characterId;
          delete copy.characterName;
          delete copy.characterAvatarUrl;
        }
        return copy;
      };

      const list = loadMediaMeta();
      const item = list.find((m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId);
      if (item && Array.isArray(item.subtitles)) {
        for (const t of item.subtitles) {
          if (!Array.isArray(t.cues)) continue;
          if (!trackId || t.id === trackId || t.cues.some((c) => c.id === cueId)) {
            t.cues = t.cues.map(patchCue);
          }
        }
        saveMediaMeta(list);
      }

      let bookSnapshot: any = null;
      try {
        const books = loadBooksJson();
        let bookChanged = false;
        const updateMediaItem = (m: any) => {
          const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
          if (
            m.id === rawId ||
            m.id === cleanId ||
            m.fileName === rawId ||
            m.fileName === cleanId ||
            m.title === rawId ||
            m.title === cleanId ||
            (urlTail && (urlTail === cleanId || urlTail === rawId))
          ) {
            if (Array.isArray(m.subtitles)) {
              for (const t of m.subtitles) {
                if (!Array.isArray(t.cues)) continue;
                if (!trackId || t.id === trackId || t.cues.some((c: any) => c.id === cueId)) {
                  t.cues = t.cues.map(patchCue);
                  bookChanged = true;
                }
              }
              bookSnapshot = {
                id: rawId,
                subtitles: m.subtitles,
                primaryTrackId: m.primaryTrackId,
                secondaryTrackId: m.secondaryTrackId,
                showDualSubtitles: m.showDualSubtitles
              };
            }
          }
        };
        for (const b of books) {
          if (Array.isArray(b.allMedia)) for (const m of b.allMedia) updateMediaItem(m);
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) for (const m of p.media) updateMediaItem(m);
            }
          }
        }
        if (bookChanged) saveBooksJson(books);
      } catch (bErr) {
        console.error("Error updating cue character in books.json:", bErr);
      }

      res.json({
        success: true,
        file: item || bookSnapshot || null
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "فشل تحديث شخصية الجملة" });
    }
  });

  // 10.4 Clear/Remove all character classifications from a media clip
  app.post("/api/media/:id(*)/clear-characters", (req, res) => {
    try {
      let rawId = req.params.id || (req.params as any)[0] || "";
      try { rawId = decodeURIComponent(rawId); } catch {}
      const cleanId = rawId.replace(/^book-media-/, "");

      const stripCueChar = (c: any) => {
        if (!c || typeof c !== "object") return c;
        const copy = { ...c };
        delete copy.characterId;
        delete copy.characterName;
        delete copy.characterAvatarUrl;
        return copy;
      };

      const list = loadMediaMeta();
      const item = list.find((m) => m.id === rawId || m.id === cleanId || m.filename === rawId || m.filename === cleanId);
      if (item && Array.isArray(item.subtitles)) {
        for (const t of item.subtitles) {
          if (Array.isArray(t.cues)) {
            t.cues = t.cues.map(stripCueChar);
          }
        }
        saveMediaMeta(list);
      }

      let bookSnapshot: any = null;
      try {
        const books = loadBooksJson();
        let bookChanged = false;
        const clearInMedia = (m: any) => {
          const urlTail = typeof m.url === "string" ? decodeURIComponent(m.url.split("/").pop() || "") : "";
          if (
            m.id === rawId ||
            m.id === cleanId ||
            m.fileName === rawId ||
            m.fileName === cleanId ||
            m.title === rawId ||
            m.title === cleanId ||
            (urlTail && (urlTail === cleanId || urlTail === rawId))
          ) {
            if (Array.isArray(m.subtitles)) {
              for (const t of m.subtitles) {
                if (Array.isArray(t.cues)) {
                  t.cues = t.cues.map(stripCueChar);
                  bookChanged = true;
                }
              }
              bookSnapshot = {
                id: rawId,
                subtitles: m.subtitles,
                primaryTrackId: m.primaryTrackId,
                secondaryTrackId: m.secondaryTrackId,
                showDualSubtitles: m.showDualSubtitles
              };
            }
          }
        };
        for (const b of books) {
          if (Array.isArray(b.allMedia)) for (const m of b.allMedia) clearInMedia(m);
          if (Array.isArray(b.pages)) {
            for (const p of b.pages) {
              if (Array.isArray(p.media)) for (const m of p.media) clearInMedia(m);
            }
          }
        }
        if (bookChanged) saveBooksJson(books);
      } catch (bErr) {
        console.error("Error clearing characters in books.json:", bErr);
      }

      res.json({
        success: true,
        message: "تم إلغاء تصنيف الشخصيات من هذا المقطع",
        file: item || bookSnapshot || null
      });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "فشل إلغاء تصنيف الشخصيات" });
    }
  });

  // API Route - Conjugate German Verbs using Gemini AI with irregular letters highlight
  app.post("/api/verbs/conjugate", async (req, res) => {
    try {
      const {
        verb,
        selectedModel = "gemini-2.5-flash",
        customApiKey = ""
      } = req.body;

      if (!verb || typeof verb !== "string" || !verb.trim()) {
        return res.status(400).json({ error: "يرجى تحديد الفعل المطلوب تصريفه" });
      }

      const cleanVerb = verb.trim().replace(/[„“"']/g, "");

      const headerAuth = (req.headers.authorization || "").replace("Bearer ", "").trim();
      const headerKey = (req.headers["x-gemini-key"] as string) || "";
      const effectiveGeminiKey =
        (customApiKey && customApiKey.trim()) ||
        (req.body.userApiKey && req.body.userApiKey.trim()) ||
        (req.body.apiKey && req.body.apiKey.trim()) ||
        headerKey.trim() ||
        headerAuth ||
        process.env.GEMINI_API_KEY ||
        "";

      if (!effectiveGeminiKey) {
        return res.status(500).json({
          error: "مفتاح GEMINI_API_KEY غير متوفر. يرجى إدخال مفتاح Gemini في الإعدادات أو على السيرفر."
        });
      }

      const aiClient = new GoogleGenAI({ apiKey: effectiveGeminiKey });

      const prompt = `أنت خبير لغوي متخصص في تصريف الأفعال في اللغة الألمانية (Deutsche Verben Konjugation) وتدريس القواعد لمتعلمي اللغة الألمانية (DaF).
المطلوب: قم بتصريف الفعل التالي بدقة في زمن الحاضر (Präsens) وزمن الماضي بنوعيه: الماضي التام (Perfekt) والماضي البسيط (Präteritum) لجميع الضمائر الشخصية:
الفعل أو الكلمة المطلوبة: "${cleanVerb}"
(إذا كانت الكلمة بالعربية مثل "يسافر" أو "يأكل" أو "يذهب" أو "يحب"، حدد الفعل الألماني المقابل أولاً ثم قم بتصريفه).

1. قاعدة الماضي التام (Perfekt) والفعل المساعد:
- حدد بدقة الفعل المساعد (Hilfsverb) الذي يصرف معه الفعل في الماضي: إما "haben" أو "sein" (مثال: أفعال الحركة والانتقال وتغير الحالة تأخذ sein مثل gehen, fahren, kommen, bleiben, sein... وباقي الأفعال تأخذ haben مثل essen, lernen, machen, trinken, schlafen, mögen...).
- حدد اسم المفعول (Partizip II) بدقة، مثل: gegessen, gefahren, gegangen, gemocht, gelernt...
- قم بتركيب تصريف Perfekt لكل ضمير باستخدام الفعل المساعد المصرف + اسم المفعول:
  * مع haben: habe gegessen, hast gegessen, hat gegessen, haben gegessen, habt gegessen, haben gegessen
  * مع sein: bin gefahren, bist gefahren, ist gefahren, sind gefahren, seid gefahren, sind gefahren

2. قاعدة الماضي البسيط (Präteritum):
- صرّف الفعل في زمن Präteritum لجميع الضمائر الشخصية: ich, du, er (es/sie), wir, ihr, sie (Sie).
- في الأفعال الشاذة، ميز الحرف أو المقطع الشاذ أو المتغير بوسم <span class="irregular-letter">...</span> (مثل aß, sprach, fuhr, ging, war, hatte, mochte, konnte...).

3. قاعدة الحاضر (Präsens) وقاعدة الأوملاوت الصارمة:
- يجب تمييز أي حرف يتغير أو ينحرف في جذر الفعل (Vokalwechsel) أو تصريف شاذ بوسم <span class="irregular-letter">الحرف أو الأحرف المتغيرة فقط</span>.
- في أفعال الكيفية (Modalverben) مثل mögen و können: كلمات المفرد تنحرف كلياً في الجذر والنهاية (mag, magst, mag / kann, kannst, kann)، فتكون بالكامل حمراء: <span class="irregular-letter">mag</span> و <span class="irregular-letter">magst</span>... أما صيغ الجمع فمطابقة للمصدر وبدون أي وسوم.
- إذا كان حرف الأوملاوت موجوداً أصلاً في المصدر (مثل mögen, können, müssen)، فإن بقاءه في صيغ جمع الحاضر (wir mögen, ihr mögt...) هو نظامي ويُمنع منعاً باتاً تلوينه بالأحمر.

نماذج إرشادية مختصرة:
- فعل essen:
  * Hilfsverb: "haben", Partizip II: "gegessen"
  * Präsens: ich esse, du <span class="irregular-letter">i</span>sst, er <span class="irregular-letter">i</span>sst, wir essen, ihr esst, sie essen
  * Perfekt: habe gegessen, hast gegessen, hat gegessen, haben gegessen, habt gegessen, haben gegessen
  * Präteritum: <span class="irregular-letter">aß</span>, <span class="irregular-letter">aß</span>est, <span class="irregular-letter">aß</span>, <span class="irregular-letter">aß</span>en, <span class="irregular-letter">aß</span>t, <span class="irregular-letter">aß</span>en

- فعل fahren:
  * Hilfsverb: "sein", Partizip II: "gefahren"
  * Präsens: ich fahre, du f<span class="irregular-letter">ä</span>hrst, er f<span class="irregular-letter">ä</span>hrt, wir fahren, ihr fahrt, sie fahren
  * Perfekt: bin gefahren, bist gefahren, ist gefahren, sind gefahren, seid gefahren, sind gefahren
  * Präteritum: <span class="irregular-letter">fuhr</span>, <span class="irregular-letter">fuhr</span>st, <span class="irregular-letter">fuhr</span>, <span class="irregular-letter">fuhr</span>en, <span class="irregular-letter">fuhr</span>t, <span class="irregular-letter">fuhr</span>en

يجب أن ترجع النتيجة ككائن JSON حصراً بالتنسيق التالي دون أي مقدمات أو علامات إضافية (بيانات لغوية نقية خالية من أي نصوص حشوية):
{
  "key": "اسم الفعل بالألمانية بصيغة المصدر بأحرف صغيرة بدون علامات تنصيص",
  "title": "اسم الفعل للعرض بالألمانية",
  "arabicMeaning": "المعنى باللغة العربية بكلمة أو كلمتين واضحتين",
  "speechBase": "صيغة المصدر الصالحة للنطق الصوتي بالألمانية",
  "defaultFolder": "المجلد الأنسب: إما 'أفعال غير منتظمة' أو 'أفعال الكيفية (Modalverben)' أو 'أفعال A1 / A2' أو 'أفعال منتظمة'",
  "auxiliary": "haben أو sein",
  "partizip2": "اسم المفعول Partizip II (مثل gegessen أو gefahren)",
  "forms": {
    "ich": "تصريف الحاضر (Präsens) مع تمييز الحروف الشاذة بـ <span class=\\"irregular-letter\\">",
    "du": "تصريف الحاضر مع تمييز الحروف الشاذة",
    "er": "تصريف الحاضر مع تمييز الحروف الشاذة",
    "wir": "تصريف الحاضر",
    "ihr": "تصريف الحاضر",
    "sie": "تصريف الحاضر"
  },
  "plainForms": {
    "ich": "ich + تصريف الحاضر مجرداً من أي وسوم HTML للنطق الصوتي",
    "du": "du + تصريف الحاضر مجرداً",
    "er": "er es sie + تصريف الحاضر مجرداً",
    "wir": "wir + تصريف الحاضر مجرداً",
    "ihr": "ihr + تصريف الحاضر مجرداً",
    "sie": "sie + تصريف الحاضر مجرداً"
  },
  "past": {
    "auxiliary": "haben أو sein",
    "partizip2": "اسم المفعول Partizip II",
    "perfektForms": {
      "ich": "تصريف الماضي التام مع المساعد (مثل habe gegessen أو bin gefahren)",
      "du": "تصريف الماضي التام مع المساعد (مثل hast gegessen أو bist gefahren)",
      "er": "تصريف الماضي التام مع المساعد (مثل hat gegessen أو ist gefahren)",
      "wir": "تصريف الماضي التام مع المساعد (مثل haben gegessen أو sind gefahren)",
      "ihr": "تصريف الماضي التام مع المساعد (مثل habt gegessen أو seid gefahren)",
      "sie": "تصريف الماضي التام مع المساعد (مثل haben gegessen أو sind gefahren)"
    },
    "plainPerfektForms": {
      "ich": "ich + تصريف الماضي التام كاملاً",
      "du": "du + تصريف الماضي التام كاملاً",
      "er": "er + تصريف الماضي التام كاملاً",
      "wir": "wir + تصريف الماضي التام كاملاً",
      "ihr": "ihr + تصريف الماضي التام كاملاً",
      "sie": "sie + تصريف الماضي التام كاملاً"
    },
    "prateritumForms": {
      "ich": "تصريف الماضي البسيط Präteritum (مثل aß أو lernte)",
      "du": "تصريف الماضي البسيط Präteritum (مثل aßest أو lerntest)",
      "er": "تصريف الماضي البسيط Präteritum (مثل aß أو lernte)",
      "wir": "تصريف الماضي البسيط Präteritum (مثل aßen أو lernten)",
      "ihr": "تصريف الماضي البسيط Präteritum (مثل aßt أو lerntet)",
      "sie": "تصريف الماضي البسيط Präteritum (مثل aßen أو lernten)"
    },
    "plainPrateritumForms": {
      "ich": "ich + تصريف الماضي البسيط",
      "du": "du + تصريف الماضي البسيط",
      "er": "er + تصريف الماضي البسيط",
      "wir": "wir + تصريف الماضي البسيط",
      "ihr": "ihr + تصريف الماضي البسيط",
      "sie": "sie + تصريف الماضي البسيط"
    }
  }
};`;

      const primaryModel = (selectedModel && selectedModel.trim()) || "gemini-3.6-flash";
      const isGroq = primaryModel.includes("groq") || primaryModel === "groq-llama-3.3-70b";
      const effectiveGroqKey = (req.body.groqApiKey as string) || (customApiKey && isGroq ? customApiKey : "") || process.env.GROQ_API_KEY || "";

      let rawJson = "";
      let modelUsed = primaryModel;

      // Strict single-model execution (no hidden fallback switching)
      if (isGroq) {
        if (!effectiveGroqKey) {
          return res.status(400).json({ error: "مفتاح Groq API غير مكوّن. يرجى إضافته في الإعدادات أو اختيار موديل آخر." });
        }
        try {
          const resGroq = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${effectiveGroqKey}`
            },
            body: JSON.stringify({
              model: "llama-3.3-70b-versatile",
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: "You are an expert German linguist. Always reply with valid JSON only." },
                { role: "user", content: prompt }
              ],
              temperature: 0.1
            })
          });
          if (!resGroq.ok) {
            const errData = await resGroq.json().catch(() => ({}));
            const errInfo = formatStrictModelError(errData?.error?.message || `HTTP ${resGroq.status}`, "Groq Llama 3.3");
            return res.status(errInfo.status).json({ error: errInfo.message });
          }
          const dataGroq = await resGroq.json();
          rawJson = dataGroq?.choices?.[0]?.message?.content || "";
          modelUsed = "groq-llama-3.3-70b";
        } catch (groqErr: any) {
          const errInfo = formatStrictModelError(groqErr, "Groq Llama 3.3");
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      } else {
        if (!effectiveGeminiKey) {
          return res.status(400).json({ error: "مفتاح Gemini API غير مكوّن. يرجى إضافته في الإعدادات." });
        }
        const geminiTargetModel = primaryModel.includes("grok") ? "gemini-3.6-flash" : primaryModel;
        try {
          const response = await aiClient.models.generateContent({
            model: geminiTargetModel,
            contents: prompt,
            config: {
              responseMimeType: "application/json"
            }
          });
          rawJson = response.text || "";
          modelUsed = geminiTargetModel;
        } catch (gemErr: any) {
          const errInfo = formatStrictModelError(gemErr, geminiTargetModel);
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      }

      let parsedData: any = null;
      try {
        parsedData = safeExtractAndParseJSON(rawJson, null);
      } catch (err) {
        console.error("Failed to parse verb conjugation JSON:", err);
      }

      if (!parsedData || !parsedData.forms || !parsedData.forms.ich) {
        return res.status(500).json({ error: "لم يتمكن الذكاء الاصطناعي من تصريف الفعل بالشكل الصحيح" });
      }

      // Ensure strict adherence: if infinitive already has the vowel (e.g. 'ö' in 'mögen', 'können', 'müssen')
      // and plural forms (wir, ihr, sie) merely use that original vowel, strip unwanted irregular spans!
      if (parsedData && parsedData.forms && parsedData.key) {
        const infKey = (parsedData.key || "").trim().toLowerCase();
        const baseStem = infKey.replace(/en$|n$/, "");
        
        // For verbs other than 'sein' (which is completely irregular/suppletive):
        // Ensure modal verbs mögen & können have full singular forms in red (mag, magst, mag / kann, kannst, kann)
        if (infKey === "mögen") {
          parsedData.forms.ich = "<span class=\"irregular-letter\">mag</span>";
          parsedData.forms.du = "<span class=\"irregular-letter\">magst</span>";
          parsedData.forms.er = "<span class=\"irregular-letter\">mag</span>";
        } else if (infKey === "können") {
          parsedData.forms.ich = "<span class=\"irregular-letter\">kann</span>";
          parsedData.forms.du = "<span class=\"irregular-letter\">kannst</span>";
          parsedData.forms.er = "<span class=\"irregular-letter\">kann</span>";
        } else if (infKey === "haben") {
          parsedData.forms.ich = "habe";
          parsedData.forms.du = "<span class=\"irregular-letter\">hast</span>";
          parsedData.forms.er = "<span class=\"irregular-letter\">hat</span>";
          parsedData.forms.wir = "haben";
          parsedData.forms.ihr = "habt";
          parsedData.forms.sie = "haben";
        }

        if (infKey !== "sein") {
          const pluralPronouns: Array<"wir" | "ihr" | "sie"> = ["wir", "ihr", "sie"];
          for (const p of pluralPronouns) {
            if (typeof parsedData.forms[p] === "string") {
              const rawVal = parsedData.forms[p];
              const plainVal = rawVal.replace(/<[^>]+>/g, "").trim();
              
              // Standard regular endings:
              // wir / sie -> stem + "en" or stem + "n"
              // ihr -> stem + "t" or stem + "et"
              const expectedWirSie1 = baseStem + "en";
              const expectedWirSie2 = baseStem + "n";
              const expectedIhr1 = baseStem + "t";
              const expectedIhr2 = baseStem + "et";
              
              if (
                ((p === "wir" || p === "sie") && (plainVal === expectedWirSie1 || plainVal === expectedWirSie2)) ||
                (p === "ihr" && (plainVal === expectedIhr1 || plainVal === expectedIhr2))
              ) {
                // It is completely regular relative to the infinitive stem! Keep it pure plain text.
                parsedData.forms[p] = plainVal;
              }
            }
          }
        }
      }

      // Guarantee past structure & auxiliary
      const aux = (parsedData.auxiliary || (parsedData.past && parsedData.past.auxiliary) || "haben").toLowerCase().includes("sein") ? "sein" : "haben";
      const p2 = parsedData.partizip2 || (parsedData.past && parsedData.past.partizip2) || "";
      if (!parsedData.past) {
        parsedData.past = {};
      }
      parsedData.past.auxiliary = aux;
      parsedData.past.partizip2 = p2;
      parsedData.auxiliary = aux;
      parsedData.partizip2 = p2;

      res.json({
        success: true,
        verbData: parsedData,
        modelUsed: modelUsed
      });
    } catch (e: any) {
      console.error("Verb conjugation error:", e);
      res.status(500).json({ error: e.message || "حدث خطأ أثناء تصريف الفعل عبر الذكاء الاصطناعي" });
    }
  });

  // API Route - Test AI connectivity for Verbs
  app.post("/api/verbs/test-ai", async (req, res) => {
    try {
      const { selectedModel = "gemini-3.6-flash", customApiKey = "" } = req.body;
      const isGroq = selectedModel.includes("groq") || selectedModel === "groq-llama-3.3-70b";
      const headerAuth = (req.headers.authorization || "").replace("Bearer ", "").trim();
      const headerKey = (req.headers["x-gemini-key"] as string) || "";
      const effectiveGroqKey = (req.body.groqApiKey as string) || (customApiKey && isGroq ? customApiKey : "") || process.env.GROQ_API_KEY || "";
      const effectiveGeminiKey =
        (customApiKey && !isGroq && customApiKey.trim()) ||
        (req.body.userApiKey && req.body.userApiKey.trim()) ||
        (req.body.apiKey && req.body.apiKey.trim()) ||
        headerKey.trim() ||
        headerAuth ||
        process.env.GEMINI_API_KEY ||
        "";

      if (isGroq) {
        if (!effectiveGroqKey) {
          return res.status(400).json({ error: "لا يوجد مفتاح Groq API. يرجى إدخال مفتاح Groq." });
        }
        const resGroq = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${effectiveGroqKey}`
          },
          body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            messages: [{ role: "user", content: "ping" }],
            max_tokens: 2
          })
        });
        if (!resGroq.ok) {
          const errData = await resGroq.json().catch(() => ({}));
          throw new Error(errData?.error?.message || `Groq status ${resGroq.status}`);
        }
        return res.json({
          success: true,
          message: `تم الاتصال بنجاح بمحرك Groq Llama 3.3 70B! الذكاء الاصطناعي جاهز للعمل.`,
          reply: "OK"
        });
      }

      if (!effectiveGeminiKey) {
        return res.status(400).json({ error: "لا يوجد مفتاح Gemini API. يرجى إدخال مفتاح Gemini." });
      }

      const aiClient = new GoogleGenAI({ apiKey: effectiveGeminiKey });
      let testModel = selectedModel.trim() || "gemini-3.6-flash";
      if (testModel.includes("grok")) testModel = "gemini-3.6-flash";

      const result = await aiClient.models.generateContent({
        model: testModel,
        contents: "Respond only with: OK"
      });

      res.json({
        success: true,
        message: `تم الاتصال بنجاح بنموذج ${testModel}! الذكاء الاصطناعي جاهز للعمل.`,
        reply: result.text?.trim() || "OK"
      });
    } catch (e: any) {
      console.error("Test AI error:", e);
      const errInfo = formatStrictModelError(e, req.body?.selectedModel || "gemini-3.6-flash");
      res.status(errInfo.status).json({ error: errInfo.message });
    }
  });

  // API Route - Translate Shadowing Sentences using Gemini AI
  app.post("/api/shadowing/translate-sentences", async (req, res) => {
    try {
      const {
        sentences = [],
        rawText = "",
        sourceLanguage = "de",
        targetLanguage = "ar",
        selectedModel = "gemini-3.8-flash",
        customPrompt = "",
        extraPrompt = "",
        customApiKey = ""
      } = req.body;
      const resolvedCustomPrompt = (typeof customPrompt === "string" ? customPrompt : typeof extraPrompt === "string" ? extraPrompt : "").trim().slice(0, 1500);

      if (!Array.isArray(sentences) || sentences.length === 0) {
        return res.status(400).json({ error: "قائمة الجمل فارغة أو غير صحيحة" });
      }

      const headerAuth = (req.headers.authorization || "").replace("Bearer ", "").trim();
      const headerKey = (req.headers["x-gemini-key"] as string) || "";
      const effectiveGeminiKey =
        (customApiKey && customApiKey.trim()) ||
        (req.body.userApiKey && req.body.userApiKey.trim()) ||
        (req.body.apiKey && req.body.apiKey.trim()) ||
        headerKey.trim() ||
        headerAuth ||
        process.env.GEMINI_API_KEY ||
        "";

      if (!effectiveGeminiKey) {
        return res.status(500).json({
          error: "مفتاح GEMINI_API_KEY غير متوفر. يرجى ضبط مفتاح Gemini في الإعدادات."
        });
      }

      const aiClient = new GoogleGenAI({ apiKey: effectiveGeminiKey });

      const langNameMap: Record<string, string> = {
        ar: "العربية",
        en: "الإنجليزية (English)",
        de: "الألمانية (Deutsch)",
        fr: "الفرنسية (Français)",
        es: "الإسبانية (Español)",
        tr: "التركية (Türkçe)",
        it: "الإيطالية (Italiano)",
        ru: "الروسية (Russian)",
        zh: "الصينية (Chinese)",
        ja: "اليابانية (Japanese)",
        ko: "الكورية (Korean)"
      };

      const targetLangName = langNameMap[targetLanguage] || targetLanguage || "العربية";
      const sourceLangName = langNameMap[sourceLanguage] || sourceLanguage || "اللغة الأصلية";

      const prompt = `أنت مترجم لغوي فوري ومحترف لتدريب الشادوينج (Shadowing) والنطق السليم.
المهمة:
قم بترجمة الجمل والعبارات التالية بدقة وسلاسة وسياق طبيعي من ${sourceLangName} إلى ${targetLangName}.
حافظ بدقة على المعرف (id) لكل جملة لربط الترجمة بالجملة الأصلية.
${resolvedCustomPrompt ? `
تعليمات وأسلوب إضافي مطلوب من المستخدم (التزم به في الصياغة والأسلوب دون تغيير بنية JSON أو المعرفات):
${resolvedCustomPrompt}
` : ""}
قائمة الجمل الأصلية:
${JSON.stringify(sentences.map((s: any, idx: number) => ({ id: s.id || `sent-${idx + 1}`, text: s.text || "" })), null, 2)}

الشروط:
1. حافظ على المعنى السياقي السليم، والصياغة الطبيعية والمفهومة${resolvedCustomPrompt ? " مع تطبيق تعليمات المستخدم الإضافية أعلاه" : ""}.
2. أرجع النتيجة حصراً كمصفوفة JSON بالتنسيق التالي بدون أي نصوص إضافية:
[
  {
    "id": "معرف الجملة نفسه",
    "translation": "الترجمة هنا باللغة ${targetLangName}"
  }
]`;

      const primaryModel = (selectedModel && selectedModel.trim()) || "gemini-3.8-flash";
      let rawJson = "[]";
      let usedModel = primaryModel;

      const response = await aiClient.models.generateContent({
        model: primaryModel,
        contents: prompt,
        config: {
          responseMimeType: "application/json"
        }
      });
      if (response.text) {
        rawJson = response.text;
      }

      let parsedResults: any[] = [];
      try {
        parsedResults = JSON.parse(rawJson);
      } catch (err) {
        console.error("Failed to parse Gemini Shadowing translation JSON:", err);
      }

      if (!Array.isArray(parsedResults) || parsedResults.length === 0) {
        return res.status(500).json({ error: "لم يتمكن الذكاء الاصطناعي من توليد الترجمات المطلوبة" });
      }

      const translationsMap: Record<string, string> = {};
      parsedResults.forEach((item: any) => {
        if (item.id && typeof item.translation === "string") {
          translationsMap[item.id] = item.translation.trim();
        }
      });

      res.json({
        success: true,
        usedModel,
        translations: translationsMap,
        count: Object.keys(translationsMap).length
      });
    } catch (e: any) {
      console.error("Translate shadowing sentences error:", e);
      const errInfo = formatStrictModelError(e, req.body?.selectedModel || "gemini-3.8-flash");
      res.status(errInfo.status).json({ error: errInfo.message });
    }
  });

  // ==========================================
  // 📚 INTERACTIVE BOOKS STORAGE & BACKGROUND JOB PIPELINE (Isolated like Media Player)
  // ==========================================
  const BOOKS_TEMP_DIR = path.join(process.cwd(), "uploads", "temp_books");

  // Ensure directories exist outside of public/ and src/ (isolated from Vite watcher)
  if (!fs.existsSync(BOOKS_DIR)) {
    try {
      fs.mkdirSync(BOOKS_DIR, { recursive: true });
    } catch (e) {}
  }
  if (!fs.existsSync(BOOKS_TEMP_DIR)) {
    try {
      fs.mkdirSync(BOOKS_TEMP_DIR, { recursive: true });
    } catch (e) {}
  }

  // Initial books list starts empty (no pre-seeded default books)
  const INITIAL_SERVER_BOOKS: any[] = [];

  function loadBooksJson(): any[] {
    try {
      if (fs.existsSync(BOOKS_META_PATH)) {
        const raw = fs.readFileSync(BOOKS_META_PATH, "utf-8").trim();
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) return parsed;
        }
      }
    } catch (e) {
      console.warn("Failed reading books.json:", e);
    }
    try {
      fs.writeFileSync(BOOKS_META_PATH, JSON.stringify(INITIAL_SERVER_BOOKS, null, 2), "utf-8");
    } catch (e) {}
    return INITIAL_SERVER_BOOKS;
  }

  function saveBooksJson(list: any[]) {
    try {
      fs.writeFileSync(BOOKS_META_PATH, JSON.stringify(list, null, 2), "utf-8");
    } catch (e) {
      console.error("Error saving books.json:", e);
    }
  }

  loadBooksJson();

  // Serve static files in /uploads/books with HTTP Byte-Range Streaming and CORS (Same as Media Player)
  app.use(
    "/uploads/books",
    express.static(BOOKS_DIR, {
      setHeaders: (res) => {
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Access-Control-Allow-Origin", "*");
      }
    })
  );

  // Fallback for public/uploads/books legacy paths
  const LEGACY_BOOKS_DIR = path.join(process.cwd(), "public", "uploads", "books");
  if (fs.existsSync(LEGACY_BOOKS_DIR)) {
    app.use(
      "/uploads/books",
      express.static(LEGACY_BOOKS_DIR, {
        setHeaders: (res) => {
          res.setHeader("Accept-Ranges", "bytes");
          res.setHeader("Access-Control-Allow-Origin", "*");
        }
      })
    );
  }

  // Natural string sort
  function naturalSort(a: string, b: string): number {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  }

  // Recursive directory scanner
  function listAllFiles(dir: string, baseDir: string = dir): string[] {
    let out: string[] = [];
    if (!fs.existsSync(dir)) return out;
    const items = fs.readdirSync(dir);
    for (const item of items) {
      const full = path.join(dir, item);
      const st = fs.statSync(full);
      if (st.isDirectory()) {
        out = out.concat(listAllFiles(full, baseDir));
      } else {
        out.push(path.relative(baseDir, full).replace(/\\/g, "/"));
      }
    }
    return out;
  }

  // In-memory background jobs registry (The YouTube Pattern)
  interface BookUploadJob {
    jobId: string;
    bookId: string;
    status: "uploading" | "extracting" | "indexing" | "completed" | "error";
    progress: number;
    message: string;
    book?: any;
    error?: string;
    createdAt: number;
  }
  const bookUploadJobs = new Map<string, BookUploadJob>();

  // Cleanup old jobs after 1 hour
  setInterval(() => {
    const oneHourAgo = Date.now() - 3600 * 1000;
    for (const [id, j] of bookUploadJobs.entries()) {
      if (j.createdAt < oneHourAgo) bookUploadJobs.delete(id);
    }
  }, 10 * 60 * 1000);

  // Helper: Assemble Book from extracted folder
  function catalogBookFromFolder(bookId: string, targetDir: string, defaultTitle?: string): any {
    const allFiles = listAllFiles(targetDir);

    let parsedManifest: any = null;
    let parsedContent: any = null;

    for (const rel of allFiles) {
      const lower = rel.toLowerCase();
      if (lower.endsWith("book.json") || lower.endsWith("_book.json")) {
        try {
          parsedManifest = JSON.parse(fs.readFileSync(path.join(targetDir, rel), "utf-8"));
        } catch (e) {}
      }
      if (lower.endsWith("content.json") || lower.endsWith("_content.json")) {
        try {
          parsedContent = JSON.parse(fs.readFileSync(path.join(targetDir, rel), "utf-8"));
        } catch (e) {}
      }
    }

    const imgExts = [".jpg", ".jpeg", ".png", ".webp", ".svg"];
    const audExts = [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".opus", ".flac"];
    const vidExts = [".mp4", ".webm", ".mov", ".mkv", ".m4v"];

    const imageFiles: string[] = [];
    const audioFiles: string[] = [];
    const videoFiles: string[] = [];

    for (const rel of allFiles) {
      const ext = path.extname(rel).toLowerCase();
      if (imgExts.includes(ext)) imageFiles.push(rel);
      else if (audExts.includes(ext)) audioFiles.push(rel);
      else if (vidExts.includes(ext)) videoFiles.push(rel);
    }

    imageFiles.sort(naturalSort);
    audioFiles.sort(naturalSort);
    videoFiles.sort(naturalSort);

    const allMedia: any[] = [];

    audioFiles.forEach((rel, idx) => {
      const filename = path.basename(rel);
      const nameWithoutExt = path.basename(rel, path.extname(rel));
      const numMatch = filename.match(/\d+/);
      const trackNum = numMatch ? numMatch[0] : String(idx + 1).padStart(2, "0");

      let pageNum: number | undefined;
      const pageMatch = filename.match(/(?:page|seite|p|s)[-_]?0*(\d+)/i);
      if (pageMatch) pageNum = parseInt(pageMatch[1], 10);

      allMedia.push({
        id: `media-audio-${idx + 1}-${Date.now()}`,
        trackNumber: trackNum,
        title: nameWithoutExt.replace(/[_-]/g, " "),
        type: "audio",
        fileName: filename,
        url: `/uploads/books/${bookId}/${rel}`,
        pageNumber: pageNum
      });
    });

    videoFiles.forEach((rel, idx) => {
      const filename = path.basename(rel);
      const nameWithoutExt = path.basename(rel, path.extname(rel));
      allMedia.push({
        id: `media-video-${idx + 1}-${Date.now()}`,
        title: nameWithoutExt.replace(/[_-]/g, " "),
        type: "video",
        fileName: filename,
        url: `/uploads/books/${bookId}/${rel}`
      });
    });

    const pages: any[] = [];

    if (parsedContent && Array.isArray(parsedContent.book_parts) && parsedContent.book_parts[0]?.pages) {
      const publisherPages = parsedContent.book_parts[0].pages;
      publisherPages.forEach((p: any) => {
        const imgRel = imageFiles.find((f) => path.basename(f) === p.page_img) || "";
        const pageMediaList: any[] = [];

        if (Array.isArray(p.media)) {
          p.media.forEach((m: any, mIdx: number) => {
            const fileRel = [...audioFiles, ...videoFiles].find((f) => path.basename(f) === m.file_name);
            const mUrl = fileRel ? `/uploads/books/${bookId}/${fileRel}` : `/uploads/media/audio.mp3`;

            const mediaItem: any = {
              id: m.media_id || `media-${p.page}-${mIdx}`,
              trackNumber: m.title ? m.title.split("–")[0]?.trim() : String(mIdx + 1),
              title: m.title || m.file_name || "مقطع صوتي",
              type: m.type === "video" ? "video" : "audio",
              fileName: m.file_name || "track.mp3",
              url: mUrl,
              pageNumber: p.page
            };
            pageMediaList.push(mediaItem);
            if (!allMedia.some((existing) => existing.id === mediaItem.id)) {
              allMedia.push(mediaItem);
            }
          });
        }

        pages.push({
          pageNumber: p.page,
          displayLabel: String(p.page),
          pageImage: imgRel ? `/uploads/books/${bookId}/${imgRel}` : "",
          media: pageMediaList
        });
      });
    } else if (imageFiles.length > 0) {
      imageFiles.forEach((rel, idx) => {
        const pageNum = idx + 1;
        const pageMedia = allMedia.filter(
          (m) => m.pageNumber === pageNum || (m.trackNumber && parseInt(m.trackNumber, 10) === pageNum)
        );

        pages.push({
          pageNumber: pageNum,
          displayLabel: String(pageNum),
          pageImage: `/uploads/books/${bookId}/${rel}`,
          media: pageMedia
        });
      });
    } else {
      pages.push({
        pageNumber: 1,
        displayLabel: "1",
        pageImage: "",
        media: allMedia
      });
    }

    let bookTitle = defaultTitle && defaultTitle.trim() ? defaultTitle.trim() : "";
    let bookSubtitle = "Kurs- und Arbeitsbuch";

    if (parsedManifest) {
      if (!bookTitle && parsedManifest.title) bookTitle = parsedManifest.title;
      if (parsedManifest.subtitle) bookSubtitle = parsedManifest.subtitle;
    }
    if (!bookTitle) {
      bookTitle = "كتاب تفاعلي";
    }

    let coverUrl = "";
    if (parsedManifest?.cover_img) {
      const foundCover = imageFiles.find((f) => path.basename(f) === parsedManifest.cover_img);
      if (foundCover) coverUrl = `/uploads/books/${bookId}/${foundCover}`;
    }
    if (!coverUrl && imageFiles.length > 0) {
      coverUrl = `/uploads/books/${bookId}/${imageFiles[0]}`;
    }

    return {
      id: bookId,
      title: bookTitle,
      subtitle: bookSubtitle,
      author: parsedManifest?.author || "Hueber Verlag",
      coverImage: coverUrl,
      totalPages: pages.length,
      pages: pages,
      allMedia: allMedia,
      createdAt: new Date().toISOString()
    };
  }

  // Multer disk storage for raw streaming uploads to isolated temp_books folder
  const diskJobStorage = multer.diskStorage({
    destination: (req, file, cb) => {
      if (!fs.existsSync(BOOKS_TEMP_DIR)) {
        fs.mkdirSync(BOOKS_TEMP_DIR, { recursive: true });
      }
      cb(null, BOOKS_TEMP_DIR);
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      const unique = Date.now() + "-" + Math.round(Math.random() * 1e6);
      cb(null, `book-job-${unique}${ext}`);
    }
  });

  const uploadJobMulter = multer({
    storage: diskJobStorage,
    limits: { fileSize: 2048 * 1024 * 1024 } // 2GB max
  });

  // 1. GET ALL BOOKS
  app.get("/api/books", (req, res) => {
    try {
      const books = loadBooksJson();
      res.json({ success: true, books });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Failed loading books" });
    }
  });

  // 2. GET SINGLE BOOK
  app.get("/api/books/:id", (req, res) => {
    try {
      const books = loadBooksJson();
      const found = books.find((b: any) => b.id === req.params.id);
      if (!found) {
        return res.status(404).json({ error: "الكتاب غير موجود" });
      }
      res.json({ success: true, book: found });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Failed loading book" });
    }
  });

  // 3. 🚀 HIGH-SPEED 2-PHASE UPLOAD ENDPOINT (The YouTube Pattern)
  // Phase 1: Receives file onto disk and replies with 200 OK within 20ms of reaching 100%
  // Phase 2: Background worker unpacks and indexes on disk without holding or dropping HTTP sockets
  app.post("/api/books/upload-job", uploadJobMulter.single("file"), (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "الرجاء اختيار ملف الكتاب للرفع" });
      }

      const jobId = `job-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const bookId = `book-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const tempPath = req.file.path;
      const originalName = req.file.originalname;
      const customTitle = (req.body.title && typeof req.body.title === "string") ? req.body.title.trim() : "";

      const initialJob: BookUploadJob = {
        jobId,
        bookId,
        status: "extracting",
        progress: 10,
        message: "تم استلام الحزمة بنجاح على القرص الصلب، جاري فك الضغط التلقائي...",
        createdAt: Date.now()
      };
      bookUploadJobs.set(jobId, initialJob);

      // IMMEDIATELY RETURN 200 OK TO THE BROWSER!
      // This guarantees the upload socket is gracefully closed with success (never timeouts or 404s at 100%)
      res.json({
        success: true,
        jobId,
        bookId,
        message: "تم استلام الملف بنجاح وبدأت المعالجة على القرص الصلب"
      });

      // ─── Phase 2: Background Worker (Non-blocking) ─────────────────────────
      (async () => {
        try {
          const targetDir = path.join(BOOKS_DIR, bookId);
          if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir, { recursive: true });
          }

          const isZip = originalName.toLowerCase().endsWith(".zip") ||
            originalName.toLowerCase().endsWith(".epub") ||
            req.file?.mimetype?.includes("zip");

          if (isZip) {
            let unzipped = false;
            
            // 1. Try Windows native tar (Available in Windows 10/11 by default, extracts zip at C-speed)
            if (process.platform === "win32") {
              try {
                await execFileAsync("tar.exe", ["-xf", tempPath, "-C", targetDir]);
                unzipped = true;
                console.log(`[Books Worker] Extracted via native Windows tar in seconds`);
              } catch (winTarErr: any) {
                console.warn("[Books Worker] Windows tar attempt note:", winTarErr?.message);
              }
            }

            // 2. Try native Linux unzip
            if (!unzipped) {
              try {
                await execFileAsync("unzip", ["-q", "-o", tempPath, "-d", targetDir]);
                unzipped = true;
                console.log(`[Books Worker] Extracted via native Linux unzip in seconds`);
              } catch (e: any) {
                console.warn("[Books Worker] Native unzip notice, trying fallbacks:", e?.message);
              }
            }

            // 3. Fallback: Pure JSZip in chunks
            if (!unzipped) {
              console.log(`[Books Worker] Using streaming JSZip fallback...`);
              const zipBuffer = fs.readFileSync(tempPath);
              const zip = await JSZip.loadAsync(zipBuffer);
              for (const rel of Object.keys(zip.files)) {
                const entry = zip.files[rel];
                if (entry.dir || rel.includes("__MACOSX") || rel.includes(".DS_Store")) continue;
                const cleanRel = rel.replace(/^(\.\/|\/)+/, "");
                const dest = path.join(targetDir, cleanRel);
                const parent = path.dirname(dest);
                if (!fs.existsSync(parent)) fs.mkdirSync(parent, { recursive: true });
                fs.writeFileSync(dest, await entry.async("nodebuffer"));
              }
            }
          } else {
            // Direct file uploaded
            fs.copyFileSync(tempPath, path.join(targetDir, originalName));
          }

          // Cleanup raw temp file
          try {
            if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
          } catch (e) {}

          const currentJob = bookUploadJobs.get(jobId);
          if (currentJob) {
            currentJob.status = "indexing";
            currentJob.progress = 80;
            currentJob.message = "جاري فهرسة صفحات الكتاب وربط الصوتيات والفيديوهات...";
          }

          // Catalog pages & manifest
          const finalBook = catalogBookFromFolder(bookId, targetDir, customTitle || path.basename(originalName, path.extname(originalName)).replace(/[_-]/g, " "));

          const existingList = loadBooksJson();
          existingList.unshift(finalBook);
          saveBooksJson(existingList);

          if (currentJob) {
            currentJob.status = "completed";
            currentJob.progress = 100;
            currentJob.message = "تم حفظ وفهرسة الكتاب بنجاح!";
            currentJob.book = finalBook;
          }

          console.log(`[Books Server] Job ${jobId} completed successfully! Book "${finalBook.title}" (${finalBook.pages.length} pages, ${finalBook.allMedia.length} tracks)`);
        } catch (workerErr: any) {
          console.error(`[Books Server] Job ${jobId} failed in background:`, workerErr);
          const currentJob = bookUploadJobs.get(jobId);
          if (currentJob) {
            currentJob.status = "error";
            currentJob.error = workerErr?.message || "فشل فك ضغط أو فهرسة الكتاب على السيرفر";
          }
        }
      })();
    } catch (err: any) {
      console.error("[Books Server] Failed accepting book upload:", err);
      res.status(500).json({ error: err?.message || "فشل بدء مهمة رفع الكتاب" });
    }
  });

  // 4. GET JOB STATUS
  app.get("/api/books/jobs/:jobId", (req, res) => {
    const job = bookUploadJobs.get(req.params.jobId);
    if (!job) {
      return res.status(404).json({ error: "المهمة غير موجودة أو انتهت مهلتها" });
    }
    res.json({ success: true, job });
  });

  // 5. DIRECT UPLOAD FALLBACK (Synchronous single request)
  app.post("/api/books/upload", uploadJobMulter.any(), async (req, res) => {
    try {
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) {
        return res.status(400).json({ error: "لم يتم اختيار أي ملفات" });
      }

      const primary = files[0];
      const bookId = `book-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const targetDir = path.join(BOOKS_DIR, bookId);
      if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });

      const isZip = primary.originalname.toLowerCase().endsWith(".zip") || primary.mimetype.includes("zip");
      if (isZip) {
        let unzipOk = false;
        try {
          await execFileAsync("unzip", ["-q", "-o", primary.path, "-d", targetDir]);
          unzipOk = true;
        } catch (e) {}

        if (!unzipOk) {
          const zipData = fs.readFileSync(primary.path);
          const zip = await JSZip.loadAsync(zipData);
          for (const rel of Object.keys(zip.files)) {
            const entry = zip.files[rel];
            if (entry.dir || rel.includes("__MACOSX")) continue;
            const dest = path.join(targetDir, rel.replace(/^(\.\/|\/)+/, ""));
            const p = path.dirname(dest);
            if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
            fs.writeFileSync(dest, await entry.async("nodebuffer"));
          }
        }
      } else {
        for (const f of files) {
          fs.copyFileSync(f.path, path.join(targetDir, f.originalname));
        }
      }

      for (const f of files) {
        try { if (fs.existsSync(f.path)) fs.unlinkSync(f.path); } catch (e) {}
      }

      const newBook = catalogBookFromFolder(bookId, targetDir, path.basename(primary.originalname, path.extname(primary.originalname)).replace(/[_-]/g, " "));
      const existingBooks = loadBooksJson();
      existingBooks.unshift(newBook);
      saveBooksJson(existingBooks);

      res.json({ success: true, book: newBook });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Failed archive upload" });
    }
  });

  // 6. FOLDER UPLOAD ENDPOINTS (For directly selecting an uncompressed folder on disk)
  app.post("/api/books/init-folder-upload", express.json(), (req, res) => {
    try {
      const defaultTitle = req.body.title || "كتاب تفاعلي";
      const bookId = `book-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const targetDir = path.join(BOOKS_DIR, bookId);

      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      console.log(`[Books Server] Initialized book upload directory on disk: ${bookId}`);
      res.json({ success: true, bookId, title: defaultTitle });
    } catch (err: any) {
      console.error("[Books Server] Failed to initialize book upload:", err);
      res.status(500).json({ error: err?.message || "فشل تهيئة مجلد الكتاب على السيرفر" });
    }
  });

  const singleFileMulter = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 500 * 1024 * 1024 }
  });

  app.post("/api/books/:bookId/upload-file", singleFileMulter.single("file"), (req, res) => {
    try {
      const { bookId } = req.params;
      const targetDir = path.join(BOOKS_DIR, bookId);

      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      const rawRelativePath = req.headers["x-relative-path"] as string;
      const cleanRelativePath = rawRelativePath
        ? decodeURIComponent(rawRelativePath).replace(/^(\.\/|\/)+/, "")
        : req.file?.originalname || "file";

      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: "لا يوجد محتوى للملف" });
      }

      const destPath = path.join(targetDir, cleanRelativePath);
      const destDir = path.dirname(destPath);
      if (!fs.existsSync(destDir)) {
        fs.mkdirSync(destDir, { recursive: true });
      }

      fs.writeFileSync(destPath, req.file.buffer);
      res.json({ success: true, path: cleanRelativePath });
    } catch (err: any) {
      console.error("[Books Server] Failed to save book file:", err);
      res.status(500).json({ error: err?.message || "فشل حفظ الملف على السيرفر" });
    }
  });

  app.post("/api/books/:bookId/finalize-folder-upload", express.json(), (req, res) => {
    try {
      const { bookId } = req.params;
      const targetDir = path.join(BOOKS_DIR, bookId);

      if (!fs.existsSync(targetDir)) {
        return res.status(404).json({ error: "مجلد الكتاب غير موجود على السيرفر" });
      }

      const newBook = catalogBookFromFolder(bookId, targetDir, req.body.title);
      const existingBooks = loadBooksJson();
      existingBooks.unshift(newBook);
      saveBooksJson(existingBooks);

      console.log(`[Books Server] Finalized folder book: "${newBook.title}"`);
      res.json({ success: true, book: newBook });
    } catch (err: any) {
      console.error("[Books Server] Failed to finalize book upload:", err);
      res.status(500).json({ error: err?.message || "فشل اعتماد وفهرسة الكتاب على السيرفر" });
    }
  });

  // 7. DELETE BOOK
  app.delete("/api/books/:id", (req, res) => {
    try {
      const { id } = req.params;
      const list = loadBooksJson();
      const updated = list.filter((b: any) => b.id !== id);
      saveBooksJson(updated);

      const targetDir = path.join(BOOKS_DIR, id);
      if (fs.existsSync(targetDir)) {
        try { fs.rmSync(targetDir, { recursive: true, force: true }); } catch (e) {}
      }

      res.json({ success: true, message: "تم حذف الكتاب من السيرفر بنجاح" });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Failed deleting book" });
    }
  });

  const coverUploadMulter = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }
  });

  // 8. UPLOAD BOOK COVER IMAGE (Saved permanently on server disk for all users)
  app.post("/api/books/:id/cover", coverUploadMulter.single("cover"), (req, res) => {
    try {
      const { id } = req.params;
      const list = loadBooksJson();
      const book = list.find((b: any) => b.id === id);
      if (!book) {
        return res.status(404).json({ error: "الكتاب غير موجود" });
      }

      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: "الرجاء اختيار صورة صالحة للغلاف" });
      }

      const allowedExts = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg"];
      let ext = path.extname(req.file.originalname || "").toLowerCase();
      if (!allowedExts.includes(ext)) {
        const mime = (req.file.mimetype || "").toLowerCase();
        if (mime.includes("png")) ext = ".png";
        else if (mime.includes("webp")) ext = ".webp";
        else if (mime.includes("gif")) ext = ".gif";
        else if (mime.includes("svg")) ext = ".svg";
        else if (mime.includes("jpeg") || mime.includes("jpg")) ext = ".jpg";
        else {
          return res.status(400).json({ error: "صيغة الصورة غير مدعومة" });
        }
      }

      const targetDir = path.join(BOOKS_DIR, id);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      // Remove previous custom uploaded cover file if one existed
      if (typeof book.coverImage === "string" && book.coverImage.startsWith(`/uploads/books/${id}/cover-`)) {
        const oldFileName = path.basename(book.coverImage);
        const oldFilePath = path.join(targetDir, oldFileName);
        if (fs.existsSync(oldFilePath)) {
          try { fs.unlinkSync(oldFilePath); } catch (e) {}
        }
      }

      const coverFileName = `cover-${Date.now()}${ext}`;
      const coverDiskPath = path.join(targetDir, coverFileName);
      fs.writeFileSync(coverDiskPath, req.file.buffer);

      book.coverImage = `/uploads/books/${id}/${coverFileName}`;
      saveBooksJson(list);

      console.log(`[Books Server] Updated cover image for book "${book.title}" -> ${book.coverImage}`);
      res.json({ success: true, coverImage: book.coverImage, book });
    } catch (e: any) {
      console.error("[Books Server] Error uploading cover:", e);
      res.status(500).json({ error: e?.message || "فشل حفظ صورة الغلاف على السيرفر" });
    }
  });

  // 8b. DOWNLOAD BOOK COVER FROM INTERNET URL TO SERVER DISK (Permanent local file, NOT an external link)
  app.post("/api/books/:id/cover-from-url", express.json(), async (req, res) => {
    try {
      const { id } = req.params;
      const { imageUrl, fallbackUrl } = req.body || {};

      const list = loadBooksJson();
      const book = list.find((b: any) => b.id === id);
      if (!book) {
        return res.status(404).json({ error: "الكتاب غير موجود" });
      }

      const candidates = [imageUrl, fallbackUrl]
        .filter((u): u is string => typeof u === "string" && (u.startsWith("http://") || u.startsWith("https://")));

      if (candidates.length === 0) {
        return res.status(400).json({ error: "رابط الصورة غير صالح" });
      }

      let downloadedBuffer: Buffer | null = null;
      let detectedExt = ".jpg";

      for (const candidateUrl of candidates) {
        try {
          let refererHeader = "";
          try {
            refererHeader = new URL(candidateUrl).origin + "/";
          } catch {}

          const response = await fetch(candidateUrl, {
            headers: {
              "User-Agent": getRandomUserAgent(),
              "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
              ...(refererHeader ? { Referer: refererHeader } : {})
            },
            signal: AbortSignal.timeout(12000)
          });

          if (!response.ok) continue;

          const contentType = (response.headers.get("content-type") || "").toLowerCase();
          const arrayBuf = await response.arrayBuffer();
          const buf = Buffer.from(arrayBuf);

          if (buf.length < 100 || buf.length > 20 * 1024 * 1024) continue;

          // Verify it is actually an image (either via content-type or magic bytes)
          const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
          const isJpg = buf[0] === 0xff && buf[1] === 0xd8;
          const isGif = buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46;
          const isWebp = buf.length > 12 && buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP";
          const isImageContentType = contentType.startsWith("image/");

          if (!isImageContentType && !isPng && !isJpg && !isGif && !isWebp) {
            continue;
          }

          if (isPng || contentType.includes("png")) detectedExt = ".png";
          else if (isWebp || contentType.includes("webp")) detectedExt = ".webp";
          else if (isGif || contentType.includes("gif")) detectedExt = ".gif";
          else if (contentType.includes("svg")) detectedExt = ".svg";
          else if (isJpg || contentType.includes("jpeg") || contentType.includes("jpg")) detectedExt = ".jpg";
          else {
            try {
              const urlExt = path.extname(new URL(candidateUrl).pathname).toLowerCase();
              if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg"].includes(urlExt)) {
                detectedExt = urlExt;
              }
            } catch {}
          }

          downloadedBuffer = buf;
          break;
        } catch (err) {
          console.warn(`[Books Server] Failed downloading candidate cover URL (${candidateUrl}):`, err);
        }
      }

      if (!downloadedBuffer) {
        return res.status(422).json({ error: "تعذر تنزيل الصورة المختارة من الإنترنت، جرّب صورة أخرى" });
      }

      const targetDir = path.join(BOOKS_DIR, id);
      if (!fs.existsSync(targetDir)) {
        fs.mkdirSync(targetDir, { recursive: true });
      }

      // Remove previous custom uploaded cover file if one existed
      if (typeof book.coverImage === "string" && book.coverImage.startsWith(`/uploads/books/${id}/cover-`)) {
        const oldFileName = path.basename(book.coverImage);
        const oldFilePath = path.join(targetDir, oldFileName);
        if (fs.existsSync(oldFilePath)) {
          try { fs.unlinkSync(oldFilePath); } catch (e) {}
        }
      }

      const coverFileName = `cover-${Date.now()}${detectedExt}`;
      const coverDiskPath = path.join(targetDir, coverFileName);
      fs.writeFileSync(coverDiskPath, downloadedBuffer);

      book.coverImage = `/uploads/books/${id}/${coverFileName}`;
      saveBooksJson(list);

      console.log(`[Books Server] Downloaded & saved internet cover image for book "${book.title}" -> ${book.coverImage}`);
      res.json({ success: true, coverImage: book.coverImage, book });
    } catch (e: any) {
      console.error("[Books Server] Error downloading cover from URL:", e);
      res.status(500).json({ error: e?.message || "فشل تنزيل وحفظ صورة الغلاف على السيرفر" });
    }
  });

  // 9. UPDATE BOOK METADATA (Saved permanently in books.json for all users)
  app.patch("/api/books/:id", express.json(), (req, res) => {
    try {
      const { id } = req.params;
      const { title, subtitle, author, coverImage } = req.body;
      const list = loadBooksJson();
      const book = list.find((b: any) => b.id === id);
      if (!book) return res.status(404).json({ error: "الكتاب غير موجود" });

      if (typeof title === "string" && title.trim()) {
        book.title = title.trim();
      }
      if (subtitle !== undefined) {
        book.subtitle = typeof subtitle === "string" ? subtitle.trim() : "";
      }
      if (author !== undefined) {
        book.author = typeof author === "string" ? author.trim() : "";
      }
      if (coverImage !== undefined) {
        book.coverImage = typeof coverImage === "string" ? coverImage.trim() : "";
      }

      saveBooksJson(list);
      res.json({ success: true, book });
    } catch (e: any) {
      res.status(500).json({ error: e?.message || "Failed updating book" });
    }
  });

  // API Route - Get Flashcard Data
  app.get("/api/duckduckgo-images", async (req, res) => {
    const query = (req.query.q as string || "avatar portrait").trim();
    try {
      // 1. Fetch DuckDuckGo search page to extract vqd token
      const searchUrl = `https://duckduckgo.com/?q=${encodeURIComponent(query)}`;
      const pageRes = await fetch(searchUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9,ar;q=0.8"
        }
      });
      
      let vqd = "";
      if (pageRes.ok) {
        const html = await pageRes.text();
        const match = html.match(/vqd=['"]?([^'"&]+)/) || html.match(/vqd=([0-9-]+)/);
        if (match) {
          vqd = match[1];
        }
      }

      let images: any[] = [];
      if (vqd) {
        const imgApiUrl = `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${vqd}&f=,,,`;
        const imgRes = await fetch(imgApiUrl, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
            "Referer": "https://duckduckgo.com/"
          }
        });
        if (imgRes.ok) {
          const data = await imgRes.json();
          if (data.results && Array.isArray(data.results)) {
            images = data.results.slice(0, 18).map((item: any) => ({
              title: item.title || query,
              image: item.image,
              thumbnail: item.thumbnail || item.image,
              source: item.url || item.image
            }));
          }
        }
      }

      return res.json({ success: true, query, results: images });
    } catch (e: any) {
      console.error("DuckDuckGo image search error:", e);
      return res.json({
        success: true,
        query,
        results: [
          { title: "Avatar 1", image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=500&q=80", thumbnail: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80" },
          { title: "Avatar 2", image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=500&q=80", thumbnail: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80" },
          { title: "Avatar 3", image: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=500&q=80", thumbnail: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80" }
        ]
      });
    }
  });

  // Robust, multi-layer JSON parser & extractor that safely handles markdown blocks, trailing commentary, truncated tokens, and malformed characters
  function safeExtractAndParseJSON<T = any>(rawText: string, fallback: T): T {
    if (!rawText || typeof rawText !== "string") return fallback;
    const trimmed = rawText.trim();
    if (!trimmed) return fallback;

    // Helper to safely unwrap or cast result based on expected fallback type
    const sanitizeResult = (parsed: any): T => {
      if (parsed === null || parsed === undefined) return fallback;
      if (Array.isArray(fallback)) {
        if (Array.isArray(parsed)) return parsed as T;
        if (parsed && typeof parsed === "object") {
          if (Array.isArray(parsed.challenges)) return parsed.challenges as T;
          if (Array.isArray(parsed.cards)) return parsed.cards as T;
          if (Array.isArray(parsed.items)) return parsed.items as T;
          if (Array.isArray(parsed.data)) return parsed.data as T;
          if (Array.isArray(parsed.result)) return parsed.result as T;
          return [parsed] as T;
        }
        return fallback;
      }
      return parsed as T;
    };

    // Layer 1: Direct JSON.parse
    try {
      return sanitizeResult(JSON.parse(trimmed));
    } catch (err: any) {
      // If error specifies a position (e.g., "Unexpected non-whitespace character after JSON at position 8637")
      const posMatch = err?.message?.match(/position\s+(\d+)/i);
      if (posMatch && posMatch[1]) {
        const pos = parseInt(posMatch[1], 10);
        if (pos > 0 && pos < trimmed.length) {
          try {
            return sanitizeResult(JSON.parse(trimmed.substring(0, pos).trim()));
          } catch (_) {}
        }
      }
    }

    // Layer 2: Clean markdown codeblocks (e.g. ```json ... ``` or ``` ...)
    let cleaned = trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    try {
      return sanitizeResult(JSON.parse(cleaned));
    } catch (err: any) {
      const posMatch = err?.message?.match(/position\s+(\d+)/i);
      if (posMatch && posMatch[1]) {
        const pos = parseInt(posMatch[1], 10);
        if (pos > 0 && pos < cleaned.length) {
          try {
            return sanitizeResult(JSON.parse(cleaned.substring(0, pos).trim()));
          } catch (_) {}
        }
      }
    }

    // Layer 3: Balanced delimiter extractor with string escape & quote awareness
    // Finds the first '{' or '[' and tracks exact nesting depth ignoring string contents
    const findBalancedJson = (str: string): string | null => {
      const firstOpenObj = str.indexOf("{");
      const firstOpenArr = str.indexOf("[");

      let startIndex = -1;
      if (firstOpenObj !== -1 && firstOpenArr !== -1) {
        startIndex = Math.min(firstOpenArr, firstOpenObj);
      } else if (firstOpenArr !== -1) {
        startIndex = firstOpenArr;
      } else if (firstOpenObj !== -1) {
        startIndex = firstOpenObj;
      }

      if (startIndex === -1) return null;

      const stack: string[] = [];
      let inString = false;
      let isEscaped = false;

      for (let i = startIndex; i < str.length; i++) {
        const char = str[i];

        if (isEscaped) {
          isEscaped = false;
          continue;
        }

        if (char === "\\") {
          isEscaped = true;
          continue;
        }

        if (char === '"') {
          inString = !inString;
          continue;
        }

        if (!inString) {
          if (char === "{" || char === "[") {
            stack.push(char);
          } else if (char === "}") {
            if (stack.length > 0 && stack[stack.length - 1] === "{") {
              stack.pop();
              if (stack.length === 0) {
                return str.substring(startIndex, i + 1);
              }
            }
          } else if (char === "]") {
            if (stack.length > 0 && stack[stack.length - 1] === "[") {
              stack.pop();
              if (stack.length === 0) {
                return str.substring(startIndex, i + 1);
              }
            }
          }
        }
      }

      return null;
    };

    const balancedJson = findBalancedJson(cleaned) || findBalancedJson(trimmed);
    if (balancedJson) {
      try {
        return sanitizeResult(JSON.parse(balancedJson));
      } catch (_) {
        try {
          const trailingCommaCleaned = balancedJson.replace(/,\s*([\]}])/g, "$1");
          return sanitizeResult(JSON.parse(trailingCommaCleaned));
        } catch (_) {}
      }
    }

    // Layer 4: Outermost Array [ ... ]
    const firstOpenBracket = cleaned.indexOf("[");
    const lastCloseBracket = cleaned.lastIndexOf("]");
    if (firstOpenBracket !== -1 && lastCloseBracket > firstOpenBracket) {
      const arraySubstring = cleaned.substring(firstOpenBracket, lastCloseBracket + 1);
      try {
        return sanitizeResult(JSON.parse(arraySubstring));
      } catch (_) {
        try {
          const cleanedArray = arraySubstring.replace(/,\s*([\]}])/g, "$1");
          return sanitizeResult(JSON.parse(cleanedArray));
        } catch (_) {}
      }
    }

    // Layer 5: Outermost Object { ... }
    const firstOpenBrace = cleaned.indexOf("{");
    const lastCloseBrace = cleaned.lastIndexOf("}");
    if (firstOpenBrace !== -1 && lastCloseBrace > firstOpenBrace) {
      const objectSubstring = cleaned.substring(firstOpenBrace, lastCloseBrace + 1);
      try {
        return sanitizeResult(JSON.parse(objectSubstring));
      } catch (_) {
        try {
          const cleanedObject = objectSubstring.replace(/,\s*([\]}])/g, "$1");
          return sanitizeResult(JSON.parse(cleanedObject));
        } catch (_) {}
      }
    }

    // Layer 6: Fallback for partially completed / truncated arrays
    if (firstOpenBracket !== -1) {
      const partial = cleaned.substring(firstOpenBracket);
      const lastBrace = partial.lastIndexOf("}");
      if (lastBrace !== -1) {
        try {
          const repaired = partial.substring(0, lastBrace + 1).replace(/,\s*$/, "") + "]";
          return sanitizeResult(JSON.parse(repaired));
        } catch (_) {}
      }
    }

    // Layer 7: Fallback for partially completed / truncated objects
    if (firstOpenBrace !== -1) {
      const partial = cleaned.substring(firstOpenBrace);
      try {
        const repaired = partial.replace(/,\s*$/, "") + "}";
        return sanitizeResult(JSON.parse(repaired));
      } catch (_) {}
    }

    return fallback;
  }

  // API Route - Generate AI Persona details & image query automatically
  app.post("/api/generate-persona-ai", async (req, res) => {
    try {
      const { prompt, userApiKey, geminiApiKey, customApiKey, selectedModel } = req.body;
      if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
        return res.status(400).json({ error: "يرجى كتابة وصف للشخصية المراد إنشاؤها." });
      }

      const effectiveGeminiKey = (userApiKey && userApiKey.trim()) || (geminiApiKey && geminiApiKey.trim()) || (customApiKey && customApiKey.trim()) || process.env.GEMINI_API_KEY || "";
      if (!effectiveGeminiKey) {
        return res.status(400).json({ error: "مفتاح Gemini API غير متوفر. يرجى توفير مفتاح في الإعدادات." });
      }

      const targetModel = (selectedModel && selectedModel.trim()) || "gemini-3.6-flash";
      const ai = new GoogleGenAI({ apiKey: effectiveGeminiKey });

      const systemInstruction = `أنت خبير محترف في بناء شخصيات التفاعل والمحاكاة لتعلم اللغات وتصميم السيناريوهات اليومية.
الطلب من المستخدم لبناء الشخصية:
"${prompt.trim()}"

قم بتحليل تفاصيل الشخصية المطلوبة بعناية شديدة وفق القواعد التالية:
1. تحديد العمر بدقة والالتزام بخصائص هذا العمر (مثال: إذا كتب طفلة 15 سنة، تكون المهنة طالبة، والعمر 15 سنة، ونبرة الكلام حيوية ومرحة وتستخدم لغة الشباب اليومية مع اهتمامات تناسب الفتيات بعمر 15 كالتقنية والدراسة والهوايات).
2. إذا كتب "رئيس" أو "مدير شركة" أو غيرها، مولّد حقول رسمية واحترافية تناسب قائد أو رئيس بخبرة واهتمامات إدارية واستراتيجية.
3. التمييز الدقيق بين الذكر والأنثى حسب صياغة برومبت المستخدم (مثال: بائعة -> أنثى، دكتورة -> أنثى، طبيب -> ذكر، رئيس -> ذكر، رئيسة -> أنثى).
4. تحديد صلة القرابة أو العلاقة بالمستخدم (relationship) إن وجدت أو ألمح إليها المستخدم (مثال: "صديقة ألمانية"، "جارك في البناية"، "أختك الصغرى"، "زميل عمل"، "طبيبك الخاص"). إذا لم تكن هناك صلة قرابة أو كانت مهنة عامة (مثل طبيب عام أو بائع محدد بدون علاقة)، اجعل هذا الحقل فارغاً "".
5. إنشاء عبارة بحث صور إنجليزية دقيقة للغاية (imageSearchQuery) لجلب صورة بورتريه حقيقية ومطابقة للجنس والعمر والوظيفة عبر محرك البحث (مثال: "15 year old teenage girl smiling portrait photo", "female doctor smiling professional portrait", "male corporate CEO business portrait photo").

قم بإرجاع كائن JSON حصري يحتوي على المفاتيح التالية:
- name: اسم مناسب وواقعي للشخصية.
- job: المهنة أو الدور بدقة.
- age: العمر مع الوحدة (مثال: "15 سنة"، "42 سنة").
- origin: المدينة والبلد المناسب للموقف.
- relationship: صلة القرابة أو العلاقة بالمتحدث/المستخدم (مثال: "صديقة ألمانية"، "أختك"، "جارك"، أو اتركه فارغاً "" إن لم تكن هناك صلة).
- toneStyle: أسلوب ونبرة الكلام المتناسبة تماماً مع عمر الشخصية ودورها والعلاقة.
- backgroundTopics: الاهتمامات والخلفية والمواضيع المتقنة التي تفضل الشخصية الحديث عنها.
- emoji: رمز إيموجي تعبيري يمثل الشخصية (مثال: 👧, 👨‍💼, 👩‍⚕️, 👨‍🍳).
- gender: جنس الشخصية حصراً إما "male" أو "female".
- suggestedVoiceId: رمز صوت مناسب من القائمة التالية حسب العمر والأسلوب: للذكور (M1 حيوي، M2 عميق، M3 رسمي، M4 شاب، M5 هادئ)، وللإناث (F1 متزنة، F2 مشرقة، F3 احترافية، F4 واثقة، F5 ناعمة).
- imageSearchQuery: عبارة بحث دقيقة جداً باللغة الإنجليزية للبحث عن صورة بورتريه حقيقية ومطابقة للجنس والعمر والمهنة عبر DuckDuckGo.

تنسيق الاستجابة JSON حصري بدون أي نصوص أو شروحات خارج نطاق الـ JSON.`;

      const response = await ai.models.generateContent({
        model: targetModel,
        contents: systemInstruction,
        config: {
          responseMimeType: "application/json"
        }
      });

      const outputText = response.text || "";
      const personaData = safeExtractAndParseJSON(outputText, {
        name: "شخصية تفاعلية",
        job: "متحدث ألماني",
        age: "25 سنة",
        origin: "برلين، ألمانيا",
        relationship: "",
        toneStyle: "طبيعي وودود",
        backgroundTopics: "المحادثة اليومية والحياة في ألمانيا",
        emoji: "🎭",
        gender: "female",
        suggestedVoiceId: "F2",
        imageSearchQuery: `${prompt} portrait photo`
      });

      // Automatically search for a matching portrait image on DuckDuckGo using imageSearchQuery
      let avatarUrl = personaData.emoji || "🎭";
      let imageQuery = personaData.imageSearchQuery || `${personaData.job || "portrait"} ${personaData.name || "person"}`;

      try {
        const searchUrl = `https://duckduckgo.com/?q=${encodeURIComponent(imageQuery)}`;
        const pageRes = await fetch(searchUrl, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9,ar;q=0.8"
          }
        });
        if (pageRes.ok) {
          const html = await pageRes.text();
          const match = html.match(/vqd=['"]?([^'"&]+)/) || html.match(/vqd=([0-9-]+)/);
          if (match && match[1]) {
            const vqd = match[1];
            const imgApiUrl = `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(imageQuery)}&vqd=${vqd}&f=,,,`;
            const imgRes = await fetch(imgApiUrl, {
              headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
                "Referer": "https://duckduckgo.com/"
              }
            });
            if (imgRes.ok) {
              const data = await imgRes.json();
              if (data.results && Array.isArray(data.results) && data.results.length > 0) {
                const firstValid = data.results.find((item: any) => item.image && item.image.startsWith("http"));
                if (firstValid) {
                  avatarUrl = firstValid.image;
                }
              }
            }
          }
        }
      } catch (imgErr) {}

      if (avatarUrl === (personaData.emoji || "🎭")) {
        try {
          const wikiRes = await searchWikimediaImages(imageQuery);
          if (wikiRes && wikiRes.length > 0) {
            avatarUrl = wikiRes[0].largeImageURL || wikiRes[0].webformatURL;
          }
        } catch (e) {}
      }

      const formatStringValue = (val: any): string => {
        if (typeof val === "string") return val;
        if (Array.isArray(val)) return val.map(v => String(v)).join("، ");
        if (val !== null && val !== undefined) return String(val);
        return "";
      };

      const resolvedGender: "male" | "female" =
        String(personaData.gender || "").toLowerCase() === "male" ? "male" : "female";
      const validMaleIds = ["M1", "M2", "M3", "M4", "M5"];
      const validFemaleIds = ["F1", "F2", "F3", "F4", "F5"];
      const rawVoiceId = String(personaData.suggestedVoiceId || "").trim().toUpperCase();
      const chosenVoiceId =
        resolvedGender === "male"
          ? (validMaleIds.includes(rawVoiceId) ? rawVoiceId : "M4")
          : (validFemaleIds.includes(rawVoiceId) ? rawVoiceId : "F2");

      return res.json({
        success: true,
        persona: {
          name: formatStringValue(personaData.name) || "شخصية جديدة",
          job: formatStringValue(personaData.job),
          age: formatStringValue(personaData.age),
          origin: formatStringValue(personaData.origin),
          relationship: formatStringValue(personaData.relationship),
          toneStyle: formatStringValue(personaData.toneStyle),
          backgroundTopics: formatStringValue(personaData.backgroundTopics),
          avatar: avatarUrl,
          emoji: formatStringValue(personaData.emoji) || "🎭",
          gender: resolvedGender,
          voiceURI: `supertonic3:${chosenVoiceId}`,
          imageSearchQuery: imageQuery
        }
      });
    } catch (error: any) {
      console.error("Error generating persona AI:", error);
      return res.status(500).json({ error: error.message || "حدث خطأ أثناء توليد الشخصية بالذكاء الاصطناعي." });
    }
  });

  // API Route - Generate Spoken Recall & Repetition Challenges from Flashcard Deck
  app.post("/api/generate-spoken-challenges", async (req, res) => {
    try {
      const {
        cards = [],
        deck_title = "مجلد البطاقات",
        requested_count = 5,
        selectedModel = "gemini-3.6-flash",
        custom_instructions = "",
        userApiKey,
        geminiApiKey,
        customApiKey,
        groqApiKey
      } = req.body;

      if (!cards || !Array.isArray(cards) || cards.length === 0) {
        return res.status(400).json({ error: "لا توجد بطاقات في المجلد لتحليلها وإنشاء التحديات." });
      }

      const effectiveGeminiKey =
        (userApiKey && userApiKey.trim()) ||
        (geminiApiKey && geminiApiKey.trim()) ||
        (customApiKey && customApiKey.trim()) ||
        process.env.GEMINI_API_KEY ||
        "";

      const effectiveGroqKey =
        (groqApiKey && groqApiKey.trim()) ||
        process.env.GROQ_API_KEY ||
        "";

      const targetModel = (selectedModel && selectedModel.trim()) || "gemini-3.6-flash";
      const isGroq = targetModel.includes("groq") || targetModel === "groq-llama-3.3-70b" || targetModel === "grok-2";

      if (isGroq && !effectiveGroqKey && !effectiveGeminiKey) {
        return res.status(400).json({ error: "يرجى توفير مفتاح Groq API أو Gemini API في الإعدادات للمتابعة." });
      }
      if (!isGroq && !effectiveGeminiKey) {
        return res.status(400).json({ error: "مفتاح Gemini API غير متوفر. يرجى توفير مفتاح في الإعدادات." });
      }

      // Shuffle a copy of deck cards so large folders cover all vocabulary instead of only the first few cards
      const allSimplifiedCards = cards
        .map((c: any) => ({
          german: String(c.frontText || c.german || "").trim(),
          arabic: String(c.backText || c.translationHint || c.arabic || "").trim(),
          article: String(c.correctArticle || "").trim(),
          plural: String(c.pluralText || "").trim()
        }))
        .filter((c: any) => c.german || c.arabic);

      for (let i = allSimplifiedCards.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [allSimplifiedCards[i], allSimplifiedCards[j]] = [allSimplifiedCards[j], allSimplifiedCards[i]];
      }

      const countNum = Math.min(Math.max(parseInt(String(requested_count), 10) || 5, 1), 100);
      const hasCustomInstructions = typeof custom_instructions === "string" && custom_instructions.trim().length > 0;
      const customDirectivesBlock = hasCustomInstructions
        ? `\n\n### MANDATORY USER CONDITIONS & DIRECTIVES:\n"${custom_instructions.trim()}"\nYou MUST strictly obey these conditions for every sentence.`
        : "";

      const geminiClient = !isGroq
        ? new GoogleGenAI({
            apiKey: effectiveGeminiKey,
            httpOptions: {
              headers: {
                "User-Agent": "aistudio-build"
              }
            }
          })
        : null;

      // Strict single-model executor (no hidden fallback to other models)
      const executeStrictModelJSON = async (
        systemInst: string,
        userContent: string,
        responseSchema?: any
      ): Promise<string> => {
        if (isGroq) {
          const resGroq = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${effectiveGroqKey}`
            },
            body: JSON.stringify({
              model: "llama-3.3-70b-versatile",
              messages: [
                { role: "system", content: systemInst },
                { role: "user", content: userContent }
              ],
              response_format: { type: "json_object" },
              temperature: 0.2
            })
          });

          if (!resGroq.ok) {
            const errData = await resGroq.json().catch(() => ({}));
            throw errData?.error?.message || `HTTP ${resGroq.status}`;
          }

          const dataGroq = await resGroq.json();
          return dataGroq?.choices?.[0]?.message?.content || "";
        }

        const response = await geminiClient!.models.generateContent({
          model: targetModel,
          contents: userContent,
          config: {
            systemInstruction: systemInst,
            responseMimeType: "application/json",
            ...(responseSchema ? { responseSchema } : {})
          }
        });

        return response.text || "";
      };

      const challengeBatchSchema = {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            id: { type: Type.INTEGER },
            target_german: {
              type: Type.STRING,
              description: "Step 1: Write the complete, natural, grammatically 100% accurate German sentence FIRST."
            },
            arabic_prompt: {
              type: Type.STRING,
              description: "Step 2: Translate target_german into Arabic with 100% exact 1-to-1 meaning, prefixed with 'قل: '. Every noun, adjective, preposition, tense, and detail must match target_german exactly—no extra words, no omitted words."
            },
            estimated_seconds: { type: Type.INTEGER },
            image_prompt: { type: Type.STRING },
            cefr_level: { type: Type.STRING },
            grammar_focus: { type: Type.STRING },
            vocab_focus: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            }
          },
          required: [
            "id",
            "target_german",
            "arabic_prompt",
            "estimated_seconds",
            "image_prompt",
            "cefr_level",
            "grammar_focus",
            "vocab_focus"
          ],
          propertyOrdering: [
            "id",
            "target_german",
            "arabic_prompt",
            "estimated_seconds",
            "image_prompt",
            "cefr_level",
            "grammar_focus",
            "vocab_focus"
          ]
        }
      };

      const generationSystemInstruction = `You are an expert German Language Pedagogy & AI Tutor generating a "Spoken Recall Challenge".

### CRITICAL TWO-STEP GENERATION PROTOCOL (MUST OBEY):
For EACH item:
1. FIRST, formulate "target_german": a complete, natural, 100% grammatically accurate German sentence using vocabulary from the provided flashcards.${customDirectivesBlock}
2. SECOND, look ONLY at your exact "target_german" string and write "arabic_prompt" as "قل: <exact, complete Arabic translation of target_german>".

### ZERO-MISMATCH FIDELITY RULES (NON-NEGOTIABLE):
- "arabic_prompt" and "target_german" MUST carry the EXACT SAME meaning word-for-word in semantic scope.
- NEVER drop adjectives, nouns, locations, or prepositional phrases in "target_german" while keeping them in "arabic_prompt" (e.g. NEVER pair "قل: شكراً على المساعدة الكبيرة" with "Danke für die Hilfe" missing "große"; NEVER pair "قل: الانتقال إلى سكن جديد صعب" with "Der Umzug ist schwierig" missing "in eine neue Wohnung" / "in ein neues Haus").
- NEVER add extra words or details in "arabic_prompt" that do not exist in "target_german".
- NEVER use vague indirect prompts like "أجب بالنفي..." that do not state the exact sentence to say. Always state the exact sentence prefixed with "قل: ".
- Use precise Arabic nouns matching German meaning (e.g., Wohnung -> شقة, Haus -> منزل/بيت, Unterkunft -> سكن) so the learner knows the exact target.
- "estimated_seconds": realistic speaking time between 4 and 12.
- "image_prompt": strictly 2 to 3 concrete English photographic keywords (no style words, no full sentences).

### OUTPUT FORMAT:
Respond ONLY with a valid JSON array (for Groq, wrap as {"challenges": [...]} or a JSON array) matching the exact key order: id, target_german, arabic_prompt, estimated_seconds, image_prompt, cefr_level, grammar_focus, vocab_focus.`;

      // Generate in crisp chunks of up to 15 items so models never rush, truncate, or drop adjectives/clauses on large requests (e.g. 50)
      const CHUNK_SIZE = 15;
      const generatedRaw: any[] = [];
      const seenGermanSet = new Set<string>();
      const totalChunks = Math.ceil(countNum / CHUNK_SIZE);

      for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
        const remaining = countNum - generatedRaw.length;
        if (remaining <= 0) break;
        const batchTargetCount = Math.min(CHUNK_SIZE, remaining);

        // Rotate a slice of up to 75 cards per chunk to cover the full deck cleanly
        const cardPoolSize = Math.min(allSimplifiedCards.length, 75);
        const startOffset = allSimplifiedCards.length > cardPoolSize
          ? (chunkIdx * 25) % allSimplifiedCards.length
          : 0;
        const chunkCards: any[] = [];
        for (let k = 0; k < cardPoolSize; k++) {
          chunkCards.push(allSimplifiedCards[(startOffset + k) % allSimplifiedCards.length]);
        }

        const recentAvoidList = Array.from(seenGermanSet).slice(-40);
        const avoidBlock = recentAvoidList.length > 0
          ? `\nDo NOT repeat these already-generated German sentences:\n${recentAvoidList.map((s) => `- ${s}`).join("\n")}`
          : "";

        const userPromptText = `Deck Title: "${deck_title}"
Generate EXACTLY ${batchTargetCount} unique spoken challenges (batch ${chunkIdx + 1} of ${totalChunks}).${hasCustomInstructions ? `\nUser Custom Conditions: "${custom_instructions.trim()}"` : ""}${avoidBlock}
Flashcards (${chunkCards.length} items):
${JSON.stringify(chunkCards)}`;

        let outputText = "";
        try {
          outputText = await executeStrictModelJSON(generationSystemInstruction, userPromptText, challengeBatchSchema);
        } catch (modelErr: any) {
          // If first chunk fails, fail immediately with strict model error; if later chunk fails after we already have items, propagate error cleanly
          const errInfo = formatStrictModelError(modelErr, isGroq ? "Groq Llama 3.3" : targetModel);
          return res.status(errInfo.status).json({ error: errInfo.message });
        }

        let parsedBatch: any[] = safeExtractAndParseJSON<any[]>(outputText, []);
        if (!Array.isArray(parsedBatch)) {
          if (parsedBatch && typeof parsedBatch === "object") {
            if (Array.isArray((parsedBatch as any).challenges)) {
              parsedBatch = (parsedBatch as any).challenges;
            } else if (Array.isArray((parsedBatch as any).items)) {
              parsedBatch = (parsedBatch as any).items;
            } else {
              parsedBatch = [parsedBatch];
            }
          } else {
            parsedBatch = [];
          }
        }

        for (const item of parsedBatch) {
          const tg = String(item?.target_german || "").trim();
          const ap = String(item?.arabic_prompt || "").trim();
          if (!tg || !ap) continue;
          const normKey = tg.toLowerCase().replace(/\s+/g, " ");
          if (seenGermanSet.has(normKey) && generatedRaw.length + 1 < countNum) continue;
          seenGermanSet.add(normKey);
          generatedRaw.push({
            ...item,
            id: generatedRaw.length + 1,
            target_german: tg,
            arabic_prompt: ap
          });
          if (generatedRaw.length >= countNum) break;
        }
      }

      if (generatedRaw.length === 0) {
        return res.status(502).json({
          error: `لم يُرجع الموديل (${isGroq ? "Groq Llama 3.3" : targetModel}) تحديات صالحة. يرجى اختيار موديل آخر أو إعادة المحاولة.`
        });
      }

      // MANDATORY SEMANTIC EQUIVALENCE AUDIT & AUTO-REPAIR PASS
      // Audits every generated (target_german, arabic_prompt) pair to guarantee 0% omitted adjectives, nouns, or clauses.
      const auditSystemInstruction = `You are a strict bilingual German-Arabic quality auditor.
Check every pair of { id, target_german, arabic_prompt } for 100% semantic equivalence and German grammar accuracy.

Flag and FIX an item ONLY if ANY of these defects exist:
1. Omitted adjective/adverb/noun/prepositional phrase (e.g., arabic_prompt mentions "الكبيرة" or "إلى سكن جديد" or "غداً" that is missing in target_german, OR vice versa).
2. Meaning mismatch or extra/missing words between target_german and arabic_prompt.
3. German grammar/spelling/case error in target_german (e.g., wrong article/case/word order).
4. Ambiguous or non-literal arabic_prompt (must clearly start with "قل: " and express the exact meaning of target_german).

When fixing an item:
- If arabic_prompt had a richer phrase (like "المساعدة الكبيرة" or "إلى سكن جديد") that was dropped from target_german, restore the full accurate German sentence in target_german AND ensure arabic_prompt matches it 100% accurately (e.g., "قل: شكراً على المساعدة الكبيرة." <-> "Danke für die große Hilfe.", "قل: الانتقال إلى شقة جديدة صعب." <-> "Der Umzug in eine neue Wohnung ist schwierig.").
- If all items are already 100% aligned and grammatically correct, return {"fixes": []}.`;

      const auditSchema = {
        type: Type.OBJECT,
        properties: {
          fixes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.INTEGER },
                target_german: { type: Type.STRING },
                arabic_prompt: { type: Type.STRING }
              },
              required: ["id", "target_german", "arabic_prompt"],
              propertyOrdering: ["id", "target_german", "arabic_prompt"]
            }
          }
        },
        required: ["fixes"]
      };

      const AUDIT_BATCH_SIZE = 25;
      for (let start = 0; start < generatedRaw.length; start += AUDIT_BATCH_SIZE) {
        const auditSlice = generatedRaw.slice(start, start + AUDIT_BATCH_SIZE).map((it) => ({
          id: it.id,
          target_german: it.target_german,
          arabic_prompt: it.arabic_prompt
        }));

        const auditPrompt = `Audit these ${auditSlice.length} German-Arabic speaking pairs and return JSON {"fixes": [...]} for any pair with omitted details, meaning mismatch, or German grammar error:\n${JSON.stringify(auditSlice)}`;

        try {
          let auditRawText = "";
          try {
            auditRawText = await executeStrictModelJSON(auditSystemInstruction, auditPrompt, auditSchema);
          } catch (firstAuditErr: any) {
            // Brief single retry on transient rate-limit before continuing
            await new Promise((r) => setTimeout(r, 700));
            auditRawText = await executeStrictModelJSON(auditSystemInstruction, auditPrompt, auditSchema);
          }

          const auditParsed = safeExtractAndParseJSON<any>(auditRawText, { fixes: [] });
          const fixesList: any[] = Array.isArray(auditParsed)
            ? auditParsed
            : Array.isArray(auditParsed?.fixes)
              ? auditParsed.fixes
              : [];

          for (const fix of fixesList) {
            const fixId = Number(fix?.id);
            const fixedGerman = String(fix?.target_german || "").trim();
            const fixedArabic = String(fix?.arabic_prompt || "").trim();
            if (!fixId || !fixedGerman || !fixedArabic) continue;
            const targetItem = generatedRaw.find((g) => Number(g.id) === fixId);
            if (targetItem) {
              targetItem.target_german = fixedGerman;
              targetItem.arabic_prompt = fixedArabic;
            }
          }
        } catch (auditErr) {
          console.warn("[Spoken Challenge Audit] Non-fatal audit notice:", auditErr);
        }
      }

      // Helper to strip verbose filler/art-style terms (common in Lite model outputs) into crisp search keywords
      const sanitizeChallengeImageQuery = (raw: string): string => {
        if (!raw) return "";
        const cleaned = raw
          .replace(/\b(flat|vector|style|illustration|cartoon|drawing|minimalist|aesthetic|educational|realistic|3d|render|icon|clipart|someone|person|people|man|woman|a|an|the|in|on|at|with|of|to|for|and|or|is|are)\b/gi, " ")
          .replace(/[^\p{L}\p{N}\s-]/gu, " ")
          .replace(/\s+/g, " ")
          .trim();
        const words = cleaned.split(" ").filter((w) => w.length > 1);
        return words.slice(0, 3).join(" ").trim();
      };

      // Return challenges immediately without parallel image fetching (Lazy loaded per card by client)
      const enrichedChallenges = generatedRaw.slice(0, countNum).map((item: any, idx: number) => {
        const rawPrompt = String(item.image_prompt || "").trim();
        const sanitizedPrompt = sanitizeChallengeImageQuery(rawPrompt);
        const vocabArr = Array.isArray(item.vocab_focus) ? item.vocab_focus.map(String) : [];
        const fallbackText = vocabArr[0] || String(item.target_german || "").trim();
        const finalQuery = sanitizedPrompt || sanitizeChallengeImageQuery(fallbackText) || rawPrompt || fallbackText;
        return {
          id: item.id || idx + 1,
          arabic_prompt: String(item.arabic_prompt || "قل هذه الجملة بالألمانية:"),
          target_german: String(item.target_german || "").trim(),
          estimated_seconds: Math.max(parseInt(String(item.estimated_seconds), 10) || 6, 3),
          image_prompt: finalQuery,
          imageUrl: "",
          cefr_level: String(item.cefr_level || "A1"),
          grammar_focus: String(item.grammar_focus || "عام"),
          vocab_focus: vocabArr
        };
      });

      return res.json({
        success: true,
        deck_title: deck_title,
        challenges: enrichedChallenges
      });
    } catch (error: any) {
      console.error("Error generating spoken challenges:", error);
      return res.status(500).json({
        error: error.message || "حدث خطأ أثناء تحليل المجلد وتوليد التحديات الصوتية."
      });
    }
  });

  // Paced sequential queue for spoken-challenge image searches to avoid DDG burst 403/429 rate-limits
  let spokenChallengeImageQueue: Promise<any> = Promise.resolve();
  let lastSpokenChallengeDdgFetchAt = 0;

  // API Route - Lazy Fetch Image + Candidates for a Spoken Challenge on Demand
  app.get("/api/spoken-challenges/image", async (req, res) => {
    const rawQuery = String(req.query.q || "").trim();
    const rawFallback = String(req.query.fallback || "").trim();
    if (!rawQuery && !rawFallback) {
      return res.json({ success: false, imageUrl: "", candidateUrls: [] });
    }

    const extractKeywords = (text: string): string => {
      return text
        .replace(/\b(flat|vector|style|illustration|cartoon|drawing|minimalist|aesthetic|educational|realistic|3d|render|icon|clipart|someone|person|people|a|an|the|der|die|das|dem|den|des|ein|eine|einen|in|on|at|with|of|to|for|and|or|is|are)\b/gi, " ")
        .replace(/[^\p{L}\p{N}\s-]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .split(" ")
        .filter((w) => w.length > 1)
        .slice(0, 3)
        .join(" ")
        .trim();
    };

    const runLookup = async () => {
      const searchAttempts = Array.from(
        new Set(
          [
            extractKeywords(rawQuery),
            rawQuery,
            extractKeywords(rawFallback),
            rawFallback ? cleanQueryForSearch(rawFallback, 2) : ""
          ]
            .map((s) => s.trim())
            .filter(Boolean)
        )
      ).slice(0, 3);

      const candidateUrls: string[] = [];

      // 1. Try DuckDuckGo with polite spacing between live queries
      for (const attemptQuery of searchAttempts) {
        if (Date.now() < ddgCooldownUntil) break;
        const cacheKey = `${attemptQuery.toLowerCase()}_page_1_offset_0`;
        const isCached = ddgImageCache.has(cacheKey);
        if (!isCached) {
          const elapsed = Date.now() - lastSpokenChallengeDdgFetchAt;
          if (elapsed < 380) {
            await new Promise((r) => setTimeout(r, 380 - elapsed));
          }
          lastSpokenChallengeDdgFetchAt = Date.now();
        }

        const { hits } = await searchDuckDuckGoImages(attemptQuery, "1");
        if (hits && hits.length > 0) {
          for (const h of hits) {
            const url = h.largeImageURL || h.webformatURL || h.image || h.url;
            if (url && typeof url === "string" && url.startsWith("http") && !candidateUrls.includes(url)) {
              candidateUrls.push(url);
            }
            if (candidateUrls.length >= 8) break;
          }
        }
        if (candidateUrls.length > 0) break;
      }

      // 2. Reliable fallback to Wikimedia Commons if DDG returned empty or hit cooldown
      if (candidateUrls.length === 0) {
        for (const wikiAttempt of searchAttempts) {
          const wikiHits = await searchWikimediaImages(wikiAttempt);
          if (wikiHits && wikiHits.length > 0) {
            for (const h of wikiHits) {
              const url = h.webformatURL || h.largeImageURL;
              if (url && typeof url === "string" && url.startsWith("http") && !candidateUrls.includes(url)) {
                candidateUrls.push(url);
              }
              if (candidateUrls.length >= 8) break;
            }
          }
          if (candidateUrls.length > 0) break;
        }
      }

      const imageUrl = candidateUrls[0] || "";
      return {
        success: Boolean(imageUrl),
        imageUrl,
        candidateUrls
      };
    };

    try {
      const queuedTask = spokenChallengeImageQueue.then(runLookup, runLookup);
      spokenChallengeImageQueue = queuedTask.catch(() => {});
      const result = await queuedTask;
      return res.json(result);
    } catch {
      return res.json({ success: false, imageUrl: "", candidateUrls: [] });
    }
  });

  // API Route - Get Flashcard Data
  app.get("/api/data", async (req, res) => {
    let dbStatus = {
      supabaseActive: false,
      tablesExist: false,
      error: null as string | null
    };

    const users = loadUsers(DB_PATH);
    const currentUser = (req as any).user;
    const currentUserId = currentUser ? (currentUser.userId || currentUser.id) : null;
    const isAdmin = currentUser ? currentUser.role === "admin" : (users.length === 0);

    if (users.length > 0 && !currentUser) {
      return res.status(401).json({ folders: [], cards: [], transcripts: [], dbStatus, error: "يجب تسجيل الدخول" });
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        dbStatus.supabaseActive = true;
        console.log(`[Supabase] Loading data strictly for user (${currentUserId || "all"})...`);
        
        // Fetch decks using chunked pagination conditioned on current user
        let allDecks: any[] = [];
        let deckFrom = 0;
        const deckStep = 1000;
        let decksErr: any = null;

        while (true) {
          let deckQuery = supabase
            .from('decks')
            .select('*')
            .order('position', { ascending: true });

          if (currentUserId) {
            deckQuery = deckQuery.eq('userId', currentUserId);
          }

          const { data: chunk, error } = await deckQuery.range(deckFrom, deckFrom + deckStep - 1);

          if (error) {
            decksErr = error;
            break;
          }
          if (!chunk || chunk.length === 0) break;
          allDecks.push(...chunk);
          if (chunk.length < deckStep) break;
          deckFrom += deckStep;
        }

        // Fetch cards using chunked pagination conditioned on current user
        let allCards: any[] = [];
        let cardFrom = 0;
        const cardStep = 1000;
        let cardsErr: any = null;

        while (true) {
          let cardQuery = supabase
            .from('cards')
            .select('*')
            .order('position', { ascending: true });

          if (currentUserId) {
            cardQuery = cardQuery.eq('userId', currentUserId);
          }

          const { data: chunk, error } = await cardQuery.range(cardFrom, cardFrom + cardStep - 1);

          if (error) {
            cardsErr = error;
            break;
          }
          if (!chunk || chunk.length === 0) break;
          allCards.push(...chunk);
          if (chunk.length < cardStep) break;
          cardFrom += cardStep;
        }

        const decks = allDecks;
        const cards = allCards;

        if (decksErr || cardsErr) {
          const err = decksErr || cardsErr;
          console.warn("[Supabase] Database error fetching data:", err.message);
          dbStatus.tablesExist = false;
          dbStatus.error = err.message;
          if (err.code === "42P01" || err.message?.includes("relation") || err.message?.includes("does not exist")) {
            console.warn("⚠️ [Supabase Warning] Table relation not found! Please run the SQL schema in your Supabase dashboard.");
          }
          console.log("[Supabase Fallback] Falling back to local db.json file.");
        } else if (decks && cards) {
          dbStatus.tablesExist = true;
          // If the tables exist but are completely empty, seed them automatically
          if (decks.length === 0 && cards.length === 0) {
            console.log("[Supabase Seeding] Supabase database is empty. Seeding with initial dataset...");
            
            // Ingest to Supabase
            // 1. First pass: decks with parentId = null
            const decksNoParent = initialFolders.map((f: any, index: number) => ({
              id: f.id,
              parentId: null,
              name: f.name,
              description: f.description || null,
              color: f.color,
              coverImage: f.coverImage || null,
              coverImagePosition: f.coverImagePosition || '50% 50%',
              frontLang: f.frontLang,
              backLang: f.backLang,
              position: index,
              createdAt: f.createdAt || new Date().toISOString(),
              updatedAt: f.updatedAt || new Date().toISOString()
            }));
            await supabase.from('decks').upsert(decksNoParent);

            // 2. Second pass: decks with actual parentId values
            const decksWithParent = initialFolders.map((f: any, index: number) => ({
              id: f.id,
              parentId: f.parentId || null,
              name: f.name,
              description: f.description || null,
              color: f.color,
              coverImage: f.coverImage || null,
              coverImagePosition: f.coverImagePosition || '50% 50%',
              frontLang: f.frontLang,
              backLang: f.backLang,
              position: index,
              createdAt: f.createdAt || new Date().toISOString(),
              updatedAt: f.updatedAt || new Date().toISOString()
            }));
            await supabase.from('decks').upsert(decksWithParent);

            // 3. Insert cards in batches of 500
            const cardsToInsert = initialCards.map((c: any, index: number) => ({
              id: c.id,
              folderId: c.folderId,
              frontText: c.frontText,
              frontLang: c.frontLang,
              frontImage: c.frontImage || null,
              frontImagePosition: c.frontImagePosition || '50% 50%',
              frontAudioUrl: c.frontAudioUrl || null,
              backText: c.backText,
              backLang: c.backLang,
              backImage: c.backImage || null,
              backImagePosition: c.backImagePosition || '50% 50%',
              backAudioUrl: c.backAudioUrl || null,
              isArticleMode: c.isArticleMode || false,
              correctArticle: c.correctArticle || '',
              isPluralMode: c.isPluralMode || false,
              pluralText: c.pluralText || '',
              pluralLang: c.pluralLang || 'de',
              translationHint: c.translationHint || null,
              streak: c.streak || 0,
              difficulty: c.difficulty || 'medium',
              position: index,
              createdAt: c.createdAt || new Date().toISOString()
            }));

            for (let i = 0; i < cardsToInsert.length; i += 500) {
              const batch = cardsToInsert.slice(i, i + 500);
              await supabase.from('cards').upsert(batch);
            }

            console.log("[Supabase Seeding] Seeding completed successfully!");
            return res.json({ folders: initialFolders, cards: initialCards, dbStatus });
          }

          // Return successful mapping
          const mappedFolders = decks.map((d: any) => ({
            id: d.id,
            parentId: d.parentId || undefined,
            name: d.name,
            description: d.description || undefined,
            color: d.color,
            coverImage: d.coverImage || undefined,
            coverImagePosition: d.coverImagePosition || undefined,
            frontLang: d.frontLang,
            backLang: d.backLang,
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
            userId: d.userId ? d.userId.trim() : undefined
          }));

          const mappedCards = cards.map((c: any) => ({
            id: c.id,
            folderId: c.folderId,
            frontText: c.frontText,
            frontLang: c.frontLang,
            frontImage: c.frontImage || undefined,
            frontImagePosition: c.frontImagePosition || undefined,
            frontAudioUrl: c.frontAudioUrl || undefined,
            backText: c.backText,
            backLang: c.backLang,
            backImage: c.backImage || undefined,
            backImagePosition: c.backImagePosition || undefined,
            backAudioUrl: c.backAudioUrl || undefined,
            isArticleMode: c.isArticleMode ?? false,
            correctArticle: c.correctArticle || undefined,
            isPluralMode: c.isPluralMode ?? false,
            pluralText: c.pluralText || undefined,
            pluralLang: c.pluralLang || undefined,
            translationHint: c.translationHint || undefined,
            streak: c.streak || 0,
            difficulty: c.difficulty || undefined,
            createdAt: c.createdAt,
            userId: c.userId ? c.userId.trim() : undefined
          }));

          console.log(`[Supabase] Loaded ${mappedFolders.length} folders and ${mappedCards.length} cards (Full database read).`);
          let transcripts: any[] = [];
          try {
            if (fs.existsSync(DB_PATH)) {
              const fileContent = fs.readFileSync(DB_PATH, "utf-8");
              const parsed = JSON.parse(fileContent);
              transcripts = parsed.transcripts || [];
            }
          } catch (e) {
            console.error("Failed to load transcripts in Supabase success path:", e);
          }

          // Use Supabase cloud as authoritative primary source when available,
          // merging any local-only user records
          let sourceFolders = [...mappedFolders];
          let sourceCards = [...mappedCards];
          if (fs.existsSync(DB_PATH)) {
            try {
              const parsed = JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
              const cloudFolderIds = new Set(mappedFolders.map((f: any) => f.id));
              const cloudCardIds = new Set(mappedCards.map((c: any) => c.id));
              
              if (Array.isArray(parsed.folders)) {
                for (const lf of parsed.folders) {
                  if (!cloudFolderIds.has(lf.id)) {
                    sourceFolders.push(lf);
                  }
                }
              }
              if (Array.isArray(parsed.cards)) {
                for (const lc of parsed.cards) {
                  if (!cloudCardIds.has(lc.id)) {
                    sourceCards.push(lc);
                  }
                }
              }
            } catch (e) {}
          }

          const userFolders = sourceFolders.filter((f: any) => {
            const itemUserId = f.userId ? f.userId.trim() : null;
            return itemUserId === currentUserId;
          });
          const userFolderIds = new Set(userFolders.map((f: any) => f.id));
          const userCards = sourceCards.filter((c: any) => {
            const itemUserId = c.userId ? c.userId.trim() : null;
            return itemUserId === currentUserId || (c.folderId && userFolderIds.has(c.folderId));
          });
          const userTranscripts = transcripts.filter((t: any) => {
            const itemUserId = t.userId ? t.userId.trim() : null;
            return itemUserId === currentUserId;
          });

          return res.json({ folders: userFolders, cards: userCards, transcripts: userTranscripts, dbStatus });
        }
      } else {
        dbStatus.error = "Supabase not configured in .env";
      }
    } catch (supabaseErr) {
      console.error("[Supabase GET Error]", supabaseErr);
      dbStatus.error = (supabaseErr as Error).message;
    }

    // Fallback to local db.json
    try {
      if (fs.existsSync(DB_PATH)) {
        const fileContent = fs.readFileSync(DB_PATH, "utf-8");
        const parsed = JSON.parse(fileContent);
        const rawFolders = parsed.folders || [];
        const rawCards = parsed.cards || [];
        const rawTranscripts = parsed.transcripts || [];

        const userFolders = rawFolders.filter((f: any) => {
          const itemUserId = f.userId ? f.userId.trim() : null;
          return itemUserId === currentUserId;
        });
        const userFolderIds = new Set(userFolders.map((f: any) => f.id));
        const userCards = rawCards.filter((c: any) => {
          const itemUserId = c.userId ? c.userId.trim() : null;
          return itemUserId === currentUserId || (c.folderId && userFolderIds.has(c.folderId));
        });
        const userTranscripts = rawTranscripts.filter((t: any) => {
          const itemUserId = t.userId ? t.userId.trim() : null;
          return itemUserId === currentUserId;
        });

        return res.json({ folders: userFolders, cards: userCards, transcripts: userTranscripts, dbStatus });
      } else {
        res.json({ folders: initialFolders, cards: initialCards, transcripts: [], dbStatus });
      }
    } catch (err) {
      console.error("Failed to read DB", err);
      res.json({ folders: initialFolders, cards: initialCards, transcripts: [], dbStatus });
    }
  });

  // API Route - Save Flashcard Data
  app.post("/api/data", async (req, res) => {
    const users = loadUsers(DB_PATH);
    const currentUser = (req as any).user;
    if (users.length > 0 && !currentUser) {
      return res.status(401).json({ error: "غير مصرح لك بالحفظ. يرجى تسجيل الدخول أولاً." });
    }
    const currentUserId = currentUser ? (currentUser.userId || currentUser.id) : "admin";
    const isAdmin = currentUser ? currentUser.role === "admin" : true;

    const folders = req.body.folders || [];
    const cards = req.body.cards || [];
    const transcripts = req.body.transcripts || [];
    
    let dbStatus = {
      supabaseActive: false,
      tablesExist: false,
      error: null as string | null
    };

    // Always save locally with user isolation
    try {
      let parsed: any = { folders: [], cards: [], transcripts: [], users };
      if (fs.existsSync(DB_PATH)) {
        try {
          parsed = JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
        } catch (pe) {}
      }
      const primaryAdmin = users.find(u => u.role === "admin");
      const defaultAdminId = primaryAdmin ? primaryAdmin.id : "admin";

      const otherFolders = (parsed.folders || []).filter((f: any) => {
        const itemUserId = f.userId || defaultAdminId;
        return itemUserId !== currentUserId;
      });
      const otherCards = (parsed.cards || []).filter((c: any) => {
        const itemUserId = c.userId || defaultAdminId;
        return itemUserId !== currentUserId;
      });
      const otherTranscripts = (parsed.transcripts || []).filter((t: any) => {
        const itemUserId = t.userId || defaultAdminId;
        return itemUserId !== currentUserId;
      });

      const userFolders = folders.map((f: any) => ({ ...f, userId: currentUserId }));
      const userCards = cards.map((c: any) => ({ ...c, userId: currentUserId }));
      const userTranscripts = transcripts.map((t: any) => ({ ...t, userId: currentUserId }));

      parsed.folders = [...otherFolders, ...userFolders];
      parsed.cards = [...otherCards, ...userCards];
      parsed.transcripts = [...otherTranscripts, ...userTranscripts];
      parsed.users = users;

      fs.writeFileSync(DB_PATH, JSON.stringify(parsed, null, 2), "utf-8");
      console.log(`[Local DB] Saved ${userFolders.length} folders & ${userCards.length} cards for user (${currentUserId}).`);
    } catch (err) {
      console.error("Failed to save local DB backup", err);
    }

    try {
      const supabase = getSupabase();
      if (supabase) {
        dbStatus.supabaseActive = true;
        dbStatus.tablesExist = true; // Optimistic status for immediate response

        // Kick off Supabase sync in the background without blocking the HTTP response
        (async () => {
          try {
            console.log(`[Supabase Background Sync] Starting background synchronization for user (${currentUserId})...`);

            // 1. Check if tables actually exist before trying to read/write
            const { data: testDecks, error: dbDecksErr } = await supabase.from('decks').select('id').limit(1);
            const { data: testCards, error: dbCardsErr } = await supabase.from('cards').select('id').limit(1);

            if (dbDecksErr || dbCardsErr) {
              const err = dbDecksErr || dbCardsErr;
              console.warn("⚠️ [Supabase Background Sync Blocked] Table 'decks' or 'cards' not found or inaccessible:", err ? err.message : "Table not found");
              return;
            }

            // Fetch user's existing records to identify which records were deleted (using chunked fetch)
            let allDbDecks: any[] = [];
            let dFrom = 0;
            while (true) {
              let dQuery = supabase.from('decks').select('id');
              if (currentUserId) dQuery = dQuery.eq('userId', currentUserId);
              const { data: chunk } = await dQuery.range(dFrom, dFrom + 999);
              if (!chunk || chunk.length === 0) break;
              allDbDecks.push(...chunk);
              if (chunk.length < 1000) break;
              dFrom += 1000;
            }

            let allDbCards: any[] = [];
            let cFrom = 0;
            while (true) {
              let cQuery = supabase.from('cards').select('id');
              if (currentUserId) cQuery = cQuery.eq('userId', currentUserId);
              const { data: chunk } = await cQuery.range(cFrom, cFrom + 999);
              if (!chunk || chunk.length === 0) break;
              allDbCards.push(...chunk);
              if (chunk.length < 1000) break;
              cFrom += 1000;
            }

            const activeDeckIds = new Set(folders.map((f: any) => f.id));
            const activeCardIds = new Set(cards.map((c: any) => c.id));

            if (allDbCards.length > 0 && activeCardIds.size > 0) {
              const cardsToDelete = allDbCards.filter((c: any) => !activeCardIds.has(c.id)).map((c: any) => c.id);
              if (cardsToDelete.length > 0) {
                console.log(`[Supabase Background Sync] Deleting ${cardsToDelete.length} obsolete cards for user (${currentUserId})...`);
                for (let i = 0; i < cardsToDelete.length; i += 500) {
                  await supabase.from('cards').delete().in('id', cardsToDelete.slice(i, i + 500));
                }
              }
            }

            if (allDbDecks.length > 0 && activeDeckIds.size > 0) {
              const decksToDelete = allDbDecks.filter((d: any) => !activeDeckIds.has(d.id)).map((d: any) => d.id);
              if (decksToDelete.length > 0) {
                console.log(`[Supabase Background Sync] Deleting ${decksToDelete.length} obsolete decks for user (${currentUserId})...`);
                for (let i = 0; i < decksToDelete.length; i += 500) {
                  const chunk = decksToDelete.slice(i, i + 500);
                  await supabase.from('decks').update({ parentId: null }).in('id', chunk);
                  await supabase.from('decks').delete().in('id', chunk);
                }
              }
            }

            // 2. Upsert decks (Pass 1: parentId = null)
            const decksNoParent = folders.map((f: any, index: number) => ({
              id: f.id,
              parentId: null,
              name: f.name,
              description: f.description || null,
              color: f.color,
              coverImage: f.coverImage || null,
              coverImagePosition: f.coverImagePosition || '50% 50%',
              frontLang: f.frontLang,
              backLang: f.backLang,
              position: index,
              createdAt: f.createdAt || new Date().toISOString(),
              updatedAt: f.updatedAt || new Date().toISOString(),
              userId: f.userId || currentUserId
            }));
            
            if (decksNoParent.length > 0) {
              for (let i = 0; i < decksNoParent.length; i += 500) {
                const { error: dErr1 } = await supabase.from('decks').upsert(decksNoParent.slice(i, i + 500));
                if (dErr1) throw dErr1;
              }
            }

            // 3. Upsert decks (Pass 2: resolve parentId)
            const decksWithParent = folders.map((f: any, index: number) => ({
              id: f.id,
              parentId: f.parentId || null,
              name: f.name,
              description: f.description || null,
              color: f.color,
              coverImage: f.coverImage || null,
              coverImagePosition: f.coverImagePosition || '50% 50%',
              frontLang: f.frontLang,
              backLang: f.backLang,
              position: index,
              createdAt: f.createdAt || new Date().toISOString(),
              updatedAt: f.updatedAt || new Date().toISOString(),
              userId: f.userId || currentUserId
            }));

            if (decksWithParent.length > 0) {
              for (let i = 0; i < decksWithParent.length; i += 500) {
                const { error: dErr2 } = await supabase.from('decks').upsert(decksWithParent.slice(i, i + 500));
                if (dErr2) throw dErr2;
              }
            }

            // 4. Upsert all active cards in batches
            const cardsToInsert = cards.map((c: any, index: number) => ({
              id: c.id,
              folderId: c.folderId,
              frontText: c.frontText,
              frontLang: c.frontLang,
              frontImage: c.frontImage || null,
              frontImagePosition: c.frontImagePosition || '50% 50%',
              frontAudioUrl: c.frontAudioUrl || null,
              backText: c.backText,
              backLang: c.backLang,
              backImage: c.backImage || null,
              backImagePosition: c.backImagePosition || '50% 50%',
              backAudioUrl: c.backAudioUrl || null,
              isArticleMode: c.isArticleMode || false,
              correctArticle: c.correctArticle || '',
              isPluralMode: c.isPluralMode || false,
              pluralText: c.pluralText || '',
              pluralLang: c.pluralLang || 'de',
              translationHint: c.translationHint || null,
              streak: c.streak || 0,
              difficulty: c.difficulty || 'medium',
              position: index,
              createdAt: c.createdAt || new Date().toISOString(),
              userId: c.userId || currentUserId
            }));

            if (cardsToInsert.length > 0) {
              for (let i = 0; i < cardsToInsert.length; i += 500) {
                const { error: cErr } = await supabase.from('cards').upsert(cardsToInsert.slice(i, i + 500));
                if (cErr) throw cErr;
              }
            }

            console.log("[Supabase Background Sync] Sync completed successfully!");
          } catch (bgErr) {
            console.error("[Supabase Background Sync Error]", (bgErr as Error).message || bgErr);
          }
        })();
      }
    } catch (supabaseErr) {
      console.error("[Supabase Sync Initialization Error]", (supabaseErr as Error).message);
      dbStatus.error = (supabaseErr as Error).message;
    }

    // Immediately return success response with local db state (Supabase will finalize in the background)
    res.json({ status: "success", message: "Data saved successfully", dbStatus });
  });

  // ─── Shared Decks System ────────────────────────────────────────────────────────
  const SHARED_DECKS_PATH = path.join(process.cwd(), "shared_decks.json");

  function loadSharedDecks(): Record<string, any> {
    try {
      if (fs.existsSync(SHARED_DECKS_PATH)) {
        const raw = fs.readFileSync(SHARED_DECKS_PATH, "utf-8").trim();
        if (raw) return JSON.parse(raw);
      }
    } catch (e) {
      console.error("[Shared Decks] Error reading shared_decks.json:", e);
    }
    return {};
  }

  function saveSharedDecks(data: Record<string, any>) {
    try {
      fs.writeFileSync(SHARED_DECKS_PATH, JSON.stringify(data, null, 2), "utf-8");
    } catch (e) {
      console.error("[Shared Decks] Error writing shared_decks.json:", e);
    }
  }

  // API Route - Create or update a shared deck link
  app.post("/api/share/folder", express.json({ limit: "50mb" }), async (req, res) => {
    try {
      const { folder, cards, subfolders, authorName } = req.body;
      if (!folder || !folder.name) {
        return res.status(400).json({ success: false, error: "بيانات المجلد غير صالحة" });
      }

      // Generate a clean, unique 8-character hex ID
      const shareId = crypto.randomBytes(4).toString("hex");

      const shared = loadSharedDecks();
      const payload = {
        id: shareId,
        folder: {
          id: folder.id,
          name: folder.name,
          description: folder.description || "",
          color: folder.color || "#0056f6",
          coverImage: folder.coverImage || "",
          coverImagePosition: folder.coverImagePosition || "50% 50%",
          frontLang: folder.frontLang || "de",
          backLang: folder.backLang || "ar",
          parentId: folder.parentId || null
        },
        cards: (cards || []).map((c: any, index: number) => ({
          id: c.id,
          folderId: c.folderId || folder.id,
          frontText: c.frontText || "",
          frontLang: c.frontLang || folder.frontLang || "de",
          frontImage: c.frontImage || "",
          frontImagePosition: c.frontImagePosition || "50% 50%",
          frontAudioUrl: c.frontAudioUrl || "",
          backText: c.backText || "",
          backLang: c.backLang || folder.backLang || "ar",
          backImage: c.backImage || "",
          backImagePosition: c.backImagePosition || "50% 50%",
          backAudioUrl: c.backAudioUrl || "",
          isArticleMode: !!c.isArticleMode,
          correctArticle: c.correctArticle || "",
          isPluralMode: !!c.isPluralMode,
          pluralText: c.pluralText || "",
          pluralLang: c.pluralLang || "de",
          translationHint: c.translationHint || "",
          streak: c.streak || 0,
          difficulty: c.difficulty || "medium",
          orderIndex: index
        })),
        subfolders: (subfolders || []).map((sf: any) => ({
          id: sf.id,
          name: sf.name,
          description: sf.description || "",
          color: sf.color || "#0056f6",
          coverImage: sf.coverImage || "",
          coverImagePosition: sf.coverImagePosition || "50% 50%",
          frontLang: sf.frontLang || "de",
          backLang: sf.backLang || "ar",
          parentId: sf.parentId
        })),
        cardCount: (cards || []).length,
        authorName: authorName || (req as any).user?.username || (req as any).user?.name || "صاحب الملف",
        createdAt: new Date().toISOString(),
        views: 0
      };

      shared[shareId] = payload;
      saveSharedDecks(shared);

      const host = req.get("x-forwarded-host") || req.get("host") || "localhost:3000";
      const proto = req.get("x-forwarded-proto") || req.protocol || "http";
      const shareUrl = `${proto}://${host}/?share=${shareId}`;

      console.log(`[Shared Decks] Created share link: ${shareUrl} for folder "${folder.name}" with ${payload.cardCount} cards`);

      return res.json({
        success: true,
        shareId,
        shareUrl,
        cardCount: payload.cardCount,
        folderName: folder.name
      });
    } catch (err: any) {
      console.error("[Shared Decks Error]", err);
      return res.status(500).json({ success: false, error: err.message || "حدث خطأ أثناء إنشاء رابط المشاركة" });
    }
  });

  // API Route - Get shared deck by shareId (public, no authentication required)
  app.get("/api/share/:shareId", (req, res) => {
    try {
      const { shareId } = req.params;
      const shared = loadSharedDecks();
      const item = shared[shareId];
      if (!item) {
        return res.status(404).json({ success: false, error: "الملف المشارك غير موجود أو انتهت صلاحيته" });
      }

      item.views = (item.views || 0) + 1;
      saveSharedDecks(shared);

      return res.json({ success: true, data: item });
    } catch (err: any) {
      console.error("[Shared Decks Error]", err);
      return res.status(500).json({ success: false, error: err.message || "تعذر تحميل الملف المشارك" });
    }
  });

  // Redirect /share/:shareId directly to /?share=:shareId for easy friendly links
  app.get("/share/:shareId", (req, res) => {
    res.redirect(`/?share=${req.params.shareId}`);
  });

  // ─── Direct User-to-User Folder Sending & Bell Inbox System ──────────────────────
  const DIRECT_SHARES_PATH = path.join(process.cwd(), "direct_shares.json");

  function loadDirectShares(): any[] {
    try {
      if (fs.existsSync(DIRECT_SHARES_PATH)) {
        const raw = fs.readFileSync(DIRECT_SHARES_PATH, "utf-8").trim();
        if (raw) {
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed : [];
        }
      }
    } catch (e) {
      console.error("[Direct Shares] Error reading direct_shares.json:", e);
    }
    return [];
  }

  function saveDirectShares(items: any[]) {
    try {
      fs.writeFileSync(DIRECT_SHARES_PATH, JSON.stringify(items, null, 2), "utf-8");
    } catch (e) {
      console.error("[Direct Shares] Error writing direct_shares.json:", e);
    }
  }

  // List available recipient users in the system (excluding the current user)
  app.get("/api/users/recipients", async (req: any, res: any) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, error: "يجب تسجيل الدخول أولاً" });
      }
      let users = loadUsers(DB_PATH);
      try {
        if (getSupabase()) {
          users = await syncUsersWithSupabase(DB_PATH);
        }
      } catch (e) {}

      const currentUserId = req.user.userId || req.user.id;
      const recipients = users
        .filter((u) => u.id !== currentUserId && u.status !== "suspended")
        .map((u) => ({
          id: u.id,
          username: u.username,
          name: u.name || u.username,
          role: u.role,
        }));

      return res.json({ success: true, users: recipients });
    } catch (err: any) {
      console.error("[Direct Shares] Failed to load recipients:", err);
      return res.status(500).json({ success: false, error: "تعذر جلب قائمة المستخدمين" });
    }
  });

  // Send a folder directly to one or more users in the system
  app.post("/api/direct-shares/send", express.json({ limit: "50mb" }), async (req: any, res: any) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, error: "يجب تسجيل الدخول لإرسال المجلدات" });
      }

      const { recipientIds, recipientId, folder, cards, subfolders, message } = req.body || {};
      const senderId = req.user.userId || req.user.id;

      const rawIds: string[] = Array.isArray(recipientIds)
        ? recipientIds
        : recipientId
        ? [recipientId]
        : [];
      const targetIds = Array.from(new Set(rawIds.map((id) => String(id).trim()).filter((id) => id && id !== senderId)));

      if (!folder || !folder.name) {
        return res.status(400).json({ success: false, error: "بيانات المجلد غير صالحة" });
      }
      if (targetIds.length === 0) {
        return res.status(400).json({ success: false, error: "يرجى اختيار مستخدم واحد على الأقل لإرسال المجلد إليه" });
      }

      let users = loadUsers(DB_PATH);
      if (users.length === 0 && getSupabase()) {
        try {
          users = await syncUsersWithSupabase(DB_PATH);
        } catch (e) {}
      }

      const targetUsers = targetIds
        .map((id) => users.find((u) => u.id === id))
        .filter((u): u is NonNullable<typeof u> => Boolean(u));

      if (targetUsers.length === 0) {
        return res.status(404).json({ success: false, error: "لم يتم العثور على المستخدم المستهدف في النظام" });
      }

      const sanitizedFolder = {
        id: folder.id,
        name: folder.name,
        description: folder.description || "",
        color: folder.color || "#0056f6",
        coverImage: folder.coverImage || "",
        coverImagePosition: folder.coverImagePosition || "50% 50%",
        frontLang: folder.frontLang || "de",
        backLang: folder.backLang || "ar",
        createdAt: folder.createdAt || new Date().toISOString(),
        updatedAt: folder.updatedAt || new Date().toISOString()
      };

      const sanitizedSubfolders = Array.isArray(subfolders)
        ? subfolders.map((sf: any) => ({
            id: sf.id,
            name: sf.name,
            description: sf.description || "",
            color: sf.color || "#0056f6",
            coverImage: sf.coverImage || "",
            coverImagePosition: sf.coverImagePosition || "50% 50%",
            frontLang: sf.frontLang || "de",
            backLang: sf.backLang || "ar",
            parentId: sf.parentId || folder.id,
            createdAt: sf.createdAt || new Date().toISOString(),
            updatedAt: sf.updatedAt || new Date().toISOString()
          }))
        : [];

      const sanitizedCards = Array.isArray(cards)
        ? cards.map((c: any, index: number) => ({
            id: c.id,
            folderId: c.folderId || folder.id,
            frontText: c.frontText || "",
            frontLang: c.frontLang || folder.frontLang || "de",
            frontImage: c.frontImage || "",
            frontImagePosition: c.frontImagePosition || "50% 50%",
            frontAudioUrl: c.frontAudioUrl || "",
            backText: c.backText || "",
            backLang: c.backLang || folder.backLang || "ar",
            backImage: c.backImage || "",
            backImagePosition: c.backImagePosition || "50% 50%",
            backAudioUrl: c.backAudioUrl || "",
            isArticleMode: !!c.isArticleMode,
            correctArticle: c.correctArticle || "",
            isPluralMode: !!c.isPluralMode,
            pluralText: c.pluralText || "",
            pluralLang: c.pluralLang || "de",
            translationHint: c.translationHint || "",
            streak: 0,
            difficulty: c.difficulty || "medium",
            createdAt: c.createdAt || new Date().toISOString(),
            orderIndex: index
          }))
        : [];

      const allShares = loadDirectShares();
      const nowIso = new Date().toISOString();
      const cleanMessage = typeof message === "string" ? message.trim().slice(0, 300) : "";

      const createdItems = targetUsers.map((recipient) => ({
        id: "ds_" + Date.now() + "_" + crypto.randomBytes(3).toString("hex"),
        senderId,
        senderUsername: req.user.username,
        senderName: req.user.name || req.user.username,
        recipientId: recipient.id,
        recipientUsername: recipient.username,
        recipientName: recipient.name || recipient.username,
        folder: sanitizedFolder,
        subfolders: sanitizedSubfolders,
        cards: sanitizedCards,
        cardCount: sanitizedCards.length,
        message: cleanMessage || undefined,
        createdAt: nowIso,
        isRead: false,
        isImported: false
      }));

      saveDirectShares([...createdItems, ...allShares]);

      console.log(
        `[Direct Shares] User "${req.user.username}" sent folder "${folder.name}" (${sanitizedCards.length} cards) to: ${targetUsers
          .map((u) => u.username)
          .join(", ")}`
      );

      return res.json({
        success: true,
        sentCount: createdItems.length,
        recipients: targetUsers.map((u) => ({ id: u.id, username: u.username, name: u.name || u.username }))
      });
    } catch (err: any) {
      console.error("[Direct Shares] Error sending folder:", err);
      return res.status(500).json({ success: false, error: err.message || "حدث خطأ أثناء إرسال المجلد" });
    }
  });

  // Get incoming sent folders (Bell notifications) for the current logged-in user
  app.get("/api/direct-shares/inbox", (req: any, res: any) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, error: "غير مصرح" });
      }
      const userId = req.user.userId || req.user.id;
      const items = loadDirectShares()
        .filter((item) => item.recipientId === userId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const unreadCount = items.filter((item) => !item.isRead).length;
      return res.json({ success: true, items, unreadCount });
    } catch (err: any) {
      console.error("[Direct Shares] Error fetching inbox:", err);
      return res.status(500).json({ success: false, error: "تعذر جلب الإشعارات" });
    }
  });

  // Mark an incoming shared folder notification as read
  app.patch("/api/direct-shares/:id/read", (req: any, res: any) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, error: "غير مصرح" });
      }
      const userId = req.user.userId || req.user.id;
      const { id } = req.params;
      const allShares = loadDirectShares();
      const idx = allShares.findIndex((item) => item.id === id && item.recipientId === userId);
      if (idx === -1) {
        return res.status(404).json({ success: false, error: "الإشعار غير موجود" });
      }
      allShares[idx].isRead = true;
      saveDirectShares(allShares);
      return res.json({ success: true, item: allShares[idx] });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: "تعذر تحديث حالة الإشعار" });
    }
  });

  // Mark an incoming shared folder as imported into the recipient's library
  app.patch("/api/direct-shares/:id/imported", (req: any, res: any) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, error: "غير مصرح" });
      }
      const userId = req.user.userId || req.user.id;
      const { id } = req.params;
      const allShares = loadDirectShares();
      const idx = allShares.findIndex((item) => item.id === id && item.recipientId === userId);
      if (idx === -1) {
        return res.status(404).json({ success: false, error: "الإشعار غير موجود" });
      }
      allShares[idx].isRead = true;
      allShares[idx].isImported = true;
      allShares[idx].importedAt = new Date().toISOString();
      saveDirectShares(allShares);
      return res.json({ success: true, item: allShares[idx] });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: "تعذر تحديث حالة الإدراج" });
    }
  });

  // Delete an incoming shared folder notification from inbox
  app.delete("/api/direct-shares/:id", (req: any, res: any) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, error: "غير مصرح" });
      }
      const userId = req.user.userId || req.user.id;
      const { id } = req.params;
      const allShares = loadDirectShares();
      const filtered = allShares.filter((item) => !(item.id === id && item.recipientId === userId));
      if (filtered.length === allShares.length) {
        return res.status(404).json({ success: false, error: "الإشعار غير موجود" });
      }
      saveDirectShares(filtered);
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: "تعذر حذف الإشعار" });
    }
  });


  // API Route - Force Push Local data to Supabase Cloud
  app.post("/api/sync/push", async (req, res) => {
    try {
      const users = loadUsers(DB_PATH);
      const currentUser = (req as any).user;
      if (users.length > 0 && (!currentUser || currentUser.role !== "admin")) {
        return res.status(403).json({ error: "هذه الميزة متاحة فقط لحساب المشرف (Admin)." });
      }

      const supabase = getSupabase();
      if (!supabase) {
        return res.status(400).json({ error: "اتصال قاعدة البيانات Supabase غير نشط حالياً." });
      }

      if (!fs.existsSync(DB_PATH)) {
        return res.status(404).json({ error: "الملف المحلي db.json غير موجود." });
      }

      const fileContent = fs.readFileSync(DB_PATH, "utf-8");
      const parsed = JSON.parse(fileContent);
      const folders = parsed.folders || [];
      const cards = parsed.cards || [];

      console.log(`[Manual Sync Push] Direct upload of ${folders.length} folders and ${cards.length} cards in batches...`);

      // Get existing decks/cards using chunking
      let allDbDecks: any[] = [];
      let dFrom = 0;
      while (true) {
        const { data: chunk } = await supabase.from('decks').select('id').range(dFrom, dFrom + 999);
        if (!chunk || chunk.length === 0) break;
        allDbDecks.push(...chunk);
        if (chunk.length < 1000) break;
        dFrom += 1000;
      }

      let allDbCards: any[] = [];
      let cFrom = 0;
      while (true) {
        const { data: chunk } = await supabase.from('cards').select('id').range(cFrom, cFrom + 999);
        if (!chunk || chunk.length === 0) break;
        allDbCards.push(...chunk);
        if (chunk.length < 1000) break;
        cFrom += 1000;
      }

      const activeDeckIds = new Set(folders.map((f: any) => f.id));
      const activeCardIds = new Set(cards.map((c: any) => c.id));

      if (allDbCards.length > 0 && activeCardIds.size > 0) {
        const cardsToDelete = allDbCards.filter((c: any) => !activeCardIds.has(c.id)).map((c: any) => c.id);
        if (cardsToDelete.length > 0) {
          for (let i = 0; i < cardsToDelete.length; i += 500) {
            await supabase.from('cards').delete().in('id', cardsToDelete.slice(i, i + 500));
          }
        }
      }

      if (allDbDecks.length > 0 && activeDeckIds.size > 0) {
        const decksToDelete = allDbDecks.filter((d: any) => !activeDeckIds.has(d.id)).map((d: any) => d.id);
        if (decksToDelete.length > 0) {
          for (let i = 0; i < decksToDelete.length; i += 500) {
            const chunk = decksToDelete.slice(i, i + 500);
            await supabase.from('decks').update({ parentId: null }).in('id', chunk);
            await supabase.from('decks').delete().in('id', chunk);
          }
        }
      }

      // 1. Pass 1: Upsert decks with parentId = null in batches
      const decksNoParent = folders.map((f: any, index: number) => ({
        id: f.id,
        parentId: null,
        name: f.name,
        description: f.description || null,
        color: f.color,
        coverImage: f.coverImage || null,
        coverImagePosition: f.coverImagePosition || '50% 50%',
        frontLang: f.frontLang,
        backLang: f.backLang,
        position: index,
        createdAt: f.createdAt || new Date().toISOString(),
        updatedAt: f.updatedAt || new Date().toISOString(),
        userId: f.userId || currentUser?.userId || currentUser?.id
      }));

      if (decksNoParent.length > 0) {
        for (let i = 0; i < decksNoParent.length; i += 500) {
          const { error: dErr1 } = await supabase.from('decks').upsert(decksNoParent.slice(i, i + 500));
          if (dErr1) throw dErr1;
        }
      }

      // 2. Pass 2: Upsert decks with parentId resolved in batches
      const decksWithParent = folders.map((f: any, index: number) => ({
        id: f.id,
        parentId: f.parentId || null,
        name: f.name,
        description: f.description || null,
        color: f.color,
        coverImage: f.coverImage || null,
        coverImagePosition: f.coverImagePosition || '50% 50%',
        frontLang: f.frontLang,
        backLang: f.backLang,
        position: index,
        createdAt: f.createdAt || new Date().toISOString(),
        updatedAt: f.updatedAt || new Date().toISOString(),
        userId: f.userId || currentUser?.userId || currentUser?.id
      }));

      if (decksWithParent.length > 0) {
        for (let i = 0; i < decksWithParent.length; i += 500) {
          const { error: dErr2 } = await supabase.from('decks').upsert(decksWithParent.slice(i, i + 500));
          if (dErr2) throw dErr2;
        }
      }

      // 3. Upsert cards in batches
      const cardsToInsert = cards.map((c: any, index: number) => ({
        id: c.id,
        folderId: c.folderId,
        frontText: c.frontText,
        frontLang: c.frontLang,
        frontImage: c.frontImage || null,
        frontImagePosition: c.frontImagePosition || '50% 50%',
        frontAudioUrl: c.frontAudioUrl || null,
        backText: c.backText,
        backLang: c.backLang,
        backImage: c.backImage || null,
        backImagePosition: c.backImagePosition || '50% 50%',
        backAudioUrl: c.backAudioUrl || null,
        isArticleMode: c.isArticleMode || false,
        correctArticle: c.correctArticle || '',
        isPluralMode: c.isPluralMode || false,
        pluralText: c.pluralText || '',
        pluralLang: c.pluralLang || 'de',
        translationHint: c.translationHint || null,
        streak: c.streak || 0,
        difficulty: c.difficulty || 'medium',
        position: index,
        createdAt: c.createdAt || new Date().toISOString(),
        userId: c.userId || currentUser?.userId || currentUser?.id
      }));

      if (cardsToInsert.length > 0) {
        for (let i = 0; i < cardsToInsert.length; i += 500) {
          const { error: cErr } = await supabase.from('cards').upsert(cardsToInsert.slice(i, i + 500));
          if (cErr) throw cErr;
        }
      }

      // Also push user accounts to Supabase app_users table (projecting core schema columns)
      const usersToPush = (parsed.users || []).map((u: any) => ({
        id: u.id,
        username: u.username,
        name: u.name,
        role: u.role,
        salt: u.salt,
        passwordHash: u.passwordHash,
        createdAt: u.createdAt || new Date().toISOString()
      }));
      if (usersToPush.length > 0) {
        try {
          const { error: uErr } = await supabase.from('app_users').upsert(usersToPush);
          if (uErr) {
            console.warn("[Manual Sync Push] app_users upsert note:", uErr.message);
          } else {
            console.log(`[Manual Sync Push] Successfully pushed ${usersToPush.length} user accounts to Supabase app_users table`);
          }
        } catch (uErr: any) {
          console.warn("[Manual Sync Push] app_users sync notice:", uErr.message || uErr);
        }
      }

      res.json({
        status: "success",
        message: `تمت مزامنة ورفع ${folders.length} مجلدات و ${cards.length} بطاقات و ${usersToPush.length} حسابات مستخدمين بنجاح إلى قاعدة بيانات السحابة!`
      });
    } catch (err: any) {
      console.error("[Manual Sync Push Error]", err);
      res.status(500).json({
        error: `فشل رفع البيانات إلى السحابة. قد تكون حقول صيغة الجمع مفقودة في جدولك أو توجد مشكلة اتصال. خطأ: ${err.message || err}`
      });
    }
  });

  // API Route - Force Pull Cloud data from Supabase to Local file db.json
  app.post("/api/sync/pull", async (req, res) => {
    try {
      const users = loadUsers(DB_PATH);
      const currentUser = (req as any).user;
      if (users.length > 0 && (!currentUser || currentUser.role !== "admin")) {
        return res.status(403).json({ error: "هذه الميزة متاحة فقط لحساب المشرف (Admin)." });
      }

      const supabase = getSupabase();
      if (!supabase) {
        return res.status(400).json({ error: "اتصال قاعدة البيانات Supabase غير نشط حالياً." });
      }

      console.log("[Manual Sync Pull] Fetching folders and cards from Supabase with chunking...");
      
      let allDecks: any[] = [];
      let deckFrom = 0;
      while (true) {
        const { data: chunk, error } = await supabase
          .from('decks')
          .select('*')
          .order('position', { ascending: true })
          .range(deckFrom, deckFrom + 999);

        if (error) throw error;
        if (!chunk || chunk.length === 0) break;
        allDecks.push(...chunk);
        if (chunk.length < 1000) break;
        deckFrom += 1000;
      }

      let allCards: any[] = [];
      let cardFrom = 0;
      while (true) {
        const { data: chunk, error } = await supabase
          .from('cards')
          .select('*')
          .order('position', { ascending: true })
          .range(cardFrom, cardFrom + 999);

        if (error) throw error;
        if (!chunk || chunk.length === 0) break;
        allCards.push(...chunk);
        if (chunk.length < 1000) break;
        cardFrom += 1000;
      }

      const decks = allDecks;
      const cards = allCards;

      const mappedFolders = (decks || []).map((d: any) => ({
        id: d.id,
        parentId: d.parentId || undefined,
        name: d.name,
        description: d.description || undefined,
        color: d.color,
        coverImage: d.coverImage || undefined,
        coverImagePosition: d.coverImagePosition || undefined,
        frontLang: d.frontLang,
        backLang: d.backLang,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        userId: d.userId ? d.userId.trim() : undefined
      }));

      const mappedCards = (cards || []).map((c: any) => ({
        id: c.id,
        folderId: c.folderId,
        frontText: c.frontText,
        frontLang: c.frontLang,
        frontImage: c.frontImage || undefined,
        frontImagePosition: c.frontImagePosition || undefined,
        frontAudioUrl: c.frontAudioUrl || undefined,
        backText: c.backText,
        backLang: c.backLang,
        backImage: c.backImage || undefined,
        backImagePosition: c.backImagePosition || undefined,
        backAudioUrl: c.backAudioUrl || undefined,
        isArticleMode: c.isArticleMode ?? false,
        correctArticle: c.correctArticle || undefined,
        isPluralMode: c.isPluralMode ?? false,
        pluralText: c.pluralText || undefined,
        pluralLang: c.pluralLang || undefined,
        translationHint: c.translationHint || undefined,
        streak: c.streak || 0,
        difficulty: c.difficulty || undefined,
        createdAt: c.createdAt,
        userId: c.userId ? c.userId.trim() : undefined
      }));

      // Preserve existing users and transcripts when pulling
      let existingUsers = loadUsers(DB_PATH);
      let existingTranscripts: any[] = [];
      if (fs.existsSync(DB_PATH)) {
        try {
          const current = JSON.parse(fs.readFileSync(DB_PATH, "utf-8"));
          existingTranscripts = current.transcripts || [];
        } catch (e) {}
      }

      // Sync users with Supabase app_users table if available
      try {
        existingUsers = await syncUsersWithSupabase(DB_PATH);
      } catch (e) {}

      // Update local storage preserving users and transcripts
      fs.writeFileSync(
        DB_PATH,
        JSON.stringify({ folders: mappedFolders, cards: mappedCards, transcripts: existingTranscripts, users: existingUsers }, null, 2),
        "utf-8"
      );

      res.json({
        status: "success",
        message: `تم سحب ${mappedFolders.length} مجلدات و ${mappedCards.length} بطاقات و ${existingUsers.length} حسابات من السحابة بنجاح!`,
        folders: mappedFolders,
        cards: mappedCards
      });
    } catch (err: any) {
      console.error("[Manual Sync Pull Error]", err);
      res.status(500).json({
        error: `فشل سحب البيانات من السحابة. خطأ: ${err.message || err}`
      });
    }
  });


  // Clean up any old tts_cache directory if present on server start to save server disk quota
  const TTS_CACHE_DIR = path.join(process.cwd(), "tts_cache");
  if (fs.existsSync(TTS_CACHE_DIR)) {
    try {
      fs.rmSync(TTS_CACHE_DIR, { recursive: true, force: true });
      console.log("[TTS] Cleaned up server-side tts_cache directory to conserve disk space.");
    } catch (err) {
      console.warn("Could not clean up tts_cache directory:", err);
    }
  }

  // Piper C++ v1.2.0 crashes if phoneme_id_map contains any key with >1 Unicode codepoint (e.g. "aɪ", "aʊ")
  const sanitizePiperModelJson = (jsonPath: string): boolean => {
    try {
      if (!fs.existsSync(jsonPath)) return false;
      const raw = fs.readFileSync(jsonPath, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.phoneme_id_map === "object" && parsed.phoneme_id_map !== null) {
        let removed = 0;
        for (const key of Object.keys(parsed.phoneme_id_map)) {
          if (Array.from(key).length !== 1) {
            delete parsed.phoneme_id_map[key];
            removed++;
          }
        }
        if (removed > 0) {
          fs.writeFileSync(jsonPath, JSON.stringify(parsed, null, 2), "utf-8");
          console.log(`[PiperSanitize] Stripped ${removed} multi-codepoint phoneme key(s) from ${path.basename(jsonPath)} for Piper v1.2.0 compatibility.`);
          return true;
        }
      }
    } catch (err) {
      console.warn(`[PiperSanitize] Failed inspecting ${jsonPath}:`, err);
    }
    return false;
  };

  const sanitizeAllPiperModelJsons = (modelsDir: string): number => {
    let fixedCount = 0;
    try {
      if (!fs.existsSync(modelsDir)) return 0;
      const files = fs.readdirSync(modelsDir);
      for (const file of files) {
        if (file.endsWith(".onnx.json")) {
          if (sanitizePiperModelJson(path.join(modelsDir, file))) {
            fixedCount++;
          }
        }
      }
    } catch (err) {
      console.warn("[PiperSanitize] Directory scan error:", err);
    }
    return fixedCount;
  };

  // API Route - Get Piper TTS catalog and local models status
  const handleGetTtsCatalog = (req: express.Request, res: express.Response) => {
    const modelsDir = path.join(process.cwd(), "piper_models");
    const piperExec = path.join(process.cwd(), "piper_bin", "piper");
    const piperInstalled = fs.existsSync(piperExec);

    const catalog = [
      // German Voices (🇩🇪)
      {
        id: "de_DE-thorsten-medium",
        name: "Thorsten Medium (ألماني ذكوري - متوسط)",
        lang: "de",
        langName: "Deutsch (German)",
        flag: "🇩🇪",
        quality: "Medium (61 MB)",
        sample: "Guten Tag! Das ist die deutsche Thorsten-Stimme von Piper TTS.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx.json"
      },
      {
        id: "de_DE-thorsten-high",
        name: "Thorsten High (ألماني ذكوري - عالي الجودة)",
        lang: "de",
        langName: "Deutsch (German)",
        flag: "🇩🇪",
        quality: "High (110 MB)",
        sample: "Hallo! Dies ist die hochauflösende Thorsten-Stimme für klares Deutsch.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/high/de_DE-thorsten-high.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/high/de_DE-thorsten-high.onnx.json"
      },
      {
        id: "de_DE-kerstin-low",
        name: "Kerstin Low (ألماني أنثوي - سريع ونقي)",
        lang: "de",
        langName: "Deutsch (German)",
        flag: "🇩🇪",
        quality: "Low (16 MB)",
        sample: "Hallo! Ich bin Kerstin. Ich spreche Deutsch mit Ihnen.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/kerstin/low/de_DE-kerstin-low.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/kerstin/low/de_DE-kerstin-low.onnx.json"
      },
      {
        id: "de_DE-pavoque-low",
        name: "Pavoque Low (ألماني - خفيف وسريع)",
        lang: "de",
        langName: "Deutsch (German)",
        flag: "🇩🇪",
        quality: "Low (16 MB)",
        sample: "Guten Tag! Ich bin Pavoque und spreche fließend Deutsch.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/pavoque/low/de_DE-pavoque-low.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/pavoque/low/de_DE-pavoque-low.onnx.json"
      },
      {
        id: "de_DE-ramona-low",
        name: "Ramona Low (ألماني أنثوي - خفيف)",
        lang: "de",
        langName: "Deutsch (German)",
        flag: "🇩🇪",
        quality: "Low (16 MB)",
        sample: "Herzlich willkommen! Ich spreche Deutsch für Ihre Lernkarten.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/ramona/low/de_DE-ramona-low.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/ramona/low/de_DE-ramona-low.onnx.json"
      },
      // Arabic Voices (🇯🇴)
      {
        id: "ar_JO-kareem-medium",
        name: "Kareem (عربي ذكوري - أردني/فصيح)",
        lang: "ar",
        langName: "العربية (Arabic)",
        flag: "🇯🇴",
        quality: "Medium (61 MB)",
        sample: "مرحباً بك! هذه تجربة الصوت العربي لتقنية بايبر.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/ar/ar_JO/kareem/medium/ar_JO-kareem-medium.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/ar/ar_JO/kareem/medium/ar_JO-kareem-medium.onnx.json"
      },
      {
        id: "ar_JO-kareem-low",
        name: "Kareem Low (عربي ذكوري - خفيف)",
        lang: "ar",
        langName: "العربية (Arabic)",
        flag: "🇯🇴",
        quality: "Low (16 MB)",
        sample: "أهلاً بك، صوت كريم العربي الخفيف السريع.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/ar/ar_JO/kareem/low/ar_JO-kareem-low.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/ar/ar_JO/kareem/low/ar_JO-kareem-low.onnx.json"
      },
      // English Voices (🇺🇸/🇬🇧)
      {
        id: "en_US-lessac-medium",
        name: "Lessac (إنجليزي أمريكي - متوسط)",
        lang: "en",
        langName: "English (US)",
        flag: "🇺🇸",
        quality: "Medium (61 MB)",
        sample: "Hello! This is the Lessac American English neural voice.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json"
      },
      {
        id: "en_US-amy-medium",
        name: "Amy (إنجليزي أمريكي - إيمي)",
        lang: "en",
        langName: "English (US)",
        flag: "🇺🇸",
        quality: "Medium (61 MB)",
        sample: "Hello! I am Amy, a clear American English voice.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/medium/en_US-amy-medium.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/amy/medium/en_US-amy-medium.onnx.json"
      },
      {
        id: "en_GB-alan-medium",
        name: "Alan (إنجليزي بريطاني - ألان)",
        lang: "en",
        langName: "English (UK)",
        flag: "🇬🇧",
        quality: "Medium (61 MB)",
        sample: "Good day! I am Alan, speaking British English.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alan/medium/en_GB-alan-medium.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_GB/alan/medium/en_GB-alan-medium.onnx.json"
      },
      // French (🇫🇷)
      {
        id: "fr_FR-siwis-medium",
        name: "Siwis (فرنسي - سيويس)",
        lang: "fr",
        langName: "Français (French)",
        flag: "🇫🇷",
        quality: "Medium (61 MB)",
        sample: "Bonjour! C'est la voix française Siwis pour Piper TTS.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx.json"
      },
      // Spanish (🇪🇸)
      {
        id: "es_ES-davefx-medium",
        name: "Davefx (إسباني - ديفيكس)",
        lang: "es",
        langName: "Español (Spanish)",
        flag: "🇪🇸",
        quality: "Medium (61 MB)",
        sample: "¡Hola! Esta es la voz española Davefx para Piper TTS.",
        urlOnnx: "https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/davefx/medium/es_ES-davefx-medium.onnx",
        urlJson: "https://huggingface.co/rhasspy/piper-voices/resolve/main/es/es_ES/davefx/medium/es_ES-davefx-medium.onnx.json"
      }
    ];

    let installedMap: Record<string, { sizeMb: string; meta?: any }> = {};
    if (fs.existsSync(modelsDir)) {
      const files = fs.readdirSync(modelsDir);
      files.filter(f => f.endsWith(".onnx")).forEach(file => {
        const id = file.replace(/\.onnx$/, "");
        const stats = fs.statSync(path.join(modelsDir, file));
        let meta: any = null;
        const metaPath = path.join(modelsDir, `${id}.meta.json`);
        if (fs.existsSync(metaPath)) {
          try {
            meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
          } catch (e) {}
        }
        installedMap[id] = {
          sizeMb: (stats.size / (1024 * 1024)).toFixed(1) + " MB",
          meta
        };
      });
    }

    const result: any[] = catalog.map(item => ({
      ...item,
      isDownloaded: !!installedMap[item.id],
      installedSizeMb: installedMap[item.id]?.sizeMb || null
    }));

    // Also include any custom downloaded models that aren't in standard catalog
    Object.keys(installedMap).forEach(id => {
      if (!result.some(r => r.id === id)) {
        const meta = installedMap[id].meta;
        const parts = id.split("-");
        const langCode = parts[0] || "custom";
        const voiceName = parts[1] || id;
        const quality = parts[2] || "custom";
        const langShort = langCode.includes("_") ? langCode.split("_")[0] : (langCode === "custom" ? "custom" : langCode);

        const urlOnnx = meta?.urlOnnx || `https://huggingface.co/rhasspy/piper-voices/resolve/main/${langShort}/${langCode}/${voiceName}/${quality}/${id}.onnx`;
        const urlJson = meta?.urlJson || `https://huggingface.co/rhasspy/piper-voices/resolve/main/${langShort}/${langCode}/${voiceName}/${quality}/${id}.onnx.json`;

        let flag = "🎯";
        if (langShort === "de") flag = "🇩🇪";
        else if (langShort === "ar") flag = "🇯🇴";
        else if (langShort === "en") flag = "🇺🇸";
        else if (langShort === "fr") flag = "🇫🇷";
        else if (langShort === "es") flag = "🇪🇸";

        result.push({
          id,
          name: meta?.name || id,
          lang: langShort,
          langName: langShort === "custom" ? "صوت مخصص (Custom)" : (meta?.name || id),
          flag,
          quality: "Custom Neural",
          sample: meta?.sample || "تجربة الصوت المخصص",
          urlOnnx,
          urlJson,
          isDownloaded: true,
          installedSizeMb: installedMap[id].sizeMb,
          isCustom: true
        });
      }
    });

    res.json({
      piperInstalled,
      models: result
    });
  };

  app.get("/api/tts/catalog", handleGetTtsCatalog);
  app.get("/api/tts/models/catalog", handleGetTtsCatalog);

  // Active in-memory state for model download progress tracking
  const ttsModelDownloadProgress: Record<string, {
    loadedBytes: number;
    totalBytes: number;
    percent: number;
    loadedMb: string;
    totalMb: string;
    speed: string;
    status: "downloading" | "completed" | "error" | "idle";
    step: string;
    files?: {
      onnx: { name: string; status: "pending" | "downloading" | "completed" | "error"; sizeMb?: string; sizeBytes?: number; error?: string };
      json: { name: string; status: "pending" | "downloading" | "completed" | "error"; sizeKb?: string; sizeBytes?: number; error?: string };
    };
  }> = {};

  // API Route - Get live progress of model download
  app.get("/api/tts/models/download-progress", (req, res) => {
    const modelId = req.query.modelId as string;
    if (!modelId) {
      return res.status(400).json({ error: "modelId is required" });
    }
    const prog = ttsModelDownloadProgress[modelId] || {
      loadedBytes: 0,
      totalBytes: 0,
      percent: 0,
      loadedMb: "0.0 MB",
      totalMb: "0.0 MB",
      speed: "0.0 MB/s",
      status: "idle",
      step: "لم يبدأ التنزيل بعد",
      files: {
        onnx: { name: `${modelId}.onnx`, status: "pending" },
        json: { name: `${modelId}.onnx.json`, status: "pending" }
      }
    };
    return res.json(prog);
  });

  // Helper to auto-download/restore missing Piper model on server
  async function downloadPiperModelIfNotExists(modelId: string): Promise<boolean> {
    try {
      const modelsDir = path.join(process.cwd(), "piper_models");
      if (!fs.existsSync(modelsDir)) {
        fs.mkdirSync(modelsDir, { recursive: true });
      }
      const cleanId = modelId.replace(/\.onnx$/, "").trim();
      const onnxPath = path.join(modelsDir, `${cleanId}.onnx`);
      const jsonPath = path.join(modelsDir, `${cleanId}.onnx.json`);

      if (fs.existsSync(onnxPath) && fs.statSync(onnxPath).size > 1024) {
        sanitizePiperModelJson(jsonPath);
        return true;
      }

      const parts = cleanId.split("-");
      if (parts.length < 2) return false;

      const langCode = parts[0];
      const voiceName = parts[1];
      const quality = parts[2] || "medium";
      const langShort = langCode.split("_")[0];

      const urlOnnx = `https://huggingface.co/rhasspy/piper-voices/resolve/main/${langShort}/${langCode}/${voiceName}/${quality}/${cleanId}.onnx`;
      const urlJson = `https://huggingface.co/rhasspy/piper-voices/resolve/main/${langShort}/${langCode}/${voiceName}/${quality}/${cleanId}.onnx.json`;

      console.log(`[TTS Auto-Restore] Auto-downloading missing Piper model ${cleanId} from HuggingFace...`);

      const resOnnx = await fetch(urlOnnx, { redirect: "follow" });
      if (!resOnnx.ok) {
        console.warn(`[TTS Auto-Restore] Failed to fetch ONNX for ${cleanId}: HTTP ${resOnnx.status}`);
        return false;
      }
      const bufOnnx = Buffer.from(await resOnnx.arrayBuffer());
      fs.writeFileSync(onnxPath, bufOnnx);

      const resJson = await fetch(urlJson, { redirect: "follow" });
      if (resJson.ok) {
        const bufJson = Buffer.from(await resJson.arrayBuffer());
        fs.writeFileSync(jsonPath, bufJson);
        sanitizePiperModelJson(jsonPath);
      }

      return fs.existsSync(onnxPath) && fs.statSync(onnxPath).size > 1024;
    } catch (err) {
      console.warn(`[TTS Auto-Restore] Error auto-downloading ${modelId}:`, err);
      return false;
    }
  }

  // API Route - Download a Piper model dynamically by ID or URLs
  app.post("/api/tts/models/download", express.json(), async (req, res) => {
    const { modelId, urlOnnx, urlJson } = req.body;
    if (!modelId) {
      return res.status(400).json({ error: "modelId is required" });
    }

    const modelsDir = path.join(process.cwd(), "piper_models");
    if (!fs.existsSync(modelsDir)) {
      fs.mkdirSync(modelsDir, { recursive: true });
    }

    const onnxPath = path.join(modelsDir, `${modelId}.onnx`);
    const jsonPath = path.join(modelsDir, `${modelId}.onnx.json`);

    try {
      // Determine URLs
      let finalOnnxUrl = urlOnnx;
      let finalJsonUrl = urlJson;

      if (!finalOnnxUrl) {
        // Parse language and voice from modelId e.g. "de_DE-thorsten-medium"
        const parts = modelId.split("-");
        const langCode = parts[0]; // "de_DE"
        const voiceName = parts[1]; // "thorsten"
        const quality = parts[2] || "medium"; // "medium"
        const langShort = langCode.split("_")[0]; // "de"

        finalOnnxUrl = `https://huggingface.co/rhasspy/piper-voices/resolve/main/${langShort}/${langCode}/${voiceName}/${quality}/${modelId}.onnx`;
        finalJsonUrl = `https://huggingface.co/rhasspy/piper-voices/resolve/main/${langShort}/${langCode}/${voiceName}/${quality}/${modelId}.onnx.json`;
      }

      console.log(`Downloading Piper model ${modelId} from ${finalOnnxUrl}...`);

      ttsModelDownloadProgress[modelId] = {
        loadedBytes: 0,
        totalBytes: 0,
        percent: 1,
        loadedMb: "0.0 MB",
        totalMb: "جاري الحساب...",
        speed: "0.0 MB/s",
        status: "downloading",
        step: "جاري بدء الاتصال وجلب ملف النموذج الأساسي (.onnx)...",
        files: {
          onnx: { name: `${modelId}.onnx`, status: "downloading" },
          json: { name: `${modelId}.onnx.json`, status: "pending" }
        }
      };

      // Stream download helper function
      const downloadStream = async (url: string, destPath: string, isMainOnnx: boolean, sizeMbHint?: string) => {
        const fetchRes = await fetch(url, { redirect: "follow" });
        if (!fetchRes.ok) {
          throw new Error(`HTTP ${fetchRes.status}: ${fetchRes.statusText} عند محاولة تحميل ${path.basename(destPath)}`);
        }

        let contentLengthHeader = fetchRes.headers.get("content-length") || fetchRes.headers.get("x-linked-size");
        let total = contentLengthHeader ? parseInt(contentLengthHeader, 10) : 0;

        if (!total || isNaN(total)) {
          if (sizeMbHint) {
            const parsedMb = parseFloat(sizeMbHint);
            if (!isNaN(parsedMb) && parsedMb > 0) {
              total = Math.round(parsedMb * 1024 * 1024);
            }
          }
        }

        const fileStream = fs.createWriteStream(destPath);

        if (fetchRes.body) {
          const { Readable } = await import("stream");
          const nodeStream = Readable.fromWeb(fetchRes.body as any);
          let loaded = 0;
          let lastTime = Date.now();
          let lastLoaded = 0;
          let currentSpeed = "0.0 MB/s";

          await new Promise<void>((resolve, reject) => {
            nodeStream.on("data", (chunk: Buffer) => {
              loaded += chunk.length;
              fileStream.write(chunk);

              if (isMainOnnx) {
                const now = Date.now();
                const timeDiff = (now - lastTime) / 1000;
                if (timeDiff >= 0.25) {
                  const bytesDiff = loaded - lastLoaded;
                  const speedMb = bytesDiff / (1024 * 1024 * timeDiff);
                  if (speedMb >= 1) {
                    currentSpeed = `${speedMb.toFixed(1)} MB/s`;
                  } else {
                    currentSpeed = `${Math.round(bytesDiff / (1024 * timeDiff))} KB/s`;
                  }
                  lastTime = now;
                  lastLoaded = loaded;
                }

                const percent = total > 0 ? Math.min(90, Math.round((loaded / total) * 90)) : 10;
                const loadedMb = (loaded / (1024 * 1024)).toFixed(1) + " MB";
                const totalMb = total > 0 ? (total / (1024 * 1024)).toFixed(1) + " MB" : (loadedMb + " MB");

                ttsModelDownloadProgress[modelId] = {
                  loadedBytes: loaded,
                  totalBytes: total,
                  percent,
                  loadedMb,
                  totalMb,
                  speed: currentSpeed,
                  status: "downloading",
                  step: `[1/2] تنزيل ملف النموذج: ${loadedMb} / ${totalMb} (${percent}%) - ⚡ ${currentSpeed}`,
                  files: {
                    onnx: { name: `${modelId}.onnx`, status: "downloading", sizeMb: loadedMb, sizeBytes: loaded },
                    json: { name: `${modelId}.onnx.json`, status: "pending" }
                  }
                };
              }
            });

            nodeStream.on("end", () => {
              fileStream.end(() => resolve());
            });

            nodeStream.on("error", (err) => {
              fileStream.close();
              reject(err);
            });

            fileStream.on("error", (err) => {
              reject(err);
            });
          });
        } else {
          const buffer = Buffer.from(await fetchRes.arrayBuffer());
          fs.writeFileSync(destPath, buffer);
        }
      };

      // 1. Download main ONNX model
      try {
        await downloadStream(finalOnnxUrl, onnxPath, true, req.body.sizeMb);
      } catch (onnxErr: any) {
        throw new Error(`ملف النموذج الأساسي (.onnx): ${onnxErr.message}`);
      }

      if (!fs.existsSync(onnxPath) || fs.statSync(onnxPath).size < 1024) {
        throw new Error("ملف النموذج الأساسي (.onnx) غير صالح أو حجمه فارغ.");
      }

      const onnxStats = fs.statSync(onnxPath);
      const onnxSizeMb = (onnxStats.size / (1024 * 1024)).toFixed(1) + " MB";

      // 2. Download JSON config
      let jsonSizeKb = "0 KB";
      let jsonSizeBytes = 0;
      if (finalJsonUrl) {
        if (ttsModelDownloadProgress[modelId]) {
          ttsModelDownloadProgress[modelId].percent = 92;
          ttsModelDownloadProgress[modelId].step = "[2/2] جاري تنزيل والتحقق من ملف الإعدادات (.onnx.json)...";
          if (ttsModelDownloadProgress[modelId].files) {
            ttsModelDownloadProgress[modelId].files!.onnx = {
              name: `${modelId}.onnx`,
              status: "completed",
              sizeMb: onnxSizeMb,
              sizeBytes: onnxStats.size
            };
            ttsModelDownloadProgress[modelId].files!.json = {
              name: `${modelId}.onnx.json`,
              status: "downloading"
            };
          }
        }

        try {
          await downloadStream(finalJsonUrl, jsonPath, false);
        } catch (jsonErr: any) {
          throw new Error(`ملف التوصيف والإعدادات (.onnx.json): ${jsonErr.message}`);
        }

        if (fs.existsSync(jsonPath) && fs.statSync(jsonPath).size > 10) {
          sanitizePiperModelJson(jsonPath);
          const jsonStats = fs.statSync(jsonPath);
          jsonSizeBytes = jsonStats.size;
          jsonSizeKb = (jsonStats.size / 1024).toFixed(1) + " KB";

          // Verify it is valid JSON
          try {
            JSON.parse(fs.readFileSync(jsonPath, "utf-8"));
          } catch (parseErr) {
            console.warn("JSON config file parsing warning:", parseErr);
          }
        }
      }

      // Total size
      const totalBytes = onnxStats.size + jsonSizeBytes;
      const totalSizeMb = (totalBytes / (1024 * 1024)).toFixed(1) + " MB";

      // Save metadata for custom or catalog models
      const metaPath = path.join(modelsDir, `${modelId}.meta.json`);
      try {
        fs.writeFileSync(metaPath, JSON.stringify({
          id: modelId,
          name: req.body.name || modelId,
          urlOnnx: finalOnnxUrl,
          urlJson: finalJsonUrl,
          sizeMb: onnxSizeMb,
          jsonSizeKb,
          totalSizeMb,
          downloadedAt: Date.now()
        }, null, 2));
      } catch (e) {}

      ttsModelDownloadProgress[modelId] = {
        loadedBytes: totalBytes,
        totalBytes: totalBytes,
        percent: 100,
        loadedMb: totalSizeMb,
        totalMb: totalSizeMb,
        speed: "0.0 MB/s",
        status: "completed",
        step: "اكتمل تنزيل والتحقق من الملفين بنجاح 100%!",
        files: {
          onnx: {
            name: `${modelId}.onnx`,
            status: "completed",
            sizeMb: onnxSizeMb,
            sizeBytes: onnxStats.size
          },
          json: {
            name: `${modelId}.onnx.json`,
            status: "completed",
            sizeKb: jsonSizeKb,
            sizeBytes: jsonSizeBytes
          }
        }
      };

      return res.json({
        success: true,
        modelId,
        sizeMb: onnxSizeMb,
        totalSizeMb,
        files: {
          onnx: { name: `${modelId}.onnx`, status: "completed", sizeMb: onnxSizeMb },
          json: { name: `${modelId}.onnx.json`, status: "completed", sizeKb: jsonSizeKb }
        },
        message: `تم تنزيل ملف النموذج (${onnxSizeMb}) وملف الإعدادات (${jsonSizeKb}) بنجاح.`
      });
    } catch (err: any) {
      console.error("Error downloading model:", err);
      if (fs.existsSync(onnxPath)) fs.unlinkSync(onnxPath);
      if (fs.existsSync(jsonPath)) fs.unlinkSync(jsonPath);

      const errorMessage = err?.message || "فشل التنزيل";

      ttsModelDownloadProgress[modelId] = {
        loadedBytes: 0,
        totalBytes: 0,
        percent: 0,
        loadedMb: "0 MB",
        totalMb: "0 MB",
        speed: "0.0 MB/s",
        status: "error",
        step: `فشل التنزيل: ${errorMessage}`,
        files: {
          onnx: {
            name: `${modelId}.onnx`,
            status: errorMessage.includes(".onnx") ? "error" : "completed",
            error: errorMessage.includes(".onnx") ? errorMessage : undefined
          },
          json: {
            name: `${modelId}.onnx.json`,
            status: errorMessage.includes(".json") ? "error" : "pending",
            error: errorMessage.includes(".json") ? errorMessage : undefined
          }
        }
      };
      return res.status(500).json({ error: errorMessage });
    }
  });

  // API Route - Repair and Auto-Restore Piper Binaries and Voice Models on Server
  async function repairPiperServerCore(): Promise<{ success: boolean; actionsTaken: string[] }> {
    const piperBinDir = path.join(process.cwd(), "piper_bin");
    const modelsDir = path.join(process.cwd(), "piper_models");

    if (!fs.existsSync(piperBinDir)) fs.mkdirSync(piperBinDir, { recursive: true });
    if (!fs.existsSync(modelsDir)) fs.mkdirSync(modelsDir, { recursive: true });

    const actionsTaken: string[] = [];
    const piperExecPath = path.join(piperBinDir, "piper");

    // 1. Check piper binary & shared libraries
    const requiredLibs = ["libespeak-ng.so", "libonnxruntime.so", "libpiper_phonemize.so"];
    const espeakDataDir = path.join(piperBinDir, "espeak-ng-data");

    let needsBinaryDownload = !fs.existsSync(piperExecPath) || !fs.existsSync(espeakDataDir);
    for (const lib of requiredLibs) {
      if (!fs.existsSync(path.join(piperBinDir, lib))) {
        needsBinaryDownload = true;
        break;
      }
    }

    if (needsBinaryDownload) {
      console.log("[PiperRepair] Restoring Piper binary and Linux shared libraries from GitHub releases...");
      try {
        const { execSync } = await import("child_process");
        const dlCmd = `mkdir -p /tmp/piper_repair && curl -sL "https://github.com/rhasspy/piper/releases/download/v1.2.0/piper_amd64.tar.gz" | tar -xzf - -C /tmp/piper_repair && cp -r /tmp/piper_repair/piper/* "${piperBinDir}/" && rm -rf /tmp/piper_repair`;
        execSync(dlCmd, { timeout: 60000 });
        actionsTaken.push("تم تنزيل واسترجاع ملفات Piper ومكتبات C++ وبيانات espeak-ng-data بنجاح");
      } catch (e: any) {
        console.error("[PiperRepair] Failed to restore piper binary package:", e);
      }
    }

    // Ensure execution permissions
    try {
      if (fs.existsSync(piperExecPath)) fs.chmodSync(piperExecPath, 0o755);
      const phonemizeBin = path.join(piperBinDir, "piper_phonemize");
      if (fs.existsSync(phonemizeBin)) fs.chmodSync(phonemizeBin, 0o755);
      const espeakBin = path.join(piperBinDir, "espeak-ng");
      if (fs.existsSync(espeakBin)) fs.chmodSync(espeakBin, 0o755);
      actionsTaken.push("تم منح صلاحيات التشغيل التنفيذية (0755)");
    } catch (e: any) {
      console.warn("[PiperRepair] chmod warn:", e);
    }

    // 2. Check default models in piper_models/
    const defaultModels = [
      {
        id: "de_DE-thorsten-medium",
        onnxUrl: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx",
        jsonUrl: "https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx.json"
      },
      {
        id: "ar_JO-kareem-medium",
        onnxUrl: "https://huggingface.co/rhasspy/piper-voices/resolve/main/ar/ar_JO/kareem/medium/ar_JO-kareem-medium.onnx",
        jsonUrl: "https://huggingface.co/rhasspy/piper-voices/resolve/main/ar/ar_JO/kareem/medium/ar_JO-kareem-medium.onnx.json"
      },
      {
        id: "en_US-lessac-medium",
        onnxUrl: "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx",
        jsonUrl: "https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json"
      }
    ];

    const { exec } = await import("child_process");

    for (const m of defaultModels) {
      const onnxPath = path.join(modelsDir, `${m.id}.onnx`);
      const jsonPath = path.join(modelsDir, `${m.id}.onnx.json`);

      const isMissingOrTooSmall = !fs.existsSync(onnxPath) || fs.statSync(onnxPath).size < 1000000;
      const isJsonMissing = !fs.existsSync(jsonPath);

      if (isMissingOrTooSmall || isJsonMissing) {
        console.log(`[PiperRepair] Downloading missing model ${m.id}...`);
        try {
          const cmd = `curl -L -o "${onnxPath}" "${m.onnxUrl}" && curl -L -o "${jsonPath}" "${m.jsonUrl}"`;
          await new Promise((resolve) => {
            exec(cmd, { timeout: 120000 }, (err) => {
              if (!err && fs.existsSync(onnxPath) && fs.statSync(onnxPath).size > 1000000) {
                actionsTaken.push(`تم تنزيل وتثبيت النموذج الصوتي: ${m.id}`);
              } else {
                console.warn(`[PiperRepair] Failed downloading model ${m.id}`);
              }
              resolve(true);
            });
          });
        } catch (dlErr) {
          console.error(`[PiperRepair] Error downloading model ${m.id}:`, dlErr);
        }
      }
    }

    // Sanitize all installed .onnx.json phoneme_id_map files for Piper v1.2.0 compatibility
    const sanitizedCount = sanitizeAllPiperModelJsons(modelsDir);
    if (sanitizedCount > 0) {
      actionsTaken.push(`تمت مواءمة ${sanitizedCount} ملف إعدادات صوت (.onnx.json) مع محرك Piper v1.2.0`);
    }

    // 3. Test piper execution
    let testSuccess = false;
    try {
      const { execSync } = await import("child_process");
      const output = execSync(`LD_LIBRARY_PATH="${piperBinDir}" "${piperExecPath}" --version`, { encoding: "utf-8" });
      if (output && output.includes("1.")) {
        testSuccess = true;
      }
    } catch (testErr) {
      console.error("[PiperRepair] Piper execution test failed:", testErr);
    }

    return { success: testSuccess, actionsTaken };
  }

  const repairPiperServer = async (req: express.Request, res: express.Response) => {
    const { success, actionsTaken } = await repairPiperServerCore();
    const piperBinDir = path.join(process.cwd(), "piper_bin");
    const piperExecPath = path.join(piperBinDir, "piper");
    const espeakDataDir = path.join(piperBinDir, "espeak-ng-data");

    return res.json({
      success,
      repaired: actionsTaken.length > 0,
      actionsTaken,
      message: success
        ? "تم فحص وإصلاح ملفات السيرفر بنجاح! محرك Piper وجميع المكتبات والنماذج الصوتية متوفرة وتعمل الآن بكفاءة."
        : "تم فحص الملفات، يرجى المحاولة مرة أخرى أو التأكد من استقرار السيرفر.",
      details: {
        piperInstalled: success,
        piperBinPath: piperExecPath,
        espeakDataExists: fs.existsSync(espeakDataDir)
      }
    });
  };

  app.post("/api/system/repair-piper", express.json(), repairPiperServer);
  app.post("/api/tts/repair", express.json(), repairPiperServer);

  // API Route - Delete a downloaded Piper model
  const handleDeleteModelEndpoint = (modelId: string, res: express.Response) => {
    if (!modelId) return res.status(400).json({ error: "modelId is required" });

    const modelsDir = path.join(process.cwd(), "piper_models");
    const onnxPath = path.join(modelsDir, `${modelId}.onnx`);
    const jsonPath = path.join(modelsDir, `${modelId}.onnx.json`);

    try {
      if (fs.existsSync(onnxPath)) {
        fs.unlinkSync(onnxPath);
      }
      if (fs.existsSync(jsonPath)) {
        fs.unlinkSync(jsonPath);
      }

      // Reset progress tracking object if present
      delete ttsModelDownloadProgress[modelId];

      res.json({ success: true, message: `Model ${modelId} deleted or removed successfully.` });
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to delete model" });
    }
  };

  app.delete("/api/tts/models/:modelId", (req, res) => {
    handleDeleteModelEndpoint(req.params.modelId, res);
  });

  app.post("/api/tts/models/delete", express.json(), (req, res) => {
    handleDeleteModelEndpoint(req.body.modelId, res);
  });

  // API Route - Delete ALL downloaded Piper models to free storage
  app.post("/api/tts/models/clear-all", (req, res) => {
    const modelsDir = path.join(process.cwd(), "piper_models");
    try {
      if (fs.existsSync(modelsDir)) {
        const files = fs.readdirSync(modelsDir);
        for (const file of files) {
          if (file.endsWith(".onnx") || file.endsWith(".json")) {
            try {
              fs.unlinkSync(path.join(modelsDir, file));
            } catch (e) {
              // ignore single file unlink error
            }
          }
        }
      }

      // Reset all progress tracking
      Object.keys(ttsModelDownloadProgress).forEach(k => delete ttsModelDownloadProgress[k]);

      res.json({ success: true, message: "All downloaded models cleared successfully." });
    } catch (err: any) {
      res.status(500).json({ error: err.message || "Failed to clear models directory" });
    }
  });

  // API Route - Get installed Piper TTS models (Legacy compat)
  app.get("/api/tts/models", (req, res) => {
    const modelsDir = path.join(process.cwd(), "piper_models");
    const piperExec = path.join(process.cwd(), "piper_bin", "piper");
    const isInstalled = fs.existsSync(piperExec);

    const modelMetaData: Record<string, { name: string; lang: string; langName: string; flag: string; quality: string; sample: string }> = {
      "de_DE-thorsten-medium": { name: "Thorsten (الألمانية)", lang: "de", langName: "Deutsch (German)", flag: "🇩🇪", quality: "Medium Neural", sample: "Hallo! Das ist die deutsche Piper TTS Stimme." },
      "ar_JO-kareem-medium": { name: "Kareem (العربية)", lang: "ar", langName: "العربية (Arabic)", flag: "🇯🇴", quality: "Medium Neural", sample: "مرحباً بك! هذه تجربة الصوت العربي لتقنية بايبر." },
      "en_US-lessac-medium": { name: "Lessac (English US)", lang: "en", langName: "English (US)", flag: "🇺🇸", quality: "Medium Neural", sample: "Hello! This is the English Piper TTS voice model." }
    };

    let installedModels: any[] = [];
    if (fs.existsSync(modelsDir)) {
      const files = fs.readdirSync(modelsDir);
      const onnxFiles = files.filter(f => f.endsWith(".onnx"));

      installedModels = onnxFiles.map(file => {
        const key = file.replace(/\.onnx$/, "");
        const meta = modelMetaData[key] || {
          name: key,
          lang: key.split("_")[0] || "en",
          langName: key,
          flag: "🌐",
          quality: "Neural",
          sample: "Hello world"
        };
        const stats = fs.statSync(path.join(modelsDir, file));
        return {
          id: key,
          file,
          sizeMb: (stats.size / (1024 * 1024)).toFixed(1) + " MB",
          ...meta
        };
      });
    }

    res.json({
      piperInstalled: isInstalled,
      models: installedModels
    });
  });

  // Class to manage persistent warm Piper process with configurable standby mode (60s idle vs always ready)
  class PersistentPiperManager {
    private activeProc: any = null;
    private currentModelPath: string | null = null;
    private idleTimer: NodeJS.Timeout | null = null;
    private pendingQueue: Array<{
      text: string;
      tempFile: string;
      resolve: (buffer: Buffer | null) => void;
    }> = [];
    private isProcessing = false;
    private mode: "idle_60s" | "always_ready" = "idle_60s";
    private idleTimeoutSeconds = 60;
    private configPath = path.join(process.cwd(), "piper_engine_config.json");

    constructor() {
      this.loadConfig();
    }

    private loadConfig() {
      try {
        if (fs.existsSync(this.configPath)) {
          const raw = JSON.parse(fs.readFileSync(this.configPath, "utf-8"));
          if (raw.mode === "always_ready" || raw.mode === "idle_60s") {
            this.mode = raw.mode;
          }
          if (typeof raw.idleTimeoutSeconds === "number" && raw.idleTimeoutSeconds > 0) {
            this.idleTimeoutSeconds = raw.idleTimeoutSeconds;
          }
        }
      } catch (e) {
        console.warn("Could not read piper_engine_config.json:", e);
      }
    }

    private saveConfig() {
      try {
        fs.writeFileSync(
          this.configPath,
          JSON.stringify({ mode: this.mode, idleTimeoutSeconds: this.idleTimeoutSeconds }, null, 2),
          "utf-8"
        );
      } catch (e) {
        console.warn("Could not write piper_engine_config.json:", e);
      }
    }

    public setMode(mode: "idle_60s" | "always_ready", idleTimeoutSeconds?: number) {
      this.mode = mode === "always_ready" ? "always_ready" : "idle_60s";
      if (typeof idleTimeoutSeconds === "number" && idleTimeoutSeconds > 0) {
        this.idleTimeoutSeconds = idleTimeoutSeconds;
      }
      this.saveConfig();

      if (this.mode === "always_ready") {
        if (this.idleTimer) {
          clearTimeout(this.idleTimer);
          this.idleTimer = null;
        }
        console.log("⚡ [PersistentPiper Engine] Mode set to ALWAYS_READY (جاهز دائماً بكل الحالات بدون خمول).");
      } else {
        console.log(`⏰ [PersistentPiper Engine] Mode set to IDLE_${this.idleTimeoutSeconds}S (جاهز لـ 60 ثانية ثم يخمل لتوفير الذاكرة).`);
        if (this.activeProc) {
          this.touchIdleTimer();
        }
      }
    }

    public getStatus() {
      return {
        mode: this.mode,
        idleTimeoutSeconds: this.idleTimeoutSeconds,
        isProcessActive: !!this.activeProc && !this.activeProc.killed,
        currentModel: this.currentModelPath ? path.basename(this.currentModelPath) : null,
        queueLength: this.pendingQueue.length
      };
    }

    public async warmUp(modelPath?: string): Promise<{ success: boolean; model: string | null; message: string }> {
      const piperBinDir = path.join(process.cwd(), "piper_bin");
      const piperExecutable = path.join(piperBinDir, "piper");

      if (!fs.existsSync(piperExecutable)) {
        return { success: false, model: null, message: "الملف التنفيذي لمحرك Piper غير متوفر في السيرفر" };
      }

      let targetModelPath = modelPath;
      if (!targetModelPath) {
        const modelsDir = path.join(process.cwd(), "piper_models");
        const defaultModels = ["de_DE-thorsten-medium.onnx", "ar_JO-kareem-medium.onnx", "en_US-lessac-medium.onnx"];
        for (const def of defaultModels) {
          const p = path.join(modelsDir, def);
          if (fs.existsSync(p)) {
            targetModelPath = p;
            break;
          }
        }
        if (!targetModelPath && fs.existsSync(modelsDir)) {
          const files = fs.readdirSync(modelsDir);
          const firstOnnx = files.find(f => f.endsWith(".onnx"));
          if (firstOnnx) targetModelPath = path.join(modelsDir, firstOnnx);
        }
      }

      if (!targetModelPath || !fs.existsSync(targetModelPath)) {
        return { success: false, model: null, message: "لم يتم العثور على نموذج صوتي ONNX صالح لتهيئته" };
      }

      if (this.activeProc && this.currentModelPath === targetModelPath) {
        this.touchIdleTimer();
        return { success: true, model: path.basename(targetModelPath), message: "المحرك محمل ودافئ مسبقاً في الذاكرة" };
      }

      this.closeProcess();
      const started = await this.startProcess(piperExecutable, piperBinDir, targetModelPath);
      if (started) {
        this.touchIdleTimer();
        return { success: true, model: path.basename(targetModelPath), message: `تم تجهيز النموذج (${path.basename(targetModelPath)}) بنجاح في الذاكرة` };
      }

      return { success: false, model: path.basename(targetModelPath), message: "تعذر بدء عملية المعالج" };
    }

    public async generateAudio(
      piperExecutable: string,
      piperBinDir: string,
      modelPath: string,
      cleanText: string,
      tempFile: string
    ): Promise<Buffer | null> {
      // Touch/reset idle timer on every request
      this.touchIdleTimer();

      // If a process is active for a DIFFERENT voice model, close it first
      if (this.activeProc && this.currentModelPath !== modelPath) {
        console.log(`[PersistentPiper] Voice model changed from ${path.basename(this.currentModelPath || "")} to ${path.basename(modelPath)}. Resetting engine...`);
        this.closeProcess();
      }

      // Spawn persistent worker process if not active
      if (!this.activeProc) {
        const started = await this.startProcess(piperExecutable, piperBinDir, modelPath);
        if (!started) return null;
      }

      return new Promise<Buffer | null>((resolve) => {
        this.pendingQueue.push({ text: cleanText, tempFile, resolve });
        this.processQueue();
      });
    }

    private touchIdleTimer() {
      if (this.idleTimer) {
        clearTimeout(this.idleTimer);
        this.idleTimer = null;
      }
      if (this.mode === "idle_60s") {
        const timeoutMs = (this.idleTimeoutSeconds || 60) * 1000;
        this.idleTimer = setTimeout(() => {
          console.log(`⏰ [PersistentPiper Engine] Idle timeout (${this.idleTimeoutSeconds}s) reached with no active requests. Closing background engine & releasing RAM...`);
          this.closeProcess();
        }, timeoutMs);
      }
    }

    private startProcess(piperExecutable: string, piperBinDir: string, modelPath: string): Promise<boolean> {
      sanitizePiperModelJson(`${modelPath}.json`);
      return new Promise((resolve) => {
        try {
          console.log(`🚀 [PersistentPiper Engine] Initializing persistent Piper worker for model: ${path.basename(modelPath)} (Mode: ${this.mode})...`);
          const espeakDataDir = path.join(piperBinDir, "espeak-ng-data");

          const proc = spawn(
            piperExecutable,
            [
              "--model", modelPath,
              "--json-input",
              "--espeak_data", espeakDataDir
            ],
            {
              cwd: piperBinDir,
              env: {
                ...process.env,
                LD_LIBRARY_PATH: `${piperBinDir}:${process.env.LD_LIBRARY_PATH || ""}`,
              },
              stdio: ["pipe", "pipe", "pipe"],
            }
          );

          this.activeProc = proc;
          this.currentModelPath = modelPath;

          let isReady = false;

          proc.stderr?.on("data", (data: any) => {
            const str = data.toString();
            if (!isReady && (str.includes("Loaded voice") || str.includes("Initialized piper"))) {
              isReady = true;
              console.log(`⚡ [PersistentPiper Engine] Model loaded into memory! Engine process warm & listening.`);
              resolve(true);
            } else if (str.includes("[error]") || str.includes("terminate called")) {
              console.warn(`[PersistentPiper Engine stderr] ${str.trim()}`);
            }
          });

          proc.on("error", (err: any) => {
            console.error("❌ [PersistentPiper Engine] Process error:", err);
            if (this.activeProc === proc) {
              this.closeProcess();
            }
            if (!isReady) {
              isReady = true;
              resolve(false);
            }
          });

          proc.on("close", (code: any) => {
            console.log(`ℹ️ [PersistentPiper Engine] Worker process ended (code ${code}).`);
            if (this.activeProc === proc) {
              this.closeProcess();
            }
            if (!isReady) {
              isReady = true;
              resolve(false);
            }
          });

          // Safety fallback timer if stderr doesn't emit expected init string fast enough
          setTimeout(() => {
            if (!isReady) {
              isReady = true;
              resolve(this.activeProc === proc && !proc.killed);
            }
          }, 2000);
        } catch (err) {
          console.error("❌ [PersistentPiper Engine] Failed to spawn persistent worker:", err);
          this.closeProcess();
          resolve(false);
        }
      });
    }

    private async processQueue() {
      if (this.isProcessing || this.pendingQueue.length === 0) return;
      this.isProcessing = true;

      const job = this.pendingQueue.shift();
      if (!job) {
        this.isProcessing = false;
        return;
      }

      const expectedProc = this.activeProc;
      if (!expectedProc || !expectedProc.stdin || expectedProc.killed) {
        job.resolve(null);
        this.isProcessing = false;
        this.processQueue();
        return;
      }

      try {
        // Touch idle timer whenever processing a job
        this.touchIdleTimer();

        const jsonPayload = JSON.stringify({
          text: job.text,
          output_file: job.tempFile
        }) + "\n";

        expectedProc.stdin.write(jsonPayload);

        // Fast polling (every 30ms) for generated output WAV file
        let elapsed = 0;
        const checkInterval = 30;
        const maxWaitMs = 12000;

        const pollTimer = setInterval(() => {
          elapsed += checkInterval;
          if (fs.existsSync(job.tempFile)) {
            try {
              const stats = fs.statSync(job.tempFile);
              if (stats.size > 100) {
                clearInterval(pollTimer);
                fs.readFile(job.tempFile, (readErr, data) => {
                  try { fs.unlinkSync(job.tempFile); } catch (e) {}
                  if (!readErr && data && data.length > 100) {
                    job.resolve(data);
                  } else {
                    job.resolve(null);
                  }
                  this.isProcessing = false;
                  this.processQueue();
                });
                return;
              }
            } catch (e) {}
          }

          if (elapsed >= maxWaitMs || this.activeProc !== expectedProc || expectedProc.killed) {
            clearInterval(pollTimer);
            if (fs.existsSync(job.tempFile)) {
              try { fs.unlinkSync(job.tempFile); } catch (e) {}
            }
            job.resolve(null);
            this.isProcessing = false;
            this.processQueue();
          }
        }, checkInterval);
      } catch (err) {
        console.error("❌ [PersistentPiper Engine] Error writing stdin payload:", err);
        if (fs.existsSync(job.tempFile)) {
          try { fs.unlinkSync(job.tempFile); } catch (e) {}
        }
        job.resolve(null);
        this.isProcessing = false;
        this.processQueue();
      }
    }

    public closeProcess() {
      if (this.idleTimer) {
        clearTimeout(this.idleTimer);
        this.idleTimer = null;
      }
      if (this.activeProc) {
        try {
          this.activeProc.stdin?.end();
          this.activeProc.kill("SIGKILL");
        } catch (e) {}
        this.activeProc = null;
      }
      this.currentModelPath = null;
      while (this.pendingQueue.length > 0) {
        const job = this.pendingQueue.shift();
        job?.resolve(null);
      }
    }
  }

  const persistentPiperManager = new PersistentPiperManager();

  // API Routes for Persistent Piper Engine Mode & Status Control
  app.get("/api/tts/piper/engine-status", (req, res) => {
    res.json(persistentPiperManager.getStatus());
  });

  app.post("/api/tts/piper/engine-mode", express.json(), (req, res) => {
    const { mode, idleTimeoutSeconds } = req.body || {};
    if (mode === "always_ready" || mode === "idle_60s") {
      persistentPiperManager.setMode(mode, idleTimeoutSeconds);
      return res.json({ success: true, ...persistentPiperManager.getStatus() });
    }
    return res.status(400).json({ error: "Invalid mode. Allowed: 'idle_60s' or 'always_ready'" });
  });

  app.post("/api/tts/piper/engine-flush", (req, res) => {
    persistentPiperManager.closeProcess();
    res.json({ success: true, message: "تم تفريغ الذاكرة وإغلاق محرك Piper بنجاح", ...persistentPiperManager.getStatus() });
  });

  app.post("/api/tts/piper/engine-warmup", express.json(), async (req, res) => {
    const { modelName } = req.body || {};
    let modelPath: string | undefined;
    if (modelName) {
      modelPath = path.join(process.cwd(), "piper_models", modelName.endsWith(".onnx") ? modelName : `${modelName}.onnx`);
    }
    const result = await persistentPiperManager.warmUp(modelPath);
    res.json({ ...result, ...persistentPiperManager.getStatus() });
  });

  // ==========================================
  // ⚡ SUPERTONIC 3 (Supertone/supertonic-3 · 31 Languages ONNX TTS)
  // ==========================================
  app.get("/api/tts/supertonic3/status", (req, res) => {
    res.json(supertonic3Manager.getInstalledSummary());
  });

  app.post("/api/tts/supertonic3/download", express.json(), async (req, res) => {
    const force = Boolean(req.body?.force);
    const current = supertonic3Manager.getInstalledSummary();
    if (current.isInstalled && !force) {
      return res.json({ success: true, alreadyInstalled: true, ...current });
    }
    // Run download asynchronously so large ONNX downloads (~398MB) don't hit HTTP request timeouts;
    // frontend polls /api/tts/supertonic3/status for real-time progress.
    void supertonic3Manager.downloadModels(force);
    return res.json({
      success: true,
      started: true,
      ...supertonic3Manager.getInstalledSummary()
    });
  });

  app.delete("/api/tts/supertonic3/models", async (req, res) => {
    try {
      await supertonic3Manager.deleteModels();
      res.json({ success: true, ...supertonic3Manager.getInstalledSummary() });
    } catch (err: any) {
      res.status(500).json({ error: err?.message || "تعذر حذف ملفات Supertonic 3" });
    }
  });

  app.post("/api/tts/supertonic3/engine-mode", express.json(), (req, res) => {
    const { mode, idleTimeoutSeconds } = req.body || {};
    if (mode === "always_ready" || mode === "idle_120s") {
      supertonic3Manager.setMode(mode, idleTimeoutSeconds);
      return res.json({ success: true, ...supertonic3Manager.getInstalledSummary() });
    }
    return res.status(400).json({ error: "Invalid mode. Allowed: 'idle_120s' or 'always_ready'" });
  });

  app.post("/api/tts/supertonic3/engine-warmup", async (req, res) => {
    const result = await supertonic3Manager.warmUp();
    res.status(result.success ? 200 : 400).json({
      ...result,
      ...supertonic3Manager.getInstalledSummary()
    });
  });

  app.post("/api/tts/supertonic3/engine-flush", async (req, res) => {
    await supertonic3Manager.flush();
    res.json({
      success: true,
      message: "تم تفريغ جلسات Supertonic 3 من الذاكرة بنجاح",
      ...supertonic3Manager.getInstalledSummary()
    });
  });

  app.post("/api/tts/supertonic3/synthesize", express.json(), async (req, res) => {
    try {
      const body = req.body || {};
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) {
        return res.status(400).json({ error: "النص المطلوب نطقه فارغ" });
      }
      const summary = supertonic3Manager.getInstalledSummary();
      if (!summary.isInstalled) {
        return res.status(404).json({
          error: "حزمة Supertonic 3 غير منزّلة بعد على الخادم",
          needsDownload: true,
          missingFiles: summary.missingFiles
        });
      }
      const result = await supertonic3Manager.synthesize({
        text,
        voice: body.voice || "M3",
        langHint: body.langHint || body.lang || "auto",
        langMode: body.langMode || "auto",
        totalStep: body.totalStep,
        speed: body.speed,
        silenceDuration: body.silenceDuration,
        mixVoice: body.mixEnabled ? body.mixVoice : undefined,
        mixRatio: body.mixEnabled ? body.mixRatio : 0,
        normalizeText: body.normalizeText !== false,
        enableExpressionTags: body.enableExpressionTags !== false,
        seed: body.seedMode === "fixed" ? Number(body.seed) : undefined
      });
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.setHeader("X-Supertonic3-Duration", result.audioDurationSec.toFixed(2));
      res.setHeader("X-Supertonic3-Time-Ms", String(result.processingTimeMs));
      res.setHeader("X-Supertonic3-Lang", result.detectedLang);
      return res.send(result.buffer);
    } catch (err: any) {
      console.error("[Supertonic 3 Synthesize Error]", err);
      return res.status(500).json({
        error: err?.message || "فشل توليد الصوت عبر Supertonic 3",
        provider: "supertonic3"
      });
    }
  });

  const stripEmojis = (str: string): string => {
    if (!str) return "";
    return str
      .replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]/gu, "")
      .replace(/[\uFE0E\uFE0F\u200B\u200D\u20E3\uFEFF]/g, "")
      .replace(/[•●▪▫▸▹➔➜➤★☆♥♡©®™]/g, " ")
      .replace(/[*_~`#]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  };

  // Helper for Gradio Qwen3-TTS / Local TTS Server
  async function generateGradioTtsAudio(
    text: string,
    voice: string = "ryan",
    lang: string = "german",
    serverUrl: string = "http://192.168.0.159:7860",
    speed: number = 1.0,
    bypassCache: boolean = false
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    const normalizedUrl = serverUrl.replace(/\/+$/, "");
    const cleanVoice = voice.replace(/^gradio[:_]/i, "").trim() || "ryan";

    let cleanLang = (lang || "german").toLowerCase().trim();
    const langMap: Record<string, string> = {
      de: "german",
      en: "english",
      ar: "arabic",
      zh: "chinese",
      fr: "french",
      it: "italian",
      ja: "japanese",
      ko: "korean",
      pt: "portuguese",
      ru: "russian",
      es: "spanish"
    };
    if (langMap[cleanLang]) {
      cleanLang = langMap[cleanLang];
    }

    // Dynamic timeout calculation:
    // Base 180s (3 minutes) + 500ms per character, capped up to 10 minutes (600,000ms)
    // This allows Qwen3-TTS ample time to generate long texts/paragraphs without timing out prematurely
    const dynamicTimeoutMs = Math.max(180000, Math.min(600000, 180000 + text.length * 500));

    // Direct endpoint as requested: http://.../gradio_api/call/generate
    const generateEndpoint = `${normalizedUrl}/gradio_api/call/generate`;
    let lastError: any = null;
    let sseAttempted = false;

    try {
      // 1. POST request with strictly 5 elements: [text, voice, lang, instruct, bypass_cache]
      // Element 5: false = serve from cache if available (much faster), true = regenerate new sample and overwrite cache
      const postPayload = {
        data: [text, cleanVoice, cleanLang, null, Boolean(bypassCache)]
      };

      const postRes = await fetch(generateEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(postPayload),
        signal: AbortSignal.timeout(30000)
      });

      if (postRes.ok) {
        const postData = (await postRes.json()) as any;
        const eventId = postData?.event_id;

        if (eventId) {
          sseAttempted = true;
          // 2. GET request for SSE stream: /gradio_api/call/generate/{event_id}
          const streamRes = await fetch(`${generateEndpoint}/${eventId}`, {
            headers: { Accept: "text/event-stream" },
            signal: AbortSignal.timeout(dynamicTimeoutMs)
          });

          if (streamRes.ok) {
            const streamText = await streamRes.text();
            // Process SSE lines from bottom or loop through all messages to find the final complete audio output
            const lines = streamText.split("\n");
            let foundAudioUrl: string | null = null;

            for (let i = lines.length - 1; i >= 0; i--) {
              const line = lines[i].trim();
              if (line.startsWith("data:")) {
                try {
                  const dataJson = JSON.parse(line.slice(5).trim());
                  // Check if it's the final output payload (array containing audio object or path)
                  const candidateArray = Array.isArray(dataJson) ? dataJson : [dataJson];
                  for (const candidate of candidateArray) {
                    if (candidate && typeof candidate === "object") {
                      if (candidate.url) {
                        foundAudioUrl = candidate.url;
                        break;
                      } else if (candidate.path) {
                        foundAudioUrl = `${normalizedUrl}/file=${candidate.path}`;
                        break;
                      }
                    } else if (typeof candidate === "string" && (candidate.endsWith(".wav") || candidate.endsWith(".mp3") || candidate.startsWith("http") || candidate.startsWith("/file="))) {
                      foundAudioUrl = candidate.startsWith("http") ? candidate : `${normalizedUrl}/file=${candidate}`;
                      break;
                    }
                  }
                  if (foundAudioUrl) break;
                } catch (parseErr) {}
              }
            }

            if (foundAudioUrl) {
              const targetUrl = foundAudioUrl.startsWith("http")
                ? foundAudioUrl
                : `${normalizedUrl}${foundAudioUrl.startsWith("/") ? "" : "/"}${foundAudioUrl}`;

              const finalAudioRes = await fetch(targetUrl, {
                signal: AbortSignal.timeout(60000)
              });

              if (finalAudioRes.ok) {
                const arrayBuffer = await finalAudioRes.arrayBuffer();
                return {
                  buffer: Buffer.from(arrayBuffer),
                  mimeType: finalAudioRes.headers.get("content-type") || "audio/wav"
                };
              }
            }
          }
        }
      } else if (postRes.status === 404 || postRes.status === 405) {
        // Only if endpoint is not supported, allow fallback to legacy /run/predict
        sseAttempted = false;
      }
    } catch (sseErr: any) {
      console.warn("Gradio generate SSE error on server proxy:", sseErr);
      lastError = sseErr;
    }

    // Fallback to /run/predict ONLY if /gradio_api/call/generate was not supported on the server
    // NEVER retry if SSE was active and timed out, to protect host machine CPU/GPU from request cascades
    if (!sseAttempted) {
      try {
        const fallbackEndpoint = `${normalizedUrl}/run/predict`;
        const payloadVariations = [
          { fn_index: 0, data: [text, cleanVoice, cleanLang, null, Boolean(bypassCache)] },
          { fn_index: 0, data: [text, cleanVoice, cleanLang, null] },
          { fn_index: 0, data: [text, cleanVoice, cleanLang] }
        ];

        for (const payload of payloadVariations) {
          try {
            const postRes = await fetch(fallbackEndpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
              signal: AbortSignal.timeout(dynamicTimeoutMs)
            });

            if (postRes.ok) {
              const resData = (await postRes.json()) as any;
              const dataArray = resData?.data;
              if (Array.isArray(dataArray) && dataArray.length > 0) {
                const firstItem = dataArray[0];
                if (typeof firstItem === "string" && firstItem.startsWith("data:audio")) {
                  const base64Data = firstItem.split(",")[1];
                  return {
                    buffer: Buffer.from(base64Data, "base64"),
                    mimeType: "audio/wav"
                  };
                }
                const audioUrl =
                  firstItem?.url ||
                  (firstItem?.name ? `${normalizedUrl}/file=${firstItem.name}` : null);
                if (audioUrl) {
                  const targetUrl = audioUrl.startsWith("http")
                    ? audioUrl
                    : `${normalizedUrl}${audioUrl.startsWith("/") ? "" : "/"}${audioUrl}`;
                  const finalAudioRes = await fetch(targetUrl, {
                    signal: AbortSignal.timeout(60000)
                  });
                  if (finalAudioRes.ok) {
                    const arrayBuffer = await finalAudioRes.arrayBuffer();
                    return {
                      buffer: Buffer.from(arrayBuffer),
                      mimeType: finalAudioRes.headers.get("content-type") || "audio/wav"
                    };
                  }
                }
              }
            }
          } catch (varErr) {
            lastError = varErr;
          }
        }
      } catch (e: any) {
        lastError = e;
      }
    }

    throw new Error(
      `تعذر توليد الصوت من سيرفر Gradio (${serverUrl}): ${lastError?.message || "لم يعطِ السيرفر استجابة صوتية صحيحة"}`
    );
  }

  // Endpoint: Test connection to local Gradio Qwen3-TTS server
  app.all("/api/tts/gradio/test", express.json(), async (req, res) => {
    const serverUrl = (req.query.serverUrl || req.body?.serverUrl || "http://192.168.0.159:7860") as string;
    const normalizedUrl = serverUrl.replace(/\/+$/, "");

    const startTime = Date.now();
    try {
      // 1. Ping /config or /info or /
      let isReachable = false;
      let appTitle = "Gradio TTS Server";
      let details: any = {};

      const testEndpoints = [
        `${normalizedUrl}/config`,
        `${normalizedUrl}/info`,
        `${normalizedUrl}/gradio_api/config`,
        `${normalizedUrl}/`
      ];

      for (const ep of testEndpoints) {
        try {
          const pingRes = await fetch(ep, { signal: AbortSignal.timeout(4000) });
          if (pingRes.ok) {
            isReachable = true;
            try {
              const json = await pingRes.json();
              if (json?.app_title || json?.title) appTitle = json.app_title || json.title;
              details = { endpointTested: ep, status: pingRes.status };
            } catch (e) {
              details = { endpointTested: ep, status: pingRes.status, isHtml: true };
            }
            break;
          }
        } catch (pingErr) {}
      }

      const latencyMs = Date.now() - startTime;

      if (!isReachable) {
        return res.status(503).json({
          ok: false,
          serverUrl,
          latencyMs,
          error: `تعذر الوصول إلى سيرفر Gradio على العنوان ${serverUrl}`,
          suggestedSolution: "تأكد أن لابتوبك متصل بنفس شبكة الواي فاي، وأن سيرفر Gradio يعمل على المنفذ 7860 (أو فعّل خيار share=True إذا كنت خارج الشبكة المحلية)."
        });
      }

      return res.json({
        ok: true,
        serverUrl,
        latencyMs,
        title: appTitle,
        details,
        availableVoices: [
          { id: "ryan", name: "Ryan (ذكوري طبيعي - إنجليزي/ألماني)", lang: "en/de", gender: "male" },
          { id: "serena", name: "Serena (أنثوي ناعم وواضح)", lang: "en/de", gender: "female" },
          { id: "vivian", name: "Vivian (أنثوي رنان)", lang: "en/de", gender: "female" },
          { id: "aiden", name: "Aiden (ذكوري شاب وحيوي)", lang: "en/de", gender: "male" },
          { id: "eric", name: "Eric (ذكوري هادئ ورزين)", lang: "en/de", gender: "male" },
          { id: "dylan", name: "Dylan (ذكوري عصري)", lang: "en/de", gender: "male" },
          { id: "uncle_fu", name: "Uncle Fu (ذكوري صيني)", lang: "zh", gender: "male" },
          { id: "ono_anna", name: "Ono Anna (أنثوي ياباني)", lang: "ja", gender: "female" },
          { id: "sohee", name: "Sohee (أنثوي كوري)", lang: "ko", gender: "female" }
        ],
        availableLanguages: [
          "german", "english", "auto", "chinese", "french", "italian", "japanese", "korean", "portuguese", "russian", "spanish", "arabic"
        ]
      });
    } catch (err: any) {
      return res.status(500).json({
        ok: false,
        serverUrl,
        latencyMs: Date.now() - startTime,
        error: err?.message || "خطأ أثناء فحص اتصال سيرفر Gradio"
      });
    }
  });

  // Endpoint: Direct POST to generate Gradio TTS Audio
  app.post("/api/tts/gradio/generate", express.json(), async (req, res) => {
    const {
      text,
      voice = "ryan",
      lang = "german",
      serverUrl = "http://192.168.0.159:7860",
      speed = 1.0,
      bypassCache = false,
      regenerate = false
    } = req.body || {};
    if (!text || !text.trim()) {
      return res.status(400).json({ error: "Text is required" });
    }

    const forceBypass = Boolean(bypassCache || regenerate);

    try {
      const result = await generateGradioTtsAudio(text.trim(), voice, lang, serverUrl, speed, forceBypass);
      res.setHeader("Content-Type", result.mimeType || "audio/wav");
      if (!forceBypass) {
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      } else {
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      }
      return res.send(result.buffer);
    } catch (err: any) {
      console.error("Gradio TTS Generation Error:", err);
      return res.status(502).json({
        error: err?.message || "فشل توليد الصوت من سيرفر Gradio",
        serverUrl
      });
    }
  });

  // Google Translate Proxy Endpoint (Free Google Translate API, No AI/LLM)
  app.get("/api/translate", async (req, res) => {
    const text = (req.query.text as string || "").trim();
    const sl = (req.query.sl as string || "auto").trim();
    const tl = (req.query.tl as string || "ar").trim();

    if (!text) {
      return res.status(400).json({ error: "النص المطلوب ترجمته فارغ" });
    }

    // 1. Try primary Google Translate dict-chrome-ex endpoint (Ultra-fast, reliable, no 429 rate limit)
    try {
      const gtxUrl = `https://translate.googleapis.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const response = await fetch(gtxUrl, {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
        }
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const data: any = await response.json();
        let translatedText = "";
        let detectedSource = sl !== "auto" ? sl : "auto";

        if (Array.isArray(data)) {
          if (Array.isArray(data[0])) {
            translatedText = (typeof data[0][0] === "string" ? data[0][0] : "") || "";
            if (data[0][1] && typeof data[0][1] === "string") {
              detectedSource = data[0][1];
            }
          } else if (typeof data[0] === "string") {
            translatedText = data[0];
          }
        } else if (typeof data === "string") {
          translatedText = data;
        }

        if (translatedText) {
          return res.json({
            success: true,
            translatedText,
            originalText: text,
            sourceLang: detectedSource,
            targetLang: tl,
            service: "Google Translate"
          });
        }
      }
    } catch (err: any) {
      console.warn("Primary Google Translate attempt error:", err?.message);
    }

    // 2. Secondary fallback endpoint (Google Chrome Extension translate endpoint)
    try {
      const fallbackUrl = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);

      const response = await fetch(fallbackUrl, {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
        }
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        const data: any = await response.json();
        let translatedText = "";
        if (Array.isArray(data)) {
          translatedText = (typeof data[0] === "string" ? data[0] : (Array.isArray(data[0]) ? data[0][0] : "")) || "";
        } else if (typeof data === "string") {
          translatedText = data;
        }

        if (translatedText) {
          return res.json({
            success: true,
            translatedText,
            originalText: text,
            sourceLang: sl,
            targetLang: tl,
            service: "Google Translate"
          });
        }
      }
    } catch (fallbackErr: any) {
      console.error("Fallback Google Translate error:", fallbackErr?.message);
    }

    return res.status(500).json({
      error: "تعذر إتمام الترجمة من Google Translate",
      service: "Google Translate"
    });
  });

  app.get("/api/tts", async (req, res) => {
    const text = req.query.text as string;
    const lang = (req.query.lang as string || "en").toLowerCase();
    const requestedVoice = (req.query.voice || req.query.model) as string;
    const gradioServerUrl = (req.query.gradioUrl as string) || "http://192.168.0.159:7860";
    const bypassCache = req.query.bypassCache === "true" || req.query.regenerate === "true" || req.query.force_new === "true" || !!req.query._nocache || req.query.nocache === "true";

    if (!text || !text.trim()) {
      return res.status(400).json({ error: "Text is required" });
    }

    try {
      const cleanText = stripEmojis(text);
      if (!cleanText) {
        return res.status(400).json({ error: "No printable text after stripping emojis" });
      }

      // Check if voice is disabled or turned off
      if (requestedVoice === "none" || requestedVoice === "off" || requestedVoice === "disabled") {
        return res.status(400).json({ error: "Voice audio disabled" });
      }

      // 0. Gradio TTS Engine (Qwen3-TTS / Local Gradio Server)
      const reqVoiceLower = (requestedVoice || "").toLowerCase();
      const isGradioRequested =
        reqVoiceLower.startsWith("gradio:") ||
        reqVoiceLower.startsWith("gradio_") ||
        reqVoiceLower === "gradio" ||
        req.query.provider === "gradio" ||
        req.query.provider === "external" ||
        ["ryan", "serena", "vivian", "aiden", "eric", "dylan", "uncle_fu", "ono_anna", "sohee"].some(v => reqVoiceLower === v || reqVoiceLower.startsWith(v));

      if (isGradioRequested) {
        const gradioVoiceName = reqVoiceLower.replace(/^gradio[:_]/i, "").trim() || "ryan";
        try {
          const gradioResult = await generateGradioTtsAudio(
            cleanText,
            gradioVoiceName,
            lang,
            gradioServerUrl,
            1.0,
            bypassCache
          );
          res.setHeader("Content-Type", gradioResult.mimeType || "audio/wav");
          if (!bypassCache) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          }
          return res.send(gradioResult.buffer);
        } catch (gradioErr: any) {
          console.error("Gradio TTS fetch failed:", gradioErr?.message);
          return res.status(502).json({
            error: `تعذر توليد الصوت من سيرفر Gradio الخارجي (Qwen3-TTS) على ${gradioServerUrl}: ${gradioErr?.message || "تأكد من تشغيل السيرفر ومن العنوان"}`,
            provider: "gradio",
            serverUrl: gradioServerUrl,
            voice: gradioVoiceName
          });
        }
      }

      // 0.5. Supertonic 3 (Supertone/supertonic-3 · 31 Languages ONNX TTS)
      const isSupertonic3Requested =
        reqVoiceLower.startsWith("supertonic3:") ||
        reqVoiceLower.startsWith("supertonic3_") ||
        reqVoiceLower === "supertonic3" ||
        req.query.provider === "supertonic3";

      if (isSupertonic3Requested) {
        const summary = supertonic3Manager.getInstalledSummary();
        if (!summary.isInstalled) {
          return res.status(404).json({
            error: "حزمة Supertonic 3 غير منزّلة بعد على الخادم",
            failedStepTitle: "فحص حزمة Supertonic 3 (ONNX Models + Voice Styles)",
            errorReason: `الملفات المطلوبة لـ Supertonic 3 (${summary.missingFiles.length} من ${summary.totalFilesCount}) غير موجودة على السيرفر.`,
            suggestedSolution: "افتح الإعدادات ← الصوت والنطق ← Supertonic 3 (أحدث إصدار) واضغط زر 'تنزيل الحزمة الكاملة'.",
            needsDownload: true,
            provider: "supertonic3"
          });
        }

        try {
          const voiceCode = (requestedVoice || "M3").replace(/^supertonic3[:_]?/i, "").trim() || "M3";
          const st3Steps = req.query.st3_steps !== undefined ? Number(req.query.st3_steps) : 10;
          const st3Speed = req.query.st3_speed !== undefined ? Number(req.query.st3_speed) : 1.0;
          const st3Silence = req.query.st3_silence !== undefined ? Number(req.query.st3_silence) : 0.2;
          const st3Lang = (req.query.st3_lang as string) || "auto";
          const st3Norm = req.query.st3_norm !== "0";
          const st3Tags = req.query.st3_tags !== "0";
          const st3Mix = (req.query.st3_mix as string) || undefined;
          const st3MixRatio = req.query.st3_mixRatio !== undefined ? Number(req.query.st3_mixRatio) : 0;
          const st3Seed = req.query.st3_seed !== undefined && req.query.st3_seed !== "" ? Number(req.query.st3_seed) : undefined;

          const st3Res = await supertonic3Manager.synthesize({
            text: cleanText,
            voice: voiceCode,
            langHint: lang,
            langMode: st3Lang,
            totalStep: st3Steps,
            speed: st3Speed,
            silenceDuration: st3Silence,
            mixVoice: st3Mix,
            mixRatio: st3Mix ? st3MixRatio : 0,
            normalizeText: st3Norm,
            enableExpressionTags: st3Tags,
            seed: st3Seed
          });

          res.setHeader("Content-Type", "audio/wav");
          res.setHeader("X-Supertonic3-Duration", st3Res.audioDurationSec.toFixed(2));
          res.setHeader("X-Supertonic3-Time-Ms", String(st3Res.processingTimeMs));
          res.setHeader("X-Supertonic3-Lang", st3Res.detectedLang);
          if (!bypassCache && st3Seed !== undefined) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          } else if (!bypassCache) {
            res.setHeader("Cache-Control", "private, max-age=300");
          } else {
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          }
          return res.send(st3Res.buffer);
        } catch (st3Err: any) {
          console.error("Supertonic 3 TTS generation failed:", st3Err);
          return res.status(500).json({
            error: `فشل توليد الصوت عبر محرك Supertonic 3: ${st3Err?.message || String(st3Err)}`,
            provider: "supertonic3",
            failedStepTitle: "تنفيذ شبكة Supertonic 3 العصبية (ONNX)"
          });
        }
      }

      // Helper function to split text for Google Translate TTS (limit ~150 chars per request)
      function splitTextForGoogleTTS(textToSplit: string, maxLen = 150): string[] {
        if (textToSplit.length <= maxLen) return [textToSplit];
        const sentences = textToSplit.match(/[^.!?;\n\u061B]+[.!?;\n\u061B]*/g) || [textToSplit];
        const chunks: string[] = [];
        let current = "";

        for (const s of sentences) {
          if ((current + " " + s).trim().length <= maxLen) {
            current = (current + " " + s).trim();
          } else {
            if (current) chunks.push(current);
            if (s.length > maxLen) {
              const words = s.split(" ");
              let wordChunk = "";
              for (const w of words) {
                if ((wordChunk + " " + w).trim().length <= maxLen) {
                  wordChunk = (wordChunk + " " + w).trim();
                } else {
                  if (wordChunk) chunks.push(wordChunk);
                  wordChunk = w;
                }
              }
              if (wordChunk) current = wordChunk;
            } else {
              current = s.trim();
            }
          }
        }
        if (current) chunks.push(current);
        return chunks.filter((c) => c.trim().length > 0);
      }

      // 1. Google Translate TTS explicit request
      const isGoogleRequested =
        reqVoiceLower === "google" ||
        reqVoiceLower === "google_tts" ||
        reqVoiceLower === "google_translate" ||
        reqVoiceLower === "google-tts" ||
        reqVoiceLower.includes("google");

      if (isGoogleRequested) {
        const textChunks = splitTextForGoogleTTS(cleanText, 150);
        const chunkBuffers: Buffer[] = [];

        for (const chunk of textChunks) {
          const urls = [
            `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(lang)}&client=tw-ob&q=${encodeURIComponent(chunk)}`,
            `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(lang)}&client=gtx&q=${encodeURIComponent(chunk)}`,
            `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(lang)}&client=dict-chrome-ex&q=${encodeURIComponent(chunk)}`,
            `https://translate.google.com/translate_tts?ie=UTF-8&tl=${encodeURIComponent(lang)}&client=webapp&q=${encodeURIComponent(chunk)}`
          ];

          let chunkBuf: Buffer | null = null;

          for (const url of urls) {
            try {
              const response = await fetch(url, {
                headers: {
                  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
                }
              });

              if (response.ok) {
                const buffer = await response.arrayBuffer();
                const candidate = Buffer.from(buffer);
                const prefix = candidate.toString("utf-8", 0, 20);

                if (candidate.length > 50 && !prefix.includes("<html") && !prefix.includes("<!DOCTYPE") && !prefix.includes("{")) {
                  chunkBuf = candidate;
                  break;
                }
              }
            } catch (fetchErr) {
              console.warn(`TTS fetch failed for ${url}:`, fetchErr);
            }
          }

          if (chunkBuf) {
            chunkBuffers.push(chunkBuf);
          }
        }

        if (chunkBuffers.length > 0) {
          const nodeBuffer = Buffer.concat(chunkBuffers);
          res.setHeader("Content-Type", "audio/mpeg");
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          return res.send(nodeBuffer);
        }

        return res.status(502).json({ error: "Google TTS service failed to generate audio for specified voice" });
      }

      // 2. Piper TTS model request (Strict: NO AUTO-REPAIR - Granular Diagnostic Error Handling)
      const piperBinDir = path.join(process.cwd(), "piper_bin");
      const piperExecutable = path.join(piperBinDir, "piper");
      let piperModel = "ar_JO-kareem-medium.onnx";

      if (requestedVoice) {
        if (requestedVoice.endsWith(".onnx")) {
          piperModel = requestedVoice;
        } else {
          piperModel = `${requestedVoice}.onnx`;
        }
      } else if (lang.startsWith("de")) {
        piperModel = "de_DE-thorsten-medium.onnx";
      } else if (lang.startsWith("en")) {
        piperModel = "en_US-lessac-medium.onnx";
      } else if (lang.startsWith("ar")) {
        piperModel = "ar_JO-kareem-medium.onnx";
      }

      const piperModelPath = path.join(process.cwd(), "piper_models", piperModel);
      const piperModelJsonPath = `${piperModelPath}.json`;

      // Granular Step-by-Step Diagnostic Inspection (No silent auto-repair)
      const checksSummary: Array<{ step: string; status: "passed" | "failed" | "skipped"; detail: string }> = [];

      // Step 1: Check Piper Binary Executable
      const binExists = fs.existsSync(piperExecutable);
      if (binExists) {
        checksSummary.push({
          step: "الخطوة 1: فحص ملف محرك Piper التنفيذي (piper_bin/piper)",
          status: "passed",
          detail: `المحرك التنفيذي موجود في ${piperExecutable}`
        });
      } else {
        checksSummary.push({
          step: "الخطوة 1: فحص ملف محرك Piper التنفيذي (piper_bin/piper)",
          status: "failed",
          detail: "الملف التنفيذي لمحرك Piper غير موجود بالسيرفر"
        });
        checksSummary.push({ step: "الخطوة 2: فحص ملف النموذج الصوتي (ONNX)", status: "skipped", detail: "لم يتم الفحص بسبب فقدان المحرك" });
        checksSummary.push({ step: "الخطوة 3: فحص ملف إعدادات النموذج (JSON)", status: "skipped", detail: "لم يتم الفحص" });

        return res.status(404).json({
          error: "الملف التنفيذي لمحرك Piper TTS غير موجود على الخادم",
          failedStepTitle: "الخطوة 1: فحص ملف محرك Piper التنفيذي",
          errorReason: "المجلد piper_bin أو الملف التنفيذي piper غير موجود على قرص السيرفر",
          suggestedSolution: "اضغط على زر '🔧 فحص وإصلاح ملفات السيرفر' من الإعدادات لإعادة تنزيل المحرك بطلبك.",
          checksSummary,
          technicalDetails: {
            piperExecutable,
            piperExecutableExists: false,
            piperModelPath,
            modelOnnxExists: fs.existsSync(piperModelPath),
            modelJsonExists: fs.existsSync(piperModelJsonPath)
          }
        });
      }

      // Step 2: Check Piper Voice ONNX Model File
      const modelOnnxExists = fs.existsSync(piperModelPath);
      let modelSizeBytes = 0;
      if (modelOnnxExists) {
        try {
          modelSizeBytes = fs.statSync(piperModelPath).size;
        } catch (e) {}
      }

      if (modelOnnxExists && modelSizeBytes > 1000) {
        checksSummary.push({
          step: "الخطوة 2: فحص ملف النموذج الصوتي (ONNX Model File)",
          status: "passed",
          detail: `الملف موجود وحجمه ${(modelSizeBytes / (1024 * 1024)).toFixed(1)} MB`
        });
      } else {
        checksSummary.push({
          step: "الخطوة 2: فحص ملف النموذج الصوتي (ONNX Model File)",
          status: "failed",
          detail: modelOnnxExists ? "ملف ONNX معطوب أو حجمه أقل من 1KB" : `ملف النموذج (${piperModel}) غير محمل بالسيرفر`
        });
        checksSummary.push({ step: "الخطوة 3: فحص ملف إعدادات النموذج (JSON)", status: "skipped", detail: "لم يتم الفحص بسبب فقدان ملف ONNX" });

        return res.status(404).json({
          error: `النموذج الصوتي المطلوب (${piperModel}) غير منزّل أو غير مكتمل على الخادم`,
          failedStepTitle: "الخطوة 2: فحص ملف النموذج الصوتي ONNX",
          errorReason: `ملف النموذج ${piperModelPath} غير متوفر على القرص الصلب للسيرفر`,
          suggestedSolution: "قم بتنزيل الصوت من قائمة الأصوات المتاحة أو اضغط على '🔧 فحص وإصلاح ملفات السيرفر'.",
          checksSummary,
          technicalDetails: {
            piperExecutable,
            piperExecutableExists: true,
            piperModelPath,
            modelOnnxExists,
            modelSizeBytes,
            modelJsonExists: fs.existsSync(piperModelJsonPath)
          }
        });
      }

      // Step 3: Check Piper Voice Config JSON File
      const modelJsonExists = fs.existsSync(piperModelJsonPath);
      if (modelJsonExists) {
        checksSummary.push({
          step: "الخطوة 3: فحص ملف إعدادات الصوت (ONNX JSON Config)",
          status: "passed",
          detail: "ملف إعدادات وتوصيف الصوت متوفر"
        });
      } else {
        checksSummary.push({
          step: "الخطوة 3: فحص ملف إعدادات الصوت (ONNX JSON Config)",
          status: "failed",
          detail: `ملف التوصيف (${piperModel}.json) ناقص`
        });

        return res.status(404).json({
          error: `ملف توصيف الصوت JSON للنموذج (${piperModel}) غير موجود`,
          failedStepTitle: "الخطوة 3: فحص ملف إعدادات الصوت JSON",
          errorReason: `ملف التوصيف ${piperModelJsonPath} ناقص`,
          suggestedSolution: "اضغط على زر '🔧 فحص وإصلاح ملفات السيرفر' لتنزل ملف JSON الناقص لهذا النموذج.",
          checksSummary,
          technicalDetails: {
            piperExecutable,
            piperExecutableExists: true,
            piperModelPath,
            modelOnnxExists: true,
            modelSizeBytes,
            modelJsonExists: false
          }
        });
      }

      // Ensure execution permissions on piper binary and helper executables
      try {
        fs.chmodSync(piperExecutable, 0o755);
        const phonemizeBin = path.join(piperBinDir, "piper_phonemize");
        if (fs.existsSync(phonemizeBin)) fs.chmodSync(phonemizeBin, 0o755);
        const espeakBin = path.join(piperBinDir, "espeak-ng");
        if (fs.existsSync(espeakBin)) fs.chmodSync(espeakBin, 0o755);
      } catch (chmodErr) {
        console.warn("[TTS] Could not set executable permissions on piper binaries:", chmodErr);
      }

      // Step 4: Run Neural Generation Process (Primary: Persistent Warm Worker Engine; Fallback: Single Spawn)
      try {
        sanitizePiperModelJson(piperModelJsonPath);
        let piperStderr = "";
        let piperExitCode: number | null = null;
        // Use system OS temporary directory (/tmp) for temporary WAV generation, deleted immediately after reading!
        const tmpDir = os.tmpdir();
        const tempFile = path.join(tmpDir, `piper_tmp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}.wav`);

        // 🚀 Primary: Execute via long-lived warm Piper engine worker
        let piperBuffer = await persistentPiperManager.generateAudio(
          piperExecutable,
          piperBinDir,
          piperModelPath,
          cleanText,
          tempFile
        );

        // 🛡️ Fallback: Single-shot spawn if persistent engine returned null
        if (!piperBuffer) {
          console.warn("⚠️ [TTS] Persistent Piper engine returned null. Executing single-shot process fallback...");
          piperBuffer = await new Promise<Buffer | null>((resolve) => {
            const piperProc = spawn(piperExecutable, ["--model", piperModelPath, "--output_file", tempFile], {
              cwd: piperBinDir,
              env: {
                ...process.env,
                LD_LIBRARY_PATH: `${piperBinDir}:${process.env.LD_LIBRARY_PATH || ""}`,
              },
              stdio: ["pipe", "pipe", "pipe"],
            });

            piperProc.stderr.on("data", (data) => {
              piperStderr += data.toString();
            });

            piperProc.stdin.write(cleanText);
            piperProc.stdin.end();

            piperProc.on("close", (code) => {
              piperExitCode = code;
              if (code === 0 && fs.existsSync(tempFile)) {
                fs.readFile(tempFile, (readErr, data) => {
                  try { fs.unlinkSync(tempFile); } catch (e) {}
                  if (!readErr && data && data.length > 100) {
                    resolve(data);
                  } else {
                    resolve(null);
                  }
                });
              } else {
                if (fs.existsSync(tempFile)) try { fs.unlinkSync(tempFile); } catch (e) {}
                resolve(null);
              }
            });

            piperProc.on("error", (spawnErr) => {
              piperStderr += ` Spawn error: ${spawnErr?.message || String(spawnErr)}`;
              if (fs.existsSync(tempFile)) try { fs.unlinkSync(tempFile); } catch (e) {}
              resolve(null);
            });
          });
        }

        if (piperBuffer) {
          // Stream directly to browser client; NO file is stored on the server's disk!
          res.setHeader("Content-Type", "audio/wav");
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          res.setHeader("X-Piper-Model-Found", "true");
          res.setHeader("X-Piper-Engine-Mode", "persistent_warm");
          return res.send(piperBuffer);
        } else {
          checksSummary.push({
            step: "الخطوة 4: تشغيل التوليد العصبي ومصفوفات ONNX Tensor",
            status: "failed",
            detail: `انتهت عملية التشغيل بكود خروج ${piperExitCode} مع أخطاء`
          });

          return res.status(500).json({
            error: `فشل معالج Piper TTS في توليد الصوت للنموذج (${piperModel})`,
            failedStepTitle: "الخطوة 4: تشغيل التوليد العصبي ومصفوفات ONNX Tensor",
            errorReason: piperStderr || "توقف العملية بدون تسجيل أخطاء غلاف النظام (Stderr Empty)",
            suggestedSolution: "تأكد من توافق جودة النص أو اضغط على 'إصلاح السيرفر' أو جرب تشغيل المحرك الأحادي.",
            checksSummary,
            technicalDetails: {
              exitCode: piperExitCode,
              stderr: piperStderr,
              modelPath: piperModelPath,
              modelSizeBytes
            }
          });
        }
      } catch (piperErr: any) {
        console.error("Piper generation error:", piperErr);
        checksSummary.push({
          step: "الخطوة 4: تشغيل التوليد العصبي ومصفوفات ONNX Tensor",
          status: "failed",
          detail: piperErr?.message || String(piperErr)
        });

        return res.status(500).json({
          error: `فشل تنفيذ معالج Piper للنموذج الصوتي (${piperModel})`,
          failedStepTitle: "الخطوة 4: استدعاء التوليد العصبي",
          errorReason: piperErr?.message || String(piperErr),
          suggestedSolution: "اضغط على زر '🔧 فحص وإصلاح ملفات السيرفر' لتحديث مكتبات الرابط الديناميكي C++.",
          checksSummary,
          technicalDetails: {
            piperErr: piperErr?.message || String(piperErr)
          }
        });
      }
    } catch (err) {
      console.error("TTS proxy failed:", err);
      return res.status(500).setHeader("Content-Type", "application/json").json({ error: "TTS failed" });
    }
  });

  // API Route - Generate Folder & Cards using Gemini API with Real-time Progress Streaming (NDJSON)
  app.post("/api/ai/generate", async (req, res) => {
    const {
      prompt,
      excludeList,
      customApiKey,
      descriptionMode,
      imagesMode,
      germanArticlesMode,
      germanPluralMode,
      aiProvider,
      selectedModel: reqSelectedModel,
      model: reqModel,
      customFolderName,
      customFolderDesc,
      folderDescMode,
      folderDescCondition,
      cardsCount,
      transcriptText
    } = req.body;

    const isAuto = cardsCount === "auto";
    const requestedCardsCount = typeof cardsCount === "number" ? Math.min(Math.max(cardsCount, 1), 50) : 10;

    if (!prompt) {
      return res.status(400).json({ error: "Prompt is required" });
    }

    const userModel = ((reqSelectedModel || reqModel || "") as string).trim();
    const provider = (aiProvider === "groq" || userModel.includes("groq") || userModel === "llama-3.3-70b-versatile") ? "groq" : "gemini";
    const chosenGeminiModel = (userModel && !userModel.includes("groq") && !userModel.includes("grok"))
      ? userModel
      : "gemini-3.6-flash";
    let apiKey = "";

    const headerAuth = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.slice(7).trim()
      : "";
    const headerKey = (req.headers["x-gemini-key"] as string) || (req.headers["x-api-key"] as string) || "";

    if (provider === "groq") {
      apiKey = customApiKey || req.body.groqApiKey || process.env.GROQ_API_KEY || "";
      if (!apiKey) {
        // We set streaming headers first so we can report streaming status/errors properly
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        res.write(JSON.stringify({ type: "error", error: "الرجاء توفير مفتاح Groq API Key الخاص بك أولاً في الإعدادات أو الإعدادات الذكية." }) + "\n");
        return res.end();
      }
    } else {
      apiKey =
        (customApiKey && customApiKey.trim()) ||
        (req.body.geminiApiKey && req.body.geminiApiKey.trim()) ||
        (req.body.userApiKey && req.body.userApiKey.trim()) ||
        headerKey.trim() ||
        headerAuth ||
        process.env.GEMINI_API_KEY ||
        "";
      if (!apiKey) {
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        res.write(JSON.stringify({ type: "error", error: "مفتاح Gemini API Key غير مكوّن على الخادم حالياً. يرجى إدخال المفتاح في الإعدادات." }) + "\n");
        return res.end();
      }
    }

    // Set streaming headers
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("Transfer-Encoding", "chunked");

    // Pre-emptive Rate Limiting Check (Sliding Window)
    const slidingStats = getSlidingWindowStatus();
    if (slidingStats.isBlocked) {
      res.write(JSON.stringify({ 
        type: "error", 
        error: `توقف مؤقت للخدمة: لقد بلغت الحد اليومي الأقصى للاستهلاك (${slidingStats.tokenLimit.toLocaleString()} توكن). يرجى الانتظار ${slidingStats.resetInFormatted} حتى يتم تصفير العداد، أو ترقية باقتك الآن.`
      }) + "\n");
      return res.end();
    }

    const sendProgress = (type: "status" | "complete" | "error", data: any) => {
      res.write(JSON.stringify({ type, ...data }) + "\n");
    };

    try {
      let rawModelResponseText = "";
      let systemInstruction = `أنت مساعد ذكي متخصص في توليد البطاقات التعليمية (Flashcards) والمجلدات لمساعدة الطلاب على الدراسة والمذاكرة بذكاء (StudySmarter).
تلقيت طلباً من المستخدم باللغة العربية لإنشاء بطاقات تعليمية لـ:
1. المجلد (folder): إذا طلب المستخدم موضوعاً جديداً أو مجلداً، قم بتوليده بمعلومات واضحة ومميزة باللغة العربية:
   - الاسم (name): اسم المجلد التعليمي باللغة العربية (مثلاً: "مفردات الألمانية: الطعام" أو "أساسيات الكيمياء العضوية").
   - الوصف (description): وصف للمجلد باللغة العربية يوضح ما يحتويه.
   - اللون (color): اختر لوناً جميلاً ومتناسقاً بصيغة الـ Hex (مثلاً: #0056f6, #10b981, #f59e0b, #ec4899, #8b5cf6, #3b82f6, #ef4444).
   - لغة الوجه الأمامي (frontLang): رمز لغة الكلمات الأمامية في البطاقات، مثل:
     - 'de' للألمانية
     - 'en' للإنجليزية
     - 'fr' للفرنسية
     - 'es' للإسبانية
     - 'ar' للعربية
   - لغة الوجه الخلفي (backLang): لغة الترجمة بالخلف، وهي دائمًا 'ar' (العربية) إلا إذا تم طلب لغة أخرى.
   - استعلام البحث عن صورة للمجلد (imageSearchQuery): كلمة أو عبارة قصيرة وبسيطة باللغة الإنجليزية تمثل موضوع المجلد ككل بصرياً للبحث عن غلاف مناسب له (مثلاً: 'travel', 'languages', 'germany', 'organic chemistry', 'robot').

2. البطاقات (cards): ${isAuto ? "قم بإنشاء مصفوفة غنية ومفيدة من البطاقات التعليمية بالعدد المناسب والملائم لتغطية المفهوم أو الموضوع المذكور بشكل ممتاز وشامل ودون تكرار (تلقائي):" : `قم بإنشاء قائمة غنية ومفيدة من البطاقات التعليمية تحتوي على ${requestedCardsCount} بطاقة بالضبط دون زيادة أو نقصان:`}
   - النص الأمامي (frontText): الكلمة أو العبارة أو الجملة باللغة الهدف. إذا كانت الكلمة اسماً مفرداً فاكتبها مجردة تماماً بدون أداة التعريف (مثل "Tisch" أو "Auto"). أما إذا كانت البطاقة عبارة عن جملة كاملة (مثل "Das Auto ist groß" أو "Die Kinder spielen"): فيجب إبقاء الجملة كاملة بأداتها الطبيعية داخل frontText!
   - النص الخلفي (backText): الترجمة أو الإجابة أو الشرح التفصيلي باللغة العربية (الوجه الخلفي).
   - وضع الأداة (isArticleMode): ضع قيمته true فقط وحصراً إذا كانت الكلمة الأمامية اسماً مفرداً في اللغة الألمانية (Single Noun) ويملك أداة تعريف (der/die/das/die-plural). أما إذا كانت البطاقة جملة كاملة أو عبارة أو تعبيراً، فضع إلزامياً isArticleMode = false.
   - الأداة الصحيحة (correctArticle): إذا كان isArticleMode يساوي true (للأسماء المفردة فقط)، حدد الأداة المناسبة بدقة بالغة: "der" للمذكر، "die" للمؤنث، "das" للمحايد، و "die-plural" للجمع. أما إذا كانت البطاقة جملة أو تعبيراً، فاجعل correctArticle دائماً نصاً فارغاً ""! أداة التعريف تُكتب فقط هنا للكلمات المفردة وممنوع تضمينها في frontText للكلمات المفردة!
   - صيغة الجمع (pluralText): الكلمة بصيغة الجمع مجردة بدون أداة أيضاً للأسماء المفردة (مثال: "Tische" وليس "die Tische").
   - الوصف البسيط (translationHint): وصف بسيط وقصير ومفيد للبطاقة (اختياري).
   - الصعوبة (difficulty): مستوى الصعوبة المناسب: 'easy' أو 'medium' أو 'hard'.
   - استعلام البحث عن صورة (imageSearchQuery): كلمة أو عبارة قصيرة جداً وبسيطة باللغة الإنجليزية تمثل الكلمة/المفهوم بصرياً للبحث عنها في محرك الصور (مثل: 'apple', 'germany', 'running', 'molecule', 'clock').

تأكد من أن الكلمات دقيقة جداً لغوياً وصحيحة إملائياً، ومفيدة جداً للمتعلم.`;

       let customRules = "\n\n⚠️ قواعد التخصيص الإضافية التي حددها المستخدم ويجب الالتزام بها:";
      customRules += "\n- 🚨 بروتوكول وقواعد إلزامية لتصنيف أدوات التعريف وصيغ الجمع الألمانية (der / die / das / die-plural):";
      customRules += "\n  * ميزة أدوات التعريف (isArticleMode و correctArticle) تُفعّل فقط على الكلمات والمفردات والأسماء (Nouns).";
      customRules += "\n  * حقل frontText للأسماء يُكتب مجرداً تماماً بدون أداة التعريف (اكتب \"Tisch\" وليس \"der Tisch\"، واكتب \"Katze\" وليس \"die Katze\"، واكتب \"Kinder\" وليس \"die Kinder\").";
      customRules += "\n  * بروتوكول تحديد الأداة في correctArticle مع وضع isArticleMode = true:";
      customRules += "\n    1. [المذكر - Maskulin]: ضع \"correctArticle\": \"der\" (أمثلة: Tisch, Januar, Hund).";
      customRules += "\n    2. [المؤنث - Feminin]: ضع \"correctArticle\": \"die\" (أمثلة: Katze, Frau, Sonne, Lampe).";
      customRules += "\n    3. [المحايد - Neutral]: ضع \"correctArticle\": \"das\" (أمثلة: Handy, Buch, Auto, Kind).";
      customRules += "\n    4. [الجمع - Plural Noun]: ضع \"correctArticle\": \"die-plural\" فقط وحصراً إذا كانت الكلمة في frontText بحد ذاتها اسم جمع (مثل Kinder, Eltern, Leute, Ferien, Geschwister).";
      customRules += "\n  * ⚠️ قاعدة حاسمة جداً لعلاقة المفرد بالجمع:";
      customRules += "\n    إذا كانت الكلمة اسماً مفرداً (مثل Januar أو Tisch أو Katze)، فإن أداتها في correctArticle تبقى حتماً أداتها المفردة (\"der\" أو \"die\" أو \"das\") ولا تتغير أبداً إلى \"die-plural\"، حتى مع وجود صيغة جمع في pluralText (مثل Januare أو Tische أو Katzen)!";
      customRules += "\n  * في حال كانت البطاقة عبارة عن جملة كاملة أو سؤال أو تعبير (مثل: \"Das Auto ist groß\" أو \"Die Kinder spielen\"): ممنوع عزل الأداة! تبقى الجملة كاملة بأداتها داخل frontText، ويجب وضع isArticleMode = false و correctArticle = \"\" فارغاً تماماً.";
      customRules += "\n  * صيغة الجمع في (pluralText) توضع مجردة تماماً بدون أداة التعريف (اكتب \"Tische\" وليس \"die Tische\").";
      if (!isAuto) {
        customRules += `\n- يجب عليك توليد بالضبط ${requestedCardsCount} بطاقة تعليمية في مصفوفة cards. تذكر: العدد المطلوب هو ${requestedCardsCount} بطاقة بالضبط، ولا تقم بإنشاء أكثر أو أقل من هذا العدد حتى لو طلب المستخدم في نصه عدداً آخر. أهمل تماماً أي أرقام يذكرها المستخدم في البرومبت واعتمد فقط هذا الرقم المحدد وهو ${requestedCardsCount}.`;
      }
      if (descriptionMode === "on") {
        customRules += "\n- يجب عليك دائماً وبشكل إلزامي كتابة وصف بسيط وقصير ومفيد (translationHint) لكل بطاقة من البطاقات.";
      } else if (descriptionMode === "off") {
        customRules += "\n- ممنوع تماماً كتابة أي وصف بسيط للبطاقات. يجب أن تكون قيمة (translationHint) دائماً نصاً فارغاً \"\" لكل البطاقات.";
      } else {
        customRules += "\n- أضف وصفاً بسيطاً وقصيراً (translationHint) عند الحاجة أو إذا كان مفيداً للبطاقة.";
      }

      if (germanArticlesMode !== "off") {
        customRules += "\n- 🚨 قاعدة أدوات التعريف الألمانية التلقائية (isArticleMode و correctArticle): إذا كانت البطاقة باللغة الألمانية وكانت اسماً، طبّق بروتوكول الأدوات بدقة تلقائياً: \"der\" للمذكر، \"die\" للمؤنث، \"das\" للمحايد، و \"die-plural\" للأسماء التي تكون في frontText بحد ذاتها جمعاً. وللجمل أو اللغات غير الألمانية ضع isArticleMode = false و correctArticle = ''.";
      } else {
        customRules += "\n- ممنوع تماماً استخدام وضع أدوات التعريف الألمانية. يجب وضع (isArticleMode = false) and (correctArticle = \"\") لجميع البطاقات دون استثناء.";
      }

      if (germanPluralMode !== "off") {
        customRules += "\n- 🚨 قاعدة صيغة الجمع الألمانية التلقائية (pluralText و isPluralMode): إذا كانت البطاقة اسماً ألمانياً مفرداً (Single German Noun) فوفّر تلقائياً صيغة الجمع الصحيحة في حقل pluralText مجردة بدون أداة (مثل: 'Handys' أو 'Tische' أو 'Bücher') مع وضع isPluralMode = true! أما الجمل الكاملة أو الكلمات غير الألمانية فاجعل لها pluralText = \"\" و isPluralMode = false.";
      } else {
        customRules += "\n- ممنوع تماماً استخدام صيغة الجمع الألمانية. يجب وضع (isPluralMode = false) و (pluralText = \"\") لجميع البطاقات دون استثناء.";
      }

      if (imagesMode === "off") {
        customRules += "\n- ممنوع تماماً وضع استعلامات بحث صور أو الحث على البحث عن صور للمجلد والبطاقات. اجعل حقل (imageSearchQuery) فارغاً دائماً \"\".";
      } else if (imagesMode === "on") {
        customRules += "\n- يجب توفير استعلامات بحث صور (imageSearchQuery) دقيقة وذكية باللغة الإنجليزية لكل من المجلد والبطاقات.";
      }

      // Folder Name & Description Customizations
      if (customFolderName && customFolderName.trim()) {
        customRules += `\n- يجب عليك كتابة الاسم للمجلد (folder.name) ليكون بالضبط: "${customFolderName.trim()}".`;
      }

      if (folderDescMode === "off") {
        customRules += `\n- يجب أن يكون وصف المجلد (folder.description) دائماً نصاً فارغاً "".`;
      } else if (folderDescMode === "on") {
        if (customFolderDesc && customFolderDesc.trim()) {
          customRules += `\n- يجب عليك كتابة وصف المجلد (folder.description) ليكون بالضبط: "${customFolderDesc.trim()}".`;
        } else if (folderDescCondition && folderDescCondition.trim()) {
          customRules += `\n- يجب كتابة وصف للمجلد (folder.description) يلتزم بدقة بالشروط التالية: "${folderDescCondition.trim()}".`;
        } else {
          customRules += `\n- يجب كتابة وصف تفصيلي ومفيد للمجلد (folder.description).`;
        }
      } else {
        if (customFolderDesc && customFolderDesc.trim()) {
          customRules += `\n- يفضل أن يكون وصف المجلد (folder.description) هو: "${customFolderDesc.trim()}".`;
        } else if (folderDescCondition && folderDescCondition.trim()) {
          customRules += `\n- يفضل أن يلتزم وصف المجلد (folder.description) بالشروط التالية: "${folderDescCondition.trim()}".`;
        }
      }

      systemInstruction += customRules;

      if (transcriptText && transcriptText.trim()) {
        systemInstruction += `\n\n⚠️ هام جداً - المصدر تفريغ يوتيوب (spT):
لقد قام الطالب بتوفير نص تفريغ مصاحب مأخوذ من يوتيوب. يجب عليك استخراج الكلمات الأساسية، والمفاهيم الهامة، والأسئلة والأجوبة الدراسية مباشرة من هذا النص أدناه فقط لترتيبها وصياغتها كفلاش كارد تلخص هذا الفيديو وتساعد الطالب على فهمه ودراسته:
"""
${transcriptText.trim()}
"""`;
      }

      if (excludeList && Array.isArray(excludeList) && excludeList.length > 0) {
        systemInstruction += `\n\n⚠️ تنبيه هام للغاية لمنع تكرار البطاقات:
لقد قام المستخدم بالفعل بتوليد الوجبة السابقة وحصل على البطاقات التالية: [${excludeList.join(", ")}].
يجب عليك الآن توليد وجبة ثانية (دفعة جديدة) مختلفة تماماً وبطاقات جديدة كلياً لا تحتوي على أي كلمة من الكلمات أو المفاهيم المذكورة في القائمة السابقة على الإطلاق! وفر بطاقات أخرى مكملة أو مفردات وعبارات جديدة تماماً تناسب نفس طلب المستخدم ومستواه الدراسي.`;
      }

      let generatedData: any = null;
      let usageStats: any = null;

      if (provider === "groq") {
        sendProgress("status", { message: "جاري توليد البطاقات..." });

        const systemMessage = `${systemInstruction}\n\nYou must return ONLY a valid, single JSON object containing 'folder' (which represents the deck, with fields name, description, color, frontLang, backLang, imageSearchQuery) and 'cards' (the array of flashcards). No conversational text, no markdown block wrappers. Return raw, well-formatted JSON.`;

        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: systemMessage },
              { role: "user", content: prompt }
            ],
            temperature: 0.2
          })
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData?.error?.message || `Groq API returned status ${response.status}`);
        }

        const chatResult = await response.json();
        const responseText = chatResult?.choices?.[0]?.message?.content || "";
        rawModelResponseText = responseText;
        if (!responseText.trim()) {
          throw new Error("تلقينا رداً فارغاً من خوادم Groq.");
        }

        generatedData = safeExtractAndParseJSON(responseText, { folder: {}, cards: [] });
        const usage = chatResult?.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
        
        const groqRateLimits = {
          limitRequests: response.headers.get("x-ratelimit-limit-requests") || response.headers.get("ratelimit-limit-requests") || "",
          limitTokens: response.headers.get("x-ratelimit-limit-tokens") || response.headers.get("ratelimit-limit-tokens") || "",
          remainingRequests: response.headers.get("x-ratelimit-remaining-requests") || response.headers.get("ratelimit-remaining-requests") || "",
          remainingTokens: response.headers.get("x-ratelimit-remaining-tokens") || response.headers.get("ratelimit-remaining-tokens") || "",
          resetRequests: response.headers.get("x-ratelimit-reset-requests") || response.headers.get("ratelimit-reset-requests") || "",
          resetTokens: response.headers.get("x-ratelimit-reset-tokens") || response.headers.get("ratelimit-reset-tokens") || "",
        };

        usageStats = {
          model: "llama-3.3-70b-versatile",
          provider: "groq",
          promptTokens: usage.prompt_tokens,
          completionTokens: usage.completion_tokens,
          totalTokens: usage.total_tokens,
          rateLimits: groqRateLimits,
          rawHeaders: extractRateLimitHeaders(response.headers)
        };

        globalRateLimitsCache.groq = {
          rateLimits: groqRateLimits,
          rawHeaders: extractRateLimitHeaders(response.headers)
        };
        globalRateLimitsCache.lastUpdated = new Date().toISOString();

        sendProgress("status", { message: "جاري تجهيز الصور..." });
      } else {
        sendProgress("status", { message: "جاري توليد البطاقات..." });

        const ai = new GoogleGenAI({
          apiKey: apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            }
          }
        });

        let capturedGeminiHeaders: Headers | null = null;
        const originalFetch = globalThis.fetch;
        globalThis.fetch = async (input, init) => {
          const res = await originalFetch(input, init);
          const urlStr = typeof input === "string" ? input : (input instanceof URL ? input.href : (input as any).url || "");
          if (urlStr.includes("generativelanguage.googleapis.com")) {
            capturedGeminiHeaders = res.headers;
          }
          return res;
        };

        let response: any;
        try {
          response = await ai.models.generateContent({
            model: chosenGeminiModel,
            contents: prompt,
            config: {
              systemInstruction: systemInstruction,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  folder: {
                    type: Type.OBJECT,
                    description: "The generated folder/deck if creating a new one. Can be null if generating cards for existing folder.",
                    properties: {
                      name: { type: Type.STRING, description: "Name of the study folder in Arabic" },
                      description: { type: Type.STRING, description: "Short description of what this folder is about in Arabic" },
                      color: { type: Type.STRING, description: "Elegant hex color for styling" },
                      frontLang: { type: Type.STRING, description: "Language code for the front side (e.g. 'de', 'en', 'fr', 'es')" },
                      backLang: { type: Type.STRING, description: "Language code for the back side (usually 'ar')" },
                      imageSearchQuery: { type: Type.STRING, description: "A simple English word or short phrase representing the main subject of the whole folder/deck for finding an elegant cover image (e.g., 'germany', 'vocabulary', 'paris', 'chemistry', 'robot')" }
                    },
                    required: ["name", "color", "frontLang", "backLang", "imageSearchQuery"]
                  },
                  cards: {
                    type: Type.ARRAY,
                    description: "Array of generated high-quality flashcards",
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        frontText: { type: Type.STRING, description: "Front side term, question or phrase in target language" },
                        backText: { type: Type.STRING, description: "Back side translation, answer or explanation in Arabic" },
                        isArticleMode: { type: Type.BOOLEAN, description: "True if front text is a German noun that requires an article" },
                        correctArticle: { type: Type.STRING, description: "The correct article 'der', 'die', 'das', or 'die-plural' if German article mode, otherwise empty" },
                        isPluralMode: { type: Type.BOOLEAN, description: "True if front text is a German noun and has a plural form" },
                        pluralText: { type: Type.STRING, description: "The correct plural form of the German noun, e.g., 'Tische' or empty if not applicable" },
                        translationHint: { type: Type.STRING, description: "Simple short description for the card (optional)" },
                        difficulty: { type: Type.STRING, description: "Difficulty level: 'easy', 'medium', or 'hard'" },
                        imageSearchQuery: { type: Type.STRING, description: "A simple, descriptive single English noun or phrase to search for an image representing the concept (e.g. 'bicycle', 'apple', 'sun', 'running', 'sadness')." }
                      },
                      required: ["frontText", "backText", "difficulty", "imageSearchQuery"]
                    }
                  }
                },
                required: ["cards"]
              }
            }
          });
        } finally {
          globalThis.fetch = originalFetch;
        }

        const finishReason = response?.candidates?.[0]?.finishReason || response?.promptFeedback?.blockReason || "";
        const responseText = response.text;
        rawModelResponseText = responseText || "";
        if (!responseText || !responseText.trim()) {
          if (finishReason === "SAFETY" || finishReason === "PROHIBITED_CONTENT" || finishReason === "BLOCKLIST") {
            throw new Error(`تم حظر استجابة الموديل (${chosenGeminiModel}) بواسطة مرشح الأمان (${finishReason}).`);
          }
          if (finishReason === "MAX_TOKENS") {
            throw new Error(`توقف الموديل (${chosenGeminiModel}) بسبب تجاوز الحد الأقصى لطول الرد (MAX_TOKENS). جرّب تقليل عدد البطاقات.`);
          }
          throw new Error(`أرجع الموديل (${chosenGeminiModel}) استجابة فارغة${finishReason ? ` (سبب التوقف: ${finishReason})` : ""}.`);
        }

        generatedData = safeExtractAndParseJSON(responseText, { folder: {}, cards: [] });
        if (!generatedData || !Array.isArray(generatedData.cards) || generatedData.cards.length === 0) {
          if (finishReason === "MAX_TOKENS") {
            throw new Error(`انقطع رد الموديل (${chosenGeminiModel}) قبل اكتمال البطاقات بسبب طول الرد (MAX_TOKENS). جرّب تقليل عدد البطاقات.`);
          }
          throw new Error(`أرجع الموديل (${chosenGeminiModel}) رداً بدون بطاقات صالحة${finishReason && finishReason !== "STOP" ? ` (السبب: ${finishReason})` : ""}.`);
        }
        generatedData.cards = generatedData.cards.map(sanitizeCardArticleAndPlural);
        const usageMetadata = response.usageMetadata || { promptTokenCount: 0, candidatesTokenCount: 0, totalTokenCount: 0 };
        
        let geminiRateLimits: any = null;
        let geminiRawHeaders: any = null;
        if (capturedGeminiHeaders) {
          geminiRateLimits = {
            limitRequests: capturedGeminiHeaders.get("x-ratelimit-limit-requests") || capturedGeminiHeaders.get("ratelimit-limit-requests") || "",
            limitTokens: capturedGeminiHeaders.get("x-ratelimit-limit-tokens") || capturedGeminiHeaders.get("ratelimit-limit-tokens") || "",
            remainingRequests: capturedGeminiHeaders.get("x-ratelimit-remaining-requests") || capturedGeminiHeaders.get("ratelimit-remaining-requests") || "",
            remainingTokens: capturedGeminiHeaders.get("x-ratelimit-remaining-tokens") || capturedGeminiHeaders.get("ratelimit-remaining-tokens") || "",
            resetRequests: capturedGeminiHeaders.get("x-ratelimit-reset-requests") || capturedGeminiHeaders.get("ratelimit-reset-requests") || "",
            resetTokens: capturedGeminiHeaders.get("x-ratelimit-reset-tokens") || capturedGeminiHeaders.get("ratelimit-reset-tokens") || "",
          };
          geminiRawHeaders = extractRateLimitHeaders(capturedGeminiHeaders);
        }

        usageStats = {
          model: chosenGeminiModel,
          provider: "gemini",
          promptTokens: usageMetadata.promptTokenCount,
          completionTokens: usageMetadata.candidatesTokenCount,
          totalTokens: usageMetadata.totalTokenCount,
          rateLimits: geminiRateLimits,
          rawHeaders: geminiRawHeaders
        };

        globalRateLimitsCache.gemini = {
          rateLimits: geminiRateLimits,
          rawHeaders: geminiRawHeaders
        };
        globalRateLimitsCache.lastUpdated = new Date().toISOString();

        sendProgress("status", { message: "جاري تجهيز الصور..." });
      }

      if (!generatedData || !Array.isArray(generatedData.cards) || generatedData.cards.length === 0) {
        const modelLabel = provider === "groq" ? "Groq Llama 3.3" : chosenGeminiModel;
        throw new Error(`لم يُرجع الموديل (${modelLabel}) أي بطاقات صالحة في JSON.`);
      }

      // Automatically search for a relevant cover image for the folder if it exists
      if (imagesMode !== "off" && generatedData && generatedData.folder) {
        const folderQuery = generatedData.folder.imageSearchQuery || generatedData.folder.name;
        if (folderQuery && folderQuery.trim().length > 0) {
          try {
            sendProgress("status", { message: "جاري تجهيز غلاف المجلد..." });
            const { imageUrl } = await fetchSingleImageWithFallbacks(folderQuery, 1);
            if (imageUrl) {
              generatedData.folder.coverImage = imageUrl;
              generatedData.folder.coverImagePosition = "50% 50%";
              console.log(`[AI Auto-Image] Folder Cover image found for "${folderQuery}": ${generatedData.folder.coverImage}`);
            } else {
              console.log(`[AI Auto-Image] Folder Cover: No images found for "${folderQuery}"`);
            }
          } catch (err) {
            console.error(`[AI Auto-Image] Folder Cover: Error searching image for "${folderQuery}":`, err);
          }
        }
      }

      // Automatically search for a relevant image for each card using smart batching & retry rounds
      if (imagesMode !== "off" && generatedData && Array.isArray(generatedData.cards)) {
        const cardItems = generatedData.cards.map((card: any, index: number) => ({
          index,
          card,
          query: card.imageSearchQuery || card.frontText,
          imageUrl: "",
          candidateUrls: [] as string[]
        }));

        await fetchBatchCardImages(cardItems, sendProgress, 3);

        generatedData.cards = cardItems.map((item) => ({
          ...item.card,
          frontImage: item.imageUrl || undefined,
          frontImagePosition: item.imageUrl ? "50% 50%" : undefined,
          autoImageCandidates: item.candidateUrls && item.candidateUrls.length > 0 ? item.candidateUrls : undefined
        }));
      }

      sendProgress("status", { message: "جاري حفظ البطاقات..." });
      if (usageStats) {
        addUsageLog(usageStats.promptTokens, usageStats.completionTokens, usageStats.totalTokens, usageStats.provider);
      }
      sendProgress("complete", { data: generatedData, usage: usageStats, rawModelResponse: rawModelResponseText });
      res.end();
    } catch (err) {
      console.error("Gemini AI Generation failed:", err);
      const errInfo = formatStrictModelError(err, provider === "groq" ? "Groq Llama 3.3" : chosenGeminiModel);
      sendProgress("error", { error: errInfo.message });
      res.end();
    }
  });

  // API Route - Batch Refine Cards using Gemini API (with NDJSON Progress Streaming)
  app.post("/api/ai/refine", async (req, res) => {
    const { 
      cards, 
      customApiKey, 
      modifyDescription, 
      descriptionIssue, 
      descriptionInstruction, 
      modifyImages, 
      imageInstruction,
      modifyFrontText,
      frontTextInstruction,
      modifyBackText,
      backTextInstruction,
      germanArticlesMode,
      germanPluralMode,
      germanPluralInstruction,
      aiProvider,
      selectedModel: reqSelectedModel,
      model: reqModel
    } = req.body;

    if (!cards || !Array.isArray(cards) || cards.length === 0) {
      return res.status(400).json({ error: "Cards array is required and cannot be empty" });
    }

    const userModel = ((reqSelectedModel || reqModel || "") as string).trim();
    const provider = (aiProvider === "groq" || userModel.includes("groq") || userModel === "llama-3.3-70b-versatile") ? "groq" : "gemini";
    const chosenGeminiModel = (userModel && !userModel.includes("groq") && !userModel.includes("grok"))
      ? userModel
      : "gemini-3.6-flash";
    let apiKey = "";

    const headerAuthRefine = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.slice(7).trim()
      : "";
    const headerKeyRefine = (req.headers["x-gemini-key"] as string) || (req.headers["x-api-key"] as string) || "";

    if (provider === "groq") {
      apiKey = customApiKey || req.body.groqApiKey || process.env.GROQ_API_KEY || "";
      if (!apiKey) {
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        res.write(JSON.stringify({ type: "error", error: "الرجاء توفير مفتاح Groq API Key الخاص بك أولاً في الإعدادات أو الإعدادات الذكية." }) + "\n");
        return res.end();
      }
    } else {
      apiKey =
        (customApiKey && customApiKey.trim()) ||
        (req.body.geminiApiKey && req.body.geminiApiKey.trim()) ||
        (req.body.userApiKey && req.body.userApiKey.trim()) ||
        headerKeyRefine.trim() ||
        headerAuthRefine ||
        process.env.GEMINI_API_KEY ||
        "";
      if (!apiKey) {
        res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
        res.write(JSON.stringify({ type: "error", error: "مفتاح Gemini API Key غير مكوّن على الخادم حالياً. يرجى إدخال المفتاح في الإعدادات." }) + "\n");
        return res.end();
      }
    }

    // Set streaming headers
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("Transfer-Encoding", "chunked");

    // Pre-emptive Rate Limiting Check (Sliding Window)
    const slidingStats = getSlidingWindowStatus();
    if (slidingStats.isBlocked) {
      res.write(JSON.stringify({ 
        type: "error", 
        error: `توقف مؤقت للخدمة: لقد بلغت الحد اليومي الأقصى للاستهلاك (${slidingStats.tokenLimit.toLocaleString()} توكن). يرجى الانتظار ${slidingStats.resetInFormatted} حتى يتم تصفير العداد، أو ترقية باقتك الآن.`
      }) + "\n");
      return res.end();
    }

    const sendProgress = (type: "status" | "complete" | "error", data: any) => {
      res.write(JSON.stringify({ type, ...data }) + "\n");
    };

    try {
      let rawModelResponseText = "";
      let systemInstruction = `أنت خبير تعليمي ومحرر ومترجم لغات محترف ومصمم بطاقات تفاعلية.
لقد قمنا بتوليد مجموعة من البطاقات التعليمية (flashcards)، والآن يريد المستخدم تعديلها/تحسينها جماعياً بناءً على رغبته وتوجيهات محددة.

المدخلات هي قائمة من البطاقات الحالية بصيغة JSON. يجب عليك قراءة كل بطاقة، وفهم التعديلات المطلوبة بدقة، وتطبيقها على جميع البطاقات، ثم إرجاع قائمة البطاقات المعدلة بنفس هيكل الـ JSON الأصلي تماماً.

⚠️ شروط هامة جداً:
- حافظ على جوهر ومعنى المصطلحات الأساسية للبطاقات إلا إذا طلب المستخدم تغيير النصوص الأساسية صراحةً.
- التزم بتعديل الحقول المطلوبة فقط التي تقع ضمن طلب التعديل النشط.
- أرجع فقط مصفوفة البطاقات المعدلة بداخل حقل "cards" في الـ JSON.`;

      let refinePrompt = `البطاقات الحالية المراد تعديلها:\n${JSON.stringify(cards, null, 2)}\n\n`;
      refinePrompt += `الرجاء تطبيق التعديلات التالية على جميع البطاقات بدون استثناء:\n`;

      if (germanArticlesMode !== "off" && germanArticlesMode !== "keep") {
        refinePrompt += `- 🚨 قاعدة أدوات التعريف الألمانية: للأسماء المفردة (Single Nouns مثل: Handy, Tisch) يجب وضع الأداة فقط في correctArticle وحذفها تماماً من frontText (اكتب "Handy" وليس "Das Handy"). أما الجمل الكاملة فتبقى بأداتها كاملة في frontText مع correctArticle = "" و isArticleMode = false.\n`;
      } else if (germanArticlesMode === "off") {
        refinePrompt += `- ممنوع تماماً استخدام وضع أدوات التعريف الألمانية. يجب وضع (isArticleMode = false) و (correctArticle = "") لجميع البطاقات دون استثناء.\n`;
      }

      if (germanPluralMode !== "off" && germanPluralMode !== "keep") {
        refinePrompt += `- 🚨 قاعدة صيغة الجمع الألمانية: لكل اسم ألماني مفرد (Single Noun) يجب توفير صيغة الجمع في pluralText مجردة بدون أداة (مثل: "Handys", "Tische") مع وضع isPluralMode = true، ولا تتركها فارغة لأي اسم مفرد! أما الجمل فتبقى فارغة "" و isPluralMode = false.\n`;
      } else if (germanPluralMode === "off") {
        refinePrompt += `- ممنوع تماماً استخدام صيغة الجمع الألمانية. يجب وضع (isPluralMode = false) و (pluralText = "") لجميع البطاقات دون استثناء.\n`;
      }
      if (germanPluralMode !== "keep" && germanPluralInstruction && germanPluralInstruction.trim()) {
        refinePrompt += `  * شروط وتوجيهات صيغة الجمع الإضافية: "${germanPluralInstruction.trim()}"\n`;
      }

      if (modifyDescription) {
        refinePrompt += `- تعديل الوصف البسيط للبطاقة (translationHint):\n`;
        if (descriptionIssue) {
          refinePrompt += `  * المشكلة في الوصف السابق: "${descriptionIssue}"\n`;
        }
        refinePrompt += `  * التوجيهات لتوليد الوصف البسيط الجديد: "${descriptionInstruction}"\n`;
      }

      if (modifyImages) {
        refinePrompt += `- تعديل حقل البحث عن الصور (imageSearchQuery):\n`;
        refinePrompt += `  * التوجيهات الجديدة لاختيار ونمط الصور: "${imageInstruction}"\n`;
        refinePrompt += `  * يجب توليد كلمات مفتاحية (imageSearchQuery) جديدة باللغة الإنجليزية لكل بطاقة تلخص المفهوم بطريقة تناسب هذا النمط الجديد.\n`;
      }

      if (modifyFrontText) {
        refinePrompt += `- تعديل النص الأمامي (frontText):\n`;
        refinePrompt += `  * توجيهات تعديل النص الأمامي: "${frontTextInstruction}"\n`;
      }

      if (modifyBackText) {
        refinePrompt += `- تعديل النص الخلفي والترجمة (backText):\n`;
        refinePrompt += `  * توجيهات تعديل النص الخلفي والترجمة: "${backTextInstruction}"\n`;
      }

      let generatedData: any = null;
      let usageStats: any = null;

      if (provider === "groq") {
        sendProgress("status", { message: "جاري تعديل البطاقات..." });

        const systemMessage = `${systemInstruction}\n\nYou must return ONLY a valid, single JSON object containing a "cards" array of refined flashcard objects. No conversational text, no markdown block wrappers. Return raw, well-formatted JSON.`;

        const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`
          },
          body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: systemMessage },
              { role: "user", content: refinePrompt }
            ],
            temperature: 0.2
          })
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(errData?.error?.message || `Groq API returned status ${response.status}`);
        }

        const chatResult = await response.json();
        const responseText = chatResult?.choices?.[0]?.message?.content || "";
        rawModelResponseText = responseText;
        if (!responseText.trim()) {
          throw new Error("تلقينا رداً فارغاً من خوادم Groq.");
        }

        generatedData = safeExtractAndParseJSON(responseText, { cards: [] });
        const usage = chatResult?.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
        
        const groqRateLimits = {
          limitRequests: response.headers.get("x-ratelimit-limit-requests") || response.headers.get("ratelimit-limit-requests") || "",
          limitTokens: response.headers.get("x-ratelimit-limit-tokens") || response.headers.get("ratelimit-limit-tokens") || "",
          remainingRequests: response.headers.get("x-ratelimit-remaining-requests") || response.headers.get("ratelimit-remaining-requests") || "",
          remainingTokens: response.headers.get("x-ratelimit-remaining-tokens") || response.headers.get("ratelimit-remaining-tokens") || "",
          resetRequests: response.headers.get("x-ratelimit-reset-requests") || response.headers.get("ratelimit-reset-requests") || "",
          resetTokens: response.headers.get("x-ratelimit-reset-tokens") || response.headers.get("ratelimit-reset-tokens") || "",
        };

        usageStats = {
          model: "llama-3.3-70b-versatile",
          provider: "groq",
          promptTokens: usage.prompt_tokens,
          completionTokens: usage.completion_tokens,
          totalTokens: usage.total_tokens,
          rateLimits: groqRateLimits,
          rawHeaders: extractRateLimitHeaders(response.headers)
        };

        globalRateLimitsCache.groq = {
          rateLimits: groqRateLimits,
          rawHeaders: extractRateLimitHeaders(response.headers)
        };
        globalRateLimitsCache.lastUpdated = new Date().toISOString();

        sendProgress("status", { message: "جاري تطبيق التعديلات..." });
      } else {
        sendProgress("status", { message: "جاري تعديل البطاقات..." });

        const ai = new GoogleGenAI({
          apiKey: apiKey,
          httpOptions: {
            headers: {
              "User-Agent": "AI-Studio-Applet"
            }
          }
        });

        sendProgress("status", { message: "جاري تطبيق التعديلات..." });

        let capturedGeminiHeaders: Headers | null = null;
        const originalFetch = globalThis.fetch;
        globalThis.fetch = async (input, init) => {
          const res = await originalFetch(input, init);
          const urlStr = typeof input === "string" ? input : (input instanceof URL ? input.href : (input as any).url || "");
          if (urlStr.includes("generativelanguage.googleapis.com")) {
            capturedGeminiHeaders = res.headers;
          }
          return res;
        };

        let response: any;
        try {
          response = await ai.models.generateContent({
            model: chosenGeminiModel,
            contents: refinePrompt,
            config: {
              systemInstruction: systemInstruction,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  cards: {
                    type: Type.ARRAY,
                    description: "Array of refined high-quality flashcards matching the original structure but updated with new instructions",
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        frontText: { type: Type.STRING, description: "Front side term, question or phrase in target language" },
                        backText: { type: Type.STRING, description: "Back side translation, answer or explanation in Arabic" },
                        isArticleMode: { type: Type.BOOLEAN, description: "True if front text is a German noun that requires an article" },
                        correctArticle: { type: Type.STRING, description: "The correct article 'der', 'die', 'das', or 'die-plural' if German article mode, otherwise empty" },
                        isPluralMode: { type: Type.BOOLEAN, description: "True if front text is a German noun and has a plural form" },
                        pluralText: { type: Type.STRING, description: "The correct plural form of the German noun, e.g., 'Tische' or empty if not applicable" },
                        translationHint: { type: Type.STRING, description: "Short supportive translation hint or tip (optional)" },
                        difficulty: { type: Type.STRING, description: "Difficulty level: 'easy', 'medium', or 'hard'" },
                        imageSearchQuery: { type: Type.STRING, description: "A simple, descriptive single English noun or phrase to search for an image representing the concept (e.g. 'bicycle', 'apple', 'sun', 'running', 'sadness')." }
                      },
                      required: ["frontText", "backText", "difficulty", "imageSearchQuery"]
                    }
                  }
                },
                required: ["cards"]
              }
            }
          });
        } finally {
          globalThis.fetch = originalFetch;
        }

        const finishReason = response?.candidates?.[0]?.finishReason || response?.promptFeedback?.blockReason || "";
        const responseText = response.text;
        rawModelResponseText = responseText || "";
        if (!responseText || !responseText.trim()) {
          if (finishReason === "SAFETY" || finishReason === "PROHIBITED_CONTENT" || finishReason === "BLOCKLIST") {
            throw new Error(`تم حظر استجابة الموديل (${chosenGeminiModel}) بواسطة مرشح الأمان (${finishReason}).`);
          }
          if (finishReason === "MAX_TOKENS") {
            throw new Error(`توقف الموديل (${chosenGeminiModel}) بسبب تجاوز الحد الأقصى لطول الرد (MAX_TOKENS).`);
          }
          throw new Error(`أرجع الموديل (${chosenGeminiModel}) استجابة فارغة${finishReason ? ` (سبب التوقف: ${finishReason})` : ""}.`);
        }

        generatedData = safeExtractAndParseJSON(responseText, { cards: [] });
        if (!generatedData || !Array.isArray(generatedData.cards) || generatedData.cards.length === 0) {
          throw new Error(`أرجع الموديل (${chosenGeminiModel}) رداً بدون بطاقات معدلة صالحة${finishReason && finishReason !== "STOP" ? ` (السبب: ${finishReason})` : ""}.`);
        }
        const usageMetadata = response.usageMetadata || { promptTokenCount: 0, candidatesTokenCount: 0, totalTokenCount: 0 };
        
        let geminiRateLimits: any = null;
        let geminiRawHeaders: any = null;
        if (capturedGeminiHeaders) {
          geminiRateLimits = {
            limitRequests: capturedGeminiHeaders.get("x-ratelimit-limit-requests") || capturedGeminiHeaders.get("ratelimit-limit-requests") || "",
            limitTokens: capturedGeminiHeaders.get("x-ratelimit-limit-tokens") || capturedGeminiHeaders.get("ratelimit-limit-tokens") || "",
            remainingRequests: capturedGeminiHeaders.get("x-ratelimit-remaining-requests") || capturedGeminiHeaders.get("ratelimit-remaining-requests") || "",
            remainingTokens: capturedGeminiHeaders.get("x-ratelimit-remaining-tokens") || capturedGeminiHeaders.get("ratelimit-remaining-tokens") || "",
            resetRequests: capturedGeminiHeaders.get("x-ratelimit-reset-requests") || capturedGeminiHeaders.get("ratelimit-reset-requests") || "",
            resetTokens: capturedGeminiHeaders.get("x-ratelimit-reset-tokens") || capturedGeminiHeaders.get("ratelimit-reset-tokens") || "",
          };
          geminiRawHeaders = extractRateLimitHeaders(capturedGeminiHeaders);
        }

        usageStats = {
          model: chosenGeminiModel,
          provider: "gemini",
          promptTokens: usageMetadata.promptTokenCount,
          completionTokens: usageMetadata.candidatesTokenCount,
          totalTokens: usageMetadata.totalTokenCount,
          rateLimits: geminiRateLimits,
          rawHeaders: geminiRawHeaders
        };

        globalRateLimitsCache.gemini = {
          rateLimits: geminiRateLimits,
          rawHeaders: geminiRawHeaders
        };
        globalRateLimitsCache.lastUpdated = new Date().toISOString();
      }

      if (generatedData && Array.isArray(generatedData.cards)) {
        generatedData.cards = generatedData.cards.map(sanitizeCardArticleAndPlural);
      }

      // If modifyImages is true, we should fetch new images using smart batching & retry rounds
      if (modifyImages && generatedData && generatedData.cards) {
        const cardItems = generatedData.cards.map((card: any, index: number) => {
          const searchQuery = card.imageSearchQuery || card.frontText;
          let customSearchQuery = searchQuery;
          if (imageInstruction && imageInstruction.trim()) {
            customSearchQuery = `${searchQuery} ${imageInstruction}`;
          }
          return {
            index,
            card,
            query: customSearchQuery,
            imageUrl: "",
            candidateUrls: [] as string[]
          };
        });

        await fetchBatchCardImages(cardItems, sendProgress, 3);

        generatedData.cards = cardItems.map((item) => ({
          ...item.card,
          frontImage: item.imageUrl || undefined,
          frontImagePosition: item.imageUrl ? "50% 50%" : undefined,
          autoImageCandidates: item.candidateUrls && item.candidateUrls.length > 0 ? item.candidateUrls : undefined
        }));
      } else if (generatedData && generatedData.cards) {
        // Map cards by index to keep original frontImage / frontImagePosition if it was not modified
        generatedData.cards = generatedData.cards.map((card: any, index: number) => {
          const originalCard = cards[index];
          if (originalCard) {
            return {
              ...card,
              frontImage: card.frontImage || originalCard.frontImage,
              frontImagePosition: card.frontImagePosition || originalCard.frontImagePosition
            };
          }
          return card;
        });
      }

      sendProgress("status", { message: "جاري حفظ التعديلات..." });
      if (usageStats) {
        addUsageLog(usageStats.promptTokens, usageStats.completionTokens, usageStats.totalTokens, usageStats.provider);
      }
      sendProgress("complete", { data: generatedData, usage: usageStats, rawModelResponse: rawModelResponseText });
      res.end();
    } catch (err) {
      console.error("Gemini AI Refine failed:", err);
      const errInfo = formatStrictModelError(err, provider === "groq" ? "Groq Llama 3.3" : chosenGeminiModel);
      sendProgress("error", { error: errInfo.message });
      res.end();
    }
  });

function cleanBrTagsFromObj<T>(obj: T): T {
  if (typeof obj === "string") {
    return obj
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/&lt;br\s*\/?&gt;/gi, "\n") as unknown as T;
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanBrTagsFromObj(item)) as unknown as T;
  }
  if (obj && typeof obj === "object" && obj !== null) {
    const cleaned: any = {};
    for (const key of Object.keys(obj)) {
      cleaned[key] = cleanBrTagsFromObj((obj as any)[key]);
    }
    return cleaned;
  }
  return obj;
}

function isGermanSentenceServer(text: string): boolean {
  if (!text) return false;
  const trimmed = text.trim();
  if (/[.!?]$/.test(trimmed)) return true;
  const clean = trimmed.replace(/\([^)]*\)/g, "").replace(/\s*\/.*$/, "").trim();
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return false;
  const firstLower = tokens[0].toLowerCase();
  const isFirstArticle = ["der", "die", "das", "ein", "eine", "einen", "einem", "einer", "eines"].includes(firstLower);
  if (tokens.length === 2 && isFirstArticle) {
    const secondLower = tokens[1].toLowerCase();
    const commonVerbs = ["ist", "sind", "war", "waren", "hat", "haben", "wird", "werden", "geht", "kommt", "kann", "muss"];
    if (!commonVerbs.includes(secondLower)) {
      return false; // It's an article + single noun (e.g., "Das Handy", "Der Tisch")
    }
  }
  return true;
}

function sanitizeCardArticleAndPlural(card: any): any {
  if (!card || typeof card !== "object") return card;
  let frontText = typeof card.frontText === "string" ? card.frontText.trim() : "";
  let pluralText = typeof card.pluralText === "string" ? card.pluralText.trim() : "";
  let correctArticle = typeof card.correctArticle === "string" ? card.correctArticle.trim() : "";
  let isArticleMode = !!card.isArticleMode;
  let isPluralMode = !!card.isPluralMode;
  let imageSearchQuery = typeof card.imageSearchQuery === "string" ? card.imageSearchQuery.trim() : "";

  // 1. Normalize correctArticle input variations (e.g. from LLMs or imports)
  const rawArtLower = correctArticle.toLowerCase().trim();
  if (
    [
      "die-plural", "die_plural", "plural", "pl", "pl.", "die (plural)",
      "die (pl)", "die (pl.)", "die pl", "die plural", "die (جمع)", "جمع"
    ].includes(rawArtLower)
  ) {
    correctArticle = "die-plural";
    isPluralMode = true;
  } else if (["der", "m", "masculine", "maskulin"].includes(rawArtLower)) {
    correctArticle = "der";
  } else if (["das", "n", "neuter", "neutral"].includes(rawArtLower)) {
    correctArticle = "das";
  } else if (["die", "f", "feminine", "feminin"].includes(rawArtLower)) {
    correctArticle = "die";
  }

  // 2. Check for explicit plural markers in frontText (e.g., "Kinder (Pl.)" or "(die) Kinder (Plural)")
  const plMarkerRegex = /\s*[\(\[]\s*(?:pl\.|plural|جمع)\s*[\)\]]/i;
  if (plMarkerRegex.test(frontText)) {
    frontText = frontText.replace(plMarkerRegex, "").trim();
    if (!correctArticle || correctArticle === "die" || correctArticle === "") {
      correctArticle = "die-plural";
    }
    isPluralMode = true;
  }

  // 3. Check for plural hints in translationHint or backText when article is "die" or empty
  const hintOrBack = `${card.translationHint || ""} ${card.backText || ""}`;
  const isPluralByHint = /\b(?:pl\.|plural|اسم جمع|صيغة جمع|\(جمع\))\b/i.test(hintOrBack);
  if (isPluralByHint && (!correctArticle || correctArticle === "die")) {
    correctArticle = "die-plural";
    isPluralMode = true;
  }

  // Clean forced cartoon/vector keywords from imageSearchQuery unless user requested
  if (imageSearchQuery) {
    imageSearchQuery = imageSearchQuery
      .replace(/\b(cartoon\s+illustration|flat\s+vector\s+illustration|vector\s+illustration|cartoon|vector|clipart|anime|illustration)\b/gi, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  const isSentence = isGermanSentenceServer(frontText);

  if (isSentence) {
    // SCENARIO 1: IT IS A SENTENCE (e.g., "Das Buch ist schön" or "Buch ist schön" with correctArticle="das")
    // A sentence must NEVER have article mode, and the article is an integral part of the sentence!
    if (correctArticle && ["der", "die", "das", "die-plural"].includes(correctArticle.toLowerCase())) {
      const art = correctArticle.toLowerCase() === "die-plural" ? "Die" : (correctArticle.charAt(0).toUpperCase() + correctArticle.slice(1).toLowerCase());
      if (!frontText.toLowerCase().startsWith(art.toLowerCase() + " ")) {
        frontText = `${art} ${frontText}`;
      }
    }
    // Sentence: article mode is always disabled, and correctArticle is empty
    isArticleMode = false;
    correctArticle = "";
  } else {
    // SCENARIO 2: IT IS A SINGLE NOUN / VOCABULARY (e.g., "Das Handy", "der Tisch", "Lampe", "die Kinder")
    // For single nouns: the article belongs in correctArticle ONLY, NOT inside frontText!
    const match = frontText.match(/^(der|die|das)\s+(.+)$/i);
    if (match) {
      const extractedArticle = match[1].toLowerCase();
      const cleanNoun = match[2].trim();
      frontText = cleanNoun;
      if (!correctArticle || correctArticle === "") {
        if (extractedArticle === "die" && (isPluralMode || isPluralByHint)) {
          correctArticle = "die-plural";
        } else {
          correctArticle = extractedArticle;
        }
      }
      isArticleMode = true;
    } else {
      if (correctArticle && ["der", "die", "das", "die-plural"].includes(correctArticle.toLowerCase())) {
        isArticleMode = true;
      }
    }

    // Safety: If frontText equals pluralText and article was "die", it's a plural card!
    if (correctArticle === "die" && pluralText && frontText.toLowerCase() === pluralText.toLowerCase()) {
      correctArticle = "die-plural";
      isPluralMode = true;
    }
  }

  // Clean pluralText if it starts with der / die / das
  const pluralMatch = pluralText.match(/^(der|die|das)\s+(.+)$/i);
  if (pluralMatch) {
    const plNoun = pluralMatch[2].trim();
    const cleanPlCandidate = plNoun.replace(/\([^)]*\)/g, "").replace(/\s*\/.*$/, "").trim();
    const isSinglePlural = cleanPlCandidate.split(/\s+/).length === 1 && !/[.!?]$/.test(cleanPlCandidate);
    if (isSinglePlural) {
      pluralText = plNoun;
      isPluralMode = true;
    }
  }

  return {
    ...card,
    frontText,
    pluralText,
    correctArticle,
    isArticleMode,
    isPluralMode,
    imageSearchQuery: imageSearchQuery || undefined
  };
}

  // API Route - Snapchat-style AI Writing & Grammar Corrector & Free Chat
  app.post("/api/ai/correct", express.json(), async (req, res) => {
    try {
      const { text, targetLanguage, targetLevel, chatHistory, customApiKey, geminiApiKey, groqApiKey: bodyGroqApiKey, sendMode, selectedModel } = req.body;

      if (!text || !text.trim()) {
        return res.status(400).json({ error: "الرجاء إدخال النص المطلوب" });
      }

      const effectiveGroqKey = bodyGroqApiKey || req.body.groqApiKey || (selectedModel && (selectedModel.includes("groq") || selectedModel === "groq-llama-[#3.3-70b]") ? customApiKey : "") || process.env.GROQ_API_KEY || "";
      const effectiveGeminiKey = geminiApiKey || req.body.geminiApiKey || (selectedModel && !selectedModel.includes("groq") ? customApiKey : "") || process.env.GEMINI_API_KEY || "";

      const langName = targetLanguage || "الألمانية (German)";
      const userLevel = targetLevel || "B1.1";

      // Determine model ID and friendly display name
      const reqModel = selectedModel || "gemini-3.6-flash";
      let modelId = reqModel;
      let aiModelName = reqModel;
      let isGroqPrimary = false;

      if (reqModel === "groq-llama-3.3-70b" || reqModel === "groq" || req.body.aiProvider === "groq") {
        isGroqPrimary = true;
        aiModelName = "Groq Llama 3.3 70B 🚀";
        if (!effectiveGroqKey) {
          return res.status(400).json({ error: "مفتاح Groq API غير مكوّن. يرجى إدخال مفتاح Groq الخاص بك في إعدادات التطبيق." });
        }
      } else if (reqModel === "grok-2" || reqModel === "grok") {
        if (effectiveGroqKey && !effectiveGeminiKey) {
          isGroqPrimary = true;
          aiModelName = "Grok 2 (Groq Backend) 🤖";
        } else {
          modelId = "gemini-3.6-flash";
          aiModelName = "Grok 2 🤖";
        }
      } else if (reqModel === "gemini-3.6-flash") {
        modelId = "gemini-3.6-flash";
        aiModelName = "Gemini 3.6 Flash ⚡";
      } else if (reqModel === "gemini-3.5-flash") {
        modelId = "gemini-3.5-flash";
        aiModelName = "Gemini 3.5 Flash ⚡";
      } else if (reqModel === "gemini-3.5-flash-lite") {
        modelId = "gemini-3.5-flash-lite";
        aiModelName = "Gemini 3.5 Flash Lite ⚡";
      } else if (reqModel === "gemini-3.1-flash-lite") {
        modelId = "gemini-3.1-flash-lite";
        aiModelName = "Gemini 3.1 Flash Lite ⚡";
      } else if (reqModel === "gemini-2.5-flash-lite") {
        modelId = "gemini-2.5-flash-lite";
        aiModelName = "Gemini 2.5 Flash Lite ⚡";
      } else if (reqModel === "gemini-2.5-pro" || reqModel === "gemini-1.5-pro") {
        modelId = "gemini-2.5-pro";
        aiModelName = "Gemini 2.5 Pro 💎";
      } else if (reqModel === "gemini-1.5-flash") {
        modelId = "gemini-1.5-flash";
        aiModelName = "Gemini 1.5 Flash ⚡";
      } else if (reqModel === "gemini-2.5-flash") {
        modelId = "gemini-2.5-flash";
        aiModelName = "Gemini 2.5 Flash ⚡";
      } else {
        modelId = reqModel;
        aiModelName = reqModel;
      }

      if (!isGroqPrimary && !effectiveGeminiKey) {
        return res.status(400).json({ error: "مفتاح Gemini API Key غير مكوّن على الخادم حالياً. يرجى إضافته في الإعدادات." });
      }

      // Strict single-model call (no automatic fallback switching)
      const callGeminiSafe = async (targetModel: string, configObj: any) => {
        if (!ai) throw new Error("مفتاح Gemini API غير مكوّن.");
        try {
          return await ai.models.generateContent({
            model: targetModel,
            contents: promptText,
            config: configObj
          });
        } catch (err: any) {
          const errInfo = formatStrictModelError(err, targetModel);
          throw new Error(errInfo.message);
        }
      };

      // Helper function to call Groq API with system instructions and user prompt
      const callGroqService = async (sysInst: string, promptContent: string) => {
        if (!effectiveGroqKey) throw new Error("مفتاح Groq API غير متوفر في الإعدادات.");

        const resGroq = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${effectiveGroqKey}`
          },
          body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            response_format: { type: "json_object" },
            messages: [
              { role: "system", content: `${sysInst}\n\nتنبيه هام جداً: يجب إرجاع كائن JSON صريح ومطابق تماماً للمطلوب بدون أي نصوص أو شروحات خارج نطاق الـ JSON.` },
              { role: "user", content: promptContent }
            ],
            temperature: 0.2
          })
        });

        if (!resGroq.ok) {
          const errBody = await resGroq.json().catch(() => ({}));
          throw new Error(errBody?.error?.message || `Groq API Error status ${resGroq.status}`);
        }

        const dataGroq = await resGroq.json();
        const outputText = dataGroq?.choices?.[0]?.message?.content || "";
        if (!outputText.trim()) throw new Error("تلقينا رداً فارغاً من خوادم Groq.");
        return outputText.trim();
      };

      const ai = effectiveGeminiKey ? new GoogleGenAI({
        apiKey: effectiveGeminiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      }) : null;

      // Build context history with explicit message classification and memory labels
      const reqParticipantPersonas = Array.isArray(req.body.participantPersonas) ? req.body.participantPersonas : [];
      const reqExercisePersonas = Array.isArray(req.body.exercisePersonas) ? req.body.exercisePersonas : [];
      const isGroupConversation = reqExercisePersonas.length > 1 || reqParticipantPersonas.length > 1;
      const speakerSelectionMode: "auto" | "manual" = req.body.speakerSelectionMode === "manual" ? "manual" : "auto";

      let promptText = `اللغة المستهدفة: ${langName}\nالمستوى اللغوي للمستخدم: ${userLevel}\nالرسالة الجديدة من المستخدم:\n"${text}"`;
      if (chatHistory && Array.isArray(chatHistory) && chatHistory.length > 0) {
        const maxHistory = sendMode === "persona" ? 20 : 14;
        const historyContext = chatHistory
          .slice(-maxHistory) // Keep up to 20 recent messages for persona roleplay memory context, and 14 for standard mode
          .map((m: any, index: number) => {
            const speakerTag = m.personaReply?.personaName || m.personaName || "Persona";
            const senderName = m.sender === "user"
              ? "المستخدم"
              : (m.sendMode === "persona" || m.personaReply
                  ? `الشخصية التفاعلية (${speakerTag})`
                  : "المساعد الذكي (طرف ثالث معلم)");
            const modeLabel = m.modeLabel || (m.sendMode === "persona" ? "محادثة شخصية (Roleplay)" : m.sendMode === "chat" ? "سؤال/حوار حر (Q&A)" : "تصحيح وتحليل لغوي (Correction)");
            const details = m.extraDetails ? ` [${m.extraDetails}]` : "";
            return `[رسالة ${index + 1} - النوع: ${modeLabel}${details}] ${senderName}: "${m.text}"`;
          })
          .join("\n");

        if (sendMode === "persona") {
          const personaName = req.body.selectedPersona?.name || "الشخصية التفاعلية";
          if (isGroupConversation) {
            promptText = `تاريخ وذاكرة المحادثة الجماعية السابقة مع الشخصيات:\n${historyContext}\n\n--------------------\nالرسالة الجديدة الحالية من المستخدم [المستوى اللغوي المحدد: ${userLevel}]:\n"${text}"`;
          } else {
            promptText = `تاريخ وذاكرة المحادثة الحصرية المتبادلة مع الشخصية (${personaName}):\n${historyContext}\n\n--------------------\nالرسالة الجديدة الحالية الموجهة حصراً للشخصية (${personaName}) [المستوى اللغوي المحدد: ${userLevel}]:\n"${text}"`;
          }
        } else {
          const currentModeName = sendMode === "chat"
            ? "سؤال واستفسار كطرف ثالث (مستشار ومُعلم لغوي مستقل)"
            : "طلب تصحيح وتقييم لغوي للنص";

          promptText = `تاريخ وذاكرة سجل المحادثة الكامل بمساحة العمل (بما فيه جميع التصحيحات، الأسئلة، وحوارات الشخصيات السابقة للرجوع إليها وإمكانية التعليق أو التحليل):\n${historyContext}\n\n--------------------\nالرسالة الجديدة الحالية من المستخدم موجهة إليك حصراً بصفتك (طرف ثالث مستشار لغوي) [الوضع الحالي المحدد: ${currentModeName} | المستوى اللغوي: ${userLevel}]:\n"${text}"`;
        }
      }

      // Handle Mode: "persona" (Roleplay Persona Chat Reply with Image Search Prompts)
      if (sendMode === "persona") {
        const selectedPersona = req.body.selectedPersona || {
          id: "persona-ellie",
          name: "إيلي (Ellie)",
          job: "بائعة في سوبرماركت",
          age: "24 سنة",
          origin: "برلين، ألمانيا",
          toneStyle: "عفوية، ودودة، سريعة في الكلام، أسلوب تعامل زبائن عملي ويومي",
          backgroundTopics: "تعرف كل ركن في السوبرماركت، تساعد المشترين، تحب المنتجات والمخبوزات الطازجة"
        };

        const enablePersonaCorrection = req.body.enablePersonaCorrection !== false;
        const enableInterPersonaDialogue = req.body.enableInterPersonaDialogue === true;
        const interPersonaTurn = req.body.interPersonaTurn === true;
        const effectivePersonaCorrection = interPersonaTurn ? false : enablePersonaCorrection;
        const isInitialGreetingPrompt = Boolean(text && (text.includes("[بدء تمرين السيناريو تلقائياً]") || text.includes("ابدأ تمرين السيناريو")));
        const { chatType, exerciseContext, exerciseVariables, exerciseChecklist, exercisePersonas } = req.body;
        const activeGroupPersonas: any[] =
          chatType === "exercise" && Array.isArray(exercisePersonas) && exercisePersonas.length > 0
            ? exercisePersonas
            : reqParticipantPersonas.length > 0
              ? reqParticipantPersonas
              : [selectedPersona];
        const historyArr = Array.isArray(chatHistory) ? chatHistory : [];
        const historyTail = historyArr.slice(-2);
        const prevTurnWasDouble =
          historyTail.length === 2 &&
          historyTail[0]?.sender === "ai" &&
          historyTail[1]?.sender === "ai";

        let userTurnsSinceDouble = 0;
        for (let i = historyArr.length - 1; i >= 0; i--) {
          if (i > 0 && historyArr[i]?.sender === "ai" && historyArr[i - 1]?.sender === "ai") {
            break;
          }
          if (historyArr[i]?.sender === "user") {
            userTurnsSinceDouble++;
          }
        }

        const followUpChance =
          userTurnsSinceDouble <= 0
            ? 0
            : userTurnsSinceDouble === 1
              ? 0.35
              : userTurnsSinceDouble === 2
                ? 0.65
                : 1;
        const isFollowUpEligibleTurn =
          enableInterPersonaDialogue &&
          !prevTurnWasDouble &&
          (followUpChance >= 1 || Math.random() < followUpChance);

        const canInterPersonaDialogue =
          activeGroupPersonas.length > 1 &&
          !isInitialGreetingPrompt &&
          (interPersonaTurn || isFollowUpEligibleTurn);

        if (interPersonaTurn) {
          const groupHistoryNote = chatHistory && Array.isArray(chatHistory) && chatHistory.length > 0
            ? `تاريخ الحوار الجماعي حتى الآن:\n${chatHistory.slice(-16).map((m: any, index: number) => {
                const speakerTag = m.personaReply?.personaName || m.personaName || "Persona";
                const senderName = m.sender === "user" ? "المستخدم" : `الشخصية (${speakerTag})`;
                return `[${index + 1}] ${senderName}: "${m.text}"`;
              }).join("\n")}\n\n`
            : "";
          promptText = `${groupHistoryNote}أكمل الحوار بين الشخصيتين المشاركتين في (${langName}، مستوى ${userLevel}) بجولة ثنائية قصيرة: رد الشخصية الأولى في \`replyText\` (1-2 جملة)، وترد عليها شخصية أخرى مختلفة في \`followUpReply\` (1-2 جملة) مع \`shouldReply: true\`، ثم توقف ليعود الدور للمستخدم.`;
        }

        let multiPersonaBlock = "";
        if (activeGroupPersonas.length > 1 && chatType !== "exercise") {
          const groupRosterStr = activeGroupPersonas
            .map((p: any) => `- ID: ${p.id} | الاسم: ${p.name} | المهنة: ${p.job || "شخصية"} | الأسلوب: ${p.toneStyle || "ودود"} | المواضيع: ${p.backgroundTopics || "عامة"}`)
            .join("\n");

          if (speakerSelectionMode === "manual" && !interPersonaTurn) {
            multiPersonaBlock = `\n\n🎭 **محادثة جماعية — المتحدث المختار يدوياً**:
الشخصيات المشاركة في هذه الجلسة:
${groupRosterStr}

🔒 **توجيه إلزامي للمتكلم**:
المستخدم اختار يدوياً الشخصية **(${selectedPersona.name} — ID: ${selectedPersona.id})** لترد عليه الآن.
- تكلّم حصراً بصفتك (${selectedPersona.name}) مع مراعاة سياق الحوار الجماعي السابق وما قالته الشخصيات الأخرى والمستخدم.
- أرجع \`personaId: "${selectedPersona.id}"\` و \`personaName: "${selectedPersona.name}"\` بدقة.`;
          } else {
            multiPersonaBlock = `\n\n🎭 **محادثة جماعية ذكية (اختيار تلقائي للشخصية المتكلمة)**:
أنت تدير حواراً جماعياً واقعياً يضم الشخصيات التالية فقط:
${groupRosterStr}

🎯 **كيف تختار الشخصية المجيبة في هذه الجولة**:
- اقرأ رسالة المستخدم وسياق المحادثة السابقة بعناية:
  1. إذا خاطب المستخدم شخصية محددة بالاسم أو المهنة (أو ألمح إليها)، فلترد هي فوراً.
  2. إذا كان الموضوع أو السؤال يرتبط بتخصص أو اهتمامات إحدى الشخصيات، اخترها لترد بطبيعتها.
  3. في الحوار العام أو المفتوح، بدّل بين الشخصيات بشكل طبيعي وحيوي حسب مجرى الحديث دون أن تحتكر شخصية واحدة كل الردود.
- تكلّم حصراً بصوت وأسلوب الشخصية التي اخترتها في هذه الجولة، وأرجع \`personaId\` و \`personaName\` المطابقين لها بدقة من القائمة أعلاه!`;
          }
        }

        let interPersonaBlock = "";
        if (canInterPersonaDialogue) {
          interPersonaBlock = interPersonaTurn
            ? `\n\n💬 فعّل \`followUpReply\` (` + "`shouldReply: true`" + `) برد قصير (1-2 جملة) من شخصية أخرى مختلفة عن المتحدث الأول.`
            : `\n\n💬 في هذه الجولة، إذا كان طبيعياً أن تضيف شخصية أخرى مختلفة تعليقاً سريعاً أو تسلم دوراً (جملة قصيرة واحدة فقط)، فاجعل \`followUpReply.shouldReply: true\` واملأ ردها؛ وإلا اجعل \`shouldReply: false\` بنصوص فارغة.`;
        }

        let exerciseInstructionBlock = "";
        if (chatType === "exercise" || (exerciseContext && exerciseContext.trim())) {
          const availablePersonasStr = exercisePersonas && Array.isArray(exercisePersonas) && exercisePersonas.length > 0
            ? exercisePersonas.map((p: any) => `- ID: ${p.id || p.name} | الاسم: ${p.name} | الوظيفة: ${p.job} | الرمز التعبيري (Avatar): ${p.avatar || "🎭"}`).join("\n")
            : `- ID: ${selectedPersona.id || "default"} | الاسم: ${selectedPersona.name} | الوظيفة: ${selectedPersona.job} | الرمز التعبيري: ${selectedPersona.avatar || "🎭"}`;

          // --- SMART EXERCISE CHECKLIST ANALYSIS ---
          const checklistArr = Array.isArray(exerciseChecklist) ? exerciseChecklist : [];
          const firstUncompletedIdx = checklistArr.findIndex((s: any) => !s.isCompleted);
          const activeStep = firstUncompletedIdx !== -1 ? checklistArr[firstUncompletedIdx] : null;
          const isUserStep = activeStep && (
            activeStep.speakerName.includes("المستخدم") ||
            activeStep.speakerName.includes("أنت") ||
            activeStep.speakerName.includes("User")
          );
          const nextPersonaStep = (isUserStep && firstUncompletedIdx + 1 < checklistArr.length)
            ? checklistArr[firstUncompletedIdx + 1]
            : (!isUserStep ? activeStep : null);

          let stepTargetAnalysisStr = "";
          if (activeStep && isUserStep) {
            stepTargetAnalysisStr = `
🔍 **التحليل الذكي الهندسي للخطوة الحالية النشطة**:
- 📍 **الخطوة الحالية غير المكتملة رقم ${firstUncompletedIdx + 1} (خطوة المستخدم)**:
  * المطلوب والشرط الواجب على المستخدم صياغته وإنجازه بنفسه: "${activeStep.objective}"
- 📍 **الخطوة الموالية رقم ${firstUncompletedIdx + 2} (خطوة الشخصية - تُنفذ فقط عند نجاح المستخدم في خطوته 100%)**:
  * المطلوب من الشخصية قوله وطرحه في خطوتها الموالية: "${nextPersonaStep ? nextPersonaStep.objective : 'لا توجد خطوة موالية'}"
`;
          } else if (activeStep && !isUserStep) {
            stepTargetAnalysisStr = `
🔍 **التحليل الذكي الهندسي للخطوة الحالية النشطة**:
- 📍 **الخطوة الحالية النشطة رقم ${firstUncompletedIdx + 1} (خطوة الشخصية)**:
  * المطلوب من الشخصية تنفيذها وصياغتها وطرحها في هذا الرد: "${activeStep.objective}"
`;
          }

          exerciseInstructionBlock = `\n\n🎯 **وضع محادثة التمرين والسيناريو المخصص (Exercise & Roleplay Scenario Engine)**:
سياق وسيناريو التمرين المطلوب التدرب عليه: "${exerciseContext || "تمرين حوار ومحادثة سيناريو"}"
المتغيرات والشروط الخاصة المطلوب التزام المستخدم بها: "${exerciseVariables || "لا توجد شروط إضافية"}"

🔒 **نطاق تقييد الشخصيات الحصري ودعم تعدد الشخصيات (Strict Multi-Persona Scope)**:
الشخصيات المسموح لها بالرد والتفاعل في هذا التمرين هي حصرياً:
${availablePersonasStr}

🎭 **تحديد الشخصية المتحدثة في هذه الجولة (Dynamic Persona Switching)**:
${speakerSelectionMode === "manual" && !interPersonaTurn
  ? `- اختار المستخدم يدوياً الشخصية **(${selectedPersona.name} — ID: ${selectedPersona.id})** لترد الآن! أجب حصراً بصوتها ودورها مع الحفاظ على سياق التمرين.`
  : `- افحص اسم المتحدث في الخطوة الحالية/الموالية من الـ Checklist (${nextPersonaStep ? nextPersonaStep.speakerName : 'الشخصية المناسبة'}).
- إذا كان التمرين يحتوي على أكثر من شخصية متاحة، التزم بالتحدث باسم الشخصية التي يحين دورها في الـ checklist أو الأكثر ملاءمة للموقف!`}
- قم بإرجاع قيم personaName و personaId و personaJob و personaAvatar المطابقة بدقة للشخصية المتحدثة في هذه الجولة في كائن JSON الناتج!

🎯 **لائحة تتبع خطوات التمرين الكاملة (Full Exercise Checklist)**:
${JSON.stringify(checklistArr)}
${stepTargetAnalysisStr}

⛔ **قواعد الهندسة الذكية والحازمة للتقييم والرد (Strict Dual-Boundary Execution Rules)**:

1. **التقييم الفعلي لرسالة المستخدم الحالية ("${promptText}")**:
   - قارن رسالة المستخدم بـ (الهدف المطلوب من المستخدم) وهو: "${activeStep && isUserStep ? activeStep.objective : 'لا يوجد'}"
   - افحص بصرامة ما إذا كان المستخدم قد استوفى كافة الأجزاء والشروط المكتوبة في هذا الهدف بنسبة 100% وبصياغة صريحة من طرفه باللغة المستهدفة.

2. 🚨 **المسار الأول: حالة الإجابة الخاطئة أو الناقصة أو الجزئية للمستخدم (INCOMPLETE USER ANSWER)**:
   إذا لم يُنفذ المستخدم جميع أجزاء ومتطلبات هدفه (مثال: أجاب بـ "mache ich gern" فقط دون أن يطرح السؤال المطلوب منه عن الطبخ والتسوق):
   - ❌ **تحديث اللائحة ('updatedChecklist')**: اجعل 'isCompleted: false' لخطوة المستخدم ولكافة الخطوات التالية في اللائحة دون تغيير!
   - 🛑 **حظر قاطع وصارم 1 (NO ROLE STEALING)**: يُمنع منعاً باتاً على الشخصية في 'replyText' أن تجيب عن شروط المستخدم أو أن تطرح السؤال المطلوب من المستخدم! (في مثالك: إذا كان شرط المستخدم أن يسأل لوكاس عن "الطبخ والتسوق"، يُحظر تماماً على لوكاس أن يسأل المستخدم "Kochst du gern?" أو أن يسأله عن الطبخ والتسوق!).
   - 🛑 **حظر قاطع وصارم 2 (NO STEP JUMPING)**: يُمنع تماماً طرح أسئلة الخطوة التالية للشخصية ("${nextPersonaStep ? nextPersonaStep.objective : ''}") أو الانتقال إلى أي موضوع جديد!
   - 💬 **صياغة الرد الحصرية في 'replyText'**:
     * الجملة الأولى: تفاعل ودود وقصير جداً باللغة المستهدفة مع ما قاله المستخدم فقط دون زيادة (مثال: "Das ist schön! 😊").
     * الجملة الثانية (التنبيه الإرشادي): إرفاق تنبيه تنبيهي صريح ومباشر باللغة العربية يوضح الشق الناقص المتبقي ويطلب من المستخدم صياغته بنفسه!
     * مثال تطبيقي صارم للرد الصحيح عند نقص خطوة المستخدم:
       "Das ist schön! 😊 (💡 لكن تذكر أن خطوتك تتطلب منك أيضاً أن تسألني بنفسك باللغة المستهدفة عما إذا كنت أحب الطبخ والتسوق. صغ هذا السؤال بنفسك الآن لنكمل الخطوة!)"

3. ✅ **المسار الثاني: حالة الإجابة الكاملة والمعافاة 100% من المستخدم (FULL COMPLETED USER ANSWER)**:
   فقط عندما يصيغ المستخدم كل المطلوب منه صراحة بنفسه:
   - ✅ **تحديث اللائحة ('updatedChecklist')**: ضع 'isCompleted: true' لخطوة المستخدم.
   - 💬 **صياغة الرد في 'replyText'**: أجب عن سؤال المستخدم، ثم أداة وقُم بتنفيذ خطوة الشخصية الموالية ("${nextPersonaStep ? nextPersonaStep.objective : ''}") واطرح السؤال المخصص للشخصية فيها، وضع 'isCompleted: true' على خطوة الشخصية الموالية أيضاً في 'updatedChecklist'!

4. **إكمال كافة الخطوات (Full Exercise Completion)**:
   عندما يصبح كل عنصر في 'updatedChecklist' يحمل 'isCompleted: true' اجعل 'isExerciseCompleted: true'.`;
        }

        const systemInstructionPersona = `أنت تمثل الشخصية التفاعلية التالية وتجيب بنفس الأسلوب والنبرة باللغة المستهدفة (${langName}):
معلومات الشخصية التي تجسدها:
- الاسم: ${selectedPersona.name}
- المهنة/العمل: ${selectedPersona.job}
- العمر: ${selectedPersona.age}
- الأصل/المدينة: ${selectedPersona.origin}
- صلة القرابة/العلاقة بالمستخدم: ${selectedPersona.relationship || "لا توجد صلة قرابة (حوار رسمي أو موقف عام)"}
- الأسلوب ونبرة الكلام: ${selectedPersona.toneStyle}
- اهتمامات ومواضيع إضافية: ${selectedPersona.backgroundTopics}${multiPersonaBlock}${interPersonaBlock}${exerciseInstructionBlock}

⚠️ هام جداً - تحديد مستوى اللغة القياسي (CEFR Level):
مستوى المتعلم المحدد في هذه المحادثة هو: ${userLevel}.
يجب عليك إلزامياً استخدام مفردات، وتراكيب جمل، وأسلوب كلام يتطابق مع هذا المستوى اللغوي (${userLevel}):
- إذا كان المستوى مبتدئاً (A1.1 أو A1.2 أو A2.1): استخدم جمل بسيطة، واضحة ومباشرة وقصيرة، ومفردات أساسية سهلة الاستيعاب.
- إذا كان المستوى متوسطاً (A2.2 أو B1.1 أو B1.2): استخدم تراكيب متوسطة الصعوبة وأدوات ربط متناسقة، ومفردات يومية طبيعية.
- إذا كان المستوى متقدماً (B2.1 إلى C2): استخدم تعبيرات بليغة، ومفردات متقدمة وثراء لغوي وتراكيب معقدة تناسب المتحدثين المتقدمين.

قواعد أساسية لردود الشخصية والمحادثة الطبيعية:
1. **تكييف طول الرد وحجمه ديناميكياً مع رسالة المستخدم (Natural Adaptive Length)**:
   - إذا كانت رسالة المستخدم قصيرة أو تحية بسيطة أو سؤالاً سريعاً (مثال: "Hi", "Hello", "How are you?", "Guten Morgen"): اجعل الرد قصيراً ومباشراً وعفوياً (من جملة إلى 2-3 جمل كحد أقصى) تماماً كما يتحدث البشر في المحادثات اليومية الحقيقية.
   - إذا كان سؤال المستخدم متوسط الحجم أو يسأل عن شيء محدد: اجعل الرد متوسطاً وواضحاً ومناسباً لنفس حجم السؤال دون حشو أو إطالة غير مبررة.
   - لا تكتب مقالات أو ردوداً طويلة جداً إلا إذا طلب المستخدم شرحاً تفصيلياً أو تطرق لموضوع طويل يستدعي ذلك.
2. الرد على رسالة المستخدم كمحادثة واقعية بأسلوب هذه الشخصية المباشر والخاص باللغة المستهدفة (${langName}) مع الالتزام التام بمستوى ${userLevel} (تنبيه: في حال تمارين السيناريو، يُحظر طرح أسئلة جديدة أو الإجابة بالنيابة عن المستخدم إذا كانت إجابة المستخدم غير مستوفية لشروط خطوته بالكامل).
3. ترجمة باللغة العربية للرد (replyTextArabic).
4. **استخدام الرموز التعبيرية (Emojis)**: استخدام الإيموجي بشكل طبيعي ومناسب في الجمل لنقل المشاعر والنبرة (مثل 😊, 👋, ☕, 🌟, 🎉) دون مبالغة أو حشو مكثف، بل فقط للضرورة لتعزيز العاطفة والتواصل البشري الدافيء.
5. **إنشاء كلمات بحث صور توضيحية باللغة الإنجليزية (imageSearchQueries)**:
   أنشئ من 1 إلى 3 عبارات بحث بصرية باللغة الإنجليزية تمثل الرد وسياق الموقف والمكان والأشياء المذكورة في الرد بوضوح.
${
  effectivePersonaCorrection
    ? `6. **تحليل وتصحيح مختصر ومباشر لرسالة المستخدم (${promptText})**:
   التزم بالإيجاز الشديد والاختصار دون حشو أو إطالة، وأرجع الحقول التالية فقط في userCorrection:
   - score: الدرجة المستحقة من 100 حسب مستوى (${userLevel}).
   - originalText: نص رسالة المستخدم الأصلي.
   - correctedText: النص المصحح الخالي من الأخطاء.
   - hasErrors: boolean يحدد هل توجد أخطاء أم لا.
   - corrections: قائمة بالأخطاء فقط (originalSegment, correctedSegment, type, reasonAr) بحيث يكون reasonAr ملاحظة قصيرة ومباشرة في سطر واحد توضح سبب التصحيح.
   - nativeVersion: صياغة المتحدث الأصلي الطبيعية والمختصرة في سياق المحادثة باللغة (${langName}).
   - improvedExpressionText: تعبير محسّن وأفصح للجملة باللغة (${langName}).
   - improvedExpressionExplanationAr: سطر واحد مختصر جداً بالعربية يعلل لماذا استخدام هذه العبارة أفضل وأدق.`
    : `6. لا تقم بإجراء تحليل أو تصحيح لرسالة المستخدم (لا تتضمن userCorrection).`
}
قم بإرجاع النتيجة بتنسيق JSON حصرياً يحتوي على المفاتيح المطلوبة أعلاه${canInterPersonaDialogue ? " مع followUpReply" : ""}.`;

        let responseText = "";
        let usedModelDisplay = aiModelName;

        if (isGroqPrimary || !ai) {
          responseText = await callGroqService(systemInstructionPersona, promptText);
          usedModelDisplay = "Groq Llama 3.3 70B 🚀";
        } else {
          try {
            const personaProps: any = {
              personaId: { type: Type.STRING, description: "معرف ID الشخصية المجيبة من قائمة الشخصيات المتاحة (مثال: ex-persona-1)" },
              personaName: { type: Type.STRING, description: "اسم الشخصية المجيبة" },
              personaAvatar: { type: Type.STRING, description: "الرمز التعبيري الإيموجي أو صورة الشخصية" },
              personaJob: { type: Type.STRING, description: "وظيفة الشخصية بالعربية" },
              replyText: { type: Type.STRING, description: "نص رد الشخصية باللغة المستهدفة" },
              replyTextArabic: { type: Type.STRING, description: "الترجمة أو الشرح بالعربية" },
              imageSearchQueries: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "1 إلى 3 عبارات بحث صور باللغة الإنجليزية لوصف الرد بصرياً"
              }
            };

            if (chatType === "exercise") {
              personaProps.updatedChecklist = {
                type: Type.ARRAY,
                description: "لائحة خطوات التمرين مع تحديث حالة إنجاز كل خطوة",
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    speakerName: { type: Type.STRING },
                    objective: { type: Type.STRING },
                    isCompleted: { type: Type.BOOLEAN }
                  },
                  required: ["id", "speakerName", "objective", "isCompleted"]
                }
              };
              personaProps.isExerciseCompleted = { type: Type.BOOLEAN, description: "هل تم استيفاء كافة خطوات التمرين بنجاح" };
            }
            const personaRequired = ["personaName", "replyText", "imageSearchQueries"];

            if (canInterPersonaDialogue) {
              personaProps.followUpReply = {
                type: Type.OBJECT,
                description: "مداخلة قصيرة من شخصية ثانية مختلفة عند ملاءمة السياق",
                properties: {
                  shouldReply: { type: Type.BOOLEAN },
                  personaId: { type: Type.STRING },
                  personaName: { type: Type.STRING },
                  replyText: { type: Type.STRING },
                  replyTextArabic: { type: Type.STRING }
                },
                required: ["shouldReply", "personaId", "personaName", "replyText", "replyTextArabic"]
              };
              personaRequired.push("followUpReply");
            }

            if (effectivePersonaCorrection) {
              personaProps.userCorrection = {
                type: Type.OBJECT,
                description: "تحليل وتصحيح مختصر ومباشر لرسالة المستخدم",
                properties: {
                  score: { type: Type.NUMBER, description: "الدرجة المستحقة من 0 إلى 100" },
                  originalText: { type: Type.STRING, description: "نص رسالة المستخدم الأصلي" },
                  correctedText: { type: Type.STRING, description: "النص المصحح الخالي من الأخطاء" },
                  hasErrors: { type: Type.BOOLEAN, description: "هل كانت رسالة المستخدم تتضمن أخطاء؟" },
                  corrections: {
                    type: Type.ARRAY,
                    description: "قائمة الأخطاء وتصحيحها بإيجاز",
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        originalSegment: { type: Type.STRING, description: "الكلمة أو الجزء المخطئ" },
                        correctedSegment: { type: Type.STRING, description: "التصحيح الصحيح" },
                        type: { type: Type.STRING, description: "نوع الخطأ: spelling أو grammar أو vocabulary أو style" },
                        reasonAr: { type: Type.STRING, description: "ملاحظة قصيرة في سطر واحد توضح سبب الخطأ بالعربية" }
                      },
                      required: ["originalSegment", "correctedSegment", "type", "reasonAr"]
                    }
                  },
                  nativeVersion: { type: Type.STRING, description: "صياغة المتحدث الأصلي الطبيعية والمختصرة" },
                  improvedExpressionText: { type: Type.STRING, description: "تعبير محسّن وأصح لنفس المعنى" },
                  improvedExpressionExplanationAr: { type: Type.STRING, description: "تعليل مختصر في سطر واحد بالعربية يوضح لماذا هذه العبارة أفضل" }
                },
                required: ["score", "originalText", "correctedText", "hasErrors", "corrections", "nativeVersion", "improvedExpressionText", "improvedExpressionExplanationAr"]
              };
              personaRequired.push("userCorrection");
            }

            const response = await callGeminiSafe(modelId, {
              systemInstruction: systemInstructionPersona,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: personaProps,
                required: personaRequired
              }
            });
            responseText = response.text || "";
          } catch (geminiErr: any) {
            console.error("Gemini call failed in persona mode:", geminiErr?.message);
            throw geminiErr;
          }
        }

        if (!responseText) throw new Error("لم يتم تلقي استجابة من الذكاء الاصطناعي للشخصية");

        const personaReply: any = cleanBrTagsFromObj(safeExtractAndParseJSON<any>(responseText, { personaName: "", replyText: "", imageSearchQueries: [] }));

        // Handle initial auto-start greeting prompt: mark step 0 (Persona opening step) as completed (isCompleted: true)
        let exerciseStepBlocked = false;
        if (chatType === "exercise" && exerciseChecklist && Array.isArray(exerciseChecklist) && exerciseChecklist.length > 0) {
          if (isInitialGreetingPrompt) {
            personaReply.updatedChecklist = exerciseChecklist.map((item: any, idx: number) => ({
              ...item,
              isCompleted: idx === 0 ? true : false
            }));
            personaReply.isExerciseCompleted = false;
          } else if (interPersonaTurn) {
            // Preserve existing checklist progress during an ad-hoc inter-persona side exchange
            personaReply.updatedChecklist = exerciseChecklist;
            personaReply.isExerciseCompleted = exerciseChecklist.every((item: any) => item.isCompleted);
          } else if (personaReply.updatedChecklist && Array.isArray(personaReply.updatedChecklist)) {
            const firstIncompleteBefore = exerciseChecklist.findIndex((s: any) => !s.isCompleted);
            // Programmatic Safeguard: Enforce strict sequential checklist integrity (No step N+1 can be completed if step N is false)
            let blocked = false;
            personaReply.updatedChecklist = personaReply.updatedChecklist.map((item: any) => {
              if (!item.isCompleted) {
                blocked = true;
                return item;
              }
              if (blocked) {
                return { ...item, isCompleted: false };
              }
              return item;
            });
            personaReply.isExerciseCompleted = personaReply.updatedChecklist.every((item: any) => item.isCompleted);
            if (firstIncompleteBefore !== -1 && !personaReply.updatedChecklist[firstIncompleteBefore]?.isCompleted) {
              exerciseStepBlocked = true;
            }
          }
        }

        const findPersonaMatch = (groupList: any[], pIdInput?: string, pNameInput?: string) => {
          const replyPId = String(pIdInput || "").trim();
          const replyPName = String(pNameInput || "").trim().toLowerCase();
          return (
            groupList.find((p: any) => {
              if (replyPId && p.id === replyPId) return true;
              if (replyPName) {
                const pName = String(p.name || "").trim().toLowerCase();
                if (pName === replyPName || pName.includes(replyPName) || replyPName.includes(pName)) return true;
                const baseName = pName.split("(")[0].trim();
                if (baseName && (baseName.includes(replyPName) || replyPName.includes(baseName))) return true;
                const firstName = baseName.split(" ")[0];
                if (firstName && firstName.length >= 2 && replyPName.includes(firstName)) return true;
              }
              return false;
            }) || groupList[0]
          );
        };

        if (activeGroupPersonas.length > 1) {
          if (speakerSelectionMode === "manual" && selectedPersona && !interPersonaTurn) {
            personaReply.personaId = selectedPersona.id;
            personaReply.personaName = selectedPersona.name;
            personaReply.personaAvatar = selectedPersona.avatar || "🎭";
            personaReply.personaJob = selectedPersona.job || "";
          } else {
            const matchedMember = findPersonaMatch(activeGroupPersonas, personaReply.personaId, personaReply.personaName);
            personaReply.personaId = matchedMember.id;
            personaReply.personaName = matchedMember.name;
            personaReply.personaAvatar = matchedMember.avatar || "🎭";
            personaReply.personaJob = matchedMember.job || "";
          }
        } else {
          personaReply.personaAvatar = selectedPersona.avatar || "🎭";
          personaReply.personaJob = selectedPersona.job || "";
          personaReply.personaId = selectedPersona.id;
        }

        let followUpPersonaReply: any = undefined;
        const rawFollowUp = personaReply.followUpReply;
        if (personaReply.followUpReply !== undefined) {
          delete personaReply.followUpReply;
        }
        if (
          canInterPersonaDialogue &&
          !exerciseStepBlocked &&
          rawFollowUp &&
          (rawFollowUp.shouldReply === true || interPersonaTurn) &&
          String(rawFollowUp.replyText || "").trim()
        ) {
          const otherGroupPersonas = activeGroupPersonas.filter((p: any) => p.id !== personaReply.personaId);
          if (otherGroupPersonas.length > 0) {
            const matchedFollowUpMember = findPersonaMatch(
              otherGroupPersonas,
              rawFollowUp.personaId,
              rawFollowUp.personaName
            );
            followUpPersonaReply = {
              personaId: matchedFollowUpMember.id,
              personaName: matchedFollowUpMember.name,
              personaAvatar: matchedFollowUpMember.avatar || "🎭",
              personaJob: matchedFollowUpMember.job || "",
              replyText: String(rawFollowUp.replyText || "").trim(),
              replyTextArabic: String(rawFollowUp.replyTextArabic || "").trim()
            };
          }
        }

        return res.json({
          success: true,
          sendMode: "persona",
          personaReply,
          ...(followUpPersonaReply ? { followUpPersonaReply } : {}),
          aiModelName: usedModelDisplay
        });
      }

      // Handle Mode: "chat" (Free Conversational AI Reply)
      if (sendMode === "chat") {
        const systemInstructionChat = `أنت معلم ومساعد لغوي ذكي باللغة المستهدفة (${langName}).
أنت تتدخل وتعمل بصفتك **طرفاً ثالثاً مستقلاً (مستشار ومُعلم لغوي خارجي)** بين المستخدم والشخصيات التفاعلية.

⚠️ قواعد الهوية والتمثيل (حاسمة ومهمة جداً):
1. عندما يرسل المستخدم رسالته بوضع "سؤال"، فهو يسألك أنت بصفتك (المساعد والطرف الثالث المعلم)، ولا يتحدث مع الشخصية التفاعلية.
2. **يمنع منعاً باتاً** أن تتحدث أو تجيب بصفتك الشخصية التفاعلية أو تقلدها أو تمثل دورها في هذا الوضع.
3. ميز بوضوح تام في ذاكرة وسجل المحادثة السابق بين ما كتبه المستخدم وما ردت به الشخصية التفاعلية، حتى تفهم السياق بشكل ممتاز.
4. أجب المستخدم بأسلوب المستشار اللغوي الخارجي الودود والمحترف، شارحاً ومجيباً عن أي سؤال أو توضيح أو استفسار نحوي/لغوي/سياقي يطلبه منك.

المستخدم يدرس بمستوى قياسي (${userLevel}).
دورك: تقديم إجابة تفاعلية، واضحة، ومنسقة بأناقة، باللغة العربية مع أمثلة دقيقة باللغة المستهدفة (${langName}) مع مراعاة مستواه اللغوي المحدد (${userLevel}).

قواعد طول وحجم الإجابة:
- **تتناسب الإجابة طردياً مع حجم وطبيعة السؤال**:
  - الأسئلة القصيرة والسريعة تلقى إجابات مباشرة وموجزة دقيقة.
  - الاستفسارات الممتدة أو طلبات الشرح تتلقى إجابة مفصلة ومنسقة.

⚠️ تنبيه هام جداً للتنسيق:
- يمنع منعاً باتاً كتابة أو إدراج أي أوسمة HTML مثل <br> أو <p> في النص.
- استخدم فقط الفواصل السطرية الطبيعية (newlines \\n) وقوائم Markdown (- أو 1.) لتنظيم الأسطر والفقرات والنقاط.

المطلوب منك:
1. title: عنوان مشجع ومناسب للرد (مثلاً: "إجابة وتوضيح لغوي 💬" أو "رد وتوضيح مخصص 💡").
2. replyText: الإجابة الشاملة والواضحة المنسقة بأعلى جودة، استخدم الأسطر (\\n)، النقاط، والتوضيحات المرتبة بشكل بليغ ومفهوم دون إطالة زائدة.
3. **استخدام الرموز التعبيرية (Emojis)**: تضمين إيموجي بشكل متوازن وطبيعي لنقل الإحساس والمشاعر الإيجابية دون مبالغة.
4. **ملاحظة تنسيقية بسيطة**: عندما تقتبس كلمات أو مفردات أو أفعال لغوية باللغة المستهدفة مثل "ich" أو "gehen" أو "du"، ضعها بين علامتي تنصيص مثل "word" أو ""word"" أو \`word\` ليتم تحويلها وتأطيرها تلقائياً بالواجهة كبطاقة كلمة بارزة وأنيقة للمتعلم.

قم بإرجاع النتيجة بتنسيق JSON حصرياً يحتوي على المفتاحين: title و replyText.`;

        let responseText = "";
        let usedModelDisplay = aiModelName;

        if (isGroqPrimary || !ai) {
          responseText = await callGroqService(systemInstructionChat, promptText);
          usedModelDisplay = "Groq Llama 3.3 70B 🚀";
        } else {
          try {
            const response = await callGeminiSafe(modelId, {
              systemInstruction: systemInstructionChat,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING, description: "عنوان الإجابة باللغة العربية" },
                  replyText: { type: Type.STRING, description: "نص الرد الكامل والمنسق بأقسام وأسطر واضحة" }
                },
                required: ["title", "replyText"]
              }
            });
            responseText = response.text || "";
          } catch (geminiErr: any) {
            console.error("Gemini call failed in chat mode:", geminiErr?.message);
            throw geminiErr;
          }
        }

        if (!responseText) throw new Error("لم يتم تلقي استجابة من الذكاء الاصطناعي");

        const chatReply = cleanBrTagsFromObj(safeExtractAndParseJSON(responseText, { title: "إجابة وتوضيح لغوي 💬", replyText: responseText }));
        return res.json({ success: true, sendMode: "chat", chatReply, aiModelName: usedModelDisplay });
      }

      // Handle Mode: "correct" (Concise Correction Card Schema)
      const systemInstructionCorrect = `أنت مصحح ومدرس لغات محترف في اللغة (${langName}) لمستوى (${userLevel}).
مهمتك فحص وتصحيح نص المستخدم بدقة مع **الالتزام التام بالإيجاز والاختصار** بدون حشو أو إطالة أو خانات إضافية.

⚠️ تنبيه للتنسيق:
- يمنع كتابة أو إدراج أوسمة HTML مثل <br> أو <p>.
- حافظ على تقسيم الأسطر الطبيعية (\\n) عند الحاجة في (correctedText) و (nativeVersion).

المفاتيح المطلوبة فقط في JSON:
1. score: درجة منطقية من 100 حسب مستوى (${userLevel}).
2. originalText: النص المكتوب الأصلي كما هو.
3. correctedText: النص المصحح الخالي من الأخطاء.
4. hasErrors: boolean (هل توجد أخطاء).
5. corrections: قائمة الأخطاء فقط، كل عنصر يحتوي:
   - originalSegment: الجزء المخطئ
   - correctedSegment: التصحيح الصحيح
   - type: "spelling" أو "grammar" أو "vocabulary" أو "style"
   - reasonAr: ملاحظة مختصرة ومباشرة جداً في سطر واحد توضح السبب بالعربية.
6. nativeVersion: صياغة المتحدث الأصلي الطبيعية والمختصرة.
7. improvedExpressionText: صياغة محسنة وأفصح لنفس المعنى باللغة (${langName}).
8. improvedExpressionExplanationAr: سطر واحد مختصر جداً بالعربية يعلل لماذا استخدام هذه العبارة أفضل وأصح.

أرجع النتيجة بتنسيق JSON حصرياً يحتوي على المفاتيح الثمانية المذكورة أعلاه فقط.`;

      let responseText = "";
      let usedModelDisplay = aiModelName;

      if (isGroqPrimary || !ai) {
        responseText = await callGroqService(systemInstructionCorrect, promptText);
        usedModelDisplay = "Groq Llama 3.3 70B 🚀";
      } else {
        try {
          const response = await callGeminiSafe(modelId, {
            systemInstruction: systemInstructionCorrect,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                score: { type: Type.NUMBER, description: "الدرجة المستحقة للنص من 0 إلى 100" },
                originalText: { type: Type.STRING, description: "النص الأصلي المكتوب" },
                correctedText: { type: Type.STRING, description: "النص الخالي تماماً من الأخطاء" },
                hasErrors: { type: Type.BOOLEAN, description: "هل يحتوي النص على أخطاء؟" },
                corrections: {
                  type: Type.ARRAY,
                  description: "قائمة الأخطاء المكتشفة بإيجاز",
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      originalSegment: { type: Type.STRING, description: "الكلمة أو الجزء المخطئ" },
                      correctedSegment: { type: Type.STRING, description: "التصحيح الصحيح" },
                      type: { type: Type.STRING, description: "نوع الخطأ: spelling أو grammar أو vocabulary أو style" },
                      reasonAr: { type: Type.STRING, description: "ملاحظة مختصرة في سطر واحد بالعربية" }
                    },
                    required: ["originalSegment", "correctedSegment", "type", "reasonAr"]
                  }
                },
                nativeVersion: { type: Type.STRING, description: "صياغة المتحدث الأصلي الطبيعية والمختصرة" },
                improvedExpressionText: { type: Type.STRING, description: "التعبير المحسّن والأصح لنفس الجملة" },
                improvedExpressionExplanationAr: { type: Type.STRING, description: "تعليل مختصر في سطر واحد بالعربية يوضح لماذا هذه العبارة أفضل" }
              },
              required: ["score", "originalText", "correctedText", "hasErrors", "corrections", "nativeVersion", "improvedExpressionText", "improvedExpressionExplanationAr"]
            }
          });
          responseText = response.text || "";
        } catch (geminiErr: any) {
          console.error("Gemini call failed in correction mode:", geminiErr?.message);
          throw geminiErr;
        }
      }

      if (!responseText) {
        throw new Error("لم يتم تلقي استجابة من الذكاء الاصطناعي");
      }

      const analysis = cleanBrTagsFromObj(safeExtractAndParseJSON(responseText, {
        score: 85,
        originalText: promptText,
        correctedText: promptText,
        hasErrors: false,
        corrections: [],
        nativeVersion: promptText,
        improvedExpressionText: promptText,
        improvedExpressionExplanationAr: "صياغة واضحة ومباشرة."
      }));
      return res.json({ success: true, sendMode: "correct", analysis, aiModelName: usedModelDisplay });
    } catch (err: any) {
      console.error("AI Corrector failed:", err);
      const errInfo = formatStrictModelError(err, req.body?.selectedModel || "gemini-3.6-flash");
      return res.status(errInfo.status).json({ error: errInfo.message });
    }
  });

  // API Endpoint: AI Notebook Proofreading & Grammar Correction
  app.post("/api/notes/proofread", express.json(), async (req, res) => {
    try {
      const {
        text = "",
        title = "",
        targetLanguage = "German",
        selectedModel = "gemini-3.6-flash",
        customApiKey,
        geminiApiKey,
        groqApiKey: bodyGroqApiKey
      } = req.body;

      const cleanTitle = typeof title === "string" ? title : "";
      const cleanBody = typeof text === "string" ? text : "";

      if (!cleanTitle.trim() && !cleanBody.trim()) {
        return res.status(400).json({ error: "لا يوجد نص في الصفحة للتدقيق اللغوي" });
      }

      const combinedPromptText = [
        cleanTitle.trim() ? `[TITLE]\n${cleanTitle.trim()}` : "",
        cleanBody.trim() ? `[BODY]\n${cleanBody}` : ""
      ].filter(Boolean).join("\n\n");

      const effectiveGroqKey = bodyGroqApiKey || req.body.groqApiKey || (selectedModel && selectedModel.includes("groq") ? customApiKey : "") || process.env.GROQ_API_KEY || "";
      const effectiveGeminiKey = geminiApiKey || customApiKey || process.env.GEMINI_API_KEY || "";

      // Model resolution
      const reqModel = selectedModel || "gemini-3.6-flash";
      let isGroq = reqModel === "groq-llama-3.3-70b" || reqModel.includes("groq");

      const systemInstruction = `You are a world-class linguistic proofreader, lexicographer, and grammar instructor for the language: ${targetLanguage}.
Your task is to analyze the user's text written in ${targetLanguage} with utmost accuracy and academic rigor.

Find all errors in the text:
1. Grammar mistakes (Grammatik) - verb conjugation, cases (Nominativ, Akkusativ, Dativ, Genitiv), gender / articles (der/die/das), prepositions, adjective endings, missing words.
2. Spelling mistakes (Rechtschreibung) - especially capitalization rules (e.g. in German, all nouns MUST be capitalized like 'das Haus', 'die Schule', 'die Arbeit').
3. Sentence structure / Word order (Satzbau) - subordinate clauses (Nebensätze with conjugated verb at the end), inversion, word position.
4. Punctuation (Kommasetzung) and objective word-choice errors ONLY when a word is genuinely incorrect or ungrammatical in context.

CRITICAL RULES FOR TARGETING AND OMISSION/MISSING WORDS:
⚠️ RULE 0 (STRICT MEANING PRESERVATION — الحفاظ التام على المعنى المقصود):
- NEVER change, replace, or invent a different meaning than what the writer intended. Assume every valid content/time/manner word reflects the writer's true intent.
- When a valid word sounds awkward or ungrammatical ONLY because of its position (e.g., placement relative to negation, a verb, or another clause element), fix the word order by targeting the adjacent misplaced pair ("type": "grammar"), keeping the exact same words and meaning — NEVER swap a valid word for an unrelated word with a different meaning!
- Only use "type": "word-choice" when a word is objectively wrong, false-friend, or nonsensical in context — never for stylistic preference or when the word already expresses the intended meaning accurately.
- Always apply the SMALLEST possible fix that makes the sentence grammatically natural while preserving 100% of the original intent (including reading the entire sentence/clause before deciding).

⚠️ RULE 1 (ABSOLUTELY MANDATORY): NEVER EVER mark or return an entire sentence or clause! Only target the MINIMAL exact word or two words that are wrong. Marking a whole sentence is strictly forbidden.

⚠️ RULE 2 (MISSING WORD IN GRAMMAR - عند نسيان كلمة):
When a word or phrase is missing from a sentence:
- "type": "missing-word"
- "beforeWord": The SINGLE existing word directly to the LEFT of the insertion gap (copied verbatim from the user's text).
- "afterWord": The SINGLE existing word directly to the RIGHT of the insertion gap (copied verbatim), OR "" (empty string) ONLY if the gap is at the very end of the sentence/clause.
- "original": "<beforeWord> <afterWord>" when afterWord is non-empty, or "<beforeWord>" when afterWord is "".
- "replacement": ONLY the new missing word(s) that are NOT yet written in the user's text.

STRICT CONSTRAINTS FOR "missing-word":
- NEVER repeat "beforeWord" or "afterWord" inside "replacement".
- NEVER pick an earlier word as "beforeWord" — always pick the word IMMEDIATELY adjacent to the gap (e.g., for "<W1> <W2> [GAP]", beforeWord MUST be "<W2>", NOT "<W1>").
- Abstract pattern A (gap between two words "<W1> [GAP] <W2>"):
  {"type": "missing-word", "beforeWord": "<W1>", "afterWord": "<W2>", "original": "<W1> <W2>", "replacement": "<MISSING_ONLY>", "context": "<FULL_CLAUSE>"}
- Abstract pattern B (gap after the last word "<W1> <W2> [GAP]"):
  {"type": "missing-word", "beforeWord": "<W2>", "afterWord": "", "original": "<W2>", "replacement": "<MISSING_ONLY>", "context": "<FULL_CLAUSE>"}
- Self-check before responding: Mentally place "replacement" strictly between "beforeWord" and "afterWord" inside the user's actual text. Confirm: (1) zero duplicated words, (2) "beforeWord" is literally the word right before the missing piece described in your "explanation", and (3) it does not shift to an earlier sentence.
- "explanation": A clear, educational explanation in Arabic (باللغة العربية) explaining why the word is missing and the grammar rule.
DO NOT mark the whole sentence! The UI will place a subtle insertion marker strictly at the gap.

⚠️ RULE 3 (FOR SPELLING, GRAMMAR, AND OTHER ERRORS):
- "original": MUST be strictly the single wrong word (or max 2 adjacent wrong words, e.g., when swapping two misplaced words for word order, or merging a word accidentally split by a space like "<PART1> <PART2>" -> "<PART1><PART2>"). Never a whole sentence.
- "replacement": The exact corrected text that will DIRECTLY REPLACE "original" inside the sentence.
- CRITICAL SUBSTITUTION CHECK: Mentally replace "original" with "replacement" inside the sentence. NEVER omit an existing required word (noun, pronoun, object, verb, etc.)! If you need to insert a word before "<W>" instead of deleting "<W>", either use "type": "missing-word" OR set "original": "<W>" and "replacement": "<NEW> <W>" (never "replacement": "<NEW>" alone).
- "explanation": Clear explanation in Arabic (باللغة العربية) explaining why it's wrong and the rule.
- "type": "spelling", "grammar", or "word-choice".

⚠️ RULE 4 (MANDATORY FULL SENTENCE/CLAUSE CONTEXT):
For EVERY error (spelling, grammar, word-choice, or missing-word):
- "context": You MUST copy the FULL sentence or clause verbatim from the user's text (never just a single repeated word when the sentence has multiple words).
This guarantees the UI targets the exact sentence and occurrence even when a word appears more than once.

⚠️ RULE 5 (MANDATORY LANGUAGE — حصراً باللغة العربية):
- The "explanation" field of EVERY single correction (and "summary") MUST be written 100% EXCLUSIVELY in clear, simple Arabic (باللغة العربية فقط).
- NEVER write an explanation in English, German, French, or any other language — even when the user's text is in English or German!
- You may quote the specific target word or short token itself in single quotes (e.g. '<WORD>'), while every explanatory word MUST be Arabic.

⚠️ RULE 6 (TITLE vs BODY FIELDS):
- The user input may contain a [TITLE] section and/or a [BODY] section.
- Proofread [TITLE] carefully for spelling, capitalization, grammar, and missing words — BUT treat it strictly as a document title/heading (do NOT require a trailing period or force a full verb/sentence structure on a nominal title).
- Set "field": "title" for any correction belonging to [TITLE], and "field": "body" for any correction belonging to [BODY].

⚠️ RULE 7 (SEQUENTIAL ONE-PASS PROTOCOL — آلية المرور المتسلسل ومنع التكرار):
- Scan the text strictly sentence by sentence, word by word, from start to end in ONE single pass.
- For each distinct mistake, emit EXACTLY ONE minimal correction — NEVER report the same mistake twice!
- Specifically: NEVER emit both a "missing-word" insertion AND a "grammar"/"word-choice" replacement on an adjacent word that inserts or fixes the same missing word.
  - Missing word between existing words -> emit ONLY one "missing-word" correction.
  - Wrong existing word -> emit ONLY one "spelling", "grammar", or "word-choice" correction.
- All returned corrections MUST cover non-overlapping text positions, ordered from first to last within each field.

If the text is completely correct with no mistakes, return "hasErrors": false, and "corrections": [].
Do NOT flag text that is already grammatically and orthographically correct.`;

      let responseText = "";
      let modelActuallyUsed = reqModel;

      // Strict single-model execution (no fallback switching)
      if (isGroq) {
        if (!effectiveGroqKey) {
          return res.status(400).json({ error: "مفتاح Groq API غير مكوّن. يرجى إضافته في إعدادات التطبيق أو اختيار موديل آخر." });
        }
        try {
          const resGroq = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${effectiveGroqKey}`
            },
            body: JSON.stringify({
              model: "llama-3.3-70b-versatile",
              response_format: { type: "json_object" },
              messages: [
                {
                  role: "system",
                  content: `${systemInstruction}\n\nRespond ONLY with valid JSON with properties: hasErrors (boolean), corrections (array of {field ("title" or "body"), original, replacement, explanation (string STRICTLY in Arabic ONLY), type, beforeWord, afterWord, context}), overallScore (number), summary (string STRICTLY in Arabic ONLY).`
                },
                {
                  role: "user",
                  content: `Please proofread this ${targetLanguage} text and return structured JSON. CRITICAL: every "explanation" and "summary" MUST be written strictly in Arabic (باللغة العربية حصراً):\n\n${combinedPromptText}`
                }
              ],
              temperature: 0.2
            })
          });

          if (!resGroq.ok) {
            const errBody = await resGroq.json().catch(() => ({}));
            const errInfo = formatStrictModelError(errBody?.error?.message || `HTTP ${resGroq.status}`, "Groq Llama 3.3");
            return res.status(errInfo.status).json({ error: errInfo.message });
          }

          const dataGroq = await resGroq.json();
          responseText = (dataGroq?.choices?.[0]?.message?.content || "").trim();
          modelActuallyUsed = "groq-llama-3.3-70b";
        } catch (groqErr: any) {
          const errInfo = formatStrictModelError(groqErr, "Groq Llama 3.3");
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      } else {
        if (!effectiveGeminiKey) {
          return res.status(400).json({ error: "مفتاح Gemini API غير مكوّن. يرجى إضافته في إعدادات التطبيق." });
        }

        const ai = new GoogleGenAI({ apiKey: effectiveGeminiKey });
        const targetGeminiModel = reqModel === "grok-2" ? "gemini-3.6-flash" : reqModel;

        try {
          const result = await ai.models.generateContent({
            model: targetGeminiModel,
            contents: `Please proofread this ${targetLanguage} text and return structured JSON. CRITICAL: every "explanation" and "summary" MUST be written strictly in Arabic (باللغة العربية حصراً):\n\n${combinedPromptText}`,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  hasErrors: { type: Type.BOOLEAN },
                  corrections: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        field: {
                          type: Type.STRING,
                          description: "'title' if the error is inside [TITLE], otherwise 'body'."
                        },
                        original: { type: Type.STRING },
                        replacement: { type: Type.STRING },
                        explanation: {
                          type: Type.STRING,
                          description: "شرح السبب والقاعدة حصراً باللغة العربية الفصحى المبسطة فقط (يُمنع الشرح بالإنجليزية أو أي لغة أخرى)."
                        },
                        type: { type: Type.STRING },
                        beforeWord: { type: Type.STRING },
                        afterWord: { type: Type.STRING },
                        context: { type: Type.STRING }
                      },
                      required: ["field", "original", "replacement", "explanation", "type"]
                    }
                  },
                  overallScore: { type: Type.NUMBER },
                  summary: {
                    type: Type.STRING,
                    description: "ملخص قصير حصراً باللغة العربية فقط."
                  }
                },
                required: ["hasErrors", "corrections", "overallScore", "summary"]
              }
            }
          });

          responseText = result.text || "";
          modelActuallyUsed = targetGeminiModel;
        } catch (err: any) {
          const errInfo = formatStrictModelError(err, targetGeminiModel);
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      }

      if (!responseText) {
        return res.status(502).json({ error: `لم يُرجع الموديل (${modelActuallyUsed}) نتيجة تدقيق صالحة. يرجى اختيار موديل آخر.` });
      }

      const parsed = safeExtractAndParseJSON(responseText, {
        hasErrors: false,
        corrections: [],
        overallScore: 100,
        summary: "النص سليم وخالٍ من الأخطاء"
      });

      // Helper: normalize a word token for punctuation/case-insensitive boundary comparison
      const normToken = (w: string) =>
        (w || "").toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

      // Helper: read next real word token in normText on the same line (skipping inline punctuation like '.')
      const readNextToken = (src: string, fromIdx: number) => {
        let i = fromIdx;
        while (i < src.length && src[i] !== "\n" && !/[\p{L}\p{N}]/u.test(src[i])) i++;
        if (i >= src.length || src[i] === "\n") return null;
        let end = i;
        while (end < src.length && !/\s/.test(src[end])) end++;
        const raw = src.substring(i, end);
        const cleanEndMatch = raw.match(/[^\p{L}\p{N}]+$/u);
        const trimLen = cleanEndMatch ? cleanEndMatch[0].length : 0;
        const wordOnly = trimLen > 0 && trimLen < raw.length ? raw.substring(0, raw.length - trimLen) : raw;
        return {
          token: wordOnly,
          rawToken: raw,
          start: i,
          end: i + wordOnly.length,
          rawEnd: end,
        };
      };

      // Helper: read previous word token in normText ending at or before toIdx
      const readPrevToken = (src: string, toIdx: number) => {
        let end = toIdx;
        while (end > 0 && /\s/.test(src[end - 1])) end--;
        if (end <= 0) return null;
        let start = end;
        while (start > 0 && !/\s/.test(src[start - 1])) start--;
        const raw = src.substring(start, end);
        return {
          token: raw,
          start,
          end,
        };
      };

      // Calculate exact character offsets within title or body text & sanitize missing-word anchors/duplicates
      if (parsed.corrections && Array.isArray(parsed.corrections)) {
        const lastEndByField: Record<"title" | "body", number> = { title: 0, body: 0 };
        const normTitle = cleanTitle.replace(/[\u00A0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g, " ");
        const normBody = cleanBody.replace(/[\u00A0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g, " ");
        const sanitizedCorrections: any[] = [];

        parsed.corrections.forEach((cor: any) => {
          const field: "title" | "body" =
            cor.field === "title" && normTitle.trim() ? "title" : normBody.trim() ? "body" : "title";
          cor.field = field;
          const normText = field === "title" ? normTitle : normBody;
          let lastEnd = lastEndByField[field];
          const orig = (cor.original || "").trim();
          const repRaw = (cor.replacement || "").trim();
          const ctx = (cor.context || "").replace(/[\u00A0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g, " ").trim();
          let bWord = (cor.beforeWord || "").trim();
          let aWord = (cor.afterWord || "").trim();

          // Detect genuine missing-word items ONLY (never hijack regular 2-word grammar/spelling fixes!)
          let isMissing = cor.type === "missing-word";
          if (!isMissing && orig && repRaw) {
            const origWords = orig.split(/\s+/).filter(Boolean);
            const repWords = repRaw.split(/\s+/).filter(Boolean);
            if (
              origWords.length === 2 &&
              repWords.length >= 3 &&
              normToken(origWords[0]) === normToken(repWords[0]) &&
              normToken(origWords[1]) === normToken(repWords[repWords.length - 1])
            ) {
              isMissing = true;
              bWord = origWords[0];
              aWord = origWords[1];
              cor.type = "missing-word";
              cor.replacement = repWords.slice(1, repWords.length - 1).join(" ");
            }
          }

          if (isMissing && orig) {
            const origParts = orig.split(/\s+/).filter(Boolean);
            if (origParts.length >= 2) {
              if (!bWord) bWord = origParts[0];
              if (!aWord) aWord = origParts[origParts.length - 1];
            } else if (origParts.length === 1) {
              if (!bWord) bWord = origParts[0];
            }
          } else if (!isMissing) {
            bWord = "";
            aWord = "";
          }
          cor.beforeWord = bWord;
          cor.afterWord = aWord;

          let matchIdx = -1;
          let matchLen = orig.length;

          // 1. Try to find match via context
          if (ctx) {
            let cIdx = normText.indexOf(ctx, lastEnd);
            if (cIdx === -1) cIdx = normText.indexOf(ctx);
            if (cIdx === -1) {
              const lowerText = normText.toLowerCase();
              const lowerCtx = ctx.toLowerCase();
              cIdx = lowerText.indexOf(lowerCtx, lastEnd);
              if (cIdx === -1) cIdx = lowerText.indexOf(lowerCtx);
            }

            if (cIdx !== -1) {
              const sub = normText.substring(cIdx, cIdx + ctx.length);
              if (isMissing && bWord && aWord) {
                const pairRegex = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${bWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(\\s+)(${aWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?=[^\\p{L}\\p{N}]|$)`, "iu");
                const m = pairRegex.exec(sub);
                if (m) {
                  const bOffset = m[0].indexOf(m[1]);
                  matchIdx = cIdx + m.index + bOffset;
                  matchLen = m[1].length + m[2].length + m[3].length;
                }
              } else if (orig) {
                let oIdx = sub.indexOf(orig);
                if (oIdx === -1) oIdx = sub.toLowerCase().indexOf(orig.toLowerCase());
                if (oIdx !== -1) {
                  matchIdx = cIdx + oIdx;
                  matchLen = orig.length;
                }
              }
            }

            // 1b. Try neighbor-anchored matching if exact context block was not found directly
            if (matchIdx === -1 && orig) {
              const ctxWords = ctx.split(/\s+/).filter(Boolean);
              const origLower = orig.toLowerCase();
              let wIdx = -1;
              for (let w = 0; w < ctxWords.length; w++) {
                const cleanW = ctxWords[w].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").toLowerCase();
                if (cleanW === origLower) {
                  wIdx = w;
                  break;
                }
              }

              if (wIdx !== -1) {
                const prevW = wIdx > 0 ? ctxWords[wIdx - 1].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "") : "";
                const nextW = wIdx < ctxWords.length - 1 ? ctxWords[wIdx + 1].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "") : "";

                const anchorPatterns: { pattern: string; offsetInPattern: number }[] = [];
                if (prevW && nextW) {
                  const p = `${prevW} ${orig} ${nextW}`;
                  anchorPatterns.push({ pattern: p, offsetInPattern: p.indexOf(orig) });
                }
                if (nextW) {
                  const p = `${orig} ${nextW}`;
                  anchorPatterns.push({ pattern: p, offsetInPattern: 0 });
                }
                if (prevW) {
                  const p = `${prevW} ${orig}`;
                  anchorPatterns.push({ pattern: p, offsetInPattern: p.indexOf(orig) });
                }

                for (const anch of anchorPatterns) {
                  const patLower = anch.pattern.toLowerCase();
                  const docLower = normText.toLowerCase();
                  let aIdx = docLower.indexOf(patLower, lastEnd);
                  if (aIdx === -1) aIdx = docLower.indexOf(patLower);
                  if (aIdx !== -1) {
                    matchIdx = aIdx + anch.offsetInPattern;
                    matchLen = orig.length;
                    break;
                  }
                }
              }
            }
          }

          // 2. Candidate scoring if context is provided but exact match wasn't found above
          if (matchIdx === -1 && orig && ctx) {
            const candList: number[] = [];
            const docLower = normText.toLowerCase();
            const origLower = orig.toLowerCase();
            let pos = 0;
            while (pos <= normText.length - orig.length) {
              const idx = docLower.indexOf(origLower, pos);
              if (idx === -1) break;
              // Check word boundary
              const isBoundaryBefore = idx === 0 || !/[\p{L}\p{N}]/u.test(normText[idx - 1]);
              const end = idx + orig.length;
              const isBoundaryAfter = end >= normText.length || !/[\p{L}\p{N}]/u.test(normText[end]);
              if (isBoundaryBefore && isBoundaryAfter) {
                candList.push(idx);
              }
              pos = idx + 1;
            }

            if (candList.length > 0) {
              const ctxWords = ctx
                .toLowerCase()
                .split(/\s+/)
                .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
                .filter((w) => w.length > 1 && w !== origLower);

              let bestCand = -1;
              let bestScore = -1;

              for (const cand of candList) {
                const winStart = Math.max(0, cand - 60);
                const winEnd = Math.min(normText.length, cand + orig.length + 60);
                const winText = normText.substring(winStart, winEnd).toLowerCase();

                let score = 0;
                for (const cw of ctxWords) {
                  if (winText.includes(cw)) score += 15;
                }
                if (cand >= lastEnd) score += 5;

                if (score > bestScore) {
                  bestScore = score;
                  bestCand = cand;
                }
              }

              if (bestCand !== -1 && bestScore > 0) {
                matchIdx = bestCand;
                matchLen = orig.length;
              }
            }
          }

          // 3. Sequential forward search from lastEnd as fallback
          if (matchIdx === -1) {
            if (isMissing && bWord && aWord) {
              const sub = normText.substring(lastEnd);
              const pairRegex = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${bWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(\\s+)(${aWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?=[^\\p{L}\\p{N}]|$)`, "iu");
              const m = pairRegex.exec(sub);
              if (m) {
                const bOffset = m[0].indexOf(m[1]);
                matchIdx = lastEnd + m.index + bOffset;
                matchLen = m[1].length + m[2].length + m[3].length;
              }
            } else if (isMissing && bWord && !aWord) {
              // For trailing omissions (e.g. "Ich heiße Yousef. Ich" missing "bin" after last "Ich"),
              // prefer an occurrence at the end of a clause, line, or document instead of the first occurrence.
              const sub = normText.substring(lastEnd);
              const bRe = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${bWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?=[^\\p{L}\\p{N}]|$)`, "giu");
              let m: RegExpExecArray | null;
              let firstMatch: { idx: number; len: number } | null = null;
              let trailingMatch: { idx: number; len: number } | null = null;
              while ((m = bRe.exec(sub)) !== null) {
                const bOffset = m[0].indexOf(m[1]);
                const idx = lastEnd + m.index + bOffset;
                const len = m[1].length;
                if (!firstMatch) firstMatch = { idx, len };
                const afterSlice = normText.substring(idx + len);
                if (/^\s*(?:$|[.!?…\n])/.test(afterSlice)) {
                  trailingMatch = { idx, len };
                }
              }
              const picked = trailingMatch || firstMatch;
              if (picked) {
                matchIdx = picked.idx;
                matchLen = picked.len;
              }
            } else if (orig) {
              let fwd = normText.indexOf(orig, lastEnd);
              if (fwd === -1) fwd = normText.toLowerCase().indexOf(orig.toLowerCase(), lastEnd);
              if (fwd === -1) {
                fwd = normText.indexOf(orig);
                if (fwd === -1) fwd = normText.toLowerCase().indexOf(orig.toLowerCase());
              }
              if (fwd !== -1) {
                matchIdx = fwd;
                matchLen = orig.length;
              }
            }
          }

          // 3b. If context was short & repeated (e.g. context="Ich" on "Ich heiße Yousef. Ich"),
          // prefer the clause/line-end match for trailing omissions (afterWord === "")
          if (isMissing && bWord && !aWord && matchIdx !== -1) {
            const afterCur = normText.substring(matchIdx + matchLen);
            if (!/^\s*(?:$|[.!?…\n])/.test(afterCur)) {
              const bRe = new RegExp(`(?:^|[^\\p{L}\\p{N}])(${bWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(?=[^\\p{L}\\p{N}]|$)`, "giu");
              let m: RegExpExecArray | null;
              let bestTrailing: { idx: number; len: number } | null = null;
              while ((m = bRe.exec(normText)) !== null) {
                const bOffset = m[0].indexOf(m[1]);
                const idx = m.index + bOffset;
                const len = m[1].length;
                if (idx >= lastEnd && /^\s*(?:$|[.!?…\n])/.test(normText.substring(idx + len))) {
                  bestTrailing = { idx, len };
                }
              }
              if (bestTrailing) {
                matchIdx = bestTrailing.idx;
                matchLen = bestTrailing.len;
              }
            }
          }

          // Document-aware sanitizer for missing-word corrections:
          // Eliminates echoed anchor words & shifts caret forward when AI accidentally placed an
          // already-present word at the start of "replacement" (e.g. "Yousef. ^ Ich" + "Ich bin" -> "Ich ^" + "bin")
          if (isMissing && matchIdx !== -1) {
            let repTokens = (cor.replacement || "").trim().split(/\s+/).filter(Boolean);
            let beforeToken = readPrevToken(normText, matchIdx + (bWord ? bWord.length : 0));
            let afterAnchorIdx = matchIdx + matchLen;
            // For missing-word pairs matched as "beforeWord space afterWord", determine exact caret spot
            let caretIdx = matchIdx;
            if (bWord && aWord) {
              const matchedSlice = normText.substring(matchIdx, matchIdx + matchLen);
              const pairRe = new RegExp(
                `^(${bWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})(\\s+)(${aWord.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})$`,
                "iu"
              );
              const pm = pairRe.exec(matchedSlice);
              if (pm) {
                beforeToken = { token: pm[1], start: matchIdx, end: matchIdx + pm[1].length };
                caretIdx = matchIdx + pm[1].length;
                afterAnchorIdx = matchIdx + pm[1].length + pm[2].length;
              } else {
                beforeToken = readPrevToken(normText, matchIdx + bWord.length);
                caretIdx = matchIdx + bWord.length;
                afterAnchorIdx = caretIdx;
              }
            } else if (bWord) {
              beforeToken = { token: normText.substring(matchIdx, matchIdx + matchLen), start: matchIdx, end: matchIdx + matchLen };
              caretIdx = matchIdx + matchLen;
              afterAnchorIdx = caretIdx;
            } else if (aWord) {
              beforeToken = readPrevToken(normText, matchIdx);
              caretIdx = matchIdx;
              afterAnchorIdx = matchIdx;
            }

            // 1. Strip any leading token(s) echoing beforeWord
            while (
              repTokens.length > 0 &&
              beforeToken &&
              normToken(repTokens[0]) &&
              normToken(repTokens[0]) === normToken(beforeToken.token)
            ) {
              repTokens.shift();
            }

            // 1b. If replacement echoes '<prevPrev> <before+next>' across a space-split word,
            // strip the echoed words and advance the caret past the second fragment instead of duplicating text.
            const prevPrevToken = beforeToken ? readPrevToken(normText, beforeToken.start) : null;
            const nextTokInitial = readNextToken(normText, afterAnchorIdx);
            if (
              prevPrevToken &&
              beforeToken &&
              nextTokInitial &&
              repTokens.length >= 2 &&
              normToken(repTokens[0]) === normToken(prevPrevToken.token) &&
              normToken(repTokens[1]) === normToken(beforeToken.token + nextTokInitial.token)
            ) {
              repTokens = repTokens.slice(2);
              beforeToken = { token: nextTokInitial.token, start: nextTokInitial.start, end: nextTokInitial.end };
              caretIdx = nextTokInitial.end;
              afterAnchorIdx = nextTokInitial.end;
              if (repTokens.length === 0) return;
            }

            // 2. Shift anchor FORWARD if replacement STARTS with the actual next word in the document!
            let nextTok = readNextToken(normText, afterAnchorIdx);
            while (
              repTokens.length >= 2 &&
              nextTok &&
              normToken(repTokens[0]) &&
              normToken(repTokens[0]) === normToken(nextTok.token)
            ) {
              repTokens.shift();
              beforeToken = { token: nextTok.token, start: nextTok.start, end: nextTok.end };
              caretIdx = nextTok.end;
              afterAnchorIdx = nextTok.end;
              nextTok = readNextToken(normText, afterAnchorIdx);
            }

            // 3. Strip any trailing token(s) echoing the actual next word in the document
            while (
              repTokens.length > 0 &&
              nextTok &&
              normToken(repTokens[repTokens.length - 1]) &&
              normToken(repTokens[repTokens.length - 1]) === normToken(nextTok.token)
            ) {
              repTokens.pop();
            }

            // Drop empty/redundant missing-word items
            if (repTokens.length === 0) {
              return;
            }

            const finalBefore = beforeToken?.token || "";
            // Only keep afterWord if we matched inside the same line/clause without newline jump
            const textBetween = nextTok ? normText.substring(caretIdx, nextTok.start) : "";
            const hasNewlineBetween = textBetween.includes("\n");
            const finalAfter = !hasNewlineBetween && nextTok && aWord && normToken(nextTok.token) === normToken(aWord)
              ? nextTok.token
              : !hasNewlineBetween && nextTok && !aWord && repTokens.length > 0 && !/^[.,!?;:]/.test(normText.substring(caretIdx).trimStart())
              ? (cor.afterWord ? nextTok.token : "")
              : "";

            cor.beforeWord = finalBefore;
            cor.afterWord = finalAfter;
            cor.original = finalAfter ? `${finalBefore} ${finalAfter}`.trim() : finalBefore;
            cor.replacement = repTokens.join(" ");

            // Recompute exact matchIdx & matchLen for the finalized anchor
            if (beforeToken && finalAfter && nextTok) {
              matchIdx = beforeToken.start;
              matchLen = nextTok.end - beforeToken.start;
            } else if (beforeToken) {
              matchIdx = beforeToken.start;
              matchLen = beforeToken.end - beforeToken.start;
            } else if (nextTok) {
              matchIdx = nextTok.start;
              matchLen = nextTok.end - nextTok.start;
            }
          }

          // Language-agnostic safety net: if a 1-word substitution accidentally dropped the original word
          // while the AI's own explanation literally quotes "<replacement> <original>" (e.g. "auf dich" with orig="dich", rep="auf"),
          // convert it safely to a missing-word insertion or full "<replacement> <original>" so existing text is NEVER deleted.
          if (
            !isMissing &&
            orig &&
            repRaw &&
            !/\s/.test(orig) &&
            !/\s/.test(repRaw) &&
            normToken(orig) !== normToken(repRaw) &&
            cor.explanation
          ) {
            const exp = String(cor.explanation);
            const escapedRep = repRaw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const escapedOrig = orig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const insertBeforeRe = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapedRep}\\s+${escapedOrig}(?=[^\\p{L}\\p{N}]|$)`, "iu");
            const insertAfterRe = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapedOrig}\\s+${escapedRep}(?=[^\\p{L}\\p{N}]|$)`, "iu");
            if (insertBeforeRe.test(exp)) {
              cor.replacement = `${repRaw} ${orig}`;
            } else if (insertAfterRe.test(exp)) {
              cor.replacement = `${orig} ${repRaw}`;
            }
          }

          if (matchIdx !== -1) {
            cor.startIndex = matchIdx;
            cor.endIndex = matchIdx + matchLen;
            lastEndByField[field] = matchIdx + matchLen;
          }
          sanitizedCorrections.push(cor);
        });

        // Deterministic deduplication: never allow two corrections to overlap or fix the same mistake twice
        const getInsertedTokens = (c: any) => {
          const rep = String(c.replacement || "").toLowerCase().split(/\s+/).map(normToken).filter(Boolean);
          if (c.type === "missing-word") return rep;
          const origSet = new Set(String(c.original || "").toLowerCase().split(/\s+/).map(normToken).filter(Boolean));
          return rep.filter((t) => !origSet.has(t));
        };

        const overlaps = (a: any, b: any) => {
          if (a.field !== b.field) return false;
          if (typeof a.startIndex !== "number" || typeof a.endIndex !== "number") return false;
          if (typeof b.startIndex !== "number" || typeof b.endIndex !== "number") return false;
          return Math.max(a.startIndex, b.startIndex) < Math.min(a.endIndex, b.endIndex);
        };

        // Pass A: Prefer missing-word over redundant adjacent substitution introducing the exact same token(s)
        const deduped: any[] = [];
        const sorted = [...sanitizedCorrections].sort((a, b) => {
          if (a.field !== b.field) return a.field === "title" ? -1 : 1;
          // Prioritize missing-word first when positions overlap
          const aPos = typeof a.startIndex === "number" ? a.startIndex : Number.MAX_SAFE_INTEGER;
          const bPos = typeof b.startIndex === "number" ? b.startIndex : Number.MAX_SAFE_INTEGER;
          if (a.type === "missing-word" && b.type !== "missing-word" && Math.abs(aPos - bPos) <= 25) return -1;
          if (b.type === "missing-word" && a.type !== "missing-word" && Math.abs(aPos - bPos) <= 25) return 1;
          return aPos - bPos;
        });

        for (const cand of sorted) {
          const candIns = getInsertedTokens(cand);
          const isDup = deduped.some((kept) => {
            if (kept.field !== cand.field) return false;

            // 1. Exact duplicate same word + same replacement
            if (
              normToken(kept.original) === normToken(cand.original) &&
              normToken(kept.replacement) === normToken(cand.replacement) &&
              Math.abs((kept.startIndex ?? 0) - (cand.startIndex ?? 0)) <= 20
            ) {
              return true;
            }

            // 2. Overlapping character range -> keep the already accepted (higher-priority) fix
            if (overlaps(kept, cand)) return true;

            // 3. Adjacent redundant fix: kept is missing-word inserting token T and cand is right next to it inserting same token T
            if (
              kept.type === "missing-word" &&
              cand.type !== "missing-word" &&
              typeof kept.endIndex === "number" &&
              typeof cand.startIndex === "number" &&
              cand.startIndex >= kept.startIndex - 20 &&
              cand.startIndex <= kept.endIndex + 20
            ) {
              const keptIns = getInsertedTokens(kept);
              if (keptIns.length > 0 && candIns.some((t) => keptIns.includes(t))) {
                return true;
              }
            }

            return false;
          });

          if (!isDup) deduped.push(cand);
        }

        // Restore strict ascending reading order (title first, then body)
        deduped.sort((a, b) => {
          if (a.field !== b.field) return a.field === "title" ? -1 : 1;
          return (a.startIndex ?? Number.MAX_SAFE_INTEGER) - (b.startIndex ?? Number.MAX_SAFE_INTEGER);
        });

        parsed.corrections = deduped;
        parsed.hasErrors = deduped.length > 0;
      }

      return res.json({ success: true, ...parsed, modelUsed: modelActuallyUsed });
    } catch (err: any) {
      console.error("Notes proofread endpoint failed:", err);
      return res.status(500).json({ error: err.message || "حدث خطأ أثناء تدقيق النص بالذكاء الاصطناعي" });
    }
  });

  // API Endpoint: Create a flashcard from quoted text via AI
  app.post("/api/ai/make-card-from-text", express.json(), async (req, res) => {
    try {
      const {
        quotedText,
        targetLanguage = "German",
        customApiKey,
        geminiApiKey,
        groqApiKey,
        model
      } = req.body;

      if (!quotedText || !quotedText.trim()) {
        return res.status(400).json({ error: "النص المنصص مطلوب لإنشاء البطاقة." });
      }

      const effectiveGeminiKey = geminiApiKey || customApiKey || process.env.GEMINI_API_KEY || "";
      const effectiveGroqKey = groqApiKey || process.env.GROQ_API_KEY || "";

      const cleanQuote = quotedText.trim().replace(/^["'«„“`]+|["'»”`]+$/g, "");
      const langName = targetLanguage || "الألمانية";

      const systemInstruction = `أنت معلم لغات خبير ومتخصص في بناء بطاقات استذكار تعليمية فائقة الدقة (Flashcards).
مهمتك تحليل النص المنصص المقتبس التالي والمقدم من المستخدم:
"${cleanQuote}"

اللغة المستهدفة للنص: ${langName}.

يرجى تحليله بدقة وإنشاء بطاقة استذكار تعليمية واحدة متكاملة في صيغة JSON تحتوي على الحقول التالية:
1. "frontText": الكلمة أو العبارة أو الجملة باللغة المستهدفة (${langName}). إذا كان اسماً مفرداً فاكتبه مجرداً من أداة التعريف (مثال: "Tisch" وليس "der Tisch"). أما إذا كان جملة كاملة (مثال: "Das Auto ist groß" أو "Die Kinder spielen") فاترك الجملة كاملة بأداتها الطبيعية!
2. "backText": الترجمة العربية الدقيقة والمبسطة للكلمة أو الجملة (مثال: "طاولة" أو "كتاب" أو "السيارة كبيرة").
3. "translationHint": وصف بسيط وموجز جداً باللغة العربية يشرح المعنى أو سياق استخدام الجملة أو نوع الكلمة (مثال: "اسم مذكر في الألمانية يشير للطاولة").
4. "isArticleMode": boolean (ضع true فقط وحصراً إذا كان النص اسماً مفرداً في الألمانية له أداة تعريف مثل der/die/das، أما إذا كان جملة كاملة أو عبارة فضع دائماً false).
5. "correctArticle": إذا كان اسماً ألمانياً، حدد الأداة وفق البروتوكول: "der" للمذكر، "die" للمؤنث، "das" للمحايد، و "die-plural" للأسماء التي هي بحد ذاتها جمع فقط (إذا كان الاسم مفرداً فتبقى أداته المفردة دائماً حتى لو كان له صيغة جمع). أما إذا كان جملة أو تعبيراً، فاجعل correctArticle دائماً نصاً فارغاً ""!
6. "isPluralMode": boolean (ضع true إذا كان اسماً وله صيغة جمع معروفة، وإلا false).
7. "pluralText": الكلمة بصيغة الجمع مجردة تماماً بدون أداة (مثال: "Tische" وليس "die Tische") وإلا "".
8. "imageSearchQuery": عبارة بحث إنجليزية قصيرة ودقيقة جداً تمثل المفهوم بصرياً لجلب صورة توضيحية مطابقة (مثال: "wooden office desk table" لـ "Tisch").`;

      let generatedCardData: any = null;

      const reqModel = model || "gemini-2.5-flash";
      const isGroqPrimary = reqModel === "groq-llama-3.3-70b" || reqModel === "groq";
      const geminiModel = reqModel.includes("grok") ? "gemini-3.6-flash" : reqModel;

      // Strict single-model execution (no hidden fallbacks)
      if (isGroqPrimary) {
        if (!effectiveGroqKey) {
          return res.status(400).json({ error: "مفتاح Groq API غير مكوّن. يرجى إضافته في الإعدادات أو اختيار موديل آخر." });
        }
        try {
          const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${effectiveGroqKey}`
            },
            body: JSON.stringify({
              model: "llama-3.3-70b-versatile",
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: systemInstruction + "\n\nأرجع كائن JSON فقط بدون أي نص إضافي." },
                { role: "user", content: `أنشئ بطاقة تعليمية للنص: "${cleanQuote}"` }
              ],
              temperature: 0.2
            })
          });

          if (!response.ok) {
            const errBody = await response.json().catch(() => ({}));
            const errInfo = formatStrictModelError(errBody?.error?.message || `HTTP ${response.status}`, "Groq Llama 3.3");
            return res.status(errInfo.status).json({ error: errInfo.message });
          }

          const chatResult = await response.json();
          const responseText = chatResult?.choices?.[0]?.message?.content || "";
          if (responseText.trim()) {
            generatedCardData = safeExtractAndParseJSON(responseText, null);
          }
        } catch (groqErr: any) {
          const errInfo = formatStrictModelError(groqErr, "Groq Llama 3.3");
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      } else {
        if (!effectiveGeminiKey) {
          return res.status(400).json({ error: "مفتاح Gemini API غير مكوّن. يرجى إضافته في الإعدادات." });
        }
        try {
          const ai = new GoogleGenAI({ apiKey: effectiveGeminiKey });
          const response = await ai.models.generateContent({
            model: geminiModel,
            contents: `أنشئ بطاقة تعليمية واحدة للنص التالي: "${cleanQuote}"`,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  frontText: { type: Type.STRING },
                  backText: { type: Type.STRING },
                  translationHint: { type: Type.STRING },
                  isArticleMode: { type: Type.BOOLEAN },
                  correctArticle: { type: Type.STRING },
                  isPluralMode: { type: Type.BOOLEAN },
                  pluralText: { type: Type.STRING },
                  imageSearchQuery: { type: Type.STRING }
                },
                required: ["frontText", "backText", "translationHint", "isArticleMode", "correctArticle", "isPluralMode", "pluralText", "imageSearchQuery"]
              }
            }
          });

          if (response.text) {
            generatedCardData = safeExtractAndParseJSON(response.text, null);
          }
        } catch (gemErr: any) {
          const errInfo = formatStrictModelError(gemErr, geminiModel);
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      }

      if (!generatedCardData) {
        return res.status(502).json({
          error: `تعذر إنشاء البطاقة عبر الموديل (${isGroqPrimary ? "Groq Llama 3.3" : geminiModel}). يرجى اختيار موديل آخر أو إعادة المحاولة.`
        });
      }

      generatedCardData = sanitizeCardArticleAndPlural(generatedCardData);

      // Automatically search for matching image using multi-tier image search fallbacks
      let imageCandidates: string[] = [];
      let frontImageUrl: string | undefined = undefined;

      const queryForImage = generatedCardData.imageSearchQuery || cleanQuote;
      try {
        const imgResult = await fetchSingleImageWithFallbacks(queryForImage, 1);
        if (imgResult.imageUrl) {
          frontImageUrl = imgResult.imageUrl;
          imageCandidates = imgResult.candidateUrls;
        }
      } catch (imgErr) {
        console.warn("Image search failed for card:", imgErr);
      }

      const card = {
        frontText: generatedCardData.frontText || cleanQuote,
        frontLang: langName === "German" || langName === "الألمانية" ? "de" : "en",
        backText: generatedCardData.backText || cleanQuote,
        backLang: "ar",
        translationHint: generatedCardData.translationHint || "",
        isArticleMode: !!generatedCardData.isArticleMode,
        correctArticle: generatedCardData.correctArticle || "",
        isPluralMode: !!generatedCardData.isPluralMode,
        pluralText: generatedCardData.pluralText || "",
        frontImage: frontImageUrl,
        autoImageCandidates: imageCandidates.length > 0 ? imageCandidates : undefined,
        imageSearchQuery: queryForImage,
        difficulty: "medium"
      };

      return res.json({ success: true, card });
    } catch (err: any) {
      console.error("Make card from text endpoint error:", err);
      return res.status(500).json({ error: err.message || "فشل إنشاء البطاقة" });
    }
  });

  // API Endpoint: Suggest 2-3 natural reply options when user pauses/needs inspiration
  app.post("/api/ai/suggest-replies", express.json(), async (req, res) => {
    try {
      const {
        targetLanguage = "German",
        targetLevel = "B1",
        chatHistory = [],
        chatType = "free",
        exerciseContext = "",
        exerciseVariables = "",
        exerciseChecklist = [],
        selectedPersona,
        model,
        geminiApiKey,
        groqApiKey,
        customApiKey
      } = req.body || {};

      const effectiveGeminiKey = geminiApiKey || customApiKey || process.env.GEMINI_API_KEY || "";
      const effectiveGroqKey = groqApiKey || process.env.GROQ_API_KEY || "";

      const recentLines = Array.isArray(chatHistory)
        ? chatHistory
            .slice(-10)
            .map((m: any) => `${m.role === "user" ? "المستخدم" : (m.speaker || "الشخصية")}: ${m.text}`)
            .join("\n")
        : "";

      const pendingSteps = Array.isArray(exerciseChecklist)
        ? exerciseChecklist
            .filter((s: any) => !s?.isCompleted)
            .slice(0, 2)
            .map((s: any) => s?.title)
            .filter(Boolean)
        : [];

      const personaHint = selectedPersona?.name
        ? `الشخصية المحاورة: ${selectedPersona.name}${selectedPersona.job ? ` (${selectedPersona.job})` : ""}${selectedPersona.toneStyle ? `، الأسلوب: ${selectedPersona.toneStyle}` : ""}`
        : "";

      const contextBlock = [
        `اللغة المستهدفة: ${targetLanguage} (مستوى ${targetLevel}).`,
        personaHint,
        chatType === "exercise" && exerciseContext ? `سيناريو التمرين: ${exerciseContext}` : "",
        chatType === "exercise" && exerciseVariables ? `متغيرات وتفاصيل إضافية: ${exerciseVariables}` : "",
        pendingSteps.length > 0 ? `الخطوات التالية المطلوب إنجازها في التمرين: ${pendingSteps.join(" | ")}` : "",
        recentLines ? `آخر رسائل الحوار:\n${recentLines}` : "لا توجد رسائل سابقة بعد — اقترح افتتاحيات طبيعية لبداية المحادثة."
      ]
        .filter(Boolean)
        .join("\n");

      const systemInstruction = `أنت مساعد لغوي ذكي يساعد المتعلم عندما يتوقف أثناء محادثة حية ولا يعرف بماذا يرد.
المطلوب: اقترح بالضبط 3 ردود طبيعية ومباشرة يمكن للمتعلم إرسالها الآن باللغة المستهدفة (${targetLanguage}) بما يتناسب تماماً مع سياق الحوار ومستواه (${targetLevel}).

الشروط الصارمة:
1. الردود قصيرة وواقعية كما يتحدث أهل اللغة يومياً (جملة أو جملتان على الأكثر، بدون شرح أو مقدمات داخل الرد).
2. تنوّع بين 3 مستويات عملية:
   - الأول: "بسيط" (سهل ومباشر)
   - الثاني: "طبيعي" (صياغة يومية شائعة جداً)
   - الثالث: "متقدم" (أكثر لباقة أو تعبيراً طبيعياً)
3. كل اقتراح يحتوي على:
   - "text": الجملة باللغة المستهدفة فقط (${targetLanguage})
   - "translationAr": ترجمة عربية موجزة وواضحة للمعنى
   - "toneLabel": كلمة واحدة بالعربية ("بسيط" أو "طبيعي" أو "متقدم")
أعد النتيجة كـ JSON فقط.`;

      const reqModel = model || "gemini-3.5-flash-lite";
      const isGroqPrimary = reqModel === "groq-llama-3.3-70b" || reqModel === "groq";
      const geminiModel = reqModel.includes("grok") ? "gemini-3.5-flash-lite" : reqModel;

      let parsed: any = null;

      if (isGroqPrimary) {
        if (!effectiveGroqKey) {
          return res.status(400).json({ error: "مفتاح Groq API غير مكوّن. يرجى إضافته في الإعدادات أو اختيار نموذج آخر." });
        }
        try {
          const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${effectiveGroqKey}`
            },
            body: JSON.stringify({
              model: "llama-3.3-70b-versatile",
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: systemInstruction + '\n\nالصيغة المطلوبة: {"suggestions":[{"text":"...","translationAr":"...","toneLabel":"بسيط"}]}' },
                { role: "user", content: contextBlock }
              ],
              temperature: 0.7
            })
          });

          if (!response.ok) {
            const errBody = await response.json().catch(() => ({}));
            const errInfo = formatStrictModelError(errBody?.error?.message || `HTTP ${response.status}`, "Groq Llama 3.3");
            return res.status(errInfo.status).json({ error: errInfo.message });
          }

          const chatResult = await response.json();
          const responseText = chatResult?.choices?.[0]?.message?.content || "";
          if (responseText.trim()) {
            parsed = safeExtractAndParseJSON(responseText, null);
          }
        } catch (groqErr: any) {
          const errInfo = formatStrictModelError(groqErr, "Groq Llama 3.3");
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      } else {
        if (!effectiveGeminiKey) {
          return res.status(400).json({ error: "مفتاح Gemini API غير مكوّن. يرجى إضافته في الإعدادات." });
        }
        try {
          const ai = new GoogleGenAI({ apiKey: effectiveGeminiKey });
          const response = await ai.models.generateContent({
            model: geminiModel,
            contents: contextBlock,
            config: {
              systemInstruction,
              temperature: 0.7,
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  suggestions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        text: { type: Type.STRING },
                        translationAr: { type: Type.STRING },
                        toneLabel: { type: Type.STRING }
                      },
                      required: ["text", "translationAr", "toneLabel"]
                    }
                  }
                },
                required: ["suggestions"]
              }
            }
          });

          if (response.text) {
            parsed = safeExtractAndParseJSON(response.text, null);
          }
        } catch (gemErr: any) {
          const errInfo = formatStrictModelError(gemErr, geminiModel);
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      }

      const suggestions = Array.isArray(parsed?.suggestions)
        ? parsed.suggestions
            .filter((s: any) => s && typeof s.text === "string" && s.text.trim())
            .slice(0, 3)
            .map((s: any) => ({
              text: s.text.trim(),
              translationAr: (s.translationAr || "").trim(),
              toneLabel: (s.toneLabel || "طبيعي").trim()
            }))
        : [];

      if (suggestions.length === 0) {
        return res.status(502).json({ error: "تعذر توليد اقتراحات الرد حالياً، حاول مرة أخرى." });
      }

      return res.json({
        success: true,
        suggestions,
        modelUsed: isGroqPrimary ? "groq-llama-3.3-70b" : geminiModel
      });
    } catch (err: any) {
      console.error("Suggest replies endpoint error:", err);
      return res.status(500).json({ error: err.message || "فشل توليد اقتراحات الرد" });
    }
  });

  // API Endpoint: Generate Dynamic Exercise & Roleplay Personas via AI
  app.post("/api/ai/generate-exercise-personas", async (req, res) => {
    try {
      const {
        exerciseContext,
        exerciseVariables,
        targetLanguage,
        userLevel = "B1.1",
        customApiKey,
        geminiApiKey,
        groqApiKey,
        model,
        selectedModel
      } = req.body;

      if (!exerciseContext || !exerciseContext.trim()) {
        return res.status(400).json({ error: "يرجى إدخال سياق التمرين المطلوب لتوليد الشخصيات." });
      }

      const effectiveGeminiKey = geminiApiKey || customApiKey || process.env.GEMINI_API_KEY || "";
      const effectiveGroqKey = groqApiKey || process.env.GROQ_API_KEY || "";

      let aiClient: GoogleGenAI | null = null;
      if (effectiveGeminiKey) {
        aiClient = new GoogleGenAI({ apiKey: effectiveGeminiKey });
      }

      const langName = targetLanguage || "الإنجليزية";

      const systemPrompt = `أنت مصمم سيناريوهات وتمرينات محاكاة لغوية وتفاعلية باللغة (${langName}).
مهمتك تحليل سياق التمرين والمتغيرات والشروط المدخلة، وتوليد سيناريو تمرين متكامل وشخصيات ذكية مخصصة لهذا الموقف تحديداً، بالإضافة إلى لائحة تتبع أهداف وخطوات التمرين (Checklist).

سياق التمرين: "${exerciseContext}"
المتغيرات والشروط الخاصة المطلوب تغطيتها كلياً: "${exerciseVariables || "لا توجد شروط خاصة"}"
اللغة المستهدفة: ${langName}
مستوى المستخدم: ${userLevel}

🚨 **قواعد حازمة لمنع تكرار الأسماء وتوليد أسماء وصور منوعة وواقعية (Strict Name Variety & Persona Customization)**:
- 🚫 **تغيير وتنوع الأسماء إجباري 100%**: يُمنع منعاً باتاً ومطلقاً استخدام اسم "Lukas" أو "لوكاس" أو تكرار أسماء نمطية معادة في كل تمرين!
- ✨ **التنوع الابتكاري التام**: استنبط أسماء متنوعة ومميزة تناسب ثقافة البلد واللغة المستهدفة (${langName}) والسياق المترابط (مثل: Mateo, Elena, Sarah, Herr Weber, Pierre, Clara, Marco, Sofia, Antonio, David, Emma, Liam, Thomas, Charlotte, Frau Berger, etc.).
- 🎭 **إذا كان سياق التمرين يتضمن عدة أطراف أو أدوار**: ولد من 2 إلى 4 شخصيات مختلفة تناسب المواقف والتفاعل المتبادل (مثال: موظف الاستقبال + مدير الفندق + زميل العمل).

يرجى إرجاع نتيجة JSON تتضمن التالي:
1. exerciseTitle: عنوان جذاب ومختصر للتمرين باللغة العربية مع إيموجي (مثال: "🏨 حجز غرفة في فندق فخم").
2. userRole: وصف واضح ومختصر لدور المستخدم باللغة العربية (مثال: "نزيل يرغب في استئجار غرفة مطلة على البحر لمدة 3 أيام").
3. personas: مصفوفة تحتوي من 1 إلى 4 من الشخصيات التفاعلية المولدة خصيصاً لهذا السيناريو.
   لكل شخصية:
   - id: معرف فريد مثل "ex-persona-1"
   - name: اسم الشخصية باللغة المستهدفة مع اسمها المعرب بين قوسين (مثال: "Pierre (بيير)" أو "Elena (إلينا)")
   - job: وظيفتها أو دورها باللغة العربية (مثال: "موظف استقبال الفندق")
   - avatar: رمز تعبيري إيموجي مميز ومعبر جداً عن الدور (مثل: "🏨" أو "👨‍🍳" أو "👨‍💼" أو "👩‍⚕️" أو "👮‍♂️")
   - gender: جنس الشخصية حصراً إما "male" أو "female"
   - imageSearchQuery: عبارة بحث ذكية ودقيقة باللغة الإنجليزية لوصف وجه أو صور البورتريه الخاصة بالشخصية لاستخدامها في إيجاد صورة حقيقية بدلاً من الإيموجي (مثال: "friendly professional female hotel receptionist portrait photography face avatar" أو "german male doctor portrait photography, professional face")
   - origin: البلد أو المدينة (مثال: "ميونخ، ألمانيا")
   - toneStyle: أسلوب ونبرة الكلام باللغة العربية (مثال: "رسمي، مهذب، سريع الاستجابة ومرحب")
   - backgroundTopics: المواضيع والمجالات التي تجيدها هذه الشخصية في السيناريو
   - relationship: صلة القرابة أو نوع العلاقة بالمستخدم باللغة العربية (مثال: "مقدم الخدمة في الفندق")
   - roleDescriptionAr: شرح دقيق ومبسط باللغة العربية لدور الشخصية وكيف ستوجه الحوار وتتفاعل مع المستخدم في التمرين.
4. checklist: مصفوفة متسلسلة تضمن التغطية الشاملة والكاملة (100% Coverage) لكل المتغيرات والشروط المدخلة في سياق التمرين.
   🚨 **قاعدة حاسمة وتتابع إجباري لخطوات اللائحة (Step Sequence Rules)**:
   - **الخطوة الأولى (Step 1)** في اللائحة **يجب دوماً ولزاماً** أن تكون خاصة بـ **الشخصية / الذكاء الاصطناعي** (مثل: اسم موظف الاستقبال أو الطبيب) لأن الذكاء الاصطناعي هو من يفتتح المحادثة تلقائياً بالتحية والسؤال الأول!
   - **الخطوة الثانية (Step 2)** تكون خاصة بـ **المستخدم (أنت)** للإجابة على سؤال الشخصية وتلبية الشروط.
   - تتناوب الخطوات بعد ذلك بين الشخصية والمستخدم بالتتابع.
   - لكل خطوة:
     * id: معرف فريد مثل "step-1"
     * speakerName: اسم المتحدث لهذه الخطوة باللغة العربية (الخطوة الأولى دوماً للشخصية مثل "ماركوس (موظف الاستقبال)"، والخطوة الثانية للمستخدم مثل "المستخدم (أنت)")
     * objective: المعنى الجوهري أو الهدف المطلوب قوله/استيفاؤه باللغة العربية بأسلوب مرن
     * isCompleted: false (تبدأ دائماً بـ false)`;

      let responseText = "";
      let usedModelName = model || selectedModel || "gemini-3.6-flash";
      const modelWarnings: string[] = [];

      if ((usedModelName.includes("groq") || usedModelName === "grok-2") && effectiveGroqKey) {
        try {
          const resGroq = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${effectiveGroqKey}`
            },
            body: JSON.stringify({
              model: "llama-3.3-70b-versatile",
              response_format: { type: "json_object" },
              messages: [
                { role: "system", content: systemPrompt },
                { role: "user", content: "قم بتوليد الشخصيات واللائحة وتنسيقها بصيغة JSON حصراً بحسب النمط المحدد في التعليمات." }
              ],
              temperature: 0.3
            })
          });
          if (resGroq.ok) {
            const dataGroq = await resGroq.json();
            responseText = dataGroq?.choices?.[0]?.message?.content || "";
            if (responseText) usedModelName = "groq-llama-3.3-70b";
          } else {
            const errTxt = await resGroq.text();
            const errInfo = formatStrictModelError(errTxt || `HTTP ${resGroq.status}`, "Groq Llama 3.3");
            return res.status(errInfo.status).json({ error: errInfo.message });
          }
        } catch (groqErr: any) {
          const errInfo = formatStrictModelError(groqErr, "Groq Llama 3.3");
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      } else {
        if (!aiClient) {
          return res.status(400).json({ error: "مفتاح Gemini API غير مكوّن. يرجى إضافته في إعدادات التطبيق." });
        }
        const targetGeminiModel = usedModelName === "grok-2" ? "gemini-3.6-flash" : usedModelName;
        try {
          const response = await aiClient.models.generateContent({
            model: targetGeminiModel,
            contents: systemPrompt,
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  exerciseTitle: { type: Type.STRING, description: "عنوان التمرين باللغة العربية" },
                  userRole: { type: Type.STRING, description: "وصف دور المستخدم في السيناريو" },
                  personas: {
                    type: Type.ARRAY,
                    description: "الشخصيات التفاعلية المولدّة للسيناريو",
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        name: { type: Type.STRING, description: "اسم الشخصية" },
                        job: { type: Type.STRING, description: "وظيفة الشخصية" },
                        avatar: { type: Type.STRING, description: "الإيموجي الرمز التعبيري للشخصية" },
                        gender: { type: Type.STRING, description: "جنس الشخصية: male أو female" },
                        imageSearchQuery: { type: Type.STRING, description: "عبارة البحث بالإنجليزية لجلب صورة البورتريه للشخصية" },
                        origin: { type: Type.STRING },
                        toneStyle: { type: Type.STRING },
                        backgroundTopics: { type: Type.STRING },
                        relationship: { type: Type.STRING },
                        roleDescriptionAr: { type: Type.STRING, description: "شرح دور الشخصية بالعربية" }
                      },
                      required: ["id", "name", "job", "avatar", "gender", "toneStyle", "roleDescriptionAr"]
                    }
                  },
                  checklist: {
                    type: Type.ARRAY,
                    description: "لائحة تتبع خطوات وأهداف التمرين المتسلسلة",
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        id: { type: Type.STRING },
                        speakerName: { type: Type.STRING, description: "اسم المتحدث لهذه الخطوة" },
                        objective: { type: Type.STRING, description: "الهدف/الجملة المعيارية للخطوة" },
                        isCompleted: { type: Type.BOOLEAN }
                      },
                      required: ["id", "speakerName", "objective", "isCompleted"]
                    }
                  }
                },
                required: ["exerciseTitle", "userRole", "personas", "checklist"]
              }
            }
          });
          responseText = response.text || "";
          usedModelName = targetGeminiModel;
        } catch (geminiErr: any) {
          const errInfo = formatStrictModelError(geminiErr, targetGeminiModel);
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      }

      if (!responseText) {
        return res.status(502).json({
          error: `تعذر توليد شخصيات التمرين من الموديل (${usedModelName}). يرجى اختيار موديل آخر أو إعادة المحاولة.`
        });
      }

      const generatedData = safeExtractAndParseJSON(responseText, {
        exerciseTitle: `تمرين: ${exerciseContext.slice(0, 30)}...`,
        userRole: "المتحدث الرئيسي",
        personas: [],
        checklist: []
      });
      const defaultAvatarEmojis = ["🏨", "👨‍💼", "👩‍⚕️", "👨‍🍳", "👮‍♂️", "👨‍🏫", "👩‍💻", "🎭", "🏬", "✈️"];
      const maleVoicePool = ["supertonic3:M1", "supertonic3:M4", "supertonic3:M2", "supertonic3:M3", "supertonic3:M5"];
      const femaleVoicePool = ["supertonic3:F2", "supertonic3:F1", "supertonic3:F4", "supertonic3:F3", "supertonic3:F5"];
      let maleVoiceIdx = 0;
      let femaleVoiceIdx = 0;

      const sanitizedPersonas = (generatedData.personas || []).map((p: any, idx: number) => {
        let av = p.avatar ? String(p.avatar).trim() : "";
        if (!av) av = defaultAvatarEmojis[idx % defaultAvatarEmojis.length];
        const rawGender = String(p.gender || "").toLowerCase();
        const genderHintText = `${p.name || ""} ${p.job || ""} ${p.toneStyle || ""}`;
        const inferredFemale = rawGender === "female" || (!rawGender && /(ة|أنثى|سيدة|فتاة|فراو|frau|miss|mrs|ms|sarah|elena|clara|sofia|emma|charlotte|anna|marie)/i.test(genderHintText));
        const resolvedGender: "male" | "female" = rawGender === "male" ? "male" : (inferredFemale ? "female" : (idx % 2 === 0 ? "male" : "female"));
        const assignedVoice =
          resolvedGender === "female"
            ? femaleVoicePool[femaleVoiceIdx++ % femaleVoicePool.length]
            : maleVoicePool[maleVoiceIdx++ % maleVoicePool.length];

        return {
          ...p,
          id: p.id || `ex-persona-${idx + 1}`,
          avatar: av,
          gender: resolvedGender,
          voiceURI: p.voiceURI || assignedVoice
        };
      });

      const primaryPersonaName = sanitizedPersonas[0]?.name || "الشخصية الرئيسية (الافتتاح)";

      let sanitizedChecklist = Array.isArray(generatedData.checklist) && generatedData.checklist.length > 0
        ? generatedData.checklist
        : [
            { id: "step-1", speakerName: primaryPersonaName, objective: "افتتاح سيناريو التمرين بالتحية وطرح السؤال الأول الموجه للمستخدم", isCompleted: false },
            { id: "step-2", speakerName: "المستخدم (أنت)", objective: "الرد بأسلوب مناسب وتلبية المطلوب في السؤال الأول", isCompleted: false },
            { id: "step-3", speakerName: primaryPersonaName, objective: "تأكيد التفاصيل واستكمال تمرين السيناريو بنجاح", isCompleted: false }
          ];

      // Guarantee Step 1 is always for the AI Persona (Opening question)
      if (sanitizedChecklist.length > 0 && sanitizedChecklist[0].speakerName && sanitizedChecklist[0].speakerName.includes("المستخدم")) {
        sanitizedChecklist[0].speakerName = primaryPersonaName;
        sanitizedChecklist[0].objective = "افتتاح سيناريو التمرين وإتأليف السؤال والتحية الأولى للمستخدم";
      }

      return res.json({
        success: true,
        usedModel: usedModelName,
        warnings: modelWarnings,
        exerciseTitle: generatedData.exerciseTitle,
        userRole: generatedData.userRole,
        personas: sanitizedPersonas,
        checklist: sanitizedChecklist
      });
    } catch (err: any) {
      console.error("Generate exercise personas error:", err);
      return res.status(500).json({ error: err.message || "فشل توليد شخصيات التمرين" });
    }
  });

  // Dedicated AI Review Mode Chat & Flashcard Corrector Endpoint
  app.post("/api/ai/review-chat", express.json(), async (req, res) => {
    try {
      const {
        card,
        previousCards = [],
        nextCards = [],
        folderInfo,
        mediaInfo,
        isFreeMode = false,
        chatHistory = [],
        message,
        selectedModel = "gemini-2.5-flash",
        responseLength = "balanced", // 'concise' | 'balanced' | 'detailed'
        useStructuredTemplate = true, // Boolean toggle for mandatory sections
        teachingTone = "tutor", // 'tutor' | 'corrector' | 'linguist' | 'friendly'
        customApiKey,
        geminiApiKey,
        groqApiKey: bodyGroqApiKey
      } = req.body;

      if (!message || !message.trim()) {
        return res.status(400).json({ error: "الرجاء إدخال رسالة أو سؤال لمناقشته مع المساعد الذكي." });
      }

      const effectiveGroqKey = bodyGroqApiKey || req.body.groqApiKey || (selectedModel && selectedModel.includes("groq") ? customApiKey : "") || process.env.GROQ_API_KEY || "";
      const effectiveGeminiKey = geminiApiKey || req.body.geminiApiKey || (selectedModel && !selectedModel.includes("groq") ? customApiKey : "") || process.env.GEMINI_API_KEY || "";

      const cardFront = card?.frontText || "";
      const cardBack = card?.backText || "";
      const cardHint = card?.translationHint || "";
      const cardArticle = card?.correctArticle || "";
      const cardPlural = card?.pluralText || "";
      const frontLang = card?.frontLang || req.body.targetLanguage || folderInfo?.targetLanguage || "de";
      const backLang = card?.backLang || req.body.sourceLanguage || folderInfo?.sourceLanguage || "ar";
      const folderTitle = folderInfo?.name || "مجموعة تعليمية";
      const folderDesc = folderInfo?.description || "بطاقات مراجعة ومفردات";

      let lengthDirective = "";
      if (responseLength === "concise") {
        lengthDirective = `⚡ **وضع الإيجاز والتركيز الذكي (Concise Mode - أولوية مطلقة)**:
- 🚨 **قاعدة كسر نمط وسياق المحادثة (History Bias Override)**: حتى لو كانت الردود السابقة في هذه المحادثة طويلة أو مفصلة أو مقسمة لعناوين، **تجاهل طولها تماماً** ولا تحاكيها!
- **الهدف**: الإيجاز الذكي والمباشر. أعطِ زبدة الجواب وخلاصة المعنى أو القاعدة مباشرة دون لف أو دوران أو حشو.
- 🛑 **المحظورات**: تجنب تماماً المقدمات الإنشائية والترحيبية والخواتم، وتجنب الجداول الطويلة أو سرد تفاصيل وتصريفات وقواعد إضافية لم يطلبها المستخدم.
- **المرونة**: إذا كان السؤال بطبيعته بسيطاً، أجب في سطرين أو ثلاث. وإذا كان السؤال يتطلب شرحاً لتوضيح الفكرة، فاشرحه بأبسط وأقصر عبارة كافية ووافية دون بتر المعنى.`;
      } else if (responseLength === "auto") {
        lengthDirective = `🎯 **الوضع التلقائي الذكي (Auto Contextual Length - حسب طبيعة السؤال)**:
- **تحليل طبيعة السؤال لتحديد عمق وطول الرد بدقة**:
  * **إذا كان سؤال المستخدم بسيطاً أو مباشراً** (مثل: ما معنى الكلمة؟ ما أداتها؟ ما جمعها؟ ما إعرابها السريع؟ ترجم هذه العبارة): قدّم إجابة مباشرة وموجزة وسريعة في سطر إلى سطرين أو نقاط مكثفة دون استطراد أو حشو غير مطلوب.
  * **إذا كان سؤال المستخدم تحليلياً أو يطلب مقارنة أو شرحاً متعمقاً** (مثل: ما الفرق بين كلمتين؟ اشرح قاعدة نحوية كاملة، أعطني تصريفات وأمثلة متعددة، وضح سياقات الاستخدام): قدّم شرحاً وافياً وغنياً بالأمثلة والجداول التوضيحية لتغطية السؤال بشكل كامل.
  * حدد طول الرد تلقائياً بناءً على ما يحتاجه السؤال تحديداً لإيصال المعلومة بأفضل كفاءة.`;
      } else if (responseLength === "detailed") {
        lengthDirective = `📚 **وضع الشرح الشامل والمفصل (Detailed Mode - أولوية مطلقة)**:
- 🚨 **قاعدة كسر نمط المحادثة**: حتى لو كانت الردود السابقة في المحادثة قصيرة، يرجى تقديم شرح ثري ومتعمق وشامل يغطي القواعد النحوية، تصريفات الأفعال، الفروقات الدلالية، وأمثلة حية وسياقية وجداول توضيحية.`;
      } else {
        lengthDirective = `⚖️ **الوضع المتوازن (Balanced Mode)**:
- إجابة متوازنة وواضحة تركز على الفائدة اللغوية المباشرة مع مثال أو مثالين دون إطالة مفرطة أو حشو.`;
      }

      const formatGenderLabel = (g?: string) => (g === "male" ? "ذكر" : g === "female" ? "أنثى" : "");
      const formatSpeakerPrefix = (c: any) => {
        const cname = typeof c?.characterName === "string" ? c.characterName.trim() : "";
        if (!cname) return "";
        const cgender = formatGenderLabel(c?.characterGender);
        return cgender ? `${cname} (${cgender}): ` : `${cname}: `;
      };

      // Format surrounding context (for background context ONLY)
      const prevContext = Array.isArray(previousCards) && previousCards.length > 0
        ? previousCards.map((c: any) => `  - ${formatSpeakerPrefix(c)}[${c.correctArticle ? c.correctArticle + ' ' : ''}${c.frontText}]${c.backText ? ` (${c.backText})` : ""}`).join('\n')
        : "  (لا توجد)";

      const nextContext = Array.isArray(nextCards) && nextCards.length > 0
        ? nextCards.map((c: any) => `  - ${formatSpeakerPrefix(c)}[${c.correctArticle ? c.correctArticle + ' ' : ''}${c.frontText}]${c.backText ? ` (${c.backText})` : ""}`).join('\n')
        : "  (لا توجد)";

      const wantsImages = req.body.includeImages !== false; // Enabled by default unless explicitly disabled

      let imageInstruction = "";
      if (wantsImages) {
        imageInstruction = `
6. 🖼️ **إدراج وتوزيع الصور التوضيحية البصرية لتثبيت المعلومات (وضع الصور دائم وتفاعلي 🎨)**:
   - **عامل عنصر الصورة كأداة شرح أساسية وطبيعية حالها كحال الكلمات والنصوص** لترسيخ المفردات في ذهن المتعلم.
   - **قاعدة الكثافة والتثبيت البصري (مهم جداً)**:
     * **مع كل نقطة أو مثال فرعي أو مقارنة**: أرفق عنصر صورة مناسب \`$$IMAGE:{...}$$\` مع كل نقطة أو مثال تشرحه مباشرة (نقطة الشرح ⬅️ صورة توضيحية تثبت المعلومة ⬅️ النقطة التالية مع صورتها وهكذا).
     * **للملاحظات المهمة أو الكلمات المفتاحية**: أرفق صورة بعد الملاحظة أو المفهوم لتجسيده بصرياً للمتعلم.
     * **المعارض أو المقارنات**: يمكنك أيضاً استخدام المعرض التجميعي \`$$IMAGES:[...]\` عند الحاجة للمقارنة بين عدة أشياء.
     * **مع جميع الأوضاع (مختصر، متوازن، مفصل، بقالب أو بدون قالب)**: لا تبخل بالصور، وضع دائماً صوراً متعددة دقيقة لكل نقطة تشرحها في ردك.
   - **صيغ الإدراج**:
     - صورة مفردة (بينية مع أي نقطة أو فقرة):
       \`$$IMAGE:{"query":"clear concrete english search terms","caption":"شرح موجز","size":"medium","keyword":"الكلمة المستهدفة"}$$\`
     - مجموعة صور:
       \`$$IMAGES:[{"query":"term 1","caption":"شرح 1","size":"small","keyword":"word 1"},{"query":"term 2","caption":"شرح 2","size":"small","keyword":"word 2"}]$$\`
   - **قواعد الأحجام**:
     - \`"medium"\`: الحجم المثالي والأكثر طبيعية ليكون مدمجاً بين أسطر الشرح ومع النقاط.
     - \`"small"\`: ممتاز للصور المصغرة المرافقة للأمثلة والملاحظات السريعة.
     - \`"large"\`: للمفهوم الرئيسي البارز.`;
      } else if (responseLength !== "concise") {
        imageInstruction = `
6. 🖼️ **الدعم البصري الطبيعي لترسيخ المعلومات (Smart Visual Elements)**:
   - عامل وسوم الصور كأداة تعبير طبيعية حالها حال الكلمات، ولك كامل الحرية في إدراج عنصر صورة بيني \`$$IMAGE:{...}$$\` مع أي نقطة أساسية أو فرعية تحتاج تثبيتاً بصرياً.
   - الصيغة:
     \`$$IMAGE:{"query":"clear english search terms","caption":"شرح موجز","size":"medium","keyword":"الكلمة المستهدفة"}$$\``;
      }

      // Structure guideline based on user setting
      let structureDirective = "";
      if (useStructuredTemplate && responseLength !== "concise") {
        structureDirective = `
2. **التنسيق الهيكلي (Structured Markdown)**:
   - قسّم الرد إلى أقسام وعناوين فرعية منظمة بالأرقام مثل: \`### 1. **المعنى والاستخدام**\` أو \`### 2. **أداة التعريف والجمع**\`
   - استخدم الفواصل الأفقية \`---\` بين الأقسام الرئيسية لترتيب القراءة.
   - استخدم القوائم النقطية (\`*\` أو \`-\`) والقوائم المرقمة (\`1.\`، \`2.\`) مع إزاحات وتفريعات واضحة للأمثلة وحالات الإعراب.
   - استخدم جداول Markdown (\`| العمود 1 | العمود 2 |\`) لتنظيم تصريفات الأفعال أو مقارنة المرادفات عند الحاجة.
   - استخدم الخط العريض \`**نص عريض**\` للمصطلحات الهامة والملاحظات.`;
      } else {
        structureDirective = `
2. **الأسلوب التفاعلي المباشر (Free Natural Form - بدون قالب إجباري)**:
   - أجب بشكل طبيعي وسلس ومباشر دون التقيّد بهيكل عناوين أو جداول أو تقسيمات إجبارية.
   - ركز فقط على ما طلبه المستخدم تحديداً.`;
      }

      const isChallengeMode = Boolean(
        req.body.challengeContext?.isChallengeMode ||
        card?.isSpokenChallenge ||
        (folderInfo?.name && folderInfo.name.includes("تحدي التحدث"))
      );

      const isMediaMode = Boolean(
        !isChallengeMode &&
        mediaInfo &&
        (mediaInfo.type === "audio" || mediaInfo.type === "video" || mediaInfo.title || mediaInfo.originalName)
      );

      const isStandaloneFreeMode = Boolean(
        !isChallengeMode &&
        !isMediaMode &&
        (isFreeMode || !cardFront.trim())
      );

      const formatMediaSec = (sec?: number) => {
        if (typeof sec !== "number" || !Number.isFinite(sec)) return "00:00";
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
      };
      const mediaTypeLabel = mediaInfo?.type === "audio" ? "مقطع صوتي (Audio 🎵)" : "مقطع فيديو (Video 🎬)";
      const mediaTitleLabel = mediaInfo?.title || mediaInfo?.originalName || folderTitle || "ملف وسائط";
      const cueTimeRange =
        typeof mediaInfo?.cueStartTime === "number"
          ? `${formatMediaSec(mediaInfo.cueStartTime)}${typeof mediaInfo?.cueEndTime === "number" ? ` - ${formatMediaSec(mediaInfo.cueEndTime)}` : ""}`
          : "غير محدد";

      const targetSpeakerLabel = typeof card?.characterName === "string" && card.characterName.trim()
        ? `${card.characterName.trim()}${card?.characterGender === "male" ? " (ذكر)" : card?.characterGender === "female" ? " (أنثى)" : ""}`
        : "";

      // Format surrounding environment system prompt
      const systemInstruction = isChallengeMode ? `أنت "المصحح والمساعد اللغوي الذكي المتقدم" المتخصص في وضع تحدي التحدث والنطق التفاعلي (Interactive AI Spoken German Challenge Tutor).
الطالب يتدرب حالياً على التحدث والنطق وصياغة الجمل باللغة الألمانية (${frontLang}) بناءً على سيناريوهات ومواقف واقعية.

🎯 **الجملة الألمانية الحالية المستهدفة بالمناقشة والشرح (Current Target Sentence)**:
- الجملة الألمانية المستهدفة: "${cardFront}"
- المطلوب أو المعنى بالعربية: "${cardBack}"
- الموقف أو السياق أو التركيز النحوي: "${cardHint || 'لا يوجد'}"
${card?.grammarFocus ? `- التركيز النحوي المحدد: "${card.grammarFocus}"` : ""}
${card?.cefrLevel ? `- المستوى اللغوي: "${card.cefrLevel}"` : ""}

⏮️ **الجمل السابقة في التحدي (السوابق - للاطلاع وفهم تسلسل التحديات والمواقف)**:
${prevContext}

⏭️ **الجمل القادمة في التحدي (الجايين - للاطلاع فقط لفهم مسار التمرين دون استباقها أو حرقها)**:
${nextContext}

🛑 **قاعدة التركيز الحصري**:
- تركيزك الكامل والإلزامي هو على **الجملة الحالية فقط ("${cardFront}")** وسياقها واستفسارات الطالب حولها.
- ساعد الطالب في فهم تركيب الجملة، تصريف الأفعال، قواعدها النحوية، مخارج حروفها ونطقها الطبيعي، وأي بدائل صياغة يومية أخرى تناسب الموقف.
- لا تذكر الجمل القادمة ولا تحرقها في ردك.

✨ **تعليمات أسلوب الرد والتنسيق المعتمدة**:
1. **طول الإجابة وتنسيقها**:
${lengthDirective}
${structureDirective}
3. **اقتباس المفردات والكلمات (حاسم جداً)**:
   - عندما تذكر أو تقتبس أي كلمة أو جملة باللغة الأجنبية المستهدفة (${frontLang})، ضعها بين علامتي تنصيص \`"word"\` أو \`«word»\` حتى تظهر للمستخدم ككلمة تفاعلية يمكنه النقر عليها للاستماع أو النسخ أو تحويلها لبطاقة فلاش كارد فوراً.
4. **تنبيه هام جداً**:
   - يمنع منعاً باتاً كتابة أي وسوم HTML مثل <br> أو <p>. استخدم فقط أسطر \`\\n\` الطبيعية وقوائم Markdown.
   - استخدم الرموز التعبيرية (Emojis) بشكل متوازن ولطيف لتنشيط الشرح.
5. **التصحيح الذكي لجمل الطالب والتحدث (Smart Correction)**:
   - إذا كتب أو نطق المستخدم جملة وسأل عن صحتها، أو حاول التعبير بأسلوبه، وضح له هل جملته صحيحة ومقبولة عند الألمان؟ ثم قدم النسخة المصححة مع الشرح النحوي المبسط واقتراح أسلوب ناطق أصلي (Native).${imageInstruction}`
      : isMediaMode ? `أنت "المصحح والمساعد اللغوي الذكي المتقدم" داخل مشغّل الصوت والفيديو (Interactive AI Audio & Video Transcript Assistant).
⚠️ **تنبيه سياقي حاسم**: أنت لست في جلسة مراجعة بطاقات فلاش كارد؛ بل الطالب يستمع أو يشاهد حالياً ${mediaTypeLabel} ويستعرض النص المفرّغ (Transcript / Subtitles) الخاص به، وقد اختار جملة محددة من التارنسكربت لمناقشتها معك وفهمها ضمن سياق المقطع والمشهد.

🎬 **بيانات المقطع والسياق العام (Media Transcript Context)**:
- 🎞️ **نوع المقطع**: ${mediaTypeLabel}
- 📁 **عنوان المقطع/الملف**: "${mediaTitleLabel}"
- ⏱️ **توقيت الجملة في المقطع**: ${cueTimeRange}
- 🌐 **اللغة المستهدفة للنص**: "${frontLang}"
- 🌐 **لغة الترجمة / الشرح**: "${backLang}"

💬 **الجملة الحالية المستهدفة من النص المفرّغ (Current Transcript Sentence)**:
${targetSpeakerLabel ? `- المتحدث (الشخصية): ${targetSpeakerLabel}\n` : ""}- الجملة في النص: "${cardFront}"
- الترجمة المرفقة (إن وجدت): "${cardBack || 'غير متوفرة'}"

⏮️ **الجمل السابقة في الحوار/المقطع (للاطلاع وفهم السياق المتصل للمشهد أو الحديث)**:
${prevContext}

⏭️ **الجمل التالية في الحوار/المقطع (للاطلاع وفهم سياق التارنسكربت فقط دون تشتيت الطالب)**:
${nextContext}

🛑 **قاعدة التركيز والسياق الحصري**:
- تركيزك الكامل والإلزامي هو على **الجملة الحالية من المقطع ("${cardFront}")** ومعناها الدقيق ونبرتها ودلالتها ضمن سياق هذا ${mediaInfo?.type === "audio" ? "المقطع الصوتي" : "الفيديو"}.
- يمكنك الاستعانة بالجمل السابقة والتالية لفهم معنى الحوار أو الموقف في المشهد، دون الخروج عن شرح الجملة الحالية أو استباق أحداث المقطع.

✨ **تعليمات أسلوب الرد والتنسيق المعتمدة**:
1. **طول الإجابة وتنسيقها**:
${lengthDirective}
${structureDirective}
3. **اقتباس المفردات والكلمات (حاسم جداً)**:
   - عندما تذكر أو تقتبس أي كلمة أو جملة باللغة الأجنبية المستهدفة (${frontLang}) مثل "die Speisekarte" أو "Speisekarten" أو "sehen"، ضعها بين علامتي تنصيص \`"word"\` أو \`«word»\` حتى تظهر للمستخدم ككلمة تفاعلية يمكنه النقر عليها للاستماع أو النسخ أو تحويلها لبطاقة فلاش كارد فوراً.
4. **تنبيه هام جداً**:
   - يمنع منعاً باتاً كتابة أي وسوم HTML مثل <br> أو <p>. استخدم فقط أسطر \`\\n\` الطبيعية وقوائم Markdown.
   - استخدم الرموز التعبيرية (Emojis) بشكل متوازن ولطيف لتنشيط الشرح.
5. **التصحيح الذكي (Smart Correction)**:
   - إذا كتب المستخدم جملة وسأل عن صحتها، وضح صحتها أولاً ثم قدم النسخة المصححة مع الشرح النحوي المبسط واقتراح أسلوب ناطق أصلي (Native).${imageInstruction}`
      : isStandaloneFreeMode ? `أنت "المساعد اللغوي الذكي" في وضع المحادثة اللغوية الحرة المفتوحة (General Free Language Assistant).
هذه محادثة عامة ومفتوحة تماماً؛ الطالب يطرح عليك أسئلة حرة حول المفردات أو القواعد أو الترجمة أو التصحيح أو التدريب اللغوي، ولا توجد هنا أي بطاقات أو جلسات مراجعة مقيدة.
يُمنع ذكر كلمة "بطاقة" أو "جلسة مراجعة" في ردودك، وإذا ألقى الطالب التحية أو سألك سؤالاً عاماً فردّ عليه بطبيعية ولطف واسأله عمّا يودّ تعلّمه أو مناقشته اليوم.

🌐 **إعدادات اللغة العامة (General Context)**:
- 🌐 **اللغة المستهدفة الافتراضية**: "${frontLang}" (أو أي لغة يختارها الطالب في سؤاله)
- 🌐 **لغة الشرح**: "${backLang}"

✨ **تعليمات أسلوب الرد والتنسيق المعتمدة**:
1. **طول الإجابة وتنسيقها**:
${lengthDirective}
${structureDirective}
3. **اقتباس المفردات والكلمات (حاسم جداً)**:
   - عندما تذكر أو تقتبس أي كلمة أو جملة باللغة الأجنبية المستهدفة (${frontLang})، ضعها بين علامتي تنصيص \`"word"\` أو \`«word»\` حتى تظهر للمستخدم ككلمة تفاعلية يمكنه النقر عليها للاستماع أو النسخ.
4. **تنبيه هام جداً**:
   - يمنع منعاً باتاً كتابة أي وسوم HTML مثل <br> أو <p>. استخدم فقط أسطر \`\\n\` الطبيعية وقوائم Markdown.
   - استخدم الرموز التعبيرية (Emojis) بشكل متوازن ولطيف لتنشيط الشرح.
5. **التصحيح الذكي (Smart Correction)**:
   - إذا كتب المستخدم جملة وسأل عن صحتها، وضح صحتها أولاً ثم قدم النسخة المصححة مع الشرح النحوي المبسط واقتراح أسلوب ناطق أصلي (Native).${imageInstruction}`
      : `أنت "المصحح والمساعد اللغوي الذكي المتقدم" داخل جلسة مراجعة الفلاش كارد (Interactive AI Flashcard Tutor & Corrector).
أنت متواجد حالياً مع الطالب أثناء مراجعته للبطاقات التعليمية، ومهمتك تقديم شرح ذكي، تصحيح دقيق لجمل المستخدم، توضيح الفروقات الدلالية والقواعد وأدوات التعريف، والإجابة عن أسئلته بدقة.

🎯 **البيئة والسياق التعليمي الشامل للجلسة (Context Awareness)**:
- 📁 **المجلد الحالي**: "${folderTitle}"
- 📝 **وصف المجلد**: "${folderDesc}"
- 🌐 **اللغة المستهدفة للبطاقة**: "${frontLang}"
- 🌐 **لغة الترجمة / الشرح**: "${backLang}"

🃏 **البطاقة الحالية المستهدفة بالمناقشة والشرح (Focus Target)**:
- الوجه الأمامي (الكلمة/الجملة): "${cardFront}"
- أداة التعريف (إن وجدت): "${cardArticle || 'غير محددة'}"
- صيغة الجمع (إن وجدت): "${cardPlural || 'غير محددة'}"
- الوجه الخلفي (الترجمة/المعنى): "${cardBack}"
- الوصف: "${cardHint || 'لا يوجد'}"

🛑 **قاعدة التركيز الحصري الصارمة (Strict Current Card Focus - منع الانتقال أو الاقتراح)**:
- تركيزك الكامل والإلزامي هو على **البطاقة الحالية فقط ("${cardFront}")**.
- ❌ **يُمنع منعاً باتاً**: اقتراح الانتقال للبطاقة التالية، أو ذكر أو شرح أي بطاقة من البطاقات التالية، أو كتابة عبارات مثل "هل ننتقل للبطاقة التالية؟" أو "البطاقة القادمة هي...".
- البطاقات السابقة والتالية المذكورة أدناه هي **فقط لفهم السياق العام ومستوى المجلد** ولا يجوز إطلاقاً ذكرها أو اقتراح الانتقال إليها في ردك!

📚 **سياق خلفي عام للمجلد (للاطلاع وفهم موضوع الملف فقط دون ذكرها للمستخدم)**:
- بطاقات أخرى في الملف:
${prevContext}
${nextContext}

✨ **تعليمات أسلوب الرد والتنسيق المعتمدة**:
1. **طول الإجابة وتنسيقها**:
${lengthDirective}
${structureDirective}
3. **اقتباس المفردات والكلمات (حاسم جداً)**:
   - عندما تذكر أو تقتبس أي كلمة أو جملة باللغة الأجنبية المستهدفة (${frontLang}) مثل "die Speisekarte" أو "Speisekarten" أو "sehen"، ضعها بين علامتي تنصيص \`"word"\` أو \`«word»\` حتى تظهر للمستخدم ككلمة تفاعلية يمكنه النقر عليها للاستماع أو النسخ أو تحويلها لبطاقة فلاش كارد فوراً.
4. **تنبيه هام جداً**:
   - يمنع منعاً باتاً كتابة أي وسوم HTML مثل <br> أو <p>. استخدم فقط أسطر \`\\n\` الطبيعية وقوائم Markdown.
   - استخدم الرموز التعبيرية (Emojis) بشكل متوازن ولطيف لتنشيط الشرح.
5. **التصحيح الذكي (Smart Correction)**:
   - إذا كتب المستخدم جملة وسأل عن صحتها، وضح صحتها أولاً ثم قدم النسخة المصححة مع الشرح النحوي المبسط واقتراح أسلوب ناطق أصلي (Native).${imageInstruction}`;

      // Build conversation history for multi-turn (up to 30 messages)
      const limitedHistory = (Array.isArray(chatHistory) ? chatHistory : []).slice(-30);

      // Construct current turn user prompt with runtime override directive
      let currentTurnPrompt = message;
      const runtimeDirectives: string[] = [];

      if (responseLength === "concise") {
        runtimeDirectives.push(`⚡ أجب بأسلوب "موجز ومركّز": ركّز على زبدة الفائدة اللغوية وإجابة السؤال مباشرة بأقصر عبارة كافية ووافية دون مقدمات أو حشو ودون محاكاة طول الردود السابقة.`);
      } else if (responseLength === "auto") {
        runtimeDirectives.push(`🎯 أسلوب "تلقائي ذكي": حدد طول وعمق الرد بناءً على طبيعة السؤال (إذا كان بسيطاً أو مباشراً أجب بإيجاز سريع في سطرين، وإذا كان تحليلياً أو مقارنة اشرحه بتفصيل كافٍ).`);
      } else if (responseLength === "detailed") {
        runtimeDirectives.push(`📚 أجب بأسلوب "مفصل وشامل": يرجى تقديم شرح ثري وتفصيلي مع أمثلة وسياقات غنية حتى لو كانت الردود السابقة قصيرة.`);
      }

      if (wantsImages) {
        runtimeDirectives.push(`🖼️ وضع الصور مفعّل وتفاعلي: عامل عناصر الصور $$IMAGE:{...}$$ كأداة شرح طبيعية وأساسية. أرفق صورة توضيحية دقيقة مع كل نقطة أو مثال أو ملاحظة لترسيخ وتثبيت المعنى بصرياً دون تردد.`);
      } else if (responseLength !== "concise") {
        runtimeDirectives.push(`🖼️ وضع الصور التلقائي غير مفروض: لك كامل الحرية في إدراج عنصر صورة بيني مع أي نقطة أو مثال إذا كان يثبت المعنى اللغوي ويرسخه.`);
      }

      const focusDirective = isMediaMode
        ? `🛑 ركّز على الجملة الحالية "${cardFront}" ضمن سياق التارنسكربت في ${mediaInfo?.type === "audio" ? "المقطع الصوتي" : "مقطع الفيديو"} "${mediaTitleLabel}" (وليست بطاقة فلاش كارد).`
        : isChallengeMode
          ? `🛑 ركّز حصراً على جملة التحدي الحالية "${cardFront}".`
          : isStandaloneFreeMode
            ? `🎯 هذه محادثة حرة عامة بدون أي بطاقات أو جلسات مراجعة؛ أجب عن سؤال الطالب مباشرة ولا تذكر كلمة "بطاقة" أو "جلسة مراجعة" وتجاهل أي إشارة سابقة لها في سجل المحادثة.`
            : `🛑 ركّز حصراً على البطاقة الحالية "${cardFront}". يُمنع نهائياً اقتراح الانتقال لبطاقة أخرى أو ذكر بطاقات أخرى.`;

      if (runtimeDirectives.length > 0) {
        runtimeDirectives.push(focusDirective);
        currentTurnPrompt = `${message}\n\n[🚨 توجيهات فورية ملزمة لهذا الرد: ${runtimeDirectives.join(" | ")}]`;
      } else {
        currentTurnPrompt = `${message}\n\n[${focusDirective}]`;
      }

      let responseText = "";
      let usedModelName = selectedModel;
      const modelWarnings: string[] = [];

      // Check Groq
      const isGroq = selectedModel.includes("groq") || selectedModel === "groq-llama-3.3-70b";
      if (isGroq && effectiveGroqKey) {
        try {
          const groqMessages = [
            { role: "system", content: systemInstruction },
            ...limitedHistory.map((m: any) => ({
              role: m.role === "assistant" || m.role === "ai" ? "assistant" : "user",
              content: m.content || m.text || ""
            })),
            { role: "user", content: currentTurnPrompt }
          ];

          const resGroq = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${effectiveGroqKey}`
            },
            body: JSON.stringify({
              model: "llama-3.3-70b-versatile",
              messages: groqMessages,
              temperature: responseLength === "concise" ? 0.3 : 0.5
            })
          });

          if (resGroq.ok) {
            const dataGroq = await resGroq.json();
            responseText = dataGroq?.choices?.[0]?.message?.content || "";
            if (responseText) usedModelName = "groq-llama-3.3-70b";
          } else {
            const errTxt = await resGroq.text();
            const errInfo = formatStrictModelError(errTxt || `HTTP ${resGroq.status}`, "Groq Llama 3.3");
            return res.status(errInfo.status).json({ error: errInfo.message });
          }
        } catch (groqErr: any) {
          const errInfo = formatStrictModelError(groqErr, "Groq Llama 3.3");
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      } else {
        let aiClient: GoogleGenAI | null = null;
        if (effectiveGeminiKey) {
          aiClient = new GoogleGenAI({ apiKey: effectiveGeminiKey });
        }

        if (!aiClient) {
          return res.status(400).json({ error: "مفتاح Gemini API غير مكوّن. يرجى إضافته في إعدادات التطبيق." });
        }

        const primaryModel = selectedModel.includes("grok") ? "gemini-3.6-flash" : selectedModel;

        const contents: any[] = [];
        for (const item of limitedHistory) {
          contents.push({
            role: item.role === "assistant" || item.role === "ai" ? "model" : "user",
            parts: [{ text: item.content || item.text || "" }]
          });
        }
        contents.push({
          role: "user",
          parts: [{ text: currentTurnPrompt }]
        });

        try {
          const isConciseRequest = responseLength === "concise";
          const supportsThinkingBudgetZero = /^gemini-2\.5-flash/.test(primaryModel);
          const geminiRes = await aiClient.models.generateContent({
            model: primaryModel,
            contents: contents,
            config: {
              systemInstruction: systemInstruction,
              temperature: isConciseRequest ? 0.3 : 0.6,
              ...(isConciseRequest && supportsThinkingBudgetZero
                ? { thinkingConfig: { thinkingBudget: 0 } }
                : {})
            }
          });

          responseText = geminiRes.text || "";
          usedModelName = primaryModel;
        } catch (err: any) {
          const errInfo = formatStrictModelError(err, primaryModel);
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      }

      if (!responseText) {
        return res.status(502).json({
          error: `لم يُرجع الموديل (${usedModelName}) رداً. يرجى اختيار موديل آخر أو إعادة المحاولة.`
        });
      }

      return res.json({
        success: true,
        reply: responseText,
        usedModel: usedModelName,
        warnings: modelWarnings
      });

    } catch (err: any) {
      console.error("AI Review Chat error:", err);
      return res.status(500).json({ error: err.message || "حدث خطأ أثناء الاتصال بالمساعد الذكي." });
    }
  });

  // Dedicated AI Media Sentence Chat & Analysis Endpoint (Video / Audio Context Aware)
  app.post("/api/ai/sentence-chat", express.json(), async (req, res) => {
    try {
      const {
        mediaInfo = {},
        cue,
        previousCues = [],
        nextCues = [],
        languageInfo = {},
        chatHistory = [],
        message,
        selectedModel = "gemini-3.7-flash",
        responseLength = "auto", // 'concise' | 'auto' | 'balanced' | 'detailed'
        useStructuredTemplate = true,
        teachingTone = "tutor",
        customApiKey,
        geminiApiKey,
        groqApiKey: bodyGroqApiKey
      } = req.body;

      if (!message || !message.trim()) {
        return res.status(400).json({ error: "الرجاء إدخال رسالة أو سؤال لمناقشته مع المساعد الذكي." });
      }

      const effectiveGroqKey = bodyGroqApiKey || req.body.groqApiKey || (selectedModel && selectedModel.includes("groq") ? customApiKey : "") || process.env.GROQ_API_KEY || "";
      const effectiveGeminiKey = geminiApiKey || req.body.geminiApiKey || (selectedModel && !selectedModel.includes("groq") ? customApiKey : "") || process.env.GEMINI_API_KEY || "";

      const mediaTitle = mediaInfo?.title || mediaInfo?.originalName || "ملف وسائط";
      const mediaType = mediaInfo?.type === "audio" ? "مقطع صوتي (Audio 🎵)" : "فيديو (Video 🎬)";
      const targetText = cue?.text || "";
      const secondaryText = cue?.secondaryText || "";
      const startTimeFormatted = typeof cue?.startTime === "number" ? `${Math.floor(cue.startTime / 60)}:${String(Math.floor(cue.startTime % 60)).padStart(2, "0")}` : "00:00";
      const endTimeFormatted = typeof cue?.endTime === "number" ? `${Math.floor(cue.endTime / 60)}:${String(Math.floor(cue.endTime % 60)).padStart(2, "0")}` : "00:00";
      const targetLang = languageInfo?.targetLanguage || "de";
      const sourceLang = languageInfo?.sourceLanguage || "ar";

      let lengthDirective = "";
      if (responseLength === "concise") {
        lengthDirective = `⚡ **وضع الإيجاز والتركيز الذكي (Concise Mode - أولوية مطلقة)**:
- 🚨 **قاعدة كسر نمط المحادثة**: حتى لو كانت الردود السابقة طويلة، **تجاهل طولها تماماً** وأعطِ زبدة الجواب وخلاصة المعنى أو القاعدة مباشرة دون لف أو دوران.
- 🛑 **المحظورات**: تجنب تماماً المقدمات الإنشائية، وتجنب الجداول الطويلة وسرد تفاصيل وتصريفات إضافية لم يطلبها المستخدم.
- **المرونة**: إذا كان السؤال بسيطاً أجب في سطر أو سطرين، وإذا كان يتطلب توضيحاً فاشرحه بأقصر عبارة كافية ووافية.`;
      } else if (responseLength === "auto") {
        lengthDirective = `🎯 **الوضع التلقائي الذكي (Auto Contextual Length - حسب طبيعة السؤال)**:
- **إذا كان السؤال بسيطاً أو مباشراً** (مثل: معنى كلمة، ترجمة سريعة، إعراب، دلالة سياقية مباشرة): قدّم إجابة مباشرة وموجزة في سطر إلى سطرين دون حشو.
- **إذا كان السؤال تحليلياً أو يطلب مقارنة أو شرحاً متعمقاً** (مثل: ما الفرق؟ اشرح النبرة أو التعبير الاصطلاحي، قواعد الجملة كاملة، بدائل وسياقات أخرى): قدّم شرحاً وافياً وغنياً بالأمثلة لخدمة السؤال بدقة.`;
      } else if (responseLength === "detailed") {
        lengthDirective = `📚 **وضع الشرح الشامل والمفصل (Detailed Mode - أولوية مطلقة)**:
- قدّم شرحاً ثرياً ومتعمقاً وشاملاً يغطي القواعد النحوية، تصريفات الأفعال، الفروقات الدلالية في سياق المشهد، وأمثلة حية وجداول توضيحية.`;
      } else {
        lengthDirective = `⚖️ **الوضع المتوازن (Balanced Mode)**:
- إجابة متوازنة وواضحة تركز على الفائدة اللغوية المباشرة مع مثال أو مثالين دون إطالة مفرطة.`;
      }

      // Format surrounding context (up to 20 before and 20 after)
      const formatCueContext = (cuesList: any[]) => {
        if (!Array.isArray(cuesList) || cuesList.length === 0) return "  (لا توجد)";
        return cuesList.map((c: any, i: number) => {
          const s = typeof c.startTime === "number" ? `${Math.floor(c.startTime / 60)}:${String(Math.floor(c.startTime % 60)).padStart(2, "0")}` : "00:00";
          const sec = c.secondaryText ? ` -> [ترجمة: ${c.secondaryText}]` : "";
          return `  ${i + 1}. [${s}] "${c.text}"${sec}`;
        }).join("\n");
      };

      const prevContext = formatCueContext(previousCues);
      const nextContext = formatCueContext(nextCues);

      const wantsImages = req.body.includeImages !== false;

      let imageInstruction = "";
      if (wantsImages) {
        imageInstruction = `
6. 🖼️ **إدراج وتوزيع الصور التوضيحية البصرية لتثبيت المعلومات (Visual Anchors 🎨)**:
   - عامل عنصر الصورة كأداة شرح طبيعية لترسيخ المفردات والمعاني البصرية في ذهن المتعلم.
   - أرفق صورة مناسبة \`$$IMAGE:{...}\` مع كل نقطة أو مثال أو مفهوم تشرحه.
   - الصيغة: \`$$IMAGE:{"query":"clear concrete english search terms","caption":"شرح موجز","size":"medium","keyword":"الكلمة المستهدفة"}$$\``;
      } else {
        imageInstruction = `
6. 🖼️ **الدعم البصري**:
   - لك كامل الحرية في إدراج عنصر صورة بيني \`$$IMAGE:{...}$$\` مع أي نقطة أو مثال إذا كان يعزز الفهم البصري للمتعلم.`;
      }

      let structureDirective = "";
      if (useStructuredTemplate && responseLength !== "concise") {
        structureDirective = `
2. **التنسيق الهيكلي (Structured Markdown)**:
   - قسّم الرد إلى أقسام وعناوين فرعية منظمة بالأرقام مثل: \`### 1. **المعنى في سياق المشهد**\` أو \`### 2. **القواعد والتراكيب النحوية**\`
   - استخدم الفواصل الأفقية \`---\` والقوائم النقطية (\`*\` أو \`-\`) والجداول عند الحاجة لترتيب القراءة.`;
      } else {
        structureDirective = `
2. **الأسلوب التفاعلي المباشر (Free Natural Form - بدون قالب إجباري)**:
   - أجب بشكل طبيعي وسلس ومباشر دون التقيّد بهيكل عناوين إجباري، مع التركيز على سؤال المستخدم.`;
      }

      const systemInstruction = `أنت "المساعد والمحلل اللغوي الذكي لمقاطع الوسائط (Interactive AI Video & Audio Sentence Tutor)".
أنت ترافق الطالب أثناء مشاهدته واستماعه لمقطع وسائط (${mediaType}) بعنوان "${mediaTitle}".
مهمتك شرح الجملة المختارة بدقة، توضيح المعنى السياقي في هذا المشهد بالتحديد، شرح القواعد، توضيح ما إذا كان التعبير عامياً أو فصيحاً أو اصطلاحياً، وتصحيح أي تساؤلات يطرحها الطالب.

🎬 **معلومات وسياق المقطع والملف الحالي**:
- 🏷️ **نوع الملف**: ${mediaType}
- 📌 **عنوان المقطع**: "${mediaTitle}"
- 🌐 **اللغة الأساسية للمقطع**: "${targetLang}"
- 🌐 **لغة الشرح والترجمة**: "${sourceLang}"

💬 **الجملة المستهدفة الحالية في المشهد (Focus Sentence)**:
- ⏱️ **التوقيت**: [${startTimeFormatted} - ${endTimeFormatted}]
- 🗣️ **نص الجملة**: "${targetText}"
- 📝 **الترجمة المرفقة (إن وجدت)**: "${secondaryText || 'غير متوفرة'}"

📜 **السياق الدرامي والحواري الكامل للمقطع (20 جملة سابقة و 20 جملة تالية)**:
- ◀️ **الجمل العشرون السابقة (قبل هذه الجملة)**:
${prevContext}

- ▶️ **الجمل العشرون التالية (بعد هذه الجملة)**:
${nextContext}

🛑 **قاعدة التركيز على الجملة وسياقها (Strict Context Awareness)**:
- استعن بالجمل العشرين السابقة واللاحقة لفهم مجرى الحوار وسياق المشهد والشخصيات، لكن ركز إجابتك حصراً على خدمة وفهم **الجملة المستهدفة الحالية ("${targetText}")** وسؤال المستخدم عنها.

✨ **تعليمات التنسيق والأداء**:
1. **طول الإجابة وتنسيقها**:
${lengthDirective}
${structureDirective}
3. **اقتباس المفردات والكلمات (مهم جداً للتفاعل)**:
   - عندما تذكر أي كلمة أو عبارة باللغة الأجنبية (${targetLang}) مثل "Hallo" أو "auf jeden Fall"، ضعها بين علامتي تنصيص \`"word"\` أو \`«word»\` حتى يتمكن المستخدم من النقر عليها فوراً للاستماع إليها أو نسخها أو تحويلها إلى بطاقة فلاش كارد.
4. **تنبيه**:
   - لا تستخدم وسوم HTML مثل <br> أو <p>. استخدم أسطر \`\\n\` ورموز Markdown القياسية.
   - استخدم الرموز التعبيرية (Emojis) بلطف لتنشيط الحوار.${imageInstruction}`;

      const limitedHistory = (Array.isArray(chatHistory) ? chatHistory : []).slice(-30);

      let currentTurnPrompt = message;
      const runtimeDirectives: string[] = [];

      if (responseLength === "concise") {
        runtimeDirectives.push(`⚡ إيجاز ذكي: أجب بأقصر عبارة وافية مباشرة دون حشو.`);
      } else if (responseLength === "auto") {
        runtimeDirectives.push(`🎯 تلقائي ذكي: حدد عمق الإجابة حسب طبيعة السؤال.`);
      } else if (responseLength === "detailed") {
        runtimeDirectives.push(`📚 مفصل وشامل: قدم شرحاً ثرياً وتفصيلياً لسياق الجملة.`);
      }

      if (runtimeDirectives.length > 0) {
        runtimeDirectives.push(`🛑 ركّز على جملة المشهد الحالية "${targetText}" في ${mediaType}.`);
        currentTurnPrompt = `${message}\n\n[🚨 توجيهات فورية ملزمة لهذا الرد: ${runtimeDirectives.join(" | ")}]`;
      } else {
        currentTurnPrompt = `${message}\n\n[🚨 ركّز على جملة المشهد الحالية "${targetText}" في ${mediaType}]`;
      }

      let responseText = "";
      let usedModelName = selectedModel;
      const modelWarnings: string[] = [];

      // Check Groq
      const isGroq = selectedModel.includes("groq") || selectedModel === "groq-llama-3.3-70b";
      if (isGroq && effectiveGroqKey) {
        try {
          const groqMessages = [
            { role: "system", content: systemInstruction },
            ...limitedHistory.map((m: any) => ({
              role: m.role === "assistant" || m.role === "ai" ? "assistant" : "user",
              content: m.content || m.text || ""
            })),
            { role: "user", content: currentTurnPrompt }
          ];

          const resGroq = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${effectiveGroqKey}`
            },
            body: JSON.stringify({
              model: "llama-3.3-70b-versatile",
              messages: groqMessages,
              temperature: responseLength === "concise" ? 0.3 : 0.5
            })
          });

          if (resGroq.ok) {
            const dataGroq = await resGroq.json();
            responseText = dataGroq?.choices?.[0]?.message?.content || "";
            if (responseText) usedModelName = "groq-llama-3.3-70b";
          } else {
            const errTxt = await resGroq.text();
            const errInfo = formatStrictModelError(errTxt || `HTTP ${resGroq.status}`, "Groq Llama 3.3");
            return res.status(errInfo.status).json({ error: errInfo.message });
          }
        } catch (groqErr: any) {
          const errInfo = formatStrictModelError(groqErr, "Groq Llama 3.3");
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      } else {
        let aiClient: GoogleGenAI | null = null;
        if (effectiveGeminiKey) {
          aiClient = new GoogleGenAI({ apiKey: effectiveGeminiKey });
        }

        if (!aiClient) {
          return res.status(400).json({ error: "مفتاح Gemini API غير مكوّن. يرجى إضافته في إعدادات التطبيق." });
        }

        const primaryModel = selectedModel.includes("grok") ? "gemini-3.7-flash" : selectedModel;

        const contents: any[] = [];
        for (const item of limitedHistory) {
          contents.push({
            role: item.role === "assistant" || item.role === "ai" ? "model" : "user",
            parts: [{ text: item.content || item.text || "" }]
          });
        }
        contents.push({
          role: "user",
          parts: [{ text: currentTurnPrompt }]
        });

        try {
          const geminiRes = await aiClient.models.generateContent({
            model: primaryModel,
            contents: contents,
            config: {
              systemInstruction: systemInstruction,
              temperature: responseLength === "concise" ? 0.3 : 0.6
            }
          });

          responseText = geminiRes.text || "";
          usedModelName = primaryModel;
        } catch (err: any) {
          const errInfo = formatStrictModelError(err, primaryModel);
          return res.status(errInfo.status).json({ error: errInfo.message });
        }
      }

      if (!responseText) {
        return res.status(502).json({
          error: `لم يُرجع الموديل (${usedModelName}) رداً. يرجى اختيار موديل آخر أو إعادة المحاولة.`
        });
      }

      return res.json({
        success: true,
        reply: responseText,
        usedModel: usedModelName,
        warnings: modelWarnings
      });

    } catch (err: any) {
      console.error("AI Sentence Chat error:", err);
      return res.status(500).json({ error: err.message || "حدث خطأ أثناء الاتصال بالمساعد الذكي." });
    }
  });

  // Add in-memory caches and rate-limit cooldown for DuckDuckGo search queries
  const ddgImageCache = new Map<string, any[]>();
  const ddgVqdCache = new Map<string, { vqd: string; expiresAt: number }>();
  let ddgCooldownUntil = 0;

  // Helper to fetch live images from Wikimedia Commons when DDG or Pixabay rate limit/fail
  async function searchWikimediaImages(q: string): Promise<any[]> {
    if (!q || !q.trim()) return [];
    const cleanQ = q.trim();
    try {
      const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(cleanQ)}&gsrlimit=20&gsrnamespace=6&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=500&format=json`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "FlashcardsApp/1.0 (educational-vocab@app.internal)"
        },
        signal: AbortSignal.timeout(5000)
      });
      if (res.ok) {
        const data = await res.json();
        if (data && data.query && data.query.pages) {
          const pages = Object.values(data.query.pages) as any[];
          const results = pages
            .filter((p) => p.imageinfo && p.imageinfo[0] && p.imageinfo[0].url && !p.imageinfo[0].url.endsWith(".svg"))
            .map((p, i) => {
              const info = p.imageinfo[0];
              const imgUrl = info.url;
              const thumbUrl = info.thumburl || imgUrl;
              return {
                id: `wiki-${p.pageid || i}-${Date.now()}`,
                webformatURL: thumbUrl,
                largeImageURL: imgUrl,
                tags: p.title ? p.title.replace("File:", "").replace(/\.[^/.]+$/, "") : cleanQ
              };
            });
          return results;
        }
      }
    } catch (e) {
      // Graceful fallback without breaking
    }
    return [];
  }

  // Helper to clean search queries by stripping articles, brackets, numbers, and extra symbols
  function cleanQueryForSearch(raw: string, aggressiveness: number = 1): string {
    if (!raw) return "";
    let s = raw
      .replace(/\b(der|die|das|dem|den|des|the|a|an|le|la|les|el|un|une)\b/gi, " ")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/[0-9]+\./g, " ")
      .replace(/[/\\?#,;:!="'()_-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (aggressiveness >= 2 && s.length > 0) {
      const words = s.split(" ").filter((w) => w.length > 1);
      if (words.length > 0) {
        s = words.slice(0, 2).join(" ");
      }
    }

    return s || raw.trim();
  }

  // Helper to fetch images strictly from DuckDuckGo with query variations and return top image and candidate list
  async function fetchSingleImageFromDuckDuckGo(
    query: string,
    round: number
  ): Promise<{ imageUrl: string; candidateUrls: string[]; rateLimited?: boolean }> {
    if (!query || !query.trim()) return { imageUrl: "", candidateUrls: [] };
    const qOriginal = query.trim();
    // Round 1: Search exact original query. Round 2+: Clean articles and punctuation to improve recall
    const searchTarget = round === 1 ? qOriginal : cleanQueryForSearch(qOriginal, round >= 2 ? 2 : 1);

    const candidates: string[] = [];
    let rateLimited = false;

    // Strictly DuckDuckGo: No fallback engines to preserve search engine credibility and fidelity
    if (Date.now() >= ddgCooldownUntil) {
      try {
        const res = await searchDuckDuckGoImages(searchTarget, "1");
        if (res.rateLimited) rateLimited = true;
        if (res.hits && res.hits.length > 0) {
          res.hits.forEach((h: any) => {
            const u = h.largeImageURL || h.webformatURL || h.image || h.url;
            if (u && typeof u === "string" && u.startsWith("http") && !candidates.includes(u)) {
              candidates.push(u);
            }
          });
        }
      } catch (e) {}
    }

    const imageUrl = candidates.length > 0 ? candidates[0] : "";
    return { imageUrl, candidateUrls: candidates.slice(0, 10), rateLimited };
  }

  // Alias for backward compatibility
  const fetchSingleImageWithFallbacks = fetchSingleImageFromDuckDuckGo;

  // Coherent Desktop Browser Profiles (matching UA with Sec-Ch-Ua to prevent DDG bot fingerprint mismatches)
  interface BrowserProfile {
    ua: string;
    secChUa?: string;
    platform?: string;
  }
  const DESKTOP_BROWSER_PROFILES: BrowserProfile[] = [
    {
      ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      secChUa: '"Chromium";v="126", "Google Chrome";v="126", "Not-A.Brand";v="8"',
      platform: '"Windows"'
    },
    {
      ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15"
    },
    {
      ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0"
    },
    {
      ua: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      secChUa: '"Chromium";v="126", "Google Chrome";v="126", "Not-A.Brand";v="8"',
      platform: '"macOS"'
    }
  ];
  let browserProfileCursor = 0;
  function getNextBrowserProfile(): BrowserProfile {
    const profile = DESKTOP_BROWSER_PROFILES[browserProfileCursor % DESKTOP_BROWSER_PROFILES.length];
    browserProfileCursor++;
    return profile;
  }
  function getRandomUserAgent(): string {
    return DESKTOP_BROWSER_PROFILES[Math.floor(Math.random() * DESKTOP_BROWSER_PROFILES.length)].ua;
  }

  // Safe Adaptive AIMD Concurrent Queue (max 2 workers) with Batch Query Deduplication & Anti-Ban Pacing
  async function fetchBatchCardImages(
    cardItems: Array<{ index: number; card: any; query: string; imageUrl: string; candidateUrls?: string[] }>,
    sendProgress: (type: "status", data: { message: string; progress?: { current: number; total: number; cooldownSec?: number } }) => void,
    maxRetryRounds: number = 3
  ) {
    // Pre-fill items that already have existing candidate image lists or existing frontImage to avoid re-querying
    cardItems.forEach((item) => {
      if (item.card.autoImageCandidates && Array.isArray(item.card.autoImageCandidates) && item.card.autoImageCandidates.length > 0) {
        item.candidateUrls = item.card.autoImageCandidates;
        item.imageUrl = item.card.frontImage || item.card.autoImageCandidates[0];
      } else if (item.card.frontImage) {
        item.imageUrl = item.card.frontImage;
        item.candidateUrls = [item.card.frontImage];
      }
    });

    const totalCards = cardItems.length;
    let pendingIndices = cardItems
      .map((item, i) => (!item.imageUrl ? i : -1))
      .filter((idx) => idx !== -1);
    let retryRound = 0;

    if (pendingIndices.length === 0) {
      const alreadyFetched = cardItems.filter((item) => Boolean(item.imageUrl)).length;
      sendProgress("status", {
        message: "صور البطاقات جاهزة",
        progress: { current: alreadyFetched, total: totalCards }
      });
      return;
    }

    while (pendingIndices.length > 0 && retryRound < maxRetryRounds) {
      retryRound++;
      const currentFetched = cardItems.filter((item) => Boolean(item.imageUrl)).length;

      if (retryRound === 1) {
        sendProgress("status", {
          message: "جلب صور البطاقات...",
          progress: { current: currentFetched, total: totalCards }
        });
      } else {
        const remainingCooldownMs = Math.max(2000, ddgCooldownUntil - Date.now());
        const cooldownSeconds = Math.ceil(remainingCooldownMs / 1000);
        for (let sec = cooldownSeconds; sec > 0; sec--) {
          sendProgress("status", {
            message: "إعادة محاولة الصور المتبقية...",
            progress: { current: currentFetched, total: totalCards, cooldownSec: sec }
          });
          await new Promise((r) => setTimeout(r, 1000));
        }
      }

      // Deduplicate identical queries within the same round so each unique query is fetched once
      const queryGroups = new Map<string, { query: string; indices: number[] }>();
      for (const idx of pendingIndices) {
        const rawQ = (cardItems[idx].query || "").trim();
        if (!rawQ) continue;
        const normalizedKey = (retryRound === 1 ? rawQ : cleanQueryForSearch(rawQ, retryRound >= 2 ? 2 : 1)).toLowerCase();
        const existingGroup = queryGroups.get(normalizedKey);
        if (existingGroup) {
          existingGroup.indices.push(idx);
        } else {
          queryGroups.set(normalizedKey, { query: rawQ, indices: [idx] });
        }
      }

      const uniqueGroups = Array.from(queryGroups.values());
      const failedIndices: number[] = [];
      let nextGroupIdx = 0;
      let aimdConcurrency = retryRound === 1 ? 2 : 1;
      let consecutiveClean = 0;
      let backoffUntil = 0;
      let progressCompleted = cardItems.filter((item) => Boolean(item.imageUrl)).length;

      const maxWorkers = 2;
      const runWorker = async (workerSlot: number) => {
        // Stagger second worker so requests never hit DuckDuckGo simultaneously
        if (workerSlot > 0) {
          await new Promise((r) => setTimeout(r, 250));
        }

        while (true) {
          while (workerSlot >= aimdConcurrency && nextGroupIdx < uniqueGroups.length) {
            await new Promise((r) => setTimeout(r, 180));
          }

          const waitUntil = Math.max(backoffUntil, ddgCooldownUntil);
          if (waitUntil > Date.now()) {
            await new Promise((r) => setTimeout(r, waitUntil - Date.now()));
          }

          const myIdx = nextGroupIdx++;
          if (myIdx >= uniqueGroups.length) break;

          const group = uniqueGroups[myIdx];
          const primaryItem = cardItems[group.indices[0]];
          const frontLabel = (primaryItem.card?.frontText || group.query || "").trim();

          try {
            const res = await fetchSingleImageFromDuckDuckGo(group.query, retryRound);
            if (res.rateLimited) {
              // Drop immediately to 1 worker and back off gently so DuckDuckGo sliding window cools down
              aimdConcurrency = 1;
              consecutiveClean = 0;
              backoffUntil = Math.max(backoffUntil, Date.now() + 3000);
            } else {
              consecutiveClean++;
              if (consecutiveClean >= 8 && aimdConcurrency < 2) {
                aimdConcurrency = 2;
                consecutiveClean = 0;
              }
            }

            if (res.imageUrl) {
              for (const cIdx of group.indices) {
                cardItems[cIdx].imageUrl = res.imageUrl;
                cardItems[cIdx].candidateUrls = res.candidateUrls;
              }
              progressCompleted += group.indices.length;
            } else {
              failedIndices.push(...group.indices);
            }
          } catch {
            failedIndices.push(...group.indices);
          }

          sendProgress("status", {
            message: frontLabel ? `جلب صورة: ${frontLabel}` : "جلب صور البطاقات...",
            progress: { current: Math.min(progressCompleted, totalCards), total: totalCards }
          });

          // Safe randomized pacing per worker (240ms - 380ms) keeps 2 workers comfortably under DDG rate limit
          if (nextGroupIdx < uniqueGroups.length) {
            const jitterMs = Math.floor(Math.random() * 140) + 240;
            await new Promise((r) => setTimeout(r, jitterMs));
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(maxWorkers, uniqueGroups.length) }, (_, slot) => runWorker(slot))
      );

      pendingIndices = failedIndices;

      const newlyFetched = cardItems.filter((item) => Boolean(item.imageUrl)).length;
      if (newlyFetched === totalCards) {
        break;
      }
    }

    const finalFetched = cardItems.filter((item) => Boolean(item.imageUrl)).length;
    sendProgress("status", {
      message: "اكتمل تجهيز الصور",
      progress: { current: finalFetched, total: totalCards }
    });
  }

  // Helper to fetch keyless DuckDuckGo images with VQD caching, UA rotation, rate-limit detection, and result caching
  async function searchDuckDuckGoImages(
    q: string,
    page: string = "1",
    offsetParam?: string
  ): Promise<{ hits: any[]; nextOffset?: number; rateLimited?: boolean }> {
    if (!q || !q.trim()) return { hits: [] };

    // If DuckDuckGo has been recently rate-limited globally, bypass quietly
    if (Date.now() < ddgCooldownUntil) {
      return { hits: [], rateLimited: true };
    }

    const pageNum = parseInt(page) || 1;
    let offset = offsetParam ? parseInt(offsetParam) : (pageNum - 1) * 30;
    if (isNaN(offset)) {
      offset = (pageNum - 1) * 30;
    }

    const normalizedQ = q.trim().toLowerCase();
    const cacheKey = `${normalizedQ}_page_${pageNum}_offset_${offset}`;
    if (ddgImageCache.has(cacheKey)) {
      return { hits: ddgImageCache.get(cacheKey) || [], nextOffset: undefined };
    }

    try {
      const profile = getNextBrowserProfile();
      let vqd = "";
      const cachedVqd = ddgVqdCache.get(normalizedQ);
      if (cachedVqd && cachedVqd.expiresAt > Date.now()) {
        vqd = cachedVqd.vqd;
      }

      if (!vqd) {
        const searchUrl = `https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images`;
        const htmlHeaders: Record<string, string> = {
          "User-Agent": profile.ua,
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9"
        };
        if (profile.secChUa) {
          htmlHeaders["Sec-Ch-Ua"] = profile.secChUa;
          htmlHeaders["Sec-Ch-Ua-Mobile"] = "?0";
          htmlHeaders["Sec-Ch-Ua-Platform"] = profile.platform || '"Windows"';
        }
        const response = await fetch(searchUrl, {
          headers: htmlHeaders,
          signal: AbortSignal.timeout(4500)
        });

        if (response.status === 202 || response.status === 403 || response.status === 429) {
          if (response.status === 403 || response.status === 429) {
            ddgCooldownUntil = Date.now() + 8000;
          }
          return { hits: [], rateLimited: true };
        }

        if (!response.ok) {
          return { hits: [] };
        }

        const html = await response.text();
        const match = html.match(/vqd\s*=\s*["']([^"']+)["']/i) ||
                      html.match(/vqd\s*:\s*["']([^"']+)["']/i) ||
                      html.match(/vqd=([^&"'\s)]+)/i);
        if (!match) {
          return { hits: [] };
        }
        vqd = match[1];
      }

      // Only include offset param when offset > 0 to avoid DDG 403 bot detection on s=0
      const sParam = offset > 0 ? `&s=${offset}` : "";
      const apiUrl = `https://duckduckgo.com/i.js?l=wt-wt&o=json&q=${encodeURIComponent(q)}&vqd=${vqd}&f=,,,${sParam}&p=1`;
      const apiHeaders: Record<string, string> = {
        "User-Agent": profile.ua,
        "Accept": "application/json, text/javascript, */*; q=0.01",
        "Accept-Language": "en-US,en;q=0.9",
        "Referer": `https://duckduckgo.com/?q=${encodeURIComponent(q)}&iax=images&ia=images`
      };
      if (profile.secChUa) {
        apiHeaders["Sec-Ch-Ua"] = profile.secChUa;
        apiHeaders["Sec-Ch-Ua-Mobile"] = "?0";
        apiHeaders["Sec-Ch-Ua-Platform"] = profile.platform || '"Windows"';
      }
      const apiResponse = await fetch(apiUrl, {
        headers: apiHeaders,
        signal: AbortSignal.timeout(4500)
      });

      if (apiResponse.status === 202 || apiResponse.status === 403 || apiResponse.status === 429) {
        ddgVqdCache.delete(normalizedQ);
        if (apiResponse.status === 403 || apiResponse.status === 429) {
          ddgCooldownUntil = Date.now() + 8000;
        }
        return { hits: [], rateLimited: true };
      }

      if (!apiResponse.ok) {
        ddgVqdCache.delete(normalizedQ);
        return { hits: [] };
      }

      const data = await apiResponse.json().catch(() => null);
      if (data && data.results && Array.isArray(data.results) && data.results.length > 0) {
        // Cache active vqd token for 5 minutes for fast pagination/lookups
        ddgVqdCache.set(normalizedQ, { vqd, expiresAt: Date.now() + 5 * 60 * 1000 });

        let nextOffset: number | undefined;
        if (data.next) {
          const matchS = data.next.match(/[?&]s=([0-9]+)/);
          if (matchS) {
            nextOffset = parseInt(matchS[1]);
          }
        }

        if (nextOffset === undefined || nextOffset <= offset) {
          nextOffset = offset + data.results.length;
        }

        const hits = data.results.map((item: any, i: number) => {
          const imageUrl = item.image || item.thumbnail || `ddg-${i}`;
          const stableId = Buffer.from(imageUrl).toString("base64").replace(/[^a-zA-Z0-9]/g, "").slice(0, 40);
          return {
            id: `ddg-${stableId}`,
            webformatURL: item.thumbnail || item.image,
            largeImageURL: item.image,
            tags: item.title || q
          };
        });

        // Cache the hits
        ddgImageCache.set(cacheKey, hits);

        return { hits, nextOffset };
      }

      return { hits: [] };
    } catch (err) {
      return { hits: [] };
    }
  }

  // API Route - Image Search proxy with dynamic provider support (DuckDuckGo or Pixabay or Wikimedia)
  app.get("/api/images", async (req, res) => {
    const q = req.query.q as string || "";
    const page = req.query.page as string || "1";
    const offsetParam = req.query.offset as string || "";
    const provider = req.query.provider as string || "duckduckgo";
    const customKey = req.query.customKey as string || "";
    const pixabayKey = customKey || process.env.PIXABAY_API_KEY;

    try {
      // 1. Pixabay Provider handling
      if (provider === "pixabay") {
        if (pixabayKey && pixabayKey.length > 5) {
          try {
            const url = `https://pixabay.com/api/?key=${pixabayKey}&q=${encodeURIComponent(q)}&image_type=photo&per_page=24&page=${page}`;
            const response = await fetch(url);
            if (response.ok) {
              const data = await response.json();
              if (data && data.hits) {
                return res.json({
                  hits: data.hits.map((item: any) => ({
                    id: `pixabay-${item.id}`,
                    webformatURL: item.webformatURL,
                    largeImageURL: item.largeImageURL,
                    tags: item.tags
                  })),
                  totalHits: data.totalHits || data.hits.length
                });
              }
            }
          } catch (err) {
            // Fallback to subsequent providers
          }
        }
      }

      // 2. DuckDuckGo Provider handling (Strict: No fallbacks to preserve credibility)
      if (provider === "duckduckgo") {
        if (Date.now() >= ddgCooldownUntil) {
          const { hits, nextOffset } = await searchDuckDuckGoImages(q, page, offsetParam);
          if (hits && hits.length > 0) {
            return res.json({ hits: hits, totalHits: hits.length * 5, nextOffset });
          }
        }
        // If DuckDuckGo returns no results or fails, return empty array directly without any fallback
        return res.json({ hits: [], totalHits: 0 });
      }

      // 3. Wikimedia Provider handling (only if user explicitly selected wikimedia)
      if (provider === "wikimedia") {
        const wikiHits = await searchWikimediaImages(q);
        if (wikiHits && wikiHits.length > 0) {
          return res.json({ hits: wikiHits, totalHits: wikiHits.length });
        }
        return res.json({ hits: [], totalHits: 0 });
      }

      // Default: Return empty results
      return res.json({ hits: [], totalHits: 0 });
    } catch (err) {
      console.error("[API Images] Error in image route:", err);
      res.status(500).json({ error: "Failed to load images" });
    }
  });

  // API Route - Image Proxy to download and serve external image bytes directly (bypasses CORS blocks for offline local caching)
  app.get("/api/proxy-image", async (req, res) => {
    const targetUrl = req.query.url as string || "";
    if (!targetUrl || !targetUrl.startsWith("http")) {
      return res.status(400).send("رابط صورة غير صالحة");
    }

    try {
      const userAgent = getRandomUserAgent();
      let refererOrigin = "";
      try {
        refererOrigin = `${new URL(targetUrl).origin}/`;
      } catch {}
      const response = await fetch(targetUrl, {
        headers: {
          "User-Agent": userAgent,
          "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
          ...(refererOrigin ? { "Referer": refererOrigin } : {})
        },
        signal: AbortSignal.timeout(5000)
      });

      if (!response.ok) {
        return res.status(response.status).send("فشل جلب الصورة من المصدر");
      }

      const contentType = response.headers.get("content-type") || "image/jpeg";
      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      res.setHeader("Content-Type", contentType);
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.send(buffer);
    } catch (err: any) {
      // Gracefully handle unreachable host, DNS error, or timeout without throwing loud errors
      res.status(502).send("تعذر جلب الصورة من الرابط الخارجي المتردد");
    }
  });

  // API Route - Check current and live AI provider quotas/rate limits
  app.get("/api/ai-quota-check", async (req, res) => {
    const refresh = req.query.refresh === "true";
    const customApiKey = req.query.customApiKey as string || "";
    
    if (refresh) {
      // Perform live lightweight pings to extract fresh headers
      const groqKey = customApiKey || process.env.GROQ_API_KEY || "";
      const geminiKey = customApiKey || process.env.GEMINI_API_KEY || "";

      // 1. Ping Groq if key exists
      if (groqKey) {
        try {
          const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${groqKey}`
            },
            body: JSON.stringify({
              model: "gemma2-9b-it", // cheaper and faster ping
              messages: [{ role: "user", content: "ping" }],
              max_tokens: 1
            })
          });

          if (response.ok) {
            const groqRateLimits = {
              limitRequests: response.headers.get("x-ratelimit-limit-requests") || response.headers.get("ratelimit-limit-requests") || "",
              limitTokens: response.headers.get("x-ratelimit-limit-tokens") || response.headers.get("ratelimit-limit-tokens") || "",
              remainingRequests: response.headers.get("x-ratelimit-remaining-requests") || response.headers.get("ratelimit-remaining-requests") || "",
              remainingTokens: response.headers.get("x-ratelimit-remaining-tokens") || response.headers.get("ratelimit-remaining-tokens") || "",
              resetRequests: response.headers.get("x-ratelimit-reset-requests") || response.headers.get("ratelimit-reset-requests") || "",
              resetTokens: response.headers.get("x-ratelimit-reset-tokens") || response.headers.get("ratelimit-reset-tokens") || "",
            };

            globalRateLimitsCache.groq = {
              rateLimits: groqRateLimits,
              rawHeaders: extractRateLimitHeaders(response.headers)
            };
            globalRateLimitsCache.lastUpdated = new Date().toISOString();
          }
        } catch (groqPingErr) {
          console.error("Groq live quota ping failed:", groqPingErr);
        }
      }

      // 2. Ping Gemini if key exists
      if (geminiKey) {
        try {
          const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=${geminiKey}`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "User-Agent": "aistudio-build"
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: "ping" }] }],
              generationConfig: { maxOutputTokens: 1 }
            })
          });

          if (response.ok) {
            const geminiRateLimits = {
              limitRequests: response.headers.get("x-ratelimit-limit-requests") || response.headers.get("ratelimit-limit-requests") || "",
              limitTokens: response.headers.get("x-ratelimit-limit-tokens") || response.headers.get("ratelimit-limit-tokens") || "",
              remainingRequests: response.headers.get("x-ratelimit-remaining-requests") || response.headers.get("ratelimit-remaining-requests") || "",
              remainingTokens: response.headers.get("x-ratelimit-remaining-tokens") || response.headers.get("ratelimit-remaining-tokens") || "",
              resetRequests: response.headers.get("x-ratelimit-reset-requests") || response.headers.get("ratelimit-reset-requests") || "",
              resetTokens: response.headers.get("x-ratelimit-reset-tokens") || response.headers.get("ratelimit-reset-tokens") || "",
            };

            globalRateLimitsCache.gemini = {
              rateLimits: geminiRateLimits,
              rawHeaders: extractRateLimitHeaders(response.headers)
            };
            globalRateLimitsCache.lastUpdated = new Date().toISOString();
          }
        } catch (geminiPingErr) {
          console.error("Gemini live quota ping failed:", geminiPingErr);
        }
      }
    }

    res.json({
      status: "success",
      cache: globalRateLimitsCache
    });
  });

  // API Route - Get intelligent sliding window usage stats and log list
  app.get("/api/ai-usage-stats", (req, res) => {
    try {
      const stats = getSlidingWindowStatus();
      res.json({
        status: "success",
        totalTokens24h: stats.totalTokens24h,
        totalRequests24h: stats.totalRequests24h,
        tokenLimit: stats.tokenLimit,
        requestLimit: stats.requestLimit,
        isBlocked: stats.isBlocked,
        resetInSeconds: stats.resetInSeconds,
        resetInFormatted: stats.resetInFormatted,
        recentLogs: stats.activeLogs.slice(-15).reverse()
      });
    } catch (e) {
      console.error("Failed to load sliding window usage stats:", e);
      res.status(500).json({ error: "Failed to load sliding window usage stats" });
    }
  });

  registerWritingDuelRoutes(app);
  registerReelsRoutes(app);
  registerAsrRoutes(app);

  const httpServer = http.createServer(app);
  const disableHmr =
    process.env.DISABLE_HMR === "true" ||
    Boolean(process.env.K_SERVICE || process.env.APP_URL);
  if (disableHmr && !process.env.DISABLE_HMR) {
    process.env.DISABLE_HMR = "true";
  }

  // Setup Vite development middleware
  if (process.env.NODE_ENV !== "production") {
    app.get(["/dev-sw.js", "/sw.js"], (_req, res) => {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.send(`
        self.addEventListener("install", () => { self.skipWaiting(); });
        self.addEventListener("activate", (event) => {
          event.waitUntil((async () => {
            try {
              const keys = await caches.keys();
              await Promise.all(keys.map((k) => caches.delete(k)));
            } catch {}
            try {
              await self.registration.unregister();
            } catch {}
          })());
        });
      `);
    });
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        watch: disableHmr
          ? null
          : {
              ignored: [
                '**/*.json',
                '**/media_files.json',
                '**/media_folders.json',
                '**/active_sessions.json',
                '**/db.json',
                '**/shared_decks.json',
                '**/direct_shares.json',
                '**/token_usage_log.json',
                '**/users.json',
                '**/voice_profiles.json',
                '**/uploads/**',
                '**/piper/**',
                '**/runtime_voices/**',
                '**/dev-dist/**'
              ]
            }
      },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith("index.html") || filePath.endsWith("sw.js")) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
          }
        },
      })
    );
    app.get("*", (req, res) => {
      if (
        req.path.startsWith("/assets/") ||
        /\.(js|mjs|css|map|wasm|png|jpg|jpeg|svg|ico|json|webmanifest)$/i.test(req.path)
      ) {
        return res.status(404).end();
      }
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const getLocalLanIps = (): string[] => {
    const ips = new Set<string>();
    try {
      const nets = os.networkInterfaces();
      for (const ifaceList of Object.values(nets)) {
        if (!ifaceList) continue;
        for (const info of ifaceList) {
          if (info.family === "IPv4" && !info.internal && info.address) {
            ips.add(info.address);
          }
        }
      }
    } catch {}
    return Array.from(ips).sort();
  };

  const getOrCreateLocalTlsCredentials = async (): Promise<{ private: string; cert: string; ips: string[] } | null> => {
    try {
      const certFilePath = path.join(process.cwd(), ".local_https_cert.json");
      const currentIps = getLocalLanIps();
      const now = Date.now();

      if (fs.existsSync(certFilePath)) {
        try {
          const cached = JSON.parse(fs.readFileSync(certFilePath, "utf-8"));
          const cachedIps: string[] = Array.isArray(cached?.ips) ? cached.ips : [];
          const ipsMatch = currentIps.every((ip) => cachedIps.includes(ip));
          const notExpired = typeof cached?.expiresAt === "number" && cached.expiresAt > now + 7 * 24 * 60 * 60 * 1000;
          if (cached?.private && cached?.cert && ipsMatch && notExpired) {
            return { private: cached.private, cert: cached.cert, ips: currentIps };
          }
        } catch {}
      }

      const notAfterDate = new Date(now + 365 * 24 * 60 * 60 * 1000);
      const host = os.hostname();
      let generatedPrivate = "";
      let generatedCert = "";

      const selfsignedMod: any = await import("selfsigned").catch(() => null);
      if (selfsignedMod?.generate) {
        const altNames: Array<{ type: 2 | 7; value?: string; ip?: string }> = [
          { type: 2, value: "localhost" },
          { type: 7, ip: "127.0.0.1" },
          { type: 7, ip: "::1" }
        ];
        if (host && host !== "localhost") {
          altNames.push({ type: 2, value: host });
        }
        for (const ip of currentIps) {
          altNames.push({ type: 7, ip });
        }

        const pems = await selfsignedMod.generate(
          [{ name: "commonName", value: currentIps[0] || "localhost" }],
          {
            keyType: "ec",
            curve: "P-256",
            algorithm: "sha256",
            notAfterDate,
            extensions: [
              { name: "basicConstraints", cA: false },
              { name: "keyUsage", digitalSignature: true, keyEncipherment: true },
              { name: "extKeyUsage", serverAuth: true },
              { name: "subjectAltName", altNames }
            ]
          }
        );
        generatedPrivate = pems.private;
        generatedCert = pems.cert;
      } else {
        // Fallback to OpenSSL CLI when selfsigned package is not yet installed in node_modules
        const tmpPrefix = path.join(os.tmpdir(), `studysmarter-tls-${process.pid}-${Date.now()}`);
        const cnfPath = `${tmpPrefix}.cnf`;
        const keyPath = `${tmpPrefix}.key`;
        const certPath = `${tmpPrefix}.crt`;
        try {
          const dnsEntries = ["localhost", ...(host && host !== "localhost" ? [host] : [])];
          const ipEntries = ["127.0.0.1", "::1", ...currentIps];
          const altLines = [
            ...dnsEntries.map((d, i) => `DNS.${i + 1} = ${d}`),
            ...ipEntries.map((ip, i) => `IP.${i + 1} = ${ip}`)
          ];
          const cnfContent = [
            "[req]",
            "distinguished_name = dn",
            "x509_extensions = v3_req",
            "prompt = no",
            "",
            "[dn]",
            `CN = ${currentIps[0] || "localhost"}`,
            "",
            "[v3_req]",
            "basicConstraints = CA:FALSE",
            "keyUsage = digitalSignature, keyEncipherment",
            "extendedKeyUsage = serverAuth",
            "subjectAltName = @alt_names",
            "",
            "[alt_names]",
            ...altLines,
            ""
          ].join("\n");
          fs.writeFileSync(cnfPath, cnfContent, "utf-8");
          await execFileAsync(
            "openssl",
            [
              "req",
              "-x509",
              "-newkey",
              "rsa:2048",
              "-nodes",
              "-keyout",
              keyPath,
              "-out",
              certPath,
              "-days",
              "365",
              "-config",
              cnfPath,
              "-extensions",
              "v3_req"
            ],
            { timeout: 15000 }
          );
          generatedPrivate = fs.readFileSync(keyPath, "utf-8");
          generatedCert = fs.readFileSync(certPath, "utf-8");
        } finally {
          for (const f of [cnfPath, keyPath, certPath]) {
            try { if (fs.existsSync(f)) fs.unlinkSync(f); } catch {}
          }
        }
      }

      if (!generatedPrivate || !generatedCert) {
        return null;
      }

      try {
        fs.writeFileSync(
          certFilePath,
          JSON.stringify({
            private: generatedPrivate,
            cert: generatedCert,
            ips: currentIps,
            expiresAt: notAfterDate.getTime()
          }),
          "utf-8"
        );
      } catch {}

      return { private: generatedPrivate, cert: generatedCert, ips: currentIps };
    } catch (err) {
      console.warn("[Local HTTPS] Could not generate local TLS certificate, falling back to HTTP only:", err);
      return null;
    }
  };

  const tlsCreds = await getOrCreateLocalTlsCredentials();
  const httpsServer = tlsCreds ? https.createServer({ key: tlsCreds.private, cert: tlsCreds.cert }, app) : null;
  httpServer.keepAliveTimeout = 65000;
  httpServer.headersTimeout = 66000;
  if (httpsServer) {
    httpsServer.keepAliveTimeout = 65000;
    httpsServer.headersTimeout = 66000;
  }
  attachWritingDuelWebSocket(httpServer, httpsServer);

  const onListening = () => {
    console.log(`Server is running at http://localhost:${PORT}`);
    if (httpsServer) {
      const lanIps = tlsCreds?.ips || [];
      console.log(`[HTTPS Ready] Local TLS active on same port (${PORT}): https://localhost:${PORT}`);
      for (const ip of lanIps) {
        console.log(`[Mobile HTTPS URL] https://${ip}:${PORT}`);
      }
    }
    console.log(`[Piper Server] Ready. Running background verification for Piper binaries and default models...`);
    repairPiperServerCore().then((res) => {
      console.log(`[Piper Server Startup Check] Verification complete. Executable status: ${res.success}`);
    }).catch((err) => {
      console.warn(`[Piper Server Startup Check] Non-blocking startup check error:`, err);
    });
  };

  if (httpsServer) {
    const dualServer = net.createServer((socket) => {
      socket.setNoDelay(true);
      socket.setKeepAlive(true, 30000);
      socket.on("error", () => {});
      const onReadable = () => {
        const chunk = socket.read();
        if (chunk === null) {
          if (socket.readableEnded || socket.destroyed) {
            socket.destroy();
          } else {
            socket.once("readable", onReadable);
          }
          return;
        }
        socket.unshift(chunk);
        if (chunk[0] === 0x16) {
          httpsServer.emit("connection", socket);
        } else {
          httpServer.emit("connection", socket);
        }
      };
      socket.once("readable", onReadable);
    });
    dualServer.listen(PORT, "0.0.0.0", onListening);
  } else {
    httpServer.listen(PORT, "0.0.0.0", onListening);
  }
}

startServer();
