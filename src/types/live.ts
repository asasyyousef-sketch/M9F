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

export interface LiveRoomState {
  id: string;
  title: string;
  privacy: LiveRoomPrivacy;
  controlPolicy: LiveControlPolicy;
  ownerId: string;
  ownerName: string;
  createdAt: string;
  updatedAt: string;
  myRole: LiveMemberRole;
  canControl: boolean;
  members: LiveRoomMember[];
  playback: LivePlaybackState;
  messages: LiveChatMessage[];
  typingNames: string[];
  serverNow: number;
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

export interface LiveCatalogMediaItem {
  id: string;
  title: string;
  type: "video" | "audio";
  url: string;
  thumbnailUrl?: string;
  duration?: number;
  uploadedAt: string;
  hasSubtitles: boolean;
  subtitleCount: number;
  primaryTrackId?: string;
  secondaryTrackId?: string;
}

export interface LiveCatalogAudiobookTrack {
  id: string;
  title: string;
  type: "video" | "audio";
  url: string;
  thumbnailUrl?: string;
  pageNumber?: number;
  hasSubtitles: boolean;
  subtitleCount: number;
  primaryTrackId?: string;
  secondaryTrackId?: string;
}

export interface LiveCatalogAudiobook {
  id: string;
  title: string;
  author: string;
  coverImage?: string;
  tracks: LiveCatalogAudiobookTrack[];
}

export interface LiveReactionBurst {
  id: string;
  emoji: string;
  senderName: string;
}

export const LIVE_REACTIONS = ["🔥", "👏", "❤️", "😂", "🎯", "✨", "👍", "😮"] as const;

export function extractYouTubeVideoId(input: string): string | null {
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

export function formatLiveTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function getSourceLabelAr(type: LiveMediaSourceType): string {
  switch (type) {
    case "youtube":
      return "يوتيوب";
    case "audiobook":
      return "كتاب صوتي";
    case "media_library":
      return "مشغل الوسائط";
    case "external_url":
      return "رابط مباشر";
    default:
      return "وسائط";
  }
}

export function getRoleLabelAr(role: LiveMemberRole): string {
  switch (role) {
    case "owner":
      return "مدير الغرفة";
    case "controller":
      return "متحكم";
    case "viewer":
      return "مشاهد";
  }
}

export function getLiveWsUrl(): string {
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws/live`;
}
