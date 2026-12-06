import React, { useState, useEffect, useRef } from "react";
import {
  Mic,
  Sparkles,
  Upload,
  Settings,
  X,
  Check,
  Copy,
  Download,
  AlertCircle,
  Film,
  Music,
  Loader2,
  CheckCircle2,
  Sliders,
  Server,
  Palette,
  Tv,
  Minimize2
} from "lucide-react";
import { MediaFile, SubtitleCue } from "../types";
import {
  transcribeFileWithGradio,
  getYouTubeInfo,
  processYouTubeLink,
  pollYouTubeStatus,
  DEFAULT_GRADIO_URL,
  GradioTranscribeResult,
  YouTubeVideoInfo
} from "../utils/gradioTranscription";
import { parseSubtitleContent } from "../utils/subtitleParser";
import { formatSubtitleTrackProtocol } from "../utils/subtitleNaming";

interface GradioTranscriberModalProps {
  isOpen: boolean;
  onClose: () => void;
  onReopen?: () => void;
  currentFile: MediaFile | null;
  initialMode?: "youtube" | "current" | "upload";
  onSubtitlesGenerated: (
    trackLabel: string,
    cues: SubtitleCue[],
    rawSrt: string,
    targetSlot?: "primary" | "secondary",
    targetFileId?: string
  ) => Promise<void>;
  onVideoDownloaded?: (mediaFile: MediaFile, rawSrt: string, cues: SubtitleCue[]) => Promise<void>;
  onOpenStyleModal?: () => void;
}

export const GradioTranscriberModal: React.FC<GradioTranscriberModalProps> = ({
  isOpen,
  onClose,
  onReopen,
  currentFile,
  initialMode,
  onSubtitlesGenerated,
  onVideoDownloaded,
  onOpenStyleModal
}) => {
  const [sourceMode, setSourceMode] = useState<"youtube" | "current" | "upload">(
    currentFile && initialMode !== "youtube" && initialMode !== "upload"
      ? "current"
      : initialMode || (currentFile ? "current" : "youtube")
  );
  const [targetTrackSlot, setTargetTrackSlot] = useState<"primary" | "secondary">("primary");

  // YouTube state
  const [youtubeUrl, setYoutubeUrl] = useState<string>("");
  const [youtubeInfo, setYoutubeInfo] = useState<YouTubeVideoInfo | null>(null);
  const [isLoadingYtInfo, setIsLoadingYtInfo] = useState<boolean>(false);
  const [selectedFormatId, setSelectedFormatId] = useState<string>("22");
  const [liveVideoUrl, setLiveVideoUrl] = useState<string | null>(null);
  const [liveVttTrackUrl, setLiveVttTrackUrl] = useState<string | null>(null);
  const [liveStage, setLiveStage] = useState<string>("idle");

  // Local file state
  const [selectedLocalFile, setSelectedLocalFile] = useState<File | null>(null);

  // Collapsible settings state (kept clean & hidden by default)
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [serverUrl, setServerUrl] = useState<string>(() => {
    return localStorage.getItem("gradio_local_stt_url") || DEFAULT_GRADIO_URL;
  });

  // Whisper parameters (Min silence defaults to 500ms)
  const [beamSize, setBeamSize] = useState<number>(5);
  const [bestOf, setBestOf] = useState<number>(5);
  const [temperature, setTemperature] = useState<number>(0.0);
  const [conditionOnPreviousText, setConditionOnPreviousText] = useState<boolean>(true);
  const [vadFilter, setVadFilter] = useState<boolean>(true);
  const [wordTimestamps, setWordTimestamps] = useState<boolean>(true);
  const [minSilenceDurationMs, setMinSilenceDurationMs] = useState<number>(500);
  const [noSpeechThreshold] = useState<number>(0.6);
  const [compressionRatioThreshold] = useState<number>(2.4);
  const [logProbThreshold] = useState<number>(-1.0);

  // Processing & result state
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [currentStep, setCurrentStep] = useState<"idle" | "uploading" | "calling" | "processing" | "completed" | "error">("idle");
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [result, setResult] = useState<GradioTranscribeResult | null>(null);
  const [downloadedMediaFile, setDownloadedMediaFile] = useState<MediaFile | null>(null);
  const [parsedCuesCount, setParsedCuesCount] = useState<number>(0);
  const [copiedText, setCopiedText] = useState<boolean>(false);
  const [activeTabResult, setActiveTabResult] = useState<"text" | "subtitles">("text");

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeJobMediaIdRef = useRef<string | undefined>(undefined);
  const earlyImportStartedRef = useRef<boolean>(false);
  const earlySavedFileRef = useRef<MediaFile | null>(null);
  const earlyImportPromiseRef = useRef<Promise<MediaFile | null> | null>(null);
  const timerRef = useRef<any>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync mode when opening (auto-select active player file unless explicitly opened for YouTube/upload)
  useEffect(() => {
    if (isOpen && !isProcessing) {
      if (initialMode === "youtube" || initialMode === "upload") {
        setSourceMode(initialMode);
      } else if (currentFile) {
        setSourceMode("current");
      } else if (initialMode) {
        setSourceMode(initialMode);
      } else {
        setSourceMode("youtube");
      }
    }
  }, [isOpen, initialMode, currentFile, isProcessing]);

  const handleServerUrlChange = (val: string) => {
    setServerUrl(val);
    localStorage.setItem("gradio_local_stt_url", val);
  };

  useEffect(() => {
    if (isProcessing) {
      setElapsedSeconds(0);
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isProcessing]);

  const handleCancel = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsProcessing(false);
    setCurrentStep("idle");
    setProgressPercent(0);
    setStatusMessage("");
  };

  const handleFetchYouTubeInfo = async () => {
    if (!youtubeUrl.trim()) {
      setErrorMessage("يرجى إدخال رابط يوتيوب أولاً.");
      return;
    }
    setErrorMessage(null);
    setIsLoadingYtInfo(true);
    setYoutubeInfo(null);
    setLiveVideoUrl(null);
    setLiveVttTrackUrl(null);
    setLiveStage("idle");

    try {
      const info = await getYouTubeInfo(youtubeUrl.trim(), serverUrl);
      setYoutubeInfo(info);
      if (info.qualities && info.qualities.length > 0) {
        const has720 = info.qualities.find((q) => q.label === "720p" || q.formatId === "22");
        setSelectedFormatId(has720 ? has720.formatId : info.qualities[0].formatId);
      } else if (info.formats && info.formats.length > 0) {
        const has720 = info.formats.find((f) => f.formatId === "720p" || f.resolution.includes("720"));
        setSelectedFormatId(has720 ? "720p" : info.formats[0].formatId);
      }
    } catch (err: any) {
      console.error("YouTube Info error:", err);
      setErrorMessage(err.message || "تعذر جلب معلومات الفيديو.");
    } finally {
      setIsLoadingYtInfo(false);
    }
  };

  const handleStartYouTubeDownloadAndTranscribe = async () => {
    if (!youtubeUrl.trim()) {
      setErrorMessage("يرجى إدخال رابط يوتيوب أولاً.");
      return;
    }

    setErrorMessage(null);
    setResult(null);
    setDownloadedMediaFile(null);
    setLiveVttTrackUrl(null);
    setShowSettings(false);
    setIsProcessing(true);
    setCurrentStep("uploading");
    setLiveStage("downloading");
    setProgressPercent(8);
    setStatusMessage("جاري تنزيل الفيديو...");

    const controller = new AbortController();
    abortControllerRef.current = controller;
    earlyImportStartedRef.current = false;
    earlySavedFileRef.current = null;
    earlyImportPromiseRef.current = null;

    const saveYouTubeVideoToLocalServer = async (
      videoData: {
        videoUrl: string;
        title?: string;
        videoId?: string;
        duration?: number;
        thumbnailUrl?: string;
        author?: string;
      },
      srtText: string = "",
      cues: SubtitleCue[] = []
    ): Promise<MediaFile> => {
      const activeToken = typeof window !== "undefined" ? localStorage.getItem("app_auth_token") : null;
      const saveHeaders: Record<string, string> = { "Content-Type": "application/json" };
      if (activeToken) {
        saveHeaders["Authorization"] = `Bearer ${activeToken}`;
      }

      const saveRes = await fetch("/api/media/from-youtube", {
        method: "POST",
        headers: saveHeaders,
        signal: controller.signal,
        body: JSON.stringify({
          title: videoData.title || youtubeInfo?.title || "فيديو يوتيوب",
          videoId: videoData.videoId || youtubeInfo?.videoId,
          videoUrl: videoData.videoUrl,
          srtText,
          cues,
          duration: videoData.duration || youtubeInfo?.duration,
          thumbnailUrl: videoData.thumbnailUrl || youtubeInfo?.thumbnailUrl,
          formatId: selectedFormatId,
          author: videoData.author || youtubeInfo?.author,
          description: youtubeInfo?.description
        })
      });

      if (!saveRes.ok) {
        const errJson = await saveRes.json().catch(() => ({}));
        throw new Error(errJson.error || "فشل حفظ الفيديو محلياً");
      }

      const savedData = await saveRes.json();
      return savedData.file as MediaFile;
    };

    try {
      const jobId = await processYouTubeLink(youtubeUrl.trim(), selectedFormatId, {
        serverUrl,
        includeSubtitles: true,
        beamSize,
        bestOf,
        temperature,
        vadFilter,
        minSilenceDurationMs,
        signal: controller.signal
      });

      setCurrentStep("processing");

      const completedJob = await pollYouTubeStatus(
        jobId,
        (status) => {
          setStatusMessage(status.statusMsg || status.message || "جاري المعالجة...");
          setProgressPercent(status.percent ?? status.progress ?? 0);
          setLiveStage(status.stage);
          if (status.videoUrl) {
            setLiveVideoUrl(status.videoUrl);
          }

          const isDownloadFinished =
            Boolean(status.videoUrl) &&
            (status.stage === "transcribing" ||
              status.stage === "done" ||
              (status.stage !== "downloading" &&
                status.stage !== "queued" &&
                status.stage !== "idle" &&
                status.stage !== "error"));

          if (isDownloadFinished && !earlyImportStartedRef.current && status.videoUrl) {
            earlyImportStartedRef.current = true;
            earlyImportPromiseRef.current = (async () => {
              try {
                const localFile = await saveYouTubeVideoToLocalServer({
                  videoUrl: status.videoUrl!,
                  title: status.title || youtubeInfo?.title,
                  videoId: status.videoId || youtubeInfo?.videoId,
                  duration: status.duration || youtubeInfo?.duration,
                  thumbnailUrl: status.thumbnailUrl || youtubeInfo?.thumbnailUrl,
                  author: status.author || youtubeInfo?.author
                });
                if (!controller.signal.aborted && localFile) {
                  earlySavedFileRef.current = localFile;
                  activeJobMediaIdRef.current = localFile.id;
                  setDownloadedMediaFile(localFile);
                  if (onVideoDownloaded) {
                    await onVideoDownloaded(localFile, "", []);
                  }
                }
                return localFile;
              } catch (earlyErr: any) {
                if (earlyErr?.name !== "AbortError") {
                  console.warn("Early YouTube video import retry queued for completion:", earlyErr);
                }
                return null;
              }
            })();
          }
        },
        serverUrl,
        controller.signal
      );

      if (earlyImportPromiseRef.current) {
        await earlyImportPromiseRef.current.catch(() => null);
      }

      const srtText = completedJob.srtText || "";
      const plainText = completedJob.plainText || "";
      const vttContent = completedJob.vttContent || completedJob.vttText || "";

      if (completedJob.videoUrl) {
        setLiveVideoUrl(completedJob.videoUrl);
      }

      if (vttContent) {
        try {
          const vttBlob = new Blob([vttContent], { type: "text/vtt;charset=utf-8" });
          setLiveVttTrackUrl(URL.createObjectURL(vttBlob));
        } catch {}
      }

      const cues = parseSubtitleContent(srtText);
      setParsedCuesCount(cues.length);

      let localFile = earlySavedFileRef.current;

      if (!localFile) {
        setStatusMessage("جاري حفظ الفيديو في المكتبة...");
        setProgressPercent(95);

        localFile = await saveYouTubeVideoToLocalServer(
          {
            videoUrl: completedJob.videoUrl || liveVideoUrl || "",
            title: completedJob.title || youtubeInfo?.title,
            videoId: completedJob.videoId || youtubeInfo?.videoId,
            duration: completedJob.duration || youtubeInfo?.duration,
            thumbnailUrl: completedJob.thumbnailUrl || youtubeInfo?.thumbnailUrl,
            author: completedJob.author || youtubeInfo?.author
          },
          srtText,
          cues
        );

        setResult({
          plainText,
          srtText,
          vttText: vttContent,
          audioFileUrl: localFile?.url || completedJob.videoUrl
        });
        if (localFile) {
          setDownloadedMediaFile(localFile);
        }
        setCurrentStep("completed");
        setLiveStage("done");
        setProgressPercent(100);
        setStatusMessage("اكتمل التفريغ بنجاح ✓");

        if (localFile && onVideoDownloaded) {
          await onVideoDownloaded(localFile, srtText, cues);
        }
      } else {
        setResult({
          plainText,
          srtText,
          vttText: vttContent,
          audioFileUrl: localFile.url || completedJob.videoUrl
        });
        setCurrentStep("completed");
        setLiveStage("done");
        setProgressPercent(100);
        setStatusMessage("اكتمل التفريغ بنجاح ✓");

        if (cues.length > 0) {
          const trackLabel = formatSubtitleTrackProtocol("TRN", "de");
          await onSubtitlesGenerated(
            trackLabel,
            cues,
            srtText,
            "primary",
            localFile.id
          );
        }
      }
    } catch (err: any) {
      if (err.name === "AbortError") {
        setStatusMessage("تم إلغاء العملية.");
      } else {
        console.error("YouTube download & transcribe error:", err);
        setErrorMessage(err.message || "حدث خطأ أثناء تنزيل وتفريغ الفيديو.");
        setCurrentStep("error");
        setLiveStage("error");
      }
    } finally {
      setIsProcessing(false);
      abortControllerRef.current = null;
    }
  };

  const handleStartTranscribe = async () => {
    if (sourceMode === "youtube") {
      return handleStartYouTubeDownloadAndTranscribe();
    }

    setErrorMessage(null);
    setResult(null);
    setShowSettings(false);

    let targetFileBlob: File | Blob | null = null;
    let targetFileName = "media_audio.mp4";
    activeJobMediaIdRef.current = undefined;

    if (sourceMode === "current") {
      if (!currentFile) {
        setErrorMessage("لا يوجد مقطع مشغل حالياً.");
        return;
      }
      activeJobMediaIdRef.current = currentFile.id;
      targetFileName = currentFile.originalName || `${currentFile.title}.${currentFile.type === "video" ? "mp4" : "mp3"}`;

      setStatusMessage("جاري تحضير المقطع...");
      setIsProcessing(true);
      setCurrentStep("uploading");
      setProgressPercent(10);

      try {
        let response: Response | null = null;
        const candidateUrls = [
          `/api/media/download/${encodeURIComponent(currentFile.id)}`,
          currentFile.url,
          currentFile.filename ? `/api/media/stream/${encodeURIComponent(currentFile.filename)}` : null,
          currentFile.originalName ? `/api/media/stream/${encodeURIComponent(currentFile.originalName)}` : null
        ].filter(Boolean) as string[];

        for (const candidate of candidateUrls) {
          try {
            const res = await fetch(candidate);
            if (res.ok) {
              response = res;
              break;
            }
          } catch {}
        }

        if (!response || !response.ok) {
          throw new Error("تعذر جلب ملف المقطع.");
        }
        targetFileBlob = await response.blob();
      } catch (err: any) {
        setIsProcessing(false);
        setCurrentStep("error");
        setErrorMessage(err.message || "تعذر تحضير الملف");
        return;
      }
    } else {
      if (!selectedLocalFile) {
        setErrorMessage("يرجى اختيار ملف من جهازك أولاً.");
        return;
      }
      activeJobMediaIdRef.current = currentFile?.id;
      targetFileBlob = selectedLocalFile;
      targetFileName = selectedLocalFile.name;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsProcessing(true);

    try {
      const res = await transcribeFileWithGradio(targetFileBlob, targetFileName, {
        serverUrl,
        beamSize,
        bestOf,
        temperature,
        conditionOnPreviousText,
        vadFilter,
        wordTimestamps,
        minSilenceDurationMs,
        noSpeechThreshold,
        compressionRatioThreshold,
        logProbThreshold,
        signal: controller.signal,
        onUploadProgress: (percent) => {
          setProgressPercent((prev) => Math.max(prev, Math.min(35, Math.round(percent * 0.35))));
        },
        onStatusUpdate: (msg, step, pct) => {
          setStatusMessage(msg);
          setCurrentStep(step);
          if (typeof pct === "number") {
            setProgressPercent(pct);
          } else {
            if (step === "uploading") setProgressPercent(25);
            else if (step === "calling") setProgressPercent(45);
            else if (step === "processing") setProgressPercent(75);
            else if (step === "completed") setProgressPercent(100);
          }
        }
      });

      setResult(res);
      setCurrentStep("completed");
      setProgressPercent(100);
      setStatusMessage("اكتمل التفريغ بنجاح ✓");

      if (res.srtText && res.srtText.trim().length > 0) {
        const cues = parseSubtitleContent(res.srtText);
        setParsedCuesCount(cues.length);
        if (cues.length > 0) {
          const trackLabel = formatSubtitleTrackProtocol("TRN", "de");
          await onSubtitlesGenerated(
            trackLabel,
            cues,
            res.srtText,
            targetTrackSlot,
            activeJobMediaIdRef.current
          );
        }
      }
    } catch (err: any) {
      if (err.name === "AbortError") {
        setStatusMessage("تم الإلغاء.");
      } else {
        console.error("Gradio Transcription Error:", err);
        setErrorMessage(err.message || "حدث خطأ أثناء التفريغ.");
        setCurrentStep("error");
      }
    } finally {
      setIsProcessing(false);
      abortControllerRef.current = null;
    }
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const handleCopyPlainText = () => {
    if (!result?.plainText) return;
    navigator.clipboard.writeText(result.plainText);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleDownloadFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Compute clean 3-stage state
  const step1Done =
    sourceMode === "youtube"
      ? liveStage === "transcribing" || liveStage === "done" || currentStep === "completed"
      : currentStep === "calling" || currentStep === "processing" || currentStep === "completed";
  const step1Active =
    sourceMode === "youtube"
      ? !step1Done && (liveStage === "downloading" || currentStep === "uploading")
      : currentStep === "uploading";

  const step2Done =
    currentStep === "processing" || currentStep === "completed" || liveStage === "transcribing" || liveStage === "done";
  const step2Active = !step2Done && currentStep === "calling";

  const step3Done = currentStep === "completed" || liveStage === "done";
  const step3Active = !step3Done && (currentStep === "processing" || liveStage === "transcribing");

  const displayPercent = Math.max(5, Math.min(100, Math.round(progressPercent)));

  // Circular SVG progress helper
  const renderCircularRing = (size: number, strokeWidth: number, pct: number) => {
    const r = (size - strokeWidth) / 2;
    const circ = 2 * Math.PI * r;
    const dashOffset = circ * (1 - pct / 100);
    return (
      <svg width={size} height={size} className="-rotate-90 shrink-0">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.1)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#A5B4FC"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          className="transition-all duration-300 ease-out"
        />
      </svg>
    );
  };

  // Floating simple circular loader when minimized/hidden in background
  if (!isOpen) {
    if (!isProcessing) return null;
    return (
      <button
        type="button"
        onClick={() => onReopen?.()}
        dir="rtl"
        title="انقر لفتح نافذة التفريغ"
        className="fixed bottom-5 left-5 z-[95] flex items-center gap-2.5 bg-[#15131F]/95 hover:bg-[#1E1B2E] border border-indigo-300/20 rounded-full pl-3.5 pr-2 py-2 shadow-2xl backdrop-blur-md text-white transition-all active:scale-95 cursor-pointer animate-fadeIn"
      >
        <div className="relative flex items-center justify-center">
          {renderCircularRing(38, 3.5, displayPercent)}
          <span className="absolute text-[10px] font-mono font-bold text-[#A5B4FC] tabular-nums">
            {displayPercent}%
          </span>
        </div>
        <div className="text-right leading-tight">
          <div className="text-xs font-bold text-slate-100">جاري التفريغ</div>
          <div className="text-[10px] text-[#A4A1B8] font-mono tabular-nums">{formatTimer(elapsedSeconds)}</div>
        </div>
      </button>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={() => onClose()}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="bg-[#14121F] border border-indigo-300/15 rounded-3xl max-w-xl w-full max-h-[calc(var(--app-vh)*90)] flex flex-col shadow-2xl overflow-hidden text-slate-100 animate-scaleUp"
      >
        {/* CLEAN HEADER */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-indigo-300/15 bg-[#191724] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#A5B4FC]/15 text-[#A5B4FC] flex items-center justify-center shrink-0">
              <Mic className="w-4.5 h-4.5" />
            </div>
            <h2 className="font-bold text-slate-100 text-sm sm:text-base truncate">
              التفريغ الصوتي
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenStyleModal && (
              <button
                type="button"
                onClick={onOpenStyleModal}
                className="p-2 rounded-xl bg-indigo-400/[0.08] hover:bg-indigo-400/[0.15] text-slate-300 hover:text-[#A5B4FC] transition-colors cursor-pointer"
                title="تخصيص الستايل"
              >
                <Palette className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                showSettings
                  ? "bg-[#A5B4FC]/20 text-[#A5B4FC]"
                  : "bg-indigo-400/[0.08] hover:bg-indigo-400/[0.15] text-slate-300"
              }`}
              title="الإعدادات"
            >
              <Settings className="w-3.5 h-3.5" />
              <span>الإعدادات</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-indigo-400/[0.08] hover:bg-indigo-400/[0.15] text-[#A4A1B8] hover:text-white transition-colors cursor-pointer"
              title={isProcessing ? "إخفاء والمتابعة بالخلفية" : "إغلاق"}
            >
              {isProcessing ? <Minimize2 className="w-4 h-4 text-[#A5B4FC]" /> : <X className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* MODAL BODY */}
        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4 text-xs sm:text-sm">
          {/* COLLAPSIBLE CLEAN SETTINGS PANEL (Hidden by default) */}
          {showSettings && (
            <div className="bg-[#191724] border border-indigo-300/15 rounded-2xl p-3.5 space-y-3.5 animate-fadeIn">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <Server className="w-3.5 h-3.5 text-[#A5B4FC]" />
                  <span>عنوان السيرفر</span>
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={serverUrl}
                    onChange={(e) => handleServerUrlChange(e.target.value)}
                    placeholder="http://192.168.0.159:7861"
                    dir="ltr"
                    className="flex-1 bg-[#100E18] border border-indigo-300/15 rounded-xl px-3 py-1.5 text-xs text-slate-200 font-mono focus:border-[#A5B4FC] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleServerUrlChange(DEFAULT_GRADIO_URL)}
                    className="px-2.5 py-1.5 bg-indigo-400/[0.08] hover:bg-indigo-400/[0.16] text-slate-300 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    افتراضي
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-indigo-300/10 text-xs">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[#A4A1B8]">الحد الأدنى للصمت:</span>
                    <span className="font-mono text-[#A5B4FC] font-bold">{minSilenceDurationMs} ms</span>
                  </div>
                  <input
                    type="range"
                    min={250}
                    max={5000}
                    step={250}
                    value={minSilenceDurationMs}
                    onChange={(e) => setMinSilenceDurationMs(Number(e.target.value))}
                    className="w-full accent-[#A5B4FC]"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[#A4A1B8]">الدقة (Beam Size):</span>
                    <span className="font-mono text-[#A5B4FC] font-bold">{beamSize}</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={beamSize}
                    onChange={(e) => setBeamSize(Number(e.target.value))}
                    className="w-full accent-[#A5B4FC]"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[#A4A1B8]">Best Of:</span>
                    <span className="font-mono text-[#A5B4FC] font-bold">{bestOf}</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={10}
                    value={bestOf}
                    onChange={(e) => setBestOf(Number(e.target.value))}
                    className="w-full accent-[#A5B4FC]"
                  />
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[#A4A1B8]">الحرارة (Temperature):</span>
                    <span className="font-mono text-[#A5B4FC] font-bold">{temperature.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.0}
                    max={1.0}
                    step={0.1}
                    value={temperature}
                    onChange={(e) => setTemperature(Number(e.target.value))}
                    className="w-full accent-[#A5B4FC]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                  <input
                    type="checkbox"
                    checked={vadFilter}
                    onChange={(e) => setVadFilter(e.target.checked)}
                    className="rounded accent-[#A5B4FC] w-3.5 h-3.5"
                  />
                  <span>فلتر الصمت (VAD)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                  <input
                    type="checkbox"
                    checked={wordTimestamps}
                    onChange={(e) => setWordTimestamps(e.target.checked)}
                    className="rounded accent-[#A5B4FC] w-3.5 h-3.5"
                  />
                  <span>توقيت الكلمات</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer text-slate-300">
                  <input
                    type="checkbox"
                    checked={conditionOnPreviousText}
                    onChange={(e) => setConditionOnPreviousText(e.target.checked)}
                    className="rounded accent-[#A5B4FC] w-3.5 h-3.5"
                  />
                  <span>ربط السياق</span>
                </label>
              </div>
            </div>
          )}

          {/* SOURCE MODE TABS (Auto-defaults to Current Player File) */}
          {!isProcessing && (
            <>
              <div className="grid grid-cols-3 gap-1.5 bg-[#100E18] p-1 rounded-2xl border border-indigo-300/15">
                <button
                  type="button"
                  onClick={() => setSourceMode("current")}
                  disabled={!currentFile}
                  className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    sourceMode === "current"
                      ? "bg-[#A5B4FC] text-[#0F0E1A]"
                      : "text-[#A4A1B8] hover:text-white disabled:opacity-30 disabled:cursor-not-allowed"
                  }`}
                >
                  {currentFile?.type === "video" ? <Film className="w-3.5 h-3.5" /> : <Music className="w-3.5 h-3.5" />}
                  <span className="truncate">المقطع الحالي</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSourceMode("upload")}
                  className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    sourceMode === "upload"
                      ? "bg-[#A5B4FC] text-[#0F0E1A]"
                      : "text-[#A4A1B8] hover:text-white"
                  }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span className="truncate">ملف من الجهاز</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSourceMode("youtube")}
                  className={`py-2 px-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    sourceMode === "youtube"
                      ? "bg-rose-600 text-white"
                      : "text-[#A4A1B8] hover:text-white"
                  }`}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span className="truncate">يوتيوب</span>
                </button>
              </div>

              {/* SOURCE CONTENT */}
              {sourceMode === "current" && currentFile && (
                <div className="bg-[#191724] border border-indigo-300/15 rounded-2xl p-3 flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#A5B4FC]/15 text-[#A5B4FC] flex items-center justify-center shrink-0">
                    {currentFile.type === "video" ? <Film className="w-4.5 h-4.5" /> : <Music className="w-4.5 h-4.5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-100 truncate">{currentFile.title}</p>
                    <p className="text-[11px] text-[#736F88] font-mono truncate">{currentFile.originalName}</p>
                  </div>
                </div>
              )}

              {sourceMode === "upload" && (
                <div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="audio/*,video/*,.mp4,.mp3,.wav,.m4a,.webm,.ogg,.mkv,.flac"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        setSelectedLocalFile(e.target.files[0]);
                      }
                    }}
                    className="hidden"
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-2xl p-4 text-center cursor-pointer transition-all ${
                      selectedLocalFile
                        ? "border-emerald-500/50 bg-emerald-950/20"
                        : "border-indigo-300/20 hover:border-[#A5B4FC]/50 bg-[#191724]"
                    }`}
                  >
                    <div className="flex flex-col items-center gap-1.5">
                      <Upload className="w-5 h-5 text-[#A5B4FC]" />
                      {selectedLocalFile ? (
                        <p className="font-bold text-emerald-300 text-xs truncate max-w-xs">
                          {selectedLocalFile.name}
                        </p>
                      ) : (
                        <p className="font-semibold text-slate-300 text-xs">
                          اضغط لاختيار ملف صوت أو فيديو
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {sourceMode === "youtube" && (
                <div className="space-y-3 bg-[#191724] border border-indigo-300/15 rounded-2xl p-3.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={youtubeUrl}
                      onChange={(e) => setYoutubeUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleFetchYouTubeInfo();
                      }}
                      placeholder="https://www.youtube.com/watch?v=..."
                      dir="ltr"
                      className="flex-1 bg-[#100E18] border border-indigo-300/15 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-rose-500 font-mono"
                    />
                    <button
                      type="button"
                      onClick={handleFetchYouTubeInfo}
                      disabled={isLoadingYtInfo || !youtubeUrl.trim()}
                      className="px-3.5 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {isLoadingYtInfo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                      <span>فحص</span>
                    </button>
                  </div>

                  {youtubeInfo && (
                    <div className="pt-2 border-t border-indigo-300/10 space-y-2.5 animate-fadeIn">
                      <div className="flex items-center gap-3">
                        <img
                          src={youtubeInfo.thumbnailUrl}
                          alt={youtubeInfo.title}
                          className="w-20 h-12 rounded-lg object-cover bg-black shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="font-bold text-xs text-slate-100 line-clamp-1">{youtubeInfo.title}</h3>
                          {youtubeInfo.durationFormatted && (
                            <span className="text-[11px] font-mono text-[#A4A1B8]">{youtubeInfo.durationFormatted}</span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                        {((youtubeInfo.qualities && youtubeInfo.qualities.length > 0)
                          ? youtubeInfo.qualities
                          : (youtubeInfo.formats || []).map((f) => ({
                              label: f.resolution,
                              formatId: f.formatId
                            }))
                        ).map((qual) => {
                          const isSelected = selectedFormatId === qual.formatId;
                          return (
                            <button
                              key={qual.formatId}
                              type="button"
                              onClick={() => setSelectedFormatId(qual.formatId)}
                              className={`py-1.5 px-2 rounded-lg text-center border text-xs font-bold transition-all cursor-pointer ${
                                isSelected
                                  ? "bg-rose-600/25 border-rose-500 text-white"
                                  : "bg-[#100E18] border-indigo-300/15 text-slate-300"
                              }`}
                            >
                              {qual.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* COMPACT TARGET SLOT */}
              {sourceMode !== "youtube" && (
                <div className="flex items-center justify-between gap-3 bg-[#191724] border border-indigo-300/15 rounded-2xl px-3.5 py-2.5">
                  <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-[#A5B4FC]" />
                    <span>تعيين كـ:</span>
                  </span>
                  <div className="flex items-center gap-1.5 bg-[#100E18] p-1 rounded-xl border border-indigo-300/15">
                    <button
                      type="button"
                      onClick={() => setTargetTrackSlot("primary")}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        targetTrackSlot === "primary" ? "bg-[#A5B4FC] text-[#0F0E1A]" : "text-[#A4A1B8] hover:text-white"
                      }`}
                    >
                      مسار أساسي
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetTrackSlot("secondary")}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        targetTrackSlot === "secondary" ? "bg-[#A5B4FC] text-[#0F0E1A]" : "text-[#A4A1B8] hover:text-white"
                      }`}
                    >
                      مسار ثانوي
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* SIMPLE CIRCULAR PROGRESS + CLEAN 3-STEP PIPELINE */}
          {isProcessing && (
            <div className="bg-[#191724] border border-indigo-300/15 rounded-2xl p-5 space-y-5 animate-fadeIn">
              {/* Simple Circular Loader */}
              <div className="flex flex-col items-center justify-center text-center gap-2.5">
                <div className="relative flex items-center justify-center">
                  {renderCircularRing(82, 6, displayPercent)}
                  <span className="absolute text-base font-mono font-bold text-white tabular-nums">
                    {displayPercent}%
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-200">
                  {statusMessage || "جاري المعالجة..."}
                </p>
                {downloadedMediaFile && (
                  <span className="text-[11px] font-semibold text-emerald-400">
                    ✓ تم فتح الفيديو — يمكنك إخفاء النافذة والمتابعة
                  </span>
                )}
                <span className="text-[11px] font-mono text-[#A4A1B8] tabular-nums">
                  {formatTimer(elapsedSeconds)}
                </span>
              </div>

              {/* Clean & Minimal 3 Steps */}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-indigo-300/10">
                {[
                  {
                    num: 1,
                    label: sourceMode === "youtube" ? "1. التنزيل" : "1. الرفع",
                    done: step1Done,
                    active: step1Active
                  },
                  {
                    num: 2,
                    label: "2. التجهيز",
                    done: step2Done,
                    active: step2Active
                  },
                  {
                    num: 3,
                    label: "3. التفريغ",
                    done: step3Done,
                    active: step3Active
                  }
                ].map((step) => (
                  <div
                    key={step.num}
                    className={`rounded-xl py-2.5 px-2 flex flex-col items-center gap-1.5 border text-center transition-colors ${
                      step.done
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                        : step.active
                        ? "bg-[#A5B4FC]/15 border-[#A5B4FC]/40 text-white"
                        : "bg-[#100E18]/70 border-indigo-300/10 text-slate-500"
                    }`}
                  >
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${
                        step.done
                          ? "bg-emerald-500 text-white"
                          : step.active
                          ? "bg-[#A5B4FC] text-[#0F0E1A]"
                          : "bg-indigo-400/[0.1] text-[#A4A1B8]"
                      }`}
                    >
                      {step.done ? (
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      ) : step.active ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        step.num
                      )}
                    </div>
                    <span className="text-[11px] font-bold truncate max-w-full">{step.label}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ERROR */}
          {errorMessage && (
            <div className="p-3 bg-rose-950/60 border border-rose-800/70 text-rose-200 rounded-2xl flex items-center gap-2.5 text-xs">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* COMPLETED RESULT */}
          {result && (
            <div className="bg-[#191724] border border-emerald-500/35 rounded-2xl p-3.5 space-y-3 animate-fadeIn">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-400 font-bold text-xs">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>تم التفريغ بنجاح ({parsedCuesCount} جملة)</span>
                </div>
                {downloadedMediaFile && (
                  <span className="text-[10px] px-2 py-0.5 bg-emerald-500/15 text-emerald-300 rounded-md font-bold">
                    ✓ أُضيف للمكتبة
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-[#100E18] p-1 rounded-xl border border-indigo-300/10">
                  <button
                    type="button"
                    onClick={() => setActiveTabResult("text")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      activeTabResult === "text" ? "bg-[#A5B4FC] text-[#0F0E1A]" : "text-[#A4A1B8]"
                    }`}
                  >
                    النص
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTabResult("subtitles")}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      activeTabResult === "subtitles" ? "bg-[#A5B4FC] text-[#0F0E1A]" : "text-[#A4A1B8]"
                    }`}
                  >
                    SRT
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyPlainText}
                    className="px-2.5 py-1 bg-indigo-400/[0.08] hover:bg-indigo-400/[0.16] text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedText ? "تم" : "نسخ"}</span>
                  </button>
                  {result.srtText && (
                    <button
                      type="button"
                      onClick={() => handleDownloadFile(result.srtText, "subtitles.srt", "text/plain")}
                      className="px-2.5 py-1 bg-indigo-400/[0.08] hover:bg-indigo-400/[0.16] text-slate-200 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>SRT</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="bg-[#100E18] border border-indigo-300/10 rounded-xl p-3 max-h-40 overflow-y-auto text-xs text-slate-200 leading-relaxed whitespace-pre-wrap">
                {activeTabResult === "text" ? result.plainText || "لا يوجد نص" : result.srtText || "لا يوجد ملف ترجمة"}
              </div>
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-indigo-300/15 bg-[#191724] flex items-center justify-between gap-2 shrink-0">
          {isProcessing ? (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-[#A5B4FC]/15 hover:bg-[#A5B4FC]/25 text-[#A5B4FC] rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>إخفاء بالخلفية</span>
              </button>
              <button
                type="button"
                onClick={handleCancel}
                className="px-4 py-2 bg-rose-600/90 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                إلغاء
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-indigo-400/[0.08] hover:bg-indigo-400/[0.16] text-slate-300 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                إغلاق
              </button>
              <button
                type="button"
                onClick={handleStartTranscribe}
                disabled={
                  (sourceMode === "youtube" && !youtubeUrl.trim()) ||
                  (sourceMode === "upload" && !selectedLocalFile) ||
                  (sourceMode === "current" && !currentFile)
                }
                className={`px-5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  sourceMode === "youtube"
                    ? "bg-rose-600 hover:bg-rose-500 text-white"
                    : "bg-[#A5B4FC] hover:bg-[#C7D2FE] text-[#0F0E1A]"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{sourceMode === "youtube" ? "تنزيل وتفريغ" : "بدء التفريغ"}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
