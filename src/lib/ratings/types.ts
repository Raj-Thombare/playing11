import type { Role } from "@/data/teams";

/* ====================================================================
 * Stats-based player ratings — shared types
 *
 * A rating is derived only from on-field cricket records (IPL career
 * stats, international and domestic record), never from an auction bid,
 * retention fee or reserve price. OVR is current ability; potential and
 * match-day traits are stored alongside it, never folded into OVR.
 * ==================================================================== */

export type CareerFormatKey = "test" | "odi" | "t20i" | "fc" | "listA" | "t20";
export type RatingFormatKey = "ipl" | CareerFormatKey;

export interface CareerFormatStats {
  mat: number;
  runs: number | null;
  avg: number | null;
  /** Batting strike rate where the format carries one (IPL career feed). */
  sr?: number | null;
  hundreds: number | null;
  fifties: number | null;
  wickets: number | null;
  balls: number | null;
  bowlAvg: number | null;
  econ: number | null;
  catches: number | null;
  stumpings: number | null;
}

export interface CareerPlayerRecord {
  sourceTitle: string;
  birthDate?: string;
  formats?: Partial<Record<CareerFormatKey, CareerFormatStats>>;
}

export interface CareerRecordsMeta {
  source: string;
  generatedAt: string;
  playersWithData: number;
  formatCoverage: Record<CareerFormatKey, number>;
  notes: string;
}

export interface CareerRecordsFile {
  meta: CareerRecordsMeta;
  players: Record<string, CareerPlayerRecord>;
}

export type RatingConfidence = "low" | "medium" | "high";

/**
 * Career shape:
 *  - rising / peak / plateau / reinvented / declining reflect age and
 *    whether a player has adapted his game (veteran reinvention);
 *  - unknown means there is not enough evidence to judge.
 */
export type RatingTrajectory =
  | "rising"
  | "peak"
  | "plateau"
  | "reinvented"
  | "declining"
  | "unknown";

/**
 * Where the rating evidence came from:
 *  - career-record: at least one international/domestic record contributed;
 *  - ipl-only: only IPL career stats were available;
 *  - role-baseline: no usable record, low-confidence role baseline.
 */
export type RatingSource = "career-record" | "ipl-only" | "role-baseline";

/** Optional phase and format breakdown carried by the T20-only model. */
export type T20PhaseKey = "powerplay" | "middle" | "death";
export type T20FormatKey = "ipl" | "t20i" | "otherT20";

export interface RatingPhaseBattingLine {
  runs: number;
  balls: number;
  strikeRate: number | null;
}

export interface RatingPhaseBowlingLine {
  runs: number;
  balls: number;
  wickets: number;
  economy: number | null;
}

export interface RatingPhaseStats {
  batting: Partial<Record<T20PhaseKey, RatingPhaseBattingLine>>;
  bowling: Partial<Record<T20PhaseKey, RatingPhaseBowlingLine>>;
}

export interface RatingFormatScore {
  /**
   * Effective share of the role's T20 skill blend: starting weights
   * redistributed over usable formats and scaled by recency-weighted
   * sample reliability (all-rounders average batting/bowling shares).
   * Formats below the discipline minimum never appear.
   */
  share: number;
  /** Raw T20 matches in this format across all seasons. */
  matches: number;
  /** Recency-weighted batting balls faced in this format. */
  weightedBattingBalls: number;
  /** Recency-weighted bowling balls bowled in this format. */
  weightedBowlingBalls: number;
  batting?: number;
  bowling?: number;
}

export interface PlayerRatingProfile {
  /** Current ability only (1–100). Potential is separate. */
  ovr: number;
  batting: number;
  bowling: number;
  fielding: number;
  /** Ceiling estimate; never below OVR. */
  potential: number;
  /** Match-day volatility / explosive upside. */
  xFactor: number;
  consistency: number;
  bigMatch: number;
  adaptability: number;
  experience: number;
  age: number | null;
  ageKnown: boolean;
  trajectory: RatingTrajectory;
  confidence: RatingConfidence;
  source: RatingSource;
  formats: RatingFormatKey[];
  sampleMatches: number;
  /** Model that produced this profile (absent on legacy v1 profiles). */
  model?: "t20-stats-v2";
  /** Recency-weighted T20 phase rates where ball-by-ball data exists. */
  phases?: RatingPhaseStats;
  /** Effective format shares and per-format skill scores (T20 model only). */
  formatScores?: Partial<Record<T20FormatKey, RatingFormatScore>>;
}

export interface PlayerRatingsMeta {
  modelVersion: string;
  referenceDate: string;
  source: string;
  scale: string;
  players: number;
  careerRecords: number;
  bySource: Record<RatingSource, number>;
  byConfidence: Record<RatingConfidence, number>;
  notes: string;
  t20Model?: {
    version: string;
    scope: string;
    players: number;
    recordsFile: string;
    source: string;
    formatWeights: Record<T20FormatKey, number>;
    recencyDecay: number;
    referenceSeason: number;
    notes: string;
  };
}

export interface PlayerRatingsFile {
  meta: PlayerRatingsMeta;
  players: Record<string, PlayerRatingProfile>;
}

/** Minimal player input needed by the pure rating model. */
export interface RatingModelPlayer {
  id: string;
  role: Role;
  stats: {
    m: number;
    runs: number;
    wkts: number;
    avg: number;
    sr: number;
    econ: number;
  };
}

/* ====================================================================
 * Cricsheet-derived T20 career records (MI, RCB and GT active squads)
 * ==================================================================== */

export interface T20PhaseBatting {
  runs: number;
  balls: number;
}

export interface T20PhaseBowling {
  balls: number;
  runs: number;
  wickets: number;
}

export interface T20BattingRecord {
  inns: number;
  runs: number;
  balls: number;
  dismissals: number;
  phases: Record<T20PhaseKey, T20PhaseBatting>;
}

export interface T20BowlingRecord {
  inns: number;
  balls: number;
  runs: number;
  wickets: number;
  phases: Record<T20PhaseKey, T20PhaseBowling>;
}

export interface T20FieldingRecord {
  catches: number;
  stumpings: number;
}

export interface T20SeasonRecord {
  matches: number;
  batting: T20BattingRecord;
  bowling: T20BowlingRecord;
  fielding: T20FieldingRecord;
}

export interface T20FormatRecord {
  /** Keyed by four-digit calendar year of the match date. */
  seasons: Record<string, T20SeasonRecord>;
  /** Match counts by competition code (other T20 record only). */
  competitions?: Record<string, number>;
}

export interface T20PlayerRecord {
  name: string;
  role: Role;
  cricsheetNames: string[];
  formats: Partial<Record<T20FormatKey, T20FormatRecord>>;
  identityNote?: string;
}

export interface T20RecordsMeta {
  title: string;
  source: string;
  generatedAt: string;
  referenceDate: string;
  phaseDefinition: string;
  competitions: {
    ipl: string;
    t20i: string;
    otherT20: Record<string, string>;
  };
  players: number;
  notes: string;
}

export interface T20RecordsFile {
  meta: T20RecordsMeta;
  players: Record<string, T20PlayerRecord>;
}
