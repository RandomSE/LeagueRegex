import filterCatalog from "../data/filters.json";
import gemCatalog from "../data/gems.json";
import rollCapCatalog from "../data/roll-caps.json" with { type: "json" };
import { matchItemStats, type ItemModLine, type ItemStatEntry, type ItemStatFilter } from "./itemStats";
import { normalizeModText } from "./normalize";
import type { RareInfluence, RareRow } from "./pobBuild";
import { rareLineTagIds, rareTagChecklist } from "./rareTags";
import type { ListingStatus } from "./tradeQuery";

type GemTrade = { name: string; level: number; quality: number };

type GemCatalogEntry = {
  type: string;
  text?: string;
  disc?: string;
};

type GemTradeType = string | { option: string; discriminator: string };

const gems = gemCatalog as GemCatalogEntry[];

function sameGemName(left: string, right: string): boolean {
  return left.localeCompare(right, undefined, { sensitivity: "accent" }) === 0;
}

// PoB nameSpec is the gem label. The trade site wants the base type, and a discriminator for transfigured gems.
function resolveGemTradeType(name: string): GemTradeType {
  const labeled = gems.find(
    (entry) => entry.text !== undefined && entry.disc !== undefined && sameGemName(entry.text, name),
  );
  if (labeled?.disc) return { option: labeled.type, discriminator: labeled.disc };
  const exact = gems.find((entry) => entry.disc === undefined && sameGemName(entry.type, name));
  if (exact) return exact.type;
  const support = gems.find(
    (entry) => entry.disc === undefined && sameGemName(entry.type, `${name} Support`),
  );
  if (support) return support.type;
  return name;
}

export function buildGemTradeUrl(
  gem: GemTrade,
  league: string,
  listingStatus: ListingStatus = "securable",
): string {
  const name = gem.name.trim();
  if (name.length === 0) return "";
  return tradeUrl(league, {
    query: {
      status: { option: listingStatus },
      type: resolveGemTradeType(name),
      stats: [{ type: "and", filters: [] }],
      filters: {
        type_filters: {
          filters: {
            category: { option: "gem" },
          },
        },
        misc_filters: {
          filters: {
            gem_level: { min: gem.level },
            quality: { min: gem.quality },
          },
        },
      },
    },
    sort: { price: "asc" },
  });
}

export type GearTradeInput = {
  kind: "unique" | "flask" | "jewel";
  name: string;
  rarity: "normal" | "magic" | "rare" | "unique";
  lines: readonly ItemModLine[];
};

export function buildGearTradeUrl(
  item: GearTradeInput,
  league: string,
  catalog?: readonly ItemStatEntry[],
  listingStatus: ListingStatus = "securable",
): string {
  const { filters } = matchItemStats(item.lines, catalog);
  if (item.kind === "unique") {
    const trimmed = item.name.trim();
    if (trimmed.length === 0) return "";
    return tradeUrl(league, {
      query: {
        status: { option: listingStatus },
        name: trimmed,
        stats: [{ type: "and", filters }],
        filters: {
          type_filters: {
            filters: {
              rarity: { option: "unique" },
            },
          },
        },
      },
      sort: { price: "asc" },
    });
  }
  const typeFilters: { category?: { option: string }; rarity: { option: string } } = {
    rarity: { option: item.rarity },
  };
  if (item.kind === "flask") typeFilters.category = { option: "flask" };
  return tradeUrl(league, {
    query: {
      status: { option: listingStatus },
      stats: [{ type: "and", filters }],
      filters: {
        type_filters: {
          filters: typeFilters,
        },
      },
    },
    sort: { price: "asc" },
  });
}

export function buildUniqueTradeUrl(
  name: string,
  league: string,
  listingStatus: ListingStatus = "securable",
): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) return "";
  return tradeUrl(league, {
    query: {
      status: { option: listingStatus },
      name: trimmed,
      stats: [{ type: "and", filters: [] }],
      filters: {
        type_filters: {
          filters: {
            rarity: { option: "unique" },
          },
        },
      },
    },
    sort: { price: "asc" },
  });
}

export type FilterSnapshotGroup = {
  id: string;
  filters?: ReadonlyArray<{ id: string; text?: string }>;
};

export type RareTradeSelection = {
  checkedTagIds: readonly string[];
  includedUntagged: readonly number[];
  mins: Readonly<Record<number, number>>;
  nearMax: Readonly<Record<number, boolean>>;
  corrupted: boolean;
  mirrored: boolean;
};

export type RareTradeResult = {
  url: string;
  unsupported: string[];
  influenceNote: string | null;
  unmatched: string[];
};

type FilterValue = { min?: number; option?: string };

export type RollCap = { text: string; min: number; max: number };

const checkedInFilters = filterCatalog as FilterSnapshotGroup[];
const checkedInRollCaps = rollCapCatalog as RollCap[];

const INFLUENCE_TEXT: Record<RareInfluence, string> = {
  Shaper: "Shaper Item",
  Elder: "Elder Item",
  Crusader: "Crusader Item",
  Hunter: "Hunter Item",
  Redeemer: "Redeemer Item",
  Warlord: "Warlord Item",
};

// The trade snapshot labels the link-count filter "Link Groups".
const SOCKET_COUNT_TEXT = "Sockets";
const LINK_COUNT_TEXT = "Link Groups";

export function initialRareSelection(row: RareRow): RareTradeSelection {
  return {
    checkedTagIds: rareTagChecklist(row.lines)
      .filter((tag) => tag.checked)
      .map((tag) => tag.id),
    includedUntagged: [],
    mins: {},
    nearMax: {},
    corrupted: row.corrupted,
    mirrored: row.mirrored,
  };
}

export function rollCapFor(text: string, printed: number, caps: readonly RollCap[] = checkedInRollCaps): number | null {
  const key = normalizeModText(text);
  let best: RollCap | undefined;
  let bestWidth = Number.POSITIVE_INFINITY;
  for (const cap of caps) {
    if (cap.text !== key || printed < cap.min || printed > cap.max) continue;
    const width = cap.max - cap.min;
    if (width < bestWidth) {
      best = cap;
      bestWidth = width;
    }
  }
  return best === undefined ? null : best.max;
}

export function buildRareTradeUrl(
  row: RareRow,
  league: string,
  selection: RareTradeSelection,
  options?: {
    catalog?: readonly ItemStatEntry[];
    filters?: readonly FilterSnapshotGroup[];
    rollCaps?: readonly RollCap[];
    listingStatus?: ListingStatus;
  },
): RareTradeResult {
  const snapshot = options?.filters ?? checkedInFilters;
  const rollCaps = options?.rollCaps ?? checkedInRollCaps;
  const unsupported: string[] = [];
  const unmatched: string[] = [];
  const statFilters: ItemStatFilter[] = [];

  row.lines.forEach((line, index) => {
    if (!lineIncluded(line.text, index, selection)) return;
    const match = matchItemStats([line], options?.catalog);
    const filter = match.filters[0];
    if (!filter) {
      unmatched.push(line.text);
      return;
    }
    statFilters.push({ id: filter.id, value: rareStatValue(line.text, filter.value.min, selection, index, rollCaps) });
  });

  const filterGroups: Record<string, { filters: Record<string, FilterValue> }> = {
    type_filters: { filters: { rarity: { option: "rare" } } },
  };
  if (selection.corrupted) putFilter(snapshot, filterGroups, unsupported, "Corrupted", { option: "true" });
  if (selection.mirrored) putFilter(snapshot, filterGroups, unsupported, "Mirrored", { option: "true" });

  const influence = influenceExport(row);
  for (const name of influence.names) {
    putFilter(snapshot, filterGroups, unsupported, INFLUENCE_TEXT[name], { option: "true" });
  }
  if (row.socketCount !== null) putFilter(snapshot, filterGroups, unsupported, SOCKET_COUNT_TEXT, { min: row.socketCount });
  if (row.linkCount !== null) putFilter(snapshot, filterGroups, unsupported, LINK_COUNT_TEXT, { min: row.linkCount });

  return {
    url: tradeUrl(league, {
      query: {
        status: { option: options?.listingStatus ?? "securable" },
        type: row.base,
        stats: [{ type: "and", filters: statFilters }],
        filters: filterGroups,
      },
      sort: { price: "asc" },
    }),
    unsupported,
    influenceNote: influence.note,
    unmatched,
  };
}

function lineIncluded(text: string, index: number, selection: RareTradeSelection): boolean {
  const tags = rareLineTagIds(text);
  if (tags.length === 0) return selection.includedUntagged.includes(index);
  return tags.some((id) => selection.checkedTagIds.includes(id));
}

// A typed minimum wins. Near max uses the snapshotted tier maximum, and keeps the printed number when no tier contains it.
function rareStatValue(
  text: string,
  printed: number | undefined,
  selection: RareTradeSelection,
  index: number,
  rollCaps: readonly RollCap[],
): { min?: number } {
  if (printed === undefined) return {};
  const typed = selection.mins[index];
  if (typeof typed === "number" && Number.isFinite(typed)) return { min: typed };
  if (selection.nearMax[index] === true) {
    const cap = rollCapFor(text, printed, rollCaps);
    if (cap !== null) return { min: cap };
  }
  return { min: printed };
}

function influenceExport(row: RareRow): { note: string | null; names: RareInfluence[] } {
  if (row.synthesised) return { note: "Synthesised item; influence not exported.", names: [] };
  if (row.fractured) return { note: "Fractured item; influence not exported.", names: [] };
  const names: RareInfluence[] = [];
  for (const name of row.influences) {
    if (!names.includes(name)) names.push(name);
  }
  if (names.length >= 3) return { note: "Three influences; none exported.", names: [] };
  return { note: null, names };
}

function putFilter(
  snapshot: readonly FilterSnapshotGroup[],
  groups: Record<string, { filters: Record<string, FilterValue> }>,
  unsupported: string[],
  text: string,
  value: FilterValue,
): void {
  const found = findSnapshotFilter(snapshot, text);
  if (!found) {
    unsupported.push(text);
    return;
  }
  const group = groups[found.groupId] ?? { filters: {} };
  group.filters[found.id] = value;
  groups[found.groupId] = group;
}

function findSnapshotFilter(
  snapshot: readonly FilterSnapshotGroup[],
  text: string,
): { groupId: string; id: string } | undefined {
  for (const group of snapshot) {
    const found = group.filters?.find((filter) => filter.text === text);
    if (found) return { groupId: group.id, id: found.id };
  }
  return undefined;
}

function tradeUrl(league: string, query: unknown): string {
  const trimmed = league.trim();
  if (trimmed.length === 0) return "";
  return `https://www.pathofexile.com/trade/search/${encodeURIComponent(trimmed)}?q=${encodeURIComponent(JSON.stringify(query))}`;
}
