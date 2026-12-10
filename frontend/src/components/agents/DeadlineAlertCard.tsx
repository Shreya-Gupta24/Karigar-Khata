"use client";

import { useState } from "react";
import { AlertTriangle, Check, Copy, RefreshCw } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import type { DeadlineAlertCardProps } from "@/types/contracts";

export function DeadlineAlertCard({
  proposals,
  lang,
  onRunGuardian,
}: DeadlineAlertCardProps) {
  const t = getDictionary(lang);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (proposals.length === 0) return null;

  async function handleCopy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard permissions error
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50/70 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-amber-800">
          <AlertTriangle className="h-5 w-5" />
          <h3 className="text-sm font-bold">
            {t.deadlineHeader} ({proposals.length})
          </h3>
        </div>
        {onRunGuardian && (
          <button
            type="button"
            onClick={() => void onRunGuardian()}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        )}
      </div>

      <div className="space-y-2.5">
        {proposals.map((p) => {
          const m = p.computedMetrics as {
            itemDescription?: string;
            karigarName?: string;
            riskTier?: string;
            hoursToDue?: number;
          };
          const ai = p.aiNarrative as {
            suggestionEn?: string;
            whatsappDraftEn?: string;
            whatsappDraftHi?: string;
            whatsappDraftBn?: string;
          };
          const draft =
            lang === "hi-IN" && ai.whatsappDraftHi
              ? ai.whatsappDraftHi
              : lang === "bn-IN" && ai.whatsappDraftBn
              ? ai.whatsappDraftBn
              : ai.whatsappDraftEn ?? "";

          const isHigh = m.riskTier === "HIGH";

          return (
            <div
              key={p.id}
              className="rounded-lg border border-stone-200 bg-white p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-stone-900">
                  {m.itemDescription ?? "Order"} ·{" "}
                  <span className="font-normal text-stone-600">
                    {m.karigarName ?? ""}
                  </span>
                </p>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${
                    isHigh
                      ? "bg-rose-50 text-rose-700"
                      : "bg-amber-50 text-amber-700"
                  }`}
                >
                  {m.riskTier ?? "MEDIUM"} · {m.hoursToDue ?? 0}h left
                </span>
              </div>

              {ai.suggestionEn && (
                <p className="mt-1.5 text-xs text-stone-700">{ai.suggestionEn}</p>
              )}

              {draft && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-50 p-2.5">
                  <p className="text-xs italic text-stone-600 line-clamp-2">
                    &ldquo;{draft}&rdquo;
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopy(p.id, draft)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 cursor-pointer"
                  >
                    {copiedId === p.id ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        {t.copiedDraft}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        {t.copyWhatsappDraft}
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
