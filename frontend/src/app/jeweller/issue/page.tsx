"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  CloudOff,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Sparkles,
  Upload,
} from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import {
  computeFineGoldUg,
  computeNetGoldUg,
  formatMicrogramsToGrams,
  gramsStringToMicrograms,
} from "@/lib/gold-math";
import { getDictionary } from "@/lib/i18n";
import { enqueueLedgerDraft } from "@/lib/offline-queue";
import { useVoiceRecorder } from "@/hooks/useVoiceRecorder";
import { TopNav } from "@/components/shared/TopNav";
import { WeightDisplay } from "@/components/shared/WeightDisplay";
import { AudioPlayer } from "@/components/ledger/AudioPlayer";
import { VoiceMicButton } from "@/components/voice/VoiceMicButton";
import { DiscrepancyAlert } from "@/components/voice/DiscrepancyAlert";
import { ReadbackBar } from "@/components/voice/ReadbackBar";
import type {
  CreateLedgerEntryRequest,
  SupportedLang,
  UserRole,
} from "@/types/contracts";

interface OrderOption {
  id: string;
  karigarId: string;
  karigarName: string;
  karigarPhone?: string;
  itemDescription: string;
  purityLabel: string;
  purityFinenessPpt: number;
  agreedWastageBps: number;
  dueDate: string;
  weddingDate: string | null;
  status: string;
}

interface VoiceParsePayload {
  transcript: string;
  detectedLang: SupportedLang;
  extracted: {
    grossWeightGrams: number | null;
    nonGoldWeightGrams: number | null;
    purityFinenessPpt: number | null;
    karigarName: string | null;
    dueDate: string | null;
    weddingDate: string | null;
  };
}

interface ScaleOcrPayload {
  detectedGrams: number | null;
  detectedUg: number | null;
  confidence: "high" | "medium" | "low";
}

interface UploadPayload {
  url: string;
  publicId: string;
}

interface CreatedEntryResponse {
  entryId: string;
  fineGoldUg: number;
  fallbackOtp?: string;
}

const CACHED_ORDERS_KEY = "karigar-khata-cached-orders-v1";

const PURITY_OPTIONS = [
  { label: "22K916", ppt: 916 },
  { label: "18K750", ppt: 750 },
  { label: "14K585", ppt: 585 },
  { label: "24K999", ppt: 999 },
  { label: "24K995", ppt: 995 },
] as const;

type IssueEntryType = "ISSUE" | "RETURN_FINISHED" | "RETURN_SCRAP";

function buildReadbackSentence(params: {
  lang: SupportedLang;
  entryType: IssueEntryType;
  grossGrams: string;
  nonGoldGrams: string;
  fineGrams: string;
  purityLabel: string;
  karigarName: string;
}): string {
  const { lang, entryType, grossGrams, nonGoldGrams, fineGrams, purityLabel, karigarName } = params;
  const hasStone = Number.parseFloat(nonGoldGrams || "0") > 0;

  if (lang === "hi-IN") {
    const action =
      entryType === "ISSUE"
        ? "जारी किया जा रहा है"
        : entryType === "RETURN_FINISHED"
          ? "तैयार गहना वापस लिया जा रहा है"
          : "स्क्रैप वापस लिया जा रहा है";
    const stonePart = hasStone ? `, नग वजन ${nonGoldGrams} ग्राम` : "";
    return `${karigarName} के लिए ${grossGrams} ग्राम ${purityLabel} सोना ${action}${stonePart}। कुल फाइन गोल्ड ${fineGrams} ग्राम।`;
  }

  if (lang === "bn-IN") {
    const action =
      entryType === "ISSUE"
        ? "দেওয়া হচ্ছে"
        : entryType === "RETURN_FINISHED"
          ? "তৈরি গয়না ফেরত নেওয়া হচ্ছে"
          : "স্ক্র্যাপ ফেরত নেওয়া হচ্ছে";
    const stonePart = hasStone ? `, পাথর ${nonGoldGrams} গ্রাম` : "";
    return `${karigarName}-এর জন্য ${grossGrams} গ্রাম ${purityLabel} সোনা ${action}${stonePart}। মোট ফাইন গোল্ড ${fineGrams} গ্রাম।`;
  }

  const action =
    entryType === "ISSUE"
      ? "Issuing"
      : entryType === "RETURN_FINISHED"
        ? "Recording finished return of"
        : "Recording scrap return of";
  const stonePart = hasStone ? ` with ${nonGoldGrams} grams non-gold` : "";
  return `${action} ${grossGrams} grams ${purityLabel} gold${stonePart} for ${karigarName}. Fine gold equivalent is ${fineGrams} grams.`;
}

function IssueWizardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialOrderIdParam = searchParams.get("orderId") ?? "";
  const { getToken, isLoaded, isSignedIn } = useAuth();

  const [lang, setLang] = useState<SupportedLang>("en-IN");
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [orders, setOrders] = useState<OrderOption[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [isOnline, setIsOnline] = useState(true);

  // Draft fields
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    typeof crypto !== "undefined" ? crypto.randomUUID() : `idem-${Date.now()}`
  );
  const [orderId, setOrderId] = useState(initialOrderIdParam);
  const [entryType, setEntryType] = useState<IssueEntryType>("ISSUE");
  const [purityPpt, setPurityPpt] = useState<number>(916);
  const [grossGrams, setGrossGrams] = useState("");
  const [nonGoldGrams, setNonGoldGrams] = useState("0.0000");
  const [includeFallbackOtp, setIncludeFallbackOtp] = useState(false);

  // Voice + Scale state
  const [voiceTranscript, setVoiceTranscript] = useState<string | null>(null);
  const [voiceStatusNote, setVoiceStatusNote] = useState<string | null>(null);
  const [detectedVoiceLang, setDetectedVoiceLang] = useState<SupportedLang | null>(
    null
  );
  const [voiceDetectedGrams, setVoiceDetectedGrams] = useState<number | null>(
    null
  );
  const [voiceAutofillSummary, setVoiceAutofillSummary] = useState<string | null>(
    null
  );
  const [voiceAudioUrl, setVoiceAudioUrl] = useState<string | null>(null);
  const [parsingVoice, setParsingVoice] = useState(false);

  const [scalePhotoBlob, setScalePhotoBlob] = useState<Blob | null>(null);
  const [scalePhotoName, setScalePhotoName] = useState<string>("scale.jpg");
  const [scalePreviewUrl, setScalePreviewUrl] = useState<string | null>(null);
  const [scalePhotoUrl, setScalePhotoUrl] = useState<string | null>(null);
  const [scaleOcrUg, setScaleOcrUg] = useState<number | null>(null);
  const [scaleOcrConfidence, setScaleOcrConfidence] = useState<
    "high" | "medium" | "low" | null
  >(null);
  const [analyzingScale, setAnalyzingScale] = useState(false);

  // Readback & submission state
  const [hasPlayedReadback, setHasPlayedReadback] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedResult, setSubmittedResult] =
    useState<CreatedEntryResponse | null>(null);
  const [queuedOfflineSuccess, setQueuedOfflineSuccess] = useState(false);
  const [otpCopied, setOtpCopied] = useState(false);

  const scalePreviewRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const t = getDictionary(lang);

  useEffect(() => {
    const id = window.setTimeout(() => {
      setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    }, 0);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      if (scalePreviewRef.current) {
        URL.revokeObjectURL(scalePreviewRef.current);
      }
    };
  }, []);

  const loadInitialData = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      try {
        const cached = window.localStorage.getItem(CACHED_ORDERS_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as OrderOption[];
          setOrders(parsed);
          if (parsed.length > 0) {
            const first = parsed[0];
            setOrderId((prev) => prev || first.id);
            setPurityPpt(first.purityFinenessPpt);
          }
        }
      } catch {
        // ignore cache read failures
      } finally {
        setLoadingOrders(false);
      }
      return;
    }

    try {
      const token = await getToken();
      if (!token) {
        setLoadingOrders(false);
        return;
      }

      const [meRes, ordersRes] = await Promise.all([
        apiFetch<{ role: UserRole; preferredLang: SupportedLang } | null>(
          "/api/users/me",
          token
        ),
        apiFetch<OrderOption[]>("/api/orders", token),
      ]);

      // Only redirect to onboarding if the backend explicitly returned data: null with no error.
      // Never redirect on 401/500/network errors where data is undefined or error is set.
      if (meRes.error === null && meRes.data === null) {
        router.replace("/onboarding");
        return;
      }
      if (meRes.error || !meRes.data) {
        const detailMsg =
          (meRes as unknown as { detail?: string }).detail ?? meRes.error;
        setError(detailMsg ?? "Could not verify user session. Please retry.");
        return;
      }
      if (meRes.data.role === "KARIGAR") {
        router.replace("/karigar");
        return;
      }
      setLang(meRes.data.preferredLang);

      if (ordersRes.error) {
        setError(ordersRes.error);
      } else if (ordersRes.data) {
        setOrders(ordersRes.data);
        try {
          window.localStorage.setItem(
            CACHED_ORDERS_KEY,
            JSON.stringify(ordersRes.data)
          );
        } catch {
          // ignore storage quota errors
        }

        const targetId = initialOrderIdParam || ordersRes.data[0]?.id || "";
        const selected = ordersRes.data.find((o) => o.id === targetId);
        if (selected) {
          setOrderId((prev) => prev || selected.id);
          setPurityPpt(selected.purityFinenessPpt);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load active orders."
      );
    } finally {
      setLoadingOrders(false);
    }
  }, [isLoaded, isSignedIn, getToken, router, initialOrderIdParam]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadInitialData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadInitialData]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === orderId) ?? null,
    [orders, orderId]
  );

  const handleVoiceComplete = useCallback(
    async (blob: Blob) => {
      setVoiceAudioUrl(null);
      setVoiceTranscript(null);
      setVoiceStatusNote(null);
      setVoiceAutofillSummary(null);
      setHasPlayedReadback(false);
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return;
      }

      setParsingVoice(true);
      setError(null);
      try {
        const token = await getToken();

        const uploadForm = new FormData();
        uploadForm.append("file", blob, "voice.webm");
        uploadForm.append("folder", "voice");

        const parseForm = new FormData();
        parseForm.append("audio", blob, "voice.webm");

        const [uploadRes, parseRes] = await Promise.all([
          apiFetch<UploadPayload>("/api/upload", token, {
            method: "POST",
            body: uploadForm,
          }),
          apiFetch<VoiceParsePayload>("/api/voice/parse", token, {
            method: "POST",
            body: parseForm,
          }),
        ]);

        if (uploadRes.data?.url) {
          setVoiceAudioUrl(uploadRes.data.url);
        }

        if (parseRes.error) {
          setVoiceStatusNote(parseRes.error);
          setError(parseRes.error);
          return;
        }

        if (parseRes.data) {
          const transcriptText = parseRes.data.transcript.trim();
          setVoiceTranscript(transcriptText || null);
          setDetectedVoiceLang(parseRes.data.detectedLang);

          if (!transcriptText) {
            setVoiceStatusNote(
              "No speech detected in clip — please speak clearly and try again."
            );
          }

          const ext = parseRes.data.extracted;
          const summaryParts: string[] = [];
          if (ext.grossWeightGrams !== null) {
            setVoiceDetectedGrams(ext.grossWeightGrams);
            setGrossGrams(ext.grossWeightGrams.toFixed(4));
            summaryParts.push(`Gross ${ext.grossWeightGrams.toFixed(4)} g`);
          }
          if (ext.nonGoldWeightGrams !== null) {
            setNonGoldGrams(ext.nonGoldWeightGrams.toFixed(4));
            summaryParts.push(`Non-Gold ${ext.nonGoldWeightGrams.toFixed(4)} g`);
          }
          if (ext.purityFinenessPpt !== null) {
            setPurityPpt(ext.purityFinenessPpt);
            summaryParts.push(`${ext.purityFinenessPpt} ppt`);
          }
          if (ext.karigarName && !initialOrderIdParam) {
            const needle = ext.karigarName.trim().toLowerCase();
            const matched = orders.find((o) =>
              o.karigarName.toLowerCase().includes(needle)
            );
            if (matched) {
              setOrderId(matched.id);
              summaryParts.push(`Karigar: ${matched.karigarName}`);
            }
          }
          setVoiceAutofillSummary(
            summaryParts.length > 0 ? summaryParts.join(" · ") : null
          );
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Voice upload/transcription failed.";
        setVoiceStatusNote(msg);
        setError(msg);
      } finally {
        setParsingVoice(false);
      }
    },
    [getToken, initialOrderIdParam, orders]
  );

  const recorder = useVoiceRecorder((blob) => {
    void handleVoiceComplete(blob);
  });

  async function handleScaleFileChange(file: File | null) {
    if (!file) return;
    setError(null);
    setScalePhotoBlob(file);
    setScalePhotoName(file.name || "scale.jpg");
    setScalePhotoUrl(null);
    setScaleOcrUg(null);
    setScaleOcrConfidence(null);

    if (scalePreviewRef.current) {
      URL.revokeObjectURL(scalePreviewRef.current);
    }
    const nextPreview = URL.createObjectURL(file);
    scalePreviewRef.current = nextPreview;
    setScalePreviewUrl(nextPreview);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      return;
    }

    setAnalyzingScale(true);
    try {
      const token = await getToken();
      const form = new FormData();
      form.append("file", file, file.name || "scale.jpg");
      form.append("folder", "scales");

      const upRes = await apiFetch<UploadPayload>("/api/upload", token, {
        method: "POST",
        body: form,
      });
      if (upRes.error || !upRes.data?.url) {
        throw new Error(upRes.error ?? "Failed to upload scale photo.");
      }
      setScalePhotoUrl(upRes.data.url);

      const ocrRes = await apiFetch<ScaleOcrPayload>("/api/scale-ocr", token, {
        method: "POST",
        body: JSON.stringify({ imageUrl: upRes.data.url }),
      });
      if (ocrRes.error) {
        setError(ocrRes.error);
        return;
      }
      if (ocrRes.data && ocrRes.data.detectedUg !== null) {
        setScaleOcrUg(ocrRes.data.detectedUg);
        setScaleOcrConfidence(ocrRes.data.confidence);
        if (!grossGrams.trim()) {
          setGrossGrams(formatMicrogramsToGrams(ocrRes.data.detectedUg));
          setHasPlayedReadback(false);
        }
      } else {
        setScaleOcrConfidence("low");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to process scale photo."
      );
    } finally {
      setAnalyzingScale(false);
    }
  }

  // Deterministic BigInt live gold math preview
  const mathPreview = useMemo(() => {
    if (!grossGrams.trim()) {
      return { valid: false as const, error: null };
    }
    try {
      const grossUg = gramsStringToMicrograms(grossGrams);
      const nonGoldUg = nonGoldGrams.trim()
        ? gramsStringToMicrograms(nonGoldGrams)
        : 0;
      if (grossUg <= 0) {
        return {
          valid: false as const,
          error: "Gross weight must be greater than zero.",
        };
      }
      const netGoldUg = computeNetGoldUg(grossUg, nonGoldUg);
      const fineGoldUg = computeFineGoldUg(netGoldUg, purityPpt);
      return {
        valid: true as const,
        grossUg,
        nonGoldUg,
        netGoldUg,
        fineGoldUg,
        error: null,
      };
    } catch (err) {
      return {
        valid: false as const,
        error: err instanceof Error ? err.message : "Invalid weight input.",
      };
    }
  }, [grossGrams, nonGoldGrams, purityPpt]);

  const purityLabel =
    PURITY_OPTIONS.find((p) => p.ppt === purityPpt)?.label ?? `${purityPpt} ppt`;

  const readbackText = useMemo(() => {
    const grossFormatted = mathPreview.valid
      ? formatMicrogramsToGrams(mathPreview.grossUg)
      : grossGrams || "0.0000";
    const nonGoldFormatted = mathPreview.valid
      ? formatMicrogramsToGrams(mathPreview.nonGoldUg)
      : nonGoldGrams || "0.0000";
    const fineFormatted = mathPreview.valid
      ? formatMicrogramsToGrams(mathPreview.fineGoldUg)
      : "0.0000";
    return buildReadbackSentence({
      lang,
      entryType,
      grossGrams: grossFormatted,
      nonGoldGrams: nonGoldFormatted,
      fineGrams: fineFormatted,
      purityLabel,
      karigarName: selectedOrder?.karigarName ?? "Karigar",
    });
  }, [
    lang,
    entryType,
    mathPreview,
    grossGrams,
    nonGoldGrams,
    purityLabel,
    selectedOrder?.karigarName,
  ]);

  function resetWizardForAnother() {
    setIdempotencyKey(
      typeof crypto !== "undefined" ? crypto.randomUUID() : `idem-${Date.now()}`
    );
    setStep(1);
    setGrossGrams("");
    setNonGoldGrams("0.0000");
    setVoiceTranscript(null);
    setVoiceStatusNote(null);
    setDetectedVoiceLang(null);
    setVoiceDetectedGrams(null);
    setVoiceAutofillSummary(null);
    setVoiceAudioUrl(null);
    recorder.resetRecording();
    setScalePhotoBlob(null);
    setScalePhotoUrl(null);
    setScaleOcrUg(null);
    setScaleOcrConfidence(null);
    if (scalePreviewRef.current) {
      URL.revokeObjectURL(scalePreviewRef.current);
      scalePreviewRef.current = null;
    }
    setScalePreviewUrl(null);
    setIncludeFallbackOtp(false);
    setHasPlayedReadback(false);
    setSubmittedResult(null);
    setQueuedOfflineSuccess(false);
    setError(null);
    setOtpCopied(false);
  }

  async function queueDraftToIndexedDb() {
    if (!mathPreview.valid || !orderId) return;
    await enqueueLedgerDraft({
      idempotencyKey,
      orderId,
      orderLabel: selectedOrder
        ? `${selectedOrder.itemDescription} (${selectedOrder.karigarName})`
        : undefined,
      entryType,
      grossWeightUg: mathPreview.grossUg,
      nonGoldWeightUg: mathPreview.nonGoldUg,
      purityFinenessPpt: purityPpt,
      scaleOcrUg,
      voiceTranscript,
      includeFallbackOtp,
      scalePhotoBlob,
      scalePhotoName,
      scalePhotoUrl,
      voiceAudioBlob: recorder.audioBlob,
      voiceAudioName: "voice.webm",
      voiceAudioUrl,
      createdAt: new Date().toISOString(),
    });
    setQueuedOfflineSuccess(true);
  }

  async function handleLockAndSubmit() {
    setError(null);
    if (!orderId) {
      setError("Please select a Job Order.");
      return;
    }
    if (!mathPreview.valid) {
      setError(mathPreview.error ?? "Please enter valid gold weights.");
      return;
    }
    if (!hasPlayedReadback) {
      setError(t.readbackRequiredNote);
      return;
    }

    setSubmitting(true);
    try {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await queueDraftToIndexedDb();
        return;
      }

      const token = await getToken();

      // Upload blobs if they were captured while offline and user just reconnected
      let finalScaleUrl = scalePhotoUrl;
      if (!finalScaleUrl && scalePhotoBlob) {
        const form = new FormData();
        form.append("file", scalePhotoBlob, scalePhotoName || "scale.jpg");
        form.append("folder", "scales");
        const upRes = await apiFetch<UploadPayload>("/api/upload", token, {
          method: "POST",
          body: form,
        });
        if (upRes.data?.url) {
          finalScaleUrl = upRes.data.url;
          setScalePhotoUrl(finalScaleUrl);
        }
      }

      let finalVoiceUrl = voiceAudioUrl;
      if (!finalVoiceUrl && recorder.audioBlob) {
        const form = new FormData();
        form.append("file", recorder.audioBlob, "voice.webm");
        form.append("folder", "voice");
        const upRes = await apiFetch<UploadPayload>("/api/upload", token, {
          method: "POST",
          body: form,
        });
        if (upRes.data?.url) {
          finalVoiceUrl = upRes.data.url;
          setVoiceAudioUrl(finalVoiceUrl);
        }
      }

      const payload: CreateLedgerEntryRequest = {
        idempotencyKey,
        orderId,
        entryType,
        grossWeightUg: mathPreview.grossUg,
        nonGoldWeightUg: mathPreview.nonGoldUg,
        purityFinenessPpt: purityPpt,
        scalePhotoUrl: finalScaleUrl,
        scaleOcrUg,
        voiceAudioUrl: finalVoiceUrl,
        voiceTranscript,
        includeFallbackOtp,
      };

      const res = await apiFetch<CreatedEntryResponse>(
        "/api/ledger/entry",
        token,
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );

      if (res.error || !res.data) {
        setError(res.error ?? "Failed to create ledger entry.");
        return;
      }
      setSubmittedResult(res.data);
    } catch (err) {
      // Network failure -> persist to IndexedDB so nothing is lost
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await queueDraftToIndexedDb();
      } else if (err instanceof TypeError) {
        await queueDraftToIndexedDb();
      } else {
        setError(
          err instanceof Error ? err.message : "Failed to lock ledger entry."
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-stone-900">
      <TopNav
        role="JEWELLER"
        lang={lang}
        onLangChange={(next) => {
          setLang(next);
          setHasPlayedReadback(false);
        }}
        syncState={isOnline ? "live" : "error"}
      />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            href={orderId ? `/jeweller/orders/${orderId}` : "/jeweller"}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="h-4 w-4" />
            {orderId ? "Back to Order Ledger" : t.backToOrders}
          </Link>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
            <Sparkles className="h-3.5 w-3.5" />
            Sarvam + Gemini Scale OCR
          </span>
        </div>

        <header className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-stone-900">
            {t.issueWizardTitle}
          </h1>
          <p className="text-sm text-stone-600">{t.issueWizardSubtitle}</p>
        </header>

        {/* 3-Step Progress Header */}
        {!submittedResult && !queuedOfflineSuccess && (
          <nav
            aria-label="Wizard steps"
            className="grid grid-cols-3 gap-2 rounded-2xl border border-stone-200 bg-white p-2 shadow-xs"
          >
            {(
              [
                { num: 1, title: t.step1Title },
                { num: 2, title: t.step2Title },
                { num: 3, title: t.step3Title },
              ] as const
            ).map((item) => {
              const active = step === item.num;
              const completed = step > item.num;
              return (
                <button
                  key={item.num}
                  type="button"
                  onClick={() => {
                    if (item.num <= step) setStep(item.num);
                  }}
                  className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-bold transition-colors ${
                    active
                      ? "bg-amber-700 text-white"
                      : completed
                        ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                        : "bg-stone-50 text-stone-500"
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs ${
                      active
                        ? "bg-white/20 text-white"
                        : completed
                          ? "bg-emerald-700 text-white"
                          : "bg-stone-200 text-stone-700"
                    }`}
                  >
                    {completed ? "✓" : item.num}
                  </span>
                  <span className="truncate">{item.title}</span>
                </button>
              );
            })}
          </nav>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* SUCCESS STATE (ONLINE) */}
        {submittedResult && (
          <section className="space-y-4 rounded-2xl border-2 border-emerald-300 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-3 text-emerald-700">
              <CheckCircle2 className="h-8 w-8 shrink-0" />
              <div>
                <h2 className="text-lg font-bold text-stone-900">
                  Entry Locked & Sent to Karigar
                </h2>
                <p className="text-xs text-stone-600">
                  Immutable entry #{submittedResult.entryId.slice(0, 8)} is live on
                  Supabase Realtime.
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-stone-200 bg-[#FAF9F6] p-4">
              <div className="text-xs font-semibold uppercase text-stone-500">
                {t.voiceFineGoldLabel}
              </div>
              <div className="mt-1 text-2xl font-bold text-amber-800">
                <WeightDisplay
                  micrograms={submittedResult.fineGoldUg}
                  suffix="g fine"
                  purityLabel={purityLabel}
                />
              </div>
            </div>

            {submittedResult.fallbackOtp && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-4">
                <div className="flex items-center gap-2.5">
                  <KeyRound className="h-5 w-5 text-amber-700 shrink-0" />
                  <div>
                    <p className="text-xs font-bold uppercase text-amber-900">
                      5-Minute Karigar Fallback OTP
                    </p>
                    <p className="font-mono text-2xl font-extrabold tracking-[0.25em] text-amber-950">
                      {submittedResult.fallbackOtp}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(
                      submittedResult.fallbackOtp ?? ""
                    );
                    setOtpCopied(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-700 bg-white px-3 py-2 text-xs font-bold text-amber-800 hover:bg-amber-100 cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {otpCopied ? "Copied!" : "Copy OTP"}
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href={`/jeweller/orders/${orderId}`}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-amber-700 px-4 text-sm font-bold text-white hover:bg-amber-800"
              >
                Open Order Ledger
              </Link>
              <button
                type="button"
                onClick={resetWizardForAnother}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 hover:bg-stone-50 cursor-pointer"
              >
                Record Another Entry
              </button>
            </div>
          </section>
        )}

        {/* SUCCESS STATE (OFFLINE QUEUED IN INDEXEDDB) */}
        {queuedOfflineSuccess && (
          <section className="space-y-4 rounded-2xl border-2 border-amber-300 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-3 text-amber-700">
              <CloudOff className="h-8 w-8 shrink-0" />
              <div>
                <h2 className="text-lg font-bold text-stone-900">
                  {t.offlineQueuedTitle}
                </h2>
                <p className="text-xs text-stone-600">{t.offlineQueuedBody}</p>
              </div>
            </div>
            <div className="rounded-xl bg-stone-50 p-3 font-mono text-xs text-stone-600">
              Idempotency Key: {idempotencyKey}
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/jeweller"
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl bg-amber-700 px-4 text-sm font-bold text-white hover:bg-amber-800"
              >
                {t.backToOrders}
              </Link>
              <button
                type="button"
                onClick={resetWizardForAnother}
                className="inline-flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-stone-300 bg-white px-4 text-sm font-bold text-stone-800 hover:bg-stone-50 cursor-pointer"
              >
                Queue Another Entry
              </button>
            </div>
          </section>
        )}

        {/* WIZARD STEP 1 — SPEAK & SNAP */}
        {!submittedResult && !queuedOfflineSuccess && step === 1 && (
          <section className="space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            {/* Order & Entry Type Context */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold uppercase text-stone-600">
                  {t.selectOrderLabel}
                </label>
                {loadingOrders ? (
                  <div className="mt-1 rounded-lg border border-stone-200 px-3 py-2 text-sm text-stone-500">
                    Loading orders...
                  </div>
                ) : orders.length === 0 ? (
                  <p className="mt-1 text-xs text-rose-700">
                    No job orders found. Create a job order on the Shop Overview
                    first.
                  </p>
                ) : (
                  <select
                    value={orderId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setOrderId(nextId);
                      const found = orders.find((o) => o.id === nextId);
                      if (found) setPurityPpt(found.purityFinenessPpt);
                      setHasPlayedReadback(false);
                    }}
                    className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-medium"
                  >
                    {orders.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.itemDescription} — {o.karigarName} ({o.purityLabel})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-stone-600">
                  {t.entryTypeLabel}
                </label>
                <select
                  value={entryType}
                  onChange={(e) => {
                    setEntryType(e.target.value as IssueEntryType);
                    setHasPlayedReadback(false);
                  }}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-medium"
                >
                  <option value="ISSUE">{t.entryIssue}</option>
                  <option value="RETURN_FINISHED">{t.entryReturnFinished}</option>
                  <option value="RETURN_SCRAP">{t.entryReturnScrap}</option>
                </select>
              </div>
            </div>

            {/* Dual Capture Cards: Voice + Scale Photo */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Voice Recorder Card */}
              <div className="flex flex-col items-center justify-between gap-4 rounded-2xl border border-stone-200 bg-[#FAF9F6] p-5">
                <div className="w-full text-center">
                  <h2 className="text-sm font-bold text-stone-900">
                    1A. Voice Entry (EN / HI / BN)
                  </h2>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Max 30s · e.g. &ldquo;25.04 gram 22K 916 gold, 0.5 gram stone&rdquo;
                  </p>
                </div>

                <VoiceMicButton
                  isRecording={recorder.isRecording}
                  isSupported={recorder.isSupported}
                  remainingSeconds={recorder.remainingSeconds}
                  waveformLevels={recorder.waveformLevels}
                  lang={lang}
                  disabled={parsingVoice}
                  onStart={() => void recorder.startRecording()}
                  onStop={recorder.stopRecording}
                />

                {recorder.error && (
                  <p className="text-xs text-rose-700 text-center">
                    {recorder.error}
                  </p>
                )}

                {parsingVoice && (
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-800">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t.analyzingVoice}
                  </div>
                )}

                {(voiceAudioUrl || recorder.audioUrl) && (
                  <div className="w-full space-y-2">
                    <AudioPlayer
                      src={voiceAudioUrl ?? recorder.audioUrl ?? ""}
                      label="Recorded Voice Clip"
                    />
                    {voiceTranscript && (
                      <div className="rounded-lg border border-stone-200 bg-white p-2.5 text-xs text-stone-700 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-stone-500">
                          <span>{t.voiceTranscriptLabel}</span>
                          {detectedVoiceLang && (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-amber-800">
                              {detectedVoiceLang}
                            </span>
                          )}
                        </div>
                        <p>&ldquo;{voiceTranscript}&rdquo;</p>
                        {voiceAutofillSummary && (
                          <div className="rounded bg-emerald-50 px-2 py-1 font-mono text-[11px] font-semibold text-emerald-800 border border-emerald-200">
                            Autofilled: {voiceAutofillSummary}
                          </div>
                        )}
                      </div>
                    )}
                    {voiceStatusNote && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs font-medium text-amber-900">
                        {voiceStatusNote}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Scale Photo Card */}
              <div className="flex flex-col justify-between gap-4 rounded-2xl border border-stone-200 bg-[#FAF9F6] p-5">
                <div>
                  <h2 className="text-sm font-bold text-stone-900">
                    1B. {t.scalePhotoLabel}
                  </h2>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Capture or upload the weighing scale display for OCR cross-check.
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    void handleScaleFileChange(file);
                  }}
                />

                {scalePreviewUrl ? (
                  <div className="space-y-2">
                    <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={scalePreviewUrl}
                        alt="Weighing scale preview"
                        className="max-h-44 w-full object-contain"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {analyzingScale ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          {t.analyzingScale}
                        </span>
                      ) : scaleOcrUg !== null ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs font-bold text-emerald-800">
                          Scale OCR: {formatMicrogramsToGrams(scaleOcrUg)} g
                          {scaleOcrConfidence ? ` (${scaleOcrConfidence})` : ""}
                        </span>
                      ) : (
                        <span className="text-xs text-stone-500">
                          {isOnline
                            ? "OCR reading unavailable — enter weight in Step 2."
                            : "Photo saved locally for offline sync."}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs font-bold text-amber-800 hover:underline cursor-pointer"
                      >
                        Retake
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex min-h-[168px] flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-stone-300 bg-white p-4 text-center hover:border-amber-500 hover:bg-amber-50/40 cursor-pointer"
                  >
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-800">
                      <Camera className="h-6 w-6" />
                    </div>
                    <span className="text-sm font-bold text-stone-800">
                      {t.captureScalePhoto}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-stone-500">
                      <Upload className="h-3.5 w-3.5" />
                      JPG / PNG / WebP
                    </span>
                  </button>
                )}
              </div>
            </div>

            <DiscrepancyAlert
              voiceOrEnteredGrams={voiceDetectedGrams ?? (grossGrams || null)}
              ocrUg={scaleOcrUg}
              lang={lang}
              onUseScaleWeight={(val) => {
                setGrossGrams(val);
                setHasPlayedReadback(false);
              }}
            />

            <div className="flex justify-end pt-2">
              <button
                type="button"
                disabled={!orderId}
                onClick={() => setStep(2)}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-amber-700 px-6 text-sm font-bold text-white shadow-xs hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
              >
                {t.nextStep}: {t.step2Title}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* WIZARD STEP 2 — VERIFY WEIGHTS & READBACK */}
        {!submittedResult && !queuedOfflineSuccess && step === 2 && (
          <section className="space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold uppercase text-stone-600">
                  {t.purityLabel}
                </label>
                <select
                  value={purityPpt}
                  onChange={(e) => {
                    setPurityPpt(Number(e.target.value));
                    setHasPlayedReadback(false);
                  }}
                  className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-sm font-semibold"
                >
                  {PURITY_OPTIONS.map((opt) => (
                    <option key={opt.ppt} value={opt.ppt}>
                      {opt.label} ({opt.ppt} ppt)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-stone-600">
                  {t.grossWeightLabel}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={grossGrams}
                  onChange={(e) => {
                    setGrossGrams(e.target.value);
                    setHasPlayedReadback(false);
                  }}
                  placeholder="25.0400"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 font-mono text-base font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase text-stone-600">
                  {t.nonGoldWeightLabel}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={nonGoldGrams}
                  onChange={(e) => {
                    setNonGoldGrams(e.target.value);
                    setHasPlayedReadback(false);
                  }}
                  placeholder="0.0000"
                  className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2.5 font-mono text-base tabular-nums"
                />
              </div>
            </div>

            {/* Live Deterministic BigInt Math Breakdown */}
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-stone-200 bg-[#FAF9F6] p-4 sm:grid-cols-2">
              <div>
                <span className="text-xs font-semibold uppercase text-stone-500">
                  {t.netGoldLabel}
                </span>
                <div className="mt-1 text-xl font-bold text-stone-900">
                  {mathPreview.valid ? (
                    <WeightDisplay micrograms={mathPreview.netGoldUg} />
                  ) : (
                    <span className="font-mono text-stone-400">0.0000 g</span>
                  )}
                </div>
              </div>

              <div>
                <span className="text-xs font-semibold uppercase text-stone-500">
                  {t.voiceFineGoldLabel} ({purityLabel})
                </span>
                <div className="mt-1 text-xl font-bold text-amber-800">
                  {mathPreview.valid ? (
                    <WeightDisplay
                      micrograms={mathPreview.fineGoldUg}
                      suffix="g fine"
                      purityLabel={purityLabel}
                    />
                  ) : (
                    <span className="font-mono text-stone-400">
                      0.0000 g fine
                    </span>
                  )}
                </div>
              </div>
            </div>

            {mathPreview.error && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {mathPreview.error}
              </div>
            )}

            <DiscrepancyAlert
              voiceOrEnteredGrams={grossGrams || null}
              ocrUg={scaleOcrUg}
              lang={lang}
              onUseScaleWeight={(val) => {
                setGrossGrams(val);
                setHasPlayedReadback(false);
              }}
            />

            {/* Mandatory TTS Readback Before Save */}
            <ReadbackBar
              text={readbackText}
              lang={lang}
              hasPlayed={hasPlayedReadback}
              onPlayed={() => setHasPlayedReadback(true)}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-300 bg-white px-5 text-sm font-bold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                {t.prevStep}
              </button>

              <button
                type="button"
                disabled={!mathPreview.valid || !hasPlayedReadback}
                onClick={() => setStep(3)}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-amber-700 px-6 text-sm font-bold text-white shadow-xs hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
              >
                {t.nextStep}: {t.step3Title}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* WIZARD STEP 3 — LOCK & SEND TO KARIGAR */}
        {!submittedResult && !queuedOfflineSuccess && step === 3 && mathPreview.valid && (
          <section className="space-y-5 rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
            <div className="rounded-xl border border-amber-200 bg-[#FAF9F6] p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-stone-200 pb-3">
                <div>
                  <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800">
                    {entryType}
                  </span>
                  <h2 className="mt-1 text-base font-bold text-stone-900">
                    {selectedOrder?.itemDescription}
                  </h2>
                  <p className="text-xs text-stone-600">
                    {t.karigarLabel}:{" "}
                    <strong>{selectedOrder?.karigarName}</strong>
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t.readbackVerifiedBadge}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <span className="text-xs text-stone-500">
                    {t.grossWeightLabel}
                  </span>
                  <div className="mt-0.5 text-base font-bold text-stone-900">
                    <WeightDisplay micrograms={mathPreview.grossUg} />
                  </div>
                </div>
                <div>
                  <span className="text-xs text-stone-500">
                    {t.nonGoldWeightLabel}
                  </span>
                  <div className="mt-0.5 text-base font-semibold text-stone-700">
                    <WeightDisplay micrograms={mathPreview.nonGoldUg} />
                  </div>
                </div>
                <div>
                  <span className="text-xs text-stone-500">
                    {t.voiceFineGoldLabel}
                  </span>
                  <div className="mt-0.5 text-base font-bold text-amber-800">
                    <WeightDisplay
                      micrograms={mathPreview.fineGoldUg}
                      suffix="g fine"
                      purityLabel={purityLabel}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Optional 5-min Fallback OTP Toggle (written atomically at INSERT) */}
            <label className="flex items-start gap-3 rounded-xl border border-stone-200 bg-stone-50 p-4 cursor-pointer">
              <input
                type="checkbox"
                checked={includeFallbackOtp}
                onChange={(e) => setIncludeFallbackOtp(e.target.checked)}
                className="mt-0.5 h-5 w-5 rounded border-stone-300 accent-amber-700"
              />
              <div className="text-sm">
                <span className="font-bold text-stone-900">
                  {t.fallbackOtpCheckbox}
                </span>
                <p className="mt-0.5 text-xs text-stone-500">
                  Generates a 4-digit OTP atomically at insert time (valid for 5
                  minutes) without ever mutating the append-only ledger.
                </p>
              </div>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep(2)}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-stone-300 bg-white px-5 text-sm font-bold text-stone-700 hover:bg-stone-50 disabled:opacity-50 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                {t.prevStep}
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleLockAndSubmit()}
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-amber-700 px-6 text-sm font-bold text-white shadow-sm hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isOnline ? (
                  <Lock className="h-4 w-4" />
                ) : (
                  <CloudOff className="h-4 w-4" />
                )}
                {submitting
                  ? "Saving..."
                  : isOnline
                    ? t.confirmAndSend
                    : t.queueOfflineButton}
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default function JewellerIssuePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] text-stone-600 text-sm">
          Loading Voice & Scale Wizard...
        </div>
      }
    >
      <IssueWizardContent />
    </Suspense>
  );
}
