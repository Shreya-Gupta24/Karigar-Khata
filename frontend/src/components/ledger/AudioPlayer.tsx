"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2 } from "lucide-react";
import type { AudioPlayerProps } from "@/types/contracts";

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = String(whole % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export function AudioPlayer({ src, label }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
    }, 0);
    return () => window.clearTimeout(id);
  }, [src]);

  function togglePlay() {
    const el = audioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      void el.play().then(
        () => setIsPlaying(true),
        () => setIsPlaying(false)
      );
    }
  }

  const progressPct =
    duration > 0 && Number.isFinite(duration)
      ? Math.min(100, Math.round((currentTime / duration) * 100))
      : 0;

  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-stone-200 bg-white px-3 py-2 shadow-2xs">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        aria-label={label ?? "Voice clip"}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d)) setDuration(d);
        }}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setIsPlaying(false)}
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? "Pause voice clip" : label ?? "Play voice clip"}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-700 text-white hover:bg-amber-800 cursor-pointer"
      >
        {isPlaying ? (
          <Pause className="h-4 w-4" />
        ) : (
          <Play className="ml-0.5 h-4 w-4" />
        )}
      </button>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-stone-600">
          <span className="inline-flex items-center gap-1 truncate">
            <Volume2 className="h-3.5 w-3.5 text-amber-700 shrink-0" />
            {label ?? "Voice Clip"}
          </span>
          <span className="font-mono tabular-nums text-stone-500">
            {formatClock(currentTime)}
            {duration > 0 ? ` / ${formatClock(duration)}` : ""}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200">
          <div
            className="h-full rounded-full bg-amber-600 transition-all duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
