import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";

const txt = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
const m = txt.match(/DATABASE_URL='([^']+)'/);
const pool = new Pool({ connectionString: m![1], ssl: { rejectUnauthorized: false } });
const q = async (sql: string) => (await pool.query(sql)).rows;

async function main() {
  console.log("TRADES DETAIL");
  console.log(await q("select date, title, source, moves from trades order by date desc"));

  console.log("\nPENDING TRADES");
  for (const r of await q("select id, headline, status, reasons, payload, detected_at from pending_trades order by detected_at desc")) {
    console.log("\n", r.status, r.id, "|", r.headline);
    console.log("  reasons:", r.reasons);
    console.log("  moves:", (typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload).moves);
  }

  console.log("\nSEEN ARTICLES");
  for (const r of await q("select title, seen_at from seen_articles order by seen_at desc limit 40")) console.log(r.seen_at, "|", r.title);

  console.log("\nJAISWAL");
  console.log(await q("select id,name,team,status,price,note,prev_team from players where name ilike '%jaiswal%'"));

  await pool.end();
}
void main();

