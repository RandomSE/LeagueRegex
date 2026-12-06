import { describe, expect, it } from "vitest";
import { buildMapFilterBlock } from "./mapFilterBlock";

const COMMENT = "# Paste this block above the first Show that matches maps.";

describe("buildMapFilterBlock", () => {
  it("writes one Hide rule per avoid mod and keeps each HasExplicitMod in its own rule", () => {
    const block = buildMapFilterBlock([
      "#% increased Monster Cast Speed",
      "Area contains Drowning Orbs",
    ]);
    expect(block.startsWith(`${COMMENT}\n`)).toBe(true);
    const rules = block.split(/^Hide$/m).slice(1);
    expect(rules).toHaveLength(2);
    expect(rules[0]).toContain('Class "Maps"');
    expect(rules[0]).toContain("Corrupted True");
    expect(rules[0]).toContain('HasExplicitMod "#% increased Monster Cast Speed"');
    expect(rules[0]).not.toContain("Drowning");
    expect(rules[0]).not.toMatch(/Rarity/);
    expect(rules[1]).toContain('HasExplicitMod "Area contains Drowning Orbs"');
    expect(rules[1]).not.toContain("Monster Cast Speed");
    expect(block).not.toContain("!(?:");
  });

  it("renders the paste comment and no Hide rules when the avoid list is empty", () => {
    const block = buildMapFilterBlock([]);
    expect(block.startsWith(COMMENT)).toBe(true);
    expect(block).not.toContain("Hide");
    expect(block).not.toContain("HasExplicitMod");
  });

  it("escapes a double quote inside mod text", () => {
    const block = buildMapFilterBlock(['Area says "no"']);
    expect(block).toContain('HasExplicitMod "Area says \\"no\\""');
  });
});
