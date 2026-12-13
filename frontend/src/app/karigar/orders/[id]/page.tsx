"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { ArrowLeft, Award, BookOpen, CheckCircle2, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { getDictionary } from "@/lib/i18n";
import { useRealtimeLedger } from "@/hooks/useRealtimeLedger";
import { TopNav } from "@/components/shared/TopNav";
import { OrderStatusBadge } from "@/components/shared/StatusBadge";
import { LedgerTimeline } from "@/components/ledger/LedgerTimeline";
import type { LedgerEntryWithOtp } from "@/components/ledger/EntryCard";
import { SettlementCard } from "@/components/agents/SettlementCard";
import { ScrapCreditCard } from "@/components/agents/ScrapCreditCard";
import { KarigarConfirmModal } from "@/components/modals/KarigarConfirmModal";
import type {
  LedgerEntryDTO,
  OrderStatus,
  ProposalDTO,
  SupportedLang,
} from "@/types/contracts";

interface OrderDetailPayload {
  order: {
    id: string;
    jewellerName: string;
    itemDescription: string;
    purityLabel: string;
    agreedWastageBps: number;
    dueDate: string;
    status: OrderStatus;
  };
  entries: LedgerEntryWithOtp[];
  proposals: ProposalDTO[];
}

export default function KarigarOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const [lang, setLang] = useState<SupportedLang>("bn-IN");
  const [data, setData] = useState<OrderDetailPayload | null>(null);
  const [modalEntry, setModalEntry] = useState<LedgerEntryDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const t = getDictionary(lang);

  const fetchDetail = useCallback(async () => {
    if (!isLoaded || !isSignedIn || !orderId) return;
    try {
      const token = await getToken();
      const [meRes, detailRes] = await Promise.all([
        apiFetch<{ preferredLang: SupportedLang } | null>("/api/users/me", token),
        apiFetch<OrderDetailPayload>(`/api/orders/${orderId}`, token),
      ]);
      if (meRes.data) setLang(meRes.data.preferredLang);
      if (detailRes.error || !detailRes.data) {
        setError(detailRes.error ?? "Failed to load order.");
      } else {
        setError(null);
        setData(detailRes.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load order.");
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, orderId, getToken]);

  useEffect(() => {
    const id = setTimeout(() => {
      void fetchDetail();
    }, 0);
    return () => clearTimeout(id);
  }, [fetchDetail]);

  const { syncState } = useRealtimeLedger({
    orderId,
    onUpdate: fetchDetail,
    enabled: isSignedIn && Boolean(orderId),
  });

  const pendingConfirmations = (data?.entries ?? []).filter(
    (e) => !e.confirmations.some((c) => c.role === "KARIGAR")
  );

  return (
    <div className="min-h-screen bg-[#FAF9F6] pb-24">
      <TopNav
        role="KARIGAR"
        lang={lang}
        onLangChange={setLang}
        syncState={syncState}
      />

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        <Link
          href="/karigar"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {t.myLedger}
        </Link>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loading || !data ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
            Loading order ledger...
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h1 className="text-lg font-extrabold text-stone-900">
                    {data.order.itemDescription}
                  </h1>
                  <p className="mt-0.5 text-xs text-stone-600">
                    Shop: {data.order.jewellerName} · {data.order.purityLabel} ·
                    Agreed Wastage {(data.order.agreedWastageBps / 100).toFixed(2)}%
                  </p>
                </div>
                <OrderStatusBadge status={data.order.status} lang={lang} />
              </div>

              {pendingConfirmations.length > 0 && (
                <button
                  type="button"
                  onClick={() => setModalEntry(pendingConfirmations[0])}
                  className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-700 px-4 text-sm font-bold text-white hover:bg-amber-800 cursor-pointer"
                >
                  <CheckCircle2 className="h-5 w-5" />
                  Verify Pending Weight ({pendingConfirmations.length})
                </button>
              )}
            </div>

            {data.proposals.length > 0 && (
              <div className="space-y-4">
                {data.proposals.map((p) =>
                  p.agentType === "SETTLEMENT" ? (
                    <SettlementCard
                      key={p.id}
                      proposal={p}
                      currentRole="KARIGAR"
                      lang={lang}
                      onResponded={() => void fetchDetail()}
                    />
                  ) : p.agentType === "SCRAP" ? (
                    <ScrapCreditCard
                      key={p.id}
                      proposal={p}
                      currentRole="KARIGAR"
                      lang={lang}
                      onResponded={() => void fetchDetail()}
                    />
                  ) : null
                )}
              </div>
            )}

            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
                Append-Only Ledger Timeline
              </h2>
              <LedgerTimeline entries={data.entries} lang={lang} />
            </section>
          </>
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white">
        <div className="mx-auto grid max-w-3xl grid-cols-3">
          <Link
            href="/karigar"
            className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-bold text-amber-700"
          >
            <BookOpen className="h-5 w-5" />
            {t.myLedger}
          </Link>
          <Link
            href="/karigar"
            className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-bold text-stone-600"
          >
            <Sparkles className="h-5 w-5" />
            {t.proposals}
          </Link>
          <Link
            href="/karigar/passport"
            className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-bold text-stone-600"
          >
            <Award className="h-5 w-5" />
            {t.workPassport}
          </Link>
        </div>
      </nav>

      <KarigarConfirmModal
        entry={modalEntry}
        lang={lang}
        onClose={() => setModalEntry(null)}
        onConfirmed={() => void fetchDetail()}
      />
    </div>
  );
}
