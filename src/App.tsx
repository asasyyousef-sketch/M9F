import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Sidebar } from "./components/Sidebar";
import { Explorer } from "./components/Explorer";
import { AIWorkspace, type AIFolder, type AICard } from "./components/AIWorkspace";
import { AskAIWorkspace } from "./components/AskAIWorkspace";
import { AICorrectorWorkspace } from "./components/AICorrectorWorkspace";
import { RecycleBin } from "./components/RecycleBin";
import { MediaPlayerWorkspace } from "./components/MediaPlayerWorkspace";
import { BookReaderWorkspace } from "./components/BookReaderWorkspace";
import { NotesWorkspace } from "./components/NotesWorkspace";
import { ShadowingWorkspace } from "./components/ShadowingWorkspace";
import { VerbsWorkspace } from "./components/VerbsWorkspace";
import { WritingDuelWorkspace } from "./components/WritingDuelWorkspace";
import { LiveWorkspace } from "./components/LiveWorkspace";
import {
  CreateFolderModal,
  AddCardModal,
  ImagePickerModal,
  ReviewSetupModal,
  EditFolderModal,
  EditCardModal
} from "./components/Modals";
import { SettingsModal } from "./components/SettingsModal";
import { ShareFolderModal, ImportSharedDeckModal } from "./components/ShareModals";
import { ReviewSession } from "./components/ReviewSession";
import { MobileBottomNav } from "./components/MobileBottomNav";
import { OfflineIndicator } from "./components/PWAInstallBanner";
import { Folder, Flashcard, ReviewMethod, DbStatus, TranscriptDocument, SharedDeckData, DirectShareItem, MediaFile, MediaBookContext, isImageUrlBroken } from "./types";
import { getLiveWsUrl, type LiveInvitation } from "./types/live";
import { loadSecondarySectionsVisibility, SecondarySectionKey } from "./utils/sidebarSections";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { AuthScreen } from "./components/AuthScreen";
import { CheckCircle2, Radio } from "lucide-react";

function MainStudyApp() {
  const { currentUser, token, isLoading: isAuthLoading, authFetch } = useAuth();
  const [folders, setFolders] = useState<Folder[]>(() => {
    try {
      const uId = currentUser?.id;
      const cached = uId ? localStorage.getItem(`cached_folders_${uId}`) : null;
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [cards, setCards] = useState<Flashcard[]>(() => {
    try {
      const uId = currentUser?.id;
      const cached = uId ? localStorage.getItem(`cached_cards_${uId}`) : null;
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });
  const [activeFolderId, setActiveFolderId] = useState<string>("");
  const foldersRef = useRef<Folder[]>(folders);
  foldersRef.current = folders;
  const cardsRef = useRef<Flashcard[]>(cards);
  cardsRef.current = cards;

  // Track and save activeFolderId to user-specific key for seamless refresh persistence
  useEffect(() => {
    try {
      if (currentUser?.id) {
        if (activeFolderId) {
          localStorage.setItem(`active_folder_id_${currentUser.id}`, activeFolderId);
        } else {
          localStorage.removeItem(`active_folder_id_${currentUser.id}`);
        }
      }
    } catch (e) {
      console.error("Failed to save active_folder_id to localStorage:", e);
    }
  }, [activeFolderId, currentUser?.id]);

  const [hasFetched, setHasFetched] = useState(false);

  // Automatically return to the root Library if the current active folder has been deleted (e.g., from another device)
  useEffect(() => {
    if (activeFolderId && hasFetched) {
      const folderExists = folders.some((f) => f.id === activeFolderId);
      if (!folderExists) {
        setActiveFolderId("");
      }
    }
  }, [activeFolderId, folders, hasFetched]);

  const [searchQuery, setSearchQuery] = useState<string>("");

  // DB Sync Status state
  const [dbStatus, setDbStatus] = useState<DbStatus>({
    supabaseActive: false,
    tablesExist: false,
    error: null
  });

  // Modals state
  const [isCreateFolderOpen, setIsCreateFolderOpen] = useState(false);
  const [isAddCardOpen, setIsAddCardOpen] = useState(false);
  const [isReviewSetupOpen, setIsReviewSetupOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<Folder | null>(null);
  const [editingCard, setEditingCard] = useState<Flashcard | null>(null);

  // Shared Decks state
  const [sharingFolder, setSharingFolder] = useState<Folder | null>(null);
  const [shareModalInitialMode, setShareModalInitialMode] = useState<"link" | "send">("link");
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [sharedDeckData, setSharedDeckData] = useState<SharedDeckData | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isShareLoading, setIsShareLoading] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Direct User-to-User Inbox & Preview state
  const [inboxItems, setInboxItems] = useState<DirectShareItem[]>([]);
  const [unreadInboxCount, setUnreadInboxCount] = useState<number>(0);
  const [previewDirectShare, setPreviewDirectShare] = useState<DirectShareItem | null>(null);
  
  // Image picker callback channel
  const [isImagePickerOpen, setIsImagePickerOpen] = useState(false);
  const [imagePickerCallback, setImagePickerCallback] = useState<((url: string) => void) | null>(null);
  const [imagePickerInitialQuery, setImagePickerInitialQuery] = useState("");

  // Active review session state
  const [activeReview, setActiveReview] = useState<{
    method: ReviewMethod;
    cards: Flashcard[];
    chainMethods?: ReviewMethod[];
    chainIndex?: number;
  } | null>(null);

  // Mobile sidebar visibility state
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);

  // Tab navigation view state
  const [viewMode, setViewMode] = useState<"library" | "books" | "ai" | "ask-ai" | "trash" | "corrector" | "media" | "notes" | "shadowing" | "verbs" | "writing-duel" | "live">("library");
  const [pendingBookMedia, setPendingBookMedia] = useState<Partial<MediaFile> | null>(null);
  const [bookReturnContext, setBookReturnContext] = useState<MediaBookContext | null>(null);
  const [pendingLiveRoomId, setPendingLiveRoomId] = useState<string | null>(null);
  const [liveInvitations, setLiveInvitations] = useState<LiveInvitation[]>([]);
  const [liveInviteToast, setLiveInviteToast] = useState<LiveInvitation | null>(null);

  // If a secondary section is toggled off from Settings while active, gracefully return to Library
  useEffect(() => {
    let prevVis = loadSecondarySectionsVisibility();
    const handleSettingsChange = () => {
      const nextVis = loadSecondarySectionsVisibility();
      if (
        (viewMode === "corrector" || viewMode === "media" || viewMode === "notes" || viewMode === "shadowing") &&
        prevVis[viewMode as SecondarySectionKey] &&
        !nextVis[viewMode as SecondarySectionKey]
      ) {
        setViewMode("library");
      }
      prevVis = nextVis;
    };
    window.addEventListener("app_settings_changed", handleSettingsChange);
    return () => window.removeEventListener("app_settings_changed", handleSettingsChange);
  }, [viewMode]);

  const [isAssistantDarkTheme, setIsAssistantDarkTheme] = useState<boolean>(() => {
    try {
      return localStorage.getItem("settings_review_chat_theme_v2") !== "light";
    } catch {
      return true;
    }
  });
  const [isMediaPlayerDark, setIsMediaPlayerDark] = useState<boolean>(false);

  useEffect(() => {
    const syncTheme = () => {
      try {
        setIsAssistantDarkTheme(localStorage.getItem("settings_review_chat_theme_v2") !== "light");
      } catch {}
    };
    const handleMediaDark = (e: Event) => {
      const custom = e as CustomEvent<boolean>;
      setIsMediaPlayerDark(Boolean(custom?.detail));
    };
    window.addEventListener("app_settings_changed", syncTheme);
    window.addEventListener("storage", syncTheme);
    window.addEventListener("media_player_dark_mode", handleMediaDark);
    return () => {
      window.removeEventListener("app_settings_changed", syncTheme);
      window.removeEventListener("storage", syncTheme);
      window.removeEventListener("media_player_dark_mode", handleMediaDark);
    };
  }, []);

  const isDarkWorkspace =
    viewMode === "shadowing" ||
    viewMode === "ai" ||
    viewMode === "live" ||
    ((viewMode === "corrector" || viewMode === "ask-ai") && isAssistantDarkTheme) ||
    (viewMode === "media" && isMediaPlayerDark);

  // YouTube transcripts (spT) state
  const [transcripts, setTranscripts] = useState<TranscriptDocument[]>(() => {
    try {
      const uId = currentUser?.id;
      const cached = uId ? localStorage.getItem(`cached_transcripts_${uId}`) : null;
      return cached ? JSON.parse(cached) : [];
    } catch {
      return [];
    }
  });

  // Selected transcript Lego piece when navigating to AI Workspace
  const [initialSelectedTranscriptId, setInitialSelectedTranscriptId] = useState<string | null>(null);

  // Recycle Bin / Trash states (Strictly scoped per user to prevent cross-account leakage)
  const [trashFolders, setTrashFolders] = useState<Folder[]>(() => {
    try {
      const uId = currentUser?.id;
      const saved = uId ? localStorage.getItem(`trash_folders_${uId}`) : null;
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [trashCards, setTrashCards] = useState<Flashcard[]>(() => {
    try {
      const uId = currentUser?.id;
      const saved = uId ? localStorage.getItem(`trash_cards_${uId}`) : null;
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [trashAiFolders, setTrashAiFolders] = useState<AIFolder[]>(() => {
    try {
      const uId = currentUser?.id;
      const saved = uId ? localStorage.getItem(`trash_ai_folders_${uId}`) : null;
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [trashAiCards, setTrashAiCards] = useState<AICard[]>(() => {
    try {
      const uId = currentUser?.id;
      const saved = uId ? localStorage.getItem(`trash_ai_cards_${uId}`) : null;
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Sync Trash states to localStorage with user scoping
  useEffect(() => {
    if (currentUser?.id) {
      localStorage.setItem(`trash_folders_${currentUser.id}`, JSON.stringify(trashFolders));
    }
  }, [trashFolders, currentUser?.id]);

  useEffect(() => {
    if (currentUser?.id) {
      localStorage.setItem(`trash_cards_${currentUser.id}`, JSON.stringify(trashCards));
    }
  }, [trashCards, currentUser?.id]);

  useEffect(() => {
    if (currentUser?.id) {
      localStorage.setItem(`trash_ai_folders_${currentUser.id}`, JSON.stringify(trashAiFolders));
    }
  }, [trashAiFolders, currentUser?.id]);

  useEffect(() => {
    if (currentUser?.id) {
      localStorage.setItem(`trash_ai_cards_${currentUser.id}`, JSON.stringify(trashAiCards));
    }
  }, [trashAiCards, currentUser?.id]);

  // AI Refinement of an existing library folder
  const [aiRefineFolderId, setAiRefineFolderId] = useState<string | null>(null);

  // Apply persistent UI Scale / Zoom on mount
  useEffect(() => {
    const savedScale = localStorage.getItem("settings_site_scale");
    if (savedScale) {
      const scaleVal = parseInt(savedScale, 10);
      if (!isNaN(scaleVal)) {
        const baseFontSize = 12.65;
        document.documentElement.style.fontSize = `${baseFontSize * (scaleVal / 100)}px`;
      }
    }
  }, []);

  // Auto-dismiss toast messages after 5 seconds
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => {
        setToastMessage(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Detect shared deck link (?share=...) on initial mount
  useEffect(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const shareParam = urlParams.get("share");
      if (shareParam) {
        setIsShareLoading(true);
        setIsImportModalOpen(true);
        setShareError(null);

        fetch(`/api/share/${encodeURIComponent(shareParam)}`)
          .then((res) => {
            if (!res.ok) throw new Error("الملف المشارك غير موجود أو انتهت صلاحيته");
            return res.json();
          })
          .then((data) => {
            if (data.success && data.data) {
              setSharedDeckData(data.data);
            } else {
              setShareError(data.error || "تعذر العثور على الملف المشارك");
            }
          })
          .catch((err) => {
            console.error("[Share] Error loading shared deck:", err);
            setShareError("تعذر تحميل الملف المشارك. يرجى التأكد من صحة الرابط.");
          })
          .finally(() => {
            setIsShareLoading(false);
          });
      }
    } catch (e) {
      console.error("[Share] URL parse error:", e);
    }
  }, []);

  // Fetch & poll direct-share Bell inbox notifications for currentUser
  const fetchDirectInbox = useCallback(async () => {
    if (!currentUser) {
      setInboxItems([]);
      setUnreadInboxCount(0);
      return;
    }
    try {
      const res = await authFetch("/api/direct-shares/inbox");
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.items)) {
          setInboxItems(data.items);
          setUnreadInboxCount(typeof data.unreadCount === "number" ? data.unreadCount : data.items.filter((i: DirectShareItem) => !i.isRead).length);
        }
      }
    } catch (e) {
      console.warn("[Direct Shares] Failed to fetch inbox:", e);
    }
  }, [currentUser, authFetch]);

  useEffect(() => {
    if (!currentUser) {
      setInboxItems([]);
      setUnreadInboxCount(0);
      setPreviewDirectShare(null);
      return;
    }
    fetchDirectInbox();
    const interval = setInterval(fetchDirectInbox, 15000);
    const handleFocus = () => fetchDirectInbox();
    window.addEventListener("focus", handleFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", handleFocus);
    };
  }, [currentUser, fetchDirectInbox]);

  // Fetch initial database items from Express Node backend
  useEffect(() => {
    if (!currentUser) {
      setFolders([]);
      setCards([]);
      setTranscripts([]);
      setTrashFolders([]);
      setTrashCards([]);
      setTrashAiFolders([]);
      setTrashAiCards([]);
      setActiveFolderId("");
      setHasFetched(false);
      return;
    }

    // Load any user-specific cached data for instant display while fetching
    try {
      const uF = localStorage.getItem(`cached_folders_${currentUser.id}`);
      const uC = localStorage.getItem(`cached_cards_${currentUser.id}`);
      if (uF) setFolders(JSON.parse(uF));
      else setFolders([]);
      if (uC) setCards(JSON.parse(uC));
      else setCards([]);

      const savedFolder = localStorage.getItem(`active_folder_id_${currentUser.id}`);
      if (savedFolder) setActiveFolderId(savedFolder);
      else setActiveFolderId("");

      const uTF = localStorage.getItem(`trash_folders_${currentUser.id}`);
      setTrashFolders(uTF ? JSON.parse(uTF) : []);
      const uTC = localStorage.getItem(`trash_cards_${currentUser.id}`);
      setTrashCards(uTC ? JSON.parse(uTC) : []);
      const uTAF = localStorage.getItem(`trash_ai_folders_${currentUser.id}`);
      setTrashAiFolders(uTAF ? JSON.parse(uTAF) : []);
      const uTAC = localStorage.getItem(`trash_ai_cards_${currentUser.id}`);
      setTrashAiCards(uTAC ? JSON.parse(uTAC) : []);
    } catch (e) {}

    authFetch("/api/data")
      .then((res) => {
        if (!res.ok) throw new Error("Server database error");
        return res.json();
      })
      .then((data) => {
        const loadedFolders = data.folders || [];
        const loadedCards = data.cards || [];
        const loadedTranscripts = data.transcripts || [];

        setFolders(loadedFolders);
        setCards(loadedCards);
        setTranscripts(loadedTranscripts);

        try {
          localStorage.setItem(`cached_folders_${currentUser.id}`, JSON.stringify(loadedFolders));
          localStorage.setItem(`cached_cards_${currentUser.id}`, JSON.stringify(loadedCards));
          localStorage.setItem(`cached_transcripts_${currentUser.id}`, JSON.stringify(loadedTranscripts));
        } catch (e) {
          console.error(e);
        }

        // Verify that activeFolderId belongs to the current user's loaded folders
        setActiveFolderId((prev) => {
          if (prev && loadedFolders.some((f: any) => f.id === prev)) {
            return prev;
          }
          return "";
        });

        if (data.dbStatus) setDbStatus(data.dbStatus);
        setHasFetched(true);
      })
      .catch((err) => {
        console.error("Failed to load user workspace data:", err);
        setHasFetched(true);
      });
  }, [currentUser?.id, authFetch]);

  // Sync state modifications directly to disk
  const persistDB = (updatedFolders: Folder[], updatedCards: Flashcard[]) => {
    // Save to local cache immediately to ensure zero-latency interface updates
    try {
      if (currentUser) {
        localStorage.setItem(`cached_folders_${currentUser.id}`, JSON.stringify(updatedFolders));
        localStorage.setItem(`cached_cards_${currentUser.id}`, JSON.stringify(updatedCards));
      }
    } catch (e) {
      console.error("Failed to write local cache:", e);
    }

    authFetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folders: updatedFolders, cards: updatedCards, transcripts })
    })
      .then((res) => {
        if (!res.ok) throw new Error("Server save error");
        return res.json();
      })
      .then((data) => {
        if (data.dbStatus) setDbStatus(data.dbStatus);
      })
      .catch((err) => {
        console.error("Failed to commit database transaction:", err);
      });
  };

  // Helper to persist only transcripts
  const persistTranscripts = (updatedTranscripts: TranscriptDocument[]) => {
    try {
      if (currentUser) {
        localStorage.setItem(`cached_transcripts_${currentUser.id}`, JSON.stringify(updatedTranscripts));
      }
    } catch (e) {
      console.error("Failed to write local transcripts cache:", e);
    }

    authFetch("/api/data", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folders, cards, transcripts: updatedTranscripts })
    })
      .then((res) => {
        if (!res.ok) throw new Error("Server save error");
        return res.json();
      })
      .then((data) => {
        if (data.dbStatus) setDbStatus(data.dbStatus);
      })
      .catch((err) => {
        console.error("Failed to commit database transaction:", err);
      });
  };

  // Create folder action handler
  const handleCreateFolder = (folderData: Omit<Folder, "id" | "createdAt" | "updatedAt">) => {
    const newFolder: Folder = {
      ...folderData,
      parentId: activeFolderId || undefined,
      id: `folder-${Date.now()}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const updated = [newFolder, ...folders];
    setFolders(updated);
    persistDB(updated, cards);
  };

  // Reorder and sort persistence handlers
  const handleReorderFolders = (newFolders: Folder[]) => {
    setFolders(newFolders);
    persistDB(newFolders, cards);
  };

  const handleReorderCards = (newCards: Flashcard[]) => {
    setCards(newCards);
    persistDB(folders, newCards);
  };

  // Add card action handler
  const handleAddCard = (cardData: Omit<Flashcard, "id" | "createdAt">) => {
    const newCard: Flashcard = {
      ...cardData,
      id: `card-${Date.now()}`,
      createdAt: new Date().toISOString()
    };
    const updated = [newCard, ...cards];
    setCards(updated);
    persistDB(folders, updated);
  };

  // Delete folder action handler - moves folders and all nested cards to trash
  const handleDeleteFolder = (id: string) => {
    const idsToDelete = new Set<string>([id]);
    
    // Find all descendants of folder with id recursively
    const findDescendants = (parentId: string) => {
      folders.forEach((f) => {
        if (f.parentId === parentId && !idsToDelete.has(f.id)) {
          idsToDelete.add(f.id);
          findDescendants(f.id);
        }
      });
    };
    findDescendants(id);

    const deletedFoldersList = folders.filter((f) => idsToDelete.has(f.id));
    const deletedCardsList = cards.filter((c) => idsToDelete.has(c.folderId));

    setTrashFolders((prev) => [...prev, ...deletedFoldersList]);
    setTrashCards((prev) => [...prev, ...deletedCardsList]);

    const filteredFolders = folders.filter((f) => !idsToDelete.has(f.id));
    const filteredCards = cards.filter((c) => !idsToDelete.has(c.folderId));
    
    setFolders(filteredFolders);
    setCards(filteredCards);
    if (idsToDelete.has(activeFolderId)) {
      setActiveFolderId("");
    }
    persistDB(filteredFolders, filteredCards);
  };

  // Delete card action handler - moves single card to trash
  const handleDeleteCard = (id: string) => {
    const cardToDelete = cards.find((c) => c.id === id);
    if (cardToDelete) {
      setTrashCards((prev) => [...prev, cardToDelete]);
    }
    const filteredCards = cards.filter((c) => c.id !== id);
    setCards(filteredCards);
    persistDB(folders, filteredCards);

    // Propagate changes to the active review session cards snapshot
    if (activeReview) {
      setActiveReview((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          cards: prev.cards.filter((c) => c.id !== id)
        };
      });
    }
  };

  // Trash callbacks from AI Assistant Workspace
  const handleTrashAiFolder = (folder: AIFolder, folderCardsList: AICard[]) => {
    setTrashAiFolders((prev) => [folder, ...prev]);
    setTrashAiCards((prev) => [...folderCardsList, ...prev]);
  };

  const handleTrashAiCard = (card: AICard) => {
    setTrashAiCards((prev) => [card, ...prev]);
  };

  const handleTrashAiCards = (cardsList: AICard[]) => {
    setTrashAiCards((prev) => [...cardsList, ...prev]);
  };

  // Restore Handlers for library and AI assistant
  const handleRestoreFolder = (folderId: string) => {
    const idsToRestore = new Set<string>([folderId]);
    const findDescendantsInTrash = (parentId: string) => {
      trashFolders.forEach((f) => {
        if (f.parentId === parentId && !idsToRestore.has(f.id)) {
          idsToRestore.add(f.id);
          findDescendantsInTrash(f.id);
        }
      });
    };
    findDescendantsInTrash(folderId);

    const findParentsInTrash = (childId: string) => {
      const child = trashFolders.find(f => f.id === childId);
      if (child && child.parentId) {
        const parent = trashFolders.find(f => f.id === child.parentId);
        if (parent && !idsToRestore.has(parent.id)) {
          idsToRestore.add(parent.id);
          findParentsInTrash(parent.id);
        }
      }
    };
    findParentsInTrash(folderId);

    const restoredFolders = trashFolders.filter((f) => idsToRestore.has(f.id));
    const restoredCards = trashCards.filter((c) => idsToRestore.has(c.folderId));

    const nextFolders = [...folders, ...restoredFolders];
    const nextCards = [...cards, ...restoredCards];

    setFolders(nextFolders);
    setCards(nextCards);

    setTrashFolders((prev) => prev.filter((f) => !idsToRestore.has(f.id)));
    setTrashCards((prev) => prev.filter((c) => !idsToRestore.has(c.folderId)));

    persistDB(nextFolders, nextCards);
  };

  const handleRestoreCard = (cardId: string) => {
    const cardToRestore = trashCards.find((c) => c.id === cardId);
    if (!cardToRestore) return;

    const isFolderInTrash = trashFolders.some((f) => f.id === cardToRestore.folderId);
    let nextFolders = [...folders];
    let nextTrashFolders = [...trashFolders];

    if (isFolderInTrash) {
      const idsToRestore = new Set<string>([cardToRestore.folderId]);
      const findParentsInTrash = (childId: string) => {
        const child = trashFolders.find(f => f.id === childId);
        if (child && child.parentId) {
          const parent = trashFolders.find(f => f.id === child.parentId);
          if (parent && !idsToRestore.has(parent.id)) {
            idsToRestore.add(parent.id);
            findParentsInTrash(parent.id);
          }
        }
      };
      findParentsInTrash(cardToRestore.folderId);

      const restoredFolders = trashFolders.filter((f) => idsToRestore.has(f.id));
      nextFolders = [...folders, ...restoredFolders];
      nextTrashFolders = trashFolders.filter((f) => !idsToRestore.has(f.id));
      
      setFolders(nextFolders);
      setTrashFolders(nextTrashFolders);
    }

    const nextCards = [...cards, cardToRestore];
    setCards(nextCards);
    setTrashCards((prev) => prev.filter((c) => c.id !== cardId));

    persistDB(nextFolders, nextCards);
  };

  const handleRestoreAiFolder = (folderId: string) => {
    const folderToRestore = trashAiFolders.find((f) => f.id === folderId);
    if (!folderToRestore) return;

    const restoredCards = trashAiCards.filter((c) => c.folderId === folderId);

    let currentAiFolders: AIFolder[] = [];
    let currentAiCards: AICard[] = [];
    try {
      currentAiFolders = JSON.parse(localStorage.getItem("ai_workspace_folders") || "[]");
      currentAiCards = JSON.parse(localStorage.getItem("ai_workspace_cards") || "[]");
    } catch (e) {
      console.error(e);
    }

    // Restore to main list if not there
    if (!currentAiFolders.some((f) => f.id === folderId)) {
      currentAiFolders = [folderToRestore, ...currentAiFolders];
    }
    restoredCards.forEach((rc) => {
      if (!currentAiCards.some((c) => c.id === rc.id)) {
        currentAiCards.push(rc);
      }
    });

    localStorage.setItem("ai_workspace_folders", JSON.stringify(currentAiFolders));
    localStorage.setItem("ai_workspace_cards", JSON.stringify(currentAiCards));

    setTrashAiFolders((prev) => prev.filter((f) => f.id !== folderId));
    setTrashAiCards((prev) => prev.filter((c) => c.folderId !== folderId));
  };

  const handleRestoreAiCard = (cardId: string) => {
    const cardToRestore = trashAiCards.find((c) => c.id === cardId);
    if (!cardToRestore) return;

    const isFolderInTrash = trashAiFolders.some((f) => f.id === cardToRestore.folderId);
    let nextAiFolders: AIFolder[] = [];
    try {
      nextAiFolders = JSON.parse(localStorage.getItem("ai_workspace_folders") || "[]");
    } catch (e) {
      console.error(e);
    }

    if (isFolderInTrash) {
      const folderToRestore = trashAiFolders.find((f) => f.id === cardToRestore.folderId);
      if (folderToRestore && !nextAiFolders.some((f) => f.id === folderToRestore.id)) {
        nextAiFolders = [folderToRestore, ...nextAiFolders];
        localStorage.setItem("ai_workspace_folders", JSON.stringify(nextAiFolders));
        setTrashAiFolders((prev) => prev.filter((f) => f.id !== cardToRestore.folderId));
      }
    }

    let nextAiCards: AICard[] = [];
    try {
      nextAiCards = JSON.parse(localStorage.getItem("ai_workspace_cards") || "[]");
    } catch (e) {
      console.error(e);
    }
    if (!nextAiCards.some((c) => c.id === cardId)) {
      nextAiCards = [cardToRestore, ...nextAiCards];
    }
    localStorage.setItem("ai_workspace_cards", JSON.stringify(nextAiCards));

    setTrashAiCards((prev) => prev.filter((c) => c.id !== cardId));
  };

  // Permanent Delete Handlers (Erase completely)
  const handleDeletePermanentlyFolder = (folderId: string) => {
    setTrashFolders((prev) => prev.filter((f) => f.id !== folderId));
    setTrashCards((prev) => prev.filter((c) => c.folderId !== folderId));
  };

  const handleDeletePermanentlyCard = (cardId: string) => {
    setTrashCards((prev) => prev.filter((c) => c.id !== cardId));
  };

  const handleDeletePermanentlyAiFolder = (folderId: string) => {
    setTrashAiFolders((prev) => prev.filter((f) => f.id !== folderId));
    setTrashAiCards((prev) => prev.filter((c) => c.folderId !== folderId));
  };

  const handleDeletePermanentlyAiCard = (cardId: string) => {
    setTrashAiCards((prev) => prev.filter((c) => c.id !== cardId));
  };

  const handleEmptyTrash = () => {
    setTrashFolders([]);
    setTrashCards([]);
    setTrashAiFolders([]);
    setTrashAiCards([]);
  };

  // Edit folder action handler
  const handleEditFolder = (id: string, folderData: Omit<Folder, "id" | "createdAt" | "updatedAt">) => {
    const updatedFolders = folders.map((f) => {
      if (f.id === id) {
        return {
          ...f,
          ...folderData,
          updatedAt: new Date().toISOString()
        };
      }
      return f;
    });
    setFolders(updatedFolders);
    persistDB(updatedFolders, cards);
  };

  // Edit card action handler (uses refs so concurrent broken-image heals never overwrite one another)
  const handleEditCard = (id: string, cardData: Omit<Flashcard, "id" | "createdAt">) => {
    const updatedCards = cardsRef.current.map((c) => {
      if (c.id === id) {
        return {
          ...c,
          ...cardData
        };
      }
      return c;
    });
    cardsRef.current = updatedCards;
    setCards(updatedCards);
    persistDB(foldersRef.current, updatedCards);

    // Propagate changes to the active review session cards snapshot
    if (activeReview) {
      setActiveReview((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          cards: prev.cards.map((c) => {
            if (c.id === id) {
              return {
                ...c,
                ...cardData
              };
            }
            return c;
          })
        };
      });
    }
  };

  // Update study progress and streaks
  const handleUpdateStreak = (cardId: string, correct: boolean) => {
    const updatedCards = cards.map((c) => {
      if (c.id === cardId) {
        return {
          ...c,
          streak: correct ? (c.streak || 0) + 1 : 0
        };
      }
      return c;
    });
    setCards(updatedCards);
    persistDB(folders, updatedCards);
  };

  // Bulk delete action handler - directs selected items to trash
  const handleBulkDelete = (folderIds: string[], cardIds: string[]) => {
    const idsToDelete = new Set<string>(folderIds);
    
    // Find all descendants recursively
    const findDescendants = (parentId: string) => {
      folders.forEach((f) => {
        if (f.parentId === parentId && !idsToDelete.has(f.id)) {
          idsToDelete.add(f.id);
          findDescendants(f.id);
        }
      });
    };
    folderIds.forEach(id => findDescendants(id));

    const deletedFoldersList = folders.filter((f) => idsToDelete.has(f.id));
    const deletedCardsList = cards.filter((c) => idsToDelete.has(c.folderId) || cardIds.includes(c.id));

    setTrashFolders((prev) => [...prev, ...deletedFoldersList]);
    setTrashCards((prev) => [...prev, ...deletedCardsList]);

    const filteredFolders = folders.filter((f) => !idsToDelete.has(f.id));
    const filteredCards = cards.filter((c) => !idsToDelete.has(c.folderId) && !cardIds.includes(c.id));
    
    setFolders(filteredFolders);
    setCards(filteredCards);
    if (idsToDelete.has(activeFolderId)) {
      setActiveFolderId("");
    }
    persistDB(filteredFolders, filteredCards);
  };

  // Bulk move action handler (cut-paste)
  const handleBulkMove = (folderIds: string[], cardIds: string[], destFolderId: string | null) => {
    const updatedFolders = folders.map((f) => {
      if (folderIds.includes(f.id)) {
        return {
          ...f,
          parentId: destFolderId || undefined,
          updatedAt: new Date().toISOString()
        };
      }
      return f;
    });

    const updatedCards = cards.map((c) => {
      if (cardIds.includes(c.id)) {
        return {
          ...c,
          folderId: destFolderId || ""
        };
      }
      return c;
    });

    setFolders(updatedFolders);
    setCards(updatedCards);
    persistDB(updatedFolders, updatedCards);
  };

  // Bulk copy action handler (copy-paste)
  const handleBulkCopy = (folderIds: string[], cardIds: string[], destFolderId: string | null) => {
    const newFoldersList = [...folders];
    const newCardsList = [...cards];
    
    // Map to keep track of oldFolderId -> newFolderId to correctly preserve parent/child hierarchy on copy
    const folderIdMapping: Record<string, string> = {};

    // First clone the explicitly copied folders, and then clone their children recursively
    const cloneFolderWithChildren = (oldFolderId: string, targetParentId: string | undefined) => {
      const folderToClone = folders.find(f => f.id === oldFolderId);
      if (!folderToClone) return;

      const newFolderId = `folder-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      folderIdMapping[oldFolderId] = newFolderId;

      const clonedFolder: Folder = {
        ...folderToClone,
        id: newFolderId,
        parentId: targetParentId,
        name: folderToClone.parentId === targetParentId ? `${folderToClone.name} - نسخة` : folderToClone.name,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      newFoldersList.push(clonedFolder);

      // Clone direct cards under this folder
      const cardsInFolder = cards.filter(c => c.folderId === oldFolderId);
      cardsInFolder.forEach(c => {
        const clonedCard: Flashcard = {
          ...c,
          id: `card-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          folderId: newFolderId,
          createdAt: new Date().toISOString()
        };
        newCardsList.push(clonedCard);
      });

      // Clone subfolders recursively
      const subfolders = folders.filter(f => f.parentId === oldFolderId);
      subfolders.forEach(sf => {
        cloneFolderWithChildren(sf.id, newFolderId);
      });
    };

    // 1. Process explicit folders
    folderIds.forEach(id => {
      cloneFolderWithChildren(id, destFolderId || undefined);
    });

    // 2. Process explicit cards that are copied directly
    cardIds.forEach(id => {
      const cardToClone = cards.find(c => c.id === id);
      if (cardToClone) {
        const clonedCard: Flashcard = {
          ...cardToClone,
          id: `card-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
          folderId: destFolderId || "",
          createdAt: new Date().toISOString()
        };
        newCardsList.push(clonedCard);
      }
    });

    setFolders(newFoldersList);
    setCards(newCardsList);
    persistDB(newFoldersList, newCardsList);
  };

  // Open general image picker
  const handleOpenImageSearch = (onSelect: (url: string) => void, initialQuery?: string) => {
    setImagePickerCallback(() => onSelect);
    setImagePickerInitialQuery(initialQuery || "");
    setIsImagePickerOpen(true);
  };

  // Trigger select image from picker
  const handleSelectImage = (url: string) => {
    if (imagePickerCallback) {
      imagePickerCallback(url);
    }
    setIsImagePickerOpen(false);
    setImagePickerCallback(null);
  };



  const handleStartReviewSession = (
    method: ReviewMethod,
    selectedCards: Flashcard[],
    chainMethods?: ReviewMethod[],
    chainIndex?: number
  ) => {
    setActiveReview({ method, cards: selectedCards, chainMethods, chainIndex });
  };

  const handleImportGenerated = (
    generatedFolder: Omit<Folder, "id" | "createdAt" | "updatedAt"> | null,
    generatedCards: Omit<Flashcard, "id" | "folderId" | "createdAt" | "streak">[],
    targetFolderId: string | null
  ) => {
    let finalFolderId = targetFolderId || "";
    let updatedFolders = [...folders];
    
    if (generatedFolder) {
      const newFolderId = `folder-${Date.now()}`;
      finalFolderId = newFolderId;
      const newFolder: Folder = {
        ...generatedFolder,
        id: newFolderId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      updatedFolders = [newFolder, ...folders];
    }

    const newCards: Flashcard[] = generatedCards.map((c: any, idx) => {
      const newCardId = `card-${Date.now()}-${idx}`;
      const candidates = c.autoImageCandidates || (c.oldCardId ? (() => {
        try {
          const raw = localStorage.getItem(`auto_images_${c.oldCardId}`);
          return raw ? JSON.parse(raw) : undefined;
        } catch { return undefined; }
      })() : undefined);

      if (candidates && Array.isArray(candidates) && candidates.length > 0) {
        try {
          localStorage.setItem(`auto_images_${newCardId}`, JSON.stringify(candidates));
        } catch (e) {}
      }

      return {
        ...c,
        id: newCardId,
        folderId: finalFolderId,
        createdAt: new Date().toISOString(),
        streak: 0,
        autoImageCandidates: candidates
      };
    });

    const updatedCards = [...newCards, ...cards];

    setFolders(updatedFolders);
    setCards(updatedCards);
    persistDB(updatedFolders, updatedCards);

    setActiveFolderId(finalFolderId);
    setViewMode("library");
  };

  const handleSaveRefinedFolder = (
    folderId: string,
    updatedFolder: { name: string; description?: string; color: string; coverImage?: string; coverImagePosition?: string },
    updatedCards: Omit<Flashcard, "id" | "folderId" | "createdAt" | "streak">[]
  ) => {
    const updatedFolders = folders.map(f => {
      if (f.id === folderId) {
        return {
          ...f,
          name: updatedFolder.name,
          description: updatedFolder.description,
          color: updatedFolder.color,
          coverImage: updatedFolder.coverImage,
          coverImagePosition: updatedFolder.coverImagePosition,
          updatedAt: new Date().toISOString()
        };
      }
      return f;
    });

    const otherCards = cards.filter(c => c.folderId !== folderId);
    const newCards: Flashcard[] = updatedCards.map((c: any, idx) => {
      const newCardId = c.id || `card-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 7)}`;
      const candidates = c.autoImageCandidates || (c.oldCardId ? (() => {
        try {
          const raw = localStorage.getItem(`auto_images_${c.oldCardId}`);
          return raw ? JSON.parse(raw) : undefined;
        } catch { return undefined; }
      })() : undefined);

      if (candidates && Array.isArray(candidates) && candidates.length > 0) {
        try {
          localStorage.setItem(`auto_images_${newCardId}`, JSON.stringify(candidates));
        } catch (e) {}
      }

      return {
        ...c,
        id: newCardId,
        folderId: folderId,
        createdAt: c.createdAt || new Date().toISOString(),
        streak: c.streak || 0,
        autoImageCandidates: candidates
      };
    });

    const finalCards = [...otherCards, ...newCards];

    setFolders(updatedFolders);
    setCards(finalCards);
    persistDB(updatedFolders, finalCards);

    setAiRefineFolderId(null);
    setActiveFolderId(folderId);
    setViewMode("library");
  };

  const handleSelectFolder = useCallback((id: string) => {
    setPreviewDirectShare(null);
    setActiveFolderId(id);
    setViewMode("library");
  }, []);

  const handleHomeClick = useCallback(() => {
    setPreviewDirectShare(null);
    setActiveFolderId("");
    setViewMode("library");
  }, []);

  const handleSettingsClick = useCallback(() => {
    setIsSettingsOpen(true);
  }, []);

  const handleCloseSidebar = useCallback(() => {
    setIsSidebarOpen(false);
  }, []);

  const handleToggleSidebar = useCallback(() => {
    setIsSidebarOpen(true);
  }, []);

  const handleSelectBooks = useCallback(() => {
    setActiveReview(null);
    setBookReturnContext(null);
    setViewMode("books");
  }, []);

  const handleSelectAI = useCallback(() => {
    setViewMode("ai");
  }, []);

  const handleSelectAskAI = useCallback(() => {
    setActiveReview(null);
    setViewMode("ask-ai");
  }, []);

  const handleSelectTrash = useCallback(() => {
    setViewMode("trash");
  }, []);

  const handleSelectCorrector = useCallback(() => {
    setViewMode("corrector");
  }, []);

  const handleSelectMedia = useCallback(() => {
    setViewMode("media");
  }, []);

  const handleSelectNotes = useCallback(() => {
    setViewMode("notes");
  }, []);

  const handleSelectShadowing = useCallback(() => {
    setActiveReview(null);
    setViewMode("shadowing");
  }, []);

  const handleSelectVerbs = useCallback(() => {
    setActiveReview(null);
    setViewMode("verbs");
  }, []);

  const handleSelectWritingDuel = useCallback(() => {
    setActiveReview(null);
    setViewMode("writing-duel");
  }, []);

  const handleSelectLive = useCallback(() => {
    setActiveReview(null);
    setViewMode("live");
  }, []);

  const handleOpenLiveRoom = useCallback((roomId: string) => {
    setActiveReview(null);
    setPendingLiveRoomId(roomId);
    setViewMode("live");
    setLiveInviteToast(null);
  }, []);

  const handleClearPendingLiveRoomId = useCallback(() => {
    setPendingLiveRoomId(null);
  }, []);

  const handleAcceptLiveInvitation = useCallback(async (inv: LiveInvitation) => {
    try {
      const res = await authFetch(`/api/live/invitations/${inv.id}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "accept" }),
      });
      if (res.ok) {
        setLiveInvitations((prev) =>
          prev.map((item) => (item.id === inv.id ? { ...item, status: "accepted" } : item))
        );
        handleOpenLiveRoom(inv.roomId);
      }
    } catch {}
  }, [authFetch, handleOpenLiveRoom]);

  const handleDeclineLiveInvitation = useCallback(async (inv: LiveInvitation) => {
    try {
      const res = await authFetch(`/api/live/invitations/${inv.id}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "decline" }),
      });
      if (res.ok) {
        setLiveInvitations((prev) =>
          prev.map((item) => (item.id === inv.id ? { ...item, status: "declined" } : item))
        );
        setLiveInviteToast((prev) => (prev?.id === inv.id ? null : prev));
      }
    } catch {}
  }, [authFetch]);

  const pendingLiveInvitationsCount = useMemo(
    () => liveInvitations.filter((inv) => inv.status === "pending").length,
    [liveInvitations]
  );

  // Initial fetch of live room invitations for the Bell badge
  useEffect(() => {
    if (!currentUser?.id) {
      setLiveInvitations([]);
      return;
    }
    let cancelled = false;
    authFetch("/api/live/invitations")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.invitations)) {
          setLiveInvitations(data.invitations);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, authFetch]);

  // Global real-time WebSocket listener for Live room invitations while outside LiveWorkspace
  useEffect(() => {
    if (!currentUser?.id || !token || viewMode === "live") return;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let closedByEffect = false;

    const connect = () => {
      if (closedByEffect) return;
      try {
        ws = new WebSocket(getLiveWsUrl());
        ws.onopen = () => {
          ws?.send(JSON.stringify({ type: "auth", token }));
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            if (msg.type === "invite:received" && msg.invitation) {
              const incoming: LiveInvitation = msg.invitation;
              setLiveInvitations((prev) => {
                const exists = prev.some((i) => i.id === incoming.id);
                if (exists) return prev.map((i) => (i.id === incoming.id ? incoming : i));
                return [incoming, ...prev];
              });
              setLiveInviteToast(incoming);
              setTimeout(() => {
                setLiveInviteToast((prev) => (prev?.id === incoming.id ? null : prev));
              }, 8000);
            } else if (msg.type === "invite:updated" && msg.invitation) {
              const updated: LiveInvitation = msg.invitation;
              setLiveInvitations((prev) =>
                prev.map((i) => (i.id === updated.id ? updated : i))
              );
            } else if (msg.type === "auth:ok" && Array.isArray(msg.invitations)) {
              setLiveInvitations(msg.invitations);
            }
          } catch {}
        };
        ws.onclose = () => {
          if (!closedByEffect) {
            reconnectTimer = setTimeout(connect, 5000);
          }
        };
        ws.onerror = () => {};
      } catch {}
    };

    connect();
    return () => {
      closedByEffect = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {}
    };
  }, [currentUser?.id, token, viewMode]);

  const handleDataReloaded = useCallback((newFolders: Folder[], newCards: Flashcard[]) => {
    setFolders(newFolders);
    setCards(newCards);
    try {
      if (currentUser?.id) {
        localStorage.setItem(`cached_folders_${currentUser.id}`, JSON.stringify(newFolders));
        localStorage.setItem(`cached_cards_${currentUser.id}`, JSON.stringify(newCards));
      }
    } catch (e) {
      console.error(e);
    }
  }, [currentUser?.id]);

  const handleAiBackToLibrary = useCallback(() => {
    setAiRefineFolderId(null);
    setViewMode("library");
  }, []);

  const handleClearAiRefineFolderId = useCallback(() => {
    setAiRefineFolderId(null);
  }, []);

  const handleClearInitialSelectedTranscriptId = useCallback(() => {
    setInitialSelectedTranscriptId(null);
  }, []);

  const handleSaveTranscripts = useCallback((updatedTranscripts: TranscriptDocument[]) => {
    setTranscripts(updatedTranscripts);
    persistTranscripts(updatedTranscripts);
  }, [folders, cards, transcripts]);

  const handleSendToAI = useCallback((transcript: TranscriptDocument) => {
    setInitialSelectedTranscriptId(transcript.id);
    setViewMode("ai");
  }, []);

  const handleOpenAddCard = useCallback(() => {
    setIsAddCardOpen(true);
  }, []);

  const handleOpenCreateFolder = useCallback(() => {
    setIsCreateFolderOpen(true);
  }, []);

  const handleOpenEditFolder = useCallback((folder: Folder) => {
    setEditingFolder(folder);
  }, []);

  const handleOpenEditCard = useCallback((card: Flashcard) => {
    setEditingCard(card);
  }, []);

  const handleOpenShareFolder = useCallback((folder: Folder, initialMode: "link" | "send" = "link") => {
    setSharingFolder(folder);
    setShareModalInitialMode(initialMode);
    setIsShareModalOpen(true);
  }, []);

  const handleOpenDirectSharePreview = useCallback(async (item: DirectShareItem) => {
    setPreviewDirectShare({ ...item, isRead: true });
    setViewMode("library");
    if (!item.isRead) {
      setInboxItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, isRead: true } : it)));
      setUnreadInboxCount((prev) => Math.max(0, prev - 1));
      try {
        await authFetch(`/api/direct-shares/${encodeURIComponent(item.id)}/read`, { method: "PATCH" });
      } catch (e) {}
    }
  }, [authFetch]);

  const handleCloseDirectSharePreview = useCallback(() => {
    setPreviewDirectShare(null);
  }, []);

  const handleDeleteDirectShare = useCallback(async (id: string) => {
    setInboxItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target && !target.isRead) {
        setUnreadInboxCount((c) => Math.max(0, c - 1));
      }
      return prev.filter((i) => i.id !== id);
    });
    if (previewDirectShare?.id === id) {
      setPreviewDirectShare(null);
    }
    try {
      await authFetch(`/api/direct-shares/${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch (e) {}
  }, [authFetch, previewDirectShare?.id]);

  const handleTryReviewDirectShare = useCallback((reviewCards: Flashcard[]) => {
    if (!reviewCards || reviewCards.length === 0) return;
    setActiveReview({
      method: "classic",
      cards: reviewCards
    });
  }, []);

  const handleImportSharedDeck = useCallback((shared: SharedDeckData, openImmediately: boolean = true) => {
    try {
      const baseTs = Date.now();
      const newFolderId = "f_" + baseTs + "_" + Math.random().toString(36).substring(2, 7);
      const idMap: Record<string, string> = { [shared.folder.id]: newFolderId };

      // Pre-generate mapped IDs for all subfolders so multi-level nesting resolves accurately
      (shared.subfolders || []).forEach((sf, idx) => {
        idMap[sf.id] = "f_" + baseTs + "_sub_" + idx + "_" + Math.random().toString(36).substring(2, 6);
      });

      const newSubfolders: Folder[] = (shared.subfolders || []).map((sf) => ({
        ...sf,
        id: idMap[sf.id],
        userId: currentUser?.id,
        parentId: sf.parentId ? (idMap[sf.parentId] || newFolderId) : newFolderId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }));

      // Name conflict checking
      let targetFolderName = shared.folder.name;
      const isDuplicate = folders.some((f) => f.name.trim().toLowerCase() === targetFolderName.trim().toLowerCase());
      if (isDuplicate) {
        targetFolderName = `${shared.folder.name} (مشارك)`;
      }

      const newFolder: Folder = {
        ...shared.folder,
        id: newFolderId,
        userId: currentUser?.id,
        parentId: undefined,
        name: targetFolderName,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      // Map cards preserving exact order & cleaned image candidates
      const newCards: Flashcard[] = (shared.cards || []).map((c, index) => {
        const assignedFolderId = idMap[c.folderId] || newFolderId;
        const newCardId = "c_" + baseTs + "_" + index + "_" + Math.random().toString(36).substring(2, 7);
        const cleanCandidates = Array.isArray(c.autoImageCandidates)
          ? c.autoImageCandidates.filter((u) => typeof u === "string" && u && !isImageUrlBroken(u))
          : undefined;
        const resolvedFrontImg = (c.frontImage && !isImageUrlBroken(c.frontImage))
          ? c.frontImage
          : (cleanCandidates?.[0] || undefined);

        if (cleanCandidates && cleanCandidates.length > 0) {
          try {
            localStorage.setItem(`auto_images_${newCardId}`, JSON.stringify(cleanCandidates));
          } catch (e) {}
        }

        return {
          ...c,
          id: newCardId,
          userId: currentUser?.id,
          folderId: assignedFolderId,
          frontImage: resolvedFrontImg,
          autoImageCandidates: cleanCandidates,
          streak: 0,
          createdAt: new Date(baseTs + index * 100).toISOString()
        };
      });

      const updatedFolders = [newFolder, ...newSubfolders, ...folders];
      const updatedCards = [...cards, ...newCards];

      setFolders(updatedFolders);
      setCards(updatedCards);
      persistDB(updatedFolders, updatedCards);

      if (openImmediately) {
        setActiveFolderId(newFolderId);
        setViewMode("library");
      }

      setIsImportModalOpen(false);
      setToastMessage(`🎉 تمت إضافة ملف "${newFolder.name}" (${newCards.length} بطاقة) بنجاح إلى مكتبتك!`);

      // Clean up URL query parameter without page reload
      try {
        const cleanUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, document.title, cleanUrl);
      } catch (e) {}
    } catch (err) {
      console.error("[Share] Failed to import shared deck:", err);
      alert("حدث خطأ أثناء حفظ الملف المشارك في مكتبتك.");
    }
  }, [folders, cards, persistDB, currentUser?.id]);

  const handleInsertDirectShare = useCallback(async (item: DirectShareItem) => {
    try {
      const baseTs = Date.now();
      const newFolderId = "f_" + baseTs + "_" + Math.random().toString(36).substring(2, 7);
      const idMap: Record<string, string> = { [item.folder.id]: newFolderId };

      (item.subfolders || []).forEach((sf, idx) => {
        idMap[sf.id] = "f_" + baseTs + "_sub_" + idx + "_" + Math.random().toString(36).substring(2, 6);
      });

      const newSubfolders: Folder[] = (item.subfolders || []).map((sf) => ({
        ...sf,
        id: idMap[sf.id],
        userId: currentUser?.id,
        parentId: sf.parentId ? (idMap[sf.parentId] || newFolderId) : newFolderId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }));

      let targetFolderName = item.folder.name;
      const isDuplicate = folders.some((f) => f.name.trim().toLowerCase() === targetFolderName.trim().toLowerCase());
      if (isDuplicate) {
        targetFolderName = `${item.folder.name} (مشارك)`;
      }

      const newFolder: Folder = {
        ...item.folder,
        id: newFolderId,
        userId: currentUser?.id,
        parentId: undefined,
        name: targetFolderName,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      const newCards: Flashcard[] = (item.cards || []).map((c, index) => {
        const newCardId = "c_" + baseTs + "_" + index + "_" + Math.random().toString(36).substring(2, 7);
        const cleanCandidates = Array.isArray(c.autoImageCandidates)
          ? c.autoImageCandidates.filter((u) => typeof u === "string" && u && !isImageUrlBroken(u))
          : undefined;
        const resolvedFrontImg = (c.frontImage && !isImageUrlBroken(c.frontImage))
          ? c.frontImage
          : (cleanCandidates?.[0] || undefined);

        if (cleanCandidates && cleanCandidates.length > 0) {
          try {
            localStorage.setItem(`auto_images_${newCardId}`, JSON.stringify(cleanCandidates));
          } catch (e) {}
        }

        return {
          ...c,
          id: newCardId,
          userId: currentUser?.id,
          folderId: idMap[c.folderId] || newFolderId,
          frontImage: resolvedFrontImg,
          autoImageCandidates: cleanCandidates,
          streak: 0,
          createdAt: new Date(baseTs + index * 100).toISOString()
        };
      });

      const updatedFolders = [newFolder, ...newSubfolders, ...folders];
      const updatedCards = [...cards, ...newCards];

      setFolders(updatedFolders);
      setCards(updatedCards);
      persistDB(updatedFolders, updatedCards);

      // Update inbox item status
      setInboxItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, isRead: true, isImported: true, importedAt: new Date().toISOString() } : it))
      );
      if (!item.isRead) {
        setUnreadInboxCount((c) => Math.max(0, c - 1));
      }

      try {
        await authFetch(`/api/direct-shares/${encodeURIComponent(item.id)}/imported`, { method: "PATCH" });
      } catch (e) {}

      setPreviewDirectShare(null);
      setActiveFolderId(newFolderId);
      setViewMode("library");
      setToastMessage(`🎉 تم إدراج المجلد المشارك "${newFolder.name}" (${newCards.length} بطاقة) في مكتبتك!`);
    } catch (err) {
      console.error("[Direct Share] Failed to insert shared folder:", err);
      alert("حدث خطأ أثناء إدراج المجلد المشارك في مكتبتك.");
    }
  }, [folders, cards, persistDB, currentUser?.id, authFetch]);

  const handleRefineFolderWithAI = useCallback((folderId: string) => {
    setAiRefineFolderId(folderId);
    setViewMode("ai");
  }, []);

  const handleOpenReviewSetup = useCallback((folder: Folder) => {
    if (folder.id === "root-library") {
      setActiveFolderId("");
    } else {
      setActiveFolderId(folder.id);
    }
    setIsReviewSetupOpen(true);
  }, []);

  const activeFolderObject = useMemo(() => {
    return folders.find((f) => f.id === activeFolderId) || (activeFolderId === "" && isReviewSetupOpen ? {
      id: "root-library",
      name: "المكتبة",
      color: "#0056f6",
      frontLang: "de",
      backLang: "ar",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } : undefined);
  }, [folders, activeFolderId, isReviewSetupOpen]);

  if (isAuthLoading) {
    return (
      <div className="h-[var(--app-height)] w-full flex flex-col items-center justify-center bg-slate-900 text-white" dir="rtl">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 border-4 border-purple-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-sm font-bold text-slate-300">جاري التحقق من الحساب...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthScreen />;
  }

  return (
    <div className="h-[var(--app-height)] max-h-[var(--app-height)] w-full flex flex-col overflow-hidden bg-surface text-on-surface md:pb-[env(safe-area-inset-bottom)]" dir="rtl">
      {/* 1. Main Body Split Workspace */}
      <div className="flex-1 flex overflow-hidden min-h-0">
        {/* Left Drawer (Arabic Right-aligned Sidebar) */}
        <Sidebar
          folders={folders}
          cards={cards}
          activeFolderId={activeFolderId}
          onSelectFolder={handleSelectFolder}
          onHomeClick={handleHomeClick}
          onSettingsClick={handleSettingsClick}
          isOpen={isSidebarOpen}
          onClose={handleCloseSidebar}
          dbStatus={dbStatus}
          activeTab={viewMode}
          onSelectBooks={handleSelectBooks}
          onSelectAI={handleSelectAI}
          onSelectAskAI={handleSelectAskAI}
          onSelectTrash={handleSelectTrash}
          onSelectCorrector={handleSelectCorrector}
          onSelectMedia={handleSelectMedia}
          onSelectNotes={handleSelectNotes}
          onSelectShadowing={handleSelectShadowing}
          onSelectVerbs={handleSelectVerbs}
          onSelectWritingDuel={handleSelectWritingDuel}
          onSelectLive={handleSelectLive}
          liveInvitationsCount={pendingLiveInvitationsCount}
          onDataReloaded={handleDataReloaded}
          isDarkTheme={isDarkWorkspace}
        />

        {/* Center Canvas Workspace */}
        {viewMode === "library" ? (
          <Explorer
            folders={folders}
            cards={cards}
            activeFolderId={activeFolderId}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onSelectFolder={handleSelectFolder}
            onDeleteFolder={handleDeleteFolder}
            onDeleteCard={handleDeleteCard}
            onBulkDelete={handleBulkDelete}
            onBulkMove={handleBulkMove}
            onBulkCopy={handleBulkCopy}
            onAddCardClick={handleOpenAddCard}
            onCreateFolderClick={handleOpenCreateFolder}
            onEditFolder={handleOpenEditFolder}
            onEditCard={handleOpenEditCard}
            onShareFolder={handleOpenShareFolder}
            onToggleSidebar={handleToggleSidebar}
            onRefineFolderWithAI={handleRefineFolderWithAI}
            onOpenReviewSetup={handleOpenReviewSetup}
            onReorderFolders={handleReorderFolders}
            onReorderCards={handleReorderCards}
            inboxItems={inboxItems}
            unreadInboxCount={unreadInboxCount}
            previewDirectShare={previewDirectShare}
            onOpenDirectSharePreview={handleOpenDirectSharePreview}
            onCloseDirectSharePreview={handleCloseDirectSharePreview}
            onInsertDirectShare={handleInsertDirectShare}
            onDeleteDirectShare={handleDeleteDirectShare}
            onTryReviewDirectShare={handleTryReviewDirectShare}
            onUpdateCard={(updatedCard) => handleEditCard(updatedCard.id, updatedCard)}
            liveInvitations={liveInvitations}
            onAcceptLiveInvitation={handleAcceptLiveInvitation}
            onDeclineLiveInvitation={handleDeclineLiveInvitation}
            onOpenLiveRoom={handleOpenLiveRoom}
          />
        ) : viewMode === "verbs" ? (
          <VerbsWorkspace
            onToggleSidebar={handleToggleSidebar}
            onBackToLibrary={handleHomeClick}
          />
        ) : viewMode === "writing-duel" ? (
          <WritingDuelWorkspace
            onToggleSidebar={handleToggleSidebar}
            onBackToLibrary={handleHomeClick}
          />
        ) : viewMode === "live" ? (
          <LiveWorkspace
            onToggleSidebar={handleToggleSidebar}
            onBackToLibrary={handleHomeClick}
            initialRoomId={pendingLiveRoomId}
            onClearInitialRoomId={handleClearPendingLiveRoomId}
            onInvitationsChanged={setLiveInvitations}
          />
        ) : viewMode === "books" ? (
          <BookReaderWorkspace
            onToggleSidebar={handleToggleSidebar}
            initialBookId={bookReturnContext?.bookId}
            initialPageIndex={bookReturnContext?.pageIndex}
            onPlayMediaInStudio={(mediaInfo) => {
              setPendingBookMedia(mediaInfo);
              setViewMode("media");
            }}
            onBackToMediaExplorer={handleHomeClick}
          />
        ) : viewMode === "shadowing" ? (
          <ShadowingWorkspace
            folders={folders}
            cards={cards}
            onToggleSidebar={handleToggleSidebar}
            onBackToLibrary={handleHomeClick}
            onImportCard={handleImportGenerated ? (newCards) => handleImportGenerated(null, newCards, activeFolderId || null) : undefined}
          />
        ) : viewMode === "notes" ? (
          <NotesWorkspace
            onToggleSidebar={handleToggleSidebar}
            onBackToLibrary={handleHomeClick}
          />
        ) : viewMode === "media" ? (
          <MediaPlayerWorkspace
            onToggleSidebar={handleToggleSidebar}
            onBackToLibrary={handleHomeClick}
            pendingBookMedia={pendingBookMedia}
            onClearPendingBookMedia={() => setPendingBookMedia(null)}
            onBackToBooksSection={(ctx) => {
              setBookReturnContext(ctx);
              setViewMode("books");
            }}
          />
        ) : viewMode === "ask-ai" ? (
          <AskAIWorkspace
            onBackToLibrary={handleHomeClick}
            isDarkTheme={isAssistantDarkTheme}
          />
        ) : viewMode === "corrector" ? (
          <AICorrectorWorkspace
            onToggleSidebar={handleToggleSidebar}
            onBackToLibrary={handleHomeClick}
            onImportCards={handleImportGenerated}
            folders={folders}
          />
        ) : viewMode === "trash" ? (
          <RecycleBin
            folders={folders}
            trashFolders={trashFolders}
            trashCards={trashCards}
            trashAiFolders={trashAiFolders}
            trashAiCards={trashAiCards}
            onRestoreFolder={handleRestoreFolder}
            onRestoreCard={handleRestoreCard}
            onRestoreAiFolder={handleRestoreAiFolder}
            onRestoreAiCard={handleRestoreAiCard}
            onDeletePermanentlyFolder={handleDeletePermanentlyFolder}
            onDeletePermanentlyCard={handleDeletePermanentlyCard}
            onDeletePermanentlyAiFolder={handleDeletePermanentlyAiFolder}
            onDeletePermanentlyAiCard={handleDeletePermanentlyAiCard}
            onEmptyTrash={handleEmptyTrash}
            onBackToLibrary={handleHomeClick}
            onToggleSidebar={handleToggleSidebar}
          />
        ) : (
          <AIWorkspace
            folders={folders}
            cards={cards}
            activeFolderId={activeFolderId}
            onSelectFolder={handleSelectFolder}
            onImportGenerated={handleImportGenerated}
            onBackToLibrary={handleAiBackToLibrary}
            aiRefineFolderId={aiRefineFolderId}
            onClearAiRefineFolderId={handleClearAiRefineFolderId}
            onSaveRefinedFolder={handleSaveRefinedFolder}
            onTrashAiFolder={handleTrashAiFolder}
            onTrashAiCard={handleTrashAiCard}
            onTrashAiCards={handleTrashAiCards}
            onToggleSidebar={handleToggleSidebar}
            transcripts={transcripts}
            initialSelectedTranscriptId={initialSelectedTranscriptId}
            onClearInitialSelectedTranscriptId={handleClearInitialSelectedTranscriptId}
          />
        )}
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {!activeReview && (
        <MobileBottomNav
          activeTab={viewMode}
          onSelectLibrary={handleHomeClick}
          onSelectVerbs={handleSelectVerbs}
          onSelectBooks={handleSelectBooks}
          onSelectAI={handleSelectAI}
          onOpenMenu={handleToggleSidebar}
          isDarkTheme={isDarkWorkspace}
        />
      )}

      {/* 3. MODALS AND STUDY INTERACTIVE OVERLAYS */}
      <CreateFolderModal
        isOpen={isCreateFolderOpen}
        onClose={() => setIsCreateFolderOpen(false)}
        onSave={handleCreateFolder}
        onOpenImageSearch={handleOpenImageSearch}
      />

      <AddCardModal
        isOpen={isAddCardOpen}
        onClose={() => setIsAddCardOpen(false)}
        folders={folders}
        activeFolderId={activeFolderId || (folders[0]?.id || "")}
        onSave={handleAddCard}
        onOpenImageSearch={handleOpenImageSearch}
      />

      {editingFolder && (
        <EditFolderModal
          isOpen={!!editingFolder}
          onClose={() => setEditingFolder(null)}
          folder={editingFolder}
          onSave={handleEditFolder}
          onOpenImageSearch={handleOpenImageSearch}
          onShare={handleOpenShareFolder}
        />
      )}

      {editingCard && (
        <EditCardModal
          isOpen={!!editingCard}
          onClose={() => setEditingCard(null)}
          card={editingCard}
          folders={folders}
          onSave={handleEditCard}
          onOpenImageSearch={handleOpenImageSearch}
          onDelete={handleDeleteCard}
        />
      )}

      <ImagePickerModal
        isOpen={isImagePickerOpen}
        onClose={() => setIsImagePickerOpen(false)}
        onSelect={handleSelectImage}
        initialQuery={imagePickerInitialQuery}
      />

      {activeFolderObject && (
        <ReviewSetupModal
          isOpen={isReviewSetupOpen}
          onClose={() => setIsReviewSetupOpen(false)}
          folder={activeFolderObject}
          folders={folders}
          cards={cards}
          onStartReview={handleStartReviewSession}
        />
      )}

      {activeReview && (
        <ReviewSession
          key={`${activeReview.method}-${activeReview.chainIndex ?? ""}`}
          method={activeReview.method}
          cards={activeReview.cards}
          folder={activeFolderObject}
          folders={folders}
          chainMethods={activeReview.chainMethods}
          chainIndex={activeReview.chainIndex}
          onCompleteChainStep={(nextIndex) => {
            if (activeReview.chainMethods) {
              const nextMethod = activeReview.chainMethods[nextIndex];
              if (nextMethod) {
                setActiveReview({
                  ...activeReview,
                  method: nextMethod,
                  chainIndex: nextIndex
                });
              } else {
                setActiveReview(null);
              }
            }
          }}
          onClose={() => setActiveReview(null)}
          onUpdateStreak={handleUpdateStreak}
          onEditCard={(card) => setEditingCard(card)}
          onUpdateCard={(updatedCard) => handleEditCard(updatedCard.id, updatedCard)}
        />
      )}

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onOpen={() => setIsSettingsOpen(true)}
      />

      {/* 4. SHARE AND IMPORT MODALS */}
      {sharingFolder && (
        <ShareFolderModal
          isOpen={isShareModalOpen}
          onClose={() => {
            setIsShareModalOpen(false);
            setSharingFolder(null);
          }}
          folder={sharingFolder}
          allFolders={folders}
          allCards={cards}
          currentUserName={currentUser?.name || currentUser?.username}
          initialMode={shareModalInitialMode}
          onSentSuccess={(msg) => setToastMessage(msg)}
        />
      )}

      <ImportSharedDeckModal
        isOpen={isImportModalOpen}
        onClose={() => {
          setIsImportModalOpen(false);
          setSharedDeckData(null);
          setShareError(null);
          try {
            const cleanUrl = window.location.pathname + window.location.hash;
            window.history.replaceState({}, document.title, cleanUrl);
          } catch (e) {}
        }}
        sharedData={sharedDeckData}
        isLoading={isShareLoading}
        error={shareError}
        onImport={handleImportSharedDeck}
        onStartReview={(reviewCards) => {
          setActiveReview({
            method: "classic",
            cards: reviewCards
          });
        }}
        existingFolders={folders}
      />

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 animate-in fade-in slide-in-from-top-4 duration-200 pointer-events-auto">
          <div className="flex items-center gap-3 px-5 py-3 rounded-2xl bg-slate-900/95 text-white shadow-2xl border border-slate-700/60 backdrop-blur-md text-xs font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMessage}</span>
            <button
              onClick={() => setToastMessage(null)}
              className="w-5 h-5 rounded-full hover:bg-white/20 flex items-center justify-center mr-1 text-slate-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}
      {/* Floating Live Room Invitation Toast */}
      {liveInviteToast && (
        <div className="fixed bottom-20 md:bottom-6 left-4 right-4 sm:left-6 sm:right-auto sm:w-96 z-50 animate-in fade-in slide-in-from-bottom-4 duration-200 pointer-events-auto" dir="rtl">
          <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#12141A] text-white border border-violet-500/40 shadow-2xl">
            <div className="w-10 h-10 rounded-xl bg-violet-600/20 border border-violet-500/40 text-violet-300 flex items-center justify-center shrink-0">
              <Radio className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-extrabold text-white truncate">
                دعوة إلى غرفة لايف: {liveInviteToast.roomTitle}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                من {liveInviteToast.fromUserName}
              </p>
              <div className="flex items-center gap-2 mt-2.5">
                <button
                  type="button"
                  onClick={() => handleAcceptLiveInvitation(liveInviteToast)}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-[11px] font-bold transition-colors cursor-pointer"
                >
                  قبول ودخول
                </button>
                <button
                  type="button"
                  onClick={() => handleDeclineLiveInvitation(liveInviteToast)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-[11px] font-bold transition-colors cursor-pointer"
                >
                  لاحقاً
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLiveInviteToast(null)}
              className="text-slate-400 hover:text-white p-1 cursor-pointer"
              aria-label="إغلاق"
            >
              ✕
            </button>
          </div>
        </div>
      )}
      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MainStudyApp />
    </AuthProvider>
  );
}
