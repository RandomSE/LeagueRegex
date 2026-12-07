const STASH_LIMIT = 250;

// PoE stash search is not confirmed to accept an open `{n,}` quantifier.
// Patterns stop at 999 and use exact `{n}`, alternation, and character classes.
const NUMBER_CEILING = 999;

export const STASH_ONLY_FLOORS = [
  { id: "more_currency", label: "more currency", text: "More Currency" },
  { id: "more_maps", label: "more maps", text: "More Maps" },
  { id: "more_threads", label: "more threads", text: "More Threads" },
] as const;

const STASH_ONLY_FLOOR_IDS = new Set<string>(STASH_ONLY_FLOORS.map((floor) => floor.id));

const WANT_LABELS = [
  { id: "map_packsize", label: "pack size" },
  { id: "map_bonus", label: "atlas drops" },
  { id: "map_iir", label: "item rarity" },
  ...STASH_ONLY_FLOORS.map((floor) => ({ id: floor.id, label: floor.label })),
] as const;

export function isStashOnlyFloor(id: string): boolean {
  return STASH_ONLY_FLOOR_IDS.has(id);
}

export function atLeastNumberPattern(min: number): string {
  if (!Number.isInteger(min) || min < 1) return "[0-9]+";
  if (min > NUMBER_CEILING) return String(min);
  const parts: string[] = [];
  let cursor = min;
  while (cursor <= NUMBER_CEILING) {
    const digits = String(cursor).length;
    const upper = Math.min(NUMBER_CEILING, 10 ** digits - 1);
    parts.push(rangePattern(String(cursor), String(upper)));
    cursor = upper + 1;
  }
  return parts.length === 1 ? parts[0] : `(?:${parts.join("|")})`;
}

function rangePattern(start: string, end: string): string {
  if (start === end) return start;
  if (start.length === 1) return `[${start}-${end}]`;
  if (start[0] === end[0]) return `${start[0]}${rangePattern(start.slice(1), end.slice(1))}`;
  const first = Number(start[0]);
  const last = Number(end[0]);
  const tail = start.length - 1;
  const parts = [`${start[0]}${rangePattern(start.slice(1), "9".repeat(tail))}`];
  if (last - first > 1) {
    const low = first + 1;
    const high = last - 1;
    const mid = low === high ? String(low) : `[${low}-${high}]`;
    parts.push(`${mid}[0-9]{${tail}}`);
  }
  parts.push(`${end[0]}${rangePattern("0".repeat(tail), end.slice(1))}`);
  return `(?:${parts.join("|")})`;
}

export function buildWantSearch(floors: Record<string, { min?: number } | undefined>): string[] {
  const resolved = { ...floors };
  const atlas = resolved.map_bonus?.min;
  const legacyQuantity = resolved.map_iiq?.min;
  if ((typeof atlas !== "number" || !Number.isInteger(atlas) || atlas < 1) && typeof legacyQuantity === "number") {
    resolved.map_bonus = { min: legacyQuantity };
  }
  const terms: string[] = [];
  for (const { id, label } of WANT_LABELS) {
    const min = resolved[id]?.min;
    if (typeof min !== "number" || !Number.isInteger(min) || min < 1) continue;
    terms.push(`"${label}: \\+${atLeastNumberPattern(min)}%"`);
  }
  if (terms.length === 0) return [];
  const lines: string[] = [];
  let current: string[] = [];
  for (const term of terms) {
    const joined = [...current, term].join(" ");
    if (current.length > 0 && joined.length <= STASH_LIMIT) {
      current.push(term);
      continue;
    }
    if (current.length > 0) lines.push(current.join(" "));
    current = term.length <= STASH_LIMIT ? [term] : [];
  }
  if (current.length > 0) lines.push(current.join(" "));
  return lines;
}

// One stash box when the avoid strings can each take the want line and stay within 250 characters.
export function assembleStashSearches(avoidStrings: readonly string[], wantStrings: readonly string[]): string[] {
  const want = wantStrings.filter((line) => line.length > 0);
  if (want.length === 0) return [...avoidStrings];
  if (avoidStrings.length === 0) return [...want];
  if (want.length > 1) return [...avoidStrings, ...want];
  const wantText = want[0] ?? "";
  const canAttach = avoidStrings.every((line) => line.length + 1 + wantText.length <= STASH_LIMIT);
  if (!canAttach) return [...avoidStrings, wantText];
  return avoidStrings.map((line) => `${line} ${wantText}`);
}
