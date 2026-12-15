import React, { useState, useEffect, useRef } from "react";
import {
  X,
  Users,
  UserPlus,
  Check,
  Sparkles,
  Loader2,
  Trash2,
  Edit2,
  Upload,
  AlertCircle,
  CheckSquare,
  Square,
  Bot,
  Image as ImageIcon,
  LayoutGrid
} from "lucide-react";
import { MediaCharacter, MediaFile, MediaSubtitleTrack } from "../types";
import { ALL_AVAILABLE_MODELS } from "./AICorrectorWorkspace";

export interface CharacterClassifierModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentFile: MediaFile | null;
  activeTrack: MediaSubtitleTrack | null;
  characters: MediaCharacter[];
  onCharactersChange: (nextChars: MediaCharacter[]) => void;
  selectedAiModel: string;
  onSelectAiModel: (modelKey: string) => void;
  onClassificationComplete: (data: {
    track?: MediaSubtitleTrack;
    file?: MediaFile;
    message?: string;
    classifiedCount?: number;
  }) => void;
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  getSavedGeminiKey: () => string;
  onOpenStylePicker?: () => void;
  playerTheme?: "classic" | "sky_studio" | "sky_minimal";
}

const CLASSIFIER_MODELS = [
  {
    key: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen / Flash",
    desc: "الأفضل والأدق لفهم سياق الحوار وتوزيع المتحدثين",
    badge: "موصى به"
  },
  ...ALL_AVAILABLE_MODELS.filter(
    (m) =>
      m.key !== "gemini-4-hydrogen" &&
      !m.key.includes("1.5") &&
      !m.key.includes("grok-2")
  )
];

async function compressCharacterAvatarFile(file: File): Promise<{ blob: Blob; previewUrl: string; filename: string }> {
  const fallback = () =>
    new Promise<{ blob: Blob; previewUrl: string; filename: string }>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        resolve({
          blob: file,
          previewUrl: typeof reader.result === "string" ? reader.result : "",
          filename: file.name || "avatar.jpg"
        });
      };
      reader.onerror = () => resolve({ blob: file, previewUrl: "", filename: file.name || "avatar.jpg" });
      reader.readAsDataURL(file);
    });

  if (file.type === "image/gif") {
    return fallback();
  }

  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawUrl) {
        resolve({ blob: file, previewUrl: "", filename: file.name || "avatar.jpg" });
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 420;
          const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
          const tw = Math.max(1, Math.round(img.naturalWidth * scale));
          const th = Math.max(1, Math.round(img.naturalHeight * scale));
          const canvas = document.createElement("canvas");
          canvas.width = tw;
          canvas.height = th;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve({ blob: file, previewUrl: rawUrl, filename: file.name || "avatar.jpg" });
            return;
          }
          ctx.drawImage(img, 0, 0, tw, th);
          const outputType = file.type === "image/png" || file.type === "image/webp" ? "image/webp" : "image/jpeg";
          const ext = outputType === "image/webp" ? ".webp" : ".jpg";
          const previewUrl = canvas.toDataURL(outputType, 0.88);
          canvas.toBlob(
            (blob) => {
              resolve({
                blob: blob || file,
                previewUrl,
                filename: `avatar${ext}`
              });
            },
            outputType,
            0.88
          );
        } catch {
          resolve({ blob: file, previewUrl: rawUrl, filename: file.name || "avatar.jpg" });
        }
      };
      img.onerror = () => resolve({ blob: file, previewUrl: rawUrl, filename: file.name || "avatar.jpg" });
      img.src = rawUrl;
    };
    reader.onerror = () => resolve({ blob: file, previewUrl: "", filename: file.name || "avatar.jpg" });
    reader.readAsDataURL(file);
  });
}

export const CharacterClassifierModal: React.FC<CharacterClassifierModalProps> = ({
  isOpen,
  onClose,
  currentFile,
  activeTrack,
  characters,
  onCharactersChange,
  selectedAiModel,
  onSelectAiModel,
  onClassificationComplete,
  apiFetch,
  getSavedGeminiKey,
  onOpenStylePicker,
  playerTheme = "classic"
}) => {
  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal";
  const isSkyMinimal = playerTheme === "sky_minimal";

  const [selectedCharacterIds, setSelectedCharacterIds] = useState<string[]>([]);
  const [customPrompt, setCustomPrompt] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("media_classify_custom_prompt") || "";
    }
    return "";
  });

  // Character Add / Edit form state (Strictly Image + Name ONLY)
  const [showCharForm, setShowCharForm] = useState<boolean>(false);
  const [editingChar, setEditingChar] = useState<MediaCharacter | null>(null);
  const [charNameInput, setCharNameInput] = useState<string>("");
  const [charAvatarBlob, setCharAvatarBlob] = useState<Blob | null>(null);
  const [charAvatarFilename, setCharAvatarFilename] = useState<string>("avatar.jpg");
  const [charAvatarPreview, setCharAvatarPreview] = useState<string>("");
  const [isSavingChar, setIsSavingChar] = useState<boolean>(false);
  const [charFormError, setCharFormError] = useState<string | null>(null);

  // Delete confirmation (inline, no window.confirm)
  const [confirmDeleteCharId, setConfirmDeleteCharId] = useState<string | null>(null);
  const [deletingCharId, setDeletingCharId] = useState<string | null>(null);

  // Classification request state
  const [isClassifying, setIsClassifying] = useState<boolean>(false);
  const [classifyError, setClassifyError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Keep selectedCharacterIds valid whenever characters list updates
  useEffect(() => {
    const validIds = new Set(characters.map((c) => c.id));
    setSelectedCharacterIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [characters]);

  // Reset transient error when modal opens
  useEffect(() => {
    if (isOpen) {
      setClassifyError(null);
      setCharFormError(null);
      setConfirmDeleteCharId(null);
      if (characters.length === 0) {
        setShowCharForm(true);
      }
    }
  }, [isOpen, characters.length]);

  if (!isOpen || !currentFile) return null;

  const activeCuesCount = activeTrack?.cues?.length || 0;
  const effectiveModel =
    CLASSIFIER_MODELS.some((m) => m.key === selectedAiModel)
      ? selectedAiModel
      : "gemini-4-hydrogen";

  const toggleCharacterSelection = (charId: string) => {
    setClassifyError(null);
    setSelectedCharacterIds((prev) =>
      prev.includes(charId) ? prev.filter((id) => id !== charId) : [...prev, charId]
    );
  };

  const handleSelectAll = () => {
    setClassifyError(null);
    setSelectedCharacterIds(characters.map((c) => c.id));
  };

  const handleClearSelection = () => {
    setSelectedCharacterIds([]);
  };

  const openCreateForm = () => {
    setEditingChar(null);
    setCharNameInput("");
    setCharAvatarBlob(null);
    setCharAvatarFilename("avatar.jpg");
    setCharAvatarPreview("");
    setCharFormError(null);
    setShowCharForm(true);
  };

  const openEditForm = (char: MediaCharacter, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingChar(char);
    setCharNameInput(char.name);
    setCharAvatarBlob(null);
    setCharAvatarFilename("avatar.jpg");
    setCharAvatarPreview(char.avatarUrl);
    setCharFormError(null);
    setShowCharForm(true);
  };

  const closeCharForm = () => {
    setShowCharForm(false);
    setEditingChar(null);
    setCharNameInput("");
    setCharAvatarBlob(null);
    setCharAvatarPreview("");
    setCharFormError(null);
  };

  const handleAvatarFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setCharFormError("يرجى اختيار ملف صورة صالح فقط");
      return;
    }
    setCharFormError(null);
    const compressed = await compressCharacterAvatarFile(file);
    setCharAvatarBlob(compressed.blob);
    setCharAvatarFilename(compressed.filename);
    setCharAvatarPreview(compressed.previewUrl);
  };

  const handleSaveCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = charNameInput.trim();
    if (!cleanName) {
      setCharFormError("يرجى إدخال اسم الشخصية");
      return;
    }
    if (!editingChar && !charAvatarBlob) {
      setCharFormError("يرجى اختيار ورفع صورة للشخصية");
      return;
    }

    setIsSavingChar(true);
    setCharFormError(null);

    try {
      const formData = new FormData();
      formData.append("name", cleanName);
      if (charAvatarBlob) {
        formData.append("avatar", charAvatarBlob, charAvatarFilename);
      }

      const url = editingChar
        ? `/api/media/characters/${encodeURIComponent(editingChar.id)}`
        : "/api/media/characters";
      const method = editingChar ? "PATCH" : "POST";

      const res = await apiFetch(url, {
        method,
        body: formData
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "فشل حفظ الشخصية على السيرفر");
      }

      if (Array.isArray(data.characters)) {
        onCharactersChange(data.characters);
      }
      // Auto-select newly added character for immediate use
      if (!editingChar && data.character?.id) {
        setSelectedCharacterIds((prev) =>
          prev.includes(data.character.id) ? prev : [...prev, data.character.id]
        );
      }
      closeCharForm();
    } catch (err: any) {
      setCharFormError(err?.message || "حدث خطأ أثناء حفظ الشخصية");
    } finally {
      setIsSavingChar(false);
    }
  };

  const handleConfirmDeleteCharacter = async (charId: string) => {
    setDeletingCharId(charId);
    setCharFormError(null);
    try {
      const res = await apiFetch(`/api/media/characters/${encodeURIComponent(charId)}`, {
        method: "DELETE"
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "فشل حذف الشخصية");
      }
      if (Array.isArray(data.characters)) {
        onCharactersChange(data.characters);
      } else {
        onCharactersChange(characters.filter((c) => c.id !== charId));
      }
      setSelectedCharacterIds((prev) => prev.filter((id) => id !== charId));
      setConfirmDeleteCharId(null);
    } catch (err: any) {
      setCharFormError(err?.message || "فشل حذف الشخصية");
    } finally {
      setDeletingCharId(null);
    }
  };

  const handleSubmitClassification = async () => {
    // STRICT GUARD: Refuse any classification request unless at least 1 character is explicitly selected
    if (selectedCharacterIds.length === 0) {
      setClassifyError("يجب تحديد شخصية واحدة على الأقل (أو شخصيتين أو أكثر) قبل إرسال الطلب للذكاء الاصطناعي.");
      return;
    }
    if (!activeTrack || activeCuesCount === 0) {
      setClassifyError("لا يوجد مسار تفريغ أو جمل نشطة لتصنيفها.");
      return;
    }

    setIsClassifying(true);
    setClassifyError(null);

    try {
      const savedKey = getSavedGeminiKey();
      const res = await apiFetch(`/api/media/${encodeURIComponent(currentFile.id)}/classify-characters`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(savedKey ? { "x-gemini-key": savedKey } : {})
        },
        body: JSON.stringify({
          trackId: activeTrack.id,
          characterIds: selectedCharacterIds,
          selectedModel: effectiveModel,
          customPrompt: customPrompt.trim() || undefined,
          customApiKey: savedKey || undefined,
          geminiApiKey: savedKey || undefined,
          cues: activeTrack.cues
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "فشل تصنيف الشخصيات بالذكاء الاصطناعي");
      }

      onClassificationComplete({
        track: data.track,
        file: data.file,
        message: data.message,
        classifiedCount: data.classifiedCount
      });
    } catch (err: any) {
      setClassifyError(err?.message || "حدث خطأ أثناء تصنيف الشخصيات");
    } finally {
      setIsClassifying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={() => {
        if (!isClassifying) onClose();
      }}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className={`rounded-3xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*92)] text-slate-100 animate-scaleUp ${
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
              <Users className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                تصنيف الشخصيات من سياق النص
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                {activeTrack
                  ? `${activeTrack.label} • ${activeCuesCount} جملة (تصنيف فقط بدون ترجمة)`
                  : "اختر مسار تفريغ أولاً"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenStylePicker && (
              <button
                type="button"
                onClick={onOpenStylePicker}
                disabled={isClassifying}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-40 ${
                  isSkyTheme
                    ? "bg-white/[0.06] hover:bg-white/[0.12] text-[#5EC6F2] border border-[#5EC6F2]/30"
                    : "bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700"
                }`}
                title="اختيار شكل عرض الشخصيات (10 أشكال مؤقتة)"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>أشكال العرض (10)</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              disabled={isClassifying}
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
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4 custom-scrollbar text-xs">
          {/* Step 1: Select Characters (REQUIRED) */}
          <div
            className={`rounded-2xl p-3 sm:p-3.5 space-y-3 border ${
              isSkyTheme
                ? "bg-white/[0.03] border-white/[0.07]"
                : "bg-slate-950/60 border-slate-800"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
                  <span>1. حدّد الشخصيات المشاركة في هذا المقطع</span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                      selectedCharacterIds.length > 0
                        ? isSkyTheme
                          ? "bg-[#5EC6F2]/15 text-[#5EC6F2]"
                          : "bg-emerald-500/20 text-emerald-300"
                        : "bg-amber-500/15 text-amber-300"
                    }`}
                  >
                    {selectedCharacterIds.length > 0
                      ? `محدد: ${selectedCharacterIds.length}`
                      : "مطلوب التحديد"}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  الشخصيات والصور محفوظة على السيرفر ليراها جميع المستخدمين بجانب الجمل.
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {characters.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                        isSkyTheme
                          ? "bg-white/[0.06] hover:bg-white/[0.12] text-slate-200"
                          : "bg-slate-800 hover:bg-slate-700 text-slate-200"
                      }`}
                    >
                      تحديد الكل
                    </button>
                    {selectedCharacterIds.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearSelection}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          isSkyTheme
                            ? "bg-white/[0.05] hover:bg-white/[0.1] text-slate-400"
                            : "bg-slate-800/70 hover:bg-slate-700 text-slate-400"
                        }`}
                      >
                        مسح
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  onClick={() => (showCharForm && !editingChar ? closeCharForm() : openCreateForm())}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 ${
                    isSkyTheme
                      ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                      : "bg-indigo-600 hover:bg-indigo-500 text-white"
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>إضافة شخصية</span>
                </button>
              </div>
            </div>

            {/* Inline Add / Edit Character Form (Strictly Image + Name ONLY) */}
            {showCharForm && (
              <form
                onSubmit={handleSaveCharacter}
                className={`rounded-2xl p-3 space-y-3 border animate-fadeIn ${
                  isSkyTheme
                    ? "bg-[#181B20] border-[#5EC6F2]/30"
                    : "bg-slate-900 border-indigo-500/40"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">
                    {editingChar ? `تعديل الشخصية: ${editingChar.name}` : "إضافة شخصية جديدة (صورة واسم فقط)"}
                  </span>
                  <button
                    type="button"
                    onClick={closeCharForm}
                    className="p-1 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3">
                  {/* Avatar Picker */}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFilePicked}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className={`w-20 h-20 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 overflow-hidden shrink-0 cursor-pointer transition-all ${
                      charAvatarPreview
                        ? isSkyTheme
                          ? "border-[#5EC6F2]/70 bg-black/30"
                          : "border-indigo-400 bg-black/30"
                        : isSkyTheme
                        ? "border-white/20 hover:border-[#5EC6F2] bg-white/[0.04] text-slate-300"
                        : "border-slate-700 hover:border-indigo-400 bg-slate-800/70 text-slate-300"
                    }`}
                    title="رفع صورة الشخصية"
                  >
                    {charAvatarPreview ? (
                      <img
                        src={charAvatarPreview}
                        alt="معاينة الصورة"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        <span className="text-[10px] font-bold">رفع صورة</span>
                      </>
                    )}
                  </button>

                  {/* Name Input + Save Actions */}
                  <div className="flex-1 w-full space-y-2">
                    <label className="block text-[11px] font-bold text-slate-300">
                      اسم الشخصية
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={charNameInput}
                      onChange={(e) => setCharNameInput(e.target.value)}
                      placeholder="مثال: ماركوس، سارة، المذيع..."
                      className={`w-full px-3 py-2 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-hidden border ${
                        isSkyTheme
                          ? "bg-[#101215] border-white/[0.12] focus:border-[#5EC6F2]"
                          : "bg-slate-950 border-slate-700 focus:border-indigo-500"
                      }`}
                    />
                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1 ${
                          isSkyTheme
                            ? "bg-white/[0.07] hover:bg-white/[0.12] text-slate-200"
                            : "bg-slate-800 hover:bg-slate-700 text-slate-200"
                        }`}
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>{charAvatarPreview ? "تغيير الصورة" : "اختيار صورة"}</span>
                      </button>

                      <button
                        type="submit"
                        disabled={isSavingChar}
                        className={`px-3.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer flex items-center gap-1.5 disabled:opacity-50 ${
                          isSkyTheme
                            ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                            : "bg-indigo-600 hover:bg-indigo-500 text-white"
                        }`}
                      >
                        {isSavingChar ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                        <span>{editingChar ? "حفظ التعديل" : "حفظ الشخصية للجميع"}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {charFormError && (
                  <p className="text-[11px] font-bold text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{charFormError}</span>
                  </p>
                )}
              </form>
            )}

            {/* Saved Characters Grid */}
            {characters.length === 0 ? (
              <div className="py-5 text-center text-slate-400 space-y-1.5">
                <Users className="w-7 h-7 text-slate-600 mx-auto" />
                <p className="text-xs font-bold text-slate-300">لا توجد شخصيات محفوظة بعد</p>
                <p className="text-[11px] text-slate-500">
                  أضف صورة واسم كل شخصية أعلاه ثم حددها لإرسال طلب التصنيف.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {characters.map((char) => {
                  const isSelected = selectedCharacterIds.includes(char.id);
                  const isConfirmingDelete = confirmDeleteCharId === char.id;

                  return (
                    <div
                      key={char.id}
                      onClick={() => {
                        if (!isConfirmingDelete) toggleCharacterSelection(char.id);
                      }}
                      className={`group relative rounded-2xl p-2 border transition-all cursor-pointer flex items-center gap-2.5 ${
                        isSelected
                          ? isSkyTheme
                            ? "bg-[#5EC6F2]/14 border-[#5EC6F2] text-white"
                            : "bg-indigo-600/20 border-indigo-400 text-white shadow-xs"
                          : isSkyTheme
                          ? "bg-white/[0.03] border-white/[0.07] hover:bg-white/[0.07] text-slate-200"
                          : "bg-slate-900 border-slate-800 hover:bg-slate-800/80 text-slate-200"
                      }`}
                    >
                      <div className="relative shrink-0">
                        <img
                          src={char.avatarUrl}
                          alt={char.name}
                          className="w-11 h-11 rounded-xl object-cover bg-slate-800 border border-white/10"
                        />
                        <span
                          className={`absolute -top-1 -right-1 w-4.5 h-4.5 rounded-md flex items-center justify-center shadow ${
                            isSelected
                              ? isSkyTheme
                                ? "bg-[#5EC6F2] text-[#0E171D]"
                                : "bg-indigo-500 text-white"
                              : "bg-slate-950/90 text-slate-400 border border-white/15"
                          }`}
                        >
                          {isSelected ? (
                            <CheckSquare className="w-3.5 h-3.5" />
                          ) : (
                            <Square className="w-3 h-3" />
                          )}
                        </span>
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold truncate" title={char.name}>
                          {char.name}
                        </p>
                        {isConfirmingDelete ? (
                          <div
                            className="flex items-center gap-1 mt-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={deletingCharId === char.id}
                              onClick={() => handleConfirmDeleteCharacter(char.id)}
                              className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                            >
                              {deletingCharId === char.id ? "..." : "تأكيد"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCharId(null)}
                              className="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 text-[10px] font-bold cursor-pointer"
                            >
                              لا
                            </button>
                          </div>
                        ) : (
                          <div
                            className="flex items-center gap-1 mt-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={(e) => openEditForm(char, e)}
                              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                              title="تعديل الاسم أو الصورة"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteCharId(char.id);
                              }}
                              className="p-1 rounded-md text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                              title="حذف الشخصية"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Strict Selection Validation Banner */}
            {selectedCharacterIds.length === 0 && (
              <div className="rounded-xl px-3 py-2.5 bg-amber-500/10 border border-amber-500/35 text-amber-200 flex items-center gap-2 text-[11px] font-bold">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  يجب تحديد شخصية واحدة على الأقل (شخصية، شخصيتين، ثلاث أو أكثر) ليتم إرسالها إلى الذكاء الاصطناعي وتصنيف الجمل على أساسها.
                </span>
              </div>
            )}
          </div>

          {/* Step 2: AI Model & Optional Context Hint */}
          <div
            className={`rounded-2xl p-3 sm:p-3.5 space-y-3 border ${
              isSkyTheme
                ? "bg-white/[0.03] border-white/[0.07]"
                : "bg-slate-950/60 border-slate-800"
            }`}
          >
            <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5">
              <Bot className={`w-4 h-4 ${isSkyTheme ? "text-[#5EC6F2]" : "text-indigo-400"}`} />
              <span>2. نموذج الذكاء الاصطناعي وسياق الحوار</span>
            </h3>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-300">
                اختر نموذج التصنيف
              </label>
              <select
                value={effectiveModel}
                onChange={(e) => onSelectAiModel(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs text-white focus:outline-hidden border ${
                  isSkyTheme
                    ? "bg-[#101215] border-white/[0.12] focus:border-[#5EC6F2]"
                    : "bg-slate-900 border-slate-700 focus:border-indigo-500"
                }`}
              >
                {CLASSIFIER_MODELS.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.name} {m.badge ? `(${m.badge})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-slate-300">
                وصف إضافي للسياق (اختياري)
              </label>
              <textarea
                rows={2}
                maxLength={800}
                value={customPrompt}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomPrompt(val);
                  try {
                    if (val.trim()) localStorage.setItem("media_classify_custom_prompt", val);
                    else localStorage.removeItem("media_classify_custom_prompt");
                  } catch {}
                }}
                placeholder="مثال: المشهد عبارة عن حوار في مقهى، الشخصية الأولى هي النادل والثانية هي الزبون..."
                className={`w-full rounded-xl p-2.5 text-xs text-white placeholder-slate-500 focus:outline-hidden resize-y border ${
                  isSkyTheme
                    ? "bg-[#101215] border-white/[0.1] focus:border-[#5EC6F2]"
                    : "bg-slate-900 border-slate-700 focus:border-indigo-500"
                }`}
              />
              <p className="text-[10.5px] text-slate-400">
                لن يقوم الذكاء الاصطناعي بترجمة الجمل أو تغيير نصوصها — سيصنف كل جملة لإحدى الشخصيات المحددة أعلاه فقط.
              </p>
            </div>
          </div>

          {classifyError && (
            <div className="rounded-xl px-3 py-2.5 bg-rose-500/15 border border-rose-500/40 text-rose-200 flex items-center gap-2 text-xs font-bold">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{classifyError}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div
          className={`p-3.5 sm:p-4 flex items-center gap-2 shrink-0 ${
            isSkyTheme
              ? isSkyMinimal
                ? "bg-[#121316] border-t border-white/[0.06]"
                : "bg-[#181B20] border-t border-white/[0.07]"
              : "bg-slate-950 border-t border-slate-800"
          }`}
        >
          <button
            type="button"
            onClick={handleSubmitClassification}
            disabled={isClassifying || selectedCharacterIds.length === 0 || !activeTrack || activeCuesCount === 0}
            className={`flex-1 py-2.5 px-4 font-black text-xs rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              isSkyTheme
                ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                : "bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white"
            }`}
          >
            {isClassifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري تحليل السياق وتصنيف الشخصيات...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>
                  {selectedCharacterIds.length > 0
                    ? `تصنيف (${activeCuesCount}) جملة بـ ${selectedCharacterIds.length} شخصية`
                    : "حدد شخصية واحدة على الأقل للمتابعة"}
                </span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            disabled={isClassifying}
            className={`px-4 py-2.5 font-bold text-xs rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
              isSkyTheme
                ? "bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 border border-white/[0.08]"
                : "bg-slate-800 hover:bg-slate-700 text-slate-300"
            }`}
          >
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
};
