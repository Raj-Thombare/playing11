/** quick connectivity check: npx tsx scripts/ping-db.ts */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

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

  try {
    const r = await pool.query("select current_database() as db, current_user as usr, version() as ver");
    console.log("OK", r.rows[0].db, r.rows[0].usr);
    console.log(String(r.rows[0].ver).split(",")[0]);
    const t = await pool.query("select count(*)::int as n from information_schema.tables where table_schema='public'");
    console.log("existing public tables:", t.rows[0].n);
  } catch (e) {
    console.error("FAIL:", (e as Error).message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
