import type { MatchState, SeasonState } from "./types";
import { SEASON_VERSION } from "./types";
import { TEAMS } from "@/data/teams";
import {
  activeSquad,
  buildSquadImpactPlan,
  overseasCount,
  toMatchImpactPlan,
} from "./lineup";
import { impactScenarioForTeam } from "./engine";

/** One active season save per browser, separate from the auction save keys. */
export const SEASON_KEY = "iplxi:season:v1";

const TEAM_IDS = new Set(TEAMS.map((t) => t.id as string));

function isSeasonState(value: unknown): value is SeasonState {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<SeasonState>;
  return (
    s.version === SEASON_VERSION &&
    typeof s.id === "string" &&
    typeof s.userTeam === "string" &&
    TEAM_IDS.has(s.userTeam) &&
    typeof s.seed === "number" &&
    Array.isArray(s.fixtures) &&
    s.fixtures.length >= 70 &&
    !!s.results &&
    typeof s.results === "object" &&
    !!s.lineup &&
    Array.isArray(s.lineup.order) &&
    (s.phase === "league" || s.phase === "playoffs" || s.phase === "complete") &&
    !!s.stats &&
    typeof s.stats === "object" &&
    !!s.injuries &&
    typeof s.injuries === "object" &&
    Array.isArray(s.news)
  );
}

export function readSeason(): SeasonState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SEASON_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isSeasonState(parsed)) return null;
    // Saves created before opponent Impact Players existed lack these fields.
    // Active matches get toss-dependent CPU Impact nominations from the bench.
    const active = parsed.activeMatch as MatchState | null | undefined;
    if (active) {
      const opponent =
        active.userTeam === active.homeTeam ? active.awayTeam : active.homeTeam;
      const opponentXI =
        opponent === active.homeTeam ? active.homeXI : active.awayXI;
      if (!active.opponentImpactPlan) {
        const injured = Object.values(parsed.injuries)
          .filter((i) => i.matchesOut > 0)
          .map((i) => i.playerId);
        const plan = toMatchImpactPlan(
          buildSquadImpactPlan(
            activeSquad(opponent, injured),
            opponentXI.map((p) => p.id),
            overseasCount(opponentXI)
          )
        );
        active.opponentImpactPlan = plan;
        if (active.opponentImpactPlayer === undefined) {
          const scenario = impactScenarioForTeam(active, opponent);
          active.opponentImpactPlayer = scenario
            ? plan[scenario]
            : plan.chase ?? plan.defend;
        }
      } else if (active.opponentImpactPlayer === undefined) {
        const scenario = impactScenarioForTeam(active, opponent);
        active.opponentImpactPlayer = scenario
          ? active.opponentImpactPlan[scenario]
          : active.opponentImpactPlan.chase ??
            active.opponentImpactPlan.defend;
      }
      if (active.opponentImpactUsed === undefined) {
        active.opponentImpactUsed = false;
      }
    }
    const last = parsed.lastUserMatch as MatchState | null | undefined;
    if (last) {
      if (last.opponentImpactPlayer === undefined) last.opponentImpactPlayer = null;
      if (last.opponentImpactUsed === undefined) last.opponentImpactUsed = false;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function writeSeason(state: SeasonState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SEASON_KEY, JSON.stringify(state));
  } catch {
    /* private mode / storage full — the current session still works */
  }
}

export function clearSeason(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SEASON_KEY);
  } catch {
    /* ignore */
  }
}

/** Short human summary used by the season franchise picker. */
export function seasonProgress(state: SeasonState, championName?: string): string {
  const played = state.fixtures.filter(
    (f) => f.stage === "league" && !!state.results[f.id]
  ).length;
  if (state.phase === "complete") {
    return championName
      ? `Season complete · ${championName} champions`
      : "Season complete";
  }
  if (state.phase === "playoffs") return `Playoffs · ${played}/70 league matches played`;
  return `League stage · ${played}/70 matches played`;
}
