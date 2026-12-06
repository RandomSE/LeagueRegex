import type { ItemModLine } from "./itemStats";

const ID_PART = /^[A-Za-z0-9]+$/;
const COLOUR = /\^(?:x[0-9a-fA-F]{6}|[0-9a-fA-F]{6}|[0-9])/g;
const RAW_CODE = /^[A-Za-z0-9_-]+={0,2}$/;
const DASH_LABEL = /^(?:Lvl|Endgame)\b.+ - (.+)$/;
const COMMA_LABEL = /^(?:Lvl|Endgame)\b[^,]*,\s*(.+)$/;
const LEADING_LABEL = /^(?:Endgame|Boss|Speed|Delve)\s+/;

export type PobPaste = { id: string; user?: string };

export type PobSetOption = { id: string; label: string };

export type PobLoadout = {
  key: string;
  label: string;
  specId: string;
  itemSetId: string;
  skillSetId: string;
  configSetId: string;
};

export type PobBuild = {
  specs: PobSetOption[];
  itemSets: PobSetOption[];
  skillSets: PobSetOption[];
  loadouts: PobLoadout[];
  activeSpecId: string;
  activeItemSetId: string;
  activeSkillSetId: string;
  level: number | null;
};

export type GemRow = { name: string; level: number; quality: 20 };

export type GemSection = { heading: string; gems: GemRow[] };

export type UniqueRow = { slot: string; name: string };

export type GearKind = "unique" | "flask" | "jewel";

export type GearRarity = "normal" | "magic" | "rare" | "unique";

export type GearRow = {
  slot: string;
  kind: GearKind;
  name: string;
  rarity: GearRarity;
  base: string;
  lines: ItemModLine[];
};

export const RARE_INFLUENCES = ["Shaper", "Elder", "Crusader", "Hunter", "Redeemer", "Warlord"] as const;

export type RareInfluence = (typeof RARE_INFLUENCES)[number];

export type RareRow = {
  slot: string;
  name: string;
  base: string;
  lines: ItemModLine[];
  corrupted: boolean;
  mirrored: boolean;
  fractured: boolean;
  synthesised: boolean;
  influences: RareInfluence[];
  socketCount: number | null;
  linkCount: number | null;
};

export type PobSections = { gems: GemSection[]; uniques: UniqueRow[] };

type XmlNode = {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
};

type SetRef = {
  id: string;
  title: string;
  label: string;
  braceIds: string[];
};

export function parsePobPaste(input: string): PobPaste | null {
  const trimmed = input.trim();
  const userForm = trimmed.match(
    /^https:\/\/(?:www\.)?pobb\.in\/u\/([A-Za-z0-9]+)\/([A-Za-z0-9]+)(?:\/raw)?\/?$/,
  );
  if (userForm) return { id: userForm[2], user: userForm[1] };
  const plain = trimmed.match(/^https:\/\/(?:www\.)?pobb\.in\/([A-Za-z0-9]+)(?:\/raw)?\/?$/);
  if (!plain || plain[1] === "u") return null;
  return { id: plain[1] };
}

export function pobRawUrl(id: string, user?: string | null): string | null {
  if (!ID_PART.test(id)) return null;
  if (user === undefined || user === null || user.length === 0) return `https://pobb.in/${id}/raw`;
  if (!ID_PART.test(user)) return null;
  return `https://pobb.in/u/${user}/${id}/raw`;
}

export function isRawPobCode(input: string): boolean {
  const trimmed = input.trim();
  return trimmed.length > 20 && RAW_CODE.test(trimmed);
}

export function displayTitle(title: string): string {
  return title.replace(COLOUR, "");
}

export async function decodePobCode(code: string): Promise<string> {
  const compact = code.trim().replaceAll(/\s/g, "");
  const normalized = compact.replaceAll("-", "+").replaceAll("_", "/").replaceAll(/=+$/g, "");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Response(stream).text();
}

export function parsePobBuild(xml: string): PobBuild {
  const root = findChild(parseDocument(xml), "PathOfBuilding") ?? parseDocument(xml);
  const tree = findChild(root, "Tree");
  const skills = findChild(root, "Skills");
  const items = findChild(root, "Items");
  const config = findChild(root, "Config");
  const specs = childSets(tree, "Spec").map((spec, index) => ({ ...spec, id: String(index + 1) }));
  const itemSets = childSets(items, "ItemSet");
  const skillSets = childSets(skills, "SkillSet");
  const configSets = childSets(config, "ConfigSet");
  return {
    specs: specs.map(optionOf),
    itemSets: itemSets.map(optionOf),
    skillSets: skillSets.map(optionOf),
    loadouts: matchLoadouts(specs, itemSets, skillSets, configSets),
    activeSpecId: activeIndex(tree?.attrs.activeSpec, specs.length),
    activeItemSetId: activeSetId(items?.attrs.activeItemSet, itemSets),
    activeSkillSetId: activeSetId(skills?.attrs.activeSkillSet, skillSets),
    level: characterLevel(root),
  };
}

function characterLevel(root: XmlNode): number | null {
  const raw = findChild(root, "Build")?.attrs.level;
  if (raw === undefined || !/^\d+$/.test(raw)) return null;
  const level = Number(raw);
  return level >= 1 && level <= 100 ? level : null;
}

export function matchingLoadout(
  loadouts: PobLoadout[],
  specId: string,
  itemSetId: string,
  skillSetId: string,
): PobLoadout | null {
  return (
    loadouts.find(
      (loadout) =>
        loadout.specId === specId && loadout.itemSetId === itemSetId && loadout.skillSetId === skillSetId,
    ) ?? null
  );
}

export function extractPobSections(xml: string, skillSetId: string, itemSetId: string): PobSections {
  const root = findChild(parseDocument(xml), "PathOfBuilding") ?? parseDocument(xml);
  return {
    gems: gemSections(findChild(root, "Skills"), skillSetId),
    uniques: uniqueRows(findChild(root, "Items"), itemSetId),
  };
}

export function extractGearRows(xml: string, itemSetId: string): GearRow[] {
  const root = findChild(parseDocument(xml), "PathOfBuilding") ?? parseDocument(xml);
  const items = findChild(root, "Items");
  if (!items) return [];
  const bodies = itemBodies(items);
  const set = items.children.find((child) => child.name === "ItemSet" && child.attrs.id === itemSetId);
  if (!set) return [];
  const rows: GearRow[] = [];
  for (const slot of set.children) {
    if (slot.name !== "Slot") continue;
    const slotName = slot.attrs.name ?? "";
    const itemId = slot.attrs.itemId ?? "";
    if (slotName.length === 0 || itemId.length === 0) continue;
    const parsed = parseGearBody(bodies.get(itemId) ?? "");
    if (!parsed) continue;
    rows.push({ slot: slotName, ...parsed });
  }
  return rows;
}

export function extractRareRows(xml: string, itemSetId: string): RareRow[] {
  const items = itemRoot(xml);
  if (!items) return [];
  const bodies = itemBodies(items);
  const set = items.children.find((child) => child.name === "ItemSet" && child.attrs.id === itemSetId);
  if (!set) return [];
  const rows: RareRow[] = [];
  for (const slot of set.children) {
    if (slot.name !== "Slot") continue;
    const slotName = slot.attrs.name ?? "";
    const itemId = slot.attrs.itemId ?? "";
    if (slotName.length === 0 || itemId.length === 0) continue;
    const parsed = parseRareBody(bodies.get(itemId) ?? "");
    if (!parsed) continue;
    rows.push({ slot: slotName, ...parsed });
  }
  return rows;
}

export function extractSpecNodes(xml: string, specId: string): number[] {
  const root = findChild(parseDocument(xml), "PathOfBuilding") ?? parseDocument(xml);
  const specs = findChild(root, "Tree")?.children.filter((child) => child.name === "Spec") ?? [];
  const index = Number(specId);
  if (!Number.isInteger(index) || index < 1 || index > specs.length) return [];
  return parseNodeList(specs[index - 1]?.attrs.nodes ?? "");
}

function itemRoot(xml: string): XmlNode | undefined {
  const root = findChild(parseDocument(xml), "PathOfBuilding") ?? parseDocument(xml);
  return findChild(root, "Items");
}

function parseNodeList(raw: string): number[] {
  const ids = new Set<number>();
  for (const part of raw.split(",")) {
    const id = Number(part.trim());
    if (Number.isInteger(id) && id > 0) ids.add(id);
  }
  return [...ids].sort((left, right) => left - right);
}

function optionOf(set: SetRef): PobSetOption {
  return { id: set.id, label: set.label.length > 0 ? set.label : set.id };
}

function activeIndex(raw: string | undefined, count: number): string {
  const index = Number(raw);
  if (Number.isInteger(index) && index >= 1 && index <= count) return String(index);
  return count > 0 ? "1" : "";
}

function activeSetId(raw: string | undefined, sets: SetRef[]): string {
  if (raw && sets.some((set) => set.id === raw)) return raw;
  return sets[0]?.id ?? "";
}

function childSets(parent: XmlNode | undefined, name: string): SetRef[] {
  if (!parent) return [];
  const sets: SetRef[] = [];
  for (const child of parent.children) {
    if (child.name !== name) continue;
    const title = child.attrs.title ?? "";
    const id = name === "Spec" ? "" : (child.attrs.id ?? "");
    if (name !== "Spec" && id.length === 0) continue;
    sets.push({ id, title, label: displayTitle(title), braceIds: braceIdsOf(title) });
  }
  return sets;
}

function braceIdsOf(title: string): string[] {
  const match = displayTitle(title).match(/\{([A-Za-z0-9]+(?:\s*,\s*[A-Za-z0-9]+)*)\}\s*$/);
  if (!match) return [];
  return match[1]
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
}

function matchLoadouts(specs: SetRef[], items: SetRef[], skills: SetRef[], configs: SetRef[]): PobLoadout[] {
  const loadouts: PobLoadout[] = [];
  const seen = new Set<string>();
  for (const spec of specs) {
    const byTitle = resolveLoadout(spec, items, skills, configs, null);
    if (byTitle) pushLoadout(loadouts, seen, byTitle);
    for (const braceId of spec.braceIds) {
      const byBrace = resolveLoadout(spec, items, skills, configs, braceId);
      if (byBrace) pushLoadout(loadouts, seen, byBrace);
    }
  }
  return loadouts;
}

function pushLoadout(loadouts: PobLoadout[], seen: Set<string>, loadout: PobLoadout) {
  if (seen.has(loadout.key)) return;
  seen.add(loadout.key);
  loadouts.push(loadout);
}

function resolveLoadout(
  spec: SetRef,
  items: SetRef[],
  skills: SetRef[],
  configs: SetRef[],
  braceId: string | null,
): PobLoadout | null {
  const item = pickSet(items, spec, braceId);
  const skill = pickSet(skills, spec, braceId);
  const config = pickSet(configs, spec, braceId);
  if (!item || !skill || !config) return null;
  const shares = (set: SetRef, pool: SetRef[]) =>
    pool.length === 1 || (braceId === null ? set.title === spec.title : set.braceIds.includes(braceId));
  if (!shares(item, items) || !shares(skill, skills) || !shares(config, configs)) return null;
  const linked =
    (braceId === null && (item.title === spec.title || skill.title === spec.title || config.title === spec.title)) ||
    (braceId !== null &&
      (item.braceIds.includes(braceId) || skill.braceIds.includes(braceId) || config.braceIds.includes(braceId)));
  if (!linked) return null;
  return {
    key: `${spec.id}|${item.id}|${skill.id}|${config.id}`,
    label: spec.label,
    specId: spec.id,
    itemSetId: item.id,
    skillSetId: skill.id,
    configSetId: config.id,
  };
}

function pickSet(pool: SetRef[], spec: SetRef, braceId: string | null): SetRef | null {
  if (pool.length === 1) return pool[0];
  if (braceId === null) return pool.find((set) => set.title === spec.title) ?? null;
  return pool.find((set) => set.braceIds.includes(braceId)) ?? null;
}

function gemSections(skills: XmlNode | undefined, skillSetId: string): GemSection[] {
  const set = skills?.children.find((child) => child.name === "SkillSet" && child.attrs.id === skillSetId);
  if (!set) return [];
  const sections: GemSection[] = [];
  for (const skill of set.children) {
    if (skill.name !== "Skill") continue;
    if (skill.attrs.enabled === "false") continue;
    // PoB sets source on skills created by an item mod, such as "Grants X Skill".
    if ((skill.attrs.source ?? "").trim().length > 0) continue;
    const slot = (skill.attrs.slot ?? "").trim();
    if (slot.length === 0) continue;
    const gems = skill.children
      .filter((child) => child.name === "Gem" && child.attrs.enabled !== "false")
      .map((gem) => gemRow(gem));
    if (gems.length === 0) continue;
    sections.push({ heading: `${slot} (${gems.length})`, gems });
  }
  return sections;
}

function gemRow(gem: XmlNode): GemRow {
  const named = gem.attrs.nameSpec?.trim() ?? "";
  const level = Number(gem.attrs.level);
  return {
    name: named.length > 0 ? named : (gem.attrs.skillId ?? ""),
    level: Number.isFinite(level) && gem.attrs.level !== undefined ? level : 1,
    quality: 20,
  };
}

function uniqueRows(items: XmlNode | undefined, itemSetId: string): UniqueRow[] {
  if (!items) return [];
  const bodies = itemBodies(items);
  const set = items.children.find((child) => child.name === "ItemSet" && child.attrs.id === itemSetId);
  if (!set) return [];
  const rows: UniqueRow[] = [];
  for (const slot of set.children) {
    if (slot.name !== "Slot") continue;
    const itemId = slot.attrs.itemId ?? "";
    const slotName = slot.attrs.name ?? "";
    const name = uniqueName(bodies.get(itemId) ?? "");
    if (slotName.length === 0 || name === null) continue;
    rows.push({ slot: slotName, name });
  }
  return rows;
}

function itemBodies(items: XmlNode): Map<string, string> {
  const bodies = new Map<string, string>();
  for (const child of items.children) {
    if (child.name === "Item" && child.attrs.id) bodies.set(child.attrs.id, child.text);
  }
  return bodies;
}

const METADATA_LINE =
  /^(?:Item Level|Quality|Sockets|LevelReq|Requires|Unique ID|Armour|Evasion Rating|Energy Shield|Ward|Physical Damage|Elemental Damage|Chaos Damage|Critical Strike Chance|Attacks per Second|Weapon Range|Chance to Block|Radius|Limited to|Selected Variant|Has Alt Variant|Prefix|Suffix|Crafted|Shaper Item|Elder Item|Crusader Item|Hunter Item|Redeemer Item|Warlord Item|Synthesised Item|Searing Exarch Item|Eater of Worlds Item):/i;
const FLAG_LINE = /^(?:Corrupted|Mirrored|Split|Unidentified)$/i;
// Influence, fracture, and synthesis lines are exact and have no colon.
const PROPERTY_LINE = /^(?:Shaper|Elder|Crusader|Hunter|Redeemer|Warlord|Fractured|Synthesised) Item$/i;

function parseGearBody(body: string): Omit<GearRow, "slot"> | null {
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const rarityMatch = /^Rarity:\s*(UNIQUE|RARE|MAGIC|NORMAL)$/i.exec(lines[0] ?? "");
  if (!rarityMatch?.[1]) return null;
  const rarity = rarityMatch[1].toLowerCase() as GearRarity;
  let name = "";
  let base = "";
  if (rarity === "unique" || rarity === "rare") {
    name = lines[1] ?? "";
    base = lines[2] ?? "";
    if (rarity === "unique") name = tradeUniqueName(name);
  } else {
    base = lines[1] ?? "";
  }
  const kind = gearKind(rarity, base);
  if (!kind) return null;
  return { kind, name: kind === "unique" ? name : "", rarity, base, lines: parseModLines(lines) };
}

function parseRareBody(body: string): Omit<RareRow, "slot"> | null {
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const rarityMatch = /^Rarity:\s*RARE$/i.exec(lines[0] ?? "");
  if (!rarityMatch) return null;
  const name = lines[1] ?? "";
  const base = lines[2] ?? "";
  if (base.includes("Flask") || base.includes("Jewel")) return null;
  return { name, base, lines: parseModLines(lines), ...readRareFlags(lines) };
}

function readRareFlags(lines: readonly string[]): Omit<RareRow, "slot" | "name" | "base" | "lines"> {
  const flags: Omit<RareRow, "slot" | "name" | "base" | "lines"> = {
    corrupted: false,
    mirrored: false,
    fractured: false,
    synthesised: false,
    influences: [],
    socketCount: null,
    linkCount: null,
  };
  for (const raw of lines) {
    if (/^Corrupted$/i.test(raw)) flags.corrupted = true;
    else if (/^Mirrored$/i.test(raw)) flags.mirrored = true;
    else if (/^Fractured Item$/i.test(raw) || /\{fractured\}/i.test(raw)) flags.fractured = true;
    else if (/^Synthesised Item$/i.test(raw)) flags.synthesised = true;
    else {
      const influence = /^(Shaper|Elder|Crusader|Hunter|Redeemer|Warlord) Item$/i.exec(raw);
      const name = influence?.[1];
      const canonical = name
        ? RARE_INFLUENCES.find((item) => item.toLowerCase() === name.toLowerCase())
        : undefined;
      if (canonical && !flags.influences.includes(canonical)) flags.influences.push(canonical);
      const sockets = /^Sockets:\s*(.*)$/i.exec(raw);
      if (sockets) {
        const parsed = parseSocketCounts(sockets[1] ?? "");
        flags.socketCount = parsed.count;
        flags.linkCount = parsed.links;
      }
    }
  }
  return flags;
}

function parseSocketCounts(value: string): { count: number | null; links: number | null } {
  const groups = value.trim().split(/\s+/).filter((part) => part.length > 0);
  if (groups.length === 0) return { count: null, links: null };
  let count = 0;
  let links = 0;
  for (const group of groups) {
    const sockets = group.split("-").filter((part) => part.length > 0);
    count += sockets.length;
    if (sockets.length > links) links = sockets.length;
  }
  if (count === 0) return { count: null, links: null };
  return { count, links };
}

function gearKind(rarity: GearRarity, base: string): GearKind | null {
  if (rarity === "unique") return "unique";
  if (base.includes("Flask")) return "flask";
  if (base.includes("Jewel")) return "jewel";
  return null;
}

function parseModLines(lines: readonly string[]): ItemModLine[] {
  const headerIndex = lines.findIndex((line) => /^Implicits:\s*\d+/i.test(line));
  if (headerIndex < 0) return [];
  const count = Number(/^Implicits:\s*(\d+)/i.exec(lines[headerIndex] ?? "")?.[1] ?? "0");
  const mods: ItemModLine[] = [];
  let implicitSeen = 0;
  for (const raw of lines.slice(headerIndex + 1)) {
    if (METADATA_LINE.test(raw) || FLAG_LINE.test(raw) || PROPERTY_LINE.test(raw)) continue;
    const tagged = stripModTags(raw);
    if (tagged.text.length === 0) continue;
    const section = tagged.enchant ? "enchant" : implicitSeen < count ? "implicit" : "explicit";
    if (!tagged.enchant && implicitSeen < count) implicitSeen += 1;
    mods.push(modLine(section, tagged.text, tagged.crafted));
  }
  return mods;
}

function modLine(section: ItemModLine["section"], text: string, crafted: boolean): ItemModLine {
  const line: ItemModLine = { section, text };
  if (crafted) line.crafted = true;
  return line;
}

function stripModTags(line: string): { text: string; enchant: boolean; crafted: boolean } {
  let enchant = false;
  let crafted = false;
  let rest = line.trim();
  while (rest.startsWith("{")) {
    const end = rest.indexOf("}");
    if (end < 0) break;
    const tag = rest.slice(1, end).split(" ")[0]?.toLowerCase() ?? "";
    if (tag === "enchant") enchant = true;
    if (tag === "crafted") crafted = true;
    rest = rest.slice(end + 1).trim();
  }
  return { text: rest, enchant, crafted };
}

function uniqueName(body: string): string | null {
  const trimmed = body.trim();
  if (!trimmed.startsWith("Rarity: UNIQUE")) return null;
  const lines = trimmed.split(/\r?\n/);
  for (const line of lines.slice(1)) {
    const name = line.trim();
    if (name.length > 0) return tradeUniqueName(name);
  }
  return null;
}

function tradeUniqueName(line: string): string {
  // Guide labels sit in front of the unique: "Lvl 68-96 - The Yielding Mortality".
  let name = line.trim();
  const dashed = name.match(DASH_LABEL);
  if (dashed?.[1]) name = dashed[1].trim();
  const comma = name.match(COMMA_LABEL);
  if (comma?.[1]) name = comma[1].trim();
  let previous = "";
  while (name.length > 0 && name !== previous) {
    previous = name;
    name = name.replace(LEADING_LABEL, "");
  }
  const cleaned = name.trim();
  return cleaned.length > 0 ? cleaned : line.trim();
}

function findChild(node: XmlNode, name: string): XmlNode | undefined {
  return node.children.find((child) => child.name === name);
}

function parseDocument(xml: string): XmlNode {
  const parsed = parseChildren(xml, 0, null);
  return { name: "", attrs: {}, children: parsed.children, text: parsed.text };
}

function parseChildren(
  xml: string,
  start: number,
  parentName: string | null,
): { children: XmlNode[]; text: string; index: number } {
  const children: XmlNode[] = [];
  let text = "";
  let index = start;
  while (index < xml.length) {
    const skipped = skipSpecial(xml, index);
    if (skipped !== index) {
      index = skipped;
      continue;
    }
    if (xml[index] !== "<") {
      const next = xml.indexOf("<", index);
      text += next === -1 ? xml.slice(index) : xml.slice(index, next);
      index = next === -1 ? xml.length : next;
      continue;
    }
    if (xml.startsWith("</", index)) {
      const close = parentName ? `</${parentName}>` : "";
      if (close.length > 0 && xml.startsWith(close, index)) {
        return { children, text, index: index + close.length };
      }
      const end = xml.indexOf(">", index);
      index = end === -1 ? xml.length : end + 1;
      continue;
    }
    const opened = parseOpen(xml, index);
    if (!opened || opened.index <= index) {
      index += 1;
      continue;
    }
    children.push(opened.node);
    index = opened.index;
  }
  return { children, text, index };
}

function parseOpen(xml: string, start: number): { node: XmlNode; index: number } | null {
  const nameMatch = xml.slice(start + 1).match(/^([A-Za-z_][\w:.-]*)/);
  if (!nameMatch) return null;
  const name = nameMatch[1];
  let index = start + 1 + name.length;
  const attrStart = index;
  let quote = "";
  while (index < xml.length) {
    const char = xml[index];
    if (quote.length > 0) {
      if (char === quote) quote = "";
      index += 1;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      index += 1;
      continue;
    }
    if (char === ">") break;
    index += 1;
  }
  const rawAttrs = xml.slice(attrStart, index);
  const selfClosing = /\/\s*$/.test(rawAttrs);
  index += 1;
  if (selfClosing) {
    return { node: { name, attrs: parseAttrs(rawAttrs), children: [], text: "" }, index };
  }
  const inner = parseChildren(xml, index, name);
  return {
    node: { name, attrs: parseAttrs(rawAttrs), children: inner.children, text: decodeEntities(inner.text) },
    index: inner.index,
  };
}

function parseAttrs(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([A-Za-z_][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
  for (const match of source.matchAll(pattern)) {
    attrs[match[1]] = decodeEntities(match[3] ?? match[4] ?? "");
  }
  return attrs;
}

function decodeEntities(value: string): string {
  return value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'");
}

function skipSpecial(xml: string, index: number): number {
  if (xml.startsWith("<?", index)) {
    const end = xml.indexOf("?>", index);
    return end === -1 ? xml.length : end + 2;
  }
  if (xml.startsWith("<!--", index)) {
    const end = xml.indexOf("-->", index);
    return end === -1 ? xml.length : end + 3;
  }
  if (xml.startsWith("<!", index)) {
    const end = xml.indexOf(">", index);
    return end === -1 ? xml.length : end + 1;
  }
  return index;
}
