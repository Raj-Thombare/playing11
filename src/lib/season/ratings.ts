import type { Player, Role } from "@/data/teams";
import { roleBaselineProfile } from "@/lib/ratings/baseline";
import type { PlayerRatingProfile } from "@/lib/ratings/types";
import { engineBowlStyle } from "@/lib/playerType";
import { seasonCatalogReady, seasonPlayer, seasonPlayers, seasonRating } from "./catalog";
import type { ImpactScenario, MatchPlayer } from "./types";

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/**
 * The game's player rating — loaded from the database catalog, never from a
 * JSON file. Unknown players receive the low-confidence role baseline.
 */
export function ratingProfileOf(
  player: Pick<Player, "id" | "role">
): PlayerRatingProfile {
  return seasonRating(player.id) ?? roleBaselineProfile(player.role);
}

export function playerRating(player: Pick<Player, "id" | "role">): number {
  return ratingProfileOf(player).ovr;
}

export type SkillPlayer = Pick<Player, "id" | "role"> & {
  rating?: number;
  batting?: number;
  bowling?: number;
};

/** Overall, batting and bowling skills for display. */
export function playerSkills(player: SkillPlayer): {
  ovr: number;
  batting: number;
  bowling: number;
} {
  const profile = ratingProfileOf(player);
  return {
    ovr: player.rating ?? profile.ovr,
    batting: player.batting ?? profile.batting,
    bowling: player.bowling ?? profile.bowling,
  };
}

/**
 * Compact rating text. Bowling and batting pickers show the skill that
 * matters; all-rounders always show both Bat and Bowl so OVR is not
 * mistaken for bowling ability.
 */
export function skillLabel(
  player: SkillPlayer,
  focus: "ovr" | "bat" | "bowl" = "ovr"
): string {
  const skills = playerSkills(player);
  if (focus === "bowl") {
    return player.role === "AR"
      ? `Bowl ${skills.bowling} · Bat ${skills.batting}`
      : `Bowl ${skills.bowling}`;
  }
  if (focus === "bat") {
    return player.role === "AR"
      ? `Bat ${skills.batting} · Bowl ${skills.bowling}`
      : `Bat ${skills.batting}`;
  }
  return player.role === "AR"
    ? `OVR ${skills.ovr} · Bat ${skills.batting} · Bowl ${skills.bowling}`
    : `OVR ${skills.ovr}`;
}

export function toMatchPlayer(p: Player): MatchPlayer {
  const profile = ratingProfileOf(p);
  return {
    id: p.id,
    name: p.name,
    role: p.role,
    batHand: p.batHand,
    bowlStyle: p.bowlStyle,
    rating: profile.ovr,
    price: p.price,
    overseas: p.overseas,
    country: p.country,
    batting: profile.batting,
    bowling: profile.bowling,
    fielding: profile.fielding,
    potential: profile.potential,
    xFactor: profile.xFactor,
    consistency: profile.consistency,
    bigMatch: profile.bigMatch,
    adaptability: profile.adaptability,
    experience: profile.experience,
    age: profile.age,
    ageKnown: profile.ageKnown,
    trajectory: profile.trajectory,
    confidence: profile.confidence,
    source: profile.source,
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

export function splitBowlerChoices(players: MatchPlayer[]): {
  main: MatchPlayer[];
  partTime: MatchPlayer[];
} {
  const bowlable = players.filter((p) => p.role !== "WK");
  return {
    main: bowlable.filter((p) => isBowlerRole(p.role)),
    partTime: bowlable.filter((p) => !isBowlerRole(p.role)),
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
  if (scenario === "chase")
    return role === "BAT" || role === "WK" || role === "AR";
  return role === "PACE" || role === "SPIN" || role === "AR";
}

/** Playing-XI player role that the Impact Player should replace in a scenario. */
export function replacementRoleFitsScenario(
  role: Role,
  scenario: ImpactScenario
): boolean {
  if (scenario === "chase") return role === "PACE" || role === "SPIN" || role === "AR";
  return role === "BAT" || role === "AR";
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

export function bowlingStyleOf(player: {
  id?: string;
  name: string;
  role: Role;
}): BowlingStyle {
  if (seasonCatalogReady()) {
    const catalogPlayer = player.id
      ? seasonPlayer(player.id)
      : seasonPlayers().find((p) => p.name === player.name);
    const mapped = engineBowlStyle(catalogPlayer?.bowlStyle);
    if (mapped) return mapped;
  }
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

export type RatingSkillPlayer = {
  role: Role;
  rating: number;
  batting?: number;
  bowling?: number;
};

/**
 * Batting aptitude 1–100. Uses the model's batting skill when available,
 * otherwise falls back to the historical role multiplier of OVR (keeps
 * handcrafted test MatchPlayers working). Form/fatigue applies the same
 * OVR delta to the component skill.
 */
export function battingAptitude(
  player: RatingSkillPlayer,
  liveRating: number = player.rating
): number {
  const fallback =
    player.role === "BAT" || player.role === "WK"
      ? player.rating
      : player.role === "AR"
        ? Math.round(player.rating * 0.9)
        : Math.round(player.rating * 0.56);
  const base = player.batting ?? fallback;
  return clamp(Math.round(base + (liveRating - player.rating)), 1, 100);
}

/** Bowling aptitude 1–100 (same fallback rule as battingAptitude). */
export function bowlingAptitude(
  player: RatingSkillPlayer,
  liveRating: number = player.rating
): number {
  const fallback =
    player.role === "PACE" || player.role === "SPIN"
      ? player.rating
      : player.role === "AR"
        ? Math.round(player.rating * 0.88)
        : Math.round(player.rating * 0.42);
  const base = player.bowling ?? fallback;
  return clamp(Math.round(base + (liveRating - player.rating)), 1, 100);
}

/** Fielding aptitude 1–100, using the model's fielding component when present. */
export function fieldingAptitude(player: {
  rating: number;
  fielding?: number;
}): number {
  return clamp(Math.round(player.fielding ?? player.rating), 1, 100);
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
