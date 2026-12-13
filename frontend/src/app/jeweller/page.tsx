"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import {
  AlertTriangle,
  Calendar,
  Clock,
  Mic,
  Plus,
  ShieldAlert,
  X,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { getDictionary } from "@/lib/i18n";
import { useRealtimeLedger } from "@/hooks/useRealtimeLedger";
import { TopNav } from "@/components/shared/TopNav";
import { OrderStatusBadge } from "@/components/shared/StatusBadge";
import { WeightDisplay } from "@/components/shared/WeightDisplay";
import { DeadlineAlertCard } from "@/components/agents/DeadlineAlertCard";
import type {
  OrderStatus,
  ProposalDTO,
  SupportedLang,
  UserRole,
} from "@/types/contracts";

interface OrderListItem {
  id: string;
  jewellerId: string;
  karigarId: string;
  karigarName: string;
  karigarPhone: string;
  itemDescription: string;
  purityLabel: string;
  purityFinenessPpt: number;
  agreedWastageBps: number;
  dueDate: string;
  weddingDate: string | null;
  status: OrderStatus;
  issuedFineUg: number;
  pendingKarigarCount: number;
}

interface KarigarUser {
  id: string;
  name: string;
  phone: string;
}

interface UserProfile {
  id: string;
  role: UserRole;
  preferredLang: SupportedLang;
}

const PURITY_OPTIONS = [
  { label: "22K916", ppt: 916 },
  { label: "18K750", ppt: 750 },
  { label: "14K585", ppt: 585 },
  { label: "24K999", ppt: 999 },
] as const;

export default function JewellerDashboardPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const [lang, setLang] = useState<SupportedLang>("en-IN");
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [karigars, setKarigars] = useState<KarigarUser[]>([]);
  const [deadlineProposals, setDeadlineProposals] = useState<ProposalDTO[]>([]);
  const [statusFilter, setStatusFilter] = useState<"ALL" | OrderStatus>("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create New Order modal state
  const [showNewOrder, setShowNewOrder] = useState(false);
  const [karigarId, setKarigarId] = useState("");
  const [itemDescription, setItemDescription] = useState("");
  const [purityLabel, setPurityLabel] = useState<
    "22K916" | "18K750" | "14K585" | "24K999"
  >("22K916");
  const [wastagePct, setWastagePct] = useState("4.50");
  const [dueDate, setDueDate] = useState("");
  const [weddingDate, setWeddingDate] = useState("");
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [guardianRunning, setGuardianRunning] = useState(false);

  const t = getDictionary(lang);

  const loadDashboard = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    try {
      const token = await getToken();
      const meRes = await apiFetch<UserProfile | null>("/api/users/me", token);
      if (meRes.error === null && meRes.data === null) {
        router.replace("/onboarding");
        return;
      }
      if (meRes.error || !meRes.data) {
        setError(meRes.error ?? "Could not verify user session. Please retry.");
        return;
      }
      if (meRes.data.role === "KARIGAR") {
        router.replace("/karigar");
        return;
      }
      setLang(meRes.data.preferredLang);

      const [ordersRes, karigarsRes] = await Promise.all([
        apiFetch<OrderListItem[]>("/api/orders", token),
        apiFetch<KarigarUser[]>("/api/users/karigars", token),
      ]);

      if (ordersRes.error) {
        setError(ordersRes.error);
      } else if (ordersRes.data) {
        setOrders(ordersRes.data);
      }

      if (karigarsRes.data) {
        setKarigars(karigarsRes.data);
        if (karigarsRes.data.length > 0) {
          setKarigarId((prev) => prev || karigarsRes.data![0].id);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load Jeweller dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, getToken, router]);

  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setNowMs(Date.now());
      void loadDashboard();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadDashboard]);

  const { syncState } = useRealtimeLedger({
    onUpdate: loadDashboard,
    enabled: isSignedIn,
  });

  const kpis = useMemo(() => {
    let totalFineOutUg = 0;
    let pendingConfirmations = 0;
    let weddingRisks = 0;
    const seventyTwoHoursMs = 72 * 60 * 60 * 1000;

    for (const o of orders) {
      if (o.status !== "SETTLED") {
        totalFineOutUg += o.issuedFineUg;
      }
      pendingConfirmations += o.pendingKarigarCount;
      if (o.status !== "SETTLED" && nowMs !== null) {
        const dueMs = new Date(o.dueDate).getTime();
        const wedMs = o.weddingDate ? new Date(o.weddingDate).getTime() : null;
        if (
          dueMs - nowMs <= seventyTwoHoursMs ||
          (wedMs !== null && wedMs - nowMs <= seventyTwoHoursMs)
        ) {
          weddingRisks += 1;
        }
      }
    }
    return { totalFineOutUg, pendingConfirmations, weddingRisks };
  }, [orders, nowMs]);

  const filteredOrders = useMemo(() => {
    if (statusFilter === "ALL") return orders;
    return orders.filter((o) => o.status === statusFilter);
  }, [orders, statusFilter]);

  async function handleRunDeadlineGuardian() {
    setGuardianRunning(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await apiFetch<ProposalDTO[] | { proposals?: ProposalDTO[] }>(
        "/api/agents/deadline",
        token,
        { method: "POST", body: JSON.stringify({}) }
      );
      if (res.error) {
        setError(res.error);
      } else if (Array.isArray(res.data)) {
        setDeadlineProposals(res.data);
      } else if (res.data && Array.isArray(res.data.proposals)) {
        setDeadlineProposals(res.data.proposals);
      }
    } catch {
      setError(
        "Deadline Guardian endpoint is not active yet (available after Track C integration)."
      );
    } finally {
      setGuardianRunning(false);
    }
  }

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!karigarId || !itemDescription.trim() || !dueDate) {
      setError("Please select a Karigar, item description, and due date.");
      return;
    }

    const purity = PURITY_OPTIONS.find((p) => p.label === purityLabel)!;
    const bps = Math.round(Number.parseFloat(wastagePct || "0") * 100);
    if (Number.isNaN(bps) || bps < 0) {
      setError("Enter a valid wastage percentage (e.g., 4.50).");
      return;
    }

    setCreatingOrder(true);
    try {
      const token = await getToken();
      const res = await apiFetch<{ id: string }>("/api/orders", token, {
        method: "POST",
        body: JSON.stringify({
          karigarId,
          itemDescription: itemDescription.trim(),
          purityLabel: purity.label,
          purityFinenessPpt: purity.ppt,
          agreedWastageBps: bps,
          dueDate: new Date(dueDate).toISOString(),
          weddingDate: weddingDate ? new Date(weddingDate).toISOString() : null,
        }),
      });
      if (res.error || !res.data) {
        setError(res.error ?? "Failed to create job order.");
        return;
      }
      setShowNewOrder(false);
      setItemDescription("");
      await loadDashboard();
      router.push(`/jeweller/orders/${res.data.id}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create job order."
      );
    } finally {
      setCreatingOrder(false);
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
        {/* Top KPI Strip (3 Cards) */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              {t.fineGoldOut}
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-800">
              <WeightDisplay
                micrograms={kpis.totalFineOutUg}
                suffix="g fine"
              />
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs">
            <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              {t.pendingConfirmations}
            </div>
            <div className="mt-2 flex items-center gap-2 font-mono text-2xl font-bold tabular-nums text-stone-900">
              <span>{kpis.pendingConfirmations}</span>
              {kpis.pendingConfirmations > 0 && (
                <Clock className="h-5 w-5 text-amber-600" />
              )}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col justify-between gap-2">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                {t.weddingRisks}
              </div>
              <div className="mt-2 flex items-center gap-2 font-mono text-2xl font-bold tabular-nums text-rose-700">
                <span>{kpis.weddingRisks}</span>
                {kpis.weddingRisks > 0 && (
                  <AlertTriangle className="h-5 w-5 text-rose-600" />
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={handleRunDeadlineGuardian}
              disabled={guardianRunning}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-60 cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {guardianRunning ? "Checking..." : t.runDeadlineGuardian}
            </button>
          </div>
        </section>

        {/* Conditional Deadline Guardian Banner */}
        <DeadlineAlertCard
          proposals={deadlineProposals}
          lang={lang}
          onRunGuardian={handleRunDeadlineGuardian}
        />

        {/* Action Header */}
        <section className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold text-stone-900">
            {t.activeOrders}
          </h1>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowNewOrder(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {t.newOrder}
            </button>
            <Link
              href="/jeweller/issue"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-700 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-amber-800"
            >
              <Mic className="h-4 w-4" />
              {t.issueByVoice}
            </Link>
          </div>
        </section>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: "ALL", label: t.allStatuses },
              { key: "OPEN", label: t.statusOpen },
              { key: "PENDING_SETTLEMENT", label: t.statusPendingSettlement },
              { key: "CONTESTED", label: t.statusContested },
              { key: "SETTLED", label: t.statusSettled },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                statusFilter === tab.key
                  ? "border-amber-700 bg-amber-700 text-white"
                  : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* Orders List */}
        {loading ? (
          <div className="rounded-xl border border-stone-200 bg-white p-10 text-center text-sm text-stone-500">
            Loading shop orders...
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 bg-white p-10 text-center text-sm text-stone-500">
            {t.noOrders}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredOrders.map((order) => (
              <Link
                key={order.id}
                href={`/jeweller/orders/${order.id}`}
                className="block rounded-xl border border-stone-200 bg-white p-4 shadow-xs hover:border-amber-400 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-stone-900">
                      {order.itemDescription}
                    </h2>
                    <p className="mt-0.5 text-xs text-stone-600">
                      {t.karigarLabel}:{" "}
                      <span className="font-semibold text-stone-800">
                        {order.karigarName}
                      </span>{" "}
                      <span className="font-mono text-stone-500">
                        ({order.karigarPhone})
                      </span>
                    </p>
                  </div>
                  <OrderStatusBadge status={order.status} lang={lang} />
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
                  <div className="text-sm font-bold text-amber-800">
                    <WeightDisplay
                      micrograms={order.issuedFineUg}
                      suffix="g fine"
                      purityLabel={order.purityLabel}
                    />
                  </div>
                  <div className="flex items-center gap-3 text-xs text-stone-500">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" />
                      {new Date(order.dueDate).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                      })}
                    </span>
                    {order.pendingKarigarCount > 0 && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-700 border border-amber-200">
                        {order.pendingKarigarCount} pending
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      {/* Create New Order Modal */}
      {showNewOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowNewOrder(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <h2 className="text-lg font-bold text-stone-900">
                Create New Job Order
              </h2>
              <button
                type="button"
                onClick={() => setShowNewOrder(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateOrder} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase text-stone-600">
                  Assign Karigar
                </label>
                {karigars.length === 0 ? (
                  <p className="mt-1 text-xs text-amber-700">
                    No Karigar accounts found yet. Ask your Karigar to sign up
                    and complete onboarding as a Karigar.
                  </p>
                ) : (
                  <select
                    value={karigarId}
                    onChange={(e) => setKarigarId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  >
                    {karigars.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name} ({k.phone})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-stone-600">
                  Item Description
                </label>
                <input
                  type="text"
                  required
                  value={itemDescription}
                  onChange={(e) => setItemDescription(e.target.value)}
                  placeholder="e.g., 22K916 Bridal Sitahar Necklace"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-stone-600">
                    BIS Purity
                  </label>
                  <select
                    value={purityLabel}
                    onChange={(e) =>
                      setPurityLabel(
                        e.target.value as
                          | "22K916"
                          | "18K750"
                          | "14K585"
                          | "24K999"
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                  >
                    {PURITY_OPTIONS.map((p) => (
                      <option key={p.label} value={p.label}>
                        {p.label} ({p.ppt} ppt)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase text-stone-600">
                    Agreed Wastage (%)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="25"
                    required
                    value={wastagePct}
                    onChange={(e) => setWastagePct(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 font-mono text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase text-stone-600">
                    Karigar Due Date
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-stone-600">
                    Wedding Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={weddingDate}
                    onChange={(e) => setWeddingDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewOrder(false)}
                  className="rounded-lg border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingOrder || karigars.length === 0}
                  className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
                >
                  {creatingOrder ? "Creating..." : "Create Order"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
