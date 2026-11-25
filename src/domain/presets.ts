export function dropDangerousMods(
  currentAvoidIds: readonly string[],
  avoidCatalogIds: readonly string[],
): string[] {
  void currentAvoidIds;
  return [...avoidCatalogIds];
}

export function chaseCovensMods(
  currentIncludeIds: readonly string[],
  includeCatalogIds: readonly string[],
): string[] {
  const next = [...currentIncludeIds];
  for (const id of includeCatalogIds) {
    if (!next.includes(id)) next.push(id);
  }
  return next;
}
