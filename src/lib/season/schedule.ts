import type { TeamId } from "@/data/teams";
import { TEAMS } from "@/data/teams";
import { hashSeed, nextRandom } from "./rng";
import type { SeasonFixture } from "./types";

const ALL_TEAM_IDS: TeamId[] = TEAMS.map((t) => t.id);

function teamVenue(id: TeamId): string {
  return TEAMS.find((t) => t.id === id)?.venue ?? "Neutral Venue";
}

function shuffledTeams(seed: number): TeamId[] {
  let state = hashSeed(seed, "schedule-order") >>> 0;
  const arr = [...ALL_TEAM_IDS];
  for (let i = arr.length - 1; i > 0; i--) {
    const [r, next] = nextRandom(state);
    state = next;
    const j = Math.floor(r * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Build the 70-match league phase: 14 rounds of 5 matches, every franchise
 * playing exactly 14 games (5 opponents home & away, 4 opponents once).
 *
 * A circle-method single round robin gives the 9 base rounds. Rounds 1–5 are
 * then replayed in reverse in rounds 10–14, so each team gets 5 double
 * opponents and 4 single opponents — the same 14-match shape as the IPL.
 * Single-leg fixtures are oriented to keep home games close to 7 per team.
 * Venues are the home franchise's stadium. Everything is deterministic per seed.
 */
export function generateLeagueFixtures(seed: number, userTeam?: TeamId): SeasonFixture[] {
  const teams = shuffledTeams(seed);
  // Circle method: fix teams[0], rotate the remaining nine.
  const pairings: Array<Array<[TeamId, TeamId]>> = [];
  let rotating = [...teams];
  for (let r = 0; r < 9; r++) {
    const roundPairs: Array<[TeamId, TeamId]> = [];
    for (let i = 0; i < 5; i++) {
      roundPairs.push([rotating[i], rotating[9 - i]]);
    }
    pairings.push(roundPairs);
    rotating = [rotating[0], rotating[9], ...rotating.slice(1, 9)];
  }

  const doubledRounds = 5; // rounds 0..4 are played home & away
  const oriented: Array<Array<{ home: TeamId; away: TeamId }>> = [];

  // Double-round pairings: first legs oriented pseudo-randomly; the reversed
  // legs are appended later, guaranteeing one home game for each side.
  for (let r = 0; r < doubledRounds; r++) {
    oriented.push(
      pairings[r].map(([a, b], i) => ({
        home: (r + i) % 2 === 0 ? a : b,
        away: (r + i) % 2 === 0 ? b : a,
      }))
    );
  }
  // Single-leg rounds: orient greedily so no team piles up home games.
  const singleHome: Record<string, number> = Object.fromEntries(
    teams.map((t) => [t, 0])
  );
  for (let r = doubledRounds; r < 9; r++) {
    const roundMatches = pairings[r].map(([a, b], i) => {
      let home: TeamId;
      let away: TeamId;
      if (singleHome[a] < singleHome[b]) {
        home = a;
        away = b;
      } else if (singleHome[b] < singleHome[a]) {
        home = b;
        away = a;
      } else {
        const flip = (r + i) % 2 === 0;
        home = flip ? a : b;
        away = flip ? b : a;
      }
      singleHome[home] += 1;
      return { home, away };
    });
    oriented.push(roundMatches);
  }
  // Reversed second legs for the doubled rounds.
  for (let r = 0; r < doubledRounds; r++) {
    oriented.push(
      oriented[r].map(({ home, away }) => ({ home: away, away: home }))
    );
  }

  const fixtures: SeasonFixture[] = [];
  let matchNo = 0;
  for (let r = 0; r < oriented.length; r++) {
    for (const { home, away } of oriented[r]) {
      matchNo += 1;
      const round = r + 1;
      const involvesUser =
        !!userTeam && (home === userTeam || away === userTeam);
      fixtures.push({
        id: `lg-${matchNo}`,
        matchNo,
        round,
        stage: "league",
        label: `Match ${matchNo}`,
        homeTeam: home,
        awayTeam: away,
        venue: teamVenue(home),
        ...(involvesUser ? { userMatchNo: round } : {}),
      });
    }
  }
  return fixtures;
}
