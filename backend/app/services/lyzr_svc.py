from collections import deque
from datetime import datetime, timezone
import json
import os
import re
import threading
import time
from typing import Any
import httpx
from pydantic import BaseModel, Field

from app.db import get_db_conn
from app.gold_math import compute_refiner_allocations, format_micrograms_to_grams

LYZR_CHAT_URL = os.getenv(
    "LYZR_API_URL", "https://agent-prod.studio.lyzr.ai/v3/inference/chat/"
)


class LyzrRateLimiter:
    """
    Thread-safe sliding-window + per-session cooldown limiter to protect Lyzr credits.
    When limits are reached, callers fall back to deterministic narratives.
    """

    def __init__(
        self,
        max_per_minute: int = 6,
        max_per_day: int = 60,
        cooldown_seconds: int = 60,
    ):
        self.max_per_minute = max_per_minute
        self.max_per_day = max_per_day
        self.cooldown_seconds = cooldown_seconds
        self._lock = threading.Lock()
        self._minute_calls: deque[float] = deque()
        self._day_calls: deque[float] = deque()
        self._session_last_call: dict[str, float] = {}

    def allow(self, key: str, now: float | None = None) -> bool:
        ts = time.monotonic() if now is None else now
        with self._lock:
            while self._minute_calls and ts - self._minute_calls[0] >= 60.0:
                self._minute_calls.popleft()
            while self._day_calls and ts - self._day_calls[0] >= 86400.0:
                self._day_calls.popleft()

            last_for_key = self._session_last_call.get(key)
            if last_for_key is not None and (ts - last_for_key) < self.cooldown_seconds:
                return False
            if len(self._minute_calls) >= self.max_per_minute:
                return False
            if len(self._day_calls) >= self.max_per_day:
                return False

            self._minute_calls.append(ts)
            self._day_calls.append(ts)
            self._session_last_call[key] = ts
            return True


_lyzr_rate_limiter = LyzrRateLimiter(
    max_per_minute=int(os.getenv("LYZR_MAX_CALLS_PER_MINUTE", "6")),
    max_per_day=int(os.getenv("LYZR_MAX_CALLS_PER_DAY", "60")),
    cooldown_seconds=int(os.getenv("LYZR_COOLDOWN_SECONDS", "60")),
)


class SettlementNarrative(BaseModel):
    statusLabel: str = "Settlement Summary"
    summaryEn: str
    summaryHi: str = ""
    summaryBn: str = ""
    resolutionOptions: list[str] = Field(default_factory=list)
    anomalyFlag: str | None = None
    source: str = "lyzr"


class DeadlineNarrative(BaseModel):
    riskTier: str = "MEDIUM"
    hoursToDue: int
    hoursToWedding: int | None = None
    suggestionEn: str
    whatsappDraftEn: str
    whatsappDraftHi: str = ""
    whatsappDraftBn: str = ""
    source: str = "lyzr"


class ScrapNarrative(BaseModel):
    explanationEn: str
    explanationHi: str = ""
    explanationBn: str = ""
    anomalyFlag: str | None = None
    source: str = "lyzr"


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).isoformat()
    return dt.isoformat()


def serialize_proposal(row: dict, responses: list[dict] | None = None) -> dict:
    return {
        "id": str(row["id"]),
        "orderId": str(row["order_id"]),
        "agentType": row["agent_type"],
        "computedMetrics": row["computed_metrics"],
        "aiNarrative": row["ai_narrative"],
        "createdAt": _iso(row["created_at"]),
        "responses": [
            {
                "id": str(r["id"]),
                "proposalId": str(r["proposal_id"]),
                "userId": r["user_id"],
                "role": r["role"],
                "action": r["action"],
                "contestReason": r.get("contest_reason"),
                "respondedAt": _iso(r["responded_at"]),
            }
            for r in (responses or [])
        ],
    }


def compute_settlement_metrics_from_rows(
    confirmed_entries: list[dict],
    agreed_wastage_bps: int,
    allocated_scrap_ids: set[str],
) -> dict[str, Any]:
    """
    Deterministic integer-microgram settlement reconciliation matching frontend gold-math.ts.
    """
    entry_map = {str(e["id"]): e for e in confirmed_entries}
    issued = 0
    returned = 0
    refiner = 0

    def apply_bucket(bucket: str, delta: int, entry_id: str) -> None:
        nonlocal issued, returned, refiner
        if bucket == "ISSUE":
            issued += delta
        elif bucket == "RETURN_FINISHED":
            returned += delta
        elif bucket == "RETURN_SCRAP":
            if entry_id not in allocated_scrap_ids:
                returned += delta
        elif bucket == "REFINER_CREDIT":
            refiner += delta

    for entry in confirmed_entries:
        eid = str(entry["id"])
        fine = int(entry["fine_gold_ug"])
        etype = entry["entry_type"]
        if etype != "CORRECTION":
            apply_bucket(etype, fine, eid)
            continue

        parent_id = str(entry["corrects_entry_id"]) if entry.get("corrects_entry_id") else None
        direction = entry.get("adjustment_direction")
        if not parent_id or not direction:
            continue
        parent = entry_map.get(parent_id)
        if not parent or parent["entry_type"] == "CORRECTION":
            continue
        signed_delta = fine if direction == "ADD" else -fine
        apply_bucket(parent["entry_type"], signed_delta, parent_id)

    allowed = (issued * int(agreed_wastage_bps) + 5000) // 10000
    actual_loss = issued - (returned + refiner)
    within_wastage = actual_loss <= allowed
    excess_gap = actual_loss - allowed if actual_loss > allowed else 0

    return {
        "issuedFineUg": issued,
        "returnedFineUg": returned,
        "refinerCreditFineUg": refiner,
        "allowedWastageFineUg": allowed,
        "actualLossFineUg": actual_loss,
        "excessGapFineUg": excess_gap,
        "withinWastage": within_wastage,
        "formatted": {
            "issuedGrams": format_micrograms_to_grams(issued),
            "returnedGrams": format_micrograms_to_grams(returned),
            "refinerCreditGrams": format_micrograms_to_grams(refiner),
            "allowedWastageGrams": format_micrograms_to_grams(allowed),
            "actualLossGrams": format_micrograms_to_grams(actual_loss),
            "excessGapGrams": format_micrograms_to_grams(excess_gap),
        },
    }


def _extract_json_block(text: str) -> dict | None:
    cleaned = text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        brace_match = re.search(r"\{[\s\S]*\}", cleaned)
        if not brace_match:
            return None
        try:
            parsed = json.loads(brace_match.group(0))
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None


def _call_lyzr_agent(
    agent_id_env: str,
    user_id: str,
    session_id: str,
    prompt_payload: dict,
) -> dict | None:
    api_key = os.getenv("LYZR_API_KEY", "").strip()
    agent_id = os.getenv(agent_id_env, "").strip()
    if not api_key or not agent_id:
        return None

    if not _lyzr_rate_limiter.allow(f"{agent_id_env}:{session_id}"):
        return None

    try:
        resp = httpx.post(
            LYZR_CHAT_URL,
            headers={
                "Content-Type": "application/json",
                "x-api-key": api_key,
            },
            json={
                "user_id": user_id,
                "agent_id": agent_id,
                "session_id": session_id,
                "message": json.dumps(prompt_payload),
            },
            timeout=20.0,
        )
        resp.raise_for_status()
        body = resp.json()
        raw_text = body.get("response") or body.get("message") or ""
        if isinstance(raw_text, dict):
            return raw_text
        if isinstance(raw_text, str):
            return _extract_json_block(raw_text)
    except Exception:
        return None
    return None


def _fallback_settlement_narrative(
    order: dict, metrics: dict
) -> SettlementNarrative:
    fmt = metrics["formatted"]
    item = order["item_description"]
    if metrics["withinWastage"]:
        return SettlementNarrative(
            statusLabel="Within Agreed Wastage",
            summaryEn=(
                f"For {item}, total issued fine gold is {fmt['issuedGrams']} g and "
                f"returned + refiner credit is {fmt['returnedGrams']} g (+ {fmt['refinerCreditGrams']} g refiner). "
                f"Actual loss ({fmt['actualLossGrams']} g) is within the allowed wastage ({fmt['allowedWastageGrams']} g)."
            ),
            summaryHi=(
                f"{item} के लिए कुल जारी फाइन गोल्ड {fmt['issuedGrams']} g और वापसी {fmt['returnedGrams']} g है। "
                f"वास्तविक छीजन ({fmt['actualLossGrams']} g) तय सीमा ({fmt['allowedWastageGrams']} g) के भीतर है।"
            ),
            summaryBn=(
                f"{item}-এর জন্য মোট প্রদত্ত ফাইন গোল্ড {fmt['issuedGrams']} g এবং ফেরত {fmt['returnedGrams']} g। "
                f"প্রকৃত ঘাটতি ({fmt['actualLossGrams']} g) নির্ধারিত সীমার ({fmt['allowedWastageGrams']} g) মধ্যেই আছে।"
            ),
            resolutionOptions=["Approve close-out settlement and start Karigar payment clock."],
            source="deterministic-fallback",
        )

    return SettlementNarrative(
        statusLabel="Exceeds Agreed Wastage",
        summaryEn=(
            f"For {item}, actual fine-gold loss is {fmt['actualLossGrams']} g vs allowed "
            f"{fmt['allowedWastageGrams']} g, leaving an excess gap of {fmt['excessGapGrams']} g."
        ),
        summaryHi=(
            f"{item} में वास्तविक छीजन {fmt['actualLossGrams']} g है जबकि तय सीमा {fmt['allowedWastageGrams']} g थी। "
            f"अतिरिक्त अंतर {fmt['excessGapGrams']} g है।"
        ),
        summaryBn=(
            f"{item}-এ প্রকৃত ঘাটতি {fmt['actualLossGrams']} g, যা নির্ধারিত {fmt['allowedWastageGrams']} g সীমার চেয়ে "
            f"{fmt['excessGapGrams']} g বেশি।"
        ),
        resolutionOptions=[
            "Check if unrefined workshop dust/filings are pending a Refiner Batch credit.",
            "If stone/meenakari weight was underestimated, Jeweller can post a CORRECTION entry.",
            "Approve with mutual agreement or Contest with reason for review.",
        ],
        anomalyFlag=f"Excess wastage gap of {fmt['excessGapGrams']} g fine gold",
        source="deterministic-fallback",
    )


def trigger_settlement_proposal(order_id: str) -> dict | None:
    """
    Computes deterministic settlement metrics for an order, calls Lyzr Settlement Agent
    (with deterministic fallback), and inserts an immutable proposal into agent_proposals.
    """
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT jo.*, j.name AS jeweller_name, k.name AS karigar_name, k.preferred_lang
                FROM job_orders jo
                JOIN users j ON j.id = jo.jeweller_id
                JOIN users k ON k.id = jo.karigar_id
                WHERE jo.id = %s
                """,
                (order_id,),
            )
            order = cur.fetchone()
            if not order:
                return None

            cur.execute(
                """
                SELECT le.*
                FROM ledger_entries le
                WHERE le.order_id = %s
                  AND EXISTS (
                      SELECT 1 FROM ledger_entry_confirmations c1
                      WHERE c1.entry_id = le.id AND c1.role = 'JEWELLER' AND c1.decision = 'CONFIRMED'
                  )
                  AND EXISTS (
                      SELECT 1 FROM ledger_entry_confirmations c2
                      WHERE c2.entry_id = le.id AND c2.role = 'KARIGAR' AND c2.decision = 'CONFIRMED'
                  )
                ORDER BY le.created_at ASC
                """,
                (order_id,),
            )
            confirmed_entries = cur.fetchall()

            cur.execute(
                """
                SELECT source_scrap_entry_id
                FROM refiner_allocations
                WHERE order_id = %s AND source_scrap_entry_id IS NOT NULL
                """,
                (order_id,),
            )
            allocated_scrap_ids = {
                str(r["source_scrap_entry_id"]) for r in cur.fetchall()
            }

    metrics = compute_settlement_metrics_from_rows(
        confirmed_entries,
        int(order["agreed_wastage_bps"]),
        allocated_scrap_ids,
    )

    lyzr_raw = _call_lyzr_agent(
        "LYZR_SETTLEMENT_AGENT_ID",
        user_id=order["jeweller_id"],
        session_id=f"settlement-{order_id}",
        prompt_payload={
            "task": "settlement_proposal",
            "instruction": (
                "Return JSON with keys: statusLabel, summaryEn, summaryHi, summaryBn, "
                "resolutionOptions (array of strings), anomalyFlag (string or null). "
                "Do NOT recalculate any weights; use computedMetrics verbatim."
            ),
            "order": {
                "itemDescription": order["item_description"],
                "purityLabel": order["purity_label"],
                "agreedWastagePct": round(int(order["agreed_wastage_bps"]) / 100, 2),
                "jewellerName": order["jeweller_name"],
                "karigarName": order["karigar_name"],
            },
            "computedMetrics": metrics,
        },
    )

    narrative: SettlementNarrative
    if lyzr_raw:
        try:
            narrative = SettlementNarrative(**lyzr_raw, source="lyzr")
        except Exception:
            narrative = _fallback_settlement_narrative(order, metrics)
    else:
        narrative = _fallback_settlement_narrative(order, metrics)

    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO agent_proposals (order_id, agent_type, computed_metrics, ai_narrative)
                VALUES (%s, 'SETTLEMENT', %s::jsonb, %s::jsonb)
                RETURNING *
                """,
                (
                    order_id,
                    json.dumps(metrics),
                    json.dumps(narrative.model_dump()),
                ),
            )
            proposal_row = cur.fetchone()
        conn.commit()

    return serialize_proposal(proposal_row, [])


def _fallback_deadline_narrative(
    order: dict, risk_tier: str, hours_to_due: int, hours_to_wedding: int | None
) -> DeadlineNarrative:
    item = order["item_description"]
    karigar = order["karigar_name"]
    if risk_tier == "HIGH":
        suggestion = (
            f"Urgent: {item} with {karigar} has {max(hours_to_due, 0)}h left to due date. "
            "Check progress immediately or reassign finishing/polish to backup bench."
        )
    else:
        suggestion = (
            f"Monitor: {item} with {karigar} has {max(hours_to_due, 0)}h remaining. "
            "Confirm stone-setting and hallmarking slot in advance."
        )

    return DeadlineNarrative(
        riskTier=risk_tier,
        hoursToDue=hours_to_due,
        hoursToWedding=hours_to_wedding,
        suggestionEn=suggestion,
        whatsappDraftEn=(
            f"Namaste, your {item} is currently in final crafting and quality check. "
            "We are prioritizing your order for timely delivery and will share a live update shortly."
        ),
        whatsappDraftHi=(
            f"नमस्ते, आपका {item} अभी अंतिम कारीगरी और गुणवत्ता जांच में है। "
            "हम समय पर डिलीवरी के लिए इसे प्राथमिकता दे रहे हैं और जल्द ही अपडेट साझा करेंगे।"
        ),
        whatsappDraftBn=(
            f"নমস্কার, আপনার {item} বর্তমানে চূড়ান্ত ফিনিশিং ও মান পরীক্ষার পর্যায়ে রয়েছে। "
            "সময়মতো ডেলিভারির জন্য আমরা এটি অগ্রাধিকার দিচ্ছি এবং শীঘ্রই আপডেট জানাব।"
        ),
        source="deterministic-fallback",
    )


def run_deadline_guardian(jeweller_id: str) -> list[dict]:
    """
    Computes exact hours to due_date / wedding_date for active orders,
    invokes Lyzr Deadline Guardian for HIGH/MEDIUM risk orders, and persists proposals.
    """
    now = datetime.now(timezone.utc)
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT jo.*, k.name AS karigar_name
                FROM job_orders jo
                JOIN users k ON k.id = jo.karigar_id
                WHERE jo.jeweller_id = %s
                  AND jo.status IN ('OPEN', 'PENDING_SETTLEMENT', 'CONTESTED')
                ORDER BY jo.due_date ASC
                """,
                (jeweller_id,),
            )
            orders = cur.fetchall()

    created_proposals: list[dict] = []
    for order in orders:
        due_dt = order["due_date"]
        if due_dt.tzinfo is None:
            due_dt = due_dt.replace(tzinfo=timezone.utc)
        hours_to_due = int((due_dt - now).total_seconds() // 3600)

        hours_to_wedding: int | None = None
        if order["wedding_date"]:
            wed_dt = order["wedding_date"]
            if wed_dt.tzinfo is None:
                wed_dt = wed_dt.replace(tzinfo=timezone.utc)
            hours_to_wedding = int((wed_dt - now).total_seconds() // 3600)

        min_hours = (
            min(hours_to_due, hours_to_wedding)
            if hours_to_wedding is not None
            else hours_to_due
        )
        if min_hours <= 48:
            risk_tier = "HIGH"
        elif min_hours <= 120:
            risk_tier = "MEDIUM"
        else:
            risk_tier = "LOW"

        if risk_tier == "LOW":
            continue

        metrics = {
            "orderId": str(order["id"]),
            "itemDescription": order["item_description"],
            "karigarName": order["karigar_name"],
            "riskTier": risk_tier,
            "hoursToDue": hours_to_due,
            "hoursToWedding": hours_to_wedding,
            "dueDate": _iso(due_dt),
            "weddingDate": _iso(order["wedding_date"]),
        }

        lyzr_raw = _call_lyzr_agent(
            "LYZR_DEADLINE_AGENT_ID",
            user_id=jeweller_id,
            session_id=f"deadline-{order['id']}",
            prompt_payload={
                "task": "deadline_guardian",
                "instruction": (
                    "Return JSON with keys: riskTier, hoursToDue, hoursToWedding, "
                    "suggestionEn, whatsappDraftEn, whatsappDraftHi, whatsappDraftBn. "
                    "Use exact hours from computedMetrics."
                ),
                "computedMetrics": metrics,
            },
        )

        narrative: DeadlineNarrative
        if lyzr_raw:
            try:
                narrative = DeadlineNarrative(**lyzr_raw, source="lyzr")
            except Exception:
                narrative = _fallback_deadline_narrative(
                    order, risk_tier, hours_to_due, hours_to_wedding
                )
        else:
            narrative = _fallback_deadline_narrative(
                order, risk_tier, hours_to_due, hours_to_wedding
            )

        with get_db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO agent_proposals (order_id, agent_type, computed_metrics, ai_narrative)
                    VALUES (%s, 'DEADLINE', %s::jsonb, %s::jsonb)
                    RETURNING *
                    """,
                    (
                        str(order["id"]),
                        json.dumps(metrics),
                        json.dumps(narrative.model_dump()),
                    ),
                )
                row = cur.fetchone()
            conn.commit()
        created_proposals.append(serialize_proposal(row, []))

    return created_proposals


def run_scrap_to_refiner(
    jeweller_id: str,
    total_dust_ug: int,
    recovered_fine_gold_ug: int,
    contributions: list[dict],
) -> dict:
    """
    Persists refiner_batches + deterministic largest-remainder refiner_allocations,
    calls Lyzr Scrap-to-Refiner Agent, and creates SCRAP agent_proposals per order.
    """
    alloc_inputs = [
        (
            c["orderId"],
            int(c["eligibleScrapFineUg"]),
            c.get("sourceScrapEntryId"),
        )
        for c in contributions
    ]
    allocations = compute_refiner_allocations(recovered_fine_gold_ug, alloc_inputs)

    with get_db_conn() as conn:
        with conn.cursor() as cur:
            with conn.transaction():
                cur.execute(
                    """
                    INSERT INTO refiner_batches (jeweller_id, total_dust_ug, recovered_fine_gold_ug)
                    VALUES (%s, %s, %s)
                    RETURNING *
                    """,
                    (jeweller_id, total_dust_ug, recovered_fine_gold_ug),
                )
                batch_row = cur.fetchone()
                batch_id = str(batch_row["id"])

                saved_allocations: list[dict] = []
                for alloc in allocations:
                    cur.execute(
                        """
                        INSERT INTO refiner_allocations (
                            batch_id, order_id, eligible_scrap_fine_ug,
                            allocated_fine_gold_ug, source_scrap_entry_id
                        )
                        VALUES (%s, %s, %s, %s, %s)
                        RETURNING *
                        """,
                        (
                            batch_id,
                            alloc["order_id"],
                            alloc["eligible_scrap_fine_ug"],
                            alloc["allocated_fine_gold_ug"],
                            alloc["source_scrap_entry_id"],
                        ),
                    )
                    saved_allocations.append(cur.fetchone())
        conn.commit()

    proposals: list[dict] = []
    for alloc in saved_allocations:
        oid = str(alloc["order_id"])
        alloc_ug = int(alloc["allocated_fine_gold_ug"])
        elig_ug = int(alloc["eligible_scrap_fine_ug"])
        metrics = {
            "batchId": batch_id,
            "allocationId": str(alloc["id"]),
            "orderId": oid,
            "totalDustUg": total_dust_ug,
            "recoveredFineGoldUg": recovered_fine_gold_ug,
            "eligibleScrapFineUg": elig_ug,
            "allocatedFineGoldUg": alloc_ug,
            "formatted": {
                "totalDustGrams": format_micrograms_to_grams(total_dust_ug),
                "recoveredFineGoldGrams": format_micrograms_to_grams(
                    recovered_fine_gold_ug
                ),
                "eligibleScrapGrams": format_micrograms_to_grams(elig_ug),
                "allocatedFineGoldGrams": format_micrograms_to_grams(alloc_ug),
            },
        }

        lyzr_raw = _call_lyzr_agent(
            "LYZR_SCRAP_AGENT_ID",
            user_id=jeweller_id,
            session_id=f"scrap-{batch_id}-{oid}",
            prompt_payload={
                "task": "scrap_to_refiner",
                "instruction": (
                    "Return JSON with keys: explanationEn, explanationHi, explanationBn, anomalyFlag. "
                    "Explain the proportional refiner credit using computedMetrics verbatim."
                ),
                "computedMetrics": metrics,
            },
        )

        fmt = metrics["formatted"]
        narrative: ScrapNarrative
        if lyzr_raw:
            try:
                narrative = ScrapNarrative(**lyzr_raw, source="lyzr")
            except Exception:
                narrative = ScrapNarrative(
                    explanationEn=(
                        f"From {fmt['recoveredFineGoldGrams']} g recovered fine gold, "
                        f"{fmt['allocatedFineGoldGrams']} g is proportionally credited to this order "
                        f"based on {fmt['eligibleScrapGrams']} g eligible workshop scrap."
                    ),
                    explanationHi=(
                        f"रिफाइनर से प्राप्त {fmt['recoveredFineGoldGrams']} g फाइन गोल्ड में से "
                        f"{fmt['allocatedFineGoldGrams']} g इस ऑर्डर में जोड़ा जा रहा है।"
                    ),
                    explanationBn=(
                        f"রিফাইনার থেকে প্রাপ্ত {fmt['recoveredFineGoldGrams']} g ফাইন গোল্ডের মধ্যে "
                        f"{fmt['allocatedFineGoldGrams']} g এই অর্ডারে ক্রেডিট করা হচ্ছে।"
                    ),
                    source="deterministic-fallback",
                )
        else:
            narrative = ScrapNarrative(
                explanationEn=(
                    f"From {fmt['recoveredFineGoldGrams']} g recovered fine gold, "
                    f"{fmt['allocatedFineGoldGrams']} g is proportionally credited to this order "
                    f"based on {fmt['eligibleScrapGrams']} g eligible workshop scrap."
                ),
                explanationHi=(
                    f"रिफाइनर से प्राप्त {fmt['recoveredFineGoldGrams']} g फाइन गोल्ड में से "
                    f"{fmt['allocatedFineGoldGrams']} g इस ऑर्डर में जोड़ा जा रहा है।"
                ),
                explanationBn=(
                    f"রিফাইনার থেকে প্রাপ্ত {fmt['recoveredFineGoldGrams']} g ফাইন গোল্ডের মধ্যে "
                    f"{fmt['allocatedFineGoldGrams']} g এই অর্ডারে ক্রেডিট করা হচ্ছে।"
                ),
                source="deterministic-fallback",
            )

        with get_db_conn() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO agent_proposals (order_id, agent_type, computed_metrics, ai_narrative)
                    VALUES (%s, 'SCRAP', %s::jsonb, %s::jsonb)
                    RETURNING *
                    """,
                    (oid, json.dumps(metrics), json.dumps(narrative.model_dump())),
                )
                prop_row = cur.fetchone()
            conn.commit()
        proposals.append(serialize_proposal(prop_row, []))

    return {"batchId": batch_id, "proposals": proposals}
