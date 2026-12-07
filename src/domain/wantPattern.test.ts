import { describe, expect, it } from "vitest";
import { assembleStashSearches, atLeastNumberPattern, buildWantSearch } from "./wantPattern";

function matchesNumber(pattern: string, value: number): boolean {
  return new RegExp(`^(?:${pattern})$`).test(String(value));
}

describe("atLeastNumberPattern", () => {
  it("accepts every integer from the minimum through 400 and rejects the rest", () => {
    for (const min of [1, 8, 10, 25, 30, 80, 100, 105]) {
      const pattern = atLeastNumberPattern(min);
      expect(pattern).not.toMatch(/\{\d+,\}/);
      for (let value = 0; value <= 400; value += 1) {
        expect(matchesNumber(pattern, value), `${min} vs ${value} /${pattern}/`).toBe(value >= min);
      }
      expect(matchesNumber(pattern, 1000)).toBe(false);
    }
  });
});

function wantHits(search: string[]) {
  const terms = [...search.join(" ").matchAll(/"((?:\\.|[^"\\])*)"/g)].map((match) => match[1] ?? "");
  return (line: string) => terms.filter((term) => new RegExp(term, "i").test(line));
}

describe("buildWantSearch", () => {
  it("requires Atlas Drops, pack size, rarity, and the more-drop lines", () => {
    const search = buildWantSearch({
      map_packsize: { min: 30 },
      map_bonus: { min: 80 },
      map_iir: { min: 40 },
      more_currency: { min: 20 },
      more_maps: { min: 15 },
      more_threads: { min: 10 },
      map_tier: { min: 16 },
    });
    expect(search.length).toBeGreaterThan(0);
    expect(search.every((pattern) => pattern.length <= 250)).toBe(true);
    const hits = wantHits(search);
    expect(hits("Monster Pack Size: +30%").length).toBe(1);
    expect(hits("Monster Pack Size: +29%")).toEqual([]);
    expect(hits("Atlas Drops: +80%").length).toBe(1);
    expect(hits("Atlas Drops: +79%")).toEqual([]);
    expect(hits("Atlas Drops: +120%").length).toBe(1);
    expect(hits("Item Quantity: +80%")).toEqual([]);
    expect(hits("Item Rarity: +40%").length).toBe(1);
    expect(hits("More Currency: +20%").length).toBe(1);
    expect(hits("More Maps: +15%").length).toBe(1);
    expect(hits("More Threads: +10%").length).toBe(1);
    expect(hits("More Threads: +9%")).toEqual([]);
  });

  it("reads a saved item quantity floor as Atlas Drops", () => {
    const hits = wantHits(buildWantSearch({ map_iiq: { min: 70 } }));
    expect(hits("Atlas Drops: +70%").length).toBe(1);
    expect(hits("Item Quantity: +70%")).toEqual([]);
    const both = wantHits(buildWantSearch({ map_iiq: { min: 10 }, map_bonus: { min: 90 } }));
    expect(both("Atlas Drops: +90%").length).toBe(1);
    expect(both("Atlas Drops: +10%")).toEqual([]);
  });

  it("returns nothing when no quantity, rarity, or pack size minimum is set", () => {
    expect(buildWantSearch({})).toEqual([]);
    expect(buildWantSearch({ map_tier: { min: 16 } })).toEqual([]);
  });
});

describe("assembleStashSearches", () => {
  it("joins avoid and want into one search when they fit", () => {
    const avoid = '"!(?:reflect)"';
    const want = buildWantSearch({ map_bonus: { min: 80 } });
    const joined = assembleStashSearches([avoid], want);
    expect(joined).toHaveLength(1);
    expect(joined[0]?.length).toBeLessThanOrEqual(250);
    expect(joined[0]).toContain(avoid);
    expect(joined[0]).toContain("atlas drops");
  });

  it("keeps the want line separate when the avoid string cannot take it", () => {
    const avoid = `"!(?:${"a".repeat(220)})"`;
    const want = buildWantSearch({ map_bonus: { min: 80 } });
    expect(assembleStashSearches([avoid], want)).toEqual([avoid, ...want]);
  });

  it("attaches the want line to every avoid string when each one fits", () => {
    const joined = assembleStashSearches(["!(?:aaaa)", "!(?:bbbb)"], buildWantSearch({ map_packsize: { min: 20 } }));
    expect(joined).toHaveLength(2);
    expect(joined.every((line) => line.includes("pack size") && line.length <= 250)).toBe(true);
  });
});
