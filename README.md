# IPL Team & XI Builder — 2027 Season Console

A Next.js app for building every IPL franchise's **Playing XI** under official playing conditions, with an **AI auto-pick engine** driven by a stats-based player rating model (career cricket records only, never auction price), a **broadcast-TV XI reveal**, and squad/trade/retention/captaincy data updated through the completed **16 Dec 2026 TATA IPL 2027 auction**.

## Quick start

```bash
npm install
npm run migrate       # one-time: create the Neon schema
npm run seed          # load teams/players/trades from src/data
npm run seed:cards    # fetch the official iplt20.com franchise-card artwork into the DB
npm run dev           # http://localhost:3000
```

Production:

```bash
npm run build
npx next start -p 3100   # port 3000 is often taken by another app
```

## What's inside

- **XI Builder** (`/team/[MI|CSK|RCB|KKR|DC|PBKS|RR|SRH|GT|LSG]`) — 11 slots with **drag & drop**: grab any squad player
  and drop him into **any slot 1–11** (even as the only pick), drop on a filled slot to swap, drop on the squad list to
  remove; arrows swap/move too. Captain ★, live rule chips: exactly 11 players · max 4 overseas · ≥1 wicketkeeper ·
  ≥4 specialist bowlers · ≥5 batting options, plus a balance score.
- **AI Auto-Pick** — scores every player from past cricket records (runs/match, average, strike rate, wickets/match, economy; no contract/auction price weight), builds a legal XI around the captain, and explains each pick.
- **Reveal on Air** — full-screen IPL-broadcast graphic: glowing masthead with the club crest and Devanagari team name,
  the captain featured large on the left, all 11 players as numbered headshot cards (gold **AT** batting-position badge,
  ✈ overseas, role glyphs, cream name plaques), a gold **SUBSTITUTES** rail (top contracts off the XI) and the trade-desk ticker.
- **Squad & Retention tab** — contracts vs fit counts, released pool,
  full squad table and a release-watch purse simulator.
- **Trades & Captains tab** — only the confirmed **2027-window** trades (after the 2026 IPL season):
  Hardik↔Arshdeep Nov 11 2026, Pant↔Kuldeep Jun 23 2026, Natarajan↔Ansari Oct 14 2026, CSK↔SRH four-player Nov 5 2026 —
  plus captaincy status for all 10 teams. Earlier windows (e.g. Samson↔Jadeja, 2025) are roster history, not listed trades.
- **IPL 2027 Auction Room** (`/auction`) — pick a franchise and start from its retention-deadline purse and
  squad (the completed 16 Dec 2026 auction is rewound), then bid against nine CPU teams across the
  **215 unsold players** left from the official 39-set auction list (the 68 sold players are already on their
  final squads). Main round lots 1–87, then accelerated
  Fast/Full modes, then an unsold-player final round. Skip/jump/finish controls, animated bids and a
  going-once/twice hammer; results add badges, a 1080×1350 share card and a one-click handoff into the XI builder.
- XIs auto-save per team in `localStorage` as a **sparse slot array** (`iplxi:sel:{team}` = 11 entries with `null`s for
  empty slots, so a single pick can live in slot 7) plus `iplxi:cap:{team}` for the captain.
- **Choose your franchise** — the home grid mirrors the official iplt20.com team cards (team bg art + crest + wave +
  coloured name bar). The three SVGs per team live in the Neon `team_assets` table, served by `/api/team-card`; refresh
  them with `npm run seed:cards`.

## Player ratings

Ratings live in `src/data/playerRatings.json` (checked in) and are generated from cricket records
only — auction price, winning bids, reserve prices and retention fees are never inputs.

- **MI, RCB and GT active squads (74 players) — T20-only model** (`src/lib/ratings/t20Model.ts`,
  model `t20-stats-v2`): Cricsheet ball-by-ball records from `src/data/t20Records.json` covering
  IPL (60% starting weight), men's T20Is (25%) and other men's T20 leagues (15%). Missing formats
  have their weights redistributed across formats present. Seasons are recency-weighted from 2026
  (×0.75 per year back); rates are shrunk toward role/format benchmarks for sample size, and the
  blend is shrunk toward a low-confidence role prior. Test, ODI, first-class and List A records
  never enter these profiles. A format needs 30 recency-weighted balls in a discipline to count;
  profiles with no usable T20 sample return the role baseline (OVR 47–48). Usable profiles store
  `phases` (powerplay overs 1–6, middle 7–15, death 16–20 strike rate/economy) and `formatScores`
  for manager mode. Players are matched by Cricsheet scorecard name **and** registry ID, so
  same-name players are never merged (e.g. Rashid Khan `5f547c8b` excludes the Nepal and Belgium
  namesakes; Arshad Khan maps both `"Arshad Khan"` and `"Arshad Khan (2)"` to `12314277`).
  **Coverage caveat:** Cricsheet withholds 166 matches involving the Afghanistan men's team or the
  Afghanistan Premier League, so Afghanistan T20Is (including Rashid Khan's) and matches against
  Afghanistan are absent from the source data and are not fabricated; missing-format weights
  redistribute naturally or fall back to the role baseline.
- **All other players — general stats model** (`src/lib/ratings/model.ts`, `stats-v1`): IPL career stats
  (`src/data/players.ts`) blended with international and domestic career records
  (`src/data/careerRecords.json`), with the same role-baseline fallback.

```bash
npm run build:t20       # refresh MI/RCB/GT T20 records from Cricsheet (cached/downloaded)
npm run build:ratings   # rebuild src/data/playerRatings.json from cricket records
npm run build:auction   # rebuild src/data/auction2027.json from PLAYERS + ratings
npm run test:ratings    # rating-model regression tests
```

## IPL 2027 Auction Room

A pure, testable auction engine (`src/lib/auctionGame/engine.ts`) drives a client-side game with no server writes.
All money is stored as **integer lakhs** (₹1 crore = 100) and every transition returns a cloned state.

```bash
npm run test:auction   # engine + badge tests on Node's built-in runner
npm run test:season    # season, lineup, match engine and rating-model tests
npm run test:ratings   # rating-model tests only
```

- **Routes** — `/auction` chooses a franchise; `/auction/[teamId]` is the room. Progress saves under
  `iplxi:auctiongame:v1`; the existing manual auction board keeps its separate `iplxi:auction:v1` picks.
- **Rewound starting point** — the 16 Dec 2026 auction is complete, so the room rewinds each franchise to its
  retention-deadline state: purse = `130 − (final payroll − winning bids at the auction)`, squad = contracted
  players excluding status `auction` (`retained`, `trade-in`, `replacement`, `injured`). Ten franchises, 25-player
  and 8-overseas squad caps.
- **Bidding** — first bid is the base price; later steps are ₹5 L below ₹1 Cr, ₹10 L from ₹1–2 Cr and ₹20 L above
  ₹2 Cr. Every bid keeps ₹30 L for each slot still needed to reach an 18-player squad. No self-outbidding.
  Overseas players are charged to the purse at most ₹18 Cr, even if the winning nominal bid is higher.
  **Passing finishes the lot immediately**: the remaining CPU bids are resolved in one fast-forward, the hammer
  result is shown, and the next player follows automatically.
- **CPU** — nine teams get a hidden maximum before each lot from rating, role, squad gaps, purse and a seeded random
  factor. They bid one step at a time and never react to the user's bid. The maxima live in the saved state so a
  refresh cannot reroll them.
- **Rounds** — main round ends after lot 87; the accelerated round offers **Fast** (CPU-wanted or user-starred players
  only) or **Full** (every remaining lot); the final round recalls unsold players, with user nominations plus CPU
  recalls. Skip set, jump to star and finish early move uncalled lots to the unsold pool.
- **Results** — final squad, purse left, top buys, starred players who went unsold, five badges (criteria visible in
  the UI), a canvas-rendered share card (download / native share / copy), the About & data provenance panel, and
  **Build Playing XI**, which writes auction buys into `iplxi:auction:v1` (crore prices, overseas charge capped) and
  opens `/team/[teamId]`.
- **Data provenance** — `src/data/auction2027.json` is generated from `PLAYERS.filter(p => p.onAuctionList)`: official
  set order, base prices, roles, countries and capped flags for the 215 unsold lots (the 68 players sold at the
  16 Dec 2026 auction are off the auction list and on their new squads). Within a set the order is base price
  descending then name (official intra-set order is not in the source). Ratings are 1–100 current-ability OVRs from
  the stats-based models (`src/lib/ratings/model.ts` and, for the MI, RCB and GT active squads,
  `src/lib/ratings/t20Model.ts`; checked-in output `src/data/playerRatings.json`): 96 lots use IPL plus
  international/domestic career records, 3 use IPL-only records, and 116 get a flagged low-confidence
  role baseline where no career records exist. Auction/base
  price is never an input to any rating. To override a rating manually, edit `rating` and set `ratingSource: "manual"`
  in the JSON, or update `src/data/players.ts` / `src/data/careerRecords.json` / `src/data/t20Records.json` and
  re-run `npm run build:ratings && npm run build:auction`.
- **Labels** — the in-game About panel groups facts as **Official** (purse, squad/overseas limits, player list, sets,
  base prices, auction date 16 Dec 2026), **Reported — not official** (accelerated round after player 87, overseas
  ₹18 Cr pay limit), **From earlier auctions** (18-player minimum squad, bid steps) and **This game only** (Fast mode,
  CPU teams, intra-set order, ratings, reserve/recall rules). They are disclosure labels, not claims of official rules.

## Data model (`src/data/teams.ts` → `Status`)

| Status | Meaning |
| --- | --- |
| `retained` | contract carried into 2027 |
| `trade-in` | arrived via a confirmed trade (fee = trade fee) |
| `auction` | signed at the completed 16 Dec 2026 auction (on the final squad; off the unsold pool) |
| `replacement` | 2026 mid-season replacement cover |
| `injured` | **mid-2027 injury** — contract held, blocked from the XI (nobody currently: all 15 who missed IPL 2026 recovered and are pickable) |
| `released` | cut before the deadline — 100% fee returns to the purse (or went unsold at the auction) |
| `retired` | retired from IPL cricket (e.g. Rahane) — excluded from squad counts |

### Keeping data current (trades / releases / injuries)

All players live in `src/data/players.ts` using the `P(name, team, role, country, price, status, stats, extra)` helper.

- **Mark a player released** (e.g. a replacement is cut before 17 Nov): change his status to `"released"` and add a note —
  he automatically leaves the XI pool and the AI engine, disappears from squad counts, and appears in the team's
  "Released — still without a franchise after the 16 Dec 2026 auction" section.
- **Mark a player injured**: set `status: "injured"` and a note. He stays on the roster (contract held), shows the
  🩹 INJURED badge, and can't be picked manually or by the AI. Injuries from a *finished* season should be cleared
  instead — flip the status back to `"retained"` and reword the note (2026 injuries were cleared for 2027).
- **Add a trade**: append to `TRADES` in `src/data/teams.ts`, and flip the two players' `team`/`status` in `players.ts`.
  Only trades from the current (2027) window belong in `TRADES` — older windows stay as roster history on the player.

### Automatic trade sync (no hand-editing needed)

Trades detected by `scripts/sync-trades.ts` are applied to the DB **and** written back to two
**generated files** — `src/data/autoTrades.ts` (the `AUTO_TRADES` list, prepended to `TRADES`) and
`src/data/tradeOverrides.ts` (per-player team/status/note overrides merged by `P()` in `players.ts`) —
so a later `npx tsx scripts/seed.ts` reproduces them instead of clobbering them. `teams.ts` payroll/
roster numbers are patched in the same pass. Never edit the generated files by hand.

```bash
npx tsx scripts/sync-trades.ts               # detect + report; queue anything unverified
npx tsx scripts/sync-trades.ts --apply        # …and auto-apply verified detections
npm run trades:pending                       # review queue
npx tsx scripts/sync-trades.ts --apply-pending <id>   # apply one queued detection
npx tsx scripts/sync-trades.ts --reject <id>          # discard it
npx tsx scripts/sync-trades.ts --regen        # rebuild generated files from the DB
```

How a detection becomes data — it must pass **every** gate:

1. **Sources** — iplt20.com press releases (official) + Google/Bing News RSS (PTI wire copy);
   articles older than 10 days and "Related Stories" link farms are ignored (they re-state old deals).
2. **Roster-anchored extraction** (`src/lib/trades/extract.ts`) — finds *our* players in the copy
   (initials, abbreviations, surnames), then reads the window around the mention for a movement
   keyword + team; swap headlines ("trade X to GT for Y") pin both directions explicitly.
3. **Validation** (`src/lib/trades/apply.ts`) — both players must resolve to squad members, `to` ≠
   current team, explicit "from X" must match the roster, and the signal must be explicit trade
   language ("traded/transfer" — "joins" alone is too weak: it could be an auction signing).
4. **Corroboration** — a single wire source waits in `pending_trades`; the move auto-applies when a
   second source reports it (or the source is the official iplt20 release). Manual review
   (`--apply-pending`) applies with structural checks only.
5. **Apply** — one transaction: re-key player rows (`id` embeds the team), move photo rows, adjust
   both teams' payroll/roster/overseas counters, insert the `source='auto'` trade, mark the article
   seen; then regenerate the generated files.

`.github/workflows/sync-trades.yml` runs `--apply` every 6 hours and commits the regenerated files —
it needs the repository secret **`DATABASE_URL`** (the same Neon string as the app).

Verify counts any time:

```bash
node scripts/count-players.cjs
```

## Player photos — strictly from the player's respective IPL team

Photos are scraped live from **IPLT20.com** and are official team headshots only:

- Pipeline (`src/lib/iplPhotos.ts`): each team's squad page → first player-profile link → the profile page
  server-renders the **entire squad rail** (~25–28 players with name, role and official headshot URL). The CDN path is
  **team-specific** (`player/{const}/{teamId}/{imageId}.png`), so a traded player's photo is branded for his **current**
  club — de Kock on MI carries MI's headshot. One roster is cached **12 h**, so future retentions/releases/replacements
  are picked up automatically.
- **Traded players** (`prevTeam` on a `Player`, e.g. Arshdeep Singh PBKS→MI): iplt20.com often lags behind the trade
  window, so the current club's squad page may not list the player yet. Resolution then falls back to the player's
  **previous franchise's** squad page (`GET /api/photo?…&prev=PBKS`) — the headshot is the same official photo, only
  branded for the former club. The 12 h caches pick up the new club's photo automatically once iplt20.com updates.
- Photos are proxied through the app (upstream checks Referer/UA):
  - `GET /api/photo?name=…&team=MI&prev=PBKS&mode=ipl` → `{ src, source }` JSON (in-memory cache, 12 h)
  - `GET /api/photo?img=player/8903/1854/16096.png` → the image bytes (immutable cache, 7 d)
- Players without a real headshot get an SVG placeholder from the CDN — those are **rejected** (verdict cached) so the
  UI falls back to the club-colour avatar instead of a silhouette. When IPLT20's newest season asset bucket
  (e.g. `player/9594/…`) still serves SVG placeholders, the resolver falls back to the player's photo in the previous
  seasons' buckets (`player/8903/…`, `player/8502/…`) for the same franchise.
- **Photo modes** (toggle chip in the builder header, per session):
  - 🛡️ **IPL only** (default): official IPL team headshots or nothing — no third-party photos.
  - 🌐 **IPL + Wiki** (opt-in): official first, Wikipedia fallback for players without an official headshot.
- Data escape hatch: `photo?: string` on a `Player` in `src/data/teams.ts` pins a specific image and wins over the
  scraped one.

Anti-flicker design (`src/components/PlayerPhoto.tsx`):
- resolution cache lives at **module level** (plus `sessionStorage`, `iplxi:photos:v5`), so the same player appearing in
  the pool *and* the XI board reuses one resolution — adding a player to the XI never re-resolves anyone's photo;
- the club avatar (with the team short-code watermarked at the base) is an **always-present underlay** and the headshot
  fades in on load — no blank frames, no layout shift;
- sub-components in `TeamWorkspace.tsx` are hoisted/memoized so selecting a player doesn't remount the squad list;
- pointer cursors everywhere interactive (buttons/links/labels), `grab`/`grabbing` on draggable players.

## Sharing a built XI

The XI lives in localStorage per browser, so sharing encodes it into the team URL
(`src/lib/share.ts`): `/team/MI?xi=id,id,~,id&cap=id` — slots comma-joined in slot order,
`~` marks an empty slot, `cap` carries the captain. Opening a shared link loads that XI
into the builder (a shared link wins over the local save) and the recipient can refine and
re-share it.

The **Share this XI** bar (`src/components/ShareXI.tsx`, in the XI Builder and compact on the
broadcast reveal):

- **↗ Share…** — native OS share sheet (`navigator.share`) with the rendered PNG card attached
  where supported: opens WhatsApp, Instagram DM, X and any installed app on phones.
- **WhatsApp** — `wa.me` deep link with the XI text + link.
- **𝕏 Post** — twitter.com intent with the XI pre-filled.
- **🔗 Copy Link** — clipboard copy of the share URL.
- **⬇ Download XI Card (PNG)** — a broadcast-style card rendered on `<canvas>` (`src/lib/xiImage.ts`,
  no dependencies): club masthead, slotted XI with the same official headshots via the same-origin
  `/api/photo` proxy (initials avatars for players without one), captain ★, overseas ✈ and value strip.
  Instagram has no web share intent, so the PNG is posted manually — it's sized for stories/feed.

## Sources

Squads fact-checked 14 Nov 2026 from public IPL 2026 squad listings (247 players) with the confirmed 2027-window trades
(Hardik↔Arshdeep, Pant↔Kuldeep, Natarajan↔Ansari, CSK↔SRH), the July 2026 Rahane retirement, the 2026 injury list
(recovered — all 15 injured cores restored as fully fit for 2027), and captaincy reporting applied. The completed
16 Dec 2026 TATA IPL 2027 auction in Goa (68 players sold for ₹223.25 Cr) was applied from the official iplt20.com
results: all ten final squads, payrolls, overseas counts, purse balances and status lines updated. Earlier trade
windows (Samson↔Jadeja 2025, Buttler 2024) are roster history only. Unofficial fan project — not affiliated with the
BCCI, IPL or any franchise.
