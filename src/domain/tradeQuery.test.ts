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
        filters: Record<
          string,
          { option?: string; min?: number; max?: number; disabled?: boolean }
        >;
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
    status: { option: "securable" },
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
    status: { option: "securable" },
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
  it("defaults the map search to instant buyout", () => {
    expect(buildTradeQuery(emptyMods).query.status).toEqual({ option: "securable" });
  });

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

  it("imports an in-person query the same way as instant buyout", async () => {
    const query = structuredClone(bothQuery);
    query.query.status = { option: "online" };
    const parsed = await parseTradeInput(JSON.stringify(query));
    expect(parsed.draft.includeModIds).toEqual(["explicit.stat_a"]);
    expect(parsed.draft.avoidModIds).toEqual(["explicit.stat_b"]);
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

  it("keeps identified and throws UnsupportedFilter for a non-map misc filter, corrupted false, and a bad rarity", async () => {
    const identified = structuredClone(bothQuery);
    identified.query.filters.misc_filters.filters.identified = { option: "true" };
    expect((await parseTradeInput(JSON.stringify(identified))).draft).toMatchObject({
      avoidModIds: ["explicit.stat_b"],
      searchFilters: { misc: { identified: { option: "true" } } },
    });

    const other = structuredClone(bothQuery);
    other.query.filters.misc_filters.filters.fractured_item = { option: "true" };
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

  it("keeps a chaos orb buyout on a live map search", async () => {
    const parsed = await parseTradeInput(
      "https://www.pathofexile.com/trade/search/Covens/H4sIAAAAAAAACo2UUW7bMAyGrzLw2ShESpRE36G7wFAUquO1AhzbkOWiRea7D0q6NBmirW8y-PPnZ5HiAZYc8rpAe4BpznEaoYWl79YUnoYetgby-9xDC9_j80veh9R_uw8zNMe0Bdofhz-CMO6ggZ9xyH06BeIOWujf5iF2Md-VhEcUx4jiLEMDu7iUIjtoc1r77WFrzmbjlP9vprWzxnunHJTUGwry3jmr0OuawqBH5UiUrXqw98YZdjeQb2do7USzKFWz1JqVV5rtBVbcXxW1bBU5dFUFOiHy2hj9C2t1xKC2noypCZDFIFuydQsmI174CxhUvUHHWnltqdoFYiJWus7pxYvzhrmqEFTIDut9RDGanTF1CnTKkhahauPQi2IUlvrEGe-1RaPrt6HJkiKSKod2JETovYGrR9FN6_iFZ0FWMbLn-k2QKCHzr354scxlimF7-HvqG3gNw9qXjbGPI7S4Fc0Z6oT7ePF9cexC7p-n9H61bvZhLosmhRTzdSSF1MO2bU3RVCxLJMc-ffLYIn8rh4_Ep2k8bbhjXNTRMaewq2HOKXafPziuw_BheTqe-bqXMC0FcNt-A8OwAIZJBQAA",
    );
    expect(parsed.leagueSuggestion).toBe("Covens");
    expect(parsed.draft.itemRarityClass).toBe("rare");
    expect(parsed.draft.includeModIds).toEqual([]);
    expect(parsed.draft.mapFloors).toEqual({
      map_tier: { min: 16, max: 16 },
      map_bonus: { min: 90 },
    });
    expect(parsed.draft.avoidModIds).toEqual([
      "explicit.stat_3376488707",
      "explicit.stat_2887760183",
      "explicit.stat_4181072906",
      "explicit.stat_337935900",
      "explicit.stat_3350803563",
      "implicit.stat_2656027173",
      "implicit.stat_1792283443|1",
      "explicit.stat_941368244",
      "explicit.stat_1594156261",
      "explicit.stat_95249895",
      "implicit.stat_1792283443|2",
      "explicit.stat_2753083623",
      "explicit.stat_25225034",
      "explicit.stat_1898978455",
      "explicit.stat_1910157106",
      "explicit.stat_1943574423",
      "explicit.stat_1706239920",
      "explicit.stat_1890519597",
      "explicit.stat_2488361432",
      "explicit.stat_2326202293",
      "explicit.stat_3729221884",
    ]);
    expect(parsed.draft.searchFilters).toEqual({
      trade: { price: { option: "chaos" } },
    });
    expect(parsed.draft.itemType).toBe("Nightmare Map");
    expect(buildTradeQuery({ ...emptyMods, ...parsed.draft }).query.type).toBe("Nightmare Map");
  });

  it("keeps mirrored yes or no and writes it back", async () => {
    const yes = structuredClone(emptyQuery);
    yes.query.filters.misc_filters.filters.mirrored = { option: "true" };
    expect((await parseTradeInput(JSON.stringify(yes))).draft.searchFilters).toEqual({
      misc: { mirrored: { option: "true" } },
    });

    const built = buildTradeQuery({
      ...emptyMods,
      searchFilters: { misc: { mirrored: { option: "false" } } },
    });
    expect(built.query.filters.misc_filters.filters.mirrored).toEqual({ option: "false" });
  });

  it("keeps Vaal Temple Map, a unique map, and a blighted map, and rejects a non-map type", async () => {
    const vaal = structuredClone(emptyQuery) as unknown as { query: Record<string, unknown> };
    vaal.query.type = "Vaal Temple Map";
    const vaalDraft = (await parseTradeInput(JSON.stringify(vaal))).draft;
    expect(vaalDraft.itemType).toBe("Vaal Temple Map");
    expect(buildTradeQuery({ ...emptyMods, ...vaalDraft }).query.type).toBe("Vaal Temple Map");

    const unique = structuredClone(emptyQuery) as unknown as { query: Record<string, unknown> };
    unique.query.name = "Poorjoy's Asylum";
    unique.query.type = { option: "Map", discriminator: "map" };
    const uniqueDraft = (await parseTradeInput(JSON.stringify(unique))).draft;
    expect(uniqueDraft.itemName).toBe("Poorjoy's Asylum");
    expect(uniqueDraft.itemType).toEqual({ option: "Map", discriminator: "map" });
    const uniqueQuery = buildTradeQuery({ ...emptyMods, ...uniqueDraft }).query;
    expect(uniqueQuery.name).toBe("Poorjoy's Asylum");
    expect(uniqueQuery.type).toEqual({ option: "Map", discriminator: "map" });

    const blight = structuredClone(emptyQuery) as unknown as { query: Record<string, unknown> };
    blight.query.type = { option: "10021", discriminator: "blighted" };
    expect((await parseTradeInput(JSON.stringify(blight))).draft.itemType).toEqual({
      option: "10021",
      discriminator: "blighted",
    });

    const armour = structuredClone(emptyQuery) as unknown as { query: Record<string, unknown> };
    armour.query.type = "Vaal Regalia";
    await expect(parseTradeInput(JSON.stringify(armour))).rejects.toThrow(UnsupportedFilter);
  });

  it("keeps chaos equivalent bounds without a currency option and writes both prices back", async () => {
    const equivalent = structuredClone(emptyQuery) as unknown as {
      query: { filters: Record<string, unknown> };
    };
    equivalent.query.filters.trade_filters = {
      filters: { price: { min: 10, max: null, option: null } },
    };
    const parsed = await parseTradeInput(JSON.stringify(equivalent));
    expect(parsed.draft.searchFilters).toEqual({
      trade: { price: { min: 10 } },
    });

    const chaos = buildTradeQuery({
      ...emptyMods,
      searchFilters: { trade: { price: { option: "chaos", max: 30 } } },
    });
    expect(chaos.query.filters.trade_filters).toEqual({
      filters: { price: { option: "chaos", max: 30 } },
    });
    const rebuilt = buildTradeQuery({ ...emptyMods, ...parsed.draft });
    expect(rebuilt.query.filters.trade_filters).toEqual({
      filters: { price: { min: 10 } },
    });
  });

  it("keeps map, misc, and trade filters that can apply to a map", async () => {
    const query = structuredClone(emptyQuery) as unknown as {
      query: { filters: Record<string, unknown> };
    };
    query.query.filters.map_filters = {
      filters: {
        map_tier: { min: 16, max: 16 },
        map_blighted: { option: "true" },
        map_series: { option: "current" },
      },
    };
    query.query.filters.misc_filters = {
      filters: {
        corrupted: { option: "true" },
        quality: { min: 20 },
        ilvl: { min: 80, max: 86 },
        searing_item: { option: "true" },
        tangled_item: { option: "false" },
        twice_corrupted: { option: "true" },
      },
    };
    query.query.filters.trade_filters = {
      disabled: false,
      filters: {
        price: { option: "divine", max: 2 },
        indexed: { option: "1day" },
        account: { input: "ExampleAccount" },
        fee: { min: 1, max: 50 },
        sale_type: { option: "unpriced" },
        collapse: { option: "true" },
      },
    };
    const parsed = await parseTradeInput(JSON.stringify(query));
    expect(parsed.draft.mapFloors).toEqual({ map_tier: { min: 16, max: 16 } });
    expect(parsed.draft.searchFilters).toEqual({
      map: {
        map_blighted: { option: "true" },
        map_series: { option: "current" },
      },
      misc: {
        quality: { min: 20 },
        ilvl: { min: 80, max: 86 },
        searing_item: { option: "true" },
        tangled_item: { option: "false" },
        twice_corrupted: { option: "true" },
      },
      trade: {
        price: { option: "divine", max: 2 },
        indexed: { option: "1day" },
        account: { input: "ExampleAccount" },
        fee: { min: 1, max: 50 },
        sale_type: { option: "unpriced" },
        collapse: { option: "true" },
      },
    });
    const built = buildTradeQuery({ ...emptyMods, ...parsed.draft });
    expect(built.query.filters.map_filters?.filters).toEqual({
      map_tier: { min: 16, max: 16 },
      map_blighted: { option: "true" },
      map_series: { option: "current" },
    });
    expect(built.query.filters.misc_filters.filters).toMatchObject({
      corrupted: { option: "true" },
      quality: { min: 20 },
      searing_item: { option: "true" },
      twice_corrupted: { option: "true" },
    });
    expect(built.query.filters.trade_filters?.filters.price).toEqual({ option: "divine", max: 2 });
  });

  it("skips disabled trade filters and throws for filters a map cannot have", async () => {
    const disabled = structuredClone(emptyQuery) as unknown as {
      query: { filters: Record<string, unknown> };
    };
    disabled.query.filters.trade_filters = {
      disabled: true,
      filters: { price: { option: "chaos" } },
    };
    expect((await parseTradeInput(JSON.stringify(disabled))).draft.searchFilters).toBeUndefined();

    const gem = structuredClone(emptyQuery);
    gem.query.filters.misc_filters.filters.gem_level = { min: 20 };
    await expect(parseTradeInput(JSON.stringify(gem))).rejects.toThrow(UnsupportedFilter);

    const weapon = structuredClone(emptyQuery) as unknown as {
      query: { filters: Record<string, unknown> };
    };
    weapon.query.filters.weapon_filters = { filters: { dps: { min: 400 } } };
    await expect(parseTradeInput(JSON.stringify(weapon))).rejects.toThrow(UnsupportedFilter);

    const currency = structuredClone(emptyQuery) as unknown as {
      query: { filters: Record<string, unknown> };
    };
    currency.query.filters.trade_filters = { filters: { price: { option: "exalt" } } };
    await expect(parseTradeInput(JSON.stringify(currency))).rejects.toThrow(UnsupportedFilter);
  });

  it("writes the chosen listing status and reads it back from the trade url", async () => {
    expect(buildTradeQuery(emptyMods).query.status).toEqual({ option: "securable" });
    const online = buildTradeQuery({ ...emptyMods, listingStatus: "online" });
    expect(online.query.status).toEqual({ option: "online" });
    const anyStatus = buildTradeQuery({ ...emptyMods, listingStatus: "any" });
    expect(anyStatus.query.status).toEqual({ option: "any" });
    const available = buildTradeQuery({ ...emptyMods, listingStatus: "available" });
    expect(available.query.status).toEqual({ option: "available" });
    const parsed = await parseTradeInput(buildTradeUrl({ ...emptyMods, listingStatus: "online" }, "Standard"));
    expect(parsed.draft.listingStatus).toBe("online");
    const both = await parseTradeInput(buildTradeUrl({ ...emptyMods, listingStatus: "available" }, "Standard"));
    expect(both.draft.listingStatus).toBe("available");
  });

  it("keeps More Currency off the trade query", () => {
    const query = buildTradeQuery({
      ...emptyMods,
      mapFloors: { map_bonus: { min: 80 }, more_currency: { min: 40 } },
    });
    expect(query.query.filters.map_filters?.filters).toEqual({ map_bonus: { min: 80 } });
  });
});
