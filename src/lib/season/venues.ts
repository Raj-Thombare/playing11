import type { TeamId } from "@/data/teams";
import { pitchReportFor } from "./tactics";

/**
 * Reference numbers for each IPL venue: the average first-innings total and
 * how often the chasing side goes on to win. Used by the pre-match, pitch and
 * result surfaces so every fixture carries the same venue context.
 */
export interface VenueStats {
  venue: string;
  /** Average first-innings score in IPL matches at this venue. */
  averageScore: number;
  /** Share of matches won by the chasing team (0–100). */
  chaseWinPct: number;
  /** Share of matches won by the team batting first (0–100). */
  batFirstWinPct: number;
}

interface VenueStatSeed {
  averageScore: number;
  chaseWinPct: number;
}

const VENUE_STATS: Record<string, VenueStatSeed> = {
  "Wankhede Stadium": { averageScore: 178, chaseWinPct: 58 },
  "M. A. Chidambaram Stadium": { averageScore: 166, chaseWinPct: 45 },
  "M. Chinnaswamy Stadium": { averageScore: 188, chaseWinPct: 55 },
  "Eden Gardens": { averageScore: 176, chaseWinPct: 54 },
  "Arun Jaitley Stadium": { averageScore: 180, chaseWinPct: 54 },
  "Maharaja Yadavindra Singh Stadium, New Chandigarh": {
    averageScore: 184,
    chaseWinPct: 52,
  },
  "Sawai Mansingh Stadium": { averageScore: 172, chaseWinPct: 51 },
  "Rajiv Gandhi International Stadium": { averageScore: 186, chaseWinPct: 56 },
  "Narendra Modi Stadium": { averageScore: 176, chaseWinPct: 53 },
  "Narendra Modi Stadium, Ahmedabad": { averageScore: 176, chaseWinPct: 53 },
  "Ekana Cricket Stadium": { averageScore: 164, chaseWinPct: 47 },
};

const clampPct = (n: number) => Math.min(90, Math.max(10, Math.round(n)));

export function venueStatsFor(venue: string): VenueStats {
  const seeded = VENUE_STATS[venue];
  if (seeded) {
    return {
      venue,
      averageScore: seeded.averageScore,
      chaseWinPct: seeded.chaseWinPct,
      batFirstWinPct: 100 - seeded.chaseWinPct,
    };
  }
  // Unknown/neutral venues fall back to the venue's pitch profile so the
  // numbers stay consistent with how the surface actually plays.
  const pitch = pitchReportFor(venue);
  const averageScore = Math.round(140 + pitch.battingEase * 55);
  const chaseWinPct = clampPct(
    50 +
      (pitch.battingEase - 0.58) * 32 -
      Math.max(0, pitch.spin - 0.55) * 22
  );
  return {
    venue,
    averageScore,
    chaseWinPct,
    batFirstWinPct: 100 - chaseWinPct,
  };
}

export interface VenueTendency {
  side: "chasing" | "batting-first";
  pct: number;
  /** e.g. "Chasing wins" / "Batting first wins" */
  label: string;
  /** e.g. "Chasing wins 58%" / "Batting first wins 55%" */
  fullLabel: string;
}

export function venueTendency(stats: VenueStats): VenueTendency {
  const chasing = stats.chaseWinPct >= stats.batFirstWinPct;
  const side = chasing ? "chasing" : "batting-first";
  const pct = chasing ? stats.chaseWinPct : stats.batFirstWinPct;
  const label = chasing ? "Chasing wins" : "Batting first wins";
  return { side, pct, label, fullLabel: `${label} ${pct}%` };
}

export function venueSummaryFor(venue: string): string {
  const stats = venueStatsFor(venue);
  const trend = venueTendency(stats);
  return `${venue}: average first-innings score ${stats.averageScore}; ${trend.fullLabel.toLowerCase()} (${stats.chaseWinPct}% chasing vs ${stats.batFirstWinPct}% batting first).`;
}

/** Short one-line venue brief for match headers. */
export function venueBrief(venue: string): string {
  const stats = venueStatsFor(venue);
  const trend = venueTendency(stats);
  return `Avg score ${stats.averageScore} · ${trend.fullLabel}`;
}

export type MatchWinMode = "chasing" | "batting-first";

/** Whether the winner batted first or chased in the match. */
export function winModeFor(
  winner: TeamId,
  innings: ReadonlyArray<{ team: TeamId }>
): MatchWinMode | null {
  if (innings.length < 2) return null;
  if (innings[0].team === winner) return "batting-first";
  if (innings[1].team === winner) return "chasing";
  return null;
}

export function winModeLabel(
  mode: MatchWinMode | null,
  superOver = false
): string | null {
  if (superOver) return "Won in Super Over";
  if (mode === "batting-first") return "Won batting first";
  if (mode === "chasing") return "Won chasing";
  return null;
}
