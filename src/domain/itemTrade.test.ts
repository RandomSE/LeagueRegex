import { describe, expect, it } from "vitest";
import { buildGemTradeUrl, buildUniqueTradeUrl } from "./itemTrade";

function queryOf(url: string): unknown {
  return JSON.parse(new URL(url).searchParams.get("q") ?? "");
}

describe("buildGemTradeUrl", () => {
  it("searches the gem name at that level and quality 20", () => {
    const url = buildGemTradeUrl(
      { name: "Added Fire Damage", level: 18, quality: 20 },
      "Test League",
    );
    expect(url.startsWith("https://www.pathofexile.com/trade/search/Test%20League?q=")).toBe(true);
    expect(queryOf(url)).toEqual({
      query: {
        status: { option: "online" },
        type: "Added Fire Damage",
        stats: [{ type: "and", filters: [] }],
        filters: {
          type_filters: {
            filters: {
              category: { option: "gem" },
            },
          },
          misc_filters: {
            filters: {
              gem_level: { min: 18 },
              quality: { min: 20 },
            },
          },
        },
      },
      sort: { price: "asc" },
    });
  });

  it("returns no url when the league or the name is empty", () => {
    const gem = { name: "Steelskin", level: 4, quality: 20 as const };
    expect(buildGemTradeUrl(gem, "  ")).toBe("");
    expect(buildGemTradeUrl({ name: "  ", level: 1, quality: 20 }, "Covens")).toBe("");
  });
});

describe("buildUniqueTradeUrl", () => {
  it("searches the unique name at unique rarity", () => {
    const url = buildUniqueTradeUrl("Rumi's Concoction", "Covens");
    expect(url.startsWith("https://www.pathofexile.com/trade/search/Covens?q=")).toBe(true);
    expect(queryOf(url)).toEqual({
      query: {
        status: { option: "online" },
        name: "Rumi's Concoction",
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
  });

  it("returns no url when the league or the name is empty", () => {
    expect(buildUniqueTradeUrl("Starforge", "")).toBe("");
    expect(buildUniqueTradeUrl("   ", "Covens")).toBe("");
  });
});
