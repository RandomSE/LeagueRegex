import avoidModFile from "../data/avoid-mods.json" with { type: "json" };
import type { ExplicitMod } from "./catalog";

/** poe.re paints mods below this score white, so they are not avoid mods. */
export const AVOID_SCARY_MIN = 100;

export type PoeMapToken = {
  id: number;
  rawText: string;
  options?: { scary?: number };
};

export type AvoidMod = {
  id: string;
  text: string;
  scary: number;
};

export type AvoidModFile = {
  source: string;
  patch: string;
  mods: AvoidMod[];
};

export function loadAvoidModFile(): AvoidModFile {
  return avoidModFile;
}

export function selectAvoidMods(
  tokens: readonly PoeMapToken[],
  tradeIds: Readonly<Record<string, string>>,
  catalog: readonly ExplicitMod[],
): AvoidMod[] {
  const textById = new Map<string, string>();
  for (const mod of catalog) {
    if (!textById.has(mod.id)) textById.set(mod.id, mod.text);
  }
  const byId = new Map<string, AvoidMod>();
  for (const token of tokens) {
    const scary = token.options?.scary;
    if (typeof scary !== "number" || scary < AVOID_SCARY_MIN) continue;
    const id = tradeIds[String(token.id)];
    const text = id === undefined ? undefined : textById.get(id);
    if (id === undefined || text === undefined) continue;
    const current = byId.get(id);
    if (current === undefined || scary > current.scary) byId.set(id, { id, text, scary });
    rememberElementalThorns(token.rawText, scary, catalog, byId);
  }
  return [...byId.values()].sort((left, right) => right.scary - left.scary || left.text.localeCompare(right.text));
}

// poe.re packs the nightmare thorns line as physical and elemental in one token, and only
// the physical stat id is attached. The elemental line is still a map mod to avoid.
function rememberElementalThorns(
  rawText: string,
  scary: number,
  catalog: readonly ExplicitMod[],
  byId: Map<string, AvoidMod>,
): void {
  if (!rawText.toLowerCase().includes("elemental thorns")) return;
  const companion = catalog.find((mod) => mod.text.toLowerCase().includes("elemental thorns"));
  if (!companion) return;
  const current = byId.get(companion.id);
  if (current !== undefined && current.scary >= scary) return;
  byId.set(companion.id, { id: companion.id, text: companion.text, scary });
}

export function tradeIdsForPoeToken(
  rawText: string,
  tradeId: string | undefined,
  catalog: readonly ExplicitMod[],
): string[] {
  const ids: string[] = [];
  if (tradeId !== undefined && catalog.some((mod) => mod.id === tradeId)) ids.push(tradeId);
  if (!rawText.toLowerCase().includes("elemental thorns")) return ids;
  const companion = catalog.find((mod) => mod.text.toLowerCase().includes("elemental thorns"));
  if (companion && !ids.includes(companion.id)) ids.push(companion.id);
  return ids;
}

export function searchAvoidMods(mods: readonly AvoidMod[], query: string): AvoidMod[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return [...mods];
  return mods.filter((mod) => mod.text.toLowerCase().includes(needle));
}
