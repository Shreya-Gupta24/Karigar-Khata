from dataclasses import dataclass
from typing import Iterable

MICROGRAMS_PER_GRAM = 1_000_000


@dataclass(frozen=True)
class LedgerBucketEntry:
    id: str
    entry_type: str  # ISSUE | RETURN_FINISHED | RETURN_SCRAP | REFINER_CREDIT | CORRECTION
    fine_gold_ug: int
    corrects_entry_id: str | None = None
    adjustment_direction: str | None = None  # ADD | SUBTRACT


def compute_net_gold_ug(gross_weight_ug: int, non_gold_weight_ug: int = 0) -> int:
    if gross_weight_ug < 0 or non_gold_weight_ug < 0:
        raise ValueError("Weights cannot be negative")
    net = gross_weight_ug - non_gold_weight_ug
    if net < 0:
        raise ValueError("Non-gold weight cannot exceed gross weight")
    return net


def compute_fine_gold_ug(net_gold_ug: int, purity_fineness_ppt: int) -> int:
    if net_gold_ug < 0:
        raise ValueError("Net gold weight cannot be negative")
    if purity_fineness_ppt <= 0 or purity_fineness_ppt > 1000:
        raise ValueError("Purity fineness (ppt) must be between 1 and 1000")
    return (net_gold_ug * purity_fineness_ppt + 500) // 1000


def format_micrograms_to_grams(ug: int) -> str:
    sign = "-" if ug < 0 else ""
    abs_ug = -ug if ug < 0 else ug
    rounded_ten_thousandths = (abs_ug + 50) // 100
    whole = rounded_ten_thousandths // 10000
    frac = str(rounded_ten_thousandths % 10000).zfill(4)
    return f"{sign}{whole}.{frac}"


def compute_refiner_allocations(
    recovered_fine_gold_ug: int,
    contributions: Iterable[tuple[str, int, str | None]],
) -> list[dict]:
    """
    Largest-remainder proportional allocation in exact integer micrograms.
    contributions: iterable of (order_id, eligible_scrap_fine_ug, source_scrap_entry_id)
    """
    if recovered_fine_gold_ug < 0:
        raise ValueError("Recovered fine gold cannot be negative")
    items = list(contributions)
    if not items:
        return []

    total_eligible = sum(c[1] for c in items)
    if total_eligible <= 0:
        return [
            {
                "order_id": order_id,
                "eligible_scrap_fine_ug": eligible,
                "allocated_fine_gold_ug": 0,
                "source_scrap_entry_id": source_id,
            }
            for order_id, eligible, source_id in items
        ]

    computed = []
    for idx, (order_id, eligible, source_id) in enumerate(items):
        numerator = recovered_fine_gold_ug * eligible
        floor_share = numerator // total_eligible
        remainder = numerator % total_eligible
        computed.append((idx, order_id, eligible, source_id, floor_share, remainder))

    leftover = recovered_fine_gold_ug - sum(x[4] for x in computed)
    sorted_by_rem = sorted(computed, key=lambda x: (-x[5], x[1]))
    bonus_indices = {item[0] for item in sorted_by_rem[:leftover]}

    return [
        {
            "order_id": order_id,
            "eligible_scrap_fine_ug": eligible,
            "allocated_fine_gold_ug": floor_share + (1 if idx in bonus_indices else 0),
            "source_scrap_entry_id": source_id,
        }
        for idx, order_id, eligible, source_id, floor_share, _ in computed
    ]
