import React, { useState, useEffect, useLayoutEffect, useRef, memo } from "react";
import { createPortal } from "react-dom";
import {
  X,
  Send,
  Sparkles,
  Bot,
  Volume2,
  Copy,
  Check,
  RefreshCw,
  Sliders,
  Layers,
  Trash2,
  Loader2,
  CheckCircle2,
  MessageSquare,
  ChevronUp,
  ChevronDown,
  Image as ImageIcon,
  ZoomIn,
  Maximize2,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Eye,
  AlertCircle,
  Settings,
  Play,
  Square,
  Clock,
  Film,
  Music,
  Mic,
  Sun,
  Moon,
  Pin,
  MoreVertical,
  Palette,
  RotateCcw,
  Plus
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Flashcard, Folder, SUPERTONIC3_VOICES } from "../types";
import { speakClient } from "./Modals";
import {
  PlaybackClockState,
  createPlaybackClockState,
  beginPlaybackSeekHold,
  stepMonotonicPlaybackClock
} from "../utils/audioRecording";
import {
  TempDarkSelection,
  ResolvedDarkTheme,
  TEMP_DARK_STYLE_PRESETS,
  TEMP_DARK_SURFACE_OPTIONS,
  TEMP_DARK_USER_BUBBLE_OPTIONS,
  TEMP_DARK_BUTTON_ACCENT_OPTIONS,
  TEMP_DARK_HEADING_BOLD_OPTIONS,
  TEMP_DARK_BODY_TEXT_OPTIONS,
  TEMP_DARK_QUOTE_WORD_OPTIONS,
  TEMP_DARK_SUB_ACCENT_OPTIONS,
  TEMP_DARK_TABLE_IMAGE_OPTIONS,
  DEFAULT_TEMP_DARK_SELECTION,
  resolveDarkTheme
} from "./tempDarkChatThemes";

export interface ReviewChatMessage {
  id: string;
  role: "user" | "assistant" | "model";
  content: string;
  modelUsed?: string;
  timestamp: number;
  images?: string[];
  imageUrls?: string[];
  suggestions?: string[];
  isError?: boolean;
  retryPayload?: {
    query: string;
    includeImages?: boolean;
    forceConcise?: boolean;
    omitHistory?: boolean;
  };
}

export interface ReviewChatCardItem {
  id: string;
  frontText: string;
  backText?: string;
  translationHint?: string;
  correctArticle?: string;
  pluralText?: string;
  frontLang?: string;
  backLang?: string;
  audioUrl?: string;
  characterName?: string;
  characterGender?: "male" | "female";
  [key: string]: any;
}

export interface ReviewChatModalMediaContext {
  mediaId?: string;
  mediaTitle: string;
  originalName?: string;
  mediaType: "video" | "audio";
  duration?: number;
  cueStartTime?: number;
  cueEndTime?: number;
  onPlayMediaSegment?: (startTime: number, endTime?: number) => void;
  onStopMediaSegment?: () => void;
  getPlaybackSnapshot?: () => {
    currentTime: number;
    paused: boolean;
    seeking?: boolean;
    readyState?: number;
    playbackRate?: number;
  };
  onSeekMedia?: (time: number) => void;
  videoElementRef?: React.RefObject<HTMLVideoElement | null>;
}

export interface ReviewChatModalChallengeContext {
  isChallengeMode?: boolean;
  scenario?: string;
  grammarFocus?: string;
  cefrLevel?: string;
  vocabularyUsed?: string[];
  totalChallenges?: number;
  challengeIndex?: number;
}

export interface ReviewChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  card: Flashcard | ReviewChatCardItem;
  previousCards?: (Flashcard | ReviewChatCardItem)[];
  nextCards?: (Flashcard | ReviewChatCardItem)[];
  folderInfo?: {
    name?: string;
    description?: string;
    targetLanguage?: string;
    sourceLanguage?: string;
  };
  onPlayPronunciation?: (text: string, lang?: string, voice?: string) => void;
  mediaContext?: ReviewChatModalMediaContext;
  challengeContext?: ReviewChatModalChallengeContext;
  theme?: string;
  embedded?: boolean;
  isFreeMode?: boolean;
  showCloseButton?: boolean;
  isOverlayPanel?: boolean;
  fullscreenChatSide?: "left" | "right";
  onChangeFullscreenChatSide?: (side: "left" | "right") => void;
  onPrevSentence?: () => void;
  onNextSentence?: () => void;
  canPrevSentence?: boolean;
  canNextSentence?: boolean;
}

const AVAILABLE_MODELS = [
  // High quota models (500 RPD / lightweight)
  { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash Lite ⚡", desc: "أداء ممتاز وخفيف مع حصة يومية عالية (500 طلب/يوم)", tag: "500 RPD" },
  { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash Lite ⚡", desc: "سريع وخفيف جداً للمحادثات اليومية (500 طلب/يوم)", tag: "500 RPD" },
  
  // General & Advanced Models
  { id: "gemini-3.6-flash", name: "Gemini 3.6 Flash ⚡", desc: "أحدث وأقوى نموذج لمعالجة اللغات والشرح الدقيق (موصى به)", tag: "موصى به" },
  { id: "gemini-3.5-flash", name: "Gemini 3.5 Flash ⚡", desc: "نموذج مستقر وفائق السرعة في الردود والشروحات", tag: "مستقر" },
  { id: "groq-llama-3.3-70b", name: "Groq Llama 3.3 70B 🚀", desc: "سرعة استجابة فائقة وخارقة عبر Groq API", tag: "Groq" },
  { id: "grok-2", name: "Grok 2 🤖", desc: "نموذج تفاعلي متقدم لشرح المصطلحات والأمثلة", tag: "تفاعلي" },
  { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash ⚡", desc: "سريع وخفيف ودقيق في صياغة الجمل والتمارين", tag: "خفيف" },
  { id: "gemini-1.5-pro", name: "Gemini 1.5 Pro 💎", desc: "أعلى دقة لغوية وتحليل نحوي متعمق وشامل", tag: "تحليل عميق" }
];

const AVAILABLE_VOICES = [
  { id: "default", name: "الصوت الافتراضي (حسب البطاقة)", flag: "⚙️", desc: "يتبع الصوت الأساسي أو الثانوي المحدد للبطاقة الحالية" },
  ...SUPERTONIC3_VOICES.map((v) => ({
    id: v.voiceKey,
    name: `Supertonic 3: ${v.name} (${v.gender === "female" ? "أنثوي" : "ذكوري"})`,
    flag: "⚡",
    desc: v.description
  })),
  { id: "google", name: "Google Translate TTS", flag: "⚡", desc: "خدمة نطق سريعة ومباشرة من جوجل" },
  { id: "webspeech", name: "Web Speech API", flag: "🌐", desc: "محرك نطق المتصفح الداخلي المباشر" },
  // German Piper Voices
  { id: "de_DE-thorsten-medium", name: "🇩🇪 Thorsten (ألماني - رجالي)", flag: "🇩🇪", desc: "صوت ألماني نقي عالي الدقة والوضوح" },
  { id: "de_DE-thorsten_emotional-medium", name: "🇩🇪 Thorsten Emotional (ألماني - معبر)", flag: "🇩🇪", desc: "نبرة معبرة طبيعية للمحادثات" },
  { id: "de_DE-ramona-medium", name: "🇩🇪 Ramona (ألماني - أنثوي)", flag: "🇩🇪", desc: "صوت نسائي ألماني واضح" },
  { id: "de_DE-amany-medium", name: "🇩🇪 Amany (ألماني - أنثوي)", flag: "🇩🇪", desc: "صوت نسائي ألماني مميز" },
  { id: "de_DE-kerstin-low", name: "🇩🇪 Kerstin (ألماني - خفيف)", flag: "🇩🇪", desc: "صوت نسائي ألماني خفيف وسريع" },
  { id: "de_DE-pavoque-low", name: "🇩🇪 Pavoque (ألماني)", flag: "🇩🇪", desc: "صوت ألماني خفيف" },
  // English Piper Voices
  { id: "en_US-lessac-medium", name: "🇺🇸 Lessac (إنجليزي - أنثوي)", flag: "🇺🇸", desc: "صوت إنجليزي أمريكي قياسي عالي النقاء" },
  { id: "en_US-ryan-medium", name: "🇺🇸 Ryan (إنجليزي - رجالي)", flag: "🇺🇸", desc: "صوت إنجليزي رجالي متزن" },
  { id: "en_US-amy-medium", name: "🇺🇸 Amy (إنجليزي - أنثوي)", flag: "🇺🇸", desc: "صوت إنجليزي أمريكي أنثوي واضح" },
  { id: "en_US-danny-low", name: "🇺🇸 Danny (إنجليزي - رجالي)", flag: "🇺🇸", desc: "صوت إنجليزي رجالي سريع" },
  { id: "en_GB-alan-medium", name: "🇬🇧 Alan (إنجليزي بريطاني)", flag: "🇬🇧", desc: "نبرة بريطانية مميزة ودقيقة" },
  { id: "en_GB-southern_english_female-low", name: "🇬🇧 Southern English (بريطاني)", flag: "🇬🇧", desc: "لهجة بريطانية جنوبية" },
  // Arabic Piper Voices
  { id: "ar_JO-kareem-medium", name: "🇯🇴 Kareem (عربي - فصيح)", flag: "🇯🇴", desc: "صوت عربي فصيح واضح المخارج" },
  { id: "ar_AR-fahad-medium", name: "🇸🇦 Fahad (عربي)", flag: "🇸🇦", desc: "صوت عربي خليجي متزن" },
  // Other Piper Languages
  { id: "fr_FR-siwis-medium", name: "🇫🇷 Siwis (فرنسي)", flag: "🇫🇷", desc: "صوت فرنسي عالي الوضوح" },
  { id: "es_ES-carlfm-medium", name: "🇪🇸 Carlfm (إسباني)", flag: "🇪🇸", desc: "صوت إسباني متقن" },
  { id: "tr_TR-dfki-medium", name: "🇹🇷 Dfki (تركي)", flag: "🇹🇷", desc: "صوت تركي واضح" },
  // Gradio TTS Models
  { id: "gradio:ryan", name: "🚀 Gradio: Ryan (رجالي متقدم)", flag: "🚀", desc: "نطق عالي الواقعية عبر خادم Gradio الخارجي" },
  { id: "gradio:serena", name: "🚀 Gradio: Serena (أنثوي متقدم)", flag: "🚀", desc: "نطق أنثوي واقعي عبر خادم Gradio الخارجي" },
  { id: "gradio:vivian", name: "🚀 Gradio: Vivian (أنثوي)", flag: "🚀", desc: "صوت أنثوي عبر خادم Gradio الخارجي" },
  { id: "gradio:aiden", name: "🚀 Gradio: Aiden (رجالي)", flag: "🚀", desc: "صوت رجالي عبر خادم Gradio الخارجي" },
  { id: "gradio:eric", name: "🚀 Gradio: Eric (رجالي)", flag: "🚀", desc: "صوت رجالي عبر خادم Gradio الخارجي" },
  { id: "gradio:dylan", name: "🚀 Gradio: Dylan (رجالي)", flag: "🚀", desc: "صوت رجالي عبر خادم Gradio الخارجي" }
];

// [TEMP DARK THEME STUDIO - REMOVE AFTER FINALIZING]
const TEMP_DEFAULT_DARK_THEME = resolveDarkTheme(DEFAULT_TEMP_DARK_SELECTION);

type TempDarkElementKey =
  | "surface"
  | "userBubble"
  | "buttonAccent"
  | "headingBold"
  | "bodyText"
  | "quoteWord"
  | "subAccent"
  | "tableImage";

// Interactive Quoted Span with Floating Bubble Tooltip (ONLY for quoted text!)
const QuotedTextInteractiveSpan: React.FC<{
  quotedText: string;
  isDark?: boolean;
  darkTheme?: ResolvedDarkTheme;
  onSpeak?: (text: string) => void;
  onCopy?: (text: string) => void;
  onCreateCard?: (text: string) => Promise<void> | void;
}> = ({ quotedText, isDark = false, darkTheme, onSpeak, onCopy, onCreateCard }) => {
  const dt = darkTheme || TEMP_DEFAULT_DARK_THEME;
  const [showTooltip, setShowTooltip] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isCreatingCard, setIsCreatingCard] = useState(false);
  const [popoverCoords, setPopoverCoords] = useState<{ left: number; top: number; flipped: boolean }>({
    left: 0,
    top: 0,
    flipped: false
  });
  const wordWrapperRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressRef = useRef(false);

  const cleanText = quotedText.trim();

  useLayoutEffect(() => {
    if (!showTooltip) return;
    const updatePosition = () => {
      const wrapperEl = wordWrapperRef.current;
      if (!wrapperEl) return;
      const wordRect = wrapperEl.getBoundingClientRect();
      const popEl = popoverRef.current;
      const popW = popEl?.offsetWidth || (onCreateCard ? 112 : 76);
      const popH = popEl?.offsetHeight || 40;
      const pad = 8;

      const containerEl =
        wrapperEl.closest('[data-embedded-chat-panel="true"]') ||
        wrapperEl.closest(".overflow-y-auto") ||
        document.documentElement;
      const bounds = containerEl.getBoundingClientRect();

      const minLeft = Math.max(pad, bounds.left + pad);
      const maxLeft = Math.min(window.innerWidth - popW - pad, bounds.right - popW - pad);
      const idealLeft = wordRect.left + wordRect.width / 2 - popW / 2;
      const clampedLeft =
        maxLeft >= minLeft ? Math.max(minLeft, Math.min(maxLeft, idealLeft)) : minLeft;

      const minTop = Math.max(pad, bounds.top + pad);
      const idealTopAbove = wordRect.top - popH - 6;
      const flipped = idealTopAbove < minTop;
      const targetTop = flipped ? wordRect.bottom + 6 : idealTopAbove;

      setPopoverCoords({
        left: clampedLeft - wordRect.left,
        top: targetTop - wordRect.top,
        flipped
      });
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    return () => window.removeEventListener("resize", updatePosition);
  }, [showTooltip, onCreateCard]);

  const handleTouchStart = () => {
    isLongPressRef.current = false;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      setShowTooltip(true);
    }, 380);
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
    setShowTooltip((prev) => !prev);
  };

  const handleClick = (e: React.MouseEvent) => {
    if (isLongPressRef.current) {
      e.preventDefault();
      e.stopPropagation();
      isLongPressRef.current = false;
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    setShowTooltip((prev) => !prev);
  };

  const handleCopyAction = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onCopy) {
      onCopy(cleanText);
    } else {
      navigator.clipboard.writeText(cleanText);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSpeakAction = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onSpeak) {
      onSpeak(cleanText);
    } else {
      try {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(cleanText);
          window.speechSynthesis.speak(u);
        }
      } catch (err) {
        console.error("Speech error:", err);
      }
    }
  };

  const handleCreateCardAction = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!onCreateCard || isCreatingCard) return;
    setIsCreatingCard(true);
    try {
      await onCreateCard(cleanText);
      setShowTooltip(false);
    } catch (err) {
      console.error("Card creation error:", err);
    } finally {
      setIsCreatingCard(false);
    }
  };

  return (
    <span ref={wordWrapperRef} className="relative inline mx-1">
      <bdi
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchMove={handleTouchEnd}
        onMouseDown={handleTouchStart}
        onMouseUp={handleTouchEnd}
        onMouseLeave={handleTouchEnd}
        onContextMenu={handleContextMenu}
        onClick={handleClick}
        className={`transition-colors duration-150 cursor-pointer select-text font-semibold ${
          isDark
            ? showTooltip
              ? `${dt.quoteWord.quoteActiveClass} underline decoration-current underline-offset-4`
              : `${dt.quoteWord.quoteTextClass} underline decoration-white/25 hover:decoration-current underline-offset-4`
            : showTooltip
              ? "text-[#004ac6] underline decoration-[#004ac6] underline-offset-4"
              : "text-slate-950 hover:text-[#004ac6] underline decoration-slate-300 hover:decoration-[#004ac6]/50 underline-offset-4"
        }`}
        title="خيارات: استماع، نسخ، حفظ كبطاقة"
        dir="auto"
      >
        "{cleanText}"
      </bdi>

      {/* Sleek Edge-Aware Icon-Only Action Capsule */}
      <AnimatePresence>
        {showTooltip && (
          <>
            <div
              className="fixed inset-0 z-[999999] bg-transparent"
              onClick={(e) => {
                e.stopPropagation();
                setShowTooltip(false);
              }}
            />

            <motion.div
              ref={popoverRef}
              dir="rtl"
              initial={{ opacity: 0, scale: 0.9, y: popoverCoords.flipped ? -4 : 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: popoverCoords.flipped ? -2 : 2 }}
              transition={{ duration: 0.14, ease: "easeOut" }}
              style={{
                left: `${popoverCoords.left}px`,
                top: `${popoverCoords.top}px`
              }}
              className={`absolute z-[1000000] p-1 rounded-full border backdrop-blur-2xl flex items-center gap-0.5 whitespace-nowrap select-none shadow-[0_8px_24px_rgba(0,0,0,0.35)] ${
                isDark
                  ? "bg-[#18181A]/82 border-white/[0.14] ring-1 ring-inset ring-white/[0.04] text-white"
                  : "bg-white/95 border-slate-200/90 text-slate-700 shadow-slate-900/15"
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={handleSpeakAction}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors active:scale-90 cursor-pointer ${
                  isDark
                    ? "text-white hover:bg-white/[0.14]"
                    : "text-slate-700 hover:bg-slate-100 hover:text-[#004ac6]"
                }`}
                title="استماع"
                aria-label="استماع"
              >
                <Volume2 className="w-4 h-4" />
              </button>

              {onCreateCard && (
                <button
                  type="button"
                  onClick={handleCreateCardAction}
                  disabled={isCreatingCard}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors active:scale-90 cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? "text-white/85 hover:text-white hover:bg-white/[0.14]"
                      : "text-slate-700 hover:bg-slate-100 hover:text-[#004ac6]"
                  }`}
                  title="حفظ كبطاقة"
                  aria-label="حفظ كبطاقة"
                >
                  {isCreatingCard ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyAction}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors active:scale-90 cursor-pointer ${
                  copied
                    ? "text-emerald-400 bg-emerald-500/15"
                    : isDark
                      ? "text-white/85 hover:text-white hover:bg-white/[0.14]"
                      : "text-slate-700 hover:bg-slate-100 hover:text-[#004ac6]"
                }`}
                title={copied ? "تم النسخ" : "نسخ"}
                aria-label={copied ? "تم النسخ" : "نسخ"}
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </span>
  );
};

// Helper to parse inline formatting recursively (bold, inline code, italics, and quotes)
const parseInlineChatContent = (
  lineText: string,
  isDark = false,
  onSpeak?: (text: string) => void,
  onCopy?: (text: string) => void,
  onCreateCard?: (text: string) => Promise<void> | void,
  darkTheme?: ResolvedDarkTheme
): React.ReactNode => {
  if (!lineText) return null;
  const dt = darkTheme || TEMP_DEFAULT_DARK_THEME;

  const regex = /(""(.*?)""|"([^"\n]+)"|«([^»]+)»|„([^“]+)“|“([^”]+)”|\*\*(.*?)\*\*|`([^`]+)`|\*([^*\n]+)\*)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(lineText)) !== null) {
    if (match.index > lastIndex) {
      parts.push(lineText.substring(lastIndex, match.index));
    }

    const fullMatch = match[0];
    const isDoubleDoubleQuote = fullMatch.startsWith('""') && fullMatch.endsWith('""');
    const isBold = fullMatch.startsWith("**") && fullMatch.endsWith("**");
    const isCode = fullMatch.startsWith("`") && fullMatch.endsWith("`");
    const isItalic = !isBold && fullMatch.startsWith("*") && fullMatch.endsWith("*");

    if (isDoubleDoubleQuote) {
      const inner = match[2] || "";
      parts.push(
        <span key={match.index} className={`font-medium ${isDark ? dt.quoteWord.doubleQuoteClass : "text-slate-900"}`} dir="ltr">
          {inner}
        </span>
      );
    } else if (isBold) {
      const inner = match[7] || "";
      parts.push(
        <strong key={match.index} className={`font-semibold ${isDark ? dt.headingBold.h2AndBoldClass : "text-slate-950"}`}>
          {parseInlineChatContent(inner, isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
        </strong>
      );
    } else if (isCode) {
      const inner = match[8] || "";
      parts.push(
        <code
          key={match.index}
          className={`font-mono text-[13px] font-semibold mx-1 ${
            isDark ? dt.subAccent.codeClass : "text-[#0f2957]"
          }`}
          dir="ltr"
        >
          {parseInlineChatContent(inner, isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
        </code>
      );
    } else if (isItalic) {
      const inner = match[9] || "";
      parts.push(
        <em key={match.index} className={`italic ${isDark ? dt.bodyText.secondaryClass : "text-slate-600"}`}>
          {parseInlineChatContent(inner, isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
        </em>
      );
    } else {
      const quotedInner = match[3] ?? match[4] ?? match[5] ?? match[6] ?? "";
      if (quotedInner && quotedInner.trim().length > 0) {
        parts.push(
          <QuotedTextInteractiveSpan
            key={match.index}
            quotedText={quotedInner.trim()}
            isDark={isDark}
            darkTheme={darkTheme}
            onSpeak={onSpeak}
            onCopy={onCopy}
            onCreateCard={onCreateCard}
          />
        );
      } else {
        parts.push(fullMatch);
      }
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < lineText.length) {
    parts.push(lineText.substring(lastIndex));
  }

  return parts.length > 0 ? parts : lineText;
};

// Helper structures and utilities for Chat Images and Markdown Table parsing
export interface ChatImageItem {
  query: string;
  size?: "small" | "medium" | "large";
  caption?: string;
  keyword?: string;
}

interface ImageBlock {
  type: "image";
  items: ChatImageItem[];
}

interface TableBlock {
  type: "table";
  headers: string[];
  alignments: Array<"right" | "center" | "left" | "auto">;
  rows: string[][];
}

interface LineBlock {
  type: "line";
  line: string;
}

type ParsedBlock = TableBlock | LineBlock | ImageBlock;

// Global memory cache for image search queries to avoid repeated fetches
const chatImageQueryCache = new Map<string, string[]>();
const brokenChatImagesSet = new Set<string>();
const brokenChatImageListeners = new Set<(url: string) => void>();

export const markBrokenChatImage = (url: string) => {
  if (!url || brokenChatImagesSet.has(url)) return;
  brokenChatImagesSet.add(url);
  // Prune from query cache
  chatImageQueryCache.forEach((urls, q) => {
    if (urls.includes(url)) {
      chatImageQueryCache.set(q, urls.filter((u) => u !== url));
    }
  });
  brokenChatImageListeners.forEach((fn) => {
    try {
      fn(url);
    } catch (e) {}
  });
};

export const registerBrokenChatImageListener = (fn: (url: string) => void) => {
  brokenChatImageListeners.add(fn);
  return () => {
    brokenChatImageListeners.delete(fn);
  };
};

export const fetchImagesForChatQuery = async (query: string): Promise<string[]> => {
  const cleanQ = query.trim();
  if (!cleanQ) return [];
  if (chatImageQueryCache.has(cleanQ)) {
    const cached = chatImageQueryCache.get(cleanQ)!.filter((u) => !brokenChatImagesSet.has(u));
    chatImageQueryCache.set(cleanQ, cached);
    return cached;
  }

  // 1. Try DuckDuckGo / Pixabay unified endpoint
  try {
    const res = await fetch(`/api/images?q=${encodeURIComponent(cleanQ)}`);
    if (res.ok) {
      const data = await res.json();
      if (data && Array.isArray(data.hits) && data.hits.length > 0) {
        const urls = data.hits
          .map((h: any) => h.largeImageURL || h.webformatURL || h.previewURL)
          .filter((u: any) => typeof u === "string" && u.startsWith("http") && !brokenChatImagesSet.has(u));
        if (urls.length > 0) {
          chatImageQueryCache.set(cleanQ, urls);
          return urls;
        }
      }
    }
  } catch (e) {}

  // 2. Try DuckDuckGo direct fallback endpoint
  try {
    const res2 = await fetch(`/api/duckduckgo-images?q=${encodeURIComponent(cleanQ)}`);
    if (res2.ok) {
      const data2 = await res2.json();
      if (data2 && Array.isArray(data2.results) && data2.results.length > 0) {
        const urls2 = data2.results
          .map((r: any) => r.image || r.thumbnail)
          .filter((u: any) => typeof u === "string" && u.startsWith("http") && !brokenChatImagesSet.has(u));
        if (urls2.length > 0) {
          chatImageQueryCache.set(cleanQ, urls2);
          return urls2;
        }
      }
    }
  } catch (e) {}

  return [];
};

// Parse image tags like $$IMAGE:{...}$$ or $$IMAGES:[{...}]$$ or $$IMAGE|query:...$$
export const parseImageTag = (tagStr: string): ChatImageItem[] | null => {
  const trimmed = tagStr.trim();

  // 1. JSON format: $$IMAGE:{...}$$ or $$IMAGES:[{...}]$$
  const jsonMatch = trimmed.match(/^\$\$(?:IMAGES?|PHOTOS?|IMGS?):\s*(\[[\s\S]*\]|\{[\s\S]*\})\s*\$\$$/i);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[1]);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) => ({
            query: String(item.query || item.q || item.title || item.keyword || "").trim(),
            size: (item.size || "small") as "small" | "medium" | "large",
            caption: String(item.caption || item.desc || item.title || "").trim(),
            keyword: String(item.keyword || item.word || "").trim()
          }))
          .filter((x) => x.query.length > 0);
      } else if (typeof parsed === "object" && parsed !== null) {
        const q = String(parsed.query || parsed.q || parsed.title || parsed.keyword || "").trim();
        if (q) {
          return [
            {
              query: q,
              size: (parsed.size || "large") as "small" | "medium" | "large",
              caption: String(parsed.caption || parsed.desc || parsed.title || "").trim(),
              keyword: String(parsed.keyword || parsed.word || "").trim()
            }
          ];
        }
      }
    } catch (e) {
      // JSON parse error, fall through to pipe format
    }
  }

  // 2. Pipe format: $$IMAGE|query:...|caption:...|size:...$$ or $$IMAGE|query|size|caption$$
  const pipeMatch = trimmed.match(/^\$\$(?:IMAGE|IMAGES|PHOTO|PHOTOS|IMG)\s*\|\s*([^$]+)\$\$$/i);
  if (pipeMatch) {
    const content = pipeMatch[1].trim();
    if (content.includes(":") || content.includes("=")) {
      const parts = content.split(/\|/);
      const item: ChatImageItem = { query: "" };
      parts.forEach((p) => {
        const [k, ...v] = p.split(/[:=]/);
        const key = k?.trim().toLowerCase();
        const val = v.join(":").trim();
        if (key === "query" || key === "q" || key === "search") item.query = val;
        else if (key === "size" || key === "s") item.size = val as any;
        else if (key === "caption" || key === "c" || key === "title") item.caption = val;
        else if (key === "keyword" || key === "word" || key === "k") item.keyword = val;
      });
      if (item.query) {
        return [
          {
            query: item.query,
            size: item.size || "large",
            caption: item.caption || "",
            keyword: item.keyword || ""
          }
        ];
      }
    } else {
      const parts = content.split("|").map((s) => s.trim());
      if (parts[0]) {
        return [
          {
            query: parts[0],
            size: (parts[1] as any) || "large",
            caption: parts[2] || "",
            keyword: parts[3] || ""
          }
        ];
      }
    }
  }

  return null;
};

// Preload images into memory cache for 0ms instant flipping with instant error/block detection
const preloadImageUrls = (urls: string[], limit = 10) => {
  if (typeof window === "undefined" || !Array.isArray(urls)) return;
  // Preload up to 10 images in background and validate health immediately
  urls.slice(0, limit).forEach((url) => {
    if (!url || brokenChatImagesSet.has(url)) return;
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.onload = () => {
      if (img.naturalWidth === 0) {
        markBrokenChatImage(url);
      }
    };
    img.onerror = () => {
      markBrokenChatImage(url);
    };
    img.src = url;
  });
};

// Compact, Flush-Margin Inline Media Card (100% aligned with surrounding text margins, swipeable & zoomable)
const ChatImageCard: React.FC<{
  item: ChatImageItem;
  isDark?: boolean;
  darkTheme?: ResolvedDarkTheme;
  isGridItem?: boolean;
  onSpeak?: (text: string) => void;
  onOpenLightbox?: (imgUrl: string, caption?: string, keyword?: string, query?: string, allImages?: string[], currentIndex?: number) => void;
}> = ({ item, isDark = false, darkTheme, isGridItem = false, onSpeak, onOpenLightbox }) => {
  const dt = darkTheme || TEMP_DEFAULT_DARK_THEME;
  const [images, setImages] = useState<string[]>(() => {
    const cached = (chatImageQueryCache.get(item.query.trim()) || []).filter((u) => !brokenChatImagesSet.has(u));
    if (cached.length > 0) preloadImageUrls(cached, 10);
    return cached;
  });
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(() => images.length === 0);
  const [hasError, setHasError] = useState(false);

  const handleImageError = (failedUrl: string) => {
    if (!failedUrl) return;
    markBrokenChatImage(failedUrl);
    setImages((prev) => {
      const filtered = prev.filter((u) => u !== failedUrl && !brokenChatImagesSet.has(u));
      if (filtered.length === 0) {
        setHasError(true);
      }
      return filtered;
    });
    setCurrentIndex((prev) => {
      const remainingCount = images.filter((u) => u !== failedUrl && !brokenChatImagesSet.has(u)).length;
      if (remainingCount === 0) return 0;
      return prev >= remainingCount ? Math.max(0, remainingCount - 1) : prev;
    });
  };

  useEffect(() => {
    return registerBrokenChatImageListener((brokenUrl) => {
      setImages((prev) => {
        if (!prev.includes(brokenUrl)) return prev;
        const filtered = prev.filter((u) => u !== brokenUrl);
        if (filtered.length === 0) setHasError(true);
        return filtered;
      });
      setCurrentIndex((prev) => {
        const remaining = images.filter((u) => u !== brokenUrl);
        if (remaining.length === 0) return 0;
        return prev >= remaining.length ? Math.max(0, remaining.length - 1) : prev;
      });
    });
  }, [images]);

  useEffect(() => {
    if (images.length > 0) {
      const nextBatch = images.slice(currentIndex, currentIndex + 10);
      preloadImageUrls(nextBatch, 10);
    }
  }, [currentIndex, images]);

  const [isDragging, setIsDragging] = useState(false);
  const dragStartXRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    dragStartXRef.current = e.touches[0].clientX;
    didSwipeRef.current = false;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (dragStartXRef.current === null || images.length <= 1) return;
    const touchEndX = e.changedTouches[0].clientX;
    const diffX = dragStartXRef.current - touchEndX;
    if (Math.abs(diffX) > 30) {
      didSwipeRef.current = true;
      if (diffX > 0) {
        setCurrentIndex((prev) => (prev < images.length - 1 ? prev + 1 : 0));
      } else {
        setCurrentIndex((prev) => (prev > 0 ? prev - 1 : images.length - 1));
      }
    }
    dragStartXRef.current = null;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (images.length <= 1) return;
    dragStartXRef.current = e.clientX;
    didSwipeRef.current = false;
    setIsDragging(true);
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (!isDragging || dragStartXRef.current === null || images.length <= 1) {
      setIsDragging(false);
      dragStartXRef.current = null;
      return;
    }
    const endX = e.clientX;
    const diffX = dragStartXRef.current - endX;
    if (Math.abs(diffX) > 30) {
      didSwipeRef.current = true;
      if (diffX > 0) {
        setCurrentIndex((prev) => (prev < images.length - 1 ? prev + 1 : 0));
      } else {
        setCurrentIndex((prev) => (prev > 0 ? prev - 1 : images.length - 1));
      }
    }
    setIsDragging(false);
    dragStartXRef.current = null;
  };

  const handleMouseLeave = () => {
    setIsDragging(false);
    dragStartXRef.current = null;
  };

  useEffect(() => {
    let isMounted = true;
    const cleanQ = item.query.trim();
    if (!cleanQ) return;

    const cached = (chatImageQueryCache.get(cleanQ) || []).filter((u) => !brokenChatImagesSet.has(u));
    if (cached && cached.length > 0) {
      setImages(cached);
      preloadImageUrls(cached, 10);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setHasError(false);

    fetchImagesForChatQuery(cleanQ)
      .then((urls) => {
        if (!isMounted) return;
        const validUrls = urls.filter((u) => !brokenChatImagesSet.has(u));
        if (validUrls.length > 0) {
          setImages(validUrls);
          preloadImageUrls(validUrls, 10);
        } else {
          setHasError(true);
        }
      })
      .catch(() => {
        if (isMounted) setHasError(true);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [item.query]);

  const currentImg = images[currentIndex] || images[0];

  // Compact Flush Loading Skeleton
  if (isLoading) {
    return (
      <div
        className={`w-full rounded-xl border p-2 ${isGridItem ? "" : "my-2"} flex items-center gap-3 animate-pulse ${
          isDark ? "bg-zinc-900/70 border-zinc-800" : "bg-slate-50 border-slate-200/90"
        }`}
      >
        <div
          className={`w-20 h-14 rounded-lg flex items-center justify-center shrink-0 ${
            isDark ? "bg-zinc-800 text-zinc-500" : "bg-slate-200/70 text-slate-400"
          }`}
        >
          <ImageIcon className="w-4 h-4" />
        </div>
        <div className="flex-1 space-y-1.5">
          <div className={`h-2.5 rounded w-1/2 ${isDark ? "bg-zinc-800" : "bg-slate-200"}`} />
          <div className={`h-2 rounded w-1/3 ${isDark ? "bg-zinc-800/70" : "bg-slate-200/70"}`} />
        </div>
      </div>
    );
  }

  if (hasError || !currentImg || images.length === 0) {
    return null;
  }

  const speakTargetText = item.keyword || item.caption || item.query;

  // Unified Horizontal Flush Card: clean thumbnail + caption/keyword + full-height listen button
  return (
    <div
      className={`w-full ${isGridItem ? "" : "my-3"} rounded-xl border overflow-hidden flex items-stretch gap-3 p-2 transition-colors group select-none ${
        isDark
          ? dt.tableImage.imageCardClass
          : "bg-[#f8fafc] border-slate-200/90 hover:border-slate-300"
      }`}
      onClick={(e) => e.stopPropagation()}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
      title="اسحب للتنقل بين الصور • انقر على الصورة للتكبير"
    >
      {/* Compact Crisp Thumbnail */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (didSwipeRef.current) {
            didSwipeRef.current = false;
            return;
          }
          onOpenLightbox?.(currentImg, item.caption, item.keyword, item.query, images, currentIndex);
        }}
        className={`relative ${
          isGridItem ? "w-16 h-14 sm:w-[72px] sm:h-14" : "w-24 h-[60px] sm:w-28 sm:h-[68px]"
        } rounded-lg overflow-hidden shrink-0 cursor-pointer border self-center ${
          isDark ? dt.tableImage.imageThumbClass : "bg-slate-100 border-slate-200/80"
        }`}
        title="تكبير الصورة"
      >
        {images.map((imgUrl, idx) => (
          <img
            key={imgUrl + idx}
            src={imgUrl}
            alt={item.caption || item.keyword || "صورة توضيحية"}
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => handleImageError(imgUrl)}
            onLoad={(e) => {
              if (e.currentTarget.naturalWidth === 0) {
                handleImageError(imgUrl);
              }
            }}
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-150 pointer-events-none ${
              idx === currentIndex ? "opacity-100 z-10" : "opacity-0 z-0"
            }`}
          />
        ))}
        <span className="absolute inset-0 z-20 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
          <Maximize2 className="w-3.5 h-3.5 text-white drop-shadow" />
        </span>
      </button>

      {/* Clean Caption & Keyword */}
      <div className="flex-1 min-w-0 flex flex-col justify-center text-right py-0.5" dir="rtl">
        {item.keyword && (
          <div
            dir="rtl"
            className={`font-semibold text-[13px] truncate text-right leading-snug ${
              isDark ? dt.tableImage.imageKeywordClass : "text-slate-900"
            }`}
          >
            <bdi dir="auto">{item.keyword}</bdi>
          </div>
        )}
        {item.caption && (
          <p
            className={`text-[12px] line-clamp-2 leading-relaxed font-normal mt-0.5 text-right ${
              isDark ? dt.tableImage.imageCaptionClass : "text-slate-600"
            }`}
            dir="rtl"
          >
            <bdi dir="auto">{item.caption}</bdi>
          </p>
        )}
      </div>

      {/* Full-height Listen Button matching parent card / image height (counter removed) */}
      {onSpeak && speakTargetText && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSpeak(speakTargetText);
          }}
          className={`w-10 sm:w-11 self-stretch rounded-lg border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
            isDark
              ? dt.tableImage.imageListenBtnClass
              : "bg-white hover:bg-slate-100 text-slate-600 hover:text-[#004ac6] border-slate-200"
          }`}
          title={`نطق: ${speakTargetText}`}
        >
          <Volume2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

// Gallery of Images (flush full width with uniform spacing)
const ChatImageGallery: React.FC<{
  items: ChatImageItem[];
  isDark?: boolean;
  darkTheme?: ResolvedDarkTheme;
  onSpeak?: (text: string) => void;
  onOpenLightbox?: (imgUrl: string, caption?: string, keyword?: string, query?: string, allImages?: string[], currentIndex?: number) => void;
}> = ({ items, isDark = false, darkTheme, onSpeak, onOpenLightbox }) => {
  if (!items || items.length === 0) return null;

  if (items.length === 1) {
    return (
      <ChatImageCard
        item={items[0]}
        isDark={isDark}
        darkTheme={darkTheme}
        onSpeak={onSpeak}
        onOpenLightbox={onOpenLightbox}
      />
    );
  }

  return (
    <div className="my-2 w-full">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
        {items.map((item, idx) => (
          <ChatImageCard
            key={idx}
            item={item}
            isDark={isDark}
            darkTheme={darkTheme}
            isGridItem
            onSpeak={onSpeak}
            onOpenLightbox={onOpenLightbox}
          />
        ))}
      </div>
    </div>
  );
};

const splitTableRow = (rowStr: string): string[] => {
  let cleaned = rowStr.trim();
  if (cleaned.startsWith("|")) cleaned = cleaned.substring(1);
  if (cleaned.endsWith("|")) cleaned = cleaned.substring(0, cleaned.length - 1);
  return cleaned.split("|").map((cell) => cell.trim());
};

const isSeparatorRow = (rowStr: string): boolean => {
  const trimmed = rowStr.trim();
  if (!trimmed.includes("|") && !trimmed.startsWith("-")) return false;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return false;
  return cells.every((cell) => /^:?-{1,}:?$/.test(cell.trim()));
};

const getAlignments = (sepStr: string): Array<"right" | "center" | "left" | "auto"> => {
  const cells = splitTableRow(sepStr);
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

const parseMarkdownBlocks = (lines: string[]): ParsedBlock[] => {
  const blocks: ParsedBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Check for Image Tags ($$IMAGE:...$$ or $$IMAGES:[...]$$)
    if (
      trimmed.startsWith("$$IMAGE") ||
      trimmed.startsWith("$$PHOTO") ||
      trimmed.startsWith("$$IMG")
    ) {
      if (trimmed.endsWith("$$")) {
        const imageItems = parseImageTag(trimmed);
        if (imageItems && imageItems.length > 0) {
          blocks.push({ type: "image", items: imageItems });
          i++;
          continue;
        }
      } else {
        // Multi-line JSON image tag collection
        let accumulated = line;
        let j = i + 1;
        let foundEnd = false;
        while (j < lines.length && j < i + 25) {
          accumulated += "\n" + lines[j];
          if (lines[j].trim().endsWith("$$")) {
            foundEnd = true;
            break;
          }
          j++;
        }
        if (foundEnd) {
          const imageItems = parseImageTag(accumulated);
          if (imageItems && imageItems.length > 0) {
            blocks.push({ type: "image", items: imageItems });
            i = j + 1;
            continue;
          }
        }
      }
    }

    // Check for inline image tag in line: split line if it contains $$IMAGE...$$
    if (trimmed.includes("$$IMAGE") || trimmed.includes("$$PHOTO") || trimmed.includes("$$IMG")) {
      const inlineTagMatch = trimmed.match(/(\$\$(?:IMAGE|IMAGES|PHOTO|PHOTOS|IMG)[\s\S]*?\$\$)/);
      if (inlineTagMatch) {
        const tagText = inlineTagMatch[1];
        const parsedItems = parseImageTag(tagText);
        if (parsedItems && parsedItems.length > 0) {
          const before = trimmed.substring(0, inlineTagMatch.index).trim();
          const after = trimmed.substring(inlineTagMatch.index! + tagText.length).trim();
          if (before) blocks.push({ type: "line", line: before });
          blocks.push({ type: "image", items: parsedItems });
          if (after) blocks.push({ type: "line", line: after });
          i++;
          continue;
        }
      }
    }

    // Check for standard markdown table: header row + separator row
    const looksLikeTable = trimmed.includes("|") && splitTableRow(trimmed).length >= 2;
    const nextLineIsSep = i + 1 < lines.length && isSeparatorRow(lines[i + 1]);

    if (looksLikeTable && nextLineIsSep) {
      const headers = splitTableRow(trimmed);
      const alignments = getAlignments(lines[i + 1]);
      const rows: string[][] = [];
      i += 2; // skip header and separator

      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (rowLine === "" || !rowLine.includes("|")) {
          break;
        }
        if (isSeparatorRow(rowLine)) {
          i++;
          continue;
        }
        rows.push(splitTableRow(rowLine));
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
      const firstCells = splitTableRow(trimmed);
      const secondCells = splitTableRow(lines[i + 1].trim());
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
          if (isSeparatorRow(rowLine)) {
            i++;
            continue;
          }
          rows.push(splitTableRow(rowLine));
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

// FormattedChatMessage Component for full Markdown parsing (images, tables, headings, dividers, indented lists, bold, code, quotes)
const FormattedChatMessage: React.FC<{
  text: string;
  isDark?: boolean;
  darkTheme?: ResolvedDarkTheme;
  className?: string;
  onSpeak?: (text: string) => void;
  onCopy?: (text: string) => void;
  onCreateCard?: (text: string) => Promise<void> | void;
  onOpenLightbox?: (imgUrl: string, caption?: string, keyword?: string, query?: string, allImages?: string[], currentIndex?: number) => void;
}> = ({ text, isDark = false, darkTheme, className = "", onSpeak, onCopy, onCreateCard, onOpenLightbox }) => {
  if (!text) return null;
  const dt = darkTheme || TEMP_DEFAULT_DARK_THEME;

  const cleanedText = text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/&lt;br\s*\/?&gt;/gi, "\n");

  const rawLines = cleanedText.split("\n");
  const blocks = parseMarkdownBlocks(rawLines);

  return (
    <div
      dir="rtl"
      className={`space-y-3.5 text-[14px] sm:text-[15px] leading-[1.95] font-normal text-right select-text ${
        isDark ? dt.bodyText.bodyClass : "text-slate-800"
      } ${className}`}
    >
      {blocks.map((block, bIdx) => {
        if (block.type === "image") {
          return (
            <ChatImageGallery
              key={bIdx}
              items={block.items}
              isDark={isDark}
              darkTheme={darkTheme}
              onSpeak={onSpeak}
              onOpenLightbox={onOpenLightbox}
            />
          );
        }

        if (block.type === "table") {
          const isLatinHeaderTable =
            block.headers.length > 1 &&
            block.headers.every((h) => !/[\u0600-\u06FF]/.test(h)) &&
            block.headers.some((h) => /[A-Za-zÄÖÜäöüß]/.test(h));
          const tableDir = isLatinHeaderTable ? "ltr" : "rtl";
          const cellBorderDirClass = isLatinHeaderTable
            ? "border-r last:border-r-0"
            : "border-l last:border-l-0";
          return (
            <div
              key={bIdx}
              dir={tableDir}
              className={`w-full my-2.5 overflow-x-auto rounded-xl border max-w-full pb-0.5 touch-auto ${
                isDark
                  ? `${dt.tableImage.tableBoxClass} table-scrollbar-thin`
                  : "border-[#dce8fb] bg-white table-scrollbar-light"
              }`}
            >
              <table dir={tableDir} className={`w-max min-w-full text-[12px] border-collapse tabular-nums ${isLatinHeaderTable ? "text-center" : "text-right"}`}>
                <thead
                  className={`border-b font-semibold ${
                    isDark
                      ? dt.tableImage.tableHeadClass
                      : "bg-gradient-to-l from-[#f2f7ff] to-[#f7faff] text-[#143063] border-[#dce8fb]"
                  }`}
                >
                  <tr>
                    {block.headers.map((h, hIdx) => {
                      const align = block.alignments[hIdx] || "auto";
                      return (
                        <th
                          key={hIdx}
                          dir="auto"
                          className={`px-3 py-2 whitespace-nowrap ${cellBorderDirClass} ${
                            isDark ? dt.tableImage.tableHeadCellBorderClass : "border-[#dce8fb]"
                          } ${
                            isLatinHeaderTable || align === "center"
                              ? "text-center"
                              : align === "left"
                              ? "text-left"
                              : "text-right"
                          }`}
                        >
                          {parseInlineChatContent(h, isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className={`divide-y ${isDark ? dt.tableImage.tableDividerClass : "divide-[#edf2fb]"}`}>
                  {block.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className={
                        isDark
                          ? rIdx % 2 === 1
                            ? `${dt.tableImage.tableRowAltClass} transition-colors`
                            : "hover:bg-white/[0.03] transition-colors"
                          : rIdx % 2 === 1
                          ? "bg-[#f8fbff]/80 hover:bg-[#eef4ff]/75 transition-colors"
                          : "hover:bg-[#f4f8ff] transition-colors"
                      }
                    >
                      {row.map((cell, cIdx) => {
                        const align = block.alignments[cIdx] || "auto";
                        return (
                          <td
                            key={cIdx}
                            dir="auto"
                            className={`px-3 py-2 whitespace-nowrap ${cellBorderDirClass} ${
                              isDark ? dt.tableImage.tableCellClass : "text-slate-700 border-[#edf2fb]"
                            } ${
                              isLatinHeaderTable || align === "center"
                                ? "text-center"
                                : align === "left"
                                ? "text-left"
                                : "text-right"
                            }`}
                          >
                            {parseInlineChatContent(cell, isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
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

        if (trimmed === "---" || trimmed === "***" || trimmed === "___" || trimmed === "–--" || trimmed === "- - -") {
          return <hr key={bIdx} className={`my-2.5 border-t ${isDark ? dt.surface.subtleBorder : "border-[#e3edfc]"}`} />;
        }

        const headingMatch = line.match(/^(\s*)(#{1,6})\s+(.+)$/);
        if (headingMatch) {
          const level = headingMatch[2].length;
          const title = headingMatch[3];
          if (level === 1) {
            return (
              <h1
                key={bIdx}
                dir="rtl"
                className={`font-bold text-[15.5px] sm:text-[16px] mt-5 mb-2 pb-1.5 border-b text-right ${
                  isDark ? `${dt.headingBold.h1Class} ${dt.surface.subtleBorder}` : "text-slate-950 border-[#dbe7fb]"
                }`}
              >
                {parseInlineChatContent(title, isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
              </h1>
            );
          }
          if (level === 2) {
            return (
              <h2
                key={bIdx}
                dir="rtl"
                className={`font-bold text-[14.5px] sm:text-[15px] mt-4 mb-1.5 text-right ${
                  isDark ? dt.headingBold.h2AndBoldClass : "text-[#0f2957]"
                }`}
              >
                {parseInlineChatContent(title, isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
              </h2>
            );
          }
          return (
            <h3
              key={bIdx}
              dir="rtl"
              className={`font-semibold text-[14px] mt-3.5 mb-1 text-right ${
                isDark ? dt.subAccent.h3Class : "text-[#004ac6]"
              }`}
            >
              {parseInlineChatContent(title, isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
            </h3>
          );
        }

        const bulletMatch = line.match(/^(\s*)([-*•])\s+(.+)$/);
        if (bulletMatch) {
          const indent = bulletMatch[1].length;
          const isSub = indent >= 2;
          return (
            <div
              key={bIdx}
              dir="rtl"
              className={`flex items-start gap-2.5 my-2 text-right ${
                isSub
                  ? `mr-5 sm:mr-6 ${isDark ? dt.bodyText.secondaryClass : "text-slate-600"}`
                  : isDark
                  ? dt.bodyText.bodyClass
                  : "text-slate-800"
              }`}
            >
              <span
                className={`shrink-0 mt-1 font-semibold text-xs ${
                  isSub
                    ? isDark
                      ? dt.surface.dimText
                      : "text-slate-400"
                    : isDark
                    ? dt.subAccent.bulletClass
                    : "text-[#004ac6]/75"
                }`}
              >
                {isSub ? "◦" : "•"}
              </span>
              <div className="flex-1 text-right leading-[1.9] text-[14px] sm:text-[15px]">
                {parseInlineChatContent(bulletMatch[3], isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
              </div>
            </div>
          );
        }

        const numMatch = line.match(/^(\s*)(\d+[\.\)])\s+(.+)$/);
        if (numMatch) {
          const indent = numMatch[1].length;
          const isSub = indent >= 2;
          return (
            <div
              key={bIdx}
              dir="rtl"
              className={`flex items-start gap-2.5 my-2 text-right ${
                isSub
                  ? `mr-5 sm:mr-6 ${isDark ? dt.bodyText.secondaryClass : "text-slate-600"}`
                  : isDark
                  ? dt.bodyText.bodyClass
                  : "text-slate-800"
              }`}
            >
              <span
                className={`font-semibold shrink-0 text-[12.5px] mt-1 tabular-nums ${
                  isDark ? dt.subAccent.bulletClass : "text-[#004ac6]/75"
                }`}
              >
                {numMatch[2]}
              </span>
              <div className="flex-1 text-right leading-[1.9] text-[14px] sm:text-[15px]">
                {parseInlineChatContent(numMatch[3], isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
              </div>
            </div>
          );
        }

        if (trimmed === "") {
          return <div key={bIdx} className="h-2.5" />;
        }

        return (
          <div
            key={bIdx}
            dir="rtl"
            className={`min-h-[1.4em] text-right leading-[1.95] text-[14px] sm:text-[15px] ${
              isDark ? dt.bodyText.bodyClass : "text-slate-800"
            }`}
          >
            {parseInlineChatContent(line, isDark, onSpeak, onCopy, onCreateCard, darkTheme)}
          </div>
        );
      })}
    </div>
  );
};

export const ReviewChatModal: React.FC<ReviewChatModalProps> = ({
  isOpen,
  onClose,
  card,
  previousCards = [],
  nextCards = [],
  folderInfo,
  onPlayPronunciation,
  mediaContext,
  challengeContext,
  embedded = false,
  isFreeMode = false,
  showCloseButton = false,
  isOverlayPanel = false,
  fullscreenChatSide,
  onChangeFullscreenChatSide,
  onPrevSentence,
  onNextSentence,
  canPrevSentence = false,
  canNextSentence = false
}) => {
  const [messages, setMessages] = useState<ReviewChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(`review_chat_history_${card.id}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return [];
  });
  const [messagesOwnerId, setMessagesOwnerId] = useState<string>(card.id);

  const [inputMessage, setInputMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    return localStorage.getItem("settings_review_chat_model") || "gemini-2.5-flash";
  });
  const [selectedVoice, setSelectedVoice] = useState<string>(() => {
    return localStorage.getItem("settings_review_chat_voice") || "default";
  });
  const [responseLength, setResponseLength] = useState<"concise" | "auto" | "balanced" | "detailed">(() => {
    return (localStorage.getItem("settings_review_chat_length") as any) || "auto";
  });
  const [useStructuredTemplate, setUseStructuredTemplate] = useState<boolean>(() => {
    const saved = localStorage.getItem("settings_review_chat_structured_template");
    return saved !== null ? saved === "true" : true; // Default is true (enabled like now)
  });
  const [enableChatAnimations, setEnableChatAnimations] = useState<boolean>(() => {
    const saved = localStorage.getItem("settings_ai_chat_animations");
    return saved !== null ? saved === "true" : true;
  });
  const [videoPeekMode, setVideoPeekMode] = useState<"pinned" | "playback" | "off">(() => {
    try {
      const saved = localStorage.getItem("settings_review_chat_video_peek_mode");
      if (saved === "pinned" || saved === "playback" || saved === "off") return saved;
    } catch {}
    return "pinned";
  });

  useEffect(() => {
    const handleSyncAnimations = () => {
      const saved = localStorage.getItem("settings_ai_chat_animations");
      setEnableChatAnimations(saved !== null ? saved === "true" : true);
      try {
        const peekSaved = localStorage.getItem("settings_review_chat_video_peek_mode");
        if (peekSaved === "pinned" || peekSaved === "playback" || peekSaved === "off") {
          setVideoPeekMode(peekSaved);
        }
      } catch {}
    };
    window.addEventListener("app_settings_changed", handleSyncAnimations);
    window.addEventListener("storage", handleSyncAnimations);
    return () => {
      window.removeEventListener("app_settings_changed", handleSyncAnimations);
      window.removeEventListener("storage", handleSyncAnimations);
    };
  }, []);

  const [chatTheme, setChatTheme] = useState<"light" | "dark">(() => {
    try {
      const saved = localStorage.getItem("settings_review_chat_theme_v2");
      if (saved === "dark" || saved === "light") return saved;
    } catch (e) {}
    return "dark";
  });
  const isDarkChat = isOverlayPanel ? true : chatTheme === "dark";

  // [TEMP DARK THEME STUDIO - REMOVE AFTER FINALIZING]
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

  const updateTempDarkSelection = (updater: TempDarkSelection | ((prev: TempDarkSelection) => TempDarkSelection)) => {
    setTempDarkSelection((prev) => {
      const next = typeof updater === "function" ? updater(prev) : updater;
      try {
        localStorage.setItem("temp_dark_style_selection_v1", JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const baseOverlayTheme = isOverlayPanel
    ? resolveDarkTheme({
        presetId: TEMP_DARK_STYLE_PRESETS[2].id,
        ...TEMP_DARK_STYLE_PRESETS[2].selection
      })
    : null;
  const activeDarkTheme: ResolvedDarkTheme = baseOverlayTheme
    ? {
        ...baseOverlayTheme,
        surface: {
          ...baseOverlayTheme.surface,
          shellBg: "bg-transparent",
          shellBorder: "border-white/[0.12]",
          cardBg: "bg-white/[0.06]",
          cardHoverBg: "hover:bg-white/[0.11]",
          cardBorder: "border-white/[0.1]",
          drawerBg: "bg-[#141416]/95",
          subtleBorder: "border-white/[0.1]",
          mutedText: "text-white/65",
          dimText: "text-white/45"
        },
        userBubble: {
          ...baseOverlayTheme.userBubble,
          bubbleClass: "bg-white/[0.15] border border-white/[0.18] text-white"
        }
      }
    : resolveDarkTheme(tempDarkSelection);
  const [settingsTab, setSettingsTab] = useState<"general" | "darkStudio">("general");
  const [activeStudioElement, setActiveStudioElement] = useState<TempDarkElementKey>("surface");

  const toggleChatTheme = () => {
    const next = isDarkChat ? "light" : "dark";
    setChatTheme(next);
    try {
      localStorage.setItem("settings_review_chat_theme_v2", next);
      window.dispatchEvent(new Event("app_settings_changed"));
    } catch (e) {}
  };

  const [isHeaderMenuOpen, setIsHeaderMenuOpen] = useState(false);
  const [confirmClearChat, setConfirmClearChat] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isImageMenuOpen, setIsImageMenuOpen] = useState(false);
  const [isQuickPromptsMenuOpen, setIsQuickPromptsMenuOpen] = useState(false);
  const [isImageMode, setIsImageMode] = useState(false);
  const [activeLightbox, setActiveLightbox] = useState<{
    url: string;
    caption?: string;
    keyword?: string;
    query?: string;
    images: string[];
    currentIndex: number;
  } | null>(null);
  const [isContextDrawerOpen, setIsContextDrawerOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(10);
  const [isTrackingSegment, setIsTrackingSegment] = useState(false);

  const segmentPlayStartedAtRef = useRef<number>(0);
  const hasObservedSegmentPlayingRef = useRef<boolean>(false);
  const segmentClockRef = useRef<PlaybackClockState>(createPlaybackClockState(0));
  const segmentTrackFillRef = useRef<HTMLDivElement>(null);
  const segmentRafRef = useRef<number | null>(null);
  const segmentSmoothRatioRef = useRef<number>(0);
  const segmentLastRafMsRef = useRef<number>(0);
  const videoPeekCanvasRef = useRef<HTMLCanvasElement>(null);
  const videoPeekProgressRef = useRef<HTMLDivElement>(null);
  const videoPeekHideTimerRef = useRef<number | null>(null);
  const videoPeekDismissedRef = useRef<boolean>(false);
  const [showVideoPeek, setShowVideoPeek] = useState(false);
  const [videoPeekAspect, setVideoPeekAspect] = useState<number>(16 / 9);
  const mediaContextRef = useRef(mediaContext);
  mediaContextRef.current = mediaContext;
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const chatScrollContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const imageMenuRef = useRef<HTMLDivElement>(null);
  const imageMenuButtonRef = useRef<HTMLButtonElement>(null);
  const quickPromptsMenuRef = useRef<HTMLDivElement>(null);
  const quickPromptsMenuButtonRef = useRef<HTMLButtonElement>(null);
  const isInitialOpenRef = useRef(true);
  const pendingLoadMoreScrollRef = useRef<{ prevScrollHeight: number; prevScrollTop: number } | null>(null);

  // Auto-expand question input textarea cleanly as text grows
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [inputMessage, isOpen]);

  // Close images quick menu on outside click or Escape key
  useEffect(() => {
    if (!isImageMenuOpen) return;
    const handleOutsideMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        imageMenuRef.current?.contains(target) ||
        imageMenuButtonRef.current?.contains(target)
      ) {
        return;
      }
      setIsImageMenuOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsImageMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideMouseDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideMouseDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isImageMenuOpen]);

  // Close quick prompts popup menu on outside click or Escape key
  useEffect(() => {
    if (!isQuickPromptsMenuOpen) return;
    const handleOutsideMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        quickPromptsMenuRef.current?.contains(target) ||
        quickPromptsMenuButtonRef.current?.contains(target)
      ) {
        return;
      }
      setIsQuickPromptsMenuOpen(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsQuickPromptsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideMouseDown);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideMouseDown);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [isQuickPromptsMenuOpen]);

  // Reset pagination and reload chat history when card or modal changes
  useEffect(() => {
    if (isOpen) {
      setVisibleCount(10);
      isInitialOpenRef.current = true;
      setIsImageMenuOpen(false);
      setIsQuickPromptsMenuOpen(false);
      setIsHeaderMenuOpen(false);
      setConfirmClearChat(false);
      setMessagesOwnerId(card.id);
      try {
        const saved = localStorage.getItem(`review_chat_history_${card.id}`);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setMessages(parsed);
            return;
          }
        }
      } catch (e) {}
      setMessages([]);
    }
  }, [isOpen, card.id]);

  // Save response length setting
  useEffect(() => {
    localStorage.setItem("settings_review_chat_length", responseLength);
  }, [responseLength]);

  // Save template structure setting
  useEffect(() => {
    localStorage.setItem("settings_review_chat_structured_template", String(useStructuredTemplate));
  }, [useStructuredTemplate]);

  // Save model selection
  useEffect(() => {
    localStorage.setItem("settings_review_chat_model", selectedModel);
  }, [selectedModel]);

  // Save voice selection purely for Chat without touching global card settings
  useEffect(() => {
    localStorage.setItem("settings_review_chat_voice", selectedVoice);
  }, [selectedVoice]);

  // Save chat history per card (max 30 messages) — strictly only when messages belong to the active card.id
  useEffect(() => {
    if (messagesOwnerId !== card.id) return;
    if (messages.length > 0) {
      try {
        const trimmed = messages.slice(-30);
        localStorage.setItem(`review_chat_history_${card.id}`, JSON.stringify(trimmed));
      } catch (e) {}
    }
  }, [messages, messagesOwnerId, card.id]);

  // Preserve scroll position when prepending 10 older messages
  useLayoutEffect(() => {
    const pending = pendingLoadMoreScrollRef.current;
    const container = chatScrollContainerRef.current;
    if (pending && container) {
      const heightDiff = container.scrollHeight - pending.prevScrollHeight;
      container.scrollTop = pending.prevScrollTop + Math.max(0, heightDiff);
      pendingLoadMoreScrollRef.current = null;
    }
  }, [visibleCount]);

  // Scroll to bottom: instant on open (no animation), smooth on subsequent new messages (NOT when loading older messages)
  useEffect(() => {
    if (isOpen) {
      const container = chatScrollContainerRef.current;
      if (isInitialOpenRef.current) {
        // Instant jump to bottom without animation
        if (container) {
          container.scrollTop = container.scrollHeight;
        }
        isInitialOpenRef.current = false;
      } else if (container) {
        // Scroll the container directly to avoid outer viewport scroll jitter in iPad Safari
        container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
      }
    }
  }, [messages, isOpen]);

  // Focus input when modal opens (desktop/hardware pointer only to avoid popping virtual keyboard on iPad)
  useEffect(() => {
    if (!isOpen || embedded) return;
    const isCoarsePointer =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: coarse)").matches;
    if (isCoarsePointer) return;
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 100);
    return () => clearTimeout(timer);
  }, [isOpen, embedded]);

  // Lightweight 60fps monotonic progress tracker for the active media sentence track bar
  useEffect(() => {
    const resetTrackFill = () => {
      segmentSmoothRatioRef.current = 0;
      segmentLastRafMsRef.current = 0;
      if (segmentTrackFillRef.current) {
        segmentTrackFillRef.current.style.transform = "scaleX(0)";
      }
    };

    if (!isOpen) {
      if (segmentRafRef.current !== null) {
        cancelAnimationFrame(segmentRafRef.current);
        segmentRafRef.current = null;
      }
      setIsTrackingSegment(false);
      resetTrackFill();
      return;
    }
    if (!isTrackingSegment || !mediaContextRef.current) {
      if (segmentRafRef.current !== null) {
        cancelAnimationFrame(segmentRafRef.current);
        segmentRafRef.current = null;
      }
      resetTrackFill();
      return;
    }

    const start = mediaContextRef.current.cueStartTime ?? 0;
    const end = mediaContextRef.current.cueEndTime ?? 0;
    const segDuration = end > start ? end - start : 0;

    let lastTickMs = 0;
    let linearOffsetSec = 0;
    let startedMoving = false;

    const tick = (nowMs: number) => {
      const elapsedSincePlay = nowMs - segmentPlayStartedAtRef.current;
      const snap = mediaContextRef.current?.getPlaybackSnapshot?.();
      if (!snap || segDuration <= 0) {
        resetTrackFill();
        setIsTrackingSegment(false);
        segmentRafRef.current = null;
        return;
      }

      if (!snap.paused) {
        hasObservedSegmentPlayingRef.current = true;
      }

      if (
        snap.paused &&
        ((hasObservedSegmentPlayingRef.current && elapsedSincePlay > 150) || elapsedSincePlay > 2500)
      ) {
        resetTrackFill();
        setIsTrackingSegment(false);
        segmentRafRef.current = null;
        return;
      }

      const isActivelyPlaying = !snap.paused && !snap.seeking && (snap.readyState ?? 4) >= 2;

      if (isActivelyPlaying) {
        if (!startedMoving) {
          startedMoving = true;
          lastTickMs = nowMs;
          // Start cleanly from current offset if already inside the sentence, else 0
          const initialDelta = snap.currentTime - start;
          linearOffsetSec = initialDelta > 0.05 && initialDelta < segDuration ? initialDelta : 0;
        } else {
          const dtSec = Math.max(0, Math.min(0.05, (nowMs - lastTickMs) / 1000));
          lastTickMs = nowMs;
          const rate = snap.playbackRate && snap.playbackRate > 0 ? snap.playbackRate : 1;
          linearOffsetSec += dtSec * rate;

          // Only resync if the user scrubbed far away externally (> 0.8s drift)
          const mediaOffset = snap.currentTime - start;
          if (mediaOffset >= 0 && Math.abs(mediaOffset - linearOffsetSec) > 0.8) {
            linearOffsetSec = mediaOffset;
          }
        }
      } else {
        lastTickMs = nowMs;
      }

      const ratio = Math.max(0, Math.min(1, linearOffsetSec / segDuration));
      segmentSmoothRatioRef.current = ratio;
      const transformValue = `scaleX(${ratio.toFixed(5)})`;

      if (segmentTrackFillRef.current) {
        segmentTrackFillRef.current.style.transform = transformValue;
      }
      if (videoPeekProgressRef.current) {
        videoPeekProgressRef.current.style.transform = transformValue;
      }

      segmentRafRef.current = requestAnimationFrame(tick);
    };

    segmentRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (segmentRafRef.current !== null) {
        cancelAnimationFrame(segmentRafRef.current);
        segmentRafRef.current = null;
      }
    };
  }, [isOpen, isTrackingSegment, mediaContext?.cueStartTime, mediaContext?.cueEndTime]);

  useEffect(() => {
    setIsTrackingSegment(false);
    videoPeekDismissedRef.current = false;
    segmentSmoothRatioRef.current = 0;
    segmentLastRafMsRef.current = 0;
    if (segmentTrackFillRef.current) {
      segmentTrackFillRef.current.style.transform = "scaleX(0)";
    }
    if (videoPeekProgressRef.current) {
      videoPeekProgressRef.current.style.transform = "scaleX(0)";
    }
    if (videoPeekHideTimerRef.current !== null) {
      window.clearTimeout(videoPeekHideTimerRef.current);
      videoPeekHideTimerRef.current = null;
    }
    if (videoPeekMode !== "pinned") {
      setShowVideoPeek(false);
    }
  }, [card.id, videoPeekMode]);

  // Show Video Sentence Peek exclusively for video files:
  // - "pinned" (default): stays visible while the assistant is open
  // - "playback": appears while listening, holds final frame ~450ms, then fades out
  // - "off": completely disabled
  useEffect(() => {
    const isVideoPeekEligible =
      isOpen &&
      !embedded &&
      videoPeekMode !== "off" &&
      mediaContext?.mediaType === "video" &&
      Boolean(mediaContext?.videoElementRef);

    if (!isVideoPeekEligible) {
      if (videoPeekHideTimerRef.current !== null) {
        window.clearTimeout(videoPeekHideTimerRef.current);
        videoPeekHideTimerRef.current = null;
      }
      setShowVideoPeek(false);
      return;
    }

    if (videoPeekMode === "pinned") {
      if (videoPeekHideTimerRef.current !== null) {
        window.clearTimeout(videoPeekHideTimerRef.current);
        videoPeekHideTimerRef.current = null;
      }
      if (!videoPeekDismissedRef.current) {
        const videoEl = mediaContext?.videoElementRef?.current;
        if (videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
          setVideoPeekAspect(videoEl.videoWidth / videoEl.videoHeight);
        }
        setShowVideoPeek(true);
      }
      return;
    }

    // "playback" mode
    if (isTrackingSegment) {
      if (videoPeekDismissedRef.current) return;
      if (videoPeekHideTimerRef.current !== null) {
        window.clearTimeout(videoPeekHideTimerRef.current);
        videoPeekHideTimerRef.current = null;
      }
      const videoEl = mediaContext?.videoElementRef?.current;
      if (videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        setVideoPeekAspect(videoEl.videoWidth / videoEl.videoHeight);
      }
      if (videoPeekProgressRef.current) {
        videoPeekProgressRef.current.style.transform = "scaleX(0)";
      }
      setShowVideoPeek(true);
    } else if (showVideoPeek) {
      if (videoPeekHideTimerRef.current !== null) {
        window.clearTimeout(videoPeekHideTimerRef.current);
      }
      videoPeekHideTimerRef.current = window.setTimeout(() => {
        videoPeekHideTimerRef.current = null;
        setShowVideoPeek(false);
      }, 450);
    }

    return () => {
      if (videoPeekHideTimerRef.current !== null) {
        window.clearTimeout(videoPeekHideTimerRef.current);
        videoPeekHideTimerRef.current = null;
      }
    };
  }, [isOpen, isTrackingSegment, showVideoPeek, videoPeekMode, mediaContext?.mediaType, mediaContext?.videoElementRef]);

  // Live zero-overhead canvas mirror of the active <video> element (no second stream, no audio echo)
  useEffect(() => {
    if (!showVideoPeek || !isOpen || mediaContext?.mediaType !== "video") return;
    let rafId = 0;

    const drawFrame = () => {
      const videoEl = mediaContextRef.current?.videoElementRef?.current;
      const canvas = videoPeekCanvasRef.current;
      if (videoEl && canvas && videoEl.readyState >= 2 && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        const vw = videoEl.videoWidth;
        const vh = videoEl.videoHeight;
        const ratio = vw / vh;
        const maxSide = 640;
        const targetW = ratio >= 1 ? maxSide : Math.max(180, Math.round(maxSide * ratio));
        const targetH = ratio >= 1 ? Math.max(180, Math.round(maxSide / ratio)) : maxSide;
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          setVideoPeekAspect((prev) => (Math.abs(prev - ratio) > 0.02 ? ratio : prev));
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          try {
            ctx.drawImage(videoEl, 0, 0, targetW, targetH);
          } catch {
            // Silently ignore transient decode frame issues
          }
        }
      }
      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [showVideoPeek, isOpen, mediaContext?.mediaType]);

  const playActiveMediaSegmentWithTrack = () => {
    if (mediaContext?.onPlayMediaSegment && mediaContext.cueStartTime !== undefined) {
      if (isTrackingSegment) {
        mediaContext.onStopMediaSegment?.();
        segmentSmoothRatioRef.current = 0;
        segmentLastRafMsRef.current = 0;
        if (segmentTrackFillRef.current) {
          segmentTrackFillRef.current.style.transform = "scaleX(0)";
        }
        setIsTrackingSegment(false);
        return;
      }
      const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
      const preSnap = mediaContextRef.current?.getPlaybackSnapshot?.();
      segmentPlayStartedAtRef.current = nowMs;
      segmentSmoothRatioRef.current = 0;
      segmentLastRafMsRef.current = nowMs;
      hasObservedSegmentPlayingRef.current = false;
      beginPlaybackSeekHold(
        segmentClockRef.current,
        mediaContext.cueStartTime,
        nowMs,
        preSnap?.currentTime
      );
      if (segmentTrackFillRef.current) {
        segmentTrackFillRef.current.style.transform = "scaleX(0)";
      }
      videoPeekDismissedRef.current = false;
      setIsTrackingSegment(true);
      mediaContext.onPlayMediaSegment(mediaContext.cueStartTime, mediaContext.cueEndTime);
    } else {
      handlePlayChatVoice(card.frontText, card.frontLang || "de");
    }
  };

  // Dedicated Chat Audio Player that respects selectedVoice from chat settings
  const handlePlayChatVoice = (text: string, customLang?: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;
    const lang = customLang || card.frontLang || folderInfo?.targetLanguage || "de";
    
    if (selectedVoice && selectedVoice !== "default") {
      // User explicitly picked a voice for the chat (e.g. Thorsten Emotional, Ramona, Ryan, Google, Gradio, etc.)
      speakClient(cleanText, lang, selectedVoice);
    } else if (onPlayPronunciation) {
      // Fall back to card's active voice target (primary or secondary)
      onPlayPronunciation(cleanText, lang);
    } else {
      speakClient(cleanText, lang);
    }
  };

  const executeChatRequest = async (
    query: string,
    shouldIncludeImages: boolean,
    baseHistoryMessages: ReviewChatMessage[],
    forceConcise: boolean = false,
    omitHistory: boolean = false
  ) => {
    setIsLoading(true);
    try {
      const customGeminiKey = localStorage.getItem("gemini_api_key") || localStorage.getItem("settings_gemini_api_key") || "";
      const customGroqKey = localStorage.getItem("groq_api_key") || localStorage.getItem("settings_groq_api_key") || "";

      const historyPayload = omitHistory
        ? []
        : baseHistoryMessages
            .filter((m) => !m.isError && !m.id.startsWith("err-") && !m.content.startsWith("⚠️ تعذر إكمال الطلب"))
            .slice(-28)
            .map((m) => ({
              role: m.role,
              content: m.content
            }));

      const isFreeSessionPayload = Boolean(
        isFreeMode ||
        (!mediaContext && !challengeContext && !(card as any).isSpokenChallenge && !card.frontText?.trim())
      );

      const res = await fetch("/api/ai/review-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isFreeSessionPayload
            ? {
                isFreeMode: true,
                targetLanguage: card.frontLang || folderInfo?.targetLanguage || "de",
                sourceLanguage: card.backLang || folderInfo?.sourceLanguage || "ar"
              }
            : {
                card: {
                  id: card.id,
                  frontText: card.frontText,
                  backText: card.backText,
                  translationHint: card.translationHint,
                  correctArticle: card.correctArticle,
                  pluralText: card.pluralText,
                  frontLang: card.frontLang,
                  backLang: card.backLang,
                  ...((card as ReviewChatCardItem).characterName
                    ? { characterName: (card as ReviewChatCardItem).characterName }
                    : {}),
                  ...((card as ReviewChatCardItem).characterGender
                    ? { characterGender: (card as ReviewChatCardItem).characterGender }
                    : {})
                },
                previousCards: (previousCards || []).slice(-5).map((c) => {
                  const item = c as ReviewChatCardItem;
                  return {
                    frontText: c.frontText,
                    backText: c.backText,
                    translationHint: c.translationHint,
                    correctArticle: c.correctArticle,
                    ...(item.characterName ? { characterName: item.characterName } : {}),
                    ...(item.characterGender ? { characterGender: item.characterGender } : {})
                  };
                }),
                nextCards: (nextCards || []).slice(0, 5).map((c) => {
                  const item = c as ReviewChatCardItem;
                  return {
                    frontText: c.frontText,
                    backText: c.backText,
                    translationHint: c.translationHint,
                    correctArticle: c.correctArticle,
                    ...(item.characterName ? { characterName: item.characterName } : {}),
                    ...(item.characterGender ? { characterGender: item.characterGender } : {})
                  };
                }),
                folderInfo: {
                  name: folderInfo?.name || (mediaContext ? mediaContext.mediaTitle : "مجموعة البطاقات"),
                  description: folderInfo?.description || (mediaContext ? `مقطع ${mediaContext.mediaType === 'audio' ? 'صوتي' : 'فيديو'}` : ""),
                  targetLanguage: card.frontLang || folderInfo?.targetLanguage || "de",
                  sourceLanguage: card.backLang || folderInfo?.sourceLanguage || "ar"
                },
                mediaInfo: mediaContext ? {
                  id: mediaContext.mediaId,
                  title: mediaContext.mediaTitle,
                  originalName: mediaContext.originalName,
                  type: mediaContext.mediaType,
                  duration: mediaContext.duration,
                  cueStartTime: mediaContext.cueStartTime,
                  cueEndTime: mediaContext.cueEndTime
                } : undefined,
                challengeContext: challengeContext || ((card as any).isSpokenChallenge ? {
                  isChallengeMode: true,
                  grammarFocus: (card as any).grammarFocus,
                  cefrLevel: (card as any).cefrLevel,
                  vocabularyUsed: (card as any).vocabularyUsed
                } : undefined),
                isFreeMode: false
              }),
          chatHistory: historyPayload,
          message: query,
          includeImages: shouldIncludeImages,
          selectedModel: selectedModel,
          responseLength: forceConcise ? "concise" : responseLength,
          useStructuredTemplate: forceConcise ? false : useStructuredTemplate,
          geminiApiKey: customGeminiKey,
          groqApiKey: customGroqKey
        })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `خطأ في الخادم (${res.status})`);
      }

      const data = await res.json();
      const aiReply: ReviewChatMessage = {
        id: `ai-${Date.now()}`,
        role: "assistant",
        content: data.reply || "لم أستطع صياغة رد واضح، يرجى المحاولة ثانية.",
        modelUsed: data.usedModel || selectedModel,
        timestamp: Date.now()
      };

      setMessages((prev) => [...prev.slice(-29), aiReply]);
    } catch (err: any) {
      const errorMsg: ReviewChatMessage = {
        id: `err-${Date.now()}`,
        role: "assistant",
        content: `⚠️ تعذر إكمال الطلب: ${err.message || "يرجى التحقق من اتصالك بالإنترنت أو مفتاح الـ API."}`,
        timestamp: Date.now(),
        isError: true,
        retryPayload: {
          query,
          includeImages: shouldIncludeImages,
          forceConcise,
          omitHistory
        }
      };
      setMessages((prev) => [...prev.slice(-29), errorMsg]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendMessage = async (
    textToSend?: string,
    forceImages?: boolean,
    forceConcise: boolean = false,
    omitHistory: boolean = false
  ) => {
    const query = (textToSend !== undefined ? textToSend : inputMessage).trim();
    if (!query || isLoading) return;

    // Pause active video/audio playback whenever a quick prompt shortcut is clicked
    if (omitHistory) {
      const snap = mediaContextRef.current?.getPlaybackSnapshot?.();
      if (isTrackingSegment || (snap && !snap.paused)) {
        mediaContextRef.current?.onStopMediaSegment?.();
      }
      if (isTrackingSegment) {
        segmentSmoothRatioRef.current = 0;
        segmentLastRafMsRef.current = 0;
        if (segmentTrackFillRef.current) {
          segmentTrackFillRef.current.style.transform = "scaleX(0)";
        }
        setIsTrackingSegment(false);
      }
    }

    const shouldIncludeImages = Boolean(forceImages || isImageMode);
    const baseHistory = omitHistory ? [] : messages.slice(-28);

    const userMsg: ReviewChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: query,
      timestamp: Date.now()
    };

    setMessages((prev) => [...prev.slice(-29), userMsg]);
    setInputMessage("");

    await executeChatRequest(query, shouldIncludeImages, baseHistory, forceConcise, omitHistory);
  };

  const handleRetryMessage = async (errorMsg: ReviewChatMessage) => {
    if (isLoading) return;

    const errIdx = messages.findIndex((m) => m.id === errorMsg.id);
    let precedingUserIdx = -1;
    if (errIdx > 0) {
      for (let i = errIdx - 1; i >= 0; i--) {
        if (messages[i].role === "user") {
          precedingUserIdx = i;
          break;
        }
      }
    }

    const queryToRetry = (
      errorMsg.retryPayload?.query ||
      (precedingUserIdx >= 0 ? messages[precedingUserIdx].content : "")
    ).trim();

    if (!queryToRetry) return;

    const retryIncludeImages =
      errorMsg.retryPayload?.includeImages !== undefined
        ? errorMsg.retryPayload.includeImages
        : isImageMode;
    const retryForceConcise = Boolean(errorMsg.retryPayload?.forceConcise);
    const retryOmitHistory = Boolean(errorMsg.retryPayload?.omitHistory);

    const baseHistory = retryOmitHistory
      ? []
      : precedingUserIdx >= 0
        ? messages.slice(0, precedingUserIdx)
        : errIdx >= 0
          ? messages.slice(0, errIdx)
          : messages;

    setMessages((prev) => prev.filter((m) => m.id !== errorMsg.id));
    await executeChatRequest(queryToRetry, retryIncludeImages, baseHistory, retryForceConcise, retryOmitHistory);
  };

  // Create flashcard from token with smart AI backend call & DB sync
  const handleCreateCardFromToken = async (tokenText: string) => {
    const customGeminiKey = localStorage.getItem("gemini_api_key") || localStorage.getItem("settings_gemini_api_key") || "";
    const customGroqKey = localStorage.getItem("groq_api_key") || localStorage.getItem("settings_groq_api_key") || "";
    const langToUse = card.frontLang === "de" ? "German" : "English";

    try {
      const res = await fetch("/api/ai/make-card-from-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quotedText: tokenText,
          targetLanguage: langToUse,
          geminiApiKey: customGeminiKey,
          groqApiKey: customGroqKey,
          model: selectedModel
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

      // Determine target folder: current folder or folder named "بطاقات"
      let cachedFolders: Folder[] = [];
      let cachedCards: Flashcard[] = [];
      try {
        cachedFolders = JSON.parse(localStorage.getItem("cached_folders") || "[]");
        cachedCards = JSON.parse(localStorage.getItem("cached_cards") || "[]");
      } catch (e) {}

      let targetFolderId = card.folderId;
      if (!targetFolderId) {
        const existingFolder = cachedFolders.find((f) => f.name && f.name.trim().toLowerCase() === "بطاقات");
        if (existingFolder) {
          targetFolderId = existingFolder.id;
        } else {
          const newFolder: Folder = {
            id: `folder-${Date.now()}`,
            name: "بطاقات",
            description: "",
            color: "#3b82f6",
            frontLang: card.frontLang || "de",
            backLang: "ar",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          };
          cachedFolders = [newFolder, ...cachedFolders];
          targetFolderId = newFolder.id;
        }
      }

      const newCard: Flashcard = {
        ...cardData,
        id: `card-${Date.now()}`,
        folderId: targetFolderId,
        createdAt: new Date().toISOString(),
        streak: 0
      };

      const updatedCards = [newCard, ...cachedCards];

      // Save to localStorage & database
      try {
        localStorage.setItem("cached_folders", JSON.stringify(cachedFolders));
        localStorage.setItem("cached_cards", JSON.stringify(updatedCards));
      } catch (e) {}

      fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folders: cachedFolders, cards: updatedCards })
      }).catch(console.error);

      setToastMessage(`تمت إضافة البطاقة "${newCard.frontText}" بنجاح إلى المجلد 🎴`);
      setTimeout(() => setToastMessage(null), 3500);
    } catch (err) {
      console.warn("Fallback local card creation:", err);
      // Fallback local card
      const matchArt = tokenText.trim().match(/^(der|die|das)\s+(.+)$/i);
      let cleanFront = tokenText.trim();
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

      let cachedFolders: Folder[] = [];
      let cachedCards: Flashcard[] = [];
      try {
        cachedFolders = JSON.parse(localStorage.getItem("cached_folders") || "[]");
        cachedCards = JSON.parse(localStorage.getItem("cached_cards") || "[]");
      } catch (e) {}

      const newCard: Flashcard = {
        id: `card-${Date.now()}`,
        folderId: card.folderId || (cachedFolders[0]?.id || ""),
        frontText: cleanFront,
        frontLang: card.frontLang || "de",
        backText: tokenText.trim(),
        backLang: "ar",
        translationHint: "بطاقة مضافة من جلسة المراجعة الذكية",
        isArticleMode: !!articleFound,
        correctArticle: articleFound,
        frontImage: `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanFront)}%20clear%20photo%20isolated%20educational?width=512&height=512&nologo=true`,
        autoImageCandidates: [`https://image.pollinations.ai/prompt/${encodeURIComponent(cleanFront)}%20clear%20photo%20isolated%20educational?width=512&height=512&nologo=true`],
        difficulty: "medium",
        createdAt: new Date().toISOString(),
        streak: 0
      };

      const updatedCards = [newCard, ...cachedCards];
      try {
        localStorage.setItem("cached_cards", JSON.stringify(updatedCards));
      } catch (e) {}

      fetch("/api/data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folders: cachedFolders, cards: updatedCards })
      }).catch(console.error);

      setToastMessage(`تمت إضافة البطاقة "${tokenText}" بنجاح 🎴`);
      setTimeout(() => setToastMessage(null), 3500);
    }
  };

  const handleClearHistory = () => {
    setMessages([]);
    try {
      localStorage.removeItem(`review_chat_history_${card.id}`);
    } catch {}
    setConfirmClearChat(false);
    setIsHeaderMenuOpen(false);
    setToastMessage("تم مسح سجل المحادثة");
    setTimeout(() => setToastMessage(null), 2500);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Lightbox error skip handler for blocked or failed images
  const handleLightboxImageError = (failedUrl: string) => {
    if (!failedUrl) return;
    markBrokenChatImage(failedUrl);
    setActiveLightbox((prev) => {
      if (!prev) return null;
      const filtered = (prev.images || [prev.url]).filter((u) => u !== failedUrl && !brokenChatImagesSet.has(u));
      if (filtered.length === 0) return null;
      const nextIdx = prev.currentIndex >= filtered.length ? Math.max(0, filtered.length - 1) : prev.currentIndex;
      return {
        ...prev,
        images: filtered,
        currentIndex: nextIdx,
        url: filtered[nextIdx] || filtered[0]
      };
    });
  };

  // Lightbox flip handlers
  const handleLightboxPrev = () => {
    if (!activeLightbox || !activeLightbox.images || activeLightbox.images.length <= 1) return;
    setActiveLightbox((prev) => {
      if (!prev) return null;
      const newIdx = prev.currentIndex > 0 ? prev.currentIndex - 1 : prev.images.length - 1;
      return {
        ...prev,
        currentIndex: newIdx,
        url: prev.images[newIdx] || prev.url
      };
    });
  };

  const handleLightboxNext = () => {
    if (!activeLightbox || !activeLightbox.images || activeLightbox.images.length <= 1) return;
    setActiveLightbox((prev) => {
      if (!prev) return null;
      const newIdx = prev.currentIndex < prev.images.length - 1 ? prev.currentIndex + 1 : 0;
      return {
        ...prev,
        currentIndex: newIdx,
        url: prev.images[newIdx] || prev.url
      };
    });
  };

  // Preload lightbox images dynamically
  useEffect(() => {
    if (activeLightbox?.images && activeLightbox.images.length > 0) {
      preloadImageUrls(activeLightbox.images, 10);
    }
  }, [activeLightbox?.images]);

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (!activeLightbox) return;
    const handleLightboxKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveLightbox(null);
      } else if (e.key === "ArrowLeft") {
        handleLightboxNext();
      } else if (e.key === "ArrowRight") {
        handleLightboxPrev();
      }
    };
    window.addEventListener("keydown", handleLightboxKeyDown);
    return () => window.removeEventListener("keydown", handleLightboxKeyDown);
  }, [activeLightbox]);

  // Lightbox gesture navigation identical to ReviewSession
  const getSwipeSensitivity = () => {
    try {
      const saved = localStorage.getItem("settings_swipe_sensitivity");
      if (saved) {
        const val = Number(saved);
        if (!isNaN(val) && val > 0) return val;
      }
    } catch (e) {}
    return 30;
  };

  const lightboxTouchStartX = useRef<number | null>(null);
  const lightboxTouchStartY = useRef<number | null>(null);
  const isLightboxSwiping = useRef<boolean>(false);
  const lightboxSwipeTriggered = useRef<boolean>(false);
  const lightboxGestureDirection = useRef<'none' | 'horizontal' | 'vertical'>('none');

  const handleLightboxTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    lightboxTouchStartX.current = touch.clientX;
    lightboxTouchStartY.current = touch.clientY;
    isLightboxSwiping.current = true;
    lightboxSwipeTriggered.current = false;
    lightboxGestureDirection.current = 'none';
  };

  const handleLightboxTouchMove = (e: React.TouchEvent) => {
    if (!lightboxTouchStartX.current || !lightboxTouchStartY.current || !isLightboxSwiping.current) return;
    const touch = e.touches[0];
    const diffX = touch.clientX - lightboxTouchStartX.current;
    const diffY = touch.clientY - lightboxTouchStartY.current;
    const sensitivity = getSwipeSensitivity();

    if (lightboxGestureDirection.current === 'none') {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 8 || absY > 8) {
        if (absX > absY) {
          lightboxGestureDirection.current = 'horizontal';
        } else {
          lightboxGestureDirection.current = 'vertical';
        }
      }
      return;
    }

    if (lightboxGestureDirection.current === 'vertical') {
      // Swipe down to exit (same as ReviewSession fullscreen)
      if (diffY > sensitivity * 1.4) {
        e.stopPropagation();
        lightboxSwipeTriggered.current = true;
        isLightboxSwiping.current = false;
        setActiveLightbox(null);
      }
    } else if (lightboxGestureDirection.current === 'horizontal') {
      // Horizontal swipe to navigate previous / next continuously
      if (Math.abs(diffX) > sensitivity) {
        e.stopPropagation();
        lightboxSwipeTriggered.current = true;
        // Update anchor position to allow effortless consecutive multi-image flips in one swipe!
        lightboxTouchStartX.current = touch.clientX;
        lightboxTouchStartY.current = touch.clientY;
        if (diffX > 0) {
          handleLightboxPrev();
        } else {
          handleLightboxNext();
        }
      }
    }
  };

  const handleLightboxTouchEnd = (e: React.TouchEvent) => {
    // If not already triggered during move, check final flick
    if (
      !lightboxSwipeTriggered.current &&
      lightboxTouchStartX.current !== null &&
      lightboxGestureDirection.current === 'horizontal'
    ) {
      const endX = e.changedTouches[0].clientX;
      const diffX = endX - lightboxTouchStartX.current;
      const sensitivity = getSwipeSensitivity();
      if (Math.abs(diffX) > sensitivity * 0.8) {
        if (diffX > 0) {
          handleLightboxPrev();
        } else {
          handleLightboxNext();
        }
      }
    }
    isLightboxSwiping.current = false;
    lightboxTouchStartX.current = null;
    lightboxTouchStartY.current = null;
    lightboxGestureDirection.current = 'none';
  };

  const lightboxMouseStartX = useRef<number | null>(null);
  const lightboxMouseStartY = useRef<number | null>(null);
  const isLightboxMouseDown = useRef<boolean>(false);

  const handleLightboxMouseDown = (e: React.MouseEvent) => {
    lightboxMouseStartX.current = e.clientX;
    lightboxMouseStartY.current = e.clientY;
    isLightboxMouseDown.current = true;
    lightboxSwipeTriggered.current = false;
    lightboxGestureDirection.current = 'none';
  };

  const handleLightboxMouseMove = (e: React.MouseEvent) => {
    if (!lightboxMouseStartX.current || !lightboxMouseStartY.current || !isLightboxMouseDown.current) return;
    const diffX = e.clientX - lightboxMouseStartX.current;
    const diffY = e.clientY - lightboxMouseStartY.current;
    const sensitivity = getSwipeSensitivity();

    if (lightboxGestureDirection.current === 'none') {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 8 || absY > 8) {
        if (absX > absY) {
          lightboxGestureDirection.current = 'horizontal';
        } else {
          lightboxGestureDirection.current = 'vertical';
        }
      }
      return;
    }

    if (lightboxGestureDirection.current === 'vertical') {
      if (diffY > sensitivity * 1.4) {
        e.stopPropagation();
        lightboxSwipeTriggered.current = true;
        isLightboxMouseDown.current = false;
        setActiveLightbox(null);
      }
    } else if (lightboxGestureDirection.current === 'horizontal') {
      if (Math.abs(diffX) > sensitivity) {
        e.stopPropagation();
        lightboxSwipeTriggered.current = true;
        lightboxMouseStartX.current = e.clientX;
        lightboxMouseStartY.current = e.clientY;
        if (diffX > 0) {
          handleLightboxPrev();
        } else {
          handleLightboxNext();
        }
      }
    }
  };

  const handleLightboxMouseUp = (e: React.MouseEvent) => {
    if (
      !lightboxSwipeTriggered.current &&
      lightboxMouseStartX.current !== null &&
      lightboxGestureDirection.current === 'horizontal'
    ) {
      const diffX = e.clientX - lightboxMouseStartX.current;
      const sensitivity = getSwipeSensitivity();
      if (Math.abs(diffX) > sensitivity * 0.8) {
        if (diffX > 0) {
          handleLightboxPrev();
        } else {
          handleLightboxNext();
        }
      }
    }
    isLightboxMouseDown.current = false;
    lightboxMouseStartX.current = null;
    lightboxMouseStartY.current = null;
    lightboxGestureDirection.current = 'none';
  };

  const handleLightboxMouseLeave = () => {
    isLightboxMouseDown.current = false;
    lightboxMouseStartX.current = null;
    lightboxMouseStartY.current = null;
    lightboxGestureDirection.current = 'none';
  };

  if (!isOpen) return null;

  const formatSeconds = (sec?: number) => {
    if (sec === undefined || isNaN(sec)) return "00:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const isChallenge = Boolean(challengeContext?.isChallengeMode || (card as any).isSpokenChallenge);
  const isFreeSession = Boolean(isFreeMode || (!isChallenge && !mediaContext && !card.frontText?.trim()));
  const isStandaloneWorkspace = Boolean(embedded && isFreeMode && !isOverlayPanel);

  const quickPrompts = isFreeSession
    ? [
        { icon: "💡", label: "شرح قاعدة بإيجاز", prompt: "اشرح لي باختصار شديد أهم قاعدة نحوية أساسية لبناء جملة صحيحة مع مثال سريع دون مقدمات." },
        { icon: "✍️", label: "تصحيح جملتي", prompt: "سأكتب لك جملة؛ صححها لي باختصار شديد واقترح أقرب صياغة طبيعية عند الناطقين الأصليين." },
        { icon: "🔍", label: "الفرق بين كلمتين", prompt: "كيف أميّز باختصار شديد بين الكلمات المتشابهة في المعنى؟ أعطني مثالاً مباشراً وسريعاً." },
        { icon: "🗣️", label: "عبارات يومية شائعة", prompt: "أعطني باختصار شديد 3 عبارات يومية شائعة في المحادثات الواقعية مع ترجمتها." }
      ]
    : [
        {
          icon: "🌐",
          label: "باختصار",
          prompt: "ترجم هذه الجملة إلى العربية ترجمة طبيعية ومباشرة بأقصى اختصار ممكن، دون أي مقدمات أو شروحات إضافية."
        },
        {
          icon: "🧩",
          label: "ترجمة كمجموعات",
          prompt: "فصّص الجملة على شكل مجموعات وتراكيب مترابطة (Chunks / Compositions) وليس كلمة بكلمة، واشرح معنى كل مجموعة باختصار شديد ومباشر دون مقدمات أو إطالة."
        },
        {
          icon: "🎯",
          label: "أهم المصطلحات",
          prompt: "ترجم باختصار شديد المصطلحات والكلمات الأساسية المحورية فقط في هذه الجملة (الكلمات التي عليها التركيز والثقل الدلالي)، وتجاهل الكلمات الثانوية والحشو دون أي مقدمات."
        },
        {
          icon: "✨",
          label: "ترجمة عبيدة",
          prompt: "أجب نصياً فقط دون صور وبأقصى اختصار وبدون أي مقدمات، والتزم بهذا الترتيب حرفياً:\n1) اكتب الجملة الأصلية كما هي في السطر الأول.\n2) تحتها مباشرة اكتب ترجمتها العربية الطبيعية.\n3) في السطر التالي ضع خطاً فاصلاً (---).\n4) تحت الخط ترجم باختصار شديد المصطلحات والكلمات الأساسية المحورية فقط في الجملة (تجاهل الكلمات الثانوية والحشو)."
        },
        {
          icon: "🗣️",
          label: "بالعراقي فص فص",
          prompt: "اشرحلي هاي الجملة باللهجة العراقية اليومية البسيطة والطبيعية (مو فصحى أبداً) وبدون مقدمات، بهذا الترتيب:\n1) المعنى الكلي بالعراقي: شلون تنكال بالحجي اليومي الطبيعي بحيث يوصل الإحساس الحقيقي للجملة.\n2) تفصيص فص فص: قسّم الجملة أجزاء صغيرة/كلمات وترجم كل جزء بالعراقي.\n3) وإذا أكو أي كلمة معينة أو أداة حشو ونكهة (مثل doch / mal / halt / eben / just / well / actually أو غيرها)، اكتب بين قوسين شنو أضافت من معنى أو \"سبايسي\" وإحساس للجملة (تلطيف، استغراب، تذكير، تهوين، إلحاح...) بأسلوب كلش بسيط يوصل الفكرة فوراً."
        },
        {
          icon: "🧱",
          label: "بناء تدريجي",
          prompt: "اشرح الجملة خطوة بخطوة بطريقة (الإخفاء والتكشيف التدريجي) وبأقصى اختصار، دون أي مقدمات أو خواتيم.\n\nالقواعد الصارمة:\n1) حافظ على الترتيب الأصلي للكلمات الألمانية من اليسار إلى اليمين 100% كما وردت في الجملة (ممنوع تقديم أو تأخير أو قلب موضع أي كلمة، وممنوع حذف أي كلمة).\n2) ترتيب \"إظهار\" الكلمات يتبع وضوح المعنى الطبيعي (لا يُشترط البدء بالفاعل دائماً؛ يمكنك البدء بأداة الاستفهام أو الظرف أو الفعل أو النواة الأساسية الأنسب لفهم الجملة)، ثم أظهر باقي العناصر تدريجياً وانتهِ بأدوات النكهة والتخفيف إن وجدت (مثل mal / nur / doch).\n3) في كل خطوة: أبقِ الكلمات الظاهرة من الخطوة السابقة في مواقعها الأصلية، وضع \"...\" فقط مكان كلمة أو كلمات مخفية فعلياً (ممنوع وضع \"...\" بين كلمتين متجاورتين في الجملة الأصلية).\n4) الخطوة الأخيرة يجب أن تطابق الجملة الأصلية حرفياً بنسبة 100%، مع ترجمة عربية طبيعية مختصرة لما ظهر في كل خطوة.\n\nمثال 1: \"Ich werde ihn mal suchen.\"\n1. \"Ich ... suchen\": أنا ... أبحث (النواة الأساسية).\n2. \"Ich ... ihn ... suchen\": أنا ... عنه أبحث (المفعول به).\n3. \"Ich werde ihn ... suchen\": أنا سوف أبحث عنه (الفعل المساعد — بدون ... بين werde و ihn لأنهما متجاورتان).\n4. \"Ich werde ihn mal suchen.\": سأبحث عنه قليلاً / دعني أبحث عنه (إضافة \"mal\").\n\nمثال 2 (جملة استفهام): \"Wo Tom nur bleibt.\"\n1. \"Wo ... bleibt\": أين ... يتأخر (أداة الاستفهام والفعل).\n2. \"Wo Tom ... bleibt\": أين توم ... يتأخر (الفاعل).\n3. \"Wo Tom nur bleibt.\": أين يا ترى يتأخر توم؟ (إضافة \"nur\").\n\nمثال 3 (ظرف وفعل قبل الفاعل — لا تقلب الترتيب الألماني!): \"Heute kommt er sicher.\"\n1. \"... kommt er ...\": يأتي هو (الفعل والفاعل بموقعهما الأصلي).\n2. \"Heute kommt er ...\": اليوم يأتي هو (ظرف الزمان).\n3. \"Heute kommt er sicher.\": اليوم سيأتي بالتأكيد (اكتمال الجملة).\n\nالآن طبّق نفس القواعد حرفياً وبأقصى اختصار على جملة المقطع الحالية فقط، بدون أي كلام قبل القائمة أو بعدها."
        }
      ];

  const imageQuickPrompts = (mediaContext || isChallenge) ? [
    {
      icon: "🖼️",
      label: isChallenge ? "شرح بصري لجملة التحدي" : "شرح بصري للمشهد مع صور",
      prompt: `اشرح لي الجملة "${card.frontText}" بالتفصيل مع إرفاق صور توضيحية عالية الجودة للأشياء والمفاهيم المرتبطة بسياقها.`
    },
    {
      icon: "🧩",
      label: "صور للمفاهيم والكلمات الرئيسية",
      prompt: `اعرض لي صوراً توضيحية للمفردات والمفاهيم الرئيسية في "${card.frontText}" مع تسمية ونطق كل جزء باللغة ${card.frontLang === 'de' ? 'الألمانية' : 'الإنجليزية'}.`
    },
    {
      icon: "📸",
      label: "صور لمواقف وسياقات الاستخدام",
      prompt: `أريد صوراً توضيحية لمواقف وسياقات واقعية تُستخدم فيها هذه العبارة "${card.frontText}" في الحياة اليومية.`
    },
    {
      icon: "⚖️",
      label: "مقارنة بصرية بالصور",
      prompt: `قارن بالصور التوضيحية بين معاني ومفردات "${card.frontText}" وتطبيقاتها الحياتية المختلفة.`
    }
  ] : isFreeSession ? [
    {
      icon: "🖼️",
      label: "شرح مفردات يومية بالصور",
      prompt: "اشرح لي مفردات أساسية في الحياة اليومية مع إرفاق صور توضيحية عالية الجودة لكل كلمة."
    },
    {
      icon: "🧩",
      label: "صور لمفردات مترابطة",
      prompt: "اعرض لي صوراً توضيحية لمجموعة مفردات مترابطة في موضوع يومي مع تسمية ونطق كل عنصر."
    },
    {
      icon: "📸",
      label: "صور لمواقف حوارية شائعة",
      prompt: "أريد صوراً توضيحية لمواقف وسياقات واقعية مع أهم العبارات المستخدمة في الحياة اليومية."
    },
    {
      icon: "⚖️",
      label: "مقارنة بصرية بالصور",
      prompt: "قارن بالصور التوضيحية بين كلمات متقاربة في المعنى مع أمثلة سياقية واضحة."
    }
  ] : [
    {
      icon: "🖼️",
      label: "شرح بصري شامل مع صور",
      prompt: `اشرح لي الكلمة "${card.correctArticle ? card.correctArticle + ' ' : ''}${card.frontText}" بالتفصيل مع إرفاق صور توضيحية عالية الجودة للأشياء والمفاهيم المرتبطة بها.`
    },
    {
      icon: "🧩",
      label: "صور لمكونات وأجزاء الكلمة",
      prompt: `اعرض لي صوراً توضيحية لمكونات وتفاصيل "${card.frontText}" مع تسمية ونطق كل جزء باللغة ${card.frontLang === 'de' ? 'الألمانية' : 'الإنجليزية'}.`
    },
    {
      icon: "📸",
      label: "صور لسياقات الاستخدام الواقعية",
      prompt: `أريد صوراً توضيحية لمواقف وسياقات استخدام "${card.frontText}" في الحياة اليومية مع أمثلة عملية.`
    },
    {
      icon: "⚖️",
      label: "مقارنة مرئية بالصور مع كلمات مشابهة",
      prompt: `قارن بالصور التوضيحية بين "${card.frontText}" وأقرب الكلمات المشابهة أو المرادفات مع توضيح الفروقات بدقة.`
    }
  ];

  const activePresetObj =
    TEMP_DARK_STYLE_PRESETS.find((p) => p.id === tempDarkSelection.presetId) || TEMP_DARK_STYLE_PRESETS[0];

  const isPresetCustomized =
    activePresetObj.selection.surfaceId !== tempDarkSelection.surfaceId ||
    activePresetObj.selection.userBubbleId !== tempDarkSelection.userBubbleId ||
    activePresetObj.selection.buttonAccentId !== tempDarkSelection.buttonAccentId ||
    activePresetObj.selection.headingBoldId !== tempDarkSelection.headingBoldId ||
    activePresetObj.selection.bodyTextId !== tempDarkSelection.bodyTextId ||
    activePresetObj.selection.quoteWordId !== tempDarkSelection.quoteWordId ||
    activePresetObj.selection.subAccentId !== tempDarkSelection.subAccentId ||
    activePresetObj.selection.tableImageId !== tempDarkSelection.tableImageId;

  const handleCopyDarkStyleSummary = () => {
    const summaryText = [
      `الستايل الأساسي: ${activePresetObj.name} (${activePresetObj.id})${isPresetCustomized ? " [مخصّص]" : ""}`,
      `- الخلفية والسطوح: ${activeDarkTheme.surface.label} (${activeDarkTheme.surface.id})`,
      `- رسالة المستخدم: ${activeDarkTheme.userBubble.label} (${activeDarkTheme.userBubble.id})`,
      `- الأزرار والأيقونات: ${activeDarkTheme.buttonAccent.label} (${activeDarkTheme.buttonAccent.id})`,
      `- العناوين والغامق: ${activeDarkTheme.headingBold.label} (${activeDarkTheme.headingBold.id})`,
      `- النص الأساسي: ${activeDarkTheme.bodyText.label} (${activeDarkTheme.bodyText.id})`,
      `- الكلمات المقتبسة: ${activeDarkTheme.quoteWord.label} (${activeDarkTheme.quoteWord.id})`,
      `- العناوين الفرعية والأكواد: ${activeDarkTheme.subAccent.label} (${activeDarkTheme.subAccent.id})`,
      `- الجداول والصور: ${activeDarkTheme.tableImage.label} (${activeDarkTheme.tableImage.id})`
    ].join("\n");
    try {
      navigator.clipboard.writeText(summaryText);
      setToastMessage("تم نسخ ملخص الشكل! الصقه في الدردشة لنثبّته.");
      setTimeout(() => setToastMessage(null), 3500);
    } catch {
      setToastMessage("تعذر النسخ التلقائي.");
      setTimeout(() => setToastMessage(null), 3500);
    }
  };

  const modalContent = (
    <div
      className={
        embedded
          ? `flex-1 h-full w-full flex flex-col min-h-0 min-w-0 select-none overflow-hidden bg-transparent`
          : `fixed inset-0 z-[99999] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-black/55 backdrop-blur-xs select-none ${enableChatAnimations ? "animate-fadeIn" : ""}`
      }
      data-embedded-chat-panel={embedded ? "true" : undefined}
      dir="rtl"
      onClick={(e) => e.stopPropagation()}
    >
      {/* High-Resolution Fullscreen Lightbox Modal with Touch/Drag Navigation */}
      <AnimatePresence>
        {activeLightbox && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1000002] bg-black/92 backdrop-blur-md flex flex-col items-center justify-center p-3 sm:p-6 select-none cursor-grab active:cursor-grabbing"
            onClick={(e) => {
              e.stopPropagation();
            }}
            onTouchStart={handleLightboxTouchStart}
            onTouchMove={handleLightboxTouchMove}
            onTouchEnd={handleLightboxTouchEnd}
            onMouseDown={handleLightboxMouseDown}
            onMouseMove={handleLightboxMouseMove}
            onMouseUp={handleLightboxMouseUp}
            onMouseLeave={handleLightboxMouseLeave}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setActiveLightbox(null);
              }}
              className="absolute top-4 right-4 sm:top-6 sm:right-6 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shadow-lg z-20 pointer-events-auto"
              title="إغلاق الصورة المكبرة"
            >
              <X className="w-5 h-5" />
            </button>

            <div
              className="w-full max-w-4xl h-[calc(var(--app-vh)*88)] flex flex-col items-center justify-between gap-4 select-none pointer-events-none"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="relative flex-1 min-h-0 w-full flex items-center justify-center pointer-events-none">
                <div className="relative w-full h-full flex items-center justify-center">
                  {(activeLightbox.images && activeLightbox.images.length > 0 ? activeLightbox.images : [activeLightbox.url]).map((imgUrl, idx) => (
                    <img
                      key={imgUrl + idx}
                      src={imgUrl}
                      alt={activeLightbox.caption || activeLightbox.query || "الصورة"}
                      loading="eager"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => handleLightboxImageError(imgUrl)}
                      onLoad={(e) => {
                        if (e.currentTarget.naturalWidth === 0) {
                          handleLightboxImageError(imgUrl);
                        }
                      }}
                      className={`absolute max-h-[calc(var(--app-vh)*72)] max-w-full object-contain rounded-2xl drop-shadow-[0_20px_35px_rgba(0,0,0,0.85)] pointer-events-none transition-opacity duration-200 ${
                        idx === (activeLightbox.currentIndex ?? 0) ? "opacity-100 z-10" : "opacity-0 z-0 pointer-events-none"
                      }`}
                    />
                  ))}
                </div>
              </div>

              {(activeLightbox.caption || activeLightbox.keyword) && (
                <div className="w-full max-w-xl shrink-0 bg-zinc-900/95 border border-zinc-700/70 rounded-2xl p-3.5 text-center space-y-2 shadow-2xl backdrop-blur-md pointer-events-auto">
                  {activeLightbox.caption && (
                    <div className="text-[13px] sm:text-sm font-medium text-white leading-relaxed line-clamp-2" dir="auto">
                      {activeLightbox.caption}
                    </div>
                  )}
                  {activeLightbox.keyword && (
                    <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-zinc-300">
                      <button
                        type="button"
                        onClick={() => {
                          handlePlayChatVoice(activeLightbox.keyword!, card.frontLang || "de");
                        }}
                        className="flex items-center gap-1.5 font-semibold text-white bg-[#004ac6] hover:bg-[#003da6] px-3 py-1.5 rounded-xl transition-colors cursor-pointer active:scale-95"
                      >
                        <span>{activeLightbox.keyword}</span>
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Toast Alert Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-[1000001] bg-emerald-600 text-white px-4 py-2 rounded-xl shadow-lg flex items-center gap-2 text-xs font-semibold"
          >
            <CheckCircle2 className="w-4 h-4 text-white" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Video Sentence Peek (video files only, configurable: pinned / playback / off) */}
      <AnimatePresence>
        {showVideoPeek && videoPeekMode !== "off" && mediaContext?.mediaType === "video" && mediaContext?.videoElementRef && (
          <div
            key="video-sentence-peek-anchor"
            className="fixed z-[1000000] top-3 left-1/2 -translate-x-1/2 w-[min(236px,calc(100vw-2rem))] min-[1260px]:top-1/2 min-[1260px]:-translate-y-1/2 min-[1260px]:translate-x-0 min-[1260px]:left-[calc(50%+352px)] min-[1260px]:right-auto min-[1260px]:w-[272px] xl:w-[300px] pointer-events-none"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.93, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 4 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => {
                e.stopPropagation();
                playActiveMediaSegmentWithTrack();
              }}
              className={`w-full rounded-2xl overflow-hidden bg-black/92 border shadow-2xl backdrop-blur-md group pointer-events-auto cursor-pointer ${
                isDarkChat ? "border-white/15 shadow-black/70" : "border-slate-900/15 shadow-slate-900/35"
              }`}
            >
              <div
                className="relative w-full bg-black overflow-hidden"
                style={{
                  aspectRatio: `${Math.max(0.56, Math.min(2.35, videoPeekAspect))}`,
                  maxHeight: "min(280px, 42vh)"
                }}
              >
                <canvas
                  ref={videoPeekCanvasRef}
                  className="w-full h-full object-contain block"
                />
                {!isTrackingSegment && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/15 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                    <div className="w-9 h-9 rounded-full bg-black/55 backdrop-blur-sm border border-white/20 flex items-center justify-center text-white">
                      <Play className="w-4 h-4 fill-current translate-x-[0.5px]" />
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    videoPeekDismissedRef.current = true;
                    if (videoPeekHideTimerRef.current !== null) {
                      window.clearTimeout(videoPeekHideTimerRef.current);
                      videoPeekHideTimerRef.current = null;
                    }
                    setShowVideoPeek(false);
                  }}
                  aria-label="إغلاق المعاينة"
                  className="absolute top-2 left-2 w-6 h-6 rounded-full bg-black/60 hover:bg-black/85 text-white/90 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <div dir="ltr" className="absolute inset-x-0 bottom-0 h-[3px] bg-white/15 overflow-hidden">
                  <div
                    ref={videoPeekProgressRef}
                    className={`h-full w-full origin-left will-change-transform ${isOverlayPanel ? "bg-white" : isDarkChat ? "bg-[#5EC6F2]" : "bg-[#3B82F6]"}`}
                    style={{ transform: "scaleX(0)" }}
                  />
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MAIN REDESIGNED MODAL SHELL (SKY-BLUE ON CHARCOAL) */}
      <motion.div
        initial={!embedded && enableChatAnimations ? { opacity: 0, scale: 0.96, y: 12 } : false}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={!embedded && enableChatAnimations ? { opacity: 0, scale: 0.96, y: 12 } : undefined}
        transition={!embedded && enableChatAnimations ? { duration: 0.18, ease: "easeOut" } : { duration: 0 }}
        className={`w-full ${
          isOverlayPanel || isStandaloneWorkspace
            ? "h-full rounded-none shadow-none border-0"
            : embedded
            ? "h-full rounded-2xl shadow-none border"
            : "max-w-2xl h-[calc(var(--app-vh)*94)] sm:h-[calc(var(--app-vh)*90)] max-h-[860px] rounded-2xl sm:rounded-3xl shadow-2xl border"
        } flex flex-col overflow-hidden relative font-['IBM_Plex_Sans_Arabic','Tajawal',system-ui,sans-serif] ${
          isDarkChat
            ? `${
                isOverlayPanel
                  ? "bg-transparent"
                  : isStandaloneWorkspace
                  ? activeDarkTheme.surface.shellBg
                  : embedded
                  ? "bg-[#14161A] border-white/[0.07]"
                  : `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder}`
              } text-[#F3F4F6]`
            : isOverlayPanel
            ? "bg-white/95 text-slate-900"
            : "bg-white border-[#dbe7fb] text-slate-900"
        }`}
        onClick={(e) => {
          e.stopPropagation();
          if (isHeaderMenuOpen) {
            setIsHeaderMenuOpen(false);
          }
        }}
      >
        {/* MINIMAL TOP HEADER (NO MODEL NAME) */}
        <div
          className={`px-4 sm:px-5 pt-3.5 pb-2.5 shrink-0 relative ${
            isOverlayPanel
              ? isDarkChat
                ? "bg-transparent border-b border-white/[0.08]"
                : "bg-transparent border-b border-[#e2ecfc]"
              : isDarkChat
              ? activeDarkTheme.surface.shellBg
              : "bg-gradient-to-l from-[#f5f9ff] via-[#fafcff] to-[#f2f7ff] border-b border-[#e2ecfc]"
          }`}
        >
          <div className={`flex items-center justify-between gap-2 w-full ${isStandaloneWorkspace ? "max-w-3xl mx-auto" : ""}`}>
          {/* Right (RTL start): Waveform icon + Title */}
          <div className="flex items-center gap-2.5 min-w-0">
            <svg
              viewBox="0 0 24 24"
              className={`w-5 h-5 shrink-0 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
            >
              <line x1="4" y1="9" x2="4" y2="15" />
              <line x1="8" y1="6" x2="8" y2="18" />
              <line x1="12" y1="4" x2="12" y2="20" />
              <line x1="16" y1="7" x2="16" y2="17" />
              <line x1="20" y1="10" x2="20" y2="14" />
            </svg>
            <h3 className={`font-bold text-[15px] sm:text-base truncate ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
              {mediaContext ? "مساعد المشهد والسكربت" : "المساعد اللغوي"}
            </h3>
          </div>

          {/* Left (RTL end): Fullscreen-only Sentence Nav (› next, ‹ prev), Overflow Menu (⋮) & Close (×) */}
          <div className="flex items-center gap-0.5 shrink-0 relative">
            {isOverlayPanel && (onPrevSentence || onNextSentence) && (
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNextSentence?.();
                  }}
                  disabled={!canNextSentence}
                  title="الجملة التالية"
                  aria-label="الجملة التالية"
                  className={`w-8 h-8 rounded-full transition-colors cursor-pointer flex items-center justify-center disabled:opacity-30 disabled:pointer-events-none ${
                    isDarkChat
                      ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  }`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPrevSentence?.();
                  }}
                  disabled={!canPrevSentence}
                  title="الجملة السابقة"
                  aria-label="الجملة السابقة"
                  className={`w-8 h-8 rounded-full transition-colors cursor-pointer flex items-center justify-center disabled:opacity-30 disabled:pointer-events-none ${
                    isDarkChat
                      ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                  }`}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmClearChat(false);
                setIsHeaderMenuOpen((prev) => !prev);
              }}
              title="المزيد من الخيارات"
              className={`w-8 h-8 rounded-full transition-colors cursor-pointer flex items-center justify-center ${
                isDarkChat
                  ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
              }`}
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {(!embedded || showCloseButton) && (
              <button
                type="button"
                onClick={onClose}
                title="إغلاق"
                className={`w-8 h-8 rounded-full transition-colors cursor-pointer flex items-center justify-center ${
                  isDarkChat
                    ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/60"
                }`}
              >
                <X className="w-4.5 h-4.5" />
              </button>
            )}

            {/* Header Overflow Dropdown */}
            <AnimatePresence>
              {isHeaderMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.96 }}
                  transition={{ duration: 0.12 }}
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute top-full left-0 mt-1.5 w-52 rounded-2xl border shadow-[0_10px_28px_rgba(0,0,0,0.38)] p-1.5 z-40 space-y-0.5 ${
                    isDarkChat
                      ? isOverlayPanel
                        ? "bg-[#18181A]/82 backdrop-blur-2xl border-white/[0.14] ring-1 ring-inset ring-white/[0.04] text-white"
                        : `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-100`
                      : "bg-white border-slate-200 text-slate-800"
                  }`}
                >
                  {!isFreeSession && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsContextDrawerOpen((p) => !p);
                        setIsHeaderMenuOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                        isDarkChat ? "hover:bg-white/[0.06]" : "hover:bg-slate-100"
                      }`}
                    >
                      <Layers className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      <span>{mediaContext ? "عرض سياق السكربت" : "عرض سياق البطاقات"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setIsSettingsOpen(true);
                      setIsHeaderMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                      isDarkChat ? "hover:bg-white/[0.06]" : "hover:bg-slate-100"
                    }`}
                  >
                    <Sliders className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                    <span>الإعدادات</span>
                  </button>

                  {!isOverlayPanel && (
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
                      {isDarkChat ? <Sun className={`w-3.5 h-3.5 ${activeDarkTheme.buttonAccent.accentTextClass}`} /> : <Moon className="w-3.5 h-3.5 text-[#004ac6]" />}
                      <span>{isDarkChat ? "الوضع النهاري" : "الوضع الداكن"}</span>
                    </button>
                  )}

                  {messages.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsHeaderMenuOpen(false);
                        setConfirmClearChat(true);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center gap-2.5 cursor-pointer transition-colors ${
                        isDarkChat
                          ? "text-rose-400 hover:bg-rose-500/10"
                          : "text-rose-600 hover:bg-rose-50"
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>مسح المحادثة</span>
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          </div>
        </div>

        {/* PINNED ACTIVE SENTENCE CARD */}
        {card.frontText && (() => {
          const hasTrackBar = Boolean(
            mediaContext &&
            mediaContext.cueStartTime !== undefined &&
            mediaContext.cueEndTime !== undefined &&
            mediaContext.cueEndTime > mediaContext.cueStartTime
          );
          return (
          <div
            className={`relative overflow-hidden mx-3.5 sm:mx-5 mb-2 px-3.5 py-2.5 rounded-2xl border flex items-center justify-between gap-3 shrink-0 select-text ${
              isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}` : "bg-gradient-to-l from-[#f4f8ff] to-[#f9fbff] border-[#dbe8fe]"
            }`}
          >
            {/* Right (RTL start): circular Play button */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={playActiveMediaSegmentWithTrack}
                title={
                  isTrackingSegment && mediaContext?.onPlayMediaSegment
                    ? "إيقاف المقطع"
                    : mediaContext?.onPlayMediaSegment
                      ? "تشغيل المقطع من المشهد"
                      : "نطق الجملة"
                }
                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 cursor-pointer ${
                  isDarkChat
                    ? activeDarkTheme.buttonAccent.primaryBtnClass
                    : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                }`}
              >
                {isTrackingSegment && mediaContext?.onPlayMediaSegment ? (
                  <Square className="w-3 h-3 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current translate-x-[0.5px]" />
                )}
              </button>
            </div>

            {/* Left / Center: Active Sentence Text (Unified RTL right alignment) */}
            <div className="min-w-0 flex-1 flex flex-col justify-center text-right" title={card.frontText}>
              <span
                dir="rtl"
                className={`text-[13.5px] sm:text-[14px] font-medium truncate text-right ${
                  isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"
                }`}
              >
                <bdi dir="auto">{card.correctArticle ? `${card.correctArticle} ` : ""}{card.frontText}</bdi>
              </span>
              {card.backText && !mediaContext && (
                <span className={`text-[11.5px] font-normal truncate text-right mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                  {card.backText}
                </span>
              )}
            </div>

            {/* Subtle zero-footprint bottom audio progress track (only visible during playback) */}
            {hasTrackBar && isTrackingSegment && (
              <div
                dir="ltr"
                className={`absolute bottom-0 left-0 right-0 h-[2.5px] pointer-events-none ${
                  isDarkChat ? "bg-white/[0.07]" : "bg-[#dbe8fe]/90"
                }`}
              >
                <div
                  ref={segmentTrackFillRef}
                  className={`h-full w-full origin-left will-change-transform ${
                    isDarkChat ? activeDarkTheme.buttonAccent.toggleActiveClass : "bg-[#004ac6]"
                  }`}
                  style={{ transform: "scaleX(0)" }}
                />
              </div>
            )}
          </div>
          );
        })()}

        {/* CONTEXT INSPECTOR DRAWER */}
        <AnimatePresence>
          {isContextDrawerOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className={`border-b p-4 shrink-0 overflow-y-auto max-h-64 z-20 text-xs ${
                isDarkChat ? `${activeDarkTheme.surface.drawerBg} ${activeDarkTheme.surface.subtleBorder}` : "bg-[#f8fafc] border-slate-200"
              }`}
            >
              <div className="space-y-3">
                <div
                  className={`flex items-center justify-between border-b pb-1.5 ${
                    isDarkChat ? `${activeDarkTheme.surface.mutedText} ${activeDarkTheme.surface.subtleBorder}` : "text-slate-500 border-slate-200"
                  }`}
                >
                  <span className={`font-semibold flex items-center gap-1.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`}>
                    {isChallenge ? (
                      <>
                        <Mic className="w-3.5 h-3.5" />
                        <span>سياق جمل التحدث</span>
                      </>
                    ) : mediaContext ? (
                      <>
                        <Film className="w-3.5 h-3.5" />
                        <span>سياق السكربت والمشهد</span>
                      </>
                    ) : (
                      <>
                        <Layers className="w-3.5 h-3.5" />
                        <span>سياق البطاقات المحيطة</span>
                      </>
                    )}
                  </span>
                  <span className="truncate max-w-[220px]">
                    {isChallenge
                      ? `جملة ${(challengeContext?.challengeIndex ?? 0) + 1} من ${challengeContext?.totalChallenges ?? (nextCards.length + (previousCards?.length || 0) + 1)}`
                      : mediaContext
                      ? mediaContext.mediaTitle
                      : folderInfo?.name || "المجلد"}
                  </span>
                </div>

                {/* Previous 5 Items */}
                <div>
                  <span className={`text-[11px] font-semibold block mb-1.5 ${isDarkChat ? "text-[#9AA3AF]" : "text-slate-500"}`}>
                    {isChallenge || mediaContext ? "الجمل السابقة:" : "البطاقات السابقة:"}
                  </span>
                  {previousCards && previousCards.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {previousCards.slice(-5).map((c, i) => (
                        <div
                          key={c.id || i}
                          className={`border px-2.5 py-1.5 rounded-lg text-[11px] flex items-center justify-between gap-2 ${
                            isDarkChat ? "bg-[#1B1E23] border-white/[0.07]" : "bg-white border-slate-200"
                          }`}
                        >
                          <div className="flex flex-col min-w-0 flex-1 text-right">
                            <span dir="rtl" className={`font-semibold truncate text-right ${isDarkChat ? "text-slate-100" : "text-slate-800"}`}>
                              <bdi dir="auto">{c.correctArticle ? `${c.correctArticle} ` : ""}{c.frontText}</bdi>
                            </span>
                            {c.backText && (
                              <span className={`text-[10.5px] truncate text-right ${isDarkChat ? "text-[#9AA3AF]" : "text-slate-500"}`}>
                                {c.backText}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handlePlayChatVoice(c.frontText, c.frontLang || "de")}
                            className={`p-1 shrink-0 cursor-pointer ${isDarkChat ? "text-[#9AA3AF] hover:text-white" : "text-slate-400 hover:text-[#004ac6]"}`}
                            title="استماع"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className={`text-[11px] ${isDarkChat ? "text-[#7D8590]" : "text-slate-400"}`}>لا توجد عناصر سابقة</span>
                  )}
                </div>

                {/* Current Active Item */}
                <div
                  className={`p-2.5 border rounded-xl ${
                    isDarkChat ? activeDarkTheme.buttonAccent.accentSoftCardClass : "bg-[#f1f6ff] border-[#c7dbfe]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className={`text-[11px] font-semibold ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`}>
                      {isChallenge || mediaContext ? "الجملة الحالية:" : "البطاقة الحالية:"}
                    </span>
                    {mediaContext?.onPlayMediaSegment && mediaContext.cueStartTime !== undefined && (
                      <button
                        type="button"
                        onClick={playActiveMediaSegmentWithTrack}
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer ${
                          isDarkChat ? activeDarkTheme.buttonAccent.primaryBtnClass : "bg-[#004ac6] text-white"
                        }`}
                      >
                        {isTrackingSegment ? (
                          <>
                            <Square className="w-2.5 h-2.5 fill-current" />
                            <span>إيقاف</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-2.5 h-2.5 fill-current" />
                            <span>تشغيل</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between font-semibold gap-1 text-right">
                    <span dir="rtl" className={`text-xs sm:text-[13px] text-right ${isDarkChat ? "text-white" : "text-slate-900"}`}>
                      <bdi dir="auto">{card.correctArticle ? `${card.correctArticle} ` : ""}{card.frontText} {card.pluralText ? `(جمع: ${card.pluralText})` : ""}</bdi>
                    </span>
                    <span className={`font-normal text-xs text-right ${isDarkChat ? "text-zinc-300" : "text-slate-600"}`}>{card.backText}</span>
                  </div>
                  {card.translationHint && (
                    <p className={`text-[11px] mt-1 ${isDarkChat ? "text-zinc-400" : "text-slate-500"}`}>ملاحظة: {card.translationHint}</p>
                  )}
                </div>

                {/* Next 5 Items */}
                <div>
                  <span className={`text-[11px] font-semibold block mb-1.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                    {isChallenge || mediaContext ? "الجمل التالية:" : "البطاقات التالية:"}
                  </span>
                  {nextCards && nextCards.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {nextCards.slice(0, 5).map((c, i) => (
                        <div
                          key={c.id || i}
                          className={`border px-2.5 py-1.5 rounded-lg text-[11px] flex items-center justify-between gap-2 ${
                            isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}` : "bg-white border-slate-200"
                          }`}
                        >
                          <div className="flex flex-col min-w-0 flex-1 text-right">
                            <span dir="rtl" className={`font-semibold truncate text-right ${isDarkChat ? "text-slate-100" : "text-slate-800"}`}>
                              <bdi dir="auto">{c.correctArticle ? `${c.correctArticle} ` : ""}{c.frontText}</bdi>
                            </span>
                            {c.backText && (
                              <span className={`text-[10.5px] truncate text-right ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                                {c.backText}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handlePlayChatVoice(c.frontText, c.frontLang || "de")}
                            className={`p-1 shrink-0 cursor-pointer ${isDarkChat ? `${activeDarkTheme.surface.mutedText} hover:text-white` : "text-slate-400 hover:text-[#004ac6]"}`}
                            title="استماع"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <span className={`text-[11px] ${isDarkChat ? activeDarkTheme.surface.dimText : "text-slate-400"}`}>لا توجد عناصر تالية</span>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* CHAT MESSAGES BODY */}
        <div
          ref={chatScrollContainerRef}
          className={`flex-1 overflow-y-auto px-3.5 sm:px-5 py-3 select-text ${
            isOverlayPanel && isDarkChat
              ? "bg-transparent"
              : isDarkChat
              ? activeDarkTheme.surface.shellBg
              : "bg-gradient-to-b from-white via-[#fcfdff] to-[#f8fbff]"
          }`}
        >
          {messages.length === 0 ? (
            <div className="min-h-full flex flex-col items-center justify-center py-6">
              <div className="w-full max-w-[420px] space-y-8 text-center">
                <p className={`text-[14px] font-semibold tracking-tight ${isDarkChat ? activeDarkTheme.headingBold.h1Class : "text-slate-900"}`}>
                  {isFreeSession
                    ? "اسأل الذكاء بحرية"
                    : mediaContext
                      ? "اسأل الذكاء عن الجملة"
                      : "اسأل الذكاء عن البطاقة"}
                </p>

                <div className="grid grid-cols-2 gap-2 text-right">
                  {quickPrompts.map((qp, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleSendMessage(qp.prompt, undefined, true, true)}
                      className={`px-3 py-2 rounded-xl border transition-colors flex items-center justify-between gap-1.5 text-right cursor-pointer group ${
                        quickPrompts.length % 2 === 1 && idx === quickPrompts.length - 1 ? "col-span-2" : ""
                      } ${
                        isDarkChat
                          ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder} text-slate-100`
                          : "bg-gradient-to-l from-[#f8fbff] to-white hover:from-[#eef4ff] hover:to-[#f5f9ff] border-[#e1ecfc] hover:border-[#bfd6fe] text-slate-800"
                      }`}
                    >
                      <span className="text-[11.5px] font-medium truncate">{qp.label}</span>
                      <ChevronLeft className={`w-3 h-3 shrink-0 transition-transform group-hover:-translate-x-0.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#3b76e1]/75 group-hover:text-[#004ac6]"}`} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className={`space-y-5 py-1 ${isStandaloneWorkspace ? "max-w-3xl mx-auto w-full" : ""}`}>
              {/* LOAD MORE MESSAGES BUTTON */}
              {messages.length > visibleCount && (
                <div className="flex justify-center pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      const container = chatScrollContainerRef.current;
                      if (container) {
                        pendingLoadMoreScrollRef.current = {
                          prevScrollHeight: container.scrollHeight,
                          prevScrollTop: container.scrollTop
                        };
                      }
                      setVisibleCount((prev) => prev + 10);
                    }}
                    className={`px-3.5 py-1.5 font-medium text-xs rounded-full border transition-colors cursor-pointer flex items-center gap-1.5 ${
                      isDarkChat
                        ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} text-slate-300 ${activeDarkTheme.surface.cardBorder}`
                        : "bg-[#f8fbff] hover:bg-[#eef4ff] text-slate-600 border-[#dce8fb]"
                    }`}
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>عرض 10 رسائل أقدم ({messages.length - visibleCount} متبقية)</span>
                  </button>
                </div>
              )}

              {messages.slice(-visibleCount).map((msg) => {
                if (msg.role === "user") {
                  return (
                    <div key={msg.id} className="flex justify-start">
                      <div
                        dir="rtl"
                        className={`max-w-[84%] sm:max-w-[75%] px-4 py-2.5 rounded-2xl text-[14px] sm:text-[14.5px] leading-relaxed font-semibold whitespace-pre-wrap text-right ${
                          isDarkChat
                            ? activeDarkTheme.userBubble.bubbleClass
                            : "bg-gradient-to-br from-[#eff5ff] to-[#e4eeff] border border-[#cfe0ff] text-slate-900"
                        }`}
                      >
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                const isErrorMsg = Boolean(
                  msg.isError ||
                  msg.id.startsWith("err-") ||
                  msg.content.startsWith("⚠️ تعذر إكمال الطلب")
                );

                return (
                  /* Elevated AI Response Card (Airy breathable padding, no bottom listen/copy bar; Retry button shown on error) */
                  <div
                    key={msg.id}
                    className={`w-full rounded-2xl border px-4 sm:px-6 py-4 sm:py-5 ${
                      isErrorMsg
                        ? isDarkChat
                          ? "bg-rose-950/25 border-rose-500/35 text-rose-100"
                          : "bg-rose-50/80 border-rose-200 text-rose-950"
                        : isDarkChat
                          ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.bodyText.bodyClass}`
                          : "bg-gradient-to-b from-white to-[#fafcff] border-[#e3ecfa] shadow-[0_1px_4px_rgba(0,74,198,0.03)] text-slate-800"
                    }`}
                  >
                    <FormattedChatMessage
                      text={msg.content}
                      isDark={isDarkChat}
                      darkTheme={activeDarkTheme}
                      onSpeak={(txt) => {
                        handlePlayChatVoice(txt, card.frontLang || "de");
                      }}
                      onCopy={(txt) => {
                        navigator.clipboard.writeText(txt);
                      }}
                      onCreateCard={handleCreateCardFromToken}
                      onOpenLightbox={(imgUrl, caption, keyword, query, allImages, currentIndex) => {
                        setActiveLightbox({
                          url: imgUrl,
                          caption,
                          keyword,
                          query,
                          images: allImages && allImages.length > 0 ? allImages : [imgUrl],
                          currentIndex: currentIndex !== undefined ? currentIndex : 0
                        });
                      }}
                    />

                    {isErrorMsg && (
                      <div
                        className={`mt-3 pt-2.5 border-t flex items-center justify-end select-none ${
                          isDarkChat ? "border-rose-500/20" : "border-rose-200"
                        }`}
                      >
                        <button
                          type="button"
                          disabled={isLoading}
                          onClick={() => handleRetryMessage(msg)}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 active:scale-95 ${
                            isDarkChat
                              ? activeDarkTheme.buttonAccent.primaryBtnClass
                              : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                          }`}
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
                          <span>إعادة الإرسال</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {isLoading && (
                <div
                  className={`flex items-center gap-2 text-xs font-medium py-1 ${
                    isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 animate-spin ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                  <span>جارٍ إعداد الإجابة...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* BOTTOM COMPOSER AREA */}
        <div
          className={`px-3.5 sm:px-5 pb-3.5 pt-2 shrink-0 relative ${
            isOverlayPanel && isDarkChat
              ? "bg-transparent border-t border-white/[0.08]"
              : isDarkChat
              ? activeDarkTheme.surface.shellBg
              : "bg-gradient-to-l from-[#f5f9ff] via-[#fafcff] to-[#f2f7ff] border-t border-[#e2ecfc]"
          }`}
        >
          <div className={isStandaloneWorkspace ? "max-w-3xl mx-auto w-full relative" : ""}>
          {/* Images Prompt Popup Menu */}
          <AnimatePresence>
            {isImageMenuOpen && (
              <motion.div
                ref={imageMenuRef}
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className={`absolute bottom-full mb-2.5 ${
                  isStandaloneWorkspace
                    ? "right-0 left-0 sm:left-0 sm:right-auto sm:w-[390px]"
                    : "right-3.5 left-3.5 sm:left-5 sm:right-auto sm:w-[390px]"
                } border rounded-2xl shadow-[0_10px_28px_rgba(0,0,0,0.4)] overflow-hidden z-30 p-2 space-y-1.5 ${
                  isDarkChat
                    ? isOverlayPanel
                      ? "bg-[#18181A]/82 backdrop-blur-2xl border-white/[0.14] ring-1 ring-inset ring-white/[0.04] text-white"
                      : `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-100`
                    : "bg-white border-slate-200 text-slate-900"
                }`}
              >
                <div
                  className={`flex items-center justify-between px-2.5 py-1.5 border-b text-xs font-semibold ${
                    isDarkChat ? `${activeDarkTheme.surface.subtleBorder} text-white` : "border-slate-100 text-slate-800"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <ImageIcon className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                    <span>طلب صور توضيحية</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsImageMenuOpen(false)}
                    className={`p-1 rounded-lg cursor-pointer ${isDarkChat ? "hover:bg-white/[0.06] text-slate-400" : "hover:bg-slate-100 text-slate-400"}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="max-h-56 overflow-y-auto space-y-0.5 p-0.5">
                  {imageQuickPrompts.map((iqp, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setIsImageMenuOpen(false);
                        handleSendMessage(iqp.prompt, true);
                      }}
                      className={`w-full text-right px-2.5 py-2 rounded-xl transition-colors flex flex-col cursor-pointer ${
                        isDarkChat ? "hover:bg-white/[0.06]" : "hover:bg-[#f1f6ff]"
                      }`}
                    >
                      <span className="text-xs font-semibold">{iqp.label}</span>
                      <span className={`text-[11px] line-clamp-1 mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                        {iqp.prompt}
                      </span>
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Quick Prompts (+) Popup Menu — sends shortcuts cleanly without chat history */}
          <AnimatePresence>
            {isQuickPromptsMenuOpen && (
              <motion.div
                ref={quickPromptsMenuRef}
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className={`absolute bottom-full mb-2.5 ${
                  isStandaloneWorkspace
                    ? "right-0 w-[260px] max-w-full"
                    : "right-3.5 sm:right-5 w-[260px] max-w-[calc(100%-1.75rem)]"
                } border rounded-2xl shadow-[0_10px_28px_rgba(0,0,0,0.4)] overflow-hidden z-30 p-2 space-y-1 ${
                  isDarkChat
                    ? isOverlayPanel
                      ? "bg-[#18181A]/82 backdrop-blur-2xl border-white/[0.14] ring-1 ring-inset ring-white/[0.04] text-white"
                      : `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-100`
                    : "bg-white border-[#dce8fb] text-slate-900"
                }`}
              >
                <div className="grid grid-cols-1 gap-1">
                  {quickPrompts.map((qp, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={isLoading}
                      onClick={() => {
                        setIsQuickPromptsMenuOpen(false);
                        handleSendMessage(qp.prompt, undefined, true, true);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-right text-xs font-medium flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                        isDarkChat
                          ? "hover:bg-white/[0.06] text-slate-100"
                          : "hover:bg-[#eef4ff] text-slate-800"
                      }`}
                    >
                      <span className="truncate">{qp.label}</span>
                      <ChevronLeft className={`w-3 h-3 shrink-0 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#3b76e1]/75"}`} />
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Compact Action Icons (physical right in RTL via justify-start): Quick Prompts (+) & Image icon toggle */}
          <div className="flex items-center justify-start gap-2 mb-2.5">
            <button
              ref={quickPromptsMenuButtonRef}
              type="button"
              aria-expanded={isQuickPromptsMenuOpen}
              onClick={() => setIsQuickPromptsMenuOpen((v) => !v)}
              title="رسالة مختصرة"
              className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                isQuickPromptsMenuOpen
                  ? isDarkChat
                    ? activeDarkTheme.buttonAccent.pillActiveClass
                    : "bg-[#eef4ff] text-[#2563eb] border-[#c7dcfe]"
                  : isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.surface.mutedText} hover:text-white`
                    : "bg-white text-slate-500 border-slate-200 hover:bg-[#f8fbff] hover:border-[#dbe8fe] hover:text-[#2563eb]"
              }`}
            >
              <Plus className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-pressed={isImageMode}
              onClick={() => setIsImageMode((v) => !v)}
              title={isImageMode ? "تعطيل الصور" : "تفعيل الصور"}
              className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                isImageMode
                  ? isDarkChat
                    ? activeDarkTheme.buttonAccent.pillActiveClass
                    : "bg-[#eef4ff] text-[#2563eb] border-[#c7dcfe]"
                  : isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} ${activeDarkTheme.surface.mutedText} hover:text-white`
                    : "bg-white text-slate-500 border-slate-200 hover:bg-[#f8fbff] hover:border-[#dbe8fe] hover:text-[#2563eb]"
              }`}
            >
              <ImageIcon className="w-4 h-4" />
            </button>
          </div>

          {/* Rounded Input Pill with Circular Send Button */}
          <div
            className={`rounded-[24px] border transition-colors px-3 py-1.5 flex items-end gap-2 ${
              isDarkChat
                ? `${activeDarkTheme.surface.cardBg} border-white/[0.14] ${activeDarkTheme.buttonAccent.accentFocusBorderClass}`
                : "bg-white border-[#dbe7fb] focus-within:border-[#004ac6] shadow-[0_1px_3px_rgba(0,74,198,0.04)]"
            }`}
          >
            <textarea
              ref={inputRef}
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="اكتب سؤالك..."
              rows={1}
              dir="rtl"
              className={`flex-1 min-h-[36px] max-h-28 overflow-y-auto bg-transparent border-0 outline-none resize-none text-[13.5px] font-normal px-1.5 py-1.5 leading-relaxed text-right ${
                isDarkChat
                  ? "text-[#F3F4F6] placeholder:text-[#7D8590]"
                  : "text-slate-900 placeholder:text-slate-400"
              }`}
            />

            <button
              type="button"
              disabled={!inputMessage.trim() || isLoading}
              onClick={() => handleSendMessage()}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all ${
                inputMessage.trim() && !isLoading
                  ? isDarkChat
                    ? `${activeDarkTheme.buttonAccent.primaryBtnClass} active:scale-95 cursor-pointer`
                    : "bg-[#004ac6] hover:bg-[#003da6] text-white active:scale-95 cursor-pointer"
                  : isDarkChat
                    ? `${activeDarkTheme.buttonAccent.disabledBtnClass} cursor-not-allowed`
                    : "bg-slate-100 text-slate-400 cursor-not-allowed"
              }`}
              title="إرسال"
            >
              {isLoading ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4 rtl:-scale-x-100" />
              )}
            </button>
          </div>
          </div>
        </div>

        {/* SETTINGS POPUP MODAL (2-TAB: GENERAL + TEMP 5-STYLE DARK STUDIO) */}
        <AnimatePresence>
          {isSettingsOpen && (
            <div className={`fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs ${enableChatAnimations ? "animate-fade-in" : ""}`}>
              <motion.div
                initial={enableChatAnimations ? { scale: 0.95, opacity: 0, y: 10 } : false}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={enableChatAnimations ? { scale: 0.95, opacity: 0, y: 10 } : undefined}
                transition={enableChatAnimations ? undefined : { duration: 0 }}
                className={`border rounded-2xl w-full ${
                  settingsTab === "darkStudio" ? "max-w-2xl" : "max-w-lg"
                } shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*88)] transition-all ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-100`
                    : "bg-white border-slate-200 text-slate-900"
                }`}
              >
                {/* Modal Header + Clean Tab Switcher */}
                <div
                  className={`px-4 sm:px-5 pt-3.5 pb-2.5 border-b space-y-2.5 ${
                    isDarkChat ? `${activeDarkTheme.surface.subtleBorder} ${activeDarkTheme.surface.shellBg}` : "border-slate-100 bg-[#f8fafc]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      {settingsTab === "darkStudio" ? (
                        <Palette className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      ) : (
                        <Sliders className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                      )}
                      <div>
                        <h4 className="font-bold text-sm">
                          {settingsTab === "darkStudio" ? "استوديو ستايلات الوضع الداكن (مؤقت)" : "إعدادات المحادثة"}
                        </h4>
                        <p className={`text-[11px] ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          {settingsTab === "darkStudio"
                            ? "اختر من 5 ستايلات متكاملة أو عدّل أي عنصر ولونه بشكل منفصل"
                            : "تخصيص المظهر والصوت وطول الإجابات"}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(false)}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        isDarkChat ? "text-slate-400 hover:text-white hover:bg-white/[0.06]" : "text-slate-400 hover:text-slate-800 hover:bg-slate-200/60"
                      }`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Top 2 Tabs */}
                  <div className={`grid grid-cols-2 gap-1.5 p-1 rounded-xl border ${isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.subtleBorder}` : "bg-slate-100/80 border-slate-200"}`}>
                    <button
                      type="button"
                      onClick={() => setSettingsTab("general")}
                      className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                        settingsTab === "general"
                          ? isDarkChat
                            ? activeDarkTheme.buttonAccent.primaryBtnClass
                            : "bg-[#004ac6] text-white"
                          : isDarkChat
                            ? "text-slate-300 hover:text-white"
                            : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>الإعدادات العامة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsTab("darkStudio");
                        if (!isDarkChat) {
                          setChatTheme("dark");
                          try {
                            localStorage.setItem("settings_review_chat_theme_v2", "dark");
                            window.dispatchEvent(new Event("app_settings_changed"));
                          } catch {}
                        }
                      }}
                      className={`py-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
                        settingsTab === "darkStudio"
                          ? isDarkChat
                            ? activeDarkTheme.buttonAccent.primaryBtnClass
                            : "bg-[#004ac6] text-white"
                          : isDarkChat
                            ? "text-slate-300 hover:text-white"
                            : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>ستايلات الداكن (5)</span>
                    </button>
                  </div>
                </div>

                {/* Modal Body */}
                {settingsTab === "general" ? (
                  <div className="p-5 space-y-4 overflow-y-auto flex-1 text-right">
                    {/* 1. AI Model Dropdown */}
                    <div>
                      <label className="text-xs font-semibold block mb-1.5 flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Bot className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                          <span>نموذج الذكاء الاصطناعي:</span>
                        </span>
                      </label>
                      <div className="relative">
                        <select
                          value={selectedModel}
                          onChange={(e) => setSelectedModel(e.target.value)}
                          className={`w-full text-xs sm:text-[13px] px-3.5 py-2.5 rounded-xl border outline-none font-medium cursor-pointer appearance-none pl-8 ${
                            isDarkChat
                              ? `border-white/[0.1] ${activeDarkTheme.surface.shellBg} text-slate-100`
                              : "border-slate-200 bg-[#f8fafc] text-slate-900 focus:border-[#004ac6]"
                          }`}
                        >
                          {AVAILABLE_MODELS.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} — [{m.tag}]
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                      <p className={`text-[11px] mt-1 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                        {AVAILABLE_MODELS.find((m) => m.id === selectedModel)?.desc}
                      </p>
                    </div>

                    {/* Fullscreen Slide-Over Side Preference (when rendered inside fullscreen media player) */}
                    {fullscreenChatSide && onChangeFullscreenChatSide && (
                      <div className={`pt-3 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-semibold">جهة ظهور المحادثة في ملء الشاشة:</span>
                          <div className={`grid grid-cols-2 p-0.5 rounded-lg shrink-0 ${isDarkChat ? "bg-white/[0.08]" : "bg-slate-100"}`}>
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
                                  onClick={() => onChangeFullscreenChatSide(opt.id)}
                                  className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                                    active
                                      ? isDarkChat
                                        ? activeDarkTheme.buttonAccent.primaryBtnClass
                                        : "bg-[#004ac6] text-white"
                                      : isDarkChat
                                      ? "text-white/65 hover:text-white"
                                      : "text-slate-600 hover:text-slate-900"
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 2. Voice Model Dropdown */}
                    <div className={`pt-3 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                      <label className="text-xs font-semibold block mb-1.5 flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Volume2 className={`w-4 h-4 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                          <span>صوت النطق:</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const sample =
                              card.frontLang === "ar" || folderInfo?.targetLanguage === "ar"
                                ? "مرحباً! هذا اختبار للنطق الصوتي في المحادثة"
                                : card.frontLang === "en" || folderInfo?.targetLanguage === "en"
                                ? "Hello! This is a test for the AI chat voice"
                                : "Hallo! Das ist ein Hörtest für die Chat-Stimme";
                            handlePlayChatVoice(sample, card.frontLang || folderInfo?.targetLanguage || "de");
                          }}
                          className={`text-[11px] flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
                            isDarkChat
                              ? `${activeDarkTheme.surface.shellBg} hover:bg-white/[0.06] ${activeDarkTheme.buttonAccent.accentTextClass} border-white/[0.1]`
                              : "bg-[#f1f6ff] hover:bg-[#e5efff] text-[#004ac6] border-[#c7dbfe]"
                          }`}
                        >
                          <Volume2 className="w-3 h-3" />
                          <span>تجربة الصوت</span>
                        </button>
                      </label>
                      <div className="relative">
                        <select
                          value={selectedVoice}
                          onChange={(e) => {
                            setSelectedVoice(e.target.value);
                            localStorage.setItem("settings_review_chat_voice", e.target.value);
                          }}
                          className={`w-full text-xs sm:text-[13px] px-3.5 py-2.5 rounded-xl border outline-none font-medium cursor-pointer appearance-none pl-8 ${
                            isDarkChat
                              ? `border-white/[0.1] ${activeDarkTheme.surface.shellBg} text-slate-100`
                              : "border-slate-200 bg-[#f8fafc] text-slate-900 focus:border-[#004ac6]"
                          }`}
                        >
                          {AVAILABLE_VOICES.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.flag} {v.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                      <p className={`text-[11px] mt-1 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                        {AVAILABLE_VOICES.find((v) => v.id === selectedVoice)?.desc}
                      </p>
                    </div>

                    {/* 3. Response Length Selector */}
                    <div className={`pt-3 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                      <label className="text-xs font-semibold block mb-1.5">طول وطبيعة الإجابة:</label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {[
                          { id: "concise", label: "مختصر", desc: "لب المعنى فقط" },
                          { id: "auto", label: "تلقائي", desc: "حسب السؤال" },
                          { id: "balanced", label: "متوازن", desc: "أمثلة وشرح" },
                          { id: "detailed", label: "مفصل", desc: "جداول وسياق" }
                        ].map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setResponseLength(item.id as any);
                              localStorage.setItem("settings_review_chat_length", item.id);
                            }}
                            className={`p-2 rounded-xl border text-center transition-colors cursor-pointer flex flex-col items-center justify-center ${
                              responseLength === item.id
                                ? isDarkChat
                                  ? `${activeDarkTheme.buttonAccent.pillActiveClass} font-semibold`
                                  : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6] font-semibold"
                                : isDarkChat
                                  ? `${activeDarkTheme.surface.shellBg} hover:bg-white/[0.05] ${activeDarkTheme.surface.subtleBorder} text-slate-400`
                                  : "bg-white hover:bg-slate-50 border-slate-200 text-slate-600"
                            }`}
                          >
                            <span className="text-xs font-semibold">{item.label}</span>
                            <span className={`text-[10px] mt-0.5 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>{item.desc}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 4. Structured Template Toggle */}
                    <div className={`pt-3 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                      <div
                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                          isDarkChat ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.subtleBorder}` : "bg-[#f8fafc] border-slate-200"
                        }`}
                      >
                        <div className="flex-1 text-right">
                          <span className="text-xs font-semibold block">القالب الهيكلي المنظم</span>
                          <p className={`text-[11px] mt-0.5 leading-relaxed ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                            {useStructuredTemplate
                              ? "مفعل: تقسيم الردود إلى عناوين وجداول واضحة."
                              : "معطل: إجابة مباشرة وحرة دون أقسام إضافية."}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setUseStructuredTemplate(!useStructuredTemplate)}
                          className={`w-11 h-6 shrink-0 rounded-full transition-colors relative cursor-pointer ${
                            useStructuredTemplate
                              ? isDarkChat ? activeDarkTheme.buttonAccent.toggleActiveClass : "bg-[#004ac6]"
                              : isDarkChat ? activeDarkTheme.buttonAccent.toggleInactiveClass : "bg-slate-300"
                          }`}
                        >
                          <span
                            className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                              useStructuredTemplate ? "right-1" : "right-6"
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* 5. AI Chat Open Animation Toggle */}
                    <div className={`pt-3 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                      <div
                        className={`flex items-center justify-between gap-3 p-3 rounded-xl border ${
                          isDarkChat ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.subtleBorder}` : "bg-[#f8fafc] border-slate-200"
                        }`}
                      >
                        <div className="flex-1 text-right">
                          <span className="text-xs font-semibold block">حركة فتح النافذة</span>
                          <p className={`text-[11px] mt-0.5 leading-relaxed ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                            {enableChatAnimations
                              ? "مفعل: حركة فتح تدريجية ناعمة."
                              : "معطل: فتح فوري مباشر دون انتظار."}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const next = !enableChatAnimations;
                            setEnableChatAnimations(next);
                            localStorage.setItem("settings_ai_chat_animations", String(next));
                            window.dispatchEvent(new Event("app_settings_changed"));
                          }}
                          className={`w-11 h-6 shrink-0 rounded-full transition-colors relative cursor-pointer ${
                            enableChatAnimations
                              ? isDarkChat ? activeDarkTheme.buttonAccent.toggleActiveClass : "bg-[#004ac6]"
                              : isDarkChat ? activeDarkTheme.buttonAccent.toggleInactiveClass : "bg-slate-300"
                          }`}
                        >
                          <span
                            className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-transform ${
                              enableChatAnimations ? "right-1" : "right-6"
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    {/* 5b. Video Sentence Preview Mode (Pinned / Playback Only / Off) */}
                    <div className={`pt-3 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                      <div
                        className={`p-3 rounded-xl border space-y-2.5 ${
                          isDarkChat ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.subtleBorder}` : "bg-[#f8fafc] border-slate-200"
                        }`}
                      >
                        <div className="text-right">
                          <span className="text-xs font-semibold flex items-center gap-1.5">
                            <Film className={`w-3.5 h-3.5 ${isDarkChat ? activeDarkTheme.buttonAccent.accentTextClass : "text-[#004ac6]"}`} />
                            <span>معاينة الفيديو</span>
                          </span>
                          <p className={`text-[11px] mt-0.5 leading-relaxed ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                            {videoPeekMode === "pinned"
                              ? "ثابتة: تبقى ظاهرة بمكانها أثناء فتح جملة فيديو."
                              : videoPeekMode === "playback"
                              ? "أثناء الاستماع: تظهر عند تشغيل الجملة وتختفي بعدها."
                              : "مخفية: إيقاف معاينة الفيديو بالكامل."}
                          </p>
                        </div>
                        <div
                          className={`grid grid-cols-3 gap-1 p-1 rounded-lg border ${
                            isDarkChat ? "bg-black/25 border-white/[0.08]" : "bg-slate-200/60 border-slate-200"
                          }`}
                        >
                          {(
                            [
                              { id: "pinned", label: "ثابت" },
                              { id: "playback", label: "عند الاستماع" },
                              { id: "off", label: "مخفي" },
                            ] as const
                          ).map((opt) => {
                            const active = videoPeekMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  videoPeekDismissedRef.current = false;
                                  setVideoPeekMode(opt.id);
                                  try {
                                    localStorage.setItem("settings_review_chat_video_peek_mode", opt.id);
                                    window.dispatchEvent(new Event("app_settings_changed"));
                                  } catch {}
                                }}
                                className={`py-1.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? isDarkChat
                                      ? activeDarkTheme.buttonAccent.primaryBtnClass
                                      : "bg-[#004ac6] text-white"
                                    : isDarkChat
                                    ? "text-slate-300 hover:text-white hover:bg-white/[0.06]"
                                    : "text-slate-600 hover:text-slate-900 hover:bg-white/70"
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* 6. [TEMP DARK THEME STUDIO LAUNCHER] */}
                    <div className={`pt-3 border-t ${isDarkChat ? activeDarkTheme.surface.subtleBorder : "border-slate-100"}`}>
                      <div
                        className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${
                          isDarkChat ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.subtleBorder}` : "bg-[#f8fafc] border-slate-200"
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="text-xs font-bold block">استوديو 5 ستايلات + تخصيص العناصر (مؤقت)</span>
                          <p className={`text-[11px] mt-0.5 truncate ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                            الحالي: {activePresetObj.name}{isPresetCustomized ? " (معدّل)" : ""}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSettingsTab("darkStudio");
                            if (!isDarkChat) {
                              setChatTheme("dark");
                              try {
                                localStorage.setItem("settings_review_chat_theme_v2", "dark");
                                window.dispatchEvent(new Event("app_settings_changed"));
                              } catch {}
                            }
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition-colors flex items-center gap-1.5 ${
                            isDarkChat ? activeDarkTheme.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                          }`}
                        >
                          <Palette className="w-3.5 h-3.5" />
                          <span>فتح الاستوديو</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* TAB 2: [TEMP 5-STYLE DARK STUDIO & PER-ELEMENT CUSTOMIZER] */
                  <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1 text-right">
                    {/* A. 5 Complete Style Presets */}
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-bold">1) اختر ستايلاً من الـ 5 ستايلات الجاهزة:</span>
                        {isPresetCustomized && (
                          <button
                            type="button"
                            onClick={() =>
                              updateTempDarkSelection({
                                presetId: activePresetObj.id,
                                ...activePresetObj.selection
                              })
                            }
                            className={`text-[11px] px-2 py-0.5 rounded-lg border flex items-center gap-1 cursor-pointer ${
                              isDarkChat ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.subtleBorder} text-slate-300 hover:text-white` : "bg-slate-50 border-slate-200 text-slate-700"
                            }`}
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>إرجاع لأصل الستايل</span>
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {TEMP_DARK_STYLE_PRESETS.map((preset) => {
                          const isSelected = tempDarkSelection.presetId === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() =>
                                updateTempDarkSelection({
                                  presetId: preset.id,
                                  ...preset.selection
                                })
                              }
                              className={`p-2.5 rounded-xl border text-right transition-colors cursor-pointer flex flex-col gap-1 ${
                                isSelected
                                  ? isDarkChat
                                    ? `${activeDarkTheme.buttonAccent.pillActiveClass}`
                                    : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6]"
                                  : isDarkChat
                                    ? `${activeDarkTheme.surface.shellBg} hover:bg-white/[0.04] ${activeDarkTheme.surface.subtleBorder} text-slate-200`
                                    : "bg-white hover:bg-slate-50 border-slate-200 text-slate-800"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[11.5px] font-bold truncate">{preset.name}</span>
                                <span className="flex items-center gap-1 shrink-0">
                                  <span className={`w-3 h-3 rounded-full border border-white/25 ${preset.badgeDotA}`} />
                                  <span className={`w-3 h-3 rounded-full border border-black/25 ${preset.badgeDotB}`} />
                                </span>
                              </div>
                              <span className={`text-[10.5px] leading-snug line-clamp-1 ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                                {preset.subtitle}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* B. Interactive Full Chat Elements Showcase Preview */}
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-bold">2) معاينة حيّة لجميع العناصر (اضغط على أي عنصر لتعديله):</span>
                        <span className={`text-[10.5px] ${isDarkChat ? activeDarkTheme.surface.mutedText : "text-slate-500"}`}>
                          ينعكس مباشرة على المحادثة أيضاً
                        </span>
                      </div>

                      <div
                        className={`rounded-2xl border p-3 space-y-2.5 text-right ${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.shellBorder}`}
                        dir="rtl"
                      >
                        {/* Mini Header Preview */}
                        <div className="flex items-center justify-between pb-1.5 border-b border-white/[0.07]">
                          <button
                            type="button"
                            onClick={() => setActiveStudioElement("buttonAccent")}
                            className="flex items-center gap-1.5 cursor-pointer"
                            title="تخصيص الأزرار والأيقونات"
                          >
                            <span className={`w-2 h-2 rounded-full ${activeDarkTheme.buttonAccent.toggleActiveClass}`} />
                            <span className={`text-[11.5px] font-bold ${activeDarkTheme.headingBold.h1Class}`}>المساعد اللغوي</span>
                          </button>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setActiveStudioElement("buttonAccent")}
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-medium cursor-pointer ${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-200`}
                            >
                              اقتراحات
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveStudioElement("buttonAccent")}
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${activeDarkTheme.buttonAccent.primaryBtnClass}`}
                            >
                              إرسال
                            </button>
                          </div>
                        </div>

                        {/* Mini User Message Bubble */}
                        <div className="flex justify-start">
                          <button
                            type="button"
                            onClick={() => setActiveStudioElement("userBubble")}
                            className={`px-3 py-1.5 rounded-xl text-[12px] font-semibold text-right cursor-pointer transition-opacity hover:opacity-90 ${activeDarkTheme.userBubble.bubbleClass}`}
                            title="اضغط لتخصيص فقاعة رسالة المستخدم"
                          >
                            اشرح لي استخدام "Speisekarte" مع مثال وصورة
                          </button>
                        </div>

                        {/* Mini AI Response Card */}
                        <div
                          onClick={() => setActiveStudioElement("surface")}
                          className={`rounded-xl border p-3 space-y-2 cursor-pointer ${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder}`}
                          title="اضغط لتخصيص لون الخلفية والبطاقة"
                        >
                          {/* H1/H2 + Bold */}
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveStudioElement("headingBold");
                            }}
                            className="flex items-center justify-between gap-2 pb-1 border-b border-white/[0.07]"
                          >
                            <span className={`text-[13px] font-bold ${activeDarkTheme.headingBold.h1Class}`}>
                              المعنى والتركيب (<span className={activeDarkTheme.headingBold.h2AndBoldClass}>قائمة الطعام</span>)
                            </span>
                            <span className="text-[9.5px] text-slate-400">عنوان + غامق</span>
                          </div>

                          {/* H3 + Body + Quote + Code + Bullet */}
                          <div className="space-y-1 text-[12px]">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveStudioElement("subAccent");
                              }}
                              className={`font-semibold text-[12px] block text-right cursor-pointer ${activeDarkTheme.subAccent.h3Class}`}
                            >
                              ملاحظة نحوية سريعة
                            </button>

                            <div className="flex flex-wrap items-center gap-1 leading-relaxed">
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveStudioElement("subAccent");
                                }}
                                className={`font-bold cursor-pointer ${activeDarkTheme.subAccent.bulletClass}`}
                              >
                                •
                              </span>
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveStudioElement("bodyText");
                                }}
                                className={`cursor-pointer ${activeDarkTheme.bodyText.bodyClass}`}
                              >
                                نستخدم كلمة
                              </span>
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveStudioElement("quoteWord");
                                }}
                                className={`font-semibold underline decoration-white/25 underline-offset-4 cursor-pointer ${activeDarkTheme.quoteWord.quoteTextClass}`}
                                dir="ltr"
                              >
                                "Speisekarte"
                              </span>
                              <span
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveStudioElement("bodyText");
                                }}
                                className={`cursor-pointer ${activeDarkTheme.bodyText.bodyClass}`}
                              >
                                بأداة
                              </span>
                              <code
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveStudioElement("subAccent");
                                }}
                                className={`font-mono font-semibold cursor-pointer ${activeDarkTheme.subAccent.codeClass}`}
                                dir="ltr"
                              >
                                die
                              </code>
                              <strong
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveStudioElement("headingBold");
                                }}
                                className={`font-semibold cursor-pointer ${activeDarkTheme.headingBold.h2AndBoldClass}`}
                              >
                                للمؤنث
                              </strong>
                            </div>
                          </div>

                          {/* Mini Table + Mini Image Card side by side */}
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveStudioElement("tableImage");
                            }}
                            className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 cursor-pointer"
                            title="اضغط لتخصيص الجداول وبطاقات الصور"
                          >
                            {/* Mini Table */}
                            <div className={`rounded-lg border overflow-hidden ${activeDarkTheme.tableImage.tableBoxClass}`}>
                              <table className="w-full text-[11px] text-right border-collapse">
                                <thead className={`border-b font-semibold ${activeDarkTheme.tableImage.tableHeadClass}`}>
                                  <tr>
                                    <th className={`px-2 py-1 border-l ${activeDarkTheme.tableImage.tableHeadCellBorderClass}`}>الكلمة</th>
                                    <th className="px-2 py-1">المعنى</th>
                                  </tr>
                                </thead>
                                <tbody className={`divide-y ${activeDarkTheme.tableImage.tableDividerClass}`}>
                                  <tr className={activeDarkTheme.tableImage.tableRowAltClass}>
                                    <td className={`px-2 py-1 border-l ${activeDarkTheme.tableImage.tableCellClass}`} dir="ltr">die Karte</td>
                                    <td className={`px-2 py-1 ${activeDarkTheme.tableImage.tableCellClass}`}>القائمة</td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>

                            {/* Mini Image Card */}
                            <div className={`rounded-lg border p-1.5 flex items-center gap-2 ${activeDarkTheme.tableImage.imageCardClass}`}>
                              <div className={`w-10 h-9 rounded-md border flex items-center justify-center shrink-0 ${activeDarkTheme.tableImage.imageThumbClass}`}>
                                <ImageIcon className={`w-4 h-4 ${activeDarkTheme.buttonAccent.accentTextClass}`} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className={`text-[11px] font-semibold truncate ${activeDarkTheme.tableImage.imageKeywordClass}`} dir="ltr">Speisekarte</div>
                                <div className={`text-[10px] truncate ${activeDarkTheme.tableImage.imageCaptionClass}`}>صورة توضيحية</div>
                              </div>
                              <span className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 ${activeDarkTheme.tableImage.imageListenBtnClass}`}>
                                <Volume2 className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* C. Element Category Tabs + Color/Style Options */}
                    <div className="space-y-2.5">
                      <span className="text-xs font-bold block">3) خصّص كل عنصر بشكل منفصل داخل الستايل:</span>

                      {/* 8 Element Tabs */}
                      <div className="flex flex-wrap gap-1.5">
                        {([
                          { key: "surface", label: "الخلفية والسطوح" },
                          { key: "userBubble", label: "رسالة المستخدم" },
                          { key: "buttonAccent", label: "الأزرار والأيقونات" },
                          { key: "headingBold", label: "العناوين والغامق" },
                          { key: "bodyText", label: "النص الأساسي" },
                          { key: "quoteWord", label: "الكلمات المقتبسة" },
                          { key: "subAccent", label: "العناوين الفرعية والأكواد" },
                          { key: "tableImage", label: "الجداول والصور" }
                        ] as Array<{ key: TempDarkElementKey; label: string }>).map((tab) => {
                          const isActive = activeStudioElement === tab.key;
                          return (
                            <button
                              key={tab.key}
                              type="button"
                              onClick={() => setActiveStudioElement(tab.key)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                                isActive
                                  ? isDarkChat
                                    ? activeDarkTheme.buttonAccent.pillActiveClass
                                    : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6] font-semibold"
                                  : isDarkChat
                                    ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.subtleBorder} text-slate-300 hover:border-white/25`
                                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              {tab.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Active Element Swatches */}
                      <div className={`p-3 rounded-xl border ${isDarkChat ? `${activeDarkTheme.surface.shellBg} ${activeDarkTheme.surface.subtleBorder}` : "bg-slate-50 border-slate-200"}`}>
                        {activeStudioElement === "surface" && (
                          <div className="flex flex-wrap gap-1.5">
                            {TEMP_DARK_SURFACE_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateTempDarkSelection((p) => ({ ...p, surfaceId: opt.id }))}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  tempDarkSelection.surfaceId === opt.id
                                    ? isDarkChat ? activeDarkTheme.buttonAccent.pillActiveClass : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6] font-semibold"
                                    : isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-300` : "bg-white border-slate-200 text-slate-700"
                                }`}
                              >
                                <span className={`w-3 h-3 rounded-full border border-white/30 ${opt.swatchClass}`} />
                                <span>{opt.label}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {activeStudioElement === "userBubble" && (
                          <div className="flex flex-wrap gap-1.5">
                            {TEMP_DARK_USER_BUBBLE_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateTempDarkSelection((p) => ({ ...p, userBubbleId: opt.id }))}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  tempDarkSelection.userBubbleId === opt.id
                                    ? isDarkChat ? activeDarkTheme.buttonAccent.pillActiveClass : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6] font-semibold"
                                    : isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-300` : "bg-white border-slate-200 text-slate-700"
                                }`}
                              >
                                <span className={`w-3 h-3 rounded-full border border-white/25 ${opt.swatchClass}`} />
                                <span>{opt.label}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {activeStudioElement === "buttonAccent" && (
                          <div className="flex flex-wrap gap-1.5">
                            {TEMP_DARK_BUTTON_ACCENT_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateTempDarkSelection((p) => ({ ...p, buttonAccentId: opt.id }))}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  tempDarkSelection.buttonAccentId === opt.id
                                    ? isDarkChat ? activeDarkTheme.buttonAccent.pillActiveClass : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6] font-semibold"
                                    : isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-300` : "bg-white border-slate-200 text-slate-700"
                                }`}
                              >
                                <span className={`w-3 h-3 rounded-full border border-black/25 ${opt.swatchClass}`} />
                                <span>{opt.label}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {activeStudioElement === "headingBold" && (
                          <div className="flex flex-wrap gap-1.5">
                            {TEMP_DARK_HEADING_BOLD_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateTempDarkSelection((p) => ({ ...p, headingBoldId: opt.id }))}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  tempDarkSelection.headingBoldId === opt.id
                                    ? isDarkChat ? activeDarkTheme.buttonAccent.pillActiveClass : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6] font-semibold"
                                    : isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-300` : "bg-white border-slate-200 text-slate-700"
                                }`}
                              >
                                <span className={`w-3 h-3 rounded-full border border-black/25 ${opt.swatchClass}`} />
                                <span>{opt.label}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {activeStudioElement === "bodyText" && (
                          <div className="flex flex-wrap gap-1.5">
                            {TEMP_DARK_BODY_TEXT_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateTempDarkSelection((p) => ({ ...p, bodyTextId: opt.id }))}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  tempDarkSelection.bodyTextId === opt.id
                                    ? isDarkChat ? activeDarkTheme.buttonAccent.pillActiveClass : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6] font-semibold"
                                    : isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-300` : "bg-white border-slate-200 text-slate-700"
                                }`}
                              >
                                <span className={`w-3 h-3 rounded-full border border-black/25 ${opt.swatchClass}`} />
                                <span>{opt.label}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {activeStudioElement === "quoteWord" && (
                          <div className="flex flex-wrap gap-1.5">
                            {TEMP_DARK_QUOTE_WORD_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateTempDarkSelection((p) => ({ ...p, quoteWordId: opt.id }))}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  tempDarkSelection.quoteWordId === opt.id
                                    ? isDarkChat ? activeDarkTheme.buttonAccent.pillActiveClass : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6] font-semibold"
                                    : isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-300` : "bg-white border-slate-200 text-slate-700"
                                }`}
                              >
                                <span className={`w-3 h-3 rounded-full border border-black/25 ${opt.swatchClass}`} />
                                <span>{opt.label}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {activeStudioElement === "subAccent" && (
                          <div className="flex flex-wrap gap-1.5">
                            {TEMP_DARK_SUB_ACCENT_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateTempDarkSelection((p) => ({ ...p, subAccentId: opt.id }))}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  tempDarkSelection.subAccentId === opt.id
                                    ? isDarkChat ? activeDarkTheme.buttonAccent.pillActiveClass : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6] font-semibold"
                                    : isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-300` : "bg-white border-slate-200 text-slate-700"
                                }`}
                              >
                                <span className={`w-3 h-3 rounded-full border border-black/25 ${opt.swatchClass}`} />
                                <span>{opt.label}</span>
                              </button>
                            ))}
                          </div>
                        )}

                        {activeStudioElement === "tableImage" && (
                          <div className="flex flex-wrap gap-1.5">
                            {TEMP_DARK_TABLE_IMAGE_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => updateTempDarkSelection((p) => ({ ...p, tableImageId: opt.id }))}
                                className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 cursor-pointer transition-colors ${
                                  tempDarkSelection.tableImageId === opt.id
                                    ? isDarkChat ? activeDarkTheme.buttonAccent.pillActiveClass : "bg-[#eef4ff] border-[#004ac6] text-[#004ac6] font-semibold"
                                    : isDarkChat ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-300` : "bg-white border-slate-200 text-slate-700"
                                }`}
                              >
                                <span className={`w-3 h-3 rounded-full border border-white/25 ${opt.swatchClass}`} />
                                <span>{opt.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Modal Footer */}
                <div
                  className={`px-4 sm:px-5 py-3 border-t flex items-center justify-between gap-2 ${
                    isDarkChat ? `${activeDarkTheme.surface.subtleBorder} ${activeDarkTheme.surface.shellBg}` : "border-slate-100 bg-[#f8fafc]"
                  }`}
                >
                  {settingsTab === "darkStudio" ? (
                    <button
                      type="button"
                      onClick={handleCopyDarkStyleSummary}
                      className={`px-3 py-2 font-semibold text-xs rounded-xl border transition-colors cursor-pointer flex items-center gap-1.5 ${
                        isDarkChat
                          ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardHoverBg} ${activeDarkTheme.surface.cardBorder} text-slate-200`
                          : "bg-white hover:bg-slate-50 border-slate-200 text-slate-700"
                      }`}
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>نسخ ملخص الشكل لاعتماده</span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <button
                    type="button"
                    onClick={() => setIsSettingsOpen(false)}
                    className={`px-4 py-2 font-semibold text-xs rounded-xl transition-colors cursor-pointer ${
                      isDarkChat
                        ? activeDarkTheme.buttonAccent.primaryBtnClass
                        : "bg-[#004ac6] hover:bg-[#003da6] text-white"
                    }`}
                  >
                    حفظ وإغلاق
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* CLEAR CHAT CONFIRMATION POPUP MODAL */}
        <AnimatePresence>
          {confirmClearChat && (
            <div
              className={`fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 ${enableChatAnimations ? "animate-fade-in" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                setConfirmClearChat(false);
              }}
            >
              <motion.div
                initial={enableChatAnimations ? { scale: 0.95, opacity: 0, y: 10 } : false}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={enableChatAnimations ? { scale: 0.95, opacity: 0, y: 10 } : undefined}
                transition={enableChatAnimations ? { duration: 0.14 } : { duration: 0 }}
                onClick={(e) => e.stopPropagation()}
                dir="rtl"
                className={`rounded-2xl max-w-xs w-full p-5 shadow-2xl border text-center space-y-4 ${
                  isDarkChat
                    ? `${activeDarkTheme.surface.cardBg} ${activeDarkTheme.surface.cardBorder} text-slate-100`
                    : "bg-white border-slate-200 text-slate-900"
                }`}
              >
                <div className="flex flex-col items-center gap-2.5">
                  <div
                    className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                      isDarkChat ? "bg-rose-500/15 text-rose-400" : "bg-rose-100 text-rose-600"
                    }`}
                  >
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <h3 className="font-bold text-sm">هل تريد مسح المحادثة؟</h3>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer active:scale-95 transition-all"
                  >
                    نعم
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearChat(false)}
                    className={`flex-1 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      isDarkChat
                        ? "bg-white/[0.08] hover:bg-white/[0.14] text-slate-200"
                        : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                    }`}
                  >
                    لا
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );

  if (embedded) {
    return modalContent;
  }

  if (typeof document !== "undefined") {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
