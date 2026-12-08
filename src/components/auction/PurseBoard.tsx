"use client";

import type { Team, TeamId } from "@/data/teams";
import { fmtLakhs, teamSummary } from "@/lib/auctionGame/engine";
import type { AuctionState } from "@/lib/auctionGame/types";
import { TeamLogo } from "../TeamLogo";

export function PurseBoard({
  game,
  teams,
}: {
  game: AuctionState;
  teams: Team[];
}) {
  const leader: TeamId | undefined = game.current?.leader;

  return (
    <section className="plate p-3" aria-label="Franchise purse board">
      <div className="flex items-center justify-between gap-2">
        <div className="plate-head text-sm text-white/80">Purse board</div>
        <span className="chip text-[10px]" style={{ color: "#8fd694" }}>
          AUTO-SAVED
        </span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-5 lg:grid-cols-2">
        {teams.map((team) => {
          const s = teamSummary(game, team.id);
          const isUser = team.id === game.userTeam;
          const isLeader = team.id === leader;
          return (
            <div
              key={team.id}
              className="rounded-lg border p-2 transition-colors"
              style={{
                borderColor: isUser
                  ? "rgba(246,204,27,.7)"
                  : isLeader
                    ? "rgba(143,214,148,.55)"
                    : "rgba(255,255,255,.08)",
                background: isUser
                  ? "rgba(246,204,27,.07)"
                  : isLeader
                    ? "rgba(143,214,148,.06)"
                    : "rgba(0,0,0,.22)",
                borderTop: `2px solid ${team.c2}`,
              }}>
              <div className="flex items-center gap-1.5">
                <TeamLogo team={team} size={22} />
                <span
                  className="text-xs font-bold uppercase tracking-wider text-white/90"
                  style={{ fontFamily: "var(--font-cond)" }}>
                  {team.short}
                </span>
                {isUser && (
                  <span className="chip" style={{ padding: "0 0.3rem", fontSize: "0.6rem", color: "#f6cc1b" }}>
                    YOU
                  </span>
                )}
                {isLeader && (
                  <span className="ml-auto text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                    LEAD
                  </span>
                )}
              </div>
              <div
                className="mt-1 text-base font-bold leading-none"
                style={{
                  fontFamily: "var(--font-cond)",
                  color: s.purse >= 0 ? "#8fd694" : "#ff8a8a",
                }}>
                {fmtLakhs(s.purse)}
              </div>
              <div
                className="mt-1 text-[9px] uppercase leading-tight tracking-wider text-white/45"
                style={{ fontFamily: "var(--font-cond)" }}>
                {s.squadSize}/25 squad · {s.slotsLeft} slots
                <br />
                <span className={s.overseas >= 8 ? "text-sky-300" : ""}>✈ {s.overseas}/8 overseas</span>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-white/35">
        Purse left after retentions. Every team must keep ₹30 L for each slot needed to reach 18 players.
      </p>
    </section>
  );
}
