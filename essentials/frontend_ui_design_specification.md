# Karigar Khata — Frontend & UI Design Specification

> **Purpose of this Document:** This file specifies the visual design language, design tokens, screen layouts, component contracts, and UX rules for **Karigar Khata**. Coding agents should use this to build clean, high-trust, mobile-first React + Tailwind components without generic boilerplate.

---

## 1. Design Philosophy & Personas

The UI serves two distinct real-world environments unified by trust and clarity:

1. **The Jeweller (Shop Counter — Tablet / Desktop / Mobile):** Needs speed, multi-order visibility, wedding-deadline risk alerts, and instant voice-to-ledger entry.
2. **The Karigar (Workshop Bench — Budget Android Smartphone, bright/dusty lighting):** Needs large tap targets (min `48px`), zero jargon, big high-contrast weight numbers in their native language (Bengali / Hindi / English), audio readback on every entry, and a proud, shareable **Work Passport**.

### Core Visual Principles
* **High-Contrast Ledger Aesthetic:** Crisp warm-ivory paper surfaces with **22K Gold** accents—looks like a modern fintech ledger, never cluttered or cartoonish.
* **Numbers First (Formatted via `BigInt`):** Weights in grams (`25.0400 g`), BIS fineness (`22K916`), and fine-gold equivalents (`22.9366 g fine`) are always rendered in **tabular monospace numerals** (`font-mono tabular-nums`) using the `BigInt`-based `formatMicrogramsToGrams()` helper in `src/lib/gold-math.ts`—never raw JavaScript floating-point division in UI components.
* **Status Is Unmistakable:** Every ledger entry clearly shows its independent two-party confirmation state:
  * `Awaiting Karigar Confirmation` (Amber)
  * `Both Confirmed ✓` (Emerald)
  * `Flagged Incorrect / Contested` (Rose)
  * `AI Proposal — Needs Both Approvals` (Indigo/Gold border)

---

## 2. Design Tokens (Tailwind CSS)

| Token | Hex / Tailwind Class | Usage |
| :--- | :--- | :--- |
| **Canvas Background** | `#FAF9F6` (`bg-[#FAF9F6]`) | Warm off-white paper/ledger background |
| **Card Surface** | `#FFFFFF` (`bg-white border-stone-200`) | Order cards, ledger entries, modals |
| **Primary Ink** | `#1C1917` (`text-stone-900`) | Primary headings, gram weights |
| **Secondary Ink** | `#57534E` (`text-stone-600`) | Metadata, timestamps, fine-gold sublabels |
| **Brand Gold** | `#B45309` / `#D97706` (`amber-700` / `amber-600`) | Primary buttons, 22K916 badges, active borders |
| **Verified / Settled** | `#047857` (`emerald-700` on `emerald-50`) | Dual-confirmed entries, within-wastage settlements |
| **Pending / Warning** | `#B45309` (`amber-700` on `amber-50`) | Pending confirmation, weight mismatch, wedding risk |
| **Contested / Urgent** | `#BE123C` (`rose-700` on `rose-50`) | Exceeded wastage gap, <48h wedding alert, contested |
| **Agent Accent** | `#3730A3` (`indigo-800` on `indigo-50`) | Lyzr AI proposal cards & badges |

### Typography
* **UI Font:** `Plus Jakarta Sans` or `Inter` (with fallback to `Noto Sans Bengali` / `Noto Sans Devanagari`).
* **Weights & Currency:** `JetBrains Mono` (`tabular-nums`) for all 4-decimal gram weights, fine-gold equivalents, wastage percentages, and ₹ values.

---

## 3. Navigation & Global Chrome

### Top Bar (`src/components/shared/TopNav.tsx`)
* **Left:** Brand mark (`Karigar Khata`) + Role badge (`Shop View` or `Karigar View`).
* **Right:**
  * **Language Toggle:** `EN | हिं | বাং` (switches UI labels + sets default Sarvam TTS readback language).
  * **Connection Indicator:** Green dot (`Live Sync`) or Amber banner (`Offline — X items queued in IndexedDB`).
  * Clerk `<UserButton />`.
* *Stage Demo Note:* Do **not** build a bypass/one-tap demo hack into production auth. Present the live demo using two genuine authenticated sessions (Jeweller on laptop + Karigar on phone or Incognito window) so judges witness real Clerk + Supabase Realtime two-party confirmation.

### Mobile Bottom Nav (Karigar View)
Fixed bottom bar with 3 large (`min-h-[56px]`) icon + label tabs:
1. **My Ledger** (`/karigar`)
2. **Proposals** (badge count of pending AI settlements)
3. **Work Passport** (`/karigar/passport`)

---

## 4. Key Screen Blueprints

### Screen 1: Jeweller Dashboard (`/jeweller`)
* **Top KPI Strip (3 cards):**
  1. *Fine Gold Out With Karigars* (Total fine-gold equivalent in grams, tabular mono)
  2. *Pending Confirmations* (Count of entries awaiting Karigar confirmation)
  3. *Wedding Risks* (Count of flagged orders + **"Run Deadline Guardian"** button)
* **Deadline Guardian Alert Banner (Conditional):** Appears at the top if any order has a `DEADLINE` proposal. Shows exact backend-computed countdown, AI fallback suggestion, and a **"Copy Customer WhatsApp Draft"** button.
* **Primary CTA:** Prominent gold button **`+ Issue Gold by Voice`** -> routes to `/jeweller/issue`.
* **Active Orders List:** Filterable by `OPEN`, `PENDING_SETTLEMENT`, `CONTESTED`, `SETTLED`.

### Screen 2: Voice + Scale Photo Issue / Return Flow (`/jeweller/issue`)
Linear **3-step wizard** on a single page:
1. **Step 1 — Speak & Snap:**
   * Large circular **Hold/Tap to Speak** mic button with live waveform and `00:30` countdown.
   * **Scale Photo Upload Box:** Camera capture / file upload -> displays thumbnail + extracted OCR badge (`Scale OCR: 25.0400 g`).
   * If spoken weight and OCR differ by `> NEXT_PUBLIC_DISCREPANCY_TOLERANCE_GRAMS` (default `0.05 g`), displays an amber **Discrepancy Warning**.
2. **Step 2 — Verify Weights & Readback:**
   * Auto-filled editable fields: Karigar selector, Item, Purity (`22K916` / `18K750` / `14K585` / `24K999`), **Gross Weight (`g`)**, **Non-Gold / Stone Weight (`g`, default `0.0000`)**, live-calculated **Net Gold (`g`)** and **Fine Gold Equivalent (`g`)** (computed via `gold-math.ts` using BIS fineness `ppt`, e.g., `25.0400 g × 916 / 1000 = 22.9366 g fine`), Agreed Wastage (`%`), Due Date, Wedding Date.
   * **Play Readback Audio** bar (Sarvam TTS) — plays the parsed entry aloud in the chosen language.
3. **Step 3 — Lock & Send to Karigar:**
   * Optional pre-submit checkbox: **`Karigar without smartphone? Generate 5-min Fallback OTP at creation`** (so the OTP is stored atomically at `INSERT` time without mutating the immutable ledger).
   * Button: **`Confirm & Send to Karigar`**.
   * Submits with a client-generated `idempotencyKey`. If offline, saves the draft + raw image/audio blobs to IndexedDB (`idb-keyval`) and shows an `Offline — Queued` toast; on reconnect, uploads blobs to Cloudinary first, then posts the ledger entry with the original `idempotencyKey`.

### Screen 3: Shared Order Detail & Append-Only Ledger (`/jeweller/orders/[id]` & `/karigar/orders/[id]`)
Both roles see the **exact same immutable timeline**:
* **Order Header:** Item, BIS purity (`22K916`), agreed wastage %, due date, wedding date, and status pill.
* **Append-Only Timeline (`LedgerTimeline`):** Vertical chronological list of `ISSUE`, `RETURN_FINISHED`, `RETURN_SCRAP`, `REFINER_CREDIT`, and `CORRECTION` cards.
  * Each card displays: Entry Type badge, `gross_weight` (and `non_gold_weight` if > 0), `fine_gold` in monospace, clickable **Scale Photo thumbnail**, inline **Voice Clip audio player**, and **Two Independent Confirmation Badges** read from `ledger_entry_confirmations`:
    * `✓ Jeweller confirmed · 10:14 AM`
    * `✓ Karigar confirmed · 10:15 AM` (or pulsing `⏳ Awaiting Karigar`)
  * `CORRECTION` cards clearly display which entry they adjust (`Corrects Entry #...`), direction (`+ ADD` / `- SUBTRACT`), and `correction_reason`.
  * Zero Edit/Delete buttons on any entry. Only a **`+ Add Correction Entry`** button for Jewellers.
* **AI Proposal Section (`AgentProposalCard`):**
  * Indigo/gold header: `Settlement Proposal Agent — Requires Both Approvals`.
  * **Deterministic Math Table:** Issued Fine Gold vs. Returned Fine Gold + Refiner Credit vs. Allowed Wastage vs. Actual Loss (computed by backend `gold-math.ts`).
  * **AI Explanation Box:** Lyzr's plain-language summary & resolution suggestions in the user's selected language.
  * **Approval Status:** Read from `proposal_responses` (`Jeweller: Approved ✓` | `Karigar: Pending`).
  * Action buttons: **`Approve Proposal`** (emerald) and **`Contest`** (rose outline -> opens `ContestReasonModal`).

### Screen 4: Karigar Live Confirmation Modal (`KarigarConfirmModal`)
Triggered automatically via authenticated `useRealtimeLedger` the instant a new `ledger_entries` row is inserted for this Karigar:
* **Header:** `New Gold Entry — Please Verify`
* **Visual Proof:** Large `25.0400 g · 22K916` (with `22.9366 g fine` sublabel) + Scale Photo preview + Sarvam TTS Readback button (`🔊 Listen in Bengali/Hindi`).
* **Primary Actions (Authenticated Device — min `48px` height):**
  * **`Confirm Weight ✓`** (Emerald full-width button)
  * **`Report Wrong Weight`** (Rose outline button -> opens brief reason input and records `FLAGGED_INCORRECT`)

### Screen 5: Karigar Work Passport & Payment Clock (`/karigar/passport`)
* **Identity Card:** Karigar Name, Phone, Verified Member Since, and **`Download / Print PDF`** button (`window.print()` with clean `@media print` CSS).
* **Trust Metrics Grid (3 cards):**
  1. *Total Fine Gold Handled* (e.g., `378.1250 g fine` across `14` settled orders)
  2. *On-Time Delivery Rate* (e.g., `93%`)
  3. *Wastage Accuracy* (e.g., `Avg 3.8% vs 4.5% agreed`)
* **Active Late-Payment Clocks:** Lists every `SETTLED` order showing live elapsed time since both parties approved settlement (e.g., `Settled 4d 6h ago — Payment Pending`).

---

## 5. Localization Dictionary Strategy (`EN` / `HI` / `BN`)

Maintain a single typed dictionary `src/lib/i18n.ts` covering all UI labels, status pills, ledger headers, and modal prompts in `en-IN`, `hi-IN`, and `bn-IN`. Switching the top-bar toggle updates both UI copy and the default Sarvam TTS readback language immediately.

---

## 6. Component Build Order for Coding Agents

1. **Primitives & Layout:** `TopNav`, `LangToggle`, `OfflineBanner`, `StatusBadge`, `WeightDisplay` (`font-mono tabular-nums`, backed by `formatMicrogramsToGrams`).
2. **Realtime Handshake UI:** `LedgerTimeline`, `EntryCard`, `KarigarConfirmModal`, and authenticated `useRealtimeLedger` hook.
3. **Voice + Photo Wizard:** `VoiceMicButton`, `ScalePhotoUpload`, `DiscrepancyAlert`, `ReadbackBar` on `/jeweller/issue`.
4. **Agent Cards:** `SettlementCard`, `DeadlineAlertCard`, `ScrapCreditCard`, `ContestReasonModal`.
5. **Karigar Empowerment Views:** `WorkPassportCard`, `PaymentClock`, and `@media print` stylesheet on `/karigar/passport`.