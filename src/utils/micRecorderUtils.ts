export const MAX_MIC_DURATION_SEC = 30;

export function selectSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/aac",
    "audio/ogg;codecs=opus",
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) {
        return mime;
      }
    } catch {
      // Ignore browser quirks
    }
  }
  return "";
}

export function getAudioUploadExtension(mimeType: string): string {
  const lower = (mimeType || "").toLowerCase();
  if (lower.includes("webm")) return "webm";
  if (lower.includes("mp4") || lower.includes("m4a")) return "m4a";
  if (lower.includes("aac")) return "aac";
  if (lower.includes("ogg") || lower.includes("opus")) return "ogg";
  if (lower.includes("wav")) return "wav";
  return "webm";
}

export function mergeTranscriptIntoDraft(existingDraft: string, transcribedText: string): string {
  const cleanTranscript = (transcribedText || "").trim();
  if (!cleanTranscript) return existingDraft;
  if (!existingDraft || !existingDraft.trim()) {
    return cleanTranscript;
  }
  const endsWithWhitespace = /\s$/.test(existingDraft);
  return endsWithWhitespace
    ? `${existingDraft}${cleanTranscript}`
    : `${existingDraft} ${cleanTranscript}`;
}

export function shouldDisplayGermanLtr(
  text: string,
  targetLanguage?: string,
  composerMode?: string
): boolean {
  const trimmed = (text || "").trim();
  if (!trimmed) {
    return false;
  }
  const startsWithArabic = /^[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(trimmed);
  if (startsWithArabic) {
    return false;
  }
  const hasLatin = /[A-Za-zÄÖÜäöüß]/.test(trimmed);
  if (hasLatin) {
    return true;
  }
  return targetLanguage !== "Arabic" && composerMode !== "chat";
}

export function formatMicTimer(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function mapMicMediaErrorToArabic(err: any): string {
  const name = err?.name || "";
  if (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    name === "SecurityError"
  ) {
    return "تم رفض إذن الميكروفون. فعّل إذن المايك من إعدادات المتصفح أو اكتب رسالتك يدوياً.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "لم يتم العثور على ميكروفون متصل بهذا الجهاز. يمكنك الكتابة يدوياً.";
  }
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return "الميكروفون غير متاح أو مستخدم من تطبيق آخر. أغلقه وحاول مرة أخرى أو اكتب يدوياً.";
  }
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "يتطلب الميكروفون فتح الموقع عبر اتصال آمن (HTTPS أو localhost).";
  }
  return "تعذر بدء التسجيل الصوتي بالميكروفون. يمكنك الكتابة يدوياً كالمعتاد.";
}

export function mapTranscribeResponseErrorToArabic(
  status: number,
  body: { error?: string; code?: string } | null,
  isOffline: boolean
): string {
  if (isOffline) {
    return "انقطع الاتصال بالإنترنت أثناء إرسال التسجيل. تحقق من الشبكة وحاول مرة أخرى.";
  }
  if (body?.error && typeof body.error === "string" && body.error.trim()) {
    return body.error.trim();
  }
  if (status === 401) {
    return "انتهت جلسة تسجيل الدخول. يرجى إعادة تسجيل الدخول لاستخدام المايك.";
  }
  if (status === 429) {
    return "تجاوزت الحد المسموح من طلبات التحويل الصوتي. انتظر قليلاً ثم حاول مرة أخرى.";
  }
  if (status === 503 || status === 502) {
    return "خادم تحويل الصوت متوقف أو مشغول حالياً. يمكنك الكتابة يدوياً كالمعتاد.";
  }
  if (status === 504) {
    return "انتهت مهلة تحويل الصوت على الخادم. حاول تسجيل جملة أقصر.";
  }
  return "تعذر تحويل الصوت إلى نص حالياً. يمكنك متابعة الكتابة يدوياً.";
}
