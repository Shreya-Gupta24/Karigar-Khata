"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { CheckCircle2, Loader2, Pause, Volume2 } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { getDictionary } from "@/lib/i18n";
import type { SupportedLang } from "@/types/contracts";

interface ReadbackBarProps {
  text: string;
  lang: SupportedLang;
  hasPlayed: boolean;
  onPlayed: () => void;
}

interface ReadbackApiResponse {
  audioBase64: string;
  mimeType: string;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || "audio/wav" });
  return URL.createObjectURL(blob);
}

export function ReadbackBar({
  text,
  lang,
  hasPlayed,
  onPlayed,
}: ReadbackBarProps) {
  const { getToken } = useAuth();
  const t = getDictionary(lang);

  const [loading, setLoading] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cachedKey, setCachedKey] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  async function handlePlayReadback() {
    setError(null);
    const trimmed = text.trim();
    if (!trimmed) {
      setError("Enter a weight first to play audio readback.");
      return;
    }

    if (isPlaying && audioRef.current) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }

    const cacheKey = `${lang}::${trimmed}`;
    if (cachedKey === cacheKey && blobUrlRef.current && audioRef.current) {
      audioRef.current.currentTime = 0;
      await audioRef.current.play();
      setIsPlaying(true);
      onPlayed();
      return;
    }

    // If offline, fall back to browser Web Speech API so readback still works locally
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(trimmed);
        utter.lang = lang;
        utter.onend = () => setIsPlaying(false);
        setIsPlaying(true);
        window.speechSynthesis.speak(utter);
        onPlayed();
        return;
      }
      setError("Offline: audio readback preview unavailable without network.");
      onPlayed();
      return;
    }

    setLoading(true);
    try {
      const token = await getToken();
      const res = await apiFetch<ReadbackApiResponse>(
        "/api/voice/readback",
        token,
        {
          method: "POST",
          body: JSON.stringify({
            text: trimmed,
            languageCode: lang,
          }),
        }
      );

      if (res.error || !res.data?.audioBase64) {
        throw new Error(res.error ?? "Sarvam TTS readback failed");
      }

      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
      const nextUrl = base64ToBlobUrl(res.data.audioBase64, res.data.mimeType);
      blobUrlRef.current = nextUrl;
      setCachedKey(cacheKey);

      if (audioRef.current) {
        audioRef.current.src = nextUrl;
        await audioRef.current.play();
        setIsPlaying(true);
      }
      onPlayed();
    } catch (err) {
      // Graceful fallback to browser speech synthesis if Sarvam key is not configured yet
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(trimmed);
        utter.lang = lang;
        utter.onend = () => setIsPlaying(false);
        setIsPlaying(true);
        window.speechSynthesis.speak(utter);
        onPlayed();
        setError(
          err instanceof Error
            ? `Sarvam TTS unavailable (${err.message}); played browser speech fallback.`
            : "Played browser speech fallback."
        );
      } else {
        setError(
          err instanceof Error ? err.message : "Failed to generate readback."
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className={`rounded-xl border p-4 transition-colors ${
        hasPlayed
          ? "border-emerald-300 bg-emerald-50/60"
          : "border-amber-300 bg-amber-50/70"
      }`}
    >
      <audio
        ref={audioRef}
        onEnded={() => setIsPlaying(false)}
        onPause={() => setIsPlaying(false)}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-stone-700">
              Sarvam Bulbul TTS Readback ({lang})
            </span>
            {hasPlayed && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                <CheckCircle2 className="h-3 w-3" />
                {t.readbackVerifiedBadge}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-stone-700 leading-relaxed">
            &ldquo;{text}&rdquo;
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void handlePlayReadback()}
          className={`inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold shadow-xs cursor-pointer disabled:opacity-60 ${
            hasPlayed
              ? "bg-emerald-700 text-white hover:bg-emerald-800"
              : "bg-amber-700 text-white hover:bg-amber-800"
          }`}
        >
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Volume2 className="h-4 w-4" />
          )}
          {loading ? t.generatingReadback : t.playReadback}
        </button>
      </div>

      {!hasPlayed && (
        <p className="mt-2 text-xs font-medium text-amber-800">
          {t.readbackRequiredNote}
        </p>
      )}
      {error && (
        <p className="mt-2 text-xs text-amber-800">{error}</p>
      )}
    </div>
  );
}
