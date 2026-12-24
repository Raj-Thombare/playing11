/**
 * Copy built rating profiles into Neon `player_ratings`.
 * Manager Mode reads this table; the JSON file is only the build artifact.
 *
 *   npx tsx scripts/seed-ratings.ts
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool, type PoolClient } from "pg";
import type { PlayerRatingsFile } from "../src/lib/ratings/types";

export function loadEnvLocal(): void {
  try {
    const txt = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2];
      if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) {
        v = v.slice(1, -1);
      }
      if (!(m[1] in process.env)) process.env[m[1]] = v;
    }
  } catch {
    /* no .env.local — rely on process env */
  }
}

export function readRatingsFile(): PlayerRatingsFile {
  const path = resolve(process.cwd(), "src", "data", "playerRatings.json");
  return JSON.parse(readFileSync(path, "utf8")) as PlayerRatingsFile;
}

export async function upsertPlayerRatings(
  client: Pool | PoolClient,
  ratings: PlayerRatingsFile = readRatingsFile()
): Promise<number> {
  const ids = Object.keys(ratings.players);
  const profiles = ids.map((id) => JSON.stringify(ratings.players[id]));
  await client.query(
    `insert into player_ratings (id, profile)
     select id, profile::jsonb
       from unnest($1::text[], $2::text[]) as t(id, profile)
     on conflict (id) do update set profile = excluded.profile`,
    [ids, profiles]
  );
  await client.query(`delete from player_ratings where not id = any($1)`, [ids]);
  return ids.length;
}

async function main(): Promise<void> {
  loadEnvLocal();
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
  try {
    const n = await upsertPlayerRatings(pool);
    console.log(`seeded ${n} player ratings`);
  } finally {
    await pool.end();
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/seed-ratings.ts")) {
  void main().catch((e) => {
    console.error("FAIL:", (e as Error).message);
    process.exit(1);
  });
}
