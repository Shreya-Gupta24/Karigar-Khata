"use client";

import type { SettlementCardProps } from "@/types/contracts";

export function SettlementCard({ proposal }: SettlementCardProps) {
  return (
    <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
      Settlement Proposal ({proposal.id})
    </div>
  );
}
