import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { benchCraftEstimate, loadBenchCrafts, matchBenchCraft, type BenchCraft } from "./benchCraft";

const crafts: BenchCraft[] = [
  {
    text: "+(15-25) to maximum Life",
    min: 15,
    max: 25,
    weight: null,
    costs: [{ currency: "Orb of Alteration", amount: 1 }],
  },
  {
    text: "+(70-79) to maximum Life",
    min: 70,
    max: 79,
    weight: null,
    costs: [{ currency: "Chaos Orb", amount: 1 }],
  },
];

describe("matchBenchCraft", () => {
  it("picks the bench tier whose range contains the printed number", () => {
    const match = matchBenchCraft("+20 to maximum Life", crafts);
    expect(match?.min).toBe(15);
    expect(match?.max).toBe(25);
    expect(benchCraftEstimate(match!)).toEqual({
      attempts: 1,
      costs: [{ currency: "Orb of Alteration", amount: 1 }],
    });
  });

  it("keeps every currency on a bench craft and does not add them together", () => {
    const estimate = benchCraftEstimate({
      text: "+(15-25) to maximum Life",
      min: 15,
      max: 25,
      weight: null,
      costs: [
        { currency: "Orb of Alteration", amount: 1 },
        { currency: "Chaos Orb", amount: 2 },
      ],
    });
    expect(estimate).toEqual({
      attempts: 1,
      costs: [
        { currency: "Orb of Alteration", amount: 1 },
        { currency: "Chaos Orb", amount: 2 },
      ],
    });
  });

  it("returns no bench craft when the roll is outside every tier", () => {
    expect(matchBenchCraft("+200 to maximum Life", crafts)).toBeNull();
  });
});

describe("bench craft snapshot", () => {
  it("checks in bench craft text, range, and cost", () => {
    const file = JSON.parse(readFileSync(new URL("../data/bench-crafts.json", import.meta.url), "utf8")) as BenchCraft[];
    expect(file.length).toBeGreaterThan(0);
    const life = matchBenchCraft("+20 to maximum Life", file);
    expect(life).not.toBeNull();
    expect(life?.costs[0]?.amount).toBeGreaterThan(0);
    expect(life?.costs[0]?.currency.length).toBeGreaterThan(0);
    expect(life ? benchCraftEstimate(life)?.attempts : null).toBe(1);
    expect(loadBenchCrafts().length).toBe(file.length);
  });
});
