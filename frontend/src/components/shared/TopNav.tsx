"use client";

import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { Scale } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import { LangToggle } from "./LangToggle";
import type { RealtimeSyncState } from "@/hooks/useRealtimeLedger";
import type { SupportedLang, UserRole } from "@/types/contracts";

interface TopNavProps {
  role: UserRole;
  lang: SupportedLang;
  onLangChange: (lang: SupportedLang) => void;
  syncState?: RealtimeSyncState;
}

export function TopNav({
  role,
  lang,
  onLangChange,
  syncState = "live",
}: TopNavProps) {
  const t = getDictionary(lang);
  const homeHref = role === "JEWELLER" ? "/jeweller" : "/karigar";

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur print:hidden">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <Link
            href={homeHref}
            className="flex items-center gap-2 text-stone-900 hover:opacity-90"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-700 text-white shadow-xs">
              <Scale className="h-5 w-5" />
            </span>
            <span className="text-base font-bold tracking-tight">
              {t.appName}
            </span>
          </Link>
          <span className="hidden sm:inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            {role === "JEWELLER" ? t.shopView : t.karigarView}
          </span>
          {role === "JEWELLER" && (
            <nav className="hidden md:flex items-center gap-1 ml-2 text-sm font-medium text-stone-600">
              <Link
                href="/jeweller"
                className="rounded-md px-2.5 py-1.5 hover:bg-stone-100 hover:text-stone-900"
              >
                {t.jewellerDashboard}
              </Link>
              <Link
                href="/jeweller/refiner"
                className="rounded-md px-2.5 py-1.5 hover:bg-stone-100 hover:text-stone-900"
              >
                {t.refinerBatchNav}
              </Link>
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className="hidden sm:flex items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-600"
            title="Supabase Realtime status"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                syncState === "live"
                  ? "bg-emerald-500"
                  : syncState === "error"
                    ? "bg-rose-500"
                    : "bg-amber-500 animate-pulse"
              }`}
            />
            <span>
              {syncState === "live" ? t.liveSync : t.connectingSync}
            </span>
          </div>

          <LangToggle lang={lang} onChange={onLangChange} />
          <UserButton />
        </div>
      </div>
    </header>
  );
}
