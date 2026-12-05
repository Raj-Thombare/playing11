/**
 * Resolve every player's official IPLT20.com headshot and STORE the verdict
 * in the `player_photos` table — the scrape → store step of the pipeline.
 * After this, /api/photo reads the DB and only re-scrapes stale rows.
 *
 *   npx tsx scripts/seed-photos.ts           (all players)
 *   npx tsx scripts/seed-photos.ts --refresh (ignore existing rows)
 *
 * Wikipedia lookups are NOT seeded: mode "wiki" is opt-in and resolves
 * (then stores) on first request.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import { PLAYERS } from "../src/data/players";
import { officialPhoto } from "../src/lib/iplPhotos";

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

const CONCURRENCY = 8;

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL is not set");
    process.exit(1);
  }
  const refresh = process.argv.includes("--refresh");
  const pool = new Pool({
    connectionString: url,
    ssl: url.includes("sslmode=require") ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 15_000,
  });

  const existing = await pool.query<{ id: string }>(
    `select id from player_photos where status = 'official'`
  );
  const done = new Set(existing.rows.map((r) => r.id));

  const queue = PLAYERS.filter((p) => refresh || !done.has(p.id));
  let official = 0;
  let none = 0;
  let idx = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const i = idx++;
      if (i >= queue.length) return;
      const p = queue[i];
      let pathname: string | null = null;
      try {
        if (p.team) {
          // current franchise first, then the previous one for trade-ins
          pathname = (await officialPhoto(p.team, p.name)) ??
            (p.prevTeam ? await officialPhoto(p.prevTeam, p.name) : null);
        }
      } catch (e) {
        console.error(`! ${p.name}: ${(e as Error).message}`);
      }
      await pool.query(
        `insert into player_photos (id, official, wikipedia, status, resolved_at)
         values ($1, $2, null, $3, now())
         on conflict (id) do update
           set official = excluded.official,
               status = excluded.status,
               resolved_at = now()`,
        [p.id, pathname, pathname ? "official" : "none"]
      );
      if (pathname) official++;
      else none++;
      if ((official + none) % 50 === 0) {
        console.log(`… ${official + none}/${queue.length} (official ${official})`);
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  const total = await pool.query<{ n: number }>(
    `select count(*)::int n from player_photos where status = 'official'`
  );
  const totalNone = await pool.query<{ n: number }>(
    `select count(*)::int n from player_photos where status = 'none'`
  );
  console.log(
    `done · this run: ${official} official / ${none} none · DB now: ${total.rows[0].n} official, ${totalNone.rows[0].n} none`
  );
  await pool.end();
}

void main().catch((e) => {
  console.error("FAIL:", e);
  process.exit(1);
});
