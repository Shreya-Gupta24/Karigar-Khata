"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useUser, UserButton } from "@clerk/nextjs";
import { CheckCircle2, Hammer, Store, Scale } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { getDictionary } from "@/lib/i18n";
import { LangToggle } from "@/components/shared/LangToggle";
import type { SupportedLang, UserRole } from "@/types/contracts";

interface UserProfile {
  id: string;
  name: string;
  phone: string;
  role: UserRole;
  preferredLang: SupportedLang;
}

export default function OnboardingPage() {
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();

  const verifiedClerkPhone = user?.primaryPhoneNumber?.phoneNumber ?? null;

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("+91");
  const [role, setRole] = useState<UserRole>("JEWELLER");
  const [lang, setLang] = useState<SupportedLang>("en-IN");
  const [loadingExisting, setLoadingExisting] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const t = getDictionary(lang);

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return;
    let cancelled = false;

    async function loadProfile() {
      try {
        const token = await getToken();
        const res = await apiFetch<UserProfile | null>("/api/users/me", token);
        if (cancelled) return;

        if (res.error) {
          setError(res.error);
        }

        if (res.data) {
          setName(res.data.name);
          setPhone(res.data.phone);
          setRole(res.data.role);
          setLang(res.data.preferredLang);
        } else if (user) {
          setName((prev) => prev || user.fullName || user.firstName || "");
          const usernameMatch = user.username?.match(/^k(\d{10,15})$/);
          const inferredPhone =
            user.primaryPhoneNumber?.phoneNumber ??
            (usernameMatch ? `+${usernameMatch[1]}` : null);
          if (inferredPhone) {
            setPhone(inferredPhone);
            if (!user.primaryEmailAddress) {
              setRole("KARIGAR");
              setLang("bn-IN");
            }
          }
        }
      } catch {
        if (!cancelled && user) {
          setName((prev) => prev || user.fullName || user.firstName || "");
          const usernameMatch = user.username?.match(/^k(\d{10,15})$/);
          const inferredPhone =
            user.primaryPhoneNumber?.phoneNumber ??
            (usernameMatch ? `+${usernameMatch[1]}` : null);
          if (inferredPhone) {
            setPhone(inferredPhone);
          }
        }
      } finally {
        if (!cancelled) setLoadingExisting(false);
      }
    }

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, getToken, user]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim() || phone.trim().length < 5) {
      setError("Please enter your name and valid phone number.");
      return;
    }

    setSaving(true);
    try {
      const token = await getToken();
      const res = await apiFetch<UserProfile>("/api/users/sync", token, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          role,
          preferredLang: lang,
        }),
      });
      if (res.error || !res.data) {
        setError(res.error ?? "Failed to save profile.");
        return;
      }
      router.push(res.data.role === "JEWELLER" ? "/jeweller" : "/karigar");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error while saving profile."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-700 text-white">
              <Scale className="h-4 w-4" />
            </span>
            <span className="font-bold">{t.appName}</span>
          </div>
          <div className="flex items-center gap-3">
            <LangToggle lang={lang} onChange={setLang} />
            <UserButton />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs lg:col-span-7">
          <h1 className="text-xl font-bold text-stone-900">
            {t.onboardingTitle}
          </h1>
          <p className="mt-1 text-sm text-stone-600">{t.onboardingSubtitle}</p>

          {loadingExisting ? (
            <div className="py-10 text-center text-sm text-stone-500">
              Loading profile...
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-stone-600">
                  Your Role
                </label>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setRole("JEWELLER")}
                    className={`flex min-h-[72px] items-center gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                      role === "JEWELLER"
                        ? "border-amber-600 bg-amber-50 text-amber-900 ring-1 ring-amber-600"
                        : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                    }`}
                  >
                    <Store className="h-5 w-5 shrink-0 text-amber-700" />
                    <div>
                      <div className="text-sm font-bold">{t.roleJeweller}</div>
                      <div className="text-xs text-stone-500">
                        Issue gold &amp; manage orders
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRole("KARIGAR")}
                    className={`flex min-h-[72px] items-center gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                      role === "KARIGAR"
                        ? "border-amber-600 bg-amber-50 text-amber-900 ring-1 ring-amber-600"
                        : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                    }`}
                  >
                    <Hammer className="h-5 w-5 shrink-0 text-amber-700" />
                    <div>
                      <div className="text-sm font-bold">{t.roleKarigar}</div>
                      <div className="text-xs text-stone-500">
                        Verify weights &amp; Work Passport
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="onboarding-name"
                  className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                >
                  Display / Shop Name
                </label>
                <input
                  id="onboarding-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Ananya Jewellers or Raju Das"
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="onboarding-phone"
                    className="block text-xs font-semibold uppercase tracking-wide text-stone-600"
                  >
                    Mobile Number
                  </label>
                  {verifiedClerkPhone && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verified via OTP
                    </span>
                  )}
                </div>
                <input
                  id="onboarding-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919830011223"
                  className="mt-1.5 w-full rounded-lg border border-stone-300 bg-white px-3.5 py-2.5 font-mono text-sm text-stone-900 focus:border-amber-600 focus:outline-none"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[48px] rounded-xl bg-amber-700 px-4 py-3 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
              >
                {saving ? "Saving..." : t.saveProfile}
              </button>
            </form>
          )}
          </div>

          <aside className="rounded-2xl border border-amber-200 bg-white p-6 shadow-xs lg:col-span-5 space-y-4">
            <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              {role === "JEWELLER" ? t.shopView : t.karigarView}
            </span>
            <h2 className="text-lg font-bold text-stone-900">
              {role === "JEWELLER"
                ? "Your Shop Counter Workspace"
                : "Your Karigar Workshop Ledger"}
            </h2>
            <ul className="space-y-2.5 text-sm text-stone-600">
              {role === "JEWELLER" ? (
                <>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    <span>
                      Issue 22K916 / 18K750 gold using voice + weighing-scale
                      photo OCR.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    <span>
                      Track wedding-date risk alerts and proportional refiner
                      scrap recovery.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    <span>
                      Works offline via IndexedDB queue and syncs live once
                      online.
                    </span>
                  </li>
                </>
              ) : (
                <>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    <span>
                      Verify every issued &amp; returned weight in your
                      preferred language with audio readback.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    <span>
                      Approve or contest settlement proposals — no entries can
                      be silently altered.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                    <span>
                      Build a printable Work Passport &amp; track active
                      post-settlement payment clocks.
                    </span>
                  </li>
                </>
              )}
            </ul>
          </aside>
        </div>
      </main>
    </div>
  );
}
