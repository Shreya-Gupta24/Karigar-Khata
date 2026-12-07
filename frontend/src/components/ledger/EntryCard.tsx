"use client";

import { CheckCircle2, Clock, AlertTriangle, KeyRound } from "lucide-react";
import { getDictionary } from "@/lib/i18n";
import { AudioPlayer } from "@/components/ledger/AudioPlayer";
import { ScalePhotoViewer } from "@/components/ledger/ScalePhotoViewer";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { WeightDisplay } from "@/components/shared/WeightDisplay";
import type { EntryType, LedgerEntryDTO, SupportedLang } from "@/types/contracts";

export interface LedgerEntryWithOtp extends LedgerEntryDTO {
  fallbackOtp?: string;
  fallbackOtpExpiresAt?: string | null;
}

interface EntryCardProps {
  entry: LedgerEntryWithOtp;
  lang: SupportedLang;
}

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function EntryCard({ entry, lang }: EntryCardProps) {
  const t = getDictionary(lang);

  const entryTypeLabels: Record<EntryType, string> = {
    ISSUE: t.entryIssue,
    RETURN_FINISHED: t.entryReturnFinished,
    RETURN_SCRAP: t.entryReturnScrap,
    REFINER_CREDIT: t.entryRefinerCredit,
    CORRECTION: t.entryCorrection,
  };

  const entryTypeBadgeStyles: Record<EntryType, string> = {
    ISSUE: "bg-amber-50 text-amber-800 border-amber-200",
    RETURN_FINISHED: "bg-emerald-50 text-emerald-700 border-emerald-200",
    RETURN_SCRAP: "bg-stone-100 text-stone-700 border-stone-300",
    REFINER_CREDIT: "bg-indigo-50 text-indigo-800 border-indigo-200",
    CORRECTION: "bg-rose-50 text-rose-700 border-rose-200",
  };

  const jewellerConf = entry.confirmations.find((c) => c.role === "JEWELLER");
  const karigarConf = entry.confirmations.find((c) => c.role === "KARIGAR");

  const overallState =
    karigarConf?.decision === "FLAGGED_INCORRECT" ||
    jewellerConf?.decision === "FLAGGED_INCORRECT"
      ? "FLAGGED_INCORRECT"
      : jewellerConf?.decision === "CONFIRMED" &&
          karigarConf?.decision === "CONFIRMED"
        ? "BOTH_CONFIRMED"
        : "AWAITING_KARIGAR";

  const purityTag = `${entry.purityFinenessPpt} ppt`;

  return (
    <article
      className={`rounded-xl border bg-white p-4 shadow-xs ${
        overallState === "FLAGGED_INCORRECT"
          ? "border-rose-300"
          : overallState === "BOTH_CONFIRMED"
            ? "border-stone-200"
            : "border-amber-300"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-100">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold ${entryTypeBadgeStyles[entry.entryType]}`}
          >
            {entryTypeLabels[entry.entryType]}
          </span>
          <span className="font-mono text-xs text-stone-400">
            #{entry.id.slice(0, 8)}
          </span>
          <span className="text-xs text-stone-500">
            {formatTime(entry.createdAt)}
          </span>
        </div>

        <StatusBadge state={overallState} lang={lang} />
      </div>

      {/* Primary Weights */}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <div className="text-xs font-medium text-stone-500">
            {t.grossWeight}
            {entry.nonGoldWeightUg > 0 ? ` / ${t.netGoldWeight}` : ""}
          </div>
          <div className="mt-0.5 text-lg font-bold text-stone-900">
            <WeightDisplay
              micrograms={entry.grossWeightUg}
              purityLabel={purityTag}
            />
          </div>
          {entry.nonGoldWeightUg > 0 && (
            <div className="mt-1 text-xs text-stone-600">
              {t.nonGoldWeight}:{" "}
              <WeightDisplay micrograms={entry.nonGoldWeightUg} /> →{" "}
              {t.netGoldWeight}:{" "}
              <WeightDisplay micrograms={entry.netGoldUg} />
            </div>
          )}
        </div>

        <div className="sm:text-right">
          <div className="text-xs font-medium text-stone-500">
            {t.fineGoldEquivalent}
          </div>
          <div className="mt-0.5 text-lg font-bold text-amber-800">
            {entry.entryType === "CORRECTION" && entry.adjustmentDirection
              ? `${entry.adjustmentDirection === "ADD" ? "+" : "-"} `
              : ""}
            <WeightDisplay micrograms={entry.fineGoldUg} suffix="g fine" />
          </div>
        </div>
      </div>

      {/* Correction Context */}
      {entry.entryType === "CORRECTION" && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-900">
          <span className="font-semibold">
            {t.correctsEntry} #{entry.correctsEntryId?.slice(0, 8)} (
            {entry.adjustmentDirection === "ADD" ? "+ ADD" : "- SUBTRACT"}):
          </span>{" "}
          {entry.correctionReason}
        </div>
      )}

      {/* Media Proof (Scale Photo + Voice Clip) */}
      {(entry.scalePhotoUrl || entry.voiceAudioUrl || entry.voiceTranscript) && (
        <div className="mt-3 flex flex-col gap-2.5 rounded-lg bg-stone-50 p-3 border border-stone-100">
          <div className="flex flex-wrap items-center gap-3">
            {entry.scalePhotoUrl && (
              <ScalePhotoViewer
                url={entry.scalePhotoUrl}
                ocrUg={entry.scaleOcrUg}
                label={t.scalePhoto}
              />
            )}
            {entry.voiceAudioUrl && (
              <div className="min-w-[220px] flex-1">
                <AudioPlayer src={entry.voiceAudioUrl} />
              </div>
            )}
          </div>
          {entry.voiceTranscript && (
            <p className="text-xs italic text-stone-600">
              &ldquo;{entry.voiceTranscript}&rdquo;
            </p>
          )}
        </div>
      )}

      {/* Optional Fallback OTP (visible only to Jeweller) */}
      {entry.fallbackOtp && overallState === "AWAITING_KARIGAR" && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <KeyRound className="h-4 w-4 text-amber-700 shrink-0" />
          <span>
            5-min Karigar Fallback OTP:{" "}
            <strong className="font-mono text-sm tracking-widest">
              {entry.fallbackOtp}
            </strong>
          </span>
        </div>
      )}

      {/* Two-Party Confirmation Audit Trail */}
      <div className="mt-3 flex flex-wrap items-center gap-3 pt-3 border-t border-stone-100 text-xs">
        <div className="flex items-center gap-1.5 text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>
            {t.jewellerConfirmed}
            {jewellerConf ? ` · ${formatTime(jewellerConf.confirmedAt)}` : ""}
          </span>
        </div>

        <span className="text-stone-300">|</span>

        {karigarConf ? (
          karigarConf.decision === "CONFIRMED" ? (
            <div className="flex items-center gap-1.5 text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>
                {t.karigarConfirmed} · {formatTime(karigarConf.confirmedAt)}
                {karigarConf.method === "FALLBACK_OTP" ? " (OTP)" : ""}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 text-rose-700 font-medium">
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>
                {t.flaggedIncorrect}
                {karigarConf.flagReason ? `: "${karigarConf.flagReason}"` : ""}
              </span>
            </div>
          )
        ) : (
          <div className="flex items-center gap-1.5 text-amber-700 font-medium">
            <Clock className="h-3.5 w-3.5 animate-pulse" />
            <span>{t.awaitingKarigar}</span>
          </div>
        )}
      </div>
    </article>
  );
}
