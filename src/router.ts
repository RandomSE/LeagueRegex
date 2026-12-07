export type RouteId = "home" | "map" | "loadout" | "craft";

export function routeFromHash(hash: string): RouteId {
  if (hash.includes("#g=")) return "map";
  if (hash === "#/map") return "map";
  if (hash === "#/loadout") return "loadout";
  if (hash === "#/craft") return "craft";
  return "home";
}
