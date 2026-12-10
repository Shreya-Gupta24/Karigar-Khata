from app.services.lyzr_svc import (
    compute_settlement_metrics_from_rows,
    _extract_json_block,
)

# 1. Settlement math parity with frontend gold-math.test.ts
metrics = compute_settlement_metrics_from_rows(
    [
        {"id": "e1", "entry_type": "ISSUE", "fine_gold_ug": 22_936_640},
        {
            "id": "e2",
            "entry_type": "CORRECTION",
            "fine_gold_ug": 100_000,
            "corrects_entry_id": "e1",
            "adjustment_direction": "ADD",
        },
        {"id": "e3", "entry_type": "RETURN_FINISHED", "fine_gold_ug": 20_000_000},
        {"id": "e4", "entry_type": "RETURN_SCRAP", "fine_gold_ug": 1_500_000},
        {"id": "e5", "entry_type": "RETURN_SCRAP", "fine_gold_ug": 500_000},
        {"id": "e6", "entry_type": "REFINER_CREDIT", "fine_gold_ug": 450_000},
    ],
    agreed_wastage_bps=450,
    allocated_scrap_ids={"e5"},
)
assert metrics["issuedFineUg"] == 23_036_640
assert metrics["returnedFineUg"] == 21_500_000
assert metrics["refinerCreditFineUg"] == 450_000
assert metrics["actualLossFineUg"] == 1_086_640
assert metrics["withinWastage"] is False
assert metrics["formatted"]["issuedGrams"] == "23.0366"

# 2. JSON fence extraction from Lyzr response
parsed = _extract_json_block('```json\n{"statusLabel": "OK", "summaryEn": "Done"}\n```')
assert parsed == {"statusLabel": "OK", "summaryEn": "Done"}

print("All lyzr_svc unit tests passed!")
