import benchOptionsFile from "../data/craft-bench.json" with { type: "json" };
import basesFile from "../data/craft-bases.json" with { type: "json" };
import essencesFile from "../data/craft-essences.json" with { type: "json" };
import fossilsFile from "../data/craft-fossils.json" with { type: "json" };
import modsFile from "../data/craft-mods.json" with { type: "json" };
import type { CatalogBase, CatalogMod } from "./craftPlan";
import type { BenchOption, EssenceDef, FossilDef } from "./craftPaths";

export function loadCraftBases(): CatalogBase[] {
  return basesFile as CatalogBase[];
}

export function loadCraftMods(): CatalogMod[] {
  return modsFile as CatalogMod[];
}

export function loadCraftFossils(): FossilDef[] {
  return fossilsFile as FossilDef[];
}

export function loadCraftEssences(): EssenceDef[] {
  return essencesFile as EssenceDef[];
}

export function loadCraftBenchOptions(): BenchOption[] {
  return benchOptionsFile as BenchOption[];
}
