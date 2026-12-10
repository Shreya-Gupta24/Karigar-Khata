from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
import psycopg

from app.auth import assert_order_access, get_current_user_id
from app.db import get_db_conn
from app.gold_math import format_micrograms_to_grams
from app.services.lyzr_svc import (
    compute_settlement_metrics_from_rows,
    run_deadline_guardian,
    run_scrap_to_refiner,
    trigger_settlement_proposal,
)

router = APIRouter(prefix="/api", tags=["agents-proposals"])


def _ok(data: object, status_code: int = 200) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"data": data, "error": None})


def _err(message: str, status_code: int = 400) -> JSONResponse:
    return JSONResponse(status_code=status_code, content={"data": None, "error": message})


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc).isoformat()
    return dt.isoformat()


class SettlementAgentRequest(BaseModel):
    orderId: str


class ScrapContributionBody(BaseModel):
    orderId: str
    eligibleScrapFineUg: int = Field(gt=0)
    sourceScrapEntryId: str | None = None


class ScrapAgentRequest(BaseModel):
    totalDustUg: int = Field(gt=0)
    recoveredFineGoldUg: int = Field(gt=0)
    contributions: list[ScrapContributionBody] = Field(min_length=1)


class ProposalRespondRequest(BaseModel):
    proposalId: str
    action: Literal["APPROVE", "CONTEST"]
    contestReason: str | None = None


@router.post("/agents/settlement")
def post_settlement_agent(
    body: SettlementAgentRequest,
    user_id: str = Depends(get_current_user_id),
):
    assert_order_access(body.orderId, user_id)
    proposal = trigger_settlement_proposal(body.orderId)
    if not proposal:
        return _err("Order not found", status_code=404)
    return _ok(proposal, status_code=201)


@router.post("/agents/deadline")
def post_deadline_agent(user_id: str = Depends(get_current_user_id)):
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT role FROM users WHERE id = %s", (user_id,))
            me = cur.fetchone()
    if not me or me["role"] != "JEWELLER":
        return _err("Forbidden: Jeweller role required", status_code=403)

    proposals = run_deadline_guardian(user_id)
    return _ok(proposals, status_code=201)


@router.get("/refiner/eligible-scrap")
def get_eligible_scrap(user_id: str = Depends(get_current_user_id)):
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT role FROM users WHERE id = %s", (user_id,))
            me = cur.fetchone()
            if not me or me["role"] != "JEWELLER":
                return _err("Forbidden: Jeweller role required", status_code=403)

            cur.execute(
                """
                SELECT
                    le.id AS entry_id,
                    le.order_id,
                    le.fine_gold_ug,
                    le.gross_weight_ug,
                    le.created_at,
                    jo.item_description,
                    jo.purity_label,
                    k.name AS karigar_name
                FROM ledger_entries le
                JOIN job_orders jo ON jo.id = le.order_id
                JOIN users k ON k.id = jo.karigar_id
                WHERE jo.jeweller_id = %s
                  AND le.entry_type = 'RETURN_SCRAP'
                  AND EXISTS (
                      SELECT 1 FROM ledger_entry_confirmations lec
                      WHERE lec.entry_id = le.id AND lec.role = 'KARIGAR' AND lec.decision = 'CONFIRMED'
                  )
                  AND NOT EXISTS (
                      SELECT 1 FROM refiner_allocations ra
                      WHERE ra.source_scrap_entry_id = le.id
                  )
                ORDER BY le.created_at DESC
                """,
                (user_id,),
            )
            rows = cur.fetchall()

    return _ok(
        [
            {
                "entryId": str(r["entry_id"]),
                "orderId": str(r["order_id"]),
                "itemDescription": r["item_description"],
                "purityLabel": r["purity_label"],
                "karigarName": r["karigar_name"],
                "fineGoldUg": int(r["fine_gold_ug"]),
                "grossWeightUg": int(r["gross_weight_ug"]),
                "createdAt": _iso(r["created_at"]),
            }
            for r in rows
        ]
    )


@router.post("/agents/scrap")
def post_scrap_agent(
    body: ScrapAgentRequest,
    user_id: str = Depends(get_current_user_id),
):
    for c in body.contributions:
        assert_order_access(c.orderId, user_id, required_role="JEWELLER")

    result = run_scrap_to_refiner(
        jeweller_id=user_id,
        total_dust_ug=body.totalDustUg,
        recovered_fine_gold_ug=body.recoveredFineGoldUg,
        contributions=[c.model_dump() for c in body.contributions],
    )
    return _ok(result, status_code=201)


@router.post("/proposals/respond")
def respond_to_proposal(
    body: ProposalRespondRequest,
    user_id: str = Depends(get_current_user_id),
):
    if body.action == "CONTEST" and not (body.contestReason or "").strip():
        return _err("Please provide a contest reason", status_code=400)

    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT ap.*, jo.jeweller_id, jo.karigar_id
                FROM agent_proposals ap
                JOIN job_orders jo ON jo.id = ap.order_id
                WHERE ap.id = %s
                """,
                (body.proposalId,),
            )
            prop = cur.fetchone()

    if not prop:
        return _err("Proposal not found", status_code=404)

    if prop["jeweller_id"] == user_id:
        role = "JEWELLER"
    elif prop["karigar_id"] == user_id:
        role = "KARIGAR"
    else:
        return _err("Forbidden: not order owner", status_code=403)

    order_id = str(prop["order_id"])
    both_approved = False

    try:
        with get_db_conn() as conn:
            with conn.cursor() as cur:
                with conn.transaction():
                    cur.execute(
                        """
                        INSERT INTO proposal_responses (proposal_id, user_id, role, action, contest_reason)
                        VALUES (%s, %s, %s, %s, %s)
                        RETURNING id, action, responded_at
                        """,
                        (
                            body.proposalId,
                            user_id,
                            role,
                            body.action,
                            body.contestReason.strip() if body.contestReason else None,
                        ),
                    )
                    resp_row = cur.fetchone()

                    if body.action == "CONTEST":
                        cur.execute(
                            "UPDATE job_orders SET status = 'CONTESTED' WHERE id = %s",
                            (order_id,),
                        )
                    else:
                        cur.execute(
                            """
                            SELECT role FROM proposal_responses
                            WHERE proposal_id = %s AND action = 'APPROVE'
                            """,
                            (body.proposalId,),
                        )
                        approving_roles = {r["role"] for r in cur.fetchall()}
                        if {"JEWELLER", "KARIGAR"}.issubset(approving_roles):
                            both_approved = True
                            if prop["agent_type"] == "SETTLEMENT":
                                cur.execute(
                                    """
                                    UPDATE job_orders
                                    SET status = 'SETTLED',
                                        payment_clock_started_at = COALESCE(payment_clock_started_at, NOW())
                                    WHERE id = %s
                                    """,
                                    (order_id,),
                                )
                            elif prop["agent_type"] == "SCRAP":
                                metrics = prop["computed_metrics"] or {}
                                alloc_ug = int(metrics.get("allocatedFineGoldUg", 0))
                                alloc_id = metrics.get("allocationId")
                                if alloc_ug > 0:
                                    idem = f"refiner-credit-{body.proposalId}"
                                    cur.execute(
                                        """
                                        INSERT INTO ledger_entries (
                                            idempotency_key, order_id, created_by_user_id, entry_type,
                                            gross_weight_ug, non_gold_weight_ug, net_gold_ug,
                                            purity_fineness_ppt, fine_gold_ug
                                        )
                                        VALUES (%s, %s, %s, 'REFINER_CREDIT', %s, 0, %s, 999, %s)
                                        ON CONFLICT (idempotency_key) DO NOTHING
                                        RETURNING id
                                        """,
                                        (
                                            idem,
                                            order_id,
                                            prop["jeweller_id"],
                                            alloc_ug,
                                            alloc_ug,
                                            alloc_ug,
                                        ),
                                    )
                                    le_row = cur.fetchone()
                                    if le_row:
                                        le_id = str(le_row["id"])
                                        for party_uid, party_role in [
                                            (prop["jeweller_id"], "JEWELLER"),
                                            (prop["karigar_id"], "KARIGAR"),
                                        ]:
                                            cur.execute(
                                                """
                                                INSERT INTO ledger_entry_confirmations (
                                                    entry_id, user_id, role, decision, method
                                                )
                                                VALUES (%s, %s, %s, 'CONFIRMED', 'AUTHENTICATED_DEVICE')
                                                ON CONFLICT (entry_id, role) DO NOTHING
                                                """,
                                                (le_id, party_uid, party_role),
                                            )
                                        if alloc_id:
                                            cur.execute(
                                                """
                                                UPDATE refiner_allocations
                                                SET credited_ledger_entry_id = %s
                                                WHERE id = %s
                                                """,
                                                (le_id, alloc_id),
                                            )
                conn.commit()
    except psycopg.errors.UniqueViolation:
        return _err("You have already responded to this proposal", status_code=409)

    return _ok(
        {
            "responseId": str(resp_row["id"]),
            "action": resp_row["action"],
            "bothApproved": both_approved,
            "respondedAt": _iso(resp_row["responded_at"]),
        },
        status_code=201,
    )


@router.get("/karigar/passport")
def get_karigar_passport(user_id: str = Depends(get_current_user_id)):
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, name, phone, role, preferred_lang, created_at FROM users WHERE id = %s",
                (user_id,),
            )
            user_row = cur.fetchone()
            if not user_row:
                return _err("User profile not found", status_code=404)

            cur.execute(
                """
                SELECT jo.*, j.name AS jeweller_name
                FROM job_orders jo
                JOIN users j ON j.id = jo.jeweller_id
                WHERE jo.karigar_id = %s
                ORDER BY jo.created_at DESC
                """,
                (user_id,),
            )
            orders = cur.fetchall()

            settled_orders = [o for o in orders if o["status"] == "SETTLED"]
            total_fine_ug = 0
            on_time_count = 0
            actual_bps_sum = 0
            agreed_bps_sum = 0
            clocks: list[dict] = []

            for order in settled_orders:
                oid = str(order["id"])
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
                    """,
                    (oid,),
                )
                confirmed = cur.fetchall()
                cur.execute(
                    """
                    SELECT source_scrap_entry_id FROM refiner_allocations
                    WHERE order_id = %s AND source_scrap_entry_id IS NOT NULL
                    """,
                    (oid,),
                )
                alloc_ids = {str(r["source_scrap_entry_id"]) for r in cur.fetchall()}
                m = compute_settlement_metrics_from_rows(
                    confirmed, int(order["agreed_wastage_bps"]), alloc_ids
                )
                total_fine_ug += m["issuedFineUg"]
                if m["issuedFineUg"] > 0:
                    actual_bps = round((m["actualLossFineUg"] * 10000) / m["issuedFineUg"])
                    actual_bps_sum += actual_bps
                    agreed_bps_sum += int(order["agreed_wastage_bps"])

                clock_dt = order["payment_clock_started_at"] or order["created_at"]
                due_dt = order["due_date"]
                if clock_dt and due_dt and clock_dt <= due_dt:
                    on_time_count += 1

                clocks.append(
                    {
                        "orderId": oid,
                        "itemDescription": order["item_description"],
                        "jewellerName": order["jeweller_name"],
                        "purityLabel": order["purity_label"],
                        "issuedFineGrams": m["formatted"]["issuedGrams"],
                        "paymentClockStartedAt": _iso(order["payment_clock_started_at"]),
                    }
                )

    settled_count = len(settled_orders)
    on_time_pct = round((on_time_count / settled_count) * 100) if settled_count else 100
    avg_actual_pct = (
        round((actual_bps_sum / settled_count) / 100, 2) if settled_count else 0.0
    )
    avg_agreed_pct = (
        round((agreed_bps_sum / settled_count) / 100, 2) if settled_count else 0.0
    )

    return _ok(
        {
            "karigar": {
                "id": user_row["id"],
                "name": user_row["name"],
                "phone": user_row["phone"],
                "memberSince": _iso(user_row["created_at"]),
            },
            "metrics": {
                "settledOrdersCount": settled_count,
                "totalFineGoldUg": total_fine_ug,
                "totalFineGoldGrams": format_micrograms_to_grams(total_fine_ug),
                "onTimeRatePct": on_time_pct,
                "avgActualWastagePct": avg_actual_pct,
                "avgAgreedWastagePct": avg_agreed_pct,
            },
            "paymentClocks": clocks,
        }
    )
