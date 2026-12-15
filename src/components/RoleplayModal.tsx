import React from "react";
import { Drama, X, Check, VolumeX, Volume1, Users, Sparkles } from "lucide-react";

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

  return (
    <div
      className="fixed inset-0 z-[85] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className={`rounded-2xl max-w-sm w-full shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*88)] text-slate-100 animate-scaleUp ${
          isSkyTheme
            ? isSkyMinimal
              ? "bg-[#121316] border border-white/[0.08]"
              : "bg-[#14171C] border border-white/[0.09]"
            : "bg-slate-900 border border-slate-700/80"
        }`}
      >
        {/* Header */}
        <div
          className={`px-4 py-3 flex items-center justify-between shrink-0 ${
            isSkyTheme
              ? "border-b border-white/[0.07]"
              : "border-b border-slate-800"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Drama className={`w-4.5 h-4.5 shrink-0 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-400"}`} />
            <h2 className="text-sm font-bold text-white truncate">وضع تمثيل الأدوار</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
            title="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
          {clipSpeakers.length === 0 ? (
            <div className="py-5 text-center space-y-3">
              <Users className="w-8 h-8 mx-auto text-slate-500" />
              <p className="text-xs text-slate-300 leading-relaxed">
                صنّف شخصيات المقطع أولاً لتتمكن من اختيار دورك.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenCharacterClassifier();
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                  isSkyTheme
                    ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                    : "bg-indigo-600 hover:bg-indigo-500 text-white"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>تصنيف الشخصيات</span>
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-slate-400">
                  اختر شخصيتك ليُكتم صوتها عند دورك:
                </p>

                <div className="space-y-1.5">
                  {clipSpeakers.map((sp) => {
                    const isSelected = selectedRoleplayCharId === sp.id;
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => onSelectRoleplayCharId(isSelected ? null : sp.id)}
                        className={`w-full px-3 py-2 rounded-xl border transition-colors flex items-center justify-between gap-2.5 cursor-pointer text-right ${
                          isSelected
                            ? isSkyTheme
                              ? "bg-[#5EC6F2]/12 border-[#5EC6F2]/60 text-white"
                              : "bg-indigo-600/20 border-indigo-400/70 text-white"
                            : isSkyTheme
                            ? "bg-white/[0.02] hover:bg-white/[0.06] border-white/[0.06] text-slate-200"
                            : "bg-slate-950/60 hover:bg-slate-800/70 border-slate-800 text-slate-200"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {sp.avatarUrl ? (
                            <img
                              src={sp.avatarUrl}
                              alt={sp.name}
                              className="w-9 h-9 rounded-full object-cover border border-white/15 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center font-bold text-xs bg-white/[0.08] text-slate-200">
                              {sp.name.slice(0, 1)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">{sp.name}</p>
                            <p className="text-[10.5px] text-slate-400">{sp.cueCount} جملة</p>
                          </div>
                        </div>

                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                            isSelected
                              ? isSkyTheme
                                ? "bg-[#5EC6F2] border-[#5EC6F2] text-[#0E171D]"
                                : "bg-indigo-500 border-indigo-400 text-white"
                              : "border-white/15"
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Minimal Segmented Audio Mode */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-400">الصوت أثناء دورك:</p>
                <div
                  className={`grid grid-cols-2 gap-1 p-1 rounded-xl border ${
                    isSkyTheme ? "bg-white/[0.03] border-white/[0.07]" : "bg-slate-950 border-slate-800"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onChangeRoleplayMuteMode("mute")}
                    className={`py-2 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      roleplayMuteMode === "mute"
                        ? isSkyTheme
                          ? "bg-[#5EC6F2] text-[#0E171D]"
                          : "bg-indigo-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>كتم تام (0%)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onChangeRoleplayMuteMode("whisper")}
                    className={`py-2 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      roleplayMuteMode === "whisper"
                        ? isSkyTheme
                          ? "bg-[#5EC6F2] text-[#0E171D]"
                          : "bg-indigo-600 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <Volume1 className="w-3.5 h-3.5" />
                    <span>هامس (15%)</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div
          className={`px-4 py-3 flex items-center justify-between gap-2 shrink-0 ${
            isSkyTheme ? "border-t border-white/[0.07]" : "border-t border-slate-800"
          }`}
        >
          {selectedRoleplayCharId ? (
            <button
              type="button"
              onClick={() => onSelectRoleplayCharId(null)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold text-rose-300 hover:bg-rose-500/15 cursor-pointer transition-colors"
            >
              إيقاف الدور
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className={`px-5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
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
