import React, { useState, useEffect, useRef, useMemo } from "react";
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
  Image as ImageIcon,
  Search,
  Eye,
  EyeOff,
  ArrowRight,
  MoreVertical
} from "lucide-react";
import { MediaCharacter, MediaFile, MediaSubtitleTrack } from "../types";
import { ALL_AVAILABLE_MODELS } from "./AICorrectorWorkspace";
import {
  CHARACTER_DISPLAY_STYLES,
  CharacterDisplayStyleId
} from "./CharacterDisplayStyles";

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
  clipCharacterIds?: string[];
  bookCharacterIds?: string[];
  playerTheme?: "classic" | "sky_studio" | "sky_minimal";
  selectedStyle: CharacterDisplayStyleId;
  onSelectStyle: (styleId: CharacterDisplayStyleId) => void;
  charactersHidden: boolean;
  onToggleCharactersHidden: () => void;
  hasClassifiedCharactersInClip: boolean;
  onClearCharactersFromClip: () => Promise<void>;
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
  clipCharacterIds,
  bookCharacterIds,
  playerTheme = "classic",
  selectedStyle,
  onSelectStyle,
  charactersHidden,
  onToggleCharactersHidden,
  hasClassifiedCharactersInClip,
  onClearCharactersFromClip
}) => {
  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal";
  const isSkyMinimal = playerTheme === "sky_minimal";

  const [activeTab, setActiveTab] = useState<"classify" | "display">("classify");
  const [selectedCharacterIds, setSelectedCharacterIds] = useState<string[]>([]);
  const [charSearchQuery, setCharSearchQuery] = useState<string>("");
  const [customPrompt, setCustomPrompt] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("media_classify_custom_prompt") || "";
    }
    return "";
  });

  // Add / Edit form state
  const [showCharForm, setShowCharForm] = useState<boolean>(false);
  const [editingChar, setEditingChar] = useState<MediaCharacter | null>(null);
  const [charNameInput, setCharNameInput] = useState<string>("");
  const [charGenderInput, setCharGenderInput] = useState<"male" | "female" | "">("");
  const [charAvatarBlob, setCharAvatarBlob] = useState<Blob | null>(null);
  const [charAvatarFilename, setCharAvatarFilename] = useState<string>("avatar.jpg");
  const [charAvatarPreview, setCharAvatarPreview] = useState<string>("");
  const [isSavingChar, setIsSavingChar] = useState<boolean>(false);
  const [charFormError, setCharFormError] = useState<string | null>(null);

  // Single merged options menu + delete/clear confirmation state
  const [openMenuCharId, setOpenMenuCharId] = useState<string | null>(null);
  const [confirmDeleteCharId, setConfirmDeleteCharId] = useState<string | null>(null);
  const [deletingCharId, setDeletingCharId] = useState<string | null>(null);
  const [confirmClearClip, setConfirmClearClip] = useState<boolean>(false);
  const [isClearingClip, setIsClearingClip] = useState<boolean>(false);

  // Classification request state
  const [isClassifying, setIsClassifying] = useState<boolean>(false);
  const [classifyError, setClassifyError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const clipCharIdSet = useMemo(() => new Set(clipCharacterIds || []), [clipCharacterIds]);
  const bookCharIdSet = useMemo(() => new Set(bookCharacterIds || []), [bookCharacterIds]);

  const { contextChars, otherChars } = useMemo(() => {
    const query = charSearchQuery.trim().toLowerCase();
    const inContext: MediaCharacter[] = [];
    const others: MediaCharacter[] = [];

    for (const char of characters) {
      if (query && !char.name.toLowerCase().includes(query)) continue;
      if (clipCharIdSet.has(char.id) || bookCharIdSet.has(char.id)) {
        inContext.push(char);
      } else {
        others.push(char);
      }
    }

    inContext.sort((a, b) => {
      const aClip = clipCharIdSet.has(a.id) ? 0 : 1;
      const bClip = clipCharIdSet.has(b.id) ? 0 : 1;
      return aClip - bClip;
    });

    return { contextChars: inContext, otherChars: others };
  }, [characters, charSearchQuery, clipCharIdSet, bookCharIdSet]);

  useEffect(() => {
    const validIds = new Set(characters.map((c) => c.id));
    setSelectedCharacterIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [characters]);

  useEffect(() => {
    if (isOpen) {
      setActiveTab("classify");
      setClassifyError(null);
      setCharFormError(null);
      setOpenMenuCharId(null);
      setConfirmDeleteCharId(null);
      setConfirmClearClip(false);
      setIsClearingClip(false);
      setCharSearchQuery("");
      setShowCharForm(characters.length === 0);
      setEditingChar(null);
    }
  }, [isOpen, characters.length]);

  useEffect(() => {
    if (!openMenuCharId) return;
    const handleOutside = () => {
      setOpenMenuCharId(null);
      setConfirmDeleteCharId(null);
    };
    window.addEventListener("pointerdown", handleOutside);
    return () => window.removeEventListener("pointerdown", handleOutside);
  }, [openMenuCharId]);

  if (!isOpen || !currentFile) return null;

  const activeCuesCount = activeTrack?.cues?.length || 0;
  const effectiveModel =
    CLASSIFIER_MODELS.some((m) => m.key === selectedAiModel)
      ? selectedAiModel
      : "gemini-4-hydrogen";

  const filteredTotal = contextChars.length + otherChars.length;

  const toggleCharacterSelection = (charId: string) => {
    setClassifyError(null);
    setSelectedCharacterIds((prev) =>
      prev.includes(charId) ? prev.filter((id) => id !== charId) : [...prev, charId]
    );
  };

  const handleClearSelection = () => {
    setSelectedCharacterIds([]);
  };

  const openCreateForm = () => {
    setEditingChar(null);
    setCharNameInput("");
    setCharGenderInput("");
    setCharAvatarBlob(null);
    setCharAvatarFilename("avatar.jpg");
    setCharAvatarPreview("");
    setCharFormError(null);
    setOpenMenuCharId(null);
    setShowCharForm(true);
  };

  const openEditForm = (char: MediaCharacter, e: React.MouseEvent) => {
    e.stopPropagation();
    setOpenMenuCharId(null);
    setConfirmDeleteCharId(null);
    setEditingChar(char);
    setCharNameInput(char.name);
    setCharGenderInput(char.gender === "male" || char.gender === "female" ? char.gender : "");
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
    setCharGenderInput("");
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
    if (!charGenderInput) {
      setCharFormError("يرجى تحديد نوع الشخصية (ذكر أم أنثى)");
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
      formData.append("gender", charGenderInput);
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
      setOpenMenuCharId(null);
    } catch (err: any) {
      setCharFormError(err?.message || "فشل حذف الشخصية");
    } finally {
      setDeletingCharId(null);
    }
  };

  const handleSubmitClassification = async () => {
    if (selectedCharacterIds.length === 0 || !activeTrack || activeCuesCount === 0) return;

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

  const handleConfirmClear = async () => {
    setIsClearingClip(true);
    try {
      await onClearCharactersFromClip();
      setConfirmClearClip(false);
    } finally {
      setIsClearingClip(false);
    }
  };

  const sampleChar = characters.find((c) => clipCharIdSet.has(c.id)) || characters[0] || null;
  const previewName = sampleChar?.name || "ماركوس";
  const previewAvatar = sampleChar?.avatarUrl || "";
  const sampleText = "Guten Morgen! Wie geht es Ihnen heute?";

  const renderAvatarThumb = (shapeClass: string) =>
    previewAvatar ? (
      <img src={previewAvatar} alt={previewName} className={`${shapeClass} object-cover shrink-0`} />
    ) : (
      <div
        className={`${shapeClass} shrink-0 flex items-center justify-center font-black text-xs ${
          isSkyTheme ? "bg-[#5EC6F2]/20 text-[#5EC6F2]" : "bg-sky-500/25 text-sky-300"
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
            {renderAvatarThumb("w-8 h-8 rounded-full border border-[#5EC6F2]/60")}
            <span className="text-[11px] font-bold text-[#5EC6F2] truncate">{previewName}</span>
          </div>
          <div className="text-[10.5px] text-slate-300 pr-2.5 mr-3.5 border-r-2 border-[#5EC6F2]/60 truncate">
            {sampleText}
          </div>
        </div>
      );
    }

    return (
      <div className="flex items-center gap-2.5">
        {renderAvatarThumb("w-9 h-9 rounded-full border border-[#5EC6F2]/60")}
        <div className="min-w-0 flex-1 text-right">
          <div className="text-[11px] font-bold text-[#7DD3FC] truncate">{previewName}</div>
          <div className="text-[10.5px] text-slate-300 truncate">{sampleText}</div>
        </div>
      </div>
    );
  };

  const renderSequentialCharacterList = (list: MediaCharacter[], isLastGroup: boolean) => (
    <div className="flex flex-col gap-1.5">
      {list.map((char, idx) => {
        const isSelected = selectedCharacterIds.includes(char.id);
        const isMenuOpen = openMenuCharId === char.id;
        const isConfirmingDelete = confirmDeleteCharId === char.id;
        const openUpward = isLastGroup && list.length > 2 && idx >= list.length - 2;

        return (
          <div
            key={char.id}
            onClick={() => toggleCharacterSelection(char.id)}
            className={`group relative rounded-xl px-2.5 py-2 border transition-colors cursor-pointer flex items-center gap-3 ${
              isSelected
                ? isSkyTheme
                  ? "bg-[#5EC6F2]/14 border-[#5EC6F2] text-white"
                  : "bg-sky-500/15 border-sky-400 text-white"
                : isSkyTheme
                ? "bg-white/[0.025] border-white/[0.07] hover:bg-white/[0.06] text-slate-200"
                : "bg-slate-900/90 border-slate-800 hover:bg-slate-800/80 text-slate-200"
            }`}
          >
            <img
              src={char.avatarUrl}
              alt={char.name}
              className={`w-10 h-10 rounded-full object-cover shrink-0 bg-slate-800 border ${
                isSelected
                  ? isSkyTheme
                    ? "border-[#5EC6F2]"
                    : "border-sky-400"
                  : "border-white/15"
              }`}
            />

            <div className="flex-1 min-w-0">
              <p className="text-xs sm:text-[13px] font-semibold truncate" title={char.name}>
                {char.name}
              </p>
            </div>

            {isSelected && (
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                  isSkyTheme ? "bg-[#5EC6F2] text-[#0E171D]" : "bg-sky-400 text-slate-950"
                }`}
              >
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
            )}

            {/* Single Merged Options Button (Edit + Delete) */}
            <div
              className="relative shrink-0"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => {
                  if (isMenuOpen) {
                    setOpenMenuCharId(null);
                    setConfirmDeleteCharId(null);
                  } else {
                    setConfirmDeleteCharId(null);
                    setOpenMenuCharId(char.id);
                  }
                }}
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                  isMenuOpen
                    ? isSkyTheme
                      ? "bg-[#5EC6F2] text-[#0E171D]"
                      : "bg-sky-500 text-slate-950"
                    : "text-slate-400 hover:text-white hover:bg-white/[0.08]"
                }`}
                title="خيارات"
              >
                <MoreVertical className="w-3.5 h-3.5" />
              </button>

              {isMenuOpen && (
                <div
                  className={`absolute left-0 ${
                    openUpward ? "bottom-full mb-1" : "top-full mt-1"
                  } z-30 min-w-[120px] rounded-xl p-1 shadow-2xl border text-right animate-scaleUp ${
                    isSkyTheme
                      ? "bg-[#1B1E24] border-white/[0.1]"
                      : "bg-slate-900 border-slate-700"
                  }`}
                >
                  {isConfirmingDelete ? (
                    <div className="p-1 space-y-1">
                      <button
                        type="button"
                        disabled={deletingCharId === char.id}
                        onClick={() => handleConfirmDeleteCharacter(char.id)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold cursor-pointer flex items-center justify-center gap-1"
                      >
                        {deletingCharId === char.id && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>تأكيد الحذف</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCharId(null)}
                        className="w-full px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 text-[11px] font-semibold cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={(e) => openEditForm(char, e)}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-200 hover:text-white hover:bg-white/[0.07] flex items-center gap-2 cursor-pointer"
                      >
                        <Edit2 className={`w-3.5 h-3.5 ${isSkyTheme ? "text-[#5EC6F2]" : "text-sky-400"}`} />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCharId(char.id)}
                        className="w-full px-2.5 py-1.5 rounded-lg text-xs font-medium text-rose-300 hover:text-rose-200 hover:bg-rose-500/15 flex items-center gap-2 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                        <span>حذف</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/80 sm:backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
      onClick={() => {
        if (!isClassifying && !isClearingClip) onClose();
      }}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className={`rounded-2xl max-w-4xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[calc(var(--app-vh)*90)] text-slate-100 animate-scaleUp ${
          isSkyTheme
            ? isSkyMinimal
              ? "bg-[#121316] border border-white/[0.08]"
              : "bg-[#14171C] border border-white/[0.09]"
            : "bg-slate-900 border border-slate-700/80"
        }`}
      >
        {/* Unified Header */}
        <div
          className={`px-4 py-3 flex items-center justify-between gap-3 shrink-0 border-b ${
            isSkyTheme
              ? "bg-[#181B20]/80 border-white/[0.07]"
              : "bg-slate-950/90 border-slate-800"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                isSkyTheme
                  ? "bg-[#5EC6F2]/15 text-[#5EC6F2] border-[#5EC6F2]/25"
                  : "bg-sky-500/15 text-sky-400 border-sky-500/25"
              }`}
            >
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                الشخصيات
              </h2>
              {activeTrack && (
                <p className="text-[11px] text-slate-400 truncate">
                  {activeTrack.label} • {activeCuesCount} جملة
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`inline-flex p-0.5 rounded-xl border ${
                isSkyTheme
                  ? "bg-[#101215] border-white/[0.08]"
                  : "bg-slate-900 border-slate-700"
              }`}
            >
              <button
                type="button"
                disabled={isClassifying || isClearingClip}
                onClick={() => setActiveTab("classify")}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === "classify"
                    ? isSkyTheme
                      ? "bg-[#5EC6F2] text-[#0E171D]"
                      : "bg-sky-500 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                التصنيف
              </button>
              <button
                type="button"
                disabled={isClassifying || isClearingClip}
                onClick={() => setActiveTab("display")}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  activeTab === "display"
                    ? isSkyTheme
                      ? "bg-[#5EC6F2] text-[#0E171D]"
                      : "bg-sky-500 text-slate-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                العرض
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={isClassifying || isClearingClip}
              className={`p-1.5 rounded-xl transition-colors cursor-pointer disabled:opacity-40 ${
                isSkyTheme
                  ? "text-slate-400 hover:text-white hover:bg-white/[0.08]"
                  : "text-slate-400 hover:text-white hover:bg-slate-800"
              }`}
              title="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        {activeTab === "classify" ? (
          showCharForm ? (
            /* Dedicated Sub-View for Adding / Editing Character */
            <form
              onSubmit={handleSaveCharacter}
              className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 custom-scrollbar"
            >
              <div className="flex items-center gap-2">
                {characters.length > 0 && (
                  <button
                    type="button"
                    onClick={closeCharForm}
                    className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                      isSkyTheme
                        ? "bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-slate-300"
                        : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300"
                    }`}
                    title="رجوع"
                  >
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
                <h3 className="text-sm font-bold text-white">
                  {editingChar ? `تعديل: ${editingChar.name}` : "إضافة شخصية جديدة"}
                </h3>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4">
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
                  className={`w-20 h-20 rounded-2xl border-2 border-dashed flex flex-col items-center justify-center gap-1 overflow-hidden shrink-0 cursor-pointer transition-colors ${
                    charAvatarPreview
                      ? isSkyTheme
                        ? "border-[#5EC6F2]/70 bg-black/30"
                        : "border-sky-400 bg-black/30"
                      : isSkyTheme
                      ? "border-white/20 hover:border-[#5EC6F2] bg-white/[0.04] text-slate-300"
                      : "border-slate-700 hover:border-sky-400 bg-slate-800/70 text-slate-300"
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
                      <span className="text-[11px] font-bold">صورة</span>
                    </>
                  )}
                </button>

                <div className="flex-1 w-full space-y-3">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="text"
                      maxLength={80}
                      value={charNameInput}
                      onChange={(e) => setCharNameInput(e.target.value)}
                      placeholder="اسم الشخصية"
                      className={`flex-1 px-3 py-2 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-hidden border ${
                        isSkyTheme
                          ? "bg-[#101215] border-white/[0.12] focus:border-[#5EC6F2]"
                          : "bg-slate-950 border-slate-700 focus:border-sky-500"
                      }`}
                    />

                    <div
                      className={`inline-flex rounded-xl p-0.5 border shrink-0 ${
                        isSkyTheme
                          ? "bg-[#101215] border-white/[0.12]"
                          : "bg-slate-950 border-slate-700"
                      }`}
                      role="group"
                      aria-label="نوع الشخصية"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setCharGenderInput("male");
                          setCharFormError(null);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          charGenderInput === "male"
                            ? isSkyTheme
                              ? "bg-[#5EC6F2] text-[#0E171D]"
                              : "bg-sky-500 text-slate-950"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        ذكر
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCharGenderInput("female");
                          setCharFormError(null);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          charGenderInput === "female"
                            ? isSkyTheme
                              ? "bg-[#5EC6F2] text-[#0E171D]"
                              : "bg-sky-500 text-slate-950"
                            : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        أنثى
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 border ${
                        isSkyTheme
                          ? "bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08] text-slate-200"
                          : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200"
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{charAvatarPreview ? "تغيير الصورة" : "اختيار صورة"}</span>
                    </button>

                    <button
                      type="submit"
                      disabled={isSavingChar}
                      className={`px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer flex items-center gap-1.5 disabled:opacity-50 ${
                        isSkyTheme
                          ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                          : "bg-sky-500 hover:bg-sky-400 text-slate-950"
                      }`}
                    >
                      {isSavingChar ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                      <span>{editingChar ? "حفظ التعديل" : "حفظ الشخصية"}</span>
                    </button>
                  </div>
                </div>
              </div>

              {charFormError && (
                <p className="text-xs font-semibold text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-2 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{charFormError}</span>
                </p>
              )}
            </form>
          ) : (
            /* 2-Column Split Classification View: Left = Characters List | Right = Prompt + Compact Model */
            <>
              <div
                dir="ltr"
                className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x md:divide-white/[0.07] overflow-y-auto md:overflow-hidden"
              >
                {/* LEFT COLUMN: Sequential Characters List */}
                <div
                  dir="rtl"
                  className="md:col-span-6 flex flex-col min-h-0 p-3.5 sm:p-4 gap-2.5"
                >
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="relative flex-1 min-w-0">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={charSearchQuery}
                        onChange={(e) => setCharSearchQuery(e.target.value)}
                        placeholder="بحث..."
                        className={`w-full pr-8 pl-6 py-1.5 rounded-xl text-xs text-white placeholder-slate-500 focus:outline-hidden border ${
                          isSkyTheme
                            ? "bg-[#101215] border-white/[0.1] focus:border-[#5EC6F2]"
                            : "bg-slate-950 border-slate-700 focus:border-sky-500"
                        }`}
                      />
                      {charSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setCharSearchQuery("")}
                          className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                          title="مسح البحث"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {selectedCharacterIds.length > 0 && (
                      <button
                        type="button"
                        onClick={handleClearSelection}
                        className={`px-2 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer border shrink-0 ${
                          isSkyTheme
                            ? "bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-slate-300"
                            : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300"
                        }`}
                        title="إلغاء التحديد"
                      >
                        مسح ({selectedCharacterIds.length})
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={openCreateForm}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors cursor-pointer flex items-center gap-1 shrink-0 ${
                        isSkyTheme
                          ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                          : "bg-sky-500 hover:bg-sky-400 text-slate-950"
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>إضافة</span>
                    </button>
                  </div>

                  {/* Sequential Scrollable List */}
                  <div className="flex-1 min-h-[210px] max-h-[340px] md:max-h-none overflow-y-auto custom-scrollbar pl-0.5 space-y-3">
                    {characters.length === 0 ? (
                      <div className="py-10 text-center text-slate-400 space-y-2">
                        <Users className="w-8 h-8 text-slate-600 mx-auto" />
                        <p className="text-xs font-semibold text-slate-300">لا توجد شخصيات محفوظة بعد</p>
                      </div>
                    ) : filteredTotal === 0 ? (
                      <div className="py-8 text-center text-slate-400 text-xs">
                        لا توجد شخصية مطابقة لـ «{charSearchQuery.trim()}»
                      </div>
                    ) : (
                      <>
                        {contextChars.length > 0 && (
                          <div className="space-y-1.5">
                            <span
                              className={`block text-[11px] font-bold px-0.5 ${
                                isSkyTheme ? "text-[#5EC6F2]" : "text-sky-400"
                              }`}
                            >
                              شخصيات المقطع ({contextChars.length})
                            </span>
                            {renderSequentialCharacterList(contextChars, otherChars.length === 0)}
                          </div>
                        )}

                        {otherChars.length > 0 && (
                          <div className="space-y-1.5">
                            {contextChars.length > 0 && (
                              <span className="block text-[11px] font-semibold text-slate-400 px-0.5 pt-1">
                                باقي المكتبة ({otherChars.length})
                              </span>
                            )}
                            {renderSequentialCharacterList(otherChars, true)}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* RIGHT COLUMN: Full-Height Prompt + Compact Model */}
                <div
                  dir="rtl"
                  className="md:col-span-6 flex flex-col min-h-0 p-3.5 sm:p-4 gap-3"
                >
                  {/* Full Prompt Area (takes almost all height) */}
                  <div className="flex-1 flex flex-col min-h-[180px] gap-1.5">
                    <label className="text-xs font-bold text-slate-300">
                      البرومت وتعليمات السياق
                    </label>
                    <textarea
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
                      placeholder="اكتب وصفاً للسياق أو الشخصيات لمساعدة الذكاء الاصطناعي في التوزيع الدقيق..."
                      className={`flex-1 w-full rounded-xl p-3 text-xs leading-relaxed text-white placeholder-slate-500 focus:outline-hidden border resize-none ${
                        isSkyTheme
                          ? "bg-[#101215] border-white/[0.1] focus:border-[#5EC6F2]"
                          : "bg-slate-950 border-slate-700 focus:border-sky-500"
                      }`}
                    />
                  </div>

                  {/* Compact Model Picker (small bottom portion) */}
                  <div className="shrink-0 flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-400 shrink-0">
                      الموديل:
                    </span>
                    <select
                      value={effectiveModel}
                      onChange={(e) => onSelectAiModel(e.target.value)}
                      aria-label="نموذج الذكاء الاصطناعي"
                      className={`flex-1 px-2.5 py-1.5 rounded-xl text-xs text-white focus:outline-hidden border ${
                        isSkyTheme
                          ? "bg-[#101215] border-white/[0.1] focus:border-[#5EC6F2]"
                          : "bg-slate-950 border-slate-700 focus:border-sky-500"
                      }`}
                    >
                      {CLASSIFIER_MODELS.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.name} {m.badge ? `(${m.badge})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  {classifyError && (
                    <div className="shrink-0 rounded-xl px-3 py-2 bg-rose-500/15 border border-rose-500/40 text-rose-200 flex items-center gap-2 text-xs font-semibold">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{classifyError}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Footer Action */}
              <div
                className={`px-4 py-3 flex items-center gap-2 shrink-0 border-t ${
                  isSkyTheme
                    ? "bg-[#181B20]/70 border-white/[0.07]"
                    : "bg-slate-950 border-slate-800"
                }`}
              >
                <button
                  type="button"
                  onClick={handleSubmitClassification}
                  disabled={isClassifying || selectedCharacterIds.length === 0 || !activeTrack || activeCuesCount === 0}
                  className={`flex-1 py-2.5 px-4 font-bold text-xs rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    isSkyTheme
                      ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                      : "bg-sky-500 hover:bg-sky-400 text-slate-950"
                  }`}
                >
                  {isClassifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري تصنيف الشخصيات...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>
                        {selectedCharacterIds.length > 0
                          ? `تصنيف ${activeCuesCount} جملة بـ ${selectedCharacterIds.length} شخصية`
                          : "اختر شخصية واحدة على الأقل للتصنيف"}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </>
          )
        ) : (
          /* Tab 2: Display Styles + Clean Toggle Show/Hide Button + Clean Clear Classification Button */
          <>
            <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
              {/* 1. Display Styles */}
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
                      className={`text-right rounded-2xl p-3 border transition-colors cursor-pointer flex flex-col gap-2.5 ${
                        isSelected
                          ? isSkyTheme
                            ? "bg-[#5EC6F2]/12 border-[#5EC6F2]"
                            : "bg-sky-500/15 border-sky-400"
                          : isSkyTheme
                          ? "bg-white/[0.025] hover:bg-white/[0.06] border-white/[0.07]"
                          : "bg-slate-950/70 hover:bg-slate-800/70 border-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-xs font-bold text-white truncate">
                          {styleMeta.title}
                        </span>
                        {isSelected && (
                          <span
                            className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                              isSkyTheme ? "bg-[#5EC6F2] text-[#0E171D]" : "bg-sky-400 text-slate-950"
                            }`}
                          >
                            <Check className="w-3 h-3 stroke-[3]" />
                          </span>
                        )}
                      </div>

                      <div
                        className={`w-full rounded-xl p-2.5 border ${
                          isSkyTheme
                            ? "bg-[#101215] border-white/[0.06]"
                            : "bg-slate-900 border-slate-800"
                        }`}
                      >
                        {renderMiniPreview(styleMeta.id)}
                      </div>

                      <p className="text-[11px] text-slate-400 leading-snug">
                        {styleMeta.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* 2. Clean Two Direct Action Buttons: Show/Hide Characters + Clear Current Classification */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onToggleCharactersHidden}
                  className={`py-2.5 px-3.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 ${
                    charactersHidden
                      ? isSkyTheme
                        ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D] border-[#5EC6F2]"
                        : "bg-sky-500 hover:bg-sky-400 text-slate-950 border-sky-400"
                      : isSkyTheme
                      ? "bg-white/[0.04] hover:bg-white/[0.09] text-slate-200 border-white/[0.09]"
                      : "bg-slate-800/80 hover:bg-slate-800 text-slate-200 border-slate-700"
                  }`}
                >
                  {charactersHidden ? (
                    <>
                      <Eye className="w-4 h-4" />
                      <span>عرض الشخصيات</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-4 h-4" />
                      <span>إخفاء الشخصيات</span>
                    </>
                  )}
                </button>

                {confirmClearClip ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={isClearingClip}
                      onClick={handleConfirmClear}
                      className="flex-1 py-2.5 px-3 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      {isClearingClip && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>تأكيد الحذف</span>
                    </button>
                    <button
                      type="button"
                      disabled={isClearingClip}
                      onClick={() => setConfirmClearClip(false)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold cursor-pointer border ${
                        isSkyTheme
                          ? "bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 border-white/[0.09]"
                          : "bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700"
                      }`}
                    >
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={!hasClassifiedCharactersInClip}
                    onClick={() => setConfirmClearClip(true)}
                    className="py-2.5 px-3.5 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-35 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>حذف التصنيف الحالي</span>
                  </button>
                )}
              </div>
            </div>

            <div
              className={`px-4 py-3 flex justify-end shrink-0 border-t ${
                isSkyTheme
                  ? "bg-[#181B20]/70 border-white/[0.07]"
                  : "bg-slate-950 border-slate-800"
              }`}
            >
              <button
                type="button"
                onClick={onClose}
                disabled={isClearingClip}
                className={`px-5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  isSkyTheme
                    ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                    : "bg-sky-500 hover:bg-sky-400 text-slate-950"
                }`}
              >
                تم
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
