"use client";

import type { Player, Team } from "@/data/teams";
import type { AuctionLot, AuctionState, Sale } from "@/lib/auctionGame/types";
import { fmtLakhs } from "@/lib/auctionGame/engine";
import { CountryFlag } from "../CountryFlag";
import { PlayerPhoto } from "../PlayerPhoto";
import { TeamLogo } from "../TeamLogo";
import { playerColours, playerForLot } from "./auctionPlayer";

interface SoldRow {
  lot: AuctionLot;
  sale: Sale;
  player: Player;
}

/** Completed sales below the live feed. Order comes from the auction log so
 *  accelerated/final-round recalls still read newest first; older saves that
 *  no longer carry a log entry are filled in from `game.sold`. */
export function SoldPlayersFeed({
  game,
  teams,
  lots,
  playerById,
}: {
  game: AuctionState;
  teams: Team[];
  lots: AuctionLot[];
  playerById: ReadonlyMap<string, Player>;
}) {
  const byLot = new Map(lots.map((lot) => [lot.lot, lot]));
  const teamById = new Map(teams.map((team) => [team.id, team]));
  const rows: SoldRow[] = [];
  const seen = new Set<number>();

  for (const event of game.log) {
    if (event.kind !== "sold" || typeof event.lot !== "number" || seen.has(event.lot)) continue;
    const sale = game.sold[event.lot];
    const lot = byLot.get(event.lot);
    if (!sale || !lot) continue;
    seen.add(event.lot);
    rows.push({ lot, sale, player: playerForLot(lot, playerById) });
  }

  const missing: SoldRow[] = [];
  for (const [key, sale] of Object.entries(game.sold)) {
    const lotNo = Number(key);
    if (seen.has(lotNo)) continue;
    const lot = byLot.get(lotNo);
    if (!lot) continue;
    seen.add(lotNo);
    missing.push({ lot, sale, player: playerForLot(lot, playerById) });
  }

  // Missing entries are the older sales trimmed from the 200-event log; keep
  // them at the front chronologically so the reversed list is still newest
  // first.
  missing.sort((a, b) => a.lot.lot - b.lot.lot);
  const newestFirst = [...missing, ...rows].reverse();

  return (
    <section className="ar-card ar-card--sold" aria-labelledby="ar-sold-heading">
      <div className="ar-card-head">
        <span className="ar-label" id="ar-sold-heading">
          Sold players
        </span>
        <span className="ar-count">{rows.length} sold</span>
      </div>

      <ol className="ar-sold-list" aria-label="Players sold at this auction, newest first" tabIndex={0}>
        {newestFirst.map(({ lot, sale, player }) => {
          const team = teamById.get(sale.team);
          const colours = playerColours(player, teams);
          return (
            <li
              key={lot.lot}
              className={`ar-sold-row${sale.team === game.userTeam ? " is-user" : ""}`}>
              <span aria-hidden className="shrink-0">
                <PlayerPhoto
                  player={player}
                  c1={colours.c1}
                  c2={colours.c2}
                  ink={colours.ink}
                  size={32}
                  ring={false}
                />
              </span>
              <span className="ar-sold-copy">
                <span className="ar-sold-name">{lot.name}</span>
                <span className="ar-sold-meta">
                  {team && (
                    <span aria-hidden>
                      <TeamLogo team={team} size={12} bare />
                    </span>
                  )}
                  {team?.short ?? sale.team}
                  <CountryFlag country={lot.country} size={10} />
                  <span className="ar-sold-role">{lot.role}</span>
                </span>
              </span>
              <span className="ar-sold-price">{fmtLakhs(sale.price)}</span>
            </li>
          );
        })}
        {newestFirst.length === 0 && (
          <li className="ar-sold-empty">No players sold yet — the first hammer is coming.</li>
        )}
      </ol>
    </section>
  );
}
