"use client";

import { Award, CheckCircle2, Phone, ShieldCheck } from "lucide-react";

interface WorkPassportCardProps {
  karigar: {
    name: string;
    phone: string;
    memberSince: string | null;
  };
  metrics: {
    settledOrdersCount: number;
    totalFineGoldGrams: string;
    onTimeRatePct: number;
    avgActualWastagePct: number;
    avgAgreedWastagePct: number;
  };
}

export function WorkPassportCard({ karigar, metrics }: WorkPassportCardProps) {
  const memberDate = karigar.memberSince
    ? new Date(karigar.memberSince).toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
      })
    : "Verified";

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border-2 border-amber-300 bg-white p-5 shadow-sm print:border-stone-400">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Award className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-extrabold text-stone-900">
                  {karigar.name}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verified Artisan
                </span>
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-600">
                <Phone className="h-3.5 w-3.5" />
                {karigar.phone} · Member since {memberDate}
              </p>
            </div>
          </div>
          <span className="rounded-lg bg-[#FAF9F6] px-3 py-1.5 font-mono text-xs font-semibold text-stone-700">
            Karigar Khata Passport
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Total Fine Gold Handled
          </p>
          <p className="mt-1.5 font-mono text-2xl font-extrabold tabular-nums text-stone-900">
            {metrics.totalFineGoldGrams} g
          </p>
          <p className="mt-1 text-xs text-stone-600">
            Across {metrics.settledOrdersCount} settled orders
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            On-Time Delivery Rate
          </p>
          <p className="mt-1.5 font-mono text-2xl font-extrabold tabular-nums text-emerald-700">
            {metrics.onTimeRatePct}%
          </p>
          <p className="mt-1 inline-flex items-center gap-1 text-xs text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Verified via ledger timestamps
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Wastage Accuracy
          </p>
          <p className="mt-1.5 font-mono text-2xl font-extrabold tabular-nums text-amber-700">
            {metrics.avgActualWastagePct.toFixed(2)}%
          </p>
          <p className="mt-1 text-xs text-stone-600">
            vs {metrics.avgAgreedWastagePct.toFixed(2)}% agreed avg
          </p>
        </div>
      </div>
    </div>
  );
}
