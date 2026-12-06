import itemStatFile from "../data/item-stats.json";
import { normalizeModText } from "./normalize";

export type StatGroup = "explicit" | "implicit" | "enchant";

export type ItemModLine = {
  section: StatGroup;
  text: string;
  crafted?: boolean;
};

export type ItemStatEntry = {
  id: string;
  text: string;
  group: StatGroup;
};

export type ItemStatFilter = {
  id: string;
  value: { min?: number };
};

export type ItemStatMatch = {
  filters: ItemStatFilter[];
  unmatched: string[];
};

type ItemStatGroupFile = {
  id: string;
  entries: Array<{ id: string; text: string }>;
};

type IndexedStat = ItemStatEntry & { exact: string };

const STAT_GROUPS = new Set<StatGroup>(["explicit", "implicit", "enchant"]);

let defaultIndex: Map<string, IndexedStat[]> | undefined;

export function loadItemStatCatalog(): ItemStatEntry[] {
  const entries: ItemStatEntry[] = [];
  for (const group of itemStatFile as ItemStatGroupFile[]) {
    if (!STAT_GROUPS.has(group.id as StatGroup)) continue;
    const statGroup = group.id as StatGroup;
    for (const entry of group.entries) {
      entries.push({ id: entry.id, text: entry.text, group: statGroup });
    }
  }
  return entries;
}

export function matchItemStats(
  lines: readonly ItemModLine[],
  catalog?: readonly ItemStatEntry[],
): ItemStatMatch {
  const index = catalog === undefined ? defaultStatIndex() : indexCatalog(catalog);
  const filters: ItemStatFilter[] = [];
  const unmatched: string[] = [];
  for (const line of lines) {
    const hashed = hashForm(line.text);
    const chosen = pickStat(index.get(normalizeModText(hashed)) ?? [], line.section, collapse(hashed));
    if (!chosen) {
      unmatched.push(line.text);
      continue;
    }
    // A trade stat uses # for a rolled number. A literal digit, such as a notable's "1", stays presence-only.
    const min = chosen.text.includes("#") ? printedMin(line.text) : undefined;
    const value: { min?: number } = {};
    if (min !== undefined) value.min = min;
    filters.push({ id: chosen.id, value });
  }
  return { filters, unmatched };
}

function defaultStatIndex(): Map<string, IndexedStat[]> {
  defaultIndex ??= indexCatalog(loadItemStatCatalog());
  return defaultIndex;
}

function indexCatalog(catalog: readonly ItemStatEntry[]): Map<string, IndexedStat[]> {
  const index = new Map<string, IndexedStat[]>();
  for (const entry of catalog) {
    const hashed = hashForm(entry.text);
    const indexed: IndexedStat = { ...entry, exact: collapse(hashed) };
    const key = normalizeModText(hashed);
    const list = index.get(key);
    if (list) list.push(indexed);
    else index.set(key, [indexed]);
  }
  return index;
}

function pickStat(candidates: readonly IndexedStat[], section: StatGroup, exact: string): IndexedStat | undefined {
  if (candidates.length === 0) return undefined;
  let best = candidates[0];
  if (!best) return undefined;
  let bestScore = statScore(best, section, exact);
  for (const candidate of candidates.slice(1)) {
    const score = statScore(candidate, section, exact);
    if (score > bestScore || (score === bestScore && candidate.text.length > best.text.length)) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

function statScore(entry: IndexedStat, section: StatGroup, exact: string): number {
  let score = 0;
  if (entry.group === section) score += 4;
  if (entry.exact === exact) score += 2;
  return score;
}

function hashForm(text: string): string {
  return text.replace(/\d+(?:\.\d+)?/g, "#");
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

function printedMin(text: string): number | undefined {
  const match = /-?\d+(?:\.\d+)?/.exec(text);
  if (!match) return undefined;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : undefined;
}
