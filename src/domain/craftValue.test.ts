import { describe, expect, it } from "vitest";
import {
  InvalidCraftChance,
  InvalidCraftCost,
  craftedOutcomeTexts,
  craftingExpectedValue,
  expectedCurrencyCosts,
  methodHitChance,
} from "./craftValue";

describe("craftingExpectedValue", () => {
  it("estimates attempts and spend from the success chance", () => {
    expect(craftingExpectedValue(10, 0.25)).toEqual({ attempts: 4, expectedCost: 40 });
  });

  it("charges one attempt when the chance is certain", () => {
    expect(craftingExpectedValue(8, 1)).toEqual({ attempts: 1, expectedCost: 8 });
  });

  it("scales each named currency and does not add them together", () => {
    expect(
      expectedCurrencyCosts(
        [
          { currency: "Orb of Alteration", amount: 1 },
          { currency: "Chaos Orb", amount: 2 },
        ],
        0.5,
      ),
    ).toEqual({
      attempts: 2,
      costs: [
        { currency: "Orb of Alteration", amount: 2 },
        { currency: "Chaos Orb", amount: 4 },
      ],
    });
  });

  it("rejects a chance outside the open interval above zero through one", () => {
    expect(() => craftingExpectedValue(10, 0)).toThrow(InvalidCraftChance);
    expect(() => craftingExpectedValue(10, 1.5)).toThrow(InvalidCraftChance);
    expect(() => craftingExpectedValue(-1, 0.5)).toThrow(InvalidCraftCost);
  });
});

const pool = [
  { id: "life", kind: "prefix" as const, weight: 1000, tags: ["life"] },
  { id: "armour", kind: "prefix" as const, weight: 3000, tags: ["defences"] },
  { id: "fire", kind: "suffix" as const, weight: 500, tags: ["fire"] },
  { id: "cold", kind: "suffix" as const, weight: 500, tags: ["cold"] },
  { id: "empty", kind: "prefix" as const, weight: 0, tags: ["life"] },
];

describe("methodHitChance", () => {
  it("uses the open affix weight for a chaos hit", () => {
    expect(methodHitChance({ method: "chaos", pool, targetId: "life" })).toBe(0.25);
    expect(
      expectedCurrencyCosts([{ currency: "Chaos Orb", amount: 1 }], methodHitChance({ method: "chaos", pool, targetId: "life" })),
    ).toEqual({ attempts: 4, costs: [{ currency: "Chaos Orb", amount: 4 }] });
  });

  it("treats an essence's named mod as certain and rolls the other side from the open pool", () => {
    expect(methodHitChance({ method: "essence", pool, targetId: "life", guaranteedIds: ["life"] })).toBe(1);
    expect(methodHitChance({ method: "essence", pool, targetId: "fire", guaranteedIds: ["life"] })).toBe(0.5);
    expect(() => methodHitChance({ method: "essence", pool, targetId: "life", guaranteedIds: [] })).toThrow(
      InvalidCraftChance,
    );
  });

  it("multiplies fossil and harvest tag weights before the ratio", () => {
    expect(
      methodHitChance({ method: "fossil", pool, targetId: "life", tagMultipliers: { life: 4 } }),
    ).toBeCloseTo(4000 / 7000);
    expect(
      methodHitChance({
        method: "harvest",
        pool,
        targetId: "life",
        tagMultipliers: { life: 2, defences: 3 },
      }),
    ).toBeCloseTo(2000 / 11000);
    expect(methodHitChance({ method: "fossil", pool, targetId: "life" })).toBe(0.25);
  });

  it("drops the locked side for a metacraft and reports a locked target as unreachable", () => {
    expect(methodHitChance({ method: "metacraft", pool, targetId: "life", lock: "prefixes" })).toBe(0);
    expect(methodHitChance({ method: "metacraft", pool, targetId: "fire", lock: "prefixes" })).toBe(0.5);
    expect(() => methodHitChance({ method: "metacraft", pool, targetId: "fire" })).toThrow(InvalidCraftChance);
    expect(() =>
      methodHitChance({
        method: "chaos",
        pool: [{ id: "life", kind: "prefix", weight: -1, tags: [] }],
        targetId: "life",
      }),
    ).toThrow(InvalidCraftChance);
  });
});

describe("craftedOutcomeTexts", () => {
  it("keeps crafted lines and drops the other mods", () => {
    expect(
      craftedOutcomeTexts([
        { text: "+70 to maximum Life", crafted: true },
        { text: "+40 to Strength" },
      ]),
    ).toEqual(["+70 to maximum Life"]);
  });
});
