import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Play,
  Pause,
  Upload,
  Film,
  Music,
  Trash2,
  Download,
  Edit2,
  Check,
  X,
  Volume1,
  Volume2,
  VolumeX,
  RotateCcw,
  RotateCw,
  Repeat,
  Maximize2,
  Minimize2,
  Smartphone,
  Menu,
  ArrowRight,
  Search,
  FileVideo,
  FileAudio,
  HardDrive,
  List,
  Grid,
  Loader2,
  Clock,
  Sparkles,
  AlertCircle,
  Subtitles,
  FileText,
  Copy,
  Plus,
  Minus,
  Settings2,
  Languages,
  Eye,
  EyeOff,
  ChevronDown,
  Wand2,
  Sliders,
  SlidersHorizontal,
  CheckCheck,
  Mic,
  Server,
  Expand,
  Shrink,
  Tv,
  Layers,
  Split,
  BookOpen,
  Bot,
  Palette,
  Type,
  RefreshCw,
  SkipBack,
  SkipForward,
  Zap,
  MoreVertical,
  ArrowUp,
  ArrowDown,
  Folder,
  FolderPlus,
  FolderOpen,
  ChevronLeft,
  ChevronRight,
  FolderInput,
  FolderArchive,
  FileSpreadsheet,
  CornerUpRight,
  Scissors,
  Image as ImageIcon,
  Settings,
  MoreHorizontal,
  Users,
  MessageSquare,
  ClipboardPaste
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { MediaFile, MediaSubtitleTrack, SubtitleCue, MediaFolder, MediaBookContext, MediaCharacter } from "../types";
import {
  parseSubtitleContent,
  normalizeCuesOrderAndOverlaps,
  formatSecondsToTime,
  formatSecondsToClock,
  parseTimeToSeconds,
  splitSecondsToMinSec,
  exportCuesToSrt,
  exportCuesToVtt,
  exportCuesToPlainText
} from "../utils/subtitleParser";
import {
  computeNextSubtitleVisibility,
  normalizeSubtitleVisibility,
  SubtitleVisibilityAction
} from "../utils/subtitleVisibility";
import { GradioTranscriberModal } from "./GradioTranscriberModal";
import { SubtitleStyleModal, SubtitleStylePanel } from "./SubtitleStyleModal";
import { SubtitleOptionsModal, SubtitleOptionsPanel } from "./SubtitleOptionsModal";
import { CleanCueEditorModal } from "./CleanCueEditorModal";
import { CueSplitModal } from "./CueSplitModal";
import { CharacterClassifierModal } from "./CharacterClassifierModal";
import {
  CharacterDisplayStyleId,
  CHARACTER_DISPLAY_STYLES,
  loadTempCharacterDisplayStyle,
  saveTempCharacterDisplayStyle,
  StageSpeakerBadge,
  TranscriptCueRow
} from "./CharacterDisplayStyles";
import { ALL_AVAILABLE_MODELS, AIModelOption } from "./AICorrectorWorkspace";
import { MediaExplorerView } from "./MediaExplorerView";
import { BookReaderWorkspace } from "./BookReaderWorkspace";
import { formatSubtitleTrackProtocol } from "../utils/subtitleNaming";
import { ReviewChatModal, ReviewChatMessage } from "./ReviewChatModal";
import { ShadowingStudioModal } from "./ShadowingStudioModal";
import { speakClient } from "./Modals";
import { useAuth } from "../context/AuthContext";
import { syncBookMediaSubtitlesInCache, getCachedBooks, fetchBooksFromServer } from "../utils/bookStorage";

export interface SubtitleTrackStyleConfig {
  fontSize: number; // in px
  textColor: string; // hex
  bgColor: string; // hex
  bgOpacity: number; // 0 - 100%
  fontWeight: "400" | "500" | "600" | "700" | "900";
  fontFamily: "sans" | "serif" | "mono" | "system" | "cairo" | "tajawal" | "amiri";
  textShadow: "none" | "subtle" | "strong" | "glow" | "outline";
  textStroke: boolean;
  position: "bottom" | "top" | "center";
  offsetY: number; // in px
  borderRadius?: number; // in px
  paddingX?: number; // in px
  paddingY?: number; // in px
  letterSpacing?: number; // in px, e.g. -1, 0, 1, 2, 4
  wordSpacing?: number; // in px, e.g. 0, 2, 4, 8
  lineHeight?: number; // e.g. 1.2, 1.4, 1.6, 1.8
  direction?: "auto" | "rtl" | "ltr";
  textAlign?: "center" | "right" | "left";
}

export const DEFAULT_PRIMARY_STYLE: SubtitleTrackStyleConfig = {
  fontSize: 18,
  textColor: "#ffffff",
  bgColor: "#000000",
  bgOpacity: 75,
  fontWeight: "500",
  fontFamily: "system",
  textShadow: "none",
  textStroke: false,
  position: "bottom",
  offsetY: 20,
  borderRadius: 4,
  paddingX: 10,
  paddingY: 4,
  letterSpacing: 0,
  wordSpacing: 0,
  lineHeight: 1.35,
  direction: "auto",
  textAlign: "center"
};

export const DEFAULT_SECONDARY_STYLE: SubtitleTrackStyleConfig = {
  fontSize: 16,
  textColor: "#fde047",
  bgColor: "#000000",
  bgOpacity: 75,
  fontWeight: "500",
  fontFamily: "system",
  textShadow: "none",
  textStroke: false,
  position: "bottom",
  offsetY: 20,
  borderRadius: 4,
  paddingX: 10,
  paddingY: 4,
  letterSpacing: 0,
  wordSpacing: 0,
  lineHeight: 1.35,
  direction: "auto",
  textAlign: "center"
};

export const DEFAULT_PRIMARY_FULLSCREEN_STYLE: SubtitleTrackStyleConfig = {
  fontSize: 28,
  textColor: "#ffffff",
  bgColor: "#000000",
  bgOpacity: 75,
  fontWeight: "500",
  fontFamily: "system",
  textShadow: "none",
  textStroke: false,
  position: "bottom",
  offsetY: 28,
  borderRadius: 4,
  paddingX: 12,
  paddingY: 4,
  letterSpacing: 0,
  wordSpacing: 0,
  lineHeight: 1.35,
  direction: "auto",
  textAlign: "center"
};

export const DEFAULT_SECONDARY_FULLSCREEN_STYLE: SubtitleTrackStyleConfig = {
  fontSize: 24,
  textColor: "#fde047",
  bgColor: "#000000",
  bgOpacity: 75,
  fontWeight: "500",
  fontFamily: "system",
  textShadow: "none",
  textStroke: false,
  position: "bottom",
  offsetY: 28,
  borderRadius: 4,
  paddingX: 12,
  paddingY: 4,
  letterSpacing: 0,
  wordSpacing: 0,
  lineHeight: 1.35,
  direction: "auto",
  textAlign: "center"
};

export function hexToRgba(hex: string, opacity: number): string {
  if (!hex) return `rgba(0, 0, 0, ${opacity})`;
  let c = hex.replace("#", "");
  if (c.length === 3) {
    c = c.split("").map((x) => x + x).join("");
  }
  if (c.length !== 6) return `rgba(0, 0, 0, ${opacity})`;
  const num = parseInt(c, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, opacity))})`;
}

export function detectTextDirection(text?: string): "rtl" | "ltr" {
  if (!text || typeof text !== "string") return "ltr";
  // Arabic, Hebrew, Persian, Urdu unicode ranges
  const rtlRegex = /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/;
  return rtlRegex.test(text) ? "rtl" : "ltr";
}

export function computeSubtitleCSS(
  config: SubtitleTrackStyleConfig,
  isImmersive: boolean = false,
  customScale: number = 1,
  text?: string
): React.CSSProperties {
  const scaleFactor = (isImmersive ? 1.25 : 1) * customScale;
  const computedFontSize = Math.round(config.fontSize * scaleFactor);

  let shadowStyle = "none";
  if (config.textShadow === "subtle") {
    shadowStyle = "0 2px 4px rgba(0, 0, 0, 0.85)";
  } else if (config.textShadow === "strong") {
    shadowStyle = "0 3px 8px rgba(0, 0, 0, 0.95), 0 1px 2px rgba(0, 0, 0, 0.9)";
  } else if (config.textShadow === "glow") {
    shadowStyle = `0 0 10px ${config.textColor}cc, 0 0 20px ${config.textColor}66`;
  } else if (config.textShadow === "outline") {
    shadowStyle = "-1.5px -1.5px 0 #000, 1.5px -1.5px 0 #000, -1.5px 1.5px 0 #000, 1.5px 1.5px 0 #000, 0 2px 4px rgba(0,0,0,0.9)";
  }

  let fontFamilyStyle = "'Tajawal', system-ui, -apple-system, sans-serif";
  if (config.fontFamily === "cairo") {
    fontFamilyStyle = "'Cairo', 'Tajawal', system-ui, sans-serif";
  } else if (config.fontFamily === "amiri") {
    fontFamilyStyle = "'Amiri', 'Playfair Display', Georgia, serif";
  } else if (config.fontFamily === "sans") {
    fontFamilyStyle = "'Tajawal', 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";
  } else if (config.fontFamily === "serif") {
    fontFamilyStyle = "'Amiri', 'Playfair Display', Georgia, serif";
  } else if (config.fontFamily === "mono") {
    fontFamilyStyle = "'Fira Code', 'Courier New', monospace";
  } else if (config.fontFamily === "system") {
    fontFamilyStyle = "system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  }

  const bg = config.bgOpacity === 0 ? "transparent" : hexToRgba(config.bgColor || "#000000", config.bgOpacity / 100);
  const rawRadius = config.borderRadius !== undefined ? config.borderRadius : 4;
  const rad = `${Math.round(rawRadius * scaleFactor)}px`;
  const padY = config.paddingY !== undefined ? Math.round(config.paddingY * scaleFactor) : Math.max(3, Math.round(computedFontSize * 0.18));
  const padX = config.paddingX !== undefined ? Math.round(config.paddingX * scaleFactor) : Math.max(8, Math.round(computedFontSize * 0.45));
  const isCleanStandardBox = rawRadius <= 6;

  const letterSp = config.letterSpacing !== undefined ? `${config.letterSpacing}px` : "0px";
  const wordSp = config.wordSpacing !== undefined ? `${config.wordSpacing}px` : "0px";
  const lineH = config.lineHeight !== undefined ? config.lineHeight : 1.35;

  let computedDirection: "rtl" | "ltr" = "ltr";
  if (config.direction === "rtl") {
    computedDirection = "rtl";
  } else if (config.direction === "ltr") {
    computedDirection = "ltr";
  } else {
    // "auto" or undefined: detect language based on text (Arabic -> rtl, Foreign/Latin -> ltr)
    computedDirection = detectTextDirection(text);
  }

  return {
    fontSize: `${computedFontSize}px`,
    color: config.textColor,
    backgroundColor: bg,
    fontWeight: config.fontWeight,
    fontFamily: fontFamilyStyle,
    textShadow: shadowStyle,
    WebkitTextStroke: config.textStroke ? "0.8px #000000" : "none",
    padding: config.bgOpacity === 0 ? "2px 6px" : `${padY}px ${padX}px`,
    borderRadius: rad,
    backdropFilter: !isCleanStandardBox && config.bgOpacity > 0 && config.bgOpacity < 90 ? "blur(10px)" : "none",
    WebkitBackdropFilter: !isCleanStandardBox && config.bgOpacity > 0 && config.bgOpacity < 90 ? "blur(10px)" : "none",
    border: !isCleanStandardBox && config.bgOpacity > 0 ? "1px solid rgba(255, 255, 255, 0.16)" : "none",
    boxShadow: !isCleanStandardBox && config.bgOpacity > 0 ? "0 4px 18px rgba(0, 0, 0, 0.4)" : "none",
    display: "inline-block",
    maxWidth: "92%",
    textAlign: config.textAlign || "center",
    direction: computedDirection,
    unicodeBidi: "plaintext",
    lineHeight: lineH,
    letterSpacing: letterSp,
    wordSpacing: wordSp,
    WebkitFontSmoothing: "antialiased",
    MozOsxFontSmoothing: "grayscale",
    textRendering: "optimizeLegibility",
    wordBreak: "break-word",
    transition: "all 0.1s ease-out"
  };
}

// ---------------------------------------------------------
// Fast & Universal Media Stream URL Resolver
// Routes external/Gradio URLs through stream-proxy with HTTP 206 Range support and CORS
// ---------------------------------------------------------
export function resolveMediaStreamUrl(file: MediaFile | null | undefined): string {
  if (!file) return "";
  const cleanUrl = (file.url || "").trim().replace(/\\/g, "/");

  // 1. Direct valid URLs (blob, /uploads/books/..., /uploads/media/..., http, data) take top priority
  if (cleanUrl && (
    cleanUrl.startsWith("blob:") ||
    cleanUrl.startsWith("/uploads/") ||
    cleanUrl.startsWith("http://") ||
    cleanUrl.startsWith("https://") ||
    cleanUrl.startsWith("data:") ||
    cleanUrl.startsWith("/api/media/stream/")
  )) {
    return cleanUrl;
  }

  // 2. If any custom URL is set, use it
  if (cleanUrl) {
    return cleanUrl;
  }

  // 3. Fallback to stream route by filename, originalName or title
  const targetName = file.filename || file.originalName || file.title;
  if (targetName) {
    return `/api/media/stream/${encodeURIComponent(targetName)}`;
  }
  return "";
}

// ---------------------------------------------------------
// Studio-Grade Web Audio Graph Engine (Real Digital Gain Booster & Voice Clarifier)
// Supports up to 300% (3.0x) amplification with dynamic limiter & speech EQ
// ---------------------------------------------------------
interface WebAudioGraph {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  gainNode: GainNode;
  speechFilter: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
}

const audioGraphWeakMap = new WeakMap<HTMLMediaElement, WebAudioGraph>();

function getOrCreateAudioGraph(el: HTMLMediaElement | null): WebAudioGraph | null {
  if (!el || typeof window === "undefined") return null;
  try {
    const existing = audioGraphWeakMap.get(el);
    if (existing && existing.ctx.state !== "closed") {
      if (existing.ctx.state === "suspended") {
        existing.ctx.resume().catch(() => {});
      }
      return existing;
    }

    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return null;

    const ctx = new AudioContextClass();
    let source: MediaElementAudioSourceNode;
    try {
      source = ctx.createMediaElementSource(el);
    } catch (sourceErr) {
      console.warn("createMediaElementSource skipped (e.g. cross-origin/CORS fallback):", sourceErr);
      try { ctx.close(); } catch {}
      return null;
    }

    // Speech / Voice intelligibility peaking filter at 2.4 kHz (human vocal clarity range)
    const speechFilter = ctx.createBiquadFilter();
    speechFilter.type = "peaking";
    speechFilter.frequency.setValueAtTime(2400, ctx.currentTime);
    speechFilter.Q.setValueAtTime(1.4, ctx.currentTime);
    speechFilter.gain.setValueAtTime(0, ctx.currentTime);

    const gainNode = ctx.createGain();

    // Studio Dynamic Compressor / Brickwall Limiter to avoid distortion at 200%-300% boost
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-1.5, ctx.currentTime);
    compressor.knee.setValueAtTime(12, ctx.currentTime);
    compressor.ratio.setValueAtTime(16, ctx.currentTime);
    compressor.attack.setValueAtTime(0.003, ctx.currentTime);
    compressor.release.setValueAtTime(0.15, ctx.currentTime);

    // Graph routing: Source -> Speech Filter -> Gain Booster -> Compressor Limiter -> Output
    source.connect(speechFilter);
    speechFilter.connect(gainNode);
    gainNode.connect(compressor);
    compressor.connect(ctx.destination);

    const graph: WebAudioGraph = { ctx, source, gainNode, speechFilter, compressor };
    audioGraphWeakMap.set(el, graph);
    return graph;
  } catch (err) {
    console.warn("Web Audio Booster fallback notice:", err);
    return null;
  }
}

interface ActiveGestureOverlay {
  id: number;
  type:
    | "play"
    | "pause"
    | "fullscreen"
    | "minimize"
    | "seek_backward_5s"
    | "seek_forward_5s"
    | "seek_backward_swipe"
    | "seek_forward_swipe"
    | "prev_sentence"
    | "next_sentence"
    | "volume_up"
    | "volume_down"
    | "swipe_up_sub1"
    | "swipe_up_sub2"
    | "swipe_down_sub2"
    | "swipe_down_all"
    | "toggle_controls";
  side: "left" | "right" | "center";
  label?: string;
  subLabel?: string;
}

interface UnifiedPillNotice {
  type: "subtitles" | "sentence_next" | "sentence_prev" | "volume" | "seek_forward" | "seek_backward" | "play" | "pause";
  text?: string;
  volumePercent?: number;
  seekAmount?: number;
}

interface MediaPlayerWorkspaceProps {
  onToggleSidebar?: () => void;
  onBackToLibrary?: () => void;
  pendingBookMedia?: Partial<MediaFile> | null;
  onClearPendingBookMedia?: () => void;
  onBackToBooksSection?: (context: MediaBookContext) => void;
}

// Helper to request screen orientation lock to landscape (like YouTube mobile)
const lockScreenOrientationLandscape = async () => {
  try {
    const screenObj = typeof window !== "undefined" ? window.screen : null;
    const orientation =
      screenObj?.orientation ||
      (screenObj as any)?.mozOrientation ||
      (screenObj as any)?.msOrientation;
    if (orientation && typeof orientation.lock === "function") {
      await orientation.lock("landscape");
    } else if ((screenObj as any)?.lockOrientation) {
      (screenObj as any).lockOrientation("landscape");
    } else if ((screenObj as any)?.mozLockOrientation) {
      (screenObj as any).mozLockOrientation("landscape");
    } else if ((screenObj as any)?.msLockOrientation) {
      (screenObj as any).msLockOrientation("landscape");
    }
  } catch (err) {
    // Orientation lock might fail on desktop, iOS Safari, or restricted permissions
    console.debug("Screen orientation lock to landscape failed or not supported:", err);
  }
};

// Helper to unlock screen orientation when leaving fullscreen
const unlockScreenOrientation = () => {
  try {
    const screenObj = typeof window !== "undefined" ? window.screen : null;
    const orientation =
      screenObj?.orientation ||
      (screenObj as any)?.mozOrientation ||
      (screenObj as any)?.msOrientation;
    if (orientation && typeof orientation.unlock === "function") {
      orientation.unlock();
    } else if ((screenObj as any)?.unlockOrientation) {
      (screenObj as any).unlockOrientation();
    } else if ((screenObj as any)?.mozUnlockOrientation) {
      (screenObj as any).mozUnlockOrientation();
    } else if ((screenObj as any)?.msUnlockOrientation) {
      (screenObj as any).msUnlockOrientation();
    }
  } catch (err) {
    console.debug("Screen orientation unlock failed:", err);
  }
};

export const MediaPlayerWorkspace: React.FC<MediaPlayerWorkspaceProps> = ({
  onToggleSidebar,
  onBackToLibrary,
  pendingBookMedia,
  onClearPendingBookMedia,
  onBackToBooksSection
}) => {
  const { currentUser, token, authFetch } = useAuth();

  // Robust authenticated fetch helper that always passes the session token
  const apiFetch = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      if (authFetch) {
        return authFetch(url, init);
      }
      const headers = new Headers(init?.headers || {});
      const activeToken = token || (typeof window !== "undefined" ? localStorage.getItem("app_auth_token") : null);
      if (activeToken) {
        headers.set("Authorization", `Bearer ${activeToken}`);
      }
      return fetch(url, {
        ...init,
        headers
      });
    },
    [authFetch, token]
  );

  const buildBookMediaFile = (mediaInfo: Partial<MediaFile>): MediaFile => ({
    id: mediaInfo.id || `book-media-${Date.now()}`,
    filename: mediaInfo.filename || mediaInfo.originalName || "audio.mp3",
    originalName: mediaInfo.originalName || mediaInfo.filename || "audio.mp3",
    title: mediaInfo.title || "مقطع كتاب رقمي",
    size: mediaInfo.size || 1024 * 1024,
    mimeType: mediaInfo.type === "video" ? "video/mp4" : "audio/mpeg",
    type: mediaInfo.type || "audio",
    url: mediaInfo.url || "",
    thumbnailUrl: mediaInfo.thumbnailUrl,
    uploadedAt: mediaInfo.uploadedAt || new Date().toISOString(),
    subtitles: mediaInfo.subtitles || [],
    primaryTrackId: mediaInfo.primaryTrackId,
    secondaryTrackId: mediaInfo.secondaryTrackId,
    showDualSubtitles: mediaInfo.showDualSubtitles,
    bookContext: mediaInfo.bookContext
  });

  const initialPendingBookFileRef = useRef<MediaFile | null>(
    pendingBookMedia ? buildBookMediaFile(pendingBookMedia) : null
  );
  const initialPendingBookSourceRef = useRef<Partial<MediaFile> | null>(pendingBookMedia || null);

  const [files, setFiles] = useState<MediaFile[]>([]);
  const [loading, setLoading] = useState<boolean>(!initialPendingBookFileRef.current);
  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [uploadingFolderName, setUploadingFolderName] = useState<string | null>(null);
  const [uploadingFileName, setUploadingFileName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Active playing media
  const [currentFile, setCurrentFile] = useState<MediaFile | null>(() => initialPendingBookFileRef.current);
  const [isPlaying, setIsPlaying] = useState<boolean>(() => Boolean(initialPendingBookFileRef.current));
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("media_player_volume");
      return saved !== null ? parseFloat(saved) : 1;
    } catch {
      return 1;
    }
  });
  const [isMuted, setIsMuted] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("media_player_is_muted");
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });
  const [voiceClarifier, setVoiceClarifier] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("media_player_voice_clarifier");
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });

  // Workspace Tab: Media Files vs Interactive Books
  const [mediaWorkspaceTab, setMediaWorkspaceTab] = useState<"media" | "books">("media");
  const [activeBookContext, setActiveBookContext] = useState<MediaBookContext | null>(
    () => pendingBookMedia?.bookContext || null
  );
  const [isReturningToBooks, setIsReturningToBooks] = useState<boolean>(false);

  // Subtitle States
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [secondaryTrackId, setSecondaryTrackId] = useState<string | null>(null);
  const [showPrimarySubtitle, setShowPrimarySubtitle] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("media_player_show_primary_subtitle");
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });
  const [showDualSubtitles, setShowDualSubtitles] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("media_player_show_dual_subtitles");
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });
  const [showSubtitlesOverlay, setShowSubtitlesOverlay] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("media_player_show_subtitles_overlay");
      return saved !== null ? JSON.parse(saved) : true;
    } catch {
      return true;
    }
  });
  const [showTranscriptPanel, setShowTranscriptPanel] = useState<boolean>(true);
  const [sidePanelView, setSidePanelView] = useState<"transcript" | "style" | "subtitles">("transcript");
  const [autoScrollTranscript, setAutoScrollTranscript] = useState<boolean>(true);
  // Default is FALSE (hidden timestamps for wider text space, customizable & persisted)
  const [showCueTimestamps, setShowCueTimestamps] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("media_player_show_cue_timestamps");
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });
  const [subtitleFontSize, setSubtitleFontSize] = useState<"sm" | "md" | "lg" | "xl">("md");
  const [subtitleStyle, setSubtitleStyle] = useState<"black" | "transparent" | "yellow" | "outline">("black");
  const [subtitleSearchQuery, setSubtitleSearchQuery] = useState<string>("");
  const [showTranscriptSearch, setShowTranscriptSearch] = useState<boolean>(false);

  // Selectable Audio & Media Player Visual Theme ("classic" | "sky_studio" | "sky_minimal" | "sky_workspace")
  const [playerTheme, setPlayerTheme] = useState<"classic" | "sky_studio" | "sky_minimal" | "sky_workspace">(() => {
    try {
      const saved = localStorage.getItem("settings_media_player_theme");
      if (saved === "sky_studio" || saved === "sky_minimal" || saved === "sky_workspace") return saved;
    } catch {}
    return "classic";
  });
  const [showPlayerThemeModal, setShowPlayerThemeModal] = useState<boolean>(false);

  useEffect(() => {
    const syncPlayerTheme = () => {
      try {
        const saved = localStorage.getItem("settings_media_player_theme");
        if (saved === "sky_studio" || saved === "sky_minimal" || saved === "sky_workspace") {
          setPlayerTheme(saved);
        } else {
          setPlayerTheme("classic");
        }
      } catch {}
    };
    window.addEventListener("app_settings_changed", syncPlayerTheme);
    window.addEventListener("storage", syncPlayerTheme);
    return () => {
      window.removeEventListener("app_settings_changed", syncPlayerTheme);
      window.removeEventListener("storage", syncPlayerTheme);
    };
  }, []);

  const handleSelectPlayerTheme = useCallback((nextTheme: "classic" | "sky_studio" | "sky_minimal" | "sky_workspace") => {
    setPlayerTheme(nextTheme);
    if (nextTheme === "sky_workspace") {
      setShowTranscriptPanel(true);
      setSidePanelView("transcript");
    }
    try {
      localStorage.setItem("settings_media_player_theme", nextTheme);
    } catch {}
    window.dispatchEvent(new Event("app_settings_changed"));
  }, []);

  const isSkyWorkspace = playerTheme === "sky_workspace";
  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal" || isSkyWorkspace;
  const isSkyStudio = playerTheme === "sky_studio";
  const isSkyMinimal = playerTheme === "sky_minimal" || isSkyWorkspace;
  const visualPlayerTheme: "classic" | "sky_studio" | "sky_minimal" = isSkyWorkspace ? "sky_minimal" : playerTheme;

  // Cue Item Options Dropdown & Confirm Delete States
  const [cueOptionsMenuId, setCueOptionsMenuId] = useState<string | null>(null);
  const [cueMenuAnchor, setCueMenuAnchor] = useState<{
    cue: SubtitleCue;
    x: number;
    y: number;
    openAbove: boolean;
  } | null>(null);
  const [cueToDelete, setCueToDelete] = useState<SubtitleCue | null>(null);
  const [cueToSplit, setCueToSplit] = useState<SubtitleCue | null>(null);

  // Transient In-Memory AI Sentence Chat State (Cleared when exiting or switching video/audio)
  const fullscreenExitCooldownRef = useRef<number>(0);
  const [sentenceChatHistories, setSentenceChatHistories] = useState<Record<string, ReviewChatMessage[]>>({});
  const [isSentenceChatOpen, setIsSentenceChatOpen] = useState<boolean>(false);
  const [chatTargetCue, setChatTargetCue] = useState<(SubtitleCue & { secondaryText?: string }) | null>(null);
  const [chatPreviousCues, setChatPreviousCues] = useState<(SubtitleCue & { secondaryText?: string })[]>([]);
  const [chatNextCues, setChatNextCues] = useState<(SubtitleCue & { secondaryText?: string })[]>([]);

  // Open Sentence AI Chat with full 20-previous & 20-next surrounding context
  const handleOpenSentenceChat = (targetCue: SubtitleCue) => {
    // If fullscreen was exited recently, strictly block sentence chat from opening
    if (Date.now() - fullscreenExitCooldownRef.current < 800) {
      return;
    }
    // Pause active media playback immediately upon entering any sentence chat
    singleSentencePlaybackEndRef.current = null;
    stopSingleSentenceMonitor();
    smoothPause();
    const targetIdx = activeCues.findIndex((c) => c.id === targetCue.id);
    const getSecText = (c: SubtitleCue) => {
      if (!secondaryCues || secondaryCues.length === 0) return undefined;
      const match = secondaryCues.find(
        (sc) => Math.abs(sc.startTime - c.startTime) < 0.5 || (sc.startTime <= c.endTime && sc.endTime >= c.startTime)
      );
      return match?.text;
    };

    const enrichedTarget: SubtitleCue & { secondaryText?: string } = {
      ...targetCue,
      secondaryText: getSecText(targetCue)
    };

    let prevCues: (SubtitleCue & { secondaryText?: string })[] = [];
    let nextCuesList: (SubtitleCue & { secondaryText?: string })[] = [];

    if (targetIdx !== -1) {
      prevCues = activeCues.slice(Math.max(0, targetIdx - 20), targetIdx).map((c) => ({
        ...c,
        secondaryText: getSecText(c)
      }));
      nextCuesList = activeCues.slice(targetIdx + 1, Math.min(activeCues.length, targetIdx + 21)).map((c) => ({
        ...c,
        secondaryText: getSecText(c)
      }));
    }

    if (isSkyWorkspace) {
      // In connected 3-panel theme, the AI Assistant is already open & live-linked: just seek and focus input
      setIsSentenceChatOpen(false);
      setChatTargetCue(enrichedTarget);
      setChatPreviousCues(prevCues);
      setChatNextCues(nextCuesList);
      seekToCue(targetCue, targetIdx >= 0 ? targetIdx : undefined);
      window.setTimeout(() => {
        const input = document.querySelector<HTMLTextAreaElement>('[data-embedded-chat-panel="true"] textarea');
        input?.focus();
      }, 60);
      return;
    }

    setChatTargetCue(enrichedTarget);
    setChatPreviousCues(prevCues);
    setChatNextCues(nextCuesList);
    setIsSentenceChatOpen(true);
  };

  // Shadowing Studio Modal State & Standard Practice Workflow
  const [isShadowingStudioOpen, setIsShadowingStudioOpen] = useState<boolean>(false);
  const isShadowingStudioOpenRef = useRef<boolean>(false);
  isShadowingStudioOpenRef.current = isShadowingStudioOpen;
  const [shadowingTargetCue, setShadowingTargetCue] = useState<(SubtitleCue & { secondaryText?: string }) | null>(null);
  const [trackToDelete, setTrackToDelete] = useState<MediaSubtitleTrack | null>(null);

  // Top Video/Media Header Options Menu State
  const [showTopOptionsMenu, setShowTopOptionsMenu] = useState<boolean>(false);
  const topOptionsMenuRef = useRef<HTMLDivElement>(null);

  // Close cue options and top options dropdown on clicking outside or scrolling
  useEffect(() => {
    if (!cueOptionsMenuId && !showTopOptionsMenu) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (cueOptionsMenuId) {
        setCueOptionsMenuId(null);
        setCueMenuAnchor(null);
      }
      if (showTopOptionsMenu && topOptionsMenuRef.current && !topOptionsMenuRef.current.contains(e.target as Node)) {
        setShowTopOptionsMenu(false);
      }
    };
    const handleScrollOrResize = () => {
      setCueOptionsMenuId(null);
      setCueMenuAnchor(null);
      setShowTopOptionsMenu(false);
    };
    window.addEventListener("click", handleOutsideClick);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    return () => {
      window.removeEventListener("click", handleOutsideClick);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [cueOptionsMenuId, showTopOptionsMenu]);

  const handleToggleCueMenu = (cue: SubtitleCue, event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (cueOptionsMenuId === cue.id) {
      setCueOptionsMenuId(null);
      setCueMenuAnchor(null);
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const menuWidth = 140;
    const menuHeight = 230;
    const padding = 12;

    // Smart vertical calculation: if close to bottom of window, flip above
    const spaceBelow = window.innerHeight - rect.bottom;
    const openAbove = spaceBelow < menuHeight + padding && rect.top > menuHeight + padding;
    const y = openAbove ? rect.top - 4 : rect.bottom + 4;

    // Smart horizontal calculation: ensure menu stays strictly within screen bounds
    let x = rect.left;
    if (x + menuWidth > window.innerWidth - padding) {
      x = window.innerWidth - menuWidth - padding;
    }
    if (x < padding) {
      x = padding;
    }

    setCueOptionsMenuId(cue.id);
    setCueMenuAnchor({
      cue,
      x,
      y,
      openAbove,
    });
  };

  // Speed Menu Popup State
  const [showSpeedMenu, setShowSpeedMenu] = useState<boolean>(false);
  const speedMenuRef = useRef<HTMLDivElement>(null);

  // Fullscreen state and section ref
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showFullscreenControls, setShowFullscreenControls] = useState<boolean>(false);
  const [forceLandscapeInPortrait, setForceLandscapeInPortrait] = useState<boolean>(true);
  const [landscapeRotationAngle, setLandscapeRotationAngle] = useState<number>(90);
  const [viewportDimensions, setViewportDimensions] = useState<{ width: number; height: number }>(() => {
    if (typeof window !== "undefined") {
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 720;
      return { width: Math.round(w), height: Math.round(h) };
    }
    return { width: 1280, height: 720 };
  });
  const playerSectionRef = useRef<HTMLElement>(null);
  const fullscreenControlsTimeoutRef = useRef<number | null>(null);

  // Track layout viewport dimensions and orientation for split view (ignoring software keyboard visualViewport resize)
  const updateViewportDimensions = useCallback(() => {
    if (typeof window !== "undefined") {
      const w = window.innerWidth || (playerSectionRef.current ? playerSectionRef.current.clientWidth : 1280);
      const h = window.innerHeight || (playerSectionRef.current ? playerSectionRef.current.clientHeight : 720);
      setViewportDimensions({
        width: Math.round(w),
        height: Math.round(h)
      });
    }
  }, []);

  useEffect(() => {
    updateViewportDimensions();
    window.addEventListener("resize", updateViewportDimensions);
    window.addEventListener("orientationchange", updateViewportDimensions);
    document.addEventListener("fullscreenchange", updateViewportDimensions);
    return () => {
      window.removeEventListener("resize", updateViewportDimensions);
      window.removeEventListener("orientationchange", updateViewportDimensions);
      document.removeEventListener("fullscreenchange", updateViewportDimensions);
    };
  }, [updateViewportDimensions]);

  // Is viewport taller than it is wide (vertical portrait)?
  const isPortraitViewport = viewportDimensions.width < viewportDimensions.height;
  // Side-by-side split only on landscape/wide viewports (iPad portrait stays stacked cleanly)
  const isHorizontalSplit = !isFullscreen && !isPortraitViewport && viewportDimensions.width >= 640;

  // Resizable splitter between Video/Audio section and Sentences/Transcript section
  const [splitMediaRatio, setSplitMediaRatio] = useState<number>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = parseFloat(localStorage.getItem("media_player_split_vertical_ratio") || "");
        if (!Number.isNaN(saved) && saved >= 20 && saved <= 76) return saved;
      } catch {}
    }
    return 46;
  });
  const [splitPanelWidth, setSplitPanelWidth] = useState<number>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = parseFloat(localStorage.getItem("media_player_split_horizontal_width") || "");
        if (!Number.isNaN(saved) && saved >= 240 && saved <= 640) return saved;
      } catch {}
    }
    return 360;
  });
  const [isResizingSplit, setIsResizingSplit] = useState<boolean>(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  const handleSplitPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isFullscreen || !showTranscriptPanel) return;
      e.preventDefault();
      e.stopPropagation();
      const containerEl = splitContainerRef.current;
      if (!containerEl) return;

      setIsResizingSplit(true);
      let latestRatio = splitMediaRatio;
      let latestWidth = splitPanelWidth;

      const onPointerMove = (moveEvent: PointerEvent) => {
        const rect = containerEl.getBoundingClientRect();
        if (rect.height <= 0 || rect.width <= 0) return;

        if (isHorizontalSplit) {
          const isRtl = window.getComputedStyle(containerEl).direction === "rtl";
          const rawPanelWidth = isRtl
            ? moveEvent.clientX - rect.left
            : rect.right - moveEvent.clientX;
          const maxAllowed = Math.max(260, Math.min(640, Math.round(rect.width * 0.65)));
          const clampedWidth = Math.round(Math.max(240, Math.min(maxAllowed, rawPanelWidth)));
          latestWidth = clampedWidth;
          setSplitPanelWidth(clampedWidth);
        } else {
          const rawRatio = ((moveEvent.clientY - rect.top) / rect.height) * 100;
          const clampedRatio = Math.round(Math.max(20, Math.min(76, rawRatio)) * 10) / 10;
          latestRatio = clampedRatio;
          setSplitMediaRatio(clampedRatio);
        }
      };

      const onPointerUp = () => {
        setIsResizingSplit(false);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);
        try {
          if (isHorizontalSplit) {
            localStorage.setItem("media_player_split_horizontal_width", String(latestWidth));
          } else {
            localStorage.setItem("media_player_split_vertical_ratio", String(latestRatio));
          }
        } catch {}
      };

      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    },
    [isFullscreen, showTranscriptPanel, isHorizontalSplit, splitMediaRatio, splitPanelWidth]
  );

  const handleResetSplitSize = useCallback(() => {
    if (isHorizontalSplit) {
      setSplitPanelWidth(360);
      try {
        localStorage.setItem("media_player_split_horizontal_width", "360");
      } catch {}
    } else {
      setSplitMediaRatio(46);
      try {
        localStorage.setItem("media_player_split_vertical_ratio", "46");
      } catch {}
    }
  }, [isHorizontalSplit]);

  // 4th Theme (sky_workspace) independent resizable ratios: Video ↕ Transcript & Media+Transcript ↔ AI Assistant
  const [wsChatWidthRatio, setWsChatWidthRatio] = useState<number>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = parseFloat(localStorage.getItem("media_player_ws_chat_width_ratio") || "");
        if (!Number.isNaN(saved) && saved >= 24 && saved <= 58) return saved;
      } catch {}
    }
    return 38;
  });
  const [wsVideoHeightRatio, setWsVideoHeightRatio] = useState<number>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = parseFloat(localStorage.getItem("media_player_ws_video_height_ratio") || "");
        if (!Number.isNaN(saved) && saved >= 22 && saved <= 72) return saved;
      } catch {}
    }
    return 46;
  });
  const [wsActiveResize, setWsActiveResize] = useState<"chat" | "video" | null>(null);

  const handleWsChatResizeDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isFullscreen) return;
      e.preventDefault();
      e.stopPropagation();
      const containerEl = splitContainerRef.current;
      if (!containerEl) return;

      setWsActiveResize("chat");
      let latestRatio = wsChatWidthRatio;

      const onPointerMove = (moveEvent: PointerEvent) => {
        const rect = containerEl.getBoundingClientRect();
        if (rect.width <= 0) return;
        const isRtl = window.getComputedStyle(containerEl).direction === "rtl";
        const chatPx = isRtl
          ? moveEvent.clientX - rect.left
          : rect.right - moveEvent.clientX;
        const rawRatio = (chatPx / rect.width) * 100;
        const clamped = Math.round(Math.max(24, Math.min(58, rawRatio)) * 10) / 10;
        latestRatio = clamped;
        setWsChatWidthRatio(clamped);
      };

      const onPointerUp = () => {
        setWsActiveResize(null);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);
        try {
          localStorage.setItem("media_player_ws_chat_width_ratio", String(latestRatio));
        } catch {}
      };

      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    },
    [isFullscreen, wsChatWidthRatio]
  );

  const handleWsVideoResizeDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (isFullscreen) return;
      e.preventDefault();
      e.stopPropagation();
      const containerEl = splitContainerRef.current;
      if (!containerEl) return;

      setWsActiveResize("video");
      let latestRatio = wsVideoHeightRatio;

      const onPointerMove = (moveEvent: PointerEvent) => {
        const rect = containerEl.getBoundingClientRect();
        if (rect.height <= 0) return;
        const rawRatio = ((moveEvent.clientY - rect.top) / rect.height) * 100;
        const clamped = Math.round(Math.max(22, Math.min(72, rawRatio)) * 10) / 10;
        latestRatio = clamped;
        setWsVideoHeightRatio(clamped);
      };

      const onPointerUp = () => {
        setWsActiveResize(null);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("pointerup", onPointerUp);
        window.removeEventListener("pointercancel", onPointerUp);
        try {
          localStorage.setItem("media_player_ws_video_height_ratio", String(latestRatio));
        } catch {}
      };

      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    },
    [isFullscreen, wsVideoHeightRatio]
  );

  const handleResetWsChatWidth = useCallback(() => {
    setWsChatWidthRatio(38);
    try {
      localStorage.setItem("media_player_ws_chat_width_ratio", "38");
    } catch {}
  }, []);

  const handleResetWsVideoHeight = useCallback(() => {
    setWsVideoHeightRatio(46);
    try {
      localStorage.setItem("media_player_ws_video_height_ratio", "46");
    } catch {}
  }, []);

  // Mandatory horizontal mode whenever in fullscreen on portrait viewport (unless user manually cycles to 0deg vertical)
  const shouldRotateLandscape =
    isFullscreen && isPortraitViewport && forceLandscapeInPortrait && landscapeRotationAngle !== 0;

  // Immersive Theater Mode (Video huge, minimal bottom controls, side drawer for scrolling cues with toggle)
  const [isImmersiveMode, setIsImmersiveMode] = useState<boolean>(() => Boolean(initialPendingBookFileRef.current));
  const [showImmersiveSideDrawer, setShowImmersiveSideDrawer] = useState<boolean>(true);

  // Gemini Subtitle Translation state
  const [isTranslatingTrack, setIsTranslatingTrack] = useState<boolean>(false);
  const [showTranslateModal, setShowTranslateModal] = useState<boolean>(false);
  const [translateTargetLang, setTranslateTargetLang] = useState<string>("ar");
  const [translateCustomPrompt, setTranslateCustomPrompt] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("media_translate_custom_prompt") || "";
    }
    return "";
  });

  // Shared Server Characters & AI Speaker Classification State
  const [characters, setCharacters] = useState<MediaCharacter[]>([]);
  const [showCharacterClassifierModal, setShowCharacterClassifierModal] = useState<boolean>(false);
  const [cueCharacterPickerCue, setCueCharacterPickerCue] = useState<SubtitleCue | null>(null);
  const [cueCharPickerSearch, setCueCharPickerSearch] = useState<string>("");
  const [cachedBooksTick, setCachedBooksTick] = useState<number>(0);
  const [isUpdatingCueCharacter, setIsUpdatingCueCharacter] = useState<boolean>(false);
  const [characterDisplayStyle, setCharacterDisplayStyle] = useState<CharacterDisplayStyleId>(() =>
    loadTempCharacterDisplayStyle()
  );
  const [hiddenCharactersMediaIds, setHiddenCharactersMediaIds] = useState<Record<string, boolean>>(() => {
    if (typeof window === "undefined") return {};
    try {
      const saved = localStorage.getItem("media_player_hidden_chars_by_file");
      const parsed = saved ? JSON.parse(saved) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  });

  const isCharactersHiddenForCurrentFile = Boolean(
    currentFile?.id && hiddenCharactersMediaIds[currentFile.id]
  );

  const hasClassifiedCharactersInClip = useMemo(() => {
    if (!currentFile?.subtitles) return false;
    return currentFile.subtitles.some((t) =>
      Array.isArray(t.cues) && t.cues.some((c) => Boolean(c.characterId || c.characterName))
    );
  }, [currentFile]);

  const handleSelectCharacterDisplayStyle = (styleId: CharacterDisplayStyleId) => {
    setCharacterDisplayStyle(styleId);
    saveTempCharacterDisplayStyle(styleId);
    const meta = CHARACTER_DISPLAY_STYLES.find((s) => s.id === styleId);
    triggerHud(meta ? `الشكل ${meta.num}: ${meta.title}` : "تم تغيير شكل العرض", "🎨");
  };

  const handleToggleCharactersHiddenForCurrentFile = () => {
    if (!currentFile?.id) return;
    const fileId = currentFile.id;
    const nextHidden = !hiddenCharactersMediaIds[fileId];
    setHiddenCharactersMediaIds((prev) => {
      const next = { ...prev };
      if (nextHidden) next[fileId] = true;
      else delete next[fileId];
      try {
        localStorage.setItem("media_player_hidden_chars_by_file", JSON.stringify(next));
      } catch {}
      return next;
    });
    triggerHud(
      nextHidden ? "تم إطفاء عرض الشخصيات في هذا المقطع" : "تم تشغيل عرض الشخصيات",
      nextHidden ? "🙈" : "🎭"
    );
  };

  const handleClearCharactersFromCurrentClip = async () => {
    if (!currentFile) return;
    try {
      const res = await apiFetch(
        `/api/media/${encodeURIComponent(currentFile.id)}/clear-characters`,
        { method: "POST" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "فشل إلغاء الشخصيات من المقطع");
      }

      const stripCue = (c: SubtitleCue): SubtitleCue => {
        const copy = { ...c };
        delete copy.characterId;
        delete copy.characterName;
        delete copy.characterAvatarUrl;
        return copy;
      };

      setCurrentFile((prev) => {
        if (!prev || prev.id !== currentFile.id) return prev;
        const nextSubs = (prev.subtitles || []).map((t) => ({
          ...t,
          cues: (t.cues || []).map(stripCue)
        }));
        if (prev.bookContext || prev.id.startsWith("book-media-")) {
          syncBookMediaSubtitlesInCache(prev.id, nextSubs, {
            primaryTrackId: prev.primaryTrackId,
            secondaryTrackId: prev.secondaryTrackId,
            showDualSubtitles: prev.showDualSubtitles
          });
        }
        return { ...prev, subtitles: nextSubs };
      });
      setFiles((prev) =>
        prev.map((f) =>
          f.id === currentFile.id
            ? {
                ...f,
                subtitles: (f.subtitles || []).map((t) => ({
                  ...t,
                  cues: (t.cues || []).map(stripCue)
                }))
              }
            : f
        )
      );
      setSuccessMsg("تم إلغاء الشخصيات من هذا المقطع بنجاح");
      triggerHud("تم إلغاء الشخصيات من المقطع ✓", "🗑️");
    } catch (err: any) {
      setErrorMsg(err?.message || "حدث خطأ أثناء إلغاء الشخصيات");
    }
  };

  // Subtitle Modals
  const [showSubtitleUploadModal, setShowSubtitleUploadModal] = useState<boolean>(false);
  const [showGradioModal, setShowGradioModal] = useState<boolean>(false);
  const [gradioInitialMode, setGradioInitialMode] = useState<"youtube" | "current" | "upload" | undefined>(undefined);
  const [subtitleUploadMode, setSubtitleUploadMode] = useState<"file" | "paste" | "ai" | "gradio">("gradio");
  const [pastedSubtitleText, setPastedSubtitleText] = useState<string>("");
  const [subtitleTrackLabel, setSubtitleTrackLabel] = useState<string>("");
  const [aiSubtitleLang, setAiSubtitleLang] = useState<string>("ar");
  const [aiPromptHint, setAiPromptHint] = useState<string>("");
  const [isAiGenerating, setIsAiGenerating] = useState<boolean>(false);

  // Selected AI Model (Same models as in AI Corrector / قسم صحح)
  const [selectedAiModel, setSelectedAiModel] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return (
        localStorage.getItem("media_player_selected_ai_model") ||
        localStorage.getItem("ai_corrector_selected_model") ||
        "gemini-3.6-flash"
      );
    }
    return "gemini-3.6-flash";
  });

  const handleSelectAiModel = (m: string) => {
    setSelectedAiModel(m);
    try {
      localStorage.setItem("media_player_selected_ai_model", m);
    } catch (e) {
      console.error("Failed to save AI model preference:", e);
    }
  };

  // Subtitle Custom Styling States (Separate independent profiles for Normal/Compact vs Fullscreen)
  const [primarySubStyle, setPrimarySubStyle] = useState<SubtitleTrackStyleConfig>(() => {
    try {
      const saved = localStorage.getItem("media_player_sub_primary_style");
      return saved ? { ...DEFAULT_PRIMARY_STYLE, ...JSON.parse(saved) } : DEFAULT_PRIMARY_STYLE;
    } catch {
      return DEFAULT_PRIMARY_STYLE;
    }
  });

  const [secondarySubStyle, setSecondarySubStyle] = useState<SubtitleTrackStyleConfig>(() => {
    try {
      const saved = localStorage.getItem("media_player_sub_secondary_style");
      return saved ? { ...DEFAULT_SECONDARY_STYLE, ...JSON.parse(saved) } : DEFAULT_SECONDARY_STYLE;
    } catch {
      return DEFAULT_SECONDARY_STYLE;
    }
  });

  const [primarySubStyleFs, setPrimarySubStyleFs] = useState<SubtitleTrackStyleConfig>(() => {
    try {
      const saved = localStorage.getItem("media_player_sub_primary_fs_style");
      return saved ? { ...DEFAULT_PRIMARY_FULLSCREEN_STYLE, ...JSON.parse(saved) } : DEFAULT_PRIMARY_FULLSCREEN_STYLE;
    } catch {
      return DEFAULT_PRIMARY_FULLSCREEN_STYLE;
    }
  });

  const [secondarySubStyleFs, setSecondarySubStyleFs] = useState<SubtitleTrackStyleConfig>(() => {
    try {
      const saved = localStorage.getItem("media_player_sub_secondary_fs_style");
      return saved ? { ...DEFAULT_SECONDARY_FULLSCREEN_STYLE, ...JSON.parse(saved) } : DEFAULT_SECONDARY_FULLSCREEN_STYLE;
    } catch {
      return DEFAULT_SECONDARY_FULLSCREEN_STYLE;
    }
  });

  const [showSubtitleStyleModal, setShowSubtitleStyleModal] = useState<boolean>(false);
  const [showFullscreenAssistant, setShowFullscreenAssistant] = useState<boolean>(false);
  const showFullscreenAssistantRef = useRef<boolean>(false);
  showFullscreenAssistantRef.current = showFullscreenAssistant;
  const fullscreenAssistantDrawerRef = useRef<HTMLElement>(null);
  const [fullscreenChatSide, setFullscreenChatSide] = useState<"left" | "right">(() => {
    try {
      const saved = localStorage.getItem("media_player_fullscreen_chat_side");
      if (saved === "left" || saved === "right") return saved;
    } catch {}
    return "left";
  });
  const handleChangeFullscreenChatSide = (side: "left" | "right") => {
    setFullscreenChatSide(side);
    try {
      localStorage.setItem("media_player_fullscreen_chat_side", side);
    } catch {}
  };
  const [showSubtitleOptionsModal, setShowSubtitleOptionsModal] = useState<boolean>(false);
  const [activeStyleTab, setActiveStyleTab] = useState<"primary" | "secondary" | "both">("primary");

  const openStyleInSidebar = (source: "gradio" | "upload" | "options" | null = null) => {
    if (source === "gradio") setShowGradioModal(false);
    if (source === "upload") setShowSubtitleUploadModal(false);
    if (source === "options") setShowSubtitleOptionsModal(false);
    setShowSubtitleStyleModal(true);
  };

  const openSubtitlesInSidebar = (source: "gradio" | "upload" | "style" | null = null) => {
    if (source === "gradio") setShowGradioModal(false);
    if (source === "upload") setShowSubtitleUploadModal(false);
    if (source === "style") setShowSubtitleStyleModal(false);
    setShowSubtitleOptionsModal(false);
    setShowTranscriptPanel(true);
    setSidePanelView("subtitles");
  };

  // Save normal/compact subtitle styles to localStorage whenever modified
  const updatePrimarySubStyle = (updater: Partial<SubtitleTrackStyleConfig> | ((prev: SubtitleTrackStyleConfig) => SubtitleTrackStyleConfig)) => {
    setPrimarySubStyle((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      try {
        localStorage.setItem("media_player_sub_primary_style", JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  const updateSecondarySubStyle = (updater: Partial<SubtitleTrackStyleConfig> | ((prev: SubtitleTrackStyleConfig) => SubtitleTrackStyleConfig)) => {
    setSecondarySubStyle((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      try {
        localStorage.setItem("media_player_sub_secondary_style", JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  const updateBothSubStyles = (updater: Partial<SubtitleTrackStyleConfig>) => {
    updatePrimarySubStyle(updater);
    updateSecondarySubStyle(updater);
  };

  // Save fullscreen subtitle styles to localStorage whenever modified
  const updatePrimarySubStyleFs = (updater: Partial<SubtitleTrackStyleConfig> | ((prev: SubtitleTrackStyleConfig) => SubtitleTrackStyleConfig)) => {
    setPrimarySubStyleFs((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      try {
        localStorage.setItem("media_player_sub_primary_fs_style", JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  const updateSecondarySubStyleFs = (updater: Partial<SubtitleTrackStyleConfig> | ((prev: SubtitleTrackStyleConfig) => SubtitleTrackStyleConfig)) => {
    setSecondarySubStyleFs((prev) => {
      const next = typeof updater === "function" ? updater(prev) : { ...prev, ...updater };
      try {
        localStorage.setItem("media_player_sub_secondary_fs_style", JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
      return next;
    });
  };

  const updateBothSubStylesFs = (updater: Partial<SubtitleTrackStyleConfig>) => {
    updatePrimarySubStyleFs(updater);
    updateSecondarySubStyleFs(updater);
  };

  const activePrimarySubStyle = isFullscreen ? primarySubStyleFs : primarySubStyle;
  const activeSecondarySubStyle = isFullscreen ? secondarySubStyleFs : secondarySubStyle;

  // Subtitle Selection Preferences per file (persisted in localStorage and synced to Server)
  const getSavedSubtitlePreferences = (fileId: string): { primaryId: string | null; secondaryId: string | null } => {
    try {
      const saved = localStorage.getItem(`media_player_sub_tracks_${fileId}`);
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.error("Failed to load subtitle preferences:", e);
    }
    return { primaryId: null, secondaryId: null };
  };

  const saveSubtitlePreferences = (fileId: string, primaryId: string | null, secondaryId: string | null) => {
    try {
      localStorage.setItem(
        `media_player_sub_tracks_${fileId}`,
        JSON.stringify({ primaryId, secondaryId })
      );
    } catch (e) {
      console.error("Failed to save subtitle preferences:", e);
    }
  };

  const saveSubtitlePreferencesToServer = async (
    fileId: string,
    primaryId: string | null,
    secondaryId: string | null,
    showDual?: boolean
  ) => {
    try {
      const isBookMedia = Boolean(
        currentFileRef.current?.bookContext || fileId.startsWith("book-media-")
      );
      await apiFetch(`/api/media/${encodeURIComponent(fileId)}/subtitle-preferences`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primaryTrackId: primaryId,
          secondaryTrackId: secondaryId,
          showDualSubtitles: showDual !== undefined ? showDual : showDualSubtitles,
          isBookMedia
        })
      });
    } catch (e) {
      console.error("Failed to sync subtitle preferences with server:", e);
    }
  };

  // Helper setters for TRACK BINDING (persisted per file in localStorage and Server)
  const handleSelectPrimaryTrack = (trackId: string | null) => {
    activeTrackIdRef.current = trackId;
    setActiveTrackId(trackId);
    let nextSecondary = secondaryTrackIdRef.current;
    if (trackId && trackId === nextSecondary) {
      nextSecondary = null;
      secondaryTrackIdRef.current = null;
      setSecondaryTrackId(null);
    }
    const vis = normalizeSubtitleVisibility(
      Boolean(trackId),
      Boolean(nextSecondary) && showDualSubtitlesRef.current,
      Boolean(trackId),
      Boolean(nextSecondary)
    );
    showPrimarySubtitleRef.current = vis.primaryOn;
    showDualSubtitlesRef.current = vis.secondaryOn;
    showSubtitlesOverlayRef.current = vis.overlayOn;
    isSub1ActiveRef.current = vis.primaryOn;
    isSub2ActiveRef.current = vis.secondaryOn;
    setShowPrimarySubtitle(vis.primaryOn);
    setShowDualSubtitles(vis.secondaryOn);
    setShowSubtitlesOverlay(vis.overlayOn);
    if (vis.primaryOn) triggerSubtitlePreview(3200);
    try {
      localStorage.setItem("media_player_show_primary_subtitle", JSON.stringify(vis.primaryOn));
      localStorage.setItem("media_player_show_dual_subtitles", JSON.stringify(vis.secondaryOn));
      localStorage.setItem("media_player_show_subtitles_overlay", JSON.stringify(vis.overlayOn));
    } catch (e) {}
    if (currentFile) {
      saveSubtitlePreferences(currentFile.id, trackId, nextSecondary);
      saveSubtitlePreferencesToServer(currentFile.id, trackId, nextSecondary, Boolean(nextSecondary));
      setCurrentFile((prev) => prev ? { ...prev, primaryTrackId: trackId || undefined, secondaryTrackId: nextSecondary || undefined } : null);
      setFiles((prev) => prev.map((f) => f.id === currentFile.id ? { ...f, primaryTrackId: trackId || undefined, secondaryTrackId: nextSecondary || undefined } : f));
    }
  };

  const handleSelectSecondaryTrack = (trackId: string | null) => {
    secondaryTrackIdRef.current = trackId;
    setSecondaryTrackId(trackId);
    let nextPrimary = activeTrackIdRef.current;
    if (trackId && trackId === nextPrimary) {
      nextPrimary = null;
      activeTrackIdRef.current = null;
      setActiveTrackId(null);
    }
    const shouldShowDual = Boolean(trackId);
    const vis = normalizeSubtitleVisibility(
      Boolean(nextPrimary) && showPrimarySubtitleRef.current,
      shouldShowDual,
      Boolean(nextPrimary),
      Boolean(trackId)
    );
    showPrimarySubtitleRef.current = vis.primaryOn;
    showDualSubtitlesRef.current = vis.secondaryOn;
    showSubtitlesOverlayRef.current = vis.overlayOn;
    isSub1ActiveRef.current = vis.primaryOn;
    isSub2ActiveRef.current = vis.secondaryOn;
    setShowPrimarySubtitle(vis.primaryOn);
    setShowDualSubtitles(vis.secondaryOn);
    setShowSubtitlesOverlay(vis.overlayOn);
    if (vis.secondaryOn) triggerSubtitlePreview(3200);
    try {
      localStorage.setItem("media_player_show_primary_subtitle", JSON.stringify(vis.primaryOn));
      localStorage.setItem("media_player_show_dual_subtitles", JSON.stringify(vis.secondaryOn));
      localStorage.setItem("media_player_show_subtitles_overlay", JSON.stringify(vis.overlayOn));
    } catch (e) {}
    if (currentFile) {
      saveSubtitlePreferences(currentFile.id, nextPrimary, trackId);
      saveSubtitlePreferencesToServer(currentFile.id, nextPrimary, trackId, shouldShowDual);
      setCurrentFile((prev) => prev ? { ...prev, primaryTrackId: nextPrimary || undefined, secondaryTrackId: trackId || undefined, showDualSubtitles: shouldShowDual } : null);
      setFiles((prev) => prev.map((f) => f.id === currentFile.id ? { ...f, primaryTrackId: nextPrimary || undefined, secondaryTrackId: trackId || undefined, showDualSubtitles: shouldShowDual } : f));
    }
  };

  // Display-only toggle for secondary subtitle visibility (does NOT alter bound tracks or server state)
  const handleToggleDualSubtitles = () => {
    const res = runSubtitleVisibilityAction("toggle_secondary");
    if (res.secondaryOn) triggerSubtitlePreview(3200);
  };

  const handleSwapTracks = () => {
    if (!activeTrackId && !secondaryTrackId) return;
    const newPrimary = secondaryTrackId;
    const newSecondary = activeTrackId;
    activeTrackIdRef.current = newPrimary;
    secondaryTrackIdRef.current = newSecondary;
    setActiveTrackId(newPrimary);
    setSecondaryTrackId(newSecondary);
    const vis = normalizeSubtitleVisibility(
      Boolean(newPrimary) && showDualSubtitlesRef.current,
      Boolean(newSecondary) && showPrimarySubtitleRef.current,
      Boolean(newPrimary),
      Boolean(newSecondary)
    );
    showPrimarySubtitleRef.current = vis.primaryOn;
    showDualSubtitlesRef.current = vis.secondaryOn;
    showSubtitlesOverlayRef.current = vis.overlayOn;
    isSub1ActiveRef.current = vis.primaryOn;
    isSub2ActiveRef.current = vis.secondaryOn;
    setShowPrimarySubtitle(vis.primaryOn);
    setShowDualSubtitles(vis.secondaryOn);
    setShowSubtitlesOverlay(vis.overlayOn);
    try {
      localStorage.setItem("media_player_show_primary_subtitle", JSON.stringify(vis.primaryOn));
      localStorage.setItem("media_player_show_dual_subtitles", JSON.stringify(vis.secondaryOn));
      localStorage.setItem("media_player_show_subtitles_overlay", JSON.stringify(vis.overlayOn));
    } catch (e) {}
    if (vis.overlayOn) triggerSubtitlePreview(3200);
    if (currentFile) {
      saveSubtitlePreferences(currentFile.id, newPrimary, newSecondary);
      saveSubtitlePreferencesToServer(currentFile.id, newPrimary, newSecondary, vis.secondaryOn);
      setCurrentFile((prev) => prev ? { ...prev, primaryTrackId: newPrimary || undefined, secondaryTrackId: newSecondary || undefined } : null);
      setFiles((prev) => prev.map((f) => f.id === currentFile.id ? { ...f, primaryTrackId: newPrimary || undefined, secondaryTrackId: newSecondary || undefined } : f));
      triggerHud("تم تبديل مسارات الترجمة (1 ⇄ 2)", "🔄");
    }
  };

  const handleToggleSubtitlesOverlay = () => {
    const res = runSubtitleVisibilityAction("toggle_overlay");
    if (res.overlayOn) triggerSubtitlePreview(3200);
  };
  const [bufferedPercent, setBufferedPercent] = useState<number>(0);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const isScrubbingRef = useRef<boolean>(false);
  const scrubRafRef = useRef<number | null>(null);
  const pendingScrubTimeRef = useRef<number | null>(null);
  const [hoverPosition, setHoverPosition] = useState<number | null>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverCueText, setHoverCueText] = useState<string | null>(null);
  const fadeTimeoutRef = useRef<number | null>(null);
  const wasPlayingBeforeScrubRef = useRef<boolean>(false);

  // Pro Navigation Shortcuts & Sentence Replay States
  const singleSentencePlaybackEndRef = useRef<number | null>(null);
  const singleSentenceFloorRef = useRef<number>(0);
  const singleSentenceCueLockRef = useRef<string | null>(null);
  const [singleSentenceCueLockId, setSingleSentenceCueLockId] = useState<string | null>(null);
  const segmentStopRafRef = useRef<number | null>(null);
  const lastJumpedCueRef = useRef<{ id: string; idx: number; startTime: number; endTime: number; jumpedAt: number } | null>(null);
  const [pinnedCueInfo, setPinnedCueInfo] = useState<{ id: string; idx: number; startTime: number; endTime: number; jumpedAt: number } | null>(null);
  const [hudToast, setHudToast] = useState<{ text: string; sub?: string } | null>(null);
  const hudTimerRef = useRef<number | null>(null);

  const lockSingleSentenceCue = useCallback((cueId: string | null) => {
    singleSentenceCueLockRef.current = cueId;
    setSingleSentenceCueLockId(cueId);
  }, []);

  useEffect(() => {
    if (segmentStopRafRef.current !== null) {
      cancelAnimationFrame(segmentStopRafRef.current);
      segmentStopRafRef.current = null;
    }
    singleSentencePlaybackEndRef.current = null;
    singleSentenceFloorRef.current = 0;
    singleSentenceCueLockRef.current = null;
    setSingleSentenceCueLockId(null);
    return () => {
      if (segmentStopRafRef.current !== null) {
        cancelAnimationFrame(segmentStopRafRef.current);
        segmentStopRafRef.current = null;
      }
    };
  }, [currentFile?.id]);

  // Floating Samsung One UI-style Horizontal Volume Slider Bar State
  const [showSamsungVolumeBar, setShowSamsungVolumeBar] = useState<boolean>(false);
  const samsungVolumeTimerRef = useRef<number | null>(null);

  const triggerSamsungVolumeBar = useCallback(() => {
    if (unifiedPillTimerRef.current) {
      window.clearTimeout(unifiedPillTimerRef.current);
      unifiedPillTimerRef.current = null;
    }
    setUnifiedPillNotice(null);
    if (samsungVolumeTimerRef.current) {
      window.clearTimeout(samsungVolumeTimerRef.current);
    }
    setShowSamsungVolumeBar(true);
    samsungVolumeTimerRef.current = window.setTimeout(() => {
      setShowSamsungVolumeBar(false);
    }, 2400);
  }, []);

  const triggerHud = useCallback((text: string, sub?: string) => {
    if (hudTimerRef.current) {
      window.clearTimeout(hudTimerRef.current);
    }
    setHudToast({ text, sub });
    hudTimerRef.current = window.setTimeout(() => {
      setHudToast(null);
    }, 950);
  }, []);

  const handleCycleOrientation = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (landscapeRotationAngle === 90) {
      setLandscapeRotationAngle(270);
      setForceLandscapeInPortrait(true);
      triggerHud("أفقي معكوس 180° 🔄", "اتجاه الفيديو");
    } else if (landscapeRotationAngle === 270) {
      setLandscapeRotationAngle(0);
      setForceLandscapeInPortrait(false);
      triggerHud("الوضع الرأسي 📱", "اتجاه الفيديو");
    } else {
      setLandscapeRotationAngle(90);
      setForceLandscapeInPortrait(true);
      triggerHud("الوضع الأفقي الإجباري 🖥️", "اتجاه الفيديو");
    }
  }, [landscapeRotationAngle, triggerHud]);

  // Real-time Gesture Subtitle Preview State & Trigger
  const [showSwipeSubtitlePreview, setShowSwipeSubtitlePreview] = useState<boolean>(false);
  const swipeSubtitlePreviewTimerRef = useRef<number | null>(null);

  const triggerSubtitlePreview = useCallback((durationMs: number = 3200) => {
    if (swipeSubtitlePreviewTimerRef.current) {
      window.clearTimeout(swipeSubtitlePreviewTimerRef.current);
    }
    setShowSwipeSubtitlePreview(true);
    swipeSubtitlePreviewTimerRef.current = window.setTimeout(() => {
      setShowSwipeSubtitlePreview(false);
      swipeSubtitlePreviewTimerRef.current = null;
    }, durationMs);
  }, []);

  // Unified Floating Pill Notice (Subtitles circles, Previous/Next sentence, Volume meter, Seek +/-s, Play/Pause)
  const [unifiedPillNotice, setUnifiedPillNotice] = useState<UnifiedPillNotice | null>(null);
  const unifiedPillTimerRef = useRef<number | null>(null);

  const triggerUnifiedNotice = useCallback((notice: UnifiedPillNotice, durationMs: number = 2200) => {
    if (samsungVolumeTimerRef.current) {
      window.clearTimeout(samsungVolumeTimerRef.current);
      samsungVolumeTimerRef.current = null;
    }
    setShowSamsungVolumeBar(false);
    if (unifiedPillTimerRef.current) {
      window.clearTimeout(unifiedPillTimerRef.current);
      unifiedPillTimerRef.current = null;
    }
    setUnifiedPillNotice(notice);
    unifiedPillTimerRef.current = window.setTimeout(() => {
      setUnifiedPillNotice(null);
      unifiedPillTimerRef.current = null;
    }, durationMs);
  }, []);

  const triggerSubtitleCirclesNotice = useCallback((durationMs: number = 3000) => {
    triggerUnifiedNotice({ type: "subtitles" }, durationMs);
  }, [triggerUnifiedNotice]);

  // YouTube-style Gesture Overlay, Multi-Tap & Swipe Engine States
  const [activeGesture, setActiveGesture] = useState<ActiveGestureOverlay | null>(null);
  const gestureTimerRef = useRef<number | null>(null);
  const tapTrackerRef = useRef<{
    count: number;
    side: "left" | "right" | "center" | "top-left-exit";
    timer: number | null;
    lastTime: number;
  } | null>(null);
  const pointerStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    isPotentialSwipe: boolean;
  } | null>(null);

  const triggerVisualFeedback = useCallback((gesture: Omit<ActiveGestureOverlay, "id">, durationMs: number = 380) => {
    if (gestureTimerRef.current) {
      window.clearTimeout(gestureTimerRef.current);
    }
    const id = Date.now();
    setActiveGesture({ ...gesture, id });
    gestureTimerRef.current = window.setTimeout(() => {
      setActiveGesture(null);
    }, durationMs);
  }, []);

  // Active screen mode: File Manager (default) vs Active Player
  const [isPlayerOpen, setIsPlayerOpen] = useState<boolean>(() => Boolean(initialPendingBookFileRef.current));

  // Folders State (Synchronized with Server - Public for everyone)
  const [folders, setFolders] = useState<MediaFolder[]>(() => {
    try {
      const uId = currentUser?.id || "public";
      const key = `media_player_folders_${uId}`;
      const saved = localStorage.getItem(key) || localStorage.getItem("media_player_folders");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);

  // File to Folder mapping (fileId -> folderId) (Synchronized with Server - Public for everyone)
  const [fileFolderMap, setFileFolderMap] = useState<Record<string, string>>(() => {
    try {
      const uId = currentUser?.id || "public";
      const key = `media_file_folder_map_${uId}`;
      const saved = localStorage.getItem(key) || localStorage.getItem("media_file_folder_map");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Save folders & map to localStorage
  useEffect(() => {
    try {
      const uId = currentUser?.id || "public";
      localStorage.setItem(`media_player_folders_${uId}`, JSON.stringify(folders));
      localStorage.setItem("media_player_folders", JSON.stringify(folders));
    } catch (e) {
      console.error(e);
    }
  }, [folders, currentUser?.id]);

  useEffect(() => {
    try {
      const uId = currentUser?.id || "public";
      localStorage.setItem(`media_file_folder_map_${uId}`, JSON.stringify(fileFolderMap));
      localStorage.setItem("media_file_folder_map", JSON.stringify(fileFolderMap));
    } catch (e) {
      console.error(e);
    }
  }, [fileFolderMap, currentUser?.id]);

  // Folder Modal states
  const [showFolderModal, setShowFolderModal] = useState<boolean>(false);
  const [folderModalMode, setFolderModalMode] = useState<"create" | "edit">("create");
  const [folderNameInput, setFolderNameInput] = useState<string>("");
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);

  // Move file modal state
  const [movingFile, setMovingFile] = useState<MediaFile | null>(null);

  // Edit / Add Cue Modal
  const [editingCue, setEditingCue] = useState<SubtitleCue | null>(null);
  const [syncWithSecondaryTrack, setSyncWithSecondaryTrack] = useState<boolean>(true);
  const originalCueTimesRef = useRef<{ id: string; startTime: number; endTime: number; text: string } | null>(null);
  const [copiedTranscript, setCopiedTranscript] = useState<boolean>(false);

  // Filters and UI states
  const [filterType, setFilterType] = useState<"all" | "video" | "audio">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("list");
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Editing file title
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitleText, setEditTitleText] = useState<string>("");

  // Refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const subtitleFileInputRef = useRef<HTMLInputElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const controlsBarRef = useRef<HTMLDivElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);
  const activeCueRef = useRef<HTMLDivElement | null>(null);
  const transcriptScrollAnimRef = useRef<number | null>(null);
  const transcriptResumeTimerRef = useRef<number | null>(null);
  const isTranscriptHoveredRef = useRef<boolean>(false);
  const transcriptPauseUntilRef = useRef<number>(0);
  const transcriptCueClickPauseUntilRef = useRef<number>(0);
  const forceNextTranscriptScrollRef = useRef<boolean>(false);
  const [showJumpToActiveCue, setShowJumpToActiveCue] = useState<boolean>(false);
  const audioBgInputRef = useRef<HTMLInputElement | null>(null);

  // Per-audio stage background image (50% opacity) + right-click context menu
  const [audioBgMap, setAudioBgMap] = useState<Record<string, string>>({});
  const [audioStageContextMenu, setAudioStageContextMenu] = useState<{ x: number; y: number } | null>(null);

  // Dynamic measurement of controls bar height in fullscreen/immersive modes
  const [controlsBarHeight, setControlsBarHeight] = useState<number>(108);

  useEffect(() => {
    const el = controlsBarRef.current;
    if (!el) return;

    const measure = () => {
      if (controlsBarRef.current) {
        const el = controlsBarRef.current;
        // In rotated landscape mode (90° / 270°), getBoundingClientRect swaps width and height,
        // which was returning 700px-900px (the entire screen width!) and pushing subtitles off-screen.
        // offsetHeight/clientHeight gives the true unrotated height of the controls bar (around 80-100px).
        const h = el.offsetHeight || el.clientHeight || 0;
        if (h > 0 && h < 220) {
          setControlsBarHeight(h);
        } else {
          setControlsBarHeight(92);
        }
      }
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener("resize", measure);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [isFullscreen, showFullscreenControls]);

  // Synchronized state refs to prevent stale closure race conditions during swipe gestures
  const showSubtitlesOverlayRef = useRef(showSubtitlesOverlay);
  const showPrimarySubtitleRef = useRef(showPrimarySubtitle);
  const showDualSubtitlesRef = useRef(showDualSubtitles);
  const activeTrackIdRef = useRef(activeTrackId);
  const secondaryTrackIdRef = useRef(secondaryTrackId);
  const currentFileRef = useRef(currentFile);
  const isSub1ActiveRef = useRef(false);
  const isSub2ActiveRef = useRef(false);
  const lastInitializedFileIdRef = useRef<string | null>(null);

  useEffect(() => {
    showSubtitlesOverlayRef.current = showSubtitlesOverlay;
  }, [showSubtitlesOverlay]);

  useEffect(() => {
    showPrimarySubtitleRef.current = showPrimarySubtitle;
  }, [showPrimarySubtitle]);

  useEffect(() => {
    showDualSubtitlesRef.current = showDualSubtitles;
  }, [showDualSubtitles]);

  useEffect(() => {
    activeTrackIdRef.current = activeTrackId;
  }, [activeTrackId]);

  useEffect(() => {
    secondaryTrackIdRef.current = secondaryTrackId;
  }, [secondaryTrackId]);

  // Atomic helper: updates ALL visibility refs synchronously first, then React state & local display flags.
  // Never writes track IDs or modifies server preferences.
  const commitSubtitleVisibility = useCallback(
    (
      rawPrimary: boolean,
      rawSecondary: boolean,
      overrideBindings?: { hasPrimary: boolean; hasSecondary: boolean }
    ) => {
      const subs = currentFileRef.current?.subtitles || [];
      const hasPrimary =
        overrideBindings !== undefined
          ? overrideBindings.hasPrimary
          : Boolean(activeTrackIdRef.current && subs.some((t) => t.id === activeTrackIdRef.current));
      const hasSecondary =
        overrideBindings !== undefined
          ? overrideBindings.hasSecondary
          : Boolean(
              secondaryTrackIdRef.current &&
                secondaryTrackIdRef.current !== activeTrackIdRef.current &&
                subs.some((t) => t.id === secondaryTrackIdRef.current)
            );

      const next = normalizeSubtitleVisibility(rawPrimary, rawSecondary, hasPrimary, hasSecondary);

      showPrimarySubtitleRef.current = next.primaryOn;
      showDualSubtitlesRef.current = next.secondaryOn;
      showSubtitlesOverlayRef.current = next.overlayOn;
      isSub1ActiveRef.current = next.primaryOn;
      isSub2ActiveRef.current = next.secondaryOn;

      setShowPrimarySubtitle(next.primaryOn);
      setShowDualSubtitles(next.secondaryOn);
      setShowSubtitlesOverlay(next.overlayOn);

      try {
        localStorage.setItem("media_player_show_primary_subtitle", JSON.stringify(next.primaryOn));
        localStorage.setItem("media_player_show_dual_subtitles", JSON.stringify(next.secondaryOn));
        localStorage.setItem("media_player_show_subtitles_overlay", JSON.stringify(next.overlayOn));
      } catch (e) {
        console.error(e);
      }

      return { ...next, hasPrimary, hasSecondary };
    },
    []
  );

  // Single entry point for ALL display-only subtitle actions (swipe UP/DOWN, Circles 1/2, overlay toggle, 'c' key).
  const runSubtitleVisibilityAction = useCallback(
    (action: SubtitleVisibilityAction) => {
      const subs = currentFileRef.current?.subtitles || [];
      const hasPrimary = Boolean(activeTrackIdRef.current && subs.some((t) => t.id === activeTrackIdRef.current));
      const hasSecondary = Boolean(
        secondaryTrackIdRef.current &&
          secondaryTrackIdRef.current !== activeTrackIdRef.current &&
          subs.some((t) => t.id === secondaryTrackIdRef.current)
      );
      const currentOverlay = showSubtitlesOverlayRef.current;
      const currentPrimaryOn = currentOverlay && showPrimarySubtitleRef.current && hasPrimary;
      const currentSecondaryOn = currentOverlay && showDualSubtitlesRef.current && hasSecondary;

      const next = computeNextSubtitleVisibility(
        {
          primaryOn: currentPrimaryOn,
          secondaryOn: currentSecondaryOn,
          hasPrimary,
          hasSecondary
        },
        action
      );

      return commitSubtitleVisibility(next.primaryOn, next.secondaryOn, { hasPrimary, hasSecondary });
    },
    [commitSubtitleVisibility]
  );

  useEffect(() => {
    currentFileRef.current = currentFile;
    setAudioStageContextMenu(null);
  }, [currentFile]);

  const getAudioBgStorageKey = useCallback(
    (file: MediaFile | null): string => {
      if (!file) return "";
      const uid = currentUser?.id || "public";
      const fileKey = file.id || file.originalName || file.url || "default";
      return `media_audio_stage_bg_v1_${uid}_${fileKey}`;
    },
    [currentUser?.id]
  );

  useEffect(() => {
    if (!currentFile || currentFile.type !== "audio") return;
    if (currentFile.thumbnailUrl) return;
    const key = getAudioBgStorageKey(currentFile);
    if (!key) return;
    setAudioBgMap((prev) => {
      if (Object.prototype.hasOwnProperty.call(prev, currentFile.id)) return prev;
      try {
        const saved = localStorage.getItem(key);
        if (saved) {
          return { ...prev, [currentFile.id]: saved };
        }
      } catch {}
      return prev;
    });
  }, [currentFile, getAudioBgStorageKey]);

  useEffect(() => {
    if (!audioStageContextMenu) return;
    const closeMenu = () => setAudioStageContextMenu(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAudioStageContextMenu(null);
    };
    window.addEventListener("mousedown", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
      window.removeEventListener("keydown", handleKey);
    };
  }, [audioStageContextMenu]);

  const uploadAudioBgFile = useCallback(
    (file: File) => {
      const activeMedia = currentFileRef.current;
      if (!file || !activeMedia || activeMedia.type !== "audio") return;

      const reader = new FileReader();
      reader.onload = () => {
        const rawUrl = typeof reader.result === "string" ? reader.result : "";
        if (!rawUrl) return;
        const img = new Image();
        img.onload = async () => {
          const maxDim = 1440;
          const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const tw = Math.max(1, Math.round(img.naturalWidth * scale));
          const th = Math.max(1, Math.round(img.naturalHeight * scale));
          let finalDataUrl = rawUrl;
          let uploadBlob: Blob = file;
          let uploadName = file.name || "audio-cover.jpg";

          try {
            const canvas = document.createElement("canvas");
            canvas.width = tw;
            canvas.height = th;
            const cctx = canvas.getContext("2d");
            if (cctx) {
              cctx.drawImage(img, 0, 0, tw, th);
              finalDataUrl = canvas.toDataURL("image/jpeg", 0.86);
              const compressedBlob = await new Promise<Blob | null>((resolve) =>
                canvas.toBlob((b) => resolve(b), "image/jpeg", 0.86)
              );
              if (compressedBlob) {
                uploadBlob = compressedBlob;
                uploadName = "audio-cover.jpg";
              }
            }
          } catch {}

          // Optimistic instant local preview
          setAudioBgMap((prev) => ({ ...prev, [activeMedia.id]: finalDataUrl }));
          const storageKey = getAudioBgStorageKey(activeMedia);
          if (storageKey) {
            try {
              localStorage.setItem(storageKey, finalDataUrl);
            } catch {}
          }

          // Persist permanently to server (media_files.json & books.json)
          try {
            const formData = new FormData();
            formData.append("image", uploadBlob, uploadName);
            const res = await apiFetch(`/api/media/${encodeURIComponent(activeMedia.id)}/thumbnail`, {
              method: "POST",
              body: formData
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data?.thumbnailUrl) {
              const serverThumbUrl = String(data.thumbnailUrl);
              setAudioBgMap((prev) => ({ ...prev, [activeMedia.id]: serverThumbUrl }));
              setFiles((prev) =>
                prev.map((m) => (m.id === activeMedia.id ? { ...m, thumbnailUrl: serverThumbUrl } : m))
              );
              setCurrentFile((prev) =>
                prev && prev.id === activeMedia.id ? { ...prev, thumbnailUrl: serverThumbUrl } : prev
              );
              if (storageKey) {
                try {
                  localStorage.setItem(storageKey, serverThumbUrl);
                } catch {}
              }
              setSuccessMsg("تم حفظ صورة الصوت على السيرفر بنجاح 🖼️");
              triggerHud("تم حفظ صورة الصوت على السيرفر ✓", "🖼️");
            } else {
              setErrorMsg(data?.error || "تعذر حفظ الصورة على السيرفر");
            }
          } catch (uploadErr) {
            console.error("Failed to upload audio cover to server:", uploadErr);
            setErrorMsg("تعذر الاتصال بالسيرفر لحفظ صورة الصوت");
          }
        };
        img.src = rawUrl;
      };
      reader.readAsDataURL(file);
    },
    [apiFetch, getAudioBgStorageKey, triggerHud]
  );

  const handleAudioBgFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      uploadAudioBgFile(file);
    },
    [uploadAudioBgFile]
  );

  const handlePasteAudioBgFromClipboard = useCallback(async () => {
    const activeMedia = currentFileRef.current;
    if (!activeMedia || activeMedia.type !== "audio") return;
    if (typeof navigator === "undefined" || !navigator.clipboard?.read) {
      triggerHud("اضغط Ctrl+V للصق الصورة من الحافظة", "📋");
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((t) => t.startsWith("image/"));
        if (imageType) {
          const blob = await item.getType(imageType);
          const ext = imageType.split("/")[1]?.replace("jpeg", "jpg") || "png";
          const file = new File([blob], `pasted-cover.${ext}`, { type: imageType });
          uploadAudioBgFile(file);
          return;
        }
      }
      setErrorMsg("لا توجد صورة في الحافظة");
      triggerHud("لا توجد صورة في الحافظة", "⚠️");
    } catch {
      triggerHud("اسمح بقراءة الحافظة أو اضغط Ctrl+V", "📋");
    }
  }, [triggerHud, uploadAudioBgFile]);

  useEffect(() => {
    if (currentFile?.type !== "audio") return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const cd = e.clipboardData;
      if (!cd) return;
      let imageFile: File | null = null;
      if (cd.items) {
        for (let i = 0; i < cd.items.length; i++) {
          const item = cd.items[i];
          if (item.kind === "file" && item.type.startsWith("image/")) {
            imageFile = item.getAsFile();
            if (imageFile) break;
          }
        }
      }
      if (!imageFile && cd.files) {
        for (let i = 0; i < cd.files.length; i++) {
          const f = cd.files[i];
          if (f.type.startsWith("image/")) {
            imageFile = f;
            break;
          }
        }
      }
      if (!imageFile) return;
      e.preventDefault();
      uploadAudioBgFile(imageFile);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [currentFile?.id, currentFile?.type, uploadAudioBgFile]);

  const handleRemoveAudioBg = useCallback(async () => {
    const activeMedia = currentFileRef.current;
    if (!activeMedia) return;
    setAudioBgMap((prev) => {
      const next = { ...prev };
      delete next[activeMedia.id];
      return next;
    });
    setFiles((prev) =>
      prev.map((m) => (m.id === activeMedia.id ? { ...m, thumbnailUrl: undefined } : m))
    );
    setCurrentFile((prev) =>
      prev && prev.id === activeMedia.id ? { ...prev, thumbnailUrl: undefined } : prev
    );
    const storageKey = getAudioBgStorageKey(activeMedia);
    if (storageKey) {
      try {
        localStorage.removeItem(storageKey);
      } catch {}
    }
    setAudioStageContextMenu(null);

    try {
      await apiFetch(`/api/media/${encodeURIComponent(activeMedia.id)}/thumbnail`, {
        method: "DELETE"
      });
      triggerHud("تمت إزالة صورة الصوت ✓", "🗑️");
    } catch (err) {
      console.error("Failed to remove audio cover from server:", err);
    }
  }, [apiFetch, getAudioBgStorageKey, triggerHud]);

  const currentAudioBgUrl =
    currentFile?.type === "audio" ? audioBgMap[currentFile.id] || currentFile.thumbnailUrl || "" : "";

  // Fetch folders and mapping from server
  const fetchMediaFolders = useCallback(async () => {
    try {
      const res = await apiFetch("/api/media/folders");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.folders)) {
          setFolders(data.folders);
        }
        if (data.fileFolderMap && typeof data.fileFolderMap === "object") {
          setFileFolderMap(data.fileFolderMap);
        }
      }
    } catch (err) {
      console.error("Failed to load folders from server:", err);
    }
  }, [apiFetch]);

  // Fetch shared media characters (image + name) from server
  const fetchMediaCharacters = useCallback(async () => {
    try {
      const res = await apiFetch("/api/media/characters");
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.characters)) {
          setCharacters(data.characters);
        }
      }
    } catch (err) {
      console.error("Failed to load media characters from server:", err);
    }
  }, [apiFetch]);

  const characterByIdMap = useMemo(() => {
    const map = new Map<string, MediaCharacter>();
    for (const ch of characters) {
      if (ch && ch.id) map.set(ch.id, ch);
    }
    return map;
  }, [characters]);

  useEffect(() => {
    if (!showCharacterClassifierModal && !cueCharacterPickerCue) return;
    if (!currentFile) return;
    const isBookMedia = Boolean(currentFile.bookContext || currentFile.id.startsWith("book-media-"));
    if (isBookMedia && getCachedBooks().length === 0) {
      fetchBooksFromServer()
        .then(() => setCachedBooksTick((n) => n + 1))
        .catch(() => {});
    }
  }, [showCharacterClassifierModal, cueCharacterPickerCue, currentFile]);

  const { clipCharacterIds, bookCharacterIds } = useMemo(() => {
    const clipIds = new Set<string>();
    const bookIds = new Set<string>();
    const nameToId = new Map<string, string>();
    for (const ch of characters) {
      if (ch?.id && ch?.name) {
        nameToId.set(ch.name.trim().toLowerCase(), ch.id);
      }
    }

    const collectCues = (tracks: MediaSubtitleTrack[] | undefined, target: Set<string>) => {
      if (!Array.isArray(tracks)) return;
      for (const track of tracks) {
        if (!Array.isArray(track?.cues)) continue;
        for (const cue of track.cues) {
          if (cue?.characterId && characterByIdMap.has(cue.characterId)) {
            target.add(cue.characterId);
          } else if (cue?.characterName) {
            const matchedId = nameToId.get(cue.characterName.trim().toLowerCase());
            if (matchedId) target.add(matchedId);
          }
        }
      }
    };

    if (currentFile) {
      collectCues(currentFile.subtitles, clipIds);

      const cachedBooks = getCachedBooks();
      const cleanId = currentFile.id.replace(/^book-media-/, "");
      let targetBook = currentFile.bookContext?.bookId
        ? cachedBooks.find((b) => b.id === currentFile.bookContext!.bookId)
        : undefined;

      if (!targetBook && currentFile.id.startsWith("book-media-")) {
        targetBook = cachedBooks.find((b) => {
          const allMedia = Array.isArray(b.allMedia) ? b.allMedia : [];
          const pageMedia = Array.isArray(b.pages) ? b.pages.flatMap((p) => p.media || []) : [];
          return [...allMedia, ...pageMedia].some(
            (m) =>
              m.id === currentFile.id ||
              m.id === cleanId ||
              `book-media-${m.id}` === currentFile.id ||
              m.fileName === cleanId
          );
        });
      }

      if (targetBook) {
        const bookMediaList = [
          ...(Array.isArray(targetBook.allMedia) ? targetBook.allMedia : []),
          ...(Array.isArray(targetBook.pages) ? targetBook.pages.flatMap((p) => p.media || []) : [])
        ];
        for (const bm of bookMediaList) {
          collectCues(bm?.subtitles, bookIds);
        }
      }

      const resolvedBookId = currentFile.bookContext?.bookId || targetBook?.id;
      if (resolvedBookId) {
        for (const f of files) {
          if (f.id !== currentFile.id && f.bookContext?.bookId === resolvedBookId) {
            collectCues(f.subtitles, bookIds);
          }
        }
      }
    }

    return {
      clipCharacterIds: Array.from(clipIds),
      bookCharacterIds: Array.from(bookIds)
    };
  }, [currentFile, characters, characterByIdMap, files, cachedBooksTick]);

  const sortedCuePickerCharacters = useMemo(() => {
    const clipSet = new Set(clipCharacterIds);
    const bookSet = new Set(bookCharacterIds);
    const q = cueCharPickerSearch.trim().toLowerCase();
    return characters
      .map((ch, idx) => {
        const inClip = clipSet.has(ch.id);
        const inBook = !inClip && bookSet.has(ch.id);
        const rank = inClip ? 0 : inBook ? 1 : 2;
        return { ch, idx, rank, inClip, inBook };
      })
      .filter(({ ch }) => !q || ch.name.toLowerCase().includes(q))
      .sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.idx - b.idx));
  }, [characters, clipCharacterIds, bookCharacterIds, cueCharPickerSearch]);

  const resolveCueCharacter = useCallback(
    (cue?: SubtitleCue | null): { id: string; name: string; avatarUrl: string } | null => {
      if (!cue || isCharactersHiddenForCurrentFile) return null;
      if (cue.characterId && characterByIdMap.has(cue.characterId)) {
        const latest = characterByIdMap.get(cue.characterId)!;
        return { id: latest.id, name: latest.name, avatarUrl: latest.avatarUrl };
      }
      if (cue.characterName && cue.characterAvatarUrl) {
        return {
          id: cue.characterId || cue.characterName,
          name: cue.characterName,
          avatarUrl: cue.characterAvatarUrl
        };
      }
      return null;
    },
    [characterByIdMap, isCharactersHiddenForCurrentFile]
  );

  const handleAssignCueCharacter = async (cue: SubtitleCue, character: MediaCharacter | null) => {
    if (!currentFile) return;
    setIsUpdatingCueCharacter(true);
    try {
      const res = await apiFetch(
        `/api/media/${encodeURIComponent(currentFile.id)}/cues/${encodeURIComponent(cue.id)}/character`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            trackId: activeTrack?.id,
            characterId: character ? character.id : null
          })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "فشل تحديث شخصية الجملة");
      }

      const patchCue = (c: SubtitleCue): SubtitleCue => {
        if (c.id !== cue.id) return c;
        if (character) {
          return {
            ...c,
            characterId: character.id,
            characterName: character.name,
            characterAvatarUrl: character.avatarUrl
          };
        }
        const copy = { ...c };
        delete copy.characterId;
        delete copy.characterName;
        delete copy.characterAvatarUrl;
        return copy;
      };

      setCurrentFile((prev) => {
        if (!prev || prev.id !== currentFile.id) return prev;
        const nextSubs = (prev.subtitles || []).map((t) => ({
          ...t,
          cues: (t.cues || []).map(patchCue)
        }));
        if (prev.bookContext || prev.id.startsWith("book-media-")) {
          syncBookMediaSubtitlesInCache(prev.id, nextSubs, {
            primaryTrackId: prev.primaryTrackId,
            secondaryTrackId: prev.secondaryTrackId,
            showDualSubtitles: prev.showDualSubtitles
          });
        }
        return { ...prev, subtitles: nextSubs };
      });
      setFiles((prev) =>
        prev.map((f) =>
          f.id === currentFile.id
            ? {
                ...f,
                subtitles: (f.subtitles || []).map((t) => ({
                  ...t,
                  cues: (t.cues || []).map(patchCue)
                }))
              }
            : f
        )
      );
      triggerHud(character ? `تم تعيين: ${character.name}` : "تمت إزالة الشخصية", "🎭");
      setCueCharacterPickerCue(null);
    } catch (err: any) {
      setErrorMsg(err?.message || "حدث خطأ أثناء تحديث الشخصية");
    } finally {
      setIsUpdatingCueCharacter(false);
    }
  };

  // Fetch files from server (strictly deduplicated and scoped)
  const fetchMediaFiles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/media/files");
      if (!res.ok) throw new Error("فشل في جلب قائمة الملفات");
      const data = await res.json();
      const rawFiles: MediaFile[] = data.files || [];
      const seenIds = new Set<string>();
      const loadedFiles: MediaFile[] = [];
      for (const f of rawFiles) {
        if (f && f.id && !seenIds.has(f.id)) {
          seenIds.add(f.id);
          loadedFiles.push(f);
        }
      }
      // Preserve active synthetic book media item if it isn't stored in /api/media/files
      const activeCur = currentFileRef.current;
      const isBookTrack = Boolean(activeCur && (activeCur.bookContext || activeCur.id.startsWith("book-media-")));

      if (activeCur) {
        const updatedCurrent = loadedFiles.find(
          (f) =>
            f.id === activeCur.id ||
            (activeCur.url && f.url === activeCur.url) ||
            (activeCur.originalName && f.originalName === activeCur.originalName)
        );
        setFiles(loadedFiles);
        if (updatedCurrent && !isBookTrack) {
          setCurrentFile({
            ...updatedCurrent,
            subtitles:
              updatedCurrent.subtitles && updatedCurrent.subtitles.length > 0
                ? updatedCurrent.subtitles
                : activeCur.subtitles
          });
        } else if (!isBookTrack) {
          setCurrentFile(null);
          setIsPlaying(false);
        }
      } else {
        setFiles(loadedFiles);
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "حدث خطأ أثناء تحميل الملفات");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  // Sync files and folders (Public for everyone - loads for all users and guests)
  useEffect(() => {
    const uId = currentUser?.id || "public";
    try {
      const savedFolders = localStorage.getItem(`media_player_folders_${uId}`) || localStorage.getItem("media_player_folders");
      if (savedFolders) setFolders(JSON.parse(savedFolders));

      const savedMap = localStorage.getItem(`media_file_folder_map_${uId}`) || localStorage.getItem("media_file_folder_map");
      if (savedMap) setFileFolderMap(JSON.parse(savedMap));
    } catch (e) {}

    fetchMediaFiles();
    fetchMediaFolders();
    fetchMediaCharacters();
  }, [currentUser?.id, fetchMediaFiles, fetchMediaFolders, fetchMediaCharacters]);

  // Save currently selected file and open player view in direct cinematic mode
  const handleSelectFile = (file: MediaFile | null, autoPlay: boolean = true) => {
    // Reset transient in-memory sentence chat conversations and clear transient media chat storage when switching/opening a file
    setSentenceChatHistories({});
    setIsSentenceChatOpen(false);
    setChatTargetCue(null);
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith("review_chat_history_media_cue_")) {
          localStorage.removeItem(key);
        }
      }
    } catch (e) {}

    // Reset active/secondary track refs only when switching to a different file (prevents losing tracks when reopening the same file)
    const isSameFile = Boolean(file && currentFileRef.current && currentFileRef.current.id === file.id);
    if (!isSameFile) {
      activeTrackIdRef.current = null;
      secondaryTrackIdRef.current = null;
      setActiveTrackId(null);
      setSecondaryTrackId(null);
    } else if (file && (!activeTrackIdRef.current || !file.subtitles?.some((t) => t.id === activeTrackIdRef.current))) {
      const savedPrefs = getSavedSubtitlePreferences(file.id);
      const nextPrimary =
        (file.primaryTrackId && file.subtitles?.some((t) => t.id === file.primaryTrackId) ? file.primaryTrackId : null) ||
        (savedPrefs.primaryId && file.subtitles?.some((t) => t.id === savedPrefs.primaryId) ? savedPrefs.primaryId : null);
      if (nextPrimary) {
        activeTrackIdRef.current = nextPrimary;
        setActiveTrackId(nextPrimary);
      }
    }

    setCurrentFile(file);
    setIsPlaying(autoPlay);
    if (file) {
      setIsPlayerOpen(true);
      setIsImmersiveMode(true);
      if (!file.bookContext && !file.id.startsWith("book-media-")) {
        try {
          localStorage.setItem("media_player_last_played_file_id", file.id);
        } catch (e) {
          console.error("Failed to save last played file:", e);
        }
      }
    } else {
      setIsPlayerOpen(false);
      setIsImmersiveMode(false);
    }
  };

  // Close player and return to file manager or book reader (Strictly wipe transient sentence chat memory)
  const handleBackToFileManager = () => {
    smoothPause();
    if (typeof document !== "undefined" && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    setIsFullscreen(false);
    setSentenceChatHistories({});
    setIsSentenceChatOpen(false);
    setChatTargetCue(null);
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith("review_chat_history_media_cue_")) {
          localStorage.removeItem(key);
        }
      }
    } catch (e) {}

    const bookCtx =
      activeBookContext ||
      currentFileRef.current?.bookContext ||
      currentFile?.bookContext ||
      pendingBookMedia?.bookContext ||
      null;

    if (bookCtx) {
      if (onBackToBooksSection) {
        // Exit immediately to standalone Books section without rendering MediaExplorerView
        setIsReturningToBooks(true);
        onBackToBooksSection(bookCtx);
        return;
      }
      setMediaWorkspaceTab("books");
      setIsPlayerOpen(false);
      setIsImmersiveMode(false);
      return;
    }

    setIsPlayerOpen(false);
    setIsImmersiveMode(false);
  };

  // Play media track from Interactive Digital Books inside Studio Player (isolated from Audio Library)
  const handlePlayBookMediaInStudio = (mediaInfo: Partial<MediaFile>) => {
    setIsReturningToBooks(false);
    if (mediaInfo.bookContext) {
      setActiveBookContext(mediaInfo.bookContext);
    }
    setMediaWorkspaceTab("media");
    const bookTrack = buildBookMediaFile(mediaInfo);
    handleSelectFile(bookTrack, true);
  };

  // Auto-open book media when launched from standalone Books section in Sidebar
  useEffect(() => {
    if (!pendingBookMedia) return;
    if (initialPendingBookSourceRef.current === pendingBookMedia) {
      // Already initialized synchronously on mount for zero-flash entry
      initialPendingBookSourceRef.current = null;
      onClearPendingBookMedia?.();
      return;
    }
    handlePlayBookMediaInStudio(pendingBookMedia);
    onClearPendingBookMedia?.();
  }, [pendingBookMedia]);

  // Folder management functions
  const getFolderPathName = (folder: MediaFolder): string => {
    const parts: string[] = [folder.name];
    let curParentId = folder.parentId;
    const visited = new Set<string>();
    while (curParentId && !visited.has(curParentId)) {
      visited.add(curParentId);
      const parent = folders.find((f) => f.id === curParentId);
      if (parent) {
        parts.unshift(parent.name);
        curParentId = parent.parentId;
      } else {
        break;
      }
    }
    return parts.join(" / ");
  };

  const handleOpenCreateFolderModal = () => {
    setFolderModalMode("create");
    setFolderNameInput("");
    setEditingFolderId(null);
    setShowFolderModal(true);
  };

  const handleOpenEditFolderModal = (folder: MediaFolder, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setFolderModalMode("edit");
    setFolderNameInput(folder.name);
    setEditingFolderId(folder.id);
    setShowFolderModal(true);
  };

  const handleSaveFolder = async () => {
    if (!folderNameInput.trim()) return;
    const cleanName = folderNameInput.trim();

    if (folderModalMode === "create") {
      const currentParent = (activeFolderId && activeFolderId !== "uncategorized") ? activeFolderId : null;
      const newFolder: MediaFolder = {
        id: `folder-${Date.now()}`,
        name: cleanName,
        createdAt: new Date().toISOString(),
        parentId: currentParent
      };
      setFolders((prev) => [...prev, newFolder]);
      setSuccessMsg(`تم إنشاء مجلد "${cleanName}" بنجاح 📁`);

      try {
        await apiFetch("/api/media/folders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(newFolder)
        });
      } catch (err) {
        console.error("Failed to save folder to server:", err);
      }
    } else if (editingFolderId) {
      setFolders((prev) =>
        prev.map((f) => (f.id === editingFolderId ? { ...f, name: cleanName } : f))
      );
      setSuccessMsg(`تم تعديل اسم المجلد إلى "${cleanName}" 📁`);

      try {
        await apiFetch(`/api/media/folders/${editingFolderId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: cleanName })
        });
      } catch (err) {
        console.error("Failed to update folder on server:", err);
      }
    }

    setShowFolderModal(false);
    setFolderNameInput("");
    setEditingFolderId(null);
  };

  const handleDeleteFolder = async (folderId: string, folderName: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!window.confirm(`هل أنت متأكد من حذف مجلد "${folderName}"؟ (لن يتم حذف الملفات، ستعود للمجلد الرئيسي)`)) {
      return;
    }

    // Recursively collect descendant folder IDs
    const getDescendants = (id: string, all: MediaFolder[]): string[] => {
      const children = all.filter((f) => f.parentId === id);
      return [id, ...children.flatMap((c) => getDescendants(c.id, all))];
    };

    const idsToDelete = getDescendants(folderId, folders);

    setFolders((prev) => prev.filter((f) => !idsToDelete.includes(f.id)));
    setFileFolderMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((fileId) => {
        if (idsToDelete.includes(next[fileId])) {
          delete next[fileId];
        }
      });
      return next;
    });

    if (activeFolderId && idsToDelete.includes(activeFolderId)) {
      const target = folders.find((f) => f.id === folderId);
      setActiveFolderId(target?.parentId || null);
    }
    setSuccessMsg(`تم حذف مجلد "${folderName}"`);

    try {
      await apiFetch(`/api/media/folders/${folderId}`, {
        method: "DELETE"
      });
    } catch (err) {
      console.error("Failed to delete folder on server:", err);
    }
  };

  const handleMoveFileToFolder = async (fileId: string, targetFolderId: string | null) => {
    setFileFolderMap((prev) => {
      const next = { ...prev };
      if (!targetFolderId) {
        delete next[fileId];
      } else {
        next[fileId] = targetFolderId;
      }
      return next;
    });
    setMovingFile(null);
    setSuccessMsg("تم نقل الملف بنجاح 📁");

    try {
      await apiFetch("/api/media/folders/move-files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileIds: [fileId], targetFolderId })
      });
    } catch (err) {
      console.error("Failed to move file on server:", err);
    }
  };

  const handleBulkMoveFiles = async (fileIds: string[], targetFolderId: string | null) => {
    if (fileIds.length === 0) return;
    setFileFolderMap((prev) => {
      const next = { ...prev };
      fileIds.forEach((fileId) => {
        if (!targetFolderId) {
          delete next[fileId];
        } else {
          next[fileId] = targetFolderId;
        }
      });
      return next;
    });
    setSuccessMsg(`تم نقل ${fileIds.length} ملف بنجاح 📁`);

    try {
      await apiFetch("/api/media/folders/move-files", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileIds, targetFolderId })
      });
    } catch (err) {
      console.error("Failed to move files on server:", err);
    }
  };

  const handleBulkDeleteFiles = async (fileIds: string[], folderIds: string[] = []) => {
    const totalCount = fileIds.length + folderIds.length;
    if (totalCount === 0) return;

    if (!window.confirm(`هل أنت متأكد من حذف ${fileIds.length > 0 ? `${fileIds.length} ملف` : ""} ${folderIds.length > 0 ? `${folderIds.length} مجلد` : ""} نهائياً؟`)) {
      return;
    }

    try {
      // Delete folders from local state & server
      if (folderIds.length > 0) {
        setFolders((prev) => prev.filter((f) => !folderIds.includes(f.id)));
        setFileFolderMap((prev) => {
          const next = { ...prev };
          Object.keys(next).forEach((fid) => {
            if (folderIds.includes(next[fid])) {
              delete next[fid];
            }
          });
          return next;
        });

        for (const fId of folderIds) {
          await apiFetch(`/api/media/folders/${fId}`, { method: "DELETE" }).catch(() => {});
        }
      }

      // Delete files directly from server folder & local state
      if (fileIds.length > 0) {
        await apiFetch("/api/media/files/batch-delete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileIds })
        }).catch((err) => {
          console.error("Batch delete files error:", err);
        });
        setFiles((prev) => prev.filter((f) => !fileIds.includes(f.id)));
        if (currentFile && fileIds.includes(currentFile.id)) {
          setCurrentFile(null);
          setIsPlaying(false);
        }
      }

      setSuccessMsg(`تم الحذف بنجاح 🗑️`);
    } catch (err: any) {
      setErrorMsg(err.message || "حدث خطأ أثناء الحذف الجماعي");
    }
  };

  const handleOpenMoveModal = (file: MediaFile) => {
    setMovingFile(file);
  };

  const getFolderFileCount = useCallback(
    (folderId: string) => {
      return files.filter((f) => fileFolderMap[f.id] === folderId).length;
    },
    [files, fileFolderMap]
  );

  // Set active and secondary subtitle tracks when currentFile changes (restoring saved preferences)
  const currentFileId = currentFile?.id || null;
  const currentFileSubtitlesCount = currentFile?.subtitles?.length || 0;

  useEffect(() => {
    if (currentFile?.subtitles && currentFile.subtitles.length > 0) {
      const savedPrefs = getSavedSubtitlePreferences(currentFile.id);

      // Determine Primary Track:
      // 1. If activeTrackId is already set and exists in current file's tracks, KEEP IT!
      // 2. Check server-saved primaryTrackId on currentFile
      // 3. Check local saved preference
      // 4. Fallback: Prefer German/original or source!=ai or first track
      let chosenPrimaryId: string | null = null;
      if (activeTrackIdRef.current && currentFile.subtitles.some((t) => t.id === activeTrackIdRef.current)) {
        chosenPrimaryId = activeTrackIdRef.current;
      } else if (currentFile.primaryTrackId && currentFile.subtitles.some((t) => t.id === currentFile.primaryTrackId)) {
        chosenPrimaryId = currentFile.primaryTrackId;
      } else if (savedPrefs.primaryId && currentFile.subtitles.some((t) => t.id === savedPrefs.primaryId)) {
        chosenPrimaryId = savedPrefs.primaryId;
      } else {
        // Find German, audio transcription, or uploaded original track first
        const germanOrOriginal = currentFile.subtitles.find(
          (t) =>
            t.source === "transcribe" ||
            t.label.includes("_TRN_") ||
            t.label.includes("TRN") ||
            t.language === "de" ||
            t.source === "uploaded" ||
            t.source === "manual"
        );
        chosenPrimaryId = germanOrOriginal ? germanOrOriginal.id : currentFile.subtitles[0].id;
      }
      activeTrackIdRef.current = chosenPrimaryId;
      setActiveTrackId(chosenPrimaryId);

      // Determine Secondary Track:
      // 1. If secondaryTrackId is already set, valid, and not primary, KEEP IT!
      // 2. Check server-saved secondaryTrackId on currentFile
      // 3. Check local saved preference
      // 4. Fallback: Prefer translated/Arabic track (different from primary)
      let chosenSecondaryId: string | null = null;
      if (
        secondaryTrackIdRef.current &&
        secondaryTrackIdRef.current !== chosenPrimaryId &&
        currentFile.subtitles.some((t) => t.id === secondaryTrackIdRef.current)
      ) {
        chosenSecondaryId = secondaryTrackIdRef.current;
      } else if (
        currentFile.secondaryTrackId &&
        currentFile.secondaryTrackId !== chosenPrimaryId &&
        currentFile.subtitles.some((t) => t.id === currentFile.secondaryTrackId)
      ) {
        chosenSecondaryId = currentFile.secondaryTrackId;
      } else if (
        savedPrefs.secondaryId &&
        savedPrefs.secondaryId !== chosenPrimaryId &&
        currentFile.subtitles.some((t) => t.id === savedPrefs.secondaryId)
      ) {
        chosenSecondaryId = savedPrefs.secondaryId;
      } else if (currentFile.subtitles.length > 1) {
        const arabicOrTranslated = currentFile.subtitles.find(
          (t) =>
            t.id !== chosenPrimaryId &&
            (t.language === "ar" ||
              t.label.includes("_GEM_AR") ||
              t.label.includes("عربي") ||
              t.label.includes("🇸🇦") ||
              (t.source === "ai" && t.language !== "de" && !t.label.includes("_TRN_") && !t.label.includes("_de")))
        );
        const otherTrack = arabicOrTranslated || currentFile.subtitles.find((t) => t.id !== chosenPrimaryId);
        chosenSecondaryId = otherTrack ? otherTrack.id : null;
      }
      secondaryTrackIdRef.current = chosenSecondaryId;
      setSecondaryTrackId(chosenSecondaryId);

      const isNewFile = lastInitializedFileIdRef.current !== currentFile.id;
      lastInitializedFileIdRef.current = currentFile.id;
      if (isNewFile) {
        const desiredDual =
          currentFile.showDualSubtitles !== undefined
            ? Boolean(currentFile.showDualSubtitles)
            : Boolean(chosenSecondaryId);
        commitSubtitleVisibility(
          Boolean(chosenPrimaryId),
          Boolean(chosenSecondaryId && desiredDual),
          { hasPrimary: Boolean(chosenPrimaryId), hasSecondary: Boolean(chosenSecondaryId) }
        );
      } else {
        commitSubtitleVisibility(
          showPrimarySubtitleRef.current,
          showDualSubtitlesRef.current,
          { hasPrimary: Boolean(chosenPrimaryId), hasSecondary: Boolean(chosenSecondaryId) }
        );
      }
    } else {
      lastInitializedFileIdRef.current = currentFile?.id || null;
      activeTrackIdRef.current = null;
      secondaryTrackIdRef.current = null;
      setActiveTrackId(null);
      setSecondaryTrackId(null);
      commitSubtitleVisibility(false, false, { hasPrimary: false, hasSecondary: false });
    }
  }, [currentFileId, currentFileSubtitlesCount, commitSubtitleVisibility]);

  // Active Subtitle Track (Primary) and Cues
  const activeTrack = useMemo(() => {
    if (!currentFile?.subtitles || !activeTrackId) return null;
    return currentFile.subtitles.find((t) => t.id === activeTrackId) || null;
  }, [currentFile, activeTrackId]);

  const activeCues = useMemo(() => {
    if (!activeTrack?.cues || activeTrack.cues.length === 0) return [];
    return normalizeCuesOrderAndOverlaps(activeTrack.cues);
  }, [activeTrack]);

  // Current active Cue matching current time for Primary Track
  const currentCue = useMemo(() => {
    if (!activeCues || activeCues.length === 0) return null;

    // Hard cue-identity lock during/after single-sentence playback (never depends on overlapping timestamps or timeupdate races)
    if (singleSentenceCueLockId) {
      const lockedCue = activeCues.find((c) => c.id === singleSentenceCueLockId);
      if (lockedCue) return lockedCue;
    }

    // Respect explicit click/next/prev cue jump even if audio/video frame seeking snaps slightly early
    if (
      pinnedCueInfo &&
      pinnedCueInfo.idx >= 0 &&
      pinnedCueInfo.idx < activeCues.length &&
      activeCues[pinnedCueInfo.idx]?.id === pinnedCueInfo.id &&
      currentTime >= pinnedCueInfo.startTime - 0.35 &&
      currentTime < pinnedCueInfo.endTime
    ) {
      const elapsedSinceJump = Date.now() - pinnedCueInfo.jumpedAt;
      let movedIntoLaterCue = false;
      if (elapsedSinceJump > 400) {
        for (let k = pinnedCueInfo.idx + 1; k < activeCues.length; k++) {
          if (activeCues[k].startTime <= currentTime - 0.02 && currentTime < activeCues[k].endTime) {
            movedIntoLaterCue = true;
            break;
          }
        }
      }
      if (!movedIntoLaterCue) {
        return activeCues[pinnedCueInfo.idx];
      }
    }

    // Reverse scan guarantees overlapping or zero-gap cues transition cleanly to the latest started sentence
    for (let i = activeCues.length - 1; i >= 0; i--) {
      const cue = activeCues[i];
      if (currentTime >= cue.startTime && currentTime < cue.endTime) {
        return cue;
      }
    }
    for (let i = activeCues.length - 1; i >= 0; i--) {
      const cue = activeCues[i];
      if (currentTime >= cue.startTime && currentTime <= cue.endTime) {
        return cue;
      }
    }
    return null;
  }, [activeCues, currentTime, pinnedCueInfo, singleSentenceCueLockId]);

  // Current active or latest past Cue (guarantees the active/last sentence stood upon is identified even during pauses)
  const lastActiveOrPastCue = useMemo(() => {
    if (!activeCues || activeCues.length === 0) return null;
    if (currentCue) return currentCue;
    for (let i = activeCues.length - 1; i >= 0; i--) {
      if (activeCues[i].startTime <= currentTime) {
        return activeCues[i];
      }
    }
    return activeCues[0] || null;
  }, [activeCues, currentCue, currentTime]);

  // Secondary Subtitle Track (For Dual Subtitles / الترجمة المزدوجة)
  const secondaryTrack = useMemo(() => {
    if (!currentFile?.subtitles || !secondaryTrackId || secondaryTrackId === activeTrackId) return null;
    return currentFile.subtitles.find((t) => t.id === secondaryTrackId) || null;
  }, [currentFile, secondaryTrackId, activeTrackId]);

  const secondaryCues = useMemo(() => {
    if (!secondaryTrack?.cues || secondaryTrack.cues.length === 0) return [];
    return normalizeCuesOrderAndOverlaps(secondaryTrack.cues);
  }, [secondaryTrack]);

  // Current active Cue for Secondary Track
  const currentSecondaryCue = useMemo(() => {
    if (!secondaryCues || secondaryCues.length === 0) return null;
    for (let i = secondaryCues.length - 1; i >= 0; i--) {
      const cue = secondaryCues[i];
      if (currentTime >= cue.startTime && currentTime < cue.endTime) {
        return cue;
      }
    }
    for (let i = secondaryCues.length - 1; i >= 0; i--) {
      const cue = secondaryCues[i];
      if (currentTime >= cue.startTime && currentTime <= cue.endTime) {
        return cue;
      }
    }
    return null;
  }, [secondaryCues, currentTime]);

  // Sample Text Generators for Instant Visual Confirmation during Swipes / Previews
  const getSamplePrimarySubtitleText = useCallback(() => {
    if (activeTrack?.language === "ar") {
      return "هذا النص التجريبي هنا";
    }
    return "Das ist ein Text hier";
  }, [activeTrack]);

  const getSampleSecondarySubtitleText = useCallback(() => {
    if (secondaryTrack?.language === "de" || secondaryTrack?.language === "en") {
      return "Das ist ein Text hier";
    }
    return "هذا النص التجريبي هنا";
  }, [secondaryTrack]);

  // Robust, Non-repeating 1-to-1 Mapping between Primary Cues and Secondary (e.g. Arabic) Cues
  const secondaryCueMap = useMemo(() => {
    const map = new Map<string, SubtitleCue>();
    if (!showDualSubtitles || activeCues.length === 0 || secondaryCues.length === 0) {
      return map;
    }

    // 1. Direct ID matching if tracks share cue IDs (e.g., translated track cloned from original)
    const hasSharedIds = activeCues.some((ac) => secondaryCues.some((sc) => sc.id === ac.id));
    if (hasSharedIds) {
      const secIdMap = new Map(secondaryCues.map((sc) => [sc.id, sc]));
      for (const cue of activeCues) {
        const match = secIdMap.get(cue.id);
        if (match) {
          map.set(cue.id, match);
        }
      }
      return map;
    }

    // 2. Parallel / Translated track matching (same cue count & aligned timestamps)
    if (activeCues.length === secondaryCues.length) {
      let isIndexAligned = true;
      for (let i = 0; i < activeCues.length; i++) {
        if (Math.abs(activeCues[i].startTime - secondaryCues[i].startTime) > 2.5) {
          isIndexAligned = false;
          break;
        }
      }
      if (isIndexAligned) {
        for (let i = 0; i < activeCues.length; i++) {
          map.set(activeCues[i].id, secondaryCues[i]);
        }
        return map;
      }
    }

    // 3. Temporal Overlap & Proximity matching (ensuring NO duplicate cues across different sentences)
    const usedSecondaryIds = new Set<string>();

    for (const cue of activeCues) {
      let bestMatch: SubtitleCue | null = null;
      let maxOverlap = 0;

      for (const sc of secondaryCues) {
        if (usedSecondaryIds.has(sc.id)) continue;
        const overlapStart = Math.max(cue.startTime, sc.startTime);
        const overlapEnd = Math.min(cue.endTime, sc.endTime);
        const overlap = Math.max(0, overlapEnd - overlapStart);

        if (overlap > maxOverlap) {
          maxOverlap = overlap;
          bestMatch = sc;
        }
      }

      const cueDuration = Math.max(0.1, cue.endTime - cue.startTime);
      if (bestMatch && (maxOverlap >= 0.2 || maxOverlap / cueDuration >= 0.25)) {
        map.set(cue.id, bestMatch);
        usedSecondaryIds.add(bestMatch.id);
      } else {
        // Fallback: Closest midpoint if within 0.8s
        let closestMatch: SubtitleCue | null = null;
        let minDiff = Infinity;
        const cueMid = (cue.startTime + cue.endTime) / 2;

        for (const sc of secondaryCues) {
          if (usedSecondaryIds.has(sc.id)) continue;
          const scMid = (sc.startTime + sc.endTime) / 2;
          const diff = Math.abs(cueMid - scMid);
          if (diff < 0.8 && diff < minDiff) {
            minDiff = diff;
            closestMatch = sc;
          }
        }

        if (closestMatch) {
          map.set(cue.id, closestMatch);
          usedSecondaryIds.add(closestMatch.id);
        }
      }
    }

    return map;
  }, [showDualSubtitles, activeCues, secondaryCues]);

  const cancelTranscriptScrollAnim = useCallback(() => {
    if (transcriptScrollAnimRef.current !== null) {
      cancelAnimationFrame(transcriptScrollAnimRef.current);
      transcriptScrollAnimRef.current = null;
    }
  }, []);

  const isActiveCueOutsideViewport = useCallback((): boolean => {
    const container = transcriptContainerRef.current;
    if (!container) return false;
    const element =
      activeCueRef.current ||
      (container.querySelector('[data-active-cue="true"]') as HTMLElement | null);
    if (!element) return false;
    const containerRect = container.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();
    if (containerRect.height === 0 || elementRect.height === 0) return false;
    const relativeTop = elementRect.top - containerRect.top;
    const relativeBottom = elementRect.bottom - containerRect.top;
    return relativeBottom < 12 || relativeTop > containerRect.height - 12;
  }, []);

  const pauseTranscriptAutoScroll = useCallback((durationMs: number) => {
    cancelTranscriptScrollAnim();
    const targetUntil = Date.now() + durationMs;
    if (targetUntil > transcriptPauseUntilRef.current) {
      transcriptPauseUntilRef.current = targetUntil;
    }
    setShowJumpToActiveCue(isActiveCueOutsideViewport());
  }, [cancelTranscriptScrollAnim, isActiveCueOutsideViewport]);

  // Adaptive eased transcript scroll:
  // - Freezes instantly while hovering (mouse), touching/scrolling, or clicking a cue (double-click safe)
  // - Uses cancellable ~500ms ease-out animation to gently place the active cue around the upper third (~30%)
  const scrollToActiveCue = useCallback((instant = false, force = false) => {
    const container = transcriptContainerRef.current;
    if (!container) return;
    const element =
      activeCueRef.current ||
      (container.querySelector('[data-active-cue="true"]') as HTMLElement | null);
    if (!element) return;

    const containerRect = container.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();

    if (containerRect.height === 0 || elementRect.height === 0) return;

    const now = Date.now();
    const isFrozen =
      !force &&
      (isTranscriptHoveredRef.current ||
        now < transcriptPauseUntilRef.current ||
        now < transcriptCueClickPauseUntilRef.current);

    if (isFrozen) {
      cancelTranscriptScrollAnim();
      setShowJumpToActiveCue(isActiveCueOutsideViewport());
      return;
    }

    const relativeTop = elementRect.top - containerRect.top;

    // Always center the active cue vertically inside the visible container (unless taller than container)
    const rawTarget =
      elementRect.height >= container.clientHeight - 40
        ? container.scrollTop + relativeTop - 20
        : container.scrollTop + relativeTop - container.clientHeight / 2 + element.clientHeight / 2;
    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    const clampedTarget = Math.min(maxScroll, Math.max(0, rawTarget));

    setShowJumpToActiveCue(false);
    cancelTranscriptScrollAnim();

    if (Math.abs(clampedTarget - container.scrollTop) < 1) return;

    if (instant) {
      container.scrollTop = clampedTarget;
      return;
    }

    const startScrollTop = container.scrollTop;
    const distance = clampedTarget - startScrollTop;
    const duration = 500;
    const startTime = performance.now();

    const step = (ts: number) => {
      const elapsed = ts - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      container.scrollTop = startScrollTop + distance * eased;
      if (progress < 1) {
        transcriptScrollAnimRef.current = requestAnimationFrame(step);
      } else {
        transcriptScrollAnimRef.current = null;
      }
    };

    transcriptScrollAnimRef.current = requestAnimationFrame(step);
  }, [cancelTranscriptScrollAnim, isActiveCueOutsideViewport]);

  const scheduleTranscriptResume = useCallback((delayMs = 280) => {
    if (transcriptResumeTimerRef.current !== null) {
      window.clearTimeout(transcriptResumeTimerRef.current);
    }
    transcriptResumeTimerRef.current = window.setTimeout(() => {
      transcriptResumeTimerRef.current = null;
      if (!autoScrollTranscript || !showTranscriptPanel || sidePanelView !== "transcript") return;
      if (isTranscriptHoveredRef.current) return;
      const now = Date.now();
      if (now < transcriptPauseUntilRef.current || now < transcriptCueClickPauseUntilRef.current) return;
      scrollToActiveCue(false);
    }, delayMs);
  }, [autoScrollTranscript, showTranscriptPanel, sidePanelView, scrollToActiveCue]);

  useEffect(() => {
    return () => {
      cancelTranscriptScrollAnim();
      if (transcriptResumeTimerRef.current !== null) {
        window.clearTimeout(transcriptResumeTimerRef.current);
      }
    };
  }, [cancelTranscriptScrollAnim]);

  const triggerNavTranscriptScroll = useCallback(() => {
    transcriptPauseUntilRef.current = 0;
    transcriptCueClickPauseUntilRef.current = 0;
    if (transcriptResumeTimerRef.current !== null) {
      window.clearTimeout(transcriptResumeTimerRef.current);
      transcriptResumeTimerRef.current = null;
    }
    if (!showTranscriptPanel || sidePanelView !== "transcript") return;
    forceNextTranscriptScrollRef.current = true;
    requestAnimationFrame(() => {
      if (forceNextTranscriptScrollRef.current) {
        forceNextTranscriptScrollRef.current = false;
        scrollToActiveCue(false, true);
      }
    });
  }, [showTranscriptPanel, sidePanelView, scrollToActiveCue]);

  // Continuous playback auto-scroll when current cue changes (respects hover/touch/click freeze unless arrow/nav forced)
  useEffect(() => {
    if (forceNextTranscriptScrollRef.current && showTranscriptPanel && sidePanelView === "transcript") {
      forceNextTranscriptScrollRef.current = false;
      scrollToActiveCue(false, true);
      return;
    }
    if (autoScrollTranscript && showTranscriptPanel && sidePanelView === "transcript") {
      scrollToActiveCue(false);
    } else {
      setShowJumpToActiveCue(false);
    }
  }, [currentCue, autoScrollTranscript, showTranscriptPanel, sidePanelView, scrollToActiveCue]);

  // Instant positioning without animation whenever the transcript panel is opened or made active
  useEffect(() => {
    if (autoScrollTranscript && showTranscriptPanel && sidePanelView === "transcript") {
      const rafId = requestAnimationFrame(() => {
        scrollToActiveCue(true);
      });
      const timeoutId = window.setTimeout(() => {
        scrollToActiveCue(true);
      }, 40);
      return () => {
        cancelAnimationFrame(rafId);
        window.clearTimeout(timeoutId);
      };
    }
  }, [autoScrollTranscript, showTranscriptPanel, sidePanelView, activeTrackId, scrollToActiveCue]);

  // Get user-configured Gemini API key from Settings / localStorage
  const getSavedGeminiKey = (): string => {
    return (
      localStorage.getItem("settings_gemini_api_key") ||
      localStorage.getItem("gemini_api_key") ||
      localStorage.getItem("user_gemini_key") ||
      localStorage.getItem("GEMINI_API_KEY") ||
      ""
    ).trim();
  };

  // Translate Subtitle Track with Gemini AI
  const handleTranslateTrackWithGemini = async (targetLang = "ar") => {
    if (!currentFile || !activeTrack) {
      setErrorMsg("يرجى اختيار مسار ترجمة أصلي أولاً لترجمته");
      return;
    }

    setIsTranslatingTrack(true);
    setErrorMsg(null);

    const savedKey = getSavedGeminiKey();
    const activeToken = token || (typeof window !== "undefined" ? localStorage.getItem("app_auth_token") : null);

    try {
      const fileIdParam = encodeURIComponent(currentFile.id);
      const isBookMedia = Boolean(currentFile.bookContext || currentFile.id.startsWith("book-media-"));
      const res = await fetch(`/api/media/${fileIdParam}/translate-subtitles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
          ...(savedKey ? { "x-gemini-key": savedKey } : {})
        },
        body: JSON.stringify({
          trackId: activeTrack.id,
          targetLanguage: targetLang,
          sourceLanguage: activeTrack.language || "de",
          selectedModel: selectedAiModel,
          customPrompt: translateCustomPrompt.trim() || undefined,
          customApiKey: savedKey || undefined,
          geminiApiKey: savedKey || undefined,
          userApiKey: savedKey || undefined,
          cues: (activeTrack.cues && activeTrack.cues.length > 0) ? activeTrack.cues : undefined,
          isBookMedia
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "فشلت ترجمة المسار عبر Gemini AI");
      }

      const data = await res.json();
      setSuccessMsg(data.message || `تم إنشاء الترجمة العربية بنجاح وتفعيل الترجمة المزدوجة! 🇸🇦⚡`);

      if (data.file) {
        setCurrentFile((prev) =>
          prev && (prev.id === currentFile.id || prev.id === data.file.id)
            ? {
                ...prev,
                ...data.file,
                url: data.file.url || prev.url,
                type: data.file.type || prev.type,
                title: data.file.title || prev.title,
                bookContext: prev.bookContext
              }
            : data.file
        );
        if (isBookMedia) {
          syncBookMediaSubtitlesInCache(currentFile.id, data.file.subtitles || [], {
            primaryTrackId: data.file.primaryTrackId ?? activeTrack?.id,
            secondaryTrackId: data.file.secondaryTrackId ?? data.track?.id,
            showDualSubtitles: data.file.showDualSubtitles ?? true
          });
        } else {
          setFiles(prev => {
            const exists = prev.some(f => f.id === data.file.id || f.id === currentFile.id);
            if (exists) {
              return prev.map(f => (f.id === data.file.id || f.id === currentFile.id) ? { ...f, ...data.file } : f);
            }
            return [data.file, ...prev];
          });
        }
      }

      // Automatically set the new translated track as secondary track for dual subtitles!
      if (data.track && currentFile) {
        const primaryId = activeTrack?.id || currentFile.subtitles?.[0]?.id || null;
        const secondaryId = data.track.id;
        activeTrackIdRef.current = primaryId;
        secondaryTrackIdRef.current = secondaryId;
        if (primaryId) setActiveTrackId(primaryId);
        setSecondaryTrackId(secondaryId);
        commitSubtitleVisibility(
          Boolean(primaryId),
          Boolean(secondaryId),
          { hasPrimary: Boolean(primaryId), hasSecondary: Boolean(secondaryId) }
        );
        saveSubtitlePreferences(currentFile.id, primaryId, secondaryId);
        saveSubtitlePreferencesToServer(currentFile.id, primaryId, secondaryId, true);
      }
      setShowTranslateModal(false);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "حدث خطأ أثناء ترجمة مسار الترجمة بالذكاء الاصطناعي");
    } finally {
      setIsTranslatingTrack(false);
    }
  };

  // Folder Upload Handler (Uploads entire folder with automatic folder creation & assignment)
  const handleFolderUploadSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const validMediaExtensions = [".mp4", ".webm", ".mkv", ".mov", ".avi", ".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac", ".m4v", ".3gp"];
    const mediaFiles: File[] = [];
    let detectedFolderName = "";

    for (let i = 0; i < fileList.length; i++) {
      const file = fileList[i];
      const name = file.name.toLowerCase();
      const isMedia = file.type.startsWith("video/") || file.type.startsWith("audio/") || validMediaExtensions.some((ext) => name.endsWith(ext));
      if (isMedia) {
        mediaFiles.push(file);
      }
      if (!detectedFolderName && (file as any).webkitRelativePath) {
        const parts = (file as any).webkitRelativePath.split("/");
        if (parts.length > 1) {
          detectedFolderName = parts[0];
        }
      }
    }

    if (mediaFiles.length === 0) {
      setErrorMsg("لم يتم العثور على ملفات وسائط (فيديو أو صوت) مدعومة داخل المجلد المحدد");
      e.target.value = "";
      return;
    }

    let targetFolderId: string | null = activeFolderId;
    if (detectedFolderName) {
      const existing = folders.find((f) => f.name.trim().toLowerCase() === detectedFolderName.trim().toLowerCase());
      if (existing) {
        targetFolderId = existing.id;
      } else {
        const newFolder: MediaFolder = {
          id: `folder-${Date.now()}`,
          name: detectedFolderName,
          createdAt: new Date().toISOString()
        };
        setFolders((prev) => [...prev, newFolder]);
        apiFetch("/api/media/folders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(newFolder)
        }).catch((err) => console.error("Error creating folder on server:", err));
        targetFolderId = newFolder.id;
      }
    }

    handleUploadFiles(mediaFiles, targetFolderId, detectedFolderName || undefined);
    e.target.value = "";
  };

  // Upload handler for Media Files (with folder binding & progress labels)
  const handleUploadFiles = (fileList: FileList | File[], targetFolderId?: string | null, customFolderName?: string) => {
    if (!fileList || fileList.length === 0) return;

    const filesArray = Array.from(fileList);
    const validMediaExtensions = [".mp4", ".webm", ".mkv", ".mov", ".avi", ".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac", ".m4v", ".3gp"];
    const mediaFiles = filesArray.filter(f => {
      const name = f.name.toLowerCase();
      return f.type.startsWith("video/") || f.type.startsWith("audio/") || validMediaExtensions.some(ext => name.endsWith(ext));
    });

    if (mediaFiles.length === 0) {
      setErrorMsg("يرجى اختيار ملفات فيديو أو صوت مدعومة");
      return;
    }

    const folderToUse = targetFolderId !== undefined ? targetFolderId : activeFolderId;
    const destFolder = folders.find(f => f.id === folderToUse);
    const folderLabel = customFolderName || (destFolder ? destFolder.name : null);

    setUploadingFolderName(folderLabel);
    setUploadingFileName(mediaFiles.length === 1 ? mediaFiles[0].name : `${mediaFiles.length} ملفات`);
    setErrorMsg(null);
    setSuccessMsg(null);
    setUploading(true);
    setUploadProgress(0);

    const formData = new FormData();
    for (let i = 0; i < mediaFiles.length; i++) {
      formData.append("files", mediaFiles[i]);
    }

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/media/upload", true);
    const activeToken = token || (typeof window !== "undefined" ? localStorage.getItem("app_auth_token") : null);
    if (activeToken) {
      xhr.setRequestHeader("Authorization", `Bearer ${activeToken}`);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const percent = Math.round((event.loaded / event.total) * 100);
        setUploadProgress(percent);
      }
    };

    xhr.onload = () => {
      setUploading(false);
      setUploadingFolderName(null);
      setUploadingFileName(null);
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const res = JSON.parse(xhr.responseText);
          setSuccessMsg(res.message || "تم رفع الملفات بنجاح! 📁");
          fetchMediaFiles();
          if (res.files && res.files.length > 0) {
            if (folderToUse) {
              setFileFolderMap((prev) => {
                const next = { ...prev };
                res.files.forEach((f: MediaFile) => {
                  next[f.id] = folderToUse;
                });
                return next;
              });

              // Persist mapping to server
              const fileIds = res.files.map((f: any) => f.id);
              apiFetch("/api/media/folders/move-files", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ fileIds, targetFolderId: folderToUse })
              }).catch((err) => console.error("Error moving files to folder on server:", err));
            }
            setCurrentFile(res.files[0]);
            setIsPlaying(true);
          }
        } catch {
          fetchMediaFiles();
        }
      } else {
        try {
          const errRes = JSON.parse(xhr.responseText);
          setErrorMsg(errRes.error || "فشل رفع الملف");
        } catch {
          setErrorMsg("حدث خطأ أثناء رفع الملف إلى السيرفر");
        }
      }
    };

    xhr.onerror = () => {
      setUploading(false);
      setUploadingFolderName(null);
      setUploadingFileName(null);
      setErrorMsg("حدث خطأ في الاتصال بالسيرفر أثناء الرفع");
    };

    xhr.send(formData);
  };

  // Subtitle File Upload / Parse Handler
  const handleSubtitleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentFile) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      if (!text) {
        setErrorMsg("ملف الترجمة فارغ");
        return;
      }

      const parsedCues = parseSubtitleContent(text);
      if (parsedCues.length === 0) {
        setErrorMsg("تعذر قراءة مقاطع الترجمة من هذا الملف. تأكد من أنه بصيغة SRT أو VTT صحيحة.");
        return;
      }

      const defaultLabel = formatSubtitleTrackProtocol("UPL", "de");
      await saveSubtitleTrackToServer(currentFile.id, defaultLabel, parsedCues, "uploaded");
      setShowSubtitleUploadModal(false);
      setPastedSubtitleText("");
    };

    reader.onerror = () => {
      setErrorMsg("حدث خطأ أثناء قراءة ملف الترجمة");
    };

    reader.readAsText(file, "UTF-8");
    e.target.value = "";
  };

  // Subtitle Text Paste Handler
  const handleSavePastedSubtitles = async () => {
    if (!currentFile || !pastedSubtitleText.trim()) return;

    const parsedCues = parseSubtitleContent(pastedSubtitleText);
    if (parsedCues.length === 0) {
      setErrorMsg("تعذر استخراج المقاطع الزمنية من النص. تأكد من كتابة الوقت بتنسيق SRT مثل 00:00:01 --> 00:00:04");
      return;
    }

    const label = subtitleTrackLabel.trim() || formatSubtitleTrackProtocol("UPL", "de");
    await saveSubtitleTrackToServer(currentFile.id, label, parsedCues, "manual");
    setShowSubtitleUploadModal(false);
    setPastedSubtitleText("");
    setSubtitleTrackLabel("");
  };

  // AI Generate Subtitles
  const handleGenerateAiSubtitles = async () => {
    if (!currentFile) return;
    setIsAiGenerating(true);
    setErrorMsg(null);

    const savedKey = getSavedGeminiKey();
    const activeToken = token || (typeof window !== "undefined" ? localStorage.getItem("app_auth_token") : null);

    try {
      const res = await fetch(`/api/media/${encodeURIComponent(currentFile.id)}/generate-subtitles`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
          ...(savedKey ? { "x-gemini-key": savedKey } : {})
        },
        body: JSON.stringify({
          language: aiSubtitleLang,
          promptHint: aiPromptHint.trim(),
          fullText: pastedSubtitleText.trim(),
          selectedModel: selectedAiModel,
          customApiKey: savedKey || undefined,
          geminiApiKey: savedKey || undefined,
          userApiKey: savedKey || undefined
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "فشل توليد الترجمة بالذكاء الاصطناعي");
      }

      const data = await res.json();
      setSuccessMsg("تم توليد الترجمة الذكية بنجاح وربطها بالمقطع! ⚡");
      
      // Update state
      if (data.file) {
        setCurrentFile(data.file);
        setFiles(prev => prev.map(f => f.id === data.file.id ? data.file : f));
      }
      if (data.track) {
        setActiveTrackId(data.track.id);
      }
      setShowSubtitleUploadModal(false);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "حدث خطأ أثناء توليد الترجمة بالذكاء الاصطناعي");
    } finally {
      setIsAiGenerating(false);
    }
  };

  // Save Subtitle Track to Server (supports adding new track or updating existing track by trackId)
  const saveSubtitleTrackToServer = async (
    mediaId: string,
    label: string,
    cues: SubtitleCue[],
    source: "uploaded" | "ai" | "manual" | "transcribe",
    trackId?: string,
    options?: {
      asPrimary?: boolean;
      language?: string;
    }
  ) => {
    // Optimistic local state update for instant UI response (sorted & non-overlapping)
    const cleanCues = normalizeCuesOrderAndOverlaps(
      cues.map((c, idx) => ({
        id: c.id || `cue-${idx + 1}`,
        startTime: Math.max(0, parseFloat(String(c.startTime)) || 0),
        endTime: Math.max(0.1, parseFloat(String(c.endTime)) || 1),
        text: (c.text || "").trim(),
        ...(c.characterId ? { characterId: c.characterId } : {}),
        ...(c.characterName ? { characterName: c.characterName } : {}),
        ...(c.characterAvatarUrl ? { characterAvatarUrl: c.characterAvatarUrl } : {})
      })).filter((c) => c.text.length > 0)
    );

    const shouldBePrimary = options?.asPrimary !== undefined
      ? options.asPrimary
      : (source === "transcribe" || label.includes("_TRN_") || !activeTrackIdRef.current);

    const trackLanguage = options?.language || (source === "transcribe" || label.includes("_TRN_") ? "de" : "de");

    let createdTrackId = trackId;

    setCurrentFile((prev) => {
      if (!prev || prev.id !== mediaId) return prev;
      const existingSubs = prev.subtitles ? [...prev.subtitles] : [];
      let updatedSubs: MediaSubtitleTrack[];

      if (trackId && existingSubs.some((t) => t.id === trackId)) {
        updatedSubs = existingSubs.map((t) =>
          t.id === trackId ? { ...t, cues: cleanCues, label: label || t.label } : t
        );
      } else {
        const fallbackLabel = formatSubtitleTrackProtocol(source || "uploaded", trackLanguage);
        createdTrackId = trackId || `sub-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        const dummyTrack: MediaSubtitleTrack = {
          id: createdTrackId,
          label: label || fallbackLabel,
          language: trackLanguage,
          cues: cleanCues,
          source,
          uploadedAt: new Date().toISOString()
        };
        updatedSubs = [dummyTrack, ...existingSubs];
      }

      let updatedPrimary = prev.primaryTrackId;
      let updatedSecondary = prev.secondaryTrackId;
      let updatedDual = prev.showDualSubtitles;

      if (!trackId && createdTrackId) {
        if (shouldBePrimary) {
          const oldPrimary = prev.primaryTrackId || activeTrackIdRef.current;
          updatedPrimary = createdTrackId;
          // If there was an existing primary, preserve it as secondary so existing track is not lost
          if (oldPrimary && oldPrimary !== createdTrackId) {
            updatedSecondary = oldPrimary;
            updatedDual = true;
          }
        } else {
          updatedSecondary = createdTrackId;
          updatedDual = true;
        }
      }

      const updatedFile = {
        ...prev,
        subtitles: updatedSubs,
        primaryTrackId: updatedPrimary,
        secondaryTrackId: updatedSecondary,
        showDualSubtitles: updatedDual
      };
      setFiles((fList) => fList.map((f) => (f.id === mediaId ? updatedFile : f)));
      return updatedFile;
    });

    try {
      const isBookMedia = Boolean(
        currentFileRef.current?.bookContext || mediaId.startsWith("book-media-")
      );
      const res = await apiFetch(`/api/media/${encodeURIComponent(mediaId)}/subtitles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label,
          cues: cleanCues,
          source,
          trackId,
          language: trackLanguage,
          asPrimary: shouldBePrimary,
          isBookMedia
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || "فشل حفظ ملف الترجمة على السيرفر");
      }
      const data = await res.json();

      setSuccessMsg(`تم حفظ وتحديث الترجمة بنجاح! (${cleanCues.length} مقطع)`);

      const actualTrackId = data.track?.id || createdTrackId;

      if (data.file) {
        setCurrentFile((prev) => {
          if (!prev || prev.id !== data.file.id) return prev;
          const mergedSubtitles = Array.isArray(data.file.subtitles) ? data.file.subtitles : prev.subtitles;
          const nextPrimary = shouldBePrimary
            ? actualTrackId || data.file.primaryTrackId
            : prev.primaryTrackId || data.file.primaryTrackId;
          const nextSecondary =
            shouldBePrimary && prev.primaryTrackId && prev.primaryTrackId !== actualTrackId
              ? prev.primaryTrackId
              : prev.secondaryTrackId || data.file.secondaryTrackId;
          const nextDual =
            data.file.showDualSubtitles !== undefined ? data.file.showDualSubtitles : prev.showDualSubtitles;
          if (prev.bookContext || prev.id.startsWith("book-media-")) {
            syncBookMediaSubtitlesInCache(prev.id, mergedSubtitles || [], {
              primaryTrackId: nextPrimary,
              secondaryTrackId: nextSecondary,
              showDualSubtitles: nextDual
            });
          }
          return {
            ...prev,
            ...data.file,
            url: data.file.url || prev.url,
            type: data.file.type || prev.type,
            title: data.file.title || prev.title,
            bookContext: prev.bookContext,
            subtitles: mergedSubtitles,
            primaryTrackId: nextPrimary,
            secondaryTrackId: nextSecondary,
            showDualSubtitles: nextDual
          };
        });
        setFiles((prev) =>
          prev.map((f) =>
            f.id === data.file.id
              ? {
                  ...f,
                  subtitles: data.file.subtitles || f.subtitles,
                  primaryTrackId: data.file.primaryTrackId,
                  secondaryTrackId: data.file.secondaryTrackId
                }
              : f
          )
        );
      }

      if (actualTrackId && !trackId) {
        if (shouldBePrimary) {
          const oldPrimary = activeTrackIdRef.current;
          activeTrackIdRef.current = actualTrackId;
          setActiveTrackId(actualTrackId);

          if (oldPrimary && oldPrimary !== actualTrackId) {
            secondaryTrackIdRef.current = oldPrimary;
            setSecondaryTrackId(oldPrimary);
            commitSubtitleVisibility(true, true, { hasPrimary: true, hasSecondary: true });
            saveSubtitlePreferences(mediaId, actualTrackId, oldPrimary);
            saveSubtitlePreferencesToServer(mediaId, actualTrackId, oldPrimary, true);
          } else {
            const hasSec = Boolean(secondaryTrackIdRef.current && secondaryTrackIdRef.current !== actualTrackId);
            commitSubtitleVisibility(true, hasSec && showDualSubtitlesRef.current, { hasPrimary: true, hasSecondary: hasSec });
            saveSubtitlePreferences(mediaId, actualTrackId, secondaryTrackIdRef.current);
            saveSubtitlePreferencesToServer(mediaId, actualTrackId, secondaryTrackIdRef.current, hasSec);
          }
        } else {
          if (!activeTrackIdRef.current) {
            activeTrackIdRef.current = actualTrackId;
            setActiveTrackId(actualTrackId);
            commitSubtitleVisibility(true, false, { hasPrimary: true, hasSecondary: false });
          } else if (actualTrackId !== activeTrackIdRef.current) {
            secondaryTrackIdRef.current = actualTrackId;
            setSecondaryTrackId(actualTrackId);
            commitSubtitleVisibility(showPrimarySubtitleRef.current, true, { hasPrimary: true, hasSecondary: true });
            saveSubtitlePreferences(mediaId, activeTrackIdRef.current, actualTrackId);
            saveSubtitlePreferencesToServer(mediaId, activeTrackIdRef.current, actualTrackId, true);
          }
        }
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "حدث خطأ أثناء حفظ الترجمة");
    }
  };

  // Confirm & Execute Subtitle Track Deletion
  const executeDeleteSubtitleTrack = async (trackId: string) => {
    const targetFile = currentFileRef.current || currentFile;
    if (!targetFile) return;

    try {
      const res = await apiFetch(`/api/media/${encodeURIComponent(targetFile.id)}/subtitles/${encodeURIComponent(trackId)}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        throw new Error(errData?.error || "فشل حذف مسار الترجمة");
      }
      const data = await res.json();

      setSuccessMsg("تم حذف مسار الترجمة بنجاح");
      const remaining: MediaSubtitleTrack[] = Array.isArray(data.file?.subtitles)
        ? data.file.subtitles
        : (targetFile.subtitles || []).filter((t) => t.id !== trackId);

      const nextPrimary =
        data.file?.primaryTrackId !== undefined
          ? data.file.primaryTrackId
          : activeTrackIdRef.current === trackId
          ? remaining[0]?.id
          : activeTrackIdRef.current || undefined;

      const nextSecondary =
        data.file?.secondaryTrackId !== undefined
          ? data.file.secondaryTrackId
          : secondaryTrackIdRef.current === trackId
          ? remaining.find((t) => t.id !== nextPrimary)?.id
          : secondaryTrackIdRef.current || undefined;

      const nextDual = Boolean(nextSecondary && remaining.length >= 2 && (data.file?.showDualSubtitles ?? showDualSubtitles));

      setCurrentFile((prev) =>
        prev
          ? {
              ...prev,
              ...(data.file || {}),
              url: data.file?.url || prev.url,
              type: data.file?.type || prev.type,
              title: data.file?.title || prev.title,
              bookContext: prev.bookContext,
              subtitles: remaining,
              primaryTrackId: nextPrimary,
              secondaryTrackId: nextSecondary,
              showDualSubtitles: nextDual
            }
          : prev
      );
      setFiles((prev) =>
        prev.map((f) =>
          f.id === targetFile.id
            ? {
                ...f,
                subtitles: remaining,
                primaryTrackId: nextPrimary,
                secondaryTrackId: nextSecondary,
                showDualSubtitles: nextDual
              }
            : f
        )
      );

      activeTrackIdRef.current = nextPrimary || null;
      setActiveTrackId(nextPrimary || null);
      secondaryTrackIdRef.current = nextSecondary || null;
      setSecondaryTrackId(nextSecondary || null);
      commitSubtitleVisibility(
        Boolean(nextPrimary) && showPrimarySubtitleRef.current,
        Boolean(nextSecondary) && nextDual,
        { hasPrimary: Boolean(nextPrimary), hasSecondary: Boolean(nextSecondary) }
      );
      saveSubtitlePreferences(targetFile.id, nextPrimary || null, nextSecondary || null);

      if (targetFile.bookContext || targetFile.id.startsWith("book-media-")) {
        syncBookMediaSubtitlesInCache(targetFile.id, remaining, {
          primaryTrackId: nextPrimary,
          secondaryTrackId: nextSecondary,
          showDualSubtitles: nextDual
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message || "حدث خطأ أثناء حذف الترجمة");
    }
  };

  // Delete Subtitle Track (opens in-app confirmation modal)
  const handleDeleteSubtitleTrack = (trackId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const targetFile = currentFileRef.current || currentFile;
    if (!targetFile) return;
    const foundTrack = (targetFile.subtitles || []).find((t) => t.id === trackId);
    if (foundTrack) {
      setTrackToDelete(foundTrack);
    } else {
      executeDeleteSubtitleTrack(trackId);
    }
  };

  // Open Cue Edit Modal
  const handleOpenEditCue = (cue: SubtitleCue) => {
    originalCueTimesRef.current = {
      id: cue.id,
      startTime: cue.startTime,
      endTime: cue.endTime,
      text: cue.text
    };
    setEditingCue({ ...cue });
    setSyncWithSecondaryTrack(Boolean(secondaryTrack && secondaryTrack.id !== activeTrackId));
  };

  // Add new Cue at current timestamp
  const handleAddNewCueAtCurrentTime = () => {
    if (!currentFile || !activeTrack) {
      setShowSubtitleUploadModal(true);
      return;
    }

    const start = Math.round(currentTime * 10) / 10;
    const newCue: SubtitleCue = {
      id: `cue-${Date.now()}`,
      startTime: start,
      endTime: start + 3,
      text: "اكتب نص الترجمة هنا..."
    };

    const updatedCues = [...activeTrack.cues, newCue].sort((a, b) => a.startTime - b.startTime);
    saveSubtitleTrackToServer(currentFile.id, activeTrack.label, updatedCues, "manual", activeTrack.id);
    handleOpenEditCue(newCue);
  };

  const findMatchingSecondaryCue = (
    primaryCue: SubtitleCue,
    origTimes?: { id?: string; startTime: number; endTime: number }
  ): SubtitleCue | undefined => {
    if (!secondaryTrack || !activeTrack || secondaryTrack.id === activeTrack.id || secondaryTrack.cues.length === 0) {
      return undefined;
    }

    const lookupStart = origTimes ? origTimes.startTime : primaryCue.startTime;
    const lookupEnd = origTimes ? origTimes.endTime : primaryCue.endTime;

    let matchingSecCue: SubtitleCue | undefined = secondaryCueMap.get(primaryCue.id);

    if (!matchingSecCue) {
      matchingSecCue = secondaryTrack.cues.find((sc) => sc.id === primaryCue.id);
    }

    if (!matchingSecCue) {
      let bestMatchIdx = -1;
      let maxOverlap = 0;
      secondaryTrack.cues.forEach((sc, idx) => {
        const overlapStart = Math.max(sc.startTime, lookupStart);
        const overlapEnd = Math.min(sc.endTime, lookupEnd);
        const overlap = Math.max(0, overlapEnd - overlapStart);
        if (overlap > maxOverlap) {
          maxOverlap = overlap;
          bestMatchIdx = idx;
        }
      });
      if (bestMatchIdx !== -1 && maxOverlap > 0.1) {
        matchingSecCue = secondaryTrack.cues[bestMatchIdx];
      }
    }

    if (!matchingSecCue) {
      let bestMatchIdx = -1;
      let minDiff = Infinity;
      secondaryTrack.cues.forEach((sc, idx) => {
        const diff = Math.abs(sc.startTime - lookupStart);
        if (diff < minDiff && diff < 3.0) {
          minDiff = diff;
          bestMatchIdx = idx;
        }
      });
      if (bestMatchIdx !== -1) {
        matchingSecCue = secondaryTrack.cues[bestMatchIdx];
      }
    }

    return matchingSecCue;
  };

  // Save edited cue with optional synchronization & text editing on secondary track
  const handleSaveEditedCue = (
    cueToSave?: SubtitleCue,
    shouldSyncSecondary?: boolean,
    updatedSecondaryText?: string
  ) => {
    const targetCue = cueToSave || editingCue;
    if (!targetCue || !currentFile || !activeTrack) return;

    const doSync = shouldSyncSecondary !== undefined ? shouldSyncSecondary : syncWithSecondaryTrack;
    const cleanStartTime = Math.max(0, Math.round(targetCue.startTime * 10) / 10);
    const cleanEndTime = Math.max(cleanStartTime + 0.2, Math.round(targetCue.endTime * 10) / 10);

    const cleanCue: SubtitleCue = {
      ...targetCue,
      startTime: cleanStartTime,
      endTime: cleanEndTime,
      text: targetCue.text.trim()
    };

    const updatedCues = activeTrack.cues
      .map((c) => (c.id === cleanCue.id ? cleanCue : c))
      .sort((a, b) => a.startTime - b.startTime);

    saveSubtitleTrackToServer(currentFile.id, activeTrack.label, updatedCues, "manual", activeTrack.id);

    if (secondaryTrack && secondaryTrack.id !== activeTrack.id) {
      const origTimes = originalCueTimesRef.current || {
        startTime: cleanStartTime,
        endTime: cleanEndTime,
        id: cleanCue.id,
        text: cleanCue.text
      };

      const matchingSecCue = findMatchingSecondaryCue(cleanCue, origTimes);
      const cleanSecText = updatedSecondaryText !== undefined ? updatedSecondaryText.trim() : undefined;

      if (matchingSecCue) {
        const textChanged = cleanSecText !== undefined && cleanSecText !== matchingSecCue.text;
        if (doSync || textChanged) {
          const targetSecId = matchingSecCue.id;
          const updatedSecCues = secondaryTrack.cues
            .map((sc) => {
              if (sc.id === targetSecId) {
                return {
                  ...sc,
                  ...(doSync ? { startTime: cleanStartTime, endTime: cleanEndTime } : {}),
                  ...(cleanSecText !== undefined ? { text: cleanSecText } : {})
                };
              }
              return sc;
            })
            .sort((a, b) => a.startTime - b.startTime);

          saveSubtitleTrackToServer(currentFile.id, secondaryTrack.label, updatedSecCues, "manual", secondaryTrack.id);
          if (doSync) {
            triggerHud("تمت مزامنة الترجمة الثانية ✓", "⚡");
          }
        }
      } else if (cleanSecText) {
        const newSecCue: SubtitleCue = {
          id: `${cleanCue.id}-sec-${Date.now()}`,
          startTime: cleanStartTime,
          endTime: cleanEndTime,
          text: cleanSecText
        };
        const updatedSecCues = [...secondaryTrack.cues, newSecCue].sort((a, b) => a.startTime - b.startTime);
        saveSubtitleTrackToServer(currentFile.id, secondaryTrack.label, updatedSecCues, "manual", secondaryTrack.id);
      }
    }

    setEditingCue(null);
    originalCueTimesRef.current = null;
  };

  // Split a long cue into 2+ smaller cues (and optionally split synced secondary cue cleanly)
  const handleSaveSplitCues = async (
    originalCueId: string,
    splitCues: SubtitleCue[],
    shouldSyncSecondary?: boolean
  ) => {
    if (!currentFile || !activeTrack || splitCues.length < 2) return;

    const origCue = activeTrack.cues.find((c) => c.id === originalCueId);
    const updatedCues = activeTrack.cues
      .filter((c) => c.id !== originalCueId)
      .concat(splitCues)
      .sort((a, b) => a.startTime - b.startTime);

    setCueToSplit(null);

    await saveSubtitleTrackToServer(
      currentFile.id,
      activeTrack.label,
      updatedCues,
      "manual",
      activeTrack.id,
      { language: activeTrack.language }
    );

    const doSync = shouldSyncSecondary !== undefined ? shouldSyncSecondary : syncWithSecondaryTrack;
    let firstSecondarySplitText: string | undefined;

    if (doSync && secondaryTrack && secondaryTrack.id !== activeTrack.id && secondaryTrack.cues.length > 0) {
      let matchingSecCue: SubtitleCue | undefined = secondaryCueMap.get(originalCueId);
      if (!matchingSecCue) {
        matchingSecCue = secondaryTrack.cues.find((sc) => sc.id === originalCueId);
      }
      if (!matchingSecCue && origCue) {
        let bestIdx = -1;
        let maxOverlap = 0;
        secondaryTrack.cues.forEach((sc, idx) => {
          const overlap = Math.max(0, Math.min(sc.endTime, origCue.endTime) - Math.max(sc.startTime, origCue.startTime));
          if (overlap > maxOverlap) {
            maxOverlap = overlap;
            bestIdx = idx;
          }
        });
        if (bestIdx !== -1 && maxOverlap > 0.1) {
          matchingSecCue = secondaryTrack.cues[bestIdx];
        }
      }

      if (matchingSecCue) {
        const secWords = matchingSecCue.text.trim().split(/\s+/).filter(Boolean);
        const totalCharWeight = splitCues.reduce((sum, sc) => sum + Math.max(1, sc.text.trim().length), 0);
        let wordCursor = 0;

        const secSplitCues: SubtitleCue[] = splitCues.map((sc, idx) => {
          let partText = "";
          if (secWords.length === 0) {
            partText = "";
          } else if (idx === splitCues.length - 1) {
            partText = secWords.slice(wordCursor).join(" ");
          } else {
            const weight = Math.max(1, sc.text.trim().length) / totalCharWeight;
            const remainingParts = splitCues.length - idx - 1;
            const remainingWords = secWords.length - wordCursor;
            const targetCount = Math.max(
              remainingWords > remainingParts ? 1 : 0,
              Math.min(Math.max(0, remainingWords - remainingParts), Math.round(secWords.length * weight))
            );
            partText = secWords.slice(wordCursor, wordCursor + targetCount).join(" ");
            wordCursor += targetCount;
          }
          if (idx === 0) firstSecondarySplitText = partText || matchingSecCue!.text;
          return {
            id: sc.id,
            startTime: sc.startTime,
            endTime: sc.endTime,
            text: partText || matchingSecCue!.text,
            ...(sc.characterId ? { characterId: sc.characterId } : {}),
            ...(sc.characterName ? { characterName: sc.characterName } : {}),
            ...(sc.characterAvatarUrl ? { characterAvatarUrl: sc.characterAvatarUrl } : {})
          };
        });

        const updatedSecCues = secondaryTrack.cues
          .filter((sc) => sc.id !== matchingSecCue!.id)
          .concat(secSplitCues)
          .sort((a, b) => a.startTime - b.startTime);

        await saveSubtitleTrackToServer(
          currentFile.id,
          secondaryTrack.label,
          updatedSecCues,
          "manual",
          secondaryTrack.id,
          { language: secondaryTrack.language }
        );
      }
    }

    if (shadowingTargetCue && shadowingTargetCue.id === originalCueId && splitCues[0]) {
      setShadowingTargetCue({
        ...splitCues[0],
        secondaryText: firstSecondarySplitText ?? shadowingTargetCue.secondaryText
      });
    }

    triggerHud(`تم تقطيع الجملة إلى ${splitCues.length} مقاطع ✓`, "✂️");
    setSuccessMsg(`تم تقطيع الجملة إلى ${splitCues.length} مقاطع وحفظها بنجاح ✂️`);
  };

  // Delete single cue
  const handleDeleteCue = (cueId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!currentFile || !activeTrack) return;

    const updatedCues = activeTrack.cues.filter((c) => c.id !== cueId);
    saveSubtitleTrackToServer(currentFile.id, activeTrack.label, updatedCues, "manual", activeTrack.id);
  };

  // Delete single cue with confirmation
  const handleConfirmDeleteCue = (cueId: string) => {
    if (!currentFile || !activeTrack) return;
    const updatedCues = activeTrack.cues.filter((c) => c.id !== cueId);
    saveSubtitleTrackToServer(currentFile.id, activeTrack.label, updatedCues, "manual", activeTrack.id);
    triggerHud("تم حذف الجملة بنجاح", "🗑️");
    setSuccessMsg("تم حذف الجملة بنجاح 🗑️");
  };

  // Copy cue text to clipboard
  const handleCopyCueText = (cue: SubtitleCue) => {
    const matchingSec = secondaryCueMap.get(cue.id);
    const textToCopy = showDualSubtitles && matchingSec 
      ? `${cue.text}\n${matchingSec.text}`
      : cue.text;
    navigator.clipboard.writeText(textToCopy).then(() => {
      triggerHud("تم نسخ الجملة", "📋");
      setSuccessMsg("تم نسخ نص الجملة بنجاح 📋");
    }).catch(() => {
      triggerHud("تم نسخ الجملة", "📋");
    });
  };

  // Drag and drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const firstFile = e.dataTransfer.files[0];
      const ext = firstFile.name.split(".").pop()?.toLowerCase();

      // If user dropped an SRT or VTT file and we have active media, upload as subtitle!
      if (["srt", "vtt", "txt", "sbv", "sub"].includes(ext || "") && currentFile) {
        const reader = new FileReader();
        reader.onload = async (evt) => {
          const content = evt.target?.result as string;
          const parsed = parseSubtitleContent(content);
          if (parsed.length > 0) {
            await saveSubtitleTrackToServer(
              currentFile.id,
              firstFile.name.replace(/\.[^/.]+$/, ""),
              parsed,
              "uploaded"
            );
          }
        };
        reader.readAsText(firstFile);
        return;
      }

      handleUploadFiles(e.dataTransfer.files);
    }
  };

  // Delete media file directly from server folder and memory
  const handleDeleteFile = async (id: string, e?: React.MouseEvent | boolean, skipConfirm = false) => {
    if (e && typeof e !== "boolean") e.stopPropagation();
    const shouldSkipConfirm = skipConfirm || e === true;
    if (!shouldSkipConfirm && !window.confirm("هل أنت متأكد من حذف هذا الملف نهائياً من السيرفر والقرص؟")) {
      return;
    }

    try {
      const res = await apiFetch(`/api/media/files/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("فشل في حذف الملف من السيرفر");

      setFiles((prev) => prev.filter((f) => f.id !== id));
      setFileFolderMap((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      if (currentFile?.id === id) {
        setCurrentFile(null);
        setIsPlaying(false);
      }
      setSuccessMsg("تم حذف الملف نهائياً من مجلد السيرفر بنجاح 🗑️");
    } catch (err: any) {
      setErrorMsg(err.message || "حدث خطأ أثناء الحذف");
    }
  };

  // Rename media file
  const handleStartRename = (file: MediaFile, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingId(file.id);
    setEditTitleText(file.title);
  };

  const handleSaveRename = async (id: string) => {
    if (!editTitleText.trim()) {
      setEditingId(null);
      return;
    }

    try {
      const res = await apiFetch(`/api/media/files/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: editTitleText.trim() })
      });
      if (!res.ok) throw new Error("فشل تعديل الاسم");

      setFiles((prev) =>
        prev.map((f) => (f.id === id ? { ...f, title: editTitleText.trim() } : f))
      );
      if (currentFile?.id === id) {
        setCurrentFile((prev) => (prev ? { ...prev, title: editTitleText.trim() } : null));
      }
      setEditingId(null);
    } catch (err: any) {
      setErrorMsg(err.message || "حدث خطأ أثناء تعديل الاسم");
    }
  };

  // Media Player element getter & control handlers
  const getMediaElement = () => (currentFile?.type === "video" ? videoRef.current : audioRef.current);
  const currentFileTypeRef = useRef<string | undefined>(currentFile?.type);
  currentFileTypeRef.current = currentFile?.type;
  const getShadowingCurrentTime = useCallback(() => {
    const el = currentFileTypeRef.current === "video" ? videoRef.current : audioRef.current;
    return el?.currentTime ?? 0;
  }, []);
  const getShadowingPlaybackSnapshot = useCallback(() => {
    const el = currentFileTypeRef.current === "video" ? videoRef.current : audioRef.current;
    return {
      currentTime: el?.currentTime ?? 0,
      paused: el?.paused ?? true,
      seeking: el?.seeking ?? false,
      readyState: el?.readyState ?? 0,
      playbackRate: el?.playbackRate ?? 1
    };
  }, []);

  // ---------------------------------------------------------
  // High-Fidelity Studio Audio Engine & Playback Controls
  // ---------------------------------------------------------
  const syncAudioGain = useCallback((targetVol: number, targetMute: boolean, clarifierActive: boolean) => {
    const el = getMediaElement();
    if (!el) return;

    const effectiveGain = targetMute ? 0 : targetVol; // Can be 0 to 3.0 (0% to 300%)

    // Only engage Web Audio Graph if super volume booster (>100%) or voice clarifier is active
    if (effectiveGain > 1.0 || clarifierActive) {
      const graph = getOrCreateAudioGraph(el);
      if (graph && graph.ctx.state !== "closed") {
        if (graph.ctx.state === "suspended") {
          graph.ctx.resume().catch(() => {});
        }
        // When Web Audio Graph is active, native volume is set to 1.0, and GainNode handles 0.0 to 3.0x
        el.volume = 1.0;
        el.muted = false;

        const now = graph.ctx.currentTime;
        graph.gainNode.gain.cancelScheduledValues(now);
        graph.gainNode.gain.linearRampToValueAtTime(Math.max(0.0001, effectiveGain), now + 0.03);

        // Speech clarifier EQ boost (+6.5dB at speech intelligibility center)
        graph.speechFilter.gain.setValueAtTime(clarifierActive ? 6.5 : 0.0, now);
        return;
      }
    }

    // Direct native fallback - 100% stable, zero CORS restriction, hardware-accelerated
    el.muted = targetMute;
    el.volume = Math.min(1, Math.max(0, targetMute ? 0 : targetVol > 1 ? 1 : targetVol));
  }, [currentFile]);

  const stopSingleSentenceMonitor = useCallback(() => {
    if (segmentStopRafRef.current !== null) {
      cancelAnimationFrame(segmentStopRafRef.current);
      segmentStopRafRef.current = null;
    }
  }, []);

  const smoothPause = useCallback((onPaused?: () => void) => {
    stopSingleSentenceMonitor();
    const el = getMediaElement();
    if (!el) return;
    el.pause();
    setIsPlaying(false);
    if (onPaused) onPaused();
  }, [currentFile, stopSingleSentenceMonitor]);

  const smoothPlay = useCallback(() => {
    const el = getMediaElement();
    if (!el) return;

    syncAudioGain(volume, isMuted, voiceClarifier);

    const playPromise = el.play();
    if (playPromise !== undefined) {
      playPromise
        .then(() => setIsPlaying(true))
        .catch((err) => {
          console.warn("Playback interrupted or prevented:", err);
        });
    }
  }, [currentFile, isMuted, volume, voiceClarifier, syncAudioGain]);

  const finalizeSingleSentenceStop = useCallback((el: HTMLMediaElement) => {
    const targetEnd = singleSentencePlaybackEndRef.current;
    if (targetEnd === null) return;
    const safeFloor = singleSentenceFloorRef.current;
    singleSentencePlaybackEndRef.current = null;
    stopSingleSentenceMonitor();
    el.pause();
    const safePauseTime = Math.max(safeFloor, Math.min(el.currentTime, targetEnd - 0.03));
    if (Math.abs(el.currentTime - safePauseTime) > 0.005) {
      try {
        el.currentTime = safePauseTime;
      } catch {}
    }
    setCurrentTime(safePauseTime);
    setIsPlaying(false);
    // Deliberately keep singleSentenceCueLockId active after auto-stop so overlapping cues or trailing ticks never flip sentences
  }, [stopSingleSentenceMonitor]);

  const startSingleSentenceMonitor = useCallback((endTime: number, floorStartTime?: number) => {
    stopSingleSentenceMonitor();
    singleSentenceFloorRef.current =
      typeof floorStartTime === "number" && Number.isFinite(floorStartTime)
        ? floorStartTime
        : 0;
    singleSentencePlaybackEndRef.current = endTime;
    const tick = () => {
      const targetEnd = singleSentencePlaybackEndRef.current;
      if (targetEnd === null) {
        segmentStopRafRef.current = null;
        return;
      }
      const el = getMediaElement();
      if (!el) {
        segmentStopRafRef.current = null;
        return;
      }
      if (!el.paused && !el.seeking && !isScrubbingRef.current && el.currentTime >= targetEnd - 0.015) {
        finalizeSingleSentenceStop(el);
        return;
      }
      segmentStopRafRef.current = requestAnimationFrame(tick);
    };
    segmentStopRafRef.current = requestAnimationFrame(tick);
  }, [currentFile, stopSingleSentenceMonitor, finalizeSingleSentenceStop]);

  const togglePlay = useCallback(() => {
    singleSentencePlaybackEndRef.current = null;
    stopSingleSentenceMonitor();
    lockSingleSentenceCue(null);
    const el = getMediaElement();
    if (!el) return;
    if (!el.paused) {
      smoothPause();
    } else {
      smoothPlay();
    }
  }, [smoothPause, smoothPlay, stopSingleSentenceMonitor, lockSingleSentenceCue, currentFile]);

  // Instant Seeking Engine for Sentences & Timeline
  const handleSeek = useCallback((newTime: number, preserveCueLock: boolean = false) => {
    const el = getMediaElement();
    if (!el) return;
    if (!preserveCueLock) {
      lastJumpedCueRef.current = null;
      setPinnedCueInfo(null);
      lockSingleSentenceCue(null);
    }
    const totalDuration = duration || el.duration || 0;
    const boundedTime = Math.max(0, Math.min(newTime, totalDuration > 0 ? totalDuration : Infinity));

    // Direct currentTime assignment is hardware-accelerated, frame-accurate, and avoids keyframe-snapping delay
    el.currentTime = boundedTime;
    setCurrentTime(boundedTime);
  }, [duration, currentFile, lockSingleSentenceCue]);

  // Calculate exact 0..1 timeline fraction, taking into account screen/container rotation
  const getFractionFromPointerEvent = useCallback(
    (e: MouseEvent | TouchEvent | React.MouseEvent | React.PointerEvent | PointerEvent) => {
      if (!progressBarRef.current) return 0;
      const rect = progressBarRef.current.getBoundingClientRect();

      let clientX = 0;
      let clientY = 0;
      if ("clientX" in e && typeof e.clientX === "number") {
        clientX = e.clientX;
        clientY = e.clientY;
      } else if ("touches" in e && (e as TouchEvent).touches && (e as TouchEvent).touches.length > 0) {
        clientX = (e as TouchEvent).touches[0].clientX;
        clientY = (e as TouchEvent).touches[0].clientY;
      } else if ("changedTouches" in e && (e as TouchEvent).changedTouches && (e as TouchEvent).changedTouches.length > 0) {
        clientX = (e as TouchEvent).changedTouches[0].clientX;
        clientY = (e as TouchEvent).changedTouches[0].clientY;
      }

      let fraction = 0;
      if (shouldRotateLandscape && landscapeRotationAngle === 90) {
        // Rotated 90deg clockwise: timeline runs vertically along the screen from top (start) to bottom (end)
        if (rect.height > 0) {
          fraction = (clientY - rect.top) / rect.height;
        }
      } else if (shouldRotateLandscape && landscapeRotationAngle === 270) {
        // Rotated 270deg clockwise: timeline runs vertically along the screen from bottom (start) to top (end)
        if (rect.height > 0) {
          fraction = (rect.bottom - clientY) / rect.height;
        }
      } else {
        // Standard unrotated horizontal layout: runs from left (start) to right (end)
        if (rect.width > 0) {
          fraction = (clientX - rect.left) / rect.width;
        }
      }

      return Math.max(0, Math.min(1, fraction));
    },
    [shouldRotateLandscape, landscapeRotationAngle]
  );

  // Calculate precise time from pointer event relative to timeline width/orientation
  const calculateTimeFromEvent = useCallback(
    (e: MouseEvent | TouchEvent | React.MouseEvent | React.PointerEvent | PointerEvent) => {
      const fraction = getFractionFromPointerEvent(e);
      const totalDuration = duration || getMediaElement()?.duration || 0;
      return fraction * totalDuration;
    },
    [getFractionFromPointerEvent, duration]
  );

  // Smooth YouTube-like Drag & Scrub pointer handler
  const handlePointerDownTimeline = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!progressBarRef.current) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // safe fallback if capture unsupported
    }

    const el = getMediaElement();
    const isCurrentlyPlaying = el ? !el.paused : isPlaying;
    wasPlayingBeforeScrubRef.current = isCurrentlyPlaying;

    // Immediately pause during scrubbing
    if (el && isCurrentlyPlaying) {
      el.pause();
      setIsPlaying(false);
    }

    lastJumpedCueRef.current = null;
    setPinnedCueInfo(null);
    lockSingleSentenceCue(null);
    isScrubbingRef.current = true;
    setIsScrubbing(true);

    const targetTime = calculateTimeFromEvent(e);
    setCurrentTime(targetTime);
    pendingScrubTimeRef.current = targetTime;

    if (el) {
      try {
        if ("fastSeek" in el && typeof (el as any).fastSeek === "function") {
          (el as any).fastSeek(targetTime);
        } else {
          el.currentTime = targetTime;
        }
      } catch {
        el.currentTime = targetTime;
      }
    }

    const onPointerMove = (ev: PointerEvent) => {
      ev.preventDefault();
      ev.stopPropagation();
      const newTime = calculateTimeFromEvent(ev);
      setCurrentTime(newTime);
      pendingScrubTimeRef.current = newTime;

      // Throttle seeking the actual media element via requestAnimationFrame
      // to keep UI thumb movement at full 60/120fps without video decoder hitching
      if (!scrubRafRef.current) {
        scrubRafRef.current = requestAnimationFrame(() => {
          scrubRafRef.current = null;
          if (el && pendingScrubTimeRef.current !== null) {
            try {
              if ("fastSeek" in el && typeof (el as any).fastSeek === "function") {
                (el as any).fastSeek(pendingScrubTimeRef.current);
              } else {
                el.currentTime = pendingScrubTimeRef.current;
              }
            } catch {
              el.currentTime = pendingScrubTimeRef.current;
            }
          }
        });
      }
    };

    const onPointerUp = (ev: PointerEvent) => {
      ev.preventDefault();
      ev.stopPropagation();

      if (scrubRafRef.current) {
        cancelAnimationFrame(scrubRafRef.current);
        scrubRafRef.current = null;
      }

      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);

      const finalTime = calculateTimeFromEvent(ev);
      if (el) {
        el.currentTime = finalTime;
      }
      setCurrentTime(finalTime);

      isScrubbingRef.current = false;
      setIsScrubbing(false);

      // Only resume playing when the user releases the mouse if it was previously playing
      if (wasPlayingBeforeScrubRef.current && el) {
        smoothPlay();
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp, { passive: false });
    window.addEventListener("pointercancel", onPointerUp, { passive: false });
  };

  // Timeline hover position & tooltip (Throttled for zero playback interference)
  const hoverSeekThrottleRef = useRef<number | null>(null);

  const handleTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!progressBarRef.current) return;
    const fraction = getFractionFromPointerEvent(e);
    const totalDuration = duration || getMediaElement()?.duration || 0;
    const calculatedTime = fraction * totalDuration;

    setHoverPosition(fraction * 100);
    setHoverTime(calculatedTime);

    // Throttled sync for preview frame bubble without overloading video decoder
    if (previewVideoRef.current && currentFile?.type === "video") {
      if (!hoverSeekThrottleRef.current) {
        hoverSeekThrottleRef.current = window.setTimeout(() => {
          hoverSeekThrottleRef.current = null;
          if (previewVideoRef.current) {
            try {
              previewVideoRef.current.currentTime = calculatedTime;
            } catch {
              // Safe catch
            }
          }
        }, 60);
      }
    }

    // Find cue text at this hover time (reverse order handles overlapping/touching cues cleanly)
    let cueAtTime: SubtitleCue | undefined;
    for (let i = activeCues.length - 1; i >= 0; i--) {
      if (calculatedTime >= activeCues[i].startTime && calculatedTime <= activeCues[i].endTime) {
        cueAtTime = activeCues[i];
        break;
      }
    }
    setHoverCueText(cueAtTime?.text || null);
  };

  const handleTimelinePointerLeave = () => {
    if (!isScrubbingRef.current) {
      setHoverPosition(null);
      setHoverTime(null);
      setHoverCueText(null);
    }
  };

  const skipSeconds = (seconds: number) => {
    const el = getMediaElement();
    if (!el) return;
    const totalDuration = duration || el.duration || Infinity;
    const target = Math.min(Math.max(0, el.currentTime + seconds), totalDuration);
    handleSeek(target);
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackRate(speed);
    if (videoRef.current) videoRef.current.playbackRate = speed;
    if (audioRef.current) audioRef.current.playbackRate = speed;
  };

  const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

  // Instant one-click speed cycling
  const cyclePlaybackSpeed = () => {
    const currentIndex = PLAYBACK_SPEEDS.indexOf(playbackRate);
    const nextIndex = (currentIndex + 1) % PLAYBACK_SPEEDS.length;
    const nextSpeed = PLAYBACK_SPEEDS[nextIndex];
    handleSpeedChange(nextSpeed);
    triggerHud(`سرعة التشغيل: ${nextSpeed}x`, "⚡");
  };

  const toggleMute = useCallback(() => {
    const nextMute = !isMuted;
    setIsMuted(nextMute);
    try {
      localStorage.setItem("media_player_is_muted", JSON.stringify(nextMute));
    } catch (e) {
      console.error(e);
    }
    syncAudioGain(volume, nextMute, voiceClarifier);
    triggerHud(nextMute ? "كتم الصوت" : "إلغاء الكتم", "M");
  }, [isMuted, volume, voiceClarifier, syncAudioGain, triggerHud]);

  const handleVolumeChange = useCallback((newVol: number) => {
    // Supports volume up to 3.0 (300% Super Booster)
    const clampedVol = Math.max(0, Math.min(3.0, newVol));
    setVolume(clampedVol);
    const nextMute = clampedVol === 0;
    setIsMuted(nextMute);
    try {
      localStorage.setItem("media_player_volume", clampedVol.toString());
      localStorage.setItem("media_player_is_muted", JSON.stringify(nextMute));
    } catch (e) {
      console.error(e);
    }

    syncAudioGain(clampedVol, nextMute, voiceClarifier);

    if (clampedVol > 2.0) {
      triggerHud(`تضخيم فائق: ${Math.round(clampedVol * 100)}% 🚀`, "MAX");
    } else if (clampedVol > 1.0) {
      triggerHud(`مضخم الصوت: ${Math.round(clampedVol * 100)}% ⚡`, "BOOST");
    }
  }, [voiceClarifier, syncAudioGain, triggerHud]);

  const toggleVoiceClarifier = useCallback(() => {
    const next = !voiceClarifier;
    setVoiceClarifier(next);
    try {
      localStorage.setItem("media_player_voice_clarifier", JSON.stringify(next));
    } catch (e) {
      console.error(e);
    }
    syncAudioGain(volume, isMuted, next);
    triggerHud(next ? "تفعيل توضيح مخارج الحروف 🎙️" : "تعطيل توضيح الكلام", "EQ");
  }, [voiceClarifier, volume, isMuted, syncAudioGain, triggerHud]);

  const handleToggleFullscreen = () => {
    const target = playerSectionRef.current || videoRef.current;
    if (!target) return;
    const isCurrentlyFs = !!(
      document.fullscreenElement ||
      (document as any).webkitFullscreenElement ||
      (document as any).mozFullScreenElement ||
      (document as any).msFullscreenElement ||
      isFullscreen
    );

    if (isCurrentlyFs) {
      fullscreenExitCooldownRef.current = Date.now();
      setIsSentenceChatOpen(false);
      setChatTargetCue(null);
      cueTapTrackerRef.current = { id: "", time: 0, timer: null };
      setIsFullscreen(false);
      setIsImmersiveMode(true);
      unlockScreenOrientation();
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(console.error);
      } else if ((document as any).webkitExitFullscreen) {
        (document as any).webkitExitFullscreen().catch(console.error);
      } else if ((document as any).mozCancelFullScreen) {
        (document as any).mozCancelFullScreen().catch(console.error);
      } else if ((document as any).msExitFullscreen) {
        (document as any).msExitFullscreen().catch(console.error);
      }
      setShowTranscriptPanel(true);
      setSidePanelView("transcript");
      requestAnimationFrame(() => {
        scrollToActiveCue(true);
      });
    } else {
      setIsFullscreen(true);
      setForceLandscapeInPortrait(true);
      setLandscapeRotationAngle(90);
      updateViewportDimensions();
      triggerHud("ملء الشاشة أفقي إجباري 🖥️", "Fullscreen");

      const reqFs =
        target.requestFullscreen ||
        (target as any).webkitRequestFullscreen ||
        (target as any).mozRequestFullScreen ||
        (target as any).msRequestFullscreen;

      if (reqFs) {
        reqFs.call(target)
          .then(() => {
            lockScreenOrientationLandscape();
            updateViewportDimensions();
          })
          .catch((err: any) => {
            console.warn("Native fullscreen not available or blocked in frame, using full-window mode:", err);
            updateViewportDimensions();
          });
      }
      // Also request orientation lock immediately during user touch/click gesture
      lockScreenOrientationLandscape();
    }
  };

  // Reset / start the 5-second fullscreen controls auto-hide timer
  const resetFullscreenControlsTimer = useCallback(() => {
    if (fullscreenControlsTimeoutRef.current) {
      window.clearTimeout(fullscreenControlsTimeoutRef.current);
      fullscreenControlsTimeoutRef.current = null;
    }
    if (!isFullscreen || !showFullscreenControls || isScrubbing) {
      return;
    }
    fullscreenControlsTimeoutRef.current = window.setTimeout(() => {
      setShowFullscreenControls(false);
      fullscreenControlsTimeoutRef.current = null;
    }, 5000);
  }, [isFullscreen, showFullscreenControls, isScrubbing]);

  // Sync fullscreen state & screen orientation (like YouTube mobile)
  useEffect(() => {
    const handleFsChange = () => {
      const isFs = !!(
        document.fullscreenElement ||
        (document as any).webkitFullscreenElement ||
        (document as any).mozFullScreenElement ||
        (document as any).msFullscreenElement
      );
      setIsFullscreen(isFs);
      setShowFullscreenControls(false);
      if (fullscreenControlsTimeoutRef.current) {
        window.clearTimeout(fullscreenControlsTimeoutRef.current);
        fullscreenControlsTimeoutRef.current = null;
      }
      if (isFs) {
        setForceLandscapeInPortrait(true);
        lockScreenOrientationLandscape();
      } else {
        unlockScreenOrientation();
        fullscreenExitCooldownRef.current = Date.now();
        setIsSentenceChatOpen(false);
        setShowFullscreenAssistant(false);
        setChatTargetCue(null);
        cueTapTrackerRef.current = { id: "", time: 0, timer: null };
        setIsImmersiveMode(true);
        setShowTranscriptPanel(true);
        setSidePanelView("transcript");
        requestAnimationFrame(() => {
          scrollToActiveCue(true);
        });
      }
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    document.addEventListener("mozfullscreenchange", handleFsChange);
    document.addEventListener("MSFullscreenChange", handleFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
      document.removeEventListener("mozfullscreenchange", handleFsChange);
      document.removeEventListener("MSFullscreenChange", handleFsChange);
      unlockScreenOrientation();
    };
  }, [scrollToActiveCue]);

  // 5-second inactivity auto-hide timer for timeline & controls bar in fullscreen mode
  useEffect(() => {
    if (isFullscreen && showFullscreenControls && !isScrubbing) {
      resetFullscreenControlsTimer();
    } else {
      if (fullscreenControlsTimeoutRef.current) {
        window.clearTimeout(fullscreenControlsTimeoutRef.current);
        fullscreenControlsTimeoutRef.current = null;
      }
    }
    return () => {
      if (fullscreenControlsTimeoutRef.current) {
        window.clearTimeout(fullscreenControlsTimeoutRef.current);
        fullscreenControlsTimeoutRef.current = null;
      }
    };
  }, [isFullscreen, showFullscreenControls, isScrubbing, resetFullscreenControlsTimer]);

  // Subtitle Active Status for Visual Indicators — reflects ONLY actually bound tracks + display visibility
  const isSub1Active = Boolean(
    showSubtitlesOverlay &&
    showPrimarySubtitle &&
    activeTrack
  );

  const isSub2Active = Boolean(
    showSubtitlesOverlay &&
    showDualSubtitles &&
    secondaryTrack
  );

  // Secondary circle is available strictly when a secondary track is actually bound
  const hasSecondarySubtitleOption = Boolean(secondaryTrack);

  // Synchronize refs on render updates as well (primary sync happens synchronously in commitSubtitleVisibility)
  useEffect(() => {
    isSub1ActiveRef.current = isSub1Active;
  }, [isSub1Active]);

  useEffect(() => {
    isSub2ActiveRef.current = isSub2Active;
  }, [isSub2Active]);

  // Display-only toggles for Circle 1 (Primary) and Circle 2 (Secondary).
  // Strictly NEVER bind, unbind, swap, or persist track IDs to the server.
  const togglePrimarySubtitle = useCallback(() => {
    const res = runSubtitleVisibilityAction("toggle_primary");
    if (res.primaryOn) {
      triggerSubtitlePreview(3200);
    } else if (!res.overlayOn) {
      if (swipeSubtitlePreviewTimerRef.current) {
        window.clearTimeout(swipeSubtitlePreviewTimerRef.current);
      }
      setShowSwipeSubtitlePreview(false);
    }
    triggerSubtitleCirclesNotice(3000);
  }, [runSubtitleVisibilityAction, triggerSubtitleCirclesNotice, triggerSubtitlePreview]);

  const toggleSecondarySubtitle = useCallback(() => {
    const res = runSubtitleVisibilityAction("toggle_secondary");
    if (res.secondaryOn) {
      triggerSubtitlePreview(3200);
    } else if (!res.overlayOn) {
      if (swipeSubtitlePreviewTimerRef.current) {
        window.clearTimeout(swipeSubtitlePreviewTimerRef.current);
      }
      setShowSwipeSubtitlePreview(false);
    }
    triggerSubtitleCirclesNotice(3000);
  }, [runSubtitleVisibilityAction, triggerSubtitleCirclesNotice, triggerSubtitlePreview]);

  // Close Speed menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target as Node)) {
        setShowSpeedMenu(false);
      }
    };
    if (showSpeedMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showSpeedMenu]);

  // Play next or previous track in list
  const handleNextTrack = () => {
    if (!currentFile || filteredFiles.length <= 1) return;
    const currentIndex = filteredFiles.findIndex((f) => f.id === currentFile.id);
    const nextIndex = (currentIndex + 1) % filteredFiles.length;
    setCurrentFile(filteredFiles[nextIndex]);
    setIsPlaying(true);
  };

  const handlePrevTrack = () => {
    if (!currentFile || filteredFiles.length <= 1) return;
    const currentIndex = filteredFiles.findIndex((f) => f.id === currentFile.id);
    const prevIndex = (currentIndex - 1 + filteredFiles.length) % filteredFiles.length;
    setCurrentFile(filteredFiles[prevIndex]);
    setIsPlaying(true);
  };

  // Format file size
  const formatFileSize = (bytes: number) => {
    if (!bytes || bytes <= 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  };

  const activeFolder = useMemo(() => {
    if (!activeFolderId) return null;
    return folders.find((f) => f.id === activeFolderId) || null;
  }, [folders, activeFolderId]);

  // Filtered files for File Manager & Library view
  const filteredFiles = useMemo(() => {
    return files.filter((f) => {
      // Filter by active folder if inside a folder
      if (activeFolderId) {
        if (fileFolderMap[f.id] !== activeFolderId) return false;
      }

      const matchesType =
        filterType === "all" ||
        (filterType === "video" && f.type === "video") ||
        (filterType === "audio" && f.type === "audio");

      const matchesSearch =
        searchQuery.trim() === "" ||
        f.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        f.originalName.toLowerCase().includes(searchQuery.toLowerCase());

      return matchesType && matchesSearch;
    });
  }, [files, activeFolderId, fileFolderMap, filterType, searchQuery]);

  // Playlist Position (e.g., 4 / 12) for clean Sky themes
  const currentPlaylistPosition = useMemo(() => {
    if (!currentFile) return null;
    const list = filteredFiles.length > 0 && filteredFiles.some((f) => f.id === currentFile.id) ? filteredFiles : files;
    const idx = list.findIndex((f) => f.id === currentFile.id);
    if (idx === -1 || list.length <= 1) return null;
    return { index: idx + 1, total: list.length };
  }, [currentFile, filteredFiles, files]);

  // Filtered Subtitle Cues for search
  const filteredCues = useMemo(() => {
    if (!subtitleSearchQuery.trim()) return activeCues;
    return activeCues.filter((c) =>
      c.text.toLowerCase().includes(subtitleSearchQuery.toLowerCase())
    );
  }, [activeCues, subtitleSearchQuery]);

  // Statistics
  const totalVideos = useMemo(() => files.filter((f) => f.type === "video").length, [files]);
  const totalAudios = useMemo(() => files.filter((f) => f.type === "audio").length, [files]);
  const totalSize = useMemo(() => files.reduce((acc, f) => acc + (f.size || 0), 0), [files]);

  // Sentence Tap & Double-Tap Tracker (Single tap seeks, Double tap opens AI sentence chat)
  const cueTapTrackerRef = useRef<{ id: string; time: number; timer: number | null }>({ id: "", time: 0, timer: null });

  // Unified Cue Seek Helper (locks active sentence selection against seek frame-snap or overlapping timestamps)
  const seekToCue = useCallback((targetCue: SubtitleCue, explicitIdx?: number) => {
    const idx =
      explicitIdx !== undefined && explicitIdx >= 0 && explicitIdx < activeCues.length
        ? explicitIdx
        : activeCues.findIndex((c) => c.id === targetCue.id);
    const lockPayload = {
      id: targetCue.id,
      idx,
      startTime: targetCue.startTime,
      endTime: targetCue.endTime,
      jumpedAt: Date.now()
    };
    lastJumpedCueRef.current = lockPayload;
    setPinnedCueInfo(lockPayload);
    singleSentencePlaybackEndRef.current = null;
    lockSingleSentenceCue(null);
    handleSeek(targetCue.startTime, true);
  }, [activeCues, handleSeek, lockSingleSentenceCue]);

  const handleCueClick = useCallback((cue: SubtitleCue) => {
    // If fullscreen was exited recently, ignore clicks/taps on cues to prevent accidental sentence chat activation
    if (Date.now() - fullscreenExitCooldownRef.current < 800) {
      return;
    }
    const now = Date.now();
    const tracker = cueTapTrackerRef.current;
    if (tracker.id === cue.id && now - tracker.time < 350) {
      if (tracker.timer) window.clearTimeout(tracker.timer);
      cueTapTrackerRef.current = { id: "", time: 0, timer: null };
      handleOpenSentenceChat(cue);
      return;
    }
    // Freeze auto-scroll briefly on click/tap so the row never moves out from under a double-click
    cancelTranscriptScrollAnim();
    transcriptCueClickPauseUntilRef.current = now + 1200;
    if (tracker.timer) window.clearTimeout(tracker.timer);
    seekToCue(cue);
    cueTapTrackerRef.current = {
      id: cue.id,
      time: now,
      timer: window.setTimeout(() => {
        cueTapTrackerRef.current = { id: "", time: 0, timer: null };
      }, 360)
    };
  }, [seekToCue, handleOpenSentenceChat, cancelTranscriptScrollAnim]);

  const resolveCurrentCueIndex = useCallback((time: number): number => {
    if (!activeCues || activeCues.length === 0) return -1;
    if (singleSentenceCueLockRef.current) {
      const lockedIdx = activeCues.findIndex((c) => c.id === singleSentenceCueLockRef.current);
      if (lockedIdx >= 0) return lockedIdx;
    }
    const recent = lastJumpedCueRef.current;
    if (
      recent &&
      recent.idx >= 0 &&
      recent.idx < activeCues.length &&
      activeCues[recent.idx]?.id === recent.id &&
      time >= recent.startTime - 0.35 &&
      time < recent.endTime
    ) {
      const elapsed = Date.now() - recent.jumpedAt;
      let movedIntoLaterCue = false;
      if (elapsed > 400) {
        for (let k = recent.idx + 1; k < activeCues.length; k++) {
          if (activeCues[k].startTime <= time - 0.02 && time < activeCues[k].endTime) {
            movedIntoLaterCue = true;
            break;
          }
        }
      }
      if (!movedIntoLaterCue) {
        return recent.idx;
      }
    }

    for (let i = activeCues.length - 1; i >= 0; i--) {
      const c = activeCues[i];
      if (time >= c.startTime && time < c.endTime) {
        return i;
      }
    }
    for (let i = activeCues.length - 1; i >= 0; i--) {
      const c = activeCues[i];
      if (time >= c.startTime && time <= c.endTime) {
        return i;
      }
    }
    return -1;
  }, [activeCues]);

  // Pro Navigation Shortcuts & Sentence Handlers
  // Replay current sentence only (R)
  const replayCurrentSentenceOnly = useCallback(() => {
    if (!activeCues || activeCues.length === 0) return;
    const el = getMediaElement();
    const time = el ? el.currentTime : currentTime;

    const currentIdx = resolveCurrentCueIndex(time);
    let targetCue: SubtitleCue | undefined = currentIdx >= 0 ? activeCues[currentIdx] : undefined;
    let targetIdx = currentIdx;

    if (!targetCue) {
      for (let i = activeCues.length - 1; i >= 0; i--) {
        if (activeCues[i].startTime <= time) {
          targetCue = activeCues[i];
          targetIdx = i;
          break;
        }
      }
      if (!targetCue) {
        targetCue = activeCues[0];
        targetIdx = 0;
      }
    }

    if (targetCue) {
      triggerNavTranscriptScroll();
      seekToCue(targetCue, targetIdx);
      lockSingleSentenceCue(targetCue.id);
      startSingleSentenceMonitor(targetCue.endTime, targetCue.startTime);
      smoothPlay();
      triggerHud("إعادة الجملة الحالية فقط", "R");
    }
  }, [activeCues, currentTime, resolveCurrentCueIndex, seekToCue, lockSingleSentenceCue, startSingleSentenceMonitor, smoothPlay, triggerHud, triggerNavTranscriptScroll]);

  // Jump to Previous Sentence (↑ / [)
  const jumpToPreviousSentence = useCallback((keepPlayingState: boolean = true) => {
    const el = getMediaElement();
    const time = el ? el.currentTime : currentTime;
    const isCurrentlyPlaying = el ? !el.paused : isPlaying;

    if (!activeCues || activeCues.length === 0) {
      lastJumpedCueRef.current = null;
      setPinnedCueInfo(null);
      lockSingleSentenceCue(null);
      skipSeconds(-5);
      return;
    }

    const currentIdx = resolveCurrentCueIndex(time);

    let targetIdx = -1;
    if (currentIdx > 0) {
      targetIdx = currentIdx - 1;
    } else if (currentIdx === 0) {
      targetIdx = 0;
    } else {
      for (let i = activeCues.length - 1; i >= 0; i--) {
        if (activeCues[i].startTime < time) {
          targetIdx = i;
          break;
        }
      }
      if (targetIdx === -1) targetIdx = 0;
    }

    const targetCue = activeCues[targetIdx];
    if (targetCue) {
      triggerNavTranscriptScroll();
      seekToCue(targetCue, targetIdx);
      if (isCurrentlyPlaying && keepPlayingState && el?.paused) {
        smoothPlay();
      }
      triggerHud("الجملة السابقة", "↑");
    }
  }, [activeCues, currentTime, isPlaying, resolveCurrentCueIndex, seekToCue, smoothPlay, skipSeconds, triggerHud, triggerNavTranscriptScroll]);

  // Jump to Next Sentence (↓ / ])
  const jumpToNextSentence = useCallback((keepPlayingState: boolean = true) => {
    const el = getMediaElement();
    const time = el ? el.currentTime : currentTime;
    const isCurrentlyPlaying = el ? !el.paused : isPlaying;

    if (!activeCues || activeCues.length === 0) {
      lastJumpedCueRef.current = null;
      setPinnedCueInfo(null);
      lockSingleSentenceCue(null);
      skipSeconds(5);
      return;
    }

    const currentIdx = resolveCurrentCueIndex(time);

    let targetIdx = -1;
    if (currentIdx >= 0 && currentIdx < activeCues.length - 1) {
      targetIdx = currentIdx + 1;
    } else if (currentIdx === -1) {
      targetIdx = activeCues.findIndex((c) => c.startTime > time);
    }

    const targetCue = targetIdx >= 0 ? activeCues[targetIdx] : null;
    if (targetCue) {
      triggerNavTranscriptScroll();
      seekToCue(targetCue, targetIdx);
      if (isCurrentlyPlaying && keepPlayingState && el?.paused) {
        smoothPlay();
      }
      triggerHud("الجملة التالية", "↓");
    }
  }, [activeCues, currentTime, isPlaying, resolveCurrentCueIndex, seekToCue, smoothPlay, skipSeconds, triggerHud, triggerNavTranscriptScroll]);

  // Shadowing Studio Modal Handlers
  const handleOpenShadowing = useCallback((targetCue: SubtitleCue) => {
    smoothPause();
    const matchingSec = secondaryCueMap.get(targetCue.id);
    setShadowingTargetCue({
      ...targetCue,
      secondaryText: matchingSec?.text,
    });
    seekToCue(targetCue);
    setIsShadowingStudioOpen(true);
  }, [secondaryCueMap, smoothPause, seekToCue]);

  const handlePlayShadowingSegment = useCallback((startTime: number, endTime: number, speed: number = 1.0) => {
    const el = getMediaElement();
    if (el) {
      el.playbackRate = speed;
      // Avoid redundant seek flush on mobile if already positioned at segment start
      if (Math.abs((el.currentTime || 0) - startTime) > 0.04) {
        handleSeek(startTime, true);
      } else {
        setCurrentTime(startTime);
      }
    } else {
      handleSeek(startTime, true);
    }
    startSingleSentenceMonitor(endTime);
    smoothPlay();
  }, [getMediaElement, handleSeek, startSingleSentenceMonitor, smoothPlay]);

  const handleStopShadowingSegment = useCallback(() => {
    singleSentencePlaybackEndRef.current = null;
    stopSingleSentenceMonitor();
    smoothPause();
  }, [stopSingleSentenceMonitor, smoothPause]);

  const handleSelectShadowingCue = useCallback((newCue: SubtitleCue) => {
    const matchingSec = secondaryCueMap.get(newCue.id);
    setShadowingTargetCue({
      ...newCue,
      secondaryText: matchingSec?.text,
    });
    seekToCue(newCue);
  }, [secondaryCueMap, seekToCue]);

  // Sync media element events and buffer indicator
  useEffect(() => {
    const el = currentFile?.type === "video" ? videoRef.current : audioRef.current;
    if (!el) return;

    el.playbackRate = playbackRate;
    el.loop = isLooping;
    syncAudioGain(volume, isMuted, voiceClarifier);

    const onPlay = () => {
      setIsPlaying(true);
      if (showFullscreenAssistantRef.current && singleSentencePlaybackEndRef.current === null) {
        setShowFullscreenAssistant(false);
      }
    };
    const onPause = () => setIsPlaying(false);
    const onTimeUpdate = () => {
      if (isScrubbingRef.current || el.seeking) return;
      const cur = el.currentTime;
      // Check single-sentence limit BEFORE updating React currentTime so timeupdate can never beat rAF and overshoot into the next cue
      if (
        singleSentencePlaybackEndRef.current !== null &&
        cur >= singleSentencePlaybackEndRef.current - 0.015
      ) {
        finalizeSingleSentenceStop(el);
        return;
      }
      // Ignore late trailing timeupdate ticks after auto-stop while locked to a single sentence
      if (singleSentenceCueLockRef.current !== null && el.paused) {
        return;
      }
      // Avoid 4Hz full-workspace React re-renders on low-end mobile while Shadowing modal is open
      if (!isShadowingStudioOpenRef.current) {
        setCurrentTime(cur);
      }
    };
    const onLoadedMetadata = () => {
      setDuration(el.duration);
      syncAudioGain(volume, isMuted, voiceClarifier);
      if (isPlaying) {
        el.play().catch(console.error);
      }
    };
    const onCanPlay = () => {
      // Hardware decoders ready
    };
    const onProgress = () => {
      if (el && el.buffered.length > 0 && (duration > 0 || el.duration > 0)) {
        const totalDur = duration || el.duration;
        const bufferedEnd = el.buffered.end(el.buffered.length - 1);
        setBufferedPercent(Math.min(100, (bufferedEnd / totalDur) * 100));
      }
    };
    const onEnded = () => {
      if (singleSentencePlaybackEndRef.current !== null) {
        finalizeSingleSentenceStop(el);
        return;
      }
      if (!isLooping) {
        setIsPlaying(false);
      }
    };

    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("timeupdate", onTimeUpdate);
    el.addEventListener("loadedmetadata", onLoadedMetadata);
    el.addEventListener("canplay", onCanPlay);
    el.addEventListener("progress", onProgress);
    el.addEventListener("ended", onEnded);

    return () => {
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("timeupdate", onTimeUpdate);
      el.removeEventListener("loadedmetadata", onLoadedMetadata);
      el.removeEventListener("canplay", onCanPlay);
      el.removeEventListener("progress", onProgress);
      el.removeEventListener("ended", onEnded);
    };
  }, [currentFile, playbackRate, isLooping, volume, isMuted, voiceClarifier, isPlaying, duration, smoothPause, stopSingleSentenceMonitor, finalizeSingleSentenceStop, syncAudioGain]);

  // Keyboard Shortcuts (↑/[ = Prev Sentence, ↓/] = Next Sentence, ←/→ = Seek ±5s, R = Replay Sentence Only, Space = Play/Pause)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isShadowingStudioOpenRef.current) return;
      // Don't intercept when user is typing in input, textarea, or select
      const targetTag = (e.target as HTMLElement)?.tagName;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(targetTag) || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }

      if (e.code === "Space" || e.key === " " || e.key === "k" || e.key === "K") {
        e.preventDefault();
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl && activeEl !== document.body && typeof activeEl.blur === "function") {
          activeEl.blur();
        }
        singleSentencePlaybackEndRef.current = null;
        togglePlay();
        triggerHud(isPlaying ? "إيقاف مؤقت" : "تشغيل", "Space");
      } else if (e.key === "[" || e.code === "BracketLeft" || e.key === "ج") {
        e.preventDefault();
        jumpToPreviousSentence();
      } else if (e.key === "]" || e.code === "BracketRight" || e.key === "د") {
        e.preventDefault();
        jumpToNextSentence();
      } else if (e.key === "r" || e.key === "R" || e.code === "KeyR" || e.key === "ق") {
        e.preventDefault();
        replayCurrentSentenceOnly();
      } else if (e.key === "s" || e.key === "S" || e.key === "س") {
        e.preventDefault();
        const target = currentCue || (activeCues.length > 0 ? (activeCues.find(c => c.startTime <= currentTime && c.endTime >= currentTime) || activeCues.slice().reverse().find(c => c.startTime <= currentTime) || activeCues[0]) : null);
        if (target) {
          handleOpenShadowing(target);
          triggerHud("استوديو الشادوينج", "S");
        }
      } else if (e.key === "j" || e.key === "J") {
        e.preventDefault();
        lastJumpedCueRef.current = null;
        singleSentencePlaybackEndRef.current = null;
        skipSeconds(-10);
      } else if (e.key === "l" || e.key === "L") {
        e.preventDefault();
        lastJumpedCueRef.current = null;
        singleSentencePlaybackEndRef.current = null;
        skipSeconds(10);
      } else if (e.code === "ArrowLeft" || e.key === "ArrowLeft") {
        e.preventDefault();
        lastJumpedCueRef.current = null;
        singleSentencePlaybackEndRef.current = null;
        triggerNavTranscriptScroll();
        skipSeconds(-5);
      } else if (e.code === "ArrowRight" || e.key === "ArrowRight") {
        e.preventDefault();
        lastJumpedCueRef.current = null;
        singleSentencePlaybackEndRef.current = null;
        triggerNavTranscriptScroll();
        skipSeconds(5);
      } else if (e.code === "ArrowUp" || e.key === "ArrowUp") {
        e.preventDefault();
        if (e.shiftKey) {
          handleVolumeChange(Math.min(1, volume + 0.05));
        } else {
          jumpToPreviousSentence();
        }
      } else if (e.code === "ArrowDown" || e.key === "ArrowDown") {
        e.preventDefault();
        if (e.shiftKey) {
          handleVolumeChange(Math.max(0, volume - 0.05));
        } else {
          jumpToNextSentence();
        }
      } else if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        singleSentencePlaybackEndRef.current = null;
        const num = parseInt(e.key, 10);
        const totalDur = duration || getMediaElement()?.duration || 0;
        if (totalDur > 0) {
          handleSeek((num / 10) * totalDur);
        }
      } else if (e.key === "c" || e.key === "C") {
        const res = runSubtitleVisibilityAction("toggle_overlay");
        if (res.overlayOn) triggerSubtitlePreview(3200);
      } else if (e.key === "m" || e.key === "M") {
        toggleMute();
      } else if (e.key === "f" || e.key === "F") {
        handleToggleFullscreen();
      } else if (e.key === "Escape") {
        if (isFullscreen) {
          handleToggleFullscreen();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    isPlaying,
    isMuted,
    volume,
    duration,
    currentFile,
    isImmersiveMode,
    jumpToPreviousSentence,
    jumpToNextSentence,
    replayCurrentSentenceOnly,
    triggerNavTranscriptScroll,
    togglePlay,
    triggerHud,
    handleOpenShadowing,
    currentCue,
    activeCues,
    currentTime
  ]);

  // Copy full transcript text
  const handleCopyTranscript = () => {
    if (!activeCues || activeCues.length === 0) return;
    const text = exportCuesToPlainText(activeCues);
    navigator.clipboard.writeText(text);
    setCopiedTranscript(true);
    setTimeout(() => setCopiedTranscript(false), 2000);
  };

  // Download Subtitle File (.srt or .vtt)
  const handleDownloadSubtitles = (format: "srt" | "vtt" | "txt") => {
    if (!activeCues || activeCues.length === 0 || !currentFile) return;

    let content = "";
    let mimeType = "text/plain";
    let ext = format;

    if (format === "srt") {
      content = exportCuesToSrt(activeCues);
      mimeType = "application/x-subrip";
    } else if (format === "vtt") {
      content = exportCuesToVtt(activeCues);
      mimeType = "text/vtt";
    } else {
      content = exportCuesToPlainText(activeCues);
    }

    const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${currentFile.title || "subtitles"}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ---------------------------------------------------------
  // Swipe & Multi-Tap Engine (Mobile, Desktop & Fullscreen)
  // Zones:
  // - Center 80% (0.10 <= x <= 0.90): Double Tap -> Play/Pause | Swipe UP -> Show Subtitle 1 / 2 | Swipe DOWN -> Hide Subtitle 2 / All
  // - Left 10% (x < 0.10): Double Tap -> Rewind -5s | Swipe UP (Left zone) -> Next sentence | Swipe DOWN (Left zone) -> Prev sentence
  // - Right 10% (x > 0.90): Double Tap -> Skip +5s | Swipe UP (Right zone) -> Volume UP | Swipe DOWN (Right zone) -> Volume DOWN
  // - Fullscreen Single Tap: Only show/hide controls & timeline bar
  // ---------------------------------------------------------

  // Center Swipe UP / DOWN — PURE DISPLAY VISIBILITY ONLY via deterministic state machine.
  // Strictly NEVER binds, unbinds, swaps, or saves track preferences to the server or file metadata.
  const handleCenterSwipeUp = useCallback(() => {
    const res = runSubtitleVisibilityAction("swipe_up");
    if (res.overlayOn) {
      triggerSubtitlePreview(3200);
    }
    triggerSubtitleCirclesNotice(3000);
  }, [
    runSubtitleVisibilityAction,
    triggerSubtitlePreview,
    triggerSubtitleCirclesNotice
  ]);

  const handleCenterSwipeDown = useCallback(() => {
    const res = runSubtitleVisibilityAction("swipe_down");
    if (res.overlayOn) {
      triggerSubtitlePreview(3200);
    } else {
      if (swipeSubtitlePreviewTimerRef.current) {
        window.clearTimeout(swipeSubtitlePreviewTimerRef.current);
      }
      setShowSwipeSubtitlePreview(false);
    }
    triggerSubtitleCirclesNotice(3000);
  }, [
    runSubtitleVisibilityAction,
    triggerSubtitlePreview,
    triggerSubtitleCirclesNotice
  ]);

  // Left Swipe UP / DOWN (Sentence navigation)
  const handleLeftSwipeUp = useCallback(() => {
    jumpToNextSentence(true);
    triggerUnifiedNotice({
      type: "sentence_next",
      text: "الجملة التالية"
    }, 2200);
  }, [jumpToNextSentence, triggerUnifiedNotice]);

  const handleLeftSwipeDown = useCallback(() => {
    jumpToPreviousSentence(true);
    triggerUnifiedNotice({
      type: "sentence_prev",
      text: "الجملة السابقة"
    }, 2200);
  }, [jumpToPreviousSentence, triggerUnifiedNotice]);

  // Right Swipe UP / DOWN (Volume Control)
  const handleRightSwipeUp = useCallback(() => {
    const nextVol = Math.min(2.0, Math.round((volume + 0.10) * 100) / 100);
    handleVolumeChange(nextVol);
    triggerUnifiedNotice({
      type: "volume",
      volumePercent: Math.round(nextVol * 100)
    }, 2200);
  }, [volume, handleVolumeChange, triggerUnifiedNotice]);

  const handleRightSwipeDown = useCallback(() => {
    const nextVol = Math.max(0, Math.round((volume - 0.10) * 100) / 100);
    handleVolumeChange(nextVol);
    triggerUnifiedNotice({
      type: "volume",
      volumePercent: Math.round(nextVol * 100)
    }, 2200);
  }, [volume, handleVolumeChange, triggerUnifiedNotice]);

  const handleStageTap = useCallback(
    (xRatio: number, yRatio: number = 0.5) => {
      const now = Date.now();
      const currentTracker = tapTrackerRef.current;

      // -------------------------------------------------------------
      // 1. FULLSCREEN MODE:
      // Top Corner Zone (Top-Right: xRatio >= 0.75, Top-Left: xRatio <= 0.25, in top 25% height):
      // Cleanly switches from Fullscreen to Cinema mode immediately without conflicts
      // Everywhere else: Double-tap = Instant Play / Pause, Single-tap = Toggle timeline scrubber & controls bar
      // -------------------------------------------------------------
      if (isFullscreen) {
        const isCornerExitZone = (xRatio <= 0.25 || xRatio >= 0.75) && yRatio <= 0.25;

        if (isCornerExitZone) {
          if (currentTracker?.timer) {
            window.clearTimeout(currentTracker.timer);
          }
          tapTrackerRef.current = null;
          handleToggleFullscreen();
          return;
        }

        // Standard Double Click outside top corners: Instant Play / Pause
        if (currentTracker && now - currentTracker.lastTime < 300) {
          if (currentTracker.timer) {
            window.clearTimeout(currentTracker.timer);
          }
          tapTrackerRef.current = null;
          const el = getMediaElement();
          const willPlay = el ? el.paused : !isPlaying;
          togglePlay();
          triggerUnifiedNotice({
            type: willPlay ? "play" : "pause",
            text: willPlay ? "تشغيل" : "إيقاف مؤقت"
          }, 1800);
          return;
        }

        // First tap anywhere else in fullscreen:
        if (currentTracker?.timer) {
          window.clearTimeout(currentTracker.timer);
        }
        const timer = window.setTimeout(() => {
          tapTrackerRef.current = null;
          // In Fullscreen: Single tap ONLY toggles the scrubber timeline & controls bar!
          setShowFullscreenControls((prev) => !prev);
        }, 220);
        tapTrackerRef.current = {
          count: 1,
          side: "center",
          timer,
          lastTime: now
        };
        return;
      }

      // -------------------------------------------------------------
      // 2. WINDOWED / THEATER MODE:
      // -------------------------------------------------------------
      // 60% Center Zone (0.20 to 0.80), 20% Left (< 0.20), 20% Right (> 0.80)
      const side: "left" | "right" | "center" =
        xRatio < 0.20 ? "left" : xRatio > 0.80 ? "right" : "center";

      // Check if double tap/click within 300ms on the same zone
      if (currentTracker && now - currentTracker.lastTime < 300 && currentTracker.side === side) {
        if (currentTracker.timer) {
          window.clearTimeout(currentTracker.timer);
        }
        tapTrackerRef.current = null;

        // DOUBLE TAP / CLICK ACTION
        if (side === "center") {
          if (isImmersiveMode && !isFullscreen) {
            // In Cinema mode (and not fullscreen): Double click in center opens Fullscreen!
            handleToggleFullscreen();
          } else {
            // In Standard Mode: Double click in center = Play / Pause
            const el = getMediaElement();
            const willPlay = el ? el.paused : !isPlaying;
            togglePlay();
            triggerUnifiedNotice({
              type: willPlay ? "play" : "pause",
              text: willPlay ? "تشغيل" : "إيقاف مؤقت"
            }, 850);
          }
        } else if (side === "right") {
          // Right 20% Double Tap: Skip Forward 5s (+5s)
          skipSeconds(5);
          triggerUnifiedNotice({
            type: "seek_forward",
            text: "+5 ثواني",
            seekAmount: 5
          }, 2000);
        } else if (side === "left") {
          // Left 20% Double Tap: Rewind 5s (-5s)
          skipSeconds(-5);
          triggerUnifiedNotice({
            type: "seek_backward",
            text: "-5 ثواني",
            seekAmount: 5
          }, 2000);
        }
        return;
      }

      // FIRST TAP in Windowed Mode
      if (currentTracker?.timer) {
        window.clearTimeout(currentTracker.timer);
      }

      const timer = window.setTimeout(() => {
        // SINGLE TAP ACTION
        tapTrackerRef.current = null;
        if (side === "center") {
          const el = getMediaElement();
          const willPlay = el ? el.paused : !isPlaying;
          togglePlay();
          triggerUnifiedNotice({
            type: willPlay ? "play" : "pause",
            text: willPlay ? "تشغيل" : "إيقاف مؤقت"
          }, 850);
        }
      }, 230);

      tapTrackerRef.current = {
        count: 1,
        side,
        timer,
        lastTime: now
      };
    },
    [
      isFullscreen,
      isImmersiveMode,
      handleToggleFullscreen,
      getMediaElement,
      isPlaying,
      togglePlay,
      skipSeconds,
      triggerUnifiedNotice,
      scrollToActiveCue
    ]
  );

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    // Ignore clicks on buttons, inputs, modals, menus
    const target = e.target as HTMLElement;
    if (
      target.closest("button") ||
      target.closest("input") ||
      target.closest("textarea") ||
      target.closest("[data-ignore-stage-click]") ||
      target.closest("[data-interactive-control]")
    ) {
      return;
    }

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {}

    pointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: Date.now(),
      isPotentialSwipe: true
    };
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch (err) {}

    if (!pointerStartRef.current) return;
    const start = pointerStartRef.current;
    pointerStartRef.current = null;

    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const endX = e.clientX;
    const endY = e.clientY;
    let deltaX = endX - start.x;
    let deltaY = start.y - endY; // Positive = Dragged UP, Negative = Dragged DOWN
    let startXRatio = (start.x - rect.left) / rect.width;
    let tapXRatio = (endX - rect.left) / rect.width;
    let tapYRatio = (endY - rect.top) / rect.height;

    // When forced into landscape rotated in portrait orientation:
    if (shouldRotateLandscape && landscapeRotationAngle === 90) {
      deltaX = endY - start.y;
      deltaY = endX - start.x;
      startXRatio = (start.y - rect.top) / rect.height;
      tapXRatio = (endY - rect.top) / rect.height;
      tapYRatio = (rect.right - endX) / rect.width;
    } else if (shouldRotateLandscape && landscapeRotationAngle === 270) {
      deltaX = start.y - endY;
      deltaY = start.x - endX;
      startXRatio = (rect.bottom - start.y) / rect.height;
      tapXRatio = (rect.bottom - endY) / rect.height;
      tapYRatio = (endX - rect.left) / rect.width;
    }

    const absDeltaX = Math.abs(deltaX);
    const absDeltaY = Math.abs(deltaY);
    const swipeDuration = Date.now() - start.time;

    // -------------------------------------------------------------
    // A. HORIZONTAL SWIPE GESTURE (السحب لليمين أو لليسار للتنقل بين الجمل)
    // -------------------------------------------------------------
    if (absDeltaX >= 22 && absDeltaX > absDeltaY * 0.7 && swipeDuration < 1500) {
      if (tapTrackerRef.current?.timer) {
        window.clearTimeout(tapTrackerRef.current.timer);
        tapTrackerRef.current = null;
      }

      if (deltaX > 0) {
        // Swiped RIGHT -> Next sentence (الجملة التالية)
        handleLeftSwipeUp();
      } else {
        // Swiped LEFT -> Previous sentence (الجملة السابقة)
        handleLeftSwipeDown();
      }
      return;
    }

    // -------------------------------------------------------------
    // B. VERTICAL SWIPE GESTURES (سحب عمودي للأعلى أو للأسفل)
    // Left Zone (25% in Fullscreen) = Sentence Navigation
    // Right Zone (25% in Fullscreen) = Volume Control
    // Center Zone (50% in Fullscreen) = Subtitles Toggle
    // -------------------------------------------------------------
    if (absDeltaY >= 22 && absDeltaY > absDeltaX * 0.7 && swipeDuration < 1200) {
      if (tapTrackerRef.current?.timer) {
        window.clearTimeout(tapTrackerRef.current.timer);
        tapTrackerRef.current = null;
      }

      // Balanced zone threshold: 25% for sides in fullscreen, 20% in normal player
      const edgeThreshold = isFullscreen ? 0.25 : 0.20;

      if (startXRatio < edgeThreshold) {
        // LEFT ZONE SWIPE (Sentence Navigation)
        if (deltaY > 0) {
          handleLeftSwipeUp(); // Next sentence
        } else {
          handleLeftSwipeDown(); // Prev sentence
        }
      } else if (startXRatio > (1 - edgeThreshold)) {
        // RIGHT ZONE SWIPE (Volume Control)
        if (deltaY > 0) {
          handleRightSwipeUp(); // Volume Up
        } else {
          handleRightSwipeDown(); // Volume Down
        }
      } else {
        // CENTER ZONE SWIPE (Subtitles - Balanced Center 50%)
        if (deltaY > 0) {
          handleCenterSwipeUp();
        } else {
          handleCenterSwipeDown();
        }
      }
      return;
    }

    // -------------------------------------------------------------
    // C. TAP / CLICK DETECTION (Minimal movement < 18px)
    // -------------------------------------------------------------
    if (absDeltaX < 18 && absDeltaY < 18) {
      handleStageTap(tapXRatio, tapYRatio);
    }
  };

  const handleStagePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch (err) {}
    pointerStartRef.current = null;
  };

  // Advanced Real-time Subtitle Style Computation Engine
  const getSubtitleTrackComputedStyle = useCallback((config: SubtitleTrackStyleConfig, isImmersive: boolean, text?: string): React.CSSProperties => {
    return computeSubtitleCSS(config, isImmersive, 1, text);
  }, []);

  const getSubtitlePositionStyle = useCallback((position: "bottom" | "top" | "center", offsetY: number): React.CSSProperties => {
    if (position === "top") {
      const extraTop = isFullscreen && showFullscreenControls ? 56 : 0;
      return {
        top: `${offsetY + extraTop}px`,
        bottom: "auto",
        transform: "none",
        transition: "top 0.3s cubic-bezier(0.4, 0, 0.2, 1), transform 0.3s ease"
      };
    }
    if (position === "center") {
      return {
        top: "50%",
        bottom: "auto",
        transform: "translateY(-50%)",
        transition: "top 0.3s ease, transform 0.3s ease"
      };
    }
    // Consistent bottom positioning across standard, immersive, and fullscreen modes
    // In Fullscreen mode: when controls bar (scrubber & playback controls) is visible,
    // offset the subtitle so it sits neatly directly above the controls bar without jumping off screen.
    const isSmallScreen = typeof window !== "undefined" ? window.innerWidth < 640 || window.innerHeight < 520 : false;
    const controlsBottomMargin = isSmallScreen ? 10 : 20;
    // Strictly cap measuredHeight to avoid excessive clearance (max 92px on small screens / mobile)
    const measuredHeight = Math.min(isSmallScreen ? 88 : 108, Math.max(60, controlsBarHeight > 0 && controlsBarHeight < 200 ? controlsBarHeight : 84));
    const fullscreenControlsClearance = measuredHeight + controlsBottomMargin;

    const extraBottom = isFullscreen && showFullscreenControls ? fullscreenControlsClearance : 0;
    const totalBottom = offsetY + extraBottom;

    // Safety clamp: On mobile devices in landscape / fullscreen, screen height is often only 360-420px.
    // The bottom offset must NEVER push subtitles into or beyond the upper half of the screen.
    const maxAllowedBottom = isSmallScreen ? 116 : 220;
    const safeBottom = Math.min(totalBottom, maxAllowedBottom);

    return {
      bottom: `${safeBottom}px`,
      top: "auto",
      maxHeight: isFullscreen && showFullscreenControls ? "calc(100% - 120px)" : "calc(100% - 28px)",
      transform: "none",
      transition: "bottom 0.3s cubic-bezier(0.4, 0, 0.2, 1), transform 0.3s ease"
    };
  }, [isFullscreen, showFullscreenControls, controlsBarHeight]);

  useEffect(() => {
    const isDarkMedia = Boolean(
      (isPlayerOpen && currentFile && isSkyTheme) || (!isPlayerOpen && mediaWorkspaceTab === "media")
    );
    window.dispatchEvent(new CustomEvent("media_player_dark_mode", { detail: isDarkMedia }));
  }, [isPlayerOpen, currentFile, isSkyTheme, mediaWorkspaceTab]);

  useEffect(() => {
    return () => {
      window.dispatchEvent(new CustomEvent("media_player_dark_mode", { detail: false }));
    };
  }, []);

  if (isReturningToBooks) {
    return null;
  }

  const isMinimalExplorerSurface = !isPlayerOpen && mediaWorkspaceTab === "media";

  return (
    <div
      className={`flex-1 flex flex-col h-full min-h-0 overflow-hidden ${
        (isPlayerOpen && currentFile && isSkyTheme) || isMinimalExplorerSurface
          ? isSkyMinimal || isMinimalExplorerSurface
            ? "bg-[#121316] text-slate-100 font-['IBM_Plex_Sans_Arabic','Tajawal',system-ui,sans-serif]"
            : "bg-[#101215] text-slate-100 font-['IBM_Plex_Sans_Arabic','Tajawal',system-ui,sans-serif]"
          : "bg-slate-50 text-slate-800 font-sans"
      }`}
      dir="rtl"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Hidden File Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="audio/*,video/*,.mp4,.webm,.mkv,.mov,.avi,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleUploadFiles(e.target.files);
            e.target.value = "";
          }
        }}
      />

      <input
        ref={folderInputRef}
        type="file"
        multiple
        {...({ webkitdirectory: "", directory: "" } as any)}
        className="hidden"
        onChange={handleFolderUploadSelect}
      />

      <input
        ref={subtitleFileInputRef}
        type="file"
        accept=".srt,.vtt,.txt,.sbv,.sub"
        className="hidden"
        onChange={handleSubtitleFileSelect}
      />

      <input
        ref={audioBgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleAudioBgFileSelect}
      />

      {/* Top Header Bar (Shown in Player Mode for direct back to manager & panel controls) */}
      {isPlayerOpen && currentFile && (
        <header
          className={`px-4 sm:px-6 py-2.5 flex items-center justify-between shrink-0 ${
            isSkyTheme
              ? "bg-[#121418] border-b border-white/[0.06] text-white"
              : "bg-white border-b border-slate-200 shadow-xs"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            {onToggleSidebar && (
              <button
                onClick={onToggleSidebar}
                className={`md:hidden p-2 rounded-xl transition-colors cursor-pointer ${
                  isSkyTheme ? "text-slate-300 hover:bg-white/[0.06]" : "text-slate-600 hover:bg-slate-100"
                }`}
                title="القائمة"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}

            {/* Back to Media Manager or Book Button */}
            <button
              onClick={handleBackToFileManager}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-colors cursor-pointer ${
                isSkyTheme
                  ? "bg-white/[0.06] hover:bg-white/[0.11] text-white"
                  : activeBookContext
                  ? "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 shadow-2xs"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-800"
              }`}
              title={activeBookContext ? `العودة لصفحة الكتاب (${activeBookContext.pageNumber || activeBookContext.pageIndex + 1})` : "العودة لمكتبة الوسائط"}
            >
              {activeBookContext ? (
                <BookOpen className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-amber-700"}`} />
              ) : (
                <ChevronRight className={`w-4 h-4 ${isSkyTheme ? "text-[#5EC6F2]" : ""}`} />
              )}
              <span>
                {activeBookContext
                  ? `العودة للكتاب (ص ${activeBookContext.pageNumber || activeBookContext.pageIndex + 1})`
                  : "مكتبة الوسائط"}
              </span>
            </button>

            <div className={`hidden sm:flex items-center gap-2 pr-3 mr-1 min-w-0 ${isSkyTheme ? "border-r border-white/[0.08]" : "border-r border-slate-200"}`}>
              <h1 className={`text-xs sm:text-sm font-bold truncate max-w-[200px] md:max-w-xs ${isSkyTheme ? "text-white" : "text-slate-900 font-black"}`}>
                {currentFile.title}
              </h1>
              {isSkyTheme && currentPlaylistPosition && (
                <span className="text-[11px] text-[#8E96A0] font-mono tabular-nums shrink-0" dir="ltr">
                  {currentPlaylistPosition.index} / {currentPlaylistPosition.total}
                </span>
              )}
            </div>
          </div>

          {/* Header Actions */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Subtitle 1 & 2 Display Control Square Buttons (Desktop Header Bar) */}
            <div
              className={`hidden sm:flex items-center gap-1 rounded-lg p-0.5 ${
                isSkyTheme
                  ? "bg-white/[0.05] border border-white/[0.08]"
                  : "bg-slate-100 border border-slate-200/90 shadow-2xs"
              }`}
            >
              {/* Subtitle 1 Toggle */}
              <button
                type="button"
                onClick={togglePrimarySubtitle}
                className={`h-7 w-7 rounded-md flex items-center justify-center transition-all cursor-pointer relative ${
                  isSkyTheme
                    ? isSub1Active
                      ? "bg-[#5EC6F2]/20 text-[#5EC6F2]"
                      : "text-slate-400 hover:text-white hover:bg-white/[0.06]"
                    : isSub1Active
                    ? "bg-amber-500 text-slate-950 font-black shadow-xs ring-1 ring-amber-400"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/80"
                }`}
                title={isSub1Active ? "الترجمة الأولى (مفعّلة 1️⃣) - انقر لإخفاء العرض فقط" : "الترجمة الأولى (معطّلة) - انقر لإظهار العرض"}
                aria-label="التحكم بعرض الترجمة الأولى"
              >
                <div className="relative flex items-center justify-center">
                  <Subtitles className={`w-3.5 h-3.5 ${isSkyTheme ? "" : isSub1Active ? "text-slate-950" : "text-slate-500"}`} />
                  <span
                    className={`absolute -bottom-1 -right-1 text-[7.5px] font-mono font-black leading-none px-0.5 rounded ${
                      isSkyTheme
                        ? isSub1Active ? "bg-[#5EC6F2] text-[#0E171D]" : "bg-white/15 text-slate-300"
                        : isSub1Active ? "bg-slate-950 text-amber-400" : "bg-slate-300 text-slate-600"
                    }`}
                  >
                    1
                  </span>
                </div>
              </button>

              {/* Subtitle 2 Toggle */}
              <button
                type="button"
                onClick={toggleSecondarySubtitle}
                className={`h-7 w-7 rounded-md flex items-center justify-center transition-all cursor-pointer relative ${
                  isSkyTheme
                    ? isSub2Active
                      ? "bg-[#5EC6F2]/20 text-[#5EC6F2]"
                      : "text-slate-400 hover:text-white hover:bg-white/[0.06]"
                    : isSub2Active
                    ? "bg-emerald-600 text-white font-black shadow-xs ring-1 ring-emerald-400"
                    : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/80"
                }`}
                title={isSub2Active ? "الترجمة الثانية (مفعّلة 2️⃣) - انقر لإخفاء العرض فقط" : "الترجمة الثانية (معطّلة) - انقر لإظهار العرض"}
                aria-label="التحكم بعرض الترجمة الثانية"
              >
                <div className="relative flex items-center justify-center">
                  <Subtitles className={`w-3.5 h-3.5 ${isSkyTheme ? "" : isSub2Active ? "text-white" : "text-slate-500"}`} />
                  <span
                    className={`absolute -bottom-1 -right-1 text-[7.5px] font-mono font-black leading-none px-0.5 rounded ${
                      isSkyTheme
                        ? isSub2Active ? "bg-[#5EC6F2] text-[#0E171D]" : "bg-white/15 text-slate-300"
                        : isSub2Active ? "bg-black text-emerald-300" : "bg-slate-300 text-slate-600"
                    }`}
                  >
                    2
                  </span>
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowPlayerThemeModal(true)}
              className={`h-8 w-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                isSkyTheme
                  ? "bg-white/[0.05] hover:bg-white/[0.1] text-[#5EC6F2]"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-600"
              }`}
              title="ثيم وإعدادات مشغل الصوتيات"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              onClick={() => {
                setShowTranscriptPanel(!showTranscriptPanel);
                if (!showTranscriptPanel) setSidePanelView("transcript");
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs transition-colors cursor-pointer border ${
                isSkyTheme
                  ? showTranscriptPanel
                    ? "bg-[#5EC6F2]/15 text-[#5EC6F2] border-[#5EC6F2]/30"
                    : "bg-white/[0.05] hover:bg-white/[0.1] text-slate-200 border-white/[0.08]"
                  : showTranscriptPanel
                  ? "bg-blue-50 text-[#0056f6] border-blue-300 shadow-2xs"
                  : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
              }`}
              title={showTranscriptPanel ? "إخفاء لوحة الجمل والترجمة" : "إظهار لوحة الجمل والترجمة"}
            >
              <FileText className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-[#0056f6]"}`} />
              <span>لوحة الجمل</span>
            </button>
          </div>
        </header>
      )}

      {/* Main Workspace Body */}
      <div className={`flex-1 min-h-0 overflow-y-auto ${isPlayerOpen && currentFile ? "p-3 sm:p-6 space-y-5" : "flex flex-col p-0"}`}>
        {/* Real-time Upload Progress Banner when Player is active */}
        {uploading && currentFile && (
          <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white rounded-2xl p-3.5 shadow-lg border border-blue-400/30 animate-fadeIn">
            <div className="flex items-center justify-between gap-3 mb-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-xs sm:text-sm">
                      {uploadingFolderName ? `جاري رفع مجلد "${uploadingFolderName}"...` : "جاري رفع ملفات الوسائط..."}
                    </span>
                    <span className="bg-white/20 text-white text-[10px] font-black px-2 py-0.5 rounded-full">
                      {uploadProgress}%
                    </span>
                  </div>
                  <p className="text-[11px] text-blue-100 truncate mt-0.5">
                    {uploadingFileName && `الملف: ${uploadingFileName} • `}
                    {uploadingFolderName
                      ? `المجلد المستهدف: 📁 ${uploadingFolderName}`
                      : activeFolderId && folders.find(f => f.id === activeFolderId)
                      ? `المجلد المستهدف: 📁 ${folders.find(f => f.id === activeFolderId)?.name}`
                      : "المجلد المستهدف: 📁 المجلد الرئيسي"}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-sm font-black text-white/95">{uploadProgress}%</span>
              </div>
            </div>
            <div className="w-full h-2 bg-black/25 rounded-full overflow-hidden p-0.5">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 rounded-full transition-all duration-300 shadow-xs"
                style={{ width: `${Math.max(6, uploadProgress)}%` }}
              />
            </div>
          </div>
        )}
        {/* Notifications */}
        {errorMsg && (
          <div
            className={`p-3.5 rounded-xl flex items-center justify-between text-xs font-semibold animate-fadeIn ${
              isMinimalExplorerSurface || (isPlayerOpen && isSkyTheme)
                ? "bg-rose-500/10 border border-rose-500/25 text-rose-200 mx-4 mt-3"
                : "bg-rose-50 border border-rose-200 text-rose-800 shadow-xs"
            }`}
          >
            <div className="flex items-center gap-2">
              <AlertCircle className={`w-4 h-4 shrink-0 ${isMinimalExplorerSurface || (isPlayerOpen && isSkyTheme) ? "text-rose-400" : "text-rose-600"}`} />
              <span>{errorMsg}</span>
            </div>
            <button
              onClick={() => setErrorMsg(null)}
              className={`p-1 rounded-lg cursor-pointer ${
                isMinimalExplorerSurface || (isPlayerOpen && isSkyTheme)
                  ? "hover:bg-white/10 text-rose-300"
                  : "hover:bg-rose-100 text-rose-600"
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {successMsg && (
          <div
            className={`p-3.5 rounded-xl flex items-center justify-between text-xs font-semibold animate-fadeIn ${
              isMinimalExplorerSurface || (isPlayerOpen && isSkyTheme)
                ? "bg-[#5EC6F2]/10 border border-[#5EC6F2]/25 text-[#BEEAFD] mx-4 mt-3"
                : "bg-emerald-50 border border-emerald-200 text-emerald-800 shadow-xs"
            }`}
          >
            <div className="flex items-center gap-2">
              <Check className={`w-4 h-4 shrink-0 ${isMinimalExplorerSurface || (isPlayerOpen && isSkyTheme) ? "text-[#5EC6F2]" : "text-emerald-600"}`} />
              <span>{successMsg}</span>
            </div>
            <button
              onClick={() => setSuccessMsg(null)}
              className={`p-1 rounded-lg cursor-pointer ${
                isMinimalExplorerSurface || (isPlayerOpen && isSkyTheme)
                  ? "hover:bg-white/10 text-[#5EC6F2]"
                  : "hover:bg-emerald-100 text-emerald-600"
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* ======================================================== */}
        {/* ACTIVE MEDIA & SUBTITLES WORKSPACE (Like YouTube Player) */}
        {/* ======================================================== */}
        {isPlayerOpen && currentFile ? (
          <section
            ref={playerSectionRef}
            className={
              isFullscreen
                ? "fixed inset-0 z-[9999] bg-black flex flex-col w-full h-full max-h-[100dvh] p-0 m-0 overflow-hidden text-white select-none"
                : isImmersiveMode
                ? isSkyTheme
                  ? isSkyMinimal
                    ? "fixed inset-0 z-50 bg-[#121316] flex flex-col w-full h-full max-h-[100dvh] px-3 sm:px-5 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.65rem,env(safe-area-inset-bottom))] overflow-hidden text-white"
                    : "fixed inset-0 z-50 bg-[#101215] flex flex-col w-full h-full max-h-[100dvh] px-2.5 sm:px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.65rem,env(safe-area-inset-bottom))] overflow-hidden text-white"
                  : "fixed inset-0 z-50 bg-slate-950 flex flex-col w-full h-full max-h-[100dvh] p-2 sm:p-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-[max(0.65rem,env(safe-area-inset-bottom))] overflow-hidden text-white"
                : isSkyTheme
                ? isSkyMinimal
                  ? "bg-[#121316] rounded-2xl p-2.5 sm:p-4 text-white overflow-hidden"
                  : "bg-[#14171C] rounded-2xl p-2.5 sm:p-3.5 text-white border border-white/[0.07] overflow-hidden"
                : "bg-slate-900 rounded-xl p-2 sm:p-2.5 text-white shadow-2xl border border-slate-800 overflow-hidden"
            }
          >
            {/* Clean Top Bar for Sky Studio / Sky Minimal in Immersive Mode (never overlaps photo/video!) */}
            {isImmersiveMode && !isFullscreen && isSkyTheme && (
              <div
                className={`flex items-center justify-between gap-2 pb-2 mb-1.5 shrink-0 select-none ${
                  isSkyStudio ? "border-b border-white/[0.06]" : ""
                }`}
                onClick={(e) => e.stopPropagation()}
              >
                {/* Right (RTL Start): Back / Book + Title + Track Position */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={handleBackToFileManager}
                    className="w-8 h-8 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] active:scale-95 text-[#5EC6F2] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    title={activeBookContext ? `العودة للكتاب (ص ${activeBookContext.pageNumber || activeBookContext.pageIndex + 1})` : "الرجوع لمكتبة الوسائط"}
                  >
                    {activeBookContext ? (
                      <BookOpen className="w-4 h-4" />
                    ) : (
                      <ChevronRight className="w-4.5 h-4.5" />
                    )}
                  </button>

                  <div className="flex items-center gap-2 min-w-0">
                    <h2 className="text-[13.5px] sm:text-sm font-bold text-white truncate max-w-[160px] sm:max-w-sm">
                      {currentFile.title || currentFile.originalName}
                    </h2>
                    {currentPlaylistPosition && (
                      <span className="text-xs text-[#9AA3AF] font-mono tabular-nums shrink-0" dir="ltr">
                        {currentPlaylistPosition.index} / {currentPlaylistPosition.total}
                      </span>
                    )}
                    {isSkyStudio && activeTrack?.label && (
                      <span className="hidden xs:inline text-[11px] text-[#7D8590] truncate max-w-[110px]">
                        · {activeTrack.label}
                      </span>
                    )}
                  </div>
                </div>

                {/* Left (RTL End): Clean Icons + Options Menu */}
                <div className="flex items-center gap-1 shrink-0 relative">
                  {currentFile.type === "video" && (
                    <button
                      type="button"
                      onClick={handleToggleFullscreen}
                      className="w-8 h-8 rounded-xl text-[#9AA3AF] hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
                      title="ملء الشاشة (F)"
                    >
                      <Maximize2 className="w-4 h-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setShowTranscriptPanel(!showTranscriptPanel);
                      if (!showTranscriptPanel) setSidePanelView("transcript");
                    }}
                    className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      showTranscriptPanel
                        ? "text-[#5EC6F2] bg-[#5EC6F2]/10"
                        : "text-[#9AA3AF] hover:text-white hover:bg-white/[0.06]"
                    }`}
                    title={showTranscriptPanel ? "إخفاء نص الحوار" : "إظهار نص الحوار"}
                  >
                    <FileText className="w-4 h-4" />
                  </button>

                  {isSkyStudio && (
                    <button
                      type="button"
                      onClick={() => setShowPlayerThemeModal(true)}
                      className="w-8 h-8 rounded-xl text-[#9AA3AF] hover:text-[#5EC6F2] hover:bg-white/[0.06] flex items-center justify-center transition-colors cursor-pointer"
                      title="ثيم وإعدادات المشغل"
                    >
                      <Settings className="w-4 h-4" />
                    </button>
                  )}

                  <div className="relative" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowTopOptionsMenu(!showTopOptionsMenu);
                      }}
                      className={`w-8 h-8 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                        showTopOptionsMenu
                          ? "bg-[#5EC6F2] text-[#0E171D]"
                          : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.06]"
                      }`}
                      title="خيارات"
                    >
                      {isSkyMinimal ? <MoreHorizontal className="w-4.5 h-4.5" /> : <MoreVertical className="w-4 h-4" />}
                    </button>

                    {showTopOptionsMenu && (
                      <div
                        ref={topOptionsMenuRef}
                        className="absolute left-0 top-full mt-1.5 z-50 min-w-[215px] bg-[#1B1E24] rounded-2xl p-1.5 shadow-2xl animate-scaleUp text-right border border-white/[0.09]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowTopOptionsMenu(false);
                            setShowPlayerThemeModal(true);
                          }}
                          className="w-full px-3 py-2 hover:bg-white/[0.06] text-white rounded-xl text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <Palette className="w-4 h-4 text-[#5EC6F2]" />
                            <span>ثيم المشغل</span>
                          </div>
                          <span className="text-[10px] text-[#5EC6F2]">
                            {isSkyWorkspace ? "متكامل" : isSkyMinimal ? "صافي" : "استوديو"}
                          </span>
                        </button>

                        {isSkyMinimal && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowTranscriptSearch((v) => !v);
                                setShowTranscriptPanel(true);
                                setSidePanelView("transcript");
                                setShowTopOptionsMenu(false);
                              }}
                              className="w-full px-3 py-2 hover:bg-white/[0.06] text-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                            >
                              <Search className="w-4 h-4 text-[#5EC6F2]" />
                              <span>بحث في النص</span>
                            </button>
                            <div className="px-2 py-1.5 flex items-center justify-between gap-1 text-xs">
                              <span className="text-[#9AA3AF] text-[11px] px-1">سرعة</span>
                              <div className="flex items-center gap-1">
                                {[0.75, 1, 1.25, 1.5].map((r) => (
                                  <button
                                    key={r}
                                    type="button"
                                    onClick={() => handleSpeedChange(r)}
                                    className={`px-1.5 py-0.5 rounded-md font-mono text-[10.5px] cursor-pointer ${
                                      playbackRate === r ? "bg-[#5EC6F2] text-[#0E171D] font-bold" : "bg-white/[0.06] text-slate-300"
                                    }`}
                                  >
                                    {r}x
                                  </button>
                                ))}
                              </div>
                            </div>
                          </>
                        )}

                        <div className="my-1 border-t border-white/[0.07]" />

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleSubtitlesOverlay();
                          }}
                          className="w-full px-3 py-2 hover:bg-white/[0.06] text-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <Subtitles className={`w-4 h-4 ${showSubtitlesOverlay ? "text-[#5EC6F2]" : "text-slate-400"}`} />
                            <span>تفعيل الترجمة</span>
                          </div>
                          <span className={`text-[10px] ${showSubtitlesOverlay ? "text-[#5EC6F2]" : "text-slate-400"}`}>
                            {showSubtitlesOverlay ? "مفعّلة" : "معطّلة"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowTranscriptPanel(true);
                            setSidePanelView("subtitles");
                            setShowTopOptionsMenu(false);
                          }}
                          className="w-full px-3 py-2 hover:bg-white/[0.06] text-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer"
                        >
                          <div className="flex items-center gap-2">
                            <Languages className="w-4 h-4 text-[#5EC6F2]" />
                            <span>المسارات</span>
                          </div>
                          {activeTrack && (
                            <span className="text-[10px] text-[#9AA3AF] max-w-[75px] truncate">
                              {activeTrack.label}
                            </span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowSubtitleStyleModal(true);
                            setShowTopOptionsMenu(false);
                          }}
                          className="w-full px-3 py-2 hover:bg-white/[0.06] text-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                        >
                          <Sliders className="w-4 h-4 text-[#5EC6F2]" />
                          <span>تخصيص الستايل</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowSubtitleUploadModal(true);
                            setShowTopOptionsMenu(false);
                          }}
                          className="w-full px-3 py-2 hover:bg-white/[0.06] text-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                        >
                          <Upload className="w-4 h-4 text-[#5EC6F2]" />
                          <span>رفع ترجمة (SRT/VTT)</span>
                        </button>

                        {activeTrack && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowTranslateModal(true);
                                setShowTopOptionsMenu(false);
                              }}
                              className="w-full px-3 py-2 hover:bg-white/[0.06] text-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                            >
                              <Sparkles className="w-4 h-4 text-[#5EC6F2]" />
                              <span>ترجمة بالذكاء الاصطناعي</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowCharacterClassifierModal(true);
                                setShowTopOptionsMenu(false);
                              }}
                              className="w-full px-3 py-2 hover:bg-white/[0.06] text-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                            >
                              <Users className="w-4 h-4 text-[#5EC6F2]" />
                              <span>الشخصيات والعرض</span>
                            </button>
                          </>
                        )}

                        {currentFile.type === "audio" && (
                          <>
                            <div className="my-1 border-t border-white/[0.07]" />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowTopOptionsMenu(false);
                                audioBgInputRef.current?.click();
                              }}
                              className="w-full px-3 py-2 hover:bg-white/[0.06] text-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                            >
                              <ImageIcon className="w-4 h-4 text-[#5EC6F2]" />
                              <span>{currentAudioBgUrl ? "تغيير صورة الخلفية" : "رفع صورة خلفية للموقف"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowTopOptionsMenu(false);
                                void handlePasteAudioBgFromClipboard();
                              }}
                              className="w-full px-3 py-2 hover:bg-white/[0.06] text-slate-200 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                            >
                              <ClipboardPaste className="w-4 h-4 text-[#5EC6F2]" />
                              <span>لصق صورة من الحافظة</span>
                            </button>
                            {currentAudioBgUrl && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShowTopOptionsMenu(false);
                                  handleRemoveAudioBg();
                                }}
                                className="w-full px-3 py-2 hover:bg-rose-500/15 text-rose-300 rounded-xl text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4 text-rose-400" />
                                <span>إزالة صورة الخلفية</span>
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Split Grid / Flex: Player View + Interactive Resizable Divider + Transcript Panel */}
            <div
              ref={splitContainerRef}
              style={
                shouldRotateLandscape
                  ? {
                      position: "absolute",
                      top: "50%",
                      left: "50%",
                      width: `${viewportDimensions.height}px`,
                      height: `${viewportDimensions.width}px`,
                      transform: `translate(-50%, -50%) rotate(${landscapeRotationAngle}deg)`,
                      transformOrigin: "center center",
                      maxWidth: "none",
                      maxHeight: "none",
                      overflow: "hidden",
                    }
                  : isSkyWorkspace && !isFullscreen
                  ? ({
                      "--ws-chat-width": `${wsChatWidthRatio}%`,
                      "--ws-video-ratio": `${wsVideoHeightRatio}%`,
                    } as React.CSSProperties)
                  : undefined
              }
              className={
                isFullscreen
                  ? shouldRotateLandscape
                    ? "flex flex-col relative w-full h-full"
                    : "flex-1 w-full h-full relative overflow-hidden flex flex-col"
                  : isSkyWorkspace
                  ? `flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_14px_var(--ws-chat-width)] lg:grid-rows-[minmax(200px,var(--ws-video-ratio))_14px_minmax(0,1fr)] gap-3 lg:gap-0 overflow-y-auto lg:overflow-hidden ${wsActiveResize ? "select-none" : ""}`
                  : isImmersiveMode
                  ? `flex-1 flex ${isHorizontalSplit ? "flex-row" : "flex-col"} overflow-hidden ${
                      showTranscriptPanel ? "gap-0" : isSkyTheme ? "gap-3" : "gap-2"
                    } min-h-0 relative ${isResizingSplit ? "select-none" : ""}`
                  : `grid grid-cols-1 lg:grid-cols-12 ${isSkyTheme ? "gap-3" : "gap-2"}`
              }
            >
              {/* Media Player Column */}
              <div
                style={
                  isImmersiveMode && !isFullscreen && !isSkyWorkspace && showTranscriptPanel && !isHorizontalSplit
                    ? { flex: `0 0 ${splitMediaRatio}%` }
                    : undefined
                }
                className={
                  isFullscreen
                    ? "w-full h-full relative flex flex-col min-w-0 min-h-0"
                    : isSkyWorkspace
                    ? "lg:col-start-1 lg:col-end-2 lg:row-start-1 lg:row-end-2 flex flex-col min-w-0 min-h-0 lg:h-full gap-2 overflow-hidden"
                    : isImmersiveMode
                    ? `${
                        showTranscriptPanel && !isHorizontalSplit ? "" : "flex-1"
                      } flex flex-col min-w-0 min-h-0 gap-2 justify-between overflow-hidden`
                    : `${showTranscriptPanel ? "lg:col-span-7 xl:col-span-8" : "lg:col-span-12"} flex flex-col gap-2`
                }
              >
                {/* VIDEO OR AUDIO STAGE */}
                <div
                  onPointerDown={(e) => {
                    if (isFullscreen && showFullscreenControls) resetFullscreenControlsTimer();
                    handleStagePointerDown(e);
                  }}
                  onPointerUp={handleStagePointerUp}
                  onPointerCancel={handleStagePointerCancel}
                  onContextMenu={(e) => {
                    if (isFullscreen) {
                      e.preventDefault();
                      e.stopPropagation();
                      singleSentencePlaybackEndRef.current = null;
                      stopSingleSentenceMonitor();
                      if (showFullscreenAssistantRef.current) {
                        setShowFullscreenAssistant(false);
                        smoothPlay();
                      } else {
                        smoothPause();
                        setShowSubtitleStyleModal(false);
                        setShowTopOptionsMenu(false);
                        setAudioStageContextMenu(null);
                        setShowFullscreenAssistant(true);
                        window.setTimeout(() => {
                          fullscreenAssistantDrawerRef.current
                            ?.querySelector<HTMLTextAreaElement>("textarea")
                            ?.focus();
                        }, 80);
                      }
                      return;
                    }
                    if (currentFile.type !== "audio") return;
                    e.preventDefault();
                    e.stopPropagation();
                    setAudioStageContextMenu({ x: e.clientX, y: e.clientY });
                  }}
                  onMouseMove={() => {
                    if (isFullscreen && showFullscreenControls) resetFullscreenControlsTimer();
                  }}
                  onTouchStart={() => {
                    if (isFullscreen && showFullscreenControls) resetFullscreenControlsTimer();
                  }}
                  className={
                    isFullscreen
                      ? "flex-1 relative bg-black overflow-hidden flex items-center justify-center min-h-0 w-full h-full cursor-pointer select-none touch-none"
                      : isSkyWorkspace
                      ? `relative rounded-2xl bg-[#15181D] overflow-hidden flex items-center justify-center aspect-video lg:aspect-auto lg:flex-1 lg:min-h-0 w-full max-h-[38vh] lg:max-h-none group cursor-pointer select-none touch-none`
                      : isImmersiveMode
                      ? isSkyTheme
                        ? `flex-1 relative rounded-2xl bg-[#15181D] overflow-hidden flex items-center justify-center min-h-0 group ${isSkyStudio ? "border border-white/[0.06]" : ""} cursor-pointer select-none touch-none`
                        : "flex-1 relative rounded-lg bg-black overflow-hidden flex items-center justify-center min-h-0 group border border-slate-800/80 shadow-2xl cursor-pointer select-none touch-none"
                      : currentFile.type === "audio"
                      ? isSkyTheme
                        ? `relative rounded-2xl bg-[#15181D] overflow-hidden flex items-center justify-center aspect-video w-full max-h-[440px] group ${isSkyStudio ? "border border-white/[0.06]" : ""} cursor-pointer select-none touch-none`
                        : "relative rounded-lg bg-black overflow-hidden flex items-center justify-center aspect-video w-full max-h-[440px] group border border-slate-800 shadow-inner cursor-pointer select-none touch-none"
                      : isSkyTheme
                      ? `relative rounded-2xl bg-[#15181D] overflow-hidden flex items-center justify-center min-h-[260px] sm:min-h-[380px] group ${isSkyStudio ? "border border-white/[0.06]" : ""} cursor-pointer select-none touch-none`
                      : "relative rounded-lg bg-black overflow-hidden flex items-center justify-center min-h-[260px] sm:min-h-[380px] group border border-slate-800 shadow-inner cursor-pointer select-none touch-none"
                  }
                >
                  {/* Sleek Floating Top Header (Classic Immersive and Fullscreen only; Sky non-fullscreen renders its own clean bar above the stage) */}
                  {((isImmersiveMode && !isSkyTheme) || isFullscreen) && (
                    <div
                      className={`absolute top-0 inset-x-0 z-40 flex items-center justify-between gap-2 text-white transition-all duration-300 pointer-events-auto select-none ${
                        isSkyTheme && isFullscreen
                          ? "bg-gradient-to-b from-black/45 via-black/15 to-transparent px-3.5 py-3 sm:px-5 sm:py-4"
                          : "bg-gradient-to-b from-black/85 via-slate-950/60 to-transparent p-2.5 sm:p-3.5"
                      } ${
                        isFullscreen
                          ? showFullscreenControls
                            ? "opacity-100 translate-y-0"
                            : "opacity-0 -translate-y-6 pointer-events-none"
                          : "opacity-100 translate-y-0"
                      }`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isFullscreen && showFullscreenControls) resetFullscreenControlsTimer();
                      }}
                      onMouseMove={() => {
                        if (isFullscreen && showFullscreenControls) resetFullscreenControlsTimer();
                      }}
                      onTouchStart={() => {
                        if (isFullscreen && showFullscreenControls) resetFullscreenControlsTimer();
                      }}
                    >
                      {/* Left: Back to files + Media Title */}
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          onClick={handleBackToFileManager}
                          className={
                            isSkyTheme && isFullscreen
                              ? `h-10 rounded-full flex items-center gap-1.5 text-xs font-medium transition-all cursor-pointer shrink-0 bg-[#121212]/58 backdrop-blur-xl border border-white/[0.12] text-white/90 hover:text-white hover:bg-white/[0.18] shadow-[0_4px_20px_rgba(0,0,0,0.32)] ${
                                  activeBookContext ? "px-3.5" : "w-10 justify-center"
                                }`
                              : `h-8 px-2.5 rounded-full flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer shrink-0 shadow-md ${
                                  activeBookContext
                                    ? "bg-amber-500/95 hover:bg-amber-400 text-slate-950 font-black border border-amber-300"
                                    : "w-8 h-8 rounded-full bg-black/60 hover:bg-white/20 active:scale-95 border border-white/20 text-white"
                                }`
                          }
                          title={activeBookContext ? `العودة للكتاب (ص ${activeBookContext.pageNumber || activeBookContext.pageIndex + 1})` : "الرجوع لمدير الملفات"}
                        >
                          {activeBookContext ? (
                            <>
                              <BookOpen className="w-4 h-4" />
                              <span className="hidden xs:inline">العودة للكتاب</span>
                            </>
                          ) : (
                            <ChevronLeft className="w-[18px] h-[18px] rtl:rotate-180" />
                          )}
                        </button>

                        <h2
                          className={`truncate max-w-[140px] xs:max-w-[200px] sm:max-w-xs md:max-w-md ${
                            isSkyTheme && isFullscreen
                              ? "text-[13px] sm:text-sm font-medium text-white/95 tracking-tight drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
                              : "text-xs sm:text-sm font-bold text-white"
                          }`}
                        >
                          {currentFile.title || currentFile.originalName}
                        </h2>
                      </div>

                      {/* Right: Clean Action Controls (Grouped frosted-glass capsule in Sky Fullscreen) */}
                      <div
                        className={`flex items-center shrink-0 ${
                          isSkyTheme && isFullscreen
                            ? "h-10 px-1 gap-0.5 rounded-full bg-[#121212]/58 backdrop-blur-xl border border-white/[0.12] shadow-[0_4px_20px_rgba(0,0,0,0.32)]"
                            : "gap-1.5"
                        }`}
                      >
                        {/* Sentences / Transcript Toggle Button (Hidden in fullscreen mode per user requirement) */}
                        {!isFullscreen && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowTranscriptPanel(!showTranscriptPanel);
                              if (!showTranscriptPanel) setSidePanelView("transcript");
                            }}
                            className={`h-7 px-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 border-0 outline-none ${
                              showTranscriptPanel && sidePanelView === "transcript"
                                ? "bg-blue-600 text-white shadow-xs"
                                : "bg-black/50 text-slate-300 hover:text-white hover:bg-black/75 backdrop-blur-md"
                            }`}
                            title={showTranscriptPanel ? "إخفاء لوحة الجمل" : "إظهار لوحة الجمل"}
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">الجمل</span>
                          </button>
                        )}

                        {/* Instant Assistant Toggle Button in Fullscreen Mode (next to orientation toggle) */}
                        {isFullscreen && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!showFullscreenAssistant) {
                                singleSentencePlaybackEndRef.current = null;
                                stopSingleSentenceMonitor();
                                smoothPause();
                                setShowSubtitleStyleModal(false);
                                setShowTopOptionsMenu(false);
                                setShowFullscreenAssistant(true);
                              } else {
                                setShowFullscreenAssistant(false);
                              }
                            }}
                            className={`transition-all cursor-pointer flex items-center justify-center border-0 outline-none ${
                              isSkyTheme
                                ? `w-8.5 h-8.5 rounded-full ${
                                    showFullscreenAssistant
                                      ? "bg-white/[0.22] text-white"
                                      : "text-white/85 hover:text-white hover:bg-white/[0.14]"
                                  }`
                                : `w-7 h-7 rounded-lg ${
                                    showFullscreenAssistant
                                      ? "bg-white/25 text-white"
                                      : "bg-black/50 text-slate-300 hover:text-white hover:bg-black/75 backdrop-blur-md"
                                  }`
                            }`}
                            title={showFullscreenAssistant ? "إغلاق المساعد الفوري" : "فتح المساعد الفوري"}
                            aria-label={showFullscreenAssistant ? "إغلاق المساعد الفوري" : "فتح المساعد الفوري"}
                          >
                            <MessageSquare className={isSkyTheme ? "w-[17px] h-[17px]" : "w-3.5 h-3.5"} />
                          </button>
                        )}

                        {/* Orientation Toggle Button in Fullscreen Mode (Distinct Smartphone rotate icon in Sky Fullscreen) */}
                        {isFullscreen && currentFile.type === "video" && (
                          <button
                            type="button"
                            onClick={handleCycleOrientation}
                            className={`transition-all cursor-pointer flex items-center justify-center border-0 outline-none ${
                              isSkyTheme
                                ? `w-8.5 h-8.5 rounded-full ${
                                    shouldRotateLandscape
                                      ? "bg-white/[0.2] text-white"
                                      : "text-white/85 hover:text-white hover:bg-white/[0.14]"
                                  }`
                                : `px-2 h-7 rounded-lg text-xs font-bold gap-1.5 ${
                                    shouldRotateLandscape
                                      ? "bg-amber-500/30 text-amber-300 ring-1 ring-amber-400/50"
                                      : "bg-black/50 text-slate-300 hover:text-white hover:bg-black/75 backdrop-blur-md"
                                  }`
                            }`}
                            title={
                              landscapeRotationAngle === 90
                                ? "أفقي إجباري (90°) - اضغط لعكس الاتجاه أو التحويل للرأسي"
                                : landscapeRotationAngle === 270
                                ? "أفقي معكوس (270°) - اضغط للتحويل للرأسي"
                                : "رأسي - اضغط للتحويل للأفقي الإجباري"
                            }
                          >
                            {isSkyTheme ? (
                              <Smartphone
                                className={`w-[17px] h-[17px] transition-transform duration-300 ${
                                  landscapeRotationAngle === 90
                                    ? "rotate-90 text-white"
                                    : landscapeRotationAngle === 270
                                    ? "-rotate-90 text-white"
                                    : "text-white/85"
                                }`}
                              />
                            ) : (
                              <>
                                <RotateCw
                                  className={`w-3.5 h-3.5 transition-transform duration-300 ${
                                    landscapeRotationAngle === 90
                                      ? "rotate-90 text-amber-300"
                                      : landscapeRotationAngle === 270
                                      ? "rotate-270 text-amber-300"
                                      : "text-slate-300"
                                  }`}
                                />
                                <span className="text-[10.5px] font-medium">
                                  {landscapeRotationAngle === 90 ? "أفقي" : landscapeRotationAngle === 270 ? "180°" : "رأسي"}
                                </span>
                              </>
                            )}
                          </button>
                        )}

                        {/* Fullscreen Toggle (Video only) */}
                        {currentFile.type === "video" && (
                          <button
                            type="button"
                            onClick={handleToggleFullscreen}
                            className={`transition-all cursor-pointer flex items-center justify-center border-0 outline-none ${
                              isSkyTheme && isFullscreen
                                ? "w-8.5 h-8.5 rounded-full text-white/85 hover:text-white hover:bg-white/[0.14]"
                                : isFullscreen
                                ? "w-7 h-7 rounded-lg bg-transparent text-white/90 hover:text-white hover:bg-white/10"
                                : "w-7 h-7 rounded-lg bg-black/50 text-slate-300 hover:text-white hover:bg-black/75 backdrop-blur-md"
                            }`}
                            title={isFullscreen ? "تصغير الشاشة (Esc / F)" : "ملء الشاشة بالكامل (F)"}
                          >
                            {isFullscreen ? (
                              <Minimize2 className="w-[17px] h-[17px]" />
                            ) : (
                              <Maximize2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                        )}

                        {/* Symbolic Options Button (⋮) & Unified Smart Menu */}
                        <div className="relative" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowTopOptionsMenu(!showTopOptionsMenu);
                            }}
                            className={`transition-all cursor-pointer flex items-center justify-center border-0 outline-none ${
                              isSkyTheme && isFullscreen
                                ? `w-8.5 h-8.5 rounded-full ${
                                    showTopOptionsMenu
                                      ? "bg-white/[0.2] text-white"
                                      : "text-white/85 hover:text-white hover:bg-white/[0.14]"
                                  }`
                                : `w-7 h-7 rounded-lg ${
                                    showTopOptionsMenu
                                      ? "bg-blue-600 text-white shadow-xs"
                                      : "bg-black/50 text-slate-300 hover:text-white hover:bg-black/75 backdrop-blur-md"
                                  }`
                            }`}
                            title="خيارات"
                          >
                            <MoreVertical className="w-[17px] h-[17px]" />
                          </button>

                          {/* Top Options Dropdown Menu (Frosted monochrome glass & scrollable on short screens in Sky Fullscreen) */}
                          {showTopOptionsMenu && (
                            <div
                              ref={topOptionsMenuRef}
                              className={`absolute left-0 top-full mt-2 z-50 min-w-[215px] max-h-[calc(100vh-76px)] overflow-y-auto overscroll-contain rounded-2xl p-1.5 shadow-2xl animate-scaleUp text-right shadow-black/80 ${
                                isSkyTheme && isFullscreen
                                  ? "bg-[#121212]/85 backdrop-blur-2xl border border-white/[0.12]"
                                  : isSkyTheme
                                  ? "bg-[#1B1E24] backdrop-blur-md border border-white/[0.09]"
                                  : "bg-slate-900/98 backdrop-blur-md border-0 ring-1 ring-white/10"
                              }`}
                              onClick={(e) => e.stopPropagation()}
                            >
                              {/* 0. Player Theme Switcher */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShowTopOptionsMenu(false);
                                  setShowPlayerThemeModal(true);
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-between cursor-pointer border-0 ${
                                  isSkyTheme && isFullscreen
                                    ? "hover:bg-white/[0.08] text-white/90 hover:text-white"
                                    : isSkyTheme
                                    ? "hover:bg-white/[0.06] text-[#7DD3FC] hover:text-white"
                                    : "hover:bg-slate-800 text-sky-300 hover:text-sky-200"
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <Palette
                                    className={`w-4 h-4 ${
                                      isSkyTheme && isFullscreen
                                        ? "text-white/80"
                                        : isSkyTheme
                                        ? "text-[#5EC6F2]"
                                        : "text-sky-400"
                                    }`}
                                  />
                                  <span>ثيم ومظهر المشغل</span>
                                </div>
                              </button>

                              {/* 1. Toggle Subtitles / تفعيل الترجمة */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleSubtitlesOverlay();
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-between cursor-pointer border-0 ${
                                  isSkyTheme
                                    ? "hover:bg-white/[0.08] text-white/90 hover:text-white"
                                    : "hover:bg-slate-800 text-slate-200 hover:text-white"
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <Subtitles
                                    className={`w-4 h-4 ${
                                      isSkyTheme && isFullscreen
                                        ? showSubtitlesOverlay ? "text-white" : "text-white/50"
                                        : showSubtitlesOverlay
                                        ? isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-400"
                                        : "text-slate-400"
                                    }`}
                                  />
                                  <span>تفعيل الترجمة</span>
                                </div>
                                <span
                                  className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                    isSkyTheme && isFullscreen
                                      ? showSubtitlesOverlay
                                        ? "bg-white text-[#111111]"
                                        : "bg-white/[0.08] text-white/60"
                                      : showSubtitlesOverlay
                                      ? isSkyTheme
                                        ? "bg-[#5EC6F2]/15 text-[#7DD3FC]"
                                        : "bg-emerald-500/20 text-emerald-300"
                                      : isSkyTheme
                                      ? "bg-white/[0.06] text-slate-400"
                                      : "bg-slate-800 text-slate-400"
                                  }`}
                                >
                                  {showSubtitlesOverlay ? "مفعّلة" : "معطّلة"}
                                </span>
                              </button>

                              {/* 2. Subtitle Tracks / المسارات */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShowTranscriptPanel(true);
                                  setSidePanelView("subtitles");
                                  setShowTopOptionsMenu(false);
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-between cursor-pointer border-0 ${
                                  isSkyTheme
                                    ? "hover:bg-white/[0.08] text-white/90 hover:text-white"
                                    : "hover:bg-slate-800 text-slate-200 hover:text-white"
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <Languages
                                    className={`w-4 h-4 ${
                                      isSkyTheme && isFullscreen
                                        ? "text-white/80"
                                        : isSkyTheme
                                        ? "text-[#5EC6F2]"
                                        : "text-blue-400"
                                    }`}
                                  />
                                  <span>المسارات</span>
                                </div>
                                {activeTrack && (
                                  <span
                                    className={`text-[10px] max-w-[80px] truncate ${
                                      isSkyTheme && isFullscreen
                                        ? "text-white/60"
                                        : isSkyTheme
                                        ? "text-[#7DD3FC]/80"
                                        : "text-blue-300/80"
                                    }`}
                                  >
                                    {activeTrack.label}
                                  </span>
                                )}
                              </button>

                              {/* 3. Subtitle Design / تخصيص الستايل */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShowSubtitleStyleModal(true);
                                  setShowTopOptionsMenu(false);
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                                  isSkyTheme
                                    ? "hover:bg-white/[0.08] text-white/90 hover:text-white"
                                    : "hover:bg-slate-800 text-slate-200 hover:text-white"
                                }`}
                              >
                                <Palette
                                  className={`w-4 h-4 ${
                                    isSkyTheme && isFullscreen
                                      ? "text-white/80"
                                      : isSkyTheme
                                      ? "text-[#5EC6F2]"
                                      : "text-amber-400"
                                  }`}
                                />
                                <span>تخصيص الستايل</span>
                              </button>

                              {/* Fullscreen Playback Controls (Speed & Loop tucked cleanly into Options menu) */}
                              {isSkyTheme && isFullscreen && (
                                <>
                                  <div className="my-1 border-t border-white/[0.09]" />

                                  {/* Playback Speed */}
                                  <div className="px-3 py-2 space-y-2">
                                    <div className="flex items-center justify-between text-xs font-semibold text-white/90">
                                      <span className="flex items-center gap-2">
                                        <Zap className="w-3.5 h-3.5 text-white/80" />
                                        سرعة التشغيل
                                      </span>
                                      <span className="text-[11px] font-mono text-white/75 tabular-nums">
                                        {playbackRate}×
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-1 font-mono text-[11px]" dir="ltr">
                                      {PLAYBACK_SPEEDS.map((rate) => (
                                        <button
                                          key={rate}
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleSpeedChange(rate);
                                            triggerHud("سرعة التشغيل", `${rate}x`);
                                          }}
                                          className={`py-1 rounded-lg text-center transition-colors cursor-pointer ${
                                            playbackRate === rate
                                              ? "bg-white text-[#111111] font-bold"
                                              : "bg-white/[0.07] hover:bg-white/[0.15] text-white/80"
                                          }`}
                                        >
                                          {rate === 1 ? "1×" : `${rate}×`}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Loop Toggle */}
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setIsLooping(!isLooping);
                                    }}
                                    className="w-full px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center justify-between cursor-pointer border-0 hover:bg-white/[0.08] text-white/90 hover:text-white"
                                  >
                                    <div className="flex items-center gap-2">
                                      <Repeat className={`w-4 h-4 ${isLooping ? "text-white" : "text-white/55"}`} />
                                      <span>تكرار المقطع</span>
                                    </div>
                                    <span
                                      className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                        isLooping
                                          ? "bg-white text-[#111111]"
                                          : "bg-white/[0.08] text-white/60"
                                      }`}
                                    >
                                      {isLooping ? "مفعّل" : "معطّل"}
                                    </span>
                                  </button>
                                </>
                              )}

                              <div className={`my-1 border-t ${isSkyTheme ? "border-white/[0.09]" : "border-slate-800/80"}`} />

                              {/* 4. Upload Subtitle / رفع ترجمة */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShowSubtitleUploadModal(true);
                                  setShowTopOptionsMenu(false);
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                                  isSkyTheme
                                    ? "hover:bg-white/[0.08] text-white/90 hover:text-white"
                                    : "hover:bg-slate-800 text-slate-200 hover:text-white"
                                }`}
                              >
                                <Upload
                                  className={`w-4 h-4 ${
                                    isSkyTheme && isFullscreen
                                      ? "text-white/80"
                                      : isSkyTheme
                                      ? "text-[#5EC6F2]"
                                      : "text-indigo-400"
                                  }`}
                                />
                                <span>رفع ترجمة (SRT/VTT)</span>
                              </button>

                              {/* 5. Gemini AI Translation & Character Classification */}
                              {activeTrack && (
                                <>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setShowTranslateModal(true);
                                      setShowTopOptionsMenu(false);
                                    }}
                                    className={`w-full px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                                      isSkyTheme
                                        ? "hover:bg-white/[0.08] text-white/90 hover:text-white"
                                        : "hover:bg-slate-800 text-slate-200 hover:text-white"
                                    }`}
                                  >
                                    <Sparkles
                                      className={`w-4 h-4 ${
                                        isSkyTheme && isFullscreen
                                          ? "text-white/80"
                                          : isSkyTheme
                                          ? "text-[#5EC6F2]"
                                          : "text-purple-400"
                                      }`}
                                    />
                                    <span>ترجمة بالذكاء الاصطناعي</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setShowCharacterClassifierModal(true);
                                      setShowTopOptionsMenu(false);
                                    }}
                                    className={`w-full px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                                      isSkyTheme
                                        ? "hover:bg-white/[0.08] text-white/90 hover:text-white"
                                        : "hover:bg-slate-800 text-slate-200 hover:text-white"
                                    }`}
                                  >
                                    <Users
                                      className={`w-4 h-4 ${
                                        isSkyTheme && isFullscreen
                                          ? "text-white/80"
                                          : isSkyTheme
                                          ? "text-[#5EC6F2]"
                                          : "text-sky-400"
                                      }`}
                                    />
                                    <span>الشخصيات والعرض</span>
                                  </button>
                                </>
                              )}

                              {/* 6. Audio Scene Background Image (50%) */}
                              {currentFile.type === "audio" && (
                                <>
                                  <div className={`my-1 border-t ${isSkyTheme ? "border-white/[0.09]" : "border-slate-800/80"}`} />
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setShowTopOptionsMenu(false);
                                      audioBgInputRef.current?.click();
                                    }}
                                    className={`w-full px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                                      isSkyTheme
                                        ? "hover:bg-white/[0.08] text-white/90 hover:text-white"
                                        : "hover:bg-slate-800 text-slate-200 hover:text-white"
                                    }`}
                                  >
                                    <ImageIcon
                                      className={`w-4 h-4 ${
                                        isSkyTheme && isFullscreen
                                          ? "text-white/80"
                                          : isSkyTheme
                                          ? "text-[#5EC6F2]"
                                          : "text-emerald-400"
                                      }`}
                                    />
                                    <span>{currentAudioBgUrl ? "تغيير صورة الخلفية" : "رفع صورة خلفية للموقف"}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setShowTopOptionsMenu(false);
                                      void handlePasteAudioBgFromClipboard();
                                    }}
                                    className={`w-full px-3 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                                      isSkyTheme
                                        ? "hover:bg-white/[0.08] text-white/90 hover:text-white"
                                        : "hover:bg-slate-800 text-slate-200 hover:text-white"
                                    }`}
                                  >
                                    <ClipboardPaste
                                      className={`w-4 h-4 ${
                                        isSkyTheme && isFullscreen
                                          ? "text-white/80"
                                          : isSkyTheme
                                          ? "text-[#5EC6F2]"
                                          : "text-emerald-400"
                                      }`}
                                    />
                                    <span>لصق صورة من الحافظة</span>
                                  </button>
                                  {currentAudioBgUrl && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setShowTopOptionsMenu(false);
                                        handleRemoveAudioBg();
                                      }}
                                      className="w-full px-3 py-2 hover:bg-rose-950/50 text-rose-300 hover:text-rose-200 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0"
                                    >
                                      <Trash2 className="w-4 h-4 text-rose-400" />
                                      <span>إزالة صورة الخلفية</span>
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Unified Floating Top Pill Bar Notification (Subtitles, Sentence, Volume, Seek, Playback) */}
                  <div
                    className={`absolute top-4 sm:top-5 left-1/2 -translate-x-1/2 z-45 flex justify-center items-center max-w-[calc(100%-24px)] transition-all duration-200 ease-out ${
                      unifiedPillNotice
                        ? "opacity-100 translate-y-0 scale-100 pointer-events-auto"
                        : "opacity-0 -translate-y-2 scale-95 pointer-events-none"
                    }`}
                  >
                    <div
                      className={`flex items-center gap-2 backdrop-blur-xl px-3.5 py-1.5 rounded-full transition-colors cursor-default select-none whitespace-nowrap ${
                        isSkyTheme
                          ? "bg-black/72 border border-white/[0.09] text-white/95 shadow-[0_8px_28px_rgba(0,0,0,0.45)]"
                          : "bg-black/78 border border-white/[0.12] text-white shadow-[0_8px_28px_rgba(0,0,0,0.45)]"
                      }`}
                      onClick={(e) => e.stopPropagation()}
                      onPointerDown={(e) => e.stopPropagation()}
                      onPointerEnter={() => {
                        if (unifiedPillTimerRef.current) {
                          window.clearTimeout(unifiedPillTimerRef.current);
                          unifiedPillTimerRef.current = null;
                        }
                      }}
                      onPointerLeave={() => {
                        if (unifiedPillNotice) {
                          const resumeMs =
                            unifiedPillNotice.type === "play" || unifiedPillNotice.type === "pause" ? 700 : 1800;
                          triggerUnifiedNotice(unifiedPillNotice, resumeMs);
                        }
                      }}
                    >
                      {/* 1. Subtitles Mode (Circles 1 and 2) */}
                      {unifiedPillNotice?.type === "subtitles" && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePrimarySubtitle();
                            }}
                            title={isSub1Active ? "الترجمة الأولى (مفعّلة) - اضغط للإخفاء" : "الترجمة الأولى (معطّلة) - اضغط للإظهار"}
                            className="flex items-center gap-1.5 cursor-pointer focus:outline-hidden group"
                          >
                            <span
                              className={`w-2.5 h-2.5 rounded-full transition-all duration-200 ${
                                isSub1Active
                                  ? "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.55)]"
                                  : "bg-white/25 group-hover:bg-white/45"
                              }`}
                            />
                            <span className={`text-[11px] font-semibold font-mono transition-colors ${
                              isSub1Active ? "text-white" : "text-white/45"
                            }`}>
                              1
                            </span>
                          </button>

                          {hasSecondarySubtitleOption && (
                            <>
                              <div className="w-px h-3 bg-white/15 mx-0.5" />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleSecondarySubtitle();
                                }}
                                title={isSub2Active ? "الترجمة الثانية (مفعّلة) - اضغط للإخفاء" : "الترجمة الثانية (معطّلة) - اضغط للإظهار"}
                                className="flex items-center gap-1.5 cursor-pointer focus:outline-hidden group"
                              >
                                <span
                                  className={`w-2.5 h-2.5 rounded-full transition-all duration-200 ${
                                    isSub2Active
                                      ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.55)]"
                                      : "bg-white/25 group-hover:bg-white/45"
                                  }`}
                                />
                                <span className={`text-[11px] font-semibold font-mono transition-colors ${
                                  isSub2Active ? "text-white" : "text-white/45"
                                }`}>
                                  2
                                </span>
                              </button>
                            </>
                          )}
                        </>
                      )}

                      {/* 2. Sentence Navigation Mode */}
                      {unifiedPillNotice?.type === "sentence_next" && (
                        <div className="flex items-center gap-2">
                          <SkipForward className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-white/80"}`} />
                          <span className="text-[12px] font-medium text-white/95">
                            {unifiedPillNotice.text || "الجملة التالية"}
                          </span>
                        </div>
                      )}

                      {unifiedPillNotice?.type === "sentence_prev" && (
                        <div className="flex items-center gap-2">
                          <SkipBack className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-white/80"}`} />
                          <span className="text-[12px] font-medium text-white/95">
                            {unifiedPillNotice.text || "الجملة السابقة"}
                          </span>
                        </div>
                      )}

                      {/* 3. Volume Adjustment Mode (monotonic scale: 0-100% maps to 0-60%, 100-300% maps to 60-100%) */}
                      {unifiedPillNotice?.type === "volume" && (() => {
                        const volPct = Math.max(0, Math.min(300, unifiedPillNotice.volumePercent ?? Math.round(volume * 100)));
                        const mutedNow = volPct === 0 || isMuted;
                        const fillPct = volPct <= 100 ? (volPct / 100) * 60 : 60 + ((volPct - 100) / 200) * 40;
                        return (
                          <div className="flex items-center gap-2.5" dir="ltr">
                            {mutedNow ? (
                              <VolumeX className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                            ) : volPct > 100 ? (
                              <Volume2
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  isSkyTheme && isFullscreen
                                    ? "text-white"
                                    : isSkyTheme
                                    ? "text-[#5EC6F2]"
                                    : "text-amber-300"
                                }`}
                              />
                            ) : volPct < 50 ? (
                              <Volume1 className="w-3.5 h-3.5 text-white/85 shrink-0" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5 text-white/85 shrink-0" />
                            )}

                            {!mutedNow && (
                              <div className="relative w-20 h-1 bg-white/15 rounded-full overflow-hidden shrink-0">
                                <div
                                  className={`h-full rounded-full transition-all duration-150 ${
                                    volPct > 100
                                      ? isSkyTheme && isFullscreen
                                        ? "bg-white"
                                        : isSkyTheme
                                        ? "bg-[#5EC6F2]"
                                        : "bg-amber-300"
                                      : "bg-white/90"
                                  }`}
                                  style={{ width: `${Math.min(100, fillPct)}%` }}
                                />
                                <span
                                  className="absolute top-0 bottom-0 w-px bg-black/50"
                                  style={{ left: "60%" }}
                                />
                              </div>
                            )}

                            <span
                              className={`text-[11px] font-semibold font-mono tabular-nums min-w-[34px] text-center ${
                                mutedNow
                                  ? "text-white/75"
                                  : volPct > 100
                                  ? isSkyTheme && isFullscreen
                                    ? "text-white"
                                    : isSkyTheme
                                    ? "text-[#5EC6F2]"
                                    : "text-amber-300"
                                  : "text-white/95"
                              }`}
                            >
                              {mutedNow ? "كتم" : `${volPct}%`}
                            </span>
                          </div>
                        );
                      })()}

                      {/* 4. Seek Modes */}
                      {unifiedPillNotice?.type === "seek_forward" && (
                        <div className="flex items-center gap-1.5" dir="ltr">
                          <RotateCw
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSkyTheme && isFullscreen
                                ? "text-white/90"
                                : isSkyTheme
                                ? "text-[#5EC6F2]"
                                : "text-white/80"
                            }`}
                          />
                          <span className="text-[12px] font-semibold font-mono tabular-nums text-white/95">
                            {unifiedPillNotice.text || `+${unifiedPillNotice.seekAmount || 5}s`}
                          </span>
                        </div>
                      )}

                      {unifiedPillNotice?.type === "seek_backward" && (
                        <div className="flex items-center gap-1.5" dir="ltr">
                          <RotateCcw
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isSkyTheme && isFullscreen
                                ? "text-white/90"
                                : isSkyTheme
                                ? "text-[#5EC6F2]"
                                : "text-white/80"
                            }`}
                          />
                          <span className="text-[12px] font-semibold font-mono tabular-nums text-white/95">
                            {unifiedPillNotice.text || `-${unifiedPillNotice.seekAmount || 5}s`}
                          </span>
                        </div>
                      )}

                      {/* 5. Play / Pause Modes */}
                      {unifiedPillNotice?.type === "play" && (
                        <div className="flex items-center gap-1.5">
                          <Play className="w-3.5 h-3.5 text-white/95 fill-current shrink-0" />
                          <span className="text-[12px] font-medium text-white/95">تشغيل</span>
                        </div>
                      )}

                      {unifiedPillNotice?.type === "pause" && (
                        <div className="flex items-center gap-1.5">
                          <Pause className="w-3.5 h-3.5 text-white/95 fill-current shrink-0" />
                          <span className="text-[12px] font-medium text-white/95">إيقاف مؤقت</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Minimalist Centered Floating Volume Capsule (0% - 300%) */}
                  {showSamsungVolumeBar && (() => {
                    const effectiveVol = isMuted ? 0 : Math.min(3.0, Math.max(0, volume));
                    const fillPercent = (effectiveVol / 3.0) * 100;
                    const isBoosted = !isMuted && effectiveVol > 1.01;
                    const accentColor = isSkyTheme
                      ? isFullscreen
                        ? "rgba(255,255,255,0.95)"
                        : isBoosted ? "#5EC6F2" : "rgba(255,255,255,0.92)"
                      : isBoosted ? "#fbbf24" : "rgba(255,255,255,0.92)";
                    return (
                      <div
                        dir="ltr"
                        className="absolute top-4 sm:top-5 left-1/2 -translate-x-1/2 z-40 w-[min(calc(100%-24px),288px)] pointer-events-auto transition-all duration-200 ease-out"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          if (samsungVolumeTimerRef.current) window.clearTimeout(samsungVolumeTimerRef.current);
                        }}
                        onTouchStart={(e) => {
                          e.stopPropagation();
                          if (samsungVolumeTimerRef.current) window.clearTimeout(samsungVolumeTimerRef.current);
                        }}
                        onMouseEnter={() => {
                          if (samsungVolumeTimerRef.current) window.clearTimeout(samsungVolumeTimerRef.current);
                        }}
                        onMouseLeave={() => {
                          triggerSamsungVolumeBar();
                        }}
                      >
                        <div
                          className={`backdrop-blur-xl rounded-full px-2.5 py-1.5 flex items-center gap-2 text-white shadow-[0_10px_32px_rgba(0,0,0,0.5)] ${
                            isSkyTheme
                              ? "bg-black/75 border border-white/[0.09]"
                              : "bg-black/80 border border-white/[0.12]"
                          }`}
                        >
                          {/* Mute / Volume Icon */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleMute();
                              triggerSamsungVolumeBar();
                            }}
                            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer hover:bg-white/10 active:scale-95 ${
                              isMuted || effectiveVol === 0
                                ? "text-rose-400"
                                : isBoosted
                                ? isSkyTheme ? "text-[#5EC6F2]" : "text-amber-300"
                                : "text-white/90"
                            }`}
                            title={isMuted ? "إلغاء الكتم" : "كتم الصوت"}
                          >
                            {isMuted || effectiveVol === 0 ? (
                              <VolumeX className="w-3.5 h-3.5" />
                            ) : effectiveVol < 0.5 ? (
                              <Volume1 className="w-3.5 h-3.5" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {/* Slim Minimal Slider (0% - 300%) with hairline 100% tick */}
                          <div className="relative flex-1 flex items-center h-6 min-w-[100px]">
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute top-1/2 -translate-y-1/2 w-px h-2 bg-white/30 z-0"
                              style={{ left: "33.333%" }}
                            />
                            <input
                              type="range"
                              min="0"
                              max="3.0"
                              step="0.05"
                              value={effectiveVol}
                              dir="ltr"
                              onChange={(e) => {
                                e.stopPropagation();
                                handleVolumeChange(parseFloat(e.target.value));
                                triggerSamsungVolumeBar();
                              }}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                if (samsungVolumeTimerRef.current) window.clearTimeout(samsungVolumeTimerRef.current);
                              }}
                              onPointerUp={(e) => {
                                e.stopPropagation();
                                triggerSamsungVolumeBar();
                              }}
                              onTouchStart={(e) => {
                                e.stopPropagation();
                                if (samsungVolumeTimerRef.current) window.clearTimeout(samsungVolumeTimerRef.current);
                              }}
                              onTouchEnd={(e) => {
                                e.stopPropagation();
                                triggerSamsungVolumeBar();
                              }}
                              className="relative z-10 w-full h-1 rounded-full appearance-none cursor-pointer focus:outline-hidden [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white"
                              style={{
                                background: `linear-gradient(to right, ${accentColor} 0%, ${accentColor} ${fillPercent}%, rgba(255,255,255,0.18) ${fillPercent}%, rgba(255,255,255,0.18) 100%)`
                              }}
                            />
                          </div>

                          {/* Percentage (click resets to 100%) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleVolumeChange(1.0);
                              triggerSamsungVolumeBar();
                            }}
                            title="إعادة الصوت إلى 100%"
                            className={`text-[11px] font-mono font-semibold tabular-nums shrink-0 min-w-[38px] text-center py-0.5 rounded-full transition-colors cursor-pointer hover:bg-white/10 ${
                              isMuted || effectiveVol === 0
                                ? "text-rose-400"
                                : isBoosted
                                ? isSkyTheme && isFullscreen
                                  ? "text-white"
                                  : isSkyTheme
                                  ? "text-[#5EC6F2]"
                                  : "text-amber-300"
                                : "text-white/85"
                            }`}
                          >
                            {isMuted ? "0%" : `${Math.round(effectiveVol * 100)}%`}
                          </button>

                          {/* Subtle divider + Voice Clarifier icon toggle */}
                          <div className="w-px h-3.5 bg-white/15 shrink-0" />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleVoiceClarifier();
                              triggerSamsungVolumeBar();
                            }}
                            title={voiceClarifier ? "توضيح الكلام (مفعّل)" : "توضيح مخارج الحروف"}
                            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer active:scale-95 ${
                              voiceClarifier
                                ? isSkyTheme && isFullscreen
                                  ? "bg-white/22 text-white"
                                  : isSkyTheme
                                  ? "bg-[#5EC6F2]/20 text-[#5EC6F2]"
                                  : "bg-white/20 text-white"
                                : "text-white/50 hover:text-white/85 hover:bg-white/10"
                            }`}
                          >
                            <Mic className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })()}

                  {/* MEDIA ELEMENT: VIDEO OR AUDIO */}
                  {currentFile.type === "video" ? (
                    <video
                      ref={videoRef}
                      src={resolveMediaStreamUrl(currentFile)}
                      className={
                        isFullscreen || isImmersiveMode
                          ? "absolute inset-0 w-full h-full object-contain pointer-events-none"
                          : "w-full max-h-[500px] object-contain pointer-events-none"
                      }
                      preload="metadata"
                      playsInline
                    />
                  ) : (
                    /* Audio Aesthetic Stage */
                    <div
                      className={`${
                        isImmersiveMode ? "absolute inset-0" : "relative w-full aspect-video max-h-[440px]"
                      } flex flex-col items-center justify-center overflow-hidden ${
                        currentAudioBgUrl
                          ? isSkyTheme ? "bg-[#14171B]" : "bg-black"
                          : isSkyTheme
                          ? "bg-[#15181E]"
                          : "bg-linear-to-b from-slate-900 via-slate-900/90 to-slate-950"
                      } pointer-events-none`}
                    >
                      <audio
                        ref={audioRef}
                        src={resolveMediaStreamUrl(currentFile)}
                        preload="metadata"
                        playsInline
                      />

                      {currentAudioBgUrl && (
                        <img
                          src={currentAudioBgUrl}
                          alt=""
                          className="absolute inset-0 w-full h-full object-contain object-center opacity-100 pointer-events-none select-none"
                        />
                      )}

                      {/* Compact Rotating Music Disc */}
                      <div
                        className={`${
                          currentAudioBgUrl
                            ? "absolute bottom-3 right-3 z-10 w-8 h-8 border"
                            : `relative z-10 ${
                                isImmersiveMode ? "w-16 h-16" : "w-14 h-14"
                              } border-2 ${isSkyTheme ? "" : "shadow-lg shadow-purple-500/20"}`
                        } rounded-full ${
                          isSkyTheme
                            ? "border-[#5EC6F2]/30 bg-[#1B2028]"
                            : "border-slate-700/80 bg-linear-to-tr from-purple-600/85 via-indigo-600/85 to-blue-600/85"
                        } flex items-center justify-center transition-transform ${
                          isPlaying ? "animate-spin" : ""
                        }`}
                        style={{ animationDuration: "8s" }}
                      >
                        <div
                          className={`${
                            currentAudioBgUrl ? "w-4 h-4" : "w-7 h-7"
                          } rounded-full flex items-center justify-center ${
                            isSkyTheme
                              ? "bg-[#12151A] border border-white/10 text-[#5EC6F2]"
                              : "bg-slate-900/90 border border-slate-700/80 text-purple-300"
                          }`}
                        >
                          <Music className={currentAudioBgUrl ? "w-2.5 h-2.5" : "w-3.5 h-3.5"} />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* FLOATING SUBTITLES OVERLAY (Identical floating behavior & styling for BOTH Video & Audio) */}
                  {showSubtitlesOverlay && ((activeTrack && showPrimarySubtitle && currentCue) || (secondaryTrack && showDualSubtitles && currentSecondaryCue) || showSwipeSubtitlePreview || (showTranscriptPanel && sidePanelView === "style") || showSubtitleStyleModal) && (
                    <>
                      {activePrimarySubStyle.position === activeSecondarySubStyle.position ? (
                        <div
                          className="absolute inset-x-0 flex flex-col items-center justify-center gap-1.5 px-4 pointer-events-none z-20 transition-all duration-300 ease-out"
                          style={getSubtitlePositionStyle(activePrimarySubStyle.position, activePrimarySubStyle.offsetY)}
                        >
                          {/* Primary Subtitle (e.g., German / Original) */}
                          {activeTrack && showPrimarySubtitle && (currentCue || (((showSwipeSubtitlePreview || (showTranscriptPanel && sidePanelView === "style") || showSubtitleStyleModal)) && !currentCue)) && (() => {
                            const text = currentCue ? currentCue.text : getSamplePrimarySubtitleText();
                            const dir = activePrimarySubStyle.direction === "rtl" ? "rtl" : activePrimarySubStyle.direction === "ltr" ? "ltr" : detectTextDirection(text);
                            const speaker = resolveCueCharacter(currentCue);
                            return (
                              <div className="w-full flex flex-col items-center gap-1.5">
                                {speaker && (
                                  <StageSpeakerBadge
                                    speaker={speaker}
                                    styleId={characterDisplayStyle}
                                    isSkyTheme={isSkyTheme}
                                  />
                                )}
                                <div
                                  dir={dir}
                                  style={getSubtitleTrackComputedStyle(activePrimarySubStyle, isImmersiveMode && !isFullscreen, text)}
                                >
                                  <span>{text}</span>
                                </div>
                              </div>
                            );
                          })()}

                          {/* Secondary Subtitle (e.g., Arabic / Translated with Gemini) */}
                          {secondaryTrack && showDualSubtitles && (currentSecondaryCue || (((showSwipeSubtitlePreview || (showTranscriptPanel && sidePanelView === "style") || showSubtitleStyleModal)) && !currentSecondaryCue)) && (() => {
                            const text = currentSecondaryCue ? currentSecondaryCue.text : getSampleSecondarySubtitleText();
                            const dir = activeSecondarySubStyle.direction === "rtl" ? "rtl" : activeSecondarySubStyle.direction === "ltr" ? "ltr" : detectTextDirection(text);
                            return (
                              <div
                                dir={dir}
                                style={getSubtitleTrackComputedStyle(activeSecondarySubStyle, isImmersiveMode && !isFullscreen, text)}
                              >
                                <span>{text}</span>
                              </div>
                            );
                          })()}
                        </div>
                      ) : (
                        <>
                          {/* Primary Subtitle in its dedicated position */}
                          {activeTrack && showPrimarySubtitle && (currentCue || (((showSwipeSubtitlePreview || (showTranscriptPanel && sidePanelView === "style") || showSubtitleStyleModal)) && !currentCue)) && (() => {
                            const text = currentCue ? currentCue.text : getSamplePrimarySubtitleText();
                            const dir = activePrimarySubStyle.direction === "rtl" ? "rtl" : activePrimarySubStyle.direction === "ltr" ? "ltr" : detectTextDirection(text);
                            const speaker = resolveCueCharacter(currentCue);
                            return (
                              <div
                                className="absolute inset-x-0 flex flex-col items-center justify-center gap-1.5 px-4 pointer-events-none z-20 transition-all duration-300 ease-out"
                                style={getSubtitlePositionStyle(activePrimarySubStyle.position, activePrimarySubStyle.offsetY)}
                              >
                                {speaker && (
                                  <StageSpeakerBadge
                                    speaker={speaker}
                                    styleId={characterDisplayStyle}
                                    isSkyTheme={isSkyTheme}
                                  />
                                )}
                                <div
                                  dir={dir}
                                  style={getSubtitleTrackComputedStyle(activePrimarySubStyle, isImmersiveMode && !isFullscreen, text)}
                                >
                                  <span>{text}</span>
                                </div>
                              </div>
                            );
                          })()}

                          {/* Secondary Subtitle in its dedicated position */}
                          {secondaryTrack && showDualSubtitles && (currentSecondaryCue || (((showSwipeSubtitlePreview || (showTranscriptPanel && sidePanelView === "style") || showSubtitleStyleModal)) && !currentSecondaryCue)) && (() => {
                            const text = currentSecondaryCue ? currentSecondaryCue.text : getSampleSecondarySubtitleText();
                            const dir = activeSecondarySubStyle.direction === "rtl" ? "rtl" : activeSecondarySubStyle.direction === "ltr" ? "ltr" : detectTextDirection(text);
                            return (
                              <div
                                className="absolute inset-x-0 flex flex-col items-center justify-center px-4 pointer-events-none z-20 transition-all duration-300 ease-out"
                                style={getSubtitlePositionStyle(activeSecondarySubStyle.position, activeSecondarySubStyle.offsetY)}
                              >
                                <div
                                  dir={dir}
                                  style={getSubtitleTrackComputedStyle(activeSecondarySubStyle, isImmersiveMode && !isFullscreen, text)}
                                >
                                  <span>{text}</span>
                                </div>
                              </div>
                            );
                          })()}
                        </>
                      )}
                    </>
                  )}
                </div>

                {/* Player Timeline & Controls Bar (Unified in LTR layout for consistent button/scrubber directions) */}
                <div
                  ref={controlsBarRef}
                  dir="ltr"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (isFullscreen && showFullscreenControls) resetFullscreenControlsTimer();
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    if (isFullscreen && showFullscreenControls) resetFullscreenControlsTimer();
                  }}
                  onMouseMove={() => {
                    if (isFullscreen && showFullscreenControls) resetFullscreenControlsTimer();
                  }}
                  onTouchStart={(e) => {
                    e.stopPropagation();
                    if (isFullscreen && showFullscreenControls) resetFullscreenControlsTimer();
                  }}
                  className={
                    isFullscreen
                      ? isSkyTheme
                        ? `absolute bottom-0 inset-x-0 z-40 bg-gradient-to-t from-black/68 via-black/22 to-transparent px-3 sm:px-5 pt-5 pb-3 sm:pb-4 transition-all duration-300 ease-out ${
                            showFullscreenControls
                              ? "opacity-100 translate-y-0 pointer-events-auto"
                              : "opacity-0 translate-y-5 pointer-events-none"
                          }`
                        : `absolute bottom-3 inset-x-3 sm:bottom-6 sm:inset-x-8 md:inset-x-16 lg:inset-x-24 z-40 bg-slate-900/95 border border-slate-700/80 rounded-xl shadow-2xl backdrop-blur-md p-2.5 sm:p-3 space-y-2 transition-all duration-300 ease-out ${
                            showFullscreenControls
                              ? "opacity-100 translate-y-0 pointer-events-auto"
                              : "opacity-0 translate-y-8 pointer-events-none"
                          }`
                      : isSkyTheme
                      ? "bg-transparent px-1 pt-1 pb-0.5 space-y-1.5 shrink-0"
                      : `bg-slate-850 bg-slate-900/95 border border-slate-700/80 rounded-lg shadow-lg shrink-0 ${
                          isImmersiveMode ? "p-2.5 space-y-2" : "p-2.5 sm:p-3 space-y-2"
                        }`
                  }
                >
                  <div className={isFullscreen && isSkyTheme ? "w-full space-y-2" : "contents"}>
                  {/* High-Precision Timeline with Live Hover Frame Bubble */}
                  <div className={`${isFullscreen && isSkyTheme ? "px-1" : ""} space-y-1 select-none relative`}>
                    <div
                      ref={progressBarRef}
                      onPointerDown={handlePointerDownTimeline}
                      onPointerMove={handleTimelinePointerMove}
                      onPointerLeave={handleTimelinePointerLeave}
                      className="w-full h-5 cursor-pointer relative group flex items-center touch-none select-none"
                    >
                      {/* Fixed-height stable track (Zero layout shift on hover) */}
                      <div
                        className={`w-full rounded-full relative overflow-hidden transition-[height] duration-150 ${
                          isSkyTheme
                            ? isFullscreen
                              ? "h-[3px] group-hover:h-[5px] bg-white/30"
                              : isSkyMinimal
                              ? "h-[3px] bg-[#262A33]"
                              : "h-1 bg-[#2A2F38]"
                            : "h-2 bg-slate-700/70"
                        }`}
                      >
                        {/* 1. Buffered Stream Track */}
                        <div
                          className={`h-full rounded-full absolute left-0 top-0 pointer-events-none transition-all duration-300 ${
                            isSkyTheme
                              ? isFullscreen
                                ? "bg-white/25"
                                : "bg-white/15"
                              : "bg-slate-500/40"
                          }`}
                          style={{ width: `${bufferedPercent}%` }}
                        />

                        {/* 2. Hover Ghost Preview Track */}
                        {hoverPosition !== null && (
                          <div
                            className={`h-full rounded-full absolute left-0 top-0 pointer-events-none ${
                              isFullscreen && isSkyTheme ? "bg-white/35" : "bg-white/20"
                            }`}
                            style={{ width: `${hoverPosition}%` }}
                          />
                        )}

                        {/* 3. Subtitle Cue Tick Markers on Timeline (Hidden in Sky Fullscreen for clean smooth scrubber) */}
                        {duration > 0 && !isSkyMinimal && !(isSkyTheme && isFullscreen) &&
                          activeCues.map((cue) => {
                            const cuePercent = (cue.startTime / duration) * 100;
                            return (
                              <div
                                key={cue.id}
                                style={{ left: `${cuePercent}%` }}
                                className={`h-full absolute top-0 pointer-events-none z-10 ${
                                  isSkyStudio ? "w-[1.5px] bg-white/45" : "w-[2px] bg-amber-400/80"
                                }`}
                                title={cue.text}
                              />
                            );
                          })}

                        {/* 4. Active Played Progress Track (Pure crisp white in Sky Fullscreen so zero blue affects video colors) */}
                        <div
                          className={`h-full rounded-full absolute left-0 top-0 pointer-events-none ${
                            isSkyTheme
                              ? isFullscreen
                                ? "bg-white"
                                : "bg-[#5EC6F2]"
                              : "bg-linear-to-r from-blue-500 via-indigo-500 to-purple-500 shadow-xs"
                          }`}
                          style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
                        />
                      </div>

                      {/* 5. Scrubber Handle / Thumb */}
                      <div
                        className={`rounded-full absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none transition-transform duration-100 ${
                          isSkyTheme
                            ? isFullscreen
                              ? `w-3 h-3 bg-white shadow-[0_1px_8px_rgba(0,0,0,0.65)] ${
                                  isScrubbing ? "scale-125 ring-4 ring-white/25" : "scale-100 group-hover:scale-110"
                                }`
                              : `w-3 h-3 bg-[#5EC6F2] ${isScrubbing ? "scale-125 ring-4 ring-[#5EC6F2]/25" : "scale-100"}`
                            : `w-3.5 h-3.5 bg-white border-2 border-indigo-600 shadow-md shadow-black/60 ${
                                isScrubbing ? "scale-125 ring-4 ring-indigo-500/30" : "scale-0 group-hover:scale-100"
                              }`
                        }`}
                        style={{ left: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
                      />

                      {/* 6. Live YouTube-Grade Hover Frame Bubble Preview */}
                      {hoverPosition !== null && hoverTime !== null && (
                        <div
                          style={{ left: `${Math.max(12, Math.min(88, hoverPosition))}%` }}
                          className="absolute bottom-full mb-3 -translate-x-1/2 flex flex-col items-center pointer-events-none z-40"
                        >
                          <div
                            className={`w-48 rounded-xl p-1.5 shadow-2xl flex flex-col items-center gap-1.5 backdrop-blur-xl border ${
                              isSkyTheme && isFullscreen
                                ? "bg-[#121212]/85 border-white/[0.12]"
                                : isSkyTheme
                                ? "bg-[#14171D]/95 border-white/[0.09]"
                                : "bg-slate-950/95 border-white/10"
                            }`}
                          >
                            {currentFile.type === "video" && (
                              <div className="w-full h-28 bg-black rounded-lg overflow-hidden relative border border-white/10 shrink-0">
                                <video
                                  ref={previewVideoRef}
                                  src={resolveMediaStreamUrl(currentFile)}
                                  className="w-full h-full object-cover"
                                  muted
                                  preload="metadata"
                                  playsInline
                                />
                                <div className="absolute bottom-1 right-1 bg-black/80 backdrop-blur-xs px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-white border border-white/10">
                                  {formatSecondsToTime(hoverTime)}
                                </div>
                              </div>
                            )}

                            {currentFile.type === "audio" && (
                              <div className="w-full py-1 bg-[#181B22] border border-white/10 rounded-lg text-center shrink-0">
                                <span className="font-mono text-xs font-bold text-[#5EC6F2] tabular-nums">
                                  {formatSecondsToTime(hoverTime)}
                                </span>
                              </div>
                            )}

                            {activeCues.length > 0 && (
                              <div
                                className={`w-full h-8 px-2 rounded-lg border flex items-center justify-center text-center overflow-hidden shrink-0 ${
                                  isSkyTheme && isFullscreen
                                    ? "bg-white/[0.06] border-white/[0.08]"
                                    : isSkyTheme
                                    ? "bg-[#1B1F27] border-white/[0.06]"
                                    : "bg-slate-900/90 border-white/10"
                                }`}
                              >
                                <p className="text-[11px] text-white/90 font-sans font-medium line-clamp-1 leading-tight select-none">
                                  {hoverCueText || <span className="text-white/45 text-[10px]">بدون نص</span>}
                                </p>
                              </div>
                            )}
                          </div>
                          <div
                            className={`w-2.5 h-2.5 rotate-45 border-r border-b -mt-1.5 ${
                              isSkyTheme && isFullscreen
                                ? "bg-[#121212]/85 border-white/[0.12]"
                                : isSkyTheme
                                ? "bg-[#14171D] border-white/[0.09]"
                                : "bg-slate-950 border-white/10"
                            }`}
                          />
                        </div>
                      )}
                    </div>

                    {/* Timeline Info Bar (Hidden on Sky Fullscreen because timestamp sits inside its own floating frosted pill) */}
                    {isSkyTheme ? (
                      isFullscreen ? null : (
                        <div className="flex items-center justify-between text-[11.5px] text-[#9AA3AF] font-mono tabular-nums pt-0.5">
                          <span className="text-[#E5E7EB] font-medium">{formatSecondsToTime(currentTime)}</span>
                          <div className="flex items-center gap-2 text-[10.5px]">
                            {playbackRate !== 1 && <span className="text-[#5EC6F2] font-semibold">{playbackRate}x</span>}
                            {isLooping && <span className="text-[#5EC6F2] font-semibold">تكرار</span>}
                          </div>
                          <span>{formatSecondsToTime(duration)}</span>
                        </div>
                      )
                    ) : (
                      <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono pt-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-white font-bold">{formatSecondsToTime(currentTime)}</span>
                          <span className="text-slate-500">/</span>
                          <span>{formatSecondsToTime(duration)}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-sans">
                          {playbackRate !== 1 && <span className="text-blue-400 font-bold mr-2">{playbackRate}x</span>}
                          {isLooping && <span className="text-emerald-400 font-bold">تكرار نشط</span>}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Playback Controls Bar */}
                  {isSkyTheme ? (
                    isFullscreen ? (
                      /* TRUE GEOMETRIC CENTERED FROSTED-GLASS CAPSULES (Monochrome white; Play/Pause locked at exact 50% center on sm+) */
                      <div className="flex flex-wrap sm:grid sm:grid-cols-[1fr_auto_1fr] items-center justify-center gap-2 sm:gap-2.5 select-none">
                        {/* Left Flank: Volume & Timestamp Capsule */}
                        <div className="order-2 sm:order-1 sm:justify-self-end h-11 px-1.5 rounded-full bg-[#121212]/58 backdrop-blur-xl border border-white/[0.12] shadow-[0_4px_24px_rgba(0,0,0,0.34)] flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              triggerSamsungVolumeBar();
                              toggleMute();
                            }}
                            className="w-8.5 h-8.5 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.14] active:scale-95 transition-colors cursor-pointer"
                            title="الصوت / كتم"
                          >
                            {isMuted || volume === 0 ? (
                              <VolumeX className="w-[17px] h-[17px] text-white/60" />
                            ) : (
                              <Volume2 className="w-[17px] h-[17px]" />
                            )}
                          </button>

                          <div className="w-px h-3.5 bg-white/[0.16]" />

                          <div className="flex items-center gap-1 px-1.5 text-[11.5px] font-mono tabular-nums whitespace-nowrap">
                            <span className="text-white/95 font-medium">{formatSecondsToTime(currentTime)}</span>
                            <span className="text-white/40">/</span>
                            <span className="text-white/65">{formatSecondsToTime(duration)}</span>
                            {(playbackRate !== 1 || isLooping) && (
                              <span className="flex items-center gap-1 pl-1.5 ml-0.5 border-l border-white/[0.16] text-[10.5px] text-white/80">
                                {playbackRate !== 1 && <span>{playbackRate}×</span>}
                                {isLooping && <Repeat className="w-3 h-3" />}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Exact Geometric Center: Core Playback Capsule (Prev | -5s | Play/Pause Circle | +5s | Next) */}
                        <div className="order-1 sm:order-2 sm:justify-self-center w-full sm:w-auto flex justify-center">
                          <div className="h-11 px-1 rounded-full bg-[#121212]/58 backdrop-blur-xl border border-white/[0.12] shadow-[0_4px_24px_rgba(0,0,0,0.34)] flex items-center gap-0.5 shrink-0">
                            {activeCues.length > 0 && (
                              <button
                                type="button"
                                onClick={() => jumpToPreviousSentence(true)}
                                className="w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.14] active:scale-95 transition-all cursor-pointer"
                                title="الجملة السابقة (↑ / [)"
                              >
                                <SkipBack className="w-4 h-4 fill-current" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => skipSeconds(-5)}
                              className="relative w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.14] active:scale-95 transition-all cursor-pointer"
                              title="تراجع 5 ثواني"
                            >
                              <RotateCcw className="w-[18px] h-[18px] stroke-[1.75]" />
                              <span className="absolute text-[8.5px] font-mono font-bold mt-[1px]">5</span>
                            </button>

                            <button
                              type="button"
                              onClick={togglePlay}
                              className="w-9 h-9 rounded-full bg-white/[0.18] hover:bg-white/[0.28] active:scale-95 text-white flex items-center justify-center transition-all cursor-pointer shrink-0 mx-0.5"
                              title={isPlaying ? "إيقاف مؤقت (Space)" : "تشغيل (Space)"}
                            >
                              {isPlaying ? (
                                <Pause className="w-[18px] h-[18px] fill-current" />
                              ) : (
                                <Play className="w-[18px] h-[18px] fill-current translate-x-[1px]" />
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => skipSeconds(5)}
                              className="relative w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.14] active:scale-95 transition-all cursor-pointer"
                              title="تقديم 5 ثواني"
                            >
                              <RotateCw className="w-[18px] h-[18px] stroke-[1.75]" />
                              <span className="absolute text-[8.5px] font-mono font-bold mt-[1px]">5</span>
                            </button>

                            {activeCues.length > 0 && (
                              <button
                                type="button"
                                onClick={() => jumpToNextSentence(true)}
                                className="w-9 h-9 rounded-full flex items-center justify-center text-white/90 hover:text-white hover:bg-white/[0.14] active:scale-95 transition-all cursor-pointer"
                                title="الجملة التالية (↓ / ])"
                              >
                                <SkipForward className="w-4 h-4 fill-current" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Right Flank: Learning & Subtitles Capsule (Replay | Shadowing | CC1 | CC2) */}
                        <div className="order-3 sm:justify-self-start h-11 px-1 rounded-full bg-[#121212]/58 backdrop-blur-xl border border-white/[0.12] shadow-[0_4px_24px_rgba(0,0,0,0.34)] flex items-center gap-0.5 shrink-0">
                          {activeCues.length > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={replayCurrentSentenceOnly}
                                className="w-9 h-9 rounded-full flex items-center justify-center text-white/85 hover:text-white hover:bg-white/[0.14] active:scale-95 transition-all cursor-pointer"
                                title="إعادة نطق الجملة (R)"
                              >
                                <RefreshCw className="w-[16px] h-[16px]" />
                              </button>

                              <div className="w-px h-4 bg-white/[0.16] mx-0.5" />
                            </>
                          )}

                          {/* Subtitle 1 Toggle (Vertically centered icon matching siblings + crisp absolute underline) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePrimarySubtitle();
                            }}
                            className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer relative hover:bg-white/[0.14] active:scale-95 ${
                              isSub1Active ? "text-white" : "text-white/45 hover:text-white/85"
                            }`}
                            title={isSub1Active ? "إخفاء الترجمة الأولى" : "إظهار الترجمة الأولى"}
                            aria-label="التحكم بعرض الترجمة الأولى"
                          >
                            <div className="relative flex items-center justify-center">
                              <Subtitles className="w-[17px] h-[17px]" />
                              <span
                                className={`absolute -bottom-[2px] -right-[4px] w-[11px] h-[11px] rounded-full text-[7.5px] font-mono font-bold leading-none flex items-center justify-center ${
                                  isSub1Active ? "bg-white text-[#111111]" : "bg-[#232323] text-white/70 ring-1 ring-white/25"
                                }`}
                              >
                                1
                              </span>
                            </div>
                            <span
                              className={`absolute bottom-[3px] left-1/2 -translate-x-1/2 h-[2px] w-3.5 rounded-full transition-opacity ${
                                isSub1Active ? "bg-white opacity-100" : "bg-transparent opacity-0"
                              }`}
                            />
                          </button>

                          {/* Subtitle 2 Toggle (Vertically centered icon matching siblings + crisp absolute underline) */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSecondarySubtitle();
                            }}
                            className={`w-9 h-9 rounded-full flex items-center justify-center transition-all cursor-pointer relative hover:bg-white/[0.14] active:scale-95 ${
                              isSub2Active ? "text-white" : "text-white/45 hover:text-white/85"
                            }`}
                            title={isSub2Active ? "إخفاء الترجمة الثانية" : "إظهار الترجمة الثانية"}
                            aria-label="التحكم بعرض الترجمة الثانية"
                          >
                            <div className="relative flex items-center justify-center">
                              <Subtitles className="w-[17px] h-[17px]" />
                              <span
                                className={`absolute -bottom-[2px] -right-[4px] w-[11px] h-[11px] rounded-full text-[7.5px] font-mono font-bold leading-none flex items-center justify-center ${
                                  isSub2Active ? "bg-white text-[#111111]" : "bg-[#232323] text-white/70 ring-1 ring-white/25"
                                }`}
                              >
                                2
                              </span>
                            </div>
                            <span
                              className={`absolute bottom-[3px] left-1/2 -translate-x-1/2 h-[2px] w-3.5 rounded-full transition-opacity ${
                                isSub2Active ? "bg-white opacity-100" : "bg-transparent opacity-0"
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                    ) : isSkyMinimal ? (
                      /* SKY MINIMAL TRANSPORT ROW (Matches Screenshot 2: Clean centered -5s | Play | +5s) */
                      <div className="flex items-center justify-center gap-8 sm:gap-10 py-1.5 select-none">
                        <button
                          type="button"
                          onClick={() => skipSeconds(-5)}
                          className="relative w-10 h-10 rounded-full flex items-center justify-center text-[#E5E7EB] hover:text-white hover:bg-white/[0.06] active:scale-95 transition-all cursor-pointer"
                          title="تراجع 5 ثواني"
                        >
                          <RotateCcw className="w-5 h-5 stroke-[1.8]" />
                          <span className="absolute text-[9px] font-mono font-bold mt-[1px]">5</span>
                        </button>

                        <button
                          type="button"
                          onClick={togglePlay}
                          className="w-12 h-12 rounded-full bg-[#5EC6F2] hover:bg-[#77D2F7] active:scale-95 text-[#0E171D] flex items-center justify-center transition-all cursor-pointer"
                          title={isPlaying ? "إيقاف مؤقت (Space)" : "تشغيل (Space)"}
                        >
                          {isPlaying ? (
                            <Pause className="w-5 h-5 fill-current" />
                          ) : (
                            <Play className="w-5 h-5 fill-current translate-x-[1px]" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => skipSeconds(5)}
                          className="relative w-10 h-10 rounded-full flex items-center justify-center text-[#E5E7EB] hover:text-white hover:bg-white/[0.06] active:scale-95 transition-all cursor-pointer"
                          title="تقديم 5 ثواني"
                        >
                          <RotateCw className="w-5 h-5 stroke-[1.8]" />
                          <span className="absolute text-[9px] font-mono font-bold mt-[1px]">5</span>
                        </button>
                      </div>
                    ) : (
                      /* SKY STUDIO TRANSPORT ROW (Matches Screenshot 1: Volume | Prev | -5s | Sky Play | +5s | Next | 1x | Loop) */
                      <div className="flex items-center justify-between gap-1 sm:gap-2 px-1 sm:px-3 py-1 select-none relative">
                        <button
                          type="button"
                          onClick={() => {
                            triggerSamsungVolumeBar();
                            toggleMute();
                          }}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[#E5E7EB] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                          title="الصوت / كتم"
                        >
                          {isMuted || volume === 0 ? (
                            <VolumeX className="w-4.5 h-4.5 text-rose-400" />
                          ) : (
                            <Volume2 className="w-4.5 h-4.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => jumpToPreviousSentence(true)}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[#E5E7EB] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                          title="الجملة السابقة (↑ / [)"
                        >
                          <SkipBack className="w-4.5 h-4.5 fill-current" />
                        </button>

                        <button
                          type="button"
                          onClick={() => skipSeconds(-5)}
                          className="relative w-9 h-9 rounded-full flex items-center justify-center text-[#E5E7EB] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                          title="تراجع 5 ثواني"
                        >
                          <RotateCcw className="w-5 h-5 stroke-[1.8]" />
                          <span className="absolute text-[9px] font-mono font-bold mt-[1px]">5</span>
                        </button>

                        <button
                          type="button"
                          onClick={togglePlay}
                          className="w-11 h-11 rounded-full bg-[#5EC6F2] hover:bg-[#77D2F7] active:scale-95 text-[#0E171D] flex items-center justify-center transition-all cursor-pointer shrink-0"
                          title={isPlaying ? "إيقاف مؤقت (Space)" : "تشغيل (Space)"}
                        >
                          {isPlaying ? (
                            <Pause className="w-5 h-5 fill-current" />
                          ) : (
                            <Play className="w-5 h-5 fill-current translate-x-[1px]" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => skipSeconds(5)}
                          className="relative w-9 h-9 rounded-full flex items-center justify-center text-[#E5E7EB] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                          title="تقديم 5 ثواني"
                        >
                          <RotateCw className="w-5 h-5 stroke-[1.8]" />
                          <span className="absolute text-[9px] font-mono font-bold mt-[1px]">5</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => jumpToNextSentence(true)}
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[#E5E7EB] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                          title="الجملة التالية (↓ / ])"
                        >
                          <SkipForward className="w-4.5 h-4.5 fill-current" />
                        </button>

                        <div className="relative" ref={speedMenuRef}>
                          <button
                            type="button"
                            onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                            className={`h-9 px-2 rounded-full text-xs font-mono font-semibold flex items-center justify-center transition-colors cursor-pointer ${
                              playbackRate !== 1 || showSpeedMenu
                                ? "text-[#5EC6F2] bg-[#5EC6F2]/10"
                                : "text-[#E5E7EB] hover:text-white hover:bg-white/[0.06]"
                            }`}
                            title="سرعة التشغيل"
                          >
                            <span>{playbackRate}×</span>
                          </button>

                          {showSpeedMenu && (
                            <div className="absolute bottom-full mb-2 right-0 sm:left-1/2 sm:-translate-x-1/2 bg-[#1B1E24] border border-white/[0.1] rounded-2xl p-2 shadow-2xl z-50 min-w-[165px] animate-scaleUp">
                              <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-white/[0.08] text-[11px] font-bold text-slate-300">
                                <span>سرعة التشغيل</span>
                                <span className="text-[#5EC6F2] font-mono">{playbackRate}×</span>
                              </div>
                              <div className="grid grid-cols-2 gap-1 font-mono text-xs">
                                {PLAYBACK_SPEEDS.map((rate) => (
                                  <button
                                    key={rate}
                                    onClick={() => {
                                      handleSpeedChange(rate);
                                      setShowSpeedMenu(false);
                                      triggerHud("سرعة التشغيل", `${rate}x`);
                                    }}
                                    className={`px-2 py-1.5 rounded-lg text-center transition-colors flex items-center justify-between cursor-pointer ${
                                      playbackRate === rate
                                        ? "bg-[#5EC6F2] text-[#0E171D] font-bold"
                                        : "bg-white/[0.05] hover:bg-white/[0.1] text-slate-300"
                                    }`}
                                  >
                                    <span>{rate === 1 ? "1.0x" : `${rate}x`}</span>
                                    {playbackRate === rate && <Check className="w-3 h-3" />}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setIsLooping(!isLooping)}
                          className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                            isLooping
                              ? "text-[#5EC6F2] bg-[#5EC6F2]/15"
                              : "text-[#E5E7EB] hover:text-white hover:bg-white/[0.06]"
                          }`}
                          title={isLooping ? "إلغاء التكرار" : "تكرار المقطع"}
                        >
                          <Repeat className="w-4 h-4" />
                        </button>
                      </div>
                    )
                  ) : (
                    /* CLASSIC TRANSPORT CONTROLS BAR (Preserved completely unchanged) */
                    <div className="flex items-center justify-between gap-1 sm:gap-3 pt-1 select-none">
                      {/* Left: Sentence Navigation Group & Subtitle 1/2 Display Toggles */}
                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        {activeCues.length > 0 && (
                          <div className="flex items-center bg-slate-800/90 border border-slate-700/60 rounded-lg p-0.5 shadow-xs">
                            {/* Previous Sentence */}
                            <button
                              onClick={() => jumpToPreviousSentence(true)}
                              className="h-7 w-7 sm:h-8 sm:w-8 flex items-center justify-center text-slate-300 hover:text-white active:bg-slate-700 rounded-md transition-colors cursor-pointer"
                              title="الجملة السابقة (↑ / [)"
                            >
                              <SkipBack className="w-3.5 h-3.5 text-indigo-400" />
                            </button>

                            {/* Replay Current Sentence */}
                            <button
                              onClick={replayCurrentSentenceOnly}
                              className="h-7 w-7 sm:h-8 sm:w-8 flex items-center justify-center text-blue-300 hover:text-blue-200 active:bg-blue-600/30 rounded-md transition-colors cursor-pointer"
                              title="إعادة نطق الجملة (R)"
                            >
                              <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
                            </button>

                            {/* Shadowing Studio Practice Button */}
                            <button
                              onClick={() => {
                                const target = currentCue || (activeCues.length > 0 ? (activeCues.find(c => c.startTime <= currentTime && c.endTime >= currentTime) || activeCues.slice().reverse().find(c => c.startTime <= currentTime) || activeCues[0]) : null);
                                if (target) {
                                  handleOpenShadowing(target);
                                }
                              }}
                              className="h-7 px-1.5 sm:h-8 sm:px-2 flex items-center gap-1 text-purple-300 hover:text-purple-200 active:bg-purple-600/30 rounded-md transition-colors cursor-pointer"
                              title="ممارسة الشادوينج للجملة الحالية (S / شادوينج)"
                            >
                              <Mic className="w-3.5 h-3.5 text-purple-400" />
                              <span className="hidden md:inline text-[11px] font-bold">شادوينج</span>
                            </button>

                            {/* Next Sentence */}
                            <button
                              onClick={() => jumpToNextSentence(true)}
                              className="h-7 w-7 sm:h-8 sm:w-8 flex items-center justify-center text-slate-300 hover:text-white active:bg-slate-700 rounded-md transition-colors cursor-pointer"
                              title="الجملة التالية (↓ / ])"
                            >
                              <SkipForward className="w-3.5 h-3.5 text-indigo-400" />
                            </button>
                          </div>
                        )}

                        {/* Subtitle 1 & 2 Display Control Square Buttons (Right beside Sentence Navigation) */}
                        <div className="flex items-center gap-1 bg-slate-800/90 border border-slate-700/60 rounded-lg p-0.5 shadow-xs">
                          {/* Subtitle 1 (Primary) Display Toggle Button - Square & Symbolic */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePrimarySubtitle();
                            }}
                            className={`h-7 w-7 sm:h-8 sm:w-8 rounded-md flex items-center justify-center transition-all cursor-pointer relative ${
                              isSub1Active
                                ? "bg-amber-500/25 text-amber-300 ring-1 ring-amber-400/60 shadow-xs"
                                : "text-slate-400 hover:text-slate-200 hover:bg-slate-700/60"
                            }`}
                            title={isSub1Active ? "الترجمة الأولى (مفعّلة 1️⃣) - انقر لإخفاء العرض فقط" : "الترجمة الأولى (معطّلة) - انقر لإظهار العرض"}
                            aria-label="التحكم بعرض الترجمة الأولى"
                          >
                            <div className="relative flex items-center justify-center">
                              <Subtitles className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isSub1Active ? "text-amber-400" : "text-slate-400"}`} />
                              <span className={`absolute -bottom-1 -right-1 text-[8px] sm:text-[9px] font-mono font-black px-0.5 leading-none rounded ${
                                isSub1Active ? "bg-amber-400 text-slate-950 font-bold" : "bg-slate-700 text-slate-300"
                              }`}>
                                1
                              </span>
                            </div>
                          </button>

                          {/* Subtitle 2 (Secondary / Dual) Display Toggle Button - Square & Symbolic */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSecondarySubtitle();
                            }}
                            className={`h-7 w-7 sm:h-8 sm:w-8 rounded-md flex items-center justify-center transition-all cursor-pointer relative ${
                              isSub2Active
                                ? "bg-emerald-500/25 text-emerald-300 ring-1 ring-emerald-400/60 shadow-xs"
                                : "text-slate-400 hover:text-slate-200 hover:bg-slate-700/60"
                            }`}
                            title={isSub2Active ? "الترجمة الثانية (مفعّلة 2️⃣) - انقر لإخفاء العرض فقط" : "الترجمة الثانية (معطّلة) - انقر لإظهار العرض"}
                            aria-label="التحكم بعرض الترجمة الثانية"
                          >
                            <div className="relative flex items-center justify-center">
                              <Subtitles className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${isSub2Active ? "text-emerald-400" : "text-slate-400"}`} />
                              <span className={`absolute -bottom-1 -right-1 text-[8px] sm:text-[9px] font-mono font-black px-0.5 leading-none rounded ${
                                isSub2Active ? "bg-emerald-400 text-slate-950 font-bold" : "bg-slate-700 text-slate-300"
                              }`}>
                                2
                              </span>
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* Center: Playback Hero Controls (Centered) */}
                      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                        {/* -5s Skip */}
                        <button
                          onClick={() => skipSeconds(-5)}
                          className="h-7 px-2 sm:h-8 sm:px-2.5 bg-slate-800/90 hover:bg-slate-700/90 active:bg-slate-700 text-slate-300 hover:text-white rounded-lg border border-slate-700/60 flex items-center gap-1 text-xs font-mono font-bold transition-colors cursor-pointer"
                          title="تراجع 5 ثواني (J / ArrowLeft)"
                        >
                          <RotateCcw className="w-3 h-3 text-slate-400" />
                          <span className="text-[10px] sm:text-xs">5s</span>
                        </button>

                        {/* Main Play/Pause Button */}
                        <button
                          onClick={togglePlay}
                          className={`w-8.5 h-8.5 sm:w-9 sm:h-9 rounded-full active:scale-90 flex items-center justify-center transition-transform cursor-pointer ${
                            isSkyTheme
                              ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                              : "bg-gradient-to-tr from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-lg shadow-blue-500/25"
                          }`}
                          title={isPlaying ? "إيقاف مؤقت (Space)" : "تشغيل (Space)"}
                        >
                          {isPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current translate-x-[1px]" />
                          )}
                        </button>

                        {/* +5s Skip */}
                        <button
                          onClick={() => skipSeconds(5)}
                          className="h-7 px-2 sm:h-8 sm:px-2.5 bg-slate-800/90 hover:bg-slate-700/90 active:bg-slate-700 text-slate-300 hover:text-white rounded-lg border border-slate-700/60 flex items-center gap-1 text-xs font-mono font-bold transition-colors cursor-pointer"
                          title="تقديم 5 ثواني (L / ArrowRight)"
                        >
                          <RotateCw className="w-3 h-3 text-slate-400" />
                          <span className="text-[10px] sm:text-xs">5s</span>
                        </button>
                      </div>

                      {/* Right: Quick Controls (Speed, Loop, Volume Button Only) */}
                      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                        {/* Speed Popup */}
                        <div className="relative" ref={speedMenuRef}>
                          <button
                            onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                            className={`h-7 px-1.5 sm:h-8 sm:px-2 rounded-lg text-[10.5px] sm:text-xs font-mono font-bold flex items-center gap-1 border transition-colors cursor-pointer ${
                              playbackRate !== 1 || showSpeedMenu
                                ? "bg-amber-500/20 text-amber-300 border-amber-500/50"
                                : "bg-slate-800/90 hover:bg-slate-700/90 text-slate-300 border-slate-700/60"
                            }`}
                            title="سرعة التشغيل"
                          >
                            <Zap className="w-3 h-3 text-amber-400" />
                            <span>{playbackRate}x</span>
                          </button>

                          {showSpeedMenu && (
                            <div className="absolute bottom-full mb-2 right-0 sm:left-1/2 sm:-translate-x-1/2 bg-slate-900/98 backdrop-blur-md border border-slate-700/90 rounded-lg p-2.5 shadow-2xl z-50 min-w-[160px] sm:min-w-[170px] animate-scaleUp">
                              <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-slate-800 text-[11px] font-bold text-slate-300">
                                <span className="flex items-center gap-1.5">
                                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                                  سرعة التشغيل
                                </span>
                                <span className="text-[10px] text-amber-400 font-mono bg-amber-950/70 px-1.5 py-0.5 rounded border border-amber-500/30 font-bold">
                                  {playbackRate}x
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-1 font-mono text-xs">
                                {PLAYBACK_SPEEDS.map((rate) => (
                                  <button
                                    key={rate}
                                    onClick={() => {
                                      handleSpeedChange(rate);
                                      setShowSpeedMenu(false);
                                      triggerHud("سرعة التشغيل", `${rate}x`);
                                    }}
                                    className={`px-1.5 py-1 sm:px-2 sm:py-1.5 rounded-md text-center transition-all flex items-center justify-between cursor-pointer ${
                                      playbackRate === rate
                                        ? "bg-amber-500 text-slate-950 font-black shadow-xs"
                                        : "bg-slate-800 hover:bg-slate-750 text-slate-300 border border-slate-700/50"
                                    }`}
                                  >
                                    <span>{rate === 1 ? "1.0x عادي" : `${rate}x`}</span>
                                    {playbackRate === rate && <Check className="w-3 h-3 ml-1" />}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Loop button */}
                        <button
                          onClick={() => setIsLooping(!isLooping)}
                          className={`h-7 w-7 sm:h-8 sm:w-8 rounded-lg flex items-center justify-center border transition-colors cursor-pointer ${
                            isLooping
                              ? "bg-blue-600 text-white border-blue-500 shadow-xs"
                              : "bg-slate-800/90 hover:bg-slate-700/90 text-slate-300 border-slate-700/60 active:bg-slate-700"
                          }`}
                          title={isLooping ? "إلغاء التكرار" : "تكرار المقطع"}
                        >
                          <Repeat className="w-3.5 h-3.5" />
                        </button>

                        {/* Volume / Mute Icon Button */}
                        <button
                          onClick={() => {
                            triggerSamsungVolumeBar();
                            toggleMute();
                          }}
                          className="h-7 w-7 sm:h-8 sm:w-8 bg-slate-800/90 hover:bg-slate-700/90 border border-slate-700/60 rounded-lg flex items-center justify-center text-slate-300 active:bg-slate-700 transition-colors cursor-pointer"
                          title="كتم / تشغيل الصوت"
                        >
                          {isMuted || volume === 0 ? (
                            <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                          ) : volume > 1 ? (
                            <Volume2 className="w-3.5 h-3.5 text-blue-400 font-bold" />
                          ) : (
                            <Volume2 className="w-3.5 h-3.5 text-slate-300" />
                          )}
                        </button>

                        {/* Orientation Toggle Button in Fullscreen Mode */}
                        {isFullscreen && (
                          <button
                            type="button"
                            onClick={handleCycleOrientation}
                            className={`h-7 px-2 sm:h-8 sm:px-2.5 rounded-lg flex items-center gap-1 border transition-colors cursor-pointer text-xs font-mono font-bold ${
                              shouldRotateLandscape
                                ? "bg-amber-500/25 text-amber-300 border-amber-500/60 shadow-xs"
                                : "bg-slate-800/90 hover:bg-slate-700/90 text-slate-300 border-slate-700/60 active:bg-slate-700"
                            }`}
                            title={
                              landscapeRotationAngle === 90
                                ? "أفقي إجباري (90°) - اضغط لعكس الاتجاه أو التحويل للرأسي"
                                : landscapeRotationAngle === 270
                                ? "أفقي معكوس (270°) - اضغط للتحويل للرأسي"
                                : "رأسي - اضغط للتحويل للأفقي الإجباري"
                            }
                          >
                            <RotateCw
                              className={`w-3.5 h-3.5 transition-transform duration-300 ${
                                landscapeRotationAngle === 90
                                  ? "rotate-90 text-amber-300"
                                  : landscapeRotationAngle === 270
                                  ? "rotate-270 text-amber-300"
                                  : "text-slate-400"
                              }`}
                            />
                            <span className="text-[10px] hidden sm:inline">
                              {landscapeRotationAngle === 90 ? "أفقي" : landscapeRotationAngle === 270 ? "180°" : "رأسي"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  </div>
                </div>
              </div>

              {/* Interactive Middle Resizable Divider Handle (Between Media Section & Transcript Sentences) */}
              {isImmersiveMode && !isFullscreen && !isSkyWorkspace && showTranscriptPanel && (
                <div
                  role="separator"
                  aria-orientation={isHorizontalSplit ? "vertical" : "horizontal"}
                  onPointerDown={handleSplitPointerDown}
                  onDoubleClick={handleResetSplitSize}
                  title="اسحب للتحكم بحجم قسم الفيديو والجمل • نقرتان لإعادة الضبط"
                  className={
                    isHorizontalSplit
                      ? "w-3.5 shrink-0 self-stretch flex items-center justify-center cursor-col-resize touch-none select-none group z-20"
                      : "h-4 shrink-0 w-full flex items-center justify-center cursor-row-resize touch-none select-none group z-20"
                  }
                >
                  <div
                    className={`rounded-full transition-all duration-150 ${
                      isHorizontalSplit
                        ? isResizingSplit
                          ? "w-1 h-16"
                          : "w-1 h-10 group-hover:h-14"
                        : isResizingSplit
                        ? "h-1 w-16"
                        : "h-1 w-12 group-hover:w-16"
                    } ${
                      isSkyTheme
                        ? isResizingSplit
                          ? "bg-[#5EC6F2] shadow-[0_0_8px_rgba(94,198,242,0.55)]"
                          : "bg-white/20 group-hover:bg-[#5EC6F2]/85"
                        : isResizingSplit
                        ? "bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.55)]"
                        : "bg-slate-600/80 group-hover:bg-blue-400"
                    }`}
                  />
                </div>
              )}

              {/* Interactive Resizable Divider Handles for 4th Charcoal Theme (sky_workspace) */}
              {!isFullscreen && isSkyWorkspace && (
                <>
                  {/* Horizontal Divider: Video ↕ Transcript */}
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    onPointerDown={handleWsVideoResizeDown}
                    onDoubleClick={handleResetWsVideoHeight}
                    title="اسحب للتحكم بارتفاع الفيديو وقسم الجمل • نقرتان لإعادة الضبط"
                    className="hidden lg:flex lg:col-start-1 lg:col-end-2 lg:row-start-2 lg:row-end-3 h-[14px] w-full items-center justify-center cursor-row-resize touch-none select-none group z-20"
                  >
                    <div
                      className={`rounded-full transition-all duration-150 ${
                        wsActiveResize === "video"
                          ? "opacity-100 h-1 w-16 bg-[#5EC6F2] shadow-[0_0_8px_rgba(94,198,242,0.55)]"
                          : "opacity-0 group-hover:opacity-100 h-1 w-12 group-hover:w-16 bg-[#5EC6F2]/85"
                      }`}
                    />
                  </div>

                  {/* Vertical Divider: (Video + Transcript) ↔ AI Assistant */}
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    onPointerDown={handleWsChatResizeDown}
                    onDoubleClick={handleResetWsChatWidth}
                    title="اسحب للتحكم بعرض المساعد الذكي • نقرتان لإعادة الضبط"
                    className="hidden lg:flex lg:col-start-2 lg:col-end-3 lg:row-start-1 lg:row-end-4 w-[14px] h-full items-center justify-center cursor-col-resize touch-none select-none group z-20"
                  >
                    <div
                      className={`rounded-full transition-all duration-150 ${
                        wsActiveResize === "chat"
                          ? "opacity-100 w-1 h-16 bg-[#5EC6F2] shadow-[0_0_8px_rgba(94,198,242,0.55)]"
                          : "opacity-0 group-hover:opacity-100 w-1 h-10 group-hover:h-14 bg-[#5EC6F2]/85"
                      }`}
                    />
                  </div>
                </>
              )}

              {/* ======================================================== */}
              {/* SIDE PANEL: TRANSCRIPT (SENTENCES) & SUBTITLE STYLE STUDIO */}
              {/* Only shown when not in fullscreen mode as requested */}
              {/* ======================================================== */}
              {!isFullscreen && (showTranscriptPanel || isSkyWorkspace) && (
                <div
                  style={
                    isImmersiveMode && !isSkyWorkspace && isHorizontalSplit
                      ? { width: `${splitPanelWidth}px`, maxWidth: "65%" }
                      : undefined
                  }
                  className={
                    isSkyWorkspace
                      ? "lg:col-start-1 lg:col-end-2 lg:row-start-3 lg:row-end-4 min-h-[240px] lg:min-h-0 h-[340px] lg:h-full bg-transparent flex flex-col overflow-hidden"
                      : isImmersiveMode
                      ? isHorizontalSplit
                        ? isSkyTheme
                          ? isSkyMinimal
                            ? "shrink-0 self-stretch min-h-0 bg-transparent flex flex-col overflow-hidden"
                            : "shrink-0 self-stretch min-h-0 bg-[#181B20] border border-white/[0.07] rounded-2xl flex flex-col overflow-hidden"
                          : "shrink-0 self-stretch min-h-0 bg-slate-800/90 border border-slate-700/90 rounded-lg flex flex-col overflow-hidden shadow-lg"
                        : isSkyTheme
                        ? isSkyMinimal
                          ? "w-full flex-1 min-h-0 bg-transparent flex flex-col overflow-hidden"
                          : "w-full flex-1 min-h-0 bg-[#181B20] border border-white/[0.07] rounded-2xl flex flex-col overflow-hidden"
                        : "w-full flex-1 min-h-0 bg-slate-800/90 border border-slate-700/90 rounded-lg flex flex-col overflow-hidden shadow-lg"
                      : isSkyTheme
                      ? isSkyMinimal
                        ? "lg:col-span-5 xl:col-span-4 bg-transparent flex flex-col h-[420px] sm:h-[480px] lg:h-full lg:min-h-[460px] overflow-hidden"
                        : "lg:col-span-5 xl:col-span-4 bg-[#181B20] border border-white/[0.07] rounded-2xl flex flex-col h-[420px] sm:h-[480px] lg:h-full lg:min-h-[460px] overflow-hidden"
                      : "lg:col-span-5 xl:col-span-4 bg-slate-800/90 border border-slate-700/90 rounded-lg flex flex-col h-[420px] sm:h-[480px] lg:h-full lg:min-h-[460px] overflow-hidden shadow-lg animate-fadeIn"
                  }
                >
                  {/* Panel Header (Hidden in Sky Minimal transcript mode unless search/sub-view is active) */}
                  {(!isSkyMinimal || sidePanelView !== "transcript" || showTranscriptSearch) && (
                    <div
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0 ${
                        isSkyTheme
                          ? isSkyMinimal
                            ? "border-b border-white/[0.06] bg-transparent"
                            : "border-b border-white/[0.06] bg-[#181B20]"
                          : "border-b border-slate-700/80 bg-slate-800"
                      }`}
                    >
                      {/* Title */}
                      <div className="flex items-center gap-1.5 min-w-0">
                        {sidePanelView === "style" ? (
                          <>
                            <Palette className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-amber-400"}`} />
                            <span className="text-xs font-bold text-slate-100 truncate">
                              تخصيص الستايل
                            </span>
                          </>
                        ) : sidePanelView === "subtitles" ? (
                          <>
                            <Languages className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-400"}`} />
                            <span className="text-xs font-bold text-slate-100 truncate">
                              خيارات ومسارات الترجمة
                            </span>
                          </>
                        ) : isSkyStudio ? (
                          <span className="text-sm font-bold text-white truncate">
                            نص الحوار
                          </span>
                        ) : (
                          <span
                            className="text-xs font-bold text-slate-200 truncate max-w-[150px] sm:max-w-[200px]"
                            title={currentFile.title || currentFile.originalName}
                          >
                            {currentFile.title || currentFile.originalName}
                          </span>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        {sidePanelView === "transcript" ? (
                          <>
                            {/* Toggle Search Input */}
                            <button
                              onClick={() => {
                                const next = !showTranscriptSearch;
                                setShowTranscriptSearch(next);
                                if (!next) {
                                  setSubtitleSearchQuery("");
                                }
                              }}
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                isSkyTheme
                                  ? showTranscriptSearch || subtitleSearchQuery
                                    ? "text-[#5EC6F2] bg-[#5EC6F2]/10"
                                    : "text-[#9AA3AF] hover:text-white hover:bg-white/[0.06]"
                                  : showTranscriptSearch || subtitleSearchQuery
                                  ? "text-blue-400 bg-blue-950/60 border border-blue-500/30"
                                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-700/70"
                              }`}
                              title={showTranscriptSearch ? "إخفاء شريط البحث" : "البحث داخل الجمل"}
                            >
                              <Search className="w-3.5 h-3.5" />
                            </button>

                            {/* Unified Characters & Display Button */}
                            {activeCues.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setShowCharacterClassifierModal(true)}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer relative ${
                                  isSkyTheme
                                    ? "text-[#5EC6F2] hover:bg-white/[0.06]"
                                    : "text-sky-400 hover:text-sky-300 hover:bg-slate-700/70"
                                }`}
                                title="الشخصيات والعرض"
                              >
                                <Users className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* Subtitles / Export quick button in Sky Studio */}
                            {isSkyTheme && (
                              <button
                                type="button"
                                onClick={() => setSidePanelView("subtitles")}
                                className="p-1.5 rounded-lg text-[#5EC6F2] hover:bg-white/[0.06] transition-colors cursor-pointer"
                                title="المسارات والتنزيل"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {/* Auto-scroll Icon Button */}
                            <button
                              onClick={() => {
                                const next = !autoScrollTranscript;
                                setAutoScrollTranscript(next);
                                triggerHud(next ? "تفعيل التمرير التلقائي" : "إيقاف التمرير التلقائي", "⬇️");
                              }}
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                isSkyTheme
                                  ? autoScrollTranscript
                                    ? "text-[#5EC6F2] bg-[#5EC6F2]/10"
                                    : "text-[#9AA3AF] hover:text-white hover:bg-white/[0.06]"
                                  : autoScrollTranscript
                                  ? "text-blue-400 bg-blue-950/60 border border-blue-500/30"
                                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-700/70"
                              }`}
                              title={autoScrollTranscript ? "التمرير التلقائي: مفعل (انقر للتعطيل)" : "التمرير التلقائي: معطل (انقر للتفعيل)"}
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>

                            {/* Toggle Cue Timestamps */}
                            <button
                              onClick={() => {
                                const nextState = !showCueTimestamps;
                                setShowCueTimestamps(nextState);
                                try {
                                  localStorage.setItem("media_player_show_cue_timestamps", JSON.stringify(nextState));
                                } catch (e) {
                                  console.error(e);
                                }
                                triggerHud(nextState ? "إظهار أرقام الدقائق" : "إخفاء أرقام الدقائق", "⏰");
                              }}
                              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                isSkyTheme
                                  ? showCueTimestamps
                                    ? "text-[#5EC6F2] bg-[#5EC6F2]/10"
                                    : "text-[#9AA3AF] hover:text-white hover:bg-white/[0.06]"
                                  : showCueTimestamps
                                  ? "text-amber-400 bg-amber-950/60 border border-amber-500/30"
                                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-700/70"
                              }`}
                              title={showCueTimestamps ? "إخفاء أرقام الدقائق والتوقيت" : "إظهار أرقام الدقائق والتوقيت"}
                            >
                              <Clock className="w-3.5 h-3.5" />
                            </button>

                            {/* Theme / Quick Settings Gear in Sky Theme, Palette in Classic */}
                            {isSkyTheme ? (
                              <button
                                type="button"
                                onClick={() => setShowPlayerThemeModal(true)}
                                className="p-1.5 rounded-lg transition-colors cursor-pointer text-[#9AA3AF] hover:text-white hover:bg-white/[0.06]"
                                title="ثيم وإعدادات المشغل"
                              >
                                <Settings className="w-3.5 h-3.5" />
                              </button>
                            ) : (
                              <button
                                onClick={() => setShowSubtitleStyleModal(true)}
                                className="p-1.5 rounded-lg transition-all cursor-pointer text-slate-400 hover:text-amber-300 hover:bg-slate-700/70"
                                title="تخصيص ستايل الترجمة (الخطوط، الألوان، الموضع والقوالب)"
                              >
                                <Palette className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            onClick={() => setSidePanelView("transcript")}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
                              isSkyTheme
                                ? "bg-white/[0.08] hover:bg-white/[0.14] text-white"
                                : "bg-slate-700 hover:bg-slate-600 text-slate-200"
                            }`}
                            title="العودة لقائمة الجمل والتفريغ"
                          >
                            <span>العودة للجمل</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}

                        {!isSkyStudio && (
                          <button
                            onClick={() => setShowTranscriptPanel(false)}
                            className="p-1.5 hover:bg-white/[0.08] text-slate-400 hover:text-white rounded-lg cursor-pointer transition-colors"
                            title="إغلاق لوحة الجمل"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Panel Body */}
                  {sidePanelView === "style" ? (
                    <div className={`flex-1 min-h-0 overflow-hidden flex flex-col ${isSkyTheme ? (isSkyMinimal ? "bg-[#121316]" : "bg-[#14171C]") : "bg-slate-900"}`}>
                      <SubtitleStylePanel
                        primaryStyle={primarySubStyle}
                        secondaryStyle={secondarySubStyle}
                        onUpdatePrimaryStyle={updatePrimarySubStyle}
                        onUpdateSecondaryStyle={updateSecondarySubStyle}
                        onUpdateBothStyles={updateBothSubStyles}
                        fullscreenPrimaryStyle={primarySubStyleFs}
                        fullscreenSecondaryStyle={secondarySubStyleFs}
                        onUpdateFullscreenPrimaryStyle={updatePrimarySubStyleFs}
                        onUpdateFullscreenSecondaryStyle={updateSecondarySubStyleFs}
                        onUpdateFullscreenBothStyles={updateBothSubStylesFs}
                        isFullscreenActive={isFullscreen}
                        onClose={() => setSidePanelView("transcript")}
                        onSaveAndReturn={() => setSidePanelView("transcript")}
                        isEmbedded={true}
                        activeTrackLabel={activeTrack?.label}
                        secondaryTrackLabel={secondaryTrack?.label}
                        samplePrimaryText={currentCue?.text}
                        sampleSecondaryText={currentSecondaryCue?.text}
                        playerTheme={visualPlayerTheme}
                      />
                    </div>
                  ) : sidePanelView === "subtitles" ? (
                    <div className={`flex-1 min-h-0 overflow-hidden flex flex-col ${isSkyTheme ? (isSkyMinimal ? "bg-[#121316]" : "bg-[#14171C]") : "bg-slate-900"}`}>
                      <SubtitleOptionsPanel
                        currentFile={currentFile}
                        activeTrackId={activeTrackId}
                        secondaryTrackId={secondaryTrackId}
                        showDualSubtitles={showDualSubtitles}
                        showSubtitlesOverlay={showSubtitlesOverlay}
                        onToggleSubtitlesOverlay={handleToggleSubtitlesOverlay}
                        onSelectPrimaryTrack={handleSelectPrimaryTrack}
                        onSelectSecondaryTrack={handleSelectSecondaryTrack}
                        onSwapTracks={handleSwapTracks}
                        onToggleDualSubtitles={handleToggleDualSubtitles}
                        onDeleteTrack={(trackId) => handleDeleteSubtitleTrack(trackId)}
                        onOpenUploadModal={() => setShowSubtitleUploadModal(true)}
                        onOpenGradioModal={() => {
                          setGradioInitialMode(currentFile ? "current" : "upload");
                          setShowGradioModal(true);
                        }}
                        onOpenTranslateModal={() => setShowTranslateModal(true)}
                        onOpenCharacterClassifierModal={() => setShowCharacterClassifierModal(true)}
                        onOpenStyleModal={() => openStyleInSidebar("options")}
                        onDownloadSubtitles={handleDownloadSubtitles}
                        onCopyTranscript={handleCopyTranscript}
                        isCopiedTranscript={copiedTranscript}
                        selectedAiModel={selectedAiModel}
                        onSelectAiModel={handleSelectAiModel}
                        onBackToTranscript={() => setSidePanelView("transcript")}
                        isEmbedded={true}
                        playerTheme={visualPlayerTheme}
                      />
                    </div>
                  ) : (
                    <>
                      {/* Search inside Subtitles */}
                      {showTranscriptSearch && (
                        <div
                          className={`p-2 animate-fadeIn shrink-0 ${
                            isSkyTheme ? "border-b border-white/[0.06] bg-[#14171C]" : "border-b border-slate-700/60 bg-slate-850"
                          }`}
                        >
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              autoFocus
                              placeholder="ابحث في نص الترجمة..."
                              value={subtitleSearchQuery}
                              onChange={(e) => setSubtitleSearchQuery(e.target.value)}
                              className={`w-full pl-7 pr-8 py-1.5 text-xs rounded-lg text-white placeholder-slate-500 focus:outline-hidden ${
                                isSkyTheme
                                  ? "bg-[#101215] border border-white/[0.1] focus:border-[#5EC6F2]"
                                  : "bg-slate-900 border border-slate-700 focus:border-blue-500"
                              }`}
                            />
                            {subtitleSearchQuery && (
                              <button
                                onClick={() => setSubtitleSearchQuery("")}
                                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Cues List */}
                      <div
                        className="relative flex-1 min-h-0 flex flex-col"
                        onPointerEnter={(e) => {
                          if (e.pointerType !== "mouse") return;
                          isTranscriptHoveredRef.current = true;
                          cancelTranscriptScrollAnim();
                        }}
                        onPointerLeave={(e) => {
                          if (e.pointerType !== "mouse") return;
                          isTranscriptHoveredRef.current = false;
                          const remaining =
                            Math.max(
                              transcriptPauseUntilRef.current,
                              transcriptCueClickPauseUntilRef.current
                            ) - Date.now();
                          scheduleTranscriptResume(Math.max(280, remaining + 60));
                        }}
                      >
                        <div
                          ref={transcriptContainerRef}
                          onWheel={() => {
                            pauseTranscriptAutoScroll(6000);
                            scheduleTranscriptResume(6100);
                          }}
                          onTouchStart={() => {
                            pauseTranscriptAutoScroll(6000);
                            scheduleTranscriptResume(6100);
                          }}
                          onTouchMove={() => {
                            pauseTranscriptAutoScroll(6000);
                            scheduleTranscriptResume(6100);
                          }}
                          onScroll={() => {
                            if (transcriptScrollAnimRef.current === null && autoScrollTranscript) {
                              setShowJumpToActiveCue(isActiveCueOutsideViewport());
                            }
                          }}
                          className={`flex-1 overflow-y-auto ${
                            isSkyStudio
                              ? "divide-y divide-white/[0.05] p-0"
                              : isSkyMinimal
                              ? "px-1 py-1.5 space-y-2"
                              : "p-2 space-y-1.5"
                          }`}
                        >
                        {activeCues.length === 0 ? (
                          <div className="h-full flex flex-col items-center justify-center p-6 text-center text-slate-400 gap-3">
                            <Subtitles className="w-10 h-10 text-slate-600" />
                            <div>
                              <p className="text-xs font-bold text-slate-300">لا يوجد ملف ترجمة لهذا المقطع بعد</p>
                              <p className="text-[11px] text-slate-500 mt-1">
                                يمكنك استخدام سيرفر التفريغ الألماني المحلي (Gradio) أو رفع ملف ترجمة جاهز
                              </p>
                            </div>
                            <div className="flex flex-col sm:flex-row items-center gap-2">
                              <button
                                onClick={() => {
                                  setGradioInitialMode(currentFile ? "current" : "upload");
                                  setShowGradioModal(true);
                                }}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-black shadow-md transition-all cursor-pointer flex items-center gap-1.5 ${
                                  isSkyTheme
                                    ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                                    : "bg-gradient-to-r from-amber-600 to-indigo-600 hover:from-amber-500 hover:to-indigo-500 text-white"
                                }`}
                              >
                                <Mic className="w-3.5 h-3.5" />
                                <span>تفريغ Gradio 🇩🇪</span>
                              </button>
                              <button
                                onClick={() => setShowSubtitleUploadModal(true)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                  isSkyTheme ? "bg-white/[0.07] hover:bg-white/[0.12] text-slate-200" : "bg-slate-700 hover:bg-slate-600 text-slate-200"
                                }`}
                              >
                                + إضافة ترجمة يدوية
                              </button>
                            </div>
                          </div>
                        ) : (
                          filteredCues.map((cue, idx) => {
                            const isCurrent = currentCue ? currentCue.id === cue.id : lastActiveOrPastCue?.id === cue.id;
                            const matchingSec = secondaryCueMap.get(cue.id);
                            const speaker = resolveCueCharacter(cue);
                            const prevCue = idx > 0 ? filteredCues[idx - 1] : null;
                            const prevSpeaker = prevCue ? resolveCueCharacter(prevCue) : null;
                            const isSameSpeakerAsPrev = Boolean(
                              speaker && prevSpeaker && speaker.id === prevSpeaker.id
                            );

                            return (
                              <TranscriptCueRow
                                key={cue.id}
                                cue={cue}
                                speaker={speaker}
                                isSameSpeakerAsPrev={isSameSpeakerAsPrev}
                                styleId={characterDisplayStyle}
                                isCurrent={isCurrent}
                                activeCueRef={activeCueRef}
                                isSkyTheme={isSkyTheme}
                                isSkyStudio={isSkyStudio}
                                isSkyMinimal={isSkyMinimal}
                                showCueTimestamps={showCueTimestamps}
                                formattedTime={formatSecondsToClock(cue.startTime)}
                                textDir={detectTextDirection(cue.text)}
                                matchingSecText={matchingSec?.text}
                                matchingSecDir={matchingSec ? detectTextDirection(matchingSec.text) : undefined}
                                showDualSubtitles={showDualSubtitles}
                                isMenuOpen={cueOptionsMenuId === cue.id}
                                onSelectCue={() => handleCueClick(cue)}
                                onDoubleClickCue={(e) => {
                                  e.stopPropagation();
                                  if (Date.now() - fullscreenExitCooldownRef.current < 800) {
                                    return;
                                  }
                                  handleOpenSentenceChat(cue);
                                }}
                                onSeekToCue={(e) => {
                                  e.stopPropagation();
                                  cancelTranscriptScrollAnim();
                                  transcriptCueClickPauseUntilRef.current = Date.now() + 1000;
                                  seekToCue(cue);
                                }}
                                onOpenSpeakerPicker={(e) => {
                                  e.stopPropagation();
                                  setCueCharPickerSearch("");
                                  setCueCharacterPickerCue(cue);
                                }}
                                onOpenShadowing={(e) => {
                                  e.stopPropagation();
                                  handleOpenShadowing(cue);
                                }}
                                onToggleCueMenu={(e) => handleToggleCueMenu(cue, e)}
                              />
                            );
                          })
                        )}
                        </div>

                        {autoScrollTranscript && showJumpToActiveCue && activeCues.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              transcriptPauseUntilRef.current = 0;
                              transcriptCueClickPauseUntilRef.current = 0;
                              if (transcriptResumeTimerRef.current !== null) {
                                window.clearTimeout(transcriptResumeTimerRef.current);
                                transcriptResumeTimerRef.current = null;
                              }
                              scrollToActiveCue(false, true);
                            }}
                            className={`absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold shadow-lg backdrop-blur-md transition-all cursor-pointer active:scale-95 ${
                              isSkyTheme
                                ? "bg-[#0E171D]/90 text-[#5EC6F2] border border-[#5EC6F2]/40 hover:bg-[#5EC6F2]/15"
                                : "bg-slate-900/90 text-blue-300 border border-blue-500/40 hover:bg-slate-800"
                            }`}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                            <span>الجملة الحالية</span>
                          </button>
                        )}
                      </div>

                      {/* Panel Footer / Quick Add Cue at time */}
                      {!isImmersiveMode && !isSkyMinimal && (
                        <div
                          className={`p-2.5 flex items-center justify-between shrink-0 ${
                            isSkyTheme
                              ? "border-t border-white/[0.06] bg-[#181B20]"
                              : "border-t border-slate-700/80 bg-slate-800"
                          }`}
                        >
                          <button
                            onClick={handleAddNewCueAtCurrentTime}
                            className={`w-full py-1.5 px-3 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                              isSkyTheme
                                ? "bg-white/[0.06] hover:bg-white/[0.11] text-slate-200"
                                : "bg-slate-700 hover:bg-slate-600 text-slate-200"
                            }`}
                          >
                            <Plus className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-blue-400"}`} />
                            <span>إضافة سطر عند التوقيت الحالي ({formatSecondsToClock(currentTime)})</span>
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* EMBEDDED LIVE-LINKED AI LANGUAGE ASSISTANT (4th Theme: sky_workspace) */}
              {!isFullscreen && isSkyWorkspace && (() => {
                const liveCue = currentCue || lastActiveOrPastCue || activeCues[0] || null;
                const getCueCharMeta = (c: SubtitleCue) => {
                  if (isCharactersHiddenForCurrentFile) return {};
                  const matched = c.characterId ? characterByIdMap.get(c.characterId) : undefined;
                  const characterName = matched?.name || c.characterName;
                  const characterGender = matched?.gender;
                  return {
                    ...(characterName ? { characterName } : {}),
                    ...(characterGender ? { characterGender } : {})
                  };
                };
                const getSecText = (c: SubtitleCue) => {
                  if (!secondaryCues || secondaryCues.length === 0) return "";
                  const match = secondaryCues.find(
                    (sc) => Math.abs(sc.startTime - c.startTime) < 0.5 || (sc.startTime <= c.endTime && sc.endTime >= c.startTime)
                  );
                  return match?.text || "";
                };
                const liveIdx = liveCue ? activeCues.findIndex((c) => c.id === liveCue.id) : -1;
                const prevCards = liveIdx > 0
                  ? activeCues.slice(Math.max(0, liveIdx - 20), liveIdx).map((c) => ({
                      id: `media_cue_${currentFile?.id || "temp"}_${c.id}`,
                      frontText: c.text,
                      backText: getSecText(c),
                      frontLang: activeTrack?.language || "de",
                      backLang: secondaryTrack?.language || "ar",
                      ...getCueCharMeta(c)
                    }))
                  : [];
                const nextCards = liveIdx >= 0
                  ? activeCues.slice(liveIdx + 1, Math.min(activeCues.length, liveIdx + 21)).map((c) => ({
                      id: `media_cue_${currentFile?.id || "temp"}_${c.id}`,
                      frontText: c.text,
                      backText: getSecText(c),
                      frontLang: activeTrack?.language || "de",
                      backLang: secondaryTrack?.language || "ar",
                      ...getCueCharMeta(c)
                    }))
                  : [];

                return (
                  <div className="lg:col-start-3 lg:col-end-4 lg:row-start-1 lg:row-end-4 min-h-[520px] h-[560px] lg:h-full lg:min-h-0 flex flex-col overflow-hidden">
                    <ReviewChatModal
                      key={liveCue ? `ws_${currentFile?.id || "temp"}_${liveCue.id}` : `ws_free_${currentFile?.id || "temp"}`}
                      isOpen={true}
                      embedded={true}
                      isFreeMode={!liveCue}
                      onClose={() => {}}
                      card={
                        liveCue
                          ? {
                              id: `media_cue_${currentFile?.id || "temp"}_${liveCue.id}`,
                              frontText: liveCue.text,
                              backText: getSecText(liveCue),
                              frontLang: activeTrack?.language || "de",
                              backLang: secondaryTrack?.language || "ar",
                              ...getCueCharMeta(liveCue)
                            }
                          : {
                              id: `media_free_${currentFile?.id || "temp"}`,
                              frontText: "",
                              backText: "",
                              frontLang: activeTrack?.language || "de",
                              backLang: secondaryTrack?.language || "ar"
                            }
                      }
                      previousCards={prevCards}
                      nextCards={nextCards}
                      folderInfo={{
                        name: currentFile?.title || currentFile?.originalName || "ملف وسائط",
                        description: `مقطع ${currentFile?.type === "audio" ? "صوتي" : "فيديو"}`
                      }}
                      mediaContext={
                        liveCue
                          ? {
                              mediaId: currentFile?.id,
                              mediaTitle: currentFile?.title || currentFile?.originalName || "ملف وسائط",
                              originalName: currentFile?.originalName,
                              mediaType: currentFile?.type || "video",
                              duration: duration,
                              cueStartTime: liveCue.startTime,
                              cueEndTime: liveCue.endTime,
                              getPlaybackSnapshot: getShadowingPlaybackSnapshot,
                              onPlayMediaSegment: (start, end) => {
                                const targetEnd =
                                  typeof end === "number" && Number.isFinite(end) && end > start
                                    ? end
                                    : liveCue.endTime > start
                                    ? liveCue.endTime
                                    : undefined;
                                const lockPayload = {
                                  id: liveCue.id,
                                  idx: liveIdx,
                                  startTime: liveCue.startTime,
                                  endTime: liveCue.endTime,
                                  jumpedAt: Date.now()
                                };
                                lastJumpedCueRef.current = lockPayload;
                                setPinnedCueInfo(lockPayload);
                                lockSingleSentenceCue(liveCue.id);
                                handleSeek(start, true);
                                if (targetEnd !== undefined) {
                                  startSingleSentenceMonitor(targetEnd, start);
                                } else {
                                  singleSentencePlaybackEndRef.current = null;
                                  stopSingleSentenceMonitor();
                                }
                                smoothPlay();
                              },
                              onStopMediaSegment: handleStopShadowingSegment
                            }
                          : undefined
                      }
                      onPlayPronunciation={(text, lang) => {
                        speakClient(text, lang || activeTrack?.language || "de");
                      }}
                    />
                  </div>
                );
              })()}
            </div>

            {/* Smart Fixed Floating Options Menu (Compact, Emoji-Free, Crisp 1-Word Labels) */}
            {cueOptionsMenuId && cueMenuAnchor && (
              <div
                className={`fixed z-[95] min-w-[132px] backdrop-blur-md rounded-2xl p-1.5 shadow-2xl animate-scaleUp text-right shadow-black/80 ${
                  isSkyTheme
                    ? "bg-[#1B1E24]/98 border border-white/[0.09]"
                    : "bg-slate-900/98 border-0 ring-1 ring-white/10"
                } ${cueMenuAnchor.openAbove ? "origin-bottom" : "origin-top"}`}
                style={{
                  top: cueMenuAnchor.openAbove ? undefined : `${cueMenuAnchor.y}px`,
                  bottom: cueMenuAnchor.openAbove ? `${window.innerHeight - cueMenuAnchor.y}px` : undefined,
                  left: `${cueMenuAnchor.x}px`,
                }}
                onClick={(e) => e.stopPropagation()}
              >
                {/* 1. Edit */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const targetCue = cueMenuAnchor.cue;
                    setCueOptionsMenuId(null);
                    setCueMenuAnchor(null);
                    handleOpenEditCue(targetCue);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                    isSkyTheme
                      ? "hover:bg-white/[0.07] text-slate-200 hover:text-white"
                      : "hover:bg-slate-800 text-slate-200 hover:text-white"
                  }`}
                >
                  <Edit2 className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-blue-400"}`} />
                  <span>تعديل</span>
                </button>

                {/* 2. Copy */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const targetCue = cueMenuAnchor.cue;
                    setCueOptionsMenuId(null);
                    setCueMenuAnchor(null);
                    handleCopyCueText(targetCue);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                    isSkyTheme
                      ? "hover:bg-white/[0.07] text-slate-200 hover:text-white"
                      : "hover:bg-slate-800 text-slate-200 hover:text-white"
                  }`}
                >
                  <Copy className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-blue-400"}`} />
                  <span>نسخ</span>
                </button>

                {/* 3. Split */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const targetCue = cueMenuAnchor.cue;
                    setCueOptionsMenuId(null);
                    setCueMenuAnchor(null);
                    smoothPause();
                    setCueToSplit(targetCue);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                    isSkyTheme
                      ? "hover:bg-white/[0.07] text-slate-200 hover:text-white"
                      : "hover:bg-sky-500/20 text-sky-300 hover:text-sky-200"
                  }`}
                >
                  <Scissors className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-sky-400"}`} />
                  <span>تقطيع</span>
                </button>

                {/* 4. Shadowing */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const targetCue = cueMenuAnchor.cue;
                    setCueOptionsMenuId(null);
                    setCueMenuAnchor(null);
                    handleOpenShadowing(targetCue);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                    isSkyTheme
                      ? "hover:bg-white/[0.07] text-slate-200 hover:text-white"
                      : "hover:bg-purple-500/20 text-purple-300 hover:text-purple-200"
                  }`}
                >
                  <Mic className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-purple-400"}`} />
                  <span>شادوينج</span>
                </button>

                {/* 5. AI Chat */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const targetCue = cueMenuAnchor.cue;
                    setCueOptionsMenuId(null);
                    setCueMenuAnchor(null);
                    handleOpenSentenceChat(targetCue);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                    isSkyTheme
                      ? "hover:bg-white/[0.07] text-slate-200 hover:text-white"
                      : "hover:bg-emerald-500/20 text-emerald-300 hover:text-emerald-200"
                  }`}
                >
                  <Sparkles className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-emerald-400"}`} />
                  <span>الذكاء</span>
                </button>

                {/* 6. Speaker Character */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const targetCue = cueMenuAnchor.cue;
                    setCueOptionsMenuId(null);
                    setCueMenuAnchor(null);
                    setCueCharacterPickerCue(targetCue);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                    isSkyTheme
                      ? "hover:bg-white/[0.07] text-slate-200 hover:text-white"
                      : "hover:bg-indigo-500/20 text-indigo-300 hover:text-indigo-200"
                  }`}
                >
                  <Users className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-400"}`} />
                  <span>الشخصية</span>
                </button>

                <div className="my-1 border-t border-white/[0.07]" />

                {/* 7. Delete */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    const targetCue = cueMenuAnchor.cue;
                    setCueOptionsMenuId(null);
                    setCueMenuAnchor(null);
                    setCueToDelete(targetCue);
                  }}
                  className="w-full px-2.5 py-1.5 hover:bg-rose-500/20 text-rose-300 hover:text-rose-200 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>حذف</span>
                </button>
              </div>
            )}

            {/* MODAL: CLEAN CUE TIMING & TEXT EDITOR (MM:SS FORMAT + SYNC) */}
            {editingCue && (
              <CleanCueEditorModal
                cue={editingCue}
                mediaUrl={currentFile?.url}
                mediaDuration={duration > 0 ? duration : undefined}
                activeTrackLabel={activeTrack?.label || "الترجمة"}
                secondaryTrackLabel={secondaryTrack && secondaryTrack.id !== activeTrackId ? secondaryTrack.label : undefined}
                secondaryCueText={findMatchingSecondaryCue(editingCue)?.text}
                currentTime={currentTime}
                initialSyncSecondary={syncWithSecondaryTrack}
                isPlaying={isPlaying}
                getPlaybackSnapshot={getShadowingPlaybackSnapshot}
                onPlaySegment={(start, end) => handlePlayShadowingSegment(start, end, 1.0)}
                onStopSegment={handleStopShadowingSegment}
                onSave={(cleanCue, shouldSync, updatedSecText) => {
                  handleStopShadowingSegment();
                  handleSaveEditedCue(cleanCue, shouldSync, updatedSecText);
                }}
                onClose={() => {
                  handleStopShadowingSegment();
                  setEditingCue(null);
                  originalCueTimesRef.current = null;
                }}
                onPreview={(start, end) => {
                  handlePlayShadowingSegment(start, end, 1.0);
                }}
                playerTheme={visualPlayerTheme}
              />
            )}

            {/* MODAL: CONFIRM DELETE CUE */}
            {cueToDelete && (
              <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
                <div
                  className={`rounded-3xl max-w-sm w-full p-5 shadow-2xl text-white animate-scaleUp text-right ${
                    isSkyTheme
                      ? `${isSkyMinimal ? "bg-[#121316]" : "bg-[#14171C]"} border border-white/[0.08]`
                      : "bg-slate-900 border border-slate-700"
                  }`}
                >
                  <div
                    className={`flex items-center gap-3 pb-3 mb-4 border-b ${
                      isSkyTheme ? "border-white/[0.07]" : "border-slate-800"
                    }`}
                  >
                    <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0 border border-rose-500/30">
                      <Trash2 className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold text-sm text-slate-100">تأكيد حذف الجملة</h3>
                      <p className="text-[11px] text-slate-400 font-mono">
                        التوقيت: {formatSecondsToClock(cueToDelete.startTime)} - {formatSecondsToClock(cueToDelete.endTime)}
                      </p>
                    </div>
                  </div>

                  <div
                    className={`p-3 rounded-xl mb-4 max-h-32 overflow-y-auto border ${
                      isSkyTheme
                        ? "bg-[#101215] border-white/[0.08]"
                        : "bg-slate-950 border-slate-800"
                    }`}
                  >
                    <p className="text-xs text-slate-200 font-medium leading-relaxed font-sans">
                      "{cueToDelete.text}"
                    </p>
                  </div>

                  <p className="text-xs text-slate-400 mb-5">
                    هل أنت متأكد من حذف هذه الجملة من مسار الترجمة؟ لا يمكن التراجع بعد الحذف.
                  </p>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        handleConfirmDeleteCue(cueToDelete.id);
                        setCueToDelete(null);
                      }}
                      className="py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-lg shadow-rose-600/30 flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>نعم، احذف</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCueToDelete(null)}
                      className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer text-center ${
                        isSkyTheme
                          ? "bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white border border-white/[0.08]"
                          : "bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                      }`}
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              </div>
            )}
            {/* MODAL: CONFIRM DELETE SUBTITLE TRACK */}
            {trackToDelete && (
              <div className="fixed inset-0 z-[110] bg-black/75 flex items-center justify-center p-4">
                <div
                  className={`rounded-3xl max-w-sm w-full p-5 shadow-2xl text-white animate-scaleUp text-right ${
                    isSkyTheme
                      ? `${isSkyMinimal ? "bg-[#121316]" : "bg-[#14171C]"} border border-white/[0.08]`
                      : "bg-slate-900 border border-slate-700"
                  }`}
                >
                  <div
                    className={`flex items-center gap-3 pb-3 mb-4 border-b ${
                      isSkyTheme ? "border-white/[0.07]" : "border-slate-800"
                    }`}
                  >
                    <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0 border border-rose-500/30">
                      <Trash2 className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold text-sm text-slate-100">تأكيد حذف مسار الترجمة</h3>
                      <p className="text-[11px] text-slate-400 truncate">
                        {trackToDelete.label} ({trackToDelete.cues.length} جملة)
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 mb-5 leading-relaxed">
                    هل تريد حذف مسار الترجمة/التفريغ هذا نهائياً؟ لا يمكن التراجع بعد الحذف.
                  </p>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        const id = trackToDelete.id;
                        setTrackToDelete(null);
                        executeDeleteSubtitleTrack(id);
                      }}
                      className="py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-lg shadow-rose-600/30 flex items-center justify-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>نعم، احذف</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrackToDelete(null)}
                      className={`py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer text-center ${
                        isSkyTheme
                          ? "bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white border border-white/[0.08]"
                          : "bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
                      }`}
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Right-Click Context Menu for Audio Stage Background Image (50%) */}
            {audioStageContextMenu && currentFile.type === "audio" && (
              <div
                data-ignore-stage-click="true"
                onMouseDown={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                style={{
                  left: Math.max(
                    12,
                    Math.min(
                      audioStageContextMenu.x,
                      (typeof window !== "undefined" ? window.innerWidth : 1000) - 240
                    )
                  ),
                  top: Math.max(
                    12,
                    Math.min(
                      audioStageContextMenu.y,
                      (typeof window !== "undefined" ? window.innerHeight : 800) - 130
                    )
                  ),
                }}
                className={`fixed z-[10050] min-w-[225px] backdrop-blur-md rounded-2xl p-1.5 shadow-2xl shadow-black/80 text-right select-none ${
                  isSkyTheme
                    ? "bg-[#1B1E24]/95 border border-white/[0.09]"
                    : "bg-slate-900/95 border border-slate-700/80"
                }`}
                dir="rtl"
              >
                <button
                  type="button"
                  onClick={() => {
                    setAudioStageContextMenu(null);
                    audioBgInputRef.current?.click();
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer ${
                    isSkyTheme ? "hover:bg-white/[0.07]" : "hover:bg-slate-800"
                  }`}
                >
                  <ImageIcon className={`w-4 h-4 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-emerald-400"}`} />
                  <span>{currentAudioBgUrl ? "تغيير صورة الخلفية" : "رفع صورة خلفية للموقف"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAudioStageContextMenu(null);
                    void handlePasteAudioBgFromClipboard();
                  }}
                  className={`w-full px-3 py-2 rounded-xl text-xs font-bold text-slate-100 flex items-center gap-2.5 transition-colors cursor-pointer mt-0.5 ${
                    isSkyTheme ? "hover:bg-white/[0.07]" : "hover:bg-slate-800"
                  }`}
                >
                  <ClipboardPaste className={`w-4 h-4 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-emerald-400"}`} />
                  <span>لصق صورة من الحافظة</span>
                </button>
                {currentAudioBgUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveAudioBg}
                    className="w-full px-3 py-2 rounded-xl text-xs font-bold text-rose-300 hover:bg-rose-950/60 flex items-center gap-2.5 transition-colors cursor-pointer mt-0.5"
                  >
                    <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>إزالة صورة الخلفية</span>
                  </button>
                )}
              </div>
            )}
            {/* Fullscreen-scoped Subtitle Style Overlay (mounted inside playerSectionRef so it appears above native fullscreen top layer) */}
            {isFullscreen && (
              <SubtitleStyleModal
                isOpen={showSubtitleStyleModal}
                onClose={() => setShowSubtitleStyleModal(false)}
                primaryStyle={primarySubStyle}
                secondaryStyle={secondarySubStyle}
                onUpdatePrimaryStyle={updatePrimarySubStyle}
                onUpdateSecondaryStyle={updateSecondarySubStyle}
                onUpdateBothStyles={updateBothSubStyles}
                fullscreenPrimaryStyle={primarySubStyleFs}
                fullscreenSecondaryStyle={secondarySubStyleFs}
                onUpdateFullscreenPrimaryStyle={updatePrimarySubStyleFs}
                onUpdateFullscreenSecondaryStyle={updateSecondarySubStyleFs}
                onUpdateFullscreenBothStyles={updateBothSubStylesFs}
                isFullscreenActive={true}
                isFullscreenOverlay={true}
                activeTrackLabel={activeTrack?.label}
                secondaryTrackLabel={secondaryTrack?.label}
                samplePrimaryText={currentCue?.text || getSamplePrimarySubtitleText()}
                sampleSecondaryText={currentSecondaryCue?.text || (currentCue ? secondaryCueMap.get(currentCue.id)?.text : null) || getSampleSecondarySubtitleText()}
                playerTheme={visualPlayerTheme}
              />
            )}
            {/* Fullscreen-scoped Left Slide-Over Instant Assistant (~1/3 width over video, inside playerSectionRef) */}
            <AnimatePresence>
              {isFullscreen && showFullscreenAssistant && (() => {
                const liveCue = currentCue || lastActiveOrPastCue || activeCues[0] || null;
                const getCueCharMeta = (c: SubtitleCue) => {
                  if (isCharactersHiddenForCurrentFile) return {};
                  const matched = c.characterId ? characterByIdMap.get(c.characterId) : undefined;
                  const characterName = matched?.name || c.characterName;
                  const characterGender = matched?.gender;
                  return {
                    ...(characterName ? { characterName } : {}),
                    ...(characterGender ? { characterGender } : {})
                  };
                };
                const getSecText = (c: SubtitleCue) => {
                  if (!secondaryCues || secondaryCues.length === 0) return "";
                  const match = secondaryCues.find(
                    (sc) => Math.abs(sc.startTime - c.startTime) < 0.5 || (sc.startTime <= c.endTime && sc.endTime >= c.startTime)
                  );
                  return match?.text || "";
                };
                const liveIdx = liveCue ? activeCues.findIndex((c) => c.id === liveCue.id) : -1;
                const prevCards = liveIdx > 0
                  ? activeCues.slice(Math.max(0, liveIdx - 20), liveIdx).map((c) => ({
                      id: `media_cue_${currentFile?.id || "temp"}_${c.id}`,
                      frontText: c.text,
                      backText: getSecText(c),
                      frontLang: activeTrack?.language || "de",
                      backLang: secondaryTrack?.language || "ar",
                      ...getCueCharMeta(c)
                    }))
                  : [];
                const nextCards = liveIdx >= 0
                  ? activeCues.slice(liveIdx + 1, Math.min(activeCues.length, liveIdx + 21)).map((c) => ({
                      id: `media_cue_${currentFile?.id || "temp"}_${c.id}`,
                      frontText: c.text,
                      backText: getSecText(c),
                      frontLang: activeTrack?.language || "de",
                      backLang: secondaryTrack?.language || "ar",
                      ...getCueCharMeta(c)
                    }))
                  : [];

                return (
                  <motion.aside
                    ref={fullscreenAssistantDrawerRef}
                    key="fullscreen-assistant-drawer"
                    initial={{ x: fullscreenChatSide === "right" ? "100%" : "-100%" }}
                    animate={{ x: 0 }}
                    exit={{ x: fullscreenChatSide === "right" ? "100%" : "-100%" }}
                    transition={{ type: "spring", stiffness: 360, damping: 36, mass: 0.9 }}
                    aria-label="المساعد الفوري"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                    onContextMenu={(e) => e.stopPropagation()}
                    onKeyDown={(e) => e.stopPropagation()}
                    className={`absolute top-0 bottom-0 z-[85] w-[min(92vw,380px)] sm:w-[34vw] lg:w-[33.333vw] min-w-[290px] max-w-[540px] flex flex-col overflow-hidden bg-[#121212]/80 backdrop-blur-2xl border-white/[0.12] pointer-events-auto ${
                      fullscreenChatSide === "right"
                        ? "right-0 border-l shadow-[-10px_0_40px_rgba(0,0,0,0.5)]"
                        : "left-0 border-r shadow-[10px_0_40px_rgba(0,0,0,0.5)]"
                    }`}
                  >
                    <ReviewChatModal
                      key={liveCue ? `fs_ws_${currentFile?.id || "temp"}_${liveCue.id}` : `fs_ws_free_${currentFile?.id || "temp"}`}
                      isOpen={true}
                      embedded={true}
                      isOverlayPanel={true}
                      showCloseButton={true}
                      fullscreenChatSide={fullscreenChatSide}
                      onChangeFullscreenChatSide={handleChangeFullscreenChatSide}
                      canPrevSentence={liveIdx > 0}
                      canNextSentence={liveIdx >= 0 && liveIdx < activeCues.length - 1}
                      onPrevSentence={() => {
                        if (liveIdx > 0) {
                          seekToCue(activeCues[liveIdx - 1], liveIdx - 1);
                        }
                      }}
                      onNextSentence={() => {
                        if (liveIdx >= 0 && liveIdx < activeCues.length - 1) {
                          seekToCue(activeCues[liveIdx + 1], liveIdx + 1);
                        }
                      }}
                      isFreeMode={!liveCue}
                      onClose={() => setShowFullscreenAssistant(false)}
                      card={
                        liveCue
                          ? {
                              id: `media_cue_${currentFile?.id || "temp"}_${liveCue.id}`,
                              frontText: liveCue.text,
                              backText: getSecText(liveCue),
                              frontLang: activeTrack?.language || "de",
                              backLang: secondaryTrack?.language || "ar",
                              ...getCueCharMeta(liveCue)
                            }
                          : {
                              id: `media_free_${currentFile?.id || "temp"}`,
                              frontText: "",
                              backText: "",
                              frontLang: activeTrack?.language || "de",
                              backLang: secondaryTrack?.language || "ar"
                            }
                      }
                      previousCards={prevCards}
                      nextCards={nextCards}
                      folderInfo={{
                        name: currentFile?.title || currentFile?.originalName || "ملف وسائط",
                        description: `مقطع ${currentFile?.type === "audio" ? "صوتي" : "فيديو"}`
                      }}
                      mediaContext={
                        liveCue
                          ? {
                              mediaId: currentFile?.id,
                              mediaTitle: currentFile?.title || currentFile?.originalName || "ملف وسائط",
                              originalName: currentFile?.originalName,
                              mediaType: currentFile?.type || "video",
                              duration: duration,
                              cueStartTime: liveCue.startTime,
                              cueEndTime: liveCue.endTime,
                              videoElementRef: currentFile?.type === "video" ? videoRef : undefined,
                              getPlaybackSnapshot: getShadowingPlaybackSnapshot,
                              onPlayMediaSegment: (start, end) => {
                                const targetEnd =
                                  typeof end === "number" && Number.isFinite(end) && end > start
                                    ? end
                                    : liveCue.endTime > start
                                    ? liveCue.endTime
                                    : undefined;
                                const lockPayload = {
                                  id: liveCue.id,
                                  idx: liveIdx,
                                  startTime: liveCue.startTime,
                                  endTime: liveCue.endTime,
                                  jumpedAt: Date.now()
                                };
                                lastJumpedCueRef.current = lockPayload;
                                setPinnedCueInfo(lockPayload);
                                lockSingleSentenceCue(liveCue.id);
                                handleSeek(start, true);
                                if (targetEnd !== undefined) {
                                  startSingleSentenceMonitor(targetEnd, start);
                                } else {
                                  singleSentencePlaybackEndRef.current = null;
                                  stopSingleSentenceMonitor();
                                }
                                smoothPlay();
                              },
                              onStopMediaSegment: handleStopShadowingSegment
                            }
                          : undefined
                      }
                      onPlayPronunciation={(text, lang) => {
                        speakClient(text, lang || activeTrack?.language || "de");
                      }}
                    />
                  </motion.aside>
                );
              })()}
            </AnimatePresence>
          </section>
        ) : (
          /* ======================================================== */
          /* MEDIA & AUDIO LIBRARY WORKSPACE                          */
          /* ======================================================== */
          <div className="w-full flex-1 flex flex-col min-h-0">
            {mediaWorkspaceTab === "books" && (
              <div className="w-full bg-white border-b border-slate-200/90 px-4 sm:px-6 py-2 flex items-center justify-between z-10 shrink-0 select-none">
                <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
                  <button
                    onClick={() => setMediaWorkspaceTab("media")}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer text-slate-500 hover:text-slate-900"
                  >
                    <Film className="w-3.5 h-3.5 text-blue-600" />
                    <span>مكتبة الصوت والوسائط</span>
                  </button>
                  <button
                    onClick={() => setMediaWorkspaceTab("books")}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer bg-white text-slate-900 shadow-xs"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-amber-600" />
                    <span>الكتب الرقمية التفاعلية</span>
                  </button>
                </div>

                {onBackToLibrary && (
                  <button
                    onClick={onBackToLibrary}
                    className="px-3 py-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <span>العودة للمكتبة</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {mediaWorkspaceTab === "books" ? (
              <BookReaderWorkspace
                onPlayMediaInStudio={handlePlayBookMediaInStudio}
                onBackToMediaExplorer={() => {
                  setActiveBookContext(null);
                  setMediaWorkspaceTab("media");
                }}
                initialBookId={activeBookContext?.bookId}
                initialPageIndex={activeBookContext?.pageIndex}
              />
            ) : (
              <MediaExplorerView
                files={files.filter((f) => !f.bookContext && !f.id.startsWith("book-media-"))}
                folders={folders}
                fileFolderMap={fileFolderMap}
                activeFolderId={activeFolderId}
                currentFile={currentFile}
                onBackToLibrary={onBackToLibrary}
                loading={loading}
                uploading={uploading}
                uploadProgress={uploadProgress}
                uploadingFolderName={uploadingFolderName}
                uploadingFileName={uploadingFileName}
                onSelectFolder={(id) => setActiveFolderId(id)}
                onSelectFile={(file, autoPlay) => {
                  if (file) {
                    handleSelectFile(file, autoPlay !== false);
                  }
                }}
                onOpenCreateFolder={handleOpenCreateFolderModal}
                onOpenEditFolder={handleOpenEditFolderModal}
                onDeleteFolder={handleDeleteFolder}
                onMoveFile={handleMoveFileToFolder}
                onBulkMove={handleBulkMoveFiles}
                onBulkDelete={handleBulkDeleteFiles}
                onDeleteFile={handleDeleteFile}
                onStartRename={handleStartRename}
                editingId={editingId}
                editTitleText={editTitleText}
                setEditTitleText={setEditTitleText}
                onSaveRename={handleSaveRename}
                onUploadClick={() => fileInputRef.current?.click()}
                onUploadFolderClick={() => folderInputRef.current?.click()}
                onOpenYouTubeDownload={() => {
                  setGradioInitialMode("youtube");
                  setShowGradioModal(true);
                }}
                onOpenGradioModal={() => {
                  setGradioInitialMode("current");
                  setShowGradioModal(true);
                }}
                onOpenGradioModalForFile={(file) => {
                  setCurrentFile(file);
                  setGradioInitialMode("current");
                  setShowGradioModal(true);
                }}
                onOpenSubtitleOptionsForFile={(file) => {
                  handleSelectFile(file, false);
                  setShowTranscriptPanel(true);
                  setSidePanelView("subtitles");
                }}
                onRefreshFiles={fetchMediaFiles}
                onToggleSidebar={onToggleSidebar}
              />
            )}
          </div>
        )}
      </div>


      {/* ======================================================== */}
      {/* MODAL: CREATE / EDIT FOLDER */}
      {/* ======================================================== */}
      {showFolderModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowFolderModal(false)}
        >
          <div
            className="bg-[#16181D] rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-white/[0.09] text-white animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#5EC6F2]/12 text-[#5EC6F2] flex items-center justify-center">
                  <FolderPlus className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-white text-sm">
                  {folderModalMode === "create" ? "مجلد جديد" : "تعديل المجلد"}
                </h3>
              </div>
              <button
                onClick={() => setShowFolderModal(false)}
                className="w-8 h-8 rounded-xl hover:bg-white/[0.06] text-[#9AA3AF] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="pt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#9AA3AF] mb-1.5">
                  اسم المجلد
                </label>
                <input
                  type="text"
                  placeholder="مثال: دروس المحادثة A2..."
                  value={folderNameInput}
                  onChange={(e) => setFolderNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSaveFolder();
                  }}
                  className="w-full text-sm px-3.5 py-2.5 bg-[#121316] border border-white/[0.1] rounded-xl text-white placeholder:text-[#6B7280] focus:outline-hidden focus:border-[#5EC6F2]"
                  autoFocus
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={handleSaveFolder}
                  disabled={!folderNameInput.trim()}
                  className="flex-1 py-2.5 bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D] rounded-xl text-xs font-bold transition-all disabled:opacity-40 cursor-pointer"
                >
                  {folderModalMode === "create" ? "إنشاء" : "حفظ"}
                </button>
                <button
                  onClick={() => setShowFolderModal(false)}
                  className="px-4 py-2.5 bg-white/[0.06] hover:bg-white/[0.1] text-[#D1D5DB] rounded-xl text-xs font-semibold transition-all cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: MOVE FILE TO FOLDER */}
      {/* ======================================================== */}
      {movingFile && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setMovingFile(null)}
        >
          <div
            className="bg-[#16181D] rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-white/[0.09] text-white animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.07]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-[#5EC6F2]/12 text-[#5EC6F2] flex items-center justify-center shrink-0">
                  <FolderInput className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-white text-xs truncate">
                    نقل: {movingFile.title}
                  </h3>
                  <p className="text-[11px] text-[#9AA3AF]">اختر المجلد المراد النقل إليه</p>
                </div>
              </div>
              <button
                onClick={() => setMovingFile(null)}
                className="w-8 h-8 rounded-xl hover:bg-white/[0.06] text-[#9AA3AF] hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-3 space-y-1 max-h-60 overflow-y-auto">
              <button
                onClick={() => handleMoveFileToFolder(movingFile.id, null)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  !fileFolderMap[movingFile.id]
                    ? "bg-[#5EC6F2]/15 text-[#5EC6F2]"
                    : "hover:bg-white/[0.05] text-[#D1D5DB]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Music className="w-4 h-4 opacity-80" />
                  <span>المجلد الرئيسي</span>
                </div>
                {!fileFolderMap[movingFile.id] && <Check className="w-4 h-4 text-[#5EC6F2]" />}
              </button>

              {folders.map((folder) => {
                const isSelected = fileFolderMap[movingFile.id] === folder.id;
                return (
                  <button
                    key={folder.id}
                    onClick={() => handleMoveFileToFolder(movingFile.id, folder.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[#5EC6F2]/15 text-[#5EC6F2]"
                        : "hover:bg-white/[0.05] text-[#D1D5DB]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Folder className="w-4 h-4 shrink-0 text-[#9AA3AF]" />
                      <span className="truncate">{getFolderPathName(folder)}</span>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[#5EC6F2] shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-white/[0.07] flex items-center justify-between">
              <button
                onClick={() => {
                  setMovingFile(null);
                  handleOpenCreateFolderModal();
                }}
                className="text-xs text-[#5EC6F2] font-semibold hover:underline cursor-pointer"
              >
                + مجلد جديد
              </button>
              <button
                onClick={() => setMovingFile(null)}
                className="px-4 py-2 bg-white/[0.06] hover:bg-white/[0.1] text-[#D1D5DB] rounded-xl text-xs font-semibold transition-all cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: SUBTITLE UPLOADER & AI GENERATOR */}
      {/* ======================================================== */}
      {showSubtitleUploadModal && currentFile && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={`rounded-3xl max-w-lg w-full p-6 shadow-2xl animate-scaleUp ${
              isSkyTheme
                ? `${isSkyMinimal ? "bg-[#121316]" : "bg-[#14171C]"} border border-white/[0.08] text-white`
                : "bg-white border border-slate-200 text-slate-900"
            }`}
          >
            <div
              className={`flex items-center justify-between pb-4 border-b ${
                isSkyTheme ? "border-white/[0.07]" : "border-slate-100"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    isSkyTheme
                      ? "bg-[#5EC6F2]/15 text-[#5EC6F2] border border-[#5EC6F2]/25"
                      : "bg-indigo-100 text-indigo-600"
                  }`}
                >
                  <Subtitles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-black text-base ${isSkyTheme ? "text-white" : "text-slate-900"}`}>
                    إضافة ترجمة للمقطع
                  </h3>
                  <p className={`text-xs truncate max-w-[200px] sm:max-w-[260px] ${isSkyTheme ? "text-[#9AA3AF]" : "text-slate-500"}`}>
                    {currentFile.title}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openStyleInSidebar("upload")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                    isSkyTheme
                      ? "bg-[#5EC6F2]/12 hover:bg-[#5EC6F2]/22 text-[#7DD3FC] border border-[#5EC6F2]/25"
                      : "bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200"
                  }`}
                  title="تخصيص ألوان وخطوط ومواقع الترجمة في اللوحة الجانبية"
                >
                  <Palette className="w-3.5 h-3.5" />
                  <span>تخصيص الستايل</span>
                </button>

                <button
                  onClick={() => setShowSubtitleUploadModal(false)}
                  className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                    isSkyTheme
                      ? "hover:bg-white/[0.07] text-[#9AA3AF] hover:text-white"
                      : "hover:bg-slate-100 text-slate-400 hover:text-slate-600"
                  }`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Mode Switcher Tabs */}
            <div
              className={`grid grid-cols-4 gap-1 p-1 rounded-2xl text-[11px] font-bold my-4 ${
                isSkyTheme ? "bg-[#101215] border border-white/[0.06]" : "bg-slate-100"
              }`}
            >
              <button
                onClick={() => {
                  setShowSubtitleUploadModal(false);
                  setGradioInitialMode(currentFile ? "current" : "upload");
                  setShowGradioModal(true);
                }}
                className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1 shadow-xs cursor-pointer ${
                  isSkyTheme
                    ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D] font-black"
                    : "bg-gradient-to-r from-amber-500 to-indigo-600 text-white"
                }`}
              >
                <Mic className="w-3 h-3" />
                <span>Gradio 🇩🇪</span>
              </button>
              <button
                onClick={() => setSubtitleUploadMode("file")}
                className={`py-2 rounded-xl transition-all cursor-pointer ${
                  subtitleUploadMode === "file"
                    ? isSkyTheme
                      ? "bg-[#181B20] text-white border border-white/[0.08]"
                      : "bg-white text-slate-900 shadow-xs"
                    : isSkyTheme
                    ? "text-[#9AA3AF] hover:text-white"
                    : "text-slate-600"
                }`}
              >
                ملف SRT 📁
              </button>
              <button
                onClick={() => setSubtitleUploadMode("paste")}
                className={`py-2 rounded-xl transition-all cursor-pointer ${
                  subtitleUploadMode === "paste"
                    ? isSkyTheme
                      ? "bg-[#181B20] text-white border border-white/[0.08]"
                      : "bg-white text-slate-900 shadow-xs"
                    : isSkyTheme
                    ? "text-[#9AA3AF] hover:text-white"
                    : "text-slate-600"
                }`}
              >
                لصق نص ✍️
              </button>
              <button
                onClick={() => setSubtitleUploadMode("ai")}
                className={`py-2 rounded-xl transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  subtitleUploadMode === "ai"
                    ? isSkyTheme
                      ? "bg-[#181B20] text-[#5EC6F2] border border-[#5EC6F2]/30"
                      : "bg-white text-indigo-600 shadow-xs"
                    : isSkyTheme
                    ? "text-[#9AA3AF] hover:text-white"
                    : "text-slate-600"
                }`}
              >
                <Sparkles className={`w-3 h-3 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-500"}`} />
                <span>AI Gemini</span>
              </button>
            </div>

            {/* TAB 1: FILE UPLOAD */}
            {subtitleUploadMode === "file" && (
              <div className="space-y-4">
                <div
                  onClick={() => subtitleFileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-colors ${
                    isSkyTheme
                      ? "border-[#5EC6F2]/30 hover:border-[#5EC6F2] bg-[#181B20] hover:bg-[#5EC6F2]/[0.06]"
                      : "border-indigo-200 hover:border-indigo-500 bg-indigo-50/40 hover:bg-indigo-50"
                  }`}
                >
                  <Subtitles className={`w-10 h-10 mx-auto mb-2 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-500"}`} />
                  <p className={`font-bold text-sm ${isSkyTheme ? "text-white" : "text-slate-800"}`}>
                    اضغط هنا لاختيار ملف ترجمة من جهازك
                  </p>
                  <p className={`text-xs mt-1 ${isSkyTheme ? "text-[#9AA3AF]" : "text-slate-500"}`}>
                    يدعم ملفات .SRT, .VTT, .SBV, .TXT
                  </p>
                </div>
              </div>
            )}

            {/* TAB 2: PASTE / MANUAL SRT TEXT */}
            {subtitleUploadMode === "paste" && (
              <div className="space-y-3">
                <div>
                  <label className={`block text-xs font-bold mb-1 ${isSkyTheme ? "text-slate-300" : "text-slate-700"}`}>
                    اسم مسار الترجمة:
                  </label>
                  <input
                    type="text"
                    placeholder={`تلقائي بالبروتوكول: ${formatSubtitleTrackProtocol("UPL", "de")}`}
                    value={subtitleTrackLabel}
                    onChange={(e) => setSubtitleTrackLabel(e.target.value)}
                    className={`w-full text-xs p-2.5 rounded-xl focus:outline-hidden ${
                      isSkyTheme
                        ? "bg-[#101215] border border-white/[0.1] text-white placeholder-slate-500 focus:border-[#5EC6F2]"
                        : "border border-slate-200 focus:border-indigo-500"
                    }`}
                  />
                </div>

                <div>
                  <label className={`block text-xs font-bold mb-1 ${isSkyTheme ? "text-slate-300" : "text-slate-700"}`}>
                    محتوى ملف الترجمة (تنسيق SRT / VTT أو مقاطع زمنية):
                  </label>
                  <textarea
                    rows={7}
                    placeholder={`1\n00:00:01,000 --> 00:00:04,500\nمرحباً بكم في هذا المقطع التعليمي.\n\n2\n00:00:05,000 --> 00:00:08,200\nسنتعلم اليوم كيفية نطق هذه الكلمات.`}
                    value={pastedSubtitleText}
                    onChange={(e) => setPastedSubtitleText(e.target.value)}
                    className={`w-full text-xs font-mono p-3 rounded-xl focus:outline-hidden resize-none ${
                      isSkyTheme
                        ? "bg-[#101215] border border-white/[0.1] text-white placeholder-slate-500 focus:border-[#5EC6F2]"
                        : "border border-slate-200 focus:border-indigo-500"
                    }`}
                  />
                </div>

                <button
                  onClick={handleSavePastedSubtitles}
                  disabled={!pastedSubtitleText.trim()}
                  className={`w-full py-2.5 rounded-xl font-bold text-xs transition-all disabled:opacity-50 cursor-pointer ${
                    isSkyTheme
                      ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                      : "bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-600/20"
                  }`}
                >
                  حفظ الترجمة وتطبيقها 💾
                </button>
              </div>
            )}

            {/* TAB 3: AI GEMINI GENERATOR */}
            {subtitleUploadMode === "ai" && (
              <div className="space-y-3">
                <div
                  className={`p-3 rounded-xl text-xs leading-relaxed border ${
                    isSkyTheme
                      ? "bg-[#181B20] border-[#5EC6F2]/25 text-[#7DD3FC]"
                      : "bg-indigo-50 border-indigo-100 text-indigo-900"
                  }`}
                >
                  يقوم الذكاء الاصطناعي بتوليد مقاطع ترجمة زمنية متزامنة (SRT Cues) بدقة للمقطع بناءً على محتواه وملاحظاتك!
                </div>

                <div>
                  <label className={`block text-xs font-bold mb-1 flex items-center justify-between ${isSkyTheme ? "text-slate-300" : "text-slate-700"}`}>
                    <span className="flex items-center gap-1">
                      <Bot className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-600"}`} />
                      <span>نموذج الذكاء الاصطناعي (AI Model):</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${
                        isSkyTheme
                          ? "text-[#5EC6F2] bg-[#101215] border-[#5EC6F2]/30"
                          : "text-indigo-600 bg-indigo-50 border-indigo-200"
                      }`}
                    >
                      {selectedAiModel}
                    </span>
                  </label>
                  <select
                    value={selectedAiModel}
                    onChange={(e) => handleSelectAiModel(e.target.value)}
                    className={`w-full text-xs p-2.5 rounded-xl focus:outline-hidden ${
                      isSkyTheme
                        ? "bg-[#101215] border border-white/[0.1] text-white focus:border-[#5EC6F2]"
                        : "border border-slate-200 bg-white focus:border-indigo-500"
                    }`}
                  >
                    <optgroup label="⚡ نماذج فائقة وموصى بها" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>
                      {ALL_AVAILABLE_MODELS.filter(m => !m.group || m.group === "general").map((m) => (
                        <option key={m.key} value={m.key} className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>
                          {m.name} - ({m.desc})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="🚀 نماذج الحصة اليومية العالية (500 RPD)" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>
                      {ALL_AVAILABLE_MODELS.filter(m => m.group === "high_quota").map((m) => (
                        <option key={m.key} value={m.key} className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>
                          {m.name} - ({m.desc})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className={`block text-xs font-bold mb-1 ${isSkyTheme ? "text-slate-300" : "text-slate-700"}`}>
                    لغة الترجمة المطلوبة:
                  </label>
                  <select
                    value={aiSubtitleLang}
                    onChange={(e) => setAiSubtitleLang(e.target.value)}
                    className={`w-full text-xs p-2.5 rounded-xl focus:outline-hidden ${
                      isSkyTheme
                        ? "bg-[#101215] border border-white/[0.1] text-white focus:border-[#5EC6F2]"
                        : "border border-slate-200 bg-white"
                    }`}
                  >
                    <option value="ar" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>العربية (Arabic)</option>
                    <option value="en" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>الإنجليزية (English)</option>
                    <option value="fr" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>الفرنسية (Français)</option>
                    <option value="de" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>الألمانية (Deutsch)</option>
                    <option value="es" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>الإسبانية (Español)</option>
                    <option value="tr" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>التركية (Türkçe)</option>
                  </select>
                </div>

                <div>
                  <label className={`block text-xs font-bold mb-1 ${isSkyTheme ? "text-slate-300" : "text-slate-700"}`}>
                    ملاحظات أو نص مساعد (اختياري):
                  </label>
                  <textarea
                    rows={3}
                    placeholder="يمكنك تزويد موضوع المقطع أو النص الكامل لتوليد التوقيتات بدقة..."
                    value={aiPromptHint}
                    onChange={(e) => setAiPromptHint(e.target.value)}
                    className={`w-full text-xs p-2.5 rounded-xl focus:outline-hidden resize-none ${
                      isSkyTheme
                        ? "bg-[#101215] border border-white/[0.1] text-white placeholder-slate-500 focus:border-[#5EC6F2]"
                        : "border border-slate-200 focus:border-indigo-500"
                    }`}
                  />
                </div>

                <button
                  onClick={handleGenerateAiSubtitles}
                  disabled={isAiGenerating}
                  className={`w-full py-2.5 rounded-xl font-bold text-xs transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer ${
                    isSkyTheme
                      ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                      : "bg-linear-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white shadow-md shadow-indigo-600/20"
                  }`}
                >
                  {isAiGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري توليد الترجمة الزمنية بالذكاء الاصطناعي...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>توليد الترجمة الذكية الآن ⚡</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: GEMINI SUBTITLE TRANSLATION (DUAL SUBTITLES) */}
      {/* ======================================================== */}
      {showTranslateModal && activeTrack && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            className={`rounded-3xl max-w-lg w-full max-h-[calc(var(--app-vh)*90)] overflow-y-auto p-6 shadow-2xl text-white animate-scaleUp ${
              isSkyTheme
                ? `${isSkyMinimal ? "bg-[#121316]" : "bg-[#14171C]"} border border-white/[0.08]`
                : "bg-slate-900 border border-slate-700"
            }`}
          >
            <div
              className={`flex items-center justify-between pb-3 mb-4 border-b ${
                isSkyTheme ? "border-white/[0.07]" : "border-slate-800"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shadow-md ${
                    isSkyTheme
                      ? "bg-[#5EC6F2]/15 text-[#5EC6F2] border border-[#5EC6F2]/30"
                      : "bg-linear-to-tr from-emerald-600 to-teal-600 text-white"
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-white text-sm">ترجمة مسار الترجمة بالذكاء الاصطناعي (Gemini)</h3>
                  <p className={`text-[11px] ${isSkyTheme ? "text-[#9AA3AF]" : "text-slate-400"}`}>
                    لإنشاء ترجمة مزدوجة (ألماني + عربي) بالتوقيت الدقيق
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowTranslateModal(false)}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isSkyTheme ? "text-[#9AA3AF] hover:text-white hover:bg-white/[0.07]" : "text-slate-400 hover:text-white"
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div
                className={`p-3 rounded-2xl border space-y-1 ${
                  isSkyTheme ? "bg-[#181B20] border-white/[0.07]" : "bg-slate-800/80 border-slate-700"
                }`}
              >
                <p className={`text-xs ${isSkyTheme ? "text-[#9AA3AF]" : "text-slate-400"}`}>المسار المصدر المختار للترجمة:</p>
                <p className="text-sm font-bold text-white flex items-center gap-2">
                  <Subtitles className={`w-4 h-4 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-400"}`} />
                  <span>{activeTrack.label}</span>
                  <span className="text-[11px] text-slate-400">({activeTrack.cues.length} مقطع زمني)</span>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Bot className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-emerald-400"}`} />
                    <span>نموذج الذكاء الاصطناعي (AI Model):</span>
                  </span>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${
                      isSkyTheme
                        ? "text-[#5EC6F2] bg-[#101215] border-[#5EC6F2]/30"
                        : "text-emerald-400 bg-emerald-950/80 border-emerald-500/30"
                    }`}
                  >
                    {selectedAiModel}
                  </span>
                </label>
                <select
                  value={selectedAiModel}
                  onChange={(e) => handleSelectAiModel(e.target.value)}
                  className={`w-full rounded-xl p-2.5 text-xs text-white focus:outline-hidden border ${
                    isSkyTheme
                      ? "bg-[#101215] border-white/[0.1] focus:border-[#5EC6F2]"
                      : "bg-slate-800 border-slate-700 focus:border-emerald-500"
                  }`}
                >
                  <optgroup label="⚡ نماذج فائقة وموصى بها (Gemini / Groq)" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>
                    {ALL_AVAILABLE_MODELS.filter(m => !m.group || m.group === "general").map((m) => (
                      <option key={m.key} value={m.key} className={isSkyTheme ? "bg-[#14171C] text-white" : "bg-slate-900 text-white"}>
                        {m.name} - ({m.desc})
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="🚀 نماذج الحصة اليومية العالية (500 RPD)" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>
                    {ALL_AVAILABLE_MODELS.filter(m => m.group === "high_quota").map((m) => (
                      <option key={m.key} value={m.key} className={isSkyTheme ? "bg-[#14171C] text-white" : "bg-slate-900 text-white"}>
                        {m.name} - ({m.desc})
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  اختر لغة الترجمة الهدف:
                </label>
                <select
                  value={translateTargetLang}
                  onChange={(e) => setTranslateTargetLang(e.target.value)}
                  className={`w-full rounded-xl p-2.5 text-xs text-white focus:outline-hidden border ${
                    isSkyTheme
                      ? "bg-[#101215] border-white/[0.1] focus:border-[#5EC6F2]"
                      : "bg-slate-800 border-slate-700 focus:border-emerald-500"
                  }`}
                >
                  <option value="ar" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>🇸🇦 العربية (Arabic) - موصى بها للترجمة المزدوجة</option>
                  <option value="en" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>🇬🇧 الإنجليزية (English)</option>
                  <option value="de" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>🇩🇪 الألمانية (German)</option>
                  <option value="fr" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>🇫🇷 الفرنسية (French)</option>
                  <option value="es" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>🇪🇸 الإسبانية (Spanish)</option>
                  <option value="tr" className={isSkyTheme ? "bg-[#14171C] text-white" : ""}>🇹🇷 التركية (Turkish)</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-300">
                    برومبت / تعليمات إضافية للترجمة (اختياري):
                  </label>
                  {translateCustomPrompt.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTranslateCustomPrompt("");
                        if (typeof window !== "undefined") {
                          localStorage.removeItem("media_translate_custom_prompt");
                        }
                      }}
                      className="text-[11px] font-bold text-slate-400 hover:text-rose-300 transition-colors cursor-pointer"
                    >
                      مسح
                    </button>
                  )}
                </div>
                <textarea
                  rows={3}
                  maxLength={1500}
                  value={translateCustomPrompt}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTranslateCustomPrompt(val);
                    if (typeof window !== "undefined") {
                      if (val.trim()) localStorage.setItem("media_translate_custom_prompt", val);
                      else localStorage.removeItem("media_translate_custom_prompt");
                    }
                  }}
                  placeholder="مثال: ترجم بأسلوب مبسط ومناسب للمبتدئين، أو باللهجة العراقية، أو أضف شرحاً مختصراً للمصطلحات الصعبة..."
                  className={`w-full rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-hidden resize-y leading-relaxed border ${
                    isSkyTheme
                      ? "bg-[#101215] border-white/[0.1] focus:border-[#5EC6F2]"
                      : "bg-slate-800 border-slate-700 focus:border-emerald-500"
                  }`}
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  اتركه فارغاً للترجمة القياسية التلقائية، أو اكتب توجيهاً إضافياً يتحكم بأسلوب الترجمة دون التأثير على التوقيت.
                </p>
              </div>

              <div
                className={`rounded-2xl p-3.5 text-xs space-y-1 border ${
                  isSkyTheme
                    ? "bg-[#181B20] border-[#5EC6F2]/25 text-[#7DD3FC]"
                    : "bg-emerald-950/40 border-emerald-500/30 text-emerald-200"
                }`}
              >
                <p className="font-bold flex items-center gap-1.5">
                  <Split className={`w-4 h-4 ${isSkyTheme ? "text-[#5EC6F2]" : "text-emerald-400"}`} />
                  <span>ميزة الترجمة المزدوجة التلقائية:</span>
                </p>
                <p className={`text-[11px] leading-relaxed ${isSkyTheme ? "text-[#9AA3AF]" : "text-emerald-300/80"}`}>
                  سيقوم مودل Gemini بترجمة جميع مقاطع التوقيت مع المحافظة على التزامن بالمللي ثانية، وسيقوم المشغل تلقائياً بعرض النصين معاً (الأصلي الألماني والترجمة العربية تحت بعض).
                </p>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={() => handleTranslateTrackWithGemini(translateTargetLang)}
                  disabled={isTranslatingTrack}
                  className={`flex-1 py-2.5 font-black text-xs rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer ${
                    isSkyTheme
                      ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                      : "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white"
                  }`}
                >
                  {isTranslatingTrack ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري الترجمة عبر Gemini...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>بدء الترجمة وحفظ المسار ⚡</span>
                    </>
                  )}
                </button>
                <button
                  onClick={() => setShowTranslateModal(false)}
                  disabled={isTranslatingTrack}
                  className={`px-4 py-2.5 font-bold text-xs rounded-xl transition-colors cursor-pointer ${
                    isSkyTheme
                      ? "bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 border border-white/[0.08]"
                      : "bg-slate-800 hover:bg-slate-700 text-slate-300"
                  }`}
                >
                  إلغاء
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: LOCAL GRADIO SPEECH-TO-TEXT GERMAN & YOUTUBE SERVER */}
      {/* ======================================================== */}
      <GradioTranscriberModal
        isOpen={showGradioModal}
        onClose={() => setShowGradioModal(false)}
        onReopen={() => setShowGradioModal(true)}
        currentFile={currentFile}
        initialMode={gradioInitialMode}
        onOpenStyleModal={() => openStyleInSidebar("gradio")}
        onVideoDownloaded={async (newFile, _rawSrt, cues) => {
          await fetchMediaFiles();
          handleSelectFile(newFile, true);
          if (cues && cues.length > 0) {
            setShowGradioModal(false);
            triggerHud("تم حفظ وتشغيل الفيديو بنجاح", "⚡");
          } else {
            triggerHud("تم فتح الفيديو — جاري إكمال التفريغ", "🎬");
          }
        }}
        onSubtitlesGenerated={async (trackLabel, cues, rawSrt, targetSlot = "primary", targetFileId) => {
          const resolvedId = targetFileId || currentFile?.id;
          if (resolvedId) {
            const isPrimary = targetSlot === "primary";
            await saveSubtitleTrackToServer(
              resolvedId,
              trackLabel,
              cues,
              "transcribe",
              undefined,
              { asPrimary: isPrimary, language: "de" }
            );
            setShowGradioModal(false);
            triggerHud(
              isPrimary ? "تم تعيين التفريغ الصوتي الألماني كمسار أساسي 🇩🇪" : "تم تعيين التفريغ الصوتي كمسار ثانوي",
              "✓"
            );
          }
        }}
      />

      {/* ======================================================== */}
      {/* MODAL: SUBTITLE OPTIONS & MANAGEMENT HUB */}
      {/* ======================================================== */}
      <SubtitleOptionsModal
        isOpen={showSubtitleOptionsModal}
        onClose={() => setShowSubtitleOptionsModal(false)}
        currentFile={currentFile}
        activeTrackId={activeTrackId}
        secondaryTrackId={secondaryTrackId}
        showDualSubtitles={showDualSubtitles}
        showSubtitlesOverlay={showSubtitlesOverlay}
        onToggleSubtitlesOverlay={handleToggleSubtitlesOverlay}
        onSelectPrimaryTrack={handleSelectPrimaryTrack}
        onSelectSecondaryTrack={handleSelectSecondaryTrack}
        onSwapTracks={handleSwapTracks}
        onToggleDualSubtitles={handleToggleDualSubtitles}
        onDeleteTrack={(trackId) => handleDeleteSubtitleTrack(trackId)}
        onOpenUploadModal={() => setShowSubtitleUploadModal(true)}
        onOpenGradioModal={() => {
          setGradioInitialMode(currentFile ? "current" : "upload");
          setShowGradioModal(true);
        }}
        onOpenTranslateModal={() => setShowTranslateModal(true)}
        onOpenCharacterClassifierModal={() => setShowCharacterClassifierModal(true)}
        onOpenStyleModal={() => openStyleInSidebar("options")}
        onDownloadSubtitles={handleDownloadSubtitles}
        onCopyTranscript={handleCopyTranscript}
        isCopiedTranscript={copiedTranscript}
        selectedAiModel={selectedAiModel}
        onSelectAiModel={handleSelectAiModel}
        playerTheme={visualPlayerTheme}
      />

      {/* ======================================================== */}
      {/* MODAL: AI MEDIA SENTENCE & CONTEXT DIALOGUE CHAT MODAL  */}
      {/* ======================================================== */}
      {!isSkyWorkspace && isSentenceChatOpen && chatTargetCue && (() => {
        const getCueCharMeta = (c: SubtitleCue) => {
          if (isCharactersHiddenForCurrentFile) return {};
          const matched = c.characterId ? characterByIdMap.get(c.characterId) : undefined;
          const characterName = matched?.name || c.characterName;
          const characterGender = matched?.gender;
          return {
            ...(characterName ? { characterName } : {}),
            ...(characterGender ? { characterGender } : {})
          };
        };
        return (
        <ReviewChatModal
          isOpen={isSentenceChatOpen}
          onClose={() => {
            if (singleSentencePlaybackEndRef.current !== null) {
              handleStopShadowingSegment();
            }
            setIsSentenceChatOpen(false);
            setChatTargetCue(null);
          }}
          card={{
            id: `media_cue_${currentFile?.id || 'temp'}_${chatTargetCue.id}`,
            frontText: chatTargetCue.text,
            backText: chatTargetCue.secondaryText || "",
            frontLang: activeTrack?.language || "de",
            backLang: secondaryTrack?.language || "ar",
            ...getCueCharMeta(chatTargetCue)
          }}
          previousCards={chatPreviousCues.map((c) => ({
            id: `media_cue_${currentFile?.id || 'temp'}_${c.id}`,
            frontText: c.text,
            backText: c.secondaryText || "",
            frontLang: activeTrack?.language || "de",
            backLang: secondaryTrack?.language || "ar",
            ...getCueCharMeta(c)
          }))}
          nextCards={chatNextCues.map((c) => ({
            id: `media_cue_${currentFile?.id || 'temp'}_${c.id}`,
            frontText: c.text,
            backText: c.secondaryText || "",
            frontLang: activeTrack?.language || "de",
            backLang: secondaryTrack?.language || "ar",
            ...getCueCharMeta(c)
          }))}
          folderInfo={{
            name: currentFile?.title || currentFile?.originalName || "ملف وسائط",
            description: `مقطع ${currentFile?.type === "audio" ? "صوتي" : "فيديو"}`
          }}
          mediaContext={{
            mediaId: currentFile?.id,
            mediaTitle: currentFile?.title || currentFile?.originalName || "ملف وسائط",
            originalName: currentFile?.originalName,
            mediaType: currentFile?.type || "video",
            duration: duration,
            cueStartTime: chatTargetCue.startTime,
            cueEndTime: chatTargetCue.endTime,
            videoElementRef: currentFile?.type === "video" ? videoRef : undefined,
            getPlaybackSnapshot: getShadowingPlaybackSnapshot,
            onPlayMediaSegment: (start, end) => {
              const targetEnd =
                typeof end === "number" && Number.isFinite(end) && end > start
                  ? end
                  : chatTargetCue.endTime > start
                    ? chatTargetCue.endTime
                    : undefined;
              lockSingleSentenceCue(chatTargetCue.id);
              handleSeek(start, true);
              if (targetEnd !== undefined) {
                startSingleSentenceMonitor(targetEnd, start);
              } else {
                singleSentencePlaybackEndRef.current = null;
                stopSingleSentenceMonitor();
              }
              smoothPlay();
            },
            onStopMediaSegment: handleStopShadowingSegment
          }}
          onPlayPronunciation={(text, lang) => {
            speakClient(text, lang || activeTrack?.language || "de");
          }}
        />
        );
      })()}

      {/* ======================================================== */}
      {/* MODAL: SHADOWING & PRONUNCIATION STUDIO (STANDARD PRACTICE) */}
      {/* ======================================================== */}
      {isShadowingStudioOpen && shadowingTargetCue && (
        <ShadowingStudioModal
          isOpen={isShadowingStudioOpen}
          onClose={() => {
            setIsShadowingStudioOpen(false);
            setShadowingTargetCue(null);
            handleStopShadowingSegment();
          }}
          cue={shadowingTargetCue}
          allCues={activeCues}
          currentCueIndex={Math.max(0, activeCues.findIndex((c) => c.id === shadowingTargetCue.id))}
          onSelectCue={handleSelectShadowingCue}
          primaryLanguage={activeTrack?.language || "de"}
          secondaryLanguage={secondaryTrack?.language || "ar"}
          onPlayOriginalSegment={handlePlayShadowingSegment}
          onStopOriginalSegment={handleStopShadowingSegment}
          isPlayingOriginal={isPlaying}
          currentTime={currentTime}
          getCurrentTime={getShadowingCurrentTime}
          getPlaybackSnapshot={getShadowingPlaybackSnapshot}
          mediaUrl={currentFile?.url}
          onSplitCue={(targetCue) => {
            handleStopShadowingSegment();
            setCueToSplit(targetCue);
          }}
          playerTheme={visualPlayerTheme}
        />
      )}

      {/* ======================================================== */}
      {/* MODAL: CUE SPLIT STUDIO (SPLIT LONG SENTENCE INTO 2+ PARTS) */}
      {/* ======================================================== */}
      {cueToSplit && (
        <CueSplitModal
          cue={cueToSplit}
          mediaUrl={currentFile?.url}
          activeTrackLabel={activeTrack?.label || "الترجمة"}
          secondaryTrackLabel={secondaryTrack && secondaryTrack.id !== activeTrackId ? secondaryTrack.label : undefined}
          initialSyncSecondary={Boolean(secondaryTrack && secondaryTrack.id !== activeTrackId)}
          isPlaying={isPlaying}
          getPlaybackSnapshot={getShadowingPlaybackSnapshot}
          onPlaySegment={(start, end) => handlePlayShadowingSegment(start, end, 1.0)}
          onStopSegment={handleStopShadowingSegment}
          onSaveSplit={handleSaveSplitCues}
          onClose={() => {
            handleStopShadowingSegment();
            setCueToSplit(null);
          }}
          playerTheme={visualPlayerTheme}
        />
      )}

      {/* ======================================================== */}
      {/* MODAL: SUBTITLE STYLE CUSTOMIZATION MODAL (Rendered inside playerSectionRef when fullscreen) */}
      {/* ======================================================== */}
      {!isFullscreen && (
        <SubtitleStyleModal
          isOpen={showSubtitleStyleModal}
          onClose={() => setShowSubtitleStyleModal(false)}
          primaryStyle={primarySubStyle}
          secondaryStyle={secondarySubStyle}
          onUpdatePrimaryStyle={updatePrimarySubStyle}
          onUpdateSecondaryStyle={updateSecondarySubStyle}
          onUpdateBothStyles={updateBothSubStyles}
          fullscreenPrimaryStyle={primarySubStyleFs}
          fullscreenSecondaryStyle={secondarySubStyleFs}
          onUpdateFullscreenPrimaryStyle={updatePrimarySubStyleFs}
          onUpdateFullscreenSecondaryStyle={updateSecondarySubStyleFs}
          onUpdateFullscreenBothStyles={updateBothSubStylesFs}
          isFullscreenActive={false}
          isFullscreenOverlay={false}
          activeTrackLabel={activeTrack?.label}
          secondaryTrackLabel={secondaryTrack?.label}
          samplePrimaryText={currentCue?.text || getSamplePrimarySubtitleText()}
          sampleSecondaryText={currentSecondaryCue?.text || (currentCue ? secondaryCueMap.get(currentCue.id)?.text : null) || getSampleSecondarySubtitleText()}
          playerTheme={visualPlayerTheme}
        />
      )}

      {/* ======================================================== */}
      {/* MODAL: AUDIO & MEDIA PLAYER FULL THEME SETTINGS */}
      {/* ======================================================== */}
      {showPlayerThemeModal && (
        <div
          className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          dir="rtl"
          onClick={() => setShowPlayerThemeModal(false)}
        >
          <div
            className={`w-full max-w-md border border-white/[0.1] rounded-3xl shadow-2xl overflow-hidden text-white ${
              isSkyMinimal ? "bg-[#121316]" : "bg-[#14171C]"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-white/[0.08] bg-[#181B20] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Settings className="w-4 h-4 text-[#5EC6F2]" />
                <div>
                  <h3 className="text-sm font-bold text-white">إعدادات ثيم ومظهر المشغل</h3>
                  <p className="text-[11px] text-[#9AA3AF]">اختر التصميم الأنظف للفيديو والصوتيات والنوافذ التابعة أو ابقَ على الكلاسيكي</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPlayerThemeModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-2.5">
              {(
                [
                  {
                    id: "classic",
                    title: "الكلاسيكي (الحالي)",
                    desc: "التصميم الافتراضي المعتاد مع أزراره وإطاراته الحالية",
                    bg: "bg-slate-900",
                    accent: "bg-indigo-500",
                    card: "bg-slate-800 border-slate-700"
                  },
                  {
                    id: "sky_studio",
                    title: "فحمي سماوي (استوديو ناعم)",
                    desc: "فحمي أنيق، زر تشغيل سماوي، وبطاقة نص الحوار المرتبة",
                    bg: "bg-[#101215]",
                    accent: "bg-[#5EC6F2]",
                    card: "bg-[#181B20] border-white/10"
                  },
                  {
                    id: "sky_minimal",
                    title: "فحمي صافي (نظيف وبسيط)",
                    desc: "خلفية صافية هادئة بدون إطارات أو فواصل زائدة لتركيز كامل",
                    bg: "bg-[#121316]",
                    accent: "bg-[#5EC6F2]",
                    card: "bg-[#121316] border-transparent"
                  },
                  {
                    id: "sky_workspace",
                    title: "فحمي متكامل (ثلاثي مترابط)",
                    desc: "نفس الهدوء الصافي مع فتح الفيديو والجمل والمساعد اللغوي معاً ومترابطين",
                    bg: "bg-[#121316]",
                    accent: "bg-[#5EC6F2]",
                    card: "bg-[#14161A] border-white/10"
                  }
                ] as const
              ).map((opt) => {
                const isSelected = playerTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      handleSelectPlayerTheme(opt.id);
                      triggerHud(`تم التبديل إلى: ${opt.title}`, "✓");
                    }}
                    className={`w-full p-3 rounded-2xl border text-right transition-all cursor-pointer flex items-center gap-3 ${
                      isSelected
                        ? "bg-[#5EC6F2]/12 border-[#5EC6F2]/70"
                        : "bg-[#121418] hover:bg-white/[0.04] border-white/[0.07]"
                    }`}
                  >
                    {/* Mini Theme Swatch */}
                    <div className={`w-16 h-12 rounded-xl p-1.5 flex flex-col justify-between border border-white/10 shrink-0 ${opt.bg}`}>
                      <div className="flex items-center justify-between">
                        <span className="w-5 h-1 rounded-full bg-white/30" />
                        <span className={`w-3 h-3 rounded-full ${opt.accent}`} />
                      </div>
                      <div className={`w-full h-4 rounded border px-1 flex items-center gap-1 ${opt.card}`}>
                        <span className={`w-0.5 h-2 rounded-full ${opt.accent}`} />
                        <span className="w-7 h-1 rounded-full bg-white/40" />
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-bold ${isSelected ? "text-[#5EC6F2]" : "text-white"}`}>
                          {opt.title}
                        </span>
                        {isSelected && <Check className="w-4 h-4 text-[#5EC6F2] shrink-0" />}
                      </div>
                      <p className="text-[11px] text-[#9AA3AF] mt-0.5 leading-snug">{opt.desc}</p>
                    </div>
                  </button>
                );
              })}

              {/* Quick Companion Toggles */}
              <div className="pt-2 border-t border-white/[0.07] space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    const nextState = !showCueTimestamps;
                    setShowCueTimestamps(nextState);
                    try {
                      localStorage.setItem("media_player_show_cue_timestamps", JSON.stringify(nextState));
                    } catch {}
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#121418] border border-white/[0.07] flex items-center justify-between text-xs cursor-pointer hover:bg-white/[0.04]"
                >
                  <span className="text-slate-200 font-medium">إظهار توقيت الدقائق بجانب الجمل</span>
                  <span className={`text-[11px] font-bold ${showCueTimestamps ? "text-[#5EC6F2]" : "text-[#7D8590]"}`}>
                    {showCueTimestamps ? "مفعل" : "مخفي"}
                  </span>
                </button>

                <div className="w-full px-3 py-2 rounded-xl bg-[#121418] border border-white/[0.07] flex items-center justify-between gap-3 text-xs">
                  <span className="text-slate-200 font-medium">جهة ظهور المحادثة في ملء الشاشة</span>
                  <div className="grid grid-cols-2 p-0.5 rounded-lg bg-white/[0.06] shrink-0">
                    {(
                      [
                        { id: "right", label: "يمين" },
                        { id: "left", label: "يسار" }
                      ] as const
                    ).map((opt) => {
                      const active = fullscreenChatSide === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleChangeFullscreenChatSide(opt.id)}
                          className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                            active
                              ? "bg-[#5EC6F2] text-[#0D1117]"
                              : "text-white/65 hover:text-white"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setShowPlayerThemeModal(false);
                    setShowSubtitleStyleModal(true);
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#121418] border border-white/[0.07] flex items-center justify-between text-xs cursor-pointer hover:bg-white/[0.04]"
                >
                  <span className="text-slate-200 font-medium">تخصيص خط وألوان الترجمة على الفيديو</span>
                  <Palette className="w-3.5 h-3.5 text-[#5EC6F2]" />
                </button>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-white/[0.08] bg-[#181B20] flex justify-end">
              <button
                type="button"
                onClick={() => setShowPlayerThemeModal(false)}
                className="px-5 py-2 rounded-xl bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D] text-xs font-bold cursor-pointer transition-colors"
              >
                تم
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: UNIFIED CHARACTERS (CLASSIFY + DISPLAY SETTINGS)  */}
      {/* ======================================================== */}
      <CharacterClassifierModal
        isOpen={showCharacterClassifierModal}
        onClose={() => setShowCharacterClassifierModal(false)}
        currentFile={currentFile}
        activeTrack={activeTrack}
        characters={characters}
        onCharactersChange={(nextChars) => setCharacters(nextChars)}
        selectedAiModel={selectedAiModel}
        onSelectAiModel={handleSelectAiModel}
        apiFetch={apiFetch}
        getSavedGeminiKey={getSavedGeminiKey}
        clipCharacterIds={clipCharacterIds}
        bookCharacterIds={bookCharacterIds}
        playerTheme={visualPlayerTheme}
        selectedStyle={characterDisplayStyle}
        onSelectStyle={handleSelectCharacterDisplayStyle}
        charactersHidden={isCharactersHiddenForCurrentFile}
        onToggleCharactersHidden={handleToggleCharactersHiddenForCurrentFile}
        hasClassifiedCharactersInClip={hasClassifiedCharactersInClip}
        onClearCharactersFromClip={handleClearCharactersFromCurrentClip}
        onClassificationComplete={(data) => {
          setShowCharacterClassifierModal(false);
          if (currentFile?.id && hiddenCharactersMediaIds[currentFile.id]) {
            setHiddenCharactersMediaIds((prev) => {
              const next = { ...prev };
              delete next[currentFile.id];
              try {
                localStorage.setItem("media_player_hidden_chars_by_file", JSON.stringify(next));
              } catch {}
              return next;
            });
          }
          if (data.file && currentFile) {
            const nextSubs = Array.isArray(data.file.subtitles) ? data.file.subtitles : currentFile.subtitles;
            setCurrentFile((prev) =>
              prev && prev.id === currentFile.id
                ? {
                    ...prev,
                    ...data.file,
                    url: data.file.url || prev.url,
                    type: data.file.type || prev.type,
                    title: data.file.title || prev.title,
                    bookContext: prev.bookContext,
                    subtitles: nextSubs
                  }
                : prev
            );
            setFiles((prev) =>
              prev.map((f) =>
                f.id === data.file!.id || f.id === currentFile.id
                  ? { ...f, ...data.file, subtitles: nextSubs }
                  : f
              )
            );
            if (currentFile.bookContext || currentFile.id.startsWith("book-media-")) {
              syncBookMediaSubtitlesInCache(currentFile.id, nextSubs || [], {
                primaryTrackId: data.file.primaryTrackId ?? currentFile.primaryTrackId,
                secondaryTrackId: data.file.secondaryTrackId ?? currentFile.secondaryTrackId,
                showDualSubtitles: data.file.showDualSubtitles ?? currentFile.showDualSubtitles
              });
            }
          }
          setSuccessMsg(data.message || "تم تصنيف الشخصيات في التفريغ بنجاح!");
          triggerHud("تم تصنيف الشخصيات ✓", "🎭");
        }}
      />

      {/* ======================================================== */}
      {/* MODAL: QUICK SINGLE-CUE SPEAKER PICKER */}
      {/* ======================================================== */}
      {cueCharacterPickerCue && (
        <div
          className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 animate-fadeIn"
          onClick={() => {
            if (!isUpdatingCueCharacter) setCueCharacterPickerCue(null);
          }}
        >
          <div
            dir="rtl"
            onClick={(e) => e.stopPropagation()}
            className={`rounded-2xl max-w-sm w-full shadow-2xl overflow-hidden text-slate-100 animate-scaleUp ${
              isSkyTheme
                ? "bg-[#14171C] border border-white/[0.1]"
                : "bg-slate-900 border border-slate-700"
            }`}
          >
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2 min-w-0">
                <Users className={`w-4 h-4 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-400"}`} />
                <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                  تحديد شخصية الجملة
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCueCharacterPickerCue(null)}
                disabled={isUpdatingCueCharacter}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 space-y-3 max-h-[65vh] overflow-y-auto custom-scrollbar">
              <p className="text-[11px] text-slate-300 bg-white/[0.04] rounded-xl p-2.5 leading-relaxed line-clamp-3">
                {cueCharacterPickerCue.text}
              </p>

              {characters.length === 0 ? (
                <div className="text-center py-4 space-y-2">
                  <p className="text-xs text-slate-400">لا توجد شخصيات مضافة بعد.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setCueCharacterPickerCue(null);
                      setShowCharacterClassifierModal(true);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      isSkyTheme
                        ? "bg-[#5EC6F2] text-[#0E171D]"
                        : "bg-indigo-600 text-white"
                    }`}
                  >
                    إضافة شخصيات وتصنيف بالذكاء
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={cueCharPickerSearch}
                      onChange={(e) => setCueCharPickerSearch(e.target.value)}
                      placeholder="بحث بالاسم..."
                      className={`w-full pr-8 pl-7 py-1.5 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-hidden border ${
                        isSkyTheme
                          ? "bg-[#101215] border-white/[0.1] focus:border-[#5EC6F2]"
                          : "bg-slate-950 border-slate-700 focus:border-indigo-500"
                      }`}
                    />
                    {cueCharPickerSearch && (
                      <button
                        type="button"
                        onClick={() => setCueCharPickerSearch("")}
                        className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {sortedCuePickerCharacters.length === 0 ? (
                    <p className="text-center py-3 text-xs text-slate-400">
                      لا توجد شخصية مطابقة
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {sortedCuePickerCharacters.map(({ ch }) => {
                        const isAssigned = cueCharacterPickerCue.characterId === ch.id;
                        return (
                          <button
                            key={ch.id}
                            type="button"
                            disabled={isUpdatingCueCharacter}
                            onClick={() => handleAssignCueCharacter(cueCharacterPickerCue, ch)}
                            className={`w-full px-2.5 py-2 rounded-xl border transition-colors flex items-center justify-between gap-2.5 cursor-pointer disabled:opacity-50 ${
                              isAssigned
                                ? isSkyTheme
                                  ? "bg-[#5EC6F2]/15 border-[#5EC6F2] text-white"
                                  : "bg-sky-500/20 border-sky-400 text-white"
                                : "bg-white/[0.025] hover:bg-white/[0.07] border-white/[0.07] text-slate-200"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={ch.avatarUrl}
                                alt={ch.name}
                                className="w-8 h-8 rounded-full object-cover border border-white/15 shrink-0"
                              />
                              <span className="text-xs font-semibold truncate">{ch.name}</span>
                            </div>
                            {isAssigned && (
                              <Check className={`w-4 h-4 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-sky-400"}`} />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {cueCharacterPickerCue.characterId && (
                    <button
                      type="button"
                      disabled={isUpdatingCueCharacter}
                      onClick={() => handleAssignCueCharacter(cueCharacterPickerCue, null)}
                      className="w-full py-2 rounded-xl text-xs font-bold text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 cursor-pointer"
                    >
                      إزالة الشخصية من هذه الجملة
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
