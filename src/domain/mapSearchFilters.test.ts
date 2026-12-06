import { describe, expect, it } from "vitest";
import filters from "../data/filters.json";
import { describeSearchFilters, MAP_MISC_FILTER_IDS } from "./mapSearchFilters";

type FilterGroupFile = {
  id: string;
  filters: Array<{
    id: string;
    option?: { options?: Array<{ id: string | null; text: string }> };
  }>;
};

const groups = filters as FilterGroupFile[];

describe("map search filter catalog", () => {
  it("lists chaos equivalent and chaos orb on the buyout price filter", () => {
    const price = groups
      .find((group) => group.id === "trade_filters")
      ?.filters.find((filter) => filter.id === "price");
    expect(price?.option?.options).toEqual(
      expect.arrayContaining([
        { id: null, text: "Chaos Orb Equivalent" },
        { id: "chaos", text: "Chaos Orb" },
      ]),
    );
  });

  it("only names miscellaneous filters that are in the snapshot", () => {
    const misc = groups.find((group) => group.id === "misc_filters");
    expect(MAP_MISC_FILTER_IDS.every((id) => misc?.filters.some((filter) => filter.id === id))).toBe(
      true,
    );
  });

  it("labels a chaos orb buyout with the trade site text", () => {
    expect(describeSearchFilters({ trade: { price: { option: "chaos" } } })).toBe(
      "Buyout Price Chaos Orb",
    );
    expect(describeSearchFilters({ trade: { price: { min: 10 } } })).toBe("Buyout Price min 10");
    expect(describeSearchFilters(undefined)).toBe("");
  });
});
