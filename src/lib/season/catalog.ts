import type { Player, Team, TeamId } from "@/data/teams";
import type { PlayerRatingProfile } from "@/lib/ratings/types";

/** Teams, squads and ratings loaded from the database for Manager Mode. */
export interface SeasonCatalog {
  teams: Team[];
  players: Player[];
  ratings: Record<string, PlayerRatingProfile>;
}

let teams: Team[] = [];
let players: Player[] = [];
let ratings: Record<string, PlayerRatingProfile> = {};
let teamById = new Map<TeamId, Team>();
let playerById = new Map<string, Player>();
let ready = false;

export function hydrateSeasonCatalog(next: SeasonCatalog): void {
  teams = next.teams;
  players = next.players;
  ratings = next.ratings;
  teamById = new Map(next.teams.map((team) => [team.id, team]));
  playerById = new Map(next.players.map((player) => [player.id, player]));
  ready = true;
}

function requireReady(): void {
  if (!ready) {
    throw new Error(
      "Manager Mode data is not loaded. Teams, players and ratings must be read from the database first."
    );
  }
}

export function seasonTeams(): Team[] {
  requireReady();
  return teams;
}

export function seasonTeam(id: TeamId): Team | undefined {
  requireReady();
  return teamById.get(id);
}

export function seasonPlayers(): Player[] {
  requireReady();
  return players;
}

export function seasonPlayer(id: string): Player | undefined {
  requireReady();
  return playerById.get(id);
}

export function seasonRating(id: string): PlayerRatingProfile | undefined {
  requireReady();
  return ratings[id];
}

export function seasonCatalogReady(): boolean {
  return ready;
}
