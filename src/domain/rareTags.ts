import { normalizeModText } from "./normalize";

export type RareTag = { id: string; label: string; checked: boolean };

const TAGS: ReadonlyArray<{ id: string; label: string; needle: string }> = [
  { id: "life", label: "Life", needle: "maximum life" },
  { id: "mana", label: "Mana", needle: "maximum mana" },
  { id: "energy-shield", label: "Energy shield", needle: "maximum energy shield" },
  { id: "fire-res", label: "Fire resistance", needle: "fire resistance" },
  { id: "cold-res", label: "Cold resistance", needle: "cold resistance" },
  { id: "lightning-res", label: "Lightning resistance", needle: "lightning resistance" },
  { id: "chaos-res", label: "Chaos resistance", needle: "chaos resistance" },
  { id: "suppression", label: "Spell suppression", needle: "suppress spell damage" },
  { id: "strength", label: "Strength", needle: "to strength" },
  { id: "dexterity", label: "Dexterity", needle: "to dexterity" },
  { id: "intelligence", label: "Intelligence", needle: "to intelligence" },
  { id: "movement", label: "Movement speed", needle: "movement speed" },
  { id: "armour", label: "Armour", needle: "armour" },
  { id: "evasion", label: "Evasion", needle: "evasion" },
  { id: "ward", label: "Ward", needle: "ward" },
  { id: "block", label: "Block", needle: "block" },
  { id: "crit-chance", label: "Critical strike chance", needle: "critical strike chance" },
  { id: "crit-multi", label: "Critical strike multiplier", needle: "critical strike multiplier" },
];

const ATTRIBUTE_IDS = new Set(["strength", "dexterity", "intelligence"]);

export function rareLineTagIds(text: string): string[] {
  const normalized = normalizeModText(text);
  const allAttributes = normalized.includes("all attributes");
  return TAGS.filter(
    (tag) => normalized.includes(tag.needle) || (allAttributes && ATTRIBUTE_IDS.has(tag.id)),
  ).map((tag) => tag.id);
}

export function rareTagChecklist(lines: readonly { text: string }[]): RareTag[] {
  const matched = new Set(lines.flatMap((line) => rareLineTagIds(line.text)));
  return TAGS.map((tag) => ({
    id: tag.id,
    label: tag.label,
    checked: matched.has(tag.id),
  }));
}
