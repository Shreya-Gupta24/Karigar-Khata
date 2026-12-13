"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { ArrowLeft, Flame, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  computeRefinerAllocations,
  formatMicrogramsToGrams,
  gramsStringToMicrograms,
} from "@/lib/gold-math";
import { TopNav } from "@/components/shared/TopNav";
import { ScrapCreditCard } from "@/components/agents/ScrapCreditCard";
import type { ProposalDTO, SupportedLang } from "@/types/contracts";

interface EligibleScrapItem {
  entryId: string;
  orderId: string;
  itemDescription: string;
  purityLabel: string;
  karigarName: string;
  fineGoldUg: number;
  grossWeightUg: number;
  createdAt: string;
}

export default function JewellerRefinerPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [lang, setLang] = useState<SupportedLang>("en-IN");
  const [items, setItems] = useState<EligibleScrapItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [totalDustGrams, setTotalDustGrams] = useState("12.0000");
  const [recoveredFineGrams, setRecoveredFineGrams] = useState("8.5000");
  const [proposals, setProposals] = useState<ProposalDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    try {
      const token = await getToken();
      const [meRes, scrapRes] = await Promise.all([
        apiFetch<{ preferredLang: SupportedLang } | null>("/api/users/me", token),
        apiFetch<EligibleScrapItem[]>("/api/refiner/eligible-scrap", token),
      ]);
      if (meRes.data) setLang(meRes.data.preferredLang);
      if (scrapRes.error) {
        setError(scrapRes.error);
      } else if (scrapRes.data) {
        setItems(scrapRes.data);
        setSelectedIds(new Set(scrapRes.data.map((i) => i.entryId)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load eligible scrap.");
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, getToken]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadData();
    }, 0);
    return () => clearTimeout(id);
  }, [loadData]);

  const selectedItems = useMemo(
    () => items.filter((i) => selectedIds.has(i.entryId)),
    [items, selectedIds]
  );

  const previewAllocations = useMemo(() => {
    try {
      const recoveredUg = gramsStringToMicrograms(recoveredFineGrams);
      if (recoveredUg <= 0 || selectedItems.length === 0) return [];
      return computeRefinerAllocations(
        recoveredUg,
        selectedItems.map((i) => ({
          orderId: i.orderId,
          eligibleScrapFineUg: i.fineGoldUg,
          sourceScrapEntryId: i.entryId,
        }))
      );
    } catch {
      return [];
    }
  }, [recoveredFineGrams, selectedItems]);

  function toggleItem(entryId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(entryId)) next.delete(entryId);
      else next.add(entryId);
      return next;
    });
  }

  async function handleSubmitBatch(e: React.FormEvent) {
    e.preventDefault();
    if (selectedItems.length === 0) {
      setError("Select at least one confirmed scrap entry.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const totalDustUg = gramsStringToMicrograms(totalDustGrams);
      const recoveredFineGoldUg = gramsStringToMicrograms(recoveredFineGrams);
      const token = await getToken();
      const res = await apiFetch<{ batchId: string; proposals: ProposalDTO[] }>(
        "/api/agents/scrap",
        token,
        {
          method: "POST",
          body: JSON.stringify({
            totalDustUg,
            recoveredFineGoldUg,
            contributions: selectedItems.map((i) => ({
              orderId: i.orderId,
              eligibleScrapFineUg: i.fineGoldUg,
              sourceScrapEntryId: i.entryId,
            })),
          }),
        }
      );
      if (res.error || !res.data) {
        setError(res.error ?? "Failed to run Scrap-to-Refiner agent.");
        return;
      }
      setProposals(res.data.proposals);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit batch.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6]">
      <TopNav role="JEWELLER" lang={lang} onLangChange={setLang} />

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between">
          <div>
            <Link
              href="/jeweller"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Shop Overview
            </Link>
            <h1 className="mt-1 flex items-center gap-2 text-xl font-extrabold text-stone-900">
              <Flame className="h-5 w-5 text-amber-700" />
              Refiner Scrap & Dust Batch
            </h1>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form
          onSubmit={handleSubmitBatch}
          className="space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase text-stone-600">
                Total Raw Dust / Filings Sent (g)
              </label>
              <input
                type="text"
                required
                value={totalDustGrams}
                onChange={(e) => setTotalDustGrams(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase text-stone-600">
                Recovered 24K999 Fine Gold (g)
              </label>
              <input
                type="text"
                required
                value={recoveredFineGrams}
                onChange={(e) => setRecoveredFineGrams(e.target.value)}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm"
              />
            </div>
          </div>

          <div>
            <h2 className="text-xs font-semibold uppercase text-stone-600">
              Eligible Confirmed Scrap Entries
            </h2>
            {loading ? (
              <p className="mt-2 text-sm text-stone-500">Loading scrap entries...</p>
            ) : items.length === 0 ? (
              <p className="mt-2 rounded-lg bg-stone-50 p-3 text-sm text-stone-600">
                No unallocated confirmed RETURN_SCRAP entries found.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {items.map((item) => {
                  const checked = selectedIds.has(item.entryId);
                  const alloc = previewAllocations.find(
                    (a) => a.sourceScrapEntryId === item.entryId
                  );
                  return (
                    <label
                      key={item.entryId}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border p-3 ${
                        checked
                          ? "border-amber-400 bg-amber-50/40"
                          : "border-stone-200 bg-white"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleItem(item.entryId)}
                          className="h-4 w-4 accent-amber-700"
                        />
                        <div>
                          <p className="text-sm font-bold text-stone-900">
                            {item.itemDescription} ({item.purityLabel})
                          </p>
                          <p className="text-xs text-stone-600">
                            Karigar: {item.karigarName}
                          </p>
                        </div>
                      </div>
                      <div className="text-right font-mono text-xs tabular-nums">
                        <p className="font-bold text-stone-900">
                          {formatMicrogramsToGrams(item.fineGoldUg)} g fine scrap
                        </p>
                        {alloc && (
                          <p className="font-semibold text-emerald-700">
                            → +{formatMicrogramsToGrams(alloc.allocatedFineGoldUg)} g credit
                          </p>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || selectedItems.length === 0}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-700 px-5 text-sm font-bold text-white hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            {submitting
              ? "Computing & Generating Proposals..."
              : "Allocate Refiner Gold & Run Scrap-to-Refiner Agent"}
          </button>
        </form>

        {proposals.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
              Generated Scrap Credit Proposals
            </h2>
            {proposals.map((p) => (
              <ScrapCreditCard
                key={p.id}
                proposal={p}
                currentRole="JEWELLER"
                lang={lang}
                onResponded={() => void loadData()}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
