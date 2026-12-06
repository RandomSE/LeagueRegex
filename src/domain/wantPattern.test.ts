import { describe, expect, it } from "vitest";
import { atLeastNumberPattern, buildWantSearch } from "./wantPattern";

function matchesNumber(pattern: string, value: number): boolean {
  return new RegExp(`^(?:${pattern})$`).test(String(value));
}

describe("atLeastNumberPattern", () => {
  it("accepts every integer from the minimum through 400 and rejects the rest", () => {
    for (const min of [1, 8, 10, 25, 30, 80, 100, 105]) {
      const pattern = atLeastNumberPattern(min);
      for (let value = 0; value <= 400; value += 1) {
        expect(matchesNumber(pattern, value), `${min} vs ${value} /${pattern}/`).toBe(value >= min);
      }
    }
  });
});

describe("buildWantSearch", () => {
  it("requires the pack size and item quantity minimums on the map text", () => {
    const search = buildWantSearch({
      map_packsize: { min: 30 },
      map_iiq: { min: 80 },
      map_tier: { min: 16 },
    });
    expect(search.length).toBeGreaterThan(0);
    expect(search.every((pattern) => pattern.length <= 250)).toBe(true);
    const terms = [...search.join(" ").matchAll(/"((?:\\.|[^"\\])*)"/g)].map((match) => match[1] ?? "");
    expect(terms.length).toBeGreaterThan(0);
    const hits = (line: string) => terms.filter((term) => new RegExp(term, "i").test(line));
    expect(hits("Monster Pack Size: +30%").length).toBe(1);
    expect(hits("Monster Pack Size: +29%")).toEqual([]);
    expect(hits("Item Quantity: +80%").length).toBe(1);
    expect(hits("Item Quantity: +79%")).toEqual([]);
    expect(hits("Item Quantity: +120%").length).toBe(1);
  });

  it("returns nothing when no quantity, rarity, or pack size minimum is set", () => {
    expect(buildWantSearch({})).toEqual([]);
    expect(buildWantSearch({ map_tier: { min: 16 } })).toEqual([]);
  });
});
