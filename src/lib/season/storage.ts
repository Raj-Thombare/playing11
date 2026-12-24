import type { ImpactPlan, MatchPlayer, MatchState, SeasonState } from "./types";
import { SEASON_VERSION } from "./types";
import { seasonTeams } from "./catalog";
import {
  activeSquad,
  buildSquadImpactPlan,
  defaultSubstituteIds,
  impactPlayerAllowed,
  overseasCount,
  toMatchImpactPlan,
  toMatchPlayers,
} from "./lineup";
import { impactScenarioForTeam } from "./engine";
import { ensureMatchTactics } from "./tactics";

function cleanSavedImpactPlan(
  plan: ImpactPlan | null | undefined,
  xi: MatchPlayer[]
): ImpactPlan | null {
  if (!plan) return null;
  const clean = (p: MatchPlayer | null | undefined) =>
    p &&
    !xi.some((x) => x.id === p.id) &&
    impactPlayerAllowed(xi, p)
      ? p
      : null;
  return { chase: clean(plan.chase), defend: clean(plan.defend) };
}

/**
 * Drop an Impact nominee that the overseas rule no longer allows (old saves
 * could nominate an overseas Impact Player with four overseas in the XI) and
 * fall back to an eligible named substitute when one exists.
 */
function repairImpactNominee(
  xi: MatchPlayer[],
  substitutes: MatchPlayer[] | undefined,
  nominee: MatchPlayer | null | undefined
): MatchPlayer | null {
  if (!nominee) return null;
  const inXI = (p: MatchPlayer) => xi.some((x) => x.id === p.id);
  if (!inXI(nominee) && impactPlayerAllowed(xi, nominee)) return nominee;
  return (
    (substitutes ?? []).find(
      (p) => !inXI(p) && impactPlayerAllowed(xi, p)
    ) ?? null
  );
}

/** One active season save per browser, separate from the auction save keys. */
export const SEASON_KEY = "iplxi:season:v1";

function isSeasonState(value: unknown): value is SeasonState {
  if (!value || typeof value !== "object") return false;
  const teamIds = new Set(seasonTeams().map((team) => team.id as string));
  const s = value as Partial<SeasonState>;
  return (
    s.version === SEASON_VERSION &&
    typeof s.id === "string" &&
    typeof s.userTeam === "string" &&
    teamIds.has(s.userTeam) &&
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
    if (!Array.isArray(parsed.lineup.substituteIds)) {
      parsed.lineup.substituteIds = parsed.lineup.impactId
        ? [parsed.lineup.impactId]
        : [];
    }
    if (!parsed.playerCondition || typeof parsed.playerCondition !== "object") {
      parsed.playerCondition = {};
    }
    const active = parsed.activeMatch as MatchState | null | undefined;
    if (active) {
      ensureMatchTactics(active);
      if (!active.playerCondition) active.playerCondition = { ...parsed.playerCondition };
      const hadUserSubs = Array.isArray(active.userSubstitutes);
      const hadOpponentSubs = Array.isArray(active.opponentSubstitutes);
      const hadOpponentPlan = !!active.opponentImpactPlan;
      if (!hadUserSubs) {
        active.userSubstitutes = active.impactPlayer ? [active.impactPlayer] : [];
      }
      if (!hadOpponentSubs) {
        active.opponentSubstitutes = active.opponentImpactPlayer
          ? [active.opponentImpactPlayer]
          : [];
      }
      if (!Array.isArray(active.userReplacedIds)) active.userReplacedIds = [];
      if (!Array.isArray(active.opponentReplacedIds)) {
        active.opponentReplacedIds = [];
      }
      if (active.pendingImpact === undefined) active.pendingImpact = null;
      const injured = Object.values(parsed.injuries)
        .filter((i) => i.matchesOut > 0)
        .map((i) => i.playerId);
      const userXI =
        active.userTeam === active.homeTeam ? active.homeXI : active.awayXI;
      const opponent =
        active.userTeam === active.homeTeam ? active.awayTeam : active.homeTeam;
      const opponentXI =
        opponent === active.homeTeam ? active.homeXI : active.awayXI;
      if (!active.opponentImpactPlan) {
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
      active.userImpactPlan = cleanSavedImpactPlan(
        active.userImpactPlan,
        userXI
      );
      active.opponentImpactPlan = cleanSavedImpactPlan(
        active.opponentImpactPlan,
        opponentXI
      );
      if (!hadUserSubs) {
        // Saves predating named substitutes only stored a single Impact
        // nomination. Build a legal five-man bench so the new overseas rule
        // does not leave the user without any eligible substitute.
        active.userSubstitutes = toMatchPlayers(
          defaultSubstituteIds(
            activeSquad(active.userTeam, injured),
            userXI.map((p) => p.id),
            overseasCount(userXI),
            active.impactPlayer?.id
          )
            .map((id) =>
              activeSquad(active.userTeam, injured).find((p) => p.id === id)
            )
            .filter((p): p is NonNullable<typeof p> => !!p)
        );
      }
      if (
        !hadOpponentSubs ||
        (!hadOpponentPlan && active.opponentSubstitutes.length === 0)
      ) {
        const scenario = impactScenarioForTeam(active, opponent);
        const preferredId =
          (scenario ? active.opponentImpactPlan?.[scenario]?.id : null) ??
          active.opponentImpactPlan?.chase?.id ??
          active.opponentImpactPlan?.defend?.id;
        active.opponentSubstitutes = toMatchPlayers(
          defaultSubstituteIds(
            activeSquad(opponent, injured),
            opponentXI.map((p) => p.id),
            overseasCount(opponentXI),
            preferredId
          )
            .map((id) =>
              activeSquad(opponent, injured).find((p) => p.id === id)
            )
            .filter((p): p is NonNullable<typeof p> => !!p)
        );
      }
      if (!active.impactUsed) {
        active.impactPlayer = repairImpactNominee(
          userXI,
          active.userSubstitutes,
          active.impactPlayer
        );
      }
      if (!active.opponentImpactUsed) {
        active.opponentImpactPlayer = repairImpactNominee(
          opponentXI,
          active.opponentSubstitutes,
          active.opponentImpactPlayer
        );
      }
    }
    const last = parsed.lastUserMatch as MatchState | null | undefined;
    if (last) {
      ensureMatchTactics(last);
      if (last.opponentImpactPlayer === undefined) last.opponentImpactPlayer = null;
      if (last.opponentImpactUsed === undefined) last.opponentImpactUsed = false;
      if (!Array.isArray(last.userSubstitutes)) {
        last.userSubstitutes = last.impactPlayer ? [last.impactPlayer] : [];
      }
      if (!Array.isArray(last.opponentSubstitutes)) {
        last.opponentSubstitutes = last.opponentImpactPlayer
          ? [last.opponentImpactPlayer]
          : [];
      }
      if (!Array.isArray(last.userReplacedIds)) last.userReplacedIds = [];
      if (!Array.isArray(last.opponentReplacedIds)) last.opponentReplacedIds = [];
      if (last.pendingImpact === undefined) last.pendingImpact = null;
      const lastUserXI =
        last.userTeam === last.homeTeam ? last.homeXI : last.awayXI;
      const lastOpponent =
        last.userTeam === last.homeTeam ? last.awayTeam : last.homeTeam;
      const lastOpponentXI =
        lastOpponent === last.homeTeam ? last.homeXI : last.awayXI;
      if (!last.impactUsed) {
        last.impactPlayer = repairImpactNominee(
          lastUserXI,
          last.userSubstitutes,
          last.impactPlayer
        );
      }
      if (!last.opponentImpactUsed) {
        last.opponentImpactPlayer = repairImpactNominee(
          lastOpponentXI,
          last.opponentSubstitutes,
          last.opponentImpactPlayer
        );
      }
      last.userImpactPlan = cleanSavedImpactPlan(last.userImpactPlan, lastUserXI);
      last.opponentImpactPlan = cleanSavedImpactPlan(
        last.opponentImpactPlan,
        lastOpponentXI
      );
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
