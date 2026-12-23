import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X, Flag, Volume2, HelpCircle, RefreshCw, CheckCircle, AlertCircle, Timer, Award, Trophy, ArrowLeft, ArrowRight, Play, Pause, Eye, RotateCcw, ThumbsUp, ThumbsDown, Sparkles, ChevronRight, ChevronLeft, ChevronUp, ChevronDown, MoreHorizontal, Sliders, Shuffle, EyeOff, VolumeX, Clock, Layers, Pencil, Plus, Check, DownloadCloud, Image as ImageIcon, CheckCircle2, Loader2, Download, Minimize2, Maximize2, Repeat, Trash2, ArrowUp, ArrowDown, Music, Mic, Save, Square, Bot, MessageSquare, Activity, Search } from "lucide-react";
import { Flashcard, Folder, ReviewMethod, getSafeImageStyle, getCardSearchQuery, SpeakingChallengeItem, sanitizeCardArticleAndSentence, isGermanSentence, isImageUrlBroken, markImageUrlBroken, healBrokenCardImage, promoteCandidateListToCard, isSupertonic3Voice, buildSupertonic3QueryParams } from "../types";
import { speakClient, preloadTTS, ttsCache, stopActiveAudio, fadeAndStopAudio, preloadImage, imageCache, invalidateImageCache, playPiperLocalWasm, playGradioClientAudio } from "./Modals";
import { motion, AnimatePresence, MotionConfig } from "motion/react";
import { ReviewChatModal } from "./ReviewChatModal";
import { RepetitionSessionView } from "./RepetitionSessionView";
import { SpokenChallengeSessionView } from "./SpokenChallengeSessionView";
import { UnifiedNavigationTrack } from "./UnifiedNavigationTrack";

export const globallyLoadedImages = new Set<string>();
let sharedAudioCtx: AudioContext | null = null;

export const getSharedAudioContext = (): AudioContext | null => {
  try {
    if (typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch (e) {
    console.warn("Failed to initialize or resume shared AudioContext", e);
    return null;
  }
};

// Global unlock listener on mobile devices
if (typeof window !== "undefined") {
  const unlockAudioContext = () => {
    try {
      const ctx = getSharedAudioContext();
      if (ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
    } catch (e) {}
  };
  window.addEventListener("touchstart", unlockAudioContext, { passive: true });
  window.addEventListener("touchend", unlockAudioContext, { passive: true });
  window.addEventListener("click", unlockAudioContext, { passive: true });
  window.addEventListener("keydown", unlockAudioContext, { passive: true });
}

export const ddgImagesCache: { [query: string]: string[] } = {};
export const brokenImagesSet = new Set<string>();

const prefetchDdgImagesForCard = async (card: Flashcard) => {
  // Only preload primary card images for offline use
  if (card.frontImage && !brokenImagesSet.has(card.frontImage)) {
    preloadImage(card.frontImage).catch(() => {});
  }
  if (card.backImage && !brokenImagesSet.has(card.backImage)) {
    preloadImage(card.backImage).catch(() => {});
  }

  // Candidate links remain URLs only (do not download their binaries offline)
  if (card.autoImageCandidates && Array.isArray(card.autoImageCandidates) && card.autoImageCandidates.length > 0) {
    try {
      if (!localStorage.getItem(`auto_images_${card.id}`)) {
        localStorage.setItem(`auto_images_${card.id}`, JSON.stringify(card.autoImageCandidates));
      }
    } catch {}
    return;
  }

  try {
    const rawAuto = localStorage.getItem(`auto_images_${card.id}`);
    if (rawAuto) {
      const parsed = JSON.parse(rawAuto);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return;
      }
    }
  } catch {}

  const query = getCardSearchQuery(card);
  if (!query || ddgImagesCache[query]) return;

  try {
    const res = await fetch(`/api/images?q=${encodeURIComponent(query)}&page=1&provider=duckduckgo`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.hits && data.hits.length > 0) {
        const urls = data.hits.slice(0, 10)
          .map((h: any) => h.largeImageURL || h.webformatURL)
          .filter((url: string) => typeof url === "string" && url.startsWith("http") && !brokenImagesSet.has(url));

        ddgImagesCache[query] = urls;
        try {
          if (urls.length > 0) {
            localStorage.setItem(`auto_images_${card.id}`, JSON.stringify(urls));
          }
        } catch {}
      }
    }
  } catch (err) {
    console.error("Failed to fetch candidate image links for card:", query, err);
  }
};

export interface RepeatSequenceStep {
  id: string;
  type: "speak" | "pause" | "note";
  voice?: string;
  pauseDuration?: number;
  noteType?:
    | "start"
    | "end"
    | "chime"
    | "ding"
    | "pop"
    | "marimba"
    | "success"
    | "double_chime"
    | "tick"
    | "bell"
    | "laser";
  includeArticle?: "auto" | "with" | "indefinite" | "without";
}

export const getFrontSpeechText = (
  card: Flashcard | { frontText: string; correctArticle?: string; frontLang?: string; isArticleMode?: boolean } | null | undefined,
  speakArticle: boolean = true
): string => {
  if (!card || !card.frontText) return "";
  const rawText = card.frontText.trim();
  const lang = (card.frontLang || "de").toLowerCase().split("-")[0].split("_")[0];

  // If not German or it's a full sentence, return original text as-is
  if (lang !== "de" || isGermanSentence(rawText)) {
    return rawText;
  }

  // Determine article (from correctArticle or prefix in text)
  let article = card.correctArticle ? card.correctArticle.trim().toLowerCase() : "";
  if (!article) {
    const match = rawText.match(/^(der|die|das)\s+/i);
    if (match) {
      article = match[1].toLowerCase();
    }
  }

  // Extract clean noun (without leading article if present)
  let cleanNoun = rawText;
  const matchArticlePrefix = cleanNoun.match(/^(der|die|das)\s+(.+)$/i);
  if (matchArticlePrefix) {
    cleanNoun = matchArticlePrefix[2].trim();
  }

  if (speakArticle) {
    if (article) {
      const artWord = article === "die-plural" ? "die" : article;
      return `${artWord} ${cleanNoun}`;
    }
    return rawText;
  } else {
    return cleanNoun;
  }
};

export const formatTextForArticleMode = (
  text: string,
  mode?: "auto" | "with" | "indefinite" | "without",
  card?: Flashcard | null
): string => {
  if (!text || !mode || mode === "auto") return text;

  const trimmedText = text.trim();

  // Check if the front text is a single noun or a full sentence/phrase
  const cleanTokens = trimmedText.replace(/\([^)]*\)/g, "").replace(/\s*\/.*$/, "").trim().split(/\s+/);
  const isSingleNoun = cleanTokens.length === 1 && !/[.!?]$/.test(trimmedText);

  // Article mode is considered active ONLY for single words with isArticleMode === true or correctArticle
  const isArticleActive = Boolean((card?.isArticleMode || card?.correctArticle) && isSingleNoun);

  // If article mode is not active for this card or it is a sentence, read automatically (raw card text)
  if (!isArticleActive && (mode === "with" || mode === "indefinite" || mode === "without")) {
    return text;
  }

  // Determine the article stored in the card (or detect from text if present)
  let rawArt = card?.correctArticle?.trim()?.toLowerCase() || "";
  if (!rawArt) {
    const match = trimmedText.match(/^(der|die|das)\s+/i);
    if (match) {
      rawArt = match[1].toLowerCase();
    }
  }

  // Extract clean noun without leading article if present
  let cleanNoun = trimmedText;
  const germanArticlesRegex = /^(der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines)\s+/i;

  if (rawArt) {
    const checkArt = rawArt === "die-plural" ? "die" : rawArt;
    if (cleanNoun.toLowerCase().startsWith(checkArt + " ")) {
      cleanNoun = cleanNoun.slice(checkArt.length).trim();
    } else if (germanArticlesRegex.test(cleanNoun)) {
      cleanNoun = cleanNoun.replace(germanArticlesRegex, "").trim();
    }
  } else if (germanArticlesRegex.test(cleanNoun)) {
    cleanNoun = cleanNoun.replace(germanArticlesRegex, "").trim();
  }

  // 1. Without Article
  if (mode === "without") {
    return cleanNoun;
  }

  // 2. Definite Article (der / die / das)
  if (mode === "with") {
    let defArt = rawArt;
    if (defArt === "die-plural") defArt = "die";
    if (!defArt) defArt = "der";
    return `${defArt} ${cleanNoun}`;
  }

  // 3. Indefinite Article (ein / eine)
  if (mode === "indefinite") {
    if (rawArt === "der" || rawArt === "das") {
      return `ein ${cleanNoun}`;
    } else if (rawArt === "die") {
      return `eine ${cleanNoun}`;
    } else if (rawArt === "die-plural") {
      // Plural in German has NO indefinite article
      return cleanNoun;
    } else {
      return `ein ${cleanNoun}`;
    }
  }

  return text;
};

export interface CardArticleDotInfo {
  type: "masculine" | "feminine" | "neuter" | "plural";
  article: "der" | "die" | "das" | "die-plural";
  label: string;
  dotClass: string;
}

export const getCardArticleDotInfo = (card?: Flashcard | null): CardArticleDotInfo | null => {
  if (!card) return null;
  let art = (card.correctArticle || "").toLowerCase().trim();
  if (!art) {
    const m = (card.frontText || "").match(/^(der|die|das)\b/i);
    if (m) art = m[1].toLowerCase();
  }
  if (!art) return null;

  // Check for plural indicators first
  const isPlural =
    art === "die-plural" ||
    art === "plural" ||
    art === "pl" ||
    art.includes("plural") ||
    art === "die (جمع)" ||
    art === "die (plural)" ||
    (art === "die" && (
      (card.frontText && /\((?:pl\.|plural|جمع)\)/i.test(card.frontText)) ||
      (card.translationHint && /(?:جمع|plural)/i.test(card.translationHint)) ||
      (card.backText && /(?:جمع|plural)/i.test(card.backText))
    ));

  if (isPlural) {
    return {
      type: "plural",
      article: "die-plural",
      label: "أداة الجمع (die) - أصفر",
      dotClass: "bg-amber-400 border border-amber-500/80 shadow-xs shadow-amber-400/50"
    };
  }

  if (art === "der" || art === "m" || art === "masculine") {
    return {
      type: "masculine",
      article: "der",
      label: "أداة المذكر (der) - أزرق",
      dotClass: "bg-blue-500 border border-blue-600/80 shadow-xs shadow-blue-500/50"
    };
  }

  if (art === "die" || art === "f" || art === "feminine") {
    return {
      type: "feminine",
      article: "die",
      label: "أداة المؤنث (die) - أحمر",
      dotClass: "bg-rose-500 border border-rose-600/80 shadow-xs shadow-rose-500/50"
    };
  }

  if (art === "das" || art === "n" || art === "neuter") {
    return {
      type: "neuter",
      article: "das",
      label: "أداة المحايد (das) - أخضر",
      dotClass: "bg-emerald-500 border border-emerald-600/80 shadow-xs shadow-emerald-500/50"
    };
  }

  return null;
};

export interface SavedCustomRepeatPlan {
  id: string;
  name: string;
  sequence: RepeatSequenceStep[];
}

export const DEFAULT_REPEAT_SEQUENCE: RepeatSequenceStep[] = [
  { id: "s1", type: "speak", voice: "default" },
  { id: "s2", type: "pause", pauseDuration: 1.0 },
  { id: "s3", type: "speak", voice: "default" },
];

export const PRESET_REPEAT_PLANS: SavedCustomRepeatPlan[] = [
  {
    id: "preset_balanced_2x",
    name: "2x متوازن (افتراضي)",
    sequence: [
      { id: "s1", type: "speak", voice: "default" },
      { id: "s2", type: "pause", pauseDuration: 1.0 },
      { id: "s3", type: "speak", voice: "default" },
    ],
  },
  {
    id: "preset_intensive_3x",
    name: "3x ثلاثي مكثف",
    sequence: [
      { id: "s1", type: "speak", voice: "default" },
      { id: "s2", type: "pause", pauseDuration: 0.5 },
      { id: "s3", type: "speak", voice: "default" },
      { id: "s4", type: "pause", pauseDuration: 0.5 },
      { id: "s5", type: "speak", voice: "default" },
    ],
  },
  {
    id: "preset_interactive_training",
    name: "🎤 لوحة التدريب والترديد",
    sequence: [
      { id: "s1", type: "speak", voice: "primary" },
      { id: "s2", type: "pause", pauseDuration: 0.5 },
      { id: "s3", type: "speak", voice: "primary" },
      { id: "s4", type: "note", noteType: "start" },
      { id: "s5", type: "pause", pauseDuration: 3.0 },
      { id: "s6", type: "note", noteType: "end" },
      { id: "s7", type: "speak", voice: "secondary" },
    ],
  },
];

export const playAudioNote = (
  type:
    | "start"
    | "end"
    | "chime"
    | "ding"
    | "pop"
    | "marimba"
    | "success"
    | "double_chime"
    | "tick"
    | "bell"
    | "laser"
    | string
) => {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;

    const fire = () => {
      try {
        const now = ctx.currentTime;

        const playTone = (
          freq: number,
          duration: number,
          waveType: OscillatorType = "sine",
          startGain = 0.2,
          freqEnd?: number,
          delay = 0
        ) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = waveType;
          osc.connect(gain);
          gain.connect(ctx.destination);

          const tStart = now + delay;
          const tEnd = tStart + duration;

          osc.frequency.setValueAtTime(freq, tStart);
          if (freqEnd !== undefined) {
            osc.frequency.exponentialRampToValueAtTime(Math.max(freqEnd, 10), tEnd);
          }

          gain.gain.setValueAtTime(startGain, tStart);
          gain.gain.exponentialRampToValueAtTime(0.001, tEnd);

          osc.start(tStart);
          osc.stop(tEnd);
        };

        if (type === "start") {
          playTone(523.25, 0.25, "sine", 0.22, 659.25);
        } else if (type === "end") {
          playTone(659.25, 0.25, "sine", 0.22, 440);
        } else if (type === "ding") {
          playTone(1046.5, 0.3, "sine", 0.25);
        } else if (type === "pop") {
          playTone(600, 0.08, "sine", 0.25, 150);
        } else if (type === "marimba") {
          playTone(523.25, 0.18, "sine", 0.3);
          playTone(1046.5, 0.12, "triangle", 0.1, undefined, 0.01);
        } else if (type === "success") {
          playTone(523.25, 0.12, "sine", 0.2, undefined, 0);
          playTone(659.25, 0.12, "sine", 0.2, undefined, 0.08);
          playTone(783.99, 0.25, "sine", 0.22, undefined, 0.16);
        } else if (type === "double_chime") {
          playTone(880, 0.15, "triangle", 0.2, undefined, 0);
          playTone(1046.5, 0.25, "triangle", 0.2, undefined, 0.12);
        } else if (type === "tick") {
          playTone(1200, 0.03, "square", 0.12);
        } else if (type === "bell") {
          playTone(1318.51, 0.4, "sine", 0.22);
          playTone(2637, 0.2, "sine", 0.08);
        } else if (type === "laser") {
          playTone(900, 0.12, "sine", 0.22, 200);
        } else {
          // "chime" or fallback
          playTone(880, 0.35, "triangle", 0.18);
        }
      } catch (err) {
        console.warn("Could not play oscillator tone", err);
      }
    };

    if (ctx.state === "suspended") {
      ctx.resume().then(fire).catch(fire);
    } else {
      fire();
    }
  } catch (err) {
    console.warn("Could not play audio note", err);
  }
};

interface ImageWithSkeletonProps {
  src: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  referrerPolicy?: React.HTMLAttributeReferrerPolicy;
  loading?: "lazy" | "eager";
  fetchPriority?: string;
  onError?: (url: string) => void;
}

export const ImageWithSkeleton: React.FC<ImageWithSkeletonProps> = ({
  src,
  alt,
  className = "",
  style,
  referrerPolicy = "no-referrer",
  loading,
  fetchPriority,
  onError,
}) => {
  const [prevSrc, setPrevSrc] = useState(src);
  const [forceDirectSrc, setForceDirectSrc] = useState(false);

  const currentResolved = (!forceDirectSrc && src && imageCache[src]) ? imageCache[src] : src;
  const [resolvedSrc, setResolvedSrc] = useState(currentResolved);

  const [loaded, setLoaded] = useState(() => {
    if (!resolvedSrc) return true;
    if (resolvedSrc.startsWith("data:") || globallyLoadedImages.has(resolvedSrc)) return true;
    return false;
  });
  const [error, setError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const reportedErrorSrcRef = useRef<string | null>(null);

  // Synchronize state immediately in the render pass if src prop changes
  if (src !== prevSrc) {
    setPrevSrc(src);
    reportedErrorSrcRef.current = null;
    setForceDirectSrc(false);
    const nextResolved = (src && imageCache[src]) ? imageCache[src] : src;
    setResolvedSrc(nextResolved);
    const alreadyLoaded = !nextResolved || nextResolved.startsWith("data:") || globallyLoadedImages.has(nextResolved);
    setLoaded(alreadyLoaded);
    setError(false);
  }

  // If the src is already known to be broken, trigger onError once for this src
  useEffect(() => {
    if (src && (brokenImagesSet.has(src) || isImageUrlBroken(src))) {
      brokenImagesSet.add(src);
      if (reportedErrorSrcRef.current !== src) {
        reportedErrorSrcRef.current = src;
        if (onError) onError(src);
      }
    }
  }, [src, onError]);

  const handleImageError = () => {
    if (src && resolvedSrc !== src) {
      // Invalidate broken blob/cache and fallback immediately to direct original src
      invalidateImageCache(src);
      setForceDirectSrc(true);
      setResolvedSrc(src);
      setError(false);
      setLoaded(false);
    } else {
      if (src) {
        brokenImagesSet.add(src);
        markImageUrlBroken(src);
      }
      setError(true);
      if (onError && src && reportedErrorSrcRef.current !== src) {
        reportedErrorSrcRef.current = src;
        onError(src);
      }
    }
  };

  useEffect(() => {
    if (src && !imageCache[src] && !forceDirectSrc && src.startsWith("http")) {
      preloadImage(src).then((blobUrl) => {
        if (blobUrl && blobUrl !== src) {
          setResolvedSrc(blobUrl);
        }
      }).catch(() => {});
    }
  }, [src, forceDirectSrc]);

  useEffect(() => {
    if (!resolvedSrc) return;

    // Check if browser DOM says it's already completely loaded and valid
    if (imgRef.current && imgRef.current.complete) {
      if (imgRef.current.naturalWidth > 0) {
        globallyLoadedImages.add(resolvedSrc);
        setLoaded(true);
        return;
      } else {
        handleImageError();
        return;
      }
    }

    // Secondary instantaneous check using Image object
    const img = new Image();
    img.src = resolvedSrc;
    if (img.complete) {
      if (img.naturalWidth > 0) {
        globallyLoadedImages.add(resolvedSrc);
        setLoaded(true);
        return;
      } else {
        handleImageError();
        return;
      }
    }

    let isMounted = true;

    // Safety fallback timeout: if stuck on loading for > 4.5 seconds
    const timeoutId = setTimeout(() => {
      if (isMounted && !loaded) {
        if (src && resolvedSrc !== src) {
          invalidateImageCache(src);
          setForceDirectSrc(true);
          setResolvedSrc(src);
        } else {
          setLoaded(true);
        }
      }
    }, 4500);

    img.onload = () => {
      if (isMounted) {
        clearTimeout(timeoutId);
        if (img.naturalWidth > 0) {
          globallyLoadedImages.add(resolvedSrc);
          setLoaded(true);
        } else {
          handleImageError();
        }
      }
    };

    img.onerror = () => {
      if (isMounted) {
        clearTimeout(timeoutId);
        handleImageError();
      }
    };

    return () => {
      isMounted = false;
      clearTimeout(timeoutId);
      img.onload = null;
      img.onerror = null;
    };
  }, [resolvedSrc, src]);

  return (
    <div className="absolute inset-0 w-full h-full bg-surface-container-low flex items-center justify-center overflow-hidden">
      {!loaded && !error && (
        <div className="absolute inset-0 w-full h-full flex flex-col items-center justify-center bg-slate-100/90 dark:bg-slate-800/90 animate-pulse z-[2]">
          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary/60 mb-1.5">
            <span className="material-symbols-outlined text-lg animate-bounce">image</span>
          </div>
          <span className="text-[10px] text-outline/80 font-sans font-bold">جاري تحميل الصورة...</span>
        </div>
      )}

      {error ? (
        <div className="absolute inset-0 w-full h-full flex flex-col items-center justify-center bg-slate-100/30 dark:bg-slate-800/30 p-2 text-center z-[1] select-none">
          <span className="material-symbols-outlined text-3xl text-slate-400/40 dark:text-slate-500/40">style</span>
        </div>
      ) : (
        <img
          ref={imgRef}
          src={resolvedSrc}
          alt={alt}
          className={`${className} transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
          style={style}
          referrerPolicy={referrerPolicy}
          loading={loading}
          {...(fetchPriority ? { fetchPriority: fetchPriority as any } : {})}
          onLoad={(e) => {
            const target = e.currentTarget;
            if (target.naturalWidth > 0) {
              globallyLoadedImages.add(resolvedSrc);
              setLoaded(true);
            } else {
              handleImageError();
            }
          }}
          onError={handleImageError}
        />
      )}
    </div>
  );
};

interface StudyCardProps {
  card: Flashcard;
  globalFlipped: boolean;
  onFlipToggle: () => void;
  hideFront: boolean;
  hideBack: boolean;
  onPlayPronunciation: (text: string, lang: string) => void;
  onPlaySecondaryPronunciation?: (text: string, lang: string) => void;
  getSafeImageStyle: (pos?: string) => React.CSSProperties;
  onClassicKnow: (correct: boolean) => void;
  showPluralOverride?: boolean;
  isSwipeImageEnabled?: boolean;
  swipeSensitivity?: number;
  reviewVoiceTarget?: "primary" | "secondary";
  speakFrontArticle?: boolean;
  onUpdateCard?: (card: Flashcard) => void;
}

const StudyCard: React.FC<StudyCardProps> = ({
  card,
  globalFlipped,
  onFlipToggle,
  hideFront,
  hideBack,
  onPlayPronunciation,
  onPlaySecondaryPronunciation,
  getSafeImageStyle,
  onClassicKnow,
  showPluralOverride,
  isSwipeImageEnabled = true,
  swipeSensitivity = 40,
  reviewVoiceTarget = "primary",
  speakFrontArticle = true,
  onUpdateCard,
}) => {
  // Capture card in local state and keep ref in sync for async error healing
  const [localCard, setLocalCard] = useState(card);
  const localCardRef = useRef(card);
  localCardRef.current = localCard;
  const needsFrontPromotionRef = useRef(false);

  useEffect(() => {
    setLocalCard(card);
    localCardRef.current = card;
    needsFrontPromotionRef.current = false;
  }, [card.id, card.frontImage, card.backImage, card.autoImageCandidates]);
  
  // Track flipping locally but synchronized with global state changes
  const [localFlipped, setLocalFlipped] = useState(globalFlipped);

  const [revealFrontTemp, setRevealFrontTemp] = useState(false);
  const [revealBackTemp, setRevealBackTemp] = useState(false);
  const [showPlural, setShowPlural] = useState(false);

  // --- SWIPE TO CHANGE IMAGE STATES & FUNCTIONS ---
  const [extraImages, setExtraImages] = useState<string[]>([]);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [imagePage, setImagePage] = useState(1);
  const [isCachingCard, setIsCachingCard] = useState(false);
  const [cacheSuccessMsg, setCacheSuccessMsg] = useState(false);
  const [setAsPrimarySuccess, setSetAsPrimarySuccess] = useState(false);

  const handleSetAsPrimaryImage = (e: React.MouseEvent) => {
    e.stopPropagation();
    const selectedUrl = extraImages[currentImageIndex];
    if (!selectedUrl) return;

    const targetField = localFlipped ? "backImage" : "frontImage";
    const posField = localFlipped ? "backImagePosition" : "frontImagePosition";

    const existingCandidates = Array.isArray(localCard.autoImageCandidates)
      ? localCard.autoImageCandidates
      : extraImages;
    const mergedCandidates = [selectedUrl, ...existingCandidates.filter((u: string) => u && u !== selectedUrl)];

    const updatedCard: Flashcard = {
      ...localCard,
      [targetField]: selectedUrl,
      [posField]: "50% 50% 1.0",
      autoImageCandidates: mergedCandidates
    };
    setLocalCard(updatedCard);

    setExtraImages(prev => {
      const rest = prev.filter(u => u !== selectedUrl);
      return [selectedUrl, ...rest];
    });
    setCurrentImageIndex(0);

    // Cache the newly selected primary image offline
    preloadImage(selectedUrl).catch(() => {});

    // 1. Notify parent ReviewSession & App.tsx to update React state, localStorage and persistDB
    if (onUpdateCard) {
      onUpdateCard(updatedCard);
    }

    // 2. Save candidate links locally
    try {
      localStorage.setItem(`auto_images_${localCard.id}`, JSON.stringify(mergedCandidates));
    } catch (err) {}

    // 3. Update localStorage cached_cards
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key === "cached_cards" || key.startsWith("cached_cards_"))) {
          const raw = localStorage.getItem(key);
          if (raw) {
            try {
              const list = JSON.parse(raw);
              if (Array.isArray(list)) {
                const nextList = list.map((c: any) => c.id === localCard.id ? { ...c, [targetField]: selectedUrl } : c);
                localStorage.setItem(key, JSON.stringify(nextList));
              }
            } catch (err) {}
          }
        }
      }
    } catch (err) {}

    // 4. Direct authenticated POST to /api/data to guarantee Supabase cloud synchronization
    try {
      const activeToken = localStorage.getItem("app_auth_token");
      const authHeaders: Record<string, string> = { "Content-Type": "application/json" };
      if (activeToken) {
        authHeaders["Authorization"] = `Bearer ${activeToken}`;
      }

      let allCards: any[] = [];
      let allFolders: any[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key === "cached_cards" || key.startsWith("cached_cards_"))) {
          try {
            const parsed = JSON.parse(localStorage.getItem(key) || "[]");
            if (Array.isArray(parsed) && parsed.length > allCards.length) {
              allCards = parsed;
            }
          } catch (e) {}
        }
        if (key && (key === "cached_folders" || key.startsWith("cached_folders_"))) {
          try {
            const parsed = JSON.parse(localStorage.getItem(key) || "[]");
            if (Array.isArray(parsed) && parsed.length > allFolders.length) {
              allFolders = parsed;
            }
          } catch (e) {}
        }
      }

      const finalCards = allCards.map((c: any) => c.id === localCard.id ? { ...c, [targetField]: selectedUrl } : c);

      fetch("/api/data", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          folders: allFolders,
          cards: finalCards
        })
      }).catch((err) => {
        console.error("Direct save to /api/data failed:", err);
      });
    } catch (err) {
      console.error("Failed to persist card primary image:", err);
    }

    setSetAsPrimarySuccess(true);
    setTimeout(() => setSetAsPrimarySuccess(false), 2200);
  };

  // --- DESCRIPTION POPUP MODAL STATE & HANDLERS (LONG PRESS ONLY) ---
  const [isDescriptionModalOpen, setIsDescriptionModalOpen] = useState(false);
  const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);

  const startLongPress = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      setIsDescriptionModalOpen(true);
      if (typeof window !== "undefined" && window.navigator && window.navigator.vibrate) {
        window.navigator.vibrate(50);
      }
    }, 450);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleDescriptionClick = (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent card flip on click, do NOT open modal
    cancelLongPress();
  };

  const handleDescriptionContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDescriptionModalOpen(true);
  };

  // Review sessions are permanently in night/dark mode
  const isDark = true;

  const handleCacheThisCardImages = async () => {
    if (isCachingCard) return;
    setIsCachingCard(true);
    setCacheSuccessMsg(false);

    try {
      let urlsToCache = [...extraImages];
      if (urlsToCache.length === 0 && localCard.autoImageCandidates && localCard.autoImageCandidates.length > 0) {
        urlsToCache = [...localCard.autoImageCandidates];
      }
      if (urlsToCache.length === 0) {
        try {
          const raw = localStorage.getItem(`auto_images_${localCard.id}`);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) urlsToCache = parsed;
          }
        } catch (e) {}
      }

      if (urlsToCache.length === 0) {
        const queryTerm = getCardSearchQuery(localCard);
        if (queryTerm) {
          const apiBase = "/api/images";
          const res = await fetch(`${apiBase}?q=${encodeURIComponent(queryTerm)}&page=1&provider=duckduckgo`);
          if (res.ok) {
            const data = await res.json();
            if (data && data.hits) {
              const fetchedUrls = data.hits.slice(0, 10)
                .map((h: any) => h.largeImageURL || h.webformatURL || h.image || h.url)
                .filter((u: string) => typeof u === "string" && u.startsWith("http"));
              
              fetchedUrls.forEach((u: string) => {
                if (!urlsToCache.includes(u)) urlsToCache.push(u);
              });
            }
          }
        }
      }

      // Save candidate links to localStorage & card metadata (URLs only)
      try {
        localStorage.setItem(`auto_images_${localCard.id}`, JSON.stringify(urlsToCache));
      } catch (e) {}

      if (urlsToCache.length > 0 && (!localCard.autoImageCandidates || localCard.autoImageCandidates.length === 0)) {
        const updatedCard = { ...localCard, autoImageCandidates: urlsToCache };
        setLocalCard(updatedCard);
        if (onUpdateCard) onUpdateCard(updatedCard);
      }

      // Cache ONLY primary images offline
      if (localCard.frontImage) {
        await preloadImage(localCard.frontImage).catch(() => {});
      }
      if (localCard.backImage) {
        await preloadImage(localCard.backImage).catch(() => {});
      }

      setExtraImages(urlsToCache);
      setCacheSuccessMsg(true);
      setTimeout(() => setCacheSuccessMsg(false), 3500);
    } catch (err) {
      console.error("Failed to cache card images:", err);
    } finally {
      setIsCachingCard(false);
    }
  };

  const extraImagesRef = useRef<string[]>([]);
  extraImagesRef.current = extraImages;

  const handleImageError = (failedUrl: string) => {
    if (!failedUrl) return;
    brokenImagesSet.add(failedUrl);
    markImageUrlBroken(failedUrl);

    const currentCardObj = localCardRef.current;
    const wasPrimaryBroken =
      failedUrl === currentCardObj.frontImage ||
      !currentCardObj.frontImage ||
      brokenImagesSet.has(currentCardObj.frontImage) ||
      isImageUrlBroken(currentCardObj.frontImage);

    const { updatedCard, remainingCandidates, changed } = healBrokenCardImage(
      currentCardObj,
      failedUrl,
      extraImagesRef.current
    );

    localCardRef.current = updatedCard;
    setLocalCard(updatedCard);
    setExtraImages(remainingCandidates);

    if (wasPrimaryBroken) {
      setCurrentImageIndex(0);
    } else {
      setCurrentImageIndex(prevIndex => {
        if (prevIndex >= remainingCandidates.length) {
          return Math.max(0, remainingCandidates.length - 1);
        }
        return prevIndex;
      });
    }

    if (changed && onUpdateCard) {
      onUpdateCard(updatedCard);
    }

    if (wasPrimaryBroken && !updatedCard.frontImage) {
      needsFrontPromotionRef.current = true;
    }

    // If remaining images are low, fetch next page seamlessly in background
    if (remainingCandidates.length < 3 && !isLoadingMore) {
      const nextPage = imagePage + 1;
      setImagePage(nextPage);
      const qTerm = getCardSearchQuery(updatedCard);
      if (qTerm) fetchDdgImages(qTerm, nextPage, false);
    }
  };

  const fetchDdgImages = async (query: string, pageNum: number, isInitial: boolean) => {
    if (!query) return;

    if (isInitial && ddgImagesCache[query]) {
      const cachedUrls = ddgImagesCache[query].filter(url => !brokenImagesSet.has(url) && !isImageUrlBroken(url));
      setExtraImages(prev => {
        const combined = [...prev];
        cachedUrls.forEach((url: string) => {
          if (url && !combined.includes(url) && !brokenImagesSet.has(url) && !isImageUrlBroken(url)) {
            combined.push(url);
          }
        });
        return combined;
      });
      if (needsFrontPromotionRef.current && cachedUrls.length > 0) {
        const { updatedCard, promotedUrl } = promoteCandidateListToCard(localCardRef.current, cachedUrls);
        if (promotedUrl) {
          needsFrontPromotionRef.current = false;
          localCardRef.current = updatedCard;
          setLocalCard(updatedCard);
          if (onUpdateCard) onUpdateCard(updatedCard);
        }
      }
      return;
    }

    setIsLoadingMore(true);
    try {
      const res = await fetch(`/api/images?q=${encodeURIComponent(query)}&page=${pageNum}&provider=duckduckgo`);
      if (res.ok) {
        const data = await res.json();
        if (data && data.hits && data.hits.length > 0) {
          const newImageUrls = data.hits.slice(0, 10)
            .map((h: any) => h.largeImageURL || h.webformatURL || h.image || h.url)
            .filter((url: string) => typeof url === "string" && url.startsWith("http") && !brokenImagesSet.has(url) && !isImageUrlBroken(url));
          
          if (isInitial) {
            ddgImagesCache[query] = newImageUrls;
          }

          // Save candidate links inside the card object and localStorage (URLs only, no offline binary download)
          if (newImageUrls.length > 0) {
            const currentCard = localCardRef.current;
            const existingLinks = Array.isArray(currentCard.autoImageCandidates) ? currentCard.autoImageCandidates : [];
            const mergedLinks = Array.from(new Set([...existingLinks, ...newImageUrls]));
            try {
              localStorage.setItem(`auto_images_${currentCard.id}`, JSON.stringify(mergedLinks));
            } catch {}

            if (needsFrontPromotionRef.current) {
              const { updatedCard, promotedUrl } = promoteCandidateListToCard(currentCard, newImageUrls);
              if (promotedUrl) {
                needsFrontPromotionRef.current = false;
                const cardWithLinks = { ...updatedCard, autoImageCandidates: mergedLinks };
                localCardRef.current = cardWithLinks;
                setLocalCard(cardWithLinks);
                preloadImage(promotedUrl).catch(() => {});
                if (onUpdateCard) onUpdateCard(cardWithLinks);
              }
            } else if (mergedLinks.length !== existingLinks.length) {
              const cardWithLinks = { ...currentCard, autoImageCandidates: mergedLinks };
              localCardRef.current = cardWithLinks;
              setLocalCard(cardWithLinks);
              if (onUpdateCard) onUpdateCard(cardWithLinks);
            }
          }

          setExtraImages(prev => {
            const combined = [...prev];
            newImageUrls.forEach((url: string) => {
              if (url && !combined.includes(url) && !brokenImagesSet.has(url) && !isImageUrlBroken(url)) {
                combined.push(url);
              }
            });
            return combined;
          });
        }
      }
    } catch (err) {
      console.error("Failed to fetch swipe images:", err);
    } finally {
      setIsLoadingMore(false);
    }
  };

  useEffect(() => {
    if (!isSwipeImageEnabled) {
      if (localCard.frontImage && (brokenImagesSet.has(localCard.frontImage) || isImageUrlBroken(localCard.frontImage))) {
        handleImageError(localCard.frontImage);
      }
      setExtraImages([]);
      setCurrentImageIndex(0);
      return;
    }

    const initialList: string[] = (localCard.frontImage && !brokenImagesSet.has(localCard.frontImage) && !isImageUrlBroken(localCard.frontImage)) ? [localCard.frontImage] : [];
    
    // Load pre-stored auto 10 images from offline cache if available
    try {
      const rawAuto = localStorage.getItem(`auto_images_${localCard.id}`);
      if (rawAuto) {
        const parsedAuto = JSON.parse(rawAuto);
        if (Array.isArray(parsedAuto)) {
          parsedAuto.forEach((url: string) => {
            if (url && typeof url === "string" && !initialList.includes(url) && !brokenImagesSet.has(url) && !isImageUrlBroken(url)) {
              initialList.push(url);
            }
          });
        }
      }
    } catch (e) {}

    if (Array.isArray(localCard.autoImageCandidates)) {
      localCard.autoImageCandidates.forEach((url: string) => {
        if (url && typeof url === "string" && !initialList.includes(url) && !brokenImagesSet.has(url) && !isImageUrlBroken(url)) {
          initialList.push(url);
        }
      });
    }

    // If current frontImage is already broken, heal & promote immediately so persistent state matches
    if (localCard.frontImage && (brokenImagesSet.has(localCard.frontImage) || isImageUrlBroken(localCard.frontImage))) {
      handleImageError(localCard.frontImage);
      return;
    }

    setExtraImages(initialList);
    setCurrentImageIndex(0);
    setImagePage(1);

    // Only query server if we do NOT have cached auto images (less than 2 images in list)
    if (initialList.length < 2) {
      const qTerm = getCardSearchQuery(localCard);
      if (qTerm) fetchDdgImages(qTerm, 1, true);
    }
  }, [localCard.id, localCard.frontImage, localCard.frontText, isSwipeImageEnabled]);

  const handlePrevImage = () => {
    if (currentImageIndex > 0) {
      setCurrentImageIndex(prev => prev - 1);
    }
  };

  const handleNextImage = () => {
    if (currentImageIndex < extraImages.length - 1) {
      const nextIdx = currentImageIndex + 1;
      setCurrentImageIndex(nextIdx);
      
      // Load next batch if we reach the end
      if (nextIdx >= extraImages.length - 1 && !isLoadingMore) {
        const nextPage = imagePage + 1;
        setImagePage(nextPage);
        fetchDdgImages(localCard.frontText, nextPage, false);
      }
    }
  };

  // Touch handlers for mobile swiping
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const touchStartInBottomHalf = useRef<boolean>(false);
  const isSwiping = useRef<boolean>(false);
  const swipeTriggered = useRef<boolean>(false);
  const inlineGestureDirection = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const [isFullScreen, setIsFullScreen] = useState(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    touchStartX.current = touch.clientX;
    touchStartY.current = touch.clientY;
    isSwiping.current = true;
    swipeTriggered.current = false;
    inlineGestureDirection.current = 'none';

    // Determine if touch started in the bottom 50% of the image container
    const rect = e.currentTarget.getBoundingClientRect();
    const isBottom = touch.clientY >= rect.top + (rect.height / 2);
    touchStartInBottomHalf.current = isBottom;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartX.current || !touchStartY.current || !isSwiping.current || swipeTriggered.current) return;
    const touch = e.touches[0];
    const diffX = touch.clientX - touchStartX.current;
    const diffY = touch.clientY - touchStartY.current;

    if (inlineGestureDirection.current === 'none') {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 8 || absY > 8) {
        if (absX > absY) {
          inlineGestureDirection.current = 'horizontal';
        } else {
          inlineGestureDirection.current = 'vertical';
        }
      }
      return;
    }

    if (inlineGestureDirection.current === 'vertical') {
      // Check if user swiped from bottom to top (upward swipe) to enter full screen
      if (diffY < -swipeSensitivity) {
        e.stopPropagation();
        swipeTriggered.current = true;
        setIsFullScreen(true);
      }
    } else if (inlineGestureDirection.current === 'horizontal') {
      // Horizontal swipe for prev/next
      if (Math.abs(diffX) > swipeSensitivity) {
        e.stopPropagation();
        swipeTriggered.current = true;
        if (diffX > 0) {
          handlePrevImage();
        } else {
          handleNextImage();
        }
      }
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    isSwiping.current = false;
    touchStartX.current = null;
    touchStartY.current = null;
  };

  // Mouse handlers for desktop swiping
  const mouseStartX = useRef<number | null>(null);
  const mouseStartY = useRef<number | null>(null);
  const isMouseDown = useRef<boolean>(false);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button, [data-card-action-zone="true"]')) return;
    mouseStartX.current = e.clientX;
    mouseStartY.current = e.clientY;
    isMouseDown.current = true;
    swipeTriggered.current = false;
    inlineGestureDirection.current = 'none';

    // Determine if click started in the bottom 50% of the image container
    const rect = e.currentTarget.getBoundingClientRect();
    const isBottom = e.clientY >= rect.top + (rect.height / 2);
    touchStartInBottomHalf.current = isBottom;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!mouseStartX.current || !mouseStartY.current || !isMouseDown.current || swipeTriggered.current) return;
    const diffX = e.clientX - mouseStartX.current;
    const diffY = e.clientY - mouseStartY.current;

    if (inlineGestureDirection.current === 'none') {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 8 || absY > 8) {
        if (absX > absY) {
          inlineGestureDirection.current = 'horizontal';
        } else {
          inlineGestureDirection.current = 'vertical';
        }
      }
      return;
    }

    if (inlineGestureDirection.current === 'vertical') {
      // Check if user swiped from bottom to top (upward swipe) to enter full screen
      if (diffY < -swipeSensitivity) {
        e.stopPropagation();
        swipeTriggered.current = true;
        setIsFullScreen(true);
      }
    } else if (inlineGestureDirection.current === 'horizontal') {
      // Horizontal swipe for prev/next
      if (Math.abs(diffX) > swipeSensitivity) {
        e.stopPropagation();
        swipeTriggered.current = true;
        if (diffX > 0) {
          handlePrevImage();
        } else {
          handleNextImage();
        }
      }
    }
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    isMouseDown.current = false;
    mouseStartX.current = null;
    mouseStartY.current = null;
  };

  // Full screen gestures
  const fsTouchStartX = useRef<number | null>(null);
  const fsTouchStartY = useRef<number | null>(null);
  const isFsSwiping = useRef<boolean>(false);
  const fsSwipeTriggered = useRef<boolean>(false);
  const fsGestureDirection = useRef<'none' | 'horizontal' | 'vertical'>('none');

  const handleFsTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    fsTouchStartX.current = touch.clientX;
    fsTouchStartY.current = touch.clientY;
    isFsSwiping.current = true;
    fsSwipeTriggered.current = false;
    fsGestureDirection.current = 'none';
  };

  const handleFsTouchMove = (e: React.TouchEvent) => {
    if (!fsTouchStartX.current || !fsTouchStartY.current || !isFsSwiping.current || fsSwipeTriggered.current) return;
    const touch = e.touches[0];
    const diffX = touch.clientX - fsTouchStartX.current;
    const diffY = touch.clientY - fsTouchStartY.current;

    if (fsGestureDirection.current === 'none') {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 8 || absY > 8) {
        if (absX > absY) {
          fsGestureDirection.current = 'horizontal';
        } else {
          fsGestureDirection.current = 'vertical';
        }
      }
      return;
    }

    if (fsGestureDirection.current === 'vertical') {
      // Swipe down to exit (deliberate swipe down, sensitive but locked)
      if (diffY > swipeSensitivity * 1.3) {
        e.stopPropagation();
        fsSwipeTriggered.current = true;
        setIsFullScreen(false);
      }
    } else if (fsGestureDirection.current === 'horizontal') {
      // Horizontal swipe to navigate
      if (Math.abs(diffX) > swipeSensitivity) {
        e.stopPropagation();
        fsSwipeTriggered.current = true;
        if (diffX > 0) {
          handlePrevImage();
        } else {
          handleNextImage();
        }
      }
    }
  };

  const handleFsTouchEnd = (e: React.TouchEvent) => {
    isFsSwiping.current = false;
    fsTouchStartX.current = null;
    fsTouchStartY.current = null;
  };

  const fsMouseStartX = useRef<number | null>(null);
  const fsMouseStartY = useRef<number | null>(null);
  const isFsMouseDown = useRef<boolean>(false);

  const handleFsMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    fsMouseStartX.current = e.clientX;
    fsMouseStartY.current = e.clientY;
    isFsMouseDown.current = true;
    fsSwipeTriggered.current = false;
    fsGestureDirection.current = 'none';
  };

  const handleFsMouseMove = (e: React.MouseEvent) => {
    if (!fsMouseStartX.current || !fsMouseStartY.current || !isFsMouseDown.current || fsSwipeTriggered.current) return;
    const diffX = e.clientX - fsMouseStartX.current;
    const diffY = e.clientY - fsMouseStartY.current;

    if (fsGestureDirection.current === 'none') {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absX > 8 || absY > 8) {
        if (absX > absY) {
          fsGestureDirection.current = 'horizontal';
        } else {
          fsGestureDirection.current = 'vertical';
        }
      }
      return;
    }

    if (fsGestureDirection.current === 'vertical') {
      // Swipe down to exit
      if (diffY > swipeSensitivity * 1.3) {
        e.stopPropagation();
        fsSwipeTriggered.current = true;
        setIsFullScreen(false);
      }
    } else if (fsGestureDirection.current === 'horizontal') {
      // Horizontal swipe to navigate
      if (Math.abs(diffX) > swipeSensitivity) {
        e.stopPropagation();
        fsSwipeTriggered.current = true;
        if (diffX > 0) {
          handlePrevImage();
        } else {
          handleNextImage();
        }
      }
    }
  };

  const handleFsMouseUp = (e: React.MouseEvent) => {
    isFsMouseDown.current = false;
    fsMouseStartX.current = null;
    fsMouseStartY.current = null;
  };

  const handleImageContainerClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement | null)?.closest('button, [data-card-action-zone="true"]')) {
      e.stopPropagation();
      return;
    }
    e.stopPropagation(); // Avoid bubbling to the card which flips it
    if (swipeTriggered.current) {
      swipeTriggered.current = false;
    } else {
      // It was a click/tap, so let's flip!
      onFlipToggle();
    }
  };

  const triggerPrimaryCardAudio = () => {
    if (localFlipped) {
      if (showPlural && localCard.pluralText) {
        onPlayPronunciation(localCard.pluralText, localCard.pluralLang || "de");
      } else {
        onPlayPronunciation(localCard.backText, localCard.backLang || "ar");
      }
    } else {
      onPlayPronunciation(getFrontSpeechText(localCard, speakFrontArticle), localCard.frontLang);
    }
  };

  useEffect(() => {
    if (showPluralOverride !== undefined) {
      setShowPlural(showPluralOverride);
    }
  }, [showPluralOverride]);

  useEffect(() => {
    setLocalCard(card);
  }, [card]);

  useEffect(() => {
    setLocalFlipped(globalFlipped);
    setShowPlural(false);
  }, [globalFlipped]);

  useEffect(() => {
    setRevealFrontTemp(false);
    setRevealBackTemp(false);
    setShowPlural(false);
  }, [card]);

  return (
    <div
      onClick={(e) => {
        if ((e.target as HTMLElement | null)?.closest('button, [data-card-action-zone="true"]')) return;
        onFlipToggle();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        triggerPrimaryCardAudio();
      }}
      className={`w-full h-full flip-card cursor-pointer ${localFlipped ? "flipped" : ""}`}
    >
      <div className="w-full h-full relative flip-card-inner rounded-2xl sm:rounded-3xl shadow-sm bg-surface-container-lowest border border-outline-variant/30">
        
        {/* FRONT FACE */}
        {(() => {
          const hasActiveImage = !!(
            (isSwipeImageEnabled && extraImages.length > 0) ||
            localCard.frontImage
          );

          if (hasActiveImage) {
            return (
              <div className={`flip-card-front rounded-2xl sm:rounded-3xl overflow-hidden bg-surface-container-lowest ${
                localFlipped ? "pointer-events-none select-none invisible opacity-0" : "pointer-events-auto visible opacity-100"
              }`}>
                {/* Full-bleed Edge-to-Edge Image filling the entire square card */}
                {isSwipeImageEnabled && extraImages.length > 0 ? (
                  <div 
                    className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
                    onTouchStart={handleTouchStart}
                    onTouchMove={handleTouchMove}
                    onTouchEnd={handleTouchEnd}
                    onMouseDown={handleMouseDown}
                    onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp}
                    onClick={handleImageContainerClick}
                  >
                    <ImageWithSkeleton
                      src={extraImages[currentImageIndex]}
                      alt="Illustration"
                      className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
                      style={currentImageIndex === 0 && localCard.frontImage ? getSafeImageStyle(localCard.frontImagePosition) : { objectFit: "cover" }}
                      referrerPolicy="no-referrer"
                      loading="eager"
                      fetchPriority="high"
                      onError={handleImageError}
                    />
                    
                    {/* Top-right micro image counter */}
                    <div className="absolute top-3 right-3 flex items-center gap-1 z-30 pointer-events-none select-none bg-black/50 backdrop-blur-md text-[10px] text-white/95 px-2.5 py-1 rounded-full font-mono shadow-xs border border-white/15">
                      {isLoadingMore && (
                        <RefreshCw className="w-2.5 h-2.5 animate-spin text-white/90" />
                      )}
                      <span>
                        {`${currentImageIndex + 1}/${extraImages.length}`}
                      </span>
                    </div>
                  </div>
                ) : isSwipeImageEnabled && isLoadingMore ? (
                  <div className="absolute inset-0 w-full h-full flex flex-col items-center justify-center bg-slate-900 text-white">
                    <RefreshCw className="w-8 h-8 text-primary animate-spin mb-2" />
                    <span className="text-xs text-white/70 font-bold">جاري البحث عن صور...</span>
                  </div>
                ) : (
                  <ImageWithSkeleton
                    src={localCard.frontImage!}
                    alt="Illustration"
                    className="absolute inset-0 w-full h-full object-cover select-none"
                    style={getSafeImageStyle(localCard.frontImagePosition)}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    fetchPriority="high"
                    onError={handleImageError}
                  />
                )}

                {/* Top-left Audio buttons overlaid on Image */}
                <div
                  data-card-action-zone="true"
                  onClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  className={`absolute top-3 left-3 flex items-center gap-1.5 z-30 select-none ${
                    localFlipped ? "pointer-events-none invisible opacity-0" : "pointer-events-auto visible opacity-100"
                  }`}
                >
                  <button
                    type="button"
                    disabled={localFlipped}
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (localFlipped) return;
                      onPlayPronunciation(getFrontSpeechText(localCard, speakFrontArticle), localCard.frontLang);
                    }}
                    className="group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl bg-black/40 hover:bg-black/65 active:bg-black/75 backdrop-blur-md transition-colors shadow-sm cursor-pointer flex items-center justify-center border border-white/25 hover:border-white/50 text-white disabled:pointer-events-none disabled:opacity-0"
                    title={reviewVoiceTarget === "secondary" ? "استمع للنطق المعتمد: الصوت الثانوي" : "استمع للنطق المعتمد: الصوت الأساسي"}
                  >
                    <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                  </button>
                  {onPlaySecondaryPronunciation && (
                    <button
                      type="button"
                      disabled={localFlipped}
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (localFlipped) return;
                        onPlaySecondaryPronunciation(getFrontSpeechText(localCard, speakFrontArticle), localCard.frontLang);
                      }}
                      className="group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl bg-black/40 hover:bg-black/65 active:bg-black/75 backdrop-blur-md transition-colors shadow-sm cursor-pointer flex items-center justify-center border border-white/25 hover:border-white/50 text-white disabled:pointer-events-none disabled:opacity-0"
                      title={reviewVoiceTarget === "secondary" ? "استمع للصوت الأساسي" : "استمع للصوت الثانوي"}
                    >
                      <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                    </button>
                  )}
                </div>

                {/* Bottom Overlay with Word, Article Badge, and Hint */}
                <div className="absolute bottom-0 inset-x-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent pt-14 pb-4 px-4 sm:px-5 flex flex-col items-center justify-center text-center pointer-events-auto">
                  <div className="space-y-1.5 w-full">
                    {(() => {
                      const sanitized = sanitizeCardArticleAndSentence(localCard);
                      const isSentence = isGermanSentence(localCard.frontText || "");
                      const isHidden = hideFront && !revealFrontTemp;

                      if (isHidden) {
                        return (
                          <div 
                            onClick={(e) => {
                              e.stopPropagation();
                              setRevealFrontTemp(true);
                            }}
                            className="relative inline-flex items-center justify-center cursor-pointer select-none group py-1.5 px-4 rounded-xl transition-all active:scale-95"
                            title="انقر للكشف"
                          >
                            <h3 className="text-2xl sm:text-3xl font-black text-white filter blur-lg opacity-25 select-none pointer-events-none drop-shadow-md" dir="ltr">
                              {!isSentence && sanitized.correctArticle && (
                                <span className="mr-2">{sanitized.correctArticle === "die-plural" ? "die" : sanitized.correctArticle}</span>
                              )}
                              <span>{sanitized.frontText}</span>
                            </h3>
                            <EyeOff className="absolute w-5 h-5 text-white/80 group-hover:text-white transition-all drop-shadow-sm" />
                          </div>
                        );
                      }

                      return (
                        <h3 className="text-2xl sm:text-3xl font-black text-white break-words whitespace-pre-wrap leading-snug px-2 flex flex-row items-center justify-center gap-2.5 drop-shadow-md" dir="ltr">
                          {!isSentence && sanitized.correctArticle && (
                            <span className={`text-xs sm:text-sm px-2.5 py-0.5 rounded-lg font-black shrink-0 ${
                              sanitized.correctArticle === "der" ? "bg-blue-600 text-white shadow-sm" :
                              sanitized.correctArticle === "die" ? "bg-rose-600 text-white shadow-sm" :
                              sanitized.correctArticle === "das" ? "bg-emerald-600 text-white shadow-sm" :
                              sanitized.correctArticle === "die-plural" ? "bg-amber-500 text-white shadow-sm" :
                              "bg-primary text-white"
                            }`}>
                              {sanitized.correctArticle === "die-plural" ? "die" : sanitized.correctArticle}
                            </span>
                          )}
                          <span className="whitespace-pre-wrap tracking-normal">{sanitized.frontText}</span>
                          {hideFront && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setRevealFrontTemp(false);
                              }}
                              className="p-1 rounded-lg opacity-60 hover:opacity-100 backdrop-blur-md text-white cursor-pointer transition-opacity"
                              title="إخفاء مجدداً"
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </h3>
                      );
                    })()}
                      {localCard.translationHint && (
                        <p
                          onClick={handleDescriptionClick}
                          onMouseDown={startLongPress}
                          onMouseUp={cancelLongPress}
                          onMouseLeave={cancelLongPress}
                          onTouchStart={startLongPress}
                          onTouchEnd={cancelLongPress}
                          onTouchMove={cancelLongPress}
                          onContextMenu={handleDescriptionContextMenu}
                          className="text-xs sm:text-sm font-semibold text-white/90 hover:text-white transition-colors cursor-pointer select-none drop-shadow-xs"
                        >
                          {localCard.translationHint}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
            );
          }

          {/* Cards WITHOUT Image: Clean Minimalist Centered Layout */}
          return (
            <div className={`absolute inset-0 w-full h-full flip-card-front rounded-2xl sm:rounded-3xl flex flex-col p-5 sm:p-6 bg-surface-container-lowest overflow-hidden justify-between ${
              localFlipped ? "pointer-events-none select-none invisible opacity-0" : "pointer-events-auto visible opacity-100"
            }`}>
              {/* Audio button at top */}
              <div
                data-card-action-zone="true"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="relative z-30 w-full flex items-center justify-start gap-1.5 select-none pointer-events-auto"
              >
                <button
                  type="button"
                  disabled={localFlipped}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (localFlipped) return;
                    onPlayPronunciation(getFrontSpeechText(localCard, speakFrontArticle), localCard.frontLang);
                  }}
                  className="group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl transition-colors cursor-pointer flex items-center justify-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 active:brightness-90 shadow-3xs"
                  title={reviewVoiceTarget === "secondary" ? "استمع للنطق المعتمد: الصوت الثانوي" : "استمع للنطق المعتمد: الصوت الأساسي"}
                >
                  <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                </button>
                {onPlaySecondaryPronunciation && (
                  <button
                    type="button"
                    disabled={localFlipped}
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (localFlipped) return;
                      onPlaySecondaryPronunciation(getFrontSpeechText(localCard, speakFrontArticle), localCard.frontLang);
                    }}
                    className="group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl transition-colors cursor-pointer flex items-center justify-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 active:brightness-90 shadow-3xs"
                    title={reviewVoiceTarget === "secondary" ? "استمع للصوت الأساسي" : "استمع للصوت الثانوي"}
                  >
                    <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                  </button>
                )}
              </div>

              {/* Centered Word and Article */}
              <div className="flex-1 flex flex-col justify-center items-center text-center px-2">
                {(() => {
                  const sanitized = sanitizeCardArticleAndSentence(localCard);
                  const isSentence = isGermanSentence(localCard.frontText || "");
                  const isHidden = hideFront && !revealFrontTemp;

                  if (isHidden) {
                    return (
                      <div 
                        onClick={(e) => {
                          e.stopPropagation();
                          setRevealFrontTemp(true);
                        }}
                        className="relative inline-flex items-center justify-center cursor-pointer select-none group py-2 px-4 rounded-xl transition-all active:scale-95"
                        title="انقر للكشف"
                      >
                        <h3 className="text-3xl sm:text-4xl font-extrabold text-on-surface filter blur-lg opacity-20 dark:opacity-25 select-none pointer-events-none" dir="ltr">
                          {!isSentence && sanitized.correctArticle && (
                            <span className="mr-2">{sanitized.correctArticle === "die-plural" ? "die" : sanitized.correctArticle}</span>
                          )}
                          <span>{sanitized.frontText}</span>
                        </h3>
                        <EyeOff className="absolute w-5 h-5 text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-colors" />
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-3">
                      <h3 className="text-3xl sm:text-4xl font-extrabold text-on-surface break-words whitespace-pre-wrap leading-snug px-2 flex flex-row items-center justify-center gap-3" dir="ltr">
                        {!isSentence && sanitized.correctArticle && (
                          <span className={`text-sm sm:text-base px-3 py-1 rounded-xl font-black shrink-0 ${
                            sanitized.correctArticle === "der" ? "bg-blue-600 text-white shadow-xs" :
                            sanitized.correctArticle === "die" ? "bg-rose-600 text-white shadow-xs" :
                            sanitized.correctArticle === "das" ? "bg-emerald-600 text-white shadow-xs" :
                            sanitized.correctArticle === "die-plural" ? "bg-amber-500 text-white shadow-xs" :
                            "bg-primary text-white"
                          }`}>
                            {sanitized.correctArticle === "die-plural" ? "die" : sanitized.correctArticle}
                          </span>
                        )}
                        <span className="whitespace-pre-wrap tracking-normal">{sanitized.frontText}</span>
                        {hideFront && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setRevealFrontTemp(false);
                            }}
                            className="p-1 rounded-lg opacity-50 hover:opacity-100 text-slate-500 cursor-pointer transition-opacity"
                            title="إخفاء مجدداً"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </h3>
                    </div>
                  );
                })()}
                    {localCard.translationHint && (
                      <p
                        onClick={handleDescriptionClick}
                        onMouseDown={startLongPress}
                        onMouseUp={cancelLongPress}
                        onMouseLeave={cancelLongPress}
                        onTouchStart={startLongPress}
                        onTouchEnd={cancelLongPress}
                        onTouchMove={cancelLongPress}
                        onContextMenu={handleDescriptionContextMenu}
                        className="text-sm font-semibold text-on-surface-variant/75 hover:text-primary transition-colors cursor-pointer select-none"
                      >
                        {localCard.translationHint}
                      </p>
                    )}
                  </div>

              <div className="h-4" />
            </div>
          );
        })()}

        {/* BACK FACE */}
        {(() => {
          const backImageSrc = localCard.backImage || (
            isSwipeImageEnabled && extraImages.length > 0
              ? extraImages[currentImageIndex]
              : localCard.frontImage
          );
          const hasBackActiveImage = !!backImageSrc;

          if (hasBackActiveImage) {
            return (
              <div className={`flip-card-back rounded-2xl sm:rounded-3xl overflow-hidden border border-outline-variant/30 select-none ${
                localFlipped ? "pointer-events-auto visible opacity-100" : "pointer-events-none select-none invisible opacity-0"
              }`}>
                {/* Full-bleed edge-to-edge ambient photographic backdrop */}
                <div className="absolute inset-0 w-full h-full pointer-events-none select-none overflow-hidden">
                  <ImageWithSkeleton
                    src={backImageSrc!}
                    alt="Illustration"
                    className="absolute inset-0 w-full h-full object-cover scale-105 filter blur-[2px]"
                    style={localCard.backImagePosition ? getSafeImageStyle(localCard.backImagePosition) : getSafeImageStyle(localCard.frontImagePosition)}
                    referrerPolicy="no-referrer"
                    loading="eager"
                    fetchPriority="high"
                    onError={handleImageError}
                  />
                  <div className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/60 to-black/70" />
                </div>

                {/* Foreground Card Content with Luxurious Spacing */}
                <div className="relative z-20 w-full h-full flex flex-col justify-between p-4 sm:p-5 select-none pointer-events-auto">
                  {/* Top Bar: Arabic Audio Button + Plural Toggle (if applicable) */}
                  <div
                    data-card-action-zone="true"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    className="relative z-30 w-full flex items-center justify-start gap-1.5 select-none pointer-events-auto"
                  >
                    <button
                      type="button"
                      disabled={!localFlipped}
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!localFlipped) return;
                        if (showPlural && localCard.pluralText) {
                          onPlayPronunciation(localCard.pluralText, localCard.pluralLang || "de");
                        } else {
                          onPlayPronunciation(localCard.backText, localCard.backLang || "ar");
                        }
                      }}
                      className="group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl bg-black/40 hover:bg-black/65 active:bg-black/75 backdrop-blur-md transition-colors shadow-sm cursor-pointer flex items-center justify-center border border-white/25 hover:border-white/50 text-white disabled:pointer-events-none disabled:opacity-0 preserve-bg"
                      title={reviewVoiceTarget === "secondary" ? "استمع للنطق المعتمد: الصوت الثانوي" : "استمع للنطق المعتمد: الصوت الأساسي"}
                    >
                      <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                    </button>

                    {onPlaySecondaryPronunciation && (
                      <button
                        type="button"
                        disabled={!localFlipped}
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!localFlipped) return;
                          if (showPlural && localCard.pluralText) {
                            onPlaySecondaryPronunciation(localCard.pluralText, localCard.pluralLang || "de");
                          } else {
                            onPlaySecondaryPronunciation(localCard.backText, localCard.backLang || "ar");
                          }
                        }}
                        className="group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl bg-black/40 hover:bg-black/65 active:bg-black/75 backdrop-blur-md transition-colors shadow-sm cursor-pointer flex items-center justify-center border border-white/25 hover:border-white/50 text-white disabled:pointer-events-none disabled:opacity-0 preserve-bg"
                        title={reviewVoiceTarget === "secondary" ? "استمع للصوت الأساسي" : "استمع للصوت الثانوي"}
                      >
                        <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                      </button>
                    )}

                    {/* Plural Toggle Button */}
                    {localCard.isPluralMode && localCard.pluralText && (
                      <button
                        type="button"
                        disabled={!localFlipped}
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!localFlipped) return;
                          const nextShow = !showPlural;
                          setShowPlural(nextShow);
                          if (nextShow) {
                            onPlayPronunciation(localCard.pluralText!, localCard.pluralLang || "de");
                          }
                        }}
                        className={`group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer border preserve-bg ${
                          showPlural 
                            ? "bg-purple-600 text-white shadow-sm border-purple-500" 
                            : "bg-black/40 hover:bg-black/65 active:bg-black/75 backdrop-blur-md text-white border-white/25"
                        }`}
                        title={showPlural ? "العودة للترجمة" : "عرض صيغة الجمع للكلمة (+)"}
                      >
                        <Plus className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                      </button>
                    )}
                  </div>

                  {/* Center: Meaning / Translation & Plural presentation */}
                  <div className="flex-1 flex flex-col items-center justify-center text-center px-2 py-4">
                    {hideBack && !revealBackTemp ? (
                      <div 
                        onClick={(e) => {
                          e.stopPropagation();
                          setRevealBackTemp(true);
                        }}
                        className="relative inline-flex items-center justify-center cursor-pointer select-none group py-1.5 px-4 rounded-xl transition-all active:scale-95"
                        title="انقر للكشف"
                      >
                        <h3 className="text-2xl sm:text-4xl font-black text-white filter blur-lg opacity-25 select-none pointer-events-none drop-shadow-md text-center" dir="rtl">
                          {localCard.backText}
                        </h3>
                        <EyeOff className="absolute w-5 h-5 text-white/80 group-hover:text-white transition-all drop-shadow-sm" />
                      </div>
                    ) : (
                      <div className="flex flex-col items-center gap-3 w-full">
                        {showPlural && localCard.pluralText ? (
                          <div className="w-full flex items-center justify-center animate-fadeIn">
                            <h3 className="text-3xl sm:text-4xl font-black text-purple-200 break-words whitespace-pre-wrap leading-relaxed drop-shadow-md text-center px-2" dir="ltr">
                              {localCard.pluralText}
                            </h3>
                          </div>
                        ) : (
                          <div className="w-full flex flex-col items-center">
                            <h3 className="text-2xl sm:text-4xl font-black text-white break-words whitespace-pre-wrap leading-relaxed flex items-center justify-center gap-2.5 drop-shadow-md text-center max-w-full px-2" dir="rtl">
                              <span className="whitespace-pre-wrap">{localCard.backText}</span>
                              {hideBack && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setRevealBackTemp(false);
                                  }}
                                  className="p-1 rounded-lg opacity-60 hover:opacity-100 text-white/80 cursor-pointer transition-opacity"
                                  title="إخفاء مجدداً"
                                >
                                  <EyeOff className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </h3>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Bottom Action Buttons: Rounded-2xl Frosted Glass */}
                  <div className="flex gap-3 pt-3 border-t border-white/15">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClassicKnow(false);
                      }}
                      className="flex-1 py-3 sm:py-3.5 bg-rose-500/25 hover:bg-rose-500/40 text-rose-100 hover:text-white border border-rose-500/40 rounded-2xl font-bold text-xs sm:text-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2 shadow-xs group backdrop-blur-md preserve-bg"
                    >
                      <ThumbsDown className="w-4 h-4 text-rose-300 group-hover:scale-110 transition-transform" />
                      <span>لم أعرفها</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onClassicKnow(true);
                      }}
                      className="flex-1 py-3 sm:py-3.5 bg-emerald-500/30 hover:bg-emerald-500/45 text-emerald-100 hover:text-white border border-emerald-500/45 rounded-2xl font-bold text-xs sm:text-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2 shadow-xs group backdrop-blur-md preserve-bg"
                    >
                      <ThumbsUp className="w-4 h-4 text-emerald-300 group-hover:scale-110 transition-transform" />
                      <span>عرفتها</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          {/* Cards WITHOUT Image: Clean, Minimalist, Centered Layout with generous padding */}
          return (
            <div className={`absolute inset-0 w-full h-full flip-card-back rounded-2xl sm:rounded-3xl flex flex-col p-4 sm:p-5 border border-outline-variant/30 bg-surface-container-lowest overflow-hidden justify-between ${
              localFlipped ? "pointer-events-auto visible opacity-100" : "pointer-events-none select-none invisible opacity-0"
            }`}>
              {/* Top Bar: Arabic Audio Controls + Plural Switch */}
              <div
                data-card-action-zone="true"
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="relative z-30 w-full flex items-center justify-start gap-1.5 mb-2 select-none pointer-events-auto"
              >
                <button
                  type="button"
                  disabled={!localFlipped}
                  onPointerDown={(e) => e.stopPropagation()}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!localFlipped) return;
                    if (showPlural && localCard.pluralText) {
                      onPlayPronunciation(localCard.pluralText, localCard.pluralLang || "de");
                    } else {
                      onPlayPronunciation(localCard.backText, localCard.backLang || "ar");
                    }
                  }}
                  className="group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl transition-colors cursor-pointer flex items-center justify-center border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 active:brightness-90 shadow-3xs disabled:pointer-events-none disabled:opacity-0"
                  title={reviewVoiceTarget === "secondary" ? "استمع للنطق المعتمد: الصوت الثانوي" : "استمع للنطق المعتمد: الصوت الأساسي"}
                >
                  <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                </button>

                {onPlaySecondaryPronunciation && (
                  <button
                    type="button"
                    disabled={!localFlipped}
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!localFlipped) return;
                      if (showPlural && localCard.pluralText) {
                        onPlaySecondaryPronunciation(localCard.pluralText, localCard.pluralLang || "de");
                      } else {
                        onPlaySecondaryPronunciation(localCard.backText, localCard.backLang || "ar");
                      }
                    }}
                    className="group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl transition-colors cursor-pointer flex items-center justify-center relative border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 active:brightness-90 shadow-3xs disabled:pointer-events-none disabled:opacity-0"
                    title={reviewVoiceTarget === "secondary" ? "استمع للصوت الأساسي" : "استمع للصوت الثانوي"}
                  >
                    <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                  </button>
                )}

                {/* Plural Toggle Button */}
                {localCard.isPluralMode && localCard.pluralText && (
                  <button
                    type="button"
                    disabled={!localFlipped}
                    onPointerDown={(e) => e.stopPropagation()}
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!localFlipped) return;
                      const nextShow = !showPlural;
                      setShowPlural(nextShow);
                      if (nextShow) {
                        onPlayPronunciation(localCard.pluralText!, localCard.pluralLang || "de");
                      }
                    }}
                    className={`group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer border ${
                      showPlural 
                        ? "bg-purple-600 text-white shadow-xs border-purple-600" 
                        : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 active:brightness-90 border-slate-200/60 dark:border-slate-700"
                    }`}
                    title={showPlural ? "العودة للترجمة" : "عرض صيغة الجمع للكلمة (+)"}
                  >
                    <Plus className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                  </button>
                )}
              </div>

              {/* Center: Meaning / Translation */}
              <div className="flex-1 flex flex-col items-center justify-center text-center px-4 py-4">
                {hideBack && !revealBackTemp ? (
                  <div 
                    onClick={(e) => {
                      e.stopPropagation();
                      setRevealBackTemp(true);
                    }}
                    className="relative inline-flex items-center justify-center cursor-pointer select-none group py-2 px-4 rounded-xl transition-all active:scale-95"
                    title="انقر للكشف"
                  >
                    <h3 className="text-2xl sm:text-4xl font-extrabold text-on-surface filter blur-lg opacity-20 dark:opacity-25 select-none pointer-events-none text-center" dir="rtl">
                      {localCard.backText}
                    </h3>
                    <EyeOff className="absolute w-5 h-5 text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300 transition-colors" />
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3 w-full">
                    {showPlural && localCard.pluralText ? (
                      <div className="w-full flex items-center justify-center animate-fadeIn">
                        <h3 className="text-3xl sm:text-4xl font-extrabold text-indigo-600 dark:text-indigo-300 break-words whitespace-pre-wrap leading-relaxed text-center px-2" dir="ltr">
                          {localCard.pluralText}
                        </h3>
                      </div>
                    ) : (
                      <div className="w-full flex flex-col items-center">
                        <h3 className="text-2xl sm:text-4xl font-extrabold text-on-surface leading-relaxed flex items-center justify-center gap-2.5 break-words whitespace-pre-wrap text-center max-w-full px-2" dir="rtl">
                          <span className="whitespace-pre-wrap">{localCard.backText}</span>
                          {hideBack && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRevealBackTemp(false);
                              }}
                              className="p-1 rounded-lg opacity-50 hover:opacity-100 text-slate-500 cursor-pointer transition-opacity"
                              title="إخفاء مجدداً"
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </h3>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Bottom Rating Buttons */}
              <div className="flex gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClassicKnow(false);
                  }}
                  className="flex-1 py-3 sm:py-3.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 hover:text-rose-600 dark:hover:text-rose-300 border border-slate-200 dark:border-slate-700 hover:border-rose-200 dark:hover:border-rose-800/60 rounded-2xl font-bold text-xs sm:text-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2 shadow-3xs group"
                >
                  <ThumbsDown className="w-4 h-4 text-rose-500/80 group-hover:text-rose-500 group-hover:scale-110 transition-all" />
                  <span>لم أعرفها</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClassicKnow(true);
                  }}
                  className="flex-1 py-3 sm:py-3.5 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-200 hover:text-emerald-600 dark:hover:text-emerald-300 border border-slate-200 dark:border-slate-700 hover:border-emerald-200 dark:hover:border-emerald-800/60 rounded-2xl font-bold text-xs sm:text-sm active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2 shadow-3xs group"
                >
                  <ThumbsUp className="w-4 h-4 text-emerald-500/80 group-hover:text-emerald-500 group-hover:scale-110 transition-all" />
                  <span>عرفتها</span>
                </button>
              </div>
            </div>
          );
        })()}

      </div>

      {/* Simple Description Popup Modal Portal - Minimal & Clean */}
      {createPortal(
        <AnimatePresence>
          {isDescriptionModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className={`fixed inset-0 backdrop-blur-xs z-[9999] flex items-center justify-center p-4 select-none ${
                isDark ? "bg-slate-950/70 review-night-mode dark" : "bg-slate-900/40"
              }`}
              dir="rtl"
              onClick={(e) => {
                e.stopPropagation();
                setIsDescriptionModalOpen(false);
              }}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: 6 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                className={`w-auto max-w-sm rounded-2xl px-6 py-4 relative shadow-2xl border transition-colors cursor-pointer select-text ${
                  isDark
                    ? "bg-slate-900/95 text-slate-100 border-slate-700/80 shadow-2xl backdrop-blur-md"
                    : "bg-white/95 text-slate-800 border-slate-200/90 shadow-xl backdrop-blur-md"
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsDescriptionModalOpen(false);
                }}
              >
                {/* Description Text Only */}
                <p className={`text-base sm:text-lg font-bold leading-relaxed break-words whitespace-pre-wrap text-center ${
                  isDark ? "text-slate-100" : "text-slate-800"
                }`}>
                  {localCard.translationHint || localCard.frontText}
                </p>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Fullscreen Immersive Image Portal */}
      {createPortal(
        <AnimatePresence>
          {isFullScreen && extraImages.length > 0 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-black z-[9999] flex items-center justify-center select-none overflow-hidden"
              onClick={(e) => {
                e.stopPropagation(); // Avoid triggering card flip
              }}
              onTouchStart={handleFsTouchStart}
              onTouchMove={handleFsTouchMove}
              onTouchEnd={handleFsTouchEnd}
              onMouseDown={handleFsMouseDown}
              onMouseMove={handleFsMouseMove}
              onMouseUp={handleFsMouseUp}
            >
              {/* Absolute Full Screen Image (takes up maximum available width/height dynamically) */}
              <img
                key={currentImageIndex} // Add a key to trigger snappy entry transition for new images
                src={imageCache[extraImages[currentImageIndex]] || extraImages[currentImageIndex]}
                alt="Full-screen Illustration"
                className="w-full h-full object-contain select-none pointer-events-none z-10 max-w-full max-h-full transition-all duration-150"
                referrerPolicy="no-referrer"
                onError={() => {
                  handleImageError(extraImages[currentImageIndex]);
                }}
              />

              {/* Overlay Header inside Fullscreen (Zero screen space impact) */}
              <div className="absolute top-0 inset-x-0 h-24 bg-gradient-to-b from-black/80 via-black/40 to-transparent px-5 pt-4 flex items-center justify-between z-20 pointer-events-none">
                {/* Fixed TTS Speaker Button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPlayPronunciation(getFrontSpeechText(localCard, speakFrontArticle), localCard.frontLang);
                  }}
                  className="w-11 h-11 rounded-full bg-black/50 text-white hover:bg-black/75 active:scale-95 transition-all flex items-center justify-center cursor-pointer shadow-lg border border-white/10 pointer-events-auto"
                  title="نطق الكلمة"
                >
                  <Volume2 className="w-5.5 h-5.5" />
                </button>

                {/* Gesture instruction / info */}
                <div className="text-center bg-black/30 backdrop-blur-sm px-3 py-1.5 rounded-full border border-white/5 shadow-sm">
                  <p className="text-[10px] text-white/80 leading-tight font-medium">اسحب للأسفل للخروج • يمين/يسار للتنقل</p>
                </div>

                {/* Top Corner Action Controls */}
                <div className="flex items-center gap-2 pointer-events-auto">
                  <button
                    type="button"
                    onClick={handleSetAsPrimaryImage}
                    className="px-2.5 py-1 text-[11px] font-bold bg-red-600 hover:bg-red-700 active:scale-95 text-white rounded-lg shadow-md border border-red-500/50 transition-all flex items-center gap-1 cursor-pointer"
                    title="تعيين كصورة أساسية"
                  >
                    <span>{setAsPrimarySuccess ? "✓ تم التعيين" : "تعيين كصورة أساسية"}</span>
                  </button>

                  {/* Exit Button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsFullScreen(false);
                    }}
                    className="w-11 h-11 rounded-full bg-black/50 text-white hover:bg-black/75 active:scale-95 transition-all flex items-center justify-center cursor-pointer shadow-lg border border-white/10"
                    title="إغلاق العرض"
                  >
                    <X className="w-5.5 h-5.5" />
                  </button>
                </div>
              </div>

              {/* Overlay Footer inside Fullscreen (Zero screen space impact) */}
              <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-5 pb-8 pt-16 text-center flex flex-col gap-2 z-20 pointer-events-none">
                <h4 className="text-xl font-bold text-white font-sans tracking-wide drop-shadow-md" dir="ltr">
                  {localCard.frontText}
                </h4>
                <div className="mx-auto flex items-center gap-1.5 bg-black/60 backdrop-blur-md text-[10px] font-mono text-white/95 px-3.5 py-1.5 rounded-full border border-white/10 shadow-lg w-fit">
                  {isLoadingMore && (
                    <RefreshCw className="w-3 h-3 animate-spin text-white/80" />
                  )}
                  <span className="font-bold">
                    {`صورة ${currentImageIndex + 1} من ${extraImages.length}`}
                  </span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </div>
  );
};

interface ReviewSessionProps {
  method: ReviewMethod;
  cards: Flashcard[];
  folder?: Folder | null;
  folders?: Folder[];
  onClose: () => void;
  onUpdateStreak: (cardId: string, correct: boolean) => void;
  onEditCard?: (card: Flashcard) => void;
  onUpdateCard?: (card: Flashcard) => void;
  chainMethods?: ReviewMethod[];
  chainIndex?: number;
  onCompleteChainStep?: (nextIndex: number) => void;
}

export const ReviewSession: React.FC<ReviewSessionProps> = React.memo(({
  method,
  cards,
  folder,
  folders,
  onClose,
  onUpdateStreak,
  onEditCard,
  onUpdateCard,
  chainMethods,
  chainIndex,
  onCompleteChainStep
}) => {
  const methodArabicLabels: Record<ReviewMethod, string> = {
    spoken_challenge: "تحدي التحدث والنطق (AI)",
    repetition: "وضع الترديد",
    classic: "مراجعة",
    write: "كتابة",
    listen: "استماع",
    article: "ال أرتيكل",
    match: "المربعات",
    challenge: "تحدي",
    puzzles: "تركيب الكلمات"
  };

  // Challenge Mode target state (moved up to use in filteredCards)
  const [challengeTarget, setChallengeTarget] = useState<'front' | 'back' | 'plural'>(() => {
    return (localStorage.getItem("challenge_target") as any) || "back";
  });

  // Challenge Question Source state (moved up to use in filteredCards)
  const [challengeQuestionSource, setChallengeQuestionSource] = useState<'front' | 'back' | 'plural'>(() => {
    return (localStorage.getItem("challenge_question_source") as any) || "front";
  });

  const [challengeAlwaysShowFrontImage, setChallengeAlwaysShowFrontImage] = useState<boolean>(() => {
    const saved = localStorage.getItem("settings_challenge_always_show_front_image");
    return saved === null ? false : saved === "true";
  });

  const [ultraLightMode, setUltraLightMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("settings_ultra_light_mode");
    return saved === "true";
  });

  // Keep Challenge settings persistent in localStorage
  useEffect(() => {
    localStorage.setItem("challenge_target", challengeTarget);
  }, [challengeTarget]);

  useEffect(() => {
    localStorage.setItem("challenge_question_source", challengeQuestionSource);
  }, [challengeQuestionSource]);

  useEffect(() => {
    localStorage.setItem("settings_challenge_always_show_front_image", String(challengeAlwaysShowFrontImage));
  }, [challengeAlwaysShowFrontImage]);

  useEffect(() => {
    localStorage.setItem("settings_ultra_light_mode", String(ultraLightMode));
  }, [ultraLightMode]);

  // Filter cards for article mode or challenge plural mode or challenge question source plural mode
  const filteredCards = React.useMemo(() => {
    if (method === "article") {
      const artCards = cards.filter(c => {
        const textCandidate = (c.frontText || "").trim().replace(/\([^)]*\)/g, "").replace(/\s*\/.*$/, "").trim();
        const isSingleWord = textCandidate.split(/\s+/).length === 1 && !/[.!?]$/.test(textCandidate);
        return (c.isArticleMode || c.correctArticle) && isSingleWord;
      });
      if (artCards.length > 0) return artCards;
    } else if (method === "challenge") {
      if (challengeTarget === "plural" || challengeQuestionSource === "plural") {
        const pluralCards = cards.filter(c => c.isPluralMode && c.pluralText && c.pluralText.trim() !== "");
        if (pluralCards.length > 0) return pluralCards;
      }
    }
    return cards;
  }, [cards, method, challengeTarget, challengeQuestionSource]);

  // Main session states
  const [sessionCards, setSessionCards] = useState<Flashcard[]>(filteredCards);
  const [currentIndex, setCurrentIndex] = useState(0);

  const healingSessionUrlsRef = useRef<Set<string>>(new Set());

  const handleCardUpdateInternal = React.useCallback((updatedCard: Flashcard) => {
    setSessionCards(prev => prev.map(c => c.id === updatedCard.id ? updatedCard : c));
    if (onUpdateCard) {
      onUpdateCard(updatedCard);
    }
  }, [onUpdateCard]);

  const handleSessionCardImageError = React.useCallback((targetCard: Flashcard, failedUrl: string) => {
    if (!targetCard || !failedUrl) return;
    const key = `${targetCard.id}::${failedUrl}`;
    if (healingSessionUrlsRef.current.has(key)) return;
    healingSessionUrlsRef.current.add(key);

    brokenImagesSet.add(failedUrl);
    const { updatedCard, replacementUrl, changed } = healBrokenCardImage(targetCard, failedUrl);
    if (changed) {
      handleCardUpdateInternal(updatedCard);
    }

    if (!replacementUrl) {
      const qTerm = getCardSearchQuery(updatedCard);
      if (qTerm) {
        fetch(`/api/images?q=${encodeURIComponent(qTerm)}&page=1&provider=duckduckgo`)
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (!data?.hits?.length) return;
            const urls = data.hits.slice(0, 10)
              .map((h: any) => h.largeImageURL || h.webformatURL || h.image || h.url)
              .filter((u: string) => typeof u === "string" && u.startsWith("http") && !brokenImagesSet.has(u) && !isImageUrlBroken(u));
            if (urls.length > 0) {
              const { updatedCard: promotedCard, promotedUrl } = promoteCandidateListToCard(updatedCard, urls);
              if (promotedUrl) {
                handleCardUpdateInternal(promotedCard);
              }
            }
          })
          .catch(() => {});
      }
    }
  }, [handleCardUpdateInternal]);
  const [hasStartedStep, setHasStartedStep] = useState(false);
  const [isReviewChatOpen, setIsReviewChatOpen] = useState(false);
  const [spokenChallengeContext, setSpokenChallengeContext] = useState<{
    currentChallenge: SpeakingChallengeItem | null;
    challenges: SpeakingChallengeItem[];
    currentIndex: number;
  } | null>(null);

  const handleUpdateSpokenChallengeContext = React.useCallback((ctx: {
    currentChallenge: SpeakingChallengeItem | null;
    challenges: SpeakingChallengeItem[];
    currentIndex: number;
  }) => {
    setSpokenChallengeContext((prev) => {
      if (
        prev &&
        prev.currentIndex === ctx.currentIndex &&
        prev.challenges === ctx.challenges &&
        prev.currentChallenge === ctx.currentChallenge
      ) {
        return prev;
      }
      return ctx;
    });
  }, []);

  const handleOpenSpokenChallengeChat = React.useCallback((ctx: {
    currentChallenge: SpeakingChallengeItem | null;
    challenges: SpeakingChallengeItem[];
    currentIndex: number;
  }) => {
    handleUpdateSpokenChallengeContext(ctx);
    setIsReviewChatOpen(true);
  }, [handleUpdateSpokenChallengeContext]);

  const handleSpokenChallengeFinish = React.useCallback((_score: number, _total: number) => {
    // Handled by component summary or close
  }, []);

  // Derive folder info and surrounding cards for AI Context Awareness
  const derivedFolder = React.useMemo(() => {
    if (folder) return folder;
    const cardAtIdx = sessionCards[currentIndex];
    if (cardAtIdx && folders && folders.length > 0) {
      return folders.find(f => f.id === cardAtIdx.folderId) || null;
    }
    return null;
  }, [folder, folders, sessionCards, currentIndex]);

  const surroundingPrevCards = React.useMemo(() => {
    return sessionCards.slice(Math.max(0, currentIndex - 5), currentIndex);
  }, [sessionCards, currentIndex]);

  const surroundingNextCards = React.useMemo(() => {
    return sessionCards.slice(currentIndex + 1, Math.min(sessionCards.length, currentIndex + 6));
  }, [sessionCards, currentIndex]);

  // Sync session cards and reset index when filter/target or method changes
  // We compute a memoized string of all card IDs in filteredCards to detect when the card list structure actually changed (e.g. cards added/deleted or different list)
  const filteredIdsStr = React.useMemo(() => {
    return filteredCards.map((c) => c.id).join(",");
  }, [filteredCards]);

  const prevMethodRef = React.useRef(method);
  const prevChainIndexRef = React.useRef(chainIndex);
  const prevIdsRef = React.useRef<string[]>([]);

  // Sync session cards and reset index ONLY when the method, chain step, or card list structure changes.
  // This prevents resetting progress back to the first card when a card's content (like an image) is edited during review!
  // If it's a deletion, we adjust index gracefully to prevent disappearing cards or resetting index back to 0.
  useEffect(() => {
    const prevIds = prevIdsRef.current;
    const currentIds = filteredCards.map((c) => c.id);

    const isSameSession = prevMethodRef.current === method && prevChainIndexRef.current === chainIndex;
    const isDeletionOnly = isSameSession && 
      currentIds.length < prevIds.length && 
      currentIds.every(id => prevIds.includes(id));

    if (isDeletionOnly) {
      // It's a deletion! Do NOT reset everything. Just update cards and safely adjust index
      setSessionCards(filteredCards);
      
      const currentCardBefore = sessionCards[currentIndex];
      if (currentCardBefore) {
        const stillExists = filteredCards.some(c => c.id === currentCardBefore.id);
        if (!stillExists) {
          // The viewed card was deleted!
          if (currentIndex >= filteredCards.length) {
            setCurrentIndex(Math.max(0, filteredCards.length - 1));
          }
          setFlipped(false);
          setWriteAnswer("");
          setWriteResult(null);
          setWriteResultCardId("");
          setArticleResult(null);
          setArticleResultCardId("");
          setSelectedArticle("");
        } else {
          // A different card was deleted. Adjust to keep the current card selected.
          const newIdx = filteredCards.findIndex(c => c.id === currentCardBefore.id);
          if (newIdx !== -1) {
            setCurrentIndex(newIdx);
          }
        }
      } else {
        if (currentIndex >= filteredCards.length) {
          setCurrentIndex(Math.max(0, filteredCards.length - 1));
        }
      }
    } else {
      // Completely new session/method/chain. Reset everything.
      setSessionCards(filteredCards);
      setCurrentIndex(0);
      setFlipped(false);
      setCorrectIds([]);
      setIncorrectIds([]);
      setWriteAnswer("");
      setWriteResult(null);
      setWriteResultCardId("");
      setArticleResult(null);
      setArticleResultCardId("");
      setSelectedArticle("");
      setSelectedListenCardId("");
      setIsCompleted(false);
      setTime(0);
      setIsAutoPlaying(false);
      setHasStartedStep(false);
    }

    prevMethodRef.current = method;
    prevChainIndexRef.current = chainIndex;
    prevIdsRef.current = currentIds;
  }, [filteredIdsStr, method, chainIndex]);

  const [flipped, setFlipped] = useState(false);
  const [classicShowPlural, setClassicShowPlural] = useState(false);
  const [writeAnswer, setWriteAnswer] = useState("");
  const [writeResult, setWriteResult] = useState<"correct" | "incorrect" | null>(null);
  const [writeResultCardId, setWriteResultCardId] = useState<string>("");

  // Reset classicShowPlural on card index or flip change
  useEffect(() => {
    setClassicShowPlural(false);
  }, [currentIndex, flipped]);

  // Writing Mode settings states
  const [writeTestTarget, setWriteTestTarget] = useState<"front" | "back">(() => {
    return (localStorage.getItem("settings_write_test_target") as any) || "back";
  });
  const [writeQuestionFace, setWriteQuestionFace] = useState<"front" | "back">(() => {
    return (localStorage.getItem("settings_write_question_face") as any) || "front";
  });
  const [isWriteSettingsOpen, setIsWriteSettingsOpen] = useState(false);

  // Custom smart settings for Auto Flip and Audio Playback
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState<"classic" | "challenge" | "write" | "listen" | "article" | "match" | "puzzles" | "sound">(() => {
    return method === "classic" ? "classic" : (method === "puzzles" ? "puzzles" : (method as any));
  });

  const openReviewSettings = (tab?: "classic" | "challenge" | "write" | "listen" | "article" | "match" | "puzzles" | "sound") => {
    if (tab) {
      setActiveSettingsTab(tab);
    } else {
      setActiveSettingsTab(
        method === "classic" ? "classic" :
        method === "write" ? "write" :
        method === "listen" ? "listen" :
        method === "article" ? "article" :
        method === "challenge" ? "challenge" :
        method === "puzzles" ? "puzzles" :
        method === "match" ? "match" : "classic"
      );
    }
    setIsSettingsOpen(true);
  };
  
  const [hideFront, setHideFront] = useState(() => {
    return localStorage.getItem("settings_hide_front") === "true";
  });
  
  const [hideBack, setHideBack] = useState(() => {
    return localStorage.getItem("settings_hide_back") === "true";
  });

  const [hidePromptText, setHidePromptText] = useState(() => {
    return localStorage.getItem("settings_hide_prompt_text") === "true";
  });

  const [writeShowWordOnCheck, setWriteShowWordOnCheck] = useState(() => {
    return localStorage.getItem("settings_write_show_word_on_check") !== "false";
  });

  const [hideImage, setHideImage] = useState(() => {
    return localStorage.getItem("settings_hide_image") === "true";
  });

  useEffect(() => {
    localStorage.setItem("settings_hide_front", String(hideFront));
  }, [hideFront]);

  useEffect(() => {
    localStorage.setItem("settings_hide_back", String(hideBack));
  }, [hideBack]);

  useEffect(() => {
    localStorage.setItem("settings_hide_prompt_text", String(hidePromptText));
  }, [hidePromptText]);

  useEffect(() => {
    localStorage.setItem("settings_write_show_word_on_check", String(writeShowWordOnCheck));
  }, [writeShowWordOnCheck]);

  useEffect(() => {
    localStorage.setItem("settings_hide_image", String(hideImage));
  }, [hideImage]);

  useEffect(() => {
    localStorage.setItem("settings_write_test_target", writeTestTarget);
  }, [writeTestTarget]);

  useEffect(() => {
    localStorage.setItem("settings_write_question_face", writeQuestionFace);
  }, [writeQuestionFace]);

  // Session Images Download & Cache Modal States
  const [isSessionImageModalOpen, setIsSessionImageModalOpen] = useState(false);
  const [isDownloadingSessionImages, setIsDownloadingSessionImages] = useState(false);
  const [sessionImageProgress, setSessionImageProgress] = useState<{ current: number; total: number; currentItem: string; currentPreview?: string }>({
    current: 0,
    total: 0,
    currentItem: "",
  });
  const [sessionImageSuccess, setSessionImageSuccess] = useState(false);

  const handleStartSessionImageDownload = async () => {
    if (isDownloadingSessionImages || sessionCards.length === 0) return;
    setIsDownloadingSessionImages(true);
    setSessionImageSuccess(false);

    const queue: { url: string; label: string; cardId: string }[] = [];

    // 1. Primary card images only (alternative candidates remain as URL links)
    sessionCards.forEach((c) => {
      if (c.frontImage && c.frontImage.trim()) {
        queue.push({ url: c.frontImage, label: `الصورة الأساسية (وجه): ${c.frontText || "بدون عنوان"}`, cardId: c.id });
      }
      if (c.backImage && c.backImage.trim()) {
        queue.push({ url: c.backImage, label: `الصورة الأساسية (ظهر): ${c.backText || "بدون عنوان"}`, cardId: c.id });
      }
    });

    if (queue.length === 0) {
      setIsDownloadingSessionImages(false);
      setSessionImageSuccess(true);
      return;
    }

    setSessionImageProgress({
      current: 0,
      total: queue.length,
      currentItem: queue[0].label,
      currentPreview: queue[0].url
    });

    const maxWorkers = Math.min(8, queue.length);
    let nextQueueIdx = 0;
    let completed = 0;

    const runWorker = async () => {
      while (true) {
        const i = nextQueueIdx++;
        if (i >= queue.length) break;
        const item = queue[i];
        try {
          await preloadImage(item.url);
        } catch {} finally {
          completed++;
          setSessionImageProgress({
            current: completed,
            total: queue.length,
            currentItem: item.label,
            currentPreview: item.url
          });
        }
      }
    };

    await Promise.all(Array.from({ length: maxWorkers }, () => runWorker()));

    setIsDownloadingSessionImages(false);
    setSessionImageSuccess(true);
  };

  // Repeat Sequence Audio Downloader States
  const [isRepeatAudioModalOpen, setIsRepeatAudioModalOpen] = useState(false);
  const [isDownloadingRepeatAudio, setIsDownloadingRepeatAudio] = useState(false);
  const [repeatAudioProgress, setRepeatAudioProgress] = useState<{
    current: number;
    total: number;
    currentItem: string;
    currentStepName: string;
    currentVoiceName: string;
  }>({
    current: 0,
    total: 0,
    currentItem: "",
    currentStepName: "",
    currentVoiceName: "",
  });
  const [repeatAudioSuccess, setRepeatAudioSuccess] = useState(false);
  const [repeatAudioTab, setRepeatAudioTab] = useState<
    "all" | "auto" | "with_article" | "indefinite" | "primary" | "secondary"
  >("all");

  const handleStartRepeatAudioDownload = async () => {
    if (isDownloadingRepeatAudio || sessionCards.length === 0) return;

    const speakSteps = repeatSequence.filter((s) => s.type === "speak");
    if (speakSteps.length === 0) {
      alert("لا توجد خطوات نطق صويتية في خطة التكرار الحالية لتنزيلها.");
      return;
    }

    setIsDownloadingRepeatAudio(true);
    setRepeatAudioSuccess(false);

    const deLang = "de";
    const primaryModel =
      localStorage.getItem(`settings_primary_piper_model_${deLang}`) ||
      localStorage.getItem("settings_primary_piper_model") ||
      "de_DE-thorsten-medium";
    const secondaryModel =
      localStorage.getItem(`settings_secondary_piper_model_${deLang}`) ||
      localStorage.getItem("settings_secondary_piper_model") ||
      "google";

    const queue: {
      cardId: string;
      cardFrontText: string;
      spokenText: string;
      lang: string;
      voiceKey: string;
      voiceName: string;
      stepIndex: number;
      includeArticleType: string;
      voiceType: string;
    }[] = [];

    sessionCards.forEach((card) => {
      speakSteps.forEach((step, sIdx) => {
        const stepLang = card.frontLang || "de";
        const formattedText = formatTextForArticleMode(
          card.frontText,
          step.includeArticle,
          card
        );

        let voiceKey = primaryModel;
        let voiceName = `الموديل الرئيسي (${primaryModel})`;
        let voiceType = "primary";

        if (step.voice === "secondary") {
          voiceKey = secondaryModel;
          voiceName = `الموديل الثاني (${secondaryModel})`;
          voiceType = "secondary";
        } else if (
          step.voice &&
          step.voice !== "default" &&
          step.voice !== "primary"
        ) {
          if (step.voice === "webspeech") {
            voiceKey = "webspeech";
            voiceName = "صوت المتصفح (WebSpeech)";
            voiceType = "webspeech";
          } else {
            voiceKey = step.voice;
            voiceName = `موديل مخصص (${step.voice})`;
            voiceType = "custom";
          }
        }

        const includeArticleType = step.includeArticle || "auto";

        // Filter tabs
        let allow = true;
        if (repeatAudioTab === "auto" && includeArticleType !== "auto")
          allow = false;
        if (repeatAudioTab === "with_article" && includeArticleType !== "with")
          allow = false;
        if (
          repeatAudioTab === "indefinite" &&
          includeArticleType !== "indefinite"
        )
          allow = false;
        if (repeatAudioTab === "primary" && voiceType !== "primary")
          allow = false;
        if (repeatAudioTab === "secondary" && voiceType !== "secondary")
          allow = false;

        if (allow && formattedText && formattedText.trim()) {
          const exists = queue.some(
            (q) =>
              q.cardId === card.id &&
              q.spokenText === formattedText.trim() &&
              q.voiceKey === voiceKey
          );
          if (!exists) {
            queue.push({
              cardId: card.id,
              cardFrontText: card.frontText,
              spokenText: formattedText.trim(),
              lang: stepLang,
              voiceKey,
              voiceName,
              stepIndex: sIdx + 1,
              includeArticleType,
              voiceType,
            });
          }
        }
      });
    });

    if (queue.length === 0) {
      setIsDownloadingRepeatAudio(false);
      alert("لا توجد ملفات صوتية مطابقة للتصفية المختارة.");
      return;
    }

    setRepeatAudioProgress({
      current: 0,
      total: queue.length,
      currentItem: queue[0].spokenText,
      currentStepName: `الخطوة ${queue[0].stepIndex} (${
        queue[0].includeArticleType === "with"
          ? "مع الارتيكل"
          : queue[0].includeArticleType === "indefinite"
          ? "مع التنكير"
          : "تلقائي"
      })`,
      currentVoiceName: queue[0].voiceName,
    });

    for (let i = 0; i < queue.length; i++) {
      const item = queue[i];
      setRepeatAudioProgress({
        current: i + 1,
        total: queue.length,
        currentItem: item.spokenText,
        currentStepName: `الخطوة ${item.stepIndex} (${
          item.includeArticleType === "with"
            ? "مع الارتيكل"
            : item.includeArticleType === "indefinite"
            ? "مع التنكير"
            : "تلقائي"
        })`,
        currentVoiceName: item.voiceName,
      });

      try {
        if (
          item.voiceKey !== "webspeech" &&
          item.voiceKey !== "browser_speech"
        ) {
          await preloadTTS(item.spokenText, item.lang, item.voiceKey);
        }
      } catch (err) {
        console.warn("Error preloading repeat audio item:", item, err);
      }

      await new Promise((r) => setTimeout(r, 60));
    }

    setIsDownloadingRepeatAudio(false);
    setRepeatAudioSuccess(true);
  };

  const [isSwipeImageEnabled, setIsSwipeImageEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem("settings_swipe_image_enabled");
    return saved === null ? true : saved === "true";
  });

  useEffect(() => {
    localStorage.setItem("settings_swipe_image_enabled", String(isSwipeImageEnabled));
  }, [isSwipeImageEnabled]);

  // Prefetch extra search images for the next 10 cards ahead (including the current card)
  useEffect(() => {
    if (method === "spoken_challenge") return;
    if (!isSwipeImageEnabled || !sessionCards || sessionCards.length === 0) return;

    // Get the current card and next 10 cards to trigger prefetching
    const nextCards = sessionCards.slice(currentIndex, currentIndex + 11);
    
    // Trigger prefetching for each of these cards
    nextCards.forEach((card) => {
      prefetchDdgImagesForCard(card);
    });
  }, [currentIndex, sessionCards, isSwipeImageEnabled]);

  const [swipeSensitivity, setSwipeSensitivity] = useState<number>(() => {
    const saved = localStorage.getItem("settings_swipe_sensitivity");
    return saved ? parseInt(saved, 10) : 40;
  });

  useEffect(() => {
    localStorage.setItem("settings_swipe_sensitivity", String(swipeSensitivity));
  }, [swipeSensitivity]);

  const [listenChoiceType, setListenChoiceType] = useState<"image" | "front" | "back">(() => {
    return (localStorage.getItem("settings_listen_choice_type") as any) || "image";
  });

  const [selectedListenCardId, setSelectedListenCardId] = useState<string>("");
  
  const [revealPromptTemp, setRevealPromptTemp] = useState(false);
  const [revealBrowseFront, setRevealBrowseFront] = useState(false);
  const [revealBrowseBack, setRevealBrowseBack] = useState(false);

  // Challenge Mode states
  const [challengeSeconds, setChallengeSeconds] = useState<number>(() => {
    const saved = localStorage.getItem("challenge_seconds");
    return saved ? parseInt(saved, 10) : 3;
  });
  const [challengeTimeLeft, setChallengeTimeLeft] = useState<number>(3);
  const [challengeActive, setChallengeActive] = useState<boolean>(false);
  const [challengeRevealed, setChallengeRevealed] = useState<boolean>(false);
  const challengeIntervalRef = useRef<any>(null);

  const [challengeHideQuestionFace, setChallengeHideQuestionFace] = useState<boolean>(() => {
    const saved = localStorage.getItem("settings_challenge_hide_question_face");
    return saved === "true";
  });
  const [challengeQuestionRevealed, setChallengeQuestionRevealed] = useState<boolean>(false);

  useEffect(() => {
    localStorage.setItem("settings_challenge_hide_question_face", String(challengeHideQuestionFace));
  }, [challengeHideQuestionFace]);

  useEffect(() => {
    localStorage.setItem("challenge_seconds", String(challengeSeconds));
  }, [challengeSeconds]);

  const playTickSound = () => {
    if (!isSoundEnabled) return;
    try {
      const audioCtx = getSharedAudioContext();
      if (!audioCtx) return;
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      const osc = audioCtx.createOscillator();
      const gainNode = audioCtx.createGain();
      
      osc.type = "sine";
      osc.frequency.setValueAtTime(800, audioCtx.currentTime); // Quick high pitch tick
      
      // Very short decay
      gainNode.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.05);
      
      osc.connect(gainNode);
      gainNode.connect(audioCtx.destination);
      
      osc.start();
      osc.stop(audioCtx.currentTime + 0.06);
    } catch (e) {
      console.error("Web Audio API not supported or blocked:", e);
    }
  };

  const startChallengeTimer = (card: Flashcard) => {
    if (challengeIntervalRef.current) {
      clearInterval(challengeIntervalRef.current);
    }
    
    setChallengeTimeLeft(challengeSeconds);
    setChallengeRevealed(false);
    setChallengeActive(true);
    
    let currentLeft = challengeSeconds;
    
    // Play initial tick
    playTickSound();

    // If speak question on start is enabled, pronounce the question text (with article if available)
    if (challengeSpeakQuestionStart) {
      const questionText = challengeQuestionSource === "front" 
        ? getFrontSpeechText(card, true)
        : challengeQuestionSource === "back" 
          ? card.backText 
          : (card.pluralText || "");
          
      const questionLang = challengeQuestionSource === "front" 
        ? (card.frontLang || "de") 
        : challengeQuestionSource === "back" 
          ? (card.backLang || "ar") 
          : (card.pluralLang || "de");
          
      if (questionText) {
        playPronunciation(questionText, questionLang);
      }
    }
    
    challengeIntervalRef.current = setInterval(() => {
      currentLeft -= 1;
      setChallengeTimeLeft(currentLeft);
      
      if (currentLeft <= 0) {
        if (challengeIntervalRef.current) {
          clearInterval(challengeIntervalRef.current);
        }
        setChallengeActive(false);
        setChallengeRevealed(true);
        
        // Speak the selected target value (with article if front face has an article)
        let textToSpeak = "";
        let langToSpeak = "de";
        
        if (challengeTarget === "front") {
          textToSpeak = getFrontSpeechText(card, true);
          langToSpeak = card.frontLang || "de";
        } else if (challengeTarget === "back") {
          textToSpeak = card.backText;
          langToSpeak = card.backLang || "de";
        } else if (challengeTarget === "plural") {
          textToSpeak = card.pluralText || "";
          langToSpeak = card.pluralLang || "de";
        }
        
        if (challengeAutoSpeakResult && textToSpeak) {
          playPronunciation(textToSpeak, langToSpeak);
        }
      } else {
        playTickSound();
      }
    }, 1000);
  };
  
  const [autoListenFront, setAutoListenFront] = useState(() => {
    const saved = localStorage.getItem("settings_auto_listen_front");
    return saved === null ? true : saved === "true";
  });
  
  const [autoListenBack, setAutoListenBack] = useState(() => {
    const saved = localStorage.getItem("settings_auto_listen_back");
    return saved === null ? true : saved === "true";
  });

  const [speakFrontArticle, setSpeakFrontArticle] = useState<boolean>(() => {
    const saved = localStorage.getItem("settings_speak_front_article");
    return saved === null ? true : saved === "true";
  });

  useEffect(() => {
    localStorage.setItem("settings_speak_front_article", String(speakFrontArticle));
  }, [speakFrontArticle]);
  
  const [autoFlipMode, setAutoFlipMode] = useState<"front_only" | "back_only" | "default">(() => {
    return (localStorage.getItem("settings_auto_flip_mode") as any) || "default";
  });
  
  const [autoFlipTrigger, setAutoFlipTrigger] = useState<"seconds" | "tts_end">(() => {
    return (localStorage.getItem("settings_auto_flip_trigger") as any) || "seconds";
  });
  
  const [autoFlipSeconds, setAutoFlipSeconds] = useState(() => {
    const saved = localStorage.getItem("settings_auto_flip_seconds");
    return saved ? parseInt(saved, 10) : 1;
  });

  const [manualStartFace, setManualStartFace] = useState<"front" | "back">(() => {
    return (localStorage.getItem("settings_manual_start_face") as any) || "front";
  });

  const [isSoundEnabled, setIsSoundEnabled] = useState(() => {
    const saved = localStorage.getItem("settings_master_sound_enabled");
    return saved === null ? true : saved === "true";
  });

  const [isAudioFadeEnabled, setIsAudioFadeEnabled] = useState(() => {
    const saved = localStorage.getItem("settings_audio_fade_enabled");
    return saved === null ? true : saved === "true";
  });

  // Review sessions are permanently dark mode
  const isDarkMode = true;

  const [isAudioPreloadEnabled, setIsAudioPreloadEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem("settings_preload_audio_review");
    return saved === "true";
  });

  useEffect(() => {
    localStorage.setItem("settings_preload_audio_review", String(isAudioPreloadEnabled));
  }, [isAudioPreloadEnabled]);

  useEffect(() => {
    const handleSyncPreload = () => {
      setIsAudioPreloadEnabled(localStorage.getItem("settings_preload_audio_review") === "true");
    };
    window.addEventListener("focus", handleSyncPreload);
    window.addEventListener("storage", handleSyncPreload);
    return () => {
      window.removeEventListener("focus", handleSyncPreload);
      window.removeEventListener("storage", handleSyncPreload);
    };
  }, []);

  const [isRepeatAudioEnabled, setIsRepeatAudioEnabled] = useState<boolean>(() => {
    return localStorage.getItem("settings_repeat_audio_review") === "true";
  });

  useEffect(() => {
    localStorage.setItem("settings_repeat_audio_review", String(isRepeatAudioEnabled));
  }, [isRepeatAudioEnabled]);

  // Always initially collapsed in compact appearance (مظهر مختصر)
  const [isToolbarExpanded, setIsToolbarExpanded] = useState<boolean>(false);

  const [isRepeatModalOpen, setIsRepeatModalOpen] = useState(false);
  const [repeatSequence, setRepeatSequence] = useState<RepeatSequenceStep[]>(() => {
    try {
      const saved = localStorage.getItem("settings_repeat_sequence_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.warn("Failed to load repeat sequence", e);
    }
    return DEFAULT_REPEAT_SEQUENCE;
  });

  useEffect(() => {
    try {
      localStorage.setItem("settings_repeat_sequence_v1", JSON.stringify(repeatSequence));
    } catch (e) {
      console.warn("Failed to save repeat sequence", e);
    }
  }, [repeatSequence]);

  const [savedCustomPlans, setSavedCustomPlans] = useState<SavedCustomRepeatPlan[]>(() => {
    try {
      const raw = localStorage.getItem("settings_saved_custom_repeat_plans");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn("Failed to load saved custom repeat plans", e);
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem("settings_saved_custom_repeat_plans", JSON.stringify(savedCustomPlans));
    } catch (e) {
      console.warn("Failed to save custom repeat plans", e);
    }
  }, [savedCustomPlans]);

  const [deletedPresetPlanIds, setDeletedPresetPlanIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("settings_deleted_preset_plan_ids");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.warn("Failed to load deleted preset plan ids", e);
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem("settings_deleted_preset_plan_ids", JSON.stringify(deletedPresetPlanIds));
    } catch (e) {
      console.warn("Failed to save deleted preset plan ids", e);
    }
  }, [deletedPresetPlanIds]);

  const [selectedPlanId, setSelectedPlanId] = useState<string>("preset_balanced_2x");
  const [newPlanName, setNewPlanName] = useState<string>("");
  const [isSavingPlanUIOpen, setIsSavingPlanUIOpen] = useState<boolean>(false);
  const [insertingStepAtIndex, setInsertingStepAtIndex] = useState<number | null>(null);
  const [activePreviewStepIndex, setActivePreviewStepIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!isRepeatModalOpen) {
      setActivePreviewStepIndex(null);
    }
  }, [isRepeatModalOpen]);

  const handleInsertStepAtPosition = (type: "speak" | "pause" | "note", targetIndex: number) => {
    const newStep: RepeatSequenceStep =
      type === "speak"
        ? {
            id: "step_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
            type: "speak",
            voice: "default",
            includeArticle: "auto",
          }
        : type === "pause"
        ? {
            id: "step_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
            type: "pause",
            pauseDuration: 1.0,
          }
        : {
            id: "step_" + Date.now() + "_" + Math.random().toString(36).substring(2, 6),
            type: "note",
            noteType: "start",
          };

    const updated = [...repeatSequence];
    const safeIndex = Math.max(0, Math.min(updated.length, targetIndex));
    updated.splice(safeIndex, 0, newStep);
    setRepeatSequence(updated);
    setSelectedPlanId("custom");
    setInsertingStepAtIndex(null);
  };

  const activePresetPlans = PRESET_REPEAT_PLANS.filter((p) => !deletedPresetPlanIds.includes(p.id));
  const allActivePlans = [...activePresetPlans, ...savedCustomPlans];

  const handleSelectPlan = (planId: string) => {
    setSelectedPlanId(planId);
    if (planId === "custom") return;
    const foundPreset = activePresetPlans.find((p) => p.id === planId);
    if (foundPreset) {
      const newSeq = foundPreset.sequence.map((step, idx) => ({
        ...step,
        id: "step_" + Date.now() + "_" + idx,
      }));
      setRepeatSequence(newSeq);
      return;
    }
    const foundCustom = savedCustomPlans.find((p) => p.id === planId);
    if (foundCustom) {
      const newSeq = foundCustom.sequence.map((step, idx) => ({
        ...step,
        id: "step_" + Date.now() + "_" + idx,
      }));
      setRepeatSequence(newSeq);
      return;
    }
  };

  const handleConfirmSavePlan = () => {
    const finalName = newPlanName.trim() || `خطة مخصصة #${savedCustomPlans.length + 1}`;
    const newPlanId = "custom_plan_" + Date.now();
    const newPlanObj: SavedCustomRepeatPlan = {
      id: newPlanId,
      name: finalName,
      sequence: repeatSequence.map((step, idx) => ({
        ...step,
        id: "s_" + Date.now() + "_" + idx,
      })),
    };
    setSavedCustomPlans((prev) => [...prev, newPlanObj]);
    setSelectedPlanId(newPlanId);
    setNewPlanName("");
    setIsSavingPlanUIOpen(false);
  };

  const handleDeleteSavedPlan = (planIdToDelete: string) => {
    if (savedCustomPlans.some((p) => p.id === planIdToDelete)) {
      setSavedCustomPlans((prev) => prev.filter((p) => p.id !== planIdToDelete));
    } else if (PRESET_REPEAT_PLANS.some((p) => p.id === planIdToDelete)) {
      setDeletedPresetPlanIds((prev) => [...prev, planIdToDelete]);
    }

    const remainingPreset = activePresetPlans.filter((p) => p.id !== planIdToDelete);
    const remainingCustom = savedCustomPlans.filter((p) => p.id !== planIdToDelete);
    const remainingAll = [...remainingPreset, ...remainingCustom];

    if (remainingAll.length > 0) {
      const nextPlan = remainingAll[0];
      setSelectedPlanId(nextPlan.id);
      setRepeatSequence(
        nextPlan.sequence.map((step, idx) => ({
          ...step,
          id: "step_" + Date.now() + "_" + idx,
        }))
      );
    } else {
      setSelectedPlanId("custom");
    }
  };

  const repeatLongPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const repeatIsLongPressRef = useRef<boolean>(false);

  const handleRepeatTouchStart = (e: React.SyntheticEvent) => {
    e.stopPropagation();
    repeatIsLongPressRef.current = false;
    if (repeatLongPressTimerRef.current) clearTimeout(repeatLongPressTimerRef.current);
    repeatLongPressTimerRef.current = setTimeout(() => {
      repeatIsLongPressRef.current = true;
      setIsRepeatModalOpen(true);
      if (typeof window !== "undefined" && window.navigator && window.navigator.vibrate) {
        window.navigator.vibrate(50);
      }
    }, 450);
  };

  const handleRepeatTouchEnd = () => {
    if (repeatLongPressTimerRef.current) {
      clearTimeout(repeatLongPressTimerRef.current);
      repeatLongPressTimerRef.current = null;
    }
  };

  const handleRepeatClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (repeatIsLongPressRef.current) {
      repeatIsLongPressRef.current = false;
      return;
    }
    setIsRepeatAudioEnabled(prev => !prev);
  };

  const [manualListenFront, setManualListenFront] = useState(() => {
    const saved = localStorage.getItem("settings_manual_listen_front");
    return saved === null ? true : saved === "true";
  });

  const [manualListenBack, setManualListenBack] = useState(() => {
    const saved = localStorage.getItem("settings_manual_listen_back");
    return saved === null ? true : saved === "true";
  });

  // Customized auto-pronunciation / auto-flipping states for each review mode
  const [writeAutoListenQuestion, setWriteAutoListenQuestion] = useState(() => {
    const saved = localStorage.getItem("settings_write_auto_listen_question");
    return saved === null ? true : saved === "true";
  });
  const [writeAutoListenSuccess, setWriteAutoListenSuccess] = useState(() => {
    const saved = localStorage.getItem("settings_write_auto_listen_success");
    return saved === null ? true : saved === "true";
  });
  const [writeSpeakArticle, setWriteSpeakArticle] = useState<boolean>(() => {
    const saved = localStorage.getItem("settings_write_speak_article");
    if (saved !== null) return saved === "true";
    const classicSaved = localStorage.getItem("settings_speak_front_article");
    return classicSaved !== null ? classicSaved === "true" : true;
  });
  const [writeAllowOptionalArticle, setWriteAllowOptionalArticle] = useState<boolean>(() => {
    const saved = localStorage.getItem("settings_write_allow_optional_article");
    return saved !== null ? saved === "true" : true;
  });

  const [listenAutoListenPrompt, setListenAutoListenPrompt] = useState(() => {
    const saved = localStorage.getItem("settings_listen_auto_listen_prompt");
    return saved === null ? true : saved === "true";
  });
  const [listenAutoListenSuccess, setListenAutoListenSuccess] = useState(() => {
    const saved = localStorage.getItem("settings_listen_auto_listen_success");
    return saved === null ? true : saved === "true";
  });

  const [articleAutoListenQuestion, setArticleAutoListenQuestion] = useState(() => {
    const saved = localStorage.getItem("settings_article_auto_listen_question");
    return saved === null ? true : saved === "true";
  });
  const [articleAutoListenSuccess, setArticleAutoListenSuccess] = useState(() => {
    const saved = localStorage.getItem("settings_article_auto_listen_success");
    return saved === null ? true : saved === "true";
  });

  const [challengeAutoSpeakResult, setChallengeAutoSpeakResult] = useState(() => {
    const saved = localStorage.getItem("settings_challenge_auto_speak_result");
    return saved === null ? true : saved === "true";
  });
  const [challengeSpeakQuestionStart, setChallengeSpeakQuestionStart] = useState(() => {
    const saved = localStorage.getItem("settings_challenge_speak_question_start");
    return saved === null ? false : saved === "true";
  });

  const [matchAutoListenSelect, setMatchAutoListenSelect] = useState(() => {
    const saved = localStorage.getItem("settings_match_auto_listen_select");
    return saved === null ? true : saved === "true";
  });

  const [isAutoPlaying, setIsAutoPlaying] = useState(false);
  const isAutoPlayingRef = useRef(isAutoPlaying);
  useEffect(() => {
    isAutoPlayingRef.current = isAutoPlaying;
  }, [isAutoPlaying]);

  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isShuffling, setIsShuffling] = useState(false);
  const [direction, setDirection] = useState<number>(1);

  const transitionToNextCard = (onIndexChange: () => void, dir: number = 1) => {
    if (isTransitioning) return;
    
    // Stop any ongoing audio immediately when changing cards!
    stopCurrentAudio();
    setIsPronouncingCorrect(false);
    
    setDirection(dir);
    setIsTransitioning(true);
    
    const nextFlipped = isAutoPlaying 
      ? (autoFlipMode === "back_only") 
      : (manualStartFace === "back");
    setFlipped(nextFlipped);

    // Synchronously clear all answer/result states BEFORE changing index so no leak/flash occurs!
    setWriteAnswer("");
    setWriteResult(null);
    setWriteResultCardId("");
    setSelectedListenCardId("");
    setArticleResult(null);
    setArticleResultCardId("");
    setSelectedArticle("");
    setRevealPromptTemp(false);
    setRevealBrowseFront(false);
    setRevealBrowseBack(false);
    
    onIndexChange();
    
    setTimeout(() => {
      setIsTransitioning(false);
    }, 10);
  };

  const handlePrevCard = () => {
    const doPrev = () => {
      setCurrentIndex((p) => Math.max(0, p - 1));
    };
    transitionToNextCard(doPrev, -1);
  };

  // Keep settings persistent in localStorage
  useEffect(() => {
    localStorage.setItem("settings_write_test_target", writeTestTarget);
  }, [writeTestTarget]);

  useEffect(() => {
    localStorage.setItem("settings_write_question_face", writeQuestionFace);
  }, [writeQuestionFace]);

  useEffect(() => {
    localStorage.setItem("settings_hide_front", String(hideFront));
  }, [hideFront]);

  useEffect(() => {
    localStorage.setItem("settings_hide_back", String(hideBack));
  }, [hideBack]);

  useEffect(() => {
    localStorage.setItem("settings_hide_prompt_text", String(hidePromptText));
  }, [hidePromptText]);

  useEffect(() => {
    localStorage.setItem("settings_hide_image", String(hideImage));
  }, [hideImage]);

  useEffect(() => {
    localStorage.setItem("settings_listen_choice_type", listenChoiceType);
  }, [listenChoiceType]);

  // Reset temporary reveal states on card index change
  useEffect(() => {
    setRevealPromptTemp(false);
    setRevealBrowseFront(false);
    setRevealBrowseBack(false);
    setSelectedListenCardId("");
  }, [currentIndex]);

  useEffect(() => {
    localStorage.setItem("settings_auto_listen_front", String(autoListenFront));
  }, [autoListenFront]);

  useEffect(() => {
    localStorage.setItem("settings_auto_listen_back", String(autoListenBack));
  }, [autoListenBack]);

  useEffect(() => {
    localStorage.setItem("settings_auto_flip_mode", autoFlipMode);
  }, [autoFlipMode]);

  useEffect(() => {
    localStorage.setItem("settings_auto_flip_trigger", autoFlipTrigger);
  }, [autoFlipTrigger]);

  useEffect(() => {
    localStorage.setItem("settings_auto_flip_seconds", String(autoFlipSeconds));
  }, [autoFlipSeconds]);

  useEffect(() => {
    localStorage.setItem("settings_manual_start_face", manualStartFace);
  }, [manualStartFace]);

  useEffect(() => {
    localStorage.setItem("settings_master_sound_enabled", String(isSoundEnabled));
  }, [isSoundEnabled]);

  useEffect(() => {
    localStorage.setItem("settings_audio_fade_enabled", String(isAudioFadeEnabled));
  }, [isAudioFadeEnabled]);

  useEffect(() => {
    localStorage.setItem("settings_manual_listen_front", String(manualListenFront));
  }, [manualListenFront]);

  useEffect(() => {
    localStorage.setItem("settings_manual_listen_back", String(manualListenBack));
  }, [manualListenBack]);

  useEffect(() => {
    localStorage.setItem("settings_write_auto_listen_question", String(writeAutoListenQuestion));
  }, [writeAutoListenQuestion]);

  useEffect(() => {
    localStorage.setItem("settings_write_auto_listen_success", String(writeAutoListenSuccess));
  }, [writeAutoListenSuccess]);

  useEffect(() => {
    localStorage.setItem("settings_write_speak_article", String(writeSpeakArticle));
  }, [writeSpeakArticle]);

  useEffect(() => {
    localStorage.setItem("settings_write_allow_optional_article", String(writeAllowOptionalArticle));
  }, [writeAllowOptionalArticle]);

  useEffect(() => {
    localStorage.setItem("settings_listen_auto_listen_prompt", String(listenAutoListenPrompt));
  }, [listenAutoListenPrompt]);

  useEffect(() => {
    localStorage.setItem("settings_listen_auto_listen_success", String(listenAutoListenSuccess));
  }, [listenAutoListenSuccess]);

  useEffect(() => {
    localStorage.setItem("settings_article_auto_listen_question", String(articleAutoListenQuestion));
  }, [articleAutoListenQuestion]);

  useEffect(() => {
    localStorage.setItem("settings_article_auto_listen_success", String(articleAutoListenSuccess));
  }, [articleAutoListenSuccess]);

  useEffect(() => {
    localStorage.setItem("settings_challenge_auto_speak_result", String(challengeAutoSpeakResult));
  }, [challengeAutoSpeakResult]);

  useEffect(() => {
    localStorage.setItem("settings_challenge_speak_question_start", String(challengeSpeakQuestionStart));
  }, [challengeSpeakQuestionStart]);

  useEffect(() => {
    localStorage.setItem("settings_match_auto_listen_select", String(matchAutoListenSelect));
  }, [matchAutoListenSelect]);

  const [reviewVoiceTarget, setReviewVoiceTarget] = useState<"primary" | "secondary">(
    () => (localStorage.getItem("settings_review_voice_target") === "secondary" ? "secondary" : "primary")
  );

  useEffect(() => {
    localStorage.setItem("settings_review_voice_target", reviewVoiceTarget);
  }, [reviewVoiceTarget]);

  const getVoiceDisplayName = (lang: string, target: "primary" | "secondary"): string => {
    const langShort = (lang || "de").toLowerCase().split("-")[0].split("_")[0];
    if (target === "secondary") {
      const model = localStorage.getItem(`settings_secondary_piper_model_${langShort}`) || 
                    localStorage.getItem("settings_secondary_piper_model") || 
                    "google";
      if (model === "google") return "Google Translate TTS";
      if (model === "webspeech") return "Web Speech API";
      return model.replace(/\.onnx$/, "");
    } else {
      const defaultPrimary = langShort === "de" ? "de_DE-thorsten-medium" : langShort === "ar" ? "ar_JO-kareem-medium" : "en_US-lessac-medium";
      const model = localStorage.getItem(`settings_primary_piper_model_${langShort}`) || 
                    localStorage.getItem("settings_primary_piper_model") || 
                    defaultPrimary;
      if (model === "google") return "Google Translate TTS";
      if (model === "webspeech") return "Web Speech API";
      return model.replace(/\.onnx$/, "");
    }
  };

  const renderVoiceTargetSelector = (modeTitle = "هذا الوضع") => {
    const cardLang = currentCard?.frontLang || "de";
    const primaryName = getVoiceDisplayName(cardLang, "primary");
    const secondaryName = getVoiceDisplayName(cardLang, "secondary");

    return (
      <div className="p-3.5 bg-gradient-to-r from-primary/10 via-primary/5 to-amber-500/10 rounded-2xl border border-primary/20 space-y-2.5 my-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Volume2 className="w-4 h-4 text-primary shrink-0" />
            <span className="text-xs font-bold text-slate-800">
              صوت النطق المعتمد في التقليب والمراجعة:
            </span>
          </div>
          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
            reviewVoiceTarget === "secondary" ? "bg-amber-500/20 text-amber-700" : "bg-primary/20 text-primary"
          }`}>
            {reviewVoiceTarget === "secondary" ? "الصوت الثانوي" : "الصوت الأساسي"}
          </span>
        </div>
        <p className="text-[10.5px] text-slate-500 leading-relaxed">
          اختر الصوت المعتمد للنطق التلقائي واليدوي عند التقليب والمراجعة في {modeTitle}:
        </p>
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => setReviewVoiceTarget("primary")}
            className={`p-2.5 rounded-xl border text-right transition-all cursor-pointer flex flex-col gap-1 ${
              reviewVoiceTarget === "primary"
                ? "bg-primary text-white border-primary shadow-xs ring-2 ring-primary/30"
                : "bg-white hover:bg-slate-50 border-slate-200 text-slate-700"
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-bold flex items-center gap-1">
                الصوت الأساسي
              </span>
              {reviewVoiceTarget === "primary" && <Check className="w-3.5 h-3.5" />}
            </div>
            <span className="text-[9.5px] opacity-85 dir-ltr font-mono truncate max-w-full block">
              ({primaryName})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setReviewVoiceTarget("secondary")}
            className={`p-2.5 rounded-xl border text-right transition-all cursor-pointer flex flex-col gap-1 ${
              reviewVoiceTarget === "secondary"
                ? "bg-amber-500 text-white border-amber-600 shadow-xs ring-2 ring-amber-500/30"
                : "bg-white hover:bg-slate-50 border-slate-200 text-slate-700"
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-bold flex items-center gap-1">
                <span>🥈</span> الصوت الثانوي
              </span>
              {reviewVoiceTarget === "secondary" && <Check className="w-3.5 h-3.5" />}
            </div>
            <span className="text-[9.5px] opacity-85 dir-ltr font-mono truncate max-w-full block">
              ({secondaryName})
            </span>
          </button>
        </div>
      </div>
    );
  };

  const autoPlayTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Statistics trackers
  const [correctIds, setCorrectIds] = useState<string[]>([]);
  const [incorrectIds, setIncorrectIds] = useState<string[]>([]);
  const [isCompleted, setIsCompleted] = useState(false);
  const [time, setTime] = useState(0);

  const isFinalChainStep = chainMethods && chainIndex !== undefined && chainIndex === chainMethods.length - 1 && incorrectIds.length === 0;

  // Storyboard animation tracking
  const [storyboardProgressIdx, setStoryboardProgressIdx] = useState<number>(
    chainIndex !== undefined ? Math.max(0, chainIndex - 1) : 0
  );
  const [storyboardShowCheck, setStoryboardShowCheck] = useState<boolean>(false);

  // Final storyboard animation tracking
  const [finalProgressIdx, setFinalProgressIdx] = useState<number>(0);
  const [finalShowCheck, setFinalShowCheck] = useState<boolean>(false);

  useEffect(() => {
    if (isCompleted && isFinalChainStep && chainMethods && chainIndex !== undefined) {
      setFinalProgressIdx(chainIndex);
      setFinalShowCheck(false);

      const t1 = setTimeout(() => {
        setFinalShowCheck(true);
      }, 600);

      return () => clearTimeout(t1);
    }
  }, [isCompleted, isFinalChainStep, chainIndex, chainMethods]);

  useEffect(() => {
    if (isCompleted && chainIndex !== undefined && chainMethods) {
      // Start by displaying the state where we are on the current finished node (chainIndex)
      setStoryboardProgressIdx(chainIndex);
      setStoryboardShowCheck(false);

      // 1. Pop the checkmark after 400ms
      const t1 = setTimeout(() => {
        setStoryboardShowCheck(true);
      }, 400);

      // 2. Start walking the pin and drawing the line to the next node after 1200ms
      const t2 = setTimeout(() => {
        if (chainIndex < chainMethods.length - 1) {
          setStoryboardProgressIdx(chainIndex + 1);
        }
      }, 1200);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [isCompleted, chainIndex, chainMethods]);

  // Entrance slide and draw animation for storyboard when starting or entering a step
  useEffect(() => {
    if (!isCompleted && chainIndex !== undefined && chainMethods) {
      if (chainIndex === 0) {
        // For the very first stage, there is no previous step to show checkmark on or slide from.
        // It starts directly on step 0 in ready/preparation mode, without any checkmarks.
        setStoryboardProgressIdx(0);
        setStoryboardShowCheck(false);
        return;
      }

      // Start from the previous step so we see the pin slide and path draw to the current step!
      const startIdx = Math.max(0, chainIndex - 1);
      setStoryboardProgressIdx(startIdx);
      setStoryboardShowCheck(false);

      // 1. Pop the checkmark on the previous step after 400ms (representing completing it)
      const t1 = setTimeout(() => {
        setStoryboardShowCheck(true);
      }, 400);

      // 2. Slide the pin and draw path to current step after 1200ms
      const t2 = setTimeout(() => {
        setStoryboardProgressIdx(chainIndex);
        setStoryboardShowCheck(false);
      }, 1200);

      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
  }, [isCompleted, chainIndex, chainMethods]);

  // Visual Squares Grid Mode (وضع المربعات)
  const [squaresCards, setSquaresCards] = useState<Flashcard[]>([]);
  const [speakingSquareCardId, setSpeakingSquareCardId] = useState<string | null>(null);
  const [squaresSearchQuery, setSquaresSearchQuery] = useState<string>("");
  const [isSquaresSearchOpen, setIsSquaresSearchOpen] = useState<boolean>(false);
  const [isSquaresSequentialPlaying, setIsSquaresSequentialPlaying] = useState<boolean>(false);
  const squaresSeqRef = useRef<boolean>(false);
  squaresSeqRef.current = isSquaresSequentialPlaying;

  // Timer Ref
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const currentCard = sessionCards[currentIndex];

  // Challenge Mode timer effect
  useEffect(() => {
    // Reset states when current index, method or challenge target changes to show start screen
    setChallengeActive(false);
    setChallengeRevealed(false);
    setChallengeQuestionRevealed(false);

    if (challengeIntervalRef.current) {
      clearInterval(challengeIntervalRef.current);
    }

    // Automatically start challenge for subsequent cards (currentIndex > 0)
    if (method === "challenge" && currentIndex > 0 && currentCard) {
      startChallengeTimer(currentCard);
    }

    return () => {
      if (challengeIntervalRef.current) {
        clearInterval(challengeIntervalRef.current);
      }
    };
  }, [currentIndex, method, challengeTarget, challengeSeconds]);

  // Ref to the input element for auto-focusing
  const writeInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-focus the input field when the card, method, or writeResult changes (meaning the input becomes enabled)
  useEffect(() => {
    if ((method === "write" || method === "listen") && writeResult === null && writeInputRef.current) {
      const timer = setTimeout(() => {
        writeInputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [currentIndex, method, writeResult]);

  // Synchronize session cards with latest card updates reactively
  useEffect(() => {
    setSessionCards((prev) =>
      prev.map((c) => {
        const found = filteredCards.find((fc) => fc.id === c.id);
        return found ? found : c;
      })
    );
  }, [filteredCards]);

  const handleOpenEditCard = () => {
    if (!currentCard) return;
    if (onEditCard) {
      onEditCard(currentCard);
    }
  };

  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastSpokenKeyRef = useRef<string>("");
  const repeatAudioTimerRef = useRef<NodeJS.Timeout | null>(null);

  const stopCurrentAudio = () => {
    if (repeatAudioTimerRef.current) {
      clearTimeout(repeatAudioTimerRef.current);
      repeatAudioTimerRef.current = null;
    }

    setActivePreviewStepIndex(null);

    // Interrupt the shared active audio player from Modals
    stopActiveAudio();

    if (currentAudioRef.current) {
      fadeAndStopAudio(currentAudioRef.current);
      currentAudioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  // Helper to reliably detect language and prevent phoneme mismatch/crashes
  const detectAndNormalizeLang = (text: string, langHint?: string): string => {
    const cleanText = (text || "").trim();
    const arabicRegex = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
    if (arabicRegex.test(cleanText)) {
      return "ar";
    }
    const cleanHint = (langHint || "").trim().toLowerCase();
    if (cleanHint.includes("عرب") || cleanHint === "ar") return "ar";
    if (cleanHint.includes("ألمان") || cleanHint.includes("المان") || cleanHint === "de" || cleanHint.startsWith("de")) return "de";
    if (cleanHint.includes("إنجليز") || cleanHint.includes("انجليز") || cleanHint === "en" || cleanHint.startsWith("en")) return "en";
    if (cleanHint.includes("فرنس") || cleanHint === "fr" || cleanHint.startsWith("fr")) return "fr";
    if (cleanHint.includes("إسبان") || cleanHint.includes("اسبان") || cleanHint === "es" || cleanHint.startsWith("es")) return "es";

    if (cleanHint && cleanHint.length <= 5) {
      const code = cleanHint.split("-")[0].split("_")[0];
      if (code) return code;
    }
    if (/[äöüßÄÖÜ]/.test(cleanText)) return "de";
    return cleanHint || "de";
  };

  // Voice player helper for a single playback
  const playPronunciationSingle = (text: string, lang: string, onEnd?: () => void, bypassMute = false, voiceOverride?: string) => {
    if (!isSoundEnabled && !bypassMute) {
      if (onEnd) onEnd();
      return;
    }

    if (!text || !text.trim()) {
      if (onEnd) onEnd();
      return;
    }

    const cleanText = text.trim();
    const effectiveLang = detectAndNormalizeLang(cleanText, lang);
    const langShort = effectiveLang.toLowerCase().split("-")[0].split("_")[0];

    if (currentCard) {
      lastSpokenKeyRef.current = `${currentCard.id}_${cleanText}`;
    }

    // Resolve exact voice model (primary, secondary, or explicitly overridden voice)
    let effectiveVoice = voiceOverride;
    if (!effectiveVoice) {
      if (reviewVoiceTarget === "secondary") {
        effectiveVoice = localStorage.getItem(`settings_secondary_piper_model_${langShort}`) || 
                         (langShort === "de" ? localStorage.getItem("settings_secondary_piper_model") : null) || 
                         "google";
      } else {
        const defaultPrimary = langShort === "de" ? "de_DE-thorsten-medium" : langShort === "ar" ? "ar_JO-kareem-medium" : "en_US-lessac-medium";
        effectiveVoice = localStorage.getItem(`settings_primary_piper_model_${langShort}`) || 
                         (langShort === "de" ? localStorage.getItem("settings_primary_piper_model") : null) || 
                         defaultPrimary;
      }
    }

    // Safety checks: never send Arabic text to German/English voices which lack Arabic phonemes
    if (langShort === "ar" && effectiveVoice && (effectiveVoice.startsWith("de_") || effectiveVoice.includes("thorsten") || effectiveVoice.startsWith("en_") || effectiveVoice.includes("lessac"))) {
      effectiveVoice = "ar_JO-kareem-medium";
    } else if (langShort === "de" && effectiveVoice && (effectiveVoice.startsWith("ar_") || effectiveVoice.includes("kareem"))) {
      effectiveVoice = "de_DE-thorsten-medium";
    }

    if (effectiveVoice === "none" || effectiveVoice === "off" || effectiveVoice === "disabled") {
      if (onEnd) onEnd();
      return;
    }

    const isGradioVoice =
      effectiveVoice.startsWith("gradio:") ||
      effectiveVoice.startsWith("gradio_") ||
      ["ryan", "serena", "vivian", "aiden", "eric", "dylan", "uncle_fu", "ono_anna", "sohee"].includes(effectiveVoice.toLowerCase());

    const gradioUrl = localStorage.getItem("settings_gradio_tts_url") || "http://192.168.0.159:7860";

    // 1. If it is an external Gradio Qwen3-TTS voice, strictly route to Gradio engine
    if (isGradioVoice) {
      const gradioVoiceName = effectiveVoice.replace(/^gradio[:_]/i, "").trim() || "ryan";
      const cleanVoiceLang = (lang || "de").toLowerCase().split("-")[0].split("_")[0];
      const isSecondary = effectiveVoice === localStorage.getItem(`settings_secondary_piper_model_${cleanVoiceLang}`) ||
                          effectiveVoice === localStorage.getItem("settings_secondary_piper_model") ||
                          reviewVoiceTarget === "secondary";
      const customGradioLang = isSecondary
        ? localStorage.getItem(`settings_secondary_gradio_lang_${cleanVoiceLang}`)
        : localStorage.getItem(`settings_primary_gradio_lang_${cleanVoiceLang}`);
      const effectiveGradioLang = customGradioLang || lang;
      const cacheKey = `${cleanText}_${effectiveGradioLang}_gradio:${gradioVoiceName}`;

      // Check memory / cache first
      if (ttsCache[cacheKey]) {
        const audio = new Audio(ttsCache[cacheKey]);
        currentAudioRef.current = audio;
        audio.onended = () => {
          if (currentAudioRef.current === audio) currentAudioRef.current = null;
          if (onEnd) onEnd();
        };
        audio.onerror = () => {
          if (currentAudioRef.current === audio) currentAudioRef.current = null;
          if (onEnd) onEnd();
        };
        audio.play().catch(() => {
          if (onEnd) onEnd();
        });
        return;
      }

      playGradioClientAudio(cleanText, gradioVoiceName, effectiveGradioLang, gradioUrl).then((result) => {
        if (!result.ok) {
          console.warn("Gradio TTS playback failed in review:", result.error);
        }
        if (onEnd) onEnd();
      }).catch(() => {
        if (onEnd) onEnd();
      });
      return;
    }

    const isSt3 = isSupertonic3Voice(effectiveVoice);
    const ttsExecutionMode = localStorage.getItem("settings_tts_execution_mode") || "server";
    if (!isSt3 && (ttsExecutionMode === "local" || effectiveVoice === "webspeech" || effectiveVoice === "browser_speech" || effectiveVoice === "local")) {
      if (effectiveVoice === "webspeech" || effectiveVoice === "browser_speech") {
        if (typeof window !== "undefined" && "speechSynthesis" in window) {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(cleanText);
          let langTag = "de-DE";
          const l = (lang || "de").toLowerCase();
          if (l.startsWith("de")) langTag = "de-DE";
          else if (l.startsWith("ar")) langTag = "ar-SA";
          else if (l.startsWith("en")) langTag = "en-US";
          else if (l.startsWith("es")) langTag = "es-ES";
          else if (l.startsWith("fr")) langTag = "fr-FR";
          utterance.lang = langTag;
          utterance.rate = 0.95;
          if (onEnd) {
            utterance.onend = () => onEnd();
            utterance.onerror = () => onEnd();
          }
          window.speechSynthesis.speak(utterance);
        } else if (onEnd) {
          onEnd();
        }
      } else {
        playPiperLocalWasm(cleanText, lang, effectiveVoice, onEnd, onEnd);
      }
      return;
    }

    const st3Param = isSt3 ? buildSupertonic3QueryParams() : "";
    const cacheKey = effectiveVoice ? `${cleanText}_${effectiveLang}_${effectiveVoice}${st3Param}` : `${cleanText}_${effectiveLang}`;
    const voiceParam = effectiveVoice ? `&voice=${encodeURIComponent(effectiveVoice)}` : "";
    const ttsApiUrl = `/api/tts?text=${encodeURIComponent(cleanText)}&lang=${effectiveLang}${voiceParam}${st3Param}`;

    const playAudioElement = (url: string, isCache = false) => {
      const audio = new Audio(url);
      currentAudioRef.current = audio;

      const handleFail = () => {
        if (currentAudioRef.current === audio) {
          currentAudioRef.current = null;
        }
        if (isCache) {
          delete ttsCache[cacheKey];
          if ("caches" in window) {
            caches.open("anki-voice-cache-v1").then((c) => c.delete(ttsApiUrl));
            caches.open("tts-audio-cache-v1").then((c) => c.delete(ttsApiUrl));
          }
          // Retry direct network URL for THAT EXACT VOICE ONLY
          const fallbackUrl = `${ttsApiUrl}&_t=${Date.now()}`;
          playAudioElement(fallbackUrl, false);
        } else {
          // If a specific voice failed on network/decode, fallback to Google TTS (never silently override explicit Supertonic 3)
          if (effectiveVoice !== "google" && !isSt3) {
            const fallbackGoogleUrl = `/api/tts?text=${encodeURIComponent(cleanText)}&lang=${effectiveLang}&voice=google`;
            const fbAudio = new Audio(fallbackGoogleUrl);
            currentAudioRef.current = fbAudio;
            fbAudio.onended = () => {
              if (currentAudioRef.current === fbAudio) currentAudioRef.current = null;
              if (onEnd) onEnd();
            };
            fbAudio.onerror = () => {
              if (currentAudioRef.current === fbAudio) currentAudioRef.current = null;
              if (onEnd) onEnd();
            };
            fbAudio.play().catch(() => {
              if (onEnd) onEnd();
            });
            return;
          }
          if (onEnd) onEnd();
        }
      };

      if (onEnd) {
        audio.onended = () => {
          if (currentAudioRef.current === audio) {
            currentAudioRef.current = null;
          }
          onEnd();
        };
        audio.onerror = handleFail;
      }

      audio.play().catch((err) => {
        console.warn("Audio play catch block error for specified voice:", err);
        handleFail();
      });
    };

    const cachedUrl = ttsCache[cacheKey];

    if (cachedUrl) {
      playAudioElement(cachedUrl, true);
    } else {
      preloadTTS(cleanText, lang, effectiveVoice).then((url) => {
        playAudioElement(url || ttsApiUrl, false);
      });
    }
  };

  const executeSequenceSteps = (
    steps: RepeatSequenceStep[],
    text: string,
    lang: string,
    onEnd?: () => void,
    bypassMute = false,
    cardOverride?: Flashcard | null,
    onStepChange?: (index: number | null) => void
  ) => {
    stopCurrentAudio();
    onStepChange?.(null);

    if (!steps || steps.length === 0) {
      if (onEnd) onEnd();
      return;
    }

    const targetCard = cardOverride !== undefined ? cardOverride : currentCard;
    let stepIdx = 0;

    const runNext = () => {
      if (stepIdx >= steps.length) {
        onStepChange?.(null);
        if (onEnd) onEnd();
        return;
      }

      const currentIdx = stepIdx;
      const step = steps[currentIdx];
      stepIdx++;
      onStepChange?.(currentIdx);

      if (step.type === "speak") {
        let voiceOverride: string | undefined = undefined;
        if (step.voice && step.voice !== "default") {
          if (step.voice === "primary") {
            const langShort = (lang || "de").toLowerCase().split("-")[0].split("_")[0];
            const defaultPrimary = langShort === "de" ? "de_DE-thorsten-medium" : langShort === "ar" ? "ar_JO-kareem-medium" : "en_US-lessac-medium";
            voiceOverride = localStorage.getItem(`settings_primary_piper_model_${langShort}`) || localStorage.getItem("settings_primary_piper_model") || defaultPrimary;
          } else if (step.voice === "secondary") {
            const langShort = (lang || "de").toLowerCase().split("-")[0].split("_")[0];
            voiceOverride = localStorage.getItem(`settings_secondary_piper_model_${langShort}`) || localStorage.getItem("settings_secondary_piper_model") || "google";
          } else {
            voiceOverride = step.voice;
          }
        }

        const textToSpeak = formatTextForArticleMode(text, step.includeArticle, targetCard);

        playPronunciationSingle(textToSpeak, lang, () => {
          runNext();
        }, bypassMute, voiceOverride);
      } else if (step.type === "pause") {
        const delayMs = Math.max(100, Math.round((step.pauseDuration || 1) * 1000));
        repeatAudioTimerRef.current = setTimeout(() => {
          repeatAudioTimerRef.current = null;
          runNext();
        }, delayMs);
      } else if (step.type === "note") {
        playAudioNote(step.noteType || "start");
        repeatAudioTimerRef.current = setTimeout(() => {
          repeatAudioTimerRef.current = null;
          runNext();
        }, 350);
      } else {
        runNext();
      }
    };

    runNext();
  };

  // Voice player helper for automatic & manual flip sequences with customizable repeat sequence & onEnd support
  const playPronunciationWithEnd = (text: string, lang: string, onEnd?: () => void, bypassMute = false, voiceOverride?: string) => {
    stopCurrentAudio();

    // Repetition patterns are strictly exclusive to classic face/back review mode
    if (isRepeatAudioEnabled && method === "classic") {
      executeSequenceSteps(repeatSequence, text, lang, onEnd, bypassMute);
    } else {
      playPronunciationSingle(text, lang, onEnd, bypassMute, voiceOverride);
    }
  };

  const playBrowserSynthesisWithEnd = (text: string, lang: string, onEnd?: () => void) => {
    // Completely disabled to remove the un-advanced browser voice
    if (onEnd) onEnd();
  };

  const [isSecondaryAudioEnabled, setIsSecondaryAudioEnabled] = useState(() => {
    return localStorage.getItem("settings_enable_secondary_audio_review") === "true";
  });

  useEffect(() => {
    const handleSyncSecondaryAudio = () => {
      setIsSecondaryAudioEnabled(localStorage.getItem("settings_enable_secondary_audio_review") === "true");
    };
    window.addEventListener("focus", handleSyncSecondaryAudio);
    window.addEventListener("storage", handleSyncSecondaryAudio);
    return () => {
      window.removeEventListener("focus", handleSyncSecondaryAudio);
      window.removeEventListener("storage", handleSyncSecondaryAudio);
    };
  }, []);

  // Dedicated Single Primary Voice Model Player (EXCLUSIVELY plays the Primary Model once without repetition)
  const playPrimaryPronunciation = (text: string, lang: string, bypassMute = true) => {
    stopCurrentAudio();
    const effectiveLang = detectAndNormalizeLang(text, lang);
    const langShort = effectiveLang.toLowerCase().split("-")[0].split("_")[0];
    const defaultPrimary = langShort === "de" ? "de_DE-thorsten-medium" : langShort === "ar" ? "ar_JO-kareem-medium" : "en_US-lessac-medium";
    let primaryVoice = localStorage.getItem(`settings_primary_piper_model_${langShort}`);
    if (!primaryVoice && langShort === "de") {
      primaryVoice = localStorage.getItem("settings_primary_piper_model");
    }
    if (!primaryVoice) {
      primaryVoice = defaultPrimary;
    }
    if (langShort === "ar" && primaryVoice && (primaryVoice.startsWith("de_") || primaryVoice.includes("thorsten") || primaryVoice.startsWith("en_") || primaryVoice.includes("lessac"))) {
      primaryVoice = "ar_JO-kareem-medium";
    } else if (langShort === "de" && primaryVoice && (primaryVoice.startsWith("ar_") || primaryVoice.includes("kareem"))) {
      primaryVoice = "de_DE-thorsten-medium";
    }
    playPronunciationSingle(text, effectiveLang, undefined, bypassMute, primaryVoice);
  };

  // Dedicated Single Secondary Voice Model Player (EXCLUSIVELY plays the Secondary Model once without repetition)
  const playSecondaryPronunciation = (text: string, lang: string, bypassMute = true) => {
    stopCurrentAudio();
    const effectiveLang = detectAndNormalizeLang(text, lang);
    const langShort = effectiveLang.toLowerCase().split("-")[0].split("_")[0];
    let secondaryVoice = localStorage.getItem(`settings_secondary_piper_model_${langShort}`);
    if (!secondaryVoice && langShort === "de") {
      secondaryVoice = localStorage.getItem("settings_secondary_piper_model");
    }
    if (!secondaryVoice) {
      secondaryVoice = "google";
    }
    if (langShort === "ar" && secondaryVoice && (secondaryVoice.startsWith("de_") || secondaryVoice.includes("thorsten") || secondaryVoice.startsWith("en_") || secondaryVoice.includes("lessac"))) {
      secondaryVoice = "google";
    }
    playPronunciationSingle(text, effectiveLang, undefined, bypassMute, secondaryVoice);
  };

  // General helper for single card pronunciation (plays once directly without repeat sequence)
  const playPronunciation = (text: string, lang: string, bypassMute = false, voiceOverride?: string) => {
    stopCurrentAudio();
    playPronunciationSingle(text, lang, undefined, bypassMute, voiceOverride);
  };

  // Unified Autoplay and Auto-flip state machine loop
  useEffect(() => {
    if (autoPlayTimerRef.current) {
      clearTimeout(autoPlayTimerRef.current);
      autoPlayTimerRef.current = null;
    }

    if (chainMethods && chainIndex !== undefined && !hasStartedStep) return;
    if (!isAutoPlaying || isCompleted || !currentCard || isTransitioning) return;

    // Determine the current face based on autoFlipMode
    const isBackActive = (flipped || autoFlipMode === "back_only") && autoFlipMode !== "front_only";
    const frontSpeech = getFrontSpeechText(currentCard, speakFrontArticle);
    const activeText = isBackActive ? currentCard.backText : frontSpeech;
    const activeLang = isBackActive ? currentCard.backLang : currentCard.frontLang;
    const shouldAutoSpeak = isBackActive ? autoListenBack : autoListenFront;

    const proceedNext = () => {
      if (!isAutoPlayingRef.current) return;
      if (autoFlipMode === "front_only") {
        handleNextCard();
      } else if (autoFlipMode === "back_only") {
        handleNextCard();
      } else {
        // default mode: front -> back -> next card front
        if (!flipped) {
          setFlipped(true);
        } else {
          handleNextCard();
        }
      }
    };

    if (shouldAutoSpeak) {
      // Play audio and handle the completion callback
      playPronunciationWithEnd(activeText, activeLang, () => {
        if (!isAutoPlayingRef.current) return;
        if (autoFlipTrigger === "tts_end") {
          // Flip or advance immediately upon TTS completion
          proceedNext();
        } else {
          // If trigger is based on timer seconds, trigger timer AFTER TTS finishes to make it natural
          autoPlayTimerRef.current = setTimeout(() => {
            if (!isAutoPlayingRef.current) return;
            proceedNext();
          }, autoFlipSeconds * 1000);
        }
      });
    } else {
      // No voice auto-play is configured, so we rely solely on the timer
      const delay = autoFlipTrigger === "seconds" ? autoFlipSeconds : 3;
      autoPlayTimerRef.current = setTimeout(() => {
        if (!isAutoPlayingRef.current) return;
        proceedNext();
      }, delay * 1000);
    }

    return () => {
      if (autoPlayTimerRef.current) {
        clearTimeout(autoPlayTimerRef.current);
      }
    };
  }, [currentIndex, flipped, isAutoPlaying, autoFlipMode, autoFlipTrigger, autoFlipSeconds, autoListenFront, autoListenBack, currentCard, isCompleted, isTransitioning, hasStartedStep, speakFrontArticle]);

  // Unified Manual Mode Audio Playback loop with 200ms debounce delay
  useEffect(() => {
    if (chainMethods && chainIndex !== undefined && !hasStartedStep) return;
    if (isAutoPlaying || !isSoundEnabled || !currentCard || isCompleted) return;
    if (method !== "classic") return;

    const frontSpeech = getFrontSpeechText(currentCard, speakFrontArticle);
    const activeText = flipped ? currentCard.backText : frontSpeech;
    const currentKey = `${currentCard.id}_${activeText ? activeText.trim() : ""}`;

    // Skip if this exact text on this card was already spoken (e.g., played during autoplay or prior action)
    if (lastSpokenKeyRef.current === currentKey) {
      return;
    }

    const timer = setTimeout(() => {
      if (flipped) {
        if (manualListenBack) {
          playPronunciationWithEnd(currentCard.backText, currentCard.backLang);
        }
      } else {
        if (manualListenFront) {
          playPronunciationWithEnd(frontSpeech, currentCard.frontLang);
        }
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [currentIndex, flipped, isAutoPlaying, isSoundEnabled, manualListenFront, manualListenBack, currentCard, isCompleted, method, hasStartedStep, isRepeatAudioEnabled, repeatSequence, speakFrontArticle]);

  // German Article Game Selection
  const [articleResult, setArticleResult] = useState<"correct" | "incorrect" | null>(null);
  const [articleResultCardId, setArticleResultCardId] = useState<string>("");
  const [selectedArticle, setSelectedArticle] = useState<string>("");
  const [isPronouncingCorrect, setIsPronouncingCorrect] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(() => {
    return localStorage.getItem("settings_article_auto_next") === "true";
  });
  const autoAdvanceRef = useRef(autoAdvance);
  useEffect(() => {
    autoAdvanceRef.current = autoAdvance;
  }, [autoAdvance]);

  // Keep tracking time for non-matching sessions too, only when step has started
  useEffect(() => {
    setTime(0);
    if (chainMethods && chainIndex !== undefined && !hasStartedStep) {
      return;
    }
    timerRef.current = setInterval(() => {
      setTime((prev) => prev + 1);
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [sessionCards, hasStartedStep, chainIndex]);

  const [imageCachedVersion, setImageCachedVersion] = useState(0);

  // Preload TTS Audio & Images in a sliding window to ensure instant playback and display without delay
  useEffect(() => {
    if (method === "spoken_challenge") return;
    if (!sessionCards || sessionCards.length === 0) return;

    const preloadCardAssets = async (card: Flashcard) => {
      if (!card) return;
      
      // Preload TTS Audio only when enabled in settings
      if (isAudioPreloadEnabled) {
        // Preload front text
        if (card.frontText) {
          preloadTTS(getFrontSpeechText(card, method === "listen" || method === "challenge" ? true : speakFrontArticle), card.frontLang || "de");
        }
        // Preload back text
        if (card.backText) {
          preloadTTS(card.backText, card.backLang || "ar");
        }
        // Preload plural text if plural mode is enabled
        if (card.isPluralMode && card.pluralText) {
          preloadTTS(card.pluralText, card.pluralLang || "de");
        }
        // Preload article variations if in article mode
        if (method === "article" || card.isArticleMode || card.correctArticle) {
          const articles = ["der", "die", "das"];
          articles.forEach((art) => {
            preloadTTS(`${art} ${card.frontText}`, card.frontLang || "de");
          });
        }
      }

      // Preload front image for instant visual render
      if (card.frontImage) {
        preloadImage(card.frontImage).then(() => {
          setImageCachedVersion((v) => v + 1);
        });
      }
      // Preload back image for instant visual render
      if (card.backImage) {
        preloadImage(card.backImage).then(() => {
          setImageCachedVersion((v) => v + 1);
        });
      }
    };

    // Sliding Window Preloading: Preload current and the next 4 cards
    for (let i = 0; i < 5; i++) {
      const card = sessionCards[currentIndex + i];
      if (card) {
        preloadCardAssets(card);
      }
    }
  }, [currentIndex, sessionCards, method, isAudioPreloadEnabled]);

  // Cleanup playing audio on component unmount
  useEffect(() => {
    return () => {
      stopCurrentAudio();
    };
  }, []);

  // Reset card state immediately when current index, card, method, or starting face changes
  useEffect(() => {
    if (currentCard) {
      if (!isAutoPlaying) {
        if (manualStartFace === "back") {
          setFlipped(true);
        } else {
          setFlipped(false);
        }
      }
    }
    setWriteAnswer("");
    setWriteResult(null);
    setWriteResultCardId("");
    setArticleResult(null);
    setArticleResultCardId("");
    setSelectedArticle("");
    setIsPronouncingCorrect(false);
    setSelectedListenCardId("");
  }, [
    currentIndex,
    currentCard,
    method,
    manualStartFace
  ]);

  // Trigger sound automatically for new cards in other modes with 200ms debounce delay
  useEffect(() => {
    if (method === "spoken_challenge") return;
    if (chainMethods && chainIndex !== undefined && !hasStartedStep) return;
    if (!currentCard || isCompleted || isAutoPlaying) return;

    const targetText = method === "write" && writeQuestionFace === "back" 
      ? currentCard.backText 
      : (method === "listen" ? getFrontSpeechText(currentCard, true) : currentCard.frontText);
    const currentKey = `${currentCard.id}_${method}_${targetText ? targetText.trim() : ""}`;

    if (lastSpokenKeyRef.current === currentKey) {
      return;
    }

    const timer = setTimeout(() => {
      if (method === "listen") {
        if (listenAutoListenPrompt) {
          playPronunciation(getFrontSpeechText(currentCard, true), currentCard.frontLang);
        }
      } else if (method === "article") {
        if (articleAutoListenQuestion) {
          playPronunciation(currentCard.frontText, currentCard.frontLang);
        }
      } else if (method === "write") {
        if (writeAutoListenQuestion) {
          if (writeQuestionFace === "front") {
            const speechText = getFrontSpeechText(currentCard, writeSpeakArticle);
            playPronunciation(speechText, currentCard.frontLang);
          } else {
            playPronunciation(currentCard.backText, currentCard.backLang);
          }
        }
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [
    currentIndex,
    currentCard,
    method,
    writeQuestionFace,
    writeSpeakArticle,
    listenAutoListenPrompt,
    articleAutoListenQuestion,
    writeAutoListenQuestion,
    isCompleted,
    isAutoPlaying,
    hasStartedStep
  ]);

  // Generate 4 multiple choice options for listening review synchronously on every card change
  const listenChoices = React.useMemo(() => {
    if (method !== "listen" || !currentCard) return [];

    // High-quality Fisher-Yates shuffle to guarantee pure randomness and avoid repetition bias
    const shuffleArray = <T,>(array: T[]): T[] => {
      const arr = [...array];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    };

    const pool = sessionCards.length >= 4 ? sessionCards : (cards.length >= 4 ? cards : sessionCards);
    let alternatives = pool.filter(c => c.id !== currentCard.id);

    // If choice type is "image", prioritize alternatives that actually have an image to ensure a rich visual grid
    if (listenChoiceType === "image") {
      const withImage = alternatives.filter(c => !!c.frontImage);
      const withoutImage = alternatives.filter(c => !c.frontImage);
      
      alternatives = [...shuffleArray(withImage), ...shuffleArray(withoutImage)];
    } else {
      alternatives = shuffleArray(alternatives);
    }

    const selectedAlts = alternatives.slice(0, 3);
    return shuffleArray([...selectedAlts, currentCard]);
  }, [currentCard?.id, sessionCards, cards, method, listenChoiceType]);

  // Initialize Visual Squares Grid
  useEffect(() => {
    if (method === "match" && sessionCards.length > 0) {
      setSquaresCards(sessionCards);
      setSpeakingSquareCardId(null);
      setIsSquaresSequentialPlaying(false);
    }
  }, [method, sessionCards]);

  // Click on a square: immediately pronounce the vocabulary item
  const handleSquareClick = (card: Flashcard) => {
    if (isSquaresSequentialPlaying) {
      setIsSquaresSequentialPlaying(false);
    }
    setSpeakingSquareCardId(card.id);
    const speechText = getFrontSpeechText(card, speakFrontArticle);
    const speechLang = card.frontLang || "de";

    if (reviewVoiceTarget === "secondary") {
      playSecondaryPronunciation(speechText, speechLang, true);
    } else {
      playPrimaryPronunciation(speechText, speechLang, true);
    }

    setTimeout(() => {
      setSpeakingSquareCardId((curr) => (curr === card.id ? null : curr));
    }, 1600);
  };

  // Shuffle squares randomly
  const handleShuffleSquares = () => {
    setSquaresCards((prev) => [...prev].sort(() => Math.random() - 0.5));
  };

  // Sequential autoplay for all squares in the grid
  const handleToggleSquaresSequential = () => {
    if (isSquaresSequentialPlaying) {
      setIsSquaresSequentialPlaying(false);
      stopCurrentAudio();
      setSpeakingSquareCardId(null);
      return;
    }

    setIsSquaresSequentialPlaying(true);
    let idx = 0;
    const cardsToPlay = squaresCards.length > 0 ? squaresCards : sessionCards;

    const playStep = () => {
      if (!squaresSeqRef.current || idx >= cardsToPlay.length) {
        setIsSquaresSequentialPlaying(false);
        setSpeakingSquareCardId(null);
        return;
      }
      const c = cardsToPlay[idx];
      setSpeakingSquareCardId(c.id);
      const text = getFrontSpeechText(c, speakFrontArticle);
      const lang = c.frontLang || "de";

      playPronunciationSingle(
        text,
        lang,
        () => {
          if (!squaresSeqRef.current) return;
          setTimeout(() => {
            if (!squaresSeqRef.current) return;
            idx++;
            playStep();
          }, 350);
        },
        true
      );
    };

    playStep();
  };

  // Filtered squares based on search query
  const displayedSquares = React.useMemo(() => {
    const source = squaresCards.length > 0 ? squaresCards : sessionCards;
    if (!squaresSearchQuery.trim()) return source;
    const q = squaresSearchQuery.trim().toLowerCase();
    return source.filter((c) =>
      (c.frontText && c.frontText.toLowerCase().includes(q)) ||
      (c.backText && c.backText.toLowerCase().includes(q)) ||
      (c.correctArticle && c.correctArticle.toLowerCase().includes(q))
    );
  }, [squaresCards, sessionCards, squaresSearchQuery]);

  const formatTimer = (secs: number) => {
    const mins = Math.floor(secs / 60).toString().padStart(2, "0");
    const seconds = (secs % 60).toString().padStart(2, "0");
    return `${mins}:${seconds}`;
  };

  // Smart check for translation answers (fuzzy & synonyms-aware & optional article for German)
  const checkAnswer = (
    userAns: string, 
    correctAns: string, 
    cardArticle?: string, 
    isGerman: boolean = false
  ): boolean => {
    const clean = (s: string) => s.trim().toLowerCase()
      .replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?]/g, "") // remove common punctuations
      .replace(/\s+/g, " "); // collapse double spaces

    const u = clean(userAns);
    if (!u) return false;

    // Check directly
    const c = clean(correctAns);
    if (u === c) return true;

    // Support comma, semicolon, or slash separated multiple synonyms
    const synonyms = correctAns.split(/[,;\/]/).map(syn => syn.trim()).filter(Boolean);
    if (synonyms.some(s => clean(s) === u && clean(s).length > 0)) {
      return true;
    }

    // Special German article handling: accept with or without article (e.g. "saft" or "der saft")
    if (isGerman && writeAllowOptionalArticle) {
      const extractArtAndNoun = (str: string, fallbackArt?: string) => {
        const cleaned = clean(str);
        const m = cleaned.match(/^(der|die|das)\s+(.+)$/i);
        if (m) {
          return { art: m[1].toLowerCase(), noun: m[2].trim() };
        }
        const cleanFallback = fallbackArt ? clean(fallbackArt).replace("die-plural", "die") : "";
        if (["der", "die", "das"].includes(cleanFallback)) {
          return { art: cleanFallback, noun: cleaned };
        }
        return { art: "", noun: cleaned };
      };

      const userParts = extractArtAndNoun(userAns);
      const targets = synonyms.length > 0 ? synonyms : [correctAns];

      for (const syn of targets) {
        const targetParts = extractArtAndNoun(syn, cardArticle);

        // 1. If base nouns match (e.g., user typed "saft" and target noun is "saft"):
        if (targetParts.noun && (u === targetParts.noun || userParts.noun === targetParts.noun)) {
          // If user didn't write an article (e.g. "saft" while target is "der saft")
          if (!userParts.art) {
            return true;
          }
          // If user provided an article and it matches target article
          if (targetParts.art && userParts.art === targetParts.art) {
            return true;
          }
        }

        // 2. If user typed "der saft" and target was "saft" with cardArticle="der"
        if (targetParts.art && targetParts.noun) {
          if (u === `${targetParts.art} ${targetParts.noun}`) {
            return true;
          }
        }
      }
    }

    return false;
  };

  // Classic Card Mode - Know / Didn't Know Handlers
  const handleClassicKnow = (correct: boolean) => {
    if (isTransitioning) return;

    onUpdateStreak(currentCard.id, correct);
    if (correct) {
      setCorrectIds(prev => [...prev, currentCard.id]);
    } else {
      setIncorrectIds(prev => [...prev, currentCard.id]);
    }

    const doAdvance = () => {
      if (currentIndex < sessionCards.length - 1) {
        setCurrentIndex((p) => p + 1);
      } else {
        if (timerRef.current) clearInterval(timerRef.current);
        setIsCompleted(true);
      }
    };

    transitionToNextCard(doAdvance);
  };

  // Writing Mode - Submit Check
  const handleCheckWrite = () => {
    if (!writeAnswer.trim()) return;
    
    // Check target: front text (German) or back text (Arabic)
    const isGermanTarget = method === "listen" || writeTestTarget === "front";
    const correctTarget = isGermanTarget ? currentCard.frontText : currentCard.backText;
    const isCorrect = checkAnswer(
      writeAnswer, 
      correctTarget, 
      isGermanTarget ? currentCard.correctArticle : undefined, 
      isGermanTarget
    );
    
    if (isCorrect) {
      setWriteResult("correct");
      setWriteResultCardId(currentCard.id);
      onUpdateStreak(currentCard.id, true);
      setCorrectIds(prev => [...prev, currentCard.id]);

      // When answering correctly in writing review:
      // Repetition pattern is disabled; pronounce the word with article if found, and strictly only that once.
      const hasGermanArticle = Boolean(
        currentCard.correctArticle || 
        /^(der|die|das)\s+/i.test(currentCard.frontText || "")
      );
      const spokenText = (isGermanTarget || hasGermanArticle)
        ? getFrontSpeechText(currentCard, true)
        : currentCard.backText;
      const spokenLang = (isGermanTarget || hasGermanArticle)
        ? (currentCard.frontLang || "de")
        : (currentCard.backLang || "ar");

      stopCurrentAudio();
      setIsPronouncingCorrect(true);
      playPronunciationSingle(spokenText, spokenLang, () => {
        setIsPronouncingCorrect(false);
        if (autoAdvanceRef.current) {
          setTimeout(() => {
            handleNextCard();
          }, 800);
        }
      }, true);
    } else {
      setWriteResult("incorrect");
      setWriteResultCardId(currentCard.id);
      onUpdateStreak(currentCard.id, false);
      setIncorrectIds(prev => [...prev, currentCard.id]);
      setIsPronouncingCorrect(false);
      stopCurrentAudio();
    }
  };

  // Handle choice selection in listening review
  const handleCheckListenChoice = (card: Flashcard) => {
    if (writeResult !== null && writeResultCardId === currentCard.id) return; // Already checked
    
    setSelectedListenCardId(card.id);
    
    const isCorrect = card.id === currentCard.id;
    if (isCorrect) {
      setWriteResult("correct");
      setWriteResultCardId(currentCard.id);
      onUpdateStreak(currentCard.id, true);
      setCorrectIds(prev => [...prev, currentCard.id]);
    } else {
      setWriteResult("incorrect");
      setWriteResultCardId(currentCard.id);
      onUpdateStreak(currentCard.id, false);
      setIncorrectIds(prev => [...prev, currentCard.id]);
    }

    setIsPronouncingCorrect(true);
    if (listenAutoListenSuccess && isCorrect) {
      playPronunciationSingle(getFrontSpeechText(currentCard, true), currentCard.frontLang || "de", () => {
        setIsPronouncingCorrect(false);
        if (autoAdvanceRef.current) {
          setTimeout(() => {
            handleNextCard();
          }, 1000);
        }
      }, true);
    } else {
      setIsPronouncingCorrect(false);
      if (autoAdvanceRef.current && isCorrect) {
        setTimeout(() => {
          handleNextCard();
        }, 1000);
      }
    }
  };

  // German Article - Option Selected Check
  const handleCheckArticle = (article: "der" | "die" | "das" | "die-plural") => {
    setSelectedArticle(article);
    setArticleResultCardId(currentCard.id);
    const isCorrect = currentCard.correctArticle === article;

    if (isCorrect) {
      setArticleResult("correct");
      onUpdateStreak(currentCard.id, true);
      setCorrectIds(prev => [...prev, currentCard.id]);
    } else {
      setArticleResult("incorrect");
      onUpdateStreak(currentCard.id, false);
      setIncorrectIds(prev => [...prev, currentCard.id]);
    }

    // Always play pronunciation of the CORRECT article and noun combined!
    const correctArt = currentCard.correctArticle || "der";
    const spokenArticle = correctArt === "die-plural" ? "die" : correctArt;
    
    setIsPronouncingCorrect(true);
    if (articleAutoListenSuccess) {
      playPronunciationWithEnd(`${spokenArticle} ${currentCard.frontText}`, currentCard.frontLang || "de", () => {
        setIsPronouncingCorrect(false);
        if (autoAdvanceRef.current) {
          setTimeout(() => {
            handleNextCard();
          }, 800);
        }
      });
    } else {
      setIsPronouncingCorrect(false);
      if (autoAdvanceRef.current) {
        setTimeout(() => {
          handleNextCard();
        }, 800);
      }
    }
  };

  const handleShuffleSessionCards = () => {
    if (sessionCards.length <= 1) return;

    // Trigger visual shuffle state for animation
    setIsShuffling(true);
    setTimeout(() => setIsShuffling(false), 600);

    const shuffled = [...sessionCards];
    const currentId = sessionCards[currentIndex]?.id;

    // Fisher-Yates algorithm for high-quality, non-biased shuffling
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = temp;
    }

    // Force a different card at index 0 if possible, so user gets immediate visual feedback that it shuffled
    if (shuffled.length > 1 && shuffled[0].id === currentId) {
      const swapIndex = shuffled.findIndex((c) => c.id !== currentId);
      if (swapIndex !== -1) {
        const temp = shuffled[0];
        shuffled[0] = shuffled[swapIndex];
        shuffled[swapIndex] = temp;
      }
    }

    setSessionCards(shuffled);
    setCurrentIndex(0);
    const nextFlipped = isAutoPlaying 
      ? (autoFlipMode === "back_only") 
      : (manualStartFace === "back");
    setFlipped(nextFlipped);
  };

  const handleNextCard = () => {
    if (isTransitioning) return;

    // Any card skipped without manual decision (not in correctIds and not in incorrectIds) is counted as incorrect ("لم أعرفها") ONLY for the classic method
    if (method === "classic" && currentCard && !correctIds.includes(currentCard.id) && !incorrectIds.includes(currentCard.id)) {
      onUpdateStreak(currentCard.id, false);
      setIncorrectIds((prev) => [...prev, currentCard.id]);
    }

    const doAdvance = () => {
      if (currentIndex < sessionCards.length - 1) {
        setCurrentIndex((p) => p + 1);
      } else {
        if (timerRef.current) clearInterval(timerRef.current);
        setIsCompleted(true);
      }
    };

    transitionToNextCard(doAdvance);
  };

  const handleToggleAutoPlay = () => {
    setIsAutoPlaying((prev) => {
      const nextVal = !prev;
      if (nextVal) {
        // Autoplay is starting: set correct start face based on autoFlipMode
        if (autoFlipMode === "back_only") {
          setFlipped(true);
        } else {
          setFlipped(false);
        }
      } else {
        // Autoplay stopped: revert to manual start face
        if (manualStartFace === "back") {
          setFlipped(true);
        } else {
          setFlipped(false);
        }
      }
      return nextVal;
    });
  };

  // Restart the review session with only missed cards
  const handleReviewErrorsOnly = () => {
    const errorCards = filteredCards.filter(c => incorrectIds.includes(c.id));
    if (errorCards.length > 0) {
      setSessionCards(errorCards);
      setCurrentIndex(0);
      setCorrectIds([]);
      setIncorrectIds([]);
      setFlipped(false);
      setWriteAnswer("");
      setWriteResult(null);
      setWriteResultCardId("");
      setArticleResult(null);
      setArticleResultCardId("");
      setSelectedArticle("");
      setSelectedListenCardId("");
      setIsCompleted(false);
      setTime(0);
      setIsAutoPlaying(false);
      setHasStartedStep(true);
    }
  };

  // Restart full session
  const handleResetFullSession = () => {
    setSessionCards(filteredCards);
    setCurrentIndex(0);
    setCorrectIds([]);
    setIncorrectIds([]);
    setFlipped(false);
    setWriteAnswer("");
    setWriteResult(null);
    setWriteResultCardId("");
    setArticleResult(null);
    setArticleResultCardId("");
    setSelectedArticle("");
    setSelectedListenCardId("");
    setIsCompleted(false);
    setTime(0);
    setIsAutoPlaying(false);
    setHasStartedStep(true);
    if (method === "match") {
      setSquaresCards(sessionCards);
      setSpeakingSquareCardId(null);
      setIsSquaresSequentialPlaying(false);
    }
  };

  // Add Keyboard listeners for fluent learning
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isCompleted || method === "match" || method === "spoken_challenge" || isReviewChatOpen) return;

      const activeEl = document.activeElement;
      const isTyping = activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA");

      // While typing, completely disable global hotkeys to avoid intercepting inputs, textareas, search boxes, and forms
      if (isTyping) {
        return;
      }

      switch (e.key) {
        case " ": // Space to flip card in classic mode
          if (method === "classic") {
            e.preventDefault();
            setFlipped(prev => !prev);
          }
          break;
        case "Enter": // Enter to submit or next
          e.preventDefault();
          if (method === "write") {
            if (writeResult === "correct") {
              handleNextCard();
            } else {
              handleCheckWrite();
            }
          } else if (method === "listen") {
            if (writeResult !== null) {
              handleNextCard();
            }
          } else if (method === "article") {
            if (articleResult !== null) {
              handleNextCard();
            }
          } else if (method === "classic") {
            if (flipped) {
              handleClassicKnow(true);
            } else {
              setFlipped(true);
            }
          } else if (method === "challenge") {
            if (!challengeRevealed) {
              if (challengeIntervalRef.current) clearInterval(challengeIntervalRef.current);
              setChallengeActive(false);
              setChallengeRevealed(true);
              let textToSpeak = "";
              let langToSpeak = "de";
              if (challengeTarget === "front") {
                textToSpeak = getFrontSpeechText(currentCard, true);
                langToSpeak = currentCard.frontLang || "de";
              } else if (challengeTarget === "back") {
                textToSpeak = currentCard.backText;
                langToSpeak = currentCard.backLang || "de";
              } else if (challengeTarget === "plural") {
                textToSpeak = currentCard.pluralText || "";
                langToSpeak = currentCard.pluralLang || "de";
              }
              if (textToSpeak) {
                playPronunciation(textToSpeak, langToSpeak);
              }
            } else {
              handleClassicKnow(true);
            }
          }
          break;
        case "ArrowLeft": // Left arrow key for negative/prev or next in classic/challenge
          if (method === "challenge") {
            e.preventDefault();
            handleNextCard();
          } else if (method === "classic") {
            e.preventDefault();
            handleNextCard();
          }
          break;
        case "ArrowRight": // Right arrow key for positive/next or prev in classic/challenge
          if (method === "challenge") {
            e.preventDefault();
            handlePrevCard();
          } else if (method === "classic") {
            e.preventDefault();
            handlePrevCard();
          }
          break;
        case "ArrowUp": // Up arrow key to flip card in classic mode
          if (method === "classic") {
            e.preventDefault();
            setFlipped(prev => !prev);
          }
          break;
        case "ArrowDown": // Down arrow key to toggle/open plural in classic mode
          if (method === "classic") {
            e.preventDefault();
            const currentCard = sessionCards[currentIndex];
            if (currentCard && currentCard.isPluralMode && currentCard.pluralText) {
              const nextShow = !classicShowPlural;
              setClassicShowPlural(nextShow);
              if (nextShow) {
                playPronunciation(currentCard.pluralText!, currentCard.pluralLang || "de", true);
              }
            }
          }
          break;
        case "1":
          if (method === "article" && articleResult === null) {
            handleCheckArticle("der");
          }
          break;
        case "2":
          if (method === "article" && articleResult === null) {
            handleCheckArticle("die");
          }
          break;
        case "3":
          if (method === "article" && articleResult === null) {
            handleCheckArticle("das");
          }
          break;
        case "4":
          if (method === "article" && articleResult === null) {
            handleCheckArticle("die-plural");
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [currentIndex, sessionCards, flipped, writeAnswer, writeResult, articleResult, method, isCompleted, classicShowPlural, isTransitioning, isReviewChatOpen]);

  const renderStoryboardMap = (progressIdx: number, showCheck: boolean) => {
    if (!chainMethods || chainIndex === undefined) return null;

    const getMethodIcon = (methodVal: ReviewMethod) => {
      switch (methodVal) {
        case "repetition":
          return <Activity className="w-4 h-4 sm:w-5 sm:h-5" />;
        case "challenge":
          return <Timer className="w-4 h-4 sm:w-5 sm:h-5" />;
        case "write":
          return <Pencil className="w-4 h-4 sm:w-5 sm:h-5" />;
        case "listen":
          return <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />;
        case "article":
          return <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />;
        case "match":
          return <Layers className="w-4 h-4 sm:w-5 sm:h-5" />;
        case "classic":
        default:
          return <Layers className="w-4 h-4 sm:w-5 sm:h-5" />;
      }
    };

    // Determine layout points based on count of methods
    const points = chainMethods.map((_, idx) => {
      if (chainMethods.length === 1) {
        return { x: 50, y: 50 };
      }
      // Responsive wavy path points
      const x = 12 + idx * (76 / (chainMethods.length - 1));
      const y = 45 + (idx % 2 === 0 ? -15 : 15);
      return { x, y };
    });

    // Generate path connecting nodes
    let pathD = "";
    if (points.length > 1) {
      pathD = points.reduce((acc, p, i) => {
        return i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`;
      }, "");
    }

    const currentPinPoint = points[progressIdx] || { x: 50, y: 50 };

    return (
      <div className="w-full bg-blue-50/20 dark:bg-blue-950/10 rounded-3xl p-5 sm:p-6 border border-blue-100/40 dark:border-blue-950/20 flex flex-col gap-4 text-right overflow-hidden">
        <div className="flex items-center justify-between text-xs font-bold text-blue-600/70 dark:text-blue-400/70">
          <span className="flex items-center gap-1.5 text-blue-900 dark:text-blue-100">
            <span>خريطة مسار المراجعة المتسلسلة 🗺️</span>
          </span>
          <span className="text-[#0056f6] font-extrabold bg-blue-50 dark:bg-blue-950/20 px-3 py-1 rounded-full select-none text-[10px] sm:text-xs">
            الخطوة {chainIndex + 1} من {chainMethods.length}
          </span>
        </div>

        {/* Interactive Road Stage Container */}
        <div className="relative w-full h-[140px] select-none mt-2">
          {/* SVG Connectors (Roads) */}
          {points.length > 1 && (
            <svg 
              className="absolute inset-0 w-full h-full" 
              viewBox="0 0 100 100" 
              preserveAspectRatio="none"
              style={{ pointerEvents: "none" }}
            >
              {/* Background Colored Track instead of boring Gray */}
              <path
                d={pathD}
                fill="none"
                stroke="#bfdbfe"
                strokeWidth="8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="stroke-blue-200 dark:stroke-blue-900/60"
              />
              {/* Animated Active Colored Path (drawn as user advances) */}
              <motion.path
                d={pathD}
                fill="none"
                stroke="#0056f6"
                strokeWidth="8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="stroke-[#0056f6] dark:stroke-blue-400"
                initial={{ pathLength: 0 }}
                animate={{
                  pathLength: chainMethods.length > 1 ? progressIdx / (chainMethods.length - 1) : 1
                }}
                transition={{ duration: 1.2, ease: "easeInOut" }}
              />
            </svg>
          )}

          {/* Moving Player Pin Indicator */}
          <motion.div
            className="absolute z-20 pointer-events-none"
            style={{
              left: `${currentPinPoint.x}%`,
              top: `${currentPinPoint.y}%`,
              transform: "translate(-50%, -100%)",
            }}
            animate={{
              left: `${currentPinPoint.x}%`,
              top: `${currentPinPoint.y}%`,
            }}
            transition={{ duration: 1.2, ease: "easeInOut" }}
          >
            {/* Jumping pointer body */}
            <motion.div
              className="relative flex flex-col items-center mb-3"
              animate={{ y: [0, -6, 0] }}
              transition={{ repeat: Infinity, duration: 1.4, ease: "easeInOut" }}
            >
              <div className="bg-[#0056f6] text-white w-9 h-9 sm:w-10 sm:h-10 rounded-full shadow-lg border-2 border-white flex items-center justify-center relative z-10">
                <Sparkles className="w-4 h-4 text-amber-300 fill-amber-300" />
              </div>
              {/* Downward pointing triangle */}
              <div className="w-0 h-0 border-l-[5px] border-l-transparent border-r-[5px] border-r-transparent border-t-[7px] border-t-[#0056f6] -mt-[1px] relative z-10" />
            </motion.div>
          </motion.div>

          {/* Level Node Circles */}
          {chainMethods.map((m, idx) => {
            const isPast = idx < progressIdx;
            const isCurrentNode = idx === progressIdx;
            const isNextNode = idx === progressIdx + 1;
            const label = methodArabicLabels[m];
            const pt = points[idx] || { x: 50, y: 50 };

            return (
              <div
                key={idx}
                className="absolute z-10 flex flex-col items-center"
                style={{
                  left: `${pt.x}%`,
                  top: `${pt.y}%`,
                  transform: "translate(-50%, -50%)",
                }}
              >
                {/* Circle Node Body */}
                <div className="relative">
                  <div className={`w-10 h-10 sm:w-12 sm:h-12 rounded-full flex items-center justify-center font-black transition-all duration-500 shadow-sm border-2 ${
                    isPast
                      ? "bg-emerald-500 border-emerald-500 text-white"
                      : isCurrentNode
                        ? "bg-blue-50 border-[#0056f6] text-[#0056f6] ring-4 ring-blue-500/10 dark:bg-blue-950/20"
                        : isNextNode
                          ? "bg-white border-blue-200 text-blue-500 dark:bg-blue-950/30 dark:border-blue-900"
                          : "bg-blue-50/40 border-blue-100/50 text-blue-300 dark:bg-blue-950/10 dark:border-blue-950/30"
                  }`}>
                    {getMethodIcon(m)}
                  </div>

                  {/* Completed Green Checkmark overlay (Pops with Framer Motion scale) */}
                  <AnimatePresence>
                    {(isPast || (isCurrentNode && showCheck)) && (
                      <motion.div
                        key="check"
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        exit={{ scale: 0 }}
                        transition={{ type: "spring", stiffness: 260, damping: 20 }}
                        className="absolute inset-0 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-md border-2 border-white"
                      >
                        <Check className="w-5 h-5 stroke-[3px]" />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Node Arabic Label at bottom - beautifully spaced with custom pill background */}
                <span className={`absolute top-11 sm:top-13 text-[10px] sm:text-xs font-bold whitespace-nowrap px-2.5 py-0.5 rounded-full transition-all duration-500 border ${
                  isPast
                    ? "text-emerald-700 bg-emerald-50 border-emerald-100 dark:text-emerald-400 dark:bg-emerald-950/20 dark:border-emerald-900/30"
                    : isCurrentNode
                      ? "text-[#0056f6] bg-blue-50 border-blue-100 font-extrabold scale-105 shadow-sm dark:text-blue-400 dark:bg-blue-950/30 dark:border-blue-900/40"
                      : "text-blue-400/60 bg-blue-50/20 border-blue-100/20 dark:text-blue-500/50 dark:bg-blue-950/10 dark:border-blue-900/20"
                }`}>
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const accuracyRate = sessionCards.length > 0 
    ? Math.round((correctIds.length / sessionCards.length) * 100) 
    : 0;

  return (
    <MotionConfig reducedMotion={ultraLightMode ? "always" : "user"}>
      <div className={`fixed top-[var(--app-offset-top,0px)] inset-x-0 z-50 h-[var(--app-height)] max-h-[var(--app-height)] pb-[env(safe-area-inset-bottom)] flex flex-col font-sans select-none transition-colors duration-300 ${ultraLightMode ? "ultra-light-mode" : ""} dark review-night-mode bg-slate-950 text-slate-100`} dir="rtl">
      
      {/* Top Navigation Bar */}
      {isCompleted ? (
        <header className="relative w-full h-14 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 flex items-center justify-between px-4 sm:px-6 z-10 shrink-0 select-none">
          {/* Left: Close Button */}
          <div className="w-16 flex items-center justify-start">
            <button 
              onClick={onClose} 
              aria-label="Close" 
              className="p-1.5 rounded-full text-slate-400 hover:text-slate-200 hover:bg-slate-800 active:scale-95 transition-all cursor-pointer flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          
          {/* Center: Title */}
          <div className="flex-1 flex justify-center">
            <span className="text-xs sm:text-sm font-black text-white">اكتملت المراجعة 🎉</span>
          </div>

          {/* Right: Timer */}
          <div className="w-16 flex items-center justify-end">
            <div className="text-slate-400 font-mono text-xs font-semibold">
              <span>{formatTimer(time)}</span>
            </div>
          </div>
        </header>
      ) : (chainMethods && chainIndex !== undefined && !hasStartedStep) ? (
        <header className="relative w-full h-14 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 flex items-center justify-between px-4 sm:px-6 z-10 shrink-0 select-none">
          {/* Left: Close Button */}
          <div className="w-16 flex items-center justify-start">
            <button 
              onClick={onClose} 
              aria-label="Close" 
              className="p-1.5 rounded-full text-slate-400 hover:text-slate-200 hover:bg-slate-800 active:scale-95 transition-all cursor-pointer flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          
          {/* Center: Title */}
          <div className="flex-1 flex justify-center">
            <span className="text-xs sm:text-sm font-black text-white">خريطة مسار المراجعة المتسلسلة 🗺️</span>
          </div>

          {/* Right: Empty */}
          <div className="w-16" />
        </header>
      ) : (
        <header className="relative w-full h-14 bg-slate-900/90 backdrop-blur-md border-b border-slate-800 flex items-center justify-between px-4 sm:px-6 z-10 shrink-0 select-none">
          {/* Left: Close Button */}
          <div className="w-16 flex items-center justify-start">
            <button 
              onClick={onClose} 
              aria-label="Close" 
              className="p-1.5 rounded-full text-slate-400 hover:text-slate-200 hover:bg-slate-800 active:scale-95 transition-all cursor-pointer flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          
          {/* Center: Card Position Counter in Top Progress Header */}
          <div className="flex-1 flex justify-center items-center">
            {method === "spoken_challenge" ? (
              spokenChallengeContext && spokenChallengeContext.challenges.length > 0 ? (
                <span className="text-xs sm:text-sm font-bold font-mono text-slate-300 select-none tabular-nums" dir="rtl">
                  {`${spokenChallengeContext.currentIndex + 1} / ${spokenChallengeContext.challenges.length}`}
                </span>
              ) : sessionCards.length > 0 ? (
                <span className="text-xs sm:text-sm font-bold font-mono text-slate-300 select-none tabular-nums" dir="rtl">
                  {`${sessionCards.length} بطاقة`}
                </span>
              ) : null
            ) : sessionCards.length > 0 ? (
              <span className="text-xs sm:text-sm font-bold font-mono text-slate-300 select-none" dir="rtl">
                {method === "match" ? `${sessionCards.length} مفردة` : `${currentIndex + 1} / ${sessionCards.length}`}
              </span>
            ) : null}
          </div>

          {/* Right: Timer */}
          <div className="w-16 flex items-center justify-end">
            <div className="text-slate-400 font-mono text-xs font-semibold">
              <span>{formatTimer(time)}</span>
            </div>
          </div>

          {/* Integrated thin progress line at the absolute bottom (acts as border) */}
          {method !== "match" && (
            method === "spoken_challenge"
              ? (spokenChallengeContext && spokenChallengeContext.challenges.length > 0 && (
                <div className="absolute bottom-0 right-0 left-0 h-[2.5px] bg-slate-800/80 overflow-hidden">
                  <motion.div 
                    className="absolute right-0 top-0 h-full bg-emerald-500 rounded-full"
                    initial={{ width: 0 }}
                    animate={{ width: `${((spokenChallengeContext.currentIndex + 1) / spokenChallengeContext.challenges.length) * 100}%` }}
                    transition={{ duration: 0.3, ease: "easeOut" }}
                  />
                </div>
              ))
              : (sessionCards.length > 0 && (
                <div className="absolute bottom-0 right-0 left-0 h-[2.5px] bg-slate-800/80 overflow-hidden">
                  <motion.div 
                    className="absolute right-0 top-0 h-full bg-emerald-500 rounded-full"
                    initial={{ width: 0 }}
                    animate={{ width: `${((currentIndex + 1) / sessionCards.length) * 100}%` }}
                    transition={{ duration: 0.3, ease: "easeOut" }}
                  />
                </div>
              ))
          )}
        </header>
      )}

      {/* Main Container Area */}
      <div className="flex-1 overflow-y-auto bg-surface-bright flex flex-col items-center px-3 sm:px-4 pt-5 pb-3 sm:pt-6 sm:pb-4 md:pt-7 md:pb-5">
        
        <AnimatePresence mode="wait">
          
          {/* COMPLETION SCREEN */}
          {isCompleted ? (
            isFinalChainStep ? (
              <motion.div 
                key="final-chain-completion"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.4, ease: "easeOut" }}
                className="review-results-modal w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-7 shadow-2xl border border-slate-200/90 dark:border-slate-800 flex flex-col items-center gap-5 text-center animate-fade-in"
              >
                {/* Visual Trophy Badge */}
                <div className="relative mt-2">
                  <div className="absolute -inset-2 bg-gradient-to-tr from-amber-400 to-yellow-300 rounded-full opacity-30 blur-md" />
                  <div className="w-18 h-18 rounded-full bg-amber-500 text-white flex items-center justify-center relative z-10 shadow-lg border-2 border-white">
                    <Trophy className="w-10 h-10 animate-bounce" />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">ألف مبروك! لقد أكملت المسار بالكامل 🏆</h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-bold max-w-md mx-auto leading-relaxed">
                    يا لك من بطل! لقد أنهيت جميع مراحل مسار المراجعة المتسلسلة بنجاح تام وبدقة 100%. فخورون بإنجازك الرائع!
                  </p>
                </div>

                {/* Show the fully completed path map with beautiful progress animations */}
                {renderStoryboardMap(finalProgressIdx, finalShowCheck)}

                {/* Bento Stats Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full mt-1">
                  <div className="stat-box-blue bg-blue-50/80 dark:bg-blue-950/40 rounded-2xl p-3 flex flex-col justify-center items-center border border-blue-200/80 dark:border-blue-800/50">
                    <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 uppercase block mb-1">نسبة الدقة</span>
                    <span className="text-2xl sm:text-3xl font-black text-blue-600 dark:text-blue-400">100%</span>
                    <span className="text-[9px] text-blue-600/70 dark:text-blue-300/70 font-bold mt-0.5">إتقان كامل</span>
                  </div>

                  <div className="stat-box-green bg-emerald-50/80 dark:bg-emerald-950/40 rounded-2xl p-3 flex flex-col justify-center items-center border border-emerald-200/80 dark:border-emerald-800/50">
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase block mb-1">الخطوات المكتملة</span>
                    <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">{chainMethods.length} / {chainMethods.length}</span>
                    <span className="text-[9px] text-emerald-600/70 dark:text-emerald-300/70 font-bold mt-0.5">مسار كامل</span>
                  </div>

                  <div className="stat-box-green bg-emerald-50/80 dark:bg-emerald-950/40 rounded-2xl p-3 flex flex-col justify-center items-center border border-emerald-200/80 dark:border-emerald-800/50">
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase block mb-1">إجمالي البطاقات</span>
                    <span className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">{sessionCards.length}</span>
                    <span className="text-[9px] text-emerald-600/70 dark:text-emerald-300/70 font-bold mt-0.5">بطاقة تم إتقانها</span>
                  </div>

                  <div className="stat-box-purple bg-purple-50/80 dark:bg-purple-950/40 rounded-2xl p-3 flex flex-col justify-center items-center border border-purple-200/80 dark:border-purple-800/50">
                    <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300 uppercase block mb-1">الوقت الإجمالي</span>
                    <span className="text-xl sm:text-2xl font-black text-purple-700 dark:text-purple-300 font-mono">{formatTimer(time)}</span>
                    <span className="text-[9px] text-purple-600/70 dark:text-purple-300/70 font-bold mt-0.5">سرعة ممتازة</span>
                  </div>
                </div>

                {/* Closing Button */}
                <div className="w-full border-t border-slate-200/80 dark:border-slate-800 pt-4 mt-2">
                  <button
                    onClick={onClose}
                    className="w-full py-3.5 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
                  >
                    <Check className="w-5 h-5 stroke-[3px]" />
                    <span>إغلاق وإنهاء المراجعة 🌟</span>
                  </button>
                </div>
              </motion.div>
            ) : (
              <motion.div 
                key="completion"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.4, ease: "easeOut" }}
                className="review-results-modal w-full max-w-xl bg-white dark:bg-slate-900 rounded-3xl p-6 sm:p-8 shadow-2xl border border-slate-200/90 dark:border-slate-800 flex flex-col items-center gap-6 text-center animate-fadeIn"
              >
                {/* Header Icon & Title */}
                <div className="flex flex-col items-center gap-2 mt-1">
                  <div className={`w-16 h-16 rounded-full flex items-center justify-center shadow-md ${
                    incorrectIds.length === 0
                      ? "bg-emerald-500/15 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 border border-emerald-500/30"
                      : "bg-amber-500/15 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400 border border-amber-500/30"
                  }`}>
                    {incorrectIds.length === 0 ? (
                      <Award className="w-9 h-9 animate-bounce" />
                    ) : (
                      <RotateCcw className="w-8 h-8" />
                    )}
                  </div>

                  <div className="space-y-1">
                    <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
                      {chainMethods && chainIndex !== undefined
                        ? (incorrectIds.length === 0 ? "أحسنت! أكملت هذه الخطوة بنجاح 🎯" : `انتهت محاولة الخطوة (${chainIndex + 1}) 🎯`)
                        : (incorrectIds.length === 0 ? "أحسنت! اكتملت المراجعة بنجاح 🎉" : "انتهت جلسة المراجعة 📊")}
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-bold max-w-md mx-auto">
                      {chainMethods && chainIndex !== undefined
                        ? (incorrectIds.length === 0 ? "أداء ممتاز! يمكنك المتابعة إلى الخطوة القادمة." : "راجع أخطاءك لتصفيرها والتأهل للمرحلة القادمة.")
                        : `تمت مراجعة ${sessionCards.length} بطاقات بنجاح بدقة ${accuracyRate}%`}
                    </p>
                  </div>
                </div>

                {/* Show Storyboard Roadmap in chain mode */}
                {chainMethods && chainIndex !== undefined && renderStoryboardMap(storyboardProgressIdx, storyboardShowCheck)}

                {/* Prominent Actionable Status Banner (Chain Mode & Alerts) */}
                {chainMethods && chainIndex !== undefined && incorrectIds.length > 0 && (
                  <div className="w-full bg-amber-500/10 dark:bg-amber-950/40 border border-amber-500/30 dark:border-amber-700/60 rounded-2xl p-4 text-right flex items-start gap-3 text-amber-900 dark:text-amber-200">
                    <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="flex-1 text-xs font-bold leading-relaxed">
                      <p className="text-amber-800 dark:text-amber-300 font-black text-sm">مطلوب إنهاء الخطوة بـ 0 أخطاء للمتابعة!</p>
                      <p className="mt-1 text-amber-700 dark:text-amber-400 font-medium">
                        لديك <span className="font-extrabold text-rose-600 dark:text-rose-400">{incorrectIds.length} بطاقات</span> بحاجة لتصحيح. اضغط على زر <strong className="text-amber-900 dark:text-amber-200">"مراجعة الأخطاء فقط"</strong> بالأسفل لتصفيرها والمتابعة.
                      </p>
                    </div>
                  </div>
                )}

                {chainMethods && chainIndex !== undefined && incorrectIds.length === 0 && chainIndex < chainMethods.length - 1 && (
                  <div className="w-full bg-blue-500/10 dark:bg-blue-950/40 border border-blue-500/30 dark:border-blue-700/60 rounded-2xl p-4 text-right flex items-start gap-3 text-blue-900 dark:text-blue-200">
                    <Sparkles className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                    <div className="flex-1 text-xs font-bold leading-relaxed">
                      <p className="text-blue-800 dark:text-blue-300 font-black text-sm">الاستعداد للخطوة التالية بالمسار 🎯</p>
                      <p className="mt-1 text-blue-700 dark:text-blue-400 font-medium">
                        المرحلة القادمة هي <strong className="text-blue-900 dark:text-blue-200 font-bold">"{methodArabicLabels[chainMethods[chainIndex + 1]]}"</strong> ({sessionCards.length} بطاقات). اضغط بالأسفل لبدئها فوراً!
                      </p>
                    </div>
                  </div>
                )}

                {/* Bento Stats Grid - 4 Balanced Clean Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full">
                  {/* Accuracy Rate */}
                  <div className="stat-box-blue bg-blue-50/80 dark:bg-blue-950/40 rounded-2xl p-4 flex flex-col items-center justify-center border border-blue-200/80 dark:border-blue-800/50 relative overflow-hidden">
                    <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 uppercase block mb-1">نسبة الدقة</span>
                    <div className="relative w-16 h-16 flex items-center justify-center my-1">
                      <svg className="w-16 h-16 -rotate-90 overflow-visible" viewBox="0 0 80 80">
                        <circle cx="40" cy="40" r="32" stroke="#1e3a8a" strokeWidth="7" fill="transparent" />
                        <circle 
                          cx="40" 
                          cy="40" 
                          r="32" 
                          stroke="#60a5fa" 
                          strokeWidth="7" 
                          fill="transparent" 
                          strokeDasharray={2 * Math.PI * 32}
                          strokeDashoffset={2 * Math.PI * 32 * (1 - accuracyRate / 100)}
                          strokeLinecap="round"
                        />
                      </svg>
                      <span className="absolute text-base font-black text-blue-700 dark:text-blue-300">{accuracyRate}%</span>
                    </div>
                    <span className="text-[10px] text-blue-600/70 dark:text-blue-300/70 font-bold">معدل الإجابات</span>
                  </div>

                  {/* Correct Answers */}
                  <div className="stat-box-green bg-emerald-50/80 dark:bg-emerald-950/40 rounded-2xl p-4 flex flex-col justify-center items-center border border-emerald-200/80 dark:border-emerald-800/50">
                    <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 uppercase block mb-1">بطاقات صحيحة</span>
                    <span className="text-3xl sm:text-4xl font-black text-emerald-600 dark:text-emerald-400 my-1">{correctIds.length}</span>
                    <span className="text-[10px] text-emerald-600/70 dark:text-emerald-300/70 font-bold">إجابة متقنة</span>
                  </div>

                  {/* Errors */}
                  <div className="stat-box-red bg-rose-50/80 dark:bg-rose-950/40 rounded-2xl p-4 flex flex-col justify-center items-center border border-rose-200/80 dark:border-rose-800/50">
                    <span className="text-[11px] font-bold text-rose-700 dark:text-rose-300 uppercase block mb-1">بحاجة لمراجعة</span>
                    <span className="text-3xl sm:text-4xl font-black text-rose-600 dark:text-rose-400 my-1">{incorrectIds.length}</span>
                    <span className="text-[10px] text-rose-600/70 dark:text-rose-300/70 font-bold">أخطاء للتحسين</span>
                  </div>

                  {/* Time & Total */}
                  <div className="stat-box-purple bg-purple-50/80 dark:bg-purple-950/40 rounded-2xl p-4 flex flex-col justify-center items-center border border-purple-200/80 dark:border-purple-800/50">
                    <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300 uppercase block mb-1">وقت الجلسة</span>
                    <span className="text-xl sm:text-2xl font-black text-purple-700 dark:text-purple-300 font-mono my-2">{formatTimer(time)}</span>
                    <span className="text-[10px] text-purple-600/70 dark:text-purple-300/70 font-bold">إجمالي: {sessionCards.length} بطاقات</span>
                  </div>
                </div>

                {/* Actions Grid */}
                <div className="flex flex-col sm:flex-row gap-3 w-full mt-2 border-t border-slate-200/80 dark:border-slate-800 pt-5">
                  {chainMethods && chainIndex !== undefined && onCompleteChainStep ? (
                    <>
                      {/* If there are errors, they MUST clear them */}
                      {incorrectIds.length > 0 ? (
                        <>
                          <button
                            onClick={handleReviewErrorsOnly}
                            className="flex-1 py-3.5 px-5 bg-amber-600 hover:bg-amber-700 text-white font-extrabold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                          >
                            <RotateCcw className="w-4 h-4 shrink-0" />
                            مراجعة الأخطاء فقط ({incorrectIds.length})
                          </button>
                          <button
                            onClick={handleResetFullSession}
                            className="py-3.5 px-5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm rounded-xl border border-slate-300 dark:border-slate-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <RefreshCw className="w-4 h-4 shrink-0" />
                            إعادة المحاولة كاملة
                          </button>
                        </>
                      ) : (
                        /* Zero errors! Proceed button */
                        <>
                          {chainIndex < chainMethods.length - 1 ? (
                            <button
                              onClick={() => onCompleteChainStep(chainIndex + 1)}
                              className="flex-1 py-3.5 px-6 bg-[#0056f6] hover:bg-blue-700 text-white font-extrabold text-sm rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
                            >
                              <span>الذهاب للخطوة التالية بالمسار 🎯 ({methodArabicLabels[chainMethods[chainIndex + 1]]})</span>
                              <ArrowLeft className="w-4 h-4 shrink-0" />
                            </button>
                          ) : (
                            <button
                              onClick={onClose}
                              className="flex-1 py-3.5 px-6 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
                            >
                              <Check className="w-4 h-4 shrink-0 stroke-[3px]" />
                              <span>تهانينا! إكمال السلسلة بالكامل 🎉</span>
                            </button>
                          )}
                          <button
                            onClick={handleResetFullSession}
                            className="py-3.5 px-5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm rounded-xl border border-slate-300 dark:border-slate-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <RefreshCw className="w-4 h-4 shrink-0" />
                            إعادة المحاولة كاملة
                          </button>
                        </>
                      )}
                    </>
                  ) : (
                    /* Standard review action buttons */
                    <>
                      {/* Practice Mistakes Only */}
                      {incorrectIds.length > 0 && (
                        <button
                          onClick={handleReviewErrorsOnly}
                          className="flex-1 py-3.5 px-5 bg-primary hover:bg-blue-700 text-white font-extrabold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                        >
                          <RotateCcw className="w-4 h-4 shrink-0" />
                          مراجعة الأخطاء فقط ({incorrectIds.length})
                        </button>
                      )}

                      {/* Restart full session */}
                      <button
                        onClick={handleResetFullSession}
                        className="flex-1 py-3.5 px-5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-sm rounded-xl border border-slate-300 dark:border-slate-700 transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className="w-4 h-4 shrink-0" />
                        إعادة المحاولة كاملة
                      </button>

                      {/* Return */}
                      <button
                        onClick={onClose}
                        className="py-3.5 px-6 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 font-bold text-sm rounded-xl transition-all cursor-pointer"
                      >
                        العودة للمجلد
                      </button>
                    </>
                  )}
                </div>
              </motion.div>
            )) : (chainMethods && chainIndex !== undefined && !hasStartedStep) ? (
            /* INTRO STORYBOARD SCREEN */
            <motion.div
              key="storyboard-intro"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.4, ease: "easeOut" }}
              className="w-full max-w-2xl bg-surface-container-lowest rounded-3xl p-6 sm:p-8 shadow-elevation-3 border border-outline-variant/40 flex flex-col items-center gap-6 text-center animate-fade-in"
            >
              <div className="space-y-1">
                <span className="text-[10px] sm:text-xs font-black text-blue-600 bg-blue-50 dark:bg-blue-950/30 px-3.5 py-1.5 rounded-full select-none uppercase tracking-wider">
                  طريق مسارك التعليمي الممتع 🚀
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-slate-800 dark:text-white mt-3">الخطوة القادمة: {methodArabicLabels[chainMethods[chainIndex]]} 🎯</h2>
                <p className="text-xs sm:text-sm text-blue-900/70 dark:text-blue-200/70 font-medium max-w-md mx-auto leading-relaxed mt-1">
                  أنت على وشك بدء مرحلة جديدة ممتعة لترسيخ الكلمات عبر <strong className="text-blue-700 dark:text-blue-400">"{methodArabicLabels[chainMethods[chainIndex]]}"</strong>. استعد للتركيز والتفاعل!
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-3 w-full max-w-sm">
                <button
                  type="button"
                  onClick={() => setHasStartedStep(true)}
                  className="w-full py-3.5 px-6 bg-[#0056f6] hover:bg-blue-700 text-white font-extrabold text-sm rounded-2xl shadow-lg flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98]"
                >
                  <span>ابدأ الخطوة الآن 🚀</span>
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </motion.div>
          ) : (
            /* ACTIVE CARDS & REVIEW INTERFACE */
            <motion.div
              key="active-session-content"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className={`w-full flex flex-col items-center gap-6 sm:gap-7 shrink-0 ${
                method === "match" 
                  ? "max-w-4xl px-1 sm:px-2" 
                  : method === "spoken_challenge"
                    ? "max-w-md"
                    : "max-w-[min(420px,calc(var(--app-height)-250px))]"
              }`}
            >
              {/* Action Bar (Shuffle & Settings & Night Mode & Autoplay & Edit) with expandable distraction-free toggle */}
              {/* Unified Action Bar (Settings & Auto Advance & Audio & Mode Controls & Night Mode) */}
              {currentCard && method !== "match" && method !== "spoken_challenge" && method !== "repetition" && (
                <div className="w-full shrink-0 animate-fadeIn" dir="rtl">
                  <div className="w-full h-12 bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-1 shadow-xs flex items-center justify-center gap-1 sm:gap-1.5 select-none relative overflow-hidden transition-all backdrop-blur-xs">
                    {/* Clean toolbar background without muddy pale tints */}
                    <div className="absolute inset-0 pointer-events-none bg-transparent" />

                    {/* 1. Mode-specific Primary Controls */}
                    {method === "classic" && (
                      <>
                        <button
                          type="button"
                          onClick={handleToggleAutoPlay}
                          title={isAutoPlaying ? "إيقاف التشغيل التلقائي" : "بدء التشغيل التلقائي"}
                          className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center select-none ${
                            isAutoPlaying 
                              ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25" 
                              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent"
                          }`}
                        >
                          {isAutoPlaying ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={handleRepeatClick}
                          onMouseDown={handleRepeatTouchStart}
                          onMouseUp={handleRepeatTouchEnd}
                          onMouseLeave={handleRepeatTouchEnd}
                          onTouchStart={handleRepeatTouchStart}
                          onTouchEnd={handleRepeatTouchEnd}
                          onTouchMove={handleRepeatTouchEnd}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setIsRepeatModalOpen(true);
                          }}
                          title={isRepeatAudioEnabled ? "إيقاف تكرار النطق المخصص (اضغط مطولاً للإعدادات)" : "تفعيل تكرار النطق المخصص (اضغط مطولاً للإعدادات)"}
                          className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center select-none ${
                            isRepeatAudioEnabled
                              ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25"
                              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent"
                          }`}
                        >
                          <Repeat className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    {/* Writing Mode Controls */}
                    {method === "write" && (
                      <>
                        {/* Auto Advance Toggle */}
                        <button
                          type="button"
                          onClick={() => {
                            setAutoAdvance(prev => {
                              const next = !prev;
                              localStorage.setItem("settings_article_auto_next", String(next));
                              return next;
                            });
                          }}
                          title={autoAdvance ? "إيقاف التقليب التلقائي بعد التحقق" : "تفعيل التقليب التلقائي بعد التحقق"}
                          className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center ${
                            autoAdvance 
                              ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25" 
                              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent"
                          }`}
                        >
                          <Timer className="w-4 h-4" />
                        </button>

                        {/* Toggle Front Text / Question Visibility (Writing mode only) */}
                        <button
                          type="button"
                          onClick={() => {
                            setHidePromptText(prev => !prev);
                          }}
                          title={hidePromptText ? "إظهار نص السؤال" : "إخفاء نص السؤال (خاص بالكتابة)"}
                          className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center ${
                            hidePromptText 
                              ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25" 
                              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent"
                          }`}
                        >
                          {hidePromptText ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </>
                    )}

                    {/* Listening Mode Controls */}
                    {method === "listen" && (
                      <>
                        {/* Auto Advance Toggle */}
                        <button
                          type="button"
                          onClick={() => {
                            setAutoAdvance(prev => {
                              const next = !prev;
                              localStorage.setItem("settings_article_auto_next", String(next));
                              return next;
                            });
                          }}
                          title={autoAdvance ? "إيقاف التقليب التلقائي بعد السماع" : "تفعيل التقليب التلقائي بعد السماع والاختيار"}
                          className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center ${
                            autoAdvance 
                              ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25" 
                              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent"
                          }`}
                        >
                          <Timer className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    {/* Article Mode Controls */}
                    {method === "article" && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setAutoAdvance(prev => {
                              const next = !prev;
                              localStorage.setItem("settings_article_auto_next", String(next));
                              return next;
                            });
                          }}
                          className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center ${
                            autoAdvance 
                              ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25" 
                              : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent"
                          }`}
                          title={autoAdvance ? "إيقاف التقليب التلقائي" : "تفعيل التقليب التلقائي بعد السماع"}
                        >
                          <Timer className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    {/* AI Chat / Discussion Tutor Button */}
                    <button
                      type="button"
                      onClick={() => setIsReviewChatOpen(true)}
                      title="مناقشة واستفسار بالذكاء الاصطناعي والمصحح اللغوي"
                      className="h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 cursor-pointer active:scale-95 flex items-center justify-center border border-transparent"
                    >
                      <Bot className="w-4 h-4" />
                    </button>

                    {/* REVIEW SETTINGS BUTTON - ALWAYS VISIBLE IN TOOLBAR */}
                    <button
                      type="button"
                      onClick={() => openReviewSettings(
                        method === "classic" ? "classic" :
                        method === "write" ? "write" :
                        method === "listen" ? "listen" :
                        method === "article" ? "article" :
                        method === "challenge" ? "challenge" :
                        method === "puzzles" ? "puzzles" :
                        method === "match" ? "match" : "classic"
                      )}
                      title={`إعدادات وضع ${methodArabicLabels[method] || "المراجعة"}`}
                      className="h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 cursor-pointer active:scale-95 flex items-center justify-center border border-transparent"
                    >
                      <Sliders className="w-4 h-4" />
                    </button>

                    {/* Sound Mute/Unmute */}
                    <button
                      type="button"
                      onClick={() => setIsSoundEnabled(!isSoundEnabled)}
                      title={isSoundEnabled ? "كتم الصوت العام" : "تشغيل الصوت العام"}
                      className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center ${
                        isSoundEnabled 
                          ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25" 
                          : "text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100/50 dark:hover:bg-slate-800/40 border border-transparent"
                      }`}
                    >
                      {isSoundEnabled ? (
                        <Volume2 className="w-4 h-4" />
                      ) : (
                        <VolumeX className="w-4 h-4" />
                      )}
                    </button>

                    {/* Divider */}
                    <div className="w-px h-5 bg-slate-200 dark:bg-slate-800 mx-0.5 shrink-0" />

                    {/* Expanded Items */}
                    {isToolbarExpanded && (
                      <div className="flex items-center gap-1 sm:gap-1.5 animate-fadeIn">
                        {/* Edit Card */}
                        {onEditCard && (
                          <button
                            type="button"
                            onClick={handleOpenEditCard}
                            title="تعديل البطاقة الحالية"
                            className="h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 cursor-pointer active:scale-95 flex items-center justify-center border border-transparent"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        )}
                        {/* Shuffle Cards */}
                        <button
                          type="button"
                          id="shuffle-btn"
                          onClick={handleShuffleSessionCards}
                          title="خلط البطاقات عشوائياً"
                          className="h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 cursor-pointer active:scale-95 flex items-center justify-center border border-transparent"
                        >
                          <Shuffle className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {/* Expand / Collapse Button (المزيد) */}
                    <button
                      type="button"
                      onClick={() => setIsToolbarExpanded(prev => !prev)}
                      title={isToolbarExpanded ? "إخفاء باقي الأدوات" : "إظهار كافة الأدوات"}
                      className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center ${
                        isToolbarExpanded
                          ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25"
                          : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent"
                      }`}
                    >
                      {isToolbarExpanded ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <MoreHorizontal className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}
              
              {/* 0.0 SPOKEN RECALL & REPETITION CHALLENGE MODE */}
              {method === "spoken_challenge" && (
                <div className="w-full flex flex-col items-center">
                  <SpokenChallengeSessionView
                    cards={sessionCards}
                    folderName={derivedFolder?.name || "مجموعة البطاقات"}
                    onClose={onClose}
                    onUpdateContext={handleUpdateSpokenChallengeContext}
                    onOpenChat={handleOpenSpokenChallengeChat}
                    onFinish={handleSpokenChallengeFinish}
                  />
                </div>
              )}

              {/* 0. REPETITION / WAVEFORM ECHO & SHADOWING MODE */}
              {method === "repetition" && currentCard && (
                <div className="w-full flex flex-col items-center">
                  <RepetitionSessionView
                    card={currentCard}
                    currentIndex={currentIndex}
                    totalCards={sessionCards.length}
                    onNext={handleNextCard}
                    onPrev={handlePrevCard}
                    onKnow={() => handleClassicKnow(true)}
                    onRepeat={() => handleClassicKnow(false)}
                    isSecondaryAudioEnabled={isSecondaryAudioEnabled}
                    reviewVoiceTarget={reviewVoiceTarget}
                    onToggleVoiceTarget={() => setReviewVoiceTarget(prev => prev === "primary" ? "secondary" : "primary")}
                    previousCards={surroundingPrevCards}
                    nextCards={surroundingNextCards}
                    folderInfo={{
                      name: derivedFolder?.name || "مجموعة البطاقات",
                      description: derivedFolder?.description || "",
                      targetLanguage: currentCard.frontLang || derivedFolder?.frontLang || "de",
                      sourceLanguage: currentCard.backLang || derivedFolder?.backLang || "ar"
                    }}
                    onOpenChat={() => setIsReviewChatOpen(true)}
                    onUpdateCard={handleCardUpdateInternal}
                  />
                </div>
              )}

              {/* 1. CLASSIC / 3D FLIP CARD MODE */}
              {method === "classic" && currentCard && (
                <div className="w-full flex flex-col items-center gap-6 sm:gap-7">

                  {/* Stable Deck Container */}
                  <div className="w-full flex items-center justify-center">
                    {/* Active Card - strictly square 1:1, matching toolbar and nav width */}
                    <div className="relative w-full aspect-square select-none overflow-hidden rounded-[26px] shadow-sm">
                      <AnimatePresence initial={false} custom={direction} mode="popLayout">
                        <motion.div
                          key={currentCard.id}
                          custom={direction}
                          variants={{
                            enter: (dir: number) => ({
                              x: dir > 0 ? -300 : 300,
                              rotate: dir > 0 ? -8 : 8,
                              opacity: 0,
                              scale: 0.95,
                            }),
                            center: {
                              x: 0,
                              rotate: 0,
                              opacity: 1,
                              scale: 1,
                              zIndex: 10,
                              transition: {
                                duration: 0.24,
                                ease: [0.16, 1, 0.3, 1], // beautiful organic custom ease
                              }
                            },
                            exit: (dir: number) => ({
                              x: dir > 0 ? 300 : -300,
                              rotate: dir > 0 ? 8 : -8,
                              opacity: 0,
                              scale: 0.95,
                              zIndex: 0,
                              transition: {
                                duration: 0.2,
                                ease: [0.16, 1, 0.3, 1],
                              }
                            })
                          }}
                          initial="enter"
                          animate="center"
                          exit="exit"
                          className="absolute inset-0"
                        >
                          <StudyCard
                            card={currentCard}
                            globalFlipped={flipped}
                            onFlipToggle={() => {
                              if (isTransitioning) return;
                              setFlipped(!flipped);
                            }}
                            hideFront={false}
                            hideBack={false}
                            onPlayPronunciation={(t, l) => {
                              if (reviewVoiceTarget === "secondary") {
                                playSecondaryPronunciation(t, l);
                              } else {
                                playPrimaryPronunciation(t, l);
                              }
                            }}
                            onPlaySecondaryPronunciation={
                              isSecondaryAudioEnabled 
                                ? (t, l) => {
                                    if (reviewVoiceTarget === "secondary") {
                                      playPrimaryPronunciation(t, l);
                                    } else {
                                      playSecondaryPronunciation(t, l);
                                    }
                                  }
                                : undefined
                            }
                            getSafeImageStyle={getSafeImageStyle}
                            onClassicKnow={handleClassicKnow}
                            showPluralOverride={classicShowPlural}
                            isSwipeImageEnabled={isSwipeImageEnabled}
                            swipeSensitivity={swipeSensitivity}
                            reviewVoiceTarget={reviewVoiceTarget}
                            speakFrontArticle={speakFrontArticle}
                            onUpdateCard={handleCardUpdateInternal}
                          />
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </div>

                  {/* Unified Navigation Trackpad & Buttons */}
                  <div className="w-full shrink-0">
                    <UnifiedNavigationTrack
                      currentIndex={currentIndex}
                      totalCards={sessionCards.length}
                      onPrev={handlePrevCard}
                      onNext={handleNextCard}
                    />
                  </div>
                </div>
              )}

              {/* 2. WRITING / DICTATION MODE */}
              {method === "write" && currentCard && (
                <div className="w-full flex flex-col items-center gap-5">
                  {/* Core display card styled strictly square like the Classic StudyCard */}
                  <div
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const t = writeQuestionFace === "front"
                        ? getFrontSpeechText(currentCard, writeSpeakArticle)
                        : currentCard.backText;
                      const l = writeQuestionFace === "front"
                        ? currentCard.frontLang || "de"
                        : currentCard.backLang || "ar";
                      playPronunciation(t, l, true);
                    }}
                    className="relative w-full aspect-square select-none overflow-hidden rounded-[26px] shadow-sm border border-outline-variant/30 bg-surface-container-lowest dark:bg-slate-900 flex flex-col justify-between p-4 sm:p-5"
                  >
                    
                    {/* Edge-to-edge ambient photo background if image exists and is visible */}
                    {Boolean(currentCard.frontImage && (!hideImage || writeResult === "correct")) && (
                      <div className="absolute inset-0 w-full h-full pointer-events-none select-none overflow-hidden">
                        <ImageWithSkeleton
                          src={currentCard.frontImage!}
                          alt="visual illustration"
                          className="w-full h-full object-cover"
                          style={getSafeImageStyle(currentCard.frontImagePosition)}
                          referrerPolicy="no-referrer"
                          loading="eager"
                          fetchPriority="high"
                          onError={(failedUrl) => handleSessionCardImageError(currentCard, failedUrl)}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/30" />
                      </div>
                    )}

                    {/* Top Bar: Floating Audio Button only */}
                    <div
                      data-card-action-zone="true"
                      className="w-full flex items-center justify-start relative z-30 select-none pointer-events-auto"
                    >
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onPointerDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          const t = writeQuestionFace === "front" 
                            ? getFrontSpeechText(currentCard, writeSpeakArticle) 
                            : currentCard.backText;
                          const l = writeQuestionFace === "front" 
                            ? currentCard.frontLang || "de" 
                            : currentCard.backLang || "ar";
                          playPronunciation(t, l, true);
                        }}
                        className={`group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl transition-colors cursor-pointer flex items-center justify-center shadow-sm ${
                          Boolean(currentCard.frontImage && (!hideImage || (writeResult === "correct" && writeResultCardId === currentCard.id)))
                            ? "bg-black/40 hover:bg-black/65 active:bg-black/75 backdrop-blur-md border border-white/25 text-white"
                            : "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 active:brightness-90"
                        }`}
                        title="استمع للكلمة"
                      >
                        <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                      </button>
                    </div>

                    {/* Center / Prompt Text Content with beautiful typography */}
                    <div className="relative z-20 flex-1 flex flex-col items-center justify-center text-center px-2 py-4 pointer-events-auto">
                      {(() => {
                        const writeArticleDot = getCardArticleDotInfo(currentCard);
                        const isCardAnswered = writeResult !== null && writeResultCardId === currentCard.id;
                        const isPromptHidden = hidePromptText && !revealPromptTemp && !(writeShowWordOnCheck && isCardAnswered);
                        return (
                          <div className="flex flex-col items-center gap-2">
                            {isPromptHidden ? (
                              <div
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRevealPromptTemp(true);
                                }}
                                className="relative inline-flex items-center justify-center cursor-pointer select-none group py-2 px-4 rounded-xl transition-all active:scale-95"
                                title="انقر للكشف"
                              >
                                <h2 className={`text-2xl sm:text-3xl font-black filter blur-lg opacity-25 select-none pointer-events-none ${
                                  Boolean(currentCard.frontImage && !hideImage) ? "text-white drop-shadow-md" : "text-on-surface"
                                }`} dir={writeQuestionFace === "back" ? "rtl" : "ltr"}>
                                  {writeQuestionFace === "back" ? currentCard.backText : currentCard.frontText}
                                </h2>
                                <EyeOff className={`absolute w-5 h-5 ${
                                  Boolean(currentCard.frontImage && !hideImage) ? "text-white/80 group-hover:text-white" : "text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300"
                                } transition-colors`} />
                              </div>
                            ) : (
                              <div className="relative inline-flex items-center justify-center gap-2.5" dir="ltr">
                                {writeArticleDot && (
                                  <span
                                    className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full shrink-0 ${writeArticleDot.dotClass}`}
                                    title={writeArticleDot.label}
                                  />
                                )}
                                <h2 className={`text-2xl sm:text-3xl font-black animate-scaleUp ${
                                  Boolean(currentCard.frontImage && !hideImage) ? "text-white drop-shadow-md" : "text-on-surface"
                                }`} dir={writeQuestionFace === "back" ? "rtl" : "ltr"}>
                                  {writeQuestionFace === "back" ? currentCard.backText : currentCard.frontText}
                                </h2>
                                {hidePromptText && !isPromptHidden && !(writeShowWordOnCheck && isCardAnswered) && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setRevealPromptTemp(false);
                                    }}
                                    className={`p-1 rounded-lg opacity-60 hover:opacity-100 cursor-pointer transition-opacity ${
                                      Boolean(currentCard.frontImage && !hideImage) ? "text-white" : "text-slate-500"
                                    }`}
                                    title="إخفاء مجدداً"
                                  >
                                    <EyeOff className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Bottom visual anchor spacer */}
                    <div className="w-full flex items-center justify-center relative z-20 pointer-events-none select-none h-2" />
                  </div>

                  {/* Input and Actions form */}
                  <div className="w-full flex flex-col gap-3">
                    {(() => {
                      const isWriteAnswered = writeResult !== null && writeResultCardId === currentCard.id;
                      const isWriteCorrect = writeResult === "correct" && writeResultCardId === currentCard.id;
                      const isWriteIncorrect = writeResult === "incorrect" && writeResultCardId === currentCard.id;
                      return (
                        <>
                          <input
                            ref={writeInputRef}
                            type="text"
                            dir={writeTestTarget === "back" ? "rtl" : "ltr"}
                            value={writeAnswer}
                            disabled={isWriteCorrect}
                            onChange={(e) => {
                              setWriteAnswer(e.target.value);
                              if (isWriteIncorrect) {
                                setWriteResult(null);
                                setWriteResultCardId("");
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.stopPropagation();
                                if (isWriteCorrect) {
                                  handleNextCard();
                                } else {
                                  handleCheckWrite();
                                }
                              }
                            }}
                            placeholder={
                              writeTestTarget === "front"
                                ? "اكتب الكلمة الألمانية المقابلة..."
                                : "اكتب الترجمة العربية المطلوبة..."
                            }
                            className={`w-full h-14 sm:h-15 bg-white dark:bg-slate-900 border-2 rounded-2xl text-center font-bold text-base sm:text-lg text-on-surface focus:outline-none focus:ring-4 focus:ring-primary/10 shadow-xs transition-all duration-200 px-4 ${
                              isWriteCorrect
                                ? "border-emerald-500 bg-emerald-50/20 text-emerald-700 dark:text-emerald-300"
                                : isWriteIncorrect
                                ? "border-rose-500 bg-rose-50/20 text-rose-700 dark:text-rose-300"
                                : "border-slate-200 dark:border-slate-700 hover:border-slate-300 focus:border-primary"
                            }`}
                          />

                          {/* Verification Button: Checkmark on Correct, X mark on Incorrect, Check text when idle */}
                          <div className="w-full">
                            {isWriteCorrect ? (
                              <button
                                type="button"
                                onClick={handleNextCard}
                                className="w-full h-14 sm:h-15 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white shadow-sm flex items-center justify-center transition-all cursor-pointer animate-scaleUp active:scale-[0.99]"
                                title="إجابة صحيحة (التالي)"
                              >
                                <Check className="w-7 h-7 stroke-[3]" />
                              </button>
                            ) : isWriteIncorrect ? (
                              <button
                                type="button"
                                onClick={handleCheckWrite}
                                className="w-full h-14 sm:h-15 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white shadow-sm flex items-center justify-center transition-all cursor-pointer animate-scaleUp active:scale-[0.99]"
                                title="إجابة خاطئة (تحقق مجدداً)"
                              >
                                <X className="w-7 h-7 stroke-[3]" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={handleCheckWrite}
                                disabled={!writeAnswer.trim()}
                                className={`w-full h-14 sm:h-15 rounded-2xl font-black text-base sm:text-lg flex items-center justify-center gap-2 transition-all cursor-pointer ${
                                  !writeAnswer.trim()
                                    ? "bg-slate-100 dark:bg-slate-800 text-slate-400 border border-slate-200 dark:border-slate-700 cursor-not-allowed opacity-50"
                                    : "bg-primary text-white hover:opacity-95 shadow-sm active:scale-[0.99]"
                                }`}
                              >
                                <span>التحقق</span>
                              </button>
                            )}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
              )}

              {/* 2.5 LISTENING MODE (نمط الاستماع التفاعلي النظيف) */}
              {method === "listen" && currentCard && (
                <div className="w-full flex flex-col items-center gap-5">
                  {/* Master 1:1 Square Card containing 4 quadrants directly without external margins */}
                  <div
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      playPronunciationSingle(getFrontSpeechText(currentCard, true), currentCard.frontLang || "de", undefined, true);
                    }}
                    className="relative w-full aspect-square select-none overflow-hidden rounded-[26px] shadow-sm border border-outline-variant/30 bg-surface-container-lowest dark:bg-slate-900"
                  >
                    
                    {/* 2x2 Quadrants Grid */}
                    <div className="w-full h-full grid grid-cols-2 grid-rows-2 divide-x divide-y divide-slate-200/80 dark:divide-slate-800/80">
                      {listenChoices.map((choice, idx) => {
                        const isAnswered = writeResult !== null && writeResultCardId === currentCard.id;
                        const isSelected = isAnswered && selectedListenCardId === choice.id;
                        const isCorrect = choice.id === currentCard.id;

                        // Furthest outer corners away from the center audio button:
                        // idx 0 (top-left) -> top-2.5 left-2.5
                        // idx 1 (top-right) -> top-2.5 right-2.5
                        // idx 2 (bottom-left) -> bottom-2.5 left-2.5
                        // idx 3 (bottom-right) -> bottom-2.5 right-2.5
                        const outerCornerPos =
                          idx === 0
                            ? "top-2.5 left-2.5"
                            : idx === 1
                            ? "top-2.5 right-2.5"
                            : idx === 2
                            ? "bottom-2.5 left-2.5"
                            : "bottom-2.5 right-2.5";

                        return (
                          <button
                            key={choice.id || idx}
                            type="button"
                            disabled={isAnswered}
                            onClick={() => handleCheckListenChoice(choice)}
                            className={`relative w-full h-full overflow-hidden transition-all duration-200 flex items-center justify-center select-none cursor-pointer group text-center ${
                              isAnswered
                                ? isCorrect
                                  ? "bg-emerald-500/15 dark:bg-emerald-500/25 ring-4 ring-inset ring-emerald-500 z-10"
                                  : isSelected
                                  ? "bg-rose-500/20 dark:bg-rose-500/30 ring-4 ring-inset ring-rose-500 z-10"
                                  : "opacity-35 grayscale-[50%] pointer-events-none"
                                : "hover:bg-slate-50 dark:hover:bg-slate-800/60 active:scale-[0.98] bg-white dark:bg-slate-900"
                            }`}
                          >
                            {listenChoiceType === "image" ? (
                              choice.frontImage ? (
                                <div className="relative w-full h-full">
                                  <ImageWithSkeleton
                                    src={imageCache[choice.frontImage] || choice.frontImage}
                                    alt="Illustration"
                                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                    style={getSafeImageStyle(choice.frontImagePosition)}
                                    referrerPolicy="no-referrer"
                                    loading="eager"
                                    fetchPriority="low"
                                    onError={() => handleSessionCardImageError(choice, choice.frontImage!)}
                                  />
                                </div>
                              ) : (
                                <div className="w-full h-full flex flex-col items-center justify-center p-3 text-center bg-slate-50 dark:bg-slate-850">
                                  <span className="material-symbols-outlined text-2xl text-slate-300 dark:text-slate-600 mb-1">image_not_supported</span>
                                  <span className="text-xs sm:text-sm font-extrabold leading-tight text-slate-700 dark:text-slate-200" dir="ltr">
                                    {choice.frontText}
                                  </span>
                                </div>
                              )
                            ) : listenChoiceType === "back" ? (
                              <div className="w-full h-full flex items-center justify-center p-3 sm:p-4 text-center bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 transition-colors">
                                <span className="text-sm sm:text-base font-extrabold text-slate-800 dark:text-slate-100 leading-relaxed" dir="rtl">
                                  {choice.backText}
                                </span>
                              </div>
                            ) : (
                              <div className="w-full h-full flex items-center justify-center p-3 sm:p-4 text-center bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 transition-colors">
                                <span className="text-base sm:text-lg font-black text-slate-800 dark:text-slate-100 leading-relaxed" dir="ltr">
                                  {choice.frontText}
                                </span>
                              </div>
                            )}

                            {/* Status corner badge when answered - exact original shape and size */}
                            {isAnswered && isCorrect && (
                              <div className={`absolute ${outerCornerPos} bg-emerald-500 text-white rounded-full p-1 shadow-md z-20 animate-scaleUp`}>
                                <Check className="w-4 h-4 stroke-[3]" />
                              </div>
                            )}
                            {isAnswered && isSelected && !isCorrect && (
                              <div className={`absolute ${outerCornerPos} bg-rose-500 text-white rounded-full p-1 shadow-md z-20 animate-scaleUp`}>
                                <X className="w-4 h-4 stroke-[3]" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Centered Floating Audio Button on top of the 4 quadrants (Frosted glass / شفاف بلور) */}
                    <div
                      data-card-action-zone="true"
                      onPointerDown={(e) => e.stopPropagation()}
                      onMouseDown={(e) => e.stopPropagation()}
                      onTouchStart={(e) => e.stopPropagation()}
                      className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-auto"
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          playPronunciationSingle(getFrontSpeechText(currentCard, true), currentCard.frontLang || "de", undefined, true);
                        }}
                        className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white/45 dark:bg-slate-900/45 backdrop-blur-xl border border-white/60 dark:border-white/20 text-slate-800 dark:text-white shadow-xl shadow-black/15 flex items-center justify-center hover:bg-white/60 dark:hover:bg-slate-900/60 active:brightness-90 transition-colors cursor-pointer group ring-1 ring-black/5 dark:ring-white/10"
                        title="استمع للكلمة مع الأداة"
                      >
                        <Volume2 className="w-6 h-6 sm:w-7 sm:h-7 pointer-events-none group-hover:scale-110 group-active:scale-95 transition-transform drop-shadow-xs" />
                      </button>
                    </div>
                  </div>

                  {/* Verification / Result Action Bar: identical to writing mode */}
                  <div className="w-full">
                    {writeResult === "correct" && writeResultCardId === currentCard.id ? (
                      <button
                        type="button"
                        onClick={handleNextCard}
                        className="w-full h-14 sm:h-15 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white shadow-sm flex items-center justify-center transition-all cursor-pointer animate-scaleUp active:scale-[0.99]"
                        title="إجابة صحيحة (التالي)"
                      >
                        <Check className="w-7 h-7 stroke-[3]" />
                      </button>
                    ) : writeResult === "incorrect" && writeResultCardId === currentCard.id ? (
                      <button
                        type="button"
                        onClick={handleNextCard}
                        className="w-full h-14 sm:h-15 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white shadow-sm flex items-center justify-center transition-all cursor-pointer animate-scaleUp active:scale-[0.99]"
                        title="إجابة خاطئة (التالي)"
                      >
                        <X className="w-7 h-7 stroke-[3]" />
                      </button>
                    ) : (
                      <div className="w-full h-14 sm:h-15 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm font-bold select-none">
                        <span>اختر المربع المطابق لما تسمعه</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 3. GERMAN ARTICLE MODE (der/die/das check) */}
              {method === "article" && currentCard && (
                <div className="w-full flex flex-col items-center gap-5">
                  {/* Core Card */}
                  <div
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      playPronunciation(currentCard.frontText, currentCard.frontLang || "de", true);
                    }}
                    className="relative w-full aspect-[4/3] sm:aspect-square max-h-[min(380px,calc(var(--app-height)-300px))] min-h-[220px] rounded-[26px] overflow-hidden shadow-sm border border-outline-variant/30 select-none bg-surface-container-lowest dark:bg-slate-900 flex flex-col justify-between p-4 sm:p-5"
                  >
                    {/* Edge-to-edge photo background if image exists */}
                    {currentCard.frontImage && (
                      <div className="absolute inset-0 w-full h-full pointer-events-none select-none overflow-hidden">
                        <ImageWithSkeleton
                          src={currentCard.frontImage}
                          alt="Word illustration"
                          className="absolute inset-0 w-full h-full object-cover"
                          style={getSafeImageStyle(currentCard.frontImagePosition)}
                          referrerPolicy="no-referrer"
                          loading="eager"
                          fetchPriority="high"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/30" />
                      </div>
                    )}

                    {/* Top Bar: Floating Audio Button only */}
                    <div
                      data-card-action-zone="true"
                      className="w-full flex items-center justify-start relative z-30 select-none pointer-events-auto"
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onMouseDown={(e) => e.stopPropagation()}
                        onTouchStart={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          playPronunciation(currentCard.frontText, currentCard.frontLang || "de", true);
                        }}
                        className={`group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl transition-colors cursor-pointer flex items-center justify-center shadow-sm ${
                          currentCard.frontImage
                            ? "bg-black/40 hover:bg-black/65 active:bg-black/75 backdrop-blur-md border border-white/25 text-white"
                            : "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-750 active:brightness-90"
                        }`}
                        title="استمع لنطق الكلمة فقط بدون أداة التعريف"
                      >
                        <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                      </button>
                    </div>

                    {/* Center: Word with Article Dot (neutral gray initially, revealed in color on answer) */}
                    {(() => {
                      const isArticleAnswered = articleResult !== null && articleResultCardId === currentCard.id;
                      const articleDot = getCardArticleDotInfo(currentCard);
                      return (
                        <div className="relative z-20 flex-1 flex flex-col items-center justify-center text-center px-2 py-4 pointer-events-auto">
                          <div className="relative inline-flex items-center justify-center gap-3" dir="ltr">
                            {isArticleAnswered && articleDot ? (
                              <span
                                className={`w-4 h-4 rounded-full shrink-0 ${articleDot.dotClass} animate-scaleUp transition-all duration-200 self-center translate-y-[1px]`}
                                title={articleDot.label}
                              />
                            ) : (
                              <span
                                className="w-4 h-4 rounded-full shrink-0 bg-slate-300 dark:bg-slate-600 ring-2 ring-white/30 dark:ring-slate-700/50 transition-all duration-200 self-center translate-y-[1px]"
                                title="أداة التعريف"
                              />
                            )}
                            <h2 className={`text-2xl sm:text-3xl font-black tracking-tight leading-none flex items-center ${
                              currentCard.frontImage ? "text-white drop-shadow-md" : "text-on-surface"
                            }`} dir="ltr">
                              {currentCard.frontText}
                            </h2>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Bottom visual spacer */}
                    <div className="w-full h-2 relative z-20 pointer-events-none select-none" />
                  </div>
 
                  {/* Clean tactile article choices: pure article name, established colors, zero sub-labels */}
                  <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {([
                      { value: "der", label: "der", dotColor: "bg-blue-500", borderIdle: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 hover:border-blue-500" },
                      { value: "die", label: "die", dotColor: "bg-rose-500", borderIdle: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 hover:border-rose-500" },
                      { value: "das", label: "das", dotColor: "bg-emerald-500", borderIdle: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 hover:border-emerald-500" },
                      { value: "die-plural", label: "die", dotColor: "bg-amber-400", borderIdle: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 hover:border-amber-500" }
                    ] as const).map((opt) => {
                      const art = opt.value;
                      const isSelected = selectedArticle === art;
                      const isCorrect = currentCard.correctArticle === art;
                      const isAnswered = articleResult !== null && articleResultCardId === currentCard.id;

                      let btnStyle: string = opt.borderIdle;
                      if (isAnswered) {
                        if (isCorrect) {
                          // الصحيحة هي التي تبقى بدون تخفيف
                          btnStyle = "border-emerald-500 bg-emerald-500 text-white shadow-md opacity-100 ring-2 ring-emerald-500/20 z-10 scale-[1.01]";
                        } else if (isSelected) {
                          // الإجابة الخطأ تخف بنسبة أقل
                          btnStyle = "border-rose-500 bg-rose-500 text-white shadow-sm opacity-70";
                        } else {
                          // يخف كل الأدوات بالنسبة الموجودة حالياً
                          btnStyle = "opacity-20 border-slate-200 dark:border-slate-800 bg-transparent text-slate-400 dark:text-slate-600 pointer-events-none";
                        }
                      }

                      return (
                        <button
                          key={art}
                          type="button"
                          onClick={() => handleCheckArticle(art)}
                          disabled={isAnswered}
                          className={`h-14 sm:h-15 rounded-2xl border-2 font-black text-xl sm:text-2xl transition-all flex items-center justify-center gap-2.5 cursor-pointer active:scale-98 select-none ${btnStyle}`}
                        >
                          <span className={`w-3 h-3 rounded-full ${opt.dotColor} shrink-0 self-center translate-y-[1px] shadow-2xs`} />
                          <span className="leading-none flex items-center" dir="ltr">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Verification / Result Action Bar: identical to writing and listening modes */}
                  <div className="w-full">
                    {articleResult === "correct" && articleResultCardId === currentCard.id ? (
                      <button
                        type="button"
                        onClick={handleNextCard}
                        className="w-full h-14 sm:h-15 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white shadow-sm flex items-center justify-center transition-all cursor-pointer animate-scaleUp active:scale-[0.99]"
                        title="إجابة صحيحة (التالي)"
                      >
                        <Check className="w-7 h-7 stroke-[3]" />
                      </button>
                    ) : articleResult === "incorrect" && articleResultCardId === currentCard.id ? (
                      <button
                        type="button"
                        onClick={handleNextCard}
                        className="w-full h-14 sm:h-15 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white shadow-sm flex items-center justify-center transition-all cursor-pointer animate-scaleUp active:scale-[0.99]"
                        title="إجابة خاطئة (التالي)"
                      >
                        <X className="w-7 h-7 stroke-[3]" />
                      </button>
                    ) : (
                      <div className="w-full h-14 sm:h-15 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/80 flex items-center justify-center text-slate-400 dark:text-slate-500 text-sm font-bold select-none">
                        <span>اختر أداة التعريف المناسبة للكلمة</span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 4. SQUARES MODE / وضع المربعات */}
              {method === "match" && (
                <div className="w-full flex flex-col items-center gap-5 animate-fadeIn">
                  {/* Unified 48px Compact Toolbar (Matches Classic / Write / Spoken Challenge) */}
                  <div className="w-full max-w-md mx-auto flex flex-col items-center gap-2.5 shrink-0" dir="rtl">
                    <div className="w-full h-12 bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-1 shadow-xs flex items-center justify-center gap-1 sm:gap-1.5 select-none backdrop-blur-xs">
                      {/* Play / Stop Sequential */}
                      <button
                        type="button"
                        onClick={handleToggleSquaresSequential}
                        title={isSquaresSequentialPlaying ? "إيقاف الاستماع المتتابع" : "استماع متتابع لكل المربعات"}
                        className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center ${
                          isSquaresSequentialPlaying
                            ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25"
                            : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent"
                        }`}
                      >
                        {isSquaresSequentialPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      </button>

                      {/* Shuffle */}
                      <button
                        type="button"
                        onClick={handleShuffleSquares}
                        title="خلط ترتيب المربعات"
                        className="h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 cursor-pointer active:scale-95 flex items-center justify-center border border-transparent"
                      >
                        <Shuffle className="w-4 h-4" />
                      </button>

                      {/* Toggle Search */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsSquaresSearchOpen((prev) => {
                            if (prev) setSquaresSearchQuery("");
                            return !prev;
                          });
                        }}
                        title="بحث في المربعات"
                        className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center ${
                          isSquaresSearchOpen || squaresSearchQuery
                            ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25"
                            : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 border border-transparent"
                        }`}
                      >
                        <Search className="w-4 h-4" />
                      </button>

                      {/* Settings */}
                      <button
                        type="button"
                        onClick={() => openReviewSettings("match")}
                        title="إعدادات وضع المربعات"
                        className="h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/60 cursor-pointer active:scale-95 flex items-center justify-center border border-transparent"
                      >
                        <Sliders className="w-4 h-4" />
                      </button>

                      {/* Sound Mute / Unmute */}
                      <button
                        type="button"
                        onClick={() => setIsSoundEnabled(!isSoundEnabled)}
                        title={isSoundEnabled ? "كتم الصوت العام" : "تشغيل الصوت العام"}
                        className={`h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-lg transition-all duration-150 cursor-pointer active:scale-95 flex items-center justify-center ${
                          isSoundEnabled
                            ? "bg-sky-500/[0.08] dark:bg-sky-400/[0.12] text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-400/25"
                            : "text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 hover:bg-slate-100/50 dark:hover:bg-slate-800/40 border border-transparent"
                        }`}
                      >
                        {isSoundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                      </button>

                      <div className="w-px h-5 bg-slate-200 dark:bg-slate-800 mx-0.5 shrink-0" />

                      {/* Complete Session */}
                      <button
                        type="button"
                        onClick={() => setIsCompleted(true)}
                        title="إنهاء المراجعة"
                        className="h-9.5 px-3 sm:h-10 rounded-lg text-xs font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95"
                      >
                        <Check className="w-4 h-4 stroke-[2.5]" />
                        <span>إكمال</span>
                      </button>
                    </div>

                    {/* Optional Search Input (Revealed only when toggled) */}
                    {(isSquaresSearchOpen || squaresSearchQuery) && (
                      <div className="w-full relative">
                        <input
                          type="text"
                          autoFocus
                          placeholder="ابحث في المفردات..."
                          value={squaresSearchQuery}
                          onChange={(e) => setSquaresSearchQuery(e.target.value)}
                          className="w-full h-10 text-xs font-semibold px-3.5 pr-9 pl-8 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-primary shadow-xs"
                        />
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        {squaresSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setSquaresSearchQuery("")}
                            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-white p-0.5 rounded cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Clean Squares Grid — Direct Cards without Cluttered Corner Chips or Nested Containers */}
                  <div className="w-full grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
                    {displayedSquares.map((c) => {
                      const isSpeaking = speakingSquareCardId === c.id;
                      const sanitized = sanitizeCardArticleAndSentence(c);
                      const articleDot = getCardArticleDotInfo(c);
                      const hasImage = Boolean(c.frontImage || c.backImage);
                      const imageSrc = c.frontImage || c.backImage;
                      const imagePos = c.frontImage ? c.frontImagePosition : c.backImagePosition;

                      const displayArticle = sanitized.correctArticle === "die-plural" ? "die" : sanitized.correctArticle;
                      const displayWord = displayArticle ? `${displayArticle} ${sanitized.frontText}` : sanitized.frontText;

                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSquareClick(c)}
                          className={`group relative aspect-square rounded-[22px] overflow-hidden border transition-all duration-150 cursor-pointer select-none text-center flex flex-col justify-end ${
                            hasImage
                              ? "bg-slate-900"
                              : "bg-white dark:bg-slate-900"
                          } ${
                            isSpeaking
                              ? "border-primary ring-2 ring-primary/40 shadow-md scale-[1.02] z-10"
                              : "border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 active:scale-[0.98] shadow-xs"
                          }`}
                          title={c.frontText}
                        >
                          {hasImage ? (
                            <>
                              <ImageWithSkeleton
                                src={imageSrc!}
                                alt={c.frontText}
                                className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                                style={getSafeImageStyle(imagePos)}
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                onError={(failedUrl) => handleSessionCardImageError(c, failedUrl)}
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent pointer-events-none" />
                              <div className="relative z-10 w-full px-3 pb-3 pt-8 flex flex-col items-center gap-0.5 pointer-events-none">
                                <div className="flex items-center justify-center gap-1.5 max-w-full" dir="ltr">
                                  {articleDot && (
                                    <span className={`w-2 h-2 rounded-full shrink-0 ${articleDot.dotClass}`} />
                                  )}
                                  <span className="font-black text-sm sm:text-base text-white drop-shadow-sm truncate">
                                    {displayWord}
                                  </span>
                                </div>
                                {c.backText && (
                                  <span className="text-[11px] font-medium text-white/75 truncate max-w-full" dir="rtl">
                                    {c.backText}
                                  </span>
                                )}
                              </div>
                            </>
                          ) : (
                            <div className="relative z-10 w-full h-full p-3.5 flex flex-col items-center justify-center text-center gap-1.5 pointer-events-none">
                              <div className="flex items-center justify-center gap-1.5 max-w-full" dir="ltr">
                                {articleDot && (
                                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${articleDot.dotClass}`} />
                                )}
                                <span className="font-black text-base sm:text-lg text-slate-900 dark:text-white leading-snug line-clamp-2">
                                  {displayWord}
                                </span>
                              </div>
                              {c.backText && (
                                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 line-clamp-2" dir="rtl">
                                  {c.backText}
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Empty search results fallback */}
                  {displayedSquares.length === 0 && (
                    <div className="w-full max-w-md py-10 flex flex-col items-center justify-center gap-2 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800">
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        لا توجد مفردات مطابقة لـ "{squaresSearchQuery}"
                      </p>
                      <button
                        type="button"
                        onClick={() => setSquaresSearchQuery("")}
                        className="text-xs text-primary hover:underline font-bold cursor-pointer"
                      >
                        مسح البحث
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* 5. CHALLENGE MODE (وضع التحدي - متناغم مع المراجعة الكتابية والمربع) */}
              {method === "challenge" && currentCard && (() => {
                const isTargetFront = challengeTarget === "front";
                const isTargetBack = challengeTarget === "back";
                const isTargetPlural = challengeTarget === "plural";

                const questionText = challengeQuestionSource === "front"
                  ? currentCard.frontText
                  : challengeQuestionSource === "back"
                    ? currentCard.backText
                    : (currentCard.pluralText || "");

                const questionLang = challengeQuestionSource === "front"
                  ? (currentCard.frontLang || "de")
                  : challengeQuestionSource === "back"
                    ? (currentCard.backLang || "ar")
                    : (currentCard.pluralLang || "de");

                const targetText = (isTargetPlural && currentCard.isPluralMode && currentCard.pluralText)
                  ? currentCard.pluralText
                  : isTargetFront
                    ? currentCard.frontText
                    : currentCard.backText;

                const targetLang = isTargetPlural
                  ? (currentCard.pluralLang || "de")
                  : isTargetFront
                    ? (currentCard.frontLang || "de")
                    : (currentCard.backLang || "ar");

                const imageSrc = challengeAlwaysShowFrontImage
                  ? currentCard.frontImage
                  : (challengeQuestionSource === "front"
                    ? currentCard.frontImage
                    : challengeQuestionSource === "back"
                      ? currentCard.backImage
                      : currentCard.frontImage);

                const hasImage = Boolean(imageSrc);
                const imagePos = challengeAlwaysShowFrontImage
                  ? currentCard.frontImagePosition
                  : (challengeQuestionSource === "front"
                    ? currentCard.frontImagePosition
                    : challengeQuestionSource === "back"
                      ? currentCard.backImagePosition
                      : currentCard.frontImagePosition);

                const isIdleBeforeStart = !challengeActive && !challengeRevealed;
                const isFirstCardWaitingStart = currentIndex === 0 && isIdleBeforeStart;
                const articleDot = getCardArticleDotInfo(currentCard);
                const timerRatio = challengeSeconds > 0 ? Math.max(0, Math.min(1, challengeTimeLeft / challengeSeconds)) : 0;

                const questionSpeechText = challengeQuestionSource === "front"
                  ? getFrontSpeechText(currentCard, true)
                  : questionText;

                const targetSpeechText = isTargetFront
                  ? getFrontSpeechText(currentCard, true)
                  : targetText;

                const triggerManualReveal = () => {
                  if (challengeIntervalRef.current) clearInterval(challengeIntervalRef.current);
                  setChallengeActive(false);
                  setChallengeRevealed(true);
                  if (targetSpeechText) {
                    playPronunciation(targetSpeechText, targetLang, true);
                  }
                };

                return (
                  <div className="w-full flex flex-col items-center gap-5">
                    {/* Master 1:1 Square Card - Solid-body swipe transition */}
                    <div className="relative w-full aspect-square select-none overflow-hidden rounded-[26px] shadow-sm">
                      <AnimatePresence initial={false} custom={direction} mode="popLayout">
                        <motion.div
                          key={currentCard.id}
                          custom={direction}
                          variants={{
                            enter: (dir: number) => ({
                              x: dir >= 0 ? -300 : 300,
                              opacity: 0
                            }),
                            center: {
                              x: 0,
                              opacity: 1,
                              zIndex: 10,
                              transition: { duration: 0.24, ease: [0.16, 1, 0.3, 1] }
                            },
                            exit: (dir: number) => ({
                              x: dir >= 0 ? 300 : -300,
                              opacity: 0,
                              zIndex: 0,
                              transition: { duration: 0.2, ease: [0.16, 1, 0.3, 1] }
                            })
                          }}
                          initial="enter"
                          animate="center"
                          exit="exit"
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            if (challengeRevealed && targetSpeechText) {
                              playPronunciation(targetSpeechText, targetLang, true);
                            } else if (questionSpeechText) {
                              playPronunciation(questionSpeechText, questionLang, true);
                            }
                          }}
                          className="absolute inset-0 w-full h-full select-none overflow-hidden rounded-[26px] border border-outline-variant/30 bg-surface-container-lowest dark:bg-slate-900 flex flex-col justify-between p-4 sm:p-5 will-change-transform"
                        >

                      {/* Edge-to-edge ambient photo background if image exists */}
                      {hasImage && (
                        <div className="absolute inset-0 w-full h-full pointer-events-none select-none overflow-hidden">
                          <ImageWithSkeleton
                            src={imageSrc!}
                            alt="Challenge illustration"
                            className={`w-full h-full object-cover transition-all duration-300 ${isFirstCardWaitingStart ? "blur-md scale-105 opacity-70" : ""}`}
                            style={getSafeImageStyle(imagePos)}
                            referrerPolicy="no-referrer"
                            loading="eager"
                            fetchPriority="high"
                            onError={(failedUrl) => handleSessionCardImageError(currentCard, failedUrl)}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/30" />
                        </div>
                      )}

                      {/* Top Bar: Floating Audio Button (Left) + Minimal Countdown Number (Right when active) */}
                      <div
                        data-card-action-zone="true"
                        className="w-full flex items-center justify-between relative z-30 select-none pointer-events-auto"
                      >
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onMouseDown={(e) => e.stopPropagation()}
                          onTouchStart={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (challengeRevealed && targetSpeechText) {
                              playPronunciation(targetSpeechText, targetLang, true);
                            } else if (questionSpeechText) {
                              playPronunciation(questionSpeechText, questionLang, true);
                            }
                          }}
                          className={`group h-9.5 w-9.5 sm:h-10 sm:w-10 rounded-xl transition-colors cursor-pointer flex items-center justify-center shadow-sm ${
                            hasImage
                              ? "bg-black/40 hover:bg-black/65 active:bg-black/75 backdrop-blur-md border border-white/25 text-white"
                              : "border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 active:brightness-90"
                          }`}
                          title={challengeRevealed ? "استمع للإجابة" : "استمع للسؤال"}
                        >
                          <Volume2 className="w-4.5 h-4.5 pointer-events-none transition-transform group-active:scale-90" />
                        </button>

                        {challengeActive && (
                          <div
                            className={`h-9.5 min-w-9.5 sm:h-10 sm:min-w-10 px-2.5 rounded-xl flex items-center justify-center font-mono font-black text-base tabular-nums transition-colors ${
                              challengeTimeLeft <= 1
                                ? "bg-rose-500 text-white shadow-sm"
                                : hasImage
                                  ? "bg-black/45 backdrop-blur-md border border-white/25 text-white"
                                  : "bg-primary/10 border border-primary/25 text-primary"
                            }`}
                          >
                            {challengeTimeLeft}
                          </div>
                        )}
                      </div>

                      {/* Center Content: Question & Revealed Answer */}
                      <div className="relative z-20 flex-1 flex flex-col items-center justify-center text-center px-2 py-4 pointer-events-auto gap-4">
                        {isFirstCardWaitingStart ? (
                          <h2
                            className={`text-2xl sm:text-3xl font-black filter blur-lg opacity-25 select-none pointer-events-none ${
                              hasImage ? "text-white" : "text-on-surface"
                            }`}
                            dir={challengeQuestionSource === "back" ? "rtl" : "ltr"}
                          >
                            {questionText}
                          </h2>
                        ) : challengeHideQuestionFace && !challengeQuestionRevealed && !challengeRevealed ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setChallengeQuestionRevealed(true);
                            }}
                            className="relative inline-flex items-center justify-center cursor-pointer select-none group py-2 px-4 rounded-xl transition-all active:scale-95"
                            title="انقر للكشف"
                          >
                            <h2
                              className={`text-2xl sm:text-3xl font-black filter blur-lg opacity-25 select-none pointer-events-none ${
                                hasImage ? "text-white drop-shadow-md" : "text-on-surface"
                              }`}
                              dir={challengeQuestionSource === "back" ? "rtl" : "ltr"}
                            >
                              {questionText}
                            </h2>
                            <EyeOff
                              className={`absolute w-5 h-5 transition-colors ${
                                hasImage
                                  ? "text-white/80 group-hover:text-white"
                                  : "text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300"
                              }`}
                            />
                          </button>
                        ) : (
                          <div className="relative inline-flex items-center justify-center gap-2.5 max-w-full" dir={challengeQuestionSource === "back" ? "rtl" : "ltr"}>
                            {challengeQuestionSource === "front" && articleDot && (
                              <span
                                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full shrink-0 ${articleDot.dotClass}`}
                                title={articleDot.label}
                              />
                            )}
                            <h2
                              className={`font-black break-words whitespace-pre-wrap leading-snug ${
                                challengeRevealed
                                  ? hasImage
                                    ? "text-lg sm:text-xl text-white/75"
                                    : "text-lg sm:text-xl text-slate-500 dark:text-slate-400"
                                  : hasImage
                                    ? "text-2xl sm:text-3xl text-white drop-shadow-md"
                                    : "text-2xl sm:text-3xl text-on-surface"
                              }`}
                            >
                              {questionText}
                            </h2>
                          </div>
                        )}

                        {/* Revealed Target Answer directly inside the square card */}
                        {challengeRevealed && (
                          <button
                            type="button"
                            onClick={() => targetSpeechText && playPronunciation(targetSpeechText, targetLang, true)}
                            className="inline-flex items-center justify-center gap-2.5 max-w-full px-3 py-1.5 rounded-2xl transition-opacity duration-150 active:scale-95 cursor-pointer"
                            dir={isTargetBack ? "rtl" : "ltr"}
                            title="استمع للإجابة"
                          >
                            {isTargetFront && articleDot && (
                              <span
                                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full shrink-0 ${articleDot.dotClass}`}
                                title={articleDot.label}
                              />
                            )}
                            <span
                              className={`text-2xl sm:text-3xl font-black break-words whitespace-pre-wrap leading-snug ${
                                hasImage ? "text-white drop-shadow-md" : "text-emerald-600 dark:text-emerald-400"
                              }`}
                            >
                              {targetText}
                            </span>
                          </button>
                        )}
                      </div>

                      {/* Subtle bottom timer progress bar when active */}
                      <div className="w-full h-2 relative z-20 pointer-events-none select-none flex items-end">
                        {challengeActive && (
                          <div className={`w-full h-1 rounded-full overflow-hidden ${hasImage ? "bg-white/20" : "bg-slate-200 dark:bg-slate-800"}`}>
                            <div
                              className={`h-full rounded-full transition-all duration-1000 ease-linear ${
                                challengeTimeLeft <= 1 ? "bg-rose-500" : "bg-primary"
                              }`}
                              style={{ width: `${timerRatio * 100}%` }}
                            />
                          </div>
                        )}
                      </div>
                        </motion.div>
                      </AnimatePresence>
                    </div>

                    {/* Clean Tactile Action Bar directly below the Square Card (Matches Writing / Listening / Article height) */}
                    <div className="w-full">
                      {challengeRevealed ? (
                        <div className="w-full grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => handleClassicKnow(false)}
                            className="h-14 sm:h-15 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white shadow-sm flex items-center justify-center transition-all cursor-pointer animate-scaleUp active:scale-[0.99]"
                            title="لم أعرفها"
                            aria-label="لم أعرفها"
                          >
                            <X className="w-7 h-7 stroke-[3]" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleClassicKnow(true)}
                            className="h-14 sm:h-15 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white shadow-sm flex items-center justify-center transition-all cursor-pointer animate-scaleUp active:scale-[0.99]"
                            title="عرفتها"
                            aria-label="عرفتها"
                          >
                            <Check className="w-7 h-7 stroke-[3]" />
                          </button>
                        </div>
                      ) : challengeActive ? (
                        <button
                          type="button"
                          onClick={triggerManualReveal}
                          className="w-full h-14 sm:h-15 rounded-2xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-750 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-black text-base flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99]"
                          title="كشف الإجابة"
                        >
                          <Eye className="w-5 h-5" />
                          <span>كشف</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => startChallengeTimer(currentCard)}
                          className="w-full h-14 sm:h-15 rounded-2xl bg-primary hover:opacity-95 text-white font-black text-base shadow-sm flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.99]"
                        >
                          <Play className="w-5 h-5 fill-current" />
                          <span>ابدأ</span>
                        </button>
                      )}
                    </div>

                    {/* Unified Navigation Trackpad & Buttons */}
                    <div className="w-full shrink-0">
                      <UnifiedNavigationTrack
                        currentIndex={currentIndex}
                        totalCards={sessionCards.length}
                        onPrev={handlePrevCard}
                        onNext={handleNextCard}
                      />
                    </div>
                  </div>
                );
              })()}

            </motion.div>
          )}

        </AnimatePresence>

      </div>

      {/* Settings Modal Overlay */}
      {isSettingsOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-[9999]" dir="rtl">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-100 flex flex-col overflow-hidden animate-scaleUp">
            {/* Header */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <Sliders className="w-5 h-5 text-primary" />
                <h3 className="font-bold text-sm text-slate-800">إعدادات التقليب والاستماع التلقائي</h3>
              </div>
              <button
                onClick={() => setIsSettingsOpen(false)}
                className="p-1.5 hover:bg-slate-200 rounded-lg text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Horizontal Scrollable Mode Tabs */}
            <div className="flex border-b border-slate-100 bg-slate-50 overflow-x-auto scrollbar-none scroll-smooth">
              {[
                { id: "classic", label: "التقليدي 🃏" },
                { id: "write", label: "الكتابة ✍️" },
                { id: "listen", label: "الاستماع 🎧" },
                { id: "article", label: "الأداة 🇩🇪" },
                { id: "challenge", label: "التحدي ⏱️" },
                { id: "puzzles", label: "الألغاز 🧩" },
                { id: "match", label: "المربعات 🔲" },
                { id: "sound", label: "الصوت والأداء ⚙️" }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSettingsTab(tab.id as any)}
                  className={`px-4 py-2.5 text-[11px] font-bold whitespace-nowrap border-b-2 transition-all cursor-pointer ${
                    activeSettingsTab === tab.id
                      ? "border-primary text-primary bg-white shadow-xs"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-5 text-xs text-slate-600 max-h-[calc(var(--app-vh)*60)]">

              {/* Tab 2: Classic Settings */}
              {activeSettingsTab === "classic" && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="flex items-center gap-1.5 border-b border-slate-100 pb-1">
                    <span className="w-1.5 h-3.5 bg-primary rounded-full" />
                    <span className="font-bold text-[11px] text-slate-700 uppercase tracking-wider block">إعدادات وضع البطاقات التقليدي</span>
                  </div>

                  {renderVoiceTargetSelector("وضع البطاقات التقليدي")}

                  {/* default card start face */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-slate-500">الوجه الافتراضي لبداية البطاقة:</span>
                    <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setManualStartFace("front");
                          if (!isAutoPlaying) setFlipped(false);
                        }}
                        className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          manualStartFace === "front"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        الأمامي 🇩🇪
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setManualStartFace("back");
                          if (!isAutoPlaying) setFlipped(true);
                        }}
                        className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          manualStartFace === "back"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        الخلفي 🇸🇦
                      </button>
                    </div>
                  </div>

                  {/* automatic manual sound */}
                  <div className="flex flex-col gap-3 pt-1">
                    <div className="flex items-center justify-between py-1 border-b border-slate-50">
                      <span className="text-xs font-bold text-slate-700">نطق الأمامي تلقائياً عند عرض الوجه</span>
                      <button
                        type="button"
                        onClick={() => setManualListenFront(!manualListenFront)}
                        className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${manualListenFront ? 'bg-emerald-500' : 'bg-slate-200'}`}
                      >
                        <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${manualListenFront ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between py-1 border-b border-slate-50">
                      <span className="text-xs font-bold text-slate-700">نطق الخلفي تلقائياً عند الكشف</span>
                      <button
                        type="button"
                        onClick={() => setManualListenBack(!manualListenBack)}
                        className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${manualListenBack ? 'bg-emerald-500' : 'bg-slate-200'}`}
                      >
                        <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${manualListenBack ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between py-1.5 border-b border-slate-50">
                      <div className="flex flex-col gap-0.5 text-right pl-2">
                        <span className="text-xs font-bold text-slate-700">قراءة أداة التعريف (الأرتيكل) مع النص الأمامي 🇩🇪</span>
                        <span className="text-[10px] text-slate-400 leading-normal">
                          نطق الأداة (der / die / das) مع المفردة الألمانية في الوجه الأمامي (مفعل افتراضياً). عند التعطيل يُقرأ النص دون أداة.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSpeakFrontArticle(!speakFrontArticle)}
                        className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${speakFrontArticle ? 'bg-emerald-500' : 'bg-slate-200'}`}
                        title={speakFrontArticle ? "مفعل (يقرأ الأرتيكل)" : "معطل (لا يقرأ الأرتيكل)"}
                      >
                        <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${speakFrontArticle ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>
                  </div>

                  {/* swipe to change image toggle */}
                  <div className="flex flex-col gap-2 pt-1 border-b border-slate-50 pb-2">
                    <div className="flex items-center justify-between py-1.5">
                      <div className="flex flex-col gap-0.5 text-right pl-2">
                        <span className="text-xs font-bold text-slate-700">تفعيل تمرير الصور الإضافية للكلمة 🖼️</span>
                        <span className="text-[10px] text-slate-400 leading-normal">مرر لليمين واليسار على صورة البطاقة لعرض صور توضيحية من DuckDuckGo لتشرب معنى الكلمة أكثر.</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsSwipeImageEnabled(!isSwipeImageEnabled)}
                        className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${isSwipeImageEnabled ? 'bg-emerald-500' : 'bg-slate-200'}`}
                      >
                        <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${isSwipeImageEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    {isSwipeImageEnabled && (
                      <div className="flex flex-col gap-1.5 pt-1 px-1">
                        <div className="flex items-center justify-between text-right">
                          <span className="text-xs font-bold text-slate-600">حساسية التمرير للصور ⚡</span>
                          <span className="text-xs font-mono text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-md font-bold">
                            {swipeSensitivity <= 15 ? 'عالية جداً (١٥ بكسل)' :
                             swipeSensitivity <= 30 ? 'عالية (٣٠ بكسل)' :
                             swipeSensitivity <= 45 ? 'متوسطة (٤٥ بكسل)' :
                             swipeSensitivity <= 65 ? 'منخفضة (٦٠ بكسل)' : 'منخفضة جداً'}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <input
                            type="range"
                            min="10"
                            max="80"
                            step="5"
                            value={swipeSensitivity}
                            onChange={(e) => setSwipeSensitivity(parseInt(e.target.value, 10))}
                            className="w-full accent-emerald-500 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer"
                          />
                        </div>
                        <span className="text-[10px] text-slate-400 leading-relaxed">
                          * القيمة الأقل تعني حساسية أعلى وسحب أقصر، والقيمة الأعلى تتطلب حركة سحب أطول لتغيير الصورة.
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 border-b border-slate-100 pt-2 pb-1">
                    <span className="w-1.5 h-3.5 bg-primary rounded-full" />
                    <span className="font-bold text-[11px] text-slate-700 uppercase tracking-wider block">التشغيل التلقائي المستمر (Autoplay)</span>
                  </div>

                  {/* Auto flip mode */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-slate-500">الأوجه المعروضة:</span>
                    <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setAutoFlipMode("front_only");
                          setAutoListenFront(true);
                          setAutoListenBack(false);
                          if (isAutoPlaying) setFlipped(false);
                        }}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          autoFlipMode === "front_only"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        أمامي فقط 🇩🇪
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAutoFlipMode("back_only");
                          setAutoListenFront(false);
                          setAutoListenBack(true);
                          if (isAutoPlaying) setFlipped(true);
                        }}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          autoFlipMode === "back_only"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        خلفي فقط 🇸🇦
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAutoFlipMode("default");
                          if (isAutoPlaying) setFlipped(false);
                        }}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          autoFlipMode === "default"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        الوجهين معاً
                      </button>
                    </div>
                  </div>

                  {/* Auto advance type */}
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-slate-500">نوع تقدم الصفحات:</span>
                    <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setAutoFlipTrigger("seconds")}
                        className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          autoFlipTrigger === "seconds"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        مؤقت زمني ⏱️
                      </button>
                      <button
                        type="button"
                        onClick={() => setAutoFlipTrigger("tts_end")}
                        className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          autoFlipTrigger === "tts_end"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        انتهاء نطق الكلمة 🗣️
                      </button>
                    </div>
                  </div>

                  {/* Auto flip seconds slider */}
                  {autoFlipTrigger === "seconds" && (
                    <div className="space-y-1.5 p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <div className="flex justify-between items-center text-[10px] font-bold text-slate-500">
                        <span>فترة الوقوف على كل وجه:</span>
                        <span className="font-mono text-primary bg-primary/10 px-2 py-0.5 rounded-md">{autoFlipSeconds} ثانية</span>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="15"
                        value={autoFlipSeconds}
                        onChange={(e) => setAutoFlipSeconds(parseInt(e.target.value, 10))}
                        className="w-full accent-primary cursor-pointer"
                      />
                    </div>
                  )}

                  {/* Autoplay toggles */}
                  <div className="flex flex-col gap-3 pt-1">
                    <div className="flex items-center justify-between py-1 border-b border-slate-50">
                      <span className="text-xs font-bold text-slate-700">نطق الأمامي تلقائياً في التشغيل المستمر</span>
                      <button
                        type="button"
                        onClick={() => setAutoListenFront(!autoListenFront)}
                        className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${autoListenFront ? 'bg-emerald-500' : 'bg-slate-200'}`}
                      >
                        <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${autoListenFront ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between py-1 border-b border-slate-50">
                      <span className="text-xs font-bold text-slate-700">نطق الخلفي تلقائياً في التشغيل المستمر</span>
                      <button
                        type="button"
                        onClick={() => setAutoListenBack(!autoListenBack)}
                        className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${autoListenBack ? 'bg-emerald-500' : 'bg-slate-200'}`}
                      >
                        <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${autoListenBack ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>

                    <div className="flex items-center justify-between py-1 pt-2 border-t border-slate-100">
                      <div className="flex flex-col text-right">
                        <span className="text-xs font-bold text-slate-700">تكرار نطق الكلمة مرتين 🔁</span>
                        <span className="text-[10px] text-slate-400">سماع النطق مرتين بينهما ثانية سكوت (يدوي وتلقائي)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsRepeatAudioEnabled(!isRepeatAudioEnabled)}
                        className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${isRepeatAudioEnabled ? 'bg-indigo-600' : 'bg-slate-200'}`}
                      >
                        <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${isRepeatAudioEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 3: Challenge Settings */}
              {activeSettingsTab === "challenge" && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="flex items-center gap-1.5 border-b border-slate-100 pb-1">
                    <span className="w-1.5 h-3.5 bg-primary rounded-full" />
                    <span className="font-bold text-[11px] text-slate-700 uppercase tracking-wider block">إعدادات وضع التحدي التفاعلي</span>
                  </div>

                  {renderVoiceTargetSelector("وضع التحدي التفاعلي")}

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">نطق السؤال عند عرض البطاقة</span>
                      <span className="text-[10px] text-slate-400">تسهيل الحفظ بالاستماع الفوري</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setChallengeSpeakQuestionStart(!challengeSpeakQuestionStart)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${challengeSpeakQuestionStart ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${challengeSpeakQuestionStart ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">نطق الإجابة تلقائياً بعد انتهاء الوقت</span>
                      <span className="text-[10px] text-slate-400">سماع الكلمة الصحيحة بعد نهاية التحدي</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setChallengeAutoSpeakResult(!challengeAutoSpeakResult)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${challengeAutoSpeakResult ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${challengeAutoSpeakResult ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">عرض صورة الوجه الأمامي دائماً</span>
                      <span className="text-[10px] text-slate-400">إظهار صورة الوجه الأمامي بدلاً من صورة الوجه المعاكس</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setChallengeAlwaysShowFrontImage(!challengeAlwaysShowFrontImage)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${challengeAlwaysShowFrontImage ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${challengeAlwaysShowFrontImage ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">إخفاء واجهة السؤال</span>
                      <span className="text-[10px] text-slate-400">إخفاء نص وصورة السؤال حتى تقوم بالنقر عليها لإظهارها</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setChallengeHideQuestionFace(!challengeHideQuestionFace)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${challengeHideQuestionFace ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${challengeHideQuestionFace ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-slate-500">مدة العد التنازلي للتحدي:</span>
                    <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-4 gap-1">
                      {[2, 3, 5, 10].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setChallengeSeconds(sec)}
                          className={`py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                            challengeSeconds === sec
                              ? "bg-white text-slate-800 shadow-sm"
                              : "text-slate-500 hover:text-slate-800"
                          }`}
                        >
                          {sec}ث
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-slate-500">وجه التحدي المستهدف:</span>
                    <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => setChallengeTarget("front")}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          challengeTarget === "front"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        ألماني 🇩🇪
                      </button>
                      <button
                        type="button"
                        onClick={() => setChallengeTarget("back")}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          challengeTarget === "back"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        عربي 🇸🇦
                      </button>
                      <button
                        type="button"
                        onClick={() => setChallengeTarget("plural")}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          challengeTarget === "plural"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        الجمع 👥
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5 mt-2">
                    <span className="text-xs font-bold text-slate-500">نص السؤال المعروض:</span>
                    <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-3 gap-1">
                      <button
                        type="button"
                        onClick={() => setChallengeQuestionSource("front")}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          challengeQuestionSource === "front"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        الوجه الأمامي 🇩🇪
                      </button>
                      <button
                        type="button"
                        onClick={() => setChallengeQuestionSource("back")}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          challengeQuestionSource === "back"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        الوجه الخلفي 🇸🇦
                      </button>
                      <button
                        type="button"
                        onClick={() => setChallengeQuestionSource("plural")}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer ${
                          challengeQuestionSource === "plural"
                            ? "bg-white text-slate-800 shadow-sm"
                            : "text-slate-500 hover:text-slate-800"
                        }`}
                      >
                        الجمع 👥
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 4: Writing Settings */}
              {activeSettingsTab === "write" && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="flex items-center gap-1.5 border-b border-slate-100 pb-1">
                    <span className="w-1.5 h-3.5 bg-primary rounded-full" />
                    <span className="font-bold text-[11px] text-slate-700 uppercase tracking-wider block">إعدادات مراجعة الكتابة والإملاء ✍️</span>
                  </div>

                  {renderVoiceTargetSelector("وضع الكتابة والإملاء")}

                  {/* Switch: Auto Advance (التقليب التلقائي) */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50 bg-amber-50/40 dark:bg-amber-950/10 p-2 rounded-xl">
                    <div className="flex flex-col gap-0.5 text-right">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">التقليب التلقائي (Auto Advance)</span>
                        <span className="text-[9px] bg-amber-500/20 text-amber-700 dark:text-amber-400 font-extrabold px-1.5 py-0.5 rounded-full">تلقائي</span>
                      </div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">المرور للبطاقة التالية تلقائياً فور التحقق من صحة الإجابة</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoAdvance(prev => {
                          const next = !prev;
                          localStorage.setItem("settings_article_auto_next", String(next));
                          return next;
                        });
                      }}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${autoAdvance ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${autoAdvance ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Switch 1: Hide Question Front Text (إخفاء النص الأمامي - حصري لمود الكتابة) */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">إخفاء نص السؤال الأمامي</span>
                        <span className="text-[9px] bg-sky-500/10 text-sky-700 dark:text-sky-300 font-extrabold px-1.5 py-0.5 rounded-full">حصري بالكتابة فقط</span>
                      </div>
                      <span className="text-[10px] text-slate-400">إخفاء نص السؤال أثناء الكتابة لاختبار الذاكرة دون التأثير نهائياً على مراجعة الوجه والخلف</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHidePromptText(!hidePromptText)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${hidePromptText ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${hidePromptText ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Switch: Show Word on Verification (عرض الكلمة عند التحقق) */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50 dark:border-slate-800">
                    <div className="flex flex-col gap-0.5 text-right">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-200">عرض الكلمة عند التحقق</span>
                        <span className="text-[9px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-extrabold px-1.5 py-0.5 rounded-full">حصري بالكتابة</span>
                      </div>
                      <span className="text-[10px] text-slate-400">إظهار الكلمة وكشفها تلقائياً بمجرد الضغط على زر التحقق</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWriteShowWordOnCheck(!writeShowWordOnCheck)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${writeShowWordOnCheck ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                      title={writeShowWordOnCheck ? "مفعل (يعرض الكلمة عند التحقق)" : "معطل"}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${writeShowWordOnCheck ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Switch 2: Show Image */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">عرض الصورة التوضيحية</span>
                      <span className="text-[10px] text-slate-400">إظهار أو إخفاء الصور المساعدة أثناء مراجعة الكتابة</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setHideImage(!hideImage)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${!hideImage ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${!hideImage ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Audio toggles */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">نطق السؤال تلقائياً</span>
                      <span className="text-[10px] text-slate-400">عند ظهور بطاقة الكتابة الجديدة لسماع الكلمة فوراً</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWriteAutoListenQuestion(!writeAutoListenQuestion)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${writeAutoListenQuestion ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${writeAutoListenQuestion ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">نطق الإجابة عند نجاح التحقق</span>
                      <span className="text-[10px] text-slate-400">سماع اللفظ الصحيح للإجابة تلقائياً بعد التحقق</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWriteAutoListenSuccess(!writeAutoListenSuccess)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${writeAutoListenSuccess ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${writeAutoListenSuccess ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Toggle: Speak Article in Writing Mode */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50 dark:border-slate-800">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">قراءة أداة التعريف (der / die / das)</span>
                      <span className="text-[10px] text-slate-400">نطق الأداة مع الكلمة الألمانية عند الاستماع أو التحقق في وضع الكتابة</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWriteSpeakArticle(!writeSpeakArticle)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${writeSpeakArticle ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                      title={writeSpeakArticle ? "مفعل (يقرأ الأرتيكل)" : "معطل (لا يقرأ الأرتيكل)"}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${writeSpeakArticle ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Toggle: Allow writing with or without article */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50 dark:border-slate-800">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">قبول الكلمة مع الأداة أو بدونها</span>
                      <span className="text-[10px] text-slate-400">اعتبار الإجابة صحيحة سواء كتبت بالأداة أو بدونها (مثلاً: saft أو der saft)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setWriteAllowOptionalArticle(!writeAllowOptionalArticle)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${writeAllowOptionalArticle ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                      title={writeAllowOptionalArticle ? "مفعل (يقبل بالأداة وبدونها)" : "معطل (مطابقة تامة فقط)"}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${writeAllowOptionalArticle ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Face selector */}
                  <div className="flex flex-col gap-1.5 pt-1">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">وجه السؤال المعروض:</span>
                    <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setWriteQuestionFace("front");
                          setWriteAnswer("");
                          setWriteResult(null);
                        }}
                        className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          writeQuestionFace === "front"
                            ? "bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm"
                            : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        ألماني 🇩🇪
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setWriteQuestionFace("back");
                          setWriteAnswer("");
                          setWriteResult(null);
                        }}
                        className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          writeQuestionFace === "back"
                            ? "bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm"
                            : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        عربي 🇸🇦
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-300">لغة الإجابة المطلوبة:</span>
                    <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setWriteTestTarget("front");
                          setWriteAnswer("");
                          setWriteResult(null);
                        }}
                        className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          writeTestTarget === "front"
                            ? "bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm"
                            : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        ألماني 🇩🇪
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setWriteTestTarget("back");
                          setWriteAnswer("");
                          setWriteResult(null);
                        }}
                        className={`py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          writeTestTarget === "back"
                            ? "bg-white dark:bg-slate-700 text-slate-800 dark:text-white shadow-sm"
                            : "text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                        }`}
                      >
                        عربي 🇸🇦
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 5: Listening Settings */}
              {activeSettingsTab === "listen" && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="flex items-center gap-1.5 border-b border-slate-100 pb-1">
                    <span className="w-1.5 h-3.5 bg-primary rounded-full" />
                    <span className="font-bold text-[11px] text-slate-700 uppercase tracking-wider block">إعدادات وضع مراجعة الاستماع 🎧</span>
                  </div>

                  {renderVoiceTargetSelector("وضع مراجعة الاستماع")}

                  {/* شنو الينعرض: نوع الخيارات المعروضة للمطابقة */}
                  <div className="flex flex-col gap-1.5 p-3 bg-blue-50/60 dark:bg-blue-950/30 rounded-2xl border border-blue-200/60 dark:border-blue-900/40">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-blue-900 dark:text-blue-200">شنو الينعرض (نوع خيارات الإجابة):</span>
                    </div>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                      اختر ما يتم عرضه في مربعات الخيارات للمطابقة مع الصوت المسموع:
                    </span>
                    <div className="bg-white/80 dark:bg-slate-800 p-1 rounded-xl grid grid-cols-3 gap-1 mt-1 border border-blue-100 dark:border-blue-900/30">
                      <button
                        type="button"
                        onClick={() => {
                          setListenChoiceType("image");
                          localStorage.setItem("settings_listen_choice_type", "image");
                        }}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                          listenChoiceType === "image"
                            ? "bg-primary text-white shadow-sm"
                            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                        }`}
                      >
                        <span className="text-xs">الصور 🖼️</span>
                        <span className="text-[8px] opacity-80">مطابقة صورة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setListenChoiceType("front");
                          localStorage.setItem("settings_listen_choice_type", "front");
                        }}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                          listenChoiceType === "front"
                            ? "bg-primary text-white shadow-sm"
                            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                        }`}
                      >
                        <span className="text-xs">الأمامي 🇩🇪</span>
                        <span className="text-[8px] opacity-80">الكلمة بالألمانية</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setListenChoiceType("back");
                          localStorage.setItem("settings_listen_choice_type", "back");
                        }}
                        className={`py-2 text-[10px] font-bold rounded-lg transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                          listenChoiceType === "back"
                            ? "bg-primary text-white shadow-sm"
                            : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                        }`}
                      >
                        <span className="text-xs">الخلفي 🇸🇦</span>
                        <span className="text-[8px] opacity-80">الترجمة بالعربية</span>
                      </button>
                    </div>
                  </div>

                  {/* Switch: Auto Advance (التقليب التلقائي) */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50 bg-amber-50/40 dark:bg-amber-950/10 p-2 rounded-xl">
                    <div className="flex flex-col gap-0.5 text-right">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-slate-800 dark:text-slate-100">التقليب التلقائي (Auto Advance)</span>
                        <span className="text-[9px] bg-amber-500/20 text-amber-700 dark:text-amber-400 font-extrabold px-1.5 py-0.5 rounded-full">تلقائي</span>
                      </div>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">المرور للبطاقة التالية تلقائياً بعد السماع واختيار الإجابة الصحيحة</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoAdvance(prev => {
                          const next = !prev;
                          localStorage.setItem("settings_article_auto_next", String(next));
                          return next;
                        });
                      }}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${autoAdvance ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${autoAdvance ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Audio triggers */}
                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">نطق الملف الصوتي تلقائياً</span>
                      <span className="text-[10px] text-slate-400">سماع الكلمة فور الانتقال للبطاقة الجديدة مباشرة</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setListenAutoListenPrompt(!listenAutoListenPrompt)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${listenAutoListenPrompt ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${listenAutoListenPrompt ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">إعادة نطق الإجابة عند النجاح</span>
                      <span className="text-[10px] text-slate-400">سماع الكلمة الصحيحة مرة أخرى عند اختيارها لتثبيت النطق</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setListenAutoListenSuccess(!listenAutoListenSuccess)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${listenAutoListenSuccess ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-700'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${listenAutoListenSuccess ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>
              )}

              {/* Tab 6: Article Settings */}
              {activeSettingsTab === "article" && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="flex items-center gap-1.5 border-b border-slate-100 pb-1">
                    <span className="w-1.5 h-3.5 bg-primary rounded-full" />
                    <span className="font-bold text-[11px] text-slate-700 uppercase tracking-wider block">إعدادات وضع أداة التعريف الألمانية</span>
                  </div>

                  {renderVoiceTargetSelector("وضع أداة التعريف الألمانية")}

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">نطق الكلمة تلقائياً بدون أداة</span>
                      <span className="text-[10px] text-slate-400">سماع الاسم مجرداً عند البداية</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setArticleAutoListenQuestion(!articleAutoListenQuestion)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${articleAutoListenQuestion ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${articleAutoListenQuestion ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">نطق الأداة مع الكلمة عند الاختيار الصحيح</span>
                      <span className="text-[10px] text-slate-400">سماع الأداة مدمجة مع الاسم لتثبيت اللفظ</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setArticleAutoListenSuccess(!articleAutoListenSuccess)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${articleAutoListenSuccess ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${articleAutoListenSuccess ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">الانتقال التلقائي للبطاقة التالية</span>
                      <span className="text-[10px] text-slate-400">المرور الفوري بعد اختيار الأداة الصحيحة</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !autoAdvance;
                        setAutoAdvance(next);
                        localStorage.setItem("settings_article_auto_next", String(next));
                      }}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${autoAdvance ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${autoAdvance ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>
              )}

              {/* Tab 7: Match Settings */}
              {activeSettingsTab === "match" && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="flex items-center gap-1.5 border-b border-slate-100 pb-1">
                    <span className="w-1.5 h-3.5 bg-primary rounded-full" />
                    <span className="font-bold text-[11px] text-slate-700 uppercase tracking-wider block">إعدادات وضع المربعات</span>
                  </div>

                  {renderVoiceTargetSelector("وضع المربعات")}

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">نطق الكلمة فوراً عند النقر على المربع</span>
                      <span className="text-[10px] text-slate-400">سماع صوت الكلمة بمجرد اختيار المربع</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMatchAutoListenSelect(!matchAutoListenSelect)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${matchAutoListenSelect ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${matchAutoListenSelect ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>
              )}

              {/* Tab 8: Puzzles Settings */}
              {activeSettingsTab === "puzzles" && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="flex items-center gap-1.5 border-b border-slate-100 pb-1">
                    <span className="w-1.5 h-3.5 bg-primary rounded-full" />
                    <span className="font-bold text-[11px] text-slate-700 uppercase tracking-wider block">الألغاز (إخفاء العناصر)</span>
                  </div>

                  {renderVoiceTargetSelector("وضع الألغاز")}

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <span className="text-xs font-bold text-slate-700">إخفاء النص الأمامي (ألماني)</span>
                    <button
                      type="button"
                      onClick={() => setHideFront(!hideFront)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${hideFront ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${hideFront ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <span className="text-xs font-bold text-slate-700">إخفاء النص الخلفي (عربي)</span>
                    <button
                      type="button"
                      onClick={() => setHideBack(!hideBack)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${hideBack ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${hideBack ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>
              )}

              {/* Tab 9: Sound Settings */}
              {activeSettingsTab === "sound" && (
                <div className="space-y-4 animate-fadeIn">
                  <div className="flex items-center gap-1.5 border-b border-slate-100 pb-1">
                    <span className="w-1.5 h-3.5 bg-primary rounded-full" />
                    <span className="font-bold text-[11px] text-slate-700 uppercase tracking-wider block">إعدادات الصوت وأداء الأجهزة العامة</span>
                  </div>

                  {renderVoiceTargetSelector("جميع أوضاع المراجعة")}

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">تفعيل الصوت العام</span>
                      <span className="text-[10px] text-slate-400">تشغيل أو كتم جميع الأصوات ونطق الكلمات في الموقع</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsSoundEnabled(!isSoundEnabled)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${isSoundEnabled ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${isSoundEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1.5 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right pl-2">
                      <span className="text-xs font-bold text-slate-700">قراءة أداة التعريف (الأرتيكل) مع النص الأمامي 🇩🇪</span>
                      <span className="text-[10px] text-slate-400 leading-normal">
                        نطق الأداة (der / die / das) مع المفردة الألمانية في الوجه الأمامي (مفعل افتراضياً). عند التعطيل يُقرأ النص دون أداة.
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSpeakFrontArticle(!speakFrontArticle)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${speakFrontArticle ? 'bg-emerald-500' : 'bg-slate-200'}`}
                      title={speakFrontArticle ? "مفعل (يقرأ الأرتيكل)" : "معطل (لا يقرأ الأرتيكل)"}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${speakFrontArticle ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">التلاشي الصوتي الناعم (Fade-Out)</span>
                      <span className="text-[10px] text-slate-400">تلاشي الصوت بلطف عند الانتقال أو قطع الصوت لمنع الأصوات المفاجئة</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAudioFadeEnabled(!isAudioFadeEnabled)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${isAudioFadeEnabled ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${isAudioFadeEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1 border-b border-slate-50">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">التحميل المسبق للأصوات في المراجعة</span>
                      <span className="text-[10px] text-slate-400">تنزيل وتجهيز نطق البطاقات مسبقاً في الخلفية لتسريع تشغيل الصوت</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsAudioPreloadEnabled(!isAudioPreloadEnabled)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${isAudioPreloadEnabled ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${isAudioPreloadEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  <div className="flex items-center justify-between py-1">
                    <div className="flex flex-col gap-0.5 text-right">
                      <span className="text-xs font-bold text-slate-700">تفعيل الوضع فائق الخفة 🚀</span>
                      <span className="text-[10px] text-slate-400">إلغاء جميع تأثيرات الحركة (Animations) والتقليب لتسريع الأداء للأجهزة الضعيفة</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUltraLightMode(!ultraLightMode)}
                      className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer shrink-0 ${ultraLightMode ? 'bg-emerald-500' : 'bg-slate-200'}`}
                    >
                      <span className={`absolute top-0.5 left-0.5 bg-white w-5 h-5 rounded-full transition-transform duration-200 ${ultraLightMode ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>
              )}

            </div>

            {/* Footer */}
            <div className="p-4 border-t border-slate-100 flex justify-end bg-slate-50 gap-2">
              <button
                onClick={() => setIsSettingsOpen(false)}
                className="px-5 py-2 bg-primary text-white font-bold rounded-xl hover:bg-primary-container cursor-pointer transition-all text-xs"
              >
                حفظ وإغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session Images Download & Cache Modal */}
      {isSessionImageModalOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl overflow-hidden border border-slate-100 flex flex-col dir-rtl">
            
            {/* Header */}
            <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-emerald-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shadow-md">
                  <DownloadCloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-800 text-sm">تنزيل وتخزين صور المراجعة</h3>
                  <p className="text-[11px] text-slate-500 font-semibold">تخزين كافة صور بطاقات الجلسة مع الصور المقترحة أوفلاين</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {isDownloadingSessionImages && (
                  <button
                    type="button"
                    onClick={() => setIsSessionImageModalOpen(false)}
                    title="تصغير النافذة والمتابعة بالخلفية"
                    className="px-2.5 py-1 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 text-xs font-bold rounded-xl transition-all flex items-center gap-1 cursor-pointer"
                  >
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">تصغير</span>
                  </button>
                )}
                <button
                  onClick={() => setIsSessionImageModalOpen(false)}
                  className="p-2 text-slate-400 hover:text-slate-600 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
                  title="إغلاق النافذة"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="p-5 space-y-4">
              <div className="bg-slate-50 p-3.5 rounded-2xl border border-slate-100 space-y-2">
                <div className="flex justify-between items-center text-xs font-bold text-slate-600">
                  <span>بطاقات هذه الجلسة:</span>
                  <span className="font-black text-slate-800 bg-white px-2.5 py-1 rounded-lg border border-slate-200">
                    {sessionCards.length} بطاقة
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs font-bold text-slate-600">
                  <span>إجمالي الصور المتوقع جلبها وتخزينها:</span>
                  <span className="font-black text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200/60">
                    ~{sessionCards.length * 10} صورة أوفلاين
                  </span>
                </div>
              </div>

              {/* Progress UI */}
              {isDownloadingSessionImages ? (
                <div className="space-y-3 bg-emerald-50/40 p-4 rounded-2xl border border-emerald-100/80 text-center">
                  <div className="flex justify-between items-center text-xs font-black text-emerald-800">
                    <span>جاري تحميل وتخزين الصور...</span>
                    <span className="font-mono text-emerald-600">
                      {sessionImageProgress.current} / {sessionImageProgress.total}
                    </span>
                  </div>

                  <div className="w-full bg-emerald-100 h-2.5 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-500 h-full rounded-full transition-all duration-200"
                      style={{
                        width: sessionImageProgress.total > 0
                          ? `${(sessionImageProgress.current / sessionImageProgress.total) * 100}%`
                          : "0%"
                      }}
                    />
                  </div>

                  <p className="text-[11px] text-slate-600 font-bold truncate">
                    {sessionImageProgress.currentItem}
                  </p>

                  {sessionImageProgress.currentPreview && (
                    <div className="w-20 h-20 mx-auto rounded-xl overflow-hidden border border-emerald-200 shadow-sm relative bg-slate-100">
                      <img
                        src={sessionImageProgress.currentPreview}
                        alt="Preview"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  )}
                </div>
              ) : sessionImageSuccess ? (
                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 text-center space-y-1.5">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto animate-bounce" />
                  <h4 className="font-black text-emerald-800 text-sm">تم التخزين بنجاح! 🖼️</h4>
                  <p className="text-xs text-emerald-700 font-bold">
                    تم تنزيل وتخزين كافة الصور الأساسية لبطاقات هذه الجلسة لتعمل بدون إنترنت!
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-500 font-bold leading-relaxed text-center">
                  سيتم تنزيل وتخزين الصور الأساسية للبطاقات في ذاكرة الجهاز المحلية (Cache Storage) لتعمل بالكامل في وضع الأوفلاين.
                </p>
              )}
            </div>

            {/* Actions */}
            <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              <button
                onClick={() => setIsSessionImageModalOpen(false)}
                className="px-4 py-2 bg-white text-slate-600 font-bold rounded-xl border border-slate-200 hover:bg-slate-100 text-xs transition-all cursor-pointer"
              >
                إغلاق
              </button>
              <button
                onClick={handleStartSessionImageDownload}
                disabled={isDownloadingSessionImages}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-xl shadow-md text-xs transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isDownloadingSessionImages ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري التخزين...</span>
                  </>
                ) : (
                  <>
                    <DownloadCloud className="w-4 h-4" />
                    <span>ابدأ التنزيل والتخزين</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Session Image Download Widget */}
      {!isSessionImageModalOpen && isDownloadingSessionImages && (() => {
        const progressPercent = sessionImageProgress.total > 0
          ? Math.min(100, Math.max(0, Math.round((sessionImageProgress.current / sessionImageProgress.total) * 100)))
          : 0;
        const strokeDashoffset = 138.23 - (138.23 * progressPercent) / 100;

        return (
          <div
            dir="rtl"
            className="fixed bottom-6 left-6 z-[200] animate-bounce-in cursor-pointer group select-none"
            onClick={() => setIsSessionImageModalOpen(true)}
            title="انقر لإعادة فتح نافذة تنزيل صور المراجعة"
          >
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-2 border-emerald-500/40 hover:border-emerald-500 shadow-2xl rounded-2xl p-3 pr-4 flex items-center gap-3.5 transition-all duration-300 hover:scale-105 active:scale-95 group-hover:shadow-emerald-500/25">
              {/* Animated Circular Progress Ring */}
              <div className="relative w-13 h-13 flex items-center justify-center shrink-0">
                <svg className="w-13 h-13 -rotate-90 transform" viewBox="0 0 52 52">
                  <circle
                    cx="26"
                    cy="26"
                    r="22"
                    className="text-slate-200 dark:text-slate-800"
                    strokeWidth="4"
                    stroke="currentColor"
                    fill="transparent"
                  />
                  <circle
                    cx="26"
                    cy="26"
                    r="22"
                    className="text-emerald-500 transition-all duration-300 ease-out"
                    strokeWidth="4.5"
                    strokeDasharray="138.23"
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="transparent"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-emerald-600 dark:text-emerald-400 font-black text-[11px] leading-none">
                  <ImageIcon className="w-3.5 h-3.5 animate-bounce mb-0.5 text-emerald-500" />
                  <span>{progressPercent}%</span>
                </div>
              </div>

              {/* Details & Reopen Badge */}
              <div className="flex flex-col text-right min-w-[150px] max-w-[220px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">
                    تنزيل صور المراجعة
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 shrink-0 flex items-center gap-1">
                    <DownloadCloud className="w-3 h-3" />
                    <span>{sessionImageProgress.current}/{sessionImageProgress.total}</span>
                  </span>
                </div>

                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {sessionImageProgress.currentItem || "جاري المعالجة..."}
                </p>

                <div className="flex items-center gap-1 mt-1 text-[10.5px] font-extrabold text-emerald-600 dark:text-emerald-400 group-hover:underline">
                  <Maximize2 className="w-3 h-3 text-emerald-600 group-hover:scale-125 transition-transform" />
                  <span>انقر للرجوع للنافذة ↗</span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Repeat Sequence Audio Download & Cache Modal */}
      {isRepeatAudioModalOpen && (() => {
        const speakSteps = repeatSequence.filter((s) => s.type === "speak");
        const totalSpeakItemsCount = sessionCards.length * speakSteps.length;

        const deLang = "de";
        const primaryModelName =
          localStorage.getItem(`settings_primary_piper_model_${deLang}`) ||
          localStorage.getItem("settings_primary_piper_model") ||
          "de_DE-thorsten-medium";
        const secondaryModelName =
          localStorage.getItem(`settings_secondary_piper_model_${deLang}`) ||
          localStorage.getItem("settings_secondary_piper_model") ||
          "google";

        // Calculate counts for each filter tab
        let autoCount = 0;
        let withArticleCount = 0;
        let indefiniteCount = 0;
        let primaryModelCount = 0;
        let secondaryModelCount = 0;

        sessionCards.forEach((card) => {
          speakSteps.forEach((step) => {
            const inc = step.includeArticle || "auto";
            if (inc === "auto") autoCount++;
            if (inc === "with") withArticleCount++;
            if (inc === "indefinite") indefiniteCount++;

            if (step.voice === "secondary") {
              secondaryModelCount++;
            } else {
              primaryModelCount++;
            }
          });
        });

        return (
          <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden border border-slate-100 dark:border-slate-800 flex flex-col dir-rtl max-h-[calc(var(--app-vh)*92)]">
              {/* Header */}
              <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-indigo-50/60 dark:bg-indigo-950/40">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md">
                    <Volume2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-black text-slate-900 dark:text-white text-sm flex items-center gap-1.5">
                      تنزيل وتخزين صوتيات التكرار
                      <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                      تخزين ونطق كافة خطوات التكرار والموديلات أوفلاين بدون إنترنت
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {isDownloadingRepeatAudio && (
                    <button
                      type="button"
                      onClick={() => setIsRepeatAudioModalOpen(false)}
                      title="تصغير النافذة والمتابعة بالخلفية"
                      className="px-2.5 py-1 bg-indigo-100 dark:bg-indigo-900/60 hover:bg-indigo-200 text-indigo-800 dark:text-indigo-200 text-xs font-bold rounded-xl transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <Minimize2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">تصغير</span>
                    </button>
                  )}
                  <button
                    onClick={() => setIsRepeatAudioModalOpen(false)}
                    className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    title="إغلاق النافذة"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Body Content */}
              <div className="p-5 overflow-y-auto space-y-4 custom-scrollbar">
                {/* Voice Models & Details Box */}
                <div className="bg-slate-50 dark:bg-slate-800/50 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2 text-xs font-bold text-slate-700 dark:text-slate-300">
                    <div className="flex items-center justify-between bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                      <span>بطاقات الجلسة:</span>
                      <span className="font-black text-slate-900 dark:text-white bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md">
                        {sessionCards.length} بطاقة
                      </span>
                    </div>
                    <div className="flex items-center justify-between bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                      <span>خطوات النطق:</span>
                      <span className="font-black text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md">
                        {speakSteps.length} خطوات
                      </span>
                    </div>
                  </div>

                  {/* Voice Model Names Display */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 p-2 rounded-xl border border-slate-100 dark:border-slate-700">
                      <span className="flex items-center gap-1.5">
                        <Mic className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        صوت الموديل الرئيسي:
                      </span>
                      <span className="font-black text-indigo-700 dark:text-indigo-300 font-mono text-[10.5px] truncate max-w-[180px]">
                        {primaryModelName}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 p-2 rounded-xl border border-slate-100 dark:border-slate-700">
                      <span className="flex items-center gap-1.5">
                        <Mic className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                        صوت الموديل الثاني:
                      </span>
                      <span className="font-black text-purple-700 dark:text-purple-300 font-mono text-[10.5px] truncate max-w-[180px]">
                        {secondaryModelName}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Interactive Filter Switcher / Tab Bar (زر متنقل وتصفية) */}
                <div className="space-y-1.5">
                  <label className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span>اختر نغمة ونوع الصوت المراد تنزيله:</span>
                    <span className="text-[10px] text-slate-500 font-normal">
                      (تحديد نوع الصوت المطلوب تنزيله أوفلاين)
                    </span>
                  </label>
                  <div className="flex flex-wrap gap-1.5 bg-slate-100 dark:bg-slate-800 p-1.5 rounded-2xl border border-slate-200/60 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setRepeatAudioTab("all")}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1 ${
                        repeatAudioTab === "all"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      الكل ({totalSpeakItemsCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRepeatAudioTab("auto")}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1 ${
                        repeatAudioTab === "auto"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      تلقائي ({autoCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRepeatAudioTab("with_article")}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1 ${
                        repeatAudioTab === "with_article"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      مع الارتيكل ({withArticleCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRepeatAudioTab("indefinite")}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1 ${
                        repeatAudioTab === "indefinite"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      مع التنكير ({indefiniteCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRepeatAudioTab("primary")}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1 ${
                        repeatAudioTab === "primary"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      الموديل الأول ({primaryModelCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRepeatAudioTab("secondary")}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1 ${
                        repeatAudioTab === "secondary"
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                      }`}
                    >
                      الموديل الثاني ({secondaryModelCount})
                    </button>
                  </div>
                </div>

                {/* Repeat Sequence Breakdown List */}
                <div className="space-y-1.5">
                  <label className="text-xs font-black text-slate-800 dark:text-slate-200 block">
                    خطوات خطة التكرار الحالية ({repeatSequence.length} خطوات):
                  </label>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto custom-scrollbar p-1">
                    {repeatSequence.map((st, idx) => (
                      <div
                        key={st.id || idx}
                        className="flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-300"
                      >
                        <span className="flex items-center gap-1.5 font-black">
                          <span className="w-5 h-5 rounded-md bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 flex items-center justify-center text-[10px]">
                            {idx + 1}
                          </span>
                          {st.type === "speak"
                            ? "نطق صوتي"
                            : st.type === "pause"
                            ? "سكوت / صمت"
                            : "نغمة تنبيه"}
                        </span>

                        <div className="flex items-center gap-1.5 text-[11px]">
                          {st.type === "speak" && (
                            <>
                              <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200/60 font-semibold">
                                {st.includeArticle === "with"
                                  ? "مع الارتيكل (der/die/das)"
                                  : st.includeArticle === "indefinite"
                                  ? "مع التنكير (ein/eine)"
                                  : st.includeArticle === "without"
                                  ? "مجرد بدون أداة"
                                  : "صوت تلقائي"}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200/60 font-semibold">
                                {st.voice === "secondary"
                                  ? "الموديل الثاني"
                                  : "الموديل الرئيسي"}
                              </span>
                            </>
                          )}
                          {st.type === "pause" && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 font-semibold">
                              ⏱️ {st.pauseDuration || 1} ثانية
                            </span>
                          )}
                          {st.type === "note" && (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold">
                              🔔 {st.noteType || "start"}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Downloading Progress or Success Message */}
                {isDownloadingRepeatAudio ? (
                  <div className="space-y-3 bg-indigo-50/50 dark:bg-indigo-950/30 p-4 rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 text-center">
                    <div className="flex justify-between items-center text-xs font-black text-indigo-800 dark:text-indigo-200">
                      <span className="flex items-center gap-1.5">
                        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                        جاري جلب وتخزين الملفات الصوتية أوفلاين...
                      </span>
                      <span className="font-mono text-indigo-600 dark:text-indigo-400">
                        {repeatAudioProgress.current} / {repeatAudioProgress.total}
                      </span>
                    </div>

                    <div className="w-full bg-indigo-100 dark:bg-indigo-950 h-2.5 rounded-full overflow-hidden">
                      <div
                        className="bg-indigo-600 h-full rounded-full transition-all duration-200"
                        style={{
                          width:
                            repeatAudioProgress.total > 0
                              ? `${(repeatAudioProgress.current / repeatAudioProgress.total) * 100}%`
                              : "0%",
                        }}
                      />
                    </div>

                    <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-indigo-100 dark:border-indigo-900/40 text-right text-xs font-bold space-y-1">
                      <p className="text-slate-800 dark:text-slate-100 truncate flex items-center justify-between">
                        <span>النص الصوتي الحالي:</span>
                        <span className="text-indigo-600 dark:text-indigo-300 font-black">
                          "{repeatAudioProgress.currentItem}"
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center justify-between">
                        <span>الخطوة والنمط:</span>
                        <span>{repeatAudioProgress.currentStepName}</span>
                      </p>
                      <p className="text-[11px] text-purple-600 dark:text-purple-300 truncate flex items-center justify-between">
                        <span>الموديل المستخدم:</span>
                        <span>{repeatAudioProgress.currentVoiceName}</span>
                      </p>
                    </div>
                  </div>
                ) : repeatAudioSuccess ? (
                  <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 rounded-2xl border border-emerald-200 dark:border-emerald-800 text-center space-y-1.5">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto animate-bounce" />
                    <h4 className="font-black text-emerald-800 dark:text-emerald-200 text-sm">
                      تم تنزيل وتخزين كافة صويتات التكرار بنجاح! 🎧✨
                    </h4>
                    <p className="text-xs text-emerald-700 dark:text-emerald-300 font-bold leading-relaxed">
                      جميع الأصوات والموديلات لخطوات التكرار أصبحت محفوظة
                      أوفلاين في ذاكرة الجهاز وتعمل فورياً بدون أي تأخير!
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-bold leading-relaxed text-center bg-slate-50 dark:bg-slate-800/40 p-3 rounded-2xl border border-slate-200/60 dark:border-slate-700">
                    💡 انقر على "ابدأ التنزيل والتخزين" لتأكيد وتوليد كافة الأصوات المحددة في التكرار لكافة بطاقات الجلسة لتعمل أوفلاين بسرعة فائقة!
                  </p>
                )}
              </div>

              {/* Action Buttons Footer */}
              <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between gap-2">
                <button
                  onClick={() => setIsRepeatAudioModalOpen(false)}
                  className="px-4 py-2 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-bold rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs transition-all cursor-pointer"
                >
                  إغلاق
                </button>

                <button
                  onClick={handleStartRepeatAudioDownload}
                  disabled={isDownloadingRepeatAudio}
                  className="px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-extrabold rounded-xl shadow-md text-xs transition-all flex items-center gap-1.5 disabled:opacity-50 cursor-pointer active:scale-95"
                >
                  {isDownloadingRepeatAudio ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري التخزين...</span>
                    </>
                  ) : (
                    <>
                      <DownloadCloud className="w-4 h-4" />
                      <span>ابدأ التنزيل والتخزين 📥</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Floating Repeat Audio Download Widget */}
      {!isRepeatAudioModalOpen && isDownloadingRepeatAudio && (() => {
        const progressPercent =
          repeatAudioProgress.total > 0
            ? Math.min(
                100,
                Math.max(
                  0,
                  Math.round(
                    (repeatAudioProgress.current / repeatAudioProgress.total) * 100
                  )
                )
              )
            : 0;
        const strokeDashoffset = 138.23 - (138.23 * progressPercent) / 100;

        return (
          <div
            dir="rtl"
            className="fixed bottom-6 right-6 z-[200] animate-bounce-in cursor-pointer group select-none"
            onClick={() => setIsRepeatAudioModalOpen(true)}
            title="انقر لإعادة فتح نافذة تنزيل صوتيات التكرار"
          >
            <div className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-2 border-indigo-500/40 hover:border-indigo-500 shadow-2xl rounded-2xl p-3 pr-4 flex items-center gap-3.5 transition-all duration-300 hover:scale-105 active:scale-95 group-hover:shadow-indigo-500/25">
              {/* Circular Progress Ring */}
              <div className="relative w-13 h-13 flex items-center justify-center shrink-0">
                <svg className="w-13 h-13 -rotate-90 transform" viewBox="0 0 52 52">
                  <circle
                    cx="26"
                    cy="26"
                    r="22"
                    className="text-slate-200 dark:text-slate-800"
                    strokeWidth="4"
                    stroke="currentColor"
                    fill="transparent"
                  />
                  <circle
                    cx="26"
                    cy="26"
                    r="22"
                    className="text-indigo-500 transition-all duration-300 ease-out"
                    strokeWidth="4.5"
                    strokeDasharray="138.23"
                    strokeDashoffset={strokeDashoffset}
                    strokeLinecap="round"
                    stroke="currentColor"
                    fill="transparent"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-indigo-600 dark:text-indigo-400 font-black text-[11px] leading-none">
                  <Volume2 className="w-3.5 h-3.5 animate-bounce mb-0.5 text-indigo-500" />
                  <span>{progressPercent}%</span>
                </div>
              </div>

              {/* Details */}
              <div className="flex flex-col text-right min-w-[150px] max-w-[220px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-800 dark:text-slate-100 truncate">
                    تنزيل صوتيات التكرار
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 shrink-0 flex items-center gap-1">
                    <Volume2 className="w-3 h-3" />
                    <span>
                      {repeatAudioProgress.current}/{repeatAudioProgress.total}
                    </span>
                  </span>
                </div>

                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {repeatAudioProgress.currentItem || "جاري التخزين..."}
                </p>

                <div className="flex items-center gap-1 mt-1 text-[10.5px] font-extrabold text-indigo-600 dark:text-indigo-400 group-hover:underline">
                  <Maximize2 className="w-3 h-3 text-indigo-600 group-hover:scale-125 transition-transform" />
                  <span>انقر للرجوع للنافذة ↗</span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Repeat Sequence Settings Modal Portal */}
      {createPortal(
        <AnimatePresence>
          {isRepeatModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 backdrop-blur-xs z-[9999] flex items-center justify-center p-3 sm:p-5 select-none overflow-y-auto bg-slate-950/85 review-night-mode dark"
              dir="rtl"
              onClick={(e) => {
                e.stopPropagation();
                setIsRepeatModalOpen(false);
              }}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 1, y: 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
                className="w-full max-w-xl rounded-3xl p-5 sm:p-6 flex flex-col gap-4 relative overflow-hidden transition-colors max-h-[calc(var(--app-vh)*92)] bg-slate-900 text-slate-100 border border-slate-800 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Modal Header */}
                <div className="flex items-center justify-between pb-3.5 border-b border-slate-200/70 dark:border-slate-800 shrink-0">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-md shadow-indigo-500/20 shrink-0">
                      <Repeat className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-tight">
                          إعدادات وتخصيص التكرار الصوتي
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                          {repeatSequence.length} خطوات
                        </span>
                      </div>
                      <p className="text-[11px] font-bold text-slate-400 dark:text-slate-400 mt-0.5">
                        تحكم في ترتيب وتسلسل نطق الكلمات، فترات السكوت ونغمات التنبيه
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsRepeatModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 dark:text-slate-300 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    title="إغلاق"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="overflow-y-auto space-y-4 pl-1 pr-1 custom-scrollbar my-0.5">
                  {/* Select Plan Dropdown & Management Bar */}
                  <div className="space-y-2.5 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 shadow-xs">
                    {/* Header with Title & Quick Action Buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>خطة التكرار الحالية:</span>
                      </label>

                      <div className="flex items-center gap-1.5">
                        {!isSavingPlanUIOpen ? (
                          <button
                            type="button"
                            onClick={() => setIsSavingPlanUIOpen(true)}
                            disabled={repeatSequence.length === 0}
                            className="px-2.5 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40 text-[11px] font-black cursor-pointer transition-all flex items-center gap-1 active:scale-95 shadow-2xs"
                            title="حفظ التسلسل الحالي كخطة مخصصة جديدة"
                          >
                            <Save className="w-3 h-3" />
                            <span>حفظ كخطة جديدة</span>
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => {
                            setRepeatSequence([]);
                            setSelectedPlanId("custom");
                          }}
                          disabled={repeatSequence.length === 0}
                          className="px-2.5 py-1 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 border border-red-200/80 dark:border-red-900/40 hover:bg-red-100 dark:hover:bg-red-900/50 disabled:opacity-30 text-[11px] font-black cursor-pointer transition-all flex items-center gap-1 active:scale-95"
                          title="مسح إزالة جميع خطوات الخطة الحالية"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>مسح الخطة</span>
                        </button>
                      </div>
                    </div>

                    {/* Quick Plan Pills Selector */}
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {activePresetPlans.map((p) => {
                        const isSelected = selectedPlanId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleSelectPlan(p.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                              isSelected
                                ? "bg-indigo-600 text-white shadow-xs scale-100 ring-2 ring-indigo-400/40"
                                : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/60"
                            }`}
                          >
                            <span>{p.name}</span>
                          </button>
                        );
                      })}

                      {savedCustomPlans.map((p) => {
                        const isSelected = selectedPlanId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleSelectPlan(p.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                              isSelected
                                ? "bg-purple-600 text-white shadow-xs scale-100 ring-2 ring-purple-400/40"
                                : "bg-white dark:bg-slate-800 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60 hover:bg-purple-50 dark:hover:bg-purple-950/40"
                            }`}
                          >
                            <span>⭐ {p.name}</span>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => setSelectedPlanId("custom")}
                        className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 ${
                          selectedPlanId === "custom"
                            ? "bg-slate-800 dark:bg-slate-700 text-white shadow-xs ring-2 ring-slate-400/40"
                            : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700/60"
                        }`}
                      >
                        <span>⚙️ مخصصة</span>
                      </button>
                    </div>

                    {/* Select Dropdown & Delete Plan Button */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <select
                        value={selectedPlanId}
                        onChange={(e) => handleSelectPlan(e.target.value)}
                        className="flex-1 text-xs font-bold px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 cursor-pointer outline-none shadow-2xs"
                      >
                        {activePresetPlans.length > 0 && (
                          <optgroup label="📋 الخطط المسبقة الجاهزة">
                            {activePresetPlans.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {savedCustomPlans.length > 0 && (
                          <optgroup label="⭐ الخطط المخصصة المحفوظة">
                            {savedCustomPlans.map((p) => (
                              <option key={p.id} value={p.id}>
                                ⭐ {p.name}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <option value="custom">⚙️ خطة مخصصة حرة</option>
                      </select>

                      {/* Delete Selected Plan Button (Works for both preset & custom) */}
                      {selectedPlanId !== "custom" && allActivePlans.some((p) => p.id === selectedPlanId) && (
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedPlan(selectedPlanId)}
                          className="px-3 py-2 rounded-xl bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-900/40 hover:bg-red-100 dark:hover:bg-red-900/60 text-xs font-black cursor-pointer transition-all shrink-0 flex items-center gap-1 active:scale-95"
                          title="حذف هذه الخطة نهائياً من القائمة"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف الخطة</span>
                        </button>
                      )}
                    </div>

                    {/* Restore Deleted Default Plans link if any */}
                    {deletedPresetPlanIds.length > 0 && (
                      <div className="pt-0.5 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setDeletedPresetPlanIds([]);
                            setSelectedPlanId("preset_balanced_2x");
                            const def = PRESET_REPEAT_PLANS[0];
                            if (def) {
                              setRepeatSequence(
                                def.sequence.map((step, idx) => ({
                                  ...step,
                                  id: "step_" + Date.now() + "_" + idx,
                                }))
                              );
                            }
                          }}
                          className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer flex items-center gap-1"
                        >
                          🔄 استعادة الخطط الافتراضية المحذوفة ({deletedPresetPlanIds.length})
                        </button>
                      </div>
                    )}

                    {/* Inline Save Plan Form */}
                    {isSavingPlanUIOpen && (
                      <div className="pt-2 flex items-center gap-2 animate-fadeIn bg-indigo-50/70 dark:bg-indigo-950/40 p-2.5 rounded-xl border border-indigo-200/80 dark:border-indigo-800/60">
                        <input
                          type="text"
                          placeholder="أدخل اسم الخطة (مثال: تكرار بطيء)..."
                          value={newPlanName}
                          onChange={(e) => setNewPlanName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleConfirmSavePlan();
                          }}
                          className="flex-1 text-xs font-extrabold px-3 py-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-indigo-500"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={handleConfirmSavePlan}
                          className="px-3.5 py-1.5 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 cursor-pointer transition-all active:scale-95 shadow-2xs"
                        >
                          حفظ
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsSavingPlanUIOpen(false);
                            setNewPlanName("");
                          }}
                          className="px-2.5 py-1.5 text-xs font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Sequence Steps Section with Floating Plus Insertions */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between pb-1">
                      <label className="text-xs font-black text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                        <span>تسلسل خطوات التكرار:</span>
                        <span className="text-[11px] font-bold text-slate-400">({repeatSequence.length} خطوات مرتبة بالتسلسل)</span>
                      </label>
                      <span className="text-[10px] font-bold text-slate-400">
                        اضغط (+) بين الخطوات لإدراج خطوة جديدة
                      </span>
                    </div>

                    {/* Steps Container */}
                    {repeatSequence.length === 0 ? (
                      <div className="p-6 text-center rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-3">
                        <Repeat className="w-8 h-8 text-slate-400 mx-auto opacity-60" />
                        <p className="text-xs font-black text-slate-600 dark:text-slate-400">
                          لا توجد أي خطوات في الخطة حالياً
                        </p>
                        <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleInsertStepAtPosition("speak", 0)}
                            className="px-3.5 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95 shadow-xs cursor-pointer"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                            <span>+ نطق صوتي</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleInsertStepAtPosition("pause", 0)}
                            className="px-3.5 py-1.5 rounded-full bg-amber-500 hover:bg-amber-600 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95 shadow-xs cursor-pointer"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>+ فترة سكوت</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleInsertStepAtPosition("note", 0)}
                            className="px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95 shadow-xs cursor-pointer"
                          >
                            <Music className="w-3.5 h-3.5" />
                            <span>+ نغمة تنبيه</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {/* Initial Insert Slot at Index 0 (Before first step) */}
                        <div className="py-1 flex flex-col items-center justify-center relative">
                          <AnimatePresence mode="wait">
                            {insertingStepAtIndex === 0 ? (
                              <motion.div
                                key="floating_menu_0"
                                initial={{ opacity: 0, scale: 0.9, y: -4 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.9, y: -4 }}
                                transition={{ duration: 0.15 }}
                                className="flex items-center justify-center gap-1.5 p-1.5 rounded-full shadow-2xl backdrop-blur-md z-20 my-1 border bg-slate-900/95 text-slate-100 border-slate-700/90 shadow-black/60"
                              >
                                <button
                                  type="button"
                                  onClick={() => handleInsertStepAtPosition("speak", 0)}
                                  className="px-3 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-xs"
                                  title="إدراج نطق صوتي في البداية"
                                >
                                  <Volume2 className="w-3.5 h-3.5" />
                                  <span>نطق صوتي</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleInsertStepAtPosition("pause", 0)}
                                  className="px-3 py-1.5 rounded-full bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-xs"
                                  title="إدراج فترة سكوت في البداية"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  <span>فترة سكوت</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleInsertStepAtPosition("note", 0)}
                                  className="px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-xs"
                                  title="إدراج نغمة تنبيه في البداية"
                                >
                                  <Music className="w-3.5 h-3.5" />
                                  <span>نغمة تنبيه</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setInsertingStepAtIndex(null)}
                                  className="p-1.5 rounded-full hover:bg-white/20 text-slate-300 hover:text-white cursor-pointer transition-colors"
                                  title="إلغاء"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </motion.div>
                            ) : (
                              <div className="w-full flex items-center justify-center relative group/divider py-0.5">
                                <div className="absolute inset-x-8 h-[1px] bg-slate-800/80 group-hover/divider:bg-indigo-800 transition-colors" />
                                <button
                                  type="button"
                                  onClick={() => setInsertingStepAtIndex(0)}
                                  className="relative z-10 w-6 h-6 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-xs group-hover/divider:scale-110 active:scale-95 bg-slate-800 text-slate-400 group-hover/divider:bg-indigo-600 group-hover/divider:text-white border border-slate-700"
                                  title="إضافة خطوة في بداية التسلسل (+)"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </AnimatePresence>
                        </div>

                        {repeatSequence.map((step, idx) => {
                          const isStepActive = activePreviewStepIndex === idx;

                          const moveUp = () => {
                            if (idx === 0) return;
                            const updated = [...repeatSequence];
                            const temp = updated[idx - 1];
                            updated[idx - 1] = updated[idx];
                            updated[idx] = temp;
                            setRepeatSequence(updated);
                          };

                          const moveDown = () => {
                            if (idx === repeatSequence.length - 1) return;
                            const updated = [...repeatSequence];
                            const temp = updated[idx + 1];
                            updated[idx + 1] = updated[idx];
                            updated[idx] = temp;
                            setRepeatSequence(updated);
                          };

                          const removeStep = () => {
                            setRepeatSequence(repeatSequence.filter((_, i) => i !== idx));
                          };

                          return (
                            <React.Fragment key={step.id}>
                              <div
                                className={`p-3.5 rounded-2xl border transition-all shadow-xs flex flex-col gap-2.5 ${
                                  isStepActive
                                    ? "ring-2 ring-emerald-600 dark:ring-emerald-500 shadow-md shadow-emerald-600/25 bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-500 dark:border-emerald-500"
                                    : step.type === "speak"
                                    ? "bg-indigo-50/35 dark:bg-indigo-950/20 border-indigo-200/70 dark:border-indigo-900/60"
                                    : step.type === "pause"
                                    ? "bg-amber-50/35 dark:bg-amber-950/20 border-amber-200/70 dark:border-amber-900/60"
                                    : "bg-emerald-50/35 dark:bg-emerald-950/20 border-emerald-200/70 dark:border-emerald-900/60"
                                }`}
                              >
                                {/* Step Top Bar: Index Badge + Type Name + Move & Delete Controls */}
                                <div className="flex items-center justify-between pb-1 border-b border-black/5 dark:border-white/5">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`w-6 h-6 rounded-xl font-black text-xs flex items-center justify-center shadow-2xs transition-all ${
                                        step.type === "speak"
                                          ? "bg-indigo-600 text-white"
                                          : step.type === "pause"
                                          ? "bg-amber-600 text-white"
                                          : "bg-emerald-600 text-white"
                                      }`}
                                    >
                                      {idx + 1}
                                    </span>

                                    <div className="flex items-center gap-1.5">
                                      {step.type === "speak" && (
                                        <span className="text-xs font-black text-indigo-900 dark:text-indigo-200 flex items-center gap-1">
                                          <Volume2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                                          <span>خطوة نطق صوتي</span>
                                        </span>
                                      )}
                                      {step.type === "pause" && (
                                        <span className="text-xs font-black text-amber-900 dark:text-amber-200 flex items-center gap-1">
                                          <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                                          <span>فترة سكوت (صمت)</span>
                                        </span>
                                      )}
                                      {step.type === "note" && (
                                        <span className="text-xs font-black text-emerald-900 dark:text-emerald-200 flex items-center gap-1">
                                          <Music className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                          <span>نغمة تنبيه صوتية</span>
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Controls: Reorder & Delete */}
                                  <div className="flex items-center gap-1">
                                    <div className="flex items-center bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 p-0.5">
                                      <button
                                        type="button"
                                        onClick={moveUp}
                                        disabled={idx === 0}
                                        className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-20 cursor-pointer text-slate-600 dark:text-slate-400 transition-colors"
                                        title="تحريك لأعلى"
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={moveDown}
                                        disabled={idx === repeatSequence.length - 1}
                                        className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-20 cursor-pointer text-slate-600 dark:text-slate-400 transition-colors"
                                        title="تحريك لأسفل"
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={removeStep}
                                      className="p-1.5 rounded-xl text-red-500 hover:text-red-700 hover:bg-red-100 dark:hover:bg-red-950/50 transition-colors cursor-pointer shrink-0"
                                      title="حذف هذه الخطوة"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>

                                {/* Step Details & Selectors */}
                                <div className="w-full">
                                  {step.type === "speak" && (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      <div className="flex flex-col gap-1">
                                        <label className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                                          اختيار صوت النطق:
                                        </label>
                                        <select
                                          value={step.voice || "default"}
                                          onChange={(e) => {
                                            const updated = [...repeatSequence];
                                            updated[idx].voice = e.target.value;
                                            setRepeatSequence(updated);
                                          }}
                                          className="w-full text-xs font-bold px-2.5 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 cursor-pointer outline-none shadow-2xs"
                                        >
                                          <option value="default">🔊 الصوت الافتراضي للنظام</option>
                                          <option value="primary">🎙️ الصوت الرئيسي (Primary)</option>
                                          <option value="secondary">🗣️ الصوت الثانوي (Secondary)</option>
                                          <option value="webspeech">🌐 WebSpeech (المتصفح)</option>
                                        </select>
                                      </div>

                                      <div className="flex flex-col gap-1">
                                        <label className="text-[10.5px] font-bold text-slate-500 dark:text-slate-400">
                                          نمط أداة التعريف:
                                        </label>
                                        <select
                                          value={step.includeArticle || "auto"}
                                          onChange={(e) => {
                                            const updated = [...repeatSequence];
                                            updated[idx].includeArticle = e.target.value as "auto" | "with" | "indefinite" | "without";
                                            setRepeatSequence(updated);
                                          }}
                                          className="w-full text-xs font-bold px-2.5 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 cursor-pointer outline-none shadow-2xs"
                                        >
                                          <option value="auto">💬 النص التلقائي للبطاقة</option>
                                          <option value="with">🔤 مع أداة التعريف (der/die/das)</option>
                                          <option value="indefinite">🎲 مع أداة التنكير (ein/eine)</option>
                                          <option value="without">✂️ بدون أداة التعريف (ohne Artikel)</option>
                                        </select>
                                      </div>
                                    </div>
                                  )}

                                  {step.type === "pause" && (
                                    <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                                      {/* Custom Exact Pause Duration Input */}
                                      <div className="flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-amber-300 dark:border-amber-800 rounded-xl px-2.5 py-1.5 shrink-0 shadow-2xs">
                                        <span className="text-xs font-black text-slate-600 dark:text-slate-300">المدة:</span>
                                        <input
                                          type="number"
                                          min="0.1"
                                          max="60"
                                          step="0.1"
                                          value={step.pauseDuration ?? 1.0}
                                          onChange={(e) => {
                                            const val = parseFloat(e.target.value);
                                            const updated = [...repeatSequence];
                                            updated[idx].pauseDuration = isNaN(val) ? 0.5 : Math.max(0.1, Math.min(60, val));
                                            setRepeatSequence(updated);
                                          }}
                                          className="w-12 text-xs font-black text-amber-900 dark:text-amber-200 bg-transparent outline-none text-center"
                                        />
                                        <span className="text-[11px] font-extrabold text-amber-700 dark:text-amber-400">ثانية</span>
                                      </div>

                                      {/* Quick Presets */}
                                      <div className="flex flex-wrap items-center gap-1">
                                        {[0.3, 0.5, 1.0, 1.5, 2.0, 3.0, 5.0].map((dur) => (
                                          <button
                                            key={dur}
                                            type="button"
                                            onClick={() => {
                                              const updated = [...repeatSequence];
                                              updated[idx].pauseDuration = dur;
                                              setRepeatSequence(updated);
                                            }}
                                            className={`px-2 py-1 rounded-lg text-[10.5px] font-black cursor-pointer border transition-all ${
                                              (step.pauseDuration || 1) === dur
                                                ? "bg-amber-500 text-white border-amber-500 shadow-2xs scale-105"
                                                : "bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-amber-200 dark:border-amber-900/40 hover:bg-amber-100 dark:hover:bg-amber-950/40"
                                            }`}
                                          >
                                            {dur}ث
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {step.type === "note" && (
                                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                      <select
                                        value={step.noteType || "start"}
                                        onChange={(e) => {
                                          const updated = [...repeatSequence];
                                          updated[idx].noteType = e.target.value as any;
                                          setRepeatSequence(updated);
                                        }}
                                        className="flex-1 text-xs font-bold px-2.5 py-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 cursor-pointer outline-none shadow-2xs"
                                      >
                                        <option value="start">🟢 نغمة بداية التحدث (Start Sweep)</option>
                                        <option value="end">🔴 نغمة انتهاء التحدث (End Sweep)</option>
                                        <option value="chime">🔔 نغمة جرس ناعمة (Soft Chime)</option>
                                        <option value="ding">🛎️ جرس تنبيه حاد (Crisp Ding)</option>
                                        <option value="pop">🎈 نغمة بوب خفيفة (Pop Tone)</option>
                                        <option value="marimba">🪵 ماريمبا خشبية (Marimba)</option>
                                        <option value="success">✨ نغمة نجاح ثلاثية (Success Chord)</option>
                                        <option value="double_chime">🔔🔔 جرس مزدوج (Double Chime)</option>
                                        <option value="tick">⏱️ تكـة خفيفة (Subtle Tick)</option>
                                        <option value="bell">🎐 ناقوس كريستالي (Crystal Bell)</option>
                                        <option value="laser">⚡ نغمة ليزر خفيفة (Soft Laser)</option>
                                      </select>
                                      <button
                                        type="button"
                                        onClick={() => playAudioNote(step.noteType || "start")}
                                        className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-black hover:bg-emerald-700 transition-all cursor-pointer flex items-center gap-1 shrink-0 active:scale-95 shadow-2xs"
                                        title="استماع للنغمة"
                                      >
                                        <Play className="w-3 h-3 fill-current" />
                                        <span>استماع</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Floating Insert Slot between step idx and idx+1 */}
                              <div className="py-1 flex flex-col items-center justify-center relative">
                                <AnimatePresence mode="wait">
                                  {insertingStepAtIndex === idx + 1 ? (
                                    <motion.div
                                      key={`floating_menu_${idx + 1}`}
                                      initial={{ opacity: 0, scale: 0.9, y: -4 }}
                                      animate={{ opacity: 1, scale: 1, y: 0 }}
                                      exit={{ opacity: 0, scale: 0.9, y: -4 }}
                                      transition={{ duration: 0.15 }}
                                      className={`flex items-center justify-center gap-1.5 p-1.5 rounded-full shadow-2xl backdrop-blur-md z-20 my-1 border ${
                                        isDarkMode
                                          ? "bg-slate-900/95 text-slate-100 border-slate-700/90 shadow-black/60"
                                          : "bg-slate-900/95 text-white border-slate-800 shadow-slate-900/30"
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() => handleInsertStepAtPosition("speak", idx + 1)}
                                        className="px-3 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-xs"
                                        title="إدراج نطق صوتي هنا"
                                      >
                                        <Volume2 className="w-3.5 h-3.5" />
                                        <span>نطق صوتي</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleInsertStepAtPosition("pause", idx + 1)}
                                        className="px-3 py-1.5 rounded-full bg-amber-500 hover:bg-amber-600 active:bg-amber-700 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-xs"
                                        title="إدراج فترة سكوت هنا"
                                      >
                                        <Clock className="w-3.5 h-3.5" />
                                        <span>فترة سكوت</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleInsertStepAtPosition("note", idx + 1)}
                                        className="px-3 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-black flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-xs"
                                        title="إدراج نغمة تنبيه هنا"
                                      >
                                        <Music className="w-3.5 h-3.5" />
                                        <span>نغمة تنبيه</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => setInsertingStepAtIndex(null)}
                                        className="p-1.5 rounded-full hover:bg-white/20 text-slate-300 hover:text-white cursor-pointer transition-colors"
                                        title="إلغاء"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </motion.div>
                                  ) : (
                                    <div className="w-full flex items-center justify-center relative group/divider py-0.5">
                                      <div className="absolute inset-x-8 h-[1px] bg-slate-200/50 dark:bg-slate-800/80 group-hover/divider:bg-indigo-300 dark:group-hover/divider:bg-indigo-800 transition-colors" />
                                      <button
                                        type="button"
                                        onClick={() => setInsertingStepAtIndex(idx + 1)}
                                        className={`relative z-10 w-6 h-6 rounded-full flex items-center justify-center transition-all cursor-pointer shadow-xs group-hover/divider:scale-110 active:scale-95 ${
                                          isDarkMode
                                            ? "bg-slate-800 text-slate-400 group-hover/divider:bg-indigo-600 group-hover/divider:text-white border border-slate-700"
                                            : "bg-slate-100 text-slate-400 group-hover/divider:bg-indigo-600 group-hover/divider:text-white border border-slate-200"
                                        }`}
                                        title={`إضافة خطوة بين خطوة ${idx + 1} و ${idx + 2} (+)`}
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  )}
                                </AnimatePresence>
                              </div>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Download All Repeat Audio CTA Banner */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsRepeatModalOpen(false);
                        setIsRepeatAudioModalOpen(true);
                        setRepeatAudioSuccess(false);
                      }}
                      className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 hover:from-indigo-700 hover:to-purple-800 text-white font-black text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
                    >
                      <DownloadCloud className="w-4 h-4" />
                      <span>تنزيل وتأكيد كل أصوات خطوات التكرار أوفلاين 📥🎧</span>
                    </button>
                  </div>
                </div>

                {/* Bottom Action Footer */}
                <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (activePreviewStepIndex !== null) {
                        stopCurrentAudio();
                        setActivePreviewStepIndex(null);
                      } else {
                        executeSequenceSteps(
                          repeatSequence,
                          currentCard ? currentCard.frontText : "der Tisch",
                          currentCard ? (currentCard.frontLang || "de") : "de",
                          () => setActivePreviewStepIndex(null),
                          true,
                          currentCard || ({ frontText: "der Tisch", correctArticle: "der", isArticleMode: true } as any),
                          (sIdx) => setActivePreviewStepIndex(sIdx)
                        );
                      }
                    }}
                    className={`px-4 py-2.5 rounded-2xl text-xs font-black cursor-pointer transition-all flex items-center gap-1.5 active:scale-95 shadow-2xs ${
                      activePreviewStepIndex !== null
                        ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/30 ring-2 ring-emerald-400/50"
                        : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100"
                    }`}
                  >
                    {activePreviewStepIndex !== null ? (
                      <Square className="w-3.5 h-3.5 fill-current text-white" />
                    ) : (
                      <Play className="w-3.5 h-3.5 text-indigo-600 fill-current" />
                    )}
                    <span>تجربة التسلسل</span>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRepeatSequence(DEFAULT_REPEAT_SEQUENCE)}
                      className="px-3 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                    >
                      إعادة للافتراضي
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRepeatModalOpen(false)}
                      className="px-5 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black cursor-pointer shadow-md transition-all active:scale-95 flex items-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      <span>حفظ وإغلاق</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Interactive AI Review Mode Chat & Corrector Modal */}
      {isReviewChatOpen && (
        method === "spoken_challenge" && spokenChallengeContext?.currentChallenge ? (
          <ReviewChatModal
            isOpen={isReviewChatOpen}
            onClose={() => setIsReviewChatOpen(false)}
            card={{
              id: String(spokenChallengeContext.currentChallenge.id || `spoken-${spokenChallengeContext.currentIndex}`),
              frontText: spokenChallengeContext.currentChallenge.target_german,
              backText: spokenChallengeContext.currentChallenge.arabic_prompt || "جملة التحدث المستهدفة",
              translationHint: spokenChallengeContext.currentChallenge.grammar_focus ? `التركيز النحوي: ${spokenChallengeContext.currentChallenge.grammar_focus}` : undefined,
              frontLang: "de",
              backLang: "ar",
              isSpokenChallenge: true,
              grammarFocus: spokenChallengeContext.currentChallenge.grammar_focus,
              cefrLevel: spokenChallengeContext.currentChallenge.cefr_level,
              vocabularyUsed: spokenChallengeContext.currentChallenge.vocab_focus
            }}
            previousCards={spokenChallengeContext.challenges.slice(Math.max(0, spokenChallengeContext.currentIndex - 5), spokenChallengeContext.currentIndex).map((ch, idx) => ({
              id: String(ch.id || `prev-spoken-${idx}`),
              frontText: ch.target_german,
              backText: ch.arabic_prompt,
              translationHint: ch.grammar_focus,
              frontLang: "de",
              backLang: "ar",
              isSpokenChallenge: true,
              grammarFocus: ch.grammar_focus
            }))}
            nextCards={spokenChallengeContext.challenges.slice(spokenChallengeContext.currentIndex + 1, spokenChallengeContext.currentIndex + 6).map((ch, idx) => ({
              id: String(ch.id || `next-spoken-${idx}`),
              frontText: ch.target_german,
              backText: ch.arabic_prompt,
              translationHint: ch.grammar_focus,
              frontLang: "de",
              backLang: "ar",
              isSpokenChallenge: true,
              grammarFocus: ch.grammar_focus
            }))}
            folderInfo={{
              name: `تحدي التحدث (${spokenChallengeContext.currentIndex + 1} من ${spokenChallengeContext.challenges.length})`,
              description: `ممارسة نطق وتحدث الجمل الألمانية - ${derivedFolder?.name || "مجموعة البطاقات"}`,
              targetLanguage: "de",
              sourceLanguage: "ar"
            }}
            challengeContext={{
              isChallengeMode: true,
              scenario: spokenChallengeContext.currentChallenge.arabic_prompt,
              grammarFocus: spokenChallengeContext.currentChallenge.grammar_focus,
              cefrLevel: spokenChallengeContext.currentChallenge.cefr_level,
              vocabularyUsed: spokenChallengeContext.currentChallenge.vocab_focus,
              totalChallenges: spokenChallengeContext.challenges.length,
              challengeIndex: spokenChallengeContext.currentIndex
            }}
            onPlayPronunciation={(text, lang, voice) => {
              if (voice) {
                speakClient(text, lang || "de", voice);
              } else if (reviewVoiceTarget === "secondary") {
                playSecondaryPronunciation(text, lang || "de");
              } else {
                playPrimaryPronunciation(text, lang || "de");
              }
            }}
          />
        ) : currentCard ? (
          <ReviewChatModal
            isOpen={isReviewChatOpen}
            onClose={() => setIsReviewChatOpen(false)}
            card={currentCard}
            previousCards={surroundingPrevCards}
            nextCards={surroundingNextCards}
            folderInfo={{
              name: derivedFolder?.name || "مجموعة البطاقات",
              description: derivedFolder?.description || "",
              targetLanguage: currentCard.frontLang || derivedFolder?.frontLang || "de",
              sourceLanguage: currentCard.backLang || derivedFolder?.backLang || "ar"
            }}
            onPlayPronunciation={(text, lang, voice) => {
              if (voice) {
                speakClient(text, lang || currentCard.frontLang || "de", voice);
              } else if (reviewVoiceTarget === "secondary") {
                playSecondaryPronunciation(text, lang || currentCard.frontLang || "de");
              } else {
                playPrimaryPronunciation(text, lang || currentCard.frontLang || "de");
              }
            }}
          />
        ) : null
      )}

      </div>
    </MotionConfig>
  );
});
