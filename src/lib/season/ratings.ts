import type { Player, Role } from "@/data/teams";
import type { ImpactScenario, MatchPlayer } from "./types";

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * The game's player rating — deliberately transparent and derived only from
 * the player's price in this game's auction / retention sheet. A ₹18 Cr
 * signing rates around 89, a ₹5 Cr player around 68, a ₹30 L squad player
 * around 50. Every match outcome is simulated from these ratings.
 */
export function ratingFromPrice(price: number): number {
  const p = Math.max(0.2, price);
  return clamp(Math.round(48 + 45 * (1 - Math.exp(-p / 7.5))), 46, 97);
}

export function playerRating(player: Pick<Player, "price">): number {
  return ratingFromPrice(player.price);
}

export function toMatchPlayer(p: Player): MatchPlayer {
  return {
    id: p.id,
    name: p.name,
    role: p.role,
    rating: playerRating(p),
    price: p.price,
    overseas: p.overseas,
    country: p.country,
  };
}

export const ROLE_SHORT: Record<Role, string> = {
  BAT: "Batter",
  WK: "WK",
  AR: "All-rounder",
  PACE: "Pacer",
  SPIN: "Spinner",
};

export function isBowlerRole(role: Role): boolean {
  return role === "PACE" || role === "SPIN" || role === "AR";
}

/** Front-line attack shown first in the bowler picker. */
export const MAIN_BOWLER_LIMIT = 7;

export function splitBowlerChoices(players: MatchPlayer[]): {
  main: MatchPlayer[];
  partTime: MatchPlayer[];
} {
  const bowlable = players.filter((p) => p.role !== "WK");
  const specialists = bowlable.filter((p) => isBowlerRole(p.role));
  const others = bowlable.filter((p) => !isBowlerRole(p.role));
  return {
    main: specialists.slice(0, MAIN_BOWLER_LIMIT),
    partTime: [...specialists.slice(MAIN_BOWLER_LIMIT), ...others],
  };
}

/**
 * Impact Player role rules:
 *  - chasing (bowled first): a batter comes in, replacing a bowler;
 *  - defending (batted first): a bowler comes in, replacing a batter.
 */
export function impactRoleFitsScenario(
  role: Role,
  scenario: ImpactScenario
): boolean {
  if (scenario === "chase") return role === "BAT" || role === "WK" || role === "AR";
  return role === "PACE" || role === "SPIN" || role === "AR";
}

/** Playing-XI player role that the Impact Player should replace in a scenario. */
export function replacementRoleFitsScenario(
  role: Role,
  scenario: ImpactScenario
): boolean {
  if (scenario === "chase") return role === "PACE" || role === "SPIN" || role === "AR";
  return role === "BAT" || role === "WK" || role === "AR";
}

/** 1 for a specialist in the scenario role, 0 for an all-rounder fallback, -1 otherwise. */
export function impactRolePreference(role: Role, scenario: ImpactScenario): number {
  if (!impactRoleFitsScenario(role, scenario)) return -1;
  if (scenario === "chase") return role === "BAT" || role === "WK" ? 1 : 0;
  return role === "PACE" || role === "SPIN" ? 1 : 0;
}

/** 1 for a specialist outgoing role, 0 for an all-rounder fallback, -1 otherwise. */
export function replacementRolePreference(
  role: Role,
  scenario: ImpactScenario
): number {
  if (!replacementRoleFitsScenario(role, scenario)) return -1;
  if (scenario === "chase") return role === "PACE" || role === "SPIN" ? 1 : 0;
  return role === "BAT" || role === "WK" ? 1 : 0;
}

export type BowlingStyle =
  | "pace"
  | "off-spin"
  | "left-arm-spin"
  | "leg-spin"
  | "wrist-spin";

/**
 * Spin bowling style by player name for the game's IPL squads. Leg-spinners
 * and wrist-spinners are kept out of the powerplay, while finger-spinners
 * (off-spin / left-arm orthodox) are allowed to bowl there occasionally.
 */
const BOWLING_STYLE_BY_NAME: Record<string, BowlingStyle> = {
  // Specialist spinners
  "Mitchell Santner": "left-arm-spin",
  "Raghu Sharma": "leg-spin",
  "Noor Ahmad": "wrist-spin",
  "Rahul Chahar": "leg-spin",
  "Akeal Hosein": "left-arm-spin",
  "Shreyas Gopal": "leg-spin",
  "Ramakrishna Ghosh": "off-spin",
  "Suyash Sharma": "leg-spin",
  "Varun Chakravarthy": "wrist-spin",
  "Prashant Solanki": "leg-spin",
  "Zeeshan Ansari": "leg-spin",
  "Yuzvendra Chahal": "leg-spin",
  "Ravi Bishnoi": "leg-spin",
  "Yash Raj Punja": "leg-spin",
  "Manimaran Siddharth": "left-arm-spin",
  "Smaran Ravichandran": "off-spin",
  "Rashid Khan": "leg-spin",
  "R Sai Kishore": "left-arm-spin",
  "Manav Suthar": "left-arm-spin",
  "Kuldeep Yadav": "wrist-spin",
  "Digvesh Rathi": "leg-spin",
  "Badal Rawat": "leg-spin",
  "Bailapudi Yeswanth": "leg-spin",
  "Kartik Chadha": "leg-spin",
  "Jhathavedh Subramanyan": "leg-spin",
  // Spin-bowling all-rounders
  "Sunil Narine": "off-spin",
  "Krunal Pandya": "left-arm-spin",
  "Axar Patel": "left-arm-spin",
  "Ravindra Jadeja": "left-arm-spin",
  "Washington Sundar": "off-spin",
  "Shahbaz Ahmed": "left-arm-spin",
  "Harpreet Brar": "left-arm-spin",
  "Vicky Ostwal": "left-arm-spin",
  "Riyan Parag": "leg-spin",
  "Rahul Tewatia": "leg-spin",
  "Abhishek Sharma": "left-arm-spin",
  "Anukul Roy": "left-arm-spin",
  "Jayant Yadav": "off-spin",
  "Nishant Sindhu": "left-arm-spin",
  "Will Jacks": "off-spin",
  "Rachin Ravindra": "left-arm-spin",
  "Cooper Connolly": "left-arm-spin",
  "Musheer Khan": "left-arm-spin",
  "Harsh Dubey": "left-arm-spin",
  "Vipraj Nigam": "leg-spin",
  "Sameer Rizvi": "off-spin",
  "James Coles": "left-arm-spin",
  "Dan Lawrence": "off-spin",
};

export function bowlingStyleOf(player: { name: string; role: Role }): BowlingStyle {
  const known = BOWLING_STYLE_BY_NAME[player.name];
  if (known) return known;
  if (player.role === "SPIN") return "leg-spin";
  return "pace";
}

export function isSpinBowlingStyle(style: BowlingStyle): boolean {
  return style !== "pace";
}

export function isWristSpinStyle(style: BowlingStyle): boolean {
  return style === "leg-spin" || style === "wrist-spin";
}

export function isPartTimerRole(role: Role): boolean {
  return role === "BAT" || role === "WK";
}

export function bowlerPlan(role: Role, over: number): string {
  const phase = over < 6 ? "powerplay" : over < 16 ? "middle" : "death";
  if (role === "PACE") {
    if (phase === "powerplay") return "the new-ball plan";
    if (phase === "death") return "the death plan";
    return "the hard-length plan";
  }
  if (role === "SPIN") {
    if (phase === "powerplay") return "the field-restriction plan";
    if (phase === "death") return "the blockhole plan";
    return "the squeeze plan";
  }
  if (role === "AR") return "the matchup plan";
  return "the part-time plan";
}

/** rough bowling aptitude 0–100 used only for part-timer sorting */
export function bowlingAptitude(role: Role, rating: number): number {
  if (role === "PACE" || role === "SPIN") return rating;
  if (role === "AR") return Math.round(rating * 0.88);
  return Math.round(rating * 0.42);
}

/** rough batting aptitude 0–100 */
export function battingAptitude(role: Role, rating: number): number {
  if (role === "BAT" || role === "WK") return rating;
  if (role === "AR") return Math.round(rating * 0.9);
  return Math.round(rating * 0.56);
}

export function fmtOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

export function fmtRate(n: number): string {
  return Number.isFinite(n) ? n.toFixed(2) : "—";
}

export function fmtSr(runs: number, balls: number): string {
  if (!balls) return "0.0";
  return ((runs / balls) * 100).toFixed(1);
}

export function fmtEcon(runs: number, balls: number): string {
  if (!balls) return "0.00";
  return ((runs / balls) * 6).toFixed(2);
}
