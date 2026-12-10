"use client";

import { Printer } from "lucide-react";

export function ExportPdfButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-700 px-4 py-2 text-sm font-bold text-white hover:bg-amber-800 print:hidden cursor-pointer"
    >
      <Printer className="h-4 w-4" />
      {label}
    </button>
  );
}
