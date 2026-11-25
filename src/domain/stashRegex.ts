import { rankMatches } from "./fuzzyMatch";
import { normalizeModText } from "./normalize";

export type CatalogMod = { id: string; text: string };

export type StashRegexResult = {
  full: string;
  fitted: string;
  omittedIds: string[];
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

export function uniqueFragment(normalizedText: string, otherNormalizedTexts: string[]): string {
  for (let length = 4; length <= normalizedText.length; length += 1) {
    const lastStart = normalizedText.length - length;
    for (let start = 0; start <= lastStart; start += 1) {
      const candidate = normalizedText.slice(start, start + length);
      const contained = otherNormalizedTexts.some((other) => other.includes(candidate));
      if (!contained) return escapeRegexFragment(candidate);
    }
  }
  return escapeRegexFragment(normalizedText);
}

function wrapFragments(fragments: string[]): string {
  if (fragments.length === 0) return "";
  return `!(?:${fragments.join("|")})`;
}

export function buildStashRegex(avoidModIds: string[], catalog: CatalogMod[]): StashRegexResult {
  const normalizedCatalog = catalog.map((mod) => ({
    id: mod.id,
    normalized: normalizeModText(mod.text),
  }));
  const fragments: string[] = [];
  const ids: string[] = [];

  for (const id of avoidModIds) {
    const index = normalizedCatalog.findIndex((mod) => mod.id === id);
    if (index < 0) continue;
    const others = normalizedCatalog
      .filter((_, otherIndex) => otherIndex !== index)
      .map((mod) => mod.normalized);
    fragments.push(uniqueFragment(normalizedCatalog[index]?.normalized ?? "", others));
    ids.push(id);
  }

  if (fragments.length === 0) return { full: "", fitted: "", omittedIds: [] };

  const kept: string[] = [];
  let omittedIds: string[] = [];
  for (let index = 0; index < fragments.length; index += 1) {
    const candidate = wrapFragments([...kept, fragments[index] ?? ""]);
    if (candidate.length > STASH_LIMIT) {
      omittedIds = ids.slice(index);
      break;
    }
    kept.push(fragments[index] ?? "");
  }

  return {
    full: wrapFragments(fragments),
    fitted: wrapFragments(kept),
    omittedIds,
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
  const match = /^!\(\?:([\s\S]*)\)$/.exec(text.trim());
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
