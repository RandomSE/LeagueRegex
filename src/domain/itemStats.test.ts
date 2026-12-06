import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { matchItemStats, type ItemStatEntry } from "./itemStats";

const catalog: ItemStatEntry[] = [
  { id: "explicit.stat_str", text: "+# to Strength", group: "explicit" },
  { id: "explicit.stat_ms", text: "#% increased Movement Speed during Effect", group: "explicit" },
  { id: "explicit.stat_chaos", text: "#% increased Chaos Damage", group: "explicit" },
  { id: "enchant.stat_chaos", text: "#% increased Chaos Damage", group: "enchant" },
  {
    id: "enchant.stat_grant",
    text: "Added Small Passive Skills grant: #% increased Chaos Damage",
    group: "enchant",
  },
  { id: "explicit.stat_fury", text: "1 Added Passive Skill is Feed the Fury", group: "explicit" },
  {
    id: "explicit.stat_knock",
    text: "Knocks Back Enemies in an Area when you use a Flask",
    group: "explicit",
  },
  { id: "explicit.stat_adds", text: "Adds # to # Fire Damage", group: "explicit" },
];

describe("matchItemStats", () => {
  it("uses the stat id and the printed number as the minimum", () => {
    const match = matchItemStats([{ section: "explicit", text: "+40 to Strength" }], catalog);
    expect(match.filters).toEqual([{ id: "explicit.stat_str", value: { min: 40 } }]);
    expect(match.unmatched).toEqual([]);
  });

  it("reports an unmatched line and leaves it out of the filters", () => {
    const match = matchItemStats(
      [
        { section: "explicit", text: "Totally Unknown Mod" },
        { section: "explicit", text: "25% increased Movement Speed during Effect" },
      ],
      catalog,
    );
    expect(match.unmatched).toEqual(["Totally Unknown Mod"]);
    expect(match.filters).toEqual([{ id: "explicit.stat_ms", value: { min: 25 } }]);
    expect(JSON.stringify(match.filters)).not.toContain("Totally Unknown Mod");
  });

  it("keeps a line with no number as presence-only", () => {
    const match = matchItemStats(
      [{ section: "explicit", text: "Knocks Back Enemies in an Area when you use a Flask" }],
      catalog,
    );
    expect(match.filters).toEqual([{ id: "explicit.stat_knock", value: {} }]);
  });

  it("keeps a notable with a literal 1 as presence-only", () => {
    const match = matchItemStats(
      [{ section: "explicit", text: "1 Added Passive Skill is Feed the Fury" }],
      catalog,
    );
    expect(match.filters).toEqual([{ id: "explicit.stat_fury", value: {} }]);
  });

  it("prefers the stat group that matches the line section", () => {
    const match = matchItemStats([{ section: "enchant", text: "12% increased Chaos Damage" }], catalog);
    expect(match.filters).toEqual([{ id: "enchant.stat_chaos", value: { min: 12 } }]);
  });

  it("uses the first printed number when a stat has two hashes", () => {
    const match = matchItemStats([{ section: "explicit", text: "Adds 10 to 18 Fire Damage" }], catalog);
    expect(match.filters).toEqual([{ id: "explicit.stat_adds", value: { min: 10 } }]);
  });

  it("resolves a life roll from the checked-in snapshot", () => {
    const match = matchItemStats([{ section: "explicit", text: "+80 to maximum Life" }]);
    expect(match.filters).toEqual([{ id: "explicit.stat_3299347043", value: { min: 80 } }]);
  });
});

describe("item stat snapshot", () => {
  it("checks in explicit, implicit, and enchant stat texts", () => {
    const file = new URL("../data/item-stats.json", import.meta.url);
    const groups = JSON.parse(readFileSync(file, "utf8")) as Array<{
      id: string;
      entries: Array<{ id: string; text: string }>;
    }>;
    expect(groups.map((group) => group.id)).toEqual(["explicit", "implicit", "enchant"]);
    for (const group of groups) {
      expect(group.entries.length).toBeGreaterThan(0);
      expect(group.entries[0]?.id.startsWith(`${group.id}.`)).toBe(true);
      expect(typeof group.entries[0]?.text).toBe("string");
    }
  });
});
