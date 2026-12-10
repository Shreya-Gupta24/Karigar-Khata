"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { AlertTriangle, CheckCircle2, Scale, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { formatMicrogramsToGrams } from "@/lib/gold-math";
import { getDictionary } from "@/lib/i18n";
import { AudioPlayer } from "@/components/ledger/AudioPlayer";
import type { KarigarConfirmModalProps } from "@/types/contracts";

export function KarigarConfirmModal({
  entry,
  lang,
  onClose,
  onConfirmed,
}: KarigarConfirmModalProps) {
  const { getToken } = useAuth();
  const t = getDictionary(lang);

  const [flagMode, setFlagMode] = useState(false);
  const [flagReason, setFlagReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!entry) return null;

  const grossGrams = formatMicrogramsToGrams(entry.grossWeightUg);
  const nonGoldGrams = formatMicrogramsToGrams(entry.nonGoldWeightUg);
  const fineGrams = formatMicrogramsToGrams(entry.fineGoldUg);

  async function submitDecision(decision: "CONFIRMED" | "FLAGGED_INCORRECT") {
    if (!entry) return;
    if (decision === "FLAGGED_INCORRECT" && !flagReason.trim()) {
      setError("Please enter why the weight is incorrect.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await apiFetch("/api/ledger/confirm", token, {
        method: "POST",
        body: JSON.stringify({
          entryId: entry.id,
          decision,
          method: "AUTHENTICATED_DEVICE",
          flagReason: decision === "FLAGGED_INCORRECT" ? flagReason.trim() : undefined,
        }),
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setFlagMode(false);
      setFlagReason("");
      onConfirmed();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to confirm weight.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/60 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-lg rounded-t-2xl border border-stone-200 bg-white p-5 shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-stone-200 pb-3">
          <div className="flex items-center gap-2 text-amber-700">
            <Scale className="h-5 w-5" />
            <h2 className="text-base font-bold text-stone-900">
              {t.newGoldEntryPrompt}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-stone-500 hover:bg-stone-100 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </div>
          )}

          {/* High-contrast weight card */}
          <div className="rounded-xl border border-amber-200 bg-[#FAF9F6] p-4 text-center">
            <span className="inline-block rounded-full bg-amber-100 px-3 py-0.5 text-xs font-bold text-amber-800">
              {entry.entryType} · {entry.purityFinenessPpt}
            </span>
            <p className="mt-2 font-mono text-3xl font-extrabold tabular-nums text-stone-900">
              {grossGrams} g
            </p>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-amber-800">
              {fineGrams} g {t.fineGoldLabel}
            </p>
            {entry.nonGoldWeightUg > 0 && (
              <p className="mt-1 font-mono text-xs tabular-nums text-stone-600">
                {t.nonGoldLabel}: {nonGoldGrams} g
              </p>
            )}
          </div>

          {entry.scalePhotoUrl && (
            <div className="overflow-hidden rounded-xl border border-stone-200 bg-stone-50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={entry.scalePhotoUrl}
                alt="Weighing scale proof"
                className="max-h-48 w-full object-contain"
              />
            </div>
          )}

          {entry.voiceAudioUrl && (
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
              <p className="mb-1.5 text-xs font-semibold text-stone-600">
                {t.listenReadback}
              </p>
              <AudioPlayer src={entry.voiceAudioUrl} label={t.listenReadback} />
              {entry.voiceTranscript && (
                <p className="mt-2 text-xs italic text-stone-600">
                  &ldquo;{entry.voiceTranscript}&rdquo;
                </p>
              )}
            </div>
          )}

          {flagMode ? (
            <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/50 p-3">
              <label className="block text-xs font-bold text-rose-800">
                {t.wrongWeightReasonPrompt}
              </label>
              <textarea
                rows={2}
                value={flagReason}
                onChange={(e) => setFlagReason(e.target.value)}
                placeholder="e.g., Scale showed 24.50 g, not 25.04 g"
                className="w-full rounded-lg border border-rose-300 bg-white px-3 py-2 text-sm"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFlagMode(false)}
                  className="min-h-[48px] flex-1 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-700 cursor-pointer"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitDecision("FLAGGED_INCORRECT")}
                  className="min-h-[48px] flex-1 rounded-xl bg-rose-700 px-4 text-sm font-bold text-white hover:bg-rose-800 disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? "..." : t.submitFlag}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitDecision("CONFIRMED")}
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-base font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
              >
                <CheckCircle2 className="h-5 w-5" />
                {submitting ? "Confirming..." : `${t.confirmWeight} ✓`}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setFlagMode(true)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border-2 border-rose-300 bg-white px-5 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-60 cursor-pointer"
              >
                <AlertTriangle className="h-4 w-4" />
                {t.reportWrongWeight}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
