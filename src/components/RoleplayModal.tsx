import React from "react";
import { Drama, X, Check, VolumeX, Volume1, Users, Sparkles, Power } from "lucide-react";

export interface ClipRoleplaySpeaker {
  id: string;
  name: string;
  avatarUrl: string;
  cueCount: number;
}

export interface RoleplayModalProps {
  isOpen: boolean;
  onClose: () => void;
  clipSpeakers: ClipRoleplaySpeaker[];
  selectedRoleplayCharId: string | null;
  onSelectRoleplayCharId: (charId: string | null) => void;
  roleplayMuteMode: "mute" | "whisper";
  onChangeRoleplayMuteMode: (mode: "mute" | "whisper") => void;
  onOpenCharacterClassifier: () => void;
  playerTheme?: "classic" | "sky_studio" | "sky_minimal";
}

export const RoleplayModal: React.FC<RoleplayModalProps> = ({
  isOpen,
  onClose,
  clipSpeakers,
  selectedRoleplayCharId,
  onSelectRoleplayCharId,
  roleplayMuteMode,
  onChangeRoleplayMuteMode,
  onOpenCharacterClassifier,
  playerTheme = "classic"
}) => {
  if (!isOpen) return null;

  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal";
  const isSkyMinimal = playerTheme === "sky_minimal";
  const activeSpeaker = clipSpeakers.find((s) => s.id === selectedRoleplayCharId) || null;

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className={`rounded-3xl max-w-md w-full shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] text-slate-100 animate-scaleUp ${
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
                activeSpeaker
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
                  : isSkyTheme
                  ? "bg-[#5EC6F2]/15 text-[#5EC6F2]"
                  : "bg-indigo-600 text-white shadow-md"
              }`}
            >
              <Drama className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                وضع تمثيل الأدوار (Roleplay)
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                اختر شخصيتك ليُكتم صوتها تلقائياً أثناء دورك وتقرأها بصوتك.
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4 custom-scrollbar">
          {clipSpeakers.length === 0 ? (
            <div className="py-6 px-3 text-center space-y-3">
              <div
                className={`w-12 h-12 rounded-2xl mx-auto flex items-center justify-center ${
                  isSkyTheme ? "bg-[#5EC6F2]/15 text-[#5EC6F2]" : "bg-indigo-500/20 text-indigo-300"
                }`}
              >
                <Users className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-xs sm:text-sm font-bold text-white">
                  لا توجد شخصيات مصنفة في هذا المقطع بعد
                </p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  صنّف الجمل بالذكاء الاصطناعي أو يدوياً أولاً لتتمكن من اختيار شخصية وأداء دورها.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCharacterClassifier();
                }}
                className={`px-4 py-2.5 rounded-xl text-xs font-black inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  isSkyTheme
                    ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                    : "bg-indigo-600 hover:bg-indigo-500 text-white"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>تصنيف الشخصيات بالذكاء الاصطناعي</span>
              </button>
            </div>
          ) : (
            <>
              {/* 1. Pick your character */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-300">اختر الشخصية التي ستمثل دورها:</p>
                  {activeSpeaker && (
                    <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      مفعّل: {activeSpeaker.name}
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  {clipSpeakers.map((sp) => {
                    const isSelected = selectedRoleplayCharId === sp.id;
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => onSelectRoleplayCharId(isSelected ? null : sp.id)}
                        className={`w-full p-2.5 rounded-2xl border transition-all flex items-center justify-between gap-3 cursor-pointer text-right ${
                          isSelected
                            ? "bg-emerald-500/15 border-emerald-400 ring-1 ring-emerald-400/35 text-white"
                            : isSkyTheme
                            ? "bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.07] text-slate-200"
                            : "bg-slate-950/70 hover:bg-slate-800/80 border-slate-800 text-slate-200"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {sp.avatarUrl ? (
                            <img
                              src={sp.avatarUrl}
                              alt={sp.name}
                              className={`w-11 h-11 rounded-full object-cover border-2 shrink-0 ${
                                isSelected ? "border-emerald-400" : "border-white/15"
                              }`}
                            />
                          ) : (
                            <div
                              className={`w-11 h-11 rounded-full shrink-0 flex items-center justify-center font-black text-sm border-2 ${
                                isSelected
                                  ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                                  : "bg-white/[0.08] border-white/15 text-slate-200"
                              }`}
                            >
                              {sp.name.slice(0, 1)}
                            </div>
                          )}

                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                              {sp.name}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              {sp.cueCount} {sp.cueCount === 1 ? "جملة في هذا المقطع" : "جمل في هذا المقطع"}
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0">
                          {isSelected ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black bg-emerald-500 text-slate-950">
                              <Check className="w-3 h-3 stroke-[3]" />
                              <span>دورك</span>
                            </span>
                          ) : (
                            <span
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                isSkyTheme
                                  ? "bg-white/[0.06] text-slate-300"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              اختيار
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Audio behavior during user's turn */}
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-300">حالة الصوت أثناء دورك:</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeRoleplayMuteMode("mute")}
                    className={`p-2.5 rounded-2xl border text-right transition-all cursor-pointer space-y-1 ${
                      roleplayMuteMode === "mute"
                        ? isSkyTheme
                          ? "bg-[#5EC6F2]/15 border-[#5EC6F2] text-white"
                          : "bg-indigo-600/25 border-indigo-400 text-white"
                        : isSkyTheme
                        ? "bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.07] text-slate-300"
                        : "bg-slate-950/70 hover:bg-slate-800/70 border-slate-800 text-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold flex items-center gap-1.5">
                        <VolumeX className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span>كتم تام (0%)</span>
                      </span>
                      {roleplayMuteMode === "mute" && (
                        <Check className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-300"}`} />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 leading-snug">
                      صمت كامل في جملتك لتقرأها وحدك.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeRoleplayMuteMode("whisper")}
                    className={`p-2.5 rounded-2xl border text-right transition-all cursor-pointer space-y-1 ${
                      roleplayMuteMode === "whisper"
                        ? isSkyTheme
                          ? "bg-[#5EC6F2]/15 border-[#5EC6F2] text-white"
                          : "bg-indigo-600/25 border-indigo-400 text-white"
                        : isSkyTheme
                        ? "bg-white/[0.03] hover:bg-white/[0.06] border-white/[0.07] text-slate-300"
                        : "bg-slate-950/70 hover:bg-slate-800/70 border-slate-800 text-slate-300"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold flex items-center gap-1.5">
                        <Volume1 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        <span>صوت هامس (15%)</span>
                      </span>
                      {roleplayMuteMode === "whisper" && (
                        <Check className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-300"}`} />
                      )}
                    </div>
                    <p className="text-[10px] text-slate-400 leading-snug">
                      صوت خفيف جداً للمساعدة في النطق.
                    </p>
                  </button>
                </div>
              </div>
            </>
          )}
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
          {activeSpeaker ? (
            <button
              type="button"
              onClick={() => onSelectRoleplayCharId(null)}
              className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/35 flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Power className="w-3.5 h-3.5" />
              <span>إيقاف التمثيل</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">اختر شخصية للبدء</span>
          )}

          <button
            type="button"
            onClick={onClose}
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
