import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { chaosPriceInputs, pricesFromExchange, pricesFromNinja } from "./currencyPrices";

describe("pricesFromNinja", () => {
  it("keeps positive chaos equivalents keyed by currency name", () => {
    expect(
      pricesFromNinja({
        lines: [
          { currencyTypeName: "Divine Orb", chaosEquivalent: 180.5 },
          { currencyTypeName: "Chaos Orb", chaosEquivalent: 1 },
          { currencyTypeName: "Broken", chaosEquivalent: 0 },
          { currencyTypeName: "Missing" },
          { chaosEquivalent: 4 },
        ],
      }),
    ).toEqual({
      "Divine Orb": 180.5,
      "Chaos Orb": 1,
    });
  });

  it("returns an empty table for a payload without lines", () => {
    expect(pricesFromNinja(null)).toEqual({});
    expect(pricesFromNinja({ lines: "nope" })).toEqual({});
  });
});

describe("pricesFromExchange", () => {
  it("joins primaryValue to the item name when the quote is chaos", () => {
    expect(
      pricesFromExchange({
        core: { primary: "chaos" },
        items: [
          { id: "deafening-essence-of-anger", name: "Deafening Essence of Anger" },
          { id: "bound-fossil", name: "Bound Fossil" },
        ],
        lines: [
          { id: "deafening-essence-of-anger", primaryValue: 4.5 },
          { id: "bound-fossil", primaryValue: 12 },
          { id: "missing", primaryValue: 3 },
          { id: "bound-fossil", primaryValue: 0 },
        ],
      }),
    ).toEqual({
      "Deafening Essence of Anger": 4.5,
      "Bound Fossil": 12,
    });
  });

  it("ignores a quote that is not chaos", () => {
    expect(
      pricesFromExchange({
        core: { primary: "divine" },
        items: [{ id: "chaos", name: "Chaos Orb" }],
        lines: [{ id: "chaos", primaryValue: 1 }],
      }),
    ).toEqual({});
  });
});

describe("checked-in currency prices", () => {
  it("prefills chaos, divine, an essence, a fossil, and a thread", () => {
    const file = JSON.parse(readFileSync(new URL("../data/currency-prices.json", import.meta.url), "utf8")) as {
      league: string;
      prices: Record<string, number>;
    };
    expect(file.league.length).toBeGreaterThan(0);
    expect(file.prices["Chaos Orb"]).toBe(1);
    expect(file.prices["Divine Orb"]).toBeGreaterThan(0);
    expect(file.prices["Orb of Augmentation"]).toBeGreaterThan(0);
    expect(Object.keys(file.prices).some((name) => name.includes("Essence of"))).toBe(true);
    expect(Object.keys(file.prices).some((name) => name.endsWith("Fossil"))).toBe(true);
    expect(Object.keys(file.prices).some((name) => name.endsWith("Thread"))).toBe(true);
  });
});

describe("chaosPriceInputs", () => {
  it("turns the table into text the price fields can show", () => {
    expect(chaosPriceInputs({ "Chaos Orb": 1, "Divine Orb": 200 })).toEqual({
      "Chaos Orb": "1",
      "Divine Orb": "200",
    });
  });
});
