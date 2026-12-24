/** create the app schema — npx tsx scripts/migrate.ts */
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

const SCHEMA = `
create table if not exists teams (
  id             text primary key,
  name           text not null,
  name_hi        text,
  short          text not null,
  city           text not null,
  venue          text not null,
  c1             text not null,
  c2             text not null,
  ink            text not null,
  titles         int  not null default 0,
  title_years    int[] not null default '{}',
  captain        text,
  captain_since  text,
  captain_note   text not null default '',
  coach          text not null default '',
  payroll        numeric not null default 0,
  purse          int  not null default 130,
  roster_size    int  not null default 0,
  overseas_count int  not null default 0,
  status_line    text not null default '',
  ord            int  not null
);

create table if not exists players (
  id              text primary key,
  name            text not null,
  team            text references teams(id),
  role            text not null check (role in ('BAT','WK','AR','PACE','SPIN')),
  country         text not null,
  overseas        boolean not null default false,
  price           numeric not null default 0,
  status          text not null check (status in
                    ('retained','trade-in','auction','replacement',
                     'injured','retired','released','auction-list')),
  note            text,
  release_watch   text,
  retired         boolean not null default false,
  on_auction_list boolean not null default false,
  capped          boolean,
  set_no          int,
  set_code        text,
  prev_team       text references teams(id),
  photo           text,
  stats           jsonb not null default '{}'::jsonb,
  bat_hand        text,
  bowl_style      text,
  ord             int  not null
);

create index if not exists players_team_idx   on players (team);
create index if not exists players_status_idx on players (status);
create index if not exists players_set_idx    on players (set_no);
create index if not exists players_auction_idx on players (on_auction_list);

create table if not exists trades (
  ord     int primary key,
  date    date not null,
  title   text not null,
  summary text not null,
  moves   jsonb not null default '[]'::jsonb,
  -- 'manual' = seeded from src/data/teams.ts, 'auto' = applied by scripts/sync-trades.ts
  source  text not null default 'manual'
);

alter table trades add column if not exists source text not null default 'manual';

-- trade signals found by the sync pipeline that failed a validation rule:
-- kept for review instead of being applied (scripts/sync-trades.ts --list-pending)
create table if not exists pending_trades (
  id          text primary key,
  source      text not null,
  source_url  text not null,
  headline    text not null,
  published   date,
  payload     jsonb not null,
  reasons     text[] not null default '{}',
  status      text not null default 'pending' check (status in ('pending','applied','rejected')),
  detected_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- articles already processed by the pipeline (dedupe across runs)
create table if not exists seen_articles (
  url     text primary key,
  title   text,
  seen_at timestamptz not null default now()
);

create table if not exists season_context (
  ord   int primary key,
  key   text not null unique,
  value text not null
);

-- official iplt20.com team-card artwork: the three SVGs per team (desktop
-- bg, mobile bg, logo) stored as markup + the name-bar theme. Seeded by
-- scripts/seed-team-cards.ts, served by /api/team-card.
create table if not exists team_assets (
  team_id    text primary key references teams(id) on delete cascade,
  bar        text not null,
  ink        text not null,
  bg_desktop text not null,
  bg_mobile  text not null,
  logo       text not null,
  source     text not null default 'iplt20.com',
  fetched_at timestamptz not null default now()
);

-- photo records: where a player's headshot lives + whether it was verified.
-- image bytes stay on the iplt20.com CDN; /api/photo resolves through this
-- table first and only scrapes (then writes) when the row is missing/stale.
create table if not exists player_photos (
  id          text primary key references players(id) on delete cascade,
  official    text,
  wikipedia   text,
  status      text not null default 'none' check (status in ('official','wiki','none')),
  resolved_at timestamptz
);

-- rating profiles used by Manager Mode. Seeded from the built rating model
-- (scripts/seed.ts / scripts/build-ratings.ts). The app reads this table,
-- not the checked-in JSON.
create table if not exists player_ratings (
  id      text primary key references players(id) on delete cascade,
  profile jsonb not null
);
`;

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
    await pool.query(SCHEMA);
    await pool.query(`alter table players add column if not exists bat_hand text`);
    await pool.query(`alter table players add column if not exists bowl_style text`);
    const t = await pool.query(
      `select table_name from information_schema.tables
        where table_schema='public' order by table_name`
    );
    console.log("schema ready ·", t.rows.map((r) => r.table_name).join(", "));
  } catch (e) {
    console.error("FAIL:", (e as Error).message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

void main();
