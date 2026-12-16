import React, { useState, useEffect, useRef, useCallback } from "react";
import { Clock, Play, Square, Check, X, MapPin, AlertCircle } from "lucide-react";
import { SubtitleCue } from "../types";
import { MediaPlaybackSnapshot } from "../utils/audioRecording";
import { formatSecondsToClock, parseTimeToSeconds } from "../utils/subtitleParser";
import {
  getMediaSegmentPeaks,
  generateSimulatedPeaks
} from "./ShadowingStudioModal";

interface CleanCueEditorModalProps {
  cue: SubtitleCue;
  mediaUrl?: string;
  mediaDuration?: number;
  activeTrackLabel: string;
  secondaryTrackLabel?: string;
  currentTime: number;
  initialSyncSecondary: boolean;
  isPlaying?: boolean;
  getPlaybackSnapshot?: () => MediaPlaybackSnapshot;
  onPlaySegment?: (startTime: number, endTime: number) => void;
  onStopSegment?: () => void;
  onSave: (updatedCue: SubtitleCue, syncSecondary: boolean) => void;
  onClose: () => void;
  onPreview?: (start: number, end: number) => void;
  playerTheme?: "classic" | "sky_studio" | "sky_minimal";
}

const MIN_CUE_DUR = 0.2;
const PEAK_COUNT = 72;

type DragTarget = "start" | "end" | "scrub";

function roundCenti(n: number): number {
  return Math.round(n * 100) / 100;
}

function detectDirection(text: string): "rtl" | "ltr" {
  if (!text) return "ltr";
  const arabicRegex = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  return arabicRegex.test(text) ? "rtl" : "ltr";
}

const AutoResizeTextarea: React.FC<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
> = ({ value, className = "", ...props }) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  const fitHeight = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(38, el.scrollHeight)}px`;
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

export const CleanCueEditorModal: React.FC<CleanCueEditorModalProps> = ({
  cue,
  mediaUrl,
  mediaDuration,
  secondaryTrackLabel,
  currentTime,
  initialSyncSecondary,
  isPlaying = false,
  getPlaybackSnapshot,
  onPlaySegment,
  onStopSegment,
  onSave,
  onClose,
  onPreview,
  playerTheme = "classic"
}) => {
  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal";
  const isSkyMinimal = playerTheme === "sky_minimal";
  const maxMediaEnd = mediaDuration && mediaDuration > 0 ? mediaDuration : Number.POSITIVE_INFINITY;

  const [text, setText] = useState<string>(cue.text);
  const [startTime, setStartTime] = useState<number>(() => Math.max(0, roundCenti(cue.startTime)));
  const [endTime, setEndTime] = useState<number>(() =>
    Math.max(Math.max(0, roundCenti(cue.startTime)) + MIN_CUE_DUR, roundCenti(cue.endTime))
  );

  // Padded timeline window so user can visually pull start earlier or push end later
  const [windowRange, setWindowRange] = useState<{ start: number; end: number }>(() => {
    const cueDur = Math.max(0.4, cue.endTime - cue.startTime);
    const pad = Math.max(2.0, Math.min(3.5, cueDur * 0.55));
    const ws = Math.max(0, roundCenti(cue.startTime - pad));
    const we = Math.min(maxMediaEnd, Math.max(ws + 1.2, roundCenti(cue.endTime + pad)));
    return { start: ws, end: we };
  });

  const windowDur = Math.max(0.5, windowRange.end - windowRange.start);

  const [startInput, setStartInput] = useState<string>(() => formatSecondsToClock(cue.startTime));
  const [endInput, setEndInput] = useState<string>(() => formatSecondsToClock(cue.endTime));
  const [syncSecondary, setSyncSecondary] = useState<boolean>(initialSyncSecondary);
  const [inputError, setInputError] = useState<string | null>(null);
  const [peaks, setPeaks] = useState<number[]>(() => generateSimulatedPeaks(cue.text, PEAK_COUNT));

  // Load real waveform peaks for the active padded timeline window
  useEffect(() => {
    let cancelled = false;
    if (mediaUrl) {
      getMediaSegmentPeaks(mediaUrl, windowRange.start, windowRange.end, PEAK_COUNT).then((realPeaks) => {
        if (!cancelled && realPeaks.length > 0) {
          setPeaks(realPeaks);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [mediaUrl, windowRange.start, windowRange.end]);

  // Stop playback on unmount
  useEffect(() => {
    return () => {
      onStopSegment?.();
    };
  }, []);

  // Refs for 60fps canvas + hardware-locked playhead
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({ width: 0, height: 0, dpr: 1 });
  const playCtrlRef = useRef<HTMLButtonElement | null>(null);
  const playheadAbsRef = useRef<number>(startTime);
  const playheadTextRef = useRef<HTMLSpanElement | null>(null);
  const animRef = useRef<number | null>(null);

  const timesRef = useRef<{ start: number; end: number }>({ start: startTime, end: endTime });
  timesRef.current = { start: startTime, end: endTime };
  const windowRef = useRef(windowRange);
  windowRef.current = windowRange;
  const peaksRef = useRef(peaks);
  peaksRef.current = peaks;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const dragTargetRef = useRef<DragTarget | null>(null);
  const dragPreviewRef = useRef<{ start: number; end: number } | null>(null);
  const activePlayBoundsRef = useRef<{ minAbs: number; maxAbs: number } | null>(null);
  const seekLockRef = useRef<{ targetAbs: number; preAbs: number; startedAtMs: number; settled: boolean } | null>(null);
  const hwSyncRef = useRef<{ lastRawAbs: number; lastChangeMs: number }>({ lastRawAbs: 0, lastChangeMs: 0 });

  const syncPlayButtonPosition = useCallback(
    (s: number, e: number, winStart: number, winDur: number) => {
      const el = playCtrlRef.current;
      if (!el) return;
      const mid = (s + e) / 2;
      const pct = Math.max(3, Math.min(97, ((mid - winStart) / winDur) * 100));
      el.style.left = `${pct.toFixed(3)}%`;
    },
    []
  );

  const expandWindowIfNeeded = useCallback(
    (s: number, e: number) => {
      setWindowRange((prev) => {
        let nextStart = prev.start;
        let nextEnd = prev.end;
        const margin = 0.25;
        const step = 2.5;
        if (s <= prev.start + margin && prev.start > 0) {
          nextStart = Math.max(0, roundCenti(s - step));
        } else if (s < prev.start) {
          nextStart = Math.max(0, roundCenti(s - 1.5));
        }
        if (e >= prev.end - margin && prev.end < maxMediaEnd) {
          nextEnd = Math.min(maxMediaEnd, roundCenti(e + step));
        } else if (e > prev.end) {
          nextEnd = Math.min(maxMediaEnd, roundCenti(e + 1.5));
        }
        if (nextStart !== prev.start || nextEnd !== prev.end) {
          return { start: nextStart, end: Math.max(nextStart + 1.0, nextEnd) };
        }
        return prev;
      });
    },
    [maxMediaEnd]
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
    const count = barList.length || PEAK_COUNT;
    const slotW = innerW / count;
    const gap = Math.min(2, slotW * 0.32);
    const barW = Math.max(1.2, slotW - gap);
    const radius = Math.min(barW / 2, 2);
    const waveTop = 10;
    const waveHeight = Math.max(28, height - waveTop - 10);
    const centerY = waveTop + waveHeight / 2;

    const win = windowRef.current;
    const winDur = Math.max(0.5, win.end - win.start);
    const live = dragPreviewRef.current || timesRef.current;

    const timeToX = (absSec: number) =>
      padX + Math.max(0, Math.min(1, (absSec - win.start) / winDur)) * innerW;

    // 1. Selected cue highlight band
    const xStart = timeToX(live.start);
    const xEnd = timeToX(live.end);
    const bandW = Math.max(2, xEnd - xStart);
    ctx.fillStyle = "rgba(56, 189, 248, 0.14)";
    ctx.fillRect(xStart, 0, bandW, height);

    // 2. Waveform bars (Sky inside active cue, dimmed outside so speech boundaries stand out)
    for (let i = 0; i < count; i++) {
      const slotLeft = padX + i * slotW;
      const x = slotLeft + gap * 0.5;
      const barTime = win.start + ((i + 0.5) / count) * winDur;
      const isInside = barTime >= live.start && barTime <= live.end;

      if (isInside) {
        ctx.fillStyle = "#38bdf8";
        ctx.globalAlpha = 0.95;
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

    // 3. Sleek architectural start & end trim brackets
    const drawTrimBracket = (x: number, color: string, side: "start" | "end", isDragging: boolean) => {
      const tick = 5.5;
      const dir = side === "start" ? 1 : -1;
      ctx.strokeStyle = color;
      ctx.lineWidth = isDragging ? 2.4 : 1.9;
      ctx.globalAlpha = isDragging ? 1.0 : 0.88;
      ctx.beginPath();
      ctx.moveTo(x + dir * tick, 2.5);
      ctx.lineTo(x, 2.5);
      ctx.lineTo(x, height - 2.5);
      ctx.lineTo(x + dir * tick, height - 2.5);
      ctx.stroke();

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
      ctx.globalAlpha = 1.0;
    };

    drawTrimBracket(xStart, "#34d399", "start", dragTargetRef.current === "start");
    drawTrimBracket(xEnd, "#38bdf8", "end", dragTargetRef.current === "end");

    // 4. Moving White Playhead Cursor (visible ONLY while playing or scrubbing)
    if (isPlayingRef.current || dragTargetRef.current === "scrub") {
      const playX = timeToX(playheadAbsRef.current);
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
  }, []);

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
    syncPlayButtonPosition(startTime, endTime, windowRange.start, windowDur);
  }, [startTime, endTime, windowRange, windowDur, peaks, drawWaveform, syncPlayButtonPosition]);

  // 1:1 Hardware-locked playhead & instant boundary stop
  useEffect(() => {
    if (!isPlaying || !getPlaybackSnapshot) {
      if (animRef.current) cancelAnimationFrame(animRef.current);
      isPlayingRef.current = false;
      drawWaveform();
      return;
    }

    let lastTextMs = 0;
    const tick = (now: number) => {
      const snap = getPlaybackSnapshot();
      const rawAbs = snap.currentTime;
      const lock = seekLockRef.current;
      const activeBounds = activePlayBoundsRef.current;
      const minBound = activeBounds ? activeBounds.minAbs : timesRef.current.start;
      const maxBound = activeBounds ? activeBounds.maxAbs : timesRef.current.end;
      let abs = playheadAbsRef.current;

      if (lock && !lock.settled) {
        const movedNearTarget =
          !snap.seeking &&
          Math.abs(rawAbs - lock.targetAbs) <= 0.65 &&
          (Math.abs(rawAbs - lock.preAbs) > 0.03 || Math.abs(lock.targetAbs - lock.preAbs) <= 0.12);
        const timedOut = !snap.seeking && now - lock.startedAtMs > 500;
        const hardTimeout = now - lock.startedAtMs > 1200;

        if (movedNearTarget || timedOut || hardTimeout) {
          lock.settled = true;
          const base =
            !snap.seeking && Math.abs(rawAbs - lock.targetAbs) <= 0.85 ? rawAbs : lock.targetAbs;
          hwSyncRef.current = { lastRawAbs: base, lastChangeMs: now };
          abs = base;
        } else {
          abs = lock.targetAbs;
        }
      } else if (!snap.seeking && !snap.paused) {
        const rate = snap.playbackRate > 0 ? snap.playbackRate : 1;
        if (Math.abs(rawAbs - hwSyncRef.current.lastRawAbs) > 0.003) {
          hwSyncRef.current = { lastRawAbs: rawAbs, lastChangeMs: now };
          abs = rawAbs;
        } else {
          const microElapsed = Math.min(0.025, Math.max(0, (now - hwSyncRef.current.lastChangeMs) / 1000));
          abs = hwSyncRef.current.lastRawAbs + microElapsed * rate;
        }

        if (rawAbs >= maxBound - 0.012) {
          isPlayingRef.current = false;
          playheadAbsRef.current = maxBound;
          if (playheadTextRef.current) {
            playheadTextRef.current.textContent = formatSecondsToClock(maxBound);
          }
          drawWaveform();
          onStopSegment?.();
          animRef.current = null;
          return;
        }
      }

      abs = Math.max(minBound, Math.min(maxBound, abs));
      playheadAbsRef.current = abs;
      drawWaveform();

      if (playheadTextRef.current && now - lastTextMs >= 60) {
        lastTextMs = now;
        playheadTextRef.current.textContent = formatSecondsToClock(abs);
      }
      animRef.current = requestAnimationFrame(tick);
    };

    animRef.current = requestAnimationFrame(tick);
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [isPlaying, getPlaybackSnapshot, onStopSegment, drawWaveform]);

  const absFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const win = windowRef.current;
    const winD = Math.max(0.5, win.end - win.start);
    if (!rect || rect.width <= 0) {
      return { absSec: win.start, xPx: 0, padX: 10, innerW: 100 };
    }
    const padX = 10;
    const innerW = Math.max(20, rect.width - padX * 2);
    const xPx = clientX - rect.left;
    const frac = Math.max(0, Math.min(1, (xPx - padX) / innerW));
    return {
      absSec: roundCenti(win.start + frac * winD),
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

    const { absSec, xPx, padX, innerW } = absFromClientX(e.clientX);
    const win = windowRef.current;
    const winD = Math.max(0.5, win.end - win.start);
    const timeToX = (sec: number) => padX + ((sec - win.start) / winD) * innerW;

    const distStart = Math.abs(xPx - timeToX(startTime));
    const distEnd = Math.abs(xPx - timeToX(endTime));

    let hit: DragTarget = "scrub";
    if (distStart <= 24 && (distStart <= distEnd || distEnd > 24)) {
      hit = "start";
    } else if (distEnd <= 24) {
      hit = "end";
    }

    if (hit === "start" || hit === "end") {
      dragTargetRef.current = hit;
      dragPreviewRef.current = { start: startTime, end: endTime };
      drawWaveform();
    } else {
      dragTargetRef.current = "scrub";
      playheadAbsRef.current = absSec;
      if (playheadTextRef.current) {
        playheadTextRef.current.textContent = formatSecondsToClock(absSec);
      }
      drawWaveform();
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = dragTargetRef.current;
    if (!target) return;
    e.preventDefault();
    const { absSec } = absFromClientX(e.clientX);

    if (target === "scrub") {
      playheadAbsRef.current = absSec;
      if (playheadTextRef.current) {
        playheadTextRef.current.textContent = formatSecondsToClock(absSec);
      }
      drawWaveform();
      return;
    }

    const preview = dragPreviewRef.current;
    if (!preview) return;
    const win = windowRef.current;

    if (target === "start") {
      const maxS = roundCenti(preview.end - MIN_CUE_DUR);
      preview.start = roundCenti(Math.max(win.start, Math.min(maxS, absSec)));
      setStartInput(formatSecondsToClock(preview.start));
    } else if (target === "end") {
      const minE = roundCenti(preview.start + MIN_CUE_DUR);
      preview.end = roundCenti(Math.min(win.end, Math.max(minE, absSec)));
      setEndInput(formatSecondsToClock(preview.end));
    }

    drawWaveform();
    syncPlayButtonPosition(preview.start, preview.end, win.start, Math.max(0.5, win.end - win.start));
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

    if (target === "scrub") {
      const { absSec } = absFromClientX(e.clientX);
      const targetEnd = absSec < endTime - 0.1 ? endTime : Math.max(absSec + 0.25, windowRef.current.end);
      startAudioRange(absSec, targetEnd);
      return;
    }

    const finalPreview = dragPreviewRef.current;
    dragPreviewRef.current = null;
    if (finalPreview) {
      setStartTime(finalPreview.start);
      setEndTime(finalPreview.end);
      setStartInput(formatSecondsToClock(finalPreview.start));
      setEndInput(formatSecondsToClock(finalPreview.end));
      setInputError(null);
      expandWindowIfNeeded(finalPreview.start, finalPreview.end);
    }
    drawWaveform();
  };

  const startAudioRange = (absStart: number, absEnd: number) => {
    if (onPlaySegment && getPlaybackSnapshot) {
      const nowMs = performance.now();
      const preAbs = getPlaybackSnapshot().currentTime;
      activePlayBoundsRef.current = { minAbs: absStart, maxAbs: absEnd };
      seekLockRef.current = { targetAbs: absStart, preAbs, startedAtMs: nowMs, settled: false };
      hwSyncRef.current = { lastRawAbs: absStart, lastChangeMs: nowMs };
      playheadAbsRef.current = absStart;
      isPlayingRef.current = true;
      if (playheadTextRef.current) {
        playheadTextRef.current.textContent = formatSecondsToClock(absStart);
      }
      drawWaveform();
      onPlaySegment(absStart, absEnd);
    } else {
      onPreview?.(absStart, absEnd);
    }
  };

  const handleTogglePlayCue = () => {
    if (isPlaying && onStopSegment) {
      isPlayingRef.current = false;
      onStopSegment();
      drawWaveform();
      return;
    }
    startAudioRange(startTime, endTime);
  };

  const updateStartTime = (newSec: number) => {
    const validStart = Math.max(0, roundCenti(newSec));
    const validEnd = endTime <= validStart + MIN_CUE_DUR ? roundCenti(validStart + 0.5) : endTime;
    setStartTime(validStart);
    setEndTime(validEnd);
    setStartInput(formatSecondsToClock(validStart));
    setEndInput(formatSecondsToClock(validEnd));
    setInputError(null);
    expandWindowIfNeeded(validStart, validEnd);
  };

  const updateEndTime = (newSec: number) => {
    const validEnd = Math.max(roundCenti(startTime + MIN_CUE_DUR), roundCenti(newSec));
    setEndTime(validEnd);
    setEndInput(formatSecondsToClock(validEnd));
    setInputError(null);
    expandWindowIfNeeded(startTime, validEnd);
  };

  const handleStartInputChange = (val: string) => {
    setStartInput(val);
    const parsed = parseTimeToSeconds(val);
    if (parsed !== null && parsed >= 0) {
      const nextEnd = endTime <= parsed + MIN_CUE_DUR ? roundCenti(parsed + 0.5) : endTime;
      setStartTime(parsed);
      if (nextEnd !== endTime) {
        setEndTime(nextEnd);
        setEndInput(formatSecondsToClock(nextEnd));
      }
      setInputError(null);
      expandWindowIfNeeded(parsed, nextEnd);
    }
  };

  const handleEndInputChange = (val: string) => {
    setEndInput(val);
    const parsed = parseTimeToSeconds(val);
    if (parsed !== null && parsed >= 0) {
      const nextEnd = Math.max(startTime + MIN_CUE_DUR, parsed);
      setEndTime(nextEnd);
      setInputError(null);
      expandWindowIfNeeded(startTime, nextEnd);
    }
  };

  const handleStartBlur = () => {
    const parsed = parseTimeToSeconds(startInput);
    if (parsed !== null && parsed >= 0) {
      updateStartTime(parsed);
    } else {
      setStartInput(formatSecondsToClock(startTime));
    }
  };

  const handleEndBlur = () => {
    const parsed = parseTimeToSeconds(endInput);
    if (parsed !== null && parsed >= 0) {
      updateEndTime(parsed);
    } else {
      setEndInput(formatSecondsToClock(endTime));
    }
  };

  const handleSave = () => {
    const parsedStart = parseTimeToSeconds(startInput);
    const parsedEnd = parseTimeToSeconds(endInput);

    const finalStart = parsedStart !== null && parsedStart >= 0 ? parsedStart : startTime;
    let finalEnd = parsedEnd !== null && parsedEnd >= 0 ? parsedEnd : endTime;

    if (finalEnd <= finalStart) {
      finalEnd = finalStart + 0.5;
    }

    if (!text.trim()) {
      setInputError("يرجى كتابة نص للجملة قبل الحفظ");
      return;
    }

    onStopSegment?.();
    onSave(
      {
        ...cue,
        startTime: finalStart,
        endTime: finalEnd,
        text: text.trim()
      },
      syncSecondary
    );
  };

  const duration = Math.max(0, Math.round((endTime - startTime) * 10) / 10);
  const playMidPct = Math.max(
    3,
    Math.min(97, (((startTime + endTime) / 2 - windowRange.start) / windowDur) * 100)
  );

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
        onStopSegment?.();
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
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex items-baseline gap-2">
              <h3 className="font-bold text-white text-sm sm:text-base">تعديل الجملة</h3>
              <span className="text-[11px] text-slate-400 tabular-nums">{duration.toFixed(1)}ث</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onStopSegment?.();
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
          {/* Zone 1: Visual Audio Waveform + Drag Start/End Handles */}
          <div className={`p-2.5 sm:p-3 rounded-2xl border space-y-2.5 ${surfaceCls}`}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                اسحب حافتي البداية والنهاية لتحديد المقطع، واضغط للاستماع
              </span>
              <div
                className="text-[11px] sm:text-xs font-mono tabular-nums text-slate-400 flex items-center gap-1 shrink-0"
                dir="ltr"
              >
                <span ref={playheadTextRef} className="text-white font-bold">
                  {formatSecondsToClock(startTime)}
                </span>
              </div>
            </div>

            <div
              className={`rounded-xl overflow-hidden border ${
                isSkyTheme ? "bg-[#101215] border-white/[0.08]" : "bg-slate-950/90 border-slate-800"
              }`}
            >
              {/* Sleek 26px live-synced play button rail */}
              <div className="h-[26px] border-b border-white/[0.06] bg-white/[0.02] px-[10px]">
                <div className="relative w-full h-full" dir="ltr">
                  <button
                    ref={playCtrlRef}
                    type="button"
                    onClick={handleTogglePlayCue}
                    style={{
                      left: `${playMidPct.toFixed(3)}%`,
                      ...(isPlaying
                        ? { backgroundColor: "#38bdf8", borderColor: "#38bdf8" }
                        : { borderColor: "rgba(56, 189, 248, 0.42)" })
                    }}
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-[20px] h-[20px] rounded-full flex items-center justify-center transition-colors cursor-pointer border z-10 ${
                      isPlaying
                        ? "text-slate-950"
                        : "bg-slate-900/90 hover:bg-slate-800 text-[#38bdf8]"
                    }`}
                    title={isPlaying ? "إيقاف" : "استماع للمقطع"}
                  >
                    {isPlaying ? (
                      <Square className="w-2 h-2 fill-current" />
                    ) : (
                      <Play className="w-2.5 h-2.5 fill-current translate-x-[0.5px]" />
                    )}
                  </button>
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
                title="اسحب مقبض البداية أو النهاية، أو اضغط في أي موضع للاستماع"
              >
                <canvas ref={canvasRef} className="block w-full h-full pointer-events-none" />
              </div>
            </div>

            {/* Clean inline timing bar (Start · Duration · End) */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 pt-0.5 text-xs">
              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                <span className="w-2 h-2 rounded-full bg-[#34d399] shrink-0" />
                <span className="text-[11px] text-slate-400 shrink-0">البداية</span>
                <input
                  type="text"
                  value={startInput}
                  onChange={(e) => handleStartInputChange(e.target.value)}
                  onBlur={handleStartBlur}
                  dir="ltr"
                  className="w-[56px] sm:w-[66px] py-1 px-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.07] focus:bg-white/[0.09] border border-white/[0.08] focus:border-[#34d399] text-[#34d399] text-center font-mono font-bold text-[11px] tabular-nums focus:outline-hidden transition-colors"
                />
                <button
                  type="button"
                  onClick={() => updateStartTime(currentTime)}
                  className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#34d399] hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
                  title={`ضبط البداية على موضع التشغيل (${formatSecondsToClock(currentTime)})`}
                >
                  <MapPin className="w-3 h-3" />
                </button>
              </div>

              <span className="text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">
                {duration.toFixed(1)}ث
              </span>

              <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={() => updateEndTime(currentTime)}
                  className="w-5 h-5 sm:w-6 sm:h-6 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#38bdf8] hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
                  title={`ضبط النهاية على موضع التشغيل (${formatSecondsToClock(currentTime)})`}
                >
                  <MapPin className="w-3 h-3" />
                </button>
                <input
                  type="text"
                  value={endInput}
                  onChange={(e) => handleEndInputChange(e.target.value)}
                  onBlur={handleEndBlur}
                  dir="ltr"
                  className="w-[56px] sm:w-[66px] py-1 px-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.07] focus:bg-white/[0.09] border border-white/[0.08] focus:border-[#38bdf8] text-[#38bdf8] text-center font-mono font-bold text-[11px] tabular-nums focus:outline-hidden transition-colors"
                />
                <span className="text-[11px] text-slate-400 shrink-0">النهاية</span>
                <span className="w-2 h-2 rounded-full bg-[#38bdf8] shrink-0" />
              </div>
            </div>
          </div>

          {/* Zone 2: Clean Auto-Resizing Sentence Text */}
          <div className={`px-3 py-2.5 rounded-2xl border ${surfaceCls}`}>
            <AutoResizeTextarea
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (inputError) setInputError(null);
              }}
              dir={detectDirection(text || cue.text)}
              placeholder="اكتب نص الجملة هنا..."
              className="w-full bg-transparent text-[13px] sm:text-sm font-medium text-white placeholder-slate-500 leading-relaxed focus:outline-hidden px-1 py-0.5 rounded-md focus:bg-white/[0.03]"
            />
          </div>

          {/* Error message */}
          {inputError && (
            <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{inputError}</span>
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
              <Check className="w-4 h-4" />
              <span>حفظ التعديل</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onStopSegment?.();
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
