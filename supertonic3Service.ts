import fs from "fs";
import path from "path";
import * as ort from "onnxruntime-node";

const HF_BASE_URL = "https://huggingface.co/Supertone/supertonic-3/resolve/main";
const MODELS_DIR = path.join(process.cwd(), "supertonic3_models");
const ENGINE_CONFIG_PATH = path.join(process.cwd(), "supertonic3_engine_config.json");

const AVAILABLE_LANGS = [
  "en", "ko", "ja", "ar", "bg", "cs", "da", "de", "el", "es",
  "et", "fi", "fr", "hi", "hr", "hu", "id", "it", "lt", "lv",
  "nl", "pl", "pt", "ro", "ru", "sk", "sl", "sv", "tr", "uk",
  "vi", "na"
] as const;

const VOICE_IDS = ["F1", "F2", "F3", "F4", "F5", "M1", "M2", "M3", "M4", "M5"] as const;

interface SupertonicFileSpec {
  relPath: string;
  expectedBytes: number;
}

const REQUIRED_FILES: SupertonicFileSpec[] = [
  { relPath: "onnx/tts.json", expectedBytes: 8253 },
  { relPath: "onnx/unicode_indexer.json", expectedBytes: 277676 },
  { relPath: "onnx/duration_predictor.onnx", expectedBytes: 3700147 },
  { relPath: "onnx/text_encoder.onnx", expectedBytes: 36416150 },
  { relPath: "onnx/vocoder.onnx", expectedBytes: 101424195 },
  { relPath: "onnx/vector_estimator.onnx", expectedBytes: 256534781 },
  { relPath: "voice_styles/F1.json", expectedBytes: 292046 },
  { relPath: "voice_styles/F2.json", expectedBytes: 292423 },
  { relPath: "voice_styles/F3.json", expectedBytes: 290794 },
  { relPath: "voice_styles/F4.json", expectedBytes: 291808 },
  { relPath: "voice_styles/F5.json", expectedBytes: 291479 },
  { relPath: "voice_styles/M1.json", expectedBytes: 291748 },
  { relPath: "voice_styles/M2.json", expectedBytes: 292055 },
  { relPath: "voice_styles/M3.json", expectedBytes: 290198 },
  { relPath: "voice_styles/M4.json", expectedBytes: 291522 },
  { relPath: "voice_styles/M5.json", expectedBytes: 291469 }
];

const EXPECTED_TOTAL_BYTES = REQUIRED_FILES.reduce((acc, f) => acc + f.expectedBytes, 0);

export type Supertonic3EngineMode = "idle_120s" | "always_ready";

export interface Supertonic3DownloadProgress {
  status: "idle" | "downloading" | "completed" | "error";
  percent: number;
  currentFile: string;
  currentFileIndex: number;
  totalFiles: number;
  loadedMb: string;
  totalMb: string;
  error?: string;
}

export interface Supertonic3SynthesizeParams {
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

export interface Supertonic3SynthesizeResult {
  buffer: Buffer;
  audioDurationSec: number;
  processingTimeMs: number;
  detectedLang: string;
}

interface ParsedStyleData {
  ttlData: Float32Array;
  ttlDims: [number, number, number];
  dpData: Float32Array;
  dpDims: [number, number, number];
}

interface TtsConfig {
  ae: {
    sample_rate: number;
    base_chunk_size: number;
  };
  ttl: {
    chunk_compress_factor: number;
    latent_dim: number;
  };
}

function createMulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeVoiceId(voice?: string): string {
  const cleaned = (voice || "M3").replace(/^supertonic3[:_]?/i, "").trim().toUpperCase();
  return (VOICE_IDS as readonly string[]).includes(cleaned) ? cleaned : "M3";
}

function detectLanguageFromText(text: string, langHint?: string): string {
  const sample = text.trim();
  if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(sample)) return "ar";
  if (/[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/.test(sample)) return "ko";
  if (/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF]/.test(sample)) return "ja";
  if (/[\u0900-\u097F]/.test(sample)) return "hi";
  if (/[\u0370-\u03FF]/.test(sample)) return "el";
  if (/[\u0400-\u04FF]/.test(sample)) {
    if (/[єіїґЄІЇҐ]/.test(sample)) return "uk";
    if (/\b(и|на|за|от|се|ще|съм|като|да)\b/i.test(sample) && /ъ/i.test(sample)) return "bg";
    return "ru";
  }

  const normalizedHint = (langHint || "").trim().toLowerCase().split(/[-_]/)[0];
  if (normalizedHint && normalizedHint !== "auto" && (AVAILABLE_LANGS as readonly string[]).includes(normalizedHint)) {
    return normalizedHint;
  }

  if (/[äöüßÄÖÜ]/.test(sample) || /\b(ich|und|der|die|das|ist|nicht|ein|eine|mit|für|auf|zu|wir|sie)\b/i.test(sample)) {
    return "de";
  }
  if (/[àâçéèêëîïôûùüÿœæ]/i.test(sample) && /\b(je|tu|il|nous|vous|est|le|la|les|un|une|des|pour|avec)\b/i.test(sample)) {
    return "fr";
  }
  if (/[¿¡ñáéíóúü]/i.test(sample) && /\b(el|la|los|las|un|una|es|por|para|con|que|hola|gracias)\b/i.test(sample)) {
    return "es";
  }
  if (/[ğüşöçıİĞÜŞÖÇ]/.test(sample)) return "tr";
  if (/[ăîâșțĂÎÂȘȚ]/.test(sample)) return "ro";
  if (/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(sample)) return "pl";
  if (/[ěščřžýáíéúůďťňĚŠČŘŽÝÁÍÉÚŮĎŤŇ]/.test(sample)) return "cs";
  if (/[ãõçáéíóú]/i.test(sample) && /\b(não|são|com|para|uma|você|obrigado)\b/i.test(sample)) return "pt";

  return "en";
}

function resolveLanguage(text: string, langMode?: string, langHint?: string): string {
  const mode = (langMode || "").trim().toLowerCase().split(/[-_]/)[0];
  if (mode && mode !== "auto" && (AVAILABLE_LANGS as readonly string[]).includes(mode)) {
    return mode;
  }
  const detected = detectLanguageFromText(text, langHint);
  return (AVAILABLE_LANGS as readonly string[]).includes(detected) ? detected : "en";
}

function preprocessText(
  rawText: string,
  lang: string,
  normalizeText: boolean,
  enableExpressionTags: boolean
): string {
  let text = rawText.normalize("NFKD");

  if (!enableExpressionTags) {
    text = text.replace(/<\s*(laugh|breath|sigh)\s*>/gi, " ");
  }

  // Strip emojis
  const emojiPattern =
    /[\u{1F600}-\u{1F64F}\u{1F300}-\u{1F5FF}\u{1F680}-\u{1F6FF}\u{1F700}-\u{1F77F}\u{1F780}-\u{1F7FF}\u{1F800}-\u{1F8FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]+/gu;
  text = text.replace(emojiPattern, "");

  if (normalizeText) {
    const replacements: Record<string, string> = {
      "–": "-",
      "‑": "-",
      "—": "-",
      "_": " ",
      "\u201C": '"',
      "\u201D": '"',
      "\u2018": "'",
      "\u2019": "'",
      "´": "'",
      "`": "'",
      "[": " ",
      "]": " ",
      "|": " ",
      "/": " ",
      "#": " ",
      "→": " ",
      "←": " "
    };
    for (const [k, v] of Object.entries(replacements)) {
      text = text.replaceAll(k, v);
    }

    text = text.replace(/[♥☆♡©\\]/g, "");

    const exprReplacements: Record<string, string> = {
      "@": " at ",
      "e.g.,": "for example, ",
      "i.e.,": "that is, "
    };
    for (const [k, v] of Object.entries(exprReplacements)) {
      text = text.replaceAll(k, v);
    }

    text = text
      .replace(/ ,/g, ",")
      .replace(/ \./g, ".")
      .replace(/ !/g, "!")
      .replace(/ \?/g, "?")
      .replace(/ ;/g, ";")
      .replace(/ :/g, ":")
      .replace(/ '/g, "'");

    while (text.includes('""')) text = text.replace('""', '"');
    while (text.includes("''")) text = text.replace("''", "'");
    while (text.includes("``")) text = text.replace("``", "`");
  }

  text = text.replace(/\s+/g, " ").trim();
  if (!text) text = ".";
  if (!/[.!?;:,'"')\]}…。」』】〉》›»]$/.test(text)) {
    text += ".";
  }

  return `<${lang}>${text}</${lang}>`;
}

function chunkText(text: string, maxLen = 300): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const paragraphs = trimmed.split(/\n\s*\n+/).filter((p) => p.trim());
  const chunks: string[] = [];

  for (const rawParagraph of paragraphs) {
    const paragraph = rawParagraph.trim();
    if (!paragraph) continue;

    const sentences = paragraph.split(
      /(?<!Mr\.|Mrs\.|Ms\.|Dr\.|Prof\.|Sr\.|Jr\.|Ph\.D\.|etc\.|e\.g\.|i\.e\.|vs\.|Inc\.|Ltd\.|Co\.|Corp\.|St\.|Ave\.|Blvd\.)(?<!\b[A-Z]\.)(?<=[.!?؟])\s+/
    );

    let currentChunk = "";
    for (const sentence of sentences) {
      if (currentChunk && currentChunk.length + sentence.length + 1 <= maxLen) {
        currentChunk = `${currentChunk} ${sentence}`;
      } else if (!currentChunk && sentence.length <= maxLen) {
        currentChunk = sentence;
      } else {
        if (currentChunk) {
          chunks.push(currentChunk.trim());
          currentChunk = "";
        }
        if (sentence.length <= maxLen) {
          currentChunk = sentence;
        } else {
          const words = sentence.split(/\s+/);
          let wordBuf = "";
          for (const w of words) {
            if (wordBuf && wordBuf.length + w.length + 1 > maxLen) {
              chunks.push(wordBuf.trim());
              wordBuf = w;
            } else {
              wordBuf = wordBuf ? `${wordBuf} ${w}` : w;
            }
          }
          if (wordBuf) currentChunk = wordBuf;
        }
      }
    }

    if (currentChunk.trim()) {
      chunks.push(currentChunk.trim());
    }
  }

  return chunks.length > 0 ? chunks : [trimmed];
}

function encodeWavPcm16(audioSamples: number[], sampleRate: number): Buffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = audioSamples.length * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < audioSamples.length; i++) {
    const s = Math.max(-1, Math.min(1, audioSamples[i]));
    buffer.writeInt16LE(Math.floor(s * 32767), 44 + i * 2);
  }

  return buffer;
}

class Supertonic3Service {
  private dpOrt: ort.InferenceSession | null = null;
  private textEncOrt: ort.InferenceSession | null = null;
  private vectorEstOrt: ort.InferenceSession | null = null;
  private vocoderOrt: ort.InferenceSession | null = null;
  private cfgs: TtsConfig | null = null;
  private indexer: number[] | null = null;
  private styleCache = new Map<string, ParsedStyleData>();

  private isLoading = false;
  private loadPromise: Promise<void> | null = null;
  private downloadPromise: Promise<void> | null = null;

  private mode: Supertonic3EngineMode = "idle_120s";
  private idleTimeoutSeconds = 120;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private idleExpiresAt: number | null = null;
  private lastSynthesisMs: number | null = null;

  private downloadProgress: Supertonic3DownloadProgress = {
    status: "idle",
    percent: 0,
    currentFile: "",
    currentFileIndex: 0,
    totalFiles: REQUIRED_FILES.length,
    loadedMb: "0.0",
    totalMb: (EXPECTED_TOTAL_BYTES / (1024 * 1024)).toFixed(1)
  };

  constructor() {
    this.loadSavedEngineConfig();
  }

  private loadSavedEngineConfig() {
    try {
      if (fs.existsSync(ENGINE_CONFIG_PATH)) {
        const raw = JSON.parse(fs.readFileSync(ENGINE_CONFIG_PATH, "utf-8"));
        if (raw?.mode === "always_ready" || raw?.mode === "idle_120s") {
          this.mode = raw.mode;
        }
        if (Number.isFinite(Number(raw?.idleTimeoutSeconds)) && Number(raw.idleTimeoutSeconds) >= 15) {
          this.idleTimeoutSeconds = Math.round(Number(raw.idleTimeoutSeconds));
        }
      }
    } catch {
      // ignore invalid config
    }
  }

  private saveEngineConfig() {
    try {
      fs.writeFileSync(
        ENGINE_CONFIG_PATH,
        JSON.stringify({ mode: this.mode, idleTimeoutSeconds: this.idleTimeoutSeconds }, null, 2)
      );
    } catch {
      // ignore write error
    }
  }

  private clearIdleTimer() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.idleExpiresAt = null;
  }

  private scheduleIdleUnload() {
    this.clearIdleTimer();
    if (this.mode !== "idle_120s" || !this.isLoaded()) return;
    const ms = Math.max(15, this.idleTimeoutSeconds) * 1000;
    this.idleExpiresAt = Date.now() + ms;
    this.idleTimer = setTimeout(() => {
      void this.flush();
    }, ms);
    if (typeof this.idleTimer.unref === "function") {
      this.idleTimer.unref();
    }
  }

  private isLoaded(): boolean {
    return Boolean(
      this.dpOrt &&
        this.textEncOrt &&
        this.vectorEstOrt &&
        this.vocoderOrt &&
        this.cfgs &&
        this.indexer
    );
  }

  public getInstalledSummary() {
    let installedCount = 0;
    let totalBytes = 0;
    const missingFiles: string[] = [];

    for (const spec of REQUIRED_FILES) {
      const fullPath = path.join(MODELS_DIR, spec.relPath);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && stat.size > 0) {
          installedCount += 1;
          totalBytes += stat.size;
        } else {
          missingFiles.push(spec.relPath);
        }
      } catch {
        missingFiles.push(spec.relPath);
      }
    }

    const loaded = this.isLoaded();
    const idleRemainingSeconds =
      loaded && this.mode === "idle_120s" && this.idleExpiresAt
        ? Math.max(0, Math.ceil((this.idleExpiresAt - Date.now()) / 1000))
        : null;

    return {
      version: "Supertone/supertonic-3",
      isInstalled: missingFiles.length === 0,
      installedFilesCount: installedCount,
      totalFilesCount: REQUIRED_FILES.length,
      totalDiskMb: (totalBytes / (1024 * 1024)).toFixed(1),
      expectedTotalMb: (EXPECTED_TOTAL_BYTES / (1024 * 1024)).toFixed(1),
      missingFiles,
      downloadProgress: { ...this.downloadProgress },
      engineStatus: {
        isLoaded: loaded,
        isLoading: this.isLoading,
        mode: this.mode,
        idleTimeoutSeconds: this.idleTimeoutSeconds,
        idleRemainingSeconds,
        lastSynthesisMs: this.lastSynthesisMs,
        sampleRate: this.cfgs?.ae?.sample_rate || 44100
      }
    };
  }

  public setMode(mode: Supertonic3EngineMode, idleTimeoutSeconds?: number) {
    this.mode = mode;
    if (idleTimeoutSeconds !== undefined && Number.isFinite(Number(idleTimeoutSeconds))) {
      this.idleTimeoutSeconds = Math.max(15, Math.min(3600, Math.round(Number(idleTimeoutSeconds))));
    }
    this.saveEngineConfig();
    if (mode === "always_ready") {
      this.clearIdleTimer();
    } else if (this.isLoaded()) {
      this.scheduleIdleUnload();
    }
  }

  public async downloadModels(force = false): Promise<void> {
    if (this.downloadPromise) {
      return this.downloadPromise;
    }

    this.downloadPromise = (async () => {
      try {
        if (force) {
          await this.flush();
        }
        fs.mkdirSync(MODELS_DIR, { recursive: true });

        let totalExpected = 0;
        let completedExistingBytes = 0;
        for (const spec of REQUIRED_FILES) {
          totalExpected += spec.expectedBytes;
          const target = path.join(MODELS_DIR, spec.relPath);
          if (!force && fs.existsSync(target) && fs.statSync(target).size > 0) {
            completedExistingBytes += fs.statSync(target).size;
          }
        }

        const totalMbStr = (totalExpected / (1024 * 1024)).toFixed(1);
        let downloadedCumulative = completedExistingBytes;

        this.downloadProgress = {
          status: "downloading",
          percent: Math.min(99, Math.round((downloadedCumulative / totalExpected) * 100)),
          currentFile: "",
          currentFileIndex: 0,
          totalFiles: REQUIRED_FILES.length,
          loadedMb: (downloadedCumulative / (1024 * 1024)).toFixed(1),
          totalMb: totalMbStr
        };

        for (let i = 0; i < REQUIRED_FILES.length; i++) {
          const spec = REQUIRED_FILES[i];
          const destPath = path.join(MODELS_DIR, spec.relPath);
          fs.mkdirSync(path.dirname(destPath), { recursive: true });

          if (!force && fs.existsSync(destPath)) {
            const st = fs.statSync(destPath);
            if (st.isFile() && st.size >= Math.floor(spec.expectedBytes * 0.95)) {
              this.downloadProgress = {
                ...this.downloadProgress,
                currentFile: spec.relPath,
                currentFileIndex: i + 1,
                percent: Math.min(99, Math.round((downloadedCumulative / totalExpected) * 100)),
                loadedMb: (downloadedCumulative / (1024 * 1024)).toFixed(1)
              };
              continue;
            }
          }

          this.downloadProgress = {
            ...this.downloadProgress,
            currentFile: spec.relPath,
            currentFileIndex: i + 1
          };

          const url = `${HF_BASE_URL}/${spec.relPath}`;
          const res = await fetch(url, { redirect: "follow" });
          if (!res.ok || !res.body) {
            throw new Error(`HTTP ${res.status} downloading ${spec.relPath}`);
          }

          const tmpPath = `${destPath}.tmp`;
          const writeStream = fs.createWriteStream(tmpPath);
          const reader = res.body.getReader();

          try {
            let fileBytes = 0;
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                fileBytes += value.byteLength;
                downloadedCumulative += value.byteLength;
                if (!writeStream.write(value)) {
                  await new Promise<void>((resolve) => writeStream.once("drain", resolve));
                }
                this.downloadProgress = {
                  ...this.downloadProgress,
                  currentFile: spec.relPath,
                  currentFileIndex: i + 1,
                  percent: Math.min(99, Math.round((downloadedCumulative / totalExpected) * 100)),
                  loadedMb: (downloadedCumulative / (1024 * 1024)).toFixed(1)
                };
              }
            }
            await new Promise<void>((resolve, reject) => {
              writeStream.end(() => resolve());
              writeStream.on("error", reject);
            });
            if (fileBytes === 0) {
              throw new Error(`Downloaded empty file for ${spec.relPath}`);
            }
            fs.renameSync(tmpPath, destPath);
          } catch (streamErr) {
            writeStream.destroy();
            if (fs.existsSync(tmpPath)) {
              try {
                fs.unlinkSync(tmpPath);
              } catch {}
            }
            throw streamErr;
          }
        }

        this.downloadProgress = {
          status: "completed",
          percent: 100,
          currentFile: REQUIRED_FILES[REQUIRED_FILES.length - 1].relPath,
          currentFileIndex: REQUIRED_FILES.length,
          totalFiles: REQUIRED_FILES.length,
          loadedMb: totalMbStr,
          totalMb: totalMbStr
        };
      } catch (err: any) {
        this.downloadProgress = {
          ...this.downloadProgress,
          status: "error",
          error: err?.message || String(err)
        };
      } finally {
        this.downloadPromise = null;
      }
    })();

    return this.downloadPromise;
  }

  public async deleteModels(): Promise<void> {
    await this.flush();
    if (fs.existsSync(MODELS_DIR)) {
      fs.rmSync(MODELS_DIR, { recursive: true, force: true });
    }
    this.downloadProgress = {
      status: "idle",
      percent: 0,
      currentFile: "",
      currentFileIndex: 0,
      totalFiles: REQUIRED_FILES.length,
      loadedMb: "0.0",
      totalMb: (EXPECTED_TOTAL_BYTES / (1024 * 1024)).toFixed(1)
    };
  }

  private async ensureLoaded(): Promise<void> {
    if (this.isLoaded()) {
      this.scheduleIdleUnload();
      return;
    }
    if (this.loadPromise) {
      await this.loadPromise;
      return;
    }

    const summary = this.getInstalledSummary();
    if (!summary.isInstalled) {
      throw new Error(`حزمة Supertonic 3 غير مكتملة (${summary.missingFiles.length} ملفات مفقودة)`);
    }

    this.isLoading = true;
    this.loadPromise = (async () => {
      try {
        const onnxDir = path.join(MODELS_DIR, "onnx");
        const cfgRaw = JSON.parse(fs.readFileSync(path.join(onnxDir, "tts.json"), "utf-8"));
        const indexerRaw = JSON.parse(fs.readFileSync(path.join(onnxDir, "unicode_indexer.json"), "utf-8"));

        const [dpOrt, textEncOrt, vectorEstOrt, vocoderOrt] = await Promise.all([
          ort.InferenceSession.create(path.join(onnxDir, "duration_predictor.onnx")),
          ort.InferenceSession.create(path.join(onnxDir, "text_encoder.onnx")),
          ort.InferenceSession.create(path.join(onnxDir, "vector_estimator.onnx")),
          ort.InferenceSession.create(path.join(onnxDir, "vocoder.onnx"))
        ]);

        this.cfgs = cfgRaw;
        this.indexer = indexerRaw;
        this.dpOrt = dpOrt;
        this.textEncOrt = textEncOrt;
        this.vectorEstOrt = vectorEstOrt;
        this.vocoderOrt = vocoderOrt;
        this.scheduleIdleUnload();
      } finally {
        this.isLoading = false;
        this.loadPromise = null;
      }
    })();

    await this.loadPromise;
  }

  public async warmUp(): Promise<{ success: boolean; durationMs?: number; error?: string; message?: string }> {
    const start = Date.now();
    try {
      await this.ensureLoaded();
      const durationMs = Date.now() - start;
      return {
        success: true,
        durationMs,
        message: `تم تحميل جلسات Supertonic 3 بنجاح خلال ${durationMs}ms`
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "تعذرت تهيئة جلسات Supertonic 3"
      };
    }
  }

  public async flush(): Promise<void> {
    this.clearIdleTimer();
    const sessions = [this.dpOrt, this.textEncOrt, this.vectorEstOrt, this.vocoderOrt];
    this.dpOrt = null;
    this.textEncOrt = null;
    this.vectorEstOrt = null;
    this.vocoderOrt = null;
    this.cfgs = null;
    this.indexer = null;
    this.styleCache.clear();

    for (const s of sessions) {
      if (s && typeof (s as any).release === "function") {
        try {
          await (s as any).release();
        } catch {
          // ignore release errors
        }
      }
    }
  }

  private getParsedStyle(voiceId: string): ParsedStyleData {
    const id = normalizeVoiceId(voiceId);
    const cached = this.styleCache.get(id);
    if (cached) return cached;

    const stylePath = path.join(MODELS_DIR, "voice_styles", `${id}.json`);
    if (!fs.existsSync(stylePath)) {
      throw new Error(`ملف صوت ${id}.json غير موجود`);
    }
    const raw = JSON.parse(fs.readFileSync(stylePath, "utf-8"));
    const ttlDims = raw.style_ttl.dims as [number, number, number];
    const dpDims = raw.style_dp.dims as [number, number, number];
    const ttlFlat = Float32Array.from((raw.style_ttl.data as number[][][]).flat(Infinity) as number[]);
    const dpFlat = Float32Array.from((raw.style_dp.data as number[][][]).flat(Infinity) as number[]);

    const parsed: ParsedStyleData = {
      ttlData: ttlFlat,
      ttlDims,
      dpData: dpFlat,
      dpDims
    };
    this.styleCache.set(id, parsed);
    return parsed;
  }

  private buildStyleTensors(voiceId: string, mixVoice?: string, mixRatio = 0): { ttl: ort.Tensor; dp: ort.Tensor } {
    const primary = this.getParsedStyle(voiceId);
    const ratio = Math.max(0, Math.min(1, Number(mixRatio) || 0));

    if (!mixVoice || ratio <= 0) {
      return {
        ttl: new ort.Tensor("float32", primary.ttlData, primary.ttlDims),
        dp: new ort.Tensor("float32", primary.dpData, primary.dpDims)
      };
    }

    const mixId = normalizeVoiceId(mixVoice);
    if (mixId === normalizeVoiceId(voiceId)) {
      return {
        ttl: new ort.Tensor("float32", primary.ttlData, primary.ttlDims),
        dp: new ort.Tensor("float32", primary.dpData, primary.dpDims)
      };
    }

    const secondary = this.getParsedStyle(mixId);
    const inv = 1 - ratio;

    const blendedTtl = new Float32Array(primary.ttlData.length);
    for (let i = 0; i < blendedTtl.length; i++) {
      blendedTtl[i] = primary.ttlData[i] * inv + secondary.ttlData[i] * ratio;
    }

    const blendedDp = new Float32Array(primary.dpData.length);
    for (let i = 0; i < blendedDp.length; i++) {
      blendedDp[i] = primary.dpData[i] * inv + secondary.dpData[i] * ratio;
    }

    return {
      ttl: new ort.Tensor("float32", blendedTtl, primary.ttlDims),
      dp: new ort.Tensor("float32", blendedDp, primary.dpDims)
    };
  }

  private buildTextTensors(chunk: string, lang: string, normalizeText: boolean, enableExpressionTags: boolean) {
    if (!this.indexer) {
      throw new Error("Unicode indexer not loaded");
    }
    const processed = preprocessText(chunk, lang, normalizeText, enableExpressionTags);
    const len = processed.length;
    const ids = new BigInt64Array(len);
    const mask = new Float32Array(len);
    const fallbackSpace = typeof this.indexer[32] === "number" && this.indexer[32] >= 0 ? this.indexer[32] : 0;

    for (let i = 0; i < len; i++) {
      const code = processed.charCodeAt(i);
      const mapped = this.indexer[code];
      ids[i] = BigInt(typeof mapped === "number" && mapped >= 0 ? mapped : fallbackSpace);
      mask[i] = 1.0;
    }

    return {
      textIdsTensor: new ort.Tensor("int64", ids, [1, len]),
      textMaskTensor: new ort.Tensor("float32", mask, [1, 1, len])
    };
  }

  private sampleNoisyLatent(durationSec: number, rand: () => number) {
    if (!this.cfgs) throw new Error("TTS config not loaded");
    const sampleRate = this.cfgs.ae.sample_rate;
    const baseChunkSize = this.cfgs.ae.base_chunk_size;
    const compressFactor = this.cfgs.ttl.chunk_compress_factor;
    const ldim = this.cfgs.ttl.latent_dim;

    const wavLen = Math.max(1, Math.floor(durationSec * sampleRate));
    const chunkSize = baseChunkSize * compressFactor;
    const latentLen = Math.max(1, Math.floor((wavLen + chunkSize - 1) / chunkSize));
    const latentDim = ldim * compressFactor;

    const latentMaskData = new Float32Array(latentLen);
    latentMaskData.fill(1.0);

    const noisyLatentData = new Float32Array(latentDim * latentLen);
    const eps = 1e-10;
    for (let i = 0; i < noisyLatentData.length; i++) {
      const u1 = Math.max(eps, rand());
      const u2 = rand();
      noisyLatentData[i] = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    }

    return {
      noisyLatentData,
      latentShape: [1, latentDim, latentLen] as [number, number, number],
      latentMaskTensor: new ort.Tensor("float32", latentMaskData, [1, 1, latentLen])
    };
  }

  public async synthesize(params: Supertonic3SynthesizeParams): Promise<Supertonic3SynthesizeResult> {
    const startMs = Date.now();
    await this.ensureLoaded();

    const cfgs = this.cfgs!;
    const dpOrt = this.dpOrt!;
    const textEncOrt = this.textEncOrt!;
    const vectorEstOrt = this.vectorEstOrt!;
    const vocoderOrt = this.vocoderOrt!;

    const rawText = (params.text || "").trim();
    if (!rawText) {
      throw new Error("النص المطلوب نطقه فارغ");
    }

    const totalStep = Math.max(2, Math.min(16, Math.round(Number(params.totalStep) || 8)));
    const speed = Math.max(0.7, Math.min(1.5, Number(params.speed) || 1.05));
    const silenceDuration = Math.max(0, Math.min(1.0, Number(params.silenceDuration ?? 0.3)));
    const normalizeText = params.normalizeText !== false;
    const enableExpressionTags = params.enableExpressionTags !== false;
    const detectedLang = resolveLanguage(rawText, params.langMode, params.langHint);

    const style = this.buildStyleTensors(params.voice || "M3", params.mixVoice, params.mixRatio || 0);
    const rand =
      params.seed !== undefined && Number.isFinite(Number(params.seed))
        ? createMulberry32(Number(params.seed))
        : Math.random;

    const maxLen = detectedLang === "ko" || detectedLang === "ja" ? 120 : 300;
    const chunks = chunkText(rawText, maxLen);

    const sampleRate = cfgs.ae.sample_rate || 44100;
    const wavOut: number[] = [];
    let totalDurationSec = 0;

    const totalStepTensor = new ort.Tensor("float32", Float32Array.from([totalStep]), [1]);

    for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
      const chunk = chunks[cIdx];
      const { textIdsTensor, textMaskTensor } = this.buildTextTensors(
        chunk,
        detectedLang,
        normalizeText,
        enableExpressionTags
      );

      const dpResult = await dpOrt.run({
        text_ids: textIdsTensor,
        style_dp: style.dp,
        text_mask: textMaskTensor
      });
      const rawDur = Number(dpResult.duration.data[0]) || 0.5;
      const chunkDurationSec = Math.max(0.08, rawDur / speed);

      const textEncResult = await textEncOrt.run({
        text_ids: textIdsTensor,
        style_ttl: style.ttl,
        text_mask: textMaskTensor
      });
      const textEmbTensor = textEncResult.text_emb;

      let { noisyLatentData, latentShape, latentMaskTensor } = this.sampleNoisyLatent(chunkDurationSec, rand);

      for (let step = 0; step < totalStep; step++) {
        const vectorEstResult = await vectorEstOrt.run({
          noisy_latent: new ort.Tensor("float32", noisyLatentData, latentShape),
          text_emb: textEmbTensor,
          style_ttl: style.ttl,
          text_mask: textMaskTensor,
          latent_mask: latentMaskTensor,
          total_step: totalStepTensor,
          current_step: new ort.Tensor("float32", Float32Array.from([step]), [1])
        });
        noisyLatentData = Float32Array.from(vectorEstResult.denoised_latent.data as Float32Array);
      }

      const vocoderResult = await vocoderOrt.run({
        latent: new ort.Tensor("float32", noisyLatentData, latentShape)
      });
      const wavData = vocoderResult.wav_tts.data as Float32Array;

      if (cIdx > 0 && silenceDuration > 0) {
        const silenceSamples = Math.floor(silenceDuration * sampleRate);
        for (let s = 0; s < silenceSamples; s++) {
          wavOut.push(0);
        }
        totalDurationSec += silenceDuration;
      }

      for (let i = 0; i < wavData.length; i++) {
        wavOut.push(wavData[i]);
      }
      totalDurationSec += chunkDurationSec;
    }

    const buffer = encodeWavPcm16(wavOut, sampleRate);
    const processingTimeMs = Date.now() - startMs;
    this.lastSynthesisMs = processingTimeMs;
    this.scheduleIdleUnload();

    return {
      buffer,
      audioDurationSec: totalDurationSec,
      processingTimeMs,
      detectedLang
    };
  }
}

export const supertonic3Manager = new Supertonic3Service();
