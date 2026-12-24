import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Radio,
  Plus,
  Search,
  Lock,
  Globe,
  Users,
  Play,
  Menu,
  X,
  Check,
  Loader2,
  Film,
  Headphones,
  WifiOff,
  ArrowRight,
  KeyRound,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  LiveControlPolicy,
  LiveInvitation,
  LiveReactionBurst,
  LiveRoomPrivacy,
  LiveRoomState,
  LiveRoomSummary,
  getLiveWsUrl,
  getSourceLabelAr,
} from "../types/live";
import { LiveRoomView } from "./LiveRoomView";

interface LiveWorkspaceProps {
  onToggleSidebar: () => void;
  onBackToLibrary: () => void;
  initialRoomId?: string | null;
  onClearInitialRoomId?: () => void;
  onInvitationsChanged?: (invitations: LiveInvitation[]) => void;
}

type LobbyFilter = "all" | "mine" | "invites" | "open";

export const LiveWorkspace: React.FC<LiveWorkspaceProps> = ({
  onToggleSidebar,
  onBackToLibrary,
  initialRoomId,
  onClearInitialRoomId,
  onInvitationsChanged,
}) => {
  const { currentUser, token, authFetch } = useAuth();
  const [wsConnected, setWsConnected] = useState(false);
  const [rooms, setRooms] = useState<LiveRoomSummary[]>([]);
  const [invitations, setInvitations] = useState<LiveInvitation[]>([]);
  const [activeRoom, setActiveRoom] = useState<LiveRoomState | null>(null);
  const [reactions, setReactions] = useState<LiveReactionBurst[]>([]);
  const [toast, setToast] = useState<{ text: string; tone: "info" | "error" | "success" } | null>(null);

  // Clock offset (serverNow - localNow)
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [rttMs, setRttMs] = useState(0);

  // Lobby UI state
  const [filter, setFilter] = useState<LobbyFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const [createPrivacy, setCreatePrivacy] = useState<LiveRoomPrivacy>("private");
  const [createPolicy, setCreatePolicy] = useState<LiveControlPolicy>("collaborative");

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const pendingRoomJoinRef = useRef<string | null>(initialRoomId || null);
  const onClearInitialRoomIdRef = useRef(onClearInitialRoomId);
  onClearInitialRoomIdRef.current = onClearInitialRoomId;

  useEffect(() => {
    activeRoomIdRef.current = activeRoom?.id || null;
  }, [activeRoom?.id]);

  const showToast = useCallback((text: string, tone: "info" | "error" | "success" = "info") => {
    setToast({ text, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3600);
  }, []);

  const sendWs = useCallback((payload: Record<string, any>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const pushInvitations = useCallback(
    (list: LiveInvitation[]) => {
      setInvitations(list);
      onInvitationsChanged?.(list);
    },
    [onInvitationsChanged]
  );

  // Initial REST hydrate so lobby feels instant even before WS opens
  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const res = await authFetch("/api/live/rooms");
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        if (Array.isArray(data.rooms)) setRooms(data.rooms);
        if (Array.isArray(data.invitations)) pushInvitations(data.invitations);
      } catch {}
    };
    void loadInitial();
    return () => {
      active = false;
    };
  }, [authFetch, pushInvitations]);

  // WebSocket lifecycle with NTP ping + automatic reconnect
  useEffect(() => {
    if (!token) return;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const ws = new WebSocket(getLiveWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close();
          return;
        }
        ws.send(JSON.stringify({ type: "auth", token }));
      };

      ws.onmessage = (ev) => {
        let data: any;
        try {
          data = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (!data || typeof data !== "object") return;

        if (data.type === "clock:pong") {
          const t4 = Date.now();
          const t1 = Number(data.t1) || t4;
          const t2 = Number(data.t2) || t4;
          const t3 = Number(data.t3) || t4;
          const rtt = Math.max(0, t4 - t1 - (t3 - t2));
          const offset = (t2 - t1 + (t3 - t4)) / 2;
          setRttMs(Math.round(rtt));
          setClockOffsetMs(Math.round(offset));
          return;
        }

        if (data.type === "auth:ok") {
          setWsConnected(true);
          if (Array.isArray(data.rooms)) setRooms(data.rooms);
          if (Array.isArray(data.invitations)) pushInvitations(data.invitations);
          ws.send(JSON.stringify({ type: "clock:ping", t1: Date.now() }));

          const joinTarget = pendingRoomJoinRef.current || activeRoomIdRef.current;
          if (joinTarget) {
            pendingRoomJoinRef.current = null;
            ws.send(JSON.stringify({ type: "room:join", roomId: joinTarget }));
            onClearInitialRoomIdRef.current?.();
          }
          return;
        }

        if (data.type === "lobby:rooms") {
          if (Array.isArray(data.rooms)) setRooms(data.rooms);
          if (Array.isArray(data.invitations)) pushInvitations(data.invitations);
          return;
        }

        if (data.type === "room:joined" || data.type === "room:state") {
          if (data.room) setActiveRoom(data.room);
          return;
        }

        if (data.type === "playback:state") {
          setActiveRoom((prev) => {
            if (!prev || prev.id !== data.roomId) return prev;
            if (prev.playback.seq > data.playback.seq) return prev;
            return { ...prev, playback: data.playback, serverNow: data.serverNow || Date.now() };
          });
          return;
        }

        if (data.type === "chat:message") {
          setActiveRoom((prev) => {
            if (!prev || prev.id !== data.roomId) return prev;
            const incoming = data.message;
            if (prev.messages.some((m) => m.id === incoming.id || (incoming.clientMessageId && m.clientMessageId === incoming.clientMessageId))) {
              return prev;
            }
            return { ...prev, messages: [...prev.messages, incoming].slice(-250) };
          });
          return;
        }

        if (data.type === "chat:typing_list") {
          setActiveRoom((prev) => {
            if (!prev || prev.id !== data.roomId) return prev;
            return { ...prev, typingNames: Array.isArray(data.typingNames) ? data.typingNames : [] };
          });
          return;
        }

        if (data.type === "reaction:burst") {
          const rx: LiveReactionBurst = {
            id: data.id || `rx-${Date.now()}`,
            emoji: data.emoji,
            senderName: data.senderName,
          };
          setReactions((prev) => [...prev.slice(-6), rx]);
          setTimeout(() => {
            setReactions((prev) => prev.filter((item) => item.id !== rx.id));
          }, 2600);
          return;
        }

        if (data.type === "invite:received") {
          if (Array.isArray(data.invitations)) pushInvitations(data.invitations);
          if (data.invitation) {
            showToast(`دعاك ${data.invitation.fromUserName} إلى غرفة "${data.invitation.roomTitle}"`, "success");
          }
          return;
        }

        if (data.type === "invite:updated") {
          if (Array.isArray(data.invitations)) pushInvitations(data.invitations);
          return;
        }

        if (data.type === "room:closed" || data.type === "room:kicked") {
          setActiveRoom((prev) => (prev && prev.id === data.roomId ? null : prev));
          showToast(data.message || "تمت مغادرة الغرفة.", "info");
          ws.send(JSON.stringify({ type: "lobby:list" }));
          return;
        }

        if (data.type === "error") {
          showToast(data.message || "حدث خطأ غير متوقع.", "error");
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!disposed) {
          reconnectTimerRef.current = setTimeout(connect, 2000);
        }
      };

      ws.onerror = () => {};
    };

    connect();
    const clockInterval = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "clock:ping", t1: Date.now() }));
      }
    }, 30000);

    return () => {
      disposed = true;
      clearInterval(clockInterval);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [token, pushInvitations, showToast]);

  // Handle opening a room directly from Bell notification
  useEffect(() => {
    if (!initialRoomId) return;
    if (wsRef.current?.readyState === WebSocket.OPEN && wsConnected) {
      sendWs({ type: "room:join", roomId: initialRoomId });
      onClearInitialRoomId?.();
    } else {
      pendingRoomJoinRef.current = initialRoomId;
    }
  }, [initialRoomId, wsConnected, sendWs, onClearInitialRoomId]);

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const title = createTitle.trim() || `غرفة ${currentUser?.name || "لايف"}`;
    sendWs({
      type: "room:create",
      title,
      privacy: createPrivacy,
      controlPolicy: createPolicy,
    });
    setCreateTitle("");
    setIsCreateOpen(false);
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    sendWs({ type: "room:join", roomId: code });
    setJoinCodeInput("");
  };

  const handleRespondInvitation = async (inv: LiveInvitation, action: "accept" | "decline") => {
    try {
      const res = await authFetch(`/api/live/invitations/${inv.id}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (Array.isArray(data.invitations)) pushInvitations(data.invitations);
      if (action === "accept" && data.roomExists) {
        sendWs({ type: "room:join", roomId: inv.roomId });
      }
    } catch {
      showToast("تعذر معالجة الدعوة الآن.", "error");
    }
  };

  const pendingInvitations = useMemo(
    () => invitations.filter((i) => i.status === "pending"),
    [invitations]
  );

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((r) => {
      if (filter === "mine" && r.ownerId !== currentUser?.id) return false;
      if (filter === "open" && r.privacy !== "members") return false;
      if (q) {
        return (
          r.title.toLowerCase().includes(q) ||
          r.ownerName.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [rooms, filter, searchQuery, currentUser?.id]);

  // Inside active Live Room
  if (activeRoom) {
    return (
      <div className="flex-1 h-full relative flex flex-col overflow-hidden bg-[#0A0B0E]">
        <LiveRoomView
          room={activeRoom}
          clockOffsetMs={clockOffsetMs}
          rttMs={rttMs}
          reactions={reactions}
          onLeaveRoom={() => {
            sendWs({ type: "room:leave" });
            setActiveRoom(null);
            setReactions([]);
          }}
          onSendEvent={sendWs}
        />
        {toast && (
          <div
            className={`fixed bottom-5 left-5 z-[130] px-4 py-2.5 rounded-xl border shadow-2xl text-xs font-semibold ${
              toast.tone === "error"
                ? "bg-rose-950/90 border-rose-500/40 text-rose-100"
                : toast.tone === "success"
                ? "bg-emerald-950/90 border-emerald-500/40 text-emerald-100"
                : "bg-[#1A1D26]/95 border-white/[0.14] text-white"
            }`}
            dir="rtl"
          >
            {toast.text}
          </div>
        )}
      </div>
    );
  }

  // Live Lobby
  return (
    <div className="flex-1 h-full flex flex-col bg-[#0A0B0E] text-slate-100 overflow-hidden" dir="rtl">
      {/* Top Bar */}
      <header className="h-14 shrink-0 px-4 sm:px-6 border-b border-white/[0.08] bg-[#0F1116] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            className="md:hidden h-9 w-9 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="فتح القائمة"
          >
            <Menu className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onBackToLibrary}
            className="hidden sm:flex h-9 w-9 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.08] items-center justify-center shrink-0 cursor-pointer"
            title="العودة للمكتبة"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <Radio className="w-5 h-5 text-[#A78BFA] shrink-0" />
            <h1 className="text-base font-bold text-white whitespace-nowrap">لايف</h1>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {!wsConnected && (
            <span className="hidden sm:inline-flex items-center gap-1.5 text-[11px] text-amber-300">
              <WifiOff className="w-3.5 h-3.5" />
              جاري الاتصال...
            </span>
          )}
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="h-9 px-4 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء غرفة جديدة</span>
          </button>
        </div>
      </header>

      {/* Main Lobby Content */}
      <main className="flex-1 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="max-w-6xl mx-auto space-y-6">
          {/* Pending Invitations Section */}
          {pendingInvitations.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-xs font-bold text-[#C4B5FD]">دعوات بانتظار ردّك ({pendingInvitations.length})</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingInvitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="p-4 rounded-2xl bg-[#161324] border border-[#7C3AED]/35 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{inv.roomTitle}</div>
                      <div className="text-xs text-slate-300 mt-0.5">
                        <span>دعاك {inv.fromUserName}</span>
                        <span className="mx-1.5 text-slate-500" aria-hidden="true">·</span>
                        <span className="text-[#C4B5FD]">
                          {inv.roleGranted === "controller" ? "تحكم وفتح الغرفة" : "مشاهدة وتفاعل"}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRespondInvitation(inv, "accept")}
                        className="h-9 px-3.5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>دخول</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRespondInvitation(inv, "decline")}
                        className="h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 text-xs font-semibold cursor-pointer"
                      >
                        رفض
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Filter + Search + Join by Code Row */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#12141A] border border-white/[0.07] rounded-xl overflow-x-auto no-scrollbar shrink-0">
              {(
                [
                  { id: "all", label: "الكل" },
                  { id: "mine", label: "غرفي" },
                  { id: "open", label: "متاحة للأعضاء" },
                  { id: "invites", label: `الدعوات (${pendingInvitations.length})` },
                ] as Array<{ id: LobbyFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    filter === tab.id ? "bg-[#7C3AED] text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-1 md:justify-end">
              <div className="relative flex-1 md:max-w-xs">
                <Search className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث عن غرفة..."
                  className="w-full h-10 pr-9 pl-3 rounded-xl bg-[#12141A] border border-white/[0.08] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              <form onSubmit={handleJoinByCode} className="flex items-center gap-1.5 shrink-0">
                <div className="relative">
                  <KeyRound className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={6}
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    placeholder="رمز الغرفة"
                    className="w-28 h-10 pl-8 pr-2.5 rounded-xl bg-[#12141A] border border-white/[0.08] text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-[#7C3AED]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!joinCodeInput.trim()}
                  className="h-10 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-40 text-xs font-bold text-white cursor-pointer"
                >
                  دخول
                </button>
              </form>
            </div>
          </div>

          {/* Rooms Grid or Invitations History */}
          {filter === "invites" ? (
            invitations.length === 0 ? (
              <div className="py-16 text-center space-y-2 border border-white/[0.06] rounded-2xl bg-[#12141A]/50">
                <p className="text-sm font-bold text-slate-300">لا توجد دعوات حتى الآن</p>
                <p className="text-xs text-slate-500">عندما يدعوك شخص لغرفة لايف ستظهر هنا وفي جرس الإشعارات.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {invitations.map((inv) => (
                  <div
                    key={inv.id}
                    className="p-4 rounded-2xl bg-[#12141A] border border-white/[0.08] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">{inv.roomTitle}</div>
                      <div className="text-xs text-slate-400 mt-1">
                        <span>من {inv.fromUserName}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>
                          {inv.status === "pending"
                            ? "معلقة"
                            : inv.status === "accepted"
                            ? "مقبولة"
                            : inv.status === "declined"
                            ? "مرفوضة"
                            : "ملغاة"}
                        </span>
                      </div>
                    </div>
                    {inv.status === "pending" ? (
                      <button
                        type="button"
                        onClick={() => handleRespondInvitation(inv, "accept")}
                        className="h-9 px-3.5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold cursor-pointer shrink-0"
                      >
                        قبول ودخول
                      </button>
                    ) : inv.status === "accepted" ? (
                      <button
                        type="button"
                        onClick={() => sendWs({ type: "room:join", roomId: inv.roomId })}
                        className="h-9 px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-xs font-semibold cursor-pointer shrink-0"
                      >
                        فتح الغرفة
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            )
          ) : filteredRooms.length === 0 ? (
            <div className="py-20 text-center space-y-3 border border-white/[0.06] rounded-2xl bg-[#12141A]/50 px-6">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-[#A78BFA]">
                <Radio className="w-6 h-6" />
              </div>
              <h2 className="text-base font-bold text-white">لا توجد غرف لايف نشطة حالياً</h2>
              <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
                أنشئ غرفتك الخاصة، ادعُ صديقاً ليصله إشعار مباشر، وشاهدا أو استمعا معاً بنفس الثانية مع الدردشة والجمل المتزامنة.
              </p>
              <button
                type="button"
                onClick={() => setIsCreateOpen(true)}
                className="h-10 px-5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إنشاء أول غرفة لايف</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredRooms.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => sendWs({ type: "room:join", roomId: r.id })}
                  className="group text-right rounded-2xl bg-[#12141A] border border-white/[0.08] hover:border-[#7C3AED]/50 overflow-hidden transition-colors cursor-pointer flex flex-col"
                >
                  {/* 16:9 Thumbnail Stage */}
                  <div className="aspect-video w-full bg-gradient-to-br from-[#171426] via-[#12141A] to-[#0D111A] relative overflow-hidden flex items-center justify-center">
                    {r.source?.thumbnailUrl ? (
                      <img
                        src={r.source.thumbnailUrl}
                        alt={r.source.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : r.source?.mediaKind === "audio" ? (
                      <Headphones className="w-10 h-10 text-[#8B5CF6]/70" />
                    ) : (
                      <Film className="w-10 h-10 text-slate-600" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent pointer-events-none" />
                    <div className="absolute bottom-2.5 right-3 left-3 flex items-center justify-between text-[11px] text-white">
                      <span className="truncate font-medium" dir="auto">
                        {r.source ? r.source.title : "بانتظار اختيار مقطع"}
                      </span>
                      <span className="w-7 h-7 rounded-full bg-[#7C3AED] flex items-center justify-center shrink-0 opacity-90 group-hover:opacity-100">
                        <Play className="w-3.5 h-3.5 fill-current" />
                      </span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-white truncate">{r.title}</h3>
                      {r.privacy === "private" ? (
                        <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      ) : (
                        <Globe className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums flex-wrap">
                      <span>بإدارة {r.ownerName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3" />
                        {r.connectedCount > 0 ? `${r.connectedCount} متصل` : "في وضع السكون"}
                      </span>
                      {r.source && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{getSourceLabelAr(r.source.type)}</span>
                        </>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Create Room Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          dir="rtl"
          onClick={() => setIsCreateOpen(false)}
        >
          <form
            onSubmit={handleCreateRoom}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#12141A] border border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <h2 className="text-base font-bold text-white">إنشاء غرفة لايف جديدة</h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">اسم الغرفة</label>
                <input
                  type="text"
                  autoFocus
                  value={createTitle}
                  onChange={(e) => setCreateTitle(e.target.value)}
                  placeholder={`مثال: جلسة مشاهدة مع الأصدقاء`}
                  className="w-full h-11 px-4 rounded-xl bg-[#0A0B0E] border border-white/[0.1] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">الخصوصية والدخول</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCreatePrivacy("private")}
                    className={`p-3 rounded-xl border text-right cursor-pointer transition-colors ${
                      createPrivacy === "private"
                        ? "bg-[#7C3AED]/15 border-[#7C3AED]/60 text-white"
                        : "bg-[#0A0B0E] border-white/[0.08] text-slate-400 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Lock className="w-3.5 h-3.5" />
                      <span>خاصة</span>
                    </div>
                    <p className="text-[11px] opacity-75 mt-1">للمستخدمين الذين تدعوهم فقط</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatePrivacy("members")}
                    className={`p-3 rounded-xl border text-right cursor-pointer transition-colors ${
                      createPrivacy === "members"
                        ? "bg-[#7C3AED]/15 border-[#7C3AED]/60 text-white"
                        : "bg-[#0A0B0E] border-white/[0.08] text-slate-400 hover:text-white"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Globe className="w-3.5 h-3.5" />
                      <span>لأعضاء التطبيق</span>
                    </div>
                    <p className="text-[11px] opacity-75 mt-1">يمكن للجميع رؤيتها والدخول</p>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 block">صلاحية التحكم بالتشغيل</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCreatePolicy("collaborative")}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      createPolicy === "collaborative"
                        ? "bg-[#7C3AED]/15 border-[#7C3AED]/60 text-white"
                        : "bg-[#0A0B0E] border-white/[0.08] text-slate-400 hover:text-white"
                    }`}
                  >
                    تشاركي (أنت + الضيوف المصرح لهم)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatePolicy("admin_only")}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      createPolicy === "admin_only"
                        ? "bg-[#7C3AED]/15 border-[#7C3AED]/60 text-white"
                        : "bg-[#0A0B0E] border-white/[0.08] text-slate-400 hover:text-white"
                    }`}
                  >
                    مدير الغرفة فقط
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={!wsConnected}
                className="w-full h-11 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                {!wsConnected && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>إنشاء ودخول الغرفة</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div
          className={`fixed bottom-5 left-5 z-[130] px-4 py-2.5 rounded-xl border shadow-2xl text-xs font-semibold ${
            toast.tone === "error"
              ? "bg-rose-950/90 border-rose-500/40 text-rose-100"
              : toast.tone === "success"
              ? "bg-emerald-950/90 border-emerald-500/40 text-emerald-100"
              : "bg-[#1A1D26]/95 border-white/[0.14] text-white"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
};
