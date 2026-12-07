import { rankMatches } from "./fuzzyMatch";
import { normalizeModText } from "./normalize";

export type CatalogMod = { id: string; text: string };

export type StashRegexResult = {
  full: string;
  fitted: string;
  omittedIds: string[];
  strings: string[];
};

export type StashRegexResolution = {
  ids: string[];
  unmatched: string[];
};

const STASH_LIMIT = 250;
const METACHARACTERS = /[.*+?^${}()|[\]\\]/g;

export class StashRegexParseError extends Error {
  constructor() {
    super("StashRegexParseError: stash regex must be !(?:fragments).");
    this.name = "StashRegexParseError";
  }
}

export function escapeRegexFragment(fragment: string): string {
  return fragment.replace(METACHARACTERS, "\\$&");
}

/**
 * Shortest slice of the mod line that no other mod shares.
 * "#" is a roll placeholder, so a slice that contains it is not on the item.
 * Uniqueness ignores rolls and punctuation; the returned slice does not.
 */
export function uniqueFragment(rawText: string, otherRawTexts: string[]): string {
  const others = otherRawTexts.map((text) => normalizeModText(text));
  const lower = rawText.toLowerCase();
  const plain = shortestPlainFragment(lower, others);
  if (plain !== null) return plain;
  return shortestDigitFragment(lower, otherRawTexts);
}

function shortestPlainFragment(lower: string, others: string[]): string | null {
  for (let length = 4; length <= lower.length; length += 1) {
    const lastStart = lower.length - length;
    for (let start = 0; start <= lastStart; start += 1) {
      const candidate = lower.slice(start, start + length);
      if (candidate.includes("#")) continue;
      const normalized = normalizeModText(candidate);
      if (normalized.length < 4) continue;
      if (others.some((other) => other.includes(normalized))) continue;
      return escapeRegexFragment(candidate);
    }
  }
  return null;
}

// "#" is the roll. A slice that includes it becomes literal text with \d+ in the gap,
// which is shorter than quoting the whole line when the words on either side are shared.
function shortestDigitFragment(lower: string, otherRawTexts: string[]): string {
  const fallback = fragmentOnRolledLine(lower);
  const norms = otherRawTexts.map((text) => normalizeModText(text));
  const rolled = otherRawTexts.map((text) => text.toLowerCase().replaceAll("#", "8"));
  const self = lower.replaceAll("#", "8");
  let best = fallback;
  let bestLength = fallback.length;
  for (let length = 4; length < lower.length; length += 1) {
    if (length + 2 >= bestLength) break;
    const lastStart = lower.length - length;
    for (let start = 0; start <= lastStart; start += 1) {
      const candidate = lower.slice(start, start + length);
      if (!candidate.includes("#")) continue;
      const normalized = normalizeModText(candidate);
      if (normalized.length < 4) continue;
      const fragment = digitFragment(candidate);
      if (fragment.length >= bestLength) continue;
      if (!digitFragmentIsUnique(fragment, normalized, self, norms, rolled)) continue;
      best = fragment;
      bestLength = fragment.length;
    }
  }
  return best;
}

function digitFragment(slice: string): string {
  return slice
    .split("#")
    .map((part) => escapeRegexFragment(part))
    .join("\\d+");
}

function digitFragmentIsUnique(
  fragment: string,
  normalized: string,
  selfRolled: string,
  norms: readonly string[],
  rolled: readonly string[],
): boolean {
  const words = normalized.split(" ").filter((word) => word.length >= 4);
  let needle = "";
  for (const word of words) {
    if (word.length > needle.length) needle = word;
  }
  if (needle.length === 0) return false;
  let expression: RegExp;
  try {
    expression = new RegExp(fragment, "i");
  } catch {
    return false;
  }
  if (!expression.test(selfRolled)) return false;
  for (let index = 0; index < norms.length; index += 1) {
    if (!(norms[index] ?? "").includes(needle)) continue;
    if (expression.test(rolled[index] ?? "")) return false;
  }
  return true;
}

/** Whole line, used when every shorter slice is shared with another mod. */
function fragmentOnRolledLine(rawLower: string): string {
  const normalized = normalizeModText(rawLower);
  const rolled = rawLower.replaceAll("#", "0");
  if (normalized.length >= 4 && rolled.includes(normalized)) return escapeRegexFragment(normalized);
  return rawLower
    .split("#")
    .map((part) => escapeRegexFragment(part))
    .join("\\d+");
}

function wrapFragments(fragments: string[]): string {
  if (fragments.length === 0) return "";
  const body = `!(?:${fragments.join("|")})`;
  if (!/\s/.test(body)) return body;
  return `"${body.replaceAll('"', '\\"')}"`;
}

type PackedPiece = { fragment: string; ids: string[] };

function fragmentHits(fragment: string, rawText: string): boolean {
  return new RegExp(fragment, "i").test(rawText.replaceAll("#", "8"));
}

function packPieces(pieces: PackedPiece[]): { strings: string[]; omittedIds: string[] } {
  const strings: string[] = [];
  const omittedIds: string[] = [];
  let current: string[] = [];
  for (const piece of pieces) {
    const next = wrapFragments([...current, piece.fragment]);
    if (current.length > 0 && next.length <= STASH_LIMIT) {
      current.push(piece.fragment);
      continue;
    }
    if (current.length > 0) {
      strings.push(wrapFragments(current));
      current = [];
    }
    const alone = wrapFragments([piece.fragment]);
    if (alone.length > STASH_LIMIT) {
      omittedIds.push(...piece.ids);
      continue;
    }
    current = [piece.fragment];
  }
  if (current.length > 0) strings.push(wrapFragments(current));
  return { strings, omittedIds };
}

export function buildStashRegex(avoidModIds: string[], catalog: CatalogMod[]): StashRegexResult {
  const avoidSet = new Set(avoidModIds);
  const safeTexts = catalog.filter((mod) => !avoidSet.has(mod.id)).map((mod) => mod.text);
  // The same stat id can list a map wording and a later atlas wording. The avoid list uses the first.
  const byId = new Map<string, CatalogMod>();
  for (const mod of catalog) {
    if (!byId.has(mod.id)) byId.set(mod.id, mod);
  }
  const pieces: PackedPiece[] = [];
  const covered = new Set<string>();

  for (const id of avoidModIds) {
    if (covered.has(id)) continue;
    const mod = byId.get(id);
    if (!mod) continue;
    const fragment = uniqueFragment(mod.text, safeTexts);
    const ids = [id];
    covered.add(id);
    for (const otherId of avoidModIds) {
      if (covered.has(otherId)) continue;
      const other = byId.get(otherId);
      if (!other || !fragmentHits(fragment, other.text)) continue;
      ids.push(otherId);
      covered.add(otherId);
    }
    pieces.push({ fragment, ids });
  }

  if (pieces.length === 0) return { full: "", fitted: "", omittedIds: [], strings: [] };

  const packed = packPieces(pieces);
  const full = wrapFragments(pieces.map((piece) => piece.fragment));
  return {
    full,
    fitted: packed.strings[0] ?? "",
    omittedIds: packed.omittedIds,
    strings: packed.strings,
  };
}

function splitAlternatives(body: string): string[] {
  const parts: string[] = [];
  let current = "";
  for (let index = 0; index < body.length; index += 1) {
    const character = body[index] ?? "";
    if (character === "\\" && index + 1 < body.length) {
      current += character + (body[index + 1] ?? "");
      index += 1;
      continue;
    }
    if (character === "|") {
      parts.push(current);
      current = "";
      continue;
    }
    current += character;
  }
  parts.push(current);
  return parts;
}

function unescapeRegexFragment(fragment: string): string {
  return fragment.replace(/\\(.)/g, "$1");
}

export function parseStashRegex(text: string): string[] {
  const match = /^!\(\?:([\s\S]*)\)$/.exec(stripOneQuotePair(text));
  if (!match) throw new StashRegexParseError();
  return splitAlternatives(match[1] ?? "").map(unescapeRegexFragment);
}

function stripOneQuotePair(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length < 2) return trimmed;
  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  if ((first === "\"" || first === "'") && first === last) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/** First `(?:...)` body. Used for pastes such as `(?!.*(?:frag|frag)).*`. */
function firstNonCapturingBody(text: string): string | null {
  const start = text.indexOf("(?:");
  if (start < 0) return null;
  let depth = 1;
  for (let index = start + 3; index < text.length; index += 1) {
    const character = text[index] ?? "";
    if (character === "\\" && index + 1 < text.length) {
      index += 1;
      continue;
    }
    if (character === "(") {
      depth += 1;
      continue;
    }
    if (character === ")") {
      depth -= 1;
      if (depth === 0) return text.slice(start + 3, index);
    }
  }
  return null;
}

function extractAlternationBody(text: string): string {
  const source = stripOneQuotePair(text);
  const strict = /^!\(\?:([\s\S]*)\)$/.exec(source);
  if (strict) return strict[1] ?? "";
  const wrapped = /^!\(([\s\S]*)\)$/.exec(source);
  if (wrapped) return wrapped[1] ?? "";
  if (source.includes("(?:")) {
    const grouped = firstNonCapturingBody(source);
    if (grouped === null) throw new StashRegexParseError();
    return grouped;
  }
  if (source.startsWith("!") && !source.startsWith("!(")) return source.slice(1);
  throw new StashRegexParseError();
}

export function resolveStashRegex(text: string, catalog: CatalogMod[]): StashRegexResolution {
  const fragments = splitAlternatives(extractAlternationBody(text)).map(unescapeRegexFragment);
  const normalizedCatalog = catalog.map((mod) => ({
    id: mod.id,
    normalized: normalizeModText(mod.text),
  }));
  const ids: string[] = [];
  const unmatched: string[] = [];

  for (const fragment of fragments) {
    const needle = normalizeModText(fragment);
    if (needle.length === 0) {
      unmatched.push(fragment);
      continue;
    }
    const containers = normalizedCatalog.filter((mod) => mod.normalized.includes(needle));
    if (containers.length === 1) {
      const only = containers[0];
      if (only) ids.push(only.id);
      continue;
    }
    if (containers.length > 1) {
      unmatched.push(fragment);
      continue;
    }
    const ranked = rankMatches(fragment, catalog);
    const top = ranked[0];
    const second = ranked[1];
    const margin = top !== undefined && second !== undefined ? top.score - second.score : 1;
    if (top !== undefined && top.score >= 0.72 && margin >= 0.05) ids.push(top.id);
    else unmatched.push(fragment);
  }

  return { ids, unmatched };
}
