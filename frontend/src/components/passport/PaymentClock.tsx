"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

interface PaymentClockProps {
  orderId: string;
  itemDescription: string;
  jewellerName: string;
  purityLabel: string;
  issuedFineGrams: string;
  paymentClockStartedAt: string | null;
}

function formatElapsed(startIso: string | null, nowMs: number): string {
  if (!startIso) return "Just settled";
  const diffMs = Math.max(0, nowMs - new Date(startIso).getTime());
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function PaymentClock({
  itemDescription,
  jewellerName,
  purityLabel,
  issuedFineGrams,
  paymentClockStartedAt,
}: PaymentClockProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-white p-4">
      <div>
        <p className="text-sm font-bold text-stone-900">
          {itemDescription}{" "}
          <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-amber-800">
            {purityLabel}
          </span>
        </p>
        <p className="mt-0.5 text-xs text-stone-600">
          Jeweller: {jewellerName} ·{" "}
          <span className="font-mono tabular-nums">{issuedFineGrams} g fine</span>
        </p>
      </div>

      <div className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-1.5 font-mono text-xs font-bold tabular-nums text-amber-800">
        <Clock className="h-4 w-4" />
        Settled {formatElapsed(paymentClockStartedAt, nowMs)} ago — Payment Pending
      </div>
    </div>
  );
}
