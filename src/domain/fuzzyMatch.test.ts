import { describe, expect, it } from "vitest";
import { rankMatches, score } from "./fuzzyMatch";

const leechMods = [
  { id: "explicit.players", text: "Players have increased Leech" },
  { id: "explicit.leech", text: "Monsters cannot Leech Life" },
];

describe("score", () => {
  it("returns 0 when either normalized string is empty", () => {
    expect(score("+++", "Monsters cannot Leech Life")).toBe(0);
    expect(score("Monsters cannot Leech Life", "100%")).toBe(0);
  });

  it("uses the greater of the levenshtein ratio and the containment ratio", () => {
    expect(score("aaaa", "aaaa")).toBe(1);
    expect(score("aaaa", "xxaaaaxx")).toBeCloseTo(0.5, 5);
  });
});

describe("rankMatches", () => {
  it("ranks Monsters cannot Leech Life first for the lech fixture", () => {
    const ranked = rankMatches("Monsters cannot Lech Life", leechMods);
    expect(ranked[0]?.text).toBe("Monsters cannot Leech Life");
    expect(ranked[0]?.score).toBeGreaterThanOrEqual(0.72);
    const leech = ranked.find((row) => row.text === "Monsters cannot Leech Life");
    const players = ranked.find((row) => row.text === "Players have increased Leech");
    expect(leech).toBeDefined();
    if (players) expect(leech?.score).toBeGreaterThan(players.score);
  });

  it("returns no row at or above 0.72 for zzzz-unmatched", () => {
    const ranked = rankMatches("zzzz-unmatched", leechMods);
    expect(ranked.filter((row) => row.score >= 0.72)).toEqual([]);
    expect(ranked.every((row) => row.score >= 0.4)).toBe(true);
    expect(ranked.length).toBeLessThanOrEqual(3);
  });

  it("keeps at most three rows at or above 0.4, highest first", () => {
    const mods = [
      { id: "d", text: "aaaa bbb" },
      { id: "a", text: "aaaa" },
      { id: "c", text: "aaaa bb" },
      { id: "b", text: "aaaa b" },
      { id: "z", text: "zzzzzzzzzzzz" },
    ];
    const ranked = rankMatches("aaaa", mods);
    expect(ranked.map((row) => row.id)).toEqual(["a", "b", "c"]);
    expect(ranked[0]?.score).toBeGreaterThanOrEqual(ranked[1]?.score ?? 0);
    expect(ranked[1]?.score).toBeGreaterThanOrEqual(ranked[2]?.score ?? 0);
    expect(ranked.every((row) => row.score >= 0.4)).toBe(true);
  });
});
