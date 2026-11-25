import { describe, expect, it } from "vitest";
import { buildStashRegex, parseStashRegex, uniqueFragment } from "./stashRegex";

describe("uniqueFragment", () => {
  it("escapes regex metacharacters", () => {
    expect(uniqueFragment("a.b+", [])).toBe("a\\.b\\+");
  });

  it("picks the shortest fragment that is unique only after length 4, earliest start", () => {
    expect(uniqueFragment("aaaaaaa", ["aaaa"])).toBe("aaaaa");
  });
});

describe("buildStashRegex", () => {
  it("returns empty strings when there are no avoid ids", () => {
    expect(
      buildStashRegex([], [{ id: "explicit.stat_a", text: "Monsters cannot Leech Life" }]),
    ).toEqual({
      full: "",
      fitted: "",
      omittedIds: [],
    });
  });

  it("keeps avoid id order and normalizes the catalog line", () => {
    const result = buildStashRegex(
      ["explicit.stat_a", "explicit.stat_b"],
      [
        { id: "explicit.stat_b", text: "BBBB+ beta stone" },
        { id: "explicit.stat_a", text: "AAAA #alpha stone" },
      ],
    );
    expect(result).toEqual({
      full: "!(?:aaaa|bbbb)",
      fitted: "!(?:aaaa|bbbb)",
      omittedIds: [],
    });
  });

  it("cuts fitted at 250 characters and omits the rest in order", () => {
    const longId = "explicit.stat_long";
    const shortId = "explicit.stat_short";
    const longText = "a".repeat(200);
    const shortText = "b".repeat(50);
    const result = buildStashRegex(
      [longId, shortId],
      [
        { id: longId, text: longText },
        { id: shortId, text: shortText },
        { id: "explicit.filler_a", text: "a".repeat(199) },
        { id: "explicit.filler_b", text: "b".repeat(49) },
      ],
    );
    expect(result.full).toBe(`!(?:${"a".repeat(200)}|${"b".repeat(50)})`);
    expect(result.full.length).toBeGreaterThan(250);
    expect(result.fitted).toBe(`!(?:${"a".repeat(200)})`);
    expect(result.fitted.length).toBeLessThanOrEqual(250);
    expect(result.omittedIds).toEqual([shortId]);
  });

  it("omits the first id when that fragment alone cannot fit", () => {
    const tooLong = "explicit.stat_too_long";
    const result = buildStashRegex(
      [tooLong, "explicit.stat_later"],
      [
        { id: tooLong, text: "c".repeat(246) },
        { id: "explicit.stat_later", text: "later mods stay omitted" },
        { id: "explicit.filler_c", text: "c".repeat(245) },
      ],
    );
    expect(result.full.startsWith("!(?:")).toBe(true);
    expect(result.full.length).toBeGreaterThan(250);
    expect(result.fitted).toBe("");
    expect(result.omittedIds).toEqual([tooLong, "explicit.stat_later"]);
  });
});

describe("parseStashRegex", () => {
  it("reads a leading avoid pattern and unescapes fragments", () => {
    expect(parseStashRegex("!(?:aaaa|bbbb)")).toEqual(["aaaa", "bbbb"]);
    expect(parseStashRegex("  !(?:a\\.b|c) ")).toEqual(["a.b", "c"]);
  });

  it("rejects text that is not the avoid pattern", () => {
    expect(() => parseStashRegex("aaaa|bbbb")).toThrow(/StashRegexParseError/);
  });
});
