import { describe, expect, it } from "vitest";
import { chaseRareMapSuffixes, dropDangerousMods, withTwiceCorruptedRare } from "./presets";

describe("filter presets", () => {
  it("replaces avoid ids with the catalog and ignores the current avoid list", () => {
    const currentAvoidIds = ["explicit.stat_old", "explicit.stat_a"];
    const avoidCatalogIds = ["explicit.stat_b", "explicit.stat_a", "explicit.stat_c"];
    expect(dropDangerousMods(currentAvoidIds, avoidCatalogIds)).toEqual([
      "explicit.stat_b",
      "explicit.stat_a",
      "explicit.stat_c",
    ]);
    expect(currentAvoidIds).toEqual(["explicit.stat_old", "explicit.stat_a"]);
    expect(avoidCatalogIds).toEqual(["explicit.stat_b", "explicit.stat_a", "explicit.stat_c"]);
  });

  it("appends missing include ids in catalog order without duplicates", () => {
    const currentIncludeIds = ["explicit.stat_c", "explicit.stat_extra"];
    const includeCatalogIds = ["explicit.stat_a", "explicit.stat_b", "explicit.stat_c"];
    expect(chaseRareMapSuffixes(currentIncludeIds, includeCatalogIds)).toEqual([
      "explicit.stat_c",
      "explicit.stat_extra",
      "explicit.stat_a",
      "explicit.stat_b",
    ]);
    expect(chaseRareMapSuffixes(["explicit.stat_b", "explicit.stat_a"], ["explicit.stat_a", "explicit.stat_b"])).toEqual([
      "explicit.stat_b",
      "explicit.stat_a",
    ]);
    expect(currentIncludeIds).toEqual(["explicit.stat_c", "explicit.stat_extra"]);
    expect(includeCatalogIds).toEqual(["explicit.stat_a", "explicit.stat_b", "explicit.stat_c"]);
  });

  it("leaves the other list argument unused", () => {
    expect(dropDangerousMods(["unused-avoid"], ["avoid-a", "avoid-b"])).toEqual(["avoid-a", "avoid-b"]);
    const includeIds = ["kept-include"];
    expect(chaseRareMapSuffixes(includeIds, ["include-a"])).toEqual(["kept-include", "include-a"]);
    expect(includeIds).toEqual(["kept-include"]);
    expect(dropDangerousMods(["include-a"], ["avoid-a"])).not.toContain("include-a");
    expect(chaseRareMapSuffixes(["avoid-a"], ["include-a"])).not.toContain("avoid-b");
  });

  it("marks a group as a rare twice-corrupted map and keeps the other filters", () => {
    const next = withTwiceCorruptedRare({
      itemRarityClass: "magic" as const,
      searchFilters: { misc: { mirrored: { option: "false" } }, trade: { price: { min: 10 } } },
    });
    expect(next.itemRarityClass).toBe("rare");
    expect(next.searchFilters).toEqual({
      misc: { mirrored: { option: "false" }, twice_corrupted: { option: "true" } },
      trade: { price: { min: 10 } },
    });
  });
});
