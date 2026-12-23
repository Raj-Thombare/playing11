import type { Role } from "@/data/teams";
import type {
  CareerFormatKey,
  CareerFormatStats,
  CareerPlayerRecord,
  PlayerRatingProfile,
  RatingConfidence,
  RatingFormatKey,
  RatingModelPlayer,
  RatingSource,
  RatingTrajectory,
} from "./types";

/* ====================================================================
 * Pure stats-based rating model (no price / contract input anywhere).
 *
 * Evidence hierarchy: IPL career stats are the primary signal, blended
 * with T20I/ODI/Test and then domestic T20/List A/First-class records.
 * Each format is scored against role-specific benchmarks, shrunk for
 * sample size, and combined with absolute (not renormalised) weights so
 * a player with a tiny or missing record keeps a low-confidence rating
 * rather than inheriting a misleading average.
 * ==================================================================== */

export const RATING_MODEL_VERSION = "stats-v1";
export const RATING_REFERENCE_DATE = "2027-04-01";
const REFERENCE_MS = Date.UTC(2027, 3, 1);

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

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

/** Sample-size saturation: 1 - exp(-matches / scale). */
const saturation = (mat: number, scale = 14) =>
  1 - Math.exp(-Math.max(0, mat) / scale);

/** Empirical-Bayes style shrinkage of an observed rate toward the mean. */
const shrink = (obs: number, mean: number, mat: number, reg: number) =>
  mean + (obs - mean) * (mat / (mat + reg));

/** Map a raw z-score to 1–100 with softer penalties below average. */
function scoreOf(raw: number, base: number, slope = 35, k = 0.82): number {
  if (raw >= 0) return clamp(base + slope * Math.tanh(k * raw), 12, 97);
  return clamp(base + 27 * Math.tanh(0.78 * raw), 12, 97);
}

interface BatConfig {
  avg: number;
  avgS: number;
  rpm: number;
  rpmS: number;
  sr?: number;
  srS?: number;
  impact?: number;
  impS?: number;
}

interface BowlConfig {
  wpm: number;
  wpmS: number;
  econ: number;
  econS: number;
  avg: number;
  avgS: number;
  sr: number;
  srS: number;
}

interface FormatConfig {
  base: number;
  rel: number;
  kind: "t20" | "odi" | "test";
  scale: number;
  reg: number;
  expBalls: number;
  bat: Partial<Record<Role, BatConfig>>;
  bowl: Partial<Record<Role, BowlConfig>>;
}

const LOW_BAT: BatConfig = {
  avg: 13,
  avgS: 8,
  sr: 118,
  srS: 28,
  rpm: 5,
  rpmS: 4.5,
  impact: 0.02,
  impS: 0.05,
};

const LOWORDER_BAT: Record<RatingFormatKey, BatConfig> = {
  ipl: { avg: 17, avgS: 7, sr: 130, srS: 24, rpm: 7, rpmS: 4.5, impact: 0.025, impS: 0.05 },
  t20i: { avg: 16, avgS: 8, rpm: 7.5, rpmS: 5.5, impact: 0.03, impS: 0.05 },
  t20: { avg: 17, avgS: 8, rpm: 8, rpmS: 5.5, impact: 0.03, impS: 0.05 },
  odi: { avg: 21, avgS: 7, rpm: 12, rpmS: 6, impact: 0.06, impS: 0.07 },
  listA: { avg: 21, avgS: 8, rpm: 12, rpmS: 6, impact: 0.06, impS: 0.07 },
  test: { avg: 22, avgS: 7, rpm: 31, rpmS: 10, impact: 0.18, impS: 0.11 },
  fc: { avg: 23, avgS: 8, rpm: 32, rpmS: 11, impact: 0.19, impS: 0.11 },
};

const LOW_BOWL: BowlConfig = {
  wpm: 0.05,
  wpmS: 0.1,
  econ: 8.8,
  econS: 1.2,
  avg: 45,
  avgS: 10,
  sr: 60,
  srS: 12,
};

/** Role and format benchmarks from men's T20/first-class career records. */
const FORMAT_CONFIG: Record<RatingFormatKey, FormatConfig> = {
  ipl: {
    base: 66,
    rel: 0.46,
    kind: "t20",
    scale: 14,
    reg: 12,
    expBalls: 18,
    bat: {
      BAT: { avg: 29.9, avgS: 5.7, sr: 146.7, srS: 14.8, rpm: 21.9, rpmS: 6.3 },
      WK: { avg: 31.1, avgS: 6.5, sr: 147.1, srS: 12.3, rpm: 22.8, rpmS: 6.6 },
      AR: { avg: 22.9, avgS: 4.7, sr: 140.2, srS: 13.7, rpm: 12.5, rpmS: 6.2 },
      PACE: LOW_BAT,
      SPIN: LOW_BAT,
    },
    bowl: {
      PACE: { wpm: 1.04, wpmS: 0.14, econ: 8.67, econS: 0.46, avg: 30, avgS: 6, sr: 24, srS: 6 },
      SPIN: { wpm: 1.08, wpmS: 0.17, econ: 7.77, econS: 0.6, avg: 28, avgS: 6, sr: 24, srS: 6 },
      AR: { wpm: 0.55, wpmS: 0.29, econ: 8.47, econS: 0.71, avg: 34, avgS: 8, sr: 27, srS: 7 },
      BAT: LOW_BOWL,
      WK: LOW_BOWL,
    },
  },
  t20i: {
    base: 72,
    rel: 0.3,
    kind: "t20",
    scale: 18,
    reg: 16,
    expBalls: 18,
    bat: {
      BAT: { avg: 32.7, avgS: 6.5, rpm: 23.6, rpmS: 4.8, impact: 0.088, impS: 0.051 },
      WK: { avg: 29.8, avgS: 4.2, rpm: 24.1, rpmS: 4.6, impact: 0.097, impS: 0.052 },
      AR: { avg: 22.3, avgS: 6.1, rpm: 13.1, rpmS: 6.3, impact: 0.032, impS: 0.043 },
      PACE: LOW_BAT,
      SPIN: LOW_BAT,
    },
    bowl: {
      PACE: { wpm: 1.21, wpmS: 0.15, econ: 8.2, econS: 0.81, avg: 23.75, avgS: 4.16, sr: 17.34, srS: 2.2 },
      SPIN: { wpm: 1.25, wpmS: 0.3, econ: 7.29, econS: 0.58, avg: 21.84, avgS: 4.97, sr: 17.87, srS: 3.49 },
      AR: { wpm: 0.76, wpmS: 0.37, econ: 8.14, econS: 1.17, avg: 25.09, avgS: 5.93, sr: 18.63, srS: 4.31 },
      BAT: LOW_BOWL,
      WK: LOW_BOWL,
    },
  },
  t20: {
    base: 57,
    rel: 0.04,
    kind: "t20",
    scale: 18,
    reg: 16,
    expBalls: 18,
    bat: {
      BAT: { avg: 29.6, avgS: 6.2, rpm: 21.5, rpmS: 6.8, impact: 0.067, impS: 0.053 },
      WK: { avg: 29.0, avgS: 3.7, rpm: 21.6, rpmS: 3.4, impact: 0.074, impS: 0.027 },
      AR: { avg: 23.1, avgS: 6.6, rpm: 12.9, rpmS: 6.8, impact: 0.027, impS: 0.035 },
      PACE: LOW_BAT,
      SPIN: LOW_BAT,
    },
    bowl: {
      PACE: { wpm: 1.15, wpmS: 0.17, econ: 8.48, econS: 0.53, avg: 25.33, avgS: 4.63, sr: 17.89, srS: 2.82 },
      SPIN: { wpm: 1.12, wpmS: 0.14, econ: 7.32, econS: 0.48, avg: 23.48, avgS: 3.54, sr: 19.2, srS: 2.47 },
      AR: { wpm: 0.74, wpmS: 0.33, econ: 8.05, econS: 1.01, avg: 26.55, avgS: 5.59, sr: 19.81, srS: 3.45 },
      BAT: LOW_BOWL,
      WK: LOW_BOWL,
    },
  },
  odi: {
    base: 72,
    rel: 0.11,
    kind: "odi",
    scale: 18,
    reg: 18,
    expBalls: 48,
    bat: {
      BAT: { avg: 41.5, avgS: 10.7, rpm: 33.9, rpmS: 9.7, impact: 0.238, impS: 0.131 },
      WK: { avg: 40.3, avgS: 7.9, rpm: 32.5, rpmS: 5.3, impact: 0.21, impS: 0.083 },
      AR: { avg: 27.6, avgS: 8.4, rpm: 18.6, rpmS: 7.4, impact: 0.064, impS: 0.067 },
      PACE: LOW_BAT,
      SPIN: LOW_BAT,
    },
    bowl: {
      PACE: { wpm: 1.51, wpmS: 0.23, econ: 5.54, econS: 0.45, avg: 29.24, avgS: 4.22, sr: 31.77, srS: 4.41 },
      SPIN: { wpm: 1.48, wpmS: 0.24, econ: 4.78, econS: 0.41, avg: 27.76, avgS: 3.92, sr: 34.97, srS: 5.3 },
      AR: { wpm: 0.88, wpmS: 0.35, econ: 5.6, econS: 0.55, avg: 37.73, avgS: 8.28, sr: 40.63, srS: 8.98 },
      BAT: LOW_BOWL,
      WK: LOW_BOWL,
    },
  },
  listA: {
    base: 57,
    rel: 0.02,
    kind: "odi",
    scale: 18,
    reg: 18,
    expBalls: 48,
    bat: {
      BAT: { avg: 38.6, avgS: 9.6, rpm: 30.1, rpmS: 8.7, impact: 0.198, impS: 0.141 },
      WK: { avg: 39.2, avgS: 9.6, rpm: 31.3, rpmS: 5.5, impact: 0.209, impS: 0.096 },
      AR: { avg: 28.9, avgS: 9.3, rpm: 19.9, rpmS: 8.8, impact: 0.075, impS: 0.08 },
      PACE: LOW_BAT,
      SPIN: LOW_BAT,
    },
    bowl: {
      PACE: { wpm: 1.4, wpmS: 0.2, econ: 5.42, econS: 0.44, avg: 29.85, avgS: 5.16, sr: 33.0, srS: 4.72 },
      SPIN: { wpm: 1.63, wpmS: 0.39, econ: 4.77, econS: 0.6, avg: 25.37, avgS: 4.49, sr: 32.2, srS: 6.34 },
      AR: { wpm: 0.95, wpmS: 0.33, econ: 5.21, econS: 0.63, avg: 33.18, avgS: 7.51, sr: 38.5, srS: 8.32 },
      BAT: LOW_BOWL,
      WK: LOW_BOWL,
    },
  },
  test: {
    base: 75,
    rel: 0.09,
    kind: "test",
    scale: 12,
    reg: 18,
    expBalls: 120,
    bat: {
      BAT: { avg: 40.0, avgS: 5.4, rpm: 64.4, rpmS: 8.6, impact: 0.44, impS: 0.148 },
      WK: { avg: 37.5, avgS: 4.8, rpm: 59.3, rpmS: 6.7, impact: 0.385, impS: 0.098 },
      AR: { avg: 32.7, avgS: 8.4, rpm: 48.7, rpmS: 13.8, impact: 0.252, impS: 0.173 },
      PACE: LOW_BAT,
      SPIN: LOW_BAT,
    },
    bowl: {
      PACE: { wpm: 3.6, wpmS: 0.62, econ: 3.38, econS: 0.42, avg: 27.8, avgS: 5.08, sr: 49.37, srS: 6.62 },
      SPIN: { wpm: 3.38, wpmS: 0.73, econ: 3.18, econS: 0.29, avg: 28.95, avgS: 4.34, sr: 55.77, srS: 13.02 },
      AR: { wpm: 2.11, wpmS: 1.18, econ: 3.26, econS: 0.53, avg: 33.31, avgS: 8.68, sr: 61.22, srS: 12.14 },
      BAT: LOW_BOWL,
      WK: LOW_BOWL,
    },
  },
  fc: {
    base: 59,
    rel: 0.02,
    kind: "test",
    scale: 14,
    reg: 18,
    expBalls: 120,
    bat: {
      BAT: { avg: 42.5, avgS: 9.1, rpm: 64.4, rpmS: 13.9, impact: 0.468, impS: 0.166 },
      WK: { avg: 38.7, avgS: 8.6, rpm: 57.7, rpmS: 11.9, impact: 0.398, impS: 0.169 },
      AR: { avg: 33.1, avgS: 9.6, rpm: 46.4, rpmS: 14.6, impact: 0.272, impS: 0.172 },
      PACE: LOW_BAT,
      SPIN: LOW_BAT,
    },
    bowl: {
      PACE: { wpm: 3.35, wpmS: 0.55, econ: 3.29, econS: 0.39, avg: 26.96, avgS: 3.92, sr: 49.41, srS: 6.47 },
      SPIN: { wpm: 3.42, wpmS: 0.84, econ: 3.02, econS: 0.39, avg: 28.62, avgS: 4.64, sr: 57.26, srS: 9.47 },
      AR: { wpm: 2.08, wpmS: 1.06, econ: 3.2, econS: 0.37, avg: 31.77, avgS: 7.47, sr: 59.61, srS: 11.94 },
      BAT: LOW_BOWL,
      WK: LOW_BOWL,
    },
  },
};

type SelectedFormats = Partial<Record<RatingFormatKey, CareerFormatStats>>;

function iplFormat(player: RatingModelPlayer): CareerFormatStats | null {
  const s = player.stats;
  if (!(s.m > 0)) return null;
  return {
    mat: s.m,
    runs: s.runs || 0,
    avg: s.avg || null,
    // IPL career feed stores strike rate separately from the scorecard feeds.
    ...({ sr: s.sr || null } as object),
    hundreds: 0,
    fifties: 0,
    wickets: s.wkts || 0,
    balls: 0,
    bowlAvg: null,
    econ: s.econ || null,
    catches: null,
    stumpings: null,
  } as CareerFormatStats;
}

/** All usable formats, without double-counting aggregate competitions. */
export function selectFormats(
  player: RatingModelPlayer,
  career?: CareerPlayerRecord | null
): SelectedFormats {
  const all: SelectedFormats = {};
  const ipl = iplFormat(player);
  if (ipl) all.ipl = ipl;
  if (career?.formats) {
    for (const [key, value] of Object.entries(career.formats) as Array<
      [CareerFormatKey, CareerFormatStats | undefined]
    >) {
      if (value && value.mat > 0 && FORMAT_CONFIG[key]) all[key] = value;
    }
  }
  // Aggregate competitions are dropped when the higher-level record exists.
  if (all.t20i || all.ipl) delete all.t20;
  if (all.test) delete all.fc;
  if (all.odi) delete all.listA;
  return all;
}

function batScore(
  format: CareerFormatStats,
  cfg: FormatConfig,
  key: RatingFormatKey,
  role: Role
): { score: number; raw: number } {
  const mat = Math.max(1, format.mat);
  const runs = format.runs || 0;
  const rpm = runs / mat;
  const lowOrder = (role === "PACE" || role === "SPIN") && rpm >= 3.5;
  const c = (lowOrder ? LOWORDER_BAT[key] : cfg.bat[role]) || LOW_BAT;
  const reg = cfg.reg || 8;
  const hasSr = key === "ipl" && (format.sr ?? 0) > 0;
  const avg = format.avg != null && format.avg > 0 ? format.avg : null;
  const zRpm = clamp((shrink(rpm, c.rpm, mat, reg) - c.rpm) / c.rpmS, -2.5, 2.5);
  const zAvg =
    avg != null
      ? clamp((shrink(avg, c.avg, mat, reg) - c.avg) / c.avgS, -2.5, 2.5)
      : 0;
  const zSrRaw = hasSr
    ? clamp(
        (shrink(format.sr ?? 0, c.sr ?? 125, mat, reg) - (c.sr ?? 125)) /
          (c.srS ?? 25),
        -2.5,
        2.5
      )
    : 0;
  // Anchors with below-mean strike rates still add value; soften that penalty.
  const zSr = zSrRaw < 0 ? zSrRaw * 0.58 : zSrRaw;
  const impactRate =
    ((format.hundreds || 0) * 2 + (format.fifties || 0) * 0.45) / mat;
  const zImp = clamp(
    (shrink(impactRate, c.impact ?? 0.1, mat, reg) - (c.impact ?? 0.1)) /
      (c.impS ?? 0.2),
    -2.2,
    2.4
  );
  let raw: number;
  if (hasSr) {
    raw =
      avg != null
        ? 0.34 * zAvg + 0.34 * zSr + 0.32 * zRpm
        : 0.48 * zSr + 0.52 * zRpm;
  } else if (avg != null) {
    const wAvg = cfg.kind === "test" ? 0.54 : 0.46;
    const wImp = cfg.kind === "test" ? 0.2 : 0.22;
    raw = wAvg * zAvg + (1 - wAvg - wImp) * zRpm + wImp * zImp;
  } else {
    raw =
      (cfg.kind === "test" ? 0.64 : 0.7) * zRpm +
      (cfg.kind === "test" ? 0.36 : 0.3) * zImp;
  }
  if (runs === 0) raw = Math.min(raw, -1.65);
  return { score: scoreOf(raw, cfg.base), raw };
}

function bowlScore(
  format: CareerFormatStats,
  cfg: FormatConfig,
  key: RatingFormatKey,
  role: Role
): { score: number; raw: number } | null {
  const mat = Math.max(1, format.mat);
  const wkts = format.wickets || 0;
  const balls = format.balls || 0;
  const isIpl = key === "ipl";
  if (isIpl) {
    if (wkts < 5 || mat < 3) return null;
  } else if (!(balls >= 60 && wkts >= 2)) {
    return null;
  }
  const c = cfg.bowl[role] || LOW_BOWL;
  const reg = cfg.reg || 8;
  const wpm = wkts / mat;
  const zWpm = clamp((shrink(wpm, c.wpm, mat, reg) - c.wpm) / c.wpmS, -2.4, 2.5);
  const econ = format.econ;
  if (!(econ != null && econ > 0)) return null;
  const zEcon = clamp(
    (c.econ - shrink(econ, c.econ, mat, reg)) / c.econS,
    -2.4,
    2.5
  );
  let raw: number;
  if (!isIpl && format.bowlAvg != null && format.bowlAvg > 0 && balls > 0) {
    const bpb = balls / wkts;
    const zAvg = clamp(
      (c.avg - shrink(format.bowlAvg, c.avg, mat, reg)) / c.avgS,
      -2.4,
      2.5
    );
    const zSr = clamp(
      (c.sr - shrink(bpb, c.sr, mat, reg)) / c.srS,
      -2.4,
      2.5
    );
    raw = 0.28 * zWpm + 0.26 * zEcon + 0.26 * zAvg + 0.2 * zSr;
  } else {
    raw = 0.55 * zWpm + 0.45 * zEcon;
  }
  return { score: scoreOf(raw, cfg.base), raw };
}

interface BlendResult {
  raw: number | null;
  rel: number;
  per: Partial<Record<RatingFormatKey, number>>;
  evidence: number;
}

function blend(
  player: RatingModelPlayer,
  formats: SelectedFormats,
  kind: "bat" | "bowl"
): BlendResult {
  let num = 0;
  let den = 0;
  const per: Partial<Record<RatingFormatKey, number>> = {};
  for (const [formatKey, format] of Object.entries(formats) as Array<
    [RatingFormatKey, CareerFormatStats]
  >) {
    const cfg = FORMAT_CONFIG[formatKey];
    const result =
      kind === "bat"
        ? batScore(format, cfg, formatKey, player.role)
        : bowlScore(format, cfg, formatKey, player.role);
    if (!result) continue;
    let sample = format.mat;
    if (kind === "bowl") {
      if (formatKey === "ipl") {
        sample = Math.min(format.mat, (format.wickets || 0) / 0.85);
      } else {
        sample = Math.min(
          format.mat,
          (format.balls || 0) / (cfg.expBalls || 18)
        );
      }
    }
    const weight = cfg.rel * saturation(sample, cfg.scale || 14);
    num += result.score * weight;
    den += weight;
    per[formatKey] = Math.round(result.score);
  }
  if (den === 0) return { raw: null, rel: 0, per, evidence: 0 };
  const weighted = num / den;
  const peak = Math.max(0, ...Object.values(per));
  const peakBonus = peak > weighted ? 0.23 * (peak - weighted) : 0;
  return {
    raw: weighted + peakBonus,
    rel: 1 - Math.exp(-den / 0.26),
    per,
    evidence: den,
  };
}

type FieldBase = Partial<Record<RatingFormatKey, [rate: number, scale: number]>>;

const FIELD_BASE: Record<Role, FieldBase> = {
  WK: { t20i: [0.53, 0.14], t20: [0.53, 0.18], odi: [0.78, 0.26], listA: [0.92, 0.36], test: [2.28, 0.94], fc: [2.05, 0.88] },
  BAT: { t20i: [0.5, 0.18], t20: [0.4, 0.12], odi: [0.44, 0.14], listA: [0.4, 0.12], test: [0.96, 0.29], fc: [0.84, 0.27] },
  PACE: { t20i: [0.22, 0.16], t20: [0.2, 0.16], odi: [0.21, 0.15], listA: [0.22, 0.15], test: [0.35, 0.22], fc: [0.28, 0.22] },
  SPIN: { t20i: [0.26, 0.18], t20: [0.25, 0.18], odi: [0.2, 0.16], listA: [0.22, 0.16], test: [0.35, 0.25], fc: [0.32, 0.25] },
  AR: { t20i: [0.4, 0.17], t20: [0.4, 0.09], odi: [0.37, 0.14], listA: [0.4, 0.16], test: [0.72, 0.34], fc: [0.62, 0.23] },
};

function fieldScore(
  role: Role,
  formats: SelectedFormats,
  experience: number
): number {
  let num = 0;
  let den = 0;
  for (const [formatKey, format] of Object.entries(formats) as Array<
    [RatingFormatKey, CareerFormatStats]
  >) {
    if (!format || !(format.mat > 0) || format.catches == null) continue;
    const cfg = FORMAT_CONFIG[formatKey];
    const base = FIELD_BASE[role]?.[formatKey];
    if (!base) continue;
    const [rate, scale] = base;
    const value =
      ((format.catches || 0) + (role === "WK" ? format.stumpings || 0 : 0)) /
      format.mat;
    const z = clamp(
      ((value - rate) / scale) * (format.mat / (format.mat + 12)),
      -1.7,
      1.9
    );
    const weight =
      (cfg.rel / 0.5) * (role === "WK" ? 1.2 : 1) * saturation(format.mat, 18);
    if (!weight) continue;
    num += z * weight;
    den += weight;
  }
  if (den === 0) {
    return clamp(56 + 7 * experience + (role === "WK" ? 3 : 0), 40, 90);
  }
  const z = num / den;
  return clamp(
    60 + 14 * z + 4 * experience + (role === "WK" ? 4 : 0),
    35,
    95
  );
}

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

/**
 * Build a complete rating profile from a player's IPL stats plus an optional
 * validated career record. The function is deterministic and pure; it never
 * receives or reads a price.
 */
export function buildPlayerRatingProfile(
  player: RatingModelPlayer,
  career?: CareerPlayerRecord | null
): PlayerRatingProfile {
  const formats = selectFormats(player, career);
  const bat = blend(player, formats, "bat");
  const bowl = blend(player, formats, "bowl");
  const role = player.role;

  let batting =
    bat.raw == null
      ? PRIOR.bat[role]
      : PRIOR.bat[role] + (bat.raw - PRIOR.bat[role]) * bat.rel;
  let bowling =
    bowl.raw == null
      ? PRIOR.bowl[role]
      : PRIOR.bowl[role] + (bowl.raw - PRIOR.bowl[role]) * bowl.rel;
  batting = clamp(batting, 10, 98);
  bowling = clamp(bowling, 10, 98);

  const birth = career?.birthDate || null;
  const ageKnown = !!birth;
  const ageRaw = ageKnown ? clamp(ageOnReferenceDate(birth) ?? 27, 16, 45) : null;
  const age = ageRaw ?? 27;

  const t20Total = Math.max(
    formats.t20?.mat || 0,
    (formats.ipl?.mat || 0) + (formats.t20i?.mat || 0)
  );
  const fcTotal = Math.max(formats.fc?.mat || 0, formats.test?.mat || 0);
  const laTotal = Math.max(formats.listA?.mat || 0, formats.odi?.mat || 0);
  const totalMatches = t20Total + fcTotal + laTotal;
  const experience = 1 - Math.exp(-totalMatches / 85);
  const fielding = fieldScore(role, formats, experience);

  const evidenceOk = bat.raw != null || bowl.raw != null;
  const usedFormats = new Set([
    ...Object.keys(bat.per),
    ...Object.keys(bowl.per),
  ]);
  const formatsUsed = usedFormats.size;
  const twoWay = batting >= 60 && bowling >= 60;
  const adaptability = clamp(
    30 +
      24 * experience +
      Math.min(9, formatsUsed * 2) +
      (role === "AR" ? 6 : 0) +
      (twoWay ? 7 : 0) +
      Math.max(0, age - 26) * 0.9,
    25,
    92
  );

  if (ageKnown && age > 34) {
    // Age decline is softened by adaptability (reinvention / skill maintenance).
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
    // All-rounders: primary skill leads; the weaker skill only nudges OVR.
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

  const ipl = formats.ipl;
  let batExplosiveness = 0;
  let bowlExplosiveness = 0;
  if (role === "BAT" || role === "WK" || role === "AR") {
    const skillSpark = clamp((batting - 50) / 40, -0.5, 1.25);
    const srSpark =
      (ipl?.sr ?? 0) > 0
        ? clamp(((ipl?.sr ?? 0) - 128) / 48, -0.5, 1.35)
        : 0;
    batExplosiveness = clamp(
      0.58 * skillSpark + 0.42 * srSpark,
      0,
      1.25
    );
  }
  if (role === "PACE" || role === "SPIN" || role === "AR") {
    const skillSpark = clamp((bowling - 50) / 40, -0.5, 1.25);
    const econSpark =
      (ipl?.econ ?? 0) > 0
        ? clamp((8.6 - (ipl?.econ ?? 0)) / 1.8, -0.5, 1.3)
        : 0;
    const wpmSpark =
      ipl && ipl.mat >= 5
        ? clamp(
            (((ipl.wickets || 0) / ipl.mat) - 0.75) / 0.75,
            -0.5,
            1.25
          )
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
      0.64 *
        clamp((primarySkill - 42 + explosiveness * 14) / 60, 0, 1),
    ageKnown && age <= 25 && evidenceOk ? 0.45 : 0.18,
    1
  );
  let potential = clamp(
    Math.round(ovr + ageGap * growthSignal),
    Math.round(ovr),
    97
  );
  if (!evidenceOk) potential = ovr; // no data: don't invent a ceiling

  let youthBonus = 0;
  if (ageKnown) {
    youthBonus =
      age <= 21 ? 16 : age <= 24 ? 10 : age <= 27 ? 4 : age >= 38 ? -16 : age >= 35 ? -10 : 0;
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

  const roleRel =
    role === "BAT" || role === "WK"
      ? bat.rel
      : role === "AR"
        ? Math.max(bat.rel, bowl.rel)
        : bowl.rel;
  const roleEvidence =
    role === "BAT" || role === "WK"
      ? bat.evidence
      : role === "AR"
        ? Math.max(bat.evidence, bowl.evidence)
        : bowl.evidence;

  let confidence: RatingConfidence;
  if (!evidenceOk || roleRel < 0.22 || totalMatches < 6) confidence = "low";
  else if (
    roleRel >= 0.78 &&
    totalMatches >= 70 &&
    ((formats.ipl?.mat ?? 0) >= 25 ||
      (formats.t20i?.mat ?? 0) >= 25 ||
      (formats.odi?.mat ?? 0) >= 35 ||
      (formats.test?.mat ?? 0) >= 20)
  ) {
    confidence = "high";
  } else if (roleRel >= 0.42 && totalMatches >= 18) confidence = "medium";
  else confidence = "low";

  if (roleEvidence < 0.18) confidence = "low";
  else if (roleEvidence < 0.36 && confidence === "high") confidence = "medium";

  const evidenceFromNonIpl = [...usedFormats].some((key) => key !== "ipl");
  const source: RatingSource = !evidenceOk
    ? "role-baseline"
    : evidenceFromNonIpl
      ? "career-record"
      : "ipl-only";

  return {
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
    formats: Object.keys(formats) as RatingFormatKey[],
    sampleMatches: totalMatches,
  };
}
