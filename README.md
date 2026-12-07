# Karigar Khata

**Karigar Khata** is a voice-first, two-party digital fine-gold ledger for India's handmade gold job-work ecosystem (Tech4Bharat GAVS 2026 — Track 2.2: Agentic AI).

It replaces paper notebooks and verbal wastage agreements with:
- **Database-Enforced Append-Only Ledger:** Shared PostgreSQL ledger with independent two-party confirmation (`JEWELLER` + `KARIGAR`) and immutable audit trails (mistakes are resolved strictly via `CORRECTION` entries).
- **Voice-First Entry & Weighing-Scale Verification:** Indian-language speech-to-text & TTS readback (Sarvam AI in Bengali, Hindi, English, and code-mixed speech) paired with weighing-scale photo OCR and offline IndexedDB queuing.
- **Deterministic Fine-Gold Math + 3 Lyzr AI Agents:** Exact integer-microgram BIS fineness (`purity_fineness_ppt`) reconciliation and largest-remainder refiner scrap allocation, paired with **Settlement Proposal**, **Deadline Guardian**, and **Scrap-to-Refiner** advisor agents.
- **Karigar Work Passport & Late-Payment Clock:** Portable, printable proof of fine gold handled, on-time delivery rate, wastage accuracy, and live elapsed payment timers.

---

## Repository Structure

```text
Karigar-Khata/
├── essentials/       # System design, technical architecture, UI specs, and BUILD_PLAN.md
├── frontend/         # Next.js 16 (App Router, TypeScript, Tailwind CSS, Clerk, Supabase Realtime)
└── backend/          # Python 3.12 + uv (FastAPI, psycopg, Lyzr, Sarvam, Gemini Vision, Cloudinary)
```

---

## Teammate Setup Instructions

### Prerequisites
- **Node.js** 20+ and **npm**
- **Python 3.12+** and **[uv](https://docs.astral.sh/uv/)**
- **Git**

### 1. Clone & Create Your Track Branch
```bash
git clone <YOUR_REPO_URL>
cd Karigar-Khata
git checkout -b feat/track-a-ledger   # or feat/track-b-voice-ocr / feat/track-c-agents-karigar
```

### 2. Frontend Setup (`frontend/`)
```bash
cd frontend
npm install
cp .env.example .env.local   # Fill in keys shared by the team
npm run dev                  # Runs on http://localhost:3000
```

### 3. Backend Setup (`backend/`)
```bash
cd backend
uv sync
cp .env.example .env         # Fill in keys shared by the team
uv run fastapi dev main.py   # Runs on http://localhost:8000 (health: /health)
```
> To add a new Python dependency later, run `uv add <package-name>` inside `backend/` (coordinate with the team before modifying `pyproject.toml` / `package.json`).

### 4. One-Time Database & Auth Setup (Run Once for the Team)
1. Enable **Clerk ↔ Supabase** Third-Party Auth in both dashboards.
2. Push the 8-table schema from `frontend/`:
   ```bash
   cd frontend
   npx drizzle-kit push
   ```
3. Run `frontend/src/db/triggers_and_rls.sql` in the **Supabase SQL Editor** to enable append-only immutability triggers, Realtime replication, and RLS policies.

---

## Working With AI Coding Agents
Read [essentials/BUILD_PLAN.md](essentials/BUILD_PLAN.md) for the 3-track file ownership matrix, hard invariants, and copy-pasteable starter prompts for **Track A**, **Track B**, and **Track C**.
