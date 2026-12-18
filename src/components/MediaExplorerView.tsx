import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  Folder,
  FolderPlus,
  Film,
  Music,
  Play,
  Trash2,
  Download,
  Edit2,
  Check,
  X,
  Search,
  Subtitles,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  FolderInput,
  CheckSquare,
  Square,
  Loader2,
  Tv,
  AlertTriangle,
  MoreHorizontal,
  Plus,
  Menu,
  ArrowUpDown
} from "lucide-react";
import { MediaFile, MediaFolder } from "../types";

export interface MediaExplorerViewProps {
  files: MediaFile[];
  folders: MediaFolder[];
  fileFolderMap: Record<string, string>;
  activeFolderId: string | null;
  currentFile: MediaFile | null;
  loading: boolean;
  uploading?: boolean;
  uploadProgress?: number;
  uploadingFolderName?: string | null;
  uploadingFileName?: string | null;
  onSelectFolder: (id: string | null) => void;
  onSelectFile: (file: MediaFile | null, autoPlay?: boolean) => void;
  onOpenCreateFolder: () => void;
  onOpenEditFolder: (folder: MediaFolder) => void;
  onDeleteFolder: (folderId: string, folderName: string) => void;
  onMoveFile: (fileId: string, targetFolderId: string | null) => void;
  onBulkMove: (fileIds: string[], targetFolderId: string | null) => void;
  onBulkDelete: (fileIds: string[], folderIds: string[]) => void;
  onDeleteFile: (id: string, e?: React.MouseEvent | boolean, skipConfirm?: boolean) => void;
  onStartRename: (file: MediaFile, e?: React.MouseEvent) => void;
  editingId: string | null;
  editTitleText: string;
  setEditTitleText: (val: string) => void;
  onSaveRename: (id: string) => void;
  onUploadClick: () => void;
  onUploadFolderClick?: () => void;
  onOpenYouTubeDownload?: () => void;
  onOpenGradioModal?: () => void;
  onOpenGradioModalForFile: (file: MediaFile) => void;
  onOpenSubtitleOptionsForFile: (file: MediaFile) => void;
  onRefreshFiles: () => void;
  onToggleSidebar?: () => void;
  onBackToLibrary?: () => void;
}

const videoThumbnailCache: Record<string, string> = {};

export function resolveMediaFileUrl(file: MediaFile | null | undefined): string {
  if (!file) return "";
  if (
    file.url &&
    (file.url.startsWith("blob:") ||
      file.url.startsWith("/uploads/") ||
      file.url.startsWith("http://") ||
      file.url.startsWith("https://") ||
      file.url.startsWith("data:") ||
      file.url.startsWith("/api/media/stream/"))
  ) {
    return file.url;
  }
  if (file.url && file.url.trim() !== "") {
    return file.url;
  }
  if (file.filename) {
    return `/api/media/stream/${encodeURIComponent(file.filename)}`;
  }
  return "";
}

export const MediaExplorerView: React.FC<MediaExplorerViewProps> = ({
  files,
  folders,
  fileFolderMap,
  activeFolderId,
  currentFile,
  loading,
  uploading = false,
  uploadProgress = 0,
  uploadingFolderName = null,
  uploadingFileName = null,
  onSelectFolder,
  onSelectFile,
  onOpenCreateFolder,
  onOpenEditFolder,
  onDeleteFolder,
  onBulkMove,
  onBulkDelete,
  onDeleteFile,
  onStartRename,
  editingId,
  editTitleText,
  setEditTitleText,
  onSaveRename,
  onUploadClick,
  onUploadFolderClick,
  onOpenYouTubeDownload,
  onOpenGradioModalForFile,
  onOpenSubtitleOptionsForFile,
  onRefreshFiles,
  onToggleSidebar,
  onBackToLibrary
}) => {
  const [navHistory, setNavHistory] = useState<(string | null)[]>([activeFolderId]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<"all" | "audio" | "video" | "with_sub">("all");
  const [sortField, setSortField] = useState<"date" | "name" | "size">("date");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");

  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(new Set());
  const [selectedFolderIds, setSelectedFolderIds] = useState<Set<string>>(new Set());
  const [lastSelectedFileId, setLastSelectedFileId] = useState<string | null>(null);

  const [thumbnailVersion, setThumbnailVersion] = useState(0);

  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{
    isOpen: boolean;
    type: "single_file" | "single_folder" | "bulk";
    fileId?: string;
    fileName?: string;
    folderId?: string;
    folderName?: string;
    bulkFileIds?: string[];
    bulkFolderIds?: string[];
  }>({
    isOpen: false,
    type: "single_file"
  });

  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    file?: MediaFile;
    folder?: MediaFolder;
  } | null>(null);

  const [showBulkMoveModal, setShowBulkMoveModal] = useState(false);
  const [targetMoveFolderId, setTargetMoveFolderId] = useState<string | null>(null);

  const [draggedFileIds, setDraggedFileIds] = useState<string[]>([]);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setIsAddMenuOpen(false);
      }
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    const handleGlobalClick = () => setContextMenu(null);
    window.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("click", handleGlobalClick);
    return () => {
      window.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("click", handleGlobalClick);
    };
  }, []);

  const activeFolder = useMemo(() => {
    if (!activeFolderId || activeFolderId === "uncategorized") return null;
    return folders.find((f) => f.id === activeFolderId) || null;
  }, [folders, activeFolderId]);

  const folderBreadcrumbs = useMemo(() => {
    if (!activeFolderId || activeFolderId === "uncategorized") return [];
    const path: MediaFolder[] = [];
    let currentId: string | null | undefined = activeFolderId;
    const visited = new Set<string>();
    while (currentId && !visited.has(currentId)) {
      visited.add(currentId);
      const found = folders.find((f) => f.id === currentId);
      if (found) {
        path.unshift(found);
        currentId = found.parentId;
      } else {
        break;
      }
    }
    return path;
  }, [activeFolderId, folders]);

  const getFolderPathName = (folder: MediaFolder): string => {
    const parts: string[] = [folder.name];
    let curParentId = folder.parentId;
    const visited = new Set<string>();
    while (curParentId && !visited.has(curParentId)) {
      visited.add(curParentId);
      const parent = folders.find((f) => f.id === curParentId);
      if (parent) {
        parts.unshift(parent.name);
        curParentId = parent.parentId;
      } else {
        break;
      }
    }
    return parts.join(" / ");
  };

  const navigateToFolder = (folderId: string | null) => {
    if (folderId === activeFolderId) return;
    const nextHistory = navHistory.slice(0, historyIndex + 1);
    nextHistory.push(folderId);
    setNavHistory(nextHistory);
    setHistoryIndex(nextHistory.length - 1);
    onSelectFolder(folderId);
    setSelectedFileIds(new Set());
    setSelectedFolderIds(new Set());
  };

  const handleGoBack = () => {
    if (historyIndex > 0) {
      const nextIndex = historyIndex - 1;
      setHistoryIndex(nextIndex);
      onSelectFolder(navHistory[nextIndex]);
      setSelectedFileIds(new Set());
      setSelectedFolderIds(new Set());
    } else if (activeFolderId !== null) {
      const cur = folders.find((f) => f.id === activeFolderId);
      navigateToFolder(cur?.parentId || null);
    }
  };

  const generateVideoThumbnail = (fileId: string, url: string) => {
    if (videoThumbnailCache[fileId] || !url) return;
    const video = document.createElement("video");
    video.src = url;
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.playsInline = true;
    video.currentTime = 1.2;

    const handleSeeked = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 240;
        canvas.height = 135;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          videoThumbnailCache[fileId] = canvas.toDataURL("image/jpeg", 0.7);
          setThumbnailVersion((v) => v + 1);
        }
      } catch {
        // Ignore CORS / unsupported frame errors
      } finally {
        video.remove();
      }
    };

    video.addEventListener("seeked", handleSeeked, { once: true });
    video.addEventListener("error", () => video.remove(), { once: true });
    video.load();
  };

  useEffect(() => {
    const videoFiles = files.filter((f) => f.type === "video");
    videoFiles.slice(0, 12).forEach((vf) => {
      if (!videoThumbnailCache[vf.id]) {
        generateVideoThumbnail(vf.id, resolveMediaFileUrl(vf));
      }
    });
  }, [files]);

  const filteredFiles = useMemo(() => {
    return files
      .filter((file) => {
        if (!searchQuery.trim()) {
          if (activeFolderId === null || activeFolderId === "uncategorized") {
            if (fileFolderMap[file.id]) return false;
          } else {
            if (fileFolderMap[file.id] !== activeFolderId) return false;
          }
        } else if (activeFolderId !== null && activeFolderId !== "uncategorized") {
          if (fileFolderMap[file.id] !== activeFolderId) return false;
        }

        if (filterType === "video" && file.type !== "video") return false;
        if (filterType === "audio" && file.type !== "audio") return false;
        if (filterType === "with_sub" && (!file.subtitles || file.subtitles.length === 0)) return false;

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchTitle = file.title.toLowerCase().includes(q);
          const matchName = file.originalName.toLowerCase().includes(q);
          const matchSub = file.subtitles?.some(
            (s) => s.label.toLowerCase().includes(q) || s.language?.toLowerCase().includes(q)
          );
          return matchTitle || matchName || matchSub;
        }

        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortField === "name") {
          cmp = a.title.localeCompare(b.title, "ar");
        } else if (sortField === "size") {
          cmp = (a.size || 0) - (b.size || 0);
        } else {
          cmp = new Date(a.uploadedAt).getTime() - new Date(b.uploadedAt).getTime();
        }
        return sortDirection === "asc" ? cmp : -cmp;
      });
  }, [files, fileFolderMap, activeFolderId, filterType, searchQuery, sortField, sortDirection, thumbnailVersion]);

  const displayedFolders = useMemo(() => {
    let list: MediaFolder[] = [];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = folders.filter((f) => f.name.toLowerCase().includes(q));
    } else if (activeFolderId === null) {
      list = folders.filter((f) => !f.parentId);
    } else if (activeFolderId === "uncategorized") {
      list = [];
    } else {
      list = folders.filter((f) => f.parentId === activeFolderId);
    }

    return list.sort((a, b) => {
      const cmp =
        sortField === "date"
          ? new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          : a.name.localeCompare(b.name, "ar");
      return sortDirection === "asc" ? cmp : -cmp;
    });
  }, [folders, activeFolderId, searchQuery, sortField, sortDirection]);

  const formatFileSize = (bytes: number) => {
    if (!bytes || isNaN(bytes)) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const handleToggleSelectionMode = () => {
    setIsSelectionMode((prev) => {
      const next = !prev;
      if (!next) {
        setSelectedFileIds(new Set());
        setSelectedFolderIds(new Set());
      }
      return next;
    });
  };

  const handleToggleSelectFile = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (e.shiftKey && lastSelectedFileId) {
      const ids = filteredFiles.map((f) => f.id);
      const start = ids.indexOf(lastSelectedFileId);
      const end = ids.indexOf(id);
      if (start !== -1 && end !== -1) {
        const [min, max] = [Math.min(start, end), Math.max(start, end)];
        const range = ids.slice(min, max + 1);
        setSelectedFileIds((prev) => new Set([...prev, ...range]));
        return;
      }
    }

    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setLastSelectedFileId(id);
  };

  const handleSelectAll = () => {
    if (
      (filteredFiles.length > 0 || displayedFolders.length > 0) &&
      selectedFileIds.size === filteredFiles.length &&
      selectedFolderIds.size === displayedFolders.length
    ) {
      setSelectedFileIds(new Set());
      setSelectedFolderIds(new Set());
    } else {
      setSelectedFileIds(new Set(filteredFiles.map((f) => f.id)));
      setSelectedFolderIds(new Set(displayedFolders.map((f) => f.id)));
    }
  };

  const handleClickFile = (file: MediaFile, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSelectionMode || e.ctrlKey || e.metaKey || e.shiftKey) {
      if (!isSelectionMode) setIsSelectionMode(true);
      handleToggleSelectFile(file.id, e);
    } else {
      onSelectFile(file, true);
    }
  };

  const handleClickFolder = (folder: MediaFolder, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSelectionMode || e.ctrlKey || e.metaKey || e.shiftKey) {
      if (!isSelectionMode) setIsSelectionMode(true);
      setSelectedFolderIds((prev) => {
        const next = new Set(prev);
        if (next.has(folder.id)) next.delete(folder.id);
        else next.add(folder.id);
        return next;
      });
    } else {
      navigateToFolder(folder.id);
    }
  };

  const handleFileDragStart = (e: React.DragEvent, fileId: string) => {
    const ids = selectedFileIds.has(fileId) ? Array.from(selectedFileIds) : [fileId];
    setDraggedFileIds(ids);
    e.dataTransfer.setData("text/plain", JSON.stringify(ids));
    e.dataTransfer.effectAllowed = "move";
  };

  const handleFolderDragOver = (e: React.DragEvent, folderId: string | null) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverFolderId(folderId);
  };

  const handleFolderDrop = (e: React.DragEvent, targetFolderId: string | null) => {
    e.preventDefault();
    setDragOverFolderId(null);
    if (draggedFileIds.length > 0) {
      onBulkMove(draggedFileIds, targetFolderId);
      setDraggedFileIds([]);
    }
  };

  const openMenuAtElement = (
    e: React.MouseEvent<HTMLButtonElement>,
    payload: { file?: MediaFile; folder?: MediaFolder }
  ) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 216;
    const menuHeight = payload.file ? 280 : 140;
    const x = Math.max(12, Math.min(rect.left, window.innerWidth - menuWidth - 12));
    const y = Math.min(rect.bottom + 6, window.innerHeight - menuHeight - 12);
    setContextMenu({ x, y, ...payload });
  };

  const triggerDeleteSingleFile = (file: MediaFile, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setDeleteConfirmModal({
      isOpen: true,
      type: "single_file",
      fileId: file.id,
      fileName: file.title
    });
  };

  const triggerDeleteSingleFolder = (folder: MediaFolder, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setDeleteConfirmModal({
      isOpen: true,
      type: "single_folder",
      folderId: folder.id,
      folderName: folder.name
    });
  };

  const triggerBulkDelete = () => {
    if (selectedFileIds.size === 0 && selectedFolderIds.size === 0) return;
    setDeleteConfirmModal({
      isOpen: true,
      type: "bulk",
      bulkFileIds: Array.from(selectedFileIds),
      bulkFolderIds: Array.from(selectedFolderIds)
    });
  };

  const handleConfirmDelete = () => {
    if (deleteConfirmModal.type === "single_file" && deleteConfirmModal.fileId) {
      onDeleteFile(deleteConfirmModal.fileId, undefined, true);
    } else if (
      deleteConfirmModal.type === "single_folder" &&
      deleteConfirmModal.folderId &&
      deleteConfirmModal.folderName
    ) {
      onDeleteFolder(deleteConfirmModal.folderId, deleteConfirmModal.folderName);
    } else if (deleteConfirmModal.type === "bulk") {
      onBulkDelete(deleteConfirmModal.bulkFileIds || [], deleteConfirmModal.bulkFolderIds || []);
      setSelectedFileIds(new Set());
      setSelectedFolderIds(new Set());
      setIsSelectionMode(false);
    }
    setDeleteConfirmModal({ isOpen: false, type: "single_file" });
  };

  const selectedTotalCount = selectedFileIds.size + selectedFolderIds.size;
  const isAllSelected =
    (filteredFiles.length > 0 || displayedFolders.length > 0) &&
    selectedFileIds.size === filteredFiles.length &&
    selectedFolderIds.size === displayedFolders.length;

  return (
    <div
      className="flex-1 flex flex-col h-full min-h-0 bg-[#121316] text-slate-100 overflow-hidden select-none font-['IBM_Plex_Sans_Arabic','Tajawal',system-ui,sans-serif]"
      dir="rtl"
    >
      {/* ======================================================== */}
      {/* 1. CLEAN SINGLE HEADER (Matches sky_minimal Top Bar)     */}
      {/* ======================================================== */}
      <header className="w-full max-w-4xl mx-auto px-3.5 sm:px-6 pt-3 pb-2 shrink-0 flex flex-wrap items-center justify-between gap-2.5">
        {/* Right (RTL Start): Back + Title / Breadcrumb */}
        <div className="flex items-center gap-2 min-w-0">
          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="md:hidden w-10 h-10 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] text-[#D1D5DB] hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="القائمة"
            >
              <Menu className="w-4.5 h-4.5" />
            </button>
          )}

          {(activeFolderId !== null || onBackToLibrary) && (
            <button
              type="button"
              onClick={() => {
                if (activeFolderId !== null) handleGoBack();
                else onBackToLibrary?.();
              }}
              className="w-10 h-10 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] active:scale-95 text-[#5EC6F2] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title={activeFolderId !== null ? "الرجوع للمجلد السابق" : "العودة للمكتبة"}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}

          <nav className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => navigateToFolder(null)}
              className={`text-sm sm:text-base font-bold transition-colors cursor-pointer shrink-0 ${
                activeFolderId === null ? "text-white" : "text-[#9AA3AF] hover:text-white"
              }`}
            >
              مكتبة الصوت
            </button>

            {folderBreadcrumbs.map((crumb, idx) => {
              const isLast = idx === folderBreadcrumbs.length - 1;
              return (
                <React.Fragment key={crumb.id}>
                  <ChevronLeft className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />
                  {isLast ? (
                    <span className="text-sm sm:text-base font-bold text-white truncate max-w-[160px] sm:max-w-[240px]">
                      {crumb.name}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigateToFolder(crumb.id)}
                      className="text-sm font-medium text-[#9AA3AF] hover:text-white transition-colors cursor-pointer truncate max-w-[120px]"
                    >
                      {crumb.name}
                    </button>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        {/* Left (RTL End): Search + Primary Add + More Menu */}
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <div className="relative flex-1 sm:flex-initial sm:w-56">
            <Search className="w-4 h-4 text-[#6B7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="بحث..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-10 pl-8 pr-9 text-xs sm:text-sm bg-[#181B20] text-white placeholder:text-[#6B7280] border border-white/[0.06] rounded-xl focus:outline-hidden focus:border-[#5EC6F2]/60 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="w-7 h-7 rounded-lg absolute left-1.5 top-1/2 -translate-y-1/2 text-[#9AA3AF] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Add Button (+ إضافة) */}
          <div className="relative shrink-0" ref={addMenuRef}>
            <button
              type="button"
              onClick={() => {
                setIsAddMenuOpen((v) => !v);
                setIsMoreMenuOpen(false);
              }}
              className="h-10 px-3.5 rounded-xl bg-[#5EC6F2] hover:bg-[#77D2F7] active:scale-95 text-[#0E171D] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
              title="إضافة صوتيات أو مجلد"
            >
              <Plus className="w-4 h-4 stroke-[2.4]" />
              <span>إضافة</span>
            </button>

            {isAddMenuOpen && (
              <div
                className="absolute left-0 top-full mt-1.5 z-50 min-w-[205px] bg-[#1B1E24] rounded-2xl p-1.5 shadow-2xl border border-white/[0.09] text-right animate-scaleUp"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    setIsAddMenuOpen(false);
                    onUploadClick();
                  }}
                  disabled={uploading}
                  className="w-full px-3 py-2.5 hover:bg-white/[0.06] text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-2.5 cursor-pointer disabled:opacity-40"
                >
                  <Music className="w-4 h-4 text-[#5EC6F2]" />
                  <span>رفع ملفات</span>
                </button>

                {onUploadFolderClick && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddMenuOpen(false);
                      onUploadFolderClick();
                    }}
                    disabled={uploading}
                    className="w-full px-3 py-2.5 hover:bg-white/[0.06] text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-2.5 cursor-pointer disabled:opacity-40"
                  >
                    <FolderInput className="w-4 h-4 text-[#5EC6F2]" />
                    <span>رفع مجلد كامل</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setIsAddMenuOpen(false);
                    onOpenCreateFolder();
                  }}
                  className="w-full px-3 py-2.5 hover:bg-white/[0.06] text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-2.5 cursor-pointer"
                >
                  <FolderPlus className="w-4 h-4 text-[#5EC6F2]" />
                  <span>إنشاء مجلد جديد</span>
                </button>

                {onOpenYouTubeDownload && (
                  <>
                    <div className="my-1 border-t border-white/[0.07]" />
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddMenuOpen(false);
                        onOpenYouTubeDownload();
                      }}
                      className="w-full px-3 py-2.5 hover:bg-white/[0.06] text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-2.5 cursor-pointer"
                    >
                      <Tv className="w-4 h-4 text-[#5EC6F2]" />
                      <span>استيراد من يوتيوب</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Overflow Menu (⋯) */}
          <div className="relative shrink-0" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => {
                setIsMoreMenuOpen((v) => !v);
                setIsAddMenuOpen(false);
              }}
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                isMoreMenuOpen
                  ? "bg-[#5EC6F2] text-[#0E171D]"
                  : "text-[#D1D5DB] hover:text-white hover:bg-white/[0.06]"
              }`}
              title="خيارات"
            >
              <MoreHorizontal className="w-5 h-5" />
            </button>

            {isMoreMenuOpen && (
              <div
                className="absolute left-0 top-full mt-1.5 z-50 min-w-[210px] bg-[#1B1E24] rounded-2xl p-1.5 shadow-2xl border border-white/[0.09] text-right animate-scaleUp"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => {
                    handleToggleSelectionMode();
                    setIsMoreMenuOpen(false);
                  }}
                  className="w-full px-3 py-2.5 hover:bg-white/[0.06] text-white rounded-xl text-xs font-semibold transition-colors flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <CheckSquare className="w-4 h-4 text-[#5EC6F2]" />
                    <span>{isSelectionMode ? "إلغاء التحديد المتعدد" : "تحديد متعدد"}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onRefreshFiles();
                    setIsMoreMenuOpen(false);
                  }}
                  className="w-full px-3 py-2.5 hover:bg-white/[0.06] text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-2.5 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 text-[#5EC6F2] ${loading ? "animate-spin" : ""}`} />
                  <span>تحديث القائمة</span>
                </button>

                <div className="my-1 border-t border-white/[0.07]" />

                <div className="px-3 py-1.5 flex items-center justify-between text-[11px] text-[#9AA3AF]">
                  <span>الترتيب</span>
                  <button
                    type="button"
                    onClick={() => setSortDirection((d) => (d === "asc" ? "desc" : "asc"))}
                    className="text-[#5EC6F2] hover:underline flex items-center gap-1 cursor-pointer font-semibold"
                  >
                    <ArrowUpDown className="w-3 h-3" />
                    <span>{sortDirection === "asc" ? "تصاعدي" : "تنازلي"}</span>
                  </button>
                </div>

                {(
                  [
                    { id: "date", label: "الأحدث إضافة" },
                    { id: "name", label: "الاسم" },
                    { id: "size", label: "الحجم" }
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSortField(item.id);
                      setIsMoreMenuOpen(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                      sortField === item.id
                        ? "bg-[#5EC6F2]/12 text-[#5EC6F2]"
                        : "text-[#D1D5DB] hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
                    <span>{item.label}</span>
                    {sortField === item.id && <Check className="w-3.5 h-3.5 text-[#5EC6F2]" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ======================================================== */}
      {/* 2. QUIET FILTER STRIP / CONTEXTUAL SELECTION BAR         */}
      {/* ======================================================== */}
      <div className="w-full max-w-4xl mx-auto px-3.5 sm:px-6 pb-2 shrink-0">
        {isSelectionMode ? (
          <div className="flex items-center justify-between gap-2 bg-[#181B20] border border-white/[0.08] rounded-2xl px-3 py-2 animate-fadeIn">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSelectAll}
                className="h-9 px-3 rounded-xl hover:bg-white/[0.06] text-xs font-semibold text-white flex items-center gap-2 cursor-pointer transition-colors"
              >
                {isAllSelected ? (
                  <CheckSquare className="w-4 h-4 text-[#5EC6F2]" />
                ) : (
                  <Square className="w-4 h-4 text-[#9AA3AF]" />
                )}
                <span>الكل</span>
              </button>
              <span className="text-xs text-[#9AA3AF] tabular-nums">{selectedTotalCount} محدد</span>
            </div>

            <div className="flex items-center gap-1.5">
              {selectedFileIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setShowBulkMoveModal(true)}
                  className="h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <FolderInput className="w-3.5 h-3.5 text-[#5EC6F2]" />
                  <span>نقل</span>
                </button>
              )}

              <button
                type="button"
                onClick={triggerBulkDelete}
                disabled={selectedTotalCount === 0}
                className="h-9 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 disabled:opacity-35 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف</span>
              </button>

              <button
                type="button"
                onClick={handleToggleSelectionMode}
                className="w-9 h-9 rounded-xl hover:bg-white/[0.06] text-[#9AA3AF] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                title="إلغاء التحديد"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-5 border-b border-white/[0.06]">
            {(
              [
                { id: "all", label: "الكل" },
                { id: "audio", label: "صوت" },
                { id: "video", label: "فيديو" },
                { id: "with_sub", label: "مترجم" }
              ] as const
            ).map((tab) => {
              const active = filterType === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`relative py-2.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    active ? "text-[#5EC6F2]" : "text-[#9AA3AF] hover:text-white"
                  }`}
                >
                  <span>{tab.label}</span>
                  {active && (
                    <span className="absolute bottom-0 inset-x-0 h-[2px] rounded-full bg-[#5EC6F2]" />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* ======================================================== */}
      {/* 3. CALM STREAMING AUDIO TRACKLIST & FOLDERS              */}
      {/* ======================================================== */}
      <main
        className="flex-1 min-h-0 overflow-y-auto"
        onClick={() => {
          if (isSelectionMode) {
            setSelectedFileIds(new Set());
            setSelectedFolderIds(new Set());
          }
        }}
      >
        <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 pt-2 pb-10 space-y-6">
          {/* Upload Progress Banner */}
          {uploading && (
            <div className="bg-[#181B20] border border-[#5EC6F2]/30 rounded-2xl p-3.5 animate-fadeIn">
              <div className="flex items-center justify-between gap-3 mb-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Loader2 className="w-4 h-4 animate-spin text-[#5EC6F2] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">
                      {uploadingFolderName
                        ? `جاري رفع "${uploadingFolderName}"`
                        : uploadingFileName
                        ? `جاري رفع ${uploadingFileName}`
                        : "جاري الرفع..."}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono font-bold text-[#5EC6F2] tabular-nums shrink-0">
                  {uploadProgress}%
                </span>
              </div>
              <div className="w-full h-1 bg-[#262A33] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#5EC6F2] rounded-full transition-all duration-300"
                  style={{ width: `${Math.max(5, uploadProgress)}%` }}
                />
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-24 flex flex-col items-center justify-center text-[#9AA3AF] gap-3">
              <Loader2 className="w-7 h-7 animate-spin text-[#5EC6F2]" />
              <p className="text-xs font-medium">جاري التحميل...</p>
            </div>
          ) : displayedFolders.length === 0 && filteredFiles.length === 0 ? (
            <div className="py-24 flex flex-col items-center justify-center text-center gap-4">
              <div className="w-16 h-16 rounded-full bg-[#1B2028] border border-[#5EC6F2]/25 flex items-center justify-center">
                <div className="w-7 h-7 rounded-full bg-[#12151A] border border-white/10 flex items-center justify-center text-[#5EC6F2]">
                  <Music className="w-3.5 h-3.5" />
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">
                  {searchQuery.trim() ? "لا توجد نتائج مطابقة" : "لا توجد مقاطع هنا"}
                </p>
                <p className="text-xs text-[#9AA3AF]">
                  {searchQuery.trim()
                    ? "جرّب كلمة بحث أخرى"
                    : "أضف مقاطع صوتية أو مجلدات للبدء"}
                </p>
              </div>
              {!searchQuery.trim() && (
                <button
                  type="button"
                  onClick={onUploadClick}
                  className="h-10 px-5 rounded-full bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D] text-xs font-bold flex items-center gap-2 transition-all cursor-pointer active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                  <span>رفع ملفات</span>
                </button>
              )}
            </div>
          ) : (
            <>
              {/* Folders Section */}
              {displayedFolders.length > 0 && (
                <section className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {displayedFolders.map((folder) => {
                      const isSelected = selectedFolderIds.has(folder.id);
                      const isDragOver = dragOverFolderId === folder.id;
                      const folderFilesCount = files.filter((f) => fileFolderMap[f.id] === folder.id).length;
                      const subfoldersCount = folders.filter((f) => f.parentId === folder.id).length;

                      return (
                        <div
                          key={folder.id}
                          onDragOver={(e) => handleFolderDragOver(e, folder.id)}
                          onDragLeave={() => setDragOverFolderId(null)}
                          onDrop={(e) => handleFolderDrop(e, folder.id)}
                          onClick={(e) => handleClickFolder(folder, e)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setContextMenu({ x: e.clientX, y: e.clientY, folder });
                          }}
                          className={`min-h-[58px] px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition-colors group ${
                            isDragOver
                              ? "bg-[#5EC6F2]/18 ring-1 ring-[#5EC6F2]"
                              : isSelected
                              ? "bg-[#5EC6F2]/12"
                              : "bg-[#16181D] hover:bg-[#1B1E24]"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            {isSelectionMode && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  e.stopPropagation();
                                  setSelectedFolderIds((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(folder.id)) next.delete(folder.id);
                                    else next.add(folder.id);
                                    return next;
                                  });
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="w-4 h-4 accent-[#5EC6F2] cursor-pointer shrink-0"
                              />
                            )}
                            <div className="w-10 h-10 rounded-full bg-white/[0.04] flex items-center justify-center shrink-0 text-[#5EC6F2]">
                              <Folder className="w-4.5 h-4.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-semibold text-white truncate">{folder.name}</p>
                              <p className="text-xs text-[#9AA3AF] tabular-nums truncate">
                                {folderFilesCount} ملف
                                {subfoldersCount > 0 ? ` · ${subfoldersCount} مجلد` : ""}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => openMenuAtElement(e, { folder })}
                            className="w-10 h-10 rounded-xl text-[#9AA3AF] hover:text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                            title="خيارات المجلد"
                          >
                            <MoreHorizontal className="w-4.5 h-4.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Audio & Media Tracks */}
              {filteredFiles.length > 0 && (
                <section className="space-y-1">
                  {filteredFiles.map((file) => {
                    const isSelected = selectedFileIds.has(file.id);
                    const isPlaying = currentFile?.id === file.id;
                    const subCount = file.subtitles?.length || 0;
                    const assignedFolder = searchQuery.trim()
                      ? folders.find((f) => f.id === fileFolderMap[file.id])
                      : null;
                    const videoThumb = videoThumbnailCache[file.id];

                    return (
                      <div
                        key={file.id}
                        draggable={!isSelectionMode}
                        onDragStart={(e) => handleFileDragStart(e, file.id)}
                        onClick={(e) => handleClickFile(file, e)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          setContextMenu({ x: e.clientX, y: e.clientY, file });
                        }}
                        className={`min-h-[62px] px-3 py-2 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition-colors group ${
                          isSelected
                            ? "bg-[#5EC6F2]/14"
                            : isPlaying
                            ? "bg-[#5EC6F2]/[0.08]"
                            : "hover:bg-white/[0.04]"
                        }`}
                      >
                        <div className="flex items-center gap-3.5 min-w-0 flex-1">
                          {isSelectionMode && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) => handleToggleSelectFile(file.id, e as any)}
                              onClick={(e) => e.stopPropagation()}
                              className="w-4 h-4 accent-[#5EC6F2] cursor-pointer shrink-0"
                            />
                          )}

                          {/* Signature sky_minimal Audio Disc / Video Cover */}
                          {file.type === "audio" && !file.thumbnailUrl ? (
                            <div
                              className={`w-11 h-11 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                isPlaying
                                  ? "border-[#5EC6F2]/50 bg-[#5EC6F2]/12"
                                  : "border-white/[0.08] bg-[#1B2028] group-hover:border-[#5EC6F2]/30"
                              }`}
                            >
                              <div className="w-5.5 h-5.5 rounded-full bg-[#12151A] border border-white/10 flex items-center justify-center text-[#5EC6F2]">
                                {isPlaying ? (
                                  <Play className="w-2.5 h-2.5 fill-current translate-x-[0.5px]" />
                                ) : (
                                  <Music className="w-2.5 h-2.5" />
                                )}
                              </div>
                            </div>
                          ) : (
                            <div className="w-11 h-11 rounded-xl bg-[#181B20] border border-white/[0.07] flex items-center justify-center shrink-0 overflow-hidden relative">
                              {(file.type === "video" && videoThumb) || (file.type === "audio" && file.thumbnailUrl) ? (
                                <img
                                  src={file.type === "video" ? videoThumb : file.thumbnailUrl}
                                  alt={file.title}
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <Film className="w-4.5 h-4.5 text-[#9AA3AF]" />
                              )}
                              <div className="absolute inset-0 bg-black/35 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                <Play className="w-3.5 h-3.5 fill-current text-white" />
                              </div>
                            </div>
                          )}

                          {/* Title & Clean Single-Line Metadata */}
                          {editingId === file.id ? (
                            <div
                              className="flex items-center gap-1.5 flex-1 min-w-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <input
                                type="text"
                                value={editTitleText}
                                onChange={(e) => setEditTitleText(e.target.value)}
                                className="text-sm px-3 py-1.5 bg-[#121316] border border-[#5EC6F2] rounded-xl text-white w-full focus:outline-hidden"
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") onSaveRename(file.id);
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => onSaveRename(file.id)}
                                className="w-9 h-9 rounded-xl bg-[#5EC6F2] text-[#0E171D] flex items-center justify-center cursor-pointer shrink-0"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                            </div>
                          ) : (
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-sm font-semibold truncate transition-colors ${
                                  isPlaying ? "text-[#5EC6F2]" : "text-white"
                                }`}
                                title={file.title}
                              >
                                {file.title}
                              </p>
                              <p className="text-xs text-[#9AA3AF] tabular-nums truncate mt-0.5">
                                {file.type === "video" ? "فيديو" : "صوت"}
                                {" · "}
                                {formatFileSize(file.size)}
                                {subCount > 0 ? ` · ${subCount === 1 ? "ترجمة" : `${subCount} مسارات`}` : ""}
                                {assignedFolder ? ` · ${assignedFolder.name}` : ""}
                              </p>
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => openMenuAtElement(e, { file })}
                          className="w-10 h-10 rounded-xl text-[#9AA3AF] hover:text-white hover:bg-white/[0.06] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                          title="خيارات"
                        >
                          <MoreHorizontal className="w-4.5 h-4.5" />
                        </button>
                      </div>
                    );
                  })}
                </section>
              )}
            </>
          )}
        </div>
      </main>

      {/* ======================================================== */}
      {/* 4. ITEM CONTEXT / OVERFLOW MENU (Matches sky_minimal)    */}
      {/* ======================================================== */}
      {contextMenu && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed z-50 w-52 bg-[#1B1E24] rounded-2xl shadow-2xl border border-white/[0.09] p-1.5 text-xs font-semibold text-white animate-scaleUp text-right"
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.file && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (contextMenu.file) onSelectFile(contextMenu.file, true);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-2 text-right hover:bg-white/[0.06] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Play className="w-4 h-4 text-[#5EC6F2] fill-current" />
                <span>تشغيل</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (contextMenu.file) onOpenGradioModalForFile(contextMenu.file);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-2 text-right hover:bg-white/[0.06] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Sparkles className="w-4 h-4 text-[#5EC6F2]" />
                <span>تفريغ بالذكاء</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (contextMenu.file) onOpenSubtitleOptionsForFile(contextMenu.file);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-2 text-right hover:bg-white/[0.06] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Subtitles className="w-4 h-4 text-[#5EC6F2]" />
                <span>الترجمات</span>
              </button>

              <div className="my-1 border-t border-white/[0.07]" />

              <button
                type="button"
                onClick={() => {
                  if (contextMenu.file) {
                    setSelectedFileIds(new Set([contextMenu.file.id]));
                    setShowBulkMoveModal(true);
                  }
                  setContextMenu(null);
                }}
                className="w-full px-3 py-2 text-right hover:bg-white/[0.06] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <FolderInput className="w-4 h-4 text-[#9AA3AF]" />
                <span>نقل إلى مجلد</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  if (contextMenu.file) onStartRename(contextMenu.file, e);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-2 text-right hover:bg-white/[0.06] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Edit2 className="w-4 h-4 text-[#9AA3AF]" />
                <span>إعادة تسمية</span>
              </button>

              <a
                href={`/api/media/download/${contextMenu.file.id}`}
                onClick={() => setContextMenu(null)}
                className="w-full px-3 py-2 text-right hover:bg-white/[0.06] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4 text-[#9AA3AF]" />
                <span>تحميل</span>
              </a>

              <div className="my-1 border-t border-white/[0.07]" />

              <button
                type="button"
                onClick={(e) => {
                  if (contextMenu.file) triggerDeleteSingleFile(contextMenu.file, e);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-2 text-right hover:bg-rose-500/15 text-rose-300 rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4 text-rose-400" />
                <span>حذف</span>
              </button>
            </>
          )}

          {contextMenu.folder && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (contextMenu.folder) navigateToFolder(contextMenu.folder.id);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-2 text-right hover:bg-white/[0.06] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Folder className="w-4 h-4 text-[#5EC6F2]" />
                <span>فتح المجلد</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (contextMenu.folder) onOpenEditFolder(contextMenu.folder);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-2 text-right hover:bg-white/[0.06] rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Edit2 className="w-4 h-4 text-[#9AA3AF]" />
                <span>تعديل الاسم</span>
              </button>

              <div className="my-1 border-t border-white/[0.07]" />

              <button
                type="button"
                onClick={(e) => {
                  if (contextMenu.folder) triggerDeleteSingleFolder(contextMenu.folder, e);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-2 text-right hover:bg-rose-500/15 text-rose-300 rounded-xl flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Trash2 className="w-4 h-4 text-rose-400" />
                <span>حذف المجلد</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* 5. BULK MOVE MODAL                                       */}
      {/* ======================================================== */}
      {showBulkMoveModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowBulkMoveModal(false)}
        >
          <div
            className="bg-[#16181D] rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-white/[0.09] text-white animate-scaleUp"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/[0.07]">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#5EC6F2]/12 text-[#5EC6F2] flex items-center justify-center">
                  <FolderInput className="w-4 h-4" />
                </div>
                <h3 className="font-bold text-white text-sm">نقل ({selectedFileIds.size}) ملف</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBulkMoveModal(false)}
                className="w-8 h-8 rounded-xl hover:bg-white/[0.06] text-[#9AA3AF] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="py-3 space-y-1 max-h-60 overflow-y-auto">
              <button
                type="button"
                onClick={() => setTargetMoveFolderId(null)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  targetMoveFolderId === null
                    ? "bg-[#5EC6F2]/15 text-[#5EC6F2]"
                    : "hover:bg-white/[0.05] text-[#D1D5DB]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Music className="w-4 h-4 opacity-80" />
                  <span>المجلد الرئيسي</span>
                </span>
                {targetMoveFolderId === null && <Check className="w-4 h-4 text-[#5EC6F2]" />}
              </button>

              {folders.map((folder) => (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setTargetMoveFolderId(folder.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    targetMoveFolderId === folder.id
                      ? "bg-[#5EC6F2]/15 text-[#5EC6F2]"
                      : "hover:bg-white/[0.05] text-[#D1D5DB]"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Folder className="w-4 h-4 shrink-0 text-[#9AA3AF]" />
                    <span className="truncate">{getFolderPathName(folder)}</span>
                  </span>
                  {targetMoveFolderId === folder.id && <Check className="w-4 h-4 text-[#5EC6F2] shrink-0" />}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-white/[0.07]">
              <button
                type="button"
                onClick={() => {
                  onBulkMove(Array.from(selectedFileIds), targetMoveFolderId);
                  setShowBulkMoveModal(false);
                  setSelectedFileIds(new Set());
                  setIsSelectionMode(false);
                }}
                className="flex-1 py-2.5 bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D] rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                تأكيد النقل
              </button>
              <button
                type="button"
                onClick={() => setShowBulkMoveModal(false)}
                className="px-4 py-2.5 bg-white/[0.06] hover:bg-white/[0.1] text-[#D1D5DB] rounded-xl text-xs font-semibold cursor-pointer transition-colors"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 6. DELETE CONFIRMATION MODAL                             */}
      {/* ======================================================== */}
      {deleteConfirmModal.isOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn"
          onClick={() => setDeleteConfirmModal({ isOpen: false, type: "single_file" })}
        >
          <div
            className="bg-[#16181D] rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-white/[0.09] animate-scaleUp text-right text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-white text-sm">تأكيد الحذف</h3>
                <p className="text-xs text-[#9AA3AF] mt-0.5">
                  {deleteConfirmModal.type === "single_file"
                    ? `حذف "${deleteConfirmModal.fileName}" نهائياً؟`
                    : deleteConfirmModal.type === "single_folder"
                    ? `حذف مجلد "${deleteConfirmModal.folderName}" نهائياً؟`
                    : `حذف ${deleteConfirmModal.bulkFileIds?.length || 0} ملف و ${deleteConfirmModal.bulkFolderIds?.length || 0} مجلد؟`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-3 border-t border-white/[0.07]">
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="flex-1 py-2.5 bg-rose-500 hover:bg-rose-400 text-white rounded-xl text-xs font-bold cursor-pointer active:scale-95 transition-all"
              >
                حذف
              </button>
              <button
                type="button"
                onClick={() => setDeleteConfirmModal({ isOpen: false, type: "single_file" })}
                className="px-4 py-2.5 bg-white/[0.06] hover:bg-white/[0.1] text-[#D1D5DB] rounded-xl text-xs font-semibold cursor-pointer transition-colors"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
