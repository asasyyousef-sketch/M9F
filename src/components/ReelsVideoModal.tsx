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
  Eye,
  EyeOff,
  Search,
  Share2,
  Copy,
  Scan,
  MessageCircle,
} from "lucide-react";
import { Flashcard, isSupertonic3Voice } from "../types";
import { useAuth } from "../context/AuthContext";
import { fetchAudioBlob } from "./Modals";
import { Muxer, ArrayBufferTarget } from "mp4-muxer";

type ReelThemeId =
  | "navy_cyan"
  | "emerald_mint"
  | "warm_sand"
  | "plum_lavender"
  | "royal_gold"
  | "rose_blush"
  | "charcoal_copper"
  | "ice_blue"
  | "forest_gold"
  | "lavender_violet";
type ReelOptionCardStyleId =
  | "card_01"
  | "card_02"
  | "card_03"
  | "card_04"
  | "card_05"
  | "card_06"
  | "card_07"
  | "card_08"
  | "card_09"
  | "card_10";
type ReelOutroStyleId =
  | "outro_01"
  | "outro_02"
  | "outro_03"
  | "outro_04"
  | "outro_05"
  | "outro_06"
  | "outro_07"
  | "outro_08"
  | "outro_09";
type ReelTemplateId = "quiz_de_to_ar" | "quiz_ar_to_de" | "quiz_article";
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
type ReelImageFitMode = "contain" | "cover";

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
  customImageUrl?: string;
  customImagePosition?: string;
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

const DEFAULT_LAYOUT_ARTICLE: ReelsLayoutConfig = {
  header: { x: 0, y: 238, scale: 1, widthScale: 1, heightScale: 1 },
  wordImage: { x: 0, y: 386, scale: 1, widthScale: 1, heightScale: 1 },
  wordCard: { x: 0, y: 990, scale: 1, widthScale: 1, heightScale: 1 },
  timer: { x: -372, y: 52, scale: 1, widthScale: 1, heightScale: 1 },
  options: { x: 0, y: 1180, scale: 1, widthScale: 1, heightScale: 1 },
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
const LAYOUT_STORAGE_KEY_ARTICLE = "reels_custom_layout_article_v3";
const PRESETS_STORAGE_KEY = "reels_layout_presets_v1";
const REELS_AUDIO_CACHE_NAME = "tts-audio-cache-v1";
const BRAND_LOGO_STORAGE_KEY = "reels_brand_logo_v1";
const WHATSAPP_NUMBER_STORAGE_KEY = "reels_whatsapp_number_v1";
const WHATSAPP_LOGO_STORAGE_KEY = "reels_whatsapp_logo_v1";
const SHOW_LOGO_VIDEO_KEY = "reels_show_logo_video_v1";
const SHOW_CONTACT_VIDEO_KEY = "reels_show_contact_video_v1";
const SHOW_FOOTER_STORAGE_KEY = "reels_show_footer_v1";
const TRANSPARENT_IMAGE_BG_KEY = "reels_transparent_image_bg_v1";
const IMAGE_FIT_MODE_KEY = "reels_image_fit_mode_v1";
const SHOW_SAFE_ZONE_KEY = "reels_show_safe_zone_v1";
const SMART_IMAGE_RULE_PRESETS_KEY = "reels_smart_image_rule_presets_v1";
const SMART_IMAGE_RULES_TEXT_KEY = "reels_smart_image_rules_text_v1";
const SMART_IMAGE_MODIFIERS_KEY = "reels_smart_image_modifiers_v1";
const SMART_IMAGE_USE_MODIFIERS_KEY = "reels_smart_image_use_modifiers_v1";
const THEME_STORAGE_KEY = "reels_theme_id_v2";
const OPTION_CARD_STYLE_KEY = "reels_option_card_style_v1";
const SHOW_OUTRO_STORAGE_KEY = "reels_show_outro_v1";
const OUTRO_SEC_STORAGE_KEY = "reels_outro_sec_v1";
const OUTRO_TITLE_STORAGE_KEY = "reels_outro_title_v2";
const OUTRO_STYLE_STORAGE_KEY = "reels_outro_style_v1";
const OUTRO_CTA_ENABLED_KEY = "reels_outro_cta_enabled_v1";
const OUTRO_CTA_TEXT_KEY = "reels_outro_cta_text_v1";
const SHOW_INTRO_STORAGE_KEY = "reels_show_intro_v1";
const INTRO_SEC_STORAGE_KEY = "reels_intro_sec_v1";
const INTRO_SERIES_STORAGE_KEY = "reels_intro_series_v1";
const INTRO_SUBTITLE_STORAGE_KEY = "reels_intro_subtitle_v1";
const INTRO_TITLE_STORAGE_KEY = "reels_intro_title_v1";
const INTRO_IMAGE_URL_STORAGE_KEY = "reels_intro_image_url_v1";
const INTRO_TRANSPARENT_BG_KEY = "reels_intro_transparent_bg_v1";
const HIDDEN_PARTS_STORAGE_KEY = "reels_hidden_parts_v1";
const SHOW_TOP_HUD_STORAGE_KEY = "reels_show_top_hud_v1";
const OPTION_COUNT_STORAGE_KEY = "reels_option_count_v1";
const CUSTOM_HEADERS_STORAGE_KEY = "reels_custom_headers_v1";

const SMART_IMAGE_RULE_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "white_bg", label: "خلفية بيضاء نقية" },
  { id: "single_full", label: "عنصر واحد كامل بدون قص" },
  { id: "no_text", label: "بدون نصوص أو علامات مائية" },
  { id: "studio", label: "تصوير استوديو واضح" },
];

function getEffectiveReelCard(item: ReelQuestionItem): Flashcard {
  if (item.customImageUrl && item.customImageUrl.trim()) {
    return {
      ...item.card,
      frontImage: item.customImageUrl.trim(),
      frontImagePosition: item.customImagePosition ?? "50 50 1",
      backImage: undefined,
      backImagePosition: undefined,
      autoImageCandidates: undefined,
    };
  }
  return item.card;
}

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
  const idPart = card.id || `${card.frontText || ""}::${card.backText || ""}`;
  const fImg = (card.frontImage || "").trim();
  const bImg = (card.backImage || "").trim();
  return `${idPart}::${fImg}::${bImg}`;
}

interface ReelPresetStyleConfig {
  themeId?: ReelThemeId;
  optionCardStyle?: ReelOptionCardStyleId;
  outroStyle?: ReelOutroStyleId;
  fontId?: ReelFontId;
  optionCount?: number;
  showTopHud?: boolean;
  hiddenParts?: Partial<Record<ReelPartKey, boolean>>;
  transparentImageBg?: boolean;
  imageFitMode?: ReelImageFitMode;
  showImages?: boolean;
  showLogoInVideo?: boolean;
  showContactInVideo?: boolean;
  showFooter?: boolean;
  countdownSec?: number;
  showIntro?: boolean;
  introSec?: number;
  introTransparentBg?: boolean;
  showOutro?: boolean;
  outroSec?: number;
  outroCtaEnabled?: boolean;
  customHeaders?: Record<ReelTemplateId, string>;
}

interface ReelLayoutPreset {
  id: string;
  name: string;
  layout: ReelsLayoutConfig;
  templateId: ReelTemplateId;
  createdAt: number;
  styleConfig?: ReelPresetStyleConfig;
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

function sanitizePresetStyleConfig(raw: unknown): ReelPresetStyleConfig | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const s = raw as Record<string, any>;
  const clean: ReelPresetStyleConfig = {};
  if (typeof s.themeId === "string") clean.themeId = sanitizeThemeId(s.themeId);
  if (typeof s.optionCardStyle === "string" && REEL_OPTION_STYLES.some((o) => o.id === s.optionCardStyle)) {
    clean.optionCardStyle = s.optionCardStyle as ReelOptionCardStyleId;
  }
  if (typeof s.outroStyle === "string" && REEL_OUTRO_STYLES.some((o) => o.id === s.outroStyle)) {
    clean.outroStyle = s.outroStyle as ReelOutroStyleId;
  }
  if (typeof s.fontId === "string" && s.fontId in REEL_FONTS) {
    clean.fontId = s.fontId as ReelFontId;
  }
  if (typeof s.optionCount === "number" && s.optionCount >= 2 && s.optionCount <= 4) {
    clean.optionCount = Math.round(s.optionCount);
  }
  if (typeof s.showTopHud === "boolean") clean.showTopHud = s.showTopHud;
  if (s.hiddenParts && typeof s.hiddenParts === "object") {
    const hp: Partial<Record<ReelPartKey, boolean>> = {};
    (Object.keys(DEFAULT_LAYOUT) as ReelPartKey[]).forEach((k) => {
      if (typeof s.hiddenParts[k] === "boolean") hp[k] = s.hiddenParts[k];
    });
    clean.hiddenParts = hp;
  }
  if (typeof s.transparentImageBg === "boolean") clean.transparentImageBg = s.transparentImageBg;
  if (s.imageFitMode === "contain" || s.imageFitMode === "cover") clean.imageFitMode = s.imageFitMode;
  if (typeof s.showImages === "boolean") clean.showImages = s.showImages;
  if (typeof s.showLogoInVideo === "boolean") clean.showLogoInVideo = s.showLogoInVideo;
  if (typeof s.showContactInVideo === "boolean") clean.showContactInVideo = s.showContactInVideo;
  if (typeof s.showFooter === "boolean") clean.showFooter = s.showFooter;
  if (typeof s.countdownSec === "number" && s.countdownSec >= 1 && s.countdownSec <= 10) {
    clean.countdownSec = s.countdownSec;
  }
  if (typeof s.showIntro === "boolean") clean.showIntro = s.showIntro;
  if (typeof s.introSec === "number" && [1, 1.5, 2, 3].includes(s.introSec)) {
    clean.introSec = s.introSec;
  }
  if (typeof s.introTransparentBg === "boolean") clean.introTransparentBg = s.introTransparentBg;
  if (typeof s.showOutro === "boolean") clean.showOutro = s.showOutro;
  if (typeof s.outroSec === "number" && [2, 3, 4].includes(s.outroSec)) {
    clean.outroSec = s.outroSec;
  }
  if (typeof s.outroCtaEnabled === "boolean") clean.outroCtaEnabled = s.outroCtaEnabled;
  if (s.customHeaders && typeof s.customHeaders === "object") {
    clean.customHeaders = {
      quiz_de_to_ar: typeof s.customHeaders.quiz_de_to_ar === "string" ? s.customHeaders.quiz_de_to_ar : "",
      quiz_ar_to_de: typeof s.customHeaders.quiz_ar_to_de === "string" ? s.customHeaders.quiz_ar_to_de : "",
      quiz_article: typeof s.customHeaders.quiz_article === "string" ? s.customHeaders.quiz_article : "",
    };
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

function encodePresetShareCode(preset: Pick<ReelLayoutPreset, "name" | "templateId" | "layout" | "styleConfig">): string {
  const payload = {
    v: 2,
    name: preset.name,
    templateId: preset.templateId,
    layout: preset.layout,
    ...(preset.styleConfig ? { styleConfig: preset.styleConfig } : {}),
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `ND-PRESET:${b64}`;
}

function decodePresetInput(rawInput: string): ReelLayoutPreset | null {
  try {
    const trimmed = (rawInput || "").trim();
    if (!trimmed) return null;
    let parsed: any = null;
    if (trimmed.startsWith("ND-PRESET:")) {
      const token = trimmed.slice("ND-PRESET:".length).trim().replace(/-/g, "+").replace(/_/g, "/");
      const pad = token.length % 4 === 0 ? "" : "=".repeat(4 - (token.length % 4));
      const bin = atob(token + pad);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const json = new TextDecoder().decode(bytes);
      parsed = JSON.parse(json);
    } else {
      parsed = JSON.parse(trimmed);
    }
    if (!parsed || typeof parsed !== "object" || !parsed.layout) return null;
    const tpl: ReelTemplateId =
      parsed.templateId === "quiz_ar_to_de"
        ? "quiz_ar_to_de"
        : parsed.templateId === "quiz_article"
          ? "quiz_article"
          : "quiz_de_to_ar";
    const cleanName =
      typeof parsed.name === "string" && parsed.name.trim()
        ? parsed.name.trim().slice(0, 60)
        : "بريست مستورد";
    return {
      id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      templateId: tpl,
      layout: sanitizeLayoutConfig(parsed.layout, tpl),
      createdAt: Date.now(),
      styleConfig: sanitizePresetStyleConfig(parsed.styleConfig),
    };
  } catch {
    return null;
  }
}

function loadLayoutPresets(): ReelLayoutPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.id === "string" && typeof p.name === "string" && p.layout)
      .map((p) => {
        const tpl: ReelTemplateId =
          p.templateId === "quiz_ar_to_de"
            ? "quiz_ar_to_de"
            : p.templateId === "quiz_article"
              ? "quiz_article"
              : "quiz_de_to_ar";
        return {
          id: p.id,
          name: p.name,
          templateId: tpl,
          layout: sanitizeLayoutConfig(p.layout, tpl),
          createdAt: typeof p.createdAt === "number" ? p.createdAt : Date.now(),
          styleConfig: sanitizePresetStyleConfig(p.styleConfig),
        };
      });
  } catch {
    return [];
  }
}

function getDefaultLayoutForTemplate(tpl: ReelTemplateId): ReelsLayoutConfig {
  if (tpl === "quiz_ar_to_de") return structuredClone(DEFAULT_LAYOUT_AR_TO_DE);
  if (tpl === "quiz_article") return structuredClone(DEFAULT_LAYOUT_ARTICLE);
  return structuredClone(DEFAULT_LAYOUT);
}

function getLayoutStorageKey(tpl: ReelTemplateId): string {
  if (tpl === "quiz_ar_to_de") return LAYOUT_STORAGE_KEY_AR_TO_DE;
  if (tpl === "quiz_article") return LAYOUT_STORAGE_KEY_ARTICLE;
  return LAYOUT_STORAGE_KEY;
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

function extractGermanArticleAndNoun(card: Flashcard): {
  article: "der" | "die" | "das" | null;
  noun: string;
} {
  const rawFront = stripWordEmojis(card.frontText || "");
  const artRaw = (card.correctArticle || "").trim().toLowerCase();
  const mappedArt: "der" | "die" | "das" | null =
    artRaw === "die-plural" || artRaw === "die"
      ? "die"
      : artRaw === "der"
        ? "der"
        : artRaw === "das"
          ? "das"
          : null;
  const match = rawFront.match(/^(der|die|das)\s+(.+)$/i);
  if (match) {
    const prefixArt = match[1].toLowerCase() as "der" | "die" | "das";
    return {
      article: mappedArt || prefixArt,
      noun: match[2].trim() || rawFront,
    };
  }
  return {
    article: mappedArt,
    noun: rawFront,
  };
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
    code: string;
    label: string;
    isLight: boolean;
    bgTop: string;
    bgBottom: string;
    ambient: string;
    accent: string;
    trackBg: string;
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
  navy_cyan: {
    code: "01",
    label: "كحلي سماوي",
    isLight: false,
    bgTop: "#0B1026",
    bgBottom: "#1B2559",
    ambient: "#2563EB",
    accent: "#1DC8FF",
    trackBg: "rgba(255, 255, 255, 0.18)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(255, 255, 255, 0.18)",
    textPrimary: "#FFFFFF",
    optionBg: "rgba(255, 255, 255, 0.05)",
    optionText: "#FFFFFF",
    correctBg: "#10B981",
    badgeBg: "#1DC8FF",
    badgeText: "#071324",
  },
  emerald_mint: {
    code: "02",
    label: "زمردي نعناعي",
    isLight: false,
    bgTop: "#063B37",
    bgBottom: "#0C594F",
    ambient: "#10B981",
    accent: "#4ADEB7",
    trackBg: "rgba(255, 255, 255, 0.18)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(74, 222, 183, 0.28)",
    textPrimary: "#FFFFFF",
    optionBg: "rgba(255, 255, 255, 0.05)",
    optionText: "#FFFFFF",
    correctBg: "#10B981",
    badgeBg: "#4ADEB7",
    badgeText: "#042F2B",
  },
  warm_sand: {
    code: "03",
    label: "رملي دافئ",
    isLight: true,
    bgTop: "#FFF7ED",
    bgBottom: "#F3DEC5",
    ambient: "#D97706",
    accent: "#9A4322",
    trackBg: "rgba(154, 67, 34, 0.18)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(154, 67, 34, 0.24)",
    textPrimary: "#3E1F14",
    optionBg: "rgba(255, 255, 255, 0.92)",
    optionText: "#3E1F14",
    correctBg: "#16A34A",
    badgeBg: "#9A4322",
    badgeText: "#FFFFFF",
  },
  plum_lavender: {
    code: "04",
    label: "أرجواني ليلي",
    isLight: false,
    bgTop: "#2E1035",
    bgBottom: "#4D2059",
    ambient: "#A855F7",
    accent: "#C490E4",
    trackBg: "rgba(255, 255, 255, 0.18)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(196, 144, 228, 0.28)",
    textPrimary: "#FFFFFF",
    optionBg: "rgba(255, 255, 255, 0.05)",
    optionText: "#FFFFFF",
    correctBg: "#10B981",
    badgeBg: "#C490E4",
    badgeText: "#260C2C",
  },
  royal_gold: {
    code: "05",
    label: "ملكي ذهبي",
    isLight: false,
    bgTop: "#10246B",
    bgBottom: "#1B3B9C",
    ambient: "#3B82F6",
    accent: "#F7D154",
    trackBg: "rgba(255, 255, 255, 0.20)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(255, 255, 255, 0.20)",
    textPrimary: "#FFFFFF",
    optionBg: "rgba(255, 255, 255, 0.06)",
    optionText: "#FFFFFF",
    correctBg: "#10B981",
    badgeBg: "#F7D154",
    badgeText: "#0F172A",
  },
  rose_blush: {
    code: "06",
    label: "وردي ناعم",
    isLight: true,
    bgTop: "#FDF2F5",
    bgBottom: "#F8D8E0",
    ambient: "#DB2777",
    accent: "#91244E",
    trackBg: "rgba(145, 36, 78, 0.18)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(145, 36, 78, 0.22)",
    textPrimary: "#4A1128",
    optionBg: "rgba(255, 255, 255, 0.92)",
    optionText: "#4A1128",
    correctBg: "#16A34A",
    badgeBg: "#91244E",
    badgeText: "#FFFFFF",
  },
  charcoal_copper: {
    code: "07",
    label: "فحمي نحاسي",
    isLight: false,
    bgTop: "#1C1D22",
    bgBottom: "#2B2D35",
    ambient: "#D97706",
    accent: "#E29B65",
    trackBg: "rgba(255, 255, 255, 0.16)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(255, 255, 255, 0.14)",
    textPrimary: "#FFFFFF",
    optionBg: "rgba(255, 255, 255, 0.04)",
    optionText: "#FFFFFF",
    correctBg: "#10B981",
    badgeBg: "#E29B65",
    badgeText: "#1A120B",
  },
  ice_blue: {
    code: "08",
    label: "ثلجي سماوي",
    isLight: true,
    bgTop: "#ECF8FC",
    bgBottom: "#CFEAF4",
    ambient: "#0284C7",
    accent: "#0B6994",
    trackBg: "rgba(11, 105, 148, 0.18)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(11, 105, 148, 0.22)",
    textPrimary: "#0C3347",
    optionBg: "rgba(255, 255, 255, 0.92)",
    optionText: "#0C3347",
    correctBg: "#16A34A",
    badgeBg: "#0B6994",
    badgeText: "#FFFFFF",
  },
  forest_gold: {
    code: "09",
    label: "غابي ذهبي",
    isLight: false,
    bgTop: "#0E2419",
    bgBottom: "#1C3D2C",
    ambient: "#EAB308",
    accent: "#E5B952",
    trackBg: "rgba(255, 255, 255, 0.16)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(229, 185, 82, 0.24)",
    textPrimary: "#FFFFFF",
    optionBg: "rgba(255, 255, 255, 0.04)",
    optionText: "#FFFFFF",
    correctBg: "#10B981",
    badgeBg: "#E5B952",
    badgeText: "#111E15",
  },
  lavender_violet: {
    code: "10",
    label: "لافندر بنفسجي",
    isLight: true,
    bgTop: "#F4EEFC",
    bgBottom: "#DFD2F6",
    ambient: "#7C3AED",
    accent: "#63379E",
    trackBg: "rgba(99, 55, 158, 0.18)",
    cardBg: "#FFFFFF",
    cardBorder: "rgba(99, 55, 158, 0.22)",
    textPrimary: "#2A154A",
    optionBg: "rgba(255, 255, 255, 0.92)",
    optionText: "#2A154A",
    correctBg: "#16A34A",
    badgeBg: "#63379E",
    badgeText: "#FFFFFF",
  },
};

function sanitizeThemeId(raw: string | null): ReelThemeId {
  if (raw && raw in REEL_THEMES) return raw as ReelThemeId;
  if (raw === "dark_neon") return "plum_lavender";
  if (raw === "cartoon_warm") return "warm_sand";
  return "navy_cyan";
}

const REEL_OPTION_STYLES: Array<{
  id: ReelOptionCardStyleId;
  code: string;
  label: string;
}> = [
  { id: "card_01", code: "01", label: "رقم مفتوح" },
  { id: "card_02", code: "02", label: "كبسولة بفاصل" },
  { id: "card_03", code: "03", label: "دائرة مفرغة" },
  { id: "card_04", code: "04", label: "شريط جانبي" },
  { id: "card_05", code: "05", label: "مربع ممتلئ" },
  { id: "card_06", code: "06", label: "طبقة متدرجة" },
  { id: "card_07", code: "07", label: "مربع ناعم" },
  { id: "card_08", code: "08", label: "خط سفلي" },
  { id: "card_09", code: "09", label: "إطار حاد" },
  { id: "card_10", code: "10", label: "كبسولة مزدوجة" },
];

const REEL_OUTRO_STYLES: Array<{
  id: ReelOutroStyleId;
  code: string;
  label: string;
}> = [
  { id: "outro_01", code: "01", label: "بسيط عائم" },
  { id: "outro_02", code: "02", label: "بطاقة زجاجية" },
  { id: "outro_03", code: "03", label: "إطار أبيض" },
  { id: "outro_04", code: "04", label: "كبسولات + شريط" },
  { id: "outro_05", code: "05", label: "صندوق شعار" },
  { id: "outro_06", code: "06", label: "زوايا هندسية" },
  { id: "outro_07", code: "07", label: "كبسولة تواصل" },
  { id: "outro_08", code: "08", label: "بيضاوي للشعار" },
  { id: "outro_09", code: "09", label: "تحفيزي للتعليقات" },
];

const OUTRO_CTA_PRESETS = [
  "كم كلمة عرفت من أصل {N}؟ اكتب رقمك بالتعليقات 👇",
  "كم نقطة جمعت في التحدي؟ شاركنا بالتعليقات 🔥",
  "احفظ الفيديو للمراجعة واكتب أصعب كلمة بالتعليقات 💬",
];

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
  if (templateId === "quiz_article") {
    return extractGermanArticleAndNoun(card).article || "der";
  }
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
  aiWords: string[] = [],
  optionCount: number = 4
): { options: string[]; correctIndex: number } {
  if (templateId === "quiz_article") {
    const art = extractGermanArticleAndNoun(card).article || "der";
    const articleOptions = ["der", "die", "das"];
    return {
      options: articleOptions,
      correctIndex: Math.max(0, articleOptions.indexOf(art)),
    };
  }
  const totalOpts = Math.max(2, Math.min(4, Math.round(optionCount)));
  const neededDistractors = totalOpts - 1;
  const correct = getCardCorrectAnswer(card, templateId, includeArticle);
  const correctLower = correct.toLowerCase();

  let picked: string[] = [];
  if (distractorSource === "ai_bank" && aiWords.length > 0) {
    const aiFiltered = shuffleArray(
      Array.from(new Set(aiWords.map((w) => w.trim()).filter(Boolean))).filter(
        (w) => w.toLowerCase() !== correctLower
      )
    );
    picked = aiFiltered.slice(0, neededDistractors);
  }

  // Strictly pull from folder's own cards (never leave the folder in folder_only mode)
  if (picked.length < neededDistractors) {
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
    const needed = neededDistractors - picked.length;
    picked.push(...shuffleArray(folderPool).slice(0, needed));
  }

  while (picked.length < neededDistractors) {
    picked.push(templateId === "quiz_ar_to_de" ? `Wort ${picked.length + 1}` : `خيار ${picked.length + 1}`);
  }

  const combined = shuffleArray([
    { text: correct, isCorrect: true },
    ...picked.slice(0, neededDistractors).map((t) => ({ text: t, isCorrect: false })),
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
  aiWords: string[],
  optionCount: number = 4
): ReelQuestionItem[] {
  if (templateId === "quiz_article") {
    return items.map((q) => {
      const art = extractGermanArticleAndNoun(q.card).article || "der";
      const opts = ["der", "die", "das"];
      return {
        ...q,
        options: opts,
        correctIndex: Math.max(0, opts.indexOf(art)),
      };
    });
  }
  const totalOpts = Math.max(2, Math.min(4, Math.round(optionCount)));
  const neededDistractors = totalOpts - 1;

  if (distractorSource === "folder_only" || aiWords.length === 0) {
    return items.map((q) => {
      const { options, correctIndex } = buildOptionsForCard(
        q.card,
        folderCards,
        templateId,
        includeArticle,
        "folder_only",
        [],
        totalOpts
      );
      return { ...q, options, correctIndex };
    });
  }

  // Build shuffled cycle deck of AI words so all 50 words distribute fairly without clustering repeats
  let bankQueue = shuffleArray(Array.from(new Set(aiWords.map((w) => w.trim()).filter(Boolean))));
  const slotSeed = Array.from({ length: totalOpts }, (_, i) => i);
  let slotCycle = shuffleArray(slotSeed);
  let slotIdx = 0;

  return items.map((q) => {
    const correct = getCardCorrectAnswer(q.card, templateId, includeArticle);
    const correctLower = correct.toLowerCase();
    const chosen: string[] = [];

    let guard = 0;
    while (chosen.length < neededDistractors && guard < bankQueue.length * 3 + 20) {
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

    // Only fill from folderCards if AI bank happened to have fewer unique distractors
    if (chosen.length < neededDistractors) {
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
      chosen.push(...shuffleArray(folderPool).slice(0, neededDistractors - chosen.length));
    }
    while (chosen.length < neededDistractors) {
      chosen.push(templateId === "quiz_ar_to_de" ? `Wort ${chosen.length + 1}` : `خيار ${chosen.length + 1}`);
    }

    if (slotIdx >= slotCycle.length) {
      slotCycle = shuffleArray(slotSeed);
      slotIdx = 0;
    }
    const targetCorrectSlot = slotCycle[slotIdx++];
    const options: string[] = [];
    let dPtr = 0;
    for (let i = 0; i < totalOpts; i++) {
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
  bctx.globalAlpha = theme.isLight ? 0.08 : 0.07;
  bctx.fillStyle = theme.ambient;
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

function getCenteredTextY(ctx: CanvasRenderingContext2D, text: string, targetCenterY: number): number {
  const m = ctx.measureText(text);
  if (
    typeof m.actualBoundingBoxAscent === "number" &&
    typeof m.actualBoundingBoxDescent === "number" &&
    (m.actualBoundingBoxAscent > 0 || m.actualBoundingBoxDescent > 0)
  ) {
    return targetCenterY - (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2;
  }
  return targetCenterY;
}

function trimImageTransparentBounds(img: HTMLImageElement, maxDim = 256): { dataUrl: string; hadExtraPadding: boolean } | null {
  try {
    const sw = img.naturalWidth;
    const sh = img.naturalHeight;
    if (!sw || !sh) return null;
    const scanScale = Math.min(1, 512 / Math.max(sw, sh));
    const cw = Math.max(1, Math.round(sw * scanScale));
    const ch = Math.max(1, Math.round(sh * scanScale));
    const scanCanvas = document.createElement("canvas");
    scanCanvas.width = cw;
    scanCanvas.height = ch;
    const sctx = scanCanvas.getContext("2d");
    if (!sctx) return null;
    sctx.drawImage(img, 0, 0, cw, ch);
    const { data } = sctx.getImageData(0, 0, cw, ch);
    let minX = cw;
    let minY = ch;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < ch; y++) {
      const rowOffset = y * cw * 4;
      for (let x = 0; x < cw; x++) {
        if (data[rowOffset + x * 4 + 3] > 8) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;
    const hadExtraPadding = minX > 1 || minY > 1 || maxX < cw - 2 || maxY < ch - 2;
    const srcX = Math.floor(minX / scanScale);
    const srcY = Math.floor(minY / scanScale);
    const srcW = Math.max(1, Math.min(sw - srcX, Math.ceil((maxX - minX + 1) / scanScale)));
    const srcH = Math.max(1, Math.min(sh - srcY, Math.ceil((maxY - minY + 1) / scanScale)));
    const outScale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const tw = Math.max(1, Math.round(srcW * outScale));
    const th = Math.max(1, Math.round(srcH * outScale));
    const outCanvas = document.createElement("canvas");
    outCanvas.width = tw;
    outCanvas.height = th;
    const octx = outCanvas.getContext("2d");
    if (!octx) return null;
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = "high";
    octx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, tw, th);
    return { dataUrl: outCanvas.toDataURL("image/png"), hadExtraPadding };
  } catch {
    return null;
  }
}

function drawWhatsAppIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  customLogo?: HTMLImageElement | null
) {
  if (customLogo && customLogo.complete && customLogo.naturalWidth > 0) {
    ctx.save();
    const maxBox = radius * 2.15;
    const ratio = Math.min(maxBox / customLogo.naturalWidth, maxBox / customLogo.naturalHeight);
    const dw = customLogo.naturalWidth * ratio;
    const dh = customLogo.naturalHeight * ratio;
    ctx.drawImage(customLogo, cx - dw / 2, cy - dh / 2, dw, dh);
    ctx.restore();
    return;
  }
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
    outroStyle?: ReelOutroStyleId;
    fontId?: ReelFontId;
    pageHandle: string;
    loadedLogo: HTMLImageElement | null;
    loadedWhatsappLogo?: HTMLImageElement | null;
    whatsappNumber: string;
    outroTitle: string;
    totalSlides: number;
    transparentImageBg?: boolean;
    showTopHud?: boolean;
    outroCtaEnabled?: boolean;
    outroCtaText?: string;
  }
) {
  const {
    outroElapsed,
    themeId,
    outroStyle = "outro_01",
    fontId = "alexandria",
    pageHandle,
    loadedLogo,
    loadedWhatsappLogo = null,
    whatsappNumber,
    outroTitle,
    totalSlides,
    showTopHud = true,
    outroCtaEnabled = true,
    outroCtaText = "",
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

  // Completed top progress bar segments (RTL aligned) — respects showTopHud
  if (showTopHud) {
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
  const cleanTitle = outroTitle.trim();
  const resolvedCtaText = outroCtaEnabled
    ? (outroCtaText.trim() || `كم كلمة عرفت من أصل ${totalSlides}؟ اكتب رقمك بالتعليقات 👇`).replace(
        /\{N\}/gi,
        String(totalSlides)
      )
    : "";

  const drawCtaBanner = (cy: number, maxW = 840) => {
    if (!resolvedCtaText) return;
    ctx.save();
    let fSize = 32;
    while (fSize > 22) {
      ctx.font = `800 ${fSize}px ${fontStack}`;
      if (ctx.measureText(resolvedCtaText).width <= maxW - 88) break;
      fSize -= 2;
    }
    const textW = Math.min(maxW - 84, ctx.measureText(resolvedCtaText).width);
    const pillW = Math.min(maxW, Math.max(460, textW + 96));
    const pillH = 74;
    const pillX = W / 2 - pillW / 2;
    const pillY = cy - pillH / 2;

    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fill();

    ctx.fillStyle = theme.badgeText || "#0F172A";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    ctx.fillText(resolvedCtaText, W / 2, getCenteredTextY(ctx, resolvedCtaText, cy), pillW - 56);
    ctx.restore();
  };

  const drawLogoCentered = (cyCenter: number, maxW: number, maxH: number, fallbackInk: string) => {
    if (hasLogo && loadedLogo) {
      const ratio = Math.min(maxW / loadedLogo.naturalWidth, maxH / loadedLogo.naturalHeight);
      const dw = loadedLogo.naturalWidth * ratio;
      const dh = loadedLogo.naturalHeight * ratio;
      ctx.drawImage(loadedLogo, W / 2 - dw / 2, cyCenter - dh / 2, dw, dh);
    } else {
      ctx.fillStyle = fallbackInk;
      ctx.font = `800 54px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "ltr";
      ctx.fillText(cleanHandle || "@brand", W / 2, cyCenter, maxW);
    }
  };

  const drawAccentDash = (cy: number, width = 84) => {
    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, W / 2 - width / 2, cy - 2, width, 4, 2);
    ctx.fill();
  };

  const drawPhoneInline = (cy: number, color: string, fontSize = 36, maxW = 680) => {
    if (!cleanPhone) return;
    ctx.font = `700 ${fontSize}px ${fontStack}`;
    const txtW = Math.min(maxW - 60, ctx.measureText(cleanPhone).width);
    const iconR = Math.round(fontSize * 0.44);
    const gap = 14;
    const totalW = iconR * 2 + gap + txtW;
    const startX = W / 2 - totalW / 2;
    drawWhatsAppIcon(ctx, startX + iconR, cy, iconR, loadedWhatsappLogo);
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    const alignedY = getCenteredTextY(ctx, cleanPhone, cy);
    ctx.fillText(cleanPhone, startX + iconR * 2 + gap, alignedY, txtW + 4);
  };

  const drawHandleInline = (cy: number, color: string, fontSize = 38, maxW = 680) => {
    if (!cleanHandle) return;
    ctx.fillStyle = color;
    ctx.font = `700 ${fontSize}px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    ctx.fillText(cleanHandle, W / 2, cy, maxW);
  };

  const drawTitleInline = (cy: number, color: string, fontSize = 34, maxW = 720) => {
    if (!cleanTitle) return;
    ctx.fillStyle = color;
    ctx.font = `700 ${fontSize}px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    ctx.fillText(cleanTitle, W / 2, cy, maxW);
  };

  // Compute compact balanced vertical layout centered cleanly around H / 2
  const logoBlockH = hasLogo ? 310 : 90;
  const titleBlockH = cleanTitle ? 54 : 0;
  const handleBlockH = cleanHandle ? 56 : 0;
  const phoneBlockH = cleanPhone ? 56 : 0;
  const dividerH = cleanHandle || cleanPhone || cleanTitle ? 48 : 0;
  const centerOffset = showTopHud ? 26 : 0;

  if (outroStyle === "outro_09") {
    // 09: Motivational Comment Challenge Card + Brand Info
    const ctaMainText =
      resolvedCtaText || `كم كلمة عرفت من أصل ${totalSlides}؟ اكتب رقمك بالتعليقات 👇`;
    const cardW = 840;
    const cardH = 440;
    const brandHeight = (hasLogo ? 190 : 0) + (cleanHandle ? 52 : 0) + (cleanPhone ? 52 : 0);
    const totalH = cardH + (brandHeight > 0 ? 54 + brandHeight : 0);
    const startTop = H / 2 + centerOffset - totalH / 2;

    // Glowing motivational challenge card
    const cardX = W / 2 - cardW / 2;
    const cardY = startTop;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.16)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = theme.isLight ? "#FFFFFF" : "rgba(255,255,255,0.10)";
    drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 42);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 4;
    ctx.strokeStyle = theme.accent;
    ctx.stroke();
    ctx.restore();

    // Challenge score pill inside top of card
    const pillLabel = `تحدي ${totalSlides} أسئلة`;
    ctx.font = `800 30px ${fontStack}`;
    const pillW = Math.max(250, ctx.measureText(pillLabel).width + 68);
    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, W / 2 - pillW / 2, cardY + 42, pillW, 56, 28);
    ctx.fill();
    ctx.fillStyle = theme.badgeText || "#0F172A";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    ctx.fillText(pillLabel, W / 2, getCenteredTextY(ctx, pillLabel, cardY + 70));

    // Main motivational prompt wrapped inside card
    ctx.fillStyle = theme.isLight ? "#0F172A" : theme.textPrimary;
    let promptSize = 50;
    while (promptSize > 32) {
      ctx.font = `800 ${promptSize}px ${fontStack}`;
      if (ctx.measureText(ctaMainText).width <= cardW - 96) break;
      promptSize -= 4;
    }
    const promptLines = wrapCanvasText(ctx, ctaMainText, cardW - 90, 3);
    const lineH = promptSize * 1.24;
    const textMidY = cardY + 225;
    const firstLineY = textMidY - ((promptLines.length - 1) * lineH) / 2;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    promptLines.forEach((ln, idx) => {
      ctx.fillText(ln, W / 2, firstLineY + idx * lineH, cardW - 76);
    });

    // Bottom comment prompt strip inside card
    const subPrompt = cleanTitle || "💬 ننتظر إجابتك بالتعليقات!";
    ctx.fillStyle = theme.accent;
    ctx.font = `800 32px ${fontStack}`;
    ctx.fillText(subPrompt, W / 2, cardY + cardH - 54, cardW - 80);

    // Brand Logo / Handle / Phone neatly underneath
    if (brandHeight > 0) {
      let curY = cardY + cardH + 54;
      if (hasLogo && loadedLogo) {
        drawLogoCentered(curY + 88, 340, 165, theme.textPrimary);
        curY += 190;
      }
      if (cleanHandle) {
        drawHandleInline(curY + 26, theme.textPrimary, 36, 720);
        curY += 52;
      }
      if (cleanPhone) {
        drawPhoneInline(curY + 26, theme.textPrimary, 34, 720);
      }
    }
  } else if (outroStyle === "outro_02" || outroStyle === "outro_03") {
    // 02: Glassmorphic card | 03: Crisp white classic card wrapping Logo + Divider + Contact
    const isWhiteCard = outroStyle === "outro_03";
    const cardW = 780;
    const innerH = logoBlockH + dividerH + titleBlockH + handleBlockH + phoneBlockH;
    const cardH = Math.max(460, innerH + 170);
    const cardX = W / 2 - cardW / 2;
    const cardY = H / 2 + centerOffset - cardH / 2 - (resolvedCtaText ? 54 : 0);

    ctx.save();
    if (isWhiteCard) {
      ctx.shadowColor = "rgba(0,0,0,0.08)";
      ctx.shadowBlur = 20;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = theme.cardBg;
      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 20);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.cardBorder;
      ctx.stroke();
    } else {
      ctx.fillStyle = theme.isLight ? "rgba(255,255,255,0.62)" : "rgba(255,255,255,0.08)";
      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 56);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.cardBorder;
      ctx.stroke();
    }
    ctx.restore();

    const ink = isWhiteCard ? "#0F172A" : theme.textPrimary;
    let curY = cardY + (cardH - innerH) / 2;
    drawLogoCentered(curY + logoBlockH / 2, 460, 290, ink);
    curY += logoBlockH;

    if (dividerH > 0) {
      drawAccentDash(curY + dividerH / 2, 84);
      curY += dividerH;
    }
    if (cleanTitle) {
      drawTitleInline(curY + titleBlockH / 2, ink, 34, cardW - 80);
      curY += titleBlockH;
    }
    if (cleanHandle) {
      drawHandleInline(curY + handleBlockH / 2, ink, 38, cardW - 80);
      curY += handleBlockH;
    }
    if (cleanPhone) {
      drawPhoneInline(curY + phoneBlockH / 2, ink, 36, cardW - 80);
    }
    if (resolvedCtaText) {
      drawCtaBanner(cardY + cardH + 74);
    }
  } else if (outroStyle === "outro_04") {
    // 04: Left vertical accent line + Logo + Outlined capsule pills for handle & WhatsApp
    const pillH = 74;
    const pillGap = 18;
    const pillsCount = (cleanHandle ? 1 : 0) + (cleanPhone ? 1 : 0);
    const pillsTotalH = pillsCount > 0 ? pillsCount * pillH + (pillsCount - 1) * pillGap : 0;
    const totalH = logoBlockH + (cleanTitle ? 62 : 0) + (pillsTotalH > 0 ? 44 + pillsTotalH : 0);
    const topY = H / 2 + centerOffset - totalH / 2 - (resolvedCtaText ? 54 : 0);

    // Vertical left accent line
    const barH = Math.max(460, totalH + 110);
    ctx.fillStyle = theme.accent;
    drawRoundedRect(ctx, 118, H / 2 + centerOffset - barH / 2 - (resolvedCtaText ? 54 : 0), 7, barH, 3.5);
    ctx.fill();

    let curY = topY;
    drawLogoCentered(curY + logoBlockH / 2, 460, 290, theme.textPrimary);
    curY += logoBlockH;

    if (cleanTitle) {
      curY += 10;
      drawTitleInline(curY + 26, theme.textPrimary, 34, 700);
      curY += 52;
    }

    if (pillsTotalH > 0) {
      curY += 44;
      const pillW = 540;
      const pillX = W / 2 - pillW / 2;

      if (cleanHandle) {
        ctx.fillStyle = theme.optionBg;
        drawRoundedRect(ctx, pillX, curY, pillW, pillH, pillH / 2);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = theme.cardBorder;
        ctx.stroke();
        drawHandleInline(curY + pillH / 2, theme.textPrimary, 34, pillW - 56);
        curY += pillH + pillGap;
      }

      if (cleanPhone) {
        ctx.fillStyle = theme.optionBg;
        drawRoundedRect(ctx, pillX, curY, pillW, pillH, pillH / 2);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = theme.cardBorder;
        ctx.stroke();
        drawPhoneInline(curY + pillH / 2, theme.textPrimary, 33, pillW - 56);
      }
    }
    if (resolvedCtaText) {
      drawCtaBanner(topY + totalH + 92);
    }
  } else if (outroStyle === "outro_05" || outroStyle === "outro_08") {
    // 05: White rounded rectangle behind logo | 08: White full-pill oval behind logo
    const isOval = outroStyle === "outro_08";
    const boxW = isOval ? 670 : 650;
    const boxH = isOval ? 360 : 380;
    const contactH = (cleanTitle ? 56 : 0) + (cleanHandle ? 56 : 0) + (cleanPhone ? 56 : 0);
    const midGap = contactH > 0 ? (isOval ? 68 : 54) : 0;
    const totalH = boxH + midGap + contactH;
    const topY = H / 2 + centerOffset - totalH / 2 - (resolvedCtaText ? 54 : 0);

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.08)";
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 5;
    ctx.fillStyle = "#FFFFFF";
    drawRoundedRect(ctx, W / 2 - boxW / 2, topY, boxW, boxH, isOval ? boxH / 2 : 44);
    ctx.fill();
    ctx.restore();

    drawLogoCentered(topY + boxH / 2, boxW - 140, boxH - 90, "#0F172A");

    let curY = topY + boxH;
    if (isOval && contactH > 0) {
      drawAccentDash(curY + 34, 54);
    }
    curY += midGap;

    if (cleanTitle) {
      drawTitleInline(curY + 28, theme.textPrimary, 34, 720);
      curY += 56;
    }
    if (cleanHandle) {
      drawHandleInline(curY + 28, theme.textPrimary, 38, 720);
      curY += 56;
    }
    if (cleanPhone) {
      drawPhoneInline(curY + 28, theme.textPrimary, 36, 720);
    }
    if (resolvedCtaText) {
      drawCtaBanner(topY + totalH + 86);
    }
  } else if (outroStyle === "outro_07") {
    // 07: Floating Logo + White rounded bottom card holding handle & phone
    const cardContentH = (cleanTitle ? 54 : 0) + (cleanHandle ? 56 : 0) + (cleanPhone ? 56 : 0);
    const hasContactCard = cardContentH > 0;
    const cardW = 760;
    const cardH = Math.max(176, cardContentH + 84);
    const gap = hasContactCard ? 54 : 0;
    const totalH = logoBlockH + gap + (hasContactCard ? cardH : 0);
    const topY = H / 2 + centerOffset - totalH / 2 - (resolvedCtaText ? 54 : 0);

    drawLogoCentered(topY + logoBlockH / 2, 460, 290, theme.textPrimary);

    if (hasContactCard) {
      const cardY = topY + logoBlockH + gap;
      const cardX = W / 2 - cardW / 2;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.08)";
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 5;
      ctx.fillStyle = "#FFFFFF";
      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 34);
      ctx.fill();
      ctx.restore();

      let curY = cardY + (cardH - cardContentH) / 2;
      if (cleanTitle) {
        drawTitleInline(curY + 27, "#0F172A", 33, cardW - 80);
        curY += 54;
      }
      if (cleanHandle) {
        drawHandleInline(curY + 28, "#0F172A", 38, cardW - 80);
        curY += 56;
      }
      if (cleanPhone) {
        drawPhoneInline(curY + 28, "#0F172A", 36, cardW - 80);
      }
    }
    if (resolvedCtaText) {
      drawCtaBanner(topY + totalH + 86);
    }
  } else {
    // 01: Minimal floating | 06: Geometric diagonal L-brackets framing minimal floating
    const innerH = logoBlockH + dividerH + titleBlockH + handleBlockH + phoneBlockH;
    const topY = H / 2 + centerOffset - innerH / 2 - (resolvedCtaText ? 54 : 0);

    if (outroStyle === "outro_06") {
      const frameLeft = 148;
      const frameRight = W - 148;
      const frameTop = topY - 46;
      const frameBot = topY + innerH + 46;
      const arm = 96;
      ctx.save();
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      // Top-left L corner
      ctx.beginPath();
      ctx.moveTo(frameLeft, frameTop + arm);
      ctx.lineTo(frameLeft, frameTop);
      ctx.lineTo(frameLeft + arm, frameTop);
      ctx.stroke();
      // Bottom-right L corner
      ctx.beginPath();
      ctx.moveTo(frameRight - arm, frameBot);
      ctx.lineTo(frameRight, frameBot);
      ctx.lineTo(frameRight, frameBot - arm);
      ctx.stroke();
      ctx.restore();
    }

    let curY = topY;
    drawLogoCentered(curY + logoBlockH / 2, 460, 290, theme.textPrimary);
    curY += logoBlockH;

    if (dividerH > 0) {
      drawAccentDash(curY + dividerH / 2, 84);
      curY += dividerH;
    }
    if (cleanTitle) {
      drawTitleInline(curY + titleBlockH / 2, theme.textPrimary, 34, 720);
      curY += titleBlockH;
    }
    if (cleanHandle) {
      drawHandleInline(curY + handleBlockH / 2, theme.textPrimary, 38, 720);
      curY += handleBlockH;
    }
    if (cleanPhone) {
      drawPhoneInline(curY + phoneBlockH / 2, theme.textPrimary, 36, 720);
    }
    if (resolvedCtaText) {
      drawCtaBanner(topY + innerH + 90);
    }
  }

  ctx.restore();
}

// Preview-only Safe Zone HUD Guide for Instagram Reels & TikTok (never exported in MP4)
function drawSafeZoneOverlay(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();

  // Top blocked HUD zone (camera notch, status bar, back/audio UI)
  const topLimit = 220;
  ctx.fillStyle = "rgba(244, 63, 94, 0.16)";
  ctx.fillRect(0, 0, W, topLimit);

  // Bottom blocked HUD zone (username, captions, hashtags, progress bar)
  const bottomStart = 1480;
  ctx.fillStyle = "rgba(244, 63, 94, 0.16)";
  ctx.fillRect(0, bottomStart, W, H - bottomStart);

  // Right-side social buttons zone (Like, Comment, Bookmark, Share)
  const rightDangerX = 910;
  const rightDangerTop = 940;
  ctx.fillStyle = "rgba(244, 63, 94, 0.14)";
  ctx.fillRect(rightDangerX, rightDangerTop, W - rightDangerX, bottomStart - rightDangerTop);

  // Left margin strip
  const leftSafeX = 52;
  ctx.fillStyle = "rgba(244, 63, 94, 0.10)";
  ctx.fillRect(0, topLimit, leftSafeX, bottomStart - topLimit);

  // Ghost social icons along right side so creator sees button overlap clearly
  [1040, 1165, 1290, 1410].forEach((iy) => {
    ctx.beginPath();
    ctx.arc(995, iy, 32, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.18)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(244, 63, 94, 0.65)";
    ctx.stroke();
  });

  // Safe interior dashed green frame
  ctx.setLineDash([16, 10]);
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = "rgba(52, 211, 153, 0.90)";
  ctx.strokeRect(leftSafeX, topLimit, rightDangerX - leftSafeX, bottomStart - topLimit);
  ctx.setLineDash([]);

  // Clean RTL Arabic guide labels
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.direction = "rtl";
  ctx.font = "800 26px 'Cairo', 'Alexandria', sans-serif";

  ctx.fillStyle = "rgba(255, 228, 230, 0.95)";
  ctx.fillText("منطقة الواجهة العلوية (تجنّب وضع نصوص هنا)", W / 2, 110);
  ctx.fillText("منطقة الوصف والهاشتاغات — Reels / TikTok", (W - 140) / 2, 1710);

  // Top-left safe badge
  const badgeW = 280;
  const badgeH = 44;
  ctx.fillStyle = "rgba(16, 185, 129, 0.90)";
  drawRoundedRect(ctx, leftSafeX + 14, topLimit + 14, badgeW, badgeH, 12);
  ctx.fill();
  ctx.fillStyle = "#042F2E";
  ctx.font = "800 22px 'Cairo', 'Alexandria', sans-serif";
  ctx.fillText("المنطقة الآمنة 100%", leftSafeX + 14 + badgeW / 2, topLimit + 36);

  ctx.restore();
}

function drawIntroFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  params: {
    introElapsed: number;
    themeId: ReelThemeId;
    fontId?: ReelFontId;
    seriesLabel: string;
    subtitleLabel: string;
    topicTitle: string;
    introImage: HTMLImageElement | null;
    loadedLogo: HTMLImageElement | null;
    pageHandle: string;
    introTransparentBg?: boolean;
  }
) {
  const {
    themeId,
    fontId = "alexandria",
    seriesLabel,
    subtitleLabel,
    topicTitle,
    introImage,
    loadedLogo,
    pageHandle,
    introTransparentBg = false,
  } = params;
  const fontStack = (REEL_FONTS[fontId] || REEL_FONTS.alexandria).stack;
  const theme = REEL_THEMES[themeId];

  // Static cached background (matches quiz slides seamlessly)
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

  ctx.save();

  const cleanSeries = seriesLabel.trim();
  const cleanSub = subtitleLabel.trim();
  const cleanTopic = topicTitle.trim();

  // 1. Small Series Headline
  if (cleanSeries) {
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `700 44px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    ctx.fillText(cleanSeries, W / 2, 412, W - 140);
  }

  // 2. Accent Language / Category Subtitle
  if (cleanSub) {
    ctx.fillStyle = theme.accent;
    ctx.font = `800 34px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    ctx.fillText(cleanSub, W / 2, 486, W - 160);
  }

  // 3. Big Bold Topic Name
  if (cleanTopic) {
    ctx.fillStyle = theme.textPrimary;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    let topicFont = 108;
    while (topicFont > 52) {
      ctx.font = `800 ${topicFont}px ${fontStack}`;
      if (ctx.measureText(cleanTopic).width <= W - 150) break;
      topicFont -= 4;
    }
    const topicLines = wrapCanvasText(ctx, cleanTopic, W - 150, 2);
    const lineH = topicFont * 1.15;
    const topicCenterY = topicLines.length > 1 ? 616 : 620;
    const startY = topicCenterY - ((topicLines.length - 1) * lineH) / 2;
    topicLines.forEach((line, idx) => {
      ctx.fillText(line, W / 2, startY + idx * lineH, W - 130);
    });
  }

  // 4. Centered Square Cover Image (Soft pastel-tinted frame matching template, or transparent PNG)
  const boxSize = 540;
  const bx = W / 2 - boxSize / 2;
  const by = 742;
  const hasIntroImg = Boolean(introImage && introImage.complete && introImage.naturalWidth > 0);

  if (hasIntroImg && introImage) {
    ctx.save();
    if (introTransparentBg) {
      const ratio = Math.min(boxSize / introImage.naturalWidth, boxSize / introImage.naturalHeight);
      const dw = introImage.naturalWidth * ratio;
      const dh = introImage.naturalHeight * ratio;
      const dx = W / 2 - dw / 2;
      const dy = by + (boxSize - dh) / 2;
      ctx.shadowColor = theme.isLight ? "rgba(0,0,0,0.08)" : "rgba(0,0,0,0.16)";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      drawRoundedRect(ctx, dx, dy, dw, dh, 20);
      ctx.clip();
      ctx.drawImage(introImage, dx, dy, dw, dh);
      ctx.shadowColor = "transparent";
    } else {
      ctx.shadowColor = "rgba(0,0,0,0.08)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = theme.isLight ? "#FFFFFF" : "rgba(255,255,255,0.92)";
      drawRoundedRect(ctx, bx, by, boxSize, boxSize, 20);
      ctx.fill();
      ctx.shadowColor = "transparent";

      const aspect = introImage.naturalWidth / introImage.naturalHeight;
      const isNearSquare = aspect >= 0.72 && aspect <= 1.38;
      const pad = isNearSquare ? 18 : 0;
      const inner = boxSize - pad * 2;
      const ix = bx + pad;
      const iy = by + pad;
      ctx.save();
      drawRoundedRect(ctx, ix, iy, inner, inner, isNearSquare ? 14 : 20);
      ctx.clip();
      const scale = isNearSquare
        ? Math.min(inner / introImage.naturalWidth, inner / introImage.naturalHeight)
        : Math.max(inner / introImage.naturalWidth, inner / introImage.naturalHeight);
      const dw = introImage.naturalWidth * scale;
      const dh = introImage.naturalHeight * scale;
      ctx.drawImage(introImage, ix + (inner - dw) / 2, iy + (inner - dh) / 2, dw, dh);
      ctx.restore();
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.fillStyle = theme.isLight ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.08)";
    drawRoundedRect(ctx, bx, by, boxSize, boxSize, 24);
    ctx.fill();
    ctx.setLineDash([12, 10]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = theme.cardBorder;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `700 32px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    ctx.fillText("اختر صورة المقدمة من البحث", W / 2, by + boxSize / 2, boxSize - 60);
    ctx.restore();
  }

  // 5. Bottom Brand Logo (or subtle page handle if no logo)
  const hasLogo = Boolean(loadedLogo && loadedLogo.complete && loadedLogo.naturalWidth > 0);
  const logoCenterY = 1435;
  if (hasLogo && loadedLogo) {
    const maxW = 260;
    const maxH = 165;
    const ratio = Math.min(maxW / loadedLogo.naturalWidth, maxH / loadedLogo.naturalHeight);
    const dw = loadedLogo.naturalWidth * ratio;
    const dh = loadedLogo.naturalHeight * ratio;
    ctx.save();
    ctx.shadowColor = theme.isLight ? "rgba(0,0,0,0.06)" : "rgba(0,0,0,0.14)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.drawImage(loadedLogo, W / 2 - dw / 2, logoCenterY - dh / 2, dw, dh);
    ctx.restore();
  } else if (pageHandle.trim()) {
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `700 34px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "ltr";
    ctx.fillText(pageHandle.trim(), W / 2, logoCenterY, 540);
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
    optionCardStyle?: ReelOptionCardStyleId;
    templateId?: ReelTemplateId;
    fontId?: ReelFontId;
    pageHandle: string;
    loadedImage: HTMLImageElement | null;
    loadedLogo?: HTMLImageElement | null;
    loadedWhatsappLogo?: HTMLImageElement | null;
    showLogoInVideo?: boolean;
    showContactInVideo?: boolean;
    showFooter?: boolean;
    transparentImageBg?: boolean;
    imageFitMode?: ReelImageFitMode;
    whatsappNumber?: string;
    layout: ReelsLayoutConfig;
    selectedParts?: ReelPartKey[];
    showCenterGuide?: boolean;
    hiddenParts?: Partial<Record<ReelPartKey, boolean>>;
    showTopHud?: boolean;
    customHeaderText?: string;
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
    optionCardStyle = "card_05",
    templateId = "quiz_de_to_ar",
    fontId = "alexandria",
    pageHandle,
    loadedImage,
    loadedLogo = null,
    loadedWhatsappLogo = null,
    showLogoInVideo = false,
    showContactInVideo = false,
    showFooter = false,
    transparentImageBg = true,
    imageFitMode = "contain",
    whatsappNumber = "",
    layout,
    selectedParts = [],
    showCenterGuide = false,
    hiddenParts = {},
    showTopHud = true,
    customHeaderText = "",
  } = params;

  const fontStack = (REEL_FONTS[fontId] || REEL_FONTS.alexandria).stack;
  const theme = REEL_THEMES[themeId];
  const isArticleQuiz = templateId === "quiz_article";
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
    ctx.globalAlpha = theme.isLight ? 0.08 : 0.07;
    ctx.fillStyle = theme.ambient;
    ctx.beginPath();
    ctx.arc(W * 0.88, H * 0.14, 280, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(W * 0.1, H * 0.84, 300, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 2. Fixed Top-Right Question Counter HUD + RTL Segmented Progress Bar
  if (showTopHud) {
    ctx.save();
    ctx.fillStyle = theme.textPrimary;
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
      ctx.fillStyle = theme.trackBg;
      drawRoundedRect(ctx, sx, segY, segW, 12, 6);
      ctx.fill();

      const fillRatio = i < slideIndex ? 1 : i === slideIndex ? currentSlideRatio : 0;
      if (fillRatio > 0) {
        ctx.fillStyle = theme.accent;
        drawRoundedRect(ctx, sx + segW * (1 - fillRatio), segY, segW * fillRatio, 12, 6);
        ctx.fill();
      }
    }
  }

  // 3. PART: HEADER (Clean centered question headline with custom override support)
  if (!hiddenParts.header) {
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

    ctx.fillStyle = theme.textPrimary;
    const defaultHeadline = isArticleQuiz
      ? "ما أداة التعريف الصحيحة؟"
      : templateId === "quiz_ar_to_de"
        ? "شنو اسمها بالألمانية؟"
        : "ما معنى هذه الكلمة؟";
    const headlineText = (customHeaderText || "").trim() || defaultHeadline;
    let headlineSize = Math.round(66 * Math.min(1.4, Math.max(0.68, hScale)));
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    while (headlineSize > 34) {
      ctx.font = `800 ${headlineSize}px ${fontStack}`;
      if (ctx.measureText(headlineText).width <= rawW - 28) break;
      headlineSize -= 4;
    }
    const headlineLines = wrapCanvasText(ctx, headlineText, rawW - 28, 2);
    const headLineH = headlineSize * 1.18;
    const headStartY = rawH / 2 - ((headlineLines.length - 1) * headLineH) / 2;
    headlineLines.forEach((line, idx) => {
      ctx.fillText(line, 0, headStartY + idx * headLineH, rawW - 24);
    });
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

  // 4a. PART: WORD IMAGE (Respects Front/Back Card Editor Zoom & Pan Position + White Stroke/Frame Toggle)
  if (!hiddenParts.wordImage && hasImg && loadedImage) {
    const t = layout.wordImage;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const baseSquare = 560;
    const imgBoxW = Math.max(150, Math.min(960, Math.round(baseSquare * wScale)));
    const imgBoxH = Math.max(150, Math.min(820, Math.round(baseSquare * hScale)));

    const effectiveCard = getEffectiveReelCard(item);
    const activePosStr =
      effectiveCard.frontImage && effectiveCard.frontImage.trim()
        ? effectiveCard.frontImagePosition
        : effectiveCard.backImage && effectiveCard.backImage.trim()
          ? effectiveCard.backImagePosition
          : undefined;
    const posParts = (activePosStr || "").trim().split(/\s+/);
    const rawX = parseFloat(posParts[0] || "50");
    const rawY = parseFloat(posParts[1] || "50");
    const rawZ = parseFloat(posParts[2] || "1");
    const posX = Number.isFinite(rawX) ? Math.max(0, Math.min(100, rawX)) : 50;
    const posY = Number.isFinite(rawY) ? Math.max(0, Math.min(100, rawY)) : 50;
    const imgZoom = Number.isFinite(rawZ) ? Math.max(1, Math.min(4, rawZ)) : 1;
    const hasCustomCrop =
      Boolean(activePosStr && activePosStr.trim()) &&
      (Math.abs(imgZoom - 1) > 0.01 || Math.abs(posX - 50) > 0.5 || Math.abs(posY - 50) > 0.5);

    const drawFramedPositionedImage = (
      bx: number,
      by: number,
      bw: number,
      bh: number,
      radius: number
    ) => {
      ctx.save();
      drawRoundedRect(ctx, bx, by, bw, bh, radius);
      ctx.clip();
      const useContain = imageFitMode === "contain";
      const fitScale = useContain
        ? Math.min(bw / loadedImage.naturalWidth, bh / loadedImage.naturalHeight)
        : Math.max(bw / loadedImage.naturalWidth, bh / loadedImage.naturalHeight);
      const baseW = loadedImage.naturalWidth * fitScale;
      const baseH = loadedImage.naturalHeight * fitScale;
      const offsetX = useContain ? (bw - baseW) / 2 : (bw - baseW) * (posX / 100);
      const offsetY = useContain ? (bh - baseH) / 2 : (bh - baseH) * (posY / 100);
      if (Math.abs(imgZoom - 1) > 0.005) {
        const txPx = (((50 - posX) * (imgZoom - 1)) / 100) * bw;
        const tyPx = (((50 - posY) * (imgZoom - 1)) / 100) * bh;
        ctx.translate(bx + bw / 2, by + bh / 2);
        ctx.scale(imgZoom, imgZoom);
        ctx.translate(txPx, tyPx);
        ctx.translate(-(bx + bw / 2), -(by + bh / 2));
      }
      ctx.drawImage(loadedImage, bx + offsetX, by + offsetY, baseW, baseH);
      ctx.restore();
    };

    ctx.save();
    ctx.translate(cx, ty);
    ctx.scale(t.scale, t.scale);

    if (transparentImageBg) {
      if (hasCustomCrop || imageFitMode === "cover") {
        // Apply positioned framing when custom crop is present or cover mode is chosen
        ctx.shadowColor = theme.isLight ? "rgba(0,0,0,0.08)" : "rgba(0,0,0,0.16)";
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;
        drawFramedPositionedImage(-imgBoxW / 2, 0, imgBoxW, imgBoxH, 28);
        ctx.shadowColor = "transparent";
      } else {
        // Transparent PNG / uncropped mode: clean floating image with subtle light elevation
        const containScale = Math.min(imgBoxW / loadedImage.naturalWidth, imgBoxH / loadedImage.naturalHeight);
        const dw = loadedImage.naturalWidth * containScale;
        const dh = loadedImage.naturalHeight * containScale;
        ctx.shadowColor = theme.isLight ? "rgba(0,0,0,0.08)" : "rgba(0,0,0,0.16)";
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 4;
        ctx.drawImage(loadedImage, -dw / 2, (imgBoxH - dh) / 2, dw, dh);
        ctx.shadowColor = "transparent";
      }
    } else {
      // Clean white rounded square frame matching reference sheets
      ctx.shadowColor = theme.isLight ? "rgba(0,0,0,0.06)" : "rgba(0,0,0,0.12)";
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;

      ctx.fillStyle = theme.cardBg;
      drawRoundedRect(ctx, -imgBoxW / 2, 0, imgBoxW, imgBoxH, 42);
      ctx.fill();
      ctx.shadowColor = "transparent";

      const pad = 18;
      const innerW = imgBoxW - pad * 2;
      const innerH = imgBoxH - pad * 2;
      drawFramedPositionedImage(-innerW / 2, pad, innerW, innerH, 30);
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
  if (!hiddenParts.wordCard) {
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
    const { article: cardArticle, noun: bareNoun } = extractGermanArticleAndNoun(item.card);
    const promptWord = isArticleQuiz
      ? isReveal && cardArticle
        ? `${cardArticle} ${bareNoun}`
        : bareNoun || (item.card.frontText || "").trim()
      : isArToDe
        ? (item.card.backText || "").trim()
        : (item.card.frontText || "").trim();
    const articleSubMeaning = isArticleQuiz ? (item.card.backText || "").trim() : "";

    let fontSize = Math.round(
      (promptWord.length > 22 ? 50 : promptWord.length > 14 ? 62 : 72) *
        Math.min(1.4, Math.max(0.7, hScale))
    );
    ctx.fillStyle = theme.textPrimary;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = isArToDe ? "rtl" : "ltr";
    if (!theme.isLight) {
      ctx.shadowColor = "rgba(0,0,0,0.14)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
    }

    while (fontSize > 28) {
      ctx.font = `800 ${fontSize}px ${fontStack}`;
      if (ctx.measureText(promptWord).width <= cardW - 40) break;
      fontSize -= 4;
    }
    const frontLines = wrapCanvasText(ctx, promptWord, cardW - 40, 2);
    const lineH = fontSize * 1.15;
    const primaryShiftY = articleSubMeaning ? -18 : 0;
    const startY = wordCenterY + primaryShiftY - ((frontLines.length - 1) * lineH) / 2;
    frontLines.forEach((line, idx) => {
      if (isArticleQuiz && isReveal && cardArticle && idx === 0 && line.startsWith(`${cardArticle} `)) {
        // Highlight revealed article cleanly in accent/correct color
        const artPart = `${cardArticle} `;
        const restPart = line.slice(artPart.length);
        ctx.font = `800 ${fontSize}px ${fontStack}`;
        const fullW = ctx.measureText(line).width;
        const artW = ctx.measureText(artPart).width;
        const leftX = -fullW / 2;
        ctx.textAlign = "left";
        ctx.fillStyle = theme.correctBg;
        ctx.fillText(artPart, leftX, startY);
        ctx.fillStyle = theme.textPrimary;
        ctx.fillText(restPart, leftX + artW, startY);
        ctx.textAlign = "center";
      } else {
        ctx.fillText(line, 0, startY + idx * lineH, cardW - 32);
      }
    });

    if (articleSubMeaning) {
      ctx.fillStyle = theme.accent;
      ctx.font = `700 ${Math.round(30 * Math.min(1.25, Math.max(0.8, hScale)))}px ${fontStack}`;
      ctx.direction = "rtl";
      ctx.textAlign = "center";
      ctx.fillText(articleSubMeaning, 0, wordCenterY + 34, cardW - 60);
    }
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
  if (!hiddenParts.timer) {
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

    // Clean accent clock ring + progress wipe hint
    ctx.beginPath();
    ctx.arc(iconCx, 0, iconR, 0, Math.PI * 2);
    ctx.strokeStyle = theme.trackBg;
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

    ctx.fillStyle = theme.textPrimary;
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

  // 6. PART: OPTIONS (Supports 2, 3, or 4 options & all 10 Answer Card Styles)
  if (!hiddenParts.options) {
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
      let accentCol = theme.accent;
      let badgeFill = theme.badgeBg;
      let badgeTxt = theme.badgeText;

      if (isReveal) {
        if (isCorrect) {
          fillBg = theme.correctBg;
          txtColor = "#FFFFFF";
          borderCol = "#34D399";
          accentCol = "#FFFFFF";
          badgeFill = "#FFFFFF";
          badgeTxt = "#065F46";
        } else {
          alpha = 0.36;
        }
      }

      ctx.globalAlpha = alpha;
      const isArToDeOptions = templateId === "quiz_ar_to_de" || templateId === "quiz_article";
      const badgeSize = Math.min(76, Math.max(42, Math.round(optH * 0.51)));
      const badgeX = isArToDeOptions ? -optW / 2 + 32 : optW / 2 - badgeSize - 32;
      const badgeY = oy + (optH - badgeSize) / 2;
      const badgeCx = badgeX + badgeSize / 2;
      const badgeCy = badgeY + badgeSize / 2;
      const badgeLabel = isReveal && isCorrect ? "✓" : String(idx + 1);
      const numFont = `800 ${Math.min(38, Math.round(badgeSize * 0.52))}px ${fontStack}`;

      // Base shape radius per card style
      const cardRadius =
        optionCardStyle === "card_02" || optionCardStyle === "card_10"
          ? optH / 2
          : optionCardStyle === "card_09"
            ? 8
            : optionCardStyle === "card_04" || optionCardStyle === "card_08"
              ? 18
              : 26;

      // Style 06: Offset layered card shadow frame
      if (optionCardStyle === "card_06") {
        const offX = isArToDeOptions ? 8 : -8;
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 2;
        drawRoundedRect(ctx, -optW / 2 + offX, oy + 7, optW, optH, cardRadius);
        ctx.stroke();
      }

      // Main card background fill
      ctx.fillStyle = fillBg;
      drawRoundedRect(ctx, -optW / 2, oy, optW, optH, cardRadius);
      ctx.fill();

      // Main card outline or bottom/side bar accent
      if (optionCardStyle === "card_04") {
        // Side accent vertical bar
        const barW = 8;
        const barH = Math.round(optH * 0.72);
        const barX = isArToDeOptions ? -optW / 2 + 12 : optW / 2 - 12 - barW;
        ctx.fillStyle = accentCol;
        drawRoundedRect(ctx, barX, oy + (optH - barH) / 2, barW, barH, barW / 2);
        ctx.fill();
      } else if (optionCardStyle === "card_08") {
        // Bottom full-width hairline + accent segment under number
        const lineY = oy + optH - 2;
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-optW / 2 + 12, lineY);
        ctx.lineTo(optW / 2 - 12, lineY);
        ctx.stroke();

        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 5;
        ctx.beginPath();
        if (isArToDeOptions) {
          ctx.moveTo(-optW / 2 + 16, lineY);
          ctx.lineTo(badgeX + badgeSize + 18, lineY);
        } else {
          ctx.moveTo(badgeX - 18, lineY);
          ctx.lineTo(optW / 2 - 16, lineY);
        }
        ctx.stroke();
      } else {
        ctx.lineWidth = isReveal && isCorrect ? 3.5 : 2;
        ctx.strokeStyle = borderCol;
        ctx.stroke();
      }

      // Style 10: Inner inset pill border
      if (optionCardStyle === "card_10") {
        const inset = 8;
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = isReveal && isCorrect ? "rgba(255,255,255,0.55)" : borderCol;
        drawRoundedRect(
          ctx,
          -optW / 2 + inset,
          oy + inset,
          optW - inset * 2,
          optH - inset * 2,
          Math.max(12, (optH - inset * 2) / 2)
        );
        ctx.stroke();
      }

      // Render Number Badge per selected card style
      if (optionCardStyle === "card_01" || optionCardStyle === "card_04" || optionCardStyle === "card_06" || optionCardStyle === "card_08" || optionCardStyle === "card_10") {
        // Bare number in accent color
        ctx.fillStyle = accentCol;
        ctx.font = numFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeLabel, badgeCx, badgeCy + 1);
      } else if (optionCardStyle === "card_02") {
        // Bare number + sleek vertical divider
        ctx.fillStyle = accentCol;
        ctx.font = numFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeLabel, badgeCx, badgeCy + 1);

        const divX = isArToDeOptions ? badgeX + badgeSize + 10 : badgeX - 10;
        const divH = Math.round(optH * 0.56);
        ctx.strokeStyle = isReveal && isCorrect ? "rgba(255,255,255,0.55)" : borderCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(divX, oy + (optH - divH) / 2);
        ctx.lineTo(divX, oy + (optH + divH) / 2);
        ctx.stroke();
      } else if (optionCardStyle === "card_03") {
        // Hollow circle ring
        ctx.beginPath();
        ctx.arc(badgeCx, badgeCy, badgeSize * 0.46, 0, Math.PI * 2);
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle = accentCol;
        ctx.font = numFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeLabel, badgeCx, badgeCy + 1);
      } else if (optionCardStyle === "card_07") {
        // Soft translucent tinted square
        ctx.fillStyle = isReveal && isCorrect ? "rgba(255,255,255,0.22)" : theme.isLight ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.10)";
        drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, 18);
        ctx.fill();

        ctx.fillStyle = accentCol;
        ctx.font = numFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeLabel, badgeCx, badgeCy + 1);
      } else if (optionCardStyle === "card_09") {
        // Crisp hollow square
        ctx.strokeStyle = accentCol;
        ctx.lineWidth = 2.5;
        drawRoundedRect(ctx, badgeX + 6, badgeY + 6, badgeSize - 12, badgeSize - 12, 4);
        ctx.stroke();

        ctx.fillStyle = accentCol;
        ctx.font = numFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeLabel, badgeCx, badgeCy + 1);
      } else {
        // card_05 (Default): Solid filled accent badge square
        ctx.fillStyle = badgeFill;
        drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, Math.min(22, Math.round(badgeSize * 0.29)));
        ctx.fill();

        ctx.fillStyle = badgeTxt;
        ctx.font = numFont;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(badgeLabel, badgeCx, badgeCy + 1);
      }

      // Option text
      ctx.fillStyle = txtColor;
      ctx.direction = isArToDeOptions ? "ltr" : "rtl";
      ctx.textAlign = isArToDeOptions ? "left" : "right";
      let optFontSize = isArticleQuiz
        ? Math.min(54, Math.max(28, Math.round(optH * 0.36)))
        : Math.min(44, Math.max(22, Math.round(optH * 0.295)));
      const textOffset = optionCardStyle === "card_02" ? 36 : 28;
      const maxOptTextW = Math.max(120, optW - badgeSize - 104);
      while (optFontSize > 20) {
        ctx.font = `700 ${optFontSize}px ${fontStack}`;
        if (ctx.measureText(optText).width <= maxOptTextW) break;
        optFontSize -= 2;
      }
      ctx.fillText(
        optText,
        isArToDeOptions ? badgeX + badgeSize + textOffset : badgeX - textOffset,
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

  // 7. PART: PAGE HANDLE / WATERMARK (hidden automatically if compact footer is active or user hid it)
  if (!hiddenParts.handle) {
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
      ctx.fillStyle = theme.isLight ? theme.textPrimary : "rgba(255,255,255,0.82)";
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

  // 8. PART: OPTIONAL BRAND LOGO ELEMENT IN VIDEO (Transparent PNG friendly — soft light elevation)
  {
    const t = layout.logo;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const logoW = Math.max(70, Math.min(680, Math.round(148 * wScale)));
    const logoH = Math.max(70, Math.min(680, Math.round(148 * hScale)));
    const hasLogo = Boolean(loadedLogo && loadedLogo.complete && loadedLogo.naturalWidth > 0);

    if (!hiddenParts.logo && showLogoInVideo && (hasLogo || selectedParts.includes("logo"))) {
      ctx.save();
      ctx.translate(cx, ty);
      ctx.scale(t.scale, t.scale);

      if (hasLogo && loadedLogo) {
        const ratio = Math.min(logoW / loadedLogo.naturalWidth, logoH / loadedLogo.naturalHeight);
        const dw = loadedLogo.naturalWidth * ratio;
        const dh = loadedLogo.naturalHeight * ratio;
        ctx.save();
        ctx.shadowColor = theme.isLight ? "rgba(0,0,0,0.08)" : "rgba(0,0,0,0.14)";
        ctx.shadowBlur = 10;
        ctx.shadowOffsetY = 3;
        ctx.drawImage(loadedLogo, -dw / 2, (logoH - dh) / 2, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = theme.trackBg;
        drawRoundedRect(ctx, -logoW / 2, 0, logoW, logoH, 24);
        ctx.fill();
        ctx.fillStyle = theme.textPrimary;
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

    if (!hiddenParts.contact && showContactInVideo && (cleanPhone || selectedParts.includes("contact"))) {
      ctx.save();
      ctx.translate(cx, ty);
      ctx.scale(t.scale, t.scale);

      ctx.shadowColor = theme.isLight ? "rgba(0,0,0,0.08)" : "rgba(0,0,0,0.16)";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = theme.isLight ? "rgba(255,255,255,0.96)" : "rgba(24,24,27,0.92)";
      drawRoundedRect(ctx, -cW / 2, 0, cW, cH, cH / 2);
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#25D366";
      ctx.stroke();

      const iconR = Math.min(28, Math.max(16, Math.round(cH * 0.34)));
      drawWhatsAppIcon(ctx, -cW / 2 + iconR + 18, cH / 2, iconR, loadedWhatsappLogo);

      const displayPhone = cleanPhone || "+49 170 0000000";
      ctx.fillStyle = theme.isLight ? "#0F172A" : "#FAFAFA";
      const txtFontSize = Math.min(36, Math.max(20, Math.round(cH * 0.42)));
      ctx.font = `800 ${txtFontSize}px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "ltr";
      const alignedTextY = getCenteredTextY(ctx, displayPhone, cH / 2);
      ctx.fillText(
        displayPhone,
        iconR * 0.7,
        alignedTextY,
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

  // 10. PART: LIGHT & SUBTLE FOOTER (Logo + Username + WhatsApp in bottom safe margin without squeezing options)
  {
    const t = layout.footer;
    const wScale = t.widthScale ?? 1;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const fW = Math.max(320, Math.min(1040, Math.round((W - 88) * wScale)));
    const fH = Math.max(38, Math.min(140, Math.round(52 * hScale)));
    const hasLogo = Boolean(loadedLogo && loadedLogo.complete && loadedLogo.naturalWidth > 0);
    const cleanHandle = pageHandle.trim();
    const cleanPhone = whatsappNumber.trim();
    const hasAnyContent = hasLogo || Boolean(cleanHandle) || Boolean(cleanPhone);

    if (!hiddenParts.footer && showFooter && (hasAnyContent || selectedParts.includes("footer"))) {
      ctx.save();
      ctx.translate(cx, ty + fH / 2);
      ctx.scale(t.scale, t.scale);

      const sizeScale = Math.min(1.45, Math.max(0.7, hScale));
      const fontSize = Math.round(25 * sizeScale);
      const textColor = theme.isLight ? theme.textPrimary : "rgba(255, 255, 255, 0.84)";
      const dotColor = theme.trackBg;

      if (!hasAnyContent) {
        ctx.fillStyle = dotColor;
        ctx.font = `700 ${fontSize}px ${fontStack}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.direction = "rtl";
        ctx.fillText("الشعار  •  @username  •  واتساب", 0, 0, fW - 24);
      } else {
        type FooterPart =
          | { kind: "logo"; w: number; h: number }
          | { kind: "handle"; w: number; text: string }
          | { kind: "phone"; w: number; text: string; iconR: number };

        const items: FooterPart[] = [];
        ctx.font = `600 ${fontSize}px ${fontStack}`;

        if (hasLogo && loadedLogo) {
          const lh = Math.min(fH - 4, Math.round(38 * sizeScale));
          const lw = Math.min(Math.round(120 * wScale), Math.round(lh * (loadedLogo.naturalWidth / loadedLogo.naturalHeight)));
          items.push({ kind: "logo", w: lw, h: lh });
        }
        if (cleanHandle) {
          const hw = Math.min(340, ctx.measureText(cleanHandle).width);
          items.push({ kind: "handle", w: hw, text: cleanHandle });
        }
        if (cleanPhone) {
          const iconR = Math.round(12 * sizeScale);
          const pw = iconR * 2 + 10 + Math.min(320, ctx.measureText(cleanPhone).width);
          items.push({ kind: "phone", w: pw, text: cleanPhone, iconR });
        }

        const itemGap = Math.round(30 * Math.min(1.5, Math.max(0.75, wScale)));
        const rawTotalW =
          items.reduce((acc, it) => acc + it.w, 0) + itemGap * Math.max(0, items.length - 1);
        const fitRatio = rawTotalW > fW - 24 ? (fW - 24) / rawTotalW : 1;
        if (fitRatio < 1) ctx.scale(fitRatio, fitRatio);

        let curX = -rawTotalW / 2;
        items.forEach((it, idx) => {
          if (idx > 0) {
            // Subtle separator dot
            ctx.fillStyle = dotColor;
            ctx.beginPath();
            ctx.arc(curX - itemGap / 2, 0, 2.5 * sizeScale, 0, Math.PI * 2);
            ctx.fill();
          }

          if (it.kind === "logo" && loadedLogo) {
            ctx.drawImage(loadedLogo, curX, -it.h / 2, it.w, it.h);
          } else if (it.kind === "handle") {
            ctx.fillStyle = textColor;
            ctx.font = `600 ${fontSize}px ${fontStack}`;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.direction = "ltr";
            ctx.fillText(it.text, curX, getCenteredTextY(ctx, it.text, 0), it.w + 4);
          } else if (it.kind === "phone") {
            drawWhatsAppIcon(ctx, curX + it.iconR, 0, it.iconR, loadedWhatsappLogo);
            ctx.fillStyle = textColor;
            ctx.font = `600 ${fontSize}px ${fontStack}`;
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.direction = "ltr";
            ctx.fillText(
              it.text,
              curX + it.iconR * 2 + 10,
              getCenteredTextY(ctx, it.text, 0),
              it.w - it.iconR * 2 - 6
            );
          }
          curX += it.w + itemGap;
        });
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
  const { authFetch, currentUser } = useAuth();
  const isAdminUser = currentUser?.role === "admin";
  const effectiveOpen = isOpen && isAdminUser;
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const cardImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const inFlightImagesRef = useRef<Map<string, Promise<HTMLImageElement | null>>>(new Map());
  const audioBytesRef = useRef<Map<string, ArrayBuffer>>(new Map());
  const inFlightVoiceRef = useRef<Map<string, Promise<ArrayBuffer | null>>>(new Map());
  const decodedVoiceCacheRef = useRef<WeakMap<BaseAudioContext, Map<string, AudioBuffer>>>(new WeakMap());
  const activePreviewVoiceSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const previewTimeRef = useRef<number>(0);
  const partBoxesRef = useRef<PartBoundingBox[]>([]);
  const brandLogoImgRef = useRef<HTMLImageElement | null>(null);
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const whatsappLogoImgRef = useRef<HTMLImageElement | null>(null);
  const whatsappLogoFileInputRef = useRef<HTMLInputElement | null>(null);
  const introImgRef = useRef<HTMLImageElement | null>(null);
  const introFileInputRef = useRef<HTMLInputElement | null>(null);
  const cardImageFileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingCardUploadIdRef = useRef<string | null>(null);
  const presetFileInputRef = useRef<HTMLInputElement | null>(null);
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
      if (saved === "quiz_ar_to_de" || saved === "quiz_de_to_ar" || saved === "quiz_article") return saved;
    } catch {}
    return "quiz_de_to_ar";
  });
  const [showTemplatesDrawer, setShowTemplatesDrawer] = useState<boolean>(false);
  const [themeId, setThemeId] = useState<ReelThemeId>(() => {
    try {
      return sanitizeThemeId(localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      return "navy_cyan";
    }
  });
  const [optionCardStyle, setOptionCardStyle] = useState<ReelOptionCardStyleId>(() => {
    try {
      const saved = localStorage.getItem(OPTION_CARD_STYLE_KEY) as ReelOptionCardStyleId | null;
      if (saved && REEL_OPTION_STYLES.some((s) => s.id === saved)) return saved;
    } catch {}
    return "card_05";
  });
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
  const [whatsappLogoDataUrl, setWhatsappLogoDataUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(WHATSAPP_LOGO_STORAGE_KEY) || "";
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
  const [imageFitMode, setImageFitMode] = useState<ReelImageFitMode>(() => {
    try {
      const saved = localStorage.getItem(IMAGE_FIT_MODE_KEY);
      if (saved === "contain" || saved === "cover") return saved;
    } catch {}
    return "contain";
  });
  const [showSafeZone, setShowSafeZone] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHOW_SAFE_ZONE_KEY) === "true";
    } catch {
      return false;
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
      return localStorage.getItem(OUTRO_TITLE_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [outroStyle, setOutroStyle] = useState<ReelOutroStyleId>(() => {
    try {
      const saved = localStorage.getItem(OUTRO_STYLE_STORAGE_KEY) as ReelOutroStyleId | null;
      if (saved && REEL_OUTRO_STYLES.some((s) => s.id === saved)) return saved;
    } catch {}
    return "outro_01";
  });
  const [outroCtaEnabled, setOutroCtaEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(OUTRO_CTA_ENABLED_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [outroCtaText, setOutroCtaText] = useState<string>(() => {
    try {
      return localStorage.getItem(OUTRO_CTA_TEXT_KEY) || "";
    } catch {
      return "";
    }
  });
  const [showIntro, setShowIntro] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SHOW_INTRO_STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [introSec, setIntroSec] = useState<number>(() => {
    try {
      const n = parseFloat(localStorage.getItem(INTRO_SEC_STORAGE_KEY) || "2");
      return [1, 1.5, 2, 3].includes(n) ? n : 2;
    } catch {
      return 2;
    }
  });
  const [introSeriesTitle, setIntroSeriesTitle] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(INTRO_SERIES_STORAGE_KEY);
      return saved === null ? "سلسلة المفردات الألمانية" : saved;
    } catch {
      return "سلسلة المفردات الألمانية";
    }
  });
  const [introSubtitle, setIntroSubtitle] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(INTRO_SUBTITLE_STORAGE_KEY);
      return saved === null ? "Wortschatz" : saved;
    } catch {
      return "Wortschatz";
    }
  });
  const [introTitle, setIntroTitle] = useState<string>(() => {
    try {
      return localStorage.getItem(INTRO_TITLE_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [introImageUrl, setIntroImageUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(INTRO_IMAGE_URL_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [introTransparentBg, setIntroTransparentBg] = useState<boolean>(() => {
    try {
      return localStorage.getItem(INTRO_TRANSPARENT_BG_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [introSearchQuery, setIntroSearchQuery] = useState<string>(() => (folderName || "").trim());
  const [introSearchResults, setIntroSearchResults] = useState<
    Array<{ id: string; thumb: string; full: string }>
  >([]);
  const [isSearchingIntroImages, setIsSearchingIntroImages] = useState<boolean>(false);
  const [introSearchError, setIntroSearchError] = useState<string | null>(null);
  const [imageSearchModalTarget, setImageSearchModalTarget] = useState<
    { type: "intro" } | { type: "card"; cardId: string } | null
  >(null);
  const [smartSearchQuery, setSmartSearchQuery] = useState<string>("");
  const [smartSearchAutoTranslate, setSmartSearchAutoTranslate] = useState<boolean>(true);
  const [smartSearchResults, setSmartSearchResults] = useState<
    Array<{ id: string; thumb: string; full: string; source?: string }>
  >([]);
  const [smartSearchMeta, setSmartSearchMeta] = useState<{
    translatedQuery: string;
    finalQuery: string;
    total: number;
  } | null>(null);
  const [isSmartSearching, setIsSmartSearching] = useState<boolean>(false);
  const [smartSearchError, setSmartSearchError] = useState<string | null>(null);
  const [selectingSearchImageId, setSelectingSearchImageId] = useState<string | null>(null);
  const [smartRulePresets, setSmartRulePresets] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SMART_IMAGE_RULE_PRESETS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === "string");
      }
    } catch {}
    return ["white_bg", "single_full", "no_text"];
  });
  const [smartRulesText, setSmartRulesText] = useState<string>(() => {
    try {
      return localStorage.getItem(SMART_IMAGE_RULES_TEXT_KEY) || "";
    } catch {
      return "";
    }
  });
  const [smartAiModifiers, setSmartAiModifiers] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(SMART_IMAGE_MODIFIERS_KEY);
      return saved === null ? "isolated pure white background full" : saved;
    } catch {
      return "isolated pure white background full";
    }
  });
  const [smartUseModifiers, setSmartUseModifiers] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SMART_IMAGE_USE_MODIFIERS_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [isOptimizingRules, setIsOptimizingRules] = useState<boolean>(false);
  const [rulesOptimizeError, setRulesOptimizeError] = useState<string | null>(null);
  const [hiddenParts, setHiddenParts] = useState<Partial<Record<ReelPartKey, boolean>>>(() => {
    try {
      const raw = localStorage.getItem(HIDDEN_PARTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {}
    return {};
  });
  const [showTopHud, setShowTopHud] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SHOW_TOP_HUD_STORAGE_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [optionCount, setOptionCount] = useState<number>(() => {
    try {
      const n = parseInt(localStorage.getItem(OPTION_COUNT_STORAGE_KEY) || "4", 10);
      return n >= 2 && n <= 4 ? n : 4;
    } catch {
      return 4;
    }
  });
  const [customHeaders, setCustomHeaders] = useState<Record<ReelTemplateId, string>>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_HEADERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          quiz_de_to_ar: typeof parsed?.quiz_de_to_ar === "string" ? parsed.quiz_de_to_ar : "",
          quiz_ar_to_de: typeof parsed?.quiz_ar_to_de === "string" ? parsed.quiz_ar_to_de : "",
          quiz_article: typeof parsed?.quiz_article === "string" ? parsed.quiz_article : "",
        };
      }
    } catch {}
    return { quiz_de_to_ar: "", quiz_ar_to_de: "", quiz_article: "" };
  });

  const [layout, setLayout] = useState<ReelsLayoutConfig>(() => loadSavedLayout(templateId));
  const [layoutUndoStack, setLayoutUndoStack] = useState<ReelsLayoutConfig[]>([]);
  const [layoutPresets, setLayoutPresets] = useState<ReelLayoutPreset[]>(() => loadLayoutPresets());
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [isAddingPreset, setIsAddingPreset] = useState<boolean>(false);
  const [newPresetName, setNewPresetName] = useState<string>("");
  const [presetShareNotice, setPresetShareNotice] = useState<string | null>(null);
  const [showImportPresetBox, setShowImportPresetBox] = useState<boolean>(false);
  const [importPresetText, setImportPresetText] = useState<string>("");
  const [importPresetError, setImportPresetError] = useState<string | null>(null);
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
    if (!effectiveOpen) {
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
      currentAiBank,
      optionCount
    );
    setQuestions(distributed);
    setPreviewTime(0);
    setIsPlaying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveOpen, sourceCards]);

  // Keep card images & crop positions fresh if library cards update without closing/reloading
  useEffect(() => {
    if (!effectiveOpen || allLibraryCards.length === 0) return;
    const byId = new Map<string, Flashcard>();
    allLibraryCards.forEach((c) => {
      if (c.id) byId.set(c.id, c);
    });
    setQuestions((prev) => {
      let changed = false;
      const next = prev.map((q) => {
        const fresh = q.card.id ? byId.get(q.card.id) : undefined;
        if (
          fresh &&
          (fresh.frontImage !== q.card.frontImage ||
            fresh.frontImagePosition !== q.card.frontImagePosition ||
            fresh.backImage !== q.card.backImage ||
            fresh.backImagePosition !== q.card.backImagePosition ||
            fresh.frontText !== q.card.frontText ||
            fresh.backText !== q.card.backText)
        ) {
          changed = true;
          return { ...q, card: fresh };
        }
        return q;
      });
      return changed ? next : prev;
    });
  }, [effectiveOpen, allLibraryCards]);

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
      localStorage.setItem(THEME_STORAGE_KEY, themeId);
    } catch {}
  }, [themeId]);

  useEffect(() => {
    try {
      localStorage.setItem(OPTION_CARD_STYLE_KEY, optionCardStyle);
    } catch {}
  }, [optionCardStyle]);

  useEffect(() => {
    try {
      localStorage.setItem("reels_font_id", fontId);
    } catch {}
    if (!effectiveOpen) return;
    let cancelled = false;
    ensureCanvasFontLoaded(fontId).then(() => {
      if (!cancelled) setFontRevision((r) => r + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [fontId, effectiveOpen]);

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
      if (whatsappLogoDataUrl) localStorage.setItem(WHATSAPP_LOGO_STORAGE_KEY, whatsappLogoDataUrl);
      else localStorage.removeItem(WHATSAPP_LOGO_STORAGE_KEY);
    } catch {}
    if (!whatsappLogoDataUrl) {
      whatsappLogoImgRef.current = null;
      setImageRevision((r) => r + 1);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled || img.naturalWidth <= 0) return;
      const trimmed = trimImageTransparentBounds(img, 256);
      if (trimmed && trimmed.hadExtraPadding && trimmed.dataUrl !== whatsappLogoDataUrl) {
        const tightImg = new Image();
        tightImg.onload = () => {
          if (!cancelled && tightImg.naturalWidth > 0) {
            whatsappLogoImgRef.current = tightImg;
            setImageRevision((r) => r + 1);
          }
        };
        tightImg.src = trimmed.dataUrl;
      } else {
        whatsappLogoImgRef.current = img;
        setImageRevision((r) => r + 1);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        whatsappLogoImgRef.current = null;
      }
    };
    img.src = whatsappLogoDataUrl;
    return () => {
      cancelled = true;
    };
  }, [whatsappLogoDataUrl]);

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
      localStorage.setItem(IMAGE_FIT_MODE_KEY, imageFitMode);
    } catch {}
  }, [imageFitMode]);

  useEffect(() => {
    try {
      localStorage.setItem(SMART_IMAGE_RULE_PRESETS_KEY, JSON.stringify(smartRulePresets));
    } catch {}
  }, [smartRulePresets]);

  useEffect(() => {
    try {
      localStorage.setItem(SMART_IMAGE_RULES_TEXT_KEY, smartRulesText);
    } catch {}
  }, [smartRulesText]);

  useEffect(() => {
    try {
      localStorage.setItem(SMART_IMAGE_MODIFIERS_KEY, smartAiModifiers);
    } catch {}
  }, [smartAiModifiers]);

  useEffect(() => {
    try {
      localStorage.setItem(SMART_IMAGE_USE_MODIFIERS_KEY, String(smartUseModifiers));
    } catch {}
  }, [smartUseModifiers]);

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

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_SAFE_ZONE_KEY, String(showSafeZone));
    } catch {}
  }, [showSafeZone]);

  useEffect(() => {
    try {
      localStorage.setItem(OUTRO_STYLE_STORAGE_KEY, outroStyle);
    } catch {}
  }, [outroStyle]);

  useEffect(() => {
    try {
      localStorage.setItem(OUTRO_CTA_ENABLED_KEY, String(outroCtaEnabled));
    } catch {}
  }, [outroCtaEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem(OUTRO_CTA_TEXT_KEY, outroCtaText);
    } catch {}
  }, [outroCtaText]);

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_INTRO_STORAGE_KEY, String(showIntro));
    } catch {}
  }, [showIntro]);

  useEffect(() => {
    try {
      localStorage.setItem(INTRO_SEC_STORAGE_KEY, String(introSec));
    } catch {}
  }, [introSec]);

  useEffect(() => {
    try {
      localStorage.setItem(INTRO_SERIES_STORAGE_KEY, introSeriesTitle);
    } catch {}
  }, [introSeriesTitle]);

  useEffect(() => {
    try {
      localStorage.setItem(INTRO_SUBTITLE_STORAGE_KEY, introSubtitle);
    } catch {}
  }, [introSubtitle]);

  useEffect(() => {
    try {
      localStorage.setItem(INTRO_TITLE_STORAGE_KEY, introTitle);
    } catch {}
  }, [introTitle]);

  useEffect(() => {
    try {
      if (introImageUrl) localStorage.setItem(INTRO_IMAGE_URL_STORAGE_KEY, introImageUrl);
      else localStorage.removeItem(INTRO_IMAGE_URL_STORAGE_KEY);
    } catch {}
  }, [introImageUrl]);

  useEffect(() => {
    try {
      localStorage.setItem(INTRO_TRANSPARENT_BG_KEY, String(introTransparentBg));
    } catch {}
  }, [introTransparentBg]);

  useEffect(() => {
    try {
      localStorage.setItem(HIDDEN_PARTS_STORAGE_KEY, JSON.stringify(hiddenParts));
    } catch {}
  }, [hiddenParts]);

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_TOP_HUD_STORAGE_KEY, String(showTopHud));
    } catch {}
  }, [showTopHud]);

  useEffect(() => {
    try {
      localStorage.setItem(OPTION_COUNT_STORAGE_KEY, String(optionCount));
    } catch {}
  }, [optionCount]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_HEADERS_STORAGE_KEY, JSON.stringify(customHeaders));
    } catch {}
  }, [customHeaders]);

  const isPartVisible = useCallback(
    (key: ReelPartKey): boolean => {
      if (key === "wordImage") return showImages && !hiddenParts.wordImage;
      if (key === "logo") return showLogoInVideo && !hiddenParts.logo;
      if (key === "contact") return showContactInVideo && !hiddenParts.contact;
      if (key === "footer") return showFooter && !hiddenParts.footer;
      return !hiddenParts[key];
    },
    [hiddenParts, showImages, showLogoInVideo, showContactInVideo, showFooter]
  );

  const setPartVisible = useCallback((key: ReelPartKey, visible: boolean) => {
    if (key === "wordImage") {
      setShowImages(visible);
      setHiddenParts((prev) => ({ ...prev, wordImage: !visible }));
    } else if (key === "logo") {
      setShowLogoInVideo(visible);
      setHiddenParts((prev) => ({ ...prev, logo: !visible }));
    } else if (key === "contact") {
      setShowContactInVideo(visible);
      setHiddenParts((prev) => ({ ...prev, contact: !visible }));
    } else if (key === "footer") {
      setShowFooter(visible);
      setHiddenParts((prev) => ({ ...prev, footer: !visible }));
    } else {
      setHiddenParts((prev) => ({ ...prev, [key]: !visible }));
    }
    if (!visible) {
      setSelectedParts((prev) => prev.filter((k) => k !== key));
    }
  }, []);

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

  const handleWhatsappLogoFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawUrl) return;
      const img = new Image();
      img.onload = () => {
        const trimmed = trimImageTransparentBounds(img, 256);
        if (trimmed) {
          setWhatsappLogoDataUrl(trimmed.dataUrl);
          return;
        }
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const tw = Math.max(1, Math.round(img.naturalWidth * scale));
        const th = Math.max(1, Math.round(img.naturalHeight * scale));
        const c = document.createElement("canvas");
        c.width = tw;
        c.height = th;
        const cctx = c.getContext("2d");
        if (cctx) {
          cctx.drawImage(img, 0, 0, tw, th);
          setWhatsappLogoDataUrl(c.toDataURL("image/png"));
        } else {
          setWhatsappLogoDataUrl(rawUrl);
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

  const buildCurrentPresetStyleConfig = useCallback(
    (): ReelPresetStyleConfig => ({
      themeId,
      optionCardStyle,
      outroStyle,
      fontId,
      optionCount,
      showTopHud,
      hiddenParts: structuredClone(hiddenParts),
      transparentImageBg,
      imageFitMode,
      showImages,
      showLogoInVideo,
      showContactInVideo,
      showFooter,
      countdownSec,
      showIntro,
      introSec,
      introTransparentBg,
      showOutro,
      outroSec,
      outroCtaEnabled,
      customHeaders: structuredClone(customHeaders),
    }),
    [
      themeId,
      optionCardStyle,
      outroStyle,
      fontId,
      optionCount,
      showTopHud,
      hiddenParts,
      transparentImageBg,
      imageFitMode,
      showImages,
      showLogoInVideo,
      showContactInVideo,
      showFooter,
      countdownSec,
      showIntro,
      introSec,
      introTransparentBg,
      showOutro,
      outroSec,
      outroCtaEnabled,
      customHeaders,
    ]
  );

  const notifyPresetShare = useCallback((msg: string) => {
    setPresetShareNotice(msg);
    window.setTimeout(() => {
      setPresetShareNotice((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const handleSavePreset = useCallback(() => {
    const trimmed = newPresetName.trim() || `ترتيب ${layoutPresets.length + 1}`;
    const preset: ReelLayoutPreset = {
      id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      layout: structuredClone(layout),
      templateId,
      createdAt: Date.now(),
      styleConfig: buildCurrentPresetStyleConfig(),
    };
    setLayoutPresets((prev) => [preset, ...prev]);
    setActivePresetId(preset.id);
    setNewPresetName("");
    setIsAddingPreset(false);
  }, [newPresetName, layoutPresets.length, layout, templateId, buildCurrentPresetStyleConfig]);

  const handleApplyPreset = useCallback(
    (preset: ReelLayoutPreset) => {
      pushLayoutUndo(layout);
      const targetTpl = preset.templateId;
      const sc = preset.styleConfig;
      if (targetTpl !== templateId) {
        setTemplateId(targetTpl);
      }
      setLayout(sanitizeLayoutConfig(preset.layout, targetTpl));
      if (sc) {
        if (sc.themeId) setThemeId(sanitizeThemeId(sc.themeId));
        if (sc.optionCardStyle) setOptionCardStyle(sc.optionCardStyle);
        if (sc.outroStyle) setOutroStyle(sc.outroStyle);
        if (sc.fontId) setFontId(sc.fontId);
        if (typeof sc.showTopHud === "boolean") setShowTopHud(sc.showTopHud);
        if (sc.hiddenParts) setHiddenParts(structuredClone(sc.hiddenParts));
        if (typeof sc.transparentImageBg === "boolean") setTransparentImageBg(sc.transparentImageBg);
        if (sc.imageFitMode === "contain" || sc.imageFitMode === "cover") setImageFitMode(sc.imageFitMode);
        if (typeof sc.showImages === "boolean") setShowImages(sc.showImages);
        if (typeof sc.showLogoInVideo === "boolean") setShowLogoInVideo(sc.showLogoInVideo);
        if (typeof sc.showContactInVideo === "boolean") setShowContactInVideo(sc.showContactInVideo);
        if (typeof sc.showFooter === "boolean") setShowFooter(sc.showFooter);
        if (typeof sc.countdownSec === "number") setCountdownSec(sc.countdownSec);
        if (typeof sc.showIntro === "boolean") setShowIntro(sc.showIntro);
        if (typeof sc.introSec === "number") setIntroSec(sc.introSec);
        if (typeof sc.introTransparentBg === "boolean") setIntroTransparentBg(sc.introTransparentBg);
        if (typeof sc.showOutro === "boolean") setShowOutro(sc.showOutro);
        if (typeof sc.outroSec === "number") setOutroSec(sc.outroSec);
        if (typeof sc.outroCtaEnabled === "boolean") setOutroCtaEnabled(sc.outroCtaEnabled);
        if (sc.customHeaders) setCustomHeaders(structuredClone(sc.customHeaders));
      }
      const nextCount = sc?.optionCount && sc.optionCount >= 2 && sc.optionCount <= 4 ? sc.optionCount : optionCount;
      if (sc?.optionCount && sc.optionCount !== optionCount) {
        setOptionCount(nextCount);
      }
      if (targetTpl !== templateId || (sc?.optionCount && sc.optionCount !== optionCount)) {
        const nextKey = `${targetTpl}::${targetTpl === "quiz_ar_to_de" ? voiceWithArticle : "ar"}`;
        const nextBank = aiBankByKey[nextKey] || [];
        setQuestions((prev) =>
          assignOptionsBatch(prev, sourceCards, targetTpl, voiceWithArticle, distractorSource, nextBank, nextCount)
        );
      }
      setActivePresetId(preset.id);
    },
    [layout, pushLayoutUndo, templateId, optionCount, voiceWithArticle, aiBankByKey, sourceCards, distractorSource]
  );

  const handleCopyPresetCode = useCallback(
    async (preset?: ReelLayoutPreset) => {
      const target: ReelLayoutPreset = preset || {
        id: `share_${Date.now()}`,
        name: "ترتيب مخصص",
        layout: structuredClone(layout),
        templateId,
        createdAt: Date.now(),
        styleConfig: buildCurrentPresetStyleConfig(),
      };
      const code = encodePresetShareCode(target);
      try {
        await navigator.clipboard.writeText(code);
        notifyPresetShare(`تم نسخ كود البريست "${target.name}" — أرسله لصديقك أو الصقه بالاستيراد`);
      } catch {
        setShowImportPresetBox(true);
        setImportPresetText(code);
        setImportPresetError(null);
        notifyPresetShare("الكود جاهز داخل مربع الاستيراد/المشاركة للنسخ اليدوي");
      }
    },
    [layout, templateId, buildCurrentPresetStyleConfig, notifyPresetShare]
  );

  const handleDownloadPresetFile = useCallback(
    (preset?: ReelLayoutPreset) => {
      const target: ReelLayoutPreset = preset || {
        id: `share_${Date.now()}`,
        name: "ترتيب_الريلز",
        layout: structuredClone(layout),
        templateId,
        createdAt: Date.now(),
        styleConfig: buildCurrentPresetStyleConfig(),
      };
      const payload = {
        v: 2,
        name: target.name,
        templateId: target.templateId,
        layout: target.layout,
        styleConfig: target.styleConfig,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = target.name.replace(/[^\p{L}\p{N}_-]+/gu, "_") || "reel_preset";
      a.download = `${safeName}.reelpreset.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notifyPresetShare(`تم تنزيل ملف البريست "${target.name}" للمشاركة`);
    },
    [layout, templateId, buildCurrentPresetStyleConfig, notifyPresetShare]
  );

  const handleImportPresetSubmit = useCallback(
    (rawOverride?: string) => {
      const raw = typeof rawOverride === "string" ? rawOverride : importPresetText;
      const decoded = decodePresetInput(raw);
      if (!decoded) {
        setImportPresetError("كود أو ملف البريست غير صالح. تأكد من لصق الكود كاملاً.");
        return;
      }
      setImportPresetError(null);
      setLayoutPresets((prev) => [decoded, ...prev]);
      handleApplyPreset(decoded);
      setImportPresetText("");
      setShowImportPresetBox(false);
      notifyPresetShare(`تم استيراد وتطبيق البريست "${decoded.name}" بنجاح`);
    },
    [importPresetText, handleApplyPreset, notifyPresetShare]
  );

  const handleImportPresetFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === "string" ? reader.result : "";
        handleImportPresetSubmit(text);
      };
      reader.readAsText(file);
    },
    [handleImportPresetSubmit]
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
          assignOptionsBatch(prev, sourceCards, targetTpl, targetArticle, "ai_bank", words, optionCount)
        );
        return words;
      } catch (err: any) {
        setAiBankError(err?.message || "حدث خطأ أثناء توليد الكلمات.");
        return [];
      } finally {
        setIsGeneratingAiBank(false);
      }
    },
    [authFetch, folderName, sourceCards, templateId, voiceWithArticle, optionCount]
  );

  const handleSwitchDistractorSource = useCallback(
    async (mode: DistractorSourceMode) => {
      setDistractorSource(mode);
      setAiBankError(null);
      if (mode === "folder_only") {
        setQuestions((prev) =>
          assignOptionsBatch(prev, sourceCards, templateId, voiceWithArticle, "folder_only", [], optionCount)
        );
        return;
      }
      if (currentAiBank.length > 0) {
        setQuestions((prev) =>
          assignOptionsBatch(prev, sourceCards, templateId, voiceWithArticle, "ai_bank", currentAiBank, optionCount)
        );
      } else {
        await handleGenerateAiBank(templateId, voiceWithArticle);
      }
    },
    [currentAiBank, handleGenerateAiBank, sourceCards, templateId, voiceWithArticle, optionCount]
  );

  const handleSelectTemplate = useCallback(
    (nextTpl: ReelTemplateId) => {
      setTemplateId(nextTpl);
      setLayout(loadSavedLayout(nextTpl));
      setLayoutUndoStack([]);
      setActivePresetId(null);
      setVoiceTiming(nextTpl === "quiz_ar_to_de" || nextTpl === "quiz_article" ? "answer" : "question");
      setPreviewTime(0);
      setIsPlaying(false);
      const nextKey = `${nextTpl}::${nextTpl === "quiz_ar_to_de" ? voiceWithArticle : "ar"}`;
      const nextBank = aiBankByKey[nextKey] || [];
      setQuestions((prev) => {
        let baseList = prev;
        if (nextTpl === "quiz_article") {
          const hasAnyArticle = prev.some((q) => Boolean(extractGermanArticleAndNoun(q.card).article));
          if (hasAnyArticle) {
            let includedCounter = 0;
            baseList = prev.map((q) => {
              const hasArt = Boolean(extractGermanArticleAndNoun(q.card).article);
              if (!hasArt) return { ...q, included: false };
              const shouldInclude = q.included || includedCounter < 8;
              if (shouldInclude) includedCounter++;
              return { ...q, included: shouldInclude && includedCounter <= 8 };
            });
          }
        }
        return assignOptionsBatch(
          baseList,
          sourceCards,
          nextTpl,
          voiceWithArticle,
          distractorSource,
          nextBank,
          optionCount
        );
      });
      if (nextTpl !== "quiz_article" && distractorSource === "ai_bank" && nextBank.length === 0) {
        handleGenerateAiBank(nextTpl, voiceWithArticle);
      }
    },
    [aiBankByKey, distractorSource, handleGenerateAiBank, sourceCards, voiceWithArticle, optionCount, setPreviewTime]
  );

  const handleChangeOptionCount = useCallback(
    (nextCount: number) => {
      const clamped = Math.max(2, Math.min(4, Math.round(nextCount)));
      setOptionCount(clamped);
      setQuestions((prev) =>
        assignOptionsBatch(prev, sourceCards, templateId, voiceWithArticle, distractorSource, currentAiBank, clamped)
      );
    },
    [sourceCards, templateId, voiceWithArticle, distractorSource, currentAiBank]
  );

  // Refresh German options smoothly when article toggle changes while on Arabic->German template
  useEffect(() => {
    if (!effectiveOpen || templateId !== "quiz_ar_to_de") return;
    const nextKey = `quiz_ar_to_de::${voiceWithArticle}`;
    const bank = aiBankByKey[nextKey] || [];
    setQuestions((prev) =>
      assignOptionsBatch(prev, sourceCards, "quiz_ar_to_de", voiceWithArticle, distractorSource, bank, optionCount)
    );
  }, [effectiveOpen, templateId, voiceWithArticle, sourceCards, distractorSource, aiBankByKey, optionCount]);

  const activeItems = useMemo(() => questions.filter((q) => q.included), [questions]);
  const slideDuration = countdownSec + revealSec;
  const introDuration = showIntro && activeItems.length > 0 ? introSec : 0;
  const quizDuration = activeItems.length * slideDuration;
  const quizEnd = introDuration + quizDuration;
  const totalDuration = quizEnd + (showOutro && activeItems.length > 0 ? outroSec : 0);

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
          // 3. External URL -> try fast authenticated Reels proxy, then public proxy, then direct CORS image
          const proxyCandidates = [
            { url: `/api/reels/image-proxy?url=${encodeURIComponent(cleanUrl)}&timeout=5000`, auth: true },
            { url: `/api/proxy-image?url=${encodeURIComponent(cleanUrl)}`, auth: false },
          ];
          for (const candidate of proxyCandidates) {
            const controller = new AbortController();
            const timer = window.setTimeout(() => controller.abort(), 5500);
            try {
              const res = candidate.auth
                ? await authFetch(candidate.url, { signal: controller.signal })
                : await fetch(candidate.url, { signal: controller.signal });
              if (!res.ok) continue;
              const blob = await res.blob();
              if (blob.size === 0) continue;
              const objUrl = URL.createObjectURL(blob);
              const img = await decodeImageFromSrc(objUrl);
              if (img) {
                loadedImagesRef.current.set(cleanUrl, img);
                return img;
              }
            } catch {} finally {
              window.clearTimeout(timer);
            }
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
    if (!effectiveOpen || !showImages || activeItems.length === 0) return;
    let cancelled = false;
    Promise.all(
      activeItems.map(async (item) => {
        const img = await loadCardImage(getEffectiveReelCard(item));
        if (img && !cancelled) {
          setImageRevision((r) => r + 1);
        }
      })
    ).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [effectiveOpen, showImages, activeItems, loadCardImage]);

  useEffect(() => {
    if (!introImageUrl) {
      introImgRef.current = null;
      setImageRevision((r) => r + 1);
      return;
    }
    let cancelled = false;
    loadSafeImage(introImageUrl).then((img) => {
      if (!cancelled && img) {
        introImgRef.current = img;
        setImageRevision((r) => r + 1);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [introImageUrl, loadSafeImage]);

  // Fast, never-stalling image resolver when clicking a search result (full 3.5s -> instant thumb fallback)
  const resolveSearchHitFast = useCallback(
    async (hit: { full: string; thumb: string }): Promise<{ url: string; img: HTMLImageElement } | null> => {
      const tryProxy = async (targetUrl: string, timeoutMs: number): Promise<{ url: string; img: HTMLImageElement } | null> => {
        const clean = (targetUrl || "").trim();
        if (!clean) return null;
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), timeoutMs + 500);
        try {
          const res = await authFetch(
            `/api/reels/image-proxy?url=${encodeURIComponent(clean)}&timeout=${timeoutMs}`,
            { signal: controller.signal }
          );
          if (!res.ok) return null;
          const blob = await res.blob();
          if (blob.size === 0) return null;
          const objUrl = URL.createObjectURL(blob);
          const img = await decodeImageFromSrc(objUrl);
          if (img) {
            loadedImagesRef.current.set(objUrl, img);
            return { url: objUrl, img };
          }
          URL.revokeObjectURL(objUrl);
        } catch {} finally {
          window.clearTimeout(timer);
        }
        return null;
      };

      // 1. Try full image quickly (3.5s cap so slow hosts never freeze UI)
      const fullHit = await tryProxy(hit.full, 3500);
      if (fullHit) return fullHit;

      // 2. Fallback immediately to CDN thumbnail (fast & reliable)
      if (hit.thumb && hit.thumb !== hit.full) {
        const thumbHit = await tryProxy(hit.thumb, 4000);
        if (thumbHit) return thumbHit;
      }

      // 3. Final fallback via public proxy
      for (const fallbackUrl of [hit.full, hit.thumb].filter(Boolean)) {
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 3500);
        try {
          const res = await fetch(`/api/proxy-image?url=${encodeURIComponent(fallbackUrl)}`, {
            signal: controller.signal,
          });
          if (!res.ok) continue;
          const blob = await res.blob();
          if (blob.size === 0) continue;
          const objUrl = URL.createObjectURL(blob);
          const img = await decodeImageFromSrc(objUrl);
          if (img) {
            loadedImagesRef.current.set(objUrl, img);
            return { url: objUrl, img };
          }
          URL.revokeObjectURL(objUrl);
        } catch {} finally {
          window.clearTimeout(timer);
        }
      }

      return null;
    },
    [authFetch]
  );

  const handleSearchIntroImages = useCallback(
    async (queryOverride?: string) => {
      const q = (queryOverride ?? introSearchQuery).trim();
      if (!q) return;
      setIsSearchingIntroImages(true);
      setIntroSearchError(null);
      try {
        const res = await authFetch("/api/reels/search-images", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: q,
            modifiers: smartUseModifiers ? smartAiModifiers : "",
            autoTranslate: true,
            targetCount: 120,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "تعذر البحث عن الصور حالياً.");
        const hits: any[] = Array.isArray(data?.hits) ? data.hits : [];
        const mapped = hits
          .map((h, idx) => ({
            id: String(h.id || `${idx}_${h.full || h.thumb || ""}`),
            thumb: String(h.thumb || h.full || "").trim(),
            full: String(h.full || h.thumb || "").trim(),
          }))
          .filter((item) => item.thumb && item.full);
        setIntroSearchResults(mapped);
        if (mapped.length === 0) {
          setIntroSearchError("لم يتم العثور على صور مطابقة. جرّب كلمة أخرى.");
        }
      } catch (err: any) {
        setIntroSearchError(err?.message || "حدث خطأ أثناء البحث عن الصور.");
      } finally {
        setIsSearchingIntroImages(false);
      }
    },
    [introSearchQuery, authFetch, smartUseModifiers, smartAiModifiers]
  );

  const handleOptimizeImageRules = useCallback(async () => {
    setIsOptimizingRules(true);
    setRulesOptimizeError(null);
    try {
      let savedGeminiKey = "";
      try {
        savedGeminiKey = (localStorage.getItem("settings_gemini_api_key") || "").trim();
      } catch {}

      const res = await authFetch("/api/reels/optimize-image-rules", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(savedGeminiKey ? { "x-gemini-key": savedGeminiKey } : {}),
        },
        body: JSON.stringify({
          presets: smartRulePresets,
          rulesText: smartRulesText,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "تعذر توليد كلمات الضوابط من الذكاء.");
      }
      if (typeof data?.keywords === "string" && data.keywords.trim()) {
        setSmartAiModifiers(data.keywords.trim());
        setSmartUseModifiers(true);
      }
    } catch (err: any) {
      setRulesOptimizeError(err?.message || "حدث خطأ أثناء توليد الكلمات.");
    } finally {
      setIsOptimizingRules(false);
    }
  }, [authFetch, smartRulePresets, smartRulesText]);

  const handleRunSmartImageSearch = useCallback(
    async (queryOverride?: string) => {
      const q = (queryOverride ?? smartSearchQuery).trim();
      if (!q) return;
      setIsSmartSearching(true);
      setSmartSearchError(null);
      try {
        const res = await authFetch("/api/reels/search-images", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: q,
            modifiers: smartUseModifiers ? smartAiModifiers : "",
            autoTranslate: smartSearchAutoTranslate,
            targetCount: 120,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "تعذر البحث عن الصور حالياً.");
        const hits: Array<{ id: string; thumb: string; full: string; source?: string }> = Array.isArray(data?.hits)
          ? data.hits
          : [];
        setSmartSearchResults(hits);
        setSmartSearchMeta({
          translatedQuery: String(data?.translatedQuery || q),
          finalQuery: String(data?.finalQuery || q),
          total: hits.length,
        });
        if (hits.length === 0) {
          setSmartSearchError("لم يتم العثور على صور مطابقة. جرّب تخفيف الضوابط أو كتابة كلمة أبسط.");
        }
      } catch (err: any) {
        setSmartSearchError(err?.message || "حدث خطأ أثناء البحث عن الصور.");
      } finally {
        setIsSmartSearching(false);
      }
    },
    [smartSearchQuery, authFetch, smartUseModifiers, smartAiModifiers, smartSearchAutoTranslate]
  );

  const openSmartImageSearchForIntro = useCallback(() => {
    const seed = (introSearchQuery || introTitle || folderName || "").trim();
    setSmartSearchQuery(seed);
    setSmartSearchError(null);
    setImageSearchModalTarget({ type: "intro" });
  }, [introSearchQuery, introTitle, folderName]);

  const openSmartImageSearchForCard = useCallback(
    (cardId: string) => {
      const found = questions.find((q) => q.card.id === cardId);
      const seed = found
        ? stripWordEmojis(found.card.backText || "") ||
          getCardSpokenText(found.card, false) ||
          stripWordEmojis(found.card.frontText || "")
        : "";
      setSmartSearchQuery(seed);
      setSmartSearchError(null);
      setImageSearchModalTarget({ type: "card", cardId });
    },
    [questions]
  );

  const applyTemporaryCardImage = useCallback(
    (cardId: string, imageUrl: string, decodedImg?: HTMLImageElement | null) => {
      const target = questions.find((q) => q.card.id === cardId);
      if (target && decodedImg) {
        const effectiveCard: Flashcard = {
          ...target.card,
          frontImage: imageUrl,
          frontImagePosition: "50 50 1",
          backImage: undefined,
          backImagePosition: undefined,
          autoImageCandidates: undefined,
        };
        cardImagesRef.current.set(getCardImageMapKey(effectiveCard), decodedImg);
      }
      setQuestions((prev) =>
        prev.map((q) =>
          q.card.id === cardId
            ? { ...q, customImageUrl: imageUrl, customImagePosition: "50 50 1" }
            : q
        )
      );
      setImageRevision((r) => r + 1);
      const slideIdx = activeItems.findIndex((item) => item.card.id === cardId);
      if (slideIdx >= 0) {
        setIsPlaying(false);
        setPreviewTime(introDuration + slideIdx * slideDuration + 0.05);
      }
    },
    [questions, activeItems, introDuration, slideDuration, setPreviewTime]
  );

  const handleResetTemporaryCardImage = useCallback((cardId: string) => {
    setQuestions((prev) =>
      prev.map((q) =>
        q.card.id === cardId
          ? { ...q, customImageUrl: undefined, customImagePosition: undefined }
          : q
      )
    );
    setImageRevision((r) => r + 1);
  }, []);

  const handleSelectSmartSearchHit = useCallback(
    async (hit: { id: string; thumb: string; full: string }) => {
      if (!imageSearchModalTarget || selectingSearchImageId) return;
      setSelectingSearchImageId(hit.id);
      setSmartSearchError(null);
      try {
        const resolved = await resolveSearchHitFast(hit);
        if (!resolved) {
          setSmartSearchError("تعذر تحميل هذه الصورة، جرّب اختيار صورة أخرى.");
          return;
        }
        if (imageSearchModalTarget.type === "intro") {
          introImgRef.current = resolved.img;
          setIntroImageUrl(resolved.url);
          setImageRevision((r) => r + 1);
          if (activeItems.length > 0) {
            setIsPlaying(false);
            setPreviewTime(0);
          }
        } else {
          applyTemporaryCardImage(imageSearchModalTarget.cardId, resolved.url, resolved.img);
        }
        setImageSearchModalTarget(null);
      } finally {
        setSelectingSearchImageId(null);
      }
    },
    [
      imageSearchModalTarget,
      selectingSearchImageId,
      resolveSearchHitFast,
      activeItems.length,
      setPreviewTime,
      applyTemporaryCardImage,
    ]
  );

  const handleCardTempFileUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      const targetCardId = pendingCardUploadIdRef.current;
      e.target.value = "";
      pendingCardUploadIdRef.current = null;
      if (!file || !targetCardId) return;
      const reader = new FileReader();
      reader.onload = async () => {
        const rawUrl = typeof reader.result === "string" ? reader.result : "";
        if (!rawUrl) return;
        const img = await decodeImageFromSrc(rawUrl);
        if (img) {
          loadedImagesRef.current.set(rawUrl, img);
        }
        applyTemporaryCardImage(targetCardId, rawUrl, img);
      };
      reader.readAsDataURL(file);
    },
    [applyTemporaryCardImage]
  );

  const handleIntroFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === "string" ? reader.result : "";
      if (rawUrl) setIntroImageUrl(rawUrl);
    };
    reader.readAsDataURL(file);
  }, []);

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

        // 3. Fallback cleanly to Google TTS ONLY if configured voice is not explicit Supertonic 3
        try {
          const voiceTarget = localStorage.getItem("settings_review_voice_target") || "primary";
          const configuredVoice = voiceTarget === "secondary"
            ? (localStorage.getItem(`settings_secondary_piper_model_${langShort}`) || localStorage.getItem("settings_secondary_piper_model") || "")
            : (localStorage.getItem(`settings_primary_piper_model_${langShort}`) || localStorage.getItem("settings_primary_piper_model") || "");
          if (isSupertonic3Voice(configuredVoice)) {
            return null;
          }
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
    async (ctx: BaseAudioContext, text: string, lang: string): Promise<AudioBuffer | null> => {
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
    (ctx: BaseAudioContext | null, text: string, lang: string): AudioBuffer | null => {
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
    if (!effectiveOpen || !enableVoice || activeItems.length === 0) return;
    preloadAllVoices();
  }, [effectiveOpen, enableVoice, voiceWithArticle, activeItems, preloadAllVoices]);

  const playPreviewTick = useCallback((isRevealDing: boolean) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!previewAudioCtxRef.current || previewAudioCtxRef.current.state === "closed") {
        previewAudioCtxRef.current = new AudioCtx();
      }
      const ctx = previewAudioCtxRef.current;

      const emitTone = () => {
        if (ctx.state !== "running") return;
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
      };

      if (ctx.state === "suspended") {
        ctx.resume().then(emitTone).catch(() => {});
      } else {
        emitTone();
      }
    } catch {}
  }, []);

  // Draw pixel-identical 1080x1920 preview
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    if (activeItems.length === 0) {
      partBoxesRef.current = [];
      const theme = REEL_THEMES[themeId];
      const grad = ctx.createLinearGradient(0, 0, 0, 1920);
      grad.addColorStop(0, theme.bgTop);
      grad.addColorStop(1, theme.bgBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1920);
      ctx.fillStyle = theme.textPrimary;
      ctx.font = `700 44px ${(REEL_FONTS[fontId] || REEL_FONTS.alexandria).stack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "rtl";
      ctx.fillText("اختر بطاقة واحدة على الأقل للمعاينة", 540, 960);
      return;
    }

    const clamped = Math.min(Math.max(0, previewTime), Math.max(0.001, totalDuration - 0.001));
    if (introDuration > 0 && clamped < introDuration) {
      partBoxesRef.current = [];
      drawIntroFrame(ctx, 1080, 1920, {
        introElapsed: clamped,
        themeId,
        fontId,
        seriesLabel: introSeriesTitle,
        subtitleLabel: introSubtitle,
        topicTitle: introTitle.trim() || folderName || "المفردات",
        introImage: introImgRef.current,
        loadedLogo: brandLogoImgRef.current,
        pageHandle,
        introTransparentBg,
      });
      if (showSafeZone && !isExporting) {
        drawSafeZoneOverlay(ctx, 1080, 1920);
      }
      return;
    }

    if (showOutro && clamped >= quizEnd) {
      partBoxesRef.current = [];
      drawOutroFrame(ctx, 1080, 1920, {
        outroElapsed: clamped - quizEnd,
        outroSec,
        themeId,
        outroStyle,
        fontId,
        pageHandle,
        loadedLogo: brandLogoImgRef.current,
        loadedWhatsappLogo: whatsappLogoImgRef.current,
        whatsappNumber,
        outroTitle,
        totalSlides: activeItems.length,
        transparentImageBg,
        showTopHud,
        outroCtaEnabled,
        outroCtaText,
      });
      if (showSafeZone && !isExporting) {
        drawSafeZoneOverlay(ctx, 1080, 1920);
      }
      return;
    }

    const quizTime = Math.max(0, clamped - introDuration);
    const slideIndex = Math.min(activeItems.length - 1, Math.floor(quizTime / slideDuration));
    const slideElapsed = quizTime - slideIndex * slideDuration;
    const item = activeItems[slideIndex];
    const effectiveCard = getEffectiveReelCard(item);
    const img = showImages
      ? cardImagesRef.current.get(getCardImageMapKey(effectiveCard)) ||
        (effectiveCard.frontImage ? loadedImagesRef.current.get(effectiveCard.frontImage) || null : null)
      : null;

    partBoxesRef.current = drawReelFrame(ctx, 1080, 1920, {
      item,
      slideIndex,
      totalSlides: activeItems.length,
      slideElapsed,
      countdownSec,
      revealSec,
      themeId,
      optionCardStyle,
      templateId,
      fontId,
      pageHandle,
      loadedImage: img,
      loadedLogo: brandLogoImgRef.current,
      loadedWhatsappLogo: whatsappLogoImgRef.current,
      showLogoInVideo,
      showContactInVideo,
      showFooter,
      transparentImageBg,
      imageFitMode,
      whatsappNumber,
      layout,
      selectedParts: !isPlaying && !isExporting ? selectedParts : [],
      showCenterGuide: isDragging && showCenterGuide,
      hiddenParts,
      showTopHud,
      customHeaderText: customHeaders[templateId] || "",
    });
    if (showSafeZone && !isExporting) {
      drawSafeZoneOverlay(ctx, 1080, 1920);
    }
  }, [
    previewTime,
    activeItems,
    slideDuration,
    introDuration,
    quizEnd,
    totalDuration,
    countdownSec,
    revealSec,
    themeId,
    outroStyle,
    optionCardStyle,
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
    imageFitMode,
    showSafeZone,
    whatsappNumber,
    showIntro,
    introSeriesTitle,
    introSubtitle,
    introTitle,
    introImageUrl,
    introTransparentBg,
    folderName,
    showOutro,
    outroSec,
    outroTitle,
    outroCtaEnabled,
    outroCtaText,
    layout,
    selectedParts,
    hiddenParts,
    showTopHud,
    customHeaders,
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
    if (introDuration > 0 && previewTimeRef.current < introDuration) return;
    if (showOutro && previewTimeRef.current >= quizEnd) return;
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
    (item: ReelQuestionItem, isAnswerPhase: boolean = false) => {
      if (!enableVoice) return;
      const ctx = ensurePreviewAudioCtx();
      if (!ctx) return;
      // In article challenge, speak bare noun before reveal so answer isn't spoiled, and full noun+article on reveal!
      const useArticle = templateId === "quiz_article" ? isAnswerPhase : voiceWithArticle;
      const word = getCardSpokenText(item.card, useArticle);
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
    [
      enableVoice,
      templateId,
      voiceWithArticle,
      ensurePreviewAudioCtx,
      stopActivePreviewVoice,
      getCachedDecodedVoice,
      decodeVoiceBuffer,
    ]
  );

  useEffect(() => {
    if (!isPlaying) {
      stopActivePreviewVoice();
      return;
    }
    if (activeItems.length === 0 || isExporting) return;

    let cancelled = false;
    let rafId = 0;
    let lastTs = performance.now();
    let lastMarker = "";
    let lastQuestionSpokenSlide = -1;
    let lastAnswerSpokenSlide = -1;

    const wantQuestion = voiceTiming === "question" || voiceTiming === "both";
    const wantAnswer = voiceTiming === "answer" || voiceTiming === "both";

    const startLoop = () => {
      if (cancelled) return;
      lastTs = performance.now();

      // Trigger slide audio immediately on playback start based on selected voiceTiming
      const initialClamped = Math.min(Math.max(0, previewTimeRef.current), Math.max(0.001, totalDuration - 0.001));
      if (initialClamped >= introDuration && (!showOutro || initialClamped < quizEnd)) {
        const initialQuizTime = initialClamped - introDuration;
        const initialSlideIdx = Math.min(activeItems.length - 1, Math.floor(initialQuizTime / slideDuration));
        const initialElapsed = initialQuizTime - initialSlideIdx * slideDuration;
        if (activeItems[initialSlideIdx]) {
          if (wantQuestion && initialElapsed < countdownSec) {
            lastQuestionSpokenSlide = initialSlideIdx;
            playSlideVoiceNow(activeItems[initialSlideIdx], false);
          } else if (wantAnswer && initialElapsed >= countdownSec) {
            lastAnswerSpokenSlide = initialSlideIdx;
            playSlideVoiceNow(activeItems[initialSlideIdx], true);
          }
        }
      }

      const step = (now: number) => {
        if (cancelled) return;
        const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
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

        if (introDuration > 0 && next < introDuration) {
          lastMarker = "intro";
        } else if (showOutro && next >= quizEnd) {
          if (lastMarker !== "outro") {
            lastMarker = "outro";
            if (enableSfx) playPreviewTick(true);
          }
        } else {
          const qTime = next - introDuration;
          const slideIdx = Math.min(activeItems.length - 1, Math.floor(qTime / slideDuration));
          const sElapsed = qTime - slideIdx * slideDuration;
          const secBucket = Math.floor(sElapsed);
          const marker = sElapsed >= countdownSec ? `${slideIdx}:reveal` : `${slideIdx}:tick:${secBucket}`;

          if (activeItems[slideIdx]) {
            if (wantQuestion && slideIdx !== lastQuestionSpokenSlide && sElapsed < countdownSec) {
              lastQuestionSpokenSlide = slideIdx;
              playSlideVoiceNow(activeItems[slideIdx], false);
            }
            if (wantAnswer && slideIdx !== lastAnswerSpokenSlide && sElapsed >= countdownSec) {
              lastAnswerSpokenSlide = slideIdx;
              playSlideVoiceNow(activeItems[slideIdx], true);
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
    };

    const audioCtx = ensurePreviewAudioCtx();
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx
        .resume()
        .then(() => {
          if (!cancelled) startLoop();
        })
        .catch(() => {
          if (!cancelled) startLoop();
        });
    } else {
      startLoop();
    }

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stopActivePreviewVoice();
    };
  }, [
    isPlaying,
    activeItems,
    isExporting,
    introDuration,
    quizEnd,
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
    ctx: BaseAudioContext,
    dest: AudioNode,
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
    setExportStatus("جاري تجهيز الصور والنطق الألماني بجودة FHD...");

    let transcodeTicker: number | null = null;
    let exportCtx: AudioContext | null = null;
    try {
      await ensureCanvasFontLoaded(fontId);

      const loadedAssets = await Promise.all(
        activeItems.map(async (item) => {
          const img = showImages ? await loadCardImage(getEffectiveReelCard(item)) : null;
          const lang = item.card.frontLang || "de";
          const qSpoken = getCardSpokenText(
            item.card,
            templateId === "quiz_article" ? false : voiceWithArticle
          );
          const aSpoken = getCardSpokenText(
            item.card,
            templateId === "quiz_article" ? true : voiceWithArticle
          );
          const qBytes = enableVoice ? await ensureVoiceArrayBuffer(qSpoken, lang) : null;
          const aBytes =
            enableVoice && aSpoken !== qSpoken
              ? await ensureVoiceArrayBuffer(aSpoken, lang)
              : qBytes;
          return { img, qSpoken, aSpoken, lang, qBytes, aBytes };
        })
      );

      const loadedLogoForExport = logoDataUrl
        ? brandLogoImgRef.current || (await decodeImageFromSrc(logoDataUrl))
        : null;
      const loadedWhatsappLogoForExport = whatsappLogoDataUrl
        ? whatsappLogoImgRef.current || (await decodeImageFromSrc(whatsappLogoDataUrl))
        : null;
      const loadedIntroImgForExport =
        showIntro && introImageUrl
          ? introImgRef.current || (await loadSafeImage(introImageUrl))
          : null;

      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = 1080;
      exportCanvas.height = 1920;
      const ctx = exportCanvas.getContext("2d");
      if (!ctx) throw new Error("تعذر تهيئة لوحة الرسم.");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      const renderFrameAt = (timeSec: number) => {
        const clamped = Math.min(Math.max(0, timeSec), Math.max(0.001, totalDuration - 0.001));
        if (introDuration > 0 && clamped < introDuration) {
          drawIntroFrame(ctx, 1080, 1920, {
            introElapsed: clamped,
            themeId,
            fontId,
            seriesLabel: introSeriesTitle,
            subtitleLabel: introSubtitle,
            topicTitle: introTitle.trim() || folderName || "المفردات",
            introImage: loadedIntroImgForExport,
            loadedLogo: loadedLogoForExport,
            pageHandle,
            introTransparentBg,
          });
        } else if (showOutro && clamped >= quizEnd) {
          drawOutroFrame(ctx, 1080, 1920, {
            outroElapsed: clamped - quizEnd,
            outroSec,
            themeId,
            outroStyle,
            fontId,
            pageHandle,
            loadedLogo: loadedLogoForExport,
            loadedWhatsappLogo: loadedWhatsappLogoForExport,
            whatsappNumber,
            outroTitle,
            totalSlides: activeItems.length,
            transparentImageBg,
            showTopHud,
            outroCtaEnabled,
            outroCtaText,
          });
        } else {
          const quizTime = Math.max(0, clamped - introDuration);
          const slideIndex = Math.min(activeItems.length - 1, Math.floor(quizTime / slideDuration));
          const slideElapsed = quizTime - slideIndex * slideDuration;
          drawReelFrame(ctx, 1080, 1920, {
            item: activeItems[slideIndex],
            slideIndex,
            totalSlides: activeItems.length,
            slideElapsed,
            countdownSec,
            revealSec,
            themeId,
            optionCardStyle,
            templateId,
            fontId,
            pageHandle,
            loadedImage: loadedAssets[slideIndex]?.img || null,
            loadedLogo: loadedLogoForExport,
            loadedWhatsappLogo: loadedWhatsappLogoForExport,
            showLogoInVideo,
            showContactInVideo,
            showFooter,
            transparentImageBg,
            imageFitMode,
            whatsappNumber,
            layout,
            selectedParts: [],
            showCenterGuide: false,
            hiddenParts,
            showTopHud,
            customHeaderText: customHeaders[templateId] || "",
          });
        }
      };

      const scheduleTimelineAudioOnContext = async (targetCtx: BaseAudioContext, dest: AudioNode, audioStart: number) => {
        const decodedList = await Promise.all(
          loadedAssets.map(async (asset) => {
            if (!enableVoice) return { qBuf: null, aBuf: null };
            const qBuf = asset.qBytes ? await decodeVoiceBuffer(targetCtx, asset.qSpoken, asset.lang) : null;
            const aBuf =
              asset.aSpoken === asset.qSpoken
                ? qBuf
                : asset.aBytes
                  ? await decodeVoiceBuffer(targetCtx, asset.aSpoken, asset.lang)
                  : null;
            return { qBuf, aBuf };
          })
        );
        activeItems.forEach((_, sIdx) => {
          const slideOffset = introDuration + sIdx * slideDuration;
          if (enableSfx) {
            for (let sec = 0; sec < countdownSec; sec++) {
              scheduleAudioTone(targetCtx, dest, audioStart + slideOffset + sec, false);
            }
            scheduleAudioTone(targetCtx, dest, audioStart + slideOffset + countdownSec, true);
          }
          const { qBuf, aBuf } = decodedList[sIdx] || { qBuf: null, aBuf: null };
          if (enableVoice) {
            if ((voiceTiming === "question" || voiceTiming === "both") && qBuf) {
              const srcQ = targetCtx.createBufferSource();
              srcQ.buffer = qBuf;
              srcQ.connect(dest);
              const startQ = audioStart + slideOffset + 0.03;
              const maxWindowQ = voiceTiming === "both" ? countdownSec - 0.08 : slideDuration - 0.08;
              srcQ.start(startQ);
              srcQ.stop(startQ + Math.min(qBuf.duration + 0.05, Math.max(0.25, maxWindowQ)));
            }
            if ((voiceTiming === "answer" || voiceTiming === "both") && aBuf) {
              const srcA = targetCtx.createBufferSource();
              srcA.buffer = aBuf;
              srcA.connect(dest);
              const startA = audioStart + slideOffset + countdownSec + 0.03;
              srcA.start(startA);
              srcA.stop(startA + Math.min(aBuf.duration + 0.05, Math.max(0.25, revealSec - 0.08)));
            }
          }
        });
        if (showOutro && enableSfx) {
          scheduleAudioTone(targetCtx, dest, audioStart + quizEnd, true);
        }
      };

      let mp4Blob: Blob | null = null;

      // 1. Primary True-FHD Path: Offline WebCodecs H.264 + AAC -> native MP4 (no real-time downscaling, no upload limit)
      const hasWebCodecs =
        typeof VideoEncoder !== "undefined" &&
        typeof AudioEncoder !== "undefined" &&
        typeof VideoFrame !== "undefined" &&
        typeof AudioData !== "undefined" &&
        typeof OfflineAudioContext !== "undefined";

      if (hasWebCodecs) {
        try {
          let supportedVideoConfig: VideoEncoderConfig | null = null;
          const h264Codecs = ["avc1.64002a", "avc1.4d402a", "avc1.42e02a"];
          const hwModes: HardwareAcceleration[] = ["prefer-hardware", "no-preference"];
          outerCodecSearch: for (const codec of h264Codecs) {
            for (const hw of hwModes) {
              const cfg: VideoEncoderConfig = {
                codec,
                width: 1080,
                height: 1920,
                bitrate: 14_000_000,
                framerate: 30,
                hardwareAcceleration: hw,
              };
              const check = await VideoEncoder.isConfigSupported(cfg).catch(() => null);
              if (check?.supported) {
                supportedVideoConfig = cfg;
                break outerCodecSearch;
              }
            }
          }

          const audioCfg: AudioEncoderConfig = {
            codec: "mp4a.40.2",
            numberOfChannels: 2,
            sampleRate: 48000,
            bitrate: 192_000,
          };
          const audioCheck = await AudioEncoder.isConfigSupported(audioCfg).catch(() => null);

          if (supportedVideoConfig && audioCheck?.supported) {
            setExportStatus("جاري معالجة الصوت بدقة عالية...");
            setExportProgress(6);

            const sampleRate = 48000;
            const totalSamples = Math.max(4800, Math.ceil(totalDuration * sampleRate));
            const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);
            await scheduleTimelineAudioOnContext(offlineCtx, offlineCtx.destination, 0);
            const renderedAudio = await offlineCtx.startRendering();

            const fps = 30;
            const totalFrames = Math.max(1, Math.ceil(totalDuration * fps));
            const frameDurationUs = Math.round(1_000_000 / fps);

            const muxerTarget = new ArrayBufferTarget();
            const muxer = new Muxer({
              target: muxerTarget,
              video: {
                codec: "avc",
                width: 1080,
                height: 1920,
                frameRate: fps,
              },
              audio: {
                codec: "aac",
                numberOfChannels: 2,
                sampleRate,
              },
              fastStart: "in-memory",
              firstTimestampBehavior: "offset",
            });

            let codecError: Error | null = null;
            const videoEncoder = new VideoEncoder({
              output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
              error: (err) => {
                codecError = err instanceof Error ? err : new Error(String(err));
              },
            });
            videoEncoder.configure(supportedVideoConfig);

            const audioEncoder = new AudioEncoder({
              output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
              error: (err) => {
                codecError = err instanceof Error ? err : new Error(String(err));
              },
            });
            audioEncoder.configure(audioCfg);

            setExportStatus("جاري تصدير الفيديو بدقة 1080×1920 FHD حقيقية (MP4)...");

            // Encode rendered stereo PCM audio in 1024-sample AAC frames
            const ch0 = renderedAudio.getChannelData(0);
            const ch1 = renderedAudio.numberOfChannels > 1 ? renderedAudio.getChannelData(1) : ch0;
            const audioChunkSize = 1024;
            for (let offset = 0; offset < renderedAudio.length; offset += audioChunkSize) {
              if (codecError) throw codecError;
              const frames = Math.min(audioChunkSize, renderedAudio.length - offset);
              const planar = new Float32Array(frames * 2);
              planar.set(ch0.subarray(offset, offset + frames), 0);
              planar.set(ch1.subarray(offset, offset + frames), frames);
              const audioData = new AudioData({
                format: "f32-planar",
                sampleRate,
                numberOfChannels: 2,
                numberOfFrames: frames,
                timestamp: Math.round((offset / sampleRate) * 1_000_000),
                data: planar,
              });
              audioEncoder.encode(audioData);
              audioData.close();
            }

            // Encode every video frame at full 1080x1920 resolution (no real-time downscaling)
            for (let f = 0; f < totalFrames; f++) {
              if (codecError) throw codecError;
              while (videoEncoder.encodeQueueSize > 8) {
                await new Promise((r) => window.setTimeout(r, 6));
                if (codecError) throw codecError;
              }
              const tSec = f / fps;
              renderFrameAt(tSec);
              const frame = new VideoFrame(exportCanvas, {
                timestamp: Math.round(f * (1_000_000 / fps)),
                duration: frameDurationUs,
              });
              videoEncoder.encode(frame, { keyFrame: f % 60 === 0 });
              frame.close();

              if (f % 4 === 0 || f === totalFrames - 1) {
                const pct = 10 + Math.round(((f + 1) / totalFrames) * 85);
                setExportProgress(Math.min(95, pct));
                await new Promise((r) => window.setTimeout(r, 0));
              }
            }

            setExportStatus("جاري إنهاء ملف MP4...");
            await Promise.all([videoEncoder.flush(), audioEncoder.flush()]);
            if (codecError) throw codecError;
            videoEncoder.close();
            audioEncoder.close();
            muxer.finalize();
            mp4Blob = new Blob([muxerTarget.buffer], { type: "video/mp4" });
          }
        } catch (webCodecsErr) {
          console.warn("[Reels WebCodecs Fallback]", webCodecsErr);
          mp4Blob = null;
        }
      }

      // 2. Fallback Path (for browsers without WebCodecs H.264/AAC): High-bitrate VP9 WebM + Chunked Server FFmpeg MP4
      if (!mp4Blob) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        exportCtx = new AudioCtx();
        if (exportCtx.state === "suspended") {
          await exportCtx.resume().catch(() => {});
        }

        const audioDest = exportCtx.createMediaStreamDestination();
        const keepAliveOsc = exportCtx.createOscillator();
        const keepAliveGain = exportCtx.createGain();
        keepAliveGain.gain.value = 0.0001;
        keepAliveOsc.connect(keepAliveGain);
        keepAliveGain.connect(audioDest);
        keepAliveOsc.start();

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

        // Prefer standard VP9/VP8 WebM over Chromium's non-standard H264-in-WebM for clean FFmpeg transcoding
        const mimeCandidates = [
          "video/webm;codecs=vp9,opus",
          "video/webm;codecs=vp8,opus",
          "video/webm;codecs=vp9",
          "video/webm;codecs=vp8",
          "video/webm",
        ];
        const supportedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
        const recorder = new MediaRecorder(combinedStream, {
          ...(supportedMime ? { mimeType: supportedMime } : {}),
          videoBitsPerSecond: 14_000_000,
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

        renderFrameAt(0);
        if (supportsManualFrame) videoTrack?.requestFrame?.();

        const audioStart = exportCtx.currentTime + 0.08;
        await scheduleTimelineAudioOnContext(exportCtx, audioDest, audioStart);

        setExportStatus(`جاري تسجيل الفيديو بجودة FHD (${Math.round(totalDuration)} ثانية)...`);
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
              if (supportsManualFrame) videoTrack?.requestFrame?.();
              setExportProgress(72);
              window.setTimeout(resolve, 60);
              return;
            }

            if (now >= nextFrameDue - 2) {
              renderFrameAt(elapsed);
              if (supportsManualFrame) videoTrack?.requestFrame?.();
              while (nextFrameDue <= now) {
                nextFrameDue += frameIntervalMs;
              }
              const pct = Math.min(72, Math.round((elapsed / totalDuration) * 72));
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

        setExportStatus("جاري التحويل إلى MP4 بدقة FHD على الخادم...");
        setExportProgress(75);

        // Use chunked upload (> 4MB per chunk) so Cloud Run 32MB request limits never block conversion
        const CHUNK_SIZE = 4 * 1024 * 1024;
        if (webmBlob.size <= 10 * 1024 * 1024) {
          const form = new FormData();
          form.append("video", webmBlob, "reel.webm");
          transcodeTicker = window.setInterval(() => {
            setExportProgress((p) => (p < 97 ? p + 1 : p));
          }, 550);
          const convertRes = await authFetch("/api/reels/convert-mp4", {
            method: "POST",
            body: form,
          });
          if (!convertRes.ok) {
            const errJson = await convertRes.json().catch(() => ({}));
            throw new Error(errJson?.error || "تعذر تحويل الفيديو إلى MP4 على الخادم.");
          }
          mp4Blob = await convertRes.blob();
        } else {
          const initRes = await authFetch("/api/reels/convert-mp4/init", { method: "POST" });
          const initJson = await initRes.json().catch(() => ({}));
          if (!initRes.ok || !initJson?.uploadId) {
            throw new Error(initJson?.error || "تعذر بدء رفع الفيديو للتحويل إلى MP4.");
          }
          const uploadId: string = initJson.uploadId;
          const totalChunks = Math.ceil(webmBlob.size / CHUNK_SIZE);
          for (let c = 0; c < totalChunks; c++) {
            const slice = webmBlob.slice(c * CHUNK_SIZE, Math.min(webmBlob.size, (c + 1) * CHUNK_SIZE));
            const chunkForm = new FormData();
            chunkForm.append("uploadId", uploadId);
            chunkForm.append("chunk", slice, `part_${c}.webm`);
            const chunkRes = await authFetch("/api/reels/convert-mp4/chunk", {
              method: "POST",
              body: chunkForm,
            });
            if (!chunkRes.ok) {
              const errJson = await chunkRes.json().catch(() => ({}));
              throw new Error(errJson?.error || "تعذر رفع جزء من الفيديو أثناء التحويل إلى MP4.");
            }
            setExportProgress(75 + Math.round(((c + 1) / totalChunks) * 15));
          }
          transcodeTicker = window.setInterval(() => {
            setExportProgress((p) => (p < 98 ? p + 1 : p));
          }, 600);
          const finishRes = await authFetch("/api/reels/convert-mp4/finish", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ uploadId }),
          });
          if (!finishRes.ok) {
            const errJson = await finishRes.json().catch(() => ({}));
            throw new Error(errJson?.error || "تعذر إتمام تحويل الفيديو إلى MP4.");
          }
          mp4Blob = await finishRes.blob();
        }

        if (transcodeTicker) {
          window.clearInterval(transcodeTicker);
          transcodeTicker = null;
        }
      }

      setExportProgress(100);
      const url = URL.createObjectURL(mp4Blob);
      const a = document.createElement("a");
      a.href = url;
      const safeFolder = (folderName || "library").replace(/[^\w\u0600-\u06FF-]+/g, "_");
      a.download = `reel_${safeFolder}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setExportStatus("تم تنزيل الفيديو بصيغة MP4 بدقة 1080×1920 FHD بنجاح!");
    } catch (err: any) {
      if (transcodeTicker) window.clearInterval(transcodeTicker);
      console.error("[Reels Export Error]", err);
      setExportError(err?.message || "حدث خطأ أثناء إنشاء الفيديو.");
    } finally {
      setIsExporting(false);
      if (exportCtx) {
        exportCtx.close().catch(() => {});
      }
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
          currentAiBank,
          optionCount
        );
        return { ...q, options, correctIndex };
      })
    );
  };

  const handleRedistributeAllOptions = () => {
    setQuestions((prev) =>
      assignOptionsBatch(prev, sourceCards, templateId, voiceWithArticle, distractorSource, currentAiBank, optionCount)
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

  if (!effectiveOpen) return null;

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
      className="fixed top-[var(--app-offset-top,0px)] inset-x-0 z-[100] bg-slate-950 text-slate-100 w-full h-[var(--app-height)] max-h-[var(--app-height)] pb-[env(safe-area-inset-bottom)] flex flex-col overflow-hidden"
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
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setShowSafeZone((s) => !s)}
                        title="إظهار حدود المنطقة الآمنة لإنستغرام وتيك توك في المعاينة فقط"
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-black flex items-center gap-1 transition-colors cursor-pointer ${
                          showSafeZone
                            ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                            : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        <Scan className="w-3.5 h-3.5" />
                        <span>المنطقة الآمنة</span>
                      </button>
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
                      const isVisible = isPartVisible(p.key);
                      return (
                        <div
                          key={p.key}
                          className={`inline-flex items-center rounded-lg border text-xs font-black overflow-hidden transition-colors ${
                            isSel && isVisible
                              ? "bg-sky-500 border-sky-400 text-white"
                              : !isVisible
                                ? "bg-slate-900/70 border-slate-800 text-slate-500"
                                : "bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-800"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              if (!isVisible) setPartVisible(p.key, true);
                              if (
                                (introDuration > 0 && previewTimeRef.current < introDuration) ||
                                (showOutro && previewTimeRef.current >= quizEnd)
                              ) {
                                setIsPlaying(false);
                                setPreviewTime(introDuration);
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
                            className={`px-2.5 py-1.5 cursor-pointer ${!isVisible ? "line-through opacity-75" : ""}`}
                          >
                            {p.label}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPartVisible(p.key, !isVisible)}
                            title={isVisible ? `إخفاء ${p.label}` : `إظهار ${p.label}`}
                            aria-label={isVisible ? `إخفاء ${p.label}` : `إظهار ${p.label}`}
                            className={`px-1.5 py-1.5 border-r cursor-pointer transition-colors ${
                              isSel && isVisible
                                ? "border-sky-400/50 hover:bg-sky-600 text-white"
                                : "border-slate-700/70 hover:bg-slate-700 text-slate-400 hover:text-white"
                            }`}
                          >
                            {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 text-rose-400" />}
                          </button>
                        </div>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setShowTopHud((v) => !v)}
                      title="إظهار أو إخفاء شريط التقدم ورقم السؤال العلوي"
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border flex items-center gap-1 transition-colors cursor-pointer ${
                        showTopHud
                          ? "bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-800"
                          : "bg-slate-900/70 border-slate-800 text-slate-500 hover:text-slate-300"
                      }`}
                    >
                      {showTopHud ? <Eye className="w-3.5 h-3.5 text-sky-400" /> : <EyeOff className="w-3.5 h-3.5 text-rose-400" />}
                      <span className={!showTopHud ? "line-through" : ""}>الشريط العلوي</span>
                    </button>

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
                        const visibleKeys = PART_LABELS.filter((p) => isPartVisible(p.key)).map((p) => p.key);
                        if (visibleKeys.length === 0) return;
                        setSelectedParts((prev) =>
                          prev.length === visibleKeys.length ? [visibleKeys[0]] : visibleKeys
                        );
                      }}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-black border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    >
                      {selectedParts.length >= 4 ? "عنصر واحد" : "تحديد الكل"}
                    </button>
                  </div>

                  {primarySelectedPart && (
                    <div className="space-y-2.5 pt-2 border-t border-slate-800">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px] font-black text-sky-300">
                          تعديل: {PART_LABELS.find((p) => p.key === primarySelectedPart)?.label}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {primarySelectedPart === "options" && (
                            <div className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 overflow-hidden">
                              {[2, 3, 4].map((cnt) => (
                                <button
                                  key={cnt}
                                  type="button"
                                  onClick={() => handleChangeOptionCount(cnt)}
                                  className={`px-2 py-1 text-[11px] font-black cursor-pointer transition-colors ${
                                    optionCount === cnt
                                      ? "bg-sky-500 text-white"
                                      : "text-slate-400 hover:text-white hover:bg-slate-800"
                                  }`}
                                >
                                  {cnt} خيارات
                                </button>
                              ))}
                            </div>
                          )}
                          {primarySelectedPart === "wordImage" && (
                            <>
                              <button
                                type="button"
                                onClick={() => setTransparentImageBg((v) => !v)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-black cursor-pointer transition-colors ${
                                  !transparentImageBg
                                    ? "bg-sky-500/20 border-sky-400 text-sky-300"
                                    : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                                }`}
                              >
                                {transparentImageBg ? "ستروك أبيض: ملغي" : "ستروك أبيض: مفعّل"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setImageFitMode((m) => (m === "contain" ? "cover" : "contain"))
                                }
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-black cursor-pointer transition-colors ${
                                  imageFitMode === "contain"
                                    ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                                    : "bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700"
                                }`}
                              >
                                {imageFitMode === "contain" ? "بدون قص (كامل)" : "ملء الإطار (قص)"}
                              </button>
                              {(() => {
                                const isQuizSlide =
                                  activeItems.length > 0 &&
                                  previewTime >= introDuration &&
                                  (!showOutro || previewTime < quizEnd);
                                if (!isQuizSlide) return null;
                                const sIdx = Math.min(
                                  activeItems.length - 1,
                                  Math.floor(Math.max(0, previewTime - introDuration) / slideDuration)
                                );
                                const activeCardItem = activeItems[sIdx];
                                if (!activeCardItem) return null;
                                return (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => openSmartImageSearchForCard(activeCardItem.card.id)}
                                      className="px-2.5 py-1 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/60 text-indigo-200 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                                    >
                                      <Search className="w-3 h-3" />
                                      <span>تغيير صورة السؤال (مؤقت)</span>
                                    </button>
                                    {activeCardItem.customImageUrl && (
                                      <button
                                        type="button"
                                        onClick={() => handleResetTemporaryCardImage(activeCardItem.card.id)}
                                        className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-[11px] font-black cursor-pointer"
                                      >
                                        الأصلية
                                      </button>
                                    )}
                                  </>
                                );
                              })()}
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => setPartVisible(primarySelectedPart, false)}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                            <span>إخفاء العنصر</span>
                          </button>
                        </div>
                      </div>

                      {primarySelectedPart === "header" && (
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-400 shrink-0">نص العنوان:</span>
                          <input
                            type="text"
                            value={customHeaders[templateId] || ""}
                            onChange={(e) =>
                              setCustomHeaders((prev) => ({ ...prev, [templateId]: e.target.value }))
                            }
                            placeholder={
                              templateId === "quiz_article"
                                ? "ما أداة التعريف الصحيحة؟"
                                : templateId === "quiz_ar_to_de"
                                  ? "شنو اسمها بالألمانية؟"
                                  : "ما معنى هذه الكلمة؟"
                            }
                            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                          />
                          {(customHeaders[templateId] || "").trim() && (
                            <button
                              type="button"
                              onClick={() =>
                                setCustomHeaders((prev) => ({ ...prev, [templateId]: "" }))
                              }
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-black cursor-pointer shrink-0"
                            >
                              افتراضي
                            </button>
                          )}
                        </div>
                      )}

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

                {/* Presets & Share Box */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-3">
                  <input
                    ref={presetFileInputRef}
                    type="file"
                    accept=".json,.reelpreset.json,application/json"
                    onChange={handleImportPresetFile}
                    className="hidden"
                  />
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-black text-slate-200">البريسيتات ومشاركة الترتيب والقياسات</span>
                    {!isAddingPreset ? (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            setNewPresetName(`ترتيب ${layoutPresets.length + 1}`);
                            setIsAddingPreset(true);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                          <span>حفظ الترتيب</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyPresetCode()}
                          title="نسخ كود الترتيب والقياسات الحالي لمشاركته"
                          className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-black flex items-center gap-1.5 cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>مشاركة الحالي</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPresetFile()}
                          title="تصدير البريست الحالي كملف"
                          className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-black flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-sky-400" />
                          <span>ملف</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowImportPresetBox((v) => !v);
                            setImportPresetError(null);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg border text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                            showImportPresetBox
                              ? "bg-indigo-500/25 border-indigo-400 text-indigo-200"
                              : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5 text-indigo-400" />
                          <span>استيراد بريست</span>
                        </button>
                      </div>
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

                  {presetShareNotice && (
                    <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-3 py-1.5 text-[11px] font-black text-emerald-300 flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{presetShareNotice}</span>
                    </div>
                  )}

                  {showImportPresetBox && (
                    <div className="rounded-xl border border-indigo-500/40 bg-slate-900/80 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px] font-black text-indigo-200">
                          الصق كود البريست (ND-PRESET:...) أو ارفع ملف البريست
                        </span>
                        <button
                          type="button"
                          onClick={() => presetFileInputRef.current?.click()}
                          className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-black text-slate-200 flex items-center gap-1 cursor-pointer"
                        >
                          <Upload className="w-3 h-3 text-indigo-400" />
                          <span>رفع ملف .json</span>
                        </button>
                      </div>
                      <textarea
                        rows={2}
                        dir="ltr"
                        value={importPresetText}
                        onChange={(e) => {
                          setImportPresetText(e.target.value);
                          if (importPresetError) setImportPresetError(null);
                        }}
                        placeholder="ND-PRESET:..."
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] font-mono text-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      {importPresetError && (
                        <p className="text-[11px] font-bold text-rose-300">{importPresetError}</p>
                      )}
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setShowImportPresetBox(false);
                            setImportPresetError(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-black cursor-pointer"
                        >
                          إغلاق
                        </button>
                        <button
                          type="button"
                          disabled={!importPresetText.trim()}
                          onClick={() => handleImportPresetSubmit()}
                          className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                        >
                          تطبيق وحفظ البريست
                        </button>
                      </div>
                    </div>
                  )}

                  {layoutPresets.length === 0 ? (
                    <p className="text-[11px] font-bold text-slate-500">
                      لا توجد بريسيتات محفوظة بعد. عدّل أماكن وقياسات العناصر ثم اضغط حفظ أو مشاركة الحالي.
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
                            onClick={() => handleCopyPresetCode(preset)}
                            title="نسخ كود البريست للمشاركة"
                            className="px-2 py-1.5 border-r border-slate-700/80 hover:bg-sky-500/25 hover:text-sky-200 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadPresetFile(preset)}
                            title="تصدير البريست كملف"
                            className="px-2 py-1.5 border-r border-slate-700/80 hover:bg-indigo-500/25 hover:text-indigo-200 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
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
                    <span className="text-xs font-black text-slate-200">عدد ومصدر الخيارات النصية</span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <div className="inline-flex items-center rounded-lg border border-slate-700 bg-slate-900 overflow-hidden">
                        {[2, 3, 4].map((cnt) => (
                          <button
                            key={cnt}
                            type="button"
                            onClick={() => handleChangeOptionCount(cnt)}
                            className={`px-2.5 py-1 text-[11px] font-black cursor-pointer transition-colors ${
                              optionCount === cnt
                                ? "bg-sky-500 text-white"
                                : "text-slate-400 hover:text-white hover:bg-slate-800"
                            }`}
                          >
                            {cnt} خيارات
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={handleRedistributeAllOptions}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                      >
                        <Dices className="w-3.5 h-3.5 text-sky-400" />
                        <span>إعادة توزيع</span>
                      </button>
                    </div>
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
                          {templateId === "quiz_article"
                            ? "تحدي أداة التعريف (der / die / das)"
                            : templateId === "quiz_ar_to_de"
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
                    <div className="p-3 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-900/60">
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

                      <button
                        type="button"
                        onClick={() => handleSelectTemplate("quiz_article")}
                        className={`text-right p-3 rounded-xl border transition-all cursor-pointer ${
                          templateId === "quiz_article"
                            ? "border-emerald-500 bg-emerald-500/15 ring-1 ring-emerald-500"
                            : "border-slate-800 bg-slate-900 hover:bg-slate-800"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-black text-white">تحدي أداة التعريف (der/die/das)</span>
                          {templateId === "quiz_article" && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                        </div>
                        <p className="text-[11px] font-bold text-slate-400">
                          يُخفي الأداة ويختبر المشاهد بين der و die و das مع نطق الأداة عند كشف الحل.
                        </p>
                      </button>
                    </div>
                  )}
                </div>

                {/* Theme (10 Palettes) & Answer Card Styles (10 Styles) & Font & Handle */}
                <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-xs font-black text-slate-300">الألوان والثيمات (10 ستايلات)</label>
                      <span className="text-[10px] font-bold text-slate-500">
                        {REEL_THEMES[themeId].code} — {REEL_THEMES[themeId].label}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {(Object.keys(REEL_THEMES) as ReelThemeId[]).map((tId) => {
                        const th = REEL_THEMES[tId];
                        const active = themeId === tId;
                        return (
                          <button
                            key={tId}
                            type="button"
                            onClick={() => setThemeId(tId)}
                            className={`p-2 rounded-xl border text-right transition-all cursor-pointer flex flex-col gap-1.5 ${
                              active
                                ? "border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/50"
                                : "border-slate-800 bg-slate-900/90 hover:bg-slate-800"
                            }`}
                          >
                            <div
                              className="w-full h-7 rounded-lg flex items-center justify-between px-2 border border-white/10"
                              style={{ background: `linear-gradient(135deg, ${th.bgTop}, ${th.bgBottom})` }}
                            >
                              <span
                                className="w-3.5 h-3.5 rounded-full shadow-sm"
                                style={{ backgroundColor: th.accent }}
                              />
                              <span
                                className="text-[10px] font-black"
                                style={{ color: th.textPrimary }}
                              >
                                {th.code}
                              </span>
                            </div>
                            <span
                              className={`text-[11px] font-black truncate ${
                                active ? "text-sky-300" : "text-slate-300"
                              }`}
                            >
                              {th.label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-xs font-black text-slate-300">شكل بطاقات الخيارات (10 أنماط)</label>
                      <span className="text-[10px] font-bold text-slate-500">
                        {REEL_OPTION_STYLES.find((s) => s.id === optionCardStyle)?.code} —{" "}
                        {REEL_OPTION_STYLES.find((s) => s.id === optionCardStyle)?.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      {REEL_OPTION_STYLES.map((st) => {
                        const active = optionCardStyle === st.id;
                        const activeTheme = REEL_THEMES[themeId];
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setOptionCardStyle(st.id)}
                            className={`p-2 rounded-xl border text-right transition-all cursor-pointer flex flex-col gap-1.5 ${
                              active
                                ? "border-cyan-400 bg-cyan-500/15 ring-1 ring-cyan-400/50"
                                : "border-slate-800 bg-slate-900/90 hover:bg-slate-800"
                            }`}
                          >
                            <div
                              dir="ltr"
                              className={`w-full h-8 px-2 flex items-center gap-1.5 relative overflow-hidden ${
                                st.id === "card_02" || st.id === "card_10"
                                  ? "rounded-full"
                                  : st.id === "card_09"
                                    ? "rounded"
                                    : "rounded-lg"
                              } ${
                                st.id === "card_04" || st.id === "card_08"
                                  ? "border-0"
                                  : "border"
                              }`}
                              style={{
                                backgroundColor: "#141B36",
                                borderColor: "rgba(255,255,255,0.22)",
                              }}
                            >
                              {st.id === "card_04" && (
                                <span
                                  className="w-1 h-5 rounded-full shrink-0"
                                  style={{ backgroundColor: activeTheme.accent }}
                                />
                              )}
                              {st.id === "card_08" && (
                                <span
                                  className="absolute bottom-0 left-0 right-0 h-[2px]"
                                  style={{
                                    background: `linear-gradient(to right, ${activeTheme.accent} 32%, rgba(255,255,255,0.2) 32%)`,
                                  }}
                                />
                              )}
                              <span
                                className={`text-[10px] font-black w-4 h-4 flex items-center justify-center shrink-0 ${
                                  st.id === "card_03"
                                    ? "rounded-full border"
                                    : st.id === "card_09"
                                      ? "rounded-[2px] border"
                                      : st.id === "card_05"
                                        ? "rounded-[4px]"
                                        : st.id === "card_07"
                                          ? "rounded-[4px] bg-white/15"
                                          : ""
                                }`}
                                style={{
                                  borderColor:
                                    st.id === "card_03" || st.id === "card_09"
                                      ? activeTheme.accent
                                      : undefined,
                                  backgroundColor:
                                    st.id === "card_05" ? activeTheme.accent : undefined,
                                  color:
                                    st.id === "card_05"
                                      ? activeTheme.badgeText
                                      : activeTheme.accent,
                                }}
                              >
                                1
                              </span>
                              {st.id === "card_02" && (
                                <span className="w-[1px] h-4 bg-white/30 shrink-0" />
                              )}
                              <span className="h-1.5 flex-1 rounded-full bg-white/25" />
                            </div>
                            <span
                              className={`text-[10px] font-black truncate ${
                                active ? "text-cyan-300" : "text-slate-300"
                              }`}
                            >
                              {st.code} {st.label}
                            </span>
                          </button>
                        );
                      })}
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
                    <div className="space-y-3">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <label className="block text-xs font-black text-slate-300">نص السؤال / العنوان</label>
                          {(customHeaders[templateId] || "").trim() && (
                            <button
                              type="button"
                              onClick={() =>
                                setCustomHeaders((prev) => ({ ...prev, [templateId]: "" }))
                              }
                              className="text-[11px] font-black text-sky-400 hover:text-sky-300 cursor-pointer"
                            >
                              استعادة الافتراضي
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          value={customHeaders[templateId] || ""}
                          onChange={(e) =>
                            setCustomHeaders((prev) => ({ ...prev, [templateId]: e.target.value }))
                          }
                          placeholder={
                            templateId === "quiz_ar_to_de" ? "شنو اسمها بالألمانية؟" : "ما معنى هذه الكلمة؟"
                          }
                          className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                        />
                      </div>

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
                            : "bg-amber-500/15 border-amber-400/60 text-amber-200 hover:bg-amber-500/20"
                        }`}
                      >
                        {transparentImageBg && <Check className="w-3.5 h-3.5" />}
                        <span>{transparentImageBg ? "بدون ستروك / إطار أبيض حول الصور" : "ستروك / إطار أبيض حول الصور (مفعّل)"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setImageFitMode((m) => (m === "contain" ? "cover" : "contain"))}
                        className={`w-full px-3 py-1.5 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                          imageFitMode === "contain"
                            ? "bg-emerald-500/20 border-emerald-500 text-emerald-300"
                            : "bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        {imageFitMode === "contain" && <Check className="w-3.5 h-3.5" />}
                        <span>
                          {imageFitMode === "contain"
                            ? "كامل الصورة بدون قص أطراف (مفعّل)"
                            : "ملء المربع مع قص الأطراف (Cover)"}
                        </span>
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

                    {/* WhatsApp Number + Custom PNG Icon + In-Video Toggle */}
                    <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-2.5">
                      <input
                        ref={whatsappLogoFileInputRef}
                        type="file"
                        accept="image/png,image/*"
                        onChange={handleWhatsappLogoFileUpload}
                        className="hidden"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-xs font-black text-slate-300">رقم الواتساب للتواصل</label>
                        {whatsappLogoDataUrl && (
                          <button
                            type="button"
                            onClick={() => setWhatsappLogoDataUrl("")}
                            className="text-[11px] font-black text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>إرجاع الافتراضي</span>
                          </button>
                        )}
                      </div>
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

                      <div className="flex items-center gap-2">
                        {whatsappLogoDataUrl ? (
                          <img
                            src={whatsappLogoDataUrl}
                            alt="شعار الواتساب"
                            className="w-9 h-9 rounded-lg object-contain bg-slate-950 p-1 border border-slate-700 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg border border-dashed border-slate-700 bg-slate-950 flex items-center justify-center text-emerald-400 shrink-0">
                            <Phone className="w-4 h-4" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => whatsappLogoFileInputRef.current?.click()}
                          className="flex-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-black text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{whatsappLogoDataUrl ? "تغيير شعار الواتساب (PNG)" : "رفع شعار الواتساب (PNG)"}</span>
                        </button>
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

                  {/* Optional Opening Intro Slide (Series + Title + Search Image + Logo) */}
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3">
                    <input
                      ref={introFileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleIntroFileUpload}
                      className="hidden"
                    />
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          const next = !showIntro;
                          setShowIntro(next);
                          if (next && activeItems.length > 0) {
                            setIsPlaying(false);
                            setPreviewTime(0);
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-black flex items-center gap-2 cursor-pointer ${
                          showIntro
                            ? "bg-sky-500/20 border-sky-400 text-sky-300"
                            : "bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800"
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{showIntro ? "شريحة المقدمة الاختيارية مفعّلة" : "تفعيل شريحة المقدمة الاختيارية"}</span>
                      </button>

                      {showIntro && activeItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsPlaying(false);
                            setPreviewTime(0);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[11px] font-black cursor-pointer"
                        >
                          معاينة المقدمة
                        </button>
                      )}
                    </div>

                    {showIntro && (
                      <div className="space-y-3 pt-1">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-black text-slate-300 mb-1">
                              اسم الموضوع (العنوان الكبير)
                            </label>
                            <input
                              type="text"
                              value={introTitle}
                              onChange={(e) => setIntroTitle(e.target.value)}
                              placeholder={folderName || "مثال: الفواكه"}
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-black text-slate-400 mb-1">مدة المقدمة</label>
                            <div className="grid grid-cols-4 gap-1">
                              {[1, 1.5, 2, 3].map((sec) => (
                                <button
                                  key={sec}
                                  type="button"
                                  onClick={() => setIntroSec(sec)}
                                  className={`py-1.5 rounded-lg text-xs font-black border cursor-pointer ${
                                    introSec === sec
                                      ? "bg-sky-500/25 border-sky-400 text-sky-300"
                                      : "bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-800"
                                  }`}
                                >
                                  {sec}ث
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-black text-slate-400 mb-1">
                              السطر العلوي (السلسلة)
                            </label>
                            <input
                              type="text"
                              value={introSeriesTitle}
                              onChange={(e) => setIntroSeriesTitle(e.target.value)}
                              placeholder="سلسلة المفردات الألمانية"
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-black text-slate-400 mb-1">
                              الكلمة الفرعية
                            </label>
                            <input
                              type="text"
                              dir="ltr"
                              value={introSubtitle}
                              onChange={(e) => setIntroSubtitle(e.target.value)}
                              placeholder="Wortschatz"
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                            />
                          </div>
                        </div>

                        {/* Intro Image Picker via Search or Upload */}
                        <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[11px] font-black text-slate-300">صورة المقدمة (بحث ذكي 100+ أو رفع)</span>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={openSmartImageSearchForIntro}
                                className="px-2.5 py-1 rounded-md bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/60 text-[10px] font-black text-indigo-200 flex items-center gap-1 cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>بحث ذكي بالضوابط (100+)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setIntroTransparentBg((v) => !v)}
                                className={`px-2.5 py-1 rounded-md border text-[10px] font-black cursor-pointer ${
                                  introTransparentBg
                                    ? "bg-sky-500/20 border-sky-500 text-sky-300"
                                    : "bg-amber-500/15 border-amber-400/60 text-amber-200 hover:bg-amber-500/20"
                                }`}
                              >
                                {introTransparentBg ? "بدون ستروك أبيض" : "ستروك / إطار أبيض (مفعّل)"}
                              </button>
                              <button
                                type="button"
                                onClick={() => introFileInputRef.current?.click()}
                                className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-black text-slate-200 flex items-center gap-1 cursor-pointer"
                              >
                                <Upload className="w-3 h-3 text-sky-400" />
                                <span>رفع</span>
                              </button>
                              {introImageUrl && (
                                <button
                                  type="button"
                                  onClick={() => setIntroImageUrl("")}
                                  className="px-2 py-1 rounded-md bg-rose-500/15 hover:bg-rose-500/25 text-[10px] font-black text-rose-300 cursor-pointer"
                                >
                                  حذف
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            {introImageUrl && (
                              <img
                                src={introImageUrl}
                                alt="صورة المقدمة"
                                className="w-10 h-10 rounded-lg object-contain bg-white border border-slate-700 shrink-0"
                              />
                            )}
                            <input
                              type="text"
                              value={introSearchQuery}
                              onChange={(e) => setIntroSearchQuery(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleSearchIntroImages();
                                }
                              }}
                              placeholder="ابحث بالعربي أو الألماني أو الإنجليزي (مثال: زيت، فواكه)..."
                              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                            />
                            <button
                              type="button"
                              disabled={isSearchingIntroImages || !introSearchQuery.trim()}
                              onClick={() => handleSearchIntroImages()}
                              className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                            >
                              {isSearchingIntroImages ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Search className="w-3.5 h-3.5" />
                              )}
                              <span>بحث</span>
                            </button>
                          </div>

                          {introSearchError && (
                            <p className="text-[11px] font-bold text-rose-300">{introSearchError}</p>
                          )}

                          {introSearchResults.length > 0 && (
                            <div className="grid grid-cols-5 sm:grid-cols-6 gap-1.5 max-h-56 overflow-y-auto pt-1">
                              {introSearchResults.map((imgItem) => {
                                const selected = introImageUrl === imgItem.full;
                                const isSelecting = selectingSearchImageId === imgItem.id;
                                return (
                                  <button
                                    key={imgItem.id}
                                    type="button"
                                    onClick={async () => {
                                      setSelectingSearchImageId(imgItem.id);
                                      const resolved = await resolveSearchHitFast(imgItem);
                                      setSelectingSearchImageId(null);
                                      if (resolved) {
                                        introImgRef.current = resolved.img;
                                        setIntroImageUrl(resolved.url);
                                        setImageRevision((r) => r + 1);
                                        if (activeItems.length > 0) {
                                          setIsPlaying(false);
                                          setPreviewTime(0);
                                        }
                                      } else {
                                        setIntroSearchError("تعذر تحميل هذه الصورة، جرّب صورة أخرى.");
                                      }
                                    }}
                                    className={`relative aspect-square rounded-lg overflow-hidden border transition-all cursor-pointer bg-white ${
                                      selected
                                        ? "border-sky-400 ring-2 ring-sky-400"
                                        : "border-slate-700 hover:border-sky-400/70"
                                    }`}
                                  >
                                    <img
                                      src={imgItem.thumb}
                                      alt=""
                                      loading="lazy"
                                      className="w-full h-full object-contain"
                                    />
                                    {isSelecting && (
                                      <span className="absolute inset-0 bg-slate-950/60 flex items-center justify-center">
                                        <Loader2 className="w-4 h-4 text-sky-400 animate-spin" />
                                      </span>
                                    )}
                                    {selected && !isSelecting && (
                                      <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-sky-500 text-white flex items-center justify-center">
                                        <Check className="w-2.5 h-2.5" />
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Optional Ending Outro Slide */}
                  <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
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

                        <button
                          type="button"
                          onClick={() => {
                            setShowOutro(true);
                            setOutroStyle("outro_09");
                            setOutroCtaEnabled(true);
                            if (activeItems.length > 0) {
                              setIsPlaying(false);
                              setPreviewTime(quizEnd + 0.35);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-black flex items-center gap-1.5 cursor-pointer ${
                            showOutro && outroStyle === "outro_09"
                              ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                              : "bg-slate-950 border-slate-700 text-slate-200 hover:bg-slate-800"
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                          <span>شريحة تحفيزية للتعليقات</span>
                        </button>
                      </div>

                      {showOutro && activeItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsPlaying(false);
                            setPreviewTime(quizEnd + 0.35);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-black cursor-pointer"
                        >
                          معاينة النهاية
                        </button>
                      )}
                    </div>

                    {showOutro && (
                      <div className="space-y-3 pt-1">
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <label className="block text-[11px] font-black text-slate-300">
                              أشكال شريحة النهاية (9 ستايلات)
                            </label>
                            <span className="text-[11px] font-bold text-amber-300">
                              {REEL_OUTRO_STYLES.find((s) => s.id === outroStyle)?.code}{" "}
                              {REEL_OUTRO_STYLES.find((s) => s.id === outroStyle)?.label}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                            {REEL_OUTRO_STYLES.map((st) => {
                              const active = outroStyle === st.id;
                              const activeTheme = REEL_THEMES[themeId];
                              return (
                                <button
                                  key={st.id}
                                  type="button"
                                  onClick={() => {
                                    setOutroStyle(st.id);
                                    if (activeItems.length > 0) {
                                      setIsPlaying(false);
                                      setPreviewTime(quizEnd + 0.35);
                                    }
                                  }}
                                  className={`flex flex-col items-center gap-1.5 p-1.5 rounded-xl border transition-all cursor-pointer ${
                                    active
                                      ? "border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50"
                                      : "border-slate-800 bg-slate-950/90 hover:bg-slate-800"
                                  }`}
                                >
                                  <div
                                    className="w-full h-16 rounded-lg relative flex flex-col items-center justify-center p-1.5 overflow-hidden border border-white/10"
                                    style={{
                                      background: `linear-gradient(180deg, ${activeTheme.bgTop}, ${activeTheme.bgBottom})`,
                                    }}
                                  >
                                    {st.id === "outro_04" && (
                                      <span
                                        className="absolute left-2 top-2.5 bottom-2.5 w-[2px] rounded-full"
                                        style={{ backgroundColor: activeTheme.accent }}
                                      />
                                    )}
                                    {st.id === "outro_06" && (
                                      <>
                                        <span
                                          className="absolute left-2 top-2 w-2.5 h-2.5 border-l border-t"
                                          style={{ borderColor: activeTheme.accent }}
                                        />
                                        <span
                                          className="absolute right-2 bottom-2 w-2.5 h-2.5 border-r border-b"
                                          style={{ borderColor: activeTheme.accent }}
                                        />
                                      </>
                                    )}

                                    <div
                                      className={`w-full flex flex-col items-center justify-center gap-1 ${
                                        st.id === "outro_02"
                                          ? "rounded-lg border px-1.5 py-2 bg-white/10"
                                          : st.id === "outro_03"
                                            ? "rounded border px-1.5 py-2 bg-white"
                                            : ""
                                      }`}
                                      style={{
                                        borderColor:
                                          st.id === "outro_02" || st.id === "outro_03"
                                            ? activeTheme.cardBorder
                                            : undefined,
                                      }}
                                    >
                                      <div
                                        className={`flex items-center justify-center ${
                                          st.id === "outro_05"
                                            ? "w-10 h-5 rounded bg-white"
                                            : st.id === "outro_08"
                                              ? "w-10 h-5 rounded-full bg-white"
                                              : "w-7 h-3"
                                        }`}
                                      >
                                        <span
                                          className={`w-4 h-1.5 rounded-sm ${
                                            st.id === "outro_03" || st.id === "outro_05" || st.id === "outro_08"
                                              ? "bg-slate-800"
                                              : activeTheme.isLight
                                                ? "bg-slate-800"
                                                : "bg-white/90"
                                          }`}
                                        />
                                      </div>

                                      {st.id === "outro_04" ? (
                                        <div className="flex flex-col items-center gap-0.5 w-full">
                                          <span className="w-8 h-1.5 rounded-full border border-white/35" />
                                          <span className="w-8 h-1.5 rounded-full border border-white/35" />
                                        </div>
                                      ) : st.id === "outro_07" ? (
                                        <div className="w-11 h-4 rounded bg-white flex flex-col items-center justify-center gap-0.5">
                                          <span className="w-6 h-0.5 rounded-full bg-slate-800" />
                                          <span className="w-7 h-0.5 rounded-full bg-emerald-600" />
                                        </div>
                                      ) : (
                                        <>
                                          <span
                                            className="w-3 h-[1.5px] rounded-full"
                                            style={{ backgroundColor: activeTheme.accent }}
                                          />
                                          <span
                                            className={`w-7 h-1 rounded-full ${
                                              st.id === "outro_03"
                                                ? "bg-slate-700"
                                                : activeTheme.isLight
                                                  ? "bg-slate-700/70"
                                                  : "bg-white/75"
                                            }`}
                                          />
                                          <span
                                            className={`w-8 h-1 rounded-full ${
                                              st.id === "outro_03"
                                                ? "bg-emerald-600/80"
                                                : activeTheme.isLight
                                                  ? "bg-emerald-700/80"
                                                  : "bg-emerald-400/80"
                                            }`}
                                          />
                                        </>
                                      )}
                                    </div>
                                  </div>
                                  <span
                                    className={`text-[10px] font-black truncate max-w-full ${
                                      active ? "text-amber-300" : "text-slate-300"
                                    }`}
                                  >
                                    {st.code} {st.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Motivational Comment CTA Section */}
                        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-2.5 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[11px] font-black text-emerald-200 flex items-center gap-1.5">
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                              <span>سؤال تحفيزي للتعليقات في النهاية</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setOutroCtaEnabled((v) => !v)}
                              className={`px-2.5 py-1 rounded-lg border text-[10px] font-black cursor-pointer ${
                                outroCtaEnabled
                                  ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                                  : "bg-slate-900 border-slate-700 text-slate-400"
                              }`}
                            >
                              {outroCtaEnabled ? "مفعّل في النهاية" : "مخفي"}
                            </button>
                          </div>

                          {outroCtaEnabled && (
                            <>
                              <input
                                type="text"
                                value={outroCtaText}
                                onChange={(e) => setOutroCtaText(e.target.value)}
                                placeholder={`كم كلمة عرفت من أصل ${activeItems.length}؟ اكتب رقمك بالتعليقات 👇`}
                                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                              />
                              <div className="flex flex-wrap gap-1.5">
                                {OUTRO_CTA_PRESETS.map((presetStr, idx) => (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => setOutroCtaText(presetStr)}
                                    className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-slate-300 cursor-pointer"
                                  >
                                    {presetStr.replace(/\{N\}/g, String(activeItems.length))}
                                  </button>
                                ))}
                              </div>
                            </>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-black text-slate-400 mb-1">
                              عبارة اختيارية في النهاية
                            </label>
                            <input
                              type="text"
                              value={outroTitle}
                              onChange={(e) => setOutroTitle(e.target.value)}
                              placeholder="اختياري (مثال: تواصل معنا)"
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
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: CARDS, TEMPORARY IMAGES & EDITABLE OPTIONS */}
            {activeTab === "cards" && (
              <div className="space-y-3 max-w-3xl">
                <input
                  ref={cardImageFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleCardTempFileUpload}
                  className="hidden"
                />
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-xs font-black text-slate-200">
                      البطاقات المختارة ({activeItems.length} من {questions.length})
                    </h3>
                    <span className="text-[10px] font-bold text-indigo-300 bg-indigo-500/15 border border-indigo-500/30 rounded-md px-2 py-0.5">
                      تغييرات الصور هنا مؤقتة لهذا الفيديو فقط
                    </span>
                  </div>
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
                    {questions.map((item) => {
                      const effectiveCard = getEffectiveReelCard(item);
                      const thumbUrl = effectiveCard.frontImage || effectiveCard.backImage || "";
                      const hasTempOverride = Boolean(item.customImageUrl && item.customImageUrl.trim());
                      return (
                        <div
                          key={item.card.id}
                          className={`rounded-xl border p-3 transition-colors ${
                            item.included
                              ? "border-slate-700 bg-slate-950/60"
                              : "border-slate-800 bg-slate-950/30 opacity-55"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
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

                              {/* Card Thumbnail Preview */}
                              <button
                                type="button"
                                onClick={() => openSmartImageSearchForCard(item.card.id)}
                                title="تغيير الصورة مؤقتاً لهذا الريلز"
                                className={`relative w-11 h-11 rounded-lg overflow-hidden border shrink-0 bg-white flex items-center justify-center cursor-pointer ${
                                  hasTempOverride ? "border-amber-400 ring-1 ring-amber-400/60" : "border-slate-700 hover:border-sky-400"
                                }`}
                              >
                                {thumbUrl ? (
                                  <img
                                    src={thumbUrl}
                                    alt=""
                                    className="w-full h-full object-contain"
                                  />
                                ) : (
                                  <ImageIcon className="w-4 h-4 text-slate-400" />
                                )}
                                {hasTempOverride && (
                                  <span className="absolute bottom-0 inset-x-0 bg-amber-500/90 text-[8px] font-black text-slate-950 text-center leading-tight">
                                    مؤقت
                                  </span>
                                )}
                              </button>

                              <div className="min-w-0 flex items-center gap-2">
                                <span
                                  className="font-black text-sm text-white truncate"
                                  dir={templateId === "quiz_ar_to_de" ? "rtl" : "ltr"}
                                >
                                  {templateId === "quiz_ar_to_de"
                                    ? item.card.backText
                                    : templateId === "quiz_article"
                                      ? extractGermanArticleAndNoun(item.card).noun
                                      : getCardSpokenText(item.card, voiceWithArticle)}
                                </span>
                                {(templateId === "quiz_ar_to_de" || templateId === "quiz_article") && (
                                  <span
                                    className="text-[11px] font-bold text-slate-400 truncate"
                                    dir={templateId === "quiz_article" ? "rtl" : "ltr"}
                                  >
                                    (
                                    {templateId === "quiz_article"
                                      ? item.card.backText
                                      : getCardSpokenText(item.card, voiceWithArticle)}
                                    )
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                              <button
                                type="button"
                                onClick={() => openSmartImageSearchForCard(item.card.id)}
                                className="px-2 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/40 text-indigo-200 text-[11px] font-black flex items-center gap-1 cursor-pointer"
                              >
                                <Search className="w-3 h-3" />
                                <span>تغيير الصورة</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  pendingCardUploadIdRef.current = item.card.id;
                                  cardImageFileInputRef.current?.click();
                                }}
                                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Upload className="w-3 h-3 text-sky-400" />
                                <span>رفع</span>
                              </button>
                              {hasTempOverride && (
                                <button
                                  type="button"
                                  onClick={() => handleResetTemporaryCardImage(item.card.id)}
                                  className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-[11px] font-black cursor-pointer"
                                >
                                  أصلية
                                </button>
                              )}
                              {templateId !== "quiz_article" && (
                                <button
                                  type="button"
                                  onClick={() => handleRerollDistractors(item.card.id)}
                                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Dices className="w-3.5 h-3.5" />
                                  <span>تبديل</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {item.included && (
                            <div
                              className={`grid gap-1.5 ${
                                templateId === "quiz_article" ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"
                              }`}
                            >
                              {item.options.map((opt, oIdx) => {
                                const isCorrect = oIdx === item.correctIndex;
                                return (
                                  <input
                                    key={oIdx}
                                    type="text"
                                    dir={templateId === "quiz_ar_to_de" || templateId === "quiz_article" ? "ltr" : "rtl"}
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
                      );
                    })}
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
                onClick={async () => {
                  const ctx = ensurePreviewAudioCtx();
                  if (ctx && ctx.state === "suspended") {
                    await ctx.resume().catch(() => {});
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

              {showIntro && (
                <button
                  type="button"
                  disabled={activeItems.length === 0 || isExporting}
                  onClick={() => {
                    setIsPlaying(false);
                    setPreviewTime(0);
                  }}
                  className="px-3 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-black text-xs cursor-pointer disabled:opacity-45"
                >
                  المقدمة
                </button>
              )}

              <button
                type="button"
                disabled={activeItems.length === 0 || isExporting}
                onClick={() => {
                  setIsPlaying(false);
                  setPreviewTime((prev) =>
                    prev >= introDuration + countdownSec && prev < quizEnd
                      ? introDuration
                      : Math.min(totalDuration - 0.1, introDuration + countdownSec + 0.3)
                  );
                }}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-black text-xs cursor-pointer disabled:opacity-45"
              >
                {previewTime >= introDuration + countdownSec && previewTime < quizEnd ? "عرض العد" : "عرض الجواب"}
              </button>

              {showOutro && (
                <button
                  type="button"
                  disabled={activeItems.length === 0 || isExporting}
                  onClick={() => {
                    setIsPlaying(false);
                    setPreviewTime(quizEnd + 0.35);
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

      {/* Unified Smart AI-Rules + Translator + 100+ Image Search Modal */}
      {imageSearchModalTarget && (
        <div
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
          dir="rtl"
          onClick={() => {
            if (!selectingSearchImageId) setImageSearchModalTarget(null);
          }}
        >
          <div
            className="w-full max-w-4xl max-h-[calc(var(--app-vh)*92)] bg-slate-900 border border-slate-700/90 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-950/80 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-black text-white truncate flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span>
                    {imageSearchModalTarget.type === "intro"
                      ? "البحث الذكي عن صورة المقدمة (100+ صورة)"
                      : `تغيير صورة السؤال مؤقتاً: ${
                          questions.find((q) => q.card.id === imageSearchModalTarget.cardId)?.card.backText ||
                          questions.find((q) => q.card.id === imageSearchModalTarget.cardId)?.card.frontText ||
                          ""
                        }`}
                  </span>
                </h3>
                {imageSearchModalTarget.type === "card" && (
                  <p className="text-[11px] font-bold text-amber-300 mt-0.5">
                    هذا التغيير مؤقت داخل استوديو الريلز فقط ولن يعدّل بطاقة المكتبة الأصلية.
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={Boolean(selectingSearchImageId)}
                onClick={() => setImageSearchModalTarget(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3 overflow-y-auto flex-1">
              {/* AI Search Rules & Lightweight Keywords */}
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-black text-indigo-200 flex items-center gap-1.5">
                    <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                    <span>ضوابط الصورة (يكتب لها الذكاء كلمات بحثية خفيفة)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSmartUseModifiers((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-black cursor-pointer ${
                      smartUseModifiers
                        ? "bg-emerald-500/20 border-emerald-500 text-emerald-300"
                        : "bg-slate-900 border-slate-700 text-slate-400"
                    }`}
                  >
                    {smartUseModifiers ? "دمج الضوابط مع البحث: مفعّل" : "دمج الضوابط: متوقف"}
                  </button>
                </div>

                {/* Preset Constraint Chips */}
                <div className="flex flex-wrap gap-1.5">
                  {SMART_IMAGE_RULE_OPTIONS.map((rule) => {
                    const active = smartRulePresets.includes(rule.id);
                    return (
                      <button
                        key={rule.id}
                        type="button"
                        onClick={() =>
                          setSmartRulePresets((prev) =>
                            prev.includes(rule.id) ? prev.filter((x) => x !== rule.id) : [...prev, rule.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                          active
                            ? "bg-indigo-500/25 border-indigo-400 text-indigo-100"
                            : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {active ? "✓ " : ""}
                        {rule.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={smartRulesText}
                    onChange={(e) => setSmartRulesText(e.target.value)}
                    placeholder="اكتب أي ضابط إضافي (مثال: زيت مفرد واضح كامل من الأمام بخلفية بيضاء)..."
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    disabled={isOptimizingRules}
                    onClick={handleOptimizeImageRules}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {isOptimizingRules ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>توليد كلمات الضوابط بالذكاء</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-black text-slate-400 shrink-0">كلمات الضوابط المدمجة:</span>
                  <input
                    type="text"
                    dir="ltr"
                    value={smartAiModifiers}
                    onChange={(e) => setSmartAiModifiers(e.target.value)}
                    placeholder="isolated pure white background full"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-mono text-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {rulesOptimizeError && (
                  <p className="text-[11px] font-bold text-rose-300">{rulesOptimizeError}</p>
                )}
              </div>

              {/* Word Input (Arabic -> Translator -> Merge -> Search) */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={smartSearchQuery}
                  onChange={(e) => setSmartSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleRunSmartImageSearch();
                    }
                  }}
                  placeholder="اكتب الكلمة بالعربي (مثال: زيت، قنينة ماء، تفاحة)..."
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs sm:text-sm font-bold text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setSmartSearchAutoTranslate((v) => !v)}
                  className={`px-3 py-2 rounded-xl border text-xs font-black cursor-pointer shrink-0 ${
                    smartSearchAutoTranslate
                      ? "bg-sky-500/20 border-sky-500 text-sky-300"
                      : "bg-slate-950 border-slate-700 text-slate-400"
                  }`}
                >
                  {smartSearchAutoTranslate ? "مترجم تلقائي: مفعّل" : "مترجم: معطل"}
                </button>
                <button
                  type="button"
                  disabled={isSmartSearching || !smartSearchQuery.trim()}
                  onClick={() => handleRunSmartImageSearch()}
                  className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {isSmartSearching ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>بحث (100+ صورة)</span>
                </button>
              </div>

              {smartSearchMeta && (
                <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-bold text-slate-300 bg-slate-950/80 border border-slate-800 rounded-lg px-3 py-1.5">
                  <span>
                    النتائج: <strong className="text-emerald-300">{smartSearchMeta.total}</strong> صورة
                  </span>
                  <span dir="ltr" className="text-sky-300 font-mono truncate max-w-full">
                    {smartSearchMeta.finalQuery}
                  </span>
                </div>
              )}

              {smartSearchError && (
                <p className="text-xs font-bold text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-3 py-2">
                  {smartSearchError}
                </p>
              )}

              {/* 100+ Results Grid */}
              {isSmartSearching && smartSearchResults.length === 0 ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-slate-400 text-xs font-bold">
                  <Loader2 className="w-7 h-7 animate-spin text-sky-400" />
                  <span>جاري الترجمة والبحث عن أكثر من 100 صورة مطابقة للضوابط...</span>
                </div>
              ) : smartSearchResults.length > 0 ? (
                <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2 max-h-[calc(var(--app-vh)*52)] overflow-y-auto pr-1">
                  {smartSearchResults.map((hit) => {
                    const isLoadingThis = selectingSearchImageId === hit.id;
                    return (
                      <button
                        key={hit.id}
                        type="button"
                        disabled={Boolean(selectingSearchImageId)}
                        onClick={() => handleSelectSmartSearchHit(hit)}
                        className="relative aspect-square rounded-xl overflow-hidden border border-slate-700 hover:border-sky-400 hover:ring-2 hover:ring-sky-400/60 bg-white transition-all cursor-pointer disabled:cursor-wait"
                      >
                        <img
                          src={hit.thumb}
                          alt=""
                          loading="lazy"
                          className="w-full h-full object-contain p-1 bg-white"
                        />
                        {isLoadingThis && (
                          <span className="absolute inset-0 bg-slate-950/70 flex flex-col items-center justify-center gap-1 text-white text-[10px] font-black">
                            <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
                            <span>جاري التثبيت...</span>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="py-10 text-center text-xs font-bold text-slate-500 border border-dashed border-slate-800 rounded-xl">
                  اكتب الكلمة واضغط بحث لعرض أكثر من 100 صورة وفق ضوابطك المحددة.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
