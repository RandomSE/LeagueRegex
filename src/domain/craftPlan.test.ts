import { describe, expect, it } from "vitest";
import {
  chooseFracture,
  chooseInfluence,
  craftPoolNote,
  describeMods,
  filterBases,
  fractureDisabled,
  groupModListings,
  influenceDisabled,
  isJewelBase,
  itemTags,
  parseCraftPaste,
  selectionBlock,
  type CatalogBase,
  type CatalogMod,
} from "./craftPlan";

const prefix = (id: string, group: string) => ({
  id,
  side: "prefix" as const,
  groups: [group],
  requiredLevel: 1,
  spawnWeight: 1000,
});

describe("selectionBlock", () => {
  it("blocks a fourth prefix on a non-jewel and a third prefix on a jewel", () => {
    const filled = [prefix("a", "a"), prefix("b", "b"), prefix("c", "c")];
    expect(selectionBlock({ jewel: false, itemLevel: 86, selected: filled, candidate: prefix("d", "d") })).toBe(
      "Prefix cap is 3.",
    );
    const fractured = filled.map((mod) => ({ ...mod, fractured: true }));
    expect(selectionBlock({ jewel: false, itemLevel: 86, selected: fractured, candidate: prefix("d", "d") })).toBe(
      "Prefix cap is 3.",
    );
    expect(
      selectionBlock({
        jewel: true,
        itemLevel: 86,
        selected: [prefix("a", "a"), prefix("b", "b")],
        candidate: prefix("c", "c"),
      }),
    ).toBe("Prefix cap is 2.");
    expect(isJewelBase("AbyssJewel", "Murderous Eye Jewel")).toBe(true);
    expect(isJewelBase("Thrusting One Hand Sword", "Jewelled Foil")).toBe(false);
  });

  it("rejects an implicit and a second mod from the same group", () => {
    expect(
      selectionBlock({
        jewel: false,
        itemLevel: 86,
        selected: [],
        candidate: { ...prefix("implicit", "implicit"), side: "implicit" },
      }),
    ).toBe("Implicit mods cannot be selected.");
    expect(
      selectionBlock({
        jewel: false,
        itemLevel: 86,
        selected: [prefix("life-low", "life")],
        candidate: prefix("life-high", "life"),
      }),
    ).toBe("Shares a group with a selected mod.");
  });

  it("blocks spawn weight 0 and a mod above the item level", () => {
    expect(
      selectionBlock({
        jewel: false,
        itemLevel: 86,
        selected: [],
        candidate: { ...prefix("empty", "empty"), spawnWeight: 0 },
      }),
    ).toBe("Spawn weight is 0.");
    expect(
      selectionBlock({
        jewel: false,
        itemLevel: 20,
        selected: [],
        candidate: { ...prefix("high", "high"), requiredLevel: 46 },
      }),
    ).toBe("Required level is above the item level.");
  });
});

describe("fracture and influence", () => {
  it("clears the other side of the switch and disables it", () => {
    const fractured = chooseFracture({ fractured: false, influences: ["Shaper"] }, true);
    expect(fractured.flags).toEqual({ fractured: true, influences: [] });
    expect(influenceDisabled(fractured.flags)).toBe(true);
    expect(chooseInfluence(fractured.flags, "Elder")).toEqual({
      flags: fractured.flags,
      reason: "Fracture is selected, so influence is disabled.",
    });

    const open = chooseFracture(fractured.flags, false);
    const influenced = chooseInfluence(open.flags, "Elder");
    expect(influenced.flags).toEqual({ fractured: false, influences: ["Elder"] });
    expect(fractureDisabled(influenced.flags)).toBe(true);
    expect(chooseFracture(influenced.flags, true).flags).toEqual({ fractured: true, influences: [] });
    expect(chooseInfluence({ fractured: false, influences: ["Shaper", "Elder"] }, "Crusader").reason).toBe(
      "A third influence cannot be selected.",
    );
  });
});

const vest: CatalogBase = {
  id: "vest",
  name: "Plate Vest",
  itemClass: "Body Armour",
  tags: ["body_armour", "armour", "default"],
  implicitCount: 1,
  jewel: false,
};

const life: CatalogMod = {
  id: "life",
  domain: "item",
  text: "+(70-79) to maximum Life",
  side: "prefix",
  groups: ["IncreasedLife"],
  requiredLevel: 1,
  tags: ["life"],
  addedTags: [],
  spawnWeights: [{ tag: "default", weight: 1000 }],
  generationWeights: [],
  modType: "IncreasedLife",
  stats: [{ min: 70, max: 79 }],
};

const catalog = { bases: [vest], mods: [life] };

function listedMod(id: string, overrides: Partial<CatalogMod>): CatalogMod {
  return { ...life, id, groups: [id], text: id, stats: [], ...overrides };
}

describe("describeMods", () => {
  const armour = listedMod("armour", {
    text: "+(100-120) to Armour",
    spawnWeights: [{ tag: "str_armour", weight: 1000 }, { tag: "default", weight: 0 }],
  });
  const essence = listedMod("essence-es", {
    text: "+(10-15) to maximum Energy Shield",
    spawnWeights: [{ tag: "int_armour", weight: 1000 }, { tag: "default", weight: 0 }],
  });
  const delve = listedMod("delve-fire", {
    domain: "delve",
    text: "(8-10)% chance to Avoid Fire Damage from Hits",
    spawnWeights: [{ tag: "body_armour", weight: 2000 }, { tag: "default", weight: 0 }],
    tags: ["fire"],
  });
  const unveiled = listedMod("unveiled-str", {
    domain: "unveiled",
    side: "suffix",
    text: "+(31-35) to Strength and Dexterity",
    spawnWeights: [{ tag: "body_armour", weight: 600 }, { tag: "default", weight: 0 }],
  });
  const shaper = listedMod("shaper-gem", {
    text: "+1 to Level of Socketed Skill Gems",
    spawnWeights: [{ tag: "body_armour_shaper", weight: 400 }, { tag: "default", weight: 0 }],
  });
  const plate: CatalogBase = {
    ...vest,
    tags: ["str_armour", "body_armour", "armour", "default"],
    influenceTags: ["body_armour_shaper"],
  };

  it("uses the class influence tags and does not invent a tag per base tag", () => {
    const tags = itemTags(plate.tags, ["Shaper"], [], plate.influenceTags);
    expect(tags).toContain("body_armour_shaper");
    expect(tags).not.toContain("default_shaper");
    expect(tags).not.toContain("armour_shaper");
  });

  it("splits craft, essence, delve, and unveiled weights and percents", () => {
    const rows = describeMods({
      mods: [life, armour, essence, delve, unveiled, shaper],
      base: plate,
      itemLevel: 86,
      influences: ["Shaper"],
      kept: [],
      essenceModIds: ["essence-es"],
    });
    const prefixes = rows.filter(
      (row) => (row.source === "craft" || row.source === "influence") && row.mod.side === "prefix",
    );
    expect(prefixes.map((row) => row.mod.id).sort()).toEqual(["armour", "life", "shaper-gem"]);
    expect(prefixes.reduce((sum, row) => sum + (row.percent ?? 0), 0)).toBeCloseTo(1);
    expect(rows.find((row) => row.mod.id === "shaper-gem")).toMatchObject({ source: "influence", weight: 400 });
    expect(rows.find((row) => row.mod.id === "shaper-gem")?.percent).toBeCloseTo(400 / 2400);
    expect(rows.find((row) => row.mod.id === "essence-es")?.source).toBe("essence");
    expect(rows.find((row) => row.mod.id === "delve-fire")).toMatchObject({ source: "delve", weight: 2000, percent: 1 });
    expect(rows.find((row) => row.mod.id === "unveiled-str")).toMatchObject({ source: "unveiled", weight: 600, percent: 1 });
    const hidden = describeMods({
      mods: [shaper],
      base: plate,
      itemLevel: 86,
      influences: [],
      kept: [],
      essenceModIds: [],
    });
    expect(hidden).toEqual([]);
  });
});

describe("groupModListings", () => {
  function row(
    id: string,
    side: "prefix" | "suffix",
    source: "craft" | "influence" | "delve" | "unveiled" | "essence",
    weight = 1,
    requiredLevel = 1,
    group = id,
  ) {
    return {
      mod: listedMod(id, { side, requiredLevel, groups: [group] }),
      weight,
      percent: weight > 0 ? 1 : null,
      source,
    };
  }

  it("splits craft prefixes, craft suffixes, unveiled, essences, and other sources", () => {
    const groups = groupModListings([
      row("p", "prefix", "craft"),
      row("s", "suffix", "craft"),
      row("u", "prefix", "unveiled"),
      row("e", "prefix", "essence", 0),
      row("d", "suffix", "delve"),
      row("i", "prefix", "influence"),
    ]);
    expect(groups.map((group) => group.title)).toEqual(["Prefixes", "Suffixes", "Unveiled", "Essences", "Other"]);
    expect(groups[4].rows.map((entry) => entry.mod.id).sort()).toEqual(["d", "i"]);
  });

  it("omits an empty section and keeps each family in tier order with its own weight", () => {
    const groups = groupModListings([
      row("phys-low", "prefix", "craft", 1000, 1, "PhysicalDamage"),
      row("life-low", "prefix", "craft", 1000, 1, "IncreasedLife"),
      row("phys-high", "prefix", "craft", 200, 80, "PhysicalDamage"),
    ]);
    expect(groups.map((group) => group.title)).toEqual(["Prefixes"]);
    expect(groups[0].rows.map((entry) => entry.mod.id)).toEqual(["life-low", "phys-high", "phys-low"]);
    expect(groups[0].rows.map((entry) => entry.weight)).toEqual([1000, 200, 1000]);
  });

  it("returns no sections for an empty list", () => {
    expect(groupModListings([])).toEqual([]);
  });
});

describe("craftPoolNote", () => {
  function row(id: string, side: "prefix" | "suffix", source: "craft" | "influence" | "delve") {
    return {
      mod: listedMod(id, { side }),
      weight: 1,
      percent: 1,
      source,
    };
  }

  it("names the shared prefix pool when influence prefixes sit in Other", () => {
    const rows = [row("life", "prefix", "craft"), row("gem", "prefix", "influence"), row("fire", "prefix", "delve")];
    expect(craftPoolNote("Prefixes", rows)).toMatch(/prefix pool/i);
    expect(craftPoolNote("Suffixes", rows)).toBeNull();
    expect(craftPoolNote("Other", rows)).toMatch(/influence/i);
    expect(craftPoolNote("Unveiled", rows)).toBeNull();
  });

  it("stays quiet when no influence mod is listed", () => {
    const rows = [row("life", "prefix", "craft"), row("fire", "prefix", "delve")];
    expect(craftPoolNote("Prefixes", rows)).toBeNull();
    expect(craftPoolNote("Other", rows)).toBeNull();
  });
});

describe("parseCraftPaste", () => {
  it("finds a later Rarity line, names the implicit, and gives a fractured influenced item no path", () => {
    const parsed = parseCraftPaste(
      `Item Class: Body Armours
Rarity: Rare
Doom Wrap
Plate Vest
--------
Item Level: 86
--------
+30 to Strength
--------
+75 to maximum Life
--------
Shaper Item
Fractured Item`,
      catalog,
    );
    expect(parsed.status).toBe("blocked");
    expect(parsed.reason).toMatch(/fracture/i);
    expect(parsed.reason).toMatch(/influence/i);
    expect(parsed.ignoredImplicits).toEqual(["+30 to Strength"]);
    expect(parsed.status === "ready").toBe(false);
  });

  it("does not guess a fractured mod from the Fractured Item line", () => {
    const parsed = parseCraftPaste(
      `Rarity: Rare
Doom Wrap
Plate Vest
Item Level: 84
Implicits: 0
+75 to maximum Life
Fractured Item`,
      catalog,
    );
    expect(parsed.status).toBe("unknown-fracture");
    expect(parsed.reason).toMatch(/unknown/i);
    expect(parsed.status === "ready").toBe(false);
  });

  it("blocks a synthesised item and keeps a tagged fracture on the matched mod", () => {
    const synthesised = parseCraftPaste(
      `Rarity: Rare
Doom Wrap
Plate Vest
Item Level: 86
Implicits: 0
+75 to maximum Life
Synthesised Item`,
      catalog,
    );
    expect(synthesised.status).toBe("blocked");
    expect(synthesised.reason).toMatch(/synthesised/i);

    const tagged = parseCraftPaste(
      `Rarity: Rare
Doom Wrap
Plate Vest
Item Level: 84
Implicits: 1
+30 to Strength
{fractured}+75 to maximum Life`,
      catalog,
    );
    expect(tagged.status).toBe("ready");
    if (tagged.status !== "ready") return;
    expect(tagged.itemLevel).toBe(84);
    expect(tagged.baseId).toBe("vest");
    expect(tagged.fractured).toBe(true);
    expect(tagged.influences).toEqual([]);
    expect(tagged.ignoredImplicits).toEqual(["+30 to Strength"]);
    expect(tagged.mods).toEqual([{ id: "life", fractured: true, crafted: false }]);
  });
});

describe("filterBases", () => {
  function namedBase(name: string, itemClass: string): CatalogBase {
    return { id: name, name, itemClass, tags: [], implicitCount: 0, jewel: false };
  }

  const catalog = [
    namedBase("Plate Vest", "Body Armour"),
    namedBase("Plated Gauntlets", "Gloves"),
    namedBase("Simple Robe", "Body Armour"),
    namedBase("Rusted Sword", "One Hand Sword"),
  ];

  it("returns every name match and narrows as the query grows", () => {
    const wide = filterBases(catalog, "p").map((base) => base.name);
    const narrower = filterBases(catalog, "pl").map((base) => base.name);
    const tight = filterBases(catalog, "pla").map((base) => base.name);
    expect(wide).toEqual(["Plate Vest", "Simple Robe", "Plated Gauntlets"]);
    expect(narrower.every((name) => wide.includes(name))).toBe(true);
    expect(narrower).toEqual(["Plate Vest", "Simple Robe", "Plated Gauntlets"]);
    expect(tight).toEqual(["Plate Vest", "Plated Gauntlets"]);
    expect(tight.every((name) => narrower.includes(name))).toBe(true);
    expect(filterBases(catalog, "e")).toHaveLength(4);
  });

  it("returns nothing for a blank query or a query with no name", () => {
    expect(filterBases(catalog, "")).toEqual([]);
    expect(filterBases(catalog, "   ")).toEqual([]);
    expect(filterBases(catalog, "zzz")).toEqual([]);
  });

  it("matches a middle fragment without caring about case", () => {
    expect(filterBases(catalog, "VEST").map((base) => base.name)).toEqual(["Plate Vest"]);
  });
});
