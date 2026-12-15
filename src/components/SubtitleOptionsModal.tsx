import React, { useState, useEffect } from "react";
import {
  X,
  Languages,
  Subtitles,
  Split,
  Sparkles,
  Mic,
  Upload,
  Download,
  Trash2,
  Check,
  Plus,
  Palette,
  FileText,
  Copy,
  CheckCheck,
  Settings2,
  Layers,
  ArrowRightLeft,
  ArrowRight,
  MoreVertical,
  Star,
  MinusCircle,
  Users
} from "lucide-react";
import { MediaFile } from "../types";

export interface SubtitleOptionsPanelProps {
  currentFile: MediaFile | null;
  activeTrackId: string | null;
  secondaryTrackId: string | null;
  showDualSubtitles: boolean;
  showSubtitlesOverlay: boolean;
  onToggleSubtitlesOverlay: () => void;
  onSelectPrimaryTrack: (id: string | null) => void;
  onSelectSecondaryTrack: (id: string | null) => void;
  onSwapTracks?: () => void;
  onToggleDualSubtitles: () => void;
  onDeleteTrack: (id: string) => void;
  onOpenUploadModal: () => void;
  onOpenGradioModal: () => void;
  onOpenTranslateModal: () => void;
  onOpenCharacterClassifierModal?: () => void;
  onOpenStyleModal: () => void;
  onDownloadSubtitles: (format: "srt" | "vtt" | "txt") => void;
  onCopyTranscript: () => void;
  isCopiedTranscript: boolean;
  selectedAiModel?: string;
  onSelectAiModel?: (modelKey: string) => void;
  onClose?: () => void;
  onBackToTranscript?: () => void;
  isEmbedded?: boolean;
  playerTheme?: "classic" | "sky_studio" | "sky_minimal";
}

export interface SubtitleOptionsModalProps extends SubtitleOptionsPanelProps {
  isOpen: boolean;
}

export const SubtitleOptionsPanel: React.FC<SubtitleOptionsPanelProps> = ({
  currentFile,
  activeTrackId,
  secondaryTrackId,
  showDualSubtitles,
  showSubtitlesOverlay,
  onToggleSubtitlesOverlay,
  onSelectPrimaryTrack,
  onSelectSecondaryTrack,
  onSwapTracks,
  onToggleDualSubtitles,
  onDeleteTrack,
  onOpenUploadModal,
  onOpenGradioModal,
  onOpenTranslateModal,
  onOpenCharacterClassifierModal,
  onOpenStyleModal,
  onDownloadSubtitles,
  onCopyTranscript,
  isCopiedTranscript,
  onClose,
  onBackToTranscript,
  isEmbedded = false,
  playerTheme = "classic"
}) => {
  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal";
  const isSkyMinimal = playerTheme === "sky_minimal";
  const [activeTab, setActiveTab] = useState<"tracks" | "ai" | "tools">("tracks");
  const [trackMenuAnchor, setTrackMenuAnchor] = useState<{
    trackId: string;
    x: number;
    y: number;
    openAbove: boolean;
  } | null>(null);

  useEffect(() => {
    const handleClickOutside = () => {
      setTrackMenuAnchor(null);
    };
    if (trackMenuAnchor) {
      window.addEventListener("click", handleClickOutside);
      window.addEventListener("resize", handleClickOutside);
      window.addEventListener("scroll", handleClickOutside, true);
    }
    return () => {
      window.removeEventListener("click", handleClickOutside);
      window.removeEventListener("resize", handleClickOutside);
      window.removeEventListener("scroll", handleClickOutside, true);
    };
  }, [trackMenuAnchor]);

  const handleToggleTrackMenu = (trackId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (trackMenuAnchor?.trackId === trackId) {
      setTrackMenuAnchor(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const openAbove = rect.bottom + 190 > window.innerHeight;
    const menuWidth = 175;
    let posX = rect.left - (menuWidth - rect.width);
    if (posX < 10) posX = 10;
    if (posX + menuWidth > window.innerWidth - 10) posX = window.innerWidth - menuWidth - 10;

    setTrackMenuAnchor({
      trackId,
      x: posX,
      y: openAbove ? rect.top - 6 : rect.bottom + 6,
      openAbove,
    });
  };

  if (!currentFile) {
    return (
      <div className="p-6 text-center text-slate-400">
        <Languages className="w-8 h-8 text-slate-600 mx-auto mb-2" />
        <p className="text-xs">لم يتم اختيار أي ملف وسائط حالياً</p>
      </div>
    );
  }

  const subtitles = currentFile.subtitles || [];
  const activeTrack = subtitles.find((t) => t.id === activeTrackId) || null;
  const targetMenuTrack = trackMenuAnchor ? subtitles.find((t) => t.id === trackMenuAnchor.trackId) || null : null;

  const panelBgClass = isSkyTheme
    ? isSkyMinimal
      ? "bg-[#121316]"
      : "bg-[#14171C]"
    : "bg-slate-900";

  const cardSurfaceClass = isSkyTheme
    ? isSkyMinimal
      ? "bg-white/[0.03] border border-white/[0.05] rounded-2xl"
      : "bg-[#181B20] border border-white/[0.07] rounded-2xl"
    : "bg-slate-950/60 border border-slate-800 rounded-xl";

  return (
    <div className={`flex flex-col h-full ${panelBgClass} text-slate-100 select-none overflow-hidden`} dir="rtl">
      {/* Navigation Tabs Bar */}
      <div
        className={`grid grid-cols-3 px-2 pt-1.5 gap-1 shrink-0 text-xs font-bold ${
          isSkyTheme
            ? "border-b border-white/[0.06] bg-transparent"
            : "border-b border-slate-800 bg-slate-900"
        }`}
      >
        <button
          onClick={() => setActiveTab("tracks")}
          className={`pb-2 px-1 text-center border-b-2 transition-all flex items-center justify-center gap-1 cursor-pointer ${
            activeTab === "tracks"
              ? isSkyTheme
                ? "border-[#5EC6F2] text-[#5EC6F2] font-bold"
                : "border-indigo-500 text-indigo-400 font-black"
              : isSkyTheme
              ? "border-transparent text-[#9AA3AF] hover:text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">المسارات</span>
          <span
            className={`text-[10px] px-1.5 py-0.2 rounded-md font-mono shrink-0 ${
              isSkyTheme ? "bg-white/[0.08] text-slate-200" : "bg-slate-800"
            }`}
          >
            {subtitles.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab("ai")}
          className={`pb-2 px-1 text-center border-b-2 transition-all flex items-center justify-center gap-1 cursor-pointer ${
            activeTab === "ai"
              ? isSkyTheme
                ? "border-[#5EC6F2] text-[#5EC6F2] font-bold"
                : "border-emerald-500 text-emerald-400 font-black"
              : isSkyTheme
              ? "border-transparent text-[#9AA3AF] hover:text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Sparkles className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-amber-400"}`} />
          <span className="truncate">الذكاء والتفريغ</span>
        </button>

        <button
          onClick={() => setActiveTab("tools")}
          className={`pb-2 px-1 text-center border-b-2 transition-all flex items-center justify-center gap-1 cursor-pointer ${
            activeTab === "tools"
              ? isSkyTheme
                ? "border-[#5EC6F2] text-[#5EC6F2] font-bold"
                : "border-blue-500 text-blue-400 font-black"
              : isSkyTheme
              ? "border-transparent text-[#9AA3AF] hover:text-white"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Settings2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">إضافة وتصدير</span>
        </button>
      </div>

      {/* Tab Body Content */}
      <div className="p-2.5 sm:p-3 overflow-y-auto flex-1 space-y-3 custom-scrollbar text-xs">
        
        {/* ==================================================== */}
        {/* TAB 1: TRACKS */}
        {/* ==================================================== */}
        {activeTab === "tracks" && (
          <div className="space-y-3 animate-fadeIn">
            <div className={`${cardSurfaceClass} p-2.5 sm:p-3 space-y-2`}>
              {subtitles.length === 0 ? (
                <div className="py-4 text-center text-slate-400 space-y-2">
                  <Subtitles className="w-6 h-6 text-slate-600 mx-auto" />
                  <p className="text-xs">لا يوجد مسارات ترجمة لهذا الملف حتى الآن</p>
                  <button
                    onClick={() => {
                      if (onClose) onClose();
                      onOpenUploadModal();
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                      isSkyTheme
                        ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                        : "bg-indigo-600 hover:bg-indigo-500 text-white"
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة ترجمة جديدة</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {subtitles.map((track) => {
                    const isPrimary = activeTrackId === track.id;
                    const isSecondary = secondaryTrackId === track.id && showDualSubtitles;
                    return (
                      <div
                        key={track.id}
                        onClick={() => onSelectPrimaryTrack(track.id)}
                        className={`p-2 sm:p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isSkyTheme
                            ? isPrimary
                              ? "bg-[#5EC6F2]/12 border-[#5EC6F2]/65 text-white"
                              : isSecondary
                              ? "bg-emerald-500/10 border-emerald-400/50 text-slate-100"
                              : "bg-white/[0.03] border-white/[0.06] text-slate-300 hover:bg-white/[0.06]"
                            : isPrimary
                            ? "bg-indigo-600/20 border-indigo-500/80 text-white shadow-xs"
                            : isSecondary
                            ? "bg-emerald-600/15 border-emerald-500/60 text-slate-100"
                            : "bg-slate-900/80 border-slate-800/80 text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                              isSkyTheme
                                ? isPrimary
                                  ? "border-[#5EC6F2] bg-[#5EC6F2] text-[#0E171D]"
                                  : isSecondary
                                  ? "border-emerald-400 bg-emerald-400 text-[#071A12]"
                                  : "border-white/25"
                                : isPrimary
                                ? "border-indigo-400 bg-indigo-500 text-white"
                                : isSecondary
                                ? "border-emerald-400 bg-emerald-500 text-white"
                                : "border-slate-600"
                            }`}
                          >
                            {isPrimary && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            {isSecondary && !isPrimary && <span className="text-[9px] font-black leading-none">2</span>}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold truncate flex items-center gap-1.5 flex-wrap">
                              <span className="truncate">{track.label}</span>
                              {(track.source === "transcribe" || track.label.includes("_TRN_")) && (
                                <span
                                  className={`text-[8.5px] px-1.5 py-0.2 rounded border ${
                                    isSkyTheme
                                      ? "bg-[#5EC6F2]/15 text-[#5EC6F2] border-[#5EC6F2]/30"
                                      : "bg-sky-950/80 text-sky-300 border-sky-500/30"
                                  }`}
                                >
                                  تفريغ
                                </span>
                              )}
                              {track.source === "ai" && !track.label.includes("_TRN_") && (
                                <span className="text-[8.5px] bg-emerald-500/15 text-emerald-300 px-1 py-0.2 rounded border border-emerald-500/30">
                                  AI
                                </span>
                              )}
                              {isPrimary && (
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.2 rounded border ${
                                    isSkyTheme
                                      ? "bg-[#5EC6F2]/20 text-[#5EC6F2] border-[#5EC6F2]/40"
                                      : "bg-indigo-500/25 text-indigo-300 border-indigo-500/30"
                                  }`}
                                >
                                  أساسي
                                </span>
                              )}
                              {isSecondary && (
                                <span className="text-[9px] bg-emerald-500/20 text-emerald-300 font-bold px-1.5 py-0.2 rounded border border-emerald-500/30">
                                  ثانوي
                                </span>
                              )}
                            </p>
                            <p className="text-[10.5px] text-slate-400 truncate mt-0.5">
                              {track.cues.length} جملة • {track.language || "تلقائي"}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={(e) => handleToggleTrackMenu(track.id, e)}
                            className={`p-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center border-0 outline-none ${
                              trackMenuAnchor?.trackId === track.id
                                ? isSkyTheme
                                  ? "bg-[#5EC6F2] text-[#0E171D]"
                                  : "bg-indigo-600 text-white shadow-xs"
                                : isSkyTheme
                                ? "text-[#9AA3AF] hover:text-white hover:bg-white/[0.08]"
                                : "text-slate-400 hover:text-white hover:bg-slate-800"
                            }`}
                            title="خيارات المسار"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  <button
                    onClick={() => {
                      if (onClose) onClose();
                      onOpenUploadModal();
                    }}
                    className={`w-full mt-1.5 py-2 border border-dashed rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                      isSkyTheme
                        ? "bg-white/[0.03] hover:bg-white/[0.07] text-[#5EC6F2] border-white/[0.14]"
                        : "bg-slate-900/60 hover:bg-slate-800 text-indigo-300 hover:text-white border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>إضافة مسار ترجمة جديد</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 2: AI & TRANSCRIPTION HUB */}
        {/* ==================================================== */}
        {activeTab === "ai" && (
          <div className="space-y-3 animate-fadeIn">
            {/* Gemini Arabic Translation */}
            <div
              className={
                isSkyTheme
                  ? `${cardSurfaceClass} p-3.5 space-y-2.5`
                  : "bg-gradient-to-br from-emerald-950/40 to-slate-950 border border-emerald-500/40 rounded-xl p-3 space-y-2.5"
              }
            >
              <div className="flex items-start gap-2.5">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isSkyTheme ? "bg-[#5EC6F2]/15 text-[#5EC6F2]" : "bg-emerald-600 text-white shadow-md"
                  }`}
                >
                  <Sparkles className={`w-4 h-4 ${isSkyTheme ? "text-[#5EC6F2]" : "text-amber-300"}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                    <span>ترجمة المسار للعربية</span>
                    <span
                      className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${
                        isSkyTheme ? "bg-[#5EC6F2]/15 text-[#5EC6F2]" : "bg-emerald-500/20 text-emerald-300"
                      }`}
                    >
                      فوري
                    </span>
                  </h3>
                  <p className="text-[10.5px] text-slate-400 mt-0.5 leading-relaxed">
                    يترجم جميع مقاطع المسار النشط مع الحفاظ الدقيق على التوقيت بالمللي ثانية لإنشاء مسار عربي متزامن.
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  if (onClose) onClose();
                  onOpenTranslateModal();
                }}
                disabled={!activeTrack}
                className={`w-full py-2 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                  isSkyTheme
                    ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                    : "bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-md"
                }`}
              >
                <Sparkles className={`w-3.5 h-3.5 ${isSkyTheme ? "" : "text-amber-300"}`} />
                <span className="truncate">
                  {activeTrack
                    ? `ترجمة (${activeTrack.label}) للعربية`
                    : "يرجى تحديد مسار نشط أولاً"}
                </span>
              </button>
            </div>

            {/* AI Character Classification (Context-Based Speaker Tagging Without Translation) */}
            {onOpenCharacterClassifierModal && (
              <div
                className={
                  isSkyTheme
                    ? `${cardSurfaceClass} p-3.5 space-y-2.5`
                    : "bg-gradient-to-br from-purple-950/40 to-slate-950 border border-purple-500/40 rounded-xl p-3 space-y-2.5"
                }
              >
                <div className="flex items-start gap-2.5">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      isSkyTheme ? "bg-[#5EC6F2]/15 text-[#5EC6F2]" : "bg-purple-600 text-white shadow-md"
                    }`}
                  >
                    <Users className={`w-4 h-4 ${isSkyTheme ? "text-[#5EC6F2]" : "text-purple-100"}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                      <span>تصنيف الشخصيات بالذكاء الاصطناعي</span>
                      <span
                        className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${
                          isSkyTheme ? "bg-[#5EC6F2]/15 text-[#5EC6F2]" : "bg-purple-500/20 text-purple-300"
                        }`}
                      >
                        بدون ترجمة
                      </span>
                    </h3>
                    <p className="text-[10.5px] text-slate-400 mt-0.5 leading-relaxed">
                      يحدد المتحدث لكل جملة من سياق النص باستخدام الشخصيات التي تضيفها وتحددها (صورة واسم).
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => {
                    if (onClose) onClose();
                    onOpenCharacterClassifierModal();
                  }}
                  disabled={!activeTrack}
                  className={`w-full py-2 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                    isSkyTheme
                      ? "bg-white/[0.08] hover:bg-white/[0.14] text-[#5EC6F2] border border-[#5EC6F2]/35"
                      : "bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white shadow-md"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span className="truncate">
                    {activeTrack
                      ? `تصنيف شخصيات (${activeTrack.label})`
                      : "يرجى تحديد مسار نشط أولاً"}
                  </span>
                </button>
              </div>
            )}

            {/* Local Gradio German Whisper STT Server */}
            <div
              className={
                isSkyTheme
                  ? `${cardSurfaceClass} p-3.5 space-y-2.5`
                  : "bg-gradient-to-br from-indigo-950/40 to-slate-950 border border-indigo-500/40 rounded-xl p-3 space-y-2.5"
              }
            >
              <div className="flex items-start gap-2.5">
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                    isSkyTheme ? "bg-[#5EC6F2]/15 text-[#5EC6F2]" : "bg-indigo-600 text-white shadow-md"
                  }`}
                >
                  <Mic className={`w-4 h-4 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-200"}`} />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                    <span>التفريغ الصوتي التلقائي</span>
                    <span
                      className={`text-[9px] px-1.5 py-0.2 rounded-full font-bold ${
                        isSkyTheme ? "bg-white/[0.08] text-slate-300" : "bg-indigo-500/20 text-indigo-300"
                      }`}
                    >
                      Whisper
                    </span>
                  </h3>
                  <p className="text-[10.5px] text-slate-400 mt-0.5 leading-relaxed">
                    تفريغ الفيديو أو الصوت بالكامل واستخراج التوقيتات الألمانية الدقيقة محلياً.
                  </p>
                </div>
              </div>

              <button
                onClick={() => {
                  if (onClose) onClose();
                  onOpenGradioModal();
                }}
                className={`w-full py-2 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                  isSkyTheme
                    ? "bg-white/[0.08] hover:bg-white/[0.14] text-[#5EC6F2] border border-[#5EC6F2]/35"
                    : "bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white shadow-md"
                }`}
              >
                <Mic className="w-3.5 h-3.5" />
                <span>فتح نافذة التفريغ الصوتي</span>
              </button>
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* TAB 3: TOOLS, UPLOAD & EXPORT */}
        {/* ==================================================== */}
        {activeTab === "tools" && (
          <div className="space-y-3 animate-fadeIn">
            {/* Upload or Add Subtitle */}
            <div className={`${cardSurfaceClass} p-3 space-y-2`}>
              <h3 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Plus className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-blue-400"}`} />
                <span>إضافة مسار ترجمة جديد</span>
              </h3>
              
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    if (onClose) onClose();
                    onOpenUploadModal();
                  }}
                  className={`p-2.5 rounded-xl text-right transition-all cursor-pointer flex flex-col gap-0.5 border ${
                    isSkyTheme
                      ? "bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.07]"
                      : "bg-slate-900 hover:bg-slate-850 border-slate-800"
                  }`}
                >
                  <span className={`text-xs font-bold flex items-center gap-1 ${isSkyTheme ? "text-[#5EC6F2]" : "text-blue-400"}`}>
                    <Upload className="w-3.5 h-3.5" />
                    <span>رفع SRT / VTT</span>
                  </span>
                  <span className="text-[9.5px] text-slate-400">
                    ملف متزامن من جهازك
                  </span>
                </button>

                <button
                  onClick={() => {
                    if (onClose) onClose();
                    onOpenUploadModal();
                  }}
                  className={`p-2.5 rounded-xl text-right transition-all cursor-pointer flex flex-col gap-0.5 border ${
                    isSkyTheme
                      ? "bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.07]"
                      : "bg-slate-900 hover:bg-slate-850 border-slate-800"
                  }`}
                >
                  <span className={`text-xs font-bold flex items-center gap-1 ${isSkyTheme ? "text-[#7DD3FC]" : "text-emerald-400"}`}>
                    <FileText className="w-3.5 h-3.5" />
                    <span>لصق نص يدوي</span>
                  </span>
                  <span className="text-[9.5px] text-slate-400">
                    لصق كود SRT مباشرة
                  </span>
                </button>
              </div>
            </div>

            {/* Export & Copy Subtitles */}
            <div className={`${cardSurfaceClass} p-3 space-y-2`}>
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <Download className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-purple-400"}`} />
                  <span>تصدير المسار النشط</span>
                </h3>
                {activeTrack && (
                  <span className="text-[10px] text-slate-400 font-mono truncate max-w-[110px]">
                    {activeTrack.label}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(["srt", "vtt", "txt"] as const).map((fmt) => (
                  <button
                    key={fmt}
                    onClick={() => onDownloadSubtitles(fmt)}
                    disabled={!activeTrack}
                    className={`py-1.5 px-1 rounded-xl text-xs font-bold transition-all text-center cursor-pointer disabled:opacity-40 border ${
                      isSkyTheme
                        ? "bg-white/[0.04] hover:bg-[#5EC6F2]/15 hover:text-[#5EC6F2] border-white/[0.07] text-slate-200"
                        : "bg-slate-900 hover:bg-slate-850 border-slate-800 text-slate-300 hover:text-white"
                    }`}
                  >
                    .{fmt.toUpperCase()}
                  </button>
                ))}
              </div>

              <button
                onClick={onCopyTranscript}
                disabled={!activeTrack}
                className={`w-full py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 border ${
                  isSkyTheme
                    ? "bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.07] text-slate-200 hover:text-white"
                    : "bg-slate-900 hover:bg-slate-850 border-slate-800 text-slate-300 hover:text-white"
                }`}
              >
                {isCopiedTranscript ? (
                  <>
                    <CheckCheck className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-emerald-400"}`} />
                    <span className={isSkyTheme ? "text-[#5EC6F2]" : "text-emerald-400"}>تم نسخ النص للحافظة!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ النص كاملاً للحافظة</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Embedded / Bottom Return Action */}
      {onBackToTranscript && (
        <div
          className={`p-2 sm:p-2.5 flex items-center justify-between shrink-0 ${
            isSkyTheme
              ? isSkyMinimal
                ? "bg-[#121316] border-t border-white/[0.06]"
                : "bg-[#181B20] border-t border-white/[0.07]"
              : "bg-slate-950/95 border-t border-slate-800"
          }`}
        >
          <button
            onClick={onBackToTranscript}
            className={`w-full py-2 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              isSkyTheme
                ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                : "bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm"
            }`}
          >
            <span>العودة لقائمة الجمل والتفريغ</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating Track Options Context Menu */}
      {trackMenuAnchor && targetMenuTrack && (
        <div
          className={`fixed z-[100] min-w-[175px] backdrop-blur-md rounded-2xl p-1.5 shadow-2xl text-right shadow-black/80 ${
            isSkyTheme
              ? "bg-[#1B1E24]/98 border border-white/[0.09]"
              : "bg-slate-900/98 border-0 ring-1 ring-white/10"
          } ${
            trackMenuAnchor.openAbove ? "origin-bottom animate-scaleUp" : "origin-top animate-scaleUp"
          }`}
          style={{
            top: trackMenuAnchor.openAbove ? undefined : `${trackMenuAnchor.y}px`,
            bottom: trackMenuAnchor.openAbove ? `${window.innerHeight - trackMenuAnchor.y}px` : undefined,
            left: `${trackMenuAnchor.x}px`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* 1. خيار الأساسي: تحديد كـ أساسي أو إزالة من الأساسي */}
          {targetMenuTrack.id === activeTrackId ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPrimaryTrack(null);
                setTrackMenuAnchor(null);
              }}
              className={`w-full px-2.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                isSkyTheme
                  ? "hover:bg-white/[0.06] text-amber-300"
                  : "hover:bg-slate-800 text-amber-300 hover:text-amber-200"
              }`}
            >
              <MinusCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>إزالة من الأساسي</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectPrimaryTrack(targetMenuTrack.id);
                setTrackMenuAnchor(null);
              }}
              className={`w-full px-2.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                isSkyTheme
                  ? "hover:bg-white/[0.06] text-slate-200 hover:text-white"
                  : "hover:bg-slate-800 text-slate-200 hover:text-white"
              }`}
            >
              <Check className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-400"}`} />
              <span>تحديد كـ أساسي</span>
            </button>
          )}

          {/* 2. خيار الثانوي: تحديد كـ ثانوي أو إزالة من الثانوي */}
          {targetMenuTrack.id === secondaryTrackId && showDualSubtitles ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectSecondaryTrack(null);
                setTrackMenuAnchor(null);
              }}
              className={`w-full px-2.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                isSkyTheme
                  ? "hover:bg-white/[0.06] text-amber-300"
                  : "hover:bg-slate-800 text-amber-300 hover:text-amber-200"
              }`}
            >
              <MinusCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>إزالة من الثانوي</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectSecondaryTrack(targetMenuTrack.id);
                if (!showDualSubtitles) {
                  onToggleDualSubtitles();
                }
                setTrackMenuAnchor(null);
              }}
              className={`w-full px-2.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                isSkyTheme
                  ? "hover:bg-white/[0.06] text-slate-200 hover:text-white"
                  : "hover:bg-slate-800 text-slate-200 hover:text-white"
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>تحديد كـ ثانوي</span>
            </button>
          )}

          {/* 3. تبديل */}
          {activeTrackId && secondaryTrackId && activeTrackId !== secondaryTrackId && onSwapTracks && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSwapTracks();
                setTrackMenuAnchor(null);
              }}
              className={`w-full px-2.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0 ${
                isSkyTheme
                  ? "hover:bg-white/[0.06] text-slate-200 hover:text-white"
                  : "hover:bg-slate-800 text-slate-200 hover:text-white"
              }`}
            >
              <ArrowRightLeft className={`w-3.5 h-3.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-400"}`} />
              <span>تبديل</span>
            </button>
          )}

          {/* 4. زر الحذف */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteTrack(targetMenuTrack.id);
              setTrackMenuAnchor(null);
            }}
            className="w-full px-2.5 py-2 hover:bg-rose-500/20 text-rose-300 hover:text-rose-200 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 cursor-pointer border-0"
          >
            <Trash2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>حذف المسار</span>
          </button>
        </div>
      )}

    </div>
  );
};

export const SubtitleOptionsModal: React.FC<SubtitleOptionsModalProps> = ({
  isOpen,
  onClose,
  ...panelProps
}) => {
  if (!isOpen || !panelProps.currentFile) return null;

  const theme = panelProps.playerTheme || "classic";
  const isSkyTheme = theme === "sky_studio" || theme === "sky_minimal";
  const isSkyMinimal = theme === "sky_minimal";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`rounded-3xl max-w-xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] text-slate-100 animate-scaleUp ${
          isSkyTheme
            ? isSkyMinimal
              ? "bg-[#121316] border border-white/[0.06]"
              : "bg-[#14171C] border border-white/[0.09]"
            : "bg-slate-900 border border-slate-700/80"
        }`}
      >
        {/* Header */}
        <div
          className={`p-3.5 sm:p-4 flex items-center justify-between shrink-0 ${
            isSkyTheme
              ? isSkyMinimal
                ? "border-b border-white/[0.06] bg-[#121316]"
                : "border-b border-white/[0.07] bg-[#181B20]"
              : "border-b border-slate-800 bg-slate-950"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                isSkyTheme
                  ? "bg-[#5EC6F2]/15 text-[#5EC6F2]"
                  : "bg-indigo-600 text-white shadow-md"
              }`}
            >
              <Languages className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <span>خيارات وإعدادات الترجمة</span>
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border ${
                    isSkyTheme
                      ? "bg-white/[0.06] text-[#5EC6F2] border-white/[0.08]"
                      : "bg-slate-800 text-indigo-400 border-slate-700"
                  }`}
                >
                  {panelProps.currentFile.subtitles?.length || 0} مسار
                </span>
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
              isSkyTheme
                ? "text-slate-400 hover:text-white bg-white/[0.05] hover:bg-white/[0.1]"
                : "text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-800"
            }`}
            title="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Panel Body */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          <SubtitleOptionsPanel {...panelProps} onClose={onClose} />
        </div>
      </div>
    </div>
  );
};
