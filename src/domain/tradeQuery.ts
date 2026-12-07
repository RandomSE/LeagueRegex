import { readMapIdentity, type ItemTypeQuery } from "./mapItems";
import { readMapSearchFilters, type SearchFilterValue, type SearchFilters } from "./mapSearchFilters";
import { isStashOnlyFloor } from "./wantPattern";

export type { ItemTypeQuery } from "./mapItems";
export type { SearchFilterValue, SearchFilters } from "./mapSearchFilters";

export type Range = { min?: number; max?: number };

export const ITEM_RARITY_CLASSES = [
  "normal",
  "magic",
  "rare",
  "unique",
  "uniquefoil",
  "nonunique",
] as const;

export type ItemRarityClass = (typeof ITEM_RARITY_CLASSES)[number];

export type FilterGroup = {
  id: string;
  name: string;
  mapFloors: Record<string, Range>;
  itemRarityClass?: ItemRarityClass;
  itemType?: ItemTypeQuery;
  itemName?: string;
  avoidModIds: string[];
  includeModIds: string[];
  searchFilters?: SearchFilters;
  listingStatus?: ListingStatus;
};

export type TradeDraft = {
  mapFloors: Record<string, Range>;
  itemRarityClass?: ItemRarityClass;
  itemType?: ItemTypeQuery;
  itemName?: string;
  avoidModIds: string[];
  includeModIds: string[];
  searchFilters?: SearchFilters;
  listingStatus?: ListingStatus;
};

type StatFilter = {
  id: string;
  value: Record<string, never>;
  disabled: false;
};

type StatGroup = {
  type: "and" | "not";
  filters: StatFilter[];
  disabled: false;
};

// Trade site labels "securable" as Instant buyout, "online" as In person,
// and "available" as Instant buyout and in person.
export const LISTING_STATUSES = [
  { id: "securable", label: "Instant buyout" },
  { id: "online", label: "In person" },
  { id: "available", label: "Instant buyout and in person" },
  { id: "any", label: "Any" },
] as const;

export type ListingStatus = (typeof LISTING_STATUSES)[number]["id"];

const DEFAULT_LISTING_STATUS: ListingStatus = "securable";

export function isListingStatus(value: string): value is ListingStatus {
  return LISTING_STATUSES.some((status) => status.id === value);
}

export type TradeQuery = {
  query: {
    status: { option: ListingStatus };
    name?: string;
    type?: ItemTypeQuery;
    stats: StatGroup[];
    filters: {
      type_filters: {
        filters: {
          category: { option: "map" };
          rarity?: { option: ItemRarityClass };
        };
      };
      misc_filters: {
        filters: { corrupted: { option: "true" } } & Record<string, SearchFilterValue>;
      };
      map_filters?: {
        filters: Record<string, SearchFilterValue>;
      };
      trade_filters?: {
        filters: Record<string, SearchFilterValue>;
      };
    };
  };
  sort: { price: "asc" };
};

export class IdOnlyTradeLink extends Error {
  constructor() {
    super("This trade link has an id and no q parameter.");
    this.name = "IdOnlyTradeLink";
  }
}

export class UnsupportedStatGroup extends Error {
  constructor() {
    super("Only and and not stat groups can be imported.");
    this.name = "UnsupportedStatGroup";
  }
}

export class UnsupportedStatValue extends Error {
  constructor() {
    super("Stat filters are presence-only. Remove min, max, and option.");
    this.name = "UnsupportedStatValue";
  }
}

export class UnsupportedCategory extends Error {
  constructor() {
    super("Only map category queries can be imported.");
    this.name = "UnsupportedCategory";
  }
}

export class UnsupportedFilter extends Error {
  constructor() {
    super("That filter is not valid on a corrupted map search.");
    this.name = "UnsupportedFilter";
  }
}

function cloneFilter(value: SearchFilterValue): SearchFilterValue {
  const copy: SearchFilterValue = {};
  if (typeof value.min === "number") copy.min = value.min;
  if (typeof value.max === "number") copy.max = value.max;
  if (typeof value.option === "string") copy.option = value.option;
  if (typeof value.input === "string") copy.input = value.input;
  return copy;
}

function numericFloors(mapFloors: Record<string, Range>): Record<string, SearchFilterValue> | undefined {
  const filters: Record<string, SearchFilterValue> = {};
  for (const [id, range] of Object.entries(mapFloors)) {
    if (isStashOnlyFloor(id)) continue;
    const bound: SearchFilterValue = {};
    if (typeof range?.min === "number") bound.min = range.min;
    if (typeof range?.max === "number") bound.max = range.max;
    if (bound.min === undefined && bound.max === undefined) continue;
    filters[id] = bound;
  }
  return Object.keys(filters).length > 0 ? filters : undefined;
}

function statGroup(type: "and" | "not", ids: string[]): StatGroup {
  return {
    type,
    filters: ids.map((id) => ({ id, value: {}, disabled: false })),
    disabled: false,
  };
}

export function buildTradeQuery(group: FilterGroup): TradeQuery {
  const stats: StatGroup[] = [];
  if (group.includeModIds.length > 0) stats.push(statGroup("and", group.includeModIds));
  if (group.avoidModIds.length > 0) stats.push(statGroup("not", group.avoidModIds));
  if (stats.length === 0) stats.push(statGroup("and", []));

  const typeFilters: TradeQuery["query"]["filters"]["type_filters"]["filters"] = {
    category: { option: "map" },
  };
  if (group.itemRarityClass) {
    typeFilters.rarity = { option: group.itemRarityClass };
  }

  const miscFilters: { corrupted: { option: "true" } } & Record<string, SearchFilterValue> = {
    corrupted: { option: "true" },
  };
  for (const [id, value] of Object.entries(group.searchFilters?.misc ?? {})) {
    if (id === "corrupted") continue;
    miscFilters[id] = cloneFilter(value);
  }

  const filters: TradeQuery["query"]["filters"] = {
    type_filters: { filters: typeFilters },
    misc_filters: { filters: miscFilters },
  };
  const mapFilters: Record<string, SearchFilterValue> = { ...(numericFloors(group.mapFloors) ?? {}) };
  for (const [id, value] of Object.entries(group.searchFilters?.map ?? {})) {
    mapFilters[id] = cloneFilter(value);
  }
  if (Object.keys(mapFilters).length > 0) filters.map_filters = { filters: mapFilters };

  const tradeFilters: Record<string, SearchFilterValue> = {};
  for (const [id, value] of Object.entries(group.searchFilters?.trade ?? {})) {
    tradeFilters[id] = cloneFilter(value);
  }
  if (Object.keys(tradeFilters).length > 0) filters.trade_filters = { filters: tradeFilters };

  return {
    query: {
      status: { option: group.listingStatus ?? DEFAULT_LISTING_STATUS },
      ...(group.itemName ? { name: group.itemName } : {}),
      ...(group.itemType ? { type: group.itemType } : {}),
      stats,
      filters,
    },
    sort: { price: "asc" },
  };
}

export function buildTradeUrl(group: FilterGroup, league: string): string {
  return `https://www.pathofexile.com/trade/search/${encodeURIComponent(league)}?q=${encodeURIComponent(JSON.stringify(buildTradeQuery(group)))}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRarity(value: string): value is ItemRarityClass {
  return (ITEM_RARITY_CLASSES as readonly string[]).includes(value);
}

function assertPresenceValue(value: unknown): void {
  if (value === undefined || value === null) return;
  if (!isRecord(value)) throw new UnsupportedStatValue();
  if ("min" in value || "max" in value || "option" in value) throw new UnsupportedStatValue();
}

function readStats(query: Record<string, unknown>): {
  includeModIds: string[];
  avoidModIds: string[];
} {
  const includeModIds: string[] = [];
  const avoidModIds: string[] = [];
  if (query.stats === undefined) return { includeModIds, avoidModIds };
  if (!Array.isArray(query.stats)) throw new UnsupportedStatGroup();

  for (const group of query.stats) {
    if (!isRecord(group)) throw new UnsupportedStatGroup();
    if (group.disabled === true) continue;
    if (group.type !== "and" && group.type !== "not") throw new UnsupportedStatGroup();
    if (group.filters === undefined) continue;
    if (!Array.isArray(group.filters)) throw new UnsupportedStatGroup();
    for (const filter of group.filters) {
      if (!isRecord(filter)) throw new UnsupportedStatValue();
      if (filter.disabled === true) continue;
      assertPresenceValue(filter.value);
      if (typeof filter.id !== "string") throw new UnsupportedStatValue();
      if (group.type === "and") includeModIds.push(filter.id);
      else avoidModIds.push(filter.id);
    }
  }

  return { includeModIds, avoidModIds };
}

function draftFromPayload(payload: unknown): TradeDraft {
  if (!isRecord(payload)) throw new UnsupportedFilter();
  const query = isRecord(payload.query) ? payload.query : payload;
  const read = readMapSearchFilters(query.filters);
  if (!read.ok) {
    if (read.error === "category") throw new UnsupportedCategory();
    throw new UnsupportedFilter();
  }
  const identity = readMapIdentity(query.type, query.name);
  if (!identity.ok) throw new UnsupportedFilter();
  const stats = readStats(query);
  const draft: TradeDraft = {
    mapFloors: read.mapFloors,
    avoidModIds: stats.avoidModIds,
    includeModIds: stats.includeModIds,
  };
  if (read.itemRarityClass) {
    if (!isRarity(read.itemRarityClass)) throw new UnsupportedFilter();
    draft.itemRarityClass = read.itemRarityClass;
  }
  if (identity.identity) {
    draft.itemType = identity.identity.itemType;
    if (identity.identity.itemName) draft.itemName = identity.identity.itemName;
  }
  if (read.searchFilters) draft.searchFilters = read.searchFilters;
  const status = isRecord(query.status) && typeof query.status.option === "string" ? query.status.option : "";
  if (isListingStatus(status) && status !== DEFAULT_LISTING_STATUS) draft.listingStatus = status;
  return draft;
}

function base64UrlToBytes(value: string): Uint8Array | null {
  try {
    const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
}

function isGzip(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0x1f && bytes[1] === 0x8b && bytes[2] === 0x08;
}

async function gunzipUtf8(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes);
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).text();
}

async function draftFromCompressedPath(
  idSegment: string,
): Promise<TradeDraft | null> {
  const bytes = base64UrlToBytes(idSegment);
  if (bytes === null || !isGzip(bytes)) return null;
  let json: string;
  try {
    json = await gunzipUtf8(bytes);
  } catch {
    throw new IdOnlyTradeLink();
  }
  return draftFromPayload(JSON.parse(json));
}

export async function parseTradeInput(
  text: string,
): Promise<{ draft: TradeDraft; leagueSuggestion?: string }> {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return { draft: draftFromPayload(JSON.parse(trimmed)) };
    }
    const parts = url.pathname.split("/").filter(Boolean);
    const searchAt = parts.indexOf("search");
    const leagueSegment = searchAt >= 0 ? parts[searchAt + 1] : undefined;
    const idSegment = searchAt >= 0 ? parts[searchAt + 2] : undefined;
    const encodedQuery = url.searchParams.get("q");
    if (!encodedQuery) {
      if (idSegment) {
        const draft = await draftFromCompressedPath(idSegment);
        if (draft === null) throw new IdOnlyTradeLink();
        if (!leagueSegment) return { draft };
        return { draft, leagueSuggestion: decodeURIComponent(leagueSegment) };
      }
      throw new Error("MissingTradeQuery");
    }
    const draft = draftFromPayload(JSON.parse(encodedQuery));
    if (!leagueSegment) return { draft };
    return { draft, leagueSuggestion: decodeURIComponent(leagueSegment) };
  }
  return { draft: draftFromPayload(JSON.parse(trimmed)) };
}
