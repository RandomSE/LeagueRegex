const STASH_LIMIT = 250;

const WANT_LABELS = [
  { id: "map_packsize", label: "pack size" },
  { id: "map_iiq", label: "item quantity" },
  { id: "map_iir", label: "item rarity" },
] as const;

export function atLeastNumberPattern(min: number): string {
  if (!Number.isInteger(min) || min < 1) return "[0-9]+";
  const digits = String(min).length;
  const sameMax = 10 ** digits - 1;
  const parts = [rangePattern(String(min), String(sameMax)), `[1-9][0-9]{${digits},}`];
  return `(?:${parts.join("|")})`;
}

function rangePattern(start: string, end: string): string {
  if (start === end) return start;
  if (start.length === 1) return `[${start}-${end}]`;
  if (start[0] === end[0]) return `${start[0]}${rangePattern(start.slice(1), end.slice(1))}`;
  const first = Number(start[0]);
  const last = Number(end[0]);
  const tail = start.length - 1;
  const parts = [
    `${start[0]}${rangePattern(start.slice(1), "9".repeat(tail))}`,
  ];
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
  const terms: string[] = [];
  for (const { id, label } of WANT_LABELS) {
    const min = floors[id]?.min;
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
