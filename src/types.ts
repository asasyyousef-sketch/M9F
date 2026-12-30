import React from "react";

export interface Folder {
  id: string;
  userId?: string;
  parentId?: string; // Optional field for nested subfolders
  name: string;
  description?: string;
  color: string; // Hex color or styling class
  coverImage?: string;
  coverImagePosition?: string; // CSS object-position e.g. "50% 50%"
  frontLang: string; // e.g. "de", "en", "ar"
  backLang: string; // e.g. "ar", "en", "de"
  createdAt: string;
  updatedAt: string;
}

export interface Flashcard {
  id: string;
  userId?: string;
  folderId: string;
  frontText: string;
  frontLang: string;
  frontImage?: string;
  frontImagePosition?: string; // CSS object-position e.g. "50% 50%"
  frontAudioUrl?: string;
  backText: string;
  backLang: string;
  backImage?: string;
  backImagePosition?: string; // CSS object-position e.g. "50% 50%"
  backAudioUrl?: string;
  isArticleMode?: boolean; // German der/die/das mode
  correctArticle?: "der" | "die" | "das" | "die-plural" | "" | string; // der, die, das, die-plural
  isPluralMode?: boolean; // Toggle for plural form inputs
  pluralText?: string; // German plural text (e.g., "Tische")
  pluralLang?: string; // Pronunciation language for the plural
  translationHint?: string; // Arabic or English short translation shown under front text
  createdAt: string;
  streak: number;
  difficulty?: 'easy' | 'medium' | 'hard';
  autoImageCandidates?: string[];
  imageSearchQuery?: string;
}

export interface SharedDeckData {
  id: string;
  folder: Folder;
  cards: Flashcard[];
  subfolders?: Folder[];
  cardCount: number;
  authorName?: string;
  createdAt: string;
  views?: number;
}

export interface DirectShareUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
}

export interface DirectShareItem {
  id: string;
  senderId: string;
  senderUsername: string;
  senderName: string;
  recipientId: string;
  recipientUsername?: string;
  recipientName?: string;
  folder: Folder;
  cards: Flashcard[];
  subfolders: Folder[];
  cardCount: number;
  message?: string;
  createdAt: string;
  isRead: boolean;
  isImported: boolean;
  importedAt?: string;
}


export function getCardSearchQuery(
  card: { frontText?: string; backText?: string; imageSearchQuery?: string }
): string {
  let sourceMode = "smart_auto";
  try {
    sourceMode = localStorage.getItem("settings_image_search_query_source") || "smart_auto";
  } catch (e) {}

  const front = card.frontText?.trim() || "";
  const back = card.backText?.trim() || "";
  const subject = front || back || "";
  const custom = card.imageSearchQuery?.trim() || "";

  let queryResult = "";
  if (sourceMode === "front_text_only") {
    queryResult = front || custom || subject || "flashcard";
  } else if (sourceMode === "back_text_only") {
    queryResult = back || custom || subject || "flashcard";
  } else if (sourceMode === "combined_front_back") {
    queryResult = [front, back].filter(Boolean).join(" ") || custom || subject || "flashcard";
  } else if (sourceMode === "custom_query_only") {
    queryResult = custom || front || subject || "flashcard";
  } else {
    // smart_auto (default): Use exact imageSearchQuery returned by AI if present!
    queryResult = custom || front || back || subject || "flashcard";
  }

  // Ensure cartoon/illustration is not forced unless explicitly desired
  return cleanImageSearchQuery(queryResult);
}

export function isGermanSentence(text: string): boolean {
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

  return true; // 3+ tokens, or 2 tokens without leading article/with verb (e.g. "Das Buch ist schön")
}

export function sanitizeCardArticleAndSentence<T extends {
  frontText?: string;
  correctArticle?: string;
  isArticleMode?: boolean;
  isPluralMode?: boolean;
  pluralText?: string;
  translationHint?: string;
  backText?: string;
}>(card: T): T {
  if (!card) return card;
  let frontText = typeof card.frontText === "string" ? card.frontText.trim() : "";
  let correctArticle = typeof card.correctArticle === "string" ? card.correctArticle.trim() : "";
  let isArticleMode = Boolean(card.isArticleMode);
  let isPluralMode = Boolean(card.isPluralMode);
  let pluralText = typeof card.pluralText === "string" ? card.pluralText.trim() : "";

  // 1. Normalize correctArticle input variations (e.g. from external LLMs, imports, or APIs)
  // Protocol: "der" (masculine), "die" (feminine), "das" (neuter), "die-plural" (plural noun)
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
  const plMarkerRegex = /\s*[\(\[]\s*(?:pl\.|plural|اسم جمع|صيغة جمع|\(جمع\))\s*[\)\]]/i;
  const hasPlMarkerInFront = plMarkerRegex.test(frontText);
  if (hasPlMarkerInFront) {
    frontText = frontText.replace(plMarkerRegex, "").trim();
    if (!correctArticle || correctArticle === "die" || correctArticle === "") {
      correctArticle = "die-plural";
    }
    isPluralMode = true;
  }

  // 3. Protocol Safety for Singular vs Plural:
  // If pluralText is provided and differs from frontText, this card is DEFINITELY a singular noun with a plural form!
  // Therefore, its correctArticle (der / die / das) must NEVER be turned into "die-plural".
  const hasDistinctPlural = Boolean(pluralText && pluralText.toLowerCase() !== frontText.toLowerCase());

  // Only consider translationHint/backText for plural card classification if the card is NOT already established
  // as a singular noun with a distinct plural, and only if explicitly referring to the card itself being a plural noun.
  if (!hasDistinctPlural && (!correctArticle || correctArticle === "die")) {
    const hintOrBack = `${card.translationHint || ""} ${card.backText || ""}`;
    const isExplicitPluralNoun = /\b(?:اسم جمع|بطاقة جمع|صيغة جمع فقط|plural noun|plural only)\b/i.test(hintOrBack);
    if (isExplicitPluralNoun) {
      correctArticle = "die-plural";
      isPluralMode = true;
    }
  }

  const isSentence = isGermanSentence(frontText);

  if (isSentence) {
    // SCENARIO 1: IT IS A SENTENCE (e.g., "Das Buch ist schön" or "Die Kinder spielen")
    // If the article was stripped into correctArticle, restore it to frontText
    if (correctArticle && ["der", "die", "das", "die-plural"].includes(correctArticle.toLowerCase())) {
      const art = correctArticle.toLowerCase() === "die-plural" ? "Die" : (correctArticle.charAt(0).toUpperCase() + correctArticle.slice(1).toLowerCase());
      if (!frontText.toLowerCase().startsWith(art.toLowerCase() + " ")) {
        frontText = `${art} ${frontText}`;
      }
    }
    // Sentence: article mode is always disabled, and correctArticle is empty
    correctArticle = "";
    isArticleMode = false;
  } else {
    // SCENARIO 2: IT IS A SINGLE NOUN / VOCABULARY (e.g., "Handy", "Tisch", "Katze", "Kinder")
    // The article belongs strictly in correctArticle, NOT inside frontText!
    const match = frontText.match(/^(der|die|das)\s+(.+)$/i);
    if (match) {
      const extractedArticle = match[1].toLowerCase();
      const cleanNoun = match[2].trim();
      frontText = cleanNoun;
      if (!correctArticle || correctArticle === "") {
        // If extracted is "die", check if this is an inherent plural noun without a separate plural form
        if (extractedArticle === "die" && !hasDistinctPlural && (hasPlMarkerInFront || rawArtLower.includes("plural"))) {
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
  }

  return {
    ...card,
    frontText,
    correctArticle,
    isArticleMode,
    isPluralMode,
    pluralText
  };
}

export function cleanImageSearchQuery(query: string, userInstruction?: string): string {
  if (!query) return "";
  let clean = query.trim();
  const userWantsCartoon = userInstruction && (
    /cartoon|vector|illustration|clipart|كرتون|رسومات|انمي|أنمي/i.test(userInstruction)
  );

  if (!userWantsCartoon) {
    clean = clean
      .replace(/\b(cartoon\s+illustration|flat\s+vector\s+illustration|vector\s+illustration|cartoon|vector|clipart|anime|illustration)\b/gi, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  return clean;
}

const BROKEN_IMAGES_STORAGE_KEY = "broken_images_cache";
const MAX_BROKEN_IMAGES_CACHE = 400;
let brokenImagesMemorySet: Set<string> | null = null;

function getBrokenImagesSet(): Set<string> {
  if (brokenImagesMemorySet) return brokenImagesMemorySet;
  const set = new Set<string>();
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(BROKEN_IMAGES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((u) => {
            if (typeof u === "string" && u) set.add(u);
          });
        }
      }
    }
  } catch {}
  brokenImagesMemorySet = set;
  return set;
}

export function isImageUrlBroken(url?: string | null): boolean {
  if (!url || typeof url !== "string") return false;
  return getBrokenImagesSet().has(url);
}

export function markImageUrlBroken(url?: string | null): void {
  if (!url || typeof url !== "string") return;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return;
  const set = getBrokenImagesSet();
  if (set.has(trimmed)) return;
  set.add(trimmed);
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const arr = Array.from(set);
      const bounded = arr.length > MAX_BROKEN_IMAGES_CACHE ? arr.slice(arr.length - MAX_BROKEN_IMAGES_CACHE) : arr;
      window.localStorage.setItem(BROKEN_IMAGES_STORAGE_KEY, JSON.stringify(bounded));
    }
  } catch {}
}

export function getCleanedCardCandidates(
  cardId: string,
  cardCandidates?: string[],
  extraUrls?: string[]
): string[] {
  const broken = getBrokenImagesSet();
  const seen = new Set<string>();
  const result: string[] = [];

  const appendValid = (list?: string[] | null) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (typeof item === "string") {
        const u = item.trim();
        if (u && !broken.has(u) && !seen.has(u)) {
          seen.add(u);
          result.push(u);
        }
      }
    }
  };

  appendValid(extraUrls);
  try {
    if (typeof window !== "undefined" && window.localStorage && cardId) {
      const raw = window.localStorage.getItem(`auto_images_${cardId}`);
      if (raw) {
        appendValid(JSON.parse(raw));
      }
    }
  } catch {}
  appendValid(cardCandidates);

  return result;
}

export interface CardImageHealable {
  id: string;
  frontImage?: string;
  frontImagePosition?: string;
  backImage?: string;
  backImagePosition?: string;
  autoImageCandidates?: string[];
}

export function healBrokenCardImage<T extends CardImageHealable>(
  card: T,
  failedUrl: string,
  extraUrls?: string[]
): {
  updatedCard: T;
  replacementUrl?: string;
  remainingCandidates: string[];
  changed: boolean;
} {
  if (!card || !failedUrl) {
    return {
      updatedCard: card,
      replacementUrl: card?.frontImage,
      remainingCandidates: card?.autoImageCandidates || [],
      changed: false
    };
  }

  markImageUrlBroken(failedUrl);

  const combinedInput = [
    ...(card.frontImage && card.frontImage !== failedUrl && !isImageUrlBroken(card.frontImage) ? [card.frontImage] : []),
    ...(Array.isArray(extraUrls) ? extraUrls : []),
    ...(Array.isArray(card.autoImageCandidates) ? card.autoImageCandidates : [])
  ];

  const remainingCandidates = getCleanedCardCandidates(card.id, card.autoImageCandidates, combinedInput)
    .filter((u) => u !== failedUrl && !isImageUrlBroken(u));

  try {
    if (typeof window !== "undefined" && window.localStorage && card.id) {
      window.localStorage.setItem(`auto_images_${card.id}`, JSON.stringify(remainingCandidates));
    }
  } catch {}

  const isPrimaryFrontBroken =
    card.frontImage === failedUrl ||
    !card.frontImage ||
    isImageUrlBroken(card.frontImage);

  const isPrimaryBackBroken = card.backImage === failedUrl;

  let nextFrontImage = card.frontImage;
  let nextFrontPos = card.frontImagePosition;
  let nextBackImage = card.backImage;
  let nextBackPos = card.backImagePosition;

  if (isPrimaryFrontBroken) {
    const nextCandidate = remainingCandidates[0] || undefined;
    nextFrontImage = nextCandidate;
    nextFrontPos = nextCandidate ? (card.frontImagePosition || "50% 50%") : undefined;
  }

  if (isPrimaryBackBroken) {
    nextBackImage = undefined;
    nextBackPos = undefined;
  }

  const prevCandidatesStr = JSON.stringify(card.autoImageCandidates || []);
  const nextCandidatesStr = JSON.stringify(remainingCandidates);
  const changed =
    nextFrontImage !== card.frontImage ||
    nextBackImage !== card.backImage ||
    prevCandidatesStr !== nextCandidatesStr;

  const updatedCard: T = {
    ...card,
    frontImage: nextFrontImage,
    frontImagePosition: nextFrontPos,
    backImage: nextBackImage,
    backImagePosition: nextBackPos,
    autoImageCandidates: remainingCandidates
  };

  return {
    updatedCard,
    replacementUrl: nextFrontImage,
    remainingCandidates,
    changed
  };
}

export function promoteCandidateListToCard<T extends CardImageHealable>(
  card: T,
  newUrls: string[]
): {
  updatedCard: T;
  promotedUrl?: string;
  cleanedUrls: string[];
} {
  const cleanedUrls = getCleanedCardCandidates(card.id, card.autoImageCandidates, newUrls);
  try {
    if (typeof window !== "undefined" && window.localStorage && card.id) {
      window.localStorage.setItem(`auto_images_${card.id}`, JSON.stringify(cleanedUrls));
    }
  } catch {}

  const currentValidFront =
    card.frontImage && !isImageUrlBroken(card.frontImage) ? card.frontImage : undefined;
  const promotedUrl = currentValidFront || cleanedUrls[0] || undefined;

  const updatedCard: T = {
    ...card,
    frontImage: promotedUrl,
    frontImagePosition: promotedUrl ? (card.frontImagePosition || "50% 50%") : undefined,
    autoImageCandidates: cleanedUrls
  };

  return {
    updatedCard,
    promotedUrl,
    cleanedUrls
  };
}

export type ReviewMethod = 'challenge' | 'write' | 'listen' | 'article' | 'match' | 'classic' | 'puzzles' | 'repetition' | 'spoken_challenge';

export interface SpeakingChallengeItem {
  id: number | string;
  arabic_prompt: string;      // ما يطلب من المستخدم قوله بالعربي
  target_german: string;      // الجملة الأصلية بالألماني
  estimated_seconds: number;  // الزمن المقدر للقول بالثواني
  image_prompt: string;       // وصف توليد/بحث الصورة
  imageUrl?: string;          // رابط الصورة المحملة
  cefr_level: string;         // المستوى اللغوي (A1, A2, B1, ...)
  grammar_focus: string;      // القاعدة اللغوية المستهدفة
  vocab_focus: string[];      // الكلمات والمفردات المستهدفة من المجلد
}

export interface ReviewSessionState {
  method: ReviewMethod;
  cards: Flashcard[];
  currentIndex: number;
  score: number;
  startTime: number;
  isCompleted: boolean;
  history: { cardId: string; correct: boolean }[];
}

export interface DbStatus {
  supabaseActive: boolean;
  tablesExist: boolean;
  error: string | null;
}

export function getSafeImageStyle(positionString?: string): React.CSSProperties {
  if (!positionString) {
    return { objectPosition: "50% 50%" };
  }
  const parts = positionString.trim().split(/\s+/);
  const xStr = parts[0] || "50%";
  const yStr = parts[1] || "50%";
  const zoomStr = parts[2];
  
  const style: React.CSSProperties = {
    objectPosition: `${xStr} ${yStr}`,
  };
  
  if (zoomStr) {
    const zoom = parseFloat(zoomStr);
    if (!isNaN(zoom) && zoom !== 1) {
      // Extract numeric value from percentages (e.g. "52.4%" -> 52.4)
      const posX = parseFloat(xStr) || 50;
      const posY = parseFloat(yStr) || 50;
      
      // Calculate perfect centering offset shift based on zoom scale
      const translateX = (50 - posX) * (zoom - 1);
      const translateY = (50 - posY) * (zoom - 1);
      
      style.transform = `scale(${zoom}) translate(${translateX.toFixed(2)}%, ${translateY.toFixed(2)}%)`;
    }
  }
  
  return style;
}

export interface TranscriptSegment {
  start: number;
  duration: number;
  text: string;
}

export interface TranscriptDocument {
  id: string;
  title: string;
  videoId?: string;
  videoUrl?: string;
  thumbnailUrl?: string;
  languageCode?: string;
  languageLabel?: string;
  segments: TranscriptSegment[];
  createdAt: string;
  updatedAt: string;
}

export interface CorrectionItem {
  originalSegment: string;
  correctedSegment: string;
  type: "spelling" | "grammar" | "vocabulary" | "style";
  reasonAr: string;
}

export interface CorrectorAnalysis {
  score: number;
  gradeLabel?: string;
  originalText: string;
  correctedText: string;
  hasErrors: boolean;
  corrections: CorrectionItem[];
  nativeVersion: string;
  improvedExpressionText?: string;
  improvedExpressionExplanationAr?: string;
  positiveFeedbackAr?: string;
  grammarSummaryAr?: string;
  explanationAr?: string;
}

export interface Persona {
  id: string;
  name: string;
  avatar: string; // Emoji or image URL
  job: string; // عمله / مهنته
  age: string; // عمره
  origin: string; // أصله / جنسيته
  relationship?: string; // صلة القرابة / العلاقة بالمستخدم (اختياري)
  toneStyle: string; // أسلوبه في الكلام
  backgroundTopics: string; // مواضيع أخرى مهمة عن الشخصية
  voiceURI?: string; // الصوت المخصص للشخصية
  gender?: "male" | "female";
  isDefault?: boolean;
}

export interface PersonaReply {
  personaId?: string;
  personaName: string;
  personaAvatar?: string;
  personaJob?: string;
  replyText: string;
  replyTextArabic?: string;
  imageQueries?: string[];
  imageUrls?: string[];
  userCorrection?: CorrectorAnalysis;
}

export interface CorrectorMessage {
  id: string;
  sender: "user" | "ai";
  text: string;
  timestamp: string;
  sendMode?: "correct" | "chat" | "persona";
  personaId?: string;
  personaName?: string;
  aiModelName?: string;
  analysis?: CorrectorAnalysis;
  chatReply?: {
    title: string;
    replyText: string;
  };
  personaReply?: PersonaReply;
  targetLanguage?: string;
  isFollowUp?: boolean;
}

export interface ExercisePersona {
  id: string;
  name: string;
  job: string;
  avatar: string;
  origin?: string;
  toneStyle?: string;
  backgroundTopics?: string;
  relationship?: string;
  roleDescriptionAr?: string;
  imageSearchQuery?: string;
  promptInstructions?: string;
  voiceURI?: string; // الصوت المخصص للشخصية في التمرين
  gender?: "male" | "female";
}

export interface ExerciseChecklistItem {
  id: string;
  speakerName: string;
  objective: string;
  isCompleted: boolean;
}

export interface CorrectorSession {
  id: string;
  title: string;
  targetLanguage: string;
  createdAt: string;
  messages: CorrectorMessage[];
  personaId?: string;
  participantPersonaIds?: string[]; // شخصيات المحادثة الجماعية الحرة
  pinnedSpeakerId?: string | null; // null/undefined = تلقائي يختاره الذكاء، أو معرف شخصية محددة
  chatType?: "free" | "exercise";
  exerciseContext?: string;
  exerciseVariables?: string;
  exerciseTitle?: string;
  userRole?: string;
  exercisePersonas?: ExercisePersona[];
  exerciseChecklist?: ExerciseChecklistItem[];
  isExerciseCompleted?: boolean;
}

export interface GradioVoice {
  id: string;
  name: string;
  lang: string;
  gender: "male" | "female";
  description: string;
  sampleText?: string;
}

export const DEFAULT_GRADIO_VOICES: GradioVoice[] = [
  { id: "ryan", name: "Ryan (ذكوري)", lang: "en/de", gender: "male", description: "", sampleText: "Guten Tag! Ich bin Ryan." },
  { id: "serena", name: "Serena (أنثوي)", lang: "en/de", gender: "female", description: "", sampleText: "Hallo! Das ist Serena." },
  { id: "vivian", name: "Vivian (أنثوي)", lang: "en/de", gender: "female", description: "", sampleText: "Guten Tag! Wie kann ich Ihnen heute helfen?" },
  { id: "aiden", name: "Aiden (ذكوري)", lang: "en/de", gender: "male", description: "", sampleText: "Hey! Ready to practice flashcards today?" },
  { id: "eric", name: "Eric (ذكوري)", lang: "en/de", gender: "male", description: "", sampleText: "Guten Tag. Lassen Sie uns üben." },
  { id: "dylan", name: "Dylan (ذكوري)", lang: "en/de", gender: "male", description: "", sampleText: "Hi there! Let's get started." },
  { id: "uncle_fu", name: "Uncle Fu (ذكوري)", lang: "zh/en", gender: "male", description: "", sampleText: "Hello my friend." },
  { id: "ono_anna", name: "Ono Anna (أنثوي)", lang: "ja/en", gender: "female", description: "", sampleText: "Konnichiwa! Welcome." },
  { id: "sohee", name: "Sohee (أنثوي)", lang: "ko/en", gender: "female", description: "", sampleText: "Annyeonghaseyo!" }
];

export const GRADIO_LANGUAGES = [
  { id: "german", name: "🇩🇪 الألمانية (Deutsch / German)", code: "de" },
  { id: "english", name: "🇺🇸 الإنجليزية (English)", code: "en" },
  { id: "arabic", name: "🇯🇴 العربية (Arabic)", code: "ar" },
  { id: "french", name: "🇫🇷 الفرنسية (Français)", code: "fr" },
  { id: "italian", name: "🇮🇹 الإيطالية (Italiano)", code: "it" },
  { id: "spanish", name: "🇪🇸 الإسبانية (Español)", code: "es" },
  { id: "chinese", name: "🇨🇳 الصينية (Chinese)", code: "zh" },
  { id: "japanese", name: "🇯🇵 اليابانية (Japanese)", code: "ja" },
  { id: "korean", name: "🇰🇷 الكورية (Korean)", code: "ko" },
  { id: "portuguese", name: "🇵🇹 البرتغالية (Português)", code: "pt" },
  { id: "russian", name: "🇷🇺 الروسية (Russian)", code: "ru" }
];

// ============================================================================
// ⚡ Supertonic 3 (Supertone/supertonic-3 · 31 Languages ONNX TTS)
// ============================================================================

export type Supertonic3VoiceId =
  | "F1" | "F2" | "F3" | "F4" | "F5"
  | "M1" | "M2" | "M3" | "M4" | "M5";

export interface Supertonic3VoiceInfo {
  id: Supertonic3VoiceId;
  voiceKey: string;
  name: string;
  arabicLabel: string;
  gender: "female" | "male";
  tone: string;
  description: string;
  sampleTextDe: string;
  sampleTextEn: string;
  sampleTextAr: string;
}

export const SUPERTONIC3_VOICES: Supertonic3VoiceInfo[] = [
  {
    id: "M1",
    voiceKey: "supertonic3:M1",
    name: "Alex (M1)",
    arabicLabel: "أليكس · ذكوري حيوي وواضح",
    gender: "male",
    tone: "حيوي ونشيط",
    description: "صوت ذكوري نقي بطاقة عالية ونبرة واضحة مثالية للمحادثات.",
    sampleTextDe: "Hallo! Ich bin Alex und freue mich darauf, heute Deutsch zu üben.",
    sampleTextEn: "Hello! I am Alex, ready to practice clear and expressive speech.",
    sampleTextAr: "مرحباً! أنا أليكس، جاهز لتجربة النطق فائق الوضوح."
  },
  {
    id: "M2",
    voiceKey: "supertonic3:M2",
    name: "James (M2)",
    arabicLabel: "جيمس · ذكوري عميق ورزين",
    gender: "male",
    tone: "عميق وهادئ",
    description: "صوت ذكوري عميق وهادئ ذو حضور متزن مناسب للشرح والقراءة.",
    sampleTextDe: "Guten Tag. Mein Name ist James und wir lernen heute neue Wörter.",
    sampleTextEn: "Good day. My name is James, and let us take a steady look at this topic.",
    sampleTextAr: "أهلاً بك. هذا صوت جيمس العميق والهادئ للقراءة والشرح."
  },
  {
    id: "M3",
    voiceKey: "supertonic3:M3",
    name: "Robert (M3)",
    arabicLabel: "روبرت · ذكوري إعلامي واثق",
    gender: "male",
    tone: "إعلامي رصين",
    description: "الصوت الرسمي الافتراضي في Supertonic 3؛ موثوق ومتقن التقديم.",
    sampleTextDe: "Willkommen! Hier spricht Robert mit einer klaren und natürlichen Stimme.",
    sampleTextEn: "Welcome! This is Robert delivering clear, studio-quality speech.",
    sampleTextAr: "أهلاً بكم! معكم روبرت، الصوت الرسمي عالي الدقة في سوبرتونيك 3."
  },
  {
    id: "M4",
    voiceKey: "supertonic3:M4",
    name: "Sam (M4)",
    arabicLabel: "سام · ذكوري لطيف وشاب",
    gender: "male",
    tone: "ودود ومريح",
    description: "صوت ذكوري دافئ ومريح للأذن بأسلوب شبابي طبيعي.",
    sampleTextDe: "Hey! Ich heiße Sam. Lass uns zusammen einen neuen Satz lernen.",
    sampleTextEn: "Hey there, I am Sam. Let us practice a few natural phrases together.",
    sampleTextAr: "أهلاً صديقي! أنا سام، دعنا نتدرب على الجمل بأسلوب طبيعي."
  },
  {
    id: "M5",
    voiceKey: "supertonic3:M5",
    name: "Daniel (M5)",
    arabicLabel: "دانيال · ذكوري دافئ وسردي",
    gender: "male",
    tone: "هادئ وسردي",
    description: "صوت دافئ ومنخفض الوتيرة مثالي للقصص والنصوص الطويلة.",
    sampleTextDe: "Es war einmal ein ruhiger Morgen in Berlin, an dem alles begann.",
    sampleTextEn: "It was a quiet morning when the story gently began to unfold.",
    sampleTextAr: "في صباح هادئ، تبدأ القصة بنبرة دافئة ومريحة للاستماع."
  },
  {
    id: "F1",
    voiceKey: "supertonic3:F1",
    name: "Sarah (F1)",
    arabicLabel: "سارة · أنثوي هادئ ومتزن",
    gender: "female",
    tone: "هادئ ومنخفض",
    description: "صوت أنثوي رصين وهادئ بنبرة منخفضة قليلاً وثابتة.",
    sampleTextDe: "Hallo, ich bin Sarah. Hören Sie sich diesen Satz ganz in Ruhe an.",
    sampleTextEn: "Hello, I am Sarah. Listen closely to the calm rhythm of this sentence.",
    sampleTextAr: "مرحباً، أنا سارة. استمع إلى هذا النص بنبرة هادئة ومتزنة."
  },
  {
    id: "F2",
    voiceKey: "supertonic3:F2",
    name: "Lily (F2)",
    arabicLabel: "ليلي · أنثوي مشرق وحيوي",
    gender: "female",
    tone: "مشرق ومرح",
    description: "صوت أنثوي شاب ومفعم بالحيوية والبهجة.",
    sampleTextDe: "Hallo! Ich bin Lily und freue mich riesig auf unsere Übung heute!",
    sampleTextEn: "Hi! I am Lily, and I am super excited to practice with you today!",
    sampleTextAr: "أهلاً! أنا ليلي، متحمسة جداً لتدريب النطق اليوم!"
  },
  {
    id: "F3",
    voiceKey: "supertonic3:F3",
    name: "Jessica (F3)",
    arabicLabel: "جيسيكا · أنثوي إذاعي احترافي",
    gender: "female",
    tone: "إذاعي واضح",
    description: "صوت أنثوي واضح ومخارج حروف دقيقة بأسلوب المذيعين المحترفين.",
    sampleTextDe: "Guten Tag, hier ist Jessica. Achten Sie auf die genaue Aussprache.",
    sampleTextEn: "Good afternoon, this is Jessica with crisp broadcast pronunciation.",
    sampleTextAr: "طاب يومكم، معكم جيسيكا بنطق واضح واحترافي."
  },
  {
    id: "F4",
    voiceKey: "supertonic3:F4",
    name: "Olivia (F4)",
    arabicLabel: "أوليفيا · أنثوي واثق ومعبر",
    gender: "female",
    tone: "واثق ومعبر",
    description: "صوت أنثوي قوي الحضور ومعبّر لإبراز المعاني والمشاعر.",
    sampleTextDe: "Ich bin Olivia. Mit klarer Betonung klingt jeder Satz lebendiger.",
    sampleTextEn: "I am Olivia, bringing strong expression and confidence to every line.",
    sampleTextAr: "أنا أوليفيا، أقدم لك نطقاً معبراً وواضحاً لكل عبارة."
  },
  {
    id: "F5",
    voiceKey: "supertonic3:F5",
    name: "Emily (F5)",
    arabicLabel: "إيميلي · أنثوي ناعم ولطيف",
    gender: "female",
    tone: "لطيف وناعم",
    description: "صوت أنثوي ناعم ولطيف مريح جداً للاستماع المتكرر.",
    sampleTextDe: "Hallo, ich heiße Emily. Schön, dass wir heute gemeinsam lernen.",
    sampleTextEn: "Hello, my name is Emily. It is lovely to study together with you today.",
    sampleTextAr: "أهلاً بك، أنا إيميلي. يسعدني أن نتعلم معاً بهذه النبرة اللطيفة."
  }
];

export const SUPERTONIC3_LANGUAGES: Array<{ code: string; label: string; nativeName: string }> = [
  { code: "auto", label: "✨ كشف تلقائي ذكي (31 لغة)", nativeName: "Auto Detect" },
  { code: "de", label: "🇩🇪 الألمانية (German)", nativeName: "Deutsch" },
  { code: "en", label: "🇺🇸 الإنجليزية (English)", nativeName: "English" },
  { code: "ar", label: "🇸🇦 العربية (Arabic)", nativeName: "العربية" },
  { code: "fr", label: "🇫🇷 الفرنسية (French)", nativeName: "Français" },
  { code: "es", label: "🇪🇸 الإسبانية (Spanish)", nativeName: "Español" },
  { code: "it", label: "🇮🇹 الإيطالية (Italian)", nativeName: "Italiano" },
  { code: "tr", label: "🇹🇷 التركية (Turkish)", nativeName: "Türkçe" },
  { code: "ru", label: "🇷🇺 الروسية (Russian)", nativeName: "Русский" },
  { code: "ja", label: "🇯🇵 اليابانية (Japanese)", nativeName: "日本語" },
  { code: "ko", label: "🇰🇷 الكورية (Korean)", nativeName: "한국어" },
  { code: "pt", label: "🇵🇹 البرتغالية (Portuguese)", nativeName: "Português" },
  { code: "nl", label: "🇳🇱 الهولندية (Dutch)", nativeName: "Nederlands" },
  { code: "pl", label: "🇵🇱 البولندية (Polish)", nativeName: "Polski" },
  { code: "sv", label: "🇸🇪 السويدية (Swedish)", nativeName: "Svenska" },
  { code: "da", label: "🇩🇰 الدنماركية (Danish)", nativeName: "Dansk" },
  { code: "el", label: "🇬🇷 اليونانية (Greek)", nativeName: "Ελληνικά" },
  { code: "hi", label: "🇮🇳 الهندية (Hindi)", nativeName: "हिन्दी" },
  { code: "uk", label: "🇺🇦 الأوكرانية (Ukrainian)", nativeName: "Українська" },
  { code: "vi", label: "🇻🇳 الفيتنامية (Vietnamese)", nativeName: "Tiếng Việt" },
  { code: "id", label: "🇮🇩 الإندونيسية (Indonesian)", nativeName: "Bahasa Indonesia" },
  { code: "cs", label: "🇨🇿 التشيكية (Czech)", nativeName: "Čeština" },
  { code: "ro", label: "🇷🇴 الرومانية (Romanian)", nativeName: "Română" },
  { code: "hu", label: "🇭🇺 المجرية (Hungarian)", nativeName: "Magyar" },
  { code: "fi", label: "🇫🇮 الفنلندية (Finnish)", nativeName: "Suomi" },
  { code: "bg", label: "🇧🇬 البلغارية (Bulgarian)", nativeName: "Български" },
  { code: "hr", label: "🇭🇷 الكرواتية (Croatian)", nativeName: "Hrvatski" },
  { code: "sk", label: "🇸🇰 السلوفاكية (Slovak)", nativeName: "Slovenčina" },
  { code: "sl", label: "🇸🇮 السلوفينية (Slovenian)", nativeName: "Slovenščina" },
  { code: "et", label: "🇪🇪 الإستونية (Estonian)", nativeName: "Eesti" },
  { code: "lt", label: "🇱🇹 الليتوانية (Lithuanian)", nativeName: "Lietuvių" },
  { code: "lv", label: "🇱🇻 اللاتفية (Latvian)", nativeName: "Latviešu" }
];

export const SUPERTONIC3_EXPRESSION_TAGS = [
  { tag: "<laugh>", label: "ضحكة", icon: "😄" },
  { tag: "<breath>", label: "نفَس", icon: "🌬️" },
  { tag: "<sigh>", label: "تنهيدة", icon: "😮‍💨" }
] as const;

export interface Supertonic3Config {
  totalStep: number;
  speed: number;
  silenceDuration: number;
  langMode: string;
  mixEnabled: boolean;
  mixVoice: Supertonic3VoiceId;
  mixRatio: number;
  normalizeText: boolean;
  enableExpressionTags: boolean;
  seedMode: "random" | "fixed";
  seed: number;
}

export const DEFAULT_SUPERTONIC3_CONFIG: Supertonic3Config = {
  totalStep: 10,
  speed: 1.0,
  silenceDuration: 0.2,
  langMode: "auto",
  mixEnabled: false,
  mixVoice: "F3",
  mixRatio: 0.35,
  normalizeText: true,
  enableExpressionTags: true,
  seedMode: "random",
  seed: 42
};

export const SUPERTONIC3_CONFIG_STORAGE_KEY = "settings_supertonic3_config";

export function isSupertonic3Voice(voice?: string | null): boolean {
  if (!voice) return false;
  const lower = voice.trim().toLowerCase();
  return lower.startsWith("supertonic3:") || lower.startsWith("supertonic3_") || lower === "supertonic3";
}

export function extractSupertonic3VoiceId(voice?: string | null): Supertonic3VoiceId {
  if (!voice) return "M3";
  const cleaned = voice.replace(/^supertonic3[:_]?/i, "").trim().toUpperCase();
  const validIds: Supertonic3VoiceId[] = ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"];
  return validIds.includes(cleaned as Supertonic3VoiceId) ? (cleaned as Supertonic3VoiceId) : "M3";
}

export function getSupertonic3Config(): Supertonic3Config {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(SUPERTONIC3_CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_SUPERTONIC3_CONFIG,
          ...parsed,
          totalStep: Math.max(2, Math.min(16, Number(parsed.totalStep) || DEFAULT_SUPERTONIC3_CONFIG.totalStep)),
          speed: Math.max(0.7, Math.min(1.5, Number(parsed.speed) || DEFAULT_SUPERTONIC3_CONFIG.speed)),
          silenceDuration: Math.max(0, Math.min(1.0, Number(parsed.silenceDuration ?? DEFAULT_SUPERTONIC3_CONFIG.silenceDuration))),
          mixRatio: Math.max(0, Math.min(1, Number(parsed.mixRatio ?? DEFAULT_SUPERTONIC3_CONFIG.mixRatio))),
          seed: Number.isFinite(Number(parsed.seed)) ? Number(parsed.seed) : DEFAULT_SUPERTONIC3_CONFIG.seed
        };
      }
    }
  } catch {}
  return { ...DEFAULT_SUPERTONIC3_CONFIG };
}

export function saveSupertonic3Config(partial: Partial<Supertonic3Config>): Supertonic3Config {
  const next: Supertonic3Config = {
    ...getSupertonic3Config(),
    ...partial
  };
  next.totalStep = Math.max(2, Math.min(16, Math.round(next.totalStep)));
  next.speed = Math.max(0.7, Math.min(1.5, Math.round(next.speed * 100) / 100));
  next.silenceDuration = Math.max(0, Math.min(1.0, Math.round(next.silenceDuration * 100) / 100));
  next.mixRatio = Math.max(0, Math.min(1, Math.round(next.mixRatio * 100) / 100));
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(SUPERTONIC3_CONFIG_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event("app_settings_changed"));
    }
  } catch {}
  return next;
}

export function buildSupertonic3QueryParams(overrides?: Partial<Supertonic3Config>): string {
  const cfg = { ...getSupertonic3Config(), ...(overrides || {}) };
  const params = new URLSearchParams();
  params.set("st3_steps", String(cfg.totalStep));
  params.set("st3_speed", String(cfg.speed));
  params.set("st3_silence", String(cfg.silenceDuration));
  params.set("st3_lang", cfg.langMode || "auto");
  params.set("st3_norm", cfg.normalizeText ? "1" : "0");
  params.set("st3_tags", cfg.enableExpressionTags ? "1" : "0");
  if (cfg.mixEnabled && cfg.mixVoice) {
    params.set("st3_mix", cfg.mixVoice);
    params.set("st3_mixRatio", String(cfg.mixRatio));
  }
  if (cfg.seedMode === "fixed") {
    params.set("st3_seed", String(cfg.seed));
  }
  params.set("st3_v", "2");
  return `&${params.toString()}`;
}


export interface MediaCharacter {
  id: string;
  name: string;
  avatarUrl: string;
  gender?: "male" | "female";
  createdAt?: string;
  updatedAt?: string;
}

export interface SubtitleCue {
  id: string;
  startTime: number; // in seconds (e.g. 1.25)
  endTime: number;   // in seconds (e.g. 4.80)
  text: string;
  characterId?: string;
  characterName?: string;
  characterAvatarUrl?: string;
}

export interface MediaSubtitleTrack {
  id: string;
  label: string;      // e.g. "العربية (SRT)" or "English"
  language?: string;  // e.g. "ar", "en"
  cues: SubtitleCue[];
  source?: "uploaded" | "ai" | "manual" | "transcribe";
  uploadedAt?: string;
}

export interface MediaFolder {
  id: string;
  name: string;
  color?: string;
  createdAt: string;
  parentId?: string | null;
}

export interface MediaBookContext {
  bookId: string;
  bookTitle?: string;
  pageIndex: number;
  pageNumber?: number;
  displayLabel?: string;
}

export interface MediaFile {
  id: string;
  filename: string;
  originalName: string;
  title: string;
  size: number;
  mimeType: string;
  type: "video" | "audio";
  uploadedAt: string;
  url: string;
  duration?: number;
  thumbnailUrl?: string;
  author?: string;
  description?: string;
  subtitles?: MediaSubtitleTrack[];
  folderId?: string;
  primaryTrackId?: string;
  secondaryTrackId?: string;
  showDualSubtitles?: boolean;
  bookContext?: MediaBookContext;
}

export type PaperStyle = "plain" | "ruled" | "grid" | "ivory" | "legal" | "dark" | "white";

export interface NoteItem {
  id: string;
  title: string;
  content: string; // HTML content
  plainText?: string;
  category?: string; // e.g. "عام", "مفردات", "قواعد", "مذكرات", "أفكار"
  tags?: string[];
  isPinned: boolean;
  color?: string; // card accent color
  paperStyle?: PaperStyle;
  paperWidth?: "normal" | "wide" | "compact";
  fontSize?: "sm" | "base" | "lg" | "xl";
  fontFamily?: "cairo" | "amiri" | "tajawal" | "inter" | "mono";
  dir?: "rtl" | "ltr";
  zoom?: number;
  titleStyle?: {
    align?: "right" | "center" | "left";
    size?: "sm" | "md" | "lg";
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    color?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface NoteCategory {
  id: string;
  name: string;
  color: string;
}

export type UserRole = "admin" | "user";
export type UserStatus = "active" | "suspended";

export interface AppUser {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  status?: UserStatus;
  notes?: string;
  lastLoginAt?: string | null;
  passwordUpdatedAt?: string | null;
  createdAt?: string;
  foldersCount?: number;
  cardsCount?: number;
  activeSessionsCount?: number;
}

export interface AIModelOption {
  key: string;
  name: string;
  desc: string;
  badge: string;
  group?: "high_quota" | "general";
}

export const ALL_AVAILABLE_MODELS: AIModelOption[] = [
  // High Quota Models (500 RPD)
  { key: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash Lite ⚡ (500 RPD)", desc: "سريع مع 500 طلب يومياً", badge: "500 RPD", group: "high_quota" },
  { key: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash Lite ⚡ (500 RPD)", desc: "خفيف واقتصادي مع 500 طلب يومياً", badge: "500 RPD", group: "high_quota" },
  // General & Advanced Models
  { key: "gemini-3.6-flash", name: "Gemini 3.6 Flash ⚡", desc: "أحدث معالجة ذكية ومستقرة (موصى به)", badge: "موصى به", group: "general" },
  { key: "gemini-3.5-flash", name: "Gemini 3.5 Flash ⚡", desc: "نموذج فلاش فائق الاستقرار", badge: "مستقر", group: "general" },
  { key: "gemini-3.7-flash", name: "Gemini 3.7 Flash ⚡", desc: "تفكير متقدم واستنتاج تحليلي", badge: "تفكير متقدم", group: "general" },
  { key: "groq-llama-3.3-70b", name: "Groq Llama 3.3 70B 🚀", desc: "محرك جروك الفائق في السرعة والتصحيح", badge: "فائق السرعة", group: "general" },
  { key: "grok-2", name: "Grok 2 🤖", desc: "أسلوب تفاعلي وحوار طبيعي", badge: "تفاعلي", group: "general" },
  { key: "gemini-2.5-flash", name: "Gemini 2.5 Flash ⚡", desc: "نموذج فلاش القياسي السريع", badge: "خفيف وسريع", group: "general" },
  { key: "gemini-2.5-pro", name: "Gemini 2.5 Pro 💎", desc: "تحليل لغوي وبلاغي عميق جداً", badge: "تحليل عميق", group: "general" },
  { key: "gemini-1.5-pro", name: "Gemini 1.5 Pro 💎", desc: "سياق واسع وفهم دقيق للجمل", badge: "سياق كبير", group: "general" },
  { key: "gemini-1.5-flash", name: "Gemini 1.5 Flash ⚡", desc: "نموذج فلاش القياسي الكلاسيكي", badge: "مستقر", group: "general" }
];

export interface BookPageMedia {
  id: string;
  trackNumber?: string;
  title: string;
  type: "audio" | "video";
  fileName: string;
  url?: string;
  thumbnailUrl?: string;
  blob?: Blob;
  pageNumber?: number;
  subtitles?: MediaSubtitleTrack[];
  primaryTrackId?: string;
  secondaryTrackId?: string;
  showDualSubtitles?: boolean;
}

export interface BookPage {
  pageNumber: number;
  displayLabel?: string;
  pageImage: string;
  imageBlob?: Blob;
  media: BookPageMedia[];
}

export interface InteractiveBook {
  id: string;
  title: string;
  subtitle?: string;
  author?: string;
  coverImage?: string;
  totalPages: number;
  pages: BookPage[];
  allMedia?: BookPageMedia[];
  createdAt: string;
}


