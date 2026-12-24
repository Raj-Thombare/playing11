/**
 * Round-trip check: everything the app reads out of Neon must equal the
 * source data in src/data — npx tsx scripts/verify-db.ts
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PLAYERS } from "../src/data/players";
import { SEASON_CONTEXT, TEAMS, TRADES } from "../src/data/teams";
import { getPlayerRatings, getPlayers, getSeasonContext, getTeams, getTrades } from "../src/lib/db";
import { readRatingsFile } from "./seed-ratings";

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

/** drop undefined/null keys and the internal `_s` sequence, sort keys so
 *  object key order never affects the comparison */
function norm(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(norm);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) {
      const val = (v as Record<string, unknown>)[k];
      if (k === "_s" || val === undefined || val === null) continue;
      out[k] = norm(val);
    }
    return out;
  }
  if (typeof v === "number") return Math.round(v * 1000) / 1000;
  return v;
}

function diff(label: string, a: unknown, b: unknown): boolean {
  const ja = JSON.stringify(norm(a));
  const jb = JSON.stringify(norm(b));
  if (ja === jb) {
    console.log(`PASS  ${label}`);
    return true;
  }
  console.log(`FAIL  ${label}`);
  // find the first differing record for a readable report
  const aa = Array.isArray(a) ? a : [a];
  const bb = Array.isArray(b) ? b : [b];
  for (let i = 0; i < Math.max(aa.length, bb.length); i++) {
    const x = JSON.stringify(norm(aa[i]));
    const y = JSON.stringify(norm(bb[i]));
    if (x !== y) {
      console.log(`  idx ${i}\n   db : ${x}\n   src: ${y}`);
      break;
    }
  }
  return false;
}

async function main(): Promise<void> {
  const [dbTeams, dbPlayers, dbTrades, dbCtx, dbRatings] = await Promise.all([
    getTeams(),
    getPlayers(),
    getTrades(),
    getSeasonContext(),
    getPlayerRatings(),
  ]);

  let ok = true;
  ok = diff("teams", dbTeams, TEAMS) && ok;
  ok = diff("players (order + all fields)", dbPlayers, PLAYERS) && ok;
  ok = diff("trades", dbTrades, TRADES) && ok;
  ok = diff("season context", dbCtx, SEASON_CONTEXT) && ok;
  ok = diff("player ratings", dbRatings, readRatingsFile().players) && ok;

  const auction = dbPlayers.filter((p) => p.onAuctionList);
  const sets = new Set(auction.map((p) => p.set));
  console.log(
    `${auction.length} auction-list players · ${sets.size} sets · ${dbPlayers.length} players total`
  );
  if (auction.length !== 215 || sets.size !== 38) {
    console.log("FAIL  unsold auction list must be 215 players across 38 open sets (39 official)");
    ok = false;
  }

  const sold = dbPlayers.filter((p) => p.status === "auction");
  if (sold.length !== 68 || sold.some((p) => p.onAuctionList)) {
    console.log("FAIL  sold players must be on squads and off the auction list");
    ok = false;
  }

  if (!ok) process.exitCode = 1;
}

void main().catch((e) => {
  console.error("FAIL:", e);
  process.exit(1);
});
