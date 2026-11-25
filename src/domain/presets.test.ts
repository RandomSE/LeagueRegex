import { describe, expect, it } from "vitest";
import { chaseCovensMods, dropDangerousMods } from "./presets";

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
    expect(chaseCovensMods(currentIncludeIds, includeCatalogIds)).toEqual([
      "explicit.stat_c",
      "explicit.stat_extra",
      "explicit.stat_a",
      "explicit.stat_b",
    ]);
    expect(chaseCovensMods(["explicit.stat_b", "explicit.stat_a"], ["explicit.stat_a", "explicit.stat_b"])).toEqual([
      "explicit.stat_b",
      "explicit.stat_a",
    ]);
    expect(currentIncludeIds).toEqual(["explicit.stat_c", "explicit.stat_extra"]);
    expect(includeCatalogIds).toEqual(["explicit.stat_a", "explicit.stat_b", "explicit.stat_c"]);
  });

  it("leaves the other list argument unused", () => {
    expect(dropDangerousMods(["unused-avoid"], ["avoid-a", "avoid-b"])).toEqual(["avoid-a", "avoid-b"]);
    const includeIds = ["kept-include"];
    expect(chaseCovensMods(includeIds, ["include-a"])).toEqual(["kept-include", "include-a"]);
    expect(includeIds).toEqual(["kept-include"]);
    expect(dropDangerousMods(["include-a"], ["avoid-a"])).not.toContain("include-a");
    expect(chaseCovensMods(["avoid-a"], ["include-a"])).not.toContain("avoid-b");
  });
});
