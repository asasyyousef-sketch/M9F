import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  X,
  Film,
  Play,
  Pause,
  Download,
  RefreshCw,
  Volume2,
  VolumeX,
  Image as ImageIcon,
  Check,
  Loader2,
  Sparkles,
  Dices,
  Move,
  RotateCcw,
  AlignCenterHorizontal,
  LayoutTemplate,
  ChevronDown,
  Undo2,
  BookmarkPlus,
  Layers,
  Wand2,
  FolderOpen,
  Palette,
  SlidersHorizontal,
  ListChecks,
  Upload,
  Trash2,
  Phone,
  Flag,
} from "lucide-react";
import { Flashcard } from "../types";
import { useAuth } from "../context/AuthContext";
import { fetchAudioBlob } from "./Modals";

type ReelThemeId = "modern_blue" | "dark_neon" | "cartoon_warm";
type ReelTemplateId = "quiz_de_to_ar" | "quiz_ar_to_de";
type ReelFontId = "alexandria" | "cairo" | "tajawal" | "ibm_plex" | "readex";
type ReelVoiceTiming = "question" | "answer" | "both";
type ReelPartKey =
  | "header"
  | "wordImage"
  | "wordCard"
  | "timer"
  | "options"
  | "handle"
  | "logo"
  | "contact"
  | "footer";
type DistractorSourceMode = "folder_only" | "ai_bank";
type StudioTabId = "layout" | "options" | "style" | "cards";

const REEL_FONTS: Record<ReelFontId, { label: string; family: string; stack: string }> = {
  alexandria: {
    label: "أليكساندريا",
    family: "Alexandria",
    stack: "'Alexandria', 'Cairo', 'Tajawal', sans-serif",
  },
  cairo: {
    label: "كايرو",
    family: "Cairo",
    stack: "'Cairo', 'Alexandria', 'Tajawal', sans-serif",
  },
  tajawal: {
    label: "تجول",
    family: "Tajawal",
    stack: "'Tajawal', 'Cairo', 'Alexandria', sans-serif",
  },
  ibm_plex: {
    label: "آي بي إم",
    family: "IBM Plex Sans Arabic",
    stack: "'IBM Plex Sans Arabic', 'Cairo', 'Alexandria', sans-serif",
  },
  readex: {
    label: "ريديكس",
    family: "Readex Pro",
    stack: "'Readex Pro', 'Cairo', 'Alexandria', sans-serif",
  },
};

async function ensureCanvasFontLoaded(fontId: ReelFontId): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  const f = REEL_FONTS[fontId] || REEL_FONTS.alexandria;
  try {
    await Promise.all([
      document.fonts.load(`400 40px "${f.family}"`, "أبجد هوز 123 ABC"),
      document.fonts.load(`700 40px "${f.family}"`, "أبجد هوز 123 ABC"),
      document.fonts.load(`800 48px "${f.family}"`, "أبجد هوز 123 ABC"),
    ]);
    await document.fonts.ready;
  } catch {}
}

interface ReelPartTransform {
  x: number; // horizontal offset from canvas center (1080 / 2)
  y: number; // top Y coordinate on 1080x1920 canvas
  scale: number; // 0.55..1.5 (uniform overall scale)
  widthScale: number; // 0.55..1.65 (independent width multiplier)
  heightScale: number; // 0.55..1.65 (independent height multiplier)
}

type ReelsLayoutConfig = Record<ReelPartKey, ReelPartTransform>;

interface PartBoundingBox {
  key: ReelPartKey;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ReelQuestionItem {
  card: Flashcard;
  options: string[];
  correctIndex: number;
  included: boolean;
}

interface ReelsVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceCards: Flashcard[];
  allLibraryCards: Flashcard[];
  folderName?: string;
}

const DEFAULT_LAYOUT: ReelsLayoutConfig = {
  header: { x: 0, y: 238, scale: 1, widthScale: 1, heightScale: 1 },
  wordImage: { x: 0, y: 386, scale: 1, widthScale: 1, heightScale: 1 },
  wordCard: { x: 0, y: 998, scale: 1, widthScale: 1, heightScale: 1 },
  timer: { x: -372, y: 52, scale: 1, widthScale: 1, heightScale: 1 },
  options: { x: 0, y: 1146, scale: 1, widthScale: 1, heightScale: 1 },
  handle: { x: 0, y: 1852, scale: 1, widthScale: 1, heightScale: 1 },
  logo: { x: 400, y: 215, scale: 1, widthScale: 1, heightScale: 1 },
  contact: { x: 0, y: 1834, scale: 1, widthScale: 1, heightScale: 1 },
  footer: { x: 0, y: 1844, scale: 1, widthScale: 1, heightScale: 1 },
};

const DEFAULT_LAYOUT_AR_TO_DE: ReelsLayoutConfig = {
  header: { x: 0, y: 238, scale: 1, widthScale: 1, heightScale: 1 },
  wordImage: { x: 0, y: 386, scale: 1, widthScale: 1, heightScale: 1 },
  wordCard: { x: 0, y: 998, scale: 1, widthScale: 1, heightScale: 1 },
  timer: { x: -372, y: 52, scale: 1, widthScale: 1, heightScale: 1 },
  options: { x: 0, y: 1146, scale: 1, widthScale: 1, heightScale: 1 },
  handle: { x: 0, y: 1852, scale: 1, widthScale: 1, heightScale: 1 },
  logo: { x: 400, y: 215, scale: 1, widthScale: 1, heightScale: 1 },
  contact: { x: 0, y: 1834, scale: 1, widthScale: 1, heightScale: 1 },
  footer: { x: 0, y: 1844, scale: 1, widthScale: 1, heightScale: 1 },
};

const PART_LABELS: Array<{ key: ReelPartKey; label: string }> = [
  { key: "header", label: "العنوان" },
  { key: "wordImage", label: "الصورة" },
  { key: "wordCard", label: "النص" },
  { key: "timer", label: "العداد" },
  { key: "options", label: "الخيارات" },
  { key: "footer", label: "الفوتر" },
  { key: "handle", label: "الصفحة" },
  { key: "logo", label: "الشعار" },
  { key: "contact", label: "التواصل" },
];

const LAYOUT_STORAGE_KEY = "reels_custom_layout_v3";
const LAYOUT_STORAGE_KEY_AR_TO_DE = "reels_custom_layout_ar_de_v3";
const PRESETS_STORAGE_KEY = "reels_layout_presets_v1";
const REELS_AUDIO_CACHE_NAME = "tts-audio-cache-v1";
const BRAND_LOGO_STORAGE_KEY = "reels_brand_logo_v1";
const WHATSAPP_NUMBER_STORAGE_KEY = "reels_whatsapp_number_v1";
const SHOW_LOGO_VIDEO_KEY = "reels_show_logo_video_v1";
const SHOW_CONTACT_VIDEO_KEY = "reels_show_contact_video_v1";
const SHOW_FOOTER_STORAGE_KEY = "reels_show_footer_v1";
const TRANSPARENT_IMAGE_BG_KEY = "reels_transparent_image_bg_v1";
const SHOW_OUTRO_STORAGE_KEY = "reels_show_outro_v1";
const OUTRO_SEC_STORAGE_KEY = "reels_outro_sec_v1";
const OUTRO_TITLE_STORAGE_KEY = "reels_outro_title_v1";

function getCardImageCandidates(card: Flashcard): string[] {
  const list = [
    card.frontImage,
    card.backImage,
    ...(Array.isArray(card.autoImageCandidates) ? card.autoImageCandidates : []),
  ]
    .map((u) => (typeof u === "string" ? u.trim() : ""))
    .filter(Boolean);
  return Array.from(new Set(list));
}

function getCardImageMapKey(card: Flashcard): string {
  return card.id || `${card.frontText || ""}::${card.backText || ""}`;
}

interface ReelLayoutPreset {
  id: string;
  name: string;
  layout: ReelsLayoutConfig;
  templateId: ReelTemplateId;
  createdAt: number;
}

function sanitizeLayoutConfig(rawLayout: unknown, tpl: ReelTemplateId = "quiz_de_to_ar"): ReelsLayoutConfig {
  const base = getDefaultLayoutForTemplate(tpl);
  const parsed = rawLayout && typeof rawLayout === "object" ? (rawLayout as Record<string, any>) : {};
  const merged: ReelsLayoutConfig = base;
  (Object.keys(DEFAULT_LAYOUT) as ReelPartKey[]).forEach((k) => {
    const item = parsed?.[k];
    if (item && typeof item === "object") {
      merged[k] = {
        x: typeof item.x === "number" && Number.isFinite(item.x) ? item.x : base[k].x,
        y: typeof item.y === "number" && Number.isFinite(item.y) ? item.y : base[k].y,
        scale:
          typeof item.scale === "number" && Number.isFinite(item.scale)
            ? Math.min(1.5, Math.max(0.55, item.scale))
            : base[k].scale,
        widthScale:
          typeof item.widthScale === "number" && Number.isFinite(item.widthScale)
            ? Math.min(1.65, Math.max(0.55, item.widthScale))
            : base[k].widthScale,
        heightScale:
          typeof item.heightScale === "number" && Number.isFinite(item.heightScale)
            ? Math.min(1.65, Math.max(0.55, item.heightScale))
            : base[k].heightScale,
      };
    }
  });
  return merged;
}

function loadLayoutPresets(): ReelLayoutPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.id === "string" && typeof p.name === "string" && p.layout)
      .map((p) => ({
        id: p.id,
        name: p.name,
        templateId: p.templateId === "quiz_ar_to_de" ? "quiz_ar_to_de" : "quiz_de_to_ar",
        layout: sanitizeLayoutConfig(p.layout, p.templateId === "quiz_ar_to_de" ? "quiz_ar_to_de" : "quiz_de_to_ar"),
        createdAt: typeof p.createdAt === "number" ? p.createdAt : Date.now(),
      }));
  } catch {
    return [];
  }
}

function getDefaultLayoutForTemplate(tpl: ReelTemplateId): ReelsLayoutConfig {
  return tpl === "quiz_ar_to_de"
    ? structuredClone(DEFAULT_LAYOUT_AR_TO_DE)
    : structuredClone(DEFAULT_LAYOUT);
}

function getLayoutStorageKey(tpl: ReelTemplateId): string {
  return tpl === "quiz_ar_to_de" ? LAYOUT_STORAGE_KEY_AR_TO_DE : LAYOUT_STORAGE_KEY;
}

function stripWordEmojis(str: string): string {
  return (str || "")
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}\u{1FA00}-\u{1FAFF}\u{FE0F}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function getVoiceCacheKey(text: string, lang: string): string {
  const clean = stripWordEmojis(text);
  const langShort = (lang || "de").toLowerCase().split(/[-_]/)[0] || "de";
  return `${clean}::${langShort}`;
}

function getCardSpokenText(card: Flashcard, includeArticle: boolean): string {
  const rawFront = stripWordEmojis(card.frontText || "");
  if (!rawFront) return "";
  const artRaw = (card.correctArticle || "").trim().toLowerCase();
  const spokenArt =
    artRaw === "die-plural" ? "die" : ["der", "die", "das"].includes(artRaw) ? artRaw : "";
  const match = rawFront.match(/^(der|die|das)\s+(.+)$/i);

  if (includeArticle) {
    if (match) return rawFront;
    if (spokenArt) return `${spokenArt} ${rawFront}`;
    return rawFront;
  } else {
    if (match && (spokenArt || rawFront.trim().split(/\s+/).length === 2)) {
      return match[2].trim();
    }
    return rawFront;
  }
}

function loadSavedLayout(tpl: ReelTemplateId = "quiz_de_to_ar"): ReelsLayoutConfig {
  try {
    const raw = localStorage.getItem(getLayoutStorageKey(tpl));
    if (!raw) return getDefaultLayoutForTemplate(tpl);
    return sanitizeLayoutConfig(JSON.parse(raw), tpl);
  } catch {
    return getDefaultLayoutForTemplate(tpl);
  }
}

const FALLBACK_DISTRACTORS = [
  "الطاولة",
  "المفتاح",
  "النافذة",
  "الكتاب",
  "القطار",
  "الصباح",
  "القهوة",
  "الحديقة",
  "المدرسة",
  "المستشفى",
  "الصديق",
  "الرحلة",
  "الرسالة",
  "المطبخ",
  "الساعة",
  "المطار",
];

const FALLBACK_GERMAN_DISTRACTORS = [
  "der Tisch",
  "das Buch",
  "die Lampe",
  "der Zug",
  "das Fenster",
  "der Schlüssel",
  "die Straße",
  "das Haus",
  "der Stuhl",
  "die Tasche",
  "der Apfel",
  "das Wasser",
  "die Schule",
  "der Bahnhof",
  "die Uhr",
  "das Zimmer",
];

const REEL_THEMES: Record<
  ReelThemeId,
  {
    label: string;
    bgTop: string;
    bgBottom: string;
    accent: string;
    cardBg: string;
    cardBorder: string;
    textPrimary: string;
    optionBg: string;
    optionText: string;
    correctBg: string;
    badgeBg: string;
    badgeText: string;
  }
> = {
  modern_blue: {
    label: "أزرق احترافي",
    bgTop: "#070B19",
    bgBottom: "#19156B",
    accent: "#1DC8FF",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(255, 255, 255, 0.14)",
    textPrimary: "#FFFFFF",
    optionBg: "rgba(33, 38, 49, 0.92)",
    optionText: "#FFFFFF",
    correctBg: "#10B981",
    badgeBg: "rgba(255, 255, 255, 0.14)",
    badgeText: "#FFFFFF",
  },
  dark_neon: {
    label: "ليلي نيون",
    bgTop: "#09090B",
    bgBottom: "#312E81",
    accent: "#38BDF8",
    cardBg: "#18181B",
    cardBorder: "#3F3F46",
    textPrimary: "#FAFAFA",
    optionBg: "#27272A",
    optionText: "#FAFAFA",
    correctBg: "#10B981",
    badgeBg: "rgba(56, 189, 248, 0.2)",
    badgeText: "#E0F2FE",
  },
  cartoon_warm: {
    label: "كارتوني دافئ",
    bgTop: "#FEF3C7",
    bgBottom: "#FDE68A",
    accent: "#F97316",
    cardBg: "#FFFFFF",
    cardBorder: "#0F172A",
    textPrimary: "#0F172A",
    optionBg: "#FFFDF8",
    optionText: "#0F172A",
    correctBg: "#22C55E",
    badgeBg: "#0F172A",
    badgeText: "#FEF3C7",
  },
};

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function getCardCorrectAnswer(
  card: Flashcard,
  templateId: ReelTemplateId,
  includeArticle: boolean
): string {
  if (templateId === "quiz_ar_to_de") {
    return getCardSpokenText(card, includeArticle) || (card.frontText || "").trim() || "Antwort";
  }
  return (card.backText || "").trim() || "إجابة";
}

function buildOptionsForCard(
  card: Flashcard,
  folderCards: Flashcard[],
  templateId: ReelTemplateId = "quiz_de_to_ar",
  includeArticle: boolean = true,
  distractorSource: DistractorSourceMode = "folder_only",
  aiWords: string[] = []
): { options: string[]; correctIndex: number } {
  const correct = getCardCorrectAnswer(card, templateId, includeArticle);
  const correctLower = correct.toLowerCase();

  let picked: string[] = [];
  if (distractorSource === "ai_bank" && aiWords.length > 0) {
    const aiFiltered = shuffleArray(
      Array.from(new Set(aiWords.map((w) => w.trim()).filter(Boolean))).filter(
        (w) => w.toLowerCase() !== correctLower
      )
    );
    picked = aiFiltered.slice(0, 3);
  }

  // Strictly pull from folder's own cards (never leave the folder in folder_only mode)
  if (picked.length < 3) {
    const folderPool = Array.from(
      new Set(
        folderCards
          .map((c) => getCardCorrectAnswer(c, templateId, includeArticle))
          .filter(
            (txt) =>
              txt &&
              txt.toLowerCase() !== correctLower &&
              !picked.some((p) => p.toLowerCase() === txt.toLowerCase())
          )
      )
    );
    const needed = 3 - picked.length;
    picked.push(...shuffleArray(folderPool).slice(0, needed));
  }

  while (picked.length < 3) {
    picked.push(templateId === "quiz_ar_to_de" ? `Wort ${picked.length + 1}` : `خيار ${picked.length + 1}`);
  }

  const combined = shuffleArray([
    { text: correct, isCorrect: true },
    ...picked.slice(0, 3).map((t) => ({ text: t, isCorrect: false })),
  ]);

  return {
    options: combined.map((o) => o.text),
    correctIndex: combined.findIndex((o) => o.isCorrect),
  };
}

// Programmatic round-robin distributor across a 50-word AI bank (or strict folder-only pool)
function assignOptionsBatch(
  items: ReelQuestionItem[],
  folderCards: Flashcard[],
  templateId: ReelTemplateId,
  includeArticle: boolean,
  distractorSource: DistractorSourceMode,
  aiWords: string[]
): ReelQuestionItem[] {
  if (distractorSource === "folder_only" || aiWords.length === 0) {
    return items.map((q) => {
      const { options, correctIndex } = buildOptionsForCard(
        q.card,
        folderCards,
        templateId,
        includeArticle,
        "folder_only",
        []
      );
      return { ...q, options, correctIndex };
    });
  }

  // Build shuffled cycle deck of AI words so all 50 words distribute fairly without clustering repeats
  let bankQueue = shuffleArray(Array.from(new Set(aiWords.map((w) => w.trim()).filter(Boolean))));
  let slotCycle = shuffleArray([0, 1, 2, 3]);
  let slotIdx = 0;

  return items.map((q) => {
    const correct = getCardCorrectAnswer(q.card, templateId, includeArticle);
    const correctLower = correct.toLowerCase();
    const chosen: string[] = [];

    let guard = 0;
    while (chosen.length < 3 && guard < bankQueue.length * 3 + 20) {
      guard++;
      if (bankQueue.length === 0) {
        bankQueue = shuffleArray(Array.from(new Set(aiWords.map((w) => w.trim()).filter(Boolean))));
      }
      const nextWord = bankQueue.shift()!;
      const lower = nextWord.toLowerCase();
      if (lower === correctLower || chosen.some((c) => c.toLowerCase() === lower)) {
        continue;
      }
      chosen.push(nextWord);
    }

    // Only fill from folderCards if AI bank happened to have fewer than 3 unique distractors
    if (chosen.length < 3) {
      const folderPool = Array.from(
        new Set(
          folderCards
            .map((c) => getCardCorrectAnswer(c, templateId, includeArticle))
            .filter(
              (txt) =>
                txt &&
                txt.toLowerCase() !== correctLower &&
                !chosen.some((c) => c.toLowerCase() === txt.toLowerCase())
            )
        )
      );
      chosen.push(...shuffleArray(folderPool).slice(0, 3 - chosen.length));
    }
    while (chosen.length < 3) {
      chosen.push(templateId === "quiz_ar_to_de" ? `Wort ${chosen.length + 1}` : `خيار ${chosen.length + 1}`);
    }

    if (slotIdx >= slotCycle.length) {
      slotCycle = shuffleArray([0, 1, 2, 3]);
      slotIdx = 0;
    }
    const targetCorrectSlot = slotCycle[slotIdx++];
    const options: string[] = [];
    let dPtr = 0;
    for (let i = 0; i < 4; i++) {
      if (i === targetCorrectSlot) {
        options.push(correct);
      } else {
        options.push(chosen[dPtr++]);
      }
    }

    return {
      ...q,
      options,
      correctIndex: targetCorrectSlot,
    };
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines.slice(0, maxLines);
}

const staticBgCanvasCache = new Map<string, HTMLCanvasElement>();

function getStaticBackgroundCanvas(W: number, H: number, themeId: ReelThemeId): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const key = `${themeId}:${W}x${H}`;
  const cached = staticBgCanvasCache.get(key);
  if (cached) return cached;

  const offscreen = document.createElement("canvas");
  offscreen.width = W;
  offscreen.height = H;
  const bctx = offscreen.getContext("2d");
  if (!bctx) return null;

  const theme = REEL_THEMES[themeId];
  const grad = bctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  bctx.fillStyle = grad;
  bctx.fillRect(0, 0, W, H);

  bctx.save();
  bctx.globalAlpha = themeId === "cartoon_warm" ? 0.09 : 0.08;
  bctx.fillStyle = themeId === "cartoon_warm" ? theme.accent : "#2563EB";
  bctx.beginPath();
  bctx.arc(W * 0.88, H * 0.14, 280, 0, Math.PI * 2);
  bctx.fill();
  bctx.beginPath();
  bctx.arc(W * 0.1, H * 0.84, 300, 0, Math.PI * 2);
  bctx.fill();
  bctx.restore();

  staticBgCanvasCache.set(key, offscreen);
  return offscreen;
}

function drawWhatsAppIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();
  // WhatsApp green circle
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = "#25D366";
  ctx.fill();
  ctx.lineWidth = Math.max(2, radius * 0.11);
  ctx.strokeStyle = "#FFFFFF";
  ctx.stroke();

  // Outer bubble tail hint
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.42, cy + radius * 0.34);
  ctx.lineTo(cx - radius * 0.56, cy + radius * 0.58);
  ctx.lineTo(cx - radius * 0.2, cy + radius * 0.44);
  ctx.closePath();
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();

  // Clean phone handset inside
  ctx.translate(cx, cy);
  ctx.rotate(-0.35);
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(3, radius * 0.24);
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.42, Math.PI * 0.18, Math.PI * 0.85);
  ctx.stroke();
  ctx.restore();
}

function drawOutroFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  params: {
    outroElapsed: number;
    outroSec: number;
    themeId: ReelThemeId;
    fontId?: ReelFontId;
    pageHandle: string;
    loadedLogo: HTMLImageElement | null;
    whatsappNumber: string;
    outroTitle: string;
    totalSlides: number;
    transparentImageBg?: boolean;
  }
) {
  const {
    outroElapsed,
    themeId,
    fontId = "alexandria",
    pageHandle,
    loadedLogo,
    whatsappNumber,
    outroTitle,
    totalSlides,
    transparentImageBg = true,
  } = params;
  const fontStack = (REEL_FONTS[fontId] || REEL_FONTS.alexandria).stack;
  const theme = REEL_THEMES[themeId];

  // Static cached background
  const bgCanvas = getStaticBackgroundCanvas(W, H, themeId);
  if (bgCanvas) {
    ctx.drawImage(bgCanvas, 0, 0);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, theme.bgTop);
    grad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  // Completed top progress bar segments (RTL aligned)
  const segMargin = 48;
  const segGap = 14;
  const segTotalW = W - segMargin * 2;
  const segW = (segTotalW - segGap * Math.max(0, totalSlides - 1)) / Math.max(1, totalSlides);
  for (let i = 0; i < totalSlides; i++) {
    const sx = segMargin + (totalSlides - 1 - i) * (segW + segGap);
    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, sx, 148, segW, 12, 6);
    ctx.fill();
  }

  const enterRatio = Math.min(1, Math.max(0, outroElapsed / 0.28));
  const enterScale = 0.94 + enterRatio * 0.06;

  ctx.save();
  ctx.globalAlpha = Math.min(1, enterRatio * 1.15);
  ctx.translate(W / 2, H / 2);
  ctx.scale(enterScale, enterScale);
  ctx.translate(-W / 2, -H / 2);

  const hasLogo = Boolean(loadedLogo && loadedLogo.complete && loadedLogo.naturalWidth > 0);
  const cleanPhone = whatsappNumber.trim();
  const cleanHandle = pageHandle.trim();
  const cleanTitle = outroTitle.trim() || "تواصل معنا عبر واتساب";

  let cursorY = hasLogo ? 360 : 540;

  // Brand Logo Showcase
  if (hasLogo && loadedLogo) {
    const boxSize = 420;
    const bx = W / 2 - boxSize / 2;
    const by = cursorY;

    ctx.save();
    if (transparentImageBg) {
      const ratio = Math.min(boxSize / loadedLogo.naturalWidth, boxSize / loadedLogo.naturalHeight);
      const dw = loadedLogo.naturalWidth * ratio;
      const dh = loadedLogo.naturalHeight * ratio;
      if (themeId !== "cartoon_warm") {
        ctx.shadowColor = "rgba(0,0,0,0.38)";
        ctx.shadowBlur = 28;
        ctx.shadowOffsetY = 12;
      }
      ctx.drawImage(loadedLogo, W / 2 - dw / 2, by + (boxSize - dh) / 2, dw, dh);
    } else {
      if (themeId === "cartoon_warm") {
        ctx.fillStyle = "#0F172A";
        drawRoundedRect(ctx, bx, by + 12, boxSize, boxSize, 52);
        ctx.fill();
      } else {
        ctx.shadowColor = "rgba(0,0,0,0.34)";
        ctx.shadowBlur = 32;
        ctx.shadowOffsetY = 16;
      }
      ctx.fillStyle = theme.cardBg;
      drawRoundedRect(ctx, bx, by, boxSize, boxSize, 52);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = themeId === "cartoon_warm" ? 5 : 3;
      ctx.strokeStyle = themeId === "cartoon_warm" ? "#0F172A" : theme.cardBorder;
      ctx.stroke();

      const pad = 26;
      const inner = boxSize - pad * 2;
      const ratio = Math.min(inner / loadedLogo.naturalWidth, inner / loadedLogo.naturalHeight);
      const dw = loadedLogo.naturalWidth * ratio;
      const dh = loadedLogo.naturalHeight * ratio;
      ctx.save();
      drawRoundedRect(ctx, bx + pad, by + pad, inner, inner, 34);
      ctx.clip();
      ctx.drawImage(loadedLogo, W / 2 - dw / 2, by + pad + (inner - dh) / 2, dw, dh);
      ctx.restore();
    }
    ctx.restore();

    cursorY += boxSize + 90;
  }

  // Outro Headline
  ctx.fillStyle = themeId === "cartoon_warm" ? "#0F172A" : "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "rtl";
  ctx.font = `800 54px ${fontStack}`;
  const titleLines = wrapCanvasText(ctx, cleanTitle, W - 140, 2);
  titleLines.forEach((line, idx) => {
    ctx.fillText(line, W / 2, cursorY + idx * 68);
  });
  cursorY += titleLines.length * 68 + 60;

  // WhatsApp Card
  if (cleanPhone) {
    const cardW = W - 160;
    const cardH = 164;
    const cx = W / 2 - cardW / 2;
    const cy = cursorY;

    ctx.save();
    if (themeId === "cartoon_warm") {
      ctx.fillStyle = "#0F172A";
      drawRoundedRect(ctx, cx, cy + 10, cardW, cardH, 42);
      ctx.fill();
    } else {
      ctx.shadowColor = "rgba(16, 185, 129, 0.35)";
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
    }
    ctx.fillStyle = "#FFFFFF";
    drawRoundedRect(ctx, cx, cy, cardW, cardH, 42);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = themeId === "cartoon_warm" ? 5 : 4;
    ctx.strokeStyle = "#25D366";
    ctx.stroke();

    drawWhatsAppIcon(ctx, cx + 92, cy + cardH / 2, 46);

    ctx.fillStyle = "#065F46";
    ctx.font = `700 28px ${fontStack}`;
    ctx.textAlign = "right";
    ctx.direction = "rtl";
    ctx.fillText("واتساب للتواصل", cx + cardW - 44, cy + 48);

    ctx.fillStyle = "#0F172A";
    ctx.font = `800 52px ${fontStack}`;
    ctx.textAlign = "left";
    ctx.direction = "ltr";
    ctx.fillText(cleanPhone, cx + 162, cy + cardH / 2 + 18, cardW - 210);
    ctx.restore();

    cursorY += cardH + 70;
  }

  // Page Handle CTA
  if (cleanHandle) {
    const pillW = 480;
    const pillH = 74;
    ctx.fillStyle = theme.badgeBg;
    drawRoundedRect(ctx, W / 2 - pillW / 2, cursorY, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = theme.badgeText;
    ctx.font = `700 34px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    ctx.fillText(cleanHandle, W / 2, cursorY + pillH / 2);
  }

  ctx.restore();
}

function drawReelFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  params: {
    item: ReelQuestionItem;
    slideIndex: number;
    totalSlides: number;
    slideElapsed: number;
    countdownSec: number;
    revealSec: number;
    themeId: ReelThemeId;
    templateId?: ReelTemplateId;
    fontId?: ReelFontId;
    pageHandle: string;
    loadedImage: HTMLImageElement | null;
    loadedLogo?: HTMLImageElement | null;
    showLogoInVideo?: boolean;
    showContactInVideo?: boolean;
    showFooter?: boolean;
    transparentImageBg?: boolean;
    whatsappNumber?: string;
    layout: ReelsLayoutConfig;
    selectedParts?: ReelPartKey[];
    showCenterGuide?: boolean;
  }
): PartBoundingBox[] {
  const {
    item,
    slideIndex,
    totalSlides,
    slideElapsed,
    countdownSec,
    revealSec,
    themeId,
    templateId = "quiz_de_to_ar",
    fontId = "alexandria",
    pageHandle,
    loadedImage,
    loadedLogo = null,
    showLogoInVideo = false,
    showContactInVideo = false,
    showFooter = false,
    transparentImageBg = true,
    whatsappNumber = "",
    layout,
    selectedParts = [],
    showCenterGuide = false,
  } = params;

  const fontStack = (REEL_FONTS[fontId] || REEL_FONTS.alexandria).stack;
  const theme = REEL_THEMES[themeId];
  const isReveal = slideElapsed >= countdownSec;
  const countdownRemaining = Math.max(0, Math.ceil(countdownSec - slideElapsed));
  const countdownProgress = Math.min(1, Math.max(0, slideElapsed / countdownSec));
  const boxes: PartBoundingBox[] = [];

  // 1. Static cached background gradient + accent circles (bit-identical every frame)
  const bgCanvas = getStaticBackgroundCanvas(W, H, themeId);
  if (bgCanvas) {
    ctx.drawImage(bgCanvas, 0, 0);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, theme.bgTop);
    grad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.globalAlpha = themeId === "cartoon_warm" ? 0.09 : 0.08;
    ctx.fillStyle = themeId === "cartoon_warm" ? theme.accent : "#2563EB";
    ctx.beginPath();
    ctx.arc(W * 0.88, H * 0.14, 280, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(W * 0.1, H * 0.84, 300, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Fixed Top-Right Question Counter HUD + RTL Segmented Progress Bar
  ctx.save();
  ctx.fillStyle = themeId === "cartoon_warm" ? "#0F172A" : "#FFFFFF";
  ctx.font = `800 38px ${fontStack}`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.direction = "rtl";
  ctx.fillText(`السؤال ${slideIndex + 1} من ${totalSlides}`, W - 48, 82);
  ctx.restore();

  const segMargin = 48;
  const segGap = 14;
  const segTotalW = W - segMargin * 2;
  const segW = (segTotalW - segGap * Math.max(0, totalSlides - 1)) / Math.max(1, totalSlides);
  const segY = 148;
  const slideTotal = countdownSec + revealSec;
  const currentSlideRatio = Math.min(1, Math.max(0, slideElapsed / slideTotal));

  for (let i = 0; i < totalSlides; i++) {
    // RTL progression: slide 0 sits at the far right
    const sx = segMargin + (totalSlides - 1 - i) * (segW + segGap);
    ctx.fillStyle = themeId === "cartoon_warm" ? "rgba(15,23,42,0.18)" : "rgba(148, 163, 184, 0.34)";
    drawRoundedRect(ctx, sx, segY, segW, 12, 6);
    ctx.fill();

    const fillRatio = i < slideIndex ? 1 : i === slideIndex ? currentSlideRatio : 0;
    if (fillRatio > 0) {
      ctx.fillStyle = theme.accent;
      drawRoundedRect(ctx, sx + segW * (1 - fillRatio), segY, segW * fillRatio, 12, 6);
      ctx.fill();
    }
  }

  // 3. PART: HEADER (Clean centered question headline)
  {
    const t = layout.header;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const rawW = Math.max(260, Math.min(1000, Math.round(860 * wScale)));
    const rawH = Math.max(64, Math.min(260, Math.round(92 * hScale)));
    ctx.save();
    ctx.translate(cx, ty);
    ctx.scale(t.scale, t.scale);

    ctx.fillStyle = themeId === "cartoon_warm" ? "#0F172A" : "#FFFFFF";
    const headlineSize = Math.round(66 * Math.min(1.4, Math.max(0.68, hScale)));
    ctx.font = `800 ${headlineSize}px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    ctx.fillText(
      templateId === "quiz_ar_to_de" ? "شنو اسمها بالألمانية؟" : "ما معنى هذه الكلمة؟",
      0,
      rawH / 2,
      rawW - 24
    );
    ctx.restore();

    boxes.push({
      key: "header",
      x: cx - (rawW * t.scale) / 2,
      y: ty,
      w: rawW * t.scale,
      h: rawH * t.scale,
    });
  }

  const isArToDe = templateId === "quiz_ar_to_de";
  const hasImg = Boolean(loadedImage && loadedImage.complete && loadedImage.naturalWidth > 0);

  // 4a. PART: WORD IMAGE (Large 1:1 PNG transparent or white-framed square)
  if (hasImg && loadedImage) {
    const t = layout.wordImage;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const baseSquare = 560;
    const imgBoxW = Math.max(150, Math.min(960, Math.round(baseSquare * wScale)));
    const imgBoxH = Math.max(150, Math.min(820, Math.round(baseSquare * hScale)));

    ctx.save();
    ctx.translate(cx, ty);
    ctx.scale(t.scale, t.scale);

    if (transparentImageBg) {
      // Transparent PNG mode: no white background card, preserve alpha cleanly with soft drop shadow
      const containScale = Math.min(imgBoxW / loadedImage.naturalWidth, imgBoxH / loadedImage.naturalHeight);
      const dw = loadedImage.naturalWidth * containScale;
      const dh = loadedImage.naturalHeight * containScale;
      if (themeId !== "cartoon_warm") {
        ctx.shadowColor = "rgba(0,0,0,0.4)";
        ctx.shadowBlur = 28;
        ctx.shadowOffsetY = 12;
      }
      ctx.drawImage(loadedImage, -dw / 2, (imgBoxH - dh) / 2, dw, dh);
      ctx.shadowColor = "transparent";
    } else {
      if (themeId === "cartoon_warm") {
        ctx.fillStyle = "#0F172A";
        drawRoundedRect(ctx, -imgBoxW / 2, 10, imgBoxW, imgBoxH, 48);
        ctx.fill();
      } else {
        ctx.shadowColor = "rgba(0,0,0,0.34)";
        ctx.shadowBlur = 32;
        ctx.shadowOffsetY = 14;
      }

      ctx.fillStyle = theme.cardBg;
      drawRoundedRect(ctx, -imgBoxW / 2, 0, imgBoxW, imgBoxH, 48);
      ctx.fill();
      ctx.shadowColor = "transparent";

      const pad = 22;
      const innerW = imgBoxW - pad * 2;
      const innerH = imgBoxH - pad * 2;
      const imgX = -innerW / 2;
      const imgY = pad;
      ctx.save();
      drawRoundedRect(ctx, imgX, imgY, innerW, innerH, 34);
      ctx.clip();
      const coverScale = Math.max(innerW / loadedImage.naturalWidth, innerH / loadedImage.naturalHeight);
      const dw = loadedImage.naturalWidth * coverScale;
      const dh = loadedImage.naturalHeight * coverScale;
      ctx.drawImage(loadedImage, imgX + (innerW - dw) / 2, imgY + (innerH - dh) / 2, dw, dh);
      ctx.restore();

      if (themeId === "cartoon_warm") {
        ctx.lineWidth = 5;
        ctx.strokeStyle = "#0F172A";
        drawRoundedRect(ctx, -imgBoxW / 2, 0, imgBoxW, imgBoxH, 48);
        ctx.stroke();
      }
    }

    ctx.restore();

    boxes.push({
      key: "wordImage",
      x: cx - (imgBoxW * t.scale) / 2,
      y: ty,
      w: imgBoxW * t.scale,
      h: imgBoxH * t.scale,
    });
  }

  // 4b. PART: WORD TEXT (Clean frameless typography directly below the image)
  {
    const t = layout.wordCard;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const cardW = Math.max(260, Math.min(1020, Math.round((W - 120) * wScale)));
    const cardH = Math.max(76, Math.min(360, Math.round(108 * hScale)));

    ctx.save();
    ctx.translate(cx, ty);
    ctx.scale(t.scale, t.scale);

    const wordCenterY = cardH / 2;
    const promptWord = isArToDe
      ? (item.card.backText || "").trim()
      : (item.card.frontText || "").trim();
    let fontSize = Math.round(
      (promptWord.length > 22 ? 50 : promptWord.length > 14 ? 62 : 72) *
        Math.min(1.4, Math.max(0.7, hScale))
    );
    ctx.fillStyle = theme.textPrimary;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = isArToDe ? "rtl" : "ltr";
    if (themeId !== "cartoon_warm") {
      ctx.shadowColor = "rgba(0,0,0,0.32)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 4;
    }

    while (fontSize > 28) {
      ctx.font = `800 ${fontSize}px ${fontStack}`;
      if (ctx.measureText(promptWord).width <= cardW - 40) break;
      fontSize -= 4;
    }
    const frontLines = wrapCanvasText(ctx, promptWord, cardW - 40, 2);
    const lineH = fontSize * 1.15;
    const startY = wordCenterY - ((frontLines.length - 1) * lineH) / 2;
    frontLines.forEach((line, idx) => {
      ctx.fillText(line, 0, startY + idx * lineH, cardW - 32);
    });
    ctx.restore();

    boxes.push({
      key: "wordCard",
      x: cx - (cardW * t.scale) / 2,
      y: ty,
      w: cardW * t.scale,
      h: cardH * t.scale,
    });
  }

  // 5. PART: TIMER (Sleek clock icon + countdown HUD, stays clean without turning green on reveal)
  {
    const t = layout.timer;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const boxW = Math.max(160, Math.min(960, Math.round(260 * wScale)));
    const boxH = Math.max(52, Math.min(240, Math.round(64 * hScale)));

    ctx.save();
    ctx.translate(cx, ty + boxH / 2);
    ctx.scale(t.scale, t.scale);

    const sizeScale = Math.min(1.45, Math.max(0.7, hScale));
    const iconR = Math.round(23 * sizeScale);
    const strokeW = Math.max(3, 4.5 * sizeScale);
    const timerFont = Math.round(38 * sizeScale);
    ctx.font = `800 ${timerFont}px ${fontStack}`;
    const labelTxt = `${countdownRemaining} ث`;
    const txtW = ctx.measureText(labelTxt).width;
    const gap = Math.round(30 * Math.min(1.6, Math.max(0.8, wScale)));
    const totalContentW = iconR * 2 + strokeW + gap + txtW;
    const iconCx = -totalContentW / 2 + iconR + strokeW / 2;

    // Clean cyan clock ring + progress wipe hint
    ctx.beginPath();
    ctx.arc(iconCx, 0, iconR, 0, Math.PI * 2);
    ctx.strokeStyle = themeId === "cartoon_warm" ? "rgba(15,23,42,0.22)" : "rgba(29, 200, 255, 0.32)";
    ctx.lineWidth = strokeW;
    ctx.stroke();

    if (!isReveal) {
      const startAngle = -Math.PI / 2;
      const endAngle = startAngle + Math.PI * 2 * (1 - countdownProgress);
      ctx.beginPath();
      ctx.arc(iconCx, 0, iconR, startAngle, endAngle);
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = strokeW;
      ctx.lineCap = "round";
      ctx.stroke();
    }

    // Clock hands
    ctx.beginPath();
    ctx.moveTo(iconCx, 0);
    ctx.lineTo(iconCx, -iconR * 0.52);
    ctx.moveTo(iconCx, 0);
    ctx.lineTo(iconCx + iconR * 0.42, iconR * 0.24);
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = Math.max(2.5, 4 * sizeScale);
    ctx.lineCap = "round";
    ctx.stroke();

    ctx.fillStyle = themeId === "cartoon_warm" ? "#0F172A" : "#FFFFFF";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    ctx.fillText(labelTxt, iconCx + iconR + strokeW / 2 + gap, 2);

    ctx.restore();

    boxes.push({
      key: "timer",
      x: cx - (boxW * t.scale) / 2,
      y: ty,
      w: boxW * t.scale,
      h: boxH * t.scale,
    });
  }

  // 6. PART: 4 OPTIONS
  {
    const t = layout.options;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const optH = Math.max(72, Math.min(260, Math.round(150 * hScale)));
    const optGap = Math.max(12, Math.round(24 * hScale));
    const optW = Math.max(360, Math.min(1040, Math.round((W - 76) * wScale)));
    const totalOptH = item.options.length * optH + Math.max(0, item.options.length - 1) * optGap;

    ctx.save();
    ctx.translate(cx, ty);
    ctx.scale(t.scale, t.scale);

    item.options.forEach((optText, idx) => {
      const oy = idx * (optH + optGap);
      const isCorrect = idx === item.correctIndex;

      ctx.save();
      let alpha = 1;
      let fillBg = theme.optionBg;
      let txtColor = theme.optionText;
      let borderCol = theme.cardBorder;
      let badgeFill = theme.accent;
      let badgeTxt = "#090D16";

      if (isReveal) {
        if (isCorrect) {
          fillBg = theme.correctBg;
          txtColor = "#FFFFFF";
          borderCol = themeId === "cartoon_warm" ? "#0F172A" : "#34D399";
          badgeFill = "#FFFFFF";
          badgeTxt = "#065F46";
        } else {
          alpha = 0.38;
        }
      }

      ctx.globalAlpha = alpha;
      const cardRadius = Math.min(34, Math.round(optH * 0.25));

      if (themeId === "cartoon_warm") {
        ctx.fillStyle = "#0F172A";
        drawRoundedRect(ctx, -optW / 2, oy + 8, optW, optH, cardRadius);
        ctx.fill();
      }

      ctx.fillStyle = fillBg;
      drawRoundedRect(ctx, -optW / 2, oy, optW, optH, cardRadius);
      ctx.fill();
      ctx.lineWidth = themeId === "cartoon_warm" ? 4 : isReveal && isCorrect ? 4 : 2;
      ctx.strokeStyle = borderCol;
      ctx.stroke();

      const isArToDeOptions = templateId === "quiz_ar_to_de";
      const badgeSize = Math.min(78, Math.max(42, Math.round(optH * 0.52)));
      const badgeX = isArToDeOptions ? -optW / 2 + 32 : optW / 2 - badgeSize - 32;
      const badgeY = oy + (optH - badgeSize) / 2;
      ctx.fillStyle = badgeFill;
      drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, Math.min(22, Math.round(badgeSize * 0.29)));
      ctx.fill();
      if (themeId === "cartoon_warm") {
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#0F172A";
        ctx.stroke();
      }

      ctx.fillStyle = badgeTxt;
      ctx.font = `800 ${Math.min(38, Math.round(badgeSize * 0.5))}px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(isReveal && isCorrect ? "✓" : String(idx + 1), badgeX + badgeSize / 2, badgeY + badgeSize / 2 + 1);

      ctx.fillStyle = txtColor;
      ctx.direction = isArToDeOptions ? "ltr" : "rtl";
      ctx.textAlign = isArToDeOptions ? "left" : "right";
      let optFontSize = Math.min(44, Math.max(22, Math.round(optH * 0.295)));
      const maxOptTextW = Math.max(120, optW - badgeSize - 98);
      while (optFontSize > 20) {
        ctx.font = `700 ${optFontSize}px ${fontStack}`;
        if (ctx.measureText(optText).width <= maxOptTextW) break;
        optFontSize -= 2;
      }
      ctx.fillText(
        optText,
        isArToDeOptions ? badgeX + badgeSize + 30 : badgeX - 30,
        oy + optH / 2 + 2,
        maxOptTextW
      );
      ctx.restore();
    });

    ctx.restore();

    boxes.push({
      key: "options",
      x: cx - (optW * t.scale) / 2,
      y: ty,
      w: optW * t.scale,
      h: totalOptH * t.scale,
    });
  }

  // 7. PART: PAGE HANDLE / WATERMARK (hidden automatically if compact footer is active)
  {
    const t = layout.handle;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const boxW = Math.max(180, Math.min(920, Math.round(460 * wScale)));
    const boxH = Math.max(36, Math.min(160, Math.round(54 * hScale)));
    const displayHandle = pageHandle.trim();

    if ((!showFooter || selectedParts.includes("handle")) && (displayHandle || selectedParts.includes("handle"))) {
      ctx.save();
      ctx.translate(cx, ty + boxH / 2);
      ctx.scale(t.scale, t.scale);
      ctx.fillStyle = themeId === "cartoon_warm" ? "rgba(15,23,42,0.8)" : "rgba(255,255,255,0.82)";
      ctx.font = `700 ${Math.round(30 * Math.min(1.4, Math.max(0.75, hScale)))}px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "ltr";
      ctx.fillText(displayHandle || "@page_name", 0, 0, boxW - 20);
      ctx.restore();

      boxes.push({
        key: "handle",
        x: cx - (boxW * t.scale) / 2,
        y: ty,
        w: boxW * t.scale,
        h: boxH * t.scale,
      });
    }
  }

  // 8. PART: OPTIONAL BRAND LOGO ELEMENT IN VIDEO (Transparent PNG friendly — no forced white card!)
  {
    const t = layout.logo;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const logoW = Math.max(70, Math.min(680, Math.round(148 * wScale)));
    const logoH = Math.max(70, Math.min(680, Math.round(148 * hScale)));
    const hasLogo = Boolean(loadedLogo && loadedLogo.complete && loadedLogo.naturalWidth > 0);

    if (showLogoInVideo && (hasLogo || selectedParts.includes("logo"))) {
      ctx.save();
      ctx.translate(cx, ty);
      ctx.scale(t.scale, t.scale);

      if (hasLogo && loadedLogo) {
        const ratio = Math.min(logoW / loadedLogo.naturalWidth, logoH / loadedLogo.naturalHeight);
        const dw = loadedLogo.naturalWidth * ratio;
        const dh = loadedLogo.naturalHeight * ratio;
        ctx.save();
        if (themeId !== "cartoon_warm") {
          ctx.shadowColor = "rgba(0,0,0,0.34)";
          ctx.shadowBlur = 18;
          ctx.shadowOffsetY = 6;
        }
        ctx.drawImage(loadedLogo, -dw / 2, (logoH - dh) / 2, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        drawRoundedRect(ctx, -logoW / 2, 0, logoW, logoH, 24);
        ctx.fill();
        ctx.fillStyle = "#FFFFFF";
        ctx.font = `700 24px ${fontStack}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("الشعار", 0, logoH / 2);
      }

      ctx.restore();

      boxes.push({
        key: "logo",
        x: cx - (logoW * t.scale) / 2,
        y: ty,
        w: logoW * t.scale,
        h: logoH * t.scale,
      });
    }
  }

  // 9. PART: OPTIONAL WHATSAPP CONTACT ELEMENT IN VIDEO
  {
    const t = layout.contact;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const cW = Math.max(220, Math.min(980, Math.round(520 * wScale)));
    const cH = Math.max(48, Math.min(180, Math.round(74 * hScale)));
    const cleanPhone = whatsappNumber.trim();

    if (showContactInVideo && (cleanPhone || selectedParts.includes("contact"))) {
      ctx.save();
      ctx.translate(cx, ty);
      ctx.scale(t.scale, t.scale);

      if (themeId === "cartoon_warm") {
        ctx.fillStyle = "#0F172A";
        drawRoundedRect(ctx, -cW / 2, 6, cW, cH, cH / 2);
        ctx.fill();
      } else {
        ctx.shadowColor = "rgba(0,0,0,0.28)";
        ctx.shadowBlur = 18;
        ctx.shadowOffsetY = 8;
      }

      ctx.fillStyle = themeId === "dark_neon" ? "rgba(24,24,27,0.92)" : "rgba(255,255,255,0.95)";
      drawRoundedRect(ctx, -cW / 2, 0, cW, cH, cH / 2);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#25D366";
      ctx.stroke();

      const iconR = Math.min(28, Math.max(16, Math.round(cH * 0.34)));
      drawWhatsAppIcon(ctx, -cW / 2 + iconR + 18, cH / 2, iconR);

      ctx.fillStyle = themeId === "dark_neon" ? "#FAFAFA" : "#0F172A";
      const txtFontSize = Math.min(36, Math.max(20, Math.round(cH * 0.42)));
      ctx.font = `800 ${txtFontSize}px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "ltr";
      ctx.fillText(
        cleanPhone || "+49 170 0000000",
        iconR * 0.7,
        cH / 2 + 1,
        Math.max(100, cW - iconR * 2 - 56)
      );

      ctx.restore();

      boxes.push({
        key: "contact",
        x: cx - (cW * t.scale) / 2,
        y: ty,
        w: cW * t.scale,
        h: cH * t.scale,
      });
    }
  }

  // 10. PART: LIGHT & SUBTLE FOOTER (Phone on right margin, Logo + spacing + Username on left margin)
  {
    const t = layout.footer;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const fW = Math.max(360, Math.min(1040, Math.round((W - 96) * wScale)));
    const fH = Math.max(38, Math.min(140, Math.round(52 * hScale)));
    const hasLogo = Boolean(loadedLogo && loadedLogo.complete && loadedLogo.naturalWidth > 0);
    const cleanHandle = pageHandle.trim();
    const cleanPhone = whatsappNumber.trim();
    const hasAnyContent = hasLogo || Boolean(cleanHandle) || Boolean(cleanPhone);

    if (showFooter && (hasAnyContent || selectedParts.includes("footer"))) {
      ctx.save();
      ctx.translate(cx, ty + fH / 2);
      ctx.scale(t.scale, t.scale);

      const sizeScale = Math.min(1.45, Math.max(0.7, hScale));
      let fontSize = Math.round(27 * sizeScale);
      const textColor = themeId === "cartoon_warm" ? "rgba(15, 23, 42, 0.84)" : "rgba(255, 255, 255, 0.85)";
      const mutedColor = themeId === "cartoon_warm" ? "rgba(15, 23, 42, 0.35)" : "rgba(255, 255, 255, 0.35)";

      if (!hasAnyContent) {
        ctx.fillStyle = mutedColor;
        ctx.font = `600 ${fontSize}px ${fontStack}`;
        ctx.textBaseline = "middle";
        ctx.textAlign = "left";
        ctx.direction = "ltr";
        ctx.fillText("@username", -fW / 2, 0, fW * 0.45);
        ctx.textAlign = "right";
        ctx.fillText("+49 170 0000000", fW / 2, 0, fW * 0.45);
      } else {
        const iconR = Math.round(14 * sizeScale);
        const logoHandleGap = Math.round(20 * Math.min(1.5, Math.max(0.75, wScale)));
        const phoneGap = Math.round(12 * sizeScale);

        let lw = 0;
        let lh = 0;
        if (hasLogo && loadedLogo) {
          lh = Math.min(fH - 2, Math.round(44 * sizeScale));
          lw = Math.min(
            Math.round(130 * wScale),
            Math.round(lh * (loadedLogo.naturalWidth / loadedLogo.naturalHeight))
          );
        }

        // Shrink font slightly only if left + right sides exceed total footer width
        while (fontSize > 16) {
          ctx.font = `600 ${fontSize}px ${fontStack}`;
          const hw = cleanHandle ? ctx.measureText(cleanHandle).width : 0;
          const pw = cleanPhone ? iconR * 2 + phoneGap + ctx.measureText(cleanPhone).width : 0;
          const leftTotal = (hasLogo ? lw : 0) + (hasLogo && cleanHandle ? logoHandleGap : 0) + hw;
          if (leftTotal + pw + (leftTotal > 0 && pw > 0 ? 28 : 0) <= fW) break;
          fontSize -= 2;
        }

        // LEFT MARGIN: Logo + clean gap + Username
        let leftX = -fW / 2;
        if (hasLogo && loadedLogo) {
          ctx.drawImage(loadedLogo, leftX, -lh / 2, lw, lh);
          leftX += lw + logoHandleGap;
        }
        if (cleanHandle) {
          ctx.fillStyle = textColor;
          ctx.font = `600 ${fontSize}px ${fontStack}`;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          ctx.direction = "ltr";
          const maxHandleW = cleanPhone ? Math.max(120, fW * 0.56 - (leftX + fW / 2)) : fW - (leftX + fW / 2);
          ctx.fillText(cleanHandle, leftX, 1, maxHandleW);
        }

        // RIGHT MARGIN: WhatsApp icon + Phone number
        if (cleanPhone) {
          const rightEdge = fW / 2;
          drawWhatsAppIcon(ctx, rightEdge - iconR, 0, iconR);
          ctx.fillStyle = textColor;
          ctx.font = `600 ${fontSize}px ${fontStack}`;
          ctx.textAlign = "right";
          ctx.textBaseline = "middle";
          ctx.direction = "ltr";
          ctx.fillText(
            cleanPhone,
            rightEdge - iconR * 2 - phoneGap,
            1,
            Math.max(120, fW * 0.48 - iconR * 2 - phoneGap)
          );
        }
      }

      ctx.restore();

      boxes.push({
        key: "footer",
        x: cx - (fW * t.scale) / 2,
        y: ty,
        w: fW * t.scale,
        h: fH * t.scale,
      });
    }
  }

  // Editor guides (Preview ONLY — selectedParts is empty during Export!)
  if (showCenterGuide) {
    ctx.save();
    ctx.setLineDash([14, 10]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
    ctx.beginPath();
    ctx.moveTo(W / 2, 0);
    ctx.lineTo(W / 2, H);
    ctx.stroke();
    ctx.restore();
  }

  if (selectedParts.length > 0) {
    const primaryKey = selectedParts[selectedParts.length - 1];
    selectedParts.forEach((partKey) => {
      const activeBox = boxes.find((b) => b.key === partKey);
      if (!activeBox) return;
      const isPrimary = partKey === primaryKey;
      ctx.save();
      ctx.setLineDash([14, 10]);
      ctx.lineWidth = isPrimary ? 4 : 3;
      ctx.strokeStyle = isPrimary ? "#38BDF8" : "rgba(56, 189, 248, 0.78)";
      drawRoundedRect(ctx, activeBox.x - 10, activeBox.y - 10, activeBox.w + 20, activeBox.h + 20, 22);
      ctx.stroke();

      // Primary selection grips: Bottom (Height) + Left/Right Side (Width)
      if (isPrimary) {
        ctx.setLineDash([]);
        // Bottom height resize grip pill (Sky Blue)
        const gripW = 110;
        const gripH = 18;
        const gripX = activeBox.x + activeBox.w / 2 - gripW / 2;
        const gripY = activeBox.y + activeBox.h + 10 - gripH / 2;
        ctx.fillStyle = "#0EA5E9";
        drawRoundedRect(ctx, gripX, gripY, gripW, gripH, 9);
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#FFFFFF";
        ctx.stroke();

        // Side width resize grip pills (Emerald)
        const wGripW = 18;
        const wGripH = Math.min(96, Math.max(44, activeBox.h * 0.55));
        const rightGripX = Math.min(W - 22, activeBox.x + activeBox.w + 10) - wGripW / 2;
        const leftGripX = Math.max(22, activeBox.x - 10) - wGripW / 2;
        const wGripY = activeBox.y + activeBox.h / 2 - wGripH / 2;

        [rightGripX, leftGripX].forEach((gx) => {
          ctx.fillStyle = "#10B981";
          drawRoundedRect(ctx, gx, wGripY, wGripW, wGripH, 9);
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = "#FFFFFF";
          ctx.stroke();
        });
      }
      ctx.restore();
    });
  }

  return boxes;
}

export const ReelsVideoModal: React.FC<ReelsVideoModalProps> = ({
  isOpen,
  onClose,
  sourceCards,
  allLibraryCards,
  folderName,
}) => {
  const { authFetch } = useAuth();
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const cardImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const inFlightImagesRef = useRef<Map<string, Promise<HTMLImageElement | null>>>(new Map());
  const audioBytesRef = useRef<Map<string, ArrayBuffer>>(new Map());
  const inFlightVoiceRef = useRef<Map<string, Promise<ArrayBuffer | null>>>(new Map());
  const decodedVoiceCacheRef = useRef<WeakMap<AudioContext, Map<string, AudioBuffer>>>(new WeakMap());
  const activePreviewVoiceSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const previewTimeRef = useRef<number>(0);
  const partBoxesRef = useRef<PartBoundingBox[]>([]);
  const brandLogoImgRef = useRef<HTMLImageElement | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const dragStateRef = useRef<{
    primaryPart: ReelPartKey;
    parts: ReelPartKey[];
    mode: "move" | "resizeHeight" | "resizeWidth";
    resizeWidthSide?: "left" | "right";
    startCanvasX: number;
    startCanvasY: number;
    origTransforms: Partial<Record<ReelPartKey, ReelPartTransform>>;
    origBoxW: number;
    origBoxH: number;
    initialLayoutSnapshot: ReelsLayoutConfig;
    moved: boolean;
    toggleOffOnClick?: ReelPartKey | null;
  } | null>(null);

  const [questions, setQuestions] = useState<ReelQuestionItem[]>([]);
  const [templateId, setTemplateId] = useState<ReelTemplateId>(() => {
    try {
      const saved = localStorage.getItem("reels_template_id");
      if (saved === "quiz_ar_to_de" || saved === "quiz_de_to_ar") return saved;
    } catch {}
    return "quiz_de_to_ar";
  });
  const [showTemplatesDrawer, setShowTemplatesDrawer] = useState<boolean>(false);
  const [themeId, setThemeId] = useState<ReelThemeId>("modern_blue");
  const [fontId, setFontId] = useState<ReelFontId>(() => {
    try {
      const saved = localStorage.getItem("reels_font_id") as ReelFontId | null;
      if (saved && saved in REEL_FONTS) return saved;
    } catch {}
    return "alexandria";
  });
  const [fontRevision, setFontRevision] = useState<number>(0);
  const [imageRevision, setImageRevision] = useState<number>(0);
  const [countdownSec, setCountdownSec] = useState<number>(3);
  const [revealSec] = useState<number>(2.0);
  const [enableVoice, setEnableVoice] = useState<boolean>(true);
  const [voiceWithArticle, setVoiceWithArticle] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("reels_voice_with_article");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [voiceTiming, setVoiceTiming] = useState<ReelVoiceTiming>(() => {
    try {
      const saved = localStorage.getItem("reels_voice_timing");
      if (saved === "question" || saved === "answer" || saved === "both") return saved;
    } catch {}
    return "question";
  });
  const [enableSfx, setEnableSfx] = useState<boolean>(true);
  const [showImages, setShowImages] = useState<boolean>(true);
  const [pageHandle, setPageHandle] = useState<string>(() => {
    try {
      return localStorage.getItem("reels_page_handle") || "";
    } catch {
      return "";
    }
  });

  // Brand Logo, WhatsApp Contact & Optional Outro State
  const [logoDataUrl, setLogoDataUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(BRAND_LOGO_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [whatsappNumber, setWhatsappNumber] = useState<string>(() => {
    try {
      return localStorage.getItem(WHATSAPP_NUMBER_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [showLogoInVideo, setShowLogoInVideo] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHOW_LOGO_VIDEO_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [showContactInVideo, setShowContactInVideo] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHOW_CONTACT_VIDEO_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [showFooter, setShowFooter] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHOW_FOOTER_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [transparentImageBg, setTransparentImageBg] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(TRANSPARENT_IMAGE_BG_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [showOutro, setShowOutro] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHOW_OUTRO_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [outroSec, setOutroSec] = useState<number>(() => {
    try {
      const n = parseFloat(localStorage.getItem(OUTRO_SEC_STORAGE_KEY) || "3");
      return [2, 3, 4].includes(n) ? n : 3;
    } catch {
      return 3;
    }
  });
  const [outroTitle, setOutroTitle] = useState<string>(() => {
    try {
      return localStorage.getItem(OUTRO_TITLE_STORAGE_KEY) || "تواصل معنا عبر واتساب";
    } catch {
      return "تواصل معنا عبر واتساب";
    }
  });

  const [layout, setLayout] = useState<ReelsLayoutConfig>(() => loadSavedLayout(templateId));
  const [layoutUndoStack, setLayoutUndoStack] = useState<ReelsLayoutConfig[]>([]);
  const [layoutPresets, setLayoutPresets] = useState<ReelLayoutPreset[]>(() => loadLayoutPresets());
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [isAddingPreset, setIsAddingPreset] = useState<boolean>(false);
  const [newPresetName, setNewPresetName] = useState<string>("");
  const [selectedParts, setSelectedParts] = useState<ReelPartKey[]>(["wordImage"]);
  const [isMultiSelectMode, setIsMultiSelectMode] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [showCenterGuide, setShowCenterGuide] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<StudioTabId>("layout");

  const [distractorSource, setDistractorSource] = useState<DistractorSourceMode>(() => {
    try {
      const saved = localStorage.getItem("reels_distractor_source");
      if (saved === "ai_bank" || saved === "folder_only") return saved;
    } catch {}
    return "folder_only";
  });
  const [aiBankByKey, setAiBankByKey] = useState<Record<string, string[]>>({});
  const [isGeneratingAiBank, setIsGeneratingAiBank] = useState<boolean>(false);
  const [aiBankError, setAiBankError] = useState<string | null>(null);

  const aiBankKey = `${templateId}::${templateId === "quiz_ar_to_de" ? voiceWithArticle : "ar"}`;
  const currentAiBank = useMemo(() => aiBankByKey[aiBankKey] || [], [aiBankByKey, aiBankKey]);

  const primarySelectedPart: ReelPartKey | null =
    selectedParts.length > 0 ? selectedParts[selectedParts.length - 1] : null;

  const pushLayoutUndo = useCallback((snapshot: ReelsLayoutConfig) => {
    setLayoutUndoStack((prev) => [...prev.slice(-24), structuredClone(snapshot)]);
    setActivePresetId(null);
  }, []);

  const handleUndoLayout = useCallback(() => {
    setLayoutUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setLayout(structuredClone(last));
      setActivePresetId(null);
      return prev.slice(0, -1);
    });
  }, []);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [previewTime, setPreviewTimeState] = useState<number>(0);
  const setPreviewTime = useCallback((val: number | ((prev: number) => number)) => {
    setPreviewTimeState((prev) => {
      const next = typeof val === "function" ? val(prev) : val;
      previewTimeRef.current = next;
      return next;
    });
  }, []);

  const [voiceReadyCount, setVoiceReadyCount] = useState<number>(0);
  const [isPreloadingAudio, setIsPreloadingAudio] = useState<boolean>(false);

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportStatus, setExportStatus] = useState<string>("");
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setIsPlaying(false);
      setPreviewTime(0);
      setExportError(null);
      return;
    }
    const validCards = sourceCards.filter((c) => c.frontText?.trim() && c.backText?.trim());
    const initialRaw: ReelQuestionItem[] = validCards.map((card, idx) => ({
      card,
      options: [],
      correctIndex: 0,
      included: idx < 8,
    }));
    const distributed = assignOptionsBatch(
      initialRaw,
      sourceCards,
      templateId,
      voiceWithArticle,
      distractorSource,
      currentAiBank
    );
    setQuestions(distributed);
    setPreviewTime(0);
    setIsPlaying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, sourceCards]);

  useEffect(() => {
    try {
      localStorage.setItem("reels_distractor_source", distractorSource);
    } catch {}
  }, [distractorSource]);

  useEffect(() => {
    try {
      localStorage.setItem("reels_template_id", templateId);
    } catch {}
  }, [templateId]);

  useEffect(() => {
    try {
      localStorage.setItem("reels_font_id", fontId);
    } catch {}
    if (!isOpen) return;
    let cancelled = false;
    ensureCanvasFontLoaded(fontId).then(() => {
      if (!cancelled) setFontRevision((r) => r + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [fontId, isOpen]);

  useEffect(() => {
    try {
      localStorage.setItem("reels_page_handle", pageHandle);
    } catch {}
  }, [pageHandle]);

  useEffect(() => {
    try {
      if (logoDataUrl) localStorage.setItem(BRAND_LOGO_STORAGE_KEY, logoDataUrl);
      else localStorage.removeItem(BRAND_LOGO_STORAGE_KEY);
    } catch {}
    if (!logoDataUrl) {
      brandLogoImgRef.current = null;
      setImageRevision((r) => r + 1);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (!cancelled && img.naturalWidth > 0) {
        brandLogoImgRef.current = img;
        setImageRevision((r) => r + 1);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        brandLogoImgRef.current = null;
      }
    };
    img.src = logoDataUrl;
    return () => {
      cancelled = true;
    };
  }, [logoDataUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(WHATSAPP_NUMBER_STORAGE_KEY, whatsappNumber);
    } catch {}
  }, [whatsappNumber]);

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_LOGO_VIDEO_KEY, String(showLogoInVideo));
    } catch {}
  }, [showLogoInVideo]);

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_CONTACT_VIDEO_KEY, String(showContactInVideo));
    } catch {}
  }, [showContactInVideo]);

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_FOOTER_STORAGE_KEY, String(showFooter));
    } catch {}
  }, [showFooter]);

  useEffect(() => {
    try {
      localStorage.setItem(TRANSPARENT_IMAGE_BG_KEY, String(transparentImageBg));
    } catch {}
  }, [transparentImageBg]);

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_OUTRO_STORAGE_KEY, String(showOutro));
    } catch {}
  }, [showOutro]);

  useEffect(() => {
    try {
      localStorage.setItem(OUTRO_SEC_STORAGE_KEY, String(outroSec));
    } catch {}
  }, [outroSec]);

  useEffect(() => {
    try {
      localStorage.setItem(OUTRO_TITLE_STORAGE_KEY, outroTitle);
    } catch {}
  }, [outroTitle]);

  const handleLogoFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawUrl) return;
      const img = new Image();
      img.onload = () => {
        const maxDim = 512;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const tw = Math.max(1, Math.round(img.naturalWidth * scale));
        const th = Math.max(1, Math.round(img.naturalHeight * scale));
        const c = document.createElement("canvas");
        c.width = tw;
        c.height = th;
        const cctx = c.getContext("2d");
        if (cctx) {
          cctx.drawImage(img, 0, 0, tw, th);
          const compact = c.toDataURL("image/png");
          setLogoDataUrl(compact);
        } else {
          setLogoDataUrl(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("reels_voice_with_article", String(voiceWithArticle));
    } catch {}
  }, [voiceWithArticle]);

  useEffect(() => {
    try {
      localStorage.setItem("reels_voice_timing", voiceTiming);
    } catch {}
  }, [voiceTiming]);

  useEffect(() => {
    try {
      localStorage.setItem(getLayoutStorageKey(templateId), JSON.stringify(layout));
    } catch {}
  }, [layout, templateId]);

  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(layoutPresets));
    } catch {}
  }, [layoutPresets]);

  const handleSavePreset = useCallback(() => {
    const trimmed = newPresetName.trim() || `ترتيب ${layoutPresets.length + 1}`;
    const preset: ReelLayoutPreset = {
      id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      layout: structuredClone(layout),
      templateId,
      createdAt: Date.now(),
    };
    setLayoutPresets((prev) => [preset, ...prev]);
    setActivePresetId(preset.id);
    setNewPresetName("");
    setIsAddingPreset(false);
  }, [newPresetName, layoutPresets.length, layout, templateId]);

  const handleApplyPreset = useCallback(
    (preset: ReelLayoutPreset) => {
      pushLayoutUndo(layout);
      setLayout(sanitizeLayoutConfig(preset.layout, templateId));
      setActivePresetId(preset.id);
    },
    [layout, pushLayoutUndo, templateId]
  );

  const handleDeletePreset = useCallback((id: string) => {
    setLayoutPresets((prev) => prev.filter((p) => p.id !== id));
    setActivePresetId((curr) => (curr === id ? null : curr));
  }, []);

  const handleGenerateAiBank = useCallback(
    async (
      targetTpl: ReelTemplateId = templateId,
      targetArticle: boolean = voiceWithArticle
    ): Promise<string[]> => {
      const targetLang = targetTpl === "quiz_ar_to_de" ? "de" : "ar";
      const keyName = `${targetTpl}::${targetTpl === "quiz_ar_to_de" ? targetArticle : "ar"}`;
      setIsGeneratingAiBank(true);
      setAiBankError(null);
      try {
        const sampleWords = sourceCards
          .slice(0, 30)
          .map((c) => getCardCorrectAnswer(c, targetTpl, targetArticle))
          .filter(Boolean);
        const excludedWords = sourceCards
          .map((c) => getCardCorrectAnswer(c, targetTpl, targetArticle))
          .filter(Boolean);

        let savedGeminiKey = "";
        try {
          savedGeminiKey = (localStorage.getItem("settings_gemini_api_key") || "").trim();
        } catch {}

        const res = await authFetch("/api/reels/generate-distractors", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(savedGeminiKey ? { "x-gemini-key": savedGeminiKey } : {}),
          },
          body: JSON.stringify({
            targetLanguage: targetLang,
            includeArticle: targetArticle,
            folderName: folderName || "",
            sampleWords,
            excludedWords,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || "تعذر توليد الـ 50 كلمة من الذكاء.");
        }
        const words: string[] = Array.isArray(data?.words) ? data.words : [];
        if (words.length === 0) {
          throw new Error("لم يتم استلام كلمات كافية من الذكاء.");
        }
        setAiBankByKey((prev) => ({ ...prev, [keyName]: words }));
        setQuestions((prev) =>
          assignOptionsBatch(prev, sourceCards, targetTpl, targetArticle, "ai_bank", words)
        );
        return words;
      } catch (err: any) {
        setAiBankError(err?.message || "حدث خطأ أثناء توليد الكلمات.");
        return [];
      } finally {
        setIsGeneratingAiBank(false);
      }
    },
    [authFetch, folderName, sourceCards, templateId, voiceWithArticle]
  );

  const handleSwitchDistractorSource = useCallback(
    async (mode: DistractorSourceMode) => {
      setDistractorSource(mode);
      setAiBankError(null);
      if (mode === "folder_only") {
        setQuestions((prev) =>
          assignOptionsBatch(prev, sourceCards, templateId, voiceWithArticle, "folder_only", [])
        );
        return;
      }
      if (currentAiBank.length > 0) {
        setQuestions((prev) =>
          assignOptionsBatch(prev, sourceCards, templateId, voiceWithArticle, "ai_bank", currentAiBank)
        );
      } else {
        await handleGenerateAiBank(templateId, voiceWithArticle);
      }
    },
    [currentAiBank, handleGenerateAiBank, sourceCards, templateId, voiceWithArticle]
  );

  const handleSelectTemplate = useCallback(
    (nextTpl: ReelTemplateId) => {
      setTemplateId(nextTpl);
      setLayout(loadSavedLayout(nextTpl));
      setLayoutUndoStack([]);
      setActivePresetId(null);
      setVoiceTiming(nextTpl === "quiz_ar_to_de" ? "answer" : "question");
      setPreviewTime(0);
      setIsPlaying(false);
      const nextKey = `${nextTpl}::${nextTpl === "quiz_ar_to_de" ? voiceWithArticle : "ar"}`;
      const nextBank = aiBankByKey[nextKey] || [];
      setQuestions((prev) =>
        assignOptionsBatch(prev, sourceCards, nextTpl, voiceWithArticle, distractorSource, nextBank)
      );
      if (distractorSource === "ai_bank" && nextBank.length === 0) {
        handleGenerateAiBank(nextTpl, voiceWithArticle);
      }
    },
    [aiBankByKey, distractorSource, handleGenerateAiBank, sourceCards, voiceWithArticle, setPreviewTime]
  );

  // Refresh German options smoothly when article toggle changes while on Arabic->German template
  useEffect(() => {
    if (!isOpen || templateId !== "quiz_ar_to_de") return;
    const nextKey = `quiz_ar_to_de::${voiceWithArticle}`;
    const bank = aiBankByKey[nextKey] || [];
    setQuestions((prev) =>
      assignOptionsBatch(prev, sourceCards, "quiz_ar_to_de", voiceWithArticle, distractorSource, bank)
    );
  }, [isOpen, templateId, voiceWithArticle, sourceCards, distractorSource, aiBankByKey]);

  const activeItems = useMemo(() => questions.filter((q) => q.included), [questions]);
  const slideDuration = countdownSec + revealSec;
  const quizDuration = activeItems.length * slideDuration;
  const totalDuration = quizDuration + (showOutro && activeItems.length > 0 ? outroSec : 0);

  const decodeImageFromSrc = (src: string, crossOrigin?: string): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      const el = new Image();
      if (crossOrigin) el.crossOrigin = crossOrigin;
      el.onload = () => {
        if (el.naturalWidth > 0) resolve(el);
        else resolve(null);
      };
      el.onerror = () => resolve(null);
      el.src = src;
    });

  const loadSafeImage = useCallback(
    async (url: string): Promise<HTMLImageElement | null> => {
      const cleanUrl = (url || "").trim();
      if (!cleanUrl) return null;
      const existing = loadedImagesRef.current.get(cleanUrl);
      if (existing && existing.complete && existing.naturalWidth > 0) {
        return existing;
      }
      const pending = inFlightImagesRef.current.get(cleanUrl);
      if (pending) return pending;

      const job = (async (): Promise<HTMLImageElement | null> => {
        // 1. Data URL or Blob URL -> decode directly
        if (cleanUrl.startsWith("data:") || cleanUrl.startsWith("blob:")) {
          const direct = await decodeImageFromSrc(cleanUrl);
          if (direct) {
            loadedImagesRef.current.set(cleanUrl, direct);
            return direct;
          }
          return null;
        }

        // 2. Same-origin / relative path -> fetch via authFetch
        if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
          try {
            const res = await authFetch(cleanUrl);
            if (res.ok) {
              const blob = await res.blob();
              if (blob.size > 0) {
                const objUrl = URL.createObjectURL(blob);
                const img = await decodeImageFromSrc(objUrl);
                if (img) {
                  loadedImagesRef.current.set(cleanUrl, img);
                  return img;
                }
              }
            }
          } catch {}
        } else {
          // 3. External URL -> try authenticated Reels proxy, then public proxy, then direct CORS image
          const proxyCandidates = [
            { url: `/api/reels/image-proxy?url=${encodeURIComponent(cleanUrl)}`, auth: true },
            { url: `/api/proxy-image?url=${encodeURIComponent(cleanUrl)}`, auth: false },
          ];
          for (const candidate of proxyCandidates) {
            try {
              const res = candidate.auth ? await authFetch(candidate.url) : await fetch(candidate.url);
              if (!res.ok) continue;
              const blob = await res.blob();
              if (blob.size === 0) continue;
              const objUrl = URL.createObjectURL(blob);
              const img = await decodeImageFromSrc(objUrl);
              if (img) {
                loadedImagesRef.current.set(cleanUrl, img);
                return img;
              }
            } catch {}
          }

          // Final fallback: direct CORS load if host allows Access-Control-Allow-Origin: *
          const corsDirect = await decodeImageFromSrc(cleanUrl, "anonymous");
          if (corsDirect) {
            loadedImagesRef.current.set(cleanUrl, corsDirect);
            return corsDirect;
          }
        }
        return null;
      })().finally(() => {
        inFlightImagesRef.current.delete(cleanUrl);
      });

      inFlightImagesRef.current.set(cleanUrl, job);
      return job;
    },
    [authFetch]
  );

  const loadCardImage = useCallback(
    async (card: Flashcard): Promise<HTMLImageElement | null> => {
      const cardKey = getCardImageMapKey(card);
      const cached = cardImagesRef.current.get(cardKey);
      if (cached && cached.complete && cached.naturalWidth > 0) {
        return cached;
      }
      const inFlightKey = `card::${cardKey}`;
      const pending = inFlightImagesRef.current.get(inFlightKey);
      if (pending) return pending;

      const job = (async (): Promise<HTMLImageElement | null> => {
        const candidates = getCardImageCandidates(card);
        for (const candidateUrl of candidates) {
          const img = await loadSafeImage(candidateUrl);
          if (img) {
            cardImagesRef.current.set(cardKey, img);
            return img;
          }
        }

        // If card had no working saved image, search cleanly for a fallback photo
        const searchTerm =
          getCardSpokenText(card, false) ||
          stripWordEmojis(card.frontText || "") ||
          stripWordEmojis(card.backText || "");
        if (searchTerm) {
          try {
            const searchRes = await fetch(
              `/api/images?q=${encodeURIComponent(searchTerm)}&provider=duckduckgo`
            );
            if (searchRes.ok) {
              const data = await searchRes.json();
              const hits: Array<{ webformatURL?: string; largeImageURL?: string }> = Array.isArray(data?.hits)
                ? data.hits
                : [];
              for (const hit of hits.slice(0, 4)) {
                const hitUrl = hit.webformatURL || hit.largeImageURL;
                if (!hitUrl) continue;
                const img = await loadSafeImage(hitUrl);
                if (img) {
                  cardImagesRef.current.set(cardKey, img);
                  return img;
                }
              }
            }
          } catch {}
        }
        return null;
      })().finally(() => {
        inFlightImagesRef.current.delete(inFlightKey);
      });

      inFlightImagesRef.current.set(inFlightKey, job);
      return job;
    },
    [loadSafeImage]
  );

  useEffect(() => {
    if (!isOpen || !showImages || activeItems.length === 0) return;
    let cancelled = false;
    Promise.all(
      activeItems.map(async (item) => {
        const img = await loadCardImage(item.card);
        if (img && !cancelled) {
          setImageRevision((r) => r + 1);
        }
      })
    ).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, showImages, activeItems, loadCardImage]);

  const ensureVoiceArrayBuffer = useCallback(
    async (text: string, lang: string): Promise<ArrayBuffer | null> => {
      const clean = stripWordEmojis(text);
      if (!clean) return null;
      const langShort = (lang || "de").toLowerCase().split(/[-_]/)[0] || "de";
      const key = getVoiceCacheKey(clean, langShort);

      const memHit = audioBytesRef.current.get(key);
      if (memHit && memHit.byteLength > 100) {
        return memHit;
      }

      const pending = inFlightVoiceRef.current.get(key);
      if (pending) return pending;

      const googleFallbackUrl = `/api/tts?text=${encodeURIComponent(clean)}&lang=${encodeURIComponent(langShort)}&voice=google`;

      const job = (async (): Promise<ArrayBuffer | null> => {
        // 1. Check Cache Storage first (0ms local disk hit)
        if ("caches" in window) {
          try {
            const cache = await caches.open(REELS_AUDIO_CACHE_NAME);
            const cachedGoogle = await cache.match(googleFallbackUrl);
            if (cachedGoogle && cachedGoogle.ok) {
              const cType = cachedGoogle.headers.get("content-type") || "";
              if (cType.includes("audio")) {
                const buf = await cachedGoogle.arrayBuffer();
                if (buf.byteLength > 100) {
                  audioBytesRef.current.set(key, buf);
                  return buf;
                }
              }
            }
          } catch {}
        }

        // 2. Try user's preferred TTS engine (Gradio / Piper / Google)
        try {
          const preferred = await fetchAudioBlob(clean, langShort);
          if (preferred && preferred.blob.size > 100) {
            const buf = await preferred.blob.arrayBuffer();
            if (buf.byteLength > 100) {
              audioBytesRef.current.set(key, buf);
              return buf;
            }
          }
        } catch {}

        // 3. Always fallback cleanly to Google TTS (never fails with missing Piper 404)
        try {
          const res = await fetch(googleFallbackUrl);
          if (res.ok) {
            const cType = res.headers.get("content-type") || "";
            if (cType.includes("audio")) {
              const resClone = res.clone();
              const buf = await res.arrayBuffer();
              if (buf.byteLength > 100) {
                audioBytesRef.current.set(key, buf);
                if ("caches" in window) {
                  caches
                    .open(REELS_AUDIO_CACHE_NAME)
                    .then((cache) => cache.put(googleFallbackUrl, resClone))
                    .catch(() => {});
                }
                return buf;
              }
            }
          }
        } catch {}

        return null;
      })().finally(() => {
        inFlightVoiceRef.current.delete(key);
      });

      inFlightVoiceRef.current.set(key, job);
      return job;
    },
    []
  );

  const decodeVoiceBuffer = useCallback(
    async (ctx: AudioContext, text: string, lang: string): Promise<AudioBuffer | null> => {
      const key = getVoiceCacheKey(text, lang);
      let ctxMap = decodedVoiceCacheRef.current.get(ctx);
      if (!ctxMap) {
        ctxMap = new Map<string, AudioBuffer>();
        decodedVoiceCacheRef.current.set(ctx, ctxMap);
      }
      const existing = ctxMap.get(key);
      if (existing) return existing;

      const bytes = await ensureVoiceArrayBuffer(text, lang);
      if (!bytes || bytes.byteLength < 100) return null;
      try {
        // CRITICAL: clone with .slice(0) so decodeAudioData never detaches audioBytesRef!
        const decoded = await ctx.decodeAudioData(bytes.slice(0));
        ctxMap.set(key, decoded);
        return decoded;
      } catch {
        return null;
      }
    },
    [ensureVoiceArrayBuffer]
  );

  const getCachedDecodedVoice = useCallback(
    (ctx: AudioContext | null, text: string, lang: string): AudioBuffer | null => {
      if (!ctx) return null;
      const key = getVoiceCacheKey(text, lang);
      return decodedVoiceCacheRef.current.get(ctx)?.get(key) || null;
    },
    []
  );

  // Pre-download all active word pronunciations upfront so playback is instantaneous (0ms)
  const preloadAllVoices = useCallback(async () => {
    if (!enableVoice || activeItems.length === 0) {
      setVoiceReadyCount(0);
      setIsPreloadingAudio(false);
      return;
    }

    setIsPreloadingAudio(true);
    let readyCount = 0;
    activeItems.forEach((item) => {
      const spoken = getCardSpokenText(item.card, voiceWithArticle);
      const k = getVoiceCacheKey(spoken, item.card.frontLang || "de");
      if (audioBytesRef.current.has(k)) readyCount++;
    });
    setVoiceReadyCount(readyCount);

    const queue = [...activeItems];
    const concurrency = 4;
    const workers = Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
      while (queue.length > 0) {
        const nextItem = queue.shift();
        if (!nextItem) break;
        const lang = nextItem.card.frontLang || "de";
        const spoken = getCardSpokenText(nextItem.card, voiceWithArticle);
        const buf = await ensureVoiceArrayBuffer(spoken, lang);
        if (buf && previewAudioCtxRef.current && previewAudioCtxRef.current.state !== "closed") {
          await decodeVoiceBuffer(previewAudioCtxRef.current, spoken, lang);
        }
        let currentReady = 0;
        activeItems.forEach((it) => {
          const sp = getCardSpokenText(it.card, voiceWithArticle);
          if (audioBytesRef.current.has(getVoiceCacheKey(sp, it.card.frontLang || "de"))) {
            currentReady++;
          }
        });
        setVoiceReadyCount(currentReady);
      }
    });

    await Promise.all(workers);
    setIsPreloadingAudio(false);
  }, [enableVoice, voiceWithArticle, activeItems, ensureVoiceArrayBuffer, decodeVoiceBuffer]);

  useEffect(() => {
    if (!isOpen || !enableVoice || activeItems.length === 0) return;
    preloadAllVoices();
  }, [isOpen, enableVoice, voiceWithArticle, activeItems, preloadAllVoices]);

  const playPreviewTick = useCallback((isRevealDing: boolean) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!previewAudioCtxRef.current || previewAudioCtxRef.current.state === "closed") {
        previewAudioCtxRef.current = new AudioCtx();
      }
      const ctx = previewAudioCtxRef.current;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const now = ctx.currentTime;

      if (isRevealDing) {
        [659.25, 880, 1174.66].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, now + idx * 0.07);
          gain.gain.setValueAtTime(0.09, now + idx * 0.07);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.25);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now + idx * 0.07);
          osc.stop(now + idx * 0.07 + 0.26);
        });
      } else {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(980, now);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
      }
    } catch {}
  }, []);

  // Draw pixel-identical 1080x1920 preview
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (activeItems.length === 0) {
      partBoxesRef.current = [];
      const theme = REEL_THEMES[themeId];
      const grad = ctx.createLinearGradient(0, 0, 0, 1920);
      grad.addColorStop(0, theme.bgTop);
      grad.addColorStop(1, theme.bgBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1920);
      ctx.fillStyle = themeId === "cartoon_warm" ? "#0F172A" : "#FFFFFF";
      ctx.font = `700 44px ${(REEL_FONTS[fontId] || REEL_FONTS.alexandria).stack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "rtl";
      ctx.fillText("اختر بطاقة واحدة على الأقل للمعاينة", 540, 960);
      return;
    }

    const clamped = Math.min(Math.max(0, previewTime), Math.max(0.001, totalDuration - 0.001));
    if (showOutro && clamped >= quizDuration) {
      partBoxesRef.current = [];
      drawOutroFrame(ctx, 1080, 1920, {
        outroElapsed: clamped - quizDuration,
        outroSec,
        themeId,
        fontId,
        pageHandle,
        loadedLogo: brandLogoImgRef.current,
        whatsappNumber,
        outroTitle,
        totalSlides: activeItems.length,
        transparentImageBg,
      });
      return;
    }

    const slideIndex = Math.min(activeItems.length - 1, Math.floor(clamped / slideDuration));
    const slideElapsed = clamped - slideIndex * slideDuration;
    const item = activeItems[slideIndex];
    const img = showImages
      ? cardImagesRef.current.get(getCardImageMapKey(item.card)) ||
        (item.card.frontImage ? loadedImagesRef.current.get(item.card.frontImage) || null : null)
      : null;

    partBoxesRef.current = drawReelFrame(ctx, 1080, 1920, {
      item,
      slideIndex,
      totalSlides: activeItems.length,
      slideElapsed,
      countdownSec,
      revealSec,
      themeId,
      templateId,
      fontId,
      pageHandle,
      loadedImage: img,
      loadedLogo: brandLogoImgRef.current,
      showLogoInVideo,
      showContactInVideo,
      showFooter,
      transparentImageBg,
      whatsappNumber,
      layout,
      selectedParts: !isPlaying && !isExporting ? selectedParts : [],
      showCenterGuide: isDragging && showCenterGuide,
    });
  }, [
    previewTime,
    activeItems,
    slideDuration,
    quizDuration,
    totalDuration,
    countdownSec,
    revealSec,
    themeId,
    templateId,
    fontId,
    fontRevision,
    imageRevision,
    pageHandle,
    showImages,
    showLogoInVideo,
    showContactInVideo,
    showFooter,
    transparentImageBg,
    whatsappNumber,
    showOutro,
    outroSec,
    outroTitle,
    layout,
    selectedParts,
    isPlaying,
    isExporting,
    isDragging,
    showCenterGuide,
  ]);

  // Pointer drag interaction on the 1080x1920 preview canvas
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 1080,
      y: ((e.clientY - rect.top) / rect.height) * 1920,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPlaying || isExporting || activeItems.length === 0) return;
    if (showOutro && previewTimeRef.current >= quizDuration) return;
    const pt = getCanvasPoint(e);

    // Check bottom height-resize grip & side width-resize grips of primary selected part first
    if (primarySelectedPart) {
      const activeBox = partBoxesRef.current.find((b) => b.key === primarySelectedPart);
      if (activeBox) {
        const gripCenterX = activeBox.x + activeBox.w / 2;
        const gripCenterY = activeBox.y + activeBox.h + 10;
        if (Math.abs(pt.x - gripCenterX) <= 85 && Math.abs(pt.y - gripCenterY) <= 28) {
          const origTransforms: Partial<Record<ReelPartKey, ReelPartTransform>> = {};
          selectedParts.forEach((k) => {
            origTransforms[k] = { ...layout[k] };
          });
          setIsDragging(true);
          dragStateRef.current = {
            primaryPart: primarySelectedPart,
            parts: [...selectedParts],
            mode: "resizeHeight",
            startCanvasX: pt.x,
            startCanvasY: pt.y,
            origTransforms,
            origBoxW: Math.max(40, activeBox.w),
            origBoxH: Math.max(40, activeBox.h),
            initialLayoutSnapshot: structuredClone(layout),
            moved: false,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }

        const rightGripX = Math.min(1058, activeBox.x + activeBox.w + 10);
        const leftGripX = Math.max(22, activeBox.x - 10);
        const sideGripY = activeBox.y + activeBox.h / 2;
        const hitRight = Math.abs(pt.x - rightGripX) <= 28 && Math.abs(pt.y - sideGripY) <= 68;
        const hitLeft = Math.abs(pt.x - leftGripX) <= 28 && Math.abs(pt.y - sideGripY) <= 68;
        if (hitRight || hitLeft) {
          const origTransforms: Partial<Record<ReelPartKey, ReelPartTransform>> = {};
          selectedParts.forEach((k) => {
            origTransforms[k] = { ...layout[k] };
          });
          setIsDragging(true);
          dragStateRef.current = {
            primaryPart: primarySelectedPart,
            parts: [...selectedParts],
            mode: "resizeWidth",
            resizeWidthSide: hitLeft ? "left" : "right",
            startCanvasX: pt.x,
            startCanvasY: pt.y,
            origTransforms,
            origBoxW: Math.max(40, activeBox.w),
            origBoxH: Math.max(40, activeBox.h),
            initialLayoutSnapshot: structuredClone(layout),
            moved: false,
          };
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
      }
    }

    // Hit test from top-most to bottom-most
    const boxes = [...partBoxesRef.current].reverse();
    const hit = boxes.find(
      (b) => pt.x >= b.x - 16 && pt.x <= b.x + b.w + 16 && pt.y >= b.y - 16 && pt.y <= b.y + b.h + 16
    );
    if (!hit) {
      setSelectedParts([]);
      return;
    }

    const additive = isMultiSelectMode || e.shiftKey || e.ctrlKey || e.metaKey;
    let nextSelected: ReelPartKey[];
    let toggleOffOnClick: ReelPartKey | null = null;

    if (additive) {
      if (selectedParts.includes(hit.key)) {
        nextSelected = selectedParts;
        if (selectedParts.length > 1) {
          toggleOffOnClick = hit.key;
        }
      } else {
        nextSelected = [...selectedParts, hit.key];
      }
    } else if (selectedParts.includes(hit.key) && selectedParts.length > 1) {
      // Keep multi-selection intact so user can drag the selected group directly
      nextSelected = selectedParts;
    } else {
      nextSelected = [hit.key];
    }

    setSelectedParts(nextSelected);
    const origTransforms: Partial<Record<ReelPartKey, ReelPartTransform>> = {};
    nextSelected.forEach((k) => {
      origTransforms[k] = { ...layout[k] };
    });

    setIsDragging(true);
    dragStateRef.current = {
      primaryPart: hit.key,
      parts: nextSelected,
      mode: "move",
      startCanvasX: pt.x,
      startCanvasY: pt.y,
      origTransforms,
      origBoxW: Math.max(40, hit.w),
      origBoxH: Math.max(40, hit.h),
      initialLayoutSnapshot: structuredClone(layout),
      moved: false,
      toggleOffOnClick,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const pt = getCanvasPoint(e);
    const dx = pt.x - drag.startCanvasX;
    const dy = pt.y - drag.startCanvasY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      drag.moved = true;
    }

    if (drag.mode === "resizeHeight") {
      const primaryOrig = drag.origTransforms[drag.primaryPart];
      if (!primaryOrig) return;
      const origHS = primaryOrig.heightScale ?? 1;
      const baseH = drag.origBoxH / Math.max(0.55, origHS);
      const nextPrimaryHS = Math.min(
        1.65,
        Math.max(0.55, Number(((drag.origBoxH + dy) / baseH).toFixed(2)))
      );
      const deltaHS = nextPrimaryHS - origHS;

      setLayout((prev) => {
        const next = { ...prev };
        drag.parts.forEach((k) => {
          const orig = drag.origTransforms[k];
          if (!orig) return;
          const base = orig.heightScale ?? 1;
          next[k] = {
            ...prev[k],
            heightScale: Math.min(1.65, Math.max(0.55, Number((base + deltaHS).toFixed(2)))),
          };
        });
        return next;
      });
      return;
    }

    if (drag.mode === "resizeWidth") {
      const primaryOrig = drag.origTransforms[drag.primaryPart];
      if (!primaryOrig) return;
      const origWS = primaryOrig.widthScale ?? 1;
      const baseW = drag.origBoxW / Math.max(0.55, origWS);
      const signedDx = drag.resizeWidthSide === "left" ? -dx : dx;
      const nextPrimaryWS = Math.min(
        1.65,
        Math.max(0.55, Number(((drag.origBoxW + signedDx * 2) / baseW).toFixed(2)))
      );
      const deltaWS = nextPrimaryWS - origWS;

      setLayout((prev) => {
        const next = { ...prev };
        drag.parts.forEach((k) => {
          const orig = drag.origTransforms[k];
          if (!orig) return;
          const base = orig.widthScale ?? 1;
          next[k] = {
            ...prev[k],
            widthScale: Math.min(1.65, Math.max(0.55, Number((base + deltaWS).toFixed(2)))),
          };
        });
        return next;
      });
      return;
    }

    const primaryOrig = drag.origTransforms[drag.primaryPart];
    if (!primaryOrig) return;

    const rawPrimaryNextX = Math.max(-420, Math.min(420, Math.round(primaryOrig.x + dx)));
    const nearCenter = Math.abs(rawPrimaryNextX) < 24;
    const effectiveDx = nearCenter ? -primaryOrig.x : dx;
    setShowCenterGuide(nearCenter);

    setLayout((prev) => {
      const next = { ...prev };
      drag.parts.forEach((k) => {
        const orig = drag.origTransforms[k];
        if (!orig) return;
        const nextX = Math.max(-420, Math.min(420, Math.round(orig.x + effectiveDx)));
        const nextY = Math.max(40, Math.min(1860, Math.round(orig.y + dy)));
        next[k] = {
          ...prev[k],
          x: nextX,
          y: nextY,
        };
      });
      return next;
    });
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (drag) {
      if (drag.moved) {
        pushLayoutUndo(drag.initialLayoutSnapshot);
      } else if (drag.toggleOffOnClick) {
        setSelectedParts((prev) => prev.filter((k) => k !== drag.toggleOffOnClick));
      }
      dragStateRef.current = null;
      setIsDragging(false);
      setShowCenterGuide(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  const stopActivePreviewVoice = useCallback(() => {
    if (activePreviewVoiceSourceRef.current) {
      try {
        activePreviewVoiceSourceRef.current.stop();
        activePreviewVoiceSourceRef.current.disconnect();
      } catch {}
      activePreviewVoiceSourceRef.current = null;
    }
  }, []);

  const ensurePreviewAudioCtx = useCallback((): AudioContext | null => {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!previewAudioCtxRef.current || previewAudioCtxRef.current.state === "closed") {
      previewAudioCtxRef.current = new AudioCtx();
    }
    const ctx = previewAudioCtxRef.current;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }, []);

  const playSlideVoiceNow = useCallback(
    (item: ReelQuestionItem) => {
      if (!enableVoice) return;
      const ctx = ensurePreviewAudioCtx();
      if (!ctx) return;
      const word = getCardSpokenText(item.card, voiceWithArticle);
      const lang = item.card.frontLang || "de";
      const playBuffer = (buf: AudioBuffer) => {
        stopActivePreviewVoice();
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        activePreviewVoiceSourceRef.current = src;
        src.onended = () => {
          if (activePreviewVoiceSourceRef.current === src) {
            activePreviewVoiceSourceRef.current = null;
          }
        };
        src.start(0);
      };

      const instantBuf = getCachedDecodedVoice(ctx, word, lang);
      if (instantBuf) {
        playBuffer(instantBuf);
        return;
      }

      decodeVoiceBuffer(ctx, word, lang).then((buf) => {
        if (buf) playBuffer(buf);
      });
    },
    [enableVoice, voiceWithArticle, ensurePreviewAudioCtx, stopActivePreviewVoice, getCachedDecodedVoice, decodeVoiceBuffer]
  );

  useEffect(() => {
    if (!isPlaying) {
      stopActivePreviewVoice();
      return;
    }
    if (activeItems.length === 0 || isExporting) return;

    let rafId = 0;
    let lastTs = performance.now();
    let lastMarker = "";
    let lastQuestionSpokenSlide = -1;
    let lastAnswerSpokenSlide = -1;

    const wantQuestion = voiceTiming === "question" || voiceTiming === "both";
    const wantAnswer = voiceTiming === "answer" || voiceTiming === "both";

    // Trigger slide audio immediately on playback start based on selected voiceTiming
    const initialClamped = Math.min(Math.max(0, previewTimeRef.current), Math.max(0.001, totalDuration - 0.001));
    if (!showOutro || initialClamped < quizDuration) {
      const initialSlideIdx = Math.min(activeItems.length - 1, Math.floor(initialClamped / slideDuration));
      const initialElapsed = initialClamped - initialSlideIdx * slideDuration;
      if (activeItems[initialSlideIdx]) {
        if (wantQuestion && initialElapsed < countdownSec) {
          lastQuestionSpokenSlide = initialSlideIdx;
          playSlideVoiceNow(activeItems[initialSlideIdx]);
        } else if (wantAnswer && initialElapsed >= countdownSec) {
          lastAnswerSpokenSlide = initialSlideIdx;
          playSlideVoiceNow(activeItems[initialSlideIdx]);
        }
      }
    }

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      const next = previewTimeRef.current + dt;
      if (next >= totalDuration) {
        previewTimeRef.current = 0;
        setPreviewTime(0);
        setIsPlaying(false);
        stopActivePreviewVoice();
        return;
      }

      previewTimeRef.current = next;
      setPreviewTimeState(next);

      if (showOutro && next >= quizDuration) {
        if (lastMarker !== "outro") {
          lastMarker = "outro";
          if (enableSfx) playPreviewTick(true);
        }
      } else {
        const slideIdx = Math.min(activeItems.length - 1, Math.floor(next / slideDuration));
        const sElapsed = next - slideIdx * slideDuration;
        const secBucket = Math.floor(sElapsed);
        const marker = sElapsed >= countdownSec ? `${slideIdx}:reveal` : `${slideIdx}:tick:${secBucket}`;

        if (activeItems[slideIdx]) {
          if (wantQuestion && slideIdx !== lastQuestionSpokenSlide && sElapsed < countdownSec) {
            lastQuestionSpokenSlide = slideIdx;
            playSlideVoiceNow(activeItems[slideIdx]);
          }
          if (wantAnswer && slideIdx !== lastAnswerSpokenSlide && sElapsed >= countdownSec) {
            lastAnswerSpokenSlide = slideIdx;
            playSlideVoiceNow(activeItems[slideIdx]);
          }
        }

        if (marker !== lastMarker) {
          lastMarker = marker;
          if (enableSfx) {
            playPreviewTick(sElapsed >= countdownSec);
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      stopActivePreviewVoice();
    };
  }, [
    isPlaying,
    activeItems,
    isExporting,
    quizDuration,
    totalDuration,
    showOutro,
    slideDuration,
    countdownSec,
    enableSfx,
    voiceTiming,
    setPreviewTime,
    playPreviewTick,
    playSlideVoiceNow,
    stopActivePreviewVoice,
  ]);

  const scheduleAudioTone = (
    ctx: AudioContext,
    dest: MediaStreamAudioDestinationNode,
    atTime: number,
    isReveal: boolean
  ) => {
    if (isReveal) {
      [659.25, 880, 1174.66].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, atTime + idx * 0.07);
        gain.gain.setValueAtTime(0.0001, atTime + idx * 0.07);
        gain.gain.linearRampToValueAtTime(0.14, atTime + idx * 0.07 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, atTime + idx * 0.07 + 0.28);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(atTime + idx * 0.07);
        osc.stop(atTime + idx * 0.07 + 0.3);
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(980, atTime);
      gain.gain.setValueAtTime(0.0001, atTime);
      gain.gain.linearRampToValueAtTime(0.11, atTime + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.09);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(atTime);
      osc.stop(atTime + 0.11);
    }
  };

  const handleExportVideo = async () => {
    if (activeItems.length === 0 || isExporting) return;
    setIsPlaying(false);
    setIsExporting(true);
    setExportError(null);
    setExportProgress(0);
    setExportStatus("جاري تجهيز الصور والنطق الألماني...");

    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const exportCtx = new AudioCtx();
    if (exportCtx.state === "suspended") {
      await exportCtx.resume().catch(() => {});
    }

    let transcodeTicker: number | null = null;
    try {
      await ensureCanvasFontLoaded(fontId);
      const slideAssets = await Promise.all(
        activeItems.map(async (item) => {
          const img = showImages ? await loadCardImage(item.card) : null;
          const spoken = getCardSpokenText(item.card, voiceWithArticle);
          const voiceBuf = enableVoice
            ? await decodeVoiceBuffer(exportCtx, spoken, item.card.frontLang || "de")
            : null;
          return { img, voiceBuf };
        })
      );

      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = 1080;
      exportCanvas.height = 1920;
      const ctx = exportCanvas.getContext("2d");
      if (!ctx) throw new Error("تعذر تهيئة لوحة الرسم.");

      const audioDest = exportCtx.createMediaStreamDestination();
      const keepAliveOsc = exportCtx.createOscillator();
      const keepAliveGain = exportCtx.createGain();
      keepAliveGain.gain.value = 0.0001;
      keepAliveOsc.connect(keepAliveGain);
      keepAliveGain.connect(audioDest);
      keepAliveOsc.start();

      // Use explicit frame pushing when supported so MediaRecorder never captures partial/jittered frames
      const testStream = exportCanvas.captureStream(0);
      const testTrack = testStream.getVideoTracks()[0] as
        | (MediaStreamTrack & { requestFrame?: () => void })
        | undefined;
      const supportsManualFrame = typeof testTrack?.requestFrame === "function";

      let canvasStream: MediaStream;
      let videoTrack: (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
      if (supportsManualFrame) {
        canvasStream = testStream;
        videoTrack = testTrack;
      } else {
        testStream.getTracks().forEach((tr) => tr.stop());
        canvasStream = exportCanvas.captureStream(30);
        videoTrack = canvasStream.getVideoTracks()[0] as
          | (MediaStreamTrack & { requestFrame?: () => void })
          | undefined;
      }

      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioDest.stream.getAudioTracks(),
      ]);

      // Prefer H.264 / VP9 over VP8, and use high bitrate (8-10 Mbps) to prevent background block pumping
      const mimeCandidates = [
        "video/webm;codecs=h264,opus",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
      ];
      const supportedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
      const targetBitrate = Math.min(
        10_000_000,
        Math.max(5_500_000, Math.floor((80 * 1024 * 1024 * 8) / Math.max(10, totalDuration)))
      );
      const recorder = new MediaRecorder(combinedStream, {
        ...(supportedMime ? { mimeType: supportedMime } : {}),
        videoBitsPerSecond: targetBitrate,
      });

      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const recordingDonePromise = new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          resolve(new Blob(chunks, { type: supportedMime || "video/webm" }));
        };
      });

      const loadedLogoForExport = logoDataUrl
        ? brandLogoImgRef.current || (await decodeImageFromSrc(logoDataUrl))
        : null;

      const renderFrameAt = (timeSec: number) => {
        const clamped = Math.min(Math.max(0, timeSec), Math.max(0.001, totalDuration - 0.001));
        if (showOutro && clamped >= quizDuration) {
          drawOutroFrame(ctx, 1080, 1920, {
            outroElapsed: clamped - quizDuration,
            outroSec,
            themeId,
            fontId,
            pageHandle,
            loadedLogo: loadedLogoForExport,
            whatsappNumber,
            outroTitle,
            totalSlides: activeItems.length,
            transparentImageBg,
          });
        } else {
          const slideIndex = Math.min(activeItems.length - 1, Math.floor(clamped / slideDuration));
          const slideElapsed = clamped - slideIndex * slideDuration;
          drawReelFrame(ctx, 1080, 1920, {
            item: activeItems[slideIndex],
            slideIndex,
            totalSlides: activeItems.length,
            slideElapsed,
            countdownSec,
            revealSec,
            themeId,
            templateId,
            fontId,
            pageHandle,
            loadedImage: slideAssets[slideIndex]?.img || null,
            loadedLogo: loadedLogoForExport,
            showLogoInVideo,
            showContactInVideo,
            showFooter,
            transparentImageBg,
            whatsappNumber,
            layout,
            selectedParts: [],
            showCenterGuide: false,
          });
        }
        if (supportsManualFrame) {
          videoTrack?.requestFrame?.();
        }
      };

      // Draw frame 0 cleanly before recording starts
      renderFrameAt(0);

      const audioStart = exportCtx.currentTime + 0.08;
      activeItems.forEach((_, sIdx) => {
        const slideOffset = sIdx * slideDuration;
        if (enableSfx) {
          for (let sec = 0; sec < countdownSec; sec++) {
            scheduleAudioTone(exportCtx, audioDest, audioStart + slideOffset + sec, false);
          }
          scheduleAudioTone(exportCtx, audioDest, audioStart + slideOffset + countdownSec, true);
        }
        const vBuf = slideAssets[sIdx]?.voiceBuf;
        if (enableVoice && vBuf) {
          if (voiceTiming === "question" || voiceTiming === "both") {
            const srcQ = exportCtx.createBufferSource();
            srcQ.buffer = vBuf;
            srcQ.connect(audioDest);
            const startQ = audioStart + slideOffset + 0.03;
            const maxWindowQ = voiceTiming === "both" ? countdownSec - 0.08 : slideDuration - 0.08;
            srcQ.start(startQ);
            srcQ.stop(startQ + Math.min(vBuf.duration + 0.05, Math.max(0.25, maxWindowQ)));
          }
          if (voiceTiming === "answer" || voiceTiming === "both") {
            const srcA = exportCtx.createBufferSource();
            srcA.buffer = vBuf;
            srcA.connect(audioDest);
            const startA = audioStart + slideOffset + countdownSec + 0.03;
            srcA.start(startA);
            srcA.stop(startA + Math.min(vBuf.duration + 0.05, Math.max(0.25, revealSec - 0.08)));
          }
        }
      });

      if (showOutro && enableSfx) {
        scheduleAudioTone(exportCtx, audioDest, audioStart + quizDuration, true);
      }

      setExportStatus(`جاري تسجيل الفيديو (${Math.round(totalDuration)} ثانية)...`);
      recorder.start(250);

      const startPerf = performance.now();
      const frameIntervalMs = 1000 / 30;
      let nextFrameDue = startPerf + frameIntervalMs;
      let lastUiProgress = 0;
      let lastUiUpdatePerf = startPerf;

      await new Promise<void>((resolve) => {
        let finished = false;
        let rafId = 0;
        let fallbackTimer = 0;

        const tick = () => {
          if (finished) return;
          const now = performance.now();
          const elapsed = (now - startPerf) / 1000;

          if (elapsed >= totalDuration) {
            finished = true;
            window.clearTimeout(fallbackTimer);
            cancelAnimationFrame(rafId);
            renderFrameAt(totalDuration);
            setExportProgress(88);
            window.setTimeout(resolve, 60);
            return;
          }

          if (now >= nextFrameDue - 2) {
            renderFrameAt(elapsed);
            while (nextFrameDue <= now) {
              nextFrameDue += frameIntervalMs;
            }
            const pct = Math.min(88, Math.round((elapsed / totalDuration) * 88));
            if (pct > lastUiProgress && now - lastUiUpdatePerf >= 220) {
              lastUiProgress = pct;
              lastUiUpdatePerf = now;
              setExportProgress(pct);
            }
          }

          rafId = requestAnimationFrame(tick);
          window.clearTimeout(fallbackTimer);
          fallbackTimer = window.setTimeout(tick, 40);
        };

        rafId = requestAnimationFrame(tick);
        fallbackTimer = window.setTimeout(tick, 40);
      });

      try {
        keepAliveOsc.stop();
      } catch {}
      recorder.stop();
      const webmBlob = await recordingDonePromise;

      setExportStatus("جاري التحويل عالي الثبات إلى MP4...");
      setExportProgress(90);
      transcodeTicker = window.setInterval(() => {
        setExportProgress((p) => (p < 98 ? p + 1 : p));
      }, 650);

      const form = new FormData();
      form.append("video", webmBlob, "reel.webm");
      const convertController = new AbortController();
      const convertTimeout = window.setTimeout(() => convertController.abort(), 150000);
      let convertRes: Response | null = null;
      try {
        convertRes = await authFetch("/api/reels/convert-mp4", {
          method: "POST",
          body: form,
          signal: convertController.signal,
        });
      } finally {
        window.clearTimeout(convertTimeout);
      }

      if (transcodeTicker) {
        window.clearInterval(transcodeTicker);
        transcodeTicker = null;
      }

      let downloadBlob = webmBlob;
      let downloadExt = "webm";

      if (convertRes && convertRes.ok) {
        downloadBlob = await convertRes.blob();
        downloadExt = "mp4";
      }

      setExportProgress(100);
      const url = URL.createObjectURL(downloadBlob);
      const a = document.createElement("a");
      a.href = url;
      const safeFolder = (folderName || "library").replace(/[^\w\u0600-\u06FF-]+/g, "_");
      a.download = `reel_${safeFolder}.${downloadExt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setExportStatus("تم تنزيل الفيديو بنجاح!");
    } catch (err: any) {
      if (transcodeTicker) window.clearInterval(transcodeTicker);
      console.error("[Reels Export Error]", err);
      setExportError(err?.message || "حدث خطأ أثناء إنشاء الفيديو.");
    } finally {
      setIsExporting(false);
      exportCtx.close().catch(() => {});
    }
  };

  const handleRerollDistractors = (cardId: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.card.id !== cardId) return q;
        const { options, correctIndex } = buildOptionsForCard(
          q.card,
          sourceCards,
          templateId,
          voiceWithArticle,
          distractorSource,
          currentAiBank
        );
        return { ...q, options, correctIndex };
      })
    );
  };

  const handleRedistributeAllOptions = () => {
    setQuestions((prev) =>
      assignOptionsBatch(prev, sourceCards, templateId, voiceWithArticle, distractorSource, currentAiBank)
    );
  };

  const handleToggleInclude = (cardId: string) => {
    setQuestions((prev) =>
      prev.map((q) => (q.card.id === cardId ? { ...q, included: !q.included } : q))
    );
    setPreviewTime(0);
    setIsPlaying(false);
  };

  const handleOptionEdit = (cardId: string, optIdx: number, val: string) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.card.id !== cardId) return q;
        const nextOpts = [...q.options];
        nextOpts[optIdx] = val;
        return { ...q, options: nextOpts };
      })
    );
  };

  if (!isOpen) return null;

  const formatSec = (s: number) => {
    const rounded = Math.max(0, Math.floor(s));
    const m = Math.floor(rounded / 60);
    const rem = rounded % 60;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  };

  const TABS: Array<{ id: StudioTabId; label: string; icon: React.ReactNode }> = [
    { id: "layout", label: "الترتيب والحجم", icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
    { id: "options", label: "الخيارات والصوت", icon: <Wand2 className="w-3.5 h-3.5" /> },
    { id: "style", label: "القالب والمظهر", icon: <Palette className="w-3.5 h-3.5" /> },
    { id: "cards", label: `البطاقات (${activeItems.length})`, icon: <ListChecks className="w-3.5 h-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-950 text-slate-100 w-screen h-dvh flex flex-col overflow-hidden"
      dir="rtl"
    >
      {/* Slim Pro Studio Header */}
      <header className="h-12 px-4 border-b border-slate-800/90 flex items-center justify-between gap-3 bg-slate-900/95 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-500 to-amber-500 text-white flex items-center justify-center shrink-0">
            <Film className="w-4 h-4" />
          </div>
          <h2 className="text-sm font-black text-white truncate">استوديو الريلز</h2>
          <span className="text-[11px] font-bold text-slate-400 truncate hidden sm:inline">
            • {folderName || "البطاقات المختارة"} • {activeItems.length} أسئلة ({Math.round(totalDuration)} ثانية)
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={isExporting}
          aria-label="إغلاق"
          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Adobe-Style Split Workspace: RIGHT = Pure Full-Height Sharp Video Monitor | LEFT = Tabbed Inspector & Export Dock */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* RIGHT SIDE IN RTL: PURE FULL-HEIGHT VIDEO MONITOR (Zero buttons above/below, sharp clean rectangle) */}
        <div className="shrink-0 h-[46dvh] lg:h-full bg-neutral-950 flex items-center justify-center p-0 border-b lg:border-b-0 lg:border-l border-slate-800">
          <div className="relative h-full aspect-[9/16] max-w-full bg-black border-x border-slate-800/80 touch-none overflow-hidden">
            <canvas
              ref={previewCanvasRef}
              width={1080}
              height={1920}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              className={`w-full h-full block rounded-none ${
                isPlaying || isExporting ? "cursor-default" : "cursor-grab active:cursor-grabbing"
              }`}
            />
          </div>
        </div>

        {/* LEFT SIDE IN RTL: ORGANIZED ADOBE-STYLE INSPECTOR + TRANSPORT & EXPORT DOCK */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col bg-slate-900">
          {/* Inspector Tabs Bar */}
          <nav className="px-3 sm:px-4 pt-2.5 border-b border-slate-800 bg-slate-900/90 flex items-center gap-1.5 overflow-x-auto shrink-0">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-2 text-xs font-black flex items-center gap-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? "border-sky-400 text-sky-400 bg-slate-800/50 rounded-t-lg"
                      : "border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/30 rounded-t-lg"
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Active Inspector Tab Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
            {/* TAB 1: LAYOUT, MULTI-MOVE & PRESETS */}
            {activeTab === "layout" && (
              <div className="space-y-4 max-w-3xl">
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 text-xs font-black text-slate-200">
                      <Move className="w-4 h-4 text-sky-400" />
                      <span>
                        {selectedParts.length > 1
                          ? `تم تحديد ${selectedParts.length} عناصر معاً (اسحبها من الفيديو)`
                          : "اختر عنصراً أو اسحبه مباشرة على الفيديو"}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleUndoLayout}
                        disabled={layoutUndoStack.length === 0}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-black flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        <span>تراجع</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          pushLayoutUndo(layout);
                          setLayout(getDefaultLayoutForTemplate(templateId));
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>إعادة الترتيب</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {PART_LABELS.map((p) => {
                      const isSel = selectedParts.includes(p.key);
                      const isHiddenBranding =
                        (p.key === "logo" && !showLogoInVideo) ||
                        (p.key === "contact" && !showContactInVideo) ||
                        (p.key === "footer" && !showFooter);
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={(e) => {
                            if (p.key === "logo" && !showLogoInVideo) setShowLogoInVideo(true);
                            if (p.key === "contact" && !showContactInVideo) setShowContactInVideo(true);
                            if (p.key === "footer" && !showFooter) setShowFooter(true);
                            if (showOutro && previewTimeRef.current >= quizDuration) {
                              setIsPlaying(false);
                              setPreviewTime(0);
                            }
                            const additive = isMultiSelectMode || e.shiftKey || e.ctrlKey || e.metaKey;
                            if (additive) {
                              setSelectedParts((prev) =>
                                prev.includes(p.key) ? prev.filter((k) => k !== p.key) : [...prev, p.key]
                              );
                            } else {
                              setSelectedParts([p.key]);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-black border transition-colors cursor-pointer ${
                            isSel
                              ? "bg-sky-500 border-sky-400 text-white"
                              : isHiddenBranding
                                ? "bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-200 hover:bg-slate-800"
                                : "bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800"
                          }`}
                        >
                          {p.label}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setIsMultiSelectMode((m) => !m)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border flex items-center gap-1 transition-colors cursor-pointer mr-auto ${
                        isMultiSelectMode
                          ? "bg-indigo-600 border-indigo-400 text-white"
                          : "bg-slate-800 border-slate-700 text-indigo-300 hover:bg-slate-700"
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>تحديد متعدد</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const visibleKeys = PART_LABELS.filter(
                          (p) =>
                            (p.key !== "logo" || showLogoInVideo) &&
                            (p.key !== "contact" || showContactInVideo) &&
                            (p.key !== "footer" || showFooter)
                        ).map((p) => p.key);
                        setSelectedParts((prev) =>
                          prev.length === visibleKeys.length ? [visibleKeys[1]] : visibleKeys
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-black border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    >
                      {selectedParts.length >= 6 ? "عنصر واحد" : "تحديد الكل"}
                    </button>
                  </div>

                  {primarySelectedPart && (
                    <div className="space-y-2.5 pt-2 border-t border-slate-800">
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold text-slate-400 w-14 shrink-0">الحجم:</span>
                        <input
                          type="range"
                          min={0.55}
                          max={1.45}
                          step={0.05}
                          value={layout[primarySelectedPart].scale}
                          onPointerDown={() => pushLayoutUndo(layout)}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setLayout((prev) => {
                              const next = { ...prev };
                              selectedParts.forEach((k) => {
                                next[k] = { ...prev[k], scale: val };
                              });
                              return next;
                            });
                          }}
                          className="flex-1 accent-sky-500 cursor-pointer"
                        />
                        <span className="text-xs font-black text-slate-200 w-11 text-left tabular-nums">
                          {Math.round(layout[primarySelectedPart].scale * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            pushLayoutUndo(layout);
                            setLayout((prev) => {
                              const next = { ...prev };
                              selectedParts.forEach((k) => {
                                next[k] = { ...prev[k], x: 0 };
                              });
                              return next;
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-black flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <AlignCenterHorizontal className="w-3.5 h-3.5" />
                          <span>توسيط</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold text-slate-400 w-14 shrink-0">العرض:</span>
                        <input
                          type="range"
                          min={0.55}
                          max={1.65}
                          step={0.05}
                          value={layout[primarySelectedPart].widthScale ?? 1}
                          onPointerDown={() => pushLayoutUndo(layout)}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setLayout((prev) => {
                              const next = { ...prev };
                              selectedParts.forEach((k) => {
                                next[k] = { ...prev[k], widthScale: val };
                              });
                              return next;
                            });
                          }}
                          className="flex-1 accent-emerald-500 cursor-pointer"
                        />
                        <span className="text-xs font-black text-slate-200 w-11 text-left tabular-nums">
                          {Math.round((layout[primarySelectedPart].widthScale ?? 1) * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            pushLayoutUndo(layout);
                            setLayout((prev) => {
                              const next = { ...prev };
                              selectedParts.forEach((k) => {
                                next[k] = { ...prev[k], widthScale: 1 };
                              });
                              return next;
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-black cursor-pointer shrink-0"
                        >
                          100%
                        </button>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold text-slate-400 w-14 shrink-0">الارتفاع:</span>
                        <input
                          type="range"
                          min={0.55}
                          max={1.65}
                          step={0.05}
                          value={layout[primarySelectedPart].heightScale ?? 1}
                          onPointerDown={() => pushLayoutUndo(layout)}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            setLayout((prev) => {
                              const next = { ...prev };
                              selectedParts.forEach((k) => {
                                next[k] = { ...prev[k], heightScale: val };
                              });
                              return next;
                            });
                          }}
                          className="flex-1 accent-indigo-500 cursor-pointer"
                        />
                        <span className="text-xs font-black text-slate-200 w-11 text-left tabular-nums">
                          {Math.round((layout[primarySelectedPart].heightScale ?? 1) * 100)}%
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            pushLayoutUndo(layout);
                            setLayout((prev) => {
                              const next = { ...prev };
                              selectedParts.forEach((k) => {
                                next[k] = { ...prev[k], widthScale: 1, heightScale: 1, scale: 1 };
                              });
                              return next;
                            });
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-black cursor-pointer shrink-0"
                        >
                          الكل 100%
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Presets Box */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-black text-slate-200">البريسيتات المحفوظة للترتيب</span>
                    {!isAddingPreset ? (
                      <button
                        type="button"
                        onClick={() => {
                          setNewPresetName(`ترتيب ${layoutPresets.length + 1}`);
                          setIsAddingPreset(true);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>حفظ الترتيب كـ بريسيت</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-1.5 flex-1 justify-end">
                        <input
                          type="text"
                          value={newPresetName}
                          onChange={(e) => setNewPresetName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleSavePreset();
                            if (e.key === "Escape") setIsAddingPreset(false);
                          }}
                          placeholder="اسم البريسيت..."
                          autoFocus
                          className="w-36 sm:w-44 px-2.5 py-1 rounded-lg border border-emerald-500/60 bg-slate-900 text-xs font-bold text-white focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleSavePreset}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
                        >
                          حفظ
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsAddingPreset(false)}
                          className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-black cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    )}
                  </div>

                  {layoutPresets.length === 0 ? (
                    <p className="text-[11px] font-bold text-slate-500">
                      لا توجد بريسيتات محفوظة بعد. عدّل أماكن العناصر على الفيديو ثم اضغط حفظ كـ بريسيت.
                    </p>
                  ) : (
                    <div className="flex items-center gap-2 flex-wrap">
                      {layoutPresets.map((preset) => (
                        <div
                          key={preset.id}
                          className={`inline-flex items-center rounded-lg border text-xs font-black overflow-hidden ${
                            activePresetId === preset.id
                              ? "bg-emerald-600 border-emerald-500 text-white"
                              : "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700/80"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleApplyPreset(preset)}
                            className="px-3 py-1.5 cursor-pointer"
                          >
                            {preset.name}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePreset(preset.id)}
                            title="حذف"
                            className="px-2 py-1.5 border-r border-slate-700/80 hover:bg-rose-600/30 hover:text-rose-200 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: DISTRACTOR SOURCE (AI 50 WORDS vs FOLDER ONLY) & AUDIO/TIMER */}
            {activeTab === "options" && (
              <div className="space-y-4 max-w-3xl">
                {/* Distractor Generation Mode */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-black text-slate-200">مصدر الخيارات التمويهية</span>
                    <button
                      type="button"
                      onClick={handleRedistributeAllOptions}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                    >
                      <Dices className="w-3.5 h-3.5 text-sky-400" />
                      <span>إعادة توزيع الخيارات</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleSwitchDistractorSource("folder_only")}
                      className={`text-right p-3 rounded-xl border transition-all cursor-pointer ${
                        distractorSource === "folder_only"
                          ? "border-sky-500 bg-sky-500/15 ring-1 ring-sky-500"
                          : "border-slate-800 bg-slate-900/70 hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-black text-white flex items-center gap-1.5">
                          <FolderOpen className="w-4 h-4 text-sky-400" />
                          <span>كلمات المجلد فقط</span>
                        </span>
                        {distractorSource === "folder_only" && <Check className="w-4 h-4 text-sky-400" />}
                      </div>
                      <p className="text-[11px] font-bold text-slate-400">
                        يأخذ الخيارات حصراً من كلمات المجلد نفسه ولا يخرج عنها أبداً.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSwitchDistractorSource("ai_bank")}
                      className={`text-right p-3 rounded-xl border transition-all cursor-pointer ${
                        distractorSource === "ai_bank"
                          ? "border-indigo-500 bg-indigo-500/15 ring-1 ring-indigo-500"
                          : "border-slate-800 bg-slate-900/70 hover:bg-slate-800/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-black text-white flex items-center gap-1.5">
                          <Wand2 className="w-4 h-4 text-indigo-400" />
                          <span>ذكاء اصطناعي (50 كلمة + توزيع آلي)</span>
                        </span>
                        {distractorSource === "ai_bank" && <Check className="w-4 h-4 text-indigo-400" />}
                      </div>
                      <p className="text-[11px] font-bold text-slate-400">
                        يولّد الذكاء 50 كلمة مناسبة ويوزعها النظام برمجياً بتوازن وبدون تكرار.
                      </p>
                    </button>
                  </div>

                  {distractorSource === "ai_bank" && (
                    <div className="rounded-xl border border-indigo-500/30 bg-slate-900/80 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px] font-black text-indigo-300">
                          {isGeneratingAiBank
                            ? "جاري توليد 50 كلمة من الذكاء الاصطناعي..."
                            : currentAiBank.length > 0
                              ? `بنك الذكاء جاهز (${currentAiBank.length} كلمة موزعة آلياً)`
                              : "لم يتم توليد بنك الكلمات بعد"}
                        </span>

                        <button
                          type="button"
                          disabled={isGeneratingAiBank}
                          onClick={() => handleGenerateAiBank(templateId, voiceWithArticle)}
                          className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          {isGeneratingAiBank ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Sparkles className="w-3.5 h-3.5" />
                          )}
                          <span>{currentAiBank.length > 0 ? "توليد 50 كلمة جديدة" : "توليد 50 كلمة"}</span>
                        </button>
                      </div>

                      {aiBankError && (
                        <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-bold text-rose-300">
                          {aiBankError}
                        </div>
                      )}

                      {currentAiBank.length > 0 && (
                        <div
                          className="flex flex-wrap gap-1 max-h-24 overflow-y-auto pt-1"
                          dir={templateId === "quiz_ar_to_de" ? "ltr" : "rtl"}
                        >
                          {currentAiBank.map((w, idx) => (
                            <span
                              key={`${w}_${idx}`}
                              className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300"
                            >
                              {w}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Countdown & Sound Settings */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-black text-slate-300 mb-1.5">عداد التفكير</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {[3, 4, 5].map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => {
                              setCountdownSec(sec);
                              setPreviewTime(0);
                              setIsPlaying(false);
                            }}
                            className={`py-1.5 rounded-lg text-xs font-black border transition-all cursor-pointer ${
                              countdownSec === sec
                                ? "border-sky-500 bg-sky-500/20 text-sky-300"
                                : "border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800"
                            }`}
                          >
                            {sec} ثواني
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-black text-slate-300 mb-1.5">التأثيرات والنطق</label>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEnableVoice((v) => !v)}
                          className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                            enableVoice
                              ? "bg-sky-500/20 border-sky-500 text-sky-300"
                              : "bg-slate-900 border-slate-700 text-slate-500"
                          }`}
                        >
                          {enableVoice ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                          <span>نطق الكلمة</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setEnableSfx((v) => !v)}
                          className={`flex-1 px-2.5 py-1.5 rounded-lg border text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                            enableSfx
                              ? "bg-amber-500/20 border-amber-500 text-amber-300"
                              : "bg-slate-900 border-slate-700 text-slate-500"
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>أصوات العد</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {enableVoice && (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-300">نطق الأرتكل (der / die / das):</span>
                        <div className="grid grid-cols-2 gap-1.5 sm:w-64">
                          <button
                            type="button"
                            onClick={() => setVoiceWithArticle(true)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-black border transition-colors cursor-pointer ${
                              voiceWithArticle
                                ? "bg-sky-600 border-sky-500 text-white"
                                : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                            }`}
                          >
                            مع الأرتكل
                          </button>
                          <button
                            type="button"
                            onClick={() => setVoiceWithArticle(false)}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-black border transition-colors cursor-pointer ${
                              !voiceWithArticle
                                ? "bg-sky-600 border-sky-500 text-white"
                                : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                            }`}
                          >
                            بدون أرتكل
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-300">توقيت خروج الصوت:</span>
                        <div className="grid grid-cols-3 gap-1.5 sm:w-80">
                          {(
                            [
                              { id: "question", label: "بداية السؤال" },
                              { id: "answer", label: "ظهور الجواب" },
                              { id: "both", label: "كلاهما" },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setVoiceTiming(opt.id)}
                              className={`px-2 py-1.5 rounded-lg text-xs font-black border transition-colors cursor-pointer ${
                                voiceTiming === opt.id
                                  ? "bg-indigo-600 border-indigo-500 text-white"
                                  : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {activeItems.length > 0 && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              ensurePreviewAudioCtx();
                              preloadAllVoices();
                            }}
                            className={`px-3 py-1.5 rounded-lg border text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                              voiceReadyCount >= activeItems.length
                                ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-300"
                                : "bg-sky-500/20 border-sky-500/50 text-sky-300"
                            }`}
                          >
                            {isPreloadingAudio ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {voiceReadyCount >= activeItems.length
                                ? `الصوتيات جاهزة (${voiceReadyCount}/${activeItems.length})`
                                : `تنزيل الصوتيات (${voiceReadyCount}/${activeItems.length})`}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: TEMPLATES, THEMES, FONTS & WATERMARK */}
            {activeTab === "style" && (
              <div className="space-y-4 max-w-3xl">
                {/* Hidden/Collapsible Templates Section */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowTemplatesDrawer((s) => !s)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-800/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <LayoutTemplate className="w-4 h-4 text-indigo-400 shrink-0" />
                      <span className="text-xs font-black text-slate-200 truncate">
                        القوالب:{" "}
                        <span className="text-indigo-400">
                          {templateId === "quiz_ar_to_de"
                            ? "سؤال عربي + صورة كبيرة ← خيارات ألمانية"
                            : "ألماني ← خيارات عربية (الأساسي)"}
                        </span>
                      </span>
                    </div>
                    <span className="flex items-center gap-1 text-[11px] font-black text-slate-400 shrink-0">
                      <span>{showTemplatesDrawer ? "إخفاء القوالب" : "تغيير القالب"}</span>
                      <ChevronDown
                        className={`w-4 h-4 transition-transform ${showTemplatesDrawer ? "rotate-180" : ""}`}
                      />
                    </span>
                  </button>

                  {showTemplatesDrawer && (
                    <div className="p-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-900/60">
                      <button
                        type="button"
                        onClick={() => handleSelectTemplate("quiz_de_to_ar")}
                        className={`text-right p-3 rounded-xl border transition-all cursor-pointer ${
                          templateId === "quiz_de_to_ar"
                            ? "border-sky-500 bg-sky-500/15 ring-1 ring-sky-500"
                            : "border-slate-800 bg-slate-900 hover:bg-slate-800"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-black text-white">ألماني ← عربي (الأساسي)</span>
                          {templateId === "quiz_de_to_ar" && <Check className="w-4 h-4 text-sky-400 shrink-0" />}
                        </div>
                        <p className="text-[11px] font-bold text-slate-400">
                          يعرض الصورة والكلمة الألمانية، ويختار المشاهد المعنى بالعربية.
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSelectTemplate("quiz_ar_to_de")}
                        className={`text-right p-3 rounded-xl border transition-all cursor-pointer ${
                          templateId === "quiz_ar_to_de"
                            ? "border-indigo-500 bg-indigo-500/15 ring-1 ring-indigo-500"
                            : "border-slate-800 bg-slate-900 hover:bg-slate-800"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-black text-white">عربي + صورة كبيرة ← ألماني</span>
                          {templateId === "quiz_ar_to_de" && <Check className="w-4 h-4 text-indigo-400 shrink-0" />}
                        </div>
                        <p className="text-[11px] font-bold text-slate-400">
                          يعرض صورة مربعة كبيرة والاسم بالعربي، ويختار المشاهد الكلمة بالألمانية.
                        </p>
                      </button>
                    </div>
                  )}
                </div>

                {/* Theme & Font & Handle */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-4">
                  <div>
                    <label className="block text-xs font-black text-slate-300 mb-2">تصميم الفيديو</label>
                    <div className="grid grid-cols-3 gap-2">
                      {(Object.keys(REEL_THEMES) as ReelThemeId[]).map((tId) => (
                        <button
                          key={tId}
                          type="button"
                          onClick={() => setThemeId(tId)}
                          className={`px-3 py-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                            themeId === tId
                              ? "border-sky-500 bg-sky-500/20 text-sky-300"
                              : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                          }`}
                        >
                          {REEL_THEMES[tId].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-300 mb-2">الخط العربي في الفيديو</label>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {(Object.keys(REEL_FONTS) as ReelFontId[]).map((fId) => (
                        <button
                          key={fId}
                          type="button"
                          onClick={() => setFontId(fId)}
                          style={{ fontFamily: REEL_FONTS[fId].stack }}
                          className={`px-2.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                            fontId === fId
                              ? "border-indigo-500 bg-indigo-500/20 text-indigo-300"
                              : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                          }`}
                        >
                          {REEL_FONTS[fId].label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-xs font-black text-slate-300 mb-1.5">اسم صفحتك</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={pageHandle}
                        onChange={(e) => setPageHandle(e.target.value)}
                        placeholder="@deutsch_page"
                        className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                      />
                    </div>

                    <div className="flex flex-col justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowImages((v) => !v)}
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-black flex items-center justify-center gap-2 cursor-pointer ${
                          showImages
                            ? "bg-emerald-500/20 border-emerald-500 text-emerald-300"
                            : "bg-slate-900 border-slate-700 text-slate-400"
                        }`}
                      >
                        <ImageIcon className="w-4 h-4" />
                        <span>{showImages ? "صور البطاقات مفعّلة" : "صور البطاقات مخفية"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setTransparentImageBg((v) => !v)}
                        className={`w-full px-3 py-1.5 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                          transparentImageBg
                            ? "bg-sky-500/20 border-sky-500 text-sky-300"
                            : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {transparentImageBg && <Check className="w-3.5 h-3.5" />}
                        <span>{transparentImageBg ? "PNG شفاف (بدون خلفية بيضاء)" : "إطار أبيض خلف الصور"}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Branding: Light Footer + Logo + WhatsApp Contact + Optional Outro Slide */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-black text-slate-200">الفوتر والشعار والتواصل ونهاية الفيديو</span>
                    <input
                      ref={logoFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleLogoFileUpload}
                      className="hidden"
                    />
                  </div>

                  {/* Light & Clean Footer Option */}
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showFooter;
                      setShowFooter(next);
                      if (next) {
                        setSelectedParts(["footer"]);
                      }
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-black flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      showFooter
                        ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                        : "bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      {showFooter ? (
                        <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                      ) : (
                        <LayoutTemplate className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span>إضافة فوتر خفيف أسفل الفيديو (الشعار + اليوزر + واتساب)</span>
                    </div>
                    <span className="text-[10px] font-bold opacity-80">
                      {showFooter ? "مفعّل" : "تفعيل"}
                    </span>
                  </button>

                  {/* Brand Logo & WhatsApp Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Logo Upload + In-Video Toggle */}
                    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-300">شعار الصفحة / الأكاديمية (PNG)</span>
                        {logoDataUrl && (
                          <button
                            type="button"
                            onClick={() => setLogoDataUrl("")}
                            className="text-[11px] font-black text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>حذف</span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-2.5">
                        {logoDataUrl ? (
                          <img
                            src={logoDataUrl}
                            alt="الشعار"
                            className="w-11 h-11 rounded-lg object-contain bg-slate-950 p-1 border border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-lg border border-dashed border-slate-700 bg-slate-950 flex items-center justify-center text-slate-500 shrink-0">
                            <ImageIcon className="w-5 h-5" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => logoFileInputRef.current?.click()}
                          className="flex-1 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-black text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5 text-sky-400" />
                          <span>{logoDataUrl ? "تغيير الشعار" : "رفع الشعار"}</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const next = !showLogoInVideo;
                          setShowLogoInVideo(next);
                          if (next) {
                            setSelectedParts(["logo"]);
                          }
                        }}
                        className={`w-full px-3 py-1.5 rounded-lg border text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                          showLogoInVideo
                            ? "bg-sky-500/20 border-sky-500 text-sky-300"
                            : "bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800"
                        }`}
                      >
                        {showLogoInVideo && <Check className="w-3.5 h-3.5" />}
                        <span>إظهار الشعار كعنصر داخل الفيديو</span>
                      </button>
                    </div>

                    {/* WhatsApp Number + In-Video Toggle */}
                    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2.5">
                      <label className="block text-xs font-black text-slate-300">رقم الواتساب للتواصل</label>
                      <div className="relative">
                        <Phone className="w-3.5 h-3.5 text-emerald-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          dir="ltr"
                          value={whatsappNumber}
                          onChange={(e) => setWhatsappNumber(e.target.value)}
                          placeholder="+49 170 1234567"
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 pr-8 pl-3 py-2 text-xs font-bold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          const next = !showContactInVideo;
                          setShowContactInVideo(next);
                          if (next) {
                            setSelectedParts(["contact"]);
                          }
                        }}
                        className={`w-full px-3 py-1.5 rounded-lg border text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                          showContactInVideo
                            ? "bg-emerald-500/20 border-emerald-500 text-emerald-300"
                            : "bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800"
                        }`}
                      >
                        {showContactInVideo && <Check className="w-3.5 h-3.5" />}
                        <span>إظهار رقم التواصل داخل الفيديو</span>
                      </button>
                    </div>
                  </div>

                  {/* Optional Ending Outro Slide */}
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setShowOutro((v) => !v)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-black flex items-center gap-2 cursor-pointer ${
                          showOutro
                            ? "bg-amber-500/20 border-amber-500 text-amber-300"
                            : "bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800"
                        }`}
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>{showOutro ? "شريحة النهاية الاختيارية مفعّلة" : "تفعيل شريحة النهاية الاختيارية"}</span>
                      </button>

                      {showOutro && activeItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsPlaying(false);
                            setPreviewTime(quizDuration + 0.35);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-black cursor-pointer"
                        >
                          معاينة النهاية
                        </button>
                      )}
                    </div>

                    {showOutro && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-black text-slate-400 mb-1">
                            عبارة شريحة النهاية
                          </label>
                          <input
                            type="text"
                            value={outroTitle}
                            onChange={(e) => setOutroTitle(e.target.value)}
                            placeholder="تواصل معنا عبر واتساب"
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-black text-slate-400 mb-1">مدة النهاية</label>
                          <div className="grid grid-cols-3 gap-1">
                            {[2, 3, 4].map((sec) => (
                              <button
                                key={sec}
                                type="button"
                                onClick={() => setOutroSec(sec)}
                                className={`py-1.5 rounded-lg text-xs font-black border cursor-pointer ${
                                  outroSec === sec
                                    ? "bg-amber-500/25 border-amber-500 text-amber-300"
                                    : "bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800"
                                }`}
                              >
                                {sec}ث
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: CARDS & EDITABLE OPTIONS */}
            {activeTab === "cards" && (
              <div className="space-y-3 max-w-3xl">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-xs font-black text-slate-200">
                    البطاقات المختارة ({activeItems.length} من {questions.length})
                  </h3>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={handleRedistributeAllOptions}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-xs font-black text-indigo-300 flex items-center gap-1 cursor-pointer"
                    >
                      <Dices className="w-3.5 h-3.5" />
                      <span>إعادة توزيع الخيارات</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuestions((prev) => prev.map((q) => ({ ...q, included: true })));
                        setPreviewTime(0);
                        setIsPlaying(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-xs font-black text-sky-300 cursor-pointer"
                    >
                      تحديد الكل
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setQuestions((prev) => prev.map((q) => ({ ...q, included: false })));
                        setPreviewTime(0);
                        setIsPlaying(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-black text-slate-300 cursor-pointer"
                    >
                      إلغاء تحديد الكل
                    </button>
                  </div>
                </div>

                {questions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center text-xs font-bold text-slate-500">
                    لا توجد بطاقات تحتوي على كلمة ومعنى في هذا الاختيار.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {questions.map((item) => (
                      <div
                        key={item.card.id}
                        className={`rounded-xl border p-3 transition-colors ${
                          item.included
                            ? "border-slate-700 bg-slate-950/60"
                            : "border-slate-800 bg-slate-950/30 opacity-55"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                            <button
                              type="button"
                              onClick={() => handleToggleInclude(item.card.id)}
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                                item.included
                                  ? "bg-sky-500 border-sky-400 text-white"
                                  : "bg-slate-900 border-slate-700"
                              }`}
                            >
                              {item.included && <Check className="w-3.5 h-3.5" />}
                            </button>
                            <div className="min-w-0 flex items-center gap-2">
                              <span
                                className="font-black text-sm text-white truncate"
                                dir={templateId === "quiz_ar_to_de" ? "rtl" : "ltr"}
                              >
                                {templateId === "quiz_ar_to_de"
                                  ? item.card.backText
                                  : getCardSpokenText(item.card, voiceWithArticle)}
                              </span>
                              {templateId === "quiz_ar_to_de" && (
                                <span className="text-[11px] font-bold text-slate-400 truncate" dir="ltr">
                                  ({getCardSpokenText(item.card, voiceWithArticle)})
                                </span>
                              )}
                            </div>
                          </label>

                          <button
                            type="button"
                            onClick={() => handleRerollDistractors(item.card.id)}
                            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            <Dices className="w-3.5 h-3.5" />
                            <span>تبديل</span>
                          </button>
                        </div>

                        {item.included && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {item.options.map((opt, oIdx) => {
                              const isCorrect = oIdx === item.correctIndex;
                              return (
                                <input
                                  key={oIdx}
                                  type="text"
                                  dir={templateId === "quiz_ar_to_de" ? "ltr" : "rtl"}
                                  value={opt}
                                  onChange={(e) => handleOptionEdit(item.card.id, oIdx, e.target.value)}
                                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-bold focus:outline-none ${
                                    isCorrect
                                      ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-200"
                                      : "border-slate-700 bg-slate-900 text-slate-200"
                                  }`}
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Pinned Bottom Premiere-Style Transport & MP4 Export Dock */}
          <div className="px-4 py-3 border-t border-slate-800 bg-slate-950/90 space-y-2.5 shrink-0">
            {/* Timeline Scrubber */}
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-bold text-slate-400 tabular-nums w-10 text-center">
                {formatSec(previewTime)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0.1, totalDuration - 0.01)}
                step={0.05}
                value={Math.min(previewTime, Math.max(0.1, totalDuration - 0.01))}
                disabled={activeItems.length === 0 || isExporting}
                onChange={(e) => {
                  setIsPlaying(false);
                  setPreviewTime(parseFloat(e.target.value));
                }}
                className="flex-1 accent-sky-500 cursor-pointer"
              />
              <span className="text-[11px] font-bold text-slate-400 tabular-nums w-10 text-center">
                {formatSec(totalDuration)}
              </span>
            </div>

            {isExporting && (
              <div className="rounded-lg bg-slate-900 border border-slate-800 p-2 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-200">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                    {exportStatus}
                  </span>
                  <span className="tabular-nums">{exportProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-200"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            )}

            {exportError && (
              <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-1.5 text-xs font-bold text-rose-300 text-center">
                {exportError}
              </div>
            )}

            {!isExporting && exportStatus && !exportError && exportProgress === 100 && (
              <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-3 py-1.5 text-xs font-bold text-emerald-300 text-center">
                {exportStatus}
              </div>
            )}

            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <button
                type="button"
                disabled={activeItems.length === 0 || isExporting}
                onClick={() => {
                  const ctx = ensurePreviewAudioCtx();
                  if (ctx && enableVoice) {
                    activeItems.forEach((it) => {
                      decodeVoiceBuffer(
                        ctx,
                        getCardSpokenText(it.card, voiceWithArticle),
                        it.card.frontLang || "de"
                      );
                    });
                  }
                  if (previewTimeRef.current >= totalDuration) {
                    previewTimeRef.current = 0;
                    setPreviewTime(0);
                  }
                  setIsPlaying((p) => !p);
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{isPlaying ? "إيقاف" : "تشغيل"}</span>
              </button>

              <button
                type="button"
                disabled={activeItems.length === 0 || isExporting}
                onClick={() => {
                  setIsPlaying(false);
                  setPreviewTime((prev) =>
                    prev >= countdownSec ? 0 : Math.min(totalDuration - 0.1, countdownSec + 0.3)
                  );
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-black text-xs cursor-pointer disabled:opacity-45"
              >
                {previewTime >= countdownSec ? "عرض العد" : "عرض الجواب"}
              </button>

              {showOutro && (
                <button
                  type="button"
                  disabled={activeItems.length === 0 || isExporting}
                  onClick={() => {
                    setIsPlaying(false);
                    setPreviewTime(quizDuration + 0.35);
                  }}
                  className="px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-black text-xs cursor-pointer disabled:opacity-45"
                >
                  النهاية
                </button>
              )}

              <button
                type="button"
                disabled={activeItems.length === 0 || isExporting}
                onClick={() => {
                  setIsPlaying(false);
                  setPreviewTime(0);
                }}
                title="إعادة للبداية"
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 cursor-pointer disabled:opacity-45"
              >
                <RefreshCw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handleExportVideo}
                disabled={activeItems.length === 0 || isExporting}
                className="flex-1 py-2 px-4 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 hover:brightness-105 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
              >
                {isExporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>{isExporting ? "جاري إنشاء الفيديو..." : "تنزيل فيديو ريلز (MP4)"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
