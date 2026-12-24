/**
 * Build `src/data/auction2027.json` from the app's existing player data and
 * the checked-in stats-based ratings.
 *
 * The official BCCI list gave 282 names across 39 official sets. The 16 Dec
 * 2026 auction is complete: 68 players were sold (official TATA IPL results)
 * and already sit on squads with onAuctionList cleared, leaving 215 unsold
 * lots in the pool. The list gives us names, set numbers/codes, countries,
 * roles, capped flags and reserve prices. It does not give us a lot number,
 * an official order *inside* a set, or a 1-100 rating. Those are game-defined:
 *   - lot order: official set order, then base price descending, then name
 *   - rating: OVR from the stats-based rating model (`npm run build:ratings`)
 *     using IPL career stats plus international/domestic records only — never
 *     auction/base price. Missing records use a flagged role baseline.
 *
 * Run with: npm run build:ratings && npm run build:auction
 */
import fs from "node:fs";
import path from "node:path";
import { PLAYERS } from "../src/data/players";
import type { PlayerRatingsFile } from "../src/lib/ratings/types";

type RatingSource = "career-record" | "ipl-only" | "role-baseline" | "manual";

const SET_NAMES: Record<string, string> = {
  BA: "Capped Batters",
  AL: "Capped All-Rounders",
  WK: "Capped Wicketkeepers",
  FA: "Capped Fast Bowlers",
  SP: "Capped Spinners",
  UBA: "Uncapped Batters",
  UAL: "Uncapped All-Rounders",
  UWK: "Uncapped Wicketkeepers",
  UFA: "Uncapped Fast Bowlers",
  USP: "Uncapped Spinners",
};

function setNameFor(code: string): string {
  const key = code.match(/^(U?)(BA|AL|WK|FA|SP)/)?.[0] ?? "BA";
  return SET_NAMES[key] ?? "Auction Set";
}

const ratingsPath = path.join(process.cwd(), "src", "data", "playerRatings.json");
if (!fs.existsSync(ratingsPath)) {
  throw new Error(
    "src/data/playerRatings.json is missing — run npm run build:ratings first"
  );
}
const ratings = JSON.parse(
  fs.readFileSync(ratingsPath, "utf8")
) as PlayerRatingsFile;

const list = PLAYERS.filter((p) => p.onAuctionList);
if (list.length !== 215) {
  throw new Error(
    `Expected 215 unsold auction-list players (282 official list minus sold lots at the 16 Dec 2026 auction), found ${list.length}`
  );
}

/* Stable, deterministic lot order: official set order, then base price
   descending, then name. Base price is source presentation data here only —
   it is never an input to a player's rating. */
const ordered = [...list].sort(
  (a, b) =>
    (a.set ?? 0) - (b.set ?? 0) ||
    b.price - a.price ||
    a.name.localeCompare(b.name)
);

const ratingCounts: Record<RatingSource, number> = {
  "career-record": 0,
  "ipl-only": 0,
  "role-baseline": 0,
  manual: 0,
};

const lots = ordered.map((p, i) => {
  const profile = ratings.players[p.id];
  if (!profile) {
    throw new Error(
      `No rating profile for ${p.id} (${p.name}) — run npm run build:ratings`
    );
  }
  const ratingSource: RatingSource = profile.source;
  ratingCounts[ratingSource] += 1;

  return {
    lot: i + 1,
    set: p.set ?? 0,
    setName: setNameFor(p.setCode ?? ""),
    setCode: p.setCode ?? "",
    name: p.name,
    role: p.role,
    country: p.country,
    overseas: p.overseas,
    capped: p.capped === true,
    basePrice: Math.round(p.price * 100),
    rating: profile.ovr,
    playerId: p.id,
    ratingSource,
  };
});

const payload = {
  meta: {
    title: "TATA IPL 2027 Auction List — game data",
    source:
      "src/data/players.ts (onAuctionList records; 68 players sold at the 16 Dec 2026 auction removed)",
    officialListDate: "2026-12-03",
    auctionDate: "2026-12-16",
    totalLots: lots.length,
    totalSets: 39,
    moneyUnit: "lakhs (integer; 100 = ₹1 crore)",
    ratingScale: "1–100 OVR current ability",
    ratingMethod:
      "Stats-based model using IPL career records plus international/domestic career records where available; missing records use a flagged low-confidence role baseline. Auction/base price is never an input.",
    ratingModelVersion: ratings.meta.modelVersion,
    ratingCounts,
    lotOrder:
      "Official set order; within a set, base price descending then name. Official list order inside a set is not in the source data, so this part is game-defined. Base price is not used in ratings.",
    ratingOverrideNote:
      'To override a rating manually, edit the `rating` value and set `ratingSource` to "manual" in src/data/auction2027.json, or update career records and re-run npm run build:ratings && npm run build:auction.',
  },
  lots,
};

const out = path.join(process.cwd(), "src", "data", "auction2027.json");
fs.writeFileSync(out, JSON.stringify(payload, null, 2) + "\n", "utf8");
console.log(
  `Wrote ${lots.length} lots across ${new Set(lots.map((l) => l.set)).size} open sets ` +
    `(39 official) to ${out} ` +
    `(ratings: ${JSON.stringify(ratingCounts)}).`
);
