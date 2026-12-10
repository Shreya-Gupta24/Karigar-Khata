from datetime import datetime, timezone
import os
import secrets
from typing import Literal
import httpx
from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
import psycopg

from app.auth import assert_order_access, get_current_user_id
from app.db import get_db_conn
from app.gold_math import compute_fine_gold_ug, compute_net_gold_ug

router = APIRouter(prefix="/api", tags=["ledger-orders"])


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


class SyncUserRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=5, max_length=32)
    role: Literal["JEWELLER", "KARIGAR"]
    preferredLang: Literal["en-IN", "hi-IN", "bn-IN"] = "bn-IN"


class CreateOrderRequest(BaseModel):
    karigarId: str = Field(min_length=1)
    itemDescription: str = Field(min_length=2, max_length=200)
    purityLabel: Literal["22K916", "18K750", "14K585", "24K995", "24K999"]
    purityFinenessPpt: int = Field(ge=1, le=1000)
    agreedWastageBps: int = Field(ge=0, le=5000)
    dueDate: str
    weddingDate: str | None = None


class CreateLedgerEntryBody(BaseModel):
    idempotencyKey: str = Field(min_length=1, max_length=128)
    orderId: str
    entryType: Literal["ISSUE", "RETURN_FINISHED", "RETURN_SCRAP", "CORRECTION"]
    grossWeightUg: int = Field(gt=0)
    nonGoldWeightUg: int = Field(default=0, ge=0)
    purityFinenessPpt: int = Field(ge=1, le=1000)
    correctsEntryId: str | None = None
    adjustmentDirection: Literal["ADD", "SUBTRACT"] | None = None
    correctionReason: str | None = None
    scalePhotoUrl: str | None = None
    scaleOcrUg: int | None = None
    voiceAudioUrl: str | None = None
    voiceTranscript: str | None = None
    includeFallbackOtp: bool = False


class ConfirmLedgerEntryBody(BaseModel):
    entryId: str
    decision: Literal["CONFIRMED", "FLAGGED_INCORRECT"]
    method: Literal["AUTHENTICATED_DEVICE", "FALLBACK_OTP"] = "AUTHENTICATED_DEVICE"
    otp: str | None = None
    flagReason: str | None = None


def _serialize_user(row: dict) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "phone": row["phone"],
        "role": row["role"],
        "preferredLang": row["preferred_lang"],
        "createdAt": _iso(row["created_at"]),
    }


def _serialize_order(row: dict) -> dict:
    return {
        "id": str(row["id"]),
        "jewellerId": row["jeweller_id"],
        "karigarId": row["karigar_id"],
        "jewellerName": row.get("jeweller_name"),
        "karigarName": row.get("karigar_name"),
        "karigarPhone": row.get("karigar_phone"),
        "itemDescription": row["item_description"],
        "purityLabel": row["purity_label"],
        "purityFinenessPpt": row["purity_fineness_ppt"],
        "agreedWastageBps": row["agreed_wastage_bps"],
        "dueDate": _iso(row["due_date"]),
        "weddingDate": _iso(row["wedding_date"]),
        "status": row["status"],
        "paymentClockStartedAt": _iso(row["payment_clock_started_at"]),
        "createdAt": _iso(row["created_at"]),
    }


def _sync_clerk_role_metadata(user_id: str, role: str) -> None:
    secret_key = os.getenv("CLERK_SECRET_KEY")
    if not secret_key:
        return
    try:
        httpx.patch(
            f"https://api.clerk.com/v1/users/{user_id}/metadata",
            headers={"Authorization": f"Bearer {secret_key}"},
            json={"public_metadata": {"role": role}},
            timeout=5.0,
        )
    except Exception:
        # DB users.role remains authoritative even if Clerk metadata sync fails
        pass


@router.post("/users/sync")
def sync_user(
    body: SyncUserRequest,
    user_id: str = Depends(get_current_user_id),
):
    """Creates or updates the authenticated Clerk user's profile, role, and language."""
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                INSERT INTO users (id, name, phone, role, preferred_lang)
                VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    phone = EXCLUDED.phone,
                    role = EXCLUDED.role,
                    preferred_lang = EXCLUDED.preferred_lang
                RETURNING id, name, phone, role, preferred_lang, created_at
                """,
                (user_id, body.name.strip(), body.phone.strip(), body.role, body.preferredLang),
            )
            user_row = cur.fetchone()
        conn.commit()

    _sync_clerk_role_metadata(user_id, body.role)
    return _ok(_serialize_user(user_row))


@router.get("/users/me")
def get_me(user_id: str = Depends(get_current_user_id)):
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, name, phone, role, preferred_lang, created_at FROM users WHERE id = %s",
                (user_id,),
            )
            row = cur.fetchone()
    if not row:
        return _ok(None)
    return _ok(_serialize_user(row))


@router.get("/users/karigars")
def list_karigars(user_id: str = Depends(get_current_user_id)):
    """Lists registered Karigars so a Jeweller can assign new job orders."""
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT role FROM users WHERE id = %s", (user_id,))
            me = cur.fetchone()
            if not me or me["role"] != "JEWELLER":
                return _err("Forbidden: Jeweller role required", status_code=403)
            cur.execute(
                """
                SELECT id, name, phone, role, preferred_lang, created_at
                FROM users
                WHERE role = 'KARIGAR'
                ORDER BY name ASC
                """
            )
            rows = cur.fetchall()
    return _ok([_serialize_user(r) for r in rows])


@router.get("/orders")
def list_orders(
    status: str | None = Query(default=None),
    user_id: str = Depends(get_current_user_id),
):
    """Lists job orders owned by the authenticated Jeweller or Karigar."""
    allowed_statuses = {"OPEN", "PENDING_SETTLEMENT", "CONTESTED", "SETTLED"}
    if status and status not in allowed_statuses:
        return _err("Invalid order status filter", status_code=400)

    params: list = [user_id, user_id]
    status_clause = ""
    if status:
        status_clause = "AND jo.status = %s"
        params.append(status)

    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                f"""
                SELECT
                    jo.*,
                    j.name AS jeweller_name,
                    k.name AS karigar_name,
                    k.phone AS karigar_phone,
                    COALESCE((
                        SELECT SUM(
                            CASE
                                WHEN le.entry_type = 'ISSUE' THEN le.fine_gold_ug
                                WHEN le.entry_type = 'CORRECTION' AND parent.entry_type = 'ISSUE' AND le.adjustment_direction = 'ADD' THEN le.fine_gold_ug
                                WHEN le.entry_type = 'CORRECTION' AND parent.entry_type = 'ISSUE' AND le.adjustment_direction = 'SUBTRACT' THEN -le.fine_gold_ug
                                ELSE 0
                            END
                        )
                        FROM ledger_entries le
                        LEFT JOIN ledger_entries parent ON parent.id = le.corrects_entry_id
                        WHERE le.order_id = jo.id
                    ), 0) AS issued_fine_ug,
                    COALESCE((
                        SELECT COUNT(*)
                        FROM ledger_entries le
                        WHERE le.order_id = jo.id
                          AND NOT EXISTS (
                              SELECT 1 FROM ledger_entry_confirmations lec
                              WHERE lec.entry_id = le.id
                                AND lec.role = 'KARIGAR'
                                AND lec.decision = 'CONFIRMED'
                          )
                    ), 0) AS pending_karigar_count
                FROM job_orders jo
                JOIN users j ON j.id = jo.jeweller_id
                JOIN users k ON k.id = jo.karigar_id
                WHERE (jo.jeweller_id = %s OR jo.karigar_id = %s)
                {status_clause}
                ORDER BY jo.created_at DESC
                """,
                tuple(params),
            )
            rows = cur.fetchall()

    result = []
    for row in rows:
        item = _serialize_order(row)
        item["issuedFineUg"] = int(row["issued_fine_ug"] or 0)
        item["pendingKarigarCount"] = int(row["pending_karigar_count"] or 0)
        result.append(item)
    return _ok(result)


@router.post("/orders")
def create_order(
    body: CreateOrderRequest,
    user_id: str = Depends(get_current_user_id),
):
    """Creates a new job order owned by the authenticated Jeweller."""
    try:
        due_dt = datetime.fromisoformat(body.dueDate.replace("Z", "+00:00"))
        wedding_dt = (
            datetime.fromisoformat(body.weddingDate.replace("Z", "+00:00"))
            if body.weddingDate
            else None
        )
    except ValueError:
        return _err("Invalid ISO date format for dueDate or weddingDate", status_code=400)

    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT role FROM users WHERE id = %s", (user_id,))
            jeweller = cur.fetchone()
            if not jeweller or jeweller["role"] != "JEWELLER":
                return _err("Forbidden: only a registered JEWELLER can create job orders", status_code=403)

            cur.execute("SELECT id, role FROM users WHERE id = %s", (body.karigarId,))
            karigar = cur.fetchone()
            if not karigar or karigar["role"] != "KARIGAR":
                return _err("Assigned Karigar not found", status_code=404)

            cur.execute(
                """
                INSERT INTO job_orders (
                    jeweller_id, karigar_id, item_description,
                    purity_label, purity_fineness_ppt, agreed_wastage_bps,
                    due_date, wedding_date, status
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'OPEN')
                RETURNING *
                """,
                (
                    user_id,
                    body.karigarId,
                    body.itemDescription.strip(),
                    body.purityLabel,
                    body.purityFinenessPpt,
                    body.agreedWastageBps,
                    due_dt,
                    wedding_dt,
                ),
            )
            order = cur.fetchone()
        conn.commit()

    return _ok(_serialize_order(order), status_code=201)


@router.get("/orders/{order_id}")
def get_order_detail(
    order_id: str,
    user_id: str = Depends(get_current_user_id),
):
    """Returns order details, immutable ledger timeline with confirmations, and proposals."""
    assert_order_access(order_id, user_id)

    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT jo.*, j.name AS jeweller_name, k.name AS karigar_name, k.phone AS karigar_phone
                FROM job_orders jo
                JOIN users j ON j.id = jo.jeweller_id
                JOIN users k ON k.id = jo.karigar_id
                WHERE jo.id = %s
                """,
                (order_id,),
            )
            order = cur.fetchone()
            if not order:
                return _err("Job order not found", status_code=404)

            is_jeweller = order["jeweller_id"] == user_id

            cur.execute(
                """
                SELECT * FROM ledger_entries
                WHERE order_id = %s
                ORDER BY created_at ASC
                """,
                (order_id,),
            )
            entries_rows = cur.fetchall()

            cur.execute(
                """
                SELECT lec.*
                FROM ledger_entry_confirmations lec
                JOIN ledger_entries le ON le.id = lec.entry_id
                WHERE le.order_id = %s
                ORDER BY lec.confirmed_at ASC
                """,
                (order_id,),
            )
            conf_rows = cur.fetchall()

            cur.execute(
                """
                SELECT * FROM agent_proposals
                WHERE order_id = %s
                ORDER BY created_at DESC
                """,
                (order_id,),
            )
            proposal_rows = cur.fetchall()

            cur.execute(
                """
                SELECT pr.*
                FROM proposal_responses pr
                JOIN agent_proposals ap ON ap.id = pr.proposal_id
                WHERE ap.order_id = %s
                ORDER BY pr.responded_at ASC
                """,
                (order_id,),
            )
            resp_rows = cur.fetchall()

            cur.execute(
                """
                SELECT source_scrap_entry_id
                FROM refiner_allocations
                WHERE order_id = %s AND source_scrap_entry_id IS NOT NULL
                """,
                (order_id,),
            )
            allocated_scrap_ids = [str(r["source_scrap_entry_id"]) for r in cur.fetchall()]

    confs_by_entry: dict[str, list[dict]] = {}
    for c in conf_rows:
        eid = str(c["entry_id"])
        confs_by_entry.setdefault(eid, []).append(
            {
                "id": str(c["id"]),
                "entryId": eid,
                "userId": c["user_id"],
                "role": c["role"],
                "decision": c["decision"],
                "method": c["method"],
                "flagReason": c["flag_reason"],
                "confirmedAt": _iso(c["confirmed_at"]),
            }
        )

    entries = []
    for e in entries_rows:
        eid = str(e["id"])
        entry_dto = {
            "id": eid,
            "idempotencyKey": e["idempotency_key"],
            "orderId": str(e["order_id"]),
            "createdByUserId": e["created_by_user_id"],
            "entryType": e["entry_type"],
            "grossWeightUg": int(e["gross_weight_ug"]),
            "nonGoldWeightUg": int(e["non_gold_weight_ug"]),
            "netGoldUg": int(e["net_gold_ug"]),
            "purityFinenessPpt": int(e["purity_fineness_ppt"]),
            "fineGoldUg": int(e["fine_gold_ug"]),
            "correctsEntryId": str(e["corrects_entry_id"]) if e["corrects_entry_id"] else None,
            "adjustmentDirection": e["adjustment_direction"],
            "correctionReason": e["correction_reason"],
            "scalePhotoUrl": e["scale_photo_url"],
            "scaleOcrUg": int(e["scale_ocr_ug"]) if e["scale_ocr_ug"] is not None else None,
            "voiceAudioUrl": e["voice_audio_url"],
            "voiceTranscript": e["voice_transcript"],
            "createdAt": _iso(e["created_at"]),
            "confirmations": confs_by_entry.get(eid, []),
        }
        if is_jeweller and e["fallback_otp"]:
            entry_dto["fallbackOtp"] = e["fallback_otp"]
            entry_dto["fallbackOtpExpiresAt"] = _iso(e["fallback_otp_expires_at"])
        entries.append(entry_dto)

    resps_by_proposal: dict[str, list[dict]] = {}
    for r in resp_rows:
        pid = str(r["proposal_id"])
        resps_by_proposal.setdefault(pid, []).append(
            {
                "id": str(r["id"]),
                "proposalId": pid,
                "userId": r["user_id"],
                "role": r["role"],
                "action": r["action"],
                "contestReason": r["contest_reason"],
                "respondedAt": _iso(r["responded_at"]),
            }
        )

    proposals = []
    for p in proposal_rows:
        pid = str(p["id"])
        proposals.append(
            {
                "id": pid,
                "orderId": str(p["order_id"]),
                "agentType": p["agent_type"],
                "computedMetrics": p["computed_metrics"],
                "aiNarrative": p["ai_narrative"],
                "createdAt": _iso(p["created_at"]),
                "responses": resps_by_proposal.get(pid, []),
            }
        )

    return _ok(
        {
            "order": _serialize_order(order),
            "entries": entries,
            "proposals": proposals,
            "allocatedSourceScrapEntryIds": allocated_scrap_ids,
        }
    )


@router.post("/ledger/entry")
def create_ledger_entry(
    body: CreateLedgerEntryBody,
    user_id: str = Depends(get_current_user_id),
):
    """Appends an immutable ledger entry (and optional atomic 5-min fallback OTP) + Jeweller confirmation."""
    assert_order_access(body.orderId, user_id, required_role="JEWELLER")

    if body.entryType == "CORRECTION":
        if not body.correctsEntryId or not body.adjustmentDirection or not (body.correctionReason or "").strip():
            return _err(
                "CORRECTION entries require correctsEntryId, adjustmentDirection, and correctionReason",
                status_code=400,
            )

    try:
        net_gold_ug = compute_net_gold_ug(body.grossWeightUg, body.nonGoldWeightUg)
        fine_gold_ug = compute_fine_gold_ug(net_gold_ug, body.purityFinenessPpt)
    except ValueError as exc:
        return _err(str(exc), status_code=400)

    with get_db_conn() as conn:
        with conn.cursor() as cur:
            # Idempotency check (safe against double-tap or offline retry)
            cur.execute(
                "SELECT id, fine_gold_ug, fallback_otp FROM ledger_entries WHERE idempotency_key = %s",
                (body.idempotencyKey,),
            )
            existing = cur.fetchone()
            if existing:
                payload = {
                    "entryId": str(existing["id"]),
                    "fineGoldUg": int(existing["fine_gold_ug"]),
                }
                if existing["fallback_otp"]:
                    payload["fallbackOtp"] = existing["fallback_otp"]
                return _ok(payload)

            if body.entryType == "CORRECTION":
                cur.execute(
                    "SELECT id, order_id, entry_type FROM ledger_entries WHERE id = %s",
                    (body.correctsEntryId,),
                )
                parent = cur.fetchone()
                if not parent or str(parent["order_id"]) != body.orderId:
                    return _err("correctsEntryId not found on this job order", status_code=404)
                if parent["entry_type"] == "CORRECTION":
                    return _err("Cannot create a CORRECTION of another CORRECTION entry", status_code=400)

            fallback_otp = f"{secrets.randbelow(10000):04d}" if body.includeFallbackOtp else None

            with conn.transaction():
                cur.execute(
                    """
                    INSERT INTO ledger_entries (
                        idempotency_key, order_id, created_by_user_id, entry_type,
                        gross_weight_ug, non_gold_weight_ug, net_gold_ug,
                        purity_fineness_ppt, fine_gold_ug,
                        corrects_entry_id, adjustment_direction, correction_reason,
                        scale_photo_url, scale_ocr_ug, voice_audio_url, voice_transcript,
                        fallback_otp, fallback_otp_expires_at
                    )
                    VALUES (
                        %s, %s, %s, %s,
                        %s, %s, %s,
                        %s, %s,
                        %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, CASE WHEN %s::text IS NOT NULL THEN NOW() + INTERVAL '5 minutes' ELSE NULL END
                    )
                    RETURNING id, fine_gold_ug, fallback_otp
                    """,
                    (
                        body.idempotencyKey,
                        body.orderId,
                        user_id,
                        body.entryType,
                        body.grossWeightUg,
                        body.nonGoldWeightUg,
                        net_gold_ug,
                        body.purityFinenessPpt,
                        fine_gold_ug,
                        body.correctsEntryId,
                        body.adjustmentDirection,
                        body.correctionReason.strip() if body.correctionReason else None,
                        body.scalePhotoUrl,
                        body.scaleOcrUg,
                        body.voiceAudioUrl,
                        body.voiceTranscript,
                        fallback_otp,
                        fallback_otp,
                    ),
                )
                inserted = cur.fetchone()

                cur.execute(
                    """
                    INSERT INTO ledger_entry_confirmations (
                        entry_id, user_id, role, decision, method
                    )
                    VALUES (%s, %s, 'JEWELLER', 'CONFIRMED', 'AUTHENTICATED_DEVICE')
                    """,
                    (inserted["id"], user_id),
                )
            conn.commit()

    result = {
        "entryId": str(inserted["id"]),
        "fineGoldUg": int(inserted["fine_gold_ug"]),
    }
    if inserted["fallback_otp"]:
        result["fallbackOtp"] = inserted["fallback_otp"]
    return _ok(result, status_code=201)


@router.post("/ledger/confirm")
def confirm_ledger_entry(
    body: ConfirmLedgerEntryBody,
    user_id: str = Depends(get_current_user_id),
):
    """Records Karigar's immutable confirmation or discrepancy flag on a ledger entry."""
    with get_db_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, order_id, entry_type, fallback_otp, fallback_otp_expires_at,
                       (fallback_otp_expires_at > NOW()) AS otp_valid_time
                FROM ledger_entries
                WHERE id = %s
                """,
                (body.entryId,),
            )
            entry = cur.fetchone()

    if not entry:
        return _err("Ledger entry not found", status_code=404)

    order_id = str(entry["order_id"])
    assert_order_access(order_id, user_id, required_role="KARIGAR")

    if body.method == "FALLBACK_OTP":
        if not entry["fallback_otp"] or not body.otp or body.otp.strip() != entry["fallback_otp"]:
            return _err("Invalid fallback OTP", status_code=400)
        if not entry["otp_valid_time"]:
            return _err("Fallback OTP has expired (5-minute window)", status_code=400)

    if body.decision == "FLAGGED_INCORRECT" and not (body.flagReason or "").strip():
        return _err("Please provide a brief reason when flagging a weight", status_code=400)

    try:
        with get_db_conn() as conn:
            with conn.cursor() as cur:
                with conn.transaction():
                    cur.execute(
                        """
                        INSERT INTO ledger_entry_confirmations (
                            entry_id, user_id, role, decision, method, flag_reason
                        )
                        VALUES (%s, %s, 'KARIGAR', %s, %s, %s)
                        RETURNING id, decision, confirmed_at
                        """,
                        (
                            body.entryId,
                            user_id,
                            body.decision,
                            body.method,
                            body.flagReason.strip() if body.flagReason else None,
                        ),
                    )
                    conf = cur.fetchone()

                    if body.decision == "CONFIRMED" and entry["entry_type"] in (
                        "RETURN_FINISHED",
                        "RETURN_SCRAP",
                    ):
                        cur.execute(
                            """
                            UPDATE job_orders
                            SET status = 'PENDING_SETTLEMENT'
                            WHERE id = %s AND status = 'OPEN'
                            """,
                            (order_id,),
                        )
                conn.commit()
    except psycopg.errors.UniqueViolation:
        return _err("You have already recorded a confirmation for this entry", status_code=409)

    if body.decision == "CONFIRMED" and entry["entry_type"] in (
        "RETURN_FINISHED",
        "RETURN_SCRAP",
    ):
        try:
            from app.services.lyzr_svc import trigger_settlement_proposal

            trigger_settlement_proposal(order_id)
        except ImportError:
            pass

    return _ok(
        {
            "confirmationId": str(conf["id"]),
            "decision": conf["decision"],
            "confirmedAt": _iso(conf["confirmed_at"]),
        },
        status_code=201,
    )
