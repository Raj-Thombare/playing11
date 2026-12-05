/** spot-check stored photo records — npx tsx scripts/check-photos.ts */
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

const WATCH = [
  "Jasprit Bumrah",
  "Rohit Sharma",
  "MS Dhoni",
  "Jos Buttler",
  "Finn Allen",
  "Tejasvi Singh",
  "Arshdeep Singh",
  "Hardik Pandya",
  "Trent Boult",
  "Ben Stokes",
];

async function main(): Promise<void> {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 15_000,
  });

  const summary = await pool.query(
    `select status, count(*)::int n from player_photos group by status order by status`
  );
  console.log("photo rows:", summary.rows.map((r) => `${r.status}=${r.n}`).join(" · "));

  for (const name of WATCH) {
    const r = await pool.query(
      `select p.name, p.team, ph.status, ph.official, ph.wikipedia
         from players p left join player_photos ph on ph.id = p.id
        where p.name = $1`,
      [name]
    );
    if (!r.rows.length) {
      console.log(`  ${name}: NOT FOUND`);
      continue;
    }
    const row = r.rows[0];
    console.log(
      `  ${row.name} (${row.team ?? "no team"}) → ${row.status ?? "NO ROW"}${row.official ? ` · ${row.official}` : ""}${row.wikipedia ? ` · ${row.wikipedia}` : ""}`
    );
  }

  // any squad player (status not auction-list) missing a photo row?
  const missing = await pool.query(
    `select count(*)::int n from players p left join player_photos ph on ph.id = p.id
      where ph.id is null`
  );
  console.log("players with no photo row:", missing.rows[0].n);

  await pool.end();
}

void main().catch((e) => {
  console.error("FAIL:", e);
  process.exit(1);
});
