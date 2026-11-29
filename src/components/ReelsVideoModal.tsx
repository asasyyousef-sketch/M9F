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
} from "lucide-react";
import { Flashcard } from "../types";
import { useAuth } from "../context/AuthContext";
import { fetchAudioBlob } from "./Modals";

type ReelThemeId = "modern_blue" | "dark_neon" | "cartoon_warm";
type ReelTemplateId = "quiz_de_to_ar" | "quiz_ar_to_de";
type ReelFontId = "alexandria" | "cairo" | "tajawal" | "ibm_plex" | "readex";
type ReelVoiceTiming = "question" | "answer" | "both";
type ReelPartKey = "header" | "wordImage" | "wordCard" | "timer" | "options" | "handle";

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
  scale: number; // 0.6..1.45 (overall scale / width)
  heightScale: number; // 0.6..1.65 (vertical height adjustment)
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
}

interface ReelsVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceCards: Flashcard[];
  allLibraryCards: Flashcard[];
  folderName?: string;
}

const DEFAULT_LAYOUT: ReelsLayoutConfig = {
  header: { x: 0, y: 100, scale: 1, heightScale: 1 },
  wordImage: { x: 0, y: 265, scale: 1, heightScale: 1 },
  wordCard: { x: 0, y: 725, scale: 1, heightScale: 1 },
  timer: { x: 0, y: 892, scale: 1, heightScale: 0.88 },
  options: { x: 0, y: 1022, scale: 1, heightScale: 0.96 },
  handle: { x: 0, y: 1835, scale: 1, heightScale: 1 },
};

const DEFAULT_LAYOUT_AR_TO_DE: ReelsLayoutConfig = {
  header: { x: 0, y: 95, scale: 1, heightScale: 1 },
  wordImage: { x: 0, y: 255, scale: 1, heightScale: 1 },
  wordCard: { x: 0, y: 775, scale: 1, heightScale: 1 },
  timer: { x: 0, y: 935, scale: 1, heightScale: 0.88 },
  options: { x: 0, y: 1068, scale: 1, heightScale: 0.92 },
  handle: { x: 0, y: 1840, scale: 1, heightScale: 1 },
};

const PART_LABELS: Array<{ key: ReelPartKey; label: string }> = [
  { key: "header", label: "العنوان" },
  { key: "wordImage", label: "الصورة" },
  { key: "wordCard", label: "النص" },
  { key: "timer", label: "العداد" },
  { key: "options", label: "الخيارات" },
  { key: "handle", label: "الصفحة" },
];

const LAYOUT_STORAGE_KEY = "reels_custom_layout_v2";
const LAYOUT_STORAGE_KEY_AR_TO_DE = "reels_custom_layout_ar_de_v2";
const PRESETS_STORAGE_KEY = "reels_layout_presets_v1";
const REELS_AUDIO_CACHE_NAME = "tts-audio-cache-v1";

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
  return card.id || `${card.frontText || ""}::${card.backText || ""}`;
}

interface ReelLayoutPreset {
  id: string;
  name: string;
  layout: ReelsLayoutConfig;
  templateId: ReelTemplateId;
  createdAt: number;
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
        heightScale:
          typeof item.heightScale === "number" && Number.isFinite(item.heightScale)
            ? Math.min(1.65, Math.max(0.6, item.heightScale))
            : base[k].heightScale,
      };
    }
  });
  return merged;
}

function loadLayoutPresets(): ReelLayoutPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p.id === "string" && typeof p.name === "string" && p.layout)
      .map((p) => ({
        id: p.id,
        name: p.name,
        templateId: p.templateId === "quiz_ar_to_de" ? "quiz_ar_to_de" : "quiz_de_to_ar",
        layout: sanitizeLayoutConfig(p.layout, p.templateId === "quiz_ar_to_de" ? "quiz_ar_to_de" : "quiz_de_to_ar"),
        createdAt: typeof p.createdAt === "number" ? p.createdAt : Date.now(),
      }));
  } catch {
    return [];
  }
}

function getDefaultLayoutForTemplate(tpl: ReelTemplateId): ReelsLayoutConfig {
  return tpl === "quiz_ar_to_de"
    ? structuredClone(DEFAULT_LAYOUT_AR_TO_DE)
    : structuredClone(DEFAULT_LAYOUT);
}

function getLayoutStorageKey(tpl: ReelTemplateId): string {
  return tpl === "quiz_ar_to_de" ? LAYOUT_STORAGE_KEY_AR_TO_DE : LAYOUT_STORAGE_KEY;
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
  const base = getDefaultLayoutForTemplate(tpl);
  try {
    const raw = localStorage.getItem(getLayoutStorageKey(tpl));
    if (!raw) return base;
    const parsed = JSON.parse(raw);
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
          heightScale:
            typeof item.heightScale === "number" && Number.isFinite(item.heightScale)
              ? Math.min(1.65, Math.max(0.6, item.heightScale))
              : base[k].heightScale,
        };
      }
    });
    return merged;
  } catch {
    return base;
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
    label: string;
    bgTop: string;
    bgBottom: string;
    accent: string;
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
  modern_blue: {
    label: "أزرق احترافي",
    bgTop: "#0F172A",
    bgBottom: "#1D4ED8",
    accent: "#FACC15",
    cardBg: "#FFFFFF",
    cardBorder: "#E2E8F0",
    textPrimary: "#0F172A",
    optionBg: "#FFFFFF",
    optionText: "#0F172A",
    correctBg: "#10B981",
    badgeBg: "rgba(255,255,255,0.16)",
    badgeText: "#FFFFFF",
  },
  dark_neon: {
    label: "ليلي نيون",
    bgTop: "#09090B",
    bgBottom: "#312E81",
    accent: "#38BDF8",
    cardBg: "#18181B",
    cardBorder: "#3F3F46",
    textPrimary: "#FAFAFA",
    optionBg: "#27272A",
    optionText: "#FAFAFA",
    correctBg: "#10B981",
    badgeBg: "rgba(56, 189, 248, 0.2)",
    badgeText: "#E0F2FE",
  },
  cartoon_warm: {
    label: "كارتوني دافئ",
    bgTop: "#FEF3C7",
    bgBottom: "#FDE68A",
    accent: "#F97316",
    cardBg: "#FFFFFF",
    cardBorder: "#0F172A",
    textPrimary: "#0F172A",
    optionBg: "#FFFDF8",
    optionText: "#0F172A",
    correctBg: "#22C55E",
    badgeBg: "#0F172A",
    badgeText: "#FEF3C7",
  },
};

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildOptionsForCard(
  card: Flashcard,
  pool: Flashcard[],
  templateId: ReelTemplateId = "quiz_de_to_ar",
  includeArticle: boolean = true
): { options: string[]; correctIndex: number } {
  if (templateId === "quiz_ar_to_de") {
    const correct = getCardSpokenText(card, includeArticle) || (card.frontText || "").trim() || "Antwort";
    const candidatePool = Array.from(
      new Set(
        pool
          .map((c) => getCardSpokenText(c, includeArticle))
          .filter((txt) => txt && txt.toLowerCase() !== correct.toLowerCase())
      )
    );
    const picked = shuffleArray(candidatePool).slice(0, 3);
    const normalizedFallbacks = FALLBACK_GERMAN_DISTRACTORS.map((item) =>
      includeArticle ? item : item.replace(/^(der|die|das)\s+/i, "").trim()
    );
    const fallbackFiltered = shuffleArray(
      normalizedFallbacks.filter(
        (d) =>
          d.toLowerCase() !== correct.toLowerCase() &&
          !picked.some((p) => p.toLowerCase() === d.toLowerCase())
      )
    );
    while (picked.length < 3 && fallbackFiltered.length > 0) {
      picked.push(fallbackFiltered.shift()!);
    }
    while (picked.length < 3) {
      picked.push(`Wort ${picked.length + 1}`);
    }

    const combined = shuffleArray([
      { text: correct, isCorrect: true },
      ...picked.slice(0, 3).map((t) => ({ text: t, isCorrect: false })),
    ]);

    return {
      options: combined.map((o) => o.text),
      correctIndex: combined.findIndex((o) => o.isCorrect),
    };
  }

  const correct = (card.backText || "").trim() || "إجابة";
  const candidatePool = Array.from(
    new Set(
      pool
        .map((c) => (c.backText || "").trim())
        .filter((txt) => txt && txt.toLowerCase() !== correct.toLowerCase())
    )
  );
  const picked = shuffleArray(candidatePool).slice(0, 3);
  const fallbackFiltered = shuffleArray(
    FALLBACK_DISTRACTORS.filter(
      (d) => d.toLowerCase() !== correct.toLowerCase() && !picked.includes(d)
    )
  );
  while (picked.length < 3 && fallbackFiltered.length > 0) {
    picked.push(fallbackFiltered.shift()!);
  }
  while (picked.length < 3) {
    picked.push(`خيار ${picked.length + 1}`);
  }

  const combined = shuffleArray([
    { text: correct, isCorrect: true },
    ...picked.slice(0, 3).map((t) => ({ text: t, isCorrect: false })),
  ]);

  return {
    options: combined.map((o) => o.text),
    correctIndex: combined.findIndex((o) => o.isCorrect),
  };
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
    templateId?: ReelTemplateId;
    fontId?: ReelFontId;
    pageHandle: string;
    loadedImage: HTMLImageElement | null;
    layout: ReelsLayoutConfig;
    selectedParts?: ReelPartKey[];
    showCenterGuide?: boolean;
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
    templateId = "quiz_de_to_ar",
    fontId = "alexandria",
    pageHandle,
    loadedImage,
    layout,
    selectedParts = [],
    showCenterGuide = false,
  } = params;

  const fontStack = (REEL_FONTS[fontId] || REEL_FONTS.alexandria).stack;
  const theme = REEL_THEMES[themeId];
  const isReveal = slideElapsed >= countdownSec;
  const countdownRemaining = Math.max(0, Math.ceil(countdownSec - slideElapsed));
  const countdownProgress = Math.min(1, Math.max(0, slideElapsed / countdownSec));
  const boxes: PartBoundingBox[] = [];

  // 1. Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, theme.bgTop);
  grad.addColorStop(1, theme.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(W * 0.88, H * 0.14, 240, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(W * 0.1, H * 0.84, 280, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Fixed Top Progress Segments
  const segMargin = 56;
  const segGap = 12;
  const segTotalW = W - segMargin * 2;
  const segW = (segTotalW - segGap * Math.max(0, totalSlides - 1)) / Math.max(1, totalSlides);
  const segY = 66;
  const slideTotal = countdownSec + revealSec;
  const currentSlideRatio = Math.min(1, Math.max(0, slideElapsed / slideTotal));

  for (let i = 0; i < totalSlides; i++) {
    const sx = segMargin + i * (segW + segGap);
    ctx.fillStyle = themeId === "cartoon_warm" ? "rgba(15,23,42,0.18)" : "rgba(255,255,255,0.22)";
    drawRoundedRect(ctx, sx, segY, segW, 10, 5);
    ctx.fill();

    const fillRatio = i < slideIndex ? 1 : i === slideIndex ? currentSlideRatio : 0;
    if (fillRatio > 0) {
      ctx.fillStyle = theme.accent;
      drawRoundedRect(ctx, sx, segY, segW * fillRatio, 10, 5);
      ctx.fill();
    }
  }

  // 3. PART: HEADER
  {
    const t = layout.header;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const rawW = 680;
    const rawH = Math.round(148 * hScale);
    ctx.save();
    ctx.translate(cx, ty);
    ctx.scale(t.scale, t.scale);

    const pillW = 280;
    const pillH = Math.round(54 * Math.min(1.2, Math.max(0.82, hScale)));
    ctx.fillStyle = theme.badgeBg;
    drawRoundedRect(ctx, -pillW / 2, 0, pillW, pillH, pillH / 2);
    ctx.fill();
    if (themeId === "cartoon_warm") {
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#0F172A";
      ctx.stroke();
    }
    ctx.fillStyle = theme.badgeText;
    ctx.font = `700 30px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = "rtl";
    ctx.fillText(`السؤال ${slideIndex + 1} من ${totalSlides}`, 0, pillH / 2);

    ctx.fillStyle = themeId === "cartoon_warm" ? "#0F172A" : "#FFFFFF";
    ctx.font = `800 46px ${fontStack}`;
    ctx.direction = "rtl";
    ctx.fillText(
      templateId === "quiz_ar_to_de" ? "ما اسم هذا بالألمانية؟ 🇩🇪" : "ما معنى هذه الكلمة؟ 🤔",
      0,
      pillH + Math.round(58 * hScale)
    );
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

  // 4a. PART: WORD IMAGE (ALWAYS 1:1 SQUARE & LARGE)
  if (hasImg && loadedImage) {
    const t = layout.wordImage;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const baseSquare = isArToDe ? 500 : 440;
    const squareSize = Math.max(180, Math.min(760, Math.round(baseSquare * hScale)));

    ctx.save();
    ctx.translate(cx, ty);
    ctx.scale(t.scale, t.scale);

    if (themeId === "cartoon_warm") {
      ctx.fillStyle = "#0F172A";
      drawRoundedRect(ctx, -squareSize / 2, 10, squareSize, squareSize, 36);
      ctx.fill();
    } else {
      ctx.shadowColor = "rgba(0,0,0,0.3)";
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 14;
    }

    ctx.fillStyle = theme.cardBg;
    drawRoundedRect(ctx, -squareSize / 2, 0, squareSize, squareSize, 36);
    ctx.fill();
    ctx.shadowColor = "transparent";

    const pad = 12;
    const innerSize = squareSize - pad * 2;
    const imgX = -innerSize / 2;
    const imgY = pad;
    ctx.save();
    drawRoundedRect(ctx, imgX, imgY, innerSize, innerSize, 26);
    ctx.clip();
    const coverScale = Math.max(innerSize / loadedImage.naturalWidth, innerSize / loadedImage.naturalHeight);
    const dw = loadedImage.naturalWidth * coverScale;
    const dh = loadedImage.naturalHeight * coverScale;
    ctx.drawImage(loadedImage, imgX + (innerSize - dw) / 2, imgY + (innerSize - dh) / 2, dw, dh);
    ctx.restore();

    ctx.lineWidth = themeId === "cartoon_warm" ? 5 : 3;
    ctx.strokeStyle = themeId === "cartoon_warm" ? "#0F172A" : theme.cardBorder;
    drawRoundedRect(ctx, -squareSize / 2, 0, squareSize, squareSize, 36);
    ctx.stroke();

    ctx.restore();

    boxes.push({
      key: "wordImage",
      x: cx - (squareSize * t.scale) / 2,
      y: ty,
      w: squareSize * t.scale,
      h: squareSize * t.scale,
    });
  }

  // 4b. PART: WORD TEXT CARD (SEPARATE ELEMENT UNDERNEATH IMAGE)
  {
    const t = layout.wordCard;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const cardW = W - 136;
    const cardH = Math.round((isArToDe ? 142 : 154) * hScale);

    ctx.save();
    ctx.translate(cx, ty);
    ctx.scale(t.scale, t.scale);

    if (themeId === "cartoon_warm") {
      ctx.fillStyle = "#0F172A";
      drawRoundedRect(ctx, -cardW / 2, 10, cardW, cardH, 34);
      ctx.fill();
    } else {
      ctx.shadowColor = "rgba(0,0,0,0.28)";
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 14;
    }

    ctx.fillStyle = theme.cardBg;
    drawRoundedRect(ctx, -cardW / 2, 0, cardW, cardH, 34);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = themeId === "cartoon_warm" ? 5 : 3;
    ctx.strokeStyle = theme.cardBorder;
    ctx.stroke();

    const wordCenterY = cardH / 2;
    const promptWord = isArToDe
      ? (item.card.backText || "").trim()
      : (item.card.frontText || "").trim();
    let fontSize = isArToDe
      ? promptWord.length > 22
        ? 46
        : promptWord.length > 14
          ? 56
          : 64
      : promptWord.length > 20
        ? 50
        : promptWord.length > 13
          ? 62
          : 74;
    if (cardH < 130) fontSize = Math.min(fontSize, 52);
    ctx.fillStyle = theme.textPrimary;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.direction = isArToDe ? "rtl" : "ltr";

    while (fontSize > 30) {
      ctx.font = `800 ${fontSize}px ${fontStack}`;
      if (ctx.measureText(promptWord).width <= cardW - 90) break;
      fontSize -= 4;
    }
    const frontLines = wrapCanvasText(ctx, promptWord, cardW - 90, 2);
    const lineH = fontSize * 1.15;
    const startY = wordCenterY - ((frontLines.length - 1) * lineH) / 2;
    frontLines.forEach((line, idx) => {
      ctx.fillText(line, 0, startY + idx * lineH);
    });
    ctx.restore();

    boxes.push({
      key: "wordCard",
      x: cx - (cardW * t.scale) / 2,
      y: ty,
      w: cardW * t.scale,
      h: cardH * t.scale,
    });
  }

  // 5. PART: TIMER / ANSWER REVEAL BADGE
  {
    const t = layout.timer;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const boxW = 440;
    const boxH = Math.round(128 * hScale);

    ctx.save();
    ctx.translate(cx, ty + boxH / 2);
    ctx.scale(t.scale, t.scale);

    if (!isReveal) {
      const radius = Math.min(82, Math.max(38, Math.round(58 * hScale)));
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fillStyle = themeId === "cartoon_warm" ? "#FFFFFF" : "rgba(15,23,42,0.55)";
      ctx.fill();
      ctx.lineWidth = 10;
      ctx.strokeStyle = themeId === "cartoon_warm" ? "rgba(15,23,42,0.18)" : "rgba(255,255,255,0.22)";
      ctx.stroke();

      const startAngle = -Math.PI / 2;
      const endAngle = startAngle + Math.PI * 2 * (1 - countdownProgress);
      ctx.beginPath();
      ctx.arc(0, 0, radius, startAngle, endAngle);
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 11;
      ctx.lineCap = "round";
      ctx.stroke();

      ctx.fillStyle = themeId === "cartoon_warm" ? "#0F172A" : "#FFFFFF";
      ctx.font = `800 ${Math.round(54 * Math.min(1.25, Math.max(0.75, hScale)))}px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(countdownRemaining), 0, 2);
    } else {
      const revealElapsed = slideElapsed - countdownSec;
      const popScale = revealElapsed < 0.2 ? 0.92 + (revealElapsed / 0.2) * 0.1 : 1;
      ctx.scale(popScale, popScale);
      const rw = 440;
      const rh = Math.round(78 * Math.min(1.45, Math.max(0.72, hScale)));
      ctx.fillStyle = theme.correctBg;
      drawRoundedRect(ctx, -rw / 2, -rh / 2, rw, rh, rh / 2);
      ctx.fill();
      if (themeId === "cartoon_warm") {
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#0F172A";
        ctx.stroke();
      }
      ctx.fillStyle = "#FFFFFF";
      ctx.font = `800 36px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "rtl";
      ctx.fillText("الإجابة الصحيحة ✅", 0, 2);
    }
    ctx.restore();

    boxes.push({
      key: "timer",
      x: cx - (boxW * t.scale) / 2,
      y: ty,
      w: boxW * t.scale,
      h: boxH * t.scale,
    });
  }

  // 6. PART: 4 OPTIONS
  {
    const t = layout.options;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const optH = Math.round(126 * hScale);
    const optGap = Math.round(22 * hScale);
    const optW = W - 136;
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
      let badgeFill = theme.accent;
      let badgeTxt = "#0F172A";

      if (isReveal) {
        if (isCorrect) {
          fillBg = theme.correctBg;
          txtColor = "#FFFFFF";
          borderCol = themeId === "cartoon_warm" ? "#0F172A" : "#34D399";
          badgeFill = "#FFFFFF";
          badgeTxt = "#065F46";
        } else {
          alpha = 0.42;
        }
      }

      ctx.globalAlpha = alpha;
      const cardRadius = Math.min(28, Math.round(optH * 0.25));

      if (themeId === "cartoon_warm") {
        ctx.fillStyle = "#0F172A";
        drawRoundedRect(ctx, -optW / 2, oy + 8, optW, optH, cardRadius);
        ctx.fill();
      }

      ctx.fillStyle = fillBg;
      drawRoundedRect(ctx, -optW / 2, oy, optW, optH, cardRadius);
      ctx.fill();
      ctx.lineWidth = themeId === "cartoon_warm" ? 4 : isReveal && isCorrect ? 5 : 2.5;
      ctx.strokeStyle = borderCol;
      ctx.stroke();

      const isArToDeOptions = templateId === "quiz_ar_to_de";
      const badgeSize = Math.min(72, Math.max(44, Math.round(optH * 0.56)));
      const badgeX = isArToDeOptions ? -optW / 2 + 26 : optW / 2 - badgeSize - 26;
      const badgeY = oy + (optH - badgeSize) / 2;
      ctx.fillStyle = badgeFill;
      drawRoundedRect(ctx, badgeX, badgeY, badgeSize, badgeSize, Math.min(20, Math.round(badgeSize * 0.3)));
      ctx.fill();
      if (themeId === "cartoon_warm") {
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#0F172A";
        ctx.stroke();
      }

      ctx.fillStyle = badgeTxt;
      ctx.font = `800 ${Math.min(34, Math.round(badgeSize * 0.52))}px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(isReveal && isCorrect ? "✓" : String(idx + 1), badgeX + badgeSize / 2, badgeY + badgeSize / 2 + 1);

      ctx.fillStyle = txtColor;
      ctx.direction = isArToDeOptions ? "ltr" : "rtl";
      ctx.textAlign = isArToDeOptions ? "left" : "right";
      let optFontSize = Math.min(39, Math.max(24, Math.round(optH * 0.31)));
      const maxOptTextW = optW - 155;
      while (optFontSize > 22) {
        ctx.font = `700 ${optFontSize}px ${fontStack}`;
        if (ctx.measureText(optText).width <= maxOptTextW) break;
        optFontSize -= 2;
      }
      ctx.fillText(optText, isArToDeOptions ? badgeX + badgeSize + 24 : badgeX - 24, oy + optH / 2 + 2);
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

  // 7. PART: PAGE HANDLE / WATERMARK
  {
    const t = layout.handle;
    const hScale = t.heightScale ?? 1;
    const cx = W / 2 + t.x;
    const ty = t.y;
    const boxW = 460;
    const boxH = Math.round(54 * hScale);
    const displayHandle = pageHandle.trim();

    if (displayHandle || selectedParts.includes("handle")) {
      ctx.save();
      ctx.translate(cx, ty + boxH / 2);
      ctx.scale(t.scale, t.scale);
      ctx.fillStyle = themeId === "cartoon_warm" ? "rgba(15,23,42,0.8)" : "rgba(255,255,255,0.82)";
      ctx.font = `700 30px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "ltr";
      ctx.fillText(displayHandle || "@page_name", 0, 0);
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

      // Bottom height resize grip pill on primary selected part
      if (isPrimary) {
        ctx.setLineDash([]);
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
  const { authFetch } = useAuth();
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const cardImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const inFlightImagesRef = useRef<Map<string, Promise<HTMLImageElement | null>>>(new Map());
  const audioBytesRef = useRef<Map<string, ArrayBuffer>>(new Map());
  const inFlightVoiceRef = useRef<Map<string, Promise<ArrayBuffer | null>>>(new Map());
  const decodedVoiceCacheRef = useRef<WeakMap<AudioContext, Map<string, AudioBuffer>>>(new WeakMap());
  const activePreviewVoiceSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const previewTimeRef = useRef<number>(0);
  const partBoxesRef = useRef<PartBoundingBox[]>([]);
  const dragStateRef = useRef<{
    primaryPart: ReelPartKey;
    parts: ReelPartKey[];
    mode: "move" | "resizeHeight";
    startCanvasX: number;
    startCanvasY: number;
    origTransforms: Partial<Record<ReelPartKey, ReelPartTransform>>;
    origBoxH: number;
    initialLayoutSnapshot: ReelsLayoutConfig;
    moved: boolean;
    toggleOffOnClick?: ReelPartKey | null;
  } | null>(null);

  const [questions, setQuestions] = useState<ReelQuestionItem[]>([]);
  const [templateId, setTemplateId] = useState<ReelTemplateId>(() => {
    try {
      const saved = localStorage.getItem("reels_template_id");
      if (saved === "quiz_ar_to_de" || saved === "quiz_de_to_ar") return saved;
    } catch {}
    return "quiz_de_to_ar";
  });
  const [showTemplatesDrawer, setShowTemplatesDrawer] = useState<boolean>(false);
  const [themeId, setThemeId] = useState<ReelThemeId>("modern_blue");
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

  const [layout, setLayout] = useState<ReelsLayoutConfig>(() => loadSavedLayout(templateId));
  const [layoutUndoStack, setLayoutUndoStack] = useState<ReelsLayoutConfig[]>([]);
  const [layoutPresets, setLayoutPresets] = useState<ReelLayoutPreset[]>(() => loadLayoutPresets());
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [isAddingPreset, setIsAddingPreset] = useState<boolean>(false);
  const [newPresetName, setNewPresetName] = useState<string>("");
  const [selectedParts, setSelectedParts] = useState<ReelPartKey[]>(["wordCard"]);
  const [isMultiSelectMode, setIsMultiSelectMode] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [showCenterGuide, setShowCenterGuide] = useState<boolean>(false);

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
    if (!isOpen) {
      setIsPlaying(false);
      setPreviewTime(0);
      setExportError(null);
      return;
    }
    const pool = allLibraryCards.length >= 4 ? allLibraryCards : sourceCards;
    const validCards = sourceCards.filter((c) => c.frontText?.trim() && c.backText?.trim());
    const initial = validCards.map((card, idx) => {
      const { options, correctIndex } = buildOptionsForCard(card, pool, templateId, voiceWithArticle);
      return {
        card,
        options,
        correctIndex,
        included: idx < 8,
      };
    });
    setQuestions(initial);
    setPreviewTime(0);
    setIsPlaying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, sourceCards, allLibraryCards]);

  useEffect(() => {
    try {
      localStorage.setItem("reels_template_id", templateId);
    } catch {}
  }, [templateId]);

  useEffect(() => {
    try {
      localStorage.setItem("reels_font_id", fontId);
    } catch {}
    if (!isOpen) return;
    let cancelled = false;
    ensureCanvasFontLoaded(fontId).then(() => {
      if (!cancelled) setFontRevision((r) => r + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [fontId, isOpen]);

  useEffect(() => {
    try {
      localStorage.setItem("reels_page_handle", pageHandle);
    } catch {}
  }, [pageHandle]);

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

  const handleSavePreset = useCallback(() => {
    const trimmed = newPresetName.trim() || `ترتيب ${layoutPresets.length + 1}`;
    const preset: ReelLayoutPreset = {
      id: `preset_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      layout: structuredClone(layout),
      templateId,
      createdAt: Date.now(),
    };
    setLayoutPresets((prev) => [preset, ...prev]);
    setActivePresetId(preset.id);
    setNewPresetName("");
    setIsAddingPreset(false);
  }, [newPresetName, layoutPresets.length, layout, templateId]);

  const handleApplyPreset = useCallback(
    (preset: ReelLayoutPreset) => {
      pushLayoutUndo(layout);
      setLayout(sanitizeLayoutConfig(preset.layout, templateId));
      setActivePresetId(preset.id);
    },
    [layout, pushLayoutUndo, templateId]
  );

  const handleDeletePreset = useCallback((id: string) => {
    setLayoutPresets((prev) => prev.filter((p) => p.id !== id));
    setActivePresetId((curr) => (curr === id ? null : curr));
  }, []);

  const handleSelectTemplate = useCallback(
    (nextTpl: ReelTemplateId) => {
      setTemplateId(nextTpl);
      setLayout(loadSavedLayout(nextTpl));
      setLayoutUndoStack([]);
      setActivePresetId(null);
      setVoiceTiming(nextTpl === "quiz_ar_to_de" ? "answer" : "question");
      setPreviewTime(0);
      setIsPlaying(false);
      const pool = allLibraryCards.length >= 4 ? allLibraryCards : sourceCards;
      setQuestions((prev) =>
        prev.map((q) => {
          const { options, correctIndex } = buildOptionsForCard(q.card, pool, nextTpl, voiceWithArticle);
          return { ...q, options, correctIndex };
        })
      );
    },
    [allLibraryCards, sourceCards, voiceWithArticle, setPreviewTime]
  );

  // Refresh German options smoothly when article toggle changes while on Arabic->German template
  useEffect(() => {
    if (!isOpen || templateId !== "quiz_ar_to_de") return;
    const pool = allLibraryCards.length >= 4 ? allLibraryCards : sourceCards;
    setQuestions((prev) =>
      prev.map((q) => {
        const { options, correctIndex } = buildOptionsForCard(
          q.card,
          pool,
          "quiz_ar_to_de",
          voiceWithArticle
        );
        return { ...q, options, correctIndex };
      })
    );
  }, [isOpen, templateId, voiceWithArticle, allLibraryCards, sourceCards]);

  const activeItems = useMemo(() => questions.filter((q) => q.included), [questions]);
  const slideDuration = countdownSec + revealSec;
  const totalDuration = activeItems.length * slideDuration;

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
          // 3. External URL -> try authenticated Reels proxy, then public proxy, then direct CORS image
          const proxyCandidates = [
            { url: `/api/reels/image-proxy?url=${encodeURIComponent(cleanUrl)}`, auth: true },
            { url: `/api/proxy-image?url=${encodeURIComponent(cleanUrl)}`, auth: false },
          ];
          for (const candidate of proxyCandidates) {
            try {
              const res = candidate.auth ? await authFetch(candidate.url) : await fetch(candidate.url);
              if (!res.ok) continue;
              const blob = await res.blob();
              if (blob.size === 0) continue;
              const objUrl = URL.createObjectURL(blob);
              const img = await decodeImageFromSrc(objUrl);
              if (img) {
                loadedImagesRef.current.set(cleanUrl, img);
                return img;
              }
            } catch {}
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
    if (!isOpen || !showImages || activeItems.length === 0) return;
    let cancelled = false;
    Promise.all(
      activeItems.map(async (item) => {
        const img = await loadCardImage(item.card);
        if (img && !cancelled) {
          setImageRevision((r) => r + 1);
        }
      })
    ).catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, showImages, activeItems, loadCardImage]);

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

        // 3. Always fallback cleanly to Google TTS (never fails with missing Piper 404)
        try {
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
    async (ctx: AudioContext, text: string, lang: string): Promise<AudioBuffer | null> => {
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
    (ctx: AudioContext | null, text: string, lang: string): AudioBuffer | null => {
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
    if (!isOpen || !enableVoice || activeItems.length === 0) return;
    preloadAllVoices();
  }, [isOpen, enableVoice, voiceWithArticle, activeItems, preloadAllVoices]);

  const playPreviewTick = useCallback((isRevealDing: boolean) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!previewAudioCtxRef.current || previewAudioCtxRef.current.state === "closed") {
        previewAudioCtxRef.current = new AudioCtx();
      }
      const ctx = previewAudioCtxRef.current;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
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
    } catch {}
  }, []);

  // Draw pixel-identical 1080x1920 preview
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (activeItems.length === 0) {
      partBoxesRef.current = [];
      const theme = REEL_THEMES[themeId];
      const grad = ctx.createLinearGradient(0, 0, 0, 1920);
      grad.addColorStop(0, theme.bgTop);
      grad.addColorStop(1, theme.bgBottom);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1920);
      ctx.fillStyle = themeId === "cartoon_warm" ? "#0F172A" : "#FFFFFF";
      ctx.font = `700 44px ${(REEL_FONTS[fontId] || REEL_FONTS.alexandria).stack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.direction = "rtl";
      ctx.fillText("اختر بطاقة واحدة على الأقل للمعاينة", 540, 960);
      return;
    }

    const clamped = Math.min(Math.max(0, previewTime), Math.max(0.001, totalDuration - 0.001));
    const slideIndex = Math.min(activeItems.length - 1, Math.floor(clamped / slideDuration));
    const slideElapsed = clamped - slideIndex * slideDuration;
    const item = activeItems[slideIndex];
    const img = showImages
      ? cardImagesRef.current.get(getCardImageMapKey(item.card)) ||
        (item.card.frontImage ? loadedImagesRef.current.get(item.card.frontImage) || null : null)
      : null;

    partBoxesRef.current = drawReelFrame(ctx, 1080, 1920, {
      item,
      slideIndex,
      totalSlides: activeItems.length,
      slideElapsed,
      countdownSec,
      revealSec,
      themeId,
      templateId,
      fontId,
      pageHandle,
      loadedImage: img,
      layout,
      selectedParts: !isPlaying && !isExporting ? selectedParts : [],
      showCenterGuide: isDragging && showCenterGuide,
    });
  }, [
    previewTime,
    activeItems,
    slideDuration,
    totalDuration,
    countdownSec,
    revealSec,
    themeId,
    templateId,
    fontId,
    fontRevision,
    imageRevision,
    pageHandle,
    showImages,
    layout,
    selectedParts,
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
    const pt = getCanvasPoint(e);

    // Check bottom height-resize grip of primary selected part first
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
      const baseH = drag.origBoxH / Math.max(0.6, origHS);
      const nextPrimaryHS = Math.min(
        1.65,
        Math.max(0.6, Number(((drag.origBoxH + dy) / baseH).toFixed(2)))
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
            heightScale: Math.min(1.65, Math.max(0.6, Number((base + deltaHS).toFixed(2)))),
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
    (item: ReelQuestionItem) => {
      if (!enableVoice) return;
      const ctx = ensurePreviewAudioCtx();
      if (!ctx) return;
      const word = getCardSpokenText(item.card, voiceWithArticle);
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
    [enableVoice, voiceWithArticle, ensurePreviewAudioCtx, stopActivePreviewVoice, getCachedDecodedVoice, decodeVoiceBuffer]
  );

  useEffect(() => {
    if (!isPlaying) {
      stopActivePreviewVoice();
      return;
    }
    if (activeItems.length === 0 || isExporting) return;

    let rafId = 0;
    let lastTs = performance.now();
    let lastMarker = "";
    let lastQuestionSpokenSlide = -1;
    let lastAnswerSpokenSlide = -1;

    const wantQuestion = voiceTiming === "question" || voiceTiming === "both";
    const wantAnswer = voiceTiming === "answer" || voiceTiming === "both";

    // Trigger slide audio immediately on playback start based on selected voiceTiming
    const initialClamped = Math.min(Math.max(0, previewTimeRef.current), Math.max(0.001, totalDuration - 0.001));
    const initialSlideIdx = Math.min(activeItems.length - 1, Math.floor(initialClamped / slideDuration));
    const initialElapsed = initialClamped - initialSlideIdx * slideDuration;
    if (activeItems[initialSlideIdx]) {
      if (wantQuestion && initialElapsed < countdownSec) {
        lastQuestionSpokenSlide = initialSlideIdx;
        playSlideVoiceNow(activeItems[initialSlideIdx]);
      } else if (wantAnswer && initialElapsed >= countdownSec) {
        lastAnswerSpokenSlide = initialSlideIdx;
        playSlideVoiceNow(activeItems[initialSlideIdx]);
      }
    }

    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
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

      const slideIdx = Math.min(activeItems.length - 1, Math.floor(next / slideDuration));
      const sElapsed = next - slideIdx * slideDuration;
      const secBucket = Math.floor(sElapsed);
      const marker = sElapsed >= countdownSec ? `${slideIdx}:reveal` : `${slideIdx}:tick:${secBucket}`;

      if (activeItems[slideIdx]) {
        if (wantQuestion && slideIdx !== lastQuestionSpokenSlide && sElapsed < countdownSec) {
          lastQuestionSpokenSlide = slideIdx;
          playSlideVoiceNow(activeItems[slideIdx]);
        }
        if (wantAnswer && slideIdx !== lastAnswerSpokenSlide && sElapsed >= countdownSec) {
          lastAnswerSpokenSlide = slideIdx;
          playSlideVoiceNow(activeItems[slideIdx]);
        }
      }

      if (marker !== lastMarker) {
        lastMarker = marker;
        if (enableSfx) {
          playPreviewTick(sElapsed >= countdownSec);
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      stopActivePreviewVoice();
    };
  }, [
    isPlaying,
    activeItems,
    isExporting,
    totalDuration,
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
    ctx: AudioContext,
    dest: MediaStreamAudioDestinationNode,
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
    setExportStatus("جاري تجهيز الصور والنطق الألماني...");

    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const exportCtx = new AudioCtx();
    if (exportCtx.state === "suspended") {
      await exportCtx.resume().catch(() => {});
    }

    let transcodeTicker: number | null = null;
    try {
      await ensureCanvasFontLoaded(fontId);
      const slideAssets = await Promise.all(
        activeItems.map(async (item) => {
          const img = showImages ? await loadCardImage(item.card) : null;
          const spoken = getCardSpokenText(item.card, voiceWithArticle);
          const voiceBuf = enableVoice
            ? await decodeVoiceBuffer(exportCtx, spoken, item.card.frontLang || "de")
            : null;
          return { img, voiceBuf };
        })
      );

      const exportCanvas = document.createElement("canvas");
      exportCanvas.width = 1080;
      exportCanvas.height = 1920;
      const ctx = exportCanvas.getContext("2d");
      if (!ctx) throw new Error("تعذر تهيئة لوحة الرسم.");

      const audioDest = exportCtx.createMediaStreamDestination();
      const keepAliveOsc = exportCtx.createOscillator();
      const keepAliveGain = exportCtx.createGain();
      keepAliveGain.gain.value = 0.0001;
      keepAliveOsc.connect(keepAliveGain);
      keepAliveGain.connect(audioDest);
      keepAliveOsc.start();

      const canvasStream = exportCanvas.captureStream(30);
      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...audioDest.stream.getAudioTracks(),
      ]);

      const mimeCandidates = [
        "video/webm;codecs=vp8,opus",
        "video/webm;codecs=vp9,opus",
        "video/webm",
      ];
      const supportedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
      const recorder = new MediaRecorder(combinedStream, {
        ...(supportedMime ? { mimeType: supportedMime } : {}),
        videoBitsPerSecond: 2_800_000,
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

      const audioStart = exportCtx.currentTime + 0.08;
      activeItems.forEach((_, sIdx) => {
        const slideOffset = sIdx * slideDuration;
        if (enableSfx) {
          for (let sec = 0; sec < countdownSec; sec++) {
            scheduleAudioTone(exportCtx, audioDest, audioStart + slideOffset + sec, false);
          }
          scheduleAudioTone(exportCtx, audioDest, audioStart + slideOffset + countdownSec, true);
        }
        const vBuf = slideAssets[sIdx]?.voiceBuf;
        if (enableVoice && vBuf) {
          if (voiceTiming === "question" || voiceTiming === "both") {
            const srcQ = exportCtx.createBufferSource();
            srcQ.buffer = vBuf;
            srcQ.connect(audioDest);
            const startQ = audioStart + slideOffset + 0.03;
            const maxWindowQ = voiceTiming === "both" ? countdownSec - 0.08 : slideDuration - 0.08;
            srcQ.start(startQ);
            srcQ.stop(startQ + Math.min(vBuf.duration + 0.05, Math.max(0.25, maxWindowQ)));
          }
          if (voiceTiming === "answer" || voiceTiming === "both") {
            const srcA = exportCtx.createBufferSource();
            srcA.buffer = vBuf;
            srcA.connect(audioDest);
            const startA = audioStart + slideOffset + countdownSec + 0.03;
            srcA.start(startA);
            srcA.stop(startA + Math.min(vBuf.duration + 0.05, Math.max(0.25, revealSec - 0.08)));
          }
        }
      });

      setExportStatus(`جاري تسجيل الفيديو (${Math.round(totalDuration)} ثانية)...`);
      recorder.start(250);

      const startPerf = performance.now();
      await new Promise<void>((resolve) => {
        const timer = window.setInterval(() => {
          const elapsed = (performance.now() - startPerf) / 1000;
          const clamped = Math.min(elapsed, totalDuration);
          const slideIndex = Math.min(activeItems.length - 1, Math.floor(clamped / slideDuration));
          const slideElapsed = clamped - slideIndex * slideDuration;

          drawReelFrame(ctx, 1080, 1920, {
            item: activeItems[slideIndex],
            slideIndex,
            totalSlides: activeItems.length,
            slideElapsed,
            countdownSec,
            revealSec,
            themeId,
            templateId,
            fontId,
            pageHandle,
            loadedImage: slideAssets[slideIndex]?.img || null,
            layout,
            selectedParts: [],
            showCenterGuide: false,
          });

          setExportProgress(Math.min(88, Math.round((clamped / totalDuration) * 88)));

          if (elapsed >= totalDuration) {
            window.clearInterval(timer);
            resolve();
          }
        }, 33);
      });

      try {
        keepAliveOsc.stop();
      } catch {}
      recorder.stop();
      const webmBlob = await recordingDonePromise;

      setExportStatus("جاري التحويل السريع إلى MP4...");
      setExportProgress(90);
      transcodeTicker = window.setInterval(() => {
        setExportProgress((p) => (p < 98 ? p + 1 : p));
      }, 650);

      const form = new FormData();
      form.append("video", webmBlob, "reel.webm");
      const convertController = new AbortController();
      const convertTimeout = window.setTimeout(() => convertController.abort(), 90000);
      let convertRes: Response | null = null;
      try {
        convertRes = await authFetch("/api/reels/convert-mp4", {
          method: "POST",
          body: form,
          signal: convertController.signal,
        });
      } finally {
        window.clearTimeout(convertTimeout);
      }

      if (transcodeTicker) {
        window.clearInterval(transcodeTicker);
        transcodeTicker = null;
      }

      let downloadBlob = webmBlob;
      let downloadExt = "webm";

      if (convertRes && convertRes.ok) {
        downloadBlob = await convertRes.blob();
        downloadExt = "mp4";
      }

      setExportProgress(100);
      const url = URL.createObjectURL(downloadBlob);
      const a = document.createElement("a");
      a.href = url;
      const safeFolder = (folderName || "library").replace(/[^\w\u0600-\u06FF-]+/g, "_");
      a.download = `reel_${safeFolder}.${downloadExt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      setExportStatus("تم تنزيل الفيديو بنجاح!");
    } catch (err: any) {
      if (transcodeTicker) window.clearInterval(transcodeTicker);
      console.error("[Reels Export Error]", err);
      setExportError(err?.message || "حدث خطأ أثناء إنشاء الفيديو.");
    } finally {
      setIsExporting(false);
      exportCtx.close().catch(() => {});
    }
  };

  const handleRerollDistractors = (cardId: string) => {
    const pool = allLibraryCards.length >= 4 ? allLibraryCards : sourceCards;
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.card.id !== cardId) return q;
        const { options, correctIndex } = buildOptionsForCard(
          q.card,
          pool,
          templateId,
          voiceWithArticle
        );
        return { ...q, options, correctIndex };
      })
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

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-white w-screen h-dvh flex flex-col overflow-hidden"
      dir="rtl"
    >
      {/* Full-Screen Studio Header */}
      <div className="px-4 sm:px-6 py-3 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/90 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 text-white flex items-center justify-center shadow-sm shrink-0">
            <Film className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-black text-slate-900 truncate">
              استوديو فيديو ريلز (9:16)
            </h2>
            <p className="text-[11px] font-bold text-slate-500 truncate">
              {folderName ? `المجلد: ${folderName}` : "البطاقات المختارة"} • {activeItems.length} أسئلة ({Math.round(totalDuration)} ثانية)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={isExporting}
          className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer disabled:opacity-40"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Full-Screen Body (RTL: First column = RIGHT video preview, Second column = LEFT controls & cards) */}
      <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 overflow-y-auto lg:overflow-hidden">
        {/* RIGHT SIDE IN RTL: Interactive 9:16 Video Preview & Layout Editor */}
        <div className="lg:col-span-5 h-auto lg:h-full min-h-0 bg-slate-100/95 p-3 sm:p-4 flex flex-col items-center justify-between gap-2.5 border-b lg:border-b-0 lg:border-l border-slate-200 lg:overflow-hidden shrink-0">
          {/* Part Selector, Group Move, Presets & Size + Height Bar */}
          <div className="w-full max-w-lg rounded-2xl bg-white border border-slate-200 p-2.5 space-y-2 shrink-0 shadow-2xs">
            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              <div className="flex items-center gap-1 text-[11px] font-black text-slate-700">
                <Move className="w-3.5 h-3.5 text-blue-600" />
                <span>
                  {selectedParts.length > 1
                    ? `تحريك ${selectedParts.length} عناصر سوياً:`
                    : "اسحب العنصر أو الحافة السفلية:"}
                </span>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={handleUndoLayout}
                  disabled={layoutUndoStack.length === 0}
                  title="تراجع عن آخر تعديل في الترتيب"
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Undo2 className="w-3 h-3" />
                  <span>تراجع</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    pushLayoutUndo(layout);
                    setLayout(getDefaultLayoutForTemplate(templateId));
                  }}
                  title="إرجاع الترتيب الافتراضي للقالب"
                  className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>إعادة الترتيب</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {PART_LABELS.map((p) => {
                const isSel = selectedParts.includes(p.key);
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={(e) => {
                      const additive = isMultiSelectMode || e.shiftKey || e.ctrlKey || e.metaKey;
                      if (additive) {
                        setSelectedParts((prev) =>
                          prev.includes(p.key) ? prev.filter((k) => k !== p.key) : [...prev, p.key]
                        );
                      } else {
                        setSelectedParts([p.key]);
                      }
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-black border transition-colors cursor-pointer ${
                      isSel
                        ? "bg-sky-500 border-sky-600 text-white"
                        : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setIsMultiSelectMode((m) => !m)}
                title="تحديد أكثر من عنصر لتحريكهم معاً"
                className={`px-2 py-1 rounded-lg text-[10px] font-black border flex items-center gap-1 transition-colors cursor-pointer mr-auto ${
                  isMultiSelectMode
                    ? "bg-indigo-600 border-indigo-700 text-white"
                    : "bg-indigo-50 border-indigo-200 text-indigo-700 hover:bg-indigo-100"
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>تحديد متعدد</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const allKeys = PART_LABELS.map((p) => p.key);
                  setSelectedParts((prev) => (prev.length === allKeys.length ? [allKeys[1]] : allKeys));
                }}
                className="px-2 py-1 rounded-lg text-[10px] font-black border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
              >
                {selectedParts.length === PART_LABELS.length ? "عنصر واحد" : "الكل"}
              </button>
            </div>

            {primarySelectedPart && (
              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-600 w-12 shrink-0">الحجم:</span>
                  <input
                    type="range"
                    min={0.6}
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
                    className="flex-1 accent-sky-600 cursor-pointer"
                  />
                  <span className="text-[11px] font-black text-slate-800 w-10 text-left tabular-nums">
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
                    title="توسيط أفقي"
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10px] font-black flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <AlignCenterHorizontal className="w-3 h-3" />
                    <span>توسيط</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-600 w-12 shrink-0">الارتفاع:</span>
                  <input
                    type="range"
                    min={0.6}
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
                    className="flex-1 accent-indigo-600 cursor-pointer"
                  />
                  <span className="text-[11px] font-black text-slate-800 w-10 text-left tabular-nums">
                    {Math.round((layout[primarySelectedPart].heightScale ?? 1) * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      pushLayoutUndo(layout);
                      setLayout((prev) => {
                        const next = { ...prev };
                        selectedParts.forEach((k) => {
                          next[k] = { ...prev[k], heightScale: 1, scale: 1 };
                        });
                        return next;
                      });
                    }}
                    title="إرجاع الحجم والارتفاع الافتراضي"
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black cursor-pointer shrink-0"
                  >
                    100%
                  </button>
                </div>
              </div>
            )}

            {/* Presets Bar: Save current layout & restore anytime */}
            <div className="pt-1.5 border-t border-slate-100 space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[10px] font-black text-slate-500">البريسيتات المحفوظة:</span>
                {!isAddingPreset ? (
                  <button
                    type="button"
                    onClick={() => {
                      setNewPresetName(`ترتيب ${layoutPresets.length + 1}`);
                      setIsAddingPreset(true);
                    }}
                    className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[10px] font-black flex items-center gap-1 cursor-pointer"
                  >
                    <BookmarkPlus className="w-3 h-3" />
                    <span>حفظ كـ بريسيت</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1 flex-1 justify-end">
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
                      className="w-32 sm:w-40 px-2 py-1 rounded-lg border border-emerald-300 text-[11px] font-bold text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={handleSavePreset}
                      className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer"
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsAddingPreset(false)}
                      className="px-1.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[10px] font-black cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}
              </div>

              {layoutPresets.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap max-h-16 overflow-y-auto">
                  {layoutPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className={`inline-flex items-center rounded-lg border text-[10px] font-black overflow-hidden transition-colors ${
                        activePresetId === preset.id
                          ? "bg-emerald-600 border-emerald-700 text-white"
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleApplyPreset(preset)}
                        className="px-2 py-1 cursor-pointer"
                        title="استرجاع هذا الترتيب"
                      >
                        {preset.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePreset(preset.id)}
                        title="حذف البريسيت"
                        className={`px-1.5 py-1 border-r cursor-pointer ${
                          activePresetId === preset.id
                            ? "border-emerald-500 hover:bg-emerald-700 text-emerald-100"
                            : "border-slate-200 hover:bg-rose-50 hover:text-rose-600 text-slate-400"
                        }`}
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Exact 1080x1920 Preview Canvas filling full available vertical height */}
          <div className="w-full h-[460px] lg:h-auto lg:flex-1 min-h-0 flex items-center justify-center overflow-hidden">
            <div className="relative h-full max-h-full max-w-full aspect-[9/16] rounded-3xl overflow-hidden shadow-2xl border-4 border-slate-900 bg-slate-900 touch-none">
              <canvas
                ref={previewCanvasRef}
                width={1080}
                height={1920}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                className={`w-full h-full block ${isPlaying || isExporting ? "cursor-default" : "cursor-grab active:cursor-grabbing"}`}
              />
            </div>
          </div>

          {/* Playback & Export Controls */}
          <div className="w-full max-w-lg space-y-2 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={activeItems.length === 0 || isExporting}
                onClick={() => {
                  const ctx = ensurePreviewAudioCtx();
                  if (ctx && enableVoice) {
                    activeItems.forEach((it) => {
                      decodeVoiceBuffer(
                        ctx,
                        getCardSpokenText(it.card, voiceWithArticle),
                        it.card.frontLang || "de"
                      );
                    });
                  }
                  if (previewTimeRef.current >= totalDuration) {
                    previewTimeRef.current = 0;
                    setPreviewTime(0);
                  }
                  setIsPlaying((p) => !p);
                }}
                className="flex-1 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 font-black text-xs flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer disabled:opacity-45"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{isPlaying ? "إيقاف المعاينة" : "تشغيل المعاينة"}</span>
              </button>

              <button
                type="button"
                disabled={activeItems.length === 0 || isExporting}
                onClick={() => {
                  setIsPlaying(false);
                  setPreviewTime((prev) =>
                    prev >= countdownSec ? 0 : Math.min(totalDuration - 0.1, countdownSec + 0.3)
                  );
                }}
                className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-black text-xs cursor-pointer disabled:opacity-45"
              >
                {previewTime >= countdownSec ? "عرض العد" : "عرض الجواب"}
              </button>

              <button
                type="button"
                disabled={activeItems.length === 0 || isExporting}
                onClick={() => {
                  setIsPlaying(false);
                  setPreviewTime(0);
                }}
                title="إعادة للبداية"
                className="p-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 cursor-pointer disabled:opacity-45"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {isExporting && (
              <div className="rounded-xl bg-white border border-slate-200 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
                    {exportStatus}
                  </span>
                  <span className="tabular-nums">{exportProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 transition-all duration-200"
                    style={{ width: `${exportProgress}%` }}
                  />
                </div>
              </div>
            )}

            {exportError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-2 text-xs font-bold text-rose-700 text-center">
                {exportError}
              </div>
            )}

            {!isExporting && exportStatus && !exportError && exportProgress === 100 && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-2 text-xs font-bold text-emerald-800 text-center">
                {exportStatus}
              </div>
            )}

            <button
              type="button"
              onClick={handleExportVideo}
              disabled={activeItems.length === 0 || isExporting}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 hover:brightness-105 text-white font-black text-sm flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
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

        {/* LEFT SIDE IN RTL: Controls & Cards Column */}
        <div className="lg:col-span-7 h-auto lg:h-full min-h-0 lg:overflow-y-auto p-4 sm:p-6 space-y-4">
          {/* Hidden/Collapsible Templates Section */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
            <button
              type="button"
              onClick={() => setShowTemplatesDrawer((s) => !s)}
              className="w-full px-4 py-2.5 flex items-center justify-between gap-2 bg-slate-50/80 hover:bg-slate-100/80 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <LayoutTemplate className="w-4 h-4 text-indigo-600 shrink-0" />
                <span className="text-xs font-black text-slate-800 truncate">
                  القوالب:{" "}
                  <span className="text-indigo-600">
                    {templateId === "quiz_ar_to_de"
                      ? "سؤال عربي + صورة كبيرة ← خيارات ألمانية"
                      : "ألماني ← خيارات عربية (الأساسي)"}
                  </span>
                </span>
              </div>
              <span className="flex items-center gap-1 text-[11px] font-black text-slate-600 shrink-0">
                <span>{showTemplatesDrawer ? "إخفاء القوالب" : "تغيير القالب"}</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${showTemplatesDrawer ? "rotate-180" : ""}`}
                />
              </span>
            </button>

            {showTemplatesDrawer && (
              <div className="p-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-white">
                <button
                  type="button"
                  onClick={() => handleSelectTemplate("quiz_de_to_ar")}
                  className={`text-right p-3 rounded-xl border transition-all cursor-pointer ${
                    templateId === "quiz_de_to_ar"
                      ? "border-blue-600 bg-blue-50/70 ring-1 ring-blue-600"
                      : "border-slate-200 bg-slate-50/60 hover:bg-slate-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-black text-slate-900">ألماني ← عربي (الأساسي)</span>
                    {templateId === "quiz_de_to_ar" && <Check className="w-4 h-4 text-blue-600 shrink-0" />}
                  </div>
                  <p className="text-[11px] font-bold text-slate-600">
                    يعرض الكلمة الألمانية والصورة، ويختار المشاهد المعنى بالعربية.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectTemplate("quiz_ar_to_de")}
                  className={`text-right p-3 rounded-xl border transition-all cursor-pointer ${
                    templateId === "quiz_ar_to_de"
                      ? "border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600"
                      : "border-slate-200 bg-slate-50/60 hover:bg-slate-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-black text-slate-900">عربي + صورة كبيرة ← ألماني</span>
                    {templateId === "quiz_ar_to_de" && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                  </div>
                  <p className="text-[11px] font-bold text-slate-600">
                    يعرض صورة كبيرة والاسم بالعربي، ويختار المشاهد الكلمة بالألمانية.
                  </p>
                </button>
              </div>
            )}
          </div>

          {/* Style & Timing Controls */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">التصميم</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(Object.keys(REEL_THEMES) as ReelThemeId[]).map((tId) => (
                    <button
                      key={tId}
                      type="button"
                      onClick={() => setThemeId(tId)}
                      className={`px-2 py-1.5 rounded-xl text-[11px] font-black border transition-all cursor-pointer ${
                        themeId === tId
                          ? "border-blue-600 bg-blue-50 text-blue-700 shadow-2xs"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {REEL_THEMES[tId].label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">عداد التفكير</label>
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
                      className={`py-1.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                        countdownSec === sec
                          ? "border-blue-600 bg-blue-50 text-blue-700"
                          : "border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {sec} ثواني
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">اسم صفحتك</label>
                <input
                  type="text"
                  dir="ltr"
                  value={pageHandle}
                  onChange={(e) => setPageHandle(e.target.value)}
                  placeholder="@deutsch_page"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-slate-700 mb-1.5">الخط العربي في الفيديو</label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {(Object.keys(REEL_FONTS) as ReelFontId[]).map((fId) => (
                  <button
                    key={fId}
                    type="button"
                    onClick={() => setFontId(fId)}
                    style={{ fontFamily: REEL_FONTS[fId].stack }}
                    className={`px-2 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      fontId === fId
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700 shadow-2xs"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {REEL_FONTS[fId].label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEnableVoice((v) => !v)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  enableVoice
                    ? "bg-blue-50 border-blue-300 text-blue-700"
                    : "bg-white border-slate-200 text-slate-500"
                }`}
              >
                {enableVoice ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>نطق الكلمة</span>
              </button>

              <button
                type="button"
                onClick={() => setEnableSfx((v) => !v)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  enableSfx
                    ? "bg-amber-50 border-amber-300 text-amber-800"
                    : "bg-white border-slate-200 text-slate-500"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>أصوات العد</span>
              </button>

              <button
                type="button"
                onClick={() => setShowImages((v) => !v)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  showImages
                    ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                    : "bg-white border-slate-200 text-slate-500"
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>صور البطاقات</span>
              </button>

              {enableVoice && activeItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    ensurePreviewAudioCtx();
                    preloadAllVoices();
                  }}
                  title="تنزيل الصوتيات مسبقاً لتعمل لحظياً"
                  className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-black flex items-center gap-1.5 cursor-pointer ${
                    voiceReadyCount >= activeItems.length
                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                      : "bg-sky-50 border-sky-200 text-sky-700"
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
              )}
            </div>

            {/* Voice Customization Section: Article & Timing */}
            {enableVoice && (
              <div className="rounded-xl border border-blue-200/80 bg-white p-3 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-slate-700">نطق الأرتكل (der / die / das):</span>
                  <div className="grid grid-cols-2 gap-1.5 sm:w-64">
                    <button
                      type="button"
                      onClick={() => setVoiceWithArticle(true)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border transition-colors cursor-pointer ${
                        voiceWithArticle
                          ? "bg-blue-600 border-blue-600 text-white"
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      مع الأرتكل
                    </button>
                    <button
                      type="button"
                      onClick={() => setVoiceWithArticle(false)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black border transition-colors cursor-pointer ${
                        !voiceWithArticle
                          ? "bg-blue-600 border-blue-600 text-white"
                          : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      بدون أرتكل
                    </button>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-[11px] font-black text-slate-700">توقيت خروج الصوت:</span>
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
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-black border transition-colors cursor-pointer ${
                          voiceTiming === opt.id
                            ? "bg-indigo-600 border-indigo-600 text-white"
                            : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Cards & Editable Options List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-xs font-black text-slate-800">
                البطاقات ({activeItems.length} من {questions.length})
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setQuestions((prev) => prev.map((q) => ({ ...q, included: true })));
                    setPreviewTime(0);
                    setIsPlaying(false);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[11px] font-black text-blue-700 cursor-pointer"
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
                  className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[11px] font-black text-slate-700 cursor-pointer"
                >
                  إلغاء تحديد الكل
                </button>
              </div>
            </div>

            {questions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-xs font-bold text-slate-500">
                لا توجد بطاقات تحتوي على كلمة ومعنى في هذا الاختيار.
              </div>
            ) : (
              <div className="space-y-2.5">
                {questions.map((item) => (
                  <div
                    key={item.card.id}
                    className={`rounded-2xl border p-3 transition-colors ${
                      item.included
                        ? "border-slate-300 bg-white shadow-2xs"
                        : "border-slate-200 bg-slate-50/70 opacity-60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                        <button
                          type="button"
                          onClick={() => handleToggleInclude(item.card.id)}
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                            item.included
                              ? "bg-blue-600 border-blue-600 text-white"
                              : "bg-white border-slate-300"
                          }`}
                        >
                          {item.included && <Check className="w-3.5 h-3.5" />}
                        </button>
                        <div className="min-w-0 flex items-center gap-2">
                          <span
                            className="font-black text-sm text-slate-900 truncate"
                            dir={templateId === "quiz_ar_to_de" ? "rtl" : "ltr"}
                          >
                            {templateId === "quiz_ar_to_de"
                              ? item.card.backText
                              : getCardSpokenText(item.card, voiceWithArticle)}
                          </span>
                          {templateId === "quiz_ar_to_de" && (
                            <span className="text-[11px] font-bold text-slate-500 truncate" dir="ltr">
                              ({getCardSpokenText(item.card, voiceWithArticle)})
                            </span>
                          )}
                        </div>
                      </label>

                      <button
                        type="button"
                        onClick={() => handleRerollDistractors(item.card.id)}
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Dices className="w-3.5 h-3.5" />
                        <span>تغيير الخيارات</span>
                      </button>
                    </div>

                    {item.included && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {item.options.map((opt, oIdx) => {
                          const isCorrect = oIdx === item.correctIndex;
                          return (
                            <input
                              key={oIdx}
                              type="text"
                              dir={templateId === "quiz_ar_to_de" ? "ltr" : "rtl"}
                              value={opt}
                              onChange={(e) => handleOptionEdit(item.card.id, oIdx, e.target.value)}
                              className={`px-2 py-1 rounded-lg border text-[11px] font-bold focus:outline-none ${
                                isCorrect
                                  ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                                  : "border-slate-200 bg-slate-50 text-slate-700"
                              }`}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
