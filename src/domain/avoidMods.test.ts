import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AVOID_SCARY_MIN, searchAvoidMods, selectAvoidMods } from "./avoidMods";
import type { ExplicitMod } from "./catalog";

const catalog: ExplicitMod[] = [
  { id: "explicit.stat_leech", text: "Monsters cannot be Leeched from" },
  { id: "explicit.stat_mirage", text: "Area contains a Mirage" },
  { id: "explicit.stat_thorns", text: "Rare Monsters have Elemental Thorns reflecting # Elemental Damage" },
];

const tokens = [
  { id: 1, rawText: "Monsters cannot be Leeched from", options: { scary: 650 } },
  { id: 2, rawText: "Area contains a Mirage", options: { scary: 0 } },
  { id: 3, rawText: "Area is inhabited by Cultists of Kitava", options: { scary: 4 } },
  {
    id: 4,
    rawText: "Rare Monsters have Elemental Thorns reflecting (900-1500) Elemental Damage",
    options: { scary: 1001 },
  },
  { id: 5, rawText: "Missing from catalog", options: { scary: 500 } },
  { id: 6, rawText: "No trade id", options: { scary: 800 } },
];

const tradeIds: Record<string, string> = {
  "1": "explicit.stat_leech",
  "2": "explicit.stat_mirage",
  "3": "explicit.stat_inhabited",
  "4": "explicit.stat_thorns",
  "5": "explicit.stat_missing",
};

describe("selectAvoidMods", () => {
  it("keeps public scary mods that exist in the catalog, highest first", () => {
    const mods = selectAvoidMods(tokens, tradeIds, catalog);
    expect(AVOID_SCARY_MIN).toBe(100);
    expect(mods.map((mod) => mod.id)).toEqual(["explicit.stat_thorns", "explicit.stat_leech"]);
    expect(mods[0]?.text).toBe("Rare Monsters have Elemental Thorns reflecting # Elemental Damage");
    expect(mods[0]?.scary).toBe(1001);
  });

  it("searches the avoid menu and returns every mod for an empty query", () => {
    const mods = selectAvoidMods(tokens, tradeIds, catalog);
    expect(searchAvoidMods(mods, "").map((mod) => mod.id)).toEqual(mods.map((mod) => mod.id));
    expect(searchAvoidMods(mods, "LEECH").map((mod) => mod.id)).toEqual(["explicit.stat_leech"]);
    expect(searchAvoidMods(mods, "zzzz")).toEqual([]);
  });
});

describe("avoid-mods snapshot", () => {
  it("is the 3.30 public avoid list matched to trade ids", () => {
    const file = JSON.parse(readFileSync(new URL("../data/avoid-mods.json", import.meta.url), "utf8")) as {
      source: string;
      patch: string;
      mods: { id: string; text: string; scary: number }[];
    };
    const explicit = JSON.parse(
      readFileSync(new URL("../data/explicit-mods.json", import.meta.url), "utf8"),
    ) as ExplicitMod[];
    const known = new Set(explicit.map((mod) => mod.id));
    expect(file.source).toBe("https://data.poe.re");
    expect(file.patch.startsWith("3.30")).toBe(true);
    expect(file.mods.length).toBeGreaterThan(20);
    for (const mod of file.mods) {
      expect(mod.scary).toBeGreaterThanOrEqual(100);
      expect(known.has(mod.id)).toBe(true);
      expect(explicit.find((entry) => entry.id === mod.id)?.text).toBe(mod.text);
    }
    expect(file.mods.some((mod) => mod.text.toLowerCase().includes("leech"))).toBe(true);
    expect(file.mods.some((mod) => mod.text.toLowerCase().includes("mirage"))).toBe(false);
    expect(file.mods.some((mod) => mod.text.includes("Elemental Thorns"))).toBe(true);
    expect(file.mods.some((mod) => mod.text.includes("Physical Thorns"))).toBe(true);
  });

  it("keeps elemental thorns when poe.re packs it onto the physical thorns token", () => {
    const mods = selectAvoidMods(
      [
        {
          id: 9,
          rawText:
            "Rare Monsters have Physical Thorns reflecting 1500 Physical Damage|Rare Monsters have Elemental Thorns reflecting 2500 Elemental Damage",
          options: { scary: 1001 },
        },
      ],
      { "9": "explicit.stat_physical" },
      [
        { id: "explicit.stat_physical", text: "Rare Monsters have Physical Thorns reflecting # Physical Damage" },
        { id: "explicit.stat_elemental", text: "Rare Monsters have Elemental Thorns reflecting # Elemental Damage" },
      ],
    );
    expect(mods.map((mod) => mod.id)).toEqual(["explicit.stat_elemental", "explicit.stat_physical"]);
  });
});
