"use client";

import { Mic, Square } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import type { SupportedLang } from "@/types/contracts";

interface VoiceMicButtonProps {
  isRecording: boolean;
  isSupported: boolean;
  remainingSeconds: number;
  waveformLevels: number[];
  lang: SupportedLang;
  disabled?: boolean;
  onStart: () => void;
  onStop: () => void;
}

export function VoiceMicButton({
  isRecording,
  isSupported,
  remainingSeconds,
  waveformLevels,
  lang,
  disabled = false,
  onStart,
  onStop,
}: VoiceMicButtonProps) {
  const t = getDictionary(lang);
  const formattedCountdown = `00:${String(remainingSeconds).padStart(2, "0")}`;

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative flex items-center justify-center">
        {isRecording && (
          <span className="absolute h-28 w-28 animate-ping rounded-full bg-amber-400/30" />
        )}
        <button
          type="button"
          disabled={disabled || !isSupported}
          onClick={() => {
            if (isRecording) {
              onStop();
            } else {
              onStart();
            }
          }}
          aria-label={isRecording ? t.tapToStop : t.holdToSpeak}
          className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full shadow-md transition-transform active:scale-95 disabled:opacity-50 cursor-pointer ${
            isRecording
              ? "bg-rose-700 text-white ring-4 ring-rose-200"
              : "bg-amber-700 text-white hover:bg-amber-800 ring-4 ring-amber-100"
          }`}
        >
          {isRecording ? (
            <Square className="h-8 w-8 fill-current" />
          ) : (
            <Mic className="h-9 w-9" />
          )}
        </button>
      </div>

      {/* Live Waveform + Countdown */}
      <div className="flex items-center gap-3">
        <div
          className="flex h-7 items-center gap-1"
          aria-hidden="true"
        >
          {waveformLevels.map((lvl, idx) => (
            <span
              key={idx}
              className={`w-1 rounded-full transition-all duration-100 ${
                isRecording ? "bg-amber-600" : "bg-stone-300"
              }`}
              style={{
                height: `${Math.round((isRecording ? lvl : 0.2) * 24) + 4}px`,
              }}
            />
          ))}
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums border ${
            isRecording
              ? "border-rose-200 bg-rose-50 text-rose-700"
              : "border-stone-200 bg-stone-50 text-stone-600"
          }`}
        >
          {formattedCountdown}
        </span>
      </div>

      <span className="text-xs font-semibold text-stone-700">
        {!isSupported
          ? "Microphone unavailable in this browser"
          : isRecording
            ? t.tapToStop
            : t.holdToSpeak}
      </span>
    </div>
  );
}
