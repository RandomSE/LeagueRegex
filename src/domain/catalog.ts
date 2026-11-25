import explicitMods from "../data/explicit-mods.json";
import filters from "../data/filters.json";
import leagues from "../data/leagues.json";

export type ExplicitMod = { id: string; text: string };

export type MapFloorFilter = { id: string; text: string };

export type Catalog = {
  leagueIds: string[];
  mapFloorFilters: MapFloorFilter[];
  explicitMods: ExplicitMod[];
};

const PERMANENT_LEAGUE_IDS = new Set(["Standard", "Hardcore", "Ruthless", "Hardcore Ruthless"]);

type FilterDefinition = {
  id: string;
  text?: string;
  min?: unknown;
  max?: unknown;
  minMax?: boolean;
};

function isMinMaxFilter(filter: FilterDefinition): boolean {
  return filter.minMax === true || "min" in filter || "max" in filter;
}

export function loadCatalog(): Catalog {
  const mapGroup = filters.find((group) => group.id === "map_filters");
  const mapFloorFilters = (mapGroup?.filters ?? [])
    .filter((filter) => isMinMaxFilter(filter))
    .map((filter) => ({ id: filter.id, text: filter.text }));
  return {
    leagueIds: leagues.map((league) => league.id),
    mapFloorFilters,
    explicitMods,
  };
}

export function defaultLeagueId(leagueIds: string[]): string {
  return leagueIds.find((id) => !PERMANENT_LEAGUE_IDS.has(id)) ?? leagueIds[0] ?? "";
}

export function searchExplicitMods(mods: readonly ExplicitMod[], query: string): ExplicitMod[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return [];
  return mods.filter((mod) => mod.text.toLowerCase().includes(needle));
}
