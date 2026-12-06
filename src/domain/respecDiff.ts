import ascendancyNodes from "../data/ascendancy-nodes.json" with { type: "json" };
import goldRespecPrices from "../data/gold-respec.json" with { type: "json" };

export type RespecDiff = {
  refund: number[];
  allocate: number[];
  regretCost: number;
  ascendancyRefunds: number;
  level?: number;
  goldCost?: number | null;
};

const ASCENDANCY_REFUND_POINTS = 5;
const snapshotAscendancy = new Set(ascendancyNodes as number[]);
const snapshotGold = goldRespecPrices as number[];

export function goldRespecPerPoint(level: number, prices: readonly number[] = snapshotGold): number | null {
  if (!Number.isInteger(level) || level < 1 || level > prices.length) return null;
  const price = prices[level - 1];
  return Number.isInteger(price) && price > 0 ? price : null;
}

export function respecDiff(
  fromNodes: readonly number[],
  toNodes: readonly number[],
  ascendancyIds: ReadonlySet<number> = snapshotAscendancy,
  level?: number,
): RespecDiff {
  const from = uniqueSorted(fromNodes);
  const to = new Set(uniqueSorted(toNodes));
  const refund = from.filter((id) => !to.has(id));
  const allocate = uniqueSorted(toNodes).filter((id) => !new Set(from).has(id));
  let regretCost = 0;
  let ascendancyRefunds = 0;
  for (const id of refund) {
    if (ascendancyIds.has(id)) {
      regretCost += ASCENDANCY_REFUND_POINTS;
      ascendancyRefunds += 1;
    } else {
      regretCost += 1;
    }
  }
  const diff = { refund, allocate, regretCost, ascendancyRefunds };
  if (level === undefined) return diff;
  const perPoint = goldRespecPerPoint(level);
  return { ...diff, level, goldCost: perPoint === null ? null : regretCost * perPoint };
}

export function formatRespecDiff(diff: RespecDiff): string {
  const refundIds = diff.refund.length > 0 ? ` (${diff.refund.join(", ")})` : "";
  const base = `Refund ${diff.refund.length}${refundIds}, allocate ${diff.allocate.length}, regret cost ${diff.regretCost}.`;
  const withAscendancy = diff.ascendancyRefunds > 0 ? `${base} Ascendancy nodes cost 5.` : base;
  if (diff.level === undefined) return withAscendancy;
  if (diff.goldCost == null) return `${withAscendancy} No gold price for this level.`;
  return `${withAscendancy} Gold cost ${diff.goldCost} at level ${diff.level}.`;
}

function uniqueSorted(ids: readonly number[]): number[] {
  return [...new Set(ids)].sort((left, right) => left - right);
}
