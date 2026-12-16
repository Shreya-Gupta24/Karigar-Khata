# Karigar Khata

**Voice-first, two-party digital fine-gold ledger for India's handmade gold job-work ecosystem.**  
*Built for Tech4Bharat GAVS 2026 — Track 2.2: Agentic AI*

---

## Why Karigar Khata?

Across India's handmade jewellery workshops, raw gold moves between jewellers and artisans (*karigars*) on paper notebooks and verbal wastage promises. One smudged weight, one unrecorded stone deduction, or a dispute over workshop dust leads to mistrust and delayed wages.

**Karigar Khata** replaces paper *khata* books with a **shared, tamper-evident fine-gold ledger** where both sides verify every gram, deterministic code handles all financial math, and **three Lyzr AI agents** translate numbers into clear, multilingual guidance.

---

## Key Features

- **Database-Enforced Append-Only Ledger:** PostgreSQL `BEFORE UPDATE OR DELETE` triggers block edits and deletions at the database level. Mistakes are resolved strictly via transparent `CORRECTION` entries.
- **Two-Party Real-Time Confirmation:** Every gold issue, return, and scrap entry stays `PENDING` until both the **Jeweller** and **Karigar** confirm independently (pushed live via Supabase Realtime, with a 5-minute fallback OTP option for feature-phone artisans).
- **Voice-First Entry + Scale Photo OCR + Offline Queue:**
  - Code-mixed Indian-language speech-to-text & TTS readback (**Sarvam AI** `saaras:v4` & `bulbul` in Bengali, Hindi, and English).
  - Weighing-scale photo OCR (**Gemini Vision**) with automatic discrepancy alerts (`> 0.05 g`).
  - Mandatory audio readback before saving, plus **IndexedDB** offline queuing with idempotent Cloudinary-first sync.
- **Deterministic Integer-Microgram Math + 3 Lyzr AI Agents:**
  - All BIS fineness (`purity_fineness_ppt`) conversions, wastage allowances, and proportional refiner dust allocations run in exact integer micrograms (`BigInt` in TypeScript, `int` in Python)—**LLMs never perform financial arithmetic**.
  - **Settlement Proposal Agent:** Explains wastage breakdowns and resolution options in EN / HI / BN.
  - **Deadline Guardian Agent:** Flags at-risk wedding/delivery orders and drafts localized customer WhatsApp updates.
  - **Scrap-to-Refiner Agent:** Explains largest-remainder refiner gold credits across orders.
  - State transitions (`SETTLED`, `REFINER_CREDIT`) occur only after **both** parties approve.
- **Karigar Work Passport & Late-Payment Clock:** Portable, printable (`PDF`) record of total fine gold handled, on-time delivery rate, wastage accuracy, and live elapsed payment timers after settlement.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | Next.js 16 (App Router, TypeScript), Tailwind CSS, Lucide Icons |
| **Backend** | Python 3.12, FastAPI, `uv`, `psycopg` |
| **Database & Realtime** | Supabase PostgreSQL (8-table append-only schema, triggers, RLS) + `@supabase/supabase-js` |
| **Auth** | Clerk (`@clerk/nextjs` + JWKS JWT verification in FastAPI) |
| **AI Agents** | Lyzr Agent Studio (Settlement, Deadline Guardian, Scrap-to-Refiner) |
| **Speech, Vision & Media** | Sarvam AI (`saaras:v4` STT, `bulbul` TTS), Gemini Vision (Scale OCR), Cloudinary |
| **Offline Storage** | IndexedDB (`idb-keyval`) |

---

## Repository Structure

```text
Karigar-Khata/
├── frontend/   # Next.js 16 App Router UI, Clerk auth, Supabase Realtime, BigInt gold math
└── backend/    # FastAPI server, Lyzr agents, Sarvam STT/TTS, Gemini OCR, Cloudinary, Python gold math
```

---

## Local Setup

### Prerequisites
- **Node.js** 20+ and **npm**
- **Python 3.12+** and **[uv](https://docs.astral.sh/uv/)**

### 1. Database & Auth (One-Time Setup)
1. Enable **Clerk ↔ Supabase** Third-Party Auth in both dashboards.
2. Push the 8-table Drizzle schema from `frontend/`:
   ```bash
   cd frontend
   npx drizzle-kit push
   ```
3. Run `frontend/src/db/triggers_and_rls.sql` in the **Supabase SQL Editor** to enable append-only triggers, Realtime replication, and RLS policies.

### 2. Backend (`backend/`)
```bash
cd backend
uv sync
cp .env.example .env         # Fill in DATABASE_URL, Clerk JWKS, Lyzr, Sarvam, Gemini, Cloudinary keys
uv run fastapi dev main.py   # Starts API at http://localhost:8000 (/health)
```

### 3. Frontend (`frontend/`)
```bash
cd frontend
npm install
cp .env.example .env.local   # Fill in Clerk, Supabase, and NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
npm run dev                  # Starts app at http://localhost:3000
```
