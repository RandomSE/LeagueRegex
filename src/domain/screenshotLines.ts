import { levenshtein } from "./fuzzyMatch";
import { normalizeModText } from "./normalize";

export type ScreenshotModLists = {
  avoid: string[];
  include: string[];
};

function headerList(line: string): "avoid" | "include" | null {
  const normalized = normalizeModText(line);
  if (normalized.length === 0 || normalized.length > 24) return null;
  const tokens = normalized.split(" ").filter((token) => token.length > 1);
  const avoid = tokens.some((token) => token === "not" || (token.length <= 5 && levenshtein(token, "not") <= 1));
  const include = tokens.some((token) => token === "and" || (token.length <= 4 && levenshtein(token, "and") <= 1));
  if (avoid && !include) return "avoid";
  if (include && !avoid) return "include";
  return null;
}

function isTradeChrome(line: string): boolean {
  const normalized = normalizeModText(line);
  if (normalized.length === 0) return true;
  if (normalized.includes("stat filter")) return true;
  return normalized === "min max" || normalized === "x";
}

export function cleanScreenshotModLine(raw: string): string {
  let line = raw.trim();
  line = line.replace(/^[^A-Za-z#%]+/, "");
  line = line.replace(/\s+x\s*$/i, "");
  line = line.replace(/\bmin\s+max\b/gi, " ");
  line = line.replace(/#\s*9\s*%/g, "#%");
  line = line.replace(/#\s*9(?=\s|[A-Za-z]|$)/g, "#%");
  line = line.replace(/(^|\s)9%/g, "$1#%");
  return line.replace(/\s+/g, " ").trim();
}

export function parseScreenshotMods(text: string): ScreenshotModLists {
  const avoid: string[] = [];
  const include: string[] = [];
  let list: "avoid" | "include" = "avoid";
  for (const raw of text.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (trimmed.length === 0) continue;
    const kind = headerList(trimmed);
    if (kind) {
      list = kind;
      continue;
    }
    if (isTradeChrome(trimmed)) continue;
    const cleaned = cleanScreenshotModLine(trimmed);
    if (cleaned.length < 3 || isTradeChrome(cleaned)) continue;
    (list === "avoid" ? avoid : include).push(cleaned);
  }
  return { avoid, include };
}
