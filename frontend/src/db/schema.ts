import {
  pgTable,
  pgEnum,
  text,
  uuid,
  integer,
  bigint,
  timestamp,
  jsonb,
  unique,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["JEWELLER", "KARIGAR"]);

export const orderStatusEnum = pgEnum("order_status", [
  "OPEN",
  "PENDING_SETTLEMENT",
  "CONTESTED",
  "SETTLED",
]);

export const entryTypeEnum = pgEnum("entry_type", [
  "ISSUE",
  "RETURN_FINISHED",
  "RETURN_SCRAP",
  "REFINER_CREDIT",
  "CORRECTION",
]);

export const adjustmentDirectionEnum = pgEnum("adjustment_direction", [
  "ADD",
  "SUBTRACT",
]);

export const confirmationDecisionEnum = pgEnum("confirmation_decision", [
  "CONFIRMED",
  "FLAGGED_INCORRECT",
]);

export const confirmationMethodEnum = pgEnum("confirmation_method", [
  "AUTHENTICATED_DEVICE",
  "FALLBACK_OTP",
]);

export const agentTypeEnum = pgEnum("agent_type", [
  "SETTLEMENT",
  "DEADLINE",
  "SCRAP",
]);

export const proposalActionEnum = pgEnum("proposal_action", [
  "APPROVE",
  "CONTEST",
]);

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  role: userRoleEnum("role").notNull(),
  preferredLang: text("preferred_lang").default("bn-IN").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const jobOrders = pgTable("job_orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  jewellerId: text("jeweller_id")
    .notNull()
    .references(() => users.id),
  karigarId: text("karigar_id")
    .notNull()
    .references(() => users.id),
  itemDescription: text("item_description").notNull(),
  purityLabel: text("purity_label").notNull(),
  purityFinenessPpt: integer("purity_fineness_ppt").notNull(),
  agreedWastageBps: integer("agreed_wastage_bps").notNull(),
  dueDate: timestamp("due_date").notNull(),
  weddingDate: timestamp("wedding_date"),
  status: orderStatusEnum("status").default("OPEN").notNull(),
  paymentClockStartedAt: timestamp("payment_clock_started_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const ledgerEntries = pgTable("ledger_entries", {
  id: uuid("id").defaultRandom().primaryKey(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => jobOrders.id),
  createdByUserId: text("created_by_user_id")
    .notNull()
    .references(() => users.id),
  entryType: entryTypeEnum("entry_type").notNull(),
  grossWeightUg: bigint("gross_weight_ug", { mode: "number" }).notNull(),
  nonGoldWeightUg: bigint("non_gold_weight_ug", { mode: "number" })
    .default(0)
    .notNull(),
  netGoldUg: bigint("net_gold_ug", { mode: "number" }).notNull(),
  purityFinenessPpt: integer("purity_fineness_ppt").notNull(),
  fineGoldUg: bigint("fine_gold_ug", { mode: "number" }).notNull(),
  correctsEntryId: uuid("corrects_entry_id").references(
    (): AnyPgColumn => ledgerEntries.id
  ),
  adjustmentDirection: adjustmentDirectionEnum("adjustment_direction"),
  correctionReason: text("correction_reason"),
  scalePhotoUrl: text("scale_photo_url"),
  scaleOcrUg: bigint("scale_ocr_ug", { mode: "number" }),
  voiceAudioUrl: text("voice_audio_url"),
  voiceTranscript: text("voice_transcript"),
  fallbackOtp: text("fallback_otp"),
  fallbackOtpExpiresAt: timestamp("fallback_otp_expires_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const ledgerEntryConfirmations = pgTable(
  "ledger_entry_confirmations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => ledgerEntries.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    role: userRoleEnum("role").notNull(),
    decision: confirmationDecisionEnum("decision").notNull(),
    method: confirmationMethodEnum("method").notNull(),
    flagReason: text("flag_reason"),
    confirmedAt: timestamp("confirmed_at").defaultNow().notNull(),
  },
  (table) => [unique("uq_confirmation_entry_role").on(table.entryId, table.role)]
);

export const agentProposals = pgTable("agent_proposals", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id")
    .notNull()
    .references(() => jobOrders.id),
  agentType: agentTypeEnum("agent_type").notNull(),
  computedMetrics: jsonb("computed_metrics").notNull(),
  aiNarrative: jsonb("ai_narrative").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const proposalResponses = pgTable(
  "proposal_responses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    proposalId: uuid("proposal_id")
      .notNull()
      .references(() => agentProposals.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    role: userRoleEnum("role").notNull(),
    action: proposalActionEnum("action").notNull(),
    contestReason: text("contest_reason"),
    respondedAt: timestamp("responded_at").defaultNow().notNull(),
  },
  (table) => [unique("uq_response_proposal_role").on(table.proposalId, table.role)]
);

export const refinerBatches = pgTable("refiner_batches", {
  id: uuid("id").defaultRandom().primaryKey(),
  jewellerId: text("jeweller_id")
    .notNull()
    .references(() => users.id),
  totalDustUg: bigint("total_dust_ug", { mode: "number" }).notNull(),
  recoveredFineGoldUg: bigint("recovered_fine_gold_ug", {
    mode: "number",
  }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const refinerAllocations = pgTable("refiner_allocations", {
  id: uuid("id").defaultRandom().primaryKey(),
  batchId: uuid("batch_id")
    .notNull()
    .references(() => refinerBatches.id),
  orderId: uuid("order_id")
    .notNull()
    .references(() => jobOrders.id),
  eligibleScrapFineUg: bigint("eligible_scrap_fine_ug", {
    mode: "number",
  }).notNull(),
  allocatedFineGoldUg: bigint("allocated_fine_gold_ug", {
    mode: "number",
  }).notNull(),
  sourceScrapEntryId: uuid("source_scrap_entry_id").references(
    () => ledgerEntries.id
  ),
  creditedLedgerEntryId: uuid("credited_ledger_entry_id").references(
    () => ledgerEntries.id
  ),
});
