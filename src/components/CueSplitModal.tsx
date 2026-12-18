import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Scissors,
  Play,
  Square,
  Plus,
  Trash2,
  Check,
  X,
  AlertCircle,
  Link2,
  Unlink2
} from "lucide-react";
import { SubtitleCue } from "../types";
import { MediaPlaybackSnapshot } from "../utils/audioRecording";
import {
  getMediaSegmentPeaks,
  generateSimulatedPeaks
} from "./ShadowingStudioModal";

export interface SplitPieceDraft {
  id: string;
  startOffset: number;
  endOffset: number;
  text: string;
}

export interface CueSplitModalProps {
  cue: SubtitleCue;
  mediaUrl?: string;
  activeTrackLabel: string;
  secondaryTrackLabel?: string;
  initialSyncSecondary: boolean;
  isPlaying: boolean;
  getPlaybackSnapshot: () => MediaPlaybackSnapshot;
  onPlaySegment: (startTime: number, endTime: number) => void;
  onStopSegment: () => void;
  onSaveSplit: (originalCueId: string, splitCues: SubtitleCue[], syncSecondary: boolean) => void;
  onClose: () => void;
  playerTheme?: "classic" | "sky_studio" | "sky_minimal";
}

const PIECE_PALETTE = [
  { hex: "#38bdf8", fill: "rgba(56, 189, 248, 0.14)", border: "border-sky-500/60", text: "text-sky-300", badge: "bg-sky-500" },
  { hex: "#34d399", fill: "rgba(52, 211, 153, 0.14)", border: "border-emerald-500/60", text: "text-emerald-300", badge: "bg-emerald-500" },
  { hex: "#a78bfa", fill: "rgba(167, 139, 250, 0.14)", border: "border-violet-500/60", text: "text-violet-300", badge: "bg-violet-500" },
  { hex: "#fb7185", fill: "rgba(251, 113, 133, 0.14)", border: "border-rose-500/60", text: "text-rose-300", badge: "bg-rose-500" },
  { hex: "#22d3ee", fill: "rgba(34, 211, 238, 0.14)", border: "border-cyan-500/60", text: "text-cyan-300", badge: "bg-cyan-500" }
];

const MIN_PIECE_SEC = 0.25;
const LINK_EPSILON = 0.03;

type DragTarget =
  | { kind: "outer-start" }
  | { kind: "outer-end" }
  | { kind: "linked-cut"; index: number }
  | { kind: "piece-end"; index: number }
  | { kind: "piece-start"; index: number }
  | { kind: "scrub" };

function roundCenti(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatRelTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 10) / 10 : 0;
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.round((safe % 1) * 10) % 10;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

function detectDirection(text: string): "rtl" | "ltr" {
  if (!text) return "ltr";
  const arabicRegex = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  return arabicRegex.test(text) ? "rtl" : "ltr";
}

function pickInitialWordSplitIndex(words: string[]): number {
  if (words.length <= 1) return words.length;
  const mid = words.length / 2;

  const findBestPunct = (regex: RegExp): number | null => {
    let bestIdx: number | null = null;
    let bestDist = Infinity;
    for (let i = 0; i < words.length - 1; i++) {
      if (regex.test(words[i])) {
        const dist = Math.abs(i + 1 - mid);
        if (dist <= words.length * 0.35 && dist < bestDist) {
          bestDist = dist;
          bestIdx = i + 1;
        }
      }
    }
    return bestIdx;
  };

  return (
    findBestPunct(/[.!?؟]+["'»”)]*$/) ??
    findBestPunct(/[,،;:—–]+$/) ??
    Math.max(1, Math.ceil(words.length / 2))
  );
}

const AutoResizeTextarea: React.FC<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
> = ({ value, className = "", ...props }) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  const fitHeight = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(26, el.scrollHeight)}px`;
  }, []);

  useEffect(() => {
    fitHeight();
  }, [value, fitHeight]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fitHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitHeight]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      className={`overflow-hidden resize-none ${className}`}
      {...props}
    />
  );
};

export const CueSplitModal: React.FC<CueSplitModalProps> = ({
  cue,
  mediaUrl,
  secondaryTrackLabel,
  initialSyncSecondary,
  isPlaying,
  getPlaybackSnapshot,
  onPlaySegment,
  onStopSegment,
  onSaveSplit,
  onClose,
  playerTheme = "classic"
}) => {
  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal";
  const isSkyMinimal = playerTheme === "sky_minimal";
  const segmentDuration = Math.max(0.2, cue.endTime - cue.startTime);

  // Pieces with free outer edges and linked-by-default internal cuts (can be detached anytime)
  const [pieces, setPieces] = useState<SplitPieceDraft[]>(() => {
    const midCut = roundCenti(segmentDuration / 2);
    const words = cue.text.trim().split(/\s+/).filter(Boolean);
    const splitAt = pickInitialWordSplitIndex(words);
    const part1Text = words.length > 1 ? words.slice(0, splitAt).join(" ") : cue.text.trim();
    const part2Text = words.length > 1 ? words.slice(splitAt).join(" ") : "";

    return [
      {
        id: `part-1-${Date.now()}`,
        startOffset: 0,
        endOffset: midCut,
        text: part1Text
      },
      {
        id: `part-2-${Date.now() + 1}`,
        startOffset: midCut,
        endOffset: roundCenti(segmentDuration),
        text: part2Text
      }
    ];
  });

  const [activePieceIndex, setActivePieceIndex] = useState<number>(0);
  const [activeCutIndex, setActiveCutIndex] = useState<number>(0);
  const [syncSecondary, setSyncSecondary] = useState<boolean>(initialSyncSecondary);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [playingMode, setPlayingMode] = useState<"none" | "full" | number>("none");
  const [peaks, setPeaks] = useState<number[]>(() => generateSimulatedPeaks(cue.text, 64));

  const userTouchedCutRef = useRef<boolean>(false);

  // Load real waveform peaks and gently align initial cut to the quietest natural pause if clear
  useEffect(() => {
    let cancelled = false;
    if (mediaUrl) {
      getMediaSegmentPeaks(mediaUrl, cue.startTime, cue.endTime, 64).then((realPeaks) => {
        if (cancelled || realPeaks.length === 0) return;
        setPeaks(realPeaks);

        if (!userTouchedCutRef.current && realPeaks.length >= 20) {
          const avg = realPeaks.reduce((s, v) => s + v, 0) / realPeaks.length;
          const startIdx = Math.floor(realPeaks.length * 0.25);
          const endIdx = Math.ceil(realPeaks.length * 0.75);
          let minVal = Infinity;
          let minIdx = -1;
          for (let i = startIdx; i < endIdx; i++) {
            if (realPeaks[i] < minVal) {
              minVal = realPeaks[i];
              minIdx = i;
            }
          }
          if (minIdx >= 0 && minVal < avg * 0.55) {
            const candidate = roundCenti((minIdx / (realPeaks.length - 1)) * segmentDuration);
            if (candidate >= MIN_PIECE_SEC && candidate <= segmentDuration - MIN_PIECE_SEC) {
              setPieces((prev) => {
                if (prev.length !== 2) return prev;
                if (prev[0].startOffset > candidate - MIN_PIECE_SEC) return prev;
                if (prev[1].endOffset < candidate + MIN_PIECE_SEC) return prev;
                return [
                  { ...prev[0], endOffset: candidate },
                  { ...prev[1], startOffset: candidate }
                ];
              });
            }
          }
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [mediaUrl, cue.startTime, cue.endTime, segmentDuration]);

  // Cleanup playback on unmount
  useEffect(() => {
    return () => {
      onStopSegment();
    };
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      setPlayingMode("none");
    }
  }, [isPlaying]);

  // Canvas & 1:1 Hardware-Locked Playhead Refs
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({ width: 0, height: 0, dpr: 1 });
  const playheadOffsetRef = useRef<number>(0);
  const playheadTextRef = useRef<HTMLSpanElement | null>(null);
  const animRef = useRef<number | null>(null);

  const piecesRef = useRef(pieces);
  piecesRef.current = pieces;
  const activePieceIndexRef = useRef(activePieceIndex);
  activePieceIndexRef.current = activePieceIndex;
  const activeCutIndexRef = useRef(activeCutIndex);
  activeCutIndexRef.current = activeCutIndex;
  const peaksRef = useRef(peaks);
  peaksRef.current = peaks;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const dragTargetRef = useRef<DragTarget | null>(null);
  const dragPreviewRef = useRef<Array<{ startOffset: number; endOffset: number }> | null>(null);
  const activeRangeRef = useRef<{ minRel: number; maxRel: number } | null>(null);
  const seekLockRef = useRef<{ targetRel: number; preRel: number; startedAtMs: number; settled: boolean } | null>(null);
  const hwSyncRef = useRef<{ lastRawRel: number; lastChangeMs: number }>({ lastRawRel: 0, lastChangeMs: 0 });
  const pieceCtrlRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const cutCtrlRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const syncControlRailPositions = useCallback(
    (ranges: Array<{ startOffset: number; endOffset: number }>) => {
      ranges.forEach((r, idx) => {
        const el = pieceCtrlRefs.current[idx];
        if (!el) return;
        const mid = (r.startOffset + r.endOffset) / 2;
        const pct = Math.max(2, Math.min(98, (mid / segmentDuration) * 100));
        el.style.left = `${pct.toFixed(3)}%`;
      });
      for (let i = 0; i < ranges.length - 1; i++) {
        const el = cutCtrlRefs.current[i];
        if (!el) continue;
        const cutMid = (ranges[i].endOffset + ranges[i + 1].startOffset) / 2;
        const pct = Math.max(2, Math.min(98, (cutMid / segmentDuration) * 100));
        el.style.left = `${pct.toFixed(3)}%`;
      }
    },
    [segmentDuration]
  );

  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { width, height, dpr } = sizeRef.current;
    if (width <= 0 || height <= 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const padX = 10;
    const innerW = Math.max(20, width - padX * 2);
    const barList = peaksRef.current;
    const count = barList.length || 64;
    const slotW = innerW / count;
    const gap = Math.min(2, slotW * 0.32);
    const barW = Math.max(1.2, slotW - gap);
    const radius = Math.min(barW / 2, 2);
    const waveTop = 10;
    const waveHeight = Math.max(28, height - waveTop - 10);
    const centerY = waveTop + waveHeight / 2;

    const liveRanges =
      dragPreviewRef.current ||
      piecesRef.current.map((p) => ({ startOffset: p.startOffset, endOffset: p.endOffset }));
    const totalPieces = liveRanges.length;
    const activePiece = Math.min(activePieceIndexRef.current, totalPieces - 1);

    const timeToX = (offsetSec: number) =>
      padX + Math.max(0, Math.min(1, offsetSec / segmentDuration)) * innerW;

    // 1. Colored bands for each piece region (gaps & trimmed outer regions stay dimmed)
    for (let i = 0; i < totalPieces; i++) {
      const r = liveRanges[i];
      const palette = PIECE_PALETTE[i % PIECE_PALETTE.length];
      const x1 = i === 0 && r.startOffset <= 0.02 ? 0 : timeToX(r.startOffset);
      const x2 = i === totalPieces - 1 && r.endOffset >= segmentDuration - 0.02 ? width : timeToX(r.endOffset);
      const w = Math.max(2, x2 - x1);

      ctx.fillStyle = palette.fill;
      ctx.globalAlpha = i === activePiece ? 1.0 : 0.45;
      ctx.fillRect(x1, 0, w, height);
      ctx.globalAlpha = 1.0;

      if (w >= 24) {
        ctx.fillStyle = i === activePiece ? palette.hex : "rgba(148, 163, 184, 0.55)";
        ctx.font = "bold 10px ui-monospace, SFMono-Regular, monospace";
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText(String(i + 1), Math.min(x2 - 10, x1 + 6), 5);
      }
    }

    // 2. Waveform bars colored strictly by belonging piece range (outside ranges dimmed)
    for (let i = 0; i < count; i++) {
      const slotLeft = padX + i * slotW;
      const x = slotLeft + gap * 0.5;
      const barTime = ((i + 0.5) / count) * segmentDuration;
      let owner = -1;
      for (let pIdx = 0; pIdx < totalPieces; pIdx++) {
        if (barTime >= liveRanges[pIdx].startOffset && barTime <= liveRanges[pIdx].endOffset) {
          owner = pIdx;
          break;
        }
      }

      if (owner >= 0) {
        const palette = PIECE_PALETTE[owner % PIECE_PALETTE.length];
        ctx.fillStyle = palette.hex;
        ctx.globalAlpha = owner === activePiece ? 0.95 : 0.52;
      } else {
        ctx.fillStyle = "rgba(100, 116, 139, 0.45)";
        ctx.globalAlpha = 0.55;
      }

      const peak = Math.max(0.1, Math.min(1, barList[i] ?? 0.14));
      const barH = Math.max(4, waveHeight * Math.min(0.92, peak * 0.88));
      const y = centerY - barH / 2;

      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, barW, barH, radius);
      } else {
        ctx.rect(x, y, barW, barH);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1.0;

    // Sleek architectural boundary handles (no clunky grey boxes)
    const drawTrimBracket = (x: number, color: string, side: "start" | "end", isHighlighted: boolean) => {
      const tick = 5.5;
      const dir = side === "start" ? 1 : -1;
      ctx.strokeStyle = color;
      ctx.lineWidth = isHighlighted ? 2.2 : 1.7;
      ctx.globalAlpha = isHighlighted ? 0.98 : 0.72;
      ctx.beginPath();
      ctx.moveTo(x + dir * tick, 2.5);
      ctx.lineTo(x, 2.5);
      ctx.lineTo(x, height - 2.5);
      ctx.lineTo(x + dir * tick, height - 2.5);
      ctx.stroke();

      // Slim vertical grip pill centered on the edge
      if (isHighlighted) {
        const gx = Math.max(1.5, Math.min(width - 5.5, x - 2));
        const gy = height / 2 - 10;
        ctx.fillStyle = color;
        ctx.beginPath();
        if (typeof ctx.roundRect === "function") {
          ctx.roundRect(gx, gy, 4, 20, 2);
        } else {
          ctx.rect(gx, gy, 4, 20);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1.0;
    };

    const drawLinkedCut = (x: number, color: string, isHighlighted: boolean) => {
      ctx.fillStyle = color;
      ctx.globalAlpha = isHighlighted ? 0.98 : 0.85;
      ctx.fillRect(x - 1, 0, 2, height);
      ctx.globalAlpha = 1.0;

      // Clean slim vertical grip centered on the cut line in the preceding piece's color
      const gw = 5;
      const gh = 22;
      const gx = Math.max(2, Math.min(width - gw - 2, x - gw / 2));
      const gy = height / 2 - gh / 2;
      ctx.fillStyle = color;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(gx, gy, gw, gh, 2.5);
      } else {
        ctx.rect(gx, gy, gw, gh);
      }
      ctx.fill();
    };

    // 3a. Outer Start handle
    const firstStart = liveRanges[0]?.startOffset ?? 0;
    const outerStartX = timeToX(firstStart);
    const isOuterStartActive = dragTargetRef.current?.kind === "outer-start";
    drawTrimBracket(outerStartX, PIECE_PALETTE[0].hex, "start", firstStart > 0.03 || isOuterStartActive);

    // 3b. Outer End handle
    const lastIdx = totalPieces - 1;
    const lastEnd = liveRanges[lastIdx]?.endOffset ?? segmentDuration;
    const outerEndX = timeToX(lastEnd);
    const lastPalette = PIECE_PALETTE[lastIdx % PIECE_PALETTE.length];
    const isOuterEndActive = dragTargetRef.current?.kind === "outer-end";
    drawTrimBracket(outerEndX, lastPalette.hex, "end", lastEnd < segmentDuration - 0.03 || isOuterEndActive);

    // 3c. Internal Cut Boundaries (1 linked cut in leftPal.hex OR 2 independent trim brackets)
    for (let i = 0; i < totalPieces - 1; i++) {
      const endLeft = liveRanges[i].endOffset;
      const startRight = liveRanges[i + 1].startOffset;
      const isLinked = Math.abs(endLeft - startRight) <= LINK_EPSILON;
      const leftPal = PIECE_PALETTE[i % PIECE_PALETTE.length];
      const rightPal = PIECE_PALETTE[(i + 1) % PIECE_PALETTE.length];

      if (isLinked) {
        const cx = timeToX(endLeft);
        const isActive =
          i === activeCutIndexRef.current ||
          (dragTargetRef.current?.kind === "linked-cut" && dragTargetRef.current.index === i);
        drawLinkedCut(cx, leftPal.hex, isActive);
      } else {
        const xEnd = timeToX(endLeft);
        const xStart = timeToX(startRight);
        const isDraggingEnd = dragTargetRef.current?.kind === "piece-end" && dragTargetRef.current.index === i;
        const isDraggingStart = dragTargetRef.current?.kind === "piece-start" && dragTargetRef.current.index === i + 1;
        drawTrimBracket(xEnd, leftPal.hex, "end", isDraggingEnd);
        drawTrimBracket(xStart, rightPal.hex, "start", isDraggingStart);
      }
    }

    // 4. Moving Playhead Cursor (pure white #ffffff — hidden cleanly when playback is stopped)
    if (isPlayingRef.current || dragTargetRef.current?.kind === "scrub") {
      const playX = timeToX(playheadOffsetRef.current);
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.7)";
      ctx.shadowBlur = 4;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(playX - 1, 2, 2, height - 4);
      ctx.beginPath();
      ctx.arc(playX, 4, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }, [segmentDuration]);

  // HiDPI Canvas ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (
        sizeRef.current.width !== width ||
        sizeRef.current.height !== height ||
        sizeRef.current.dpr !== dpr
      ) {
        sizeRef.current = { width, height, dpr };
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
        drawWaveform();
      }
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);
    return () => ro.disconnect();
  }, [drawWaveform]);

  useEffect(() => {
    drawWaveform();
    syncControlRailPositions(pieces);
  }, [pieces, activePieceIndex, activeCutIndex, peaks, drawWaveform, syncControlRailPositions]);

  // 1:1 Hardware-locked playhead & instant boundary stop
  useEffect(() => {
    if (!isPlaying) {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      const snap = getPlaybackSnapshot();
      const rawRel = snap.currentTime - cue.startTime;
      const activeRange = activeRangeRef.current;
      if (activeRange && rawRel >= activeRange.maxRel - 0.12) {
        playheadOffsetRef.current = activeRange.maxRel;
      } else if (Number.isFinite(rawRel) && rawRel >= 0 && rawRel <= segmentDuration) {
        playheadOffsetRef.current = rawRel;
      }
      if (playheadTextRef.current) {
        playheadTextRef.current.textContent = formatRelTime(playheadOffsetRef.current);
      }
      drawWaveform();
      return;
    }

    let lastTextMs = 0;
    const tick = (now: number) => {
      const snap = getPlaybackSnapshot();
      const rawRel = snap.currentTime - cue.startTime;
      const lock = seekLockRef.current;
      const activeRange = activeRangeRef.current;
      const minBound = activeRange ? activeRange.minRel : 0;
      const maxBound = activeRange ? activeRange.maxRel : segmentDuration;
      let rel = playheadOffsetRef.current;

      if (lock && !lock.settled) {
        const movedNearTarget =
          !snap.seeking &&
          Math.abs(rawRel - lock.targetRel) <= 0.65 &&
          (Math.abs(rawRel - lock.preRel) > 0.03 || Math.abs(lock.targetRel - lock.preRel) <= 0.12);
        const timedOut = !snap.seeking && now - lock.startedAtMs > 500;
        const hardTimeout = now - lock.startedAtMs > 1200;

        if (movedNearTarget || timedOut || hardTimeout) {
          lock.settled = true;
          const base =
            !snap.seeking && Math.abs(rawRel - lock.targetRel) <= 0.85 ? rawRel : lock.targetRel;
          hwSyncRef.current = { lastRawRel: base, lastChangeMs: now };
          rel = base;
        } else {
          rel = lock.targetRel;
        }
      } else if (!snap.seeking && !snap.paused) {
        const rate = snap.playbackRate > 0 ? snap.playbackRate : 1;
        if (Math.abs(rawRel - hwSyncRef.current.lastRawRel) > 0.003) {
          hwSyncRef.current = { lastRawRel: rawRel, lastChangeMs: now };
          rel = rawRel;
        } else {
          // Tiny <= 25ms frame smoothing ONLY — cursor can never sprint ahead of real sound
          const microElapsed = Math.min(0.025, Math.max(0, (now - hwSyncRef.current.lastChangeMs) / 1000));
          rel = hwSyncRef.current.lastRawRel + microElapsed * rate;
        }

        // Instant synchronized stop right when audio reaches the active segment's end
        if (rawRel >= maxBound - 0.012) {
          isPlayingRef.current = false;
          playheadOffsetRef.current = maxBound;
          if (playheadTextRef.current) {
            playheadTextRef.current.textContent = formatRelTime(maxBound);
          }
          drawWaveform();
          onStopSegment();
          setPlayingMode("none");
          animRef.current = null;
          return;
        }
      }

      rel = Math.max(minBound, Math.min(maxBound, rel));
      playheadOffsetRef.current = rel;
      drawWaveform();

      if (playheadTextRef.current && now - lastTextMs >= 60) {
        lastTextMs = now;
        playheadTextRef.current.textContent = formatRelTime(rel);
      }
      animRef.current = requestAnimationFrame(tick);
    };

    animRef.current = requestAnimationFrame(tick);
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [isPlaying, cue.startTime, segmentDuration, getPlaybackSnapshot, onStopSegment, drawWaveform]);

  const offsetFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) {
      return { offset: 0, xPx: 0, padX: 10, innerW: 100 };
    }
    const padX = 10;
    const innerW = Math.max(20, rect.width - padX * 2);
    const xPx = clientX - rect.left;
    const frac = Math.max(0, Math.min(1, (xPx - padX) / innerW));
    return {
      offset: roundCenti(frac * segmentDuration),
      xPx,
      padX,
      innerW
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    const { offset, xPx, padX, innerW } = offsetFromClientX(e.clientX);
    const timeToX = (sec: number) => padX + (sec / segmentDuration) * innerW;

    // Collect all draggable boundary candidates and pick closest hit
    const candidates: Array<{ target: DragTarget; dist: number; priority: number }> = [];

    // 1. Internal boundaries (linked or detached)
    for (let i = 0; i < pieces.length - 1; i++) {
      const endLeft = pieces[i].endOffset;
      const startRight = pieces[i + 1].startOffset;
      const isLinked = Math.abs(endLeft - startRight) <= LINK_EPSILON;
      if (isLinked) {
        const dist = Math.abs(xPx - timeToX(endLeft));
        if (dist <= 24) {
          candidates.push({ target: { kind: "linked-cut", index: i }, dist, priority: 1 });
        }
      } else {
        const distEnd = Math.abs(xPx - timeToX(endLeft));
        const distStart = Math.abs(xPx - timeToX(startRight));
        if (distEnd <= 22) {
          candidates.push({ target: { kind: "piece-end", index: i }, dist: distEnd, priority: 1 });
        }
        if (distStart <= 22) {
          candidates.push({ target: { kind: "piece-start", index: i + 1 }, dist: distStart, priority: 1 });
        }
      }
    }

    // 2. Free outer start & outer end handles
    const firstStart = pieces[0]?.startOffset ?? 0;
    const outerStartDist = Math.abs(xPx - timeToX(firstStart));
    const outerStartHit = firstStart <= 0.05 ? 18 : 22;
    if (outerStartDist <= outerStartHit) {
      candidates.push({ target: { kind: "outer-start" }, dist: outerStartDist, priority: 2 });
    }

    const lastEnd = pieces[pieces.length - 1]?.endOffset ?? segmentDuration;
    const outerEndDist = Math.abs(xPx - timeToX(lastEnd));
    const outerEndHit = lastEnd >= segmentDuration - 0.05 ? 18 : 22;
    if (outerEndDist <= outerEndHit) {
      candidates.push({ target: { kind: "outer-end" }, dist: outerEndDist, priority: 2 });
    }

    candidates.sort((a, b) => a.dist - b.dist || a.priority - b.priority);
    const hit = candidates[0]?.target;

    if (hit) {
      dragTargetRef.current = hit;
      dragPreviewRef.current = pieces.map((p) => ({ startOffset: p.startOffset, endOffset: p.endOffset }));
      userTouchedCutRef.current = true;
      if (hit.kind === "linked-cut" || hit.kind === "piece-end") {
        setActiveCutIndex(hit.index);
      } else if (hit.kind === "piece-start") {
        setActiveCutIndex(Math.max(0, hit.index - 1));
        setActivePieceIndex(hit.index);
      } else if (hit.kind === "outer-start") {
        setActivePieceIndex(0);
      } else if (hit.kind === "outer-end") {
        setActivePieceIndex(pieces.length - 1);
      }
      drawWaveform();
    } else {
      dragTargetRef.current = { kind: "scrub" };
      playheadOffsetRef.current = offset;
      if (playheadTextRef.current) playheadTextRef.current.textContent = formatRelTime(offset);
      drawWaveform();
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = dragTargetRef.current;
    if (!target) return;
    e.preventDefault();
    const { offset } = offsetFromClientX(e.clientX);

    if (target.kind === "scrub") {
      playheadOffsetRef.current = offset;
      if (playheadTextRef.current) playheadTextRef.current.textContent = formatRelTime(offset);
      drawWaveform();
      return;
    }

    const preview = dragPreviewRef.current;
    if (!preview) return;

    if (target.kind === "outer-start") {
      const maxS = roundCenti(preview[0].endOffset - MIN_PIECE_SEC);
      preview[0].startOffset = roundCenti(Math.max(0, Math.min(maxS, offset)));
    } else if (target.kind === "outer-end") {
      const last = preview.length - 1;
      const minE = roundCenti(preview[last].startOffset + MIN_PIECE_SEC);
      preview[last].endOffset = roundCenti(Math.min(segmentDuration, Math.max(minE, offset)));
    } else if (target.kind === "linked-cut") {
      const i = target.index;
      const minC = roundCenti(preview[i].startOffset + MIN_PIECE_SEC);
      const maxC = roundCenti(preview[i + 1].endOffset - MIN_PIECE_SEC);
      const clamped = roundCenti(Math.max(minC, Math.min(maxC, offset)));
      preview[i].endOffset = clamped;
      preview[i + 1].startOffset = clamped;
    } else if (target.kind === "piece-end") {
      const i = target.index;
      const minE = roundCenti(preview[i].startOffset + MIN_PIECE_SEC);
      const maxE = roundCenti(preview[i + 1].startOffset - 0.04);
      preview[i].endOffset = roundCenti(Math.max(minE, Math.min(maxE, offset)));
    } else if (target.kind === "piece-start") {
      const i = target.index;
      const minS = roundCenti(preview[i - 1].endOffset + 0.04);
      const maxS = roundCenti(preview[i].endOffset - MIN_PIECE_SEC);
      preview[i].startOffset = roundCenti(Math.max(minS, Math.min(maxS, offset)));
    }

    drawWaveform();
    syncControlRailPositions(preview);
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = dragTargetRef.current;
    if (!target) return;
    dragTargetRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    if (target.kind === "scrub") {
      const { offset } = offsetFromClientX(e.clientX);
      const absTarget = cue.startTime + offset;
      const nowMs = performance.now();
      const preRel = getPlaybackSnapshot().currentTime - cue.startTime;
      const lastEnd = pieces[pieces.length - 1]?.endOffset ?? segmentDuration;
      activeRangeRef.current = { minRel: 0, maxRel: Math.max(offset + 0.1, lastEnd) };
      seekLockRef.current = { targetRel: offset, preRel, startedAtMs: nowMs, settled: false };
      hwSyncRef.current = { lastRawRel: offset, lastChangeMs: nowMs };
      setPlayingMode("full");
      onPlaySegment(absTarget, cue.startTime + Math.max(offset + 0.1, lastEnd));
      return;
    }

    const finalPreview = dragPreviewRef.current;
    dragPreviewRef.current = null;
    if (finalPreview) {
      setPieces((prev) =>
        prev.map((p, idx) =>
          finalPreview[idx]
            ? { ...p, startOffset: finalPreview[idx].startOffset, endOffset: finalPreview[idx].endOffset }
            : p
        )
      );
      setErrorMsg(null);
    }
    drawWaveform();
  };

  // Playback helper for any piece
  const playPiece = (idx: number) => {
    const target = pieces[idx];
    if (!target) return;
    setActivePieceIndex(idx);
    if (playingMode === idx && isPlaying) {
      onStopSegment();
      setPlayingMode("none");
      return;
    }
    const absStart = cue.startTime + target.startOffset;
    const absEnd = cue.startTime + target.endOffset;
    const nowMs = performance.now();
    const preRel = getPlaybackSnapshot().currentTime - cue.startTime;
    activeRangeRef.current = { minRel: target.startOffset, maxRel: target.endOffset };
    seekLockRef.current = { targetRel: target.startOffset, preRel, startedAtMs: nowMs, settled: false };
    hwSyncRef.current = { lastRawRel: target.startOffset, lastChangeMs: nowMs };
    playheadOffsetRef.current = target.startOffset;
    if (playheadTextRef.current) playheadTextRef.current.textContent = formatRelTime(target.startOffset);
    drawWaveform();
    setPlayingMode(idx);
    onPlaySegment(absStart, absEnd);
  };

  // Toggle Detach / Re-link between piece[cutIdx] and piece[cutIdx + 1]
  // Always preserves left.endOffset; detaching only advances right.startOffset rightward
  const handleToggleBoundaryLink = (cutIdx: number) => {
    userTouchedCutRef.current = true;
    const left = pieces[cutIdx];
    const right = pieces[cutIdx + 1];
    if (!left || !right) return;

    const isLinked = Math.abs(left.endOffset - right.startOffset) <= LINK_EPSILON;
    if (isLinked) {
      const rightAvail = Math.max(0, roundCenti(right.endOffset - MIN_PIECE_SEC - right.startOffset));
      const pushRight = Math.min(0.12, rightAvail);
      if (pushRight < 0.04) {
        setErrorMsg("لا توجد مساحة كافية بعد الفاصل لفك الارتباط دون تقليص المقطع التالي.");
        return;
      }
      setPieces((prev) =>
        prev.map((p, idx) =>
          idx === cutIdx + 1
            ? { ...p, startOffset: roundCenti(p.startOffset + pushRight) }
            : p
        )
      );
    } else {
      setPieces((prev) =>
        prev.map((p, idx) =>
          idx === cutIdx + 1 ? { ...p, startOffset: prev[cutIdx].endOffset } : p
        )
      );
    }
    setErrorMsg(null);
    setActiveCutIndex(cutIdx);
  };

  // Add a new piece: use unused space at end if available, else split last piece's time,
  // and immediately split sentence words so the new piece & its scissors appear right away.
  const handleAddPiece = () => {
    const last = pieces[pieces.length - 1];
    if (!last) return;

    const remaining = roundCenti(segmentDuration - last.endOffset);
    const tailDur = roundCenti(last.endOffset - last.startOffset);
    const useRemainingSpace = remaining >= MIN_PIECE_SEC;

    if (!useRemainingSpace && tailDur < MIN_PIECE_SEC * 2) {
      setActivePieceIndex(pieces.length - 1);
      setErrorMsg("لا توجد مساحة كافية لتقسيم المقطع الأخير؛ وسّعه أو قلّص نهاية المقطع أولاً.");
      return;
    }

    userTouchedCutRef.current = true;
    const newIndex = pieces.length;
    setPieces((prev) => {
      const tail = prev[prev.length - 1];
      if (!tail) return prev;

      const rem = roundCenti(segmentDuration - tail.endOffset);
      const canUseRem = rem >= MIN_PIECE_SEC;
      const tDur = roundCenti(tail.endOffset - tail.startOffset);
      if (!canUseRem && tDur < MIN_PIECE_SEC * 2) return prev;

      const newStart = canUseRem ? tail.endOffset : roundCenti((tail.startOffset + tail.endOffset) / 2);
      const newEnd = canUseRem ? roundCenti(segmentDuration) : tail.endOffset;
      const updatedTailEnd = canUseRem ? tail.endOffset : newStart;

      // Split text words so the newly added piece immediately receives words & shows its scissors
      const wordLists = prev.map((p) => p.text.trim().split(/\s+/).filter(Boolean));
      const tailWords = wordLists[wordLists.length - 1];
      let newPieceWords: string[] = [];

      if (tailWords.length >= 2) {
        const splitAt = pickInitialWordSplitIndex(tailWords);
        wordLists[wordLists.length - 1] = tailWords.slice(0, splitAt);
        newPieceWords = tailWords.slice(splitAt);
      } else {
        let donorIdx = -1;
        for (let i = wordLists.length - 2; i >= 0; i--) {
          if (wordLists[i].length >= 2) {
            donorIdx = i;
            break;
          }
        }
        if (donorIdx >= 0) {
          for (let j = donorIdx; j < wordLists.length - 1; j++) {
            const moved = wordLists[j].pop();
            if (moved !== undefined) {
              wordLists[j + 1].unshift(moved);
            }
          }
          const movedToNew = wordLists[wordLists.length - 1].pop();
          if (movedToNew !== undefined) {
            newPieceWords = [movedToNew];
          }
        }
      }

      const nextPieces = prev.map((p, idx) => ({
        ...p,
        ...(idx === prev.length - 1 ? { endOffset: updatedTailEnd } : {}),
        text: wordLists[idx].join(" ")
      }));

      return [
        ...nextPieces,
        {
          id: `part-${prev.length + 1}-${Date.now()}`,
          startOffset: newStart,
          endOffset: newEnd,
          text: newPieceWords.join(" ")
        }
      ];
    });

    setActiveCutIndex(newIndex - 1);
    setActivePieceIndex(newIndex);
    setErrorMsg(null);
  };

  const handleRemovePiece = (idx: number) => {
    if (pieces.length <= 2) return;
    userTouchedCutRef.current = true;
    setPieces((prev) => {
      const next = [...prev];
      const removed = next[idx];
      const mergeIntoIdx = idx === 0 ? 1 : idx - 1;
      if (idx === 0) {
        next[mergeIntoIdx] = {
          ...next[mergeIntoIdx],
          startOffset: removed.startOffset,
          text: [removed.text.trim(), next[mergeIntoIdx].text.trim()].filter(Boolean).join(" ")
        };
      } else {
        next[mergeIntoIdx] = {
          ...next[mergeIntoIdx],
          endOffset: removed.endOffset,
          text: [next[mergeIntoIdx].text.trim(), removed.text.trim()].filter(Boolean).join(" ")
        };
      }
      next.splice(idx, 1);
      return next;
    });
    setActivePieceIndex((prev) => Math.max(0, Math.min(prev, pieces.length - 2)));
    setActiveCutIndex((prev) => Math.max(0, Math.min(prev, Math.max(0, pieces.length - 3))));
    setErrorMsg(null);
  };

  // Live interactive word sequence always synced 1:1 with current pieces
  const { liveWords, pieceWordBounds } = useMemo(() => {
    const words: Array<{ word: string; pieceIdx: number; globalIdx: number }> = [];
    const bounds: Array<{ start: number; end: number }> = [];
    pieces.forEach((p, pIdx) => {
      const pWords = p.text.trim().split(/\s+/).filter(Boolean);
      const start = words.length;
      pWords.forEach((word) => {
        words.push({ word, pieceIdx: pIdx, globalIdx: words.length });
      });
      bounds.push({ start, end: words.length - 1 });
    });
    return { liveWords: words, pieceWordBounds: bounds };
  }, [pieces]);

  // Focus-aware 1-tap word control: tapping any word adjusts the currently focused piece (activePieceIndex)
  const handleTapWordCut = (globalIdx: number) => {
    const N = pieces.length;
    const W = liveWords.length;
    if (W < 2 || N < 2) return;

    const P = Math.max(0, Math.min(N - 1, activePieceIndex));
    const minPerPiece = W >= N ? 1 : 0;

    // Build contiguous boundary cuts: piece i owns [cuts[i] .. cuts[i+1] - 1]
    const cuts: number[] = [0];
    for (let i = 1; i < N; i++) {
      cuts.push(pieceWordBounds[i]?.start ?? W);
    }
    cuts.push(W);

    const clamp = (val: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, val));

    if (P === 0) {
      // Focused on first piece: tapped word becomes the END of piece 0
      const maxCut1 = W - (N - 1) * minPerPiece;
      cuts[1] = clamp(globalIdx + 1, minPerPiece, maxCut1);
      for (let k = 2; k < N; k++) {
        if (cuts[k] < cuts[k - 1] + minPerPiece) {
          cuts[k] = cuts[k - 1] + minPerPiece;
        }
      }
      setActiveCutIndex(0);
    } else if (P === N - 1) {
      // Focused on last piece: tapped word becomes the START of last piece
      const minCutP = P * minPerPiece;
      const maxCutP = W - minPerPiece;
      cuts[P] = clamp(globalIdx, minCutP, maxCutP);
      for (let k = P - 1; k >= 1; k--) {
        if (cuts[k] > cuts[k + 1] - minPerPiece) {
          cuts[k] = cuts[k + 1] - minPerPiece;
        }
      }
      setActiveCutIndex(Math.max(0, N - 2));
    } else {
      // Focused on a middle piece: tap before -> expand start; tap after/inside -> set end
      const curStart = cuts[P];
      const curEnd = cuts[P + 1] - 1;
      const isEmpty = curEnd < curStart;

      if (isEmpty) {
        if (globalIdx < curStart) {
          cuts[P] = clamp(globalIdx, P * minPerPiece, W - (N - P) * minPerPiece);
          for (let k = P - 1; k >= 1; k--) {
            if (cuts[k] > cuts[k + 1] - minPerPiece) cuts[k] = cuts[k + 1] - minPerPiece;
          }
          setActiveCutIndex(Math.max(0, P - 1));
        } else {
          cuts[P + 1] = clamp(globalIdx + 1, curStart + minPerPiece, W - (N - 1 - P) * minPerPiece);
          for (let k = P + 2; k < N; k++) {
            if (cuts[k] < cuts[k - 1] + minPerPiece) cuts[k] = cuts[k - 1] + minPerPiece;
          }
          setActiveCutIndex(Math.min(N - 2, P));
        }
      } else if (globalIdx < curStart) {
        cuts[P] = clamp(globalIdx, P * minPerPiece, curEnd);
        for (let k = P - 1; k >= 1; k--) {
          if (cuts[k] > cuts[k + 1] - minPerPiece) {
            cuts[k] = cuts[k + 1] - minPerPiece;
          }
        }
        setActiveCutIndex(Math.max(0, P - 1));
      } else {
        const minEndCut = curStart + minPerPiece;
        const maxEndCut = W - (N - 1 - P) * minPerPiece;
        cuts[P + 1] = clamp(globalIdx + 1, minEndCut, maxEndCut);
        for (let k = P + 2; k < N; k++) {
          if (cuts[k] < cuts[k - 1] + minPerPiece) {
            cuts[k] = cuts[k - 1] + minPerPiece;
          }
        }
        setActiveCutIndex(Math.min(N - 2, P));
      }
    }

    setPieces((prev) =>
      prev.map((p, idx) => ({
        ...p,
        text: liveWords
          .slice(cuts[idx], cuts[idx + 1])
          .map((w) => w.word)
          .join(" ")
      }))
    );
    setErrorMsg(null);
  };

  // Validate & Save split cues
  const handleSave = () => {
    if (pieces.length < 2) {
      setErrorMsg("يجب تقسيم الجملة إلى مقطعين على الأقل.");
      return;
    }

    for (let i = 0; i < pieces.length; i++) {
      if (!pieces[i].text.trim()) {
        setErrorMsg(`يرجى التأكد من وجود نص في المقطع رقم (${i + 1}).`);
        setActivePieceIndex(i);
        return;
      }
      const dur = pieces[i].endOffset - pieces[i].startOffset;
      if (dur < 0.15) {
        setErrorMsg(`مدة المقطع رقم (${i + 1}) قصيرة جداً.`);
        setActivePieceIndex(i);
        return;
      }
    }

    const baseStamp = Date.now();
    const newCues: SubtitleCue[] = pieces
      .map((p, idx) => {
        const absStart = Math.max(0, roundCenti(cue.startTime + p.startOffset));
        const absEnd = Math.max(roundCenti(absStart + 0.2), roundCenti(cue.startTime + p.endOffset));
        return {
          id: `${cue.id}-split-${idx + 1}-${baseStamp}`,
          startTime: absStart,
          endTime: absEnd,
          text: p.text.trim(),
          ...(cue.characterId ? { characterId: cue.characterId } : {}),
          ...(cue.characterName ? { characterName: cue.characterName } : {}),
          ...(cue.characterAvatarUrl ? { characterAvatarUrl: cue.characterAvatarUrl } : {})
        };
      })
      .sort((a, b) => a.startTime - b.startTime);

    onStopSegment();
    onSaveSplit(cue.id, newCues, syncSecondary);
  };

  const panelBg = isSkyTheme
    ? isSkyMinimal
      ? "bg-[#121316] border border-white/[0.08]"
      : "bg-[#14171C] border border-white/[0.08]"
    : "bg-slate-900 border border-slate-700/90";

  const surfaceCls = isSkyTheme
    ? isSkyMinimal
      ? "bg-white/[0.03] border-white/[0.06]"
      : "bg-[#181B20] border-white/[0.07]"
    : "bg-slate-950/75 border-slate-800/90";

  return (
    <div
      className="fixed inset-0 z-[105] bg-black/85 sm:backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 animate-fadeIn"
      onClick={() => {
        onStopSegment();
        onClose();
      }}
    >
      <div
        className={`text-white rounded-3xl max-w-xl w-full max-h-[92dvh] flex flex-col shadow-2xl animate-scaleUp text-right overflow-hidden ${panelBg}`}
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        {/* Compact Header */}
        <div
          className={`flex items-center justify-between px-4 sm:px-5 py-3 border-b shrink-0 gap-3 ${
            isSkyTheme ? "border-white/[0.07]" : "border-slate-800"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${
                isSkyTheme
                  ? "bg-[#5EC6F2]/15 border-[#5EC6F2]/30 text-[#5EC6F2]"
                  : "bg-sky-500/15 border-sky-500/35 text-sky-300"
              }`}
            >
              <Scissors className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex items-baseline gap-2">
              <h3 className="font-bold text-white text-sm sm:text-base">تقطيع الجملة</h3>
              <span className="text-[11px] text-slate-400 tabular-nums">{segmentDuration.toFixed(1)}ث</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onStopSegment();
              onClose();
            }}
            className={`w-8 h-8 flex items-center justify-center text-slate-400 hover:text-white rounded-xl transition-colors cursor-pointer shrink-0 ${
              isSkyTheme ? "hover:bg-white/[0.08]" : "hover:bg-slate-800"
            }`}
            title="إغلاق"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-3.5 sm:p-4 space-y-3 overflow-y-auto flex-1 min-h-0">
          {/* Zone 1: Integrated Micro Control Rail + Waveform */}
          <div className={`p-2.5 sm:p-3 rounded-2xl border space-y-2 ${surfaceCls}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                اسحب الحواف أو الفاصل، واضغط للاستماع
              </span>
              <div className="text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 flex items-center gap-1 shrink-0" dir="ltr">
                <span ref={playheadTextRef} className="text-white font-bold">
                  00:00.0
                </span>
                <span>/</span>
                <span>{formatRelTime(segmentDuration)}</span>
              </div>
            </div>

            <div
              className={`rounded-xl overflow-hidden border ${
                isSkyTheme ? "bg-[#101215] border-white/[0.08]" : "bg-slate-950/90 border-slate-800"
              }`}
            >
              {/* Sleek 26px live-synced micro control rail (aligned to padX=10px canvas width) */}
              <div className="h-[26px] border-b border-white/[0.06] bg-white/[0.02] px-[10px]">
                <div className="relative w-full h-full" dir="ltr">
                  {pieces.map((p, idx) => {
                    const palette = PIECE_PALETTE[idx % PIECE_PALETTE.length];
                    const midPct = Math.max(
                      2,
                      Math.min(98, (((p.startOffset + p.endOffset) / 2) / segmentDuration) * 100)
                    );
                    const isThisPlaying = playingMode === idx && isPlaying;
                    return (
                      <button
                        key={`rail-play-${p.id}`}
                        ref={(el) => {
                          pieceCtrlRefs.current[idx] = el;
                        }}
                        type="button"
                        onClick={() => playPiece(idx)}
                        style={{
                          left: `${midPct.toFixed(3)}%`,
                          ...(isThisPlaying
                            ? { backgroundColor: palette.hex, borderColor: palette.hex }
                            : { borderColor: `${palette.hex}66` })
                        }}
                        className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[20px] h-[20px] rounded-full flex items-center justify-center transition-colors cursor-pointer border z-10 ${
                          isThisPlaying
                            ? "text-slate-950"
                            : "bg-slate-900/90 hover:bg-slate-800"
                        }`}
                        title={isThisPlaying ? "إيقاف" : `استماع للمقطع ${idx + 1}`}
                      >
                        {isThisPlaying ? (
                          <Square className="w-2 h-2 fill-current" />
                        ) : (
                          <Play
                            className="w-2.5 h-2.5 fill-current translate-x-[0.5px]"
                            style={{ color: palette.hex }}
                          />
                        )}
                      </button>
                    );
                  })}

                  {pieces.slice(0, -1).map((p, idx) => {
                    const nextP = pieces[idx + 1];
                    const leftPal = PIECE_PALETTE[idx % PIECE_PALETTE.length];
                    const isLinked = Math.abs(p.endOffset - nextP.startOffset) <= LINK_EPSILON;
                    const cutMidPct = Math.max(
                      2,
                      Math.min(98, (((p.endOffset + nextP.startOffset) / 2) / segmentDuration) * 100)
                    );
                    return (
                      <button
                        key={`rail-link-${p.id}`}
                        ref={(el) => {
                          cutCtrlRefs.current[idx] = el;
                        }}
                        type="button"
                        onClick={() => handleToggleBoundaryLink(idx)}
                        style={{
                          left: `${cutMidPct.toFixed(3)}%`,
                          ...(isLinked
                            ? {
                                backgroundColor: `${leftPal.hex}14`,
                                borderColor: `${leftPal.hex}4d`,
                                color: `${leftPal.hex}bf`
                              }
                            : {
                                backgroundColor: "transparent",
                                borderColor: `${leftPal.hex}24`,
                                color: `${leftPal.hex}59`
                              })
                        }}
                        className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[16px] h-[16px] rounded-full flex items-center justify-center transition-colors cursor-pointer border z-20 ${
                          isLinked ? "opacity-75 hover:opacity-100" : "opacity-45 hover:opacity-75"
                        }`}
                        title={
                          isLinked
                            ? "مرتبط: اضغط لفك الارتباط"
                            : "مفكوك: اضغط لإعادة الربط"
                        }
                      >
                        {isLinked ? (
                          <Link2 className="w-2.5 h-2.5" />
                        ) : (
                          <Unlink2 className="w-2 h-2" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                ref={containerRef}
                dir="ltr"
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                style={{ contain: "strict", touchAction: "none" }}
                className="relative w-full h-[88px] cursor-ew-resize select-none"
                title="اسحب الفاصل أو حافة البداية/النهاية، أو اضغط للاستماع"
              >
                <canvas ref={canvasRef} className="block w-full h-full pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Zone 2: Clean Inline Sentence Highlighter (1-tap word split, zero pill boxes) */}
          {liveWords.length > 1 && (() => {
            const safeActivePiece = Math.max(0, Math.min(pieces.length - 1, activePieceIndex));
            const activePal = PIECE_PALETTE[safeActivePiece % PIECE_PALETTE.length];
            const focusHint =
              safeActivePiece === 0
                ? "اضغط على آخر كلمة لهذا المقطع"
                : safeActivePiece === pieces.length - 1
                ? "اضغط على أول كلمة لهذا المقطع"
                : "اضغط قبل المقطع لتوسيع بدايته أو داخله/بعده لتحديد نهايته";

            return (
              <div className={`px-3 py-2.5 rounded-2xl border space-y-2 select-none ${surfaceCls}`}>
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-4 h-4 rounded-full ${activePal.badge} text-slate-950 font-black text-[9.5px] inline-flex items-center justify-center shrink-0 tabular-nums`}
                    >
                      {safeActivePiece + 1}
                    </span>
                    <span className="truncate">{focusHint}</span>
                  </span>
                </div>
                <div
                  className="flex flex-wrap items-center gap-x-1 gap-y-1.5 leading-relaxed select-none"
                  dir={detectDirection(cue.text)}
                >
                  {liveWords.map((item, wIdx) => {
                    const palette = PIECE_PALETTE[item.pieceIdx % PIECE_PALETTE.length];
                    const isFocusedWord = item.pieceIdx === safeActivePiece;
                    const nextItem = liveWords[wIdx + 1];
                    const isBoundaryHere = nextItem !== undefined && nextItem.pieceIdx !== item.pieceIdx;

                    return (
                      <React.Fragment key={`${item.word}-${wIdx}`}>
                        <button
                          type="button"
                          onClick={() => handleTapWordCut(item.globalIdx)}
                          style={{
                            backgroundColor: isFocusedWord ? `${palette.hex}36` : `${palette.hex}16`,
                            borderBottomColor: isFocusedWord ? palette.hex : `${palette.hex}99`
                          }}
                          className={`px-1.5 py-[2px] rounded-t-md border-b-2 text-[13px] sm:text-sm font-medium hover:brightness-125 active:scale-[0.98] transition-all cursor-pointer select-none ${
                            isFocusedWord ? "text-white" : "text-slate-200"
                          }`}
                        >
                          {item.word}
                        </button>
                        {isBoundaryHere && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveCutIndex(item.pieceIdx);
                              setActivePieceIndex(item.pieceIdx);
                            }}
                            className="inline-flex items-center justify-center mx-0.5 text-slate-200 hover:text-white select-none shrink-0 cursor-pointer"
                            title={`موضع فصل المقطع ${item.pieceIdx + 1}`}
                          >
                            <Scissors className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Zone 3: Unified Clean Piece List (no nested cards, micro play circles, auto-fit text) */}
          <div className="space-y-1.5">
            <div
              className={`rounded-2xl border overflow-hidden divide-y ${
                isSkyTheme
                  ? "bg-[#181B20]/70 border-white/[0.07] divide-white/[0.06]"
                  : "bg-slate-950/60 border-slate-800 divide-slate-800/80"
              }`}
            >
              {pieces.map((piece, idx) => {
                const palette = PIECE_PALETTE[idx % PIECE_PALETTE.length];
                const dur = Math.max(0, roundCenti(piece.endOffset - piece.startOffset));
                const isActive = idx === activePieceIndex;
                const isThisPlaying = playingMode === idx && isPlaying;

                return (
                  <div
                    key={piece.id}
                    onClick={() => setActivePieceIndex(idx)}
                    style={
                      isActive
                        ? {
                            backgroundColor: `${palette.hex}14`,
                            boxShadow: `inset -3px 0 0 ${palette.hex}`
                          }
                        : undefined
                    }
                    className={`px-3 py-2.5 transition-colors cursor-pointer space-y-1.5 ${
                      isActive ? "" : "hover:bg-white/[0.015]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-4.5 h-4.5 rounded-full ${palette.badge} text-slate-950 font-black text-[10px] flex items-center justify-center shrink-0 tabular-nums`}
                        >
                          {idx + 1}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-200 tabular-nums shrink-0">
                          {dur.toFixed(1)}ث
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono tabular-nums truncate" dir="ltr">
                          {formatRelTime(piece.startOffset)} – {formatRelTime(piece.endOffset)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => playPiece(idx)}
                          style={
                            isThisPlaying
                              ? { backgroundColor: palette.hex, borderColor: palette.hex }
                              : { borderColor: `${palette.hex}55` }
                          }
                          className={`w-6 h-6 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                            isThisPlaying ? "text-slate-950" : "bg-white/[0.04] hover:bg-white/[0.1]"
                          }`}
                          title={isThisPlaying ? "إيقاف" : `استماع للمقطع ${idx + 1}`}
                        >
                          {isThisPlaying ? (
                            <Square className="w-2.5 h-2.5 fill-current" />
                          ) : (
                            <Play
                              className="w-2.5 h-2.5 fill-current translate-x-[0.5px]"
                              style={{ color: palette.hex }}
                            />
                          )}
                        </button>

                        {pieces.length > 2 && (
                          <button
                            type="button"
                            onClick={() => handleRemovePiece(idx)}
                            className="w-6 h-6 flex items-center justify-center rounded-full text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                            title="دمج / حذف"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <AutoResizeTextarea
                      value={piece.text}
                      onFocus={() => setActivePieceIndex(idx)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPieces((prev) => prev.map((p, i) => (i === idx ? { ...p, text: val } : p)));
                        if (errorMsg) setErrorMsg(null);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      dir={detectDirection(piece.text || cue.text)}
                      placeholder={`نص المقطع ${idx + 1}...`}
                      className="w-full bg-transparent text-[13px] sm:text-sm font-medium text-white placeholder-slate-500 leading-relaxed focus:outline-hidden px-1 py-0.5 rounded-md focus:bg-white/[0.04]"
                    />
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleAddPiece}
              className="w-full py-1.5 text-[11px] font-bold text-slate-400 hover:text-sky-400 transition-colors flex items-center justify-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>إضافة فاصل تقسيم آخر</span>
            </button>
          </div>

          {/* Validation Error */}
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Clean Symmetrical Footer */}
        <div
          className={`px-4 sm:px-5 py-3 border-t shrink-0 space-y-2.5 ${
            isSkyTheme ? "border-white/[0.07]" : "border-slate-800"
          }`}
        >
          {secondaryTrackLabel && (
            <button
              type="button"
              onClick={() => setSyncSecondary(!syncSecondary)}
              className="w-full flex items-center justify-between gap-2 text-xs text-slate-300 hover:text-white cursor-pointer"
            >
              <span className="truncate">مزامنة الترجمة الثانية ({secondaryTrackLabel})</span>
              <span
                className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                  syncSecondary
                    ? isSkyTheme
                      ? "bg-[#5EC6F2] border-[#5EC6F2] text-[#0E171D]"
                      : "bg-sky-600 border-sky-500 text-white"
                    : "border-slate-600 bg-transparent"
                }`}
              >
                {syncSecondary && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSave}
              className={`h-10 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                isSkyTheme
                  ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                  : "bg-sky-600 hover:bg-sky-500 text-white"
              }`}
            >
              <Scissors className="w-4 h-4" />
              <span>حفظ التقطيع ({pieces.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onStopSegment();
                onClose();
              }}
              className={`h-10 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                isSkyTheme
                  ? "bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
              }`}
            >
              إلغاء
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
