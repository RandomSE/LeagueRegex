import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildStashRegex, parseStashRegex, uniqueFragment } from "./stashRegex";

describe("uniqueFragment", () => {
  it("escapes regex metacharacters", () => {
    expect(uniqueFragment("a.b+", [])).toBe("a\\.b\\+");
  });

  it("picks the shortest fragment that is unique only after length 4, earliest start", () => {
    expect(uniqueFragment("aaaaaaa", ["aaaa"])).toBe("aaaaa");
  });

  it("uses a digit wildcard when the words on either side of the roll are shared", () => {
    const text = "prefix uniqueleft # uniqueright suffix";
    const fragment = uniqueFragment(text, ["prefix uniqueleft", "uniqueright suffix", "prefix uniqueleft suffix"]);
    expect(fragment).toContain("\\d+");
    expect(fragment.length).toBeLessThan(text.length);
    expect(new RegExp(fragment, "i").test("prefix uniqueleft 40 uniqueright suffix")).toBe(true);
    expect(new RegExp(fragment, "i").test("prefix uniqueleft suffix")).toBe(false);
    expect(new RegExp(fragment, "i").test("prefix uniqueleft")).toBe(false);
    expect(new RegExp(fragment, "i").test("uniqueright suffix")).toBe(false);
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
      strings: [],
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
      strings: ["!(?:aaaa|bbbb)"],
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
    expect(result.strings).toHaveLength(2);
    expect(result.strings[1]).toBe(`!(?:${"b".repeat(50)})`);
    expect(result.omittedIds).toEqual([]);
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
    const body = result.full.startsWith('"') ? result.full.slice(1, -1) : result.full;
    expect(body.startsWith("!(?:")).toBe(true);
    expect(result.full.length).toBeGreaterThan(250);
    expect(result.omittedIds).toEqual([tooLong]);
    expect(new RegExp(positiveBody(result.fitted), "i").test("later mods stay omitted")).toBe(true);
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

  it("reads a quoted stash regex without splitting on the space", () => {
    expect(parseStashRegex('"!(?:chance to su|reflect damage)"')).toEqual([
      "chance to su",
      "reflect damage",
    ]);
  });
});

function rolledItemLine(template: string): string {
  return template.replaceAll("#", "100");
}

function withoutWrappingQuotes(pattern: string): string {
  const trimmed = pattern.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function positiveBody(pattern: string): string {
  const source = withoutWrappingQuotes(pattern);
  if (!source.startsWith("!")) throw new Error(`expected a negated stash regex, got ${pattern}`);
  return source.slice(1);
}

describe("stash regex against rolled item text", () => {
  it("matches the rolled line when the distinctive text sits on both sides of a number", () => {
    const result = buildStashRegex(["explicit.stat_gap"], [
      { id: "explicit.stat_gap", text: "abcd # efgh" },
      { id: "explicit.stat_left", text: "abcd" },
      { id: "explicit.stat_mid", text: "xbcd y" },
      { id: "explicit.stat_right_space", text: "z efg" },
      { id: "explicit.stat_right", text: "efgh" },
    ]);
    const body = positiveBody(result.full);
    expect(new RegExp(body, "i").test("abcd 100 efgh")).toBe(true);
    expect(new RegExp(body, "i").test("abcd efgh")).toBe(false);
    expect(result.full.startsWith('"') && result.full.endsWith('"')).toBe(true);
  });

  it("wraps a spaced fragment in quotes", () => {
    const result = buildStashRegex(["explicit.stat_a"], [
      { id: "explicit.stat_a", text: "AAAA beta" },
      { id: "explicit.stat_left", text: "AAAA" },
      { id: "explicit.stat_right", text: "beta" },
    ]);
    expect(result.full.startsWith('"') && result.full.endsWith('"')).toBe(true);
    expect(result.full.includes(" ")).toBe(true);
    expect(new RegExp(positiveBody(result.full), "i").test("AAAA beta")).toBe(true);
  });

  it("counts wrapping quotes toward the 250 character limit", () => {
    const text = `z ${"q".repeat(242)}`;
    const result = buildStashRegex(["explicit.stat_wide"], [
      { id: "explicit.stat_wide", text },
      { id: "explicit.stat_same", text },
    ]);
    expect(result.full.startsWith('"') && result.full.endsWith('"')).toBe(true);
    expect(result.full.length).toBeGreaterThan(250);
    expect(result.fitted).toBe("");
    expect(result.omittedIds).toEqual(["explicit.stat_wide"]);
  });

  it("matches every avoid mod on item text that still has numbers and punctuation", () => {
    const avoid = JSON.parse(readFileSync(new URL("../data/avoid-mods.json", import.meta.url), "utf8")) as {
      mods: { id: string; text: string }[];
    };
    const catalog = JSON.parse(
      readFileSync(new URL("../data/explicit-mods.json", import.meta.url), "utf8"),
    ) as { id: string; text: string }[];
    expect(avoid.mods.length).toBeGreaterThan(70);
    expect(avoid.mods.some((mod) => mod.text.includes("Elemental Thorns"))).toBe(true);
    expect(avoid.mods.some((mod) => mod.text.includes("Physical Thorns"))).toBe(true);
    const result = buildStashRegex(
      avoid.mods.map((mod) => mod.id),
      catalog,
    );
    const body = positiveBody(result.full);
    const misses: string[] = [];
    for (const mod of avoid.mods) {
      const rendered = rolledItemLine(mod.text);
      if (!new RegExp(body, "i").test(rendered)) misses.push(mod.text);
    }
    if (!result.strings.every((pattern) => pattern.length <= 250)) {
      misses.push("a stash string is over 250 characters");
    }
    if (!(result.full.startsWith('"') && result.full.endsWith('"'))) {
      misses.push("combined pattern contains spaces and is not quoted");
    }
    expect(misses).toEqual([]);
  }, 30_000);

  it("covers two avoid mods with one shared slice", () => {
    const result = buildStashRegex(
      ["explicit.stat_burn", "explicit.stat_chill"],
      [
        { id: "explicit.stat_burn", text: "Area has patches of Burning Ground" },
        { id: "explicit.stat_chill", text: "Area has patches of Chilled Ground" },
        { id: "explicit.stat_safe", text: "Players have increased Life" },
      ],
    );
    expect(result.full.split("|")).toHaveLength(1);
    const body = positiveBody(result.full);
    expect(new RegExp(body, "i").test("Area has patches of Burning Ground")).toBe(true);
    expect(new RegExp(body, "i").test("Area has patches of Chilled Ground")).toBe(true);
    expect(new RegExp(body, "i").test("Players have increased Life")).toBe(false);
  });

  it("puts the overflow in a second string instead of dropping it", () => {
    const longId = "explicit.stat_long";
    const shortId = "explicit.stat_short";
    const result = buildStashRegex(
      [longId, shortId],
      [
        { id: longId, text: "a".repeat(200) },
        { id: shortId, text: "b".repeat(50) },
        { id: "explicit.filler_a", text: "a".repeat(199) },
        { id: "explicit.filler_b", text: "b".repeat(49) },
      ],
    );
    expect(result.strings).toHaveLength(2);
    expect(result.strings.every((pattern) => pattern.length <= 250)).toBe(true);
    expect(result.fitted).toBe(result.strings[0]);
    expect(result.omittedIds).toEqual([]);
    expect(new RegExp(positiveBody(result.strings[0] ?? ""), "i").test("a".repeat(200))).toBe(true);
    expect(new RegExp(positiveBody(result.strings[1] ?? ""), "i").test("b".repeat(50))).toBe(true);
  });
});
