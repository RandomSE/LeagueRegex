import { normalizeModText } from "./normalize.ts";

export const INFLUENCE_CHOICES = ["Shaper", "Elder", "Crusader", "Hunter", "Redeemer", "Warlord"] as const;

export type InfluenceChoice = (typeof INFLUENCE_CHOICES)[number];

export type AffixSide = "prefix" | "suffix";

export type WeightEntry = { tag: string; weight: number };

export type CraftFlags = {
  fractured: boolean;
  influences: InfluenceChoice[];
};

export type CatalogBase = {
  id: string;
  name: string;
  itemClass: string;
  tags: string[];
  implicitCount: number;
  jewel: boolean;
  influenceTags?: string[];
};

export type ModDomain = "item" | "jewel" | "abyss_jewel" | "affliction_jewel" | "delve" | "unveiled";

export type CatalogMod = {
  id: string;
  domain: ModDomain;
  text: string;
  side: AffixSide;
  groups: string[];
  requiredLevel: number;
  tags: string[];
  addedTags: string[];
  spawnWeights: WeightEntry[];
  generationWeights: WeightEntry[];
  modType: string;
  stats: { min: number; max: number }[];
};

type BlockCandidate = {
  id: string;
  side: AffixSide | "implicit";
  groups: readonly string[];
  requiredLevel: number;
  spawnWeight: number;
};

type SelectedAffix = {
  id: string;
  side: AffixSide | "implicit";
  groups: readonly string[];
  fractured?: boolean;
  crafted?: boolean;
};

const WEAPON_CLASSES = new Set([
  "Bow",
  "Claw",
  "Dagger",
  "Rune Dagger",
  "One Hand Axe",
  "One Hand Mace",
  "One Hand Sword",
  "Sceptre",
  "Staff",
  "Warstaff",
  "Thrusting One Hand Sword",
  "Two Hand Axe",
  "Two Hand Mace",
  "Two Hand Sword",
  "Wand",
]);

const ARMOUR_CLASSES = new Set(["Body Armour", "Boots", "Gloves", "Helmet", "Shield", "Quiver"]);

const JEWELLERY_CLASSES = new Set(["Amulet", "Belt", "Ring"]);

const INFLUENCE_TAG: Record<InfluenceChoice, string> = {
  Shaper: "shaper",
  Elder: "elder",
  Crusader: "crusader",
  Hunter: "basilisk",
  Redeemer: "eyrie",
  Warlord: "adjudicator",
};

const METADATA_LINE =
  /^(?:Item Class|Rarity|Item Level|Quality|Sockets|LevelReq|Unique ID|Armour|Evasion Rating|Energy Shield|Ward|Physical Damage|Elemental Damage|Chaos Damage|Critical Strike Chance|Attacks per Second|Weapon Range|Chance to Block|Radius|Limited to|Selected Variant|Implicits|Requirements|Level|Str|Dex|Int|Has Alt Variant)\s*:/i;

const FLAG_LINE =
  /^(?:Corrupted|Mirrored|Split|Unidentified|Synthesised Item|Fractured Item|(?:Shaper|Elder|Crusader|Hunter|Redeemer|Warlord) Item)$/i;

export function isJewelBase(itemClass: string, name: string): boolean {
  if (WEAPON_CLASSES.has(itemClass) || ARMOUR_CLASSES.has(itemClass) || JEWELLERY_CLASSES.has(itemClass)) return false;
  return `${itemClass} ${name}`.toLowerCase().includes("jewel");
}

export function isEquipmentClass(itemClass: string): boolean {
  return WEAPON_CLASSES.has(itemClass) || ARMOUR_CLASSES.has(itemClass) || JEWELLERY_CLASSES.has(itemClass) || isJewelBase(itemClass, "");
}

export function affixCap(jewel: boolean): { prefix: number; suffix: number } {
  return jewel ? { prefix: 2, suffix: 2 } : { prefix: 3, suffix: 3 };
}

export function chooseFracture(flags: CraftFlags, fractured: boolean): { flags: CraftFlags; reason: string | null } {
  if (!fractured) return { flags: { fractured: false, influences: flags.influences }, reason: null };
  return { flags: { fractured: true, influences: [] }, reason: null };
}

export function chooseInfluence(
  flags: CraftFlags,
  influence: InfluenceChoice,
): { flags: CraftFlags; reason: string | null } {
  if (flags.influences.includes(influence)) {
    return {
      flags: { fractured: flags.fractured, influences: flags.influences.filter((item) => item !== influence) },
      reason: null,
    };
  }
  if (flags.fractured) {
    return { flags, reason: "Fracture is selected, so influence is disabled." };
  }
  if (flags.influences.length >= 2) {
    return { flags, reason: "A third influence cannot be selected." };
  }
  return { flags: { fractured: false, influences: [...flags.influences, influence] }, reason: null };
}

export function fractureDisabled(flags: CraftFlags): boolean {
  return flags.influences.length > 0;
}

export function influenceDisabled(flags: CraftFlags): boolean {
  return flags.fractured;
}

export function selectionBlock(input: {
  jewel: boolean;
  itemLevel: number;
  selected: readonly SelectedAffix[];
  candidate: BlockCandidate;
}): string | null {
  if (input.candidate.side === "implicit") return "Implicit mods cannot be selected.";
  if (!(input.candidate.spawnWeight > 0)) return "Spawn weight is 0.";
  if (input.candidate.requiredLevel > input.itemLevel) return "Required level is above the item level.";
  const shares = input.selected.some((mod) => mod.groups.some((group) => input.candidate.groups.includes(group)));
  if (shares) return "Shares a group with a selected mod.";
  const cap = affixCap(input.jewel)[input.candidate.side];
  const count = input.selected.filter((mod) => mod.side === input.candidate.side).length;
  if (count >= cap) {
    const label = input.candidate.side === "prefix" ? "Prefix" : "Suffix";
    return `${label} cap is ${cap}.`;
  }
  return null;
}

export function modDomainForBase(base: CatalogBase): ModDomain {
  if (base.itemClass === "AbyssJewel") return "abyss_jewel";
  if (base.tags.some((tag) => tag.startsWith("expansion_jewel"))) return "affliction_jewel";
  if (base.jewel) return "jewel";
  return "item";
}

export function itemTags(
  baseTags: readonly string[],
  influences: readonly InfluenceChoice[],
  addedTags: readonly string[],
  influenceTagList?: readonly string[],
): string[] {
  const tags = new Set<string>([...baseTags, ...addedTags]);
  for (const influence of influences) {
    const suffix = `_${INFLUENCE_TAG[influence]}`;
    const source = influenceTagList ?? baseTags.map((tag) => `${tag}${suffix}`);
    for (const tag of source) {
      if (tag.endsWith(suffix)) tags.add(tag);
    }
  }
  return [...tags];
}

export function firstWeight(entries: readonly WeightEntry[], tags: readonly string[]): number | null {
  const present = new Set(tags);
  for (const entry of entries) {
    if (present.has(entry.tag)) return entry.weight;
  }
  return null;
}

export function currentSpawnWeight(
  mod: CatalogMod,
  base: CatalogBase,
  influences: readonly InfluenceChoice[],
  kept: readonly CatalogMod[],
): number {
  if (mod.domain !== modDomainForBase(base)) return 0;
  const tags = itemTags(
    base.tags,
    influences,
    kept.flatMap((item) => item.addedTags),
    base.influenceTags,
  );
  const spawn = firstWeight(mod.spawnWeights, tags);
  if (spawn === null || !(spawn > 0)) return 0;
  const generation = firstWeight(mod.generationWeights, tags);
  if (generation === null) return spawn;
  return spawn * (generation / 100);
}

export type ModSource = "craft" | "influence" | "delve" | "unveiled" | "essence";

export type ModListing = {
  mod: CatalogMod;
  weight: number;
  percent: number | null;
  source: ModSource;
};

export function tagWeight(mod: CatalogMod, tags: readonly string[]): number {
  const spawn = firstWeight(mod.spawnWeights, tags);
  if (spawn === null || !(spawn > 0)) return 0;
  const generation = firstWeight(mod.generationWeights, tags);
  if (generation === null) return spawn;
  return spawn * (generation / 100);
}

function winningTag(mod: CatalogMod, tags: readonly string[]): string | null {
  const present = new Set(tags);
  for (const entry of mod.spawnWeights) {
    if (!present.has(entry.tag)) continue;
    return entry.weight > 0 ? entry.tag : null;
  }
  return null;
}

export function describeMods(input: {
  mods: readonly CatalogMod[];
  base: CatalogBase;
  itemLevel: number;
  influences: readonly InfluenceChoice[];
  kept: readonly CatalogMod[];
  essenceModIds: readonly string[];
}): ModListing[] {
  const blocked = new Set(input.kept.flatMap((mod) => mod.groups));
  const added = input.kept.flatMap((mod) => mod.addedTags);
  const craftTags = itemTags(input.base.tags, input.influences, added, input.base.influenceTags);
  const baseTags = itemTags(input.base.tags, [], added, input.base.influenceTags);
  const domain = modDomainForBase(input.base);
  const essenceIds = new Set(input.essenceModIds);
  const drafts: { mod: CatalogMod; weight: number; source: ModSource }[] = [];
  for (const mod of input.mods) {
    if (mod.requiredLevel > input.itemLevel) continue;
    if (mod.groups.some((group) => blocked.has(group))) continue;
    if (mod.domain === "delve" || mod.domain === "unveiled") {
      const weight = tagWeight(mod, baseTags);
      if (weight > 0) drafts.push({ mod, weight, source: mod.domain });
      continue;
    }
    if (mod.domain !== domain) continue;
    const weight = tagWeight(mod, craftTags);
    if (weight > 0) {
      const tag = winningTag(mod, craftTags);
      const influence = input.influences.some((choice) => tag?.endsWith(`_${INFLUENCE_TAG[choice]}`));
      drafts.push({ mod, weight, source: influence ? "influence" : "craft" });
      continue;
    }
    if (essenceIds.has(mod.id)) drafts.push({ mod, weight: 0, source: "essence" });
  }

  const totals = new Map<string, number>();
  for (const draft of drafts) {
    if (!(draft.weight > 0)) continue;
    const key = percentKey(draft.source, draft.mod.side);
    totals.set(key, (totals.get(key) ?? 0) + draft.weight);
  }
  const rows: ModListing[] = drafts.map((draft) => {
    const total = totals.get(percentKey(draft.source, draft.mod.side)) ?? 0;
    return { ...draft, percent: draft.weight > 0 && total > 0 ? draft.weight / total : null };
  });
  const sourceOrder: Record<ModSource, number> = { craft: 0, influence: 1, essence: 2, delve: 3, unveiled: 4 };
  return rows.sort(
    (left, right) =>
      sourceOrder[left.source] - sourceOrder[right.source] ||
      sideOrder(left.mod.side) - sideOrder(right.mod.side) ||
      right.weight - left.weight ||
      left.mod.text.localeCompare(right.mod.text),
  );
}

function percentKey(source: ModSource, side: AffixSide): string {
  const pool = source === "influence" ? "craft" : source;
  return `${pool}|${side}`;
}

function sideOrder(side: AffixSide): number {
  return side === "prefix" ? 0 : 1;
}

const MOD_SECTION_TITLES = ["Prefixes", "Suffixes", "Unveiled", "Essences", "Other"] as const;

export type ModSectionTitle = (typeof MOD_SECTION_TITLES)[number];

export type ModSection = { title: ModSectionTitle; rows: ModListing[] };

function sectionTitle(row: ModListing): ModSectionTitle | null {
  if (row.source === "craft" && row.mod.side === "prefix") return "Prefixes";
  if (row.source === "craft" && row.mod.side === "suffix") return "Suffixes";
  if (row.source === "unveiled") return "Unveiled";
  if (row.source === "essence") return "Essences";
  if (row.source === "influence" || row.source === "delve") return "Other";
  return null;
}

function compareListings(left: ModListing, right: ModListing): number {
  const leftFamily = left.mod.groups[0] ?? left.mod.id;
  const rightFamily = right.mod.groups[0] ?? right.mod.id;
  return (
    sideOrder(left.mod.side) - sideOrder(right.mod.side) ||
    leftFamily.localeCompare(rightFamily) ||
    right.mod.requiredLevel - left.mod.requiredLevel ||
    right.weight - left.weight ||
    left.mod.text.localeCompare(right.mod.text)
  );
}

export function craftPoolNote(title: ModSectionTitle, rows: readonly ModListing[]): string | null {
  const influence = rows.filter((row) => row.source === "influence");
  if (title === "Prefixes" && influence.some((row) => row.mod.side === "prefix")) {
    return "Percents share the prefix pool with influence mods in Other.";
  }
  if (title === "Suffixes" && influence.some((row) => row.mod.side === "suffix")) {
    return "Percents share the suffix pool with influence mods in Other.";
  }
  if (title === "Other" && influence.length > 0) {
    return "Influence percents share the craft pool with Prefixes and Suffixes. Delve percents are a separate pool.";
  }
  return null;
}

export function groupModListings(rows: readonly ModListing[]): ModSection[] {
  const buckets = new Map<ModSectionTitle, ModListing[]>();
  for (const row of rows) {
    const title = sectionTitle(row);
    if (!title) continue;
    const list = buckets.get(title) ?? [];
    list.push(row);
    buckets.set(title, list);
  }
  return MOD_SECTION_TITLES.flatMap((title) => {
    const list = buckets.get(title);
    if (!list || list.length === 0) return [];
    return [{ title, rows: [...list].sort(compareListings) }];
  });
}

export function spawnableMods(
  mods: readonly CatalogMod[],
  base: CatalogBase,
  itemLevel: number,
  influences: readonly InfluenceChoice[],
  kept: readonly CatalogMod[],
): CatalogMod[] {
  return mods.filter((mod) => mod.requiredLevel <= itemLevel && currentSpawnWeight(mod, base, influences, kept) > 0);
}

export function filterBases(bases: readonly CatalogBase[], query: string): CatalogBase[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return [];
  return basesByClass(bases).flatMap((group) =>
    group.bases.filter((base) => base.name.toLowerCase().includes(needle)),
  );
}

export function basesByClass(bases: readonly CatalogBase[]): { itemClass: string; bases: CatalogBase[] }[] {
  const groups = new Map<string, CatalogBase[]>();
  for (const base of bases) {
    const list = groups.get(base.itemClass) ?? [];
    list.push(base);
    groups.set(base.itemClass, list);
  }
  return [...groups.entries()]
    .sort((left, right) => left[0].localeCompare(right[0]))
    .map(([itemClass, list]) => ({
      itemClass,
      bases: [...list].sort((left, right) => left.name.localeCompare(right.name)),
    }));
}

export type PasteMod = { id: string; fractured: boolean; crafted: boolean };

export type CraftPaste = {
  status: "ready" | "blocked" | "unknown-fracture";
  reason: string | null;
  ignoredImplicits: string[];
  baseId: string | null;
  itemLevel: number | null;
  fractured: boolean;
  influences: InfluenceChoice[];
  mods: PasteMod[];
  craftedLines: string[];
  unmatched: string[];
};

export function parseCraftPaste(
  text: string,
  catalog: { bases: readonly CatalogBase[]; mods: readonly CatalogMod[] },
): CraftPaste {
  const read = readPaste(text, catalog.bases);
  const empty: CraftPaste = {
    status: "blocked",
    reason: "No equipment base matched.",
    ignoredImplicits: read.ignoredImplicits,
    baseId: read.base?.id ?? null,
    itemLevel: read.itemLevel,
    fractured: read.fracturedItem || read.modLines.some((line) => line.fractured),
    influences: read.influences,
    mods: [],
    craftedLines: read.modLines.filter((line) => line.crafted).map((line) => line.text),
    unmatched: [],
  };
  if (read.synthesised) {
    return { ...empty, reason: "A synthesised item has no craft." };
  }
  if ((read.fracturedItem || read.modLines.some((line) => line.fractured)) && read.influences.length > 0) {
    return { ...empty, reason: "A fractured item cannot also be influenced." };
  }
  if (read.influences.length > 2) {
    return { ...empty, reason: "A third influence cannot be selected." };
  }
  if (read.fracturedItem && !read.modLines.some((line) => line.fractured)) {
    return {
      ...empty,
      status: "unknown-fracture",
      reason: "The fractured mod is unknown.",
    };
  }
  if (!read.base || read.itemLevel === null) {
    return empty;
  }
  const mods: PasteMod[] = [];
  const unmatched: string[] = [];
  for (const line of read.modLines) {
    if (line.crafted) continue;
    const match = matchExplicit(line.text, read.base, read.itemLevel, read.influences, catalog.mods);
    if (!match) {
      unmatched.push(line.text);
      continue;
    }
    mods.push({ id: match.id, fractured: line.fractured, crafted: false });
  }
  return {
    ...empty,
    status: "ready",
    reason: null,
    baseId: read.base.id,
    fractured: read.fracturedItem || mods.some((mod) => mod.fractured),
    mods,
    unmatched,
  };
}

function matchExplicit(
  text: string,
  base: CatalogBase,
  itemLevel: number,
  influences: readonly InfluenceChoice[],
  mods: readonly CatalogMod[],
): CatalogMod | null {
  const key = normalizeModText(text);
  const value = printedNumber(text);
  const tags = itemTags(base.tags, influences, []);
  const domain = modDomainForBase(base);
  const textMatches = mods.filter((mod) => mod.domain === domain && modTextKeys(mod.text).includes(key));
  const spawnable = textMatches.filter(
    (mod) => mod.requiredLevel <= itemLevel && (firstWeight(mod.spawnWeights, tags) ?? 0) > 0,
  );
  const pool = spawnable.length > 0 ? spawnable : textMatches;
  if (pool.length === 0) return null;
  if (value === null) {
    return [...pool].sort((left, right) => right.requiredLevel - left.requiredLevel)[0] ?? null;
  }
  const ranged = pool.filter((mod) => mod.stats.some((stat) => value >= stat.min && value <= stat.max));
  const ranked = (ranged.length > 0 ? ranged : pool).slice().sort((left, right) => {
    return rangeWidth(left, value) - rangeWidth(right, value) || right.requiredLevel - left.requiredLevel;
  });
  return ranked[0] ?? null;
}

function modTextKeys(text: string): string[] {
  return text
    .split(/\n/)
    .map((line) => normalizeModText(line))
    .filter((line) => line.length > 0);
}

function rangeWidth(mod: CatalogMod, value: number): number {
  const ranges = mod.stats.filter((stat) => value >= stat.min && value <= stat.max);
  if (ranges.length === 0) return Number.POSITIVE_INFINITY;
  return Math.min(...ranges.map((stat) => stat.max - stat.min));
}

function printedNumber(text: string): number | null {
  const match = /-?\d+(?:\.\d+)?/.exec(text);
  if (!match) return null;
  const value = Number(match[0]);
  return Number.isFinite(value) ? value : null;
}

type ReadMod = { text: string; fractured: boolean; crafted: boolean };

function readPaste(text: string, bases: readonly CatalogBase[]): {
  base: CatalogBase | null;
  itemLevel: number | null;
  influences: InfluenceChoice[];
  fracturedItem: boolean;
  synthesised: boolean;
  ignoredImplicits: string[];
  modLines: ReadMod[];
} {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^-+$/.test(line));
  const rarityIndex = lines.findIndex((line) => /^Rarity:\s*(NORMAL|MAGIC|RARE|UNIQUE|RELIC)/i.test(line));
  const rarity = /^Rarity:\s*(NORMAL|MAGIC|RARE|UNIQUE|RELIC)/i.exec(lines[rarityIndex] ?? "")?.[1]?.toLowerCase() ?? "";
  const itemLevelMatch = lines.map((line) => /^Item Level:\s*(\d+)/i.exec(line)).find((match) => match);
  const itemLevel = itemLevelMatch ? Number(itemLevelMatch[1]) : null;
  const influences: InfluenceChoice[] = [];
  let fracturedItem = false;
  let synthesised = false;
  let implicitHeader: number | null = null;
  for (const line of lines) {
    const influence = /^(Shaper|Elder|Crusader|Hunter|Redeemer|Warlord) Item$/i.exec(line);
    const name = influence?.[1];
    const canonical = name ? INFLUENCE_CHOICES.find((item) => item.toLowerCase() === name.toLowerCase()) : undefined;
    if (canonical && !influences.includes(canonical)) influences.push(canonical);
    if (/^Fractured Item$/i.test(line)) fracturedItem = true;
    if (/^Synthesised Item$/i.test(line)) synthesised = true;
    const implicits = /^Implicits:\s*(\d+)/i.exec(line);
    if (implicits) implicitHeader = Number(implicits[1]);
  }

  const body = rarityIndex >= 0 ? lines.slice(rarityIndex + 1) : lines;
  const candidates = body.filter((line) => !METADATA_LINE.test(line) && !FLAG_LINE.test(line));
  const exact = candidates
    .map((line) => bases.find((base) => base.name.toLowerCase() === line.toLowerCase()) ?? null)
    .filter((base): base is CatalogBase => base !== null)
    .sort((left, right) => right.name.length - left.name.length)[0];
  let base = exact ?? null;
  if (!base) {
    for (const line of candidates) {
      for (const candidate of bases) {
        if (line.toLowerCase().includes(candidate.name.toLowerCase()) && candidate.name.length > (base?.name.length ?? 0)) {
          base = candidate;
        }
      }
    }
  }
  const baseName = base?.name.toLowerCase() ?? "";
  let skippedName = false;
  const modLines: ReadMod[] = [];
  for (const line of candidates) {
    if (base && line.toLowerCase() === baseName) continue;
    const tagged = readModLine(line);
    if (!tagged) continue;
    const modLike = looksLikeMod(tagged.text) || tagged.fractured || tagged.crafted;
    if ((rarity === "rare" || rarity === "unique" || rarity === "relic") && !skippedName && !modLike) {
      skippedName = true;
      continue;
    }
    if (!modLike && !base) continue;
    if (!modLike) continue;
    modLines.push(tagged);
  }
  const implicitCount = implicitHeader ?? base?.implicitCount ?? 0;
  const ignoredImplicits = modLines.slice(0, implicitCount).map((line) => line.text);
  return {
    base,
    itemLevel,
    influences,
    fracturedItem,
    synthesised,
    ignoredImplicits,
    modLines: modLines.slice(implicitCount),
  };
}

function looksLikeMod(text: string): boolean {
  return /^[+\-\d{]/.test(text) || /^adds\b/i.test(text);
}

function readModLine(line: string): ReadMod | null {
  let fractured = false;
  let crafted = false;
  let enchant = false;
  let rest = line.trim();
  while (rest.startsWith("{")) {
    const end = rest.indexOf("}");
    if (end < 0) break;
    const tag = rest.slice(1, end).split(" ")[0]?.toLowerCase() ?? "";
    if (tag === "fractured") fractured = true;
    if (tag === "crafted") crafted = true;
    if (tag === "enchant") enchant = true;
    rest = rest.slice(end + 1).trim();
  }
  rest = rest.replace(/\s+\((fractured|crafted|implicit)\)$/i, (_full, kind: string) => {
    const name = kind.toLowerCase();
    if (name === "fractured") fractured = true;
    if (name === "crafted") crafted = true;
    return "";
  }).trim();
  if (enchant || rest.length === 0) return null;
  return { text: rest, fractured, crafted };
}
