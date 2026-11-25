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
};

export type GemRow = { name: string; level: number; quality: 20 };

export type GemSection = { heading: string; gems: GemRow[] };

export type UniqueRow = { slot: string; name: string };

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
  };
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
  const bodies = new Map<string, string>();
  for (const child of items.children) {
    if (child.name === "Item" && child.attrs.id) bodies.set(child.attrs.id, child.text);
  }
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
