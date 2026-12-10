"use client";

import { useMemo, useState } from "react";
import type { AuctionLot, AuctionState } from "@/lib/auctionGame/types";
import { fmtLakhs, unsoldLots } from "@/lib/auctionGame/engine";
import { RoleBadge } from "../Badges";
import { CountryFlag } from "../CountryFlag";

export function FinalRoundPanel({
  game,
  lots,
  onStart,
  onSkip,
  onToggleStar,
}: {
  game: AuctionState;
  lots: AuctionLot[];
  onStart: (nominations: number[]) => void;
  onSkip: () => void;
  onToggleStar: (lotId: number) => void;
}) {
  const candidates = useMemo(() => unsoldLots(game, lots), [game, lots]);
  const [picks, setPicks] = useState<number[]>(() =>
    game.starred.filter((id) => candidates.some((l) => l.lot === id))
  );
  const [query, setQuery] = useState("");
  const [starsOnly, setStarsOnly] = useState(false);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return candidates.filter((lot) => {
      if (starsOnly && !game.starred.includes(lot.lot)) return false;
      if (!q) return true;
      return (
        lot.name.toLowerCase().includes(q) ||
        lot.role.toLowerCase().includes(q) ||
        lot.setName.toLowerCase().includes(q)
      );
    });
  }, [candidates, game.starred, query, starsOnly]);

  const soldCount = Object.keys(game.sold).length;
  const team = game.teams[game.userTeam];

  const togglePick = (lotId: number) => {
    setPicks((prev) =>
      prev.includes(lotId) ? prev.filter((id) => id !== lotId) : [...prev, lotId]
    );
  };

  const selectStarred = () => {
    const starred = candidates
      .filter((l) => game.starred.includes(l.lot))
      .map((l) => l.lot);
    setPicks(starred);
  };

  return (
    <section className="anim-up mt-4 plate overflow-hidden">
      <div className="border-b border-white/10 bg-gradient-to-r from-emerald-300/[0.08] via-transparent to-amber-300/[0.06] p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip" style={{ background: "#8fd694", color: "#082012", borderColor: "transparent" }}>
            AUCTION FINISHED
          </span>
          <span className="chip" style={{ color: "#ffc75a" }}>
            FINAL ROUND
          </span>
          <span className="chip" style={{ color: "#8fd694" }}>
            {soldCount} SOLD
          </span>
          <span className="chip" style={{ color: "#ff8a8a" }}>
            {candidates.length} UNSOLD
          </span>
        </div>
        <h2
          className="mt-3 text-3xl font-extrabold uppercase leading-none tracking-wide text-white sm:text-4xl"
          style={{ fontFamily: "var(--font-display)" }}>
          Recall unsold players
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-white/60">
          Nominate any unsold player for one last call at their base price. CPU teams add up to two recalls each.
          Normal purse, squad and overseas rules apply.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3 border-b border-white/10 px-4 py-3 sm:px-5">
        <div>
          <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/35" style={{ fontFamily: "var(--font-cond)" }}>
            Your purse
          </div>
          <div className="text-lg font-bold leading-none text-emerald-300" style={{ fontFamily: "var(--font-cond)" }}>
            {fmtLakhs(team.purse)}
          </div>
        </div>
        <div>
          <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/35" style={{ fontFamily: "var(--font-cond)" }}>
            Squad
          </div>
          <div className="text-lg font-bold leading-none text-white" style={{ fontFamily: "var(--font-cond)" }}>
            {team.squadSize}<span className="text-xs text-white/40">/25</span>
          </div>
        </div>
        <div>
          <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/35" style={{ fontFamily: "var(--font-cond)" }}>
            Overseas
          </div>
          <div className="text-lg font-bold leading-none text-sky-300" style={{ fontFamily: "var(--font-cond)" }}>
            {team.overseas}<span className="text-xs text-white/40">/8</span>
          </div>
        </div>
        <div className="ml-auto rounded-lg border border-amber-300/25 bg-amber-300/[0.07] px-3 py-1.5">
          <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-200" style={{ fontFamily: "var(--font-cond)" }}>
            {picks.length} nominated
          </span>
        </div>
      </div>

      <div className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search unsold players…"
            aria-label="Search unsold players"
            className="min-w-0 flex-1 rounded-lg border border-white/12 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-white/30 focus:border-amber-300/50 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setStarsOnly((v) => !v)}
            aria-pressed={starsOnly}
            className="rounded-lg border px-3 py-2 text-[10px] font-bold uppercase tracking-widest transition-colors"
            style={{
              fontFamily: "var(--font-cond)",
              color: starsOnly ? "#ffc75a" : "rgba(255,255,255,.5)",
              borderColor: starsOnly ? "rgba(255,199,90,.45)" : "rgba(255,255,255,.12)",
              background: starsOnly ? "rgba(255,199,90,.08)" : "transparent",
            }}>
            ★ Starred only
          </button>
          <button
            type="button"
            onClick={selectStarred}
            disabled={!game.starred.some((id) => candidates.some((l) => l.lot === id))}
            className="rounded-lg border border-white/12 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-white/50 hover:bg-white/5 disabled:opacity-30"
            style={{ fontFamily: "var(--font-cond)" }}>
            Select starred
          </button>
          <button
            type="button"
            onClick={() => setPicks([])}
            disabled={picks.length === 0}
            className="rounded-lg border border-white/12 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-white/50 hover:bg-white/5 disabled:opacity-30"
            style={{ fontFamily: "var(--font-cond)" }}>
            Clear
          </button>
        </div>

        <div className="mt-2 max-h-[24rem] space-y-1 overflow-auto pr-1">
          {visible.map((lot) => {
            const picked = picks.includes(lot.lot);
            const starred = game.starred.includes(lot.lot);
            return (
              <div
                key={lot.lot}
                className="flex items-stretch gap-1 rounded-lg border transition-colors"
                style={{
                  borderColor: picked ? "rgba(246,204,27,.45)" : "rgba(255,255,255,.07)",
                  background: picked ? "rgba(246,204,27,.08)" : "rgba(255,255,255,.025)",
                }}>
                <button
                  type="button"
                  onClick={() => togglePick(lot.lot)}
                  aria-pressed={picked}
                  aria-label={`${picked ? "Remove" : "Nominate"} ${lot.name}`}
                  className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left">
                  <span
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold"
                    style={{
                      borderColor: picked ? "#f6cc1b" : "rgba(255,255,255,.25)",
                      background: picked ? "#f6cc1b" : "transparent",
                      color: "#0b2a55",
                    }}>
                    {picked ? "✓" : ""}
                  </span>
                  <span
                    className="w-8 shrink-0 text-center text-[10px] font-bold text-white/30"
                    style={{ fontFamily: "var(--font-cond)" }}>
                    #{lot.lot}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-white/90" style={{ fontFamily: "var(--font-cond)" }}>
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
                </button>
                <button
                  type="button"
                  onClick={() => onToggleStar(lot.lot)}
                  aria-pressed={starred}
                  aria-label={starred ? `Unstar ${lot.name}` : `Star ${lot.name}`}
                  className="flex w-9 shrink-0 items-center justify-center border-l border-white/5 transition-colors hover:bg-white/5"
                  style={{ color: starred ? "#ffc75a" : "rgba(255,255,255,.3)" }}>
                  <span aria-hidden>{starred ? "★" : "☆"}</span>
                </button>
              </div>
            );
          })}
          {visible.length === 0 && (
            <p className="rounded-lg border border-dashed border-white/10 px-3 py-6 text-center text-sm text-white/35">
              No unsold players match that filter.
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onStart(picks)}
            className="rounded-lg px-4 py-2.5 text-sm font-bold uppercase tracking-widest"
            style={{ fontFamily: "var(--font-cond)", background: "#8fd694", color: "#082012" }}>
            Start final round · {picks.length} pick{picks.length === 1 ? "" : "s"} →
          </button>
          <button
            type="button"
            onClick={onSkip}
            className="rounded-lg border border-white/15 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white/55 hover:bg-white/5"
            style={{ fontFamily: "var(--font-cond)" }}>
            End auction without final round
          </button>
          <span className="text-[10px] text-white/30">
            Unpicked unsold players stay unsold; CPU recalls are added automatically.
          </span>
        </div>
      </div>
    </section>
  );
}
