import { get, set } from "idb-keyval";
import { apiFetch } from "@/lib/api-client";
import type { CreateLedgerEntryRequest } from "@/types/contracts";

const QUEUE_STORAGE_KEY = "karigar-khata-offline-ledger-queue-v1";
export const OFFLINE_QUEUE_UPDATED_EVENT = "karigar-offline-queue-updated";

export interface QueuedLedgerDraft {
  idempotencyKey: string;
  orderId: string;
  orderLabel?: string;
  entryType: "ISSUE" | "RETURN_FINISHED" | "RETURN_SCRAP" | "CORRECTION";
  grossWeightUg: number;
  nonGoldWeightUg: number;
  purityFinenessPpt: number;
  scaleOcrUg: number | null;
  voiceTranscript: string | null;
  includeFallbackOtp: boolean;
  scalePhotoBlob?: Blob | null;
  scalePhotoName?: string;
  scalePhotoUrl?: string | null;
  voiceAudioBlob?: Blob | null;
  voiceAudioName?: string;
  voiceAudioUrl?: string | null;
  createdAt: string;
  lastError?: string | null;
}

export interface SyncQueueResult {
  syncedCount: number;
  failedCount: number;
  remainingCount: number;
}

let activeSyncPromise: Promise<SyncQueueResult> | null = null;

function notifyQueueUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_UPDATED_EVENT));
  }
}

export async function getQueuedItems(): Promise<QueuedLedgerDraft[]> {
  if (typeof window === "undefined") return [];
  const items = await get<QueuedLedgerDraft[]>(QUEUE_STORAGE_KEY);
  return Array.isArray(items) ? items : [];
}

export async function enqueueLedgerDraft(
  draft: QueuedLedgerDraft
): Promise<QueuedLedgerDraft[]> {
  const existing = await getQueuedItems();
  const deduped = existing.filter(
    (item) => item.idempotencyKey !== draft.idempotencyKey
  );
  const next = [...deduped, draft];
  await set(QUEUE_STORAGE_KEY, next);
  notifyQueueUpdated();
  return next;
}

export async function removeQueuedItem(
  idempotencyKey: string
): Promise<QueuedLedgerDraft[]> {
  const existing = await getQueuedItems();
  const next = existing.filter(
    (item) => item.idempotencyKey !== idempotencyKey
  );
  await set(QUEUE_STORAGE_KEY, next);
  notifyQueueUpdated();
  return next;
}

async function updateQueuedItem(
  idempotencyKey: string,
  patch: Partial<QueuedLedgerDraft>
): Promise<void> {
  const existing = await getQueuedItems();
  const next = existing.map((item) =>
    item.idempotencyKey === idempotencyKey ? { ...item, ...patch } : item
  );
  await set(QUEUE_STORAGE_KEY, next);
  notifyQueueUpdated();
}

export function subscribeQueueUpdates(listener: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handler = () => listener();
  window.addEventListener(OFFLINE_QUEUE_UPDATED_EVENT, handler);
  return () => {
    window.removeEventListener(OFFLINE_QUEUE_UPDATED_EVENT, handler);
  };
}

async function uploadBlobToCloudinary(
  blob: Blob,
  folder: "scales" | "voice",
  filename: string,
  token: string | null
): Promise<string> {
  const form = new FormData();
  form.append("file", blob, filename);
  form.append("folder", folder);

  const res = await apiFetch<{ url: string; publicId: string }>(
    "/api/upload",
    token,
    {
      method: "POST",
      body: form,
    }
  );
  if (res.error || !res.data?.url) {
    throw new Error(res.error ?? `Failed to upload ${folder} media`);
  }
  return res.data.url;
}

/**
 * Replays offline-queued drafts strictly in order:
 * 1. Upload queued scale photo / voice audio Blobs to Cloudinary (/api/upload)
 * 2. Submit POST /api/ledger/entry with Cloudinary URLs and original idempotencyKey
 * 3. Verify persistence response
 * 4. Remove from IndexedDB only after confirmed persistence
 */
export async function syncOfflineQueue(
  getToken: () => Promise<string | null>
): Promise<SyncQueueResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    const queue = await getQueuedItems();
    if (queue.length === 0) {
      return { syncedCount: 0, failedCount: 0, remainingCount: 0 };
    }

    let syncedCount = 0;
    let failedCount = 0;

    for (const item of queue) {
      try {
        const token = await getToken();
        if (!token) {
          throw new Error("Authentication token unavailable");
        }

        let scalePhotoUrl = item.scalePhotoUrl ?? null;
        if (!scalePhotoUrl && item.scalePhotoBlob) {
          scalePhotoUrl = await uploadBlobToCloudinary(
            item.scalePhotoBlob,
            "scales",
            item.scalePhotoName || "scale.jpg",
            token
          );
          await updateQueuedItem(item.idempotencyKey, { scalePhotoUrl });
        }

        let voiceAudioUrl = item.voiceAudioUrl ?? null;
        if (!voiceAudioUrl && item.voiceAudioBlob) {
          voiceAudioUrl = await uploadBlobToCloudinary(
            item.voiceAudioBlob,
            "voice",
            item.voiceAudioName || "voice.webm",
            token
          );
          await updateQueuedItem(item.idempotencyKey, { voiceAudioUrl });
        }

        const payload: CreateLedgerEntryRequest = {
          idempotencyKey: item.idempotencyKey,
          orderId: item.orderId,
          entryType: item.entryType,
          grossWeightUg: item.grossWeightUg,
          nonGoldWeightUg: item.nonGoldWeightUg,
          purityFinenessPpt: item.purityFinenessPpt,
          scalePhotoUrl,
          scaleOcrUg: item.scaleOcrUg,
          voiceAudioUrl,
          voiceTranscript: item.voiceTranscript,
          includeFallbackOtp: item.includeFallbackOtp,
        };

        const entryRes = await apiFetch<{ entryId: string; fineGoldUg: number }>(
          "/api/ledger/entry",
          token,
          {
            method: "POST",
            body: JSON.stringify(payload),
          }
        );

        if (entryRes.error || !entryRes.data?.entryId) {
          throw new Error(entryRes.error ?? "Failed to persist queued entry");
        }

        await removeQueuedItem(item.idempotencyKey);
        syncedCount += 1;
      } catch (err) {
        failedCount += 1;
        await updateQueuedItem(item.idempotencyKey, {
          lastError: err instanceof Error ? err.message : "Sync failed",
        });
      }
    }

    const remaining = await getQueuedItems();
    return {
      syncedCount,
      failedCount,
      remainingCount: remaining.length,
    };
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}
