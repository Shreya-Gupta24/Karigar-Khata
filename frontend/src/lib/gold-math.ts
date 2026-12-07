export const MICROGRAMS_PER_GRAM = 1_000_000n;

export type LedgerBucketEntry = {
  id: string;
  entryType:
    | "ISSUE"
    | "RETURN_FINISHED"
    | "RETURN_SCRAP"
    | "REFINER_CREDIT"
    | "CORRECTION";
  fineGoldUg: number;
  correctsEntryId?: string | null;
  adjustmentDirection?: "ADD" | "SUBTRACT" | null;
};

export type SettlementMetrics = {
  issuedFineUg: number;
  returnedFineUg: number;
  refinerCreditFineUg: number;
  allowedWastageFineUg: number;
  actualLossFineUg: number;
  excessGapFineUg: number;
  withinWastage: boolean;
  formatted: {
    issuedGrams: string;
    returnedGrams: string;
    refinerCreditGrams: string;
    allowedWastageGrams: string;
    actualLossGrams: string;
    excessGapGrams: string;
  };
};

export type ScrapContributionInput = {
  orderId: string;
  eligibleScrapFineUg: number;
  sourceScrapEntryId?: string | null;
};

export type RefinerAllocationResult = {
  orderId: string;
  eligibleScrapFineUg: number;
  allocatedFineGoldUg: number;
  sourceScrapEntryId: string | null;
};

/**
 * Computes net gold weight in integer micrograms using BigInt.
 */
export function computeNetGoldUg(
  grossWeightUg: number | bigint,
  nonGoldWeightUg: number | bigint = 0
): number {
  const gross = BigInt(grossWeightUg);
  const nonGold = BigInt(nonGoldWeightUg);
  if (gross < 0n || nonGold < 0n) {
    throw new Error("Weights cannot be negative");
  }
  const net = gross - nonGold;
  if (net < 0n) {
    throw new Error("Non-gold weight cannot exceed gross weight");
  }
  return Number(net);
}

/**
 * Computes fine gold equivalent in integer micrograms using BIS fineness (ppt) and BigInt rounding.
 * Formula: floor((net_ug * purity_fineness_ppt + 500) / 1000)
 */
export function computeFineGoldUg(
  netGoldUg: number | bigint,
  purityFinenessPpt: number | bigint
): number {
  const net = BigInt(netGoldUg);
  const ppt = BigInt(purityFinenessPpt);
  if (net < 0n) {
    throw new Error("Net gold weight cannot be negative");
  }
  if (ppt <= 0n || ppt > 1000n) {
    throw new Error("Purity fineness (ppt) must be between 1 and 1000");
  }
  const fine = (net * ppt + 500n) / 1000n;
  return Number(fine);
}

/**
 * Formats integer micrograms to a 4-decimal gram string using BigInt arithmetic only.
 * Example: 25040000 -> "25.0400"
 */
export function formatMicrogramsToGrams(ug: number | bigint): string {
  const val = BigInt(ug);
  const sign = val < 0n ? "-" : "";
  const abs = val < 0n ? -val : val;
  const roundedTenThousandths = (abs + 50n) / 100n;
  const whole = roundedTenThousandths / 10000n;
  const frac = (roundedTenThousandths % 10000n).toString().padStart(4, "0");
  return `${sign}${whole.toString()}.${frac}`;
}

/**
 * Parses a decimal gram string or number into integer micrograms without floating-point drift.
 */
export function gramsStringToMicrograms(input: string | number): number {
  const raw = typeof input === "number" ? input.toString() : input.trim();
  if (!/^-?\d+(\.\d+)?$/.test(raw)) {
    throw new Error(`Invalid gram value: "${raw}"`);
  }
  const isNegative = raw.startsWith("-");
  const unsigned = isNegative ? raw.slice(1) : raw;
  const [wholePart, fracPart = ""] = unsigned.split(".");
  const paddedFrac = (fracPart + "000000").slice(0, 6);
  const total = BigInt(wholePart) * MICROGRAMS_PER_GRAM + BigInt(paddedFrac);
  return Number(isNegative ? -total : total);
}

/**
 * Computes deterministic fine-gold settlement reconciliation for an order's confirmed ledger entries.
 * Unrefined RETURN_SCRAP entries are credited directly only if not referenced by a refiner allocation.
 */
export function computeSettlementMetrics(
  confirmedEntries: LedgerBucketEntry[],
  agreedWastageBps: number,
  allocatedSourceScrapEntryIds: Set<string> = new Set()
): SettlementMetrics {
  const entryMap = new Map<string, LedgerBucketEntry>();
  for (const entry of confirmedEntries) {
    entryMap.set(entry.id, entry);
  }

  let issued = 0n;
  let returned = 0n;
  let refiner = 0n;

  const applyToBucket = (
    bucket: "ISSUE" | "RETURN_FINISHED" | "RETURN_SCRAP" | "REFINER_CREDIT",
    deltaUg: bigint,
    entryId: string
  ) => {
    if (bucket === "ISSUE") {
      issued += deltaUg;
    } else if (bucket === "RETURN_FINISHED") {
      returned += deltaUg;
    } else if (bucket === "RETURN_SCRAP") {
      if (!allocatedSourceScrapEntryIds.has(entryId)) {
        returned += deltaUg;
      }
    } else if (bucket === "REFINER_CREDIT") {
      refiner += deltaUg;
    }
  };

  for (const entry of confirmedEntries) {
    const fine = BigInt(entry.fineGoldUg);
    if (entry.entryType !== "CORRECTION") {
      applyToBucket(entry.entryType, fine, entry.id);
      continue;
    }

    if (!entry.correctsEntryId || !entry.adjustmentDirection) {
      continue;
    }
    const parent = entryMap.get(entry.correctsEntryId);
    if (!parent || parent.entryType === "CORRECTION") {
      continue;
    }
    const signedDelta = entry.adjustmentDirection === "ADD" ? fine : -fine;
    applyToBucket(parent.entryType, signedDelta, parent.id);
  }

  const bps = BigInt(agreedWastageBps);
  const allowedWastage = (issued * bps + 5000n) / 10000n;
  const actualLoss = issued - (returned + refiner);
  const withinWastage = actualLoss <= allowedWastage;
  const excessGap = actualLoss > allowedWastage ? actualLoss - allowedWastage : 0n;

  return {
    issuedFineUg: Number(issued),
    returnedFineUg: Number(returned),
    refinerCreditFineUg: Number(refiner),
    allowedWastageFineUg: Number(allowedWastage),
    actualLossFineUg: Number(actualLoss),
    excessGapFineUg: Number(excessGap),
    withinWastage,
    formatted: {
      issuedGrams: formatMicrogramsToGrams(issued),
      returnedGrams: formatMicrogramsToGrams(returned),
      refinerCreditGrams: formatMicrogramsToGrams(refiner),
      allowedWastageGrams: formatMicrogramsToGrams(allowedWastage),
      actualLossGrams: formatMicrogramsToGrams(actualLoss),
      excessGapGrams: formatMicrogramsToGrams(excessGap),
    },
  };
}

/**
 * Allocates recovered refiner fine gold across orders using the BigInt largest-remainder method.
 * Guarantees exact microgram conservation: sum(allocatedFineGoldUg) === recoveredFineGoldUg.
 */
export function computeRefinerAllocations(
  recoveredFineGoldUg: number | bigint,
  contributions: ScrapContributionInput[]
): RefinerAllocationResult[] {
  const recovered = BigInt(recoveredFineGoldUg);
  if (recovered < 0n) {
    throw new Error("Recovered fine gold cannot be negative");
  }
  if (contributions.length === 0) {
    return [];
  }

  const totalEligible = contributions.reduce(
    (acc, item) => acc + BigInt(item.eligibleScrapFineUg),
    0n
  );

  if (totalEligible <= 0n) {
    return contributions.map((c) => ({
      orderId: c.orderId,
      eligibleScrapFineUg: c.eligibleScrapFineUg,
      allocatedFineGoldUg: 0,
      sourceScrapEntryId: c.sourceScrapEntryId ?? null,
    }));
  }

  const items = contributions.map((c, idx) => {
    const eligible = BigInt(c.eligibleScrapFineUg);
    const numerator = recovered * eligible;
    const floorShare = numerator / totalEligible;
    const remainder = numerator % totalEligible;
    return {
      idx,
      orderId: c.orderId,
      eligibleScrapFineUg: c.eligibleScrapFineUg,
      sourceScrapEntryId: c.sourceScrapEntryId ?? null,
      floorShare,
      remainder,
    };
  });

  const floorSum = items.reduce((acc, item) => acc + item.floorShare, 0n);
  let leftover = recovered - floorSum;

  const sortedByRemainder = [...items].sort((a, b) => {
    if (b.remainder > a.remainder) return 1;
    if (b.remainder < a.remainder) return -1;
    return a.orderId.localeCompare(b.orderId);
  });

  const bonusSet = new Set<number>();
  for (const item of sortedByRemainder) {
    if (leftover <= 0n) break;
    bonusSet.add(item.idx);
    leftover -= 1n;
  }

  return items.map((item) => ({
    orderId: item.orderId,
    eligibleScrapFineUg: item.eligibleScrapFineUg,
    allocatedFineGoldUg: Number(
      item.floorShare + (bonusSet.has(item.idx) ? 1n : 0n)
    ),
    sourceScrapEntryId: item.sourceScrapEntryId,
  }));
}
