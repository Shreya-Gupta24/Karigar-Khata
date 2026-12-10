"use client";

import { useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { CheckCircle2, Sparkles, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { getDictionary } from "@/lib/i18n";
import { ContestReasonModal } from "@/components/modals/ContestReasonModal";
import type { SettlementMetrics } from "@/lib/gold-math";
import type { SettlementCardProps } from "@/types/contracts";

export function SettlementCard({
  proposal,
  currentRole,
  lang,
  onResponded,
}: SettlementCardProps) {
  const { getToken } = useAuth();
  const t = getDictionary(lang);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contestOpen, setContestOpen] = useState(false);

  const metrics = proposal.computedMetrics as SettlementMetrics;
  const fmt = metrics?.formatted;
  const ai = proposal.aiNarrative as {
    statusLabel?: string;
    summaryEn?: string;
    summaryHi?: string;
    summaryBn?: string;
    resolutionOptions?: string[];
    anomalyFlag?: string | null;
  };

  const summary =
    lang === "hi-IN" && ai.summaryHi
      ? ai.summaryHi
      : lang === "bn-IN" && ai.summaryBn
      ? ai.summaryBn
      : ai.summaryEn ?? "";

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
      setError(err instanceof Error ? err.message : "Failed to approve proposal.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-xl border-2 border-indigo-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-3">
        <div className="flex items-center gap-2 text-indigo-800">
          <Sparkles className="h-5 w-5" />
          <h3 className="text-sm font-bold">{t.settlementHeader}</h3>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
            metrics?.withinWastage
              ? "bg-emerald-50 text-emerald-700"
              : "bg-rose-50 text-rose-700"
          }`}
        >
          {ai.statusLabel ??
            (metrics?.withinWastage ? "Within Wastage" : "Exceeds Wastage")}
        </span>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {fmt && (
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-lg bg-[#FAF9F6] p-3">
            <p className="text-[11px] font-semibold uppercase text-stone-500">
              Issued Fine
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-stone-900">
              {fmt.issuedGrams} g
            </p>
          </div>
          <div className="rounded-lg bg-[#FAF9F6] p-3">
            <p className="text-[11px] font-semibold uppercase text-stone-500">
              Returned + Refiner
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-stone-900">
              {fmt.returnedGrams} g
            </p>
          </div>
          <div className="rounded-lg bg-[#FAF9F6] p-3">
            <p className="text-[11px] font-semibold uppercase text-stone-500">
              Allowed Wastage
            </p>
            <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-700">
              {fmt.allowedWastageGrams} g
            </p>
          </div>
          <div className="rounded-lg bg-[#FAF9F6] p-3">
            <p className="text-[11px] font-semibold uppercase text-stone-500">
              Actual Loss
            </p>
            <p
              className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
                metrics.withinWastage ? "text-emerald-700" : "text-rose-700"
              }`}
            >
              {fmt.actualLossGrams} g
            </p>
          </div>
        </div>
      )}

      {summary && (
        <div className="mt-4 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3.5 text-sm text-stone-800">
          <p>{summary}</p>
          {Array.isArray(ai.resolutionOptions) && ai.resolutionOptions.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-stone-600">
              {ai.resolutionOptions.map((opt, idx) => (
                <li key={idx}>{opt}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Dual Approval Status */}
      <div className="mt-4 flex flex-wrap items-center gap-3 text-xs">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${
            jewellerResp?.action === "APPROVE"
              ? "bg-emerald-50 text-emerald-700"
              : jewellerResp?.action === "CONTEST"
              ? "bg-rose-50 text-rose-700"
              : "bg-amber-50 text-amber-700"
          }`}
        >
          Jeweller:{" "}
          {jewellerResp ? jewellerResp.action : "Pending"}
        </span>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${
            karigarResp?.action === "APPROVE"
              ? "bg-emerald-50 text-emerald-700"
              : karigarResp?.action === "CONTEST"
              ? "bg-rose-50 text-rose-700"
              : "bg-amber-50 text-amber-700"
          }`}
        >
          Karigar:{" "}
          {karigarResp ? karigarResp.action : "Pending"}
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
