import { describe, expect, it } from "vitest";
import { methodHitChance, type WeightedAffix } from "./craftValue";
import type { CatalogMod } from "./craftPlan";
import {
  adjustedFossilWeight,
  attachBenchCrafts,
  benchOptionFitsBase,
  bestCraftPath,
  costUnit,
  exactChain,
  fossilPaths,
  planCraftPaths,
  type PoolMod,
} from "./craftPaths";

function poolAfter(pool: readonly PoolMod[], kept: readonly string[]): PoolMod[] {
  const blocked = new Set(pool.filter((mod) => kept.includes(mod.id)).flatMap((mod) => mod.groups));
  return pool.filter((mod) => !blocked.has(mod.groups[0] ?? mod.id)).map((mod) => ({ ...mod }));
}

const magicPool: PoolMod[] = [
  { id: "hard", kind: "prefix", weight: 50, tags: [], groups: ["hard"] },
  { id: "regal", kind: "prefix", weight: 995, tags: [], groups: ["regal"] },
  { id: "prefixFiller", kind: "prefix", weight: 8955, tags: [], groups: ["prefixFiller"] },
  { id: "easy", kind: "suffix", weight: 10, tags: [], groups: ["easy"] },
  { id: "suffixFiller", kind: "suffix", weight: 990, tags: [], groups: ["suffixFiller"] },
];

describe("exactChain", () => {
  it("alters the rarer mod and restarts the earlier orbs", () => {
    const chain = exactChain({
      desiredIds: ["hard", "easy"],
      poolAfter: (kept) => poolAfter(magicPool, kept),
    });
    expect(chain).not.toBeNull();
    if (!chain) return;
    expect(chain.steps[0]?.modId).toBe("hard");
    expect(chain.steps[0]?.currency).toBe("Orb of Alteration");
    expect(chain.steps[1]?.modId).toBe("easy");
    expect(chain.steps[1]?.currency).toBe("Orb of Augmentation");
    expect(chain.steps[0]?.chance).toBe(
      methodHitChance({ method: "chaos", pool: magicPool, targetId: "hard" }),
    );
    expect(chain.costs).toEqual([
      { currency: "Orb of Alteration", amount: 20000 },
      { currency: "Orb of Augmentation", amount: 100 },
    ]);
  });

  it("multiplies the earlier totals by a later regal and adds that regal cost", () => {
    const chain = exactChain({
      desiredIds: ["hard", "easy", "regal"],
      poolAfter: (kept) => poolAfter(magicPool, kept),
    });
    expect(chain).not.toBeNull();
    if (!chain) return;
    expect(chain.steps.map((step) => step.currency)).toEqual([
      "Orb of Alteration",
      "Orb of Augmentation",
      "Regal Orb",
    ]);
    expect(chain.steps[2]?.chance).toBeCloseTo(0.1);
    expect(chain.costs).toEqual([
      { currency: "Orb of Alteration", amount: 200000 },
      { currency: "Orb of Augmentation", amount: 1000 },
      { currency: "Regal Orb", amount: 10 },
    ]);
  });

  it("does not augment two mods on the same side", () => {
    const prefixes: PoolMod[] = [
      { id: "hard", kind: "prefix", weight: 500, tags: [], groups: ["hard"] },
      { id: "easy", kind: "prefix", weight: 995, tags: [], groups: ["easy"] },
      { id: "filler", kind: "prefix", weight: 98505, tags: [], groups: ["filler"] },
    ];
    const chain = exactChain({
      desiredIds: ["hard", "easy"],
      poolAfter: (kept) => poolAfter(prefixes, kept),
    });
    expect(chain?.steps.map((step) => step.currency)).toEqual(["Orb of Alteration", "Regal Orb"]);
    expect(chain?.costs).toEqual([
      { currency: "Orb of Alteration", amount: 20000 },
      { currency: "Regal Orb", amount: 100 },
    ]);
  });
});

const fossilPool: WeightedAffix[] = [
  { id: "fire", kind: "prefix", weight: 100, tags: ["fire"] },
  { id: "cold", kind: "prefix", weight: 100, tags: ["cold"] },
];

describe("fossil weights", () => {
  it("multiplies a matching mod by 10 for weight 1000 and drops a zeroed mod", () => {
    expect(adjustedFossilWeight(100, ["fire"], [{ tag: "fire", weight: 1000 }])).toBe(1000);
    expect(adjustedFossilWeight(100, ["fire"], [{ tag: "fire", weight: 0 }])).toBe(0);
    const rows = fossilPaths({
      pool: fossilPool,
      desiredIds: ["fire"],
      prefixCount: 1,
      suffixCount: 0,
      fossils: [
        {
          name: "Scorched Fossil",
          positive: [{ tag: "fire", weight: 1000 }],
          negative: [{ tag: "cold", weight: 0 }],
        },
        { name: "Frigid Fossil", positive: [], negative: [{ tag: "fire", weight: 0 }] },
        { name: "", positive: [{ tag: "fire", weight: 1000 }], negative: [] },
      ],
    });
    expect(rows.map((row) => row.fossil)).toEqual(["Scorched Fossil"]);
    expect(rows[0]?.chance).toBeCloseTo(1000 / 1000);
  });

  it("prices every fossil as one Fossil amount", () => {
    const fire: CatalogMod = {
      id: "fire",
      domain: "item",
      text: "Adds Fire Damage",
      side: "prefix",
      groups: ["fire"],
      requiredLevel: 1,
      tags: ["fire"],
      addedTags: [],
      spawnWeights: [{ tag: "default", weight: 100 }],
      generationWeights: [],
      modType: "Fire",
      stats: [],
    };
    const vest = {
      id: "vest",
      name: "Plate Vest",
      itemClass: "Body Armour",
      tags: ["default"],
      implicitCount: 0,
      jewel: false,
    };
    const planned = planCraftPaths({
      base: vest,
      itemLevel: 86,
      fractured: false,
      influences: [],
      mods: [fire],
      selected: [{ mod: fire, fractured: false, crafted: false }],
      fossils: [
        { name: "Scorched Fossil", positive: [{ tag: "fire", weight: 1000 }], negative: [] },
        { name: "Jagged Fossil", positive: [{ tag: "physical", weight: 1000 }], negative: [] },
      ],
      essences: [],
      benchOptions: [],
      crafted: [],
      unmatchedCrafted: [],
    });
    const fossilRows = planned.paths.filter((path) => path.id.startsWith("fossil:"));
    expect(fossilRows.map((path) => path.label)).toEqual([
      "Scorched Fossil, given 1 prefix and 0 suffixes",
      "Jagged Fossil, given 1 prefix and 0 suffixes",
    ]);
    expect(fossilRows.every((path) => path.costs.length === 1 && path.costs[0]?.currency === "Fossil")).toBe(true);
    expect(costUnit("Fossil")).toBe("fossils");
    expect(costUnit("Chaos Orb")).toBe("Chaos Orb");
  });

  it("keeps delve mods out of chaos and inside a fossil roll", () => {
    const craft: CatalogMod = {
      id: "fire",
      domain: "item",
      text: "Adds Fire Damage",
      side: "prefix",
      groups: ["fire"],
      requiredLevel: 1,
      tags: ["fire"],
      addedTags: [],
      spawnWeights: [{ tag: "default", weight: 100 }],
      generationWeights: [],
      modType: "Fire",
      stats: [],
    };
    const delve: CatalogMod = {
      ...craft,
      id: "delve-fire",
      domain: "delve",
      groups: ["delve-fire"],
      text: "Avoid Fire",
      spawnWeights: [{ tag: "body_armour", weight: 100 }, { tag: "default", weight: 0 }],
    };
    const planned = planCraftPaths({
      base: {
        id: "vest",
        name: "Plate Vest",
        itemClass: "Body Armour",
        tags: ["body_armour", "default"],
        implicitCount: 0,
        jewel: false,
      },
      itemLevel: 86,
      fractured: false,
      influences: [],
      mods: [craft, delve],
      selected: [{ mod: craft, fractured: false, crafted: false }],
      fossils: [{ name: "Scorched Fossil", positive: [{ tag: "fire", weight: 1000 }], negative: [] }],
      essences: [],
      benchOptions: [],
      crafted: [],
      unmatchedCrafted: [],
    });
    expect(planned.paths.find((path) => path.id === "chaos")?.chance).toBeCloseTo(1);
    expect(planned.paths.find((path) => path.id === "fossil:Scorched Fossil")?.chance).toBeCloseTo(0.5);
  });
});

describe("benchOptionFitsBase", () => {
  const plate = ["str_armour", "body_armour", "armour", "default"];
  const jerkin = ["dex_armour", "body_armour", "armour", "default"];
  const robe = ["int_armour", "body_armour", "armour", "default"];
  const lamellar = ["str_dex_armour", "body_armour", "armour", "default"];

  it("keeps a defence craft only when the base tags provide that defence", () => {
    expect(benchOptionFitsBase({ tags: ["defences", "evasion"] }, plate)).toBe(false);
    expect(benchOptionFitsBase({ tags: ["defences", "energy_shield"] }, plate)).toBe(false);
    expect(benchOptionFitsBase({ tags: ["defences", "armour"] }, plate)).toBe(true);
    expect(benchOptionFitsBase({ tags: ["defences", "evasion"] }, jerkin)).toBe(true);
    expect(benchOptionFitsBase({ tags: ["defences", "armour"] }, jerkin)).toBe(false);
    expect(benchOptionFitsBase({ tags: ["defences", "energy_shield"] }, robe)).toBe(true);
    expect(benchOptionFitsBase({ tags: ["defences", "armour", "evasion"] }, plate)).toBe(false);
    expect(benchOptionFitsBase({ tags: ["defences", "armour", "evasion"] }, lamellar)).toBe(true);
  });

  it("keeps a craft with no defence tag", () => {
    expect(benchOptionFitsBase({ tags: ["resource", "life"] }, plate)).toBe(true);
    expect(benchOptionFitsBase({ tags: [] }, plate)).toBe(true);
    expect(benchOptionFitsBase({}, plate)).toBe(true);
  });
});

describe("bench and best", () => {
  it("adds each bench craft once and leaves an unmatched craft out of the total", () => {
    const attached = attachBenchCrafts(
      [{ id: "chaos", label: "Chaos, given 1 prefix and 0 suffixes", chance: 0.5, costs: [{ currency: "Chaos Orb", amount: 2 }] }],
      {
        matched: [
          { text: "+(70-79) to maximum Life", costs: [{ currency: "Chaos Orb", amount: 4 }] },
          { text: "+(10-20)% to Fire Resistance", costs: [{ currency: "Orb of Alteration", amount: 1 }] },
        ],
        unmatched: ["Totally Unknown Craft"],
        multimod: { text: "Can have up to 3 Crafted Modifiers", costs: [{ currency: "Divine Orb", amount: 2 }] },
      },
    );
    expect(attached.paths[0]?.costs).toEqual([
      { currency: "Chaos Orb", amount: 6 },
      { currency: "Orb of Alteration", amount: 1 },
      { currency: "Divine Orb", amount: 2 },
    ]);
    expect(attached.unmatched).toEqual(["Totally Unknown Craft"]);
  });

  it("marks the lower priced path only when every compared currency has a price", () => {
    const paths = [
      { id: "alts", chance: 1, costs: [{ currency: "Orb of Alteration", amount: 100 }] },
      { id: "chaos", chance: 1, costs: [{ currency: "Chaos Orb", amount: 10 }] },
    ];
    expect(bestCraftPath(paths, { "Orb of Alteration": 1, "Chaos Orb": 20 }).bestId).toBe("alts");
    const missing = bestCraftPath(paths, { "Orb of Alteration": 1, "Chaos Orb": null });
    expect(missing.bestId).toBeNull();
    expect(missing.missingPrices).toEqual(["Chaos Orb"]);
  });
});
