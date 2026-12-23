/**
 * Build `src/data/t20Records.json` for the Mumbai Indians active squad from
 * Cricsheet ball-by-ball JSON (IPL, men's T20Is and other men's T20 leagues).
 *
 * The output is raw, unweighted career evidence keyed by format and season:
 *   - batting / bowling / fielding totals
 *   - powerplay (overs 1-6), middle (7-15) and death (16-20) splits
 *   - Super Overs excluded
 *
 * The T20 rating model (`src/lib/ratings/t20Model.ts`) applies recency,
 * sample-size shrinkage and format weights (IPL 60 / T20I 25 / other 15).
 *
 * Data is cached under CRICSHEET_CACHE (default OS temp dir) and downloaded
 * from https://cricsheet.org/downloads/ on demand. Only derived MI records
 * are checked in; raw Cricsheet archives are not committed.
 *
 * Run with: npm run build:t20
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { PLAYERS } from "../src/data/players";
import type { Player, Role } from "../src/data/teams";
import type {
  T20BattingRecord,
  T20BowlingRecord,
  T20FieldingRecord,
  T20FormatKey,
  T20FormatRecord,
  T20PhaseKey,
  T20PlayerRecord,
  T20RecordsFile,
  T20SeasonRecord,
} from "../src/lib/ratings/types";

const CACHE_DIR =
  process.env.CRICSHEET_CACHE ||
  path.join(os.tmpdir(), "iplxi-cricsheet");

interface Dataset {
  format: T20FormatKey;
  /** Directory name inside the cache. */
  dir: string;
  /** Zip filename on cricsheet.org/downloads/. */
  zip: string;
  /** Competition code used for the otherT20 breakdown. */
  code: string;
  label: string;
}

const OTHER_T20: Dataset[] = [
  { code: "bbl", label: "Big Bash League", dir: "bbl_male", zip: "bbl_male_json.zip" },
  { code: "bpl", label: "Bangladesh Premier League", dir: "bpl_male", zip: "bpl_male_json.zip" },
  { code: "cpl", label: "Caribbean Premier League", dir: "cpl_male", zip: "cpl_male_json.zip" },
  { code: "ctc", label: "CSA T20 Challenge", dir: "ctc_male", zip: "ctc_male_json.zip" },
  { code: "etpl", label: "European T20 Premier League", dir: "etpl_male", zip: "etpl_male_json.zip" },
  { code: "ilt", label: "International League T20", dir: "ilt_male", zip: "ilt_male_json.zip" },
  { code: "ipt", label: "Cricket Ireland Inter-Provincial Twenty20 Trophy", dir: "ipt_male", zip: "ipt_male_json.zip" },
  { code: "lpl", label: "Lanka Premier League", dir: "lpl_male", zip: "lpl_male_json.zip" },
  { code: "mct", label: "Major Clubs T20 Tournament", dir: "mct_male", zip: "mct_male_json.zip" },
  { code: "mlc", label: "Major League Cricket", dir: "mlc_male", zip: "mlc_male_json.zip" },
  { code: "msl", label: "Mzansi Super League", dir: "msl_male", zip: "msl_male_json.zip" },
  { code: "npl", label: "Nepal Premier League", dir: "npl_male", zip: "npl_male_json.zip" },
  { code: "ntb", label: "T20 Blast", dir: "ntb_male", zip: "ntb_male_json.zip" },
  { code: "pro20", label: "CSA Pro20", dir: "pro20_male", zip: "pro20_male_json.zip" },
  { code: "psl", label: "Pakistan Super League", dir: "psl_male", zip: "psl_male_json.zip" },
  { code: "sat", label: "SA20", dir: "sat_male", zip: "sat_male_json.zip" },
  { code: "sma", label: "Syed Mushtaq Ali Trophy", dir: "sma_male", zip: "sma_male_json.zip" },
  { code: "ssm", label: "Super Smash", dir: "ssm_male", zip: "ssm_male_json.zip" },
].map((d) => ({ ...d, format: "otherT20" as const }));

const DATASETS: Dataset[] = [
  {
    format: "ipl",
    dir: "ipl_json",
    zip: "ipl_male_json.zip",
    code: "ipl",
    label: "Indian Premier League",
  },
  {
    format: "t20i",
    dir: "t20s_male_json",
    zip: "t20s_male_json.zip",
    code: "t20i",
    label: "Men's T20 Internationals",
  },
  ...OTHER_T20,
];

/** Verified Cricsheet scorecard names for the current MI active squad. */
const CRICSHEET_NAMES: Record<string, string[]> = {
  "MI-jasprit-bumrah": ["JJ Bumrah"],
  "MI-arshdeep-singh": ["Arshdeep Singh"],
  "MI-suryakumar-yadav": ["SA Yadav"],
  "MI-rohit-sharma": ["RG Sharma"],
  "MI-tilak-varma": ["Tilak Varma"],
  "MI-naman-dhir": ["Naman Dhir"],
  "MI-will-jacks": ["WG Jacks"],
  "MI-sherfane-rutherford": ["SE Rutherford"],
  "MI-shardul-thakur": ["SN Thakur"],
  "MI-mitchell-santner": ["MJ Santner"],
  "MI-ryan-rickelton": ["RD Rickelton"],
  "MI-corbin-bosch": ["C Bosch"],
  "MI-ashwani-kumar": ["Ashwani Kumar"],
  "MI-krish-bhagat": ["Krish Bhagat"],
  "MI-raghu-sharma": ["Raghu Sharma"],
  "MI-quinton-de-kock": ["Q de Kock"],
  "MI-raj-angad-bawa": ["RA Bawa"],
  "MI-matheesha-pathirana": ["M Pathirana"],
  "MI-sdnv-prasad": ["SDNV Prasad"],
  "MI-jhathavedh-subramanyan": ["J Subramanyan"],
  "MI-kartik-yadav": ["Kartik Yadav"],
  "MI-navpreet-singh": [],
  "MI-divyansh-joshi": [],
  "MI-rahul-kumar": [],
};

const IDENTITY_NOTES: Record<string, string> = {
  "MI-jhathavedh-subramanyan":
    "Matched J Subramanyan (Tamil Nadu, Syed Mushtaq Ali Trophy 2026/27): one match, below the minimum sample so the model returns the role baseline.",
  "MI-kartik-yadav":
    "Matched Kartik Yadav (Uttar Pradesh, Syed Mushtaq Ali Trophy 2026/27): one match, below the minimum sample so the model returns the role baseline.",
  "MI-navpreet-singh":
    "No matching Cricsheet scorecard record found; model returns the role baseline.",
  "MI-divyansh-joshi":
    "No matching Cricsheet scorecard record found; model returns the role baseline.",
  "MI-rahul-kumar":
    "Cricsheet's only Rahul Kumar (Bihar, Syed Mushtaq Ali Trophy 2020/21) bowled in both matches; probable namesake of this uncapped batter, so excluded and left on the role baseline.",
};

const PHASE_KEYS: T20PhaseKey[] = ["powerplay", "middle", "death"];
const BOWLER_WICKET_KINDS = new Set([
  "bowled",
  "caught",
  "caught and bowled",
  "lbw",
  "stumped",
  "hit wicket",
]);

function emptyBatting(): T20BattingRecord {
  return {
    inns: 0,
    runs: 0,
    balls: 0,
    dismissals: 0,
    phases: {
      powerplay: { runs: 0, balls: 0 },
      middle: { runs: 0, balls: 0 },
      death: { runs: 0, balls: 0 },
    },
  };
}

function emptyBowling(): T20BowlingRecord {
  return {
    inns: 0,
    balls: 0,
    runs: 0,
    wickets: 0,
    phases: {
      powerplay: { balls: 0, runs: 0, wickets: 0 },
      middle: { balls: 0, runs: 0, wickets: 0 },
      death: { balls: 0, runs: 0, wickets: 0 },
    },
  };
}

function emptyFielding(): T20FieldingRecord {
  return { catches: 0, stumpings: 0 };
}

function emptySeason(): T20SeasonRecord {
  return {
    matches: 0,
    batting: emptyBatting(),
    bowling: emptyBowling(),
    fielding: emptyFielding(),
  };
}

/** Extract only *.json entries from a zip buffer using stored/deflate methods. */
function extractZip(zipPath: string, destDir: string): void {
  const buf = fs.readFileSync(zipPath);
  let eocd = -1;
  const minPos = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error(`Not a zip archive: ${zipPath}`);
  const entries = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  let p = cdOffset;
  fs.mkdirSync(destDir, { recursive: true });
  let written = 0;
  for (let i = 0; i < entries; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) {
      throw new Error(`Corrupt central directory in ${zipPath}`);
    }
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    p += 46 + nameLen + extraLen + commentLen;
    if (!name.endsWith(".json")) continue;
    if (buf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`Corrupt local header in ${zipPath}`);
    }
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const compressed = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? compressed : zlib.inflateRawSync(compressed);
    fs.writeFileSync(path.join(destDir, path.basename(name)), data);
    written += 1;
  }
  if (!written) throw new Error(`No JSON files found in ${zipPath}`);
}

async function ensureDataset(ds: Dataset): Promise<string> {
  const dir = path.join(CACHE_DIR, ds.dir);
  if (
    fs.existsSync(dir) &&
    fs.readdirSync(dir).some((f) => f.endsWith(".json"))
  ) {
    return dir;
  }
  const zipPath = path.join(CACHE_DIR, ds.zip);
  if (!fs.existsSync(zipPath)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const url = `https://cricsheet.org/downloads/${ds.zip}`;
    console.log(`Downloading ${url} ...`);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
    }
    fs.writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
  }
  fs.mkdirSync(dir, { recursive: true });
  extractZip(zipPath, dir);
  return dir;
}

function targetPlayers(): Player[] {
  // Current MI active squad: excludes released and retired players.
  return PLAYERS.filter(
    (p) => p.team === "MI" && !p.retired && p.status !== "released"
  );
}

function ensureFormat(
  record: T20PlayerRecord,
  key: T20FormatKey
): T20FormatRecord {
  if (!record.formats[key]) record.formats[key] = { seasons: {} };
  return record.formats[key]!;
}

function ensureSeason(
  format: T20FormatRecord,
  year: number
): T20SeasonRecord {
  const key = String(year);
  if (!format.seasons[key]) format.seasons[key] = emptySeason();
  return format.seasons[key];
}

function phaseForOver(overIndex: number): T20PhaseKey {
  if (overIndex < 6) return "powerplay";
  if (overIndex < 15) return "middle";
  return "death";
}

function matchYear(info: Record<string, unknown>): number | null {
  const dates = info.dates;
  if (Array.isArray(dates) && typeof dates[0] === "string") {
    const y = Number(dates[0].slice(0, 4));
    if (Number.isFinite(y) && y > 2000) return y;
  }
  const season = String(info.season ?? "");
  const m = season.match(/(\d{4})(?:\/(\d{2,4}))?/);
  if (!m) return null;
  const first = Number(m[1]);
  const second = m[2]
    ? Number(m[2].length === 2 ? `${m[1].slice(0, 2)}${m[2]}` : m[2])
    : first;
  return Math.max(first, second);
}

function sortFormatRecord(fr: T20FormatRecord): T20FormatRecord {
  const seasons: Record<string, T20SeasonRecord> = {};
  for (const key of Object.keys(fr.seasons).sort((a, b) => Number(a) - Number(b))) {
    const s = fr.seasons[key];
    const sortedPhases = <T>(phases: Record<T20PhaseKey, T>): Record<T20PhaseKey, T> => ({
      powerplay: phases.powerplay,
      middle: phases.middle,
      death: phases.death,
    });
    seasons[key] = {
      matches: s.matches,
      batting: { ...s.batting, phases: sortedPhases(s.batting.phases) },
      bowling: { ...s.bowling, phases: sortedPhases(s.bowling.phases) },
      fielding: { ...s.fielding },
    };
  }
  const out: T20FormatRecord = { seasons };
  if (fr.competitions) {
    out.competitions = {};
    for (const c of Object.keys(fr.competitions).sort()) {
      out.competitions[c] = fr.competitions[c];
    }
  }
  return out;
}

async function main(): Promise<void> {
  const squad = targetPlayers();
  if (squad.length !== 24) {
    console.warn(
      `Expected 24 MI active players, found ${squad.length}. Update expectations if roster changed.`
    );
  }
  const byId = new Map(squad.map((p) => [p.id, p]));
  const reverseNames = new Map<string, string>();
  const players: Record<string, T20PlayerRecord> = {};
  for (const p of squad) {
    if (!Object.prototype.hasOwnProperty.call(CRICSHEET_NAMES, p.id)) {
      throw new Error(
        `No Cricsheet identity mapping for active MI player ${p.id} (${p.name}) — verify and add it to CRICSHEET_NAMES in scripts/build-t20-records.ts`
      );
    }
    const names = CRICSHEET_NAMES[p.id] ?? [];
    const rec: T20PlayerRecord = {
      name: p.name,
      role: p.role as Role,
      cricsheetNames: names,
      formats: {},
    };
    if (IDENTITY_NOTES[p.id]) rec.identityNote = IDENTITY_NOTES[p.id];
    players[p.id] = rec;
    for (const n of names) {
      if (reverseNames.has(n)) {
        throw new Error(`Duplicate Cricsheet name mapping: ${n}`);
      }
      reverseNames.set(n, p.id);
    }
  }

  const registryIdByName = new Map<string, string>();
  const registryIdByPlayer = new Map<string, string>();
  const playerByRegistryId = new Map<string, string>();
  const validateRegistryIdentity = (
    present: Array<{ playerId: string; cricsheetName: string }>,
    registryPeople: Record<string, string>
  ) => {
    for (const entry of present) {
      const registryId = registryPeople[entry.cricsheetName];
      if (!registryId) continue;
      const knownNameId = registryIdByName.get(entry.cricsheetName);
      if (knownNameId && knownNameId !== registryId) {
        throw new Error(
          `Cricsheet name "${entry.cricsheetName}" resolves to multiple registry IDs (${knownNameId}, ${registryId}) — verify identity mapping`
        );
      }
      registryIdByName.set(entry.cricsheetName, registryId);
      const knownPlayerId = registryIdByPlayer.get(entry.playerId);
      if (knownPlayerId && knownPlayerId !== registryId) {
        throw new Error(
          `MI player ${entry.playerId} resolves to multiple Cricsheet registry IDs (${knownPlayerId}, ${registryId}) — verify identity mapping`
        );
      }
      registryIdByPlayer.set(entry.playerId, registryId);
      const knownPlayer = playerByRegistryId.get(registryId);
      if (knownPlayer && knownPlayer !== entry.playerId) {
        throw new Error(
          `Cricsheet registry ID ${registryId} is mapped to both ${knownPlayer} and ${entry.playerId} — resolve the namesake conflict`
        );
      }
      playerByRegistryId.set(registryId, entry.playerId);
    }
  };

  const competitionCounts: Record<string, number> = {};
  const seenMatchIds = new Set<string>();
  let matchesScanned = 0;
  let matchesMatched = 0;

  for (const ds of DATASETS) {
    const dir = await ensureDataset(ds);
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort();
    competitionCounts[ds.dir] = files.length;
    for (const file of files) {
      const matchId = file.replace(/\.json$/, "");
      if (seenMatchIds.has(matchId)) {
        console.warn(`Duplicate Cricsheet match id ${matchId} (${ds.dir}); skipped.`);
        continue;
      }
      let j: any;
      try {
        j = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      } catch {
        continue;
      }
      matchesScanned += 1;
      const info = j.info || {};
      const playersByTeam: Record<string, string[]> = info.players || {};

      // Find target players in either XI.
      const present: Array<{ playerId: string; cricsheetName: string }> = [];
      for (const teamPlayers of Object.values(playersByTeam)) {
        for (const name of teamPlayers || []) {
          const pid = reverseNames.get(name);
          if (pid) present.push({ playerId: pid, cricsheetName: name });
        }
      }
      if (!present.length) continue;

      const registryPeople: Record<string, string> =
        info.registry?.people && typeof info.registry.people === "object"
          ? info.registry.people
          : {};
      validateRegistryIdentity(present, registryPeople);

      const innings = Array.isArray(j.innings) ? j.innings : [];
      const playingInnings = innings.filter(
        (inn: any) =>
          !inn.super_over &&
          Array.isArray(inn.overs) &&
          inn.overs.some(
            (ov: any) => Array.isArray(ov.deliveries) && ov.deliveries.length > 0
          )
      );
      if (!playingInnings.length) continue; // abandoned / no play

      const year = matchYear(info);
      if (year == null) continue;
      seenMatchIds.add(matchId);
      matchesMatched += 1;

      // A player can only appear once in a match.
      const deduped = new Map<string, string>();
      for (const entry of present) deduped.set(entry.playerId, entry.cricsheetName);

      for (const [playerId, cricsheetName] of deduped) {
        const rec = players[playerId];
        if (!rec || !byId.has(playerId)) continue;
        const fr = ensureFormat(rec, ds.format);
        if (ds.format === "otherT20") {
          fr.competitions ??= {};
          fr.competitions[ds.code] = (fr.competitions[ds.code] || 0) + 1;
        }
        const season = ensureSeason(fr, year);
        season.matches += 1;

        for (const inn of playingInnings) {
          let battedInInnings = false;
          let bowledInInnings = false;
          const overs: any[] = inn.overs || [];
          for (let oi = 0; oi < overs.length; oi++) {
            const ov = overs[oi];
            const overIndex =
              typeof ov.over === "number" ? ov.over : oi;
            const phase = phaseForOver(overIndex);
            const deliveries: any[] = ov.deliveries || [];
            for (const d of deliveries) {
              const extras = d.extras || {};
              if (d.batter === cricsheetName || d.non_striker === cricsheetName) {
                battedInInnings = true;
              }
              if (d.batter === cricsheetName) {
                const runs = Number(d.runs?.batter || 0);
                season.batting.runs += runs;
                season.batting.phases[phase].runs += runs;
                if (!extras.wides) {
                  season.batting.balls += 1;
                  season.batting.phases[phase].balls += 1;
                }
              }
              if (d.bowler === cricsheetName) {
                bowledInInnings = true;
                const runsConceded =
                  Number(d.runs?.batter || 0) +
                  Number(extras.wides || 0) +
                  Number(extras.noballs || 0);
                season.bowling.runs += runsConceded;
                season.bowling.phases[phase].runs += runsConceded;
                if (!extras.wides && !extras.noballs) {
                  season.bowling.balls += 1;
                  season.bowling.phases[phase].balls += 1;
                }
              }
              for (const w of d.wickets || []) {
                const kind = String(w.kind || "");
                if (w.player_out === cricsheetName && kind !== "retired hurt") {
                  season.batting.dismissals += 1;
                }
                // Fielding credit (catches and stumpings; run-outs omitted).
                if (kind === "caught" || kind === "stumped") {
                  for (const f of w.fielders || []) {
                    if (f?.name === cricsheetName) {
                      if (kind === "caught") season.fielding.catches += 1;
                      else season.fielding.stumpings += 1;
                    }
                  }
                } else if (kind === "caught and bowled" && d.bowler === cricsheetName) {
                  season.fielding.catches += 1;
                }
                // Bowler wickets (excludes run-outs, retired, obstruction).
                if (d.bowler === cricsheetName && BOWLER_WICKET_KINDS.has(kind)) {
                  season.bowling.wickets += 1;
                  season.bowling.phases[phase].wickets += 1;
                }
              }
            }
          }
          if (battedInInnings) season.batting.inns += 1;
          if (bowledInInnings) season.bowling.inns += 1;
        }
      }
    }
  }

  // Normalise key order for a stable checked-in file.
  const orderedPlayers: Record<string, T20PlayerRecord> = {};
  for (const p of squad) {
    const rec = players[p.id];
    const formats: T20PlayerRecord["formats"] = {};
    for (const key of ["ipl", "t20i", "otherT20"] as const) {
      if (rec.formats[key]) {
        formats[key] = sortFormatRecord(rec.formats[key]!);
      }
    }
    rec.formats = formats;
    orderedPlayers[p.id] = rec;
  }

  const payload: T20RecordsFile = {
    meta: {
      title: "T20 career records for the Mumbai Indians active squad",
      source:
        "Cricsheet ball-by-ball JSON (https://cricsheet.org): IPL, men's T20 internationals and men's T20 competitions listed below. Super Overs excluded.",
      generatedAt: new Date().toISOString().slice(0, 10),
      referenceDate: "2027-04-01",
      phaseDefinition:
        "powerplay = overs 1-6 (over index 0-5); middle = overs 7-15 (6-14); death = overs 16-20 (15-19). Batting balls faced exclude wides; bowling balls exclude wides and no-balls, and runs conceded exclude byes, leg-byes and penalties.",
      competitions: {
        ipl: "Indian Premier League",
        t20i: "Men's T20 Internationals",
        otherT20: Object.fromEntries(OTHER_T20.map((d) => [d.code, d.label])),
      },
      players: squad.length,
      notes:
        "Raw, unweighted career evidence stored by format and calendar season. Recency weighting, sample-shrinkage and the 60/25/15 format blend live in the T20 rating model. Only the MI active squad is updated by this T20 model for now; namesakes with conflicting roles are excluded and documented per player.",
    },
    players: orderedPlayers,
  };

  const outPath = path.join(process.cwd(), "src", "data", "t20Records.json");
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(
    `Scanned ${matchesScanned} matches, matched ${matchesMatched} MI-squad matches across ${DATASETS.length} T20 datasets.`
  );
  console.log(
    `Wrote T20 records for ${squad.length} MI players to ${outPath}.`
  );
  for (const p of squad) {
    const rec = orderedPlayers[p.id];
    const bits: string[] = [];
    for (const key of ["ipl", "t20i", "otherT20"] as const) {
      const fr = rec.formats[key];
      if (!fr) continue;
      const seasons = Object.keys(fr.seasons);
      let matches = 0;
      let ballsFaced = 0;
      let ballsBowled = 0;
      for (const s of Object.values(fr.seasons)) {
        matches += s.matches;
        ballsFaced += s.batting.balls;
        ballsBowled += s.bowling.balls;
      }
      bits.push(
        `${key}:${matches}m/${seasons[0] ?? "-"}-${seasons[seasons.length - 1] ?? "-"}(${ballsFaced}bf,${ballsBowled}bb)`
      );
    }
    console.log(`  ${p.name}: ${bits.join(" | ") || "no matching T20 record"}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
