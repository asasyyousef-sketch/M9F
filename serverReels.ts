import type express from "express";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import net from "net";
import multer from "multer";
import { execFile } from "child_process";
import { promisify } from "util";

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

export function registerReelsRoutes(app: express.Express) {
  // Safely fetch external card image same-origin so HTML5 Canvas captureStream is never tainted
  app.get("/api/reels/image-proxy", async (req: any, res: any) => {
    if (!req.user) {
      return res.status(401).json({ error: "غير مصرح لك." });
    }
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
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const imgRes = await fetch(parsed.toString(), {
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; StudySmarterReels/1.0)",
        },
      });
      if (!imgRes.ok) {
        return res.status(502).json({ error: "Failed to fetch image" });
      }
      const ctype = (imgRes.headers.get("content-type") || "").toLowerCase();
      if (!ctype.startsWith("image/")) {
        return res.status(415).json({ error: "Not an image" });
      }
      const arrayBuf = await imgRes.arrayBuffer();
      if (arrayBuf.byteLength > 8 * 1024 * 1024) {
        return res.status(413).json({ error: "Image too large" });
      }
      res.setHeader("Content-Type", ctype);
      res.setHeader("Cache-Control", "private, max-age=3600");
      return res.send(Buffer.from(arrayBuf));
    } catch {
      return res.status(502).json({ error: "Image proxy timeout or error" });
    } finally {
      clearTimeout(timer);
    }
  });

  // Transcode browser-recorded WebM Reel into Instagram/TikTok-ready H.264 + AAC MP4
  app.post("/api/reels/convert-mp4", reelsUpload.single("video"), async (req: any, res: any) => {
    if (!req.user) {
      if (req.file?.path) {
        fs.promises.unlink(req.file.path).catch(() => {});
      }
      return res.status(401).json({ error: "غير مصرح لك." });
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
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-fflags",
          "+genpts",
          "-i",
          inputPath,
          "-r",
          "30",
          "-vsync",
          "cfr",
          "-map",
          "0:v:0",
          "-map",
          "0:a:0?",
          "-c:v",
          "libx264",
          "-preset",
          "ultrafast",
          "-tune",
          "stillimage",
          "-crf",
          "23",
          "-pix_fmt",
          "yuv420p",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-max_muxing_queue_size",
          "1024",
          "-movflags",
          "+faststart",
          outputPath,
        ],
        { timeout: 120000 }
      );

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
}
