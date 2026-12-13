"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { ArrowLeft, Calendar, Mic, X } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  computeFineGoldUg,
  computeNetGoldUg,
  computeSettlementMetrics,
  gramsStringToMicrograms,
} from "@/lib/gold-math";
import { getDictionary } from "@/lib/i18n";
import { useRealtimeLedger } from "@/hooks/useRealtimeLedger";
import { TopNav } from "@/components/shared/TopNav";
import { OrderStatusBadge } from "@/components/shared/StatusBadge";
import { WeightDisplay } from "@/components/shared/WeightDisplay";
import { LedgerTimeline } from "@/components/ledger/LedgerTimeline";
import type { LedgerEntryWithOtp } from "@/components/ledger/EntryCard";
import { SettlementCard } from "@/components/agents/SettlementCard";
import { ScrapCreditCard } from "@/components/agents/ScrapCreditCard";
import type {
  OrderStatus,
  ProposalDTO,
  SupportedLang,
  UserRole,
} from "@/types/contracts";

interface OrderDetail {
  id: string;
  jewellerId: string;
  karigarId: string;
  jewellerName: string;
  karigarName: string;
  karigarPhone: string;
  itemDescription: string;
  purityLabel: string;
  purityFinenessPpt: number;
  agreedWastageBps: number;
  dueDate: string;
  weddingDate: string | null;
  status: OrderStatus;
  paymentClockStartedAt: string | null;
  createdAt: string;
}

interface OrderDetailPayload {
  order: OrderDetail;
  entries: LedgerEntryWithOtp[];
  proposals: ProposalDTO[];
  allocatedSourceScrapEntryIds: string[];
}

export default function JewellerOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const [lang, setLang] = useState<SupportedLang>("en-IN");
  const [data, setData] = useState<OrderDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Correction modal state
  const [showCorrection, setShowCorrection] = useState(false);
  const [correctsEntryId, setCorrectsEntryId] = useState("");
  const [adjustmentDirection, setAdjustmentDirection] = useState<
    "ADD" | "SUBTRACT"
  >("ADD");
  const [correctionGrams, setCorrectionGrams] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [submittingCorrection, setSubmittingCorrection] = useState(false);

  const t = getDictionary(lang);

  const fetchDetail = useCallback(async () => {
    if (!isLoaded || !isSignedIn || !orderId) return;
    try {
      const token = await getToken();
      const [meRes, detailRes] = await Promise.all([
        apiFetch<{ role: UserRole; preferredLang: SupportedLang } | null>(
          "/api/users/me",
          token
        ),
        apiFetch<OrderDetailPayload>(`/api/orders/${orderId}`, token),
      ]);
      if (meRes.data) {
        setLang(meRes.data.preferredLang);
      }
      if (detailRes.error || !detailRes.data) {
        setError(detailRes.error ?? "Failed to load order detail.");
      } else {
        setError(null);
        setData(detailRes.data);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load order detail."
      );
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, orderId, getToken]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void fetchDetail();
    }, 0);
    return () => window.clearTimeout(id);
  }, [fetchDetail]);

  const { syncState } = useRealtimeLedger({
    orderId,
    onUpdate: fetchDetail,
    enabled: isSignedIn && Boolean(orderId),
  });

  const correctableEntries = useMemo(
    () => (data?.entries ?? []).filter((e) => e.entryType !== "CORRECTION"),
    [data]
  );

  const selectedCorrectsEntryId =
    correctsEntryId || correctableEntries[0]?.id || "";

  const metrics = useMemo(() => {
    if (!data) return null;
    const confirmedEntries = data.entries.filter((e) => {
      const j = e.confirmations.find((c) => c.role === "JEWELLER");
      const k = e.confirmations.find((c) => c.role === "KARIGAR");
      return j?.decision === "CONFIRMED" && k?.decision === "CONFIRMED";
    });
    return computeSettlementMetrics(
      confirmedEntries,
      data.order.agreedWastageBps,
      new Set(data.allocatedSourceScrapEntryIds)
    );
  }, [data]);

  async function handleSubmitCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setError(null);

    let grossUg: number;
    try {
      grossUg = gramsStringToMicrograms(correctionGrams);
      if (grossUg <= 0) throw new Error("Weight must be greater than zero.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid weight.");
      return;
    }

    if (!correctionReason.trim() || !selectedCorrectsEntryId) {
      setError("Select an entry and provide a reason for the correction.");
      return;
    }

    setSubmittingCorrection(true);
    try {
      const netUg = computeNetGoldUg(grossUg, 0);
      computeFineGoldUg(netUg, data.order.purityFinenessPpt);

      const token = await getToken();
      const res = await apiFetch<{ entryId: string }>("/api/ledger/entry", token, {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: crypto.randomUUID(),
          orderId: data.order.id,
          entryType: "CORRECTION",
          grossWeightUg: grossUg,
          nonGoldWeightUg: 0,
          purityFinenessPpt: data.order.purityFinenessPpt,
          correctsEntryId: selectedCorrectsEntryId,
          adjustmentDirection,
          correctionReason: correctionReason.trim(),
        }),
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setShowCorrection(false);
      setCorrectionGrams("");
      setCorrectionReason("");
      await fetchDetail();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to submit correction."
      );
    } finally {
      setSubmittingCorrection(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-stone-900">
      <TopNav
        role="JEWELLER"
        lang={lang}
        onLangChange={setLang}
        syncState={syncState}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/jeweller"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="h-4 w-4" />
            {t.backToOrders}
          </Link>

          <Link
            href={`/jeweller/issue?orderId=${orderId}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800"
          >
            <Mic className="h-3.5 w-3.5" />
            {t.issueByVoice}
          </Link>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loading || !data ? (
          <div className="rounded-xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
            {loading ? "Loading order ledger..." : "Order unavailable."}
          </div>
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Left / Main Column: Order Header & Immutable Timeline */}
            <div className="space-y-6 lg:col-span-7 xl:col-span-8">
              <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="text-xl font-bold text-stone-900">
                        {data.order.itemDescription}
                      </h1>
                      <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-xs font-semibold text-amber-800 border border-amber-200">
                        {data.order.purityLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-stone-600">
                      {t.karigarLabel}:{" "}
                      <strong className="text-stone-900">
                        {data.order.karigarName}
                      </strong>{" "}
                      <span className="font-mono text-xs text-stone-500">
                        ({data.order.karigarPhone})
                      </span>
                    </p>
                  </div>

                  <OrderStatusBadge status={data.order.status} lang={lang} />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-stone-100 pt-4 text-xs sm:grid-cols-4">
                  <div>
                    <span className="text-stone-500">{t.agreedWastage}</span>
                    <div className="mt-0.5 font-mono text-sm font-bold text-stone-900">
                      {(data.order.agreedWastageBps / 100).toFixed(2)}%
                    </div>
                  </div>
                  <div>
                    <span className="text-stone-500">{t.dueDate}</span>
                    <div className="mt-0.5 flex items-center gap-1 font-medium text-stone-900">
                      <Calendar className="h-3.5 w-3.5 text-stone-400" />
                      {new Date(data.order.dueDate).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </div>
                  </div>
                  <div>
                    <span className="text-stone-500">{t.weddingDate}</span>
                    <div className="mt-0.5 font-medium text-stone-900">
                      {data.order.weddingDate
                        ? new Date(data.order.weddingDate).toLocaleDateString(
                            "en-IN",
                            {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            }
                          )
                        : "—"}
                    </div>
                  </div>
                  {metrics && (
                    <div>
                      <span className="text-stone-500">Confirmed Issued</span>
                      <div className="mt-0.5 text-sm font-bold text-amber-800">
                        <WeightDisplay
                          micrograms={metrics.issuedFineUg}
                          suffix="g fine"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </section>

              {/* Append-Only Ledger Timeline */}
              <LedgerTimeline
                entries={data.entries}
                lang={lang}
                canAddCorrection={true}
                onAddCorrection={() => setShowCorrection(true)}
              />
            </div>

            {/* Right Sticky Sidebar: Live Fine-Gold Reconciliation & AI Proposals */}
            <aside className="space-y-4 lg:col-span-5 xl:col-span-4 lg:sticky lg:top-20">
              {metrics && (
                <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3">
                    <h2 className="text-sm font-bold text-stone-900">
                      Live Fine-Gold Reconciliation
                    </h2>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        metrics.withinWastage
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : "bg-rose-50 text-rose-700 border border-rose-200"
                      }`}
                    >
                      {metrics.withinWastage
                        ? "Within Wastage"
                        : "Exceeds Wastage"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl bg-[#FAF9F6] p-3 border border-stone-100">
                      <div className="text-[11px] font-semibold uppercase text-stone-500">
                        Issued Fine
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-stone-900">
                        {metrics.formatted.issuedGrams} g
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FAF9F6] p-3 border border-stone-100">
                      <div className="text-[11px] font-semibold uppercase text-stone-500">
                        Returned Fine
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-stone-900">
                        {metrics.formatted.returnedGrams} g
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FAF9F6] p-3 border border-stone-100">
                      <div className="text-[11px] font-semibold uppercase text-stone-500">
                        Refiner Credit
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-indigo-800">
                        {metrics.formatted.refinerCreditGrams} g
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FAF9F6] p-3 border border-stone-100">
                      <div className="text-[11px] font-semibold uppercase text-stone-500">
                        Allowed Wastage
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-emerald-700">
                        {metrics.formatted.allowedWastageGrams} g
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-stone-600">
                      Actual Fine-Gold Loss
                    </span>
                    <span
                      className={`font-mono text-sm font-bold tabular-nums ${
                        metrics.withinWastage
                          ? "text-emerald-700"
                          : "text-rose-700"
                      }`}
                    >
                      {metrics.formatted.actualLossGrams} g
                    </span>
                  </div>

                  {!metrics.withinWastage && (
                    <div className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                      <span className="font-semibold">Excess Gap Above Limit</span>
                      <span className="font-mono text-sm font-bold tabular-nums">
                        {metrics.formatted.excessGapGrams} g
                      </span>
                    </div>
                  )}
                </section>
              )}

              {data.proposals.length > 0 ? (
                <section className="space-y-3">
                  {data.proposals.map((proposal) => {
                    if (proposal.agentType === "SETTLEMENT") {
                      return (
                        <SettlementCard
                          key={proposal.id}
                          proposal={proposal}
                          currentRole="JEWELLER"
                          lang={lang}
                          onResponded={fetchDetail}
                        />
                      );
                    }
                    if (proposal.agentType === "SCRAP") {
                      return (
                        <ScrapCreditCard
                          key={proposal.id}
                          proposal={proposal}
                          currentRole="JEWELLER"
                          lang={lang}
                          onResponded={fetchDetail}
                        />
                      );
                    }
                    return null;
                  })}
                </section>
              ) : (
                <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-5 text-xs text-stone-500">
                  AI Settlement &amp; Scrap Credit proposals will appear here
                  once the Karigar confirms a finished or scrap return entry.
                </div>
              )}
            </aside>
          </div>
        )}
      </main>

      {/* Add Correction Entry Modal */}
      {showCorrection && data && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowCorrection(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <h2 className="text-base font-bold text-stone-900">
                Append Correction Entry
              </h2>
              <button
                type="button"
                onClick={() => setShowCorrection(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitCorrection} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-stone-600">
                  Entry to Adjust
                </label>
                <select
                  value={selectedCorrectsEntryId}
                  onChange={(e) => setCorrectsEntryId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                >
                  {correctableEntries.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      #{entry.id.slice(0, 8)} · {entry.entryType}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-stone-600">
                    Direction
                  </label>
                  <select
                    value={adjustmentDirection}
                    onChange={(e) =>
                      setAdjustmentDirection(
                        e.target.value as "ADD" | "SUBTRACT"
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="ADD">+ ADD</option>
                    <option value="SUBTRACT">- SUBTRACT</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-stone-600">
                    Weight (grams)
                  </label>
                  <input
                    type="text"
                    required
                    value={correctionGrams}
                    onChange={(e) => setCorrectionGrams(e.target.value)}
                    placeholder="0.5000"
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-stone-600">
                  Reason (Audit Trail)
                </label>
                <textarea
                  required
                  rows={2}
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="e.g., Re-weighed without wax bead"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCorrection(false)}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingCorrection}
                  className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
                >
                  {submittingCorrection ? "Submitting..." : "Post Correction"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
