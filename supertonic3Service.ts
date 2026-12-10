import type * as Ort from "onnxruntime-node";
import fs from "fs";
import path from "path";
import os from "os";

export const SUPERTONIC3_HF_BASE =
  "https://huggingface.co/Supertone/supertonic-3/resolve/main";

export const SUPERTONIC3_AVAILABLE_LANGS = [
  "en", "ko", "ja", "ar", "bg", "cs", "da", "de", "el", "es",
  "et", "fi", "fr", "hi", "hr", "hu", "id", "it", "lt", "lv",
  "nl", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "tr", "uk", "vi"
] as const;

export const SUPERTONIC3_VOICE_IDS = [
  "F1", "F2", "F3", "F4", "F5",
  "M1", "M2", "M3", "M4", "M5"
] as const;

export type Supertonic3VoiceIdServer = typeof SUPERTONIC3_VOICE_IDS[number];

interface AssetEntry {
  relPath: string;
  url: string;
  expectedBytes: number;
  minBytes: number;
  isJson?: boolean;
}

const SUPERTONIC3_ASSETS: AssetEntry[] = [
  { relPath: "onnx/tts.json", url: `${SUPERTONIC3_HF_BASE}/onnx/tts.json`, expectedBytes: 8500, minBytes: 500, isJson: true },
  { relPath: "onnx/unicode_indexer.json", url: `${SUPERTONIC3_HF_BASE}/onnx/unicode_indexer.json`, expectedBytes: 280000, minBytes: 10000, isJson: true },
  { relPath: "onnx/duration_predictor.onnx", url: `${SUPERTONIC3_HF_BASE}/onnx/duration_predictor.onnx`, expectedBytes: 3800000, minBytes: 100000 },
  { relPath: "onnx/text_encoder.onnx", url: `${SUPERTONIC3_HF_BASE}/onnx/text_encoder.onnx`, expectedBytes: 38100000, minBytes: 1000000 },
  { relPath: "onnx/vector_estimator.onnx", url: `${SUPERTONIC3_HF_BASE}/onnx/vector_estimator.onnx`, expectedBytes: 268900000, minBytes: 10000000 },
  { relPath: "onnx/vocoder.onnx", url: `${SUPERTONIC3_HF_BASE}/onnx/vocoder.onnx`, expectedBytes: 106300000, minBytes: 10000000 },
  ...SUPERTONIC3_VOICE_IDS.map((vid) => ({
    relPath: `voice_styles/${vid}.json`,
    url: `${SUPERTONIC3_HF_BASE}/voice_styles/${vid}.json`,
    expectedBytes: 300000,
    minBytes: 10000,
    isJson: true
  }))
];

export const SUPERTONIC3_DIR = path.join(process.cwd(), "supertonic3_models");

export interface Supertonic3DownloadProgress {
  status: "idle" | "downloading" | "completed" | "error";
  percent: number;
  currentFile: string;
  currentFileIndex: number;
  totalFiles: number;
  loadedBytes: number;
  totalBytes: number;
  loadedMb: string;
  totalMb: string;
  error?: string;
}

export interface Supertonic3SynthesisOptions {
  text: string;
  voice?: string;
  langHint?: string;
  langMode?: string;
  totalStep?: number;
  speed?: number;
  silenceDuration?: number;
  mixVoice?: string;
  mixRatio?: number;
  normalizeText?: boolean;
  enableExpressionTags?: boolean;
  seed?: number;
}

export interface Supertonic3SynthesisResult {
  buffer: Buffer;
  sampleRate: number;
  audioDurationSec: number;
  processingTimeMs: number;
  detectedLang: string;
  voiceId: Supertonic3VoiceIdServer;
}

interface RawVoiceStyleCache {
  ttlData: Float32Array;
  ttlDims: number[];
  dpData: Float32Array;
  dpDims: number[];
}

class UnicodeProcessor {
  private indexer: number[];

  constructor(indexer: number[]) {
    this.indexer = indexer;
  }

  encode(
    processedTexts: string[]
  ): { textIds: number[][]; textMask: number[][][] } {
    const encodedRows: number[][] = [];

    for (let i = 0; i < processedTexts.length; i++) {
      const row: number[] = [];
      const chars = Array.from(processedTexts[i]);
      for (let j = 0; j < chars.length; j++) {
        const code = chars[j].codePointAt(0);
        if (code === undefined) continue;
        const indexValue = this.indexer[code];
        if (indexValue !== undefined && indexValue !== null && indexValue !== -1) {
          row.push(indexValue);
        }
      }
      if (row.length === 0) row.push(0);
      encodedRows.push(row);
    }

    const textIdsLengths = encodedRows.map((r) => r.length);
    const maxLen = Math.max(1, ...textIdsLengths);
    const textIds = encodedRows.map((row) => {
      if (row.length === maxLen) return row;
      const padded = new Array(maxLen).fill(0);
      for (let j = 0; j < row.length; j++) padded[j] = row[j];
      return padded;
    });

    const textMask = lengthToMask(textIdsLengths, maxLen);
    return { textIds, textMask };
  }
}

function lengthToMask(lengths: number[], maxLen?: number): number[][][] {
  const effectiveMax = maxLen || Math.max(1, ...lengths);
  const mask: number[][][] = [];
  for (let i = 0; i < lengths.length; i++) {
    const row: number[] = [];
    for (let j = 0; j < effectiveMax; j++) {
      row.push(j < lengths[i] ? 1.0 : 0.0);
    }
    mask.push([row]);
  }
  return mask;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Official Supertone/supertonic-3 language detection (Unicode blocks first, then Latin scoring).
 */
export function detectSupertonic3Language(text: string): string | null {
  if (!text || text.trim().length < 2) return null;
  const sampleText = text.length > 250 ? text.substring(text.length - 250) : text;
  const normalizedText = sampleText.normalize("NFC").toLowerCase();

  // Non-Latin scripts
  if (/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(normalizedText)) return "ko";
  if (/[\u3040-\u30FF]/.test(normalizedText)) return "ja";
  if (/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(normalizedText)) return "ar";
  if (/[\u0900-\u097F]/.test(normalizedText)) return "hi";
  if (/[\u0370-\u03FF]/.test(normalizedText)) return "el";

  if (/[\u0400-\u04FF]/.test(normalizedText)) {
    const cyrText = " " + normalizedText + " ";
    let ru = 0;
    let uk = 0;
    let bg = 0;
    for (const w of ["и", "не", "это", "что", "как", "для", "но", "все"]) {
      if (cyrText.includes(" " + w + " ")) ru += 2;
    }
    for (const w of ["та", "не", "що", "як", "для", "але", "все", "або"]) {
      if (cyrText.includes(" " + w + " ")) uk += 2;
    }
    for (const w of ["и", "на", "не", "че", "какво", "за", "но", "всичко"]) {
      if (cyrText.includes(" " + w + " ")) bg += 2;
    }
    if (/[іїєґ]/.test(normalizedText)) uk += 6;
    if (/[ыэъё]/.test(normalizedText)) ru += 4;
    if (/ъ/.test(normalizedText) && !/[ыэё]/.test(normalizedText)) bg += 4;
    if (uk > ru && uk > bg) return "uk";
    if (bg > ru && bg > uk) return "bg";
    return "ru";
  }

  // Latin script scoring
  const scores: Record<string, number> = {
    en: 0, es: 0, fr: 0, pt: 0, de: 0, it: 0,
    nl: 0, pl: 0, sv: 0, da: 0, tr: 0, vi: 0
  };

  if (/\u00F1/.test(normalizedText)) scores.es += 15;
  if (/[\u00BF\u00A1]/.test(normalizedText)) scores.es += 12;
  if (/\u00E3/.test(normalizedText)) scores.pt += 15;
  if (/\u00F5/.test(normalizedText)) scores.pt += 15;
  if (/\u0153/.test(normalizedText)) scores.fr += 15;
  if (/[\u00F9\u00FB]/.test(normalizedText)) scores.fr += 10;
  if (/\u00E7/.test(normalizedText)) {
    scores.fr += 4;
    scores.pt += 4;
    scores.tr += 4;
  }
  if (/[\u00E8\u00EA\u00EB]/.test(normalizedText)) scores.fr += 5;
  if (/[\u00E0\u00E2]/.test(normalizedText)) scores.fr += 3;
  if (/[\u00EE\u00EF]/.test(normalizedText)) scores.fr += 4;
  if (/\u00F4/.test(normalizedText)) scores.fr += 3;
  if (/\u00DF/.test(normalizedText)) scores.de += 15;
  if (/[\u00E4\u00F6\u00FC]/.test(normalizedText)) {
    scores.de += 4;
    scores.sv += 2;
  }
  if (/\u00E5/.test(normalizedText)) {
    scores.sv += 8;
    scores.da += 8;
  }
  if (/[\u00E6\u00F8]/.test(normalizedText)) scores.da += 12;
  if (/[\u0105\u0119\u0107\u0142\u0144\u015B\u017A\u017C]/.test(normalizedText)) scores.pl += 12;
  if (/[\u011F\u015F\u0131\u0130]/.test(normalizedText)) scores.tr += 12;
  if (/[\u01A1\u01B0\u0103\u0111]/.test(normalizedText)) scores.vi += 12;

  const exclusiveWords: Record<string, string[]> = {
    en: ["the", "is", "are", "was", "were", "have", "has", "been", "will", "would", "this", "that", "with", "from", "they", "what", "which", "there", "their", "about", "these", "other", "into", "just", "your", "some", "than", "them", "then", "only", "being", "through", "after", "before"],
    es: ["el", "los", "las", "está", "están", "porque", "pero", "muy", "también", "más", "este", "esta", "estos", "estas", "ese", "esa", "nosotros", "ellos", "ellas", "hola", "gracias", "ahora", "siempre", "nunca"],
    fr: ["le", "les", "est", "sont", "dans", "ce", "cette", "ces", "elle", "ils", "elles", "nous", "vous", "avec", "sur", "pas", "plus", "tout", "bien", "fait", "être", "avoir", "donc", "car", "jamais", "toujours", "aussi", "très"],
    pt: ["os", "as", "são", "estão", "não", "na", "no", "da", "do", "das", "dos", "ao", "aos", "ele", "ela", "eles", "elas", "nós", "você", "vocês", "seu", "sua", "muito", "também", "foi", "mesmo", "até", "isso", "olá", "obrigado", "obrigada"],
    de: ["der", "die", "das", "und", "ist", "sind", "nicht", "ich", "wir", "sie", "er", "mit", "für", "auf", "eine", "einen", "einem", "auch", "aber", "doch", "noch", "nur", "sehr", "so", "oder", "wenn", "weil", "als", "wie", "ihnen", "heute", "guten"],
    it: ["il", "la", "gli", "le", "è", "sono", "non", "che", "di", "per", "con", "una", "uno", "noi", "voi", "loro", "questo", "questa", "anche", "ma", "più", "molto", "sempre", "mai"],
    nl: ["de", "het", "een", "en", "is", "zijn", "niet", "van", "voor", "met", "op", "aan", "om", "maar", "ook", "wel", "nog", "als", "dan", "wat", "wie", "hoe", "omdat", "altijd", "nooit"],
    pl: ["jest", "są", "nie", "się", "tak", "czy", "ale", "oraz", "jak", "tym", "tego", "tej", "jeszcze", "tylko", "bardzo", "zawsze", "nigdy"],
    sv: ["är", "och", "inte", "det", "att", "för", "på", "med", "som", "jag", "vi", "ni", "de", "eller", "men", "också", "alltid", "aldrig", "bara"],
    da: ["er", "og", "ikke", "det", "at", "for", "på", "med", "som", "jeg", "vi", "de", "eller", "men", "også", "altid", "aldrig", "bare"],
    tr: ["ve", "ile", "için", "bir", "bu", "şu", "değil", "gibi", "çok", "ama", "her", "hiç", "yine", "daha"],
    vi: ["và", "là", "của", "không", "một", "những", "này", "đó", "cũng", "với", "như", "để", "nhưng", "rất", "luôn", "bao"]
  };

  const words = normalizedText.match(/[\p{Letter}']+/gu) || [];
  for (const word of words) {
    for (const [lang, wordList] of Object.entries(exclusiveWords)) {
      if (wordList.includes(word)) scores[lang] += 3;
    }
  }

  const ngramPatterns: Record<string, RegExp[]> = {
    en: [/th/g, /ing/g, /tion/g, /ight/g, /ould/g],
    es: [/ción/g, /mente/g, /ado/g, /ido/g],
    fr: [/tion/g, /ment/g, /eau/g, /aux/g, /eux/g, /oir/g, /ais/g, /ait/g, /ont/g],
    pt: [/ção/g, /ões/g, /mente/g, /ado/g, /ido/g, /nh/g, /lh/g],
    de: [/sch/g, /chen/g, /lich/g, /ung/g, /ein/g],
    it: [/zione/g, /mente/g, /ono/g, /are/g, /ere/g],
    nl: [/sch/g, /eer/g, /ijk/g, /aar/g],
    pl: [/cz/g, /sz/g, /rz/g, /dzie/g],
    sv: [/skt/g, /tion/g],
    da: [/skt/g, /tion/g, /tt/g],
    tr: [/lar/g, /ler/g, /siz/g, /lik/g],
    vi: [/ng/g, /nh/g, /th/g]
  };
  for (const [lang, patterns] of Object.entries(ngramPatterns)) {
    for (const pattern of patterns) {
      const matches = normalizedText.match(pattern) || [];
      scores[lang] += matches.length * 2;
    }
  }

  const frenchContractions = normalizedText.match(/[cdjlmnst]'[aeiouéèêàâîïôûù]/g) || [];
  scores.fr += frenchContractions.length * 5;

  if (/\bthe\b/.test(normalizedText)) scores.en += 5;
  if (/\b(el|los)\b/.test(normalizedText)) scores.es += 4;
  if (/\b(le|les)\b/.test(normalizedText)) scores.fr += 4;
  if (/\b(o|os)\b/.test(normalizedText)) scores.pt += 3;
  if (/\b(der|die|das)\b/.test(normalizedText)) scores.de += 5;

  let maxScore = 0;
  let detectedLang: string | null = null;
  for (const [lang, score] of Object.entries(scores)) {
    if (score > maxScore) {
      maxScore = score;
      detectedLang = lang;
    }
  }

  return maxScore >= 4 ? detectedLang : null;
}

function detectNonLatinScript(text: string): string | null {
  if (!text) return null;
  const normalized = text.normalize("NFC").toLowerCase();
  if (/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(normalized)) return "ko";
  if (/[\u3040-\u30FF]/.test(normalized)) return "ja";
  if (/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(normalized)) return "ar";
  if (/[\u0900-\u097F]/.test(normalized)) return "hi";
  if (/[\u0370-\u03FF]/.test(normalized)) return "el";
  if (/[\u0400-\u04FF]/.test(normalized)) {
    if (/[іїєґ]/.test(normalized)) return "uk";
    if (/ъ/.test(normalized) && !/[ыэё]/.test(normalized)) return "bg";
    return "ru";
  }
  return null;
}

function sanitizeSupertonic3Body(
  rawText: string,
  options: { normalizeText: boolean; enableExpressionTags: boolean }
): string {
  let text = (rawText || "")
    .replace(/\r\n/g, "\n")
    .replace(/[\uFE0E\uFE0F\u200B\u200D\u20E3\uFEFF]/g, "");

  if (!options.enableExpressionTags) {
    text = text.replace(/<\s*(laugh|breath|sigh)\s*>/gi, " ");
  }

  if (options.normalizeText) {
    text = text.replace(
      /\p{Extended_Pictographic}|[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]+/gu,
      " "
    );
    text = text.normalize("NFKD");

    const replacements: Record<string, string> = {
      "–": ", ",
      "‑": "-",
      "—": ", ",
      "_": " ",
      "\u201C": '"',
      "\u201D": '"',
      "\u201E": '"',
      "\u00AB": '"',
      "\u00BB": '"',
      "\u2018": "'",
      "\u2019": "'",
      "\u201A": "'",
      "\u2039": "'",
      "\u203A": "'",
      "´": "'",
      "`": "'",
      "…": "...",
      "[": " ",
      "]": " ",
      "|": " ",
      "/": " ",
      "#": " ",
      "*": " ",
      "~": " ",
      "→": " ",
      "←": " ",
      "➔": " ",
      "➜": " ",
      "➤": " "
    };
    for (const [k, v] of Object.entries(replacements)) {
      text = text.replaceAll(k, v);
    }

    text = text.replace(/[♥☆★♡©®™•●▪▫▸▹\\]/g, " ");

    const exprReplacements: Record<string, string> = {
      "@": " at ",
      "e.g.,": "for example,",
      "i.e.,": "that is,"
    };
    for (const [k, v] of Object.entries(exprReplacements)) {
      text = text.replaceAll(k, v);
    }

    text = text
      .replace(/[\(\[\{]\s*[\)\]\}]/g, " ")
      .replace(/\s+([.,!?;:])/g, "$1")
      .replace(/ ,/g, ",")
      .replace(/ \./g, ".")
      .replace(/ !/g, "!")
      .replace(/ \?/g, "?")
      .replace(/ ;/g, ";")
      .replace(/ :/g, ":")
      .replace(/ '/g, "'")
      .replace(/,\s*([.!?])/g, "$1")
      .replace(/([.!?])\s*,/g, "$1");

    while (text.includes('""')) text = text.replace(/""/g, '"');
    while (text.includes("''")) text = text.replace(/''/g, "'");
    while (text.includes("``")) text = text.replace(/``/g, "`");

    // Preserve line breaks for sentence boundary awareness while normalizing horizontal spaces
    text = text
      .split(/\n+/)
      .map((line) => line.replace(/[ \t]+/g, " ").trim())
      .filter((line) => line.length > 0 && /[\p{L}\p{N}]/u.test(line))
      .join("\n");
  } else {
    text = text
      .split(/\n+/)
      .map((line) => line.replace(/[ \t]+/g, " ").trim())
      .filter((line) => line.length > 0 && /[\p{L}\p{N}]/u.test(line))
      .join("\n");
  }

  return text;
}

function wrapSupertonic3Lang(
  cleanChunk: string,
  lang: string | null,
  normalizeText: boolean
): string {
  let text = cleanChunk.replace(/\s+/g, " ").trim();
  if (
    normalizeText &&
    text &&
    !/[.!?;:,'"')\]}…。」』】〉》›»؟؛،]$/.test(text)
  ) {
    text += ".";
  }

  if (lang && (SUPERTONIC3_AVAILABLE_LANGS as readonly string[]).includes(lang)) {
    return `<${lang}>${text}</${lang}>`;
  }
  return `<na>${text}</na>`;
}

function splitSentencesRespectingAbbreviations(text: string): string[] {
  // Normalize newlines into clean sentence breaks only if a line doesn't already end with sentence punctuation
  const lines = text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && /[\p{L}\p{N}]/u.test(l));

  const joined = lines
    .map((line, i) => {
      if (i === lines.length - 1) return line;
      return /[.!?؟؛。:]$/.test(line) ? line : `${line}.`;
    })
    .join(" ");

  if (!joined) return [];

  // Temporarily protect German/English abbreviations & ordinal numbers from false splits
  const ABBR_PLACEHOLDER = "\u0007";
  let protectedText = joined
    .replace(/\b(z\.\s*B|d\.\s*h|u\.\s*a|o\.\s*ä|s\.\s*o|v\.\s*a|i\.\s*d\.\s*R|Dr|Prof|Nr|Str|ca|etc|bzw|vgl|Abs|Tel|Mio|Mrd|Std|Min|Sek|Mr|Mrs|Ms|St)\./gi, (m) =>
      m.replaceAll(".", ABBR_PLACEHOLDER)
    )
    .replace(/\b(\d+)\.(?=\s+[A-Za-zÄÖÜäöüß\d])/g, `$1${ABBR_PLACEHOLDER}`);

  const rawSentences = protectedText
    .split(/(?<=[.!?؟؛。])\s+/)
    .map((s) => s.replaceAll(ABBR_PLACEHOLDER, ".").trim())
    .filter((s) => s.length > 0 && /[\p{L}\p{N}]/u.test(s));

  return rawSentences.length > 0 ? rawSentences : [joined];
}

function chunkTextForSupertonic3(text: string, maxLen: number): string[] {
  const sentences = splitSentencesRespectingAbbreviations(text);
  if (sentences.length === 0) {
    const trimmed = text.trim();
    return trimmed && /[\p{L}\p{N}]/u.test(trimmed) ? [trimmed] : [];
  }

  const chunks: string[] = [];
  let currentChunk = "";

  for (const sentence of sentences) {
    if (sentence.length > maxLen) {
      if (currentChunk) {
        chunks.push(currentChunk.trim());
        currentChunk = "";
      }
      const words = sentence.split(/\s+/);
      let wordBuf = "";
      for (const w of words) {
        if (wordBuf.length + w.length + 1 <= maxLen) {
          wordBuf += (wordBuf ? " " : "") + w;
        } else {
          if (wordBuf) chunks.push(wordBuf.trim());
          wordBuf = w;
        }
      }
      if (wordBuf) chunks.push(wordBuf.trim());
    } else if (!currentChunk) {
      currentChunk = sentence;
    } else if (currentChunk.length + sentence.length + 1 <= maxLen) {
      currentChunk += " " + sentence;
    } else {
      chunks.push(currentChunk.trim());
      currentChunk = sentence;
    }
  }
  if (currentChunk) chunks.push(currentChunk.trim());

  return chunks.filter((c) => c.length > 0 && /[\p{L}\p{N}]/u.test(c));
}

function applyChunkEdgeFade(pcm: Float32Array, sampleRate: number, fadeMs = 8): Float32Array {
  const fadeSamples = Math.min(Math.floor((fadeMs / 1000) * sampleRate), Math.floor(pcm.length / 4));
  if (fadeSamples <= 1) return pcm;
  const out = pcm.slice();
  for (let i = 0; i < fadeSamples; i++) {
    const gain = 0.5 * (1 - Math.cos((Math.PI * i) / fadeSamples));
    out[i] *= gain;
    out[out.length - 1 - i] *= gain;
  }
  return out;
}

function writeWavBuffer(audioData: Float32Array, sampleRate: number): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = audioData.length * 2;
  const buf = Buffer.allocUnsafe(44 + dataSize);

  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < audioData.length; i++) {
    const s = Math.max(-1, Math.min(1, audioData[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  return buf;
}

class Supertonic3Manager {
  private ortModule: typeof Ort | null = null;
  private dpSession: Ort.InferenceSession | null = null;
  private textEncSession: Ort.InferenceSession | null = null;
  private vectorEstSession: Ort.InferenceSession | null = null;
  private vocoderSession: Ort.InferenceSession | null = null;
  private cfgs: any = null;
  private unicodeProcessor: UnicodeProcessor | null = null;
  private voiceStyleCache = new Map<string, RawVoiceStyleCache>();

  private mode: "idle_120s" | "always_ready" = "idle_120s";
  private idleTimeoutMs = 120_000;
  private idleTimer: NodeJS.Timeout | null = null;
  private lastUsedAt: number | null = null;
  private lastSynthesisMs: number | null = null;
  private isLoadingEngine = false;
  private engineLoadPromise: Promise<void> | null = null;
  private synthesisQueue: Promise<any> = Promise.resolve();

  private async getOrt(): Promise<typeof Ort> {
    if (this.ortModule) return this.ortModule;
    try {
      const mod = await import("onnxruntime-node");
      const resolved = (mod as any)?.default?.InferenceSession ? (mod as any).default : mod;
      if (!resolved?.InferenceSession) {
        throw new Error("InferenceSession export not found in onnxruntime-node");
      }
      this.ortModule = resolved;
      return resolved;
    } catch (err: any) {
      throw new Error(
        `حزمة onnxruntime-node غير مثبتة على الخادم (${err?.message || "ERR_MODULE_NOT_FOUND"}). يرجى تشغيل npm install داخل مجلد التطبيق ثم إعادة المحاولة.`
      );
    }
  }

  private isDownloading = false;
  private downloadProgress: Supertonic3DownloadProgress = {
    status: "idle",
    percent: 0,
    currentFile: "",
    currentFileIndex: 0,
    totalFiles: SUPERTONIC3_ASSETS.length,
    loadedBytes: 0,
    totalBytes: SUPERTONIC3_ASSETS.reduce((acc, a) => acc + a.expectedBytes, 0),
    loadedMb: "0.0 MB",
    totalMb: `${(SUPERTONIC3_ASSETS.reduce((acc, a) => acc + a.expectedBytes, 0) / (1024 * 1024)).toFixed(1)} MB`
  };

  private isAssetValid(asset: AssetEntry): boolean {
    const fullPath = path.join(SUPERTONIC3_DIR, asset.relPath);
    try {
      if (!fs.existsSync(fullPath)) return false;
      const st = fs.statSync(fullPath);
      if (st.size < asset.minBytes) return false;
      if (asset.isJson) {
        const raw = fs.readFileSync(fullPath, "utf-8");
        JSON.parse(raw);
      }
      return true;
    } catch {
      return false;
    }
  }

  public getInstalledSummary() {
    let installedCount = 0;
    let totalDiskBytes = 0;
    const missingFiles: string[] = [];

    for (const asset of SUPERTONIC3_ASSETS) {
      const fullPath = path.join(SUPERTONIC3_DIR, asset.relPath);
      if (this.isAssetValid(asset)) {
        installedCount++;
        try {
          totalDiskBytes += fs.statSync(fullPath).size;
        } catch {}
      } else {
        missingFiles.push(asset.relPath);
      }
    }

    const isInstalled = missingFiles.length === 0;
    const isLoaded = Boolean(
      this.dpSession &&
        this.textEncSession &&
        this.vectorEstSession &&
        this.vocoderSession &&
        this.cfgs &&
        this.unicodeProcessor
    );

    let idleRemainingSeconds: number | null = null;
    if (isLoaded && this.mode === "idle_120s" && this.lastUsedAt) {
      idleRemainingSeconds = Math.max(
        0,
        Math.ceil((this.idleTimeoutMs - (Date.now() - this.lastUsedAt)) / 1000)
      );
    }

    return {
      version: "Supertonic 3 (Supertone/supertonic-3)",
      isInstalled,
      installedFilesCount: installedCount,
      totalFilesCount: SUPERTONIC3_ASSETS.length,
      totalDiskMb: (totalDiskBytes / (1024 * 1024)).toFixed(1),
      expectedTotalMb: (
        SUPERTONIC3_ASSETS.reduce((a, b) => a + b.expectedBytes, 0) /
        (1024 * 1024)
      ).toFixed(1),
      missingFiles,
      downloadProgress: { ...this.downloadProgress },
      engineStatus: {
        isLoaded,
        isLoading: this.isLoadingEngine,
        mode: this.mode,
        idleTimeoutSeconds: Math.round(this.idleTimeoutMs / 1000),
        idleRemainingSeconds,
        lastSynthesisMs: this.lastSynthesisMs,
        sampleRate: this.cfgs?.ae?.sample_rate || 44100
      }
    };
  }

  public getDownloadProgress(): Supertonic3DownloadProgress {
    return { ...this.downloadProgress };
  }

  public setMode(mode: "idle_120s" | "always_ready", idleTimeoutSeconds?: number) {
    this.mode = mode;
    if (idleTimeoutSeconds && idleTimeoutSeconds >= 15) {
      this.idleTimeoutMs = idleTimeoutSeconds * 1000;
    }
    this.resetIdleTimer();
  }

  private resetIdleTimer() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.mode === "idle_120s" && this.dpSession) {
      this.idleTimer = setTimeout(() => {
        console.log("[Supertonic 3] Unloading ONNX sessions after idle timeout to free RAM.");
        this.flush();
      }, this.idleTimeoutMs);
    }
  }

  public async flush() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    const sessions = [
      this.dpSession,
      this.textEncSession,
      this.vectorEstSession,
      this.vocoderSession
    ];
    this.dpSession = null;
    this.textEncSession = null;
    this.vectorEstSession = null;
    this.vocoderSession = null;
    this.cfgs = null;
    this.unicodeProcessor = null;
    this.voiceStyleCache.clear();
    this.lastUsedAt = null;

    for (const s of sessions) {
      if (s && typeof (s as any).release === "function") {
        try {
          await (s as any).release();
        } catch {}
      }
    }
  }

  public async deleteModels() {
    await this.flush();
    if (fs.existsSync(SUPERTONIC3_DIR)) {
      fs.rmSync(SUPERTONIC3_DIR, { recursive: true, force: true });
    }
    this.downloadProgress = {
      status: "idle",
      percent: 0,
      currentFile: "",
      currentFileIndex: 0,
      totalFiles: SUPERTONIC3_ASSETS.length,
      loadedBytes: 0,
      totalBytes: SUPERTONIC3_ASSETS.reduce((acc, a) => acc + a.expectedBytes, 0),
      loadedMb: "0.0 MB",
      totalMb: `${(SUPERTONIC3_ASSETS.reduce((acc, a) => acc + a.expectedBytes, 0) / (1024 * 1024)).toFixed(1)} MB`
    };
  }

  public async downloadModels(force = false): Promise<{ success: boolean; error?: string }> {
    if (this.isDownloading) {
      return { success: true };
    }
    this.isDownloading = true;

    const totalExpected = SUPERTONIC3_ASSETS.reduce((acc, a) => acc + a.expectedBytes, 0);
    let cumulativeLoaded = 0;

    try {
      fs.mkdirSync(path.join(SUPERTONIC3_DIR, "onnx"), { recursive: true });
      fs.mkdirSync(path.join(SUPERTONIC3_DIR, "voice_styles"), { recursive: true });

      for (let i = 0; i < SUPERTONIC3_ASSETS.length; i++) {
        const asset = SUPERTONIC3_ASSETS[i];
        const targetPath = path.join(SUPERTONIC3_DIR, asset.relPath);
        const tmpPath = `${targetPath}.tmp`;

        if (!force && this.isAssetValid(asset)) {
          const st = fs.statSync(targetPath);
          cumulativeLoaded += st.size;
          this.downloadProgress = {
            status: "downloading",
            percent: Math.min(99, Math.round((cumulativeLoaded / totalExpected) * 100)),
            currentFile: asset.relPath,
            currentFileIndex: i + 1,
            totalFiles: SUPERTONIC3_ASSETS.length,
            loadedBytes: cumulativeLoaded,
            totalBytes: totalExpected,
            loadedMb: `${(cumulativeLoaded / (1024 * 1024)).toFixed(1)} MB`,
            totalMb: `${(totalExpected / (1024 * 1024)).toFixed(1)} MB`
          };
          continue;
        }

        if (fs.existsSync(tmpPath)) {
          try {
            fs.unlinkSync(tmpPath);
          } catch {}
        }

        this.downloadProgress = {
          status: "downloading",
          percent: Math.min(99, Math.round((cumulativeLoaded / totalExpected) * 100)),
          currentFile: asset.relPath,
          currentFileIndex: i + 1,
          totalFiles: SUPERTONIC3_ASSETS.length,
          loadedBytes: cumulativeLoaded,
          totalBytes: totalExpected,
          loadedMb: `${(cumulativeLoaded / (1024 * 1024)).toFixed(1)} MB`,
          totalMb: `${(totalExpected / (1024 * 1024)).toFixed(1)} MB`
        };

        const res = await fetch(asset.url, {
          headers: { "User-Agent": "Mozilla/5.0 FlashcardApp-Supertonic3" }
        });
        if (!res.ok || !res.body) {
          throw new Error(`فشل تنزيل ${asset.relPath} (HTTP ${res.status})`);
        }

        const reader = res.body.getReader();
        const writeStream = fs.createWriteStream(tmpPath);
        let fileLoaded = 0;

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              fileLoaded += value.byteLength;
              if (!writeStream.write(Buffer.from(value))) {
                await new Promise<void>((resolve) => writeStream.once("drain", resolve));
              }
              const overallNow = cumulativeLoaded + fileLoaded;
              this.downloadProgress = {
                status: "downloading",
                percent: Math.min(99, Math.round((overallNow / Math.max(totalExpected, overallNow)) * 100)),
                currentFile: asset.relPath,
                currentFileIndex: i + 1,
                totalFiles: SUPERTONIC3_ASSETS.length,
                loadedBytes: overallNow,
                totalBytes: Math.max(totalExpected, overallNow),
                loadedMb: `${(overallNow / (1024 * 1024)).toFixed(1)} MB`,
                totalMb: `${(Math.max(totalExpected, overallNow) / (1024 * 1024)).toFixed(1)} MB`
              };
            }
          }
        } finally {
          await new Promise<void>((resolve, reject) => {
            writeStream.on("error", reject);
            writeStream.end(() => resolve());
          });
        }

        const st = fs.statSync(tmpPath);
        if (st.size < asset.minBytes) {
          throw new Error(`الملف المنزل غير مكتمل: ${asset.relPath} (${st.size} bytes)`);
        }
        if (asset.isJson) {
          JSON.parse(fs.readFileSync(tmpPath, "utf-8"));
        }

        fs.renameSync(tmpPath, targetPath);
        cumulativeLoaded += st.size;
      }

      this.downloadProgress = {
        status: "completed",
        percent: 100,
        currentFile: "مكتمل",
        currentFileIndex: SUPERTONIC3_ASSETS.length,
        totalFiles: SUPERTONIC3_ASSETS.length,
        loadedBytes: cumulativeLoaded,
        totalBytes: cumulativeLoaded,
        loadedMb: `${(cumulativeLoaded / (1024 * 1024)).toFixed(1)} MB`,
        totalMb: `${(cumulativeLoaded / (1024 * 1024)).toFixed(1)} MB`
      };
      return { success: true };
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      console.error("[Supertonic 3 Download Error]", errMsg);
      this.downloadProgress = {
        ...this.downloadProgress,
        status: "error",
        error: errMsg
      };
      return { success: false, error: errMsg };
    } finally {
      this.isDownloading = false;
    }
  }

  private async ensureLoaded(): Promise<void> {
    if (
      this.dpSession &&
      this.textEncSession &&
      this.vectorEstSession &&
      this.vocoderSession &&
      this.cfgs &&
      this.unicodeProcessor
    ) {
      this.lastUsedAt = Date.now();
      this.resetIdleTimer();
      return;
    }

    if (this.engineLoadPromise) {
      return this.engineLoadPromise;
    }

    const summary = this.getInstalledSummary();
    if (!summary.isInstalled) {
      throw new Error(
        `نماذج Supertonic 3 غير منزّلة بعد على الخادم (${summary.missingFiles.length} ملفات ناقصة). يرجى تنزيل الحزمة من إعدادات Supertonic 3.`
      );
    }

    this.isLoadingEngine = true;
    this.engineLoadPromise = (async () => {
      try {
        const ort = await this.getOrt();

        const ttsJsonRaw = fs.readFileSync(path.join(SUPERTONIC3_DIR, "onnx/tts.json"), "utf-8");
        this.cfgs = JSON.parse(ttsJsonRaw);

        const indexerRaw = fs.readFileSync(
          path.join(SUPERTONIC3_DIR, "onnx/unicode_indexer.json"),
          "utf-8"
        );
        this.unicodeProcessor = new UnicodeProcessor(JSON.parse(indexerRaw));

        const numThreads = Math.min(4, Math.max(1, os.cpus().length));
        const sessionOptions: Ort.InferenceSession.SessionOptions = {
          executionProviders: ["cpu"],
          intraOpNumThreads: numThreads,
          interOpNumThreads: 1,
          graphOptimizationLevel: "all"
        };

        const [dp, textEnc, vectorEst, vocoder] = await Promise.all([
          ort.InferenceSession.create(
            path.join(SUPERTONIC3_DIR, "onnx/duration_predictor.onnx"),
            sessionOptions
          ),
          ort.InferenceSession.create(
            path.join(SUPERTONIC3_DIR, "onnx/text_encoder.onnx"),
            sessionOptions
          ),
          ort.InferenceSession.create(
            path.join(SUPERTONIC3_DIR, "onnx/vector_estimator.onnx"),
            sessionOptions
          ),
          ort.InferenceSession.create(
            path.join(SUPERTONIC3_DIR, "onnx/vocoder.onnx"),
            sessionOptions
          )
        ]);

        this.dpSession = dp;
        this.textEncSession = textEnc;
        this.vectorEstSession = vectorEst;
        this.vocoderSession = vocoder;
        this.lastUsedAt = Date.now();
        this.resetIdleTimer();
      } catch (err) {
        await this.flush();
        throw err;
      } finally {
        this.isLoadingEngine = false;
        this.engineLoadPromise = null;
      }
    })();

    return this.engineLoadPromise;
  }

  private loadVoiceStyleRaw(voiceId: Supertonic3VoiceIdServer): RawVoiceStyleCache {
    const cached = this.voiceStyleCache.get(voiceId);
    if (cached) return cached;

    const stylePath = path.join(SUPERTONIC3_DIR, "voice_styles", `${voiceId}.json`);
    if (!fs.existsSync(stylePath)) {
      throw new Error(`ملف نمط الصوت (${voiceId}.json) غير موجود.`);
    }
    const parsed = JSON.parse(fs.readFileSync(stylePath, "utf-8"));
    const ttlFlat = parsed.style_ttl.data.flat(Infinity);
    const dpFlat = parsed.style_dp.data.flat(Infinity);

    const entry: RawVoiceStyleCache = {
      ttlData: Float32Array.from(ttlFlat),
      ttlDims: parsed.style_ttl.dims,
      dpData: Float32Array.from(dpFlat),
      dpDims: parsed.style_dp.dims
    };
    this.voiceStyleCache.set(voiceId, entry);
    return entry;
  }

  private getStyleTensors(
    ort: typeof Ort,
    primaryVoice: Supertonic3VoiceIdServer,
    mixVoice?: Supertonic3VoiceIdServer | null,
    mixRatio = 0
  ): { styleTtlTensor: Ort.Tensor; styleDpTensor: Ort.Tensor } {
    const primary = this.loadVoiceStyleRaw(primaryVoice);
    const w =
      mixVoice && mixVoice !== primaryVoice
        ? Math.max(0, Math.min(1, mixRatio))
        : 0;

    if (w <= 0.001 || !mixVoice) {
      return {
        styleTtlTensor: new ort.Tensor("float32", primary.ttlData, primary.ttlDims),
        styleDpTensor: new ort.Tensor("float32", primary.dpData, primary.dpDims)
      };
    }

    const secondary = this.loadVoiceStyleRaw(mixVoice);
    const ttlOut = new Float32Array(primary.ttlData.length);
    for (let i = 0; i < ttlOut.length; i++) {
      ttlOut[i] = primary.ttlData[i] * (1 - w) + secondary.ttlData[i] * w;
    }

    const dpOut = new Float32Array(primary.dpData.length);
    for (let i = 0; i < dpOut.length; i++) {
      dpOut[i] = primary.dpData[i] * (1 - w) + secondary.dpData[i] * w;
    }

    return {
      styleTtlTensor: new ort.Tensor("float32", ttlOut, primary.ttlDims),
      styleDpTensor: new ort.Tensor("float32", dpOut, primary.dpDims)
    };
  }

  private normalizeVoiceId(raw?: string): Supertonic3VoiceIdServer {
    const clean = (raw || "M3")
      .replace(/^supertonic3[:_]?/i, "")
      .trim()
      .toUpperCase();
    return (SUPERTONIC3_VOICE_IDS as readonly string[]).includes(clean)
      ? (clean as Supertonic3VoiceIdServer)
      : "M3";
  }

  public async warmUp(): Promise<{ success: boolean; durationMs?: number; error?: string }> {
    const t0 = Date.now();
    try {
      await this.synthesize({
        text: "Hello.",
        voice: "M3",
        langMode: "en",
        totalStep: 2,
        speed: 1.05
      });
      return { success: true, durationMs: Date.now() - t0 };
    } catch (err: any) {
      return { success: false, error: err?.message || String(err) };
    }
  }

  public synthesize(
    options: Supertonic3SynthesisOptions
  ): Promise<Supertonic3SynthesisResult> {
    const run = async () => this.runSynthesisInternal(options);
    const queued = this.synthesisQueue.then(run, run);
    this.synthesisQueue = queued.catch(() => {});
    return queued;
  }

  private async runSynthesisInternal(
    options: Supertonic3SynthesisOptions
  ): Promise<Supertonic3SynthesisResult> {
    const startMs = Date.now();
    await this.ensureLoaded();
    const ort = await this.getOrt();

    const voiceId = this.normalizeVoiceId(options.voice);
    const mixVoiceId =
      options.mixVoice && options.mixVoice.trim()
        ? this.normalizeVoiceId(options.mixVoice)
        : null;
    const mixRatio = Number.isFinite(options.mixRatio) ? Number(options.mixRatio) : 0;

    const totalStep = Math.max(2, Math.min(16, Math.round(Number(options.totalStep) || 10)));
    const speed = Math.max(0.7, Math.min(1.5, Number(options.speed) || 1.0));
    const silenceDuration = Math.max(
      0,
      Math.min(1.0, Number.isFinite(options.silenceDuration) ? Number(options.silenceDuration) : 0.2)
    );
    const normalizeText = options.normalizeText !== false;
    const enableExpressionTags = options.enableExpressionTags !== false;
    const seed =
      options.seed !== undefined && Number.isFinite(Number(options.seed))
        ? Number(options.seed)
        : undefined;
    const rng = seed !== undefined ? mulberry32(seed) : null;

    const { styleTtlTensor, styleDpTensor } = this.getStyleTensors(
      ort,
      voiceId,
      mixVoiceId,
      mixRatio
    );

    const sampleRate: number = this.cfgs?.ae?.sample_rate || 44100;
    const baseChunkSize: number = this.cfgs?.ae?.base_chunk_size || 512;
    const chunkCompressFactor: number = this.cfgs?.ttl?.chunk_compress_factor || 6;
    const ldim: number = this.cfgs?.ttl?.latent_dim ?? this.cfgs?.ae?.ldim ?? 24;
    const durationFactor = 1.0 / speed;

    const cleanedInput = sanitizeSupertonic3Body(options.text, {
      normalizeText,
      enableExpressionTags
    });
    const inputForSynth = cleanedInput || options.text.trim();

    const requestedLangMode = (options.langMode || "auto").toLowerCase().trim();
    const hintShort = (options.langHint || "").toLowerCase().split(/[-_]/)[0];
    const hasValidHint = (SUPERTONIC3_AVAILABLE_LANGS as readonly string[]).includes(hintShort);
    const globalNonLatinScript = detectNonLatinScript(inputForSynth);

    let resolvedGlobalLang: string | null = null;
    if (
      requestedLangMode !== "auto" &&
      (SUPERTONIC3_AVAILABLE_LANGS as readonly string[]).includes(requestedLangMode)
    ) {
      resolvedGlobalLang = requestedLangMode;
    } else if (hasValidHint) {
      // Trust explicit session langHint (e.g. "de") for Latin texts so short sentences never flip to en/nl,
      // while allowing non-Latin scripts (e.g. Arabic) to be detected automatically if different from hint.
      if (globalNonLatinScript && globalNonLatinScript !== hintShort) {
        resolvedGlobalLang = globalNonLatinScript;
      } else {
        resolvedGlobalLang = hintShort;
      }
    } else {
      resolvedGlobalLang = detectSupertonic3Language(inputForSynth);
    }

    const maxChunkLen =
      resolvedGlobalLang === "ko" || resolvedGlobalLang === "ja" ? 140 : 420;
    const chunks = chunkTextForSupertonic3(inputForSynth, maxChunkLen);
    if (chunks.length === 0) {
      throw new Error("لا يوجد نص صالح للنطق بعد تنظيف الرموز.");
    }
    const pcmChunks: Float32Array[] = [];
    let totalAudioDurationSec = 0;

    for (let idx = 0; idx < chunks.length; idx++) {
      const chunkRaw = chunks[idx];
      if (!chunkRaw.trim() || !/[\p{L}\p{N}]/u.test(chunkRaw)) continue;

      let chunkLang = resolvedGlobalLang;
      if (requestedLangMode === "auto") {
        // Only switch language per-chunk if the chunk uses a completely different non-Latin script;
        // never switch Latin languages mid-utterance (prevents jarring accent/prosody jumps).
        const chunkScript = detectNonLatinScript(chunkRaw);
        if (chunkScript && chunkScript !== chunkLang) {
          chunkLang = chunkScript;
        } else if (!chunkLang) {
          chunkLang = detectSupertonic3Language(chunkRaw);
        }
      }

      const processed = wrapSupertonic3Lang(chunkRaw, chunkLang, normalizeText);

      const { textIds, textMask } = this.unicodeProcessor!.encode([processed]);
      const seqLen = textIds[0].length;
      const textIdsBigInt = BigInt64Array.from(textIds[0].map((v) => BigInt(v)));
      const textIdsTensor = new ort.Tensor("int64", textIdsBigInt, [1, seqLen]);
      const textMaskTensor = new ort.Tensor(
        "float32",
        Float32Array.from(textMask[0][0]),
        [1, 1, seqLen]
      );

      // 1. Duration Predictor
      const dpResult = await this.dpSession!.run({
        text_ids: textIdsTensor,
        style_dp: styleDpTensor,
        text_mask: textMaskTensor
      });
      const rawDur = Number(dpResult.duration.data[0]) || 0.5;
      const adjDur = Math.max(0.15, rawDur * durationFactor);
      totalAudioDurationSec += adjDur;

      // 2. Text Encoder
      const textEncResult = await this.textEncSession!.run({
        text_ids: textIdsTensor,
        style_ttl: styleTtlTensor,
        text_mask: textMaskTensor
      });
      const textEmbTensor = textEncResult.text_emb;

      // 3. Latent Noise & Mask
      const wavLen = Math.max(1, Math.floor(adjDur * sampleRate));
      const chunkSize = baseChunkSize * chunkCompressFactor;
      const latentLen = Math.max(1, Math.floor((wavLen + chunkSize - 1) / chunkSize));
      const latentDim = ldim * chunkCompressFactor;

      const latentMaskArr = new Float32Array(latentLen).fill(1.0);
      const latentMaskTensor = new ort.Tensor("float32", latentMaskArr, [1, 1, latentLen]);

      const latentBuffer = new Float32Array(latentDim * latentLen);
      for (let i = 0; i < latentBuffer.length; i++) {
        const u1 = Math.max(1e-12, rng ? rng() : Math.random());
        const u2 = rng ? rng() : Math.random();
        latentBuffer[i] = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
      }

      // 4. Flow-Matching Denoising Loop
      const totalStepTensor = new ort.Tensor(
        "float32",
        new Float32Array([totalStep]),
        [1]
      );

      for (let step = 0; step < totalStep; step++) {
        const noisyLatentTensor = new ort.Tensor("float32", latentBuffer, [
          1,
          latentDim,
          latentLen
        ]);
        const currentStepTensor = new ort.Tensor(
          "float32",
          new Float32Array([step]),
          [1]
        );
        const vecRes = await this.vectorEstSession!.run({
          noisy_latent: noisyLatentTensor,
          text_emb: textEmbTensor,
          style_ttl: styleTtlTensor,
          text_mask: textMaskTensor,
          latent_mask: latentMaskTensor,
          total_step: totalStepTensor,
          current_step: currentStepTensor
        });
        latentBuffer.set(vecRes.denoised_latent.data as Float32Array);
      }

      // 5. Vocoder
      const vocoderResult = await this.vocoderSession!.run({
        latent: new ort.Tensor("float32", latentBuffer, [1, latentDim, latentLen])
      });
      const wavRaw = vocoderResult.wav_tts.data as Float32Array;
      const sliceLen = Math.min(wavRaw.length, wavLen);
      const chunkWav =
        chunks.length > 1
          ? applyChunkEdgeFade(wavRaw.slice(0, sliceLen), sampleRate, 8)
          : wavRaw.slice(0, sliceLen);
      pcmChunks.push(chunkWav);

      if (idx < chunks.length - 1 && silenceDuration > 0) {
        const silSamples = Math.floor(silenceDuration * sampleRate);
        if (silSamples > 0) {
          pcmChunks.push(new Float32Array(silSamples));
        }
      }
    }

    let totalLen = 0;
    for (const c of pcmChunks) totalLen += c.length;
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const c of pcmChunks) {
      merged.set(c, offset);
      offset += c.length;
    }

    const buffer = writeWavBuffer(merged, sampleRate);
    this.lastUsedAt = Date.now();
    this.lastSynthesisMs = Date.now() - startMs;
    this.resetIdleTimer();

    return {
      buffer,
      sampleRate,
      audioDurationSec: totalAudioDurationSec,
      processingTimeMs: this.lastSynthesisMs,
      detectedLang: resolvedGlobalLang || "auto",
      voiceId
    };
  }
}

export const supertonic3Manager = new Supertonic3Manager();
