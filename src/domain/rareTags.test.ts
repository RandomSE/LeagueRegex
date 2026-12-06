import { describe, expect, it } from "vitest";
import { rareTagChecklist } from "./rareTags";

describe("rareTagChecklist", () => {
  it("checks life, fire resistance, and strength from printed rare lines", () => {
    const checklist = rareTagChecklist([
      { text: "+80 to maximum Life" },
      { text: "+45% to Fire Resistance" },
      { text: "+30 to Strength" },
    ]);
    const checked = checklist.filter((tag) => tag.checked).map((tag) => tag.id);
    expect(checked).toEqual(["life", "fire-res", "strength"]);
    expect(checklist.find((tag) => tag.id === "chaos-res")?.checked).toBe(false);
  });

  it("checks every attribute tag when the line grants all attributes", () => {
    const checklist = rareTagChecklist([{ text: "+18 to all Attributes" }]);
    expect(checklist.find((tag) => tag.id === "strength")?.checked).toBe(true);
    expect(checklist.find((tag) => tag.id === "dexterity")?.checked).toBe(true);
    expect(checklist.find((tag) => tag.id === "intelligence")?.checked).toBe(true);
  });

  it("checks armour, evasion, critical strike chance, and critical strike multiplier", () => {
    const checklist = rareTagChecklist([
      { text: "+100 to Armour" },
      { text: "40% increased Evasion Rating" },
      { text: "20% increased Critical Strike Chance" },
      { text: "+25% to Critical Strike Multiplier" },
    ]);
    const checked = checklist.filter((tag) => tag.checked).map((tag) => tag.id);
    expect(checked).toEqual(["armour", "evasion", "crit-chance", "crit-multi"]);
  });

  it("leaves every tag open when the rare has no matching lines", () => {
    const checklist = rareTagChecklist([{ text: "Totally Unknown Mod" }]);
    expect(checklist.some((tag) => tag.checked)).toBe(false);
    expect(checklist.length).toBeGreaterThan(0);
  });
});
