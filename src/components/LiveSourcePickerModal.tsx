import React, { useEffect, useMemo, useState } from "react";
import {
  X,
  Search,
  Film,
  Headphones,
  Link2,
  BookOpen,
  Play,
  Loader2,
  Subtitles,
  Youtube,
  Music,
  Video,
  Check,
  AlertCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  LiveCatalogAudiobook,
  LiveCatalogMediaItem,
  LiveMediaSource,
  extractYouTubeVideoId,
  formatLiveTime,
} from "../types/live";

interface LiveSourcePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectSource: (source: LiveMediaSource, autoPlay: boolean) => void;
  currentSourceId?: string | null;
}

type SourceTab = "media" | "books" | "youtube" | "url";

export const LiveSourcePickerModal: React.FC<LiveSourcePickerModalProps> = ({
  isOpen,
  onClose,
  onSelectSource,
  currentSourceId,
}) => {
  const { authFetch } = useAuth();
  const [tab, setTab] = useState<SourceTab>("media");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mediaItems, setMediaItems] = useState<LiveCatalogMediaItem[]>([]);
  const [audiobooks, setAudiobooks] = useState<LiveCatalogAudiobook[]>([]);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [autoPlay, setAutoPlay] = useState(true);

  // YouTube tab
  const [ytInput, setYtInput] = useState("");
  const [ytTitle, setYtTitle] = useState("");

  // External direct URL tab
  const [extUrl, setExtUrl] = useState("");
  const [extTitle, setExtTitle] = useState("");
  const [extKind, setExtKind] = useState<"video" | "audio">("video");
  const [extUseProxy, setExtUseProxy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const loadCatalog = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await authFetch("/api/live/media-catalog");
        if (!res.ok) throw new Error("تعذر تحميل قائمة المصادر");
        const data = await res.json();
        if (!active) return;
        const mList = Array.isArray(data.media) ? data.media : [];
        const bList = Array.isArray(data.audiobooks) ? data.audiobooks : [];
        setMediaItems(mList);
        setAudiobooks(bList);
        if (bList.length > 0 && !selectedBookId) {
          setSelectedBookId(bList[0].id);
        }
      } catch (err: any) {
        if (active) setError(err?.message || "حدث خطأ أثناء تحميل المكتبة");
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadCatalog();
    return () => {
      active = false;
    };
  }, [isOpen, authFetch]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const filteredMedia = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return mediaItems;
    return mediaItems.filter((item) => item.title.toLowerCase().includes(q));
  }, [mediaItems, search]);

  const selectedBook = useMemo(() => {
    return audiobooks.find((b) => b.id === selectedBookId) || audiobooks[0] || null;
  }, [audiobooks, selectedBookId]);

  const filteredTracks = useMemo(() => {
    if (!selectedBook) return [];
    const q = search.trim().toLowerCase();
    if (!q) return selectedBook.tracks;
    return selectedBook.tracks.filter((t) => t.title.toLowerCase().includes(q));
  }, [selectedBook, search]);

  const detectedYtId = useMemo(() => extractYouTubeVideoId(ytInput), [ytInput]);
  const detectedExtYtId = useMemo(() => extractYouTubeVideoId(extUrl), [extUrl]);

  if (!isOpen) return null;

  const handleConfirmYouTube = () => {
    if (!detectedYtId) {
      setError("يرجى إدخال رابط يوتيوب صحيح أو معرّف فيديو من 11 حرفاً.");
      return;
    }
    setError(null);
    onSelectSource(
      {
        type: "youtube",
        id: `yt-${detectedYtId}`,
        title: ytTitle.trim() || `فيديو يوتيوب (${detectedYtId})`,
        url: `https://www.youtube.com/watch?v=${detectedYtId}`,
        youtubeId: detectedYtId,
        mediaKind: "video",
        thumbnailUrl: `https://i.ytimg.com/vi/${detectedYtId}/hqdefault.jpg`,
        hasSubtitles: false,
      },
      autoPlay
    );
    setYtInput("");
    setYtTitle("");
    onClose();
  };

  const handleConfirmExternal = () => {
    const trimmed = extUrl.trim();
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      setError("يرجى إدخال رابط مباشر يبدأ بـ http:// أو https://");
      return;
    }
    setError(null);
    if (detectedExtYtId) {
      onSelectSource(
        {
          type: "youtube",
          id: `yt-${detectedExtYtId}`,
          title: extTitle.trim() || `فيديو يوتيوب (${detectedExtYtId})`,
          url: `https://www.youtube.com/watch?v=${detectedExtYtId}`,
          youtubeId: detectedExtYtId,
          mediaKind: "video",
          thumbnailUrl: `https://i.ytimg.com/vi/${detectedExtYtId}/hqdefault.jpg`,
          hasSubtitles: false,
        },
        autoPlay
      );
    } else {
      const inferredAudio = /\.(mp3|m4a|wav|ogg|aac|flac|opus)(\?.*)?$/i.test(trimmed);
      const kind = inferredAudio ? "audio" : extKind;
      onSelectSource(
        {
          type: "external_url",
          id: `ext-${Date.now()}`,
          title: extTitle.trim() || (kind === "audio" ? "رابط صوتي مباشر" : "رابط فيديو مباشر"),
          url: trimmed,
          mediaKind: kind,
          useProxy: extUseProxy,
          hasSubtitles: false,
        },
        autoPlay
      );
    }
    setExtUrl("");
    setExtTitle("");
    onClose();
  };

  const tabs: Array<{ id: SourceTab; label: string; icon: React.ReactNode }> = [
    { id: "media", label: "مشغل الوسائط", icon: <Film className="w-4 h-4" /> },
    { id: "books", label: "الكتب الصوتية", icon: <BookOpen className="w-4 h-4" /> },
    { id: "youtube", label: "يوتيوب", icon: <Youtube className="w-4 h-4" /> },
    { id: "url", label: "رابط مباشر", icon: <Link2 className="w-4 h-4" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[86vh] bg-[#12141A] border border-white/[0.1] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 className="text-base font-bold text-white">اختيار مقطع للغرفة</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              يتزامن المقطع المختار فوراً لدى جميع الحاضرين داخل الغرفة
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Source Tabs */}
        <div className="px-5 pt-3.5 pb-2 border-b border-white/[0.06] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-1 p-1 bg-[#0A0B0E] rounded-xl border border-white/[0.06] overflow-x-auto no-scrollbar">
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setError(null);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? "bg-[#7C3AED] text-white"
                      : "text-slate-400 hover:text-white hover:bg-white/[0.05]"
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={autoPlay}
              onChange={(e) => setAutoPlay(e.target.checked)}
              className="accent-[#7C3AED] w-3.5 h-3.5"
            />
            <span>بدء التشغيل تلقائياً</span>
          </label>
        </div>

        {/* Search bar for library tabs */}
        {(tab === "media" || tab === "books") && (
          <div className="px-5 pt-3 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tab === "media" ? "ابحث في مقاطع مشغل الوسائط..." : "ابحث في فصول الكتاب الصوتي..."}
                className="w-full h-10 pr-10 pl-4 rounded-xl bg-[#0A0B0E] border border-white/[0.08] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#7C3AED]/70"
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mx-5 mt-3 px-3.5 py-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs flex items-center gap-2 shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 min-h-[260px]">
          {loading && (tab === "media" || tab === "books") ? (
            <div className="h-52 flex flex-col items-center justify-center gap-2 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-[#8B5CF6]" />
              <span className="text-xs">جاري تحميل المكتبة...</span>
            </div>
          ) : tab === "media" ? (
            filteredMedia.length === 0 ? (
              <div className="h-52 flex flex-col items-center justify-center text-center gap-2 text-slate-400">
                <Film className="w-8 h-8 text-slate-600" />
                <p className="text-sm font-semibold text-slate-300">لا توجد مقاطع في مشغل الوسائط</p>
                <p className="text-xs text-slate-500">يمكنك إضافة فيديو من تبويب يوتيوب أو رابط مباشر من الإنترنت.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredMedia.map((item) => {
                  const isCurrent = currentSourceId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectSource(
                          {
                            type: "media_library",
                            id: item.id,
                            title: item.title,
                            url: item.url,
                            mediaKind: item.type,
                            thumbnailUrl: item.thumbnailUrl,
                            primaryTrackId: item.primaryTrackId,
                            secondaryTrackId: item.secondaryTrackId,
                            hasSubtitles: item.hasSubtitles,
                          },
                          autoPlay
                        );
                        onClose();
                      }}
                      className={`group flex items-center gap-3 p-2.5 rounded-xl border text-right transition-colors cursor-pointer ${
                        isCurrent
                          ? "bg-[#7C3AED]/15 border-[#7C3AED]/60"
                          : "bg-[#1A1D26]/60 border-white/[0.06] hover:bg-[#1A1D26] hover:border-white/[0.14]"
                      }`}
                    >
                      <div className="w-20 h-13 rounded-lg bg-[#0A0B0E] border border-white/[0.06] overflow-hidden shrink-0 flex items-center justify-center relative">
                        {item.thumbnailUrl ? (
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : item.type === "audio" ? (
                          <Headphones className="w-5 h-5 text-[#8B5CF6]" />
                        ) : (
                          <Video className="w-5 h-5 text-slate-400" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate" dir="auto">
                            {item.title}
                          </span>
                          {isCurrent && <Check className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" />}
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-1 tabular-nums">
                          <span>{item.type === "audio" ? "صوت" : "فيديو"}</span>
                          {item.duration ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{formatLiveTime(item.duration)}</span>
                            </>
                          ) : null}
                          {item.hasSubtitles && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-[#A78BFA]">
                                <Subtitles className="w-3 h-3" />
                                ترجمة
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <Play className="w-4 h-4 text-slate-500 group-hover:text-white shrink-0 ml-1" />
                    </button>
                  );
                })}
              </div>
            )
          ) : tab === "books" ? (
            audiobooks.length === 0 ? (
              <div className="h-52 flex flex-col items-center justify-center text-center gap-2 text-slate-400">
                <BookOpen className="w-8 h-8 text-slate-600" />
                <p className="text-sm font-semibold text-slate-300">لا توجد كتب صوتية متاحة حالياً</p>
                <p className="text-xs text-slate-500">أضف كتاباً من قسم الكتب ليظهر تلقائياً هنا مع فصوله وترجماته.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                <div className="md:col-span-5 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-400 mb-1">اختر الكتاب</div>
                  {audiobooks.map((book) => {
                    const active = selectedBook?.id === book.id;
                    return (
                      <button
                        key={book.id}
                        type="button"
                        onClick={() => setSelectedBookId(book.id)}
                        className={`w-full flex items-center gap-3 p-2.5 rounded-xl border text-right transition-colors cursor-pointer ${
                          active
                            ? "bg-[#7C3AED]/15 border-[#7C3AED]/60 text-white"
                            : "bg-[#1A1D26]/40 border-white/[0.06] text-slate-300 hover:bg-[#1A1D26]"
                        }`}
                      >
                        <div className="w-10 h-12 rounded-lg bg-[#0A0B0E] border border-white/[0.06] overflow-hidden shrink-0 flex items-center justify-center">
                          {book.coverImage ? (
                            <img src={book.coverImage} alt={book.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          ) : (
                            <BookOpen className="w-4 h-4 text-[#8B5CF6]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold truncate">{book.title}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                            {book.tracks.length} مقطع صوتي
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="md:col-span-7 space-y-2">
                  <div className="text-[11px] font-semibold text-slate-400 mb-1">
                    {selectedBook ? `مقاطع: ${selectedBook.title}` : "المقاطع"}
                  </div>
                  {filteredTracks.length === 0 ? (
                    <div className="p-6 rounded-xl border border-white/[0.06] text-center text-xs text-slate-500">
                      لا توجد مسارات صوتية داخل هذا الكتاب.
                    </div>
                  ) : (
                    filteredTracks.map((track) => {
                      const isCurrent = currentSourceId === track.id;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => {
                            if (!selectedBook) return;
                            onSelectSource(
                              {
                                type: "audiobook",
                                id: track.id,
                                title: track.title,
                                url: track.url,
                                mediaKind: track.type,
                                thumbnailUrl: track.thumbnailUrl || selectedBook.coverImage,
                                bookId: selectedBook.id,
                                bookTitle: selectedBook.title,
                                pageNumber: track.pageNumber,
                                primaryTrackId: track.primaryTrackId,
                                secondaryTrackId: track.secondaryTrackId,
                                hasSubtitles: track.hasSubtitles,
                              },
                              autoPlay
                            );
                            onClose();
                          }}
                          className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-right transition-colors cursor-pointer ${
                            isCurrent
                              ? "bg-[#7C3AED]/15 border-[#7C3AED]/60"
                              : "bg-[#1A1D26]/50 border-white/[0.06] hover:bg-[#1A1D26]"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Music className="w-4 h-4 text-[#8B5CF6] shrink-0" />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate" dir="auto">
                                {track.title}
                              </div>
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-0.5 tabular-nums">
                                {track.pageNumber ? <span>صفحة {track.pageNumber}</span> : <span>مسار صوتي</span>}
                                {track.hasSubtitles && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-[#A78BFA]">مع ترجمة</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>
                          <Play className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )
          ) : tab === "youtube" ? (
            <div className="max-w-lg mx-auto space-y-4 py-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">رابط فيديو يوتيوب</label>
                <input
                  type="url"
                  dir="ltr"
                  value={ytInput}
                  onChange={(e) => setYtInput(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... أو https://youtu.be/..."
                  className="w-full h-11 px-4 rounded-xl bg-[#0A0B0E] border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">عنوان مخصص (اختياري)</label>
                <input
                  type="text"
                  value={ytTitle}
                  onChange={(e) => setYtTitle(e.target.value)}
                  placeholder="مثال: درس المحادثة الألمانية - الحلقة 4"
                  className="w-full h-11 px-4 rounded-xl bg-[#0A0B0E] border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              {detectedYtId && (
                <div className="rounded-xl overflow-hidden border border-white/[0.1] bg-[#0A0B0E]">
                  <div className="aspect-video relative">
                    <img
                      src={`https://i.ytimg.com/vi/${detectedYtId}/hqdefault.jpg`}
                      alt="YouTube preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="px-3.5 py-2 text-[11px] text-slate-300 flex items-center justify-between">
                    <span className="truncate">{ytTitle.trim() || `فيديو يوتيوب جاهز للمزامنة`}</span>
                    <span className="font-mono text-slate-500 shrink-0" dir="ltr">{detectedYtId}</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleConfirmYouTube}
                disabled={!detectedYtId}
                className="w-full h-11 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" />
                <span>تشغيل ومزامنة الفيديو في الغرفة</span>
              </button>
            </div>
          ) : (
            <div className="max-w-lg mx-auto space-y-4 py-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">رابط الفيديو أو المقطع الصوتي</label>
                <input
                  type="url"
                  dir="ltr"
                  value={extUrl}
                  onChange={(e) => setExtUrl(e.target.value)}
                  placeholder="https://example.com/video.mp4 أو podcast.mp3"
                  className="w-full h-11 px-4 rounded-xl bg-[#0A0B0E] border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#7C3AED]"
                />
                {detectedExtYtId && (
                  <p className="text-[11px] text-[#A78BFA]">تم التعرف تلقائياً على رابط يوتيوب — سيتم تشغيله عبر مشغل يوتيوب المتزامن.</p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">اسم المقطع (اختياري)</label>
                <input
                  type="text"
                  value={extTitle}
                  onChange={(e) => setExtTitle(e.target.value)}
                  placeholder="عنوان يظهر لجميع الحضور"
                  className="w-full h-11 px-4 rounded-xl bg-[#0A0B0E] border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              {!detectedExtYtId && (
                <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
                  <div className="flex items-center gap-1 p-1 bg-[#0A0B0E] rounded-xl border border-white/[0.08]">
                    <button
                      type="button"
                      onClick={() => setExtKind("video")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        extKind === "video" ? "bg-white/[0.12] text-white" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      فيديو
                    </button>
                    <button
                      type="button"
                      onClick={() => setExtKind("audio")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        extKind === "audio" ? "bg-white/[0.12] text-white" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      صوت
                    </button>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={extUseProxy}
                      onChange={(e) => setExtUseProxy(e.target.checked)}
                      className="accent-[#7C3AED] w-3.5 h-3.5"
                    />
                    <span>تمرير عبر خادم التطبيق (لحل قيود CORS)</span>
                  </label>
                </div>
              )}

              <button
                type="button"
                onClick={handleConfirmExternal}
                disabled={!extUrl.trim()}
                className="w-full h-11 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-bold transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" />
                <span>تشغيل الرابط ومزامنته</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
