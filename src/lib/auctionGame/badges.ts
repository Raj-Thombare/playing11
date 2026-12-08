import type { TeamId } from "@/data/teams";
import type { AuctionLot, AuctionState } from "./types";
import { fmtLakhs, modelValue, salesForTeam } from "./engine";
import { MAX_OVERSEAS, MAX_SQUAD } from "./types";

/** Badge code criteria — deliberately visible in the results UI. */
export const BADGE_RULES = {
  bargainRatio: 0.6,
  bargainCount: 3,
  bigSpend: 1_500,
  roles: { BAT: 4, WK: 2, AR: 3, PACE: 4, SPIN: 3 },
} as const;

export type BadgeId =
  | "bargain"
  | "big-spender"
  | "balanced"
  | "overseas"
  | "full-house";

export interface AuctionBadge {
  id: BadgeId;
  name: string;
  emoji: string;
  criteria: string;
  earned: boolean;
  progress: string;
}

export function computeAuctionBadges(
  state: AuctionState,
  lots: AuctionLot[],
  teamId: TeamId
): AuctionBadge[] {
  const team = state.teams[teamId];
  const buys = salesForTeam(state, lots, teamId);
  const bargains = buys.filter(
    (b) => b.sale.price <= Math.round(modelValue(b.lot) * BADGE_RULES.bargainRatio)
  );
  const maxBid = buys.reduce((max, b) => Math.max(max, b.sale.price), 0);
  const roles = team.roles;
  const roleChecks = (Object.keys(BADGE_RULES.roles) as (keyof typeof BADGE_RULES.roles)[]).map(
    (role) => ({ role, have: roles[role] ?? 0, need: BADGE_RULES.roles[role] })
  );
  const balanced = roleChecks.every((r) => r.have >= r.need);

  return [
    {
      id: "bargain",
      name: "Bargain Hunter",
      emoji: "🪙",
      criteria: `${BADGE_RULES.bargainCount}+ buys at 60% or less of model value`,
      earned: bargains.length >= BADGE_RULES.bargainCount,
      progress: `${bargains.length}/${BADGE_RULES.bargainCount} bargains`,
    },
    {
      id: "big-spender",
      name: "Big Spender",
      emoji: "💸",
      criteria: "One winning bid of ₹15 Cr or more",
      earned: maxBid >= BADGE_RULES.bigSpend,
      progress: maxBid > 0 ? `top bid ${fmtLakhs(maxBid)}` : "no buys yet",
    },
    {
      id: "balanced",
      name: "Balanced Squad",
      emoji: "⚖️",
      criteria: "Final squad: 4 BAT · 2 WK · 3 AR · 4 PACE · 3 SPIN",
      earned: balanced,
      progress: roleChecks
        .map((r) => `${r.role} ${Math.min(r.have, r.need)}/${r.need}`)
        .join(" · "),
    },
    {
      id: "overseas",
      name: "Overseas Maxed",
      emoji: "✈️",
      criteria: "Final squad has the maximum 8 overseas players",
      earned: team.overseas >= MAX_OVERSEAS,
      progress: `${team.overseas}/${MAX_OVERSEAS} overseas`,
    },
    {
      id: "full-house",
      name: "Full House",
      emoji: "🏟️",
      criteria: "Final squad reaches the maximum 25 players",
      earned: team.squadSize >= MAX_SQUAD,
      progress: `${team.squadSize}/${MAX_SQUAD} players`,
    },
  ];
}
