"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { CheckCircle2, Sparkles, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { getDictionary } from "@/lib/i18n";
import { ContestReasonModal } from "@/components/modals/ContestReasonModal";
import type { ScrapCreditCardProps } from "@/types/contracts";

export function ScrapCreditCard({
  proposal,
  currentRole,
  lang,
  onResponded,
}: ScrapCreditCardProps) {
  const { getToken } = useAuth();
  const t = getDictionary(lang);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contestOpen, setContestOpen] = useState(false);

  const metrics = proposal.computedMetrics as {
    formatted?: {
      recoveredFineGoldGrams?: string;
      eligibleScrapGrams?: string;
      allocatedFineGoldGrams?: string;
    };
  };
  const ai = proposal.aiNarrative as {
    explanationEn?: string;
    explanationHi?: string;
    explanationBn?: string;
  };
  const explanation =
    lang === "hi-IN" && ai.explanationHi
      ? ai.explanationHi
      : lang === "bn-IN" && ai.explanationBn
      ? ai.explanationBn
      : ai.explanationEn ?? "";

  const jewellerResp = proposal.responses.find((r) => r.role === "JEWELLER");
  const karigarResp = proposal.responses.find((r) => r.role === "KARIGAR");
  const myResp = currentRole === "JEWELLER" ? jewellerResp : karigarResp;

  async function handleApprove() {
    setSubmitting(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await apiFetch("/api/proposals/respond", token, {
        method: "POST",
        body: JSON.stringify({
          proposalId: proposal.id,
          action: "APPROVE",
        }),
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      onResponded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to approve credit.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-xl border-2 border-amber-300 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2 border-b border-amber-100 pb-3 text-indigo-800">
        <Sparkles className="h-5 w-5" />
        <h3 className="text-sm font-bold">{t.scrapHeader}</h3>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {metrics?.formatted && (
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          <div className="rounded-lg bg-[#FAF9F6] p-3">
            <p className="text-[11px] font-semibold uppercase text-stone-500">
              Batch Recovered
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-stone-900">
              {metrics.formatted.recoveredFineGoldGrams} g
            </p>
          </div>
          <div className="rounded-lg bg-[#FAF9F6] p-3">
            <p className="text-[11px] font-semibold uppercase text-stone-500">
              Eligible Scrap
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-stone-900">
              {metrics.formatted.eligibleScrapGrams} g
            </p>
          </div>
          <div className="rounded-lg bg-emerald-50 p-3">
            <p className="text-[11px] font-semibold uppercase text-emerald-700">
              Order Credit
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-800">
              +{metrics.formatted.allocatedFineGoldGrams} g
            </p>
          </div>
        </div>
      )}

      {explanation && (
        <p className="mt-3 rounded-lg bg-indigo-50/50 p-3 text-sm text-stone-800">
          {explanation}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-stone-100 px-2.5 py-1 font-semibold text-stone-700">
          Jeweller: {jewellerResp ? jewellerResp.action : "Pending"}
        </span>
        <span className="rounded-full bg-stone-100 px-2.5 py-1 font-semibold text-stone-700">
          Karigar: {karigarResp ? karigarResp.action : "Pending"}
        </span>
      </div>

      {!myResp && (
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleApprove()}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitting ? "Approving..." : t.approveProposal}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => setContestOpen(true)}
            className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-rose-300 bg-white px-4 text-sm font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-60 cursor-pointer"
          >
            <XCircle className="h-4 w-4" />
            {t.contestProposal}
          </button>
        </div>
      )}

      <ContestReasonModal
        isOpen={contestOpen}
        proposalId={proposal.id}
        onClose={() => setContestOpen(false)}
        onSubmitted={() => onResponded?.()}
      />
    </div>
  );
}
