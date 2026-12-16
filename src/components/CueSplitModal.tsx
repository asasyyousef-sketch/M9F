import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Scissors,
  Play,
  Square,
  Plus,
  Trash2,
  Check,
  X,
  AlertCircle
} from "lucide-react";
import { SubtitleCue } from "../types";
import {
  MediaPlaybackSnapshot,
  PlaybackClockState,
  createPlaybackClockState,
  stepMonotonicPlaybackClock
} from "../utils/audioRecording";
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
  { hex: "#fbbf24", fill: "rgba(251, 191, 36, 0.14)", border: "border-amber-500/60", text: "text-amber-300", badge: "bg-amber-500" },
  { hex: "#a78bfa", fill: "rgba(167, 139, 250, 0.14)", border: "border-violet-500/60", text: "text-violet-300", badge: "bg-violet-500" },
  { hex: "#fb7185", fill: "rgba(251, 113, 133, 0.14)", border: "border-rose-500/60", text: "text-rose-300", badge: "bg-rose-500" }
];

const MIN_PIECE_SEC = 0.25;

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

  const originalWords = useMemo(
    () => cue.text.trim().split(/\s+/).filter(Boolean),
    [cue.text]
  );

  // Contiguous cut-points in seconds relative to cue.startTime (N pieces = N-1 cuts)
  const [cuts, setCuts] = useState<number[]>(() => [
    roundCenti(segmentDuration / 2)
  ]);

  const [texts, setTexts] = useState<string[]>(() => {
    const words = cue.text.trim().split(/\s+/).filter(Boolean);
    if (words.length <= 1) {
      return [cue.text.trim(), ""];
    }
    const splitAt = pickInitialWordSplitIndex(words);
    return [
      words.slice(0, splitAt).join(" "),
      words.slice(splitAt).join(" ")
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
              setCuts((prev) => (prev.length === 1 ? [candidate] : prev));
            }
          }
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [mediaUrl, cue.startTime, cue.endTime, segmentDuration]);

  // Derived contiguous ranges for each piece
  const pieceRanges = useMemo(() => {
    const count = cuts.length + 1;
    const result: Array<{ startOffset: number; endOffset: number }> = [];
    for (let i = 0; i < count; i++) {
      const startOffset = i === 0 ? 0 : cuts[i - 1];
      const endOffset = i === count - 1 ? segmentDuration : cuts[i];
      result.push({ startOffset, endOffset });
    }
    return result;
  }, [cuts, segmentDuration]);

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

  // Canvas & PLL Playhead state (60fps smooth with zero React re-renders)
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({ width: 0, height: 0, dpr: 1 });
  const playheadOffsetRef = useRef<number>(0);
  const playheadTextRef = useRef<HTMLSpanElement | null>(null);
  const clockRef = useRef<PlaybackClockState>(createPlaybackClockState(cue.startTime));
  const animRef = useRef<number | null>(null);

  const cutsRef = useRef(cuts);
  cutsRef.current = cuts;
  const activePieceIndexRef = useRef(activePieceIndex);
  activePieceIndexRef.current = activePieceIndex;
  const activeCutIndexRef = useRef(activeCutIndex);
  activeCutIndexRef.current = activeCutIndex;
  const peaksRef = useRef(peaks);
  peaksRef.current = peaks;

  // Dragging state: either dragging cut divider index or scrubbing playhead
  const dragCutIdxRef = useRef<number | null>(null);
  const dragCutPreviewRef = useRef<number | null>(null);
  const isScrubbingCanvasRef = useRef<boolean>(false);
  const activeRangeRef = useRef<{ minRel: number; maxRel: number } | null>(null);
  const seekLockRef = useRef<{ targetRel: number; preRel: number; startedAtMs: number; settled: boolean } | null>(null);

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
    // Exact slot division guarantees 1:1 alignment between bar centers and timeToX on every screen width
    const slotW = innerW / count;
    const gap = Math.min(2, slotW * 0.32);
    const barW = Math.max(1.2, slotW - gap);
    const radius = Math.min(barW / 2, 2);
    const topBand = 20;
    const waveTop = topBand + 5;
    const waveHeight = Math.max(24, height - waveTop - 8);
    const centerY = waveTop + waveHeight / 2;

    // Effective cuts (applying live drag preview without waiting for React state)
    const liveCuts = [...cutsRef.current];
    if (dragCutIdxRef.current !== null && dragCutPreviewRef.current !== null) {
      liveCuts[dragCutIdxRef.current] = dragCutPreviewRef.current;
    }

    const totalPieces = liveCuts.length + 1;
    const activePiece = Math.min(activePieceIndexRef.current, totalPieces - 1);

    const timeToX = (offsetSec: number) =>
      padX + Math.max(0, Math.min(1, offsetSec / segmentDuration)) * innerW;

    // 1. Background bands for each contiguous piece (extend outer edges cleanly to 0 and width)
    for (let i = 0; i < totalPieces; i++) {
      const pStart = i === 0 ? 0 : liveCuts[i - 1];
      const pEnd = i === totalPieces - 1 ? segmentDuration : liveCuts[i];
      const palette = PIECE_PALETTE[i % PIECE_PALETTE.length];
      const x1 = i === 0 ? 0 : timeToX(pStart);
      const x2 = i === totalPieces - 1 ? width : timeToX(pEnd);
      const w = Math.max(2, x2 - x1);

      ctx.fillStyle = palette.fill;
      ctx.globalAlpha = i === activePiece ? 1.0 : 0.45;
      ctx.fillRect(x1, 0, w, height);
      ctx.globalAlpha = 1.0;

      if (w >= 20) {
        ctx.fillStyle = i === activePiece ? palette.hex : "rgba(148, 163, 184, 0.72)";
        ctx.font = "bold 10px ui-monospace, SFMono-Regular, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(i + 1), x1 + w / 2, topBand / 2 + 1);
      }
    }

    // Subtle divider under top number strip
    ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
    ctx.fillRect(0, topBand, width, 1);

    // 2. Waveform bars colored strictly by exact bar center time vs liveCuts
    for (let i = 0; i < count; i++) {
      const slotLeft = padX + i * slotW;
      const x = slotLeft + gap * 0.5;
      const barTime = ((i + 0.5) / count) * segmentDuration;
      let owner = 0;
      while (owner < liveCuts.length && barTime > liveCuts[owner]) {
        owner++;
      }
      const palette = PIECE_PALETTE[owner % PIECE_PALETTE.length];
      ctx.fillStyle = palette.hex;
      ctx.globalAlpha = owner === activePiece ? 0.95 : 0.48;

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

    // 3. Draggable Cut Divider Lines (crisp white line + top grip handle)
    liveCuts.forEach((cutTime, cIdx) => {
      const cx = timeToX(cutTime);
      const isActiveCut = cIdx === activeCutIndexRef.current || cIdx === dragCutIdxRef.current;

      ctx.fillStyle = isActiveCut ? "#ffffff" : "rgba(248, 250, 252, 0.85)";
      ctx.fillRect(cx - 1.5, 0, 3, height);

      // Pill handle cleanly seated inside topBand
      const handleW = 18;
      const handleH = 14;
      const hx = Math.max(3, Math.min(width - handleW - 3, cx - handleW / 2));
      const hy = 3;

      ctx.fillStyle = isActiveCut ? "#38bdf8" : "#e2e8f0";
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(hx, hy, handleW, handleH, 4);
      } else {
        ctx.rect(hx, hy, handleW, handleH);
      }
      ctx.fill();

      ctx.fillStyle = "#0f172a";
      ctx.fillRect(hx + 6, hy + 3, 2, 8);
      ctx.fillRect(hx + 10, hy + 3, 2, 8);
    });

    // 4. Playhead Cursor (distinct warm amber cursor + small top marker so it never blends with white cut lines)
    const playX = timeToX(playheadOffsetRef.current);
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(playX - 1, topBand, 2, height - topBand);
    ctx.beginPath();
    ctx.moveTo(playX - 4, topBand);
    ctx.lineTo(playX + 4, topBand);
    ctx.lineTo(playX, topBand + 5);
    ctx.closePath();
    ctx.fill();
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
  }, [cuts, activePieceIndex, activeCutIndex, peaks, drawWaveform]);

  // Tight 1:1 playhead loop synchronized with real audio & active range boundaries
  useEffect(() => {
    if (!isPlaying) {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      const snap = getPlaybackSnapshot();
      const rawRel = snap.currentTime - cue.startTime;
      const activeRange = activeRangeRef.current;
      if (activeRange && rawRel >= activeRange.maxRel - 0.25) {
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

    if (!seekLockRef.current) {
      clockRef.current = createPlaybackClockState(getPlaybackSnapshot().currentTime);
    }

    let lastTextMs = 0;
    const tick = (now: number) => {
      const snap = getPlaybackSnapshot();
      const rawRel = snap.currentTime - cue.startTime;
      const lock = seekLockRef.current;
      let rel = playheadOffsetRef.current;

      if (lock && !lock.settled) {
        const movedNearTarget =
          !snap.seeking &&
          Math.abs(rawRel - lock.targetRel) <= 0.65 &&
          (Math.abs(rawRel - lock.preRel) > 0.03 || Math.abs(lock.targetRel - lock.preRel) <= 0.12);
        const timedOut = now - lock.startedAtMs > 450;

        if (movedNearTarget || timedOut) {
          lock.settled = true;
          const initialAbs =
            !snap.seeking && Math.abs(rawRel - lock.targetRel) <= 0.8
              ? snap.currentTime
              : cue.startTime + lock.targetRel;
          clockRef.current = createPlaybackClockState(initialAbs);
          rel = Math.max(0, Math.min(segmentDuration, initialAbs - cue.startTime));
        } else {
          rel = lock.targetRel;
        }
      } else {
        if (!snap.seeking && !snap.paused && Math.abs(snap.currentTime - clockRef.current.visualTime) > 0.15) {
          clockRef.current = createPlaybackClockState(snap.currentTime);
        }
        const effectiveAbs = stepMonotonicPlaybackClock(clockRef.current, snap, now);
        rel = effectiveAbs - cue.startTime;
      }

      const activeRange = activeRangeRef.current;
      const minBound = activeRange ? activeRange.minRel : 0;
      const maxBound = activeRange ? activeRange.maxRel : segmentDuration;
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
  }, [isPlaying, cue.startTime, segmentDuration, getPlaybackSnapshot, drawWaveform]);

  const offsetFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) {
      return { offset: 0, xPx: 0, padX: 12, innerW: 100 };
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

  const clampCutAtIndex = (cIdx: number, candidate: number): number => {
    const minBound = cIdx === 0 ? MIN_PIECE_SEC : cuts[cIdx - 1] + MIN_PIECE_SEC;
    const maxBound =
      cIdx === cuts.length - 1 ? segmentDuration - MIN_PIECE_SEC : cuts[cIdx + 1] - MIN_PIECE_SEC;
    return roundCenti(Math.max(minBound, Math.min(maxBound, candidate)));
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}

    const { offset, xPx, padX, innerW } = offsetFromClientX(e.clientX);

    // Hit test all cut divider handles (generous 28px touch target)
    let hitCutIdx: number | null = null;
    let bestDist = 28;
    cuts.forEach((cutTime, idx) => {
      const cx = padX + (cutTime / segmentDuration) * innerW;
      const dist = Math.abs(xPx - cx);
      if (dist <= bestDist) {
        bestDist = dist;
        hitCutIdx = idx;
      }
    });

    if (hitCutIdx !== null) {
      dragCutIdxRef.current = hitCutIdx;
      dragCutPreviewRef.current = cuts[hitCutIdx];
      setActiveCutIndex(hitCutIdx);
      userTouchedCutRef.current = true;
    } else {
      isScrubbingCanvasRef.current = true;
      playheadOffsetRef.current = offset;
      if (playheadTextRef.current) playheadTextRef.current.textContent = formatRelTime(offset);
      drawWaveform();
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const { offset } = offsetFromClientX(e.clientX);

    if (dragCutIdxRef.current !== null) {
      e.preventDefault();
      const clamped = clampCutAtIndex(dragCutIdxRef.current, offset);
      dragCutPreviewRef.current = clamped;
      drawWaveform();
      return;
    }

    if (isScrubbingCanvasRef.current) {
      e.preventDefault();
      playheadOffsetRef.current = offset;
      if (playheadTextRef.current) playheadTextRef.current.textContent = formatRelTime(offset);
      drawWaveform();
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    if (dragCutIdxRef.current !== null) {
      const idx = dragCutIdxRef.current;
      const finalVal = dragCutPreviewRef.current;
      dragCutIdxRef.current = null;
      dragCutPreviewRef.current = null;
      if (finalVal !== null) {
        setCuts((prev) => prev.map((c, i) => (i === idx ? finalVal : c)));
        setErrorMsg(null);
      }
      drawWaveform();
      return;
    }

    if (isScrubbingCanvasRef.current) {
      isScrubbingCanvasRef.current = false;
      const { offset } = offsetFromClientX(e.clientX);
      const absTarget = cue.startTime + offset;
      const nowMs = performance.now();
      const preRel = getPlaybackSnapshot().currentTime - cue.startTime;
      activeRangeRef.current = { minRel: 0, maxRel: segmentDuration };
      seekLockRef.current = { targetRel: offset, preRel, startedAtMs: nowMs, settled: false };
      clockRef.current = createPlaybackClockState(absTarget);
      setPlayingMode("full");
      onPlaySegment(absTarget, cue.endTime);
    }
  };

  // Playback helpers
  const playPiece = (idx: number) => {
    const range = pieceRanges[idx];
    if (!range) return;
    setActivePieceIndex(idx);
    if (playingMode === idx && isPlaying) {
      onStopSegment();
      setPlayingMode("none");
      return;
    }
    const absStart = cue.startTime + range.startOffset;
    const absEnd = cue.startTime + range.endOffset;
    const nowMs = performance.now();
    const preRel = getPlaybackSnapshot().currentTime - cue.startTime;
    activeRangeRef.current = { minRel: range.startOffset, maxRel: range.endOffset };
    seekLockRef.current = { targetRel: range.startOffset, preRel, startedAtMs: nowMs, settled: false };
    clockRef.current = createPlaybackClockState(absStart);
    playheadOffsetRef.current = range.startOffset;
    if (playheadTextRef.current) playheadTextRef.current.textContent = formatRelTime(range.startOffset);
    drawWaveform();
    setPlayingMode(idx);
    onPlaySegment(absStart, absEnd);
  };

  const playFullCue = () => {
    if (playingMode === "full" && isPlaying) {
      onStopSegment();
      setPlayingMode("none");
      return;
    }
    const nowMs = performance.now();
    const preRel = getPlaybackSnapshot().currentTime - cue.startTime;
    activeRangeRef.current = { minRel: 0, maxRel: segmentDuration };
    seekLockRef.current = { targetRel: 0, preRel, startedAtMs: nowMs, settled: false };
    clockRef.current = createPlaybackClockState(cue.startTime);
    playheadOffsetRef.current = 0;
    if (playheadTextRef.current) playheadTextRef.current.textContent = formatRelTime(0);
    drawWaveform();
    setPlayingMode("full");
    onPlaySegment(cue.startTime, cue.endTime);
  };

  // Live 1-tap cut at current playhead position
  const handleCutAtPlayhead = () => {
    const target = clampCutAtIndex(activeCutIndex, playheadOffsetRef.current);
    userTouchedCutRef.current = true;
    setCuts((prev) => prev.map((c, i) => (i === activeCutIndex ? target : c)));
    setErrorMsg(null);
  };

  // Add an extra piece by splitting the longest piece in half
  const handleAddPiece = () => {
    let longestIdx = 0;
    let longestDur = -1;
    pieceRanges.forEach((r, i) => {
      const dur = r.endOffset - r.startOffset;
      if (dur > longestDur) {
        longestDur = dur;
        longestIdx = i;
      }
    });

    if (longestDur < MIN_PIECE_SEC * 2) {
      setErrorMsg("المدة المتبقية قصيرة جداً لإضافة مقطع آخر.");
      return;
    }

    const targetRange = pieceRanges[longestIdx];
    const midCut = roundCenti((targetRange.startOffset + targetRange.endOffset) / 2);
    userTouchedCutRef.current = true;

    setCuts((prev) => {
      const next = [...prev];
      next.splice(longestIdx, 0, midCut);
      return next;
    });

    setTexts((prev) => {
      const next = [...prev];
      const words = (next[longestIdx] || "").trim().split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        const splitAt = Math.ceil(words.length / 2);
        next.splice(
          longestIdx,
          1,
          words.slice(0, splitAt).join(" "),
          words.slice(splitAt).join(" ")
        );
      } else {
        next.splice(longestIdx + 1, 0, "");
      }
      return next;
    });

    setActiveCutIndex(longestIdx);
    setActivePieceIndex(longestIdx + 1);
    setErrorMsg(null);
  };

  const handleRemovePiece = (idx: number) => {
    if (texts.length <= 2) return;
    userTouchedCutRef.current = true;
    const cutToRemove = idx === 0 ? 0 : idx - 1;
    setCuts((prev) => prev.filter((_, i) => i !== cutToRemove));
    setTexts((prev) => {
      const next = [...prev];
      const removedText = next[idx].trim();
      const mergeIntoIdx = idx === 0 ? 1 : idx - 1;
      if (removedText) {
        next[mergeIntoIdx] = [next[mergeIntoIdx].trim(), removedText].filter(Boolean).join(" ");
      }
      next.splice(idx, 1);
      return next;
    });
    setActivePieceIndex((prev) => Math.max(0, Math.min(prev, texts.length - 2)));
    setActiveCutIndex((prev) => Math.max(0, Math.min(prev, Math.max(0, cuts.length - 2))));
    setErrorMsg(null);
  };

  // Word assignment range across originalWords for live visual highlighting
  const wordAssignmentRange = useMemo(() => {
    const ranges: Array<{ start: number; end: number }> = [];
    let cursor = 0;
    for (let i = 0; i < texts.length; i++) {
      const pWords = texts[i].trim().split(/\s+/).filter(Boolean);
      if (pWords.length === 0) {
        ranges.push({ start: cursor, end: cursor - 1 });
        continue;
      }
      const start = cursor;
      const end = Math.min(originalWords.length - 1, cursor + pWords.length - 1);
      ranges.push({ start, end });
      cursor = end + 1;
    }
    return ranges;
  }, [texts, originalWords]);

  // 1-tap word cut: sets the split right AFTER wordIdx
  const handleTapWordCut = (wordIdx: number) => {
    if (originalWords.length <= 1) return;
    const targetPiece = texts.length === 2 ? 0 : Math.min(activePieceIndex, texts.length - 2);
    const prevEnd = targetPiece > 0 ? wordAssignmentRange[targetPiece - 1]?.end ?? -1 : -1;
    const startWord = Math.min(originalWords.length - 1, Math.max(0, prevEnd + 1));

    // Preserve words owned by pieces after targetPiece + 1 (if any)
    const downstreamStart =
      targetPiece + 2 < texts.length
        ? wordAssignmentRange[targetPiece + 2]?.start ?? originalWords.length
        : originalWords.length;
    const upperLimit =
      downstreamStart > startWord + 1 && wordIdx < downstreamStart
        ? downstreamStart - 1
        : originalWords.length - (texts.length - targetPiece);

    const maxEndWord = Math.max(startWord, Math.min(originalWords.length - 1, upperLimit));
    const endWord = Math.max(startWord, Math.min(maxEndWord, wordIdx));

    const chosenText = originalWords.slice(startWord, endWord + 1).join(" ");
    const nextEnd =
      endWord < downstreamStart ? downstreamStart : originalWords.length;
    const nextText = originalWords.slice(endWord + 1, nextEnd).join(" ");

    setTexts((prev) =>
      prev.map((t, idx) => {
        if (idx === targetPiece) return chosenText;
        if (idx === targetPiece + 1) return nextText;
        return t;
      })
    );
    setErrorMsg(null);
  };

  // Validate & Save split cues
  const handleSave = () => {
    if (texts.length < 2) {
      setErrorMsg("يجب تقسيم الجملة إلى مقطعين على الأقل.");
      return;
    }

    for (let i = 0; i < texts.length; i++) {
      if (!texts[i].trim()) {
        setErrorMsg(`يرجى التأكد من وجود نص في المقطع رقم (${i + 1}).`);
        setActivePieceIndex(i);
        return;
      }
      const dur = pieceRanges[i].endOffset - pieceRanges[i].startOffset;
      if (dur < 0.15) {
        setErrorMsg(`مدة المقطع رقم (${i + 1}) قصيرة جداً.`);
        setActivePieceIndex(i);
        return;
      }
    }

    const baseStamp = Date.now();
    const newCues: SubtitleCue[] = texts
      .map((text, idx) => {
        const range = pieceRanges[idx];
        const absStart = Math.max(0, roundCenti(cue.startTime + range.startOffset));
        const absEnd = Math.max(roundCenti(absStart + 0.2), roundCenti(cue.startTime + range.endOffset));
        return {
          id: `${cue.id}-split-${idx + 1}-${baseStamp}`,
          startTime: absStart,
          endTime: absEnd,
          text: text.trim(),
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
          {/* Zone 1: Waveform + Single-Line Toolbar */}
          <div className={`p-2.5 sm:p-3 rounded-2xl border space-y-2 ${surfaceCls}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={playFullCue}
                  className={`h-8 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                    isSkyTheme
                      ? playingMode === "full" && isPlaying
                        ? "bg-[#5EC6F2] text-[#0E171D]"
                        : "bg-white/[0.08] hover:bg-white/[0.13] text-[#5EC6F2]"
                      : playingMode === "full" && isPlaying
                      ? "bg-sky-600 text-white"
                      : "bg-slate-800 hover:bg-slate-700 text-sky-300"
                  }`}
                >
                  {playingMode === "full" && isPlaying ? (
                    <Square className="w-3 h-3 fill-current" />
                  ) : (
                    <Play className="w-3 h-3 fill-current" />
                  )}
                  <span>{playingMode === "full" && isPlaying ? "إيقاف" : "تشغيل الكل"}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCutAtPlayhead}
                  className={`h-8 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer border shrink-0 ${
                    isSkyTheme
                      ? "bg-amber-400/10 hover:bg-amber-400/20 text-amber-300 border-amber-400/25"
                      : "bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border-amber-500/30"
                  }`}
                  title="نقل الفاصل إلى مكان المؤشر الأصفر الحالي"
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>قص عند المؤشر</span>
                </button>
              </div>

              <div className="text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 flex items-center gap-1 shrink-0" dir="ltr">
                <span ref={playheadTextRef} className="text-amber-300 font-bold">
                  00:00.0
                </span>
                <span>/</span>
                <span>{formatRelTime(segmentDuration)}</span>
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
              className={`relative w-full h-24 rounded-xl overflow-hidden border cursor-ew-resize select-none ${
                isSkyTheme ? "bg-[#101215] border-white/[0.08]" : "bg-slate-950/90 border-slate-800"
              }`}
              title="اسحب الفاصل لتحديد نقطة القص، أو اضغط في أي مكان للاستماع"
            >
              <canvas ref={canvasRef} className="block w-full h-full pointer-events-none" />
            </div>
          </div>

          {/* Zone 2: Fluid Word Strip (1-tap text split) */}
          {originalWords.length > 1 && (
            <div className={`px-3 py-2.5 rounded-2xl border space-y-2 ${surfaceCls}`}>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  اضغط على آخر كلمة للمقطع {texts.length === 2 ? "الأول" : activePieceIndex + 1} لتحديد النص:
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 leading-relaxed" dir={detectDirection(cue.text)}>
                {originalWords.map((word, wIdx) => {
                  let ownerIdx = -1;
                  for (let pIdx = 0; pIdx < wordAssignmentRange.length; pIdx++) {
                    const r = wordAssignmentRange[pIdx];
                    if (wIdx >= r.start && wIdx <= r.end) {
                      ownerIdx = pIdx;
                      break;
                    }
                  }
                  const ownerPalette = ownerIdx >= 0 ? PIECE_PALETTE[ownerIdx % PIECE_PALETTE.length] : null;
                  const isLastInPiece =
                    ownerIdx >= 0 && wordAssignmentRange[ownerIdx]?.end === wIdx && ownerIdx < texts.length - 1;

                  return (
                    <React.Fragment key={`${word}-${wIdx}`}>
                      <button
                        type="button"
                        onClick={() => handleTapWordCut(wIdx)}
                        className="px-2 py-0.5 rounded-lg text-xs sm:text-[13px] font-medium text-slate-100 hover:brightness-125 transition-all cursor-pointer border"
                        style={
                          ownerPalette
                            ? {
                                backgroundColor: ownerPalette.fill,
                                borderColor: `${ownerPalette.hex}55`
                              }
                            : {
                                backgroundColor: "rgba(255,255,255,0.04)",
                                borderColor: "rgba(255,255,255,0.08)"
                              }
                        }
                      >
                        {word}
                      </button>
                      {isLastInPiece && (
                        <span
                          className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-white/10 text-slate-200 select-none shrink-0"
                          title="موضع فصل النص"
                        >
                          <Scissors className="w-3 h-3" />
                        </span>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          )}

          {/* Zone 3: Clean Piece Cards */}
          <div className="space-y-2">
            {texts.map((pieceText, idx) => {
              const palette = PIECE_PALETTE[idx % PIECE_PALETTE.length];
              const range = pieceRanges[idx];
              const dur = Math.max(0, roundCenti(range.endOffset - range.startOffset));
              const isActive = idx === activePieceIndex;
              const isThisPlaying = playingMode === idx && isPlaying;

              return (
                <div
                  key={`piece-${idx}`}
                  onClick={() => setActivePieceIndex(idx)}
                  className={`p-2.5 rounded-2xl border transition-colors cursor-pointer space-y-1.5 ${
                    isSkyTheme
                      ? isActive
                        ? `bg-[#181B20] ${palette.border}`
                        : "bg-[#181B20]/60 border-white/[0.06] hover:border-white/[0.14]"
                      : isActive
                      ? `bg-slate-950/90 ${palette.border}`
                      : "bg-slate-950/45 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-md ${palette.badge} text-slate-950 font-black text-[11px] flex items-center justify-center shrink-0 tabular-nums`}
                      >
                        {idx + 1}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-200 tabular-nums shrink-0">
                        {dur.toFixed(1)}ث
                      </span>
                      <span className="text-[10.5px] text-slate-500 font-mono tabular-nums truncate" dir="ltr">
                        {formatRelTime(range.startOffset)} – {formatRelTime(range.endOffset)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => playPiece(idx)}
                        className={`h-7 px-2.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                          isSkyTheme
                            ? isThisPlaying
                              ? "bg-[#5EC6F2] text-[#0E171D]"
                              : "bg-white/[0.07] hover:bg-white/[0.12] text-[#5EC6F2]"
                            : isThisPlaying
                            ? "bg-sky-600 text-white"
                            : "bg-slate-800 hover:bg-slate-700 text-sky-300"
                        }`}
                        title={isThisPlaying ? "إيقاف" : `استماع للمقطع ${idx + 1}`}
                      >
                        {isThisPlaying ? (
                          <Square className="w-2.5 h-2.5 fill-current" />
                        ) : (
                          <Play className="w-2.5 h-2.5 fill-current" />
                        )}
                        <span>{isThisPlaying ? "إيقاف" : "استماع"}</span>
                      </button>

                      {texts.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemovePiece(idx)}
                          className="w-7 h-7 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                          title="دمج / حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <textarea
                    rows={2}
                    value={pieceText}
                    onFocus={() => setActivePieceIndex(idx)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTexts((prev) => prev.map((t, i) => (i === idx ? val : t)));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    dir={detectDirection(pieceText || cue.text)}
                    placeholder={`نص المقطع ${idx + 1}...`}
                    className={`w-full text-xs sm:text-sm font-medium px-2.5 py-1.5 rounded-xl text-white placeholder-slate-500 resize-none leading-relaxed focus:outline-hidden border ${
                      isSkyTheme
                        ? "bg-[#101215] border-white/[0.08] focus:border-[#5EC6F2]"
                        : "bg-slate-900 border-slate-800 focus:border-sky-500"
                    }`}
                  />
                </div>
              );
            })}

            <button
              type="button"
              onClick={handleAddPiece}
              className="w-full py-1 text-[11px] font-bold text-slate-400 hover:text-sky-400 transition-colors flex items-center justify-center gap-1 cursor-pointer"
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
              <span>حفظ التقطيع ({texts.length})</span>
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
