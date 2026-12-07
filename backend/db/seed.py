"""Idempotent demo seed for Karigar Khata (1 Jeweller, 1 Karigar, 3 realistic orders)."""

from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
load_dotenv(ROOT / ".env")

from app.db import get_db_conn
from app.gold_math import compute_fine_gold_ug, compute_net_gold_ug

JEWELLER_ID = "seed_jeweller_ananya_001"
KARIGAR_ID = "seed_karigar_raju_001"

ORDER_1_ID = "11111111-1111-4111-8111-111111111101"
ORDER_2_ID = "11111111-1111-4111-8111-111111111102"
ORDER_3_ID = "11111111-1111-4111-8111-111111111103"


def seed_demo_data() -> None:
    now = datetime.now(timezone.utc)

    with get_db_conn() as conn:
        with conn.cursor() as cur:
            # 1. Users (1 Jeweller, 1 Karigar)
            cur.execute(
                """
                INSERT INTO users (id, name, phone, role, preferred_lang)
                VALUES
                    (%s, 'Ananya Jewellers (Bowbazar)', '+919830011223', 'JEWELLER', 'en-IN'),
                    (%s, 'Raju Das (Karigar)', '+919831144556', 'KARIGAR', 'bn-IN')
                ON CONFLICT (id) DO NOTHING
                """,
                (JEWELLER_ID, KARIGAR_ID),
            )

            # 2. Three realistic orders
            orders = [
                (
                    ORDER_1_ID,
                    JEWELLER_ID,
                    KARIGAR_ID,
                    "22K916 Bridal Sitahar Necklace",
                    "22K916",
                    916,
                    450,  # 4.50%
                    now + timedelta(hours=36),
                    now + timedelta(hours=44),
                    "OPEN",
                    None,
                ),
                (
                    ORDER_2_ID,
                    JEWELLER_ID,
                    KARIGAR_ID,
                    "22K916 Filigree Bangles (Pair)",
                    "22K916",
                    916,
                    400,  # 4.00%
                    now + timedelta(days=3),
                    now + timedelta(days=5),
                    "PENDING_SETTLEMENT",
                    None,
                ),
                (
                    ORDER_3_ID,
                    JEWELLER_ID,
                    KARIGAR_ID,
                    "18K750 Meenakari Jhumka Earrings",
                    "18K750",
                    750,
                    500,  # 5.00%
                    now - timedelta(days=2),
                    now + timedelta(days=2),
                    "SETTLED",
                    now - timedelta(days=3, hours=6),
                ),
            ]
            for o in orders:
                cur.execute(
                    """
                    INSERT INTO job_orders (
                        id, jeweller_id, karigar_id, item_description,
                        purity_label, purity_fineness_ppt, agreed_wastage_bps,
                        due_date, wedding_date, status, payment_clock_started_at
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (id) DO NOTHING
                    """,
                    o,
                )

            # 3. Immutable ledger entries (exact integer micrograms)
            entries = [
                # Order 1: Issue 25.0400 g (22K916) -> awaiting Karigar confirmation
                (
                    "22222222-2222-4222-8222-222222222101",
                    "seed-order1-issue-001",
                    ORDER_1_ID,
                    JEWELLER_ID,
                    "ISSUE",
                    25_040_000,
                    0,
                    916,
                    "25.04 gram 22K gold bar issued for bridal sitahar",
                    True,  # Karigar confirmed
                ),
                # Order 2: Issue 30.0000 g + Return finished 28.1000 g (with 0.5000 g stone) + Return scrap 1.1000 g
                (
                    "22222222-2222-4222-8222-222222222201",
                    "seed-order2-issue-001",
                    ORDER_2_ID,
                    JEWELLER_ID,
                    "ISSUE",
                    30_000_000,
                    0,
                    916,
                    "30 gram 22K916 gold issued for filigree bangles",
                    True,
                ),
                (
                    "22222222-2222-4222-8222-222222222202",
                    "seed-order2-return-001",
                    ORDER_2_ID,
                    JEWELLER_ID,
                    "RETURN_FINISHED",
                    28_100_000,
                    500_000,
                    916,
                    "Finished bangles returned; 0.50g meenakari/lac deducted",
                    True,
                ),
                (
                    "22222222-2222-4222-8222-222222222203",
                    "seed-order2-scrap-001",
                    ORDER_2_ID,
                    JEWELLER_ID,
                    "RETURN_SCRAP",
                    1_100_000,
                    0,
                    916,
                    "1.10 gram filings and kacha scrap returned",
                    False,
                ),
                # Order 3: Settled 18K750 order
                (
                    "22222222-2222-4222-8222-222222222301",
                    "seed-order3-issue-001",
                    ORDER_3_ID,
                    JEWELLER_ID,
                    "ISSUE",
                    16_000_000,
                    0,
                    750,
                    "16 gram 18K750 gold issued for jhumka pair",
                    True,
                ),
                (
                    "22222222-2222-4222-8222-222222222302",
                    "seed-order3-return-001",
                    ORDER_3_ID,
                    JEWELLER_ID,
                    "RETURN_FINISHED",
                    15_550_000,
                    250_000,
                    750,
                    "Finished jhumkas returned; 0.25g pearl drops excluded",
                    True,
                ),
            ]

            for (
                eid,
                idem,
                oid,
                creator,
                etype,
                gross_ug,
                non_gold_ug,
                ppt,
                transcript,
                karigar_confirmed,
            ) in entries:
                net_ug = compute_net_gold_ug(gross_ug, non_gold_ug)
                fine_ug = compute_fine_gold_ug(net_ug, ppt)
                cur.execute(
                    """
                    INSERT INTO ledger_entries (
                        id, idempotency_key, order_id, created_by_user_id,
                        entry_type, gross_weight_ug, non_gold_weight_ug, net_gold_ug,
                        purity_fineness_ppt, fine_gold_ug, voice_transcript
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (idempotency_key) DO NOTHING
                    """,
                    (
                        eid,
                        idem,
                        oid,
                        creator,
                        etype,
                        gross_ug,
                        non_gold_ug,
                        net_ug,
                        ppt,
                        fine_ug,
                        transcript,
                    ),
                )
                # Jeweller confirmation
                cur.execute(
                    """
                    INSERT INTO ledger_entry_confirmations (
                        entry_id, user_id, role, decision, method
                    )
                    VALUES (%s, %s, 'JEWELLER', 'CONFIRMED', 'AUTHENTICATED_DEVICE')
                    ON CONFLICT (entry_id, role) DO NOTHING
                    """,
                    (eid, JEWELLER_ID),
                )
                if karigar_confirmed:
                    cur.execute(
                        """
                        INSERT INTO ledger_entry_confirmations (
                            entry_id, user_id, role, decision, method
                        )
                        VALUES (%s, %s, 'KARIGAR', 'CONFIRMED', 'AUTHENTICATED_DEVICE')
                        ON CONFLICT (entry_id, role) DO NOTHING
                        """,
                        (eid, KARIGAR_ID),
                    )
        conn.commit()
    print("Seeded 1 Jeweller, 1 Karigar, 3 job_orders, and immutable ledger entries.")


if __name__ == "__main__":
    seed_demo_data()
