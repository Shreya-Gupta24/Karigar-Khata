import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Show, SignInButton, SignUpButton } from "@clerk/nextjs";
import { eq } from "drizzle-orm";
import { Scale, ShieldCheck, Mic, ArrowRight } from "lucide-react";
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
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-700 text-white">
                <Scale className="h-5 w-5" />
              </span>
              <span className="text-lg font-bold tracking-tight">
                Karigar Khata
              </span>
            </div>
            <div className="flex items-center gap-2">
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50 cursor-pointer"
                >
                  Sign In
                </button>
              </SignInButton>
              <SignUpButton mode="modal">
                <button
                  type="button"
                  className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 cursor-pointer"
                >
                  Get Started
                </button>
              </SignUpButton>
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-14">
          <div className="max-w-2xl space-y-6">
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
              BIS 916 Fine-Gold Ledger · Two-Party Verified
            </span>
            <h1 className="text-4xl font-bold tracking-tight text-stone-900 sm:text-5xl">
              Every milligram of gold, confirmed by both Jeweller &amp; Karigar.
            </h1>
            <p className="text-base leading-relaxed text-stone-600 sm:text-lg">
              Replace paper khata notebooks and verbal wastage disputes with a
              voice-first, append-only digital fine-gold ledger, scale photo
              proof, and a portable Karigar Work Passport.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <SignUpButton mode="modal">
                <button
                  type="button"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-amber-700 px-6 py-3 text-sm font-semibold text-white shadow-xs hover:bg-amber-800 cursor-pointer"
                >
                  Open Your Khata
                  <ArrowRight className="h-4 w-4" />
                </button>
              </SignUpButton>
              <SignInButton mode="modal">
                <button
                  type="button"
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-300 bg-white px-6 py-3 text-sm font-semibold text-stone-800 hover:bg-stone-50 cursor-pointer"
                >
                  Sign In to Existing Account
                </button>
              </SignInButton>
            </div>
          </div>

          <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-stone-200 bg-white p-5">
              <ShieldCheck className="h-6 w-6 text-emerald-700" />
              <h2 className="mt-3 text-sm font-bold text-stone-900">
                Append-Only &amp; Two-Party
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-stone-600">
                Database triggers prohibit edits or deletes. Every issue and
                return stays pending until both parties confirm.
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5">
              <Mic className="h-6 w-6 text-amber-700" />
              <h2 className="mt-3 text-sm font-bold text-stone-900">
                Voice + Scale Photo Proof
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-stone-600">
                Speak in Bengali, Hindi, or English with mandatory audio
                readback and digital weighing-scale OCR verification.
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-white p-5">
              <Scale className="h-6 w-6 text-indigo-800" />
              <h2 className="mt-3 text-sm font-bold text-stone-900">
                Exact Microgram Gold Math
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-stone-600">
                Deterministic BIS fineness (916, 750, 585, 999) reconciliation
                and proportional refiner scrap recovery.
              </p>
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
