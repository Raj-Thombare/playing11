/**
 * Load the app's reference data into Neon: teams, players (squads + the
 * 215-player unsold auction pool), trades and season context — the source of truth
 * for every page from now on.
 *
 *   npx tsx scripts/migrate.ts   (schema)
 *   npx tsx scripts/seed.ts      (this — idempotent, re-run after data edits)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import { PLAYERS } from "../src/data/players";
import { SEASON_CONTEXT, TEAMS, TRADES } from "../src/data/teams";
import { upsertPlayerRatings } from "./seed-ratings";

function loadEnvLocal(): void {
  try {
    const txt = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2];
      if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) v = v.slice(1, -1);
      if (!(m[1] in process.env)) process.env[m[1]] = v;
    }
  } catch {
    /* no .env.local — rely on process env */
  }
}

loadEnvLocal();

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }
  const pool = new Pool({
    connectionString: url,
    ssl: url.includes("sslmode=require") ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 15_000,
  });

  let ratingCount = 0;
  try {
    await pool.query("begin");

    for (const [i, t] of TEAMS.entries()) {
      await pool.query(
        `insert into teams (id, name, name_hi, short, city, venue, c1, c2, ink,
                            titles, title_years, captain, captain_since, captain_note,
                            coach, payroll, purse, roster_size, overseas_count, status_line, ord)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
         on conflict (id) do update set
           name = excluded.name, name_hi = excluded.name_hi, short = excluded.short,
           city = excluded.city, venue = excluded.venue, c1 = excluded.c1, c2 = excluded.c2,
           ink = excluded.ink, titles = excluded.titles, title_years = excluded.title_years,
           captain = excluded.captain, captain_since = excluded.captain_since,
           captain_note = excluded.captain_note, coach = excluded.coach,
           payroll = excluded.payroll, purse = excluded.purse,
           roster_size = excluded.roster_size, overseas_count = excluded.overseas_count,
           status_line = excluded.status_line, ord = excluded.ord`,
        [
          t.id, t.name, t.nameHi ?? null, t.short, t.city, t.venue, t.c1, t.c2, t.ink,
          t.titles, t.titleYears, t.captain ?? null, t.captainSince ?? null, t.captainNote,
          t.coach, t.payroll, t.purse, t.rosterSize, t.overseasCount, t.statusLine, i,
        ]
      );
    }

    for (const [i, p] of PLAYERS.entries()) {
      await pool.query(
        `insert into players (id, name, team, role, country, overseas, price, status,
                              note, release_watch, retired, on_auction_list, capped,
                              set_no, set_code, prev_team, photo, stats, bat_hand, bowl_style, ord)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)
         on conflict (id) do update set
           name = excluded.name, team = excluded.team, role = excluded.role,
           country = excluded.country, overseas = excluded.overseas, price = excluded.price,
           status = excluded.status, note = excluded.note, release_watch = excluded.release_watch,
           retired = excluded.retired, on_auction_list = excluded.on_auction_list,
           capped = excluded.capped, set_no = excluded.set_no, set_code = excluded.set_code,
           prev_team = excluded.prev_team, photo = excluded.photo, stats = excluded.stats,
           bat_hand = excluded.bat_hand, bowl_style = excluded.bowl_style,
           ord = excluded.ord`,
        [
          p.id, p.name, p.team ?? null, p.role, p.country, p.overseas, p.price, p.status,
          p.note ?? null, p.releaseWatch ?? null, !!p.retired, !!p.onAuctionList,
          p.capped === undefined ? null : !!p.capped,
          p.set ?? null, p.setCode ?? null, p.prevTeam ?? null, p.photo ?? null,
          p.stats, p.batHand ?? null, p.bowlStyle ?? null, i,
        ]
      );
    }
    // drop rows for players deleted from the source data (cascades their photo and rating rows)
    await pool.query(`delete from players where not id = any($1)`, [PLAYERS.map((p) => p.id)]);

    ratingCount = await upsertPlayerRatings(pool);

    await pool.query("delete from trades");
    for (const [i, t] of TRADES.entries()) {
      await pool.query(
        `insert into trades (ord, date, title, summary, moves) values ($1,$2,$3,$4,$5)`,
        [i, t.date, t.title, t.summary, JSON.stringify(t.moves)]
      );
    }

    await pool.query("delete from season_context");
    const ctxKeys = Object.keys(SEASON_CONTEXT) as (keyof typeof SEASON_CONTEXT)[];
    for (const [i, k] of ctxKeys.entries()) {
      await pool.query(`insert into season_context (ord, key, value) values ($1,$2,$3)`, [
        i,
        k,
        SEASON_CONTEXT[k],
      ]);
    }

    await pool.query("commit");
  } catch (e) {
    await pool.query("rollback").catch(() => {});
    console.error("FAIL:", (e as Error).message);
    process.exitCode = 1;
    await pool.end();
    return;
  }

  const count = async (sql: string): Promise<number> => (await pool.query(sql)).rows[0].n as number;
  console.log(
    "seeded ·",
    await count("select count(*)::int n from teams"), "teams ·",
    await count("select count(*)::int n from players"), "players ·",
    await count("select count(*)::int n from players where on_auction_list"), "on auction list ·",
    await count("select count(*)::int n from trades"), "trades ·",
    await count("select count(*)::int n from season_context"), "season keys ·",
    ratingCount, "ratings"
  );
  await pool.end();
}

void main();
