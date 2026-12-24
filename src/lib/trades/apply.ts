/**
 * Validation + application of detected trades.
 *
 * validate() decides between three outcomes:
 *   apply   — every move is explicit, resolved and consistent → safe
 *   skip    — nothing to do (the roster already reflects the move)
 *   pending — anything ambiguous lands in the pending_trades queue for review
 *
 * apply() writes a single transaction: re-keys the player rows (ids embed the
 * team, same as P() in players.ts), moves the photo rows, adjusts both teams'
 * payroll/roster counters, inserts the trade (source = 'auto') and records the
 * article as seen. Afterward regenerateFiles() refreshes the generated TS
 * files so a later `seed` reproduces everything.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Pool } from "pg";
import type { TeamId } from "../../data/teams";
import type { DetectedMove, DetectedTrade, RosterPlayer } from "./extract";

/* ------------------------------------------------------------------ */
/* roster                                                              */
/* ------------------------------------------------------------------ */

const TRADABLE_STATUSES = ["retained", "trade-in", "auction", "replacement", "injured"];

/** Wire reports that looked like trades but never happened. */
const NEVER_HAPPENED: Array<{ name: string; from: TeamId; to: TeamId }> = [
  { name: "Shardul Thakur", from: "MI", to: "PBKS" },
  { name: "Aman Hakim Khan", from: "PBKS", to: "MI" },
];

function neverHappened(mv: { name: string; from: TeamId; to: TeamId }): boolean {
  return NEVER_HAPPENED.some((x) => x.name === mv.name && x.from === mv.from && x.to === mv.to);
}

export async function loadRoster(pool: Pool): Promise<RosterPlayer[]> {
  const r = await pool.query(
    `select id, name, team, status, price, overseas from players
     where team is not null
       and status in ('retained','trade-in','auction','replacement','injured')
     order by ord`
  );
  return r.rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    team: String(row.team) as TeamId,
    status: String(row.status),
    price: Number(row.price),
    overseas: Boolean(row.overseas),
  }));
}

/* ------------------------------------------------------------------ */
/* validation                                                          */
/* ------------------------------------------------------------------ */

export type Verdict =
  | { kind: "apply"; moves: DetectedMove[] }
  | { kind: "skip"; reasons: string[] }
  | { kind: "pending"; reasons: string[] };

export interface ValidateOpts {
  /** name|to → distinct article urls reporting that exact move */
  corrob?: Map<string, Set<string>>;
  /** name → `to` teams already recorded in any trade (manual or auto) */
  history?: Map<string, Set<string>>;
  /** human review (--apply-pending): structural checks only */
  manual?: boolean;
}

/** a high-confidence move is auto-applied only when a second independent
 *  source agrees, the source is the official iplt20 release, or the headline
 *  spelled out both sides of a swap — single-source wire rumours wait */
function corroborated(mv: DetectedMove, d: DetectedTrade, corrob?: Map<string, Set<string>>): boolean {
  if (d.article.official) return true;
  if (mv.via.startsWith("swap")) return true;
  return (corrob?.get(`${mv.name}|${mv.to}`)?.size ?? 0) >= 2;
}

export function validate(d: DetectedTrade, roster: RosterPlayer[], opts: ValidateOpts = {}): Verdict {
  const byId = new Map(roster.map((p) => [p.id, p]));
  const reasons: string[] = [...d.warnings];

  if (!d.moves.length) return { kind: "skip", reasons: ["no moves detected"] };

  const kept: DetectedMove[] = [];
  for (const mv of d.moves) {
    // name fallback: pending payloads can predate a player's re-keying
    const p = byId.get(mv.playerId) ?? roster.find((r) => r.name === mv.name);
    if (!p) {
      reasons.push(`${mv.name}: not found in any squad`);
      continue;
    }
    if (mv.to === p.team) continue; // already reflects the move
    if (mv.explicitFrom && mv.explicitFrom !== p.team) {
      reasons.push(`${mv.name}: article says from ${mv.explicitFrom}, roster says ${p.team}`);
      continue;
    }
    if (!TRADABLE_STATUSES.includes(p.status)) {
      reasons.push(`${mv.name}: roster status "${p.status}" is not tradable`);
      continue;
    }
    // the player may have been re-keyed since detection (another article of
    // the same trade already applied) — track the live row and team
    mv.playerId = p.id;
    mv.from = p.team;
    if (neverHappened(mv)) continue;
    kept.push(mv);
  }

  if (!kept.length) return { kind: "skip", reasons: ["roster already up to date"] };
  if (reasons.length) return { kind: "pending", reasons };
  if (kept.length > 8) return { kind: "pending", reasons: [`${kept.length} moves — over the sanity cap of 8`] };
  if (opts.manual) return { kind: "apply", moves: kept };

  const medium = kept.filter((m) => m.confidence === "medium");
  if (medium.length) {
    return {
      kind: "pending",
      reasons: medium.map(
        (m) => `${m.name}: weak signal (${m.via}) — could be an auction signing, not a trade`
      ),
    };
  }
  const uncorroborated = kept.filter((m) => !corroborated(m, d, opts.corrob));
  if (uncorroborated.length) {
    return {
      kind: "pending",
      reasons: uncorroborated.map(
        (m) => `${m.name}: single source so far (${d.article.source}) — will auto-apply when a second source reports it`
      ),
    };
  }
  const reTrade = kept.filter((m) => opts.history?.get(m.name)?.size);
  if (reTrade.length) {
    return {
      kind: "pending",
      reasons: reTrade.map(
        (m) => `${m.name}: already has a trade on record (to ${[...opts.history!.get(m.name)!].join(", ")}) — confirm this is a second move`
      ),
    };
  }
  return { kind: "apply", moves: kept };
}

/* ------------------------------------------------------------------ */
/* pending queue                                                       */
/* ------------------------------------------------------------------ */

export function detectionId(d: DetectedTrade): string {
  return createHash("sha1").update(`${d.article.url}|${d.title}`).digest("hex").slice(0, 16);
}

export async function savePending(pool: Pool, d: DetectedTrade, reasons: string[]): Promise<string> {
  const id = detectionId(d);
  await pool.query(
    `insert into pending_trades (id, source, source_url, headline, published, payload, reasons)
     values ($1,$2,$3,$4,$5,$6,$7)
     on conflict (id) do update set
       payload = excluded.payload, reasons = excluded.reasons,
       detected_at = now(), resolved_at = null
     where pending_trades.status = 'pending'`,
    [
      id,
      d.article.source,
      d.article.url,
      d.title,
      d.date,
      JSON.stringify(d),
      reasons,
    ]
  );
  return id;
}

/* ------------------------------------------------------------------ */
/* apply                                                               */
/* ------------------------------------------------------------------ */

function playerSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z]+/g, "-");
}

export function formatDate(iso: string): string {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const [y, m, day] = iso.split("-").map(Number);
  return `${day} ${months[m - 1]} ${y}`;
}

/** reported fee in crore when the copy states one ("₹1.30 crore", "₹75 lakh") */
function reportedFee(text: string): { fee: number; feeNote: string } | null {
  const m = /₹\s*([\d.]+)\s*(crore|cr\b|lakh|l\b)/i.exec(text);
  if (!m) return null;
  const v = parseFloat(m[1]);
  if (Number.isNaN(v)) return null;
  const fee = /^(l|lakh)/i.test(m[2]) ? v / 100 : v;
  return { fee, feeNote: "as reported" };
}

export interface ApplyResult {
  applied: number;
  tradeTitle: string;
}

/** one transaction: players + photos + teams + trade + seen article + pending */
export async function applyTrade(
  pool: Pool,
  d: DetectedTrade,
  moves: DetectedMove[],
  opts: { pendingId?: string; roster: RosterPlayer[] }
): Promise<ApplyResult> {
  const byId = new Map(opts.roster.map((p) => [p.id, p]));
  // a fee stated in the copy is reliable only for a single-move trade; a
  // multi-move article quotes one player's fee, not everyone's
  const feeHint = moves.length === 1 ? reportedFee(`${d.title} ${d.article.text}`) : null;
  const client = await pool.connect();
  try {
    await client.query("begin");

    for (const mv of moves) {
      const old = (
        await client.query(`select * from players where id = $1`, [mv.playerId])
      ).rows[0];
      if (!old) throw new Error(`player row vanished: ${mv.playerId}`);
      const newId = `${mv.to}-${playerSlug(mv.name)}`;
      const fee = feeHint ? feeHint.fee : Number(old.price);
      const feeNote = feeHint ? feeHint.feeNote : "contract carried";
      const note = `Traded from ${mv.from}, ${formatDate(d.date)} (₹${fee} Cr ${feeNote})`;

      await client.query(`delete from players where id = $1`, [newId]);
      await client.query(
        `insert into players (id, name, team, role, country, overseas, price, status,
                               note, release_watch, retired, on_auction_list, capped,
                               set_no, set_code, prev_team, photo, stats, ord)
         values ($1,$2,$3,$4,$5,$6,$7,'trade-in',
                 $8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`,
        [
          newId,
          old.name,
          mv.to,
          old.role,
          old.country,
          old.overseas,
          old.price,
          note,
          old.release_watch ?? null,
          old.retired,
          old.on_auction_list,
          old.capped,
          old.set_no ?? null,
          old.set_code ?? null,
          mv.from,
          old.photo ?? null,
          old.stats,
          old.ord,
        ]
      );
      await client.query(`update player_photos set id = $1 where id = $2`, [newId, mv.playerId]);
      await client.query(`delete from players where id = $1`, [mv.playerId]);
    }

    // payroll/roster counters on both franchises
    const delta = new Map<TeamId, { payroll: number; roster: number; overseas: number }>();
    for (const mv of moves) {
      const p = byId.get(mv.playerId);
      if (!p) throw new Error(`no roster snapshot for ${mv.name}`);
      const from = delta.get(mv.from) ?? { payroll: 0, roster: 0, overseas: 0 };
      from.payroll -= p.price;
      from.roster -= 1;
      from.overseas -= p.overseas ? 1 : 0;
      delta.set(mv.from, from);
      const to = delta.get(mv.to) ?? { payroll: 0, roster: 0, overseas: 0 };
      to.payroll += p.price;
      to.roster += 1;
      to.overseas += p.overseas ? 1 : 0;
      delta.set(mv.to, to);
    }
    for (const [team, dd] of delta) {
      await client.query(
        `update teams set payroll = round((payroll + $1)::numeric, 2),
                          roster_size = roster_size + $2,
                          overseas_count = greatest(0, overseas_count + $3)
         where id = $4`,
        [dd.payroll, dd.roster, dd.overseas, team]
      );
    }

    const minOrd = (
      await client.query(`select coalesce(min(ord), 0) as m from trades`)
    ).rows[0].m as number;
    const summary =
      moves.map((m) => `${m.name} ${m.from}→${m.to}`).join(", ") +
      `. Auto-applied from ${d.article.source} (${formatDate(d.date)}).`;
    await client.query(
      `insert into trades (ord, date, title, summary, moves, source)
       values ($1,$2,$3,$4,$5,'auto')`,
      [minOrd - 1, d.date, d.title.slice(0, 160), summary, JSON.stringify(
        moves.map((m) => ({
          name: m.name,
          from: m.from,
          to: m.to,
          fee: feeHint ? feeHint.fee : (byId.get(m.playerId)?.price ?? 0),
          feeNote: feeHint ? feeHint.feeNote : "contract carried",
        }))
      )]
    );

    await client.query(
      `insert into seen_articles (url, title) values ($1,$2)
       on conflict (url) do update set seen_at = now()`,
      [d.article.url, d.title]
    );
    if (opts.pendingId) {
      await client.query(
        `update pending_trades set status = 'applied', resolved_at = now() where id = $1`,
        [opts.pendingId]
      );
    }

    await client.query("commit");
    return { applied: moves.length, tradeTitle: d.title };
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

/** mark an article processed without applying (already up to date / no moves) */
export async function markSeen(pool: Pool, url: string, title: string): Promise<void> {
  await pool.query(
    `insert into seen_articles (url, title) values ($1,$2)
     on conflict (url) do update set seen_at = now()`,
    [url, title]
  );
}

/* ------------------------------------------------------------------ */
/* generated files                                                     */
/* ------------------------------------------------------------------ */

const AUTO_HEADER = (what: string) =>
  `/**\n * GENERATED FILE — do not edit by hand.\n * ${what}\n` +
  ` * Regenerated by scripts/sync-trades.ts after every applied trade.\n */\n`;

export async function regenerateFiles(pool: Pool, rootDir: string): Promise<string[]> {
  const written: string[] = [];

  // 1) auto trades
  const trades = (
    await pool.query(
      `select date, title, summary, moves from trades where source = 'auto' order by ord asc`
    )
  ).rows;
  const autoPath = resolve(rootDir, "src/data/autoTrades.ts");
  writeFileSync(
    autoPath,
    AUTO_HEADER("Auto-applied 2027-window trades (trades rows with source='auto').") +
      `import type { Trade } from "./teams";\n\n` +
      `export const AUTO_TRADES: Trade[] = ${JSON.stringify(
        trades.map((t) => ({
          date: t.date,
          title: t.title,
          moves: t.moves,
          summary: t.summary,
        })),
        null,
        2
      )};\n`,
    "utf8"
  );
  written.push("src/data/autoTrades.ts");

  // 2) player overrides derived from those trades
  const overrides: Record<string, { team: TeamId; prevTeam?: TeamId; status?: string; note?: string }> = {};
  for (const t of trades) {
    for (const mv of t.moves as { name: string }[]) {
      if (overrides[mv.name]) continue;
      const p = (
        await pool.query(
          `select name, team, prev_team, status, note from players where name = $1`,
          [mv.name]
        )
      ).rows[0];
      if (!p || !p.team) continue;
      overrides[mv.name] = {
        team: String(p.team) as TeamId,
        prevTeam: p.prev_team ? (String(p.prev_team) as TeamId) : undefined,
        status: String(p.status),
        note: p.note ? String(p.note) : undefined,
      };
    }
  }
  const ovPath = resolve(rootDir, "src/data/tradeOverrides.ts");
  writeFileSync(
    ovPath,
    AUTO_HEADER(
      "Player-team overrides from auto-applied trades; merged over the P() arguments in players.ts."
    ) +
      `import type { TradeOverride } from "./teams";\n\n` +
      `export const TRADE_OVERRIDES: Record<string, TradeOverride> = ${JSON.stringify(
        overrides,
        null,
        2
      )};\n`,
    "utf8"
  );
  written.push("src/data/tradeOverrides.ts");

  return written;
}

/** mirror updated payroll/roster numbers back into src/data/teams.ts */
export async function patchTeamsFile(pool: Pool, rootDir: string, teamIds: TeamId[]): Promise<string[]> {
  if (!teamIds.length) return [];
  const rows = (
    await pool.query(
      `select id, payroll, roster_size, overseas_count from teams where id = any($1)`,
      [teamIds]
    )
  ).rows;
  const path = resolve(rootDir, "src/data/teams.ts");
  let txt = readFileSync(path, "utf8");
  for (const row of rows) {
    const anchor = txt.indexOf(`id: "${row.id}",`);
    if (anchor < 0) continue;
    const end = txt.indexOf("\n  },", anchor);
    if (end < 0) continue;
    const block = txt
      .slice(anchor, end)
      .replace(/payroll: [0-9.]+/, `payroll: ${Number(row.payroll)}`)
      .replace(/rosterSize: \d+/, `rosterSize: ${row.roster_size}`)
      .replace(/overseasCount: \d+/, `overseasCount: ${row.overseas_count}`);
    txt = txt.slice(0, anchor) + block + txt.slice(end);
  }
  writeFileSync(path, txt, "utf8");
  return ["src/data/teams.ts"];
}
