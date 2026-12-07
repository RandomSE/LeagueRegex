import leagues from "../data/leagues.json";

const PERMANENT_LEAGUE_IDS = new Set(["Standard", "Hardcore", "Ruthless", "Hardcore Ruthless"]);

export function loadLeagueIds(): string[] {
  return leagues.map((league) => league.id);
}

export function defaultLeagueId(leagueIds: readonly string[]): string {
  return leagueIds.find((id) => !PERMANENT_LEAGUE_IDS.has(id)) ?? leagueIds[0] ?? "";
}
