"use client";

import type { AuctionLot, AuctionState } from "@/lib/auctionGame/types";
import { fmtLakhs } from "@/lib/auctionGame/engine";
import { RoleBadge } from "../Badges";

/** A short look-ahead so the user can star future players before the
 *  jump-to-star control is needed. */
export function UpcomingLots({
  game,
  lots,
  onToggleStar,
  limit = 6,
}: {
  game: AuctionState;
  lots: AuctionLot[];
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
      <div className="mt-2 space-y-1">
        {upcoming.map((lot) => {
          const starred = game.starred.includes(lot.lot);
          return (
            <div key={lot.lot} className="flex items-center gap-2 rounded-lg bg-white/[0.035] px-2 py-1.5">
              <span
                className="w-8 shrink-0 text-center text-[10px] font-bold text-white/30"
                style={{ fontFamily: "var(--font-cond)" }}>
                #{lot.lot}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-white/85" style={{ fontFamily: "var(--font-cond)" }}>
                  {lot.name}
                </div>
                <div className="flex items-center gap-1.5">
                  <RoleBadge role={lot.role} compact />
                  <span className="text-[9px] text-white/30">set {lot.set}</span>
                  {lot.overseas && <span className="text-[9px] text-sky-300">✈</span>}
                </div>
              </div>
              <span className="shrink-0 text-[10px] font-bold text-amber-200/80" style={{ fontFamily: "var(--font-cond)" }}>
                {fmtLakhs(lot.basePrice)}
              </span>
              <button
                type="button"
                onClick={() => onToggleStar(lot.lot)}
                aria-pressed={starred}
                aria-label={starred ? `Unstar ${lot.name}` : `Star ${lot.name}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors"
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
        Star future lots here, then use <b className="text-white/50">Jump to star</b> to skip ahead. Intervening lots
        move to the unsold pool.
      </p>
    </section>
  );
}
