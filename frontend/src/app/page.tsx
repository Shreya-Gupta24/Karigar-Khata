import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Show } from "@clerk/nextjs";
import { eq } from "drizzle-orm";
import {
  Scale,
  ShieldCheck,
  Mic,
  ArrowRight,
  Phone,
  Mail,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import { db, users } from "@/db";

async function AuthGate() {
  const { userId } = await auth();
  if (userId) {
    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!existing) {
      redirect("/onboarding");
    }
    if (existing.role === "JEWELLER") {
      redirect("/jeweller");
    }
    redirect("/karigar");
  }

  return (
    <Show when="signed-out">
      <div className="min-h-screen bg-[#FAF9F6] text-stone-900 flex flex-col">
        <header className="border-b border-stone-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-700 text-white shadow-xs">
                <Scale className="h-5 w-5" />
              </span>
              <span className="text-lg font-bold tracking-tight">
                Karigar Khata
              </span>
              <span className="hidden sm:inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                EN · हिं · বাং
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <Link
                href="/sign-in"
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50"
              >
                Sign In
              </Link>
              <Link
                href="/sign-up"
                className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800"
              >
                Get Started
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left Column: Hero & CTAs */}
            <div className="space-y-6 lg:col-span-7">
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                BIS 916 Fine-Gold Ledger · Two-Party Verified
              </span>
              <h1 className="text-4xl font-bold tracking-tight text-stone-900 sm:text-5xl lg:text-[52px] lg:leading-[1.1]">
                Every milligram of gold, confirmed by both Jeweller &amp;
                Karigar.
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-stone-600 sm:text-lg">
                Replace paper khata notebooks and verbal wastage disputes with
                a voice-first, append-only digital fine-gold ledger, weighing
                scale photo OCR proof, and a portable Karigar Work Passport.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/sign-up?method=phone"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-amber-700 px-6 py-3 text-sm font-semibold text-white shadow-xs hover:bg-amber-800"
                >
                  <Phone className="h-4 w-4" />
                  Continue with Mobile Number
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/sign-in?method=email"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-300 bg-white px-6 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50"
                >
                  <Mail className="h-4 w-4" />
                  Sign In with Email
                </Link>
              </div>
              <p className="text-xs text-stone-500">
                Karigars without an email address can sign up and log in using
                only their Indian mobile number (+91) and password — 100% free.
              </p>

              <div className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-3">
                <div className="rounded-xl border border-stone-200 bg-white p-4">
                  <ShieldCheck className="h-5 w-5 text-emerald-700" />
                  <h2 className="mt-2.5 text-sm font-bold text-stone-900">
                    Append-Only Ledger
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-stone-600">
                    PostgreSQL triggers forbid edits or deletes. Every entry
                    needs both parties.
                  </p>
                </div>
                <div className="rounded-xl border border-stone-200 bg-white p-4">
                  <Mic className="h-5 w-5 text-amber-700" />
                  <h2 className="mt-2.5 text-sm font-bold text-stone-900">
                    Voice + Scale OCR
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-stone-600">
                    Bengali, Hindi &amp; English speech with audio readback and
                    scale photo check.
                  </p>
                </div>
                <div className="rounded-xl border border-stone-200 bg-white p-4">
                  <Scale className="h-5 w-5 text-indigo-800" />
                  <h2 className="mt-2.5 text-sm font-bold text-stone-900">
                    Exact Microgram Math
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-stone-600">
                    BIS fineness (916, 750, 585, 999) reconciliation and refiner
                    scrap splits.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Column: Live Ledger Showcase Card */}
            <div className="lg:col-span-5">
              <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
                <div className="flex items-center justify-between border-b border-stone-100 pb-3">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                      Sample Shared Order
                    </span>
                    <h3 className="text-base font-bold text-stone-900">
                      22K916 Bridal Sitahar Necklace
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Both Confirmed
                  </span>
                </div>

                <div className="mt-4 rounded-xl border border-amber-200 bg-[#FAF9F6] p-4">
                  <div className="flex items-center justify-between text-xs text-stone-500">
                    <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                      GOLD ISSUED · 22K916
                    </span>
                    <span>Scale OCR: 25.0400 g</span>
                  </div>
                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-stone-500">
                        Gross Weight
                      </div>
                      <div className="font-mono text-2xl font-bold tabular-nums text-stone-900">
                        25.0400 g
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] text-stone-500">
                        Fine Gold (916 ppt)
                      </div>
                      <div className="font-mono text-2xl font-bold tabular-nums text-amber-800">
                        22.9366 g
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-stone-200/70 pt-2.5 text-xs">
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Jeweller confirmed
                    </span>
                    <span className="text-stone-300">|</span>
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Karigar confirmed
                    </span>
                  </div>
                </div>

                <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-800">
                    <Sparkles className="h-4 w-4" />
                    <span>Settlement Proposal · Within 4.50% Wastage</span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-xs tabular-nums">
                    <div className="rounded-lg bg-white p-2 border border-indigo-100">
                      <div className="text-[10px] text-stone-500 font-sans">
                        Issued Fine
                      </div>
                      <div className="font-bold text-stone-900">22.9366 g</div>
                    </div>
                    <div className="rounded-lg bg-white p-2 border border-indigo-100">
                      <div className="text-[10px] text-stone-500 font-sans">
                        Allowed Loss
                      </div>
                      <div className="font-bold text-emerald-700">1.0321 g</div>
                    </div>
                    <div className="rounded-lg bg-white p-2 border border-indigo-100">
                      <div className="text-[10px] text-stone-500 font-sans">
                        Actual Loss
                      </div>
                      <div className="font-bold text-emerald-700">0.8940 g</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </Show>
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-stone-600 text-sm">
          Checking session...
        </div>
      }
    >
      <AuthGate />
    </Suspense>
  );
}
