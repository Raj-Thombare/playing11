/**
 * Trade-sync pipeline — makes squad/TRADES data track real-world IPL trades
 * without hand-editing (README "Keeping data current").
 *
 *   npx tsx scripts/sync-trades.ts               detect + report; queue anything unverified
 *   npx tsx scripts/sync-trades.ts --apply        …and auto-apply verified detections
 *   npx tsx scripts/sync-trades.ts --regen       rebuild generated TS files from the DB
 *   npx tsx scripts/sync-trades.ts --list-pending
 *   npx tsx scripts/sync-trades.ts --apply-pending <id>
 *   npx tsx scripts/sync-trades.ts --reject <id>
 *
 * Flow: fetch (iplt20 press releases + Google/Bing News RSS) → roster-anchored
 * extraction → validate (resolve names, check teams/status, trade-language
 * confidence) → apply in one transaction / queue for review → regenerate
 * src/data/autoTrades.ts + tradeOverrides.ts + teams.ts numbers.
 *
 * The GitHub Actions workflow (/.github/workflows/sync-trades.yml) runs
 * `--apply` on a schedule and commits the regenerated files.
 */
import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Pool, types } from "pg";
import { fetchAll } from "../src/lib/trades/sources";
import { buildSurnameIndex, extractTrade, type DetectedTrade } from "../src/lib/trades/extract";
import {
  applyTrade,
  detectionId,
  loadRoster,
  markSeen,
  patchTeamsFile,
  regenerateFiles,
  savePending,
  validate,
} from "../src/lib/trades/apply";
import type { TeamId } from "../src/data/teams";

// `date` → plain 'YYYY-MM-DD' (same parser as src/lib/db.ts — otherwise the
// generated Trade.date becomes a full JS Date ISO string)
types.setTypeParser(1082, (v) => v);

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

/** same DDL as scripts/migrate.ts additions — idempotent, keeps the CLI self-contained */
const ENSURE = `
create table if not exists pending_trades (
  id text primary key, source text not null, source_url text not null,
  headline text not null, published date, payload jsonb not null,
  reasons text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending','applied','rejected')),
  detected_at timestamptz not null default now(), resolved_at timestamptz
);
alter table trades add column if not exists source text not null default 'manual';
create table if not exists seen_articles (
  url text primary key, title text, seen_at timestamptz not null default now()
);`;

const MAX_APPLY_PER_RUN = 5;
const MAX_AGE_DAYS = 10;

const articleTitle = (d: DetectedTrade): string =>
  d.title.length > 90 ? `${d.title.slice(0, 87)}…` : d.title;

const log = (...a: unknown[]) => console.log(...a);
const stepSummary = (md: string) => {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
};

function parseJsonTrade(raw: unknown): DetectedTrade {
  const d = JSON.parse(String(raw)) as DetectedTrade;
  return d;
}

async function handlePending(pool: Pool, args: string[]): Promise<void> {
  const listIdx = args.indexOf("--list-pending");
  const applyIdx = args.indexOf("--apply-pending");
  const rejectIdx = args.indexOf("--reject");
  if (listIdx >= 0) {
    const rows = (
      await pool.query(
        `select id, headline, source, source_url, reasons, status, detected_at
         from pending_trades order by detected_at desc limit 50`
      )
    ).rows;
    if (!rows.length) log("no pending trades.");
    for (const r of rows) {
      log(`\n[${r.status}] ${r.id}  ${r.headline}`);
      log(`  ${r.source} · ${r.source_url}`);
      for (const reason of r.reasons ?? []) log(`  - ${reason}`);
    }
    log(`\nreview: npx tsx scripts/sync-trades.ts --apply-pending <id>   (or --reject <id>)`);
    return;
  }
  if (applyIdx >= 0) {
    const id = args[applyIdx + 1];
    if (!id) throw new Error("--apply-pending needs an id (see --list-pending)");
    const row = (await pool.query(`select * from pending_trades where id = $1`, [id])).rows[0];
    if (!row) throw new Error(`no pending trade ${id}`);
    if (row.status !== "pending") throw new Error(`${id} is already ${row.status}`);
    const d = parseJsonTrade(row.payload);
    const roster = await loadRoster(pool);
    const v = validate(d, roster, { manual: true }); // a human pressed the button
    if (v.kind === "skip") {
      log(`skip: ${v.reasons.join("; ")}`);
      await pool.query(
        `update pending_trades set status = 'applied', resolved_at = now() where id = $1`,
        [id]
      );
      await markSeen(pool, d.article.url, d.title);
      return;
    }
    if (v.kind === "pending") {
      log(`still unverified:`);
      for (const r of v.reasons) log(`  - ${r}`);
      await pool.query(`update pending_trades set reasons = $2 where id = $1`, [id, v.reasons]);
      return;
    }
    const res = await applyTrade(pool, d, v.moves, { pendingId: id, roster });
    for (const m of v.moves) {
      await pool.query(
        `update pending_trades set status = 'applied', resolved_at = now()
         where status = 'pending' and payload->'moves' @> $1::jsonb`,
        [JSON.stringify([{ name: m.name, to: m.to }])]
      );
    }
    const teams = [...new Set(v.moves.map((m) => m.to as TeamId).concat(v.moves.map((m) => m.from as TeamId)))];
    const files = [
      ...(await regenerateFiles(pool, process.cwd())),
      ...(await patchTeamsFile(pool, process.cwd(), teams)),
    ];
    log(`applied ${res.applied} move(s): ${res.tradeTitle}`);
    log(`regenerated: ${files.join(", ")}`);
    return;
  }
  if (rejectIdx >= 0) {
    const id = args[rejectIdx + 1];
    if (!id) throw new Error("--reject needs an id");
    const r = await pool.query(
      `update pending_trades set status = 'rejected', resolved_at = now() where id = $1 and status = 'pending'`,
      [id]
    );
    log(r.rowCount ? `rejected ${id}` : `no pending trade ${id}`);
  }
}

async function detectAndApply(pool: Pool, doApply: boolean): Promise<void> {
  await pool.query(ENSURE);
  const seen = new Set(
    ((await pool.query(`select url from seen_articles`)).rows as { url: string }[]).map((r) => r.url)
  );
  const { articles, failed } = await fetchAll(seen);
  log(`sources: ${articles.length} fresh article(s)` + (failed.length ? ` · FAILED: ${failed.join(", ")}` : ""));

  let roster = await loadRoster(pool);
  let surnames = buildSurnameIndex(roster);
  const report: string[] = [];

  // 1) pass one — freshness gate + extraction (nothing written yet)
  const cutoff = Date.now() - MAX_AGE_DAYS * 86400_000;
  const unique = [...new Map(articles.map((a) => [a.url, a])).values()];
  const detections: DetectedTrade[] = [];
  for (const article of unique) {
    if (seen.has(article.url)) continue;
    const pub = article.published ? Date.parse(article.published) : NaN;
    if (Number.isNaN(pub) || pub < cutoff) {
      // old articles re-state trades that already happened — never analyse them
      report.push(`STALE ${article.title} — published ${article.published ?? "unknown"}`);
      await markSeen(pool, article.url, article.title);
      continue;
    }
    const d = extractTrade(article, roster, surnames);
    if (!d) {
      await markSeen(pool, article.url, article.title);
      continue;
    }
    detections.push(d);
  }

  // 2) corroboration map: name|to → urls, from this run + standing pending rows
  const corrob = new Map<string, Set<string>>();
  const addCorrob = (name: string, to: string, url: string) => {
    const k = `${name}|${to}`;
    if (!corrob.has(k)) corrob.set(k, new Set());
    corrob.get(k)!.add(url);
  };
  for (const d of detections) for (const mv of d.moves) addCorrob(mv.name, mv.to, d.article.url);
  const pendRows = (
    await pool.query(`select id, payload from pending_trades where status = 'pending'`)
  ).rows;
  for (const row of pendRows) {
    try {
      const p = JSON.parse(String(row.payload)) as DetectedTrade;
      for (const mv of p.moves) addCorrob(mv.name, mv.to, p.article.url);
    } catch {
      /* corrupt payload — leave it for review */
    }
  }

  // 3) trade history for the re-trade guard
  const history = new Map<string, Set<string>>();
  for (const row of (await pool.query(`select moves from trades`)).rows) {
    for (const mv of (row.moves ?? []) as { name: string; to: string }[]) {
      if (!history.has(mv.name)) history.set(mv.name, new Set());
      history.get(mv.name)!.add(mv.to);
    }
  }

  let appliedCount = 0;
  const changedTeams = new Set<TeamId>();

  for (const d of detections) {
    const v = validate(d, roster, { corrob, history });
    const id = detectionId(d);

    if (v.kind === "skip") {
      report.push(`skip  ${articleTitle(d)} — ${v.reasons.join("; ")}`);
      await markSeen(pool, d.article.url, d.title);
      continue;
    }

    if (v.kind === "pending") {
      await savePending(pool, d, v.reasons);
      await markSeen(pool, d.article.url, d.title);
      report.push(`QUEUE ${articleTitle(d)}\n        ${v.reasons.join("\n        ")}`);
      continue;
    }

    // verified but --apply not given: report only — leave the article
    // un-seen so a later `--apply` run re-detects and applies it
    if (!doApply) {
      report.push(
        `READY ${articleTitle(d)} — ${v.moves.map((m) => `${m.name} ${m.from}→${m.to}`).join(", ")} (run with --apply)`
      );
      continue;
    }
    if (appliedCount >= MAX_APPLY_PER_RUN) {
      report.push(`QUEUE ${articleTitle(d)} — apply cap of ${MAX_APPLY_PER_RUN} reached this run`);
      await savePending(pool, d, [`apply cap of ${MAX_APPLY_PER_RUN} reached — --apply-pending ${id}`]);
      await markSeen(pool, d.article.url, d.title);
      continue;
    }
    try {
      const res = await applyTrade(pool, d, v.moves, { roster });
      appliedCount += res.applied;
      for (const m of v.moves) {
        changedTeams.add(m.from);
        changedTeams.add(m.to);
        // standing pending rows about the same move are now satisfied
        await pool.query(
          `update pending_trades set status = 'applied', resolved_at = now()
           where status = 'pending' and payload->'moves' @> $1::jsonb`,
          [JSON.stringify([{ name: m.name, to: m.to }])]
        );
      }
      report.push(`APPLY ${articleTitle(d)} — ${v.moves.map((m) => `${m.name} ${m.from}→${m.to}`).join(", ")}`);
      // reload so later articles can't re-apply the same move in this run
      roster = await loadRoster(pool);
      surnames = buildSurnameIndex(roster);
    } catch (e) {
      report.push(`ERROR ${articleTitle(d)} — ${(e as Error).message}`);
    }
  }

  if (appliedCount > 0) {
    const files = [
      ...(await regenerateFiles(pool, process.cwd())),
      ...(await patchTeamsFile(pool, process.cwd(), [...changedTeams])),
    ];
    log(`\napplied ${appliedCount} move(s) · regenerated ${files.join(", ")}`);
  } else {
    log("");
  }
  for (const line of report) log(line);

  stepSummary(
    [
      `### IPL trade sync`,
      ``,
      `| outcome | detection |`,
      `| --- | --- |`,
      ...(report.length ? report.map((r) => `| ${r.split(" ")[0]} | ${r.split(" ").slice(1).join(" ").replace(/\n.*/, " …")} |`) : [`| ok | no new trade news |`]),
      ``,
      failed.length ? `Failed sources: ${failed.join(", ")}` : ``,
    ].join("\n")
  );

  if (!articles.length && failed.length === 3) {
    throw new Error("all three news sources failed — is outbound network blocked?");
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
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
    if (args.includes("--list-pending") || args.includes("--apply-pending") || args.includes("--reject")) {
      await pool.query(ENSURE);
      await handlePending(pool, args);
      return;
    }
    if (args.includes("--regen")) {
      await pool.query(ENSURE);
      const teams = ((await pool.query(`select id from teams`)).rows as { id: string }[]).map(
        (r) => r.id as TeamId
      );
      const files = [
        ...(await regenerateFiles(pool, process.cwd())),
        ...(await patchTeamsFile(pool, process.cwd(), teams)),
      ];
      log(`regenerated: ${files.join(", ")}`);
      return;
    }
    await detectAndApply(pool, args.includes("--apply"));
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error("FAIL:", (e as Error).message);
  process.exit(1);
});
