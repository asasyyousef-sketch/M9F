import React, { useState, useEffect, useRef, useLayoutEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Menu, Sparkles, Send, Trash2, Plus, CheckCircle2, AlertCircle, AlertTriangle,
  Copy, Check, Volume2, ArrowLeft, BookOpen, ChevronDown, ChevronUp,
  RotateCcw, RotateCw, Award, Zap, HelpCircle, FileText, CheckCheck, Lightbulb, MessageSquare,
  Sliders, Settings, X, Bot, User, UserCheck, Users, ChevronLeft, ChevronRight, Languages,
  Edit3, Search, Image, Link2, Loader2, CheckSquare, Info, Layers,
  MoreHorizontal, Sun, Moon, RefreshCw, Mic, Square, ArrowUp
} from "lucide-react";
import {
  DEFAULT_TEMP_DARK_SELECTION,
  resolveDarkTheme,
  type TempDarkSelection
} from "./tempDarkChatThemes";

import { CorrectorSession, CorrectorMessage, CorrectorAnalysis, Folder, Flashcard, Persona, PersonaReply, ExercisePersona, ExerciseChecklistItem, isImageUrlBroken, markImageUrlBroken, SUPERTONIC3_VOICES, isSupertonic3Voice, buildSupertonic3QueryParams } from "../types";
import { ReviewChatModal } from "./ReviewChatModal";
import { useAuth } from "../context/AuthContext";
import {
  MAX_MIC_DURATION_SEC,
  selectSupportedAudioMimeType,
  getAudioUploadExtension,
  mergeTranscriptIntoDraft,
  shouldDisplayGermanLtr,
  formatMicTimer,
  mapMicMediaErrorToArabic,
  mapTranscribeResponseErrorToArabic,
} from "../utils/micRecorderUtils";

type DarkThemePalette = ReturnType<typeof resolveDarkTheme>;

// Global per-session candidate cache & anti-broken-image probing helpers
const personaQueryCandidatesCache = new Map<string, string[]>();

const probeImageUrlWorks = (url: string, timeoutMs = 4200): Promise<boolean> => {
  if (!url || isImageUrlBroken(url)) return Promise.resolve(false);
  if (typeof window === "undefined") return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const img = new window.Image();
    img.referrerPolicy = "no-referrer";
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve(false);
    }, timeoutMs);
    img.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (img.naturalWidth > 0) {
        resolve(true);
      } else {
        markImageUrlBroken(url);
        resolve(false);
      }
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      markImageUrlBroken(url);
      resolve(false);
    };
    img.src = url;
  });
};

const fetchCandidateUrlsForQuery = async (query: string): Promise<string[]> => {
  const cleanQ = (query || "").trim();
  if (!cleanQ) return [];

  const cached = (personaQueryCandidatesCache.get(cleanQ) || []).filter((u) => !isImageUrlBroken(u));
  if (cached.length > 0) {
    personaQueryCandidatesCache.set(cleanQ, cached);
    return cached;
  }

  const collected: string[] = [];
  const pushValid = (raw?: string | null) => {
    if (!raw || typeof raw !== "string") return;
    const u = raw.trim();
    if (!u.startsWith("http") || isImageUrlBroken(u) || collected.includes(u)) return;
    collected.push(u);
  };

  try {
    const res = await fetch(`/api/images?q=${encodeURIComponent(cleanQ)}`);
    if (res.ok) {
      const data = await res.json();
      if (data && Array.isArray(data.hits)) {
        for (const h of data.hits) {
          pushValid(h?.webformatURL || h?.largeImageURL || h?.url || h?.image || h?.previewURL);
        }
      }
    }
  } catch {}

  if (collected.length < 3) {
    try {
      const res2 = await fetch(`/api/duckduckgo-images?q=${encodeURIComponent(cleanQ)}`);
      if (res2.ok) {
        const data2 = await res2.json();
        if (data2 && Array.isArray(data2.results)) {
          for (const r of data2.results) {
            pushValid(r?.image || r?.thumbnail);
          }
        }
      }
    } catch {}
  }

  if (collected.length > 0) {
    personaQueryCandidatesCache.set(cleanQ, collected);
  }
  return collected;
};

const pickFirstWorkingImageForQuery = async (
  query: string,
  excludeUrls?: Set<string>
): Promise<string | null> => {
  const candidates = await fetchCandidateUrlsForQuery(query);
  const filtered = candidates.filter((u) => !isImageUrlBroken(u) && !(excludeUrls && excludeUrls.has(u)));
  for (const cand of filtered.slice(0, 6)) {
    const ok = await probeImageUrlWorks(cand);
    if (ok) return cand;
  }
  return null;
};

// Realistic Portrait Photo Fallbacks for Personas
const DEFAULT_AVATAR_PHOTOS = [
  "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80",
  "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80",
  "https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=250&q=80",
  "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80",
  "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=250&q=80",
  "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?auto=format&fit=crop&w=250&q=80",
];

// Reusable Persona Avatar Display Component (Supports Image URLs & Emojis gracefully)
const PersonaAvatarDisplay: React.FC<{
  avatar?: string;
  name?: string;
  sizeClass?: string;
}> = ({ avatar, name, sizeClass = "w-11 h-11 text-2xl" }) => {
  const [imgError, setImgError] = useState(() => Boolean(avatar && isImageUrlBroken(avatar)));

  useEffect(() => {
    setImgError(Boolean(avatar && isImageUrlBroken(avatar)));
  }, [avatar]);

  const isImg = avatar && (avatar.startsWith("http://") || avatar.startsWith("https://") || avatar.startsWith("data:image/"));
  if (isImg && !imgError) {
    return (
      <img
        src={avatar}
        alt={name || "Persona Avatar"}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover border border-white/15 shadow-2xs shrink-0 bg-slate-800`}
        onError={() => {
          if (avatar) markImageUrlBroken(avatar);
          setImgError(true);
        }}
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth === 0) {
            if (avatar) markImageUrlBroken(avatar);
            setImgError(true);
          }
        }}
      />
    );
  }
  return (
    <div className={`${sizeClass} rounded-full bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center font-bold shrink-0`}>
      {(!isImg && avatar) ? avatar : "👤"}
    </div>
  );
};

interface AICorrectorWorkspaceProps {
  onToggleSidebar?: () => void;
  onBackToLibrary?: () => void;
  onImportCards?: (
    folder: Omit<Folder, "id" | "createdAt" | "updatedAt"> | null,
    cards: Omit<Flashcard, "id" | "folderId" | "createdAt" | "streak">[],
    targetFolderId: string | null
  ) => void;
  folders?: Folder[];
}

const safeStr = (val: any): string => {
  if (typeof val === "string") return val.trim();
  if (Array.isArray(val)) return val.map((v) => String(v)).join("، ").trim();
  if (val !== null && val !== undefined) return String(val).trim();
  return "";
};

const DEFAULT_PERSONAS: Persona[] = [
  {
    id: "persona-ellie",
    name: "إيلي (Ellie)",
    avatar: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=250&q=80",
    job: "بائعة في سوبرماركت",
    age: "24 سنة",
    origin: "برلين، ألمانيا",
    relationship: "",
    toneStyle: "عفوية، ودودة، سريعة في الكلام، أسلوب تعامل زبائن عملي ويومي",
    backgroundTopics: "تعرف كل ركن في السوبرماركت، تساعد المشترين، تحب المنتجات والمخبوزات الطازجة",
    gender: "female",
    voiceURI: "supertonic3:F2",
    isDefault: true
  },
  {
    id: "persona-peter",
    name: "بيتر (Peter)",
    avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=250&q=80",
    job: "طالب جامعي وطاهٍ مبتدئ",
    age: "22 سنة",
    origin: "ميونيخ، ألمانيا",
    relationship: "صديق وزميل دراسة",
    toneStyle: "مرح، شاب، يتحدث بعامية راقية وسريعة، يحب المزاح والمحادثات اليومية",
    backgroundTopics: "يستيقظ مبكراً للجامعة، يحب الرياضة وطهي البيتزا، دائم التخطيط لعطلة نهاية الأسبوع",
    gender: "male",
    voiceURI: "supertonic3:M4",
    isDefault: true
  },
  {
    id: "persona-hans",
    name: "د. هانز (Dr. Hans)",
    avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=250&q=80",
    job: "طبيب وأستاذ جامعي",
    age: "48 سنة",
    origin: "هامبورغ، ألمانيا",
    relationship: "طبيبك الخاص ومستشارك",
    toneStyle: "مؤدب، مهني، دقيق جداً في مفرداته، يشرح الأمور بحكمة واهتمام",
    backgroundTopics: "مهتم بالصحة والأبحاث العلمية، القراءة، القهوة المختصة، والتنس",
    gender: "male",
    voiceURI: "supertonic3:M2",
    isDefault: true
  },
  {
    id: "persona-sarah",
    name: "سارة (Sarah)",
    avatar: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=250&q=80",
    job: "مصممة جرافيك وفنانة",
    age: "28 سنة",
    origin: "فيينا، النمسا",
    relationship: "صديقة مقربة ألمانية",
    toneStyle: "مبدعة، متفائلة، تعبر بمشاعر وتشبيهات بصرية ممتازة",
    backgroundTopics: "الفنون الحديثة، المعارض، التصوير، السفر واستكشاف الكافيهات",
    gender: "female",
    voiceURI: "supertonic3:F5",
    isDefault: true
  }
];

interface SpeakingMeta {
  msgId?: string;
  personaId?: string;
  personaName?: string;
  onEnded?: () => void;
  isChainedContinuation?: boolean;
}

type LatestListenStyle =
  | "right_rail_pill"
  | "right_satellite_circle"
  | "right_satellite_capsule"
  | "right_satellite_squircle"
  | "right_edge_dock_tab"
  | "right_corner_badge_orb"
  | "right_avatar_chip"
  | "right_wave_orb"
  | "right_dual_split_pill"
  | "right_floating_mini_player";

const LATEST_LISTEN_STYLES: Array<{
  id: LatestListenStyle;
  label: string;
  desc: string;
}> = [
  {
    id: "right_rail_pill",
    label: "1. كبسولة عائمة أقصى اليمين (موصى به)",
    desc: "تطفو أعلى زر الإرسال مباشرة بدون حجز مساحة أو ملامسة زر المايك",
  },
  {
    id: "right_satellite_circle",
    label: "2. دائرة زجاجية يمين الصندوق",
    desc: "زر دائري مستقل خارج الصندوق من اليمين يترك الإرسال والمايك بحريتهما",
  },
  {
    id: "right_satellite_capsule",
    label: "3. كبسولة طولية يمين الصندوق",
    desc: "شريط مصغّر بنفس ارتفاع الصندوق وانحنائه على الجهة اليمنى الخارجية",
  },
  {
    id: "right_satellite_squircle",
    label: "4. مربع ناعم بأشرطة صوتية يمين الصندوق",
    desc: "أيقونة عصرية خارج الحافة اليمنى بموجة صوتية حية وعداد للردين",
  },
  {
    id: "right_edge_dock_tab",
    label: "5. أذن مدمجة بالزاوية اليمنى للصندوق",
    desc: "لسان متصل بإطار الصندوق أعلى الإرسال بنفس لونه وحدوده",
  },
  {
    id: "right_corner_badge_orb",
    label: "6. شارة دائرية على حافة الإرسال العليا",
    desc: "نقطة ذكية صغيرة تلامس الحافة العلوية اليمنى فوق زر الإرسال فقط",
  },
  {
    id: "right_avatar_chip",
    label: "7. بطاقة صورة المتحدث أعلى اليمين",
    desc: "تُظهر صورة الشخصية المتكلمة عائمة فوق اليمين وتتبدل تلقائياً عند الردين",
  },
  {
    id: "right_wave_orb",
    label: "8. كرة موجة صوتية أعلى اليمين",
    desc: "كرة زجاجية صغيرة تطفو فوق الإرسال بأشرطة موجة صوتية تتحرك أثناء النطق",
  },
  {
    id: "right_dual_split_pill",
    label: "9. كبسولة اسم المتحدث أعلى اليمين",
    desc: "كبسولة مدمجة تعرض زر التشغيل مع اسم المتحدث الحالي في الزاوية اليمنى",
  },
  {
    id: "right_floating_mini_player",
    label: "10. مشغّل مصغّر أنيق أعلى اليمين",
    desc: "مشغّل زجاجي مدمج يجمع صورة المتحدث وموجة الصوت وشريط التقدم",
  },
];

const resolvePersonaVoice = (persona?: Partial<Persona | ExercisePersona> | null): string | undefined => {
  if (!persona) return undefined;
  if (persona.voiceURI && persona.voiceURI.trim()) return persona.voiceURI.trim();
  const defMatch = DEFAULT_PERSONAS.find(
    (dp) =>
      (persona.id && dp.id === persona.id) ||
      (persona.name && dp.name.trim().toLowerCase() === persona.name.trim().toLowerCase())
  );
  if (defMatch?.voiceURI) return defMatch.voiceURI;
  if (persona.gender === "female") return "supertonic3:F2";
  if (persona.gender === "male") return "supertonic3:M4";
  const hint = `${persona.name || ""} ${persona.job || ""} ${persona.toneStyle || ""}`;
  if (/(ة\b|أنثى|سيدة|فتاة|بائعة|طبيبة|مصممة|طالبة|أخت|صديقة|frau|ellie|sarah|elena|clara|anna|sofia|emma|lily|jessica|olivia|emily)/i.test(hint)) {
    return "supertonic3:F1";
  }
  if (/(طبيب|بائع|طالب|طاه|رجل|أستاذ|مهندس|مدير|سائق|موظف|peter|hans|alex|james|robert|sam|daniel|pierre|marco|david|thomas|herr)/i.test(hint)) {
    return "supertonic3:M1";
  }
  return undefined;
};

const getVoiceShortLabel = (voiceURI?: string): string => {
  if (!voiceURI) return "تلقائي";
  if (isSupertonic3Voice(voiceURI)) {
    const found = SUPERTONIC3_VOICES.find((v) => v.voiceKey === voiceURI);
    if (found) return found.name;
  }
  if (voiceURI === "google") return "Google TTS";
  if (voiceURI === "webspeech") return "صوت المتصفح";
  return voiceURI.split("-").slice(0, 2).join(" ") || voiceURI;
};

// Persona Reply Message (Clean Unboxed Canvas Layout with Inline Controls & Photo Panel Trigger)
const PersonaMessageCard: React.FC<{
  msg: CorrectorMessage;
  personas: any[];
  onSpeak: (text: string, lang?: string, customVoice?: string, speakingMeta?: SpeakingMeta) => void;
  onCopy: (text: string, id: string) => void;
  isCopied: boolean;
  onSaveFlashcards?: (msgId: string, analysis: CorrectorAnalysis) => void;
  autoSlideInterval?: number;
  onCreateCard?: (text: string) => Promise<void> | void;
  onOpenChat?: (text: string) => void;
  isDark?: boolean;
  darkTheme?: DarkThemePalette;
  showSpeakerLabel?: boolean;
  isMediaSelected?: boolean;
  isMediaOpen?: boolean;
  onSelectMedia?: (msgId: string) => void;
  isLatestPersonaMsg?: boolean;
  isSpeakingThisMsg?: boolean;
}> = ({
  msg,
  personas,
  onSpeak,
  onCopy,
  isCopied,
  onCreateCard,
  onOpenChat,
  isDark = false,
  darkTheme,
  showSpeakerLabel = false,
  isMediaSelected = false,
  isMediaOpen = false,
  onSelectMedia,
  isLatestPersonaMsg = false,
  isSpeakingThisMsg = false,
}) => {
  const [showArabicTranslation, setShowArabicTranslation] = useState(false);

  const reply = msg.personaReply;
  if (!reply) return null;

  const matchedPersona = personas?.find(
    (p) =>
      (reply.personaId && p.id === reply.personaId) ||
      (reply.personaName && p.name.trim().toLowerCase() === reply.personaName.trim().toLowerCase())
  );

  const displayAvatar = matchedPersona?.avatar || reply.personaAvatar || "🎭";
  const displayName = matchedPersona?.name || reply.personaName || "الشخصية";
  const personaVoice = resolvePersonaVoice(
    matchedPersona || {
      id: reply.personaId,
      name: reply.personaName,
      job: reply.personaJob,
    }
  );
  const speakingMeta: SpeakingMeta = {
    msgId: msg.id,
    personaId: matchedPersona?.id || reply.personaId,
    personaName: displayName,
  };

  const rawImageUrls = reply.imageUrls || [];
  const imageUrls = rawImageUrls.filter((u) => Boolean(u) && !isImageUrlBroken(u));
  const imageQueries = reply.imageQueries || [];
  const hasAnyMedia = imageUrls.length > 0 || (rawImageUrls.length === 0 && imageQueries.length > 0);
  const isFetchingMedia = rawImageUrls.length === 0 && imageQueries.length > 0;

  return (
    <div className="space-y-2 group/persona">
      {/* Optional Speaker Kicker (Shown in Multi-Character Chats & Exercises) */}
      {showSpeakerLabel && (
        <div className="flex items-center gap-2 pb-0.5" dir="auto">
          <PersonaAvatarDisplay avatar={displayAvatar} name={displayName} sizeClass="w-6 h-6 text-xs" />
          <span className={`text-xs font-semibold ${isDark ? (darkTheme?.surface.mutedText || "text-slate-400") : "text-slate-500"}`}>
            {displayName}
          </span>
        </div>
      )}

      {/* Unboxed Reply Prose Directly on Canvas */}
      <div
        dir={showArabicTranslation ? "rtl" : "auto"}
        className={`font-normal text-[15px] leading-[1.75] text-start transition-colors duration-150 ${
          isDark ? (darkTheme?.bodyText.bodyClass || "text-[#E5E7EB]") : "text-slate-800"
        }`}
      >
        <FormattedText
          text={showArabicTranslation && reply.replyTextArabic ? reply.replyTextArabic : reply.replyText}
          isDark={isDark}
          darkTheme={darkTheme}
          onSpeak={(t) => onSpeak(t, msg.targetLanguage, personaVoice, speakingMeta)}
          onCopy={(t) => onCopy(t, msg.id)}
          onCreateCard={onCreateCard}
          onOpenChat={onOpenChat}
        />
      </div>

      {/* Unboxed Action Toolbar Below Text */}
      <div
        dir="ltr"
        className={`flex items-center gap-3 pt-0.5 transition-opacity duration-150 ${
          isLatestPersonaMsg || (isMediaSelected && isMediaOpen) || showArabicTranslation || isSpeakingThisMsg
            ? "opacity-100"
            : "opacity-35 group-hover/persona:opacity-100"
        }`}
      >
        <button
          type="button"
          onClick={() =>
            onSpeak(
              showArabicTranslation && reply.replyTextArabic ? reply.replyTextArabic : reply.replyText,
              msg.targetLanguage,
              personaVoice,
              speakingMeta
            )
          }
          className={`p-1 rounded-lg transition-colors cursor-pointer ${
            isSpeakingThisMsg
              ? isDark
                ? (darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]")
                : "text-[#004ac6]"
              : isDark
                ? "text-slate-400 hover:text-white"
                : "text-slate-500 hover:text-[#004ac6]"
          }`}
          title={`استماع بصوت ${displayName.split(" (")[0]}`}
        >
          <Volume2 className={`w-4 h-4 ${isSpeakingThisMsg ? "animate-pulse" : ""}`} />
        </button>

        {reply.replyTextArabic && (
          <button
            type="button"
            onClick={() => setShowArabicTranslation((prev) => !prev)}
            className={`p-1 rounded-lg transition-colors cursor-pointer ${
              showArabicTranslation
                ? isDark
                  ? (darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]")
                  : "text-[#004ac6]"
                : isDark
                  ? "text-slate-400 hover:text-white"
                  : "text-slate-500 hover:text-[#004ac6]"
            }`}
            title={showArabicTranslation ? "عرض النص الأصلي" : "ترجمة للعربية"}
          >
            <Languages className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={() => onCopy(reply.replyText, msg.id)}
          className={`p-1 rounded-lg transition-colors cursor-pointer ${
            isDark ? "text-slate-400 hover:text-white" : "text-slate-500 hover:text-[#004ac6]"
          }`}
          title="نسخ النص"
        >
          {isCopied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
        </button>

        {hasAnyMedia && onSelectMedia && (
          <>
            <span className={`h-3.5 w-px ${isDark ? "bg-white/[0.14]" : "bg-slate-200"}`} aria-hidden="true" />
            <button
              type="button"
              onClick={() => onSelectMedia(msg.id)}
              dir="rtl"
              className={`inline-flex items-center gap-1.5 text-xs font-medium transition-opacity cursor-pointer hover:opacity-80 ${
                isDark
                  ? (darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]")
                  : "text-[#004ac6]"
              }`}
              title="عرض صور الرد في اللوحة الجانبية"
            >
              {isFetchingMedia ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Image className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>صور الرد</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};

// Dedicated Side/Sheet Gallery Panel for Response Photos ("صور الرد")
const ResponseMediaPanel: React.FC<{
  msg: CorrectorMessage | null;
  onClose: () => void;
  onSpeak: (text: string, lang?: string, customVoice?: string, speakingMeta?: SpeakingMeta) => void;
  onBrokenImage?: (msgId: string, failedUrl: string, failedIndex: number) => void;
  onActiveImageChange?: (url: string) => void;
  isDark: boolean;
  darkTheme?: DarkThemePalette;
  autoSlideInterval?: number;
  participants?: Array<Partial<Persona & ExercisePersona>>;
  activeSpeakerId?: string | null;
  liveSpeakingPersonaId?: string | null;
  pinnedSpeakerId?: string | null;
  onSelectSpeaker?: (personaId: string | null) => void;
}> = ({
  msg,
  onClose,
  onSpeak,
  onBrokenImage,
  onActiveImageChange,
  isDark,
  darkTheme,
  autoSlideInterval = 0,
  participants = [],
  activeSpeakerId = null,
  liveSpeakingPersonaId = null,
  pinnedSpeakerId = null,
  onSelectSpeaker,
}) => {
  const [currentImgIndex, setCurrentImgIndex] = useState(0);
  const [showFullScreenImage, setShowFullScreenImage] = useState<string | null>(null);
  const [localBrokenUrls, setLocalBrokenUrls] = useState<Record<string, boolean>>({});
  const reportedUrlsRef = useRef<Set<string>>(new Set());

  const reply = msg?.personaReply;
  const rawImageUrls = reply?.imageUrls || [];
  const rawImageQueries = reply?.imageQueries || [];

  const participantsList: Array<Partial<Persona & ExercisePersona>> =
    participants && participants.length > 0
      ? participants
      : reply
      ? [
          {
            id: reply.personaId || "speaker",
            name: reply.personaName || "الشخصية",
            avatar: reply.personaAvatar || "🎭",
            job: reply.personaJob,
          },
        ]
      : [];

  const matchesPersonaRef = (
    p: Partial<Persona & ExercisePersona>,
    refId?: string | null,
    refName?: string | null
  ) => {
    if (refId && p.id && p.id === refId) return true;
    if (refName && p.name) {
      const pn = p.name.trim().toLowerCase();
      const rn = refName.trim().toLowerCase();
      if (pn === rn || pn.includes(rn) || rn.includes(pn)) return true;
      const base = pn.split("(")[0].trim();
      if (base && (base.includes(rn) || rn.includes(base))) return true;
    }
    return false;
  };

  const currentSpeakerPersona =
    participantsList.find((p) =>
      liveSpeakingPersonaId
        ? matchesPersonaRef(p, liveSpeakingPersonaId, liveSpeakingPersonaId)
        : matchesPersonaRef(p, reply?.personaId || activeSpeakerId, reply?.personaName)
    ) || participantsList[0];

  const isAnyParticipantSpeakingLive = Boolean(
    liveSpeakingPersonaId &&
      participantsList.some((p) => matchesPersonaRef(p, liveSpeakingPersonaId, liveSpeakingPersonaId))
  );
  const activeSpeakerDisplayName = (
    (pinnedSpeakerId
      ? participantsList.find((p) => p.id === pinnedSpeakerId)?.name
      : currentSpeakerPersona?.name) ||
    reply?.personaName ||
    "الشخصية"
  ).split(" (")[0];
  const validEntries = rawImageUrls
    .map((url, origIdx) => ({ url, query: rawImageQueries[origIdx] || "", origIdx }))
    .filter((entry) => Boolean(entry.url) && !isImageUrlBroken(entry.url) && !localBrokenUrls[entry.url]);
  const imageUrls = validEntries.map((e) => e.url);

  const reportBrokenUrl = (failedUrl: string, origIdx: number) => {
    if (!failedUrl || !msg?.id) return;
    markImageUrlBroken(failedUrl);
    setLocalBrokenUrls((prev) => (prev[failedUrl] ? prev : { ...prev, [failedUrl]: true }));
    if (showFullScreenImage === failedUrl) {
      setShowFullScreenImage(null);
    }
    const reportKey = `${msg.id}::${failedUrl}`;
    if (!reportedUrlsRef.current.has(reportKey)) {
      reportedUrlsRef.current.add(reportKey);
      onBrokenImage?.(msg.id, failedUrl, origIdx);
    }
  };

  useEffect(() => {
    setCurrentImgIndex(0);
    setShowFullScreenImage(null);
    setLocalBrokenUrls({});
    reportedUrlsRef.current.clear();
  }, [msg?.id]);

  // Proactively validate all loaded URLs in background so broken images skip & heal before display
  useEffect(() => {
    if (!msg?.id || rawImageUrls.length === 0 || typeof window === "undefined") return;
    let cancelled = false;
    rawImageUrls.forEach((url, origIdx) => {
      if (!url) return;
      if (isImageUrlBroken(url)) {
        reportBrokenUrl(url, origIdx);
        return;
      }
      const probe = new window.Image();
      probe.referrerPolicy = "no-referrer";
      probe.onload = () => {
        if (!cancelled && probe.naturalWidth === 0) {
          reportBrokenUrl(url, origIdx);
        }
      };
      probe.onerror = () => {
        if (!cancelled) {
          reportBrokenUrl(url, origIdx);
        }
      };
      probe.src = url;
    });
    return () => {
      cancelled = true;
    };
  }, [msg?.id, rawImageUrls.join("|")]);

  useEffect(() => {
    if (currentImgIndex >= imageUrls.length && imageUrls.length > 0) {
      setCurrentImgIndex(0);
    }
  }, [imageUrls.length, currentImgIndex]);

  useEffect(() => {
    if (!autoSlideInterval || autoSlideInterval <= 0 || imageUrls.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentImgIndex((prev) => (prev < imageUrls.length - 1 ? prev + 1 : 0));
    }, autoSlideInterval);
    return () => clearInterval(timer);
  }, [autoSlideInterval, imageUrls.length, currentImgIndex]);

  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const mouseStartX = useRef<number | null>(null);
  const isDragging = useRef(false);
  const swipeTriggered = useRef(false);
  const gestureDirection = useRef<"none" | "horizontal" | "vertical">("none");

  const getSensitivity = () => {
    if (typeof window === "undefined") return 40;
    const saved = localStorage.getItem("settings_swipe_sensitivity");
    return saved ? Number(saved) : 40;
  };

  const handleNextImg = () => {
    if (imageUrls.length <= 1) return;
    setCurrentImgIndex((prev) => (prev < imageUrls.length - 1 ? prev + 1 : 0));
  };

  const handlePrevImg = () => {
    if (imageUrls.length <= 1) return;
    setCurrentImgIndex((prev) => (prev > 0 ? prev - 1 : imageUrls.length - 1));
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    swipeTriggered.current = false;
    gestureDirection.current = "none";
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartX.current || !touchStartY.current || swipeTriggered.current) return;
    const diffX = e.touches[0].clientX - touchStartX.current;
    const diffY = e.touches[0].clientY - touchStartY.current;
    const sensitivity = getSensitivity();

    if (gestureDirection.current === "none") {
      if (Math.abs(diffX) > 10 && Math.abs(diffX) > Math.abs(diffY)) {
        gestureDirection.current = "horizontal";
      } else if (Math.abs(diffY) > 10) {
        gestureDirection.current = "vertical";
      }
      return;
    }

    if (gestureDirection.current === "horizontal" && Math.abs(diffX) > sensitivity) {
      swipeTriggered.current = true;
      if (diffX > 0) handlePrevImg();
      else handleNextImg();
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    mouseStartX.current = e.clientX;
    isDragging.current = true;
    swipeTriggered.current = false;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current || !mouseStartX.current || swipeTriggered.current) return;
    const diffX = e.clientX - mouseStartX.current;
    if (Math.abs(diffX) > getSensitivity()) {
      swipeTriggered.current = true;
      if (diffX > 0) handlePrevImg();
      else handleNextImg();
    }
  };

  const activeEntry = validEntries[currentImgIndex] || validEntries[0];
  const activeQuery = activeEntry?.query || "";
  const activeUrl = activeEntry?.url || "";
  const isFetching = rawImageUrls.length === 0 && rawImageQueries.length > 0;

  useEffect(() => {
    onActiveImageChange?.(reply ? activeUrl || "" : "");
  }, [reply, activeUrl, onActiveImageChange]);

  if (!reply) return null;

  const renderParticipantsBar = () => {
    if (participantsList.length === 0) return null;
    const onLightSurface = !isDark;
    const avatarSizeClass = participantsList.length > 3 ? "w-7 h-7 text-[11px]" : "w-8 h-8 text-xs";

    return (
      <div
        className={`rounded-2xl border px-3 py-2 flex items-center justify-between gap-2.5 transition-colors ${
          isDark
            ? "bg-white/[0.04] border-white/[0.08]"
            : "bg-white/85 border-slate-200/80 shadow-xs"
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            {participantsList.map((p, idx) => {
              const pKey = p.id || p.name || `p-${idx}`;
              const isLastSpeaker = matchesPersonaRef(p, reply?.personaId, reply?.personaName);
              const isLiveSpeaking = Boolean(
                liveSpeakingPersonaId &&
                  matchesPersonaRef(p, liveSpeakingPersonaId, liveSpeakingPersonaId)
              );
              const isPinned = Boolean(pinnedSpeakerId && p.id && pinnedSpeakerId === p.id);
              const isHighlighted =
                isLiveSpeaking ||
                isPinned ||
                (!pinnedSpeakerId && !isAnyParticipantSpeakingLive && isLastSpeaker);
              const canSelect = participantsList.length > 1 && Boolean(onSelectSpeaker) && Boolean(p.id);

              const ringClass = onLightSurface
                ? isLiveSpeaking
                  ? "ring-2 ring-sky-500 shadow-[0_0_12px_rgba(14,165,233,0.4)]"
                  : isPinned
                    ? "ring-2 ring-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.35)]"
                    : isHighlighted
                      ? "ring-2 ring-[#004ac6] shadow-sm"
                      : "ring-1 ring-slate-300"
                : isLiveSpeaking
                  ? "ring-2 ring-sky-400 shadow-[0_0_16px_rgba(56,189,248,0.65)]"
                  : isPinned
                    ? "ring-2 ring-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.5)]"
                    : isHighlighted
                      ? "ring-2 ring-white/95 shadow-[0_0_12px_rgba(255,255,255,0.4)]"
                      : "ring-1 ring-white/40";

              const badgeRingClass = onLightSurface ? "ring-white" : "ring-black/70";

              return (
                <button
                  key={pKey}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (canSelect && p.id) {
                      onSelectSpeaker?.(isPinned ? null : p.id);
                    }
                  }}
                  title={
                    canSelect
                      ? isPinned
                        ? `${p.name || ""} (مثبت — اضغط لإلغاء التثبيت)`
                        : `تثبيت ${p.name || "الشخصية"} كمتحدث تالٍ`
                      : p.name || ""
                  }
                  className={`relative rounded-full transition-all duration-300 shrink-0 ${
                    canSelect ? "cursor-pointer" : "cursor-default"
                  } ${
                    isHighlighted
                      ? "scale-105 opacity-100 z-10"
                      : "scale-95 opacity-70 hover:opacity-100 hover:scale-100"
                  }`}
                >
                  {isLiveSpeaking && (
                    <span
                      aria-hidden="true"
                      className={`absolute -inset-1 rounded-full animate-ping opacity-60 ${
                        isDark
                          ? (darkTheme?.buttonAccent.primaryBtnClass.split(" ")[0] || "bg-[#67C6EE]")
                          : "bg-sky-400"
                      }`}
                    />
                  )}
                  <div className={`relative rounded-full transition-all duration-300 ${ringClass}`}>
                    <PersonaAvatarDisplay
                      avatar={p.avatar || "🎭"}
                      name={p.name || "شخصية"}
                      sizeClass={avatarSizeClass}
                    />
                  </div>
                  {isLiveSpeaking && (
                    <span className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-sky-500 text-white flex items-center justify-center ring-2 ${badgeRingClass}`}>
                      <Volume2 className="w-2 h-2 animate-pulse" />
                    </span>
                  )}
                  {!isLiveSpeaking && isPinned && (
                    <span className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center ring-2 ${badgeRingClass}`}>
                      <UserCheck className="w-2 h-2 stroke-[2.5]" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="min-w-0 leading-tight">
            <div className={`text-xs font-semibold truncate ${isDark ? "text-slate-100" : "text-slate-900"}`}>
              {activeSpeakerDisplayName}
            </div>
            {(isAnyParticipantSpeakingLive || pinnedSpeakerId || participantsList.length > 1) && (
              <div className="text-[10.5px] truncate">
                {isAnyParticipantSpeakingLive ? (
                  <span className={isDark ? "text-sky-300 font-medium" : "text-sky-600 font-medium"}>يتحدث الآن</span>
                ) : pinnedSpeakerId ? (
                  <span className={isDark ? "text-amber-300 font-medium" : "text-amber-600 font-medium"}>المتحدث التالي</span>
                ) : (
                  <span className={isDark ? "text-slate-400" : "text-slate-500"}>اختيار تلقائي</span>
                )}
              </div>
            )}
          </div>
        </div>

        {participantsList.length > 1 && onSelectSpeaker && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectSpeaker(null);
            }}
            title="ترك الذكاء يختار المتحدث تلقائياً حسب السياق"
            className={`pointer-events-auto shrink-0 rounded-full text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1 px-2 py-1 ${
              onLightSurface
                ? !pinnedSpeakerId
                  ? "bg-[#004ac6] text-white shadow-xs"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200"
                : !pinnedSpeakerId
                  ? "bg-white/90 text-slate-900 shadow-sm backdrop-blur-md"
                  : "bg-black/45 text-white/85 hover:bg-black/65 hover:text-white border border-white/15 backdrop-blur-md"
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>تلقائي</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full relative z-10 min-h-0">
      {/* Top Row: "صور الرد" + Collapse Chevron */}
      <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-3 shrink-0">
        <span className={`text-[13.5px] font-semibold ${isDark ? "text-slate-100" : "text-slate-800"}`}>
          صور الرد
        </span>
        <button
          type="button"
          onClick={onClose}
          className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            isDark ? "text-slate-300 hover:text-white hover:bg-white/[0.08]" : "text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.06]"
          }`}
          title="إخفاء صور الرد"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      </div>

      {/* Main Square Image Frame */}
      <div className="px-5 pb-5 flex-1 flex flex-col justify-center md:grid md:grid-cols-1 md:grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] min-h-0 overflow-y-auto">
        {isFetching ? (
          <>
            <div className="flex flex-col justify-end pb-2.5 shrink-0">
              {renderParticipantsBar()}
            </div>
            <div
              className={`w-full aspect-square rounded-2xl border flex flex-col items-center justify-center gap-2.5 backdrop-blur-sm ${
                isDark ? "bg-white/[0.03] border-white/[0.08] text-slate-400" : "bg-white/60 border-slate-200/70 text-slate-500"
              }`}
            >
              <Loader2 className={`w-6 h-6 animate-spin ${isDark ? (darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]") : "text-[#004ac6]"}`} />
              <span className="text-xs font-medium">جاري جلب الصور التوضيحية...</span>
            </div>
            <div className="hidden md:block" aria-hidden="true" />
          </>
        ) : imageUrls.length > 0 && activeUrl ? (
          <>
            <div className="flex flex-col justify-end pb-2.5 shrink-0">
              {renderParticipantsBar()}
            </div>
            <div
              className={`group relative w-full aspect-square rounded-2xl overflow-hidden select-none touch-pan-y cursor-pointer ${
                isDark
                  ? "bg-black/30 shadow-md"
                  : "bg-white/60 shadow-sm"
              }`}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={() => {
                touchStartX.current = null;
                touchStartY.current = null;
                gestureDirection.current = "none";
              }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={() => {
                isDragging.current = false;
                mouseStartX.current = null;
              }}
              onMouseLeave={() => {
                isDragging.current = false;
                mouseStartX.current = null;
              }}
              onDoubleClick={() => setShowFullScreenImage(activeUrl)}
              title="انقر مرتين للتكبير"
            >
              <AnimatePresence initial={false}>
                <motion.img
                  key={`${msg?.id}-${activeUrl}`}
                  src={activeUrl}
                  alt={activeQuery || `صورة توضيحية لرد ${reply.personaName}`}
                  referrerPolicy="no-referrer"
                  onError={() => reportBrokenUrl(activeUrl, activeEntry.origIdx)}
                  onLoad={(e) => {
                    if (e.currentTarget.naturalWidth === 0) {
                      reportBrokenUrl(activeUrl, activeEntry.origIdx);
                    }
                  }}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18, ease: "easeOut" }}
                  className="w-full h-full object-cover pointer-events-none absolute inset-0"
                />
              </AnimatePresence>

              {/* Subtle Bottom Contrast Scrim */}
              {imageUrls.length > 1 && (
                <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/25 to-transparent pointer-events-none" />
              )}

              {/* Subtle Hover Prev/Next Chevrons on Desktop */}
              {imageUrls.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handlePrevImg();
                    }}
                    aria-label="الصورة السابقة"
                    className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full items-center justify-center bg-black/35 hover:bg-black/60 backdrop-blur-sm text-white opacity-0 group-hover:opacity-100 transition-opacity duration-200 cursor-pointer z-10"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleNextImg();
                    }}
                    aria-label="الصورة التالية"
                    className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full items-center justify-center bg-black/35 hover:bg-black/60 backdrop-blur-sm text-white opacity-0 group-hover:opacity-100 transition-opacity duration-200 cursor-pointer z-10"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </>
              )}

              {/* Slim Animated Dot/Pill Indicator Bar (No Numbers) */}
              {imageUrls.length > 1 && (
                <div
                  dir="ltr"
                  className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center gap-1 px-2 py-1 rounded-full bg-black/35 backdrop-blur-md z-10"
                >
                  {imageUrls.map((_, idx) => {
                    const isActive = idx === currentImgIndex;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCurrentImgIndex(idx);
                        }}
                        aria-label={`عرض الصورة ${idx + 1}`}
                        className="p-0.5 cursor-pointer flex items-center justify-center"
                      >
                        <span
                          className={`block h-1.5 rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            isActive
                              ? "w-5 bg-white shadow-xs"
                              : "w-1.5 bg-white/45 hover:bg-white/75"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="hidden md:block" aria-hidden="true" />
          </>
        ) : null}
      </div>

      {/* Fullscreen Lightbox Modal */}
      {showFullScreenImage && (
        <div
          className="fixed inset-0 z-[1000] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 select-none"
          onClick={() => setShowFullScreenImage(null)}
        >
          <div
            className="relative max-w-4xl w-full max-h-[calc(var(--app-vh)*92)] overflow-hidden rounded-3xl shadow-2xl border border-white/15 flex flex-col items-center bg-[#0d1014]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative w-full h-[calc(var(--app-vh)*78)] flex items-center justify-center overflow-hidden">
              <img
                src={activeUrl || showFullScreenImage}
                alt={activeQuery || "عرض الصورة بالكامل"}
                referrerPolicy="no-referrer"
                onError={() => {
                  const target = activeUrl || showFullScreenImage;
                  if (target) reportBrokenUrl(target, activeEntry?.origIdx ?? currentImgIndex);
                }}
                onLoad={(e) => {
                  if (e.currentTarget.naturalWidth === 0) {
                    const target = activeUrl || showFullScreenImage;
                    if (target) reportBrokenUrl(target, activeEntry?.origIdx ?? currentImgIndex);
                  }
                }}
                className="max-w-full max-h-[calc(var(--app-vh)*78)] object-contain p-3"
              />
            </div>

            {imageUrls.length > 1 && (
              <div
                dir="ltr"
                className="mb-3 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/10 text-white"
              >
                <button type="button" onClick={handlePrevImg} className="p-0.5 hover:bg-white/15 rounded-full cursor-pointer">
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="flex items-center gap-1.5 px-1">
                  {imageUrls.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setCurrentImgIndex(idx)}
                      aria-label={`عرض الصورة ${idx + 1}`}
                      className="p-0.5 cursor-pointer flex items-center justify-center"
                    >
                      <span
                        className={`block h-1.5 rounded-full transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          idx === currentImgIndex
                            ? "w-5 bg-white"
                            : "w-1.5 bg-white/40 hover:bg-white/75"
                        }`}
                      />
                    </button>
                  ))}
                </div>
                <button type="button" onClick={handleNextImg} className="p-0.5 hover:bg-white/15 rounded-full cursor-pointer">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="absolute top-3 left-3 flex items-center gap-2 z-20">
              <button
                type="button"
                onClick={() =>
                  onSpeak(
                    reply.replyText,
                    msg?.targetLanguage,
                    resolvePersonaVoice(currentSpeakerPersona),
                    {
                      msgId: msg?.id,
                      personaId: reply.personaId || currentSpeakerPersona?.id,
                      personaName: reply.personaName || currentSpeakerPersona?.name,
                    }
                  )
                }
                className="h-9 px-3 rounded-full bg-black/75 hover:bg-black text-white flex items-center gap-1.5 cursor-pointer border border-white/15 text-xs font-medium"
              >
                <Volume2 className="w-4 h-4 text-[#67C6EE]" />
                <span>استماع</span>
              </button>
              <button
                type="button"
                onClick={() => setShowFullScreenImage(null)}
                className="w-9 h-9 rounded-full bg-black/75 hover:bg-black text-white flex items-center justify-center cursor-pointer border border-white/15"
                title="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const LANGUAGES = [
  { code: "German", label: "الألمانية", flag: "🇩🇪", iso: "de" },
  { code: "English", label: "الإنجليزية", flag: "🇬🇧", iso: "en" },
  { code: "French", label: "الفرنسية", flag: "🇫🇷", iso: "fr" },
  { code: "Spanish", label: "الإسبانية", flag: "🇪🇸", iso: "es" },
  { code: "Italian", label: "الإيطالية", flag: "🇮🇹", iso: "it" },
  { code: "Turkish", label: "التركية", flag: "🇹🇷", iso: "tr" },
  { code: "Arabic", label: "العربية", flag: "🇸🇦", iso: "ar" },
];

const CEFR_LEVELS = [
  { code: "A1.1", label: "مبتدئ جداً" },
  { code: "A1.2", label: "مبتدئ" },
  { code: "A2.1", label: "أساسي 1" },
  { code: "A2.2", label: "أساسي 2" },
  { code: "B1.1", label: "متوسط 1" },
  { code: "B1.2", label: "متوسط 2" },
  { code: "B2.1", label: "فوق المتوسط 1" },
  { code: "B2.2", label: "فوق المتوسط 2" },
  { code: "C1.1", label: "متقدم 1" },
  { code: "C1.2", label: "متقدم 2" },
  { code: "C2", label: "متقن كالمتحدث الأصلي" },
];

const SPECIAL_CHARS: Record<string, string[]> = {
  German: ["Ä", "ä", "Ö", "ö", "Ü", "ü", "ß"],
  French: ["é", "è", "ê", "à", "ç", "ù", "ô"],
  Spanish: ["ñ", "á", "é", "í", "ó", "ú", "¿", "¡"],
  Italian: ["à", "è", "é", "ì", "ò", "ù"],
  Turkish: ["ç", "ğ", "ı", "ö", "ş", "ü", "İ"],
  English: ["Ä", "ä", "Ö", "ö", "Ü", "ü", "ß"],
  Arabic: ["Ä", "ä", "Ö", "ö", "Ü", "ü", "ß"]
};

// Interactive span for single-quoted text ("word") with long-press (mobile) and right-click (desktop) bubble popup
const QuotedTextInteractiveSpan: React.FC<{
  quotedText: string;
  onSpeak?: (text: string) => void;
  onCopy?: (text: string) => void;
  onCreateCard?: (text: string) => Promise<void> | void;
  onOpenChat?: (text: string) => void;
  isDark?: boolean;
  darkTheme?: DarkThemePalette;
}> = ({ quotedText, onSpeak, onCopy, onCreateCard, onOpenChat, isDark = false, darkTheme }) => {
  const [showTooltip, setShowTooltip] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isCreatingCard, setIsCreatingCard] = useState(false);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressRef = useRef(false);

  const handleTouchStart = () => {
    isLongPressRef.current = false;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      setShowTooltip(true);
    }, 400);
  };

  const handleTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setShowTooltip(true);
  };

  const handleCopyAction = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onCopy) {
      onCopy(quotedText);
    } else {
      navigator.clipboard.writeText(quotedText);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSpeakAction = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onSpeak) {
      onSpeak(quotedText);
    } else {
      try {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(quotedText);
          window.speechSynthesis.speak(u);
        }
      } catch (err) {
        console.error("Speech synthesis error:", err);
      }
    }
  };

  const handleCreateCardAction = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!onCreateCard || isCreatingCard) return;
    setIsCreatingCard(true);
    try {
      await onCreateCard(quotedText);
      setShowTooltip(false);
    } catch (err) {
      console.error("Card creation error:", err);
    } finally {
      setIsCreatingCard(false);
    }
  };

  return (
    <span className="relative inline">
      <bdi
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchMove={handleTouchEnd}
        onMouseDown={handleTouchStart}
        onMouseUp={handleTouchEnd}
        onMouseLeave={handleTouchEnd}
        onContextMenu={handleContextMenu}
        onClick={(e) => {
          if (isLongPressRef.current) {
            e.preventDefault();
            e.stopPropagation();
            isLongPressRef.current = false;
            return;
          }
          // Single tap/click opens options smoothly if user didn't drag to select text
          const sel = window.getSelection?.()?.toString();
          if (!sel) {
            e.preventDefault();
            e.stopPropagation();
            setShowTooltip((prev) => !prev);
          }
        }}
        className={`font-medium cursor-pointer transition-colors duration-150 rounded px-0.5 underline underline-offset-4 ${
          showTooltip
            ? isDark
              ? `${darkTheme?.quoteWord.quoteActiveClass || "text-[#67C6EE] bg-[#67C6EE]/15 decoration-[#67C6EE]"} font-semibold`
              : "text-[#004ac6] bg-blue-50 decoration-[#004ac6] font-semibold"
            : isDark
              ? `${darkTheme?.quoteWord.quoteTextClass || "text-white decoration-[#67C6EE]/70 hover:text-[#67C6EE]"}`
              : "text-slate-900 decoration-[#004ac6]/55 hover:text-[#004ac6] hover:bg-blue-50/70"
        }`}
        title="انقر أو اضغط مطولاً للاستماع والنسخ وإضافة بطاقة"
        dir="auto"
      >
        "{quotedText}"
      </bdi>

      {/* Floating Bubble Tooltip / Popover directly above the quoted text */}
      {showTooltip && (
        <>
          {/* Transparent Backdrop to close on click outside */}
          <div
            className="fixed inset-0 z-50 bg-slate-900/10"
            onClick={(e) => {
              e.stopPropagation();
              setShowTooltip(false);
            }}
          />

          <div
            dir="rtl"
            className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-50 p-1.5 rounded-2xl shadow-xl border flex items-center flex-wrap justify-center gap-1.5 max-w-[calc(100vw-2rem)] animate-scale-up whitespace-nowrap text-xs font-sans select-none ${
              isDark
                ? `${darkTheme?.surface.shellBg || "bg-[#15181E]"} ${darkTheme?.surface.shellBorder || "border-white/15"} text-slate-100`
                : "bg-white text-slate-800 border-slate-200"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Listen / Speak Button */}
            <button
              type="button"
              onClick={handleSpeakAction}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-semibold transition-colors active:scale-95 cursor-pointer ${
                isDark
                  ? (darkTheme?.buttonAccent.primaryBtnClass || "bg-[#67C6EE] text-[#090B0E]")
                  : "bg-[#004ac6] hover:bg-[#003da6] text-white"
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>استماع</span>
            </button>

            {/* Copy Button */}
            <button
              type="button"
              onClick={handleCopyAction}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-semibold transition-colors active:scale-95 cursor-pointer border ${
                copied
                  ? "bg-emerald-600 text-white border-emerald-600"
                  : isDark
                    ? `${darkTheme?.surface.cardBg || "bg-white/[0.05]"} ${darkTheme?.surface.cardHoverBg || "hover:bg-white/[0.1]"} text-slate-200 ${darkTheme?.surface.cardBorder || "border-white/10"}`
                    : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
              }`}
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-white stroke-[2.5]" />
              ) : (
                <Copy className={`w-3.5 h-3.5 ${isDark ? "text-slate-400" : "text-slate-500"}`} />
              )}
              <span>{copied ? "تم النسخ" : "نسخ"}</span>
            </button>

            {/* Make Flashcard Button */}
            {onCreateCard && (
              <button
                type="button"
                onClick={handleCreateCardAction}
                disabled={isCreatingCard}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-semibold transition-colors active:scale-95 cursor-pointer border disabled:opacity-50 ${
                  isDark
                    ? `${darkTheme?.surface.cardBg || "bg-white/[0.05]"} hover:bg-amber-500/15 text-slate-200 hover:text-amber-300 ${darkTheme?.surface.cardBorder || "border-white/10"} hover:border-amber-400/30`
                    : "bg-slate-50 hover:bg-amber-50 text-slate-800 hover:text-amber-800 border-slate-200 hover:border-amber-300"
                }`}
              >
                {isCreatingCard ? (
                  <Loader2 className="w-3.5 h-3.5 text-amber-500 animate-spin" />
                ) : (
                  <Layers className="w-3.5 h-3.5 text-amber-500" />
                )}
                <span>بطاقة</span>
              </button>
            )}

            {/* Chat & AI Ask Button */}
            {onOpenChat && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowTooltip(false);
                  onOpenChat(quotedText);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl font-semibold transition-colors active:scale-95 cursor-pointer ${
                  isDark
                    ? "bg-white/10 hover:bg-white/15 text-white border border-white/10"
                    : "bg-slate-900 hover:bg-slate-800 text-white"
                }`}
              >
                <MessageSquare className={`w-3.5 h-3.5 ${isDark ? (darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]") : "text-blue-300"}`} />
                <span>شات للجملة</span>
              </button>
            )}
          </div>
        </>
      )}
    </span>
  );
};

// Helper to parse inline bold and quoted text cleanly without box cards
const parseInlineContent = (
  lineText: string,
  onSpeak?: (text: string) => void,
  onCopy?: (text: string) => void,
  onCreateCard?: (text: string) => Promise<void> | void,
  onOpenChat?: (text: string) => void,
  isDark: boolean = false,
  darkTheme?: DarkThemePalette
): React.ReactNode => {
  const regex = /(""(.*?)""|"([^"\n]+)"|«([^»]+)»|„([^“]+)“|“([^”]+)”|`([^`]+)`|\*\*(.*?)\*\*)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(lineText)) !== null) {
    if (match.index > lastIndex) {
      parts.push(lineText.substring(lastIndex, match.index));
    }

    const fullMatch = match[0];
    const innerContent =
      match[2] ??
      match[3] ??
      match[4] ??
      match[5] ??
      match[6] ??
      match[7] ??
      match[8];

    if (fullMatch.startsWith('""') && fullMatch.endsWith('""')) {
      parts.push(
        <span
          key={match.index}
          className={`font-medium ${isDark ? (darkTheme?.quoteWord.doubleQuoteClass || "text-slate-200") : "text-slate-900"}`}
          dir="ltr"
        >
          {innerContent}
        </span>
      );
    } else if (fullMatch.startsWith("**") && fullMatch.endsWith("**")) {
      parts.push(
        <strong key={match.index} className={`font-bold ${isDark ? (darkTheme?.headingBold.h2AndBoldClass || "text-white") : "text-slate-900"}`}>
          {innerContent}
        </strong>
      );
    } else if (fullMatch.startsWith("`") && fullMatch.endsWith("`")) {
      parts.push(
        <code
          key={match.index}
          className={`px-1.5 py-0.5 rounded-md font-mono text-xs sm:text-sm border ${
            isDark
              ? `bg-white/[0.06] border-white/[0.1] ${darkTheme?.subAccent.codeClass || "text-blue-300"}`
              : "bg-slate-100 text-slate-800 border-slate-200"
          }`}
          dir="ltr"
        >
          {innerContent}
        </code>
      );
    } else if (innerContent && innerContent.trim().length > 0) {
      parts.push(
        <QuotedTextInteractiveSpan
          key={match.index}
          quotedText={innerContent.trim()}
          onSpeak={onSpeak}
          onCopy={onCopy}
          onCreateCard={onCreateCard}
          onOpenChat={onOpenChat}
          isDark={isDark}
          darkTheme={darkTheme}
        />
      );
    } else {
      parts.push(fullMatch);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < lineText.length) {
    parts.push(lineText.substring(lastIndex));
  }

  return parts.length > 0 ? parts : lineText;
};

// Helper structures and utilities for Markdown Table parsing
interface CorrectorTableBlock {
  type: "table";
  headers: string[];
  alignments: Array<"right" | "center" | "left" | "auto">;
  rows: string[][];
}

interface CorrectorLineBlock {
  type: "line";
  line: string;
}

type CorrectorParsedBlock = CorrectorTableBlock | CorrectorLineBlock;

const splitCorrectorTableRow = (rowStr: string): string[] => {
  let cleaned = rowStr.trim();
  if (cleaned.startsWith("|")) cleaned = cleaned.substring(1);
  if (cleaned.endsWith("|")) cleaned = cleaned.substring(0, cleaned.length - 1);
  return cleaned.split("|").map((cell) => cell.trim());
};

const isCorrectorSeparatorRow = (rowStr: string): boolean => {
  const trimmed = rowStr.trim();
  if (!trimmed.includes("|") && !trimmed.startsWith("-")) return false;
  const cells = splitCorrectorTableRow(trimmed);
  if (cells.length === 0) return false;
  return cells.every((cell) => /^:?-{1,}:?$/.test(cell.trim()));
};

const getCorrectorAlignments = (sepStr: string): Array<"right" | "center" | "left" | "auto"> => {
  const cells = splitCorrectorTableRow(sepStr);
  return cells.map((cell) => {
    const c = cell.trim();
    const startColon = c.startsWith(":");
    const endColon = c.endsWith(":");
    if (startColon && endColon) return "center";
    if (endColon) return "left";
    if (startColon) return "right";
    return "auto";
  });
};

const parseCorrectorMarkdownBlocks = (lines: string[]): CorrectorParsedBlock[] => {
  const blocks: CorrectorParsedBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Check for standard markdown table: header row + separator row
    const looksLikeTable = trimmed.includes("|") && splitCorrectorTableRow(trimmed).length >= 2;
    const nextLineIsSep = i + 1 < lines.length && isCorrectorSeparatorRow(lines[i + 1]);

    if (looksLikeTable && nextLineIsSep) {
      const headers = splitCorrectorTableRow(trimmed);
      const alignments = getCorrectorAlignments(lines[i + 1]);
      const rows: string[][] = [];
      i += 2; // skip header and separator

      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (rowLine === "" || !rowLine.includes("|")) {
          break;
        }
        if (isCorrectorSeparatorRow(rowLine)) {
          i++;
          continue;
        }
        rows.push(splitCorrectorTableRow(rowLine));
        i++;
      }

      blocks.push({
        type: "table",
        headers,
        alignments,
        rows
      });
      continue;
    }

    // Check for consecutive pipe lines (even if separator line was missing)
    if (looksLikeTable && i + 1 < lines.length && lines[i + 1].trim().includes("|")) {
      const firstCells = splitCorrectorTableRow(trimmed);
      const secondCells = splitCorrectorTableRow(lines[i + 1].trim());
      if (firstCells.length >= 2 && firstCells.length === secondCells.length) {
        const headers = firstCells;
        const alignments: Array<"right" | "center" | "left" | "auto"> = headers.map(() => "auto");
        const rows: string[][] = [];
        i += 1;
        while (i < lines.length) {
          const rowLine = lines[i].trim();
          if (rowLine === "" || !rowLine.includes("|")) {
            break;
          }
          if (isCorrectorSeparatorRow(rowLine)) {
            i++;
            continue;
          }
          rows.push(splitCorrectorTableRow(rowLine));
          i++;
        }
        blocks.push({
          type: "table",
          headers,
          alignments,
          rows
        });
        continue;
      }
    }

    blocks.push({ type: "line", line });
    i++;
  }

  return blocks;
};

// FormattedText component to parse double quotes, list items, headers, dividers, tables, and bold text
const FormattedText: React.FC<{
  text: string;
  className?: string;
  onSpeak?: (text: string) => void;
  onCopy?: (text: string) => void;
  onCreateCard?: (text: string) => Promise<void> | void;
  onOpenChat?: (text: string) => void;
  isDark?: boolean;
  darkTheme?: DarkThemePalette;
}> = ({ text, className = "", onSpeak, onCopy, onCreateCard, onOpenChat, isDark = false, darkTheme }) => {
  if (!text) return null;

  // Normalize HTML <br> tags into standard line breaks (\n)
  const cleanedText = text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/&lt;br\s*\/?&gt;/gi, "\n");

  const rawLines = cleanedText.split("\n");
  const blocks = parseCorrectorMarkdownBlocks(rawLines);

  return (
    <div
      dir="auto"
      className={`space-y-2 font-normal leading-[1.75] text-start ${
        isDark ? (darkTheme?.bodyText.bodyClass || "text-slate-200") : "text-slate-800"
      } ${className}`}
    >
      {blocks.map((block, bIdx) => {
        if (block.type === "table") {
          return (
            <div
              key={bIdx}
              className={`w-full my-3 overflow-x-auto rounded-xl border max-w-full pb-0.5 touch-pan-x ${
                isDark
                  ? (darkTheme?.tableImage.tableBoxClass || "bg-[#15181D] border-white/[0.08]")
                  : "border-slate-200 bg-white table-scrollbar-light"
              }`}
            >
              <table className="w-max min-w-full text-xs sm:text-sm text-start border-collapse">
                <thead
                  className={`border-b font-semibold ${
                    isDark
                      ? (darkTheme?.tableImage.tableHeadClass || "bg-white/[0.04] text-slate-200 border-white/[0.08]")
                      : "bg-slate-50 text-slate-900 border-slate-200"
                  }`}
                >
                  <tr>
                    {block.headers.map((h, hIdx) => {
                      const align = block.alignments[hIdx] || "auto";
                      return (
                        <th
                          key={hIdx}
                          dir="auto"
                          className={`px-3.5 py-2.5 whitespace-nowrap border-l last:border-l-0 ${
                            isDark ? (darkTheme?.tableImage.tableHeadCellBorderClass || "border-white/[0.08]") : "border-slate-200"
                          } ${
                            align === "center"
                              ? "text-center"
                              : align === "left"
                              ? "text-left"
                              : align === "right"
                              ? "text-right"
                              : "text-start"
                          }`}
                        >
                          {parseInlineContent(h, onSpeak, onCopy, onCreateCard, onOpenChat, isDark, darkTheme)}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? (darkTheme?.tableImage.tableDividerClass || "divide-white/[0.06]") : "divide-slate-100"}`}>
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={
                        isDark
                          ? (rIdx % 2 === 1 ? (darkTheme?.tableImage.tableRowAltClass || "bg-white/[0.02]") : "bg-transparent")
                          : (rIdx % 2 === 1 ? "bg-slate-50/40 hover:bg-blue-50/40 transition-colors" : "bg-white hover:bg-blue-50/40 transition-colors")
                      }
                    >
                      {row.map((cell, cIdx) => {
                        const align = block.alignments[cIdx] || "auto";
                        return (
                          <td
                            key={cIdx}
                            dir="auto"
                            className={`px-3.5 py-2.5 whitespace-nowrap border-l last:border-l-0 ${
                              isDark
                                ? (darkTheme?.tableImage.tableCellClass || "text-slate-300 border-white/[0.06]")
                                : "text-slate-700 border-slate-100"
                            } ${
                              align === "center"
                                ? "text-center"
                                : align === "left"
                                ? "text-left"
                                : align === "right"
                                ? "text-right"
                                : "text-start"
                            }`}
                          >
                            {parseInlineContent(cell, onSpeak, onCopy, onCreateCard, onOpenChat, isDark, darkTheme)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }

        const line = block.line;
        const trimmed = line.trim();

        // 1. Horizontal Rule
        if (trimmed === "---" || trimmed === "***" || trimmed === "___" || trimmed === "–--") {
          return <hr key={bIdx} className={`my-3 border-t ${isDark ? (darkTheme?.surface.subtleBorder || "border-white/[0.08]") : "border-slate-200"}`} />;
        }

        // 2. Bullet lists
        const bulletMatch = trimmed.match(/^([-*•])\s+(.+)$/);
        if (bulletMatch) {
          return (
            <div key={bIdx} dir="auto" className="flex items-start gap-2.5 my-1 pr-2 pl-1 text-start">
              <span className={`font-bold shrink-0 mt-0.5 ${isDark ? (darkTheme?.subAccent.bulletClass || "text-blue-400") : "text-[#004ac6]"}`}>•</span>
              <div className="flex-1">{parseInlineContent(bulletMatch[2], onSpeak, onCopy, onCreateCard, onOpenChat, isDark, darkTheme)}</div>
            </div>
          );
        }

        // 3. Numbered lists
        const numMatch = trimmed.match(/^(\d+[\.\)])\s+(.+)$/);
        if (numMatch) {
          return (
            <div key={bIdx} dir="auto" className="flex items-start gap-2.5 my-1 pr-2 pl-1 text-start">
              <span
                className={`font-semibold shrink-0 text-xs mt-1 px-1.5 py-0.5 rounded-md border tabular-nums ${
                  isDark
                    ? `bg-white/[0.05] border-white/[0.1] ${darkTheme?.subAccent.codeClass || "text-blue-300"}`
                    : "text-[#004ac6] bg-[#eef4ff] border-[#cfe0ff]"
                }`}
              >
                {numMatch[1]}
              </span>
              <div className="flex-1">{parseInlineContent(numMatch[2], onSpeak, onCopy, onCreateCard, onOpenChat, isDark, darkTheme)}</div>
            </div>
          );
        }

        // 4. Heading lines
        const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
        if (headingMatch) {
          const isH3 = headingMatch[1].length === 3;
          return (
            <div
              key={bIdx}
              dir="auto"
              className={`font-bold mt-3 mb-1 text-start ${
                isH3
                  ? `text-sm sm:text-base ${isDark ? (darkTheme?.subAccent.h3Class || "text-blue-300") : "text-[#004ac6]"}`
                  : `text-base sm:text-lg ${isDark ? (darkTheme?.headingBold.h1Class || "text-white") : "text-slate-900"}`
              }`}
            >
              {parseInlineContent(headingMatch[2], onSpeak, onCopy, onCreateCard, onOpenChat, isDark, darkTheme)}
            </div>
          );
        }

        // 5. Empty line
        if (trimmed === "") {
          return <div key={bIdx} className="h-1" />;
        }

        // 6. Regular text line
        return (
          <div key={bIdx} dir="auto" className="min-h-[1.2em] text-start">
            {parseInlineContent(line, onSpeak, onCopy, onCreateCard, onOpenChat, isDark, darkTheme)}
          </div>
        );
      })}
    </div>
  );
};

// Constant list of all available AI models
export interface AIModelOption {
  key: string;
  name: string;
  desc: string;
  badge: string;
  group?: "high_quota" | "general";
}

export const ALL_AVAILABLE_MODELS: AIModelOption[] = [
  // High Quota Models
  { key: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash Lite", desc: "سريع مع حصة يومية عالية (500 طلب يومياً)", badge: "سعة عالية", group: "high_quota" },
  { key: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash Lite", desc: "خفيف واقتصادي للاستخدام اليومي المكثف", badge: "سعة عالية", group: "high_quota" },
  // General & Advanced Models
  { key: "gemini-3.6-flash", name: "Gemini 3.6 Flash", desc: "أحدث معالجة متوازنة ودقيقة", badge: "موصى به", group: "general" },
  { key: "gemini-3.5-flash", name: "Gemini 3.5 Flash", desc: "نموذج فلاش مستقر وسريع", badge: "مستقر", group: "general" },
  { key: "gemini-3.7-flash", name: "Gemini 3.7 Flash", desc: "تفكير متقدم واستنتاج تحليلي", badge: "تفكير متقدم", group: "general" },
  { key: "groq-llama-3.3-70b", name: "Groq Llama 3.3 70B", desc: "استجابة فائقة السرعة للمحادثة والتصحيح", badge: "فائق السرعة", group: "general" },
  { key: "grok-2", name: "Grok 2", desc: "أسلوب حوار طبيعي وتفاعلي", badge: "تفاعلي", group: "general" },
  { key: "gemini-2.5-flash", name: "Gemini 2.5 Flash", desc: "سريع وخفيف للاستخدام المباشر", badge: "خفيف", group: "general" },
  { key: "gemini-2.5-pro", name: "Gemini 2.5 Pro", desc: "تحليل لغوي وبلاغي عميق", badge: "تحليل عميق", group: "general" },
  { key: "gemini-1.5-pro", name: "Gemini 1.5 Pro", desc: "سياق واسع وفهم دقيق للجمل الطويلة", badge: "سياق كبير", group: "general" },
  { key: "gemini-1.5-flash", name: "Gemini 1.5 Flash", desc: "نموذج فلاش القياسي الكلاسيكي", badge: "مستقر", group: "general" }
];

// Interactive Exercise Checklist Widget Component
// Helper to resolve speaker avatar and name from exercise personas or user
const resolveSpeakerInfo = (speakerName?: string, personas?: ExercisePersona[]) => {
  if (!speakerName) return null;
  const sName = speakerName.trim();
  const lowerS = sName.toLowerCase();

  // Check if it represents user/learner
  if (["المستخدم", "أنت", "المتعلم", "المتعلّم", "الزبون", "العميل", "المشتري", "user", "learner", "you", "me"].some(k => lowerS.includes(k))) {
    return {
      name: sName,
      avatar: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=250&q=80",
      isUser: true,
    };
  }

  // Find matching persona in exercisePersonas
  if (personas && personas.length > 0) {
    // 1. Direct name match
    let matched = personas.find(p => {
      const pName = p.name.trim().toLowerCase();
      if (pName === lowerS || pName.includes(lowerS) || lowerS.includes(pName)) return true;
      const baseName = pName.split("(")[0].trim().toLowerCase();
      if (baseName && (baseName.includes(lowerS) || lowerS.includes(baseName))) return true;
      return false;
    });

    // 2. Job / Role match
    if (!matched) {
      matched = personas.find(p => {
        const pJob = (p.job || "").trim().toLowerCase();
        if (pJob && (pJob.includes(lowerS) || lowerS.includes(pJob))) return true;
        return false;
      });
    }

    // 3. Fallback to first exercise persona for non-user steps
    if (!matched && personas.length > 0) {
      matched = personas[0];
    }

    if (matched) {
      let avatar = matched.avatar;
      // If avatar is missing or emoji or "🎭", pick deterministic portrait photo
      if (!avatar || (!avatar.startsWith("http") && !avatar.startsWith("data:"))) {
        const hash = Math.abs(matched.name.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0));
        avatar = DEFAULT_AVATAR_PHOTOS[hash % DEFAULT_AVATAR_PHOTOS.length];
      }
      return {
        name: matched.name,
        avatar: avatar,
        isUser: false,
      };
    }
  }

  // Fallback if no persona array matched
  const hash = Math.abs(sName.split("").reduce((acc, c) => acc + c.charCodeAt(0), 0));
  return {
    name: sName,
    avatar: DEFAULT_AVATAR_PHOTOS[hash % DEFAULT_AVATAR_PHOTOS.length],
    isUser: false,
  };
};

const ExerciseChecklistWidget: React.FC<{
  session: CorrectorSession;
  onToggleStep: (stepId: string) => void;
  isDark?: boolean;
  darkTheme?: DarkThemePalette;
}> = ({ session, onToggleStep, isDark = false, darkTheme }) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const activeStepRef = useRef<HTMLDivElement | null>(null);

  if (!session.exerciseChecklist || session.exerciseChecklist.length === 0) {
    return null;
  }

  const checklist = session.exerciseChecklist;
  const completedCount = checklist.filter((item) => item.isCompleted).length;
  const totalCount = checklist.length;
  const progressPercent = Math.round((completedCount / totalCount) * 100);
  const isAllCompleted = session.isExerciseCompleted || completedCount === totalCount;

  // Find first uncompleted step (current active step)
  const activeStepId = checklist.find((item) => !item.isCompleted)?.id;

  // Auto-scroll to current active step location when checklist is shown
  useEffect(() => {
    if (isExpanded && activeStepRef.current) {
      activeStepRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [isExpanded, activeStepId]);

  return (
    <div
      className={`border rounded-2xl p-3.5 space-y-3 font-sans text-right my-2 animate-fade-in ${
        isDark
          ? `${darkTheme?.surface.cardBg || "bg-white/[0.03]"} ${darkTheme?.surface.cardBorder || "border-white/[0.08]"} ${darkTheme?.bodyText.bodyClass || "text-slate-100"}`
          : "bg-slate-50 border-slate-200 text-slate-900"
      }`}
    >
      {/* Clean Minimalist Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div
            className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
              isDark
                ? `${darkTheme?.buttonAccent.accentSoftCardClass || "bg-white/[0.06] border-white/15"} ${darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]"}`
                : "bg-blue-50 border-blue-200 text-[#004ac6]"
            }`}
          >
            <CheckSquare className="w-4 h-4" />
          </div>
          <h4 className={`font-bold text-xs sm:text-sm flex items-center gap-1.5 ${isDark ? (darkTheme?.headingBold.h1Class || "text-white") : "text-slate-900"}`}>
            <span>خطوات التمرين</span>
            <span className={`text-xs font-medium tabular-nums ${isDark ? (darkTheme?.surface.mutedText || "text-slate-400") : "text-slate-500"}`}>
              ({completedCount}/{totalCount})
            </span>
          </h4>
        </div>

        <div className="flex items-center gap-2">
          <div
            className={`text-xs font-semibold border px-2 py-0.5 rounded-md tabular-nums ${
              isDark
                ? "text-emerald-300 bg-emerald-500/15 border-emerald-500/30"
                : "text-emerald-700 bg-emerald-50 border-emerald-200"
            }`}
          >
            {progressPercent}%
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className={`p-1 rounded-lg transition-colors cursor-pointer ${
              isDark ? "hover:bg-white/[0.08] text-slate-400 hover:text-white" : "hover:bg-slate-200/70 text-slate-500 hover:text-slate-800"
            }`}
            title={isExpanded ? "طي اللائحة" : "توسيع اللائحة"}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDark ? "bg-white/10" : "bg-slate-200"}`}>
        <div
          className="h-full bg-emerald-500 transition-all duration-500 rounded-full"
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* All Completed Celebration Banner */}
      {isAllCompleted && (
        <div
          className={`p-2.5 border rounded-xl flex items-center gap-2 text-xs font-semibold animate-fade-in ${
            isDark
              ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          <Award className={`w-4 h-4 shrink-0 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
          <span>تم إنجاز كافة خطوات التمرين بنجاح</span>
        </div>
      )}

      {/* Checklist Items list */}
      {isExpanded && (
        <div className={`space-y-2 pt-2 border-t ${isDark ? (darkTheme?.surface.subtleBorder || "border-white/[0.08]") : "border-slate-200"}`}>
          {checklist.map((item, idx) => {
            const isDone = item.isCompleted;
            const isActive = item.id === activeStepId;
            const speakerInfo = resolveSpeakerInfo(item.speakerName, session.exercisePersonas);

            return (
              <div
                key={item.id || idx}
                ref={isActive ? activeStepRef : null}
                onClick={() => onToggleStep(item.id)}
                className={`p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-3 text-xs sm:text-sm relative ${
                  isDone
                    ? isDark
                      ? "bg-white/[0.02] border-white/[0.05] text-slate-500"
                      : "bg-slate-100/70 border-slate-200 text-slate-400"
                    : isActive
                      ? isDark
                        ? `${darkTheme?.buttonAccent.accentSoftCardClass || "bg-white/[0.06]"} ${darkTheme?.buttonAccent.accentBorderClass || "border-[#67C6EE]/40"} ${darkTheme?.headingBold.h1Class || "text-white"}`
                        : "bg-white border-blue-500 ring-1 ring-blue-500/20 text-slate-900 shadow-2xs"
                      : isDark
                        ? `${darkTheme?.surface.cardBg || "bg-white/[0.03]"} ${darkTheme?.surface.cardBorder || "border-white/[0.08]"} ${darkTheme?.bodyText.bodyClass || "text-slate-200"} hover:border-white/20`
                        : "bg-white border-slate-200 text-slate-700 hover:border-slate-300"
                }`}
              >
                {/* Checkbox Icon */}
                <div className="shrink-0 mt-0.5">
                  {isDone ? (
                    <CheckCircle2 className={`w-4 h-4 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                  ) : isActive ? (
                    <div className={`w-4 h-4 rounded-md border-2 flex items-center justify-center ${
                      isDark
                        ? `${darkTheme?.buttonAccent.accentBorderClass || "border-[#67C6EE]"} bg-white/10`
                        : "border-blue-600 bg-blue-50"
                    }`}>
                      <div className={`w-1.5 h-1.5 rounded-full ${isDark ? "bg-current" : "bg-blue-600"}`} />
                    </div>
                  ) : (
                    <div className={`w-4 h-4 rounded-md border ${isDark ? "border-white/25 bg-white/[0.03]" : "border-slate-300 bg-white"}`} />
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                      isDone
                        ? "text-slate-500 line-through"
                        : isActive
                          ? isDark
                            ? (darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]")
                            : "text-[#004ac6]"
                          : isDark
                            ? "text-slate-400"
                            : "text-slate-500"
                    }`}>
                      #{idx + 1}
                    </span>

                    {speakerInfo && (
                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        <PersonaAvatarDisplay avatar={speakerInfo.avatar} name={speakerInfo.name} sizeClass="w-4 h-4 text-[10px]" />
                        <span className={`font-semibold text-xs ${isDone ? "text-slate-500 line-through" : isDark ? "text-slate-200" : "text-slate-700"}`}>
                          {speakerInfo.name}
                        </span>
                      </div>
                    )}

                    {isActive && (
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md mr-auto ${
                          isDark
                            ? `${darkTheme?.buttonAccent.accentSoftCardClass || "bg-white/10"} ${darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]"}`
                            : "text-[#004ac6] bg-blue-50"
                        }`}
                      >
                        الخطوة الحالية
                      </span>
                    )}
                  </div>

                  <p className={`text-xs sm:text-sm leading-relaxed ${
                    isDone
                      ? "text-slate-500 line-through font-normal"
                      : isActive
                        ? isDark
                          ? `${darkTheme?.headingBold.h1Class || "text-white"} font-medium`
                          : "text-slate-900 font-medium"
                        : isDark
                          ? `${darkTheme?.bodyText.secondaryClass || "text-slate-300"} font-normal`
                          : "text-slate-700 font-normal"
                  }`}>
                    {item.objective}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// Sticky Header Bar for Pinned Step & Exercise Context Visibility (Unified Clean Light Surface)
const StickyExerciseHeaderBar: React.FC<{
  session: CorrectorSession;
  onToggleStep: (stepId: string) => void;
  isDark?: boolean;
  darkTheme?: DarkThemePalette;
}> = ({ session, onToggleStep, isDark = false, darkTheme }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isFullSentenceExpanded, setIsFullSentenceExpanded] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  if (session.chatType !== "exercise") return null;

  const checklist = session.exerciseChecklist || [];
  const completedCount = checklist.filter((item) => item.isCompleted).length;
  const totalCount = checklist.length;
  const activeStepIdx = checklist.findIndex((item) => !item.isCompleted);
  const activeStep = activeStepIdx >= 0 ? checklist[activeStepIdx] : null;
  const activeStepNum = activeStepIdx >= 0 ? activeStepIdx + 1 : totalCount;
  const isAllDone = totalCount > 0 && completedCount === totalCount;

  const handleCopyText = (text: string, fieldId: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldId);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleCopyAll = () => {
    const parts = [
      `عنوان التمرين: ${session.exerciseTitle || "تمرين تفاعلي"}`,
      session.exerciseContext ? `سياق التمرين: ${session.exerciseContext}` : "",
      session.exerciseVariables ? `الشروط والمتغيرات: ${session.exerciseVariables}` : "",
      session.userRole ? `دورك: ${session.userRole}` : "",
      session.exercisePersonas && session.exercisePersonas.length > 0
        ? `الشخصيات المشاركة:\n` + session.exercisePersonas.map((p) => `- ${p.name} (${p.job || "شخصية"}): ${p.promptInstructions || ""}`).join("\n")
        : ""
    ].filter(Boolean).join("\n\n");

    navigator.clipboard.writeText(parts);
    setCopiedField("all");
    setTimeout(() => setCopiedField(null), 2000);
  };

  return (
    <>
      <div
        className={`border-b overflow-hidden shrink-0 text-right backdrop-blur-md ${
          isDark
            ? `bg-white/[0.025] ${darkTheme?.surface.subtleBorder || "border-white/[0.07]"} text-slate-100`
            : "bg-white/55 border-slate-200/60 text-slate-900"
        }`}
      >
        {/* Sleek Quiet Exercise Bar */}
        <div className="px-4 sm:px-6 py-2 flex items-center justify-between gap-2.5 select-none">
          <button
            type="button"
            onClick={() => {
              setIsExpanded(!isExpanded);
              setIsFullSentenceExpanded(false);
            }}
            className={`px-2 py-0.5 rounded-lg text-xs font-mono font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer tabular-nums ${
              isDark
                ? "text-[#67C6EE] hover:bg-white/[0.06]"
                : "text-[#004ac6] hover:bg-[#e8f0fe]"
            }`}
            title="عرض خطوات التمرين"
          >
            <span>{isAllDone ? totalCount : activeStepNum}/{totalCount}</span>
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
          </button>

          <div
            onClick={() => {
              setIsFullSentenceExpanded(!isFullSentenceExpanded);
              setIsExpanded(false);
            }}
            className="min-w-0 flex-1 cursor-pointer"
            title={isFullSentenceExpanded ? "اضغط لتقليص النص" : "اضغط لعرض كامل النص"}
          >
            {isAllDone ? (
              <span className="text-xs sm:text-[13px] font-semibold text-emerald-500 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>اكتمل التمرين بنجاح</span>
              </span>
            ) : activeStep ? (
              <span
                className={`font-medium text-[13px] leading-snug ${
                  isDark ? (darkTheme?.headingBold.h1Class || "text-white") : "text-slate-900"
                } ${isFullSentenceExpanded ? "whitespace-normal break-words block" : "truncate block"}`}
              >
                {activeStep.objective}
              </span>
            ) : (
              <p className={`text-[13px] font-medium truncate ${isDark ? "text-slate-300" : "text-slate-700"}`}>
                {session.exerciseContext || "تمرين تفاعلي"}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowInfoModal(true)}
            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              isDark ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-400 hover:text-[#004ac6] hover:bg-white"
            }`}
            title="تفاصيل السيناريو والشخصيات"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>

        {/* Dropdown Tray */}
        {isExpanded && (
          <div
            className={`p-3 border-t max-h-[calc(var(--app-vh)*55)] overflow-y-auto space-y-2.5 ${
              isDark ? `${darkTheme?.surface.drawerBg || "bg-[#12151B]"} ${darkTheme?.surface.subtleBorder || "border-white/[0.08]"}` : "bg-white border-[#dbe8fe]"
            }`}
          >
            <div className="flex items-center justify-between pb-1.5 border-b border-slate-200/20">
              <span className="text-xs font-bold">خطوات التمرين</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowInfoModal(true);
                }}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
                  isDark
                    ? "bg-white/[0.06] hover:bg-white/[0.1] text-blue-300"
                    : "bg-[#f1f6ff] hover:bg-[#e5efff] text-[#004ac6]"
                }`}
              >
                <Info className="w-3.5 h-3.5" />
                <span>تفاصيل السيناريو</span>
              </button>
            </div>
            <ExerciseChecklistWidget session={session} onToggleStep={onToggleStep} isDark={isDark} darkTheme={darkTheme} />
          </div>
        )}
      </div>

      {/* Exercise Info Modal (Theme-Synced) */}
      {showInfoModal && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-fade-in font-sans text-right ${
            isDark ? "bg-black/65" : "bg-slate-900/50"
          }`}
          onClick={() => setShowInfoModal(false)}
          dir="rtl"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative max-w-2xl w-full border rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] ${
              isDark
                ? `${darkTheme?.surface.shellBg || "bg-[#15181E]"} ${darkTheme?.surface.shellBorder || "border-white/10"} ${darkTheme?.bodyText.bodyClass || "text-slate-100"}`
                : "bg-white border-slate-200 text-slate-900"
            }`}
          >
            {/* Modal Header */}
            <div
              className={`p-4 sm:p-5 border-b flex items-center justify-between gap-3 ${
                isDark ? (darkTheme?.surface.subtleBorder || "border-white/[0.08]") : "bg-white border-slate-100"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                    isDark
                      ? `${darkTheme?.buttonAccent.accentSoftCardClass || "bg-white/[0.06] border-white/15"} ${darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]"}`
                      : "bg-blue-50 border-blue-100 text-[#004ac6]"
                  }`}
                >
                  <Info className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className={`text-sm sm:text-base font-bold truncate ${isDark ? (darkTheme?.headingBold.h1Class || "text-white") : "text-slate-900"}`}>
                    {session.exerciseTitle || "تفاصيل سيناريو التمرين"}
                  </h3>
                  <p className={`text-xs font-normal ${isDark ? (darkTheme?.surface.mutedText || "text-slate-400") : "text-slate-500"}`}>
                    معلومات التمرين والشخصيات الكاملة
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyAll}
                  className={`px-3 py-1.5 border text-xs font-medium rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isDark
                      ? `${darkTheme?.surface.cardBg || "bg-white/[0.05]"} ${darkTheme?.surface.cardHoverBg || "hover:bg-white/[0.1]"} text-slate-200 ${darkTheme?.surface.cardBorder || "border-white/10"}`
                      : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  {copiedField === "all" ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                      <span className={isDark ? "text-emerald-300" : "text-emerald-700"}>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className={`w-3.5 h-3.5 ${isDark ? "text-slate-400" : "text-slate-500"}`} />
                      <span className="hidden sm:inline">نسخ الكل</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowInfoModal(false)}
                  className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                    isDark ? "hover:bg-white/[0.08] text-slate-400 hover:text-white" : "hover:bg-slate-100 text-slate-400 hover:text-slate-700"
                  }`}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs sm:text-sm leading-relaxed">
              {/* Scenario Context */}
              {session.exerciseContext && (
                <div
                  className={`border rounded-xl p-4 space-y-2 ${
                    isDark ? `${darkTheme?.surface.cardBg || "bg-white/[0.03]"} ${darkTheme?.surface.cardBorder || "border-white/[0.08]"}` : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-semibold text-xs sm:text-sm ${isDark ? (darkTheme?.headingBold.h1Class || "text-white") : "text-slate-900"}`}>
                      سياق التمرين والجملة الرئيسية
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(session.exerciseContext!, "context")}
                      className={`p-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium ${
                        isDark ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/70"
                      }`}
                      title="نسخ السياق"
                    >
                      {copiedField === "context" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedField === "context" ? "تم النسخ" : "نسخ"}</span>
                    </button>
                  </div>
                  <p className={`font-normal leading-relaxed ${isDark ? (darkTheme?.bodyText.bodyClass || "text-slate-200") : "text-slate-700"}`}>
                    {session.exerciseContext}
                  </p>
                </div>
              )}

              {/* Variables / Conditions */}
              {session.exerciseVariables && (
                <div
                  className={`border rounded-xl p-4 space-y-2 ${
                    isDark ? `${darkTheme?.surface.cardBg || "bg-white/[0.03]"} ${darkTheme?.surface.cardBorder || "border-white/[0.08]"}` : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-semibold text-xs sm:text-sm ${isDark ? (darkTheme?.headingBold.h1Class || "text-white") : "text-slate-900"}`}>
                      الشروط والمتغيرات المطلوبة
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(session.exerciseVariables!, "variables")}
                      className={`p-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium ${
                        isDark ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/70"
                      }`}
                      title="نسخ الشروط"
                    >
                      {copiedField === "variables" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedField === "variables" ? "تم النسخ" : "نسخ"}</span>
                    </button>
                  </div>
                  <p className={`font-normal leading-relaxed ${isDark ? (darkTheme?.bodyText.bodyClass || "text-slate-200") : "text-slate-700"}`}>
                    {session.exerciseVariables}
                  </p>
                </div>
              )}

              {/* Personas Grid */}
              {session.exercisePersonas && session.exercisePersonas.length > 0 && (
                <div className="space-y-2.5">
                  <span className={`font-semibold text-xs sm:text-sm block ${isDark ? (darkTheme?.headingBold.h1Class || "text-white") : "text-slate-900"}`}>
                    الشخصيات المشاركة ({session.exercisePersonas.length})
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {session.exercisePersonas.map((persona, pIdx) => (
                      <div
                        key={persona.id || pIdx}
                        className={`border rounded-xl p-3 flex items-start justify-between gap-3 ${
                          isDark ? `${darkTheme?.surface.cardBg || "bg-white/[0.03]"} ${darkTheme?.surface.cardBorder || "border-white/[0.08]"}` : "bg-white border-slate-200"
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <PersonaAvatarDisplay avatar={persona.avatar} name={persona.name} sizeClass="w-10 h-10 text-lg" />
                          <div className="space-y-0.5 min-w-0">
                            <h4 className={`font-bold text-xs sm:text-sm truncate ${isDark ? (darkTheme?.headingBold.h1Class || "text-white") : "text-slate-900"}`}>{persona.name}</h4>
                            {persona.job && (
                              <p className={`text-xs font-medium truncate ${isDark ? (darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]") : "text-[#004ac6]"}`}>{persona.job}</p>
                            )}
                            {persona.promptInstructions && (
                              <p className={`text-xs line-clamp-2 leading-snug mt-1 ${isDark ? (darkTheme?.surface.mutedText || "text-slate-400") : "text-slate-500"}`}>
                                {persona.promptInstructions}
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopyText(`${persona.name} (${persona.job || "شخصية"}): ${persona.promptInstructions || ""}`, `p_${pIdx}`)}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                            isDark ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                          }`}
                          title="نسخ تفاصيل الشخصية"
                        >
                          {copiedField === `p_${pIdx}` ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* User Role */}
              {session.userRole && (
                <div
                  className={`border rounded-xl p-3.5 flex items-center justify-between gap-2 ${
                    isDark
                      ? `${darkTheme?.buttonAccent.accentSoftCardClass || "bg-white/[0.05]"} ${darkTheme?.buttonAccent.accentBorderClass || "border-[#67C6EE]/25"}`
                      : "bg-blue-50/70 border-blue-200"
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs sm:text-sm">
                    <span className={`font-semibold ${isDark ? (darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]") : "text-[#004ac6]"}`}>دورك المقترح:</span>
                    <span className={`font-normal ${isDark ? (darkTheme?.bodyText.bodyClass || "text-slate-100") : "text-slate-900"}`}>{session.userRole}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(session.userRole!, "userRole")}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium shrink-0 ${
                      isDark
                        ? `${darkTheme?.buttonAccent.accentTextClass || "text-[#67C6EE]"} hover:bg-white/[0.08]`
                        : "text-[#004ac6] hover:bg-blue-100"
                    }`}
                  >
                    {copiedField === "userRole" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedField === "userRole" ? "تم النسخ" : "نسخ"}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div
              className={`p-3 sm:p-4 border-t flex items-center justify-end ${
                isDark ? `${darkTheme?.surface.drawerBg || "bg-white/[0.02]"} ${darkTheme?.surface.subtleBorder || "border-white/[0.08]"}` : "bg-slate-50 border-slate-100"
              }`}
            >
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className={`px-5 py-2 font-semibold text-xs rounded-xl transition-colors cursor-pointer ${
                  isDark
                    ? (darkTheme?.buttonAccent.primaryBtnClass || "bg-[#67C6EE] text-[#090B0E]")
                    : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                }`}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const AICorrectorWorkspace: React.FC<AICorrectorWorkspaceProps> = ({
  onToggleSidebar,
  onBackToLibrary,
  onImportCards,
  folders = []
}) => {
  const { authFetch } = useAuth();
  // Load saved sessions from localStorage
  const [sessions, setSessions] = useState<CorrectorSession[]>(() => {
    try {
      const saved = localStorage.getItem("ai_corrector_sessions");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem("ai_corrector_active_session_id");
      return saved || "";
    } catch {
      return "";
    }
  });

  const [targetLanguage, setTargetLanguage] = useState<string>("German");
  const [targetLevel, setTargetLevel] = useState<string>(() => {
    try {
      return localStorage.getItem("ai_corrector_target_level") || "B1.1";
    } catch {
      return "B1.1";
    }
  });
  const [inputText, setInputText] = useState("");
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [importedSessionId, setImportedSessionId] = useState<string | null>(null);
  const [showFolderPickerForMsg, setShowFolderPickerForMsg] = useState<string | null>(null);
  const [selectedTargetFolderId, setSelectedTargetFolderId] = useState<string>("");
  const [cardToastMessage, setCardToastMessage] = useState<string | null>(null);

  // Interactive AI Sentence Chat Modal State
  const [activeChatSentenceCard, setActiveChatSentenceCard] = useState<any>(null);

  const handleOpenSentenceChat = (text: string, translation?: string) => {
    if (!text || !text.trim()) return;
    setActiveChatSentenceCard({
      id: "corrector_sentence_" + Date.now(),
      frontText: text.trim(),
      backText: translation || "",
      germanText: text.trim(),
      primaryText: text.trim(),
      text: text.trim(),
      arabicText: translation || "",
      translation: translation || "",
      folderId: "",
      createdAt: new Date().toISOString(),
      streak: 0
    });
  };

  // Personas State & Management
  const [personas, setPersonas] = useState<Persona[]>(() => {
    try {
      const saved = localStorage.getItem("ai_corrector_personas");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return DEFAULT_PERSONAS;
  });

  const [activePersonaId, setActivePersonaId] = useState<string>(() => {
    try {
      return localStorage.getItem("ai_corrector_active_persona_id") || DEFAULT_PERSONAS[0].id;
    } catch {
      return DEFAULT_PERSONAS[0].id;
    }
  });

  const [showPersonaModal, setShowPersonaModal] = useState(false);
  const [editingPersona, setEditingPersona] = useState<Partial<Persona> | null>(null);
  const [isNewPersona, setIsNewPersona] = useState(false);
  const [confirmResetPersonas, setConfirmResetPersonas] = useState(false);

  // Avatar Selection & DuckDuckGo Image Search State
  const [avatarTab, setAvatarTab] = useState<"duckduckgo" | "link" | "emoji">("duckduckgo");
  const [ddgSearchQuery, setDdgSearchQuery] = useState("");
  const [ddgResults, setDdgResults] = useState<Array<{ title: string; image: string; thumbnail: string; source?: string }>>([]);
  const [ddgLoading, setDdgLoading] = useState(false);

  // AI Persona Auto Generator State
  const [aiPersonaPrompt, setAiPersonaPrompt] = useState("");
  const [isGeneratingAiPersona, setIsGeneratingAiPersona] = useState(false);
  const [aiPersonaError, setAiPersonaError] = useState<string | null>(null);
  const [aiPersonaSuccess, setAiPersonaSuccess] = useState<string | null>(null);

  const handleGeneratePersonaAI = async () => {
    if (!aiPersonaPrompt.trim()) return;
    setIsGeneratingAiPersona(true);
    setAiPersonaError(null);
    setAiPersonaSuccess(null);
    try {
      const savedGeminiKey = localStorage.getItem("settings_gemini_api_key") || "";
      const savedGroqKey = localStorage.getItem("settings_groq_api_key") || "";
      const activeModelForPersona = buttonModels?.persona || selectedModel || "gemini-3.6-flash";

      const res = await fetch("/api/generate-persona-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: aiPersonaPrompt.trim(),
          geminiApiKey: savedGeminiKey,
          groqApiKey: savedGroqKey,
          userApiKey: savedGeminiKey,
          customApiKey: activeModelForPersona.includes("groq") ? savedGroqKey : savedGeminiKey,
          selectedModel: activeModelForPersona
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "فشل توليد الشخصية بالذكاء الاصطناعي");
      }

      const p = data.persona || {};
      const generatedAvatar = safeStr(p.avatar) || safeStr(p.emoji) || "🎭";
      setEditingPersona((prev) => ({
        ...prev,
        name: safeStr(p.name) || safeStr(prev?.name) || "شخصية جديدة",
        job: safeStr(p.job) || safeStr(prev?.job) || "شخصية محادثة",
        age: safeStr(p.age) || safeStr(prev?.age) || "25 سنة",
        origin: safeStr(p.origin) || safeStr(prev?.origin) || "عالمي",
        relationship: safeStr(p.relationship) || safeStr(prev?.relationship) || "",
        toneStyle: safeStr(p.toneStyle) || safeStr(prev?.toneStyle) || "ودود وعفوي",
        backgroundTopics: safeStr(p.backgroundTopics) || safeStr(prev?.backgroundTopics) || "محادثات يومية عامة",
        gender: p.gender === "male" || p.gender === "female" ? p.gender : prev?.gender,
        voiceURI: safeStr(p.voiceURI) || prev?.voiceURI || "",
        avatar: generatedAvatar
      }));

      setAiPersonaSuccess(`تم توليد واكتشاف تفاصيل "${safeStr(p.name) || 'الشخصية'}" بنجاح!`);

      // Set avatar tab to duckduckgo and auto-load search options
      setAvatarTab("duckduckgo");
      if (p.imageSearchQuery) {
        setDdgSearchQuery(p.imageSearchQuery);
        handleSearchDdgImages(p.imageSearchQuery);
      }
    } catch (err: any) {
      console.error("AI Persona Gen Error:", err);
      setAiPersonaError(err.message || "حدث خطأ غير متوقع أثناء توليد الشخصية.");
    } finally {
      setIsGeneratingAiPersona(false);
    }
  };

  const handleSearchDdgImages = async (queryText?: string) => {
    const q = (queryText || ddgSearchQuery || editingPersona?.name || "avatar portrait").trim();
    if (!q) return;
    setDdgLoading(true);
    try {
      const res = await fetch(`/api/duckduckgo-images?q=${encodeURIComponent(q)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.results && Array.isArray(data.results)) {
          setDdgResults(data.results);
        }
      }
    } catch (e) {
      console.error("Failed to fetch DDG images:", e);
    } finally {
      setDdgLoading(false);
    }
  };

  // Sync personas & activePersonaId to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("ai_corrector_personas", JSON.stringify(personas));
    } catch (e) {
      console.error(e);
    }
  }, [personas]);

  useEffect(() => {
    try {
      localStorage.setItem("ai_corrector_active_persona_id", activePersonaId);
    } catch (e) {
      console.error(e);
    }
  }, [activePersonaId]);

  const activePersona = personas.find((p) => p.id === activePersonaId) || personas[0] || DEFAULT_PERSONAS[0];

  // Helper to select persona and bind it specifically to the active conversation session
  const handleSelectPersonaForSession = (personaId: string) => {
    setActivePersonaId(personaId);
    if (activeSessionId) {
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSessionId ? { ...s, personaId } : s))
      );
    }
  };

  const fetchAlignedImagesForQueries = async (
    queries: string[]
  ): Promise<{ imageUrls: string[]; imageQueries: string[] }> => {
    if (!queries || queries.length === 0) return { imageUrls: [], imageQueries: [] };
    const validQueries = queries.map((q) => (q || "").trim()).filter(Boolean);
    if (validQueries.length === 0) return { imageUrls: [], imageQueries: [] };
    try {
      const pairs = await Promise.all(
        validQueries.map(async (query) => {
          try {
            const workingUrl = await pickFirstWorkingImageForQuery(query);
            return workingUrl ? { url: workingUrl, query } : null;
          } catch {
            return null;
          }
        })
      );
      const validPairs = pairs.filter((p): p is { url: string; query: string } => Boolean(p));
      return {
        imageUrls: validPairs.map((p) => p.url),
        imageQueries: validPairs.map((p) => p.query)
      };
    } catch (err) {
      console.error("Error fetching aligned images for persona queries:", err);
      return { imageUrls: [], imageQueries: [] };
    }
  };

  const fetchImagesForQueries = async (queries: string[]): Promise<string[]> => {
    const res = await fetchAlignedImagesForQueries(queries);
    return res.imageUrls;
  };

  const handleSavePersona = (personaData: Partial<Persona> | null) => {
    if (!personaData) return;
    const pName = safeStr(personaData.name);
    if (!pName) return;

    const pAvatar = safeStr(personaData.avatar) || "🎭";
    const pJob = safeStr(personaData.job) || "شخصية محادثة";
    const pAge = safeStr(personaData.age) || "25 سنة";
    const pOrigin = safeStr(personaData.origin) || "عالمي";
    const pRel = safeStr(personaData.relationship);
    const pTone = safeStr(personaData.toneStyle) || "ودود وعفوي";
    const pBg = safeStr(personaData.backgroundTopics) || "محادثات يومية عامة";
    const pVoice = safeStr(personaData.voiceURI) || undefined;
    const pGender = personaData.gender;

    if (isNewPersona || !personaData.id) {
      const newP: Persona = {
        id: `persona-custom-${Date.now()}`,
        name: pName,
        avatar: pAvatar,
        job: pJob,
        age: pAge,
        origin: pOrigin,
        relationship: pRel,
        toneStyle: pTone,
        backgroundTopics: pBg,
        voiceURI: pVoice,
        gender: pGender,
        isDefault: false
      };
      setPersonas((prev) => {
        const next = [...prev, newP];
        try {
          localStorage.setItem("ai_corrector_personas", JSON.stringify(next));
        } catch (e) {
          console.error(e);
        }
        return next;
      });
      handleSelectPersonaForSession(newP.id);
    } else {
      const updatedPersona: Persona = {
        id: personaData.id,
        name: pName,
        avatar: pAvatar,
        job: pJob,
        age: pAge,
        origin: pOrigin,
        relationship: pRel,
        toneStyle: pTone,
        backgroundTopics: pBg,
        voiceURI: pVoice,
        gender: pGender,
        isDefault: personaData.isDefault || false
      };
      setPersonas((prev) => {
        const next = prev.map((p) => (p.id === personaData.id ? updatedPersona : p));
        try {
          localStorage.setItem("ai_corrector_personas", JSON.stringify(next));
        } catch (e) {
          console.error(e);
        }
        return next;
      });
      handleSelectPersonaForSession(updatedPersona.id);

      // Update personaReply details across all saved sessions when persona is modified
      setSessions((prevSessions) =>
        prevSessions.map((session) => ({
          ...session,
          messages: session.messages.map((m) => {
            if (
              m.personaReply &&
              (m.personaReply.personaId === personaData.id ||
                m.personaReply.personaName?.trim().toLowerCase() === personaData.name?.trim().toLowerCase())
            ) {
              return {
                ...m,
                personaReply: {
                  ...m.personaReply,
                  personaId: updatedPersona.id,
                  personaName: updatedPersona.name,
                  personaAvatar: updatedPersona.avatar,
                  personaJob: updatedPersona.job
                }
              };
            }
            return m;
          })
        }))
      );
    }
    setEditingPersona(null);
    setIsNewPersona(false);
    setAiPersonaSuccess(null);
  };

  const handleDeletePersona = (id: string) => {
    const filtered = personas.filter((p) => p.id !== id);
    if (filtered.length === 0) return;
    setPersonas(filtered);
    if (activePersonaId === id) {
      handleSelectPersonaForSession(filtered[0].id);
    }
  };

  // Settings & Language Assistant Unified Theme State
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showMobileSettingsMenu, setShowMobileSettingsMenu] = useState(false);
  const [showSimplePersonaModal, setShowSimplePersonaModal] = useState(false);
  const [showSessionsModal, setShowSessionsModal] = useState(false);
  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const [isComposerMenuOpen, setIsComposerMenuOpen] = useState(false);
  const [activeMediaMsgId, setActiveMediaMsgId] = useState<string | null>(null);
  const [isMediaPanelOpen, setIsMediaPanelOpen] = useState<boolean>(true);
  const [isMobileMediaSheetOpen, setIsMobileMediaSheetOpen] = useState<boolean>(false);
  const [activeMediaImageUrl, setActiveMediaImageUrl] = useState<string>("");
  const MIC_WAVEFORM_BARS = 54;
  const [micState, setMicState] = useState<"idle" | "recording" | "transcribing">("idle");
  const [micElapsedSec, setMicElapsedSec] = useState<number>(0);
  const [micAudioLevel, setMicAudioLevel] = useState<number>(0);
  const [micWaveform, setMicWaveform] = useState<number[]>(() => Array(54).fill(0));
  const [micError, setMicError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const levelRafRef = useRef<number | null>(null);
  const micTimerIntervalRef = useRef<number | null>(null);
  const stopTailTimeoutRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const peakMicLevelRef = useRef<number>(0);
  const analyserFramesCountRef = useRef<number>(0);
  const recordingRunIdRef = useRef<number>(0);
  const discardNextStopRef = useRef<boolean>(false);
  const autoSendAfterMicRef = useRef<boolean>(false);
  const lastWavePushRef = useRef<number>(0);
  const transcribeAbortRef = useRef<AbortController | null>(null);
  const pausedAudioByMicRef = useRef<HTMLAudioElement | null>(null);
  const inputTextRef = useRef<string>(inputText);
  useEffect(() => {
    inputTextRef.current = inputText;
  }, [inputText]);
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(36, Math.min(el.scrollHeight, 144))}px`;
  }, [inputText, micState]);
  const [composerMode, setComposerMode] = useState<"persona" | "correct" | "chat">("persona");
  const [showSpecialChars, setShowSpecialChars] = useState<boolean>(() => {
    try {
      return localStorage.getItem("ai_corrector_show_special_chars") === "true";
    } catch {
      return false;
    }
  });

  const [chatTheme, setChatTheme] = useState<"light" | "dark">(() => {
    try {
      const saved = localStorage.getItem("settings_review_chat_theme_v2");
      if (saved === "dark" || saved === "light") return saved;
    } catch {}
    return "dark";
  });
  const isDarkChat = chatTheme === "dark";

  const [tempDarkSelection, setTempDarkSelection] = useState<TempDarkSelection>(() => {
    try {
      const saved = localStorage.getItem("temp_dark_style_selection_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object" && parsed.presetId) {
          return { ...DEFAULT_TEMP_DARK_SELECTION, ...parsed };
        }
      }
    } catch {}
    return DEFAULT_TEMP_DARK_SELECTION;
  });
  const activeDarkTheme = resolveDarkTheme(tempDarkSelection);

  const toggleChatTheme = () => {
    const next = isDarkChat ? "light" : "dark";
    setChatTheme(next);
    try {
      localStorage.setItem("settings_review_chat_theme_v2", next);
      window.dispatchEvent(new Event("app_settings_changed"));
    } catch {}
  };

  useEffect(() => {
    const syncAssistantTheme = () => {
      try {
        const savedTheme = localStorage.getItem("settings_review_chat_theme_v2");
        if (savedTheme === "dark" || savedTheme === "light") {
          setChatTheme(savedTheme);
        }
        const savedSel = localStorage.getItem("temp_dark_style_selection_v1");
        if (savedSel) {
          const parsed = JSON.parse(savedSel);
          if (parsed && typeof parsed === "object" && parsed.presetId) {
            setTempDarkSelection({ ...DEFAULT_TEMP_DARK_SELECTION, ...parsed });
          }
        }
      } catch {}
    };
    window.addEventListener("app_settings_changed", syncAssistantTheme);
    window.addEventListener("storage", syncAssistantTheme);
    return () => {
      window.removeEventListener("app_settings_changed", syncAssistantTheme);
      window.removeEventListener("storage", syncAssistantTheme);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("ai_corrector_show_special_chars", String(showSpecialChars));
    } catch {}
  }, [showSpecialChars]);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [selectedChatType, setSelectedChatType] = useState<"free" | "exercise">("free");
  const [selectedPersonaForNewChat, setSelectedPersonaForNewChat] = useState<string>("");
  const [selectedPersonasForNewChat, setSelectedPersonasForNewChat] = useState<string[]>([]);
  const [exerciseContext, setExerciseContext] = useState<string>("");
  const [exerciseVariables, setExerciseVariables] = useState<string>("");
  const [showExercisePersonasPreviewModal, setShowExercisePersonasPreviewModal] = useState(false);
  const [isGeneratingExercisePersonas, setIsGeneratingExercisePersonas] = useState(false);
  const [personaGenWarnings, setPersonaGenWarnings] = useState<string[]>([]);
  const [personaGenUsedModel, setPersonaGenUsedModel] = useState<string>("");
  const [personaGenError, setPersonaGenError] = useState<string | null>(null);
  const [generatedExerciseData, setGeneratedExerciseData] = useState<{
    exerciseTitle: string;
    userRole: string;
    checklist?: ExerciseChecklistItem[];
    personas: ExercisePersona[];
  } | null>(null);

  const handleToggleChecklistStep = (stepId: string) => {
    if (!activeSessionId) return;
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeSessionId || !s.exerciseChecklist) return s;
        const updated = s.exerciseChecklist.map((item) => {
          if (item.id === stepId) {
            return { ...item, isCompleted: !item.isCompleted };
          }
          return item;
        });
        const allDone = updated.every((item) => item.isCompleted);
        return {
          ...s,
          exerciseChecklist: updated,
          isExerciseCompleted: allDone
        };
      })
    );
  };
  const [showLangLevelModal, setShowLangLevelModal] = useState(false);
  const [showButtonModelsModal, setShowButtonModelsModal] = useState(false);
  const [showQuickAccessModal, setShowQuickAccessModal] = useState(false);
  const [showQuickModelMenu, setShowQuickModelMenu] = useState(false);
  const [quickMenuAction, setQuickMenuAction] = useState<"correct" | "chat" | "persona">("correct");

  // Quick Access Models Selection (Up to 5)
  const [quickAccessModels, setQuickAccessModels] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("ai_corrector_quick_access_models");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(0, 5);
      }
    } catch {}
    return [
      "gemini-3.6-flash",
      "gemini-3.5-flash-lite",
      "groq-llama-3.3-70b",
      "grok-2",
      "gemini-1.5-pro"
    ];
  });

  // Sync quickAccessModels to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("ai_corrector_quick_access_models", JSON.stringify(quickAccessModels));
    } catch (e) {
      console.error("Failed to save quick access models:", e);
    }
  }, [quickAccessModels]);

  // Long-press and right-click handlers for execution buttons
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressRef = useRef<boolean>(false);

  const handleButtonTouchStart = (mode: "correct" | "chat" | "persona") => {
    isLongPressRef.current = false;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      setQuickMenuAction(mode);
      setShowQuickModelMenu(true);
    }, 450);
  };

  const handleButtonTouchEnd = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleButtonClick = (e: React.MouseEvent, mode: "correct" | "chat" | "persona") => {
    if (isLongPressRef.current) {
      e.preventDefault();
      e.stopPropagation();
      isLongPressRef.current = false;
      return;
    }
    handleSendMessage(mode);
  };

  const handleButtonContextMenu = (e: React.MouseEvent, mode: "correct" | "chat" | "persona") => {
    e.preventDefault();
    e.stopPropagation();
    setQuickMenuAction(mode);
    setShowQuickModelMenu(true);
  };
  const [buttonModels, setButtonModels] = useState<{
    correct: string;
    chat: string;
    persona: string;
    exerciseAnalysis: string;
    makeCard: string;
    suggestReply: string;
  }>(() => {
    try {
      const saved = localStorage.getItem("ai_corrector_button_models");
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          correct: parsed.correct || "gemini-3.6-flash",
          chat: parsed.chat || "gemini-3.5-flash-lite",
          persona: parsed.persona || "gemini-3.6-flash",
          exerciseAnalysis: parsed.exerciseAnalysis || "gemini-3.6-flash",
          makeCard: parsed.makeCard || "gemini-2.5-flash",
          suggestReply: parsed.suggestReply || "gemini-3.5-flash-lite"
        };
      }
    } catch {
      // Fallback defaults
    }
    return {
      correct: "gemini-3.6-flash",
      chat: "gemini-3.5-flash-lite",
      persona: "gemini-3.6-flash",
      exerciseAnalysis: "gemini-3.6-flash",
      makeCard: "gemini-2.5-flash",
      suggestReply: "gemini-3.5-flash-lite"
    };
  });
  const [replySuggestions, setReplySuggestions] = useState<
    Array<{ text: string; translationAr: string; toneLabel?: string }>
  >([]);
  const [isSuggestingReplies, setIsSuggestingReplies] = useState(false);
  const [suggestReplyError, setSuggestReplyError] = useState<string | null>(null);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingSessionTitle, setEditingSessionTitle] = useState<string>("");
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    try {
      return localStorage.getItem("ai_corrector_selected_model") || "gemini-3.6-flash";
    } catch {
      return "gemini-3.6-flash";
    }
  });
  const [speechRate, setSpeechRate] = useState<number>(() => {
    try {
      return Number(localStorage.getItem("ai_corrector_speech_rate")) || 1.0;
    } catch {
      return 1.0;
    }
  });
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>(() => {
    try {
      return localStorage.getItem("ai_corrector_voice_uri") || "";
    } catch {
      return "";
    }
  });
  const [autoSpeak, setAutoSpeak] = useState<boolean>(() => {
    try {
      return localStorage.getItem("ai_corrector_auto_speak") === "true";
    } catch {
      return false;
    }
  });

  const [autoSlideInterval, setAutoSlideInterval] = useState<number>(() => {
    try {
      const saved = localStorage.getItem("ai_corrector_auto_slide_interval");
      if (saved !== null) return Number(saved);
    } catch {}
    return 0;
  });

  const [enablePersonaCorrection, setEnablePersonaCorrection] = useState<boolean>(() => {
    try {
      return localStorage.getItem("ai_corrector_enable_persona_correction") !== "false";
    } catch {
      return true;
    }
  });

  const [enableInterPersonaDialogue, setEnableInterPersonaDialogue] = useState<boolean>(() => {
    try {
      return localStorage.getItem("ai_corrector_inter_persona_dialogue") !== "false";
    } catch {
      return true;
    }
  });

  const [latestListenStyle, setLatestListenStyle] = useState<LatestListenStyle>(() => {
    try {
      const saved = localStorage.getItem("ai_corrector_temp_listen_style") as LatestListenStyle | null;
      if (saved && LATEST_LISTEN_STYLES.some((s) => s.id === saved)) {
        return saved;
      }
      return "right_rail_pill";
    } catch {
      return "right_rail_pill";
    }
  });

  const [activeCorrectionModalData, setActiveCorrectionModalData] = useState<{
    corr: CorrectorAnalysis;
    msgId: string;
    userText?: string;
    targetLanguage: string;
  } | null>(null);

  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [installedPiperModels, setInstalledPiperModels] = useState<any[]>([]);
  const [catalogPiperModels, setCatalogPiperModels] = useState<any[]>([]);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeAudioBlobUrlRef = useRef<string | null>(null);
  const prefetchedAudioRef = useRef<{
    key: string;
    objectUrl: string | null;
    objectUrlPromise: Promise<string | null>;
    abortController: AbortController;
  } | null>(null);
  const speechSequenceTokenRef = useRef<number>(0);
  const speechQueueTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const handoffTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [activeSpeakingInfo, setActiveSpeakingInfo] = useState<SpeakingMeta | null>(null);
  const [dualSpeechHandoff, setDualSpeechHandoff] = useState<{
    phase: "returning" | "restarting";
    step: 2;
    msgId: string;
  } | null>(null);
  const triggeredGreetingsRef = useRef<Set<string>>(new Set());

  // Pagination & Scroll State
  const [visibleMessagesCount, setVisibleMessagesCount] = useState<number>(10);
  const prevSessionIdRef = useRef<string>("");
  const prevMessagesLengthRef = useRef<number>(0);

  // Sync settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("ai_corrector_selected_model", selectedModel);
      localStorage.setItem("ai_corrector_speech_rate", String(speechRate));
      localStorage.setItem("ai_corrector_voice_uri", selectedVoiceURI);
      localStorage.setItem("ai_corrector_auto_speak", String(autoSpeak));
      localStorage.setItem("ai_corrector_auto_slide_interval", String(autoSlideInterval));
      localStorage.setItem("ai_corrector_enable_persona_correction", String(enablePersonaCorrection));
      localStorage.setItem("ai_corrector_inter_persona_dialogue", String(enableInterPersonaDialogue));
      localStorage.setItem("ai_corrector_temp_listen_style", latestListenStyle);
      localStorage.setItem("ai_corrector_button_models", JSON.stringify(buttonModels));
    } catch (e) {
      console.error("Failed to save AI corrector settings:", e);
    }
  }, [selectedModel, speechRate, selectedVoiceURI, autoSpeak, autoSlideInterval, enablePersonaCorrection, enableInterPersonaDialogue, latestListenStyle, buttonModels]);

  // Fetch installed and catalog Piper TTS models from server
  useEffect(() => {
    const fetchTtsModels = async () => {
      try {
        const [resInst, resCat] = await Promise.all([
          fetch("/api/tts/models").then((r) => (r.ok ? r.json() : null)).catch(() => null),
          fetch("/api/tts/catalog").then((r) => (r.ok ? r.json() : null)).catch(() => null)
        ]);
        if (resInst?.models) setInstalledPiperModels(resInst.models);
        if (resCat) {
          const catList = Array.isArray(resCat) ? resCat : (resCat.models || resCat.catalog || []);
          setCatalogPiperModels(catList);
        }
      } catch (e) {
        console.error("Failed to load Piper TTS models:", e);
      }
    };
    fetchTtsModels();
  }, []);

  // Load available SpeechSynthesis Voices
  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      setAvailableVoices(voices);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }, []);

  // Sync sessions to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("ai_corrector_sessions", JSON.stringify(sessions));
    } catch (e) {
      console.error("Failed to save corrector sessions:", e);
    }
  }, [sessions]);

  // Sync activeSessionId to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("ai_corrector_active_session_id", activeSessionId);
    } catch (e) {
      console.error(e);
    }
  }, [activeSessionId]);

  // Sync active persona to match the persona assigned to the current active session
  useEffect(() => {
    if (!activeSessionId) return;
    const currentS = sessions.find((s) => s.id === activeSessionId);
    if (currentS) {
      if (currentS.personaId && personas.some((p) => p.id === currentS.personaId)) {
        setActivePersonaId(currentS.personaId);
      } else {
        setSessions((prev) =>
          prev.map((s) => (s.id === activeSessionId ? { ...s, personaId: activePersonaId } : s))
        );
      }
    }
  }, [activeSessionId]);

  // Ensure active session exists
  useEffect(() => {
    if (!activeSessionId && sessions.length > 0) {
      setActiveSessionId(sessions[0].id);
    }
  }, []);

  const activeSession = sessions.find((s) => s.id === activeSessionId) || sessions[0];
  const allSessionMessages = activeSession?.messages || [];
  const totalMsgsCount = allSessionMessages.length;
  const visibleMessages = allSessionMessages.slice(Math.max(0, totalMsgsCount - visibleMessagesCount));
  const hasMoreMessages = totalMsgsCount > visibleMessagesCount;

  const mediaEligibleMessages = allSessionMessages.filter((m) => {
    if (!m.personaReply) return false;
    const rawUrls = m.personaReply.imageUrls || [];
    const validUrls = rawUrls.filter((u) => Boolean(u) && !isImageUrlBroken(u));
    const isStillFetching = rawUrls.length === 0 && (m.personaReply.imageQueries?.length || 0) > 0;
    return validUrls.length > 0 || isStillFetching;
  });
  const latestMediaMsg = mediaEligibleMessages[mediaEligibleMessages.length - 1] || null;
  const activeMediaMessage =
    (activeMediaMsgId
      ? mediaEligibleMessages.find((m) => m.id === activeMediaMsgId)
      : null) || latestMediaMsg;
  const latestPersonaMsgId =
    [...allSessionMessages].reverse().find((m) => Boolean(m.personaReply))?.id || null;

  const sessionParticipants: Array<Persona | ExercisePersona> = React.useMemo(() => {
    if (activeSession?.chatType === "exercise" && activeSession.exercisePersonas?.length) {
      return activeSession.exercisePersonas;
    }
    if (activeSession?.participantPersonaIds && activeSession.participantPersonaIds.length > 0) {
      const resolved = activeSession.participantPersonaIds
        .map((id) => personas.find((p) => p.id === id))
        .filter((p): p is Persona => Boolean(p));
      if (resolved.length > 0) return resolved;
    }
    return activePersona ? [activePersona] : [DEFAULT_PERSONAS[0]];
  }, [activeSession, personas, activePersona]);

  const isGroupSession = sessionParticipants.length > 1;
  const pinnedSpeakerId = activeSession?.pinnedSpeakerId || null;
  const activeTargetSpeaker =
    (pinnedSpeakerId ? sessionParticipants.find((p) => p.id === pinnedSpeakerId) : null) ||
    (activeSession?.chatType === "exercise" ? sessionParticipants[0] : activePersona) ||
    sessionParticipants[0];

  const handleSetPinnedSpeaker = (speakerId: string | null) => {
    if (!activeSessionId) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === activeSessionId ? { ...s, pinnedSpeakerId: speakerId } : s))
    );
    if (speakerId && activeSession?.chatType !== "exercise" && personas.some((p) => p.id === speakerId)) {
      setActivePersonaId(speakerId);
    }
  };

  const handleToggleSessionParticipant = (personaId: string) => {
    if (!activeSessionId || activeSession?.chatType === "exercise") return;
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeSessionId) return s;
        const currentIds =
          s.participantPersonaIds && s.participantPersonaIds.length > 0
            ? s.participantPersonaIds
            : [s.personaId || activePersonaId || personas[0]?.id].filter(Boolean);
        const exists = currentIds.includes(personaId);
        let nextIds: string[];
        if (exists) {
          if (currentIds.length <= 1) return s; // Must keep at least 1 participant
          nextIds = currentIds.filter((id) => id !== personaId);
        } else {
          nextIds = [...currentIds, personaId];
        }
        const nextPrimary = nextIds.includes(s.personaId || "") ? s.personaId : nextIds[0];
        const nextPinned = s.pinnedSpeakerId && nextIds.includes(s.pinnedSpeakerId) ? s.pinnedSpeakerId : null;
        if (nextPrimary && nextPrimary !== activePersonaId) {
          setActivePersonaId(nextPrimary);
        }
        return {
          ...s,
          personaId: nextPrimary,
          participantPersonaIds: nextIds,
          pinnedSpeakerId: nextPinned,
        };
      })
    );
  };

  const handleUpdatePersonaVoiceInSession = (personaId: string, voiceURI: string) => {
    const cleanVoice = voiceURI || undefined;
    setPersonas((prev) => {
      if (!prev.some((p) => p.id === personaId)) return prev;
      return prev.map((p) => (p.id === personaId ? { ...p, voiceURI: cleanVoice } : p));
    });
    if (activeSession?.chatType === "exercise" && activeSession.exercisePersonas?.length) {
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== activeSessionId || !s.exercisePersonas) return s;
          return {
            ...s,
            exercisePersonas: s.exercisePersonas.map((ep) =>
              ep.id === personaId ? { ...ep, voiceURI: cleanVoice } : ep
            ),
          };
        })
      );
    }
  };

  const handleBrokenMediaImage = (msgId: string, failedUrl: string, failedIndex: number) => {
    if (!msgId || !failedUrl) return;
    markImageUrlBroken(failedUrl);

    let targetQuery = "";
    let existingUrls: string[] = [];

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== activeSessionId) return s;
        return {
          ...s,
          messages: s.messages.map((m) => {
            if (m.id !== msgId || !m.personaReply) return m;
            const curUrls = m.personaReply.imageUrls || [];
            const curQueries = m.personaReply.imageQueries || [];
            existingUrls = curUrls;
            const idx = curUrls.indexOf(failedUrl);
            const resolvedIdx = idx >= 0 ? idx : failedIndex;
            targetQuery = curQueries[resolvedIdx] || "";

            const cleanQ = targetQuery.trim();
            const cachedList = cleanQ
              ? (personaQueryCandidatesCache.get(cleanQ) || []).filter(
                  (u) => !isImageUrlBroken(u) && !curUrls.includes(u)
                )
              : [];
            const immediateReplacement = cachedList[0] || null;

            if (immediateReplacement && idx >= 0) {
              const nextUrls = [...curUrls];
              nextUrls[idx] = immediateReplacement;
              return {
                ...m,
                personaReply: {
                  ...m.personaReply,
                  imageUrls: nextUrls
                }
              };
            }

            const nextUrls = curUrls.filter((u) => u !== failedUrl && !isImageUrlBroken(u));
            const nextQueries =
              curQueries.length === curUrls.length
                ? curQueries.filter((_, qIdx) => {
                    const u = curUrls[qIdx];
                    return Boolean(u) && u !== failedUrl && !isImageUrlBroken(u);
                  })
                : curQueries;

            return {
              ...m,
              personaReply: {
                ...m.personaReply,
                imageUrls: nextUrls,
                imageQueries: nextQueries
              }
            };
          })
        };
      })
    );

    // Try asynchronously finding a fresh working replacement if cache didn't have one
    if (targetQuery.trim()) {
      const cleanQ = targetQuery.trim();
      const exclude = new Set<string>([...existingUrls, failedUrl]);
      pickFirstWorkingImageForQuery(cleanQ, exclude).then((replacementUrl) => {
        if (!replacementUrl) return;
        setSessions((prev) =>
          prev.map((s) => ({
            ...s,
            messages: s.messages.map((m) => {
              if (m.id !== msgId || !m.personaReply) return m;
              const curUrls = m.personaReply.imageUrls || [];
              if (curUrls.includes(replacementUrl) || isImageUrlBroken(replacementUrl)) return m;
              const curQueries = m.personaReply.imageQueries || [];
              const nextUrls = [...curUrls, replacementUrl];
              const nextQueries = curQueries.includes(cleanQ) ? curQueries : [...curQueries, cleanQ];
              return {
                ...m,
                personaReply: {
                  ...m.personaReply,
                  imageUrls: nextUrls,
                  imageQueries: nextQueries
                }
              };
            })
          }))
        );
      });
    }
  };

  const handleToggleSelectMedia = (msgId: string) => {
    const isMobile = typeof window !== "undefined" && window.innerWidth < 768;
    if (isMobile) {
      setActiveMediaMsgId(msgId);
      setIsMobileMediaSheetOpen(true);
      return;
    }
    if (activeMediaMessage?.id === msgId && isMediaPanelOpen) {
      setIsMediaPanelOpen(false);
    } else {
      setActiveMediaMsgId(msgId);
      setIsMediaPanelOpen(true);
    }
  };

  const cleanupMicHardware = () => {
    if (stopTailTimeoutRef.current !== null) {
      window.clearTimeout(stopTailTimeoutRef.current);
      stopTailTimeoutRef.current = null;
    }
    if (levelRafRef.current !== null) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (micTimerIntervalRef.current !== null) {
      window.clearInterval(micTimerIntervalRef.current);
      micTimerIntervalRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {}
      });
      mediaStreamRef.current = null;
    }
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {}
      analyserRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        if (audioContextRef.current.state !== "closed") {
          void audioContextRef.current.close().catch(() => {});
        }
      } catch {}
      audioContextRef.current = null;
    }
  };

  const pauseActiveTtsForMic = () => {
    setActiveSpeakingInfo(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    const activeAudio = currentAudioRef.current;
    if (activeAudio && !activeAudio.paused && !activeAudio.ended) {
      try {
        activeAudio.pause();
        pausedAudioByMicRef.current = activeAudio;
      } catch {}
    } else {
      pausedAudioByMicRef.current = null;
    }
  };

  const resumePausedTtsIfCancelled = () => {
    const pausedAudio = pausedAudioByMicRef.current;
    pausedAudioByMicRef.current = null;
    if (pausedAudio && currentAudioRef.current === pausedAudio && pausedAudio.paused && !pausedAudio.ended) {
      pausedAudio.play().catch(() => {});
    }
  };

  const cancelMicAndTranscription = (resumeAudio = false) => {
    recordingRunIdRef.current += 1;
    discardNextStopRef.current = true;
    autoSendAfterMicRef.current = false;
    if (transcribeAbortRef.current) {
      try {
        transcribeAbortRef.current.abort();
      } catch {}
      transcribeAbortRef.current = null;
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop();
      } catch {}
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    cleanupMicHardware();
    setMicState("idle");
    setMicElapsedSec(0);
    setMicAudioLevel(0);
    setMicWaveform(Array(MIC_WAVEFORM_BARS).fill(0));
    if (resumeAudio) {
      resumePausedTtsIfCancelled();
    } else {
      pausedAudioByMicRef.current = null;
    }
  };

  const submitRecordedAudioBlob = async (blob: Blob, mimeType: string, runId: number) => {
    if (runId !== recordingRunIdRef.current) return;

    if (!blob || blob.size < 128) {
      setMicState("idle");
      setMicError("التسجيل قصير جداً أو فارغ. اضغط على المايك وتحدث بوضوح.");
      return;
    }

    if (analyserFramesCountRef.current >= 10 && peakMicLevelRef.current < 0.0015) {
      setMicState("idle");
      setMicError("لم يتم التقاط صوت واضح (صمت). تأكد من الميكروفون وحاول مرة أخرى.");
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setMicState("idle");
      setMicError("انقطع الاتصال بالإنترنت. يمكنك متابعة الكتابة يدوياً والمحاولة عند عودة الاتصال.");
      return;
    }

    setMicState("transcribing");
    setMicError(null);

    const controller = new AbortController();
    transcribeAbortRef.current = controller;

    try {
      const formData = new FormData();
      const ext = getAudioUploadExtension(mimeType);
      const activeSess = sessions.find((s) => s.id === activeSessionId);
      const langName = activeSess?.targetLanguage || targetLanguage;
      const targetIso = (LANGUAGES.find((l) => l.code === langName) || LANGUAGES[0])?.iso || "de";
      formData.append("file", blob, `recording.${ext}`);
      formData.append("language", targetIso);

      const res = await authFetch("/api/transcribe", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      if (runId !== recordingRunIdRef.current) return;

      const rawBody = await res.text();
      let data: any = null;
      try {
        data = JSON.parse(rawBody);
      } catch {
        data = null;
      }

      if (!res.ok) {
        setMicError(
          mapTranscribeResponseErrorToArabic(
            res.status,
            data,
            typeof navigator !== "undefined" && !navigator.onLine
          )
        );
        return;
      }

      const recognizedText = typeof data?.text === "string" ? data.text.trim() : "";
      if (!recognizedText) {
        setMicError("لم يتم التقاط كلام واضح (صمت). تأكد من قربك من الميكروفون وحاول مرة أخرى.");
        return;
      }

      // Preserve existing draft, keep model output verbatim, auto-send if triggered via send arrow
      const shouldAutoSend = autoSendAfterMicRef.current;
      autoSendAfterMicRef.current = false;
      const combinedText = mergeTranscriptIntoDraft(inputTextRef.current, recognizedText);

      if (shouldAutoSend && !loading) {
        setInputText("");
        void handleSendMessage(composerMode, combinedText);
      } else {
        setInputText(combinedText);
        requestAnimationFrame(() => {
          const el = textareaRef.current;
          if (el) {
            el.focus();
            const len = el.value.length;
            try {
              el.setSelectionRange(len, len);
            } catch {}
          }
        });
      }
    } catch (err: any) {
      if (runId !== recordingRunIdRef.current) return;
      if (err?.name === "AbortError") return;
      const offline = typeof navigator !== "undefined" && !navigator.onLine;
      setMicError(
        offline
          ? "انقطع الاتصال بالشبكة أثناء إرسال التسجيل. تحقق من الإنترنت وحاول مرة أخرى."
          : "تعذر الاتصال بخادم التحويل الصوتي. تأكد من تشغيل السيرفر أو تابع الكتابة يدوياً."
      );
    } finally {
      if (runId === recordingRunIdRef.current) {
        setMicState("idle");
        transcribeAbortRef.current = null;
      }
      autoSendAfterMicRef.current = false;
      pausedAudioByMicRef.current = null;
    }
  };

  const stopMicAndTranscribe = (autoSend = false) => {
    if (stopTailTimeoutRef.current !== null) return;
    const rec = mediaRecorderRef.current;
    discardNextStopRef.current = false;
    autoSendAfterMicRef.current = autoSend;

    if (levelRafRef.current !== null) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (micTimerIntervalRef.current !== null) {
      window.clearInterval(micTimerIntervalRef.current);
      micTimerIntervalRef.current = null;
    }
    setMicElapsedSec(0);
    setMicAudioLevel(0);

    if (!rec || rec.state === "inactive") {
      // User clicked stop/send before hardware stream finished initializing -> cleanly cancel
      cancelMicAndTranscription(true);
      return;
    }

    // Lock UI immediately while flushing final ~120ms audio tail
    setMicState("transcribing");
    const targetRunId = recordingRunIdRef.current;

    stopTailTimeoutRef.current = window.setTimeout(() => {
      stopTailTimeoutRef.current = null;
      if (discardNextStopRef.current || targetRunId !== recordingRunIdRef.current) {
        cleanupMicHardware();
        return;
      }
      try {
        if (typeof rec.requestData === "function" && rec.state === "recording") {
          rec.requestData();
        }
      } catch {}
      try {
        if (rec.state !== "inactive") {
          rec.stop(); // cleanupMicHardware() runs inside rec.onstop after final chunk arrives
        } else {
          cleanupMicHardware();
          setMicState("idle");
        }
      } catch {
        cleanupMicHardware();
        setMicState("idle");
      }
    }, 120);
  };

  const startMicRecording = async () => {
    setMicError(null);
    if (typeof window === "undefined") return;

    if (!window.isSecureContext) {
      setMicError("يتطلب الميكروفون فتح الموقع عبر HTTPS أو localhost. يمكنك الكتابة يدوياً.");
      return;
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function" || typeof MediaRecorder === "undefined") {
      setMicError("المتصفح الحالي لا يدعم التسجيل الصوتي عبر الميكروفون. يمكنك الكتابة يدوياً.");
      return;
    }

    const myRunId = recordingRunIdRef.current + 1;
    recordingRunIdRef.current = myRunId;
    discardNextStopRef.current = false;
    autoSendAfterMicRef.current = false;
    lastWavePushRef.current = 0;

    // Instant UI transition & pause any active TTS right away so tap feels instantaneous
    pauseActiveTtsForMic();
    setMicElapsedSec(0);
    setMicAudioLevel(0);
    setMicWaveform(Array(MIC_WAVEFORM_BARS).fill(0));
    setMicState("recording");

    let stream: MediaStream;
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr: any) {
        if (constraintErr?.name === "OverconstrainedError" || constraintErr?.name === "ConstraintNotSatisfiedError") {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw constraintErr;
        }
      }
    } catch (err: any) {
      if (myRunId === recordingRunIdRef.current) {
        setMicState("idle");
        resumePausedTtsIfCancelled();
        setMicError(mapMicMediaErrorToArabic(err));
      }
      return;
    }

    if (myRunId !== recordingRunIdRef.current) {
      stream.getTracks().forEach((t) => {
        try { t.stop(); } catch {}
      });
      return;
    }

    mediaStreamRef.current = stream;
    audioChunksRef.current = [];
    peakMicLevelRef.current = 0;
    analyserFramesCountRef.current = 0;

    const preferredMime = selectSupportedAudioMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        audioChunksRef.current.push(event.data);
      }
    };

    recorder.onerror = () => {
      if (myRunId !== recordingRunIdRef.current) return;
      cleanupMicHardware();
      setMicState("idle");
      setMicElapsedSec(0);
      setMicAudioLevel(0);
      setMicWaveform(Array(MIC_WAVEFORM_BARS).fill(0));
      setMicError("حدث خطأ أثناء تسجيل الصوت. حاول مرة أخرى أو اكتب يدوياً.");
    };

    recorder.onstop = () => {
      const wasDiscarded = discardNextStopRef.current || myRunId !== recordingRunIdRef.current;
      const chunks = audioChunksRef.current;
      const actualMime = recorder.mimeType || preferredMime || "audio/webm";
      audioChunksRef.current = [];
      mediaRecorderRef.current = null;
      cleanupMicHardware();

      if (wasDiscarded) {
        return;
      }

      const audioBlob = new Blob(chunks, { type: actualMime });
      void submitRecordedAudioBlob(audioBlob, actualMime, myRunId);
    };

    // Real-time Web Audio scrolling waveform & level meter
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx({ latencyHint: "interactive" });
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => {});
        }
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.42;
        source.connect(analyser);

        audioContextRef.current = ctx;
        analyserRef.current = analyser;

        const dataArray = new Uint8Array(analyser.fftSize);
        const tickLevel = (now: number) => {
          if (myRunId !== recordingRunIdRef.current || !analyserRef.current) return;
          analyserRef.current.getByteTimeDomainData(dataArray);
          let sumSq = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const centered = (dataArray[i] - 128) / 128;
            sumSq += centered * centered;
          }
          const rms = Math.sqrt(sumSq / dataArray.length);
          analyserFramesCountRef.current += 1;
          if (rms > peakMicLevelRef.current) {
            peakMicLevelRef.current = rms;
          }
          const visualLevel = Math.min(1, rms * 5.5);
          setMicAudioLevel(visualLevel);

          if (now - lastWavePushRef.current >= 48) {
            lastWavePushRef.current = now;
            const sample = rms < 0.012 ? 0 : Math.min(1, (rms - 0.012) * 7.2);
            setMicWaveform((prev) => [...prev.slice(1), sample]);
          }
          levelRafRef.current = requestAnimationFrame(tickLevel);
        };
        levelRafRef.current = requestAnimationFrame(tickLevel);
      }
    } catch {
      // Visualizer optional; recording still proceeds
    }

    const startTime = Date.now();
    micTimerIntervalRef.current = window.setInterval(() => {
      if (myRunId !== recordingRunIdRef.current) return;
      const elapsedSec = Math.floor((Date.now() - startTime) / 1000);
      setMicElapsedSec(Math.min(MAX_MIC_DURATION_SEC, elapsedSec));
      if (Date.now() - startTime >= MAX_MIC_DURATION_SEC * 1000) {
        stopMicAndTranscribe(false);
      }
    }, 200);

    try {
      recorder.start(100);
    } catch {
      recorder.start();
    }
  };

  const handleToggleMicRecording = () => {
    if (micState === "transcribing") return;
    if (micState === "recording") {
      stopMicAndTranscribe(false);
      return;
    }
    void startMicRecording();
  };

  // Cleanup mic & abort in-flight transcription if user unmounts or switches chat session
  useEffect(() => {
    return () => {
      cancelMicAndTranscription(false);
    };
  }, []);

  // 1. When switching sessions: reset visible message limit to 10, cancel active mic, and scroll INSTANTLY to bottom
  useEffect(() => {
    if (!activeSessionId) return;

    if (prevSessionIdRef.current !== activeSessionId) {
      if (prevSessionIdRef.current) {
        cancelMicAndTranscription(false);
        setMicError(null);
      }
      prevSessionIdRef.current = activeSessionId;
      setVisibleMessagesCount(10);
      setActiveMediaMsgId(null);
      setIsMediaPanelOpen(true);
      setIsComposerMenuOpen(false);
      prevMessagesLengthRef.current = totalMsgsCount;

      // Snap scroll to bottom instantly without sliding down from top
      requestAnimationFrame(() => {
        if (chatContainerRef.current) {
          chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
        }
      });
    }
  }, [activeSessionId, totalMsgsCount]);

  // 2. When new message is added or AI responds: scroll down smoothly
  useEffect(() => {
    if (!activeSessionId) return;

    if (totalMsgsCount > prevMessagesLengthRef.current) {
      prevMessagesLengthRef.current = totalMsgsCount;
      requestAnimationFrame(() => {
        if (chatContainerRef.current) {
          chatContainerRef.current.scrollTo({
            top: chatContainerRef.current.scrollHeight,
            behavior: "smooth"
          });
        }
      });
    }
  }, [totalMsgsCount, loading]);

  // 3. Load 10 earlier messages and preserve relative scroll position
  const handleLoadMoreMessages = () => {
    if (!hasMoreMessages || !chatContainerRef.current) return;
    const container = chatContainerRef.current;
    const oldScrollHeight = container.scrollHeight;
    const oldScrollTop = container.scrollTop;

    setVisibleMessagesCount((prev) => Math.min(prev + 10, totalMsgsCount));

    requestAnimationFrame(() => {
      if (chatContainerRef.current) {
        const newScrollHeight = chatContainerRef.current.scrollHeight;
        chatContainerRef.current.scrollTop = newScrollHeight - oldScrollHeight + oldScrollTop;
      }
    });
  };

  // 4. Chat Scroll handler (strictly passive, no auto-loading on scroll to preserve DOM lightness)
  const handleChatScroll = () => {
    // Intentionally passive to avoid auto-expanding DOM elements on scroll
  };

  const getFriendlyModelName = (modelKey: string) => {
    switch (modelKey) {
      case "gemini-3.5-flash-lite":
        return "Gemini 3.5 Flash Lite";
      case "gemini-3.1-flash-lite":
        return "Gemini 3.1 Flash Lite";
      case "gemini-3.7-flash":
        return "Gemini 3.7 Flash";
      case "gemini-3.5-flash":
        return "Gemini 3.5 Flash";
      case "groq-llama-3.3-70b":
      case "groq":
        return "Groq Llama 3.3 70B";
      case "grok-2":
      case "grok":
        return "Grok 2";
      case "gemini-2.5-pro":
        return "Gemini 2.5 Pro";
      case "gemini-2.5-flash":
        return "Gemini 2.5 Flash";
      case "gemini-1.5-pro":
        return "Gemini 1.5 Pro";
      case "gemini-1.5-flash":
        return "Gemini 1.5 Flash";
      case "gemini-3.6-flash":
      default:
        return "Gemini 3.6 Flash";
    }
  };

  const handleGenerateExercisePersonas = async (ctxInput: string, varInput?: string, overrideModel?: string) => {
    setIsGeneratingExercisePersonas(true);
    setShowExercisePersonasPreviewModal(true);
    setGeneratedExerciseData(null);
    setPersonaGenWarnings([]);
    setPersonaGenError(null);

    const modelToUse = overrideModel || buttonModels.exerciseAnalysis || selectedModel || "gemini-3.6-flash";
    setPersonaGenUsedModel(modelToUse);

    try {
      const savedGeminiKey = localStorage.getItem("settings_gemini_api_key") || "";
      const savedGroqKey = localStorage.getItem("settings_groq_api_key") || "";
      const langObj = LANGUAGES.find((l) => l.code === targetLanguage) || LANGUAGES[0];

      const res = await fetch("/api/ai/generate-exercise-personas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseContext: ctxInput,
          exerciseVariables: varInput,
          targetLanguage: langObj.label,
          userLevel: targetLevel,
          model: modelToUse,
          selectedModel: modelToUse,
          customApiKey: modelToUse.includes("groq") ? savedGroqKey : savedGeminiKey,
          geminiApiKey: savedGeminiKey,
          groqApiKey: savedGroqKey
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || `فشل الاتصال بالخادم (${res.status})`);
      }

      const data = await res.json();

      if (data.warnings && Array.isArray(data.warnings) && data.warnings.length > 0) {
        setPersonaGenWarnings(data.warnings);
      }
      if (data.usedModel) {
        setPersonaGenUsedModel(data.usedModel);
      }

      if (data.success) {
        let rawPersonas = data.personas && data.personas.length > 0 ? data.personas : [
          {
            id: `ex-${Date.now()}`,
            name: "الشخصية التفاعلية",
            job: "طرف المحادثة الرئيسي",
            avatar: "🎭",
            origin: "محلية",
            toneStyle: "تفاعلي وودود",
            backgroundTopics: ctxInput,
            roleDescriptionAr: "تتولى إدارة الحوار وتوجيه الأسئلة لمساعدتك في تحقيق أهداف التمرين"
          }
        ];

        // Fetch real portrait photos for exercise personas
        const personasWithRealAvatars = await Promise.all(
          rawPersonas.map(async (p: ExercisePersona, pIdx: number) => {
            try {
              const query = p.imageSearchQuery || `${p.name.split(" ")[0]} ${p.job} portrait photography face`;
              const imgs = await fetchImagesForQueries([query]);
              if (imgs && imgs.length > 0 && imgs[0]) {
                return { ...p, avatar: imgs[0] };
              }
            } catch (err) {
              console.error("Failed to fetch image for exercise persona:", err);
            }
            // Fallback photo if search fails or returns empty
            const fallbackAvatar = DEFAULT_AVATAR_PHOTOS[pIdx % DEFAULT_AVATAR_PHOTOS.length];
            return { ...p, avatar: p.avatar && p.avatar.startsWith("http") ? p.avatar : fallbackAvatar };
          })
        );

        setGeneratedExerciseData({
          exerciseTitle: data.exerciseTitle || `تمرين: ${ctxInput.slice(0, 25)}...`,
          userRole: data.userRole || "المحاور الرئيسي والمشارك في التمرين",
          checklist: data.checklist || [],
          personas: personasWithRealAvatars
        });
      }
    } catch (err: any) {
      console.warn("Exercise personas generation error:", err);
      const errMsg = err?.message || String(err);
      setPersonaGenError(errMsg);
      setPersonaGenWarnings([`تعذر التوليد المباشر بنموذج ${getFriendlyModelName(modelToUse)}: ${errMsg}`]);
      setGeneratedExerciseData({
        exerciseTitle: `تمرين: ${ctxInput.slice(0, 25)}...`,
        userRole: "المتحدث والطرف الأساسي في التمرين",
        checklist: [],
        personas: [
          {
            id: `ex-${Date.now()}`,
            name: "المحاكي الذكي (AI Persona)",
            job: "موجه السيناريو والشخصية الرئيسية",
            avatar: DEFAULT_AVATAR_PHOTOS[0],
            toneStyle: "تفاعلي وودود",
            roleDescriptionAr: "يتفاعل معك مباشرة بحسب سياق التمرين المذكور"
          }
        ]
      });
    } finally {
      setIsGeneratingExercisePersonas(false);
    }
  };

  const triggerExerciseInitialGreeting = async (
    sessionId: string,
    langCode: string,
    ctxInput: string,
    varInput?: string,
    exPersonas?: ExercisePersona[],
    exChecklist?: ExerciseChecklistItem[]
  ) => {
    if (triggeredGreetingsRef.current.has(sessionId)) {
      return;
    }
    triggeredGreetingsRef.current.add(sessionId);

    setLoading(true);
    try {
      const langObj = LANGUAGES.find((l) => l.code === langCode) || LANGUAGES[0];
      const primaryPersona = exPersonas && exPersonas.length > 0 ? exPersonas[0] : activePersona;

      const personaInstruction = primaryPersona
        ? `أنت تجسد شخصية (${primaryPersona.name}) ووظيفتك (${primaryPersona.job}) ونبرتك (${primaryPersona.toneStyle || "ودودة وتفاعلية"}).`
        : "";

      const initialPrompt = `[بدء تمرين السيناريو تلقائياً] ابدأ تمرين السيناريو والتفاعل الآن بصفتك الشخصية الرئيسية (${primaryPersona?.name || "المحاكي"}) في هذا السيناريو باللغة المستهدفة (${langObj.label}):
سياق السيناريو: "${ctxInput}"
${varInput ? `الشروط والمتغيرات المطلوب مراعاتها: "${varInput}"` : ""}
${personaInstruction}
اطرح التحية أو أول سؤال محفز باللغة المستهدفة لتبدأ محادثة التمرين فوراً مع المستخدم وتفتتح الجولة الأولى في السيناريو.`;

      const savedGeminiKey = localStorage.getItem("settings_gemini_api_key") || "";
      const savedGroqKey = localStorage.getItem("settings_groq_api_key") || "";

      const activePersonaModel = buttonModels.persona || selectedModel || "gemini-3.6-flash";

      const res = await fetch("/api/ai/correct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: initialPrompt,
          targetLanguage: langObj.label,
          targetLevel,
          sendMode: "persona",
          chatType: "exercise",
          exerciseContext: ctxInput,
          exerciseVariables: varInput,
          exerciseChecklist: exChecklist,
          exercisePersonas: exPersonas,
          selectedPersona: primaryPersona,
          selectedModel: activePersonaModel,
          customApiKey: activePersonaModel.includes("groq") ? savedGroqKey : savedGeminiKey,
          geminiApiKey: savedGeminiKey,
          groqApiKey: savedGroqKey
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "فشل بدء محادثة التمرين بالذكاء الاصطناعي");
      }

      const data = await res.json();
      if (data.success && data.personaReply) {
        const imageQueries: string[] = Array.isArray(data.personaReply.imageSearchQueries)
          ? data.personaReply.imageSearchQueries
          : [];

        const replyPId = data.personaReply?.personaId?.trim();
        const replyPName = data.personaReply?.personaName?.trim().toLowerCase();

        const matchedPersona = exPersonas?.find((p) => {
          if (replyPId && p.id === replyPId) return true;
          if (replyPName) {
            const pName = p.name.trim().toLowerCase();
            if (pName === replyPName || pName.includes(replyPName) || replyPName.includes(pName)) return true;
            const baseName = pName.split("(")[0].trim();
            if (baseName && (baseName.includes(replyPName) || replyPName.includes(baseName))) return true;
            const firstName = baseName.split(" ")[0];
            if (firstName && firstName.length >= 2 && replyPName.includes(firstName)) return true;
          }
          return false;
        }) || primaryPersona;

        const updatedPersonaReply = {
          ...data.personaReply,
          personaId: matchedPersona?.id || data.personaReply.personaId,
          personaName: matchedPersona?.name || data.personaReply.personaName || primaryPersona?.name,
          personaAvatar: matchedPersona?.avatar || data.personaReply.personaAvatar || primaryPersona?.avatar || "🎭",
          personaJob: matchedPersona?.job || data.personaReply.personaJob || primaryPersona?.job,
          imageUrls: [],
          imageQueries
        };

        const updatedChecklist = data.personaReply?.updatedChecklist || data.updatedChecklist || exChecklist;
        const isExerciseCompleted = data.personaReply?.isExerciseCompleted || data.isExerciseCompleted || false;

        const aiMsg: CorrectorMessage = {
          id: `msg-${Date.now()}`,
          sender: "ai",
          text: updatedPersonaReply.replyText,
          timestamp: new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
          sendMode: "persona",
          aiModelName: data.aiModelName || getFriendlyModelName(activePersonaModel),
          personaReply: updatedPersonaReply,
          targetLanguage: langCode
        };

        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== sessionId) return s;
            return {
              ...s,
              exerciseChecklist: updatedChecklist,
              isExerciseCompleted: isExerciseCompleted,
              messages: [aiMsg]
            };
          })
        );

        if (imageQueries.length > 0) {
          setActiveMediaMsgId(aiMsg.id);
          setIsMediaPanelOpen(true);
          fetchAlignedImagesForQueries(imageQueries).then(({ imageUrls: fetchedUrls, imageQueries: alignedQueries }) => {
            setSessions((prev) =>
              prev.map((s) =>
                s.id === sessionId
                  ? {
                      ...s,
                      messages: s.messages.map((m) =>
                        m.id === aiMsg.id && m.personaReply
                          ? {
                              ...m,
                              personaReply: {
                                ...m.personaReply,
                                imageUrls: fetchedUrls,
                                imageQueries: alignedQueries
                              }
                            }
                          : m
                      )
                    }
                  : s
              )
            );
          });
        }

        if ((autoSpeak || localStorage.getItem("ai_corrector_auto_speak") === "true") && updatedPersonaReply.replyText) {
          handleSpeakText(
            updatedPersonaReply.replyText,
            langCode,
            resolvePersonaVoice(matchedPersona),
            {
              msgId: aiMsg.id,
              personaId: updatedPersonaReply.personaId,
              personaName: updatedPersonaReply.personaName,
            }
          );
        }
      }
    } catch (err) {
      console.warn("Exercise auto-start error:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateNewSession = (
    langCode: string,
    customTitle?: string,
    chosenPersonaId?: string,
    chatType: "free" | "exercise" = "free",
    ctxInput?: string,
    varInput?: string,
    exTitle?: string,
    uRole?: string,
    exPersonas?: ExercisePersona[],
    exChecklist?: ExerciseChecklistItem[],
    participantIds?: string[]
  ) => {
    const langObj = LANGUAGES.find((l) => l.code === langCode) || LANGUAGES[0];
    const cleanParticipantIds =
      chatType === "free"
        ? Array.from(
            new Set(
              (participantIds && participantIds.length > 0
                ? participantIds
                : [chosenPersonaId || activePersonaId]
              ).filter(Boolean)
            )
          )
        : undefined;
    const primaryFreeId = cleanParticipantIds?.[0] || chosenPersonaId || activePersonaId;

    let defaultTitle = "";
    if (chatType === "exercise") {
      defaultTitle = customTitle || exTitle || (ctxInput ? `تمرين: ${ctxInput.length > 25 ? ctxInput.slice(0, 25) + "..." : ctxInput} (${langObj.flag})` : `تمرين سيناريو (${langObj.flag})`);
    } else if (cleanParticipantIds && cleanParticipantIds.length > 1) {
      const names = cleanParticipantIds
        .map((id) => personas.find((p) => p.id === id)?.name.split(" (")[0])
        .filter(Boolean)
        .slice(0, 3)
        .join("، ");
      defaultTitle = customTitle || `محادثة جماعية (${names}) (${langObj.flag})`;
    } else {
      const personaObj = personas.find((p) => p.id === primaryFreeId) || activePersona;
      defaultTitle = customTitle || `محادثة حرة مع ${personaObj.name} (${langObj.flag})`;
    }

    const newSession: CorrectorSession = {
      id: `session-${Date.now()}`,
      title: defaultTitle,
      targetLanguage: langCode,
      createdAt: new Date().toISOString(),
      personaId: (chatType === "exercise" && exPersonas?.[0]?.id) ? exPersonas[0].id : primaryFreeId,
      participantPersonaIds: cleanParticipantIds,
      pinnedSpeakerId: null,
      chatType,
      exerciseContext: ctxInput,
      exerciseVariables: varInput,
      exerciseTitle: exTitle,
      userRole: uRole,
      exercisePersonas: exPersonas,
      exerciseChecklist: exChecklist,
      messages: []
    };

    if (primaryFreeId && chatType === "free") {
      setActivePersonaId(primaryFreeId);
    }

    setSessions((prev) => [newSession, ...prev]);
    setActiveSessionId(newSession.id);
    setTargetLanguage(langCode);
  };

  // Auto-trigger initial greeting if exercise session has no messages yet
  useEffect(() => {
    if (
      activeSession &&
      activeSession.chatType === "exercise" &&
      activeSession.exerciseContext &&
      (!activeSession.messages || activeSession.messages.length === 0) &&
      !loading
    ) {
      triggerExerciseInitialGreeting(
        activeSession.id,
        activeSession.targetLanguage || targetLanguage,
        activeSession.exerciseContext,
        activeSession.exerciseVariables,
        activeSession.exercisePersonas,
        activeSession.exerciseChecklist
      );
    }
  }, [activeSessionId, activeSession?.messages?.length]);

  const handleRenameSession = (sessionId: string, newTitle: string) => {
    if (!newTitle.trim()) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === sessionId ? { ...s, title: newTitle.trim() } : s))
    );
    setEditingSessionId(null);
    setEditingSessionTitle("");
  };

  // Insert Umlaut/Special character without losing textarea focus
  const handleInsertChar = (char: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setInputText((prev) => prev + char);
      return;
    }
    const start = textarea.selectionStart ?? inputText.length;
    const end = textarea.selectionEnd ?? inputText.length;
    const updated = inputText.substring(0, start) + char + inputText.substring(end);
    setInputText(updated);

    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + char.length, start + char.length);
    });
  };

  useEffect(() => {
    setReplySuggestions([]);
    setSuggestReplyError(null);
  }, [activeSessionId]);

  const handleFetchReplySuggestions = async () => {
    if (isSuggestingReplies) return;
    setIsSuggestingReplies(true);
    setSuggestReplyError(null);
    try {
      const currentSession = sessions.find((s) => s.id === activeSessionId) || activeSession;
      const currentLang = currentSession?.targetLanguage || targetLanguage;
      const recentMsgs = (currentSession?.messages || []).slice(-6).map((m) => ({
        role: m.sender === "user" ? "user" : "model",
        speaker: m.personaReply?.personaName || activePersona.name,
        text: m.personaReply?.replyText || m.chatReply?.replyText || m.text
      }));

      const savedGeminiKey = localStorage.getItem("settings_gemini_api_key") || "";
      const savedGroqKey = localStorage.getItem("settings_groq_api_key") || "";
      const modelToUse = buttonModels.suggestReply || selectedModel || "gemini-3.5-flash-lite";

      const res = await fetch("/api/ai/suggest-replies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetLanguage: currentLang,
          targetLevel,
          chatHistory: recentMsgs,
          chatType: currentSession?.chatType || "free",
          exerciseContext: currentSession?.exerciseContext || "",
          exerciseVariables: currentSession?.exerciseVariables || "",
          exerciseChecklist: currentSession?.exerciseChecklist || [],
          selectedPersona: activeTargetSpeaker || activePersona,
          model: modelToUse,
          geminiApiKey: savedGeminiKey,
          groqApiKey: savedGroqKey,
          customApiKey: modelToUse.includes("groq") ? savedGroqKey : savedGeminiKey
        })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "تعذر اقتراح ردود حالياً");
      }

      if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
        setReplySuggestions(data.suggestions);
      } else {
        setSuggestReplyError("لم يتم استلام اقتراحات، حاول مرة أخرى.");
      }
    } catch (err: any) {
      setSuggestReplyError(err.message || "تعذر الاتصال لتوليد اقتراحات الرد.");
    } finally {
      setIsSuggestingReplies(false);
    }
  };

  const handleSendMessage = async (
    sendMode: "correct" | "chat" | "persona" = "correct",
    textToSend?: string,
    overrideModel?: string,
    removeMessageId?: string
  ) => {
    const content = (textToSend || inputText).trim();
    if (!content || loading) return;

    if (!textToSend) setInputText("");
    setReplySuggestions([]);
    setSuggestReplyError(null);

    let currentSessionId = activeSessionId;
    let currentSession = sessions.find((s) => s.id === currentSessionId);

    if (!currentSession) {
      const langObj = LANGUAGES.find((l) => l.code === targetLanguage) || LANGUAGES[0];
      const snippet = content.length > 28 ? content.slice(0, 28) + "..." : content;
      const newS: CorrectorSession = {
        id: `session-${Date.now()}`,
        title: `${snippet} (${langObj.flag})`,
        targetLanguage: targetLanguage,
        createdAt: new Date().toISOString(),
        personaId: activePersonaId,
        messages: []
      };
      currentSessionId = newS.id;
      currentSession = newS;
      setActiveSessionId(newS.id);
      setSessions((prev) => [newS, ...prev]);
    }

    const currentLang = currentSession.targetLanguage || targetLanguage;
    const sessionParticipantsForSend: Array<Persona | ExercisePersona> =
      currentSession.chatType === "exercise" && currentSession.exercisePersonas?.length
        ? currentSession.exercisePersonas
        : currentSession.participantPersonaIds?.length
          ? currentSession.participantPersonaIds
              .map((id) => personas.find((p) => p.id === id))
              .filter((p): p is Persona => Boolean(p))
          : [activePersona];
    const effectiveParticipants = sessionParticipantsForSend.length > 0 ? sessionParticipantsForSend : [activePersona];
    const isMultiParticipant = effectiveParticipants.length > 1;
    const pinnedId = currentSession.pinnedSpeakerId || null;
    const selectedSpeakerForSend =
      (pinnedId ? effectiveParticipants.find((p) => p.id === pinnedId) : null) ||
      (currentSession.chatType === "exercise" ? effectiveParticipants[0] : activePersona) ||
      effectiveParticipants[0];

    // Create user message
    const userMsg: CorrectorMessage = {
      id: `msg-user-${Date.now()}`,
      sender: "user",
      text: content,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      sendMode,
      personaId: sendMode === "persona" ? selectedSpeakerForSend?.id : undefined,
      personaName: sendMode === "persona" ? selectedSpeakerForSend?.name : undefined
    };

    const targetRemoveId = removeMessageId || editingMessageId;
    let baseMessages = currentSession.messages || [];
    if (targetRemoveId) {
      const idx = baseMessages.findIndex((m) => m.id === targetRemoveId);
      baseMessages = baseMessages.filter((m, i) => {
        if (m.id === targetRemoveId) return false;
        if (idx >= 0 && i === idx + 1 && m.id.startsWith("msg-error-")) return false;
        return true;
      });
      setEditingMessageId(null);
    }

    // Update session state locally first and auto-set descriptive session title if default
    const updatedMessages = [...baseMessages, userMsg];
    const langObj = LANGUAGES.find((l) => l.code === currentLang) || LANGUAGES[0];
    const snippet = content.length > 28 ? content.slice(0, 28) + "..." : content;
    const autoTitle = `${snippet} (${langObj.flag})`;

    setSessions((prev) =>
      prev.map((s) => {
        if (s.id === currentSessionId) {
          const isDefaultTitle =
            !s.title ||
            s.title.startsWith("محادثة تصحيح") ||
            s.title.startsWith("محادثة جديد");
          const updatedTitle = isDefaultTitle ? autoTitle : s.title;
          return { ...s, title: updatedTitle, personaId: activePersonaId, messages: updatedMessages };
        }
        return s;
      })
    );

    setLoading(true);

    try {
      // Filter past messages strictly according to valid exchanges & active sendMode:
      // 1. Exclude any orphaned user messages (messages without a valid AI response due to error/refresh)
      // 2. Exclude any AI error messages
      // 3. For "persona" mode: ONLY include dialog messages exchanged with the current active persona.
      // 4. For "correct" / "chat" modes: Include ALL valid past messages in the workspace.
      const rawPast = updatedMessages.slice(0, -1);
      const validPairs: CorrectorMessage[] = [];

      for (let i = 0; i < rawPast.length; i++) {
        const m = rawPast[i];
        if (m.sender === "ai") {
          // Only include valid AI responses
          if (m.personaReply || m.chatReply || m.analysis) {
            validPairs.push(m);
          }
        } else if (m.sender === "user") {
          // A user message is only valid if followed by a successful valid AI response
          const nextMsg = rawPast[i + 1];
          if (
            nextMsg &&
            nextMsg.sender === "ai" &&
            (nextMsg.personaReply || nextMsg.chatReply || nextMsg.analysis)
          ) {
            validPairs.push(m);
          }
        }
      }

      const previousMessages = validPairs.filter((m) => {
        if (currentSession?.chatType === "exercise") {
          // For exercise sessions, retain ALL messages in the exercise roleplay exchange
          return true;
        }
        if (sendMode === "persona") {
          // Retain persona dialog messages; in multi-persona chats, share memory across all participants
          const isPersonaMsg = m.sendMode === "persona" || !!m.personaReply || !!m.personaId;
          if (!isPersonaMsg) return false;
          if (isMultiParticipant) return true;

          // Filter strictly by activePersona when conversing with a single persona
          if (activePersona) {
            if (m.personaReply) {
              const matchId = m.personaReply.personaId === activePersona.id;
              const matchName = m.personaReply.personaName?.trim().toLowerCase() === activePersona.name?.trim().toLowerCase();
              return matchId || matchName;
            }
            if (m.personaId) {
              return m.personaId === activePersona.id;
            }
            if (m.personaName) {
              return m.personaName.trim().toLowerCase() === activePersona.name?.trim().toLowerCase();
            }
          }
          return true;
        } else {
          // "correct" and "chat" modes: Include FULL session history across ALL modes & message types!
          return true;
        }
      });

      const chatHistory = previousMessages.map((m) => {
        if (m.sender === "user") {
          const modeLabel = m.sendMode === "persona"
            ? isMultiParticipant
              ? "حوار جماعي (المستخدم)"
              : `محادثة شخصية (${m.personaName || activePersona?.name || "شخصية"})`
            : m.sendMode === "chat"
            ? "سؤال / حوار عام"
            : "تصحيح لغوي";
          return {
            sender: "user",
            text: m.text,
            sendMode: m.sendMode || "correct",
            modeLabel
          };
        } else {
          let modeText = m.sendMode || "correct";
          let modeLabel = "تصحيح وتحليل لغوي";
          let summaryText = m.text;
          let extraDetails = "";
          let speakerName: string | undefined;

          if (m.personaReply) {
            modeText = "persona";
            speakerName = m.personaReply.personaName || "الشخصية";
            modeLabel = `رد الشخصية (${speakerName})`;
            summaryText = m.personaReply.replyText || m.text;
            extraDetails = `الشخصية: ${speakerName}`;
          } else if (m.chatReply) {
            modeText = "chat";
            modeLabel = "إجابة سؤال / توضيح حوار";
            summaryText = m.chatReply.replyText || m.text;
            if (m.chatReply.title) extraDetails = `العنوان: ${m.chatReply.title}`;
          } else if (m.analysis) {
            modeText = "correct";
            modeLabel = "تصحيح وتحليل لغوي";
            summaryText = m.analysis.correctedText || m.text;
            extraDetails = `النص المصحح: "${m.analysis.correctedText}" (الدرجة: ${m.analysis.score}/100)`;
          }

          return {
            sender: "ai",
            text: summaryText,
            sendMode: modeText,
            modeLabel,
            personaName: speakerName,
            extraDetails
          };
        }
      });

      const savedGeminiKey = localStorage.getItem("settings_gemini_api_key") || "";
      const savedGroqKey = localStorage.getItem("settings_groq_api_key") || "";
      const activeModelForButton = overrideModel || buttonModels[sendMode] || selectedModel;

      const res = await fetch("/api/ai/correct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: content,
          targetLanguage: currentLang,
          targetLevel,
          chatHistory,
          sendMode,
          chatType: currentSession.chatType,
          exerciseContext: currentSession.exerciseContext,
          exerciseVariables: currentSession.exerciseVariables,
          exerciseChecklist: currentSession.exerciseChecklist,
          exercisePersonas: currentSession.exercisePersonas,
          participantPersonas: currentSession.chatType !== "exercise" ? effectiveParticipants : undefined,
          speakerSelectionMode: pinnedId ? "manual" : "auto",
          selectedModel: activeModelForButton,
          selectedPersona: selectedSpeakerForSend,
          enablePersonaCorrection,
          enableInterPersonaDialogue,
          geminiApiKey: savedGeminiKey,
          groqApiKey: savedGroqKey,
          customApiKey: activeModelForButton.includes("groq") ? savedGroqKey : savedGeminiKey
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل الاتصال بالذكاء الاصطناعي");

      const modelDisplayName = data.aiModelName || getFriendlyModelName(activeModelForButton);

      if (data.sendMode === "persona" && data.personaReply) {
        const imageQueries: string[] = Array.isArray(data.personaReply.imageSearchQueries)
          ? data.personaReply.imageSearchQueries
          : [];

        const matchPersonaFromList = (
          list: Array<Persona | ExercisePersona>,
          replyId?: string,
          replyName?: string,
          fallback?: Persona | ExercisePersona
        ): Persona | ExercisePersona => {
          if (list.length === 0) return fallback || activePersona;
          const cleanId = replyId?.trim();
          const cleanName = replyName?.trim().toLowerCase();
          return (
            list.find((p) => {
              if (cleanId && p.id === cleanId) return true;
              if (cleanName) {
                const pName = p.name.trim().toLowerCase();
                if (pName === cleanName || pName.includes(cleanName) || cleanName.includes(pName)) return true;
                const baseName = pName.split("(")[0].trim();
                if (baseName && (baseName.includes(cleanName) || cleanName.includes(baseName))) return true;
                const firstName = baseName.split(" ")[0];
                if (firstName && firstName.length >= 2 && cleanName.includes(firstName)) return true;
              }
              return false;
            }) || fallback || list[0]
          );
        };

        const matchedPersonaFromGroup = matchPersonaFromList(
          effectiveParticipants,
          data.personaReply?.personaId,
          data.personaReply?.personaName,
          selectedSpeakerForSend
        );

        const personaReplyObj: PersonaReply = {
          ...data.personaReply,
          personaId: matchedPersonaFromGroup?.id || data.personaReply.personaId || activePersona.id,
          personaName: matchedPersonaFromGroup?.name || data.personaReply.personaName || activePersona.name,
          personaAvatar: matchedPersonaFromGroup?.avatar || data.personaReply.personaAvatar || activePersona.avatar || "🎭",
          personaJob: matchedPersonaFromGroup?.job || data.personaReply.personaJob || activePersona.job,
          imageUrls: [],
          imageQueries
        };

        const updatedChecklist = data.personaReply?.updatedChecklist || data.updatedChecklist || currentSession.exerciseChecklist;
        const isExerciseCompleted = data.personaReply?.isExerciseCompleted || data.isExerciseCompleted || currentSession.isExerciseCompleted;

        const nowTs = Date.now();
        const aiMsg: CorrectorMessage = {
          id: `msg-ai-${nowTs}`,
          sender: "ai",
          text: personaReplyObj.replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          sendMode: "persona",
          aiModelName: `${modelDisplayName} • ${personaReplyObj.personaName}`,
          personaReply: personaReplyObj,
          targetLanguage: currentLang
        };

        let followUpMsg: CorrectorMessage | null = null;
        let matchedFollowUpPersona: Persona | ExercisePersona | null = null;
        if (data.followUpPersonaReply && String(data.followUpPersonaReply.replyText || "").trim()) {
          const otherParticipants = effectiveParticipants.filter((p) => p.id !== personaReplyObj.personaId);
          matchedFollowUpPersona = matchPersonaFromList(
            otherParticipants.length > 0 ? otherParticipants : effectiveParticipants,
            data.followUpPersonaReply.personaId,
            data.followUpPersonaReply.personaName,
            otherParticipants[0] || matchedPersonaFromGroup
          );
          const followUpReplyObj: PersonaReply = {
            personaId: matchedFollowUpPersona?.id || data.followUpPersonaReply.personaId,
            personaName: matchedFollowUpPersona?.name || data.followUpPersonaReply.personaName,
            personaAvatar: matchedFollowUpPersona?.avatar || data.followUpPersonaReply.personaAvatar || "🎭",
            personaJob: matchedFollowUpPersona?.job || data.followUpPersonaReply.personaJob,
            replyText: String(data.followUpPersonaReply.replyText).trim(),
            replyTextArabic: String(data.followUpPersonaReply.replyTextArabic || "").trim(),
            imageUrls: [],
            imageQueries: []
          };
          followUpMsg = {
            id: `msg-ai-${nowTs + 1}-followup`,
            sender: "ai",
            text: followUpReplyObj.replyText,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            sendMode: "persona",
            aiModelName: `${modelDisplayName} • ${followUpReplyObj.personaName}`,
            personaReply: followUpReplyObj,
            targetLanguage: currentLang,
            isFollowUp: true
          };
        }

        const appendedAiMessages = followUpMsg ? [aiMsg, followUpMsg] : [aiMsg];

        setSessions((prev) =>
          prev.map((s) =>
            s.id === currentSessionId
              ? {
                  ...s,
                  exerciseChecklist: updatedChecklist,
                  isExerciseCompleted: isExerciseCompleted,
                  messages: [...s.messages, ...appendedAiMessages]
                }
              : s
          )
        );

        if (imageQueries.length > 0) {
          setActiveMediaMsgId(aiMsg.id);
          setIsMediaPanelOpen(true);
          fetchAlignedImagesForQueries(imageQueries).then(({ imageUrls: fetchedUrls, imageQueries: alignedQueries }) => {
            setSessions((prev) =>
              prev.map((s) =>
                s.id === currentSessionId
                  ? {
                      ...s,
                      messages: s.messages.map((m) =>
                        m.id === aiMsg.id && m.personaReply
                          ? {
                              ...m,
                              personaReply: {
                                ...m.personaReply,
                                imageUrls: fetchedUrls,
                                imageQueries: alignedQueries
                              }
                            }
                          : m
                      )
                    }
                  : s
              )
            );
          });
        }

        if (autoSpeak) {
          const secondVoice = followUpMsg ? resolvePersonaVoice(matchedFollowUpPersona) : undefined;
          handleSpeakText(
            aiMsg.text,
            currentLang,
            resolvePersonaVoice(matchedPersonaFromGroup),
            {
              msgId: aiMsg.id,
              personaId: personaReplyObj.personaId,
              personaName: personaReplyObj.personaName,
              onEnded: followUpMsg
                ? () => {
                    if (!followUpMsg) return;
                    scheduleChainedSpeech(
                      followUpMsg.text,
                      currentLang,
                      secondVoice,
                      {
                        msgId: followUpMsg.id,
                        personaId: followUpMsg.personaReply?.personaId,
                        personaName: followUpMsg.personaReply?.personaName
                      }
                    );
                  }
                : undefined
            }
          );
          if (followUpMsg) {
            prefetchTtsAudio(followUpMsg.text, currentLang, secondVoice);
          }
        }
      } else if (data.sendMode === "chat" && data.chatReply) {
        const aiMsg: CorrectorMessage = {
          id: `msg-ai-${Date.now()}`,
          sender: "ai",
          text: data.chatReply.replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          sendMode: "chat",
          aiModelName: modelDisplayName,
          chatReply: data.chatReply,
          targetLanguage: currentLang
        };

        setSessions((prev) =>
          prev.map((s) =>
            s.id === currentSessionId ? { ...s, messages: [...s.messages, aiMsg] } : s
          )
        );
      } else {
        const analysis: CorrectorAnalysis = data.analysis;

        const aiMsg: CorrectorMessage = {
          id: `msg-ai-${Date.now()}`,
          sender: "ai",
          text: analysis.correctedText,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          sendMode: "correct",
          aiModelName: modelDisplayName,
          analysis,
          targetLanguage: currentLang
        };

        setSessions((prev) =>
          prev.map((s) =>
            s.id === currentSessionId ? { ...s, messages: [...s.messages, aiMsg] } : s
          )
        );
      }
    } catch (err: any) {
      console.error(err);

      const errorMsg: CorrectorMessage = {
        id: `msg-error-${Date.now()}`,
        sender: "ai",
        text: `⚠️ عذراً، تعذر الحصول على رد من الذكاء الاصطناعي: ${err?.message || "تأكد من إعداد مفتاح API أو الاتصال وحاول مجدداً"}`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        aiModelName: getFriendlyModelName(selectedModel)
      };

      // Keep userMsg in conversation history and append the errorMsg right after it
      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== currentSessionId) return s;
          return { ...s, messages: [...s.messages, errorMsg] };
        })
      );
    } finally {
      setLoading(false);
    }
  };

  const handleTriggerInterPersonaDialogue = async () => {
    if (loading || !activeSession || sessionParticipants.length < 2) return;
    const currentSessionId = activeSession.id;
    const currentLang = activeSession.targetLanguage || targetLanguage;
    const effectiveParticipants = sessionParticipants;

    setLoading(true);
    try {
      const chatHistory = (activeSession.messages || [])
        .filter((m) => m.sender === "user" || Boolean(m.personaReply || m.chatReply || m.analysis))
        .filter((m) => m.sendMode === "persona" || Boolean(m.personaReply || m.personaId))
        .slice(-16)
        .map((m) => ({
          sender: m.sender,
          text: m.personaReply?.replyText || m.text,
          sendMode: m.sendMode || "persona",
          personaName: m.personaReply?.personaName || m.personaName
        }));

      const savedGeminiKey = localStorage.getItem("settings_gemini_api_key") || "";
      const savedGroqKey = localStorage.getItem("settings_groq_api_key") || "";
      const activeModelForButton = buttonModels.persona || selectedModel;

      const res = await fetch("/api/ai/correct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "[أكمل الحوار بين الشخصيات المشاركة]",
          targetLanguage: currentLang,
          targetLevel,
          chatHistory,
          sendMode: "persona",
          chatType: activeSession.chatType,
          exerciseContext: activeSession.exerciseContext,
          exerciseVariables: activeSession.exerciseVariables,
          exerciseChecklist: activeSession.exerciseChecklist,
          exercisePersonas: activeSession.exercisePersonas,
          participantPersonas: activeSession.chatType !== "exercise" ? effectiveParticipants : undefined,
          speakerSelectionMode: "auto",
          selectedModel: activeModelForButton,
          selectedPersona: activeTargetSpeaker || effectiveParticipants[0],
          enablePersonaCorrection: false,
          enableInterPersonaDialogue: true,
          interPersonaTurn: true,
          geminiApiKey: savedGeminiKey,
          groqApiKey: savedGroqKey,
          customApiKey: activeModelForButton.includes("groq") ? savedGroqKey : savedGeminiKey
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "تعذر متابعة الحوار بين الشخصيات");

      if (data.personaReply) {
        const modelDisplayName = data.aiModelName || getFriendlyModelName(activeModelForButton);
        const imageQueries: string[] = Array.isArray(data.personaReply.imageSearchQueries)
          ? data.personaReply.imageSearchQueries
          : [];

        const matchMember = (
          list: Array<Persona | ExercisePersona>,
          replyId?: string,
          replyName?: string,
          fallback?: Persona | ExercisePersona
        ): Persona | ExercisePersona => {
          if (list.length === 0) return fallback || activePersona;
          const cleanId = replyId?.trim();
          const cleanName = replyName?.trim().toLowerCase();
          return (
            list.find((p) => {
              if (cleanId && p.id === cleanId) return true;
              if (cleanName) {
                const pName = p.name.trim().toLowerCase();
                if (pName === cleanName || pName.includes(cleanName) || cleanName.includes(pName)) return true;
                const baseName = pName.split("(")[0].trim();
                if (baseName && (baseName.includes(cleanName) || cleanName.includes(baseName))) return true;
                const firstName = baseName.split(" ")[0];
                if (firstName && firstName.length >= 2 && cleanName.includes(firstName)) return true;
              }
              return false;
            }) || fallback || list[0]
          );
        };

        const firstSpeaker = matchMember(
          effectiveParticipants,
          data.personaReply.personaId,
          data.personaReply.personaName,
          effectiveParticipants[0]
        );

        const nowTs = Date.now();
        const firstMsg: CorrectorMessage = {
          id: `msg-ai-${nowTs}`,
          sender: "ai",
          text: data.personaReply.replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          sendMode: "persona",
          aiModelName: `${modelDisplayName} • ${firstSpeaker.name}`,
          personaReply: {
            ...data.personaReply,
            personaId: firstSpeaker.id,
            personaName: firstSpeaker.name,
            personaAvatar: firstSpeaker.avatar || data.personaReply.personaAvatar || "🎭",
            personaJob: firstSpeaker.job || data.personaReply.personaJob,
            imageUrls: [],
            imageQueries
          },
          targetLanguage: currentLang
        };

        let secondMsg: CorrectorMessage | null = null;
        let secondSpeaker: Persona | ExercisePersona | null = null;
        if (data.followUpPersonaReply && String(data.followUpPersonaReply.replyText || "").trim()) {
          const otherParticipants = effectiveParticipants.filter((p) => p.id !== firstSpeaker.id);
          secondSpeaker = matchMember(
            otherParticipants.length > 0 ? otherParticipants : effectiveParticipants,
            data.followUpPersonaReply.personaId,
            data.followUpPersonaReply.personaName,
            otherParticipants[0] || firstSpeaker
          );
          secondMsg = {
            id: `msg-ai-${nowTs + 1}-followup`,
            sender: "ai",
            text: String(data.followUpPersonaReply.replyText).trim(),
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            sendMode: "persona",
            aiModelName: `${modelDisplayName} • ${secondSpeaker.name}`,
            personaReply: {
              personaId: secondSpeaker.id,
              personaName: secondSpeaker.name,
              personaAvatar: secondSpeaker.avatar || data.followUpPersonaReply.personaAvatar || "🎭",
              personaJob: secondSpeaker.job || data.followUpPersonaReply.personaJob,
              replyText: String(data.followUpPersonaReply.replyText).trim(),
              replyTextArabic: String(data.followUpPersonaReply.replyTextArabic || "").trim(),
              imageUrls: [],
              imageQueries: []
            },
            targetLanguage: currentLang,
            isFollowUp: true
          };
        }

        const newMessages = secondMsg ? [firstMsg, secondMsg] : [firstMsg];
        setSessions((prev) =>
          prev.map((s) => (s.id === currentSessionId ? { ...s, messages: [...s.messages, ...newMessages] } : s))
        );

        if (imageQueries.length > 0) {
          setActiveMediaMsgId(firstMsg.id);
          setIsMediaPanelOpen(true);
          fetchAlignedImagesForQueries(imageQueries).then(({ imageUrls: fetchedUrls, imageQueries: alignedQueries }) => {
            setSessions((prev) =>
              prev.map((s) =>
                s.id === currentSessionId
                  ? {
                      ...s,
                      messages: s.messages.map((m) =>
                        m.id === firstMsg.id && m.personaReply
                          ? { ...m, personaReply: { ...m.personaReply, imageUrls: fetchedUrls, imageQueries: alignedQueries } }
                          : m
                      )
                    }
                  : s
              )
            );
          });
        }

        if (autoSpeak) {
          const secondVoice = secondMsg ? resolvePersonaVoice(secondSpeaker) : undefined;
          handleSpeakText(
            firstMsg.text,
            currentLang,
            resolvePersonaVoice(firstSpeaker),
            {
              msgId: firstMsg.id,
              personaId: firstSpeaker.id,
              personaName: firstSpeaker.name,
              onEnded: secondMsg
                ? () => {
                    if (!secondMsg) return;
                    scheduleChainedSpeech(
                      secondMsg.text,
                      currentLang,
                      secondVoice,
                      {
                        msgId: secondMsg.id,
                        personaId: secondSpeaker?.id,
                        personaName: secondSpeaker?.name
                      }
                    );
                  }
                : undefined
            }
          );
          if (secondMsg) {
            prefetchTtsAudio(secondMsg.text, currentLang, secondVoice);
          }
        }
      }
    } catch (err: any) {
      console.error("Inter-persona dialogue error:", err);
      const errorMsg: CorrectorMessage = {
        id: `msg-error-${Date.now()}`,
        sender: "ai",
        text: `⚠️ تعذر إكمال الحوار بين الشخصيات: ${err?.message || "حاول مرة أخرى"}`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        aiModelName: getFriendlyModelName(selectedModel)
      };
      setSessions((prev) =>
        prev.map((s) => (s.id === currentSessionId ? { ...s, messages: [...s.messages, errorMsg] } : s))
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteSession = (sessionId: string) => {
    const filtered = sessions.filter((s) => s.id !== sessionId);
    setSessions(filtered);
    if (activeSessionId === sessionId) {
      setActiveSessionId(filtered[0]?.id || "");
    }
  };

  const handleCopyText = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const getModelsForTargetLanguage = (langCode: string) => {
    const langObj = LANGUAGES.find((l) => l.code === langCode) || LANGUAGES[0];
    const langIso = langObj.iso;
    const langShort = langIso.split("-")[0].toLowerCase();

    // Default known Piper models per language
    const defaultPiperModels: Record<string, Array<{ id: string; name: string; flag: string }>> = {
      de: [
        { id: "de_DE-thorsten-medium", name: "Thorsten Medium (ألماني - متوسط)", flag: "🇩🇪" },
        { id: "de_DE-thorsten-high", name: "Thorsten High (ألماني - عالي الجودة)", flag: "🇩🇪" },
        { id: "de_DE-kerstin-low", name: "Kerstin Low (ألماني أنثوي - خفيف)", flag: "🇩🇪" },
        { id: "de_DE-pavoque-low", name: "Pavoque Low (ألماني - سريع)", flag: "🇩🇪" },
        { id: "de_DE-amany-medium", name: "Amany (ألماني - صوت أماني)", flag: "🇩🇪" }
      ],
      ar: [
        { id: "ar_JO-kareem-medium", name: "Kareem (عربي أردني)", flag: "🇯🇴" }
      ],
      en: [
        { id: "en_US-lessac-medium", name: "Lessac (إنجليزي أمريكي)", flag: "🇺🇸" }
      ]
    };

    const defaults = defaultPiperModels[langShort] || [];

    // Filter server installed and catalog models
    const installedForLang = installedPiperModels.filter(
      (m) => m.lang === langShort || m.id.toLowerCase().startsWith(`${langShort}_`)
    );
    const catalogForLang = catalogPiperModels.filter(
      (m) => m.lang === langShort || m.id.toLowerCase().startsWith(`${langShort}_`)
    );

    const map = new Map<string, { id: string; name: string; flag: string; isInstalled: boolean }>();

    defaults.forEach((m) => {
      const isInst = installedPiperModels.some((ip) => ip.id === m.id);
      map.set(m.id, { id: m.id, name: m.name, flag: m.flag, isInstalled: isInst });
    });

    catalogForLang.forEach((m) => {
      const isInst = installedPiperModels.some((ip) => ip.id === m.id);
      if (!map.has(m.id)) {
        map.set(m.id, { id: m.id, name: m.name || m.id, flag: m.flag || langObj.flag, isInstalled: isInst });
      } else {
        map.get(m.id)!.isInstalled = isInst || map.get(m.id)!.isInstalled;
      }
    });

    installedForLang.forEach((m) => {
      if (!map.has(m.id)) {
        map.set(m.id, { id: m.id, name: m.name || m.id, flag: m.flag || langObj.flag, isInstalled: true });
      } else {
        map.get(m.id)!.isInstalled = true;
      }
    });

    // Also check primary saved model in localStorage
    const savedPrimary = localStorage.getItem(`settings_primary_piper_model_${langShort}`);
    if (savedPrimary && !map.has(savedPrimary) && savedPrimary !== "google" && savedPrimary !== "webspeech") {
      map.set(savedPrimary, {
        id: savedPrimary,
        name: `النموذج الرئيسي (${savedPrimary})`,
        flag: langObj.flag,
        isInstalled: true
      });
    }

    return Array.from(map.values());
  };

  const clearPrefetchedAudio = () => {
    const entry = prefetchedAudioRef.current;
    if (!entry) return;
    prefetchedAudioRef.current = null;
    try {
      entry.abortController.abort();
    } catch {}
    if (entry.objectUrl) {
      try {
        URL.revokeObjectURL(entry.objectUrl);
      } catch {}
      entry.objectUrl = null;
    }
  };

  const revokeActiveBlobUrl = () => {
    if (activeAudioBlobUrlRef.current) {
      try {
        URL.revokeObjectURL(activeAudioBlobUrlRef.current);
      } catch {}
      activeAudioBlobUrlRef.current = null;
    }
  };

  const handleStopSpeaking = () => {
    speechSequenceTokenRef.current += 1;
    if (speechQueueTimeoutRef.current) {
      clearTimeout(speechQueueTimeoutRef.current);
      speechQueueTimeoutRef.current = null;
    }
    if (handoffTimeoutRef.current) {
      clearTimeout(handoffTimeoutRef.current);
      handoffTimeoutRef.current = null;
    }
    clearPrefetchedAudio();
    setDualSpeechHandoff(null);
    setActiveSpeakingInfo(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
    if (currentAudioRef.current) {
      const prevAudio = currentAudioRef.current;
      prevAudio.onerror = null;
      prevAudio.onended = null;
      prevAudio.onplay = null;
      prevAudio.pause();
      prevAudio.removeAttribute("src");
      try {
        prevAudio.load();
      } catch {}
      currentAudioRef.current = null;
    }
    revokeActiveBlobUrl();
  };

  const buildPersonaVoiceSampleText = (
    persona: Partial<Persona | ExercisePersona> | null | undefined,
    langCode: string,
    voiceURI?: string
  ): string => {
    const cleanName = (persona?.name || "").split("(")[0].trim();
    const st3Sample = voiceURI ? SUPERTONIC3_VOICES.find((v) => v.voiceKey === voiceURI) : undefined;
    const lObj =
      LANGUAGES.find(
        (l) =>
          l.code === langCode ||
          l.iso === langCode ||
          l.code.toLowerCase() === langCode.toLowerCase()
      ) || LANGUAGES[0];
    if (lObj.iso.startsWith("de")) {
      return st3Sample?.sampleTextDe || `Hallo! Ich bin ${cleanName || "dein Gesprächspartner"}.`;
    }
    if (lObj.iso.startsWith("ar")) {
      return st3Sample?.sampleTextAr || `مرحباً، أنا ${cleanName || "شخصيتك التفاعلية"}.`;
    }
    if (lObj.iso.startsWith("fr")) {
      return `Bonjour ! Je suis ${cleanName || "votre partenaire de conversation"}.`;
    }
    if (lObj.iso.startsWith("es")) {
      return `¡Hola! Soy ${cleanName || "tu compañero de conversación"}.`;
    }
    return st3Sample?.sampleTextEn || `Hello! I am ${cleanName || "your conversation partner"}.`;
  };

  const handleTogglePersonaVoicePreview = (
    persona: Partial<Persona | ExercisePersona>,
    langCode: string,
    explicitVoice?: string
  ) => {
    const previewId = persona.id || `preview-${persona.name || "persona"}`;
    const isPlayingThisPreview =
      activeSpeakingInfo?.personaId === previewId && !activeSpeakingInfo?.msgId;
    if (isPlayingThisPreview) {
      handleStopSpeaking();
      return;
    }
    const voiceToUse = explicitVoice || resolvePersonaVoice(persona);
    const samplePhrase = buildPersonaVoiceSampleText(persona, langCode, voiceToUse);
    handleSpeakText(samplePhrase, langCode, voiceToUse, {
      personaId: previewId,
      personaName: persona.name || "الشخصية",
    });
  };

  const renderPersonaVoiceSelectOptions = (effectiveVoice?: string, langCode?: string) => {
    const targetLangForVoices = langCode || activeSession?.targetLanguage || targetLanguage;
    const targetLangMeta = LANGUAGES.find((l) => l.code === targetLangForVoices) || currentLangObj;
    const piperList = getModelsForTargetLanguage(targetLangMeta.code);
    const optClass = isDarkChat ? "bg-[#151922] text-slate-100" : "bg-white text-slate-900";
    const autoLabel = effectiveVoice ? getVoiceShortLabel(effectiveVoice) : "النظام الافتراضي";

    return (
      <>
        <option value="" className={optClass}>
          تلقائي ({autoLabel})
        </option>
        <optgroup label="Supertonic 3 (أصوات واقعية سريعة)" className={optClass}>
          {SUPERTONIC3_VOICES.map((v) => (
            <option key={v.voiceKey} value={v.voiceKey} className={optClass}>
              {v.name} — {v.gender === "female" ? "أنثوي" : "ذكوري"} ({v.tone})
            </option>
          ))}
        </optgroup>
        <optgroup label="خدمات النطق المباشرة" className={optClass}>
          <option value="google" className={optClass}>Google Translate TTS</option>
          <option value="webspeech" className={optClass}>صوت المتصفح الافتراضي</option>
        </optgroup>
        {piperList.length > 0 && (
          <optgroup label={`نماذج Piper (${targetLangMeta.label})`} className={optClass}>
            {piperList.map((m) => (
              <option key={m.id} value={m.id} className={optClass}>
                {m.name} {m.isInstalled ? "(منزّل)" : "(أونلاين)"}
              </option>
            ))}
          </optgroup>
        )}
      </>
    );
  };

  const resolveTtsPlaybackPlan = (text: string, langCode?: string, customVoice?: string) => {
    // Local filter function to strip all emojis, invisible emoji modifiers, markdown, and stray symbols before speech synthesis
    let textToSpeak = (text || "")
      .replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]/gu, "")
      .replace(/[\uFE0E\uFE0F\u200B\u200D\u20E3\uFEFF]/g, "")
      .replace(/[•●▪▫▸▹➔➜➤★☆♥♡©®™]/g, " ")
      .replace(/[*_~`#]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!textToSpeak || !/[\p{L}\p{N}]/u.test(textToSpeak)) return null;

    let voiceToUse = customVoice !== undefined && customVoice !== "" ? customVoice : selectedVoiceURI;
    const currentLang = langCode || activeSession?.targetLanguage || targetLanguage;
    const langObj =
      LANGUAGES.find(
        (l) =>
          l.code === currentLang ||
          l.iso === currentLang ||
          l.code.toLowerCase() === currentLang.toLowerCase() ||
          l.label === currentLang
      ) || LANGUAGES[0];
    const langIso = langObj ? langObj.iso : "de";
    const langShort = langIso.split("-")[0].toLowerCase();

    // CRITICAL: If target language is NOT Arabic (e.g. German, English, French), filter out Arabic parenthetical guidance/instructions so TTS only reads foreign target language
    if (langShort !== "ar") {
      textToSpeak = textToSpeak
        .replace(/[\(\[\{][^\)\}\]]*[\u0600-\u06FF][^\)\}\]]*[\)\]\}]/g, " ")
        .replace(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+/g, " ")
        .replace(/[\(\[\{]\s*[\)\]\}]/g, " ")
        .replace(/\s+[—–-]\s*(?=[:.!?\s]|$)/g, " ")
        .replace(/\s*:\s*(?=[.!?\s]|$)/g, " ")
        .replace(/\s+([.,!?;:])/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
    }

    if (!textToSpeak || !/[\p{L}\p{N}]/u.test(textToSpeak)) return null;

    // If no explicit voice selected or set to auto, resolve primary model for this target language
    if (!voiceToUse || voiceToUse === "auto" || voiceToUse === "default") {
      const primarySaved =
        localStorage.getItem(`settings_primary_piper_model_${langShort}`) ||
        localStorage.getItem("settings_primary_piper_model");
      if (primarySaved) {
        voiceToUse = primarySaved;
      }
    }

    // Check for language mismatch (e.g. selected voice is German de_DE but text language is Arabic ar)
    if (voiceToUse && (voiceToUse.startsWith("de_") || voiceToUse.startsWith("ar_") || voiceToUse.startsWith("en_"))) {
      const modelLangPrefix = voiceToUse.split("_")[0];
      if (modelLangPrefix !== langShort) {
        const primaryForLang = localStorage.getItem(`settings_primary_piper_model_${langShort}`);
        if (primaryForLang) {
          voiceToUse = primaryForLang;
        } else if (langShort === "de") {
          voiceToUse = "de_DE-thorsten-medium";
        } else if (langShort === "ar") {
          voiceToUse = "ar_JO-kareem-medium";
        } else if (langShort === "en") {
          voiceToUse = "en_US-lessac-medium";
        }
      }
    }

    // Check if Supertonic 3, Google Translate TTS, or Piper Neural Model or API route audio
    const isPiperOrGoogle = Boolean(
      isSupertonic3Voice(voiceToUse) ||
      voiceToUse === "google" ||
      voiceToUse === "google_tts" ||
      voiceToUse?.startsWith("de_") ||
      voiceToUse?.startsWith("ar_") ||
      voiceToUse?.startsWith("en_") ||
      voiceToUse?.includes("medium") ||
      voiceToUse?.includes("high") ||
      voiceToUse?.includes("low") ||
      voiceToUse?.endsWith(".onnx")
    );

    const ttsApiUrl = isPiperOrGoogle
      ? `/api/tts?text=${encodeURIComponent(textToSpeak)}&lang=${langShort}&voice=${encodeURIComponent(voiceToUse)}${isSupertonic3Voice(voiceToUse) ? buildSupertonic3QueryParams() : ""}`
      : "";

    return { textToSpeak, langObj, langIso, langShort, voiceToUse, isPiperOrGoogle, ttsApiUrl };
  };

  const prefetchTtsAudio = (text: string, langCode?: string, customVoice?: string) => {
    const plan = resolveTtsPlaybackPlan(text, langCode, customVoice);
    if (!plan || !plan.isPiperOrGoogle || !plan.ttsApiUrl) return;
    if (prefetchedAudioRef.current?.key === plan.ttsApiUrl) return;

    clearPrefetchedAudio();
    const abortController = new AbortController();
    const entry: {
      key: string;
      objectUrl: string | null;
      objectUrlPromise: Promise<string | null>;
      abortController: AbortController;
    } = {
      key: plan.ttsApiUrl,
      objectUrl: null,
      abortController,
      objectUrlPromise: Promise.resolve(null),
    };

    entry.objectUrlPromise = fetch(plan.ttsApiUrl, { signal: abortController.signal })
      .then(async (res) => {
        if (!res.ok) return null;
        const contentType = res.headers.get("content-type") || "";
        if (contentType && !contentType.includes("audio") && !contentType.includes("octet-stream")) {
          return null;
        }
        const blob = await res.blob();
        if (!blob || blob.size === 0 || abortController.signal.aborted) return null;
        const objUrl = URL.createObjectURL(blob);
        entry.objectUrl = objUrl;
        return objUrl;
      })
      .catch(() => null);

    prefetchedAudioRef.current = entry;
  };

  const scheduleChainedSpeech = (
    nextText: string,
    nextLang: string | undefined,
    nextVoice: string | undefined,
    nextMeta: SpeakingMeta
  ) => {
    const tokenSnapshot = speechSequenceTokenRef.current;
    if (speechQueueTimeoutRef.current) {
      clearTimeout(speechQueueTimeoutRef.current);
      speechQueueTimeoutRef.current = null;
    }
    if (handoffTimeoutRef.current) {
      clearTimeout(handoffTimeoutRef.current);
      handoffTimeoutRef.current = null;
    }

    setDualSpeechHandoff({
      phase: "returning",
      step: 2,
      msgId: nextMeta.msgId || "",
    });

    speechQueueTimeoutRef.current = setTimeout(() => {
      speechQueueTimeoutRef.current = null;
      if (speechSequenceTokenRef.current !== tokenSnapshot) return;

      setDualSpeechHandoff({
        phase: "restarting",
        step: 2,
        msgId: nextMeta.msgId || "",
      });

      handleSpeakText(nextText, nextLang, nextVoice, {
        ...nextMeta,
        isChainedContinuation: true,
      });

      handoffTimeoutRef.current = setTimeout(() => {
        handoffTimeoutRef.current = null;
        if (speechSequenceTokenRef.current !== tokenSnapshot) return;
        setDualSpeechHandoff(null);
      }, 380);
    }, 220);
  };

  const handleSpeakText = (text: string, langCode?: string, customVoice?: string, speakingMeta?: SpeakingMeta) => {
    const plan = resolveTtsPlaybackPlan(text, langCode, customVoice);
    if (!plan) {
      if (speakingMeta?.isChainedContinuation) {
        if (handoffTimeoutRef.current) {
          clearTimeout(handoffTimeoutRef.current);
          handoffTimeoutRef.current = null;
        }
        setDualSpeechHandoff(null);
        setActiveSpeakingInfo(null);
      }
      return;
    }
    const { textToSpeak, langObj, langIso, langShort, voiceToUse, isPiperOrGoogle, ttsApiUrl } = plan;

    // Preserve a matching prefetched audio buffer if it corresponds to this speech request; clear any unrelated prefetch
    const matchingPrefetch =
      isPiperOrGoogle && ttsApiUrl && prefetchedAudioRef.current?.key === ttsApiUrl
        ? prefetchedAudioRef.current
        : null;
    if (matchingPrefetch) {
      prefetchedAudioRef.current = null;
    } else {
      clearPrefetchedAudio();
    }

    // Cancel existing audio playback without triggering spurious error events on src reset
    speechSequenceTokenRef.current += 1;
    const mySpeechToken = speechSequenceTokenRef.current;
    if (speechQueueTimeoutRef.current) {
      clearTimeout(speechQueueTimeoutRef.current);
      speechQueueTimeoutRef.current = null;
    }
    if (!speakingMeta?.isChainedContinuation) {
      if (handoffTimeoutRef.current) {
        clearTimeout(handoffTimeoutRef.current);
        handoffTimeoutRef.current = null;
      }
      setDualSpeechHandoff(null);
    }
    setActiveSpeakingInfo(speakingMeta || null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (currentAudioRef.current) {
      const prevAudio = currentAudioRef.current;
      prevAudio.onerror = null;
      prevAudio.onended = null;
      prevAudio.onplay = null;
      prevAudio.pause();
      prevAudio.removeAttribute("src");
      try {
        prevAudio.load();
      } catch {}
      currentAudioRef.current = null;
    }
    revokeActiveBlobUrl();

    // Helper for WebSpeech fallback if audio endpoint fails or returns non-audio
    const speakViaWebSpeech = () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(textToSpeak);
        utterance.lang = langIso;
        utterance.rate = speechRate;

        if (voiceToUse && !voiceToUse.includes("google") && !voiceToUse.includes("piper") && voiceToUse !== "webspeech") {
          const matched = availableVoices.find((v) => v.voiceURI === voiceToUse);
          if (matched) utterance.voice = matched;
        } else if (langObj) {
          const langVoice = availableVoices.find((v) =>
            v.lang.toLowerCase().includes(langShort)
          );
          if (langVoice) utterance.voice = langVoice;
        }

        if (speakingMeta) {
          utterance.onstart = () => {
            if (speechSequenceTokenRef.current === mySpeechToken) {
              setActiveSpeakingInfo(speakingMeta);
            }
          };
          utterance.onend = () => {
            if (speechSequenceTokenRef.current !== mySpeechToken) return;
            setActiveSpeakingInfo((prev) => (prev?.msgId === speakingMeta.msgId && prev?.personaId === speakingMeta.personaId ? null : prev));
            if (speakingMeta.onEnded) {
              speakingMeta.onEnded();
            } else {
              if (handoffTimeoutRef.current) {
                clearTimeout(handoffTimeoutRef.current);
                handoffTimeoutRef.current = null;
              }
              setDualSpeechHandoff(null);
            }
          };
          utterance.onerror = () => {
            if (handoffTimeoutRef.current) {
              clearTimeout(handoffTimeoutRef.current);
              handoffTimeoutRef.current = null;
            }
            setDualSpeechHandoff(null);
            setActiveSpeakingInfo(null);
          };
        }

        window.speechSynthesis.speak(utterance);
      }
    };

    const startAudioPlayback = (audioSrc: string, blobUrlToOwn?: string | null) => {
      if (speechSequenceTokenRef.current !== mySpeechToken) {
        if (blobUrlToOwn) {
          try {
            URL.revokeObjectURL(blobUrlToOwn);
          } catch {}
        }
        return;
      }
      if (blobUrlToOwn) {
        activeAudioBlobUrlRef.current = blobUrlToOwn;
      }

      const audio = new Audio(audioSrc);
      audio.playbackRate = speechRate;
      currentAudioRef.current = audio;

      if (speakingMeta) {
        setActiveSpeakingInfo(speakingMeta);
      }
      audio.onplay = () => {
        if (currentAudioRef.current === audio && speakingMeta && speechSequenceTokenRef.current === mySpeechToken) {
          setActiveSpeakingInfo(speakingMeta);
        }
      };
      audio.onended = () => {
        if (currentAudioRef.current === audio) {
          currentAudioRef.current = null;
          revokeActiveBlobUrl();
          setActiveSpeakingInfo(null);
          if (speechSequenceTokenRef.current === mySpeechToken && speakingMeta?.onEnded) {
            speakingMeta.onEnded();
          } else {
            if (handoffTimeoutRef.current) {
              clearTimeout(handoffTimeoutRef.current);
              handoffTimeoutRef.current = null;
            }
            setDualSpeechHandoff(null);
          }
        }
      };
      audio.onerror = (e) => {
        if (currentAudioRef.current !== audio) return;
        currentAudioRef.current = null;
        revokeActiveBlobUrl();
        if (handoffTimeoutRef.current) {
          clearTimeout(handoffTimeoutRef.current);
          handoffTimeoutRef.current = null;
        }
        setDualSpeechHandoff(null);
        setActiveSpeakingInfo(null);
        console.error("TTS audio playback failed for chosen voice:", voiceToUse, e);
      };
      audio.play().catch((err) => {
        if (currentAudioRef.current !== audio) return;
        if (err && typeof err === "object" && (err as any).name === "AbortError") return;
        currentAudioRef.current = null;
        revokeActiveBlobUrl();
        if (handoffTimeoutRef.current) {
          clearTimeout(handoffTimeoutRef.current);
          handoffTimeoutRef.current = null;
        }
        setDualSpeechHandoff(null);
        setActiveSpeakingInfo(null);
        console.error("TTS audio play failed for chosen voice:", voiceToUse, err);
      });
    };

    if (isPiperOrGoogle) {
      if (matchingPrefetch) {
        if (speakingMeta) {
          setActiveSpeakingInfo(speakingMeta);
        }
        matchingPrefetch.objectUrlPromise.then((preloadedBlobUrl) => {
          if (preloadedBlobUrl) {
            matchingPrefetch.objectUrl = null;
            startAudioPlayback(preloadedBlobUrl, preloadedBlobUrl);
          } else {
            startAudioPlayback(ttsApiUrl);
          }
        });
        return;
      }
      startAudioPlayback(ttsApiUrl);
      return;
    }

    // Direct WebSpeech API
    speakViaWebSpeech();
  };

  const latestSpeakTurn = React.useMemo(() => {
    const fallbackLangCode = activeSession?.targetLanguage || targetLanguage;
    const getRawSpeakText = (m?: CorrectorMessage | null) => {
      if (!m || m.sender !== "ai" || m.id.startsWith("msg-error-")) return "";
      return String(
        m.personaReply?.replyText || m.chatReply?.replyText || m.analysis?.correctedText || m.text || ""
      ).trim();
    };

    const resolveTurnItem = (m: CorrectorMessage) => {
      const lang = m.targetLanguage || fallbackLangCode;
      if (m.personaReply) {
        const reply = m.personaReply;
        const pool: Array<Persona | ExercisePersona> = [...sessionParticipants, ...personas];
        const matched = pool.find(
          (p) =>
            (reply.personaId && p.id === reply.personaId) ||
            (reply.personaName && p.name.trim().toLowerCase() === reply.personaName.trim().toLowerCase())
        );
        const voice = resolvePersonaVoice(
          matched || {
            id: reply.personaId,
            name: reply.personaName,
            job: reply.personaJob,
          }
        );
        return {
          msgId: m.id,
          text: reply.replyText.trim(),
          lang,
          voice,
          personaAvatar: matched?.avatar || reply.personaAvatar || "🎭",
          meta: {
            msgId: m.id,
            personaId: matched?.id || reply.personaId,
            personaName: matched?.name || reply.personaName,
          } as SpeakingMeta,
        };
      }
      return {
        msgId: m.id,
        text: getRawSpeakText(m),
        lang,
        voice: undefined as string | undefined,
        personaAvatar: undefined as string | undefined,
        meta: {
          msgId: m.id,
          personaName: m.aiModelName,
        } as SpeakingMeta,
      };
    };

    let lastIdx = -1;
    for (let i = allSessionMessages.length - 1; i >= 0; i--) {
      if (getRawSpeakText(allSessionMessages[i])) {
        lastIdx = i;
        break;
      }
    }
    if (lastIdx < 0) return [];

    const lastMsg = allSessionMessages[lastIdx];
    const prevMsg = lastIdx > 0 ? allSessionMessages[lastIdx - 1] : null;
    if (
      lastMsg.isFollowUp &&
      prevMsg &&
      prevMsg.sender === "ai" &&
      prevMsg.personaReply &&
      getRawSpeakText(prevMsg)
    ) {
      return [resolveTurnItem(prevMsg), resolveTurnItem(lastMsg)];
    }

    return [resolveTurnItem(lastMsg)];
  }, [allSessionMessages, sessionParticipants, personas, activeSession?.targetLanguage, targetLanguage]);

  const activeTurnIndex = React.useMemo(() => {
    if (dualSpeechHandoff?.msgId) {
      const idx = latestSpeakTurn.findIndex((item) => item.msgId === dualSpeechHandoff.msgId);
      if (idx >= 0) return idx;
    }
    if (activeSpeakingInfo?.msgId) {
      const idx = latestSpeakTurn.findIndex((item) => item.msgId === activeSpeakingInfo.msgId);
      if (idx >= 0) return idx;
    }
    return -1;
  }, [activeSpeakingInfo?.msgId, dualSpeechHandoff?.msgId, latestSpeakTurn]);

  const isSpeakingLatestTurn = activeTurnIndex >= 0;

  const handleSpeakLatestTurn = () => {
    if (latestSpeakTurn.length === 0) return;
    if (isSpeakingLatestTurn) {
      handleStopSpeaking();
      return;
    }

    const [firstItem, secondItem] = latestSpeakTurn;
    if (!firstItem?.text) return;

    handleSpeakText(firstItem.text, firstItem.lang, firstItem.voice, {
      ...firstItem.meta,
      onEnded: secondItem?.text
        ? () => {
            scheduleChainedSpeech(secondItem.text, secondItem.lang, secondItem.voice, secondItem.meta);
          }
        : undefined,
    });

    if (secondItem?.text) {
      prefetchTtsAudio(secondItem.text, secondItem.lang, secondItem.voice);
    }
  };

  const handleCreateFlashcardsFromAnalysis = (msgId: string, analysis: CorrectorAnalysis) => {
    if (!onImportCards) return;

    // Convert corrections into flashcards
    const flashcardsToCreate: Omit<Flashcard, "id" | "folderId" | "createdAt" | "streak">[] = [];

    if (analysis.corrections && analysis.corrections.length > 0) {
      analysis.corrections.forEach((c) => {
        flashcardsToCreate.push({
          frontText: c.correctedSegment,
          frontLang: activeSession?.targetLanguage === "German" ? "de" : "en",
          backText: `${c.reasonAr} (بدلاً من: ${c.originalSegment})`,
          backLang: "ar",
          translationHint: `تصحيح: ${c.originalSegment} ➔ ${c.correctedSegment}`,
          difficulty: "medium"
        });
      });
    }

    if (analysis.nativeVersion) {
      flashcardsToCreate.push({
        frontText: analysis.nativeVersion,
        frontLang: activeSession?.targetLanguage === "German" ? "de" : "en",
        backText: `الصياغة الاحترافية للعبارة: ${analysis.originalText}`,
        backLang: "ar",
        translationHint: "أسلوب المتحدث الأصلي",
        difficulty: "easy"
      });
    }

    if (analysis.improvedExpressionText) {
      flashcardsToCreate.push({
        frontText: analysis.improvedExpressionText,
        frontLang: activeSession?.targetLanguage === "German" ? "de" : "en",
        backText: `تعبير محصّن ومطور: ${analysis.improvedExpressionExplanationAr || analysis.originalText}`,
        backLang: "ar",
        translationHint: "تحسين التعبير الأسلوبي البليغ",
        difficulty: "medium"
      });
    }

    if (flashcardsToCreate.length === 0) return;

    let targetFolder = selectedTargetFolderId ? selectedTargetFolderId : null;
    let newFolderData = null;

    if (!targetFolder && folders.length === 0) {
      newFolderData = {
        name: `بطاقات تصحيح (${LANGUAGES.find((l) => l.code === activeSession?.targetLanguage)?.label || "اللغة"})`,
        description: `تم إنشاؤها تلقائياً من أخطاء المحادثة`,
        color: "#10b981",
        frontLang: activeSession?.targetLanguage === "German" ? "de" : "en",
        backLang: "ar"
      };
    }

    onImportCards(newFolderData, flashcardsToCreate, targetFolder);
    setImportedSessionId(msgId);
    setShowFolderPickerForMsg(null);
    setTimeout(() => setImportedSessionId(null), 3000);
  };

  const handleMakeCardFromQuotedText = async (quotedText: string) => {
    if (!quotedText || !quotedText.trim() || !onImportCards) return;

    const savedGeminiKey = localStorage.getItem("settings_gemini_api_key") || "";
    const savedGroqKey = localStorage.getItem("settings_groq_api_key") || "";
    const modelToUse = buttonModels.makeCard || selectedModel || "gemini-2.5-flash";
    const langToUse = activeSession?.targetLanguage || targetLanguage || "German";

    try {
      const res = await fetch("/api/ai/make-card-from-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quotedText,
          targetLanguage: langToUse,
          geminiApiKey: savedGeminiKey,
          groqApiKey: savedGroqKey,
          model: modelToUse
        })
      });

      let cardData: Omit<Flashcard, "id" | "folderId" | "createdAt" | "streak">;

      if (res.ok) {
        const data = await res.json();
        if (data.card) {
          cardData = data.card;
        } else {
          throw new Error("Invalid response format");
        }
      } else {
        throw new Error("Failed to fetch card from AI");
      }

      // Check if folder named "بطاقات" exists
      const existingFolder = folders.find((f) => f.name && f.name.trim().toLowerCase() === "بطاقات");

      let targetFolderId: string | null = null;
      let newFolderData: Omit<Folder, "id" | "createdAt" | "updatedAt"> | null = null;

      if (existingFolder) {
        targetFolderId = existingFolder.id;
      } else {
        newFolderData = {
          name: "بطاقات",
          description: "", // لا يحتوي أي وصف
          color: "#3b82f6",
          frontLang: langToUse === "German" ? "de" : "en",
          backLang: "ar"
        };
      }

      onImportCards(newFolderData, [cardData], targetFolderId);
      setCardToastMessage(`تمت إضافة البطاقة "${cardData.frontText}" بنجاح إلى مجلد "بطاقات" 🎴`);
      setTimeout(() => setCardToastMessage(null), 3500);
    } catch (err) {
      console.warn("Error creating card from text via AI:", err);
      // Fallback local card creation
      const langShort = langToUse === "German" ? "de" : "en";
      const matchArt = quotedText.trim().match(/^(der|die|das)\s+(.+)$/i);
      let cleanFront = quotedText.trim();
      let articleFound = "";
      if (matchArt) {
        const noun = matchArt[2].trim();
        const cleanCandidate = noun.replace(/\([^)]*\)/g, "").replace(/\s*\/.*$/, "").trim();
        const isSingleNoun = cleanCandidate.split(/\s+/).length === 1 && !/[.!?]$/.test(cleanCandidate);
        if (isSingleNoun) {
          cleanFront = noun;
          articleFound = matchArt[1].toLowerCase();
        }
      }

      const fallbackCard: Omit<Flashcard, "id" | "folderId" | "createdAt" | "streak"> = {
        frontText: cleanFront,
        frontLang: langShort,
        backText: quotedText.trim(),
        backLang: "ar",
        translationHint: "بطاقة مضافة من النص المقتبس",
        isArticleMode: !!articleFound,
        correctArticle: articleFound,
        frontImage: `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanFront)}%20clear%20photo%20isolated%20educational?width=512&height=512&nologo=true`,
        autoImageCandidates: [`https://image.pollinations.ai/prompt/${encodeURIComponent(cleanFront)}%20clear%20photo%20isolated%20educational?width=512&height=512&nologo=true`],
        difficulty: "medium"
      };

      const existingFolder = folders.find((f) => f.name && f.name.trim().toLowerCase() === "بطاقات");

      let targetFolderId: string | null = null;
      let newFolderData: Omit<Folder, "id" | "createdAt" | "updatedAt"> | null = null;

      if (existingFolder) {
        targetFolderId = existingFolder.id;
      } else {
        newFolderData = {
          name: "بطاقات",
          description: "",
          color: "#3b82f6",
          frontLang: langShort,
          backLang: "ar"
        };
      }

      onImportCards(newFolderData, [fallbackCard], targetFolderId);
      setCardToastMessage(`تمت إضافة البطاقة "${quotedText}" إلى مجلد "بطاقات" 🎴`);
      setTimeout(() => setCardToastMessage(null), 3500);
    }
  };

  const currentLangObj = LANGUAGES.find((l) => l.code === (activeSession?.targetLanguage || targetLanguage)) || LANGUAGES[0];

  return (
    <div
      className={`flex-1 h-full w-full flex items-center justify-center p-2 sm:p-4 md:p-5 select-text overflow-hidden relative ${
        isDarkChat ? activeDarkTheme.surface.outerBg : "bg-gradient-to-b from-[#f4f8ff] via-[#f8fbff] to-[#eef4ff]"
      }`}
      dir="rtl"
      onClick={() => {
        if (isHeaderMenuOpen) setIsHeaderMenuOpen(false);
        if (isComposerMenuOpen) setIsComposerMenuOpen(false);
      }}
    >
      {/* Toast Alert Notification */}
      {cardToastMessage && (
        <div className="fixed top-6 left-1/2 -translate-x-1/2 z-[1000001] bg-emerald-600 text-white px-4 py-2 rounded-xl shadow-lg flex items-center gap-2 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 text-white shrink-0" />
          <span>{cardToastMessage}</span>
        </div>
      )}

      {/* MAIN STUDIO SHELL MATCHING MOCKUP */}
      <div
        className={`w-full max-w-6xl h-full max-h-[880px] rounded-2xl sm:rounded-[26px] shadow-2xl flex flex-col overflow-hidden relative border font-['IBM_Plex_Sans_Arabic','Tajawal',system-ui,sans-serif] ${
          isDarkChat
            ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} text-[#F3F4F6]`
            : "bg-white border-[#dbe7fb] text-slate-900"
        }`}
        onClick={(e) => {
          e.stopPropagation();
          if (isHeaderMenuOpen) setIsHeaderMenuOpen(false);
          if (isComposerMenuOpen) setIsComposerMenuOpen(false);
        }}
      >
        {/* 1. MINIMAL FULL-WIDTH TOP HEADER */}
        <header
          className={`px-4 sm:px-6 h-14 flex items-center justify-between gap-3 border-b shrink-0 relative ${
            isDarkChat
              ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.subtleBorder}`
              : "bg-white border-slate-200/80"
          }`}
        >
          {/* Right (RTL start): Mobile Menu + Persona Avatar/Name + Session Switcher */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                className={`md:hidden w-8 h-8 rounded-full transition-colors cursor-pointer flex items-center justify-center shrink-0 ${
                  isDarkChat ? "text-slate-300 hover:text-white hover:bg-white/[0.06]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                }`}
                title="القائمة"
              >
                <Menu className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSimplePersonaModal(true)}
              className={`flex items-center gap-2.5 min-w-0 rounded-full py-1 px-1.5 -mr-1.5 transition-colors cursor-pointer ${
                isDarkChat ? "hover:bg-white/[0.05]" : "hover:bg-slate-200/50"
              }`}
              title={isGroupSession ? "إدارة المشاركين والمتحدث" : "تغيير الشخصية"}
            >
              {isGroupSession ? (
                <div className="flex items-center -space-x-2 space-x-reverse shrink-0">
                  {sessionParticipants.slice(0, 3).map((p) => {
                    const isPinnedOrActive = pinnedSpeakerId ? p.id === pinnedSpeakerId : p.id === activeTargetSpeaker?.id;
                    return (
                      <div
                        key={p.id}
                        className={`rounded-full ring-2 transition-transform ${
                          isPinnedOrActive
                            ? isDarkChat
                              ? "ring-sky-400 z-10 scale-105"
                              : "ring-[#004ac6] z-10 scale-105"
                            : isDarkChat
                              ? "ring-[#11151C]"
                              : "ring-white"
                        }`}
                      >
                        <PersonaAvatarDisplay avatar={p.avatar} name={p.name} sizeClass="w-7 h-7 text-xs" />
                      </div>
                    );
                  })}
                  {sessionParticipants.length > 3 && (
                    <span
                      className={`w-6 h-6 rounded-full text-[10px] font-bold flex items-center justify-center ring-2 ${
                        isDarkChat
                          ? "bg-white/10 text-slate-200 ring-[#11151C]"
                          : "bg-slate-200 text-slate-700 ring-white"
                      }`}
                    >
                      +{sessionParticipants.length - 3}
                    </span>
                  )}
                </div>
              ) : (
                <PersonaAvatarDisplay avatar={activeTargetSpeaker.avatar} name={activeTargetSpeaker.name} sizeClass="w-8 h-8 text-sm" />
              )}
              <span className={`font-bold text-[14.5px] sm:text-[15px] truncate max-w-[150px] sm:max-w-[220px] ${
                isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
              }`}>
                {isGroupSession
                  ? pinnedSpeakerId
                    ? `${activeTargetSpeaker.name.split(" (")[0]} (+${sessionParticipants.length - 1})`
                    : `محادثة جماعية (${sessionParticipants.length})`
                  : activeTargetSpeaker.name.split(" (")[0]}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowSessionsModal(true)}
              className={`flex items-center gap-1 min-w-0 rounded-xl px-2 py-1 transition-colors cursor-pointer group ${
                isDarkChat ? "hover:bg-white/[0.05]" : "hover:bg-slate-200/50"
              }`}
              title="عرض وتبديل المحادثات المخزنة"
            >
              <span className={`text-xs sm:text-[13px] font-medium truncate max-w-[160px] sm:max-w-[260px] ${
                isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"
              }`}>
                {activeSession?.chatType === "exercise"
                  ? (activeSession?.exerciseTitle || activeSession?.title || `تمرين بـ${currentLangObj.label}`)
                  : `محادثة حرة بـ${currentLangObj.label}`}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                isDarkChat ? "text-slate-400 group-hover:text-white" : "text-slate-400 group-hover:text-[#004ac6]"
              }`} />
            </button>
          </div>

          {/* Left (RTL end): New Chat (+) + Overflow Menu (...) */}
          <div className="flex items-center gap-1 shrink-0 relative">
            <button
              type="button"
              onClick={() => {
                const defaultId = activePersonaId || personas[0]?.id || "";
                setSelectedPersonaForNewChat(defaultId);
                setSelectedPersonasForNewChat(defaultId ? [defaultId] : []);
                setShowNewChatModal(true);
              }}
              title="محادثة جديدة"
              className={`w-8 h-8 rounded-full transition-colors cursor-pointer flex items-center justify-center ${
                isDarkChat ? "text-slate-300 hover:text-white hover:bg-white/[0.07]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
              }`}
            >
              <Plus className="w-4.5 h-4.5" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsHeaderMenuOpen((prev) => !prev);
                if (isComposerMenuOpen) setIsComposerMenuOpen(false);
              }}
              title="المزيد من الخيارات"
              className={`w-8 h-8 rounded-full transition-colors cursor-pointer flex items-center justify-center ${
                isDarkChat ? "text-slate-300 hover:text-white hover:bg-white/[0.07]" : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
              }`}
            >
              <MoreHorizontal className="w-4.5 h-4.5" />
            </button>

            {/* Header Overflow Dropdown */}
            <AnimatePresence>
              {isHeaderMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={{ duration: 0.12 }}
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute top-full left-0 mt-1.5 w-60 rounded-2xl border shadow-2xl p-1.5 z-40 space-y-0.5 ${
                    isDarkChat
                      ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.bodyText.bodyClass}`
                      : "bg-white/95 backdrop-blur-md border-[#dbe7fb] text-slate-800"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderMenuOpen(false);
                      setShowSessionsModal(true);
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isDarkChat ? activeDarkTheme.surface.cardHoverBg : "hover:bg-[#f4f8ff]"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <MessageSquare className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>المحادثات المخزنة</span>
                    </span>
                    <span className={`text-[11px] tabular-nums ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-400"}`}>
                      {sessions.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderMenuOpen(false);
                      setShowSimplePersonaModal(true);
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isDarkChat ? "hover:bg-white/[0.06]" : "hover:bg-slate-100"
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Users className={`w-3.5 h-3.5 shrink-0 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span className="truncate">الشخصية ({activePersona.name})</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderMenuOpen(false);
                      setShowLangLevelModal(true);
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isDarkChat ? "hover:bg-white/[0.06]" : "hover:bg-slate-100"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Languages className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>اللغة والمستوى</span>
                    </span>
                    <span className={`text-[11px] ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-400"}`}>
                      {currentLangObj.label} • {targetLevel}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsHeaderMenuOpen(false);
                      setShowMobileSettingsMenu(true);
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                      isDarkChat ? "hover:bg-white/[0.06]" : "hover:bg-slate-100"
                    }`}
                  >
                    <Sliders className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                    <span>الإعدادات والنماذج</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      toggleChatTheme();
                      setIsHeaderMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                      isDarkChat ? "hover:bg-white/[0.06]" : "hover:bg-slate-100"
                    }`}
                  >
                    {isDarkChat ? (
                      <Sun className={`w-3.5 h-3.5 ${activeDarkTheme.buttonAccent.accentTextClass}`} />
                    ) : (
                      <Moon className="w-3.5 h-3.5 text-[#004ac6]" />
                    )}
                    <span>{isDarkChat ? "الوضع النهاري" : "الوضع الداكن"}</span>
                  </button>

                  {activeSession && allSessionMessages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        setSessions((prev) =>
                          prev.map((s) => (s.id === activeSession.id ? { ...s, messages: [] } : s))
                        );
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                        isDarkChat ? "text-rose-400 hover:bg-rose-500/10" : "text-rose-600 hover:bg-rose-50"
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>مسح المحادثة</span>
                    </button>
                  )}

                  {onBackToLibrary && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsHeaderMenuOpen(false);
                        onBackToLibrary();
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                        isDarkChat ? "hover:bg-white/[0.06] text-slate-300" : "hover:bg-slate-100 text-slate-700"
                      }`}
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>العودة للمكتبة</span>
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </header>

        {/* 2. SPLIT WORKSPACE BODY: CHAT COLUMN (RIGHT IN RTL) + RESPONSE PHOTOS PANEL (LEFT IN RTL) */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden relative">
          {/* YOUTUBE-STYLE AMBIENT GLOW BACKDROP SPANNING BOTH CHAT & RESPONSE PHOTOS */}
          {(() => {
            if (!isMediaPanelOpen || !activeMediaMessage?.personaReply) return null;
            const urls = (activeMediaMessage.personaReply.imageUrls || []).filter(
              (u) => Boolean(u) && !isImageUrlBroken(u)
            );
            const ambientUrl =
              activeMediaImageUrl && urls.includes(activeMediaImageUrl)
                ? activeMediaImageUrl
                : urls[0] || "";
            if (!ambientUrl) return null;
            return (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden z-0 transition-opacity duration-500"
              >
                <img
                  src={ambientUrl}
                  alt=""
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover scale-150 select-none transition-opacity duration-500 [mask-image:radial-gradient(ellipse_95%_85%_at_18%_48%,rgba(0,0,0,0.9)_0%,rgba(0,0,0,0.42)_48%,transparent_88%)] ${
                    isDarkChat
                      ? "blur-[96px] sm:blur-[120px] saturate-125 brightness-90 opacity-[0.16]"
                      : "blur-[96px] sm:blur-[120px] saturate-125 brightness-105 opacity-[0.09]"
                  }`}
                />
              </div>
            );
          })()}

          {/* MAIN CHAT COLUMN */}
          <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden relative z-10">
            {/* Pinned Active Exercise Card (Only when in Exercise Mode) */}
            {activeSession && (
              <StickyExerciseHeaderBar
                session={activeSession}
                onToggleStep={handleToggleChecklistStep}
                isDark={isDarkChat}
                darkTheme={activeDarkTheme}
              />
            )}

            {/* CHAT MESSAGES BODY */}
            <div
              ref={chatContainerRef}
              onScroll={handleChatScroll}
              className="flex-1 overflow-y-auto no-scrollbar px-4 sm:px-8 py-5 select-text bg-transparent"
            >
              {visibleMessages.length === 0 && !loading ? (
                <div className="min-h-full flex flex-col items-center justify-center py-8 text-center">
                  <div className="max-w-sm space-y-3 flex flex-col items-center">
                    {isGroupSession ? (
                      <div className="flex items-center -space-x-2.5 space-x-reverse">
                        {sessionParticipants.slice(0, 4).map((p) => (
                          <div
                            key={p.id}
                            className={`rounded-full ring-2 ${isDarkChat ? "ring-[#11151C]" : "ring-white"}`}
                          >
                            <PersonaAvatarDisplay avatar={p.avatar} name={p.name} sizeClass="w-12 h-12 text-xl" />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <PersonaAvatarDisplay avatar={activeTargetSpeaker.avatar} name={activeTargetSpeaker.name} sizeClass="w-14 h-14 text-2xl" />
                    )}
                    <div className="space-y-1">
                      <p className={`text-[15px] font-semibold ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                        {isGroupSession
                          ? `تحدث مع ${sessionParticipants.map((p) => p.name.split(" (")[0]).slice(0, 3).join(" و")} بـ${currentLangObj.label}`
                          : `تحدث مع ${activeTargetSpeaker.name.split(" (")[0]} بـ${currentLangObj.label}`}
                      </p>
                      <p className={`text-xs ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                        {isGroupSession
                          ? "يرد المتحدث الأنسب تلقائياً أو اضغط على أي شخصية لاختيارها"
                          : "اكتب رسالتك في الأسفل للبدء فوراً"}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-5 py-1">
                  {/* Load 10 Earlier Messages Button */}
                  {hasMoreMessages && (
                    <div className="flex justify-center pb-1">
                      <button
                        type="button"
                        onClick={handleLoadMoreMessages}
                        className={`px-3.5 py-1.5 font-medium text-xs rounded-full border transition-colors cursor-pointer flex items-center gap-1.5 ${
                          isDarkChat
                            ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} text-slate-300 ${activeDarkTheme.surface.cardBorder}`
                            : "bg-[#f8fbff] hover:bg-[#eef4ff] text-slate-600 border-[#dce8fb]"
                        }`}
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>عرض 10 رسائل أقدم ({totalMsgsCount - visibleMessagesCount} متبقية)</span>
                      </button>
                    </div>
                  )}

                  {visibleMessages.map((msg) => {
                    const isUser = msg.sender === "user";
                    const hasAnalysis = !!msg.analysis;

                    const msgIdxInAll = allSessionMessages.findIndex((m) => m.id === msg.id);
                    const nextAiMsg = msgIdxInAll >= 0 ? allSessionMessages[msgIdxInAll + 1] : null;
                    const hasValidAiReply = Boolean(
                      nextAiMsg &&
                      nextAiMsg.sender === "ai" &&
                      (nextAiMsg.personaReply || nextAiMsg.chatReply || nextAiMsg.analysis)
                    );

                    const isInContextMemory = isUser
                      ? hasValidAiReply
                      : Boolean(msg.personaReply || msg.chatReply || msg.analysis);

                    if (isUser) {
                      const correctionData: CorrectorAnalysis | null =
                        nextAiMsg?.personaReply?.userCorrection ||
                        nextAiMsg?.analysis ||
                        null;

                      const hasCorrectionContent =
                        correctionData &&
                        (correctionData.correctedText || correctionData.explanationAr || correctionData.nativeVersion || correctionData.score !== undefined);

                      const isUserMsgLtr = shouldDisplayGermanLtr(msg.text, activeSession?.targetLanguage);
                      return (
                        <div key={msg.id} className="flex flex-col items-start gap-1">
                          <div
                            dir={isUserMsgLtr ? "ltr" : "rtl"}
                            className={`max-w-[84%] sm:max-w-[72%] px-4 py-1.5 rounded-[20px] text-[14px] sm:text-[14.5px] leading-relaxed font-medium whitespace-pre-wrap ${
                              isUserMsgLtr ? "text-left" : "text-right"
                            } ${
                              isDarkChat
                                ? activeDarkTheme.userBubble.bubbleClass
                                : "bg-[#eef4ff] text-slate-900"
                            }`}
                          >
                            {msg.text}
                          </div>

                          {/* Colored Score Only Indicator (Click to open details) */}
                          {hasCorrectionContent && (() => {
                            const rawScore = correctionData?.score;
                            const displayScore =
                              typeof rawScore === "number" && !Number.isNaN(rawScore)
                                ? Math.max(0, Math.min(100, Math.round(rawScore)))
                                : correctionData?.hasErrors
                                ? 70
                                : 100;
                            const scoreColorClass =
                              displayScore >= 85
                                ? isDarkChat
                                  ? "bg-emerald-500/20 text-emerald-400"
                                  : "bg-emerald-100 text-emerald-700"
                                : displayScore >= 65
                                ? isDarkChat
                                  ? "bg-amber-500/20 text-amber-400"
                                  : "bg-amber-100 text-amber-700"
                                : isDarkChat
                                ? "bg-rose-500/20 text-rose-400"
                                : "bg-rose-100 text-rose-700";

                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveCorrectionModalData({
                                    corr: correctionData,
                                    msgId: msg.id,
                                    userText: msg.text,
                                    targetLanguage: activeSession?.targetLanguage || targetLanguage
                                  })
                                }
                                className={`inline-flex items-center justify-center px-2 py-0.5 rounded-lg text-[11px] font-bold tabular-nums cursor-pointer transition-opacity hover:opacity-85 ${scoreColorClass}`}
                                title="عرض التصحيح"
                              >
                                {displayScore}
                              </button>
                            );
                          })()}

                          {/* Failed / Unanswered Message Actions */}
                          {!isInContextMemory && !loading && (
                            <div className="flex items-center gap-2 pt-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const textToResend = msg.text;
                                  const targetSendMode = msg.sendMode || "persona";
                                  handleSendMessage(targetSendMode, textToResend, undefined, msg.id);
                                }}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                                  isDarkChat ? activeDarkTheme.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                                }`}
                                title="إعادة الإرسال الآن"
                              >
                                <RotateCw className="w-3 h-3" />
                                <span>إعادة إرسال</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setInputText(msg.text);
                                  setEditingMessageId(msg.id);
                                  textareaRef.current?.focus();
                                }}
                                className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                                }`}
                                title="تعديل"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setSessions((prev) =>
                                    prev.map((s) => {
                                      if (s.id !== activeSessionId) return s;
                                      const idx = s.messages.findIndex((m) => m.id === msg.id);
                                      const filtered = s.messages.filter((m, i) => {
                                        if (m.id === msg.id) return false;
                                        if (idx >= 0 && i === idx + 1 && m.id.startsWith("msg-error-")) return false;
                                        return true;
                                      });
                                      return { ...s, messages: filtered };
                                    })
                                  );
                                }}
                                className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                                  isDarkChat ? "text-rose-400 hover:bg-rose-500/10" : "text-rose-600 hover:bg-rose-50"
                                }`}
                                title="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    }

                    const isErrorMsg = Boolean(
                      msg.id.startsWith("msg-error-") ||
                      msg.text.startsWith("⚠️")
                    );

                    // 1) Persona Reply -> Unboxed Direct Canvas Layout matching Mockup
                    if (msg.personaReply) {
                      return (
                        <div key={msg.id} className="w-full py-0.5">
                          <PersonaMessageCard
                            msg={msg}
                            personas={[...(activeSession?.exercisePersonas || []), ...personas]}
                            onSpeak={handleSpeakText}
                            onCopy={handleCopyText}
                            isCopied={copiedId === msg.id}
                            onSaveFlashcards={handleCreateFlashcardsFromAnalysis}
                            autoSlideInterval={autoSlideInterval}
                            onCreateCard={handleMakeCardFromQuotedText}
                            onOpenChat={handleOpenSentenceChat}
                            isDark={isDarkChat}
                            darkTheme={activeDarkTheme}
                            showSpeakerLabel={isGroupSession}
                            isMediaSelected={activeMediaMessage?.id === msg.id}
                            isMediaOpen={isMediaPanelOpen}
                            onSelectMedia={handleToggleSelectMedia}
                            isLatestPersonaMsg={msg.id === latestPersonaMsgId}
                            isSpeakingThisMsg={activeSpeakingInfo?.msgId === msg.id}
                          />
                        </div>
                      );
                    }

                    // 2) Chat Q&A Reply -> Clean Unboxed Editorial Canvas
                    if (msg.chatReply) {
                      return (
                        <div key={msg.id} dir="auto" className="w-full space-y-2 text-start py-0.5">
                          {msg.chatReply.title && (
                            <div className={`text-sm font-bold ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                              {msg.chatReply.title}
                            </div>
                          )}

                          <div className={`text-[15px] leading-[1.75] ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-800"}`}>
                            <FormattedText
                              text={msg.chatReply.replyText}
                              isDark={isDarkChat}
                              darkTheme={activeDarkTheme}
                              onSpeak={(t) => handleSpeakText(t, msg.targetLanguage)}
                              onCopy={(t) => handleCopyText(t, msg.id)}
                              onCreateCard={handleMakeCardFromQuotedText}
                              onOpenChat={handleOpenSentenceChat}
                            />
                          </div>

                          <div dir="ltr" className="flex items-center gap-3 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleSpeakText(msg.chatReply!.replyText, msg.targetLanguage)}
                              className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-500 hover:text-[#004ac6] hover:bg-slate-100"
                              }`}
                              title="نطق الإجابة"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyText(msg.chatReply!.replyText, msg.id)}
                              className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-500 hover:text-[#004ac6] hover:bg-slate-100"
                              }`}
                              title="نسخ النص"
                            >
                              {copiedId === msg.id ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      );
                    }

                    // 3) Error or Structured Analysis Report
                    return (
                      <div
                        key={msg.id}
                        dir="auto"
                        className={`w-full rounded-2xl border px-4 sm:px-6 py-4 sm:py-5 space-y-3.5 text-start ${
                          isErrorMsg
                            ? isDarkChat
                              ? "bg-rose-950/25 border-rose-500/35 text-rose-100"
                              : "bg-rose-50/80 border-rose-200 text-rose-950"
                            : isDarkChat
                              ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.bodyText.bodyClass}`
                              : "bg-gradient-to-b from-white to-[#fafcff] border-[#e3ecfa] shadow-[0_1px_4px_rgba(0,74,198,0.03)] text-slate-800"
                        }`}
                      >
                        {!hasAnalysis && (
                          <FormattedText
                            text={msg.text}
                            isDark={isDarkChat}
                            darkTheme={activeDarkTheme}
                            onSpeak={(t) => handleSpeakText(t, msg.targetLanguage)}
                            onCopy={(t) => handleCopyText(t, msg.id)}
                            onCreateCard={handleMakeCardFromQuotedText}
                            onOpenChat={handleOpenSentenceChat}
                          />
                        )}

                        {hasAnalysis && msg.analysis && (
                          <div className="space-y-4">
                            <div
                              className={`flex items-center justify-between pb-3 border-b flex-wrap gap-2 ${
                                isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <span
                                  className={`px-2.5 h-8 rounded-xl flex items-center justify-center font-bold text-xs tabular-nums ${
                                    msg.analysis.score >= 85
                                      ? isDarkChat
                                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                        : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : msg.analysis.score >= 65
                                        ? isDarkChat
                                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                                          : "bg-amber-50 text-amber-700 border border-amber-200"
                                        : isDarkChat
                                          ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                                          : "bg-rose-50 text-rose-700 border border-rose-200"
                                  }`}
                                >
                                  {msg.analysis.score} / 100
                                </span>
                                <span className={`font-bold text-sm ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                                  تحليل وتصحيح الجملة
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleSpeakText(msg.analysis!.correctedText, msg.targetLanguage)}
                                  className={`w-8 h-8 rounded-full transition-colors cursor-pointer flex items-center justify-center ${
                                    isDarkChat ? "text-slate-300 hover:text-white hover:bg-white/[0.06]" : "text-slate-600 hover:text-[#004ac6] hover:bg-slate-100"
                                  }`}
                                  title="استماع للنص المصحح"
                                >
                                  <Volume2 className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleCopyText(msg.analysis!.correctedText, msg.id)}
                                  className={`w-8 h-8 rounded-full transition-colors cursor-pointer flex items-center justify-center ${
                                    isDarkChat ? "text-slate-300 hover:text-white hover:bg-white/[0.06]" : "text-slate-600 hover:text-[#004ac6] hover:bg-slate-100"
                                  }`}
                                  title="نسخ التصحيح"
                                >
                                  {copiedId === msg.id ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenSentenceChat(
                                      msg.analysis!.correctedText || msg.text,
                                      msg.analysis?.improvedExpressionExplanationAr || msg.analysis?.explanationAr
                                    )
                                  }
                                  className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                                    isDarkChat ? activeDarkTheme.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                                  }`}
                                  title="مناقشة هذه الجملة مع المساعد اللغوي"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                  <span>شات للجملة</span>
                                </button>
                              </div>
                            </div>

                            {(() => {
                              const hasCardCorrections = Boolean(msg.analysis!.hasErrors && msg.analysis!.corrections.length > 0);
                              const origTrimmed = (msg.analysis!.originalText || "").trim();
                              const corrTrimmed = (msg.analysis!.correctedText || "").trim();
                              const isCardErrorFree =
                                !hasCardCorrections &&
                                !msg.analysis!.hasErrors &&
                                (!corrTrimmed || !origTrimmed || origTrimmed.toLowerCase() === corrTrimmed.toLowerCase());

                              if (isCardErrorFree) {
                                return (
                                  <div
                                    className={`p-3.5 rounded-xl border space-y-1.5 ${
                                      isDarkChat
                                        ? "bg-emerald-500/[0.07] border-emerald-500/25"
                                        : "bg-emerald-50/60 border-emerald-200/80"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className={`text-[11.5px] font-semibold ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"}`}>
                                        الرسالة الحالية
                                      </span>
                                      <span className={`text-[11.5px] font-bold flex items-center gap-1 ${isDarkChat ? "text-emerald-400" : "text-emerald-700"}`}>
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                        <span>صحيحة</span>
                                      </span>
                                    </div>
                                    <p
                                      className={`font-medium text-[15px] leading-[1.7] whitespace-pre-wrap ${
                                        msg.targetLanguage === "Arabic" ? "text-right" : "text-left"
                                      } ${isDarkChat ? "text-white" : "text-slate-900"}`}
                                      dir={msg.targetLanguage === "Arabic" ? "rtl" : "ltr"}
                                      style={{ wordBreak: "break-word" }}
                                    >
                                      {msg.analysis!.originalText || msg.analysis!.correctedText}
                                    </p>
                                  </div>
                                );
                              }

                              return (
                                <>
                                  <div
                                    className={`p-3.5 rounded-xl border space-y-1 ${
                                      isDarkChat
                                        ? "bg-emerald-500/[0.07] border-emerald-500/25"
                                        : "bg-emerald-50/60 border-emerald-200/80"
                                    }`}
                                  >
                                    <span className={`text-[11.5px] font-semibold flex items-center gap-1.5 ${isDarkChat ? "text-emerald-400" : "text-emerald-700"}`}>
                                      <CheckCheck className="w-3.5 h-3.5" />
                                      <span>المصححة</span>
                                    </span>
                                    <p
                                      className={`font-medium text-[15px] leading-[1.7] whitespace-pre-wrap ${
                                        msg.targetLanguage === "Arabic" ? "text-right" : "text-left"
                                      } ${isDarkChat ? "text-white" : "text-slate-900"}`}
                                      dir={msg.targetLanguage === "Arabic" ? "rtl" : "ltr"}
                                      style={{ wordBreak: "break-word" }}
                                    >
                                      {msg.analysis!.correctedText}
                                    </p>
                                  </div>

                                  {hasCardCorrections && (
                                    <div className="space-y-2">
                                      <h4 className={`text-xs font-bold flex items-center gap-1.5 ${isDarkChat ? activeDarkTheme.subAccent.h3Class : "text-slate-800"}`}>
                                        <span>تفاصيل التصحيح</span>
                                      </h4>

                                      <div className="space-y-2">
                                        {msg.analysis!.corrections.map((corr, idx) => (
                                          <div
                                            key={idx}
                                            className={`p-3 rounded-xl border space-y-1.5 text-xs ${
                                              isDarkChat
                                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.subtleBorder}`
                                                : "bg-slate-50/80 border-slate-200/80"
                                            }`}
                                          >
                                            <div className="flex items-center gap-2 flex-wrap" dir={msg.targetLanguage === "Arabic" ? "rtl" : "ltr"}>
                                              <span
                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md line-through font-medium ${
                                                  isDarkChat
                                                    ? "bg-rose-500/15 text-rose-300 decoration-rose-400/75"
                                                    : "bg-rose-50 text-rose-700 decoration-rose-400"
                                                }`}
                                              >
                                                {corr.originalSegment}
                                              </span>
                                              <span className={isDarkChat ? "text-slate-500" : "text-slate-400"}>➔</span>
                                              <span
                                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold ${
                                                  isDarkChat
                                                    ? "bg-emerald-500/15 text-emerald-300"
                                                    : "bg-emerald-50 text-emerald-800"
                                                }`}
                                              >
                                                {corr.correctedSegment}
                                              </span>
                                            </div>

                                            {corr.reasonAr && (
                                              <p className={`text-xs sm:text-[13px] leading-relaxed ${isDarkChat ? activeDarkTheme.bodyText.secondaryClass : "text-slate-600"}`}>
                                                {corr.reasonAr}
                                              </p>
                                            )}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}
                                </>
                              );
                            })()}

                            {msg.analysis.nativeVersion && (
                              <div className={`pt-3 border-t space-y-1 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                                <span className={`text-xs font-bold block ${isDarkChat ? activeDarkTheme.subAccent.h3Class : "text-[#004ac6]"}`}>
                                  صياغة المتحدث الأصلي
                                </span>
                                <p
                                  className={`font-medium text-[14.5px] leading-[1.7] whitespace-pre-wrap ${
                                    msg.targetLanguage === "Arabic" ? "text-right" : "text-left"
                                  } ${isDarkChat ? "text-white" : "text-slate-900"}`}
                                  dir={msg.targetLanguage === "Arabic" ? "rtl" : "ltr"}
                                >
                                  {msg.analysis.nativeVersion}
                                </p>
                              </div>
                            )}

                            {msg.analysis.improvedExpressionText && (
                              <div className={`pt-3 border-t space-y-1.5 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                                <div className="flex items-center justify-between gap-2">
                                  <span className={`text-xs font-bold ${isDarkChat ? activeDarkTheme.subAccent.h3Class : "text-[#004ac6]"}`}>
                                    تحسين التعبير
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleSpeakText(msg.analysis!.improvedExpressionText!, msg.targetLanguage)}
                                      className={`p-1 rounded-lg transition-colors cursor-pointer ${isDarkChat ? "text-slate-400 hover:text-white" : "text-slate-500 hover:text-[#004ac6]"}`}
                                      title="نطق"
                                    >
                                      <Volume2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyText(msg.analysis!.improvedExpressionText!, `${msg.id}-improved`)}
                                      className={`p-1 rounded-lg transition-colors cursor-pointer ${isDarkChat ? "text-slate-400 hover:text-white" : "text-slate-500 hover:text-[#004ac6]"}`}
                                      title="نسخ"
                                    >
                                      {copiedId === `${msg.id}-improved` ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenSentenceChat(msg.analysis!.improvedExpressionText!, msg.analysis?.improvedExpressionExplanationAr)}
                                      className={`p-1 rounded-lg transition-colors cursor-pointer ${isDarkChat ? "text-slate-400 hover:text-white" : "text-slate-500 hover:text-[#004ac6]"}`}
                                      title="شات للجملة"
                                    >
                                      <MessageSquare className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>

                                <p
                                  className={`font-semibold text-[14.5px] leading-[1.7] whitespace-pre-wrap ${
                                    msg.targetLanguage === "Arabic" ? "text-right" : "text-left"
                                  } ${isDarkChat ? "text-white" : "text-slate-900"}`}
                                  dir={msg.targetLanguage === "Arabic" ? "rtl" : "ltr"}
                                >
                                  {msg.analysis.improvedExpressionText}
                                </p>

                                {msg.analysis.improvedExpressionExplanationAr && (
                                  <p className={`text-xs sm:text-[13px] leading-relaxed ${isDarkChat ? activeDarkTheme.bodyText.secondaryClass : "text-slate-600"}`}>
                                    {msg.analysis.improvedExpressionExplanationAr}
                                  </p>
                                )}
                              </div>
                            )}

                            {onImportCards && (
                              <div className={`pt-2.5 border-t flex items-center justify-between flex-wrap gap-2 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                                {importedSessionId === msg.id ? (
                                  <span className="text-xs font-semibold text-emerald-500 flex items-center gap-1.5">
                                    <CheckCircle2 className="w-4 h-4" />
                                    تمت إضافة البطاقات بنجاح
                                  </span>
                                ) : showFolderPickerForMsg === msg.id ? (
                                  <div className="flex items-center gap-2 w-full flex-wrap">
                                    <select
                                      value={selectedTargetFolderId}
                                      onChange={(e) => setSelectedTargetFolderId(e.target.value)}
                                      className={`text-xs font-semibold px-3 py-1.5 rounded-xl border focus:outline-none ${
                                        isDarkChat
                                          ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.cardBorder} text-slate-100`
                                          : "bg-slate-50 text-slate-800 border-slate-200"
                                      }`}
                                    >
                                      <option value="">المجلد الرئيسي (المكتبة)</option>
                                      {folders.map((f) => (
                                        <option key={f.id} value={f.id}>
                                          {f.name}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => handleCreateFlashcardsFromAnalysis(msg.id, msg.analysis!)}
                                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                                    >
                                      حفظ الآن
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setShowFolderPickerForMsg(null)}
                                      className={`px-2 py-1.5 text-xs font-medium cursor-pointer ${isDarkChat ? "text-slate-400 hover:text-white" : "text-slate-500 hover:text-slate-800"}`}
                                    >
                                      إلغاء
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (folders.length > 0) {
                                        setShowFolderPickerForMsg(msg.id);
                                      } else {
                                        handleCreateFlashcardsFromAnalysis(msg.id, msg.analysis!);
                                      }
                                    }}
                                    className={`px-3 py-1.5 rounded-full border text-xs font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${
                                      isDarkChat
                                        ? `${activeDarkTheme.surface.shellBg} hover:bg-white/[0.06] ${activeDarkTheme.surface.cardBorder} text-slate-200`
                                        : "bg-slate-50 hover:bg-[#eef4ff] border-slate-200 text-slate-700"
                                    }`}
                                  >
                                    <BookOpen className="w-3.5 h-3.5" />
                                    <span>حفظ الأخطاء كبطاقات</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Minimal Loading Indicator */}
                  {loading && (
                    <div className={`flex items-center gap-2 text-xs font-medium py-1 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                      <RefreshCw className={`w-3.5 h-3.5 animate-spin ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>جارٍ إعداد الإجابة...</span>
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>
              )}
            </div>

            {/* 3. ULTRA-CLEAN COMPOSER PILL MATCHING MOCKUP */}
            <div className="px-4 sm:px-7 pb-4 pt-2 shrink-0 relative bg-transparent">
              {/* Editing Banner */}
              {editingMessageId && (
                <div
                  className={`flex items-center justify-between px-3 py-1.5 rounded-xl border text-xs font-medium mb-2 ${
                    isDarkChat
                      ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} text-slate-200`
                      : "bg-[#eef4ff] border-[#c7dbfe] text-[#004ac6]"
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>جاري تعديل الرسالة</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMessageId(null);
                      setInputText("");
                    }}
                    className="p-0.5 rounded-lg hover:bg-black/10 cursor-pointer"
                    title="إلغاء التعديل"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Expandable Special Characters Row */}
              {showSpecialChars && (
                <div dir="ltr" className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-2">
                  {(SPECIAL_CHARS[currentLangObj.code] || SPECIAL_CHARS["German"]).map((char) => (
                    <button
                      key={char}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleInsertChar(char)}
                      className={`min-w-[30px] h-7 px-2 font-semibold text-xs rounded-lg border transition-colors cursor-pointer flex items-center justify-center font-mono select-none shrink-0 ${
                        isDarkChat
                          ? `${activeDarkTheme.surface.cardBg} hover:bg-white/[0.08] ${activeDarkTheme.surface.cardBorder} text-slate-200`
                          : "bg-white hover:bg-[#eef4ff] border-[#dbe7fb] text-slate-800"
                      }`}
                      title={`إضافة الحرف '${char}'`}
                    >
                      {char}
                    </button>
                  ))}
                </div>
              )}

              {/* Simple "Suggest Reply" Results / Loading Strip Above Composer (triggered from '+' options menu) */}
              {(isSuggestingReplies || suggestReplyError || replySuggestions.length > 0) && (
                <div className="mb-2 px-0.5 space-y-1.5">
                  {isSuggestingReplies ? (
                    <div className={`flex items-center justify-between gap-2 px-3 py-2 rounded-2xl border text-xs animate-fade-in ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.bodyText.secondaryClass}`
                        : "bg-[#f8fbff] border-[#dbe7fb] text-slate-600"
                    }`}>
                      <span className="flex items-center gap-2 font-medium">
                        <Loader2 className={`w-3.5 h-3.5 animate-spin ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                        <span>جاري اقتراح ردود طبيعية...</span>
                      </span>
                    </div>
                  ) : suggestReplyError ? (
                    <div className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border text-xs ${
                      isDarkChat
                        ? "bg-rose-950/40 border-rose-500/30 text-rose-200"
                        : "bg-rose-50 border-rose-200 text-rose-700"
                    }`}>
                      <span className="truncate">{suggestReplyError}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={handleFetchReplySuggestions}
                          className="font-bold underline cursor-pointer px-1"
                        >
                          إعادة
                        </button>
                        <button
                          type="button"
                          onClick={() => setSuggestReplyError(null)}
                          className="p-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className={`rounded-2xl border p-2 space-y-1.5 animate-fade-in ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardBorder}`
                        : "bg-[#f8fbff] border-[#dbe7fb]"
                    }`}>
                      <div className="flex items-center justify-between px-1">
                        <span className={`text-[11px] font-bold flex items-center gap-1.5 ${
                          isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"
                        }`}>
                          <Lightbulb className="w-3.5 h-3.5" />
                          <span>اقتراح رد</span>
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleFetchReplySuggestions}
                            disabled={isSuggestingReplies}
                            className={`p-1 rounded-lg transition-colors cursor-pointer ${
                              isDarkChat
                                ? "text-slate-400 hover:text-white hover:bg-white/[0.06]"
                                : "text-slate-500 hover:text-[#004ac6] hover:bg-white"
                            }`}
                            title="توليد اقتراحات جديدة"
                          >
                            <RotateCw className={`w-3.5 h-3.5 ${isSuggestingReplies ? "animate-spin" : ""}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setReplySuggestions([])}
                            className={`p-1 rounded-lg transition-colors cursor-pointer ${
                              isDarkChat
                                ? "text-slate-400 hover:text-white hover:bg-white/[0.06]"
                                : "text-slate-500 hover:text-slate-800 hover:bg-white"
                            }`}
                            title="إخفاء الاقتراحات"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        {replySuggestions.map((item, idx) => (
                          <div
                            key={idx}
                            onClick={() => {
                              setInputText(item.text);
                              setTimeout(() => {
                                const el = textareaRef.current;
                                if (el) {
                                  el.focus();
                                  const len = item.text.length;
                                  el.setSelectionRange(len, len);
                                }
                              }, 20);
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 group ${
                              isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder}`
                                : "bg-white hover:bg-[#eef4ff] border-[#dbe7fb]/80"
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div
                                dir={shouldDisplayGermanLtr(item.text, currentLangObj.code, "persona") ? "ltr" : "rtl"}
                                className={`text-xs font-semibold leading-snug ${
                                  shouldDisplayGermanLtr(item.text, currentLangObj.code, "persona") ? "text-left" : "text-right"
                                } ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}
                              >
                                {item.text}
                              </div>
                              {item.translationAr && (
                                <div className={`text-[11px] leading-snug truncate ${
                                  isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                                }`}>
                                  {item.translationAr}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {item.toneLabel && (
                                <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-md border ${
                                  isDarkChat
                                    ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.bodyText.secondaryClass}`
                                    : "bg-slate-50 border-slate-200 text-slate-600"
                                }`}>
                                  {item.toneLabel}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSpeakText(item.text, currentLangObj.code);
                                }}
                                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                  isDarkChat
                                    ? "text-slate-400 hover:text-white hover:bg-white/[0.08]"
                                    : "text-slate-400 hover:text-[#004ac6] hover:bg-blue-50"
                                }`}
                                title="استماع للنطق"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Quiet Non-Default Mode Indicator (Only shown when switched to Correct or Question mode) */}
              {composerMode !== "persona" && (
                <div className="flex items-center justify-between mb-2 px-1">
                  <button
                    type="button"
                    onClick={() => setComposerMode("persona")}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer transition-colors ${
                      isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"
                    }`}
                  >
                    <span>
                      {composerMode === "correct" ? "وضع: فحص وتصحيح الجملة" : "وضع: طرح سؤال لغوي"}
                    </span>
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {micError && (
                <div
                  role="alert"
                  className={`mb-2 px-3 py-2 rounded-2xl border flex items-center justify-between gap-2 text-xs font-medium ${
                    isDarkChat
                      ? "bg-rose-950/50 border-rose-500/35 text-rose-200"
                      : "bg-rose-50 border-rose-200 text-rose-700"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                    <span>{micError}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setMicError(null)}
                    className="p-1 rounded-lg hover:bg-black/15 cursor-pointer shrink-0"
                    title="إغلاق التنبيه"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {micState === "recording" || micState === "transcribing" ? (
                <div
                  dir="ltr"
                  className={`rounded-[26px] border backdrop-blur-md transition-colors px-2 py-1.5 flex items-center justify-between gap-2 min-h-[50px] ${
                    isDarkChat
                      ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                      : "bg-white/95 border-[#dbe7fb] shadow-[0_2px_10px_rgba(0,74,198,0.05)]"
                  }`}
                >
                  {/* Left: Cancel Circle Button (X) */}
                  <button
                    type="button"
                    onClick={() => cancelMicAndTranscription(micState === "recording")}
                    aria-label="إلغاء التسجيل"
                    title="إلغاء التسجيل"
                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 border transition-colors cursor-pointer active:scale-95 ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.subtleBorder} bg-white/[0.03] ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass}`
                        : "border-slate-200 bg-slate-100/80 hover:bg-slate-200 text-slate-700"
                    }`}
                  >
                    <X className="w-4 h-4" />
                  </button>

                  {/* Center: Scrolling Dot-to-Bar Waveform (or Subtle Transcribing Status) */}
                  {micState === "recording" ? (
                    <div
                      aria-label="مؤشر الصوت المباشر"
                      className="flex-1 min-w-0 flex items-center justify-between gap-[2.5px] h-8 px-1.5 overflow-hidden [mask-image:linear-gradient(to_right,transparent_0%,black_6%,black_94%,transparent_100%)]"
                    >
                      {micWaveform.map((sample, idx) => {
                        const isQuiet = sample <= 0.04;
                        const heightClass = isQuiet
                          ? "h-[2px] opacity-30"
                          : sample < 0.14
                            ? "h-1 opacity-65"
                            : sample < 0.24
                              ? "h-1.5 opacity-75"
                              : sample < 0.34
                                ? "h-2 opacity-80"
                                : sample < 0.45
                                  ? "h-2.5 opacity-85"
                                  : sample < 0.56
                                    ? "h-3 opacity-90"
                                    : sample < 0.68
                                      ? "h-4 opacity-95"
                                      : sample < 0.8
                                        ? "h-5 opacity-95"
                                        : sample < 0.9
                                          ? "h-6 opacity-100"
                                          : "h-7 opacity-100";
                        return (
                          <span
                            key={idx}
                            className={`w-[2px] rounded-full shrink-0 transition-[height,opacity] duration-75 bg-current ${heightClass} ${
                              isDarkChat
                                ? isQuiet
                                  ? activeDarkTheme.surface.dimText
                                  : activeDarkTheme.buttonAccent.accentTextClass
                                : isQuiet
                                  ? "text-slate-400"
                                  : "text-[#004ac6]"
                            }`}
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <div dir="rtl" className="flex-1 min-w-0 flex items-center justify-center gap-2 px-2">
                      <span className={`text-xs font-medium truncate ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"}`}>
                        جارٍ تحويل الصوت إلى نص…
                      </span>
                    </div>
                  )}

                  {/* Right: Stop (■) + Theme Primary Send (↑) */}
                  {micState === "recording" ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => stopMicAndTranscribe(false)}
                        aria-label="إيقاف وتحويل إلى نص"
                        title="إيقاف وتحويل إلى نص"
                        className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors cursor-pointer active:scale-95 ${
                          isDarkChat
                            ? `${activeDarkTheme.surface.subtleBorder} bg-white/[0.03] ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.headingBold.h1Class}`
                            : "border-slate-200 bg-slate-100/80 hover:bg-slate-200 text-slate-800"
                        }`}
                      >
                        <Square className="w-3 h-3 fill-current" />
                      </button>

                      <button
                        type="button"
                        onClick={() => stopMicAndTranscribe(true)}
                        aria-label="تحويل وإرسال فوري"
                        title="تحويل وإرسال فوري"
                        className={`w-9 h-9 rounded-full flex items-center justify-center shadow-sm transition-all cursor-pointer active:scale-95 ${
                          isDarkChat
                            ? activeDarkTheme.buttonAccent.primaryBtnClass
                            : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                        }`}
                      >
                        <ArrowUp className="w-4 h-4 stroke-[2.25]" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center shrink-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center opacity-90 ${
                          isDarkChat
                            ? activeDarkTheme.buttonAccent.primaryBtnClass
                            : "bg-[#004ac6] text-white"
                        }`}
                      >
                        <Loader2 className="w-4 h-4 animate-spin" />
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Expanding Pill Form + 10 Zero-Reserved-Space Floating / Inline / Companion Listen Styles */
                (() => {
                  const hasListenTurn = latestSpeakTurn.length > 0;
                  const isDualTurn = latestSpeakTurn.length > 1;
                  const isHandoffReturning = isSpeakingLatestTurn && dualSpeechHandoff?.phase === "returning";
                  const isHandoffRestarting = isSpeakingLatestTurn && dualSpeechHandoff?.phase === "restarting";
                  const activeStepNumber = isSpeakingLatestTurn && isDualTurn ? (activeTurnIndex === 1 ? 2 : 1) : 0;

                  const handoffMotionAnimate = isHandoffReturning
                    ? { scale: 0.88, y: 1.5 }
                    : isHandoffRestarting
                      ? { scale: [0.88, 1.09, 1], y: [1.5, -2, 0] }
                      : { scale: 1, y: 0 };

                  const handoffMotionTransition = isHandoffReturning
                    ? { duration: 0.18, ease: "easeInOut" as const }
                    : isHandoffRestarting
                      ? { duration: 0.36, times: [0, 0.45, 1], ease: "easeOut" as const }
                      : { duration: 0.2, ease: "easeOut" as const };

                  const renderRestartPulse = (roundedClass = "rounded-full") =>
                    isHandoffRestarting ? (
                      <motion.span
                        key="restart-ring"
                        initial={{ scale: 0.9, opacity: 0.72 }}
                        animate={{ scale: 1.42, opacity: 0 }}
                        transition={{ duration: 0.38, ease: "easeOut" }}
                        className={`pointer-events-none absolute inset-0 ${roundedClass} border-2 border-current`}
                        aria-hidden="true"
                      />
                    ) : null;

                  const ariaLabel = isSpeakingLatestTurn
                    ? "إيقاف الاستماع لآخر رد"
                    : isDualTurn
                      ? "استماع لآخر ردين بالتتابع"
                      : "استماع لآخر رد";
                  const titleLabel = isSpeakingLatestTurn
                    ? "إيقاف الصوت"
                    : isDualTurn
                      ? "تشغيل آخر ردين بالتتابع"
                      : "استماع لآخر رد";

                  const isFloatingHiddenByBanner =
                    isComposerMenuOpen ||
                    isSuggestingReplies ||
                    Boolean(suggestReplyError) ||
                    replySuggestions.length > 0 ||
                    Boolean(editingMessageId) ||
                    Boolean(micError);

                  const floatOffsetClass = showSpecialChars ? "mb-11" : "mb-2";

                  const renderRightSideSatellite = () => {
                    if (!hasListenTurn) return null;

                    if (latestListenStyle === "right_satellite_circle") {
                      return (
                        <motion.button
                          type="button"
                          onClick={handleSpeakLatestTurn}
                          disabled={loading}
                          aria-label={ariaLabel}
                          title={titleLabel}
                          animate={handoffMotionAnimate}
                          transition={handoffMotionTransition}
                          whileTap={{ scale: 0.93 }}
                          className={`relative w-[46px] h-[46px] rounded-full border backdrop-blur-md flex items-center justify-center shrink-0 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                            isSpeakingLatestTurn
                              ? isDarkChat
                                ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent shadow-sm`
                                : "bg-[#004ac6] text-white border-[#004ac6] shadow-sm"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentTextClass} hover:bg-white/[0.1]`
                                : "bg-white/95 hover:bg-[#eef4ff] border-[#dbe7fb] text-[#004ac6] shadow-[0_2px_10px_rgba(0,74,198,0.05)]"
                          }`}
                        >
                          {renderRestartPulse("rounded-full")}
                          {isHandoffReturning ? (
                            <motion.span
                              initial={{ rotate: 0 }}
                              animate={{ rotate: -180 }}
                              transition={{ duration: 0.2, ease: "easeInOut" }}
                              className="flex items-center justify-center"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </motion.span>
                          ) : isSpeakingLatestTurn ? (
                            <Square className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Volume2 className="w-4.5 h-4.5" />
                          )}
                          {isDualTurn && (
                            <span
                              className={`absolute -top-0.5 -left-0.5 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center tabular-nums shadow-xs transition-all ${
                                isSpeakingLatestTurn
                                  ? isDarkChat
                                    ? "bg-slate-950/90 text-sky-300 ring-1 ring-sky-400/60"
                                    : "bg-white text-[#004ac6] ring-1 ring-[#004ac6]/35"
                                  : isDarkChat
                                    ? activeDarkTheme.buttonAccent.primaryBtnClass
                                    : "bg-[#004ac6] text-white"
                              }`}
                            >
                              {isSpeakingLatestTurn ? `${activeStepNumber}/2` : "2"}
                            </span>
                          )}
                        </motion.button>
                      );
                    }

                    if (latestListenStyle === "right_satellite_capsule") {
                      return (
                        <motion.button
                          type="button"
                          onClick={handleSpeakLatestTurn}
                          disabled={loading}
                          aria-label={ariaLabel}
                          title={titleLabel}
                          animate={handoffMotionAnimate}
                          transition={handoffMotionTransition}
                          whileTap={{ scale: 0.94 }}
                          className={`relative h-[46px] px-3 rounded-[23px] border backdrop-blur-md flex items-center gap-1.5 shrink-0 text-xs font-semibold transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                            isSpeakingLatestTurn
                              ? isDarkChat
                                ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent shadow-sm`
                                : "bg-[#004ac6] text-white border-[#004ac6] shadow-sm"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentTextClass} hover:bg-white/[0.1]`
                                : "bg-white/95 hover:bg-[#eef4ff] border-[#dbe7fb] text-[#004ac6] shadow-[0_2px_10px_rgba(0,74,198,0.05)]"
                          }`}
                        >
                          {renderRestartPulse("rounded-[23px]")}
                          {isHandoffReturning ? (
                            <motion.span
                              initial={{ rotate: 0 }}
                              animate={{ rotate: -180 }}
                              transition={{ duration: 0.2, ease: "easeInOut" }}
                              className="flex items-center justify-center shrink-0"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </motion.span>
                          ) : isSpeakingLatestTurn ? (
                            <Square className="w-3 h-3 fill-current shrink-0" />
                          ) : (
                            <Volume2 className="w-4 h-4 shrink-0" />
                          )}
                          <span className="whitespace-nowrap">
                            {isHandoffReturning
                              ? "التالي..."
                              : isSpeakingLatestTurn
                                ? isDualTurn
                                  ? `${activeStepNumber}/2`
                                  : "إيقاف"
                                : isDualTurn
                                  ? "ردان"
                                  : "استماع"}
                          </span>
                        </motion.button>
                      );
                    }

                    if (latestListenStyle === "right_satellite_squircle") {
                      return (
                        <motion.button
                          type="button"
                          onClick={handleSpeakLatestTurn}
                          disabled={loading}
                          aria-label={ariaLabel}
                          title={titleLabel}
                          animate={handoffMotionAnimate}
                          transition={handoffMotionTransition}
                          whileTap={{ scale: 0.93 }}
                          className={`relative w-[46px] h-[46px] rounded-[18px] border backdrop-blur-md flex items-center justify-center shrink-0 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                            isSpeakingLatestTurn
                              ? isDarkChat
                                ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent shadow-sm`
                                : "bg-[#004ac6] text-white border-[#004ac6] shadow-sm"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentTextClass} hover:bg-white/[0.1]`
                                : "bg-white/95 hover:bg-[#eef4ff] border-[#dbe7fb] text-[#004ac6] shadow-[0_2px_10px_rgba(0,74,198,0.05)]"
                          }`}
                        >
                          {renderRestartPulse("rounded-[18px]")}
                          {isHandoffReturning ? (
                            <motion.span
                              initial={{ rotate: 0 }}
                              animate={{ rotate: -180 }}
                              transition={{ duration: 0.2, ease: "easeInOut" }}
                              className="flex items-center justify-center"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </motion.span>
                          ) : (
                            <span className="flex items-center gap-[3px] h-4" aria-hidden="true">
                              <span className={`w-[2.5px] rounded-full bg-current transition-all duration-150 ${isSpeakingLatestTurn ? "h-4 animate-pulse" : "h-2"}`} />
                              <span className={`w-[2.5px] rounded-full bg-current transition-all duration-150 ${isSpeakingLatestTurn ? "h-2.5 animate-pulse" : "h-4"}`} />
                              <span className={`w-[2.5px] rounded-full bg-current transition-all duration-150 ${isSpeakingLatestTurn ? "h-3.5 animate-pulse" : "h-2.5"}`} />
                            </span>
                          )}
                          {isDualTurn && (
                            <span
                              className={`absolute -top-1 -left-1 min-w-[16px] h-[16px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center tabular-nums shadow-xs transition-all ${
                                isSpeakingLatestTurn
                                  ? isDarkChat
                                    ? "bg-slate-950/90 text-sky-300 ring-1 ring-sky-400/60"
                                    : "bg-white text-[#004ac6] ring-1 ring-[#004ac6]/35"
                                  : isDarkChat
                                    ? activeDarkTheme.buttonAccent.primaryBtnClass
                                    : "bg-[#004ac6] text-white"
                              }`}
                            >
                              {isSpeakingLatestTurn ? `${activeStepNumber}/2` : "2"}
                            </span>
                          )}
                        </motion.button>
                      );
                    }

                    return null;
                  };

                  const renderFloatingOverlay = () => {
                    if (!hasListenTurn || isFloatingHiddenByBanner) return null;

                    if (latestListenStyle === "right_rail_pill") {
                      return (
                        <div className={`pointer-events-none absolute bottom-full right-0 ${floatOffsetClass} z-20`}>
                          <motion.button
                            type="button"
                            onClick={handleSpeakLatestTurn}
                            disabled={loading}
                            aria-label={ariaLabel}
                            title={titleLabel}
                            animate={handoffMotionAnimate}
                            transition={handoffMotionTransition}
                            whileTap={{ scale: 0.94 }}
                            className={`pointer-events-auto relative h-7 px-2.5 rounded-full text-[11px] font-semibold border backdrop-blur-md flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                              isSpeakingLatestTurn
                                ? isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent shadow-sm`
                                  : "bg-[#004ac6] text-white border-[#004ac6] shadow-sm"
                                : isDarkChat
                                  ? "bg-[#11151d]/80 hover:bg-[#1a202c]/90 border-white/12 text-slate-200 shadow-sm"
                                  : "bg-white/88 hover:bg-white border-[#dbe7fb] text-[#004ac6] shadow-[0_4px_14px_rgba(0,74,198,0.08)]"
                            }`}
                          >
                            {renderRestartPulse("rounded-full")}
                            {isHandoffReturning ? (
                              <motion.span
                                initial={{ rotate: 0 }}
                                animate={{ rotate: -180 }}
                                transition={{ duration: 0.2, ease: "easeInOut" }}
                                className="flex items-center justify-center shrink-0"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </motion.span>
                            ) : isSpeakingLatestTurn ? (
                              <Square className="w-2.5 h-2.5 fill-current shrink-0" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {isHandoffReturning
                                ? "الرد التالي..."
                                : isSpeakingLatestTurn
                                  ? isDualTurn
                                    ? `إيقاف · ${activeStepNumber}/2`
                                    : "إيقاف"
                                  : isDualTurn
                                    ? "آخر ردين"
                                    : "استماع"}
                            </span>
                          </motion.button>
                        </div>
                      );
                    }

                    if (latestListenStyle === "right_edge_dock_tab") {
                      if (showSpecialChars) return null;
                      return (
                        <div className="pointer-events-none absolute bottom-full right-4 -mb-px z-10">
                          <motion.button
                            type="button"
                            onClick={handleSpeakLatestTurn}
                            disabled={loading}
                            aria-label={ariaLabel}
                            title={titleLabel}
                            animate={handoffMotionAnimate}
                            transition={handoffMotionTransition}
                            className={`pointer-events-auto relative h-6 px-2.5 rounded-t-xl rounded-b-none border border-b-0 backdrop-blur-md text-[10.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 ${
                              isSpeakingLatestTurn
                                ? isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent`
                                  : "bg-[#004ac6] text-white border-[#004ac6]"
                                : isDarkChat
                                  ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentTextClass} hover:bg-white/[0.1]`
                                  : "bg-white/95 border-[#dbe7fb] text-[#004ac6] hover:bg-[#f5f8ff]"
                            }`}
                          >
                            {renderRestartPulse("rounded-t-xl")}
                            {isHandoffReturning ? (
                              <motion.span
                                initial={{ rotate: 0 }}
                                animate={{ rotate: -180 }}
                                transition={{ duration: 0.2, ease: "easeInOut" }}
                                className="flex items-center justify-center shrink-0"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                              </motion.span>
                            ) : isSpeakingLatestTurn ? (
                              <Square className="w-2.5 h-2.5 fill-current shrink-0" />
                            ) : (
                              <Volume2 className="w-3 h-3 shrink-0" />
                            )}
                            <span>
                              {isHandoffReturning
                                ? "رجوع..."
                                : isSpeakingLatestTurn
                                  ? isDualTurn
                                    ? `إيقاف ${activeStepNumber}/2`
                                    : "إيقاف"
                                  : isDualTurn
                                    ? "ردان"
                                    : "استماع"}
                            </span>
                          </motion.button>
                        </div>
                      );
                    }

                    if (latestListenStyle === "right_corner_badge_orb") {
                      return (
                        <div className={`pointer-events-none absolute bottom-full right-2 ${showSpecialChars ? "mb-11" : "-mb-3.5"} z-20`}>
                          <motion.button
                            type="button"
                            onClick={handleSpeakLatestTurn}
                            disabled={loading}
                            aria-label={ariaLabel}
                            title={titleLabel}
                            animate={handoffMotionAnimate}
                            transition={handoffMotionTransition}
                            whileTap={{ scale: 0.92 }}
                            className={`pointer-events-auto relative w-8 h-8 rounded-full border-2 flex items-center justify-center transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                              isSpeakingLatestTurn
                                ? isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-[#0b0f17] shadow-md`
                                  : "bg-[#004ac6] text-white border-white shadow-md"
                                : isDarkChat
                                  ? "bg-[#171d29] hover:bg-[#1f2737] border-[#0b0f17] text-sky-300 ring-1 ring-white/15 shadow-sm"
                                  : "bg-white hover:bg-[#eef4ff] border-white text-[#004ac6] ring-1 ring-[#dbe7fb] shadow-sm"
                            }`}
                          >
                            {renderRestartPulse("rounded-full")}
                            {isHandoffReturning ? (
                              <motion.span
                                initial={{ rotate: 0 }}
                                animate={{ rotate: -180 }}
                                transition={{ duration: 0.2, ease: "easeInOut" }}
                                className="flex items-center justify-center"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </motion.span>
                            ) : isSpeakingLatestTurn ? (
                              <Square className="w-2.5 h-2.5 fill-current" />
                            ) : (
                              <Volume2 className="w-3.5 h-3.5" />
                            )}
                            {isDualTurn && (
                              <span
                                className={`absolute -top-1 -left-1 min-w-[14px] h-[14px] px-0.5 rounded-full text-[8.5px] font-bold flex items-center justify-center tabular-nums shadow-xs ${
                                  isSpeakingLatestTurn
                                    ? isDarkChat
                                      ? "bg-slate-950/90 text-sky-300 ring-1 ring-sky-400/60"
                                      : "bg-white text-[#004ac6] ring-1 ring-[#004ac6]/35"
                                    : isDarkChat
                                      ? activeDarkTheme.buttonAccent.primaryBtnClass
                                      : "bg-[#004ac6] text-white"
                                }`}
                              >
                                {isSpeakingLatestTurn ? `${activeStepNumber}/2` : "2"}
                              </span>
                            )}
                          </motion.button>
                        </div>
                      );
                    }

                    if (latestListenStyle === "right_avatar_chip") {
                      const firstItem = latestSpeakTurn[0];
                      const secondItem = latestSpeakTurn[1];
                      const isFirstActive = isSpeakingLatestTurn && activeTurnIndex === 0 && !isHandoffReturning;
                      const isSecondActive = isSpeakingLatestTurn && activeTurnIndex === 1 && !isHandoffReturning;
                      return (
                        <div className={`pointer-events-none absolute bottom-full right-0 ${floatOffsetClass} z-20`}>
                          <motion.button
                            type="button"
                            onClick={handleSpeakLatestTurn}
                            disabled={loading}
                            aria-label={ariaLabel}
                            title={titleLabel}
                            animate={handoffMotionAnimate}
                            transition={handoffMotionTransition}
                            whileTap={{ scale: 0.94 }}
                            className={`pointer-events-auto relative p-1 rounded-full border backdrop-blur-md flex items-center transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                              isSpeakingLatestTurn
                                ? isDarkChat
                                  ? "bg-sky-500/20 border-sky-400/60 ring-2 ring-sky-400/40 shadow-md"
                                  : "bg-[#eef4ff] border-[#004ac6] ring-2 ring-[#004ac6]/25 shadow-md"
                                : isDarkChat
                                  ? "bg-[#11151d]/80 hover:bg-[#1a202c]/95 border-white/15 shadow-sm"
                                  : "bg-white/90 hover:bg-white border-[#dbe7fb] shadow-[0_4px_14px_rgba(0,74,198,0.1)]"
                            }`}
                          >
                            {renderRestartPulse("rounded-full")}
                            <div className="flex items-center">
                              {firstItem?.personaAvatar ? (
                                <div className={`transition-all duration-200 ${isSecondActive || isHandoffReturning ? "opacity-45 scale-90" : isFirstActive ? "scale-105 ring-2 ring-sky-400 rounded-full" : ""}`}>
                                  <PersonaAvatarDisplay
                                    avatar={firstItem.personaAvatar}
                                    name={firstItem.meta.personaName || "شخصية"}
                                    sizeClass={secondItem ? "w-6 h-6 text-[11px] ring-1 ring-white/40" : "w-7 h-7 text-xs"}
                                  />
                                </div>
                              ) : (
                                <span className={`w-7 h-7 rounded-full flex items-center justify-center ${
                                  isDarkChat ? "bg-white/10 text-slate-200" : "bg-[#eef4ff] text-[#004ac6]"
                                }`}>
                                  <Volume2 className="w-3.5 h-3.5" />
                                </span>
                              )}
                              {secondItem?.personaAvatar && (
                                <div className={`-ms-2 transition-all duration-200 ${isFirstActive || isHandoffReturning ? "opacity-45 scale-90" : isSecondActive ? "scale-110 ring-2 ring-sky-400 rounded-full z-10" : ""}`}>
                                  <PersonaAvatarDisplay
                                    avatar={secondItem.personaAvatar}
                                    name={secondItem.meta.personaName || "شخصية"}
                                    sizeClass="w-6 h-6 text-[11px] ring-2 ring-black/40"
                                  />
                                </div>
                              )}
                            </div>
                            <span
                              className={`ms-1 me-1 w-5 h-5 rounded-full flex items-center justify-center ${
                                isSpeakingLatestTurn
                                  ? isDarkChat
                                    ? activeDarkTheme.buttonAccent.primaryBtnClass
                                    : "bg-[#004ac6] text-white"
                                  : isDarkChat
                                    ? "bg-white/10 text-slate-200"
                                    : "bg-[#eef4ff] text-[#004ac6]"
                              }`}
                            >
                              {isHandoffReturning ? (
                                <motion.span
                                  initial={{ rotate: 0 }}
                                  animate={{ rotate: -180 }}
                                  transition={{ duration: 0.2, ease: "easeInOut" }}
                                  className="flex items-center justify-center"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                </motion.span>
                              ) : isSpeakingLatestTurn ? (
                                <Square className="w-2.5 h-2.5 fill-current" />
                              ) : (
                                <Volume2 className="w-3 h-3" />
                              )}
                            </span>
                          </motion.button>
                        </div>
                      );
                    }

                    if (latestListenStyle === "right_wave_orb") {
                      return (
                        <div className={`pointer-events-none absolute bottom-full right-0.5 ${floatOffsetClass} z-20`}>
                          <motion.button
                            type="button"
                            onClick={handleSpeakLatestTurn}
                            disabled={loading}
                            aria-label={ariaLabel}
                            title={titleLabel}
                            animate={handoffMotionAnimate}
                            transition={handoffMotionTransition}
                            whileTap={{ scale: 0.93 }}
                            className={`pointer-events-auto relative w-9 h-9 rounded-full border backdrop-blur-md flex items-center justify-center transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                              isSpeakingLatestTurn
                                ? isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent shadow-[0_0_16px_rgba(56,189,248,0.45)]`
                                  : "bg-[#004ac6] text-white border-[#004ac6] shadow-[0_4px_14px_rgba(0,74,198,0.3)]"
                                : isDarkChat
                                  ? "bg-[#11151d]/80 hover:bg-[#1a202c]/95 border-white/15 text-sky-300 shadow-sm"
                                  : "bg-white/90 hover:bg-white border-[#dbe7fb] text-[#004ac6] shadow-[0_4px_14px_rgba(0,74,198,0.1)]"
                            }`}
                          >
                            {renderRestartPulse("rounded-full")}
                            <span className="flex items-center gap-[2.5px] h-3.5" aria-hidden="true">
                              <span
                                className={`w-[2.5px] rounded-full bg-current transition-all duration-150 ${
                                  isHandoffReturning
                                    ? "h-1 opacity-60"
                                    : isSpeakingLatestTurn
                                      ? "h-3.5 animate-pulse"
                                      : "h-2"
                                }`}
                              />
                              <span
                                className={`w-[2.5px] rounded-full bg-current transition-all duration-150 ${
                                  isHandoffReturning
                                    ? "h-1 opacity-60"
                                    : isSpeakingLatestTurn
                                      ? "h-2 animate-pulse"
                                      : "h-3.5"
                                }`}
                              />
                              <span
                                className={`w-[2.5px] rounded-full bg-current transition-all duration-150 ${
                                  isHandoffReturning
                                    ? "h-1 opacity-60"
                                    : isSpeakingLatestTurn
                                      ? "h-3 animate-pulse"
                                      : "h-2.5"
                                }`}
                              />
                            </span>
                            {isDualTurn && (
                              <span
                                className={`absolute -top-1 -left-1 min-w-[15px] h-[15px] px-0.5 rounded-full text-[9px] font-bold flex items-center justify-center tabular-nums shadow-xs transition-all ${
                                  isSpeakingLatestTurn
                                    ? isDarkChat
                                      ? "bg-slate-950/90 text-sky-300 ring-1 ring-sky-400/60"
                                      : "bg-white text-[#004ac6] ring-1 ring-[#004ac6]/35"
                                    : isDarkChat
                                      ? activeDarkTheme.buttonAccent.primaryBtnClass
                                      : "bg-[#004ac6] text-white"
                                }`}
                              >
                                {isSpeakingLatestTurn ? `${activeStepNumber}/2` : "2"}
                              </span>
                            )}
                          </motion.button>
                        </div>
                      );
                    }

                    if (latestListenStyle === "right_dual_split_pill") {
                      const speakerNames = latestSpeakTurn
                        .map((t) => (t.meta.personaName || "").split(" (")[0].trim())
                        .filter(Boolean);
                      const activeSpeakerName =
                        activeTurnIndex >= 0
                          ? (latestSpeakTurn[activeTurnIndex]?.meta.personaName || "").split(" (")[0].trim()
                          : "";
                      const labelText = isHandoffReturning
                        ? "الرد التالي..."
                        : isSpeakingLatestTurn
                          ? isDualTurn
                            ? `${activeSpeakerName || "إيقاف"} · ${activeStepNumber}/2`
                            : activeSpeakerName || "إيقاف"
                          : speakerNames.length > 1
                            ? `${speakerNames[0]} · ${speakerNames[1]}`
                            : speakerNames[0] || "استماع";

                      return (
                        <div className={`pointer-events-none absolute bottom-full right-0 ${floatOffsetClass} z-20 max-w-[185px]`}>
                          <motion.button
                            type="button"
                            onClick={handleSpeakLatestTurn}
                            disabled={loading}
                            aria-label={ariaLabel}
                            title={titleLabel}
                            animate={handoffMotionAnimate}
                            transition={handoffMotionTransition}
                            whileTap={{ scale: 0.94 }}
                            className={`pointer-events-auto relative h-7 ps-1 pe-2.5 rounded-full text-[11px] font-medium border backdrop-blur-md flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer max-w-full ${
                              isSpeakingLatestTurn
                                ? isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent shadow-sm`
                                  : "bg-[#004ac6] text-white border-[#004ac6] shadow-sm"
                                : isDarkChat
                                  ? "bg-[#11151d]/80 hover:bg-[#1a202c]/95 border-white/12 text-slate-200 shadow-sm"
                                  : "bg-white/90 hover:bg-white border-[#dbe7fb] text-slate-700 shadow-[0_4px_14px_rgba(0,74,198,0.08)]"
                            }`}
                          >
                            {renderRestartPulse("rounded-full")}
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                                isSpeakingLatestTurn
                                  ? isDarkChat
                                    ? "bg-black/25 text-white"
                                    : "bg-white/20 text-white"
                                  : isDarkChat
                                    ? "bg-white/10 text-sky-300"
                                    : "bg-[#eef4ff] text-[#004ac6]"
                              }`}
                            >
                              {isHandoffReturning ? (
                                <motion.span
                                  initial={{ rotate: 0 }}
                                  animate={{ rotate: -180 }}
                                  transition={{ duration: 0.2, ease: "easeInOut" }}
                                  className="flex items-center justify-center"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                </motion.span>
                              ) : isSpeakingLatestTurn ? (
                                <Square className="w-2.5 h-2.5 fill-current" />
                              ) : (
                                <Volume2 className="w-3 h-3" />
                              )}
                            </span>
                            <span className="truncate">{labelText}</span>
                          </motion.button>
                        </div>
                      );
                    }

                    if (latestListenStyle === "right_floating_mini_player") {
                      const activeItem =
                        activeTurnIndex >= 0
                          ? latestSpeakTurn[activeTurnIndex]
                          : latestSpeakTurn[0];
                      return (
                        <div className={`pointer-events-none absolute bottom-full right-0 ${floatOffsetClass} z-20`}>
                          <motion.button
                            type="button"
                            onClick={handleSpeakLatestTurn}
                            disabled={loading}
                            aria-label={ariaLabel}
                            title={titleLabel}
                            animate={handoffMotionAnimate}
                            transition={handoffMotionTransition}
                            whileTap={{ scale: 0.94 }}
                            className={`pointer-events-auto relative overflow-hidden h-8 px-2 rounded-2xl border backdrop-blur-md flex items-center gap-2 transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                              isSpeakingLatestTurn
                                ? isDarkChat
                                  ? "bg-[#131d2e]/95 border-sky-400/50 text-sky-100 shadow-md"
                                  : "bg-[#eef4ff]/95 border-[#004ac6]/50 text-[#004ac6] shadow-md"
                                : isDarkChat
                                  ? "bg-[#11151d]/82 hover:bg-[#1a202c]/95 border-white/12 text-slate-200 shadow-sm"
                                  : "bg-white/90 hover:bg-white border-[#dbe7fb] text-slate-800 shadow-[0_4px_14px_rgba(0,74,198,0.08)]"
                            }`}
                          >
                            {renderRestartPulse("rounded-2xl")}
                            {activeItem?.personaAvatar ? (
                              <PersonaAvatarDisplay
                                avatar={activeItem.personaAvatar}
                                name={activeItem.meta.personaName || "شخصية"}
                                sizeClass="w-5 h-5 text-[10px]"
                              />
                            ) : (
                              <span className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                                isDarkChat ? "bg-white/10 text-sky-300" : "bg-[#eef4ff] text-[#004ac6]"
                              }`}>
                                <Volume2 className="w-3 h-3" />
                              </span>
                            )}
                            <span className="flex items-center gap-[2px] h-3 shrink-0" aria-hidden="true">
                              <span className={`w-[2px] rounded-full bg-current transition-all duration-150 ${isHandoffReturning ? "h-0.5 opacity-50" : isSpeakingLatestTurn ? "h-3 animate-pulse" : "h-1.5 opacity-60"}`} />
                              <span className={`w-[2px] rounded-full bg-current transition-all duration-150 ${isHandoffReturning ? "h-0.5 opacity-50" : isSpeakingLatestTurn ? "h-1.5 animate-pulse" : "h-2.5 opacity-80"}`} />
                              <span className={`w-[2px] rounded-full bg-current transition-all duration-150 ${isHandoffReturning ? "h-0.5 opacity-50" : isSpeakingLatestTurn ? "h-2.5 animate-pulse" : "h-2 opacity-70"}`} />
                            </span>
                            <span className="text-[11px] font-semibold whitespace-nowrap">
                              {isHandoffReturning
                                ? "رجوع..."
                                : isSpeakingLatestTurn
                                  ? isDualTurn
                                    ? `إيقاف ${activeStepNumber}/2`
                                    : "إيقاف"
                                  : isDualTurn
                                    ? "ردان"
                                    : "استماع"}
                            </span>
                            {isSpeakingLatestTurn && (
                              <motion.span
                                key={`mini-bar-${activeStepNumber}-${isHandoffReturning ? "ret" : "play"}`}
                                initial={{ scaleX: isHandoffReturning ? 1 : 0 }}
                                animate={{ scaleX: isHandoffReturning ? 0 : 1 }}
                                transition={{ duration: isHandoffReturning ? 0.18 : 0.45, ease: "easeOut" }}
                                className={`pointer-events-none origin-right absolute bottom-0 inset-x-0 h-[2px] ${
                                  isDarkChat ? "bg-sky-400" : "bg-[#004ac6]"
                                }`}
                                aria-hidden="true"
                              />
                            )}
                          </motion.button>
                        </div>
                      );
                    }

                    return null;
                  };

                  return (
                    <div className="relative flex items-end gap-2">
                      {renderFloatingOverlay()}

                      {renderRightSideSatellite()}

                      <div className="relative flex-1 min-w-0">
                        <AnimatePresence>
                          {isComposerMenuOpen && (
                            <motion.div
                              initial={{ opacity: 0, y: 6, scale: 0.96 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: 6, scale: 0.96 }}
                              transition={{ duration: 0.12 }}
                              onClick={(e) => e.stopPropagation()}
                              className={`absolute bottom-full left-0 mb-2 w-60 rounded-2xl border p-1.5 z-40 space-y-0.5 ${
                                isDarkChat
                                  ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.bodyText.bodyClass} shadow-[0_14px_34px_rgba(0,0,0,0.48)]`
                                  : "bg-[#f8fbff]/98 backdrop-blur-md border-[#dbe7fb] text-slate-800 shadow-[0_10px_28px_rgba(0,74,198,0.12)]"
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setComposerMode("persona");
                                  setIsComposerMenuOpen(false);
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors border border-transparent ${
                                  composerMode === "persona"
                                    ? isDarkChat
                                      ? activeDarkTheme.buttonAccent.pillActiveClass
                                      : "bg-[#eef4ff] text-[#004ac6] border-[#c7dbfe]"
                                    : isDarkChat
                                      ? `${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass}`
                                      : "hover:bg-white text-slate-700"
                                }`}
                              >
                                <span className="flex items-center gap-2.5 min-w-0">
                                  <UserCheck className={`w-3.5 h-3.5 shrink-0 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                                  <span className="truncate">
                                    {activeSession?.chatType === "exercise" ? "متابعة التمرين" : `محادثة مع ${activePersona.name.split(" (")[0]}`}
                                  </span>
                                </span>
                                {composerMode === "persona" && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setComposerMode("correct");
                                  setIsComposerMenuOpen(false);
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors border border-transparent ${
                                  composerMode === "correct"
                                    ? isDarkChat
                                      ? activeDarkTheme.buttonAccent.pillActiveClass
                                      : "bg-[#eef4ff] text-[#004ac6] border-[#c7dbfe]"
                                    : isDarkChat
                                      ? `${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass}`
                                      : "hover:bg-white text-slate-700"
                                }`}
                              >
                                <span className="flex items-center gap-2.5">
                                  <CheckCheck className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                                  <span>فحص وتصحيح النص</span>
                                </span>
                                {composerMode === "correct" && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setComposerMode("chat");
                                  setIsComposerMenuOpen(false);
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors border border-transparent ${
                                  composerMode === "chat"
                                    ? isDarkChat
                                      ? activeDarkTheme.buttonAccent.pillActiveClass
                                      : "bg-[#eef4ff] text-[#004ac6] border-[#c7dbfe]"
                                    : isDarkChat
                                      ? `${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass}`
                                      : "hover:bg-white text-slate-700"
                                }`}
                              >
                                <span className="flex items-center gap-2.5">
                                  <MessageSquare className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                                  <span>طرح سؤال لغوي</span>
                                </span>
                                {composerMode === "chat" && <Check className="w-3.5 h-3.5 shrink-0" />}
                              </button>

                              <div className={`my-1 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-[#dbe7fb]/80"}`} />

                              <button
                                type="button"
                                onClick={() => {
                                  setIsComposerMenuOpen(false);
                                  handleFetchReplySuggestions();
                                }}
                                className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                  isDarkChat
                                    ? `${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass}`
                                    : "hover:bg-white text-slate-700"
                                }`}
                              >
                                <span className="flex items-center gap-2.5">
                                  <Lightbulb className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                                  <span>اقتراح رد</span>
                                </span>
                              </button>

                              {isGroupSession && (
                                <button
                                  type="button"
                                  disabled={loading}
                                  onClick={() => {
                                    setIsComposerMenuOpen(false);
                                    handleTriggerInterPersonaDialogue();
                                  }}
                                  className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                                    isDarkChat
                                      ? `${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass}`
                                      : "hover:bg-white text-slate-700"
                                  }`}
                                >
                                  <span className="flex items-center gap-2.5">
                                    <Users className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                                    <span>أكمل الحوار بينهما</span>
                                  </span>
                                </button>
                              )}
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (inputText.trim() && !loading) {
                              handleSendMessage(composerMode);
                            }
                          }}
                          className={`relative z-10 rounded-[26px] border backdrop-blur-md transition-colors px-2 py-1.5 flex items-end gap-1.5 ${
                            isDarkChat
                              ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass}`
                              : "bg-white/95 border-[#dbe7fb] focus-within:border-[#004ac6] shadow-[0_2px_10px_rgba(0,74,198,0.05)]"
                          }`}
                        >
                          {/* Primary Send Button */}
                          <button
                            type="submit"
                            disabled={!inputText.trim() || loading}
                            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all ${
                              inputText.trim() && !loading
                                ? isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.primaryBtnClass} active:scale-95 cursor-pointer`
                                  : "bg-[#004ac6] hover:bg-[#003da6] text-white active:scale-95 cursor-pointer"
                                : isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.disabledBtnClass} cursor-not-allowed`
                                  : "bg-slate-100 text-slate-400 cursor-not-allowed"
                            }`}
                            title={
                              composerMode === "correct"
                                ? "فحص وتصحيح"
                                : composerMode === "chat"
                                ? "إرسال السؤال"
                                : `إرسال إلى ${activePersona.name}`
                            }
                          >
                            {loading ? (
                              <RefreshCw className="w-4 h-4 animate-spin" />
                            ) : (
                              <Send className="w-4 h-4 rtl:-scale-x-100" />
                            )}
                          </button>

                          {/* Small Mic Button Next to Send */}
                          <button
                            type="button"
                            onClick={handleToggleMicRecording}
                            disabled={loading}
                            aria-label="تسجيل صوتي"
                            className={`w-8 h-8 mb-0.5 rounded-full flex items-center justify-center shrink-0 transition-all ${
                              loading
                                ? isDarkChat
                                  ? "bg-white/[0.06] text-slate-500 cursor-not-allowed"
                                  : "bg-slate-100 text-slate-400 cursor-not-allowed"
                                : isDarkChat
                                  ? `bg-white/[0.07] hover:bg-white/[0.14] ${activeDarkTheme.buttonAccent.accentTextClass} cursor-pointer active:scale-95`
                                  : "bg-[#eef4ff] hover:bg-[#dbe7fb] text-[#004ac6] cursor-pointer active:scale-95"
                            }`}
                            title="تحدث بالألمانية (يُرسل الصوت لخادم الموقع للتحويل فقط ولا يُحفظ)"
                          >
                            <Mic className="w-4 h-4" />
                          </button>

                          <textarea
                            ref={textareaRef}
                            value={inputText}
                            onChange={(e) => setInputText(e.target.value)}
                            spellCheck={false}
                            autoCorrect="off"
                            autoCapitalize="off"
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                if (inputText.trim() && !loading) {
                                  handleSendMessage(composerMode);
                                }
                              }
                            }}
                            placeholder={
                              composerMode === "correct"
                                ? `اكتب نصاً بـ${currentLangObj.label} لتصحيحه...`
                                : composerMode === "chat"
                                ? "اكتب سؤالك اللغوي..."
                                : `اكتب بـ${currentLangObj.label}...`
                            }
                            rows={1}
                            disabled={loading}
                            dir={shouldDisplayGermanLtr(inputText, currentLangObj.code, composerMode) ? "ltr" : "rtl"}
                            className={`flex-1 min-h-[36px] max-h-36 overflow-y-auto bg-transparent border-0 outline-none resize-none text-[14px] font-normal px-2 py-1.5 leading-relaxed ${
                              shouldDisplayGermanLtr(inputText, currentLangObj.code, composerMode) ? "text-left" : "text-right"
                            } ${
                              isDarkChat
                                ? "text-[#F3F4F6] placeholder:text-[#7D8590]"
                                : "text-slate-900 placeholder:text-slate-400"
                            }`}
                          />

                          {/* "+" Tools Menu Button inside Pill */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsComposerMenuOpen((prev) => !prev);
                              if (isHeaderMenuOpen) setIsHeaderMenuOpen(false);
                            }}
                            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                              isComposerMenuOpen
                                ? isDarkChat
                                  ? activeDarkTheme.buttonAccent.pillActiveClass
                                  : "bg-[#eef4ff] text-[#004ac6]"
                                : isDarkChat
                                  ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                                  : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                            }`}
                            title="تغيير وضع المحادثة أو اقتراح رد"
                          >
                            <Plus className="w-4.5 h-4.5" />
                          </button>
                        </form>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          </div>

          {/* DEDICATED LEFT SIDE PANEL ("صور الرد") ON DESKTOP — SEAMLESSLY BLENDED */}
          {isMediaPanelOpen && activeMediaMessage && (
            <aside className="hidden md:flex flex-col w-[300px] lg:w-[345px] shrink-0 overflow-hidden bg-transparent relative z-10">
              <ResponseMediaPanel
                msg={activeMediaMessage}
                onClose={() => setIsMediaPanelOpen(false)}
                onSpeak={handleSpeakText}
                onBrokenImage={handleBrokenMediaImage}
                onActiveImageChange={setActiveMediaImageUrl}
                isDark={isDarkChat}
                darkTheme={activeDarkTheme}
                autoSlideInterval={autoSlideInterval}
                participants={sessionParticipants}
                activeSpeakerId={
                  pinnedSpeakerId ||
                  activeMediaMessage?.personaReply?.personaId ||
                  activeTargetSpeaker?.id ||
                  null
                }
                liveSpeakingPersonaId={activeSpeakingInfo?.personaId || activeSpeakingInfo?.personaName || null}
                pinnedSpeakerId={pinnedSpeakerId}
                onSelectSpeaker={isGroupSession ? handleSetPinnedSpeaker : undefined}
              />
            </aside>
          )}
        </div>
      </div>

      {/* MOBILE BOTTOM SHEET FOR "صور الرد" */}
      <AnimatePresence>
        {isMobileMediaSheetOpen && activeMediaMessage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 md:hidden bg-black/70 backdrop-blur-xs flex items-end justify-center"
            onClick={() => setIsMobileMediaSheetOpen(false)}
          >
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md rounded-t-3xl border-t shadow-2xl overflow-hidden max-h-[85vh] flex flex-col relative ${
                isDarkChat
                  ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder}`
                  : "bg-white border-slate-200"
              }`}
            >
              {(() => {
                const urls = (activeMediaMessage.personaReply?.imageUrls || []).filter(
                  (u) => Boolean(u) && !isImageUrlBroken(u)
                );
                const ambientUrl =
                  activeMediaImageUrl && urls.includes(activeMediaImageUrl)
                    ? activeMediaImageUrl
                    : urls[0] || "";
                if (!ambientUrl) return null;
                return (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-0">
                    <img
                      src={ambientUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className={`w-full h-full object-cover scale-150 blur-[80px] saturate-125 [mask-image:radial-gradient(ellipse_85%_80%_at_50%_35%,rgba(0,0,0,0.85)_0%,transparent_85%)] ${
                        isDarkChat ? "opacity-[0.14]" : "opacity-[0.08]"
                      }`}
                    />
                  </div>
                );
              })()}
              <ResponseMediaPanel
                msg={activeMediaMessage}
                onClose={() => setIsMobileMediaSheetOpen(false)}
                onSpeak={handleSpeakText}
                onBrokenImage={handleBrokenMediaImage}
                onActiveImageChange={setActiveMediaImageUrl}
                isDark={isDarkChat}
                darkTheme={activeDarkTheme}
                autoSlideInterval={autoSlideInterval}
                participants={sessionParticipants}
                activeSpeakerId={
                  pinnedSpeakerId ||
                  activeMediaMessage?.personaReply?.personaId ||
                  activeTargetSpeaker?.id ||
                  null
                }
                liveSpeakingPersonaId={activeSpeakingInfo?.personaId || activeSpeakingInfo?.personaName || null}
                pinnedSpeakerId={pinnedSpeakerId}
                onSelectSpeaker={isGroupSession ? handleSetPinnedSpeaker : undefined}
              />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4.5. GENERAL SETTINGS & APP/PERSONA SETTINGS MENU MODAL */}
      {showMobileSettingsMenu && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDarkChat ? "bg-black/65" : "bg-slate-900/60"
          }`}
          onClick={() => setShowMobileSettingsMenu(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] flex flex-col ${
              isDarkChat
                ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} ${activeDarkTheme.bodyText.bodyClass}`
                : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Menu Header */}
            <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Settings className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>إعدادات المحادثة</h3>
                  <p className={`text-xs font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>النماذج، اللغة، الصوت، والشخصيات</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileSettingsMenu(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Menu Options List (Unified Clean Grouped Surface) */}
            <div className="space-y-4 pt-1 flex-1 overflow-y-auto custom-scrollbar pr-0.5">
              {/* SECTION 1 */}
              <div className="space-y-2">
                <div className={`text-xs font-semibold px-1 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                  الإعدادات العامة
                </div>

                <div className={`border rounded-2xl divide-y overflow-hidden ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} divide-white/[0.08]`
                    : "bg-slate-50 border-slate-200 divide-slate-200/80"
                }`}>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setShowQuickAccessModal(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDarkChat ? activeDarkTheme.surface.cardHoverBg : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        isDarkChat ? "bg-amber-500/15 border-amber-400/30 text-amber-300" : "bg-white border-slate-200 text-amber-600"
                      }`}>
                        <Zap className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                          <span>الوصول السريع للنماذج</span>
                          <span className={`text-xs font-semibold border px-2 py-0.5 rounded-full tabular-nums ${
                            isDarkChat ? "bg-white/[0.06] border-white/15 text-slate-200" : "bg-white border-slate-200 text-slate-700"
                          }`}>
                            {quickAccessModels.length} / 5
                          </span>
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          النماذج التي تظهر عند الضغط المطول على أزرار الإرسال
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDarkChat ? "text-slate-500" : "text-slate-400"}`} />
                  </button>

                  {/* Quick Switch AI Model */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setQuickMenuAction(composerMode);
                      setShowQuickModelMenu(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDarkChat ? activeDarkTheme.surface.cardHoverBg : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                          : "bg-white border-slate-200 text-[#004ac6]"
                      }`}>
                        <Bot className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`font-bold text-sm ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                          تغيير نموذج الذكاء
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          التبديل السريع للنموذج المستخدم في الإرسال الحالي
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDarkChat ? "text-slate-500" : "text-slate-400"}`} />
                  </button>

                  {/* Special Characters Bar Toggle */}
                  <div className={`w-full p-3.5 flex items-center justify-between gap-3 text-right ${
                    isDarkChat ? "" : ""
                  }`}>
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 font-mono text-xs font-bold ${
                        isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                          : "bg-white border-slate-200 text-[#004ac6]"
                      }`}>
                        {(SPECIAL_CHARS[currentLangObj.code] || SPECIAL_CHARS["German"]).slice(0, 2).join("")}
                      </div>
                      <div>
                        <div className={`font-bold text-sm ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                          الأحرف الخاصة ({(SPECIAL_CHARS[currentLangObj.code] || SPECIAL_CHARS["German"]).slice(0, 3).join("")})
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          إظهار شريط الأحرف الإضافية فوق مربع الكتابة
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowSpecialChars((p) => !p)}
                      className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                        showSpecialChars
                          ? isDarkChat
                            ? activeDarkTheme.buttonAccent.toggleActiveClass
                            : "bg-[#004ac6]"
                          : isDarkChat
                            ? "bg-slate-700"
                            : "bg-slate-300"
                      }`}
                    >
                      <span className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-sm ${
                        showSpecialChars ? "right-6" : "right-0.5"
                      }`} />
                    </button>
                  </div>
                </div>
              </div>

              {/* SECTION 2 */}
              <div className="space-y-2">
                <div className={`text-xs font-semibold px-1 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                  إعدادات المحادثة والشخصيات
                </div>

                <div className={`border rounded-2xl divide-y overflow-hidden ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} divide-white/[0.08]`
                    : "bg-slate-50 border-slate-200 divide-slate-200/80"
                }`}>
                  {/* Button Models */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setShowButtonModelsModal(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDarkChat ? activeDarkTheme.surface.cardHoverBg : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                          : "bg-white border-slate-200 text-[#004ac6]"
                      }`}>
                        <Sliders className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`font-bold text-sm ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                          نماذج الأزرار
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          تحديد نموذج لكل زر (تصحيح، سؤال، شخصية، تحليل)
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDarkChat ? "text-slate-500" : "text-slate-400"}`} />
                  </button>

                  {/* Language & Level */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setShowLangLevelModal(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDarkChat ? activeDarkTheme.surface.cardHoverBg : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                          : "bg-white border-slate-200 text-[#004ac6]"
                      }`}>
                        <Languages className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                          <span>لغة ومستوى المحادثة</span>
                          <span className={`text-xs font-semibold border px-2 py-0.5 rounded-full ${
                            isDarkChat ? "bg-white/[0.06] border-white/15 text-slate-200" : "bg-white border-slate-200 text-slate-700"
                          }`}>
                            {currentLangObj.label} ({targetLevel})
                          </span>
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          اختيار اللغة المستهدفة ومستوى الصعوبة
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDarkChat ? "text-slate-500" : "text-slate-400"}`} />
                  </button>

                  {/* Current Persona */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setShowSimplePersonaModal(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDarkChat ? activeDarkTheme.surface.cardHoverBg : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <PersonaAvatarDisplay avatar={activePersona.avatar} name={activePersona.name} sizeClass="w-10 h-10 text-xl" />
                      <div>
                        <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                          <span>شخصية المحادثة الحالية</span>
                          <span className={`text-xs font-semibold border px-2 py-0.5 rounded-full ${
                            isDarkChat ? "bg-white/[0.06] border-white/15 text-slate-200" : "bg-white border-slate-200 text-slate-700"
                          }`}>
                            {activePersona.name}
                          </span>
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          تبديل أو تخصيص أصوات الشخصيات ({activePersona.job || "شخصية تفاعلية"})
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDarkChat ? "text-slate-500" : "text-slate-400"}`} />
                  </button>

                  {/* Inter-Persona Dialogue Toggle */}
                  <div className="w-full p-3.5 flex items-center justify-between gap-3 text-right">
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                          : "bg-white border-slate-200 text-[#004ac6]"
                      }`}>
                        <Users className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`font-bold text-sm ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                          تفاعل الشخصيات مع بعضها
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          تسمح لشخصية ثانية بمداخلة قصيرة تلقائياً عندما يناسب السياق
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEnableInterPersonaDialogue((p) => !p)}
                      className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                        enableInterPersonaDialogue
                          ? isDarkChat
                            ? activeDarkTheme.buttonAccent.toggleActiveClass
                            : "bg-[#004ac6]"
                          : isDarkChat
                            ? "bg-slate-700"
                            : "bg-slate-300"
                      }`}
                    >
                      <span className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-sm ${
                        enableInterPersonaDialogue ? "right-6" : "right-0.5"
                      }`} />
                    </button>
                  </div>

                  {/* Voice & Default Model */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setShowSettingsModal(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDarkChat ? activeDarkTheme.surface.cardHoverBg : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                        isDarkChat ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-300" : "bg-white border-slate-200 text-emerald-600"
                      }`}>
                        <Volume2 className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`font-bold text-sm ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                          الصوت والنموذج الافتراضي
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          سرعة النطق، اختيار الصوت، والنموذج الافتراضي
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDarkChat ? "text-slate-500" : "text-slate-400"}`} />
                  </button>
                </div>
              </div>

              {/* TEMPORARY SECTION: Latest Listen Button Placement & Style Presets */}
              <div className="space-y-2">
                <div className={`text-xs font-semibold px-1 flex items-center justify-between ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                  <span>معاينة مؤقتة: مكان وشكل زر الاستماع السريع</span>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded border ${
                    isDarkChat ? "border-amber-500/30 text-amber-300 bg-amber-500/10" : "border-amber-300 text-amber-700 bg-amber-50"
                  }`}>
                    مؤقت
                  </span>
                </div>
                <div className={`border rounded-2xl p-2 space-y-1.5 ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                    : "bg-slate-50 border-slate-200"
                }`}>
                  {LATEST_LISTEN_STYLES.map((preset) => {
                    const isSelected = latestListenStyle === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setLatestListenStyle(preset.id)}
                        className={`w-full p-2.5 rounded-xl border text-right transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? isDarkChat
                              ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} border-sky-400/50`
                              : "bg-white border-[#004ac6] shadow-xs"
                            : isDarkChat
                              ? "border-transparent hover:bg-white/[0.04]"
                              : "border-transparent hover:bg-white/70"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className={`font-bold text-xs ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                            {preset.label}
                          </div>
                          <div className={`text-[11px] mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                            {preset.desc}
                          </div>
                        </div>
                        {isSelected && (
                          <CheckCircle2 className={`w-4 h-4 shrink-0 ${
                            isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"
                          }`} />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowMobileSettingsMenu(false)}
              className={`w-full py-2.5 font-bold text-xs rounded-xl transition-colors cursor-pointer shrink-0 ${
                isDarkChat ? activeDarkTheme.buttonAccent.toggleInactiveClass : "bg-slate-100 hover:bg-slate-200 text-slate-700"
              }`}
            >
              إغلاق
            </button>
          </div>
        </div>
      )}

      {/* 4.6. DEDICATED QUICK MODEL ACCESS SETTINGS MODAL */}
      {showQuickAccessModal && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDarkChat ? "bg-black/65" : "bg-slate-900/60"
          }`}
          onClick={() => setShowQuickAccessModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] flex flex-col ${
              isDarkChat
                ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} ${activeDarkTheme.bodyText.bodyClass}`
                : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>الوصول السريع للنماذج</h3>
                  <p className={`text-xs font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>اختر حتى 5 نماذج تظهر بضغطة مطولة أو زر الفأرة الأيمن</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickAccessModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Access Info */}
            <div className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs shrink-0 ${
              isDarkChat
                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                : "bg-slate-50 border-slate-200"
            }`}>
              <p className={`text-xs font-normal leading-relaxed ${isDarkChat ? activeDarkTheme.bodyText.secondaryClass : "text-slate-600"}`}>
                عند الضغط المطول (على الجوال) أو الزر الأيمن (على الحاسوب) على أي زر إرسال، تظهر هذه القائمة لاختيار النموذج لهذه المرة فقط.
              </p>
              <div className={`border font-bold px-3 py-1.5 rounded-xl shrink-0 text-center text-xs tabular-nums ${
                isDarkChat ? "bg-white/[0.06] border-white/15 text-white" : "bg-white border-slate-200 text-slate-900"
              }`}>
                {quickAccessModels.length} / 5
              </div>
            </div>

            {/* Models Selection List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
              {ALL_AVAILABLE_MODELS.map((m) => {
                const isSelected = quickAccessModels.includes(m.key);
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => {
                      if (isSelected) {
                        if (quickAccessModels.length <= 1) return;
                        setQuickAccessModels(quickAccessModels.filter((k) => k !== m.key));
                      } else {
                        if (quickAccessModels.length >= 5) return;
                        setQuickAccessModels([...quickAccessModels, m.key]);
                      }
                    }}
                    className={`w-full p-3.5 rounded-2xl border transition-all text-right flex items-center justify-between gap-3 cursor-pointer ${
                      isSelected
                        ? isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                          : "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                        : isDarkChat
                          ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder}`
                          : "bg-slate-50 hover:bg-slate-100 border-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? isDarkChat
                            ? activeDarkTheme.buttonAccent.primaryBtnClass
                            : "bg-[#004ac6] text-white"
                          : isDarkChat
                            ? "bg-white/[0.05] border border-white/15 text-slate-500"
                            : "bg-white border border-slate-300 text-slate-400"
                      }`}>
                        {isSelected ? <Check className="w-4 h-4 stroke-[2.5]" /> : null}
                      </div>
                      <div>
                        <div className={`font-bold text-xs flex items-center gap-2 ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                          <span>{m.name}</span>
                          <span className={`text-xs font-medium border px-2 py-0.5 rounded-md ${
                            isDarkChat ? "bg-white/[0.06] border-white/15 text-slate-300" : "bg-white border-slate-200 text-slate-600"
                          }`}>
                            {m.badge}
                          </span>
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          {m.desc}
                        </div>
                      </div>
                    </div>

                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-xl shrink-0 border ${
                      isSelected
                        ? isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                          : "bg-white text-[#004ac6] border-blue-200"
                        : isDarkChat
                          ? "text-slate-400 bg-white/[0.04] border-white/10"
                          : "text-slate-500 bg-white border-slate-200"
                    }`}>
                      {isSelected ? "مضاف" : "+ إضافة"}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Modal Footer */}
            <div className={`pt-2 border-t shrink-0 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <button
                type="button"
                onClick={() => setShowQuickAccessModal(false)}
                className={`w-full py-3 font-bold text-xs rounded-xl transition-all active:scale-98 cursor-pointer ${
                  isDarkChat ? activeDarkTheme.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                }`}
              >
                حفظ الاختيارات
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4.7. QUICK MODEL ACCESS EXECUTION POPUP */}
      {showQuickModelMenu && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDarkChat ? "bg-black/65" : "bg-slate-900/60"
          }`}
          onClick={() => setShowQuickModelMenu(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] overflow-y-auto ${
              isDarkChat
                ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} ${activeDarkTheme.bodyText.bodyClass}`
                : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Header */}
            <div className={`flex items-center justify-between pb-3 border-b ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                    {quickMenuAction === "correct"
                      ? "التنفيذ السريع: تصحيح"
                      : quickMenuAction === "chat"
                      ? "التنفيذ السريع: سؤال"
                      : `التنفيذ السريع: لـ ${activePersona.name}`}
                  </h3>
                  <p className={`text-xs font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>اختر النموذج للتنفيذ به لهذه المرة فقط</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickModelMenu(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Primary Default Model */}
            {(() => {
              const defaultModelKey = buttonModels[quickMenuAction] || selectedModel;
              const defaultModelObj = ALL_AVAILABLE_MODELS.find((m) => m.key === defaultModelKey);
              const defaultName = defaultModelObj ? defaultModelObj.name : getFriendlyModelName(defaultModelKey);

              return (
                <div className={`p-3.5 border rounded-2xl space-y-2 ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                    : "bg-blue-50/50 border-blue-200"
                }`}>
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-bold ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"}`}>
                      النموذج الافتراضي للزر:
                    </span>
                    <span className={`text-xs font-semibold border px-2 py-0.5 rounded-md ${
                      isDarkChat
                        ? `bg-white/[0.06] ${activeDarkTheme.buttonAccent.accentBorderClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                        : "bg-white border-blue-200 text-[#004ac6]"
                    }`}>
                      أساسي
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowQuickModelMenu(false);
                      handleSendMessage(quickMenuAction, undefined, defaultModelKey);
                    }}
                    className={`w-full p-3 border rounded-xl flex items-center justify-between gap-2 transition-all cursor-pointer active:scale-98 text-right ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder}`
                        : "bg-white hover:bg-blue-50 border-slate-200"
                    }`}
                  >
                    <div>
                      <div className={`font-bold text-xs ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                        {defaultName}
                      </div>
                      <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                        إرسال بالنموذج الافتراضي لهذا الزر
                      </div>
                    </div>
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-lg shrink-0 ${
                      isDarkChat ? activeDarkTheme.buttonAccent.primaryBtnClass : "text-white bg-[#004ac6]"
                    }`}>
                      إرسال
                    </span>
                  </button>
                </div>
              );
            })()}

            {/* Quick Access Models List */}
            <div className="space-y-2 pt-1">
              <label className={`text-xs font-bold block ${isDarkChat ? activeDarkTheme.bodyText.secondaryClass : "text-slate-700"}`}>
                النماذج السريعة المحددة:
              </label>

              {quickAccessModels.map((mKey) => {
                const modelObj = ALL_AVAILABLE_MODELS.find((m) => m.key === mKey);
                const mName = modelObj ? modelObj.name : getFriendlyModelName(mKey);
                const mDesc = modelObj ? modelObj.desc : "";

                return (
                  <button
                    key={mKey}
                    type="button"
                    onClick={() => {
                      setShowQuickModelMenu(false);
                      handleSendMessage(quickMenuAction, undefined, mKey);
                    }}
                    className={`w-full p-3 border rounded-2xl flex items-center justify-between gap-3 text-right transition-all cursor-pointer active:scale-98 group ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder}`
                        : "bg-slate-50 hover:bg-blue-50/60 border-slate-200 hover:border-blue-300"
                    }`}
                  >
                    <div>
                      <div className={`font-bold text-xs transition-colors ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900 group-hover:text-[#004ac6]"}`}>
                        {mName}
                      </div>
                      {mDesc && (
                        <div className={`text-xs font-normal mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          {mDesc}
                        </div>
                      )}
                    </div>

                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-xl border shrink-0 transition-all ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.cardBg} text-slate-200 ${activeDarkTheme.surface.cardBorder}`
                        : "bg-white group-hover:bg-[#004ac6] text-slate-700 group-hover:text-white border-slate-200 group-hover:border-[#004ac6]"
                    }`}>
                      إرسال
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowQuickModelMenu(false)}
              className={`w-full py-2.5 font-bold text-xs rounded-xl transition-colors cursor-pointer mt-2 ${
                isDarkChat ? activeDarkTheme.buttonAccent.toggleInactiveClass : "bg-slate-100 hover:bg-slate-200 text-slate-700"
              }`}
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* 4.8. SIMPLE PERSONA & MULTI-SPEAKER SELECTION MODAL */}
      {showSimplePersonaModal && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDarkChat ? "bg-black/65" : "bg-slate-900/60"
          }`}
          onClick={() => setShowSimplePersonaModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*88)] flex flex-col ${
              isDarkChat
                ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} ${activeDarkTheme.bodyText.bodyClass}`
                : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Header */}
            <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                    {activeSession?.chatType === "exercise"
                      ? "شخصيات التمرين وأصواتها"
                      : "الشخصيات والمشاركون في المحادثة"}
                  </h3>
                  <p className={`text-xs font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                    {activeSession?.chatType === "exercise"
                      ? "اختر التحدث التلقائي أو ثبّت شخصية، وخصص صوت كل شخصية"
                      : "اختر متحدثاً أو أضف أكثر من شخصية وخصص صوتاً لكل منها"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSimplePersonaModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Auto-Selection Bar when Multiple Speakers are Active */}
            {(activeSession?.chatType === "exercise" || isGroupSession) && (
              <div className={`p-3 rounded-2xl border flex items-center justify-between gap-3 shrink-0 ${
                isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}` : "bg-slate-50 border-slate-200"
              }`}>
                <div className="min-w-0">
                  <div className={`text-xs font-bold flex items-center gap-1.5 ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"}`}>
                    <Sparkles className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                    <span>تحديد المتحدث التالي</span>
                  </div>
                  <p className={`text-[11px] mt-0.5 truncate ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                    {!pinnedSpeakerId
                      ? "تلقائي: الذكاء يختار الشخصية الأنسب للسياق"
                      : `مثبت حالياً: ${activeTargetSpeaker?.name.split(" (")[0]}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSetPinnedSpeaker(null)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                    !pinnedSpeakerId
                      ? isDarkChat
                        ? activeDarkTheme.buttonAccent.primaryBtnClass
                        : "bg-[#004ac6] text-white shadow-xs"
                      : isDarkChat
                        ? `${activeDarkTheme.surface.cardBg} border ${activeDarkTheme.surface.cardBorder} text-slate-300 hover:text-white`
                        : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  تلقائي
                </button>
              </div>
            )}

            {/* Persona List with Speaker Selection + Group Participation + Voice Picker */}
            <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5 custom-scrollbar">
              {(activeSession?.chatType === "exercise" ? sessionParticipants : personas).map((p) => {
                const isExerciseMode = activeSession?.chatType === "exercise";
                const isParticipating = isExerciseMode
                  ? true
                  : sessionParticipants.some((sp) => sp.id === p.id);
                const isPinned = pinnedSpeakerId === p.id;
                const isSoloActive = !isGroupSession && !isExerciseMode && p.id === activePersonaId;
                const effectiveVoice = resolvePersonaVoice(p) || "";
                const sampleLang = activeSession?.targetLanguage || targetLanguage;
                const isPreviewingVoice =
                  activeSpeakingInfo?.personaId === p.id && !activeSpeakingInfo?.msgId;

                return (
                  <div
                    key={p.id}
                    className={`p-3 rounded-2xl border transition-all space-y-2.5 ${
                      isPinned || isSoloActive
                        ? isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                          : "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                        : isParticipating
                          ? isDarkChat
                            ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                            : "bg-slate-50 border-blue-200"
                          : isDarkChat
                            ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder}`
                            : "bg-slate-50/60 border-slate-200 hover:bg-slate-100/70"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (isExerciseMode || isGroupSession) {
                            handleSetPinnedSpeaker(isPinned ? null : p.id);
                          } else {
                            handleSelectPersonaForSession(p.id);
                            if (activeSessionId) {
                              setSessions((prev) =>
                                prev.map((s) =>
                                  s.id === activeSessionId
                                    ? { ...s, personaId: p.id, participantPersonaIds: [p.id], pinnedSpeakerId: null }
                                    : s
                                )
                              );
                            }
                            setShowSimplePersonaModal(false);
                          }
                        }}
                        className="flex-1 min-w-0 flex items-center gap-3 text-right cursor-pointer"
                      >
                        <PersonaAvatarDisplay avatar={p.avatar} name={p.name} sizeClass="w-10 h-10 text-lg" />
                        <div className="min-w-0 flex-1">
                          <div className={`font-bold text-sm truncate flex items-center gap-2 ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                            <span className="truncate">{p.name}</span>
                            {(isPinned || isSoloActive) && (
                              <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                isDarkChat ? "bg-emerald-500/20 text-emerald-300" : "bg-emerald-100 text-emerald-800"
                              }`}>
                                {isPinned ? "متحدث مثبت" : "النشط الآن"}
                              </span>
                            )}
                          </div>
                          <div className={`text-xs font-normal truncate mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"}`}>
                            {p.job || "شخصية محادثة"}
                          </div>
                        </div>
                      </button>

                      {!isExerciseMode && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleSessionParticipant(p.id);
                          }}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 ${
                            isParticipating
                              ? isDarkChat
                                ? activeDarkTheme.buttonAccent.primaryBtnClass
                                : "bg-[#004ac6] text-white border-[#004ac6]"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} text-slate-300 ${activeDarkTheme.surface.cardBorder} hover:text-white`
                                : "bg-white text-slate-600 border-slate-200 hover:border-blue-300 hover:text-[#004ac6]"
                          }`}
                          title={isParticipating ? "إزالة من هذه المحادثة" : "إضافة كشخصية مشاركة في المحادثة"}
                        >
                          {isParticipating ? "مشارك ✓" : "+ للمحادثة"}
                        </button>
                      )}
                    </div>

                    {/* Dedicated Voice Picker + Instant Preview */}
                    <div
                      className={`flex items-center gap-2 pt-2 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-200/70"}`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Volume2 className={`w-3.5 h-3.5 shrink-0 ${
                        isPreviewingVoice
                          ? isDarkChat
                            ? `${activeDarkTheme.buttonAccent.accentTextClass} animate-pulse`
                            : "text-[#004ac6] animate-pulse"
                          : isDarkChat
                            ? "text-slate-400"
                            : "text-slate-400"
                      }`} />
                      <select
                        value={p.voiceURI || ""}
                        onChange={(e) => handleUpdatePersonaVoiceInSession(p.id, e.target.value)}
                        className={`flex-1 min-w-0 text-xs font-medium px-2.5 py-1.5 rounded-xl border focus:outline-none cursor-pointer ${
                          isDarkChat
                            ? `bg-[#12161F] text-slate-100 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass} [color-scheme:dark]`
                            : "bg-white text-slate-800 border-slate-200 focus:border-[#004ac6]"
                        }`}
                      >
                        {renderPersonaVoiceSelectOptions(effectiveVoice, sampleLang)}
                      </select>
                      <button
                        type="button"
                        onClick={() => handleTogglePersonaVoicePreview(p, sampleLang, effectiveVoice || undefined)}
                        className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors shrink-0 flex items-center gap-1 ${
                          isPreviewingVoice
                            ? isDarkChat
                              ? activeDarkTheme.buttonAccent.primaryBtnClass
                              : "bg-[#004ac6] text-white border-[#004ac6]"
                            : isDarkChat
                              ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.buttonAccent.accentTextClass} ${activeDarkTheme.surface.cardBorder}`
                              : "bg-white hover:bg-blue-50 text-[#004ac6] border-slate-200"
                        }`}
                        title={isPreviewingVoice ? "إيقاف الصوت" : "سماع صوت الشخصية"}
                      >
                        {isPreviewingVoice ? "إيقاف" : "تجربة"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className={`pt-2 border-t flex items-center justify-between gap-2 shrink-0 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <button
                type="button"
                onClick={() => {
                  setShowSimplePersonaModal(false);
                  setShowPersonaModal(true);
                }}
                className={`text-xs font-bold px-3.5 py-2 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 border ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                    : "text-[#004ac6] hover:text-blue-800 bg-blue-50 hover:bg-blue-100 border-blue-200/70"
                }`}
              >
                <Sliders className="w-4 h-4" />
                <span>إدارة الشخصيات وإضافة جديدة</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSimplePersonaModal(false)}
                className={`px-4 py-2 font-bold text-xs rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? activeDarkTheme.buttonAccent.toggleInactiveClass : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4.5.5. DEDICATED LANGUAGE & LEVEL SETTINGS MODAL */}
      {showLangLevelModal && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDarkChat ? "bg-black/65" : "bg-slate-900/60"
          }`}
          onClick={() => setShowLangLevelModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] overflow-y-auto ${
              isDarkChat
                ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} ${activeDarkTheme.bodyText.bodyClass}`
                : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Languages className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>لغة ومستوى المحادثة</h3>
                  <p className={`text-xs font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>تخصيص اللغة المستهدفة ومستوى الصعوبة (CEFR)</p>
                </div>
              </div>
              <button
                onClick={() => setShowLangLevelModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-4">
              {/* Target Language Selection */}
              <div className="space-y-2">
                <label className={`text-xs font-bold flex items-center gap-1.5 ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"}`}>
                  <Languages className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                  <span>اللغة المستهدفة لممارسة المحادثة</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {LANGUAGES.map((lang) => {
                    const isSelected = (activeSession?.targetLanguage || targetLanguage) === lang.code;
                    return (
                      <button
                        key={lang.code}
                        onClick={() => {
                          setTargetLanguage(lang.code);
                          handleCreateNewSession(lang.code);
                        }}
                        className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer active:scale-95 border ${
                          isSelected
                            ? isDarkChat
                              ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent`
                              : "bg-[#004ac6] text-white border-[#004ac6] ring-2 ring-blue-500/20"
                            : isDarkChat
                              ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} text-slate-200 ${activeDarkTheme.surface.cardBorder}`
                              : "bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-base">{lang.flag}</span>
                          <span>{lang.label}</span>
                        </div>
                        {isSelected && <Check className="w-4 h-4 stroke-[2.5]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* CEFR Level Selection */}
              <div className={`space-y-2 pt-3 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                <label className={`text-xs font-bold flex items-center gap-1.5 ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"}`}>
                  <Award className="w-4 h-4 text-emerald-500" />
                  <span>مستوى الصعوبة والقواعد (CEFR)</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {CEFR_LEVELS.map((lvl) => {
                    const isSelected = targetLevel === lvl.code;
                    return (
                      <button
                        key={lvl.code}
                        onClick={() => {
                          setTargetLevel(lvl.code);
                          try {
                            localStorage.setItem("ai_corrector_target_level", lvl.code);
                          } catch (err) {}
                        }}
                        className={`flex flex-col items-center justify-center p-2.5 rounded-xl text-center transition-all cursor-pointer active:scale-95 border ${
                          isSelected
                            ? "bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-500/20"
                            : isDarkChat
                              ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} text-slate-200 ${activeDarkTheme.surface.cardBorder}`
                              : "bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200"
                        }`}
                      >
                        <span className="font-bold text-xs">{lvl.code}</span>
                        <span className={`text-xs mt-0.5 truncate max-w-full ${isSelected ? "text-emerald-50 font-semibold" : isDarkChat ? "text-slate-400 font-normal" : "text-slate-500 font-normal"}`}>
                          {lvl.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Save / Close Button */}
            <button
              onClick={() => setShowLangLevelModal(false)}
              className={`w-full py-3 font-bold text-xs rounded-xl transition-all active:scale-98 cursor-pointer mt-3 ${
                isDarkChat ? activeDarkTheme.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003da6] text-white"
              }`}
            >
              حفظ وإغلاق
            </button>
          </div>
        </div>
      )}

      {/* 4.5.6. DEDICATED BUTTON MODELS SETTINGS MODAL */}
      {showButtonModelsModal && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDarkChat ? "bg-black/65" : "bg-slate-900/60"
          }`}
          onClick={() => setShowButtonModelsModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] overflow-y-auto ${
              isDarkChat
                ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} ${activeDarkTheme.bodyText.bodyClass}`
                : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>تحديد موديلات الأزرار</h3>
                  <p className={`text-xs font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>تعيين النموذج الأنسب لكل إجراء</p>
                </div>
              </div>
              <button
                onClick={() => setShowButtonModelsModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-3">
              {[
                {
                  key: "correct" as const,
                  title: 'زر "تصحيح"',
                  desc: "مخصص لفحص النص، القواعد، واكتشاف الأخطاء.",
                  icon: <CheckCheck className="w-4 h-4 text-emerald-500" />,
                  val: buttonModels.correct,
                },
                {
                  key: "chat" as const,
                  title: 'زر "سؤال"',
                  desc: "مخصص للأسئلة الشارحة والاستفسارات اللغوية.",
                  icon: <MessageSquare className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />,
                  val: buttonModels.chat,
                },
                {
                  key: "persona" as const,
                  title: 'زر "الشخصية"',
                  desc: "مخصص للحوار التفاعلي بشخصية المحادثة.",
                  icon: <UserCheck className="w-4 h-4 text-indigo-400" />,
                  val: buttonModels.persona,
                },
                {
                  key: "exerciseAnalysis" as const,
                  title: "تحليل السيناريو وتوليد الشخصيات",
                  desc: "مخصص لإنشاء شخصيات وخطوات تمارين المحاكاة.",
                  icon: <Sparkles className="w-4 h-4 text-amber-500" />,
                  val: buttonModels.exerciseAnalysis || "gemini-3.6-flash",
                },
                {
                  key: "makeCard" as const,
                  title: "إنشاء بطاقة من النص المقتبس",
                  desc: "مخصص لتحويل العبارات المقتبسة إلى بطاقات استذكار.",
                  icon: <Layers className="w-4 h-4 text-rose-500" />,
                  val: buttonModels.makeCard || "gemini-2.5-flash",
                },
                {
                  key: "suggestReply" as const,
                  title: 'زر "اقتراح رد"',
                  desc: "مخصص لاقتراح 2–3 ردود طبيعية مناسبة لسياق المحادثة.",
                  icon: <Lightbulb className="w-4 h-4 text-amber-500" />,
                  val: buttonModels.suggestReply || "gemini-3.5-flash-lite",
                },
              ].map((item) => (
                <div
                  key={item.key}
                  className={`p-3.5 border rounded-2xl space-y-2 ${
                    isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}` : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                        isDarkChat ? "bg-white/[0.06] border-white/15" : "bg-white border-slate-200"
                      }`}>
                        {item.icon}
                      </div>
                      <span className={`font-bold text-xs ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>{item.title}</span>
                    </div>
                    <span className={`text-xs font-medium border px-2 py-0.5 rounded-md ${
                      isDarkChat ? "bg-white/[0.06] border-white/15 text-slate-300" : "bg-white border-slate-200 text-slate-700"
                    }`}>
                      {getFriendlyModelName(item.val)}
                    </span>
                  </div>
                  <p className={`text-xs font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>{item.desc}</p>
                  <select
                    value={item.val}
                    onChange={(e) => setButtonModels((prev) => ({ ...prev, [item.key]: e.target.value }))}
                    className={`w-full font-semibold text-xs px-3 py-2 rounded-xl border focus:outline-none cursor-pointer ${
                      isDarkChat
                        ? `bg-[#12161F] text-slate-100 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass} [color-scheme:dark]`
                        : "bg-white text-slate-900 border-slate-300 focus:border-[#004ac6]"
                    }`}
                  >
                    {ALL_AVAILABLE_MODELS.map((m) => (
                      <option key={m.key} value={m.key} className={isDarkChat ? "bg-[#151922] text-slate-100" : "bg-white text-slate-900"}>
                        {m.name} — {m.badge}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            {/* Save / Close Button */}
            <button
              onClick={() => setShowButtonModelsModal(false)}
              className={`w-full py-3 font-bold text-xs rounded-xl transition-all active:scale-98 cursor-pointer mt-3 ${
                isDarkChat ? activeDarkTheme.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003da6] text-white"
              }`}
            >
              حفظ وتطبيق الموديلات
            </button>
          </div>
        </div>
      )}

      {/* 4.6. STORED CONVERSATIONS NAVIGATION MODAL */}
      {showSessionsModal && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDarkChat ? "bg-black/65" : "bg-slate-900/60"
          }`}
          onClick={() => setShowSessionsModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-lg max-h-[calc(var(--app-vh)*85)] rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border flex flex-col text-right font-sans animate-slide-up ${
              isDarkChat
                ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} ${activeDarkTheme.bodyText.bodyClass}`
                : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>المحادثات المخزنة</h3>
                  <p className={`text-xs font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                    تنقل بين محادثاتك السابقة أو أنشئ محادثة جديدة
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowSessionsModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Action: New Conversation */}
            <div className={`py-3 border-b shrink-0 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <button
                onClick={() => {
                  setShowSessionsModal(false);
                  const defaultId = activePersonaId || personas[0]?.id || "";
                  setSelectedPersonaForNewChat(defaultId);
                  setSelectedPersonasForNewChat(defaultId ? [defaultId] : []);
                  setShowNewChatModal(true);
                }}
                className={`w-full py-3 px-4 font-bold text-sm rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 ${
                  isDarkChat ? activeDarkTheme.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>بدء محادثة جديدة</span>
              </button>
            </div>

            {/* Sessions Scrollable List */}
            <div className="flex-1 overflow-y-auto space-y-2 py-3 pr-1 min-h-[180px]">
              {sessions.length === 0 ? (
                <div className={`text-center py-8 font-normal text-xs ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-400"}`}>
                  لا توجد محادثات مخزنة حالياً
                </div>
              ) : (
                sessions.map((session) => {
                  const isActive = session.id === activeSessionId;
                  const isEditing = editingSessionId === session.id;
                  const sessionPersona = personas.find((p) => p.id === session.personaId) || DEFAULT_PERSONAS[0];

                  const lastMsg = session.messages && session.messages.length > 0 ? session.messages[session.messages.length - 1] : null;
                  let lastMsgText = "محادثة فارغة";
                  if (lastMsg) {
                    if (lastMsg.text?.trim()) {
                      lastMsgText = lastMsg.text.trim();
                    } else if (lastMsg.personaReply?.replyText?.trim()) {
                      lastMsgText = lastMsg.personaReply.replyText.trim();
                    } else if (lastMsg.chatReply?.replyText?.trim()) {
                      lastMsgText = lastMsg.chatReply.replyText.trim();
                    }
                  }

                  return (
                    <div
                      key={session.id}
                      className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                        isActive
                          ? isDarkChat
                            ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                            : "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                          : isDarkChat
                            ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder}`
                            : "bg-slate-50 hover:bg-slate-100 border-slate-200"
                      }`}
                    >
                      <div
                        className="flex-1 min-w-0 cursor-pointer flex items-center gap-3"
                        onClick={() => {
                          if (!isEditing) {
                            setActiveSessionId(session.id);
                            setTargetLanguage(session.targetLanguage);
                            setShowSessionsModal(false);
                          }
                        }}
                      >
                        {/* Persona Avatar */}
                        <div className="relative shrink-0">
                          <PersonaAvatarDisplay avatar={sessionPersona.avatar} name={sessionPersona.name} sizeClass="w-11 h-11 text-xl" />
                          {isActive && (
                            <span className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-emerald-500 border-2 rounded-full ${isDarkChat ? "border-[#15181E]" : "border-white"}`} />
                          )}
                        </div>

                        {/* Title & Last Message */}
                        <div className="min-w-0 flex-1">
                          {isEditing ? (
                            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                value={editingSessionTitle}
                                onChange={(e) => setEditingSessionTitle(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    handleRenameSession(session.id, editingSessionTitle);
                                  }
                                }}
                                className={`flex-1 border rounded-xl px-3 py-1.5 text-xs font-semibold focus:outline-none ${
                                  isDarkChat
                                    ? `bg-[#12161F] text-white ${activeDarkTheme.buttonAccent.accentBorderClass}`
                                    : "bg-white border-[#004ac6] text-slate-900 focus:ring-2 focus:ring-blue-500/20"
                                }`}
                                autoFocus
                              />
                              <button
                                onClick={() => handleRenameSession(session.id, editingSessionTitle)}
                                className="p-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 cursor-pointer"
                                title="حفظ العنوان"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setEditingSessionId(null)}
                                className={`p-1.5 rounded-lg cursor-pointer ${
                                  isDarkChat ? "bg-white/10 text-slate-300 hover:bg-white/20" : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                                }`}
                                title="إلغاء"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div>
                              <div className={`font-bold text-sm truncate ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                                {session.title}
                              </div>
                              <div className={`text-xs font-normal truncate mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                                {lastMsgText}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Action Buttons */}
                      {!isEditing && (
                        <div className="flex items-center gap-1 shrink-0">
                          <div
                            className={`h-7 min-w-[30px] px-2 text-xs font-bold rounded-lg border flex items-center justify-center select-none tabular-nums ${
                              isActive
                                ? isDarkChat
                                  ? `bg-white/[0.08] ${activeDarkTheme.buttonAccent.accentTextClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                                  : "bg-white text-[#004ac6] border-blue-200"
                                : isDarkChat
                                  ? `bg-white/[0.04] text-slate-300 ${activeDarkTheme.surface.cardBorder}`
                                  : "bg-white text-slate-600 border-slate-200"
                            }`}
                            title={`عدد الرسائل: ${session.messages?.length || 0}`}
                          >
                            {session.messages?.length || 0}
                          </div>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingSessionId(session.id);
                              setEditingSessionTitle(session.title);
                            }}
                            className={`p-2 rounded-xl transition-colors cursor-pointer ${
                              isDarkChat
                                ? `text-slate-400 hover:${activeDarkTheme.buttonAccent.accentTextClass} hover:bg-white/[0.08]`
                                : "text-slate-400 hover:text-[#004ac6] hover:bg-blue-50"
                            }`}
                            title="تعديل اسم المحادثة"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteSession(session.id);
                            }}
                            className={`p-2 rounded-xl transition-colors cursor-pointer ${
                              isDarkChat ? "text-slate-400 hover:text-rose-400 hover:bg-rose-500/15" : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            }`}
                            title="حذف هذه المحادثة"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className={`pt-3 border-t shrink-0 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <button
                onClick={() => setShowSessionsModal(false)}
                className={`w-full py-2.5 font-bold text-xs rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? activeDarkTheme.buttonAccent.toggleInactiveClass : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4.6.5. START NEW CONVERSATION MODAL */}
      {showNewChatModal && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDarkChat ? "bg-black/65" : "bg-slate-900/60"
          }`}
          onClick={() => setShowNewChatModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] flex flex-col ${
              isDarkChat
                ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} ${activeDarkTheme.bodyText.bodyClass}`
                : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>بدء محادثة جديدة</h3>
                  <p className={`text-xs font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>اختر نوع المحادثة للبدء في ممارسة اللغة</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 pr-0.5 custom-scrollbar">
              {/* STEP 1 */}
              <div className="space-y-2">
                <label className={`text-xs font-bold block ${isDarkChat ? activeDarkTheme.bodyText.secondaryClass : "text-slate-700"}`}>
                  1. نوع المحادثة:
                </label>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedChatType("free")}
                    className={`w-full p-3.5 rounded-2xl border transition-all text-right flex items-start justify-between gap-3 cursor-pointer ${
                      selectedChatType === "free"
                        ? isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                          : "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                        : isDarkChat
                          ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder}`
                          : "bg-slate-50 hover:bg-slate-100 border-slate-200"
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                        <span>محادثة حرة</span>
                        <span className={`text-xs font-medium border px-2 py-0.5 rounded-full ${
                          isDarkChat ? "bg-white/[0.06] border-white/15 text-slate-300" : "bg-white border-slate-200 text-slate-600"
                        }`}>
                          حوار مفتوح
                        </span>
                      </div>
                      <p className={`text-xs font-normal leading-relaxed ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"}`}>
                        حوار تلقائي ومفتوح مع الشخصية المختارة دون قيود محددة.
                      </p>
                    </div>

                    <div className="shrink-0 mt-0.5">
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                        selectedChatType === "free"
                          ? isDarkChat
                            ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent`
                            : "border-[#004ac6] bg-[#004ac6] text-white"
                          : isDarkChat
                            ? "border-white/25"
                            : "border-slate-300"
                      }`}>
                        {selectedChatType === "free" && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedChatType("exercise")}
                    className={`w-full p-3.5 rounded-2xl border transition-all text-right flex items-start justify-between gap-3 cursor-pointer ${
                      selectedChatType === "exercise"
                        ? isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                          : "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                        : isDarkChat
                          ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder}`
                          : "bg-slate-50 hover:bg-slate-100 border-slate-200"
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                        <span>محادثة تمرين وسيناريو</span>
                        <span className={`text-xs font-medium border px-2 py-0.5 rounded-full ${
                          isDarkChat
                            ? `bg-white/[0.06] border-white/15 ${activeDarkTheme.buttonAccent.accentTextClass}`
                            : "bg-white border-slate-200 text-[#004ac6]"
                        }`}>
                          توليد شخصيات تلقائي
                        </span>
                      </div>
                      <p className={`text-xs font-normal leading-relaxed ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"}`}>
                        أدخل وصف التمرين والشروط، وسيتم توليد الشخصيات وخطوات الحوار تلقائياً.
                      </p>
                    </div>

                    <div className="shrink-0 mt-0.5">
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                        selectedChatType === "exercise"
                          ? isDarkChat
                            ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent`
                            : "border-[#004ac6] bg-[#004ac6] text-white"
                          : isDarkChat
                            ? "border-white/25"
                            : "border-slate-300"
                      }`}>
                        {selectedChatType === "exercise" && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* STEP 2 */}
              {selectedChatType === "free" ? (
                <div className={`space-y-2 pt-2 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <label className={`text-xs font-bold block ${isDarkChat ? activeDarkTheme.bodyText.secondaryClass : "text-slate-700"}`}>
                      2. اختر شخصية أو عدة شخصيات للمحادثة:
                    </label>
                    {selectedPersonasForNewChat.length > 1 && (
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        isDarkChat
                          ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                          : "text-[#004ac6] bg-blue-50"
                      }`}>
                        محادثة جماعية ({selectedPersonasForNewChat.length})
                      </span>
                    )}
                  </div>

                  <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1 custom-scrollbar">
                    {personas.map((p) => {
                      const activeSelection =
                        selectedPersonasForNewChat.length > 0
                          ? selectedPersonasForNewChat
                          : [selectedPersonaForNewChat || activePersonaId || personas[0]?.id].filter(Boolean);
                      const isSelected = activeSelection.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedPersonasForNewChat((prev) => {
                              const current = prev.length > 0 ? prev : activeSelection;
                              if (current.includes(p.id)) {
                                return current.length > 1 ? current.filter((id) => id !== p.id) : current;
                              }
                              return [...current, p.id];
                            });
                            setSelectedPersonaForNewChat(p.id);
                          }}
                          className={`w-full p-3 rounded-2xl border transition-all text-right flex items-center justify-between gap-3 cursor-pointer ${
                            isSelected
                              ? isDarkChat
                                ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                                : "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder}`
                                : "bg-slate-50 hover:bg-slate-100 border-slate-200"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <PersonaAvatarDisplay avatar={p.avatar} name={p.name} sizeClass="w-10 h-10 text-xl" />
                            <div className="min-w-0">
                              <div className={`font-bold text-xs truncate flex items-center gap-1.5 ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                                <span>{p.name}</span>
                                <span className={`text-[11px] font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-400"}`}>
                                  • {getVoiceShortLabel(resolvePersonaVoice(p))}
                                </span>
                              </div>
                              <div className={`text-xs font-normal truncate mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"}`}>
                                {p.job || "شخصية محادثة"}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0">
                            <div className={`w-5 h-5 rounded-md border-2 flex items-center justify-center ${
                              isSelected
                                ? isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.primaryBtnClass} border-transparent`
                                  : "border-[#004ac6] bg-[#004ac6] text-white"
                                : isDarkChat
                                  ? "border-white/25"
                                  : "border-slate-300"
                            }`}>
                              {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className={`space-y-3.5 pt-2 border-t animate-fade-in ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                  <div className="space-y-1.5">
                    <label className={`text-xs font-bold block ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"}`}>
                      سياق التمرين أو الموقف <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      value={exerciseContext}
                      onChange={(e) => setExerciseContext(e.target.value)}
                      placeholder="مثال: حجز غرفة في فندق، مقابلة عمل، أو طلب طعام في مطعم..."
                      rows={3}
                      className={`w-full p-3 border rounded-2xl text-xs sm:text-sm font-normal focus:outline-none transition-all resize-none ${
                        isDarkChat
                          ? `bg-[#12161F] text-slate-100 placeholder:text-slate-500 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass}`
                          : "bg-slate-50 focus:bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/20 focus:border-[#004ac6]"
                      }`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className={`text-xs font-bold block ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"}`}>
                      شروط أو تفاصيل إضافية (اختياري)
                    </label>
                    <textarea
                      value={exerciseVariables}
                      onChange={(e) => setExerciseVariables(e.target.value)}
                      placeholder="مثال: التحدث بصيغة رسمية، التركيز على أفعال الماضي..."
                      rows={2.5}
                      className={`w-full p-3 border rounded-2xl text-xs sm:text-sm font-normal focus:outline-none transition-all resize-none ${
                        isDarkChat
                          ? `bg-[#12161F] text-slate-100 placeholder:text-slate-500 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass}`
                          : "bg-slate-50 focus:bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-blue-500/20 focus:border-[#004ac6]"
                      }`}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className={`pt-3 border-t shrink-0 flex items-center gap-2 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
              <button
                type="button"
                disabled={selectedChatType === "exercise" && !exerciseContext.trim()}
                onClick={() => {
                  if (selectedChatType === "exercise") {
                    if (!exerciseContext.trim()) return;
                    setShowNewChatModal(false);
                    handleGenerateExercisePersonas(exerciseContext, exerciseVariables);
                  } else {
                    const chosenList =
                      selectedPersonasForNewChat.length > 0
                        ? selectedPersonasForNewChat
                        : [selectedPersonaForNewChat || activePersonaId || personas[0]?.id].filter(Boolean);
                    handleCreateNewSession(
                      targetLanguage,
                      undefined,
                      chosenList[0],
                      "free",
                      undefined,
                      undefined,
                      undefined,
                      undefined,
                      undefined,
                      undefined,
                      chosenList
                    );
                    setShowNewChatModal(false);
                  }
                }}
                className={`flex-1 py-3 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98 disabled:cursor-not-allowed ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.primaryBtnClass} disabled:opacity-40`
                    : "bg-[#004ac6] hover:bg-[#003da6] disabled:bg-slate-200 disabled:text-slate-400 text-white"
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {selectedChatType === "exercise" ? "تحليل السيناريو وعرض الشخصيات" : "بدء المحادثة الآن"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className={`px-4 py-3 font-bold text-xs rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? activeDarkTheme.buttonAccent.toggleInactiveClass : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4.6.6. EXERCISE PERSONAS PREVIEW & CONFIRMATION MODAL */}
      {showExercisePersonasPreviewModal && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDarkChat ? "bg-black/70" : "bg-slate-900/70"
          }`}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] border animate-slide-up sm:animate-scale-up ${
              isDarkChat
                ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} ${activeDarkTheme.bodyText.bodyClass}`
                : "bg-white border-slate-100 text-slate-900"
            }`}
          >
            {/* Modal Header */}
            <div className={`p-4 sm:p-5 border-b flex items-center justify-between gap-3 shrink-0 ${
              isDarkChat ? activeDarkTheme.surface.subtleBorder : "bg-white border-slate-100 text-slate-900"
            }`}>
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base flex items-center gap-2 ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                    <span>شخصيات سيناريو التمرين</span>
                  </h3>
                  <p className={`text-xs font-normal ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                    {isGeneratingExercisePersonas
                      ? "جاري تحليل السيناريو وتوليد الشخصيات المناسبة..."
                      : generatedExerciseData?.exerciseTitle || "شخصيات المحاكاة الخاصة بهذا التمرين — خصص صوت كل شخصية"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowExercisePersonasPreviewModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.08]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-4 sm:p-6 flex-1 overflow-y-auto space-y-4 custom-scrollbar">
              {/* Warnings / Error Banner & Model Switcher Suggestion */}
              {!isGeneratingExercisePersonas && (personaGenWarnings.length > 0 || personaGenError) && (
                <div className={`border rounded-2xl p-3.5 sm:p-4 space-y-3 text-xs animate-fade-in ${
                  isDarkChat ? "bg-amber-500/10 border-amber-500/30" : "bg-amber-50/70 border-amber-200"
                }`}>
                  <div className={`flex items-center gap-2 font-bold text-xs sm:text-sm ${isDarkChat ? "text-amber-300" : "text-amber-950"}`}>
                    <AlertTriangle className={`w-4 h-4 shrink-0 ${isDarkChat ? "text-amber-400" : "text-amber-600"}`} />
                    <span>تنبيه من نموذج التحليل ({getFriendlyModelName(personaGenUsedModel || buttonModels.exerciseAnalysis || "gemini-3.6-flash")}):</span>
                  </div>

                  <div className={`space-y-1 p-2.5 rounded-xl border font-normal leading-relaxed ${
                    isDarkChat ? "bg-black/25 border-amber-500/20 text-amber-200" : "bg-white border-amber-200 text-amber-900"
                  }`}>
                    {personaGenWarnings.map((w, idx) => (
                      <p key={idx} className="flex items-start gap-1.5">
                        <span className="text-amber-500 font-bold">•</span>
                        <span>{w}</span>
                      </p>
                    ))}
                  </div>

                  {/* Model Switch Suggestion Dropdown */}
                  <div className={`pt-2 border-t space-y-2 ${isDarkChat ? "border-amber-500/20" : "border-amber-200/80"}`}>
                    <div className={`font-bold text-xs ${isDarkChat ? "text-amber-200" : "text-amber-950"}`}>
                      جرّب إعادة التحليل باستخدام نموذج آخر:
                    </div>
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <select
                        value={buttonModels.exerciseAnalysis || "gemini-3.6-flash"}
                        onChange={(e) => {
                          const newM = e.target.value;
                          setButtonModels((prev) => ({ ...prev, exerciseAnalysis: newM }));
                          handleGenerateExercisePersonas(exerciseContext, exerciseVariables, newM);
                        }}
                        className={`flex-1 font-semibold text-xs px-3 py-2 rounded-xl border focus:outline-none cursor-pointer ${
                          isDarkChat
                            ? "bg-[#12161F] text-slate-100 border-amber-500/30 [color-scheme:dark]"
                            : "bg-white text-slate-900 border-amber-300 focus:border-[#004ac6]"
                        }`}
                      >
                        {ALL_AVAILABLE_MODELS.map((m) => (
                          <option key={m.key} value={m.key} className={isDarkChat ? "bg-[#151922] text-slate-100" : "bg-white text-slate-900"}>
                            {m.name} — {m.badge}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => handleGenerateExercisePersonas(exerciseContext, exerciseVariables, buttonModels.exerciseAnalysis)}
                        className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>إعادة التحليل</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {isGeneratingExercisePersonas ? (
                /* Loading Skeleton */
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">
                  <div className="relative">
                    <div className={`w-16 h-16 rounded-full border-4 animate-spin flex items-center justify-center ${
                      isDarkChat ? "border-white/10 border-t-[#67C6EE]" : "border-blue-100 border-t-[#004ac6]"
                    }`}></div>
                    <Sparkles className={`w-6 h-6 absolute inset-0 m-auto animate-pulse ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                  </div>
                  <div className="space-y-1">
                    <h4 className={`font-bold text-sm ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"}`}>جاري إنشاء الشخصيات والسيناريو...</h4>
                    <p className={`text-xs font-normal max-w-xs ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                      يتم تحليل سياق التمرين وصياغة الأدوار والخطوات
                    </p>
                  </div>
                </div>
              ) : generatedExerciseData ? (
                /* Personas Preview Content */
                <div className="space-y-4 animate-fade-in">
                  {/* User Role Banner */}
                  <div className={`border rounded-2xl p-4 space-y-1 ${
                    isDarkChat
                      ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                      : "bg-blue-50/50 border-blue-200"
                  }`}>
                    <div className={`flex items-center gap-2 font-bold text-xs ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                      <UserCheck className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>دورك في التمرين:</span>
                    </div>
                    <p className={`text-xs font-normal leading-relaxed ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>
                      {generatedExerciseData.userRole}
                    </p>
                  </div>

                  {/* Generated Personas Section */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className={`text-xs font-bold flex items-center gap-1.5 ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"}`}>
                        <Users className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                        <span>الشخصيات المشاركة ({generatedExerciseData.personas.length})</span>
                      </label>
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-md ${
                        isDarkChat ? "text-slate-300 bg-white/[0.06]" : "text-slate-500 bg-slate-100"
                      }`}>
                        خاصة بهذا التمرين
                      </span>
                    </div>

                    <div className="space-y-3">
                      {generatedExerciseData.personas.map((persona, index) => {
                        const effectiveExVoice = resolvePersonaVoice(persona) || "";
                        const previewKey = persona.id || `preview-${persona.name || "persona"}`;
                        const isPreviewingExVoice =
                          activeSpeakingInfo?.personaId === previewKey && !activeSpeakingInfo?.msgId;

                        return (
                          <div
                            key={persona.id || index}
                            className={`border rounded-2xl p-4 space-y-2.5 ${
                              isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                                : "bg-white border-slate-200"
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <PersonaAvatarDisplay avatar={persona.avatar} name={persona.name} sizeClass="w-12 h-12 text-2xl" />
                              <div className="min-w-0 flex-1">
                                <h4 className={`font-bold text-sm flex items-center gap-2 ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                                  <span className="truncate">{persona.name}</span>
                                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full tabular-nums shrink-0 ${
                                    isDarkChat ? "bg-white/[0.08] text-slate-300" : "bg-slate-100 text-slate-700"
                                  }`}>
                                    #{index + 1}
                                  </span>
                                </h4>
                                <div className={`text-xs font-medium mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"}`}>
                                  {persona.job}
                                </div>
                              </div>
                            </div>

                            <div className={`pt-2 border-t space-y-1 text-xs ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                              {persona.roleDescriptionAr && (
                                <p className={`font-normal leading-relaxed ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>
                                  <span className={`font-semibold ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>طريقة التفاعل:</span> {persona.roleDescriptionAr}
                                </p>
                              )}
                              {persona.toneStyle && (
                                <p className={`font-normal text-xs ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                                  <span className={`font-semibold ${isDarkChat ? activeDarkTheme.bodyText.secondaryClass : "text-slate-700"}`}>النبرة والأسلوب:</span> {persona.toneStyle}
                                </p>
                              )}
                            </div>

                            {/* Pre-start Dedicated Voice Picker & Preview */}
                            <div className={`pt-2 border-t flex items-center gap-2 ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                              <Volume2 className={`w-3.5 h-3.5 shrink-0 ${
                                isPreviewingExVoice
                                  ? `${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"} animate-pulse`
                                  : isDarkChat
                                    ? "text-slate-400"
                                    : "text-slate-400"
                              }`} />
                              <select
                                value={persona.voiceURI || ""}
                                onChange={(e) => {
                                  const nextVoice = e.target.value || undefined;
                                  setGeneratedExerciseData((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          personas: prev.personas.map((ep, epIdx) =>
                                            (persona.id ? ep.id === persona.id : epIdx === index)
                                              ? { ...ep, voiceURI: nextVoice }
                                              : ep
                                          ),
                                        }
                                      : prev
                                  );
                                }}
                                className={`flex-1 min-w-0 text-xs font-medium px-2.5 py-1.5 rounded-xl border focus:outline-none cursor-pointer ${
                                  isDarkChat
                                    ? `bg-[#12161F] text-slate-100 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass} [color-scheme:dark]`
                                    : "bg-slate-50 text-slate-800 border-slate-200 focus:border-[#004ac6]"
                                }`}
                              >
                                {renderPersonaVoiceSelectOptions(effectiveExVoice, targetLanguage)}
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  handleTogglePersonaVoicePreview(
                                    persona,
                                    targetLanguage,
                                    effectiveExVoice || undefined
                                  )
                                }
                                className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors shrink-0 ${
                                  isPreviewingExVoice
                                    ? isDarkChat
                                      ? activeDarkTheme.buttonAccent.primaryBtnClass
                                      : "bg-[#004ac6] text-white border-[#004ac6]"
                                    : isDarkChat
                                      ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.buttonAccent.accentTextClass} ${activeDarkTheme.surface.cardBorder}`
                                      : "bg-slate-50 hover:bg-blue-50 text-[#004ac6] border-slate-200"
                                }`}
                                title={isPreviewingExVoice ? "إيقاف الصوت" : "تجربة صوت الشخصية"}
                              >
                                {isPreviewingExVoice ? "إيقاف" : "تجربة"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Generated Interactive Checklist Steps Preview */}
                  {generatedExerciseData.checklist && generatedExerciseData.checklist.length > 0 && (
                    <div className={`space-y-2 pt-2 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                      <div className="flex items-center justify-between">
                        <label className={`text-xs font-bold flex items-center gap-1.5 ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"}`}>
                          <CheckSquare className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                          <span>خطوات وأهداف التمرين ({generatedExerciseData.checklist.length})</span>
                        </label>
                      </div>

                      <div className="space-y-1.5">
                        {generatedExerciseData.checklist.map((step, sIdx) => (
                          <div
                            key={step.id || sIdx}
                            className={`p-2.5 border rounded-xl flex items-start gap-2.5 text-xs ${
                              isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}` : "bg-slate-50 border-slate-200"
                            }`}
                          >
                            <span className={`w-5 h-5 rounded-lg border font-bold text-xs flex items-center justify-center shrink-0 tabular-nums ${
                              isDarkChat ? "bg-white/[0.06] border-white/15 text-slate-200" : "bg-white border-slate-200 text-slate-700"
                            }`}>
                              {sIdx + 1}
                            </span>
                            <div className="space-y-0.5 min-w-0">
                              {step.speakerName && (() => {
                                const info = resolveSpeakerInfo(step.speakerName, generatedExerciseData.personas);
                                if (!info) return <span className={`font-bold block ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>{step.speakerName}:</span>;
                                return (
                                  <div className={`inline-flex items-center gap-1.5 border px-2 py-0.5 rounded-lg text-xs font-semibold mb-1 ${
                                    isDarkChat ? "bg-white/[0.06] border-white/15 text-slate-200" : "bg-white border-slate-200 text-slate-800"
                                  }`}>
                                    <PersonaAvatarDisplay avatar={info.avatar} name={info.name} sizeClass="w-4 h-4 text-xs" />
                                    <span>{info.name}</span>
                                  </div>
                                );
                              })()}
                              <span className={`font-normal leading-relaxed block ${isDarkChat ? activeDarkTheme.bodyText.secondaryClass : "text-slate-600"}`}>{step.objective}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {/* Modal Footer */}
            {!isGeneratingExercisePersonas && generatedExerciseData && (
              <div className={`p-4 border-t shrink-0 flex items-center gap-2 ${
                isDarkChat ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.subtleBorder}` : "bg-slate-50 border-slate-100"
              }`}>
                <button
                  type="button"
                  onClick={() => {
                    handleCreateNewSession(
                      targetLanguage,
                      undefined,
                      undefined,
                      "exercise",
                      exerciseContext,
                      exerciseVariables,
                      generatedExerciseData.exerciseTitle,
                      generatedExerciseData.userRole,
                      generatedExerciseData.personas,
                      generatedExerciseData.checklist
                    );
                    setShowExercisePersonasPreviewModal(false);
                  }}
                  className={`flex-1 py-3 font-bold text-xs rounded-xl transition-all active:scale-98 cursor-pointer flex items-center justify-center gap-2 ${
                    isDarkChat ? activeDarkTheme.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>بدء التفاعل والسيناريو</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleGenerateExercisePersonas(exerciseContext, exerciseVariables)}
                  className={`px-3.5 py-3 border font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isDarkChat
                      ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder} text-slate-200`
                      : "bg-white border-slate-200 hover:bg-slate-100 text-slate-700"
                  }`}
                  title="إعادة توليد شخصيات وسيناريو تمرين جديد"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isDarkChat ? "text-slate-400" : "text-slate-500"}`} />
                  <span>إعادة التوليد</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. CHAT & VOICE SETTINGS MODAL */}
      {showSettingsModal && (() => {
        const isTestingSettingsVoice =
          activeSpeakingInfo?.personaId === "settings-voice-test" && !activeSpeakingInfo?.msgId;
        const optClass = isDarkChat ? "bg-[#151922] text-slate-100" : "bg-white text-slate-900";
        return (
        <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in ${
          isDarkChat ? "bg-black/75 backdrop-blur-sm" : "bg-slate-900/60 backdrop-blur-xs"
        }`} dir="rtl">
          <div className={`w-full max-w-lg rounded-3xl shadow-2xl border overflow-hidden space-y-0 flex flex-col max-h-[calc(var(--app-vh)*90)] ${
            isDarkChat ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder}` : "bg-white border-slate-100"
          }`}>
            {/* Modal Header */}
            <div className={`px-6 py-4 border-b flex items-center justify-between shrink-0 ${
              isDarkChat
                ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.subtleBorder} ${activeDarkTheme.headingBold.h1Class}`
                : "bg-white border-slate-100 text-slate-900"
            }`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base tracking-tight ${
                    isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                  }`}>إعدادات المحادثة والصوت</h3>
                  <p className={`text-xs font-medium ${
                    isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                  }`}>تخصيص نموذج الذكاء الاصطناعي وصوت النطق</p>
                </div>
              </div>
              <button
                onClick={() => setShowSettingsModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDarkChat
                    ? "text-slate-400 hover:text-white hover:bg-white/10"
                    : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className={`p-6 overflow-y-auto space-y-6 flex-1 ${
              isDarkChat ? activeDarkTheme.surface.shellBg : "bg-white"
            }`}>
              {/* Section 1: AI Model Selection */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Bot className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                  <h4 className={`font-bold text-sm ${
                    isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                  }`}>اختيار نموذج الذكاء الاصطناعي الافتراضي</h4>
                </div>

                {/* Group A: High Capacity Models */}
                <div className="space-y-2">
                  <span className={`font-semibold text-xs block px-1 ${
                    isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"
                  }`}>
                    نماذج بسعة استخدام عالية
                  </span>
                  
                  <div className="grid grid-cols-1 gap-2">
                    {ALL_AVAILABLE_MODELS.filter((m) => m.key === "gemini-3.5-flash-lite" || m.key === "gemini-3.1-flash-lite").map((m) => {
                      const isSelected = selectedModel === m.key;
                      return (
                        <div
                          key={m.key}
                          onClick={() => setSelectedModel(m.key)}
                          className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                            isSelected
                              ? isDarkChat
                                ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass} ${activeDarkTheme.headingBold.h1Class}`
                                : "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20 text-slate-900"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.bodyText.bodyClass}`
                                : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isSelected
                                ? isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.toggleActiveClass} border-transparent`
                                  : "border-[#004ac6] bg-[#004ac6]"
                                : isDarkChat
                                  ? "border-slate-600 bg-transparent"
                                  : "border-slate-300 bg-white"
                            }`}>
                              {isSelected && <Check className="w-3 h-3 text-white stroke-[3]" />}
                            </div>
                            <div>
                              <div className={`font-bold text-sm ${
                                isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                              }`}>{m.name}</div>
                              <div className={`text-xs font-normal mt-0.5 ${
                                isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                              }`}>{m.desc}</div>
                            </div>
                          </div>
                          <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                            isSelected
                              ? isDarkChat
                                ? activeDarkTheme.buttonAccent.primaryBtnClass
                                : "bg-[#004ac6] text-white border-[#004ac6]"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.drawerBg} text-slate-300 ${activeDarkTheme.surface.cardBorder}`
                                : "bg-white text-slate-600 border-slate-200"
                          }`}>
                            {m.badge}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Group B: General & Advanced Models */}
                <div className="space-y-2 pt-1">
                  <span className={`font-semibold text-xs block px-1 ${
                    isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"
                  }`}>
                    النماذج العامة والمتقدمة
                  </span>

                  <div className="grid grid-cols-1 gap-2">
                    {ALL_AVAILABLE_MODELS.filter((m) => m.key !== "gemini-3.5-flash-lite" && m.key !== "gemini-3.1-flash-lite").map((m) => {
                      const isSelected = selectedModel === m.key;
                      return (
                        <div
                          key={m.key}
                          onClick={() => setSelectedModel(m.key)}
                          className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                            isSelected
                              ? isDarkChat
                                ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass} ${activeDarkTheme.headingBold.h1Class}`
                                : "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20 text-slate-900"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.bodyText.bodyClass}`
                                : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isSelected
                                ? isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.toggleActiveClass} border-transparent`
                                  : "border-[#004ac6] bg-[#004ac6]"
                                : isDarkChat
                                  ? "border-slate-600 bg-transparent"
                                  : "border-slate-300 bg-white"
                            }`}>
                              {isSelected && <Check className="w-3 h-3 text-white stroke-[3]" />}
                            </div>
                            <div>
                              <div className={`font-bold text-sm ${
                                isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                              }`}>{m.name}</div>
                              <div className={`text-xs font-normal mt-0.5 ${
                                isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                              }`}>{m.desc}</div>
                            </div>
                          </div>
                          <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                            isSelected
                              ? isDarkChat
                                ? activeDarkTheme.buttonAccent.primaryBtnClass
                                : "bg-[#004ac6] text-white border-[#004ac6]"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.drawerBg} text-slate-300 ${activeDarkTheme.surface.cardBorder}`
                                : "bg-white text-slate-600 border-slate-200"
                          }`}>
                            {m.badge}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <hr className={isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"} />

              {/* Section 2: Voice & TTS Settings */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Volume2 className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                  <h4 className={`font-extrabold text-xs uppercase tracking-wider ${
                    isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                  }`}>إعدادات الصوت ونطق النصوص</h4>
                </div>

                {/* Voice Model Selector */}
                <div className="space-y-1.5">
                  <label className={`text-xs font-bold block ${
                    isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"
                  }`}>قارئ الصوت العام (Voice Speaker Model):</label>
                  <div className="relative">
                    <select
                      value={selectedVoiceURI}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedVoiceURI(val);
                        const langShort = currentLangObj.iso.split("-")[0].toLowerCase();
                        if (val) {
                          localStorage.setItem(`settings_primary_piper_model_${langShort}`, val);
                          localStorage.setItem("settings_primary_piper_model", val);
                        }
                      }}
                      className={`w-full appearance-none font-bold text-xs p-3 pl-8 rounded-2xl border focus:outline-none cursor-pointer transition-all ${
                        isDarkChat
                          ? `bg-[#12161F] text-slate-100 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass} [color-scheme:dark]`
                          : "bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200 focus:ring-2 focus:ring-[#004ac6]/30"
                      }`}
                    >
                      <option value="" className={optClass}>تلقائي (صوت النظام الافتراضي للغة)</option>

                      <optgroup label="Supertonic 3 (أحدث إصدار · 31 لغة · 44.1kHz)" className={optClass}>
                        {SUPERTONIC3_VOICES.map((v) => (
                          <option key={v.voiceKey} value={v.voiceKey} className={optClass}>
                            {v.name} ({v.gender === "female" ? "أنثوي" : "ذكوري"})
                          </option>
                        ))}
                      </optgroup>

                      <optgroup label="خدمات النطق المباشرة" className={optClass}>
                        <option value="google" className={optClass}>Google Translate TTS (خدمة سريعة لسيرفرات جوجل)</option>
                        <option value="webspeech" className={optClass}>Web Speech API (نطق المتصفح المباشر)</option>
                      </optgroup>

                      <optgroup label={`نماذج Piper العصبية المتاحة (${currentLangObj.label})`} className={optClass}>
                        {getModelsForTargetLanguage(currentLangObj.code).map((m) => (
                          <option key={m.id} value={m.id} className={optClass}>
                            {m.flag} {m.name} {m.isInstalled ? "(منزّل أوفلاين)" : "(متاح أونلاين)"}
                          </option>
                        ))}
                      </optgroup>

                      <optgroup label={`أصوات المتصفح (${currentLangObj.label})`} className={optClass}>
                        {availableVoices
                          .filter((v) =>
                            v.lang.toLowerCase().includes(currentLangObj.iso.split("-")[0].toLowerCase())
                          )
                          .map((v) => (
                            <option key={v.voiceURI} value={v.voiceURI} className={optClass}>
                              {v.name} ({v.lang})
                            </option>
                          ))}
                      </optgroup>
                    </select>
                    <ChevronDown className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                      isDarkChat ? "text-slate-400" : "text-slate-400"
                    }`} />
                  </div>
                </div>

                {/* Speech Speed Rate */}
                <div className="space-y-2">
                  <label className={`text-xs font-bold block ${
                    isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"
                  }`}>سرعة النطق:</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { rate: 0.8, label: "بطيء (0.8x)" },
                      { rate: 1.0, label: "عادي (1.0x)" },
                      { rate: 1.2, label: "سريع (1.2x)" },
                    ].map((item) => (
                      <button
                        key={item.rate}
                        type="button"
                        onClick={() => setSpeechRate(item.rate)}
                        className={`py-2 px-3 rounded-xl font-bold text-xs transition-all border cursor-pointer tabular-nums ${
                          speechRate === item.rate
                            ? isDarkChat
                              ? `${activeDarkTheme.buttonAccent.primaryBtnClass} shadow-2xs`
                              : "bg-[#004ac6] text-white border-[#004ac6] shadow-2xs"
                            : isDarkChat
                              ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass} ${activeDarkTheme.surface.cardBorder}`
                              : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Auto-read Toggle (Persona Replies Only) */}
                <div className={`flex items-center justify-between p-3.5 rounded-2xl border gap-3 ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                    : "bg-slate-50 border-slate-200"
                }`}>
                  <div>
                    <div className={`font-bold text-xs flex items-center gap-1.5 ${
                      isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                    }`}>
                      <Volume2 className={`w-4 h-4 ${isDarkChat ? "text-emerald-400" : "text-emerald-600"}`} />
                      <span>نطق رد الشخصية تلقائياً</span>
                    </div>
                    <div className={`text-xs font-normal mt-0.5 ${
                      isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                    }`}>
                      عند التفعيل، يتم نطق ردود الشخصيات تلقائياً فور وصولها
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAutoSpeak(!autoSpeak)}
                    className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                      autoSpeak
                        ? "bg-emerald-600"
                        : isDarkChat
                          ? "bg-slate-700"
                          : "bg-slate-300"
                    }`}
                  >
                    <span className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-sm ${
                      autoSpeak ? "right-6" : "right-0.5"
                    }`} />
                  </button>
                </div>

                {/* Auto-Slide Carousel Images Setting */}
                <div className={`p-3.5 rounded-2xl border space-y-2 ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                    : "bg-slate-50 border-slate-200"
                }`}>
                  <div>
                    <div className={`font-bold text-xs flex items-center gap-1.5 ${
                      isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                    }`}>
                      <Image className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>تقليب الصور التلقائي</span>
                    </div>
                    <div className={`text-xs font-normal mt-0.5 ${
                      isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                    }`}>
                      التبديل التلقائي بين صور معارض ردود الشخصيات
                    </div>
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5 pt-1">
                    {[
                      { val: 0, label: "إيقاف" },
                      { val: 500, label: "0.5 ث" },
                      { val: 1000, label: "1 ث" },
                      { val: 2000, label: "2 ث" },
                      { val: 3000, label: "3 ث" },
                      { val: 4000, label: "4 ث" },
                      { val: 5000, label: "5 ث" },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setAutoSlideInterval(opt.val)}
                        className={`py-1.5 px-2 rounded-xl text-xs font-semibold transition-all border cursor-pointer tabular-nums ${
                          autoSlideInterval === opt.val
                            ? isDarkChat
                              ? activeDarkTheme.buttonAccent.primaryBtnClass
                              : "bg-[#004ac6] text-white border-[#004ac6]"
                            : isDarkChat
                              ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass} ${activeDarkTheme.surface.cardBorder}`
                              : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Enable Persona Text Correction Toggle */}
                <div className={`flex items-center justify-between p-3.5 rounded-2xl border gap-3 ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                    : "bg-slate-50 border-slate-200"
                }`}>
                  <div>
                    <div className={`font-bold text-xs flex items-center gap-1.5 ${
                      isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                    }`}>
                      <Sparkles className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>تصحيح النص ضمن رد الشخصية</span>
                    </div>
                    <div className={`text-xs font-normal mt-0.5 ${
                      isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                    }`}>
                      إظهار درجة التصحيح الملونة أسفل رسائلك أثناء الحوار
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEnablePersonaCorrection(!enablePersonaCorrection)}
                    className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                      enablePersonaCorrection
                        ? isDarkChat
                          ? activeDarkTheme.buttonAccent.toggleActiveClass
                          : "bg-[#004ac6]"
                        : isDarkChat
                          ? "bg-slate-700"
                          : "bg-slate-300"
                    }`}
                  >
                    <span className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-sm ${
                      enablePersonaCorrection ? "right-6" : "right-0.5"
                    }`} />
                  </button>
                </div>

                {/* Inter-Persona Dialogue Toggle */}
                <div className={`flex items-center justify-between p-3.5 rounded-2xl border gap-3 ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                    : "bg-slate-50 border-slate-200"
                }`}>
                  <div>
                    <div className={`font-bold text-xs flex items-center gap-1.5 ${
                      isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                    }`}>
                      <Users className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>تفاعل الشخصيات مع بعضها</span>
                    </div>
                    <div className={`text-xs font-normal mt-0.5 ${
                      isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                    }`}>
                      في المحادثات الجماعية، قد تضيف شخصية أخرى مداخلة قصيرة عند الحاجة
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEnableInterPersonaDialogue(!enableInterPersonaDialogue)}
                    className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                      enableInterPersonaDialogue
                        ? isDarkChat
                          ? activeDarkTheme.buttonAccent.toggleActiveClass
                          : "bg-[#004ac6]"
                        : isDarkChat
                          ? "bg-slate-700"
                          : "bg-slate-300"
                    }`}
                  >
                    <span className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-sm ${
                      enableInterPersonaDialogue ? "right-6" : "right-0.5"
                    }`} />
                  </button>
                </div>

                {/* TEMPORARY SECTION: Latest Listen Button Placement & Style Presets */}
                <div className={`p-3.5 rounded-2xl border space-y-2.5 ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                    : "bg-slate-50 border-slate-200"
                }`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className={`font-bold text-xs flex items-center gap-1.5 ${
                      isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                    }`}>
                      <Volume2 className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>معاينة مؤقتة: مكان وشكل زر الاستماع السريع</span>
                    </div>
                    <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                      isDarkChat ? "border-amber-500/30 text-amber-300 bg-amber-500/10" : "border-amber-300 text-amber-700 bg-amber-50"
                    }`}>
                      مؤقت
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {LATEST_LISTEN_STYLES.map((preset) => {
                      const isSelected = latestListenStyle === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setLatestListenStyle(preset.id)}
                          className={`w-full p-2.5 rounded-xl border text-right transition-all cursor-pointer flex items-center justify-between gap-2 ${
                            isSelected
                              ? isDarkChat
                                ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} border-sky-400/50`
                                : "bg-white border-[#004ac6] shadow-xs"
                              : isDarkChat
                                ? "border-white/[0.06] hover:bg-white/[0.04]"
                                : "border-slate-200/70 bg-white/60 hover:bg-white"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className={`font-bold text-xs ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                              {preset.label}
                            </div>
                            <div className={`text-[11px] mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                              {preset.desc}
                            </div>
                          </div>
                          {isSelected && (
                            <CheckCircle2 className={`w-4 h-4 shrink-0 ${
                              isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"
                            }`} />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Special Characters Bar Toggle */}
                <div className={`flex items-center justify-between p-3.5 rounded-2xl border gap-3 ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                    : "bg-slate-50 border-slate-200"
                }`}>
                  <div>
                    <div className={`font-bold text-xs flex items-center gap-1.5 ${
                      isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                    }`}>
                      <span className={`font-mono text-xs ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`}>
                        {(SPECIAL_CHARS[currentLangObj.code] || SPECIAL_CHARS["German"]).slice(0, 3).join("")}
                      </span>
                      <span>شريط الأحرف الخاصة</span>
                    </div>
                    <div className={`text-xs font-normal mt-0.5 ${
                      isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                    }`}>
                      إظهار أزرار الأحرف الإضافية فوق مربع الكتابة
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSpecialChars((p) => !p)}
                    className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                      showSpecialChars
                        ? isDarkChat
                          ? activeDarkTheme.buttonAccent.toggleActiveClass
                          : "bg-[#004ac6]"
                        : isDarkChat
                          ? "bg-slate-700"
                          : "bg-slate-300"
                    }`}
                  >
                    <span className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-sm ${
                      showSpecialChars ? "right-6" : "right-0.5"
                    }`} />
                  </button>
                </div>

                {/* Test Voice Button */}
                <button
                  type="button"
                  onClick={() => {
                    if (isTestingSettingsVoice) {
                      handleStopSpeaking();
                      return;
                    }
                    const sampleTexts: Record<string, string> = {
                      German: "Hallo! Das ist ein Hörtest für die Sprachausgabe.",
                      English: "Hello! This is a voice synthesis test.",
                      French: "Bonjour! Ceci est un test de synthèse vocale.",
                      Spanish: "¡Hola! Esta es una prueba de síntesis de voz.",
                      Arabic: "مرحباً! هذا اختبار لصوت ونطق الذكاء الاصطناعي."
                    };
                    const sample = sampleTexts[currentLangObj.code] || "Hallo! Das ist ein Test.";
                    handleSpeakText(sample, currentLangObj.code, undefined, {
                      personaId: "settings-voice-test",
                      personaName: currentLangObj.label,
                    });
                  }}
                  className={`w-full py-2.5 font-bold text-xs rounded-xl flex items-center justify-center gap-2 border transition-all cursor-pointer ${
                    isTestingSettingsVoice
                      ? isDarkChat
                        ? activeDarkTheme.buttonAccent.primaryBtnClass
                        : "bg-[#004ac6] text-white border-[#004ac6]"
                      : isDarkChat
                        ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.headingBold.h1Class} ${activeDarkTheme.surface.cardBorder}`
                        : "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200"
                  }`}
                >
                  <Volume2 className={`w-4 h-4 ${
                    isTestingSettingsVoice
                      ? "text-white animate-pulse"
                      : isDarkChat
                        ? activeDarkTheme.buttonAccent.accentTextClass
                        : "text-[#004ac6]"
                  }`} />
                  <span>
                    {isTestingSettingsVoice
                      ? `إيقاف تجربة الصوت (${currentLangObj.label})`
                      : `تجربة الصوت الآن (${currentLangObj.label})`}
                  </span>
                </button>
              </div>
            </div>

            {/* Modal Footer */}
            <div className={`p-4 border-t flex justify-end shrink-0 ${
              isDarkChat
                ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.subtleBorder}`
                : "bg-slate-50 border-slate-200/80"
            }`}>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className={`px-6 py-2.5 font-bold text-xs rounded-xl transition-all cursor-pointer ${
                  isDarkChat
                    ? activeDarkTheme.buttonAccent.primaryBtnClass
                    : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                }`}
              >
                حفظ وإغلاق
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* 5. PERSONA SELECTION & CUSTOM PERSONA MODAL */}
      {showPersonaModal && (() => {
        const personaModalLang = activeSession?.targetLanguage || targetLanguage || currentLangObj.code;
        const inputClass = isDarkChat
          ? `w-full bg-[#12161F] text-slate-100 placeholder:text-slate-500 font-bold text-xs sm:text-sm p-3 rounded-xl border ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass} focus:outline-none`
          : "w-full bg-white text-slate-900 placeholder:text-slate-400 font-bold text-xs sm:text-sm p-3 rounded-xl border border-slate-200 focus:border-[#004ac6] focus:ring-2 focus:ring-blue-500/20 focus:outline-none shadow-2xs";
        const editorPreviewId = editingPersona?.id || `preview-${editingPersona?.name || "persona"}`;
        const isPreviewingEditorVoice =
          !!editingPersona && activeSpeakingInfo?.personaId === editorPreviewId && !activeSpeakingInfo?.msgId;
        const effectiveEditingVoice = editingPersona ? (editingPersona.voiceURI || resolvePersonaVoice(editingPersona)) : "";

        return (
        <div className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
          isDarkChat ? "bg-black/75 backdrop-blur-sm" : "bg-slate-950/75 backdrop-blur-sm"
        }`} dir="rtl">
          <div className={`max-w-2xl w-full rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*92)] sm:max-h-[calc(var(--app-vh)*88)] border ${
            isDarkChat ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder}` : "bg-white border-slate-100"
          }`}>
            {/* Modal Header */}
            <div className={`p-4 sm:p-5 border-b flex items-center justify-between shrink-0 ${
              isDarkChat
                ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.subtleBorder} ${activeDarkTheme.headingBold.h1Class}`
                : "bg-white border-slate-100 text-slate-900"
            }`}>
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDarkChat
                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass}`
                    : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base sm:text-lg tracking-tight leading-tight ${
                    isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                  }`}>إعداد واختيار شخصيات المحادثة</h3>
                  <p className={`text-xs font-medium mt-0.5 ${
                    isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                  }`}>اختر شخصية تفاعلية للتحاور معها أو خصّص صوتها ومواصفاتها</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowPersonaModal(false);
                  setEditingPersona(null);
                  setIsNewPersona(false);
                  setConfirmResetPersonas(false);
                }}
                className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                  isDarkChat
                    ? "text-slate-400 hover:text-white hover:bg-white/10"
                    : "hover:bg-slate-100 text-slate-400 hover:text-slate-600"
                }`}
                title="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Navigation Tabs Bar */}
            <div className={`flex items-center border-b px-3 pt-2 shrink-0 gap-2 ${
              isDarkChat
                ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.subtleBorder}`
                : "border-slate-200 bg-slate-50"
            }`}>
              <button
                type="button"
                onClick={() => {
                  setEditingPersona(null);
                  setIsNewPersona(false);
                }}
                className={`flex-1 py-2.5 px-3 text-xs sm:text-sm font-bold rounded-t-xl transition-all border-b-2 flex items-center justify-center gap-1.5 cursor-pointer ${
                  !editingPersona
                    ? isDarkChat
                      ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.buttonAccent.accentTextClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                      : "bg-white text-[#004ac6] border-[#004ac6]"
                    : isDarkChat
                      ? "text-slate-400 hover:text-slate-200 border-transparent hover:bg-white/5"
                      : "text-slate-600 hover:text-slate-900 border-transparent hover:bg-slate-100/80"
                }`}
              >
                <span>قائمة الشخصيات المتاحة</span>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border tabular-nums ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} text-slate-300 ${activeDarkTheme.surface.cardBorder}`
                    : "bg-slate-100 text-slate-700 border-slate-200"
                }`}>
                  {personas.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!editingPersona) {
                    setEditingPersona({
                      name: "",
                      avatar: "🧑‍🏫",
                      job: "",
                      age: "25 سنة",
                      origin: "",
                      toneStyle: "ودود ومرح",
                      backgroundTopics: ""
                    });
                    setIsNewPersona(true);
                  }
                }}
                className={`flex-1 py-2.5 px-3 text-xs sm:text-sm font-bold rounded-t-xl transition-all border-b-2 flex items-center justify-center gap-1.5 cursor-pointer ${
                  editingPersona
                    ? isDarkChat
                      ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.buttonAccent.accentTextClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                      : "bg-white text-[#004ac6] border-[#004ac6]"
                    : isDarkChat
                      ? "text-slate-400 hover:text-slate-200 border-transparent hover:bg-white/5"
                      : "text-slate-600 hover:text-slate-900 border-transparent hover:bg-slate-100/80"
                }`}
              >
                <Plus className={`w-4 h-4 shrink-0 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                <span>{editingPersona ? (isNewPersona ? "إضافة شخصية جديدة" : "تعديل الشخصية") : "إضافة شخصية جديدة"}</span>
              </button>
            </div>

            {/* Modal Content Scroll Area */}
            <div className={`p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 custom-scrollbar ${
              isDarkChat ? activeDarkTheme.surface.shellBg : "bg-slate-50/50"
            }`}>
              {/* VIEW 1: PERSONA EDITOR FORM */}
              {editingPersona ? (
                <div className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                    : "bg-white border-slate-200"
                }`}>
                  <div className={`flex items-center justify-between pb-3 border-b ${
                    isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"
                  }`}>
                    <h4 className={`font-bold text-sm sm:text-base flex items-center gap-2 ${
                      isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                    }`}>
                      <Sparkles className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>{isNewPersona ? "إنشاء وتخصيص شخصية جديدة" : `تعديل مواصفات: ${editingPersona.name}`}</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPersona(null);
                        setIsNewPersona(false);
                      }}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors cursor-pointer border ${
                        isDarkChat
                          ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass} ${activeDarkTheme.surface.cardBorder}`
                          : "text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border-transparent"
                      }`}
                    >
                      العودة للقائمة
                    </button>
                  </div>

                  {/* AI PERSONA GENERATOR WIDGET */}
                  <div className={`p-4 rounded-2xl border space-y-3 ${
                    isDarkChat
                      ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass} ${activeDarkTheme.bodyText.bodyClass}`
                      : "bg-blue-50/60 text-slate-900 border-blue-200"
                  }`}>
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shrink-0 ${
                        isDarkChat
                          ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentTextClass}`
                          : "bg-white border-blue-200 text-[#004ac6]"
                      }`}>
                        <Bot className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h5 className={`font-bold text-sm ${
                            isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                          }`}>
                            مساعد توليد الشخصيات بالذكاء الاصطناعي
                          </h5>
                          <span className={`text-xs font-medium border px-2 py-0.5 rounded-full ${
                            isDarkChat
                              ? `${activeDarkTheme.surface.drawerBg} text-slate-300 ${activeDarkTheme.surface.cardBorder}`
                              : "bg-white text-slate-600 border-slate-200"
                          }`}>
                            {getFriendlyModelName(buttonModels?.persona || selectedModel)}
                          </span>
                        </div>
                        <p className={`text-xs font-normal mt-0.5 ${
                          isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"
                        }`}>
                          اكتب وصفاً مختصراً ليتم توليد التفاصيل والصورة المناسبة تلقائياً
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={aiPersonaPrompt}
                        onChange={(e) => setAiPersonaPrompt(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleGeneratePersonaAI();
                          }
                        }}
                        placeholder="مثال: طبيبة أسنان مرحة في برلين، مدير شركة..."
                        className={`flex-1 font-normal text-xs sm:text-sm p-3 rounded-xl border focus:outline-none ${
                          isDarkChat
                            ? `bg-[#12161F] text-slate-100 placeholder:text-slate-500 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass}`
                            : "bg-white text-slate-900 placeholder:text-slate-400 border-slate-300 focus:border-[#004ac6] focus:ring-2 focus:ring-blue-500/20"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={handleGeneratePersonaAI}
                        disabled={isGeneratingAiPersona || !aiPersonaPrompt.trim()}
                        className={`px-4 py-3 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
                          isDarkChat
                            ? activeDarkTheme.buttonAccent.primaryBtnClass
                            : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                        }`}
                      >
                        {isGeneratingAiPersona ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>جاري التوليد...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" />
                            <span>توليد تلقائي</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Quick Preset Prompts */}
                    <div className="flex items-center gap-1.5 flex-wrap pt-1">
                      <span className={`text-xs font-semibold ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>أمثلة سريعة:</span>
                      {[
                        "طفلة عمرها 15 طالبة مدرسة",
                        "رئيس شركة تقنية كبرى",
                        "طبيبة أسنان مرحة ببرلين",
                        "بائع خبز فرنسي لطيف",
                        "مرشد سياحي في دبي"
                      ].map((promptEx) => (
                        <button
                          key={promptEx}
                          type="button"
                          onClick={() => {
                            setAiPersonaPrompt(promptEx);
                          }}
                          className={`text-xs font-medium px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                            isDarkChat
                              ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass} ${activeDarkTheme.surface.cardBorder}`
                              : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
                          }`}
                        >
                          + {promptEx}
                        </button>
                      ))}
                    </div>

                    {aiPersonaError && (
                      <div className={`p-2.5 rounded-xl border text-xs font-semibold ${
                        isDarkChat
                          ? "bg-rose-950/50 border-rose-500/30 text-rose-300"
                          : "bg-rose-50 border-rose-200 text-rose-800"
                      }`}>
                        {aiPersonaError}
                      </div>
                    )}

                    {aiPersonaSuccess && (
                      <div className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 flex-wrap animate-fade-in ${
                        isDarkChat
                          ? "bg-emerald-950/50 border-emerald-500/30 text-emerald-200"
                          : "bg-emerald-50 border-emerald-200 text-emerald-900"
                      }`}>
                        <span>{aiPersonaSuccess}</span>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingPersona) handleSavePersona(editingPersona);
                          }}
                          className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold px-3.5 py-1.5 rounded-lg transition-all cursor-pointer text-xs shrink-0"
                        >
                          حفظ الشخصية فوراً
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Multi-source Avatar Selector (DuckDuckGo, Image Link, Emojis) */}
                  <div className={`space-y-2.5 p-3.5 sm:p-4 rounded-2xl border ${
                    isDarkChat
                      ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardBorder}`
                      : "bg-slate-50 border-slate-200"
                  }`}>
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <label className={`text-xs font-bold ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"}`}>
                        صورة أو رمز الشخصية:
                      </label>
                      <div className={`flex items-center gap-1 p-1 rounded-xl border text-xs font-semibold ${
                        isDarkChat
                          ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                          : "bg-white border-slate-200"
                      }`}>
                        <button
                          type="button"
                          onClick={() => {
                            setAvatarTab("duckduckgo");
                            if (ddgResults.length === 0) {
                              const q = `${editingPersona.name || ""} ${editingPersona.job || "portrait avatar"}`.trim();
                              setDdgSearchQuery(q);
                              handleSearchDdgImages(q);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                            avatarTab === "duckduckgo"
                              ? isDarkChat
                                ? activeDarkTheme.buttonAccent.primaryBtnClass
                                : "bg-[#004ac6] text-white"
                              : isDarkChat
                                ? "text-slate-400 hover:text-white"
                                : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <Search className="w-3 h-3" />
                          <span>بحث صور</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setAvatarTab("link")}
                          className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                            avatarTab === "link"
                              ? isDarkChat
                                ? activeDarkTheme.buttonAccent.primaryBtnClass
                                : "bg-[#004ac6] text-white"
                              : isDarkChat
                                ? "text-slate-400 hover:text-white"
                                : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <Link2 className="w-3 h-3" />
                          <span>رابط صورة (URL)</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setAvatarTab("emoji")}
                          className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1 ${
                            avatarTab === "emoji"
                              ? isDarkChat
                                ? activeDarkTheme.buttonAccent.primaryBtnClass
                                : "bg-[#004ac6] text-white"
                              : isDarkChat
                                ? "text-slate-400 hover:text-white"
                                : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <span>🎭 إيموجي</span>
                        </button>
                      </div>
                    </div>

                    {/* Current Avatar Live Preview Badge */}
                    <div className={`flex items-center gap-3 p-2.5 rounded-xl border shadow-2xs ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                        : "bg-white border-slate-200/90"
                    }`}>
                      <span className={`text-xs font-extrabold shrink-0 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>المعاينة الحالية:</span>
                      <PersonaAvatarDisplay avatar={editingPersona.avatar} name={editingPersona.name} sizeClass="w-10 h-10 text-xl" />
                      <div className="text-xs">
                        <span className={`font-bold ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>{editingPersona.name || "اسم الشخصية"}</span>
                        {editingPersona.avatar?.startsWith("http") ? (
                          <span className={`block text-[10px] font-bold ${isDarkChat ? "text-emerald-400" : "text-emerald-600"}`}>صورة بورتريه حقيقية</span>
                        ) : (
                          <span className={`block text-[10px] font-bold ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`}>أيقونة تعبيرية</span>
                        )}
                      </div>
                    </div>

                    {/* TAB 1: DUCKDUCKGO IMAGE SEARCH */}
                    {avatarTab === "duckduckgo" && (
                      <div className="space-y-2.5 animate-fade-in pt-1">
                        <div className="flex items-center gap-2">
                          <div className="relative flex-1">
                            <input
                              type="text"
                              value={ddgSearchQuery}
                              onChange={(e) => setDdgSearchQuery(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleSearchDdgImages();
                                }
                              }}
                              placeholder="اكتب كلمة بحث بصرية (مثال: teacher portrait, barista female...)"
                              className={`w-full font-bold text-xs p-2.5 pr-8 rounded-xl border focus:outline-none ${
                                isDarkChat
                                  ? `bg-[#12161F] text-slate-100 placeholder:text-slate-500 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass}`
                                  : "bg-white text-slate-900 border-slate-300 focus:border-[#004ac6] focus:ring-2 focus:ring-blue-500/20"
                              }`}
                            />
                            <Search className="w-4 h-4 text-slate-400 absolute right-2.5 top-3" />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSearchDdgImages()}
                            disabled={ddgLoading}
                            className={`px-4 py-2.5 font-extrabold text-xs rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                              isDarkChat
                                ? activeDarkTheme.buttonAccent.primaryBtnClass
                                : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                            }`}
                          >
                            {ddgLoading ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Search className="w-4 h-4" />
                            )}
                            <span>بحث صور</span>
                          </button>
                        </div>

                        {/* Quick preset query chips */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[10px] font-bold ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>مقترحات سريعة:</span>
                          {["female teacher portrait", "male doctor portrait", "barista woman", "tour guide portrait", "young student portrait"].map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => {
                                setDdgSearchQuery(q);
                                handleSearchDdgImages(q);
                              }}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border cursor-pointer transition-colors ${
                                isDarkChat
                                  ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.buttonAccent.accentTextClass} ${activeDarkTheme.surface.cardBorder}`
                                  : "bg-white hover:bg-blue-50 text-[#004ac6] border-blue-200"
                              }`}
                            >
                              + {q}
                            </button>
                          ))}
                        </div>

                        {/* Image Results Grid */}
                        {ddgLoading ? (
                          <div className={`p-8 text-center rounded-xl border space-y-2 ${
                            isDarkChat
                              ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                              : "bg-white border-slate-200"
                          }`}>
                            <Loader2 className={`w-6 h-6 animate-spin mx-auto ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                            <p className={`text-xs font-bold ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>جاري جلب صور البورتريه...</p>
                          </div>
                        ) : ddgResults.length > 0 ? (
                          <div className={`grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-48 overflow-y-auto p-1.5 rounded-xl border custom-scrollbar ${
                            isDarkChat
                              ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                              : "bg-white border-slate-200"
                          }`}>
                            {ddgResults.map((item, idx) => {
                              const isSelected = editingPersona.avatar === item.image;
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setEditingPersona({ ...editingPersona, avatar: item.image })}
                                  className={`relative aspect-square rounded-xl overflow-hidden border-2 transition-all cursor-pointer group ${
                                    isSelected
                                      ? isDarkChat
                                        ? `${activeDarkTheme.buttonAccent.accentBorderClass} scale-95`
                                        : "border-[#004ac6] ring-2 ring-blue-500/30 scale-95"
                                      : isDarkChat
                                        ? "border-white/10 hover:border-white/30 hover:scale-102"
                                        : "border-slate-200 hover:border-blue-400 hover:scale-102"
                                  }`}
                                  title={item.title}
                                >
                                  <img
                                    src={item.thumbnail || item.image}
                                    alt={item.title}
                                    className="w-full h-full object-cover"
                                    onError={(e) => {
                                      e.currentTarget.src = "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80";
                                    }}
                                  />
                                  {isSelected && (
                                    <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                                      <CheckCircle2 className="w-6 h-6 text-white drop-shadow-md" />
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className={`p-4 text-center rounded-xl border text-xs font-bold ${
                            isDarkChat
                              ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.surface.mutedText}`
                              : "bg-white border-slate-200 text-slate-500"
                          }`}>
                            انقر على "بحث صور" لعرض واستعراض صور شخصية حقيقية
                          </div>
                        )}
                      </div>
                    )}

                    {/* TAB 2: DIRECT IMAGE URL */}
                    {avatarTab === "link" && (
                      <div className="space-y-2 animate-fade-in pt-1">
                        <label className={`block text-xs font-bold ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>أدخل رابط الصورة المباشر (Direct Image URL):</label>
                        <input
                          type="url"
                          value={editingPersona.avatar?.startsWith("http") ? editingPersona.avatar : ""}
                          onChange={(e) => setEditingPersona({ ...editingPersona, avatar: e.target.value })}
                          placeholder="مثال: https://images.unsplash.com/photo-1534528741775-53994a69daeb..."
                          className={`w-full font-bold text-xs p-3 rounded-xl border focus:outline-none ${
                            isDarkChat
                              ? `bg-[#12161F] text-slate-100 placeholder:text-slate-500 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass}`
                              : "bg-white text-slate-900 border-slate-300 focus:border-[#004ac6] focus:ring-2 focus:ring-blue-500/20"
                          }`}
                        />
                        <p className={`text-[10px] font-medium ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          يمكنك إدخال أي رابط صورة من الإنترنت وسيتم اعتمادها كصورة شخصية حقيقية.
                        </p>
                      </div>
                    )}

                    {/* TAB 3: EMOJIS */}
                    {avatarTab === "emoji" && (
                      <div className="space-y-2 animate-fade-in pt-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {["🧑‍🏫", "👩‍⚕️", "👨‍🍳", "☕", "✈️", "🎨", "💼", "🏋️", "👩‍💻", "🎓", "🥖", "🕵️", "🎭", "👨‍🔬", "👱‍♀️", "👨‍💼"].map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => setEditingPersona({ ...editingPersona, avatar: emoji })}
                              className={`w-10 h-10 rounded-xl text-xl flex items-center justify-center transition-all cursor-pointer border ${
                                editingPersona.avatar === emoji
                                  ? isDarkChat
                                    ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass} scale-105`
                                    : "bg-blue-50 border-[#004ac6] ring-2 ring-blue-500/20 scale-105"
                                  : isDarkChat
                                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder}`
                                    : "bg-white hover:bg-blue-50 border-slate-200"
                              }`}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <span className={`text-xs font-bold shrink-0 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>أو اكتب رمز إيموجي مخصص:</span>
                          <input
                            type="text"
                            value={editingPersona.avatar || ""}
                            onChange={(e) => setEditingPersona({ ...editingPersona, avatar: e.target.value })}
                            placeholder="مثال: 👩‍🚀"
                            className={`w-24 font-black text-center text-lg p-2 rounded-xl border focus:outline-none ${
                              isDarkChat
                                ? `bg-[#12161F] text-slate-100 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass}`
                                : "bg-white text-slate-900 border-slate-300 focus:border-[#004ac6]"
                            }`}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                    <div>
                      <label className={`block text-xs font-bold mb-1 ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>اسم الشخصية <span className="text-rose-500">*</span>:</label>
                      <input
                        type="text"
                        value={safeStr(editingPersona.name)}
                        onChange={(e) => setEditingPersona({ ...editingPersona, name: e.target.value })}
                        placeholder="مثال: إيلي / Ellie"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={`block text-xs font-bold mb-1 ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>المهنة / الوظيفة:</label>
                      <input
                        type="text"
                        value={safeStr(editingPersona.job)}
                        onChange={(e) => setEditingPersona({ ...editingPersona, job: e.target.value })}
                        placeholder="مثال: بائعة في سوبرماركت"
                        className={inputClass}
                      />
                      <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                        <span className={`text-[10px] font-bold ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-400"}`}>نماذج سريعة:</span>
                        {["بائع سوبرماركت", "مستقبل فنادق", "طبيب عيادة", "مرشد سياحي", "صديق مقرب"].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setEditingPersona({ ...editingPersona, job: preset })}
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border cursor-pointer transition-colors ${
                              isDarkChat
                                ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentTextClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                                : "bg-blue-50 hover:bg-blue-100 text-[#004ac6] border-blue-200"
                            }`}
                          >
                            + {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className={`block text-xs font-bold mb-1 ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>العمر:</label>
                      <input
                        type="text"
                        value={safeStr(editingPersona.age)}
                        onChange={(e) => setEditingPersona({ ...editingPersona, age: e.target.value })}
                        placeholder="مثال: 24 سنة"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className={`block text-xs font-bold mb-1 ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>الأصل / المدينة والبلد:</label>
                      <input
                        type="text"
                        value={safeStr(editingPersona.origin)}
                        onChange={(e) => setEditingPersona({ ...editingPersona, origin: e.target.value })}
                        placeholder="مثال: برلين، ألمانيا"
                        className={inputClass}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className={`block text-xs font-bold mb-1 ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>صلة القرابة / العلاقة بالمستخدم (اختياري):</label>
                      <input
                        type="text"
                        value={safeStr(editingPersona.relationship)}
                        onChange={(e) => setEditingPersona({ ...editingPersona, relationship: e.target.value })}
                        placeholder="مثال: اتركه فارغاً إذا لا توجد صلة (طبيب، بائع...) أو اكتب: صديقة ألمانية، جارك في البناية..."
                        className={inputClass}
                      />
                      <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                        <span className={`text-[10px] font-bold ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-400"}`}>خيارات سريعة:</span>
                        {["فارغة (لا توجد صلة / رسمية)", "صديقة ألمانية", "أختك الصغرى", "جارك في البناية", "زميل عمل"].map((relPreset) => (
                          <button
                            key={relPreset}
                            type="button"
                            onClick={() =>
                              setEditingPersona({
                                ...editingPersona,
                                relationship: relPreset.startsWith("فارغة") ? "" : relPreset
                              })
                            }
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border cursor-pointer transition-colors ${
                              isDarkChat
                                ? "bg-amber-950/40 hover:bg-amber-900/50 text-amber-200 border-amber-500/30"
                                : "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200"
                            }`}
                          >
                            + {relPreset}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className={`block text-xs font-bold mb-1 ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>الأسلوب ونبرة الكلام:</label>
                    <input
                      type="text"
                      value={safeStr(editingPersona.toneStyle)}
                      onChange={(e) => setEditingPersona({ ...editingPersona, toneStyle: e.target.value })}
                      placeholder="مثال: عفوية، ودودة، سريعة، لغة يومية عملية"
                      className={inputClass}
                    />
                    <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                      <span className={`text-[10px] font-bold ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-400"}`}>نماذج نبرة:</span>
                      {["ودود ومرح", "رسمي واحترافي", "عفوي وسريع", "مرح وفكاهي"].map((tone) => (
                        <button
                          key={tone}
                          type="button"
                          onClick={() => setEditingPersona({ ...editingPersona, toneStyle: tone })}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border cursor-pointer transition-colors ${
                            isDarkChat
                              ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass} ${activeDarkTheme.surface.cardBorder}`
                              : "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200"
                          }`}
                        >
                          + {tone}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className={`block text-xs font-bold mb-1 ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>اهتمامات وخلفية موضوعات الشخصية:</label>
                    <textarea
                      rows={2.5}
                      value={safeStr(editingPersona.backgroundTopics)}
                      onChange={(e) => setEditingPersona({ ...editingPersona, backgroundTopics: e.target.value })}
                      placeholder="مثال: تعرف كل منتجات المحل، تحب مساعدة الزبائن، تناقش العروض والمخبوزات الطازجة..."
                      className={`w-full font-medium text-xs sm:text-sm p-3 rounded-xl border resize-none focus:outline-none ${
                        isDarkChat
                          ? `bg-[#12161F] text-slate-100 placeholder:text-slate-500 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass}`
                          : "bg-white text-slate-900 placeholder:text-slate-400 border-slate-200 focus:border-[#004ac6] focus:ring-2 focus:ring-blue-500/20 shadow-2xs"
                      }`}
                    />
                  </div>

                  {/* Dedicated Voice Selector & Preview for Persona */}
                  <div className={`p-3.5 rounded-2xl border space-y-2 ${
                    isDarkChat
                      ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardBorder}`
                      : "bg-slate-50 border-slate-200"
                  }`}>
                    <label className={`text-xs font-bold flex items-center gap-1.5 ${
                      isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-800"
                    }`}>
                      <Volume2 className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>صوت الشخصية المخصص المرتبط بها:</span>
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <select
                          value={editingPersona.voiceURI || ""}
                          onChange={(e) => setEditingPersona({ ...editingPersona, voiceURI: e.target.value || undefined })}
                          className={`w-full appearance-none font-semibold text-xs p-2.5 pl-8 rounded-xl border focus:outline-none cursor-pointer ${
                            isDarkChat
                              ? `bg-[#12161F] text-slate-100 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass} [color-scheme:dark]`
                              : "bg-white hover:bg-slate-50 text-slate-800 border-slate-200 focus:border-[#004ac6] focus:ring-2 focus:ring-blue-500/20"
                          }`}
                        >
                          {renderPersonaVoiceSelectOptions(effectiveEditingVoice, personaModalLang)}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          handleTogglePersonaVoicePreview(
                            editingPersona,
                            personaModalLang,
                            effectiveEditingVoice || undefined
                          )
                        }
                        className={`px-3.5 py-2.5 rounded-xl border font-bold text-xs flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer active:scale-95 ${
                          isPreviewingEditorVoice
                            ? isDarkChat
                              ? activeDarkTheme.buttonAccent.primaryBtnClass
                              : "bg-[#004ac6] text-white border-[#004ac6]"
                            : isDarkChat
                              ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.buttonAccent.accentTextClass} ${activeDarkTheme.surface.cardBorder}`
                              : "bg-white hover:bg-blue-50 text-[#004ac6] border-blue-200"
                        }`}
                        title={isPreviewingEditorVoice ? "إيقاف الصوت" : "تجربة صوت الشخصية"}
                      >
                        <Volume2 className={`w-3.5 h-3.5 ${isPreviewingEditorVoice ? "animate-pulse" : ""}`} />
                        <span>{isPreviewingEditorVoice ? "إيقاف" : "تجربة"}</span>
                      </button>
                    </div>
                  </div>

                  <div className={`flex items-center justify-between gap-3 pt-3 border-t ${
                    isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"
                  }`}>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPersona(null);
                        setIsNewPersona(false);
                      }}
                      className={`px-4 py-2.5 font-bold text-xs rounded-xl transition-all cursor-pointer border ${
                        isDarkChat
                          ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass} ${activeDarkTheme.surface.cardBorder}`
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700 border-transparent"
                      }`}
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSavePersona(editingPersona)}
                      disabled={!safeStr(editingPersona.name)}
                      className={`px-6 py-2.5 active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                        isDarkChat
                          ? activeDarkTheme.buttonAccent.primaryBtnClass
                          : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                      }`}
                    >
                      <span>حفظ واعتماد الشخصية</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* VIEW 2: PERSONAS GALLERY GRID */
                <div className="space-y-3">
                  <div className={`flex justify-between items-center p-3 rounded-2xl border flex-wrap gap-2 ${
                    isDarkChat
                      ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                      : "bg-slate-100 border-slate-200"
                  }`}>
                    <span className={`text-xs font-bold ${isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-700"}`}>اختر إحدى الشخصيات أو خصّص صوتها ومواصفاتها:</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPersona({
                            name: "",
                            avatar: "🧑‍🏫",
                            job: "",
                            age: "",
                            origin: "",
                            relationship: "",
                            toneStyle: "",
                            backgroundTopics: ""
                          });
                          setIsNewPersona(true);
                        }}
                        className={`px-3 py-1.5 border font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer transition-all ${
                          isDarkChat
                            ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.headingBold.h1Class} ${activeDarkTheme.surface.cardBorder}`
                            : "bg-white hover:bg-slate-50 text-slate-800 border-slate-300"
                        }`}
                      >
                        <Sparkles className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                        <span>توليد بالذكاء</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingPersona({
                            name: "",
                            avatar: "🧑‍🏫",
                            job: "",
                            age: "25 سنة",
                            origin: "",
                            relationship: "",
                            toneStyle: "ودود ومرح",
                            backgroundTopics: ""
                          });
                          setIsNewPersona(true);
                        }}
                        className={`px-3 py-1.5 font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer transition-colors ${
                          isDarkChat
                            ? activeDarkTheme.buttonAccent.primaryBtnClass
                            : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                        }`}
                      >
                        <Plus className="w-4 h-4" />
                        <span>شخصية جديدة</span>
                      </button>
                    </div>
                  </div>

                  {/* Persona Cards Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {personas.map((p) => {
                      const isActive = p.id === activePersonaId;
                      const effectiveCardVoice = resolvePersonaVoice(p);
                      const isPreviewingCard =
                        activeSpeakingInfo?.personaId === p.id && !activeSpeakingInfo?.msgId;
                      return (
                        <div
                          key={p.id}
                          className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 relative ${
                            isActive
                              ? isDarkChat
                                ? `${activeDarkTheme.buttonAccent.accentSoftCardClass} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                                : "bg-blue-50/50 border-[#004ac6] ring-1 ring-blue-500/20"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                                : "bg-white hover:bg-slate-50 border-slate-200"
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-3">
                                <PersonaAvatarDisplay avatar={p.avatar} name={p.name} sizeClass="w-12 h-12 text-2xl" />
                                <div>
                                  <h4 className={`font-bold text-sm sm:text-base flex items-center gap-1.5 ${
                                    isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                                  }`}>
                                    <span>{p.name}</span>
                                    {isActive && (
                                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                                        isDarkChat
                                          ? "text-emerald-300 bg-emerald-950/60 border border-emerald-500/30"
                                          : "text-emerald-700 bg-emerald-100"
                                      }`}>النشط</span>
                                    )}
                                  </h4>
                                  <p className={`text-xs font-medium mt-0.5 ${
                                    isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-600"
                                  }`}>{p.job}</p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingPersona(p);
                                    setIsNewPersona(false);
                                  }}
                                  className={`p-2 rounded-xl cursor-pointer transition-colors ${
                                    isDarkChat
                                      ? "hover:bg-white/10 text-slate-400 hover:text-white"
                                      : "hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                                  }`}
                                  title="تعديل الشخصية وصوتها"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                {personas.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePersona(p.id)}
                                    className={`p-2 rounded-xl cursor-pointer transition-colors ${
                                      isDarkChat
                                        ? "hover:bg-rose-950/60 text-rose-400"
                                        : "hover:bg-rose-50 text-rose-600"
                                    }`}
                                    title="حذف الشخصية"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className={`text-xs font-normal space-y-1.5 pt-2 border-t ${
                              isDarkChat
                                ? `${activeDarkTheme.surface.subtleBorder} ${activeDarkTheme.surface.mutedText}`
                                : "border-slate-100 text-slate-600"
                            }`}>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`px-2 py-0.5 rounded-lg text-xs font-medium ${
                                  isDarkChat
                                    ? `${activeDarkTheme.surface.drawerBg} text-slate-300`
                                    : "bg-slate-100 text-slate-700"
                                }`}>
                                  {p.origin || "غير محدد"} • {p.age || "25 سنة"}
                                </span>
                                {p.relationship && (
                                  <span className={`px-2 py-0.5 rounded-lg text-xs font-medium ${
                                    isDarkChat
                                      ? "bg-amber-950/50 text-amber-200 border border-amber-500/20"
                                      : "bg-amber-50 text-amber-900"
                                  }`}>
                                    {p.relationship}
                                  </span>
                                )}
                                <span className={`px-2 py-0.5 rounded-lg text-xs font-medium ${
                                  isDarkChat
                                    ? `${activeDarkTheme.surface.drawerBg} text-slate-300`
                                    : "bg-slate-100 text-slate-700"
                                }`}>
                                  {p.toneStyle || "ودود"}
                                </span>
                              </div>
                              {p.backgroundTopics && (
                                <div className="text-xs leading-relaxed pt-0.5">
                                  <strong className={isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-800 font-semibold"}>المواضيع:</strong> {p.backgroundTopics}
                                </div>
                              )}
                            </div>

                            {/* Quick Dedicated Voice Selector + Live Preview per Gallery Card */}
                            <div className={`flex items-center gap-1.5 pt-2 border-t ${
                              isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"
                            }`}>
                              <Volume2 className={`w-3.5 h-3.5 shrink-0 ${
                                isPreviewingCard
                                  ? isDarkChat
                                    ? `${activeDarkTheme.buttonAccent.accentTextClass} animate-pulse`
                                    : "text-[#004ac6] animate-pulse"
                                  : isDarkChat
                                    ? "text-slate-400"
                                    : "text-slate-400"
                              }`} />
                              <select
                                value={p.voiceURI || ""}
                                onChange={(e) => handleUpdatePersonaVoiceInSession(p.id, e.target.value)}
                                className={`flex-1 min-w-0 text-[11px] font-medium px-2 py-1 rounded-lg border focus:outline-none cursor-pointer ${
                                  isDarkChat
                                    ? `bg-[#12161F] text-slate-100 ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.buttonAccent.accentFocusBorderClass} [color-scheme:dark]`
                                    : "bg-slate-50 text-slate-800 border-slate-200 focus:border-[#004ac6]"
                                }`}
                                title="تغيير صوت هذه الشخصية"
                              >
                                {renderPersonaVoiceSelectOptions(effectiveCardVoice, personaModalLang)}
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  handleTogglePersonaVoicePreview(p, personaModalLang, effectiveCardVoice || undefined)
                                }
                                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors shrink-0 ${
                                  isPreviewingCard
                                    ? isDarkChat
                                      ? activeDarkTheme.buttonAccent.primaryBtnClass
                                      : "bg-[#004ac6] text-white border-[#004ac6]"
                                    : isDarkChat
                                      ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.buttonAccent.accentTextClass} ${activeDarkTheme.surface.cardBorder}`
                                      : "bg-blue-50 hover:bg-blue-100 text-[#004ac6] border-blue-200/70"
                                }`}
                                title={isPreviewingCard ? "إيقاف الصوت" : "تجربة صوت الشخصية"}
                              >
                                {isPreviewingCard ? "إيقاف" : "تجربة"}
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              handleSelectPersonaForSession(p.id);
                              setShowPersonaModal(false);
                            }}
                            className={`w-full py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-98 ${
                              isActive
                                ? isDarkChat
                                  ? activeDarkTheme.buttonAccent.primaryBtnClass
                                  : "bg-[#004ac6] text-white"
                                : isDarkChat
                                  ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass} border ${activeDarkTheme.surface.cardBorder}`
                                  : "bg-slate-100 hover:bg-slate-200 text-slate-800"
                            }`}
                          >
                            {isActive ? (
                              <>
                                <CheckCircle2 className="w-4 h-4 text-white" />
                                <span>الشخصية النشطة حالياً</span>
                              </>
                            ) : (
                              <span>اختيار للمحادثة</span>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className={`p-3.5 sm:p-4 border-t flex justify-between items-center shrink-0 flex-wrap gap-2 ${
              isDarkChat
                ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.subtleBorder}`
                : "bg-slate-50 border-slate-200"
            }`}>
              {confirmResetPersonas ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPersonas(DEFAULT_PERSONAS);
                      setActivePersonaId(DEFAULT_PERSONAS[0].id);
                      setConfirmResetPersonas(false);
                    }}
                    className="text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 px-3 py-1.5 rounded-xl transition-colors cursor-pointer"
                  >
                    تأكيد استعادة الافتراضية
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetPersonas(false)}
                    className={`text-xs font-semibold px-2.5 py-1.5 rounded-xl border cursor-pointer ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.bodyText.bodyClass} ${activeDarkTheme.surface.cardBorder}`
                        : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    إلغاء
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmResetPersonas(true)}
                  className={`text-xs font-semibold cursor-pointer flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-colors ${
                    isDarkChat
                      ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.bodyText.bodyClass} ${activeDarkTheme.surface.cardBorder}`
                      : "text-slate-600 hover:text-slate-900 bg-white border-slate-200"
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>استعادة الشخصيات الافتراضية</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowPersonaModal(false);
                  setConfirmResetPersonas(false);
                }}
                className={`px-5 sm:px-6 py-2.5 font-bold text-xs sm:text-sm rounded-xl cursor-pointer active:scale-95 transition-all ${
                  isDarkChat
                    ? activeDarkTheme.buttonAccent.primaryBtnClass
                    : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                }`}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
        );
      })()}

      {/* GLOBAL USER CORRECTION MODAL POPUP (SIMPLIFIED & THEME-SYNCED) */}
      {activeCorrectionModalData && (() => {
        const { corr, msgId, userText: modalUserText, targetLanguage: modalLang } = activeCorrectionModalData;
        const messageInSession = activeSession?.messages.find((m) => m.id === msgId);
        const originalUserText = modalUserText || messageInSession?.text || "";
        const isModalArabic = modalLang === "Arabic";

        const scoreBadgeClass =
          corr.score >= 85
            ? isDarkChat
              ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
              : "bg-emerald-50 text-emerald-700 border-emerald-200"
            : corr.score >= 65
              ? isDarkChat
                ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                : "bg-amber-50 text-amber-700 border-amber-200"
              : isDarkChat
                ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                : "bg-rose-50 text-rose-700 border-rose-200";

        return (
          <div
            className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
              isDarkChat ? "bg-black/65" : "bg-slate-900/45"
            }`}
            onClick={() => setActiveCorrectionModalData(null)}
            dir="rtl"
          >
            <div
              className={`w-full sm:max-w-lg max-h-[calc(var(--app-vh)*88)] rounded-t-3xl sm:rounded-3xl p-4 sm:p-5 shadow-2xl border flex flex-col text-right font-['IBM_Plex_Sans_Arabic','Tajawal',system-ui,sans-serif] animate-slide-up overflow-hidden ${
                isDarkChat
                  ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder} ${activeDarkTheme.bodyText.bodyClass}`
                  : "bg-white border-slate-200/90 text-slate-900"
              }`}
              onClick={(e) => e.stopPropagation()}
              dir="rtl"
            >
              {/* Minimal Modal Header: Title + Score + Close */}
              <div
                className={`flex items-center justify-between gap-3 pb-3.5 border-b shrink-0 ${
                  isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <h3 className={`font-bold text-base truncate ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                    تحليل وتصحيح الجملة
                  </h3>
                  {corr.score !== undefined && (
                    <span
                      dir="ltr"
                      className={`px-2.5 py-0.5 rounded-full border text-xs font-bold tabular-nums shrink-0 ${scoreBadgeClass}`}
                    >
                      {corr.score} / 100
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveCorrectionModalData(null)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                    isDarkChat
                      ? `${activeDarkTheme.surface.mutedText} hover:text-white hover:bg-white/[0.08]`
                      : "text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                  }`}
                  title="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Simplified Scrollable Content */}
              <div className="flex-1 overflow-y-auto no-scrollbar space-y-3 py-3.5 text-sm">
                {(() => {
                  const hasModalCorrections = Boolean(corr.hasErrors && corr.corrections && corr.corrections.length > 0);
                  const origTrimmed = (originalUserText || "").trim();
                  const corrTrimmed = (corr.correctedText || "").trim();
                  const isModalErrorFree =
                    !hasModalCorrections &&
                    !corr.hasErrors &&
                    (!corrTrimmed || !origTrimmed || origTrimmed.toLowerCase() === corrTrimmed.toLowerCase());
                  const displayCurrentText = originalUserText || corr.correctedText;

                  return (
                    <>
                      {/* 1. الرسالة الحالية (مع شارة صحيحة مباشرة عند عدم وجود أخطاء) */}
                      {displayCurrentText && (
                        <div
                          className={`p-3.5 rounded-2xl border space-y-1.5 ${
                            isModalErrorFree
                              ? isDarkChat
                                ? "bg-emerald-500/[0.07] border-emerald-500/25"
                                : "bg-emerald-50/70 border-emerald-200/80"
                              : isDarkChat
                                ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                                : "bg-slate-50/85 border-slate-200/80"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`text-[11.5px] font-semibold ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                                الرسالة الحالية
                              </span>
                              {isModalErrorFree && (
                                <span className={`inline-flex items-center gap-1 text-[11.5px] font-bold ${isDarkChat ? "text-emerald-400" : "text-emerald-700"}`}>
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>صحيحة</span>
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSpeakText(displayCurrentText, modalLang)}
                                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-500 hover:text-[#004ac6] hover:bg-slate-200/60"
                                }`}
                                title="استماع"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyText(displayCurrentText, msgId + "_orig_text")}
                                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                  isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-500 hover:text-[#004ac6] hover:bg-slate-200/60"
                                }`}
                                title="نسخ"
                              >
                                {copiedId === msgId + "_orig_text" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </div>
                          <p
                            className={`font-medium text-[15px] leading-relaxed select-text ${isModalArabic ? "text-right" : "text-left"} ${
                              isDarkChat ? activeDarkTheme.bodyText.bodyClass : "text-slate-800"
                            }`}
                            dir={isModalArabic ? "rtl" : "ltr"}
                          >
                            {displayCurrentText}
                          </p>
                        </div>
                      )}

                      {/* 2. المصححة (تظهر فقط عند وجود أخطاء أو اختلاف في الصياغة) */}
                      {!isModalErrorFree && corr.correctedText && (
                        <div
                          className={`p-3.5 rounded-2xl border space-y-1.5 ${
                            isDarkChat
                              ? "bg-emerald-500/[0.07] border-emerald-500/25"
                              : "bg-emerald-50/70 border-emerald-200/80"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-[11.5px] font-semibold flex items-center gap-1.5 ${isDarkChat ? "text-emerald-400" : "text-emerald-700"}`}>
                              <CheckCheck className="w-3.5 h-3.5" />
                              <span>المصححة</span>
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSpeakText(corr.correctedText, modalLang)}
                                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                  isDarkChat ? "text-emerald-300/80 hover:text-white hover:bg-white/[0.06]" : "text-emerald-700 hover:bg-emerald-100/70"
                                }`}
                                title="استماع"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCopyText(corr.correctedText, msgId + "_corr_text")}
                                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                  isDarkChat ? "text-emerald-300/80 hover:text-white hover:bg-white/[0.06]" : "text-emerald-700 hover:bg-emerald-100/70"
                                }`}
                                title="نسخ"
                              >
                                {copiedId === msgId + "_corr_text" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          </div>
                          <p
                            className={`font-semibold text-[15.5px] leading-relaxed select-text ${isModalArabic ? "text-right" : "text-left"} ${
                              isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                            }`}
                            dir={isModalArabic ? "rtl" : "ltr"}
                          >
                            {corr.correctedText}
                          </p>
                        </div>
                      )}

                      {/* 3. تفاصيل التصحيح (قراءة مريحة: الغلط ➔ الصح + الملاحظة) */}
                      {hasModalCorrections && (
                        <div className="space-y-2">
                          <span className={`text-xs font-bold block px-0.5 ${isDarkChat ? activeDarkTheme.subAccent.h3Class : "text-slate-700"}`}>
                            تفاصيل التصحيح
                          </span>
                          <div className="space-y-2">
                            {corr.corrections.map((item, idx) => (
                              <div
                                key={idx}
                                className={`p-3 rounded-2xl border space-y-2 ${
                                  isDarkChat
                                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                                    : "bg-slate-50/85 border-slate-200/80"
                                }`}
                              >
                                <div
                                  className="flex items-center gap-2 flex-wrap text-[13.5px]"
                                  dir={isModalArabic ? "rtl" : "ltr"}
                                >
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-lg line-through font-medium select-text ${
                                      isDarkChat
                                        ? "bg-rose-500/15 text-rose-300 decoration-rose-400/80"
                                        : "bg-rose-50 text-rose-700 decoration-rose-400"
                                    }`}
                                  >
                                    {item.originalSegment}
                                  </span>
                                  <span className={isDarkChat ? "text-slate-500 text-xs" : "text-slate-400 text-xs"}>➔</span>
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-lg font-semibold select-text ${
                                      isDarkChat
                                        ? "bg-emerald-500/15 text-emerald-300"
                                        : "bg-emerald-50 text-emerald-800"
                                    }`}
                                  >
                                    {item.correctedSegment}
                                  </span>
                                </div>

                                {item.reasonAr && (
                                  <p
                                    className={`text-[12.5px] leading-relaxed ${
                                      isDarkChat ? activeDarkTheme.bodyText.secondaryClass : "text-slate-600"
                                    }`}
                                  >
                                    {item.reasonAr}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}

                {/* 4. صياغة المتحدث الأصلي */}
                {corr.nativeVersion && (
                  <div
                    className={`p-3.5 rounded-2xl border space-y-1.5 ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`
                        : "bg-slate-50/85 border-slate-200/80"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11.5px] font-semibold ${isDarkChat ? activeDarkTheme.subAccent.h3Class : "text-[#004ac6]"}`}>
                        صياغة المتحدث الأصلي
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSpeakText(corr.nativeVersion!, modalLang)}
                          className={`p-1 rounded-lg transition-colors cursor-pointer ${
                            isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-500 hover:text-[#004ac6] hover:bg-slate-200/60"
                          }`}
                          title="استماع"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(corr.nativeVersion!, msgId + "_nat_text")}
                          className={`p-1 rounded-lg transition-colors cursor-pointer ${
                            isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-500 hover:text-[#004ac6] hover:bg-slate-200/60"
                          }`}
                          title="نسخ"
                        >
                          {copiedId === msgId + "_nat_text" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                    <p
                      className={`font-medium text-[15px] leading-relaxed select-text ${isModalArabic ? "text-right" : "text-left"} ${
                        isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                      }`}
                      dir={isModalArabic ? "rtl" : "ltr"}
                    >
                      {corr.nativeVersion}
                    </p>
                  </div>
                )}

                {/* 5. تحسين التعبير + ملاحظة تعليل مختصرة */}
                {corr.improvedExpressionText && (
                  <div
                    className={`p-3.5 rounded-2xl border space-y-1.5 ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.buttonAccent.accentBorderClass}`
                        : "bg-[#f4f8ff] border-[#dbe7fb]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[11.5px] font-semibold ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`}>
                        تحسين التعبير
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSpeakText(corr.improvedExpressionText!, modalLang)}
                          className={`p-1 rounded-lg transition-colors cursor-pointer ${
                            isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-500 hover:text-[#004ac6] hover:bg-slate-200/60"
                          }`}
                          title="استماع"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(corr.improvedExpressionText!, msgId + "_imp_text")}
                          className={`p-1 rounded-lg transition-colors cursor-pointer ${
                            isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-500 hover:text-[#004ac6] hover:bg-slate-200/60"
                          }`}
                          title="نسخ"
                        >
                          {copiedId === msgId + "_imp_text" ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>
                    <p
                      className={`font-semibold text-[15px] leading-relaxed select-text ${isModalArabic ? "text-right" : "text-left"} ${
                        isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                      }`}
                      dir={isModalArabic ? "rtl" : "ltr"}
                    >
                      {corr.improvedExpressionText}
                    </p>
                    {corr.improvedExpressionExplanationAr && (
                      <p
                        className={`text-[12.5px] leading-relaxed ${
                          isDarkChat ? activeDarkTheme.bodyText.secondaryClass : "text-slate-600"
                        }`}
                      >
                        {corr.improvedExpressionExplanationAr}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Compact Theme-Matched Footer */}
              <div
                className={`pt-3 border-t shrink-0 ${
                  isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setActiveCorrectionModalData(null)}
                  className={`w-full py-2.5 font-bold text-sm rounded-2xl transition-all cursor-pointer active:scale-[0.99] ${
                    isDarkChat
                      ? activeDarkTheme.buttonAccent.primaryBtnClass
                      : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                  }`}
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Interactive AI Sentence Chat Modal */}
      {activeChatSentenceCard && (
        <ReviewChatModal
          isOpen={!!activeChatSentenceCard}
          onClose={() => setActiveChatSentenceCard(null)}
          card={activeChatSentenceCard}
          theme={isDarkChat ? "dark" : "light"}
        />
      )}
    </div>
  );
};
