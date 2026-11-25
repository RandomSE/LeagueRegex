import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defaultLeagueId, loadCatalog, searchExplicitMods } from "./catalog";

describe("catalog snapshot", () => {
  it("has more than 1000 explicit mods and a map_bonus filter", () => {
    const explicitMods = JSON.parse(
      readFileSync(new URL("../data/explicit-mods.json", import.meta.url), "utf8"),
    ) as Array<{ id: string; text: string }>;
    const filters = JSON.parse(
      readFileSync(new URL("../data/filters.json", import.meta.url), "utf8"),
    ) as Array<{ id: string; filters: Array<{ id: string }> }>;
    expect(explicitMods.length).toBeGreaterThan(1000);
    const mapGroup = filters.find((group) => group.id === "map_filters");
    expect(mapGroup?.filters.some((filter) => filter.id === "map_bonus")).toBe(true);
  });
});

describe("loadCatalog", () => {
  it("exposes league ids, min/max map filters, and explicit mods", () => {
    const catalog = loadCatalog();
    expect(catalog.leagueIds.length).toBeGreaterThan(0);
    expect(catalog.explicitMods.length).toBeGreaterThan(1000);
    expect(catalog.mapFloorFilters.some((filter) => filter.id === "map_bonus")).toBe(true);
    expect(catalog.mapFloorFilters.every((filter) => filter.id.length > 0 && filter.text.length > 0)).toBe(
      true,
    );
    expect(catalog.mapFloorFilters.some((filter) => filter.id === "map_blighted")).toBe(false);
  });

  it("filters explicit mods by a case-insensitive substring", () => {
    const catalog = loadCatalog();
    const sample = catalog.explicitMods.find((mod) => mod.text.length > 8);
    expect(sample).toBeDefined();
    const needle = sample?.text.slice(0, 6).toUpperCase() ?? "";
    const matches = searchExplicitMods(catalog.explicitMods, needle);
    expect(matches.some((mod) => mod.id === sample?.id)).toBe(true);
    expect(searchExplicitMods(catalog.explicitMods, "zzzz-not-a-mod-text")).toEqual([]);
    expect(searchExplicitMods(catalog.explicitMods, "   ")).toEqual([]);
  });

  it("chooses the first league id outside the permanent set", () => {
    expect(
      defaultLeagueId(["Standard", "Hardcore", "Ruthless", "Hardcore Ruthless", "Example"]),
    ).toBe("Example");
    expect(defaultLeagueId([])).toBe("");
  });
});
