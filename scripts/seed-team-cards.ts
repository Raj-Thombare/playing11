/**
 * Download the official iplt20.com team-card artwork (desktop bg, mobile bg,
 * logo) for all 10 franchises and store it in the `team_assets` table.
 *
 *   npx tsx scripts/seed-team-cards.ts        (or: npm run seed:cards)
 *
 * Idempotent — re-running refreshes every row. The SVG markup lives in the
 * DB; /api/team-card serves it to the Choose-your-franchise cards.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool } from "pg";
import { TEAM_CARD } from "../src/data/teamCard";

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

const BASE = "https://www.iplt20.com/api/team-assets?pathname=";

async function fetchSvg(pathname: string): Promise<string> {
  const url = BASE + encodeURIComponent(pathname);
  const res = await fetch(url, {
    headers: { Referer: "https://www.iplt20.com/teams", "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) throw new Error(`${res.status} ${pathname}`);
  const body = await res.text();
  if (!body.includes("<svg")) throw new Error(`not an svg: ${pathname}`);
  return body;
}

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

  let ok = 0;
  let fail = 0;
  for (const [teamId, card] of Object.entries(TEAM_CARD)) {
    const dir = `static/teams/${card.iplId}`;
    try {
      const [bgDesktop, bgMobile, logo] = await Promise.all([
        fetchSvg(`${dir}/${card.prefix}-teams-bg-desktop.svg`),
        fetchSvg(`${dir}/${card.prefix}-teams-bg-mobile.svg`),
        fetchSvg(`${dir}/icon-dark.svg`),
      ]);
      await pool.query(
        `insert into team_assets (team_id, bar, ink, bg_desktop, bg_mobile, logo, source, fetched_at)
         values ($1, $2, $3, $4, $5, $6, 'iplt20.com', now())
         on conflict (team_id) do update
           set bar = excluded.bar, ink = excluded.ink,
               bg_desktop = excluded.bg_desktop, bg_mobile = excluded.bg_mobile,
               logo = excluded.logo, source = excluded.source, fetched_at = now()`,
        [teamId, card.bar, card.ink, bgDesktop, bgMobile, logo]
      );
      ok++;
      console.log(
        `✓ ${teamId.padEnd(4)} bg ${String(bgDesktop.length).padStart(6)}b  ` +
          `mob ${String(bgMobile.length).padStart(6)}b  logo ${String(logo.length).padStart(6)}b`
      );
    } catch (e) {
      fail++;
      console.error(`✗ ${teamId}: ${(e as Error).message}`);
    }
  }

  await pool.end();
  console.log(`\nteam_assets: ${ok} stored, ${fail} failed`);
  if (fail > 0) process.exitCode = 1;
}

void main();
