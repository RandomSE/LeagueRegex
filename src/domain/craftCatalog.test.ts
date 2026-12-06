import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { benchOptionFitsBase, type BenchOption } from "./craftPaths";
import { describeMods, spawnableMods, type CatalogBase, type CatalogMod } from "./craftPlan";

function readData(name: string): unknown {
  return JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), "utf8"));
}

describe("craft snapshot", () => {
  it("stores equipment bases, explicit mods, fossils, essences, and class bench options", () => {
    const bases = readData("craft-bases.json") as {
      name: string;
      itemClass: string;
      tags: string[];
      jewel: boolean;
    }[];
    const mods = readData("craft-mods.json") as {
      id: string;
      text: string;
      side: string;
      groups: string[];
      requiredLevel: number;
      tags: string[];
      addedTags: string[];
      spawnWeights: { tag: string; weight: number }[];
      generationWeights: { tag: string; weight: number }[];
      modType: string;
    }[];
    const fossils = readData("craft-fossils.json") as {
      name: string;
      positive: { tag: string; weight: number }[];
      negative: { tag: string; weight: number }[];
    }[];
    const essences = readData("craft-essences.json") as {
      name: string;
      level: number | null;
      mods: Record<string, string>;
    }[];
    const bench = readData("craft-bench.json") as {
      text: string;
      side: string | null;
      itemClasses: string[];
      costs: { currency: string; amount: number }[];
    }[];

    expect(bases.some((base) => base.name === "Plate Vest" && base.jewel === false && base.tags.includes("default"))).toBe(
      true,
    );
    expect(bases.some((base) => base.itemClass === "Jewel" && base.jewel === true)).toBe(true);
    expect(bases.some((base) => base.name === "Jewelled Foil" && base.jewel === false)).toBe(true);
    expect(bases.some((base) => base.itemClass === "LifeFlask" || base.itemClass === "Map")).toBe(false);

    const life = mods.find((mod) => mod.id === "IncreasedLife0");
    expect(life?.side).toBe("prefix");
    expect(life?.groups).toContain("IncreasedLife");
    expect(life?.modType).toBe("IncreasedLife");
    expect(life?.requiredLevel).toBe(1);
    expect(life?.text).toContain("maximum Life");
    expect(life?.spawnWeights.some((entry) => entry.tag === "default" && entry.weight === 1000)).toBe(true);
    expect(Array.isArray(life?.generationWeights)).toBe(true);
    expect(Array.isArray(life?.tags)).toBe(true);
    expect(Array.isArray(life?.addedTags)).toBe(true);

    expect(fossils.length).toBeGreaterThan(0);
    expect(fossils.every((fossil) => fossil.name.length > 0)).toBe(true);
    const jagged = fossils.find((fossil) => fossil.name === "Jagged Fossil");
    expect(jagged?.positive).toEqual([{ tag: "physical", weight: 1000 }]);
    expect(jagged?.negative).toEqual([{ tag: "chaos", weight: 0 }]);

    const hatred = essences.find((essence) => essence.name === "Whispering Essence of Hatred");
    expect(hatred?.level).toBe(35);
    expect(hatred?.mods["Body Armour"]).toBe("ColdResist1");

    const lock = bench.find(
      (option) => option.text === "Prefix Modifiers cannot be changed" && option.itemClasses.includes("Body Armour"),
    );
    expect(lock?.costs.some((cost) => cost.amount > 0 && cost.currency.length > 0)).toBe(true);
    expect(bench.some((option) => option.text === "Can have up to 3 Crafted Modifiers")).toBe(true);
  });

  it("lists only the mods that can spawn on that base", () => {
    const bases = readData("craft-bases.json") as CatalogBase[];
    const mods = readData("craft-mods.json") as CatalogMod[];
    const plate = bases.find((base) => base.name === "Plate Vest");
    const cobalt = bases.find((base) => base.name === "Cobalt Jewel");
    const eye = bases.find((base) => base.name === "Hypnotic Eye Jewel");
    const cluster = bases.find((base) => base.name === "Large Cluster Jewel");
    expect(plate && cobalt && eye && cluster).toBeTruthy();
    if (!plate || !cobalt || !eye || !cluster) return;

    const armour = spawnableMods(mods, plate, 86, [], []);
    expect(armour.every((mod) => mod.domain === "item")).toBe(true);
    expect(armour.some((mod) => mod.text.includes("Dual Wielding"))).toBe(false);
    expect(armour.some((mod) => mod.text.includes("while holding a Shield"))).toBe(false);
    expect(armour.some((mod) => mod.text.includes("maximum Life"))).toBe(true);
    expect(armour.some((mod) => mod.spawnWeights.some((entry) => entry.tag === "str_armour" && entry.weight > 0))).toBe(true);

    const jewel = spawnableMods(mods, cobalt, 86, [], []);
    expect(jewel.every((mod) => mod.domain === "jewel")).toBe(true);
    expect(jewel.some((mod) => mod.id === "IncreasedLife0")).toBe(false);
    expect(jewel.length).toBeGreaterThan(0);

    const abyss = spawnableMods(mods, eye, 86, [], []);
    expect(abyss.every((mod) => mod.domain === "abyss_jewel")).toBe(true);
    expect(abyss.some((mod) => mod.text.includes("Dual Wielding"))).toBe(true);
    expect(abyss.some((mod) => mod.id === "IncreasedLife0")).toBe(false);

    const clusterMods = spawnableMods(mods, cluster, 86, [], []);
    expect(clusterMods.every((mod) => mod.domain === "affliction_jewel")).toBe(true);
    expect(clusterMods.some((mod) => mod.id === "IncreasedLife0")).toBe(false);
    expect(clusterMods.length).toBeGreaterThan(0);
  });

  it("shows Plate Vest craft weights and the separate essence, delve, and unveiled pools", () => {
    const bases = readData("craft-bases.json") as CatalogBase[];
    const mods = readData("craft-mods.json") as CatalogMod[];
    const essences = readData("craft-essences.json") as { mods: Record<string, string> }[];
    const plate = bases.find((base) => base.name === "Plate Vest");
    expect(plate?.influenceTags).toContain("body_armour_shaper");
    if (!plate) return;
    const rows = describeMods({
      mods,
      base: plate,
      itemLevel: 86,
      influences: [],
      kept: [],
      essenceModIds: essences.flatMap((essence) => essence.mods["Body Armour"] ?? []),
    });
    const strength = rows.find((row) => row.mod.id === "Strength1");
    expect(strength).toMatchObject({ source: "craft", weight: 1000 });
    expect(strength?.percent).toBeGreaterThan(0);
    expect(rows.some((row) => row.source === "craft" && row.mod.text.includes("Armour"))).toBe(true);
    expect(rows.find((row) => row.mod.id === "LocalIncreasedEnergyShield1")?.source).toBe("essence");
    expect(rows.some((row) => row.source === "delve" && row.mod.text.includes("Avoid Fire Damage"))).toBe(true);
    expect(rows.some((row) => row.source === "unveiled" && row.weight > 0)).toBe(true);
    const prefixCraft = rows.filter((row) => row.source === "craft" && row.mod.side === "prefix");
    expect(prefixCraft.reduce((sum, row) => sum + (row.percent ?? 0), 0)).toBeCloseTo(1);
    const armourTiers = rows.filter(
      (row) =>
        row.source === "craft" &&
        row.mod.text.includes("% increased Armour") &&
        !row.mod.text.includes("Evasion") &&
        !row.mod.text.includes("Energy Shield") &&
        !row.mod.text.includes("Life") &&
        !row.mod.text.includes("Stun"),
    );
    expect(armourTiers.length).toBeGreaterThan(3);
    expect(new Set(armourTiers.map((row) => row.weight))).toEqual(new Set([1000]));
    const hybrid = rows.filter((row) => row.mod.groups[0] === "BaseLocalDefencesAndLife");
    expect(new Set(hybrid.map((row) => row.weight))).toEqual(new Set([500, 1000]));
  });

  it("keeps one-hand physical damage tier steps from the export", () => {
    const bases = readData("craft-bases.json") as CatalogBase[];
    const mods = readData("craft-mods.json") as CatalogMod[];
    const sword = bases.find((base) => base.name === "Rusted Sword");
    expect(sword).toBeTruthy();
    if (!sword) return;
    const rows = describeMods({
      mods,
      base: sword,
      itemLevel: 86,
      influences: [],
      kept: [],
      essenceModIds: [],
    });
    const physical = rows.filter(
      (row) => row.source === "craft" && row.mod.groups.includes("PhysicalDamage") && row.mod.text.startsWith("Adds"),
    );
    const weights = new Set(physical.map((row) => row.weight));
    expect(weights.has(1000)).toBe(true);
    expect(weights.has(800)).toBe(true);
    expect(weights.has(200)).toBe(true);
    expect(weights.size).toBeGreaterThan(1);
  });

  it("matches the increased physical damage percent family on a one-hand sword", () => {
    const bases = readData("craft-bases.json") as CatalogBase[];
    const mods = readData("craft-mods.json") as CatalogMod[];
    const sword = bases.find((base) => base.name === "Rusted Sword");
    expect(sword).toBeTruthy();
    if (!sword) return;
    const rows = describeMods({
      mods,
      base: sword,
      itemLevel: 86,
      influences: [],
      kept: [],
      essenceModIds: [],
    });
    const family = rows.filter(
      (row) =>
        row.source === "craft" &&
        row.mod.text.includes("% increased Physical Damage") &&
        !row.mod.text.includes("Accuracy") &&
        !row.mod.text.includes("Attack") &&
        !row.mod.text.includes("Critical") &&
        !row.mod.text.includes("Elemental"),
    );
    expect(family.map((row) => row.weight).sort((left, right) => left - right)).toEqual([
      25, 50, 100, 200, 400, 1000, 1000, 1000,
    ]);
  });

  it("hides defence bench crafts the base tags cannot support", () => {
    const bench = readData("craft-bench.json") as BenchOption[];
    const bases = readData("craft-bases.json") as CatalogBase[];
    const plate = bases.find((base) => base.name === "Plate Vest");
    const jerkin = bases.find((base) => base.name === "Shabby Jerkin");
    const lamellar = bases.find((base) => base.name === "Battle Lamellar");
    expect(plate && jerkin && lamellar).toBeTruthy();
    if (!plate || !jerkin || !lamellar) return;
    const forBase = (base: CatalogBase) =>
      bench.filter((option) => option.itemClasses.includes(base.itemClass) && benchOptionFitsBase(option, base.tags));
    const plateCrafts = forBase(plate);
    expect(plateCrafts.some((option) => option.text.includes("increased Evasion"))).toBe(false);
    expect(plateCrafts.some((option) => option.text.includes("increased Energy Shield"))).toBe(false);
    expect(plateCrafts.some((option) => option.text.includes("to maximum Life"))).toBe(true);
    expect(
      plateCrafts.some(
        (option) =>
          option.text.includes("increased Armour") &&
          !option.text.includes("Evasion") &&
          !option.text.includes("Energy Shield"),
      ),
    ).toBe(true);
    const dexCrafts = forBase(jerkin);
    expect(dexCrafts.some((option) => option.text.includes("increased Evasion Rating"))).toBe(true);
    expect(
      dexCrafts.some(
        (option) => option.text.includes("increased Armour") && !option.text.includes("Evasion"),
      ),
    ).toBe(false);
    const hybrid = forBase(lamellar);
    expect(hybrid.some((option) => option.text.includes("increased Armour and Evasion"))).toBe(true);
    expect(hybrid.some((option) => option.text.includes("increased Energy Shield"))).toBe(false);
  });
});