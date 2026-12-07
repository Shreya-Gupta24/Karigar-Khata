# Karigar Khata — 3-Person / 3-Agent Concurrent Build Plan

> **Source Specifications:**
> - [system_design_specification.md](file:///d:/Subhraneel/GAVS/Karigar-Khata/essentials/system_design_specification.md) — Domain rules, 6 hard invariants, 8-table schema, `BigInt` fine-gold math, and core workflows.
> - [technical_architecture_specification.md](file:///d:/Subhraneel/GAVS/Karigar-Khata/essentials/technical_architecture_specification.md) — Tech stack, Clerk + Drizzle + Supabase RLS, repository layout, API contracts, SQL triggers, and env vars.
> - [frontend_ui_design_specification.md](file:///d:/Subhraneel/GAVS/Karigar-Khata/essentials/frontend_ui_design_specification.md) — Design tokens, typography, navigation, 5 screen blueprints, and i18n strategy.

---

## 1. Core Strategy for Zero-Conflict Concurrent Work

To let **3 developers** contribute equally and concurrently without merge conflicts:
1. **Lock shared foundations first (Phase 0):** Initialize the repo, install all npm dependencies, push the 8-table Drizzle schema + Supabase triggers/RLS, implement `src/lib/gold-math.ts`, and freeze TypeScript prop/service contracts in `src/types/contracts.ts` **before** splitting into parallel branches.
2. **Strict disjoint file ownership:** Every file in `src/` has **one** owner. No two developers edit the same file during parallel sprints.
3. **Split shared touchpoints by namespace:** Instead of all 3 editing `src/lib/i18n.ts`, each developer owns a dedicated dictionary module (`src/lib/i18n/common.ts`, `src/lib/i18n/voice.ts`, `src/lib/i18n/karigar.ts`) that `src/lib/i18n.ts` re-exports.
4. **Stub cross-track dependencies in Phase 0:** Any component or service called across tracks (e.g., `OfflineBanner`, `AudioPlayer`, `DeadlineAlertCard`, `SettlementCard`, `triggerSettlementProposal`) gets a typed stub in Phase 0 so every track compiles and runs independently from Day 1.

---

## 2. AI Agent Rules of Engagement (Mandatory for All 3 Agents)

Because 3 AI coding agents will build Tracks A, B, and C concurrently on separate branches, every agent MUST obey these rules:
1. **Strict File Allowlist:** ONLY create or modify files listed under your assigned Track in Section 5. **NEVER** edit files owned by another track.
2. **Read-Only Shared Core (Do NOT Edit in Phase 1):** `package.json`, `package-lock.json`, `src/db/schema.ts`, `src/db/index.ts`, `src/db/triggers_and_rls.sql`, `src/lib/gold-math.ts`, `src/lib/auth.ts`, `src/types/contracts.ts`, and `src/lib/i18n.ts` are frozen after Phase 0.
3. **Standard API Envelope:** Every route in `src/app/api/**` MUST return `ApiResponse<T>` (`{ data: T, error: null }` on success, `{ data: null, error: string }` on failure) with appropriate HTTP status codes, and MUST call `await auth.protect()` + order ownership verification.
4. **No Unapproved Dependencies:** Do not install new npm packages on feature branches; use only what was installed in Phase 0.
5. **Preserve Stubs Until Replaced:** Only replace a Phase 0 stub if that file is in your Track's ownership list.

---

## 3. Hard Invariants (All 3 Agents Must Enforce)

1. **Append-Only Ledger:** Never `UPDATE` or `DELETE` `ledger_entries`, `ledger_entry_confirmations`, or `proposal_responses` (enforced by PostgreSQL `BEFORE UPDATE OR DELETE` triggers). Fixes use `entry_type = 'CORRECTION'`.
2. **Deterministic `BigInt` Microgram Math Only:** All weight, purity (`purity_fineness_ppt`), wastage (`agreed_wastage_bps`), and refiner split math runs in `src/lib/gold-math.ts` using `BigInt`. LLMs never do arithmetic.
3. **Mandatory Readback Before Save:** Voice STT only pre-fills drafts; TTS readback + parsed weight preview must occur before submission.
4. **Two-Party Confirmation:** Entries stay `PENDING` until `ledger_entry_confirmations` has `CONFIRMED` from both `JEWELLER` and `KARIGAR`.
5. **Agents Are Advisors Only:** Lyzr agents write only to `agent_proposals`. State transitions (`SETTLED`, `REFINER_CREDIT`) happen only after both parties `APPROVE` in `proposal_responses`.
6. **Strict Role & Ownership Checks:** Every protected page, Server Action, and API route calls `await auth.protect()` and verifies `order.jewellerId === userId || order.karigarId === userId`.

---

## 4. Phase 0: Shared Foundation & Contract Freeze (Do Together First)

**Goal:** Establish a compiling, database-connected skeleton on `main` so Phases 1–2 have zero setup or schema conflicts. (1 driver/agent sets this up on `main` first; ~1.5–2 hours).

### Checklist
- [ ] **Repo & Packages:** Scaffold Next.js (App Router, TypeScript, Tailwind CSS) and install all packages up front so `package.json` and lockfile are frozen:
  - `@clerk/nextjs`, `drizzle-orm`, `postgres`, `drizzle-kit`, `@supabase/supabase-js`
  - `cloudinary`, `idb-keyval`, `lucide-react`, `zod`, `@google/genai` (for Scale OCR Vision)
- [ ] **External Dashboards & `.env.local`:**
  - Configure Clerk + Supabase Third-Party Auth integration.
  - Create `.env.example` (committed) and share `.env.local` values securely among the 3 devs (Clerk, Supabase `DATABASE_URL` Transaction Pooler, Cloudinary, Sarvam, Gemini, Lyzr).
- [ ] **Database Layer (`src/db/`):**
  - `src/db/index.ts` — Drizzle client (`prepare: false` for Supabase Transaction Pooler).
  - `src/db/schema.ts` — All 8 tables (`users`, `job_orders`, `ledger_entries`, `ledger_entry_confirmations`, `agent_proposals`, `proposal_responses`, `refiner_batches`, `refiner_allocations`) using `bigint("...", { mode: "number" })`, enums, and unique constraints.
  - `src/db/triggers_and_rls.sql` — Immutability triggers, Realtime publication (`ledger_entries`, `ledger_entry_confirmations`, `agent_proposals`, `proposal_responses`), and RLS `SELECT` policies. **Note for SQL:** `ledger_entry_confirmations` joins through `ledger_entries.id = entry_id` -> `job_orders`, and `proposal_responses` joins through `agent_proposals.id = proposal_id` -> `job_orders` (they do not have `order_id` directly). Run `drizzle-kit push` + execute SQL in Supabase SQL Editor.
- [ ] **Shared Core Libraries:**
  - `src/lib/gold-math.ts` — Complete `BigInt` microgram math (`computeNetGoldUg`, `computeFineGoldUg`, `formatMicrogramsToGrams`, `gramsStringToMicrograms`, `computeSettlementMetrics`, `computeRefinerAllocations`) + unit tests.
  - `src/lib/auth.ts` — `getCurrentUserWithRole()` and `assertOrderAccess(orderId, userId)`.
  - `src/types/contracts.ts` — Frozen TypeScript interfaces (`ApiResponse<T>`, `LedgerEntryDTO`, `ProposalDTO`, `DeadlineAlertCardProps`, `SettlementCardProps`, `ScrapCreditCardProps`, `ContestReasonModalProps`, `KarigarConfirmModalProps`, `AudioPlayerProps`).
  - `src/lib/i18n.ts` + empty namespace files (`src/lib/i18n/common.ts`, `src/lib/i18n/voice.ts`, `src/lib/i18n/karigar.ts`) re-exported by `src/lib/i18n.ts`.
- [ ] **Cross-Track Stubs (so all routes/pages compile immediately):**
  - `src/components/shared/OfflineBanner.tsx` (stub)
  - `src/components/ledger/AudioPlayer.tsx` (stub)
  - `src/components/agents/DeadlineAlertCard.tsx`, `SettlementCard.tsx`, `ScrapCreditCard.tsx` (stubs)
  - `src/components/modals/ContestReasonModal.tsx`, `KarigarConfirmModal.tsx` (stubs)
  - `src/lib/lyzr.ts` exporting stubbed `triggerSettlementProposal(orderId: string): Promise<void>`

---

## 5. Team Ownership Matrix (3 Equal, Disjoint Tracks)

| Track | Developer | Domain Focus | Primary Pages & APIs |
| :--- | :--- | :--- | :--- |
| **Track A** | **Dev A** | Auth, Core Ledger, Realtime & Jeweller Operations | `proxy.ts`, `/onboarding`, `/jeweller`, `/jeweller/orders/[id]`, `/api/users/sync`, `/api/orders`, `/api/ledger/entry`, `/api/ledger/confirm`, `useRealtimeLedger`, `LedgerTimeline` |
| **Track B** | **Dev B** | Voice AI, Scale OCR, Offline Queue & Issue Wizard | `/jeweller/issue`, `/api/upload`, `/api/voice/parse`, `/api/voice/readback`, `/api/scale-ocr`, `cloudinary.ts`, `sarvam.ts`, `scale-ocr.ts`, `offline-queue.ts`, `OfflineBanner`, `VoiceMicButton` |
| **Track C** | **Dev C** | Lyzr AI Agents, Refiner Flow & Karigar Experience | `/jeweller/refiner`, `/karigar`, `/karigar/orders/[id]`, `/karigar/passport`, `/api/agents/*`, `/api/proposals/respond`, `lyzr.ts`, `KarigarConfirmModal`, `WorkPassportCard`, `PaymentClock` |

### Exact File Ownership (Zero Overlap)

#### Track A — Core Ledger, Auth, Realtime & Jeweller Ops (`feat/track-a-ledger`)
- **Middleware & App Shell:** `src/proxy.ts` (or `src/middleware.ts`), `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/onboarding/page.tsx`
- **Database Seed:** `src/db/seed.ts` (1 Jeweller, 1 Karigar, 3 realistic orders)
- **Realtime:** `src/lib/supabase-client.ts`, `src/hooks/useRealtimeLedger.ts`
- **API Routes:** `src/app/api/users/sync/route.ts`, `src/app/api/orders/route.ts`, `src/app/api/ledger/entry/route.ts`, `src/app/api/ledger/confirm/route.ts`
- **Shared Components:** `src/components/shared/TopNav.tsx`, `src/components/shared/LangToggle.tsx`, `src/components/shared/WeightDisplay.tsx`, `src/components/shared/StatusBadge.tsx`
- **Ledger Components:** `src/components/ledger/LedgerTimeline.tsx`, `src/components/ledger/EntryCard.tsx`, `src/components/ledger/ScalePhotoViewer.tsx`
- **Pages:** `src/app/jeweller/page.tsx`, `src/app/jeweller/orders/[id]/page.tsx`
- **i18n:** `src/lib/i18n/common.ts`

#### Track B — Voice, Scale OCR, Offline Queue & Issue Wizard (`feat/track-b-voice-ocr`)
- **Service Libs:** `src/lib/cloudinary.ts`, `src/lib/sarvam.ts`, `src/lib/scale-ocr.ts`, `src/lib/offline-queue.ts`
- **Hooks:** `src/hooks/useVoiceRecorder.ts`
- **API Routes:** `src/app/api/upload/route.ts`, `src/app/api/voice/parse/route.ts`, `src/app/api/voice/readback/route.ts`, `src/app/api/scale-ocr/route.ts`
- **Components:** `src/components/shared/OfflineBanner.tsx`, `src/components/voice/VoiceMicButton.tsx`, `src/components/voice/ReadbackBar.tsx`, `src/components/voice/DiscrepancyAlert.tsx`, `src/components/ledger/AudioPlayer.tsx`
- **Pages:** `src/app/jeweller/issue/page.tsx` (3-step Voice + Scale Photo wizard + offline IndexedDB queue)
- **i18n:** `src/lib/i18n/voice.ts`

#### Track C — Lyzr Agents, Refiner Flow & Karigar Experience (`feat/track-c-agents-karigar`)
- **Service Libs:** `src/lib/lyzr.ts` (REST client, Zod output validators, `triggerSettlementProposal` helper)
- **API Routes:** `src/app/api/agents/settlement/route.ts`, `src/app/api/agents/deadline/route.ts`, `src/app/api/agents/scrap/route.ts`, `src/app/api/proposals/respond/route.ts`
- **Agent & Modal Components:** `src/components/agents/SettlementCard.tsx`, `src/components/agents/DeadlineAlertCard.tsx`, `src/components/agents/ScrapCreditCard.tsx`, `src/components/modals/KarigarConfirmModal.tsx`, `src/components/modals/ContestReasonModal.tsx`
- **Passport Components:** `src/components/passport/WorkPassportCard.tsx`, `src/components/passport/PaymentClock.tsx`, `src/components/passport/ExportPdfButton.tsx`
- **Pages:** `src/app/jeweller/refiner/page.tsx`, `src/app/karigar/page.tsx`, `src/app/karigar/orders/[id]/page.tsx`, `src/app/karigar/passport/page.tsx` (including `@media print` styles)
- **i18n:** `src/lib/i18n/karigar.ts`

---

## 6. Phased Execution Plan

### Phase 1: Independent Vertical Slices (Parallel Sprint 1)
All 3 developers branch off `main` after Phase 0 and build their tracks independently using the frozen contracts in `src/types/contracts.ts`.

- **Dev A:**
  1. Set up Clerk middleware (`proxy.ts`), `/onboarding` role/language sync (`/api/users/sync`), and `src/db/seed.ts`.
  2. Implement `/api/orders`, `/api/ledger/entry` (idempotency key, `BigInt` math, optional 5-min fallback OTP at `INSERT`, atomic transaction for entry + Jeweller confirmation), and `/api/ledger/confirm` (authenticated device + fallback OTP verification).
  3. Build `TopNav`, `LangToggle`, `WeightDisplay`, `StatusBadge`, `useRealtimeLedger`, `LedgerTimeline`, `EntryCard`, and `/jeweller` + `/jeweller/orders/[id]`.
- **Dev B:**
  1. Implement `cloudinary.ts` (`resource_type: "video"` for audio, `"image"` for photos) and `/api/upload`.
  2. Implement `sarvam.ts` (`saaras:v4` codemix STT + `bulbul` TTS) and `/api/voice/parse` + `/api/voice/readback`.
  3. Implement `scale-ocr.ts` (Vision LLM -> numeric grams/ug + confidence) and `/api/scale-ocr`.
  4. Build `useVoiceRecorder` (30s cap), `VoiceMicButton`, `ReadbackBar`, `DiscrepancyAlert`, `AudioPlayer`, `offline-queue.ts` (IndexedDB via `idb-keyval`), `OfflineBanner`, and the 3-step `/jeweller/issue` wizard.
- **Dev C:**
  1. Implement `lyzr.ts` with Zod-validated structured responses for Settlement, Deadline Guardian, and Scrap-to-Refiner agents.
  2. Implement `/api/agents/settlement`, `/api/agents/deadline`, `/api/agents/scrap` (calling `gold-math.ts` first, passing read-only metrics to Lyzr, writing to `agent_proposals`), and `/api/proposals/respond` (dual-approval state transitions for `SETTLED` + `payment_clock_started_at` and `REFINER_CREDIT`).
  3. Build `SettlementCard`, `DeadlineAlertCard`, `ScrapCreditCard`, `KarigarConfirmModal`, `ContestReasonModal`, and `/jeweller/refiner`.
  4. Build mobile-first `/karigar` (with bottom nav + live confirmation modal), `/karigar/orders/[id]`, and `/karigar/passport` (`WorkPassportCard`, `PaymentClock`, `ExportPdfButton` + `@media print`).

### Phase 2: Integration & Cross-Track Wiring (Merge + Sprint 2)
1. **Merge Order to `main`:**
   - Merge **Track A** first (core layout, auth, ledger APIs, timeline).
   - Merge **Track B** second (replaces `OfflineBanner` and `AudioPlayer` stubs; `/jeweller/issue` now posts to real `/api/ledger/entry`).
   - Merge **Track C** third (replaces agent card & modal stubs; `/api/ledger/confirm` now invokes real `triggerSettlementProposal`).
2. **Cross-Track Wiring Verification:**
   - `/jeweller/issue` (Dev B) -> `/api/ledger/entry` (Dev A) -> Supabase Realtime -> `KarigarConfirmModal` (Dev C) on `/karigar`.
   - Karigar confirms `RETURN_FINISHED` (Dev A `/api/ledger/confirm`) -> `triggerSettlementProposal` (Dev C) -> `SettlementCard` renders on both `/jeweller/orders/[id]` and `/karigar/orders/[id]`.
   - `/jeweller` (Dev A) displays `DeadlineAlertCard` (Dev C) with working "Run Deadline Guardian" and "Copy Customer WhatsApp Draft".

### Phase 3: End-to-End Verification & Polish
1. **Immutability & Security Check:** Verify `UPDATE`/`DELETE` on `ledger_entries`, `ledger_entry_confirmations`, and `proposal_responses` fail at the PostgreSQL level; verify `auth.protect()` and ownership checks reject cross-user requests.
2. **Two-Session Live Handshake Test:** Jeweller on desktop + Karigar on mobile/incognito: Voice + Scale Photo issue -> discrepancy check -> TTS readback -> Karigar live modal confirm -> `RETURN_FINISHED` -> Settlement Proposal -> dual `APPROVE` -> `SETTLED` + Payment Clock starts on `/karigar/passport`.
3. **Offline Queue Test:** Toggle browser offline on `/jeweller/issue`, submit entry with photo + audio, reconnect, and verify Cloudinary-first upload + single `idempotency_key` persistence.
4. **Refiner Batch Test:** Log scrap batch on `/jeweller/refiner`, verify `BigInt` largest-remainder allocation sums to exact recovered fine gold, and approve `REFINER_CREDIT`.

---

## 7. Git & Collaboration Rules (To Prevent Conflicts)

1. **One Branch Per Track:** `feat/track-a-ledger`, `feat/track-b-voice-ocr`, `feat/track-c-agents-karigar`. Rebase or merge from `main` after each milestone.
2. **Never Edit Outside Your File List:** If you need a change in another track's file or in `src/types/contracts.ts` / `src/db/schema.ts`, coordinate a quick PR to `main` first so all 3 pull it cleanly.
3. **Schema & Package Lock:** Do not modify `package.json` or `src/db/schema.ts` on feature branches without syncing with the team; if a DB change is required after Phase 0, generate a Drizzle migration (`npx drizzle-kit generate`) rather than ad-hoc `push`.
4. **Daily 10-Min Sync:** Confirm API/component contract alignment before merging to `main`.

---

## 8. Copy-Paste Starter Prompts for Each AI Agent

### Agent A (Track A — Core Ledger, Auth, Realtime & Jeweller Ops)
> Read `essentials/system_design_specification.md`, `essentials/technical_architecture_specification.md`, `essentials/frontend_ui_design_specification.md`, and `essentials/BUILD_PLAN.md`.
> You are assigned **Track A** on branch `feat/track-a-ledger`.
> Strictly obey Section 2 (AI Agent Rules of Engagement) and Section 3 (Hard Invariants). ONLY create or edit files listed under **Track A** in Section 5. Do NOT modify `package.json`, `src/db/schema.ts`, `src/lib/gold-math.ts`, `src/types/contracts.ts`, or any Track B/C file. Import cross-track components/helpers via their frozen Phase 0 stubs and `src/types/contracts.ts`. Implement all Track A deliverables and verify TypeScript compilation (`npx tsc --noEmit`).

### Agent B (Track B — Voice, Scale OCR, Offline Queue & Issue Wizard)
> Read `essentials/system_design_specification.md`, `essentials/technical_architecture_specification.md`, `essentials/frontend_ui_design_specification.md`, and `essentials/BUILD_PLAN.md`.
> You are assigned **Track B** on branch `feat/track-b-voice-ocr`.
> Strictly obey Section 2 (AI Agent Rules of Engagement) and Section 3 (Hard Invariants). ONLY create or edit files listed under **Track B** in Section 5. Do NOT modify `package.json`, `src/db/schema.ts`, `src/lib/gold-math.ts`, `src/types/contracts.ts`, or any Track A/C file. Ensure `/jeweller/issue` posts to `POST /api/ledger/entry` matching `src/types/contracts.ts`, enforces TTS readback before submit, and queues offline blobs in IndexedDB (`idb-keyval`) with Cloudinary-first sync. Verify TypeScript compilation (`npx tsc --noEmit`).

### Agent C (Track C — Lyzr Agents, Refiner Flow & Karigar Experience)
> Read `essentials/system_design_specification.md`, `essentials/technical_architecture_specification.md`, `essentials/frontend_ui_design_specification.md`, and `essentials/BUILD_PLAN.md`.
> You are assigned **Track C** on branch `feat/track-c-agents-karigar`.
> Strictly obey Section 2 (AI Agent Rules of Engagement) and Section 3 (Hard Invariants). ONLY create or edit files listed under **Track C** in Section 5. Do NOT modify `package.json`, `src/db/schema.ts`, `src/lib/gold-math.ts`, `src/types/contracts.ts`, or any Track A/B file. Ensure all Lyzr agents only read `gold-math.ts` outputs and write to `agent_proposals`, and that `KarigarConfirmModal` + `/karigar` views follow the mobile-first 48px+ tap target rules. Verify TypeScript compilation (`npx tsc --noEmit`).
