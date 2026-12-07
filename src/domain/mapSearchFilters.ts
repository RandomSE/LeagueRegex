import filterCatalog from "../data/filters.json";

export type SearchFilterValue = {
  min?: number;
  max?: number;
  option?: string;
  input?: string;
};

export type SearchFilters = {
  map?: Record<string, SearchFilterValue>;
  misc?: Record<string, SearchFilterValue>;
  trade?: Record<string, SearchFilterValue>;
};

// Item properties a map can have. The trade snapshot also lists gem, corpse,
// memory, stack, and equipment flags under misc_filters; those stay rejected.
// map_filters and trade_filters accept every id in the snapshot, so a new
// currency or map filter works after `npm run snapshot` without a code change.
export const MAP_MISC_FILTER_IDS = [
  "quality",
  "ilvl",
  "searing_item",
  "tangled_item",
  "identified",
  "corrupted",
  "twice_corrupted",
  "alternate_art",
  "mirrored",
  "scourge_tier",
] as const;

type CatalogOption = { id?: string | null; text?: string };

type CatalogFilter = {
  id: string;
  text?: string;
  minMax?: boolean;
  option?: { options?: CatalogOption[]; knownItem?: unknown };
  input?: unknown;
};

type CatalogGroup = { id: string; filters?: CatalogFilter[] };

const ALLOWED_GROUPS = new Set(["type_filters", "map_filters", "misc_filters", "trade_filters"]);
const MAP_MISC = new Set<string>(MAP_MISC_FILTER_IDS);

const catalog = new Map<string, Map<string, CatalogFilter>>();
for (const group of filterCatalog as CatalogGroup[]) {
  const byId = new Map<string, CatalogFilter>();
  for (const filter of group.filters ?? []) byId.set(filter.id, filter);
  catalog.set(group.id, byId);
}

class FilterReject extends Error {}
class CategoryReject extends Error {}

export type MapSearchRead =
  | { ok: false; error: "filter" | "category" }
  | {
      ok: true;
      mapFloors: Record<string, { min?: number; max?: number }>;
      itemRarityClass?: string;
      searchFilters?: SearchFilters;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function definition(groupId: string, filterId: string): CatalogFilter {
  const filter = catalog.get(groupId)?.get(filterId);
  if (!filter) throw new FilterReject();
  return filter;
}

function entries(group: unknown): Array<[string, unknown]> {
  if (group === undefined) return [];
  if (!isRecord(group)) throw new FilterReject();
  if (group.disabled === true) return [];
  if (group.filters === undefined) return [];
  if (!isRecord(group.filters)) throw new FilterReject();
  return Object.entries(group.filters);
}

// Price option null is the trade site default, Chaos Orb Equivalent.
// A currency id such as "chaos" means that currency only.
function readValue(filter: CatalogFilter, value: unknown): SearchFilterValue | undefined {
  if (!isRecord(value)) throw new FilterReject();
  if (value.disabled === true) return undefined;
  for (const key of Object.keys(value)) {
    if (key !== "min" && key !== "max" && key !== "option" && key !== "input" && key !== "disabled") {
      throw new FilterReject();
    }
  }

  const parsed: SearchFilterValue = {};
  if (value.min !== undefined && value.min !== null) {
    if (filter.minMax !== true || typeof value.min !== "number") throw new FilterReject();
    parsed.min = value.min;
  }
  if (value.max !== undefined && value.max !== null) {
    if (filter.minMax !== true || typeof value.max !== "number") throw new FilterReject();
    parsed.max = value.max;
  }
  if (value.option !== undefined && value.option !== null) {
    if (typeof value.option !== "string" || value.option.length === 0) throw new FilterReject();
    const options = filter.option?.options;
    if (options) {
      if (!options.some((option) => option.id === value.option)) throw new FilterReject();
    } else if (filter.option?.knownItem === undefined) {
      throw new FilterReject();
    }
    parsed.option = value.option;
  }
  if (value.input !== undefined && value.input !== null) {
    if (filter.input === undefined || typeof value.input !== "string" || value.input.length === 0) {
      throw new FilterReject();
    }
    parsed.input = value.input;
  }
  if (
    parsed.min === undefined &&
    parsed.max === undefined &&
    parsed.option === undefined &&
    parsed.input === undefined
  ) {
    return undefined;
  }
  return parsed;
}

function readType(group: unknown): string | undefined {
  let rarity: string | undefined;
  for (const [id, raw] of entries(group)) {
    if (id !== "category" && id !== "rarity") throw new FilterReject();
    if (!isRecord(raw) || raw.disabled === true) continue;
    if (id === "category") {
      if (raw.option !== undefined && raw.option !== "map") throw new CategoryReject();
      continue;
    }
    const parsed = readValue(definition("type_filters", id), raw);
    if (parsed?.option) rarity = parsed.option;
  }
  return rarity;
}

function readMapSearch(filters: Record<string, unknown> | undefined): {
  mapFloors: Record<string, { min?: number; max?: number }>;
  itemRarityClass?: string;
  searchFilters?: SearchFilters;
} {
  const mapFloors: Record<string, { min?: number; max?: number }> = {};
  const map: Record<string, SearchFilterValue> = {};
  const misc: Record<string, SearchFilterValue> = {};
  const trade: Record<string, SearchFilterValue> = {};

  for (const [id, raw] of entries(filters?.map_filters)) {
    const parsed = readValue(definition("map_filters", id), raw);
    if (!parsed) continue;
    if (parsed.option === undefined && parsed.input === undefined) {
      const range: { min?: number; max?: number } = {};
      if (parsed.min !== undefined) range.min = parsed.min;
      if (parsed.max !== undefined) range.max = parsed.max;
      if (range.min !== undefined || range.max !== undefined) mapFloors[id] = range;
      continue;
    }
    map[id] = parsed;
  }

  for (const [id, raw] of entries(filters?.misc_filters)) {
    if (!MAP_MISC.has(id)) throw new FilterReject();
    const parsed = readValue(definition("misc_filters", id), raw);
    if (!parsed) continue;
    if (id === "corrupted") {
      if (parsed.option !== "true") throw new FilterReject();
      continue;
    }
    misc[id] = parsed;
  }

  for (const [id, raw] of entries(filters?.trade_filters)) {
    const parsed = readValue(definition("trade_filters", id), raw);
    if (parsed) trade[id] = parsed;
  }

  const itemRarityClass = readType(filters?.type_filters);
  const searchFilters: SearchFilters = {};
  if (Object.keys(map).length > 0) searchFilters.map = map;
  if (Object.keys(misc).length > 0) searchFilters.misc = misc;
  if (Object.keys(trade).length > 0) searchFilters.trade = trade;

  return {
    mapFloors,
    ...(itemRarityClass ? { itemRarityClass } : {}),
    ...(Object.keys(searchFilters).length > 0 ? { searchFilters } : {}),
  };
}

export function readMapSearchFilters(filters: unknown): MapSearchRead {
  try {
    if (filters !== undefined && !isRecord(filters)) return { ok: false, error: "filter" };
    if (isRecord(filters)) {
      for (const key of Object.keys(filters)) {
        if (!ALLOWED_GROUPS.has(key)) throw new FilterReject();
      }
    }
    return { ok: true, ...readMapSearch(isRecord(filters) ? filters : undefined) };
  } catch (error) {
    if (error instanceof CategoryReject) return { ok: false, error: "category" };
    if (error instanceof FilterReject) return { ok: false, error: "filter" };
    throw error;
  }
}

function optionText(filter: CatalogFilter | undefined, option: string): string {
  return filter?.option?.options?.find((item) => item.id === option)?.text ?? option;
}

function describeOne(groupId: string, id: string, value: SearchFilterValue): string {
  const filter = catalog.get(groupId)?.get(id);
  const details: string[] = [];
  if (value.min !== undefined) details.push(`min ${value.min}`);
  if (value.max !== undefined) details.push(`max ${value.max}`);
  if (value.option !== undefined) details.push(optionText(filter, value.option));
  if (value.input !== undefined) details.push(value.input);
  const label = filter?.text ?? id;
  return details.length > 0 ? `${label} ${details.join(" ")}` : label;
}

export function describeSearchFilters(filters: SearchFilters | undefined): string {
  if (!filters) return "";
  const parts: string[] = [];
  const groups = [
    ["map_filters", filters.map],
    ["misc_filters", filters.misc],
    ["trade_filters", filters.trade],
  ] as const;
  for (const [groupId, values] of groups) {
    if (!values) continue;
    for (const [id, value] of Object.entries(values)) parts.push(describeOne(groupId, id, value));
  }
  return parts.join(", ");
}
