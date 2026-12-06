import { matchBenchCraft } from "./benchCraft";
import {
  affixCap,
  currentSpawnWeight,
  firstWeight,
  modDomainForBase,
  tagWeight,
  itemTags,
  type AffixSide,
  type CatalogBase,
  type CatalogMod,
  type InfluenceChoice,
  type WeightEntry,
} from "./craftPlan";
import { expectedCurrencyCosts, methodHitChance, type WeightedAffix } from "./craftValue";
import { normalizeModText } from "./normalize.ts";

export type CostLine = { currency: string; amount: number };

export type PoolMod = WeightedAffix & { groups: readonly string[] };

export type ChainStep = { modId: string; currency: string; chance: number };

export type ExactChain = { steps: ChainStep[]; costs: CostLine[] };

const ALTERATION = "Orb of Alteration";
const AUGMENTATION = "Orb of Augmentation";
const REGAL = "Regal Orb";
const EXALT = "Exalted Orb";
const CHAOS = "Chaos Orb";
export const FOSSIL_CURRENCY = "Fossil";

export function costUnit(currency: string): string {
  return currency === FOSSIL_CURRENCY ? "fossils" : currency;
}

export function restartCosts(steps: readonly { currency: string; chance: number }[]): CostLine[] {
  let totals: CostLine[] = [];
  for (const step of steps) {
    if (!(step.chance > 0)) return [];
    const next = totals.map((cost) => ({ currency: cost.currency, amount: cost.amount / step.chance }));
    const existing = next.find((cost) => cost.currency === step.currency);
    if (existing) existing.amount += 1 / step.chance;
    else next.push({ currency: step.currency, amount: 1 / step.chance });
    totals = next;
  }
  return totals;
}

export function exactChain(input: {
  desiredIds: readonly string[];
  poolAfter: (keptIds: readonly string[]) => readonly PoolMod[];
  jewel?: boolean;
}): ExactChain | null {
  const initial = positivePool(input.poolAfter([]));
  const desired = initial.filter((mod) => input.desiredIds.includes(mod.id));
  if (desired.length === 0) return null;
  const cap = affixCap(input.jewel === true);
  const limited = limitToCap(desired, cap.prefix, cap.suffix);
  const prefixes = limited.filter((mod) => mod.kind === "prefix");
  const suffixes = limited.filter((mod) => mod.kind === "suffix");
  const chanceOn = (mod: PoolMod, pool: readonly PoolMod[]) => {
    try {
      return methodHitChance({ method: "chaos", pool: positivePool(pool), targetId: mod.id });
    } catch {
      return 0;
    }
  };

  let alteration: PoolMod;
  let augmentation: PoolMod | null = null;
  if (prefixes.length > 0 && suffixes.length > 0) {
    alteration = rarest(limited, initial, chanceOn);
    const other = alteration.kind === "prefix" ? suffixes : prefixes;
    const afterAlt = positivePool(input.poolAfter([alteration.id]));
    augmentation = easiest(other, afterAlt, chanceOn);
  } else {
    alteration = rarest(prefixes.length > 0 ? prefixes : suffixes, initial, chanceOn);
  }

  const steps: ChainStep[] = [
    { modId: alteration.id, currency: ALTERATION, chance: chanceOn(alteration, initial) },
  ];
  const kept = [alteration.id];
  if (augmentation) {
    const afterAlt = positivePool(input.poolAfter(kept));
    steps.push({ modId: augmentation.id, currency: AUGMENTATION, chance: chanceOn(augmentation, afterAlt) });
    kept.push(augmentation.id);
  }

  const rest = limited.filter((mod) => !kept.includes(mod.id));
  const ordered: PoolMod[] = [];
  const rolling = [...rest];
  while (rolling.length > 0) {
    const pool = positivePool(input.poolAfter([...kept, ...ordered.map((mod) => mod.id)]));
    const next = rarest(rolling, pool, chanceOn);
    ordered.push(next);
    const index = rolling.findIndex((mod) => mod.id === next.id);
    if (index >= 0) rolling.splice(index, 1);
  }
  ordered.forEach((mod, index) => {
    const before = [...kept, ...ordered.slice(0, index).map((item) => item.id)];
    const pool = positivePool(input.poolAfter(before));
    steps.push({
      modId: mod.id,
      currency: index === 0 ? REGAL : EXALT,
      chance: chanceOn(mod, pool),
    });
  });

  return { steps, costs: restartCosts(steps) };
}

function positivePool(pool: readonly PoolMod[]): PoolMod[] {
  return pool.filter((mod) => mod.weight > 0);
}

function limitToCap(mods: readonly PoolMod[], prefixCap: number, suffixCap: number): PoolMod[] {
  let prefixes = 0;
  let suffixes = 0;
  const kept: PoolMod[] = [];
  for (const mod of mods) {
    if (mod.kind === "prefix" && prefixes >= prefixCap) continue;
    if (mod.kind === "suffix" && suffixes >= suffixCap) continue;
    if (mod.kind === "prefix") prefixes += 1;
    else suffixes += 1;
    kept.push(mod);
  }
  return kept;
}

function rarest(
  mods: readonly PoolMod[],
  pool: readonly PoolMod[],
  chanceOn: (mod: PoolMod, pool: readonly PoolMod[]) => number,
): PoolMod {
  return [...mods].sort((left, right) => chanceOn(left, pool) - chanceOn(right, pool) || left.id.localeCompare(right.id))[0]!;
}

function easiest(
  mods: readonly PoolMod[],
  pool: readonly PoolMod[],
  chanceOn: (mod: PoolMod, pool: readonly PoolMod[]) => number,
): PoolMod {
  return [...mods].sort((left, right) => chanceOn(right, pool) - chanceOn(left, pool) || left.id.localeCompare(right.id))[0]!;
}

export function adjustedFossilWeight(
  weight: number,
  modTags: readonly string[],
  entries: readonly WeightEntry[],
): number {
  let product = 1;
  for (const entry of entries) {
    if (!modTags.includes(entry.tag)) continue;
    product *= entry.weight / 100;
  }
  return weight * product;
}

type RollMod = {
  id: string;
  kind: AffixSide;
  weight: number;
  groups: readonly string[];
};

export function wholeItemChance(input: {
  desiredIds: readonly string[];
  prefixSlots: number;
  suffixSlots: number;
  poolFor: (keptIds: readonly string[]) => readonly RollMod[];
}): number {
  const desired = [...input.desiredIds].sort();
  if (desired.length === 0) return 1;
  const memo = new Map<string, number>();

  function solve(prefixSlots: number, suffixSlots: number, missing: readonly string[]): number {
    if (missing.length === 0) return 1;
    const key = `${prefixSlots}|${suffixSlots}|${missing.join(",")}`;
    const cached = memo.get(key);
    if (cached !== undefined) return cached;

    const missingSet = new Set(missing);
    const kept = desired.filter((id) => !missingSet.has(id));
    const available = input.poolFor(kept).filter((mod) => mod.weight > 0 && !kept.includes(mod.id));
    const byId = new Map(available.map((mod) => [mod.id, mod]));
    let needPrefix = 0;
    let needSuffix = 0;
    const missingGroups = new Set<string>();
    for (const id of missing) {
      const mod = byId.get(id);
      if (!mod) {
        memo.set(key, 0);
        return 0;
      }
      if (mod.kind === "prefix") needPrefix += 1;
      else needSuffix += 1;
      for (const group of mod.groups) missingGroups.add(group);
    }
    if (needPrefix > prefixSlots || needSuffix > suffixSlots) {
      memo.set(key, 0);
      return 0;
    }

    let targetWeight = 0;
    const targets: RollMod[] = [];
    let failWeight = 0;
    let fillerPrefix = 0;
    let fillerSuffix = 0;
    for (const mod of available) {
      if (mod.kind === "prefix" && prefixSlots === 0) continue;
      if (mod.kind === "suffix" && suffixSlots === 0) continue;
      if (missingSet.has(mod.id)) {
        targets.push(mod);
        targetWeight += mod.weight;
        continue;
      }
      if (mod.groups.some((group) => missingGroups.has(group))) {
        failWeight += mod.weight;
        continue;
      }
      if (mod.kind === "prefix") fillerPrefix += mod.weight;
      else fillerSuffix += mod.weight;
    }
    const total = targetWeight + failWeight + fillerPrefix + fillerSuffix;
    if (!(total > 0)) {
      memo.set(key, 0);
      return 0;
    }
    let success = 0;
    for (const target of targets) {
      const nextMissing = missing.filter((id) => id !== target.id);
      success +=
        target.weight *
        solve(target.kind === "prefix" ? prefixSlots - 1 : prefixSlots, target.kind === "suffix" ? suffixSlots - 1 : suffixSlots, nextMissing);
    }
    if (fillerPrefix > 0) success += fillerPrefix * solve(prefixSlots - 1, suffixSlots, missing);
    if (fillerSuffix > 0) success += fillerSuffix * solve(prefixSlots, suffixSlots - 1, missing);
    const value = success / total;
    memo.set(key, value);
    return value;
  }

  return solve(input.prefixSlots, input.suffixSlots, desired);
}

export function fossilPaths(input: {
  pool: readonly WeightedAffix[];
  desiredIds: readonly string[];
  prefixCount: number;
  suffixCount: number;
  fossils: readonly { name: string; positive: readonly WeightEntry[]; negative: readonly WeightEntry[] }[];
}): { fossil: string; chance: number }[] {
  const rows: { fossil: string; chance: number }[] = [];
  for (const fossil of input.fossils) {
    if (fossil.name.length === 0) continue;
    const entries = [...fossil.positive, ...fossil.negative];
    const adjusted: RollMod[] = input.pool.map((mod) => ({
      id: mod.id,
      kind: mod.kind,
      weight: adjustedFossilWeight(mod.weight, mod.tags, entries),
      groups: [mod.id],
    }));
    const zeroed = input.desiredIds.some((id) => {
      const mod = adjusted.find((item) => item.id === id);
      return !mod || !(mod.weight > 0);
    });
    if (zeroed) continue;
    const chance = wholeItemChance({
      desiredIds: input.desiredIds,
      prefixSlots: input.prefixCount,
      suffixSlots: input.suffixCount,
      poolFor: (kept) => adjusted.filter((mod) => !kept.includes(mod.id) && mod.weight > 0),
    });
    if (chance > 0) rows.push({ fossil: fossil.name, chance });
  }
  return rows;
}

export type BenchAttachment = {
  matched: readonly { text: string; costs: readonly CostLine[] }[];
  unmatched: readonly string[];
  multimod: { text: string; costs: readonly CostLine[] } | null;
};

export function attachBenchCrafts<T extends { id: string; label: string; chance: number; costs: readonly CostLine[] }>(
  paths: readonly T[],
  bench: BenchAttachment,
): { paths: T[]; unmatched: string[] } {
  const extra = [...bench.matched.flatMap((craft) => craft.costs), ...(bench.multimod?.costs ?? [])];
  return {
    unmatched: [...bench.unmatched],
    paths: paths.map((path) => ({ ...path, costs: mergeCosts(path.costs, extra) })),
  };
}

export function bestCraftPath(
  paths: readonly { id: string; chance: number; costs: readonly CostLine[] }[],
  prices: Readonly<Record<string, number | null>>,
): { bestId: string | null; missingPrices: string[] } {
  const compared = paths.filter((path) => path.chance > 0);
  const currencies = [...new Set(compared.flatMap((path) => path.costs.map((cost) => cost.currency)))].sort();
  const missingPrices = currencies.filter((currency) => {
    const price = prices[currency];
    return price === null || price === undefined || !Number.isFinite(price);
  });
  if (missingPrices.length > 0 || compared.length === 0) return { bestId: null, missingPrices };
  let bestId: string | null = null;
  let bestSum = Number.POSITIVE_INFINITY;
  for (const path of compared) {
    const sum = path.costs.reduce((total, cost) => total + cost.amount * (prices[cost.currency] ?? 0), 0);
    if (sum < bestSum) {
      bestSum = sum;
      bestId = path.id;
    }
  }
  return { bestId, missingPrices: [] };
}

export type CraftPath = {
  id: string;
  label: string;
  chance: number;
  costs: CostLine[];
  steps: ChainStep[];
};

export type FossilDef = {
  name: string;
  positive: WeightEntry[];
  negative: WeightEntry[];
};

export type EssenceDef = {
  name: string;
  level: number | null;
  mods: Record<string, string>;
};

export type BenchOption = {
  text: string;
  side: AffixSide | null;
  itemClasses: string[];
  costs: CostLine[];
  min: number | null;
  max: number | null;
  tags?: string[];
};

const DEFENCE_PROVIDERS: Record<string, readonly string[]> = {
  armour: ["str_armour", "str_dex_armour", "str_int_armour", "str_dex_int_armour"],
  evasion: ["dex_armour", "str_dex_armour", "dex_int_armour", "str_dex_int_armour"],
  energy_shield: ["int_armour", "str_int_armour", "dex_int_armour", "str_dex_int_armour"],
};

export function benchOptionFitsBase(option: { tags?: readonly string[] }, baseTags: readonly string[]): boolean {
  const present = new Set(baseTags);
  for (const tag of option.tags ?? []) {
    const providers = DEFENCE_PROVIDERS[tag];
    if (!providers) continue;
    if (!providers.some((provider) => present.has(provider))) return false;
  }
  return true;
}

export type PlanSelection = {
  mod: CatalogMod;
  fractured: boolean;
  crafted: boolean;
};

export function planCraftPaths(source: {
  base: CatalogBase;
  itemLevel: number;
  fractured: boolean;
  influences: readonly InfluenceChoice[];
  mods: readonly CatalogMod[];
  selected: readonly PlanSelection[];
  fossils: readonly FossilDef[];
  essences: readonly EssenceDef[];
  benchOptions: readonly BenchOption[];
  crafted: readonly { text: string; side: AffixSide | null; costs: readonly CostLine[] }[];
  unmatchedCrafted: readonly string[];
}): { paths: CraftPath[]; notes: string[] } {
  const activeTags = itemTags(
    source.base.tags,
    source.influences,
    source.selected.flatMap((mod) => mod.mod.addedTags),
  );
  const domain = modDomainForBase(source.base);
  const baseTags = itemTags(source.base.tags, [], [], source.base.influenceTags);
  const input = {
    ...source,
    mods: source.mods.filter(
      (mod) =>
        source.selected.some((selected) => selected.mod.id === mod.id) ||
        (mod.domain === "delve" && tagWeight(mod, baseTags) > 0) ||
        (mod.domain === domain && (firstWeight(mod.spawnWeights, activeTags) ?? 0) > 0),
    ),
  };
  const notes: string[] = [];
  if (input.fractured && input.influences.length > 0) {
    return { paths: [], notes: ["A fractured item cannot also be influenced."] };
  }
  if (input.fractured && !input.selected.some((mod) => mod.fractured)) {
    return { paths: [], notes: ["The fractured mod is unknown."] };
  }

  const natural = input.selected.filter((mod) => !mod.crafted);
  const fracturedMods = natural.filter((mod) => mod.fractured);
  const rolling = natural.filter((mod) => !mod.fractured);
  const prefixCount = natural.filter((mod) => mod.mod.side === "prefix").length;
  const suffixCount = natural.filter((mod) => mod.mod.side === "suffix").length;
  const prefixSlots = prefixCount - fracturedMods.filter((mod) => mod.mod.side === "prefix").length;
  const suffixSlots = suffixCount - fracturedMods.filter((mod) => mod.mod.side === "suffix").length;
  const countLabel = countText(prefixCount, suffixCount);
  const paths: CraftPath[] = [];

  if (!input.fractured && rolling.length > 0) {
    const chain = exactChain({
      desiredIds: rolling.map((mod) => mod.mod.id),
      jewel: input.base.jewel,
      poolAfter: (kept) => weightedPool(input, kept, []),
    });
    if (chain && chain.steps.length > 0) {
      const chance = chain.steps.reduce((product, step) => product * step.chance, 1);
      paths.push({ id: "exact", label: "exact", chance, costs: chain.costs, steps: chain.steps });
    }
  }

  if (rolling.length > 0 && prefixSlots >= 0 && suffixSlots >= 0) {
    const chaosChance = rollChance(input, rolling.map((mod) => mod.mod.id), fracturedMods, prefixSlots, suffixSlots, []);
    if (chaosChance > 0) {
      paths.push(currencyPath("chaos", `Chaos, ${countLabel}`, chaosChance, [{ currency: CHAOS, amount: 1 }]));
    }
    for (const fossil of input.fossils) {
      if (fossil.name.length === 0) continue;
      const entries = [...fossil.positive, ...fossil.negative];
      if (entries.length === 0) continue;
      if (rolling.some((mod) => adjustedFossilWeight(1, mod.mod.tags, entries) === 0)) continue;
      const chance = rollChance(input, rolling.map((mod) => mod.mod.id), fracturedMods, prefixSlots, suffixSlots, entries);
      if (chance > 0) {
        paths.push(
          currencyPath(`fossil:${fossil.name}`, `${fossil.name}, ${countLabel}`, chance, [
            { currency: FOSSIL_CURRENCY, amount: 1 },
          ]),
        );
      }
    }
    for (const essence of input.essences) {
      if (essence.level === null || input.itemLevel < essence.level) continue;
      const modId = essence.mods[input.base.itemClass];
      const guaranteed = rolling.find((mod) => mod.mod.id === modId);
      if (!guaranteed) continue;
      const others = rolling.filter((mod) => mod.mod.id !== guaranteed.mod.id);
      const slots = {
        prefix: prefixSlots - (guaranteed.mod.side === "prefix" ? 1 : 0),
        suffix: suffixSlots - (guaranteed.mod.side === "suffix" ? 1 : 0),
      };
      const chance =
        others.length === 0
          ? 1
          : rollChance(input, others.map((mod) => mod.mod.id), [...fracturedMods, guaranteed], slots.prefix, slots.suffix, []);
      if (chance > 0) {
        paths.push(currencyPath(`essence:${essence.name}`, `${essence.name}, ${countLabel}`, chance, [{ currency: essence.name, amount: 1 }]));
      }
    }
  }

  const cap = affixCap(input.base.jewel);
  const openPrefix = cap.prefix - fracturedMods.filter((mod) => mod.mod.side === "prefix").length;
  const openSuffix = cap.suffix - fracturedMods.filter((mod) => mod.mod.side === "suffix").length;
  if (
    input.fractured &&
    rolling.length > 0 &&
    rolling.filter((mod) => mod.mod.side === "prefix").length <= openPrefix &&
    rolling.filter((mod) => mod.mod.side === "suffix").length <= openSuffix
  ) {
    const exalt = bestExaltOrder(input, rolling.map((mod) => mod.mod.id), fracturedMods, openPrefix, openSuffix);
    if (exalt && exalt.chance > 0) {
      paths.push({
        id: "exalt",
        label: "Exalt fill",
        chance: exalt.chance,
        costs: [{ currency: EXALT, amount: 1 / exalt.chance }],
        steps: exalt.steps,
      });
    }
  }

  const lock = lockPath(input, natural, fracturedMods, rolling);
  if (lock) paths.push(lock);

  const multimod =
    input.crafted.length >= 2 ? (input.benchOptions.find((option) => isMultimod(option.text)) ?? null) : null;
  if (input.crafted.length >= 2 && !multimod) notes.push("Can have up to 3 Crafted Modifiers");
  const suffixUsers =
    natural.filter((mod) => mod.mod.side === "suffix").length +
    input.crafted.filter((craft) => craft.side === "suffix").length +
    (multimod ? 1 : 0);
  if (multimod && suffixUsers > cap.suffix) {
    notes.push("Can have up to 3 Crafted Modifiers needs a free suffix slot.");
  }
  for (const line of input.unmatchedCrafted) notes.push(line);
  const benchExtra = [
    ...input.crafted.flatMap((craft) => craft.costs),
    ...(multimod && suffixUsers <= cap.suffix ? multimod.costs : []),
  ];
  const withBench = paths.map((path) => ({ ...path, costs: mergeCosts(path.costs, benchExtra) }));
  if (withBench.length === 0 && benchExtra.length > 0) {
    withBench.push({ id: "bench", label: "Bench", chance: 1, costs: mergeCosts([], benchExtra), steps: [] });
  }
  return { paths: withBench.filter((path) => path.chance > 0), notes };
}

function currencyPath(id: string, label: string, chance: number, costs: CostLine[]): CraftPath {
  const expected = expectedCurrencyCosts(costs, chance);
  return { id, label, chance, costs: expected.costs, steps: [] };
}

function rollChance(
  input: {
    base: CatalogBase;
    influences: readonly InfluenceChoice[];
    mods: readonly CatalogMod[];
  },
  desiredIds: readonly string[],
  kept: readonly PlanSelection[],
  prefixSlots: number,
  suffixSlots: number,
  fossilEntries: readonly WeightEntry[],
): number {
  return wholeItemChance({
    desiredIds,
    prefixSlots,
    suffixSlots,
    poolFor: (keptIds) => {
      const keptMods = [
        ...kept.map((mod) => mod.mod),
        ...keptIds.map((id) => input.mods.find((mod) => mod.id === id)).filter((mod): mod is CatalogMod => mod !== undefined),
      ];
      return weightedPool(
        { base: input.base, influences: input.influences, mods: input.mods },
        keptMods.map((mod) => mod.id),
        fossilEntries,
      );
    },
  });
}

function weightedPool(
  input: { base: CatalogBase; influences: readonly InfluenceChoice[]; mods: readonly CatalogMod[] },
  keptIds: readonly string[],
  fossilEntries: readonly WeightEntry[],
): PoolMod[] {
  const kept = keptIds
    .map((id) => input.mods.find((mod) => mod.id === id))
    .filter((mod): mod is CatalogMod => mod !== undefined);
  const blocked = new Set(kept.flatMap((mod) => mod.groups));
  const pool: PoolMod[] = [];
  const baseTags = itemTags(input.base.tags, [], kept.flatMap((mod) => mod.addedTags), input.base.influenceTags);
  for (const mod of input.mods) {
    if (mod.groups.some((group) => blocked.has(group))) continue;
    if (mod.domain === "unveiled") continue;
    let weight = 0;
    if (mod.domain === "delve") {
      if (fossilEntries.length === 0) continue;
      weight = adjustedFossilWeight(tagWeight(mod, baseTags), mod.tags, fossilEntries);
    } else {
      const spawn = currentSpawnWeight(mod, input.base, input.influences, kept);
      weight = fossilEntries.length === 0 ? spawn : adjustedFossilWeight(spawn, mod.tags, fossilEntries);
    }
    if (!(weight > 0)) continue;
    pool.push({ id: mod.id, kind: mod.side, weight, tags: mod.tags, groups: mod.groups });
  }
  return pool;
}

function bestExaltOrder(
  input: {
    base: CatalogBase;
    influences: readonly InfluenceChoice[];
    mods: readonly CatalogMod[];
  },
  desiredIds: readonly string[],
  fractured: readonly PlanSelection[],
  openPrefix: number,
  openSuffix: number,
): { chance: number; steps: ChainStep[] } | null {
  let best: { chance: number; steps: ChainStep[] } | null = null;
  for (const order of permutations(desiredIds)) {
    let chance = 1;
    let prefix = openPrefix;
    let suffix = openSuffix;
    const steps: ChainStep[] = [];
    const kept = fractured.map((mod) => mod.mod.id);
    let failed = false;
    for (const id of order) {
      const pool = weightedPool(input, kept, []);
      const target = pool.find((mod) => mod.id === id);
      if (!target) {
        failed = true;
        break;
      }
      const openPrefixSide = prefix > 0;
      const openSuffixSide = suffix > 0;
      if ((target.kind === "prefix" && !openPrefixSide) || (target.kind === "suffix" && !openSuffixSide)) {
        failed = true;
        break;
      }
      const total = pool
        .filter((mod) => (mod.kind === "prefix" && openPrefixSide) || (mod.kind === "suffix" && openSuffixSide))
        .reduce((sum, mod) => sum + mod.weight, 0);
      const stepChance = total > 0 ? target.weight / total : 0;
      if (!(stepChance > 0)) {
        failed = true;
        break;
      }
      chance *= stepChance;
      steps.push({ modId: id, currency: EXALT, chance: stepChance });
      kept.push(id);
      if (target.kind === "prefix") prefix -= 1;
      else suffix -= 1;
    }
    if (!failed && (best === null || chance > best.chance)) best = { chance, steps };
  }
  return best;
}

function lockPath(
  input: {
    base: CatalogBase;
    influences: readonly InfluenceChoice[];
    mods: readonly CatalogMod[];
    benchOptions: readonly BenchOption[];
  },
  natural: readonly PlanSelection[],
  fracturedMods: readonly PlanSelection[],
  rolling: readonly PlanSelection[],
): CraftPath | null {
  const finished = finishedSide(natural, fracturedMods);
  if (!finished || rolling.length === 0) return null;
  const option = input.benchOptions.find(
    (craft) =>
      craft.itemClasses.includes(input.base.itemClass) &&
      (finished === "prefix" ? isFullPrefixLock(craft.text) : isFullSuffixLock(craft.text)),
  );
  if (!option) return null;
  const prefixSlots = finished === "prefix" ? 0 : rolling.filter((mod) => mod.mod.side === "prefix").length;
  const suffixSlots = finished === "suffix" ? 0 : rolling.filter((mod) => mod.mod.side === "suffix").length;
  const chance = rollChance(
    input,
    rolling.map((mod) => mod.mod.id),
    fracturedMods,
    prefixSlots,
    suffixSlots,
    [],
  );
  if (!(chance > 0)) return null;
  const costs = mergeCosts(option.costs, [{ currency: CHAOS, amount: 1 }]);
  return currencyPath(`lock:${finished}`, `${option.text}, ${countText(prefixSlots, suffixSlots)}`, chance, costs);
}

function finishedSide(natural: readonly PlanSelection[], fracturedMods: readonly PlanSelection[]): AffixSide | null {
  const sides: AffixSide[] = ["prefix", "suffix"];
  const finished = sides.filter((side) => {
    const mods = natural.filter((mod) => mod.mod.side === side);
    return mods.length > 0 && mods.every((mod) => mod.fractured);
  });
  if (finished.length !== 1) return null;
  const side = finished[0];
  if (!side) return null;
  if (!fracturedMods.some((mod) => mod.mod.side === side)) return null;
  return side;
}

function isFullPrefixLock(text: string): boolean {
  if (/^\s*[12]\b/.test(text)) return false;
  const key = normalizeModText(text);
  return key === "prefixes cannot be changed" || key === "prefix modifiers cannot be changed";
}

function isFullSuffixLock(text: string): boolean {
  if (/^\s*[12]\b/.test(text)) return false;
  const key = normalizeModText(text);
  return key === "suffixes cannot be changed" || key === "suffix modifiers cannot be changed";
}

function isMultimod(text: string): boolean {
  return normalizeModText(text) === "can have up to crafted modifiers";
}

function countText(prefixes: number, suffixes: number): string {
  const prefixWord = prefixes === 1 ? "prefix" : "prefixes";
  const suffixWord = suffixes === 1 ? "suffix" : "suffixes";
  return `given ${prefixes} ${prefixWord} and ${suffixes} ${suffixWord}`;
}

function mergeCosts(left: readonly CostLine[], right: readonly CostLine[]): CostLine[] {
  const order: string[] = [];
  const amounts = new Map<string, number>();
  for (const cost of [...left, ...right]) {
    if (!amounts.has(cost.currency)) order.push(cost.currency);
    amounts.set(cost.currency, (amounts.get(cost.currency) ?? 0) + cost.amount);
  }
  return order.map((currency) => ({ currency, amount: amounts.get(currency) ?? 0 }));
}

export function matchBenchOption(
  line: string,
  itemClass: string,
  options: readonly BenchOption[],
  baseTags: readonly string[],
): BenchOption | null {
  const applicable = options.filter(
    (option) => option.itemClasses.includes(itemClass) && benchOptionFitsBase(option, baseTags),
  );
  const match = matchBenchCraft(
    line,
    applicable.map((option) => ({
      text: option.text,
      min: option.min,
      max: option.max,
      weight: null,
      costs: option.costs,
    })),
  );
  if (!match) return null;
  return applicable.find((option) => option.text === match.text && option.min === match.min && option.max === match.max) ?? null;
}

function permutations(ids: readonly string[]): string[][] {
  if (ids.length <= 1) return [Array.from(ids)];
  const results: string[][] = [];
  ids.forEach((id, index) => {
    const rest = [...ids.slice(0, index), ...ids.slice(index + 1)];
    for (const tail of permutations(rest)) results.push([id, ...tail]);
  });
  return results;
}
