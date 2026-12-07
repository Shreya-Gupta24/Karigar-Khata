"use client";

import type { SupportedLang } from "@/types/contracts";

interface LangToggleProps {
  lang: SupportedLang;
  onChange: (lang: SupportedLang) => void;
}

const LANG_OPTIONS: { code: SupportedLang; label: string }[] = [
  { code: "en-IN", label: "EN" },
  { code: "hi-IN", label: "हिं" },
  { code: "bn-IN", label: "বাং" },
];

export function LangToggle({ lang, onChange }: LangToggleProps) {
  return (
    <div
      role="group"
      aria-label="Language selector"
      className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-100 p-0.5"
    >
      {LANG_OPTIONS.map((opt) => {
        const active = lang === opt.code;
        return (
          <button
            key={opt.code}
            type="button"
            onClick={() => onChange(opt.code)}
            className={`min-h-[36px] px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
              active
                ? "bg-white text-amber-700 shadow-xs border border-amber-200"
                : "text-stone-600 hover:text-stone-900"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
