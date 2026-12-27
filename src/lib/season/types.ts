import type { BatHand, BowlStyle, Role, TeamId } from "@/data/teams";
import type {
  RatingConfidence,
  RatingSource,
  RatingTrajectory,
} from "@/lib/ratings/types";

/* ====================================================================
 * IPL 2027 Season — Manager Mode
 * Shared types for the pure simulation engine + local save format.
 * ==================================================================== */

/** Batting intent chosen by the user (or the CPU captain). */
export type Approach = "steady" | "normal" | "attack";
/** Fielding plan chosen by the user (or the CPU captain). */
export type FieldSetting =
  | "defend"
  | "normal"
  | "attack"
  | "powerplay"
  | "ring"
  | "spin"
  | "death";
/** Over-by-over bowling plan. */
export type BowlingPlan = "stock" | "attack" | "spinChoke" | "yorkers" | "shortBall";
export type FieldZone =
  | "slip"
  | "gully"
  | "point"
  | "cover"
  | "midOff"
  | "midOn"
  | "midwicket"
  | "squareLeg"
  | "fineLeg"
  | "thirdMan"
  | "deepPoint"
  | "deepCover"
  | "longOff"
  | "longOn"
  | "deepMidwicket"
  | "deepSquare"
  | "sweeper"
  | "backwardPoint"
  | "shortMidwicket";

export interface FieldPlacement {
  zone: FieldZone;
  /** Canonical right-hander coords, 0–100. Off side is on the left. */
  x: number;
  y: number;
}

export interface FieldMap {
  preset: FieldSetting;
  custom: boolean;
  posts: FieldZone[];
  placements?: FieldPlacement[];
}

export interface PitchReport {
  venue: string;
  pace: number;
  spin: number;
  bounce: number;
  battingEase: number;
  dew: boolean;
  summary: string;
}

export interface PlayerCondition {
  /** -8 slump to +8 purple patch */
  form: number;
  /** 0 fresh to 10 cooked */
  fatigue: number;
}

export interface MatchPlayer {
  id: string;
  name: string;
  role: Role;
  batHand?: BatHand;
  bowlStyle?: BowlStyle;
  /** 1–100 current-ability rating from cricket records only (see PlayerRatingProfile). */
  rating: number;
  /** Contract / display data only — never feeds rating, selection or simulation. */
  price: number;
  overseas: boolean;
  country: string;
  /** Optional rating-model breakdown (present for roster players via toMatchPlayer). */
  batting?: number;
  bowling?: number;
  fielding?: number;
  potential?: number;
  xFactor?: number;
  consistency?: number;
  bigMatch?: number;
  adaptability?: number;
  experience?: number;
  age?: number | null;
  ageKnown?: boolean;
  trajectory?: RatingTrajectory;
  confidence?: RatingConfidence;
  source?: RatingSource;
}

export interface BatterCard {
  playerId: string;
  name: string;
  role: Role;
  rating: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  /** true once he has walked out to bat */
  batted: boolean;
  out: boolean;
  dismissal?: string;
  /**
   * Only 11 players may bat. Set when an Impact Player replaces someone who
   * has already batted, so one remaining batter is held back.
   */
  didNotBat?: boolean;
}

export interface BowlerCard {
  playerId: string;
  name: string;
  role: Role;
  rating: number;
  /** legal balls bowled */
  balls: number;
  runs: number;
  wickets: number;
  wides: number;
  noBalls: number;
}

export interface FallOfWicket {
  score: number;
  over: string;
  player: string;
}

export type BallChipKind =
  | "dot"
  | "run"
  | "four"
  | "six"
  | "wicket"
  | "extra"
  | "fielding";

export interface BallChip {
  label: string;
  kind: BallChipKind;
}

export type BallKind =
  | "dot"
  | "run"
  | "four"
  | "six"
  | "wicket"
  | "extra"
  | "over"
  | "innings"
  | "match"
  | "milestone"
  | "impact"
  | "fielding";

export interface InningsState {
  battingTeam: TeamId;
  bowlingTeam: TeamId;
  runs: number;
  wickets: number;
  /** legal balls bowled */
  balls: number;
  extras: number;
  wides: number;
  noBalls: number;
  batters: BatterCard[];
  bowlers: BowlerCard[];
  strikerIdx: number;
  nonStrikerIdx: number;
  /** index of the next batter to walk in */
  nextBatterIdx: number;
  currentBowlerId: string | null;
  /** bowler who bowled the previous completed over (cannot bowl back-to-back) */
  lastOverBowlerId: string | null;
  fallOfWickets: FallOfWicket[];
  /** runs scored in each over (index 0 = over 1); includes the current over */
  overRuns: number[];
  /** whether an over contained a wicket (index 0 = over 1) */
  overWickets: boolean[];
  /** deliveries of the current over (cleared at the start of each new over) */
  recentBalls: BallChip[];
  partnershipRuns: number;
  partnershipBalls: number;
  /** true once the innings is over */
  closed: boolean;
  closeReason?: "allOut" | "overs" | "target";
  /** bowler id for each over bowled so far (index 0 = over 1) */
  overBowlers: string[];
}

export interface CommentaryEvent {
  id: number;
  kind: BallKind;
  over: number;
  ballLabel: string;
  short: string;
  text: string;
  detail?: string;
  scoreAfter: string;
  inningsIndex: number;
  batter?: string;
  bowler?: string;
  big?: boolean;
}

export interface MatchResult {
  winnerTeam: TeamId;
  loserTeam: TeamId;
  winnerName?: string;
  marginText: string;
  summary: string;
  playerOfMatch: {
    playerId: string;
    name: string;
    team: TeamId;
    rating: number;
    line: string;
  };
  inningsSummaries: {
    team: TeamId;
    runs: number;
    wickets: number;
    balls: number;
  }[];
  superOver?: boolean;
}

export interface TossState {
  called: boolean;
  call?: "heads" | "tails";
  coin?: "heads" | "tails";
  winner: TeamId | null;
  decision?: "bat" | "bowl";
  userWon: boolean;
}

/** Chase (bowls first -> batting Impact Player) or defend (bats first -> bowling Impact Player). */
export type ImpactScenario = "chase" | "defend";

/** Role-specific Impact Player nominations for the two innings scenarios. */
export interface ImpactPlan {
  /** team bowls first -> brings in a batter to strengthen the chase */
  chase: MatchPlayer | null;
  /** team bats first -> brings in a bowler to strengthen the defence */
  defend: MatchPlayer | null;
}

/** Three batters (in batting order) plus the one bowler for a Super Over. */
export interface SuperOverPick {
  batterIds: string[];
  bowlerId: string;
}

export interface SuperOverBatter {
  playerId: string;
  name: string;
  role: Role;
  rating: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  dismissal?: string;
}

export interface SuperOverBowler {
  playerId: string;
  name: string;
  role: Role;
  rating: number;
  balls: number;
  runs: number;
  wickets: number;
}

export interface SuperOverSide {
  team: TeamId;
  /** the three batters in the order they were nominated */
  batters: SuperOverBatter[];
  bowler: SuperOverBowler;
  runs: number;
  wickets: number;
  balls: number;
  closed: boolean;
}

export interface SuperOverRound {
  round: number;
  /** index 0 bats first, index 1 chases */
  sides: SuperOverSide[];
  winner: TeamId | null;
}

export interface SuperOverState {
  /** 1 for the first Super Over, 2 after a tie, and so on */
  round: number;
  /** the side that bats first in this Super Over (the side that batted second in the match) */
  battingFirst: TeamId;
  /** current selections keyed by team */
  picks: Partial<Record<TeamId, SuperOverPick>>;
  /** true while the user still has to nominate three batters and a bowler */
  awaitingPicks: boolean;
  /** every completed Super Over, oldest first */
  rounds: SuperOverRound[];
  /** the most recently simulated round (kept visible while re-picking after a tie) */
  current?: SuperOverRound | null;
}


export interface MatchState {
  fixtureId: string;
  label: string;
  homeTeam: TeamId;
  awayTeam: TeamId;
  venue: string;
  userTeam: TeamId;
  userIsHome: boolean;
  seed: number;
  /** mutable PRNG state carried inside the saved match */
  rngState: number;
  stage: "toss" | "ready" | "live" | "break" | "superOver" | "complete";
  toss: TossState;
  homeXI: MatchPlayer[];
  awayXI: MatchPlayer[];
  currentInnings: 0 | 1;
  innings: InningsState[];
  target: number | null;
  /** user tactics — AI controls its own decisions */
  approach: Approach;
  field: FieldSetting;
  fieldMap?: FieldMap;
  bowlingPlan?: BowlingPlan;
  pitch?: PitchReport;
  momentum?: number;
  timeoutsUsed?: [boolean, boolean];
  timeoutActive?: boolean;
  timeoutBallsLeft?: number;
  timeoutBy?: "bat" | "bowl" | null;
  playerCondition?: Record<string, PlayerCondition>;
  autoBowler: boolean;
  awaitingBowler: boolean;
  /** true when the user must choose the openers or the next batter */
  awaitingBatter: boolean;
  /** which batting choice is pending while awaitingBatter is true */
  batterPrompt: "openers" | "next" | null;
  /** optional impact player (user team) — default pick among the five substitutes */
  impactPlayer: MatchPlayer | null;
  impactUsed: boolean;
  /** optional impact player nominated by the CPU opponent */
  opponentImpactPlayer: MatchPlayer | null;
  opponentImpactUsed: boolean;
  /** five substitutes named with the XI; one may become the Impact Player */
  userSubstitutes: MatchPlayer[];
  opponentSubstitutes: MatchPlayer[];
  /** players taken off for the Impact Player — they cannot return */
  userReplacedIds: string[];
  opponentReplacedIds: string[];
  /** queued mid-over Impact request, applied at the next legal window */
  pendingImpact: { incomingId: string; outgoingId: string } | null;
  /** chase/defend nominations chosen from once the toss decision is known */
  userImpactPlan?: ImpactPlan | null;
  opponentImpactPlan?: ImpactPlan | null;
  commentary: CommentaryEvent[];
  eventSeq: number;
  result?: MatchResult;
  /** populated when the match is tied after two innings */
  superOver?: SuperOverState;
}

export type LeagueStage = "league" | "qualifier1" | "eliminator" | "qualifier2" | "final";
export type PlayoffStage = Exclude<LeagueStage, "league">;

export interface SeasonFixture {
  id: string;
  matchNo: number;
  round: number;
  stage: LeagueStage;
  label: string;
  homeTeam: TeamId;
  awayTeam: TeamId;
  venue: string;
  /** 1–14 for the user's league fixtures */
  userMatchNo?: number;
}

export interface InningsSummaryRecord {
  team: TeamId;
  runs: number;
  wickets: number;
  balls: number;
}

export interface MatchResultRecord {
  fixtureId: string;
  winner: TeamId;
  loser: TeamId;
  summary: string;
  marginText: string;
  superOver?: boolean;
  playerOfMatch: {
    playerId: string;
    name: string;
    team: TeamId;
    rating: number;
    line: string;
  };
  innings: InningsSummaryRecord[];
}

export interface PlayerSeasonStats {
  playerId: string;
  name: string;
  teamId: TeamId;
  role: Role;
  rating: number;
  matches: number;
  /** batting innings (times he walked out to bat) */
  innings: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  highest: number;
  fifties: number;
  hundreds: number;
  notOuts: number;
  wickets: number;
  ballsBowled: number;
  runsConceded: number;
  bestWickets: number;
  bestRuns: number;
  mvp: number;
}

export interface InjuryRecord {
  playerId: string;
  playerName: string;
  teamId: TeamId;
  matchesOut: number;
  description: string;
  fixtureId: string;
}

export interface NewsItem {
  id: number;
  kind: "result" | "injury" | "season" | "playoff" | "award";
  text: string;
  teamId?: TeamId;
  at: number;
  /** Fixture this item refers to, when one exists. */
  fixtureId?: string;
  /** Player this item refers to, when one exists. */
  playerId?: string;
}

export interface UserLineup {
  /** 11 player IDs in batting order (1–11) */
  order: string[];
  /** preferred Impact Player among the named substitutes */
  impactId: string | null;
  /** up to 5 substitutes named with the XI; one may be used as Impact Player */
  substituteIds?: string[];
}

export type SeasonPhase = "league" | "playoffs" | "complete";

export interface SeasonState {
  version: 1;
  id: string;
  seed: number;
  userTeam: TeamId;
  createdAt: number;
  updatedAt: number;
  fixtures: SeasonFixture[];
  results: Record<string, MatchResultRecord>;
  stats: Record<string, PlayerSeasonStats>;
  injuries: Record<string, InjuryRecord>;
  playerCondition?: Record<string, PlayerCondition>;
  lineup: UserLineup;
  activeMatch: MatchState | null;
  /** completed details of the user's most recent match, until acknowledged */
  lastUserMatch?: MatchState | null;
  news: NewsItem[];
  phase: SeasonPhase;
  champion?: TeamId;
  runnerUp?: TeamId;
  userEliminated?: boolean;
  finishedAt?: number;
  /** initial fixture list remains the 14 league rounds; playoffs append */
  playoffSeeded?: boolean;
  /** fixture just completed by the user — powers the post-match screen until acknowledged */
  lastUserFixtureId?: string;
  /**
   * Completed user matches kept so Fixtures can reopen a full scorecard.
   * Commentary is stripped to keep the browser save small.
   */
  userMatchArchive?: Record<string, MatchState>;
}

export interface TableRow {
  teamId: TeamId;
  position: number;
  played: number;
  won: number;
  lost: number;
  points: number;
  nrr: number;
  runsFor: number;
  runsAgainst: number;
  ballsFor: number;
  ballsAgainst: number;
  form: ("W" | "L")[];
}

export interface LeaderRow {
  playerId: string;
  name: string;
  teamId: TeamId;
  role: Role;
  rating: number;
  value: number;
  detail: string;
  stats: PlayerSeasonStats;
}

export const SEASON_VERSION = 1 as const;
export const LEAGUE_ROUNDS = 14;
export const LEAGUE_MATCHES = 70;
export const MAX_BALLS = 120;
export const MAX_OVERS_PER_BOWLER = 4;
export const WICKETS_ALL_OUT = 10;
/** Seconds the user has to pick openers or the next batter before auto-selection. */
export const BATTER_PICK_SECONDS = 5;

/**
 * IPL Impact Player playing conditions, kept as config rather than magic numbers.
 * Any of the named substitutes can be used at the start of an innings, at the
 * end of an over, or after a wicket. Super Over: no extra substitution — the
 * XI at the end of the match is used.
 */
export const IMPACT_RULES = {
  maxOverseasOnField: 4,
  minOversForImpact: 10,
  maxOversPerBowler: MAX_OVERS_PER_BOWLER,
  maxSubstitutes: 5,
  superOverAllowsImpact: false,
} as const;
