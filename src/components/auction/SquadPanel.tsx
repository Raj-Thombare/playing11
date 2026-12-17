"use client";

import type { Player, Team } from "@/data/teams";
import { fmtLakhs, teamSummary } from "@/lib/auctionGame/engine";
import type { AuctionState } from "@/lib/auctionGame/types";
import type { Buy } from "@/lib/auctionGame/engine";
import { RoleBadge } from "../Badges";

export function SquadPanel({
  team,
  game,
  buys,
  retained,
}: {
  team: Team;
  game: AuctionState;
  buys: Buy[];
  retained: Player[];
}) {
  const s = teamSummary(game, team.id);

  return (
    <section className="plate p-3" aria-label="Your squad">
      <div className="flex items-center justify-between gap-2">
        <div className="plate-head text-sm text-white/80">Your squad</div>
        <span className="chip text-[10px]" style={{ color: team.ink, background: team.c1, borderColor: "transparent" }}>
          {team.short}
        </span>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-1.5 text-center">
        <div className="rounded-lg bg-black/25 p-2">
          <div className="text-lg font-bold leading-none text-white" style={{ fontFamily: "var(--font-cond)" }}>
            {s.squadSize}<span className="text-xs text-white/40">/25</span>
          </div>
          <div className="mt-0.5 text-[9px] uppercase tracking-widest text-white/40" style={{ fontFamily: "var(--font-cond)" }}>
            squad
          </div>
        </div>
        <div className="rounded-lg bg-black/25 p-2">
          <div className="text-lg font-bold leading-none text-amber-300" style={{ fontFamily: "var(--font-cond)" }}>
            {s.slotsLeft}
          </div>
          <div className="mt-0.5 text-[9px] uppercase tracking-widest text-white/40" style={{ fontFamily: "var(--font-cond)" }}>
            slots left
          </div>
        </div>
        <div className="rounded-lg bg-black/25 p-2">
          <div className="text-lg font-bold leading-none text-sky-300" style={{ fontFamily: "var(--font-cond)" }}>
            {s.overseas}<span className="text-xs text-white/40">/8</span>
          </div>
          <div className="mt-0.5 text-[9px] uppercase tracking-widest text-white/40" style={{ fontFamily: "var(--font-cond)" }}>
            overseas
          </div>
        </div>
        <div className="rounded-lg bg-black/25 p-2">
          <div className="text-lg font-bold leading-none text-emerald-300" style={{ fontFamily: "var(--font-cond)" }}>
            {fmtLakhs(s.purse)}
          </div>
          <div className="mt-0.5 text-[9px] uppercase tracking-widest text-white/40" style={{ fontFamily: "var(--font-cond)" }}>
            purse left
          </div>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/45" style={{ fontFamily: "var(--font-cond)" }}>
          Auction buys
        </span>
        <span className="chip text-[10px]" style={{ color: "#8fd694" }}>
          {buys.length}
        </span>
      </div>

      <div className="mt-1.5 max-h-52 space-y-1 overflow-auto pr-1">
        {buys.map(({ lot, sale }) => (
          <div key={lot.lot} className="flex items-center gap-2 rounded-lg bg-white/[0.035] px-2 py-1.5">
            <span
              className="w-7 shrink-0 text-center text-[10px] font-bold text-white/35"
              style={{ fontFamily: "var(--font-cond)" }}>
              #{lot.lot}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-white/90" style={{ fontFamily: "var(--font-cond)" }}>
                {lot.name} {lot.overseas && <span className="text-sky-300">✈</span>}
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] uppercase tracking-wider text-white/35" style={{ fontFamily: "var(--font-cond)" }}>
                  {lot.role}
                </span>
                <span className="text-[9px] text-white/25">·</span>
                <span className="text-[10px] font-bold text-amber-200/80" style={{ fontFamily: "var(--font-cond)" }}>
                  {fmtLakhs(sale.price)}
                </span>
              </div>
            </div>
          </div>
        ))}
        {buys.length === 0 && (
          <p className="rounded-lg border border-dashed border-white/10 px-2 py-3 text-center text-[11px] text-white/35">
            No buys yet — win a bid to add a player.
          </p>
        )}
      </div>

      <details className="mt-3 rounded-lg border border-white/10 bg-black/20">
        <summary
          className="flex cursor-pointer items-center justify-between px-2.5 py-2 text-[10px] font-bold uppercase tracking-[0.18em] text-white/50"
          style={{ fontFamily: "var(--font-cond)" }}>
          <span>Pre-auction squad · {retained.length}</span>
          <span className="text-white/30">view</span>
        </summary>
        <div className="max-h-56 space-y-1 overflow-auto border-t border-white/10 p-2">
          {retained.map((p) => (
            <div key={p.id} className="flex items-center gap-2 px-1 py-1">
              <span className="min-w-0 flex-1 truncate text-[11px] text-white/75">{p.name}</span>
              <RoleBadge role={p.role} compact />
              {p.overseas && <span className="text-[10px] text-sky-300">✈</span>}
              <span className="text-[10px] text-white/35">{p.price > 0 ? fmtLakhs(Math.round(p.price * 100)) : "—"}</span>
            </div>
          ))}
        </div>
      </details>

      <p className="mt-2 text-[10px] leading-relaxed text-white/30">
        Squad size includes retention-deadline players (injured contracts count). Overseas max is 8 for the whole squad.
      </p>
    </section>
  );
}
