import type { Player, Role } from "@/data/teams";
import type { MatchPlayer } from "./types";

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
