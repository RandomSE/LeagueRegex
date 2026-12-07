import { isListingStatus, type FilterGroup, type ListingStatus } from "../domain/tradeQuery";

export const GROUPS_STORAGE_KEY = "leagueregex.groups.v1";
export const LEAGUE_STORAGE_KEY = "leagueregex.league.v1";
export const LISTING_STATUS_STORAGE_KEY = "leagueregex.listing-status.v1";

export function loadGroups(): FilterGroup[] {
  const raw = localStorage.getItem(GROUPS_STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as FilterGroup[]) : [];
  } catch {
    return [];
  }
}

export function saveGroups(groups: FilterGroup[]): void {
  localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(groups));
}

export function saveGroup(group: FilterGroup): FilterGroup[] {
  const groups = loadGroups();
  const exists = groups.some((item) => item.id === group.id);
  const next = exists ? groups.map((item) => (item.id === group.id ? group : item)) : [...groups, group];
  saveGroups(next);
  return next;
}

export function deleteGroup(id: string): FilterGroup[] {
  const next = loadGroups().filter((group) => group.id !== id);
  saveGroups(next);
  return next;
}

export function loadLeague(): string | null {
  const value = localStorage.getItem(LEAGUE_STORAGE_KEY);
  return value && value.length > 0 ? value : null;
}

export function saveLeague(league: string): void {
  localStorage.setItem(LEAGUE_STORAGE_KEY, league);
}

export function loadListingStatus(): ListingStatus | null {
  const value = localStorage.getItem(LISTING_STATUS_STORAGE_KEY);
  return value && isListingStatus(value) ? value : null;
}

export function saveListingStatus(status: ListingStatus): void {
  localStorage.setItem(LISTING_STATUS_STORAGE_KEY, status);
}
