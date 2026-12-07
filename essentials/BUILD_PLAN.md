# Karigar Khata — 3-Person / 3-Agent Concurrent Build Plan

> **Source Specifications:**
> - [system_design_specification.md](file:///d:/Subhraneel/GAVS/Karigar-Khata/essentials/system_design_specification.md) — Domain rules, 6 hard invariants, 8-table schema, `BigInt` fine-gold math, and core workflows.
> - [technical_architecture_specification.md](file:///d:/Subhraneel/GAVS/Karigar-Khata/essentials/technical_architecture_specification.md) — Tech stack, Clerk + Supabase RLS, API contracts, SQL triggers, and env vars. *(Note: Backend API routes are implemented in Python FastAPI under `backend/` instead of Next.js Route Handlers.)*
> - [frontend_ui_design_specification.md](file:///d:/Subhraneel/GAVS/Karigar-Khata/essentials/frontend_ui_design_specification.md) — Design tokens, typography, navigation, 5 screen blueprints, and i18n strategy.

---

## 1. Repository Layout & Teammate Setup

```text
Karigar-Khata/
├── essentials/                  # Design specs & this build plan
├── frontend/                    # Next.js 16 (App Router, TS, Tailwind, Clerk, Supabase Realtime)
│   └── Setup: cd frontend && npm install
└── backend/                     # Python 3.12 + uv (FastAPI, psycopg, Lyzr, Sarvam, Gemini, Cloudinary)
    └── Setup: cd backend && uv sync   (add libs with: uv add <pkg>)
```

### Zero-Conflict Strategy
1. **Lock shared foundations first (Phase 0):** Freeze `frontend/package.json`, `backend/pyproject.toml` + `backend/uv.lock`, `backend/main.py`, DB schema + triggers/RLS, `gold-math` (`ts` & `py`), `frontend/src/types/contracts.ts`, and cross-track stubs **before** splitting into parallel branches.
2. **Strict disjoint file ownership:** Every file in `frontend/` and `backend/` has **one** owner. No two agents edit the same file during parallel sprints.
3. **Split shared touchpoints by namespace:** `frontend/src/lib/i18n.ts` re-exports per-track modules (`common.ts`, `voice.ts`, `karigar.ts`). `backend/main.py` pre-mounts stubbed FastAPI routers in Phase 0 so no track edits `main.py` in Phase 1.

---

## 2. AI Agent Rules of Engagement (Mandatory for All 3 Agents)

Because 3 AI coding agents will build Tracks A, B, and C concurrently on separate branches, every agent MUST obey these rules:
1. **Strict File Allowlist:** ONLY create or modify files listed under your assigned Track in Section 5. **NEVER** edit files owned by another track.
2. **Read-Only Shared Core (Do NOT Edit in Phase 1):**
   - `frontend/package.json`, `frontend/package-lock.json`, `frontend/tsconfig.json`
   - `backend/pyproject.toml`, `backend/uv.lock`, `backend/main.py`
   - `frontend/src/db/*`, `frontend/src/lib/gold-math.ts`, `backend/app/gold_math.py`, `frontend/src/types/contracts.ts`, `frontend/src/lib/i18n.ts`
3. **Standard API Envelope & Auth:** Every FastAPI endpoint in `backend/app/routers/**` MUST return `{ "data": <payload>, "error": null }` on success or `{ "data": null, "error": "<message>" }` on failure, verify the Clerk Bearer JWT, and assert `job_orders` ownership (`jeweller_id == user_id` or `karigar_id == user_id`).
4. **No Unapproved Dependencies:** Do not run `npm install` or `uv add` on feature branches without syncing with the team on `main`.
5. **Preserve Stubs Until Replaced:** Only replace a Phase 0 stub if that file is in your Track's ownership list.

---

## 3. Hard Invariants (All 3 Agents Must Enforce)

1. **Append-Only Ledger:** Never `UPDATE` or `DELETE` `ledger_entries`, `ledger_entry_confirmations`, or `proposal_responses` (enforced by PostgreSQL `BEFORE UPDATE OR DELETE` triggers). Fixes use `entry_type = 'CORRECTION'`.
2. **Deterministic Integer-Microgram Math Only:** All weight, purity (`purity_fineness_ppt`), wastage (`agreed_wastage_bps`), and refiner split math runs in `frontend/src/lib/gold-math.ts` (`BigInt`) and `backend/app/gold_math.py` (Python `int`). LLMs never do arithmetic.
3. **Mandatory Readback Before Save:** Voice STT only pre-fills drafts; TTS readback + parsed weight preview must occur before submission.
4. **Two-Party Confirmation:** Entries stay `PENDING` until `ledger_entry_confirmations` has `CONFIRMED` from both `JEWELLER` and `KARIGAR`.
5. **Agents Are Advisors Only:** Lyzr agents write only to `agent_proposals`. State transitions (`SETTLED`, `REFINER_CREDIT`) happen only after both parties `APPROVE` in `proposal_responses`.
6. **Strict Role & Ownership Checks:** Every FastAPI route verifies the Clerk JWT and checks `order.jeweller_id == user_id or order.karigar_id == user_id`.

---

## 4. Phase 0: Shared Foundation & Contract Freeze (Done Before Branching)

### Checklist
- [x] **Frontend (`frontend/`):** Next.js 16 + Tailwind + TypeScript + packages (`@clerk/nextjs`, `@supabase/supabase-js`, `idb-keyval`, `lucide-react`, `zod`, etc.) installed and verified (`npx tsc --noEmit`).
- [x] **Backend (`backend/`):** Python 3.12 + `uv` initialized with `fastapi[standard]`, `psycopg[binary]`, `python-dotenv`, `httpx`, `cloudinary`, `google-genai`, `pyjwt[crypto]`, and `uv.lock` generated.
- [x] **Deterministic Gold Math:** `frontend/src/lib/gold-math.ts` (`BigInt`) + `backend/app/gold_math.py` (`int`) implemented and unit-tested.
- [x] **Contracts & Stubs:** `frontend/src/types/contracts.ts`, `frontend/src/lib/i18n/*`, and frontend component/service stubs created.
- [ ] **Router Stubs & Shared Auth/DB Helpers (Final Phase 0 prep before pushing `main`):**
  - `backend/app/routers/{ledger_orders,media_voice,agents_proposals}.py` stubbed and mounted in `backend/main.py`.
  - `backend/app/db.py` (`psycopg` connection pool / helper) and `backend/app/auth.py` (Clerk JWKS JWT verification dependency).
  - `frontend/src/lib/api-client.ts` (fetch wrapper attaching Clerk `getToken()` to `NEXT_PUBLIC_API_BASE_URL`).
- [ ] **External Dashboards & Live DB Provisioning (Run Once):**
  - Enable **Clerk ↔ Supabase** Third-Party Auth in both dashboards.
  - Fill `frontend/.env.local` and `backend/.env` (from `.env.example` files) and share privately with teammates.
  - Push the 8-table schema (`cd frontend; npx drizzle-kit push`) and run `frontend/src/db/triggers_and_rls.sql` in the **Supabase SQL Editor**.

---

## 5. Team Ownership Matrix (3 Equal, Disjoint Tracks)

| Track | Owner | Domain Focus | Branch |
| :--- | :--- | :--- | :--- |
| **Track A** | **Teammate 1** | Auth, Core Ledger, Realtime & Jeweller Ops | `feat/track-a-ledger` |
| **Track B** | **Teammate 2** | Voice AI, Scale OCR, Offline Queue & Issue Wizard | `feat/track-b-voice-ocr` |
| **Track C** | **You** | Lyzr AI Agents, Refiner Flow & Karigar Experience | `feat/track-c-agents-karigar` |

### Exact File Ownership (Zero Overlap)

#### Track A — Core Ledger, Auth, Realtime & Jeweller Ops (`feat/track-a-ledger`)

> **IMMEDIATE PRIORITY (Do First Before Writing Any Track A Code):**
> Before building Track A features, guide Teammate A step-by-step to provision the shared live database & auth so all 3 teammates can connect:
> 1. **Clerk Setup:** Create/open the Clerk app -> copy `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `CLERK_JWKS_URL` (from API Keys -> Advanced), and `CLERK_ISSUER` into `frontend/.env.local` and `backend/.env`.
> 2. **Supabase Setup:** Create/open the Supabase project -> enable **Clerk ↔ Supabase Third-Party Auth** in both dashboards -> copy `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `DATABASE_URL` (Transaction Pooler) into `frontend/.env.local` and `backend/.env`.
> 3. **Push 8-Table Schema:** Run `cd frontend && npx drizzle-kit push` and verify all 8 tables appear in Supabase.
> 4. **Apply Immutability Triggers, Realtime & RLS:** Open **Supabase SQL Editor**, paste and execute `frontend/src/db/triggers_and_rls.sql`, and verify that `UPDATE`/`DELETE` on `ledger_entries` raises the append-only exception.
> 5. **Share Keys:** Instruct Teammate A to securely share the `frontend/.env.local` and `backend/.env` values with Teammate B and Teammate C, then begin Track A coding below.

- **Backend (`backend/`):**
  - `backend/app/routers/ledger_orders.py` (`/api/users/sync`, `/api/orders`, `/api/ledger/entry`, `/api/ledger/confirm`)
  - `backend/db/seed.py` (1 Jeweller, 1 Karigar, 3 realistic orders)
- **Frontend (`frontend/`):**
  - `frontend/src/proxy.ts` (Clerk middleware), `frontend/src/app/layout.tsx`, `frontend/src/app/page.tsx`, `frontend/src/app/onboarding/page.tsx`
  - `frontend/src/lib/supabase-client.ts`, `frontend/src/hooks/useRealtimeLedger.ts`
  - `frontend/src/components/shared/{TopNav,LangToggle,WeightDisplay,StatusBadge}.tsx`
  - `frontend/src/components/ledger/{LedgerTimeline,EntryCard,ScalePhotoViewer}.tsx`
  - `frontend/src/app/jeweller/page.tsx`, `frontend/src/app/jeweller/orders/[id]/page.tsx`
  - `frontend/src/lib/i18n/common.ts`

#### Track B — Voice, Scale OCR, Offline Queue & Issue Wizard (`feat/track-b-voice-ocr`)
- **Backend (`backend/`):**
  - `backend/app/services/cloudinary_svc.py`, `backend/app/services/sarvam_svc.py`, `backend/app/services/scale_ocr_svc.py`
  - `backend/app/routers/media_voice.py` (`POST /api/upload`, `POST /api/voice/parse`, `POST /api/voice/readback`, `POST /api/scale-ocr`)
- **Frontend (`frontend/`):**
  - `frontend/src/lib/offline-queue.ts`, `frontend/src/hooks/useVoiceRecorder.ts`
  - `frontend/src/components/shared/OfflineBanner.tsx`
  - `frontend/src/components/voice/{VoiceMicButton,ReadbackBar,DiscrepancyAlert}.tsx`
  - `frontend/src/components/ledger/AudioPlayer.tsx`
  - `frontend/src/app/jeweller/issue/page.tsx` (3-step Voice + Scale Photo wizard + offline IndexedDB queue)
  - `frontend/src/lib/i18n/voice.ts`

#### Track C — Lyzr Agents, Refiner Flow & Karigar Experience (`feat/track-c-agents-karigar`)
- **Backend (`backend/`):**
  - `backend/app/services/lyzr_svc.py` (Lyzr Agent Studio REST client, Pydantic output validation, `trigger_settlement_proposal(order_id)`)
  - `backend/app/routers/agents_proposals.py` (`POST /api/agents/settlement`, `POST /api/agents/deadline`, `POST /api/agents/scrap`, `POST /api/proposals/respond`)
- **Frontend (`frontend/`):**
  - `frontend/src/components/agents/{SettlementCard,DeadlineAlertCard,ScrapCreditCard}.tsx`
  - `frontend/src/components/modals/{KarigarConfirmModal,ContestReasonModal}.tsx`
  - `frontend/src/components/passport/{WorkPassportCard,PaymentClock,ExportPdfButton}.tsx`
  - `frontend/src/app/jeweller/refiner/page.tsx`
  - `frontend/src/app/karigar/page.tsx`, `frontend/src/app/karigar/orders/[id]/page.tsx`, `frontend/src/app/karigar/passport/page.tsx`
  - `frontend/src/lib/i18n/karigar.ts`

---

## 6. Phased Execution Plan

### Phase 1: Independent Vertical Slices (Parallel Sprint 1)
All 3 developers branch off `main` after Phase 0 and build their tracks independently.
- **Track A:** Clerk `proxy.ts`, `/onboarding`, `POST /api/orders`, `POST /api/ledger/entry` (idempotency + optional 5-min fallback OTP at `INSERT`), `POST /api/ledger/confirm`, `useRealtimeLedger`, `LedgerTimeline`, `/jeweller`, `/jeweller/orders/[id]`.
- **Track B:** Cloudinary upload (`resource_type="video"` for audio), Sarvam `saaras:v4` STT + `bulbul` TTS, Gemini Vision Scale OCR, `offline-queue.ts` (IndexedDB `idb-keyval`), `OfflineBanner`, and the 3-step `/jeweller/issue` wizard.
- **Track C:** `lyzr_svc.py` + `/api/agents/{settlement,deadline,scrap}` (deterministic `gold_math.py` first -> read-only metrics to Lyzr -> save to `agent_proposals`), `/api/proposals/respond` (dual-approval state transitions), `SettlementCard`, `DeadlineAlertCard`, `ScrapCreditCard`, `KarigarConfirmModal`, `/jeweller/refiner`, and `/karigar` + `/karigar/passport`.

### Phase 2: Integration & Cross-Track Wiring
1. **Merge Order to `main`:** `feat/track-a-ledger` -> `feat/track-b-voice-ocr` -> `feat/track-c-agents-karigar`.
2. **Cross-Track Verification:**
   - `/jeweller/issue` (Track B) -> `POST /api/ledger/entry` (Track A) -> Supabase Realtime -> `KarigarConfirmModal` (Track C) on `/karigar`.
   - Karigar confirms `RETURN_FINISHED` (Track A) -> `trigger_settlement_proposal` (Track C) -> `SettlementCard` on both `/jeweller/orders/[id]` and `/karigar/orders/[id]`.
   - `/jeweller` (Track A) renders `DeadlineAlertCard` (Track C).

### Phase 3: End-to-End Verification & Polish
1. **Immutability & Security Check:** Verify `UPDATE`/`DELETE` fail on append-only tables; verify Clerk JWT + ownership checks reject unauthorized users.
2. **Two-Session Live Handshake Test:** Jeweller on desktop + Karigar on mobile/incognito: Voice + Scale Photo issue -> discrepancy check -> TTS readback -> Karigar confirm -> `RETURN_FINISHED` -> Settlement Proposal -> dual `APPROVE` -> `SETTLED` + Payment Clock.
3. **Offline Queue Test:** Submit `/jeweller/issue` offline, reconnect, verify Cloudinary-first upload + single `idempotency_key` persistence.
4. **Refiner Batch Test:** Log scrap batch on `/jeweller/refiner`, verify `gold_math.py` largest-remainder sum equals recovered fine gold, and approve `REFINER_CREDIT`.

---

## 7. Copy-Paste Starter Prompts for Each AI Agent

### Agent A (`feat/track-a-ledger`)
> Read `essentials/system_design_specification.md`, `essentials/technical_architecture_specification.md`, `essentials/frontend_ui_design_specification.md`, and `essentials/BUILD_PLAN.md`.
> You are assigned **Track A** on branch `feat/track-a-ledger`.
> **IMMEDIATE PRIORITY:** Before writing any Track A application code, walk the user step-by-step through the **IMMEDIATE PRIORITY** checklist in Section 5 (Clerk + Supabase Third-Party Auth setup, filling `frontend/.env.local` & `backend/.env`, running `cd frontend && npx drizzle-kit push`, executing `frontend/src/db/triggers_and_rls.sql` in Supabase SQL Editor, and sharing the env keys with the team).
> Once the live DB & auth foundation is verified, strictly obey Section 2 (AI Agent Rules of Engagement) and Section 3 (Hard Invariants). ONLY create or edit files listed under **Track A** in Section 5. Implement backend routes in `backend/app/routers/ledger_orders.py` (FastAPI) and frontend UI in `frontend/src/`. Do NOT modify `package.json`, `pyproject.toml`, `backend/main.py`, `gold-math`, `contracts.ts`, or any Track B/C file. Verify with `cd frontend && npx tsc --noEmit` and `cd backend && uv run python -m py_compile app/routers/ledger_orders.py`.

### Agent B (`feat/track-b-voice-ocr`)
> Read `essentials/system_design_specification.md`, `essentials/technical_architecture_specification.md`, `essentials/frontend_ui_design_specification.md`, and `essentials/BUILD_PLAN.md`.
> You are assigned **Track B** on branch `feat/track-b-voice-ocr`.
> Strictly obey Section 2 (AI Agent Rules of Engagement) and Section 3 (Hard Invariants). ONLY create or edit files listed under **Track B** in Section 5. Implement media/voice/OCR endpoints in `backend/app/routers/media_voice.py` (FastAPI) and frontend wizard/offline queue in `frontend/src/`. Do NOT modify `package.json`, `pyproject.toml`, `backend/main.py`, `gold-math`, `contracts.ts`, or any Track A/C file. Verify with `cd frontend && npx tsc --noEmit` and `cd backend && uv run python -m py_compile app/routers/media_voice.py`.

### Agent C (`feat/track-c-agents-karigar`)
> Read `essentials/system_design_specification.md`, `essentials/technical_architecture_specification.md`, `essentials/frontend_ui_design_specification.md`, and `essentials/BUILD_PLAN.md`.
> You are assigned **Track C** on branch `feat/track-c-agents-karigar`.
> Strictly obey Section 2 (AI Agent Rules of Engagement) and Section 3 (Hard Invariants). ONLY create or edit files listed under **Track C** in Section 5. Implement Lyzr agents & proposal endpoints in `backend/app/routers/agents_proposals.py` (FastAPI) and Karigar/Refiner UI in `frontend/src/`. Do NOT modify `package.json`, `pyproject.toml`, `backend/main.py`, `gold-math`, `contracts.ts`, or any Track A/B file. Verify with `cd frontend && npx tsc --noEmit` and `cd backend && uv run python -m py_compile app/routers/agents_proposals.py`.
