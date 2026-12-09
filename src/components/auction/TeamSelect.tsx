"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Team } from "@/data/teams";
import { AUCTION_DATA } from "@/lib/auctionGame/data";
import { fmtLakhs } from "@/lib/auctionGame/engine";
import type { AuctionState, TeamSeed } from "@/lib/auctionGame/types";
import { clearGame, gameProgress, readGame } from "@/lib/auctionGame/storage";
import { MetaChip } from "../MetaChip";
import { SiteHeader } from "../SiteHeader";
import { TeamLogo } from "../TeamLogo";
import { AboutDataPanel } from "./AboutDataPanel";

export function TeamSelect({
  teams,
  seeds,
  auctionDate,
  auctionCount,
}: {
  teams: Team[];
  seeds: TeamSeed[];
  auctionDate: string;
  auctionCount: number;
}) {
  const [saved, setSaved] = useState<AuctionState | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setSaved(readGame());
    setReady(true);
  }, []);

  const seedById = useMemo(() => new Map(seeds.map((s) => [s.id, s])), [seeds]);
  const savedTeam = saved ? teams.find((t) => t.id === saved.userTeam) : undefined;

  const discard = () => {
    if (!window.confirm("Discard the saved auction game? This cannot be undone.")) return;
    clearGame();
    setSaved(null);
  };

  return (
    <main className="relative min-h-screen">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[1100px] stadium-rings" />
      <div className="pointer-events-none absolute inset-0 vignette" />
      <div className="pointer-events-none absolute inset-0 grain" />

      <div className="relative mx-auto max-w-[1400px] px-4 pb-20 pt-4 sm:px-6">
        <SiteHeader auctionCount={auctionCount} />

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <MetaChip tone="accent">
            <span className="h-1.5 w-1.5 rounded-full bg-[#f6cc1b] shadow-[0_0_8px_rgba(246,204,27,.8)]" />
            Auction room · {auctionDate}
          </MetaChip>
          <MetaChip>💰 ₹130 Cr purse</MetaChip>
          <MetaChip>👥 25-player squad · ✈ 8 overseas</MetaChip>
          <MetaChip>
            🔨 {AUCTION_DATA.meta.totalLots} lots · {AUCTION_DATA.meta.totalSets} sets
          </MetaChip>
        </div>

        {ready && saved && savedTeam && (
          <section className="anim-up mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-emerald-300/30 bg-emerald-300/[0.07] p-3 sm:p-4">
            <TeamLogo team={savedTeam} size={42} />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300" style={{ fontFamily: "var(--font-cond)" }}>
                {saved.phase === "complete" ? "Auction complete" : "Auction in progress"}
              </div>
              <div className="truncate text-sm text-white/80">
                {savedTeam.name} · {gameProgress(saved)}
              </div>
            </div>
            <Link
              href={`/auction/${saved.userTeam}`}
              className="rounded-lg px-4 py-2.5 text-sm font-bold uppercase tracking-widest"
              style={{ fontFamily: "var(--font-cond)", background: "#8fd694", color: "#082012" }}>
              {saved.phase === "complete" ? "View results →" : "Resume →"}
            </Link>
            <button
              type="button"
              onClick={discard}
              className="rounded-lg border border-white/15 px-3 py-2.5 text-xs font-bold uppercase tracking-widest text-white/50 hover:bg-white/5"
              style={{ fontFamily: "var(--font-cond)" }}>
              Discard
            </button>
          </section>
        )}

        <div className="mt-10 flex flex-wrap items-end justify-between gap-2">
          <h1 className="text-lg font-bold uppercase tracking-[0.28em] text-white/90 sm:text-xl" style={{ fontFamily: "var(--font-display)" }}>
            Choose your franchise
          </h1>
          <span className="text-[11px] uppercase tracking-widest text-white/35" style={{ fontFamily: "var(--font-cond)" }}>
            Purse after retentions · squad counts include injured contracts
          </span>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {teams.map((team, i) => {
            const seed = seedById.get(team.id);
            const purse = seed?.purse ?? Math.round((team.purse - team.payroll) * 100);
            const squad = seed?.squadSize ?? team.rosterSize;
            const overseas = seed?.overseas ?? team.overseasCount;
            const slots = 25 - squad;
            const inProgress = saved?.userTeam === team.id;
            return (
              <Link
                key={team.id}
                href={`/auction/${team.id}`}
                className="anim-up group relative flex flex-col overflow-hidden rounded-xl border border-white/10 transition-transform hover:-translate-y-0.5"
                style={{
                  animationDelay: `${i * 0.04}s`,
                  boxShadow: `0 18px 42px -30px ${team.c1}`,
                  background: "linear-gradient(180deg, rgba(255,255,255,.05), rgba(255,255,255,.015))",
                }}>
                <div
                  className="relative flex items-center gap-2.5 px-3 py-3"
                  style={{ background: `linear-gradient(100deg, ${team.c1}, ${team.c2})`, color: team.ink }}>
                  <TeamLogo team={team} size={42} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-bold uppercase leading-tight tracking-wide" style={{ fontFamily: "var(--font-display)" }}>
                      {team.name}
                    </div>
                    <div className="text-[10px] uppercase tracking-widest opacity-75" style={{ fontFamily: "var(--font-cond)" }}>
                      {team.city}
                    </div>
                  </div>
                  {inProgress && (
                    <span className="chip" style={{ background: "rgba(0,0,0,.35)", color: "#eaffef", borderColor: "transparent" }}>
                      LIVE
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-2 p-3">
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/35" style={{ fontFamily: "var(--font-cond)" }}>
                        Purse left
                      </div>
                      <div className="text-xl font-bold leading-none text-emerald-300" style={{ fontFamily: "var(--font-cond)" }}>
                        {fmtLakhs(purse)}
                      </div>
                    </div>
                    <span className="chip text-[10px]">{slots} slots</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <span className="chip text-[10px]">{squad}/25 squad</span>
                    <span className="chip text-[10px]" style={{ color: overseas >= 8 ? "#9cc3ff" : undefined }}>
                      ✈ {overseas}/8
                    </span>
                  </div>
                  <div
                    className="mt-auto flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.18em]"
                    style={{ fontFamily: "var(--font-cond)", color: "#ffc75a" }}>
                    <span>{inProgress ? "Resume auction" : "Enter auction room"}</span>
                    <span aria-hidden>→</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        <section className="mt-7 grid gap-3 lg:grid-cols-2">
          <div className="plate p-4">
            <div className="plate-head text-sm text-white/80">How the room works</div>
            <ul className="mt-2 space-y-1.5 text-sm text-white/55">
              <li>• Every lot starts at its official base price. Bid in ₹5 L / ₹10 L / ₹20 L steps.</li>
              <li>• CPU teams set a hidden maximum before each lot and bid one step at a time.</li>
              <li>• A team cannot bid against itself, and must keep ₹30 L for every slot needed to reach 18.</li>
              <li>• Squads cap at 25; overseas players cap at 8 per squad and ₹18 Cr on pay.</li>
              <li>• Lot 87 ends the main round. The accelerated round adds Fast and Full modes.</li>
            </ul>
          </div>
          <div className="plate p-4">
            <div className="plate-head text-sm text-white/80">Saved locally</div>
            <p className="mt-2 text-sm text-white/55">
              The auction is a browser-side game — no server writes and no account needed. A refresh resumes the
              current lot, purse board and squad. Use <b className="text-white/80">Restart</b> inside the room to begin
              again with the same franchise.
            </p>
            <p className="mt-2 text-[11px] text-white/30">
              Unofficial fan project. CPU bids are game play, not predictions of the real 2027 auction.
            </p>
          </div>
        </section>

        <div className="mt-3">
          <AboutDataPanel />
        </div>
      </div>
    </main>
  );
}
