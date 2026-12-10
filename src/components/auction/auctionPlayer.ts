import type { Player, Team } from "@/data/teams";
import type { AuctionLot } from "@/lib/auctionGame/types";

/** Auction lots only carry an optional Player.id; this resolves the full
 *  player record and builds a display-only stand-in when the lot is not in
 *  the squad data (auction-list players with no IPL 2026 franchise). */
export function playerForLot(
  lot: AuctionLot,
  playerById: ReadonlyMap<string, Player>
): Player {
  const matched = lot.playerId ? playerById.get(lot.playerId) : undefined;
  if (matched) return matched;
  return {
    id: lot.playerId ?? `auction-${lot.lot}`,
    name: lot.name,
    role: lot.role,
    country: lot.country,
    overseas: lot.overseas,
    price: lot.basePrice / 100,
    status: "auction-list",
    stats: { m: 0, runs: 0, wkts: 0, avg: 0, sr: 0, econ: 0 },
  };
}

/** Same current-then-previous franchise order as PlayerPhoto's crest fallback. */
export function playerColours(player: Player, teams: Team[]) {
  const clubId = player.team ?? player.prevTeam;
  const club = clubId ? teams.find((team) => team.id === clubId) : undefined;
  return club
    ? { c1: club.c1, c2: club.c2, ink: club.ink }
    : { c1: "#08152f", c2: "#173d78", ink: "#ffc72c" };
}
