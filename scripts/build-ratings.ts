/**
 * Build `src/data/playerRatings.json` from the app's cricket records.
 *
 * Inputs:
 *   - IPL career stats in `src/data/players.ts`
 *   - validated international/domestic career records in `src/data/careerRecords.json`
 *   - T20-only Cricsheet records for every active IPL squad in `src/data/t20Records.json`
 *
 * The pure models in `src/lib/ratings/model.ts` (general) and
 * `src/lib/ratings/t20Model.ts` (T20-only, all active squads) derive
 * every skill and OVR from cricket records only — never from auction price,
 * bid or contract fee.
 *
 * Run with: npm run build:ratings
 */
import fs from "node:fs";
import path from "node:path";
import { PLAYERS } from "../src/data/players";
import type { Player } from "../src/data/teams";
import {
  RATING_MODEL_VERSION,
  RATING_REFERENCE_DATE,
  buildPlayerRatingProfile,
} from "../src/lib/ratings/model";
import {
  T20_FORMAT_WEIGHTS,
  T20_MODEL_TEAMS,
  T20_MODEL_VERSION,
  T20_RECENCY_DECAY,
  T20_REFERENCE_SEASON,
  buildT20PlayerRatingProfile,
} from "../src/lib/ratings/t20Model";
import type {
  CareerRecordsFile,
  PlayerRatingProfile,
  PlayerRatingsFile,
  RatingConfidence,
  RatingSource,
  T20RecordsFile,
} from "../src/lib/ratings/types";

const dataPath = (...parts: string[]) =>
  path.join(process.cwd(), "src", "data", ...parts);

const careerFile = JSON.parse(
  fs.readFileSync(dataPath("careerRecords.json"), "utf8")
) as CareerRecordsFile;
if (!careerFile?.players || typeof careerFile.players !== "object") {
  throw new Error("src/data/careerRecords.json is missing its players map");
}

const t20Path = dataPath("t20Records.json");
if (!fs.existsSync(t20Path)) {
  throw new Error(
    "src/data/t20Records.json is missing — run npm run build:t20 to derive it from Cricsheet data"
  );
}
const t20File = JSON.parse(fs.readFileSync(t20Path, "utf8")) as T20RecordsFile;
if (!t20File?.players || typeof t20File.players !== "object") {
  throw new Error("src/data/t20Records.json is missing its players map");
}

/** Active squads for every franchise: current T20-only model scope (matches build-t20-records). */
const t20TargetIds = new Set(
  PLAYERS.filter(
    (p) =>
      p.team != null &&
      T20_MODEL_TEAMS.includes(p.team) &&
      !p.retired &&
      p.status !== "released"
  ).map((p) => p.id)
);

const bySource: Record<RatingSource, number> = {
  "career-record": 0,
  "ipl-only": 0,
  "role-baseline": 0,
};
const byConfidence: Record<RatingConfidence, number> = {
  low: 0,
  medium: 0,
  high: 0,
};

function modelPlayer(p: Player) {
  return {
    id: p.id,
    role: p.role,
    stats: p.stats,
  };
}

const profiles: Record<string, PlayerRatingProfile> = {};
for (const p of PLAYERS) {
  const career = careerFile.players[p.id] ?? null;
  let profile: PlayerRatingProfile;
  if (t20TargetIds.has(p.id)) {
    profile = buildT20PlayerRatingProfile(
      { id: p.id, role: p.role, birthDate: career?.birthDate ?? null },
      t20File.players[p.id] ?? null
    );
  } else {
    profile = buildPlayerRatingProfile(modelPlayer(p), career);
  }
  profiles[p.id] = profile;
  bySource[profile.source] += 1;
  byConfidence[profile.confidence] += 1;
}

const payload: PlayerRatingsFile = {
  meta: {
    modelVersion: RATING_MODEL_VERSION,
    referenceDate: RATING_REFERENCE_DATE,
    source:
      "General model: IPL career records (src/data/players.ts) + international/domestic career records (src/data/careerRecords.json). Active squads: T20-only model using Cricsheet IPL, men's T20I and other men's T20 records (src/data/t20Records.json).",
    scale:
      "OVR 1–100 current ability, mapped from role/format-normalised z-scores against T20/first-class benchmarks. Potential and match-day traits are separate fields, never folded into OVR.",
    players: PLAYERS.length,
    careerRecords: Object.keys(careerFile.players).length,
    bySource,
    byConfidence,
    notes:
      "Ratings depend only on cricket records: no auction price, bid, reserve or retention fee is passed to either model. Active-squad profiles use T20 data only (IPL 60%, T20Is 25%, other T20s 15%, redistributed when missing; recent seasons weighted more; small samples shrunk; role defaults for no usable sample) and carry model t20-stats-v2. Cricsheet withholds 166 Afghanistan men's-team/Afghanistan Premier League matches, so Afghanistan T20Is (including Rashid Khan's) and Afghan-opposition matches are absent from the T20 evidence source. Players outside active squads keep the general stats-v1 model. Compare-and-rebuild via npm run build:ratings.",
    t20Model: {
      version: T20_MODEL_VERSION,
      scope:
        "All active IPL squads; players outside those squads retain the general stats-v1 profile",
      players: t20TargetIds.size,
      recordsFile: "src/data/t20Records.json",
      source:
        t20File.meta?.source ??
        "Cricsheet ball-by-ball T20 JSON (IPL, men's T20Is, other men's T20 competitions)",
      formatWeights: T20_FORMAT_WEIGHTS,
      recencyDecay: T20_RECENCY_DECAY,
      referenceSeason: T20_REFERENCE_SEASON,
      notes:
        "T20-only evidence: Test/ODI statistics never enter these profiles. Starting format weights are redistributed across formats present and scaled by recency-weighted sample reliability; seasons decay by recencyDecay per year back from referenceSeason (latest season = 1.0). Each rate is shrunk toward its role/format benchmark and the blend is shrunk toward a low-confidence role prior; no usable sample returns the role baseline. Powerplay/middle/death phase stats are stored on the profile.",
    },
  },
  players: profiles,
};

const outPath = path.join(process.cwd(), "src", "data", "playerRatings.json");
fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
console.log(
  `Wrote ratings for ${PLAYERS.length} players using ${payload.meta.careerRecords} career records (${t20TargetIds.size} active-squad T20-only profiles from ${Object.keys(t20File.players).length} T20 records) to ${outPath}` +
    ` (${JSON.stringify(bySource)}, confidence ${JSON.stringify(byConfidence)}).`
);

async function publishRatings(): Promise<void> {
  const { loadEnvLocal, upsertPlayerRatings } = await import("./seed-ratings");
  loadEnvLocal();
  if (!process.env.DATABASE_URL) {
    console.log("DATABASE_URL is not set — ratings file written, database not updated.");
    return;
  }
  const { Pool } = await import("pg");
  const url = process.env.DATABASE_URL;
  const pool = new Pool({
    connectionString: url,
    ssl: url.includes("sslmode=require") ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 15_000,
  });
  try {
    const n = await upsertPlayerRatings(pool, payload);
    console.log(`Stored ${n} rating profiles in player_ratings.`);
  } finally {
    await pool.end();
  }
}

void publishRatings().catch((e) => {
  console.error("FAIL:", (e as Error).message);
  process.exit(1);
});
