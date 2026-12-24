/**
 * Build `src/data/t20Records.json` for the MI, RCB and GT active squads from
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
 * from https://cricsheet.org/downloads/ on demand. Only derived MI/RCB/GT
 * records are checked in; raw Cricsheet archives are not committed.
 *
 * Three-state player identities are matched by scorecard name AND Cricsheet
 * registry ID, so same-name players (e.g. the three Rashid Khans) are never
 * merged. Cricsheet withholds Afghanistan men's-team and Afghanistan Premier
 * League matches, so that coverage gap is documented in the metadata.
 *
 * Run with: npm run build:t20
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { PLAYERS } from "../src/data/players";
import type { Player, Role } from "../src/data/teams";
import { T20_MODEL_TEAMS } from "../src/lib/ratings/t20Model";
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

interface CricsheetIdentity {
  /** Scorecard name as printed in Cricsheet JSON. */
  name: string;
  /** Cricsheet registry ID, used to separate same-name players. */
  registryId: string;
}

/** Verified Cricsheet scorecard names + registry IDs for active MI/RCB/GT players. */
const CRICSHEET_IDENTITIES: Record<string, CricsheetIdentity[]> = {
  "MI-jasprit-bumrah": [{ name: "JJ Bumrah", registryId: "462411b3" }],
  "MI-arshdeep-singh": [{ name: "Arshdeep Singh", registryId: "244048f6" }],
  "MI-suryakumar-yadav": [{ name: "SA Yadav", registryId: "271f83cd" }],
  "MI-rohit-sharma": [{ name: "RG Sharma", registryId: "740742ef" }],
  "MI-tilak-varma": [{ name: "Tilak Varma", registryId: "b0482a1d" }],
  "MI-naman-dhir": [{ name: "Naman Dhir", registryId: "fffa744b" }],
  "MI-will-jacks": [{ name: "WG Jacks", registryId: "9caf69a1" }],
  "MI-sherfane-rutherford": [{ name: "SE Rutherford", registryId: "d014d5ac" }],
  "MI-shardul-thakur": [{ name: "SN Thakur", registryId: "1abb78f8" }],
  "MI-mitchell-santner": [{ name: "MJ Santner", registryId: "e4a0deae" }],
  "MI-ryan-rickelton": [{ name: "RD Rickelton", registryId: "e66732f8" }],
  "MI-corbin-bosch": [{ name: "C Bosch", registryId: "172dff15" }],
  "MI-ashwani-kumar": [{ name: "Ashwani Kumar", registryId: "d45c29b1" }],
  "MI-krish-bhagat": [{ name: "Krish Bhagat", registryId: "e48a4814" }],
  "MI-raghu-sharma": [{ name: "Raghu Sharma", registryId: "5b615e7c" }],
  "MI-quinton-de-kock": [{ name: "Q de Kock", registryId: "372455c4" }],
  "MI-raj-angad-bawa": [{ name: "RA Bawa", registryId: "ba6b2f91" }],
  "MI-matheesha-pathirana": [{ name: "M Pathirana", registryId: "64839cb3" }],
  "MI-sdnv-prasad": [{ name: "SDNV Prasad", registryId: "5b7c8d40" }],
  "MI-jhathavedh-subramanyan": [{ name: "J Subramanyan", registryId: "eb19d010" }],
  "MI-kartik-yadav": [{ name: "Kartik Yadav", registryId: "3f906330" }],
  "MI-navpreet-singh": [],
  "MI-divyansh-joshi": [],
  "MI-rahul-kumar": [],
  "RCB-virat-kohli": [{ name: "V Kohli", registryId: "ba607b88" }],
  "RCB-josh-hazlewood": [{ name: "JR Hazlewood", registryId: "03806cf8" }],
  "RCB-phil-salt": [{ name: "PD Salt", registryId: "3d284ca3" }],
  "RCB-rajat-patidar": [{ name: "RM Patidar", registryId: "c740ea83" }],
  "RCB-jitesh-sharma": [{ name: "JM Sharma", registryId: "800d2d97" }],
  "RCB-bhuvneshwar-kumar": [{ name: "B Kumar", registryId: "2e81a32d" }],
  "RCB-venkatesh-iyer": [{ name: "VR Iyer", registryId: "a24be938" }],
  "RCB-rasikh-dar": [{ name: "Rasikh Salam", registryId: "b8527c3d" }],
  "RCB-krunal-pandya": [{ name: "KH Pandya", registryId: "5b8c830e" }],
  "RCB-yash-dayal": [{ name: "Yash Dayal", registryId: "7210d461" }],
  "RCB-tim-david": [{ name: "TH David", registryId: "f1f99156" }],
  "RCB-suyash-sharma": [{ name: "Suyash Sharma", registryId: "9440ef41" }],
  "RCB-devdutt-padikkal": [{ name: "D Padikkal", registryId: "2c25d4f5" }],
  "RCB-jacob-duffy": [{ name: "JA Duffy", registryId: "dadbdb68" }],
  "RCB-nuwan-thushara": [{ name: "N Thushara", registryId: "ee1b6c27" }],
  "RCB-romario-shepherd": [{ name: "R Shepherd", registryId: "c5aef772" }],
  "RCB-jordan-cox": [{ name: "JM Cox", registryId: "ff154ecd" }],
  "RCB-kanishk-chouhan": [{ name: "K Chouhan", registryId: "4014f320" }],
  "RCB-vicky-ostwal": [{ name: "VK Ostwal", registryId: "996e8568" }],
  "RCB-abhinandan-singh": [{ name: "Abhinandan Singh", registryId: "82c10dac" }],
  "RCB-shahrukh-khan": [{ name: "M Shahrukh Khan", registryId: "7dcb9bc9" }],
  "RCB-manvanth-kumar": [{ name: "L Manvanth Kumar", registryId: "73aee6dd" }],
  "RCB-pratyush-kumar": [{ name: "Pratyush Kumar", registryId: "87657dc6" }],
  "RCB-badal-rawat": [{ name: "Badal Rawat", registryId: "5b437ef5" }],
  "RCB-tom-curran": [{ name: "TK Curran", registryId: "e86754b2" }],
  "GT-suryansh-shedge": [{ name: "Suryansh Shedge", registryId: "970ddd24" }],
  "GT-rashid-khan": [{ name: "Rashid Khan", registryId: "5f547c8b" }],
  "GT-shubman-gill": [{ name: "Shubman Gill", registryId: "b4b99816" }],
  "GT-jos-buttler": [{ name: "JC Buttler", registryId: "99b75528" }],
  "GT-mohammed-siraj": [{ name: "Mohammed Siraj", registryId: "2f49c897" }],
  "GT-kagiso-rabada": [{ name: "K Rabada", registryId: "e62dd25d" }],
  "GT-prasidh-krishna": [{ name: "M Prasidh Krishna", registryId: "85e0cf10" }],
  "GT-harshal-patel": [{ name: "HV Patel", registryId: "f986ca1a" }],
  "GT-sai-sudharsan": [{ name: "B Sai Sudharsan", registryId: "d5130a30" }],
  "GT-jason-holder": [{ name: "JO Holder", registryId: "0f721006" }],
  "GT-rahul-tewatia": [{ name: "R Tewatia", registryId: "39a2dfa8" }],
  "GT-washington-sundar": [{ name: "Washington Sundar", registryId: "f19ccfad" }],
  "GT-glenn-phillips": [{ name: "GD Phillips", registryId: "9a46c4e5" }],
  "GT-r-sai-kishore": [{ name: "R Sai Kishore", registryId: "c7a995d3" }],
  "GT-arshad-khan": [
    { name: "Arshad Khan", registryId: "12314277" },
    { name: "Arshad Khan (2)", registryId: "12314277" },
  ],
  "GT-ashok-sharma": [{ name: "Ashok Sharma", registryId: "50c09020" }],
  "GT-jayant-yadav": [{ name: "J Yadav", registryId: "81049310" }],
  "GT-kumar-kushagra": [{ name: "Kumar Kushagra", registryId: "57ca01b3" }],
  "GT-anuj-rawat": [{ name: "Anuj Rawat", registryId: "c8f5f961" }],
  "GT-nishant-sindhu": [{ name: "N Sindhu", registryId: "3cea23da" }],
  "GT-manav-suthar": [{ name: "MJ Suthar", registryId: "025c4400" }],
  "GT-tom-banton": [{ name: "T Banton", registryId: "25f7b7d6" }],
  "GT-anrich-nortje": [{ name: "A Nortje", registryId: "acdc62f5" }],
  "GT-md-kounain-quraishi": [
    { name: "Md Kounain Quraishi", registryId: "26d4bd85" },
  ],
  "GT-yash-rathod": [{ name: "YV Rathod", registryId: "5e941faa" }],
};

/**
 * Known same-name players that share a scorecard name with a mapped target.
 * Any other registry ID for a mapped scorecard name fails the build.
 */
const ALLOWED_NAMESAKE_REGISTRY_IDS: Record<string, string[]> = {
  "Rashid Khan": [
    "69cccff3", // Rashid Khan (Nepal)
    "1eaac48d", // Rashid Khan (Belgium)
  ],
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
  "RCB-rasikh-dar":
    "Cricsheet scorecards list him as Rasikh Salam (registry ID b8527c3d); the same player, matched by registry ID.",
  "RCB-kanishk-chouhan":
    "Matched K Chouhan (Haryana, Syed Mushtaq Ali Trophy 2026/27) by Cricsheet registry ID 4014f320.",
  "RCB-vicky-ostwal":
    "Matched VK Ostwal (Maharashtra, Syed Mushtaq Ali Trophy 2026/27) by Cricsheet registry ID 996e8568.",
  "RCB-manvanth-kumar":
    "Matched L Manvanth Kumar (Karnataka, Syed Mushtaq Ali Trophy 2026/27) by Cricsheet registry ID 73aee6dd.",
  "RCB-pratyush-kumar":
    "Matched Pratyush Kumar (Jharkhand, Syed Mushtaq Ali Trophy 2026/27; born 10 Sep 2007) by Cricsheet registry ID 87657dc6.",
  "RCB-badal-rawat":
    "Matched Badal Rawat (Puducherry, Syed Mushtaq Ali Trophy 2026/27) by Cricsheet registry ID 5b437ef5.",
  "GT-rashid-khan":
    "Cricsheet registry ID 5f547c8b excludes same-name players Rashid Khan of Nepal (69cccff3) and Belgium (1eaac48d). Cricsheet withholds 166 Afghanistan men's-team/Afghanistan Premier League matches, so his Afghanistan T20Is are absent from the source data; only non-withheld IPL, league and ICC World XI T20 matches are counted.",
  "GT-arshad-khan":
    "Cricsheet scorecards use both Arshad Khan and Arshad Khan (2) for the same player (registry ID 12314277); both names are mapped and filtered by registry ID.",
  "GT-md-kounain-quraishi":
    "Matched Md Kounain Quraishi (Jharkhand, Syed Mushtaq Ali Trophy 2026/27) by Cricsheet registry ID 26d4bd85.",
  "GT-yash-rathod":
    "Matched YV Rathod (Vidarbha, Syed Mushtaq Ali Trophy 2021/22 and 2026/27) by Cricsheet registry ID 5e941faa.",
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
  // Active MI, RCB and GT squads (retired/released excluded), in T20 scope order.
  return T20_MODEL_TEAMS.flatMap((team) =>
    PLAYERS.filter(
      (p) => p.team === team && !p.retired && p.status !== "released"
    )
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
  if (squad.length !== 74) {
    console.warn(
      `Expected 74 MI/RCB/GT active players, found ${squad.length}. Update expectations if the rosters changed.`
    );
  }
  const byId = new Map(squad.map((p) => [p.id, p]));
  const identitiesByName = new Map<
    string,
    Array<{ playerId: string; registryId: string }>
  >();
  const registryOwner = new Map<string, string>();
  const players: Record<string, T20PlayerRecord> = {};
  for (const p of squad) {
    const identities = CRICSHEET_IDENTITIES[p.id];
    if (!identities) {
      throw new Error(
        `No Cricsheet identity mapping for active T20-scope player ${p.id} (${p.name}) — verify and add it to CRICSHEET_IDENTITIES in scripts/build-t20-records.ts`
      );
    }
    for (const identity of identities) {
      const { name, registryId } = identity;
      if (!name || !registryId) {
        throw new Error(
          `Incomplete Cricsheet identity for ${p.id} (${p.name}): both scorecard name and registry ID are required`
        );
      }
      const owner = registryOwner.get(registryId);
      if (owner && owner !== p.id) {
        throw new Error(
          `Cricsheet registry ID ${registryId} is mapped to both ${owner} and ${p.id} — resolve the namesake conflict`
        );
      }
      registryOwner.set(registryId, p.id);
      const list = identitiesByName.get(name) ?? [];
      if (
        list.some(
          (e) => e.playerId === p.id && e.registryId === registryId
        )
      ) {
        throw new Error(
          `Duplicate Cricsheet identity entry: ${p.id} ${name} ${registryId}`
        );
      }
      list.push({ playerId: p.id, registryId });
      identitiesByName.set(name, list);
    }
    const rec: T20PlayerRecord = {
      name: p.name,
      role: p.role as Role,
      cricsheetNames: identities.map((identity) => identity.name),
      formats: {},
    };
    if (IDENTITY_NOTES[p.id]) rec.identityNote = IDENTITY_NOTES[p.id];
    players[p.id] = rec;
  }

  const competitionCounts: Record<string, number> = {};
  const seenMatchIds = new Set<string>();
  let matchesScanned = 0;
  let matchesMatched = 0;
  let namesakeSightings = 0;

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
      const registryPeople: Record<string, string> =
        info.registry?.people && typeof info.registry.people === "object"
          ? info.registry.people
          : {};

      // Find target players in either XI by scorecard name AND registry ID.
      // Same-name players with a different registry ID are namesakes and are
      // skipped; only explicitly documented namesake IDs are tolerated.
      const present = new Map<string, string>(); // playerId -> scorecard name
      for (const teamPlayers of Object.values(playersByTeam)) {
        for (const name of teamPlayers || []) {
          const candidates = identitiesByName.get(name);
          if (!candidates) continue;
          const registryId = registryPeople[name];
          if (!registryId) {
            throw new Error(
              `Cricsheet scorecard name "${name}" has no registry ID in ${ds.dir}/${file} — cannot verify identity`
            );
          }
          const match = candidates.find((c) => c.registryId === registryId);
          if (match) {
            if (!present.has(match.playerId)) {
              present.set(match.playerId, name);
            }
            continue;
          }
          const allowedNamesakes = ALLOWED_NAMESAKE_REGISTRY_IDS[name] ?? [];
          if (!allowedNamesakes.includes(registryId)) {
            throw new Error(
              `Unexpected Cricsheet registry ID ${registryId} for scorecard name "${name}" in ${ds.dir}/${file} (mapped to ${candidates.map((c) => c.registryId).join(", ")})`
            );
          }
          namesakeSightings += 1;
        }
      }
      if (!present.size) continue;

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

      for (const [playerId, cricsheetName] of present) {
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
      title: "T20 career records for the MI, RCB and GT active squads",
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
        "Raw, unweighted career evidence stored by format and calendar season for the MI, RCB and GT active squads. Recency weighting, sample-shrinkage and the 60/25/15 format blend live in the T20 rating model. Players are matched by scorecard name and Cricsheet registry ID; namesakes are excluded and identity/coverage notes are recorded per player. Cricsheet withholds 166 Afghanistan men's-team and Afghanistan Premier League matches, so Afghanistan T20Is (including Rashid Khan's) and Afghan-opposition matches are absent from the source data and are not fabricated.",
    },
    players: orderedPlayers,
  };

  const outPath = path.join(process.cwd(), "src", "data", "t20Records.json");
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(
    `Scanned ${matchesScanned} matches, matched ${matchesMatched} MI/RCB/GT-squad matches across ${DATASETS.length} T20 datasets (skipped ${namesakeSightings} namesake sightings).`
  );
  console.log(
    `Wrote T20 records for ${squad.length} MI/RCB/GT players to ${outPath}.`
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
