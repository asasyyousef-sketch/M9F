import express from "express";
import multer from "multer";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
const MIN_DURATION_SEC = 0.25;
const MAX_DURATION_SEC = 35.0;
const RATE_WINDOW_SHORT_MS = 60 * 1000;
const RATE_MAX_SHORT = 12;
const RATE_WINDOW_LONG_MS = 15 * 60 * 1000;
const RATE_MAX_LONG = 60;

const MIME_TO_EXT: Record<string, string> = {
  "audio/webm": ".webm",
  "audio/webm;codecs=opus": ".webm",
  "video/webm": ".webm",
  "audio/mp4": ".m4a",
  "audio/mp4;codecs=mp4a.40.2": ".m4a",
  "video/mp4": ".mp4",
  "audio/aac": ".aac",
  "audio/x-m4a": ".m4a",
  "audio/m4a": ".m4a",
  "audio/ogg": ".ogg",
  "audio/ogg;codecs=opus": ".ogg",
  "audio/opus": ".opus",
  "audio/wav": ".wav",
  "audio/wave": ".wav",
  "audio/x-wav": ".wav",
  "audio/mpeg": ".mp3",
  "audio/mp3": ".mp3",
};

const userRateBuckets = new Map<string, number[]>();
const activeUserRequests = new Set<string>();

function checkAndRecordUserRateLimit(userId: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const prev = userRateBuckets.get(userId) || [];
  const valid = prev.filter((ts) => now - ts < RATE_WINDOW_LONG_MS);

  const recentMinuteCount = valid.filter((ts) => now - ts < RATE_WINDOW_SHORT_MS).length;
  if (recentMinuteCount >= RATE_MAX_SHORT) {
    const oldestShort = valid.filter((ts) => now - ts < RATE_WINDOW_SHORT_MS)[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((RATE_WINDOW_SHORT_MS - (now - oldestShort)) / 1000));
    userRateBuckets.set(userId, valid);
    return { allowed: false, retryAfterSec };
  }

  if (valid.length >= RATE_MAX_LONG) {
    const oldestLong = valid[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((RATE_WINDOW_LONG_MS - (now - oldestLong)) / 1000));
    userRateBuckets.set(userId, valid);
    return { allowed: false, retryAfterSec };
  }

  valid.push(now);
  userRateBuckets.set(userId, valid);
  return { allowed: true, retryAfterSec: 0 };
}

function getSafeExtension(mimetype: string, originalname?: string): string {
  const normalizedMime = (mimetype || "").toLowerCase().split(";")[0].trim();
  const fullMime = (mimetype || "").toLowerCase().trim();
  if (MIME_TO_EXT[fullMime]) return MIME_TO_EXT[fullMime];
  if (MIME_TO_EXT[normalizedMime]) return MIME_TO_EXT[normalizedMime];

  const ext = path.extname(originalname || "").toLowerCase();
  if ([".webm", ".mp4", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".mp3"].includes(ext)) {
    return ext;
  }
  return ".webm";
}

function isAllowedAudioUpload(mimetype: string, originalname?: string): boolean {
  const normalizedMime = (mimetype || "").toLowerCase().split(";")[0].trim();
  if (normalizedMime.startsWith("audio/") || normalizedMime === "video/webm" || normalizedMime === "video/mp4") {
    return true;
  }
  if (normalizedMime === "application/octet-stream" || !normalizedMime) {
    const ext = path.extname(originalname || "").toLowerCase();
    return [".webm", ".mp4", ".m4a", ".aac", ".ogg", ".opus", ".wav", ".mp3"].includes(ext);
  }
  return false;
}

function createMono16kWavBuffer(pcmS16Le: Buffer): Buffer {
  const dataSize = pcmS16Le.length;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = PCM
  header.writeUInt16LE(1, 22); // NumChannels = 1 (Mono)
  header.writeUInt32LE(16000, 24); // SampleRate = 16000 Hz
  header.writeUInt32LE(16000 * 2, 28); // ByteRate = 32000
  header.writeUInt16LE(2, 32); // BlockAlign = 2
  header.writeUInt16LE(16, 34); // BitsPerSample = 16
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);
  return Buffer.concat([header, pcmS16Le]);
}

function measurePcmStats(pcmS16Le: Buffer): { durationSec: number; rms: number; peak: number } {
  const sampleCount = Math.floor(pcmS16Le.length / 2);
  const durationSec = sampleCount / 16000;
  if (sampleCount === 0) {
    return { durationSec: 0, rms: 0, peak: 0 };
  }
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < sampleCount; i++) {
    const val = Math.abs(pcmS16Le.readInt16LE(i * 2) / 32768);
    if (val > peak) peak = val;
    sumSq += val * val;
  }
  const rms = Math.sqrt(sumSq / sampleCount);
  return { durationSec, rms, peak };
}

function resolveAsrEndpoint(): string {
  const rawBase = (process.env.ASR_SERVICE_URL || "http://127.0.0.1:8765").trim();
  const parsed = new URL(rawBase);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Invalid ASR_SERVICE_URL protocol");
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  parsed.pathname = `${cleanPath}/transcribe`;
  return parsed.toString();
}

export function registerAsrRoutes(app: express.Express) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_AUDIO_BYTES,
      files: 1,
    },
  });

  app.post("/api/transcribe", (req: any, res: any) => {
    // 1. Require authenticated user
    const currentUser = req.user;
    if (!currentUser || !currentUser.userId) {
      return res.status(401).json({
        error: "يجب تسجيل الدخول أولاً لاستخدام التحويل الصوتي.",
        code: "UNAUTHORIZED",
      });
    }

    const userId = String(currentUser.userId);

    // 2. Reject concurrent request from same user before parsing large payload
    if (activeUserRequests.has(userId)) {
      return res.status(429).json({
        error: "يوجد تسجيل قيد التحويل حالياً، يرجى الانتظار حتى يكتمل.",
        code: "USER_BUSY",
      });
    }

    // 3. Per-user rate limit
    const rate = checkAndRecordUserRateLimit(userId);
    if (!rate.allowed) {
      res.setHeader("Retry-After", String(rate.retryAfterSec));
      return res.status(429).json({
        error: "تجاوزت الحد المسموح من طلبات التحويل الصوتي، يرجى الانتظار قليلاً ثم المحاولة.",
        code: "RATE_LIMITED",
      });
    }

    upload.single("file")(req, res, async (uploadErr: any) => {
      if (uploadErr) {
        if (uploadErr instanceof multer.MulterError && uploadErr.code === "LIMIT_FILE_SIZE") {
          return res.status(413).json({
            error: "حجم التسجيل الصوتي كبير جداً (الحد الأقصى 10 ميجابايت).",
            code: "FILE_TOO_LARGE",
          });
        }
        return res.status(400).json({
          error: "تعذر استلام الملف الصوتي، يرجى المحاولة مرة أخرى.",
          code: "INVALID_UPLOAD",
        });
      }

      const file: Express.Multer.File | undefined = req.file;
      if (!file || !file.buffer || file.buffer.length < 64) {
        return res.status(400).json({
          error: "التسجيل الصوتي فارغ أو غير صالح.",
          code: "EMPTY_AUDIO",
        });
      }

      if (!isAllowedAudioUpload(file.mimetype, file.originalname)) {
        return res.status(415).json({
          error: "صيغة الصوت غير مدعومة.",
          code: "UNSUPPORTED_AUDIO_FORMAT",
        });
      }

      activeUserRequests.add(userId);
      const ext = getSafeExtension(file.mimetype, file.originalname);
      const tmpInputPath = path.join(os.tmpdir(), `asr-in-${crypto.randomUUID()}${ext}`);
      const abortController = new AbortController();

      const onClientClose = () => {
        if (!res.writableFinished) {
          abortController.abort(new Error("CLIENT_ABORTED"));
        }
      };
      res.on("close", onClientClose);

      try {
        // 4. Write temporarily ONLY for ffmpeg decoding and erase immediately after
        fs.writeFileSync(tmpInputPath, file.buffer);

        let pcmBuf: Buffer;
        try {
          const { stdout } = await execFileAsync(
            "ffmpeg",
            [
              "-hide_banner",
              "-loglevel",
              "error",
              "-i",
              tmpInputPath,
              "-vn",
              "-ac",
              "1",
              "-ar",
              "16000",
              "-f",
              "s16le",
              "pipe:1",
            ],
            {
              encoding: "buffer",
              maxBuffer: 2 * 1024 * 1024, // ~65s max decoded PCM
              timeout: 15000,
            }
          );
          pcmBuf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout || "");
        } catch (ffErr: any) {
          if (ffErr?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
            return res.status(400).json({
              error: "تجاوز التسجيل المدة القصوى المسموح بها (30 ثانية).",
              code: "AUDIO_TOO_LONG",
            });
          }
          return res.status(400).json({
            error: "تعذر قراءة التسجيل الصوتي. جرّب التحدث مرة أخرى أو الكتابة يدوياً.",
            code: "AUDIO_DECODE_FAILED",
          });
        } finally {
          try {
            if (fs.existsSync(tmpInputPath)) fs.unlinkSync(tmpInputPath);
          } catch {}
        }

        // 5. Verify server-side duration & detect silence
        const { durationSec, rms, peak } = measurePcmStats(pcmBuf);
        if (durationSec < MIN_DURATION_SEC) {
          return res.status(400).json({
            error: "التسجيل قصير جداً، يرجى الضغط مطولاً قليلاً أثناء التحدث.",
            code: "AUDIO_TOO_SHORT",
          });
        }
        if (durationSec > MAX_DURATION_SEC) {
          return res.status(400).json({
            error: "تجاوز التسجيل المدة القصوى المسموح بها (30 ثانية).",
            code: "AUDIO_TOO_LONG",
          });
        }
        if (rms < 0.001 && peak < 0.008) {
          return res.status(422).json({
            error: "لم يتم التقاط صوت واضح (صمت). تأكد من الميكروفون وحاول مرة أخرى.",
            code: "SILENCE_DETECTED",
          });
        }

        // 6. Forward 16kHz mono WAV to Python Parakeet service (127.0.0.1 or Cloudflare Tunnel)
        const wavBuf = createMono16kWavBuffer(pcmBuf);
        let targetUrl: string;
        try {
          targetUrl = resolveAsrEndpoint();
        } catch {
          return res.status(500).json({
            error: "عنوان خادم تحويل الصوت غير مهيأ بشكل صحيح.",
            code: "ASR_MISCONFIGURED",
          });
        }

        const rawLang = typeof req.body?.language === "string" ? req.body.language.trim().toLowerCase() : "";
        const targetLanguageIso = /^[a-z]{2}$/.test(rawLang) ? rawLang : "de";

        const formData = new FormData();
        formData.append("file", new Blob([new Uint8Array(wavBuf)], { type: "audio/wav" }), "audio.wav");
        formData.append("language", targetLanguageIso);

        const headers: Record<string, string> = {};
        const sharedSecret = (process.env.ASR_SHARED_SECRET || "").trim();
        if (sharedSecret) {
          headers["X-ASR-Service-Token"] = sharedSecret;
          headers["Authorization"] = `Bearer ${sharedSecret}`;
        }
        const cfClientId = (process.env.CF_ACCESS_CLIENT_ID || "").trim();
        const cfClientSecret = (process.env.CF_ACCESS_CLIENT_SECRET || "").trim();
        if (cfClientId && cfClientSecret) {
          headers["CF-Access-Client-Id"] = cfClientId;
          headers["CF-Access-Client-Secret"] = cfClientSecret;
        }

        const timeoutMs = Math.max(5000, Math.min(120000, Number(process.env.ASR_TIMEOUT_MS || 45000) || 45000));
        const timeoutHandle = setTimeout(() => abortController.abort(new Error("ASR_TIMEOUT")), timeoutMs);

        try {
          const upstreamRes = await fetch(targetUrl, {
            method: "POST",
            headers,
            body: formData,
            signal: abortController.signal,
          });

          const rawText = await upstreamRes.text();
          let data: any = null;
          try {
            data = JSON.parse(rawText);
          } catch {
            data = null;
          }

          if (!upstreamRes.ok) {
            console.warn(`[ASR] Upstream ASR service returned HTTP ${upstreamRes.status}`);
            if (upstreamRes.status === 503 || upstreamRes.status === 429) {
              return res.status(503).json({
                error: data?.detail || "خادم تحويل الصوت مشغول حالياً بمعالجة تسجيل آخر، يرجى المحاولة بعد لحظات.",
                code: "ASR_BUSY",
              });
            }
            if (upstreamRes.status === 401 || upstreamRes.status === 403 || rawText.includes("cloudflareaccess")) {
              return res.status(502).json({
                error: "تعذر التحقق من مصادقة الخادم مع خدمة تحويل الصوت (تأكد من تطابق ASR_SHARED_SECRET بين الباك إند وخدمة Python).",
                code: "ASR_AUTH_FAILED",
              });
            }
            if (upstreamRes.status === 400 || upstreamRes.status === 413) {
              return res.status(upstreamRes.status).json({
                error: data?.detail || "تعذر قبول التسجيل الصوتي.",
                code: "ASR_BAD_AUDIO",
              });
            }
            return res.status(502).json({
              error: data?.detail || "حدث خطأ غير متوقع في خادم تحويل الصوت.",
              code: "ASR_UPSTREAM_ERROR",
            });
          }

          const transcript = typeof data?.text === "string" ? data.text.trim() : "";
          // Zero retention & zero transcript logging: return verbatim recognized text
          return res.json({ text: transcript });
        } catch (err: any) {
          if (req.aborted || res.writableFinished) {
            return;
          }
          if (err?.message === "ASR_TIMEOUT" || abortController.signal.reason?.message === "ASR_TIMEOUT") {
            console.error("[ASR] Request timed out waiting for upstream ASR service");
            return res.status(504).json({
              error: "انتهت مهلة تحويل الصوت على الخادم. جرّب تسجيل جملة أقصر.",
              code: "ASR_TIMEOUT",
            });
          }
          const causeCode = err?.cause?.code || err?.code || "";
          const causeMsg = err?.cause?.message || err?.message || String(err);
          console.error(`[ASR] Failed contacting ${targetUrl}: ${causeCode} ${causeMsg}`);
          return res.status(503).json({
            error: "خادم تحويل الصوت متوقف أو غير متاح حالياً. تأكد من تشغيل خدمة التعرف على الصوت.",
            code: "ASR_UNAVAILABLE",
          });
        } finally {
          clearTimeout(timeoutHandle);
        }
      } finally {
        res.off("close", onClientClose);
        activeUserRequests.delete(userId);
        try {
          if (fs.existsSync(tmpInputPath)) fs.unlinkSync(tmpInputPath);
        } catch {}
      }
    });
  });
}
