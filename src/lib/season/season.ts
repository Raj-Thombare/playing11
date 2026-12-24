import type { Player, Role, TeamId } from "@/data/teams";
import { seasonPlayer, seasonTeam, seasonTeams } from "./catalog";
import { fmtOvers, playerRating, toMatchPlayer } from "./ratings";
import {
  activeSquad,
  buildSquadImpactPlan,
  defaultSubstituteIds,
  defaultUserLineup,
  impactPlayerFitsXI,
  pickCpuXI,
  resolveUserLineup,
  toMatchImpactPlan,
  toMatchPlayers,
} from "./lineup";
import {
  createMatch,
  fastForwardInnings,
  fastSimMatch,
  type CreateMatchOptions,
} from "./engine";
import { hashSeed, nextRandom } from "./rng";
import { blankCondition, nextCondition } from "./tactics";
import { generateLeagueFixtures } from "./schedule";
import {
  LEAGUE_MATCHES,
  LEAGUE_ROUNDS,
  SEASON_VERSION,
  type InjuryRecord,
  type ImpactPlan,
  type InningsSummaryRecord,
  type LeaderRow,
  type LeagueStage,
  type MatchPlayer,
  type MatchResultRecord,
  type MatchState,
  type NewsItem,
  type PlayoffStage,
  type PlayerCondition,
  type PlayerSeasonStats,
  type SeasonFixture,
  type SeasonState,
  type TableRow,
  type UserLineup,
} from "./types";

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function teamName(id: TeamId): string {
  return seasonTeam(id)?.name ?? id;
}
function teamShort(id: TeamId): string {
  return seasonTeam(id)?.short ?? id;
}
function teamVenue(id: TeamId): string {
  return seasonTeam(id)?.venue ?? "Neutral Venue";
}
function otherTeam(a: TeamId, b: TeamId, team: TeamId): TeamId {
  return team === a ? b : a;
}

export function isPlayoffStage(stage: LeagueStage): stage is PlayoffStage {
  return stage !== "league";
}

export function getTeam(id: TeamId) {
  return seasonTeam(id);
}

/* ------------------------------------------------------------------ */
/* season creation                                                     */
/* ------------------------------------------------------------------ */

export function createSeason(
  userTeam: TeamId,
  opts?: { seed?: number; now?: number }
): SeasonState {
  const now = opts?.now ?? Date.now();
  const seed =
    (opts?.seed ?? Math.floor(Math.random() * 0xffffffff)) >>> 0;
  const fixtures = generateLeagueFixtures(seed, userTeam);
  const firstUser = fixtures
    .filter((f) => f.homeTeam === userTeam || f.awayTeam === userTeam)
    .sort((a, b) => a.matchNo - b.matchNo)[0];
  const lineup = defaultUserLineup(userTeam, [], firstUser?.venue);
  const state: SeasonState = {
    version: SEASON_VERSION,
    id: `season-${seed.toString(36)}-${now.toString(36)}`,
    seed,
    userTeam,
    createdAt: now,
    updatedAt: now,
    fixtures,
    results: {},
    stats: {},
    injuries: {},
    playerCondition: {},
    lineup,
    activeMatch: null,
    news: [],
    phase: "league",
  };
  pushNews(state, {
    kind: "season",
    teamId: userTeam,
    text: `IPL 2027 Manager Mode: you are in charge of ${teamName(userTeam)}. 14 league matches, then the playoffs. Good luck!`,
    at: now,
  });
  return state;
}

function pushNews(
  state: SeasonState,
  item: Omit<NewsItem, "id" | "at"> & { at?: number }
): void {
  const id = state.news.reduce((n, x) => Math.max(n, x.id), 0) + 1;
  state.news.push({
    id,
    kind: item.kind,
    text: item.text,
    teamId: item.teamId,
    at: item.at ?? Date.now(),
    fixtureId: item.fixtureId,
    playerId: item.playerId,
  });
  if (state.news.length > 180) state.news.splice(0, state.news.length - 180);
}

/* ------------------------------------------------------------------ */
/* fixtures, injuries & queries                                        */
/* ------------------------------------------------------------------ */

export function injuredPlayerIds(state: SeasonState): string[] {
  return Object.values(state.injuries)
    .filter((i) => i.matchesOut > 0)
    .map((i) => i.playerId);
}

export function injuredIdsForTeam(state: SeasonState, teamId: TeamId): string[] {
  return Object.values(state.injuries)
    .filter((i) => i.matchesOut > 0 && i.teamId === teamId)
    .map((i) => i.playerId);
}

export function teamInjuries(state: SeasonState, teamId: TeamId): InjuryRecord[] {
  return Object.values(state.injuries)
    .filter((i) => i.teamId === teamId && i.matchesOut > 0)
    .sort((a, b) => b.matchesOut - a.matchesOut || a.playerName.localeCompare(b.playerName));
}

export function leagueFixtures(state: SeasonState): SeasonFixture[] {
  return state.fixtures.filter((f) => f.stage === "league");
}

export function playoffFixtures(state: SeasonState): SeasonFixture[] {
  return state.fixtures.filter((f) => isPlayoffStage(f.stage));
}

export function userFixtures(state: SeasonState): SeasonFixture[] {
  return state.fixtures
    .filter(
      (f) => f.homeTeam === state.userTeam || f.awayTeam === state.userTeam
    )
    .sort((a, b) => a.matchNo - b.matchNo);
}

export function nextUserFixture(state: SeasonState): SeasonFixture | null {
  return (
    state.fixtures.find(
      (f) =>
        !state.results[f.id] &&
        (f.homeTeam === state.userTeam || f.awayTeam === state.userTeam)
    ) ?? null
  );
}

export function leagueMatchesPlayed(state: SeasonState): number {
  return leagueFixtures(state).filter((f) => !!state.results[f.id]).length;
}

export function userLeagueMatchesPlayed(state: SeasonState): number {
  return userFixtures(state).filter(
    (f) => f.stage === "league" && !!state.results[f.id]
  ).length;
}

export function allLeagueComplete(state: SeasonState): boolean {
  const fixtures = leagueFixtures(state);
  return fixtures.length >= LEAGUE_MATCHES && fixtures.every((f) => !!state.results[f.id]);
}

export function currentLeagueRound(state: SeasonState): number {
  for (let r = 1; r <= LEAGUE_ROUNDS; r++) {
    const fixtures = leagueFixtures(state).filter((f) => f.round === r);
    if (fixtures.some((f) => !state.results[f.id])) return r;
  }
  return LEAGUE_ROUNDS;
}

export function roundFixtures(state: SeasonState, round: number): SeasonFixture[] {
  return leagueFixtures(state)
    .filter((f) => f.round === round)
    .sort((a, b) => a.matchNo - b.matchNo);
}

export function getPlayoffFixture(
  state: SeasonState,
  stage: PlayoffStage
): SeasonFixture | undefined {
  return state.fixtures.find((f) => f.stage === stage);
}

/* ------------------------------------------------------------------ */
/* standings                                                           */
/* ------------------------------------------------------------------ */

interface RowAccum {
  teamId: TeamId;
  played: number;
  won: number;
  lost: number;
  points: number;
  runsFor: number;
  runsAgainst: number;
  ballsFor: number;
  ballsAgainst: number;
  oversForBalls: number;
  oversAgainstBalls: number;
  form: ("W" | "L")[];
}

export function computeTable(state: SeasonState): TableRow[] {
  const acc = new Map<TeamId, RowAccum>();
  for (const t of seasonTeams()) {
    acc.set(t.id, {
      teamId: t.id,
      played: 0,
      won: 0,
      lost: 0,
      points: 0,
      runsFor: 0,
      runsAgainst: 0,
      ballsFor: 0,
      ballsAgainst: 0,
      oversForBalls: 0,
      oversAgainstBalls: 0,
      form: [],
    });
  }
  const league = leagueFixtures(state).sort((a, b) => a.matchNo - b.matchNo);
  for (const f of league) {
    const rec = state.results[f.id];
    if (!rec) continue;
    for (const team of [f.homeTeam, f.awayTeam]) {
      const row = acc.get(team);
      if (!row) continue;
      const own = rec.innings.find((i) => i.team === team);
      const opp = rec.innings.find((i) => i.team !== team);
      if (!own || !opp) continue;
      row.played += 1;
      if (rec.winner === team) {
        row.won += 1;
        row.points += 2;
        row.form.push("W");
      } else {
        row.lost += 1;
        row.form.push("L");
      }
      row.runsFor += own.runs;
      row.runsAgainst += opp.runs;
      row.ballsFor += own.balls;
      row.ballsAgainst += opp.balls;
      // NRR: a side bowled out is deemed to have faced its full 20-over quota.
      row.oversForBalls += own.wickets >= 10 ? 120 : own.balls;
      row.oversAgainstBalls += opp.wickets >= 10 ? 120 : opp.balls;
    }
  }

  const order = new Map(seasonTeams().map((t, i) => [t.id, i]));
  const rows: TableRow[] = [...acc.values()].map((r) => {
    const oversFor = r.oversForBalls / 6;
    const oversAgainst = r.oversAgainstBalls / 6;
    const nrr =
      r.played === 0 || oversFor === 0 || oversAgainst === 0
        ? 0
        : r.runsFor / oversFor - r.runsAgainst / oversAgainst;
    return {
      teamId: r.teamId,
      position: 0,
      played: r.played,
      won: r.won,
      lost: r.lost,
      points: r.points,
      nrr,
      runsFor: r.runsFor,
      runsAgainst: r.runsAgainst,
      ballsFor: r.ballsFor,
      ballsAgainst: r.ballsAgainst,
      form: r.form.slice(-5),
    };
  });

  rows.sort(
    (a, b) =>
      b.points - a.points ||
      b.nrr - a.nrr ||
      b.won - a.won ||
      b.runsFor - a.runsFor ||
      (order.get(a.teamId) ?? 0) - (order.get(b.teamId) ?? 0)
  );
  rows.forEach((r, i) => (r.position = i + 1));
  return rows;
}

export function userTableRow(state: SeasonState): TableRow {
  return computeTable(state).find((r) => r.teamId === state.userTeam)!;
}

function archiveUserMatch(match: MatchState): MatchState {
  const copy = clone(match);
  copy.commentary = [];
  return copy;
}

export function archivedUserMatch(
  state: SeasonState,
  fixtureId: string
): MatchState | null {
  if (state.lastUserMatch?.fixtureId === fixtureId) return state.lastUserMatch;
  return state.userMatchArchive?.[fixtureId] ?? null;
}

export interface QualificationOutlook {
  phase: SeasonState["phase"];
  position: number;
  points: number;
  played: number;
  remaining: number;
  inTop4: boolean;
  locked: boolean;
  eliminated: boolean;
  winsNeeded: number | null;
  headline: string;
  detail: string;
  playoffPath: string | null;
}

/** League qualification picture for the user's franchise. */
export function qualificationOutlook(state: SeasonState): QualificationOutlook {
  const table = computeTable(state);
  const user = table.find((r) => r.teamId === state.userTeam) ?? table[0];
  const remaining = Math.max(0, 14 - user.played);
  const fourth = table[3];
  const fifth = table[4];
  const inTop4 = user.position <= 4;
  const maxPts = user.points + remaining * 2;

  if (state.phase !== "league") {
    const next = nextUserFixture(state);
    const playoffPath = next
      ? next.stage === "final"
        ? "You are in the IPL 2027 Final."
        : `Next up: ${next.label}.`
      : state.champion === state.userTeam
        ? "You won the IPL 2027 title."
        : state.userEliminated
          ? "Your playoff run is over."
          : "Playoffs are underway.";
    return {
      phase: state.phase,
      position: user.position,
      points: user.points,
      played: user.played,
      remaining: 0,
      inTop4: true,
      locked: true,
      eliminated: !!state.userEliminated && state.champion !== state.userTeam,
      winsNeeded: null,
      headline:
        state.phase === "complete"
          ? state.champion === state.userTeam
            ? "Champions"
            : "Season complete"
          : "Playoffs",
      detail: playoffPath,
      playoffPath,
    };
  }

  if (user.played === 0) {
    return {
      phase: "league",
      position: user.position,
      points: 0,
      played: 0,
      remaining: 14,
      inTop4: false,
      locked: false,
      eliminated: false,
      winsNeeded: null,
      headline: "14 league matches to play",
      detail: "Win matches and protect net run rate. The top four qualify for the playoffs.",
      playoffPath: null,
    };
  }

  const fifthMax = fifth ? fifth.points + Math.max(0, 14 - fifth.played) * 2 : 0;
  const locked = inTop4 && !!fifth && user.points > fifthMax;
  const fourthFloor = fourth?.points ?? 0;
  const pointsGap = Math.max(0, fourthFloor - user.points);
  const winsNeeded = inTop4
    ? 0
    : Math.min(remaining, Math.ceil((pointsGap + (user.nrr <= (fourth?.nrr ?? 0) ? 1 : 0)) / 2) || (pointsGap === 0 ? 1 : 0));
  const eliminated = !inTop4 && maxPts < fourthFloor;

  let headline: string;
  let detail: string;
  if (locked) {
    headline = "Qualified — cannot be caught";
    detail = `${teamShort(state.userTeam)} have ${user.points} pts with ${remaining} left. Fifth place can reach at most ${fifthMax}.`;
  } else if (eliminated) {
    headline = "Cannot reach the top four";
    detail = `Even ${remaining} wins would leave you on ${maxPts} pts, short of ${teamShort(fourth.teamId)} on ${fourthFloor}.`;
  } else if (inTop4) {
    headline = `Currently ${user.position}${user.position === 1 ? "st" : user.position === 2 ? "nd" : user.position === 3 ? "rd" : "th"} — in the top four`;
    detail = `${remaining} league match${remaining === 1 ? "" : "es"} left. Stay ahead of ${fifth ? teamName(fifth.teamId) : "fifth place"} and watch net run rate.`;
  } else if (winsNeeded != null && winsNeeded > remaining) {
    headline = "Need help from other results";
    detail = `You need more than ${remaining} wins to catch ${teamName(fourth.teamId)} on current points. Other results can still open a door.`;
  } else {
    headline = `Need ${winsNeeded} win${winsNeeded === 1 ? "" : "s"} from ${remaining}`;
    detail = `That would take you to at least ${user.points + (winsNeeded ?? 0) * 2} pts, around ${teamName(fourth.teamId)} on ${fourthFloor}. Net run rate still decides ties.`;
  }

  return {
    phase: "league",
    position: user.position,
    points: user.points,
    played: user.played,
    remaining,
    inTop4,
    locked,
    eliminated,
    winsNeeded: inTop4 ? 0 : winsNeeded,
    headline,
    detail,
    playoffPath: inTop4
      ? user.position <= 2
        ? "Top two go into Qualifier 1."
        : "Third and fourth play the Eliminator."
      : "Finish in the top four to reach the playoffs.",
  };
}

export interface SeasonRecap {
  keyWins: Array<{
    fixtureId: string;
    label: string;
    opponent: TeamId;
    summary: string;
    marginText: string;
  }>;
  injuries: InjuryRecord[];
  orangeRace: LeaderRow[];
  purpleRace: LeaderRow[];
  userTopScorer: LeaderRow | null;
  userTopWickets: LeaderRow | null;
}

export function seasonRecap(state: SeasonState): SeasonRecap {
  const user = state.userTeam;
  const keyWins = userFixtures(state)
    .map((fixture) => {
      const rec = state.results[fixture.id];
      if (!rec || rec.winner !== user) return null;
      const opponent = fixture.homeTeam === user ? fixture.awayTeam : fixture.homeTeam;
      return {
        fixtureId: fixture.id,
        label:
          fixture.stage === "league"
            ? `Matchday ${fixture.userMatchNo ?? "—"}`
            : fixture.label,
        opponent,
        summary: rec.summary,
        marginText: rec.marginText,
        stage: fixture.stage,
      };
    })
    .filter((row): row is NonNullable<typeof row> => !!row)
    .sort((a, b) => {
      const rank = (stage: string) =>
        stage === "final" ? 0 : stage === "league" ? 2 : 1;
      return rank(a.stage) - rank(b.stage);
    })
    .slice(0, 5)
    .map(({ stage: _stage, ...row }) => row);

  const injuries = Object.values(state.injuries).filter((i) => i.teamId === user);
  const orangeRace = leadersFor(state, "runs").slice(0, 3);
  const purpleRace = leadersFor(state, "wickets").slice(0, 3);
  const userTopScorer =
    leadersFor(state, "runs").find((r) => r.teamId === user) ?? null;
  const userTopWickets =
    leadersFor(state, "wickets").find((r) => r.teamId === user) ?? null;

  return {
    keyWins,
    injuries,
    orangeRace,
    purpleRace,
    userTopScorer,
    userTopWickets,
  };
}

/* ------------------------------------------------------------------ */
/* player stats                                                        */
/* ------------------------------------------------------------------ */

function blankStats(
  playerId: string,
  name: string,
  teamId: TeamId,
  role: Role,
  rating: number
): PlayerSeasonStats {
  return {
    playerId,
    name,
    teamId,
    role,
    rating,
    matches: 0,
    innings: 0,
    runs: 0,
    ballsFaced: 0,
    fours: 0,
    sixes: 0,
    highest: 0,
    fifties: 0,
    hundreds: 0,
    notOuts: 0,
    wickets: 0,
    ballsBowled: 0,
    runsConceded: 0,
    bestWickets: 0,
    bestRuns: 0,
    mvp: 0,
  };
}

function ensureStat(
  state: SeasonState,
  playerId: string,
  name: string,
  teamId: TeamId,
  role: Role,
  rating: number
): PlayerSeasonStats {
  let s = state.stats[playerId];
  if (!s) {
    s = blankStats(playerId, name, teamId, role, rating);
    state.stats[playerId] = s;
  }
  return s;
}

function recordMatchStats(state: SeasonState, match: MatchState): void {
  interface Meta {
    name: string;
    teamId: TeamId;
    role: Role;
    rating: number;
  }
  const meta = new Map<string, Meta>();
  for (const p of match.homeXI) {
    meta.set(p.id, { name: p.name, teamId: match.homeTeam, role: p.role, rating: p.rating });
  }
  for (const p of match.awayXI) {
    meta.set(p.id, { name: p.name, teamId: match.awayTeam, role: p.role, rating: p.rating });
  }
  const appeared = new Set<string>();
  for (const p of match.homeXI) appeared.add(p.id);
  for (const p of match.awayXI) appeared.add(p.id);

  for (const inn of match.innings) {
    for (const b of inn.batters) {
      if (!meta.has(b.playerId)) {
        meta.set(b.playerId, {
          name: b.name,
          teamId: inn.battingTeam,
          role: b.role,
          rating: b.rating,
        });
      }
      if (b.batted) appeared.add(b.playerId);
    }
    for (const bw of inn.bowlers) {
      if (!meta.has(bw.playerId)) {
        meta.set(bw.playerId, {
          name: bw.name,
          teamId: inn.bowlingTeam,
          role: bw.role,
          rating: bw.rating,
        });
      }
      if (bw.balls > 0 || bw.wides > 0 || bw.noBalls > 0) appeared.add(bw.playerId);
    }
  }

  for (const id of appeared) {
    const m = meta.get(id);
    if (!m) continue;
    const st = ensureStat(state, id, m.name, m.teamId, m.role, m.rating);
    st.matches += 1;
  }

  for (const inn of match.innings) {
    for (const b of inn.batters) {
      if (!b.batted) continue;
      const m = meta.get(b.playerId);
      if (!m) continue;
      const st = ensureStat(state, b.playerId, m.name, m.teamId, m.role, m.rating);
      st.innings += 1;
      st.runs += b.runs;
      st.ballsFaced += b.balls;
      st.fours += b.fours;
      st.sixes += b.sixes;
      if (b.runs > st.highest) st.highest = b.runs;
      if (b.runs >= 100) st.hundreds += 1;
      else if (b.runs >= 50) st.fifties += 1;
      if (!b.out) st.notOuts += 1;
      st.mvp += b.runs + b.fours + b.sixes * 2 + (b.runs >= 50 ? 10 : 0);
    }
    for (const bw of inn.bowlers) {
      if (bw.balls === 0 && bw.runs === 0 && bw.wides === 0 && bw.noBalls === 0) continue;
      const m = meta.get(bw.playerId);
      if (!m) continue;
      const st = ensureStat(state, bw.playerId, m.name, m.teamId, m.role, m.rating);
      st.wickets += bw.wickets;
      st.ballsBowled += bw.balls;
      st.runsConceded += bw.runs;
      if (
        bw.wickets > st.bestWickets ||
        (bw.wickets === st.bestWickets && bw.wickets > 0 && bw.runs < st.bestRuns)
      ) {
        st.bestWickets = bw.wickets;
        st.bestRuns = bw.runs;
      }
      const econ = bw.balls > 0 ? (bw.runs / bw.balls) * 6 : 0;
      st.mvp +=
        bw.wickets * 25 +
        (bw.balls >= 12 ? Math.max(0, 8.5 - econ) * 3 : 0) +
        Math.max(0, 8 - bw.runs) * 0.25;
    }
  }
}

function updatePlayerConditions(state: SeasonState, match: MatchState): void {
  if (!state.playerCondition) state.playerCondition = {};
  const perf = new Map<
    string,
    { runs: number; balls: number; wickets: number; overs: number; played: boolean }
  >();
  const touch = (id: string) => {
    if (!perf.has(id)) {
      perf.set(id, { runs: 0, balls: 0, wickets: 0, overs: 0, played: false });
    }
    return perf.get(id)!;
  };
  for (const p of [...match.homeXI, ...match.awayXI]) touch(p.id);
  for (const inn of match.innings) {
    for (const b of inn.batters) {
      if (!b.batted) continue;
      const row = touch(b.playerId);
      row.played = true;
      row.runs += b.runs;
      row.balls += b.balls;
    }
    for (const bw of inn.bowlers) {
      if (bw.balls === 0 && bw.wides === 0 && bw.noBalls === 0) continue;
      const row = touch(bw.playerId);
      row.played = true;
      row.wickets += bw.wickets;
      row.overs += bw.balls / 6;
    }
  }
  const involved = new Set(perf.keys());
  for (const [id, row] of perf) {
    state.playerCondition[id] = nextCondition(state.playerCondition[id], row);
  }
  for (const [id, current] of Object.entries(state.playerCondition)) {
    if (involved.has(id)) continue;
    const recovered: PlayerCondition = {
      form: current.form * 0.86,
      fatigue: Math.max(0, current.fatigue - 1.8),
    };
    state.playerCondition[id] = recovered;
  }
}

export function conditionLabel(condition?: PlayerCondition | null): string {
  const c = condition ?? blankCondition();
  if (c.fatigue >= 7) return "Cooked";
  if (c.form >= 3) return "In form";
  if (c.form <= -3) return "Out of form";
  if (c.fatigue >= 4) return "Tired";
  return "Fresh";
}

/* ------------------------------------------------------------------ */
/* injuries                                                            */
/* ------------------------------------------------------------------ */

const INJURY_DESCRIPTIONS = [
  "hamstring niggle",
  "shoulder strain",
  "side strain",
  "knee soreness",
  "back spasm",
  "finger injury",
  "ankle roll",
  "groin tightness",
  "forearm strain",
];

function applyInjuriesForTeam(
  state: SeasonState,
  fixture: SeasonFixture,
  team: TeamId,
  xi: MatchPlayer[]
): void {
  // First, tick down existing injuries for this team.
  for (const rec of Object.values(state.injuries)) {
    if (rec.teamId !== team || rec.matchesOut <= 0) continue;
    rec.matchesOut -= 1;
    if (rec.matchesOut <= 0) delete state.injuries[rec.playerId];
  }

  if (xi.length === 0) return;
  let rngState = hashSeed(state.seed, fixture.id, team, "injury");
  const [roll, s1] = nextRandom(rngState);
  rngState = s1;
  // ~9% chance per team per match of picking up a fresh injury.
  if (roll >= 0.09) return;
  const [pick, s2] = nextRandom(rngState);
  rngState = s2;
  const [durRoll, s3] = nextRandom(rngState);
  rngState = s3;
  const [descRoll] = nextRandom(rngState);
  const player = xi[Math.floor(pick * xi.length) % xi.length];
  if (!player || state.injuries[player.id]) return;
  const matchesOut = durRoll < 0.46 ? 1 : durRoll < 0.82 ? 2 : 3;
  const description =
    INJURY_DESCRIPTIONS[Math.floor(descRoll * INJURY_DESCRIPTIONS.length) % INJURY_DESCRIPTIONS.length];
  state.injuries[player.id] = {
    playerId: player.id,
    playerName: player.name,
    teamId: team,
    matchesOut,
    description,
    fixtureId: fixture.id,
  };
  pushNews(state, {
    kind: "injury",
    teamId: team,
    playerId: player.id,
    fixtureId: fixture.id,
    text: `${player.name} (${teamShort(team)}) picks up a ${description} and is ruled out for ${matchesOut} match${matchesOut === 1 ? "" : "es"}.`,
  });
}

function applyInjuriesForFixture(
  state: SeasonState,
  fixture: SeasonFixture,
  match: MatchState
): void {
  applyInjuriesForTeam(state, fixture, fixture.homeTeam, match.homeXI);
  applyInjuriesForTeam(state, fixture, fixture.awayTeam, match.awayXI);
}

/* ------------------------------------------------------------------ */
/* recording results                                                   */
/* ------------------------------------------------------------------ */

function recordMatchCompletionDraft(
  state: SeasonState,
  fixture: SeasonFixture,
  match: MatchState
): void {
  const result = match.result;
  if (!result) return;
  const record: MatchResultRecord = {
    fixtureId: fixture.id,
    winner: result.winnerTeam,
    loser: result.loserTeam,
    summary: result.summary,
    marginText: result.marginText,
    superOver: result.superOver,
    playerOfMatch: result.playerOfMatch,
    innings: result.inningsSummaries,
  };
  state.results[fixture.id] = record;
  recordMatchStats(state, match);
  applyInjuriesForFixture(state, fixture, match);
  updatePlayerConditions(state, match);
  const userMatch =
    fixture.homeTeam === state.userTeam || fixture.awayTeam === state.userTeam;
  pushNews(state, {
    kind: "result",
    teamId: result.winnerTeam,
    fixtureId: fixture.id,
    playerId: result.playerOfMatch.playerId,
    text: `${result.summary}. Player of the Match: ${result.playerOfMatch.name} (${teamShort(result.playerOfMatch.team)}) ${result.playerOfMatch.line}.`,
  });
  if (userMatch) {
    state.lastUserFixtureId = fixture.id;
  }
}

/* ------------------------------------------------------------------ */
/* CPU fixtures                                                        */
/* ------------------------------------------------------------------ */

function matchOptionsForFixture(
  state: SeasonState,
  fixture: SeasonFixture,
  homeXI: MatchPlayer[],
  awayXI: MatchPlayer[],
  userImpactPlan: ImpactPlan | null = null,
  opponentImpactPlan: ImpactPlan | null = null,
  userSubstitutes: MatchPlayer[] | null = null,
  opponentSubstitutes: MatchPlayer[] | null = null
): CreateMatchOptions {
  return {
    fixtureId: fixture.id,
    label: fixture.label,
    homeTeam: fixture.homeTeam,
    awayTeam: fixture.awayTeam,
    venue: fixture.venue,
    userTeam: state.userTeam,
    homeXI,
    awayXI,
    seed: hashSeed(state.seed, fixture.id, "match"),
    userImpactPlan,
    opponentImpactPlan,
    userSubstitutes,
    opponentSubstitutes,
    playerCondition: state.playerCondition ?? {},
  };
}

function simulateCpuFixtureDraft(state: SeasonState, fixture: SeasonFixture): void {
  const homeXI = pickCpuXI(
    fixture.homeTeam,
    injuredIdsForTeam(state, fixture.homeTeam),
    fixture.venue
  );
  const awayXI = pickCpuXI(
    fixture.awayTeam,
    injuredIdsForTeam(state, fixture.awayTeam),
    fixture.venue
  );
  const match = createMatch(matchOptionsForFixture(state, fixture, homeXI, awayXI));
  const finished = fastSimMatch(match);
  if (finished.stage !== "complete") return;
  recordMatchCompletionDraft(state, fixture, finished);
}

/* ------------------------------------------------------------------ */
/* playoffs                                                             */
/* ------------------------------------------------------------------ */

function enterPlayoffsDraft(state: SeasonState): void {
  if (state.playoffSeeded) return;
  const table = computeTable(state);
  const top4 = table.slice(0, 4).map((r) => r.teamId);
  if (top4.length < 4) return;
  state.playoffSeeded = true;
  state.phase = "playoffs";
  state.fixtures.push(
    {
      id: "po-q1",
      matchNo: 71,
      round: 15,
      stage: "qualifier1",
      label: "Qualifier 1",
      homeTeam: top4[0],
      awayTeam: top4[1],
      venue: teamVenue(top4[0]),
    },
    {
      id: "po-elim",
      matchNo: 72,
      round: 15,
      stage: "eliminator",
      label: "Eliminator",
      homeTeam: top4[2],
      awayTeam: top4[3],
      venue: teamVenue(top4[2]),
    }
  );
  pushNews(state, {
    kind: "playoff",
    teamId: top4[0],
    fixtureId: "po-q1",
    text: `League stage complete. ${teamName(top4[0])} top the table on ${table[0].points} pts (NRR ${table[0].nrr >= 0 ? "+" : ""}${table[0].nrr.toFixed(3)}). Playoffs: ${top4.map((t) => teamShort(t)).join(", ")}.`,
  });
  if (!top4.includes(state.userTeam)) {
    const userRow = table.find((r) => r.teamId === state.userTeam);
    state.userEliminated = true;
    pushNews(state, {
      kind: "playoff",
      teamId: state.userTeam,
      text: `${teamName(state.userTeam)} finish ${userRow?.position ?? "outside the top four"} and miss the playoffs.`,
    });
  } else {
    pushNews(state, {
      kind: "playoff",
      teamId: state.userTeam,
      text: `${teamName(state.userTeam)} qualify for the playoffs in ${table.find((r) => r.teamId === state.userTeam)?.position} place.`,
    });
  }
}

function ensurePlayoffFixturesDraft(state: SeasonState): void {
  const q1 = state.fixtures.find((f) => f.stage === "qualifier1");
  const elim = state.fixtures.find((f) => f.stage === "eliminator");
  if (!q1 || !elim) return;
  const q1res = state.results[q1.id];
  const elimRes = state.results[elim.id];

  if (q1res && elimRes && !state.fixtures.some((f) => f.stage === "qualifier2")) {
    state.fixtures.push({
      id: "po-q2",
      matchNo: 73,
      round: 16,
      stage: "qualifier2",
      label: "Qualifier 2",
      homeTeam: q1res.loser,
      awayTeam: elimRes.winner,
      venue: teamVenue(q1res.loser),
    });
  }

  const q2 = state.fixtures.find((f) => f.stage === "qualifier2");
  const q2res = q2 ? state.results[q2.id] : undefined;
  if (q1res && q2res && !state.fixtures.some((f) => f.stage === "final")) {
    state.fixtures.push({
      id: "po-final",
      matchNo: 74,
      round: 17,
      stage: "final",
      label: "Final",
      homeTeam: q1res.winner,
      awayTeam: q2res.winner,
      venue: "Narendra Modi Stadium, Ahmedabad",
    });
  }

  const final = state.fixtures.find((f) => f.stage === "final");
  const finalRes = final ? state.results[final.id] : undefined;
  if (finalRes && state.phase !== "complete") {
    state.phase = "complete";
    state.champion = finalRes.winner;
    state.runnerUp = finalRes.loser;
    state.finishedAt = Date.now();
    state.userEliminated = state.champion !== state.userTeam;
    pushNews(state, {
      kind: "season",
      teamId: state.champion,
      fixtureId: final?.id,
      text: `CHAMPIONS! ${teamName(state.champion)} lift the IPL 2027 trophy after ${finalRes.marginText === "Super Over" ? "a Super Over" : `a ${finalRes.marginText} win`} over ${teamName(state.runnerUp)} in the final.`,
    });
    if (state.champion === state.userTeam) {
      pushNews(state, {
        kind: "season",
        teamId: state.userTeam,
        text: `You are the IPL 2027 champion with ${teamName(state.userTeam)}!`,
      });
    } else if (state.runnerUp === state.userTeam) {
      pushNews(state, {
        kind: "season",
        teamId: state.userTeam,
        text: `${teamName(state.userTeam)} finish as IPL 2027 runners-up.`,
      });
    }
  }
}

function updateUserElimination(state: SeasonState): void {
  if (state.phase === "complete") {
    state.userEliminated = state.champion !== state.userTeam;
    return;
  }
  const pendingUser = state.fixtures.some(
    (f) =>
      isPlayoffStage(f.stage) &&
      !state.results[f.id] &&
      (f.homeTeam === state.userTeam || f.awayTeam === state.userTeam)
  );
  state.userEliminated = !pendingUser;
}

function autoAdvancePlayoffsDraft(state: SeasonState): void {
  if (allLeagueComplete(state) && !state.playoffSeeded) enterPlayoffsDraft(state);
  let guard = 0;
  while (guard < 16) {
    guard += 1;
    ensurePlayoffFixturesDraft(state);
    if (state.phase === "complete") break;
    const next = state.fixtures.find(
      (f) =>
        isPlayoffStage(f.stage) &&
        !state.results[f.id] &&
        f.homeTeam !== state.userTeam &&
        f.awayTeam !== state.userTeam
    );
    if (!next) break;
    simulateCpuFixtureDraft(state, next);
  }
  ensurePlayoffFixturesDraft(state);
  updateUserElimination(state);
}

/* ------------------------------------------------------------------ */
/* user match lifecycle                                                */
/* ------------------------------------------------------------------ */

/**
 * Prepare the user's next match: repair the lineup against injuries, build
 * both XIs (user's saved batting order + AI opponent) and create the toss state.
 */
export function startNextMatch(state: SeasonState): SeasonState {
  if (state.activeMatch || state.phase === "complete" || state.lastUserFixtureId) {
    return state;
  }
  const fixture = nextUserFixture(state);
  if (!fixture) return state;

  const s = clone(state);
  const injured = injuredPlayerIds(s);
  const resolved = resolveUserLineup(s.userTeam, s.lineup, injured);
  s.lineup = resolved.lineup;
  if (resolved.changed && resolved.notes.length > 0) {
    pushNews(s, {
      kind: "season",
      teamId: s.userTeam,
      text: `Team news: ${resolved.notes.join(" ")}`,
    });
  }
  const { userXI, userImpactPlan, userSubstitutes } = userSquadFromLineup(s);

  const opponent =
    fixture.homeTeam === s.userTeam ? fixture.awayTeam : fixture.homeTeam;
  const opponentInjured = injuredIdsForTeam(s, opponent);
  const opponentXI = pickCpuXI(opponent, opponentInjured, fixture.venue);
  const opponentPool = activeSquad(opponent, opponentInjured);
  const opponentImpactPlan = toMatchImpactPlan(
    buildSquadImpactPlan(
      opponentPool,
      opponentXI.map((p) => p.id),
      opponentXI.filter((p) => p.overseas).length
    )
  );
  const opponentXIIds = new Set(opponentXI.map((p) => p.id));
  const opponentSubstitutes = toMatchPlayers(
    defaultSubstituteIds(
      opponentPool,
      opponentXIIds,
      opponentXI.filter((p) => p.overseas).length
    )
      .map((id) => opponentPool.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => !!p)
  );
  const userIsHome = fixture.homeTeam === s.userTeam;
  const homeXI = userIsHome ? userXI : opponentXI;
  const awayXI = userIsHome ? opponentXI : userXI;

  const match = createMatch(
    matchOptionsForFixture(
      s,
      fixture,
      homeXI,
      awayXI,
      userImpactPlan,
      opponentImpactPlan,
      userSubstitutes,
      opponentSubstitutes
    )
  );
  match.userIsHome = userIsHome;
  match.playerCondition = { ...(s.playerCondition ?? {}) };
  s.activeMatch = match;
  s.updatedAt = Date.now();
  return s;
}

/** Record a completed match, finish the round's CPU fixtures, advance playoffs. */
export function finishMatch(state: SeasonState, match: MatchState): SeasonState {
  if (match.stage !== "complete" || !match.result) {
    return { ...state, activeMatch: match };
  }
  const fixture = state.fixtures.find((f) => f.id === match.fixtureId);
  if (!fixture) return { ...state, activeMatch: null };
  if (state.results[fixture.id]) return { ...state, activeMatch: null };

  const s = clone(state);
  s.activeMatch = null;
  recordMatchCompletionDraft(s, fixture, match);
  s.lastUserMatch = clone(match);
  if (!s.userMatchArchive) s.userMatchArchive = {};
  s.userMatchArchive[fixture.id] = archiveUserMatch(match);

  if (fixture.stage === "league") {
    const round = fixture.round;
    const rest = s.fixtures
      .filter(
        (f) =>
          f.stage === "league" &&
          f.round === round &&
          f.id !== fixture.id &&
          !s.results[f.id]
      )
      .sort((a, b) => a.matchNo - b.matchNo);
    for (const f of rest) simulateCpuFixtureDraft(s, f);
    if (allLeagueComplete(s)) {
      enterPlayoffsDraft(s);
      autoAdvancePlayoffsDraft(s);
    }
  } else {
    ensurePlayoffFixturesDraft(s);
    autoAdvancePlayoffsDraft(s);
  }
  s.updatedAt = Date.now();
  return s;
}

/** Fast-sim the active user match to completion and immediately record it. */
export function fastSimActiveMatch(state: SeasonState): SeasonState {
  if (!state.activeMatch) return state;
  const finished = fastSimMatch(state.activeMatch);
  if (finished.stage === "complete") {
    return finishMatch({ ...state, activeMatch: finished }, finished);
  }
  return { ...state, activeMatch: finished, updatedAt: Date.now() };
}

/**
 * Fast-forward only the current innings of the active user match. The match
 * stops at the innings break after the first innings, or is recorded as soon
 * as the chase finishes.
 */
export function fastForwardActiveInnings(state: SeasonState): SeasonState {
  if (!state.activeMatch) return state;
  const next = fastForwardInnings(state.activeMatch);
  if (next.stage === "complete") {
    return finishMatch({ ...state, activeMatch: next }, next);
  }
  return { ...state, activeMatch: next, updatedAt: Date.now() };
}

/** Close the post-match screen and move on. */
export function acknowledgeUserResult(state: SeasonState): SeasonState {
  if (!state.lastUserFixtureId) return state;
  const s = clone(state);
  delete s.lastUserFixtureId;
  delete s.lastUserMatch;
  s.updatedAt = Date.now();
  return s;
}

function userSquadFromLineup(s: SeasonState) {
  const injured = injuredPlayerIds(s);
  const resolved = resolveUserLineup(s.userTeam, s.lineup, injured);
  const available = activeSquad(s.userTeam, injured);
  const userXI = toMatchPlayers(resolved.players);
  const userImpactPlan = toMatchImpactPlan(
    buildSquadImpactPlan(
      available,
      resolved.players.map((p) => p.id),
      resolved.players.filter((p) => p.overseas).length,
      resolved.lineup.impactId
    )
  );
  const userSubstitutes = toMatchPlayers(
    (resolved.lineup.substituteIds ?? [])
      .map((id) => available.find((p) => p.id === id))
      .filter((p): p is NonNullable<typeof p> => !!p)
  );
  return { resolved, userXI, userImpactPlan, userSubstitutes };
}

/** After the toss, copy the saved XI, substitutes and Impact pick onto the match. */
function applyUserLineupToReadyMatch(s: SeasonState): void {
  const match = s.activeMatch;
  if (!match || match.stage !== "ready") return;
  const { resolved, userXI, userImpactPlan, userSubstitutes } =
    userSquadFromLineup(s);
  s.lineup = resolved.lineup;
  if (match.userIsHome) match.homeXI = userXI;
  else match.awayXI = userXI;
  match.userSubstitutes = userSubstitutes;
  match.userImpactPlan = userImpactPlan;
  match.impactPlayer =
    userSubstitutes.find(
      (p) =>
        p.id === resolved.lineup.impactId &&
        impactPlayerFitsXI(userXI, p)
    ) ??
    userSubstitutes.find((p) => impactPlayerFitsXI(userXI, p)) ??
    null;
}

/** True while the user can still change the XI and Impact Player. */
export function canEditUserLineup(state: SeasonState): boolean {
  return !state.activeMatch || state.activeMatch.stage === "ready";
}

/** Replace the user's saved lineup (validated by the caller). */
export function setUserLineup(state: SeasonState, lineup: UserLineup): SeasonState {
  if (!canEditUserLineup(state)) return state;
  const s = clone(state);
  s.lineup = {
    order: [...lineup.order],
    impactId: lineup.impactId,
    substituteIds: [...(lineup.substituteIds ?? [])],
  };
  applyUserLineupToReadyMatch(s);
  s.updatedAt = Date.now();
  return s;
}

/* ------------------------------------------------------------------ */
/* leaderboards & awards                                               */
/* ------------------------------------------------------------------ */

export type LeaderCategory = "runs" | "wickets" | "sixes" | "sr" | "economy" | "mvp";

function strikeRate(s: PlayerSeasonStats): number {
  return s.ballsFaced > 0 ? (s.runs / s.ballsFaced) * 100 : 0;
}
function economy(s: PlayerSeasonStats): number {
  return s.ballsBowled > 0 ? (s.runsConceded / s.ballsBowled) * 6 : 0;
}

export function leadersFor(state: SeasonState, category: LeaderCategory): LeaderRow[] {
  const all = Object.values(state.stats);
  let rows: Array<{ s: PlayerSeasonStats; value: number; detail: string }> = [];
  switch (category) {
    case "runs":
      rows = all
        .filter((s) => s.runs > 0)
        .sort(
          (a, b) =>
            b.runs - a.runs ||
            strikeRate(b) - strikeRate(a) ||
            a.ballsFaced - b.ballsFaced
        )
        .map((s) => ({
          s,
          value: s.runs,
          detail: `M ${s.matches} · SR ${strikeRate(s).toFixed(1)} · HS ${s.highest}`,
        }));
      break;
    case "wickets":
      rows = all
        .filter((s) => s.wickets > 0)
        .sort(
          (a, b) =>
            b.wickets - a.wickets ||
            economy(a) - economy(b) ||
            a.ballsBowled - b.ballsBowled
        )
        .map((s) => ({
          s,
          value: s.wickets,
          detail: `M ${s.matches} · Econ ${economy(s).toFixed(2)} · BB ${s.bestWickets}/${s.bestRuns}`,
        }));
      break;
    case "sixes":
      rows = all
        .filter((s) => s.sixes > 0)
        .sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)
        .map((s) => ({
          s,
          value: s.sixes,
          detail: `${s.runs} runs · M ${s.matches} · SR ${strikeRate(s).toFixed(1)}`,
        }));
      break;
    case "sr":
      rows = all
        .filter((s) => s.runs > 0 && s.ballsFaced >= 20)
        .sort(
          (a, b) =>
            strikeRate(b) - strikeRate(a) ||
            b.runs - a.runs ||
            a.ballsFaced - b.ballsFaced
        )
        .map((s) => ({
          s,
          value: strikeRate(s),
          detail: `${s.runs} runs off ${s.ballsFaced} balls · HS ${s.highest}`,
        }));
      break;
    case "economy":
      rows = all
        .filter((s) => s.ballsBowled >= 12)
        .sort(
          (a, b) =>
            economy(a) - economy(b) ||
            b.wickets - a.wickets ||
            b.ballsBowled - a.ballsBowled
        )
        .map((s) => ({
          s,
          value: economy(s),
          detail: `${s.wickets} wkts · ${fmtOvers(s.ballsBowled)} ov · M ${s.matches}`,
        }));
      break;
    case "mvp":
      rows = all
        .filter((s) => s.matches > 0 && s.mvp > 0)
        .sort((a, b) => b.mvp - a.mvp || b.runs - a.runs || b.wickets - a.wickets)
        .map((s) => ({
          s,
          value: Math.round(s.mvp),
          detail: `${s.runs} runs · ${s.wickets} wkts · M ${s.matches}`,
        }));
      break;
  }
  return rows.slice(0, 12).map(({ s, value, detail }) => ({
    playerId: s.playerId,
    name: s.name,
    teamId: s.teamId,
    role: s.role,
    rating: s.rating,
    value,
    detail,
    stats: s,
  }));
}

export function seasonAwards(state: SeasonState): {
  orangeCap: LeaderRow | null;
  purpleCap: LeaderRow | null;
  mvp: LeaderRow | null;
} {
  return {
    orangeCap: leadersFor(state, "runs")[0] ?? null,
    purpleCap: leadersFor(state, "wickets")[0] ?? null,
    mvp: leadersFor(state, "mvp")[0] ?? null,
  };
}

/* ------------------------------------------------------------------ */
/* small UI helpers                                                    */
/* ------------------------------------------------------------------ */

export function playerOfId(id: string): Player | undefined {
  return seasonPlayer(id);
}

export function ratingOfPlayer(p: Player): number {
  return playerRating(p);
}

export function matchFixtureLabel(state: SeasonState, fixture: SeasonFixture): string {
  if (fixture.stage === "league") {
    return `Match ${fixture.matchNo} · Round ${fixture.round}`;
  }
  return fixture.label;
}

export function seasonProgressText(state: SeasonState): string {
  const played = leagueMatchesPlayed(state);
  if (state.phase === "complete") {
    return `Season complete · ${teamName(state.champion ?? state.userTeam)} champions`;
  }
  if (state.phase === "playoffs") {
    return `Playoffs · ${played}/${LEAGUE_MATCHES} league games`;
  }
  return `League stage · ${played}/${LEAGUE_MATCHES} matches played`;
}

export function teamShortName(id: TeamId): string {
  return teamShort(id);
}

export function teamFullName(id: TeamId): string {
  return teamName(id);
}

export function otherTeamOf(a: TeamId, b: TeamId, team: TeamId): TeamId {
  return otherTeam(a, b, team);
}

export function totalUserMatches(state: SeasonState): number {
  return userFixtures(state).length;
}

export function summarizeInnings(inn: InningsSummaryRecord): string {
  return `${inn.runs}/${inn.wickets} (${fmtOvers(inn.balls)})`;
}
