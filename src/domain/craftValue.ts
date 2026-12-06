export class InvalidCraftChance extends Error {
  constructor() {
    super("Success chance must be above 0 and at most 1.");
    this.name = "InvalidCraftChance";
  }
}

export class InvalidCraftCost extends Error {
  constructor() {
    super("Attempt cost must be zero or greater.");
    this.name = "InvalidCraftCost";
  }
}

export type CraftEstimate = { attempts: number; expectedCost: number };

export type NamedCost = { currency: string; amount: number };

export function craftingExpectedValue(costPerAttempt: number, successChance: number): CraftEstimate {
  if (!Number.isFinite(costPerAttempt) || costPerAttempt < 0) throw new InvalidCraftCost();
  if (!Number.isFinite(successChance) || successChance <= 0 || successChance > 1) throw new InvalidCraftChance();
  const attempts = 1 / successChance;
  return { attempts, expectedCost: costPerAttempt * attempts };
}

export function expectedCurrencyCosts(
  costs: readonly NamedCost[],
  successChance: number,
): { attempts: number; costs: NamedCost[] } {
  const { attempts } = craftingExpectedValue(0, successChance);
  return {
    attempts,
    costs: costs.map((cost) => ({ currency: cost.currency, amount: cost.amount * attempts })),
  };
}

export type CraftMethod = "chaos" | "essence" | "fossil" | "harvest" | "metacraft";

export type WeightedAffix = {
  id: string;
  kind: "prefix" | "suffix";
  weight: number;
  tags: readonly string[];
};

export type MethodHit = {
  method: CraftMethod;
  pool: readonly WeightedAffix[];
  targetId: string;
  tagMultipliers?: Readonly<Record<string, number>>;
  guaranteedIds?: readonly string[];
  lock?: "prefixes" | "suffixes";
};

export function methodHitChance(input: MethodHit): number {
  if (input.method === "essence" && (input.guaranteedIds === undefined || input.guaranteedIds.length === 0)) {
    throw new InvalidCraftChance();
  }
  if (input.method === "metacraft" && input.lock === undefined) throw new InvalidCraftChance();
  if (input.method === "essence" && input.guaranteedIds?.includes(input.targetId)) return 1;
  if (input.method === "metacraft" && lockedOut(input.targetId, input.pool, input.lock)) return 0;

  const multipliers = input.method === "fossil" || input.method === "harvest" ? input.tagMultipliers : undefined;
  const pool =
    input.method === "essence"
      ? input.pool.filter((mod) => !input.guaranteedIds?.includes(mod.id))
      : input.method === "metacraft"
        ? input.pool.filter((mod) => !kindLocked(mod.kind, input.lock))
        : input.pool;
  return weightRatio(pool, input.targetId, multipliers);
}

function kindLocked(kind: WeightedAffix["kind"], lock: MethodHit["lock"]): boolean {
  return (lock === "prefixes" && kind === "prefix") || (lock === "suffixes" && kind === "suffix");
}

function lockedOut(targetId: string, pool: readonly WeightedAffix[], lock: MethodHit["lock"]): boolean {
  const target = pool.find((mod) => mod.id === targetId);
  return target !== undefined && kindLocked(target.kind, lock);
}

function adjustedWeight(mod: WeightedAffix, multipliers: MethodHit["tagMultipliers"]): number {
  if (!Number.isFinite(mod.weight) || mod.weight < 0) throw new InvalidCraftChance();
  let weight = mod.weight;
  if (!multipliers) return weight;
  for (const tag of mod.tags) {
    const factor = multipliers[tag];
    if (factor === undefined) continue;
    if (!Number.isFinite(factor) || factor < 0) throw new InvalidCraftChance();
    weight *= factor;
  }
  return weight;
}

function weightRatio(
  pool: readonly WeightedAffix[],
  targetId: string,
  multipliers: MethodHit["tagMultipliers"],
): number {
  const weighted = pool.map((mod) => ({ mod, weight: adjustedWeight(mod, multipliers) }));
  const target = weighted.find((entry) => entry.mod.id === targetId);
  if (!target || target.weight <= 0) throw new InvalidCraftChance();
  const total = weighted
    .filter((entry) => entry.mod.kind === target.mod.kind && entry.weight > 0)
    .reduce((sum, entry) => sum + entry.weight, 0);
  if (!(total > 0)) throw new InvalidCraftChance();
  return target.weight / total;
}

export function craftedOutcomeTexts(lines: readonly { text: string; crafted?: boolean }[]): string[] {
  return lines.filter((line) => line.crafted === true).map((line) => line.text);
}
