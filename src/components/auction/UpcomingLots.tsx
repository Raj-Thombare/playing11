"use client";

import type { Player, Team } from "@/data/teams";
import type { AuctionLot, AuctionState } from "@/lib/auctionGame/types";
import { fmtLakhs } from "@/lib/auctionGame/engine";
import { CountryFlag } from "../CountryFlag";
import { PlayerPhoto } from "../PlayerPhoto";
import { playerColours, playerForLot } from "./auctionPlayer";

/** A short look-ahead so the user can star future players before the
 *  jump-to-star control is needed. */
export function UpcomingLots({
  game,
  lots,
  teams,
  playerById,
  onToggleStar,
  limit = 6,
}: {
  game: AuctionState;
  lots: AuctionLot[];
  teams: Team[];
  playerById: ReadonlyMap<string, Player>;
  onToggleStar: (lotId: number) => void;
  limit?: number;
}) {
  const byId = new Map(lots.map((l) => [l.lot, l]));
  const upcoming = game.queue
    .slice(game.queueIndex, game.queueIndex + limit)
    .map((id) => byId.get(id))
    .filter((l): l is AuctionLot => Boolean(l));
  const remaining = game.queue.length - game.queueIndex;

  return (
    <section className="plate p-3" aria-label="Upcoming auction lots">
      <div className="flex items-center justify-between gap-2">
        <span className="plate-head text-xs text-white/60">Upcoming lots</span>
        <span className="text-[10px] uppercase tracking-widest text-white/30" style={{ fontFamily: "var(--font-cond)" }}>
          {remaining} left
        </span>
      </div>
      <div className="mt-2 space-y-1.5">
        {upcoming.map((lot) => {
          const starred = game.starred.includes(lot.lot);
          const player = playerForLot(lot, playerById);
          const colours = playerColours(player, teams);
          return (
            <div key={lot.lot} className="ar-upcoming-row" title={`Set ${lot.set} · ${lot.setName}`}>
              <span aria-hidden className="shrink-0">
                <PlayerPhoto
                  player={player}
                  c1={colours.c1}
                  c2={colours.c2}
                  ink={colours.ink}
                  size={34}
                  ring={false}
                />
              </span>
              <div className="ar-upcoming-copy">
                <span className="ar-upcoming-name">{lot.name}</span>
                <div className="ar-upcoming-meta">
                  <span>#{lot.lot}</span>
                  <CountryFlag country={lot.country} size={11} />
                  <span className="ar-role-tag">{lot.role}</span>
                  <span className="ar-upcoming-price">{fmtLakhs(lot.basePrice)}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleStar(lot.lot)}
                aria-pressed={starred}
                aria-label={starred ? `Unstar ${lot.name}` : `Star ${lot.name}`}
                className="ar-upcoming-star"
                style={{
                  color: starred ? "#ffc75a" : "rgba(255,255,255,.4)",
                  borderColor: starred ? "rgba(255,199,90,.5)" : "rgba(255,255,255,.1)",
                  background: starred ? "rgba(255,199,90,.1)" : "transparent",
                }}>
                <span aria-hidden>{starred ? "★" : "☆"}</span>
              </button>
            </div>
          );
        })}
        {upcoming.length === 0 && (
          <p className="rounded-lg border border-dashed border-white/10 px-2 py-3 text-center text-[11px] text-white/35">
            No more lots queued in this round.
          </p>
        )}
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-white/30">
        Star future lots here, then use <b className="text-white/50">Next starred</b> to skip ahead. Intervening lots
        move to the unsold pool.
      </p>
    </section>
  );
}
