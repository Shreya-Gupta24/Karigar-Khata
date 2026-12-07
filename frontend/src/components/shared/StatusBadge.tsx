"use client";

import { CheckCircle2, Clock, AlertTriangle, Sparkles } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import type { OrderStatus, SupportedLang } from "@/types/contracts";

interface OrderStatusBadgeProps {
  status: OrderStatus;
  lang?: SupportedLang;
}

export function OrderStatusBadge({
  status,
  lang = "en-IN",
}: OrderStatusBadgeProps) {
  const t = getDictionary(lang);

  const styles: Record<OrderStatus, string> = {
    OPEN: "bg-amber-50 text-amber-800 border-amber-200",
    PENDING_SETTLEMENT: "bg-indigo-50 text-indigo-800 border-indigo-200",
    CONTESTED: "bg-rose-50 text-rose-700 border-rose-200",
    SETTLED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  };

  const labels: Record<OrderStatus, string> = {
    OPEN: t.statusOpen,
    PENDING_SETTLEMENT: t.statusPendingSettlement,
    CONTESTED: t.statusContested,
    SETTLED: t.statusSettled,
  };

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles[status]}`}
    >
      {status === "SETTLED" && <CheckCircle2 className="h-3.5 w-3.5" />}
      {status === "OPEN" && <Clock className="h-3.5 w-3.5" />}
      {status === "PENDING_SETTLEMENT" && <Sparkles className="h-3.5 w-3.5" />}
      {status === "CONTESTED" && <AlertTriangle className="h-3.5 w-3.5" />}
      {labels[status]}
    </span>
  );
}

interface EntryConfirmationStatusBadgeProps {
  state: "BOTH_CONFIRMED" | "AWAITING_KARIGAR" | "FLAGGED_INCORRECT";
  lang?: SupportedLang;
}

export function StatusBadge({
  state,
  lang = "en-IN",
}: EntryConfirmationStatusBadgeProps) {
  const t = getDictionary(lang);

  if (state === "BOTH_CONFIRMED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        {t.bothConfirmed}
      </span>
    );
  }

  if (state === "FLAGGED_INCORRECT") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
        <AlertTriangle className="h-3.5 w-3.5" />
        {t.flaggedIncorrect}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
      <Clock className="h-3.5 w-3.5 animate-pulse" />
      {t.awaitingKarigar}
    </span>
  );
}
