import includeModFile from "../data/include-mods.json";

export type IncludeMod = {
  id: string;
  text: string;
};

export type IncludeModFile = {
  source: string;
  patch: string;
  mods: IncludeMod[];
};

export function loadIncludeModFile(): IncludeModFile {
  return includeModFile;
}

export function searchIncludeMods(mods: readonly IncludeMod[], query: string): IncludeMod[] {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) return [...mods];
  return mods.filter((mod) => mod.text.toLowerCase().includes(needle));
}
