"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Sparkles,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { getDictionary } from "@/lib/i18n";
import { useRealtimeLedger } from "@/hooks/useRealtimeLedger";
import { TopNav } from "@/components/shared/TopNav";
import { OrderStatusBadge } from "@/components/shared/StatusBadge";
import { WeightDisplay } from "@/components/shared/WeightDisplay";
import { KarigarConfirmModal } from "@/components/modals/KarigarConfirmModal";
import type {
  LedgerEntryDTO,
  OrderStatus,
  ProposalDTO,
  SupportedLang,
  UserRole,
} from "@/types/contracts";

interface KarigarOrderItem {
  id: string;
  jewellerName: string;
  itemDescription: string;
  purityLabel: string;
  agreedWastageBps: number;
  dueDate: string;
  status: OrderStatus;
  issuedFineUg: number;
  pendingKarigarCount: number;
}

interface OrderDetailPayload {
  entries: LedgerEntryDTO[];
  proposals: ProposalDTO[];
}

export default function KarigarDashboardPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const [lang, setLang] = useState<SupportedLang>("bn-IN");
  const [orders, setOrders] = useState<KarigarOrderItem[]>([]);
  const [pendingEntry, setPendingEntry] = useState<LedgerEntryDTO | null>(null);
  const [pendingProposalsCount, setPendingProposalsCount] = useState(0);
  const [tab, setTab] = useState<"ledger" | "proposals">("ledger");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const t = getDictionary(lang);

  const loadDashboard = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    try {
      const token = await getToken();
      const meRes = await apiFetch<{
        role: UserRole;
        preferredLang: SupportedLang;
      } | null>("/api/users/me", token);

      if (meRes.error === null && meRes.data === null) {
        router.replace("/onboarding");
        return;
      }
      if (meRes.error || !meRes.data) {
        setError(meRes.error ?? "Could not verify user session. Please retry.");
        return;
      }
      if (meRes.data.role === "JEWELLER") {
        router.replace("/jeweller");
        return;
      }
      setLang(meRes.data.preferredLang);

      const ordersRes = await apiFetch<KarigarOrderItem[]>("/api/orders", token);
      if (ordersRes.error) {
        setError(ordersRes.error);
        return;
      }
      const list = ordersRes.data ?? [];
      setOrders(list);

      // Check first order with pending Karigar confirmation to auto-trigger KarigarConfirmModal
      const withPending = list.find((o) => o.pendingKarigarCount > 0);
      if (withPending) {
        const detail = await apiFetch<OrderDetailPayload>(
          `/api/orders/${withPending.id}`,
          token
        );
        const firstUnconfirmed = detail.data?.entries.find(
          (e) => !e.confirmations.some((c) => c.role === "KARIGAR")
        );
        setPendingEntry(firstUnconfirmed ?? null);
      } else {
        setPendingEntry(null);
      }

      setPendingProposalsCount(
        list.filter((o) => o.status === "PENDING_SETTLEMENT").length
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, getToken, router]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadDashboard();
    }, 0);
    return () => clearTimeout(id);
  }, [loadDashboard]);

  const { syncState } = useRealtimeLedger({
    onUpdate: loadDashboard,
    enabled: isSignedIn,
  });

  const displayedOrders = useMemo(() => {
    if (tab === "proposals") {
      return orders.filter(
        (o) => o.status === "PENDING_SETTLEMENT" || o.status === "CONTESTED"
      );
    }
    return orders;
  }, [orders, tab]);

  return (
    <div className="min-h-screen bg-[#FAF9F6] pb-24">
      <TopNav
        role="KARIGAR"
        lang={lang}
        onLangChange={setLang}
        syncState={syncState}
      />

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {pendingEntry && (
          <button
            type="button"
            onClick={() => setPendingEntry(pendingEntry)}
            className="flex min-h-[56px] w-full items-center justify-between rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 text-left shadow-sm cursor-pointer"
          >
            <div>
              <p className="text-sm font-extrabold text-amber-900">
                {t.newGoldEntryPrompt}
              </p>
              <p className="text-xs text-amber-800">
                Tap to verify & confirm weight on your ledger
              </p>
            </div>
            <span className="rounded-xl bg-amber-700 px-3 py-2 text-xs font-bold text-white">
              Verify Now
            </span>
          </button>
        )}

        <div className="flex items-center justify-between">
          <h1 className="text-lg font-extrabold text-stone-900">
            {tab === "proposals" ? t.proposals : t.myLedger}
          </h1>
          <span className="font-mono text-xs text-stone-500">
            {displayedOrders.length} orders
          </span>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
            Loading your job orders...
          </div>
        ) : displayedOrders.length === 0 ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center text-sm text-stone-600">
            {tab === "proposals"
              ? "No pending AI settlement proposals right now."
              : "No job orders assigned yet."}
          </div>
        ) : (
          <div className="space-y-3">
            {displayedOrders.map((order) => (
              <Link
                key={order.id}
                href={`/karigar/orders/${order.id}`}
                className="block rounded-2xl border border-stone-200 bg-white p-4 shadow-sm transition hover:border-amber-400"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-stone-900">
                        {order.itemDescription}
                      </h2>
                      <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-xs font-bold text-amber-800">
                        {order.purityLabel}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-stone-600">
                      Shop: {order.jewellerName} · Due{" "}
                      {new Date(order.dueDate).toLocaleDateString("en-IN")}
                    </p>
                  </div>
                  <OrderStatusBadge status={order.status} lang={lang} />
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-stone-100 pt-3">
                  <WeightDisplay micrograms={order.issuedFineUg} className="text-sm font-bold text-stone-900" />
                  {order.pendingKarigarCount > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                      <Clock className="h-3.5 w-3.5" />
                      {order.pendingKarigarCount} to confirm
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Synced
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      {/* Mobile Bottom Nav (min-h-[56px]) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white">
        <div className="mx-auto grid max-w-5xl grid-cols-3">
          <button
            type="button"
            onClick={() => setTab("ledger")}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-bold cursor-pointer ${
              tab === "ledger" ? "text-amber-700" : "text-stone-500"
            }`}
          >
            <BookOpen className="h-5 w-5" />
            {t.myLedger}
          </button>

          <button
            type="button"
            onClick={() => setTab("proposals")}
            className={`relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-bold cursor-pointer ${
              tab === "proposals" ? "text-amber-700" : "text-stone-500"
            }`}
          >
            <div className="relative">
              <Sparkles className="h-5 w-5" />
              {pendingProposalsCount > 0 && (
                <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-700 px-1 text-[10px] font-bold text-white">
                  {pendingProposalsCount}
                </span>
              )}
            </div>
            {t.proposals}
          </button>

          <Link
            href="/karigar/passport"
            className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-bold text-stone-600 hover:text-amber-700"
          >
            <Award className="h-5 w-5" />
            {t.workPassport}
          </Link>
        </div>
      </nav>

      <KarigarConfirmModal
        entry={pendingEntry}
        lang={lang}
        onClose={() => setPendingEntry(null)}
        onConfirmed={() => void loadDashboard()}
      />
    </div>
  );
}
