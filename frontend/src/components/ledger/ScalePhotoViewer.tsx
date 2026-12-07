"use client";

import { useState } from "react";
import { Camera, X } from "lucide-react";
import { formatMicrogramsToGrams } from "@/lib/gold-math";

interface ScalePhotoViewerProps {
  url: string;
  ocrUg?: number | null;
  label?: string;
}

export function ScalePhotoViewer({
  url,
  ocrUg,
  label = "Scale Photo",
}: ScalePhotoViewerProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group relative flex items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 p-1.5 text-left hover:border-amber-400 transition-colors cursor-pointer"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={label}
          className="h-12 w-12 rounded object-cover border border-stone-200"
        />
        <div className="pr-1">
          <div className="flex items-center gap-1 text-xs font-semibold text-stone-700 group-hover:text-amber-700">
            <Camera className="h-3.5 w-3.5" />
            <span>{label}</span>
          </div>
          {ocrUg !== null && ocrUg !== undefined && (
            <div className="font-mono tabular-nums text-[11px] text-stone-500">
              OCR: {formatMicrogramsToGrams(ocrUg)} g
            </div>
          )}
        </div>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="relative max-w-2xl w-full rounded-xl bg-white p-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-stone-900">
                {label}
                {ocrUg !== null && ocrUg !== undefined
                  ? ` — Scale OCR: ${formatMicrogramsToGrams(ocrUg)} g`
                  : ""}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900 cursor-pointer"
                aria-label="Close photo preview"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={url}
              alt={label}
              className="max-h-[75vh] w-full rounded-lg object-contain bg-stone-950"
            />
          </div>
        </div>
      )}
    </>
  );
}
