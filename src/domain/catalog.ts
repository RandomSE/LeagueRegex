import explicitMods from "../data/explicit-mods.json";
import filters from "../data/filters.json";
import { defaultLeagueId, loadLeagueIds } from "./leagueList";

export { defaultLeagueId };

export type ExplicitMod = { id: string; text: string };

export type MapFloorFilter = { id: string; text: string };

export type Catalog = {
  leagueIds: string[];
  mapFloorFilters: MapFloorFilter[];
  explicitMods: ExplicitMod[];
};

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
    leagueIds: loadLeagueIds(),
    mapFloorFilters,
    explicitMods,
  };
}

export function searchExplicitMods(mods: readonly ExplicitMod[], query: string): ExplicitMod[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return [];
  return mods.filter((mod) => mod.text.toLowerCase().includes(needle));
}
