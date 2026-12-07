import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadIncludeModFile, searchIncludeMods } from "./includeMods";
import type { ExplicitMod } from "./catalog";

const expected = [
  ["explicit.stat_2436559047", "Area contains a Mirage"],
  ["explicit.stat_2896557935", "Area contains an Evocator of K'Tash"],
  ["explicit.stat_1290924623", "Area contains an Evocator of Ghorr"],
  ["explicit.stat_260515856", "Area contains an Evocator of Beidat"],
  ["explicit.stat_2788592463", "Area contains a buried Apex Sentinel"],
  ["explicit.stat_2712450522", "Area contains a buried Stalker Sentinel"],
  ["explicit.stat_70969043", "Area contains a buried Pandemonium Sentinel"],
  ["explicit.stat_2398157267", "Area contains a Mirror of Delirium"],
  ["explicit.stat_1975119765", "Area contains the Viridian Wildwood"],
] as const;

describe("include-mods file", () => {
  it("lists the nine 3.30 rare-map suffixes in order and keeps them out of avoid-mods", () => {
    const file = JSON.parse(readFileSync(new URL("../data/include-mods.json", import.meta.url), "utf8")) as {
      source: string;
      patch: string;
      mods: { id: string; text: string }[];
    };
    const explicit = JSON.parse(
      readFileSync(new URL("../data/explicit-mods.json", import.meta.url), "utf8"),
    ) as ExplicitMod[];
    const avoid = JSON.parse(readFileSync(new URL("../data/avoid-mods.json", import.meta.url), "utf8")) as {
      mods: { id: string }[];
    };
    const avoidIds = new Set(avoid.mods.map((mod) => mod.id));

    expect(file.source).toBe("explicit-mods.json");
    expect(file.patch).toBe("3.30.0.4");
    expect(file.mods.map((mod) => [mod.id, mod.text])).toEqual(expected.map((row) => [...row]));
    for (const [id, text] of expected) {
      expect(explicit.some((mod) => mod.id === id && mod.text === text)).toBe(true);
      expect(avoidIds.has(id)).toBe(false);
    }
    expect(loadIncludeModFile().mods.map((mod) => mod.id)).toEqual(expected.map(([id]) => id));
  });

  it("searches include mods by case-insensitive substring", () => {
    const mods = loadIncludeModFile().mods;
    expect(searchIncludeMods(mods, "").map((mod) => mod.id)).toEqual(mods.map((mod) => mod.id));
    expect(searchIncludeMods(mods, "VIRIDIAN").map((mod) => mod.id)).toEqual(["explicit.stat_1975119765"]);
    expect(searchIncludeMods(mods, "zzzz")).toEqual([]);
  });
});
