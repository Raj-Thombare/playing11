import type { Player, Role, Team, TeamId } from "@/data/teams";
import { PURSE } from "@/data/teams";
import type { RoleCounts, TeamSeed } from "./types";

/** The squad a franchise held going into the 16 Dec 2026 auction:
 *  contracted players, including injured players (their contracts count).
 *  Players signed at the completed auction (status "auction") are excluded
 *  so the auction room can replay the sale from the retention-deadline state. */
export function retainedSquad(players: Player[], teamId: TeamId): Player[] {
  return players.filter(
    (p) =>
      p.team === teamId &&
      !p.retired &&
      p.status !== "released" &&
      p.status !== "auction-list" &&
      p.status !== "auction"
  );
}

export function roleCounts(players: Player[]): RoleCounts {
  const counts: RoleCounts = { BAT: 0, WK: 0, AR: 0, PACE: 0, SPIN: 0 };
  for (const p of players) counts[p.role] += 1;
  return counts;
}

/** Payroll before the 16 Dec 2026 auction: the final payroll minus the winning
 *  bids of players signed at that auction. */
export function preAuctionPayroll(team: Team, players: Player[]): number {
  const auctionSpend = players
    .filter((p) => p.team === team.id && p.status === "auction")
    .reduce((sum, p) => sum + p.price, 0);
  return Math.round((team.payroll - auctionSpend) * 100) / 100;
}

/** Team counters rewound to the retention deadline (before the completed auction). */
export function preAuctionTeam(team: Team, players: Player[]): Team {
  const squad = retainedSquad(players, team.id);
  return {
    ...team,
    payroll: preAuctionPayroll(team, players),
    rosterSize: squad.length,
    overseasCount: squad.filter((p) => p.overseas).length,
  };
}

/** Seed the auction engine with each franchise's retention-deadline purse and
 *  squad. Purse is converted to integer lakhs. */
export function buildTeamSeeds(teams: Team[], players: Player[]): TeamSeed[] {
  return teams.map((team) => {
    const squad = retainedSquad(players, team.id);
    return {
      id: team.id,
      purse: Math.round((PURSE - preAuctionPayroll(team, players)) * 100),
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
