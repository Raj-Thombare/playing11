import "server-only";
import { getPlayerRatings, getPlayers, getTeams } from "@/lib/db";
import type { SeasonCatalog } from "./catalog";

/** Manager Mode roster, franchises and ratings — database only. */
export async function loadSeasonCatalog(): Promise<SeasonCatalog> {
  const [teams, players, ratings] = await Promise.all([
    getTeams(),
    getPlayers(),
    getPlayerRatings(),
  ]);
  if (!teams.length || !players.length) {
    throw new Error("Manager Mode teams and players are missing from the database.");
  }
  const missing = players.filter((player) => !ratings[player.id]);
  if (missing.length) {
    throw new Error(
      `Manager Mode ratings are missing from the database for ${missing.length} players.`
    );
  }
  return { teams, players, ratings };
}
