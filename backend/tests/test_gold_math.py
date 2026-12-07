from app.gold_math import (
    compute_fine_gold_ug,
    compute_net_gold_ug,
    compute_refiner_allocations,
    format_micrograms_to_grams,
)

net = compute_net_gold_ug(24_000_000, 500_000)
assert net == 23_500_000
fine = compute_fine_gold_ug(net, 916)
assert fine == 21_526_000
assert format_micrograms_to_grams(fine) == "21.5260"

allocs = compute_refiner_allocations(
    100,
    [("order-b", 1, None), ("order-a", 1, None), ("order-c", 1, None)],
)
assert sum(a["allocated_fine_gold_ug"] for a in allocs) == 100
assert next(a for a in allocs if a["order_id"] == "order-a")["allocated_fine_gold_ug"] == 34

print("All Python backend gold_math tests passed!")
