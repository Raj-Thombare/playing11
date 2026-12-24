/**
 * Neon Postgres access layer — the app's source of truth for reference data.
 *
 * Server-side only by construction: `pg` pulls in node builtins, so a client
 * import fails the build. Reads happen in server components / route handlers;
 * scrape-derived data (rosters, photos) is written here first and then read
 * back from here (scripts/seed-photos.ts, /api/photo).
 */
import { Pool, types } from "pg";
import type { BatHand, BowlStyle, Player, Team, Trade, Stats, TeamId, Role, Status } from "@/data/teams";
import type { PlayerRatingProfile } from "@/lib/ratings/types";

// int8/numeric come back as strings by default — parse them
types.setTypeParser(20, (v) => parseInt(v, 10)); // int8
types.setTypeParser(1700, parseFloat); // numeric
// `date` → plain 'YYYY-MM-DD' (the default Date parser shifts by timezone)
types.setTypeParser(1082, (v) => v);

let pool: Pool | null = null;

function getPool(): Pool {
  if (pool) return pool;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set — add it to .env.local");
  }
  pool = new Pool({
    connectionString: url,
    // Neon's TLS certs are rejected by node's default CA list
    ssl: url.includes("sslmode=require") ? { rejectUnauthorized: false } : undefined,
    max: 6,
    connectionTimeoutMillis: 15_000,
    idleTimeoutMillis: 30_000,
  });
  pool.on("error", (err) => console.error("pg pool error", err));
  return pool;
}

export async function query<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T[]> {
  const r = await getPool().query(text, params);
  return r.rows as T[];
}

async function one<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string,
  params: unknown[] = []
): Promise<T | undefined> {
  const rows = await query<T>(text, params);
  return rows[0];
}

/* ------------------------------------------------------------------ */
/* failure handling — pages render a readable panel instead of Next's   */
/* opaque "Application error" digest when Neon is unreachable           */
/* ------------------------------------------------------------------ */

export type DbResult<T> = { ok: true; data: T } | { ok: false; error: string };

export function describeDbError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (raw.includes("DATABASE_URL is not set")) {
    return "DATABASE_URL is not set in this deployment — add it in Vercel → Settings → Environment Variables (Production + Preview), then redeploy.";
  }
  // never leak credentials if a driver error embeds the connection string
  return raw
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgresql://[redacted]")
    .replace(/password=[^\s&'"]+/gi, "password=[redacted]")
    .slice(0, 400);
}

/** run a DB read, turning any failure into a message the UI can show */
export async function tryDb<T>(run: () => Promise<T>): Promise<DbResult<T>> {
  try {
    return { ok: true, data: await run() };
  } catch (e) {
    console.error("db read failed:", e);
    return { ok: false, error: describeDbError(e) };
  }
}

/* ------------------------------------------------------------------ */
/* validation — the DB must not be able to hand the UI a value the      */
/* unions in @/data/teams don't allow                                  */
/* ------------------------------------------------------------------ */

const ROLES: Role[] = ["BAT", "WK", "AR", "PACE", "SPIN"];
const BAT_HANDS: BatHand[] = ["L", "R"];
const BOWL_STYLES: BowlStyle[] = [
  "fast",
  "fast-medium",
  "medium-fast",
  "medium",
  "left-arm-fast",
  "left-arm-medium-fast",
  "left-arm-medium",
  "off-spin",
  "leg-spin",
  "left-arm-spin",
  "chinaman",
];
const STATUSES: Status[] = [
  "retained",
  "trade-in",
  "auction",
  "replacement",
  "injured",
  "retired",
  "released",
  "auction-list",
];

function asRole(v: unknown): Role {
  const s = String(v);
  if (!ROLES.includes(s as Role)) throw new Error(`bad role: ${s}`);
  return s as Role;
}

function asStatus(v: unknown): Status {
  const s = String(v);
  if (!STATUSES.includes(s as Status)) throw new Error(`bad status: ${s}`);
  return s as Status;
}

const EMPTY_STATS: Stats = { m: 0, runs: 0, wkts: 0, avg: 0, sr: 0, econ: 0 };

function asStats(v: unknown): Stats {
  if (!v || typeof v !== "object") return { ...EMPTY_STATS };
  const s = v as Partial<Stats>;
  return { ...EMPTY_STATS, ...s };
}

/* ------------------------------------------------------------------ */
/* reads                                                               */
/* ------------------------------------------------------------------ */

type PlayerRow = Record<string, unknown>;

function rowToPlayer(r: PlayerRow): Player {
  return {
    id: String(r.id),
    name: String(r.name),
    team: r.team == null ? undefined : (String(r.team) as TeamId),
    role: asRole(r.role),
    batHand: BAT_HANDS.includes(r.bat_hand as BatHand) ? (r.bat_hand as BatHand) : undefined,
    bowlStyle: BOWL_STYLES.includes(r.bowl_style as BowlStyle)
      ? (r.bowl_style as BowlStyle)
      : undefined,
    country: String(r.country),
    overseas: Boolean(r.overseas),
    price: Number(r.price),
    status: asStatus(r.status),
    note: (r.note as string | null) ?? undefined,
    releaseWatch: (r.release_watch as string | null) ?? undefined,
    retired: r.retired ? true : undefined,
    onAuctionList: r.on_auction_list ? true : undefined,
    capped: r.capped == null ? undefined : Boolean(r.capped),
    set: r.set_no == null ? undefined : Number(r.set_no),
    setCode: (r.set_code as string | null) ?? undefined,
    prevTeam: r.prev_team == null ? undefined : (String(r.prev_team) as TeamId),
    photo: (r.photo as string | null) ?? undefined,
    stats: asStats(r.stats),
  };
}

const PLAYER_COLS = `id, name, team, role, country, overseas, price, status, note,
       release_watch, retired, on_auction_list, capped, set_no, set_code,
       prev_team, photo, stats, bat_hand, bowl_style`;

/** every player, in the canonical source order (auction-list groups last) */
export async function getPlayers(): Promise<Player[]> {
  const rows = await query<PlayerRow>(`select ${PLAYER_COLS} from players order by ord`);
  return rows.map(rowToPlayer);
}

export async function getPlayer(id: string): Promise<Player | undefined> {
  const r = await one<PlayerRow>(`select ${PLAYER_COLS} from players where id = $1`, [id]);
  return r ? rowToPlayer(r) : undefined;
}

/** Rating profiles for Manager Mode, keyed by player id. */
export async function getPlayerRatings(): Promise<Record<string, PlayerRatingProfile>> {
  const rows = await query<{ id: string; profile: PlayerRatingProfile }>(
    `select id, profile from player_ratings`
  );
  const ratings: Record<string, PlayerRatingProfile> = {};
  for (const row of rows) ratings[row.id] = row.profile;
  return ratings;
}

/** squad of one franchise — retired records included (pages filter themselves) */
export function playersOfTeam(players: Player[], team: TeamId): Player[] {
  return players.filter((p) => p.team === team);
}

/** squad players only — mirrors LEAGUE_STATS in the old static data */
export function getLeagueStats(players: Player[]): {
  totalPlayers: number;
  overseas: number;
  injured: number;
} {
  const squad = players.filter((p) => !p.retired && p.team);
  return {
    totalPlayers: squad.length,
    overseas: squad.filter((p) => p.overseas).length,
    injured: squad.filter((p) => p.status === "injured").length,
  };
}

type TeamRow = Record<string, unknown>;

function rowToTeam(r: TeamRow): Team {
  return {
    id: String(r.id) as TeamId,
    name: String(r.name),
    nameHi: (r.name_hi as string | null) ?? undefined,
    short: String(r.short),
    city: String(r.city),
    venue: String(r.venue),
    c1: String(r.c1),
    c2: String(r.c2),
    ink: String(r.ink),
    titles: Number(r.titles),
    titleYears: (r.title_years as number[] | null) ?? [],
    captain: (r.captain as string | null) ?? undefined,
    captainSince: (r.captain_since as string | null) ?? undefined,
    captainNote: String(r.captain_note),
    coach: String(r.coach),
    payroll: Number(r.payroll),
    purse: 130,
    rosterSize: Number(r.roster_size),
    overseasCount: Number(r.overseas_count),
    statusLine: String(r.status_line),
  };
}

export async function getTeams(): Promise<Team[]> {
  const rows = await query<TeamRow>(`select * from teams order by ord`);
  return rows.map(rowToTeam);
}

export async function getTeam(id: string): Promise<Team | undefined> {
  const r = await one<TeamRow>(`select * from teams where id = $1`, [id.toUpperCase()]);
  return r ? rowToTeam(r) : undefined;
}

export async function getTrades(): Promise<Trade[]> {
  const rows = await query<{ date: string; title: string; summary: string; moves: Trade["moves"] }>(
    `select date, title, summary, moves from trades order by ord`
  );
  return rows.map((r) => ({
    date: r.date,
    title: r.title,
    summary: r.summary,
    moves: r.moves,
  }));
}

export interface SeasonContext {
  [key: string]: string;
}

/** season key/value rows as the flat object the UI reads (auctionDate, note, …) */
export async function getSeasonContext(): Promise<SeasonContext> {
  const rows = await query<{ key: string; value: string }>(
    `select key, value from season_context order by ord`
  );
  const ctx: SeasonContext = {};
  for (const r of rows) ctx[r.key] = r.value;
  return ctx;
}

/* ------------------------------------------------------------------ */
/* photo records — scrape → store → fetch                              */
/* ------------------------------------------------------------------ */

export type PhotoStatus = "official" | "wiki" | "none";

export interface PhotoRow {
  official: string | null;
  wikipedia: string | null;
  status: PhotoStatus;
  resolvedAt: Date | null;
}

export async function getPhoto(id: string): Promise<PhotoRow | undefined> {
  const r = await one<{ official: string | null; wikipedia: string | null; status: string; resolvedAt: Date | null }>(
    `select official, wikipedia, status, resolved_at as "resolvedAt" from player_photos where id = $1`,
    [id]
  );
  if (!r) return undefined;
  return { official: r.official, wikipedia: r.wikipedia, status: r.status as PhotoStatus, resolvedAt: r.resolvedAt };
}

/** store (or overwrite) the scrape verdict for one player */
export async function upsertPhoto(
  id: string,
  row: { official?: string | null; wikipedia?: string | null; status: PhotoStatus }
): Promise<void> {
  await query(
    `insert into player_photos (id, official, wikipedia, status, resolved_at)
     values ($1, $2, $3, $4, now())
     on conflict (id) do update
       set official = excluded.official,
           wikipedia = excluded.wikipedia,
           status = excluded.status,
           resolved_at = now()`,
    [id, row.official ?? null, row.wikipedia ?? null, row.status]
  );
}

/* ------------------------------------------------------------------ */
/* team-card artwork — official iplt20.com SVGs stored in the DB       */
/* ------------------------------------------------------------------ */

export interface TeamAssetRow {
  bar: string;
  ink: string;
  bgDesktop: string;
  bgMobile: string;
  logo: string;
  fetchedAt: Date;
}

export async function getTeamAsset(teamId: string): Promise<TeamAssetRow | undefined> {
  const r = await one<{
    bar: string;
    ink: string;
    bg_desktop: string;
    bg_mobile: string;
    logo: string;
    fetchedAt: Date;
  }>(
    `select bar, ink, bg_desktop, bg_mobile, logo, fetched_at as "fetchedAt"
       from team_assets where team_id = $1`,
    [teamId]
  );
  if (!r) return undefined;
  return {
    bar: r.bar,
    ink: r.ink,
    bgDesktop: r.bg_desktop,
    bgMobile: r.bg_mobile,
    logo: r.logo,
    fetchedAt: r.fetchedAt,
  };
}

/** store (or refresh) one team's card artwork — scripts/seed-team-cards.ts */
export async function upsertTeamAsset(
  teamId: string,
  row: { bar: string; ink: string; bgDesktop: string; bgMobile: string; logo: string; source?: string }
): Promise<void> {
  await query(
    `insert into team_assets (team_id, bar, ink, bg_desktop, bg_mobile, logo, source, fetched_at)
     values ($1, $2, $3, $4, $5, $6, $7, now())
     on conflict (team_id) do update
       set bar = excluded.bar,
           ink = excluded.ink,
           bg_desktop = excluded.bg_desktop,
           bg_mobile = excluded.bg_mobile,
           logo = excluded.logo,
           source = excluded.source,
           fetched_at = now()`,
    [teamId, row.bar, row.ink, row.bgDesktop, row.bgMobile, row.logo, row.source ?? "iplt20.com"]
  );
}
