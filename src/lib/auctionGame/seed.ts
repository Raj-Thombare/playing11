import type { Player, Role, Team, TeamId } from "@/data/teams";
import { PURSE } from "@/data/teams";
import type { RoleCounts, TeamSeed } from "./types";

/** The squad a franchise actually holds after the retention deadline:
 *  contracted players, including injured players (their contracts count). */
export function retainedSquad(players: Player[], teamId: TeamId): Player[] {
  return players.filter(
    (p) =>
      p.team === teamId &&
      !p.retired &&
      p.status !== "released" &&
      p.status !== "auction-list"
  );
}

export function roleCounts(players: Player[]): RoleCounts {
  const counts: RoleCounts = { BAT: 0, WK: 0, AR: 0, PACE: 0, SPIN: 0 };
  for (const p of players) counts[p.role] += 1;
  return counts;
}

/** Seed the auction engine with the same purse and retained squad the rest of
 *  the app shows. Purse is converted to integer lakhs. */
export function buildTeamSeeds(teams: Team[], players: Player[]): TeamSeed[] {
  return teams.map((team) => {
    const squad = retainedSquad(players, team.id);
    return {
      id: team.id,
      purse: Math.round((PURSE - team.payroll) * 100),
      squadSize: squad.length,
      overseas: squad.filter((p) => p.overseas).length,
      roles: roleCounts(squad),
    };
  });
}

export function roleLabelShort(role: Role): string {
  return role === "BAT"
    ? "BAT"
    : role === "WK"
      ? "WK"
      : role === "AR"
        ? "AR"
        : role === "PACE"
          ? "PACE"
          : "SPIN";
}
