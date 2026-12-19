import type { SeasonState } from "./types";
import { SEASON_VERSION } from "./types";
import { TEAMS } from "@/data/teams";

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
    return isSeasonState(parsed) ? parsed : null;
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
