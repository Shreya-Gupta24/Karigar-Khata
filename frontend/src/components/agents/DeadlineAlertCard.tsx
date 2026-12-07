"use client";

import type { DeadlineAlertCardProps } from "@/types/contracts";

export function DeadlineAlertCard({ proposals }: DeadlineAlertCardProps) {
  if (proposals.length === 0) return null;
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
      Deadline Guardian Alerts: {proposals.length}
    </div>
  );
}
