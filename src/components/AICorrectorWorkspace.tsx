import React, { useState, useEffect, useRef, useLayoutEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Menu, Sparkles, Send, Trash2, Plus, CheckCircle2, AlertCircle, AlertTriangle,
  Copy, Check, Volume2, ArrowLeft, BookOpen, ChevronDown, ChevronUp,
  RotateCcw, RotateCw, Award, Zap, HelpCircle, FileText, CheckCheck, Lightbulb, MessageSquare,
  Sliders, Settings, X, Bot, User, UserCheck, Users, ChevronLeft, ChevronRight, Languages,
  Edit3, Search, Image, Link2, Loader2, Maximize2, CheckSquare, Info, Layers,
  Sun, Moon, MoreVertical, ArrowDown
} from "lucide-react";

// Permanent Velvet-Gold Dark Theme (matching Assistant Window / ReviewChatModal)
const VELVET_GOLD_DARK_THEME = {
  surface: {
    outerBg: "bg-[#0A0910]",
    shellBg: "bg-[#111019]",
    shellBorder: "border-indigo-300/15",
    cardBg: "bg-[#191724]",
    cardHoverBg: "hover:bg-[#222030]",
    cardBorder: "border-indigo-300/15",
    drawerBg: "bg-[#15131F]",
    wellBg: "bg-[#100E18]",
    menuBg: "bg-[#1E1B2E]",
    subtleBorder: "border-indigo-300/15",
    mutedText: "text-[#A4A1B8]",
    dimText: "text-[#736F88]"
  },
  userBubble: {
    bubbleClass: "bg-[#818CF8]/22 border border-[#A5B4FC]/40 text-white"
  },
  buttonAccent: {
    primaryBtnClass: "bg-[#A5B4FC] hover:bg-[#C7D2FE] text-[#0F0E1A]",
    disabledBtnClass: "bg-[#242133] text-[#666280]",
    accentTextClass: "text-[#A5B4FC]",
    accentBorderClass: "border-[#A5B4FC]/40",
    accentFocusBorderClass: "focus-within:border-[#A5B4FC]/70",
    accentSoftCardClass: "bg-[#191724] border-[#A5B4FC]/30",
    toggleActiveClass: "bg-[#A5B4FC]",
    toggleInactiveClass: "bg-[#2C2840]",
    pillActiveClass: "bg-[#222030] border-[#A5B4FC]/50 text-[#A5B4FC]"
  },
  headingBold: {
    h1Class: "text-white",
    h2AndBoldClass: "text-[#FFFFFF]"
  },
  bodyText: {
    bodyClass: "text-[#F3F4F6]",
    secondaryClass: "text-[#D1D5DB]"
  },
  quoteWord: {
    quoteTextClass: "text-[#FCD34D] hover:text-[#FDE68A]",
    quoteActiveClass: "text-[#FDE68A]",
    doubleQuoteClass: "text-[#FCD34D]"
  },
  subAccent: {
    h3Class: "text-[#A5B4FC]",
    codeClass: "text-[#C4B5FD]",
    bulletClass: "text-[#A5B4FC]/80"
  },
  tableImage: {
    tableBoxClass: "border-indigo-300/20 bg-[#14121F]",
    tableHeadClass: "bg-[#1E1B2E] text-indigo-50 border-indigo-300/20",
    tableHeadCellBorderClass: "border-indigo-300/15",
    tableDividerClass: "divide-indigo-300/10",
    tableRowAltClass: "bg-indigo-950/25 hover:bg-indigo-950/45",
    tableCellClass: "text-slate-200 border-indigo-300/10",
    imageCardClass: "bg-[#14121F] border-indigo-300/20 hover:border-indigo-300/35",
    imageThumbClass: "bg-[#100E18] border-indigo-300/20",
    imageKeywordClass: "text-white",
    imageCaptionClass: "text-[#A4A1B8]",
    imageListenBtnClass: "bg-[#1E1B2E] hover:bg-[#27233B] text-[#A5B4FC] border-indigo-300/20"
  }
} as const;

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
  isDark?: boolean;
}> = ({ avatar, name, sizeClass = "w-11 h-11 text-2xl", isDark = false }) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatar]);

  const isImg = avatar && (avatar.startsWith("http://") || avatar.startsWith("https://") || avatar.startsWith("data:image/"));
  if (isImg && !imgError) {
    return (
      <img
        src={avatar}
        alt={name || "Persona Avatar"}
        className={`${sizeClass} rounded-full object-cover border shadow-2xs shrink-0 ${
          isDark ? "border-indigo-300/25 bg-[#100E18]" : "border-slate-200 bg-slate-100"
        }`}
        onError={() => setImgError(true)}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} rounded-full border flex items-center justify-center font-bold shrink-0 ${
        isDark
          ? "bg-[#1E1B2E] border-indigo-300/20 text-[#F3F4F6]"
          : "bg-slate-100 border-slate-200 text-slate-700"
      }`}
    >
      {(!isImg && avatar) ? avatar : "👤"}
    </div>
  );
};
import { CorrectorSession, CorrectorMessage, CorrectorAnalysis, Folder, Flashcard, Persona, PersonaReply, ExercisePersona, ExerciseChecklistItem } from "../types";
import { ReviewChatModal } from "./ReviewChatModal";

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
    isDefault: true
  }
];

// Persona Reply Message Card Component with Image Carousel Gallery
const PersonaMessageCard: React.FC<{
  msg: CorrectorMessage;
  personas: any[];
  onSpeak: (text: string, lang?: string) => void;
  onCopy: (text: string, id: string) => void;
  isCopied: boolean;
  onSaveFlashcards?: (msgId: string, analysis: CorrectorAnalysis) => void;
  autoSlideInterval?: number;
  onCreateCard?: (text: string) => Promise<void> | void;
  isDark?: boolean;
}> = ({ msg, personas, onSpeak, onCopy, isCopied, onSaveFlashcards, autoSlideInterval = 0, onCreateCard, isDark = false }) => {
  const [currentImgIndex, setCurrentImgIndex] = useState(0);
  const [showArabicTranslation, setShowArabicTranslation] = useState(false);
  const [showFullScreenImage, setShowFullScreenImage] = useState<string | null>(null);
  const [originalHeight, setOriginalHeight] = useState<number | null>(null);
  const textContainerRef = useRef<HTMLDivElement | null>(null);

  const reply = msg.personaReply;

  // Auto-slide carousel images timer effect (resets on manual or automatic flip)
  useEffect(() => {
    if (!autoSlideInterval || autoSlideInterval <= 0 || !reply?.imageUrls || reply.imageUrls.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentImgIndex((prev) => (prev < reply.imageUrls!.length - 1 ? prev + 1 : 0));
    }, autoSlideInterval);
    return () => clearInterval(timer);
  }, [autoSlideInterval, reply?.imageUrls, currentImgIndex]);

  useLayoutEffect(() => {
    if (!textContainerRef.current || showArabicTranslation) return;

    const el = textContainerRef.current;
    const updateHeight = () => {
      if (el.offsetHeight > 0) {
        setOriginalHeight(el.offsetHeight);
      }
    };

    updateHeight();

    const resizeObserver = new ResizeObserver(() => {
      updateHeight();
    });
    resizeObserver.observe(el);

    return () => {
      resizeObserver.disconnect();
    };
  }, [reply?.replyText, showArabicTranslation]);
  if (!reply) return null;

  const matchedPersona = personas?.find(
    (p) =>
      (reply.personaId && p.id === reply.personaId) ||
      (reply.personaName && p.name.trim().toLowerCase() === reply.personaName.trim().toLowerCase())
  );

  const displayAvatar = matchedPersona?.avatar || reply.personaAvatar || "🎭";
  const displayName = matchedPersona?.name || reply.personaName || "الشخصية";
  const displayJob = matchedPersona?.job || reply.personaJob;

  const imageUrls = reply.imageUrls || [];
  const imageQueries = reply.imageQueries || [];

  // Gesture / Swipe Sensitivity logic matching global app setting
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const mouseStartX = useRef<number | null>(null);
  const mouseStartY = useRef<number | null>(null);
  const isDragging = useRef<boolean>(false);
  const swipeTriggered = useRef<boolean>(false);
  const gestureDirection = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const lastTapRef = useRef<number>(0);

  // Fullscreen gesture refs
  const fsTouchStartX = useRef<number | null>(null);
  const fsTouchStartY = useRef<number | null>(null);
  const fsMouseStartX = useRef<number | null>(null);
  const fsMouseStartY = useRef<number | null>(null);
  const isFsDragging = useRef<boolean>(false);
  const fsSwipeTriggered = useRef<boolean>(false);
  const fsGestureDirection = useRef<'none' | 'horizontal' | 'vertical'>('none');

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

  const handleDoubleClickOrTap = () => {
    setShowFullScreenImage(imageUrls[currentImgIndex]);
  };

  // Card Touch gesture handlers (Horizontal swipe to cycle images, double-tap for zoom)
  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
    swipeTriggered.current = false;
    gestureDirection.current = 'none';
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartX.current || !touchStartY.current || swipeTriggered.current) return;
    const touch = e.touches[0];
    const diffX = touch.clientX - touchStartX.current;
    const diffY = touch.clientY - touchStartY.current;
    const sensitivity = getSensitivity();

    if (gestureDirection.current === 'none') {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 10 && absX > absY) {
        gestureDirection.current = 'horizontal';
      } else if (absY > 10 && absY > absX) {
        // Allow vertical touch move to pass through natively for chat scrolling
        gestureDirection.current = 'vertical';
      }
      return;
    }

    if (gestureDirection.current === 'horizontal' && imageUrls.length > 1 && Math.abs(diffX) > sensitivity) {
      swipeTriggered.current = true;
      if (diffX > 0) {
        handlePrevImg();
      } else {
        handleNextImg();
      }
    }
  };

  const handleTouchEnd = () => {
    touchStartX.current = null;
    touchStartY.current = null;

    // Fast double tap detection on image for touch screens
    const now = Date.now();
    if (!swipeTriggered.current && gestureDirection.current !== 'horizontal') {
      if (lastTapRef.current && (now - lastTapRef.current) < 320) {
        handleDoubleClickOrTap();
        lastTapRef.current = 0;
      } else {
        lastTapRef.current = now;
      }
    }

    gestureDirection.current = 'none';
  };

  // Card Mouse gesture handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    mouseStartX.current = e.clientX;
    mouseStartY.current = e.clientY;
    isDragging.current = true;
    swipeTriggered.current = false;
    gestureDirection.current = 'none';
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current || !mouseStartX.current || !mouseStartY.current || swipeTriggered.current) return;
    const diffX = e.clientX - mouseStartX.current;
    const diffY = e.clientY - mouseStartY.current;
    const sensitivity = getSensitivity();

    if (gestureDirection.current === 'none') {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 10 && absX > absY) {
        gestureDirection.current = 'horizontal';
      } else if (absY > 10 && absY > absX) {
        gestureDirection.current = 'vertical';
      }
      return;
    }

    if (gestureDirection.current === 'horizontal' && imageUrls.length > 1 && Math.abs(diffX) > sensitivity) {
      swipeTriggered.current = true;
      if (diffX > 0) {
        handlePrevImg();
      } else {
        handleNextImg();
      }
    }
  };

  const handleMouseUp = () => {
    isDragging.current = false;
    mouseStartX.current = null;
    mouseStartY.current = null;
    gestureDirection.current = 'none';
  };

  // Full Screen Touch gesture handlers (Swipe DOWN to exit, Horizontal swipe to cycle images)
  const handleFsTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    fsTouchStartX.current = touch.clientX;
    fsTouchStartY.current = touch.clientY;
    fsSwipeTriggered.current = false;
    fsGestureDirection.current = 'none';
  };

  const handleFsTouchMove = (e: React.TouchEvent) => {
    if (!fsTouchStartX.current || !fsTouchStartY.current || fsSwipeTriggered.current) return;
    const touch = e.touches[0];
    const diffX = touch.clientX - fsTouchStartX.current;
    const diffY = touch.clientY - fsTouchStartY.current;
    const sensitivity = getSensitivity();

    if (fsGestureDirection.current === 'none') {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 8 || absY > 8) {
        fsGestureDirection.current = absX > absY ? 'horizontal' : 'vertical';
      }
      return;
    }

    if (fsGestureDirection.current === 'vertical') {
      // Swiping DOWN exits full screen
      if (diffY > sensitivity * 1.3) {
        fsSwipeTriggered.current = true;
        setShowFullScreenImage(null);
      }
    } else if (fsGestureDirection.current === 'horizontal') {
      if (imageUrls.length > 1 && Math.abs(diffX) > sensitivity) {
        fsSwipeTriggered.current = true;
        if (diffX > 0) {
          handlePrevImg();
        } else {
          handleNextImg();
        }
      }
    }
  };

  const handleFsTouchEnd = () => {
    fsTouchStartX.current = null;
    fsTouchStartY.current = null;
    fsGestureDirection.current = 'none';
  };

  // Full Screen Mouse gesture handlers
  const handleFsMouseDown = (e: React.MouseEvent) => {
    fsMouseStartX.current = e.clientX;
    fsMouseStartY.current = e.clientY;
    isFsDragging.current = true;
    fsSwipeTriggered.current = false;
    fsGestureDirection.current = 'none';
  };

  const handleFsMouseMove = (e: React.MouseEvent) => {
    if (!isFsDragging.current || !fsMouseStartX.current || !fsMouseStartY.current || fsSwipeTriggered.current) return;
    const diffX = e.clientX - fsMouseStartX.current;
    const diffY = e.clientY - fsMouseStartY.current;
    const sensitivity = getSensitivity();

    if (fsGestureDirection.current === 'none') {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 8 || absY > 8) {
        fsGestureDirection.current = absX > absY ? 'horizontal' : 'vertical';
      }
      return;
    }

    if (fsGestureDirection.current === 'vertical') {
      // Swiping DOWN exits full screen
      if (diffY > sensitivity * 1.3) {
        fsSwipeTriggered.current = true;
        setShowFullScreenImage(null);
      }
    } else if (fsGestureDirection.current === 'horizontal') {
      if (imageUrls.length > 1 && Math.abs(diffX) > sensitivity) {
        fsSwipeTriggered.current = true;
        if (diffX > 0) {
          handlePrevImg();
        } else {
          handleNextImg();
        }
      }
    }
  };

  const handleFsMouseUp = () => {
    isFsDragging.current = false;
    fsMouseStartX.current = null;
    fsMouseStartY.current = null;
    fsGestureDirection.current = 'none';
  };

  return (
    <div className="space-y-4">
      {/* Persona Info Header */}
      <div
        dir="auto"
        className={`flex items-center justify-between pb-3 border-b flex-wrap gap-2 ${
          isDark ? "border-indigo-300/15" : "border-slate-100"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <PersonaAvatarDisplay avatar={displayAvatar} name={displayName} sizeClass="w-10 h-10 text-lg" isDark={isDark} />
          <div>
            <div className="flex items-center gap-2">
              <span className={`font-bold text-sm sm:text-base ${isDark ? "text-white" : "text-slate-900"}`}>{displayName}</span>
            </div>
            {displayJob && (
              <p className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>{displayJob}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {reply.replyTextArabic && (
            <button
              onClick={() => setShowArabicTranslation(!showArabicTranslation)}
              className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-medium border ${
                isDark
                  ? showArabicTranslation
                    ? "bg-[#222030] text-[#FCD34D] border-[#FCD34D]/40"
                    : "bg-[#1E1B2E] hover:bg-[#27233B] text-[#F3F4F6] border-indigo-300/20"
                  : showArabicTranslation
                  ? "bg-blue-50 text-blue-700 border-blue-200"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
              }`}
              title={showArabicTranslation ? "عرض النص الأصلي باللغة المستهدفة" : "عرض الترجمة والتوضيح بالعربية"}
            >
              <Languages className={`w-3.5 h-3.5 ${isDark ? (showArabicTranslation ? "text-[#FCD34D]" : "text-[#A5B4FC]") : "text-blue-600"}`} />
              <span>{showArabicTranslation ? "النص الأصلي" : "الترجمة"}</span>
            </button>
          )}

          <button
            onClick={() => onSpeak(reply.replyText, msg.targetLanguage)}
            className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-medium border ${
              isDark
                ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#F3F4F6] border-indigo-300/20"
                : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
            }`}
            title="استماع لنطق الرد"
          >
            <Volume2 className={`w-3.5 h-3.5 ${isDark ? "text-[#A5B4FC]" : "text-blue-600"}`} />
            <span className="hidden sm:inline">استماع</span>
          </button>

          <button
            onClick={() => onCopy(reply.replyText, msg.id)}
            className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-medium border ${
              isDark
                ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#F3F4F6] border-indigo-300/20"
                : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
            }`}
            title="نسخ النص"
          >
            {isCopied ? (
              <>
                <Check className={`w-3.5 h-3.5 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                <span className={`font-semibold hidden sm:inline ${isDark ? "text-emerald-300" : "text-emerald-700"}`}>تم النسخ</span>
              </>
            ) : (
              <>
                <Copy className={`w-3.5 h-3.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`} />
                <span className="hidden sm:inline">نسخ</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Main Content Area: Reply Text cleanly on card surface, Image Gallery side-by-side without inner scroll trap */}
      <div className={`flex flex-col ${imageUrls.length > 0 ? "md:flex-row md:items-start" : ""} gap-4`}>
        {/* Reply Text */}
        <div
          ref={textContainerRef}
          dir={showArabicTranslation ? "rtl" : "auto"}
          style={{
            minHeight: originalHeight ? `${originalHeight}px` : undefined,
          }}
          className={`order-1 md:order-2 flex-1 w-full py-1 font-normal text-[14.5px] sm:text-[15.5px] leading-[1.85] text-start transition-colors duration-200 ${
            isDark ? "text-[#F3F4F6]" : "text-slate-800"
          }`}
        >
          {showArabicTranslation ? (
            <div className="animate-fade-in">
              <FormattedText isDark={isDark} text={reply.replyTextArabic} onSpeak={(t) => onSpeak(t, msg.targetLanguage)} onCopy={(t) => onCopy(t, msg.id)} onCreateCard={onCreateCard} />
            </div>
          ) : (
            <FormattedText isDark={isDark} text={reply.replyText} onSpeak={(t) => onSpeak(t, msg.targetLanguage)} onCopy={(t) => onCopy(t, msg.id)} onCreateCard={onCreateCard} />
          )}
        </div>

        {/* Image Gallery Carousel */}
        {imageUrls.length > 0 && (
          <div className="order-2 md:order-1 w-full md:w-64 lg:w-72 shrink-0 flex flex-col justify-center">
            <div 
              className={`relative w-full h-60 sm:h-64 md:h-auto md:aspect-square rounded-2xl overflow-hidden border shadow-xs group select-none touch-pan-y cursor-pointer ${
                isDark ? "bg-[#100E18] border-indigo-300/20" : "bg-slate-100 border-slate-200"
              }`}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={() => { isDragging.current = false; mouseStartX.current = null; }}
              onDoubleClick={handleDoubleClickOrTap}
            >
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.img
                  key={currentImgIndex}
                  src={imageUrls[currentImgIndex]}
                  alt={`صورة توضيحية لرد ${reply.personaName}`}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.28, ease: "easeOut" }}
                  className="w-full h-full object-cover pointer-events-none absolute inset-0"
                />
              </AnimatePresence>

              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20 pointer-events-none" />

              {/* Modern Dot Pagination Bar */}
              {imageUrls.length > 1 && (
                <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/20 shadow-lg z-10 transition-all">
                  {imageUrls.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCurrentImgIndex(idx);
                      }}
                      className={`transition-all duration-300 rounded-full cursor-pointer focus:outline-none ${
                        idx === currentImgIndex
                          ? isDark ? "w-5 h-2 bg-[#A5B4FC] shadow-xs" : "w-5 h-2 bg-white shadow-xs"
                          : "w-2 h-2 bg-white/40 hover:bg-white/80 active:scale-125"
                      }`}
                      title={`عرض الصورة ${idx + 1} من ${imageUrls.length}`}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>



      {showFullScreenImage && (
        <div
          className="fixed inset-0 z-50 bg-[#0A0910]/95 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in select-none touch-pan-y"
          onClick={() => setShowFullScreenImage(null)}
        >
          <div 
            className="relative max-w-4xl w-full max-h-[calc(var(--app-vh)*92)] overflow-hidden rounded-3xl shadow-2xl border border-indigo-300/20 flex flex-col items-center bg-[#111019] cursor-pointer"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={handleFsTouchStart}
            onTouchMove={handleFsTouchMove}
            onTouchEnd={handleFsTouchEnd}
            onMouseDown={handleFsMouseDown}
            onMouseMove={handleFsMouseMove}
            onMouseUp={handleFsMouseUp}
            onMouseLeave={() => { isFsDragging.current = false; fsMouseStartX.current = null; }}
          >
            <div className="relative w-full h-[calc(var(--app-vh)*80)] flex items-center justify-center overflow-hidden">
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.img 
                  key={currentImgIndex}
                  src={imageUrls[currentImgIndex] || showFullScreenImage} 
                  alt="عرض الصورة بالكامل" 
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  transition={{ duration: 0.28, ease: "easeOut" }}
                  className="max-w-full max-h-[calc(var(--app-vh)*80)] object-contain pointer-events-none select-none p-2 absolute" 
                />
              </AnimatePresence>
            </div>
            {imageQueries[currentImgIndex] && (
              <div className="w-full bg-[#15131F] p-3 text-center border-t border-indigo-300/15" dir="ltr">
                <span className="font-mono text-xs sm:text-sm text-[#A5B4FC] font-bold">
                  🔍 {imageQueries[currentImgIndex]}
                </span>
              </div>
            )}

            {/* Modern Dot Pagination Bar in full screen view */}
            {imageUrls.length > 1 && (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 flex items-center justify-center gap-2 px-3.5 py-2 rounded-full bg-black/75 backdrop-blur-md border border-indigo-300/20 shadow-xl z-20">
                {imageUrls.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCurrentImgIndex(idx);
                    }}
                    className={`transition-all duration-300 rounded-full cursor-pointer focus:outline-none ${
                      idx === currentImgIndex
                        ? "w-6 h-2.5 bg-[#A5B4FC] shadow-md ring-2 ring-[#A5B4FC]/40"
                        : "w-2.5 h-2.5 bg-white/40 hover:bg-white/80 active:scale-125"
                    }`}
                    title={`عرض الصورة ${idx + 1} من ${imageUrls.length}`}
                  />
                ))}
              </div>
            )}

            <div className="absolute top-3 left-3 flex items-center gap-2 z-20">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSpeak(showArabicTranslation ? reply.replyTextArabic || reply.replyText : reply.replyText, msg.targetLanguage);
                }}
                className="h-9 px-3 rounded-full bg-[#191724]/90 hover:bg-[#222030] text-white flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-indigo-300/25 shadow-lg active:scale-95 text-xs font-bold"
                title="استماع لنطق رد الشخصية المتعلق بالصور"
              >
                <Volume2 className="w-4 h-4 text-[#A5B4FC] shrink-0" />
                <span>استماع</span>
              </button>

              <button
                type="button"
                onClick={() => setShowFullScreenImage(null)}
                className="w-9 h-9 rounded-full bg-[#191724]/90 hover:bg-[#222030] text-white flex items-center justify-center transition-all cursor-pointer border border-indigo-300/25 shadow-lg active:scale-90"
                title="إغلاق"
              >
                ✕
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

// Interactive span for single-quoted text ("word") matching Assistant Window (ReviewChatModal) standard
const QuotedTextInteractiveSpan: React.FC<{
  quotedText: string;
  isDark?: boolean;
  onSpeak?: (text: string) => void;
  onCopy?: (text: string) => void;
  onCreateCard?: (text: string) => Promise<void> | void;
  onOpenChat?: (text: string) => void;
}> = ({ quotedText, isDark = false, onSpeak, onCopy, onCreateCard, onOpenChat }) => {
  const dt = VELVET_GOLD_DARK_THEME;
  const [showTooltip, setShowTooltip] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isCreatingCard, setIsCreatingCard] = useState(false);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isLongPressRef = useRef(false);

  const cleanText = quotedText.trim();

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
      await onCreateCard(cleanText);
      setShowTooltip(false);
    } catch (err) {
      console.error("Card creation error:", err);
    } finally {
      setIsCreatingCard(false);
    }
  };

  return (
    <span className="relative inline mx-0.5">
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
          const sel = window.getSelection?.()?.toString();
          if (!sel) {
            e.preventDefault();
            e.stopPropagation();
            setShowTooltip((prev) => !prev);
          }
        }}
        className={`transition-colors duration-150 cursor-pointer select-text font-semibold ${
          isDark
            ? showTooltip
              ? `${dt.quoteWord.quoteActiveClass} underline decoration-current underline-offset-4`
              : `${dt.quoteWord.quoteTextClass} underline decoration-white/25 hover:decoration-current underline-offset-4`
            : showTooltip
              ? "text-[#004ac6] underline decoration-[#004ac6] underline-offset-4"
              : "text-slate-950 hover:text-[#004ac6] underline decoration-slate-300 hover:decoration-[#004ac6]/50 underline-offset-4"
        }`}
        title="انقر لإظهار خيارات: استماع، نسخ، أو إضافة كبطاقة"
        dir="auto"
      >
        "{cleanText}"
      </bdi>

      {/* Floating Action Bubble */}
      {showTooltip && (
        <>
          <div
            className="fixed inset-0 z-[999999] bg-black/20"
            onClick={(e) => {
              e.stopPropagation();
              setShowTooltip(false);
            }}
          />

          <div
            dir="rtl"
            className={`absolute bottom-full left-1/2 -translate-x-1/2 mb-2 z-[1000000] p-1.5 rounded-xl shadow-xl border flex items-center gap-1 whitespace-nowrap text-xs font-sans select-none ${
              isDark
                ? `${dt.surface.cardBg} text-slate-100 ${dt.surface.cardBorder}`
                : "bg-white text-slate-900 border-slate-200"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={handleSpeakAction}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-semibold transition-colors active:scale-95 cursor-pointer ${
                isDark
                  ? dt.buttonAccent.primaryBtnClass
                  : "bg-[#004ac6] hover:bg-[#003da6] text-white"
              }`}
              title="استماع للنطق الصوتي"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>استماع</span>
            </button>

            <button
              type="button"
              onClick={handleCopyAction}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors active:scale-95 cursor-pointer border ${
                copied
                  ? "bg-emerald-600 text-white border-emerald-600"
                  : isDark
                    ? "bg-[#1E1B2E] hover:bg-[#27233B] text-slate-200 border-indigo-300/20"
                    : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
              }`}
              title="نسخ النص"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? "تم النسخ" : "نسخ"}</span>
            </button>

            {onCreateCard && (
              <button
                type="button"
                onClick={handleCreateCardAction}
                disabled={isCreatingCard}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors active:scale-95 cursor-pointer border disabled:opacity-50 ${
                  isDark
                    ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#FCD34D] border-indigo-300/20"
                    : "bg-slate-50 hover:bg-amber-50 text-slate-800 hover:text-amber-800 border-slate-200"
                }`}
                title="حفظ كبطاقة"
              >
                {isCreatingCard ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5" />}
                <span>بطاقة</span>
              </button>
            )}

            {onOpenChat && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setShowTooltip(false);
                  onOpenChat(cleanText);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors active:scale-95 cursor-pointer border ${
                  isDark
                    ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#A5B4FC] border-indigo-300/20"
                    : "bg-slate-900 hover:bg-slate-800 text-white border-slate-900"
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>شات للجملة</span>
              </button>
            )}
          </div>
        </>
      )}
    </span>
  );
};

// Helper to parse inline formatting recursively matching ReviewChatModal
const parseInlineContent = (
  lineText: string,
  isDark = false,
  onSpeak?: (text: string) => void,
  onCopy?: (text: string) => void,
  onCreateCard?: (text: string) => Promise<void> | void,
  onOpenChat?: (text: string) => void
): React.ReactNode => {
  if (!lineText) return null;
  const dt = VELVET_GOLD_DARK_THEME;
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
          {parseInlineContent(inner, isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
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
          {parseInlineContent(inner, isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
        </code>
      );
    } else if (isItalic) {
      const inner = match[9] || "";
      parts.push(
        <em key={match.index} className={`italic ${isDark ? dt.bodyText.secondaryClass : "text-slate-600"}`}>
          {parseInlineContent(inner, isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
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
            onSpeak={onSpeak}
            onCopy={onCopy}
            onCreateCard={onCreateCard}
            onOpenChat={onOpenChat}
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

// FormattedText component matching ReviewChatModal Markdown, Table, List, and Heading standards
const FormattedText: React.FC<{
  text: string;
  isDark?: boolean;
  className?: string;
  onSpeak?: (text: string) => void;
  onCopy?: (text: string) => void;
  onCreateCard?: (text: string) => Promise<void> | void;
  onOpenChat?: (text: string) => void;
}> = ({ text, isDark = false, className = "", onSpeak, onCopy, onCreateCard, onOpenChat }) => {
  if (!text) return null;
  const dt = VELVET_GOLD_DARK_THEME;

  // Normalize HTML <br> tags into standard line breaks (\n)
  const cleanedText = text
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/&lt;br\s*\/?&gt;/gi, "\n");

  const rawLines = cleanedText.split("\n");
  const blocks = parseCorrectorMarkdownBlocks(rawLines);

  return (
    <div
      dir="auto"
      className={`space-y-3 text-[14px] sm:text-[15px] leading-[1.9] font-normal text-start select-text ${
        isDark ? dt.bodyText.bodyClass : "text-slate-800"
      } ${className}`}
    >
      {blocks.map((block, bIdx) => {
        // Render Markdown Table with touch-auto so vertical scrolling works smoothly over tables
        if (block.type === "table") {
          return (
            <div
              key={bIdx}
              className={`w-full my-2.5 overflow-x-auto rounded-xl border max-w-full pb-0.5 touch-auto ${
                isDark
                  ? `${dt.tableImage.tableBoxClass} table-scrollbar-thin`
                  : "border-[#dce8fb] bg-white table-scrollbar-light"
              }`}
            >
              <table className="w-max min-w-full text-[12px] sm:text-[13px] text-start border-collapse tabular-nums">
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
                          className={`px-3 py-2 whitespace-nowrap border-l last:border-l-0 ${
                            isDark ? dt.tableImage.tableHeadCellBorderClass : "border-[#dce8fb]"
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
                          {parseInlineContent(h, isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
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
                            className={`px-3 py-2 whitespace-nowrap border-l last:border-l-0 ${
                              isDark ? dt.tableImage.tableCellClass : "text-slate-700 border-[#edf2fb]"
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
                            {parseInlineContent(cell, isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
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
        if (trimmed === "---" || trimmed === "***" || trimmed === "___" || trimmed === "–--" || trimmed === "- - -") {
          return <hr key={bIdx} className={`my-2.5 border-t ${isDark ? dt.surface.subtleBorder : "border-[#e3edfc]"}`} />;
        }

        // 2. Headings (#, ##, ###)
        const headingMatch = line.match(/^(\s*)(#{1,6})\s+(.+)$/);
        if (headingMatch) {
          const level = headingMatch[2].length;
          const title = headingMatch[3];
          if (level === 1) {
            return (
              <h1
                key={bIdx}
                dir="auto"
                className={`font-bold text-[15.5px] sm:text-[16px] mt-4 mb-2 pb-1.5 border-b text-start ${
                  isDark ? `${dt.headingBold.h1Class} ${dt.surface.subtleBorder}` : "text-slate-950 border-[#dbe7fb]"
                }`}
              >
                {parseInlineContent(title, isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
              </h1>
            );
          }
          if (level === 2) {
            return (
              <h2
                key={bIdx}
                dir="auto"
                className={`font-bold text-[14.5px] sm:text-[15px] mt-3.5 mb-1.5 text-start ${
                  isDark ? dt.headingBold.h2AndBoldClass : "text-[#0f2957]"
                }`}
              >
                {parseInlineContent(title, isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
              </h2>
            );
          }
          return (
            <h3
              key={bIdx}
              dir="auto"
              className={`font-semibold text-[14px] mt-3 mb-1 text-start ${
                isDark ? dt.subAccent.h3Class : "text-[#004ac6]"
              }`}
            >
              {parseInlineContent(title, isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
            </h3>
          );
        }

        // 3. Bullet lists with indentation support
        const bulletMatch = line.match(/^(\s*)([-*•])\s+(.+)$/);
        if (bulletMatch) {
          const indent = bulletMatch[1].length;
          const isSub = indent >= 2;
          return (
            <div
              key={bIdx}
              dir="auto"
              className={`flex items-start gap-2.5 my-1.5 text-start ${
                isSub
                  ? `ms-5 sm:ms-6 ${isDark ? dt.bodyText.secondaryClass : "text-slate-600"}`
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
              <div className="flex-1 text-start leading-[1.85] text-[14px] sm:text-[15px]">
                {parseInlineContent(bulletMatch[3], isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
              </div>
            </div>
          );
        }

        // 4. Numbered lists with indentation support (clean tabular numerals, no pills)
        const numMatch = line.match(/^(\s*)(\d+[\.\)])\s+(.+)$/);
        if (numMatch) {
          const indent = numMatch[1].length;
          const isSub = indent >= 2;
          return (
            <div
              key={bIdx}
              dir="auto"
              className={`flex items-start gap-2.5 my-1.5 text-start ${
                isSub
                  ? `ms-5 sm:ms-6 ${isDark ? dt.bodyText.secondaryClass : "text-slate-600"}`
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
              <div className="flex-1 text-start leading-[1.85] text-[14px] sm:text-[15px]">
                {parseInlineContent(numMatch[3], isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
              </div>
            </div>
          );
        }

        // 5. Empty line
        if (trimmed === "") {
          return <div key={bIdx} className="h-2" />;
        }

        // 6. Regular text line
        return (
          <div
            key={bIdx}
            dir="auto"
            className={`min-h-[1.35em] text-start leading-[1.9] text-[14px] sm:text-[15px] ${
              isDark ? dt.bodyText.bodyClass : "text-slate-800"
            }`}
          >
            {parseInlineContent(line, isDark, onSpeak, onCopy, onCreateCard, onOpenChat)}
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
}> = ({ session, onToggleStep, isDark = true }) => {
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
    <div className={`rounded-2xl p-3.5 space-y-3 font-sans text-right my-2 animate-fade-in border ${
      isDark
        ? "bg-[#191724] border-indigo-300/15 text-[#F3F4F6]"
        : "bg-[#f8fbff] border-[#dbe7fb] text-slate-900"
    }`}>
      {/* Clean Minimalist Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
            isDark
              ? "bg-[#1E1B2E] border-indigo-300/20 text-[#A5B4FC]"
              : "bg-blue-50 border-blue-200 text-blue-700"
          }`}>
            <CheckSquare className="w-4 h-4" />
          </div>
          <h4 className={`font-bold text-xs sm:text-sm flex items-center gap-1.5 ${
            isDark ? "text-white" : "text-slate-900"
          }`}>
            <span>خطوات التمرين</span>
            <span className={`text-xs font-medium tabular-nums ${
              isDark ? "text-[#A4A1B8]" : "text-slate-500"
            }`}>({completedCount}/{totalCount})</span>
          </h4>
        </div>

        <div className="flex items-center gap-2">
          <div className={`text-xs font-semibold border px-2 py-0.5 rounded-md tabular-nums ${
            isDark
              ? "text-emerald-300 bg-emerald-500/15 border-emerald-400/25"
              : "text-emerald-700 bg-emerald-50 border-emerald-200"
          }`}>
            {progressPercent}%
          </div>

          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className={`p-1 rounded-lg transition-colors cursor-pointer ${
              isDark
                ? "hover:bg-[#222030] text-[#A4A1B8] hover:text-white"
                : "hover:bg-slate-200/70 text-slate-500 hover:text-slate-800"
            }`}
            title={isExpanded ? "طي اللائحة" : "توسيع اللائحة"}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className={`w-full h-1.5 rounded-full overflow-hidden ${
        isDark ? "bg-[#2C2840]" : "bg-slate-200"
      }`}>
        <div
          className={`h-full transition-all duration-500 rounded-full ${
            isDark ? "bg-[#A5B4FC]" : "bg-emerald-600"
          }`}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* All Completed Celebration Banner */}
      {isAllCompleted && (
        <div className={`p-2.5 border rounded-xl flex items-center gap-2 text-xs font-semibold animate-fade-in ${
          isDark
            ? "bg-emerald-500/15 border-emerald-400/25 text-emerald-300"
            : "bg-emerald-50 border-emerald-200 text-emerald-800"
        }`}>
          <Award className={`w-4 h-4 shrink-0 ${isDark ? "text-emerald-300" : "text-emerald-600"}`} />
          <span>تم إنجاز كافة خطوات التمرين بنجاح</span>
        </div>
      )}

      {/* Checklist Items list */}
      {isExpanded && (
        <div className={`space-y-2 pt-2 border-t ${isDark ? "border-indigo-300/15" : "border-slate-200"}`}>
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
                  isDark
                    ? isDone
                      ? "bg-[#14121F] border-indigo-300/10 text-[#736F88]"
                      : isActive
                      ? "bg-[#222030] border-[#A5B4FC]/60 text-white"
                      : "bg-[#15131F] border-indigo-300/15 text-[#D1D5DB] hover:border-indigo-300/30"
                    : isDone
                      ? "bg-slate-100/70 border-slate-200 text-slate-400"
                      : isActive
                      ? "bg-white border-blue-500 ring-1 ring-blue-500/20 text-slate-900 shadow-2xs"
                      : "bg-white border-slate-200 text-slate-700 hover:border-slate-300"
                }`}
              >
                {/* Checkbox Icon */}
                <div className="shrink-0 mt-0.5">
                  {isDone ? (
                    <CheckCircle2 className={`w-4 h-4 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                  ) : isActive ? (
                    <div className={`w-4 h-4 rounded-md border-2 flex items-center justify-center ${
                      isDark ? "border-[#A5B4FC] bg-[#A5B4FC]/20" : "border-blue-600 bg-blue-50"
                    }`}>
                      <div className={`w-1.5 h-1.5 rounded-full ${isDark ? "bg-[#A5B4FC]" : "bg-blue-600"}`} />
                    </div>
                  ) : (
                    <div className={`w-4 h-4 rounded-md border ${
                      isDark ? "border-indigo-300/30 bg-[#100E18]" : "border-slate-300 bg-white"
                    }`} />
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                      isDark
                        ? isDone
                          ? "text-[#736F88] line-through"
                          : isActive
                          ? "text-[#FCD34D]"
                          : "text-[#A4A1B8]"
                        : isDone
                          ? "text-slate-400 line-through"
                          : isActive
                          ? "text-blue-700"
                          : "text-slate-500"
                    }`}>
                      #{idx + 1}
                    </span>

                    {speakerInfo && (
                      <div className="inline-flex items-center gap-1.5 shrink-0">
                        <PersonaAvatarDisplay avatar={speakerInfo.avatar} name={speakerInfo.name} sizeClass="w-4 h-4 text-[10px]" isDark={isDark} />
                        <span className={`font-semibold text-xs ${
                          isDark
                            ? isDone ? "text-[#736F88] line-through" : "text-[#F3F4F6]"
                            : isDone ? "text-slate-400 line-through" : "text-slate-700"
                        }`}>
                          {speakerInfo.name}
                        </span>
                      </div>
                    )}

                    {isActive && (
                      <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md mr-auto ${
                        isDark
                          ? "text-[#A5B4FC] bg-[#1E1B2E] border border-[#A5B4FC]/30"
                          : "text-blue-700 bg-blue-50"
                      }`}>
                        الخطوة الحالية
                      </span>
                    )}
                  </div>

                  <p className={`text-xs sm:text-sm leading-relaxed ${
                    isDark
                      ? isDone
                        ? "text-[#736F88] line-through font-normal"
                        : isActive
                        ? "text-white font-medium"
                        : "text-[#D1D5DB] font-normal"
                      : isDone
                        ? "text-slate-400 line-through font-normal"
                        : isActive
                        ? "text-slate-900 font-medium"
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

// Sticky Header Bar for Pinned Step & Exercise Context Visibility (Unified Dual-Theme Surface)
const StickyExerciseHeaderBar: React.FC<{
  session: CorrectorSession;
  onToggleStep: (stepId: string) => void;
  isDark?: boolean;
}> = ({ session, onToggleStep, isDark = true }) => {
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
      <div className={`sticky top-0 z-20 backdrop-blur-md border-b font-sans text-right animate-fade-in ${
        isDark
          ? "bg-[#15131F]/95 border-indigo-300/15 text-[#F3F4F6]"
          : "bg-white/95 border-[#dbe7fb] text-slate-900"
      }`}>
        {/* Header Row */}
        <div className="flex items-stretch select-none">
          {/* Step Counter Badge */}
          <button
            type="button"
            onClick={() => {
              setIsExpanded(!isExpanded);
              setIsFullSentenceExpanded(false);
            }}
            className={`flex items-center justify-center gap-1 shrink-0 px-3.5 py-2.5 text-xs font-mono font-semibold border-l transition-colors cursor-pointer tabular-nums ${
              isDark
                ? "bg-[#1E1B2E] hover:bg-[#222030] text-[#FCD34D] border-indigo-300/15"
                : "bg-blue-50/80 hover:bg-blue-100/80 text-blue-700 border-[#dbe7fb]"
            }`}
            title="اضغط لعرض خطوات التمرين"
          >
            <span>#{isAllDone ? totalCount : activeStepNum}</span>
            <span className={isDark ? "text-[#736F88]" : "text-slate-400"}>/</span>
            <span className={isDark ? "text-[#A4A1B8]" : "text-slate-600"}>{totalCount}</span>
            <ChevronDown className={`w-3.5 h-3.5 mr-0.5 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
          </button>

          {/* Sentence Text Area */}
          <div
            onClick={() => {
              setIsFullSentenceExpanded(!isFullSentenceExpanded);
              setIsExpanded(false);
            }}
            className={`min-w-0 flex-1 cursor-pointer px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2 ${
              isDark ? "hover:bg-[#191724]" : "hover:bg-slate-50"
            }`}
            title={isFullSentenceExpanded ? "اضغط لتقليص النص" : "اضغط لعرض كامل النص"}
          >
            {isAllDone ? (
              <span className={`text-xs sm:text-sm font-semibold flex items-center gap-1.5 ${
                isDark ? "text-emerald-300" : "text-emerald-700"
              }`}>
                <CheckCircle2 className={`w-4 h-4 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                <span>اكتمل التمرين بنجاح</span>
              </span>
            ) : activeStep ? (
              <span className={`font-medium text-xs sm:text-sm leading-snug transition-all ${
                isDark ? "text-[#F3F4F6]" : "text-slate-800"
              } ${
                isFullSentenceExpanded ? "whitespace-normal break-words" : "truncate block"
              }`}>
                {activeStep.objective}
              </span>
            ) : (
              <p className={`text-xs sm:text-sm font-medium truncate ${
                isDark ? "text-[#A4A1B8]" : "text-slate-600"
              }`}>
                {session.exerciseContext || "تمرين تفاعلي"}
              </p>
            )}
          </div>
        </div>

        {/* Dropdown Tray: Sentences & Steps + Info Button */}
        {isExpanded && (
          <div className={`p-3.5 border-t max-h-[calc(var(--app-vh)*70)] overflow-y-auto space-y-3 shadow-sm ${
            isDark
              ? "bg-[#15131F] border-indigo-300/15"
              : "bg-white border-[#dbe7fb]"
          }`}>
            <div className={`flex items-center justify-between pb-2 border-b ${
              isDark ? "border-indigo-300/15" : "border-slate-100"
            }`}>
              <span className={`text-xs sm:text-sm font-bold ${isDark ? "text-white" : "text-slate-900"}`}>
                قائمة خطوات التمرين
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowInfoModal(true);
                }}
                className={`px-2.5 py-1.5 border text-xs font-semibold rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 ${
                  isDark
                    ? "bg-[#1E1B2E] hover:bg-[#222030] text-[#A5B4FC] border-indigo-300/20"
                    : "bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200"
                }`}
              >
                <Info className="w-3.5 h-3.5" />
                <span>تفاصيل السيناريو والشخصيات</span>
              </button>
            </div>
            <ExerciseChecklistWidget session={session} onToggleStep={onToggleStep} isDark={isDark} />
          </div>
        )}
      </div>

      {/* Exercise Info Modal */}
      {showInfoModal && (
        <div className={`fixed inset-0 z-50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-fade-in font-sans text-right ${
          isDark ? "bg-black/75" : "bg-slate-900/50"
        }`} dir="rtl">
          <div className={`relative max-w-2xl w-full border rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] ${
            isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-200 text-slate-900"
          }`}>
            {/* Modal Header */}
            <div className={`p-4 sm:p-5 border-b flex items-center justify-between gap-3 ${
              isDark ? "bg-[#111019] border-indigo-300/15" : "bg-white border-slate-100"
            }`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
                  isDark
                    ? "bg-[#1E1B2E] border-indigo-300/20 text-[#A5B4FC]"
                    : "bg-blue-50 border-blue-100 text-blue-600"
                }`}>
                  <Info className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className={`text-sm sm:text-base font-bold truncate ${isDark ? "text-white" : "text-slate-900"}`}>
                    {session.exerciseTitle || "تفاصيل سيناريو التمرين"}
                  </h3>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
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
                      ? "bg-[#1E1B2E] hover:bg-[#222030] text-[#D1D5DB] border-indigo-300/20"
                      : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                  }`}
                >
                  {copiedField === "all" ? (
                    <>
                      <Check className={`w-3.5 h-3.5 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                      <span className={isDark ? "text-emerald-300" : "text-emerald-700"}>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className={`w-3.5 h-3.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`} />
                      <span className="hidden sm:inline">نسخ الكل</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowInfoModal(false)}
                  className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                    isDark
                      ? "hover:bg-[#222030] text-[#A4A1B8] hover:text-white"
                      : "hover:bg-slate-100 text-slate-400 hover:text-slate-700"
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
                <div className={`border rounded-xl p-4 space-y-2 ${
                  isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                }`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-semibold text-xs sm:text-sm ${isDark ? "text-white" : "text-slate-900"}`}>
                      سياق التمرين والجملة الرئيسية
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(session.exerciseContext!, "context")}
                      className={`p-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium ${
                        isDark
                          ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]"
                          : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/70"
                      }`}
                      title="نسخ السياق"
                    >
                      {copiedField === "context" ? (
                        <Check className={`w-3.5 h-3.5 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedField === "context" ? "تم النسخ" : "نسخ"}</span>
                    </button>
                  </div>
                  <p className={`font-normal leading-relaxed ${isDark ? "text-[#F3F4F6]" : "text-slate-700"}`}>
                    {session.exerciseContext}
                  </p>
                </div>
              )}

              {/* Variables / Conditions */}
              {session.exerciseVariables && (
                <div className={`border rounded-xl p-4 space-y-2 ${
                  isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                }`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-semibold text-xs sm:text-sm ${isDark ? "text-white" : "text-slate-900"}`}>
                      الشروط والمتغيرات المطلوبة
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(session.exerciseVariables!, "variables")}
                      className={`p-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium ${
                        isDark
                          ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]"
                          : "text-slate-500 hover:text-slate-800 hover:bg-slate-200/70"
                      }`}
                      title="نسخ الشروط"
                    >
                      {copiedField === "variables" ? (
                        <Check className={`w-3.5 h-3.5 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedField === "variables" ? "تم النسخ" : "نسخ"}</span>
                    </button>
                  </div>
                  <p className={`font-normal leading-relaxed ${isDark ? "text-[#F3F4F6]" : "text-slate-700"}`}>
                    {session.exerciseVariables}
                  </p>
                </div>
              )}

              {/* Personas Grid */}
              {session.exercisePersonas && session.exercisePersonas.length > 0 && (
                <div className="space-y-2.5">
                  <span className={`font-semibold text-xs sm:text-sm block ${isDark ? "text-white" : "text-slate-900"}`}>
                    الشخصيات المشاركة ({session.exercisePersonas.length})
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {session.exercisePersonas.map((persona, pIdx) => (
                      <div
                        key={persona.id || pIdx}
                        className={`border rounded-xl p-3 flex items-start justify-between gap-3 ${
                          isDark ? "bg-[#100E18] border-indigo-300/15" : "bg-white border-slate-200"
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <PersonaAvatarDisplay avatar={persona.avatar} name={persona.name} sizeClass="w-10 h-10 text-lg" isDark={isDark} />
                          <div className="space-y-0.5 min-w-0">
                            <h4 className={`font-bold text-xs sm:text-sm truncate ${isDark ? "text-white" : "text-slate-900"}`}>
                              {persona.name}
                            </h4>
                            {persona.job && (
                              <p className={`text-xs font-medium truncate ${isDark ? "text-[#A5B4FC]" : "text-blue-700"}`}>
                                {persona.job}
                              </p>
                            )}
                            {persona.promptInstructions && (
                              <p className={`text-xs line-clamp-2 leading-snug mt-1 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                                {persona.promptInstructions}
                              </p>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopyText(`${persona.name} (${persona.job || "شخصية"}): ${persona.promptInstructions || ""}`, `p_${pIdx}`)}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                            isDark
                              ? "text-[#736F88] hover:text-white hover:bg-[#222030]"
                              : "text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                          }`}
                          title="نسخ تفاصيل الشخصية"
                        >
                          {copiedField === `p_${pIdx}` ? (
                            <Check className={`w-3.5 h-3.5 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* User Role */}
              {session.userRole && (
                <div className={`border rounded-xl p-3.5 flex items-center justify-between gap-2 ${
                  isDark ? "bg-[#191724] border-[#FCD34D]/30" : "bg-blue-50/70 border-blue-200"
                }`}>
                  <div className="flex items-center gap-2 text-xs sm:text-sm">
                    <span className={`font-semibold ${isDark ? "text-[#FCD34D]" : "text-blue-800"}`}>دورك المقترح:</span>
                    <span className={`font-normal ${isDark ? "text-[#F3F4F6]" : "text-slate-900"}`}>{session.userRole}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(session.userRole!, "userRole")}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-medium ${
                      isDark
                        ? "text-[#FCD34D] hover:bg-[#222030]"
                        : "text-blue-700 hover:bg-blue-100"
                    }`}
                  >
                    {copiedField === "userRole" ? (
                      <Check className={`w-3.5 h-3.5 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedField === "userRole" ? "تم النسخ" : "نسخ"}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className={`p-3 sm:p-4 border-t flex items-center justify-end ${
              isDark ? "bg-[#111019] border-indigo-300/15" : "bg-slate-50 border-slate-100"
            }`}>
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className={`px-4 py-2 font-semibold text-xs rounded-xl transition-colors cursor-pointer ${
                  isDark
                    ? "bg-[#A5B4FC] hover:bg-[#C7D2FE] text-[#0F0E1A]"
                    : "bg-slate-900 hover:bg-slate-800 text-white"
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
  // Dual-Theme State (Velvet-Gold Dark default + Clean Light toggle, matching Assistant Window)
  const [correctorTheme, setCorrectorTheme] = useState<"dark" | "light">(() => {
    try {
      const saved = localStorage.getItem("settings_corrector_theme_v1");
      return saved === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const isDark = correctorTheme === "dark";
  const dt = VELVET_GOLD_DARK_THEME;
  const toggleCorrectorTheme = () => {
    setCorrectorTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("settings_corrector_theme_v1", next);
      } catch {}
      return next;
    });
  };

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

  const fetchImagesForQueries = async (queries: string[]): Promise<string[]> => {
    if (!queries || queries.length === 0) return [];
    try {
      const urls: string[] = [];
      for (const query of queries) {
        if (!query || !query.trim()) continue;
        const res = await fetch(`/api/images?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.hits && data.hits.length > 0) {
            const hit = data.hits[0];
            const imgUrl = hit.webformatURL || hit.largeImageURL || hit.url || hit.image;
            if (imgUrl) urls.push(imgUrl);
          }
        }
      }
      return urls;
    } catch (err) {
      console.error("Error fetching images for persona queries:", err);
      return [];
    }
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

  // Settings State
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showMobileSettingsMenu, setShowMobileSettingsMenu] = useState(false);
  const [showSimplePersonaModal, setShowSimplePersonaModal] = useState(false);
  const [showSessionsModal, setShowSessionsModal] = useState(false);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [selectedChatType, setSelectedChatType] = useState<"free" | "exercise">("free");
  const [selectedPersonaForNewChat, setSelectedPersonaForNewChat] = useState<string>("");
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
          makeCard: parsed.makeCard || "gemini-2.5-flash"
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
      makeCard: "gemini-2.5-flash"
    };
  });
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
  const triggeredGreetingsRef = useRef<Set<string>>(new Set());

  // Pagination & Scroll State (matching ReviewChatModal standards)
  const [visibleMessagesCount, setVisibleMessagesCount] = useState<number>(10);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const prevSessionIdRef = useRef<string>("");
  const prevMessagesLengthRef = useRef<number>(0);
  const isInitialOpenRef = useRef<boolean>(true);
  const pendingLoadMoreScrollRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);

  // Sync settings to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("ai_corrector_selected_model", selectedModel);
      localStorage.setItem("ai_corrector_speech_rate", String(speechRate));
      localStorage.setItem("ai_corrector_voice_uri", selectedVoiceURI);
      localStorage.setItem("ai_corrector_auto_speak", String(autoSpeak));
      localStorage.setItem("ai_corrector_auto_slide_interval", String(autoSlideInterval));
      localStorage.setItem("ai_corrector_enable_persona_correction", String(enablePersonaCorrection));
      localStorage.setItem("ai_corrector_button_models", JSON.stringify(buttonModels));
    } catch (e) {
      console.error("Failed to save AI corrector settings:", e);
    }
  }, [selectedModel, speechRate, selectedVoiceURI, autoSpeak, autoSlideInterval, enablePersonaCorrection, buttonModels]);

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

  // 1. Preserve exact scroll position BEFORE browser paint when loading 10 older messages
  useLayoutEffect(() => {
    if (pendingLoadMoreScrollRef.current && chatContainerRef.current) {
      const { scrollHeight: oldScrollHeight, scrollTop: oldScrollTop } = pendingLoadMoreScrollRef.current;
      const newScrollHeight = chatContainerRef.current.scrollHeight;
      chatContainerRef.current.scrollTop = newScrollHeight - oldScrollHeight + oldScrollTop;
      pendingLoadMoreScrollRef.current = null;
    }
  }, [visibleMessagesCount]);

  // 2. When switching sessions or initial mount: reset visible message limit to 10 and snap INSTANTLY to bottom
  useLayoutEffect(() => {
    if (!activeSessionId) return;

    if (prevSessionIdRef.current !== activeSessionId || isInitialOpenRef.current) {
      const wasInitial = isInitialOpenRef.current;
      prevSessionIdRef.current = activeSessionId;
      isInitialOpenRef.current = false;
      setVisibleMessagesCount(10);
      prevMessagesLengthRef.current = totalMsgsCount;
      setShowScrollToBottom(false);

      if (chatContainerRef.current) {
        chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
      }
      if (wasInitial) {
        requestAnimationFrame(() => {
          if (chatContainerRef.current) {
            chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
          }
        });
      }
    }
  }, [activeSessionId, totalMsgsCount]);

  // 3. When a new message is appended (not loading older history): scroll down smoothly
  useEffect(() => {
    if (!activeSessionId || pendingLoadMoreScrollRef.current) return;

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
    } else if (totalMsgsCount < prevMessagesLengthRef.current) {
      prevMessagesLengthRef.current = totalMsgsCount;
    }
  }, [totalMsgsCount, loading, activeSessionId]);

  // 4. Load 10 earlier messages without jumping to the bottom
  const handleLoadMoreMessages = () => {
    if (!hasMoreMessages || !chatContainerRef.current) return;
    const container = chatContainerRef.current;
    pendingLoadMoreScrollRef.current = {
      scrollHeight: container.scrollHeight,
      scrollTop: container.scrollTop
    };
    setVisibleMessagesCount((prev) => Math.min(prev + 10, totalMsgsCount));
  };

  // 5. Passive scroll listener (shows scroll-to-bottom jump button when scrolled up, no auto-loading)
  const handleChatScroll = () => {
    if (!chatContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = chatContainerRef.current;
    setShowScrollToBottom(scrollHeight - scrollTop - clientHeight > 320);
  };

  const scrollToBottomSmooth = () => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTo({
        top: chatContainerRef.current.scrollHeight,
        behavior: "smooth"
      });
    }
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
        // Fetch images for query prompts if available
        let imageUrls: string[] = [];
        if (data.personaReply.imageSearchQueries && Array.isArray(data.personaReply.imageSearchQueries)) {
          imageUrls = await fetchImagesForQueries(data.personaReply.imageSearchQueries);
        }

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
          imageUrls,
          imageQueries: data.personaReply.imageSearchQueries || []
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

        if ((autoSpeak || localStorage.getItem("ai_corrector_auto_speak") === "true") && updatedPersonaReply.replyText) {
          handleSpeakText(updatedPersonaReply.replyText, langCode);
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
    exChecklist?: ExerciseChecklistItem[]
  ) => {
    const langObj = LANGUAGES.find((l) => l.code === langCode) || LANGUAGES[0];
    let defaultTitle = "";
    if (chatType === "exercise") {
      defaultTitle = customTitle || exTitle || (ctxInput ? `تمرين: ${ctxInput.length > 25 ? ctxInput.slice(0, 25) + "..." : ctxInput} (${langObj.flag})` : `تمرين سيناريو (${langObj.flag})`);
    } else {
      const personaToUse = chosenPersonaId || activePersonaId;
      const personaObj = personas.find((p) => p.id === personaToUse) || activePersona;
      defaultTitle = customTitle || `محادثة حرة مع ${personaObj.name} (${langObj.flag})`;
    }

    const newSession: CorrectorSession = {
      id: `session-${Date.now()}`,
      title: defaultTitle,
      targetLanguage: langCode,
      createdAt: new Date().toISOString(),
      personaId: (chatType === "exercise" && exPersonas?.[0]?.id) ? exPersonas[0].id : (chosenPersonaId || activePersonaId),
      chatType,
      exerciseContext: ctxInput,
      exerciseVariables: varInput,
      exerciseTitle: exTitle,
      userRole: uRole,
      exercisePersonas: exPersonas,
      exerciseChecklist: exChecklist,
      messages: []
    };

    if (chosenPersonaId && chatType === "free") {
      setActivePersonaId(chosenPersonaId);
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

  const handleSendMessage = async (
    sendMode: "correct" | "chat" | "persona" = "correct",
    textToSend?: string,
    overrideModel?: string,
    removeMessageId?: string
  ) => {
    const content = (textToSend || inputText).trim();
    if (!content || loading) return;

    if (!textToSend) setInputText("");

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

    // Create user message
    const userMsg: CorrectorMessage = {
      id: `msg-user-${Date.now()}`,
      sender: "user",
      text: content,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      sendMode,
      personaId: sendMode === "persona" ? activePersona?.id : undefined,
      personaName: sendMode === "persona" ? activePersona?.name : undefined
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
          // STRICT ISOLATION: ONLY include messages belonging to this persona roleplay exchange
          const isPersonaMsg = m.sendMode === "persona" || !!m.personaReply || !!m.personaId;
          if (!isPersonaMsg) return false;

          // Filter strictly by activePersona if available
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
            ? `محادثة شخصية (${m.personaName || activePersona?.name || "شخصية"})`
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

          if (m.personaReply) {
            modeText = "persona";
            modeLabel = `رد الشخصية (${m.personaReply.personaName || "الشخصية"})`;
            summaryText = m.personaReply.replyText || m.text;
            extraDetails = `الشخصية: ${m.personaReply.personaName || "الشخصية"}`;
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
          selectedModel: activeModelForButton,
          selectedPersona: activePersona,
          enablePersonaCorrection,
          geminiApiKey: savedGeminiKey,
          groqApiKey: savedGroqKey,
          customApiKey: activeModelForButton.includes("groq") ? savedGroqKey : savedGeminiKey
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "فشل الاتصال بالذكاء الاصطناعي");

      const modelDisplayName = data.aiModelName || getFriendlyModelName(activeModelForButton);

      if (data.sendMode === "persona" && data.personaReply) {
        // Fetch images for query prompts if available
        let imageUrls: string[] = [];
        if (data.personaReply.imageSearchQueries && Array.isArray(data.personaReply.imageSearchQueries)) {
          imageUrls = await fetchImagesForQueries(data.personaReply.imageSearchQueries);
        }

        let matchedExPersona: any = null;
        if (currentSession.chatType === "exercise" && currentSession.exercisePersonas?.length) {
          const replyPId = data.personaReply?.personaId?.trim();
          const replyPName = data.personaReply?.personaName?.trim().toLowerCase();

          matchedExPersona = currentSession.exercisePersonas.find((p) => {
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
          }) || currentSession.exercisePersonas[0];
        }

        const personaReplyObj: PersonaReply = {
          ...data.personaReply,
          personaId: matchedExPersona?.id || data.personaReply.personaId || activePersona.id,
          personaName: matchedExPersona?.name || data.personaReply.personaName || activePersona.name,
          personaAvatar: matchedExPersona?.avatar || data.personaReply.personaAvatar || activePersona.avatar || "🎭",
          personaJob: matchedExPersona?.job || data.personaReply.personaJob || activePersona.job,
          imageUrls,
          imageQueries: data.personaReply.imageSearchQueries || []
        };

        const updatedChecklist = data.personaReply?.updatedChecklist || data.updatedChecklist || currentSession.exerciseChecklist;
        const isExerciseCompleted = data.personaReply?.isExerciseCompleted || data.isExerciseCompleted || currentSession.isExerciseCompleted;

        const aiMsg: CorrectorMessage = {
          id: `msg-ai-${Date.now()}`,
          sender: "ai",
          text: personaReplyObj.replyText,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          sendMode: "persona",
          aiModelName: `${modelDisplayName} • ${personaReplyObj.personaName}`,
          personaReply: personaReplyObj,
          targetLanguage: currentLang
        };

        setSessions((prev) =>
          prev.map((s) =>
            s.id === currentSessionId
              ? {
                  ...s,
                  exerciseChecklist: updatedChecklist,
                  isExerciseCompleted: isExerciseCompleted,
                  messages: [...s.messages, aiMsg]
                }
              : s
          )
        );

        if (autoSpeak) {
          handleSpeakText(aiMsg.text, currentLang);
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

  const handleSpeakText = (text: string, langCode?: string, customVoice?: string) => {
    // Local filter function to strip all emojis and formatting before speech synthesis
    let textToSpeak = (text || "")
      .replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, "")
      .replace(/[*_~`#]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!textToSpeak) return;

    let voiceToUse = customVoice !== undefined ? customVoice : selectedVoiceURI;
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
        .replace(/[\u0600-\u06FF]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }

    if (!textToSpeak) return;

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

    // Cancel existing audio playback
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.src = "";
      currentAudioRef.current = null;
    }

    // Check if Google Translate TTS or Piper Neural Model or API route audio
    const isPiperOrGoogle =
      voiceToUse === "google" ||
      voiceToUse === "google_tts" ||
      voiceToUse?.startsWith("de_") ||
      voiceToUse?.startsWith("ar_") ||
      voiceToUse?.startsWith("en_") ||
      voiceToUse?.includes("medium") ||
      voiceToUse?.includes("high") ||
      voiceToUse?.includes("low") ||
      voiceToUse?.endsWith(".onnx");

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

        window.speechSynthesis.speak(utterance);
      }
    };

    if (isPiperOrGoogle) {
      const voiceParam = `&voice=${encodeURIComponent(voiceToUse)}`;
      const ttsApiUrl = `/api/tts?text=${encodeURIComponent(textToSpeak)}&lang=${langShort}${voiceParam}`;

      const audio = new Audio(ttsApiUrl);
      audio.playbackRate = speechRate;
      currentAudioRef.current = audio;

      audio.onerror = (e) => {
        console.error("TTS audio playback failed for chosen voice:", voiceToUse, e);
      };
      audio.play().catch((err) => {
        console.error("TTS audio play failed for chosen voice:", voiceToUse, err);
      });
      return;
    }

    // Direct WebSpeech API
    speakViaWebSpeech();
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
      className={`flex-1 h-full flex flex-col overflow-hidden select-text relative ${
        isDark
          ? `${dt.surface.shellBg} text-[#F3F4F6]`
          : "bg-gradient-to-b from-[#f5f9ff] via-[#fafcff] to-[#f2f7ff] text-slate-900"
      }`}
      dir="rtl"
    >
      {/* Toast Alert Notification for Card Creation */}
      {cardToastMessage && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl shadow-xl border flex items-center gap-2 text-xs sm:text-sm font-semibold ${
            isDark
              ? "bg-[#191724] text-[#F3F4F6] border-indigo-300/25"
              : "bg-slate-900 text-white border-slate-700"
          }`}
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{cardToastMessage}</span>
        </div>
      )}

      {/* 1. TOP HEADER BAR - CLEAN 2-ZONE */}
      <header
        className={`border-b px-3 sm:px-4 py-2.5 flex items-center justify-between gap-2 z-10 ${
          isDark
            ? `${dt.surface.shellBg} ${dt.surface.shellBorder}`
            : "bg-white/90 backdrop-blur-md border-[#dbe7fb]"
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {onToggleSidebar && (
            <button
              onClick={onToggleSidebar}
              className={`md:hidden p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
                isDark
                  ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
              title="القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}

          {/* Active Conversation Title */}
          <button
            type="button"
            onClick={() => setShowSessionsModal(true)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl transition-all cursor-pointer group min-w-0 active:scale-95 ${
              isDark
                ? "hover:bg-[#222030] text-white"
                : "hover:bg-slate-100 text-slate-900"
            }`}
            title="انقر لعرض وإدارة المحادثات المخزنة"
          >
            <MessageSquare className={`w-4 h-4 shrink-0 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
            <h2
              className={`font-bold text-sm sm:text-base transition-colors truncate ${
                isDark
                  ? "text-white group-hover:text-[#A5B4FC]"
                  : "text-slate-900 group-hover:text-[#004ac6]"
              }`}
            >
              {activeSession?.title || "محادثة جديدة"}
            </h2>
            <ChevronDown
              className={`w-4 h-4 shrink-0 transition-colors ${
                isDark
                  ? "text-[#736F88] group-hover:text-[#A5B4FC]"
                  : "text-slate-400 group-hover:text-[#004ac6]"
              }`}
            />
          </button>
        </div>

        {/* Actions: Quick Theme Toggle + Settings Button */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={toggleCorrectorTheme}
            className={`p-2 rounded-xl cursor-pointer transition-colors shrink-0 ${
              isDark
                ? "text-[#FCD34D] hover:bg-[#222030]"
                : "text-slate-600 hover:text-[#004ac6] hover:bg-slate-100"
            }`}
            title={isDark ? "التبديل إلى الوضع النهاري" : "التبديل إلى الوضع الداكن"}
          >
            {isDark ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
          </button>

          <button
            type="button"
            onClick={() => setShowMobileSettingsMenu(true)}
            className={`p-2 rounded-xl cursor-pointer transition-colors shrink-0 ${
              isDark
                ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]"
                : "text-slate-700 hover:text-[#004ac6] hover:bg-slate-100"
            }`}
            title="إعدادات المحادثة والنماذج والصوت"
          >
            <Sliders className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Sticky Pinned Exercise Header Bar for Steps & Context Visibility */}
      {activeSession && (
        <StickyExerciseHeaderBar session={activeSession} onToggleStep={handleToggleChecklistStep} isDark={isDark} />
      )}

      {/* 2. CHAT CANVAS MESSAGES */}
      <div
        ref={chatContainerRef}
        onScroll={handleChatScroll}
        className="flex-1 overflow-y-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 select-text relative"
      >
        {/* Load 10 Earlier Messages Button */}
        {hasMoreMessages && (
          <div className="flex justify-center py-1 animate-fade-in">
            <button
              type="button"
              onClick={handleLoadMoreMessages}
              className={`px-4 py-2 font-semibold text-xs rounded-full border transition-all cursor-pointer flex items-center gap-1.5 active:scale-95 ${
                isDark
                  ? "bg-[#191724] hover:bg-[#222030] text-[#D1D5DB] hover:text-[#A5B4FC] border-indigo-300/20"
                  : "bg-white hover:bg-slate-50 text-slate-700 hover:text-[#004ac6] border-[#dbe7fb] hover:border-blue-300"
              }`}
              title="تحميل 10 رسائل سابقة"
            >
              <ChevronUp className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
              <span>عرض 10 رسائل أقدم ({totalMsgsCount - visibleMessagesCount} متبقية)</span>
            </button>
          </div>
        )}

        {visibleMessages.length === 0 && !loading && (
          <div
            className={`flex flex-col items-center justify-center h-full min-h-[320px] text-center space-y-4 max-w-md mx-auto my-auto p-6 rounded-2xl border animate-fade-in ${
              isDark
                ? "bg-[#191724] border-indigo-300/15"
                : "bg-white border-[#dbe7fb] shadow-xs"
            }`}
          >
            <div
              className={`w-16 h-16 rounded-2xl border flex items-center justify-center text-3xl ${
                isDark
                  ? "bg-[#100E18] border-indigo-300/20"
                  : "bg-slate-100 border-slate-200 text-slate-700"
              }`}
            >
              <PersonaAvatarDisplay avatar={activePersona.avatar} name={activePersona.name} sizeClass="w-12 h-12 text-2xl" isDark={isDark} />
            </div>
            <div className="space-y-1.5">
              <h3 className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>
                محادثة جديدة
              </h3>
              <p className={`text-xs sm:text-sm font-normal leading-relaxed ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
                أنت الآن تتحدث مع <span className={`font-bold ${isDark ? "text-white" : "text-slate-900"}`}>{activePersona.name}</span> ({activePersona.job || "مساعد لغوي"}).
                <br />
                اكتب أي نص باللغة <span className={`font-semibold ${isDark ? "text-[#A5B4FC]" : "text-slate-800"}`}>{currentLangObj.label}</span> بالأسفل للتصحيح أو المحادثة.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedPersonaForNewChat(activePersonaId || personas[0]?.id || "");
                setShowNewChatModal(true);
              }}
              className={`mt-1 px-5 py-2.5 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95 ${
                isDark
                  ? dt.buttonAccent.primaryBtnClass
                  : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>بدء محادثة جديدة</span>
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

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? "items-start" : "items-end"} animate-fade-in`}
            >
              {/* Quiet Metadata Row */}
              <div className="flex items-center gap-2 mb-1.5 px-1 flex-wrap">
                <span className={`text-[11px] font-medium tabular-nums ${isDark ? "text-[#736F88]" : "text-slate-400"}`}>
                  {msg.timestamp}
                </span>
                <span className={`text-[11px] font-semibold ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
                  {isUser ? "أنت" : (msg.aiModelName || getFriendlyModelName(selectedModel))}
                </span>
              </div>

              {/* USER MESSAGE BUBBLE */}
              {isUser && (() => {
                const correctionData: CorrectorAnalysis | null =
                  nextAiMsg?.personaReply?.userCorrection ||
                  nextAiMsg?.analysis ||
                  null;

                const hasCorrectionContent =
                  correctionData &&
                  (correctionData.correctedText || correctionData.explanationAr || correctionData.nativeVersion || correctionData.score !== undefined);

                return (
                  <div className="flex flex-col items-start gap-2 max-w-[88%] sm:max-w-[75%]">
                    {/* Message Bubble */}
                    <div
                      className={`w-full px-4 py-3 sm:px-5 sm:py-3.5 rounded-2xl rounded-tr-sm text-[15px] font-normal leading-[1.7] whitespace-pre-wrap ${
                        isDark
                          ? dt.userBubble.bubbleClass
                          : msg.sendMode === "correct"
                          ? "bg-emerald-700 text-white shadow-xs"
                          : "bg-[#004ac6] text-white shadow-xs"
                      } ${
                        activeSession?.targetLanguage === "Arabic" ? "text-right" : "text-left"
                      }`}
                      dir={activeSession?.targetLanguage === "Arabic" ? "rtl" : "ltr"}
                    >
                      <div
                        className={`flex items-center justify-between gap-1.5 mb-1.5 text-[11px] font-medium ${
                          isDark ? "text-[#D1D5DB]" : "text-white/90"
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          {msg.sendMode === "persona" ? (
                            (() => {
                              const matchedPersonaForMsg = [...(activeSession?.exercisePersonas || []), ...personas].find(
                                (p) =>
                                  (msg.personaReply?.personaId && p.id === msg.personaReply.personaId) ||
                                  (msg.personaReply?.personaName && p.name.trim().toLowerCase() === msg.personaReply.personaName.trim().toLowerCase())
                              );
                              const pName = matchedPersonaForMsg?.name || msg.personaReply?.personaName || activePersona.name;
                              const pAvatar = matchedPersonaForMsg?.avatar || msg.personaReply?.personaAvatar || activePersona.avatar || "🧑‍🏫";
                              return (
                                <span className={`flex items-center gap-1.5 ${isDark ? "text-[#A5B4FC]" : "text-white/90"}`}>
                                  <UserCheck className="w-3.5 h-3.5 opacity-85" />
                                  <span>موجه إلى {pName}</span>
                                  <PersonaAvatarDisplay avatar={pAvatar} name={pName} sizeClass="w-3.5 h-3.5 text-[10px]" isDark={isDark} />
                                </span>
                              );
                            })()
                          ) : msg.sendMode === "correct" ? (
                            <span className={`flex items-center gap-1 ${isDark ? "text-[#FCD34D]" : "text-white/90"}`}>
                              <CheckCheck className="w-3.5 h-3.5" /> طلب تصحيح
                            </span>
                          ) : (
                            <span className={`flex items-center gap-1 ${isDark ? "text-[#A5B4FC]" : "text-white/90"}`}>
                              <MessageSquare className="w-3.5 h-3.5" /> سؤال واستفسار
                            </span>
                          )}
                        </div>

                        {!isInContextMemory && !loading && (
                          <span
                            className="bg-rose-900/70 text-rose-100 p-1 rounded-full border border-rose-300/40 inline-flex items-center justify-center"
                            title="تعذر الحصول على رد"
                          >
                            <AlertCircle className="w-3.5 h-3.5 text-rose-200" />
                          </span>
                        )}
                      </div>
                      {msg.text}
                    </div>

                    {/* Correction Button */}
                    {hasCorrectionContent && (() => {
                      const score = correctionData.score;
                      const isHigh = score !== undefined ? score >= 85 : !correctionData.hasErrors;
                      const isMedium = score !== undefined ? score >= 65 && score < 85 : false;

                      const btnBgClass = isDark
                        ? isHigh
                          ? "bg-[#191724] hover:bg-[#222030] text-emerald-300 border-emerald-400/25"
                          : isMedium
                          ? "bg-[#191724] hover:bg-[#222030] text-[#FCD34D] border-[#FCD34D]/30"
                          : "bg-[#191724] hover:bg-[#222030] text-rose-300 border-rose-400/30"
                        : isHigh
                        ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-200"
                        : isMedium
                        ? "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200"
                        : "bg-rose-50 hover:bg-rose-100 text-rose-900 border-rose-200";

                      const iconColorClass = isDark
                        ? isHigh
                          ? "text-emerald-400"
                          : isMedium
                          ? "text-[#FCD34D]"
                          : "text-rose-400"
                        : isHigh
                        ? "text-emerald-600"
                        : isMedium
                        ? "text-amber-600"
                        : "text-rose-600";

                      const scoreBadgeBg = isDark
                        ? isHigh
                          ? "bg-emerald-500/20 text-emerald-300"
                          : isMedium
                          ? "bg-[#FCD34D]/20 text-[#FCD34D]"
                          : "bg-rose-500/20 text-rose-300"
                        : isHigh
                        ? "bg-emerald-600 text-white"
                        : isMedium
                        ? "bg-amber-500 text-white"
                        : "bg-rose-500 text-white";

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
                          className={`inline-flex items-center gap-2 px-3 py-1.5 ${btnBgClass} border rounded-xl text-xs font-semibold cursor-pointer transition-all active:scale-95`}
                          title="عرض تقرير تحليل وتصحيح هذه الجملة"
                        >
                          <Sparkles className={`w-3.5 h-3.5 ${iconColorClass} shrink-0`} />
                          <span>عرض التصحيح</span>
                          {score !== undefined && (
                            <span className={`px-1.5 py-0.5 rounded-md text-[11px] font-bold tabular-nums ${scoreBadgeBg}`}>
                              {score}%
                            </span>
                          )}
                        </button>
                      );
                    })()}

                    {/* ORPHANED FAILED MESSAGE ACTION BUTTONS */}
                    {!isInContextMemory && !loading && (
                      <div className="flex items-center gap-2 pt-1 animate-fade-in">
                        <button
                          type="button"
                          onClick={() => {
                            const textToResend = msg.text;
                            const targetSendMode = msg.sendMode || "persona";
                            handleSendMessage(targetSendMode, textToResend, undefined, msg.id);
                          }}
                          className={`p-2 rounded-xl transition-all cursor-pointer active:scale-95 flex items-center justify-center ${
                            isDark
                              ? dt.buttonAccent.primaryBtnClass
                              : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
                          }`}
                          title="إعادة الإرسال الآن"
                        >
                          <RotateCw className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setInputText(msg.text);
                            setEditingMessageId(msg.id);
                            textareaRef.current?.focus();
                          }}
                          className={`p-2 border rounded-xl transition-all flex items-center justify-center cursor-pointer active:scale-95 ${
                            isDark
                              ? "bg-[#191724] hover:bg-[#222030] text-[#D1D5DB] border-indigo-300/20"
                              : "bg-white hover:bg-slate-100 text-slate-700 border-slate-300"
                          }`}
                          title="تعديل الرسالة وإعادة إرسالها"
                        >
                          <Edit3 className="w-4 h-4" />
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
                          className={`p-2 border rounded-xl transition-all flex items-center justify-center cursor-pointer active:scale-95 ${
                            isDark
                              ? "bg-[#191724] hover:bg-rose-500/15 text-rose-300 border-rose-400/25"
                              : "bg-white hover:bg-rose-50 text-rose-600 border-slate-200"
                          }`}
                          title="حذف الرسالة المعلقة"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* AI MESSAGE CARD */}
              {!isUser && (
                <div
                  dir="auto"
                  className={`w-full max-w-2xl border rounded-2xl px-4 sm:px-6 py-4 sm:py-5 space-y-4 text-start ${
                    isDark
                      ? `${dt.surface.cardBg} ${dt.surface.cardBorder}`
                      : "bg-white border-[#dbe7fb] shadow-2xs"
                  }`}
                >
                  {/* If Persona Reply */}
                  {msg.personaReply && (
                    <PersonaMessageCard
                      msg={msg}
                      personas={[...(activeSession?.exercisePersonas || []), ...personas]}
                      onSpeak={handleSpeakText}
                      onCopy={handleCopyText}
                      isCopied={copiedId === msg.id}
                      onSaveFlashcards={handleCreateFlashcardsFromAnalysis}
                      autoSlideInterval={autoSlideInterval}
                      onCreateCard={handleMakeCardFromQuotedText}
                      isDark={isDark}
                    />
                  )}

                  {/* If Chat Reply */}
                  {msg.chatReply && (
                    <div className="space-y-3">
                      <div
                        className={`flex items-center justify-between pb-3 border-b ${
                          isDark ? "border-indigo-300/15" : "border-slate-100"
                        }`}
                      >
                        <span
                          className={`text-sm font-bold flex items-center gap-1.5 ${
                            isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"
                          }`}
                        >
                          <MessageSquare className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                          {msg.chatReply.title || "رد وتوضيح المساعد"}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleSpeakText(msg.chatReply!.replyText, msg.targetLanguage)}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              isDark
                                ? "hover:bg-[#222030] text-[#A4A1B8] hover:text-white"
                                : "hover:bg-slate-100 text-slate-600"
                            }`}
                            title="نطق الإجابة"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleCopyText(msg.chatReply!.replyText, msg.id)}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold ${
                              isDark
                                ? "hover:bg-[#222030] text-[#A4A1B8] hover:text-white"
                                : "hover:bg-slate-100 text-slate-600"
                            }`}
                            title="نسخ النص"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className={`w-4 h-4 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                                <span className="hidden sm:inline">تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-4 h-4" />
                                <span className="hidden sm:inline">نسخ</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <div
                        dir="auto"
                        className={`font-normal text-[15px] sm:text-base leading-[1.75] text-start ${
                          isDark ? dt.bodyText.bodyClass : "text-slate-800"
                        }`}
                      >
                        <FormattedText
                          text={msg.chatReply.replyText}
                          onSpeak={(t) => handleSpeakText(t, msg.targetLanguage)}
                          onCopy={(t) => handleCopyText(t, msg.id)}
                          onCreateCard={handleMakeCardFromQuotedText}
                          onOpenChat={handleOpenSentenceChat}
                          isDark={isDark}
                        />
                      </div>
                    </div>
                  )}

                  {/* If simple message without analysis, chatReply, or personaReply */}
                  {!hasAnalysis && !msg.chatReply && !msg.personaReply && (
                    <div
                      dir="auto"
                      className={`text-[15px] sm:text-base leading-[1.75] font-normal text-start ${
                        isDark ? dt.bodyText.bodyClass : "text-slate-800"
                      }`}
                    >
                      <FormattedText
                        text={msg.text}
                        onSpeak={(t) => handleSpeakText(t, msg.targetLanguage)}
                        onCopy={(t) => handleCopyText(t, msg.id)}
                        onCreateCard={handleMakeCardFromQuotedText}
                        onOpenChat={handleOpenSentenceChat}
                        isDark={isDark}
                      />
                    </div>
                  )}

                  {/* RICH ANALYSIS BREAKDOWN CARD (FLATTENED HIERARCHY) */}
                  {hasAnalysis && msg.analysis && (
                    <div className="space-y-4">
                      {/* Top Header Score Badge & Actions */}
                      <div
                        className={`flex items-center justify-between pb-3 border-b flex-wrap gap-2 ${
                          isDark ? "border-indigo-300/15" : "border-slate-100"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`w-11 h-11 rounded-xl flex items-center justify-center font-bold text-base tabular-nums border ${
                              isDark
                                ? msg.analysis.score >= 85
                                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/30"
                                  : msg.analysis.score >= 65
                                  ? "bg-[#FCD34D]/20 text-[#FCD34D] border-[#FCD34D]/35"
                                  : "bg-rose-500/20 text-rose-300 border-rose-400/30"
                                : msg.analysis.score >= 85
                                ? "bg-emerald-600 text-white border-transparent"
                                : msg.analysis.score >= 65
                                ? "bg-amber-500 text-white border-transparent"
                                : "bg-rose-500 text-white border-transparent"
                            }`}
                          >
                            {msg.analysis.score}
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>
                                {msg.analysis.gradeLabel}
                              </span>
                              <Award className={`w-4 h-4 ${isDark ? "text-[#FCD34D]" : "text-amber-500"}`} />
                            </div>
                            <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                              تقييم التعبير باللغة {currentLangObj.label}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleSpeakText(msg.analysis!.correctedText, msg.targetLanguage)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 border font-semibold text-xs rounded-xl transition-colors cursor-pointer ${
                              isDark
                                ? "bg-[#1E1B2E] hover:bg-[#222030] border-indigo-300/20 text-[#D1D5DB]"
                                : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700"
                            }`}
                            title="استماع للنص المصحح"
                          >
                            <Volume2 className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                            <span className="hidden sm:inline">نطق النص</span>
                          </button>

                          <button
                            onClick={() => handleOpenSentenceChat(msg.analysis!.correctedText || msg.text, msg.analysis?.explanationAr || msg.analysis?.grammarSummaryAr)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 font-semibold text-xs rounded-xl transition-all active:scale-95 cursor-pointer ${
                              isDark
                                ? dt.buttonAccent.primaryBtnClass
                                : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
                            }`}
                            title="مناقشة هذه الجملة بالتفصيل"
                          >
                            <MessageSquare className="w-4 h-4" />
                            <span>شات للجملة</span>
                          </button>
                        </div>
                      </div>

                      {/* Clean Corrected Text */}
                      <div
                        className={`p-4 border rounded-2xl space-y-1.5 ${
                          isDark
                            ? "bg-[#14121F] border-emerald-400/25"
                            : "bg-emerald-50/50 border-emerald-200/80"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-xs font-bold flex items-center gap-1.5 ${
                              isDark ? "text-emerald-300" : "text-emerald-800"
                            }`}
                          >
                            <CheckCheck className={`w-4 h-4 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                            التصحيح النهائي:
                          </span>
                          <button
                            onClick={() => handleCopyText(msg.analysis!.correctedText, msg.id)}
                            className={`p-1 rounded-lg transition-colors cursor-pointer flex items-center gap-1 text-xs font-semibold ${
                              isDark
                                ? "hover:bg-[#222030] text-emerald-300"
                                : "hover:bg-emerald-100 text-emerald-700"
                            }`}
                            title="نسخ النص المصحح"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className={`w-3.5 h-3.5 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                                <span className="hidden sm:inline">تم النسخ</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">نسخ</span>
                              </>
                            )}
                          </button>
                        </div>
                        <p
                          className={`font-medium text-base leading-[1.75] whitespace-pre-wrap ${
                            isDark ? "text-white" : "text-slate-900"
                          } ${msg.targetLanguage === "Arabic" ? "text-right" : "text-left"}`}
                          dir={msg.targetLanguage === "Arabic" ? "rtl" : "ltr"}
                          style={{ wordBreak: "break-word" }}
                        >
                          {msg.analysis.correctedText}
                        </p>
                      </div>

                      {/* Corrections List Breakdown */}
                      {msg.analysis.hasErrors && msg.analysis.corrections.length > 0 ? (
                        <div className="space-y-2">
                          <h4 className={`text-xs font-bold flex items-center gap-1.5 pr-1 ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
                            <AlertCircle className={`w-4 h-4 ${isDark ? "text-rose-400" : "text-rose-500"}`} />
                            تفاصيل التصحيح ({msg.analysis.corrections.length}):
                          </h4>

                          <div className="space-y-2">
                            {msg.analysis.corrections.map((corr, idx) => (
                              <div
                                key={idx}
                                className={`p-3.5 border rounded-2xl space-y-2 text-xs ${
                                  isDark
                                    ? "bg-[#14121F] border-indigo-300/15"
                                    : "bg-slate-50 border-slate-200"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div className="flex items-center gap-2 flex-wrap" dir={msg.targetLanguage === "Arabic" ? "rtl" : "ltr"}>
                                    <span
                                      className={`line-through font-medium px-2 py-0.5 rounded-md border ${
                                        isDark
                                          ? "text-rose-300 bg-rose-500/15 border-rose-400/25"
                                          : "text-rose-700 bg-rose-50 border-rose-200/60"
                                      } ${msg.targetLanguage === "Arabic" ? "text-right" : "text-left"}`}
                                    >
                                      {corr.originalSegment}
                                    </span>
                                    <span className={`font-bold ${isDark ? "text-[#736F88]" : "text-slate-400"}`}>➔</span>
                                    <span
                                      className={`font-semibold px-2 py-0.5 rounded-md border ${
                                        isDark
                                          ? "text-emerald-300 bg-emerald-500/15 border-emerald-400/25"
                                          : "text-emerald-800 bg-emerald-50 border-emerald-200/60"
                                      } ${msg.targetLanguage === "Arabic" ? "text-right" : "text-left"}`}
                                    >
                                      {corr.correctedSegment}
                                    </span>
                                  </div>

                                  <span
                                    className={`text-xs font-medium border px-2 py-0.5 rounded-md ${
                                      isDark
                                        ? "bg-[#1E1B2E] border-indigo-300/20 text-[#A4A1B8]"
                                        : "bg-white border-slate-200 text-slate-700"
                                    }`}
                                  >
                                    {corr.type === "grammar"
                                      ? "قواعد"
                                      : corr.type === "spelling"
                                      ? "إملاء"
                                      : corr.type === "vocabulary"
                                      ? "مفردات"
                                      : "أسلوب"}
                                  </span>
                                </div>

                                {corr.reasonAr && (
                                  <div
                                    className={`border-t pt-2 font-normal leading-[1.7] text-xs sm:text-sm ${
                                      isDark
                                        ? "border-indigo-300/15 text-[#F3F4F6]"
                                        : "border-slate-200/80 text-slate-700"
                                    }`}
                                  >
                                    <FormattedText
                                      text={corr.reasonAr}
                                      onSpeak={(t) => handleSpeakText(t, msg.targetLanguage)}
                                      onCopy={(t) => handleCopyText(t, msg.id)}
                                      onCreateCard={handleMakeCardFromQuotedText}
                                      onOpenChat={handleOpenSentenceChat}
                                      isDark={isDark}
                                    />
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`p-3 border rounded-2xl text-xs font-semibold flex items-center gap-2 ${
                            isDark
                              ? "bg-emerald-500/15 border-emerald-400/25 text-emerald-300"
                              : "bg-emerald-50/50 border-emerald-200 text-emerald-900"
                          }`}
                        >
                          <CheckCircle2 className={`w-4 h-4 shrink-0 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                          <span>ممتاز جداً! لم يتم العثور على أخطاء إملائية أو نحوية في تعبيرك.</span>
                        </div>
                      )}

                      {/* Native Speaker Version */}
                      {msg.analysis.nativeVersion && (
                        <div
                          className={`p-3.5 border rounded-2xl space-y-1 ${
                            isDark ? "bg-[#14121F] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                          }`}
                        >
                          <span className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? "text-[#FCD34D]" : "text-slate-800"}`}>
                            <Lightbulb className={`w-4 h-4 ${isDark ? "text-[#FCD34D]" : "text-amber-500"}`} />
                            صياغة المتحدث الأصلي:
                          </span>
                          <p
                            className={`font-medium text-[15px] leading-[1.7] whitespace-pre-wrap ${
                              isDark ? "text-white" : "text-slate-900"
                            } ${msg.targetLanguage === "Arabic" ? "text-right" : "text-left"}`}
                            dir={msg.targetLanguage === "Arabic" ? "rtl" : "ltr"}
                          >
                            {msg.analysis.nativeVersion}
                          </p>
                        </div>
                      )}

                      {/* Improved Expression Section */}
                      {msg.analysis.improvedExpressionText && (
                        <div
                          className={`p-4 border rounded-2xl space-y-2 ${
                            isDark
                              ? "bg-[#14121F] border-indigo-300/20"
                              : "bg-blue-50/40 border-blue-200"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? "text-[#A5B4FC]" : "text-slate-800"}`}>
                              <Sparkles className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                              تحسين التعبير والصياغة:
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleSpeakText(msg.analysis!.improvedExpressionText!, msg.targetLanguage)}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                  isDark
                                    ? "hover:bg-[#222030] text-[#A4A1B8] hover:text-white"
                                    : "hover:bg-blue-100/70 text-slate-700"
                                }`}
                                title="نطق التعبير المحسن"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleCopyText(msg.analysis!.improvedExpressionText!, `${msg.id}-improved`)}
                                className={`p-1.5 rounded-lg transition-colors cursor-pointer text-xs font-semibold flex items-center gap-1 ${
                                  isDark
                                    ? "hover:bg-[#222030] text-[#A4A1B8] hover:text-white"
                                    : "hover:bg-blue-100/70 text-slate-700"
                                }`}
                                title="نسخ التعبير المحسن"
                              >
                                {copiedId === `${msg.id}-improved` ? (
                                  <>
                                    <Check className={`w-3.5 h-3.5 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                                    <span className="hidden sm:inline">تم النسخ</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span className="hidden sm:inline">نسخ</span>
                                  </>
                                )}
                              </button>
                              <button
                                onClick={() => handleOpenSentenceChat(msg.analysis!.improvedExpressionText!, msg.analysis?.improvedExpressionExplanationAr)}
                                className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer text-xs font-semibold flex items-center gap-1 ${
                                  isDark
                                    ? dt.buttonAccent.primaryBtnClass
                                    : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
                                }`}
                                title="مناقشة هذه الجملة المحسنة"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>شات للجملة</span>
                              </button>
                            </div>
                          </div>

                          <p
                            className={`font-semibold text-base leading-[1.7] whitespace-pre-wrap ${
                              isDark ? "text-white" : "text-slate-900"
                            } ${msg.targetLanguage === "Arabic" ? "text-right" : "text-left"}`}
                            dir={msg.targetLanguage === "Arabic" ? "rtl" : "ltr"}
                          >
                            {msg.analysis.improvedExpressionText}
                          </p>

                          {msg.analysis.improvedExpressionExplanationAr && (
                            <div
                              className={`text-xs sm:text-sm font-normal leading-relaxed pt-2 border-t ${
                                isDark
                                  ? "text-[#D1D5DB] border-indigo-300/15"
                                  : "text-slate-700 border-blue-200/60"
                              }`}
                            >
                              <span className={`font-semibold ${isDark ? "text-white" : "text-slate-900"}`}>سبب التحسين: </span>
                              <FormattedText
                                text={msg.analysis.improvedExpressionExplanationAr}
                                onSpeak={(t) => handleSpeakText(t, msg.targetLanguage)}
                                onCopy={(t) => handleCopyText(t, msg.id)}
                                onCreateCard={handleMakeCardFromQuotedText}
                                onOpenChat={handleOpenSentenceChat}
                                isDark={isDark}
                              />
                            </div>
                          )}
                        </div>
                      )}

                      {/* Positive Feedback & Grammar Tip */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        {msg.analysis.positiveFeedbackAr && (
                          <div
                            className={`p-3 border rounded-2xl ${
                              isDark ? "bg-[#14121F] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                            }`}
                          >
                            <span className={`font-bold block mb-1 ${isDark ? "text-[#FCD34D]" : "text-slate-900"}`}>نقاط القوة:</span>
                            <div className={`font-normal leading-relaxed ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
                              <FormattedText
                                text={msg.analysis.positiveFeedbackAr}
                                onSpeak={(t) => handleSpeakText(t, msg.targetLanguage)}
                                onCopy={(t) => handleCopyText(t, msg.id)}
                                onCreateCard={handleMakeCardFromQuotedText}
                                onOpenChat={handleOpenSentenceChat}
                                isDark={isDark}
                              />
                            </div>
                          </div>
                        )}

                        {msg.analysis.grammarSummaryAr && (
                          <div
                            className={`p-3 border rounded-2xl ${
                              isDark ? "bg-[#14121F] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                            }`}
                          >
                            <span className={`font-bold block mb-1 ${isDark ? "text-[#A5B4FC]" : "text-slate-900"}`}>قاعدة هامة:</span>
                            <div className={`font-normal leading-relaxed ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
                              <FormattedText
                                text={msg.analysis.grammarSummaryAr}
                                onSpeak={(t) => handleSpeakText(t, msg.targetLanguage)}
                                onCopy={(t) => handleCopyText(t, msg.id)}
                                onCreateCard={handleMakeCardFromQuotedText}
                                onOpenChat={handleOpenSentenceChat}
                                isDark={isDark}
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Flashcard Import Action Button */}
                      {onImportCards && (
                        <div
                          className={`pt-2 border-t flex items-center justify-between flex-wrap gap-2 ${
                            isDark ? "border-indigo-300/15" : "border-slate-100"
                          }`}
                        >
                          {importedSessionId === msg.id ? (
                            <span className={`text-xs font-semibold flex items-center gap-1.5 ${isDark ? "text-emerald-300" : "text-emerald-700"}`}>
                              <CheckCircle2 className="w-4 h-4" />
                              تمت إضافة البطاقات إلى مكتبتك بنجاح
                            </span>
                          ) : showFolderPickerForMsg === msg.id ? (
                            <div className="flex items-center gap-2 w-full flex-wrap">
                              <select
                                value={selectedTargetFolderId}
                                onChange={(e) => setSelectedTargetFolderId(e.target.value)}
                                className={`text-xs font-semibold px-3 py-1.5 rounded-xl border focus:outline-none ${
                                  isDark
                                    ? "bg-[#100E18] text-white border-indigo-300/20"
                                    : "bg-slate-100 text-slate-800 border-slate-200"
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
                                onClick={() => handleCreateFlashcardsFromAnalysis(msg.id, msg.analysis!)}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl transition-colors cursor-pointer"
                              >
                                حفظ الآن
                              </button>
                              <button
                                onClick={() => setShowFolderPickerForMsg(null)}
                                className={`px-2 py-1.5 text-xs font-medium cursor-pointer ${
                                  isDark ? "text-[#A4A1B8] hover:text-white" : "text-slate-500 hover:text-slate-700"
                                }`}
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                if (folders.length > 0) {
                                  setShowFolderPickerForMsg(msg.id);
                                } else {
                                  handleCreateFlashcardsFromAnalysis(msg.id, msg.analysis!);
                                }
                              }}
                              className={`w-auto px-3.5 py-2 font-semibold text-xs rounded-xl transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 ${
                                isDark
                                  ? "bg-[#1E1B2E] hover:bg-[#222030] border border-indigo-300/20 text-[#F3F4F6]"
                                  : "bg-slate-900 hover:bg-slate-800 text-white"
                              }`}
                              title="حفظ الأخطاء كبطاقات استذكار في المكتبة"
                            >
                              <BookOpen className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-slate-200"}`} />
                              <span>حفظ الأخطاء كبطاقات استذكار</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* LOADING INDICATOR */}
        {loading && (
          <div className="flex flex-col items-end animate-fade-in">
            <div
              className={`border rounded-2xl p-4 flex items-center gap-3 ${
                isDark
                  ? "bg-[#191724] border-indigo-300/15"
                  : "bg-white border-[#dbe7fb] shadow-2xs"
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full border-2 border-t-transparent animate-spin ${
                  isDark ? "border-[#A5B4FC]" : "border-[#004ac6]"
                }`}
              />
              <span className={`text-xs font-semibold ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
                جاري المعالجة وإعداد الرد...
              </span>
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Scroll-to-bottom jump button when scrolled up */}
      {showScrollToBottom && (
        <button
          type="button"
          onClick={scrollToBottomSmooth}
          className={`absolute bottom-[176px] sm:bottom-[190px] left-4 sm:left-6 z-20 p-2.5 rounded-full border shadow-lg transition-all active:scale-95 cursor-pointer ${
            isDark
              ? "bg-[#1E1B2E] hover:bg-[#222030] text-[#A5B4FC] border-indigo-300/25"
              : "bg-white hover:bg-slate-50 text-[#004ac6] border-[#dbe7fb]"
          }`}
          title="الانتقال إلى آخر رسالة"
        >
          <ArrowDown className="w-4 h-4" />
        </button>
      )}

      {/* 4. COMPOSER FLOATING INPUT BAR */}
      <div
        className={`p-3 sm:p-4 border-t ${
          isDark
            ? `${dt.surface.shellBg} ${dt.surface.shellBorder}`
            : "bg-white/95 backdrop-blur-md border-[#dbe7fb] shadow-sm"
        }`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage("persona");
          }}
          className="max-w-5xl mx-auto flex flex-col gap-2"
        >
          {editingMessageId && (
            <div
              className={`flex items-center justify-between border px-3.5 py-2 rounded-xl text-xs font-semibold animate-fade-in ${
                isDark
                  ? "bg-[#191724] border-[#A5B4FC]/40 text-[#A5B4FC]"
                  : "bg-blue-50 border-blue-200 text-blue-900"
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Edit3 className={`w-3.5 h-3.5 shrink-0 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                <span>جاري تعديل الرسالة (سيتم تحديثها عند الإرسال)</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingMessageId(null);
                  setInputText("");
                }}
                className={`p-1 rounded-lg cursor-pointer transition-colors ${
                  isDark ? "hover:bg-[#222030] text-[#A5B4FC]" : "hover:bg-blue-100 text-[#004ac6]"
                }`}
                title="إلغاء التعديل"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch gap-2.5 sm:gap-3.5">
            <div className="relative flex-1">
              <textarea
                ref={textareaRef}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="off"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    handleSendMessage("persona");
                  }
                }}
                placeholder={`اكتب نصك باللغة ${currentLangObj.label} هنا...`}
                rows={2}
                disabled={loading}
                dir={currentLangObj.code === "Arabic" ? "rtl" : "ltr"}
                className={`w-full min-h-[72px] sm:min-h-[118px] sm:h-full font-normal text-[15px] sm:text-base p-3 sm:p-3.5 rounded-2xl border focus:outline-none focus:ring-2 transition-all resize-none placeholder:font-normal placeholder:text-xs sm:placeholder:text-sm leading-[1.7] ${
                  isDark
                    ? "bg-[#191724] focus:bg-[#191724] text-white border-indigo-300/20 focus:border-[#A5B4FC]/70 focus:ring-[#A5B4FC]/20 placeholder:text-[#736F88]"
                    : "bg-[#f8fbff] focus:bg-white text-slate-900 border-[#dbe7fb] focus:border-[#004ac6] focus:ring-blue-500/20 placeholder:text-slate-400"
                } ${currentLangObj.code === "Arabic" ? "text-right" : "text-left"}`}
              />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-row-reverse sm:flex-col gap-1.5 w-full sm:w-36 shrink-0 sm:justify-between">
              {/* 1. Persona Reply / Exercise Send Button */}
              {activeSession?.chatType === "exercise" ? (
                <button
                  type="button"
                  disabled={!inputText.trim() || loading}
                  onClick={(e) => handleButtonClick(e, "persona")}
                  className={`flex-1 sm:w-full h-10 sm:h-9 px-2.5 sm:px-3 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer select-none disabled:cursor-not-allowed ${
                    isDark
                      ? `${dt.buttonAccent.primaryBtnClass} disabled:bg-[#242133] disabled:text-[#666280]`
                      : "bg-indigo-600 hover:bg-indigo-700 text-white disabled:bg-slate-100 disabled:text-slate-400 disabled:border disabled:border-slate-200"
                  }`}
                  title="إرسال الرسالة ومتابعة سيناريو التمرين"
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">إرسال</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!inputText.trim() || loading}
                  onTouchStart={() => handleButtonTouchStart("persona")}
                  onTouchEnd={handleButtonTouchEnd}
                  onTouchMove={handleButtonTouchEnd}
                  onMouseDown={() => handleButtonTouchStart("persona")}
                  onMouseUp={handleButtonTouchEnd}
                  onMouseLeave={handleButtonTouchEnd}
                  onClick={(e) => handleButtonClick(e, "persona")}
                  onContextMenu={(e) => handleButtonContextMenu(e, "persona")}
                  className={`flex-1 sm:w-full h-10 sm:h-9 px-2.5 sm:px-3 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer select-none disabled:cursor-not-allowed ${
                    isDark
                      ? `${dt.buttonAccent.primaryBtnClass} disabled:bg-[#242133] disabled:text-[#666280]`
                      : "bg-indigo-600 hover:bg-indigo-700 text-white disabled:bg-slate-100 disabled:text-slate-400 disabled:border disabled:border-slate-200"
                  }`}
                  title={`الرد بشخصية (${activePersona.name}) - اضغط مطولاً لاختيار النموذج`}
                >
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">لـ {activePersona.name}</span>
                </button>
              )}

              {/* 2. Question Button */}
              <button
                type="button"
                disabled={!inputText.trim() || loading}
                onTouchStart={() => handleButtonTouchStart("chat")}
                onTouchEnd={handleButtonTouchEnd}
                onTouchMove={handleButtonTouchEnd}
                onMouseDown={() => handleButtonTouchStart("chat")}
                onMouseUp={handleButtonTouchEnd}
                onMouseLeave={handleButtonTouchEnd}
                onClick={(e) => handleButtonClick(e, "chat")}
                onContextMenu={(e) => handleButtonContextMenu(e, "chat")}
                className={`flex-1 sm:w-full h-10 sm:h-9 px-2.5 sm:px-3 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer select-none disabled:cursor-not-allowed ${
                  isDark
                    ? "bg-[#1E1B2E] hover:bg-[#222030] border border-[#A5B4FC]/35 text-[#A5B4FC] disabled:bg-[#242133] disabled:text-[#666280] disabled:border-transparent"
                    : "bg-[#004ac6] hover:bg-[#003ea6] text-white disabled:bg-slate-100 disabled:text-slate-400 disabled:border disabled:border-slate-200"
                }`}
                title="طرح سؤال أو استفسار لغوي"
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span>سؤال</span>
              </button>

              {/* 3. Correct Button */}
              <button
                type="button"
                disabled={!inputText.trim() || loading}
                onTouchStart={() => handleButtonTouchStart("correct")}
                onTouchEnd={handleButtonTouchEnd}
                onTouchMove={handleButtonTouchEnd}
                onMouseDown={() => handleButtonTouchStart("correct")}
                onMouseUp={handleButtonTouchEnd}
                onMouseLeave={handleButtonTouchEnd}
                onClick={(e) => handleButtonClick(e, "correct")}
                onContextMenu={(e) => handleButtonContextMenu(e, "correct")}
                className={`flex-1 sm:w-full h-10 sm:h-9 px-2.5 sm:px-3 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer select-none disabled:cursor-not-allowed ${
                  isDark
                    ? "bg-[#1E1B2E] hover:bg-[#222030] border border-[#FCD34D]/35 text-[#FCD34D] disabled:bg-[#242133] disabled:text-[#666280] disabled:border-transparent"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white disabled:bg-slate-100 disabled:text-slate-400 disabled:border disabled:border-slate-200"
                }`}
                title="فحص وتصحيح النص"
              >
                <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                <span>تصحيح</span>
              </button>
            </div>
          </div>

          {/* SPECIAL CHARS BAR (VISIBLE ON ALL SCREENS) + QUICK MODEL ACCESS HINT */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
            <div dir="ltr" className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar justify-start">
              {(SPECIAL_CHARS[currentLangObj.code] || SPECIAL_CHARS["German"]).map((char) => (
                <button
                  key={char}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleInsertChar(char)}
                  className={`min-w-[32px] h-7 px-2 border font-semibold text-xs rounded-lg transition-all active:scale-95 cursor-pointer flex items-center justify-center font-mono select-none shrink-0 ${
                    isDark
                      ? "bg-[#191724] hover:bg-[#222030] hover:border-[#A5B4FC]/50 border-indigo-300/20 text-[#F3F4F6]"
                      : "bg-slate-100 hover:bg-blue-50 hover:border-blue-400 border-slate-200 text-slate-800"
                  }`}
                  title={`إضافة الحرف '${char}'`}
                >
                  {char}
                </button>
              ))}
            </div>
            <span className={`hidden sm:inline text-[11px] font-normal shrink-0 ${isDark ? "text-[#736F88]" : "text-slate-400"}`}>
              اضغط مطولاً على أي زر إرسال لاختيار نموذج سريع
            </span>
          </div>
        </form>
      </div>


      {/* 4.5. GENERAL SETTINGS & APP/PERSONA SETTINGS MENU MODAL */}
      {showMobileSettingsMenu && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDark ? "bg-black/75" : "bg-slate-900/60"
          }`}
          onClick={() => setShowMobileSettingsMenu(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] flex flex-col ${
              isDark
                ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]"
                : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Menu Header */}
            <div
              className={`flex items-center justify-between pb-3 border-b shrink-0 ${
                isDark ? "border-indigo-300/15" : "border-slate-100"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                    isDark ? "bg-[#1E1B2E] text-[#A5B4FC]" : "bg-blue-50 text-[#004ac6]"
                  }`}
                >
                  <Settings className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>
                    إعدادات المحادثة
                  </h3>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                    المظهر، النماذج، اللغة، الصوت، والشخصيات
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowMobileSettingsMenu(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark
                    ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]"
                    : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Menu Options List */}
            <div className="space-y-4 pt-1 flex-1 overflow-y-auto custom-scrollbar pr-0.5">
              {/* SECTION 1 */}
              <div className="space-y-2">
                <div className={`text-xs font-semibold px-1 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                  الإعدادات العامة
                </div>

                <div
                  className={`border rounded-2xl divide-y overflow-hidden ${
                    isDark
                      ? "bg-[#191724] border-indigo-300/15 divide-indigo-300/10"
                      : "bg-slate-50 border-slate-200 divide-slate-200/80"
                  }`}
                >
                  {/* Quick 1-Tap Theme Toggle */}
                  <button
                    type="button"
                    onClick={toggleCorrectorTheme}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDark ? "hover:bg-[#222030]" : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                          isDark
                            ? "bg-[#100E18] border-indigo-300/20 text-[#FCD34D]"
                            : "bg-white border-slate-200 text-[#004ac6]"
                        }`}
                      >
                        {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                      </div>
                      <div>
                        <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDark ? "text-white" : "text-slate-900"}`}>
                          <span>مظهر المصحح</span>
                          <span
                            className={`text-xs font-semibold border px-2 py-0.5 rounded-full ${
                              isDark
                                ? "bg-[#1E1B2E] border-indigo-300/20 text-[#FCD34D]"
                                : "bg-white border-slate-200 text-slate-700"
                            }`}
                          >
                            {isDark ? "الوضع الداكن" : "الوضع النهاري"}
                          </span>
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                          التبديل السريع بين المظهر الليلي والنهاري
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-lg border shrink-0 ${
                        isDark
                          ? "bg-[#1E1B2E] border-indigo-300/20 text-[#A5B4FC]"
                          : "bg-white border-slate-200 text-[#004ac6]"
                      }`}
                    >
                      تبديل
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setShowQuickAccessModal(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDark ? "hover:bg-[#222030]" : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                          isDark
                            ? "bg-[#100E18] border-indigo-300/20 text-[#FCD34D]"
                            : "bg-white border-slate-200 text-amber-600"
                        }`}
                      >
                        <Zap className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDark ? "text-white" : "text-slate-900"}`}>
                          <span>الوصول السريع للنماذج</span>
                          <span
                            className={`text-xs font-semibold border px-2 py-0.5 rounded-full tabular-nums ${
                              isDark
                                ? "bg-[#1E1B2E] border-indigo-300/20 text-[#D1D5DB]"
                                : "bg-white border-slate-200 text-slate-700"
                            }`}
                          >
                            {quickAccessModels.length} / 5
                          </span>
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                          النماذج التي تظهر عند الضغط المطول على أزرار الإرسال
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDark ? "text-[#736F88]" : "text-slate-400"}`} />
                  </button>
                </div>
              </div>

              {/* SECTION 2 */}
              <div className="space-y-2">
                <div className={`text-xs font-semibold px-1 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                  إعدادات المحادثة والشخصيات
                </div>

                <div
                  className={`border rounded-2xl divide-y overflow-hidden ${
                    isDark
                      ? "bg-[#191724] border-indigo-300/15 divide-indigo-300/10"
                      : "bg-slate-50 border-slate-200 divide-slate-200/80"
                  }`}
                >
                  {/* Button Models */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setShowButtonModelsModal(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDark ? "hover:bg-[#222030]" : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                          isDark
                            ? "bg-[#100E18] border-indigo-300/20 text-[#A5B4FC]"
                            : "bg-white border-slate-200 text-[#004ac6]"
                        }`}
                      >
                        <Sliders className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-900"}`}>
                          نماذج الأزرار
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                          تحديد نموذج لكل زر (تصحيح، سؤال، شخصية، تحليل)
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDark ? "text-[#736F88]" : "text-slate-400"}`} />
                  </button>

                  {/* Language & Level */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setShowLangLevelModal(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDark ? "hover:bg-[#222030]" : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                          isDark
                            ? "bg-[#100E18] border-indigo-300/20 text-[#A5B4FC]"
                            : "bg-white border-slate-200 text-[#004ac6]"
                        }`}
                      >
                        <Languages className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDark ? "text-white" : "text-slate-900"}`}>
                          <span>لغة ومستوى المحادثة</span>
                          <span
                            className={`text-xs font-semibold border px-2 py-0.5 rounded-full ${
                              isDark
                                ? "bg-[#1E1B2E] border-indigo-300/20 text-[#D1D5DB]"
                                : "bg-white border-slate-200 text-slate-700"
                            }`}
                          >
                            {currentLangObj.label} ({targetLevel})
                          </span>
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                          اختيار اللغة المستهدفة ومستوى الصعوبة
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDark ? "text-[#736F88]" : "text-slate-400"}`} />
                  </button>

                  {/* Current Persona */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setShowSimplePersonaModal(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDark ? "hover:bg-[#222030]" : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <PersonaAvatarDisplay avatar={activePersona.avatar} name={activePersona.name} sizeClass="w-10 h-10 text-xl" isDark={isDark} />
                      <div>
                        <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDark ? "text-white" : "text-slate-900"}`}>
                          <span>شخصية المحادثة الحالية</span>
                          <span
                            className={`text-xs font-semibold border px-2 py-0.5 rounded-full ${
                              isDark
                                ? "bg-[#1E1B2E] border-indigo-300/20 text-[#D1D5DB]"
                                : "bg-white border-slate-200 text-slate-700"
                            }`}
                          >
                            {activePersona.name}
                          </span>
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                          تبديل أو إدارة الشخصيات ({activePersona.job || "شخصية تفاعلية"})
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDark ? "text-[#736F88]" : "text-slate-400"}`} />
                  </button>

                  {/* Voice & Default Model */}
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileSettingsMenu(false);
                      setShowSettingsModal(true);
                    }}
                    className={`w-full p-3.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer ${
                      isDark ? "hover:bg-[#222030]" : "hover:bg-slate-100/80"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                          isDark
                            ? "bg-[#100E18] border-indigo-300/20 text-emerald-400"
                            : "bg-white border-slate-200 text-emerald-600"
                        }`}
                      >
                        <Volume2 className="w-5 h-5" />
                      </div>
                      <div>
                        <div className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-900"}`}>
                          الصوت والنموذج الافتراضي
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                          سرعة النطق، اختيار الصوت، والنموذج الافتراضي
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className={`w-4 h-4 shrink-0 ${isDark ? "text-[#736F88]" : "text-slate-400"}`} />
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowMobileSettingsMenu(false)}
              className={`w-full py-2.5 font-bold text-xs rounded-xl transition-colors cursor-pointer shrink-0 ${
                isDark
                  ? "bg-[#1E1B2E] hover:bg-[#222030] text-[#D1D5DB] border border-indigo-300/15"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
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
            isDark ? "bg-black/75" : "bg-slate-900/60"
          }`}
          onClick={() => setShowQuickAccessModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] flex flex-col ${
              isDark
                ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]"
                : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDark ? "bg-[#1E1B2E] text-[#FCD34D]" : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>
                    الوصول السريع للنماذج
                  </h3>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                    اختر حتى 5 نماذج تظهر بضغطة مطولة أو زر الفأرة الأيمن
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickAccessModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Access Info */}
            <div
              className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs shrink-0 ${
                isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
              }`}
            >
              <p className={`text-xs font-normal leading-relaxed ${isDark ? "text-[#D1D5DB]" : "text-slate-600"}`}>
                عند الضغط المطول (على الجوال) أو الزر الأيمن (على الحاسوب) على أي زر إرسال، تظهر هذه القائمة لاختيار النموذج لهذه المرة فقط.
              </p>
              <div
                className={`border font-bold px-3 py-1.5 rounded-xl shrink-0 text-center text-xs tabular-nums ${
                  isDark ? "bg-[#100E18] border-indigo-300/20 text-[#FCD34D]" : "bg-white border-slate-200 text-slate-900"
                }`}
              >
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
                      isDark
                        ? isSelected
                          ? "bg-[#222030] border-[#A5B4FC]/60"
                          : "bg-[#191724] hover:bg-[#222030] border-indigo-300/15"
                        : isSelected
                        ? "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                        : "bg-slate-50 hover:bg-slate-100 border-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          isDark
                            ? isSelected
                              ? dt.buttonAccent.primaryBtnClass
                              : "bg-[#100E18] border border-indigo-300/25 text-[#736F88]"
                            : isSelected
                            ? "bg-[#004ac6] text-white"
                            : "bg-white border border-slate-300 text-slate-400"
                        }`}
                      >
                        {isSelected ? <Check className="w-4 h-4 stroke-[2.5]" /> : null}
                      </div>
                      <div>
                        <div className={`font-bold text-xs flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
                          <span>{m.name}</span>
                          <span
                            className={`text-xs font-medium border px-2 py-0.5 rounded-md ${
                              isDark ? "bg-[#100E18] border-indigo-300/20 text-[#A4A1B8]" : "bg-white border-slate-200 text-slate-600"
                            }`}
                          >
                            {m.badge}
                          </span>
                        </div>
                        <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                          {m.desc}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-xl shrink-0 border ${
                        isDark
                          ? isSelected
                            ? "bg-[#1E1B2E] text-[#A5B4FC] border-[#A5B4FC]/40"
                            : "bg-[#100E18] text-[#A4A1B8] border-indigo-300/15"
                          : isSelected
                          ? "bg-white text-[#004ac6] border-blue-200"
                          : "text-slate-500 bg-white border-slate-200"
                      }`}
                    >
                      {isSelected ? "مضاف" : "+ إضافة"}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Modal Footer */}
            <div className={`pt-2 border-t shrink-0 ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <button
                type="button"
                onClick={() => setShowQuickAccessModal(false)}
                className={`w-full py-3 font-bold text-xs rounded-xl transition-all active:scale-98 cursor-pointer ${
                  isDark ? dt.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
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
            isDark ? "bg-black/75" : "bg-slate-900/60"
          }`}
          onClick={() => setShowQuickModelMenu(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] overflow-y-auto ${
              isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Header */}
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDark ? "bg-[#1E1B2E] text-[#FCD34D]" : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Zap className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>
                    {quickMenuAction === "correct"
                      ? "التنفيذ السريع: تصحيح"
                      : quickMenuAction === "chat"
                      ? "التنفيذ السريع: سؤال"
                      : `التنفيذ السريع: لـ ${activePersona.name}`}
                  </h3>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                    اختر النموذج للتنفيذ به لهذه المرة فقط
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickModelMenu(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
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
                <div
                  className={`p-3.5 border rounded-2xl space-y-2 ${
                    isDark ? "bg-[#191724] border-[#A5B4FC]/30" : "bg-blue-50/50 border-blue-200"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-bold ${isDark ? "text-[#D1D5DB]" : "text-slate-800"}`}>
                      النموذج الافتراضي للزر:
                    </span>
                    <span
                      className={`text-xs font-semibold border px-2 py-0.5 rounded-md ${
                        isDark ? "bg-[#100E18] border-[#A5B4FC]/35 text-[#A5B4FC]" : "bg-white border-blue-200 text-[#004ac6]"
                      }`}
                    >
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
                      isDark ? "bg-[#100E18] hover:bg-[#222030] border-indigo-300/20" : "bg-white hover:bg-blue-50 border-slate-200"
                    }`}
                  >
                    <div>
                      <div className={`font-bold text-xs ${isDark ? "text-white" : "text-slate-900"}`}>
                        {defaultName}
                      </div>
                      <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                        إرسال بالنموذج الافتراضي لهذا الزر
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-lg shrink-0 ${
                        isDark ? dt.buttonAccent.primaryBtnClass : "text-white bg-[#004ac6]"
                      }`}
                    >
                      إرسال
                    </span>
                  </button>
                </div>
              );
            })()}

            {/* Quick Access Models List */}
            <div className="space-y-2 pt-1">
              <label className={`text-xs font-bold block ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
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
                      isDark
                        ? "bg-[#191724] hover:bg-[#222030] border-indigo-300/15 hover:border-[#A5B4FC]/45"
                        : "bg-slate-50 hover:bg-blue-50/60 border-slate-200 hover:border-blue-300"
                    }`}
                  >
                    <div>
                      <div
                        className={`font-bold text-xs transition-colors ${
                          isDark ? "text-white group-hover:text-[#A5B4FC]" : "text-slate-900 group-hover:text-[#004ac6]"
                        }`}
                      >
                        {mName}
                      </div>
                      {mDesc && (
                        <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                          {mDesc}
                        </div>
                      )}
                    </div>

                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-xl border shrink-0 transition-all ${
                        isDark
                          ? "bg-[#1E1B2E] group-hover:bg-[#A5B4FC] text-[#D1D5DB] group-hover:text-[#0F0E1A] border-indigo-300/20"
                          : "bg-white group-hover:bg-[#004ac6] text-slate-700 group-hover:text-white border-slate-200 group-hover:border-[#004ac6]"
                      }`}
                    >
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
                isDark
                  ? "bg-[#1E1B2E] hover:bg-[#222030] text-[#D1D5DB] border border-indigo-300/15"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
              }`}
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* 4.8. SIMPLE PERSONA SELECTION MODAL */}
      {showSimplePersonaModal && (
        <div
          className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
            isDark ? "bg-black/75" : "bg-slate-900/60"
          }`}
          onClick={() => setShowSimplePersonaModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*85)] flex flex-col ${
              isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Header */}
            <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDark ? "bg-[#1E1B2E] text-[#A5B4FC]" : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>
                    شخصية المحادثة الحالية
                  </h3>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                    اختر المتحدث الحالي للمحادثة بضغطة واحدة
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSimplePersonaModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Simple Persona List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-0.5 custom-scrollbar">
              {personas.map((p) => {
                const isActive = p.id === activePersonaId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      handleSelectPersonaForSession(p.id);
                      setShowSimplePersonaModal(false);
                    }}
                    className={`w-full p-3.5 rounded-2xl border transition-all text-right flex items-center justify-between gap-3 cursor-pointer ${
                      isDark
                        ? isActive
                          ? "bg-[#222030] border-[#A5B4FC]/60"
                          : "bg-[#191724] hover:bg-[#222030] border-indigo-300/15"
                        : isActive
                        ? "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                        : "bg-slate-50 hover:bg-slate-100 border-slate-200"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PersonaAvatarDisplay avatar={p.avatar} name={p.name} sizeClass="w-11 h-11 text-xl" isDark={isDark} />
                      <div className="min-w-0">
                        <div className={`font-bold text-sm truncate flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
                          <span>{p.name}</span>
                          {isActive && (
                            <span
                              className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                isDark ? "bg-emerald-500/20 text-emerald-300" : "bg-emerald-100 text-emerald-800"
                              }`}
                            >
                              النشط الآن
                            </span>
                          )}
                        </div>
                        <div className={`text-xs font-normal truncate mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
                          {p.job || "شخصية محادثة"}
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isActive ? (
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center ${
                            isDark ? dt.buttonAccent.primaryBtnClass : "bg-[#004ac6] text-white"
                          }`}
                        >
                          <Check className="w-4 h-4 stroke-[2.5]" />
                        </div>
                      ) : (
                        <div className={`w-7 h-7 rounded-full border-2 ${isDark ? "border-indigo-300/25" : "border-slate-300"}`} />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Footer */}
            <div className={`pt-2 border-t flex items-center justify-between gap-2 shrink-0 ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <button
                type="button"
                onClick={() => {
                  setShowSimplePersonaModal(false);
                  setShowPersonaModal(true);
                }}
                className={`text-xs font-bold px-3.5 py-2 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
                  isDark
                    ? "text-[#A5B4FC] bg-[#1E1B2E] hover:bg-[#222030] border border-indigo-300/20"
                    : "text-[#004ac6] hover:text-blue-800 bg-blue-50 hover:bg-blue-100"
                }`}
              >
                <Sliders className="w-4 h-4" />
                <span>إدارة الشخصيات وإضافة جديدة</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSimplePersonaModal(false)}
                className={`px-4 py-2 font-bold text-xs rounded-xl transition-colors cursor-pointer ${
                  isDark
                    ? "bg-[#1E1B2E] hover:bg-[#222030] text-[#D1D5DB] border border-indigo-300/15"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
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
            isDark ? "bg-black/75" : "bg-slate-900/60"
          }`}
          onClick={() => setShowLangLevelModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] overflow-y-auto ${
              isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                  isDark ? "bg-[#1E1B2E] text-[#A5B4FC]" : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Languages className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>لغة ومستوى المحادثة</h3>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                    تخصيص اللغة المستهدفة ومستوى الصعوبة (CEFR)
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowLangLevelModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="space-y-4">
              {/* Target Language Selection */}
              <div className="space-y-2">
                <label className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? "text-[#D1D5DB]" : "text-slate-800"}`}>
                  <Languages className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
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
                          isDark
                            ? isSelected
                              ? dt.buttonAccent.primaryBtnClass + " border-transparent"
                              : "bg-[#191724] text-[#D1D5DB] hover:bg-[#222030] border-indigo-300/15"
                            : isSelected
                            ? "bg-[#004ac6] text-white border-transparent ring-2 ring-blue-500/20"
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
              <div className={`space-y-2 pt-3 border-t ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
                <label className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? "text-[#D1D5DB]" : "text-slate-800"}`}>
                  <Award className={`w-4 h-4 ${isDark ? "text-[#FCD34D]" : "text-emerald-600"}`} />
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
                          isDark
                            ? isSelected
                              ? "bg-[#222030] border-[#FCD34D]/60 text-[#FCD34D]"
                              : "bg-[#191724] text-[#D1D5DB] hover:bg-[#222030] border-indigo-300/15"
                            : isSelected
                            ? "bg-emerald-600 text-white border-transparent ring-2 ring-emerald-500/20"
                            : "bg-slate-50 text-slate-700 hover:bg-slate-100 border-slate-200"
                        }`}
                      >
                        <span className="font-bold text-xs">{lvl.code}</span>
                        <span
                          className={`text-xs mt-0.5 truncate max-w-full ${
                            isDark
                              ? isSelected
                                ? "text-[#FDE68A] font-semibold"
                                : "text-[#A4A1B8] font-normal"
                              : isSelected
                              ? "text-emerald-50 font-semibold"
                              : "text-slate-500 font-normal"
                          }`}
                        >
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
                isDark ? dt.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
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
            isDark ? "bg-black/75" : "bg-slate-900/60"
          }`}
          onClick={() => setShowButtonModelsModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] overflow-y-auto ${
              isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                  isDark ? "bg-[#1E1B2E] text-[#A5B4FC]" : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>تحديد موديلات الأزرار</h3>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                    تعيين النموذج الأنسب لكل إجراء
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowButtonModelsModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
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
                  icon: <CheckCheck className={`w-4 h-4 ${isDark ? "text-[#FCD34D]" : "text-emerald-600"}`} />,
                  val: buttonModels.correct,
                },
                {
                  key: "chat" as const,
                  title: 'زر "سؤال"',
                  desc: "مخصص للأسئلة الشارحة والاستفسارات اللغوية.",
                  icon: <MessageSquare className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />,
                  val: buttonModels.chat,
                },
                {
                  key: "persona" as const,
                  title: 'زر "الشخصية"',
                  desc: "مخصص للحوار التفاعلي بشخصية المحادثة.",
                  icon: <UserCheck className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-indigo-600"}`} />,
                  val: buttonModels.persona,
                },
                {
                  key: "exerciseAnalysis" as const,
                  title: "تحليل السيناريو وتوليد الشخصيات",
                  desc: "مخصص لإنشاء شخصيات وخطوات تمارين المحاكاة.",
                  icon: <Sparkles className={`w-4 h-4 ${isDark ? "text-[#FCD34D]" : "text-amber-600"}`} />,
                  val: buttonModels.exerciseAnalysis || "gemini-3.6-flash",
                },
                {
                  key: "makeCard" as const,
                  title: "إنشاء بطاقة من النص المقتبس",
                  desc: "مخصص لتحويل العبارات المقتبسة إلى بطاقات استذكار.",
                  icon: <Layers className={`w-4 h-4 ${isDark ? "text-rose-400" : "text-rose-600"}`} />,
                  val: buttonModels.makeCard || "gemini-2.5-flash",
                },
              ].map((item) => (
                <div
                  key={item.key}
                  className={`p-3.5 border rounded-2xl space-y-2 ${
                    isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                          isDark ? "bg-[#100E18] border-indigo-300/20" : "bg-white border-slate-200"
                        }`}
                      >
                        {item.icon}
                      </div>
                      <span className={`font-bold text-xs ${isDark ? "text-white" : "text-slate-900"}`}>{item.title}</span>
                    </div>
                    <span
                      className={`text-xs font-medium border px-2 py-0.5 rounded-md ${
                        isDark ? "bg-[#100E18] border-indigo-300/20 text-[#A5B4FC]" : "bg-white border-slate-200 text-slate-700"
                      }`}
                    >
                      {getFriendlyModelName(item.val)}
                    </span>
                  </div>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>{item.desc}</p>
                  <select
                    value={item.val}
                    onChange={(e) => setButtonModels((prev) => ({ ...prev, [item.key]: e.target.value }))}
                    className={`w-full font-semibold text-xs px-3 py-2 rounded-xl border focus:outline-none cursor-pointer ${
                      isDark
                        ? "bg-[#100E18] text-white border-indigo-300/20 focus:border-[#A5B4FC]"
                        : "bg-white text-slate-900 border-slate-300 focus:border-[#004ac6]"
                    }`}
                  >
                    {ALL_AVAILABLE_MODELS.map((m) => (
                      <option key={m.key} value={m.key}>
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
                isDark ? dt.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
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
            isDark ? "bg-black/75" : "bg-slate-900/60"
          }`}
          onClick={() => setShowSessionsModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-lg max-h-[calc(var(--app-vh)*85)] rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border flex flex-col text-right font-sans animate-slide-up ${
              isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                  isDark ? "bg-[#1E1B2E] text-[#A5B4FC]" : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>المحادثات المخزنة</h3>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                    تنقل بين محادثاتك السابقة أو أنشئ محادثة جديدة
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowSessionsModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Action: New Conversation */}
            <div className={`py-3 border-b shrink-0 ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <button
                onClick={() => {
                  setShowSessionsModal(false);
                  setSelectedPersonaForNewChat(activePersonaId || personas[0]?.id || "");
                  setShowNewChatModal(true);
                }}
                className={`w-full py-3 px-4 font-bold text-sm rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-98 ${
                  isDark ? dt.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>بدء محادثة جديدة</span>
              </button>
            </div>

            {/* Sessions Scrollable List */}
            <div className="flex-1 overflow-y-auto space-y-2 py-3 pr-1 min-h-[180px]">
              {sessions.length === 0 ? (
                <div className={`text-center py-8 font-normal text-xs ${isDark ? "text-[#736F88]" : "text-slate-400"}`}>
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
                        isDark
                          ? isActive
                            ? "bg-[#222030] border-[#A5B4FC]/60"
                            : "bg-[#191724] hover:bg-[#222030] border-indigo-300/15"
                          : isActive
                          ? "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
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
                          <PersonaAvatarDisplay avatar={sessionPersona.avatar} name={sessionPersona.name} sizeClass="w-11 h-11 text-xl" isDark={isDark} />
                          {isActive && (
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 bg-emerald-500 border-2 rounded-full ${
                                isDark ? "border-[#222030]" : "border-white"
                              }`}
                            />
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
                                className={`flex-1 border rounded-xl px-3 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 ${
                                  isDark
                                    ? "bg-[#100E18] border-[#A5B4FC] text-white focus:ring-[#A5B4FC]/20"
                                    : "bg-white border-[#004ac6] text-slate-900 focus:ring-blue-500/20"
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
                                  isDark ? "bg-[#1E1B2E] text-[#D1D5DB] hover:bg-[#2C2840]" : "bg-slate-200 text-slate-700 hover:bg-slate-300"
                                }`}
                                title="إلغاء"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div>
                              <div className={`font-bold text-sm truncate ${isDark ? "text-white" : "text-slate-900"}`}>
                                {session.title}
                              </div>
                              <div className={`text-xs font-normal truncate mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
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
                              isDark
                                ? isActive
                                  ? "bg-[#100E18] text-[#A5B4FC] border-[#A5B4FC]/40"
                                  : "bg-[#100E18] text-[#A4A1B8] border-indigo-300/15"
                                : isActive
                                ? "bg-white text-[#004ac6] border-blue-200"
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
                              isDark
                                ? "text-[#736F88] hover:text-[#A5B4FC] hover:bg-[#1E1B2E]"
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
                              isDark
                                ? "text-[#736F88] hover:text-rose-300 hover:bg-rose-500/15"
                                : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"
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
            <div className={`pt-3 border-t shrink-0 ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <button
                onClick={() => setShowSessionsModal(false)}
                className={`w-full py-2.5 font-bold text-xs rounded-xl transition-colors cursor-pointer ${
                  isDark
                    ? "bg-[#1E1B2E] hover:bg-[#222030] text-[#D1D5DB] border border-indigo-300/15"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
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
            isDark ? "bg-black/75" : "bg-slate-900/60"
          }`}
          onClick={() => setShowNewChatModal(false)}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl border space-y-4 text-right font-sans animate-slide-up max-h-[calc(var(--app-vh)*90)] flex flex-col ${
              isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-200 text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            {/* Modal Header */}
            <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDark ? "bg-[#1E1B2E] text-[#A5B4FC]" : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>بدء محادثة جديدة</h3>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                    اختر نوع المحادثة للبدء في ممارسة اللغة
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 pr-0.5 custom-scrollbar">
              {/* STEP 1 */}
              <div className="space-y-2">
                <label className={`text-xs font-bold block ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
                  1. نوع المحادثة:
                </label>

                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedChatType("free")}
                    className={`w-full p-3.5 rounded-2xl border transition-all text-right flex items-start justify-between gap-3 cursor-pointer ${
                      isDark
                        ? selectedChatType === "free"
                          ? "bg-[#222030] border-[#A5B4FC]/60"
                          : "bg-[#191724] hover:bg-[#222030] border-indigo-300/15"
                        : selectedChatType === "free"
                        ? "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                        : "bg-slate-50 hover:bg-slate-100 border-slate-200"
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDark ? "text-white" : "text-slate-900"}`}>
                        <span>محادثة حرة</span>
                        <span
                          className={`text-xs font-medium border px-2 py-0.5 rounded-full ${
                            isDark ? "bg-[#100E18] border-indigo-300/20 text-[#A4A1B8]" : "bg-white border-slate-200 text-slate-600"
                          }`}
                        >
                          حوار مفتوح
                        </span>
                      </div>
                      <p className={`text-xs font-normal leading-relaxed ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
                        حوار تلقائي ومفتوح مع الشخصية المختارة دون قيود محددة.
                      </p>
                    </div>

                    <div className="shrink-0 mt-0.5">
                      <div
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                          isDark
                            ? selectedChatType === "free"
                              ? "border-[#A5B4FC] bg-[#A5B4FC] text-[#0F0E1A]"
                              : "border-indigo-300/30"
                            : selectedChatType === "free"
                            ? "border-[#004ac6] bg-[#004ac6] text-white"
                            : "border-slate-300"
                        }`}
                      >
                        {selectedChatType === "free" && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedChatType("exercise")}
                    className={`w-full p-3.5 rounded-2xl border transition-all text-right flex items-start justify-between gap-3 cursor-pointer ${
                      isDark
                        ? selectedChatType === "exercise"
                          ? "bg-[#222030] border-[#A5B4FC]/60"
                          : "bg-[#191724] hover:bg-[#222030] border-indigo-300/15"
                        : selectedChatType === "exercise"
                        ? "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                        : "bg-slate-50 hover:bg-slate-100 border-slate-200"
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className={`font-bold text-sm flex items-center gap-2 flex-wrap ${isDark ? "text-white" : "text-slate-900"}`}>
                        <span>محادثة تمرين وسيناريو</span>
                        <span
                          className={`text-xs font-medium border px-2 py-0.5 rounded-full ${
                            isDark ? "bg-[#100E18] border-[#FCD34D]/30 text-[#FCD34D]" : "bg-white border-slate-200 text-[#004ac6]"
                          }`}
                        >
                          توليد شخصيات تلقائي
                        </span>
                      </div>
                      <p className={`text-xs font-normal leading-relaxed ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
                        أدخل وصف التمرين والشروط، وسيتم توليد الشخصيات وخطوات الحوار تلقائياً.
                      </p>
                    </div>

                    <div className="shrink-0 mt-0.5">
                      <div
                        className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                          isDark
                            ? selectedChatType === "exercise"
                              ? "border-[#A5B4FC] bg-[#A5B4FC] text-[#0F0E1A]"
                              : "border-indigo-300/30"
                            : selectedChatType === "exercise"
                            ? "border-[#004ac6] bg-[#004ac6] text-white"
                            : "border-slate-300"
                        }`}
                      >
                        {selectedChatType === "exercise" && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* STEP 2 */}
              {selectedChatType === "free" ? (
                <div className={`space-y-2 pt-2 border-t ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
                  <label className={`text-xs font-bold block ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
                    2. الشخصية الأولية للمحادثة:
                  </label>

                  <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1 custom-scrollbar">
                    {personas.map((p) => {
                      const isSelected = p.id === (selectedPersonaForNewChat || activePersonaId);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedPersonaForNewChat(p.id)}
                          className={`w-full p-3 rounded-2xl border transition-all text-right flex items-center justify-between gap-3 cursor-pointer ${
                            isDark
                              ? isSelected
                                ? "bg-[#222030] border-[#A5B4FC]/60"
                                : "bg-[#191724] hover:bg-[#222030] border-indigo-300/15"
                              : isSelected
                              ? "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20"
                              : "bg-slate-50 hover:bg-slate-100 border-slate-200"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <PersonaAvatarDisplay avatar={p.avatar} name={p.name} sizeClass="w-10 h-10 text-xl" isDark={isDark} />
                            <div className="min-w-0">
                              <div className={`font-bold text-xs truncate flex items-center gap-1.5 ${isDark ? "text-white" : "text-slate-900"}`}>
                                <span>{p.name}</span>
                                {isSelected && (
                                  <span
                                    className={`text-xs font-semibold border px-2 py-0.5 rounded-full ${
                                      isDark
                                        ? "bg-[#100E18] text-[#A5B4FC] border-[#A5B4FC]/40"
                                        : "bg-white text-[#004ac6] border-blue-200"
                                    }`}
                                  >
                                    مختارة
                                  </span>
                                )}
                              </div>
                              <div className={`text-xs font-normal truncate mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
                                {p.job || "شخصية محادثة"}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0">
                            <div
                              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                                isDark
                                  ? isSelected
                                    ? "border-[#A5B4FC] bg-[#A5B4FC] text-[#0F0E1A]"
                                    : "border-indigo-300/30"
                                  : isSelected
                                  ? "border-[#004ac6] bg-[#004ac6] text-white"
                                  : "border-slate-300"
                              }`}
                            >
                              {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className={`space-y-3.5 pt-2 border-t animate-fade-in ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
                  <div className="space-y-1.5">
                    <label className={`text-xs font-bold block ${isDark ? "text-[#D1D5DB]" : "text-slate-800"}`}>
                      سياق التمرين أو الموقف <span className="text-rose-400">*</span>
                    </label>
                    <textarea
                      value={exerciseContext}
                      onChange={(e) => setExerciseContext(e.target.value)}
                      placeholder="مثال: حجز غرفة في فندق، مقابلة عمل، أو طلب طعام في مطعم..."
                      rows={3}
                      className={`w-full p-3 border rounded-2xl text-xs sm:text-sm font-normal focus:outline-none focus:ring-2 transition-all resize-none ${
                        isDark
                          ? "bg-[#191724] text-white border-indigo-300/20 placeholder:text-[#736F88] focus:ring-[#A5B4FC]/20 focus:border-[#A5B4FC]"
                          : "bg-slate-50 focus:bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:ring-blue-500/20 focus:border-[#004ac6]"
                      }`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className={`text-xs font-bold block ${isDark ? "text-[#D1D5DB]" : "text-slate-800"}`}>
                      شروط أو تفاصيل إضافية (اختياري)
                    </label>
                    <textarea
                      value={exerciseVariables}
                      onChange={(e) => setExerciseVariables(e.target.value)}
                      placeholder="مثال: التحدث بصيغة رسمية، التركيز على أفعال الماضي..."
                      rows={2.5}
                      className={`w-full p-3 border rounded-2xl text-xs sm:text-sm font-normal focus:outline-none focus:ring-2 transition-all resize-none ${
                        isDark
                          ? "bg-[#191724] text-white border-indigo-300/20 placeholder:text-[#736F88] focus:ring-[#A5B4FC]/20 focus:border-[#A5B4FC]"
                          : "bg-slate-50 focus:bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:ring-blue-500/20 focus:border-[#004ac6]"
                      }`}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className={`pt-3 border-t shrink-0 flex items-center gap-2 ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
              <button
                type="button"
                disabled={selectedChatType === "exercise" && !exerciseContext.trim()}
                onClick={() => {
                  if (selectedChatType === "exercise") {
                    if (!exerciseContext.trim()) return;
                    setShowNewChatModal(false);
                    handleGenerateExercisePersonas(exerciseContext, exerciseVariables);
                  } else {
                    const personaIdToUse = selectedPersonaForNewChat || activePersonaId || personas[0]?.id;
                    handleCreateNewSession(targetLanguage, undefined, personaIdToUse, "free");
                    setShowNewChatModal(false);
                  }
                }}
                className={`flex-1 py-3 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98 disabled:cursor-not-allowed ${
                  isDark
                    ? `${dt.buttonAccent.primaryBtnClass} disabled:bg-[#242133] disabled:text-[#666280]`
                    : "bg-[#004ac6] hover:bg-[#003ea6] disabled:bg-slate-200 disabled:text-slate-400 text-white"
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
                  isDark
                    ? "bg-[#1E1B2E] hover:bg-[#222030] text-[#D1D5DB] border border-indigo-300/15"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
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
            isDark ? "bg-black/75" : "bg-slate-900/70"
          }`}
          dir="rtl"
        >
          <div
            className={`w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] border animate-slide-up sm:animate-scale-up ${
              isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-100 text-slate-900"
            }`}
          >
            {/* Modal Header */}
            <div
              className={`p-4 sm:p-5 border-b flex items-center justify-between gap-3 shrink-0 ${
                isDark ? "bg-[#111019] border-indigo-300/15 text-white" : "bg-white border-slate-100 text-slate-900"
              }`}
            >
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDark ? "bg-[#1E1B2E] text-[#A5B4FC]" : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
                    <span>شخصيات سيناريو التمرين</span>
                  </h3>
                  <p className={`text-xs font-normal ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                    {isGeneratingExercisePersonas
                      ? "جاري تحليل السيناريو وتوليد الشخصيات المناسبة..."
                      : generatedExerciseData?.exerciseTitle || "شخصيات المحاكاة الخاصة بهذا التمرين"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowExercisePersonasPreviewModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark ? "text-[#A4A1B8] hover:text-white hover:bg-[#222030]" : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-4 sm:p-6 flex-1 overflow-y-auto space-y-4 custom-scrollbar">
              {/* Warnings / Error Banner & Model Switcher Suggestion */}
              {!isGeneratingExercisePersonas && (personaGenWarnings.length > 0 || personaGenError) && (
                <div
                  className={`border rounded-2xl p-3.5 sm:p-4 space-y-3 text-xs animate-fade-in ${
                    isDark ? "bg-[#191724] border-[#FCD34D]/35" : "bg-amber-50/70 border-amber-200"
                  }`}
                >
                  <div className={`flex items-center gap-2 font-bold text-xs sm:text-sm ${isDark ? "text-[#FCD34D]" : "text-amber-950"}`}>
                    <AlertTriangle className={`w-4 h-4 shrink-0 ${isDark ? "text-[#FCD34D]" : "text-amber-600"}`} />
                    <span>تنبيه من نموذج التحليل ({getFriendlyModelName(personaGenUsedModel || buttonModels.exerciseAnalysis || "gemini-3.6-flash")}):</span>
                  </div>

                  <div
                    className={`space-y-1 p-2.5 rounded-xl border font-normal leading-relaxed ${
                      isDark ? "bg-[#100E18] border-[#FCD34D]/25 text-[#F3F4F6]" : "bg-white border-amber-200 text-amber-900"
                    }`}
                  >
                    {personaGenWarnings.map((w, idx) => (
                      <p key={idx} className="flex items-start gap-1.5">
                        <span className={`font-bold ${isDark ? "text-[#FCD34D]" : "text-amber-500"}`}>•</span>
                        <span>{w}</span>
                      </p>
                    ))}
                  </div>

                  {/* Model Switch Suggestion Dropdown */}
                  <div className={`pt-2 border-t space-y-2 ${isDark ? "border-[#FCD34D]/20" : "border-amber-200/80"}`}>
                    <div className={`font-bold text-xs ${isDark ? "text-[#FCD34D]" : "text-amber-950"}`}>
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
                          isDark
                            ? "bg-[#100E18] text-white border-[#FCD34D]/35 focus:border-[#A5B4FC]"
                            : "bg-white text-slate-900 border-amber-300 focus:border-[#004ac6]"
                        }`}
                      >
                        {ALL_AVAILABLE_MODELS.map((m) => (
                          <option key={m.key} value={m.key}>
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
                    <div
                      className={`w-16 h-16 rounded-full border-4 animate-spin flex items-center justify-center ${
                        isDark ? "border-[#2C2840] border-t-[#A5B4FC]" : "border-blue-100 border-t-[#004ac6]"
                      }`}
                    ></div>
                    <Sparkles className={`w-6 h-6 absolute inset-0 m-auto animate-pulse ${isDark ? "text-[#FCD34D]" : "text-[#004ac6]"}`} />
                  </div>
                  <div className="space-y-1">
                    <h4 className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-800"}`}>جاري إنشاء الشخصيات والسيناريو...</h4>
                    <p className={`text-xs font-normal max-w-xs ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                      يتم تحليل سياق التمرين وصياغة الأدوار والخطوات
                    </p>
                  </div>
                </div>
              ) : generatedExerciseData ? (
                /* Personas Preview Content */
                <div className="space-y-4 animate-fade-in">
                  {/* User Role Banner */}
                  <div
                    className={`border rounded-2xl p-4 space-y-1 ${
                      isDark ? "bg-[#191724] border-[#FCD34D]/30" : "bg-blue-50/50 border-blue-200"
                    }`}
                  >
                    <div className={`flex items-center gap-2 font-bold text-xs ${isDark ? "text-[#FCD34D]" : "text-slate-900"}`}>
                      <UserCheck className={`w-4 h-4 ${isDark ? "text-[#FCD34D]" : "text-[#004ac6]"}`} />
                      <span>دورك في التمرين:</span>
                    </div>
                    <p className={`text-xs font-normal leading-relaxed ${isDark ? "text-[#F3F4F6]" : "text-slate-700"}`}>
                      {generatedExerciseData.userRole}
                    </p>
                  </div>

                  {/* Generated Personas Section */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? "text-white" : "text-slate-800"}`}>
                        <Users className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                        <span>الشخصيات المشاركة ({generatedExerciseData.personas.length})</span>
                      </label>
                      <span
                        className={`text-xs font-medium px-2 py-0.5 rounded-md ${
                          isDark ? "text-[#A4A1B8] bg-[#1E1B2E]" : "text-slate-500 bg-slate-100"
                        }`}
                      >
                        خاصة بهذا التمرين
                      </span>
                    </div>

                    <div className="space-y-3">
                      {generatedExerciseData.personas.map((persona, index) => (
                        <div
                          key={persona.id || index}
                          className={`border rounded-2xl p-4 space-y-2.5 ${
                            isDark ? "bg-[#191724] border-indigo-300/15" : "bg-white border-slate-200"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <PersonaAvatarDisplay avatar={persona.avatar} name={persona.name} sizeClass="w-12 h-12 text-2xl" isDark={isDark} />
                            <div>
                              <h4 className={`font-bold text-sm flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
                                <span>{persona.name}</span>
                                <span
                                  className={`text-xs font-medium px-2 py-0.5 rounded-full tabular-nums ${
                                    isDark ? "bg-[#100E18] text-[#A5B4FC]" : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  #{index + 1}
                                </span>
                              </h4>
                              <div className={`text-xs font-medium mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
                                {persona.job}
                              </div>
                            </div>
                          </div>

                          <div className={`pt-2 border-t space-y-1 text-xs ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
                            {persona.roleDescriptionAr && (
                              <p className={`font-normal leading-relaxed ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
                                <span className={`font-semibold ${isDark ? "text-white" : "text-slate-900"}`}>طريقة التفاعل:</span> {persona.roleDescriptionAr}
                              </p>
                            )}
                            {persona.toneStyle && (
                              <p className={`font-normal text-xs ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                                <span className={`font-semibold ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>النبرة والأسلوب:</span> {persona.toneStyle}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Generated Interactive Checklist Steps Preview */}
                  {generatedExerciseData.checklist && generatedExerciseData.checklist.length > 0 && (
                    <div className={`space-y-2 pt-2 border-t ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
                      <div className="flex items-center justify-between">
                        <label className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? "text-white" : "text-slate-800"}`}>
                          <CheckSquare className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                          <span>خطوات وأهداف التمرين ({generatedExerciseData.checklist.length})</span>
                        </label>
                      </div>

                      <div className="space-y-1.5">
                        {generatedExerciseData.checklist.map((step, sIdx) => (
                          <div
                            key={step.id || sIdx}
                            className={`p-2.5 border rounded-xl flex items-start gap-2.5 text-xs ${
                              isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                            }`}
                          >
                            <span
                              className={`w-5 h-5 rounded-lg border font-bold text-xs flex items-center justify-center shrink-0 tabular-nums ${
                                isDark ? "bg-[#100E18] border-indigo-300/20 text-[#FCD34D]" : "bg-white border-slate-200 text-slate-700"
                              }`}
                            >
                              {sIdx + 1}
                            </span>
                            <div className="space-y-0.5 min-w-0">
                              {step.speakerName && (() => {
                                const info = resolveSpeakerInfo(step.speakerName, generatedExerciseData.personas);
                                if (!info) return <span className={`font-bold block ${isDark ? "text-white" : "text-slate-900"}`}>{step.speakerName}:</span>;
                                return (
                                  <div
                                    className={`inline-flex items-center gap-1.5 border px-2 py-0.5 rounded-lg text-xs font-semibold mb-1 ${
                                      isDark ? "bg-[#100E18] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-200 text-slate-800"
                                    }`}
                                  >
                                    <PersonaAvatarDisplay avatar={info.avatar} name={info.name} sizeClass="w-4 h-4 text-xs" isDark={isDark} />
                                    <span>{info.name}</span>
                                  </div>
                                );
                              })()}
                              <span className={`font-normal leading-relaxed block ${isDark ? "text-[#D1D5DB]" : "text-slate-600"}`}>
                                {step.objective}
                              </span>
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
              <div className={`p-4 border-t shrink-0 flex items-center gap-2 ${isDark ? "bg-[#111019] border-indigo-300/15" : "bg-slate-50 border-slate-100"}`}>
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
                    isDark ? dt.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>بدء التفاعل والسيناريو</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleGenerateExercisePersonas(exerciseContext, exerciseVariables)}
                  className={`px-3.5 py-3 border font-bold text-xs rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
                    isDark
                      ? "bg-[#1E1B2E] border-indigo-300/20 hover:bg-[#222030] text-[#D1D5DB]"
                      : "bg-white border-slate-200 hover:bg-slate-100 text-slate-700"
                  }`}
                  title="إعادة توليد شخصيات وسيناريو تمرين جديد"
                >
                  <RotateCcw className={`w-3.5 h-3.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`} />
                  <span>إعادة التوليد</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 5. CHAT & VOICE SETTINGS MODAL */}
      {showSettingsModal && (
        <div className={`fixed inset-0 z-50 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in ${
          isDark ? "bg-black/75" : "bg-slate-900/60"
        }`} dir="rtl">
          <div className={`w-full max-w-lg rounded-3xl shadow-2xl border overflow-hidden space-y-0 flex flex-col max-h-[calc(var(--app-vh)*90)] ${
            isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-100 text-slate-900"
          }`}>
            {/* Modal Header */}
            <div className={`px-6 py-4 border-b flex items-center justify-between shrink-0 ${
              isDark ? "bg-[#111019] border-indigo-300/15 text-white" : "bg-white border-slate-100 text-slate-900"
            }`}>
              <div className="flex items-center gap-2.5">
                <div className={`w-9 h-9 rounded-2xl flex items-center justify-center ${
                  isDark ? "bg-[#1E1B2E] text-[#A5B4FC] border border-indigo-300/20" : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Sliders className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>إعدادات المحادثة والصوت</h3>
                  <p className={`text-xs font-medium ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>تخصيص نموذج الذكاء الاصطناعي وصوت النطق</p>
                </div>
              </div>
              <button
                onClick={() => setShowSettingsModal(false)}
                className={`p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark
                    ? "text-[#A4A1B8] hover:text-white hover:bg-[#1E1B2E]"
                    : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                }`}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1 custom-scrollbar">
              {/* Section 1: AI Model Selection */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Bot className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                  <h4 className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-900"}`}>اختيار نموذج الذكاء الاصطناعي الافتراضي</h4>
                </div>

                {/* Group A: High Capacity Models */}
                <div className="space-y-2">
                  <span className={`font-semibold text-xs block px-1 ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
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
                              ? isDark
                                ? "bg-[#222030] border-[#A5B4FC]/60 text-white"
                                : "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20 text-slate-900"
                              : isDark
                              ? "bg-[#191724] hover:bg-[#222030] border-indigo-300/15 text-[#D1D5DB]"
                              : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isSelected
                                ? isDark
                                  ? "border-[#A5B4FC] bg-[#A5B4FC]"
                                  : "border-[#004ac6] bg-[#004ac6]"
                                : isDark
                                ? "border-indigo-300/30 bg-[#100E18]"
                                : "border-slate-300 bg-white"
                            }`}>
                              {isSelected && <Check className={`w-3 h-3 stroke-[3] ${isDark ? "text-[#0F0E1A]" : "text-white"}`} />}
                            </div>
                            <div>
                              <div className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-900"}`}>{m.name}</div>
                              <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>{m.desc}</div>
                            </div>
                          </div>
                          <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                            isSelected
                              ? isDark
                                ? "bg-[#A5B4FC] text-[#0F0E1A] border-[#A5B4FC]"
                                : "bg-[#004ac6] text-white border-[#004ac6]"
                              : isDark
                              ? "bg-[#100E18] text-[#A4A1B8] border-indigo-300/20"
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
                  <span className={`font-semibold text-xs block px-1 ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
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
                              ? isDark
                                ? "bg-[#222030] border-[#A5B4FC]/60 text-white"
                                : "bg-blue-50/70 border-[#004ac6] ring-1 ring-blue-500/20 text-slate-900"
                              : isDark
                              ? "bg-[#191724] hover:bg-[#222030] border-indigo-300/15 text-[#D1D5DB]"
                              : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700"
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                              isSelected
                                ? isDark
                                  ? "border-[#A5B4FC] bg-[#A5B4FC]"
                                  : "border-[#004ac6] bg-[#004ac6]"
                                : isDark
                                ? "border-indigo-300/30 bg-[#100E18]"
                                : "border-slate-300 bg-white"
                            }`}>
                              {isSelected && <Check className={`w-3 h-3 stroke-[3] ${isDark ? "text-[#0F0E1A]" : "text-white"}`} />}
                            </div>
                            <div>
                              <div className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-900"}`}>{m.name}</div>
                              <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>{m.desc}</div>
                            </div>
                          </div>
                          <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 ${
                            isSelected
                              ? isDark
                                ? "bg-[#A5B4FC] text-[#0F0E1A] border-[#A5B4FC]"
                                : "bg-[#004ac6] text-white border-[#004ac6]"
                              : isDark
                              ? "bg-[#100E18] text-[#A4A1B8] border-indigo-300/20"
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

              <hr className={isDark ? "border-indigo-300/15" : "border-slate-100"} />

              {/* Section 2: Voice & TTS Settings */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <Volume2 className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                  <h4 className={`font-extrabold text-xs uppercase tracking-wider ${isDark ? "text-white" : "text-slate-900"}`}>إعدادات الصوت ونطق النصوص</h4>
                </div>

                {/* Voice Model Selector */}
                <div className="space-y-1.5">
                  <label className={`text-xs font-bold block ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>قارئ الصوت (Voice Speaker Model):</label>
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
                      className={`w-full appearance-none font-bold text-xs p-3 pl-8 rounded-2xl border focus:outline-none focus:ring-2 cursor-pointer transition-all ${
                        isDark
                          ? "bg-[#100E18] hover:bg-[#191724] text-white border-indigo-300/20 focus:ring-[#A5B4FC]/30"
                          : "bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200 focus:ring-[#004ac6]/30"
                      }`}
                    >
                      <option value="">تلقائي (صوت النظام الافتراضي للغة)</option>

                      <optgroup label="⚡ خدمات النطق المباشرة">
                        <option value="google">⚡ Google Translate TTS (خدمة سريعة لسيرفرات جوجل)</option>
                        <option value="webspeech">🌐 Web Speech API (نطق المتصفح المباشر)</option>
                      </optgroup>

                      <optgroup label={`🧠 نماذج Piper العصبية المتاحة (${currentLangObj.flag} ${currentLangObj.label})`}>
                        {getModelsForTargetLanguage(currentLangObj.code).map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.flag} {m.name} {m.isInstalled ? "💾 (منزّل أوفلاين)" : "☁️ (متاح أونلاين)"}
                          </option>
                        ))}
                      </optgroup>

                      <optgroup label={`🎙️ أصوات المتصفح (${currentLangObj.label})`}>
                        {availableVoices
                          .filter((v) =>
                            v.lang.toLowerCase().includes(currentLangObj.iso.split("-")[0].toLowerCase())
                          )
                          .map((v) => (
                            <option key={v.voiceURI} value={v.voiceURI}>
                              🗣️ {v.name} ({v.lang})
                            </option>
                          ))}
                      </optgroup>
                    </select>
                    <ChevronDown className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                      isDark ? "text-[#A4A1B8]" : "text-slate-400"
                    }`} />
                  </div>
                </div>

                {/* Speech Speed Rate */}
                <div className="space-y-2">
                  <label className={`text-xs font-bold block ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>سرعة النطق:</label>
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
                            ? isDark
                              ? "bg-[#A5B4FC] text-[#0F0E1A] border-[#A5B4FC]"
                              : "bg-[#004ac6] text-white border-[#004ac6] shadow-2xs"
                            : isDark
                            ? "bg-[#100E18] hover:bg-[#222030] text-[#D1D5DB] border-indigo-300/20"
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
                  isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                }`}>
                  <div>
                    <div className={`font-bold text-xs flex items-center gap-1.5 ${isDark ? "text-white" : "text-slate-900"}`}>
                      <Volume2 className={`w-4 h-4 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                      <span>نطق رد الشخصية تلقائياً</span>
                    </div>
                    <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                      عند التفعيل، يتم نطق ردود الشخصيات تلقائياً فور وصولها
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAutoSpeak(!autoSpeak)}
                    className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                      autoSpeak
                        ? isDark ? "bg-emerald-400" : "bg-emerald-600"
                        : isDark ? "bg-[#2C2840]" : "bg-slate-300"
                    }`}
                  >
                    <span className={`w-5 h-5 bg-white rounded-full absolute top-0.5 transition-transform shadow-sm ${
                      autoSpeak ? "right-6" : "right-0.5"
                    }`} />
                  </button>
                </div>

                {/* Auto-Slide Carousel Images Setting */}
                <div className={`p-3.5 rounded-2xl border space-y-2 ${
                  isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                }`}>
                  <div>
                    <div className={`font-bold text-xs flex items-center gap-1.5 ${isDark ? "text-white" : "text-slate-900"}`}>
                      <Image className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                      <span>تقليب الصور التلقائي</span>
                    </div>
                    <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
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
                            ? isDark
                              ? "bg-[#A5B4FC] text-[#0F0E1A] border-[#A5B4FC]"
                              : "bg-[#004ac6] text-white border-[#004ac6]"
                            : isDark
                            ? "bg-[#100E18] hover:bg-[#222030] text-[#D1D5DB] border-indigo-300/20"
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
                  isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                }`}>
                  <div>
                    <div className={`font-bold text-xs flex items-center gap-1.5 ${isDark ? "text-white" : "text-slate-900"}`}>
                      <Sparkles className={`w-4 h-4 ${isDark ? "text-[#FCD34D]" : "text-[#004ac6]"}`} />
                      <span>تصحيح النص ضمن رد الشخصية</span>
                    </div>
                    <div className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                      إظهار زر عرض التصحيح اللغوي أسفل رسائلك أثناء الحوار
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEnablePersonaCorrection(!enablePersonaCorrection)}
                    className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${
                      enablePersonaCorrection
                        ? isDark ? "bg-[#A5B4FC]" : "bg-[#004ac6]"
                        : isDark ? "bg-[#2C2840]" : "bg-slate-300"
                    }`}
                  >
                    <span className={`w-5 h-5 rounded-full absolute top-0.5 transition-transform shadow-sm ${
                      isDark && enablePersonaCorrection ? "bg-[#0F0E1A]" : "bg-white"
                    } ${
                      enablePersonaCorrection ? "right-6" : "right-0.5"
                    }`} />
                  </button>
                </div>

                {/* Test Voice Button */}
                <button
                  type="button"
                  onClick={() => {
                    const sampleTexts: Record<string, string> = {
                      German: "Hallo! Das ist ein Hörtest für die Sprachausgabe.",
                      English: "Hello! This is a voice synthesis test.",
                      French: "Bonjour! Ceci est un test de synthèse vocale.",
                      Spanish: "¡Hola! Esta es una prueba de síntesis de voz.",
                      Arabic: "مرحباً! هذا اختبار لصوت ونطق الذكاء الاصطناعي."
                    };
                    const sample = sampleTexts[currentLangObj.code] || "Hallo! Das ist ein Test.";
                    handleSpeakText(sample, currentLangObj.code);
                  }}
                  className={`w-full py-2.5 font-bold text-xs rounded-xl flex items-center justify-center gap-2 border transition-all cursor-pointer ${
                    isDark
                      ? "bg-[#1E1B2E] hover:bg-[#27233B] text-white border-indigo-300/20"
                      : "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200"
                  }`}
                >
                  <Volume2 className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                  <span>تجربة الصوت الآن ({currentLangObj.label})</span>
                </button>
              </div>
            </div>

            {/* Modal Footer */}
            <div className={`p-4 border-t flex justify-end shrink-0 ${
              isDark ? "bg-[#111019] border-indigo-300/15" : "bg-slate-50 border-slate-200/80"
            }`}>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className={`px-6 py-2.5 font-bold text-xs rounded-xl transition-all cursor-pointer ${
                  isDark ? dt.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
                }`}
              >
                حفظ وإغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. PERSONA SELECTION & CUSTOM PERSONA MODAL */}
      {showPersonaModal && (
        <div className={`fixed inset-0 z-50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
          isDark ? "bg-black/80" : "bg-slate-950/75"
        }`} dir="rtl">
          <div className={`max-w-2xl w-full rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*92)] sm:max-h-[calc(var(--app-vh)*88)] border ${
            isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-100 text-slate-900"
          }`}>
            {/* Modal Header */}
            <div className={`p-4 sm:p-5 border-b flex items-center justify-between shrink-0 ${
              isDark ? "bg-[#111019] border-indigo-300/15 text-white" : "bg-white border-slate-100 text-slate-900"
            }`}>
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  isDark ? "bg-[#1E1B2E] text-[#A5B4FC] border border-indigo-300/20" : "bg-blue-50 text-[#004ac6]"
                }`}>
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`font-bold text-base sm:text-lg tracking-tight leading-tight ${isDark ? "text-white" : "text-slate-900"}`}>إعداد واختيار شخصيات المحادثة</h3>
                  <p className={`text-xs font-medium mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>اختر شخصية تفاعلية للتحاور معها أو أنشئ شخصية مخصصة</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setShowPersonaModal(false);
                  setEditingPersona(null);
                  setIsNewPersona(false);
                }}
                className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                  isDark
                    ? "hover:bg-[#1E1B2E] text-[#A4A1B8] hover:text-white"
                    : "hover:bg-slate-100 text-slate-400 hover:text-slate-600"
                }`}
                title="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Navigation Tabs Bar */}
            <div className={`flex items-center border-b px-3 pt-2 shrink-0 gap-2 ${
              isDark ? "border-indigo-300/15 bg-[#111019]" : "border-slate-200 bg-slate-50"
            }`}>
              <button
                type="button"
                onClick={() => {
                  setEditingPersona(null);
                  setIsNewPersona(false);
                }}
                className={`flex-1 py-2.5 px-3 text-xs sm:text-sm font-bold rounded-t-xl transition-all border-b-2 flex items-center justify-center gap-1.5 cursor-pointer ${
                  !editingPersona
                    ? isDark
                      ? "bg-[#15131F] text-[#A5B4FC] border-[#A5B4FC]"
                      : "bg-white text-[#004ac6] border-[#004ac6]"
                    : isDark
                    ? "text-[#A4A1B8] hover:text-white border-transparent hover:bg-[#191724]"
                    : "text-slate-600 hover:text-slate-900 border-transparent hover:bg-slate-100/80"
                }`}
              >
                <span>قائمة الشخصيات المتاحة</span>
                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border tabular-nums ${
                  isDark
                    ? "bg-[#1E1B2E] text-[#D1D5DB] border-indigo-300/20"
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
                    ? isDark
                      ? "bg-[#15131F] text-[#A5B4FC] border-[#A5B4FC]"
                      : "bg-white text-[#004ac6] border-[#004ac6]"
                    : isDark
                    ? "text-[#A4A1B8] hover:text-white border-transparent hover:bg-[#191724]"
                    : "text-slate-600 hover:text-slate-900 border-transparent hover:bg-slate-100/80"
                }`}
              >
                <Plus className={`w-4 h-4 shrink-0 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                <span>{editingPersona ? (isNewPersona ? "إضافة شخصية جديدة" : "تعديل الشخصية") : "إضافة شخصية جديدة"}</span>
              </button>
            </div>

            {/* Modal Content Scroll Area */}
            <div className={`p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 custom-scrollbar ${
              isDark ? "bg-[#15131F]" : "bg-slate-50/50"
            }`}>
              {/* VIEW 1: PERSONA EDITOR FORM */}
              {editingPersona ? (
                <div className={`p-4 sm:p-5 rounded-2xl border space-y-4 ${
                  isDark ? "bg-[#191724] border-indigo-300/15" : "bg-white border-slate-200"
                }`}>
                  <div className={`flex items-center justify-between pb-3 border-b ${
                    isDark ? "border-indigo-300/15" : "border-slate-100"
                  }`}>
                    <h4 className={`font-bold text-sm sm:text-base flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
                      <Sparkles className={`w-4 h-4 ${isDark ? "text-[#FCD34D]" : "text-[#004ac6]"}`} />
                      <span>{isNewPersona ? "إنشاء وتخصيص شخصية جديدة" : `تعديل مواصفات: ${editingPersona.name}`}</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPersona(null);
                        setIsNewPersona(false);
                      }}
                      className={`text-xs font-semibold px-3 py-1.5 rounded-xl transition-colors cursor-pointer ${
                        isDark
                          ? "text-[#D1D5DB] hover:text-white bg-[#1E1B2E] hover:bg-[#27233B] border border-indigo-300/20"
                          : "text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200"
                      }`}
                    >
                      العودة للقائمة
                    </button>
                  </div>

                  {/* AI PERSONA GENERATOR WIDGET */}
                  <div className={`p-4 rounded-2xl border space-y-3 ${
                    isDark
                      ? "bg-[#14121F] text-[#F3F4F6] border-[#A5B4FC]/30"
                      : "bg-blue-50/60 text-slate-900 border-blue-200"
                  }`}>
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center border shrink-0 ${
                        isDark
                          ? "bg-[#1E1B2E] border-indigo-300/20 text-[#A5B4FC]"
                          : "bg-white border-blue-200 text-[#004ac6]"
                      }`}>
                        <Bot className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h5 className={`font-bold text-sm ${isDark ? "text-white" : "text-slate-900"}`}>
                            مساعد توليد الشخصيات بالذكاء الاصطناعي
                          </h5>
                          <span className={`text-xs font-medium border px-2 py-0.5 rounded-full ${
                            isDark
                              ? "bg-[#100E18] text-[#A4A1B8] border-indigo-300/20"
                              : "bg-white text-slate-600 border-slate-200"
                          }`}>
                            {getFriendlyModelName(buttonModels?.persona || selectedModel)}
                          </span>
                        </div>
                        <p className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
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
                        className={`flex-1 font-normal text-xs sm:text-sm p-3 rounded-xl border focus:outline-none focus:ring-2 ${
                          isDark
                            ? "bg-[#100E18] text-white placeholder:text-[#736F88] border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                            : "bg-white text-slate-900 placeholder:text-slate-400 border-slate-300 focus:border-[#004ac6] focus:ring-blue-500/20"
                        }`}
                      />
                      <button
                        type="button"
                        onClick={handleGeneratePersonaAI}
                        disabled={isGeneratingAiPersona || !aiPersonaPrompt.trim()}
                        className={`px-4 py-3 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-1.5 shrink-0 disabled:cursor-not-allowed ${
                          isDark
                            ? `${dt.buttonAccent.primaryBtnClass} disabled:bg-[#242133] disabled:text-[#666280]`
                            : "bg-[#004ac6] hover:bg-[#003ea6] disabled:bg-slate-200 disabled:text-slate-400 text-white"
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
                      <span className={`text-xs font-semibold ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>أمثلة سريعة:</span>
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
                            isDark
                              ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#D1D5DB] border-indigo-300/20"
                              : "bg-white hover:bg-slate-50 text-slate-700 border-slate-200"
                          }`}
                        >
                          + {promptEx}
                        </button>
                      ))}
                    </div>

                    {aiPersonaError && (
                      <div className={`p-2.5 border rounded-xl text-xs font-semibold ${
                        isDark ? "bg-rose-500/15 border-rose-400/25 text-rose-300" : "bg-rose-50 border-rose-200 text-rose-800"
                      }`}>
                        {aiPersonaError}
                      </div>
                    )}

                    {aiPersonaSuccess && (
                      <div className={`p-3 border rounded-xl text-xs font-semibold flex items-center justify-between gap-2 flex-wrap animate-fade-in ${
                        isDark ? "bg-emerald-500/15 border-emerald-400/25 text-emerald-200" : "bg-emerald-50 border-emerald-200 text-emerald-900"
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
                    isDark ? "bg-[#14121F] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                  }`}>
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <label className={`text-xs font-bold ${isDark ? "text-white" : "text-slate-800"}`}>
                        صورة أو رمز الشخصية:
                      </label>
                      <div className={`flex items-center gap-1 p-1 rounded-xl border text-xs font-semibold ${
                        isDark ? "bg-[#100E18] border-indigo-300/20" : "bg-white border-slate-200"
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
                              ? isDark ? "bg-[#A5B4FC] text-[#0F0E1A]" : "bg-[#004ac6] text-white"
                              : isDark ? "text-[#A4A1B8] hover:text-white" : "text-slate-600 hover:text-slate-900"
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
                              ? isDark ? "bg-[#A5B4FC] text-[#0F0E1A]" : "bg-[#004ac6] text-white shadow-2xs"
                              : isDark ? "text-[#A4A1B8] hover:text-white" : "text-slate-600 hover:text-slate-900"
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
                              ? isDark ? "bg-[#A5B4FC] text-[#0F0E1A]" : "bg-[#004ac6] text-white shadow-2xs"
                              : isDark ? "text-[#A4A1B8] hover:text-white" : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          <span>🎭 إيموجي</span>
                        </button>
                      </div>
                    </div>

                    {/* Current Avatar Live Preview Badge */}
                    <div className={`flex items-center gap-3 p-2.5 rounded-xl border ${
                      isDark ? "bg-[#100E18] border-indigo-300/15" : "bg-white border-slate-200/90 shadow-2xs"
                    }`}>
                      <span className={`text-xs font-extrabold shrink-0 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>المعاينة الحالية:</span>
                      <PersonaAvatarDisplay avatar={editingPersona.avatar} name={editingPersona.name} sizeClass="w-10 h-10 text-xl" isDark={isDark} />
                      <div className="text-xs">
                        <span className={`font-bold ${isDark ? "text-white" : "text-slate-900"}`}>{editingPersona.name || "اسم الشخصية"}</span>
                        {editingPersona.avatar?.startsWith("http") ? (
                          <span className={`block text-[10px] font-bold ${isDark ? "text-emerald-400" : "text-emerald-600"}`}>صورة بورتريه حقيقية 🖼️</span>
                        ) : (
                          <span className={`block text-[10px] font-bold ${isDark ? "text-[#A5B4FC]" : "text-purple-600"}`}>أيقونة تعبيرية 🎭</span>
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
                              className={`w-full font-bold text-xs p-2.5 pr-8 rounded-xl border focus:outline-none focus:ring-2 ${
                                isDark
                                  ? "bg-[#100E18] text-white placeholder:text-[#736F88] border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                                  : "bg-white text-slate-900 border-slate-300 focus:ring-purple-500/30"
                              }`}
                            />
                            <Search className={`w-4 h-4 absolute right-2.5 top-3 ${isDark ? "text-[#736F88]" : "text-slate-400"}`} />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSearchDdgImages()}
                            disabled={ddgLoading}
                            className={`px-4 py-2.5 font-extrabold text-xs rounded-xl shadow-xs transition-colors cursor-pointer flex items-center gap-1.5 shrink-0 ${
                              isDark ? dt.buttonAccent.primaryBtnClass : "bg-purple-700 hover:bg-purple-800 text-white"
                            }`}
                          >
                            {ddgLoading ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Search className="w-4 h-4" />
                            )}
                            <span>بحث DuckDuckGo</span>
                          </button>
                        </div>

                        {/* Quick preset query chips */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[10px] font-bold ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>مقترحات سريعة:</span>
                          {["female teacher portrait", "male doctor portrait", "barista woman", "tour guide portrait", "young student portrait"].map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => {
                                setDdgSearchQuery(q);
                                handleSearchDdgImages(q);
                              }}
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border cursor-pointer transition-colors ${
                                isDark
                                  ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#A5B4FC] border-indigo-300/20"
                                  : "bg-white hover:bg-purple-100 text-purple-900 border-purple-200"
                              }`}
                            >
                              + {q}
                            </button>
                          ))}
                        </div>

                        {/* Image Results Grid */}
                        {ddgLoading ? (
                          <div className={`p-8 text-center rounded-xl border space-y-2 ${
                            isDark ? "bg-[#100E18] border-indigo-300/15" : "bg-white border-slate-200"
                          }`}>
                            <Loader2 className={`w-6 h-6 animate-spin mx-auto ${isDark ? "text-[#A5B4FC]" : "text-purple-600"}`} />
                            <p className={`text-xs font-bold ${isDark ? "text-[#D1D5DB]" : "text-purple-900"}`}>جاري جلب صور البورتريه عبر محرك DuckDuckGo...</p>
                          </div>
                        ) : ddgResults.length > 0 ? (
                          <div className={`grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-48 overflow-y-auto p-1.5 rounded-xl border custom-scrollbar ${
                            isDark ? "bg-[#100E18] border-indigo-300/15" : "bg-white border-slate-200"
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
                                      ? isDark
                                        ? "border-[#A5B4FC] ring-2 ring-[#A5B4FC]/40 scale-95"
                                        : "border-purple-600 ring-2 ring-purple-500/40 scale-95"
                                      : isDark
                                      ? "border-indigo-300/15 hover:border-[#A5B4FC]/60 hover:scale-102"
                                      : "border-slate-200 hover:border-purple-400 hover:scale-102"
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
                                    <div className="absolute inset-0 bg-indigo-950/50 flex items-center justify-center">
                                      <CheckCircle2 className="w-6 h-6 text-white drop-shadow-md" />
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        ) : (
                          <div className={`p-4 text-center rounded-xl border text-xs font-bold ${
                            isDark ? "bg-[#100E18] border-indigo-300/15 text-[#A4A1B8]" : "bg-white border-slate-200 text-slate-500"
                          }`}>
                            انقر على "بحث DuckDuckGo" لعرض واستعراض صور شخصية حقيقية 🔍
                          </div>
                        )}
                      </div>
                    )}

                    {/* TAB 2: DIRECT IMAGE URL */}
                    {avatarTab === "link" && (
                      <div className="space-y-2 animate-fade-in pt-1">
                        <label className={`block text-xs font-bold ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>أدخل رابط الصورة المباشر (Direct Image URL):</label>
                        <input
                          type="url"
                          value={editingPersona.avatar?.startsWith("http") ? editingPersona.avatar : ""}
                          onChange={(e) => setEditingPersona({ ...editingPersona, avatar: e.target.value })}
                          placeholder="مثال: https://images.unsplash.com/photo-1534528741775-53994a69daeb..."
                          className={`w-full font-bold text-xs p-3 rounded-xl border focus:outline-none focus:ring-2 ${
                            isDark
                              ? "bg-[#100E18] text-white placeholder:text-[#736F88] border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                              : "bg-white text-slate-900 border-slate-300 focus:ring-purple-500/30"
                          }`}
                        />
                        <p className={`text-[10px] font-medium ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                          يمكنك إدخال أي رابط صورة من الإنترنت (Unsplash, Google Images, إلخ) وسيتم اعتمادها كصورة شخصية حقيقية!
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
                                  ? isDark
                                    ? "bg-[#222030] border-[#A5B4FC] ring-2 ring-[#A5B4FC]/30 scale-105"
                                    : "bg-purple-100 border-purple-500 ring-2 ring-purple-500/30 scale-105"
                                  : isDark
                                  ? "bg-[#100E18] hover:bg-[#222030] border-indigo-300/15"
                                  : "bg-white hover:bg-purple-50 border-slate-200"
                              }`}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <span className={`text-xs font-bold shrink-0 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>أو اكتب رمز إيموجي مخصص:</span>
                          <input
                            type="text"
                            value={editingPersona.avatar || ""}
                            onChange={(e) => setEditingPersona({ ...editingPersona, avatar: e.target.value })}
                            placeholder="مثال: 👩‍🚀"
                            className={`w-24 font-black text-center text-lg p-2 rounded-xl border focus:outline-none focus:ring-2 ${
                              isDark
                                ? "bg-[#100E18] text-white border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                                : "bg-white text-slate-900 border-slate-300 focus:ring-purple-500/30"
                            }`}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                    <div>
                      <label className={`block text-xs font-bold mb-1 ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>اسم الشخصية <span className="text-rose-500">*</span>:</label>
                      <input
                        type="text"
                        value={safeStr(editingPersona.name)}
                        onChange={(e) => setEditingPersona({ ...editingPersona, name: e.target.value })}
                        placeholder="مثال: إيلي / Ellie"
                        className={`w-full font-bold text-xs sm:text-sm p-3 rounded-xl border focus:outline-none focus:ring-2 ${
                          isDark
                            ? "bg-[#100E18] text-white placeholder:text-[#736F88] border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                            : "bg-white text-slate-900 border-slate-200 focus:ring-blue-500/20 shadow-2xs"
                        }`}
                      />
                    </div>

                    <div>
                      <label className={`block text-xs font-bold mb-1 ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>المهنة / الوظيفة:</label>
                      <input
                        type="text"
                        value={safeStr(editingPersona.job)}
                        onChange={(e) => setEditingPersona({ ...editingPersona, job: e.target.value })}
                        placeholder="مثال: بائعة في سوبرماركت"
                        className={`w-full font-bold text-xs sm:text-sm p-3 rounded-xl border focus:outline-none focus:ring-2 ${
                          isDark
                            ? "bg-[#100E18] text-white placeholder:text-[#736F88] border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                            : "bg-white text-slate-900 border-slate-200 focus:ring-blue-500/20 shadow-2xs"
                        }`}
                      />
                      <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                        <span className={`text-[10px] font-bold ${isDark ? "text-[#736F88]" : "text-slate-400"}`}>نماذج سريعة:</span>
                        {["بائع سوبرماركت", "مستقبل فنادق", "طبيب عيادة", "مرشد سياحي", "صديق مقرب"].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setEditingPersona({ ...editingPersona, job: preset })}
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border cursor-pointer transition-colors ${
                              isDark
                                ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#A5B4FC] border-indigo-300/20"
                                : "bg-purple-50 hover:bg-purple-100 text-purple-900 border-purple-200"
                            }`}
                          >
                            + {preset}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className={`block text-xs font-bold mb-1 ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>العمر:</label>
                      <input
                        type="text"
                        value={safeStr(editingPersona.age)}
                        onChange={(e) => setEditingPersona({ ...editingPersona, age: e.target.value })}
                        placeholder="مثال: 24 سنة"
                        className={`w-full font-bold text-xs sm:text-sm p-3 rounded-xl border focus:outline-none focus:ring-2 ${
                          isDark
                            ? "bg-[#100E18] text-white placeholder:text-[#736F88] border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                            : "bg-white text-slate-900 border-slate-200 focus:ring-blue-500/20 shadow-2xs"
                        }`}
                      />
                    </div>

                    <div>
                      <label className={`block text-xs font-bold mb-1 ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>الأصل / المدينة والبلد:</label>
                      <input
                        type="text"
                        value={safeStr(editingPersona.origin)}
                        onChange={(e) => setEditingPersona({ ...editingPersona, origin: e.target.value })}
                        placeholder="مثال: برلين، ألمانيا"
                        className={`w-full font-bold text-xs sm:text-sm p-3 rounded-xl border focus:outline-none focus:ring-2 ${
                          isDark
                            ? "bg-[#100E18] text-white placeholder:text-[#736F88] border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                            : "bg-white text-slate-900 border-slate-200 focus:ring-blue-500/20 shadow-2xs"
                        }`}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className={`block text-xs font-bold mb-1 ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>صلة القرابة / العلاقة بالمستخدم (اختياري):</label>
                      <input
                        type="text"
                        value={safeStr(editingPersona.relationship)}
                        onChange={(e) => setEditingPersona({ ...editingPersona, relationship: e.target.value })}
                        placeholder="مثال: اتركه فارغاً إذا لا توجد صلة (طبيب، بائع...) أو اكتب: صديقة ألمانية، جارك في البناية، أختك الصغرى..."
                        className={`w-full font-bold text-xs sm:text-sm p-3 rounded-xl border focus:outline-none focus:ring-2 ${
                          isDark
                            ? "bg-[#100E18] text-white placeholder:text-[#736F88] border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                            : "bg-white text-slate-900 border-slate-200 focus:ring-blue-500/20 shadow-2xs"
                        }`}
                      />
                      <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                        <span className={`text-[10px] font-bold ${isDark ? "text-[#736F88]" : "text-slate-400"}`}>خيارات سريعة:</span>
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
                              isDark
                                ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#FCD34D] border-[#FCD34D]/25"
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
                    <label className={`block text-xs font-bold mb-1 ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>الأسلوب ونبرة الكلام:</label>
                    <input
                      type="text"
                      value={safeStr(editingPersona.toneStyle)}
                      onChange={(e) => setEditingPersona({ ...editingPersona, toneStyle: e.target.value })}
                      placeholder="مثال: عفوية، ودودة، سريعة، لغة يومية عملاتية"
                      className={`w-full font-bold text-xs sm:text-sm p-3 rounded-xl border focus:outline-none focus:ring-2 ${
                        isDark
                          ? "bg-[#100E18] text-white placeholder:text-[#736F88] border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                          : "bg-white text-slate-900 border-slate-200 focus:ring-blue-500/20 shadow-2xs"
                      }`}
                    />
                    <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                      <span className={`text-[10px] font-bold ${isDark ? "text-[#736F88]" : "text-slate-400"}`}>نماذج نبرة:</span>
                      {["ودود ومرح", "رسمي واحترافي", "عفوي وسريع", "مرح وفكاهي"].map((tone) => (
                        <button
                          key={tone}
                          type="button"
                          onClick={() => setEditingPersona({ ...editingPersona, toneStyle: tone })}
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border cursor-pointer transition-colors ${
                            isDark
                              ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#D1D5DB] border-indigo-300/20"
                              : "bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-200"
                          }`}
                        >
                          + {tone}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className={`block text-xs font-bold mb-1 ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>اهتمامات وخلفية موضوعات الشخصية:</label>
                    <textarea
                      rows={2.5}
                      value={safeStr(editingPersona.backgroundTopics)}
                      onChange={(e) => setEditingPersona({ ...editingPersona, backgroundTopics: e.target.value })}
                      placeholder="مثال: تعرف كل منتجات المحل، تحب مساعدة الزبائن، تناقش العروض والمخبوزات الطازجة..."
                      className={`w-full font-medium text-xs sm:text-sm p-3 rounded-xl border resize-none focus:outline-none focus:ring-2 ${
                        isDark
                          ? "bg-[#100E18] text-white placeholder:text-[#736F88] border-indigo-300/20 focus:border-[#A5B4FC] focus:ring-[#A5B4FC]/20"
                          : "bg-white text-slate-900 border-slate-200 focus:ring-blue-500/20 shadow-2xs"
                      }`}
                    />
                  </div>

                  <div className={`flex items-center justify-between gap-3 pt-3 border-t ${
                    isDark ? "border-indigo-300/15" : "border-slate-100"
                  }`}>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPersona(null);
                        setIsNewPersona(false);
                      }}
                      className={`px-4 py-2.5 font-bold text-xs rounded-xl transition-all cursor-pointer ${
                        isDark
                          ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#D1D5DB] border border-indigo-300/20"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                      }`}
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSavePersona(editingPersona)}
                      disabled={!safeStr(editingPersona.name)}
                      className={`px-6 py-2.5 active:scale-95 disabled:cursor-not-allowed font-bold text-xs sm:text-sm rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
                        isDark
                          ? `${dt.buttonAccent.primaryBtnClass} disabled:bg-[#242133] disabled:text-[#666280]`
                          : "bg-[#004ac6] hover:bg-[#003ea6] disabled:bg-slate-200 disabled:text-slate-400 text-white"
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
                    isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-100 border-slate-200"
                  }`}>
                    <span className={`text-xs font-bold ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>اختر إحدى الشخصيات أو أنشئ شخصية جديدة:</span>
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
                          isDark
                            ? "bg-[#1E1B2E] hover:bg-[#27233B] text-white border-indigo-300/20"
                            : "bg-white hover:bg-slate-50 text-slate-800 border-slate-300"
                        }`}
                      >
                        <Sparkles className={`w-3.5 h-3.5 ${isDark ? "text-[#FCD34D]" : "text-[#004ac6]"}`} />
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
                          isDark ? dt.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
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
                      return (
                        <div
                          key={p.id}
                          className={`p-4 rounded-2xl border transition-all flex flex-col justify-between gap-3 relative ${
                            isActive
                              ? isDark
                                ? "bg-[#222030] border-[#A5B4FC]/60"
                                : "bg-blue-50/50 border-[#004ac6] ring-1 ring-blue-500/20"
                              : isDark
                              ? "bg-[#191724] hover:bg-[#222030] border-indigo-300/15"
                              : "bg-white hover:bg-slate-50 border-slate-200"
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-3">
                                <PersonaAvatarDisplay avatar={p.avatar} name={p.name} sizeClass="w-12 h-12 text-2xl" isDark={isDark} />
                                <div>
                                  <h4 className={`font-bold text-sm sm:text-base flex items-center gap-1.5 ${isDark ? "text-white" : "text-slate-900"}`}>
                                    <span>{p.name}</span>
                                    {isActive && (
                                      <span className={`text-xs font-semibold px-2 py-0.5 rounded-md ${
                                        isDark ? "text-emerald-300 bg-emerald-500/20 border border-emerald-400/25" : "text-emerald-700 bg-emerald-100"
                                      }`}>
                                        النشط
                                      </span>
                                    )}
                                  </h4>
                                  <p className={`text-xs font-medium mt-0.5 ${isDark ? "text-[#A5B4FC]" : "text-slate-600"}`}>{p.job}</p>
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
                                    isDark
                                      ? "hover:bg-[#1E1B2E] text-[#A4A1B8] hover:text-white"
                                      : "hover:bg-slate-100 text-slate-600 hover:text-slate-900"
                                  }`}
                                  title="تعديل الشخصية"
                                >
                                  <Edit3 className="w-4 h-4" />
                                </button>
                                {personas.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => handleDeletePersona(p.id)}
                                    className={`p-2 rounded-xl cursor-pointer transition-colors ${
                                      isDark
                                        ? "hover:bg-rose-500/15 text-rose-400"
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
                              isDark ? "text-[#A4A1B8] border-indigo-300/15" : "text-slate-600 border-slate-100"
                            }`}>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`px-2 py-0.5 rounded-lg text-xs font-medium ${
                                  isDark ? "bg-[#100E18] text-[#D1D5DB] border border-indigo-300/15" : "bg-slate-100 text-slate-700"
                                }`}>
                                  {p.origin || "غير محدد"} • {p.age || "25 سنة"}
                                </span>
                                {p.relationship && (
                                  <span className={`px-2 py-0.5 rounded-lg text-xs font-medium ${
                                    isDark ? "bg-[#FCD34D]/15 text-[#FCD34D] border border-[#FCD34D]/25" : "bg-amber-50 text-amber-900"
                                  }`}>
                                    {p.relationship}
                                  </span>
                                )}
                                <span className={`px-2 py-0.5 rounded-lg text-xs font-medium ${
                                  isDark ? "bg-[#100E18] text-[#D1D5DB] border border-indigo-300/15" : "bg-slate-100 text-slate-700"
                                }`}>
                                  {p.toneStyle || "ودود"}
                                </span>
                              </div>
                              {p.backgroundTopics && (
                                <div className={`text-xs leading-relaxed pt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-600"}`}>
                                  <strong className={`font-semibold ${isDark ? "text-white" : "text-slate-800"}`}>المواضيع:</strong> {p.backgroundTopics}
                                </div>
                              )}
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
                                ? isDark
                                  ? dt.buttonAccent.primaryBtnClass
                                  : "bg-[#004ac6] text-white"
                                : isDark
                                ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#F3F4F6] border border-indigo-300/20"
                                : "bg-slate-100 hover:bg-slate-200 text-slate-800"
                            }`}
                          >
                            {isActive ? (
                              <>
                                <CheckCircle2 className={`w-4 h-4 ${isDark ? "text-[#0F0E1A]" : "text-white"}`} />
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
              isDark ? "bg-[#111019] border-indigo-300/15" : "bg-slate-50 border-slate-200"
            }`}>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("هل تريد استعادة جميع الشخصيات الافتراضية الأصلية؟")) {
                    setPersonas(DEFAULT_PERSONAS);
                    setActivePersonaId(DEFAULT_PERSONAS[0].id);
                  }
                }}
                className={`text-xs font-semibold cursor-pointer flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-colors ${
                  isDark
                    ? "text-[#D1D5DB] hover:text-white bg-[#1E1B2E] hover:bg-[#27233B] border-indigo-300/20"
                    : "text-slate-600 hover:text-slate-900 bg-white border-slate-200"
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>استعادة الشخصيات الافتراضية</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPersonaModal(false)}
                className={`px-5 sm:px-6 py-2.5 font-bold text-xs sm:text-sm rounded-xl cursor-pointer active:scale-95 transition-all ${
                  isDark ? dt.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
                }`}
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GLOBAL USER CORRECTION MODAL POPUP */}
      {activeCorrectionModalData && (() => {
        const { corr, msgId, userText: modalUserText, targetLanguage: modalLang } = activeCorrectionModalData;
        const messageInSession = activeSession?.messages.find((m) => m.id === msgId);
        const originalUserText = modalUserText || messageInSession?.text || "";
        const isModalArabic = modalLang === "Arabic";

        return (
          <div
            className={`fixed inset-0 z-50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in ${
              isDark ? "bg-black/75" : "bg-slate-900/60"
            }`}
            onClick={() => setActiveCorrectionModalData(null)}
            dir="rtl"
          >
            <div
              className={`w-full sm:max-w-xl max-h-[calc(var(--app-vh)*90)] rounded-t-3xl sm:rounded-3xl p-4 sm:p-6 shadow-2xl border flex flex-col text-right font-sans animate-slide-up overflow-hidden ${
                isDark ? "bg-[#15131F] border-indigo-300/20 text-[#F3F4F6]" : "bg-white border-slate-200 text-slate-900"
              }`}
              onClick={(e) => e.stopPropagation()}
              dir="rtl"
            >
              {/* Modal Header */}
              <div className={`flex items-center justify-between pb-3 border-b shrink-0 ${
                isDark ? "border-indigo-300/15" : "border-slate-100"
              }`}>
                <div className="flex items-center gap-2.5">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${
                    isDark ? "bg-[#1E1B2E] text-[#A5B4FC] border border-indigo-300/20" : "bg-blue-50 text-[#004ac6]"
                  }`}>
                    <CheckCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className={`font-bold text-base sm:text-lg flex items-center gap-2 ${isDark ? "text-white" : "text-slate-900"}`}>
                      <span>تحليل وتصحيح الجملة</span>
                      {corr.hasErrors && (
                        <span className={`text-xs font-semibold border px-2 py-0.5 rounded-full ${
                          isDark ? "bg-rose-500/15 text-rose-300 border-rose-400/25" : "bg-rose-50 text-rose-700 border-rose-200"
                        }`}>
                          توجد ملاحظات
                        </span>
                      )}
                    </h3>
                    <p className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                      تقرير التقييم والتصحيح اللغوي لرسالتك
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveCorrectionModalData(null)}
                  className={`p-2 rounded-xl transition-colors cursor-pointer ${
                    isDark
                      ? "text-[#A4A1B8] hover:text-white hover:bg-[#1E1B2E]"
                      : "text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                  }`}
                  title="إغلاق"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className={`flex-1 overflow-y-auto space-y-4 py-4 pr-1 text-sm custom-scrollbar ${
                isDark ? "text-[#F3F4F6]" : "text-slate-900"
              }`}>
                {/* 1. Score & Grade Badge */}
                {corr.score !== undefined && corr.gradeLabel && (
                  <div className={`flex items-center justify-between p-3.5 border rounded-2xl ${
                    isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                  }`}>
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-12 h-12 rounded-xl flex items-center justify-center font-bold text-lg text-white tabular-nums ${
                          corr.score >= 85
                            ? "bg-emerald-600"
                            : corr.score >= 65
                            ? "bg-amber-500"
                            : "bg-rose-500"
                        }`}
                      >
                        {corr.score}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`font-bold text-base ${isDark ? "text-white" : "text-slate-900"}`}>
                            {corr.gradeLabel}
                          </span>
                          <Award className={`w-4 h-4 ${isDark ? "text-[#FCD34D]" : "text-amber-500"}`} />
                        </div>
                        <p className={`text-xs font-normal mt-0.5 ${isDark ? "text-[#A4A1B8]" : "text-slate-500"}`}>
                          نتيجة التقييم اللغوي
                        </p>
                      </div>
                    </div>

                    {corr.correctedText && (
                      <button
                        type="button"
                        onClick={() => handleSpeakText(corr.correctedText, modalLang)}
                        className={`p-2 border rounded-xl transition-colors cursor-pointer ${
                          isDark
                            ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#A5B4FC] border-indigo-300/20"
                            : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                        }`}
                        title="استماع لنطق التصحيح"
                      >
                        <Volume2 className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                      </button>
                    )}
                  </div>
                )}

                {/* 1.5. Original User Message */}
                {originalUserText && (
                  <div className={`p-3.5 border rounded-2xl space-y-2 ${
                    isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                  }`}>
                    <div className={`flex items-center justify-between text-xs font-bold ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
                      <span className="flex items-center gap-1.5">
                        <MessageSquare className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                        رسالتك الأصلية:
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSpeakText(originalUserText, modalLang)}
                          className={`p-1.5 border rounded-lg transition-colors cursor-pointer ${
                            isDark
                              ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#D1D5DB] border-indigo-300/20"
                              : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                          title="استماع لنطق الرسالة الأصلية"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(originalUserText, msgId + "_orig_text")}
                          className={`p-1.5 border rounded-lg transition-colors cursor-pointer ${
                            isDark
                              ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#D1D5DB] border-indigo-300/20"
                              : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                          title="نسخ النص الأصلي"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p
                      className={`font-medium text-base sm:text-lg select-text leading-relaxed ${
                        isDark ? "text-white" : "text-slate-900"
                      } ${isModalArabic ? "text-right" : "text-left"}`}
                      dir={isModalArabic ? "rtl" : "ltr"}
                    >
                      {originalUserText}
                    </p>
                  </div>
                )}

                {/* 2. Corrected phrasing */}
                {corr.correctedText && (
                  <div className={`p-3.5 border rounded-2xl space-y-2 ${
                    isDark ? "bg-[#14121F] border-emerald-400/25" : "bg-emerald-50/50 border-emerald-200"
                  }`}>
                    <div className={`flex items-center justify-between text-xs font-bold ${
                      isDark ? "text-emerald-300" : "text-emerald-800"
                    }`}>
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 className={`w-4 h-4 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                        الصياغة الصحيحة:
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSpeakText(corr.correctedText, modalLang)}
                          className={`p-1.5 border rounded-lg transition-colors cursor-pointer ${
                            isDark
                              ? "bg-[#1E1B2E] hover:bg-[#27233B] text-emerald-300 border-emerald-400/25"
                              : "bg-white hover:bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                          title="استماع لنطق التصحيح"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(corr.correctedText, msgId + "_corr_text")}
                          className={`p-1.5 border rounded-lg transition-colors cursor-pointer ${
                            isDark
                              ? "bg-[#1E1B2E] hover:bg-[#27233B] text-emerald-300 border-emerald-400/25"
                              : "bg-white hover:bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                          title="نسخ النص التصحيحي"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p
                      className={`font-semibold text-base sm:text-lg select-text leading-relaxed ${
                        isDark ? "text-white" : "text-slate-900"
                      } ${isModalArabic ? "text-right" : "text-left"}`}
                      dir={isModalArabic ? "rtl" : "ltr"}
                    >
                      {corr.correctedText}
                    </p>
                  </div>
                )}

                {/* 3. Discovered Errors Breakdown */}
                {corr.hasErrors && corr.corrections && corr.corrections.length > 0 ? (
                  <div className="space-y-2.5">
                    <h5 className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? "text-white" : "text-slate-800"}`}>
                      <AlertCircle className={`w-4 h-4 shrink-0 ${isDark ? "text-rose-400" : "text-rose-500"}`} />
                      <span>تفاصيل التصحيح ({corr.corrections.length}):</span>
                    </h5>
                    <div className="space-y-2">
                      {corr.corrections.map((item, idx) => {
                        const typeLabel =
                          item.type === "grammar"
                            ? "قواعد"
                            : item.type === "spelling"
                            ? "إملاء"
                            : item.type === "vocabulary"
                            ? "مفردات"
                            : "أسلوب";

                        return (
                          <div
                            key={idx}
                            className={`p-3.5 rounded-2xl border space-y-2 text-xs ${
                              isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 flex-wrap" dir={isModalArabic ? "rtl" : "ltr"}>
                                <span
                                  className={`line-through font-medium px-2.5 py-1 rounded-lg border select-text ${
                                    isDark
                                      ? "text-rose-300 bg-rose-500/15 border-rose-400/25"
                                      : "text-rose-700 bg-rose-50 border-rose-200"
                                  } ${isModalArabic ? "text-right" : "text-left"}`}
                                  dir={isModalArabic ? "rtl" : "ltr"}
                                >
                                  {item.originalSegment}
                                </span>
                                <span className={`font-bold text-sm ${isDark ? "text-[#736F88]" : "text-slate-400"}`}>➔</span>
                                <span
                                  className={`font-semibold px-2.5 py-1 rounded-lg border select-text ${
                                    isDark
                                      ? "text-emerald-300 bg-emerald-500/15 border-emerald-400/25"
                                      : "text-emerald-800 bg-emerald-50 border-emerald-200"
                                  } ${isModalArabic ? "text-right" : "text-left"}`}
                                  dir={isModalArabic ? "rtl" : "ltr"}
                                >
                                  {item.correctedSegment}
                                </span>
                              </div>
                              <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                                isDark ? "bg-[#100E18] text-[#A4A1B8] border-indigo-300/20" : "bg-white text-slate-700 border-slate-200"
                              }`}>
                                {typeLabel}
                              </span>
                            </div>
                            {item.reasonAr && (
                              <div className={`border-t pt-2 font-normal leading-relaxed text-xs sm:text-sm ${
                                isDark ? "border-indigo-300/15 text-[#D1D5DB]" : "border-slate-200/80 text-slate-700"
                              }`}>
                                <FormattedText text={item.reasonAr} onCreateCard={handleMakeCardFromQuotedText} isDark={isDark} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className={`p-3 border rounded-2xl text-xs sm:text-sm font-semibold flex items-center gap-2 ${
                    isDark
                      ? "bg-emerald-500/15 border-emerald-400/25 text-emerald-200"
                      : "bg-emerald-50/70 border-emerald-200 text-emerald-900"
                  }`}>
                    <CheckCircle2 className={`w-4 h-4 shrink-0 ${isDark ? "text-emerald-400" : "text-emerald-600"}`} />
                    <span>ممتاز جداً! رسالتك سليمة لغوياً وخالية من الأخطاء.</span>
                  </div>
                )}

                {/* 4. Native Speaker Version */}
                {corr.nativeVersion && (
                  <div className={`p-3.5 border rounded-2xl space-y-1.5 ${
                    isDark ? "bg-[#14121F] border-[#FCD34D]/25" : "bg-slate-50 border-slate-200"
                  }`}>
                    <div className={`flex items-center justify-between text-xs font-bold ${isDark ? "text-[#FCD34D]" : "text-slate-800"}`}>
                      <span className="flex items-center gap-1.5">
                        <Lightbulb className={`w-4 h-4 ${isDark ? "text-[#FCD34D]" : "text-amber-500"}`} />
                        صياغة المتحدث الأصلي:
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSpeakText(corr.nativeVersion!, modalLang)}
                          className={`p-1.5 border rounded-lg transition-colors cursor-pointer ${
                            isDark
                              ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#FCD34D] border-[#FCD34D]/25"
                              : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                          title="استماع"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(corr.nativeVersion!, msgId + "_nat_text")}
                          className={`p-1.5 border rounded-lg transition-colors cursor-pointer ${
                            isDark
                              ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#FCD34D] border-[#FCD34D]/25"
                              : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                          title="نسخ"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p
                      className={`font-medium text-base sm:text-lg select-text leading-relaxed ${
                        isDark ? "text-white" : "text-slate-900"
                      } ${isModalArabic ? "text-right" : "text-left"}`}
                      dir={isModalArabic ? "rtl" : "ltr"}
                    >
                      {corr.nativeVersion}
                    </p>
                  </div>
                )}

                {/* 5. Improved Expression */}
                {corr.improvedExpressionText && (
                  <div className={`p-3.5 border rounded-2xl space-y-2 ${
                    isDark ? "bg-[#14121F] border-[#A5B4FC]/25" : "bg-blue-50/40 border-blue-200"
                  }`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? "text-[#A5B4FC]" : "text-slate-800"}`}>
                        <Sparkles className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-[#004ac6]"}`} />
                        تحسين التعبير والصياغة:
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSpeakText(corr.improvedExpressionText!, modalLang)}
                          className={`p-1.5 border rounded-lg transition-colors cursor-pointer ${
                            isDark
                              ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#A5B4FC] border-indigo-300/20"
                              : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                          title="استماع لنطق التعبير المحسن"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyText(corr.improvedExpressionText!, msgId + "_imp_text")}
                          className={`p-1.5 border rounded-lg transition-colors cursor-pointer ${
                            isDark
                              ? "bg-[#1E1B2E] hover:bg-[#27233B] text-[#A5B4FC] border-indigo-300/20"
                              : "bg-white hover:bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                          title="نسخ"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p
                      className={`font-semibold text-base sm:text-lg select-text leading-relaxed ${
                        isDark ? "text-white" : "text-slate-900"
                      } ${isModalArabic ? "text-right" : "text-left"}`}
                      dir={isModalArabic ? "rtl" : "ltr"}
                    >
                      {corr.improvedExpressionText}
                    </p>
                    {corr.improvedExpressionExplanationAr && (
                      <div className={`text-xs font-normal leading-relaxed pt-1 border-t ${
                        isDark ? "border-indigo-300/15 text-[#D1D5DB]" : "border-blue-200/60 text-slate-700"
                      }`} dir="rtl">
                        <FormattedText text={corr.improvedExpressionExplanationAr} onCreateCard={handleMakeCardFromQuotedText} isDark={isDark} />
                      </div>
                    )}
                  </div>
                )}

                {/* 6. Positive Feedback & Grammar Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {corr.positiveFeedbackAr && (
                    <div className={`p-3 border rounded-2xl ${
                      isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                    }`}>
                      <span className={`font-bold block mb-1 ${isDark ? "text-white" : "text-slate-900"}`}>نقاط القوة:</span>
                      <div className={`font-normal leading-relaxed ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
                        <FormattedText text={corr.positiveFeedbackAr} onCreateCard={handleMakeCardFromQuotedText} isDark={isDark} />
                      </div>
                    </div>
                  )}

                  {corr.grammarSummaryAr && (
                    <div className={`p-3 border rounded-2xl ${
                      isDark ? "bg-[#191724] border-indigo-300/15" : "bg-slate-50 border-slate-200"
                    }`}>
                      <span className={`font-bold block mb-1 ${isDark ? "text-white" : "text-slate-900"}`}>قاعدة هامة:</span>
                      <div className={`font-normal leading-relaxed ${isDark ? "text-[#D1D5DB]" : "text-slate-700"}`}>
                        <FormattedText text={corr.grammarSummaryAr} onCreateCard={handleMakeCardFromQuotedText} isDark={isDark} />
                      </div>
                    </div>
                  )}
                </div>

                {/* Legacy Explanation if present */}
                {corr.explanationAr && !corr.grammarSummaryAr && (
                  <div className={`p-3 rounded-2xl border text-xs sm:text-sm font-normal leading-relaxed ${
                    isDark ? "bg-[#191724] border-indigo-300/15 text-[#D1D5DB]" : "bg-slate-50 border-slate-200 text-slate-800"
                  }`}>
                    <span className={`font-bold block mb-1 ${isDark ? "text-white" : "text-slate-900"}`}>ملحوظة تعليمية:</span>
                    {corr.explanationAr}
                  </div>
                )}

                {/* 7. Flashcard Action Button */}
                <div className="pt-1 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      handleCreateFlashcardsFromAnalysis(msgId + "_user_corr", corr);
                      setActiveCorrectionModalData(null);
                    }}
                    className={`w-full sm:w-auto px-4 py-2.5 font-bold text-xs rounded-xl transition-all active:scale-95 cursor-pointer flex items-center justify-center gap-2 ${
                      isDark
                        ? "bg-[#1E1B2E] hover:bg-[#27233B] text-white border border-indigo-300/25"
                        : "bg-slate-900 hover:bg-slate-800 text-white"
                    }`}
                  >
                    <BookOpen className={`w-4 h-4 ${isDark ? "text-[#A5B4FC]" : "text-slate-200"}`} />
                    <span>حفظ الأخطاء كبطاقات استذكار</span>
                  </button>
                </div>
              </div>

              {/* Modal Footer */}
              <div className={`pt-3 border-t shrink-0 ${isDark ? "border-indigo-300/15" : "border-slate-100"}`}>
                <button
                  type="button"
                  onClick={() => setActiveCorrectionModalData(null)}
                  className={`w-full py-3 font-bold text-sm rounded-2xl transition-all cursor-pointer active:scale-98 ${
                    isDark ? dt.buttonAccent.primaryBtnClass : "bg-[#004ac6] hover:bg-[#003ea6] text-white"
                  }`}
                >
                  إغلاق والعودة للمحادثة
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
          theme={isDark ? "dark" : "light"}
        />
      )}
    </div>
  );
};
