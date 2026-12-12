"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { createAuthenticatedSupabaseClient } from "@/lib/supabase-client";

export type RealtimeSyncState = "connecting" | "live" | "error";

interface UseRealtimeLedgerOptions {
  orderId?: string;
  onUpdate: () => void;
  enabled?: boolean;
}

/**
 * Subscribes to authenticated Supabase Realtime changes on append-only ledger tables
 * and AI agent proposals. Automatically cleans up the channel on unmount.
 */
export function useRealtimeLedger({
  orderId,
  onUpdate,
  enabled = true,
}: UseRealtimeLedgerOptions): { syncState: RealtimeSyncState } {
  const { getToken, isSignedIn } = useAuth();
  const [syncState, setSyncState] = useState<RealtimeSyncState>("connecting");
  const onUpdateRef = useRef(onUpdate);
  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (!enabled || !isSignedIn) {
      return;
    }

    const supabase = createAuthenticatedSupabaseClient(() => getToken());
    const channelName = orderId
      ? `ledger-order-${orderId}`
      : "ledger-global-feed";

    const entryFilter = orderId ? `order_id=eq.${orderId}` : undefined;

    const channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "ledger_entries",
          ...(entryFilter ? { filter: entryFilter } : {}),
        },
        () => onUpdateRef.current()
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "ledger_entry_confirmations",
        },
        () => onUpdateRef.current()
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "agent_proposals",
          ...(entryFilter ? { filter: entryFilter } : {}),
        },
        () => onUpdateRef.current()
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "proposal_responses",
        },
        () => onUpdateRef.current()
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setSyncState("live");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setSyncState("error");
        } else {
          setSyncState("connecting");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [enabled, isSignedIn, orderId, getToken]);

  return { syncState };
}
