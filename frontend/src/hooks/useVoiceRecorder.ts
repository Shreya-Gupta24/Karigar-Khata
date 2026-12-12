"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export const MAX_VOICE_SECONDS = 30;

export interface UseVoiceRecorderResult {
  isRecording: boolean;
  isSupported: boolean;
  elapsedSeconds: number;
  remainingSeconds: number;
  audioBlob: Blob | null;
  audioUrl: string | null;
  waveformLevels: number[];
  error: string | null;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  resetRecording: () => void;
}

function pickSupportedMimeType(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

/**
 * MediaRecorder API wrapper enforcing a 30-second cap (Sarvam saaras:v4 limit)
 * with live analyser waveform levels and automatic microphone cleanup.
 */
export function useVoiceRecorder(
  onRecordingComplete?: (blob: Blob) => void
): UseVoiceRecorderResult {
  const [isSupported, setIsSupported] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [waveformLevels, setWaveformLevels] = useState<number[]>([
    0.15, 0.2, 0.15, 0.2, 0.15, 0.2, 0.15,
  ]);
  const [error, setError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const onCompleteRef = useRef(onRecordingComplete);
  useEffect(() => {
    onCompleteRef.current = onRecordingComplete;
  }, [onRecordingComplete]);

  useEffect(() => {
    const supported =
      typeof window !== "undefined" &&
      typeof navigator !== "undefined" &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== "undefined";
    const id = window.setTimeout(() => {
      setIsSupported(supported);
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  const cleanupStreamsAndTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupStreamsAndTimers();
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, [cleanupStreamsAndTimers]);

  const stopRecording = useCallback(() => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    cleanupStreamsAndTimers();
  }, [cleanupStreamsAndTimers]);

  const resetRecording = useCallback(() => {
    stopRecording();
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setAudioBlob(null);
    setAudioUrl(null);
    setElapsedSeconds(0);
    setError(null);
  }, [stopRecording]);

  const startRecording = useCallback(async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Audio recording is not supported in this browser.");
      return;
    }

    try {
      cleanupStreamsAndTimers();
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
      setAudioBlob(null);
      setAudioUrl(null);
      setElapsedSeconds(0);

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeType = pickSupportedMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalType = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: finalType });
        const nextUrl = URL.createObjectURL(blob);
        audioUrlRef.current = nextUrl;
        setAudioBlob(blob);
        setAudioUrl(nextUrl);
        setIsRecording(false);
        cleanupStreamsAndTimers();
        if (blob.size > 0) {
          onCompleteRef.current?.(blob);
        }
      };

      // Live audio waveform sampling
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 32;
          source.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);

          const sample = () => {
            analyser.getByteFrequencyData(dataArray);
            const bars = Array.from({ length: 7 }, (_, i) => {
              const raw = dataArray[i % dataArray.length] ?? 0;
              return Math.max(0.15, Math.min(1, raw / 180));
            });
            setWaveformLevels(bars);
            rafRef.current = window.requestAnimationFrame(sample);
          };
          rafRef.current = window.requestAnimationFrame(sample);
        }
      } catch {
        // Waveform visualization is optional
      }

      recorder.start(250);
      setIsRecording(true);

      const startedAt = Date.now();
      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAt) / 1000);
        if (secs >= MAX_VOICE_SECONDS) {
          setElapsedSeconds(MAX_VOICE_SECONDS);
          stopRecording();
        } else {
          setElapsedSeconds(secs);
        }
      }, 250);
    } catch (err) {
      cleanupStreamsAndTimers();
      setIsRecording(false);
      setError(
        err instanceof Error
          ? err.message
          : "Microphone access denied. Please allow microphone permissions."
      );
    }
  }, [cleanupStreamsAndTimers, stopRecording]);

  return {
    isRecording,
    isSupported,
    elapsedSeconds,
    remainingSeconds: Math.max(0, MAX_VOICE_SECONDS - elapsedSeconds),
    audioBlob,
    audioUrl,
    waveformLevels,
    error,
    startRecording,
    stopRecording,
    resetRecording,
  };
}
