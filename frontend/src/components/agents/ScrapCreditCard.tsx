"use client";

import type { ScrapCreditCardProps } from "@/types/contracts";

export function ScrapCreditCard({ proposal }: ScrapCreditCardProps) {
  return (
    <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
      Scrap Credit Proposal ({proposal.id})
    </div>
  );
}
