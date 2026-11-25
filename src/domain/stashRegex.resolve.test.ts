import { describe, expect, it } from "vitest";
import { buildTradeUrl, type FilterGroup } from "./tradeQuery";
import { parseStashRegex, resolveStashRegex } from "./stashRegex";

const catalog = [
  { id: "explicit.stat_reflect", text: "Monsters reflect damage" },
  { id: "explicit.stat_leech", text: "Monsters leech life from players" },
];

const resolvedIds = ["explicit.stat_leech", "explicit.stat_reflect"];

function sampleGroup(avoidModIds: string[]): FilterGroup {
  return {
    id: "sample",
    name: "Sample",
    mapFloors: { map_iiq: { min: 70 } },
    itemRarityClass: "rare",
    avoidModIds,
    includeModIds: ["explicit.stat_keep"],
  };
}

describe("resolveStashRegex", () => {
  it("resolves unique fragments from the strict, bang, and quoted lookahead shapes", () => {
    expect(resolveStashRegex("!(?:leech life|reflect)", catalog)).toEqual({
      ids: resolvedIds,
      unmatched: [],
    });
    expect(resolveStashRegex("!leech life|reflect", catalog)).toEqual({
      ids: resolvedIds,
      unmatched: [],
    });
    expect(resolveStashRegex('"(?!.*(?:leech life|reflect)).*"', catalog)).toEqual({
      ids: resolvedIds,
      unmatched: [],
    });
    expect(resolveStashRegex("!(leech life|reflect)", catalog)).toEqual({
      ids: resolvedIds,
      unmatched: [],
    });
  });

  it("leaves a fragment unmatched when two mods contain it and still resolves the other", () => {
    const ambiguous = [
      { id: "explicit.stat_leech_a", text: "Monsters leech life" },
      { id: "explicit.stat_leech_b", text: "Players leech life too" },
      { id: "explicit.stat_reflect", text: "Monsters reflect damage" },
    ];
    expect(resolveStashRegex("!(?:leech life|reflect)", ambiguous)).toEqual({
      ids: ["explicit.stat_reflect"],
      unmatched: ["leech life"],
    });
  });

  it("leaves a garbage fragment unmatched without throwing", () => {
    expect(resolveStashRegex("!(?:leech life|zzzznotamodqqqq)", catalog)).toEqual({
      ids: ["explicit.stat_leech"],
      unmatched: ["zzzznotamodqqqq"],
    });
  });

  it("accepts one fuzzy winner and rejects a close pair", () => {
    const fuzzyCatalog = [
      { id: "explicit.stat_reflect", text: "Monsters reflect damage" },
      { id: "explicit.stat_reflect_long", text: "Monsters reflect damages" },
    ];
    expect(resolveStashRegex("!(?:Monster reflect damage)", catalog)).toEqual({
      ids: ["explicit.stat_reflect"],
      unmatched: [],
    });
    expect(resolveStashRegex("!(?:Monster reflect damage)", fuzzyCatalog)).toEqual({
      ids: [],
      unmatched: ["Monster reflect damage"],
    });
  });

  it("throws when the paste is not a stash regex shape", () => {
    expect(() => resolveStashRegex("not a regex", catalog)).toThrow(/StashRegexParseError/);
    expect(() => parseStashRegex("!leech life|reflect")).toThrow(/StashRegexParseError/);
    expect(() => parseStashRegex('"(?!.*(?:leech life|reflect)).*"')).toThrow(/StashRegexParseError/);
  });

  it("replaces avoid ids and keeps those ids in the trade not group", () => {
    const current = sampleGroup(["explicit.stat_old"]);
    const resolved = resolveStashRegex("!(?:leech life|reflect)", catalog);
    const next = { ...current, avoidModIds: resolved.ids };
    expect(next.avoidModIds).toEqual(resolvedIds);
    expect(next.includeModIds).toEqual(current.includeModIds);
    expect(next.mapFloors).toEqual(current.mapFloors);
    expect(next.name).toBe(current.name);
    expect(next.itemRarityClass).toBe(current.itemRarityClass);

    const url = buildTradeUrl(next, "Standard");
    const parsed = JSON.parse(new URL(url).searchParams.get("q") ?? "") as {
      query: { stats: { type: string; filters: { id: string }[] }[] };
    };
    const notGroup = parsed.query.stats.find((group) => group.type === "not");
    expect(notGroup?.filters.map((filter) => filter.id)).toEqual(resolvedIds);
    expect(url.includes("explicit.stat_old")).toBe(false);
  });
});
