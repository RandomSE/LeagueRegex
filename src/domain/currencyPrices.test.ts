import { describe, expect, it } from "vitest";
import { chaosPriceInputs, pricesFromNinja } from "./currencyPrices";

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

describe("chaosPriceInputs", () => {
  it("turns the table into text the price fields can show", () => {
    expect(chaosPriceInputs({ "Chaos Orb": 1, "Divine Orb": 200 })).toEqual({
      "Chaos Orb": "1",
      "Divine Orb": "200",
    });
  });
});
