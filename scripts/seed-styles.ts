/**
 * Copy batting hand and bowling style onto Neon players.
 *   npx tsx scripts/seed-styles.ts
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import { PLAYERS } from "../src/data/players";

function loadEnvLocal(): void {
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
    /* no .env.local */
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
  });
  try {
    const ids = PLAYERS.map((p) => p.id);
    const hands = PLAYERS.map((p) => p.batHand ?? null);
    const styles = PLAYERS.map((p) => p.bowlStyle ?? null);
    const result = await pool.query(
      `update players as p set
         bat_hand = v.bat_hand,
         bowl_style = v.bowl_style
       from unnest($1::text[], $2::text[], $3::text[]) as v(id, bat_hand, bowl_style)
       where p.id = v.id`,
      [ids, hands, styles]
    );
    console.log(`updated ${result.rowCount ?? 0} player styles`);
  } finally {
    await pool.end();
  }
}

void main();
