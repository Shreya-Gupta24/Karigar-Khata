"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { CheckCircle2, CloudOff, RefreshCw } from "lucide-react";
import {
  getQueuedItems,
  subscribeQueueUpdates,
  syncOfflineQueue,
} from "@/lib/offline-queue";

export function OfflineBanner() {
  const { getToken, isSignedIn } = useAuth();
  const [isOnline, setIsOnline] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const refreshQueueCount = useCallback(async () => {
    const items = await getQueuedItems();
    setQueuedCount(items.length);
  }, []);

  const handleSync = useCallback(async () => {
    if (!isSignedIn || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return;
    }
    const items = await getQueuedItems();
    if (items.length === 0) return;

    setIsSyncing(true);
    try {
      const result = await syncOfflineQueue(() => getToken());
      setQueuedCount(result.remainingCount);
      if (result.syncedCount > 0) {
        setSyncNotice(
          `Synced ${result.syncedCount} offline ${result.syncedCount === 1 ? "entry" : "entries"} to ledger.`
        );
        window.setTimeout(() => setSyncNotice(null), 5000);
      }
    } finally {
      setIsSyncing(false);
    }
  }, [getToken, isSignedIn]);

  useEffect(() => {
    const syncInitial = () => {
      setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
      void refreshQueueCount();
    };
    const initTimer = window.setTimeout(syncInitial, 0);

    const onOnline = () => {
      setIsOnline(true);
      void handleSync();
    };
    const onOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const unsubscribe = subscribeQueueUpdates(() => {
      void refreshQueueCount();
    });

    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      unsubscribe();
    };
  }, [handleSync, refreshQueueCount]);

  useEffect(() => {
    if (isOnline && isSignedIn && queuedCount > 0 && !isSyncing) {
      const id = window.setTimeout(() => {
        void handleSync();
      }, 0);
      return () => window.clearTimeout(id);
    }
  }, [isOnline, isSignedIn, queuedCount, isSyncing, handleSync]);

  if (isOnline && queuedCount === 0 && !syncNotice) {
    return null;
  }

  if (isOnline && queuedCount === 0 && syncNotice) {
    return (
      <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 print:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 sm:px-2 lg:px-4">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{syncNotice}</span>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 print:hidden"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 sm:px-2 lg:px-4">
        <div className="flex items-center gap-2">
          <CloudOff className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            {!isOnline
              ? queuedCount > 0
                ? `Offline — ${queuedCount} ${queuedCount === 1 ? "item" : "items"} queued in IndexedDB`
                : "Offline — entries will queue safely in IndexedDB"
              : `${queuedCount} ${queuedCount === 1 ? "item" : "items"} queued in IndexedDB awaiting sync`}
          </span>
        </div>

        {isOnline && queuedCount > 0 && (
          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void handleSync()}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-700 px-3 py-1 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
            {isSyncing ? "Syncing..." : "Sync Now"}
          </button>
        )}
      </div>
    </div>
  );
}
