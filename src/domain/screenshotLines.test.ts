import { describe, expect, it } from "vitest";
import { rankMatches } from "./fuzzyMatch";
import { parseScreenshotMods } from "./screenshotLines";

const catalog = [
  { id: "explicit.stat_resist", text: "Players have #% to all maximum Resistances" },
  { id: "explicit.stat_regen", text: "Players cannot Regenerate Life, Mana or Energy Shield" },
  { id: "explicit.stat_es", text: "Monsters gain #% of Maximum Life as Extra Maximum Energy Shield" },
  { id: "explicit.stat_life", text: "#% more Monster Life" },
  { id: "explicit.stat_recovery", text: "Players have #% less Recovery Rate of Life and Energy Shield" },
  { id: "explicit.stat_block", text: "Players have #% reduced Chance to Block" },
  { id: "explicit.stat_aura", text: "Players have #% increased effect of Non-Curse Auras from Skills" },
  { id: "explicit.stat_ailment", text: "Monsters have #% chance to Avoid Elemental Ailments" },
  { id: "explicit.stat_ground", text: "Area has patches of Consecrated Ground" },
  { id: "explicit.stat_suffering", text: "Adds Secrets of Suffering" },
  { id: "explicit.stat_mirage", text: "Area contains a Mirage" },
];

const notBlock = `
us Nort " x
[] PLAYERS HAVE #% TO ALL MAXIMUM RESISTANCES MIN MAX x
[] PLAYERS CANNOT REGENERATE LIFE, MANA OR ENERGY SHIELD MIN MAX x
[] MONSTERS GAIN #9% OF MAXIMUM LIFE As EXTRA MAXIMUM ENERGY SHIELD MIN MAX x
[] #9% MORE MONSTER LIFE MIN MAX x
[] PLAYERS HAVE #9% LESS RECOVERY RATE OF LIFE AND ENERGY SHIELD MIN MAX x
[] PLAYERS HAVE #% REDUCED CHANCE TO BLock MIN MAX x
[] PLAYERS HAVE #9 INCREASED EFFECT OF NON-CURSE AURAS FROM SKILLS MIN MAX x
[] MONSTERS HAVE #% CHANCE TO AVOID ELEMENTAL AILMENTS MIN MAX x
- AREA HAS PATCHES OF CONSECRATED GROUND MIN MAX x
+ ADD STAT FILTER -
`;

describe("parseScreenshotMods", () => {
  it("puts a Not block into avoid and drops the header and stat-filter chrome", () => {
    const parsed = parseScreenshotMods(notBlock);
    expect(parsed.include).toEqual([]);
    expect(parsed.avoid).toEqual([
      "PLAYERS HAVE #% TO ALL MAXIMUM RESISTANCES",
      "PLAYERS CANNOT REGENERATE LIFE, MANA OR ENERGY SHIELD",
      "MONSTERS GAIN #% OF MAXIMUM LIFE As EXTRA MAXIMUM ENERGY SHIELD",
      "#% MORE MONSTER LIFE",
      "PLAYERS HAVE #% LESS RECOVERY RATE OF LIFE AND ENERGY SHIELD",
      "PLAYERS HAVE #% REDUCED CHANCE TO BLock",
      "PLAYERS HAVE #% INCREASED EFFECT OF NON-CURSE AURAS FROM SKILLS",
      "MONSTERS HAVE #% CHANCE TO AVOID ELEMENTAL AILMENTS",
      "AREA HAS PATCHES OF CONSECRATED GROUND",
    ]);
    expect(parsed.avoid.join(" ")).not.toMatch(/9/);
    expect(parsed.avoid.join(" ").toLowerCase()).not.toContain("nort");
    expect(parsed.avoid.join(" ").toLowerCase()).not.toContain("stat filter");
  });

  it("selects the cleaned monster life line and does not keep Add stat filter", () => {
    const dirty = rankMatches("[] #9% MORE MONSTER LIFE MIN MAX x", catalog)[0];
    expect(dirty?.score ?? 1).toBeLessThan(0.72);

    const parsed = parseScreenshotMods(notBlock);
    const ids = parsed.avoid.map((line) => rankMatches(line, catalog)[0]);
    expect(ids.map((match) => match?.id)).toEqual([
      "explicit.stat_resist",
      "explicit.stat_regen",
      "explicit.stat_es",
      "explicit.stat_life",
      "explicit.stat_recovery",
      "explicit.stat_block",
      "explicit.stat_aura",
      "explicit.stat_ailment",
      "explicit.stat_ground",
    ]);
    for (const match of ids) expect(match?.score ?? 0).toBeGreaterThanOrEqual(0.72);
    expect(ids.some((match) => match?.id === "explicit.stat_suffering")).toBe(false);
  });

  it("puts an And block into include", () => {
    const parsed = parseScreenshotMods(`
      And
      Area contains a Mirage MIN MAX x
      + ADD STAT FILTER
    `);
    expect(parsed.avoid).toEqual([]);
    expect(parsed.include).toEqual(["Area contains a Mirage"]);
  });
});
