"use client";

import { useMemo, useState } from "react";
import type { AuctionLot, AuctionState } from "@/lib/auctionGame/types";
import { FINAL_ROUND_FIRST_LOT, type AcceleratedMode } from "@/lib/auctionGame/types";
import { fmtLakhs, unsoldLots, wouldAnyCpuBid } from "@/lib/auctionGame/engine";
import { RoleBadge } from "../Badges";
import { CountryFlag } from "../CountryFlag";

export function AcceleratedChoice({
  game,
  lots,
  onChoose,
  onSkip,
  onToggleStar,
}: {
  game: AuctionState;
  lots: AuctionLot[];
  onChoose: (mode: AcceleratedMode) => void;
  onSkip: () => void;
  onToggleStar: (lotId: number) => void;
}) {
  const { fastCount, fullCount, unsoldCount, candidates, starredRemaining } = useMemo(() => {
    const remaining = lots
      .filter((l) => l.lot >= FINAL_ROUND_FIRST_LOT && !game.sold[l.lot])
      .sort((a, b) => a.lot - b.lot);
    return {
      fastCount: remaining.filter((l) => game.starred.includes(l.lot) || wouldAnyCpuBid(game, l)).length,
      fullCount: remaining.length,
      unsoldCount: unsoldLots(game, lots).length,
      candidates: remaining,
      starredRemaining: remaining.filter((l) => game.starred.includes(l.lot)).length,
    };
  }, [game, lots]);
  const [query, setQuery] = useState("");

  const visibleLots = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (lot) =>
        lot.name.toLowerCase().includes(q) ||
        lot.role.toLowerCase().includes(q) ||
        lot.setName.toLowerCase().includes(q)
    );
  }, [candidates, query]);

  const soldCount = Object.keys(game.sold).length;

  return (
    <section className="anim-up mt-4 plate overflow-hidden">
      <div className="border-b border-white/10 bg-gradient-to-r from-amber-300/[0.09] via-transparent to-emerald-300/[0.06] p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip" style={{ background: "#f6cc1b", color: "#0b2a55", borderColor: "transparent" }}>
            MAIN ROUND COMPLETE
          </span>
          <span className="chip" style={{ color: "#ffc75a" }}>
            87 MAIN LOTS DONE
          </span>
          <span className="chip" style={{ color: "#8fd694" }}>
            {soldCount} SOLD
          </span>
          <span className="chip" style={{ color: "#ff8a8a" }}>
            {unsoldCount} UNSOLD
          </span>
        </div>
        <h2
          className="mt-3 text-3xl font-extrabold uppercase leading-none tracking-wide text-white sm:text-4xl"
          style={{ fontFamily: "var(--font-display)" }}>
          Choose the accelerated round
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-white/60">
          Lots 88–{lots.length ? lots[lots.length - 1].lot : 0} remain. Fast mode only calls players a CPU team would open on, plus anyone you starred. Full
          mode calls every remaining player.
        </p>
      </div>

      <div className="grid gap-3 p-4 sm:p-5 lg:grid-cols-2">
        <button
          type="button"
          onClick={() => onChoose("fast")}
          className="group rounded-xl border border-amber-300/30 bg-amber-300/[0.06] p-4 text-left transition-transform hover:-translate-y-0.5 hover:bg-amber-300/[0.1] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="chip" style={{ background: "#f6cc1b", color: "#0b2a55", borderColor: "transparent" }}>
              FAST
            </span>
            <span className="text-3xl font-bold text-amber-300" style={{ fontFamily: "var(--font-display)" }}>
              {fastCount}
            </span>
          </div>
          <div className="mt-2 text-xl font-bold uppercase tracking-wide text-white" style={{ fontFamily: "var(--font-display)" }}>
            Only wanted players
          </div>
          <p className="mt-1 text-sm text-white/55">
            Calls {fastCount} lot{fastCount === 1 ? "" : "s"} with CPU interest or your star. The quickest route to the
            final round.
          </p>
          <div
            className="mt-3 text-[10px] font-bold uppercase tracking-[0.2em] text-amber-200/80"
            style={{ fontFamily: "var(--font-cond)" }}>
            Start Fast mode →
          </div>
        </button>

        <button
          type="button"
          onClick={() => onChoose("full")}
          className="group rounded-xl border border-sky-300/25 bg-sky-300/[0.05] p-4 text-left transition-transform hover:-translate-y-0.5 hover:bg-sky-300/[0.09] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="chip" style={{ background: "#9cc3ff", color: "#071a33", borderColor: "transparent" }}>
              FULL
            </span>
            <span className="text-3xl font-bold text-sky-300" style={{ fontFamily: "var(--font-display)" }}>
              {fullCount}
            </span>
          </div>
          <div className="mt-2 text-xl font-bold uppercase tracking-wide text-white" style={{ fontFamily: "var(--font-display)" }}>
            Every remaining lot
          </div>
          <p className="mt-1 text-sm text-white/55">
            Calls all {fullCount} remaining players in lot order. Longest mode; nothing is skipped behind your back.
          </p>
          <div
            className="mt-3 text-[10px] font-bold uppercase tracking-[0.2em] text-sky-200/80"
            style={{ fontFamily: "var(--font-cond)" }}>
            Start Full mode →
          </div>
        </button>
      </div>

      <div className="border-t border-white/10 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="plate-head text-xs text-white/60">Star players for Fast mode</div>
            <p className="mt-0.5 text-[11px] text-white/40">
              A starred player is called in Fast mode even when no CPU team wants them.
            </p>
          </div>
          <span className="chip" style={{ color: "#ffc75a" }}>
            ★ {starredRemaining} starred remaining
          </span>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Search lots 88–${lots.length ? lots[lots.length - 1].lot : 0}…`}
          aria-label="Search accelerated lots to star"
          className="mt-2 w-full rounded-lg border border-white/12 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-amber-300/50 focus:outline-none"
        />
        <div className="mt-2 max-h-56 space-y-1 overflow-auto pr-1">
          {visibleLots.map((lot) => {
            const starred = game.starred.includes(lot.lot);
            return (
              <div key={lot.lot} className="flex items-center gap-2 rounded-lg bg-white/[0.035] px-2 py-1.5">
                <span
                  className="w-9 shrink-0 text-center text-[10px] font-bold text-white/30"
                  style={{ fontFamily: "var(--font-cond)" }}>
                  #{lot.lot}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-semibold text-white/85" style={{ fontFamily: "var(--font-cond)" }}>
                    {lot.name} <CountryFlag country={lot.country} size={11} />
                  </span>
                  <span className="flex items-center gap-1.5">
                    <RoleBadge role={lot.role} compact />
                    <span className="text-[9px] text-white/30">set {lot.set}</span>
                  </span>
                </span>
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
          {visibleLots.length === 0 && (
            <p className="rounded-lg border border-dashed border-white/10 px-3 py-4 text-center text-xs text-white/35">
              No remaining lots match that search.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-white/10 px-4 py-3 sm:px-5">
        <div className="text-[11px] text-white/40">
          Purse left <b className="text-emerald-300">{fmtLakhs(game.teams[game.userTeam].purse)}</b> · squad{" "}
          {game.teams[game.userTeam].squadSize}/25 · ✈ {game.teams[game.userTeam].overseas}/8
        </div>
        <button
          type="button"
          onClick={onSkip}
          className="ml-auto rounded-lg border border-white/15 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-white/50 hover:bg-white/5"
          style={{ fontFamily: "var(--font-cond)" }}>
          Skip accelerated round → final
        </button>
      </div>
    </section>
  );
}
