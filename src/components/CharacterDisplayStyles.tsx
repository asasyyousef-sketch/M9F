import React, { useState, useEffect } from "react";
import {
  Check,
  X,
  Mic,
  MoreVertical,
  LayoutGrid,
  Eye,
  EyeOff,
  Trash2,
  Loader2
} from "lucide-react";
import { MediaCharacter, SubtitleCue } from "../types";

export type CharacterDisplayStyleId = "style_1" | "style_7";

export interface CharacterDisplayStyleMeta {
  id: CharacterDisplayStyleId;
  num: number;
  title: string;
  subtitle: string;
}

export const CHARACTER_DISPLAY_STYLES: CharacterDisplayStyleMeta[] = [
  {
    id: "style_1",
    num: 1,
    title: "الصورة الجانبية الكبيرة",
    subtitle: "بورتريه دائري كبير على الجانب مع الاسم فوق النص"
  },
  {
    id: "style_7",
    num: 2,
    title: "تجميع المتحدث المتتالي",
    subtitle: "يُبرز صورة المتحدث الكبيرة عند التبديل بخط اتصال عمودي"
  }
];

const TEMP_STYLE_STORAGE_KEY = "media_player_char_display_style_temp";
export const DEFAULT_CHARACTER_DISPLAY_STYLE: CharacterDisplayStyleId = "style_1";

export function loadTempCharacterDisplayStyle(): CharacterDisplayStyleId {
  if (typeof window === "undefined") return DEFAULT_CHARACTER_DISPLAY_STYLE;
  try {
    const raw = localStorage.getItem(TEMP_STYLE_STORAGE_KEY);
    if (raw === "style_1" || raw === "style_7") {
      return raw;
    }
  } catch {}
  return DEFAULT_CHARACTER_DISPLAY_STYLE;
}

export function saveTempCharacterDisplayStyle(styleId: CharacterDisplayStyleId): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(TEMP_STYLE_STORAGE_KEY, styleId);
  } catch {}
}

export interface ResolvedCueSpeaker {
  id: string;
  name: string;
  avatarUrl: string;
}

/* ============================================================================
   STAGE FLOATING SPEAKER BADGE (Shown above subtitle on Audio/Video stage)
   ============================================================================ */
export const StageSpeakerBadge: React.FC<{
  speaker: ResolvedCueSpeaker;
  styleId: CharacterDisplayStyleId;
  isSkyTheme: boolean;
  isRoleplayTurn?: boolean;
}> = ({ speaker, styleId, isSkyTheme, isRoleplayTurn = false }) => {
  const accentRing = isRoleplayTurn
    ? "border-emerald-400 ring-2 ring-emerald-400/50"
    : isSkyTheme
    ? "border-[#5EC6F2]/70"
    : "border-blue-400/70";

  const roleplayPill = isRoleplayTurn ? (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10.5px] font-black shadow-md animate-pulse">
      <span>دورك الآن</span>
    </span>
  ) : null;

  if (styleId === "style_7") {
    return (
      <div dir="rtl" className="flex flex-col items-center gap-1">
        <img
          src={speaker.avatarUrl}
          alt={speaker.name}
          className={`w-12 h-12 rounded-full object-cover border-2 ${accentRing} shadow-[0_4px_18px_rgba(0,0,0,0.75)]`}
        />
        <div className="inline-flex items-center gap-1.5">
          <span className="px-3 py-0.5 rounded-full bg-black/80 backdrop-blur-md border border-white/15 text-xs font-bold text-white shadow">
            {speaker.name}
          </span>
          {roleplayPill}
        </div>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className={`inline-flex items-center gap-2.5 pl-3.5 pr-1.5 py-1 rounded-full bg-black/80 backdrop-blur-md border shadow-2xl ${
        isRoleplayTurn ? "border-emerald-400/70 shadow-emerald-500/20" : "border-white/20"
      }`}
    >
      <img
        src={speaker.avatarUrl}
        alt={speaker.name}
        className={`w-10 h-10 rounded-full object-cover border-2 ${accentRing} shrink-0`}
      />
      <span className="text-xs sm:text-[13px] font-bold text-white leading-none">
        {speaker.name}
      </span>
      {roleplayPill}
    </div>
  );
};

/* ============================================================================
   TRANSCRIPT CUE ROW RENDERER (Style 1 & Style 7)
   ============================================================================ */
export interface TranscriptCueRowProps {
  cue: SubtitleCue;
  speaker: ResolvedCueSpeaker | null;
  isSameSpeakerAsPrev: boolean;
  styleId: CharacterDisplayStyleId;
  isCurrent: boolean;
  activeCueRef: React.RefObject<HTMLDivElement | null>;
  isSkyTheme: boolean;
  isSkyStudio: boolean;
  isSkyMinimal: boolean;
  showCueTimestamps: boolean;
  formattedTime: string;
  textDir: "rtl" | "ltr";
  matchingSecText?: string;
  matchingSecDir?: "rtl" | "ltr";
  showDualSubtitles: boolean;
  isMenuOpen: boolean;
  isRoleplayCharacter?: boolean;
  onSelectCue: () => void;
  onDoubleClickCue: (e: React.MouseEvent) => void;
  onSeekToCue: (e: React.MouseEvent) => void;
  onOpenSpeakerPicker: (e: React.MouseEvent) => void;
  onOpenShadowing: (e: React.MouseEvent) => void;
  onToggleCueMenu: (e: React.MouseEvent<HTMLButtonElement>) => void;
}

export const TranscriptCueRow: React.FC<TranscriptCueRowProps> = ({
  cue,
  speaker,
  isSameSpeakerAsPrev,
  styleId,
  isCurrent,
  activeCueRef,
  isSkyTheme,
  isSkyStudio,
  isSkyMinimal,
  showCueTimestamps,
  formattedTime,
  textDir,
  matchingSecText,
  matchingSecDir,
  showDualSubtitles,
  isMenuOpen,
  isRoleplayCharacter = false,
  onSelectCue,
  onDoubleClickCue,
  onSeekToCue,
  onOpenSpeakerPicker,
  onOpenShadowing,
  onToggleCueMenu
}) => {
  const rowBaseSurface = isRoleplayCharacter && isCurrent
    ? "px-3 py-2.5 rounded-xl bg-emerald-500/18 border border-emerald-400/75 text-white shadow-xs"
    : isRoleplayCharacter
    ? isSkyTheme
      ? "px-3.5 py-2.5 rounded-xl bg-emerald-500/[0.06] hover:bg-emerald-500/[0.11] text-[#E5E7EB] hover:text-white"
      : "px-2.5 py-2.5 rounded-xl border border-emerald-500/25 bg-emerald-950/20 hover:bg-emerald-950/35 text-slate-200 hover:text-white"
    : isSkyStudio
    ? `px-3.5 py-2.5 ${isCurrent ? "bg-[#222831] text-white" : "hover:bg-white/[0.03] text-[#D1D5DB] hover:text-white"}`
    : isSkyMinimal
    ? `px-2 py-2 rounded-xl ${isCurrent ? "bg-white/[0.04] text-white" : "hover:bg-white/[0.02] text-[#D1D5DB] hover:text-white"}`
    : `px-2.5 py-2.5 rounded-xl border ${
        isCurrent
          ? "bg-blue-600/25 border-blue-500/80 text-white shadow-xs"
          : "border-transparent hover:bg-slate-800/80 text-slate-300 hover:text-white"
      }`;

  const timestampBtn = showCueTimestamps ? (
    <button
      type="button"
      onClick={onSeekToCue}
      className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold shrink-0 transition-colors cursor-pointer border ${
        isSkyTheme
          ? isCurrent
            ? "bg-[#5EC6F2] border-[#5EC6F2] text-[#0E171D]"
            : "bg-white/[0.05] text-[#5EC6F2] border-white/[0.08]"
          : isCurrent
          ? "bg-blue-600 border-blue-500 text-white shadow-xs"
          : "bg-slate-950 text-blue-400 group-hover:bg-blue-950 border-slate-800"
      }`}
      title="اضغط للانتقال لهذا التوقيت"
    >
      {formattedTime}
    </button>
  ) : null;

  const actionsGroup = (
    <div className="relative shrink-0 self-center flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={onOpenShadowing}
        className={`p-1.5 rounded-lg transition-colors cursor-pointer flex items-center justify-center border-0 outline-none ${
          isSkyTheme
            ? isCurrent
              ? "text-[#9AA3AF] hover:text-[#5EC6F2]"
              : "text-[#6B7280] hover:text-[#5EC6F2]"
            : "text-slate-400 hover:text-purple-300 hover:bg-purple-500/20"
        }`}
        title="ممارسة الشادوينج والمحاكاة الصوتية (Shadowing)"
      >
        <Mic className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={onToggleCueMenu}
        className={`p-1 rounded-md transition-all cursor-pointer flex items-center justify-center border-0 outline-none ${
          isMenuOpen
            ? isSkyTheme
              ? "bg-[#5EC6F2] text-[#0E171D]"
              : "bg-blue-600 text-white shadow-xs"
            : isSkyTheme
            ? "opacity-60 group-hover:opacity-100 text-[#9AA3AF] hover:text-white hover:bg-white/[0.06]"
            : "hover:bg-slate-700/60 text-slate-400 hover:text-white"
        }`}
        title="خيارات"
      >
        <MoreVertical className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  const mainTextBlock = (
    <>
      <p
        dir="rtl"
        className={`text-right ${
          isSkyTheme ? "text-[13px] sm:text-[13.5px]" : "text-xs"
        } leading-relaxed font-sans font-medium break-words ${
          isCurrent ? "text-white font-semibold" : isSkyTheme ? "text-[#D1D5DB]" : "text-slate-200"
        }`}
      >
        <bdi dir={textDir}>{cue.text}</bdi>
      </p>
      {showDualSubtitles && matchingSecText && (
        <p
          dir="rtl"
          className={`text-right text-[11px] font-medium pt-0.5 break-words ${
            isSkyTheme
              ? "text-[#7DD3FC] border-t border-white/[0.06]"
              : "text-emerald-300 border-t border-slate-700/60"
          }`}
        >
          <bdi dir={matchingSecDir || "rtl"}>{matchingSecText}</bdi>
        </p>
      )}
    </>
  );

  const activeAccentColor = isSkyTheme ? "text-[#5EC6F2]" : "text-blue-300";
  const activeAvatarRing = isCurrent
    ? isSkyTheme
      ? "ring-2 ring-[#5EC6F2] border-[#5EC6F2]"
      : "ring-2 ring-blue-400 border-blue-400"
    : "border-white/15";

  const wrapRow = (extraClass: string, children: React.ReactNode) => (
    <div
      key={cue.id}
      ref={isCurrent ? activeCueRef : null}
      data-active-cue={isCurrent ? "true" : undefined}
      onClick={onSelectCue}
      onDoubleClick={onDoubleClickCue}
      className={`transition-colors duration-150 cursor-pointer group ${rowBaseSurface} ${extraClass}`}
      title="نقرة للانتقال • نقرتان لمحادثة الذكاء الاصطناعي مع الجملة"
    >
      {children}
    </div>
  );

  const roleplayBadge = isRoleplayCharacter ? (
    <span
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black shrink-0 ${
        isCurrent
          ? "bg-emerald-500 text-slate-950 animate-pulse"
          : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
      }`}
    >
      {isCurrent ? "دورك الآن" : "دورك"}
    </span>
  ) : null;

  if (!speaker) {
    return wrapRow("flex items-center justify-between gap-2.5", (
      <>
        {isSkyTheme && (
          <span
            className={`w-[3.5px] self-stretch rounded-full shrink-0 transition-opacity ${
              isCurrent
                ? isRoleplayCharacter
                  ? "bg-emerald-400 opacity-100"
                  : "bg-[#5EC6F2] opacity-100"
                : "bg-transparent opacity-0"
            }`}
          />
        )}
        {timestampBtn}
        <div className="flex-1 min-w-0 space-y-0.5 text-right" dir="rtl">
          {roleplayBadge && <div className="mb-0.5">{roleplayBadge}</div>}
          {mainTextBlock}
        </div>
        {actionsGroup}
      </>
    ));
  }

  /* ==============================================================
     STYLE 7: Grouped Speaker Flow (Big Header on Speaker Switch)
     ============================================================== */
  if (styleId === "style_7") {
    return wrapRow("flex flex-col gap-1.5", (
      <>
        {!isSameSpeakerAsPrev && (
          <div className="flex items-center justify-between gap-2 pt-0.5" dir="rtl">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={onOpenSpeakerPicker}
                className="inline-flex items-center gap-2.5 cursor-pointer min-w-0"
                title="اضغط لتغيير الشخصية أو إزالتها"
              >
                <img
                  src={speaker.avatarUrl}
                  alt={speaker.name}
                  className={`w-11 h-11 rounded-full object-cover border-2 shadow-md ${activeAvatarRing}`}
                />
                <span
                  className={`text-xs sm:text-[13px] font-black truncate ${
                    isCurrent
                      ? isRoleplayCharacter
                        ? "text-emerald-300"
                        : activeAccentColor
                      : "text-white"
                  }`}
                >
                  {speaker.name}
                </span>
              </button>
              {roleplayBadge}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {timestampBtn}
              {actionsGroup}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 w-full" dir="rtl">
          <div
            className={`flex-1 min-w-0 space-y-1 pr-3 mr-4 border-r-2 ${
              isCurrent
                ? isRoleplayCharacter
                  ? "border-emerald-400"
                  : isSkyTheme
                  ? "border-[#5EC6F2]"
                  : "border-blue-400"
                : isRoleplayCharacter
                ? "border-emerald-500/45"
                : "border-white/15"
            }`}
          >
            {isSameSpeakerAsPrev && roleplayBadge && <div className="mb-0.5">{roleplayBadge}</div>}
            {mainTextBlock}
          </div>
          {isSameSpeakerAsPrev && (
            <div className="flex items-center gap-1 shrink-0">
              {timestampBtn}
              {actionsGroup}
            </div>
          )}
        </div>
      </>
    ));
  }

  /* ==============================================================
     STYLE 1: Large Side Circular Portrait (Default)
     ============================================================== */
  return wrapRow("flex items-start justify-between gap-2.5", (
    <>
      {isSkyTheme && (
        <span
          className={`w-[3.5px] self-stretch rounded-full shrink-0 transition-opacity ${
            isCurrent
              ? isRoleplayCharacter
                ? "bg-emerald-400 opacity-100"
                : "bg-[#5EC6F2] opacity-100"
              : "bg-transparent opacity-0"
          }`}
        />
      )}
      <button
        type="button"
        onClick={onOpenSpeakerPicker}
        className="shrink-0 mt-0.5 cursor-pointer rounded-full focus:outline-none"
        title="اضغط لتغيير الشخصية أو إزالتها"
      >
        <img
          src={speaker.avatarUrl}
          alt={speaker.name}
          className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full object-cover border-2 transition-transform group-hover:scale-105 shadow-md ${activeAvatarRing}`}
        />
      </button>

      <div className="flex-1 min-w-0 space-y-1 text-right" dir="rtl">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onOpenSpeakerPicker}
              className={`text-xs font-extrabold truncate cursor-pointer hover:underline ${
                isCurrent
                  ? isRoleplayCharacter
                    ? "text-emerald-300"
                    : activeAccentColor
                  : isSkyTheme
                  ? "text-[#7DD3FC]"
                  : "text-indigo-300"
              }`}
            >
              {speaker.name}
            </button>
            {roleplayBadge}
          </div>
          {timestampBtn}
        </div>
        {mainTextBlock}
      </div>

      {actionsGroup}
    </>
  ));
};

/* ============================================================================
   CHARACTER DISPLAY & VISIBILITY SETTINGS MODAL (2 Styles + Hide / Clear)
   ============================================================================ */
export const CharacterStylePickerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  selectedStyle: CharacterDisplayStyleId;
  onSelectStyle: (styleId: CharacterDisplayStyleId) => void;
  charactersHidden: boolean;
  onToggleCharactersHidden: () => void;
  hasClassifiedCharactersInClip: boolean;
  onClearCharactersFromClip: () => Promise<void>;
  sampleCharacter?: MediaCharacter | null;
  playerTheme?: "classic" | "sky_studio" | "sky_minimal";
}> = ({
  isOpen,
  onClose,
  selectedStyle,
  onSelectStyle,
  charactersHidden,
  onToggleCharactersHidden,
  hasClassifiedCharactersInClip,
  onClearCharactersFromClip,
  sampleCharacter,
  playerTheme = "classic"
}) => {
  const [confirmClearClip, setConfirmClearClip] = useState(false);
  const [isClearingClip, setIsClearingClip] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setConfirmClearClip(false);
      setIsClearingClip(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal";
  const isSkyMinimal = playerTheme === "sky_minimal";

  const previewName = sampleCharacter?.name || "ماركوس";
  const previewAvatar = sampleCharacter?.avatarUrl || "";
  const sampleText = "Guten Morgen! Wie geht es Ihnen heute?";

  const renderAvatarThumb = (shapeClass: string) =>
    previewAvatar ? (
      <img src={previewAvatar} alt={previewName} className={`${shapeClass} object-cover shrink-0`} />
    ) : (
      <div
        className={`${shapeClass} shrink-0 flex items-center justify-center font-black text-xs ${
          isSkyTheme ? "bg-[#5EC6F2]/25 text-[#5EC6F2]" : "bg-indigo-500/30 text-indigo-200"
        }`}
      >
        {previewName.slice(0, 1)}
      </div>
    );

  const renderMiniPreview = (id: CharacterDisplayStyleId) => {
    if (id === "style_7") {
      return (
        <div className="space-y-1.5 text-right">
          <div className="flex items-center gap-2">
            {renderAvatarThumb("w-9 h-9 rounded-full border-2 border-[#5EC6F2]/60")}
            <span className="text-[11px] font-black text-[#5EC6F2] truncate">{previewName}</span>
          </div>
          <div className="text-[10.5px] text-slate-300 pr-2.5 mr-4 border-r-2 border-[#5EC6F2]/70 truncate">
            {sampleText}
          </div>
        </div>
      );
    }

    return (
      <div className="flex items-center gap-2.5">
        {renderAvatarThumb("w-10 h-10 rounded-full border-2 border-[#5EC6F2]/70")}
        <div className="min-w-0 flex-1 text-right">
          <div className="text-[11px] font-extrabold text-[#7DD3FC] truncate">{previewName}</div>
          <div className="text-[10.5px] text-slate-300 truncate">{sampleText}</div>
        </div>
      </div>
    );
  };

  const handleConfirmClear = async () => {
    setIsClearingClip(true);
    try {
      await onClearCharactersFromClip();
      setConfirmClearClip(false);
    } finally {
      setIsClearingClip(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={() => {
        if (!isClearingClip) onClose();
      }}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className={`rounded-3xl max-w-lg w-full shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] text-slate-100 animate-scaleUp ${
          isSkyTheme
            ? isSkyMinimal
              ? "bg-[#121316] border border-white/[0.08]"
              : "bg-[#14171C] border border-white/[0.09]"
            : "bg-slate-900 border border-slate-700/80"
        }`}
      >
        {/* Header */}
        <div
          className={`p-3.5 sm:p-4 flex items-center justify-between shrink-0 ${
            isSkyTheme
              ? isSkyMinimal
                ? "bg-[#121316] border-b border-white/[0.06]"
                : "bg-[#181B20] border-b border-white/[0.07]"
              : "bg-slate-950 border-b border-slate-800"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isSkyTheme
                  ? "bg-[#5EC6F2]/15 text-[#5EC6F2]"
                  : "bg-indigo-600 text-white shadow-md"
              }`}
            >
              <LayoutGrid className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                مظهر وإظهار الشخصيات في المقطع
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                اختر بين الشكلين أو أطفئ الشخصيات من هذا المقطع.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isClearingClip}
            className={`p-1.5 rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
              isSkyTheme
                ? "text-slate-400 hover:text-white bg-white/[0.05] hover:bg-white/[0.1]"
                : "text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-800"
            }`}
            title="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5 custom-scrollbar">
          {/* 1. Two Display Shapes */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-300">شكل عرض الشخصيات:</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CHARACTER_DISPLAY_STYLES.map((styleMeta) => {
                const isSelected = !charactersHidden && selectedStyle === styleMeta.id;
                return (
                  <button
                    key={styleMeta.id}
                    type="button"
                    onClick={() => {
                      if (charactersHidden) {
                        onToggleCharactersHidden();
                      }
                      onSelectStyle(styleMeta.id);
                    }}
                    className={`text-right rounded-2xl p-3 border transition-all cursor-pointer flex flex-col gap-2.5 ${
                      isSelected
                        ? isSkyTheme
                          ? "bg-[#5EC6F2]/12 border-[#5EC6F2] ring-1 ring-[#5EC6F2]/40"
                          : "bg-indigo-600/20 border-indigo-400 ring-1 ring-indigo-400/40"
                        : isSkyTheme
                        ? "bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.07]"
                        : "bg-slate-950/70 hover:bg-slate-800/70 border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-lg text-[11px] font-black flex items-center justify-center shrink-0 ${
                            isSelected
                              ? isSkyTheme
                                ? "bg-[#5EC6F2] text-[#0E171D]"
                                : "bg-indigo-500 text-white"
                              : "bg-white/[0.08] text-slate-300"
                          }`}
                        >
                          {styleMeta.num}
                        </span>
                        <span className="text-xs font-bold text-white truncate">
                          {styleMeta.title}
                        </span>
                      </div>
                      {isSelected && (
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                            isSkyTheme ? "bg-[#5EC6F2] text-[#0E171D]" : "bg-indigo-500 text-white"
                          }`}
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    <div
                      className={`w-full rounded-xl p-2.5 border ${
                        isSkyTheme
                          ? "bg-[#121419] border-white/[0.06]"
                          : "bg-slate-900 border-slate-800"
                      }`}
                    >
                      {renderMiniPreview(styleMeta.id)}
                    </div>

                    <p className="text-[10.5px] text-slate-400 leading-snug">
                      {styleMeta.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Hide / Turn Off Characters in This Clip */}
          <div
            className={`rounded-2xl p-3 border space-y-2 ${
              charactersHidden
                ? "bg-amber-500/10 border-amber-500/40"
                : isSkyTheme
                ? "bg-white/[0.03] border-white/[0.07]"
                : "bg-slate-950/70 border-slate-800"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  {charactersHidden ? (
                    <EyeOff className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <Eye className={`w-4 h-4 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-400"}`} />
                  )}
                  <span>إطفاء عرض الشخصيات في هذا المقطع</span>
                </p>
                <p className="text-[10.5px] text-slate-400 mt-0.5">
                  {charactersHidden
                    ? "الشخصيات مخفية حالياً في هذا المقطع (بدون حذف التصنيف)."
                    : "يخفي صور وأسماء الشخصيات من الجمل والشاشة دون حذفها."}
                </p>
              </div>

              <button
                type="button"
                onClick={onToggleCharactersHidden}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                  charactersHidden
                    ? isSkyTheme
                      ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                      : "bg-indigo-600 hover:bg-indigo-500 text-white"
                    : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/40"
                }`}
              >
                {charactersHidden ? "تشغيل الشخصيات" : "إطفاء الآن"}
              </button>
            </div>
          </div>

          {/* 3. Permanently Clear Characters from This Clip */}
          {hasClassifiedCharactersInClip && (
            <div
              className={`rounded-2xl p-3 border space-y-2 ${
                isSkyTheme
                  ? "bg-rose-500/[0.06] border-rose-500/25"
                  : "bg-rose-950/25 border-rose-500/30"
              }`}
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-rose-200 flex items-center gap-1.5">
                    <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>إلغاء الشخصيات من هذا المقطع نهائياً</span>
                  </p>
                  <p className="text-[10.5px] text-slate-400 mt-0.5">
                    يزيل ربط الشخصيات عن جميع جمل هذا المقطع (دون حذف الشخصيات من المكتبة).
                  </p>
                </div>

                {!confirmClearClip ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearClip(true)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/40 cursor-pointer shrink-0"
                  >
                    إلغاء من المقطع
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isClearingClip}
                      onClick={handleConfirmClear}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer flex items-center gap-1 disabled:opacity-50"
                    >
                      {isClearingClip && <Loader2 className="w-3 h-3 animate-spin" />}
                      <span>تأكيد الإلغاء</span>
                    </button>
                    <button
                      type="button"
                      disabled={isClearingClip}
                      onClick={() => setConfirmClearClip(false)}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                    >
                      تراجع
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className={`p-3.5 sm:p-4 flex justify-end shrink-0 ${
            isSkyTheme
              ? isSkyMinimal
                ? "bg-[#121316] border-t border-white/[0.06]"
                : "bg-[#181B20] border-t border-white/[0.07]"
              : "bg-slate-950 border-t border-slate-800"
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isClearingClip}
            className={`px-5 py-2 rounded-xl text-xs font-black transition-colors cursor-pointer ${
              isSkyTheme
                ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                : "bg-indigo-600 hover:bg-indigo-500 text-white"
            }`}
          >
            تم
          </button>
        </div>
      </div>
    </div>
  );
};
