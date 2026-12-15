import React from "react";
import {
  Check,
  X,
  Mic,
  MoreVertical,
  RotateCcw,
  LayoutGrid,
  Sparkles
} from "lucide-react";
import { MediaCharacter, SubtitleCue } from "../types";

export type CharacterDisplayStyleId =
  | "style_1"
  | "style_2"
  | "style_3"
  | "style_4"
  | "style_5"
  | "style_6"
  | "style_7"
  | "style_8"
  | "style_9"
  | "style_10";

export interface CharacterDisplayStyleMeta {
  id: CharacterDisplayStyleId;
  num: number;
  title: string;
  subtitle: string;
}

export const CHARACTER_DISPLAY_STYLES: CharacterDisplayStyleMeta[] = [
  { id: "style_1", num: 1, title: "الصورة الجانبية الكبيرة", subtitle: "بورتريه دائري كبير على الجانب مع الاسم فوق النص" },
  { id: "style_2", num: 2, title: "بطاقة البورتريه الطولية", subtitle: "صورة مستطيلة طولية بارزة وإطار متدرج" },
  { id: "style_3", num: 3, title: "شريط المتحدث العلوي", subtitle: "ترويسة علوية واضحة تجمع الصورة والاسم والفاصل" },
  { id: "style_4", num: 4, title: "فقاعة الدردشة الحوارية", subtitle: "تصميم محادثة مع صورة كبيرة خارج فقاعة الجملة" },
  { id: "style_5", num: 5, title: "عمود السيناريو المسرحي", subtitle: "عمود مخصص للشخصية بصورة كبيرة والاسم تحتها" },
  { id: "style_6", num: 6, title: "الإضاءة الزجاجية البارزة", subtitle: "بطاقة زجاجية مع توهج ناعم حول صورة المتحدث" },
  { id: "style_7", num: 7, title: "تجميع المتحدث المتتالي", subtitle: "يُبرز رأس الشخصية عند التبديل بخط اتصال عمودي" },
  { id: "style_8", num: 8, title: "الإطار المربع المعماري", subtitle: "صورة مربعة بحواف أنيقة وشارة اسم نظيفة" },
  { id: "style_9", num: 9, title: "شريط السينما والدبلجة", subtitle: "شريط سينمائي داكن مع صورة كبيرة ومؤشر جانبي" },
  { id: "style_10", num: 10, title: "الكبسولة العريضة البارزة", subtitle: "كبسولة بارزة تتداخل معها صورة كبيرة دائرية" }
];

const TEMP_STYLE_STORAGE_KEY = "media_player_char_display_style_temp";
export const DEFAULT_CHARACTER_DISPLAY_STYLE: CharacterDisplayStyleId = "style_1";

export function loadTempCharacterDisplayStyle(): CharacterDisplayStyleId {
  if (typeof window === "undefined") return DEFAULT_CHARACTER_DISPLAY_STYLE;
  try {
    const raw = localStorage.getItem(TEMP_STYLE_STORAGE_KEY);
    if (raw && CHARACTER_DISPLAY_STYLES.some((s) => s.id === raw)) {
      return raw as CharacterDisplayStyleId;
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

export function clearTempCharacterDisplayStyle(): CharacterDisplayStyleId {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(TEMP_STYLE_STORAGE_KEY);
    } catch {}
  }
  return DEFAULT_CHARACTER_DISPLAY_STYLE;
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
  const accentText = isSkyTheme ? "text-[#7DD3FC]" : "text-blue-300";

  if (styleId === "style_2") {
    return (
      <div
        dir="rtl"
        className="inline-flex items-center gap-2.5 pl-3.5 pr-2 py-1.5 rounded-2xl bg-black/80 backdrop-blur-md border border-white/20 shadow-2xl"
      >
        <img
          src={speaker.avatarUrl}
          alt={speaker.name}
          className={`w-10 h-12 rounded-xl object-cover border-2 ${accentRing} shrink-0 shadow-md`}
        />
        <span className="text-xs sm:text-sm font-black text-white leading-tight">
          {speaker.name}
        </span>
      </div>
    );
  }

  if (styleId === "style_5" || styleId === "style_7") {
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

  if (styleId === "style_8") {
    return (
      <div
        dir="rtl"
        className="inline-flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-black/80 backdrop-blur-md border border-white/20 shadow-xl"
      >
        <img
          src={speaker.avatarUrl}
          alt={speaker.name}
          className={`w-10 h-10 rounded-lg object-cover border ${accentRing} shrink-0`}
        />
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-xs ${isSkyTheme ? "bg-[#5EC6F2]" : "bg-blue-400"}`} />
          <span className="text-xs font-extrabold text-white">{speaker.name}</span>
        </div>
      </div>
    );
  }

  if (styleId === "style_9") {
    return (
      <div
        dir="rtl"
        className={`inline-flex items-center gap-2.5 pl-4 pr-2 py-1.5 rounded-xl bg-gradient-to-l from-black/85 via-slate-900/85 to-black/75 backdrop-blur-md border-r-4 ${
          isSkyTheme ? "border-r-[#5EC6F2]" : "border-r-blue-500"
        } border border-white/15 shadow-2xl`}
      >
        <img
          src={speaker.avatarUrl}
          alt={speaker.name}
          className="w-11 h-11 rounded-xl object-cover border border-white/25 shrink-0"
        />
        <span className={`text-xs sm:text-sm font-black ${accentText}`}>{speaker.name}</span>
      </div>
    );
  }

  if (styleId === "style_10") {
    return (
      <div
        dir="rtl"
        className="inline-flex items-center gap-2.5 pl-4 pr-1.5 py-1 rounded-full bg-black/80 backdrop-blur-md border border-white/25 shadow-2xl"
      >
        <img
          src={speaker.avatarUrl}
          alt={speaker.name}
          className={`w-11 h-11 rounded-full object-cover border-2 ${accentRing} shrink-0 shadow`}
        />
        <span className="text-xs sm:text-sm font-black text-white">{speaker.name}</span>
      </div>
    );
  }

  // Styles 1, 3, 4, 6 default elevated stage badge with large crisp portrait
  return (
    <div
      dir="rtl"
      className="inline-flex items-center gap-2.5 pl-3.5 pr-1.5 py-1 rounded-full bg-black/80 backdrop-blur-md border border-white/20 shadow-2xl"
    >
      <img
        src={speaker.avatarUrl}
        alt={speaker.name}
        className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover border-2 ${accentRing} shrink-0`}
      />
      <span className="text-xs sm:text-[13px] font-bold text-white leading-none">
        {speaker.name}
      </span>
    </div>
  );
};

/* ============================================================================
   TRANSCRIPT CUE ROW RENDERER (Supports all 10 cohesive character layouts)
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

  // Helper to wrap row with shared listeners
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

  // If no speaker is assigned, render clean standard row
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
     STYLE 1: Large Side Circular Portrait (Default)
     ============================================================== */
  if (styleId === "style_1") {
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
  }

  /* ==============================================================
     STYLE 2: Editorial Tall Portrait Card
     ============================================================== */
  if (styleId === "style_2") {
    return wrapRow("flex items-start justify-between gap-3", (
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
          className={`shrink-0 rounded-2xl overflow-hidden border-2 p-0.5 transition-transform group-hover:scale-[1.03] cursor-pointer shadow-lg ${
            isCurrent
              ? isSkyTheme
                ? "border-[#5EC6F2] bg-[#5EC6F2]/15"
                : "border-blue-400 bg-blue-500/20"
              : "border-white/15 bg-white/[0.04]"
          }`}
          title="اضغط لتغيير الشخصية أو إزالتها"
        >
          <img
            src={speaker.avatarUrl}
            alt={speaker.name}
            className="w-12 h-14 sm:w-14 sm:h-16 rounded-xl object-cover"
          />
        </button>

        <div className="flex-1 min-w-0 space-y-1 text-right" dir="rtl">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onOpenSpeakerPicker}
              className={`px-2 py-0.5 rounded-md text-[11px] font-black cursor-pointer ${
                isSkyTheme
                  ? "bg-[#5EC6F2]/15 text-[#7DD3FC] border border-[#5EC6F2]/30"
                  : "bg-indigo-500/20 text-indigo-200 border border-indigo-400/30"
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
  }

  /* ==============================================================
     STYLE 3: Wide Top Speaker Header Banner
     ============================================================== */
  if (styleId === "style_3") {
    return wrapRow("flex flex-col gap-2", (
      <>
        <div className="flex items-center justify-between gap-2 w-full" dir="rtl">
          <button
            type="button"
            onClick={onOpenSpeakerPicker}
            className={`inline-flex items-center gap-2.5 pl-3 pr-1 py-1 rounded-xl border transition-colors cursor-pointer min-w-0 ${
              isSkyTheme
                ? "bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08]"
                : "bg-slate-900/90 hover:bg-slate-800 border-slate-700/80"
            }`}
            title="اضغط لتغيير الشخصية"
          >
            <img
              src={speaker.avatarUrl}
              alt={speaker.name}
              className={`w-9 h-9 rounded-lg object-cover border shrink-0 ${activeAvatarRing}`}
            />
            <span className={`text-xs font-extrabold truncate ${isCurrent ? activeAccentColor : "text-white"}`}>
              {speaker.name}
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            {timestampBtn}
            {actionsGroup}
          </div>
        </div>

        <div
          className={`w-full space-y-1 text-right pr-2 border-r-2 ${
            isCurrent
              ? isSkyTheme
                ? "border-[#5EC6F2]"
                : "border-blue-400"
              : "border-white/10"
          }`}
          dir="rtl"
        >
          {mainTextBlock}
        </div>
      </>
    ));
  }

  /* ==============================================================
     STYLE 4: Chat Dialogue Bubble (Large Avatar Outside Speech Bubble)
     ============================================================== */
  if (styleId === "style_4") {
    return wrapRow("flex items-start gap-2.5", (
      <>
        <button
          type="button"
          onClick={onOpenSpeakerPicker}
          className="shrink-0 mt-1 cursor-pointer"
          title="اضغط لتغيير الشخصية"
        >
          <img
            src={speaker.avatarUrl}
            alt={speaker.name}
            className={`w-11 h-11 rounded-full object-cover border-2 shadow-md ${activeAvatarRing}`}
          />
        </button>

        <div className="flex-1 min-w-0 space-y-1 text-right" dir="rtl">
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={onOpenSpeakerPicker}
              className={`text-[11px] font-extrabold truncate cursor-pointer ${
                isCurrent ? activeAccentColor : isSkyTheme ? "text-[#9AA3AF]" : "text-slate-300"
              }`}
            >
              {speaker.name}
            </button>
            <div className="flex items-center gap-1">
              {timestampBtn}
              {actionsGroup}
            </div>
          </div>

          <div
            className={`px-3 py-2 rounded-2xl rounded-tr-sm border space-y-1 ${
              isCurrent
                ? isSkyTheme
                  ? "bg-[#5EC6F2]/14 border-[#5EC6F2]/45"
                  : "bg-blue-600/20 border-blue-400/50"
                : isSkyTheme
                ? "bg-white/[0.04] border-white/[0.07]"
                : "bg-slate-900/80 border-slate-700/70"
            }`}
          >
            {mainTextBlock}
          </div>
        </div>
      </>
    ));
  }

  /* ==============================================================
     STYLE 5: Stage Script Split Column (Dedicated Speaker Column)
     ============================================================== */
  if (styleId === "style_5") {
    return wrapRow("flex items-stretch justify-between gap-2.5", (
      <>
        <button
          type="button"
          onClick={onOpenSpeakerPicker}
          className={`w-16 sm:w-20 shrink-0 flex flex-col items-center justify-center gap-1 p-1.5 rounded-xl border transition-colors cursor-pointer ${
            isCurrent
              ? isSkyTheme
                ? "bg-[#5EC6F2]/14 border-[#5EC6F2]/45"
                : "bg-blue-600/20 border-blue-400/50"
              : isSkyTheme
              ? "bg-white/[0.03] border-white/[0.07] hover:bg-white/[0.07]"
              : "bg-slate-900/70 border-slate-700/60 hover:bg-slate-800"
          }`}
          title="اضغط لتغيير الشخصية"
        >
          <img
            src={speaker.avatarUrl}
            alt={speaker.name}
            className={`w-11 h-11 rounded-full object-cover border-2 ${activeAvatarRing}`}
          />
          <span className={`text-[10px] font-bold truncate max-w-full text-center leading-tight ${
            isCurrent ? activeAccentColor : "text-slate-200"
          }`}>
            {speaker.name}
          </span>
        </button>

        <div className="flex-1 min-w-0 flex flex-col justify-center space-y-1 text-right" dir="rtl">
          {timestampBtn && <div className="flex justify-end">{timestampBtn}</div>}
          {mainTextBlock}
        </div>

        {actionsGroup}
      </>
    ));
  }

  /* ==============================================================
     STYLE 6: Glass Speaker Spotlight (Soft Glow Portrait)
     ============================================================== */
  if (styleId === "style_6") {
    return wrapRow(
      `rounded-2xl border backdrop-blur-md my-1 mx-1 ${
        isCurrent
          ? isSkyTheme
            ? "!bg-[#5EC6F2]/12 border-[#5EC6F2]/50 shadow-[0_0_20px_rgba(94,198,242,0.14)]"
            : "!bg-indigo-600/20 border-indigo-400/60 shadow-[0_0_20px_rgba(99,102,241,0.18)]"
          : isSkyTheme
          ? "bg-white/[0.025] border-white/[0.06]"
          : "bg-slate-900/65 border-slate-700/60"
      } flex items-center justify-between gap-3`,
      (
        <>
          <button
            type="button"
            onClick={onOpenSpeakerPicker}
            className="shrink-0 relative cursor-pointer"
            title="اضغط لتغيير الشخصية"
          >
            <img
              src={speaker.avatarUrl}
              alt={speaker.name}
              className={`w-12 h-12 rounded-2xl object-cover border-2 shadow-xl ${activeAvatarRing}`}
            />
          </button>

          <div className="flex-1 min-w-0 space-y-1 text-right" dir="rtl">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={onOpenSpeakerPicker}
                className={`text-xs font-black cursor-pointer ${
                  isCurrent ? "text-white" : isSkyTheme ? "text-[#7DD3FC]" : "text-indigo-300"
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
      )
    );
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
              className="inline-flex items-center gap-2.5 cursor-pointer group/sp"
              title="اضغط لتغيير الشخصية"
            >
              <img
                src={speaker.avatarUrl}
                alt={speaker.name}
                className={`w-11 h-11 rounded-full object-cover border-2 shadow-md ${activeAvatarRing}`}
              />
              <span className={`text-xs sm:text-[13px] font-black ${
                isCurrent ? activeAccentColor : "text-white"
              }`}>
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
     STYLE 8: Modern Architectural Square Frame
     ============================================================== */
  if (styleId === "style_8") {
    return wrapRow("flex items-start justify-between gap-3", (
      <>
        <button
          type="button"
          onClick={onOpenSpeakerPicker}
          className={`shrink-0 p-0.5 rounded-xl border-2 cursor-pointer transition-transform group-hover:scale-105 ${
            isCurrent
              ? isSkyTheme
                ? "border-[#5EC6F2]"
                : "border-blue-400"
              : "border-white/15"
          }`}
          title="اضغط لتغيير الشخصية"
        >
          <img
            src={speaker.avatarUrl}
            alt={speaker.name}
            className="w-12 h-12 rounded-lg object-cover"
          />
        </button>

        <div className="flex-1 min-w-0 space-y-1 text-right" dir="rtl">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onOpenSpeakerPicker}
              className="inline-flex items-center gap-1.5 cursor-pointer min-w-0"
            >
              <span className={`w-2 h-2 rounded-xs shrink-0 ${isSkyTheme ? "bg-[#5EC6F2]" : "bg-blue-400"}`} />
              <span className="text-xs font-extrabold text-white truncate">{speaker.name}</span>
            </button>
            {timestampBtn}
          </div>
          {mainTextBlock}
        </div>

        {actionsGroup}
      </>
    ));
  }

  /* ==============================================================
     STYLE 9: Cinema Dubbing Cast Card
     ============================================================== */
  if (styleId === "style_9") {
    return wrapRow(
      `border-r-4 ${
        isCurrent
          ? isSkyTheme
            ? "border-r-[#5EC6F2] bg-gradient-to-l from-[#5EC6F2]/14 to-transparent"
            : "border-r-blue-500 bg-gradient-to-l from-blue-600/20 to-transparent"
          : "border-r-white/15"
      } flex items-center justify-between gap-3`,
      (
        <>
          <button
            type="button"
            onClick={onOpenSpeakerPicker}
            className="shrink-0 cursor-pointer"
            title="اضغط لتغيير الشخصية"
          >
            <img
              src={speaker.avatarUrl}
              alt={speaker.name}
              className={`w-12 h-12 rounded-xl object-cover border shadow-lg ${activeAvatarRing}`}
            />
          </button>

          <div className="flex-1 min-w-0 space-y-1 text-right" dir="rtl">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={onOpenSpeakerPicker}
                className={`text-xs font-black cursor-pointer ${
                  isCurrent ? activeAccentColor : "text-slate-100"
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
      )
    );
  }

  /* ==============================================================
     STYLE 10: Bold Hero Capsule Header
     ============================================================== */
  return wrapRow("flex flex-col gap-2", (
    <>
      <div className="flex items-center justify-between gap-2 w-full" dir="rtl">
        <button
          type="button"
          onClick={onOpenSpeakerPicker}
          className={`inline-flex items-center gap-2.5 pl-4 pr-1 py-0.5 rounded-full border cursor-pointer transition-colors min-w-0 ${
            isCurrent
              ? isSkyTheme
                ? "bg-[#5EC6F2]/18 border-[#5EC6F2]/55 text-white"
                : "bg-indigo-600/30 border-indigo-400/60 text-white"
              : isSkyTheme
              ? "bg-white/[0.06] hover:bg-white/[0.11] border-white/[0.1] text-slate-100"
              : "bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-100"
          }`}
          title="اضغط لتغيير الشخصية"
        >
          <img
            src={speaker.avatarUrl}
            alt={speaker.name}
            className={`w-10 h-10 rounded-full object-cover border-2 shrink-0 shadow ${activeAvatarRing}`}
          />
          <span className="text-xs font-black truncate">{speaker.name}</span>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          {timestampBtn}
          {actionsGroup}
        </div>
      </div>

      <div className="w-full space-y-1 text-right pr-1" dir="rtl">
        {mainTextBlock}
      </div>
    </>
  ));
};

/* ============================================================================
   TEMPORARY STYLE PICKER MODAL (10 Visual Previews - Local Temporary Choice)
   ============================================================================ */
export const CharacterStylePickerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  selectedStyle: CharacterDisplayStyleId;
  onSelectStyle: (styleId: CharacterDisplayStyleId) => void;
  onResetTempStyle: () => void;
  sampleCharacter?: MediaCharacter | null;
  playerTheme?: "classic" | "sky_studio" | "sky_minimal";
}> = ({
  isOpen,
  onClose,
  selectedStyle,
  onSelectStyle,
  onResetTempStyle,
  sampleCharacter,
  playerTheme = "classic"
}) => {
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
    switch (id) {
      case "style_1":
        return (
          <div className="flex items-center gap-2.5">
            {renderAvatarThumb("w-9 h-9 rounded-full border-2 border-[#5EC6F2]/70")}
            <div className="min-w-0 flex-1 text-right">
              <div className="text-[11px] font-extrabold text-[#7DD3FC] truncate">{previewName}</div>
              <div className="text-[10px] text-slate-300 truncate">{sampleText}</div>
            </div>
          </div>
        );
      case "style_2":
        return (
          <div className="flex items-center gap-2.5">
            {renderAvatarThumb("w-9 h-11 rounded-xl border-2 border-[#5EC6F2]/60")}
            <div className="min-w-0 flex-1 text-right space-y-1">
              <span className="inline-block px-1.5 py-0.5 rounded bg-[#5EC6F2]/15 text-[#7DD3FC] text-[10px] font-black">
                {previewName}
              </span>
              <div className="text-[10px] text-slate-300 truncate">{sampleText}</div>
            </div>
          </div>
        );
      case "style_3":
        return (
          <div className="space-y-1.5 text-right">
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-white/[0.06] border border-white/10">
              {renderAvatarThumb("w-6 h-6 rounded-md")}
              <span className="text-[10.5px] font-bold text-white">{previewName}</span>
            </div>
            <div className="text-[10px] text-slate-300 pr-2 border-r-2 border-[#5EC6F2] truncate">{sampleText}</div>
          </div>
        );
      case "style_4":
        return (
          <div className="flex items-start gap-2">
            {renderAvatarThumb("w-8 h-8 rounded-full border border-white/25")}
            <div className="flex-1 min-w-0 text-right">
              <div className="text-[10px] font-bold text-slate-400 mb-0.5">{previewName}</div>
              <div className="px-2 py-1 rounded-xl rounded-tr-xs bg-[#5EC6F2]/15 border border-[#5EC6F2]/35 text-[10px] text-slate-100 truncate">
                {sampleText}
              </div>
            </div>
          </div>
        );
      case "style_5":
        return (
          <div className="flex items-center gap-2">
            <div className="w-12 shrink-0 flex flex-col items-center gap-0.5 p-1 rounded-lg bg-white/[0.05] border border-white/10">
              {renderAvatarThumb("w-7 h-7 rounded-full")}
              <span className="text-[9px] font-bold text-[#7DD3FC] truncate max-w-full">{previewName}</span>
            </div>
            <div className="text-[10px] text-slate-300 truncate flex-1 text-right">{sampleText}</div>
          </div>
        );
      case "style_6":
        return (
          <div className="flex items-center gap-2.5 p-1.5 rounded-xl bg-white/[0.04] border border-[#5EC6F2]/40 shadow-[0_0_12px_rgba(94,198,242,0.12)]">
            {renderAvatarThumb("w-9 h-9 rounded-xl border border-[#5EC6F2]/70")}
            <div className="min-w-0 flex-1 text-right">
              <div className="text-[10.5px] font-black text-white truncate">{previewName}</div>
              <div className="text-[10px] text-slate-300 truncate">{sampleText}</div>
            </div>
          </div>
        );
      case "style_7":
        return (
          <div className="space-y-1 text-right">
            <div className="flex items-center gap-2">
              {renderAvatarThumb("w-8 h-8 rounded-full border border-[#5EC6F2]/60")}
              <span className="text-[10.5px] font-black text-[#5EC6F2]">{previewName}</span>
            </div>
            <div className="text-[10px] text-slate-300 pr-2 mr-3 border-r-2 border-[#5EC6F2]/70 truncate">
              {sampleText}
            </div>
          </div>
        );
      case "style_8":
        return (
          <div className="flex items-center gap-2.5">
            {renderAvatarThumb("w-9 h-9 rounded-lg border-2 border-white/25")}
            <div className="min-w-0 flex-1 text-right">
              <div className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-xs bg-[#5EC6F2]" />
                <span className="text-[10.5px] font-extrabold text-white truncate">{previewName}</span>
              </div>
              <div className="text-[10px] text-slate-300 truncate">{sampleText}</div>
            </div>
          </div>
        );
      case "style_9":
        return (
          <div className="flex items-center gap-2.5 pr-2 border-r-4 border-r-[#5EC6F2] bg-gradient-to-l from-[#5EC6F2]/12 to-transparent py-1 rounded-l-lg">
            {renderAvatarThumb("w-9 h-9 rounded-xl border border-white/20")}
            <div className="min-w-0 flex-1 text-right">
              <div className="text-[10.5px] font-black text-[#7DD3FC] truncate">{previewName}</div>
              <div className="text-[10px] text-slate-300 truncate">{sampleText}</div>
            </div>
          </div>
        );
      case "style_10":
        return (
          <div className="space-y-1.5 text-right">
            <div className="inline-flex items-center gap-2 pl-3 pr-0.5 py-0.5 rounded-full bg-[#5EC6F2]/18 border border-[#5EC6F2]/45">
              {renderAvatarThumb("w-7 h-7 rounded-full border border-white/30")}
              <span className="text-[10.5px] font-black text-white">{previewName}</span>
            </div>
            <div className="text-[10px] text-slate-300 truncate">{sampleText}</div>
          </div>
        );
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className={`rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] text-slate-100 animate-scaleUp ${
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
              <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 flex-wrap">
                <span>أشكال عرض الشخصيات (10 خيارات)</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                    isSkyTheme
                      ? "bg-[#5EC6F2]/15 text-[#5EC6F2]"
                      : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  إعداد مؤقت للمعاينة والاختيار
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                اختر أي شكل ليظهر فوراً بحجم صورة أكبر ووضوح أعلى في قائمة الجمل وشاشة المشغل.
              </p>
            </div>
          </div>

          <button
            type="button"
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

        {/* 10 Visual Style Cards */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 custom-scrollbar">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CHARACTER_DISPLAY_STYLES.map((styleMeta) => {
              const isSelected = selectedStyle === styleMeta.id;
              return (
                <button
                  key={styleMeta.id}
                  type="button"
                  onClick={() => onSelectStyle(styleMeta.id)}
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

                  {/* Live Visual Mini-Preview */}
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

        {/* Footer */}
        <div
          className={`p-3.5 sm:p-4 flex items-center justify-between gap-2 shrink-0 ${
            isSkyTheme
              ? isSkyMinimal
                ? "bg-[#121316] border-t border-white/[0.06]"
                : "bg-[#181B20] border-t border-white/[0.07]"
              : "bg-slate-950 border-t border-slate-800"
          }`}
        >
          <button
            type="button"
            onClick={onResetTempStyle}
            className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
              isSkyTheme
                ? "bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 border border-white/[0.08]"
                : "bg-slate-800 hover:bg-slate-700 text-slate-300"
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إرجاع الافتراضي</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className={`px-5 py-2 rounded-xl text-xs font-black transition-colors cursor-pointer flex items-center gap-1.5 ${
              isSkyTheme
                ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                : "bg-indigo-600 hover:bg-indigo-500 text-white"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>اعتماد الشكل المختار</span>
          </button>
        </div>
      </div>
    </div>
  );
};
