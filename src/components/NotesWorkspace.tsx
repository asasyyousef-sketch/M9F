import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from "react";
import {
  BookOpen,
  Plus,
  Trash2,
  Copy,
  CopyPlus,
  Check,
  Printer,
  Maximize2,
  Minimize2,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Highlighter,
  Palette,
  Undo2,
  Redo2,
  RemoveFormatting,
  Calendar,
  FileText,
  ChevronRight,
  Menu,
  X,
  Sparkles,
  Loader2,
  CheckCircle2,
  ChevronDown,
  Languages,
  Cpu,
  CheckCheck,
  AlertCircle,
  PenTool,
  SlidersHorizontal,
  Type,
  Volume2,
  VolumeX,
  Settings,
  ArrowLeftRight,
  ExternalLink,
  Replace,
  RotateCw,
  Moon,
  Sun,
  MoreHorizontal,
  Info,
  AlignRight,
  AlignCenter,
  AlignLeft,
  Heading1,
  Heading2,
  Heading3
} from "lucide-react";
import { NoteItem, PaperStyle, SUPERTONIC3_VOICES, isSupertonic3Voice, buildSupertonic3QueryParams } from "../types";
import { ALL_AVAILABLE_MODELS, type AIModelOption } from "./AICorrectorWorkspace";
import { useAuth } from "../context/AuthContext";

const STORAGE_KEY = "app_user_writings_v2";

const PROOFREAD_LANGUAGES = [
  { id: "German", name: "الألمانية", native: "Deutsch", flag: "🇩🇪" },
  { id: "English", name: "الإنجليزية", native: "English", flag: "🇬🇧" },
  { id: "Arabic", name: "العربية", native: "العربية الفصحى", flag: "🇸🇦" },
  { id: "French", name: "الفرنسية", native: "Français", flag: "🇫🇷" },
  { id: "Spanish", name: "الإسبانية", native: "Español", flag: "🇪🇸" },
  { id: "Italian", name: "الإيطالية", native: "Italiano", flag: "🇮🇹" }
];

const LANG_TO_TTS_CODE: Record<string, string> = {
  German: "de-DE",
  English: "en-US",
  Arabic: "ar-SA",
  French: "fr-FR",
  Spanish: "es-ES",
  Italian: "it-IT"
};

const LANG_TO_GOOGLE_CODE: Record<string, string> = {
  German: "de",
  English: "en",
  Arabic: "ar",
  French: "fr",
  Spanish: "es",
  Italian: "it"
};

const GOOGLE_TRANSLATE_LANGS = [
  { code: "ar", name: "العربية", flag: "🇸🇦" },
  { code: "de", name: "الألمانية", flag: "🇩🇪" },
  { code: "en", name: "الإنجليزية", flag: "🇬🇧" },
  { code: "fr", name: "الفرنسية", flag: "🇫🇷" },
  { code: "es", name: "الإسبانية", flag: "🇪🇸" },
  { code: "it", name: "الإيطالية", flag: "🇮🇹" },
  { code: "tr", name: "التركية", flag: "🇹🇷" },
  { code: "ru", name: "الروسية", flag: "🇷🇺" }
];

interface SelectionBubbleInfo {
  text: string;
  top: number;
  left: number;
  isFlipped: boolean;
  rectTop?: number;
  rectBottom?: number;
  rectLeft?: number;
  rectRight?: number;
  rectWidth?: number;
}

function computeBubblePosition(
  bubbleInfo: SelectionBubbleInfo,
  isTranslate: boolean,
  element: HTMLDivElement | null,
  range: Range | null
) {
  const viewportW = typeof window !== "undefined" ? window.innerWidth : 1200;
  const viewportH = typeof window !== "undefined" ? window.innerHeight : 800;
  const padding = 12; // safe distance from all browser borders to prevent any cut-off
  const gap = 8; // exact original clean distance directly above/below the selected text

  const measuredH = element?.offsetHeight || 0;
  const bubbleW = element?.offsetWidth || (isTranslate ? Math.min(340, viewportW - 24) : 210);
  const bubbleH = measuredH || (isTranslate ? 210 : 44);

  let rectTop = bubbleInfo.rectTop ?? bubbleInfo.top;
  let rectBottom = bubbleInfo.rectBottom ?? (bubbleInfo.top + 20);
  let rectLeft = bubbleInfo.rectLeft ?? (bubbleInfo.left - 20);
  let rectWidth = bubbleInfo.rectWidth ?? 40;

  if (range) {
    try {
      const rRect = range.getBoundingClientRect();
      if (rRect && (rRect.width > 0 || rRect.height > 0)) {
        rectTop = rRect.top;
        rectBottom = rRect.bottom;
        rectLeft = rRect.left;
        rectWidth = rRect.width;
      }
    } catch {
      // ignore
    }
  }

  const selectionCenterX = rectLeft + rectWidth / 2;

  // Horizontal clamping: keep the entire bubble strictly inside [padding, viewportW - bubbleW - padding]
  const maxAllowedX = Math.max(padding, viewportW - bubbleW - padding);
  let x = selectionCenterX - bubbleW / 2;
  x = Math.max(padding, Math.min(x, maxAllowedX));

  // Arrow position relative to the bubble's container (clamped so it stays on the bubble rounded edge)
  let arrowX = selectionCenterX - x;
  arrowX = Math.max(20, Math.min(arrowX, bubbleW - 20));

  // Vertical placement:
  const spaceAbove = rectTop;
  const spaceBelow = viewportH - rectBottom;
  const neededAbove = bubbleH + gap + 10;

  // Only flip below if there is not enough room above AND there is more room below
  let isFlipped = false;
  if (spaceAbove < neededAbove && spaceBelow > spaceAbove) {
    isFlipped = true;
  } else {
    isFlipped = false;
  }

  // When not flipped (above text):
  // The bottom of the bubble should sit directly at `rectTop - gap`
  // Distance from bottom of viewport: bottom = viewportH - rectTop + gap
  // This ensures that when translation expands, it expands UPWARDS naturally,
  // keeping its bottom edge locked at exactly `gap` (8px) directly above the selection.
  let bottom = viewportH - rectTop + gap;
  let y = rectTop - bubbleH - gap;

  // When flipped (below text):
  // The top of the bubble sits directly at `rectBottom + gap`
  if (isFlipped) {
    y = rectBottom + gap;
    y = Math.max(padding, Math.min(y, viewportH - bubbleH - padding));
  } else {
    // When above, if the top of the bubble would go above viewport top padding:
    const maxBottom = viewportH - padding - bubbleH;
    bottom = Math.min(bottom, maxBottom);
    y = Math.max(padding, y);
  }

  // Max height allowed for the bubble so it never overflows the viewport
  const maxH = isFlipped
    ? Math.max(120, viewportH - y - padding)
    : Math.max(120, rectTop - gap - padding);

  return { x, y, bottom, arrowX, isFlipped, maxH };
}

interface HoveredCorrectionInfo {
  id: string;
  original: string;
  replacement: string;
  explanation: string;
  type: string;
  beforeWord?: string;
  afterWord?: string;
  top: number;
  left: number;
  isFlipped: boolean;
  element: HTMLElement;
}

interface NotesWorkspaceProps {
  onToggleSidebar?: () => void;
  onBackToLibrary?: () => void;
}

export const NotesWorkspace: React.FC<NotesWorkspaceProps> = ({
  onToggleSidebar
}) => {
  const { currentUser } = useAuth();
  const userStorageKey = currentUser?.id ? `${STORAGE_KEY}_${currentUser.id}` : STORAGE_KEY;

  // Load user notes from localStorage (strictly scoped per user)
  const [notes, setNotes] = useState<NoteItem[]>(() => {
    try {
      const uId = currentUser?.id;
      const key = uId ? `${STORAGE_KEY}_${uId}` : STORAGE_KEY;
      const savedV2 = localStorage.getItem(key);
      if (savedV2) {
        const parsed = JSON.parse(savedV2);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Filter out any old demo notes
          const cleaned = parsed.filter(
            (n) =>
              n &&
              n.id !== "welcome-note-1" &&
              n.id !== "german-study-note-2" &&
              n.id !== "daily-journal-3"
          );
          if (cleaned.length > 0) return cleaned;
        }
      }

      // Check if there was previously saved v1 without dummy notes
      const savedV1 = localStorage.getItem("app_writings_notes_v1");
      if (savedV1) {
        const parsedV1 = JSON.parse(savedV1);
        if (Array.isArray(parsedV1)) {
          const userOnly = parsedV1.filter(
            (n) =>
              n &&
              n.id !== "welcome-note-1" &&
              n.id !== "german-study-note-2" &&
              n.id !== "daily-journal-3"
          );
          if (userOnly.length > 0) return userOnly;
        }
      }
    } catch (e) {
      console.error("Failed to load writings", e);
    }

    // Default: One fresh blank page ready for the user to write immediately
    return [
      {
        id: `note-${Date.now()}`,
        title: "",
        content: "",
        plainText: "",
        isPinned: false,
        paperStyle: "dark",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
    ];
  });

  // Current active note ID
  const [activeNoteId, setActiveNoteId] = useState<string>(() => {
    return notes[0]?.id || `note-${Date.now()}`;
  });

  // UI state
  const [viewMode, setViewMode] = useState<"list" | "editor">("list");
  const [isSaved, setIsSaved] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [showTextColorPicker, setShowTextColorPicker] = useState(false);
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);
  const [showPaperSettings, setShowPaperSettings] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [detailsTargetNoteId, setDetailsTargetNoteId] = useState<string | null>(null);
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);
  const [deleteTargetNoteId, setDeleteTargetNoteId] = useState<string | null>(null);
  const [copiedCardId, setCopiedCardId] = useState<string | null>(null);
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    unorderedList: false,
    orderedList: false,
  });
  const [activeEditorField, setActiveEditorField] = useState<"body" | "title">("body");
  const editorSelectionRangeRef = useRef<Range | null>(null);
  const [useDarkPaper, setUseDarkPaper] = useState<boolean>(() => {
    try {
      return localStorage.getItem("notes_use_dark_paper") !== "false";
    } catch {
      return true;
    }
  });

  // AI Proofreading states
  const [proofreadLanguage, setProofreadLanguage] = useState<string>(() => {
    return localStorage.getItem("app_notes_proofread_lang") || "German";
  });
  const [proofreadModel, setProofreadModel] = useState<string>(() => {
    return (
      localStorage.getItem("app_notes_proofread_model") ||
      localStorage.getItem("ai_corrector_selected_model") ||
      "gemini-3.6-flash"
    );
  });
  const [isProofreading, setIsProofreading] = useState(false);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [proofreadBanner, setProofreadBanner] = useState<{
    kind: "clean" | "error" | "info";
    text: string;
  } | null>(null);
  const proofreadTimerRef = useRef<any>(null);
  const [activeCorrectionsCount, setActiveCorrectionsCount] = useState<number>(0);
  const [hoveredCorrection, setHoveredCorrection] = useState<HoveredCorrectionInfo | null>(null);
  const popoverCloseTimeoutRef = useRef<any>(null);

  // Floating text selection bubble states (Listen / Speak & Copy)
  const [selectionBubble, setSelectionBubble] = useState<SelectionBubbleInfo | null>(null);
  const [isSpeakingSelection, setIsSpeakingSelection] = useState(false);
  const [selectionCopied, setSelectionCopied] = useState(false);
  const selectionTimeoutRef = useRef<any>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);

  // Google Translate states (official Google Translate, strictly no AI)
  const [isTranslateOpen, setIsTranslateOpen] = useState(false);
  const [translationState, setTranslationState] = useState<{
    originalText: string;
    translatedText: string;
    sourceLang: string;
    targetLang: string;
    isLoading: boolean;
    error?: string;
  } | null>(null);
  const [translationCopied, setTranslationCopied] = useState(false);
  const savedRangeRef = useRef<Range | null>(null);
  const [showTranslateModal, setShowTranslateModal] = useState(false);
  const [customTranslateInput, setCustomTranslateInput] = useState("");

  // Position layout state to guarantee the bubble NEVER overflows any screen edges
  const [bubbleLayout, setBubbleLayout] = useState<{
    x: number;
    y: number;
    bottom: number;
    arrowX: number;
    isFlipped: boolean;
    maxH: number;
  } | null>(null);

  useLayoutEffect(() => {
    if (!selectionBubble) {
      setBubbleLayout(null);
      return;
    }
    const updatePos = () => {
      const pos = computeBubblePosition(selectionBubble, isTranslateOpen, bubbleRef.current, savedRangeRef.current);
      setBubbleLayout(pos);
    };
    updatePos();

    // Dynamically observe size changes of the bubble (e.g. when server responds with translation)
    let resizeObserver: ResizeObserver | null = null;
    if (bubbleRef.current && typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        updatePos();
      });
      resizeObserver.observe(bubbleRef.current);
    }

    const rafId = requestAnimationFrame(updatePos);

    window.addEventListener("resize", updatePos);
    window.addEventListener("scroll", updatePos, true);
    return () => {
      cancelAnimationFrame(rafId);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      window.removeEventListener("resize", updatePos);
      window.removeEventListener("scroll", updatePos, true);
    };
  }, [
    selectionBubble,
    isTranslateOpen,
    translationState?.translatedText,
    translationState?.isLoading,
    translationState?.error,
    translationState?.sourceLang,
    translationState?.targetLang
  ]);

  const activeBubblePos = selectionBubble
    ? (bubbleLayout || computeBubblePosition(selectionBubble, isTranslateOpen, bubbleRef.current, savedRangeRef.current))
    : null;

  // Voice Model Settings Modal state
  const [showVoiceSettingsModal, setShowVoiceSettingsModal] = useState(false);
  const [selectedVoiceModel, setSelectedVoiceModel] = useState<string>(() => {
    return localStorage.getItem("notes_tts_voice_model") || "google";
  });
  const [speechRate, setSpeechRate] = useState<number>(() => {
    const saved = localStorage.getItem("notes_tts_speech_rate");
    return saved ? Number(saved) : 0.95;
  });
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [installedPiperModels, setInstalledPiperModels] = useState<Array<{ id: string; name?: string; lang?: string; flag?: string }>>([]);
  const [testVoiceLang, setTestVoiceLang] = useState<string>(() => proofreadLanguage || "German");
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const loadVoices = () => {
      const v = window.speechSynthesis.getVoices();
      if (v && v.length > 0) {
        setAvailableVoices(v);
      }
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  useEffect(() => {
    fetch("/api/tts/models")
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.models)) {
          setInstalledPiperModels(data.models);
        }
      })
      .catch(() => {});
  }, []);

  const selectedLangObj = useMemo(() => {
    return PROOFREAD_LANGUAGES.find((l) => l.id === proofreadLanguage) || PROOFREAD_LANGUAGES[0];
  }, [proofreadLanguage]);

  const selectedModelObj = useMemo(() => {
    return (
      ALL_AVAILABLE_MODELS.find((m) => m.key === proofreadModel) ||
      ALL_AVAILABLE_MODELS.find((m) => m.key === "gemini-3.6-flash") ||
      ALL_AVAILABLE_MODELS[0]
    );
  }, [proofreadModel]);

  const handleSetLanguage = (langId: string) => {
    setProofreadLanguage(langId);
    localStorage.setItem("app_notes_proofread_lang", langId);
  };

  const handleSetModel = (modelId: string) => {
    setProofreadModel(modelId);
    localStorage.setItem("app_notes_proofread_model", modelId);
    try {
      localStorage.setItem("ai_corrector_selected_model", modelId);
    } catch (e) {
      console.error(e);
    }
  };

  // Font and baseline calibration
  const [selectedFont, setSelectedFont] = useState<"tajawal" | "cairo" | "inter" | "amiri">(() => {
    return (localStorage.getItem("app_notes_font") as any) || "tajawal";
  });
  const [baselineOffset, setBaselineOffset] = useState<number>(() => {
    const saved = localStorage.getItem("app_notes_baseline_offset");
    return saved ? Number(saved) : 0;
  });

  const fontConfig = useMemo(() => {
    switch (selectedFont) {
      case "cairo":
        return { name: "كايرو", baseBaseline: 26.5 };
      case "inter":
        return { name: "English", baseBaseline: 25 };
      case "amiri":
        return { name: "أميري", baseBaseline: 25.5 };
      case "tajawal":
      default:
        return { name: "تجوال", baseBaseline: 25 };
    }
  }, [selectedFont]);

  const effectiveBaseline = fontConfig.baseBaseline + baselineOffset;

  const setFont = (font: "tajawal" | "cairo" | "inter" | "amiri") => {
    setSelectedFont(font);
    localStorage.setItem("app_notes_font", font);
    if (activeNote) {
      setNotes((prev) =>
        prev.map((n) => (n.id === activeNote.id ? { ...n, fontFamily: font } : n))
      );
    }
  };

  const adjustBaseline = (delta: number) => {
    setBaselineOffset((prev) => {
      const next = Math.max(-4, Math.min(4, prev + delta));
      localStorage.setItem("app_notes_baseline_offset", next.toString());
      return next;
    });
  };

  // Editor and timeout refs
  const editorRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLDivElement>(null);
  const autoSaveTimerRef = useRef<any>(null);

  // Persist notes
  useEffect(() => {
    try {
      localStorage.setItem(userStorageKey, JSON.stringify(notes));
    } catch (e) {
      console.error("Failed to save writings", e);
    }
  }, [notes, userStorageKey]);

  // Reload notes when user changes
  useEffect(() => {
    try {
      const uId = currentUser?.id;
      const key = uId ? `${STORAGE_KEY}_${uId}` : STORAGE_KEY;
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setNotes(parsed);
          setActiveNoteId(parsed[0].id);
          return;
        }
      }
    } catch (e) {}

    const freshNote: NoteItem = {
      id: `note-${Date.now()}`,
      title: "",
      content: "",
      plainText: "",
      isPinned: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      paperStyle: "dark",
      zoom: 100
    };
    setNotes([freshNote]);
    setActiveNoteId(freshNote.id);
  }, [currentUser?.id]);

  // Current active note
  const activeNote = useMemo(() => {
    const found = notes.find((n) => n.id === activeNoteId);
    return found || notes[0] || null;
  }, [notes, activeNoteId]);

  // Sync content into contentEditable on note switch or entering editor view
  useEffect(() => {
    if (viewMode !== "editor") return;
    if (editorRef.current) {
      editorRef.current.setAttribute("spellcheck", "false");
      editorRef.current.setAttribute("autocorrect", "off");
      editorRef.current.setAttribute("autocapitalize", "off");
    }
    if (editorRef.current && activeNote) {
      if (editorRef.current.innerHTML !== activeNote.content) {
        editorRef.current.innerHTML = activeNote.content;
      }
    }
    if (titleInputRef.current && activeNote) {
      titleInputRef.current.innerText = activeNote.title || "";
    }
  }, [activeNoteId, viewMode]);

  // Helper to get text without HTML
  const getPlainText = (html: string) => {
    const el = document.createElement("div");
    el.innerHTML = html;
    return el.textContent || el.innerText || "";
  };

  // Auto-save debounced
  const triggerAutoSave = useCallback(() => {
    setIsSaved(false);
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);

    autoSaveTimerRef.current = setTimeout(() => {
      if (!editorRef.current || !activeNote) return;
      const html = editorRef.current.innerHTML;
      const plain = getPlainText(html);
      const now = new Date().toISOString();

      setNotes((prevNotes) =>
        prevNotes.map((n) =>
          n.id === activeNote.id
            ? { ...n, content: html, plainText: plain, updatedAt: now }
            : n
        )
      );
      setIsSaved(true);
    }, 400);
  }, [activeNote]);

  // Helper to extract pure single-line title text ignoring missing-word carets
  const getCleanTitleText = (el: HTMLElement | null) => {
    if (!el) return "";
    if (!el.querySelector(".ai-proofread-missing-caret")) {
      return (el.innerText || el.textContent || "").replace(/\r?\n/g, " ");
    }
    const clone = el.cloneNode(true) as HTMLElement;
    clone.querySelectorAll(".ai-proofread-missing-caret").forEach((n) => n.remove());
    return (clone.textContent || "").replace(/\r?\n/g, " ");
  };

  // Update Title
  const handleTitleChange = (newTitle: string) => {
    if (!activeNote) return;
    setIsSaved(false);
    const now = new Date().toISOString();

    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id
          ? { ...n, title: newTitle, updatedAt: now }
          : n
      )
    );

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      setIsSaved(true);
    }, 400);
  };

  // Active note title style with clean defaults
  const titleStyle = {
    align: activeNote?.titleStyle?.align || "right",
    size: activeNote?.titleStyle?.size || "md",
    bold: activeNote?.titleStyle?.bold !== false,
    italic: Boolean(activeNote?.titleStyle?.italic),
    underline: Boolean(activeNote?.titleStyle?.underline),
    color: activeNote?.titleStyle?.color || "",
  };

  const updateTitleStyle = (patch: Partial<NonNullable<NoteItem["titleStyle"]>>) => {
    if (!activeNote) return;
    const now = new Date().toISOString();
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id
          ? { ...n, titleStyle: { ...(n.titleStyle || {}), ...patch }, updatedAt: now }
          : n
      )
    );
  };

  const resetTitleStyle = () => {
    if (!activeNote) return;
    const now = new Date().toISOString();
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id ? { ...n, titleStyle: undefined, updatedAt: now } : n
      )
    );
  };

  // Update Paper Style (Ruled / Plain / Grid / Legal)
  const setPaperStyle = (style: PaperStyle) => {
    if (!activeNote) return;
    const now = new Date().toISOString();
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNote.id
          ? { ...n, paperStyle: style, updatedAt: now }
          : n
      )
    );
  };

  // Flush pending auto-save immediately (used when leaving editor view)
  const flushAutoSave = useCallback(() => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (!editorRef.current || !activeNote) return;
    const html = editorRef.current.innerHTML;
    if (html === activeNote.content) {
      setIsSaved(true);
      return;
    }
    const plain = getPlainText(html);
    const now = new Date().toISOString();
    setNotes((prevNotes) =>
      prevNotes.map((n) =>
        n.id === activeNote.id
          ? { ...n, content: html, plainText: plain, updatedAt: now }
          : n
      )
    );
    setIsSaved(true);
  }, [activeNote]);

  // Open an existing note in the Editor View
  const handleOpenNote = (noteId: string) => {
    closeAllToolbarPopovers();
    setHoveredCorrection(null);
    setSelectionBubble(null);
    setIsTranslateOpen(false);
    editorSelectionRangeRef.current = null;
    setActiveFormats({
      bold: false,
      italic: false,
      underline: false,
      unorderedList: false,
      orderedList: false,
    });
    setActiveEditorField("body");
    setActiveNoteId(noteId);
    setViewMode("editor");
  };

  // Return to the Notes Home list view
  const handleBackToList = () => {
    flushAutoSave();
    closeAllToolbarPopovers();
    setHoveredCorrection(null);
    setSelectionBubble(null);
    setIsTranslateOpen(false);
    setIsFullscreen(false);
    editorSelectionRangeRef.current = null;
    setViewMode("list");
  };

  // Create a brand new blank note and open it in the Editor View
  const handleCreateNewNote = () => {
    closeAllToolbarPopovers();
    setHoveredCorrection(null);
    setSelectionBubble(null);
    setIsTranslateOpen(false);
    editorSelectionRangeRef.current = null;
    setActiveFormats({
      bold: false,
      italic: false,
      underline: false,
      unorderedList: false,
      orderedList: false,
    });
    const newId = `note-${Date.now()}`;
    const newNote: NoteItem = {
      id: newId,
      title: "",
      content: "",
      plainText: "",
      isPinned: false,
      paperStyle: "dark",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    setNotes((prev) => [newNote, ...prev]);
    setActiveNoteId(newId);
    setActiveEditorField("title");
    setViewMode("editor");

    setTimeout(() => {
      titleInputRef.current?.focus();
    }, 60);
  };

  // Request deleting a specific note from the Notes Home cards
  const handleDeleteNoteById = (noteId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setOpenCardMenuId(null);
    setDeleteTargetNoteId(noteId);
  };

  // Request deleting current note from the Editor View
  const handleDeleteCurrentNote = () => {
    if (!activeNote) return;
    setShowMoreMenu(false);
    setDeleteTargetNoteId(activeNote.id);
  };

  // Copy a specific note's text from the Notes Home cards
  const handleCopyNoteById = (note: NoteItem, e: React.MouseEvent) => {
    e.stopPropagation();
    const plain = note.plainText || getPlainText(note.content);
    const fullText = note.title ? `${note.title}\n\n${plain}` : plain;
    navigator.clipboard?.writeText(fullText).catch(() => {});
    setCopiedCardId(note.id);
    setTimeout(() => setCopiedCardId((curr) => (curr === note.id ? null : curr)), 1600);
    setOpenCardMenuId(null);
  };

  // Confirm and execute note deletion (in-app dialog, works reliably in iframes)
  const handleConfirmDeleteNote = () => {
    const targetId = deleteTargetNoteId;
    if (!targetId) return;

    const wasCurrentEditorNote = viewMode === "editor" && activeNote?.id === targetId;
    if (wasCurrentEditorNote && autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }

    const remaining = notes.filter((n) => n.id !== targetId);
    setNotes(remaining);

    if (activeNoteId === targetId) {
      setActiveNoteId(remaining[0]?.id || "");
    }
    if (detailsTargetNoteId === targetId) {
      setDetailsTargetNoteId(null);
      setShowDetailsModal(false);
    }
    if (openCardMenuId === targetId) {
      setOpenCardMenuId(null);
    }
    setDeleteTargetNoteId(null);

    if (wasCurrentEditorNote) {
      setIsSaved(true);
      setIsFullscreen(false);
      editorSelectionRangeRef.current = null;
      setViewMode("list");
    }
  };

  // Reset proofreading highlights when switching notes
  useEffect(() => {
    setHoveredCorrection(null);
    setShowModelPicker(false);
    setShowLangPicker(false);
    if (editorRef.current) {
      setTimeout(() => {
        if (editorRef.current) {
          const count = editorRef.current.querySelectorAll(".ai-proofread-error, .ai-proofread-missing-caret").length;
          setActiveCorrectionsCount(count);
        }
      }, 50);
    }
  }, [activeNoteId]);

  // Helper to escape regex special characters
  const escapeRegex = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Helper to extract minimal error and prevent highlighting whole sentences
  const extractMinimalError = (orig: string, rep: string) => {
    const origTrimmed = orig.trim();
    const repTrimmed = rep.trim();
    const origWords = origTrimmed.split(/\s+/);
    const repWords = repTrimmed.split(/\s+/);

    if (origWords.length <= 2) {
      return { original: origTrimmed, replacement: repTrimmed };
    }

    let start = 0;
    while (
      start < origWords.length &&
      start < repWords.length &&
      origWords[start].toLowerCase() === repWords[start].toLowerCase()
    ) {
      start++;
    }

    let origEnd = origWords.length - 1;
    let repEnd = repWords.length - 1;
    while (
      origEnd >= start &&
      repEnd >= start &&
      origWords[origEnd].toLowerCase() === repWords[repEnd].toLowerCase()
    ) {
      origEnd--;
      repEnd--;
    }

    const diffOrig = origWords.slice(start, origEnd + 1).join(" ");
    const diffRep = repWords.slice(start, repEnd + 1).join(" ");

    if (diffOrig) {
      return { original: diffOrig, replacement: diffRep };
    }

    return { original: origTrimmed, replacement: repTrimmed };
  };

  // Remove a missing-word caret cleanly without leaving double spaces or stray NBSP behind
  const removeCaretCleanly = (caret: Element) => {
    const prev = caret.previousSibling;
    const next = caret.nextSibling;
    if (prev && prev.nodeType === Node.TEXT_NODE && /\u00A0+$/.test(prev.textContent || "")) {
      const nextText = next?.nodeType === Node.TEXT_NODE ? next.textContent || "" : "";
      const hasFollowingWord = Boolean(nextText) && !/^\s/.test(nextText);
      prev.textContent = (prev.textContent || "").replace(/\u00A0+$/, hasFollowingWord ? " " : "");
    }
    if (next && next.nodeType === Node.TEXT_NODE && /^\u00A0+/.test(next.textContent || "")) {
      const prevText = prev?.nodeType === Node.TEXT_NODE ? prev.textContent || "" : "";
      const hasPrecedingWord = Boolean(prevText) && !/\s$/.test(prevText);
      next.textContent = (next.textContent || "").replace(/^\u00A0+/, hasPrecedingWord ? " " : "");
    }
    if (
      prev &&
      next &&
      prev.nodeType === Node.TEXT_NODE &&
      next.nodeType === Node.TEXT_NODE &&
      /\s$/.test(prev.textContent || "") &&
      /^\s/.test(next.textContent || "")
    ) {
      next.textContent = (next.textContent || "").replace(/^\s+/, "");
    }
    caret.remove();
  };

  // Clear all error highlight spans without replacing text
  const clearCorrectionsInElement = (container: HTMLElement) => {
    const spans = container.querySelectorAll(".ai-proofread-error");
    spans.forEach((span) => {
      const parent = span.parentNode;
      if (parent) {
        parent.replaceChild(document.createTextNode(span.textContent || ""), span);
      }
    });

    const carets = container.querySelectorAll(".ai-proofread-missing-caret");
    carets.forEach((caret) => {
      removeCaretCleanly(caret);
    });

    container.normalize();
  };

  // Helper to check if match in fullText at given index and length is at unicode word boundaries
  const isWordBoundaryMatch = (fullText: string, index: number, length: number): boolean => {
    const isWordChar = (ch: string) => /[\p{L}\p{N}_]/u.test(ch);
    if (index > 0 && isWordChar(fullText[index - 1])) {
      return false;
    }
    const end = index + length;
    if (end < fullText.length && isWordChar(fullText[end])) {
      return false;
    }
    return true;
  };

  // Helper to find whole word match index in content
  const findWordMatchIndex = (content: string, searchPhrase: string): number => {
    if (!content || !searchPhrase) return -1;
    const lowerContent = content.toLowerCase();
    const lowerSearch = searchPhrase.toLowerCase();
    const len = searchPhrase.length;

    let start = 0;
    while (start <= content.length - len) {
      const idx = lowerContent.indexOf(lowerSearch, start);
      if (idx === -1) break;
      if (isWordBoundaryMatch(content, idx, len)) {
        return idx;
      }
      start = idx + 1;
    }
    return -1;
  };

  // Helper to find missing word pair match with strict word boundaries
  const findMissingWordMatch = (content: string, beforeWord: string, afterWord: string) => {
    if (!content) return null;
    if (beforeWord && afterWord) {
      const regex = new RegExp(
        `(?:^|[^\\p{L}\\p{N}])(${escapeRegex(beforeWord)})(\\s+)(${escapeRegex(afterWord)})(?=[^\\p{L}\\p{N}]|$)`,
        "iu"
      );
      const m = regex.exec(content);
      if (m) {
        const matchFullIndex = m.index;
        const fullMatchStr = m[0];
        const beforeWordOffset = fullMatchStr.indexOf(m[1]);
        const actualIndex = matchFullIndex + beforeWordOffset;
        const totalMatchLen = m[1].length + m[2].length + m[3].length;

        return {
          index: actualIndex,
          length: totalMatchLen,
          beforeWord: m[1],
          space: m[2],
          afterWord: m[3],
        };
      }
    } else if (beforeWord) {
      const regex = new RegExp(
        `(?:^|[^\\p{L}\\p{N}])(${escapeRegex(beforeWord)})(?=[^\\p{L}\\p{N}]|$)`,
        "giu"
      );
      let m: RegExpExecArray | null;
      let firstMatch: { index: number; length: number; beforeWord: string; space: string; afterWord: string } | null = null;
      let trailingMatch: { index: number; length: number; beforeWord: string; space: string; afterWord: string } | null = null;
      while ((m = regex.exec(content)) !== null) {
        const matchFullIndex = m.index;
        const fullMatchStr = m[0];
        const beforeWordOffset = fullMatchStr.indexOf(m[1]);
        const idx = matchFullIndex + beforeWordOffset;
        const len = m[1].length;
        const entry = {
          index: idx,
          length: len,
          beforeWord: m[1],
          space: " ",
          afterWord: "",
        };
        if (!firstMatch) firstMatch = entry;
        if (/^\s*(?:$|[.!?…\n])/.test(content.substring(idx + len))) {
          trailingMatch = entry;
        }
      }
      return trailingMatch || firstMatch;
    } else if (afterWord) {
      const regex = new RegExp(
        `(?:^|[^\\p{L}\\p{N}])(${escapeRegex(afterWord)})(?=[^\\p{L}\\p{N}]|$)`,
        "iu"
      );
      const m = regex.exec(content);
      if (m) {
        const matchFullIndex = m.index;
        const fullMatchStr = m[0];
        const afterWordOffset = fullMatchStr.indexOf(m[1]);
        return {
          index: matchFullIndex + afterWordOffset,
          length: m[1].length,
          beforeWord: "",
          space: " ",
          afterWord: m[1],
        };
      }
    }
    return null;
  };

  interface CharMapEntry {
    node: Text;
    offset: number;
  }

  // Build a continuous document text and map each character index back to its DOM Text node & offset
  const buildDocumentTextAndMap = (container: HTMLElement) => {
    const walker = document.createTreeWalker(
      container,
      NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
    );

    let docText = "";
    const charMap: (CharMapEntry | null)[] = [];
    let node: Node | null;

    while ((node = walker.nextNode())) {
      if (node.nodeType === Node.TEXT_NODE) {
        const textNode = node as Text;
        const isProtected = !!textNode.parentElement?.closest(
          ".ai-proofread-error, .ai-proofread-missing-caret"
        );
        const str = textNode.textContent || "";
        for (let i = 0; i < str.length; i++) {
          const ch = str[i] === "\u00A0" ? " " : str[i];
          docText += ch;
          charMap.push(isProtected ? null : { node: textNode, offset: i });
        }
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (el.tagName === "BR") {
          docText += "\n";
          charMap.push(null);
        } else if (el.tagName === "DIV" || el.tagName === "P" || el.tagName === "LI") {
          if (docText.length > 0 && !docText.endsWith("\n")) {
            docText += "\n";
            charMap.push(null);
          }
        }
      }
    }

    return { docText, charMap };
  };

  // Mark corrections in text nodes with character-mapping, context-awareness, and whole-word boundaries
  const markCorrectionsInElement = (container: HTMLElement, corrections: any[]) => {
    clearCorrectionsInElement(container);
    if (!corrections || corrections.length === 0) return 0;

    let count = 0;
    let lastDocIndex = 0;

    corrections.forEach((cor: any, idx: number) => {
      // Rebuild text map for current state of DOM (after any previous insertion)
      const { docText, charMap } = buildDocumentTextAndMap(container);
      if (!docText) return;

      const normToken = (w: string) =>
        (w || "").toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");

      const readNextDocToken = (src: string, fromIdx: number) => {
        let i = fromIdx;
        while (i < src.length && src[i] !== "\n" && !/[\p{L}\p{N}]/u.test(src[i])) i++;
        if (i >= src.length || src[i] === "\n") return null;
        let end = i;
        while (end < src.length && !/\s/.test(src[end])) end++;
        const raw = src.substring(i, end);
        const cleanEndMatch = raw.match(/[^\p{L}\p{N}]+$/u);
        const trimLen = cleanEndMatch ? cleanEndMatch[0].length : 0;
        const wordOnly = trimLen > 0 && trimLen < raw.length ? raw.substring(0, raw.length - trimLen) : raw;
        return { token: wordOnly, start: i, end: i + wordOnly.length };
      };

      let isMissing = cor.type === "missing-word";
      let beforeWord = (cor.beforeWord || "").trim();
      let afterWord = (cor.afterWord || "").trim();
      let replacement = (cor.replacement || "").trim();
      const rawContext = (cor.context || "").replace(/[\u00A0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g, " ").trim();

      // Check if this was an omitted word disguised as a 2-word replacement
      if (!isMissing) {
        const origWords = (cor.original || "").trim().split(/\s+/).filter(Boolean);
        const repWords = replacement.split(/\s+/).filter(Boolean);
        if (
          origWords.length === 2 &&
          repWords.length >= 3 &&
          normToken(origWords[0]) === normToken(repWords[0]) &&
          normToken(origWords[1]) === normToken(repWords[repWords.length - 1])
        ) {
          isMissing = true;
          beforeWord = origWords[0];
          afterWord = origWords[1];
          replacement = repWords.slice(1, repWords.length - 1).join(" ");
        }
      }

      // Infer beforeWord and afterWord ONLY for genuine missing-word corrections
      if (isMissing && (!beforeWord && !afterWord)) {
        const origWords = (cor.original || "").trim().split(/\s+/).filter(Boolean);
        if (origWords.length >= 2) {
          beforeWord = origWords[0];
          afterWord = origWords[origWords.length - 1];
        } else if (origWords.length === 1) {
          beforeWord = origWords[0];
        }
      }

      const minimal = extractMinimalError(cor.original || "", cor.replacement || "");
      const searchPhrase = minimal.original || (cor.original || "").trim();
      if (!isMissing && !searchPhrase) return;

      let matchStart = -1;
      let matchLength = 0;
      let matchedBeforeWord = "";
      let matchedAfterWord = "";

      // STRATEGY 1: Check server-provided startIndex with exact check & fuzzy tolerance
      if (typeof cor.startIndex === "number" && cor.startIndex >= 0) {
        const s = cor.startIndex;
        const e = typeof cor.endIndex === "number" ? cor.endIndex : s + (isMissing ? 0 : searchPhrase.length);

        if (isMissing && (beforeWord || afterWord)) {
          // 1a. Verify exact server slice FIRST so repeated words (e.g. second "Ich") never snap to the first occurrence
          if (e > s && e <= docText.length) {
            const exactSlice = docText.substring(s, e);
            const exactMatch = findMissingWordMatch(exactSlice, beforeWord, afterWord);
            if (exactMatch && exactMatch.index === 0 && exactMatch.length === exactSlice.length) {
              matchStart = s;
              matchLength = exactMatch.length;
              matchedBeforeWord = exactMatch.beforeWord;
              matchedAfterWord = exactMatch.afterWord;
            }
          }
          // 1b. Fuzzy window around server startIndex only if exact slice shifted
          if (matchStart === -1) {
            const winStart = Math.max(0, s - 30);
            const winEnd = Math.min(docText.length, e + 30);
            const winSlice = docText.substring(winStart, winEnd);
            const m = findMissingWordMatch(winSlice, beforeWord, afterWord);
            if (m) {
              matchStart = winStart + m.index;
              matchLength = m.length;
              matchedBeforeWord = m.beforeWord;
              matchedAfterWord = m.afterWord;
            }
          }
        } else if (!isMissing && searchPhrase) {
          // Exact slice check
          if (e <= docText.length) {
            const slice = docText.substring(s, e);
            if (slice.toLowerCase() === searchPhrase.toLowerCase() && isWordBoundaryMatch(docText, s, e - s)) {
              matchStart = s;
              matchLength = e - s;
            }
          }
          // Fuzzy window check (within 35 chars of server index)
          if (matchStart === -1) {
            const winStart = Math.max(0, s - 35);
            const winEnd = Math.min(docText.length, e + 35);
            const winSlice = docText.substring(winStart, winEnd);
            const localIdx = findWordMatchIndex(winSlice, searchPhrase);
            if (localIdx !== -1) {
              matchStart = winStart + localIdx;
              matchLength = searchPhrase.length;
            }
          }
        }
      }

      // STRATEGY 2: Neighbor-anchored patterns from context (guarantees targeting the exact occurrence)
      if (matchStart === -1 && rawContext && !isMissing && searchPhrase) {
        const ctxWords = rawContext.split(/\s+/).filter(Boolean);
        const origLower = searchPhrase.toLowerCase();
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
            const p = `${prevW} ${searchPhrase} ${nextW}`;
            anchorPatterns.push({ pattern: p, offsetInPattern: p.indexOf(searchPhrase) });
          }
          if (nextW) {
            const p = `${searchPhrase} ${nextW}`;
            anchorPatterns.push({ pattern: p, offsetInPattern: 0 });
          }
          if (prevW) {
            const p = `${prevW} ${searchPhrase}`;
            anchorPatterns.push({ pattern: p, offsetInPattern: p.indexOf(searchPhrase) });
          }

          for (const anch of anchorPatterns) {
            const patLower = anch.pattern.toLowerCase();
            const docLower = docText.toLowerCase();
            let aIdx = docLower.indexOf(patLower, lastDocIndex);
            if (aIdx === -1) aIdx = docLower.indexOf(patLower);
            if (aIdx !== -1) {
              matchStart = aIdx + anch.offsetInPattern;
              matchLength = searchPhrase.length;
              break;
            }
          }
        }
      }

      // STRATEGY 3: Whole context range search
      if (matchStart === -1 && rawContext && rawContext.length > 3) {
        const cleanContext = rawContext.replace(/[.,!?;:\s]+$/, "").trim();
        let ctxPos = docText.toLowerCase().indexOf(cleanContext.toLowerCase(), lastDocIndex);
        if (ctxPos === -1) {
          ctxPos = docText.toLowerCase().indexOf(cleanContext.toLowerCase());
        }

        // If context not found directly, try finding by 2-3 key words of context
        if (ctxPos === -1) {
          const words = cleanContext.split(/\s+/).filter((w) => w.length > 2);
          if (words.length >= 2) {
            const probe = words.slice(0, 3).join(" ").toLowerCase();
            ctxPos = docText.toLowerCase().indexOf(probe, lastDocIndex);
            if (ctxPos === -1) ctxPos = docText.toLowerCase().indexOf(probe);
          }
        }

        if (ctxPos !== -1) {
          const ctxWindowLen = Math.max(cleanContext.length + 30, 80);
          const ctxText = docText.substring(ctxPos, ctxPos + ctxWindowLen);

          if (isMissing && (beforeWord || afterWord)) {
            const m = findMissingWordMatch(ctxText, beforeWord, afterWord);
            if (m) {
              matchStart = ctxPos + m.index;
              matchLength = m.length;
              matchedBeforeWord = m.beforeWord;
              matchedAfterWord = m.afterWord;
            }
          } else if (!isMissing && searchPhrase) {
            const idx = findWordMatchIndex(ctxText, searchPhrase);
            if (idx !== -1) {
              matchStart = ctxPos + idx;
              matchLength = searchPhrase.length;
            }
          }
        }
      }

      // STRATEGY 4: Candidate Context Scoring (scores all occurrences by surrounding context words)
      if (matchStart === -1 && rawContext && !isMissing && searchPhrase) {
        const candList: number[] = [];
        const docLower = docText.toLowerCase();
        const origLower = searchPhrase.toLowerCase();
        let pos = 0;
        while (pos <= docText.length - searchPhrase.length) {
          const idx = docLower.indexOf(origLower, pos);
          if (idx === -1) break;
          if (isWordBoundaryMatch(docText, idx, searchPhrase.length)) {
            candList.push(idx);
          }
          pos = idx + 1;
        }

        if (candList.length > 0) {
          const ctxWords = rawContext
            .toLowerCase()
            .split(/\s+/)
            .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
            .filter((w) => w.length > 1 && w !== origLower);

          let bestCand = -1;
          let bestScore = -1;

          for (const cand of candList) {
            const winStart = Math.max(0, cand - 60);
            const winEnd = Math.min(docText.length, cand + searchPhrase.length + 60);
            const winText = docText.substring(winStart, winEnd).toLowerCase();

            let score = 0;
            for (const cw of ctxWords) {
              if (winText.includes(cw)) score += 15;
            }
            if (cand >= lastDocIndex) score += 5;

            if (score > bestScore) {
              bestScore = score;
              bestCand = cand;
            }
          }

          if (bestCand !== -1 && bestScore > 0) {
            matchStart = bestCand;
            matchLength = searchPhrase.length;
          }
        }
      }

      // STRATEGY 5: Search sequentially forward from lastDocIndex
      if (matchStart === -1) {
        if (isMissing && (beforeWord || afterWord)) {
          const sub = docText.substring(lastDocIndex);
          const m = findMissingWordMatch(sub, beforeWord, afterWord);
          if (m) {
            matchStart = lastDocIndex + m.index;
            matchLength = m.length;
            matchedBeforeWord = m.beforeWord;
            matchedAfterWord = m.afterWord;
          }
        } else if (!isMissing && searchPhrase) {
          const idx = findWordMatchIndex(docText.substring(lastDocIndex), searchPhrase);
          if (idx !== -1) {
            matchStart = lastDocIndex + idx;
            matchLength = searchPhrase.length;
          }
        }
      }

      // STRATEGY 6: Final fallback (anywhere in docText)
      if (matchStart === -1) {
        if (isMissing && (beforeWord || afterWord)) {
          const m = findMissingWordMatch(docText, beforeWord, afterWord);
          if (m) {
            matchStart = m.index;
            matchLength = m.length;
            matchedBeforeWord = m.beforeWord;
            matchedAfterWord = m.afterWord;
          }
        } else if (!isMissing && searchPhrase) {
          const idx = findWordMatchIndex(docText, searchPhrase);
          if (idx !== -1) {
            matchStart = idx;
            matchLength = searchPhrase.length;
          }
        }
      }

      // Document-aware sanitizer for missing-word corrections before DOM insertion:
      // Shifts caret forward & strips echoed boundary words so we never produce duplicate text
      if (isMissing && matchStart !== -1 && matchLength > 0) {
        let repTokens = replacement.split(/\s+/).filter(Boolean);
        let curBefore = matchedBeforeWord;
        let curAfter = matchedAfterWord;
        let curStart = matchStart;
        let curEnd = matchStart + matchLength;
        let beforeEndIdx = curBefore ? curStart + curBefore.length : curStart;
        let afterSearchFrom = curBefore && curAfter ? beforeEndIdx : curEnd;

        if (!curBefore && curAfter) {
          afterSearchFrom = curStart;
        }

        // 1. Strip any leading token echoing the word immediately before the caret
        while (
          repTokens.length > 0 &&
          curBefore &&
          normToken(repTokens[0]) &&
          normToken(repTokens[0]) === normToken(curBefore)
        ) {
          repTokens.shift();
        }

        // 2. Shift caret forward past the actual next word if AI echoed it at the start of replacement
        let nextTok = readNextDocToken(docText, afterSearchFrom);
        while (
          repTokens.length >= 2 &&
          nextTok &&
          normToken(repTokens[0]) &&
          normToken(repTokens[0]) === normToken(nextTok.token)
        ) {
          repTokens.shift();
          curBefore = nextTok.token;
          curStart = nextTok.start;
          beforeEndIdx = nextTok.end;
          curEnd = nextTok.end;
          afterSearchFrom = nextTok.end;
          nextTok = readNextDocToken(docText, afterSearchFrom);
        }

        // 3. Strip any trailing token echoing the actual next word right after the caret
        while (
          repTokens.length > 0 &&
          nextTok &&
          normToken(repTokens[repTokens.length - 1]) &&
          normToken(repTokens[repTokens.length - 1]) === normToken(nextTok.token)
        ) {
          repTokens.pop();
        }

        if (repTokens.length === 0) return;

        replacement = repTokens.join(" ");
        matchedBeforeWord = curBefore;
        matchedAfterWord = nextTok && curAfter && normToken(nextTok.token) === normToken(curAfter) ? nextTok.token : "";
        matchStart = curStart;
        matchLength = matchedAfterWord && nextTok ? nextTok.end - curStart : Math.max(1, curEnd - curStart);
      }

      // If position found, locate DOM text node via charMap and insert highlight
      if (matchStart !== -1 && matchLength > 0 && matchStart + matchLength <= charMap.length) {
        const startEntry = charMap[matchStart];
        const endEntry = charMap[matchStart + matchLength - 1];

        if (startEntry && endEntry && startEntry.node === endEntry.node) {
          const targetNode = startEntry.node;
          const nodeOffset = startEntry.offset;
          const textContent = targetNode.textContent || "";
          const beforeText = textContent.substring(0, nodeOffset);
          const matchedText = textContent.substring(nodeOffset, nodeOffset + matchLength);
          const afterText = textContent.substring(nodeOffset + matchLength);
          const parent = targetNode.parentNode;

          if (parent) {
            if (isMissing && (matchedBeforeWord || matchedAfterWord)) {
              const caretSpan = document.createElement("span");
              caretSpan.className = "ai-proofread-missing-caret";
              caretSpan.dataset.errorId = `missing-${Date.now()}-${idx}`;
              caretSpan.dataset.original = matchedAfterWord ? `${matchedBeforeWord} ${matchedAfterWord}`.trim() : matchedBeforeWord;
              caretSpan.dataset.replacement = replacement;
              caretSpan.dataset.explanation = cor.explanation || "";
              caretSpan.dataset.type = "missing-word";
              caretSpan.dataset.beforeWord = matchedBeforeWord;
              caretSpan.dataset.afterWord = matchedAfterWord;
              caretSpan.textContent = "+";
              caretSpan.title = `إضافة: ${replacement}`;

              const frag = document.createDocumentFragment();
              if (beforeText) frag.appendChild(document.createTextNode(beforeText));
              // Use NBSP to glue the + marker to its adjacent word so it never orphans onto an empty line
              if (matchedBeforeWord) frag.appendChild(document.createTextNode(matchedBeforeWord + "\u00A0"));
              frag.appendChild(caretSpan);
              if (matchedAfterWord) {
                frag.appendChild(document.createTextNode((matchedBeforeWord ? " " : "\u00A0") + matchedAfterWord));
              } else if (afterText && !/^\s/.test(afterText) && !/^[.,!?;:]/.test(afterText)) {
                frag.appendChild(document.createTextNode(" "));
              }
              if (afterText) frag.appendChild(document.createTextNode(afterText));
              parent.replaceChild(frag, targetNode);
              count++;
              lastDocIndex = matchStart + matchLength;
            } else if (!isMissing) {
              const span = document.createElement("span");
              const errType = cor.type || "grammar";
              span.className = `ai-proofread-error ai-type-${errType}`;
              span.dataset.errorId = `err-${Date.now()}-${idx}`;
              span.dataset.original = searchPhrase;
              span.dataset.replacement = minimal.replacement;
              span.dataset.explanation = cor.explanation || "";
              span.dataset.type = errType;
              span.textContent = matchedText;

              const fragment = document.createDocumentFragment();
              if (beforeText) fragment.appendChild(document.createTextNode(beforeText));
              fragment.appendChild(span);
              if (afterText) fragment.appendChild(document.createTextNode(afterText));
              parent.replaceChild(fragment, targetNode);
              count++;
              lastDocIndex = matchStart + matchLength;
            }
          }
        }
      }
    });

    return count;
  };

  // Show calm, concise proofreading status without shifting the page
  const showProofreadBanner = (kind: "clean" | "error" | "info", text: string, durationMs = 2600) => {
    if (proofreadTimerRef.current) {
      clearTimeout(proofreadTimerRef.current);
      proofreadTimerRef.current = null;
    }
    setProofreadBanner({ kind, text });
    proofreadTimerRef.current = setTimeout(() => {
      setProofreadBanner(null);
      proofreadTimerRef.current = null;
    }, durationMs);
  };

  const formatErrorCount = (count: number) => {
    if (count === 1) return "خطأ واحد";
    if (count === 2) return "خطآن";
    if (count >= 3 && count <= 10) return `${count} أخطاء`;
    return `${count} خطأ`;
  };

  // Start AI Proofreading request (includes both Title as heading and Body text)
  const handleStartProofread = async () => {
    if (!editorRef.current) return;
    const rawTitle = getCleanTitleText(titleInputRef.current).replace(/[\u00A0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g, " ");
    const rawText = (editorRef.current.innerText || editorRef.current.textContent || "").replace(/[\u00A0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/g, " ");
    if (!rawTitle.trim() && !rawText.trim()) {
      showProofreadBanner("info", "اكتب نصًا أولاً");
      return;
    }

    setIsProofreading(true);
    setShowModelPicker(false);
    setShowLangPicker(false);
    setProofreadBanner(null);

    try {
      const savedKey = localStorage.getItem("settings_gemini_api_key") || "";
      const savedGroqKey = localStorage.getItem("settings_groq_api_key") || "";
      const customKey = localStorage.getItem("custom_api_key") || savedKey;
      const res = await fetch("/api/notes/proofread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: rawTitle,
          text: rawText,
          targetLanguage: proofreadLanguage,
          selectedModel: proofreadModel,
          geminiApiKey: savedKey,
          customApiKey: customKey,
          groqApiKey: savedGroqKey
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "تعذر التدقيق");
      }

      const data = await res.json();
      const corrections = Array.isArray(data.corrections) ? data.corrections : [];

      if (!data.hasErrors || corrections.length === 0) {
        clearAllMarks();
        showProofreadBanner("clean", "النص صحيح", 3200);
        return;
      }

      const titleCorrections = corrections.filter((c: any) => c.field === "title");
      const bodyCorrections = corrections.filter((c: any) => c.field !== "title");

      const titleCount = titleInputRef.current
        ? markCorrectionsInElement(titleInputRef.current, titleCorrections)
        : 0;
      const bodyCount = markCorrectionsInElement(editorRef.current, bodyCorrections);
      const totalCount = titleCount + bodyCount;

      setActiveCorrectionsCount(totalCount);
      triggerAutoSave();

      if (totalCount === 0) {
        showProofreadBanner("clean", "النص صحيح", 3200);
      }
    } catch (err: any) {
      console.error("Proofread failed:", err);
      showProofreadBanner("error", err.message || "تعذر التدقيق", 3200);
    } finally {
      setIsProofreading(false);
    }
  };

  // Read real neighboring words around a missing-word marker, crossing inline and single line-break boundaries
  const getLiveMissingNeighbors = (el: HTMLElement) => {
    let before = (el.dataset.beforeWord || "").trim();
    let after = (el.dataset.afterWord || "").trim();
    const container =
      (titleInputRef.current?.contains(el) ? titleInputRef.current : null) ||
      (editorRef.current?.contains(el) ? editorRef.current : null);

    if (container && (!before || !after)) {
      const scanNeighbor = (dir: "prev" | "next"): string => {
        const walker = document.createTreeWalker(
          container,
          NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT
        );
        walker.currentNode = el;

        let cur: Node | null = null;
        if (dir === "next") {
          while (walker.nextNode()) {
            if (!el.contains(walker.currentNode)) {
              cur = walker.currentNode;
              break;
            }
          }
        } else {
          cur = walker.previousNode();
        }

        let brCount = 0;
        let collected = "";
        while (cur) {
          if (cur.nodeType === Node.ELEMENT_NODE) {
            const elem = cur as HTMLElement;
            const tag = elem.tagName;
            if (tag === "BR") {
              brCount++;
              if (brCount >= 2) break;
              collected = dir === "next" ? collected + " " : " " + collected;
            } else if (tag === "DIV" || tag === "P" || tag === "LI") {
              if (!(elem.textContent || "").trim()) break;
              brCount = 0;
              collected = dir === "next" ? collected + " " : " " + collected;
            }
          } else if (cur.nodeType === Node.TEXT_NODE) {
            const parentEl = cur.parentElement;
            if (!parentEl?.closest(".ai-proofread-missing-caret")) {
              const txt = cur.textContent || "";
              if (txt.trim()) {
                if (dir === "next") {
                  const m = (collected + txt).trimStart().match(/^([^\s]+)/);
                  if (m) return m[1];
                } else {
                  const m = (txt + collected).trimEnd().match(/([^\s]+)$/);
                  if (m) return m[1];
                }
              }
              collected = dir === "next" ? collected + txt : txt + collected;
            }
          }
          cur = dir === "next" ? walker.nextNode() : walker.previousNode();
        }
        return "";
      };

      if (!before) before = scanNeighbor("prev");
      if (!after) after = scanNeighbor("next");
    } else {
      if (!before && el.previousSibling?.textContent) {
        const m = el.previousSibling.textContent.trimEnd().match(/([^\s]+)$/);
        if (m) before = m[1];
      }
      if (!after && el.nextSibling?.textContent) {
        const m = el.nextSibling.textContent.trimStart().match(/^([^\s]+)/);
        if (m) after = m[1];
      }
    }

    return { beforeWord: before, afterWord: after };
  };

  // Scroll to first marked error (checking Title first, then Body) and open its popover
  const focusFirstCorrection = () => {
    const first =
      (titleInputRef.current?.querySelector(".ai-proofread-error, .ai-proofread-missing-caret") as HTMLElement | null) ||
      (editorRef.current?.querySelector(".ai-proofread-error, .ai-proofread-missing-caret") as HTMLElement | null);
    if (!first) return;
    first.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => {
      const rect = first.getBoundingClientRect();
      const isFlipped = rect.top < 235;
      const neighbors = first.classList.contains("ai-proofread-missing-caret")
        ? getLiveMissingNeighbors(first)
        : { beforeWord: first.dataset.beforeWord, afterWord: first.dataset.afterWord };
      setHoveredCorrection({
        id: first.dataset.errorId || "",
        original: first.dataset.original || "",
        replacement: first.dataset.replacement || "",
        explanation: first.dataset.explanation || "",
        type: first.dataset.type || "grammar",
        beforeWord: neighbors.beforeWord,
        afterWord: neighbors.afterWord,
        top: isFlipped ? rect.bottom + 10 : rect.top - 10,
        left: rect.left + rect.width / 2,
        isFlipped,
        element: first,
      });
    }, 180);
  };

  // Editor hover & click interactions for proofread spans and missing word carets
  const handleEditorMouseMove = (e: React.MouseEvent) => {
    if (selectionBubble) return;
    const target = (e.target as HTMLElement).closest(".ai-proofread-error, .ai-proofread-missing-caret") as HTMLElement | null;
    if (target && (target.dataset.original || target.dataset.replacement)) {
      if (popoverCloseTimeoutRef.current) {
        clearTimeout(popoverCloseTimeoutRef.current);
        popoverCloseTimeoutRef.current = null;
      }
      const rect = target.getBoundingClientRect();
      const isFlipped = rect.top < 235;
      const neighbors = target.classList.contains("ai-proofread-missing-caret")
        ? getLiveMissingNeighbors(target)
        : { beforeWord: target.dataset.beforeWord, afterWord: target.dataset.afterWord };
      setHoveredCorrection({
        id: target.dataset.errorId || "",
        original: target.dataset.original || "",
        replacement: target.dataset.replacement || "",
        explanation: target.dataset.explanation || "",
        type: target.dataset.type || "grammar",
        beforeWord: neighbors.beforeWord,
        afterWord: neighbors.afterWord,
        top: isFlipped ? rect.bottom + 10 : rect.top - 10,
        left: rect.left + rect.width / 2,
        isFlipped,
        element: target
      });
    } else {
      if (hoveredCorrection && !popoverCloseTimeoutRef.current) {
        popoverCloseTimeoutRef.current = setTimeout(() => {
          setHoveredCorrection(null);
          popoverCloseTimeoutRef.current = null;
        }, 300);
      }
    }
  };

  const handleEditorClick = (e: React.MouseEvent) => {
    const target = (e.target as HTMLElement).closest(".ai-proofread-error, .ai-proofread-missing-caret") as HTMLElement | null;
    if (target && (target.dataset.original || target.dataset.replacement)) {
      if (popoverCloseTimeoutRef.current) {
        clearTimeout(popoverCloseTimeoutRef.current);
        popoverCloseTimeoutRef.current = null;
      }
      const rect = target.getBoundingClientRect();
      const isFlipped = rect.top < 235;
      const neighbors = target.classList.contains("ai-proofread-missing-caret")
        ? getLiveMissingNeighbors(target)
        : { beforeWord: target.dataset.beforeWord, afterWord: target.dataset.afterWord };
      setHoveredCorrection({
        id: target.dataset.errorId || "",
        original: target.dataset.original || "",
        replacement: target.dataset.replacement || "",
        explanation: target.dataset.explanation || "",
        type: target.dataset.type || "grammar",
        beforeWord: neighbors.beforeWord,
        afterWord: neighbors.afterWord,
        top: isFlipped ? rect.bottom + 10 : rect.top - 10,
        left: rect.left + rect.width / 2,
        isFlipped,
        element: target
      });
    }
  };

  const handleEditorMouseLeave = () => {
    if (hoveredCorrection && !popoverCloseTimeoutRef.current) {
      popoverCloseTimeoutRef.current = setTimeout(() => {
        setHoveredCorrection(null);
        popoverCloseTimeoutRef.current = null;
      }, 350);
    }
  };

  // Helper to replace a missing-word caret cleanly with normalized surrounding spacing
  const replaceMissingCaretWithText = (el: HTMLElement, rawInsert: string) => {
    const parent = el.parentNode;
    if (!parent) return;
    let insertText = (rawInsert || "").trim();
    const prev = el.previousSibling;
    const next = el.nextSibling;
    if (prev && prev.nodeType === Node.TEXT_NODE && /\u00A0+$/.test(prev.textContent || "")) {
      prev.textContent = (prev.textContent || "").replace(/\u00A0+$/, " ");
    }
    if (next && next.nodeType === Node.TEXT_NODE && /^\u00A0+/.test(next.textContent || "")) {
      next.textContent = (next.textContent || "").replace(/^\u00A0+/, " ");
    }
    const prevText = prev?.textContent || "";
    const nextText = next?.textContent || "";
    // Avoid double spaces or missing space between adjacent words
    if (prevText && !/\s$/.test(prevText) && !/^[.,!?;:]/.test(insertText)) {
      insertText = " " + insertText;
    } else if (prevText && /\s$/.test(prevText) && /^[.,!?;:]/.test(insertText) && prev?.nodeType === Node.TEXT_NODE) {
      prev.textContent = prevText.replace(/\s+$/, "");
    }
    if (nextText && !/^\s/.test(nextText) && !/^[.,!?;:]/.test(nextText)) {
      insertText = insertText + " ";
    }
    const textNode = document.createTextNode(insertText);
    parent.replaceChild(textNode, el);
    parent.normalize();
  };

  const countAllActiveCorrections = () => {
    const t = titleInputRef.current?.querySelectorAll(".ai-proofread-error, .ai-proofread-missing-caret").length || 0;
    const b = editorRef.current?.querySelectorAll(".ai-proofread-error, .ai-proofread-missing-caret").length || 0;
    return t + b;
  };

  // Apply single correction (or insert missing word) in either Title or Body
  const applyCorrection = (corr: HoveredCorrectionInfo) => {
    if (!corr.element) return;
    const parent = corr.element.parentNode;
    const isInTitle = Boolean(titleInputRef.current?.contains(corr.element));
    if (parent) {
      const isMissing = corr.type === "missing-word" || corr.element.classList.contains("ai-proofread-missing-caret");
      if (isMissing) {
        replaceMissingCaretWithText(corr.element, corr.replacement);
      } else {
        const textNode = document.createTextNode(corr.replacement);
        parent.replaceChild(textNode, corr.element);
        parent.normalize();
      }
      setHoveredCorrection(null);
      if (isInTitle && titleInputRef.current) {
        handleTitleChange(getCleanTitleText(titleInputRef.current));
      }
      const remaining = countAllActiveCorrections();
      setActiveCorrectionsCount(remaining);
      if (remaining === 0) {
        showProofreadBanner("clean", "النص صحيح", 3200);
      }
      if (!isInTitle) triggerAutoSave();
    }
  };

  // Dismiss single correction (keep original word or remove caret) in either Title or Body
  const dismissCorrection = (corr: HoveredCorrectionInfo) => {
    if (!corr.element) return;
    const parent = corr.element.parentNode;
    const isInTitle = Boolean(titleInputRef.current?.contains(corr.element));
    if (parent) {
      const isMissing = corr.type === "missing-word" || corr.element.classList.contains("ai-proofread-missing-caret");
      if (isMissing) {
        removeCaretCleanly(corr.element);
      } else {
        const originalText = corr.element.textContent || corr.original;
        const textNode = document.createTextNode(originalText);
        parent.replaceChild(textNode, corr.element);
      }
      parent.normalize();
      setHoveredCorrection(null);
      if (isInTitle && titleInputRef.current) {
        handleTitleChange(getCleanTitleText(titleInputRef.current));
      }
      const remaining = countAllActiveCorrections();
      setActiveCorrectionsCount(remaining);
      if (!isInTitle) triggerAutoSave();
    }
  };

  // Apply all corrections at once across both Title and Body
  const applyAllCorrections = () => {
    const applyInside = (container: HTMLElement | null) => {
      if (!container) return false;
      let changed = false;
      const spans = container.querySelectorAll(".ai-proofread-error") as NodeListOf<HTMLElement>;
      spans.forEach((span) => {
        const replacement = span.dataset.replacement;
        if (replacement) {
          span.replaceWith(document.createTextNode(replacement));
          changed = true;
        }
      });
      const carets = container.querySelectorAll(".ai-proofread-missing-caret") as NodeListOf<HTMLElement>;
      carets.forEach((caret) => {
        const replacement = caret.dataset.replacement;
        if (replacement) {
          replaceMissingCaretWithText(caret, replacement);
          changed = true;
        }
      });
      container.normalize();
      return changed;
    };

    const titleChanged = applyInside(titleInputRef.current);
    applyInside(editorRef.current);
    if (titleChanged && titleInputRef.current) {
      handleTitleChange(getCleanTitleText(titleInputRef.current));
    }
    setHoveredCorrection(null);
    setActiveCorrectionsCount(0);
    triggerAutoSave();
    showProofreadBanner("clean", "النص صحيح", 3200);
  };

  // Clear all error highlights without replacing across both Title and Body
  const clearAllMarks = () => {
    if (titleInputRef.current) clearCorrectionsInElement(titleInputRef.current);
    if (editorRef.current) clearCorrectionsInElement(editorRef.current);
    setHoveredCorrection(null);
    setActiveCorrectionsCount(0);
    triggerAutoSave();
  };

  // Track active formatting states for toolbar highlighting
  const updateActiveFormats = useCallback(() => {
    if (typeof document === "undefined" || !editorRef.current) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const node = sel.anchorNode;
    if (!node || !editorRef.current.contains(node)) return;
    try {
      setActiveFormats({
        bold: document.queryCommandState("bold"),
        italic: document.queryCommandState("italic"),
        underline: document.queryCommandState("underline"),
        unorderedList: document.queryCommandState("insertUnorderedList"),
        orderedList: document.queryCommandState("insertOrderedList"),
      });
    } catch {
      // Ignore queryCommandState errors on detached nodes
    }
  }, []);

  // Save current editor selection OR collapsed caret so toolbar actions never lose target
  const saveEditorSelection = useCallback(() => {
    if (typeof window === "undefined" || !editorRef.current) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    try {
      const range = sel.getRangeAt(0);
      if (editorRef.current.contains(range.commonAncestorContainer)) {
        editorSelectionRangeRef.current = range.cloneRange();
        updateActiveFormats();
      }
    } catch {
      // Ignore transient selection errors
    }
  }, [updateActiveFormats]);

  // Formatting execution: applies strictly to selected text if any, otherwise to current caret/block
  const formatText = (command: string, value: string | undefined = undefined) => {
    const editor = editorRef.current;
    if (!editor) return;

    const sel = window.getSelection();
    let targetRange: Range | null = null;

    if (sel && sel.rangeCount > 0) {
      const liveRange = sel.getRangeAt(0);
      if (editor.contains(liveRange.commonAncestorContainer)) {
        targetRange = liveRange.cloneRange();
      }
    }

    if (!targetRange && editorSelectionRangeRef.current) {
      const saved = editorSelectionRangeRef.current;
      if (saved.commonAncestorContainer.isConnected && editor.contains(saved.commonAncestorContainer)) {
        targetRange = saved.cloneRange();
      }
    }

    editor.focus({ preventScroll: true });

    if (sel && targetRange) {
      try {
        sel.removeAllRanges();
        sel.addRange(targetRange);
      } catch {
        // Fallback to current focus position
      }
    }

    document.execCommand(command, false, value);

    // Re-capture selection/caret & update active format indicators
    if (sel && sel.rangeCount > 0) {
      try {
        const afterRange = sel.getRangeAt(0);
        if (editor.contains(afterRange.commonAncestorContainer)) {
          editorSelectionRangeRef.current = afterRange.cloneRange();
        }
      } catch {
        // Ignore transient selection errors
      }
    }

    updateActiveFormats();
    triggerAutoSave();
  };

  // Copy plain text
  const handleCopy = () => {
    if (!activeNote) return;
    const plain = activeNote.plainText || getPlainText(activeNote.content);
    const fullText = activeNote.title ? `${activeNote.title}\n\n${plain}` : plain;
    navigator.clipboard.writeText(fullText);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  // Print
  const handlePrint = () => {
    window.print();
  };

  // Helper to retrieve Piper models per language
  const getPiperModelsForLang = useCallback((langId: string) => {
    const defaultPiperModels: Record<string, Array<{ id: string; name: string; flag: string; desc: string }>> = {
      German: [
        { id: "de_DE-thorsten-medium", name: "Thorsten Medium", flag: "🇩🇪", desc: "ألماني - معتدل متزن" },
        { id: "de_DE-thorsten-high", name: "Thorsten High", flag: "🇩🇪", desc: "ألماني - عالي الدقة وواقعي" },
        { id: "de_DE-kerstin-low", name: "Kerstin Low", flag: "🇩🇪", desc: "ألماني أنثوي - طبيعي وهادئ" },
        { id: "de_DE-amany-medium", name: "Amany Medium", flag: "🇩🇪", desc: "ألماني - نطق تعليمي واضح" },
        { id: "de_DE-pavoque-low", name: "Pavoque Low", flag: "🇩🇪", desc: "ألماني - سريع وخفيف" },
      ],
      Arabic: [
        { id: "ar_JO-kareem-medium", name: "Kareem Medium", flag: "🇸🇦", desc: "عربي فصيح متقن وواضح" },
      ],
      English: [
        { id: "en_US-lessac-medium", name: "Lessac Medium", flag: "🇺🇸", desc: "إنجليزي أمريكي - احترافي" },
        { id: "en_US-bryce-medium", name: "Bryce Medium", flag: "🇺🇸", desc: "إنجليزي هادئ ومريح" },
      ],
      French: [
        { id: "fr_FR-siwis-medium", name: "Siwis Medium", flag: "🇫🇷", desc: "فرنسي متوازن وأصيل" },
      ],
      Spanish: [
        { id: "es_ES-davefx-medium", name: "Dave Medium", flag: "🇪🇸", desc: "إسباني طبيعي واضح" },
      ],
      Italian: [
        { id: "it_IT-riccardo-x_low", name: "Riccardo Low", flag: "🇮🇹", desc: "إيطالي سلس وخفيف" },
      ]
    };

    const defaults = defaultPiperModels[langId] || [];
    const langShort = langId === "German" ? "de" : langId === "Arabic" ? "ar" : langId === "English" ? "en" : langId === "French" ? "fr" : langId === "Spanish" ? "es" : "it";

    const extraInstalled = installedPiperModels
      .filter((m) => m.id.toLowerCase().startsWith(`${langShort}_`) && !defaults.some((d) => d.id === m.id))
      .map((m) => ({ id: m.id, name: m.name || m.id, flag: m.flag || "🧠", desc: "نموذج عصبي محلي" }));

    return [...defaults, ...extraInstalled];
  }, [installedPiperModels]);

  // Handle setting voice model
  const handleSelectVoiceModel = (model: string) => {
    setSelectedVoiceModel(model);
    localStorage.setItem("notes_tts_voice_model", model);
  };

  // Handle setting speech rate
  const handleSetSpeechRate = (rate: number) => {
    setSpeechRate(rate);
    localStorage.setItem("notes_tts_speech_rate", String(rate));
  };

  // Speak selected text via configured voice model (Google TTS, Piper Neural, or Web Speech)
  const speakSelectedText = useCallback(
    (textToSpeak?: string, customModel?: string, customRate?: number, customLang?: string) => {
      const text = textToSpeak || selectionBubble?.text;
      if (!text || typeof window === "undefined") return;

      try {
        // If already speaking and no explicit test text passed, toggle off / stop immediately
        if (isSpeakingSelection && !textToSpeak) {
          if (currentAudioRef.current) {
            const prevAudio = currentAudioRef.current;
            prevAudio.onplay = null;
            prevAudio.onended = null;
            prevAudio.onerror = null;
            prevAudio.pause();
            prevAudio.removeAttribute("src");
            try { prevAudio.load(); } catch {}
            currentAudioRef.current = null;
          }
          if ("speechSynthesis" in window) {
            window.speechSynthesis.cancel();
          }
          setIsSpeakingSelection(false);
          return;
        }

        // Stop any current audio
        if (currentAudioRef.current) {
          const prevAudio = currentAudioRef.current;
          prevAudio.onplay = null;
          prevAudio.onended = null;
          prevAudio.onerror = null;
          prevAudio.pause();
          prevAudio.removeAttribute("src");
          try { prevAudio.load(); } catch {}
          currentAudioRef.current = null;
        }
        if ("speechSynthesis" in window) {
          window.speechSynthesis.cancel();
        }

        // Determine language: If text has Arabic chars, prioritize Arabic, else active note's or custom language
        const hasArabic = /[\u0600-\u06FF]/.test(text);
        const targetLang = customLang || (hasArabic ? "Arabic" : proofreadLanguage);
        const langShort = targetLang === "German" ? "de"
          : targetLang === "Arabic" ? "ar"
          : targetLang === "English" ? "en"
          : targetLang === "French" ? "fr"
          : targetLang === "Spanish" ? "es"
          : targetLang === "Italian" ? "it"
          : "de";
        const langIso = LANG_TO_TTS_CODE[targetLang] || "de-DE";

        const voice = customModel !== undefined ? customModel : selectedVoiceModel;
        const rate = customRate !== undefined ? customRate : speechRate;

        // Fallback or native Web Speech API implementation
        const speakViaWebSpeech = () => {
          if (!("speechSynthesis" in window)) {
            setIsSpeakingSelection(false);
            return;
          }
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(text);
          utterance.lang = langIso;
          utterance.rate = rate;

          if (voice && voice !== "webspeech" && voice !== "google" && !voice.includes("medium") && !voice.includes("high") && !voice.includes("low")) {
            const matched = availableVoices.find((v) => v.voiceURI === voice || v.name === voice);
            if (matched) utterance.voice = matched;
          } else {
            const match = availableVoices.find((v) => v.lang.toLowerCase().startsWith(langShort));
            if (match) utterance.voice = match;
          }

          utterance.onstart = () => setIsSpeakingSelection(true);
          utterance.onend = () => setIsSpeakingSelection(false);
          utterance.onerror = () => setIsSpeakingSelection(false);

          window.speechSynthesis.speak(utterance);
        };

        // Determine if Supertonic 3, Piper model or Google Translate TTS is chosen
        const isSt3 = isSupertonic3Voice(voice);
        const isPiperOrGoogle =
          isSt3 ||
          voice === "google" ||
          voice === "google_tts" ||
          voice?.startsWith("de_") ||
          voice?.startsWith("ar_") ||
          voice?.startsWith("en_") ||
          voice?.startsWith("fr_") ||
          voice?.startsWith("es_") ||
          voice?.startsWith("it_") ||
          voice?.includes("medium") ||
          voice?.includes("high") ||
          voice?.includes("low") ||
          voice?.endsWith(".onnx");

        if (isPiperOrGoogle) {
          setIsSpeakingSelection(true);

          // Language mismatch safety check (Supertonic 3 natively supports 31 languages)
          let effectiveVoice = voice;
          if (!isSt3) {
            if (effectiveVoice.startsWith("de_") && langShort !== "de") {
              effectiveVoice = langShort === "ar" ? "ar_JO-kareem-medium" : langShort === "en" ? "en_US-lessac-medium" : "google";
            } else if (effectiveVoice.startsWith("ar_") && langShort !== "ar") {
              effectiveVoice = langShort === "de" ? "de_DE-thorsten-medium" : langShort === "en" ? "en_US-lessac-medium" : "google";
            }
          }

          const st3Param = isSt3 ? buildSupertonic3QueryParams() : "";
          const voiceParam = `&voice=${encodeURIComponent(effectiveVoice)}`;
          const ttsUrl = `/api/tts?text=${encodeURIComponent(text)}&lang=${langShort}${voiceParam}${st3Param}`;

          const audio = new Audio(ttsUrl);
          audio.playbackRate = rate;
          currentAudioRef.current = audio;

          audio.onplay = () => {
            setIsSpeakingSelection(true);
          };
          audio.onended = () => {
            setIsSpeakingSelection(false);
            currentAudioRef.current = null;
          };
          audio.onerror = () => {
            if (isSt3) {
              console.warn("Supertonic 3 TTS Audio failed cleanly without silent fallback");
              setIsSpeakingSelection(false);
              currentAudioRef.current = null;
              return;
            }
            console.warn("TTS Audio endpoint failed, falling back to Web Speech API");
            speakViaWebSpeech();
          };

          audio.play().catch((err) => {
            if (isSt3) {
              console.warn("Supertonic 3 audio playback rejected:", err);
              setIsSpeakingSelection(false);
              currentAudioRef.current = null;
              return;
            }
            console.warn("Audio playback rejected, falling back to Web Speech API:", err);
            speakViaWebSpeech();
          });
          return;
        }

        // WebSpeech API
        speakViaWebSpeech();
      } catch (err) {
        console.error("Speech synthesis error:", err);
        setIsSpeakingSelection(false);
      }
    },
    [selectionBubble, isSpeakingSelection, proofreadLanguage, selectedVoiceModel, speechRate, availableVoices]
  );

  // Test voice sample in settings modal
  const handleTestVoiceInModal = (modelToTest?: string) => {
    const model = modelToTest || selectedVoiceModel;
    const testTexts: Record<string, string> = {
      German: "Guten Tag! Dies ist eine Hörprobe für die ausgewählte Stimme.",
      Arabic: "مرحباً بك! هذا اختبار صوتي واضح للنموذج المختار للنطق.",
      English: "Hello! This is a voice sample for your chosen speech model.",
      French: "Bonjour! Ceci est un échantillon vocal pour le modèle choisi.",
      Spanish: "¡Hola! Esta es una prueba de voz para el modelo seleccionado.",
      Italian: "Ciao! Questo è un test vocale per il modello selezionato."
    };
    const sample = testTexts[testVoiceLang] || testTexts["German"];
    setIsTestingVoice(true);
    speakSelectedText(sample, model, speechRate, testVoiceLang);
    setTimeout(() => {
      setIsTestingVoice(false);
    }, 3500);
  };

  // Copy selected text to clipboard
  const handleCopySelection = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectionBubble?.text) return;
    navigator.clipboard.writeText(selectionBubble.text);
    setSelectionCopied(true);
    setTimeout(() => setSelectionCopied(false), 2000);
  };

  // Inspect current user text selection on paper/editor
  const checkSelection = useCallback(() => {
    if (typeof window === "undefined") return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      setSelectionBubble(null);
      setIsTranslateOpen(false);
      return;
    }

    const text = sel.toString().trim();
    if (!text || text.length === 0) {
      setSelectionBubble(null);
      setIsTranslateOpen(false);
      return;
    }

    const sheet = document.getElementById("printable-paper-sheet");
    if (!sheet) {
      setSelectionBubble(null);
      setIsTranslateOpen(false);
      return;
    }

    const anchor = sel.anchorNode;
    const focus = sel.focusNode;
    const isInside =
      (anchor && sheet.contains(anchor)) ||
      (focus && sheet.contains(focus));

    if (!isInside) {
      setSelectionBubble(null);
      setIsTranslateOpen(false);
      return;
    }

    try {
      const range = sel.getRangeAt(0);
      savedRangeRef.current = range.cloneRange();
      const rect = range.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) {
        setSelectionBubble(null);
        setIsTranslateOpen(false);
        return;
      }

      // If near top of screen, place bubble beneath selection; else above
      const isFlipped = rect.top < 85;
      const top = isFlipped ? rect.bottom + 8 : rect.top - 8;
      const left = rect.left + rect.width / 2;

      setSelectionBubble((prev) => {
        if (prev && prev.text !== text) {
          setIsTranslateOpen(false);
          setTranslationState(null);
        }
        return {
          text,
          top,
          left,
          isFlipped,
          rectTop: rect.top,
          rectBottom: rect.bottom,
          rectLeft: rect.left,
          rectRight: rect.right,
          rectWidth: rect.width,
        };
      });
    } catch (e) {
      setSelectionBubble(null);
      setIsTranslateOpen(false);
    }
  }, []);

  // Perform official Google Translate query (free Google GTX API, strictly non-AI)
  const handleTranslateGoogle = useCallback(
    async (textToTranslate?: string, srcLang?: string, tgtLang?: string) => {
      const text = (textToTranslate || selectionBubble?.text || customTranslateInput || "").trim();
      if (!text) return;

      const hasArabic = /[\u0600-\u06FF]/.test(text);
      const defaultSrc = srcLang !== undefined ? srcLang : (hasArabic ? "ar" : "auto");
      const defaultTgt = tgtLang !== undefined
        ? tgtLang
        : (hasArabic
            ? (LANG_TO_GOOGLE_CODE[proofreadLanguage] || "de")
            : "ar");

      setIsTranslateOpen(true);
      setTranslationState({
        originalText: text,
        translatedText: "",
        sourceLang: defaultSrc,
        targetLang: defaultTgt,
        isLoading: true,
        error: undefined
      });

      try {
        // 1. Direct browser fetch to Google Translate (client=dict-chrome-ex has Access-Control-Allow-Origin: * and avoids 429 rate limit)
        try {
          const gtxUrl = `https://translate.googleapis.com/translate_a/t?client=dict-chrome-ex&sl=${encodeURIComponent(defaultSrc)}&tl=${encodeURIComponent(defaultTgt)}&q=${encodeURIComponent(text)}`;
          const gtxRes = await fetch(gtxUrl);
          if (gtxRes.ok) {
            const gtxData = await gtxRes.json();
            let translated = "";
            let detectedSource = defaultSrc;

            if (Array.isArray(gtxData)) {
              if (Array.isArray(gtxData[0])) {
                translated = (typeof gtxData[0][0] === "string" ? gtxData[0][0] : "") || "";
                if (gtxData[0][1] && typeof gtxData[0][1] === "string") {
                  detectedSource = gtxData[0][1];
                }
              } else if (typeof gtxData[0] === "string") {
                translated = gtxData[0];
              }
            } else if (typeof gtxData === "string") {
              translated = gtxData;
            }

            if (translated) {
              setTranslationState({
                originalText: text,
                translatedText: translated,
                sourceLang: detectedSource,
                targetLang: defaultTgt,
                isLoading: false
              });
              return;
            }
          }
        } catch (directErr) {
          // Fallback to server proxy below if browser network blocks direct call
        }

        // 2. Server-side Google Translate proxy fallback
        const res = await fetch(
          `/api/translate?text=${encodeURIComponent(text)}&sl=${encodeURIComponent(defaultSrc)}&tl=${encodeURIComponent(defaultTgt)}`
        );
        if (res.ok) {
          const data = await res.json();
          if (data && data.translatedText) {
            setTranslationState({
              originalText: text,
              translatedText: data.translatedText,
              sourceLang: data.sourceLang || defaultSrc,
              targetLang: defaultTgt,
              isLoading: false
            });
            return;
          }
        }

        throw new Error("تعذر جلب الترجمة من Google Translate");
      } catch (err: any) {
        console.error("Google Translation error:", err);
        setTranslationState((prev) =>
          prev
            ? {
                ...prev,
                isLoading: false,
                error: "تعذر الاتصال بخدمة الترجمة. يرجى التحقق من الاتصال بالإنترنت."
              }
            : null
        );
      }
    },
    [selectionBubble, customTranslateInput, proofreadLanguage]
  );

  // Swap translation languages (e.g. DE -> AR to AR -> DE)
  const handleSwapTranslationLanguages = () => {
    if (!translationState) return;
    const currentSrc = translationState.sourceLang === "auto"
      ? (/[\u0600-\u06FF]/.test(translationState.originalText) ? "ar" : (LANG_TO_GOOGLE_CODE[proofreadLanguage] || "de"))
      : translationState.sourceLang;
    const currentTgt = translationState.targetLang;

    const newSrc = currentTgt;
    const newTgt = currentSrc;

    handleTranslateGoogle(translationState.originalText, newSrc, newTgt);
  };

  // Change translation target language
  const handleChangeTranslationTargetLang = (newTgt: string) => {
    if (!translationState) return;
    handleTranslateGoogle(translationState.originalText, translationState.sourceLang, newTgt);
  };

  // Replace selected text with translated text
  const handleReplaceSelectionWithTranslation = () => {
    if (!translationState?.translatedText || !editorRef.current) return;
    try {
      editorRef.current.focus();
      if (savedRangeRef.current) {
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          sel.addRange(savedRangeRef.current);
        }
      }
      document.execCommand("insertText", false, translationState.translatedText);
      triggerAutoSave();
    } catch (e) {
      console.warn("Could not replace text with translation:", e);
    }
    setSelectionBubble(null);
    setIsTranslateOpen(false);
  };

  // Insert translation after selected text
  const handleInsertTranslationAfter = () => {
    if (!translationState?.translatedText || !editorRef.current) return;
    try {
      editorRef.current.focus();
      if (savedRangeRef.current) {
        const sel = window.getSelection();
        if (sel) {
          sel.removeAllRanges();
          const r = savedRangeRef.current.cloneRange();
          r.collapse(false);
          sel.addRange(r);
        }
      }
      document.execCommand("insertText", false, ` (${translationState.translatedText})`);
      triggerAutoSave();
    } catch (e) {
      console.warn("Could not insert translation:", e);
    }
    setSelectionBubble(null);
    setIsTranslateOpen(false);
  };

  // Copy translated text to clipboard
  const handleCopyTranslation = () => {
    if (!translationState?.translatedText) return;
    navigator.clipboard.writeText(translationState.translatedText);
    setTranslationCopied(true);
    setTimeout(() => setTranslationCopied(false), 2000);
  };

  // Speak translation using configured voice
  const handleSpeakTranslation = () => {
    if (!translationState?.translatedText) return;
    const tgt = translationState.targetLang;
    const tgtName = tgt === "ar" ? "Arabic"
      : tgt === "de" ? "German"
      : tgt === "en" ? "English"
      : tgt === "fr" ? "French"
      : tgt === "es" ? "Spanish"
      : tgt === "it" ? "Italian"
      : "German";
    speakSelectedText(translationState.translatedText, undefined, undefined, tgtName);
  };

  // Duplicate current line (or selected lines) down on Shift + Ctrl/Cmd/Alt + ArrowDown
  const handleDuplicateLineDown = useCallback((e?: React.KeyboardEvent | KeyboardEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    if (!editorRef.current) return;
    const editor = editorRef.current;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;

    const range = sel.getRangeAt(0);
    // Ensure selection is inside the editor
    if (!editor.contains(range.startContainer) && !editor.contains(range.endContainer)) {
      return;
    }

    // Helper to calculate character offset of cursor relative to a block node
    const getCharOffset = (root: Node, targetNode: Node, targetOffset: number): number => {
      let charCount = 0;
      let found = false;
      const walk = (node: Node) => {
        if (found) return;
        if (node === targetNode) {
          charCount += targetOffset;
          found = true;
          return;
        }
        if (node.nodeType === Node.TEXT_NODE) {
          charCount += (node.textContent || "").length;
        } else {
          for (let i = 0; i < node.childNodes.length; i++) {
            walk(node.childNodes[i]);
            if (found) return;
          }
        }
      };
      walk(root);
      return charCount;
    };

    // Helper to restore character offset inside a cloned block node
    const setCharOffset = (root: Node, targetOffset: number) => {
      let charCount = 0;
      let placed = false;
      const s = window.getSelection();
      if (!s) return;

      const walk = (node: Node) => {
        if (placed) return;
        if (node.nodeType === Node.TEXT_NODE) {
          const len = (node.textContent || "").length;
          if (charCount + len >= targetOffset) {
            const offset = Math.min(len, Math.max(0, targetOffset - charCount));
            const newRange = document.createRange();
            newRange.setStart(node, offset);
            newRange.collapse(true);
            s.removeAllRanges();
            s.addRange(newRange);
            placed = true;
            return;
          }
          charCount += len;
        } else {
          for (let i = 0; i < node.childNodes.length; i++) {
            walk(node.childNodes[i]);
            if (placed) return;
          }
        }
      };

      walk(root);
      if (!placed) {
        const newRange = document.createRange();
        newRange.selectNodeContents(root);
        newRange.collapse(false);
        s.removeAllRanges();
        s.addRange(newRange);
      }
      editor.focus();
    };

    // Clean cloned node of any AI proofreading markers or temporary IDs
    const cleanClonedElement = (node: Node) => {
      if (node instanceof HTMLElement) {
        node.removeAttribute("id");
        const missingCarets = node.querySelectorAll(".ai-proofread-missing-caret");
        missingCarets.forEach((c) => c.remove());
        const errorSpans = node.querySelectorAll(".ai-proofread-error");
        errorSpans.forEach((span) => {
          const text = span.textContent || "";
          span.replaceWith(document.createTextNode(text));
        });
      }
    };

    // 1. Identify direct child nodes of editor that bound the selection
    let startChild: Node | null = range.startContainer;
    while (startChild && startChild.parentNode !== editor) {
      startChild = startChild.parentNode;
    }

    let endChild: Node | null = range.endContainer;
    while (endChild && endChild.parentNode !== editor) {
      endChild = endChild.parentNode;
    }

    // If editor itself is the start/end container
    if (!startChild) {
      if (range.startContainer === editor && editor.childNodes.length > 0) {
        startChild = editor.childNodes[Math.min(range.startOffset, editor.childNodes.length - 1)];
      } else {
        startChild = editor.firstChild;
      }
    }
    if (!endChild) {
      if (range.endContainer === editor && editor.childNodes.length > 0) {
        endChild = editor.childNodes[Math.min(range.endOffset, editor.childNodes.length - 1)];
      } else {
        endChild = startChild;
      }
    }

    if (!startChild || !endChild) {
      editor.innerHTML = "<div><br></div><div><br></div>";
      triggerAutoSave();
      return;
    }

    // CASE A: Standard block children (e.g. <div>Line 1</div><div>Line 2</div> or <p>...</p>)
    const isBlockElement = (n: Node) =>
      n.nodeType === Node.ELEMENT_NODE &&
      /^(DIV|P|LI|H[1-6]|BLOCKQUOTE|PRE)$/i.test((n as HTMLElement).tagName);

    if (isBlockElement(startChild)) {
      // Collect all blocks in selection from startChild to endChild
      const blocksToDuplicate: Node[] = [];
      let curr: Node | null = startChild;
      let foundEnd = false;

      while (curr) {
        blocksToDuplicate.push(curr);
        if (curr === endChild) {
          foundEnd = true;
          break;
        }
        curr = curr.nextSibling;
      }

      if (!foundEnd) {
        blocksToDuplicate.length = 0;
        blocksToDuplicate.push(startChild);
      }

      // Record cursor offset in the primary block
      const startOffsetInBlock = getCharOffset(startChild, range.startContainer, range.startOffset);

      // Clone each block
      const clones = blocksToDuplicate.map((b) => {
        const cl = b.cloneNode(true);
        cleanClonedElement(cl);
        return cl;
      });

      // Insert clones immediately after the last block
      const insertAnchor = blocksToDuplicate[blocksToDuplicate.length - 1];
      const insertRef = insertAnchor.nextSibling;

      clones.forEach((clonedBlock) => {
        editor.insertBefore(clonedBlock, insertRef);
      });

      // Set caret into the first cloned block at the same relative offset
      if (clones.length > 0) {
        setCharOffset(clones[0], startOffsetInBlock);
      }

      triggerAutoSave();
      return;
    }

    // CASE B: Inline nodes separated by <br> or raw text directly inside editor
    const parentContainer = (startChild.parentNode === editor) ? editor : (startChild.parentElement || editor);
    const childList = Array.from(parentContainer.childNodes);

    const startIndex = childList.indexOf(startChild as ChildNode);
    const endIndex = childList.indexOf(endChild as ChildNode);

    const actualStart = Math.min(startIndex !== -1 ? startIndex : 0, endIndex !== -1 ? endIndex : 0);
    const actualEnd = Math.max(startIndex !== -1 ? startIndex : 0, endIndex !== -1 ? endIndex : childList.length - 1);

    // Expand backwards to the nearest <br> or beginning of container
    let lineStart = actualStart;
    while (lineStart > 0 && childList[lineStart - 1].nodeName !== "BR") {
      lineStart--;
    }

    // Expand forwards to the nearest <br> or end of container
    let lineEnd = actualEnd;
    while (lineEnd < childList.length - 1 && childList[lineEnd].nodeName !== "BR") {
      lineEnd++;
    }

    const lineHasTrailingBr = childList[lineEnd].nodeName === "BR";
    const lineContentEnd = lineHasTrailingBr ? lineEnd - 1 : lineEnd;

    // Collect nodes of the line
    const nodesToClone: Node[] = [];
    for (let i = lineStart; i <= lineContentEnd; i++) {
      nodesToClone.push(childList[i]);
    }

    // Clone the nodes
    const clonedLineNodes = nodesToClone.map((n) => {
      const cl = n.cloneNode(true);
      cleanClonedElement(cl);
      return cl;
    });

    // Create fragment with new line break
    const fragment = document.createDocumentFragment();
    if (!lineHasTrailingBr) {
      fragment.appendChild(document.createElement("br"));
    }
    clonedLineNodes.forEach((node) => fragment.appendChild(node));
    if (lineHasTrailingBr) {
      fragment.appendChild(document.createElement("br"));
    }

    const anchorNode = childList[lineEnd];
    if (anchorNode.nextSibling) {
      parentContainer.insertBefore(fragment, anchorNode.nextSibling);
    } else {
      parentContainer.appendChild(fragment);
    }

    // Set cursor to start of cloned nodes
    if (clonedLineNodes.length > 0) {
      const firstCloned = clonedLineNodes[0];
      const newRange = document.createRange();
      newRange.setStart(firstCloned, 0);
      newRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(newRange);
      editor.focus();
    }

    triggerAutoSave();
  }, [triggerAutoSave]);

  // Handle keydown directly on the editor element
  const handleEditorKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const isDown = e.key === "ArrowDown" || e.code === "ArrowDown";
      const hasShift = e.shiftKey;
      const hasCtrlOrCmd = e.ctrlKey || e.metaKey;
      const hasAlt = e.altKey;

      if (isDown && hasShift && (hasCtrlOrCmd || hasAlt)) {
        handleDuplicateLineDown(e);
      }
    },
    [handleDuplicateLineDown]
  );

  // Selection change listener effect
  useEffect(() => {
    const handleSelectionChange = () => {
      saveEditorSelection();
      if (selectionTimeoutRef.current) {
        clearTimeout(selectionTimeoutRef.current);
      }
      selectionTimeoutRef.current = setTimeout(() => {
        checkSelection();
      }, 120);
    };

    const handlePointerEnd = () => {
      if (selectionTimeoutRef.current) {
        clearTimeout(selectionTimeoutRef.current);
      }
      selectionTimeoutRef.current = setTimeout(() => {
        checkSelection();
      }, 40);
    };

    const handleScrollOrResize = () => {
      checkSelection();
    };

    const handleDocumentPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (bubbleRef.current && !bubbleRef.current.contains(target)) {
        // Dismiss bubble and translation if clicking outside, unless clicking within a modal
        const isInsideModal = (target as HTMLElement).closest?.("[role='dialog'], .modal-overlay, #voice-settings-modal, #google-translate-modal");
        if (!isInsideModal) {
          setSelectionBubble(null);
          setIsTranslateOpen(false);
        }
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectionBubble(null);
        setIsTranslateOpen(false);
      }

      // Check for Shift + Ctrl/Cmd/Alt + ArrowDown to duplicate line down
      const isDown = e.key === "ArrowDown" || e.code === "ArrowDown";
      const hasShift = e.shiftKey;
      const hasCtrlOrCmd = e.ctrlKey || e.metaKey;
      const hasAlt = e.altKey;

      if (isDown && hasShift && (hasCtrlOrCmd || hasAlt)) {
        if (
          editorRef.current &&
          (editorRef.current.contains(document.activeElement) ||
            editorRef.current.contains(window.getSelection()?.anchorNode || null))
        ) {
          handleDuplicateLineDown(e);
        }
      }
    };

    document.addEventListener("selectionchange", handleSelectionChange);
    document.addEventListener("mouseup", handlePointerEnd);
    document.addEventListener("touchend", handlePointerEnd);
    document.addEventListener("mousedown", handleDocumentPointerDown);
    document.addEventListener("touchstart", handleDocumentPointerDown, { passive: true });
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleScrollOrResize, { passive: true });
    window.addEventListener("scroll", handleScrollOrResize, { passive: true, capture: true });

    return () => {
      if (selectionTimeoutRef.current) {
        clearTimeout(selectionTimeoutRef.current);
      }
      document.removeEventListener("selectionchange", handleSelectionChange);
      document.removeEventListener("mouseup", handlePointerEnd);
      document.removeEventListener("touchend", handlePointerEnd);
      document.removeEventListener("mousedown", handleDocumentPointerDown);
      document.removeEventListener("touchstart", handleDocumentPointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [checkSelection, saveEditorSelection]);

  const rawPaperStyle = activeNote?.paperStyle || "dark";
  const currentPaperStyle: PaperStyle = useDarkPaper
    ? "dark"
    : rawPaperStyle === "dark" || rawPaperStyle === "white"
    ? "ruled"
    : rawPaperStyle;
  const isDarkPaper = currentPaperStyle === "dark";

  const handleSelectPaperStyle = (style: PaperStyle) => {
    if (style === "dark") {
      setUseDarkPaper(true);
      try {
        localStorage.setItem("notes_use_dark_paper", "true");
      } catch {}
    } else {
      setUseDarkPaper(false);
      try {
        localStorage.setItem("notes_use_dark_paper", "false");
      } catch {}
    }
    setPaperStyle(style);
  };

  const handleToggleDarkPaper = () => {
    const nextDark = !useDarkPaper;
    setUseDarkPaper(nextDark);
    try {
      localStorage.setItem("notes_use_dark_paper", String(nextDark));
    } catch {}
    if (!nextDark && (rawPaperStyle === "dark" || rawPaperStyle === "white")) {
      setPaperStyle("ruled");
    }
  };

  const closeAllToolbarPopovers = () => {
    setShowTextColorPicker(false);
    setShowHighlightPicker(false);
    setShowPaperSettings(false);
    setShowLangPicker(false);
    setShowModelPicker(false);
    setShowMoreMenu(false);
    setShowDetailsModal(false);
    setOpenCardMenuId(null);
  };

  return (
    <main
      id="writings-workspace-root"
      className={`flex-1 flex flex-col overflow-hidden bg-[#121316] text-[#F3F4F6] font-['IBM_Plex_Sans_Arabic','Tajawal',system-ui,sans-serif] ${
        isFullscreen
          ? "fixed top-[var(--app-offset-top,0px)] inset-x-0 z-50 h-[var(--app-height)] w-full pb-[env(safe-area-inset-bottom)]"
          : "relative h-full min-h-0"
      }`}
      dir="rtl"
    >
      {/* ================================================================= */}
      {/* VIEW A: WRITINGS HOME GALLERY (List + External "New Note" CTA)    */}
      {/* ================================================================= */}
      {viewMode === "list" ? (
        <>
          <header className="h-14 bg-[#121316]/90 backdrop-blur-md border-b border-white/[0.06] px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0 select-none z-30">
            <div className="flex items-center gap-2.5 min-w-0">
              {onToggleSidebar && (
                <button
                  type="button"
                  onClick={onToggleSidebar}
                  className="md:hidden w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer shrink-0"
                  title="القائمة"
                  aria-label="القائمة"
                >
                  <Menu className="w-4.5 h-4.5" />
                </button>
              )}
              <BookOpen className="w-4.5 h-4.5 text-[#5EC6F2] shrink-0" />
              <h1 className="text-[15px] font-semibold text-[#F3F4F6] truncate">
                الكتابات
              </h1>
              {notes.length > 0 && (
                <span className="text-xs text-[#6B7280] tabular-nums shrink-0">
                  {notes.length}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleCreateNewNote}
              className="h-9 px-3.5 rounded-xl bg-[#5EC6F2] hover:bg-[#77D2F7] active:scale-[0.98] text-[#0E171D] text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
              aria-label="ورقة جديدة"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>ورقة جديدة</span>
            </button>
          </header>

          <div className="flex-1 overflow-y-auto custom-scrollbar">
            <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
              {notes.length === 0 ? (
                <div className="flex flex-col items-center justify-center text-center py-20 sm:py-28">
                  <div className="w-14 h-14 rounded-2xl bg-[#16181D] border border-white/[0.07] flex items-center justify-center mb-4">
                    <BookOpen className="w-6 h-6 text-[#5EC6F2]/80" />
                  </div>
                  <h2 className="text-base font-semibold text-[#F3F4F6] mb-1.5">
                    لا توجد كتابات بعد
                  </h2>
                  <p className="text-xs text-[#7D8590] max-w-xs mb-6 leading-relaxed">
                    أنشئ ورقة جديدة وابدأ الكتابة بحرية مع أدوات التنسيق والتدقيق والترجمة.
                  </p>
                  <button
                    type="button"
                    onClick={handleCreateNewNote}
                    className="h-10 px-5 rounded-xl bg-[#5EC6F2] hover:bg-[#77D2F7] active:scale-[0.98] text-[#0E171D] text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>ورقة جديدة</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {notes.map((note) => {
                    const displayTitle = note.title.trim() || "ورقة بدون عنوان";
                    const plainBody = (note.plainText?.trim() || getPlainText(note.content).trim());
                    const snippet = plainBody || "ورقة فارغة...";
                    const isMenuOpen = openCardMenuId === note.id;

                    return (
                      <div
                        key={note.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          if (isMenuOpen) {
                            setOpenCardMenuId(null);
                            return;
                          }
                          handleOpenNote(note.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            handleOpenNote(note.id);
                          }
                        }}
                        className={`relative group flex flex-col justify-start text-right bg-[#16181D] hover:bg-[#1A1D24] border border-white/[0.07] hover:border-white/[0.15] rounded-2xl p-4 sm:p-5 transition-all cursor-pointer min-h-[108px] focus:outline-none focus:border-[#5EC6F2]/50 ${
                          isMenuOpen ? "z-30 border-white/[0.18]" : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3
                            className={`text-sm font-semibold truncate leading-snug pt-0.5 ${
                              note.title.trim() ? "text-[#F3F4F6]" : "text-[#9CA3AF]"
                            }`}
                          >
                            {displayTitle}
                          </h3>

                          <div
                            className="relative shrink-0 -mt-1 -ml-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenCardMenuId(isMenuOpen ? null : note.id);
                              }}
                              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                                isMenuOpen
                                  ? "bg-white/[0.12] text-white"
                                  : "text-[#8B93A1] hover:text-white hover:bg-white/[0.08]"
                              }`}
                              title="خيارات الورقة"
                              aria-label="خيارات الورقة"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                            </button>

                            {isMenuOpen && (
                              <>
                                <div
                                  className="fixed inset-0 z-30"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setOpenCardMenuId(null);
                                  }}
                                />
                                <div
                                  className="absolute left-0 top-full mt-1.5 w-48 bg-[#1B1E24] border border-white/[0.1] rounded-2xl shadow-2xl p-1.5 z-40 text-right animate-in fade-in zoom-in-95"
                                  dir="rtl"
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenCardMenuId(null);
                                      handleOpenNote(note.id);
                                    }}
                                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                                  >
                                    <FileText className="w-4 h-4 text-[#9CA3AF]" />
                                    <span>فتح الورقة</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setOpenCardMenuId(null);
                                      setDetailsTargetNoteId(note.id);
                                      setShowDetailsModal(true);
                                    }}
                                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                                  >
                                    <Info className="w-4 h-4 text-[#9CA3AF]" />
                                    <span>التفاصيل</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => handleCopyNoteById(note, e)}
                                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                                  >
                                    {copiedCardId === note.id ? (
                                      <Check className="w-4 h-4 text-emerald-400" />
                                    ) : (
                                      <Copy className="w-4 h-4 text-[#9CA3AF]" />
                                    )}
                                    <span>نسخ النص</span>
                                  </button>
                                  <div className="my-1 border-t border-white/[0.07]" />
                                  <button
                                    type="button"
                                    onClick={(e) => handleDeleteNoteById(note.id, e)}
                                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-rose-400 hover:bg-rose-500/12 transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                    <span>حذف الورقة</span>
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                        <p
                          className={`text-xs leading-relaxed line-clamp-2 mt-1.5 ${
                            plainBody ? "text-[#8B93A1]" : "text-[#525866]"
                          }`}
                        >
                          {snippet}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          {/* ================================================================= */}
          {/* VIEW B: FOCUSED EDITOR HEADER                                     */}
          {/* ================================================================= */}
          <header className="h-14 bg-[#121316]/90 backdrop-blur-md border-b border-white/[0.06] px-3 sm:px-5 flex items-center justify-between gap-2 shrink-0 select-none z-30">
            {/* Start Group (Right in RTL): Back to Writings Home + quiet title */}
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={handleBackToList}
                className="h-8 px-2 rounded-lg flex items-center gap-1 text-[#9CA3AF] hover:text-white hover:bg-white/[0.07] active:scale-95 transition-all cursor-pointer shrink-0"
                title="العودة إلى الكتابات"
                aria-label="العودة إلى الكتابات"
              >
                <ChevronRight className="w-4.5 h-4.5" />
                <span className="text-xs font-medium">الكتابات</span>
              </button>

              {activeNote?.title.trim() && (
                <>
                  <span className="hidden sm:inline text-white/[0.14] text-xs select-none">/</span>
                  <span className="hidden sm:inline text-xs text-[#7D8590] truncate max-w-[220px]">
                    {activeNote.title.trim()}
                  </span>
                </>
              )}
              {!isSaved && (
                <Loader2
                  className="w-3.5 h-3.5 animate-spin text-[#6B7280] shrink-0"
                  aria-label="جارٍ الحفظ"
                />
              )}
            </div>

            {/* End Group (Left in RTL): Morphing Proofread Control, Translate, More (•••) */}
            <div className="flex items-center gap-1.5 shrink-0 relative">
              {isProofreading ? (
                <button
                  key="proofread-loading"
                  type="button"
                  disabled
                  className="proofread-state-pop h-8 px-3 rounded-[8px] bg-[#5EC6F2]/18 border border-[#5EC6F2]/35 text-[#8BD9F7] text-xs font-medium flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
                  aria-label="جارٍ التدقيق"
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>جارٍ التدقيق</span>
                </button>
              ) : activeCorrectionsCount > 0 ? (
                <div
                  key="proofread-errors"
                  className="proofread-state-pop h-8 rounded-[8px] bg-rose-500/14 border border-rose-500/35 flex items-center overflow-hidden shrink-0"
                >
                  <button
                    type="button"
                    onClick={focusFirstCorrection}
                    className="h-full px-2.5 flex items-center gap-1.5 text-rose-200 hover:bg-rose-500/18 text-xs font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap"
                    title="الانتقال إلى الخطأ"
                  >
                    <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>{formatErrorCount(activeCorrectionsCount)}</span>
                  </button>
                  <span className="w-px h-4 bg-rose-400/25 shrink-0" />
                  <button
                    type="button"
                    onClick={applyAllCorrections}
                    className="h-full px-2.5 flex items-center gap-1 text-white/95 hover:bg-rose-500/28 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                    title="تصحيح الكل"
                  >
                    <CheckCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span>تصحيح</span>
                  </button>
                  <span className="w-px h-4 bg-rose-400/20 shrink-0" />
                  <button
                    type="button"
                    onClick={clearAllMarks}
                    className="h-full px-1.5 flex items-center justify-center text-rose-300/75 hover:text-white hover:bg-rose-500/22 transition-colors cursor-pointer shrink-0"
                    title="إخفاء العلامات"
                    aria-label="إخفاء العلامات"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : proofreadBanner?.kind === "clean" ? (
                <button
                  key="proofread-clean"
                  type="button"
                  onClick={handleStartProofread}
                  className="proofread-state-pop h-8 px-3 rounded-[8px] bg-emerald-500/18 hover:bg-emerald-500/26 border border-emerald-500/35 text-emerald-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  title="إعادة التدقيق"
                >
                  <Check className="proofread-check-pop w-3.5 h-3.5 stroke-[2.6] text-emerald-400 shrink-0" />
                  <span>{proofreadBanner.text}</span>
                </button>
              ) : proofreadBanner?.kind === "error" || proofreadBanner?.kind === "info" ? (
                <button
                  key="proofread-alert"
                  type="button"
                  onClick={handleStartProofread}
                  className={`proofread-state-pop h-8 px-3 rounded-[8px] border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap ${
                    proofreadBanner.kind === "error"
                      ? "bg-rose-500/14 border-rose-500/35 text-rose-300 hover:bg-rose-500/22"
                      : "bg-white/[0.06] border-white/[0.12] text-[#D1D5DB] hover:bg-white/[0.1]"
                  }`}
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{proofreadBanner.text}</span>
                </button>
              ) : (
                <button
                  key="proofread-idle"
                  type="button"
                  onClick={handleStartProofread}
                  className="proofread-state-pop h-8 px-3 rounded-[8px] bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 min-w-[74px] whitespace-nowrap"
                  title={`تدقيق النص (${selectedLangObj.name})`}
                  aria-label="تدقيق النص"
                >
                  <CheckCheck className="w-3.5 h-3.5 stroke-[2.25] shrink-0" />
                  <span>تدقيق</span>
                </button>
              )}

              {/* Google Translate */}
              <button
                type="button"
                id="btn-toolbar-google-translate"
                onClick={() => {
                  const sel = window.getSelection();
                  const text = sel ? sel.toString().trim() : "";
                  if (text) {
                    handleTranslateGoogle(text);
                  } else {
                    setCustomTranslateInput("");
                    setShowTranslateModal(true);
                  }
                }}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-[#5EC6F2] hover:bg-white/[0.07] active:scale-95 transition-all cursor-pointer shrink-0"
                title="ترجمة Google"
                aria-label="ترجمة Google"
              >
                <Languages className="w-4 h-4" />
              </button>

          {/* Overflow Options Menu (•••) */}
          <button
            type="button"
            onClick={() => {
              const next = !showMoreMenu;
              closeAllToolbarPopovers();
              setShowMoreMenu(next);
            }}
            className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
              showMoreMenu
                ? "bg-white/[0.12] text-white"
                : "text-[#9CA3AF] hover:text-white hover:bg-white/[0.07]"
            }`}
            title="المزيد من الخيارات"
            aria-label="المزيد من الخيارات"
          >
            <MoreHorizontal className="w-4.5 h-4.5" />
          </button>

          {/* Categorized Overflow Dropdown (Anchored to Left/End edge in RTL) */}
          {showMoreMenu && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowMoreMenu(false)}
              />
              <div
                className="absolute left-0 top-full mt-2 w-60 bg-[#1B1E24] border border-white/[0.1] rounded-2xl shadow-2xl p-1.5 z-50 text-right animate-in fade-in zoom-in-95"
                dir="rtl"
              >
                {/* Section 1: AI Proofread Settings */}
                <div className="px-2.5 pt-1.5 pb-1 text-[10px] font-medium text-[#7D8590]">
                  التدقيق
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowLangPicker(true);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <span className="text-sm leading-none w-4 text-center">{selectedLangObj.flag}</span>
                    <span>لغة التدقيق</span>
                  </span>
                  <span className="text-[11px] text-[#7D8590]">{selectedLangObj.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowModelPicker(true);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-[#9CA3AF]" />
                    <span>موديل الذكاء</span>
                  </span>
                  <span className="text-[11px] text-[#7D8590] truncate max-w-[90px]">
                    {selectedModelObj.name.replace(/^(Gemini|Groq)\s*/i, "")}
                  </span>
                </button>

                <div className="my-1.5 border-t border-white/[0.07]" />

                {/* Section 2: Appearance & Audio */}
                <div className="px-2.5 pt-1 pb-1 text-[10px] font-medium text-[#7D8590]">
                  المظهر والصوت
                </div>
                <button
                  type="button"
                  onClick={() => {
                    handleToggleDarkPaper();
                    setShowMoreMenu(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {useDarkPaper ? (
                      <Sun className="w-4 h-4 text-[#9CA3AF]" />
                    ) : (
                      <Moon className="w-4 h-4 text-[#9CA3AF]" />
                    )}
                    <span>{useDarkPaper ? "ورقة فاتحة" : "ورقة داكنة"}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowPaperSettings(true);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-4 h-4 text-[#9CA3AF]" />
                  <span>نوع الورقة والخط</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setTestVoiceLang(proofreadLanguage);
                    setShowVoiceSettingsModal(true);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <Volume2 className="w-4 h-4 text-[#9CA3AF]" />
                  <span>إعدادات الصوت</span>
                </button>

                <div className="my-1.5 border-t border-white/[0.07]" />

                {/* Section 3: Page Actions */}
                <button
                  type="button"
                  onClick={() => {
                    handleCopy();
                    setShowMoreMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  {isCopied ? (
                    <Check className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Copy className="w-4 h-4 text-[#9CA3AF]" />
                  )}
                  <span>نسخ النص بالكامل</span>
                </button>
                <button
                  type="button"
                  id="btn-toolbar-duplicate-line"
                  onClick={() => {
                    setShowMoreMenu(false);
                    handleDuplicateLineDown();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <CopyPlus className="w-4 h-4 text-[#9CA3AF]" />
                  <span>نسخ السطر لأسفل</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    handlePrint();
                  }}
                  className="hidden md:flex w-full items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-[#9CA3AF]" />
                  <span>طباعة الورقة</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    setIsFullscreen(!isFullscreen);
                  }}
                  className="hidden sm:flex w-full items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4 text-[#9CA3AF]" />
                  ) : (
                    <Maximize2 className="w-4 h-4 text-[#9CA3AF]" />
                  )}
                  <span>{isFullscreen ? "إنهاء ملء الشاشة" : "ملء الشاشة"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    flushAutoSave();
                    setShowMoreMenu(false);
                    setDetailsTargetNoteId(activeNote?.id || null);
                    setShowDetailsModal(true);
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-[#E5E7EB] hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <Info className="w-4 h-4 text-[#9CA3AF]" />
                  <span>التفاصيل</span>
                </button>

                <div className="my-1.5 border-t border-white/[0.07]" />

                {/* Destructive action isolated at bottom */}
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    handleDeleteCurrentNote();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs text-rose-400 hover:bg-rose-500/12 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>حذف الورقة</span>
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      {/* ================================================================= */}
      {/* 2. ALWAYS-VISIBLE CONTEXTUAL FORMATTING BAR                       */}
      {/*    Smoothly swaps to tidy icon-only Title tools on title focus    */}
      {/* ================================================================= */}
      <div className="h-11 bg-[#14161A]/95 backdrop-blur-md border-b border-white/[0.06] px-3 flex items-center justify-center shrink-0 select-none z-20 overflow-hidden">
        {activeEditorField === "title" ? (
          <div
            key="toolbar-title-mode"
            className="proofread-state-pop flex items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar py-1"
          >
            {/* Group 1: Heading Size */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateTitleStyle({ size: "lg" })}
              className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
                titleStyle.size === "lg"
                  ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                  : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
              }`}
              title="عنوان كبير"
              aria-label="عنوان كبير"
              aria-pressed={titleStyle.size === "lg"}
            >
              <Heading1 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateTitleStyle({ size: "md" })}
              className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
                titleStyle.size === "md"
                  ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                  : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
              }`}
              title="عنوان متوسط"
              aria-label="عنوان متوسط"
              aria-pressed={titleStyle.size === "md"}
            >
              <Heading2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateTitleStyle({ size: "sm" })}
              className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
                titleStyle.size === "sm"
                  ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                  : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
              }`}
              title="عنوان صغير"
              aria-label="عنوان صغير"
              aria-pressed={titleStyle.size === "sm"}
            >
              <Heading3 className="w-4 h-4" />
            </button>

            <div className="h-4 w-px bg-white/[0.08] mx-1 shrink-0" />

            {/* Group 2: Alignment */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateTitleStyle({ align: "right" })}
              className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
                titleStyle.align === "right"
                  ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                  : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
              }`}
              title="محاذاة لليمين"
              aria-label="محاذاة لليمين"
              aria-pressed={titleStyle.align === "right"}
            >
              <AlignRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateTitleStyle({ align: "center" })}
              className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
                titleStyle.align === "center"
                  ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                  : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
              }`}
              title="توسيط العنوان"
              aria-label="توسيط العنوان"
              aria-pressed={titleStyle.align === "center"}
            >
              <AlignCenter className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateTitleStyle({ align: "left" })}
              className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
                titleStyle.align === "left"
                  ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                  : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
              }`}
              title="محاذاة لليسار"
              aria-label="محاذاة لليسار"
              aria-pressed={titleStyle.align === "left"}
            >
              <AlignLeft className="w-4 h-4" />
            </button>

            <div className="h-4 w-px bg-white/[0.08] mx-1 shrink-0" />

            {/* Group 3: Style */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateTitleStyle({ bold: !titleStyle.bold })}
              className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
                titleStyle.bold
                  ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                  : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
              }`}
              title="عريض"
              aria-label="عريض"
              aria-pressed={titleStyle.bold}
            >
              <Bold className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateTitleStyle({ italic: !titleStyle.italic })}
              className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
                titleStyle.italic
                  ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                  : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
              }`}
              title="مائل"
              aria-label="مائل"
              aria-pressed={titleStyle.italic}
            >
              <Italic className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => updateTitleStyle({ underline: !titleStyle.underline })}
              className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
                titleStyle.underline
                  ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                  : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
              }`}
              title="تحته خط"
              aria-label="تحته خط"
              aria-pressed={titleStyle.underline}
            >
              <Underline className="w-4 h-4" />
            </button>

            <div className="h-4 w-px bg-white/[0.08] mx-1 shrink-0" />

            {/* Group 4: Color & Reset */}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const next = !showTextColorPicker;
                closeAllToolbarPopovers();
                setShowTextColorPicker(next);
              }}
              className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
                showTextColorPicker
                  ? "bg-white/[0.12] text-[#5EC6F2]"
                  : "text-[#D1D5DB] hover:text-[#5EC6F2] hover:bg-white/[0.08]"
              }`}
              title="لون العنوان"
              aria-label="لون العنوان"
            >
              <Palette className="w-4 h-4" />
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={resetTitleStyle}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-rose-400 hover:bg-rose-500/12 active:scale-95 transition-all cursor-pointer shrink-0"
              title="إعادة ضبط شكل العنوان"
              aria-label="إعادة ضبط شكل العنوان"
            >
              <RemoveFormatting className="w-4 h-4" />
            </button>
          </div>
        ) : (
        <div
          key="toolbar-body-mode"
          className="proofread-state-pop flex items-center gap-0.5 sm:gap-1 overflow-x-auto no-scrollbar py-1"
        >
          {/* Group 1: Text Style */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => formatText("bold")}
            className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
              activeFormats.bold
                ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
            }`}
            title="خط عريض"
            aria-label="خط عريض"
            aria-pressed={activeFormats.bold}
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => formatText("italic")}
            className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
              activeFormats.italic
                ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
            }`}
            title="خط مائل"
            aria-label="خط مائل"
            aria-pressed={activeFormats.italic}
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => formatText("underline")}
            className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
              activeFormats.underline
                ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
            }`}
            title="تحته خط"
            aria-label="تحته خط"
            aria-pressed={activeFormats.underline}
          >
            <Underline className="w-4 h-4" />
          </button>

          <div className="h-4 w-px bg-white/[0.08] mx-1 shrink-0" />

          {/* Group 2: Colors */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const next = !showTextColorPicker;
              closeAllToolbarPopovers();
              setShowTextColorPicker(next);
            }}
            className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
              showTextColorPicker
                ? "bg-white/[0.12] text-[#5EC6F2]"
                : "text-[#D1D5DB] hover:text-[#5EC6F2] hover:bg-white/[0.08]"
            }`}
            title="لون الخط"
            aria-label="لون الخط"
          >
            <Palette className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const next = !showHighlightPicker;
              closeAllToolbarPopovers();
              setShowHighlightPicker(next);
            }}
            className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
              showHighlightPicker
                ? "bg-white/[0.12] text-amber-300"
                : "text-[#D1D5DB] hover:text-amber-300 hover:bg-white/[0.08]"
            }`}
            title="تظليل النص"
            aria-label="تظليل النص"
          >
            <Highlighter className="w-4 h-4" />
          </button>

          <div className="h-4 w-px bg-white/[0.08] mx-1 shrink-0" />

          {/* Group 3: Lists */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => formatText("insertUnorderedList")}
            className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
              activeFormats.unorderedList
                ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
            }`}
            title="قائمة نقطية"
            aria-label="قائمة نقطية"
            aria-pressed={activeFormats.unorderedList}
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => formatText("insertOrderedList")}
            className={`w-8 h-8 rounded-lg flex items-center justify-center active:scale-95 transition-all cursor-pointer shrink-0 ${
              activeFormats.orderedList
                ? "bg-[#5EC6F2]/18 text-[#5EC6F2]"
                : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
            }`}
            title="قائمة مرقمة"
            aria-label="قائمة مرقمة"
            aria-pressed={activeFormats.orderedList}
          >
            <ListOrdered className="w-4 h-4" />
          </button>

          <div className="h-4 w-px bg-white/[0.08] mx-1 shrink-0" />

          {/* Group 4: History & Reset */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => formatText("undo")}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer shrink-0"
            title="تراجع"
            aria-label="تراجع"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => formatText("redo")}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer shrink-0"
            title="إعادة"
            aria-label="إعادة"
          >
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => formatText("removeFormat")}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-rose-400 hover:bg-rose-500/12 active:scale-95 transition-all cursor-pointer shrink-0"
            title="مسح التنسيق"
            aria-label="مسح التنسيق"
          >
            <RemoveFormatting className="w-4 h-4" />
          </button>
        </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* TOOLBAR POPOVERS (Fixed-positioned so nothing clips on mobile)    */}
      {/* ================================================================= */}

      {/* Text Color Picker */}
      {showTextColorPicker && (
        <>
          <div
            className="fixed inset-0 z-40"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowTextColorPicker(false)}
          />
          <div
            className="fixed top-[6.75rem] left-1/2 -translate-x-1/2 bg-[#1B1E24] border border-white/[0.1] rounded-2xl p-2.5 shadow-2xl z-50 animate-in fade-in zoom-in-95"
            dir="rtl"
          >
            <div className="flex items-center gap-2">
              {(isDarkPaper
                ? [
                    { color: "#F3F4F6", title: "أبيض" },
                    { color: "#5EC6F2", title: "سماوي" },
                    { color: "#FB7185", title: "أحمر" },
                    { color: "#34D399", title: "أخضر" },
                    { color: "#FBBF24", title: "أصفر" },
                    { color: "#A78BFA", title: "بنفسجي" }
                  ]
                : [
                    { color: "#1E293B", title: "داكن" },
                    { color: "#2563EB", title: "أزرق" },
                    { color: "#DC2626", title: "أحمر" },
                    { color: "#16A34A", title: "أخضر" },
                    { color: "#7C3AED", title: "بنفسجي" },
                    { color: "#000000", title: "أسود" }
                  ]
              ).map((item) => (
                <button
                  key={item.color}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (activeEditorField === "title") {
                      updateTitleStyle({ color: item.color });
                    } else {
                      formatText("foreColor", item.color);
                    }
                    setShowTextColorPicker(false);
                  }}
                  className="w-6 h-6 rounded-full border border-white/20 hover:scale-110 transition-transform cursor-pointer"
                  style={{ backgroundColor: item.color }}
                  title={item.title}
                  aria-label={item.title}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {/* Highlight Picker */}
      {showHighlightPicker && (
        <>
          <div
            className="fixed inset-0 z-40"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setShowHighlightPicker(false)}
          />
          <div
            className="fixed top-[6.75rem] left-1/2 -translate-x-1/2 bg-[#1B1E24] border border-white/[0.1] rounded-2xl p-2.5 shadow-2xl z-50 animate-in fade-in zoom-in-95"
            dir="rtl"
          >
            <div className="flex items-center gap-2">
              {(isDarkPaper
                ? [
                    { color: "rgba(250, 204, 21, 0.28)", title: "أصفر" },
                    { color: "rgba(52, 211, 153, 0.25)", title: "أخضر" },
                    { color: "rgba(94, 198, 242, 0.28)", title: "سماوي" },
                    { color: "rgba(251, 113, 133, 0.28)", title: "وردي" },
                    { color: "transparent", title: "إزالة التظليل" }
                  ]
                : [
                    { color: "#fef08a", title: "أصفر" },
                    { color: "#bbf7d0", title: "أخضر" },
                    { color: "#bae6fd", title: "سماوي" },
                    { color: "#fbcfe8", title: "وردي" },
                    { color: "transparent", title: "إزالة التظليل" }
                  ]
              ).map((item) => (
                <button
                  key={item.color}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    formatText("hiliteColor", item.color);
                    setShowHighlightPicker(false);
                  }}
                  className={`w-6 h-6 rounded-full border hover:scale-110 transition-transform cursor-pointer flex items-center justify-center ${
                    item.color === "transparent" ? "border-white/30 bg-[#121316]" : "border-white/20"
                  }`}
                  style={item.color !== "transparent" ? { backgroundColor: item.color } : undefined}
                  title={item.title}
                  aria-label={item.title}
                >
                  {item.color === "transparent" && <X className="w-3 h-3 text-[#9CA3AF]" />}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Paper, Font & Baseline Settings Popover */}
      {showPaperSettings && (
        <>
          <div
            className="fixed inset-0 bg-black/45 z-40 backdrop-blur-2xs"
            onClick={() => setShowPaperSettings(false)}
          />
          <div
            className="fixed inset-x-3 bottom-4 sm:bottom-auto sm:inset-x-auto sm:top-16 sm:left-5 bg-[#1B1E24] border border-white/[0.1] rounded-2xl p-4 shadow-2xl z-50 w-auto sm:w-72 text-right space-y-4 animate-in fade-in zoom-in-95"
            dir="rtl"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.07]">
              <span className="font-semibold text-xs text-[#F3F4F6] flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#5EC6F2]" />
                الورقة والخط
              </span>
              <button
                type="button"
                onClick={() => setShowPaperSettings(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Paper style */}
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-[#7D8590]">نوع الورقة</div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: "dark", label: "داكن", swatch: "bg-[#16181D] border-white/20" },
                  { id: "ruled", label: "مسطر", swatch: "bg-white border-slate-300" },
                  { id: "plain", label: "سادة", swatch: "bg-slate-50 border-slate-300" },
                  { id: "grid", label: "مربعات", swatch: "bg-white border-slate-300" },
                  { id: "ivory", label: "عاجي", swatch: "bg-[#faf6ee] border-amber-200/70" },
                  { id: "legal", label: "أصفر", swatch: "bg-[#fefce8] border-amber-300" }
                ].map((style) => {
                  const active = currentPaperStyle === style.id;
                  return (
                    <button
                      key={style.id}
                      type="button"
                      onClick={() => handleSelectPaperStyle(style.id as PaperStyle)}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-[11px] font-medium border transition-all cursor-pointer ${
                        active
                          ? "bg-[#5EC6F2]/12 border-[#5EC6F2]/50 text-[#F3F4F6]"
                          : "bg-[#14161A] border-white/[0.07] text-[#9CA3AF] hover:text-white hover:border-white/[0.15]"
                      }`}
                    >
                      <span className={`w-3 h-3 rounded-sm border shrink-0 ${style.swatch}`} />
                      <span>{style.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Font selector */}
            <div className="space-y-2">
              <div className="text-[11px] font-medium text-[#7D8590]">نوع الخط</div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: "tajawal", label: "تجوال" },
                  { id: "cairo", label: "كايرو" },
                  { id: "inter", label: "English" },
                  { id: "amiri", label: "أميري" }
                ].map((f) => {
                  const active = selectedFont === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFont(f.id as any)}
                      className={`px-3 py-2 rounded-xl text-xs font-medium border transition-all cursor-pointer ${
                        active
                          ? "bg-[#5EC6F2]/12 border-[#5EC6F2]/50 text-[#F3F4F6]"
                          : "bg-[#14161A] border-white/[0.07] text-[#9CA3AF] hover:text-white hover:border-white/[0.15]"
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Baseline offset */}
            <div className="flex items-center justify-between pt-2 border-t border-white/[0.07]">
              <span className="text-[11px] font-medium text-[#7D8590]">ملاصقة السطر</span>
              <div className="flex items-center gap-1.5 bg-[#14161A] border border-white/[0.07] rounded-xl p-1">
                <button
                  type="button"
                  onClick={() => adjustBaseline(-1)}
                  className="w-6 h-6 rounded-lg flex items-center justify-center text-[#D1D5DB] hover:bg-white/[0.08] font-bold cursor-pointer transition-colors"
                  title="رفع السطر للأعلى 1 بكسل"
                >
                  -
                </button>
                <span className="text-[11px] font-mono tabular-nums w-6 text-center font-semibold text-[#5EC6F2]">
                  {baselineOffset > 0 ? `+${baselineOffset}` : baselineOffset}
                </span>
                <button
                  type="button"
                  onClick={() => adjustBaseline(1)}
                  className="w-6 h-6 rounded-lg flex items-center justify-center text-[#D1D5DB] hover:bg-white/[0.08] font-bold cursor-pointer transition-colors"
                  title="خفض السطر للأسفل 1 بكسل"
                >
                  +
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Language Picker Modal */}
      {showLangPicker && (
        <>
          <div
            className="fixed inset-0 bg-black/50 z-40 backdrop-blur-2xs"
            onClick={() => setShowLangPicker(false)}
          />
          <div
            className="fixed inset-x-3 bottom-4 sm:bottom-auto sm:inset-x-auto sm:top-16 sm:left-5 bg-[#1B1E24] border border-white/[0.1] rounded-2xl p-4 shadow-2xl z-50 w-auto sm:w-64 max-w-[calc(100vw-24px)] text-right animate-in fade-in zoom-in-95"
            dir="rtl"
          >
            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-white/[0.07]">
              <span className="font-semibold text-xs text-[#F3F4F6] flex items-center gap-2">
                <Languages className="w-3.5 h-3.5 text-[#5EC6F2]" />
                لغة التدقيق
              </span>
              <button
                type="button"
                onClick={() => setShowLangPicker(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PROOFREAD_LANGUAGES.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => {
                    handleSetLanguage(l.id);
                    setShowLangPicker(false);
                  }}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium border transition-all cursor-pointer text-right ${
                    proofreadLanguage === l.id
                      ? "bg-[#5EC6F2]/12 border-[#5EC6F2]/50 text-[#F3F4F6]"
                      : "bg-[#14161A] border-white/[0.07] text-[#9CA3AF] hover:text-white hover:border-white/[0.15]"
                  }`}
                >
                  <span className="text-base">{l.flag}</span>
                  <span className="truncate">{l.name}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* AI Model Picker Modal */}
      {showModelPicker && (
        <>
          <div
            className="fixed inset-0 bg-black/50 z-40 backdrop-blur-2xs"
            onClick={() => setShowModelPicker(false)}
          />
          <div
            className="fixed inset-x-3 bottom-4 sm:bottom-auto sm:inset-x-auto sm:top-16 sm:left-5 bg-[#1B1E24] border border-white/[0.1] rounded-2xl p-4 shadow-2xl z-50 w-auto sm:w-96 max-w-[calc(100vw-24px)] text-right animate-in fade-in zoom-in-95 max-h-[calc(var(--app-vh)*82)] flex flex-col"
            dir="rtl"
          >
            <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-white/[0.07] shrink-0">
              <div className="font-semibold text-xs text-[#F3F4F6] flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#5EC6F2]" />
                <span>موديل التدقيق</span>
              </div>
              <button
                type="button"
                onClick={() => setShowModelPicker(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 custom-scrollbar flex-1">
              {/* Group 1: High Quota Models */}
              <div>
                <div className="text-[11px] font-medium text-[#7D8590] mb-1.5 px-1">
                  حصة عالية
                </div>
                <div className="divide-y divide-white/[0.06] border border-white/[0.07] rounded-xl overflow-hidden bg-[#14161A]">
                  {ALL_AVAILABLE_MODELS.filter((m) => m.group === "high_quota").map((m) => {
                    const isSelected = proofreadModel === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => {
                          handleSetModel(m.key);
                          setShowModelPicker(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2.5 text-right transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#5EC6F2]/10 text-[#F3F4F6]"
                            : "text-[#D1D5DB] hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-xs text-[#F3F4F6] truncate">{m.name}</div>
                          <div className="text-[10px] text-[#7D8590] truncate mt-0.5">{m.desc}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 mr-2">
                          <span className="text-[10px] text-[#9CA3AF]">{m.badge}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-[#5EC6F2]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Group 2: General & Advanced Models */}
              <div>
                <div className="text-[11px] font-medium text-[#7D8590] mb-1.5 px-1">
                  متقدمة
                </div>
                <div className="divide-y divide-white/[0.06] border border-white/[0.07] rounded-xl overflow-hidden bg-[#14161A]">
                  {ALL_AVAILABLE_MODELS.filter((m) => m.group !== "high_quota").map((m) => {
                    const isSelected = proofreadModel === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => {
                          handleSetModel(m.key);
                          setShowModelPicker(false);
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2.5 text-right transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#5EC6F2]/10 text-[#F3F4F6]"
                            : "text-[#D1D5DB] hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-xs text-[#F3F4F6] truncate">{m.name}</div>
                          <div className="text-[10px] text-[#7D8590] truncate mt-0.5">{m.desc}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 mr-2">
                          <span className="text-[10px] text-[#9CA3AF]">{m.badge}</span>
                          {isSelected && <Check className="w-3.5 h-3.5 text-[#5EC6F2]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* 3. WRITING DESK & THE PAPER SHEET                                 */}
      {/* ================================================================= */}
      <div className="flex-1 flex overflow-hidden relative">
        <div
          className="flex-1 overflow-y-auto px-3 sm:px-6 py-5 md:py-8 flex flex-col items-center custom-scrollbar"
          onClick={(e) => {
            if (e.target === e.currentTarget && editorRef.current) {
              editorRef.current.focus();
            }
          }}
        >
          {activeNote && (
            <div className="w-full max-w-3xl flex flex-col">
              {/* Paper Sheet */}
              <div
                id="printable-paper-sheet"
                className={`w-full paper-style-${currentPaperStyle} paper-font-${selectedFont} paper-sheet-container rounded-2xl p-5 sm:p-8 md:p-12 min-h-[600px] sm:min-h-[700px] flex flex-col mb-12 relative transition-all ${
                  isDarkPaper
                    ? "bg-[#16181D]! border border-white/[0.07] shadow-none! text-[#F3F4F6]!"
                    : ""
                }`}
                style={{
                  "--paper-baseline-pos": `${effectiveBaseline}px`,
                } as React.CSSProperties}
              >
                {/* Note Title (proofread-aware contentEditable with customizable styling) */}
                <div
                  className={`mb-5 pb-3 border-b ${
                    isDarkPaper ? "border-white/[0.07]" : "border-slate-300/70"
                  }`}
                >
                  <div
                    ref={titleInputRef}
                    contentEditable
                    suppressContentEditableWarning
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="off"
                    dir="auto"
                    role="textbox"
                    aria-label="عنوان الكتابة"
                    data-placeholder="عنوان الكتابة..."
                    onFocus={() => {
                      setActiveEditorField("title");
                      setShowHighlightPicker(false);
                    }}
                    onInput={(e) => {
                      handleTitleChange(getCleanTitleText(e.currentTarget));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        setActiveEditorField("body");
                        editorRef.current?.focus();
                      }
                    }}
                    onPaste={(e) => {
                      e.preventDefault();
                      const plain = e.clipboardData.getData("text/plain").replace(/\r?\n/g, " ");
                      document.execCommand("insertText", false, plain);
                    }}
                    onMouseMove={handleEditorMouseMove}
                    onClick={handleEditorClick}
                    onMouseLeave={handleEditorMouseLeave}
                    style={{
                      color: titleStyle.color || undefined,
                      textAlign: titleStyle.align,
                    }}
                    className={`paper-title-editor w-full bg-transparent border-none outline-none leading-snug break-words transition-all ${
                      titleStyle.size === "lg"
                        ? "text-3xl sm:text-4xl"
                        : titleStyle.size === "sm"
                        ? "text-xl sm:text-2xl"
                        : "text-2xl sm:text-3xl"
                    } ${titleStyle.bold ? "font-bold" : "font-normal"} ${
                      titleStyle.italic ? "italic" : ""
                    } ${titleStyle.underline ? "underline underline-offset-4" : ""} ${
                      isDarkPaper
                        ? "paper-title-editor-dark text-[#F3F4F6] caret-[#5EC6F2]"
                        : "text-slate-800"
                    }`}
                  />
                </div>

                {/* Note Content Area */}
                <div
                  ref={editorRef}
                  contentEditable
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="off"
                  dir="auto"
                  suppressContentEditableWarning
                  onInput={() => {
                    saveEditorSelection();
                    triggerAutoSave();
                  }}
                  onKeyUp={saveEditorSelection}
                  onMouseUp={saveEditorSelection}
                  onFocus={() => {
                    setActiveEditorField("body");
                    saveEditorSelection();
                  }}
                  onKeyDown={handleEditorKeyDown}
                  onMouseMove={handleEditorMouseMove}
                  onClick={handleEditorClick}
                  onMouseLeave={handleEditorMouseLeave}
                  data-placeholder="ابدأ بالكتابة هنا..."
                  className={`paper-content-area flex-1 outline-none ${
                    isDarkPaper ? "text-[#E5E7EB] caret-[#5EC6F2]" : ""
                  }`}
                  style={{
                    "--paper-baseline-pos": `${effectiveBaseline}px`,
                  } as React.CSSProperties}
                />
              </div>
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* 5. FLOATING AI CORRECTION POPOVER                                 */}
        {/* ================================================================= */}
        {hoveredCorrection && (() => {
          const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
          const cardWidth = Math.min(308, vw - 24);
          const margin = 12;
          const rawLeft = hoveredCorrection.left - cardWidth / 2;
          const clampedLeft = Math.min(vw - cardWidth - margin, Math.max(margin, rawLeft));
          const arrowOffset = Math.min(cardWidth - 18, Math.max(18, hoveredCorrection.left - clampedLeft));
          const typeLabel =
            hoveredCorrection.type === "missing-word"
              ? "كلمة ناقصة"
              : hoveredCorrection.type === "spelling"
              ? "خطأ إملائي"
              : hoveredCorrection.type === "grammar"
              ? "قاعدة نحوية"
              : "تركيب لغوي";
          const typeColor =
            hoveredCorrection.type === "missing-word"
              ? "text-[#5EC6F2]"
              : hoveredCorrection.type === "spelling"
              ? "text-rose-400"
              : hoveredCorrection.type === "grammar"
              ? "text-sky-400"
              : "text-violet-300";

          return (
            <div
              className="fixed z-50 pointer-events-auto transition-opacity duration-150 select-none"
              style={{
                width: `${cardWidth}px`,
                top: `${Math.max(12, hoveredCorrection.top)}px`,
                left: `${clampedLeft}px`,
                transform: hoveredCorrection.isFlipped ? "translateY(0)" : "translateY(-100%)",
              }}
              onMouseEnter={() => {
                if (popoverCloseTimeoutRef.current) {
                  clearTimeout(popoverCloseTimeoutRef.current);
                  popoverCloseTimeoutRef.current = null;
                }
              }}
              onMouseLeave={() => {
                popoverCloseTimeoutRef.current = setTimeout(() => {
                  setHoveredCorrection(null);
                  popoverCloseTimeoutRef.current = null;
                }, 250);
              }}
              dir="rtl"
            >
              <div className="proofread-state-pop relative bg-[#1A1D23]/98 backdrop-blur-md border border-white/[0.1] shadow-2xl rounded-[12px] p-3 text-right text-[#F3F4F6]">
                {/* Header (clean unboxed type label) */}
                <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/[0.06]">
                  <span className={`text-[11px] font-semibold ${typeColor}`}>
                    {typeLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => setHoveredCorrection(null)}
                    className="w-6 h-6 rounded-[6px] flex items-center justify-center text-[#7D8590] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                    title="إغلاق"
                    aria-label="إغلاق"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Comparison (single clean surface, crisp rounded-[8px]) */}
                {hoveredCorrection.type === "missing-word" ? (
                  <div
                    className="bg-[#121419] border border-white/[0.06] rounded-[8px] px-3 py-2.5 mb-2 flex items-center justify-center flex-wrap gap-1.5 text-sm leading-snug"
                    dir={
                      /[\u0600-\u06FF]/.test(
                        `${hoveredCorrection.beforeWord || ""}${hoveredCorrection.replacement || ""}${hoveredCorrection.afterWord || ""}`
                      )
                        ? "rtl"
                        : "ltr"
                    }
                  >
                    {hoveredCorrection.beforeWord && (
                      <span className="font-mono text-[#9CA3AF] font-medium break-words">
                        {hoveredCorrection.beforeWord}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[5px] bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono font-semibold break-words">
                      <span className="text-emerald-400/90 text-xs leading-none">+</span>
                      <span>{hoveredCorrection.replacement}</span>
                    </span>
                    {hoveredCorrection.afterWord && (
                      <span className="font-mono text-[#9CA3AF] font-medium break-words">
                        {hoveredCorrection.afterWord}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="bg-[#121419] border border-white/[0.06] rounded-[8px] px-3 py-2 mb-2 flex items-center justify-between gap-2" dir="auto">
                    <span className="font-mono text-rose-300/95 line-through text-xs font-medium break-words min-w-0">
                      {hoveredCorrection.original}
                    </span>
                    <span className="text-[#525866] text-xs shrink-0 select-none">→</span>
                    <span className="font-mono text-emerald-300 text-sm font-semibold break-words min-w-0">
                      {hoveredCorrection.replacement}
                    </span>
                  </div>
                )}

                {/* Explanation (quiet unboxed prose) */}
                {hoveredCorrection.explanation && (
                  <p className="text-[12px] text-[#B4BCC8] leading-relaxed mb-2.5 px-0.5 break-words">
                    {hoveredCorrection.explanation}
                  </p>
                )}

                {/* Actions (crisp rounded-[8px] buttons) */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyCorrection(hoveredCorrection)}
                    className="flex-1 flex items-center justify-center gap-1.5 h-8 px-3 bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D] rounded-[8px] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>{hoveredCorrection.type === "missing-word" ? "إدراج" : "تطبيق"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissCorrection(hoveredCorrection)}
                    className="h-8 px-2.5 rounded-[8px] bg-white/[0.05] hover:bg-white/[0.1] text-[#9CA3AF] hover:text-white text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
                    title="تجاهل"
                  >
                    تجاهل
                  </button>
                </div>

                {/* Pointer Arrow (tracks actual word even when clamped) */}
                <div
                  className={`absolute w-2.5 h-2.5 bg-[#1A1D23] rotate-45 -translate-x-1/2 ${
                    hoveredCorrection.isFlipped
                      ? "-top-[6px] border-t border-l border-white/[0.1]"
                      : "-bottom-[6px] border-b border-r border-white/[0.1]"
                  }`}
                  style={{ left: `${arrowOffset}px` }}
                />
              </div>
            </div>
          );
        })()}

        {/* ================================================================= */}
        {/* 6. FLOATING SELECTION BUBBLE (Icon-only toolbar)                  */}
        {/* ================================================================= */}
        {selectionBubble && activeBubblePos && (
          <div
            ref={bubbleRef}
            id="text-selection-floating-bubble"
            className="fixed z-50 pointer-events-auto transition-all duration-150 animate-in fade-in zoom-in-95 select-none"
            style={{
              left: `${activeBubblePos.x}px`,
              ...(activeBubblePos.isFlipped
                ? { top: `${activeBubblePos.y}px`, bottom: "auto" }
                : { bottom: `${activeBubblePos.bottom}px`, top: "auto" }),
              maxHeight: `${activeBubblePos.maxH}px`,
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
            }}
            onTouchStart={(e) => {
              e.stopPropagation();
            }}
            dir="rtl"
          >
            <div
              className={`bg-[#1B1E24]/98 backdrop-blur-md text-[#F3F4F6] p-1 rounded-2xl shadow-2xl border border-white/[0.1] flex flex-col gap-1 text-xs ${
                isTranslateOpen ? "w-[290px] sm:w-[350px] max-w-[calc(100vw-24px)] p-2" : "whitespace-nowrap"
              }`}
            >
              {/* Arrow */}
              <div
                className={`absolute -translate-x-1/2 border-4 border-transparent ${
                  activeBubblePos.isFlipped
                    ? "bottom-full border-b-[#1B1E24]"
                    : "top-full border-t-[#1B1E24]"
                }`}
                style={{
                  left: `${activeBubblePos.arrowX}px`,
                }}
              />

              {/* Top Controls Row */}
              <div className="flex items-center gap-0.5 whitespace-nowrap py-0.5 px-0.5">
                <button
                  type="button"
                  id="btn-speak-selected-text"
                  onClick={() => speakSelectedText()}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 ${
                    isSpeakingSelection
                      ? "bg-[#5EC6F2] text-[#0E171D] animate-pulse"
                      : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
                  }`}
                  title={isSpeakingSelection ? "إيقاف النطق" : "استماع لنطق النص المحدد"}
                  aria-label="نطق النص المحدد"
                >
                  {isSpeakingSelection ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#5EC6F2]" />
                  )}
                </button>

                <button
                  type="button"
                  id="btn-google-translate-bubble"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (isTranslateOpen) {
                      setIsTranslateOpen(false);
                    } else {
                      handleTranslateGoogle();
                    }
                  }}
                  className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all active:scale-95 cursor-pointer shrink-0 ${
                    isTranslateOpen
                      ? "bg-[#5EC6F2] text-[#0E171D]"
                      : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.08]"
                  }`}
                  title="ترجمة Google"
                  aria-label="ترجمة Google"
                >
                  <Languages className={`w-4 h-4 ${isTranslateOpen ? "text-[#0E171D]" : "text-[#5EC6F2]"}`} />
                </button>

                <div className="w-px h-4 bg-white/[0.1] mx-0.5 shrink-0" />

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => formatText("hiliteColor", isDarkPaper ? "rgba(250, 204, 21, 0.28)" : "#fef08a")}
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-amber-300 hover:bg-white/[0.08] transition-all active:scale-95 cursor-pointer shrink-0"
                  title="تظليل"
                  aria-label="تظليل"
                >
                  <Highlighter className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => formatText("bold")}
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] transition-all active:scale-95 cursor-pointer shrink-0"
                  title="خط عريض"
                  aria-label="خط عريض"
                >
                  <Bold className="w-4 h-4" />
                </button>

                <div className="w-px h-4 bg-white/[0.1] mx-0.5 shrink-0" />

                <button
                  type="button"
                  id="btn-copy-selected-text"
                  onClick={handleCopySelection}
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] transition-all active:scale-95 cursor-pointer shrink-0"
                  title="نسخ النص المحدد"
                  aria-label="نسخ النص المحدد"
                >
                  {selectionCopied ? (
                    <Check className="w-4 h-4 text-emerald-400 stroke-[2.5]" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  id="btn-voice-settings-in-bubble"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setTestVoiceLang(proofreadLanguage);
                    setShowVoiceSettingsModal(true);
                  }}
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] transition-all active:scale-95 cursor-pointer shrink-0"
                  title="إعدادات الصوت والنطق"
                  aria-label="إعدادات الصوت والنطق"
                >
                  <Settings className="w-4 h-4" />
                </button>
              </div>

              {/* Google Translate Expandable Box */}
              {isTranslateOpen && (
                <div
                  id="bubble-google-translate-card"
                  className="pt-1.5 border-t border-white/[0.08] w-full text-right animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="flex items-center justify-between gap-1 mb-1.5 px-1">
                    <div className="flex items-center gap-1 text-[11px] py-0.5 text-[#D1D5DB] select-none">
                      <span className="font-medium">
                        {translationState?.sourceLang === "ar"
                          ? "عربي"
                          : translationState?.sourceLang === "de"
                          ? "ألماني"
                          : translationState?.sourceLang === "en"
                          ? "إنجليزي"
                          : translationState?.sourceLang === "fr"
                          ? "فرنسي"
                          : translationState?.sourceLang === "es"
                          ? "إسباني"
                          : translationState?.sourceLang === "it"
                          ? "إيطالي"
                          : translationState?.sourceLang || "تلقائي"}
                      </span>
                      <button
                        type="button"
                        onClick={handleSwapTranslationLanguages}
                        className="p-1 text-[#9CA3AF] hover:text-[#5EC6F2] hover:bg-white/[0.06] rounded-md transition-colors cursor-pointer"
                        title="عكس اللغات"
                        aria-label="عكس اللغات"
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                      </button>
                      <div className="relative inline-flex items-center">
                        <select
                          value={translationState?.targetLang || "ar"}
                          onChange={(e) => handleChangeTranslationTargetLang(e.target.value)}
                          className="bg-transparent text-[#5EC6F2] font-medium text-[11px] cursor-pointer appearance-none outline-none border-none pr-0 pl-3.5 focus:ring-0"
                        >
                          {GOOGLE_TRANSLATE_LANGS.map((lang) => (
                            <option key={lang.code} value={lang.code} className="bg-[#1B1E24] text-[#F3F4F6]">
                              {lang.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-2.5 h-2.5 text-[#7D8590] pointer-events-none absolute left-0" />
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleTranslateGoogle()}
                        className="p-1 rounded-lg text-[#9CA3AF] hover:text-[#5EC6F2] hover:bg-white/[0.06] transition-colors cursor-pointer"
                        title="إعادة الترجمة"
                        aria-label="إعادة الترجمة"
                      >
                        <RotateCw className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsTranslateOpen(false)}
                        className="p-1 rounded-lg text-[#9CA3AF] hover:text-rose-400 hover:bg-white/[0.06] transition-colors cursor-pointer"
                        title="إغلاق"
                        aria-label="إغلاق"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <div className="bg-[#121418] rounded-xl p-2.5 space-y-2 border border-white/[0.06]">
                    {translationState?.isLoading ? (
                      <div className="flex items-center justify-center gap-2 py-2.5 text-[#5EC6F2] text-xs">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>جارٍ الترجمة...</span>
                      </div>
                    ) : translationState?.error ? (
                      <div className="py-1.5 text-center space-y-1">
                        <p className="text-[11px] text-rose-400">{translationState.error}</p>
                        <button
                          type="button"
                          onClick={() => handleTranslateGoogle()}
                          className="p-1.5 text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] rounded-lg cursor-pointer transition-colors"
                          title="إعادة المحاولة"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="font-medium text-[#F3F4F6] text-xs sm:text-sm leading-relaxed select-text break-words max-h-48 overflow-y-auto pr-1">
                          {translationState?.translatedText || "لا توجد ترجمة"}
                        </div>

                        <div className="flex items-center justify-between pt-1.5 border-t border-white/[0.06]">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={handleSpeakTranslation}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#5EC6F2] hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer"
                              title="استماع لنطق الترجمة"
                              aria-label="استماع لنطق الترجمة"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={handleCopyTranslation}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer"
                              title="نسخ الترجمة"
                              aria-label="نسخ الترجمة"
                            >
                              {translationCopied ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.5]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <div className="w-px h-3 bg-white/[0.1] mx-1" />

                            <button
                              type="button"
                              onClick={handleReplaceSelectionWithTranslation}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-emerald-400 hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer"
                              title="استبدال النص المحدد بهذه الترجمة"
                              aria-label="استبدال النص المحدد"
                            >
                              <Replace className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={handleInsertTranslationAfter}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#5EC6F2] hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer"
                              title="إدراج الترجمة بين قوسين بجانب النص"
                              aria-label="إدراج الترجمة"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <a
                            href={`https://translate.google.com/?sl=auto&tl=${translationState?.targetLang || "ar"}&text=${encodeURIComponent(translationState?.originalText || "")}&op=translate`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer"
                            title="فتح في Google Translate"
                            aria-label="فتح في Google Translate"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* 7. VOICE MODEL SETTINGS MODAL — Sleek Dark Design                 */}
        {/* ================================================================= */}
        {showVoiceSettingsModal && (
          <div
            id="voice-settings-modal-backdrop"
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
            dir="rtl"
            onClick={() => setShowVoiceSettingsModal(false)}
          >
            <div
              id="voice-settings-modal-card"
              className="bg-[#16181D] text-[#F3F4F6] max-w-lg w-full rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] border border-white/[0.09] animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#5EC6F2]/12 text-[#5EC6F2] flex items-center justify-center shrink-0">
                    <Volume2 className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm text-[#F3F4F6]">إعدادات الصوت والنطق</h3>
                  </div>
                </div>
                <button
                  type="button"
                  id="btn-close-voice-settings"
                  onClick={() => setShowVoiceSettingsModal(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                  title="إغلاق"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-5 overflow-y-auto flex-1 custom-scrollbar">
                {/* Language preview */}
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-[#7D8590]">لغة المعاينة</div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {PROOFREAD_LANGUAGES.map((lang) => (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => setTestVoiceLang(lang.id)}
                        className={`py-2 px-1.5 rounded-xl text-[11px] font-medium transition-all border cursor-pointer flex items-center justify-center gap-1 ${
                          testVoiceLang === lang.id
                            ? "bg-[#5EC6F2]/12 border-[#5EC6F2]/50 text-[#F3F4F6]"
                            : "bg-[#121418] hover:border-white/[0.15] text-[#9CA3AF] border-white/[0.07]"
                        }`}
                      >
                        <span>{lang.flag}</span>
                        <span className="truncate">{lang.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Voice models */}
                <div className="space-y-3">
                  <div className="text-[11px] font-medium text-[#7D8590]">محرك الصوت</div>

                  {/* Google TTS */}
                  <div
                    onClick={() => handleSelectVoiceModel("google")}
                    className={`p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                      selectedVoiceModel === "google"
                        ? "bg-[#5EC6F2]/10 border-[#5EC6F2]/50"
                        : "bg-[#121418] hover:border-white/[0.15] border-white/[0.07]"
                    }`}
                  >
                    <input
                      type="radio"
                      name="voice-model"
                      checked={selectedVoiceModel === "google"}
                      onChange={() => handleSelectVoiceModel("google")}
                      className="mt-1 accent-[#5EC6F2] cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-xs text-[#F3F4F6]">Google Translate TTS</span>
                        <span className="text-[10px] text-[#5EC6F2]">موصى به</span>
                      </div>
                      <p className="text-[11px] text-[#7D8590] mt-0.5">
                        سريع وواضح لجميع اللغات.
                      </p>
                    </div>
                  </div>

                  {/* Supertonic 3 */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#7D8590] flex items-center gap-1.5">
                      <Sparkles className="w-3 h-3 text-[#5EC6F2]" />
                      <span>Supertonic 3</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {SUPERTONIC3_VOICES.map((sv) => (
                        <div
                          key={sv.voiceKey}
                          onClick={() => handleSelectVoiceModel(sv.voiceKey)}
                          className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                            selectedVoiceModel === sv.voiceKey
                              ? "bg-[#5EC6F2]/10 border-[#5EC6F2]/50"
                              : "bg-[#121418] hover:border-white/[0.15] border-white/[0.07]"
                          }`}
                        >
                          <input
                            type="radio"
                            name="voice-model"
                            checked={selectedVoiceModel === sv.voiceKey}
                            onChange={() => handleSelectVoiceModel(sv.voiceKey)}
                            className="mt-0.5 accent-[#5EC6F2] cursor-pointer"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-medium text-xs text-[#F3F4F6] flex items-center gap-1 truncate">
                              <span>{sv.name}</span>
                              <span className="text-[10px] text-[#7D8590]">
                                ({sv.gender === "female" ? "أنثوي" : "ذكوري"})
                              </span>
                            </div>
                            <div className="text-[10px] text-[#7D8590] mt-0.5 truncate">
                              {sv.description}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Piper models */}
                  {getPiperModelsForLang(testVoiceLang).length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-medium text-[#7D8590]">
                        Piper ({testVoiceLang})
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {getPiperModelsForLang(testVoiceLang).map((model) => (
                          <div
                            key={model.id}
                            onClick={() => handleSelectVoiceModel(model.id)}
                            className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                              selectedVoiceModel === model.id
                                ? "bg-[#5EC6F2]/10 border-[#5EC6F2]/50"
                                : "bg-[#121418] hover:border-white/[0.15] border-white/[0.07]"
                            }`}
                          >
                            <input
                              type="radio"
                              name="voice-model"
                              checked={selectedVoiceModel === model.id}
                              onChange={() => handleSelectVoiceModel(model.id)}
                              className="mt-0.5 accent-[#5EC6F2] cursor-pointer"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-xs text-[#F3F4F6] flex items-center gap-1 truncate">
                                <span>{model.flag}</span>
                                <span>{model.name}</span>
                              </div>
                              <div className="text-[10px] text-[#7D8590] mt-0.5 truncate">
                                {model.desc}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Browser Web Speech */}
                  <div className="space-y-1.5">
                    <div
                      onClick={() => handleSelectVoiceModel("webspeech")}
                      className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-start gap-2.5 ${
                        selectedVoiceModel === "webspeech"
                          ? "bg-[#5EC6F2]/10 border-[#5EC6F2]/50"
                          : "bg-[#121418] hover:border-white/[0.15] border-white/[0.07]"
                      }`}
                    >
                      <input
                        type="radio"
                        name="voice-model"
                        checked={selectedVoiceModel === "webspeech"}
                        onChange={() => handleSelectVoiceModel("webspeech")}
                        className="mt-0.5 accent-[#5EC6F2] cursor-pointer"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-xs text-[#F3F4F6] flex items-center gap-2">
                          <span>نطق المتصفح</span>
                          <span className="text-[10px] text-[#7D8590]">أوفلاين</span>
                        </div>
                      </div>
                    </div>

                    {availableVoices.length > 0 && (
                      <select
                        value={
                          isSupertonic3Voice(selectedVoiceModel) ||
                          selectedVoiceModel.startsWith("de_") ||
                          selectedVoiceModel.startsWith("ar_") ||
                          selectedVoiceModel.startsWith("en_") ||
                          selectedVoiceModel === "google" ||
                          selectedVoiceModel === "webspeech"
                            ? ""
                            : selectedVoiceModel
                        }
                        onChange={(e) => {
                          if (e.target.value) {
                            handleSelectVoiceModel(e.target.value);
                          }
                        }}
                        className="w-full text-xs p-2.5 rounded-xl bg-[#121418] border border-white/[0.07] text-[#D1D5DB] outline-none focus:border-[#5EC6F2]/50 cursor-pointer"
                      >
                        <option value="" className="bg-[#16181D]">اختر صوتاً من الجهاز...</option>
                        {availableVoices.map((v) => (
                          <option key={v.voiceURI} value={v.voiceURI} className="bg-[#16181D]">
                            {v.name} ({v.lang})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>

                {/* Speech Rate */}
                <div className="space-y-2">
                  <div className="text-[11px] font-medium text-[#7D8590]">سرعة النطق</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { rate: 0.8, label: "0.8×" },
                      { rate: 0.92, label: "0.9×" },
                      { rate: 1.0, label: "1.0×" },
                      { rate: 1.2, label: "1.2×" }
                    ].map((item) => (
                      <button
                        key={item.rate}
                        type="button"
                        onClick={() => handleSetSpeechRate(item.rate)}
                        className={`py-2 rounded-xl font-medium text-xs tabular-nums transition-all border cursor-pointer text-center ${
                          speechRate === item.rate
                            ? "bg-[#5EC6F2] text-[#0E171D] border-[#5EC6F2] font-semibold"
                            : "bg-[#121418] hover:border-white/[0.15] text-[#D1D5DB] border-white/[0.07]"
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Audio Test */}
                <button
                  type="button"
                  id="btn-test-voice-sample"
                  onClick={() => handleTestVoiceInModal()}
                  className={`w-full h-10 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    isTestingVoice
                      ? "bg-[#5EC6F2]/20 text-[#5EC6F2] border border-[#5EC6F2]/40 animate-pulse"
                      : "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                  }`}
                >
                  <Volume2 className="w-4 h-4" />
                  <span>{isTestingVoice ? "جارٍ التشغيل..." : "تجربة الصوت"}</span>
                </button>
              </div>

              {/* Footer */}
              <div className="px-5 py-3 bg-[#14161A] border-t border-white/[0.07] flex items-center justify-end shrink-0">
                <button
                  type="button"
                  id="btn-save-voice-settings"
                  onClick={() => setShowVoiceSettingsModal(false)}
                  className="px-5 h-9 bg-white/[0.08] hover:bg-white/[0.14] text-[#F3F4F6] font-medium text-xs rounded-xl transition-all cursor-pointer"
                >
                  تم
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* 8. GOOGLE TRANSLATE MODAL — Sleek Dark Design                     */}
        {/* ================================================================= */}
        {showTranslateModal && (
          <div
            id="google-translate-modal-backdrop"
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
            dir="rtl"
            onClick={() => setShowTranslateModal(false)}
          >
            <div
              id="google-translate-modal-card"
              className="bg-[#16181D] text-[#F3F4F6] max-w-lg w-full rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] border border-white/[0.09] animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#5EC6F2]/12 text-[#5EC6F2] flex items-center justify-center shrink-0">
                    <Languages className="w-4.5 h-4.5" />
                  </div>
                  <h3 className="font-semibold text-sm text-[#F3F4F6]">ترجمة Google</h3>
                </div>
                <button
                  type="button"
                  id="btn-close-translate-modal"
                  onClick={() => setShowTranslateModal(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                  title="إغلاق"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 overflow-y-auto space-y-4">
                <textarea
                  id="input-custom-translate-text"
                  value={customTranslateInput}
                  onChange={(e) => setCustomTranslateInput(e.target.value)}
                  placeholder="اكتب أو الصق النص هنا..."
                  rows={3}
                  className="w-full px-3.5 py-3 bg-[#121418] border border-white/[0.08] rounded-xl text-xs sm:text-sm text-[#F3F4F6] placeholder-[#525866] focus:outline-none focus:border-[#5EC6F2]/50 transition-all resize-none"
                />

                {/* Language row & submit */}
                <div className="flex items-center justify-between gap-2 p-2 bg-[#121418] border border-white/[0.07] rounded-xl">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-[#D1D5DB] px-2 py-1 text-xs">
                      {translationState?.sourceLang === "ar"
                        ? "🇸🇦 العربية"
                        : translationState?.sourceLang === "de"
                        ? "🇩🇪 الألمانية"
                        : translationState?.sourceLang === "en"
                        ? "🇬🇧 الإنجليزية"
                        : "تلقائي"}
                    </span>
                    <button
                      type="button"
                      onClick={handleSwapTranslationLanguages}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-[#5EC6F2] hover:bg-white/[0.06] cursor-pointer transition-colors"
                      title="عكس اللغات"
                      aria-label="عكس اللغات"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                    </button>
                    <select
                      value={translationState?.targetLang || "ar"}
                      onChange={(e) => handleChangeTranslationTargetLang(e.target.value)}
                      className="bg-[#1B1E24] border border-white/[0.08] px-2.5 py-1 rounded-lg font-medium text-xs text-[#5EC6F2] outline-none cursor-pointer"
                    >
                      {GOOGLE_TRANSLATE_LANGS.map((l) => (
                        <option key={l.code} value={l.code} className="bg-[#1B1E24] text-[#F3F4F6]">
                          {l.flag} {l.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    id="btn-run-custom-translate"
                    onClick={() => handleTranslateGoogle(customTranslateInput)}
                    disabled={!customTranslateInput.trim() || translationState?.isLoading}
                    className="h-8 px-3.5 bg-[#5EC6F2] hover:bg-[#77D2F7] disabled:opacity-40 text-[#0E171D] rounded-lg font-semibold text-xs flex items-center gap-1.5 transition-all cursor-pointer shrink-0"
                  >
                    {translationState?.isLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Languages className="w-3.5 h-3.5" />
                    )}
                    <span>ترجمة</span>
                  </button>
                </div>

                {/* Output */}
                {translationState && (
                  <div className="p-3.5 bg-[#121418] text-[#F3F4F6] rounded-xl space-y-2 border border-white/[0.07]">
                    <div className="flex items-center justify-between text-[11px] text-[#7D8590] border-b border-white/[0.06] pb-2">
                      <span>النتيجة</span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={handleSpeakTranslation}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#5EC6F2] hover:bg-white/[0.08] cursor-pointer transition-colors"
                          title="استماع"
                          aria-label="استماع"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyTranslation}
                          className="w-7 h-7 rounded-lg flex items-center justify-center text-[#D1D5DB] hover:text-white hover:bg-white/[0.08] cursor-pointer transition-colors"
                          title="نسخ"
                          aria-label="نسخ"
                        >
                          {translationCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.5]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="text-sm leading-relaxed select-text break-words">
                      {translationState.isLoading ? (
                        <div className="flex items-center gap-2 py-2 text-[#5EC6F2] text-xs">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>جارٍ الترجمة...</span>
                        </div>
                      ) : translationState.error ? (
                        <span className="text-rose-400 text-xs">{translationState.error}</span>
                      ) : (
                        translationState.translatedText
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3 bg-[#14161A] border-t border-white/[0.07] flex items-center justify-between shrink-0">
                <a
                  href={`https://translate.google.com/?sl=auto&tl=${translationState?.targetLang || "ar"}&text=${encodeURIComponent(customTranslateInput)}&op=translate`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-[#5EC6F2] hover:bg-white/[0.08] transition-colors"
                  title="فتح في موقع Google Translate"
                  aria-label="فتح في موقع Google Translate"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setShowTranslateModal(false)}
                  className="px-5 h-9 bg-white/[0.08] hover:bg-white/[0.14] text-[#F3F4F6] font-medium text-xs rounded-xl transition-all cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
        </>
      )}

      {/* Shared Note Details Popover (works in both Home cards & Editor) */}
      {showDetailsModal && (() => {
        const targetNote =
          notes.find((n) => n.id === detailsTargetNoteId) || activeNote;
        if (!targetNote) return null;
        const rawText = (targetNote.plainText || getPlainText(targetNote.content)).trim();
        const detailsWordCount = rawText ? rawText.split(/\s+/).filter(Boolean).length : 0;
        const detailsCharCount = rawText.length;

        return (
          <>
            <div
              className="fixed inset-0 bg-black/50 z-50 backdrop-blur-2xs"
              onClick={() => setShowDetailsModal(false)}
            />
            <div
              className="fixed inset-x-3 bottom-4 sm:bottom-auto sm:inset-x-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 bg-[#1B1E24] border border-white/[0.1] rounded-2xl p-4 shadow-2xl z-50 w-auto sm:w-80 max-w-[calc(100vw-24px)] text-right animate-in fade-in zoom-in-95"
              dir="rtl"
            >
              <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-white/[0.07]">
                <div className="font-semibold text-xs text-[#F3F4F6] flex items-center gap-2 min-w-0">
                  <Info className="w-4 h-4 text-[#5EC6F2] shrink-0" />
                  <span className="truncate">تفاصيل الورقة</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDetailsModal(false)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#9CA3AF] hover:text-white hover:bg-white/[0.08] cursor-pointer shrink-0"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.05]">
                  <span className="text-[#7D8590]">عدد الكلمات</span>
                  <span className="text-[#F3F4F6] font-medium tabular-nums">
                    {detailsWordCount} كلمة
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.05]">
                  <span className="text-[#7D8590]">عدد الأحرف</span>
                  <span className="text-[#F3F4F6] font-medium tabular-nums">
                    {detailsCharCount} حرف
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-1.5 border-b border-white/[0.05]">
                  <span className="text-[#7D8590] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 opacity-75" />
                    <span>تاريخ الإنشاء</span>
                  </span>
                  <span className="text-[#D1D5DB] tabular-nums">
                    {new Date(targetNote.createdAt).toLocaleDateString("ar-EG", {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 py-1.5">
                  <span className="text-[#7D8590]">آخر تعديل</span>
                  <span className="text-[#D1D5DB] tabular-nums">
                    {new Date(targetNote.updatedAt || targetNote.createdAt).toLocaleDateString("ar-EG", {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })}
                  </span>
                </div>
              </div>
            </div>
          </>
        );
      })()}

      {/* Shared In-App Delete Confirmation Modal (reliable in iframes & mobile) */}
      {deleteTargetNoteId && (() => {
        const targetNote = notes.find((n) => n.id === deleteTargetNoteId);
        const titleLabel = targetNote?.title.trim() || "ورقة بدون عنوان";
        return (
          <>
            <div
              className="fixed inset-0 bg-black/55 z-50 backdrop-blur-2xs"
              onClick={() => setDeleteTargetNoteId(null)}
            />
            <div
              className="fixed inset-x-4 top-1/2 -translate-y-1/2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 bg-[#1B1E24] border border-white/[0.1] rounded-2xl p-5 shadow-2xl z-50 w-auto sm:w-80 max-w-[calc(100vw-32px)] text-right animate-in fade-in zoom-in-95"
              dir="rtl"
              role="alertdialog"
              aria-modal="true"
            >
              <div className="flex items-center gap-2.5 mb-2">
                <div className="w-9 h-9 rounded-xl bg-rose-500/12 border border-rose-500/20 flex items-center justify-center shrink-0">
                  <Trash2 className="w-4 h-4 text-rose-400" />
                </div>
                <h3 className="text-sm font-semibold text-[#F3F4F6]">
                  حذف الورقة
                </h3>
              </div>
              <p className="text-xs text-[#9CA3AF] leading-relaxed mb-5">
                هل تريد بالتأكيد حذف «<span className="text-[#E5E7EB] font-medium">{titleLabel}</span>»؟ لا يمكن التراجع عن هذا الإجراء.
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteTargetNoteId(null)}
                  className="h-9 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#E5E7EB] transition-colors cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteNote}
                  className="h-9 px-4 rounded-xl bg-rose-500 hover:bg-rose-400 active:scale-[0.98] text-xs font-semibold text-white transition-all cursor-pointer"
                >
                  حذف
                </button>
              </div>
            </div>
          </>
        );
      })()}
    </main>
  );
};
