# Karigar Khata — Technical Architecture Specification

> **Purpose of this Document:** This file defines the exact tech stack, repository layout, security/RLS + immutability SQL, API contracts, environment variables, and deployment setup for **Karigar Khata**. Coding agents should scaffold files strictly following this structure.

---

## 1. Tech Stack Summary

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router, TypeScript) | Full-stack web app, SSR pages, and backend API routes (`proxy.ts` on Next.js 16+, `middleware.ts` on Next.js 15) |
| **Styling** | Tailwind CSS + Lucide Icons | Mobile-first responsive UI |
| **Database** | Supabase PostgreSQL | Primary relational database (8-table append-only architecture + immutability triggers) |
| **ORM** | Drizzle ORM (`postgres` driver) | Type-safe schema using `bigint({ mode: "number" })` for clean JSON serialization (`push` for solo setup, `generate` + `migrate` for team merges) |
| **Financial Math** | `src/lib/gold-math.ts` (`BigInt`) | Pure TypeScript `BigInt` microgram arithmetic + string formatting (zero floating-point drift) |
| **Realtime** | `@supabase/supabase-js` (Client only) | Authenticated WebSocket `postgres_changes` with Clerk JWT + Supabase RLS |
| **Auth** | Clerk (`@clerk/nextjs`) | Authentication + `await auth.protect()` per route + `publicMetadata.role` |
| **Media Storage** | Cloudinary (`cloudinary` SDK) | Permanent storage for scale photos and voice audio clips |
| **Speech AI** | Sarvam AI REST API | `saaras:v4` (STT, 22 Indian languages + codemix, <=30s) & `bulbul` (TTS) |
| **Scale OCR** | Multimodal Vision LLM API | Extracts numeric gram value from weighing-scale photos |
| **Agent Layer** | Lyzr Agent Studio (REST API) | Generates narratives, risk fallbacks, and localized drafts from backend-computed metrics |
| **Offline Storage** | IndexedDB (`idb-keyval`) | Stores offline draft payloads + raw image/audio blobs with `idempotency_key` |
| **Hosting** | Vercel | Zero-config deployment for Next.js App Router |

---

## 2. Security & Auth Architecture (Clerk + Drizzle + Supabase RLS)

Because **Drizzle ORM** connects directly to PostgreSQL over `DATABASE_URL` (bypassing RLS), while **Supabase Realtime** runs in the browser using Clerk's JWT (enforcing RLS), security is enforced at **two explicit layers**:

1. **Server Layer (Clerk `auth.protect()` + Drizzle Ownership Checks):**
   * On Next.js 16+, keep `clerkMiddleware()` in `src/proxy.ts` (or `src/middleware.ts` on Next.js 15) to attach session context, and call `await auth.protect()` directly inside every protected page, Route Handler, and Server Action.
   * Query `users` to verify `role` (`JEWELLER` vs `KARIGAR`) and explicitly assert `order.jewellerId === userId || order.karigarId === userId` before reading or mutating any record.
2. **Browser Realtime Layer (Clerk Third-Party Auth + Supabase RLS):**
   * Activate the native **Clerk ↔ Supabase** third-party auth integration in both dashboards.
   * Initialize the browser Supabase client by passing Clerk's `session.getToken()` via the `accessToken` callback.
   * Enable RLS `SELECT` policies on `ledger_entries`, `ledger_entry_confirmations`, `agent_proposals`, and `proposal_responses` checking `auth.jwt()->>'sub'` against the parent `job_orders.jeweller_id` or `job_orders.karigar_id`.

---

## 3. Repository Folder Structure

```text
karigar-khata/
├── docs/
│   ├── system_design.md
│   ├── architecture.md
│   └── frontend_design.md
├── drizzle.config.ts
├── src/
│   ├── proxy.ts                          # (or middleware.ts on Next.js 15) Clerk session attachment
│   ├── db/
│   │   ├── index.ts                      # Drizzle client (Supabase Transaction Pooler, prepare: false)
│   │   ├── schema.ts                     # All 8 tables + enums + unique constraints (bigint mode: number)
│   │   ├── triggers_and_rls.sql          # Postgres immutability triggers + Realtime + RLS policies
│   │   └── seed.ts                       # Demo seed (1 Jeweller, 1 Karigar, 3 realistic orders)
│   ├── lib/
│   │   ├── auth.ts                       # getCurrentUserWithRole() + assertOrderAccess()
│   │   ├── gold-math.ts                  # Pure TS BigInt microgram BIS fine-gold, scrap allocation & formatters
│   │   ├── supabase-client.ts            # Authenticated browser Supabase client (uses Clerk getToken)
│   │   ├── cloudinary.ts                 # Upload helper (image + video/audio)
│   │   ├── sarvam.ts                     # Sarvam STT (saaras:v4) & TTS (bulbul) wrappers
│   │   ├── scale-ocr.ts                  # Vision LLM prompt & JSON parser
│   │   ├── lyzr.ts                       # Reusable Lyzr Agent REST client + Zod validators
│   │   └── offline-queue.ts              # IndexedDB (idb-keyval) queue + Cloudinary-first sync worker
│   ├── hooks/
│   │   ├── useRealtimeLedger.ts          # Subscribes to ledger_entries, confirmations, proposals
│   │   └── useVoiceRecorder.ts           # MediaRecorder API wrapper (max 30s webm/wav)
│   ├── components/
│   │   ├── shared/                       # TopNav, LangToggle, OfflineBanner, WeightDisplay
│   │   ├── ledger/                       # LedgerTimeline, EntryCard, ScalePhotoViewer, AudioPlayer
│   │   ├── voice/                        # VoiceMicButton, ReadbackBar, DiscrepancyAlert
│   │   ├── modals/                       # KarigarConfirmModal, ContestReasonModal
│   │   ├── agents/                       # SettlementCard, DeadlineAlertCard, ScrapCreditCard
│   │   └── passport/                     # WorkPassportCard, PaymentClock, ExportPdfButton
│   └── app/
│       ├── layout.tsx                    # ClerkProvider + Fonts + OfflineBanner
│       ├── page.tsx                      # Landing / Role redirect
│       ├── onboarding/page.tsx           # Role & language selector (syncs Clerk -> users table)
│       ├── jeweller/
│       │   ├── page.tsx                  # Shop Overview + Deadline Guardian alerts
│       │   ├── issue/page.tsx            # Voice + Scale Photo gold issue flow
│       │   ├── orders/[id]/page.tsx      # Order detail, append-only ledger, proposals
│       │   └── refiner/page.tsx          # Log scrap/dust batches -> Scrap-to-Refiner agent
│       ├── karigar/
│       │   ├── page.tsx                  # Artisan active orders + live confirmation modal
│       │   ├── orders/[id]/page.tsx      # Artisan view of ledger + Approve/Contest controls
│       │   └── passport/page.tsx         # Portable Work Passport + Payment Clock + Print/PDF
│       └── api/
│           ├── users/sync/route.ts
│           ├── upload/route.ts
│           ├── voice/parse/route.ts
│           ├── voice/readback/route.ts
│           ├── scale-ocr/route.ts
│           ├── orders/route.ts
│           ├── ledger/entry/route.ts
│           ├── ledger/confirm/route.ts
│           ├── proposals/respond/route.ts
│           └── agents/
│               ├── settlement/route.ts
│               ├── deadline/route.ts
│               └── scrap/route.ts
```

---

## 4. API Route Contracts

All routes MUST call `await auth.protect()`, verify order ownership, and return `{ data, error }`.

### 4.1 Media & Voice Routes
* **`POST /api/upload`**
  * Input: `multipart/form-data` with `file` and `folder` (`"scales" | "voice"`).
  * Cloudinary uses `resource_type: "video"` for `.webm`/`.mp3` audio and `"image"` for scale photos.
  * Output: `{ url: string, publicId: string }`
* **`POST /api/voice/parse`**
  * Input: `multipart/form-data` with `audio` blob (`<= 30s`).
  * Calls Sarvam `POST https://api.sarvam.ai/speech-to-text` (`model: "saaras:v4"`, `mode: "codemix"`, `language_code: "unknown"`), then extracts structured draft JSON.
  * Output: `{ transcript, detectedLang, extracted: { grossWeightGrams, nonGoldWeightGrams, purityFinenessPpt, karigarName, dueDate, weddingDate } }`
* **`POST /api/voice/readback`**
  * Input: `{ text: string, languageCode: "bn-IN" | "hi-IN" | "en-IN" }`
  * Output: `{ audioBase64: string, mimeType: "audio/wav" }`
* **`POST /api/scale-ocr`**
  * Input: `{ imageUrl: string }`
  * Output: `{ detectedGrams: number | null, detectedUg: number | null, confidence: "high" | "medium" | "low" }`

### 4.2 Ledger & Confirmation Routes
* **`POST /api/ledger/entry`** (Role: `JEWELLER`)
  * Input: `{ idempotencyKey, orderId, entryType, grossWeightUg, nonGoldWeightUg, purityFinenessPpt, correctsEntryId?, adjustmentDirection?, correctionReason?, scalePhotoUrl, scaleOcrUg, voiceAudioUrl, voiceTranscript, includeFallbackOtp? }`
  * Behavior:
    1. Checks `idempotencyKey` — if already exists, returns existing entry without duplicating.
    2. Validates `correctsEntryId`, `adjustmentDirection`, and `correctionReason` if `entryType === "CORRECTION"`.
    3. Computes `netGoldUg` and `fineGoldUg` via `BigInt` helpers in `src/lib/gold-math.ts`.
    4. If `includeFallbackOtp === true`, generates a 4-digit OTP and 5-minute expiry **before** `INSERT`.
    5. Inserts immutable row into `ledger_entries` + inserts Jeweller's `CONFIRMED` row into `ledger_entry_confirmations` inside a single DB transaction.
  * Output: `{ entryId, fineGoldUg, fallbackOtp? }`

* **`POST /api/ledger/confirm`** (Role: `KARIGAR`)
  * Input: `{ entryId, decision: "CONFIRMED" | "FLAGGED_INCORRECT", method: "AUTHENTICATED_DEVICE" | "FALLBACK_OTP", otp?, flagReason? }`
  * Behavior:
    1. Verifies Karigar owns the parent `job_order`. If `FALLBACK_OTP`, checks `otp` matches and `fallbackOtpExpiresAt > NOW()`.
    2. Inserts immutable row into `ledger_entry_confirmations`.
    3. If `decision === "CONFIRMED"` and `entryType` is `RETURN_FINISHED` or `RETURN_SCRAP`, automatically triggers deterministic settlement calculation + Lyzr Settlement Proposal Agent.
  * Output: `{ confirmationId, decision, confirmedAt }`

* **`POST /api/proposals/respond`** (Role: `JEWELLER` or `KARIGAR`)
  * Input: `{ proposalId, action: "APPROVE" | "CONTEST", contestReason? }`
  * Behavior:
    1. Inserts immutable row into `proposal_responses`.
    2. If `CONTEST`: updates `job_orders.status = 'CONTESTED'`.
    3. If `APPROVE`: checks if both `JEWELLER` and `KARIGAR` have `APPROVE` rows for this `proposalId`. If both approved:
       * `SETTLEMENT`: sets `job_orders.status = 'SETTLED'` and `paymentClockStartedAt = NOW()`.
       * `SCRAP`: inserts confirmed `REFINER_CREDIT` entry into `ledger_entries` + both confirmation rows, and updates `refiner_allocations.credited_ledger_entry_id`.

### 4.3 Deterministic + Lyzr Agent Routes
* **`POST /api/agents/settlement`** — Runs `BigInt` reconciliation in `gold-math.ts` -> passes exact metrics to Lyzr Settlement Agent -> saves `computed_metrics` + `ai_narrative` to `agent_proposals`.
* **`POST /api/agents/deadline`** — Computes exact hours to `due_date` / `wedding_date` -> passes at-risk orders to Lyzr Deadline Guardian -> saves alerts to `agent_proposals`.
* **`POST /api/agents/scrap`** — Computes proportional `refiner_allocations` (`BigInt` largest-remainder method) in `gold-math.ts` -> passes allocations to Lyzr Scrap-to-Refiner Agent -> saves explanation proposals to `agent_proposals`.

---

## 5. Supabase Immutability Triggers, Realtime & RLS SQL (`src/db/triggers_and_rls.sql`)

Run once in the Supabase SQL Editor after pushing/migrating the Drizzle schema:

```sql
-- 1. Database-enforced immutability trigger on append-only tables
create or replace function prevent_ledger_mutation()
returns trigger as $$
begin
  raise exception 'Table % is strictly append-only. UPDATE and DELETE are prohibited.', TG_TABLE_NAME;
end;
$$ language plpgsql;

create trigger trg_immutable_ledger_entries
  before update or delete on ledger_entries
  for each row execute function prevent_ledger_mutation();

create trigger trg_immutable_ledger_confirmations
  before update or delete on ledger_entry_confirmations
  for each row execute function prevent_ledger_mutation();

create trigger trg_immutable_proposal_responses
  before update or delete on proposal_responses
  for each row execute function prevent_ledger_mutation();

-- 2. Enable Realtime replication
alter publication supabase_realtime add table ledger_entries;
alter publication supabase_realtime add table ledger_entry_confirmations;
alter publication supabase_realtime add table agent_proposals;
alter publication supabase_realtime add table proposal_responses;

-- 3. Enable RLS so browser Realtime only broadcasts authorized order events
alter table ledger_entries enable row level security;
alter table ledger_entry_confirmations enable row level security;
alter table agent_proposals enable row level security;
alter table proposal_responses enable row level security;

create policy "Users can view ledger entries for their own orders"
on ledger_entries for select
using (
  exists (
    select 1 from job_orders
    where job_orders.id = ledger_entries.order_id
      and (
        job_orders.jeweller_id = (select auth.jwt()->>'sub')
        or job_orders.karigar_id = (select auth.jwt()->>'sub')
      )
  )
);
-- Repeat equivalent SELECT policies for ledger_entry_confirmations, agent_proposals, and proposal_responses.
```

---

## 6. Environment Variables (`.env.local`)

```env
# Clerk
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=

# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
DATABASE_URL=

# Cloudinary
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=

# Sarvam AI
SARVAM_API_KEY=

# Vision LLM (for Scale Photo OCR)
GEMINI_API_KEY=

# Lyzr Agent Studio
LYZR_API_KEY=
LYZR_SETTLEMENT_AGENT_ID=
LYZR_DEADLINE_AGENT_ID=
LYZR_SCRAP_AGENT_ID=

# App Config
NEXT_PUBLIC_DISCREPANCY_TOLERANCE_GRAMS=0.05
```