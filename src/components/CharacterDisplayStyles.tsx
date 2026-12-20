import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  MoreVertical
} from "lucide-react";
import { SubtitleCue } from "../types";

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
}> = ({ speaker, styleId, isSkyTheme }) => {
  const accentRing = isSkyTheme ? "border-[#5EC6F2]/70" : "border-blue-400/70";

  if (styleId === "style_7") {
    return (
      <div dir="rtl" className="flex flex-col items-center gap-1">
        <img
          src={speaker.avatarUrl}
          alt={speaker.name}
          className={`w-12 h-12 rounded-full object-cover border-2 ${accentRing} shadow-[0_4px_18px_rgba(0,0,0,0.75)]`}
        />
        <span className="px-3 py-0.5 rounded-full bg-black/80 backdrop-blur-md border border-white/15 text-xs font-bold text-white shadow">
          {speaker.name}
        </span>
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className="inline-flex items-center gap-2.5 pl-3.5 pr-1.5 py-1 rounded-full bg-black/80 backdrop-blur-md border border-white/20 shadow-2xl"
    >
      <img
        src={speaker.avatarUrl}
        alt={speaker.name}
        className={`w-10 h-10 rounded-full object-cover border-2 ${accentRing} shrink-0`}
      />
      <span className="text-xs sm:text-[13px] font-bold text-white leading-none">
        {speaker.name}
      </span>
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
  onSelectCue,
  onDoubleClickCue,
  onSeekToCue,
  onOpenSpeakerPicker,
  onOpenShadowing,
  onToggleCueMenu
}) => {
  const rowBaseSurface = isSkyStudio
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

  const [allowTextSelect, setAllowTextSelect] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const holdStartRef = useRef<{ x: number; y: number } | null>(null);

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    holdStartRef.current = null;
  };

  useEffect(() => {
    return () => clearHoldTimer();
  }, []);

  const wrapRow = (extraClass: string, children: React.ReactNode) => (
    <div
      key={cue.id}
      ref={isCurrent ? activeCueRef : null}
      data-active-cue={isCurrent ? "true" : undefined}
      onPointerDown={(e) => {
        if ((e.target as HTMLElement)?.closest("button")) return;
        clearHoldTimer();
        holdStartRef.current = { x: e.clientX, y: e.clientY };
        holdTimerRef.current = window.setTimeout(() => {
          holdTimerRef.current = null;
          setAllowTextSelect(true);
        }, 420);
      }}
      onPointerMove={(e) => {
        if (!holdStartRef.current) return;
        const dx = Math.abs(e.clientX - holdStartRef.current.x);
        const dy = Math.abs(e.clientY - holdStartRef.current.y);
        if (dx > 8 || dy > 8) {
          clearHoldTimer();
        }
      }}
      onPointerUp={() => {
        clearHoldTimer();
      }}
      onPointerCancel={() => {
        clearHoldTimer();
      }}
      onPointerLeave={() => {
        clearHoldTimer();
        if (allowTextSelect) {
          const sel = window.getSelection();
          if (!sel || sel.toString().length === 0) {
            setAllowTextSelect(false);
          }
        }
      }}
      onClick={(e) => {
        if (allowTextSelect) {
          const sel = window.getSelection();
          if (sel && sel.toString().length > 0) return;
          setAllowTextSelect(false);
        }
        onSelectCue();
        void e;
      }}
      onDoubleClick={(e) => {
        clearHoldTimer();
        setAllowTextSelect(false);
        try {
          window.getSelection()?.removeAllRanges();
        } catch {}
        onDoubleClickCue(e);
      }}
      className={`transition-colors duration-150 cursor-pointer group ${
        allowTextSelect ? "select-text" : "select-none"
      } ${rowBaseSurface} ${extraClass}`}
    >
      {children}
    </div>
  );

  if (!speaker) {
    return wrapRow("flex items-center justify-between gap-2.5", (
      <>
        {isSkyTheme && (
          <span
            className={`w-[3.5px] self-stretch rounded-full shrink-0 transition-opacity ${
              isCurrent ? "bg-[#5EC6F2] opacity-100" : "bg-transparent opacity-0"
            }`}
          />
        )}
        {timestampBtn}
        <div className="flex-1 min-w-0 space-y-0.5 text-right" dir="rtl">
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
            <button
              type="button"
              onClick={onOpenSpeakerPicker}
              className="inline-flex items-center gap-2.5 cursor-pointer"
              title="اضغط لتغيير الشخصية أو إزالتها"
            >
              <img
                src={speaker.avatarUrl}
                alt={speaker.name}
                className={`w-11 h-11 rounded-full object-cover border-2 shadow-md ${activeAvatarRing}`}
              />
              <span
                className={`text-xs sm:text-[13px] font-black ${
                  isCurrent ? activeAccentColor : "text-white"
                }`}
              >
                {speaker.name}
              </span>
            </button>
            <div className="flex items-center gap-1">
              {timestampBtn}
              {actionsGroup}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 w-full" dir="rtl">
          <div
            className={`flex-1 min-w-0 space-y-1 pr-3 mr-4 border-r-2 ${
              isCurrent
                ? isSkyTheme
                  ? "border-[#5EC6F2]"
                  : "border-blue-400"
                : "border-white/15"
            }`}
          >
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
            isCurrent ? "bg-[#5EC6F2] opacity-100" : "bg-transparent opacity-0"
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
          <button
            type="button"
            onClick={onOpenSpeakerPicker}
            className={`text-xs font-extrabold truncate cursor-pointer hover:underline ${
              isCurrent ? activeAccentColor : isSkyTheme ? "text-[#7DD3FC]" : "text-indigo-300"
            }`}
          >
            {speaker.name}
          </button>
          {timestampBtn}
        </div>
        {mainTextBlock}
      </div>

      {actionsGroup}
    </>
  ));
};
