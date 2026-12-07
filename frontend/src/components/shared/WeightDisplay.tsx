"use client";

import { formatMicrogramsToGrams } from "@/lib/gold-math";

interface WeightDisplayProps {
  micrograms: number;
  suffix?: string;
  purityLabel?: string;
  className?: string;
}

export function WeightDisplay({
  micrograms,
  suffix = "g",
  purityLabel,
  className = "",
}: WeightDisplayProps) {
  const formatted = formatMicrogramsToGrams(micrograms);
  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {formatted} {suffix}
      {purityLabel ? (
        <span className="ml-1.5 inline-flex items-center rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200">
          {purityLabel}
        </span>
      ) : null}
    </span>
  );
}
