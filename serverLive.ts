import express from "express";
import type http from "http";
import type https from "https";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { WebSocketServer, WebSocket } from "ws";
import { verifySessionToken, loadUsers, type UserSession } from "./serverAuth";

export type LiveMemberRole = "owner" | "controller" | "viewer";
export type LiveRoomPrivacy = "private" | "members";
export type LiveControlPolicy = "collaborative" | "admin_only";
export type LiveMediaSourceType = "media_library" | "audiobook" | "youtube" | "external_url";
export type LiveLoopMode = "off" | "sentence" | "ab";

export interface LiveSubtitleCue {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
  characterName?: string;
}

export interface LiveSubtitleTrack {
  id: string;
  label: string;
  language?: string;
  cues: LiveSubtitleCue[];
}

export interface LiveMediaSource {
  type: LiveMediaSourceType;
  id: string;
  title: string;
  url: string;
  mediaKind: "video" | "audio";
  thumbnailUrl?: string;
  subtitleLabel?: string;
  bookId?: string;
  bookTitle?: string;
  pageNumber?: number;
  youtubeId?: string;
  useProxy?: boolean;
  primaryTrackId?: string;
  secondaryTrackId?: string;
  hasSubtitles?: boolean;
}

export interface LiveLastAction {
  actorId: string;
  actorName: string;
  label: string;
  at: number;
}

export interface LivePlaybackState {
  seq: number;
  source: LiveMediaSource | null;
  isPlaying: boolean;
  mediaTime: number;
  serverTimestamp: number;
  playbackRate: number;
  activeCueId: string | null;
  singleSentenceLock: boolean;
  loopMode: LiveLoopMode;
  loopStart: number | null;
  loopEnd: number | null;
  lastAction: LiveLastAction | null;
}

export interface LiveRoomMember {
  userId: string;
  username: string;
  name: string;
  role: LiveMemberRole;
  canOpenRoom: boolean;
  muted: boolean;
  invitedBy: string;
  invitedAt: string;
  joinedAt: string | null;
  connected?: boolean;
}

export interface LiveChatMessage {
  id: string;
  clientMessageId?: string;
  roomId: string;
  kind: "text" | "system";
  senderId: string;
  senderName: string;
  senderRole: LiveMemberRole | "system";
  content: string;
  replyToId?: string | null;
  replyToPreview?: string | null;
  createdAt: string;
}

export interface LiveRoom {
  id: string;
  title: string;
  privacy: LiveRoomPrivacy;
  controlPolicy: LiveControlPolicy;
  ownerId: string;
  ownerName: string;
  createdAt: string;
  updatedAt: string;
  members: LiveRoomMember[];
  playback: LivePlaybackState;
  messages: LiveChatMessage[];
}

export interface LiveInvitation {
  id: string;
  roomId: string;
  roomTitle: string;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUsername: string;
  toName: string;
  roleGranted: "controller" | "viewer";
  status: "pending" | "accepted" | "declined" | "revoked";
  createdAt: string;
  readAt: string | null;
}

export interface LiveRoomSummary {
  id: string;
  title: string;
  privacy: LiveRoomPrivacy;
  controlPolicy: LiveControlPolicy;
  ownerId: string;
  ownerName: string;
  myRole: LiveMemberRole | null;
  canJoin: boolean;
  memberCount: number;
  connectedCount: number;
  connectedMembers: Array<{ userId: string; name: string; role: LiveMemberRole }>;
  source: Pick<LiveMediaSource, "type" | "title" | "mediaKind" | "thumbnailUrl" | "youtubeId"> | null;
  isPlaying: boolean;
  createdAt: string;
  updatedAt: string;
}

interface LiveStoreData {
  rooms: LiveRoom[];
  invitations: LiveInvitation[];
}

interface LiveAuthedSocket {
  ws: WebSocket;
  user: UserSession | null;
  roomId: string | null;
  isAlive: boolean;
}

const STORE_PATH = path.join(process.cwd(), "live_rooms_store.json");
const MEDIA_META_PATH = path.join(process.cwd(), "media_files.json");
const BOOKS_META_PATH = path.join(process.cwd(), "books.json");
const DB_PATH = path.join(process.cwd(), "db.json");
const MAX_MESSAGES_PER_ROOM = 250;
const ALLOWED_REACTIONS = new Set(["🔥", "👏", "❤️", "😂", "🎯", "✨", "👍", "😮"]);

const rooms = new Map<string, LiveRoom>();
const invitations = new Map<string, LiveInvitation>();
const socketsByWs = new Map<WebSocket, LiveAuthedSocket>();
const typingTimers = new Map<string, NodeJS.Timeout>();
const typingUsersByRoom = new Map<string, Map<string, string>>();

let persistTimer: NodeJS.Timeout | null = null;

function safeReadJson<T>(filePath: string, fallback: T): T {
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, "utf-8").trim();
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    }
  } catch (err) {
    console.warn(`[Live] Failed reading ${path.basename(filePath)}:`, err);
  }
  return fallback;
}

function loadStore() {
  const data = safeReadJson<LiveStoreData>(STORE_PATH, { rooms: [], invitations: [] });
  rooms.clear();
  invitations.clear();
  if (Array.isArray(data.rooms)) {
    for (const r of data.rooms) {
      if (r && r.id) {
        r.members = Array.isArray(r.members) ? r.members : [];
        r.messages = Array.isArray(r.messages) ? r.messages.slice(-MAX_MESSAGES_PER_ROOM) : [];
        rooms.set(r.id, r);
      }
    }
  }
  if (Array.isArray(data.invitations)) {
    for (const inv of data.invitations) {
      if (inv && inv.id) {
        invitations.set(inv.id, inv);
      }
    }
  }
}

function persistStoreNow() {
  try {
    const payload: LiveStoreData = {
      rooms: Array.from(rooms.values()),
      invitations: Array.from(invitations.values()).slice(-500),
    };
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), "utf-8");
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    console.warn("[Live] Failed persisting live_rooms_store.json:", err);
  }
}

function schedulePersist() {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistStoreNow();
  }, 400);
}

loadStore();

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return "L" + crypto.randomBytes(3).toString("hex").toUpperCase().slice(0, 5);
}

function extractYouTubeId(input: string): string | null {
  const trimmed = (input || "").trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com")) {
      const v = parsed.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split("/").filter(Boolean);
      const markerIdx = parts.findIndex((p) => p === "embed" || p === "shorts" || p === "live" || p === "v");
      if (markerIdx >= 0 && parts[markerIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[markerIdx + 1])) {
        return parts[markerIdx + 1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function isSafeHttpUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    return true;
  } catch {
    return false;
  }
}

function sanitizeMediaSource(raw: any): LiveMediaSource | null {
  if (!raw || typeof raw !== "object") return null;
  const type = raw.type as LiveMediaSourceType;
  const title = typeof raw.title === "string" ? raw.title.trim().slice(0, 140) : "";

  if (type === "youtube") {
    const rawUrl = typeof raw.url === "string" ? raw.url.trim() : "";
    const ytId = extractYouTubeId(raw.youtubeId || rawUrl);
    if (!ytId) return null;
    return {
      type: "youtube",
      id: `yt-${ytId}`,
      title: title || `فيديو يوتيوب (${ytId})`,
      url: `https://www.youtube.com/watch?v=${ytId}`,
      youtubeId: ytId,
      mediaKind: "video",
      thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
      hasSubtitles: false,
    };
  }

  if (type === "external_url") {
    const rawUrl = typeof raw.url === "string" ? raw.url.trim().slice(0, 1000) : "";
    if (!isSafeHttpUrl(rawUrl)) return null;
    const ytId = extractYouTubeId(rawUrl);
    if (ytId) {
      return {
        type: "youtube",
        id: `yt-${ytId}`,
        title: title || `فيديو يوتيوب (${ytId})`,
        url: `https://www.youtube.com/watch?v=${ytId}`,
        youtubeId: ytId,
        mediaKind: "video",
        thumbnailUrl: `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`,
        hasSubtitles: false,
      };
    }
    const lower = rawUrl.toLowerCase();
    const inferredAudio = /\.(mp3|m4a|wav|ogg|aac|flac|opus)(\?.*)?$/i.test(lower);
    const mediaKind: "video" | "audio" =
      raw.mediaKind === "audio" || (raw.mediaKind !== "video" && inferredAudio) ? "audio" : "video";
    return {
      type: "external_url",
      id: `ext-${crypto.createHash("sha1").update(rawUrl).digest("hex").slice(0, 12)}`,
      title: title || (mediaKind === "audio" ? "رابط صوتي مباشر" : "رابط فيديو مباشر"),
      url: rawUrl,
      mediaKind,
      thumbnailUrl: typeof raw.thumbnailUrl === "string" && isSafeHttpUrl(raw.thumbnailUrl) ? raw.thumbnailUrl : undefined,
      useProxy: Boolean(raw.useProxy),
      hasSubtitles: false,
    };
  }

  if (type === "media_library") {
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    const url = typeof raw.url === "string" ? raw.url.trim() : "";
    if (!id || !url || !(url.startsWith("/api/media/") || isSafeHttpUrl(url))) return null;
    const mediaList = safeReadJson<any[]>(MEDIA_META_PATH, []);
    const found = mediaList.find((m) => m && m.id === id);
    const resolvedTitle = title || found?.title || found?.originalName || "مقطع وسائط";
    const resolvedKind: "video" | "audio" =
      found?.type === "audio" || raw.mediaKind === "audio" ? "audio" : "video";
    return {
      type: "media_library",
      id,
      title: resolvedTitle.slice(0, 140),
      url: found?.url || url,
      mediaKind: resolvedKind,
      thumbnailUrl: found?.thumbnailUrl || raw.thumbnailUrl || undefined,
      primaryTrackId: found?.primaryTrackId || raw.primaryTrackId || undefined,
      secondaryTrackId: found?.secondaryTrackId || raw.secondaryTrackId || undefined,
      hasSubtitles: Boolean(
        found && Array.isArray(found.subtitles) && found.subtitles.some((t: any) => Array.isArray(t?.cues) && t.cues.length > 0)
      ),
    };
  }

  if (type === "audiobook") {
    const id = typeof raw.id === "string" ? raw.id.trim() : "";
    const url = typeof raw.url === "string" ? raw.url.trim() : "";
    const bookId = typeof raw.bookId === "string" ? raw.bookId.trim() : "";
    if (!id || !url || !(url.startsWith("/api/media/") || url.startsWith("/uploads/") || isSafeHttpUrl(url))) return null;
    const books = safeReadJson<any[]>(BOOKS_META_PATH, []);
    const book = books.find((b) => b && b.id === bookId);
    let track: any = null;
    if (book && Array.isArray(book.pages)) {
      for (const p of book.pages) {
        if (Array.isArray(p?.media)) {
          const hit = p.media.find((m: any) => m && m.id === id);
          if (hit) {
            track = hit;
            break;
          }
        }
      }
    }
    if (!track && book && Array.isArray(book.allMedia)) {
      track = book.allMedia.find((m: any) => m && m.id === id);
    }
    return {
      type: "audiobook",
      id,
      title: (title || track?.title || "فصل كتاب صوتي").slice(0, 140),
      url: track?.url || url,
      mediaKind: track?.type === "video" || raw.mediaKind === "video" ? "video" : "audio",
      thumbnailUrl: track?.thumbnailUrl || book?.coverImage || raw.thumbnailUrl || undefined,
      bookId: bookId || undefined,
      bookTitle: (book?.title || raw.bookTitle || "").slice(0, 120) || undefined,
      pageNumber: typeof raw.pageNumber === "number" ? raw.pageNumber : track?.pageNumber,
      primaryTrackId: track?.primaryTrackId || raw.primaryTrackId || undefined,
      secondaryTrackId: track?.secondaryTrackId || raw.secondaryTrackId || undefined,
      hasSubtitles: Boolean(
        track && Array.isArray(track.subtitles) && track.subtitles.some((t: any) => Array.isArray(t?.cues) && t.cues.length > 0)
      ),
    };
  }

  return null;
}

function getEffectiveMediaTime(playback: LivePlaybackState, now = Date.now()): number {
  if (!playback.isPlaying) return Math.max(0, playback.mediaTime);
  const elapsedSec = Math.max(0, (now - playback.serverTimestamp) / 1000);
  let t = playback.mediaTime + elapsedSec * (playback.playbackRate || 1);
  if (
    playback.loopMode === "ab" &&
    typeof playback.loopStart === "number" &&
    typeof playback.loopEnd === "number" &&
    playback.loopEnd > playback.loopStart + 0.2
  ) {
    const span = playback.loopEnd - playback.loopStart;
    if (t >= playback.loopEnd) {
      t = playback.loopStart + ((t - playback.loopStart) % span);
    }
  }
  return Math.max(0, t);
}

function getMember(room: LiveRoom, userId: string): LiveRoomMember | undefined {
  return room.members.find((m) => m.userId === userId);
}

function canUserAccessRoom(room: LiveRoom, userId: string): boolean {
  if (room.ownerId === userId) return true;
  if (getMember(room, userId)) return true;
  return room.privacy === "members";
}

function canUserControlPlayback(room: LiveRoom, userId: string): boolean {
  if (room.ownerId === userId) return true;
  if (room.controlPolicy === "admin_only") return false;
  const member = getMember(room, userId);
  if (!member) {
    return room.privacy === "members";
  }
  return member.role === "controller";
}

function getConnectedUserIdsInRoom(roomId: string): Set<string> {
  const ids = new Set<string>();
  for (const s of socketsByWs.values()) {
    if (s.user && s.roomId === roomId && s.ws.readyState === WebSocket.OPEN) {
      ids.add(s.user.userId);
    }
  }
  return ids;
}

function serializeRoomForViewer(room: LiveRoom, viewerUserId: string) {
  const connectedSet = getConnectedUserIdsInRoom(room.id);
  const member = getMember(room, viewerUserId);
  const myRole: LiveMemberRole =
    room.ownerId === viewerUserId
      ? "owner"
      : member?.role || (room.controlPolicy === "collaborative" ? "controller" : "viewer");
  const typingMap = typingUsersByRoom.get(room.id);
  const typingNames = typingMap ? Array.from(typingMap.values()) : [];

  return {
    id: room.id,
    title: room.title,
    privacy: room.privacy,
    controlPolicy: room.controlPolicy,
    ownerId: room.ownerId,
    ownerName: room.ownerName,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
    myRole,
    canControl: canUserControlPlayback(room, viewerUserId),
    members: room.members.map((m) => ({
      ...m,
      connected: connectedSet.has(m.userId),
    })),
    playback: { ...room.playback },
    messages: room.messages.slice(-MAX_MESSAGES_PER_ROOM),
    typingNames,
    serverNow: Date.now(),
  };
}

function buildRoomSummary(room: LiveRoom, viewerUserId: string): LiveRoomSummary {
  const connectedSet = getConnectedUserIdsInRoom(room.id);
  const member = getMember(room, viewerUserId);
  const myRole: LiveMemberRole | null =
    room.ownerId === viewerUserId ? "owner" : member ? member.role : null;
  const connectedMembers = room.members
    .filter((m) => connectedSet.has(m.userId))
    .map((m) => ({ userId: m.userId, name: m.name, role: m.role }));

  return {
    id: room.id,
    title: room.title,
    privacy: room.privacy,
    controlPolicy: room.controlPolicy,
    ownerId: room.ownerId,
    ownerName: room.ownerName,
    myRole,
    canJoin: canUserAccessRoom(room, viewerUserId),
    memberCount: room.members.length,
    connectedCount: connectedSet.size,
    connectedMembers,
    source: room.playback.source
      ? {
          type: room.playback.source.type,
          title: room.playback.source.title,
          mediaKind: room.playback.source.mediaKind,
          thumbnailUrl: room.playback.source.thumbnailUrl,
          youtubeId: room.playback.source.youtubeId,
        }
      : null,
    isPlaying: room.playback.isPlaying,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  };
}

function listVisibleRooms(viewerUserId: string): LiveRoomSummary[] {
  const result: LiveRoomSummary[] = [];
  for (const room of rooms.values()) {
    if (canUserAccessRoom(room, viewerUserId)) {
      result.push(buildRoomSummary(room, viewerUserId));
    }
  }
  return result.sort((a, b) => {
    if (b.connectedCount !== a.connectedCount) return b.connectedCount - a.connectedCount;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

function listInvitationsForUser(userId: string): LiveInvitation[] {
  return Array.from(invitations.values())
    .filter((inv) => inv.toUserId === userId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 50);
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {}
  }
}

function sendToUser(userId: string, payload: unknown) {
  for (const client of socketsByWs.values()) {
    if (client.user?.userId === userId && client.ws.readyState === WebSocket.OPEN) {
      sendJson(client.ws, payload);
    }
  }
}

function broadcastRoomState(room: LiveRoom) {
  room.updatedAt = new Date().toISOString();
  for (const client of socketsByWs.values()) {
    if (client.user && client.roomId === room.id && client.ws.readyState === WebSocket.OPEN) {
      sendJson(client.ws, {
        type: "room:state",
        room: serializeRoomForViewer(room, client.user.userId),
      });
    }
  }
}

function broadcastRoomPlayback(room: LiveRoom) {
  room.updatedAt = new Date().toISOString();
  const serverNow = Date.now();
  for (const client of socketsByWs.values()) {
    if (client.user && client.roomId === room.id && client.ws.readyState === WebSocket.OPEN) {
      sendJson(client.ws, {
        type: "playback:state",
        roomId: room.id,
        playback: room.playback,
        serverNow,
      });
    }
  }
}

function broadcastRoomEvent(room: LiveRoom, payload: unknown) {
  for (const client of socketsByWs.values()) {
    if (client.user && client.roomId === room.id && client.ws.readyState === WebSocket.OPEN) {
      sendJson(client.ws, payload);
    }
  }
}

function broadcastLobbyToInterestedUsers() {
  for (const client of socketsByWs.values()) {
    if (client.user && client.ws.readyState === WebSocket.OPEN) {
      sendJson(client.ws, {
        type: "lobby:rooms",
        rooms: listVisibleRooms(client.user.userId),
      });
    }
  }
}

function appendSystemMessage(room: LiveRoom, content: string): LiveChatMessage {
  const msg: LiveChatMessage = {
    id: `sys-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
    roomId: room.id,
    kind: "system",
    senderId: "system",
    senderName: "النظام",
    senderRole: "system",
    content: content.slice(0, 260),
    createdAt: new Date().toISOString(),
  };
  room.messages.push(msg);
  if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
    room.messages = room.messages.slice(-MAX_MESSAGES_PER_ROOM);
  }
  broadcastRoomEvent(room, { type: "chat:message", roomId: room.id, message: msg });
  schedulePersist();
  return msg;
}

function formatShortTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function createLiveRoomRecord(
  creator: UserSession,
  opts: {
    title?: string;
    privacy?: LiveRoomPrivacy;
    controlPolicy?: LiveControlPolicy;
    initialSource?: any;
  }
): LiveRoom {
  const nowIso = new Date().toISOString();
  const id = generateRoomCode();
  const title = (typeof opts.title === "string" ? opts.title.trim().slice(0, 70) : "") || `غرفة ${creator.name}`;
  const privacy: LiveRoomPrivacy = opts.privacy === "members" ? "members" : "private";
  const controlPolicy: LiveControlPolicy = opts.controlPolicy === "admin_only" ? "admin_only" : "collaborative";
  const source = opts.initialSource ? sanitizeMediaSource(opts.initialSource) : null;

  const room: LiveRoom = {
    id,
    title,
    privacy,
    controlPolicy,
    ownerId: creator.userId,
    ownerName: creator.name,
    createdAt: nowIso,
    updatedAt: nowIso,
    members: [
      {
        userId: creator.userId,
        username: creator.username,
        name: creator.name,
        role: "owner",
        canOpenRoom: true,
        muted: false,
        invitedBy: creator.userId,
        invitedAt: nowIso,
        joinedAt: nowIso,
      },
    ],
    playback: {
      seq: 1,
      source,
      isPlaying: false,
      mediaTime: 0,
      serverTimestamp: Date.now(),
      playbackRate: 1,
      activeCueId: null,
      singleSentenceLock: false,
      loopMode: "off",
      loopStart: null,
      loopEnd: null,
      lastAction: source
        ? { actorId: creator.userId, actorName: creator.name, label: `أضاف: ${source.title}`, at: Date.now() }
        : null,
    },
    messages: [],
  };

  rooms.set(id, room);
  schedulePersist();
  return room;
}

function createOrUpdateInvitation(
  room: LiveRoom,
  actor: UserSession,
  targetUserId: string,
  roleGranted: "controller" | "viewer"
): { invitation?: LiveInvitation; error?: string } {
  const users = loadUsers(DB_PATH);
  const target = users.find((u) => u.id === targetUserId && u.status !== "suspended");
  if (!target) {
    return { error: "المستخدم غير موجود أو معطّل." };
  }
  if (target.id === room.ownerId) {
    return { error: "المستخدم هو مدير الغرفة بالفعل." };
  }

  const nowIso = new Date().toISOString();
  const existingMember = getMember(room, target.id);
  if (existingMember) {
    existingMember.role = roleGranted;
    existingMember.canOpenRoom = true;
  } else {
    room.members.push({
      userId: target.id,
      username: target.username,
      name: target.name || target.username,
      role: roleGranted,
      canOpenRoom: true,
      muted: false,
      invitedBy: actor.userId,
      invitedAt: nowIso,
      joinedAt: null,
    });
  }

  // Upsert pending invitation for notification visibility
  let inv = Array.from(invitations.values()).find(
    (item) => item.roomId === room.id && item.toUserId === target.id && item.status === "pending"
  );
  if (inv) {
    inv.roleGranted = roleGranted;
    inv.fromUserId = actor.userId;
    inv.fromUserName = actor.name;
    inv.roomTitle = room.title;
    inv.createdAt = nowIso;
    inv.readAt = null;
  } else {
    inv = {
      id: `inv-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
      roomId: room.id,
      roomTitle: room.title,
      fromUserId: actor.userId,
      fromUserName: actor.name,
      toUserId: target.id,
      toUsername: target.username,
      toName: target.name || target.username,
      roleGranted,
      status: "pending",
      createdAt: nowIso,
      readAt: null,
    };
    invitations.set(inv.id, inv);
  }

  room.updatedAt = nowIso;
  schedulePersist();

  // Real-time push to the invited user even outside Live section
  sendToUser(target.id, {
    type: "invite:received",
    invitation: inv,
    invitations: listInvitationsForUser(target.id),
  });
  sendToUser(target.id, {
    type: "lobby:rooms",
    rooms: listVisibleRooms(target.id),
  });

  appendSystemMessage(
    room,
    `دعا ${actor.name} المستخدم ${target.name || target.username} (${roleGranted === "controller" ? "تحكم وفتح الغرفة" : "مشاهدة وتفاعل"}).`
  );
  broadcastRoomState(room);
  return { invitation: inv };
}

function getAuthSessionFromReq(req: any): UserSession | null {
  if (req.user && (req.user.userId || req.user.id)) {
    return {
      token: req.user.token || "",
      userId: req.user.userId || req.user.id,
      username: req.user.username || "",
      name: req.user.name || req.user.username || "مستخدم",
      role: req.user.role === "admin" ? "admin" : "user",
      createdAt: Date.now(),
      expiresAt: Date.now() + 60_000,
    };
  }
  const authHeader = req.headers?.authorization || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  return token ? verifySessionToken(token) : null;
}

export function registerLiveRoutes(app: express.Express) {
  // List rooms visible to the current user
  app.get("/api/live/rooms", (req: any, res: any) => {
    const session = getAuthSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ success: false, error: "يجب تسجيل الدخول أولاً" });
    }
    return res.json({
      success: true,
      rooms: listVisibleRooms(session.userId),
      invitations: listInvitationsForUser(session.userId),
    });
  });

  // Create a room
  app.post("/api/live/rooms", express.json(), (req: any, res: any) => {
    const session = getAuthSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ success: false, error: "يجب تسجيل الدخول أولاً" });
    }
    const { title, privacy, controlPolicy, initialSource } = req.body || {};
    const room = createLiveRoomRecord(session, { title, privacy, controlPolicy, initialSource });
    broadcastLobbyToInterestedUsers();
    return res.json({
      success: true,
      room: serializeRoomForViewer(room, session.userId),
    });
  });

  // Get single room state if authorized
  app.get("/api/live/rooms/:id", (req: any, res: any) => {
    const session = getAuthSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ success: false, error: "يجب تسجيل الدخول أولاً" });
    }
    const roomId = String(req.params.id || "").trim().toUpperCase();
    const room = rooms.get(roomId);
    if (!room) {
      return res.status(404).json({ success: false, error: "الغرفة غير موجودة" });
    }
    if (!canUserAccessRoom(room, session.userId)) {
      return res.status(403).json({ success: false, error: "ليست لديك صلاحية الدخول لهذه الغرفة الخاصة" });
    }
    return res.json({
      success: true,
      room: serializeRoomForViewer(room, session.userId),
    });
  });

  // Delete / close room (owner only)
  app.delete("/api/live/rooms/:id", (req: any, res: any) => {
    const session = getAuthSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ success: false, error: "يجب تسجيل الدخول أولاً" });
    }
    const roomId = String(req.params.id || "").trim().toUpperCase();
    const room = rooms.get(roomId);
    if (!room) {
      return res.status(404).json({ success: false, error: "الغرفة غير موجودة" });
    }
    if (room.ownerId !== session.userId) {
      return res.status(403).json({ success: false, error: "مدير الغرفة فقط يمكنه إغلاقها" });
    }
    closeRoomInternal(room, session);
    return res.json({ success: true });
  });

  // List invitations for the current user
  app.get("/api/live/invitations", (req: any, res: any) => {
    const session = getAuthSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ success: false, error: "يجب تسجيل الدخول أولاً" });
    }
    return res.json({
      success: true,
      invitations: listInvitationsForUser(session.userId),
    });
  });

  // Accept / decline invitation
  app.post("/api/live/invitations/:id/respond", express.json(), (req: any, res: any) => {
    const session = getAuthSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ success: false, error: "يجب تسجيل الدخول أولاً" });
    }
    const inv = invitations.get(String(req.params.id || ""));
    if (!inv || inv.toUserId !== session.userId) {
      return res.status(404).json({ success: false, error: "الدعوة غير موجودة" });
    }
    const action = req.body?.action;
    if (action !== "accept" && action !== "decline") {
      return res.status(400).json({ success: false, error: "إجراء غير صالح" });
    }
    const nowIso = new Date().toISOString();
    inv.readAt = nowIso;
    inv.status = action === "accept" ? "accepted" : "declined";

    const room = rooms.get(inv.roomId);
    if (room) {
      if (action === "accept") {
        let member = getMember(room, session.userId);
        if (!member) {
          member = {
            userId: session.userId,
            username: session.username,
            name: session.name,
            role: inv.roleGranted,
            canOpenRoom: true,
            muted: false,
            invitedBy: inv.fromUserId,
            invitedAt: inv.createdAt,
            joinedAt: nowIso,
          };
          room.members.push(member);
        } else {
          member.canOpenRoom = true;
          if (!member.joinedAt) member.joinedAt = nowIso;
        }
        appendSystemMessage(room, `قبل ${session.name} الدعوة وانضم لصلاحيات الغرفة.`);
        broadcastRoomState(room);
      } else {
        room.members = room.members.filter((m) => m.userId !== session.userId || m.role === "owner");
        broadcastRoomState(room);
      }
    }
    schedulePersist();
    sendToUser(session.userId, {
      type: "invite:updated",
      invitation: inv,
      invitations: listInvitationsForUser(session.userId),
    });
    broadcastLobbyToInterestedUsers();
    return res.json({
      success: true,
      invitation: inv,
      roomExists: Boolean(room),
      invitations: listInvitationsForUser(session.userId),
    });
  });

  // Compact catalog of Media Player items & Audiobooks for the Live Source Picker
  app.get("/api/live/media-catalog", (req: any, res: any) => {
    const session = getAuthSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ success: false, error: "يجب تسجيل الدخول أولاً" });
    }
    try {
      const mediaList = safeReadJson<any[]>(MEDIA_META_PATH, [])
        .filter((m) => m && m.id && m.url)
        .map((m) => {
          const subs = Array.isArray(m.subtitles) ? m.subtitles : [];
          const hasSubtitles = subs.some((t: any) => Array.isArray(t?.cues) && t.cues.length > 0);
          return {
            id: m.id,
            title: m.title || m.originalName || "مقطع بدون عنوان",
            type: m.type === "audio" ? "audio" : "video",
            url: m.url,
            thumbnailUrl: m.thumbnailUrl || undefined,
            duration: typeof m.duration === "number" ? m.duration : undefined,
            uploadedAt: m.uploadedAt || "",
            hasSubtitles,
            subtitleCount: subs.length,
            primaryTrackId: m.primaryTrackId || undefined,
            secondaryTrackId: m.secondaryTrackId || undefined,
          };
        })
        .sort((a, b) => new Date(b.uploadedAt || 0).getTime() - new Date(a.uploadedAt || 0).getTime());

      const rawBooks = safeReadJson<any[]>(BOOKS_META_PATH, []);
      const audiobooks = rawBooks.map((b) => {
        const tracks: any[] = [];
        const seen = new Set<string>();
        const pushTrack = (t: any, pageNumber?: number) => {
          if (!t || !t.id || seen.has(t.id) || !t.url) return;
          seen.add(t.id);
          const subs = Array.isArray(t.subtitles) ? t.subtitles : [];
          tracks.push({
            id: t.id,
            title: t.title || t.fileName || "مسار صوتي",
            type: t.type === "video" ? "video" : "audio",
            url: t.url,
            thumbnailUrl: t.thumbnailUrl || b.coverImage || undefined,
            pageNumber: pageNumber ?? t.pageNumber,
            hasSubtitles: subs.some((st: any) => Array.isArray(st?.cues) && st.cues.length > 0),
            subtitleCount: subs.length,
            primaryTrackId: t.primaryTrackId || undefined,
            secondaryTrackId: t.secondaryTrackId || undefined,
          });
        };
        if (Array.isArray(b.pages)) {
          for (const p of b.pages) {
            if (Array.isArray(p?.media)) {
              for (const m of p.media) pushTrack(m, p.pageNumber);
            }
          }
        }
        if (Array.isArray(b.allMedia)) {
          for (const m of b.allMedia) pushTrack(m, m.pageNumber);
        }
        return {
          id: b.id,
          title: b.title || "كتاب صوتي",
          author: b.author || "",
          coverImage: b.coverImage || undefined,
          tracks,
        };
      });

      return res.json({ success: true, media: mediaList, audiobooks });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "تعذر تحميل قائمة المصادر" });
    }
  });

  // Load full subtitle tracks for a selected media library item or audiobook track
  app.get("/api/live/media-subtitles", (req: any, res: any) => {
    const session = getAuthSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ success: false, error: "يجب تسجيل الدخول أولاً" });
    }
    const sourceType = String(req.query.type || "");
    const itemId = String(req.query.id || "");
    const bookId = String(req.query.bookId || "");

    const formatTracks = (subs: any[]): LiveSubtitleTrack[] => {
      if (!Array.isArray(subs)) return [];
      return subs
        .filter((t) => t && Array.isArray(t.cues) && t.cues.length > 0)
        .map((t) => ({
          id: String(t.id),
          label: String(t.label || t.language || "ترجمة"),
          language: t.language ? String(t.language) : undefined,
          cues: t.cues.map((c: any, idx: number) => ({
            id: String(c.id || `cue-${idx}`),
            startTime: Number(c.startTime) || 0,
            endTime: Number(c.endTime) || (Number(c.startTime) || 0) + 2,
            text: String(c.text || ""),
            characterName: c.characterName ? String(c.characterName) : undefined,
          })),
        }));
    };

    if (sourceType === "media_library") {
      const mediaList = safeReadJson<any[]>(MEDIA_META_PATH, []);
      const found = mediaList.find((m) => m && m.id === itemId);
      return res.json({
        success: true,
        tracks: found ? formatTracks(found.subtitles) : [],
        primaryTrackId: found?.primaryTrackId || undefined,
        secondaryTrackId: found?.secondaryTrackId || undefined,
      });
    }

    if (sourceType === "audiobook") {
      const books = safeReadJson<any[]>(BOOKS_META_PATH, []);
      const book = books.find((b) => b && b.id === bookId);
      let track: any = null;
      if (book && Array.isArray(book.pages)) {
        for (const p of book.pages) {
          if (Array.isArray(p?.media)) {
            const hit = p.media.find((m: any) => m && m.id === itemId);
            if (hit) {
              track = hit;
              break;
            }
          }
        }
      }
      if (!track && book && Array.isArray(book.allMedia)) {
        track = book.allMedia.find((m: any) => m && m.id === itemId);
      }
      return res.json({
        success: true,
        tracks: track ? formatTracks(track.subtitles) : [],
        primaryTrackId: track?.primaryTrackId || undefined,
        secondaryTrackId: track?.secondaryTrackId || undefined,
      });
    }

    return res.json({ success: true, tracks: [] });
  });
}

function clearRoomTypingState(roomId: string) {
  const prefix = `${roomId}:`;
  for (const [key, timer] of typingTimers.entries()) {
    if (key.startsWith(prefix)) {
      clearTimeout(timer);
      typingTimers.delete(key);
    }
  }
  typingUsersByRoom.delete(roomId);
}

function handleRoomUserDeparted(room: LiveRoom, userId?: string) {
  const tMap = typingUsersByRoom.get(room.id);
  let typingChanged = false;
  if (userId) {
    const timerKey = `${room.id}:${userId}`;
    const existing = typingTimers.get(timerKey);
    if (existing) {
      clearTimeout(existing);
      typingTimers.delete(timerKey);
    }
    if (tMap?.has(userId)) {
      tMap.delete(userId);
      typingChanged = true;
    }
  }

  // True Sleep Mode: when nobody is inside, freeze playback at exact second and release all room timers/memory
  if (getConnectedUserIdsInRoom(room.id).size === 0) {
    clearRoomTypingState(room.id);
    if (room.playback.isPlaying) {
      const now = Date.now();
      room.playback.mediaTime = getEffectiveMediaTime(room.playback, now);
      room.playback.isPlaying = false;
      room.playback.serverTimestamp = now;
      room.playback.seq += 1;
      room.updatedAt = new Date(now).toISOString();
      schedulePersist();
    }
    return;
  }

  if (typingChanged && tMap) {
    broadcastRoomEvent(room, { type: "chat:typing_list", roomId: room.id, typingNames: Array.from(tMap.values()) });
  }
  broadcastRoomState(room);
}

function closeRoomInternal(room: LiveRoom, actor: UserSession) {
  const roomId = room.id;
  broadcastRoomEvent(room, {
    type: "room:closed",
    roomId,
    message: `قام ${actor.name} بإغلاق الغرفة.`,
  });
  for (const client of socketsByWs.values()) {
    if (client.roomId === roomId) {
      client.roomId = null;
    }
  }
  rooms.delete(roomId);
  for (const inv of invitations.values()) {
    if (inv.roomId === roomId && inv.status === "pending") {
      inv.status = "revoked";
      sendToUser(inv.toUserId, {
        type: "invite:updated",
        invitation: inv,
        invitations: listInvitationsForUser(inv.toUserId),
      });
    }
  }
  clearRoomTypingState(roomId);
  schedulePersist();
  broadcastLobbyToInterestedUsers();
}

export function attachLiveWebSocket(
  httpServer: http.Server,
  httpsServer?: https.Server | null
) {
  const wss = new WebSocketServer({ noServer: true });

  const handleUpgrade = (req: http.IncomingMessage, socket: any, head: Buffer) => {
    try {
      const host = req.headers.host || "localhost";
      const parsed = new URL(req.url || "/", `http://${host}`);
      if (parsed.pathname !== "/ws/live") return;
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
    } catch {}
  };

  httpServer.on("upgrade", handleUpgrade);
  if (httpsServer) {
    httpsServer.on("upgrade", handleUpgrade);
  }

  const heartbeatInterval = setInterval(() => {
    for (const [ws, client] of socketsByWs.entries()) {
      if (!client.isAlive) {
        ws.terminate();
        continue;
      }
      client.isAlive = false;
      try {
        ws.ping();
      } catch {}
    }
  }, 25000);
  heartbeatInterval.unref?.();

  wss.on("connection", (ws: WebSocket) => {
    const clientState: LiveAuthedSocket = {
      ws,
      user: null,
      roomId: null,
      isAlive: true,
    };
    socketsByWs.set(ws, clientState);

    ws.on("pong", () => {
      clientState.isAlive = true;
    });

    ws.on("message", (raw) => {
      let msg: any;
      try {
        msg = JSON.parse(raw.toString("utf-8"));
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;

      // Clock sync ping (NTP-style T1/T2/T3)
      if (msg.type === "clock:ping") {
        const t2 = Date.now();
        sendJson(ws, {
          type: "clock:pong",
          t1: typeof msg.t1 === "number" ? msg.t1 : t2,
          t2,
          t3: Date.now(),
        });
        return;
      }

      if (msg.type === "auth") {
        const session = verifySessionToken(msg.token);
        if (!session) {
          sendJson(ws, { type: "error", code: "UNAUTHORIZED", message: "انتهت صلاحية الجلسة." });
          ws.close(4001, "Unauthorized");
          return;
        }
        clientState.user = session;
        sendJson(ws, {
          type: "auth:ok",
          user: { id: session.userId, name: session.name, username: session.username },
          rooms: listVisibleRooms(session.userId),
          invitations: listInvitationsForUser(session.userId),
          serverNow: Date.now(),
        });
        return;
      }

      if (!clientState.user) {
        sendJson(ws, { type: "error", code: "UNAUTHENTICATED", message: "يرجى المصادقة أولاً." });
        return;
      }

      const user = clientState.user;

      if (msg.type === "lobby:list") {
        sendJson(ws, {
          type: "lobby:rooms",
          rooms: listVisibleRooms(user.userId),
          invitations: listInvitationsForUser(user.userId),
        });
        return;
      }

      if (msg.type === "room:create") {
        const room = createLiveRoomRecord(user, {
          title: msg.title,
          privacy: msg.privacy,
          controlPolicy: msg.controlPolicy,
          initialSource: msg.initialSource,
        });
        if (clientState.roomId && rooms.has(clientState.roomId)) {
          const prev = rooms.get(clientState.roomId)!;
          clientState.roomId = null;
          handleRoomUserDeparted(prev, user.userId);
        }
        clientState.roomId = room.id;
        sendJson(ws, {
          type: "room:joined",
          room: serializeRoomForViewer(room, user.userId),
        });
        broadcastLobbyToInterestedUsers();
        return;
      }

      if (msg.type === "room:join") {
        const roomId = typeof msg.roomId === "string" ? msg.roomId.trim().toUpperCase() : "";
        const room = rooms.get(roomId);
        if (!room) {
          sendJson(ws, { type: "error", code: "NOT_FOUND", message: "الغرفة غير موجودة أو أُغلقت." });
          return;
        }
        if (!canUserAccessRoom(room, user.userId)) {
          sendJson(ws, { type: "error", code: "FORBIDDEN", message: "ليست لديك صلاحية الدخول لهذه الغرفة الخاصة." });
          return;
        }

        // Leave previous room cleanly
        if (clientState.roomId && clientState.roomId !== room.id && rooms.has(clientState.roomId)) {
          const prev = rooms.get(clientState.roomId)!;
          clientState.roomId = null;
          handleRoomUserDeparted(prev, user.userId);
        }

        const nowIso = new Date().toISOString();
        let member = getMember(room, user.userId);
        if (!member) {
          member = {
            userId: user.userId,
            username: user.username,
            name: user.name,
            role: room.controlPolicy === "collaborative" ? "controller" : "viewer",
            canOpenRoom: true,
            muted: false,
            invitedBy: room.ownerId,
            invitedAt: nowIso,
            joinedAt: nowIso,
          };
          room.members.push(member);
          appendSystemMessage(room, `انضم ${user.name} إلى الغرفة.`);
        } else if (!member.joinedAt) {
          member.joinedAt = nowIso;
          appendSystemMessage(room, `دخل ${user.name} إلى الغرفة.`);
        }

        clientState.roomId = room.id;
        schedulePersist();
        sendJson(ws, {
          type: "room:joined",
          room: serializeRoomForViewer(room, user.userId),
        });
        broadcastRoomState(room);
        broadcastLobbyToInterestedUsers();
        return;
      }

      if (msg.type === "room:leave") {
        if (clientState.roomId && rooms.has(clientState.roomId)) {
          const prev = rooms.get(clientState.roomId)!;
          clientState.roomId = null;
          handleRoomUserDeparted(prev, user.userId);
        } else {
          clientState.roomId = null;
        }
        broadcastLobbyToInterestedUsers();
        return;
      }

      // Room-scoped events require active room membership
      const targetRoomId = clientState.roomId || (typeof msg.roomId === "string" ? msg.roomId.trim().toUpperCase() : "");
      const room = targetRoomId ? rooms.get(targetRoomId) : undefined;
      if (!room) {
        sendJson(ws, { type: "error", code: "NO_ROOM", message: "لست داخل غرفة نشطة." });
        return;
      }

      if (msg.type === "playback:resync_request") {
        sendJson(ws, {
          type: "playback:state",
          roomId: room.id,
          playback: room.playback,
          serverNow: Date.now(),
        });
        return;
      }

      // Playback control commands — strictly checked against server-side RBAC
      if (
        msg.type === "playback:play" ||
        msg.type === "playback:pause" ||
        msg.type === "playback:seek" ||
        msg.type === "playback:rate" ||
        msg.type === "playback:cue_jump" ||
        msg.type === "playback:cue_repeat" ||
        msg.type === "playback:loop_set" ||
        msg.type === "playback:media_set"
      ) {
        if (!canUserControlPlayback(room, user.userId)) {
          sendJson(ws, { type: "error", code: "NO_CONTROL_PERMISSION", message: "التحكم في التشغيل متاح لمدير الغرفة والضيوف المصرح لهم فقط." });
          return;
        }

        const now = Date.now();
        const pb = room.playback;

        if (msg.type === "playback:play") {
          const requestedTime = typeof msg.mediaTime === "number" && Number.isFinite(msg.mediaTime)
            ? Math.max(0, msg.mediaTime)
            : getEffectiveMediaTime(pb, now);
          pb.seq += 1;
          pb.isPlaying = true;
          pb.mediaTime = requestedTime;
          pb.serverTimestamp = now;
          pb.singleSentenceLock = false;
          pb.lastAction = { actorId: user.userId, actorName: user.name, label: `شغّل المقطع (${formatShortTime(requestedTime)})`, at: now };
        } else if (msg.type === "playback:pause") {
          const requestedTime = typeof msg.mediaTime === "number" && Number.isFinite(msg.mediaTime)
            ? Math.max(0, msg.mediaTime)
            : getEffectiveMediaTime(pb, now);
          pb.seq += 1;
          pb.isPlaying = false;
          pb.mediaTime = requestedTime;
          pb.serverTimestamp = now;
          pb.lastAction = { actorId: user.userId, actorName: user.name, label: `أوقف عند ${formatShortTime(requestedTime)}`, at: now };
        } else if (msg.type === "playback:seek") {
          const requestedTime = typeof msg.mediaTime === "number" && Number.isFinite(msg.mediaTime)
            ? Math.max(0, msg.mediaTime)
            : getEffectiveMediaTime(pb, now);
          pb.seq += 1;
          pb.mediaTime = requestedTime;
          pb.serverTimestamp = now;
          pb.singleSentenceLock = false;
          if (typeof msg.isPlaying === "boolean") pb.isPlaying = msg.isPlaying;
          pb.lastAction = { actorId: user.userId, actorName: user.name, label: `انتقل إلى ${formatShortTime(requestedTime)}`, at: now };
        } else if (msg.type === "playback:rate") {
          const rate = Number(msg.playbackRate);
          const allowed = Math.max(0.5, Math.min(2, Number.isFinite(rate) ? rate : 1));
          pb.mediaTime = getEffectiveMediaTime(pb, now);
          pb.serverTimestamp = now;
          pb.playbackRate = allowed;
          pb.seq += 1;
          pb.lastAction = { actorId: user.userId, actorName: user.name, label: `غيّر السرعة إلى ${allowed}x`, at: now };
        } else if (msg.type === "playback:cue_jump") {
          const requestedTime = typeof msg.mediaTime === "number" && Number.isFinite(msg.mediaTime) ? Math.max(0, msg.mediaTime) : 0;
          pb.seq += 1;
          pb.mediaTime = requestedTime;
          pb.serverTimestamp = now;
          pb.activeCueId = typeof msg.cueId === "string" ? msg.cueId : null;
          pb.singleSentenceLock = Boolean(msg.singleSentenceLock);
          if (typeof msg.loopStart === "number") pb.loopStart = msg.loopStart;
          if (typeof msg.loopEnd === "number") pb.loopEnd = msg.loopEnd;
          if (typeof msg.isPlaying === "boolean") pb.isPlaying = msg.isPlaying;
          const dirLabel =
            msg.direction === "next"
              ? "انتقل للجملة التالية"
              : msg.direction === "prev"
              ? "عاد للجملة السابقة"
              : "انتقل إلى جملة محددة";
          pb.lastAction = { actorId: user.userId, actorName: user.name, label: dirLabel, at: now };
        } else if (msg.type === "playback:cue_repeat") {
          const start = typeof msg.startTime === "number" && Number.isFinite(msg.startTime) ? Math.max(0, msg.startTime) : 0;
          const end = typeof msg.endTime === "number" && Number.isFinite(msg.endTime) ? Math.max(start + 0.3, msg.endTime) : null;
          pb.seq += 1;
          pb.mediaTime = start;
          pb.serverTimestamp = now;
          pb.isPlaying = true;
          pb.activeCueId = typeof msg.cueId === "string" ? msg.cueId : pb.activeCueId;
          pb.singleSentenceLock = true;
          pb.loopStart = start;
          pb.loopEnd = end;
          pb.lastAction = { actorId: user.userId, actorName: user.name, label: "أعاد تشغيل الجملة الحالية", at: now };
        } else if (msg.type === "playback:loop_set") {
          const mode: LiveLoopMode = msg.loopMode === "sentence" || msg.loopMode === "ab" ? msg.loopMode : "off";
          pb.seq += 1;
          pb.loopMode = mode;
          pb.loopStart = typeof msg.loopStart === "number" && Number.isFinite(msg.loopStart) ? Math.max(0, msg.loopStart) : null;
          pb.loopEnd = typeof msg.loopEnd === "number" && Number.isFinite(msg.loopEnd) ? Math.max(0, msg.loopEnd) : null;
          if (mode === "off") pb.singleSentenceLock = false;
          pb.lastAction = {
            actorId: user.userId,
            actorName: user.name,
            label: mode === "off" ? "أوقف التكرار" : mode === "sentence" ? "فعّل تكرار الجملة" : "فعّل التكرار A-B",
            at: now,
          };
        } else if (msg.type === "playback:media_set") {
          const nextSource = sanitizeMediaSource(msg.source);
          if (!nextSource) {
            sendJson(ws, { type: "error", code: "INVALID_SOURCE", message: "الرابط أو المصدر المحدد غير صالح." });
            return;
          }
          pb.seq += 1;
          pb.source = nextSource;
          pb.isPlaying = Boolean(msg.autoPlay);
          pb.mediaTime = 0;
          pb.serverTimestamp = now;
          pb.playbackRate = 1;
          pb.activeCueId = null;
          pb.singleSentenceLock = false;
          pb.loopMode = "off";
          pb.loopStart = null;
          pb.loopEnd = null;
          pb.lastAction = { actorId: user.userId, actorName: user.name, label: `اختار: ${nextSource.title}`, at: now };
          appendSystemMessage(room, `غيّر ${user.name} المقطع إلى: ${nextSource.title}`);
          broadcastLobbyToInterestedUsers();
        }

        schedulePersist();
        broadcastRoomPlayback(room);
        return;
      }

      // Admin member & room settings controls
      if (msg.type === "member:invite") {
        if (room.ownerId !== user.userId) {
          sendJson(ws, { type: "error", code: "ADMIN_ONLY", message: "مدير الغرفة فقط يمكنه دعوة المستخدمين." });
          return;
        }
        const targetUserId = typeof msg.targetUserId === "string" ? msg.targetUserId.trim() : "";
        const roleGranted: "controller" | "viewer" = msg.role === "viewer" ? "viewer" : "controller";
        const result = createOrUpdateInvitation(room, user, targetUserId, roleGranted);
        if (result.error) {
          sendJson(ws, { type: "error", code: "INVITE_FAILED", message: result.error });
          return;
        }
        sendJson(ws, { type: "invite:sent", invitation: result.invitation });
        return;
      }

      if (msg.type === "member:update_role") {
        if (room.ownerId !== user.userId) {
          sendJson(ws, { type: "error", code: "ADMIN_ONLY", message: "مدير الغرفة فقط يمكنه تعديل الصلاحيات." });
          return;
        }
        const member = getMember(room, String(msg.targetUserId || ""));
        if (!member || member.role === "owner") return;
        if (msg.role === "controller" || msg.role === "viewer") {
          member.role = msg.role;
          member.canOpenRoom = true;
          appendSystemMessage(
            room,
            `غيّر ${user.name} صلاحية ${member.name} إلى: ${msg.role === "controller" ? "تحكم وفتح الغرفة" : "مشاهدة فقط"}`
          );
        }
        if (typeof msg.muted === "boolean") {
          member.muted = msg.muted;
        }
        schedulePersist();
        broadcastRoomState(room);
        broadcastLobbyToInterestedUsers();
        return;
      }

      if (msg.type === "member:remove") {
        if (room.ownerId !== user.userId) {
          sendJson(ws, { type: "error", code: "ADMIN_ONLY", message: "مدير الغرفة فقط يمكنه إزالة المستخدمين." });
          return;
        }
        const targetUserId = String(msg.targetUserId || "");
        if (!targetUserId || targetUserId === room.ownerId) return;
        const removed = getMember(room, targetUserId);
        room.members = room.members.filter((m) => m.userId !== targetUserId);
        for (const inv of invitations.values()) {
          if (inv.roomId === room.id && inv.toUserId === targetUserId) {
            inv.status = "revoked";
            sendToUser(targetUserId, {
              type: "invite:updated",
              invitation: inv,
              invitations: listInvitationsForUser(targetUserId),
            });
          }
        }
        for (const client of socketsByWs.values()) {
          if (client.roomId === room.id && client.user?.userId === targetUserId) {
            client.roomId = null;
            sendJson(client.ws, {
              type: "room:kicked",
              roomId: room.id,
              message: "تمت إزالتك من الغرفة بواسطة مدير الغرفة.",
            });
          }
        }
        if (removed) {
          appendSystemMessage(room, `أزال ${user.name} المستخدم ${removed.name} من الغرفة.`);
        }
        schedulePersist();
        broadcastRoomState(room);
        broadcastLobbyToInterestedUsers();
        return;
      }

      if (msg.type === "room:update_settings") {
        if (room.ownerId !== user.userId) {
          sendJson(ws, { type: "error", code: "ADMIN_ONLY", message: "مدير الغرفة فقط يمكنه تعديل الإعدادات." });
          return;
        }
        if (typeof msg.title === "string" && msg.title.trim()) {
          room.title = msg.title.trim().slice(0, 70);
        }
        if (msg.privacy === "private" || msg.privacy === "members") {
          room.privacy = msg.privacy;
        }
        if (msg.controlPolicy === "collaborative" || msg.controlPolicy === "admin_only") {
          room.controlPolicy = msg.controlPolicy;
        }
        schedulePersist();
        broadcastRoomState(room);
        broadcastLobbyToInterestedUsers();
        return;
      }

      if (msg.type === "room:close") {
        if (room.ownerId !== user.userId) {
          sendJson(ws, { type: "error", code: "ADMIN_ONLY", message: "مدير الغرفة فقط يمكنه إغلاقها." });
          return;
        }
        closeRoomInternal(room, user);
        return;
      }

      // Chat & reactions
      if (msg.type === "chat:send") {
        const member = getMember(room, user.userId);
        if (member?.muted && room.ownerId !== user.userId) {
          sendJson(ws, { type: "error", code: "MUTED", message: "أنت مكتوم في الدردشة داخل هذه الغرفة." });
          return;
        }
        const content = typeof msg.content === "string" ? msg.content.trim().slice(0, 1200) : "";
        if (!content) return;
        const clientMessageId = typeof msg.clientMessageId === "string" ? msg.clientMessageId.slice(0, 80) : undefined;
        // Idempotent guard
        if (clientMessageId && room.messages.some((m) => m.clientMessageId === clientMessageId)) {
          return;
        }
        const senderRole: LiveMemberRole =
          room.ownerId === user.userId ? "owner" : member?.role || "viewer";

        const chatMsg: LiveChatMessage = {
          id: `msg-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
          clientMessageId,
          roomId: room.id,
          kind: "text",
          senderId: user.userId,
          senderName: user.name,
          senderRole,
          content,
          replyToId: typeof msg.replyToId === "string" ? msg.replyToId : null,
          replyToPreview: typeof msg.replyToPreview === "string" ? msg.replyToPreview.slice(0, 100) : null,
          createdAt: new Date().toISOString(),
        };
        room.messages.push(chatMsg);
        if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
          room.messages = room.messages.slice(-MAX_MESSAGES_PER_ROOM);
        }

        const tMap = typingUsersByRoom.get(room.id);
        if (tMap?.has(user.userId)) {
          tMap.delete(user.userId);
          broadcastRoomEvent(room, { type: "chat:typing_list", roomId: room.id, typingNames: Array.from(tMap.values()) });
        }

        schedulePersist();
        broadcastRoomEvent(room, { type: "chat:message", roomId: room.id, message: chatMsg });
        return;
      }

      if (msg.type === "chat:typing") {
        let tMap = typingUsersByRoom.get(room.id);
        if (!tMap) {
          tMap = new Map();
          typingUsersByRoom.set(room.id, tMap);
        }
        const timerKey = `${room.id}:${user.userId}`;
        const existing = typingTimers.get(timerKey);
        if (existing) clearTimeout(existing);

        if (msg.isTyping) {
          tMap.set(user.userId, user.name);
          const timeout = setTimeout(() => {
            typingTimers.delete(timerKey);
            const cur = typingUsersByRoom.get(room.id);
            if (cur?.has(user.userId)) {
              cur.delete(user.userId);
              const r = rooms.get(room.id);
              if (r) {
                broadcastRoomEvent(r, { type: "chat:typing_list", roomId: r.id, typingNames: Array.from(cur.values()) });
              }
            }
          }, 3000);
          typingTimers.set(timerKey, timeout);
        } else {
          tMap.delete(user.userId);
        }
        broadcastRoomEvent(room, { type: "chat:typing_list", roomId: room.id, typingNames: Array.from(tMap.values()) });
        return;
      }

      if (msg.type === "reaction:send") {
        const emoji = typeof msg.emoji === "string" ? msg.emoji.trim() : "";
        if (!ALLOWED_REACTIONS.has(emoji)) return;
        broadcastRoomEvent(room, {
          type: "reaction:burst",
          roomId: room.id,
          id: `rx-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
          emoji,
          senderName: user.name,
        });
        return;
      }
    });

    ws.on("close", () => {
      const state = socketsByWs.get(ws);
      socketsByWs.delete(ws);
      if (state?.roomId && rooms.has(state.roomId)) {
        const room = rooms.get(state.roomId)!;
        handleRoomUserDeparted(room, state.user?.userId);
        broadcastLobbyToInterestedUsers();
      }
    });

    ws.on("error", () => {});
  });
}
