/**
 * Build `src/data/auction2027.json` from the app's existing player data.
 *
 * The official BCCI list gave 282 names across 39 official sets. The 16 Dec
 * 2026 auction is complete: 68 players were sold (official TATA IPL results)
 * and already sit on squads with onAuctionList cleared, leaving 215 unsold
 * lots in the pool. The list gives us names, set numbers/codes, countries,
 * roles, capped flags and reserve prices. It does not give us a lot number,
 * an official order *inside* a set, or a 1-100 rating. Those are
 * game-defined fields:
 *   - lot order: official set order, then base price descending, then name
 *   - rating: estimated from IPL career stats where available; otherwise a
 *     clearly flagged placeholder derived from base price + role scarcity
 *
 * Run with: npm run build:auction
 */
import fs from "node:fs";
import path from "node:path";
import { PLAYERS } from "../src/data/players";
import type { Player, Role } from "../src/data/teams";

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

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function setNameFor(code: string): string {
  const key = code.match(/^(U?)(BA|AL|WK|FA|SP)/)?.[0] ?? "BA";
  return SET_NAMES[key] ?? "Auction Set";
}

/** Estimate a 1-100 rating from career IPL stats where available. */
function ratingFromStats(p: Player): number {
  const s = p.stats;
  const m = Math.max(0, s.m);
  const experience = Math.min(m, 120) * 0.12;

  if (p.role === "BAT" || p.role === "WK") {
    const average = clamp(s.avg, 0, 55) * 0.75;
    const strike = (clamp(s.sr, 80, 190) - 120) * 0.18;
    return clamp(Math.round(40 + average + strike + experience), 35, 94);
  }

  if (p.role === "AR") {
    const batting = clamp(s.avg, 0, 40) * 0.55 + (clamp(s.sr, 80, 190) - 120) * 0.12;
    const wicketsPerMatch = m > 0 ? s.wkts / m : 0;
    const bowling = wicketsPerMatch * 35 + (8.5 - clamp(s.econ, 5, 12)) * 3;
    return clamp(Math.round(38 + batting + bowling + experience), 35, 94);
  }

  // PACE / SPIN
  const wicketsPerMatch = m > 0 ? s.wkts / m : 0;
  const economy = (8.8 - clamp(s.econ, 5, 12)) * 3.5;
  return clamp(Math.round(34 + wicketsPerMatch * 45 + economy + experience), 35, 94);
}

/** Transparent placeholder for players with no IPL career stats in the source data. */
function placeholderRating(baseLakhs: number, role: Role): number {
  const pricePart = 42 + Math.log2(Math.max(25, baseLakhs) / 25) * 7;
  const scarcity = role === "WK" ? 3 : role === "SPIN" ? 2 : role === "PACE" ? 1 : 0;
  return clamp(Math.round(pricePart + scarcity), 40, 68);
}

const list = PLAYERS.filter((p) => p.onAuctionList);
if (list.length !== 215) {
  throw new Error(
    `Expected 215 unsold auction-list players (282 official list minus sold lots at the 16 Dec 2026 auction), found ${list.length}`
  );
}

/* Stable, deterministic lot order: official set order, then base price
   descending, then name. This is game-defined (the source data has no
   official order inside a set). */
const ordered = [...list].sort(
  (a, b) =>
    (a.set ?? 0) - (b.set ?? 0) ||
    b.price - a.price ||
    a.name.localeCompare(b.name)
);

let placeholderCount = 0;
let statsCount = 0;

const lots = ordered.map((p, i) => {
  const basePrice = Math.round(p.price * 100);
  const hasStats = p.stats.m > 0;
  const rating = hasStats ? ratingFromStats(p) : placeholderRating(basePrice, p.role);
  if (hasStats) statsCount += 1;
  else placeholderCount += 1;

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
    basePrice,
    rating,
    playerId: p.id,
    ratingSource: hasStats ? ("stats" as const) : ("placeholder" as const),
  };
});

const payload = {
  meta: {
    title: "TATA IPL 2027 Auction List — game data",
    source: "src/data/players.ts (onAuctionList records; 68 players sold at the 16 Dec 2026 auction removed)",
    officialListDate: "2026-12-03",
    auctionDate: "2026-12-16",
    totalLots: lots.length,
    totalSets: 39,
    moneyUnit: "lakhs (integer; 100 = ₹1 crore)",
    ratingScale: "1–100",
    ratingMethod:
      "Ratings estimated from career IPL stats through 2026 where career stats exist. Players without stats use a placeholder derived from base price and role scarcity.",
    ratingStatsCount: statsCount,
    ratingPlaceholderCount: placeholderCount,
    lotOrder:
      "Official set order; within a set, base price descending then name. Official list order inside a set is not in the source data, so this part is game-defined.",
    placeholderFields: ["rating"],
    howToReplacePlaceholders:
      "Edit the `rating` value and set `ratingSource` to \"manual\" in src/data/auction2027.json, or fill in the player's career stats in src/data/players.ts and re-run npm run build:auction.",
  },
  lots,
};

const out = path.join(process.cwd(), "src", "data", "auction2027.json");
fs.writeFileSync(out, JSON.stringify(payload, null, 2) + "\n", "utf8");
console.log(
  `Wrote ${lots.length} lots across ${new Set(lots.map((l) => l.set)).size} open sets ` +
    `(39 official) to ${out} ` +
    `(ratings: ${statsCount} from stats, ${placeholderCount} placeholders).`
);
