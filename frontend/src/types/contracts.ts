import type { SettlementMetrics } from "@/lib/gold-math";

export type SupportedLang = "en-IN" | "hi-IN" | "bn-IN";
export type UserRole = "JEWELLER" | "KARIGAR";
export type OrderStatus = "OPEN" | "PENDING_SETTLEMENT" | "CONTESTED" | "SETTLED";
export type EntryType =
  | "ISSUE"
  | "RETURN_FINISHED"
  | "RETURN_SCRAP"
  | "REFINER_CREDIT"
  | "CORRECTION";
export type AgentType = "SETTLEMENT" | "DEADLINE" | "SCRAP";

export type ApiResponse<T> =
  | { data: T; error: null }
  | { data: null; error: string };

export interface ConfirmationDTO {
  id: string;
  entryId: string;
  userId: string;
  role: UserRole;
  decision: "CONFIRMED" | "FLAGGED_INCORRECT";
  method: "AUTHENTICATED_DEVICE" | "FALLBACK_OTP";
  flagReason: string | null;
  confirmedAt: string;
}

export interface LedgerEntryDTO {
  id: string;
  idempotencyKey: string;
  orderId: string;
  createdByUserId: string;
  entryType: EntryType;
  grossWeightUg: number;
  nonGoldWeightUg: number;
  netGoldUg: number;
  purityFinenessPpt: number;
  fineGoldUg: number;
  correctsEntryId: string | null;
  adjustmentDirection: "ADD" | "SUBTRACT" | null;
  correctionReason: string | null;
  scalePhotoUrl: string | null;
  scaleOcrUg: number | null;
  voiceAudioUrl: string | null;
  voiceTranscript: string | null;
  createdAt: string;
  confirmations: ConfirmationDTO[];
}

export interface ProposalResponseDTO {
  id: string;
  proposalId: string;
  userId: string;
  role: UserRole;
  action: "APPROVE" | "CONTEST";
  contestReason: string | null;
  respondedAt: string;
}

export interface ProposalDTO {
  id: string;
  orderId: string;
  agentType: AgentType;
  computedMetrics: SettlementMetrics | Record<string, unknown>;
  aiNarrative: Record<string, unknown>;
  createdAt: string;
  responses: ProposalResponseDTO[];
}

export interface CreateLedgerEntryRequest {
  idempotencyKey: string;
  orderId: string;
  entryType: EntryType;
  grossWeightUg: number;
  nonGoldWeightUg: number;
  purityFinenessPpt: number;
  correctsEntryId?: string;
  adjustmentDirection?: "ADD" | "SUBTRACT";
  correctionReason?: string;
  scalePhotoUrl?: string | null;
  scaleOcrUg?: number | null;
  voiceAudioUrl?: string | null;
  voiceTranscript?: string | null;
  includeFallbackOtp?: boolean;
}

// Cross-Track Component Props
export interface AudioPlayerProps {
  src: string;
  label?: string;
}

export interface DeadlineAlertCardProps {
  proposals: ProposalDTO[];
  lang: SupportedLang;
  onRunGuardian?: () => Promise<void>;
}

export interface SettlementCardProps {
  proposal: ProposalDTO;
  currentRole: UserRole;
  lang: SupportedLang;
  onResponded?: () => void;
}

export interface ScrapCreditCardProps {
  proposal: ProposalDTO;
  currentRole: UserRole;
  lang: SupportedLang;
  onResponded?: () => void;
}

export interface ContestReasonModalProps {
  isOpen: boolean;
  proposalId: string;
  onClose: () => void;
  onSubmitted: () => void;
}

export interface KarigarConfirmModalProps {
  entry: LedgerEntryDTO | null;
  lang: SupportedLang;
  onClose: () => void;
  onConfirmed: () => void;
}
