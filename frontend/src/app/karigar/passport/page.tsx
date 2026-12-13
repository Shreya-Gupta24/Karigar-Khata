"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { ArrowLeft, Award, BookOpen, Sparkles } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { getDictionary } from "@/lib/i18n";
import { TopNav } from "@/components/shared/TopNav";
import { WorkPassportCard } from "@/components/passport/WorkPassportCard";
import { PaymentClock } from "@/components/passport/PaymentClock";
import { ExportPdfButton } from "@/components/passport/ExportPdfButton";
import type { SupportedLang } from "@/types/contracts";

interface PassportPayload {
  karigar: {
    id: string;
    name: string;
    phone: string;
    memberSince: string | null;
  };
  metrics: {
    settledOrdersCount: number;
    totalFineGoldUg: number;
    totalFineGoldGrams: string;
    onTimeRatePct: number;
    avgActualWastagePct: number;
    avgAgreedWastagePct: number;
  };
  paymentClocks: Array<{
    orderId: string;
    itemDescription: string;
    jewellerName: string;
    purityLabel: string;
    issuedFineGrams: string;
    paymentClockStartedAt: string | null;
  }>;
}

export default function KarigarPassportPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const [lang, setLang] = useState<SupportedLang>("bn-IN");
  const [passport, setPassport] = useState<PassportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const t = getDictionary(lang);

  const loadPassport = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    try {
      const token = await getToken();
      const [meRes, passRes] = await Promise.all([
        apiFetch<{ preferredLang: SupportedLang } | null>("/api/users/me", token),
        apiFetch<PassportPayload>("/api/karigar/passport", token),
      ]);
      if (meRes.data) setLang(meRes.data.preferredLang);
      if (passRes.error || !passRes.data) {
        setError(passRes.error ?? "Failed to load work passport.");
      } else {
        setPassport(passRes.data);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load work passport.");
    } finally {
      setLoading(false);
    }
  }, [isLoaded, isSignedIn, getToken]);

  useEffect(() => {
    const id = setTimeout(() => {
      void loadPassport();
    }, 0);
    return () => clearTimeout(id);
  }, [loadPassport]);

  return (
    <div className="min-h-screen bg-[#FAF9F6] pb-24 print:bg-white print:pb-0">
      <div className="print:hidden">
        <TopNav role="KARIGAR" lang={lang} onLangChange={setLang} />
      </div>

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            href="/karigar"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to {t.myLedger}
          </Link>
          <ExportPdfButton label={t.downloadPrintPdf} />
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {loading || !passport ? (
          <div className="rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-500">
            Loading Work Passport...
          </div>
        ) : (
          <>
            <WorkPassportCard
              karigar={passport.karigar}
              metrics={passport.metrics}
            />

            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wide text-stone-700">
                {t.activePaymentClocks}
              </h2>
              {passport.paymentClocks.length === 0 ? (
                <div className="rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-600">
                  No settled orders with active payment clocks yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {passport.paymentClocks.map((clock) => (
                    <PaymentClock key={clock.orderId} {...clock} />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-stone-200 bg-white print:hidden">
        <div className="mx-auto grid max-w-5xl grid-cols-3">
          <Link
            href="/karigar"
            className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-bold text-stone-600"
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
            className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-xs font-bold text-amber-700"
          >
            <Award className="h-5 w-5" />
            {t.workPassport}
          </Link>
        </div>
      </nav>
    </div>
  );
}
