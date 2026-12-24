import type { Role, TeamId } from "@/data/teams";
import type {
  PlayerRatingProfile,
  RatingConfidence,
  RatingFormatKey,
  RatingPhaseStats,
  RatingSource,
  RatingTrajectory,
  T20FormatKey,
  T20FormatRecord,
  T20PhaseKey,
  T20PlayerRecord,
  T20SeasonRecord,
} from "./types";

/* ====================================================================
 * Pure T20-only rating model (no price / contract input anywhere).
 *
 * Evidence is restricted to men's T20 cricket from Cricsheet:
 *   - IPL (starting weight 60%)
 *   - T20 internationals (starting weight 25%)
 *   - other T20 competitions (starting weight 15%)
 *
 * Missing formats have their weight redistributed proportionally across
 * the formats present. Within each format, seasons are weighted by
 * recency (T20_REFERENCE_SEASON = 1.00, each older season × decay), and
 * every rate is shrunk toward its role/format benchmark in proportion
 * to the available sample. Overall evidence is finally blended toward
 * a low-confidence role prior, so tiny samples cannot outrank proven
 * players. With no usable T20 sample the profile is the role baseline.
 *
 * Powerplay/middle/death phase rates are returned alongside the profile
 * for manager mode, using the same recency and format weights.
 * ==================================================================== */

export const T20_MODEL_VERSION = "t20-stats-v2";
export const T20_MODEL_TEAMS: readonly TeamId[] = [
  "MI",
  "CSK",
  "RCB",
  "KKR",
  "DC",
  "PBKS",
  "RR",
  "SRH",
  "GT",
  "LSG",
];
export const T20_REFERENCE_DATE = "2027-04-01";
export const T20_REFERENCE_SEASON = 2026;
export const T20_RECENCY_DECAY = 0.75;
export const T20_FORMAT_WEIGHTS: Record<T20FormatKey, number> = {
  ipl: 0.6,
  t20i: 0.25,
  otherT20: 0.15,
};

/** Minimum recency-weighted balls in a discipline for a format to count. */
export const T20_MIN_BATTING_BALLS = 30;
export const T20_MIN_BOWLING_BALLS = 30;

const REFERENCE_MS = Date.UTC(2027, 3, 1);
const FORMAT_KEYS: T20FormatKey[] = ["ipl", "t20i", "otherT20"];
const PHASE_KEYS: T20PhaseKey[] = ["powerplay", "middle", "death"];

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));
const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10000) / 10000;

function ageOnReferenceDate(birth: string | null | undefined): number | null {
  if (!birth) return null;
  const [y, m, d] = birth.split("-").map(Number);
  if (!y || !m || !d) return null;
  let age = new Date(REFERENCE_MS).getUTCFullYear() - y;
  if (REFERENCE_MS < Date.UTC(new Date(REFERENCE_MS).getUTCFullYear(), m - 1, d)) {
    age -= 1;
  }
  return age;
}

/** Map a raw z-score to 1–100 with softer penalties below average. */
function scoreOf(raw: number, base: number, slope = 35, k = 0.82): number {
  if (raw >= 0) return clamp(base + slope * Math.tanh(k * raw), 12, 97);
  return clamp(base + 27 * Math.tanh(0.78 * raw), 12, 97);
}

function seasonWeight(year: number): number {
  const gap = Math.max(0, T20_REFERENCE_SEASON - year);
  return T20_RECENCY_DECAY ** gap;
}

interface BatBenchmark {
  avg: number;
  avgS: number;
  sr: number;
  srS: number;
  rpm: number;
  rpmS: number;
}

interface BowlBenchmark {
  wpm: number;
  wpmS: number;
  econ: number;
  econS: number;
  avg: number;
  avgS: number;
  sr: number;
  srS: number;
}

const LOW_ORDER_BAT: BatBenchmark = {
  avg: 13,
  avgS: 8,
  sr: 118,
  srS: 28,
  rpm: 5,
  rpmS: 4.5,
};
const LOW_ORDER_BOWL: BowlBenchmark = {
  wpm: 0.05,
  wpmS: 0.1,
  econ: 8.8,
  econS: 1.2,
  avg: 45,
  avgS: 10,
  sr: 60,
  srS: 12,
};

interface T20FormatConfig {
  base: number;
  bat: Record<Role, BatBenchmark>;
  bowl: Record<Role, BowlBenchmark>;
}

/** T20 role/format benchmarks (rate scales are calibration widths). */
const T20_CONFIG: Record<T20FormatKey, T20FormatConfig> = {
  ipl: {
    base: 66,
    bat: {
      BAT: { avg: 29.9, avgS: 5.7, sr: 146.7, srS: 14.8, rpm: 21.9, rpmS: 6.3 },
      WK: { avg: 31.1, avgS: 6.5, sr: 147.1, srS: 12.3, rpm: 22.8, rpmS: 6.6 },
      AR: { avg: 22.9, avgS: 4.7, sr: 140.2, srS: 13.7, rpm: 12.5, rpmS: 6.2 },
      PACE: LOW_ORDER_BAT,
      SPIN: LOW_ORDER_BAT,
    },
    bowl: {
      PACE: { wpm: 1.04, wpmS: 0.14, econ: 8.67, econS: 0.46, avg: 30, avgS: 6, sr: 24, srS: 6 },
      SPIN: { wpm: 1.08, wpmS: 0.17, econ: 7.77, econS: 0.6, avg: 28, avgS: 6, sr: 24, srS: 6 },
      AR: { wpm: 0.55, wpmS: 0.29, econ: 8.47, econS: 0.71, avg: 34, avgS: 8, sr: 27, srS: 7 },
      BAT: LOW_ORDER_BOWL,
      WK: LOW_ORDER_BOWL,
    },
  },
  t20i: {
    base: 72,
    bat: {
      BAT: { avg: 32.7, avgS: 6.5, sr: 140, srS: 16, rpm: 23.6, rpmS: 4.8 },
      WK: { avg: 29.8, avgS: 4.2, sr: 136, srS: 16, rpm: 24.1, rpmS: 4.6 },
      AR: { avg: 22.3, avgS: 6.1, sr: 137, srS: 15, rpm: 13.1, rpmS: 6.3 },
      PACE: LOW_ORDER_BAT,
      SPIN: LOW_ORDER_BAT,
    },
    bowl: {
      PACE: { wpm: 1.21, wpmS: 0.15, econ: 8.2, econS: 0.81, avg: 23.75, avgS: 4.16, sr: 17.34, srS: 2.2 },
      SPIN: { wpm: 1.25, wpmS: 0.3, econ: 7.29, econS: 0.58, avg: 21.84, avgS: 4.97, sr: 17.87, srS: 3.49 },
      AR: { wpm: 0.76, wpmS: 0.37, econ: 8.14, econS: 1.17, avg: 25.09, avgS: 5.93, sr: 18.63, srS: 4.31 },
      BAT: LOW_ORDER_BOWL,
      WK: LOW_ORDER_BOWL,
    },
  },
  otherT20: {
    base: 57,
    bat: {
      BAT: { avg: 29.6, avgS: 6.2, sr: 134, srS: 16, rpm: 21.5, rpmS: 6.8 },
      WK: { avg: 29.0, avgS: 3.7, sr: 133, srS: 15, rpm: 21.6, rpmS: 3.4 },
      AR: { avg: 23.1, avgS: 6.6, sr: 135, srS: 15, rpm: 12.9, rpmS: 6.8 },
      PACE: LOW_ORDER_BAT,
      SPIN: LOW_ORDER_BAT,
    },
    bowl: {
      PACE: { wpm: 1.15, wpmS: 0.17, econ: 8.48, econS: 0.53, avg: 25.33, avgS: 4.63, sr: 17.89, srS: 2.82 },
      SPIN: { wpm: 1.12, wpmS: 0.14, econ: 7.32, econS: 0.48, avg: 23.48, avgS: 3.54, sr: 19.2, srS: 2.47 },
      AR: { wpm: 0.74, wpmS: 0.33, econ: 8.05, econS: 1.01, avg: 26.55, avgS: 5.59, sr: 19.81, srS: 3.45 },
      BAT: LOW_ORDER_BOWL,
      WK: LOW_ORDER_BOWL,
    },
  },
};

/** Empirical-Bayes shrinkage constants. */
const K_SR_BALLS = 180;
const K_AVG_DISMISSALS = 10;
const K_RPM_MATCHES = 12;
const K_ECON_BALLS = 180;
const K_WPM_MATCHES = 12;
const K_BOWL_AVG_WICKETS = 12;
const K_BOWL_SR_WICKETS = 12;

/** Reliability scales (recency-weighted balls) for format shares and overall prior blend. */
const FORMAT_REL_SCALE = 240;
const OVERALL_REL_SCALE = 220;

const PRIOR: {
  bat: Record<Role, number>;
  bowl: Record<Role, number>;
} = {
  bat: { BAT: 47, WK: 47, AR: 45, PACE: 23, SPIN: 21 },
  bowl: { BAT: 19, WK: 19, AR: 45, PACE: 47, SPIN: 47 },
};

const FALLBACK_OVR: Record<Role, number> = {
  BAT: 48,
  WK: 48,
  AR: 47,
  PACE: 47,
  SPIN: 47,
};

const ROLE_WEIGHTS: Record<
  "BAT" | "WK" | "PACE" | "SPIN",
  { bat: number; bowl: number; fld: number }
> = {
  BAT: { bat: 0.94, bowl: 0, fld: 0.06 },
  WK: { bat: 0.92, bowl: 0, fld: 0.08 },
  PACE: { bat: 0, bowl: 0.94, fld: 0.06 },
  SPIN: { bat: 0, bowl: 0.94, fld: 0.06 },
};

const FIELD_BASE: Record<Role, { rate: number; scale: number }> = {
  WK: { rate: 0.6, scale: 0.28 },
  BAT: { rate: 0.35, scale: 0.2 },
  PACE: { rate: 0.25, scale: 0.18 },
  SPIN: { rate: 0.28, scale: 0.2 },
  AR: { rate: 0.35, scale: 0.2 },
};

interface Aggregate {
  weightedMatches: number;
  rawMatches: number;
  batting: {
    runs: number;
    balls: number;
    dismissals: number;
    phases: Record<T20PhaseKey, { runs: number; balls: number }>;
  };
  bowling: {
    balls: number;
    runs: number;
    wickets: number;
    phases: Record<T20PhaseKey, { balls: number; runs: number; wickets: number }>;
  };
  fielding: { catches: number; stumpings: number };
}

function emptyPhases<T>(make: () => T): Record<T20PhaseKey, T> {
  return {
    powerplay: make(),
    middle: make(),
    death: make(),
  };
}

function aggregateFormat(fr: T20FormatRecord): Aggregate {
  const agg: Aggregate = {
    weightedMatches: 0,
    rawMatches: 0,
    batting: {
      runs: 0,
      balls: 0,
      dismissals: 0,
      phases: emptyPhases(() => ({ runs: 0, balls: 0 })),
    },
    bowling: {
      balls: 0,
      runs: 0,
      wickets: 0,
      phases: emptyPhases(() => ({ balls: 0, runs: 0, wickets: 0 })),
    },
    fielding: { catches: 0, stumpings: 0 },
  };
  for (const [seasonKey, season] of Object.entries(fr.seasons)) {
    const year = Number(seasonKey);
    if (!Number.isFinite(year)) continue;
    const w = seasonWeight(year);
    const s = season as T20SeasonRecord;
    agg.rawMatches += s.matches;
    agg.weightedMatches += s.matches * w;
    agg.batting.runs += s.batting.runs * w;
    agg.batting.balls += s.batting.balls * w;
    agg.batting.dismissals += s.batting.dismissals * w;
    agg.bowling.balls += s.bowling.balls * w;
    agg.bowling.runs += s.bowling.runs * w;
    agg.bowling.wickets += s.bowling.wickets * w;
    agg.fielding.catches += s.fielding.catches * w;
    agg.fielding.stumpings += s.fielding.stumpings * w;
    for (const phase of PHASE_KEYS) {
      const bp = s.batting.phases[phase];
      agg.batting.phases[phase].runs += bp.runs * w;
      agg.batting.phases[phase].balls += bp.balls * w;
      const wp = s.bowling.phases[phase];
      agg.bowling.phases[phase].balls += wp.balls * w;
      agg.bowling.phases[phase].runs += wp.runs * w;
      agg.bowling.phases[phase].wickets += wp.wickets * w;
    }
  }
  return agg;
}

interface BatScore {
  score: number;
  raw: number;
}

function batFormatScore(
  agg: Aggregate,
  key: T20FormatKey,
  role: Role
): BatScore | null {
  const b = agg.batting;
  if (b.balls < T20_MIN_BATTING_BALLS) return null;
  const cfg = T20_CONFIG[key];
  const c = cfg.bat[role] ?? LOW_ORDER_BAT;

  const obsSr = (b.runs / b.balls) * 100;
  const srShrunk = c.sr + ((obsSr - c.sr) * b.balls) / (b.balls + K_SR_BALLS);
  const obsAvg = b.dismissals > 0 ? b.runs / b.dismissals : c.avg;
  const avgShrunk =
    c.avg + ((obsAvg - c.avg) * b.dismissals) / (b.dismissals + K_AVG_DISMISSALS);
  const matches = Math.max(agg.weightedMatches, 0.25);
  const obsRpm = b.runs / matches;
  const rpmShrunk =
    c.rpm + ((obsRpm - c.rpm) * matches) / (matches + K_RPM_MATCHES);

  const zSr = clamp((srShrunk - c.sr) / c.srS, -2.5, 2.5);
  const zAvg = clamp((avgShrunk - c.avg) / c.avgS, -2.5, 2.5);
  const zRpm = clamp((rpmShrunk - c.rpm) / c.rpmS, -2.5, 2.5);

  let raw: number;
  if (role === "PACE" || role === "SPIN") {
    raw = 0.22 * zAvg + 0.34 * zSr + 0.44 * zRpm;
  } else if (role === "AR") {
    raw = 0.3 * zAvg + 0.36 * zSr + 0.34 * zRpm;
  } else {
    raw = 0.36 * zAvg + 0.36 * zSr + 0.28 * zRpm;
  }
  return { score: scoreOf(raw, cfg.base), raw };
}

function bowlFormatScore(
  agg: Aggregate,
  key: T20FormatKey,
  role: Role
): BatScore | null {
  const b = agg.bowling;
  if (b.balls < T20_MIN_BOWLING_BALLS) return null;
  const cfg = T20_CONFIG[key];
  const c = cfg.bowl[role] ?? LOW_ORDER_BOWL;

  const obsEcon = (b.runs * 6) / b.balls;
  const econShrunk =
    c.econ + ((obsEcon - c.econ) * b.balls) / (b.balls + K_ECON_BALLS);
  const matches = Math.max(agg.weightedMatches, 0.25);
  const obsWpm = b.wickets / matches;
  const wpmShrunk =
    c.wpm + ((obsWpm - c.wpm) * matches) / (matches + K_WPM_MATCHES);

  const zWpm = clamp((wpmShrunk - c.wpm) / c.wpmS, -2.4, 2.5);
  const zEcon = clamp((c.econ - econShrunk) / c.econS, -2.4, 2.5);

  let raw: number;
  if (b.wickets > 0) {
    const obsAvg = b.runs / b.wickets;
    const avgShrunk =
      c.avg + ((obsAvg - c.avg) * b.wickets) / (b.wickets + K_BOWL_AVG_WICKETS);
    const obsSr = b.balls / b.wickets;
    const srShrunk =
      c.sr + ((obsSr - c.sr) * b.wickets) / (b.wickets + K_BOWL_SR_WICKETS);
    const zAvg = clamp((c.avg - avgShrunk) / c.avgS, -2.4, 2.5);
    const zSr = clamp((c.sr - srShrunk) / c.srS, -2.4, 2.5);
    raw = 0.3 * zWpm + 0.3 * zEcon + 0.22 * zAvg + 0.18 * zSr;
  } else {
    raw = 0.55 * zWpm + 0.45 * zEcon;
  }
  return { score: scoreOf(raw, cfg.base), raw };
}

interface FormatResult {
  key: T20FormatKey;
  agg: Aggregate;
  batting: BatScore | null;
  bowling: BatScore | null;
  battingRel: number;
  bowlingRel: number;
  totalRel: number;
}

function reliability(balls: number): number {
  return 1 - Math.exp(-Math.max(0, balls) / FORMAT_REL_SCALE);
}

function effectiveShares(
  entries: Array<{ key: T20FormatKey; rel: number }>
): Partial<Record<T20FormatKey, number>> {
  const baseSum = entries.reduce((s, e) => s + T20_FORMAT_WEIGHTS[e.key], 0);
  if (baseSum <= 0) return {};
  const raw = entries.map((e) => ({
    key: e.key,
    w: (T20_FORMAT_WEIGHTS[e.key] / baseSum) * e.rel,
  }));
  const total = raw.reduce((s, r) => s + r.w, 0);
  const out: Partial<Record<T20FormatKey, number>> = {};
  if (total <= 0) {
    // Degenerate case: keep the redistributed starting weights.
    for (const e of entries) out[e.key] = T20_FORMAT_WEIGHTS[e.key] / baseSum;
    return out;
  }
  for (const r of raw) out[r.key] = r.w / total;
  return out;
}

interface DisciplineResult {
  skill: number;
  blended: number | null;
  reliability: number;
  shares: Partial<Record<T20FormatKey, number>>;
  perFormat: Partial<Record<T20FormatKey, number>>;
  weightedBalls: number;
  weightedRuns: number;
  weightedWickets: number;
  weightedMatches: number;
}

function blendDiscipline(
  kind: "bat" | "bowl",
  results: FormatResult[],
  role: Role
): DisciplineResult {
  const prior = kind === "bat" ? PRIOR.bat[role] : PRIOR.bowl[role];
  const present = results.filter((r) =>
    kind === "bat"
      ? r.batting != null && r.agg.batting.balls >= T20_MIN_BATTING_BALLS
      : r.bowling != null && r.agg.bowling.balls >= T20_MIN_BOWLING_BALLS
  );
  if (!present.length) {
    return {
      skill: prior,
      blended: null,
      reliability: 0,
      shares: {},
      perFormat: {},
      weightedBalls: 0,
      weightedRuns: 0,
      weightedWickets: 0,
      weightedMatches: 0,
    };
  }
  const relOf = (r: FormatResult) =>
    kind === "bat" ? r.battingRel : r.bowlingRel;
  const shares = effectiveShares(
    present.map((r) => ({ key: r.key, rel: relOf(r) }))
  );
  let scoreSum = 0;
  let weightedBalls = 0;
  let weightedRuns = 0;
  let weightedWickets = 0;
  let weightedMatches = 0;
  const perFormat: Partial<Record<T20FormatKey, number>> = {};
  for (const r of present) {
    const share = shares[r.key] ?? 0;
    const score = kind === "bat" ? r.batting!.score : r.bowling!.score;
    scoreSum += score * share;
    perFormat[r.key] = Math.round(score);
    if (kind === "bat") {
      weightedBalls += r.agg.batting.balls * share;
      weightedRuns += r.agg.batting.runs * share;
    } else {
      weightedBalls += r.agg.bowling.balls * share;
      weightedRuns += r.agg.bowling.runs * share;
      weightedWickets += r.agg.bowling.wickets * share;
    }
    weightedMatches += r.agg.weightedMatches * share;
  }
  const totalBalls = present.reduce(
    (s, r) =>
      s + (kind === "bat" ? r.agg.batting.balls : r.agg.bowling.balls),
    0
  );
  const overallRel = 1 - Math.exp(-totalBalls / OVERALL_REL_SCALE);
  const skill = prior + (scoreSum - prior) * overallRel;
  return {
    skill,
    blended: scoreSum,
    reliability: overallRel,
    shares,
    perFormat,
    weightedBalls,
    weightedRuns,
    weightedWickets,
    weightedMatches,
  };
}

export interface T20RatingModelPlayer {
  id: string;
  role: Role;
  /** Birth date is metadata for age/potential/traits, never performance evidence. */
  birthDate?: string | null;
}

/**
 * Build a T20-only rating profile for a player from Cricsheet-derived T20
 * records. Deterministic and pure; a price passed on the player object is
 * never read.
 */
export function buildT20PlayerRatingProfile(
  player: T20RatingModelPlayer,
  record?: T20PlayerRecord | null
): PlayerRatingProfile {
  const role = player.role;
  const results: FormatResult[] = [];
  for (const key of FORMAT_KEYS) {
    const fr = record?.formats?.[key];
    if (!fr) continue;
    const agg = aggregateFormat(fr);
    if (agg.rawMatches <= 0) continue;
    const batting = batFormatScore(agg, key, role);
    const bowling = bowlFormatScore(agg, key, role);
    results.push({
      key,
      agg,
      batting,
      bowling,
      battingRel: reliability(agg.batting.balls),
      bowlingRel: reliability(agg.bowling.balls),
      totalRel: reliability(agg.batting.balls + agg.bowling.balls),
    });
  }

  // Formats with any usable discipline result for this player.
  const usedFormats = results.filter((r) => r.batting != null || r.bowling != null);
  const bat = blendDiscipline("bat", results, role);
  const bowl = blendDiscipline("bowl", results, role);

  const batUsable = bat.blended != null;
  const bowlUsable = bowl.blended != null;
  const evidenceOk =
    role === "BAT" || role === "WK"
      ? batUsable
      : role === "PACE" || role === "SPIN"
        ? bowlUsable
        : batUsable || bowlUsable;

  // Reporting shares for per-format scores: only formats that pass the
  // discipline threshold can contribute, using the role's own blend
  // (all-rounders average batting and bowling blend shares).
  const reportShares: Partial<Record<T20FormatKey, number>> = {};
  if (role === "BAT" || role === "WK") {
    for (const key of FORMAT_KEYS) {
      const share = bat.shares[key];
      if (share != null) reportShares[key] = share;
    }
  } else if (role === "PACE" || role === "SPIN") {
    for (const key of FORMAT_KEYS) {
      const share = bowl.shares[key];
      if (share != null) reportShares[key] = share;
    }
  } else if (batUsable && bowlUsable) {
    for (const key of FORMAT_KEYS) {
      const b = bat.shares[key];
      const w = bowl.shares[key];
      if (b == null && w == null) continue;
      reportShares[key] = 0.5 * ((b ?? 0) + (w ?? 0));
    }
  } else {
    const disciplineShares = batUsable ? bat.shares : bowl.shares;
    for (const key of FORMAT_KEYS) {
      const share = disciplineShares[key];
      if (share != null) reportShares[key] = share;
    }
  }

  let batting = clamp(bat.skill, 10, 98);
  let bowling = clamp(bowl.skill, 10, 98);

  // Experience uses raw T20 matches only (never non-T20 formats).
  const totalMatches = evidenceOk
    ? results.reduce((s, r) => s + r.agg.rawMatches, 0)
    : 0;
  const experience = 1 - Math.exp(-totalMatches / 85);

  // Effective format shares for reporting/phase aggregation (present = any T20 data).
  const presentForShare = results.filter(
    (r) => r.agg.batting.balls + r.agg.bowling.balls > 0
  );
  const formatShares = effectiveShares(
    presentForShare.map((r) => ({ key: r.key, rel: r.totalRel }))
  );

  // Fielding: recency-weighted catches (+ stumpings for WK) per match, T20 only.
  let fieldNum = 0;
  let fieldDen = 0;
  for (const r of presentForShare) {
    const share = formatShares[r.key] ?? 0;
    const matches = r.agg.weightedMatches;
    if (matches <= 0 || share <= 0) continue;
    const base = FIELD_BASE[role];
    const value =
      (r.agg.fielding.catches + (role === "WK" ? r.agg.fielding.stumpings : 0)) /
      matches;
    const z = clamp(
      ((value - base.rate) / base.scale) * (matches / (matches + 12)),
      -1.7,
      1.9
    );
    fieldNum += z * share;
    fieldDen += share;
  }
  const fieldMatches = presentForShare.reduce(
    (s, r) => s + r.agg.weightedMatches,
    0
  );
  let fielding: number;
  if (!evidenceOk || fieldDen <= 0 || fieldMatches < 5) {
    fielding = clamp(
      56 + 7 * experience + (role === "WK" ? 3 : 0),
      40,
      90
    );
  } else {
    const z = fieldNum / fieldDen;
    fielding = clamp(
      60 + 14 * z + 4 * experience + (role === "WK" ? 4 : 0),
      35,
      95
    );
  }

  const birth = player.birthDate || null;
  const ageKnown = !!birth;
  const ageRaw = ageKnown
    ? clamp(ageOnReferenceDate(birth) ?? 27, 16, 45)
    : null;
  const age = ageRaw ?? 27;

  const usedKeys = new Set(usedFormats.map((r) => r.key));
  const twoWay = batting >= 60 && bowling >= 60;
  const adaptability = clamp(
    30 +
      24 * experience +
      Math.min(9, usedKeys.size * 3) +
      (role === "AR" ? 6 : 0) +
      (twoWay ? 7 : 0) +
      Math.max(0, age - 26) * 0.9,
    25,
    92
  );

  if (ageKnown && age > 34) {
    const rate = (age - 34) * 0.39;
    const net = rate * (1 - 0.74 * (adaptability / 100));
    const applyBat = role !== "PACE" && role !== "SPIN";
    const applyBowl = role !== "BAT" && role !== "WK";
    if (applyBat) batting = Math.max(10, batting - net);
    if (applyBowl) bowling = Math.max(10, bowling - net);
  }

  let ovr: number;
  if (!evidenceOk) {
    ovr = FALLBACK_OVR[role];
  } else if (role === "AR") {
    const hi = Math.max(batting, bowling);
    const lo = Math.min(batting, bowling);
    const secondary =
      lo > 58 ? Math.min(4, 0.13 * (lo - 58)) : -Math.min(3, 0.1 * (58 - lo));
    ovr = hi + secondary + 0.05 * (fielding - 60);
  } else {
    const w = ROLE_WEIGHTS[role];
    ovr = w.bat * batting + w.bowl * bowling + w.fld * fielding;
    const secondary = role === "PACE" || role === "SPIN" ? batting : bowling;
    if (secondary > 58) ovr += Math.min(4, 0.14 * (secondary - 58));
  }
  ovr = clamp(ovr, 38, 98);

  // Match-day explosiveness from T20 rates only.
  const batS = bat.weightedBalls > 0 ? (bat.weightedRuns / bat.weightedBalls) * 100 : 0;
  const bowlEcon =
    bowl.weightedBalls > 0
      ? (bowl.weightedRuns * 6) / bowl.weightedBalls
      : 0;
  const bowlWpm =
    bowl.weightedMatches > 0 ? bowl.weightedWickets / bowl.weightedMatches : 0;

  let batExplosiveness = 0;
  let bowlExplosiveness = 0;
  if (role === "BAT" || role === "WK" || role === "AR") {
    const skillSpark = clamp((batting - 50) / 40, -0.5, 1.25);
    const srSpark =
      batS > 0 ? clamp((batS - 128) / 48, -0.5, 1.35) : 0;
    batExplosiveness = clamp(0.58 * skillSpark + 0.42 * srSpark, 0, 1.25);
  }
  if (role === "PACE" || role === "SPIN" || role === "AR") {
    const skillSpark = clamp((bowling - 50) / 40, -0.5, 1.25);
    const econSpark =
      bowlEcon > 0 ? clamp((8.6 - bowlEcon) / 1.8, -0.5, 1.3) : 0;
    const wpmSpark =
      bowl.weightedBalls >= 30
        ? clamp((bowlWpm - 0.75) / 0.75, -0.5, 1.25)
        : 0;
    bowlExplosiveness = clamp(
      0.44 * skillSpark + 0.3 * econSpark + 0.26 * wpmSpark,
      0,
      1.25
    );
  }
  const explosiveness =
    role === "BAT" || role === "WK"
      ? batExplosiveness
      : role === "PACE" || role === "SPIN"
        ? bowlExplosiveness
        : 0.72 * Math.max(batExplosiveness, bowlExplosiveness) +
          0.28 * Math.min(batExplosiveness, bowlExplosiveness);
  const primarySkill =
    role === "BAT" || role === "WK"
      ? batting
      : role === "AR"
        ? Math.max(batting, bowling)
        : bowling;

  const ageGap = !ageKnown
    ? 0
    : age <= 19
      ? 26
      : age <= 21
        ? 22
        : age <= 23
          ? 17
          : age <= 25
            ? 14
            : age <= 27
              ? 8
              : age <= 29
                ? 4
                : age <= 31
                  ? 1
                  : 0;
  const growthSignal = clamp(
    (evidenceOk ? 0.36 : 0.18) +
      0.64 * clamp((primarySkill - 42 + explosiveness * 14) / 60, 0, 1),
    ageKnown && age <= 25 && evidenceOk ? 0.45 : 0.18,
    1
  );
  let potential = clamp(
    Math.round(ovr + ageGap * growthSignal),
    Math.round(ovr),
    97
  );
  if (!evidenceOk) potential = Math.round(ovr);

  let youthBonus = 0;
  if (ageKnown) {
    youthBonus =
      age <= 21
        ? 16
        : age <= 24
          ? 10
          : age <= 27
            ? 4
            : age >= 38
              ? -16
              : age >= 35
                ? -10
                : 0;
  }
  const xFactor = clamp(
    Math.round(
      30 + 36 * explosiveness + 0.42 * (potential - ovr) + youthBonus
    ),
    20,
    98
  );
  const consistency = clamp(
    Math.round(
      30 +
        42 * experience +
        0.2 * (ovr - 55) -
        0.17 * (xFactor - 50) +
        (ageKnown && age >= 28 ? 4 : 0)
    ),
    22,
    96
  );
  const bigMatch = clamp(
    Math.round(
      32 +
        32 * experience +
        0.24 * (ovr - 55) +
        (ageKnown && age >= 28 ? 5 : 0) +
        (adaptability >= 75 ? 4 : 0)
    ),
    22,
    96
  );
  const trajectory: RatingTrajectory =
    !ageKnown || !evidenceOk
      ? "unknown"
      : age <= 23
        ? "rising"
        : age <= 29
          ? "peak"
          : age <= 33
            ? "plateau"
            : adaptability >= 64 && ovr >= 65
              ? "reinvented"
              : "declining";

  const roleSample =
    role === "BAT" || role === "WK"
      ? bat
      : role === "PACE" || role === "SPIN"
        ? bowl
        : bat.reliability >= bowl.reliability
          ? bat
          : bowl;
  const roleRel = roleSample.reliability;
  const maxFormatMatches = Math.max(
    0,
    ...results.map((r) => (r.key === "otherT20" ? 0 : r.agg.rawMatches))
  );

  let confidence: RatingConfidence;
  if (!evidenceOk || roleRel < 0.22 || totalMatches < 6) confidence = "low";
  else if (
    roleRel >= 0.78 &&
    totalMatches >= 70 &&
    maxFormatMatches >= 25
  ) {
    confidence = "high";
  } else if (roleRel >= 0.42 && totalMatches >= 18) confidence = "medium";
  else confidence = "low";

  if (roleRel < 0.18) confidence = "low";
  else if (roleRel < 0.36 && confidence === "high") confidence = "medium";

  const usedFormatKeys: T20FormatKey[] = evidenceOk
    ? FORMAT_KEYS.filter((key) => usedKeys.has(key))
    : [];
  const formatLabels: RatingFormatKey[] = usedFormatKeys.map((key) =>
    key === "otherT20" ? "t20" : key
  );
  const source: RatingSource = !evidenceOk
    ? "role-baseline"
    : usedFormatKeys.length === 1 && usedFormatKeys[0] === "ipl"
      ? "ipl-only"
      : "career-record";

  // Effective format shares and per-format rounded skill scores.
  // (reportShares is computed above from the role's usable blend.)
  const formatScores: Partial<
    Record<T20FormatKey, {
      share: number;
      matches: number;
      weightedBattingBalls: number;
      weightedBowlingBalls: number;
      batting?: number;
      bowling?: number;
    }>
  > = {};
  if (evidenceOk) {
    for (const r of usedFormats) {
      const key = r.key;
      const share = reportShares[key];
      if (share == null || share <= 0) continue;
      const battingScore = bat.perFormat[key];
      const bowlingScore = bowl.perFormat[key];
      const entry: (typeof formatScores)[T20FormatKey] = {
        share: round4(share),
        matches: r.agg.rawMatches,
        weightedBattingBalls: Math.round(r.agg.batting.balls),
        weightedBowlingBalls: Math.round(r.agg.bowling.balls),
      };
      if (battingScore != null) entry.batting = battingScore;
      if (bowlingScore != null) entry.bowling = bowlingScore;
      formatScores[key] = entry;
    }
  }

  // Recency + format-weighted phase rates (only phases with balls present).
  let phases: RatingPhaseStats | undefined;
  if (evidenceOk && presentForShare.length > 0) {
    const shareForPhase = (key: T20FormatKey) => {
      // Prefer the role discipline's shares when the overall share is absent.
      return (
        formatShares[key] ??
        bat.shares[key] ??
        bowl.shares[key] ??
        0
      );
    };
    const shareSum = presentForShare.reduce(
      (s, r) => s + shareForPhase(r.key),
      0
    );
    const norm = (key: T20FormatKey) =>
      shareSum > 0 ? shareForPhase(key) / shareSum : 0;
    const battingPhases: RatingPhaseStats["batting"] = {};
    const bowlingPhases: RatingPhaseStats["bowling"] = {};
    for (const phase of PHASE_KEYS) {
      let br = 0;
      let bb = 0;
      let wr = 0;
      let wb = 0;
      let ww = 0;
      for (const r of presentForShare) {
        const w = norm(r.key);
        if (w <= 0) continue;
        br += r.agg.batting.phases[phase].runs * w;
        bb += r.agg.batting.phases[phase].balls * w;
        wr += r.agg.bowling.phases[phase].runs * w;
        wb += r.agg.bowling.phases[phase].balls * w;
        ww += r.agg.bowling.phases[phase].wickets * w;
      }
      if (bb > 0.01) {
        const runs = round2(br);
        const balls = round2(bb);
        battingPhases[phase] = {
          runs,
          balls,
          strikeRate: balls > 0 ? round2((runs / balls) * 100) : null,
        };
      }
      if (wb > 0.01) {
        const runs = round2(wr);
        const balls = round2(wb);
        bowlingPhases[phase] = {
          runs,
          balls,
          wickets: round2(ww),
          economy: balls > 0 ? round2((runs * 6) / balls) : null,
        };
      }
    }
    phases = { batting: battingPhases, bowling: bowlingPhases };
  }

  const profile: PlayerRatingProfile = {
    ovr: Math.round(ovr),
    batting: Math.round(batting),
    bowling: Math.round(bowling),
    fielding: Math.round(fielding),
    potential,
    xFactor,
    consistency,
    bigMatch,
    adaptability: Math.round(adaptability),
    experience: Math.round(experience * 100),
    age: ageRaw,
    ageKnown,
    trajectory,
    confidence,
    source,
    formats: formatLabels,
    sampleMatches: totalMatches,
    model: T20_MODEL_VERSION,
  };
  if (phases) profile.phases = phases;
  if (evidenceOk && Object.keys(formatScores).length > 0) {
    profile.formatScores = formatScores;
  }
  return profile;
}
