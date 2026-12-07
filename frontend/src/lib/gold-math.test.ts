import assert from "node:assert/strict";
import {
  computeNetGoldUg,
  computeFineGoldUg,
  formatMicrogramsToGrams,
  gramsStringToMicrograms,
  computeSettlementMetrics,
  computeRefinerAllocations,
} from "./gold-math";

// 1. Worked example from System Design Spec Section 4 (22K916)
const net = computeNetGoldUg(24_000_000, 500_000);
assert.equal(net, 23_500_000);

const fine = computeFineGoldUg(net, 916);
assert.equal(fine, 21_526_000);
assert.equal(formatMicrogramsToGrams(fine), "21.5260");

// 2. Workflow 1 example: 25.0400 g * 916 / 1000 = 22.93664 g -> 22.9366 g
const ug2504 = gramsStringToMicrograms("25.0400");
assert.equal(ug2504, 25_040_000);
const fine2504 = computeFineGoldUg(ug2504, 916);
assert.equal(formatMicrogramsToGrams(fine2504), "22.9366");

// 3. Settlement reconciliation with CORRECTION and allocated scrap exclusion
const settlement = computeSettlementMetrics(
  [
    { id: "e1", entryType: "ISSUE", fineGoldUg: 22_936_640 },
    {
      id: "e2",
      entryType: "CORRECTION",
      fineGoldUg: 100_000,
      correctsEntryId: "e1",
      adjustmentDirection: "ADD",
    },
    { id: "e3", entryType: "RETURN_FINISHED", fineGoldUg: 20_000_000 },
    { id: "e4", entryType: "RETURN_SCRAP", fineGoldUg: 1_500_000 },
    { id: "e5", entryType: "RETURN_SCRAP", fineGoldUg: 500_000 },
    { id: "e6", entryType: "REFINER_CREDIT", fineGoldUg: 450_000 },
  ],
  450, // 4.50%
  new Set(["e5"]) // e5 already allocated to refiner batch -> excluded from RETURN_SCRAP
);
assert.equal(settlement.issuedFineUg, 23_036_640);
assert.equal(settlement.returnedFineUg, 21_500_000);
assert.equal(settlement.refinerCreditFineUg, 450_000);
assert.equal(settlement.actualLossFineUg, 1_086_640);

// 4. Refiner largest-remainder exact conservation
const allocs = computeRefinerAllocations(100, [
  { orderId: "order-b", eligibleScrapFineUg: 1 },
  { orderId: "order-a", eligibleScrapFineUg: 1 },
  { orderId: "order-c", eligibleScrapFineUg: 1 },
]);
const totalAllocated = allocs.reduce((s, a) => s + a.allocatedFineGoldUg, 0);
assert.equal(totalAllocated, 100);
// 33 + 33 + 33 = 99, remainder 1 goes to order-a (tie-break ascending)
assert.equal(allocs.find((a) => a.orderId === "order-a")?.allocatedFineGoldUg, 34);
assert.equal(allocs.find((a) => a.orderId === "order-b")?.allocatedFineGoldUg, 33);
assert.equal(allocs.find((a) => a.orderId === "order-c")?.allocatedFineGoldUg, 33);

console.log("All gold-math BigInt tests passed!");
