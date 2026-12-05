# Karigar Khata — System Design Specification

> **Purpose of this Document:** This file defines the domain rules, invariants, 8-table database schema, fine-gold reconciliation math, state machines, and end-to-end workflows for **Karigar Khata** (Tech4Bharat GAVS 2026 — Track 2.2: Agentic AI). Any AI coding agent or developer working on this codebase MUST treat the invariants in Section 2 as hard constraints.

---

## 1. Product Overview

**Karigar Khata** is a voice-first, two-party digital ledger for India's handmade gold job-work ecosystem. It replaces paper notebooks and verbal wastage agreements with:
1. A shared, **database-enforced append-only, fine-gold ledger** with independent two-party confirmation records.
2. **Voice-first data entry & readback** in Indian languages (Bengali, Hindi, English, and code-mixed speech) paired with digital weighing-scale photo verification.
3. **Deterministic financial reconciliation** paired with **three Lyzr AI Agents** (Settlement Proposal, Deadline Guardian, Scrap-to-Refiner) that explain discrepancies, warn on wedding-date risks, and draft localized communications—while never performing financial arithmetic or posting final entries alone.
4. A **Karigar Work Passport** and **Late-Payment Clock** owned freely by the artisan.

---

## 2. Hard System Invariants (DO NOT VIOLATE)

Coding agents must enforce these six rules across all API routes, database queries, and UI actions:

1. **Database-Enforced Append-Only Ledger:** NEVER execute `UPDATE` or `DELETE` on `ledger_entries`, `ledger_entry_confirmations`, or `proposal_responses`. Immutability is enforced both in application code and by a PostgreSQL `BEFORE UPDATE OR DELETE` trigger. Mistakes are resolved strictly by inserting a new `CORRECTION` row in `ledger_entries`.
2. **Deterministic `BigInt` Integer-Microgram Math Only:** LLMs (Lyzr agents) MUST NEVER compute gold weights, wastage limits, fine-gold equivalents, deadline countdowns, or refiner credit splits. All financial arithmetic MUST run in deterministic TypeScript (`src/lib/gold-math.ts`) using **JavaScript `BigInt` for all intermediate microgram calculations** (`1 g = 1,000,000` micrograms) and **BIS fineness in parts per thousand** (`purity_fineness_ppt`), converting to formatted 4-decimal gram strings only for display. Pass computed results to Lyzr agents strictly as read-only inputs.
3. **Mandatory Readback Before Save:** Speech-to-text output MUST NEVER be committed straight to the database. It only pre-fills a draft form. The system must play back an audio readback (TTS) and display the parsed weight before submission.
4. **Two-Party Confirmation:** A `ledger_entries` row is `PENDING` until `ledger_entry_confirmations` contains `CONFIRMED` records from **both** the `JEWELLER` and the `KARIGAR`.
5. **Agents Are Advisors Only:** The three Lyzr agents write exclusively to `agent_proposals`. State transitions (`SETTLED`, `REFINER_CREDIT`) occur only after `proposal_responses` contains `APPROVE` records from **both** parties.
6. **Strict Role & Ownership Enforcement:** Because Drizzle ORM connects directly to PostgreSQL and bypasses RLS, every server-side API route, page, and Server Action MUST call `await auth.protect()` and explicitly verify that the authenticated Clerk `userId` and `role` own (`jeweller_id` or `karigar_id`) the target `job_order`.

---

## 3. Database Schema (8 Tables — PostgreSQL + Drizzle ORM)

### Entity Relationships
```text
users (1) ──< (N) job_orders (1) ──< (N) ledger_entries [IMMUTABLE] ──< (N) ledger_entry_confirmations [IMMUTABLE]
                             (1) ──< (N) agent_proposals [AI STAGING] ──< (N) proposal_responses [IMMUTABLE]
                             (1) ──< (N) refiner_allocations >── (1) refiner_batches
```

### Purity & Weight Precision Standard
* **Purity Standard (BIS IS 1417 Fineness in Parts Per Thousand):** Stored as integer `purity_fineness_ppt`: `916` (22K), `750` (18K), `585` (14K), `995` or `999` (24K). Never mix karat fractions (`22/24`) with rounded decimals (`0.9167`).
* **Weight Precision & `BigInt` Policy:**
  * Stored in PostgreSQL as `bigint` micrograms (mapped via Drizzle `bigint("...", { mode: "number" })` so API responses and Server Components serialize cleanly via `JSON.stringify`).
  * Inside `src/lib/gold-math.ts`, all inputs are cast to `BigInt` for intermediate multiplications, divisions, and remainder calculations (preventing `Number.MAX_SAFE_INTEGER` overflow during scrap allocation), then converted back to `number` for DB writes or formatted directly via `BigInt` division/padding into 4-decimal gram strings (`"25.0400"`) for display.

### Table Definitions

#### 3.1 `users`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `text` | `PRIMARY KEY` | Clerk User ID (`user_...`) |
| `name` | `text` | `NOT NULL` | Display name |
| `phone` | `text` | `NOT NULL` | Indian mobile number |
| `role` | `enum` | `NOT NULL` | `'JEWELLER' \| 'KARIGAR'` |
| `preferred_lang` | `text` | `DEFAULT 'bn-IN'` | `'bn-IN' \| 'hi-IN' \| 'en-IN'` |
| `created_at` | `timestamp` | `DEFAULT NOW()` | |

#### 3.2 `job_orders`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `defaultRandom()` |
| `jeweller_id` | `text` | `FK -> users.id` | Creator |
| `karigar_id` | `text` | `FK -> users.id` | Assigned artisan |
| `item_description` | `text` | `NOT NULL` | e.g., "22K Bridal Choker" |
| `purity_label` | `text` | `NOT NULL` | `'22K916' \| '18K750' \| '14K585' \| '24K999'` |
| `purity_fineness_ppt` | `integer` | `NOT NULL` | `916 \| 750 \| 585 \| 995 \| 999` |
| `agreed_wastage_bps` | `integer` | `NOT NULL` | Basis points (`450` = `4.50%`) for exact integer math |
| `due_date` | `timestamp` | `NOT NULL` | Karigar return deadline |
| `wedding_date` | `timestamp` | `NULLABLE` | End-customer wedding date |
| `status` | `enum` | `DEFAULT 'OPEN'` | `'OPEN' \| 'PENDING_SETTLEMENT' \| 'CONTESTED' \| 'SETTLED'` |
| `payment_clock_started_at` | `timestamp` | `NULLABLE` | Set when order transitions to `SETTLED` |
| `created_at` | `timestamp` | `DEFAULT NOW()` | |

#### 3.3 `ledger_entries` (Strictly Immutable + Realtime Enabled)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `defaultRandom()` |
| `idempotency_key` | `text` | `UNIQUE, NOT NULL` | Prevents duplicate entries on double-tap or offline retry |
| `order_id` | `uuid` | `FK -> job_orders.id` | |
| `created_by_user_id` | `text` | `FK -> users.id` | |
| `entry_type` | `enum` | `NOT NULL` | `'ISSUE' \| 'RETURN_FINISHED' \| 'RETURN_SCRAP' \| 'REFINER_CREDIT' \| 'CORRECTION'` |
| `gross_weight_ug` | `bigint` | `NOT NULL` | Total weight on scale in micrograms (e.g., `24000000` = `24.0000 g`) |
| `non_gold_weight_ug` | `bigint` | `DEFAULT 0` | Stones, meenakari, lac, enamel in micrograms (e.g., `500000` = `0.5000 g`) |
| `net_gold_ug` | `bigint` | `NOT NULL` | `gross_weight_ug - non_gold_weight_ug` (`23500000`) |
| `purity_fineness_ppt` | `integer` | `NOT NULL` | BIS fineness (e.g., `916` for 22K, `999` for refiner credit) |
| `fine_gold_ug` | `bigint` | `NOT NULL` | Computed via `BigInt` (`(net * ppt + 500n) / 1000n`) -> `21526000` (`21.5260 g`) |
| `corrects_entry_id` | `uuid` | `FK -> ledger_entries.id, NULLABLE` | Required when `entry_type = 'CORRECTION'` |
| `adjustment_direction` | `enum` | `NULLABLE` | `'ADD' \| 'SUBTRACT'` — required when `entry_type = 'CORRECTION'` |
| `correction_reason` | `text` | `NULLABLE` | Required when `entry_type = 'CORRECTION'` |
| `scale_photo_url` | `text` | `NULLABLE` | Cloudinary URL |
| `scale_ocr_ug` | `bigint` | `NULLABLE` | Vision LLM extracted reading in micrograms |
| `voice_audio_url` | `text` | `NULLABLE` | Cloudinary URL |
| `voice_transcript` | `text` | `NULLABLE` | Sarvam STT output |
| `fallback_otp` | `text` | `NULLABLE` | Generated **only at INSERT time** if Jeweller toggles feature-phone fallback |
| `fallback_otp_expires_at` | `timestamp` | `NULLABLE` | 5-minute expiry set at INSERT time (never mutated after insert) |
| `created_at` | `timestamp` | `DEFAULT NOW()` | |

#### 3.4 `ledger_entry_confirmations` (Strictly Immutable + Realtime Enabled)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `defaultRandom()` |
| `entry_id` | `uuid` | `FK -> ledger_entries.id` | |
| `user_id` | `text` | `FK -> users.id` | |
| `role` | `enum` | `NOT NULL` | `'JEWELLER' \| 'KARIGAR'` |
| `decision` | `enum` | `NOT NULL` | `'CONFIRMED' \| 'FLAGGED_INCORRECT'` |
| `method` | `enum` | `NOT NULL` | `'AUTHENTICATED_DEVICE' \| 'FALLBACK_OTP'` |
| `flag_reason` | `text` | `NULLABLE` | Populated if `FLAGGED_INCORRECT` |
| `confirmed_at` | `timestamp` | `DEFAULT NOW()` | |
| *Unique Constraint* | | `(entry_id, role)` | One confirmation record per party per entry |

#### 3.5 `agent_proposals` (Realtime Enabled)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `defaultRandom()` |
| `order_id` | `uuid` | `FK -> job_orders.id` | |
| `agent_type` | `enum` | `NOT NULL` | `'SETTLEMENT' \| 'DEADLINE' \| 'SCRAP'` |
| `computed_metrics` | `jsonb` | `NOT NULL` | Deterministic backend math snapshot (micrograms + formatted gram strings) |
| `ai_narrative` | `jsonb` | `NOT NULL` | Lyzr explanation, recommendations, localized drafts |
| `created_at` | `timestamp` | `DEFAULT NOW()` | |

#### 3.6 `proposal_responses` (Strictly Immutable + Realtime Enabled)
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `defaultRandom()` |
| `proposal_id` | `uuid` | `FK -> agent_proposals.id` | |
| `user_id` | `text` | `FK -> users.id` | |
| `role` | `enum` | `NOT NULL` | `'JEWELLER' \| 'KARIGAR'` |
| `action` | `enum` | `NOT NULL` | `'APPROVE' \| 'CONTEST'` |
| `contest_reason` | `text` | `NULLABLE` | Populated if `CONTEST` |
| `responded_at` | `timestamp` | `DEFAULT NOW()` | |
| *Unique Constraint* | | `(proposal_id, role)` | One response per party per proposal |

#### 3.7 `refiner_batches`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `defaultRandom()` |
| `jeweller_id` | `text` | `FK -> users.id` | |
| `total_dust_ug` | `bigint` | `NOT NULL` | Raw filings/dust sent in micrograms |
| `recovered_fine_gold_ug` | `bigint` | `NOT NULL` | Pure fine gold returned by refiner in micrograms |
| `created_at` | `timestamp` | `DEFAULT NOW()` | |

#### 3.8 `refiner_allocations`
| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | `PRIMARY KEY` | `defaultRandom()` |
| `batch_id` | `uuid` | `FK -> refiner_batches.id` | |
| `order_id` | `uuid` | `FK -> job_orders.id` | |
| `eligible_scrap_fine_ug` | `bigint` | `NOT NULL` | Allocation basis: this order's fine-gold scrap contribution |
| `allocated_fine_gold_ug` | `bigint` | `NOT NULL` | Deterministic proportional share (largest remainder adjusted) |
| `source_scrap_entry_id` | `uuid` | `FK -> ledger_entries.id, NULLABLE` | Links to scrap sent so it is never double-counted |
| `credited_ledger_entry_id` | `uuid` | `FK -> ledger_entries.id, NULLABLE` | Populated once both parties approve |

---

## 4. Fine-Gold Reconciliation & Scrap Allocation Math (Deterministic `BigInt`)

All reconciliation runs on **Fine Gold Equivalent** in integer micrograms using JavaScript `BigInt` and BIS fineness (`purity_fineness_ppt`):

$$W_{\text{net\_ug}} = W_{\text{gross\_ug}} - W_{\text{non\_gold\_ug}}$$

$$W_{\text{fine\_ug}} = \left\lfloor \frac{W_{\text{net\_ug}} \times \text{purity\_fineness\_ppt} + 500}{1000} \right\rfloor$$

*Worked Example (22K916):* $24.0000\text{ g}$ gross jewellery with $0.5000\text{ g}$ gemstones $\implies W_{\text{net}} = 23.5000\text{ g}$ (`23500000n`) $\implies W_{\text{fine}} = (23500000\text{n} \times 916\text{n} + 500\text{n}) / 1000\text{n} = 21526000\text{n}$ (`21.5260 g` fine gold).

### Handling `CORRECTION` Entries
Every confirmed `CORRECTION` entry references `corrects_entry_id`. In `gold-math.ts`, its `fine_gold_ug` is added (`+`) if `adjustment_direction === 'ADD'` or subtracted (`-`) if `adjustment_direction === 'SUBTRACT'` from the same bucket (`ISSUE`, `RETURN_FINISHED`, or `RETURN_SCRAP`) as its parent `corrects_entry_id`.

### Preventing Scrap Double-Counting & Proportional Refiner Allocation
* `RETURN_SCRAP` is credited directly **only if** it is **not** referenced by any `refiner_allocations.source_scrap_entry_id`.
* When a `refiner_batch` recovers $R_{\mu\text{g}}$ of fine gold across $n$ linked orders with eligible fine-gold scrap contributions $S_1, S_2, \dots, S_n$ (where $S_{\text{total}} = \sum_{i=1}^n S_i$), compute strictly in `BigInt`:
  1. Numerator $N_i = R_{\mu\text{g}} \times S_i$, floor share $F_i = N_i / S_{\text{total}}$, and exact integer remainder $r_i = N_i \bmod S_{\text{total}}$.
  2. Leftover micrograms $L = R_{\mu\text{g}} - \sum_{i=1}^n F_i$.
  3. **Largest Remainder Method:** Sort orders descending by $r_i$ (tie-break deterministically by `order_id` ascending) and add $+1\text{n}$ microgram to the top $L$ orders. This guarantees $\sum \text{allocated\_fine\_gold\_ug} \equiv R_{\mu\text{g}}$ to the exact microgram with zero floating-point error.

### Settlement Formula
Let $F_{\text{issued}}$ be confirmed `ISSUE` (net of its `CORRECTION`s), $F_{\text{returned}}$ be confirmed `RETURN_FINISHED` + unrefined `RETURN_SCRAP` (net of `CORRECTION`s), $F_{\text{refiner}}$ be confirmed `REFINER_CREDIT`, and $b$ be `agreed_wastage_bps`:

$$F_{\text{allowed}} = \left\lfloor \frac{F_{\text{issued}} \times b + 5000}{10000} \right\rfloor$$

$$F_{\text{loss}} = F_{\text{issued}} - \left(F_{\text{returned}} + F_{\text{refiner}}\right)$$

* **Within Wastage ($F_{\text{loss}} \le F_{\text{allowed}}$):** Backend flags `WITHIN_WASTAGE`; Settlement Agent drafts a clear **Close-Out Summary** in the user's language.
* **Exceeds Wastage ($F_{\text{loss}} > F_{\text{allowed}}$):** Backend computes exact excess gap $\Delta = F_{\text{loss}} - F_{\text{allowed}}$; Settlement Agent drafts an **Itemised Gap Note**.

---

## 5. Agent Responsibility Boundaries

| Agent | Deterministic Backend Code (`gold-math.ts`) Computes | Lyzr AI Agent Generates |
| :--- | :--- | :--- |
| **Settlement Proposal** | Exact `fine_gold_ug`, `F_allowed`, `F_loss`, excess gap $\Delta$, estimated ₹ value | Plain-language explanation of the breakdown, discrepancy causes, and fair resolution options in EN/HI/BN |
| **Deadline Guardian** | Exact hours remaining to `due_date` and `wedding_date`, risk tier (`HIGH` / `MEDIUM` / `LOW`) | Operational fallback suggestions and a polite, localized customer WhatsApp draft |
| **Scrap-to-Refiner** | Exact `allocated_fine_gold_ug` per order using `BigInt` largest-remainder proportional allocation | Transparent explanation of how the refiner recovery reduces each karigar's wastage gap + anomaly flags |

---

## 6. Core End-to-End Workflows

### Workflow 1: Voice + Scale Photo Gold Issue
1. Jeweller records audio (<30s) and captures/uploads a scale photo.
2. Frontend calls `POST /api/upload` (Cloudinary), `POST /api/voice/parse` (Sarvam `saaras:v4`), and `POST /api/scale-ocr` (Vision LLM).
3. If $|W_{\text{voice}} - W_{\text{ocr}}| > \text{DISCREPANCY\_TOLERANCE\_GRAMS}$ (default `0.05 g`), UI displays a discrepancy warning.
4. Frontend plays Sarvam TTS readback (`POST /api/voice/readback`).
5. Optional: If the Karigar does not have a smartphone, the Jeweller toggles **"Generate 5-min Fallback OTP"** *before* clicking submit so the OTP is written atomically at `INSERT` time.
6. Jeweller submits (`POST /api/ledger/entry` with client-generated `idempotency_key`): server inserts immutable `ledger_entries` row AND inserts the Jeweller's `CONFIRMED` row into `ledger_entry_confirmations`.
7. Supabase Realtime pushes the authorized event to the Karigar's authenticated device -> Karigar sees `25.0400 g · 22K916` (`22.9366 g fine`) + scale photo + audio readback -> taps **Confirm Weight** or **Report Wrong Weight** (`POST /api/ledger/confirm`) -> server inserts the Karigar's row into `ledger_entry_confirmations`.

### Workflow 2: Offline Queue & Reconnect Sequence (IndexedDB)
1. When `navigator.onLine === false`, the frontend stores the form draft, raw image/audio `Blob`s, and a pre-generated `idempotency_key` in IndexedDB (`idb-keyval`).
2. When internet connectivity is restored (`window` `online` event), the sync worker executes strictly in this order for each queued item:
   1. Upload queued image/audio `Blob`s to `POST /api/upload` -> receive permanent Cloudinary URLs.
   2. Submit `POST /api/ledger/entry` with the Cloudinary URLs and the original `idempotency_key`.
   3. Verify a `200 OK` / `201 Created` database response.
   4. Remove the completed item from IndexedDB only after confirmed persistence.