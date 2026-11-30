import type express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import net from "net";
import multer from "multer";
import { execFile } from "child_process";
import { promisify } from "util";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const execFileAsync = promisify(execFile);

const reelsUpload = multer({
  dest: path.join(os.tmpdir(), "studysmarter_reels_in"),
  limits: {
    fileSize: 120 * 1024 * 1024, // 120 MB max
  },
});

function isPrivateOrLocalHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower === "0.0.0.0" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  const ipVer = net.isIP(hostname);
  if (ipVer === 4) {
    const parts = hostname.split(".").map((n) => parseInt(n, 10));
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  }
  if (ipVer === 6) {
    if (lower === "::1" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80")) {
      return true;
    }
  }
  return false;
}

function requireReelsAdmin(req: any, res: any): boolean {
  if (!req.user) {
    res.status(401).json({ error: "غير مصرح لك." });
    return false;
  }
  if (req.user.role !== "admin") {
    res.status(403).json({ error: "استوديو الريلز متاح للأدمن فقط." });
    return false;
  }
  return true;
}

export function registerReelsRoutes(app: express.Express) {
  // Safely fetch external card image same-origin so HTML5 Canvas captureStream is never tainted
  app.get("/api/reels/image-proxy", async (req: any, res: any) => {
    if (!requireReelsAdmin(req, res)) return;
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    if (!rawUrl) {
      return res.status(400).json({ error: "Missing url" });
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: "Invalid url" });
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return res.status(400).json({ error: "Unsupported protocol" });
    }
    if (isPrivateOrLocalHost(parsed.hostname)) {
      return res.status(403).json({ error: "Blocked host" });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const imgRes = await fetch(parsed.toString(), {
        signal: controller.signal,
        redirect: "follow",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9,ar;q=0.8,de;q=0.7",
          Referer: `${parsed.origin}/`,
        },
      });
      if (!imgRes.ok) {
        return res.status(502).json({ error: "Failed to fetch image" });
      }
      const rawCtype = (imgRes.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const looksLikeImagePath = /\.(png|jpe?g|webp|gif|bmp|avif|svg)(\?|#|$)/i.test(parsed.pathname);
      const isAllowedType =
        rawCtype.startsWith("image/") ||
        ((rawCtype === "" || rawCtype === "application/octet-stream" || rawCtype === "binary/octet-stream") &&
          looksLikeImagePath);

      const arrayBuf = await imgRes.arrayBuffer();
      if (arrayBuf.byteLength === 0) {
        return res.status(502).json({ error: "Empty image response" });
      }
      if (arrayBuf.byteLength > 10 * 1024 * 1024) {
        return res.status(413).json({ error: "Image too large" });
      }

      const bytes = Buffer.from(arrayBuf);
      // Detect image magic bytes if server returned octet-stream
      let resolvedType = rawCtype;
      if (!resolvedType.startsWith("image/")) {
        const isPng = bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
        const isJpg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
        const isGif = bytes.length >= 3 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46;
        const isWebp =
          bytes.length >= 12 &&
          bytes.toString("ascii", 0, 4) === "RIFF" &&
          bytes.toString("ascii", 8, 12) === "WEBP";
        if (isPng) resolvedType = "image/png";
        else if (isJpg) resolvedType = "image/jpeg";
        else if (isGif) resolvedType = "image/gif";
        else if (isWebp) resolvedType = "image/webp";
        else if (isAllowedType) resolvedType = "image/jpeg";
        else return res.status(415).json({ error: "Not an image" });
      }

      res.setHeader("Content-Type", resolvedType);
      res.setHeader("Cache-Control", "private, max-age=3600");
      return res.send(bytes);
    } catch {
      return res.status(502).json({ error: "Image proxy timeout or error" });
    } finally {
      clearTimeout(timer);
    }
  });

  const transcodeWebmToMp4 = async (inputPath: string, outputPath: string) => {
    await execFileAsync(
      "ffmpeg",
      [
        "-y",
        "-fflags",
        "+genpts",
        "-i",
        inputPath,
        "-vf",
        "scale=1080:1920:flags=lanczos,fps=30,format=yuv420p",
        "-vsync",
        "cfr",
        "-map",
        "0:v:0",
        "-map",
        "0:a:0?",
        "-c:v",
        "libx264",
        "-preset",
        "medium",
        "-crf",
        "15",
        "-profile:v",
        "high",
        "-level:v",
        "4.2",
        "-g",
        "60",
        "-bf",
        "2",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "192k",
        "-max_muxing_queue_size",
        "1024",
        "-movflags",
        "+faststart",
        outputPath,
      ],
      { timeout: 180000 }
    );
  };

  // Transcode browser-recorded WebM Reel into Instagram/TikTok-ready H.264 + AAC MP4
  app.post("/api/reels/convert-mp4", reelsUpload.single("video"), async (req: any, res: any) => {
    if (!requireReelsAdmin(req, res)) {
      if (req.file?.path) {
        fs.promises.unlink(req.file.path).catch(() => {});
      }
      return;
    }

    const inputPath: string | undefined = req.file?.path;
    if (!inputPath) {
      return res.status(400).json({ error: "لم يتم رفع ملف الفيديو." });
    }

    const outputPath = path.join(
      os.tmpdir(),
      `reel_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.mp4`
    );

    const cleanup = () => {
      fs.promises.unlink(inputPath).catch(() => {});
      fs.promises.unlink(outputPath).catch(() => {});
    };

    try {
      await transcodeWebmToMp4(inputPath, outputPath);

      res.setHeader("Content-Type", "video/mp4");
      res.setHeader("Content-Disposition", 'attachment; filename="german-quiz-reel.mp4"');

      const stream = fs.createReadStream(outputPath);
      stream.on("close", cleanup);
      stream.on("error", () => {
        cleanup();
        if (!res.headersSent) res.status(500).end();
      });
      stream.pipe(res);
    } catch (err: any) {
      console.error("[Reels FFmpeg Error]", err?.message || err);
      cleanup();
      if (!res.headersSent) {
        res.status(500).json({ error: "تعذر تحويل الفيديو إلى MP4 على الخادم." });
      }
    }
  });

  // Chunked upload pipeline for long videos (avoids Cloud Run 32MB single-request payload limits)
  const CHUNK_DIR = path.join(os.tmpdir(), "studysmarter_reels_chunks");
  fs.mkdirSync(CHUNK_DIR, { recursive: true });

  app.post("/api/reels/convert-mp4/init", async (req: any, res: any) => {
    if (!requireReelsAdmin(req, res)) return;
    const uploadId = crypto.randomBytes(12).toString("hex");
    const targetPath = path.join(CHUNK_DIR, `${uploadId}.webm`);
    try {
      await fs.promises.writeFile(targetPath, Buffer.alloc(0));
      return res.json({ uploadId });
    } catch {
      return res.status(500).json({ error: "تعذر تهيئة رفع الفيديو." });
    }
  });

  app.post("/api/reels/convert-mp4/chunk", reelsUpload.single("chunk"), async (req: any, res: any) => {
    const chunkPath: string | undefined = req.file?.path;
    const cleanupChunk = () => {
      if (chunkPath) fs.promises.unlink(chunkPath).catch(() => {});
    };

    if (!requireReelsAdmin(req, res)) {
      cleanupChunk();
      return;
    }

    const uploadId = typeof req.body?.uploadId === "string" ? req.body.uploadId.trim() : "";
    if (!/^[a-f0-9]{24}$/.test(uploadId) || !chunkPath) {
      cleanupChunk();
      return res.status(400).json({ error: "بيانات الجزء غير صالحة." });
    }

    const targetPath = path.join(CHUNK_DIR, `${uploadId}.webm`);
    if (!fs.existsSync(targetPath)) {
      cleanupChunk();
      return res.status(404).json({ error: "جلسة الرفع غير موجودة." });
    }

    try {
      const buf = await fs.promises.readFile(chunkPath);
      await fs.promises.appendFile(targetPath, buf);
      cleanupChunk();
      return res.json({ ok: true });
    } catch {
      cleanupChunk();
      return res.status(500).json({ error: "تعذر حفظ جزء الفيديو." });
    }
  });

  app.post("/api/reels/convert-mp4/finish", async (req: any, res: any) => {
    if (!requireReelsAdmin(req, res)) return;
    const uploadId = typeof req.body?.uploadId === "string" ? req.body.uploadId.trim() : "";
    if (!/^[a-f0-9]{24}$/.test(uploadId)) {
      return res.status(400).json({ error: "معرف الرفع غير صالح." });
    }

    const inputPath = path.join(CHUNK_DIR, `${uploadId}.webm`);
    if (!fs.existsSync(inputPath)) {
      return res.status(404).json({ error: "ملف الفيديو المرفوع غير موجود." });
    }

    const outputPath = path.join(
      os.tmpdir(),
      `reel_${Date.now()}_${crypto.randomBytes(4).toString("hex")}.mp4`
    );

    const cleanup = () => {
      fs.promises.unlink(inputPath).catch(() => {});
      fs.promises.unlink(outputPath).catch(() => {});
    };

    try {
      await transcodeWebmToMp4(inputPath, outputPath);
      res.setHeader("Content-Type", "video/mp4");
      res.setHeader("Content-Disposition", 'attachment; filename="german-quiz-reel.mp4"');

      const stream = fs.createReadStream(outputPath);
      stream.on("close", cleanup);
      stream.on("error", () => {
        cleanup();
        if (!res.headersSent) res.status(500).end();
      });
      stream.pipe(res);
    } catch (err: any) {
      console.error("[Reels Chunked FFmpeg Error]", err?.message || err);
      cleanup();
      if (!res.headersSent) {
        res.status(500).json({ error: "تعذر تحويل الفيديو إلى MP4 على الخادم." });
      }
    }
  });

  // Generate ~50 themed distractor words via Gemini for smart Reels option distribution
  app.post("/api/reels/generate-distractors", async (req: any, res: any) => {
    if (!requireReelsAdmin(req, res)) return;

    const headerKey =
      typeof req.headers["x-gemini-key"] === "string" ? req.headers["x-gemini-key"].trim() : "";
    const apiKey = headerKey || (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return res.status(400).json({
        error: "مفتاح GEMINI_API_KEY غير مهيأ على الخادم.",
      });
    }

    const targetLanguage = req.body?.targetLanguage === "de" ? "de" : "ar";
    const includeArticle = Boolean(req.body?.includeArticle);
    const folderName = typeof req.body?.folderName === "string" ? req.body.folderName.trim() : "";
    const sampleWords: string[] = Array.isArray(req.body?.sampleWords)
      ? req.body.sampleWords
          .map((w: unknown) => (typeof w === "string" ? w.trim() : ""))
          .filter(Boolean)
          .slice(0, 30)
      : [];
    const excludedWords: string[] = Array.isArray(req.body?.excludedWords)
      ? req.body.excludedWords
          .map((w: unknown) => (typeof w === "string" ? w.trim().toLowerCase() : ""))
          .filter(Boolean)
      : [];
    const excludedSet = new Set(excludedWords);

    const langInstruction =
      targetLanguage === "de"
        ? includeArticle
          ? "باللغة الألمانية مع أداة التعريف المناسبة قبل كل اسم (der أو die أو das مثل: der Apfel, die Lampe, das Buch)."
          : "باللغة الألمانية بدون أدوات تعريف (كلمات أو أسماء مفردة مباشرة مثل: Apfel, Lampe, Buch)."
        : "باللغة العربية الفصحى المختصرة والمفهومة (معنى واحد مختصر لكل عنصر من كلمة أو كلمتين كحد أقصى).";

    const contextLines = [
      folderName ? `اسم المجلد أو الموضوع: "${folderName}"` : "",
      sampleWords.length > 0 ? `أمثلة من كلمات المجلد: ${sampleWords.join("، ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const prompt = `أنشئ قائمة تضم 50 كلمة مختلفة تماماً تصلح كخيارات تمويهية (Distractors) في اختبارات تعليم اللغة الألمانية.
${contextLines}
المطلوب:
- أن تكون الكلمات ${langInstruction}
- أن تكون قريبة من مستوى ومنطق الكلمات التعليمية (أشياء يومية، أفعال شائعة، أماكن، صفات أو مأكولات وغيرها بحسب أسلوب الأمثلة).
- ممنوع تكرار أي كلمة داخل القائمة.
- ممنوع استخدام أي كلمة من قائمة الإجابات الصحيحة الموجودة أصلاً.
- أرجع مصفوفة JSON تحتوي على 50 نصاً فقط بدون ترقيم أو شروحات.`;

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            "User-Agent": "aistudio-build",
          },
        },
      });

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      });

      const rawText = (response.text ?? "[]").trim();
      let parsed: unknown = [];
      try {
        parsed = JSON.parse(rawText);
      } catch {
        const match = rawText.match(/\[[\s\S]*\]/);
        if (match) {
          parsed = JSON.parse(match[0]);
        }
      }

      if (!Array.isArray(parsed)) {
        return res.status(502).json({ error: "تعذر قراءة الكلمات المولدة من الذكاء." });
      }

      const seen = new Set<string>();
      const cleanWords: string[] = [];
      for (const item of parsed) {
        if (typeof item !== "string") continue;
        const cleaned = item
          .replace(/^\d+[\.\-\)\s]+/, "")
          .replace(/\s+/g, " ")
          .trim();
        if (!cleaned) continue;
        const lower = cleaned.toLowerCase();
        if (excludedSet.has(lower) || seen.has(lower)) continue;
        seen.add(lower);
        cleanWords.push(cleaned);
      }

      if (cleanWords.length === 0) {
        return res.status(502).json({ error: "لم يرجع الذكاء كلمات صالحة، حاول مرة أخرى." });
      }

      return res.json({ words: cleanWords });
    } catch (err: any) {
      console.error("[Reels AI Distractors Error]", err?.message || err);
      const status = typeof err?.status === "number" ? err.status : 500;
      return res.status(status >= 400 && status < 600 ? status : 500).json({
        error: err?.message || "تعذر توليد الخيارات بالذكاء الاصطناعي.",
      });
    }
  });
}
