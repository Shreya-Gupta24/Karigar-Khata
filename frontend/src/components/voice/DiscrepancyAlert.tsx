"use client";

import { AlertTriangle } from "lucide-react";
import {
  formatMicrogramsToGrams,
  gramsStringToMicrograms,
} from "@/lib/gold-math";
import { getDictionary } from "@/lib/i18n";
import type { SupportedLang } from "@/types/contracts";

interface DiscrepancyAlertProps {
  voiceOrEnteredGrams: string | number | null;
  ocrUg: number | null;
  toleranceGrams?: number;
  lang: SupportedLang;
  onUseScaleWeight?: (scaleGrams: string) => void;
}

export function DiscrepancyAlert({
  voiceOrEnteredGrams,
  ocrUg,
  toleranceGrams,
  lang,
  onUseScaleWeight,
}: DiscrepancyAlertProps) {
  const t = getDictionary(lang);
  if (voiceOrEnteredGrams === null || voiceOrEnteredGrams === "" || ocrUg === null) {
    return null;
  }

  let enteredUg: number;
  let tolUg: number;
  try {
    enteredUg = gramsStringToMicrograms(voiceOrEnteredGrams);
    const defaultTol =
      process.env.NEXT_PUBLIC_DISCREPANCY_TOLERANCE_GRAMS ?? "0.05";
    tolUg = gramsStringToMicrograms(toleranceGrams ?? defaultTol);
  } catch {
    return null;
  }

  const diffBig = BigInt(enteredUg) - BigInt(ocrUg);
  const absDiffBig = diffBig < 0n ? -diffBig : diffBig;

  if (absDiffBig <= BigInt(tolUg)) {
    return null;
  }

  const scaleGramsFormatted = formatMicrogramsToGrams(ocrUg);
  const enteredFormatted = formatMicrogramsToGrams(enteredUg);
  const diffFormatted = formatMicrogramsToGrams(absDiffBig);

  return (
    <div
      role="alert"
      className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-sm font-bold text-amber-900">
            {t.discrepancyWarning}
          </p>
          <p className="text-xs text-amber-800">{t.discrepancySubtext}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 font-mono text-xs tabular-nums">
            <span>
              Entered/Spoken: <strong>{enteredFormatted} g</strong>
            </span>
            <span>
              Scale OCR: <strong>{scaleGramsFormatted} g</strong>
            </span>
            <span className="text-rose-700 font-bold">
              Δ {diffFormatted} g
            </span>
          </div>
          {onUseScaleWeight && (
            <button
              type="button"
              onClick={() => onUseScaleWeight(scaleGramsFormatted)}
              className="mt-2 inline-flex min-h-[36px] items-center rounded-lg border border-amber-700 bg-white px-3 py-1 text-xs font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
            >
              {t.useScaleWeight} ({scaleGramsFormatted} g)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
