import React, { useEffect, useState } from "react";
import {
  X,
  RotateCcw,
  Check,
  Copy,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2
} from "lucide-react";
import {
  SubtitleTrackStyleConfig,
  DEFAULT_PRIMARY_STYLE,
  DEFAULT_SECONDARY_STYLE,
  DEFAULT_PRIMARY_FULLSCREEN_STYLE,
  DEFAULT_SECONDARY_FULLSCREEN_STYLE,
  hexToRgba,
  computeSubtitleCSS,
  detectTextDirection
} from "./MediaPlayerWorkspace";

export type SubtitleStyleMode = "normal" | "fullscreen";

export interface SubtitleStylePanelProps {
  primaryStyle: SubtitleTrackStyleConfig;
  secondaryStyle: SubtitleTrackStyleConfig;
  onUpdatePrimaryStyle: (
    style: Partial<SubtitleTrackStyleConfig> | ((prev: SubtitleTrackStyleConfig) => SubtitleTrackStyleConfig)
  ) => void;
  onUpdateSecondaryStyle: (
    style: Partial<SubtitleTrackStyleConfig> | ((prev: SubtitleTrackStyleConfig) => SubtitleTrackStyleConfig)
  ) => void;
  onUpdateBothStyles: (style: Partial<SubtitleTrackStyleConfig>) => void;
  fullscreenPrimaryStyle?: SubtitleTrackStyleConfig;
  fullscreenSecondaryStyle?: SubtitleTrackStyleConfig;
  onUpdateFullscreenPrimaryStyle?: (
    style: Partial<SubtitleTrackStyleConfig> | ((prev: SubtitleTrackStyleConfig) => SubtitleTrackStyleConfig)
  ) => void;
  onUpdateFullscreenSecondaryStyle?: (
    style: Partial<SubtitleTrackStyleConfig> | ((prev: SubtitleTrackStyleConfig) => SubtitleTrackStyleConfig)
  ) => void;
  onUpdateFullscreenBothStyles?: (style: Partial<SubtitleTrackStyleConfig>) => void;
  isFullscreenActive?: boolean;
  isFullscreenOverlay?: boolean;
  onClose?: () => void;
  onSaveAndReturn?: () => void;
  isEmbedded?: boolean;
  activeTrackLabel?: string;
  secondaryTrackLabel?: string;
  samplePrimaryText?: string;
  sampleSecondaryText?: string;
  returnModalName?: string;
  playerTheme?: "classic" | "sky_studio" | "sky_minimal";
}

type StyleTab = "presets" | "appearance" | "position";
type TargetTrack = "primary" | "secondary" | "both";

const TEXT_COLOR_PRESETS = [
  { label: "أبيض", hex: "#ffffff" },
  { label: "أصفر سينمائي", hex: "#facc15" },
  { label: "أصفر فاتح", hex: "#fde047" },
  { label: "رمادي فاتح", hex: "#e5e7eb" },
  { label: "سماوي هادئ", hex: "#7dd3fc" },
  { label: "أسود", hex: "#000000" }
];

const BG_COLOR_PRESETS = [
  { label: "أسود", hex: "#000000" },
  { label: "رمادي داكن", hex: "#18181b" },
  { label: "كحلي داكن", hex: "#0f172a" },
  { label: "أبيض", hex: "#ffffff" }
];

const FONT_FAMILIES: { id: SubtitleTrackStyleConfig["fontFamily"]; label: string }[] = [
  { id: "system", label: "النظام (يوتيوب)" },
  { id: "tajawal", label: "Tajawal" },
  { id: "cairo", label: "Cairo" },
  { id: "amiri", label: "Amiri" },
  { id: "mono", label: "Mono" }
];

const FONT_WEIGHTS: { id: SubtitleTrackStyleConfig["fontWeight"]; label: string }[] = [
  { id: "400", label: "عادي" },
  { id: "500", label: "متوسط" },
  { id: "600", label: "شبه عريض" },
  { id: "700", label: "عريض" }
];

const SHADOW_OPTIONS: { id: SubtitleTrackStyleConfig["textShadow"]; label: string; stroke: boolean }[] = [
  { id: "none", label: "بدون", stroke: false },
  { id: "subtle", label: "ظل خفيف", stroke: false },
  { id: "strong", label: "ظل قوي", stroke: false },
  { id: "outline", label: "حدود سوداء", stroke: true }
];

interface StandardPreset {
  id: string;
  name: string;
  subtitle: string;
  sample: string;
  style: Partial<SubtitleTrackStyleConfig>;
}

const STANDARD_PRESETS: StandardPreset[] = [
  {
    id: "youtube",
    name: "يوتيوب القياسي",
    subtitle: "أبيض على صندوق أسود 75%",
    sample: "نص تجريبي · Abc",
    style: {
      textColor: "#ffffff",
      bgColor: "#000000",
      bgOpacity: 75,
      fontWeight: "500",
      fontFamily: "system",
      textShadow: "none",
      textStroke: false,
      borderRadius: 4,
      paddingX: 10,
      paddingY: 4
    }
  },
  {
    id: "netflix_clean",
    name: "سينما أبيض",
    subtitle: "بدون خلفية مع ظل واضح",
    sample: "نص تجريبي · Abc",
    style: {
      textColor: "#ffffff",
      bgColor: "#000000",
      bgOpacity: 0,
      fontWeight: "600",
      fontFamily: "system",
      textShadow: "strong",
      textStroke: false,
      borderRadius: 4,
      paddingX: 8,
      paddingY: 2
    }
  },
  {
    id: "cinema_yellow",
    name: "كلاسيك أصفر",
    subtitle: "أصفر سينمائي بظل حاد",
    sample: "نص تجريبي · Abc",
    style: {
      textColor: "#facc15",
      bgColor: "#000000",
      bgOpacity: 0,
      fontWeight: "600",
      fontFamily: "system",
      textShadow: "strong",
      textStroke: false,
      borderRadius: 4,
      paddingX: 8,
      paddingY: 2
    }
  },
  {
    id: "broadcast_outline",
    name: "حدود سوداء",
    subtitle: "بدون خلفية مع تحديد حاد",
    sample: "نص تجريبي · Abc",
    style: {
      textColor: "#ffffff",
      bgColor: "#000000",
      bgOpacity: 0,
      fontWeight: "600",
      fontFamily: "system",
      textShadow: "outline",
      textStroke: true,
      borderRadius: 4,
      paddingX: 8,
      paddingY: 2
    }
  },
  {
    id: "solid_black",
    name: "صندوق مصمت",
    subtitle: "أسود كامل للوضوح التام",
    sample: "نص تجريبي · Abc",
    style: {
      textColor: "#ffffff",
      bgColor: "#000000",
      bgOpacity: 100,
      fontWeight: "500",
      fontFamily: "system",
      textShadow: "none",
      textStroke: false,
      borderRadius: 2,
      paddingX: 10,
      paddingY: 4
    }
  },
  {
    id: "high_contrast",
    name: "تباين عالي",
    subtitle: "أسود على خلفية بيضاء",
    sample: "نص تجريبي · Abc",
    style: {
      textColor: "#000000",
      bgColor: "#ffffff",
      bgOpacity: 95,
      fontWeight: "600",
      fontFamily: "system",
      textShadow: "none",
      textStroke: false,
      borderRadius: 4,
      paddingX: 10,
      paddingY: 4
    }
  }
];

function getPresetSwatchStyle(style: Partial<SubtitleTrackStyleConfig>): React.CSSProperties {
  const bgOpacity = style.bgOpacity ?? 0;
  const bg = bgOpacity === 0 ? "transparent" : hexToRgba(style.bgColor || "#000000", bgOpacity / 100);
  let textShadow = "none";
  if (style.textShadow === "subtle") textShadow = "0 1px 3px rgba(0,0,0,0.85)";
  else if (style.textShadow === "strong") textShadow = "0 2px 6px rgba(0,0,0,0.95), 0 1px 2px rgba(0,0,0,0.95)";
  else if (style.textShadow === "outline") {
    textShadow = "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 2px 4px rgba(0,0,0,0.9)";
  }

  return {
    color: style.textColor || "#ffffff",
    backgroundColor: bg,
    fontWeight: style.fontWeight || "500",
    fontSize: "12.5px",
    lineHeight: 1.35,
    padding: bgOpacity === 0 ? "2px 4px" : "3px 8px",
    borderRadius: `${style.borderRadius ?? 4}px`,
    textShadow,
    WebkitTextStroke: style.textStroke ? "0.45px #000000" : "none",
    display: "inline-block"
  };
}

function isPresetActive(current: SubtitleTrackStyleConfig, preset: StandardPreset): boolean {
  const p = preset.style;
  return (
    current.textColor.toLowerCase() === (p.textColor || "").toLowerCase() &&
    current.bgOpacity === p.bgOpacity &&
    (p.bgOpacity === 0 || current.bgColor.toLowerCase() === (p.bgColor || "").toLowerCase()) &&
    current.textShadow === p.textShadow
  );
}

export const SubtitleStylePanel: React.FC<SubtitleStylePanelProps> = ({
  primaryStyle,
  secondaryStyle,
  onUpdatePrimaryStyle,
  onUpdateSecondaryStyle,
  onUpdateBothStyles,
  fullscreenPrimaryStyle,
  fullscreenSecondaryStyle,
  onUpdateFullscreenPrimaryStyle,
  onUpdateFullscreenSecondaryStyle,
  onUpdateFullscreenBothStyles,
  isFullscreenActive = false,
  isFullscreenOverlay = false,
  onClose,
  onSaveAndReturn,
  isEmbedded = false,
  activeTrackLabel,
  secondaryTrackLabel,
  samplePrimaryText,
  sampleSecondaryText,
  playerTheme = "classic"
}) => {
  const hasSeparateFs = Boolean(
    fullscreenPrimaryStyle &&
      fullscreenSecondaryStyle &&
      onUpdateFullscreenPrimaryStyle &&
      onUpdateFullscreenSecondaryStyle &&
      onUpdateFullscreenBothStyles
  );

  const [editMode, setEditMode] = useState<SubtitleStyleMode>(isFullscreenActive && hasSeparateFs ? "fullscreen" : "normal");
  const [targetTrack, setTargetTrack] = useState<TargetTrack>("primary");
  const [activeTab, setActiveTab] = useState<StyleTab>("presets");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);

  useEffect(() => {
    if (hasSeparateFs) {
      setEditMode(isFullscreenActive ? "fullscreen" : "normal");
    }
  }, [isFullscreenActive, hasSeparateFs]);

  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal";
  const isMonoFs = isFullscreenOverlay && isSkyTheme;

  // Active styles for the selected mode (fullscreen vs compact/normal)
  const activePrimary = editMode === "fullscreen" && hasSeparateFs ? fullscreenPrimaryStyle! : primaryStyle;
  const activeSecondary = editMode === "fullscreen" && hasSeparateFs ? fullscreenSecondaryStyle! : secondaryStyle;
  const currentStyle = targetTrack === "secondary" ? activeSecondary : activePrimary;

  const updateCurrent = (patch: Partial<SubtitleTrackStyleConfig>) => {
    if (editMode === "fullscreen" && hasSeparateFs) {
      if (targetTrack === "primary") onUpdateFullscreenPrimaryStyle!(patch);
      else if (targetTrack === "secondary") onUpdateFullscreenSecondaryStyle!(patch);
      else onUpdateFullscreenBothStyles!(patch);
    } else {
      if (targetTrack === "primary") onUpdatePrimaryStyle(patch);
      else if (targetTrack === "secondary") onUpdateSecondaryStyle(patch);
      else onUpdateBothStyles(patch);
    }
  };

  const handleCopyToOtherMode = () => {
    if (!hasSeparateFs) return;
    if (editMode === "fullscreen") {
      onUpdatePrimaryStyle({ ...fullscreenPrimaryStyle!, fontSize: Math.max(14, Math.min(24, Math.round(fullscreenPrimaryStyle!.fontSize * 0.68))) });
      onUpdateSecondaryStyle({ ...fullscreenSecondaryStyle!, fontSize: Math.max(12, Math.min(22, Math.round(fullscreenSecondaryStyle!.fontSize * 0.68))) });
    } else {
      onUpdateFullscreenPrimaryStyle!({ ...primaryStyle, fontSize: Math.max(20, Math.min(40, Math.round(primaryStyle.fontSize * 1.45))) });
      onUpdateFullscreenSecondaryStyle!({ ...secondaryStyle, fontSize: Math.max(18, Math.min(36, Math.round(secondaryStyle.fontSize * 1.45))) });
    }
    setCopiedNotice(true);
    window.setTimeout(() => setCopiedNotice(false), 1600);
  };

  const handleReset = () => {
    if (editMode === "fullscreen" && hasSeparateFs) {
      if (targetTrack === "primary") onUpdateFullscreenPrimaryStyle!(DEFAULT_PRIMARY_FULLSCREEN_STYLE);
      else if (targetTrack === "secondary") onUpdateFullscreenSecondaryStyle!(DEFAULT_SECONDARY_FULLSCREEN_STYLE);
      else {
        onUpdateFullscreenPrimaryStyle!(DEFAULT_PRIMARY_FULLSCREEN_STYLE);
        onUpdateFullscreenSecondaryStyle!(DEFAULT_SECONDARY_FULLSCREEN_STYLE);
      }
    } else {
      if (targetTrack === "primary") onUpdatePrimaryStyle(DEFAULT_PRIMARY_STYLE);
      else if (targetTrack === "secondary") onUpdateSecondaryStyle(DEFAULT_SECONDARY_STYLE);
      else {
        onUpdatePrimaryStyle(DEFAULT_PRIMARY_STYLE);
        onUpdateSecondaryStyle(DEFAULT_SECONDARY_STYLE);
      }
    }
  };

  const activeSegmentClass = isMonoFs
    ? "bg-white text-black"
    : isSkyTheme
    ? "bg-[#5EC6F2] text-[#0D1117]"
    : "bg-blue-500 text-white";

  const inactiveSegmentClass = isMonoFs
    ? "text-white/70 hover:text-white"
    : "text-slate-400 hover:text-white";

  const sliderAccentClass = isMonoFs
    ? "accent-white"
    : isSkyTheme
    ? "accent-[#5EC6F2]"
    : "accent-blue-500";

  const primarySample = samplePrimaryText?.trim() || "Das ist ein Beispielsatz.";
  const secondarySample = sampleSecondaryText?.trim() || "هذه جملة ترجمة تجريبية.";

  const surfaceTrackClass = isMonoFs
    ? "bg-white/[0.08]"
    : isSkyTheme
    ? "bg-white/[0.05]"
    : "bg-slate-800/80";

  const activeBorderClass = isMonoFs
    ? "border-white/75"
    : isSkyTheme
    ? "border-[#5EC6F2]"
    : "border-blue-400";

  const subtleBorderClass = isMonoFs
    ? "border-white/[0.1]"
    : isSkyTheme
    ? "border-white/[0.08]"
    : "border-slate-700/70";

  const doneButtonClass = isMonoFs
    ? "bg-white text-black hover:bg-white/90"
    : isSkyTheme
    ? "bg-[#5EC6F2] text-[#0D1117] hover:bg-[#7DD3FC]"
    : "bg-blue-500 text-white hover:bg-blue-400";

  return (
    <div className="flex flex-col h-full min-h-0 text-white select-none" dir="rtl">
      {/* Header (hidden only when embedded sidebar provides its own outer header) */}
      {!isEmbedded && (
        <div className={`px-4 py-3 flex items-center justify-between border-b shrink-0 ${subtleBorderClass}`}>
          <h3 className="text-sm font-bold tracking-tight text-white">ستايل الترجمة</h3>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق"
              className="w-7 h-7 rounded-full flex items-center justify-center text-white/70 hover:text-white hover:bg-white/[0.1] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Live Preview Strip (shown only in normal modal / embedded mode; fullscreen shows the real video subtitle live!) */}
      {!isFullscreenOverlay && (
        <div className={`px-4 pt-3 pb-2 shrink-0 border-b ${subtleBorderClass}`}>
          <div className="relative w-full min-h-[76px] rounded-xl bg-gradient-to-b from-neutral-800/80 via-neutral-900 to-black flex flex-col items-center justify-center gap-1 px-3 py-2.5 overflow-hidden border border-white/[0.06]">
            {(targetTrack === "primary" || targetTrack === "both") && (
              <div
                dir={
                  activePrimary.direction === "rtl"
                    ? "rtl"
                    : activePrimary.direction === "ltr"
                    ? "ltr"
                    : detectTextDirection(primarySample)
                }
                style={computeSubtitleCSS(activePrimary, false, editMode === "fullscreen" ? 0.65 : 0.85, primarySample)}
              >
                <span className="line-clamp-1">{primarySample}</span>
              </div>
            )}
            {(targetTrack === "secondary" || targetTrack === "both") && (
              <div
                dir={
                  activeSecondary.direction === "rtl"
                    ? "rtl"
                    : activeSecondary.direction === "ltr"
                    ? "ltr"
                    : detectTextDirection(secondarySample)
                }
                style={computeSubtitleCSS(activeSecondary, false, editMode === "fullscreen" ? 0.65 : 0.85, secondarySample)}
              >
                <span className="line-clamp-1">{secondarySample}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mode Switcher (Compact vs Fullscreen) + Track Switcher */}
      <div className="px-4 pt-3 pb-2 space-y-2.5 shrink-0">
        {hasSeparateFs && (
          <div className="flex items-center gap-2">
            <div className={`flex-1 grid grid-cols-2 p-0.5 rounded-xl ${surfaceTrackClass}`}>
              <button
                type="button"
                onClick={() => setEditMode("normal")}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-[10px] text-[11px] font-semibold transition-colors cursor-pointer ${
                  editMode === "normal" ? activeSegmentClass : inactiveSegmentClass
                }`}
              >
                <Minimize2 className="w-3 h-3" />
                <span>الوضع المصغّر</span>
              </button>
              <button
                type="button"
                onClick={() => setEditMode("fullscreen")}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-[10px] text-[11px] font-semibold transition-colors cursor-pointer ${
                  editMode === "fullscreen" ? activeSegmentClass : inactiveSegmentClass
                }`}
              >
                <Maximize2 className="w-3 h-3" />
                <span>ملء الشاشة</span>
              </button>
            </div>
            <button
              type="button"
              onClick={handleCopyToOtherMode}
              title={editMode === "fullscreen" ? "نسخ الإعدادات إلى الوضع المصغّر" : "نسخ الإعدادات إلى ملء الشاشة"}
              className={`h-[30px] px-2.5 rounded-xl text-[11px] font-medium flex items-center gap-1 shrink-0 transition-colors cursor-pointer border ${subtleBorderClass} ${
                copiedNotice ? "text-emerald-300 border-emerald-400/40 bg-emerald-500/10" : "text-white/70 hover:text-white hover:bg-white/[0.06]"
              }`}
            >
              {copiedNotice ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span className="hidden sm:inline">{copiedNotice ? "نُسخ" : "نسخ للآخر"}</span>
            </button>
          </div>
        )}

        {/* Track selector */}
        <div className="flex items-center gap-1.5">
          {([
            { id: "primary", label: activeTrackLabel ? "الأولى" : "الترجمة الأولى" },
            { id: "secondary", label: secondaryTrackLabel ? "الثانية" : "الترجمة الثانية" },
            { id: "both", label: "كلاهما" }
          ] as const).map((item) => {
            const active = targetTrack === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTargetTrack(item.id)}
                className={`flex-1 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer border ${
                  active
                    ? `${activeBorderClass} bg-white/[0.09] text-white`
                    : `${subtleBorderClass} text-white/60 hover:text-white hover:bg-white/[0.04]`
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* 3 Clean Section Tabs */}
        <div className={`grid grid-cols-3 border-b ${subtleBorderClass}`}>
          {([
            { id: "presets", label: "القوالب" },
            { id: "appearance", label: "المظهر" },
            { id: "position", label: "الموضع" }
          ] as const).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-2 text-xs font-semibold transition-colors cursor-pointer relative ${
                  active ? "text-white" : "text-white/50 hover:text-white/80"
                }`}
              >
                {tab.label}
                {active && (
                  <span
                    className={`absolute bottom-0 inset-x-4 h-[2px] rounded-full ${
                      isMonoFs ? "bg-white" : isSkyTheme ? "bg-[#5EC6F2]" : "bg-blue-400"
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-4 custom-scrollbar">
        {activeTab === "presets" && (
          <div className="grid grid-cols-2 gap-2.5">
            {STANDARD_PRESETS.map((preset) => {
              const selected = isPresetActive(currentStyle, preset);
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => updateCurrent(preset.style)}
                  className={`group rounded-xl overflow-hidden text-right border transition-all cursor-pointer ${
                    selected
                      ? `${activeBorderClass} bg-white/[0.07]`
                      : `${subtleBorderClass} bg-white/[0.02] hover:bg-white/[0.05] hover:border-white/25`
                  }`}
                >
                  <div className="h-14 w-full bg-gradient-to-br from-neutral-700/80 via-neutral-800 to-neutral-900 flex items-center justify-center px-2">
                    <span style={getPresetSwatchStyle(preset.style)}>{preset.sample}</span>
                  </div>
                  <div className="px-2.5 py-2 flex items-center justify-between gap-1">
                    <div className="min-w-0">
                      <div className="text-[11.5px] font-semibold text-white truncate">{preset.name}</div>
                      <div className="text-[10px] text-white/50 truncate">{preset.subtitle}</div>
                    </div>
                    {selected && <Check className="w-3.5 h-3.5 shrink-0 text-white" />}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {activeTab === "appearance" && (
          <div className="space-y-4">
            {/* Font Size */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/80 font-medium">حجم الخط</span>
                <span className="text-white font-semibold tabular-nums" dir="ltr">{currentStyle.fontSize}px</span>
              </div>
              <input
                type="range"
                min={editMode === "fullscreen" ? 16 : 12}
                max={editMode === "fullscreen" ? 48 : 34}
                step={1}
                value={currentStyle.fontSize}
                onChange={(e) => updateCurrent({ fontSize: Number(e.target.value) })}
                className={`w-full h-1.5 bg-white/15 rounded-full appearance-none cursor-pointer ${sliderAccentClass}`}
              />
            </div>

            {/* Text Color */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/80 font-medium">لون النص</span>
                <label className="text-[11px] text-white/50 hover:text-white cursor-pointer flex items-center gap-1.5">
                  <span>مخصص</span>
                  <input
                    type="color"
                    value={currentStyle.textColor}
                    onChange={(e) => updateCurrent({ textColor: e.target.value })}
                    className="w-5 h-5 rounded border border-white/20 bg-transparent cursor-pointer p-0"
                  />
                </label>
              </div>
              <div className="flex items-center gap-2">
                {TEXT_COLOR_PRESETS.map((c) => {
                  const active = currentStyle.textColor.toLowerCase() === c.hex.toLowerCase();
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.label}
                      onClick={() => updateCurrent({ textColor: c.hex })}
                      style={{ backgroundColor: c.hex }}
                      className={`w-7 h-7 rounded-full cursor-pointer transition-transform border ${
                        active ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#141414] border-white" : "border-white/25 hover:scale-105"
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Background Opacity + Color */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-white/80 font-medium">شفافية الخلفية</span>
                <span className="text-white font-semibold tabular-nums" dir="ltr">{currentStyle.bgOpacity}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={currentStyle.bgOpacity}
                onChange={(e) => updateCurrent({ bgOpacity: Number(e.target.value) })}
                className={`w-full h-1.5 bg-white/15 rounded-full appearance-none cursor-pointer ${sliderAccentClass}`}
              />
              {currentStyle.bgOpacity > 0 && (
                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    {BG_COLOR_PRESETS.map((c) => {
                      const active = currentStyle.bgColor.toLowerCase() === c.hex.toLowerCase();
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          title={c.label}
                          onClick={() => updateCurrent({ bgColor: c.hex })}
                          style={{ backgroundColor: c.hex }}
                          className={`w-6 h-6 rounded-full cursor-pointer transition-transform border ${
                            active ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#141414] border-white" : "border-white/25 hover:scale-105"
                          }`}
                        />
                      );
                    })}
                  </div>
                  <label className="text-[11px] text-white/50 hover:text-white cursor-pointer flex items-center gap-1.5">
                    <span>لون آخر</span>
                    <input
                      type="color"
                      value={currentStyle.bgColor}
                      onChange={(e) => updateCurrent({ bgColor: e.target.value })}
                      className="w-5 h-5 rounded border border-white/20 bg-transparent cursor-pointer p-0"
                    />
                  </label>
                </div>
              )}
            </div>

            {/* Text Shadow / Outline */}
            <div className="space-y-2">
              <span className="text-xs text-white/80 font-medium block">تأثير النص</span>
              <div className="grid grid-cols-4 gap-1.5">
                {SHADOW_OPTIONS.map((opt) => {
                  const active = currentStyle.textShadow === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateCurrent({ textShadow: opt.id, textStroke: opt.stroke })}
                      className={`py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                        active
                          ? `${activeBorderClass} bg-white/[0.1] text-white`
                          : `${subtleBorderClass} text-white/60 hover:text-white hover:bg-white/[0.04]`
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Font Family & Weight */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <label className="text-xs text-white/80 font-medium block">الخط</label>
                <select
                  value={currentStyle.fontFamily}
                  onChange={(e) => updateCurrent({ fontFamily: e.target.value as SubtitleTrackStyleConfig["fontFamily"] })}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-xs text-white border bg-[#1b1b1e] outline-none cursor-pointer ${subtleBorderClass}`}
                >
                  {FONT_FAMILIES.map((f) => (
                    <option key={f.id} value={f.id} className="bg-[#1b1b1e] text-white">
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-white/80 font-medium block">السماكة</label>
                <select
                  value={currentStyle.fontWeight}
                  onChange={(e) => updateCurrent({ fontWeight: e.target.value as SubtitleTrackStyleConfig["fontWeight"] })}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-xs text-white border bg-[#1b1b1e] outline-none cursor-pointer ${subtleBorderClass}`}
                >
                  {FONT_WEIGHTS.map((w) => (
                    <option key={w.id} value={w.id} className="bg-[#1b1b1e] text-white">
                      {w.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {activeTab === "position" && (
          <div className="space-y-4">
            {/* Vertical Placement */}
            <div className="space-y-2">
              <span className="text-xs text-white/80 font-medium block">الموقع</span>
              <div className={`grid grid-cols-3 p-0.5 rounded-xl ${surfaceTrackClass}`}>
                {([
                  { id: "bottom", label: "أسفل" },
                  { id: "center", label: "وسط" },
                  { id: "top", label: "أعلى" }
                ] as const).map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    onClick={() => updateCurrent({ position: pos.id })}
                    className={`py-1.5 rounded-[10px] text-xs font-medium transition-colors cursor-pointer ${
                      currentStyle.position === pos.id ? activeSegmentClass : inactiveSegmentClass
                    }`}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Vertical Offset */}
            {currentStyle.position !== "center" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white/80 font-medium">
                    {currentStyle.position === "top" ? "المسافة من الأعلى" : "المسافة من الأسفل"}
                  </span>
                  <span className="text-white font-semibold tabular-nums" dir="ltr">{currentStyle.offsetY}px</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={140}
                  step={2}
                  value={currentStyle.offsetY}
                  onChange={(e) => updateCurrent({ offsetY: Number(e.target.value) })}
                  className={`w-full h-1.5 bg-white/15 rounded-full appearance-none cursor-pointer ${sliderAccentClass}`}
                />
              </div>
            )}

            {/* Alignment & Direction */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1.5">
                <span className="text-xs text-white/80 font-medium block">المحاذاة</span>
                <div className={`grid grid-cols-3 p-0.5 rounded-lg ${surfaceTrackClass}`}>
                  {([
                    { id: "right", Icon: AlignRight },
                    { id: "center", Icon: AlignCenter },
                    { id: "left", Icon: AlignLeft }
                  ] as const).map(({ id, Icon }) => {
                    const active = (currentStyle.textAlign || "center") === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateCurrent({ textAlign: id })}
                        className={`py-1.5 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                          active ? activeSegmentClass : inactiveSegmentClass
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs text-white/80 font-medium block">الاتجاه</span>
                <div className={`grid grid-cols-3 p-0.5 rounded-lg ${surfaceTrackClass}`}>
                  {([
                    { id: "auto", label: "تلقائي" },
                    { id: "rtl", label: "RTL" },
                    { id: "ltr", label: "LTR" }
                  ] as const).map((dir) => {
                    const active = (currentStyle.direction || "auto") === dir.id;
                    return (
                      <button
                        key={dir.id}
                        type="button"
                        onClick={() => updateCurrent({ direction: dir.id })}
                        className={`py-1.5 rounded-md text-[10.5px] font-medium transition-colors cursor-pointer ${
                          active ? activeSegmentClass : inactiveSegmentClass
                        }`}
                      >
                        {dir.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Collapsible Advanced Spacing */}
            <div className={`border-t pt-3 ${subtleBorderClass}`}>
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="w-full flex items-center justify-between text-xs text-white/65 hover:text-white transition-colors cursor-pointer"
              >
                <span className="font-medium">تفاصيل الصندوق والتباعد</span>
                {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showAdvanced && (
                <div className="mt-3 space-y-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-white/70">استدارة الزوايا</span>
                      <span className="tabular-nums text-white/90" dir="ltr">{currentStyle.borderRadius ?? 4}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={18}
                      step={1}
                      value={currentStyle.borderRadius ?? 4}
                      onChange={(e) => updateCurrent({ borderRadius: Number(e.target.value) })}
                      className={`w-full h-1.5 bg-white/15 rounded-full appearance-none cursor-pointer ${sliderAccentClass}`}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-white/70">حشوة أفقية</span>
                        <span className="tabular-nums text-white/90" dir="ltr">{currentStyle.paddingX ?? 10}px</span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={28}
                        step={1}
                        value={currentStyle.paddingX ?? 10}
                        onChange={(e) => updateCurrent({ paddingX: Number(e.target.value) })}
                        className={`w-full h-1.5 bg-white/15 rounded-full appearance-none cursor-pointer ${sliderAccentClass}`}
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-white/70">حشوة رأسية</span>
                        <span className="tabular-nums text-white/90" dir="ltr">{currentStyle.paddingY ?? 4}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={16}
                        step={1}
                        value={currentStyle.paddingY ?? 4}
                        onChange={(e) => updateCurrent({ paddingY: Number(e.target.value) })}
                        className={`w-full h-1.5 bg-white/15 rounded-full appearance-none cursor-pointer ${sliderAccentClass}`}
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-white/70">ارتفاع السطر</span>
                      <span className="tabular-nums text-white/90" dir="ltr">{(currentStyle.lineHeight ?? 1.35).toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={1.1}
                      max={2.0}
                      step={0.05}
                      value={currentStyle.lineHeight ?? 1.35}
                      onChange={(e) => updateCurrent({ lineHeight: Number(e.target.value) })}
                      className={`w-full h-1.5 bg-white/15 rounded-full appearance-none cursor-pointer ${sliderAccentClass}`}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Single Clean Footer */}
      <div className={`px-4 py-2.5 border-t flex items-center justify-between gap-2 shrink-0 ${subtleBorderClass}`}>
        <button
          type="button"
          onClick={handleReset}
          className="px-2.5 py-1.5 rounded-lg text-[11.5px] font-medium text-white/60 hover:text-white hover:bg-white/[0.06] flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>إعادة ضبط</span>
        </button>

        {(onSaveAndReturn || onClose) && (
          <button
            type="button"
            onClick={onSaveAndReturn || onClose}
            className={`px-5 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${doneButtonClass}`}
          >
            تم
          </button>
        )}
      </div>
    </div>
  );
};

export interface SubtitleStyleModalProps extends SubtitleStylePanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SubtitleStyleModal: React.FC<SubtitleStyleModalProps> = ({
  isOpen,
  onClose,
  isFullscreenOverlay = false,
  playerTheme = "classic",
  ...panelProps
}) => {
  if (!isOpen) return null;

  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal";

  // Fullscreen Overlay: floating translucent drawer inside playerSectionRef so the live video & subtitles stay clearly visible!
  if (isFullscreenOverlay) {
    return (
      <div
        className="absolute inset-0 z-[80] pointer-events-auto"
        onClick={onClose}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-14 sm:top-16 right-3 sm:right-4 w-[310px] sm:w-[340px] max-w-[calc(100%-24px)] max-h-[calc(100%-76px)] rounded-2xl overflow-hidden flex flex-col bg-[#121212]/82 backdrop-blur-2xl border border-white/[0.12] shadow-2xl"
        >
          <SubtitleStylePanel
            {...panelProps}
            isFullscreenOverlay={true}
            isFullscreenActive={true}
            playerTheme={playerTheme}
            onClose={onClose}
            onSaveAndReturn={onClose}
          />
        </div>
      </div>
    );
  }

  // Normal / Compact Mode: calm centered modal
  return (
    <div
      className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-[430px] max-h-[86vh] rounded-2xl overflow-hidden flex flex-col shadow-2xl border ${
          isSkyTheme
            ? "bg-[#14171C] border-white/[0.1]"
            : "bg-slate-900 border-slate-700/80"
        }`}
      >
        <SubtitleStylePanel
          {...panelProps}
          isFullscreenOverlay={false}
          playerTheme={playerTheme}
          onClose={onClose}
          onSaveAndReturn={onClose}
        />
      </div>
    </div>
  );
};
