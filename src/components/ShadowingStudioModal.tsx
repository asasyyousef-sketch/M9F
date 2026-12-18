import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Mic,
  Square,
  Play,
  Trash2,
  ChevronRight,
  ChevronLeft,
  X,
  AlertCircle,
  Headphones,
  Repeat
} from "lucide-react";
import { SubtitleCue } from "../types";
import {
  requestMobileSafeMicrophoneStream,
  getMicrophoneErrorMessage,
  createCompatibleMediaRecorder,
  isHttpInsecureOrigin,
  getHttpsSwitchUrl,
  MediaPlaybackSnapshot,
  PlaybackClockState,
  createPlaybackClockState,
  beginPlaybackSeekHold,
  stepMonotonicPlaybackClock
} from "../utils/audioRecording";
import {
  SmoothWaveformTrack,
  SmoothWaveformTrackHandle
} from "./SmoothWaveformTrack";

export interface ShadowingStudioModalProps {
  isOpen: boolean;
  onClose: () => void;
  cue: SubtitleCue & { secondaryText?: string };
  allCues: SubtitleCue[];
  currentCueIndex: number;
  onSelectCue: (cue: SubtitleCue) => void;
  primaryLanguage?: string;
  secondaryLanguage?: string;
  onPlayOriginalSegment: (startTime: number, endTime: number, speed?: number) => void;
  onStopOriginalSegment: () => void;
  isPlayingOriginal: boolean;
  currentTime: number;
  getCurrentTime?: () => number;
  getPlaybackSnapshot?: () => MediaPlaybackSnapshot;
  mediaUrl?: string;
  onSplitCue?: (cue: SubtitleCue) => void;
  playerTheme?: "classic" | "sky_studio" | "sky_minimal";
}

function formatTimeSeconds(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) seconds = 0;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const millis = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${millis}`;
}

async function extractRealWaveform(blob: Blob, barsCount = 80): Promise<number[]> {
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtxClass) return [];
    const ctx = new AudioCtxClass();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    const channelData = audioBuffer.getChannelData(0);
    const blockSize = Math.floor(channelData.length / barsCount);
    if (blockSize <= 0) {
      ctx.close().catch(() => {});
      return [];
    }
    const samples: number[] = [];

    let maxVal = 0.001;
    for (let i = 0; i < barsCount; i++) {
      let sumSq = 0;
      let maxAbs = 0;
      const start = i * blockSize;
      const end = Math.min(start + blockSize, channelData.length);
      for (let j = start; j < end; j++) {
        const s = channelData[j];
        const a = Math.abs(s);
        sumSq += s * s;
        if (a > maxAbs) maxAbs = a;
      }
      const rms = Math.sqrt(sumSq / (end - start || 1));
      const energy = rms * 0.65 + maxAbs * 0.35;
      samples.push(energy);
      if (energy > maxVal) maxVal = energy;
    }
    ctx.close().catch(() => {});

    return samples.map((s) => {
      const ratio = Math.min(1, s / maxVal);
      const norm = 0.1 + Math.pow(ratio, 0.85) * 0.88;
      return parseFloat(Math.max(0.1, Math.min(0.98, norm)).toFixed(2));
    });
  } catch (err) {
    console.warn("Waveform decode error:", err);
    return [];
  }
}

const mediaAudioBufferCache = new Map<string, AudioBuffer>();
const mediaAudioBufferPromiseCache = new Map<string, Promise<AudioBuffer | null>>();
const segmentPeaksCache = new Map<string, number[]>();
const segmentPeaksPromiseCache = new Map<string, Promise<number[]>>();

function makeSegmentPeaksKey(mediaUrl: string, startTime: number, endTime: number, barsCount: number): string {
  return `${mediaUrl}|${startTime.toFixed(3)}|${endTime.toFixed(3)}|${barsCount}`;
}

async function getOrDecodeMediaBuffer(mediaUrl: string): Promise<AudioBuffer | null> {
  const existing = mediaAudioBufferCache.get(mediaUrl);
  if (existing) return existing;

  const inflight = mediaAudioBufferPromiseCache.get(mediaUrl);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtxClass) return null;
      const resp = await fetch(mediaUrl);
      if (!resp.ok) return null;
      const arrayBuffer = await resp.arrayBuffer();
      const ctx = new AudioCtxClass();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      mediaAudioBufferCache.set(mediaUrl, decoded);
      ctx.close().catch(() => {});
      return decoded;
    } catch {
      return null;
    } finally {
      mediaAudioBufferPromiseCache.delete(mediaUrl);
    }
  })();

  mediaAudioBufferPromiseCache.set(mediaUrl, promise);
  return promise;
}

export async function getMediaSegmentPeaks(mediaUrl: string, startTime: number, endTime: number, barsCount = 80): Promise<number[]> {
  if (!mediaUrl) return [];
  const key = makeSegmentPeaksKey(mediaUrl, startTime, endTime, barsCount);
  const cached = segmentPeaksCache.get(key);
  if (cached && cached.length > 0) return cached;

  const inflight = segmentPeaksPromiseCache.get(key);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      if (!mediaUrl.startsWith("blob:") && !mediaUrl.startsWith("data:")) {
        try {
          const qs = new URLSearchParams({
            url: mediaUrl,
            startTime: String(Math.max(0, startTime)),
            endTime: String(Math.max(startTime + 0.2, endTime)),
            bars: String(barsCount)
          });
          const res = await fetch(`/api/media/waveform-segment?${qs.toString()}`);
          if (res.ok) {
            const data = await res.json();
            if (data?.success && Array.isArray(data.peaks) && data.peaks.length > 0) {
              segmentPeaksCache.set(key, data.peaks);
              return data.peaks as number[];
            }
          }
        } catch {}
      }

      const audioBuffer = await getOrDecodeMediaBuffer(mediaUrl);
      if (!audioBuffer) return [];

      const channelData = audioBuffer.getChannelData(0);
      const sampleRate = audioBuffer.sampleRate;
      const startSample = Math.max(0, Math.floor(startTime * sampleRate));
      const endSample = Math.min(channelData.length, Math.floor(endTime * sampleRate));
      const segmentLength = endSample - startSample;
      if (segmentLength <= 0) return [];

      const blockSize = Math.floor(segmentLength / barsCount);
      if (blockSize <= 0) return [];

      const peaks: number[] = [];
      let max = 0.0005;

      for (let i = 0; i < barsCount; i++) {
        let sumSq = 0;
        let maxAbs = 0;
        const start = startSample + i * blockSize;
        const end = Math.min(start + blockSize, endSample);
        for (let j = start; j < end; j++) {
          const s = channelData[j];
          const a = Math.abs(s);
          sumSq += s * s;
          if (a > maxAbs) maxAbs = a;
        }
        const rms = Math.sqrt(sumSq / (end - start || 1));
        const energy = rms * 0.65 + maxAbs * 0.35;
        peaks.push(energy);
        if (energy > max) max = energy;
      }

      const normalized = peaks.map((p) => {
        const ratio = Math.min(1, p / max);
        return parseFloat(Math.max(0.1, Math.min(0.98, 0.1 + Math.pow(ratio, 0.85) * 0.88)).toFixed(2));
      });
      segmentPeaksCache.set(key, normalized);
      return normalized;
    } catch {
      return [];
    } finally {
      segmentPeaksPromiseCache.delete(key);
    }
  })();

  segmentPeaksPromiseCache.set(key, promise);
  return promise;
}

export function generateSimulatedPeaks(text: string, count = 80): number[] {
  const peaks: number[] = [];
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  for (let i = 0; i < count; i++) {
    const v = Math.abs(Math.sin(i * 0.18 + (hash % 10)) * 0.7 + Math.cos(i * 0.05 + hash) * 0.3);
    const envelope = Math.sin((i / (count - 1)) * Math.PI);
    peaks.push(Math.max(0.14, Math.min(0.95, (v * 0.8 + 0.2) * (0.3 + 0.7 * envelope))));
  }
  return peaks;
}

function detectDirection(text: string): "rtl" | "ltr" {
  if (!text) return "ltr";
  const arabicRegex = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
  return arabicRegex.test(text) ? "rtl" : "ltr";
}

export const ShadowingStudioModal: React.FC<ShadowingStudioModalProps> = ({
  isOpen,
  onClose,
  cue,
  allCues,
  currentCueIndex,
  onSelectCue,
  onPlayOriginalSegment,
  onStopOriginalSegment,
  isPlayingOriginal,
  currentTime,
  getCurrentTime,
  getPlaybackSnapshot,
  mediaUrl,
  playerTheme = "classic"
}) => {
  const isSkyTheme = playerTheme === "sky_studio" || playerTheme === "sky_minimal";
  const isSkyMinimal = playerTheme === "sky_minimal";

  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1.0);
  const [isLoopingSegment, setIsLoopingSegment] = useState<boolean>(false);

  // User recording states
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [isPlayingUserAudio, setIsPlayingUserAudio] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [userWaveform, setUserWaveform] = useState<number[]>([]);
  const [micError, setMicError] = useState<string | null>(null);

  // Refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const userAudioElementRef = useRef<HTMLAudioElement | null>(null);
  const recordingTimerRef = useRef<number | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const loopTimerRef = useRef<number | null>(null);
  const userWaveformSamplesRef = useRef<number[]>([]);
  const lastSampleTimeRef = useRef<number>(0);
  const originalTrackRef = useRef<SmoothWaveformTrackHandle | null>(null);
  const userTrackRef = useRef<SmoothWaveformTrackHandle | null>(null);
  const originalTimeTextRef = useRef<HTMLSpanElement | null>(null);
  const recordedUrlRef = useRef<string | null>(null);

  const getCurrentTimeRef = useRef(getCurrentTime);
  getCurrentTimeRef.current = getCurrentTime;
  const getPlaybackSnapshotRef = useRef(getPlaybackSnapshot);
  getPlaybackSnapshotRef.current = getPlaybackSnapshot;
  const currentTimeRef = useRef(currentTime);
  currentTimeRef.current = currentTime;
  const playbackSpeedRef = useRef(playbackSpeed);
  playbackSpeedRef.current = playbackSpeed;
  const onStopOriginalSegmentRef = useRef(onStopOriginalSegment);
  onStopOriginalSegmentRef.current = onStopOriginalSegment;
  const onPlayOriginalSegmentRef = useRef(onPlayOriginalSegment);
  onPlayOriginalSegmentRef.current = onPlayOriginalSegment;
  const originalClockRef = useRef<PlaybackClockState>(createPlaybackClockState(cue.startTime));
  const userClockRef = useRef<PlaybackClockState>(createPlaybackClockState(0));
  const isDraggingOriginalRef = useRef<boolean>(false);

  const [originalWaveform, setOriginalWaveform] = useState<number[]>(() => {
    if (mediaUrl) {
      const cached = segmentPeaksCache.get(makeSegmentPeaksKey(mediaUrl, cue.startTime, cue.endTime, 80));
      if (cached && cached.length > 0) return cached;
    }
    return generateSimulatedPeaks(cue.text, 80);
  });

  useEffect(() => {
    let isCancelled = false;
    const cached = mediaUrl
      ? segmentPeaksCache.get(makeSegmentPeaksKey(mediaUrl, cue.startTime, cue.endTime, 80))
      : undefined;

    if (cached && cached.length > 0) {
      setOriginalWaveform(cached);
    } else {
      setOriginalWaveform(generateSimulatedPeaks(cue.text, 80));
      if (mediaUrl) {
        getMediaSegmentPeaks(mediaUrl, cue.startTime, cue.endTime, 80).then((peaks) => {
          if (!isCancelled && peaks.length > 0) {
            setOriginalWaveform(peaks);
          }
        });
      }
    }

    if (mediaUrl && allCues && currentCueIndex >= 0 && currentCueIndex + 1 < allCues.length) {
      const nextCue = allCues[currentCueIndex + 1];
      if (nextCue) {
        getMediaSegmentPeaks(mediaUrl, nextCue.startTime, nextCue.endTime, 80).catch(() => {});
      }
    }

    return () => {
      isCancelled = true;
    };
  }, [cue.id, cue.startTime, cue.endTime, cue.text, mediaUrl, currentCueIndex, allCues]);

  const revokeRecordedUrl = useCallback(() => {
    if (recordedUrlRef.current) {
      URL.revokeObjectURL(recordedUrlRef.current);
      recordedUrlRef.current = null;
    }
  }, []);

  const stopUserAudio = useCallback(() => {
    if (userAudioElementRef.current) {
      userAudioElementRef.current.pause();
      userAudioElementRef.current.currentTime = 0;
    }
    setIsPlayingUserAudio(false);
    userTrackRef.current?.setProgress(0);
  }, []);

  const stopRecording = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setIsRecording(false);
  }, []);

  useEffect(() => {
    stopRecording();
    stopUserAudio();
    onStopOriginalSegmentRef.current();
    revokeRecordedUrl();
    setRecordedAudioUrl(null);
    setMicError(null);
    setIsLoopingSegment(false);
    setUserWaveform([]);
    userWaveformSamplesRef.current = [];
    originalClockRef.current = createPlaybackClockState(cue.startTime);
    userClockRef.current = createPlaybackClockState(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cue.id]);

  useEffect(() => {
    return () => {
      stopRecording();
      stopUserAudio();
      onStopOriginalSegmentRef.current();
      revokeRecordedUrl();
      if (loopTimerRef.current) {
        window.clearTimeout(loopTimerRef.current);
      }
      if (userAudioElementRef.current) {
        userAudioElementRef.current.pause();
        userAudioElementRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyNav = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (currentCueIndex > 0) {
          onSelectCue(allCues[currentCueIndex - 1]);
        }
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (currentCueIndex < allCues.length - 1) {
          onSelectCue(allCues[currentCueIndex + 1]);
        }
      }
    };
    window.addEventListener("keydown", handleKeyNav);
    return () => window.removeEventListener("keydown", handleKeyNav);
  }, [isOpen, currentCueIndex, allCues, onSelectCue]);

  const readOriginalSnapshot = useCallback((): MediaPlaybackSnapshot => {
    if (getPlaybackSnapshotRef.current) {
      return getPlaybackSnapshotRef.current();
    }
    const cur = getCurrentTimeRef.current ? getCurrentTimeRef.current() : currentTimeRef.current;
    return {
      currentTime: cur,
      paused: true,
      seeking: false,
      readyState: 4,
      playbackRate: playbackSpeedRef.current
    };
  }, []);

  useEffect(() => {
    if (!isLoopingSegment) {
      if (loopTimerRef.current) window.clearTimeout(loopTimerRef.current);
      return;
    }
    if (!isPlayingOriginal && isLoopingSegment) {
      loopTimerRef.current = window.setTimeout(() => {
        if (isLoopingSegment) {
          const pre = readOriginalSnapshot().currentTime;
          beginPlaybackSeekHold(originalClockRef.current, cue.startTime, performance.now(), pre);
          originalTrackRef.current?.setProgress(0);
          onPlayOriginalSegmentRef.current(cue.startTime, cue.endTime, playbackSpeed);
        }
      }, 700);
    }
    return () => {
      if (loopTimerRef.current) window.clearTimeout(loopTimerRef.current);
    };
  }, [isLoopingSegment, isPlayingOriginal, cue.startTime, cue.endTime, playbackSpeed, readOriginalSnapshot]);

  const segmentDuration = Math.max(0.2, cue.endTime - cue.startTime);

  const originalAnimRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPlayingOriginal) {
      if (originalAnimRef.current) cancelAnimationFrame(originalAnimRef.current);
      originalTrackRef.current?.setProgress(0);
      if (originalTimeTextRef.current && !isDraggingOriginalRef.current) {
        originalTimeTextRef.current.textContent = formatTimeSeconds(0);
      }
      return;
    }

    if (originalClockRef.current.pendingSeekTarget === null) {
      const snap = readOriginalSnapshot();
      originalClockRef.current = createPlaybackClockState(snap.currentTime);
    }
    let lastTextUpdateMs = 0;

    const updateSmoothOriginal = (now: number) => {
      const effectiveCur = stepMonotonicPlaybackClock(
        originalClockRef.current,
        readOriginalSnapshot(),
        now
      );

      const clampedOffset = Math.max(0, Math.min(segmentDuration, effectiveCur - cue.startTime));
      const frac = Math.max(0, Math.min(1, clampedOffset / segmentDuration));
      originalTrackRef.current?.setProgress(frac);

      if (originalTimeTextRef.current && !isDraggingOriginalRef.current && now - lastTextUpdateMs >= 80) {
        lastTextUpdateMs = now;
        originalTimeTextRef.current.textContent = formatTimeSeconds(clampedOffset);
      }

      originalAnimRef.current = requestAnimationFrame(updateSmoothOriginal);
    };

    originalAnimRef.current = requestAnimationFrame(updateSmoothOriginal);

    return () => {
      if (originalAnimRef.current) cancelAnimationFrame(originalAnimRef.current);
    };
  }, [isPlayingOriginal, cue.startTime, segmentDuration, readOriginalSnapshot]);

  const userAnimRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPlayingUserAudio) {
      if (userAnimRef.current) cancelAnimationFrame(userAnimRef.current);
      userTrackRef.current?.setProgress(0);
      return;
    }

    const audioInit = userAudioElementRef.current;
    if (userClockRef.current.pendingSeekTarget === null) {
      userClockRef.current = createPlaybackClockState(audioInit?.currentTime ?? 0);
    }

    const updateSmoothUser = (now: number) => {
      const audio = userAudioElementRef.current;
      if (audio && audio.duration && !isNaN(audio.duration) && audio.duration > 0) {
        const effectiveCur = stepMonotonicPlaybackClock(
          userClockRef.current,
          {
            currentTime: audio.currentTime,
            paused: audio.paused,
            seeking: audio.seeking,
            readyState: audio.readyState,
            playbackRate: audio.playbackRate || 1
          },
          now
        );
        const frac = Math.max(0, Math.min(1, effectiveCur / audio.duration));
        userTrackRef.current?.setProgress(frac);
      }
      userAnimRef.current = requestAnimationFrame(updateSmoothUser);
    };

    userAnimRef.current = requestAnimationFrame(updateSmoothUser);

    return () => {
      if (userAnimRef.current) cancelAnimationFrame(userAnimRef.current);
    };
  }, [isPlayingUserAudio]);

  const handlePlayOriginal = () => {
    if (isPlayingOriginal) {
      onStopOriginalSegment();
      setIsLoopingSegment(false);
    } else {
      const pre = readOriginalSnapshot().currentTime;
      beginPlaybackSeekHold(originalClockRef.current, cue.startTime, performance.now(), pre);
      originalTrackRef.current?.setProgress(0);
      onPlayOriginalSegment(cue.startTime, cue.endTime, playbackSpeed);
    }
  };

  const previewOriginalSeek = (frac: number) => {
    isDraggingOriginalRef.current = true;
    const clampedOffset = frac * segmentDuration;
    if (originalTimeTextRef.current) {
      originalTimeTextRef.current.textContent = formatTimeSeconds(clampedOffset);
    }
  };

  const commitOriginalSeek = (frac: number) => {
    isDraggingOriginalRef.current = false;
    const clampedOffset = frac * segmentDuration;
    const seekTarget = cue.startTime + clampedOffset;
    if (originalTimeTextRef.current) {
      originalTimeTextRef.current.textContent = formatTimeSeconds(clampedOffset);
    }
    const pre = readOriginalSnapshot().currentTime;
    beginPlaybackSeekHold(originalClockRef.current, seekTarget, performance.now(), pre);
    originalTrackRef.current?.setProgress(frac);
    onPlayOriginalSegment(seekTarget, cue.endTime, playbackSpeed);
  };

  const handlePlayUserAudio = useCallback(() => {
    if (!recordedAudioUrl) return;
    if (isPlayingUserAudio) {
      stopUserAudio();
      return;
    }

    if (!userAudioElementRef.current) {
      const audio = new Audio(recordedAudioUrl);
      audio.preload = "auto";
      userAudioElementRef.current = audio;

      audio.onended = () => {
        setIsPlayingUserAudio(false);
        userTrackRef.current?.setProgress(0);
      };
    } else if (userAudioElementRef.current.src !== recordedAudioUrl) {
      userAudioElementRef.current.src = recordedAudioUrl;
    }

    userAudioElementRef.current
      .play()
      .then(() => {
        setIsPlayingUserAudio(true);
      })
      .catch(console.error);
  }, [recordedAudioUrl, isPlayingUserAudio, stopUserAudio]);

  const seekUserByFraction = (frac: number, autoPlayIfPaused: boolean) => {
    const audio = userAudioElementRef.current;
    if (!audio || !recordedAudioUrl || isRecording) return;
    if (audio.duration && !isNaN(audio.duration)) {
      const targetTime = frac * audio.duration;
      const pre = audio.currentTime;
      beginPlaybackSeekHold(userClockRef.current, targetTime, performance.now(), pre);
      audio.currentTime = targetTime;
      userTrackRef.current?.setProgress(frac);
      if (autoPlayIfPaused && !isPlayingUserAudio) {
        handlePlayUserAudio();
      }
    }
  };

  const startRecording = async () => {
    setMicError(null);
    stopUserAudio();
    revokeRecordedUrl();
    setRecordedAudioUrl(null);
    userWaveformSamplesRef.current = [];
    setUserWaveform([]);
    userTrackRef.current?.resetLiveBars();
    lastSampleTimeRef.current = performance.now();

    try {
      const stream = await requestMobileSafeMicrophoneStream();
      micStreamRef.current = stream;

      try {
        const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioContextClass) {
          const ctx = new AudioContextClass();
          ctx.resume?.().catch(() => {});
          audioContextRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.55;
          source.connect(analyser);
          analyserRef.current = analyser;

          const timeData = new Uint8Array(analyser.fftSize);
          const liveDisplayBars = Array.from({ length: 80 }, () => 0.14);
          let smoothedLevel = 0.14;

          const updateMicVisual = (now: number) => {
            if (!analyserRef.current) return;
            analyserRef.current.getByteTimeDomainData(timeData);
            let sumSq = 0;
            for (let i = 0; i < timeData.length; i++) {
              const centered = (timeData[i] - 128) / 128;
              sumSq += centered * centered;
            }
            const rms = Math.sqrt(sumSq / timeData.length);
            const instant = Math.max(0.14, Math.min(1.0, 0.14 + Math.pow(rms * 3.4, 0.85) * 0.86));
            smoothedLevel = smoothedLevel * 0.5 + instant * 0.5;

            if (now - lastSampleTimeRef.current >= 36) {
              lastSampleTimeRef.current = now;
              const sampleVal = parseFloat(smoothedLevel.toFixed(2));
              userWaveformSamplesRef.current.push(sampleVal);

              if (userWaveformSamplesRef.current.length <= 80) {
                const idx = userWaveformSamplesRef.current.length - 1;
                liveDisplayBars[idx] = sampleVal;
              } else {
                liveDisplayBars.shift();
                liveDisplayBars.push(sampleVal);
              }
              userTrackRef.current?.setLiveBars(liveDisplayBars);
            }

            animationFrameRef.current = requestAnimationFrame(updateMicVisual);
          };
          animationFrameRef.current = requestAnimationFrame(updateMicVisual);
        }
      } catch (e) {
        console.warn("AudioContext visualizer error:", e);
      }

      audioChunksRef.current = [];
      const { recorder: mediaRecorder, mimeType: recordedMimeType } = createCompatibleMediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: recordedMimeType });
        const url = URL.createObjectURL(audioBlob);
        recordedUrlRef.current = url;
        setRecordedAudioUrl(url);

        const realWaves = await extractRealWaveform(audioBlob, 80);
        if (realWaves && realWaves.length > 0) {
          setUserWaveform(realWaves);
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);

      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      console.error("Microphone access error:", err);
      setMicError(getMicrophoneErrorMessage(err));
      setIsRecording(false);
    }
  };

  const displayUserWaveform = useMemo(() => {
    if (isRecording) {
      const bars = [...userWaveform];
      while (bars.length < 80) {
        bars.push(0.12);
      }
      return bars.slice(0, 80);
    }
    if (userWaveform.length > 0) {
      if (userWaveform.length === 80) return userWaveform;
      const step = userWaveform.length / 80;
      return Array.from({ length: 80 }, (_, i) => {
        const idx = Math.floor(i * step);
        return userWaveform[idx] || 0.12;
      });
    }
    return Array.from({ length: 80 }, () => 0.12);
  }, [isRecording, userWaveform]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/85 sm:backdrop-blur-sm flex items-start sm:items-center justify-center p-3 sm:p-4 overflow-y-auto animate-fadeIn"
      onClick={onClose}
    >
      <div
        className={`my-auto rounded-2xl max-w-2xl w-full p-4 sm:p-5 shadow-2xl text-slate-100 flex flex-col gap-3.5 animate-scaleUp text-right ${
          isSkyTheme
            ? isSkyMinimal
              ? "bg-[#121316] border border-white/[0.08]"
              : "bg-[#14171C] border border-white/[0.08]"
            : "bg-slate-900 border border-slate-700/90"
        }`}
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        {/* Clean Header */}
        <div
          className={`flex items-center justify-between pb-3 border-b ${
            isSkyTheme ? "border-white/[0.07]" : "border-slate-800"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-xl flex items-center justify-center border ${
                isSkyTheme
                  ? "bg-[#5EC6F2]/15 text-[#5EC6F2] border-[#5EC6F2]/25"
                  : "bg-sky-500/15 text-sky-400 border-sky-500/25"
              }`}
            >
              <Headphones className="w-4 h-4" />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-white">
              استوديو الشادوينج
            </h3>
          </div>

          <div className="flex items-center gap-2">
            {/* Sentence Index & Navigation */}
            <div
              className={`flex items-center rounded-xl p-0.5 border ${
                isSkyTheme
                  ? "bg-white/[0.04] border-white/[0.08]"
                  : "bg-slate-800/90 border-slate-700/80"
              }`}
              dir="ltr"
            >
              <button
                type="button"
                disabled={currentCueIndex <= 0}
                onClick={() => {
                  if (currentCueIndex > 0) {
                    onSelectCue(allCues[currentCueIndex - 1]);
                  }
                }}
                className={`p-1.5 rounded-lg text-slate-300 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                  isSkyTheme ? "hover:bg-white/[0.08]" : "hover:bg-slate-700"
                }`}
                title="الجملة السابقة"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono font-bold px-2 text-slate-300 select-none">
                {currentCueIndex + 1} / {allCues.length}
              </span>
              <button
                type="button"
                disabled={currentCueIndex >= allCues.length - 1}
                onClick={() => {
                  if (currentCueIndex < allCues.length - 1) {
                    onSelectCue(allCues[currentCueIndex + 1]);
                  }
                }}
                className={`p-1.5 rounded-lg text-slate-300 hover:text-white disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                  isSkyTheme ? "hover:bg-white/[0.08]" : "hover:bg-slate-700"
                }`}
                title="الجملة التالية"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 text-slate-400 hover:text-white rounded-xl transition-colors cursor-pointer ${
                isSkyTheme ? "hover:bg-white/[0.08]" : "hover:bg-slate-800"
              }`}
              title="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Clean Sentence Display */}
        <div
          className={`px-4 py-3.5 rounded-xl border flex flex-col gap-2 ${
            isSkyTheme
              ? isSkyMinimal
                ? "bg-white/[0.025] border-white/[0.06]"
                : "bg-[#181B20] border-white/[0.07]"
              : "bg-slate-950/50 border-slate-800"
          }`}
        >
          <p
            className="text-base sm:text-lg font-medium text-slate-100 leading-relaxed select-text"
            dir={detectDirection(cue.text)}
          >
            {cue.text}
          </p>

          {cue.secondaryText && (
            <p
              className={`text-sm font-normal leading-relaxed pt-2 border-t select-text ${
                isSkyTheme
                  ? "text-[#7DD3FC] border-white/[0.06]"
                  : "text-sky-300/90 border-slate-800/80"
              }`}
              dir={detectDirection(cue.secondaryText)}
            >
              {cue.secondaryText}
            </p>
          )}
        </div>

        {/* Track 1: Original Audio */}
        <div
          className={`rounded-xl border p-3 flex flex-col gap-2.5 ${
            isSkyTheme
              ? "bg-white/[0.02] border-white/[0.07]"
              : "bg-slate-950/35 border-slate-800/80"
          }`}
        >
          <div className="flex items-center justify-between gap-2" dir="ltr">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePlayOriginal}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  isSkyTheme
                    ? isPlayingOriginal
                      ? "bg-[#5EC6F2] text-[#0E171D]"
                      : "bg-[#5EC6F2]/15 hover:bg-[#5EC6F2]/25 text-[#5EC6F2] border border-[#5EC6F2]/35"
                    : isPlayingOriginal
                    ? "bg-sky-500 text-slate-950"
                    : "bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 border border-sky-500/35"
                }`}
                title={isPlayingOriginal ? "إيقاف" : "تشغيل"}
              >
                {isPlayingOriginal ? (
                  <Square className="w-2.5 h-2.5 fill-current" />
                ) : (
                  <Play className="w-3 h-3 fill-current translate-x-[0.5px]" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const speeds = [0.5, 0.75, 1.0, 1.25];
                  const nextIdx = (speeds.indexOf(playbackSpeed) + 1) % speeds.length;
                  const newSpeed = speeds[nextIdx];
                  setPlaybackSpeed(newSpeed);
                  if (isPlayingOriginal) {
                    onPlayOriginalSegment(cue.startTime, cue.endTime, newSpeed);
                  }
                }}
                className={`h-7 px-2 rounded-lg border text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                  isSkyTheme
                    ? "bg-white/[0.04] hover:bg-white/[0.09] text-slate-300 border-white/[0.08]"
                    : "bg-slate-800/90 hover:bg-slate-700 text-slate-300 border-slate-700"
                }`}
                title="تغيير السرعة"
              >
                {playbackSpeed}x
              </button>

              <button
                type="button"
                onClick={() => setIsLoopingSegment(!isLoopingSegment)}
                className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                  isSkyTheme
                    ? isLoopingSegment
                      ? "bg-[#5EC6F2] text-[#0E171D] border-[#5EC6F2]"
                      : "bg-white/[0.04] hover:bg-white/[0.09] text-slate-400 hover:text-white border-white/[0.08]"
                    : isLoopingSegment
                    ? "bg-sky-500 text-slate-950 border-sky-400"
                    : "bg-slate-800/90 hover:bg-slate-700 text-slate-400 hover:text-white border-slate-700"
                }`}
                title="تكرار تلقائي"
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
              <span
                ref={originalTimeTextRef}
                className={isSkyTheme ? "text-[#5EC6F2] font-bold" : "text-sky-400 font-bold"}
              >
                {formatTimeSeconds(0)}
              </span>
              <span>/</span>
              <span>{formatTimeSeconds(segmentDuration)}</span>
            </div>
          </div>

          <SmoothWaveformTrack
            ref={originalTrackRef}
            peaks={originalWaveform}
            accent="sky"
            isPlaying={isPlayingOriginal}
            interactive={true}
            hidePlayheadWhenPaused={true}
            playheadColor="#ffffff"
            playerTheme={playerTheme}
            title="انقر أو اسحب للتشغيل من أي موضع"
            onSeekStart={previewOriginalSeek}
            onSeekMove={previewOriginalSeek}
            onSeekEnd={commitOriginalSeek}
          />
        </div>

        {/* Track 2: User Recording */}
        <div
          className={`rounded-xl border p-3 flex flex-col gap-2.5 ${
            isSkyTheme
              ? "bg-white/[0.02] border-white/[0.07]"
              : "bg-slate-950/35 border-slate-800/80"
          }`}
        >
          <div className="flex items-center justify-between gap-2" dir="ltr">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={isRecording ? stopRecording : startRecording}
                className={`h-7 px-3 rounded-full font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer select-none ${
                  isRecording
                    ? "bg-rose-600 hover:bg-rose-500 text-white"
                    : recordedAudioUrl
                    ? isSkyTheme
                      ? "bg-white/[0.06] hover:bg-white/[0.11] text-slate-200 border border-white/[0.08]"
                      : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                    : isSkyTheme
                    ? "bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D]"
                    : "bg-sky-500 hover:bg-sky-400 text-slate-950"
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="w-2.5 h-2.5 fill-current" />
                    <span>إيقاف ({recordingSeconds}ث)</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    <span>{recordedAudioUrl ? "إعادة" : "تسجيل"}</span>
                  </>
                )}
              </button>

              {recordedAudioUrl && !isRecording && (
                <>
                  <button
                    type="button"
                    onClick={handlePlayUserAudio}
                    className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                      isSkyTheme
                        ? isPlayingUserAudio
                          ? "bg-[#5EC6F2] text-[#0E171D]"
                          : "bg-[#5EC6F2]/15 hover:bg-[#5EC6F2]/25 text-[#5EC6F2] border border-[#5EC6F2]/35"
                        : isPlayingUserAudio
                        ? "bg-sky-500 text-slate-950"
                        : "bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 border border-sky-500/35"
                    }`}
                    title={isPlayingUserAudio ? "إيقاف" : "استماع"}
                  >
                    {isPlayingUserAudio ? (
                      <Square className="w-2.5 h-2.5 fill-current" />
                    ) : (
                      <Play className="w-3 h-3 fill-current translate-x-[0.5px]" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      stopUserAudio();
                      revokeRecordedUrl();
                      setRecordedAudioUrl(null);
                      setUserWaveform([]);
                    }}
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                      isSkyTheme
                        ? "bg-white/[0.04] hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 border-white/[0.08]"
                        : "bg-slate-800/90 hover:bg-rose-500/15 text-slate-400 hover:text-rose-300 border-slate-700"
                    }`}
                    title="حذف التسجيل"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>

            <span className="text-[11px] font-medium text-slate-400 select-none">
              صوتك
            </span>
          </div>

          <SmoothWaveformTrack
            ref={userTrackRef}
            peaks={displayUserWaveform}
            accent="sky"
            isPlaying={isPlayingUserAudio}
            isRecording={isRecording}
            interactive={Boolean(recordedAudioUrl)}
            hidePlayheadWhenPaused={true}
            playheadColor="#ffffff"
            playerTheme={playerTheme}
            title={recordedAudioUrl ? "انقر أو اسحب للاستماع من أي موضع" : ""}
            onSeekEnd={(frac) => seekUserByFraction(frac, true)}
          />
        </div>

        {/* Microphone Access Error (shown only on failure) */}
        {micError && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{micError}</span>
            </div>
            {isHttpInsecureOrigin() && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1.5 border-t border-rose-500/20">
                <span className="text-[11px] text-rose-200/80">
                  عند الفتح لأول مرة، اضغط «خيارات متقدمة (Advanced)» ثم «المتابعة (Proceed)».
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const httpsUrl = getHttpsSwitchUrl();
                    if (httpsUrl) window.location.href = httpsUrl;
                  }}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-[#5EC6F2] hover:bg-[#77D2F7] text-[#0E171D] font-bold text-[11px] transition-colors cursor-pointer"
                >
                  فتح عبر HTTPS الآن
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
