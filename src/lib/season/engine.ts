import type { TeamId } from "@/data/teams";
import { seasonPlayer, seasonTeam } from "./catalog";
import {
  battingAptitude,
  bowlerPlan,
  bowlingAptitude,
  bowlingStyleOf,
  fieldingAptitude,
  fmtOvers,
  impactRoleFitsScenario,
  isBowlerRole,
  isSpinBowlingStyle,
  isWristSpinStyle,
  replacementRoleFitsScenario,
  replacementRolePreference,
  toMatchPlayer,
} from "./ratings";
import {
  battingBandFor,
  battingBandRank,
  battingPlanIndex,
  impactKeepsWicketkeeper,
  impactPlayerFitsXI,
  impactSwapKeepsOverseasCap,
} from "./lineup";
import { hashSeed, nextRandom } from "./rng";
import {
  aiBowlingPlan,
  conditionDelta,
  cycleFieldPost,
  ensureMatchTactics,
  fieldEffect,
  makeFieldMap,
  moveFieldPlacement,
  matchupNote,
  matchupWeights,
  pitchReportFor,
  pitchWeights,
  planWeights,
} from "./tactics";
import {
  IMPACT_RULES,
  MAX_BALLS,
  WICKETS_ALL_OUT,
  type Approach,
  type BallChip,
  type BallKind,
  type BatterCard,
  type BowlerCard,
  type BowlingPlan,
  type CommentaryEvent,
  type FieldSetting,
  type ImpactPlan,
  type ImpactScenario,
  type InningsState,
  type MatchPlayer,
  type MatchResult,
  type MatchState,
  type PlayerCondition,
  type SuperOverBatter,
  type SuperOverBowler,
  type SuperOverPick,
  type SuperOverRound,
  type SuperOverSide,
  type SuperOverState,
} from "./types";

/* ====================================================================
 * IPL 2027 Season — ball-by-ball match engine
 * Pure, deterministic (seeded PRNG state lives in MatchState).
 * ==================================================================== */

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function teamName(id: TeamId): string {
  return seasonTeam(id)?.name ?? id;
}

function teamShort(id: TeamId): string {
  return seasonTeam(id)?.short ?? id;
}

const OTHER_TEAM = (a: TeamId, b: TeamId, id: TeamId): TeamId =>
  id === a ? b : a;

function rand(m: MatchState): number {
  const [v, next] = nextRandom(m.rngState);
  m.rngState = next;
  return v;
}

function pickOne<T>(m: MatchState, arr: readonly T[]): T {
  return arr[Math.floor(rand(m) * arr.length) % arr.length];
}

/**
 * Deterministic roll for fielding errors that does NOT advance the main match
 * RNG. Keeping the main stream untouched preserves every ball outcome while
 * still letting drops and misfields vary from ball to ball.
 */
function fieldingRoll(m: MatchState, salt: number): number {
  const seed = hashSeed(m.seed, m.rngState, m.currentInnings, m.eventSeq, salt);
  return nextRandom(seed)[0];
}

function weightedIndex(weights: number[], roll: number): number {
  const total = weights.reduce((n, w) => n + w, 0);
  let r = roll * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r <= 0) return i;
  }
  return weights.length - 1;
}

/* ------------------------------------------------------------------ */
/* match setup                                                         */
/* ------------------------------------------------------------------ */

export interface CreateMatchOptions {
  fixtureId: string;
  label: string;
  homeTeam: TeamId;
  awayTeam: TeamId;
  venue: string;
  userTeam: TeamId;
  homeXI: MatchPlayer[];
  awayXI: MatchPlayer[];
  seed: number;
  /** legacy single nomination (used when no toss-dependent plan is supplied) */
  userImpact?: MatchPlayer | null;
  opponentImpact?: MatchPlayer | null;
  /** five substitutes named with the XI */
  userSubstitutes?: MatchPlayer[] | null;
  opponentSubstitutes?: MatchPlayer[] | null;
  /** role-specific nominations resolved once the toss decision is known */
  userImpactPlan?: ImpactPlan | null;
  opponentImpactPlan?: ImpactPlan | null;
  playerCondition?: Record<string, PlayerCondition> | null;
}

function clonePlayer(player: MatchPlayer | null | undefined): MatchPlayer | null {
  return player ? { ...player } : null;
}

function cleanImpactPlan(
  plan: ImpactPlan | null | undefined,
  xi: MatchPlayer[]
): ImpactPlan | null {
  if (!plan) return null;
  const inXI = (p: MatchPlayer | null | undefined) =>
    !!p && xi.some((x) => x.id === p.id);
  const slot = (p: MatchPlayer | null | undefined): MatchPlayer | null =>
    p && !inXI(p) && impactPlayerFitsXI(xi, p) ? { ...p } : null;
  const chase = slot(plan.chase);
  const defend = slot(plan.defend);
  if (!chase && !defend) return null;
  return { chase, defend };
}

function cleanSubstitutes(
  list: MatchPlayer[] | null | undefined,
  xi: MatchPlayer[],
  extras: Array<MatchPlayer | null | undefined> = []
): MatchPlayer[] {
  const inXI = new Set(xi.map((p) => p.id));
  const out: MatchPlayer[] = [];
  const take = (p: MatchPlayer | null | undefined) => {
    if (!p || inXI.has(p.id) || out.some((s) => s.id === p.id)) return;
    if (out.length >= IMPACT_RULES.maxSubstitutes) return;
    out.push({ ...p });
  };
  for (const p of list ?? []) take(p);
  for (const p of extras) take(p);
  return out;
}

function defaultImpactFromSubs(
  subs: MatchPlayer[],
  xi: MatchPlayer[],
  scenario: ImpactScenario | null,
  preferredId?: string | null
): MatchPlayer | null {
  const eligible = subs.filter((p) => impactPlayerFitsXI(xi, p));
  const preferred = preferredId
    ? eligible.find((p) => p.id === preferredId)
    : undefined;
  if (preferred) return { ...preferred };
  if (scenario) {
    const fitting = eligible
      .filter((p) => impactRoleFitsScenario(p.role, scenario))
      .sort(
        (a, b) =>
          b.rating - a.rating || a.name.localeCompare(b.name)
      );
    if (fitting[0]) return { ...fitting[0] };
  }
  return eligible[0] ? { ...eligible[0] } : null;
}

export function createMatch(opts: CreateMatchOptions): MatchState {
  const homeXI = opts.homeXI.map((p) => ({ ...p }));
  const awayXI = opts.awayXI.map((p) => ({ ...p }));
  const userIsHome = opts.homeTeam === opts.userTeam;
  const userXI = userIsHome ? homeXI : awayXI;
  const opponentXI = userIsHome ? awayXI : homeXI;
  const legacyUserImpact =
    opts.userImpact && !userXI.some((p) => p.id === opts.userImpact!.id)
      ? { ...opts.userImpact }
      : null;
  const legacyOpponentImpact =
    opts.opponentImpact &&
    !opponentXI.some((p) => p.id === opts.opponentImpact!.id)
      ? { ...opts.opponentImpact }
      : null;
  const userImpactPlan = cleanImpactPlan(opts.userImpactPlan, userXI);
  const opponentImpactPlan = cleanImpactPlan(opts.opponentImpactPlan, opponentXI);
  const userSubstitutes = cleanSubstitutes(opts.userSubstitutes, userXI, [
    legacyUserImpact,
    userImpactPlan?.chase,
    userImpactPlan?.defend,
  ]);
  const opponentSubstitutes = cleanSubstitutes(
    opts.opponentSubstitutes,
    opponentXI,
    [
      legacyOpponentImpact,
      opponentImpactPlan?.chase,
      opponentImpactPlan?.defend,
    ]
  );
  const impact = defaultImpactFromSubs(
    userSubstitutes,
    userXI,
    null,
    legacyUserImpact?.id
  );
  const opponentImpact = defaultImpactFromSubs(
    opponentSubstitutes,
    opponentXI,
    null,
    legacyOpponentImpact?.id
  );
  return {
    fixtureId: opts.fixtureId,
    label: opts.label,
    homeTeam: opts.homeTeam,
    awayTeam: opts.awayTeam,
    venue: opts.venue,
    userTeam: opts.userTeam,
    userIsHome,
    seed: opts.seed >>> 0,
    rngState: (opts.seed >>> 0) || 0x9e3779b9,
    stage: "toss",
    toss: { called: false, winner: null, userWon: false },
    homeXI,
    awayXI,
    currentInnings: 0,
    innings: [],
    target: null,
    approach: "normal",
    field: "normal",
    fieldMap: makeFieldMap("normal", 0),
    bowlingPlan: "stock",
    pitch: pitchReportFor(opts.venue),
    momentum: 0,
    timeoutsUsed: [false, false],
    timeoutActive: false,
    timeoutBallsLeft: 0,
    timeoutBy: null,
    playerCondition: { ...(opts.playerCondition ?? {}) },
    autoBowler: false,
    awaitingBowler: false,
    awaitingBatter: false,
    batterPrompt: null,
    impactPlayer: impact,
    impactUsed: false,
    opponentImpactPlayer: opponentImpact,
    opponentImpactUsed: false,
    userSubstitutes,
    opponentSubstitutes,
    userReplacedIds: [],
    opponentReplacedIds: [],
    pendingImpact: null,
    userImpactPlan,
    opponentImpactPlan,
    commentary: [],
    eventSeq: 0,
  };
}

function userParticipates(m: MatchState): boolean {
  return m.userTeam === m.homeTeam || m.userTeam === m.awayTeam;
}

function opponentOfUser(m: MatchState): TeamId {
  return m.userTeam === m.homeTeam ? m.awayTeam : m.homeTeam;
}

function teamXI(m: MatchState, team: TeamId): MatchPlayer[] {
  return team === m.homeTeam ? m.homeXI : m.awayXI;
}

/** Which Impact Player role a team needs: batter when chasing, bowler when defending. */
export function impactScenarioForTeam(
  match: MatchState,
  teamId: TeamId
): ImpactScenario | null {
  const first = match.innings[0];
  if (first) return first.battingTeam === teamId ? "defend" : "chase";
  const { winner, decision } = match.toss;
  if (!winner || !decision) return null;
  const battingFirst: TeamId =
    decision === "bat"
      ? winner
      : winner === match.homeTeam
        ? match.awayTeam
        : match.homeTeam;
  return battingFirst === teamId ? "defend" : "chase";
}

export function impactScenarioForUser(match: MatchState): ImpactScenario | null {
  return impactScenarioForTeam(match, match.userTeam);
}

/** Once the toss decision is known, pick the matching nomination for each side. */
function resolveImpactForToss(m: MatchState): void {
  const userScenario = impactScenarioForTeam(m, m.userTeam);
  const userXI = teamXI(m, m.userTeam);
  if (m.userSubstitutes?.length) {
    const preferredId =
      m.userImpactPlan && userScenario
        ? m.userImpactPlan[userScenario]?.id
        : m.impactPlayer?.id;
    m.impactPlayer = defaultImpactFromSubs(
      m.userSubstitutes,
      userXI,
      userScenario,
      preferredId
    );
  } else if (m.userImpactPlan) {
    if (userScenario) {
      const candidate = m.userImpactPlan[userScenario];
      m.impactPlayer = impactPlayerFitsXI(userXI, candidate)
        ? clonePlayer(candidate)
        : null;
    }
  }
  if (!userParticipates(m)) return;
  const oppScenario = impactScenarioForTeam(m, opponentOfUser(m));
  const opponent = opponentOfUser(m);
  const oppXI = teamXI(m, opponent);
  if (m.opponentSubstitutes?.length) {
    const preferredId =
      m.opponentImpactPlan && oppScenario
        ? m.opponentImpactPlan[oppScenario]?.id
        : m.opponentImpactPlayer?.id;
    m.opponentImpactPlayer = defaultImpactFromSubs(
      m.opponentSubstitutes,
      oppXI,
      oppScenario,
      preferredId
    );
  } else if (m.opponentImpactPlan) {
    if (oppScenario) {
      const candidate = m.opponentImpactPlan[oppScenario];
      m.opponentImpactPlayer = impactPlayerFitsXI(oppXI, candidate)
        ? clonePlayer(candidate)
        : null;
    }
  }
}

function currentInningsOf(m: MatchState): InningsState | undefined {
  return m.innings[m.currentInnings];
}

/** Exported wrapper — adds a single ball to a cloned match. */
export function bowlNextBall(match: MatchState): MatchState {
  const m = clone(match);
  if (m.stage !== "live") return m;
  if (m.awaitingBatter) autoResolveBatterPromptDraft(m);
  const inn = currentInningsOf(m);
  if (!inn || inn.closed) return m;

  if (m.awaitingBowler || !inn.currentBowlerId) {
    const id = chooseAiBowler(m, inn);
    if (id) {
      assignBowler(m, inn, id);
    } else {
      finishInningsDraft(m, "allOut");
      return m;
    }
  }
  deliverBall(m, inn);
  return m;
}

/**
 * Auto-play tick: apply a queued Impact swap the user already chose, then
 * bowl the next ball. Unused Impact stays unused so the user can pick the
 * substitute and the timing.
 */
export function bowlNextBallAuto(match: MatchState): MatchState {
  const m = clone(match);
  if (m.stage !== "live") return m;
  // A queued swap must survive mid-over ticks. applyPendingImpactDraft
  // clears pending when the window is closed, so only apply it when open.
  if (m.pendingImpact && impactWindow(m)) applyPendingImpactDraft(m);
  applyAutoBowlingTactics(m);
  return bowlNextBall(m);
}

/** Auto-play while the user is bowling lets the captain set field and plan. */
function applyAutoBowlingTactics(m: MatchState): void {
  if (m.stage !== "live") return;
  const inn = currentInningsOf(m);
  if (!inn || inn.closed) return;
  if (!(inn.bowlingTeam === m.userTeam && userParticipates(m))) return;
  ensureMatchTactics(m);
  m.field = aiFieldSetting(m, inn);
  m.fieldMap = makeFieldMap(m.field, inn.balls);
  const bowler = teamXI(m, inn.bowlingTeam).find(
    (p) => p.id === inn.currentBowlerId
  );
  if (bowler) m.bowlingPlan = aiBowlingPlan(bowler, inn.balls, m.pitch);
}

/** Exported — call the coin toss. If the user wins, stage stays "toss"
 *  awaiting `chooseTossDecision`; if the CPU wins it picks and moves to "ready". */
export function callToss(match: MatchState, call: "heads" | "tails"): MatchState {
  const m = clone(match);
  return callTossDraft(m, call);
}

function callTossDraft(m: MatchState, call: "heads" | "tails"): MatchState {
  if (m.stage !== "toss" || m.toss.called) return m;
  const coin: "heads" | "tails" = rand(m) < 0.5 ? "heads" : "tails";
  const userWon = coin === call;
  const winner: TeamId = userWon
    ? m.userTeam
    : m.userTeam === m.homeTeam
      ? m.awayTeam
      : m.homeTeam;
  m.toss = {
    called: true,
    call,
    coin,
    winner,
    userWon,
    decision: undefined,
  };
  if (userWon) {
    m.stage = "toss";
  } else {
    m.toss.decision = aiTossDecision(m);
    m.stage = "ready";
    resolveImpactForToss(m);
  }
  return m;
}

function aiTossDecision(m: MatchState): "bat" | "bowl" {
  ensureMatchTactics(m);
  // Dew and a good batting surface push captains toward the chase.
  const chaseBias = m.pitch?.dew ? 0.78 : m.pitch && m.pitch.battingEase >= 0.7 ? 0.7 : 0.64;
  return rand(m) < chaseBias ? "bowl" : "bat";
}

function liveRating(m: MatchState, player: { id: string; rating: number }): number {
  const delta = conditionDelta(m.playerCondition?.[player.id]);
  return Math.max(40, Math.min(99, player.rating + delta));
}

function bumpMomentum(m: MatchState, delta: number): void {
  m.momentum = Math.max(-50, Math.min(50, (m.momentum ?? 0) + delta));
}

function tickTimeout(m: MatchState): void {
  if (!m.timeoutActive) return;
  m.timeoutBallsLeft = Math.max(0, (m.timeoutBallsLeft ?? 1) - 1);
  if ((m.timeoutBallsLeft ?? 0) <= 0) {
    m.timeoutActive = false;
    m.timeoutBy = null;
  }
}

function refreshFieldForPhase(m: MatchState, inn: InningsState): void {
  ensureMatchTactics(m);
  if (m.fieldMap?.custom) return;
  m.fieldMap = makeFieldMap(m.field, inn.balls);
}

function maybeAiTimeout(m: MatchState, inn: InningsState): void {
  ensureMatchTactics(m);
  const idx = m.currentInnings;
  if (m.timeoutsUsed?.[idx] || m.timeoutActive) return;
  const userBatting = inn.battingTeam === m.userTeam && userParticipates(m);
  const userBowling = inn.bowlingTeam === m.userTeam && userParticipates(m);
  const battingIsAi = !userBatting;
  const bowlingIsAi = !userBowling;
  if (!battingIsAi && !bowlingIsAi) return;

  let take = false;
  let by: "bat" | "bowl" = "bat";
  if (battingIsAi && m.target != null) {
    const ballsLeft = MAX_BALLS - inn.balls;
    const need = m.target - inn.runs;
    const rrr = ballsLeft > 0 ? (need / ballsLeft) * 6 : 0;
    if (rrr >= 13 && ballsLeft <= 36 && inn.wickets <= 6) {
      take = true;
      by = "bat";
    }
  }
  if (!take && bowlingIsAi && inn.balls >= 96 && inn.wickets <= 5) {
    take = true;
    by = "bowl";
  }
  if (!take) return;
  m.timeoutsUsed![idx] = true;
  m.timeoutActive = true;
  m.timeoutBallsLeft = 6;
  m.timeoutBy = by;
  pushEvent(m, {
    kind: "innings",
    over: Math.floor(inn.balls / 6) + 1,
    ballLabel: "TO",
    short: "TIMEOUT",
    text:
      by === "bat"
        ? `${teamName(inn.battingTeam)} take the strategic timeout to reset the chase.`
        : `${teamName(inn.bowlingTeam)} take the strategic timeout and redraw the field.`,
    scoreAfter: `${inn.runs}/${inn.wickets}`,
    big: true,
  });
}

/** User (toss winner) chooses to bat or bowl. */
export function chooseTossDecision(
  match: MatchState,
  decision: "bat" | "bowl"
): MatchState {
  const m = clone(match);
  if (m.stage !== "toss" || !m.toss.called || !m.toss.winner) return m;
  if (!m.toss.userWon) return m;
  m.toss.decision = decision;
  m.stage = "ready";
  resolveImpactForToss(m);
  return m;
}

/** Start the first innings after the toss decision is made. */
export function startMatch(match: MatchState): MatchState {
  const m = clone(match);
  startMatchDraft(m);
  return m;
}

function startMatchDraft(m: MatchState): void {
  if (m.stage !== "ready" || !m.toss.decision || !m.toss.winner) return;
  const keptUserImpact =
    m.impactPlayer &&
    (m.userSubstitutes ?? []).some((p) => p.id === m.impactPlayer!.id) &&
    impactPlayerFitsXI(teamXI(m, m.userTeam), m.impactPlayer)
      ? { ...m.impactPlayer }
      : null;
  resolveImpactForToss(m);
  if (keptUserImpact) m.impactPlayer = keptUserImpact;
  const battingFirst =
    m.toss.decision === "bat"
      ? m.toss.winner
      : m.toss.winner === m.homeTeam
        ? m.awayTeam
        : m.homeTeam;
  startInningsDraft(m, battingFirst);
}

/** Leave the innings break and begin the chase. */
export function startSecondInnings(match: MatchState): MatchState {
  const m = clone(match);
  startSecondInningsDraft(m);
  return m;
}

function startSecondInningsDraft(m: MatchState): void {
  if (m.stage !== "break") return;
  const first = m.innings[0];
  if (!first) return;
  startInningsDraft(m, first.bowlingTeam);
}

function startInningsDraft(m: MatchState, battingTeam: TeamId): void {
  const bowlingTeam: TeamId =
    battingTeam === m.homeTeam ? m.awayTeam : m.homeTeam;
  const battingXI = teamXI(m, battingTeam);
  const userPicksOpeners = battingTeam === m.userTeam && userParticipates(m);
  const batters: BatterCard[] = battingXI.map((p) => ({
    playerId: p.id,
    name: p.name,
    role: p.role,
    rating: p.rating,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    batted: false,
    out: false,
  }));
  if (!userPicksOpeners) {
    if (batters[0]) batters[0].batted = true;
    if (batters[1]) batters[1].batted = true;
  }

  const inningsIndex = m.innings.length;
  const inn: InningsState = {
    battingTeam,
    bowlingTeam,
    runs: 0,
    wickets: 0,
    balls: 0,
    extras: 0,
    wides: 0,
    noBalls: 0,
    batters,
    bowlers: [],
    strikerIdx: 0,
    nonStrikerIdx: 1,
    nextBatterIdx: Math.min(2, batters.length),
    currentBowlerId: null,
    lastOverBowlerId: null,
    fallOfWickets: [],
    overRuns: [],
    overWickets: [],
    recentBalls: [],
    partnershipRuns: 0,
    partnershipBalls: 0,
    closed: false,
    overBowlers: [],
  };
  m.innings.push(inn);
  m.currentInnings = (inningsIndex === 1 ? 1 : 0) as 0 | 1;
  m.stage = "live";
  m.awaitingBowler = false;
  m.awaitingBatter = userPicksOpeners;
  m.batterPrompt = userPicksOpeners ? "openers" : null;
  ensureMatchTactics(m);
  m.momentum = 0;
  m.timeoutActive = false;
  m.timeoutBallsLeft = 0;
  m.timeoutBy = null;
  if (!m.fieldMap?.custom) m.fieldMap = makeFieldMap(m.field, 0);

  const chaseText =
    m.target != null
      ? ` Chasing ${m.target} to win.`
      : " First innings under way.";
  const dewText =
    inningsIndex === 1 && m.pitch?.dew
      ? " Dew is on the outfield — the ball should skid on."
      : "";
  pushEvent(m, {
    kind: "innings",
    over: 0,
    ballLabel: "—",
    short: inningsIndex === 0 ? "1ST INN" : "2ND INN",
    text: `${teamName(battingTeam)} innings begins at ${m.venue}.${chaseText}${dewText}`,
    detail: m.pitch?.summary ?? `Toss: ${m.toss.winner ? teamShort(m.toss.winner) : ""} won${m.toss.decision ? ` and chose to ${m.toss.decision}` : ""}`,
    scoreAfter: "0/0",
    big: true,
  });

  maybeActivateOpponentImpactDraft(m, inn);
  prepareBowlerForOver(m, inn);
}

/* ------------------------------------------------------------------ */
/* commentary                                                          */
/* ------------------------------------------------------------------ */

interface EventInput {
  kind: BallKind;
  over: number;
  ballLabel: string;
  short: string;
  text: string;
  detail?: string;
  scoreAfter: string;
  batter?: string;
  bowler?: string;
  big?: boolean;
}

function pushEvent(m: MatchState, input: EventInput): CommentaryEvent {
  m.eventSeq += 1;
  const ev: CommentaryEvent = {
    id: m.eventSeq,
    inningsIndex: m.currentInnings,
    ...input,
  };
  m.commentary.push(ev);
  return ev;
}

/* ------------------------------------------------------------------ */
/* bowling selection                                                   */
/* ------------------------------------------------------------------ */

function ensureBowlerCard(inn: InningsState, mp: MatchPlayer): BowlerCard {
  let card = inn.bowlers.find((b) => b.playerId === mp.id);
  if (!card) {
    card = {
      playerId: mp.id,
      name: mp.name,
      role: mp.role,
      rating: mp.rating,
      balls: 0,
      runs: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
    };
    inn.bowlers.push(card);
  }
  return card;
}

function assignBowler(m: MatchState, inn: InningsState, playerId: string): void {
  const mp = teamXI(m, inn.bowlingTeam).find((p) => p.id === playerId);
  if (!mp) return;
  ensureBowlerCard(inn, mp);
  inn.currentBowlerId = playerId;
  if (!Array.isArray(inn.overBowlers)) inn.overBowlers = [];
  inn.overBowlers[Math.floor(inn.balls / 6)] = playerId;
  m.awaitingBowler = false;
  ensureMatchTactics(m);
  const userBowling = inn.bowlingTeam === m.userTeam && userParticipates(m);
  if (!userBowling) {
    m.field = aiFieldSetting(m, inn);
    m.fieldMap = makeFieldMap(m.field, inn.balls);
    m.bowlingPlan = aiBowlingPlan(mp, inn.balls, m.pitch);
  } else {
    refreshFieldForPhase(m, inn);
  }
}

/** All bowlers who may start the next over for the current bowling side. */
function sortBowlerChoices(players: MatchPlayer[]): MatchPlayer[] {
  return [...players].sort(
    (a, b) =>
      bowlingAptitude(b) - bowlingAptitude(a) ||
      b.rating - a.rating ||
      a.name.localeCompare(b.name)
  );
}

function bowlerHasQuota(inn: InningsState, player: MatchPlayer): boolean {
  const card = inn.bowlers.find((b) => b.playerId === player.id);
  const balls = card?.balls ?? 0;
  return balls < IMPACT_RULES.maxOversPerBowler * 6;
}

export function eligibleBowlers(match: MatchState): MatchPlayer[] {
  const inn = currentInningsOf(match);
  if (!inn || inn.closed) return [];
  const xi = teamXI(match, inn.bowlingTeam);
  const eligible = xi.filter((p) => {
    if (p.role === "WK") return false;
    if (p.id === inn.lastOverBowlerId) return false;
    return bowlerHasQuota(inn, p);
  });
  return sortBowlerChoices(eligible);
}

/** Picker list: selectable bowlers plus the last-over bowler, shown disabled. */
export function bowlerPickerPlayers(match: MatchState): MatchPlayer[] {
  const inn = currentInningsOf(match);
  if (!inn || inn.closed) return [];
  const xi = teamXI(match, inn.bowlingTeam);
  const shown = xi.filter((p) => {
    if (p.role === "WK") return false;
    if (p.id === inn.lastOverBowlerId) return true;
    return bowlerHasQuota(inn, p);
  });
  return sortBowlerChoices(shown);
}

export function lastOverBowlerId(match: MatchState): string | null {
  return currentInningsOf(match)?.lastOverBowlerId ?? null;
}

function chooseAiBowler(m: MatchState, inn: InningsState): string | null {
  const overIndex = Math.floor(inn.balls / 6);
  const phase: "pp" | "middle" | "death" =
    overIndex < 6 ? "pp" : overIndex < 16 ? "middle" : "death";
  const xi = teamXI(m, inn.bowlingTeam);
  const cardOf = (p: MatchPlayer) =>
    inn.bowlers.find((b) => b.playerId === p.id);
  const ballsOf = (p: MatchPlayer) => cardOf(p)?.balls ?? 0;
  const overBowlers = Array.isArray(inn.overBowlers) ? inn.overBowlers : [];
  const ppOversOf = (p: MatchPlayer): number => {
    let n = 0;
    const limit = Math.min(overIndex, 6);
    for (let i = 0; i < limit; i++) if (overBowlers[i] === p.id) n++;
    return n;
  };
  const styleOf = (p: MatchPlayer) => bowlingStyleOf(p);

  // The three best death options are kept back for the closing overs
  // (at most two overs each before over 16) whenever the rest of the
  // attack can cover the earlier overs.
  const deathClosers = [...xi]
    .filter((p) => isBowlerRole(p.role))
    .sort((a, b) => {
      const closerScore = (p: MatchPlayer) => {
        const style = styleOf(p);
        return (
          bowlingAptitude(p) +
          (style === "pace"
            ? 18
            : style === "off-spin" || style === "left-arm-spin"
              ? 2
              : 4) -
          (p.role === "AR" ? 6 : 0)
        );
      };
      return (
        closerScore(b) - closerScore(a) ||
        b.rating - a.rating ||
        a.name.localeCompare(b.name)
      );
    })
    .slice(0, 3)
    .map((p) => p.id);
  const isCloser = (p: MatchPlayer) => deathClosers.includes(p.id);

  const xiBowlers = xi.filter((p) => isBowlerRole(p.role));
  const hasQuota = (p: MatchPlayer) =>
    ballsOf(p) < IMPACT_RULES.maxOversPerBowler * 6;

  let basePool = eligibleBowlers(m).filter((p) => isBowlerRole(p.role));
  if (basePool.length === 0) {
    // Emergency: any bowling option with overs left may be used, even if he
    // bowled the previous over, rather than falling back to a part-timer.
    basePool = xiBowlers.filter(hasQuota);
  }
  if (basePool.length === 0) {
    basePool = eligibleBowlers(m);
  }
  if (basePool.length === 0) {
    basePool = xi.filter(hasQuota);
  }
  if (basePool.length === 0) basePool = xi;
  if (basePool.length === 0) return null;

  const powerplayLegal = (p: MatchPlayer): boolean => {
    if (phase !== "pp") return true;
    const style = styleOf(p);
    // No leg-spin or wrist-spin in the powerplay; finger spin is allowed.
    // Nobody bowls more than two powerplay overs.
    return !isWristSpinStyle(style) && ppOversOf(p) < 2;
  };
  const keepsDeathOvers = (p: MatchPlayer): boolean => {
    if (phase === "death" || overIndex >= 15) return true;
    return !isCloser(p) || ballsOf(p) < 12;
  };
  const avoidsEarlyQuota = (p: MatchPlayer): boolean => {
    // Keep bowlers from burning their full four-over quota before the death
    // and late-middle phases.
    if (overIndex >= 12) return true;
    return ballsOf(p) < 18;
  };

  const primary = basePool.filter(
    (p) =>
      isBowlerRole(p.role) &&
      powerplayLegal(p) &&
      keepsDeathOvers(p) &&
      avoidsEarlyQuota(p)
  );
  const secondary = basePool.filter(
    (p) => isBowlerRole(p.role) && powerplayLegal(p) && keepsDeathOvers(p)
  );
  const tertiary = basePool.filter(
    (p) => isBowlerRole(p.role) && powerplayLegal(p)
  );
  const bowlersOnly = basePool.filter((p) => isBowlerRole(p.role));
  const pool = primary.length
    ? primary
    : secondary.length
      ? secondary
      : tertiary.length
        ? tertiary
        : bowlersOnly.length
          ? bowlersOnly
          : basePool;

  let bestId = pool[0].id;
  let bestScore = -Infinity;
  ensureMatchTactics(m);
  const spinLean = (m.pitch?.spin ?? 0.5) - 0.5;
  const paceLean = (m.pitch?.pace ?? 0.5) - 0.5;
  for (const p of pool) {
    const style = styleOf(p);
    const bail = ballsOf(p);
    const ppOvers = ppOversOf(p);
    let score = bowlingAptitude(p, liveRating(m, p)) * 1.15;
    const striker = inn.batters[inn.strikerIdx];
    if (striker) {
      const note = matchupNote(striker, p);
      if (note.edge === "bowler") score += 8;
      if (note.edge === "batter") score -= 5;
    }

    if (isSpinBowlingStyle(style)) score += spinLean * 22;
    if (style === "pace") score += paceLean * 18;

    if (phase === "pp") {
      // Powerplay plan: new-ball pace leads, finger spin is the change-up.
      if (style === "pace") score += 16;
      else if (style === "off-spin" || style === "left-arm-spin") score += 7;
      else score -= 30;
      if (p.role === "AR") score -= 3;
      if (ppOvers >= 1) score -= 5;
      if (ppOvers >= 2) score -= 24;
    } else if (phase === "middle") {
      // Middle-overs plan: spin and control bowlers squeeze; keep frontline
      // death pace back where possible.
      if (isSpinBowlingStyle(style)) {
        score += isWristSpinStyle(style) ? 13 : 10;
      } else {
        score += 4;
      }
      if (p.role === "AR") score += 3;
      if (bail === 0) score += 2;
      if ((isCloser(p) || style === "pace") && bail >= 12) score -= 14;
      if (bail >= 18) score -= 22;
    } else {
      // Death plan: best specialist pace with overs left. Spread the closing
      // overs between the designated closers instead of exhausting one early.
      if (style === "pace") score += 16;
      else if (isSpinBowlingStyle(style)) {
        score -= isWristSpinStyle(style) ? 24 : 20;
      }
      if (p.role === "AR") score -= 7;
      if (isCloser(p)) score += 8;
      if (bail >= 18) score -= 10;
    }
    // Part-timers only in emergencies.
    if (!isBowlerRole(p.role)) score -= 30;
    score += rand(m) * 3.5;
    if (score > bestScore) {
      bestScore = score;
      bestId = p.id;
    }
  }
  return bestId;
}

function prepareBowlerForOver(m: MatchState, inn: InningsState): void {
  if (inn.closed) return;
  if (inn.balls % 6 !== 0) return;
  const userControls =
    inn.bowlingTeam === m.userTeam && !m.autoBowler && userParticipates(m);
  if (userControls) {
    inn.currentBowlerId = null;
    m.awaitingBowler = true;
    return;
  }
  m.awaitingBowler = false;
  const id = chooseAiBowler(m, inn);
  if (id) {
    assignBowler(m, inn, id);
  } else {
    finishInningsDraft(m, "allOut");
  }
}

/** User picks the bowler for the next over. */
export function selectBowler(match: MatchState, playerId: string): MatchState {
  const m = clone(match);
  if (m.stage !== "live" || !m.awaitingBowler) return m;
  const inn = currentInningsOf(m);
  if (!inn || inn.closed) return m;
  const ok = eligibleBowlers(m).some((p) => p.id === playerId);
  if (!ok) return m;
  assignBowler(m, inn, playerId);
  return m;
}

/* ------------------------------------------------------------------ */
/* batting order selection                                             */
/* ------------------------------------------------------------------ */

/** Batters yet to walk in for the current innings. */
export function availableBatters(match: MatchState): BatterCard[] {
  const inn = currentInningsOf(match);
  if (!inn || inn.closed) return [];
  return inn.batters.filter((b) => !b.batted && !b.out && !b.didNotBat);
}

function chooseOpenersDraft(
  m: MatchState,
  strikerIdx: number,
  nonStrikerIdx: number
): boolean {
  const inn = currentInningsOf(m);
  if (!inn || inn.closed) return false;
  if (strikerIdx === nonStrikerIdx) return false;
  const striker = inn.batters[strikerIdx];
  const nonStriker = inn.batters[nonStrikerIdx];
  if (!striker || !nonStriker) return false;
  if (
    striker.batted ||
    nonStriker.batted ||
    striker.out ||
    nonStriker.out ||
    striker.didNotBat ||
    nonStriker.didNotBat
  ) {
    return false;
  }
  striker.batted = true;
  nonStriker.batted = true;
  inn.strikerIdx = strikerIdx;
  inn.nonStrikerIdx = nonStrikerIdx;
  const next = nextAvailableBatterIdx(inn);
  inn.nextBatterIdx = next >= 0 ? next : inn.batters.length;
  m.awaitingBatter = false;
  m.batterPrompt = null;
  return true;
}

/**
 * Send the selected batter in for the batter who was just dismissed. The
 * dismissed batter's crease slot is the one still pointing at an out card (the
 * other slot holds the surviving batter, including after an over-end swap).
 */
function installNextBatterDraft(
  m: MatchState,
  inn: InningsState,
  cardIdx: number
): boolean {
  const card = inn.batters[cardIdx];
  if (!card || card.batted || card.out || card.didNotBat) return false;
  const strikerCard = inn.batters[inn.strikerIdx];
  const nonStrikerCard = inn.batters[inn.nonStrikerIdx];
  const slot = strikerCard?.out
    ? inn.strikerIdx
    : nonStrikerCard?.out
      ? inn.nonStrikerIdx
      : inn.strikerIdx;
  card.batted = true;
  if (slot === inn.nonStrikerIdx) inn.nonStrikerIdx = cardIdx;
  else inn.strikerIdx = cardIdx;
  const next = nextAvailableBatterIdx(inn);
  inn.nextBatterIdx = next >= 0 ? next : inn.batters.length;
  m.awaitingBatter = false;
  m.batterPrompt = null;
  return true;
}

/**
 * Safety net for simulated/auto-played balls: pick the next batter in the
 * batting order if the user has not made a choice yet.
 */
function autoResolveBatterPromptDraft(m: MatchState): void {
  if (!m.awaitingBatter) return;
  const inn = currentInningsOf(m);
  if (!inn || inn.closed) {
    m.awaitingBatter = false;
    m.batterPrompt = null;
    return;
  }
  if (m.batterPrompt === "openers") {
    const picks: number[] = [];
    for (let i = 0; i < inn.batters.length && picks.length < 2; i++) {
      const b = inn.batters[i];
      if (!b.batted && !b.out && !b.didNotBat) picks.push(i);
    }
    if (picks.length === 2 && chooseOpenersDraft(m, picks[0], picks[1])) {
      return;
    }
  } else if (m.batterPrompt === "next") {
    const idx = nextAvailableBatterIdx(inn);
    if (idx >= 0 && installNextBatterDraft(m, inn, idx)) return;
  }
  m.awaitingBatter = false;
  m.batterPrompt = null;
}

/** Choose the two opening batters; the striker faces the first ball. */
export function selectOpeners(
  match: MatchState,
  strikerId: string,
  nonStrikerId: string
): MatchState {
  const m = clone(match);
  if (
    m.stage !== "live" ||
    !m.awaitingBatter ||
    m.batterPrompt !== "openers"
  ) {
    return m;
  }
  const inn = currentInningsOf(m);
  if (
    !inn ||
    inn.closed ||
    !userParticipates(m) ||
    inn.battingTeam !== m.userTeam ||
    strikerId === nonStrikerId
  ) {
    return m;
  }
  const strikerIdx = inn.batters.findIndex((b) => b.playerId === strikerId);
  const nonStrikerIdx = inn.batters.findIndex(
    (b) => b.playerId === nonStrikerId
  );
  if (strikerIdx < 0 || nonStrikerIdx < 0) return m;
  chooseOpenersDraft(m, strikerIdx, nonStrikerIdx);
  return m;
}

/**
 * Auto-select the openers or next batter following the batting order when the
 * user has not chosen in time.
 */
export function autoSelectBatter(match: MatchState): MatchState {
  const m = clone(match);
  if (m.stage !== "live" || !m.awaitingBatter) return m;
  const inn = currentInningsOf(m);
  if (
    !inn ||
    inn.closed ||
    !userParticipates(m) ||
    inn.battingTeam !== m.userTeam
  ) {
    return m;
  }
  autoResolveBatterPromptDraft(m);
  return m;
}

/** Send in the chosen batter after a wicket. */
export function selectNextBatter(
  match: MatchState,
  playerId: string
): MatchState {
  const m = clone(match);
  if (
    m.stage !== "live" ||
    !m.awaitingBatter ||
    m.batterPrompt !== "next"
  ) {
    return m;
  }
  const inn = currentInningsOf(m);
  if (
    !inn ||
    inn.closed ||
    !userParticipates(m) ||
    inn.battingTeam !== m.userTeam
  ) {
    return m;
  }
  const idx = inn.batters.findIndex(
    (b) =>
      b.playerId === playerId && !b.batted && !b.out && !b.didNotBat
  );
  if (idx < 0) return m;
  installNextBatterDraft(m, inn, idx);
  return m;
}

/* ------------------------------------------------------------------ */
/* user tactics                                                        */
/* ------------------------------------------------------------------ */

export function setApproach(match: MatchState, approach: Approach): MatchState {
  const m = clone(match);
  if (m.stage === "live" || m.stage === "break") m.approach = approach;
  return m;
}

export function setField(match: MatchState, field: FieldSetting): MatchState {
  const m = clone(match);
  if (m.stage !== "live" && m.stage !== "break") return m;
  m.field = field;
  const balls = currentInningsOf(m)?.balls ?? 0;
  m.fieldMap = makeFieldMap(field, balls);
  return m;
}

export function setBowlingPlan(match: MatchState, plan: BowlingPlan): MatchState {
  const m = clone(match);
  if (m.stage === "live" || m.stage === "break") m.bowlingPlan = plan;
  return m;
}

export function cycleMatchFieldPost(match: MatchState, index: number): MatchState {
  const m = clone(match);
  if (m.stage !== "live" && m.stage !== "break") return m;
  ensureMatchTactics(m);
  const balls = currentInningsOf(m)?.balls ?? 0;
  m.fieldMap = cycleFieldPost(m.fieldMap!, index, balls);
  return m;
}

export function moveMatchFielder(
  match: MatchState,
  index: number,
  x: number,
  y: number,
  hand: "LHB" | "RHB"
): MatchState {
  const m = clone(match);
  if (m.stage !== "live" && m.stage !== "break") return m;
  ensureMatchTactics(m);
  const balls = currentInningsOf(m)?.balls ?? 0;
  m.fieldMap = moveFieldPlacement(m.fieldMap!, index, x, y, hand, balls);
  return m;
}

export function resetMatchField(match: MatchState): MatchState {
  const m = clone(match);
  if (m.stage !== "live" && m.stage !== "break") return m;
  const balls = currentInningsOf(m)?.balls ?? 0;
  m.fieldMap = makeFieldMap(m.field ?? "normal", balls);
  return m;
}

export function callTimeout(match: MatchState): MatchState {
  const m = clone(match);
  if (m.stage !== "live") return m;
  const inn = currentInningsOf(m);
  if (!inn || inn.closed) return m;
  ensureMatchTactics(m);
  const idx = m.currentInnings;
  if (m.timeoutsUsed![idx] || m.timeoutActive) return m;
  const userBatting = inn.battingTeam === m.userTeam;
  m.timeoutsUsed![idx] = true;
  m.timeoutActive = true;
  m.timeoutBallsLeft = 6;
  m.timeoutBy = userBatting ? "bat" : "bowl";
  pushEvent(m, {
    kind: "innings",
    over: Math.floor(inn.balls / 6) + 1,
    ballLabel: "TO",
    short: "TIMEOUT",
    text: userBatting
      ? `${teamName(m.userTeam)} take the strategic timeout. The batters regroup for the next six balls.`
      : `${teamName(m.userTeam)} take the strategic timeout. The field and plan are reset for the next six balls.`,
    scoreAfter: `${inn.runs}/${inn.wickets}`,
    big: true,
  });
  return m;
}

export function setAutoBowler(match: MatchState, auto: boolean): MatchState {
  const m = clone(match);
  m.autoBowler = auto;
  if (auto && m.stage === "live" && m.awaitingBowler) {
    const inn = currentInningsOf(m);
    if (inn && !inn.closed) {
      const id = chooseAiBowler(m, inn);
      if (id) assignBowler(m, inn, id);
    }
  }
  return m;
}

/* ------------------------------------------------------------------ */
/* impact player                                                       */
/* ------------------------------------------------------------------ */

export type ImpactWindow = "inningsStart" | "overEnd" | "wicket" | "break";

function scheduledOvers(): number {
  return MAX_BALLS / 6;
}

export function impactFeatureEnabled(): boolean {
  return scheduledOvers() >= IMPACT_RULES.minOversForImpact;
}

export function impactWindow(match: MatchState): ImpactWindow | null {
  if (!impactFeatureEnabled()) return null;
  if (match.stage === "complete") return null;
  // The Impact Player can be used in either innings, including the innings
  // break, at the start of an innings, the end of an over, or after a wicket.
  if (match.stage === "break") return "break";
  if (match.stage !== "live") return null;
  const inn = currentInningsOf(match);
  if (!inn || inn.closed) return null;
  if (inn.balls === 0) return "inningsStart";
  if (inn.balls % 6 === 0) return "overEnd";
  const last = inn.recentBalls[inn.recentBalls.length - 1];
  if (last?.kind === "wicket") return "wicket";
  return null;
}

function userSubstitutePool(match: MatchState): MatchPlayer[] {
  const pool = match.userSubstitutes?.length
    ? match.userSubstitutes
    : match.impactPlayer
      ? [match.impactPlayer]
      : [];
  return pool.slice(0, IMPACT_RULES.maxSubstitutes);
}

function playerFromMatch(match: MatchState, playerId: string): MatchPlayer | null {
  const pools = [
    match.homeXI,
    match.awayXI,
    match.userSubstitutes ?? [],
    match.opponentSubstitutes ?? [],
    match.impactPlayer ? [match.impactPlayer] : [],
    match.opponentImpactPlayer ? [match.opponentImpactPlayer] : [],
  ];
  for (const pool of pools) {
    const found = pool.find((p) => p.id === playerId);
    if (found) return found;
  }
  for (const inn of match.innings) {
    const batter = inn.batters.find((b) => b.playerId === playerId);
    if (batter) {
      const squad = seasonPlayer(playerId);
      if (squad) return toMatchPlayer(squad);
      return {
        id: batter.playerId,
        name: batter.name,
        role: batter.role,
        rating: batter.rating,
        price: 0,
        overseas: false,
        country: "",
      };
    }
  }
  const squad = seasonPlayer(playerId);
  return squad ? toMatchPlayer(squad) : null;
}

function replacedNameFromCommentary(
  match: MatchState,
  teamId: TeamId
): string | null {
  const short = teamShort(teamId);
  const event = [...match.commentary]
    .reverse()
    .find(
      (e) =>
        e.kind === "impact" &&
        e.text.includes(`for ${short}`) &&
        e.text.includes("replacing ")
    );
  const hit = event?.text.match(/replacing (.+)\.$/);
  return hit?.[1] ?? null;
}

export function impactSwapForTeam(
  match: MatchState,
  teamId: TeamId
): { incoming: MatchPlayer; outgoing: MatchPlayer | null; outgoingName: string | null } | null {
  const userSide = teamId === match.userTeam;
  const used = userSide ? match.impactUsed : match.opponentImpactUsed;
  const incoming = userSide ? match.impactPlayer : match.opponentImpactPlayer;
  if (!used || !incoming) return null;
  const replacedIds = userSide
    ? match.userReplacedIds ?? []
    : match.opponentReplacedIds ?? [];
  const outgoingId = replacedIds[replacedIds.length - 1];
  const outgoing = outgoingId ? playerFromMatch(match, outgoingId) : null;
  return {
    incoming,
    outgoing,
    outgoingName: outgoing?.name ?? replacedNameFromCommentary(match, teamId),
  };
}

export function impactIncomingCandidates(match: MatchState): MatchPlayer[] {
  if (match.impactUsed || !userParticipates(match)) return [];
  const xi = teamXI(match, match.userTeam);
  return userSubstitutePool(match).filter(
    (p) =>
      !xi.some((x) => x.id === p.id) &&
      !(match.userReplacedIds ?? []).includes(p.id) &&
      impactPlayerFitsXI(xi, p)
  );
}

function impactIncomingFor(
  match: MatchState,
  incomingId?: string
): MatchPlayer | null {
  const candidates = impactIncomingCandidates(match);
  if (incomingId) {
    return candidates.find((p) => p.id === incomingId) ?? null;
  }
  const preferred = match.impactPlayer
    ? candidates.find((p) => p.id === match.impactPlayer!.id)
    : undefined;
  return preferred ?? candidates[0] ?? null;
}

function creaseIds(inn: InningsState): Set<string> {
  const ids = new Set<string>();
  const striker = inn.batters[inn.strikerIdx];
  const nonStriker = inn.batters[inn.nonStrikerIdx];
  if (striker && !striker.out) ids.add(striker.playerId);
  if (nonStriker && !nonStriker.out) ids.add(nonStriker.playerId);
  return ids;
}

function outgoingLegal(
  match: MatchState,
  outgoing: MatchPlayer,
  incoming: MatchPlayer,
  teamId: TeamId,
  ignoreWindow = false
): boolean {
  const xi = teamXI(match, teamId);
  if (!impactSwapKeepsOverseasCap(xi, outgoing, incoming)) return false;
  if (!impactKeepsWicketkeeper(xi, outgoing, incoming)) return false;
  if (match.stage === "break" || match.stage === "ready") return true;
  const inn = currentInningsOf(match);
  if (!inn || inn.closed) return false;
  const window = impactWindow(match);
  if (!window && !ignoreWindow) return false;
  if (inn.battingTeam === teamId) {
    if (creaseIds(inn).has(outgoing.id)) return false;
    return true;
  }
  if (inn.bowlingTeam === teamId) {
    const midOver = inn.balls % 6 !== 0;
    if (midOver && outgoing.id === inn.currentBowlerId) return false;
    return true;
  }
  return false;
}

/**
 * Playing XI members who can be swapped out for an Impact Player.
 * Any XI player may leave, subject to the crease, current-bowler, overseas
 * and substitution-window rules.
 */
export function impactSwapCandidates(
  match: MatchState,
  incomingId?: string,
  opts?: { ignoreWindow?: boolean }
): MatchPlayer[] {
  if (match.impactUsed) return [];
  if (!userParticipates(match)) return [];
  if (
    !opts?.ignoreWindow &&
    !impactWindow(match) &&
    match.stage !== "break"
  ) {
    return [];
  }
  const incoming = impactIncomingFor(match, incomingId);
  if (!incoming) return [];
  const xi = teamXI(match, match.userTeam);
  return xi.filter((p) =>
    outgoingLegal(match, p, incoming, match.userTeam, opts?.ignoreWindow)
  );
}

function lowestRated(players: MatchPlayer[]): MatchPlayer | null {
  if (players.length === 0) return null;
  return players.reduce((low, p) => (p.rating < low.rating ? p : low), players[0]);
}

/**
 * Default outgoing-role preference for an Impact swap. A batting impact comes
 * in for a bowler, while a bowling impact replaces a batter; an all-rounder
 * follows what the side is doing in the live innings (or its toss scenario).
 */
function defaultReplacementScenario(
  match: MatchState,
  incoming: MatchPlayer | null
): ImpactScenario | null {
  if (incoming) {
    if (incoming.role === "BAT" || incoming.role === "WK") return "chase";
    if (incoming.role === "PACE" || incoming.role === "SPIN") return "defend";
  }
  if (match.stage === "live") {
    const inn = currentInningsOf(match);
    if (inn && !inn.closed) {
      if (inn.battingTeam === match.userTeam) return "chase";
      if (inn.bowlingTeam === match.userTeam) return "defend";
    }
  }
  return impactScenarioForTeam(match, match.userTeam);
}

/** Default XI player to swap out when the user does not pick one. */
export function defaultImpactReplaceId(
  match: MatchState,
  incomingId?: string,
  opts?: { ignoreWindow?: boolean }
): string | null {
  const candidates = impactSwapCandidates(match, incomingId, opts);
  if (candidates.length === 0) return null;
  const incoming = impactIncomingFor(match, incomingId);
  const scenario = defaultReplacementScenario(match, incoming);
  if (!scenario) return lowestRated(candidates)?.id ?? null;
  const bestPreference = Math.max(
    ...candidates.map((p) => replacementRolePreference(p.role, scenario))
  );
  const preferred = candidates.filter(
    (p) => replacementRolePreference(p.role, scenario) === bestPreference
  );
  const pool = preferred.length ? preferred : candidates;
  const yetToBat =
    match.stage === "live"
      ? pool.filter((p) => {
          const inn = currentInningsOf(match);
          if (!inn || inn.battingTeam !== match.userTeam) return true;
          const card = inn.batters.find((b) => b.playerId === p.id);
          return !card || !card.batted;
        })
      : pool;
  return lowestRated(yetToBat.length ? yetToBat : pool)?.id ?? null;
}

export function canActivateImpact(match: MatchState): boolean {
  if (match.impactUsed) return false;
  if (!userParticipates(match)) return false;
  if (!impactWindow(match)) return false;
  return (
    impactIncomingCandidates(match).length > 0 &&
    impactSwapCandidates(match).length > 0
  );
}

export function canQueueImpact(match: MatchState): boolean {
  if (match.impactUsed || !userParticipates(match)) return false;
  if (!impactFeatureEnabled()) return false;
  if (match.stage !== "live") return false;
  if (impactWindow(match)) return false;
  const inn = currentInningsOf(match);
  if (!inn || inn.closed) return false;
  return impactIncomingCandidates(match).some(
    (p) => impactSwapCandidates(match, p.id, { ignoreWindow: true }).length > 0
  );
}

/** User activates a substitute as Impact Player, swapping out `replacePlayerId`. */
export function activateImpact(
  match: MatchState,
  replacePlayerId?: string,
  incomingId?: string
): MatchState {
  const m = clone(match);
  return activateImpactDraft(m, replacePlayerId, incomingId);
}

/** Apply now if the window is open; otherwise queue until the over ends. */
export function requestImpact(
  match: MatchState,
  replacePlayerId: string,
  incomingId?: string
): MatchState {
  const m = clone(match);
  const incoming = impactIncomingFor(m, incomingId);
  if (!incoming) return m;
  if (canActivateImpact(m)) {
    return activateImpactDraft(m, replacePlayerId, incoming.id);
  }
  if (!canQueueImpact(m)) return m;
  // Queueing must still validate the outgoing player against the same rules
  // (named XI, overseas cap, not at the crease/current bowler) so a bad
  // request can never be accepted and left pending.
  const outgoingOk = impactSwapCandidates(m, incoming.id, {
    ignoreWindow: true,
  }).some((p) => p.id === replacePlayerId);
  if (!outgoingOk) return m;
  m.pendingImpact = { incomingId: incoming.id, outgoingId: replacePlayerId };
  m.eventSeq += 1;
  return m;
}

function freshBatterCard(player: MatchPlayer): BatterCard {
  return {
    playerId: player.id,
    name: player.name,
    role: player.role,
    rating: player.rating,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    batted: false,
    out: false,
  };
}

function lockedBatterIds(m: MatchState, teamId: TeamId): Set<string> {
  // Only the live innings can freeze batting slots. A finished first innings
  // must not pin the Impact Player to the outgoing No. 11 place at the break
  // or in the chase.
  if (m.stage !== "live") return new Set();
  const inn = currentInningsOf(m);
  if (!inn || inn.battingTeam !== teamId) return new Set();
  return new Set(
    inn.batters.filter((card) => card.batted).map((card) => card.playerId)
  );
}

function lastLockedIndex(xi: MatchPlayer[], lockedIds: Set<string>): number {
  let lastLocked = -1;
  for (let i = 0; i < xi.length; i++) {
    if (lockedIds.has(xi[i].id)) lastLocked = i;
  }
  return lastLocked;
}

function shouldBatAbove(
  teamId: TeamId,
  current: MatchPlayer,
  incoming: MatchPlayer
): boolean {
  const currentBand = battingBandRank(battingBandFor(teamId, current));
  const incomingBand = battingBandRank(battingBandFor(teamId, incoming));
  if (currentBand !== incomingBand) return currentBand < incomingBand;
  const currentPlan = battingPlanIndex(teamId, current.name);
  const incomingPlan = battingPlanIndex(teamId, incoming.name);
  if (currentPlan >= 0 && incomingPlan >= 0 && currentPlan !== incomingPlan) {
    return currentPlan < incomingPlan;
  }
  return current.rating >= incoming.rating;
}

/** If an opening slot is vacant, move the next designated opener up to open. */
function fillOpeningSlots(xi: MatchPlayer[], teamId: TeamId): void {
  for (let slot = 0; slot < 2 && slot < xi.length; slot++) {
    if (battingBandFor(teamId, xi[slot]) === "opener") continue;
    const nextOpener = xi.findIndex(
      (p, idx) => idx > slot && battingBandFor(teamId, p) === "opener"
    );
    if (nextOpener < 0) continue;
    const [opener] = xi.splice(nextOpener, 1);
    xi.splice(slot, 0, opener);
  }
}

/**
 * Place the Impact Player by batting band: openers open, or bat at 3 if two
 * openers are already in; middle order in the middle; lower middle below that.
 */
function placeImpactInBattingOrder(
  xi: MatchPlayer[],
  incomingId: string,
  lockedIds: Set<string>,
  teamId: TeamId
): void {
  const from = xi.findIndex((p) => p.id === incomingId);
  if (from < 0) return;
  const incoming = xi[from];
  xi.splice(from, 1);

  const floor = lastLockedIndex(xi, lockedIds) + 1;
  const band = battingBandFor(teamId, incoming);
  let insertAt = floor;

  if (band === "opener") {
    const openersLeft = xi.filter(
      (p) => battingBandFor(teamId, p) === "opener"
    ).length;
    if (openersLeft < 2 && floor <= 1) {
      insertAt = floor === 0 && xi[0] && battingBandFor(teamId, xi[0]) === "opener"
        ? 1
        : floor;
    } else {
      insertAt = Math.max(floor, 2);
    }
  } else {
    insertAt = Math.max(floor, band === "lower" ? floor : 2);
    for (let i = insertAt; i < xi.length; i++) {
      if (shouldBatAbove(teamId, xi[i], incoming)) insertAt = i + 1;
      else break;
    }
  }

  xi.splice(Math.min(insertAt, xi.length), 0, incoming);
  if (lockedIds.size === 0) fillOpeningSlots(xi, teamId);
}

function syncBattingCardsAfterImpact(
  inn: InningsState,
  battingXI: MatchPlayer[]
): void {
  const strikerId = inn.batters[inn.strikerIdx]?.playerId;
  const nonStrikerId = inn.batters[inn.nonStrikerIdx]?.playerId;
  const byId = new Map(inn.batters.map((card) => [card.playerId, card]));
  const batted = inn.batters.filter((card) => card.batted);
  const remaining: BatterCard[] = [];
  for (const player of battingXI) {
    if (batted.some((card) => card.playerId === player.id)) continue;
    const existing = byId.get(player.id);
    remaining.push(
      existing && !existing.batted ? existing : freshBatterCard(player)
    );
  }
  inn.batters = [...batted, ...remaining];

  const eligible = inn.batters.filter((card) => !card.didNotBat);
  if (eligible.length > 11) {
    for (let i = inn.batters.length - 1; i >= 0; i--) {
      const card = inn.batters[i];
      if (card.batted || card.didNotBat) continue;
      card.didNotBat = true;
      break;
    }
  }

  const strikerIdx = inn.batters.findIndex((card) => card.playerId === strikerId);
  const nonStrikerIdx = inn.batters.findIndex(
    (card) => card.playerId === nonStrikerId
  );
  if (strikerIdx >= 0) inn.strikerIdx = strikerIdx;
  if (nonStrikerIdx >= 0) inn.nonStrikerIdx = nonStrikerIdx;
  const next = inn.batters.findIndex((card) => !card.batted && !card.didNotBat);
  inn.nextBatterIdx = next >= 0 ? next : inn.batters.length;
}

function applyImpactSwapDraft(
  m: MatchState,
  teamId: TeamId,
  incoming: MatchPlayer,
  outgoingId: string
): boolean {
  const xi = teamXI(m, teamId);
  const xiIdx = xi.findIndex((p) => p.id === outgoingId);
  if (xiIdx < 0) return false;
  const outgoing = xi[xiIdx];
  if (!outgoingLegal(m, outgoing, incoming, teamId)) return false;
  const inn = currentInningsOf(m);
  xi[xiIdx] = { ...incoming };
  placeImpactInBattingOrder(xi, incoming.id, lockedBatterIds(m, teamId), teamId);
  if (inn && !inn.closed && inn.battingTeam === teamId) {
    syncBattingCardsAfterImpact(inn, xi);
  }
  if (inn && !inn.closed && inn.bowlingTeam === teamId) {
    // If the outgoing player was due to bowl (for example the AI had already
    // picked him for the next over), he must not deliver another ball or fall
    // back into the attack. Clear the current bowler so the next legal option
    // is chosen.
    if (inn.currentBowlerId === outgoingId) {
      inn.currentBowlerId = null;
      const card = inn.bowlers.find((b) => b.playerId === outgoingId);
      if (
        card &&
        card.balls === 0 &&
        card.runs === 0 &&
        card.wickets === 0 &&
        card.wides === 0 &&
        card.noBalls === 0
      ) {
        inn.bowlers = inn.bowlers.filter((b) => b.playerId !== outgoingId);
      }
      if (
        m.stage === "live" &&
        inn.bowlingTeam === m.userTeam &&
        !m.autoBowler &&
        userParticipates(m)
      ) {
        m.awaitingBowler = true;
      }
    }
  }
  if (teamId === m.userTeam) {
    m.impactUsed = true;
    m.impactPlayer = { ...incoming };
    m.userReplacedIds = [...(m.userReplacedIds ?? []), outgoingId];
    m.pendingImpact = null;
  } else {
    m.opponentImpactUsed = true;
    m.opponentImpactPlayer = { ...incoming };
    m.opponentReplacedIds = [...(m.opponentReplacedIds ?? []), outgoingId];
  }
  const balls = inn?.balls ?? 0;
  pushEvent(m, {
    kind: "impact",
    over: Math.floor(balls / 6) + (balls % 6 === 0 && balls > 0 ? 0 : 1) || 1,
    ballLabel: inn ? fmtOvers(balls) : "—",
    short: "IMPACT",
    text: `Impact Player: ${incoming.name} (${Math.round(incoming.rating)} OVR) comes into the match for ${teamShort(teamId)}, replacing ${outgoing.name}.`,
    scoreAfter: inn ? `${inn.runs}/${inn.wickets}` : "—",
    big: false,
  });
  return true;
}

function activateImpactDraft(
  m: MatchState,
  replacePlayerId?: string,
  incomingId?: string
): MatchState {
  if (!canActivateImpact(m)) return m;
  const incoming = impactIncomingFor(m, incomingId);
  if (!incoming) return m;
  const candidates = impactSwapCandidates(m, incoming.id);
  const replaceId = replacePlayerId ?? defaultImpactReplaceId(m, incoming.id);
  if (!replaceId || !candidates.some((p) => p.id === replaceId)) return m;
  applyImpactSwapDraft(m, m.userTeam, incoming, replaceId);
  return m;
}

function applyPendingImpactDraft(m: MatchState): void {
  const pending = m.pendingImpact;
  if (!pending) return;
  if (!canActivateImpact(m)) {
    // A queued request that can no longer be applied must not stay stuck as
    // "Queued" forever.
    m.pendingImpact = null;
    return;
  }
  activateImpactDraft(m, pending.outgoingId, pending.incomingId);
  if (m.pendingImpact) m.pendingImpact = null;
}

/* ------------------------------------------------------------------ */
/* AI impact player                                                    */
/* ------------------------------------------------------------------ */

/**
 * The CPU opponent nominates role-specific Impact Players for both toss
 * outcomes. He is brought in at the start of the second innings:
 *  - batting first (defend): a bowler replaces a batter for the defence;
 *  - bowling first (chase): a batter replaces a bowler for the chase.
 * The user can bring on any named substitute in either innings, so the CPU
 * holding its plan back does not block first-innings user swaps.
 */
function maybeActivateOpponentImpactDraft(
  m: MatchState,
  inn: InningsState
): void {
  if (m.opponentImpactUsed || !userParticipates(m)) return;
  if (!impactFeatureEnabled()) return;
  if (m.currentInnings !== 1) return;
  const opponent = opponentOfUser(m);
  const scenario = impactScenarioForTeam(m, opponent);
  const pool = (
    m.opponentSubstitutes?.length
      ? m.opponentSubstitutes
      : m.opponentImpactPlayer
        ? [m.opponentImpactPlayer]
        : []
  ).slice(0, IMPACT_RULES.maxSubstitutes);
  const xi = teamXI(m, opponent);
  const impact = defaultImpactFromSubs(
    pool,
    xi,
    scenario,
    m.opponentImpactPlayer?.id
  );
  if (!impact) return;
  if (!impactPlayerFitsXI(xi, impact)) return;
  if (xi.some((p) => p.id === impact.id)) return;

  const batting = inn.battingTeam === opponent;
  const crease = batting ? creaseIds(inn) : new Set<string>();
  let outgoing: MatchPlayer | null = null;
  for (const player of xi) {
    if (!outgoingLegal(m, player, impact, opponent)) continue;
    if (batting) {
      if (crease.has(player.id)) continue;
      const card = inn.batters.find((b) => b.playerId === player.id);
      if (card?.batted || card?.out || card?.didNotBat) continue;
    }
    if (!outgoing) {
      outgoing = player;
      continue;
    }
    const pref = scenario ? replacementRolePreference(player.role, scenario) : 0;
    const currentPref = scenario
      ? replacementRolePreference(outgoing.role, scenario)
      : 0;
    if (
      pref > currentPref ||
      (pref === currentPref && player.rating < outgoing.rating)
    ) {
      outgoing = player;
    }
  }
  if (!outgoing) return;
  applyImpactSwapDraft(m, opponent, impact, outgoing.id);
}

/* ------------------------------------------------------------------ */
/* AI tactics                                                          */
/* ------------------------------------------------------------------ */

function aiBattingApproach(m: MatchState, inn: InningsState): Approach {
  const ballsLeft = MAX_BALLS - inn.balls;
  const wktsLeft = WICKETS_ALL_OUT - inn.wickets;

  if (m.target != null) {
    const need = m.target - inn.runs;
    if (need <= 0 || ballsLeft <= 0) return "normal";
    const rrr = (need / ballsLeft) * 6;
    if (wktsLeft <= 3) return rrr > 12 ? "attack" : "steady";
    if (rrr >= 10.4) return wktsLeft >= 5 ? "attack" : "normal";
    if (rrr >= 8.8) return wktsLeft >= 6 ? "attack" : "normal";
    if (rrr <= 6.6 && wktsLeft >= 4) return "steady";
    return "normal";
  }

  const over = Math.floor(inn.balls / 6);
  if (over < 6) {
    if (inn.wickets >= 3) return "steady";
    if (over >= 3 && inn.wickets <= 1) return "attack";
    return "normal";
  }
  if (over < 16) {
    if (inn.wickets >= 7) return "normal";
    if (inn.wickets >= 5) return "steady";
    if (inn.wickets <= 3 && over >= 11) return "attack";
    return "normal";
  }
  return inn.wickets >= 8 ? "normal" : "attack";
}

function aiFieldSetting(m: MatchState, inn: InningsState): FieldSetting {
  ensureMatchTactics(m);
  const ballsLeft = MAX_BALLS - inn.balls;
  const wktsLeft = WICKETS_ALL_OUT - inn.wickets;
  const over = Math.floor(inn.balls / 6);
  const spinTrack = (m.pitch?.spin ?? 0.5) >= 0.58;

  if (m.target != null) {
    const need = m.target - inn.runs;
    const rrr = ballsLeft > 0 ? (need / ballsLeft) * 6 : 99;
    if (rrr >= 11.4) return over >= 16 ? "death" : "defend";
    if (rrr <= 7.2) return over < 6 ? "powerplay" : "attack";
    if (wktsLeft <= 4) return "attack";
  }
  if (over < 6) return wktsLeft >= 7 ? "powerplay" : "attack";
  if (over < 16) {
    if (wktsLeft <= 4) return "attack";
    return spinTrack ? "spin" : "ring";
  }
  return "death";
}

/* ------------------------------------------------------------------ */
/* ball outcome model                                                  */
/* ------------------------------------------------------------------ */

interface DismissalOutcome {
  type: string;
  text: string;
  headline: string;
  creditsBowler: boolean;
  fielder?: MatchPlayer;
}

function dismissalFor(
  m: MatchState,
  batter: BatterCard,
  bowler: BowlerCard,
  bowlingXI: MatchPlayer[]
): DismissalOutcome {
  const keeperMP = bowlingXI.find((p) => p.role === "WK") ?? null;
  const bowlerMP = bowlingXI.find((p) => p.id === bowler.playerId) ?? null;
  const keeper = keeperMP?.name ?? "the keeper";
  const fielders = bowlingXI.filter((p) => p.id !== bowler.playerId);
  const fielderMP = fielders.length ? pickOne(m, fielders) : keeperMP;
  const fielder = fielderMP?.name ?? keeper;

  let table: Array<{ type: string; w: number }>;
  if (bowler.role === "SPIN") {
    table = [
      { type: "bowled", w: 24 },
      { type: "caught", w: 30 },
      { type: "lbw", w: 19 },
      { type: "stumped", w: 15 },
      { type: "caught-bowled", w: 5 },
      { type: "run-out", w: 7 },
    ];
  } else if (bowler.role === "PACE" || bowler.role === "AR") {
    table = [
      { type: "bowled", w: 32 },
      { type: "caught", w: 34 },
      { type: "lbw", w: 10 },
      { type: "caught-behind", w: 11 },
      { type: "caught-bowled", w: 6 },
      { type: "run-out", w: 7 },
    ];
  } else {
    table = [
      { type: "caught", w: 46 },
      { type: "bowled", w: 24 },
      { type: "lbw", w: 13 },
      { type: "run-out", w: 17 },
    ];
  }
  const type =
    table[
      weightedIndex(
        table.map((t) => t.w),
        rand(m)
      )
    ].type;

  switch (type) {
    case "bowled":
      return {
        type,
        text: `b ${bowler.name}`,
        headline: pickOne(m, [
          `${bowler.name} knocks over ${batter.name}! Clean bowled.`,
          `Through the gate — ${batter.name} is bowled by ${bowler.name}.`,
          `Timber! ${bowler.name} crashes into the stumps.`,
        ]),
        creditsBowler: true,
      };
    case "caught":
      return {
        type,
        text: `c ${fielder} b ${bowler.name}`,
        headline: pickOne(m, [
          `${batter.name} holes out — ${fielder} takes it cleanly!`,
          `Up in the air and taken! ${fielder} holds on off ${bowler.name}.`,
          `Straight to ${fielder}! ${batter.name} falls to ${bowler.name}.`,
        ]),
        creditsBowler: true,
        fielder: fielderMP ?? undefined,
      };
    case "caught-behind":
      return {
        type,
        text: `c ${keeper} b ${bowler.name}`,
        headline: pickOne(m, [
          `Edged and taken behind! ${keeper} pouches it off ${bowler.name}.`,
          `${batter.name} feathers it through to ${keeper} — gone!`,
        ]),
        creditsBowler: true,
        fielder: keeperMP ?? undefined,
      };
    case "lbw":
      return {
        type,
        text: `lbw b ${bowler.name}`,
        headline: pickOne(m, [
          `Trapped in front! ${batter.name} lbw b ${bowler.name}.`,
          `Dead in front — the finger goes up! ${bowler.name} gets his man.`,
        ]),
        creditsBowler: true,
      };
    case "stumped":
      return {
        type,
        text: `st ${keeper} b ${bowler.name}`,
        headline: pickOne(m, [
          `Sharp work behind the stumps — ${batter.name} is stumped off ${bowler.name}!`,
          `Beaten in the flight and ${keeper} whips the bails off!`,
        ]),
        creditsBowler: true,
        fielder: keeperMP ?? undefined,
      };
    case "caught-bowled":
      return {
        type,
        text: `c & b ${bowler.name}`,
        headline: pickOne(m, [
          `${bowler.name} takes it himself! ${batter.name} c & b.`,
          `Leading edge and ${bowler.name} dives to take the return catch!`,
        ]),
        creditsBowler: true,
        fielder: bowlerMP ?? undefined,
      };
    default:
      return {
        type: "run-out",
        text: `run out (${fielder})`,
        headline: pickOne(m, [
          `Mix-up! ${batter.name} is run out by ${fielder}.`,
          `Direct hit! ${fielder} catches ${batter.name} short of the crease.`,
        ]),
        creditsBowler: false,
        fielder: fielderMP ?? undefined,
      };
  }
}

function deliverBall(m: MatchState, inn: InningsState): void {
  if (inn.closed || m.stage !== "live") return;
  if (m.awaitingBatter) autoResolveBatterPromptDraft(m);
  const battingXI = teamXI(m, inn.battingTeam);
  const bowlingXI = teamXI(m, inn.bowlingTeam);
  const striker = inn.batters[inn.strikerIdx];
  if (!striker || striker.out) {
    // repair in case a loaded state ever points at an out batter
    const alive = inn.batters.findIndex((b) => !b.out && b.batted);
    if (alive >= 0) inn.strikerIdx = alive;
    else {
      finishInningsDraft(m, "allOut");
      return;
    }
  }
  const batter = inn.batters[inn.strikerIdx];
  const bowlerMP =
    bowlingXI.find((p) => p.id === inn.currentBowlerId) ??
    bowlingXI[0];
  if (!bowlerMP) {
    finishInningsDraft(m, "allOut");
    return;
  }
  const bowler = ensureBowlerCard(inn, bowlerMP);
  inn.currentBowlerId = bowlerMP.id;

  // clear last over's chips when the first delivery of a new over arrives
  if (inn.balls > 0 && inn.balls % 6 === 0) inn.recentBalls = [];

  const overIdx = Math.floor(inn.balls / 6);
  if (inn.overRuns.length <= overIdx) {
    inn.overRuns.push(0);
    inn.overWickets.push(false);
  }
  if (!Array.isArray(inn.overBowlers)) inn.overBowlers = [];
  inn.overBowlers[overIdx] = bowlerMP.id;
  const overNumber = overIdx + 1;
  const ballLabel = fmtOvers(inn.balls + 1);
  const userBatting = inn.battingTeam === m.userTeam && userParticipates(m);
  const userBowling = inn.bowlingTeam === m.userTeam && userParticipates(m);
  const approach: Approach = userBatting
    ? m.approach
    : aiBattingApproach(m, inn);
  const field: FieldSetting = userBowling ? m.field : aiFieldSetting(m, inn);
  const phase: "pp" | "middle" | "death" =
    inn.balls < 36 ? "pp" : inn.balls < 90 ? "middle" : "death";

  ensureMatchTactics(m);
  maybeAiTimeout(m, inn);
  if (inn.balls > 0 && inn.balls % 6 === 0) refreshFieldForPhase(m, inn);
  const userPlan: BowlingPlan = userBowling
    ? m.bowlingPlan ?? "stock"
    : aiBowlingPlan(bowlerMP, inn.balls, m.pitch);
  if (!userBowling) m.bowlingPlan = userPlan;
  const activeFieldMap = userBowling
    ? m.fieldMap ?? makeFieldMap(field, inn.balls)
    : makeFieldMap(field, inn.balls);

  const batterMP = teamXI(m, inn.battingTeam).find(
    (p) => p.id === batter.playerId
  );
  const batApt = battingAptitude(
    batterMP ?? { role: batter.role, rating: batter.rating },
    batterMP ? liveRating(m, batterMP) : batter.rating
  );
  const bowlApt = bowlingAptitude(bowlerMP, liveRating(m, bowlerMP));
  const z = (batApt - bowlApt) / 22;

  const scoreAfter = () => `${inn.runs}/${inn.wickets}`;

  function noteBall(
    kind: BallKind,
    short: string,
    text: string,
    chip: BallChip,
    opts?: { big?: boolean; detail?: string; label?: string }
  ): void {
    inn.recentBalls.push(chip);
    pushEvent(m, {
      kind,
      over: overNumber,
      ballLabel: opts?.label ?? ballLabel,
      short,
      text,
      detail: opts?.detail,
      scoreAfter: scoreAfter(),
      batter: batter.name,
      bowler: bowler.name,
      big: opts?.big,
    });
  }

  /* ----------------------- extras ----------------------- */
  const specialist = bowlerMP.role === "PACE" || bowlerMP.role === "SPIN";
  const bowlerAccuracy = (bowlApt - 60) / 40;
  const planWide = planWeights(userPlan, bowlerMP, inn.balls).wide;
  const wideProb =
    (specialist ? 0.038 : bowlerMP.role === "AR" ? 0.048 : 0.07) *
    (phase === "death" ? 1.25 : 1) *
    (1 - Math.max(-0.3, Math.min(0.6, bowlerAccuracy)) * 0.35) *
    planWide;
  const noBallProb =
    (specialist ? 0.008 : 0.014) * (phase === "death" ? 1.3 : 1);
  const extraRoll = rand(m);

  if (extraRoll < wideProb) {
    inn.runs += 1;
    inn.extras += 1;
    inn.wides += 1;
    inn.overRuns[overIdx] += 1;
    inn.partnershipRuns += 1;
    bowler.runs += 1;
    bowler.wides += 1;
    noteBall(
      "extra",
      "wd",
      pickOne(m, [
        `${bowler.name} sprays it down the leg side — wide.`,
        `Too wide outside off, the umpire signals a wide.`,
        `${bowler.name} loses his radar, one extra run.`,
      ]),
      { label: "wd", kind: "extra" },
      { detail: "Wide" }
    );
    bumpMomentum(m, 0.4);
    checkInningsEndAfterDelivery(m, inn, false);
    return;
  }
  if (extraRoll < wideProb + noBallProb) {
    inn.runs += 1;
    inn.extras += 1;
    inn.noBalls += 1;
    inn.overRuns[overIdx] += 1;
    inn.partnershipRuns += 1;
    bowler.runs += 1;
    bowler.noBalls += 1;
    noteBall(
      "extra",
      "nb",
      pickOne(m, [
        `No ball! ${bowler.name} oversteps.`,
        `Front foot over the line — no ball called.`,
      ]),
      { label: "nb", kind: "extra" },
      { detail: "No ball" }
    );
    bumpMomentum(m, 0.5);
    checkInningsEndAfterDelivery(m, inn, false);
    return;
  }

  /* ----------------------- outcome weights ----------------------- */
  const [W_DOT, W_ONE, W_TWO, W_THREE, W_FOUR, W_SIX, W_WICKET] = [0, 1, 2, 3, 4, 5, 6];
  const w: number[] = [0, 0, 0, 0, 0, 0, 0];
  w[W_DOT] = 30.5;
  w[W_ONE] = 37.5;
  w[W_TWO] = 8;
  w[W_THREE] = 0.55;
  w[W_FOUR] = 12.8;
  w[W_SIX] = 5.8;
  w[W_WICKET] = 3.8;

  // player quality differential
  w[W_FOUR] *= Math.exp(0.42 * z);
  w[W_SIX] *= Math.exp(0.52 * z);
  w[W_ONE] *= Math.exp(0.08 * z);
  w[W_TWO] *= Math.exp(0.14 * z);
  w[W_DOT] *= Math.exp(-0.32 * z);
  w[W_WICKET] *= Math.exp(-0.5 * z);

  // match phase
  if (phase === "pp") {
    w[W_FOUR] *= 1.12;
    w[W_SIX] *= 0.95;
    w[W_WICKET] *= 1.08;
  } else if (phase === "middle") {
    w[W_FOUR] *= 0.9;
    w[W_SIX] *= 0.96;
    w[W_WICKET] *= 0.95;
    w[W_DOT] *= 1.05;
  } else {
    w[W_FOUR] *= 1.12;
    w[W_SIX] *= 1.5;
    w[W_WICKET] *= 1.35;
    w[W_DOT] *= 0.95;
  }

  // batting approach
  if (approach === "steady") {
    w[W_FOUR] *= 0.72;
    w[W_SIX] *= 0.55;
    w[W_WICKET] *= 0.72;
    w[W_DOT] *= 1.12;
    w[W_ONE] *= 1.12;
    w[W_TWO] *= 1.05;
  } else if (approach === "attack") {
    w[W_FOUR] *= 1.28;
    w[W_SIX] *= 1.75;
    w[W_WICKET] *= 1.48;
    w[W_DOT] *= 1.08;
    w[W_ONE] *= 0.86;
    w[W_TWO] *= 0.9;
  }

  // fielding plan + placed fielders
  if (field === "defend" || field === "death") {
    w[W_FOUR] *= 0.82;
    w[W_SIX] *= 0.82;
    w[W_WICKET] *= 0.82;
    w[W_ONE] *= 1.1;
    w[W_TWO] *= 1.05;
  } else if (field === "attack" || field === "powerplay") {
    w[W_FOUR] *= 1.18;
    w[W_SIX] *= 1.16;
    w[W_WICKET] *= 1.22;
    w[W_ONE] *= 0.94;
    w[W_DOT] *= 1.02;
  }
  const placed = fieldEffect(activeFieldMap, inn.balls);
  w[W_FOUR] *= placed.four;
  w[W_SIX] *= placed.six;
  w[W_WICKET] *= placed.wicket;
  w[W_ONE] *= placed.one;

  const pitchFx = pitchWeights(m.pitch, bowlerMP, m.currentInnings);
  w[W_FOUR] *= pitchFx.four;
  w[W_SIX] *= pitchFx.six;
  w[W_WICKET] *= pitchFx.wicket;
  w[W_DOT] *= pitchFx.dot;

  const vs = matchupWeights(batter, bowlerMP);
  w[W_FOUR] *= vs.four;
  w[W_SIX] *= vs.six;
  w[W_WICKET] *= vs.wicket;
  w[W_DOT] *= vs.dot;

  const planFx = planWeights(userPlan, bowlerMP, inn.balls);
  w[W_FOUR] *= planFx.four;
  w[W_SIX] *= planFx.six;
  w[W_WICKET] *= planFx.wicket;
  w[W_DOT] *= planFx.dot;

  const mom = m.momentum ?? 0;
  if (mom >= 12) {
    w[W_FOUR] *= 1.06;
    w[W_SIX] *= 1.08;
    w[W_WICKET] *= 0.94;
  } else if (mom <= -12) {
    w[W_DOT] *= 1.08;
    w[W_WICKET] *= 1.08;
    w[W_FOUR] *= 0.94;
  }

  if (m.timeoutActive) {
    if (m.timeoutBy === "bat") {
      w[W_WICKET] *= 0.8;
      w[W_SIX] *= 0.92;
    } else if (m.timeoutBy === "bowl") {
      w[W_DOT] *= 1.12;
      w[W_SIX] *= 0.86;
      w[W_FOUR] *= 0.92;
    }
  }

  // batter settling in
  if (batter.balls < 4) {
    w[W_WICKET] *= 1.18;
    w[W_FOUR] *= 0.9;
    w[W_SIX] *= 0.85;
  } else if (batter.balls >= 18) {
    w[W_FOUR] *= 1.08;
    w[W_SIX] *= 1.1;
    w[W_DOT] *= 0.95;
  }

  // chase pressure: wickets in hand / asking rate slightly lifts risk
  if (m.target != null) {
    const ballsLeft = MAX_BALLS - inn.balls;
    const need = m.target - inn.runs;
    if (ballsLeft > 0) {
      const rrr = (need / ballsLeft) * 6;
      if (rrr > 12) w[W_WICKET] *= 1.12;
      if (WICKETS_ALL_OUT - inn.wickets <= 1) w[W_WICKET] *= 0.85;
    }
  }

  const outcome = weightedIndex(w, rand(m));

  /* ----------------------- wicket ----------------------- */
  if (outcome === W_WICKET) {
    const d = dismissalFor(m, batter, bowler, bowlingXI);
    const catchType =
      d.type === "caught" ||
      d.type === "caught-behind" ||
      d.type === "caught-bowled";
    if (catchType) {
      const base =
        d.type === "caught-behind"
          ? 0.12
          : d.type === "caught-bowled"
            ? 0.05
            : 0.1;
      const skill = d.fielder ? fieldingAptitude(d.fielder) - 70 : 0;
      const fieldFactor =
        field === "attack" || field === "powerplay"
          ? 1.15
          : field === "defend" || field === "death"
            ? 0.9
            : 1;
      const dropChance = Math.max(
        0.02,
        Math.min(0.2, (base - skill * 0.0022) * fieldFactor)
      );
      if (fieldingRoll(m, 101) < dropChance) {
        const droppedRuns = d.type === "caught-behind" ? 0 : 1;
        const fielderName = d.fielder?.name ?? "The fielder";
        inn.balls += 1;
        batter.balls += 1;
        bowler.balls += 1;
        inn.partnershipBalls += 1;
        inn.runs += droppedRuns;
        batter.runs += droppedRuns;
        bowler.runs += droppedRuns;
        inn.partnershipRuns += droppedRuns;
        inn.overRuns[overIdx] += droppedRuns;
        if (droppedRuns % 2 === 1) {
          const tmp = inn.strikerIdx;
          inn.strikerIdx = inn.nonStrikerIdx;
          inn.nonStrikerIdx = tmp;
        }
        noteBall(
          "fielding",
          droppedRuns ? "1" : "•",
          `DROPPED! ${fielderName} puts down ${batter.name}${
            droppedRuns ? " — they scamper through for one" : ""
          }.`,
          { label: droppedRuns ? "1" : "•", kind: "fielding" },
          {
            big: true,
            detail: `Dropped catch by ${fielderName} off ${bowler.name}`,
          }
        );
        bumpMomentum(m, 2.2);
        tickTimeout(m);
        checkInningsEndAfterDelivery(m, inn, true);
        return;
      }
    }
    const wasLegal = true;
    inn.balls += 1;
    batter.balls += 1;
    bowler.balls += 1;
    inn.partnershipBalls += 1;
    if (d.creditsBowler) bowler.wickets += 1;
    inn.wickets += 1;
    batter.out = true;
    batter.dismissal = d.text;
    inn.overWickets[overIdx] = true;
    inn.fallOfWickets.push({
      score: inn.runs,
      over: fmtOvers(inn.balls),
      player: batter.name,
    });
    inn.partnershipRuns = 0;
    inn.partnershipBalls = 0;

    const incomingIdx = nextAvailableBatterIdx(inn);
    const hasIncoming =
      inn.wickets < WICKETS_ALL_OUT && incomingIdx >= 0;
    noteBall(
      "wicket",
      "W",
      d.headline,
      { label: "W", kind: "wicket" },
      { big: true, detail: `${batter.name} ${d.text}` }
    );
    if (userBatting) {
      // The user picks who comes in next once the delivery is fully processed.
      bumpMomentum(m, -6.2);
      tickTimeout(m);
      if (wasLegal) checkInningsEndAfterDelivery(m, inn, true);
      if (m.stage === "live" && !inn.closed && hasIncoming) {
        m.awaitingBatter = true;
        m.batterPrompt = "next";
      }
      return;
    }
    const incoming = hasIncoming ? inn.batters[incomingIdx] : null;
    if (incoming) {
      incoming.batted = true;
      inn.strikerIdx = incomingIdx;
      inn.nextBatterIdx = incomingIdx + 1;
    }
    bumpMomentum(m, -6.2);
    tickTimeout(m);
    if (wasLegal) checkInningsEndAfterDelivery(m, inn, true);
    return;
  }

  /* ----------------------- runs / dot ----------------------- */
  const runValues = [0, 1, 2, 3, 4, 6];
  let runs = runValues[outcome];
  let misfieldBy: MatchPlayer | null = null;
  if (runs <= 2) {
    const misfieldBase =
      field === "attack" || field === "powerplay"
        ? 0.06
        : field === "defend" || field === "death"
          ? 0.035
          : 0.045;
    if (fieldingRoll(m, 202) < misfieldBase) {
      const fielders = bowlingXI.filter((p) => p.id !== bowler.playerId);
      const fielder = fielders.length
        ? fielders[
            Math.floor(fieldingRoll(m, 203) * fielders.length) % fielders.length
          ]
        : null;
      if (fielder) {
        runs += 1;
        misfieldBy = fielder;
      }
    }
  }
  const prevBatterRuns = batter.runs;
  const prevTeamRuns = inn.runs;

  inn.balls += 1;
  batter.balls += 1;
  bowler.balls += 1;
  inn.partnershipBalls += 1;
  inn.runs += runs;
  batter.runs += runs;
  bowler.runs += runs;
  inn.partnershipRuns += runs;
  inn.overRuns[overIdx] += runs;
  if (runs === 4) batter.fours += 1;
  if (runs === 6) batter.sixes += 1;

  if (misfieldBy) {
    const fielderName = misfieldBy.name;
    noteBall(
      "fielding",
      `${runs}`,
      pickOne(m, [
        `Misfield! ${fielderName} lets it slip and they take ${runs === 1 ? "a single" : runs === 2 ? "two" : "three"}.`,
        `Sloppy fielding from ${fielderName} — an extra run for ${batter.name}.`,
        `${fielderName} fumbles it in the field, ${batter.name} picks up ${runs} run${runs === 1 ? "" : "s"}.`,
      ]),
      { label: `${runs}`, kind: "fielding" },
      { big: true, detail: `Misfield by ${fielderName}` }
    );
  } else if (outcome === W_DOT) {
    const templates =
      phase === "death"
        ? [
            `${bowler.name} nails the yorker, ${batter.name} digs it out. No run.`,
            `Dot ball — ${bowler.name} keeps it full and straight.`,
            `${batter.name} swings and misses! Dot ball.`,
            `Straight to the fielder — no run.`,
          ]
        : [
            `Dot ball — ${bowler.name} beats ${batter.name} outside off.`,
            `${batter.name} defends ${bowler.name} back down the pitch.`,
            `No run. Tight line from ${bowler.name}.`,
            `${batter.name} pushes it to cover, no run there.`,
            `Good length from ${bowler.name}, ${batter.name} blocks.`,
          ];
    noteBall("dot", "•", pickOne(m, templates), { label: "•", kind: "dot" });
  } else if (runs === 4) {
    noteBall(
      "four",
      "4",
      pickOne(m, [
        `FOUR! ${batter.name} finds the gap through covers.`,
        `Cracking shot — ${batter.name} drives ${bowler.name} to the fence.`,
        `${batter.name} pierces the field, four runs.`,
        `Short and wide from ${bowler.name}, ${batter.name} cuts it for four.`,
        `FOUR! Fine timing from ${batter.name} down the ground.`,
      ]),
      { label: "4", kind: "four" },
      { big: true, detail: `4 runs off ${bowler.name}` }
    );
  } else if (runs === 6) {
    noteBall(
      "six",
      "6",
      pickOne(m, [
        `${batter.name} launches ${bowler.name} over long-on for SIX!`,
        `SIX! ${batter.name} clears the ropes with ease.`,
        `That's massive — ${batter.name} deposits ${bowler.name} into the stands!`,
        `${bowler.name} drops it short and ${batter.name} pulls it for six!`,
        `Clean strike! ${batter.name} sends it sailing over cow corner.`,
      ]),
      { label: "6", kind: "six" },
      { big: true, detail: `6 runs off ${bowler.name}` }
    );
  } else if (runs === 1) {
    noteBall(
      "run",
      "1",
      pickOne(m, [
        `${batter.name} works ${bowler.name} into the leg side for one.`,
        `Push and run — single for ${batter.name}.`,
        `${batter.name} taps it to cover and takes one.`,
        `Inside edge, they scamper through for a single.`,
      ]),
      { label: "1", kind: "run" }
    );
  } else if (runs === 2) {
    noteBall(
      "run",
      "2",
      pickOne(m, [
        `Good running! ${batter.name} comes back for two.`,
        `Placed into the deep, two runs for ${batter.name}.`,
        `${batter.name} clips it into the gap and they take two.`,
      ]),
      { label: "2", kind: "run" }
    );
  } else if (runs === 3) {
    noteBall(
      "run",
      "3",
      pickOne(m, [
        `Into the deep and they run three! ${batter.name} keeps the scoreboard moving.`,
        `Three runs for ${batter.name} — excellent running.`,
      ]),
      { label: "3", kind: "run" }
    );
  } else {
    noteBall("run", "•", `${batter.name} defends solidly.`, {
      label: "•",
      kind: "dot",
    });
  }

  /* ----------------------- milestones ----------------------- */
  for (const mark of [50, 100]) {
    if (prevBatterRuns < mark && batter.runs >= mark) {
      pushEvent(m, {
        kind: "milestone",
        over: overNumber,
        ballLabel,
        short: `${mark}`,
        text: `${mark === 100 ? "CENTURY" : "FIFTY"}! ${batter.name} reaches ${mark} off ${batter.balls} balls.`,
        detail: `${teamShort(inn.battingTeam)} ${inn.runs}/${inn.wickets}`,
        scoreAfter: scoreAfter(),
        batter: batter.name,
        big: true,
      });
    }
  }
  for (const mark of [50, 100, 150, 200]) {
    if (prevTeamRuns < mark && inn.runs >= mark) {
      pushEvent(m, {
        kind: "milestone",
        over: overNumber,
        ballLabel,
        short: `${mark}`,
        text: `${teamName(inn.battingTeam)} bring up ${mark} in ${fmtOvers(inn.balls)} overs.`,
        scoreAfter: scoreAfter(),
        big: mark >= 100,
      });
    }
  }

  if (runs % 2 === 1) {
    const tmp = inn.strikerIdx;
    inn.strikerIdx = inn.nonStrikerIdx;
    inn.nonStrikerIdx = tmp;
  }

  bumpMomentum(
    m,
    runs === 0 ? -1.3 : runs === 1 ? 0.35 : runs === 2 ? 1.1 : runs === 3 ? 1.6 : runs === 4 ? 3.1 : 4.4
  );
  tickTimeout(m);
  checkInningsEndAfterDelivery(m, inn, true);
}

function checkInningsEndAfterDelivery(
  m: MatchState,
  inn: InningsState,
  legal: boolean
): void {
  if (legal && inn.balls > 0 && inn.balls % 6 === 0) {
    const overIdx = Math.floor((inn.balls - 1) / 6);
    const overNumber = Math.floor((inn.balls - 1) / 6) + 1;
    const runsThisOver = inn.overRuns[overIdx] ?? 0;
    const wicketsThisOver = inn.overWickets[overIdx] ? 1 : 0;
    if (inn.currentBowlerId) inn.lastOverBowlerId = inn.currentBowlerId;
    pushEvent(m, {
      kind: "over",
      over: overNumber,
      ballLabel: fmtOvers(inn.balls),
      short: `END ${overNumber}`,
      text: `End of over ${overNumber}: ${inn.runs}/${inn.wickets}. ${runsThisOver} run${runsThisOver === 1 ? "" : "s"}${wicketsThisOver ? ", 1 wicket" : ""} from the over.`,
      scoreAfter: `${inn.runs}/${inn.wickets}`,
    });
  }

  const chaseDone = m.target != null && inn.runs >= m.target;
  const allOut = inn.wickets >= WICKETS_ALL_OUT;
  const oversDone = inn.balls >= MAX_BALLS;

  if (chaseDone || allOut || oversDone) {
    const reason = chaseDone ? "target" : allOut ? "allOut" : "overs";
    finishInningsDraft(m, reason);
    return;
  }

  if (legal && inn.balls % 6 === 0) {
    // swap ends after a completed over
    const tmp = inn.strikerIdx;
    inn.strikerIdx = inn.nonStrikerIdx;
    inn.nonStrikerIdx = tmp;
    applyPendingImpactDraft(m);
    prepareBowlerForOver(m, inn);
  }
}

function nextAvailableBatterIdx(inn: InningsState): number {
  for (let i = 0; i < inn.batters.length; i++) {
    const b = inn.batters[i];
    if (!b.batted && !b.out && !b.didNotBat) return i;
  }
  return -1;
}

function finishInningsDraft(m: MatchState, reason?: InningsState["closeReason"]): void {
  const inn = m.innings[m.currentInnings];
  if (!inn || inn.closed) return;
  inn.closed = true;
  inn.closeReason =
    reason ??
    (inn.wickets >= WICKETS_ALL_OUT
      ? "allOut"
      : m.target != null && inn.runs >= m.target
        ? "target"
        : "overs");
  m.awaitingBowler = false;
  m.awaitingBatter = false;
  m.batterPrompt = null;

  if (m.currentInnings === 0) {
    m.target = inn.runs + 1;
    m.stage = "break";
    pushEvent(m, {
      kind: "innings",
      over: Math.ceil(inn.balls / 6),
      ballLabel: fmtOvers(inn.balls),
      short: "INNINGS BREAK",
      text: `Innings break: ${teamName(inn.battingTeam)} ${inn.runs}/${inn.wickets} (${fmtOvers(inn.balls)} overs). ${teamName(inn.bowlingTeam)} need ${m.target} to win.`,
      scoreAfter: `${inn.runs}/${inn.wickets}`,
      big: true,
    });
    return;
  }

  const firstInnings = m.innings[0];
  if (firstInnings && inn.runs === firstInnings.runs) {
    setupSuperOverDraft(m);
    return;
  }

  m.stage = "complete";
  const result = buildResult(m);
  m.result = result;
}

function buildResult(
  m: MatchState,
  superOverOutcome?: { winner: TeamId; loser: TeamId }
): MatchResult {
  const inn1 = m.innings[0];
  const inn2 = m.innings[1];
  const firstTeam = inn1.battingTeam;
  const secondTeam = inn2.battingTeam;
  const target = m.target ?? inn1.runs + 1;

  let winner: TeamId;
  let loser: TeamId;
  let marginText: string;
  let superOver = false;

  if (superOverOutcome) {
    superOver = true;
    winner = superOverOutcome.winner;
    loser = superOverOutcome.loser;
    marginText = "Super Over";
  } else if (inn2.runs >= target) {
    winner = secondTeam;
    loser = firstTeam;
    const wktsLeft = WICKETS_ALL_OUT - inn2.wickets;
    const ballsLeft = Math.max(0, MAX_BALLS - inn2.balls);
    marginText = `${wktsLeft} wicket${wktsLeft === 1 ? "" : "s"}${
      ballsLeft > 0
        ? ` (${ballsLeft} ball${ballsLeft === 1 ? "" : "s"} left)`
        : ""
    }`;
  } else if (inn2.runs === inn1.runs) {
    superOver = true;
    const firstWins = rand(m) < 0.5;
    winner = firstWins ? firstTeam : secondTeam;
    loser = firstWins ? secondTeam : firstTeam;
    marginText = "Super Over";
  } else {
    winner = firstTeam;
    loser = secondTeam;
    const margin = inn1.runs - inn2.runs;
    marginText = `${margin} run${margin === 1 ? "" : "s"}`;
  }

  const summary = superOver
    ? `${teamName(winner)} beat ${teamName(loser)} in a Super Over`
    : `${teamName(winner)} beat ${teamName(loser)} by ${marginText}`;

  // aggregate player contributions across both innings for Player of the Match
  interface Agg {
    playerId: string;
    name: string;
    team: TeamId;
    rating: number;
    runs: number;
    balls: number;
    notOut: boolean;
    fours: number;
    sixes: number;
    wickets: number;
    runsConceded: number;
    ballsBowled: number;
    batted: boolean;
  }
  const aggs = new Map<string, Agg>();
  const register = (team: TeamId, xi: MatchPlayer[]) => {
    for (const p of xi) {
      if (!aggs.has(p.id)) {
        aggs.set(p.id, {
          playerId: p.id,
          name: p.name,
          team,
          rating: p.rating,
          runs: 0,
          balls: 0,
          notOut: false,
          fours: 0,
          sixes: 0,
          wickets: 0,
          runsConceded: 0,
          ballsBowled: 0,
          batted: false,
        });
      }
    }
  };
  register(m.homeTeam, m.homeXI);
  register(m.awayTeam, m.awayXI);

  for (const inn of m.innings) {
    const battingTeam = inn.battingTeam;
    for (const b of inn.batters) {
      if (!b.batted) continue;
      let agg = aggs.get(b.playerId);
      if (!agg) {
        agg = {
          playerId: b.playerId,
          name: b.name,
          team: battingTeam,
          rating: b.rating,
          runs: 0,
          balls: 0,
          notOut: false,
          fours: 0,
          sixes: 0,
          wickets: 0,
          runsConceded: 0,
          ballsBowled: 0,
          batted: false,
        };
        aggs.set(b.playerId, agg);
      }
      agg.team = battingTeam;
      agg.batted = true;
      agg.runs += b.runs;
      agg.balls += b.balls;
      agg.fours += b.fours;
      agg.sixes += b.sixes;
      if (!b.out) agg.notOut = true;
    }
    for (const bw of inn.bowlers) {
      if (bw.balls === 0 && bw.runs === 0 && bw.wickets === 0) continue;
      let agg = aggs.get(bw.playerId);
      if (!agg) {
        agg = {
          playerId: bw.playerId,
          name: bw.name,
          team: inn.bowlingTeam,
          rating: bw.rating,
          runs: 0,
          balls: 0,
          notOut: false,
          fours: 0,
          sixes: 0,
          wickets: 0,
          runsConceded: 0,
          ballsBowled: 0,
          batted: false,
        };
        aggs.set(bw.playerId, agg);
      }
      agg.team = inn.bowlingTeam;
      agg.wickets += bw.wickets;
      agg.runsConceded += bw.runs;
      agg.ballsBowled += bw.balls;
    }
  }

  let best: Agg | null = null;
  let bestScore = -Infinity;
  for (const agg of aggs.values()) {
    const econ = agg.ballsBowled > 0 ? (agg.runsConceded / agg.ballsBowled) * 6 : 0;
    let score =
      agg.runs +
      agg.fours * 1 +
      agg.sixes * 2 +
      agg.wickets * 25 +
      (agg.ballsBowled >= 12 ? Math.max(0, 8.5 - econ) * 3 : 0) +
      (agg.team === winner ? 12 : 0) +
      (agg.runs >= 30 ? 5 : 0);
    if (!agg.batted && agg.ballsBowled === 0) score -= 1000;
    if (score > bestScore) {
      bestScore = score;
      best = agg;
    }
  }
  const pomAgg: Agg =
    best ?? {
      playerId: m.homeXI[0]?.id ?? "unknown",
      name: m.homeXI[0]?.name ?? "Player",
      team: m.homeTeam,
      rating: m.homeXI[0]?.rating ?? 70,
      runs: 0,
      balls: 0,
      notOut: false,
      fours: 0,
      sixes: 0,
      wickets: 0,
      runsConceded: 0,
      ballsBowled: 0,
      batted: false,
    };
  const bits: string[] = [];
  if (pomAgg.balls > 0) {
    bits.push(`${pomAgg.runs}${pomAgg.notOut ? "*" : ""} (${pomAgg.balls})`);
  }
  if (pomAgg.ballsBowled > 0 && (pomAgg.wickets > 0 || pomAgg.runsConceded > 0)) {
    bits.push(`${pomAgg.wickets}/${pomAgg.runsConceded}`);
  }
  const line = bits.join(" & ") || "match-winning contribution";

  const result: MatchResult = {
    winnerTeam: winner,
    loserTeam: loser,
    winnerName: teamName(winner),
    marginText,
    summary,
    playerOfMatch: {
      playerId: pomAgg.playerId,
      name: pomAgg.name,
      team: pomAgg.team,
      rating: pomAgg.rating,
      line,
    },
    inningsSummaries: m.innings.map((inn) => ({
      team: inn.battingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      balls: inn.balls,
    })),
    superOver,
  };

  pushEvent(m, {
    kind: "match",
    over: 20,
    ballLabel: "—",
    short: "RESULT",
    text: summary,
    detail: `Player of the Match: ${pomAgg.name} (${teamShort(pomAgg.team)}) — ${line}`,
    scoreAfter: `${inn1.runs}/${inn1.wickets} vs ${inn2.runs}/${inn2.wickets}`,
    big: true,
  });

  return result;
}

/* ------------------------------------------------------------------ */
/* super over                                                          */
/* ------------------------------------------------------------------ */

const SUPER_OVER_BALLS = 6;
const SUPER_OVER_WICKETS = 2;
const SUPER_OVER_MAX_ROUNDS = 5;

function otherTeam(m: MatchState, team: TeamId): TeamId {
  return team === m.homeTeam ? m.awayTeam : m.homeTeam;
}

/** All players in the final XI who can bat in the Super Over (batting order). */
export function superOverBattingOptions(
  match: MatchState,
  teamId: TeamId = match.userTeam
): MatchPlayer[] {
  return teamXI(match, teamId).map((p) => ({ ...p }));
}

/** Players in the final XI who can bowl the Super Over (wicketkeepers excluded). */
export function superOverBowlerOptions(
  match: MatchState,
  teamId: TeamId = match.userTeam
): MatchPlayer[] {
  return sortBowlerChoices(
    teamXI(match, teamId).filter((p) => p.role !== "WK")
  ).map((p) => ({ ...p }));
}

function validSuperOverPick(
  m: MatchState,
  teamId: TeamId,
  pick: SuperOverPick
): boolean {
  const xi = teamXI(m, teamId);
  const ids = new Set(xi.map((p) => p.id));
  if (pick.batterIds.length !== 3) return false;
  if (new Set(pick.batterIds).size !== 3) return false;
  if (!pick.batterIds.every((id) => ids.has(id))) return false;
  const bowler = xi.find((p) => p.id === pick.bowlerId);
  return !!bowler && bowler.role !== "WK";
}

function autoSuperOverPick(m: MatchState, teamId: TeamId): SuperOverPick {
  const xi = teamXI(m, teamId);
  const batters = [...xi]
    .sort(
      (a, b) =>
        battingAptitude(b, liveRating(m, b)) -
          battingAptitude(a, liveRating(m, a)) ||
        b.rating - a.rating ||
        a.name.localeCompare(b.name)
    )
    .slice(0, 3);
  const bowlers = superOverBowlerOptions(m, teamId);
  const bowlerId =
    bowlers[0]?.id ?? xi.find((p) => p.role !== "WK")?.id ?? xi[0]?.id ?? "";
  return {
    batterIds: batters.map((p) => p.id),
    bowlerId,
  };
}

/** Enter the Super Over stage after a tied chase. */
function setupSuperOverDraft(m: MatchState, round?: number): void {
  const first = m.innings[0];
  const second = m.innings[1];
  if (!first || !second) return;
  const previous = m.superOver;
  const nextRound = round ?? 1;
  // The side that batted second in the match bats first in the Super Over.
  const battingFirst = second.battingTeam;
  m.superOver = {
    round: nextRound,
    battingFirst,
    picks: {},
    awaitingPicks: userParticipates(m),
    rounds: previous?.rounds ?? [],
    current: previous?.current ?? null,
  };
  m.stage = "superOver";
  m.awaitingBowler = false;
  m.awaitingBatter = false;
  m.batterPrompt = null;
  pushEvent(m, {
    kind: "innings",
    over: 20,
    ballLabel: "SO",
    short: "SUPER OVER",
    text:
      nextRound === 1
        ? `Scores level at ${first.runs}! A Super Over will decide the match — ${teamName(battingFirst)} bat first.`
        : `Still level after Super Over ${nextRound - 1}! Super Over ${nextRound} — ${teamName(battingFirst)} bat first again.`,
    detail: userParticipates(m)
      ? "Pick three batters and a bowler for your side."
      : "Both captains name three batters and a bowler.",
    scoreAfter: `${first.runs}/${first.wickets} vs ${second.runs}/${second.wickets}`,
    big: true,
  });
}

function createSuperOverSide(
  m: MatchState,
  team: TeamId,
  pick: SuperOverPick
): SuperOverSide {
  const xi = teamXI(m, team);
  const batters: SuperOverBatter[] = pick.batterIds.map((id) => {
    const p = xi.find((x) => x.id === id) ?? xi[0];
    return {
      playerId: p.id,
      name: p.name,
      role: p.role,
      rating: liveRating(m, p),
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
    };
  });
  const bowlerMP =
    xi.find((p) => p.id === pick.bowlerId) ??
    superOverBowlerOptions(m, team)[0] ??
    xi[0];
  const bowler: SuperOverBowler = {
    playerId: bowlerMP.id,
    name: bowlerMP.name,
    role: bowlerMP.role,
    rating: liveRating(m, bowlerMP),
    balls: 0,
    runs: 0,
    wickets: 0,
  };
  return {
    team,
    batters,
    bowler,
    runs: 0,
    wickets: 0,
    balls: 0,
    closed: false,
  };
}

function simulateSuperOverInnings(
  m: MatchState,
  side: SuperOverSide,
  bowlingSide: SuperOverSide,
  target: number | null,
  roundNo: number
): void {
  const bowler = bowlingSide.bowler;
  const bowlingXI = teamXI(m, bowlingSide.team);
  const bowlerMP =
    bowlingXI.find((p) => p.id === bowler.playerId) ?? bowlingXI[0];
  const fielders = bowlingXI.filter((p) => p.id !== bowler.playerId);
  const pitchFx = pitchWeights(m.pitch, bowlerMP ?? bowler, m.currentInnings);
  let striker = 0;
  let nonStriker = 1;

  for (let ballNo = 0; ballNo < SUPER_OVER_BALLS; ballNo++) {
    if (side.wickets >= SUPER_OVER_WICKETS) break;
    if (target != null && side.runs >= target) break;
    const batter = side.batters[striker];
    if (!batter) break;
    const batterMP = teamXI(m, side.team).find(
      (p) => p.id === batter.playerId
    );
    const z =
      (battingAptitude(batterMP ?? { role: batter.role, rating: batter.rating }) -
        bowlingAptitude(
          bowlerMP ?? { role: bowler.role, rating: bowler.rating }
        )) /
      22;
    const w = [27, 35, 8, 0.5, 14, 8, 4.4];
    w[4] *= Math.exp(0.42 * z);
    w[5] *= Math.exp(0.52 * z);
    w[1] *= Math.exp(0.08 * z);
    w[2] *= Math.exp(0.14 * z);
    w[0] *= Math.exp(-0.32 * z);
    w[6] *= Math.exp(-0.5 * z);
    // Super Over batting is all-out intent.
    w[4] *= 1.12;
    w[5] *= 1.25;
    w[6] *= 1.12;
    w[0] *= 1.02;
    const vs = matchupWeights(batter, bowlerMP ?? bowler);
    w[4] *= pitchFx.four * vs.four;
    w[5] *= pitchFx.six * vs.six;
    w[6] *= pitchFx.wicket * vs.wicket;
    w[0] *= pitchFx.dot * vs.dot;
    const outcome = weightedIndex(w, rand(m));
    const ballLabel = `SO ${roundNo}.${ballNo + 1}`;
    const scoreAfter = () => `${side.runs}/${side.wickets}`;

    if (outcome === 6) {
      if (fieldingRoll(m, 303) < 0.1) {
        const fielder = fielders.length
          ? fielders[
              Math.floor(fieldingRoll(m, 304) * fielders.length) %
                fielders.length
            ]
          : null;
        side.balls += 1;
        batter.balls += 1;
        bowler.balls += 1;
        side.runs += 1;
        batter.runs += 1;
        bowler.runs += 1;
        pushEvent(m, {
          kind: "fielding",
          over: 20 + roundNo,
          ballLabel,
          short: "DROP",
          text: `DROPPED! ${fielder?.name ?? "The fielder"} puts down ${batter.name} — a single taken.`,
          detail: `Dropped catch off ${bowler.name}`,
          scoreAfter: scoreAfter(),
          batter: batter.name,
          bowler: bowler.name,
          big: true,
        });
        const tmp = striker;
        striker = nonStriker;
        nonStriker = tmp;
        continue;
      }
      const fielder = fielders.length ? pickOne(m, fielders) : null;
      const dismissal = pickOne(m, [
        `c ${fielder?.name ?? "fielder"} b ${bowler.name}`,
        `b ${bowler.name}`,
        `lbw b ${bowler.name}`,
      ]);
      side.balls += 1;
      batter.balls += 1;
      bowler.balls += 1;
      side.wickets += 1;
      bowler.wickets += 1;
      batter.out = true;
      batter.dismissal = dismissal;
      pushEvent(m, {
        kind: "wicket",
        over: 20 + roundNo,
        ballLabel,
        short: "W",
        text: `WICKET! ${batter.name} ${dismissal}. ${teamName(side.team)} ${side.runs}/${side.wickets}.`,
        scoreAfter: scoreAfter(),
        batter: batter.name,
        bowler: bowler.name,
        big: true,
      });
      if (side.wickets >= SUPER_OVER_WICKETS) break;
      // The next batter in the nominated order comes in; the survivor stays.
      striker = side.wickets + 1;
      continue;
    }

    const runs = [0, 1, 2, 3, 4, 6][outcome];
    side.balls += 1;
    batter.balls += 1;
    bowler.balls += 1;
    side.runs += runs;
    batter.runs += runs;
    bowler.runs += runs;
    if (runs === 4) batter.fours += 1;
    if (runs === 6) batter.sixes += 1;
    const text =
      runs === 6
        ? `SIX! ${batter.name} launches ${bowler.name} into the stands.`
        : runs === 4
          ? `FOUR! ${batter.name} finds the gap off ${bowler.name}.`
          : runs === 0
            ? `Dot ball — ${bowler.name} keeps ${batter.name} quiet.`
            : `${batter.name} takes ${runs === 1 ? "a single" : runs === 2 ? "two" : "three"} off ${bowler.name}.`;
    pushEvent(m, {
      kind: runs === 6 ? "six" : runs === 4 ? "four" : "run",
      over: 20 + roundNo,
      ballLabel,
      short: runs === 0 ? "•" : `${runs}`,
      text,
      scoreAfter: scoreAfter(),
      batter: batter.name,
      bowler: bowler.name,
      big: runs === 4 || runs === 6,
    });
    if (runs % 2 === 1) {
      const tmp = striker;
      striker = nonStriker;
      nonStriker = tmp;
    }
  }

  side.closed = true;
  pushEvent(m, {
    kind: "innings",
    over: 20 + roundNo,
    ballLabel: "SO",
    short: `${side.runs}/${side.wickets}`,
    text: `Super Over ${roundNo}: ${teamName(side.team)} ${side.runs}/${side.wickets} (${side.balls} ball${side.balls === 1 ? "" : "s"}).`,
    scoreAfter: `${side.runs}/${side.wickets}`,
    big: true,
  });
}

function simulateSuperOverRound(
  m: MatchState,
  so: SuperOverState
): SuperOverRound {
  const first = so.battingFirst;
  const second = otherTeam(m, first);
  const firstPick = so.picks[first];
  const secondPick = so.picks[second];
  if (!firstPick || !secondPick) {
    return { round: so.round, sides: [], winner: null };
  }
  const firstSide = createSuperOverSide(m, first, firstPick);
  const secondSide = createSuperOverSide(m, second, secondPick);
  simulateSuperOverInnings(m, firstSide, secondSide, null, so.round);
  simulateSuperOverInnings(m, secondSide, firstSide, firstSide.runs + 1, so.round);
  return { round: so.round, sides: [firstSide, secondSide], winner: null };
}

function playSuperOverDraft(
  m: MatchState,
  userPick: SuperOverPick | null,
  auto: boolean
): void {
  const so = m.superOver;
  if (m.stage !== "superOver" || !so) return;
  if (userParticipates(m)) {
    if (userPick) {
      if (!validSuperOverPick(m, m.userTeam, userPick)) return;
      so.picks[m.userTeam] = {
        batterIds: [...userPick.batterIds],
        bowlerId: userPick.bowlerId,
      };
    }
    if (!so.picks[m.userTeam]) {
      if (!auto) {
        so.awaitingPicks = true;
        return;
      }
      so.picks[m.userTeam] = autoSuperOverPick(m, m.userTeam);
    }
  }
  for (const team of [m.homeTeam, m.awayTeam]) {
    if (!so.picks[team]) so.picks[team] = autoSuperOverPick(m, team);
  }
  so.awaitingPicks = false;
  const round = simulateSuperOverRound(m, so);
  so.current = round;
  so.rounds.push(round);
  const [a, b] = round.sides;
  let winner: TeamId | null = null;
  if (a && b) {
    if (a.runs > b.runs) winner = a.team;
    else if (b.runs > a.runs) winner = b.team;
    else if (so.round >= SUPER_OVER_MAX_ROUNDS) {
      winner = rand(m) < 0.5 ? a.team : b.team;
    }
  }
  if (!winner) {
    round.winner = null;
    pushEvent(m, {
      kind: "innings",
      over: 20 + so.round,
      ballLabel: "SO",
      short: "TIED",
      text: `Super Over ${so.round} is tied too! We go again.`,
      scoreAfter: `${a?.runs ?? 0}/${a?.wickets ?? 0} vs ${b?.runs ?? 0}/${b?.wickets ?? 0}`,
      big: true,
    });
    setupSuperOverDraft(m, so.round + 1);
    if (auto && m.superOver) m.superOver.awaitingPicks = false;
    return;
  }
  round.winner = winner;
  pushEvent(m, {
    kind: "innings",
    over: 20 + so.round,
    ballLabel: "SO",
    short: "SO RESULT",
    text: `${teamName(winner)} win Super Over ${so.round}${
      a && b
        ? ` (${a.runs}/${a.wickets} vs ${b.runs}/${b.wickets})`
        : ""
    }.`,
    scoreAfter:
      a && b ? `${a.runs}/${a.wickets} vs ${b.runs}/${b.wickets}` : "—",
    big: true,
  });
  m.stage = "complete";
  m.result = buildResult(m, {
    winner,
    loser: otherTeam(m, winner),
  });
}

/**
 * Simulate the pending Super Over with the user's three batters and bowler.
 * If it is tied again the match returns to the Super Over stage awaiting a
 * fresh selection; otherwise the match completes with a result.
 */
export function simulateSuperOver(
  match: MatchState,
  pick?: SuperOverPick | null
): MatchState {
  const m = clone(match);
  if (m.stage !== "superOver" || !m.superOver) return m;
  playSuperOverDraft(m, pick ?? null, false);
  return m;
}

/* ------------------------------------------------------------------ */
/* fast simulation                                                     */
/* ------------------------------------------------------------------ */

/**
 * Simulate only the remainder of the current innings. A first innings stops
 * at the innings break; a chase finishes the match. All pending choices
 * (bowler at the start of an over, Impact Player activation and the user's
 * tactics) are handled with AI decision-making.
 */
export function fastForwardInnings(match: MatchState): MatchState {
  const m = clone(match);
  if (m.stage !== "live") return m;
  const inningsIndex = m.currentInnings;
  let guard = 0;
  while (
    m.stage === "live" &&
    m.currentInnings === inningsIndex &&
    guard < 1600
  ) {
    guard += 1;
    const inn = currentInningsOf(m);
    if (!inn) break;
    if (inn.closed) {
      finishInningsDraft(m);
      break;
    }
    if (m.awaitingBatter) autoResolveBatterPromptDraft(m);
    if (m.pendingImpact && impactWindow(m)) applyPendingImpactDraft(m);
    if (m.currentInnings === 1 && canActivateImpact(m)) activateImpactDraft(m);
    if (userParticipates(m)) {
      if (inn.battingTeam === m.userTeam) m.approach = aiBattingApproach(m, inn);
      if (inn.bowlingTeam === m.userTeam) {
        m.autoBowler = true;
        m.field = aiFieldSetting(m, inn);
        m.fieldMap = makeFieldMap(m.field, inn.balls);
        const bowler = teamXI(m, inn.bowlingTeam).find((p) => p.id === inn.currentBowlerId);
        if (bowler) m.bowlingPlan = aiBowlingPlan(bowler, inn.balls, m.pitch);
      }
    }
    if (m.awaitingBowler || !inn.currentBowlerId) {
      const id = chooseAiBowler(m, inn);
      if (!id) {
        finishInningsDraft(m, "allOut");
        break;
      }
      assignBowler(m, inn, id);
    }
    deliverBall(m, inn);
  }
  return m;
}

/**
 * Simulate the rest of a match (or a whole match) instantly, with AI making
 * every pending tactical call for both sides. Safe to call from any stage.
 */
export function fastSimMatch(match: MatchState): MatchState {
  const m = clone(match);

  if (m.stage === "toss") {
    if (!m.toss.called) {
      if (userParticipates(m)) {
        const call: "heads" | "tails" = rand(m) < 0.5 ? "heads" : "tails";
        callTossDraft(m, call);
      } else {
        const coin: "heads" | "tails" = rand(m) < 0.5 ? "heads" : "tails";
        const winner = rand(m) < 0.5 ? m.homeTeam : m.awayTeam;
        const decision = aiTossDecision(m);
        m.toss = {
          called: true,
          coin,
          winner,
          decision,
          userWon: false,
        };
        m.stage = "ready";
      }
    }
    if (m.toss.called && !m.toss.decision) {
      m.toss.decision = aiTossDecision(m);
      m.stage = "ready";
    }
    resolveImpactForToss(m);
  }
  if (m.stage === "ready") startMatchDraft(m);

  let guard = 0;
  while (m.stage !== "complete" && guard < 1600) {
    guard += 1;
    if (m.stage === "break") {
      startSecondInningsDraft(m);
      continue;
    }
    if (m.stage === "superOver") {
      playSuperOverDraft(m, null, true);
      continue;
    }
    if (m.stage !== "live") break;
    if (m.awaitingBatter) autoResolveBatterPromptDraft(m);
    // Fast simulation still waits for the second innings before using the
    // pre-match Impact plan; the user can trigger it earlier by hand.
    if (m.currentInnings === 1 && canActivateImpact(m)) {
      activateImpactDraft(m);
    }
    const inn = currentInningsOf(m);
    if (!inn) break;
    if (inn.closed) {
      finishInningsDraft(m);
      continue;
    }
    // AI handles the user's tactics during a fast simulation
    if (userParticipates(m)) {
      if (inn.battingTeam === m.userTeam) m.approach = aiBattingApproach(m, inn);
      if (inn.bowlingTeam === m.userTeam) {
        m.autoBowler = true;
        m.field = aiFieldSetting(m, inn);
        m.fieldMap = makeFieldMap(m.field, inn.balls);
        const bowler = teamXI(m, inn.bowlingTeam).find((p) => p.id === inn.currentBowlerId);
        if (bowler) m.bowlingPlan = aiBowlingPlan(bowler, inn.balls, m.pitch);
      }
    }
    if (m.awaitingBowler || !inn.currentBowlerId) {
      const id = chooseAiBowler(m, inn);
      if (!id) {
        finishInningsDraft(m, "allOut");
        continue;
      }
      assignBowler(m, inn, id);
    }
    deliverBall(m, inn);
  }
  return m;
}

/* ------------------------------------------------------------------ */
/* small helpers for the UI                                            */
/* ------------------------------------------------------------------ */

export function oversText(balls: number): string {
  return fmtOvers(balls);
}

export function playerBowlingPlan(role: MatchPlayer["role"], balls: number): string {
  return bowlerPlan(role, Math.floor(balls / 6));
}

export function matchInvolvesUser(m: MatchState): boolean {
  return userParticipates(m);
}

export function userOpponent(m: MatchState): TeamId {
  return opponentOfUser(m);
}

export function currentMatchInnings(match: MatchState): InningsState | undefined {
  return match.innings[match.currentInnings];
}

export function matchSeedForFixture(seasonSeed: number, fixtureId: string): number {
  return hashSeed(seasonSeed, fixtureId, "match");
}

export { OTHER_TEAM };
