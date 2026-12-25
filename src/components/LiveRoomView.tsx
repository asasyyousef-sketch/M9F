import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Repeat,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  MessageSquare,
  Users,
  Subtitles,
  Send,
  Plus,
  LogOut,
  Copy,
  Check,
  RefreshCw,
  Crown,
  SlidersHorizontal,
  UserPlus,
  X,
  Trash2,
  MicOff,
  Mic,
  Eye,
  Film,
  Headphones,
  Loader2,
  Reply,
  Shield,
  Lock,
  Globe,
  Search,
  ChevronRight,
  ChevronLeft,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  LIVE_REACTIONS,
  LiveChatMessage,
  LiveControlPolicy,
  LiveLoopMode,
  LiveMediaSource,
  LiveReactionBurst,
  LiveRoomPrivacy,
  LiveRoomState,
  LiveSubtitleCue,
  LiveSubtitleTrack,
  formatLiveTime,
  getRoleLabelAr,
  getSourceLabelAr,
} from "../types/live";
import { LiveSourcePickerModal } from "./LiveSourcePickerModal";

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<any> | null = null;
function loadYouTubeIframeAPI(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("No window"));
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve(window.YT);
    };
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => reject(new Error("Failed to load YouTube IFrame API"));
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

interface RecipientUser {
  id: string;
  username: string;
  name: string;
  role: string;
}

interface LiveRoomViewProps {
  room: LiveRoomState;
  clockOffsetMs: number;
  rttMs: number;
  reactions: LiveReactionBurst[];
  onLeaveRoom: () => void;
  onSendEvent: (payload: Record<string, any>) => void;
}

type SideTab = "chat" | "cues" | "members";

const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export const LiveRoomView: React.FC<LiveRoomViewProps> = ({
  room,
  clockOffsetMs,
  rttMs,
  reactions,
  onLeaveRoom,
  onSendEvent,
}) => {
  const { currentUser, authFetch } = useAuth();
  const pb = room.playback;
  const source = pb.source;
  const isOwner = room.myRole === "owner";
  const canControl = room.canControl;

  // Layout states
  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const [sideTab, setSideTab] = useState<SideTab>("chat");
  const [isSidePanelOpen, setIsSidePanelOpen] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPseudoFullscreen, setIsPseudoFullscreen] = useState(false);
  const [showFsControls, setShowFsControls] = useState(true);
  const [showFsChatDrawer, setShowFsChatDrawer] = useState(false);
  const fsControlsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickStageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFullscreenActive = isFullscreen || isPseudoFullscreen;
  const [isSourcePickerOpen, setIsSourcePickerOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [inviteSearch, setInviteSearch] = useState("");
  const [inviteRole, setInviteRole] = useState<"controller" | "viewer">("controller");
  const [recipients, setRecipients] = useState<RecipientUser[]>([]);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState<string | null>(null);
  const [showRoomSettings, setShowRoomSettings] = useState(false);
  const [settingsTitle, setSettingsTitle] = useState(room.title);

  // Local media controls (never synced to others)
  const [localVolume, setLocalVolume] = useState(1);
  const [localMuted, setLocalMuted] = useState(false);
  const [displayTime, setDisplayTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isSeeking, setIsSeeking] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [showLastAction, setShowLastAction] = useState(false);

  // Subtitles state
  const [tracks, setTracks] = useState<LiveSubtitleTrack[]>([]);
  const [primaryTrackId, setPrimaryTrackId] = useState<string | null>(null);
  const [secondaryTrackId, setSecondaryTrackId] = useState<string | null>(null);
  const [showSubtitlesOnVideo, setShowSubtitlesOnVideo] = useState(true);

  // Chat state
  const [chatInput, setChatInput] = useState("");
  const [replyTo, setReplyTo] = useState<LiveChatMessage | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const hasScrolledChatRef = useRef(false);
  const activeCueRef = useRef<HTMLButtonElement | null>(null);
  const typingSentRef = useRef(false);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Player refs & echo guard
  const htmlMediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const ytMountRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<any>(null);
  const ytReadyRef = useRef(false);
  const isApplyingRemoteRef = useRef(false);
  const lastAppliedSeqRef = useRef(0);
  const lastMediaIdRef = useRef<string | null>(null);
  const releaseRemoteTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSeekTargetRef = useRef<{ time: number; expiresAt: number } | null>(null);
  const lastDriftCheckRef = useRef(0);
  const lastDisplayTimeRef = useRef(0);
  const isNudgingRateRef = useRef(false);
  const pbIsPlayingRef = useRef(pb.isPlaying);
  pbIsPlayingRef.current = pb.isPlaying;
  const canControlRef = useRef(canControl);
  canControlRef.current = canControl;
  const onSendEventRef = useRef(onSendEvent);
  onSendEventRef.current = onSendEvent;
  const localMutedRef = useRef(localMuted);
  localMutedRef.current = localMuted;
  const localVolumeRef = useRef(localVolume);
  localVolumeRef.current = localVolume;
  const applySyncToPlayersRef = useRef<(forceHardSeek?: boolean) => void>(() => {});

  useEffect(() => {
    setSettingsTitle(room.title);
  }, [room.title]);

  // Destroy YouTube player and timers cleanly on leaving the room
  useEffect(() => {
    return () => {
      if (releaseRemoteTimerRef.current) clearTimeout(releaseRemoteTimerRef.current);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (fsControlsTimerRef.current) clearTimeout(fsControlsTimerRef.current);
      if (clickStageTimerRef.current) clearTimeout(clickStageTimerRef.current);
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy?.();
        } catch {}
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
      }
    };
  }, []);

  // Helper to compute exact master timeline position right now
  const computeExpectedTime = useCallback(() => {
    if (!pb.isPlaying) return Math.max(0, pb.mediaTime || 0);
    const estServerNow = Date.now() + clockOffsetMs;
    const elapsedSec = Math.max(0, (estServerNow - pb.serverTimestamp) / 1000);
    let t = (pb.mediaTime || 0) + elapsedSec * (pb.playbackRate || 1);
    if (
      pb.loopMode === "ab" &&
      typeof pb.loopStart === "number" &&
      typeof pb.loopEnd === "number" &&
      pb.loopEnd > pb.loopStart + 0.2
    ) {
      const span = pb.loopEnd - pb.loopStart;
      if (t >= pb.loopEnd) {
        t = pb.loopStart + ((t - pb.loopStart) % span);
      }
    }
    return Math.max(0, t);
  }, [pb.isPlaying, pb.mediaTime, pb.serverTimestamp, pb.playbackRate, pb.loopMode, pb.loopStart, pb.loopEnd, clockOffsetMs]);

  const markApplyingRemote = useCallback((ms = 650) => {
    isApplyingRemoteRef.current = true;
    if (releaseRemoteTimerRef.current) clearTimeout(releaseRemoteTimerRef.current);
    releaseRemoteTimerRef.current = setTimeout(() => {
      isApplyingRemoteRef.current = false;
    }, ms);
  }, []);

  // Transient last-action toast banner
  useEffect(() => {
    if (!pb.lastAction?.label) return;
    setShowLastAction(true);
    const t = setTimeout(() => setShowLastAction(false), 3200);
    return () => clearTimeout(t);
  }, [pb.lastAction?.at]);

  // Load subtitles whenever source changes
  useEffect(() => {
    if (!source || (source.type !== "media_library" && source.type !== "audiobook")) {
      setTracks([]);
      setPrimaryTrackId(null);
      setSecondaryTrackId(null);
      return;
    }
    let cancelled = false;
    const loadSubs = async () => {
      try {
        const qs = new URLSearchParams({
          type: source.type,
          id: source.id,
          ...(source.bookId ? { bookId: source.bookId } : {}),
        });
        const res = await authFetch(`/api/live/media-subtitles?${qs.toString()}`);
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;
        const nextTracks: LiveSubtitleTrack[] = Array.isArray(data.tracks) ? data.tracks : [];
        setTracks(nextTracks);
        if (nextTracks.length > 0) {
          const pId =
            (data.primaryTrackId && nextTracks.some((t) => t.id === data.primaryTrackId) && data.primaryTrackId) ||
            (source.primaryTrackId && nextTracks.some((t) => t.id === source.primaryTrackId) && source.primaryTrackId) ||
            nextTracks[0].id;
          setPrimaryTrackId(pId);
          const sId =
            (data.secondaryTrackId && nextTracks.some((t) => t.id === data.secondaryTrackId) && data.secondaryTrackId) ||
            (source.secondaryTrackId && nextTracks.some((t) => t.id === source.secondaryTrackId) && source.secondaryTrackId) ||
            (nextTracks.length > 1 ? nextTracks.find((t) => t.id !== pId)?.id || null : null);
          setSecondaryTrackId(sId);
        } else {
          setPrimaryTrackId(null);
          setSecondaryTrackId(null);
        }
      } catch {}
    };
    void loadSubs();
    return () => {
      cancelled = true;
    };
  }, [source?.id, source?.type, source?.bookId, authFetch]);

  const primaryCues = useMemo<LiveSubtitleCue[]>(() => {
    const t = tracks.find((tr) => tr.id === primaryTrackId) || tracks[0];
    return t?.cues || [];
  }, [tracks, primaryTrackId]);

  const secondaryCues = useMemo<LiveSubtitleCue[]>(() => {
    if (!secondaryTrackId || secondaryTrackId === primaryTrackId) return [];
    return tracks.find((tr) => tr.id === secondaryTrackId)?.cues || [];
  }, [tracks, secondaryTrackId, primaryTrackId]);

  const activeCueIndex = useMemo(() => {
    if (primaryCues.length === 0) return -1;
    if (pb.singleSentenceLock && pb.activeCueId) {
      const locked = primaryCues.findIndex((c) => c.id === pb.activeCueId);
      if (locked >= 0) return locked;
    }
    const idx = primaryCues.findIndex((c) => displayTime >= c.startTime - 0.05 && displayTime <= c.endTime + 0.15);
    if (idx >= 0) return idx;
    for (let i = primaryCues.length - 1; i >= 0; i--) {
      if (displayTime >= primaryCues[i].startTime) return i;
    }
    return -1;
  }, [primaryCues, displayTime, pb.singleSentenceLock, pb.activeCueId]);

  const activeCue = activeCueIndex >= 0 ? primaryCues[activeCueIndex] : null;
  const activeSecondaryCue = useMemo(() => {
    if (!activeCue || secondaryCues.length === 0) return null;
    const mid = (activeCue.startTime + activeCue.endTime) / 2;
    return (
      secondaryCues.find((c) => mid >= c.startTime - 0.25 && mid <= c.endTime + 0.25) ||
      secondaryCues.find((c) => Math.abs(c.startTime - activeCue.startTime) < 1.2) ||
      null
    );
  }, [activeCue, secondaryCues]);

  // Resolved stream URL for HTML5 media
  const resolvedHtmlMediaUrl = useMemo(() => {
    if (!source || source.type === "youtube") return "";
    if (source.type === "external_url" && source.useProxy) {
      return `/api/media/stream-proxy?url=${encodeURIComponent(source.url)}`;
    }
    return source.url;
  }, [source]);

  // Unified adapter getters & setters
  const getPlayerCurrentTime = useCallback((): number => {
    if (source?.type === "youtube") {
      try {
        if (ytReadyRef.current && ytPlayerRef.current?.getCurrentTime) {
          return Number(ytPlayerRef.current.getCurrentTime()) || 0;
        }
      } catch {}
      return computeExpectedTime();
    }
    const el = htmlMediaRef.current;
    return el ? el.currentTime || 0 : computeExpectedTime();
  }, [source?.type, computeExpectedTime]);

  const applySyncToPlayers = useCallback(
    (forceHardSeek = false) => {
      if (!source) return;
      const targetTime = computeExpectedTime();
      const baseRate = pb.playbackRate || 1;

      if (source.type === "youtube") {
        const player = ytPlayerRef.current;
        if (!ytReadyRef.current || !player) return;
        try {
          const cur = Number(player.getCurrentTime?.() || 0);
          const ytState = player.getPlayerState?.();
          const drift = Math.abs(targetTime - cur);
          let mutated = false;
          if (forceHardSeek || drift >= 1.6) {
            markApplyingRemote(850);
            player.seekTo?.(targetTime, true);
            mutated = true;
          }
          if (player.getPlaybackRate?.() !== baseRate) {
            if (!mutated) markApplyingRemote(450);
            player.setPlaybackRate?.(baseRate);
            mutated = true;
          }
          if (pb.isPlaying) {
            if (ytState !== 1 && ytState !== 3) {
              if (!mutated) markApplyingRemote(700);
              player.playVideo?.();
            }
          } else {
            if (ytState === 1 || ytState === 3) {
              if (!mutated) markApplyingRemote(600);
              player.pauseVideo?.();
            }
          }
        } catch {}
        return;
      }

      const el = htmlMediaRef.current;
      if (!el) return;

      const cur = el.currentTime || 0;
      const delta = targetTime - cur; // positive = client is behind master
      const absDelta = Math.abs(delta);
      let mutated = false;

      if (forceHardSeek || absDelta >= 1.4) {
        if (forceHardSeek || absDelta >= 0.25) {
          markApplyingRemote(500);
          mutated = true;
          try {
            el.currentTime = Math.max(0, targetTime);
          } catch {}
        }
        isNudgingRateRef.current = false;
        if (el.playbackRate !== baseRate) el.playbackRate = baseRate;
      } else if (pb.isPlaying && (absDelta >= 0.35 || (isNudgingRateRef.current && absDelta > 0.12))) {
        // Gentle rubber-band drift correction with hysteresis (no pitch wobble)
        isNudgingRateRef.current = true;
        const nudge = delta > 0 ? 1.03 : 0.97;
        const nextRate = Number((baseRate * nudge).toFixed(3));
        if (Math.abs(el.playbackRate - nextRate) > 0.005) {
          el.playbackRate = nextRate;
        }
      } else {
        isNudgingRateRef.current = false;
        if (Math.abs(el.playbackRate - baseRate) > 0.005) {
          el.playbackRate = baseRate;
        }
      }

      if (pb.isPlaying) {
        if (el.paused) {
          if (!mutated) markApplyingRemote(450);
          el.play()
            .then(() => setAutoplayBlocked(false))
            .catch(() => setAutoplayBlocked(true));
        }
      } else {
        if (!el.paused) {
          if (!mutated) markApplyingRemote(400);
          el.pause();
        }
      }
    },
    [source, pb.isPlaying, pb.playbackRate, computeExpectedTime, markApplyingRemote]
  );
  applySyncToPlayersRef.current = applySyncToPlayers;

  // Apply incoming room playback changes immediately
  useEffect(() => {
    const sourceChanged = lastMediaIdRef.current !== (source?.id || null);
    const seqChanged = lastAppliedSeqRef.current !== pb.seq;
    if (sourceChanged) {
      lastMediaIdRef.current = source?.id || null;
      pendingSeekTargetRef.current = null;
      isNudgingRateRef.current = false;
      lastDisplayTimeRef.current = pb.mediaTime || 0;
      setDisplayTime(pb.mediaTime || 0);
      setDuration(0);
      setAutoplayBlocked(false);
    }
    if (seqChanged || sourceChanged) {
      lastAppliedSeqRef.current = pb.seq;
      pendingSeekTargetRef.current = null;
      applySyncToPlayers(true);
    }
  }, [pb.seq, source?.id, pb.mediaTime, applySyncToPlayers]);

  // Smooth local UI clock (180ms) decoupled from periodic drift check (650ms)
  useEffect(() => {
    if (!source) return;
    const id = setInterval(() => {
      if (isSeeking) return;
      const now = Date.now();
      const pending = pendingSeekTargetRef.current;
      if (pending && now < pending.expiresAt) {
        // Keep slider locked to optimistic seek target until server confirms
        return;
      }
      pendingSeekTargetRef.current = null;

      const cur = getPlayerCurrentTime();
      if (Math.abs(cur - lastDisplayTimeRef.current) >= 0.08) {
        lastDisplayTimeRef.current = cur;
        setDisplayTime(cur);
      }

      if (source.type === "youtube" && ytReadyRef.current && ytPlayerRef.current?.getDuration) {
        const d = Number(ytPlayerRef.current.getDuration()) || 0;
        if (d > 0 && Math.abs(d - duration) > 0.5) setDuration(d);
      }

      // Enforce single-sentence lock or sentence/AB looping on local player
      if (pb.isPlaying && source.type !== "youtube" && htmlMediaRef.current) {
        const el = htmlMediaRef.current;
        if (pb.singleSentenceLock && typeof pb.loopEnd === "number" && cur >= pb.loopEnd - 0.04) {
          if (pb.loopMode === "sentence" && typeof pb.loopStart === "number") {
            markApplyingRemote(400);
            el.currentTime = pb.loopStart;
            return;
          }
          if (canControl) {
            onSendEvent({ type: "playback:pause", mediaTime: pb.loopEnd });
          } else {
            markApplyingRemote(400);
            el.pause();
          }
          return;
        }
        if (
          pb.loopMode === "ab" &&
          typeof pb.loopStart === "number" &&
          typeof pb.loopEnd === "number" &&
          pb.loopEnd > pb.loopStart + 0.2 &&
          cur >= pb.loopEnd - 0.04
        ) {
          markApplyingRemote(400);
          el.currentTime = pb.loopStart;
          return;
        }
      }

      // Lower-frequency drift check so playback stays silky smooth with zero jitter
      if (pb.isPlaying && now - lastDriftCheckRef.current >= 650) {
        lastDriftCheckRef.current = now;
        applySyncToPlayers(false);
      }
    }, 180);
    return () => clearInterval(id);
  }, [source, pb.isPlaying, pb.singleSentenceLock, pb.loopMode, pb.loopStart, pb.loopEnd, isSeeking, canControl, duration, getPlayerCurrentTime, applySyncToPlayers, markApplyingRemote, onSendEvent]);

  // Mount & manage YouTube IFrame Player
  useEffect(() => {
    if (source?.type !== "youtube" || !source.youtubeId) {
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy?.();
        } catch {}
        ytPlayerRef.current = null;
        ytReadyRef.current = false;
      }
      return;
    }

    let cancelled = false;
    const videoId = source.youtubeId;

    const init = async () => {
      try {
        const YT = await loadYouTubeIframeAPI();
        if (cancelled || !ytMountRef.current) return;

        if (ytPlayerRef.current && ytReadyRef.current) {
          markApplyingRemote(1400);
          ytPlayerRef.current.loadVideoById({ videoId, startSeconds: computeExpectedTime() });
          if (!pbIsPlayingRef.current) {
            setTimeout(() => ytPlayerRef.current?.pauseVideo?.(), 300);
          }
          return;
        }

        ytMountRef.current.innerHTML = "";
        const container = document.createElement("div");
        ytMountRef.current.appendChild(container);

        ytPlayerRef.current = new YT.Player(container, {
          videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            autoplay: pbIsPlayingRef.current ? 1 : 0,
            controls: 0,
            fs: 0,
            iv_load_policy: 3,
            disablekb: 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            enablejsapi: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev: any) => {
              if (cancelled) return;
              ytReadyRef.current = true;
              if (localMutedRef.current) ev.target.mute?.();
              else ev.target.setVolume?.(Math.round(localVolumeRef.current * 100));
              const d = Number(ev.target.getDuration?.() || 0);
              if (d > 0) setDuration(d);
              applySyncToPlayersRef.current(true);
            },
            onStateChange: (ev: any) => {
              if (cancelled || isApplyingRemoteRef.current || !canControlRef.current) return;
              const state = ev.data;
              const cur = Number(ev.target.getCurrentTime?.() || 0);
              if (state === 1 && !pbIsPlayingRef.current) {
                onSendEventRef.current({ type: "playback:play", mediaTime: cur });
              } else if (state === 2 && pbIsPlayingRef.current) {
                onSendEventRef.current({ type: "playback:pause", mediaTime: cur });
              }
            },
          },
        });
      } catch (err) {
        console.warn("[Live YouTube] Init error:", err);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, [source?.type, source?.youtubeId]);

  // Apply local volume/mute to HTML5 & YouTube players
  useEffect(() => {
    const el = htmlMediaRef.current;
    if (el) {
      el.volume = localVolume;
      el.muted = localMuted;
    }
    if (ytReadyRef.current && ytPlayerRef.current) {
      try {
        if (localMuted) ytPlayerRef.current.mute?.();
        else {
          ytPlayerRef.current.unMute?.();
          ytPlayerRef.current.setVolume?.(Math.round(localVolume * 100));
        }
      } catch {}
    }
  }, [localVolume, localMuted, source?.id]);

  // Auto-scroll chat instantly on initial join, smoothly on new messages
  useEffect(() => {
    if (sideTab !== "chat") return;
    if (!hasScrolledChatRef.current) {
      chatEndRef.current?.scrollIntoView({ behavior: "auto" });
      hasScrolledChatRef.current = true;
    } else {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [room.messages.length, sideTab]);

  useEffect(() => {
    if (sideTab === "cues" && activeCueRef.current) {
      activeCueRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [activeCueIndex, sideTab]);

  // Fullscreen listener (supports Safari webkit prefix too)
  useEffect(() => {
    const onFs = () => {
      const active = Boolean(
        document.fullscreenElement || (document as any).webkitFullscreenElement
      );
      setIsFullscreen(active);
      if (!active) {
        setShowFsChatDrawer(false);
        setShowFsControls(true);
      }
    };
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("webkitfullscreenchange", onFs as EventListener);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("webkitfullscreenchange", onFs as EventListener);
    };
  }, []);

  const wakeFsControls = useCallback(() => {
    setShowFsControls(true);
    if (fsControlsTimerRef.current) clearTimeout(fsControlsTimerRef.current);
    if (isFullscreenActive && pbIsPlayingRef.current && !isSeeking && !showFsChatDrawer) {
      fsControlsTimerRef.current = setTimeout(() => {
        setShowFsControls(false);
      }, 3000);
    }
  }, [isFullscreenActive, isSeeking, showFsChatDrawer]);

  useEffect(() => {
    if (!isFullscreenActive || !pb.isPlaying || isSeeking || showFsChatDrawer) {
      setShowFsControls(true);
      if (fsControlsTimerRef.current) clearTimeout(fsControlsTimerRef.current);
      return;
    }
    wakeFsControls();
  }, [isFullscreenActive, pb.isPlaying, isSeeking, showFsChatDrawer, wakeFsControls]);

  const toggleFullscreen = useCallback(async () => {
    const el = stageContainerRef.current as any;
    const fsActive = Boolean(
      document.fullscreenElement || (document as any).webkitFullscreenElement
    );

    if (fsActive) {
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if ((document as any).webkitExitFullscreen) await (document as any).webkitExitFullscreen();
      } catch {}
      setIsPseudoFullscreen(false);
      setShowFsChatDrawer(false);
      return;
    }

    if (isPseudoFullscreen) {
      setIsPseudoFullscreen(false);
      setShowFsChatDrawer(false);
      setShowFsControls(true);
      return;
    }

    if (el) {
      try {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
          setShowFsControls(true);
          return;
        }
        if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
          setShowFsControls(true);
          return;
        }
      } catch {
        // Browser or iframe blocked native fullscreen — fall back smoothly to CSS theater fullscreen
      }
    }
    setIsPseudoFullscreen(true);
    setShowFsControls(true);
  }, [isPseudoFullscreen]);

  // Keep fresh refs for keyboard shortcuts
  const actionRefs = useRef({
    togglePlay: () => {},
    seekRel: (_d: number) => {},
    prevCue: () => {},
    nextCue: () => {},
    repeatCue: () => {},
    toggleFs: () => {},
  });

  // Global normal-video keyboard shortcuts (Space/K, Arrows, Shift+Arrows, R, F, M, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      if (isSourcePickerOpen || isInviteOpen) return;

      if (e.key === "Escape") {
        if (showFsChatDrawer) {
          setShowFsChatDrawer(false);
          return;
        }
        if (isPseudoFullscreen) {
          setIsPseudoFullscreen(false);
          setShowFsControls(true);
        }
        return;
      }

      if (e.key === " " || e.key === "k" || e.key === "K") {
        e.preventDefault();
        actionRefs.current.togglePlay();
        wakeFsControls();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (e.shiftKey) actionRefs.current.nextCue();
        else actionRefs.current.seekRel(10);
        wakeFsControls();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (e.shiftKey) actionRefs.current.prevCue();
        else actionRefs.current.seekRel(-10);
        wakeFsControls();
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        actionRefs.current.repeatCue();
        wakeFsControls();
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        actionRefs.current.toggleFs();
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        setLocalMuted((m) => !m);
        wakeFsControls();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isSourcePickerOpen, isInviteOpen, showFsChatDrawer, isPseudoFullscreen, wakeFsControls]);

  // Load real app users for inviting
  useEffect(() => {
    if (!isInviteOpen) return;
    let active = true;
    const load = async () => {
      setLoadingRecipients(true);
      setInviteFeedback(null);
      try {
        const res = await authFetch("/api/users/recipients");
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data.users)) {
          setRecipients(data.users);
        }
      } finally {
        if (active) setLoadingRecipients(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [isInviteOpen, authFetch]);

  const filteredRecipients = useMemo(() => {
    const q = inviteSearch.trim().toLowerCase();
    return recipients.filter((u) => {
      if (u.id === room.ownerId) return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q);
    });
  }, [recipients, inviteSearch, room.ownerId]);

  // Synced transport actions
  const handleTogglePlay = () => {
    if (!canControl || !source) return;
    const cur = getPlayerCurrentTime();
    if (pb.isPlaying) {
      onSendEvent({ type: "playback:pause", mediaTime: cur });
    } else {
      onSendEvent({ type: "playback:play", mediaTime: cur });
    }
  };

  const applyOptimisticLocalSeek = (target: number) => {
    pendingSeekTargetRef.current = { time: target, expiresAt: Date.now() + 900 };
    lastDisplayTimeRef.current = target;
    setDisplayTime(target);
    if (source?.type === "youtube" && ytReadyRef.current && ytPlayerRef.current) {
      markApplyingRemote(700);
      try {
        ytPlayerRef.current.seekTo?.(target, true);
      } catch {}
    } else if (htmlMediaRef.current) {
      markApplyingRemote(450);
      try {
        htmlMediaRef.current.currentTime = target;
      } catch {}
    }
  };

  const handleSeekRelative = (deltaSec: number) => {
    if (!canControl || !source) return;
    const target = Math.max(0, Math.min(duration || 99999, getPlayerCurrentTime() + deltaSec));
    applyOptimisticLocalSeek(target);
    onSendEvent({ type: "playback:seek", mediaTime: target, isPlaying: pb.isPlaying });
  };

  const handleScrubCommit = (value: number) => {
    setIsSeeking(false);
    if (!canControl || !source) return;
    applyOptimisticLocalSeek(value);
    onSendEvent({ type: "playback:seek", mediaTime: value, isPlaying: pb.isPlaying });
  };

  const handleJumpToCue = (cue: LiveSubtitleCue, direction: "prev" | "next" | "jump") => {
    if (!canControl || !source) return;
    applyOptimisticLocalSeek(cue.startTime);
    onSendEvent({
      type: "playback:cue_jump",
      cueId: cue.id,
      mediaTime: cue.startTime,
      direction,
      isPlaying: true,
      singleSentenceLock: pb.loopMode === "sentence",
      loopStart: cue.startTime,
      loopEnd: cue.endTime,
    });
  };

  const handlePrevSentence = () => {
    if (primaryCues.length === 0) return;
    const targetIdx = activeCueIndex > 0 ? activeCueIndex - 1 : 0;
    handleJumpToCue(primaryCues[targetIdx], "prev");
  };

  const handleNextSentence = () => {
    if (primaryCues.length === 0) return;
    const targetIdx = activeCueIndex + 1 < primaryCues.length ? activeCueIndex + 1 : primaryCues.length - 1;
    handleJumpToCue(primaryCues[targetIdx], "next");
  };

  const handleRepeatSentence = () => {
    if (!canControl || !source) return;
    if (activeCue) {
      onSendEvent({
        type: "playback:cue_repeat",
        cueId: activeCue.id,
        startTime: activeCue.startTime,
        endTime: activeCue.endTime,
      });
    } else {
      handleSeekRelative(-5);
    }
  };

  const handleCycleLoop = () => {
    if (!canControl || !source) return;
    const next: LiveLoopMode =
      pb.loopMode === "off"
        ? activeCue
          ? "sentence"
          : "ab"
        : pb.loopMode === "sentence"
        ? "ab"
        : "off";
    if (next === "sentence" && activeCue) {
      onSendEvent({
        type: "playback:loop_set",
        loopMode: "sentence",
        loopStart: activeCue.startTime,
        loopEnd: activeCue.endTime,
      });
    } else if (next === "ab") {
      const start = Math.max(0, getPlayerCurrentTime());
      const end = Math.min(duration || start + 10, start + 10);
      onSendEvent({ type: "playback:loop_set", loopMode: "ab", loopStart: start, loopEnd: end });
    } else {
      onSendEvent({ type: "playback:loop_set", loopMode: "off", loopStart: null, loopEnd: null });
    }
  };

  const handleSetABPoint = (point: "a" | "b") => {
    if (!canControl || !source) return;
    const cur = getPlayerCurrentTime();
    if (point === "a") {
      onSendEvent({
        type: "playback:loop_set",
        loopMode: "ab",
        loopStart: cur,
        loopEnd: typeof pb.loopEnd === "number" && pb.loopEnd > cur + 0.5 ? pb.loopEnd : cur + 8,
      });
    } else {
      const start = typeof pb.loopStart === "number" && pb.loopStart < cur - 0.5 ? pb.loopStart : Math.max(0, cur - 8);
      onSendEvent({ type: "playback:loop_set", loopMode: "ab", loopStart: start, loopEnd: cur });
    }
  };

  const handleRateChange = (rate: number) => {
    if (!canControl) return;
    onSendEvent({ type: "playback:rate", playbackRate: rate });
  };

  const handleSendChat = () => {
    const text = chatInput.trim();
    if (!text) return;
    onSendEvent({
      type: "chat:send",
      content: text,
      clientMessageId: `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      replyToId: replyTo?.id || null,
      replyToPreview: replyTo ? `${replyTo.senderName}: ${replyTo.content.slice(0, 60)}` : null,
    });
    setChatInput("");
    setReplyTo(null);
    typingSentRef.current = false;
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
  };

  const handleChatInputChange = (val: string) => {
    setChatInput(val);
    if (!typingSentRef.current && val.trim()) {
      typingSentRef.current = true;
      onSendEvent({ type: "chat:typing", isTyping: true });
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      typingSentRef.current = false;
      onSendEvent({ type: "chat:typing", isTyping: false });
    }, 1800);
  };

  const handleCopyCode = () => {
    navigator.clipboard?.writeText(room.id).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  // Update keyboard shortcut refs with freshest handlers
  actionRefs.current = {
    togglePlay: handleTogglePlay,
    seekRel: handleSeekRelative,
    prevCue: handlePrevSentence,
    nextCue: handleNextSentence,
    repeatCue: handleRepeatSentence,
    toggleFs: () => {
      void toggleFullscreen();
    },
  };

  const handleStageSurfaceClick = () => {
    if (isFullscreenActive && !showFsControls) {
      wakeFsControls();
      return;
    }
    if (clickStageTimerRef.current) clearTimeout(clickStageTimerRef.current);
    clickStageTimerRef.current = setTimeout(() => {
      handleTogglePlay();
      wakeFsControls();
    }, 210);
  };

  const handleStageDoubleClick = () => {
    if (clickStageTimerRef.current) {
      clearTimeout(clickStageTimerRef.current);
      clickStageTimerRef.current = null;
    }
    void toggleFullscreen();
  };

  const myMember = room.members.find((m) => m.userId === currentUser?.id);
  const amMuted = Boolean(myMember?.muted && !isOwner);
  const connectedCount = room.members.filter((m) => m.connected).length;

  return (
    <div
      className="flex-1 h-full flex flex-col bg-[#0A0B0E] text-slate-100 overflow-hidden select-none"
      dir="rtl"
    >
      {/* Top Room Header Bar */}
      <header className="h-14 shrink-0 px-3 sm:px-5 border-b border-white/[0.08] bg-[#0F1116] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onLeaveRoom}
            className="h-9 px-2.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors flex items-center gap-1.5 text-xs font-semibold shrink-0 cursor-pointer"
            title="العودة للردهة"
          >
            <LogOut className="w-4 h-4 rotate-180" />
            <span className="hidden sm:inline">خروج</span>
          </button>

          <div className="w-px h-5 bg-white/[0.1] shrink-0" />

          <div className="min-w-0">
            <h1 className="text-sm font-bold text-white truncate">{room.title}</h1>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 tabular-nums whitespace-nowrap">
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 font-mono text-slate-300 hover:text-[#A78BFA] cursor-pointer"
                dir="ltr"
                title="نسخ رمز الغرفة"
              >
                {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                <span>{room.id}</span>
              </button>
              <span aria-hidden="true">·</span>
              <span>{connectedCount} متصل</span>
              <span aria-hidden="true">·</span>
              <span>{getRoleLabelAr(room.myRole)}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {canControl && (
            <button
              type="button"
              onClick={() => setIsSourcePickerOpen(true)}
              className="h-9 px-3 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{source ? "تغيير المقطع" : "اختيار مقطع"}</span>
              <span className="sm:hidden">مقطع</span>
            </button>
          )}

          {isOwner && (
            <button
              type="button"
              onClick={() => setIsInviteOpen(true)}
              className="h-9 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-slate-100 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="دعوة مستخدم ومنح صلاحية فتح الغرفة"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="hidden md:inline">دعوة</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onSendEvent({ type: "playback:resync_request" })}
            className="h-9 w-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            title={`إعادة مزامنة الآن (${rttMs}ms)`}
          >
            <RefreshCw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsSidePanelOpen((v) => !v)}
            className="hidden lg:flex h-9 w-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white items-center justify-center transition-colors shrink-0 cursor-pointer"
            title={isSidePanelOpen ? "إخفاء اللوحة الجانبية" : "إظهار اللوحة الجانبية"}
          >
            {isSidePanelOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Split Body (This exact node enters true Fullscreen so video is 100% edge-to-edge AND the optional Chat drawer stays visible in native fullscreen too!) */}
      <div
        ref={stageContainerRef}
        onMouseMove={() => {
          if (isFullscreenActive) wakeFsControls();
        }}
        onTouchStart={() => {
          if (isFullscreenActive && !showFsControls) wakeFsControls();
        }}
        className={
          isFullscreenActive
            ? `${
                isPseudoFullscreen ? "fixed inset-0 z-[200]" : "relative"
              } w-screen h-screen bg-black overflow-hidden`
            : "flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden"
        }
        dir="rtl"
      >
        {/* Stage + Transport Column */}
        <div
          className={
            isFullscreenActive
              ? `absolute inset-0 bg-black overflow-hidden flex flex-col ${
                  !showFsControls ? "cursor-none" : ""
                }`
              : "flex flex-col min-w-0 lg:flex-1 bg-[#0A0B0E]"
          }
          dir="rtl"
        >
          {/* Video / Audio Stage */}
          <div
            className={
              isFullscreenActive
                ? "absolute inset-0 bg-black flex items-center justify-center overflow-hidden"
                : "relative w-full aspect-video lg:aspect-auto lg:flex-1 bg-black flex items-center justify-center overflow-hidden"
            }
          >
            {!source ? (
              <div className="flex flex-col items-center justify-center text-center px-6 py-10 gap-3">
                <div className="w-16 h-16 rounded-2xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-[#A78BFA]">
                  <Film className="w-7 h-7" />
                </div>
                <h2 className="text-base sm:text-lg font-bold text-white">الغرفة جاهزة — اختر مقطعاً لبدء المشاهدة</h2>
                <p className="text-xs text-slate-400 max-w-sm leading-relaxed">
                  يمكنك اختيار فيديو أو صوت من مشغل الوسائط، أو فصل من الكتب الصوتية، أو رابط يوتيوب، أو أي رابط مباشر من الإنترنت.
                </p>
                {canControl && (
                  <button
                    type="button"
                    onClick={() => setIsSourcePickerOpen(true)}
                    className="mt-1 h-10 px-5 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>اختيار مقطع الآن</span>
                  </button>
                )}
              </div>
            ) : source.type === "youtube" ? (
              <div className="relative w-full h-full">
                <div
                  ref={ytMountRef}
                  className="w-full h-full [&_iframe]:w-full [&_iframe]:h-full [&_iframe]:block"
                />
                {/* Click to play/pause (or wake controls in fullscreen) + Double-click to toggle fullscreen */}
                <div
                  onClick={handleStageSurfaceClick}
                  onDoubleClick={handleStageDoubleClick}
                  className="absolute inset-0 z-10 cursor-pointer"
                  aria-hidden="true"
                />
              </div>
            ) : source.mediaKind === "audio" ? (
              <div className="relative w-full h-full flex flex-col items-center justify-center p-6 overflow-hidden">
                {source.thumbnailUrl && (
                  <img
                    src={source.thumbnailUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-25 pointer-events-none"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/70 pointer-events-none" />
                <audio
                  ref={htmlMediaRef as React.RefObject<HTMLAudioElement>}
                  src={resolvedHtmlMediaUrl}
                  preload="auto"
                  onLoadedMetadata={(e) => {
                    const d = e.currentTarget.duration;
                    if (Number.isFinite(d) && d > 0) setDuration(d);
                    applySyncToPlayers(true);
                  }}
                  onPlay={() => {
                    setAutoplayBlocked(false);
                    if (!isApplyingRemoteRef.current && canControl && !pb.isPlaying) {
                      onSendEvent({ type: "playback:play", mediaTime: htmlMediaRef.current?.currentTime || 0 });
                    }
                  }}
                  onPause={() => {
                    if (!isApplyingRemoteRef.current && canControl && pb.isPlaying) {
                      onSendEvent({ type: "playback:pause", mediaTime: htmlMediaRef.current?.currentTime || 0 });
                    }
                  }}
                  className="hidden"
                />
                <div className="relative z-10 flex flex-col items-center gap-4 max-w-xl text-center">
                  <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-2xl overflow-hidden border border-white/[0.14] bg-[#161822] shadow-2xl flex items-center justify-center">
                    {source.thumbnailUrl ? (
                      <img src={source.thumbnailUrl} alt={source.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      <Headphones className="w-12 h-12 text-[#8B5CF6]" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <h2 className="text-base sm:text-lg font-bold text-white" dir="auto">{source.title}</h2>
                    <div className="text-xs text-slate-400">
                      <span>{getSourceLabelAr(source.type)}</span>
                      {source.bookTitle && (
                        <>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{source.bookTitle}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <video
                ref={htmlMediaRef as React.RefObject<HTMLVideoElement>}
                src={resolvedHtmlMediaUrl}
                playsInline
                preload="auto"
                onClick={handleStageSurfaceClick}
                onDoubleClick={handleStageDoubleClick}
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) setDuration(d);
                  applySyncToPlayers(true);
                }}
                onPlay={() => {
                  setAutoplayBlocked(false);
                  if (!isApplyingRemoteRef.current && canControl && !pb.isPlaying) {
                    onSendEvent({ type: "playback:play", mediaTime: htmlMediaRef.current?.currentTime || 0 });
                  }
                }}
                onPause={() => {
                  if (!isApplyingRemoteRef.current && canControl && pb.isPlaying) {
                    onSendEvent({ type: "playback:pause", mediaTime: htmlMediaRef.current?.currentTime || 0 });
                  }
                }}
                className="w-full h-full object-contain bg-black cursor-pointer"
              />
            )}

            {/* Fullscreen Center Quick Play / Seek Controls (ideal for YouTube & mobile touch!) */}
            {isFullscreenActive && source && canControl && (
              <div
                className={`absolute inset-0 z-20 flex items-center justify-center gap-6 sm:gap-10 pointer-events-none transition-opacity duration-200 ${
                  showFsControls ? "opacity-100" : "opacity-0"
                }`}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSeekRelative(10);
                    wakeFsControls();
                  }}
                  className="pointer-events-auto h-12 w-12 sm:h-14 sm:w-14 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 backdrop-blur-sm text-white text-xs font-mono font-bold flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                  title="تقديم 10 ثوانٍ"
                >
                  +10s
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTogglePlay();
                    wakeFsControls();
                  }}
                  className="pointer-events-auto h-16 w-16 sm:h-[72px] sm:w-[72px] rounded-full bg-[#7C3AED]/90 hover:bg-[#7C3AED] text-white shadow-2xl flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                  title={pb.isPlaying ? "إيقاف مؤقت" : "تشغيل"}
                >
                  {pb.isPlaying ? (
                    <Pause className="w-7 h-7 sm:w-8 sm:h-8 fill-current" />
                  ) : (
                    <Play className="w-7 h-7 sm:w-8 sm:h-8 fill-current mr-[-2px]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSeekRelative(-10);
                    wakeFsControls();
                  }}
                  className="pointer-events-auto h-12 w-12 sm:h-14 sm:w-14 rounded-full bg-black/55 hover:bg-black/75 border border-white/15 backdrop-blur-sm text-white text-xs font-mono font-bold flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                  title="رجوع 10 ثوانٍ"
                >
                  -10s
                </button>
              </div>
            )}

            {/* Live Synced Subtitles Overlay */}
            {source && showSubtitlesOnVideo && activeCue && (
              <div
                className={`absolute inset-x-4 z-20 flex flex-col items-center gap-1.5 pointer-events-none text-center transition-[bottom] duration-200 ${
                  isFullscreenActive
                    ? showFsControls
                      ? "bottom-28 sm:bottom-32"
                      : "bottom-6 sm:bottom-8"
                    : "bottom-4 sm:bottom-6"
                }`}
              >
                <div
                  dir="auto"
                  className="max-w-[92%] px-3.5 py-1.5 rounded-lg bg-black/75 backdrop-blur-sm text-white text-sm sm:text-lg font-bold leading-snug shadow-lg"
                >
                  {activeCue.characterName && (
                    <span className="text-[#C4B5FD] ml-1.5 text-xs sm:text-sm font-semibold">
                      {activeCue.characterName}:
                    </span>
                  )}
                  <span>{activeCue.text}</span>
                </div>
                {activeSecondaryCue && (
                  <div
                    dir="auto"
                    className="max-w-[88%] px-3 py-1 rounded-md bg-black/65 text-slate-200 text-xs sm:text-sm font-medium leading-snug"
                  >
                    {activeSecondaryCue.text}
                  </div>
                )}
              </div>
            )}

            {/* Floating Reactions Overlay */}
            <div className="absolute bottom-14 left-4 z-20 flex flex-col gap-1 pointer-events-none">
              {reactions.slice(-5).map((rx) => (
                <div
                  key={rx.id}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-sm text-white text-xs animate-in fade-in slide-in-from-bottom-2 duration-200"
                >
                  <span className="text-base leading-none">{rx.emoji}</span>
                  <span className="text-[11px] text-slate-200">{rx.senderName}</span>
                </div>
              ))}
            </div>

            {/* Transient Last Action Notice */}
            {showLastAction && pb.lastAction && (
              <div className="absolute top-3 right-3 z-20 px-3 py-1.5 rounded-lg bg-black/70 backdrop-blur-md border border-white/[0.1] text-xs text-slate-100 pointer-events-none">
                <span className="font-bold text-[#C4B5FD]">{pb.lastAction.actorName}</span>
                <span className="mx-1.5 text-slate-400">·</span>
                <span>{pb.lastAction.label}</span>
              </div>
            )}

            {/* Source indicator / Fullscreen top bar */}
            {isFullscreenActive ? (
              <div
                className={`absolute top-0 inset-x-0 z-30 px-4 sm:px-6 pt-3 pb-8 bg-gradient-to-b from-black/80 via-black/35 to-transparent flex items-center justify-between gap-3 transition-opacity duration-200 ${
                  showFsControls ? "opacity-100" : "opacity-0 pointer-events-none"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 text-white">
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="h-9 px-3 rounded-xl bg-black/50 hover:bg-white/15 border border-white/15 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                    title="الخروج من ملء الشاشة"
                  >
                    <Minimize2 className="w-4 h-4" />
                    <span className="hidden sm:inline">خروج من ملء الشاشة</span>
                  </button>
                  {source && (
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold truncate" dir="auto">{source.title}</div>
                      <div className="text-[11px] text-slate-300/90 flex items-center gap-1.5">
                        <span>{getSourceLabelAr(source.type)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{connectedCount} متصل</span>
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowFsChatDrawer((v) => !v)}
                  className={`h-9 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                    showFsChatDrawer
                      ? "bg-[#7C3AED] border-[#7C3AED] text-white"
                      : "bg-black/50 hover:bg-white/15 border-white/15 text-white"
                  }`}
                  title="إظهار / إخفاء الدردشة فوق الشاشة"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span className="hidden sm:inline">الدردشة</span>
                </button>
              </div>
            ) : (
              source && (
                <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-lg bg-black/60 backdrop-blur-sm text-[11px] text-slate-200 pointer-events-none flex items-center gap-1.5 max-w-[55%]">
                  <span className="shrink-0 text-[#C4B5FD] font-semibold">{getSourceLabelAr(source.type)}</span>
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span className="truncate" dir="auto">{source.title}</span>
                </div>
              )
            )}

            {/* Autoplay Blocked Unlock Overlay */}
            {autoplayBlocked && pb.isPlaying && source && (
              <div className="absolute inset-0 z-30 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
                <button
                  type="button"
                  onClick={() => {
                    setAutoplayBlocked(false);
                    applySyncToPlayers(true);
                  }}
                  className="px-5 py-3 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-sm font-bold shadow-xl flex items-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>اضغط لتفعيل الصوت والمزامنة</span>
                </button>
              </div>
            )}
          </div>

          {/* Synced Transport Control Bar (docked below stage normally, auto-hiding cinema overlay in fullscreen) */}
          <div
            onMouseEnter={() => {
              if (isFullscreenActive && fsControlsTimerRef.current) {
                clearTimeout(fsControlsTimerRef.current);
              }
            }}
            onMouseLeave={() => {
              if (isFullscreenActive) wakeFsControls();
            }}
            className={
              isFullscreenActive
                ? `absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/75 to-transparent pt-12 pb-[max(1rem,env(safe-area-inset-bottom))] px-3 sm:px-6 space-y-2.5 transition-opacity duration-200 ${
                    showFsControls ? "opacity-100" : "opacity-0 pointer-events-none"
                  }`
                : "shrink-0 bg-[#12141A] border-t border-white/[0.08] px-3 sm:px-4 py-2.5 space-y-2"
            }
          >
            {/* Timeline Scrub Bar */}
            <div className="flex items-center gap-2.5" dir="ltr">
              <span className="text-[11px] font-mono tabular-nums text-slate-300 w-12 text-right shrink-0">
                {formatLiveTime(displayTime)}
              </span>
              <div className="relative flex-1 flex items-center">
                {pb.loopMode === "ab" &&
                  duration > 0 &&
                  typeof pb.loopStart === "number" &&
                  typeof pb.loopEnd === "number" && (
                    <div
                      className="absolute h-1.5 rounded-full bg-[#7C3AED]/50 pointer-events-none"
                      style={{
                        left: `${Math.min(100, (pb.loopStart / duration) * 100)}%`,
                        width: `${Math.max(0, Math.min(100, ((pb.loopEnd - pb.loopStart) / duration) * 100))}%`,
                      }}
                    />
                  )}
                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={0.1}
                  value={Math.min(displayTime, duration > 0 ? duration : 100)}
                  disabled={!canControl || !source}
                  onMouseDown={() => setIsSeeking(true)}
                  onTouchStart={() => setIsSeeking(true)}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    lastDisplayTimeRef.current = v;
                    setDisplayTime(v);
                  }}
                  onMouseUp={(e) => handleScrubCommit(Number((e.target as HTMLInputElement).value))}
                  onTouchEnd={(e) => handleScrubCommit(Number((e.target as HTMLInputElement).value))}
                  onKeyUp={(e) => handleScrubCommit(Number((e.target as HTMLInputElement).value))}
                  onBlur={() => setIsSeeking(false)}
                  className="w-full h-1.5 accent-[#7C3AED] bg-white/[0.12] rounded-full cursor-pointer disabled:cursor-default disabled:opacity-60"
                />
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-400 w-12 shrink-0">
                {duration > 0 ? formatLiveTime(duration) : "--:--"}
              </span>
            </div>

            {/* Control Buttons Row */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              {/* Primary Synced Controls */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  disabled={!canControl || !source}
                  className="h-9 w-9 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-35 disabled:cursor-not-allowed text-white flex items-center justify-center transition-colors cursor-pointer"
                  title={pb.isPlaying ? "إيقاف مؤقت للجميع" : "تشغيل للجميع"}
                >
                  {pb.isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current" />}
                </button>

                <button
                  type="button"
                  onClick={() => handleSeekRelative(-10)}
                  disabled={!canControl || !source}
                  className="h-9 px-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:cursor-not-allowed text-[11px] font-mono font-bold transition-colors cursor-pointer"
                  title="رجوع 10 ثوانٍ للجميع"
                >
                  -10s
                </button>
                <button
                  type="button"
                  onClick={() => handleSeekRelative(10)}
                  disabled={!canControl || !source}
                  className="h-9 px-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:cursor-not-allowed text-[11px] font-mono font-bold transition-colors cursor-pointer"
                  title="تقديم 10 ثوانٍ للجميع"
                >
                  +10s
                </button>

                {primaryCues.length > 0 && (
                  <>
                    <div className="w-px h-5 bg-white/[0.1] mx-1" />
                    <button
                      type="button"
                      onClick={handlePrevSentence}
                      disabled={!canControl}
                      className="h-9 w-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer"
                      title="الجملة السابقة للجميع"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleRepeatSentence}
                      disabled={!canControl}
                      className="h-9 w-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer"
                      title="إعادة الجملة الحالية للجميع"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNextSentence}
                      disabled={!canControl}
                      className="h-9 w-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer"
                      title="الجملة التالية للجميع"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={handleCycleLoop}
                  disabled={!canControl || !source}
                  className={`h-9 px-2.5 rounded-lg flex items-center gap-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-35 ${
                    pb.loopMode !== "off"
                      ? "bg-[#7C3AED]/25 text-[#C4B5FD] border border-[#7C3AED]/50"
                      : "text-slate-300 hover:text-white hover:bg-white/[0.08]"
                  }`}
                  title="تبديل التكرار (إيقاف / تكرار الجملة / A-B)"
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {pb.loopMode === "sentence" ? "جملة" : pb.loopMode === "ab" ? "A-B" : "تكرار"}
                  </span>
                </button>

                {pb.loopMode === "ab" && canControl && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleSetABPoint("a")}
                      className="h-7 px-2 rounded-md bg-white/[0.08] hover:bg-white/[0.15] text-[10px] font-mono text-white cursor-pointer"
                      title="تحديد نقطة البداية A"
                    >
                      A
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetABPoint("b")}
                      className="h-7 px-2 rounded-md bg-white/[0.08] hover:bg-white/[0.15] text-[10px] font-mono text-white cursor-pointer"
                      title="تحديد نقطة النهاية B"
                    >
                      B
                    </button>
                  </div>
                )}
              </div>

              {/* Speed, Reactions, Local Volume, Fullscreen */}
              <div className="flex items-center gap-1.5">
                {!canControl && (
                  <span className="text-[11px] text-slate-400 px-2 hidden sm:inline">
                    وضع المشاهدة
                  </span>
                )}

                <select
                  value={pb.playbackRate}
                  disabled={!canControl || !source}
                  onChange={(e) => handleRateChange(Number(e.target.value))}
                  className="h-8 px-2 rounded-lg bg-[#1A1D26] border border-white/[0.08] text-[11px] font-mono text-slate-200 focus:outline-none cursor-pointer disabled:opacity-50"
                  title="سرعة التشغيل للجميع"
                >
                  {SPEED_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}x
                    </option>
                  ))}
                </select>

                {primaryCues.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowSubtitlesOnVideo((v) => !v)}
                    className={`h-8 w-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      showSubtitlesOnVideo ? "text-[#C4B5FD] bg-[#7C3AED]/20" : "text-slate-400 hover:text-white hover:bg-white/[0.08]"
                    }`}
                    title="إظهار / إخفاء الترجمة على الشاشة"
                  >
                    <Subtitles className="w-4 h-4" />
                  </button>
                )}

                {/* Local Volume */}
                <div className="hidden sm:flex items-center gap-1.5 px-1.5">
                  <button
                    type="button"
                    onClick={() => setLocalMuted((m) => !m)}
                    className="h-8 w-8 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                    title="كتم/تشغيل الصوت المحلي"
                  >
                    {localMuted || localVolume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={localMuted ? 0 : localVolume}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setLocalVolume(v);
                      if (v > 0 && localMuted) setLocalMuted(false);
                    }}
                    className="w-16 h-1 accent-slate-200 bg-white/[0.15] rounded-full cursor-pointer"
                    title="مستوى الصوت على جهازك فقط"
                  />
                </div>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="h-8 w-8 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                  title={isFullscreenActive ? "الخروج من ملء الشاشة (F)" : "ملء الشاشة (F)"}
                >
                  {isFullscreenActive ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Side Panel: docked normally, floating translucent drawer when toggled inside Fullscreen */}
        {(isFullscreenActive ? showFsChatDrawer : true) && (
          <aside
            className={
              isFullscreenActive
                ? "absolute top-16 bottom-28 left-3 w-[340px] max-w-[90vw] z-40 rounded-2xl bg-[#12141A]/95 backdrop-blur-md border border-white/[0.12] shadow-2xl flex flex-col overflow-hidden"
                : `flex-1 min-h-0 lg:flex-none lg:w-[360px] bg-[#12141A] border-t lg:border-t-0 lg:border-r border-white/[0.08] flex flex-col overflow-hidden ${
                    isSidePanelOpen ? "flex" : "lg:hidden flex"
                  }`
            }
          >
            {/* Panel Tabs */}
            <div className="px-2 pt-2 border-b border-white/[0.08] grid grid-cols-3 gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setSideTab("chat")}
                className={`h-10 rounded-t-xl text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  sideTab === "chat"
                    ? "text-white border-[#8B5CF6] bg-white/[0.04]"
                    : "text-slate-400 border-transparent hover:text-slate-200"
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>الدردشة</span>
              </button>
              <button
                type="button"
                onClick={() => setSideTab("cues")}
                className={`h-10 rounded-t-xl text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  sideTab === "cues"
                    ? "text-white border-[#8B5CF6] bg-white/[0.04]"
                    : "text-slate-400 border-transparent hover:text-slate-200"
                }`}
              >
                <Subtitles className="w-3.5 h-3.5" />
                <span>الجمل</span>
              </button>
              <button
                type="button"
                onClick={() => setSideTab("members")}
                className={`h-10 rounded-t-xl text-xs font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
                  sideTab === "members"
                    ? "text-white border-[#8B5CF6] bg-white/[0.04]"
                    : "text-slate-400 border-transparent hover:text-slate-200"
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span className="tabular-nums">الأعضاء ({room.members.length})</span>
              </button>
            </div>

            {/* Tab 1: Chat */}
            {sideTab === "chat" && (
              <div className="flex-1 min-h-0 flex flex-col">
                <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                  {room.messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 text-xs gap-2 py-8">
                      <MessageSquare className="w-6 h-6 text-slate-600" />
                      <span>ابدأ المحادثة مع الحاضرين داخل الغرفة</span>
                    </div>
                  ) : (
                    room.messages.map((m) => {
                      if (m.kind === "system") {
                        return (
                          <div key={m.id} className="text-center py-1">
                            <span className="text-[11px] text-slate-400">{m.content}</span>
                          </div>
                        );
                      }
                      const isMine = m.senderId === currentUser?.id;
                      return (
                        <div key={m.id} className={`flex flex-col ${isMine ? "items-start" : "items-end"}`}>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-0.5 px-1">
                            <span className={`font-semibold ${m.senderRole === "owner" ? "text-[#C4B5FD]" : "text-slate-300"}`}>
                              {m.senderName}
                            </span>
                            {m.senderRole === "owner" && <Crown className="w-3 h-3 text-[#A78BFA]" />}
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums text-[10px]">
                              {new Date(m.createdAt).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          </div>
                          <div
                            className={`group relative max-w-[88%] px-3 py-2 rounded-2xl text-xs leading-relaxed break-words ${
                              isMine
                                ? "bg-[#7C3AED] text-white rounded-tr-sm"
                                : "bg-[#1A1D26] text-slate-100 border border-white/[0.06] rounded-tl-sm"
                            }`}
                          >
                            {m.replyToPreview && (
                              <div className="text-[10px] opacity-75 mb-1 pb-1 border-b border-white/15 truncate">
                                رد على: {m.replyToPreview}
                              </div>
                            )}
                            <p dir="auto">{m.content}</p>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTo(m);
                                chatInputRef.current?.focus();
                              }}
                              className="opacity-65 sm:opacity-0 sm:group-hover:opacity-100 absolute -top-2 -left-2 w-6 h-6 rounded-full bg-[#242836] border border-white/[0.12] text-slate-300 hover:text-white flex items-center justify-center transition-opacity cursor-pointer"
                              title="رد"
                            >
                              <Reply className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Typing indicator */}
                {room.typingNames.filter((n) => n !== currentUser?.name).length > 0 && (
                  <div className="px-4 py-1 text-[11px] text-[#A78BFA]">
                    {room.typingNames.filter((n) => n !== currentUser?.name).join("، ")} يكتب الآن...
                  </div>
                )}

                {/* Quick Reactions Strip */}
                <div className="px-3 pt-1.5 flex items-center justify-between gap-1 border-t border-white/[0.05]">
                  {LIVE_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => onSendEvent({ type: "reaction:send", emoji })}
                      className="h-8 flex-1 rounded-lg hover:bg-white/[0.08] text-base flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
                      title={`إرسال ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                {/* Reply preview */}
                {replyTo && (
                  <div className="mx-3 mt-1 px-3 py-1.5 rounded-lg bg-white/[0.06] flex items-center justify-between gap-2 text-[11px] text-slate-300">
                    <span className="truncate">رد على {replyTo.senderName}: {replyTo.content}</span>
                    <button type="button" onClick={() => setReplyTo(null)} className="text-slate-400 hover:text-white cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Send Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendChat();
                  }}
                  className="p-3 flex items-center gap-2 shrink-0"
                >
                  <input
                    ref={chatInputRef}
                    type="text"
                    value={chatInput}
                    disabled={amMuted}
                    onChange={(e) => handleChatInputChange(e.target.value)}
                    placeholder={amMuted ? "تم كتمك من الكتابة في هذه الغرفة" : "اكتب رسالة..."}
                    className="flex-1 h-10 px-3.5 rounded-xl bg-[#0A0B0E] border border-white/[0.08] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#7C3AED] disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={amMuted || !chatInput.trim()}
                    className="h-10 w-10 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] disabled:opacity-35 text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                    aria-label="إرسال"
                  >
                    <Send className="w-4 h-4 rotate-180" />
                  </button>
                </form>
              </div>
            )}

            {/* Tab 2: Synced Subtitles / Cues */}
            {sideTab === "cues" && (
              <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                {tracks.length > 1 && (
                  <div className="p-2.5 border-b border-white/[0.06] flex items-center gap-2 shrink-0">
                    <select
                      value={primaryTrackId || ""}
                      onChange={(e) => setPrimaryTrackId(e.target.value || null)}
                      className="flex-1 h-8 px-2 rounded-lg bg-[#0A0B0E] border border-white/[0.08] text-[11px] text-slate-200 focus:outline-none"
                    >
                      {tracks.map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
                  {primaryCues.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 text-xs p-6 gap-2">
                      <Subtitles className="w-6 h-6 text-slate-600" />
                      <span>لا توجد ترجمة مرفقة لهذا المقطع.</span>
                      <span className="text-[11px] text-slate-600">يمكنك اختيار مقطع من مشغل الوسائط أو الكتب الصوتية لعرض الجمل المتزامنة.</span>
                    </div>
                  ) : (
                    primaryCues.map((cue, idx) => {
                      const active = idx === activeCueIndex;
                      return (
                        <button
                          key={cue.id}
                          ref={active ? activeCueRef : null}
                          type="button"
                          onClick={() => handleJumpToCue(cue, "jump")}
                          className={`w-full text-right px-3 py-2 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-2 ${
                            active
                              ? "bg-[#7C3AED]/18 border-[#7C3AED]/50 text-white"
                              : "bg-transparent border-transparent hover:bg-white/[0.05] text-slate-300"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs leading-relaxed" dir="auto">{cue.text}</p>
                            <span className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5 block" dir="ltr">
                              {formatLiveTime(cue.startTime)}
                            </span>
                          </div>
                          {active && canControl && (
                            <span
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRepeatSentence();
                              }}
                              className="p-1 rounded-md hover:bg-white/[0.12] text-[#C4B5FD]"
                              title="إعادة الجملة للجميع"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: Members, Roles & Admin Controls */}
            {sideTab === "members" && (
              <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
                {isOwner && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setIsInviteOpen(true)}
                      className="w-full h-10 rounded-xl bg-[#7C3AED] hover:bg-[#6D28D9] text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4" />
                      <span>إضافة / دعوة شخص للغرفة</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowRoomSettings((v) => !v)}
                      className="w-full h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>إعدادات الغرفة والصلاحيات</span>
                    </button>

                    {showRoomSettings && (
                      <div className="p-3 rounded-xl bg-[#0A0B0E] border border-white/[0.08] space-y-3">
                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-400 block">اسم الغرفة</label>
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              value={settingsTitle}
                              onChange={(e) => setSettingsTitle(e.target.value)}
                              className="flex-1 h-8 px-2.5 rounded-lg bg-[#12141A] border border-white/[0.1] text-xs text-white focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => onSendEvent({ type: "room:update_settings", title: settingsTitle })}
                              className="px-2.5 h-8 rounded-lg bg-[#7C3AED] text-white text-[11px] font-bold cursor-pointer"
                            >
                              حفظ
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-400 block">خصوصية الغرفة</label>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(["private", "members"] as LiveRoomPrivacy[]).map((priv) => (
                              <button
                                key={priv}
                                type="button"
                                onClick={() => onSendEvent({ type: "room:update_settings", privacy: priv })}
                                className={`h-8 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer border ${
                                  room.privacy === priv
                                    ? "bg-[#7C3AED]/20 border-[#7C3AED]/60 text-white"
                                    : "border-white/[0.08] text-slate-400"
                                }`}
                              >
                                {priv === "private" ? <Lock className="w-3 h-3" /> : <Globe className="w-3 h-3" />}
                                <span>{priv === "private" ? "خاصة" : "لأعضاء التطبيق"}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] text-slate-400 block">سياسة التحكم بالتشغيل</label>
                          <div className="grid grid-cols-2 gap-1.5">
                            {(["collaborative", "admin_only"] as LiveControlPolicy[]).map((pol) => (
                              <button
                                key={pol}
                                type="button"
                                onClick={() => onSendEvent({ type: "room:update_settings", controlPolicy: pol })}
                                className={`h-8 rounded-lg text-[11px] font-semibold cursor-pointer border ${
                                  room.controlPolicy === pol
                                    ? "bg-[#7C3AED]/20 border-[#7C3AED]/60 text-white"
                                    : "border-white/[0.08] text-slate-400"
                                }`}
                              >
                                {pol === "collaborative" ? "تشاركي" : "الأدمن فقط"}
                              </button>
                            ))}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => onSendEvent({ type: "room:close" })}
                          className="w-full h-8 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>إغلاق الغرفة نهائياً</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  {room.members.map((member) => {
                    const isMemberOwner = member.role === "owner";
                    return (
                      <div
                        key={member.userId}
                        className="p-2.5 rounded-xl bg-[#1A1D26]/60 border border-white/[0.06] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-[#7C3AED]/20 border border-[#7C3AED]/30 flex items-center justify-center text-xs font-bold text-[#C4B5FD] shrink-0">
                            {(member.name || member.username).slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-white truncate">{member.name}</span>
                              {isMemberOwner && <Crown className="w-3 h-3 text-[#A78BFA] shrink-0" />}
                            </div>
                            <div className="text-[11px] text-slate-400 flex items-center gap-1">
                              <span>{getRoleLabelAr(member.role)}</span>
                              <span aria-hidden="true">·</span>
                              <span className={member.connected ? "text-emerald-400" : "text-slate-500"}>
                                {member.connected ? "متصل" : "غير متصل"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {isOwner && !isMemberOwner && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                onSendEvent({
                                  type: "member:update_role",
                                  targetUserId: member.userId,
                                  role: member.role === "controller" ? "viewer" : "controller",
                                })
                              }
                              className={`h-7 px-2 rounded-lg text-[10px] font-bold flex items-center gap-1 cursor-pointer border ${
                                member.role === "controller"
                                  ? "bg-[#7C3AED]/20 border-[#7C3AED]/50 text-[#C4B5FD]"
                                  : "border-white/[0.1] text-slate-400 hover:text-white"
                              }`}
                              title="تبديل صلاحية التحكم بالتشغيل"
                            >
                              {member.role === "controller" ? <Shield className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                              <span>{member.role === "controller" ? "متحكم" : "مشاهد"}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onSendEvent({
                                  type: "member:update_role",
                                  targetUserId: member.userId,
                                  muted: !member.muted,
                                })
                              }
                              className={`h-7 w-7 rounded-lg flex items-center justify-center cursor-pointer ${
                                member.muted ? "bg-amber-500/20 text-amber-300" : "text-slate-400 hover:bg-white/[0.08] hover:text-white"
                              }`}
                              title={member.muted ? "إلغاء كتم الدردشة" : "كتم الدردشة"}
                            >
                              {member.muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onSendEvent({
                                  type: "member:remove",
                                  targetUserId: member.userId,
                                })
                              }
                              className="h-7 w-7 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 flex items-center justify-center cursor-pointer"
                              title="إزالة من الغرفة"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Invite User Modal */}
      {isInviteOpen && (
        <div
          className="fixed inset-0 z-[115] bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
          dir="rtl"
          onClick={() => setIsInviteOpen(false)}
        >
          <div
            className="w-full max-w-md bg-[#12141A] border border-white/[0.1] rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">إضافة شخص ودعوته للغرفة</h3>
                <p className="text-[11px] text-slate-400 mt-0.5">سيصل له إشعار فوري مع صلاحية فتح الغرفة والدخول</p>
              </div>
              <button
                type="button"
                onClick={() => setIsInviteOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              <div className="flex items-center gap-1 p-1 bg-[#0A0B0E] rounded-xl border border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setInviteRole("controller")}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    inviteRole === "controller" ? "bg-[#7C3AED] text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  تحكم وفتح الغرفة
                </button>
                <button
                  type="button"
                  onClick={() => setInviteRole("viewer")}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                    inviteRole === "viewer" ? "bg-[#7C3AED] text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  مشاهدة وتفاعل فقط
                </button>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={inviteSearch}
                  onChange={(e) => setInviteSearch(e.target.value)}
                  placeholder="ابحث بالاسم أو اسم المستخدم..."
                  className="w-full h-10 pr-9 pl-3 rounded-xl bg-[#0A0B0E] border border-white/[0.08] text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#7C3AED]"
                />
              </div>

              {inviteFeedback && (
                <div className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs">
                  {inviteFeedback}
                </div>
              )}

              <div className="max-h-64 overflow-y-auto space-y-1.5">
                {loadingRecipients ? (
                  <div className="py-8 flex items-center justify-center text-slate-400 gap-2 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin text-[#8B5CF6]" />
                    <span>جاري تحميل المستخدمين...</span>
                  </div>
                ) : filteredRecipients.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">لا يوجد مستخدمون مطابقون.</div>
                ) : (
                  filteredRecipients.map((u) => {
                    const alreadyIn = room.members.some((m) => m.userId === u.id);
                    return (
                      <div
                        key={u.id}
                        className="px-3 py-2 rounded-xl bg-[#1A1D26]/60 border border-white/[0.06] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{u.name}</div>
                          <div className="text-[11px] font-mono text-slate-400 truncate" dir="ltr">@{u.username}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onSendEvent({
                              type: "member:invite",
                              targetUserId: u.id,
                              role: inviteRole,
                            });
                            setInviteFeedback(`تم إرسال الدعوة والإشعار إلى ${u.name}`);
                          }}
                          className={`px-3 h-8 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                            alreadyIn
                              ? "bg-white/[0.08] text-slate-300 hover:bg-white/[0.15]"
                              : "bg-[#7C3AED] hover:bg-[#6D28D9] text-white"
                          }`}
                        >
                          {alreadyIn ? "تحديث الدعوة" : "إضافة ودعوة"}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Media Source Picker Modal */}
      <LiveSourcePickerModal
        isOpen={isSourcePickerOpen}
        onClose={() => setIsSourcePickerOpen(false)}
        currentSourceId={source?.id || null}
        onSelectSource={(selected: LiveMediaSource, autoPlay: boolean) => {
          onSendEvent({
            type: "playback:media_set",
            source: selected,
            autoPlay,
          });
        }}
      />
    </div>
  );
};
