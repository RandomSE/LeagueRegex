import benchCraftFile from "../data/bench-crafts.json" with { type: "json" };
import { expectedCurrencyCosts } from "./craftValue";
import { normalizeModText } from "./normalize";

export type BenchCost = { currency: string; amount: number };

export type BenchCraft = {
  text: string;
  min: number | null;
  max: number | null;
  weight: number | null;
  costs: BenchCost[];
};

export type BenchCraftEstimate = { attempts: number; costs: BenchCost[] };

export function loadBenchCrafts(): BenchCraft[] {
  return benchCraftFile as BenchCraft[];
}

export function matchBenchCraft(line: string, crafts: readonly BenchCraft[] = loadBenchCrafts()): BenchCraft | null {
  const key = normalizeModText(line);
  const textMatches = crafts.filter((craft) => normalizeModText(craft.text) === key);
  if (textMatches.length === 0) return null;
  const value = printedNumber(line);
  if (value === null) return textMatches.length === 1 ? textMatches[0] : null;
  const inRange = textMatches.filter(
    (craft) => craft.min !== null && craft.max !== null && value >= craft.min && value <= craft.max,
  );
  if (inRange.length === 0) return null;
  return [...inRange].sort((left, right) => rangeWidth(left) - rangeWidth(right))[0];
}

export function benchCraftEstimate(craft: BenchCraft): BenchCraftEstimate | null {
  if (craft.costs.length === 0) return null;
  return expectedCurrencyCosts(craft.costs, 1);
}

function rangeWidth(craft: BenchCraft): number {
  if (craft.min === null || craft.max === null) return Number.POSITIVE_INFINITY;
  return craft.max - craft.min;
}

function printedNumber(text: string): number | null {
  const match = /-?\d+(?:\.\d+)?/.exec(text);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}
