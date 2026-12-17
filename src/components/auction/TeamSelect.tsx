"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Team } from "@/data/teams";
import { TEAM_CARD, CARD_WAVE_PATH } from "@/data/teamCard";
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
            Auction replay room · {auctionDate}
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
            Retention-deadline purse · pre-auction squad counts include injured contracts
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
            const theme = TEAM_CARD[team.id];
            const bar = theme?.bar ?? team.c1;
            const ink = theme?.ink ?? "#ffffff";
            return (
              <Link
                key={team.id}
                href={`/auction/${team.id}`}
                className="anim-up group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 transition-transform hover:-translate-y-1"
                style={{
                  animationDelay: `${i * 0.04}s`,
                  boxShadow: `0 20px 50px -30px ${bar}`,
                }}>
                {/* official iplt20-style card art: bg + centered logo + wave */}
                <div
                  className="relative aspect-[181/120] w-full overflow-hidden lg:aspect-[332/152]"
                  style={{ backgroundColor: `color-mix(in srgb, ${bar} 70%, transparent)` }}>
                  <img
                    src={`/api/team-card?team=${team.id}&kind=bg`}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 hidden h-full w-full object-cover lg:block"
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                  <img
                    src={`/api/team-card?team=${team.id}&kind=bgm`}
                    alt=""
                    loading="lazy"
                    className="absolute inset-0 block h-full w-full object-cover lg:hidden"
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                  <img
                    src={`/api/team-card?team=${team.id}&kind=logo`}
                    alt=""
                    width={240}
                    height={240}
                    loading="lazy"
                    className="absolute inset-0 m-auto h-24 w-24 object-contain lg:h-28 lg:w-28"
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                  {inProgress && (
                    <span
                      className="chip absolute left-2 top-2 z-10"
                      style={{ background: "rgba(0,0,0,.55)", color: "#8fd694", borderColor: "rgba(143,214,148,.45)" }}>
                      ● LIVE
                    </span>
                  )}
                  <svg
                    className="absolute bottom-0 left-0 w-full translate-y-px"
                    viewBox="0 0 332 30"
                    preserveAspectRatio="none"
                    aria-hidden="true">
                    <path d={CARD_WAVE_PATH} fill={bar} />
                  </svg>
                </div>
                {/* name bar */}
                <div
                  className="flex items-center justify-center px-3 pb-3 pt-1 text-center"
                  style={{ backgroundColor: bar, color: ink }}>
                  <span
                    className="text-[13px] font-bold uppercase tracking-wide lg:text-[15px]"
                    style={{ fontFamily: "var(--font-display)" }}>
                    {team.name}
                  </span>
                </div>
                <div className="flex flex-1 flex-col gap-2 bg-[#0a0c17] p-3">
                  <div className="flex items-center justify-between">
                    <span
                      className="text-[10px] uppercase tracking-[0.2em] text-white/45"
                      style={{ fontFamily: "var(--font-cond)" }}>
                      {team.city}
                    </span>
                    {team.titles > 0 && (
                      <span
                        className="chip"
                        style={{ background: "rgba(0,0,0,.35)", color: team.ink, borderColor: "transparent" }}>
                        ★ {team.titles}
                      </span>
                    )}
                  </div>
                  <div className="space-y-1 text-xs text-white/75">
                    <div className="flex justify-between gap-2">
                      <span className="shrink-0 text-white/50">Captain</span>
                      <span className="truncate font-semibold">{team.captain ?? "TBA"}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="shrink-0 text-white/50">Squad</span>
                      <span>{squad}/25 · {overseas}/8 OV</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="shrink-0 text-white/50">Purse left</span>
                      <span className="font-semibold text-emerald-300">{fmtLakhs(Math.max(0, purse))}</span>
                    </div>
                  </div>
                  <div className="mt-auto flex items-end justify-between gap-2 pt-1">
                    <span className="chip text-[10px]">{slots} slots left</span>
                    <span
                      className="text-[10px] font-bold uppercase tracking-[0.18em]"
                      style={{ fontFamily: "var(--font-cond)", color: "#ffc75a" }}>
                      {inProgress ? "Resume →" : "Enter auction →"}
                    </span>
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
              <li>• Starts from each franchise&apos;s retention-deadline purse and squad; the 215 lots are the players left unsold at the real 16 Dec 2026 auction.</li>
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
