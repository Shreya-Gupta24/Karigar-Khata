"use client";

import type { AudioPlayerProps } from "@/types/contracts";

export function AudioPlayer({ src, label }: AudioPlayerProps) {
  return (
    <audio controls src={src} aria-label={label ?? "Voice clip"} className="h-8 w-full" />
  );
}
