import { describe, expect, it } from "vitest";
import {
  buildTradeQuery,
  buildTradeUrl,
  IdOnlyTradeLink,
  parseTradeInput,
  UnsupportedCategory,
  UnsupportedFilter,
  UnsupportedStatGroup,
  UnsupportedStatValue,
} from "./tradeQuery";

type StatFilter = {
  id: string;
  value?: { min?: number; max?: number; option?: string };
  disabled?: boolean;
};

type TradeQuery = {
  query: {
    status: { option: string };
    stats: Array<{
      type: string;
      filters: StatFilter[];
      disabled: boolean;
    }>;
    filters: {
      type_filters: {
        filters: {
          category: { option: string };
          rarity?: { option: string };
        };
      };
      misc_filters: {
        filters: Record<string, { option?: string; disabled?: boolean }>;
      };
      map_filters?: {
        filters: Record<
          string,
          { min?: number; max?: number; option?: string; disabled?: boolean }
        >;
      };
    };
  };
  sort: { price: string };
};

const bothLists = {
  id: "group-1",
  name: "Corrupted bonus",
  mapFloors: { map_bonus: { min: 80 } },
  itemRarityClass: "rare" as const,
  avoidModIds: ["explicit.stat_b"],
  includeModIds: ["explicit.stat_a"],
};

const emptyMods = {
  id: "group-2",
  name: "Empty",
  mapFloors: {},
  avoidModIds: [] as string[],
  includeModIds: [] as string[],
};

const bothQuery: TradeQuery = {
  query: {
    status: { option: "online" },
    stats: [
      {
        type: "and",
        filters: [{ id: "explicit.stat_a", value: {}, disabled: false }],
        disabled: false,
      },
      {
        type: "not",
        filters: [{ id: "explicit.stat_b", value: {}, disabled: false }],
        disabled: false,
      },
    ],
    filters: {
      type_filters: {
        filters: {
          category: { option: "map" },
          rarity: { option: "rare" },
        },
      },
      misc_filters: {
        filters: {
          corrupted: { option: "true" },
        },
      },
      map_filters: {
        filters: {
          map_bonus: { min: 80 },
        },
      },
    },
  },
  sort: { price: "asc" },
};

const emptyQuery: TradeQuery = {
  query: {
    status: { option: "online" },
    stats: [{ type: "and", filters: [], disabled: false }],
    filters: {
      type_filters: {
        filters: {
          category: { option: "map" },
        },
      },
      misc_filters: {
        filters: {
          corrupted: { option: "true" },
        },
      },
    },
  },
  sort: { price: "asc" },
};

describe("buildTradeQuery", () => {
  it("builds both lists, one floor, and rare rarity", () => {
    expect(JSON.stringify(buildTradeQuery(bothLists))).toBe(JSON.stringify(bothQuery));
  });

  it("builds an empty and group when there are no mods and no floors", () => {
    expect(JSON.stringify(buildTradeQuery(emptyMods))).toBe(JSON.stringify(emptyQuery));
  });

  it("omits a floor with no numbers and sends min and max when both are set", () => {
    const query = buildTradeQuery({
      ...emptyMods,
      mapFloors: {
        map_bonus: {},
        map_tier: { min: 16, max: 17 },
      },
      includeModIds: ["explicit.stat_a"],
    });
    expect(query.query.filters.map_filters?.filters).toEqual({
      map_tier: { min: 16, max: 17 },
    });
    expect(query.query.filters.map_filters?.filters.map_bonus).toBeUndefined();
  });
});

describe("buildTradeUrl", () => {
  it("encodes the league and the query JSON", () => {
    const url = buildTradeUrl(bothLists, "Test League");
    expect(url.startsWith("https://www.pathofexile.com/trade/search/Test%20League?q=")).toBe(
      true,
    );
    const parsed = new URL(url);
    expect(JSON.parse(parsed.searchParams.get("q") ?? "")).toEqual(bothQuery);
  });
});

describe("parseTradeInput", () => {
  it("round-trips both groups through the URL", async () => {
    for (const group of [bothLists, emptyMods]) {
      const parsed = await parseTradeInput(buildTradeUrl(group, "Test League"));
      expect(parsed.leagueSuggestion).toBe("Test League");
      expect(parsed.draft).toEqual({
        mapFloors: group.mapFloors,
        avoidModIds: group.avoidModIds,
        includeModIds: group.includeModIds,
        ...("itemRarityClass" in group && group.itemRarityClass
          ? { itemRarityClass: group.itemRarityClass }
          : {}),
      });
      expect(JSON.stringify(buildTradeQuery({ ...group, ...parsed.draft }))).toBe(
        JSON.stringify(buildTradeQuery(group)),
      );
    }
  });

  it("accepts raw JSON without a league suggestion", async () => {
    const parsed = await parseTradeInput(JSON.stringify(bothQuery));
    expect(parsed.leagueSuggestion).toBeUndefined();
    expect(parsed.draft.includeModIds).toEqual(["explicit.stat_a"]);
    expect(parsed.draft.avoidModIds).toEqual(["explicit.stat_b"]);
    expect("id" in parsed.draft).toBe(false);
    expect("name" in parsed.draft).toBe(false);
  });

  it("skips stat filters with disabled true", async () => {
    const query = structuredClone(bothQuery);
    query.query.stats[0]?.filters.push({
      id: "explicit.stat_skip",
      value: {},
      disabled: true,
    });
    expect((await parseTradeInput(JSON.stringify(query))).draft.includeModIds).toEqual([
      "explicit.stat_a",
    ]);
  });

  it("throws IdOnlyTradeLink for a search path with an id and no q", async () => {
    await expect(
      parseTradeInput("https://www.pathofexile.com/trade/search/Test%20League/abc123"),
    ).rejects.toThrow(IdOnlyTradeLink);
  });

  it("reads map floors, rarity, and every avoid mod from a gzip trade path", async () => {
    const parsed = await parseTradeInput(
      "https://www.pathofexile.com/trade/search/Covens/H4sIAAAAAAAACnWS3YrEIAyF3yXXZVFr_XuVpQxO6yxCV4tNYYbiuw-2y9LC6FXkOznGJBssaHFdwGwQZ_QxgIHFDWuy98lBbna-gPneAF-zAwM2jNDAw0_oUgF9bv5ZiHhhG_gRDLjnPPnB41cxu7WtFFwpSSSU1A8KqimhnaRE1BRMKSkFoaqtKXTHuFa6q3FOFSWS6fobrWSaMaoUr1bBOyKY6iSpejDGiGCS1r_KlRaMF4s-96fmHU29ne6ncLDofmJ6Xeb2a-cysWSTxytJNjnIOTdFU7EsBL1Le-wDGCqK_FmCv8R7DMeqHJyQw9IvQ8XTjy6gf3g3XsrBtO67NcSU1hk_0nLeVqGnhZ4CAAA",
    );
    expect(parsed.leagueSuggestion).toBe("Covens");
    expect(parsed.draft.itemRarityClass).toBe("rare");
    expect(parsed.draft.includeModIds).toEqual([]);
    expect(parsed.draft.mapFloors).toEqual({
      map_tier: { min: 16, max: 16 },
      map_bonus: { min: 100 },
    });
    expect(parsed.draft.avoidModIds).toEqual([
      "explicit.stat_3376488707",
      "explicit.stat_1910157106",
      "explicit.stat_2887760183",
      "explicit.stat_95249895",
      "explicit.stat_4181072906",
      "explicit.stat_3729221884",
      "explicit.stat_2450628570",
      "explicit.stat_322206271",
      "explicit.stat_1948962470",
    ]);
  });

  it("throws UnsupportedStatGroup when a stat group type is not and or not", async () => {
    const query = structuredClone(bothQuery);
    query.query.stats[0]!.type = "count";
    await expect(parseTradeInput(JSON.stringify(query))).rejects.toThrow(UnsupportedStatGroup);
  });

  it("throws UnsupportedStatValue when a stat filter has min, max, or option", async () => {
    for (const value of [{ min: 1 }, { max: 2 }, { option: "true" }]) {
      const query = structuredClone(bothQuery);
      query.query.stats[0]!.filters[0]!.value = value;
      await expect(parseTradeInput(JSON.stringify(query))).rejects.toThrow(UnsupportedStatValue);
    }
  });

  it("accepts a missing value and an empty value object", async () => {
    const missing = structuredClone(bothQuery);
    delete missing.query.stats[0]!.filters[0]!.value;
    expect((await parseTradeInput(JSON.stringify(missing))).draft.includeModIds).toEqual([
      "explicit.stat_a",
    ]);

    const empty = structuredClone(bothQuery);
    empty.query.stats[0]!.filters[0]!.value = {};
    expect((await parseTradeInput(JSON.stringify(empty))).draft.includeModIds).toEqual([
      "explicit.stat_a",
    ]);
  });

  it("throws UnsupportedCategory when category is present and not map", async () => {
    const query = structuredClone(bothQuery);
    query.query.filters.type_filters.filters.category.option = "weapon";
    await expect(parseTradeInput(JSON.stringify(query))).rejects.toThrow(UnsupportedCategory);
  });

  it("ignores identified and throws UnsupportedFilter for another misc filter, corrupted false, and a bad rarity", async () => {
    const identified = structuredClone(bothQuery);
    identified.query.filters.misc_filters.filters.identified = { option: "true" };
    expect((await parseTradeInput(JSON.stringify(identified))).draft.avoidModIds).toEqual([
      "explicit.stat_b",
    ]);

    const other = structuredClone(bothQuery);
    other.query.filters.misc_filters.filters.fractured = { option: "true" };
    await expect(parseTradeInput(JSON.stringify(other))).rejects.toThrow(UnsupportedFilter);

    const clean = structuredClone(bothQuery);
    clean.query.filters.misc_filters.filters.corrupted = { option: "false" };
    await expect(parseTradeInput(JSON.stringify(clean))).rejects.toThrow(UnsupportedFilter);

    const rarity = structuredClone(bothQuery);
    rarity.query.filters.type_filters.filters.rarity = { option: "foil" };
    await expect(parseTradeInput(JSON.stringify(rarity))).rejects.toThrow(UnsupportedFilter);
  });

  it("keeps other map filter ids on the draft", async () => {
    const query = structuredClone(emptyQuery);
    query.query.filters.map_filters = {
      filters: { map_iiq: { min: 80, max: 120 } },
    };
    expect((await parseTradeInput(JSON.stringify(query))).draft.mapFloors).toEqual({
      map_iiq: { min: 80, max: 120 },
    });
  });
});
