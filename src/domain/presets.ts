export function dropDangerousMods(
  currentAvoidIds: readonly string[],
  avoidCatalogIds: readonly string[],
): string[] {
  void currentAvoidIds;
  return [...avoidCatalogIds];
}

export function chaseRareMapSuffixes(
  currentIncludeIds: readonly string[],
  includeCatalogIds: readonly string[],
): string[] {
  const next = [...currentIncludeIds];
  for (const id of includeCatalogIds) {
    if (!next.includes(id)) next.push(id);
  }
  return next;
}

export function withTwiceCorruptedRare<
  T extends {
    itemRarityClass?: "normal" | "magic" | "rare" | "unique" | "uniquefoil" | "nonunique";
    searchFilters?: { map?: Record<string, { min?: number; max?: number; option?: string; input?: string }>; misc?: Record<string, { min?: number; max?: number; option?: string; input?: string }>; trade?: Record<string, { min?: number; max?: number; option?: string; input?: string }> };
  },
>(group: T): T {
  const searchFilters = { ...(group.searchFilters ?? {}) };
  const misc = { ...(searchFilters.misc ?? {}) };
  misc.twice_corrupted = { option: "true" };
  searchFilters.misc = misc;
  return { ...group, itemRarityClass: "rare", searchFilters };
}
