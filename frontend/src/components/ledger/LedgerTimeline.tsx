"use client";

import { PlusCircle } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import { EntryCard, type LedgerEntryWithOtp } from "./EntryCard";
import type { SupportedLang } from "@/types/contracts";

interface LedgerTimelineProps {
  entries: LedgerEntryWithOtp[];
  lang: SupportedLang;
  canAddCorrection?: boolean;
  onAddCorrection?: () => void;
}

export function LedgerTimeline({
  entries,
  lang,
  canAddCorrection = false,
  onAddCorrection,
}: LedgerTimelineProps) {
  const t = getDictionary(lang);

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-stone-900">
          Append-Only Gold Ledger ({entries.length})
        </h2>
        {canAddCorrection && entries.some((e) => e.entryType !== "CORRECTION") && onAddCorrection && (
          <button
            type="button"
            onClick={onAddCorrection}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer"
          >
            <PlusCircle className="h-4 w-4" />
            {t.addCorrection}
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">
          No gold entries logged on this order yet.
        </div>
      ) : (
        <div className="relative space-y-3 pl-4 before:absolute before:left-1.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-stone-200">
          {entries.map((entry) => (
            <div key={entry.id} className="relative">
              <span className="absolute -left-[15px] top-5 h-2.5 w-2.5 rounded-full border-2 border-white bg-amber-600 ring-1 ring-amber-300" />
              <EntryCard entry={entry} lang={lang} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
