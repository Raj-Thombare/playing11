"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import type { Player, Role, Team } from "@/data/teams";
import { readAuction, writeAuction } from "@/lib/auction";
import { computeAuctionBadges } from "@/lib/auctionGame/badges";
import type { AuctionCardData } from "@/lib/auctionGame/card";
import {
  fmtLakhs,
  modelValue,
  salesForTeam,
  starredUnsoldLots,
  teamSummary,
  unsoldLots,
} from "@/lib/auctionGame/engine";
import { retainedSquad } from "@/lib/auctionGame/seed";
import type { AuctionLot, AuctionState } from "@/lib/auctionGame/types";
import { MAX_OVERSEAS, MAX_SQUAD } from "@/lib/auctionGame/types";
import { RoleBadge } from "../Badges";
import { CountryFlag } from "../CountryFlag";
import { TeamLogo } from "../TeamLogo";
import { AboutDataPanel } from "./AboutDataPanel";
import { AuctionShareCard } from "./AuctionShareCard";

const ROLE_ORDER: Record<Role, number> = { BAT: 0, WK: 1, AR: 2, PACE: 3, SPIN: 4 };

interface SquadRow {
  key: string;
  name: string;
  role: Role;
  country: string;
  overseas: boolean;
  price: number;
  source: "Retained" | "Auction";
}

function statCard(label: string, value: string, note: string, tone: string) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/25 p-3">
      <div
        className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/40"
        style={{ fontFamily: "var(--font-cond)" }}>
        {label}
      </div>
      <div className="mt-1 text-xl font-bold leading-none sm:text-2xl" style={{ fontFamily: "var(--font-cond)", color: tone }}>
        {value}
      </div>
      <div className="mt-1 text-[10px] uppercase tracking-widest text-white/35" style={{ fontFamily: "var(--font-cond)" }}>
        {note}
      </div>
    </div>
  );
}

export function AuctionResults({
  game,
  team,
  lots,
  players,
  auctionDate,
  onRestart,
}: {
  game: AuctionState;
  team: Team;
  lots: AuctionLot[];
  players: Player[];
  auctionDate: string;
  onRestart: () => void;
}) {
  const router = useRouter();
  const [imported, setImported] = useState<number | null>(null);

  const summary = teamSummary(game, team.id);
  const buys = useMemo(() => salesForTeam(game, lots, team.id), [game, lots, team.id]);
  const topBuys = useMemo(
    () => [...buys].sort((a, b) => b.sale.price - a.sale.price).slice(0, 6),
    [buys]
  );
  const retained = useMemo(() => retainedSquad(players, team.id), [players, team.id]);
  const badges = useMemo(() => computeAuctionBadges(game, lots, team.id), [game, lots, team.id]);
  const earnedBadges = useMemo(() => badges.filter((badge) => badge.earned), [badges]);
  const wantedUnsold = useMemo(() => starredUnsoldLots(game, lots), [game, lots]);
  const allUnsold = useMemo(() => unsoldLots(game, lots), [game, lots]);

  const squadRows = useMemo(() => {
    const rows: SquadRow[] = [
      ...retained.map((p) => ({
        key: `retained-${p.id}`,
        name: p.name,
        role: p.role,
        country: p.country,
        overseas: p.overseas,
        price: Math.round(p.price * 100),
        source: "Retained" as const,
      })),
      ...buys.map(({ lot, sale }) => ({
        key: `auction-${lot.lot}`,
        name: lot.name,
        role: lot.role,
        country: lot.country,
        overseas: lot.overseas,
        price: sale.charge,
        source: "Auction" as const,
      })),
    ];
    return rows.sort(
      (a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name)
    );
  }, [buys, retained]);

  const cardData: AuctionCardData = useMemo(
    () => ({
      teamName: team.name,
      teamShort: team.short,
      city: team.city,
      c1: team.c1,
      c2: team.c2,
      ink: team.ink,
      purse: summary.purse,
      spent: summary.spent,
      squadSize: summary.squadSize,
      overseas: summary.overseas,
      buyCount: buys.length,
      buys: [...buys]
        .sort((a, b) => b.sale.price - a.sale.price)
        .slice(0, 5)
        .map(({ lot, sale }) => ({
          name: lot.name,
          role: lot.role,
          price: sale.price,
          overseas: lot.overseas,
        })),
      badges: earnedBadges.map((badge) => badge.name),
      auctionDate,
    }),
    [auctionDate, buys, earnedBadges, summary.overseas, summary.purse, summary.spent, summary.squadSize, team]
  );

  const buildXI = useCallback(() => {
    const picks = readAuction();
    let count = 0;
    for (const { lot, sale } of buys) {
      if (!lot.playerId) continue;
      picks[lot.playerId] = { team: team.id, price: sale.charge / 100 };
      count += 1;
    }
    writeAuction(picks);
    setImported(count);
    router.push(`/team/${team.id}`);
  }, [buys, router, team.id]);

  return (
    <div className="anim-up mt-4 space-y-4">
      <section
        className="relative overflow-hidden rounded-2xl border border-white/10 p-5 sm:p-7"
        style={{ background: `linear-gradient(115deg, ${team.c1}, ${team.c2} 58%, #0b0e16)` }}>
        <div
          className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full opacity-25"
          style={{ background: team.ink, filter: "blur(60px)" }}
          aria-hidden
        />
        <div className="relative flex flex-wrap items-center gap-4">
          <TeamLogo team={team} size={64} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip" style={{ background: "rgba(0,0,0,.3)", color: team.ink, borderColor: "transparent" }}>
                🏆 Auction complete
              </span>
              <span className="chip" style={{ background: "rgba(0,0,0,.25)", color: "#eaffef", borderColor: "transparent" }}>
                {earnedBadges.length}/5 badges
              </span>
            </div>
            <h2
              className="mt-2 text-3xl font-extrabold uppercase leading-none tracking-wide sm:text-5xl"
              style={{ fontFamily: "var(--font-display)", color: team.ink }}>
              {team.name}
            </h2>
            <p className="mt-1 text-[11px] uppercase tracking-[0.18em]" style={{ fontFamily: "var(--font-cond)", color: team.ink }}>
              {team.city} · {auctionDate} · {buys.length} auction buy{buys.length === 1 ? "" : "s"} · {retained.length} retained
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={buildXI}
              className="rounded-lg px-4 py-2.5 text-xs font-bold uppercase tracking-widest shadow-lg"
              style={{ fontFamily: "var(--font-cond)", background: "#f6cc1b", color: "#0b2a55" }}>
              Build Playing XI →
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="rounded-lg border border-white/25 bg-black/20 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white/80 hover:bg-black/30"
              style={{ fontFamily: "var(--font-cond)" }}>
              Restart
            </button>
          </div>
        </div>

        <div className="relative mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {statCard("Purse left", fmtLakhs(summary.purse), `of ${fmtLakhs(game.teams[team.id].initialPurse)} start`, "#8fd694")}
          {statCard("Spent", fmtLakhs(summary.spent), "this auction", "#ffc75a")}
          {statCard("Final squad", `${summary.squadSize}/${MAX_SQUAD}`, `${summary.slotsLeft} slots left`, "#e9edf5")}
          {statCard("Overseas", `${summary.overseas}/${MAX_OVERSEAS}`, "whole squad", "#9cc3ff")}
        </div>

        <p className="relative mt-3 text-[11px] leading-relaxed text-white/55">
          {imported !== null
            ? `Imported ${imported} auction buy${imported === 1 ? "" : "s"} into the saved picks.`
            : buys.length > 0
              ? "Build Playing XI adds your auction buys to this franchise's existing picker. Imported prices use the purse charge, so an overseas buy is capped at ₹18 Cr."
              : "No auction buys this time — Build Playing XI opens the picker with the retained squad."}
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="plate p-4" aria-label="Badges earned">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="plate-head text-sm text-white/80">Badges</div>
              <p className="mt-0.5 text-[10px] text-white/35">
                Every badge shows its exact code criterion and live final-squad progress.
              </p>
            </div>
            <span className="chip" style={{ color: "#ffc75a" }}>
              {earnedBadges.length}/5 earned
            </span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {badges.map((badge) => (
              <div
                key={badge.id}
                className="rounded-xl border p-3"
                style={{
                  borderColor: badge.earned ? "rgba(246,204,27,.45)" : "rgba(255,255,255,.09)",
                  background: badge.earned ? "rgba(246,204,27,.085)" : "rgba(255,255,255,.025)",
                  opacity: badge.earned ? 1 : 0.72,
                }}>
                <div className="flex items-center gap-2">
                  <span className="text-lg" aria-hidden>
                    {badge.emoji}
                  </span>
                  <span
                    className="min-w-0 flex-1 text-xs font-bold uppercase leading-tight tracking-wide"
                    style={{ fontFamily: "var(--font-cond)", color: badge.earned ? "#ffe08a" : "rgba(255,255,255,.7)" }}>
                    {badge.name}
                  </span>
                  <span className="chip text-[9px]" style={{ color: badge.earned ? "#8fd694" : "rgba(255,255,255,.35)" }}>
                    {badge.earned ? "Earned" : "Locked"}
                  </span>
                </div>
                <p className="mt-1.5 text-[10px] leading-snug text-white/50">{badge.criteria}</p>
                <p className="mt-1 text-[10px] font-semibold leading-snug text-white/35" style={{ fontFamily: "var(--font-cond)" }}>
                  {badge.progress}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="plate p-4" aria-label="Top buys">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="plate-head text-sm text-white/80">Top buys</div>
              <p className="mt-0.5 text-[10px] text-white/35">Biggest winning bids of your auction.</p>
            </div>
            <span className="chip" style={{ color: "#8fd694" }}>
              {buys.length} total
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            {topBuys.map(({ lot, sale }, i) => {
              const bargain = sale.price <= Math.round(modelValue(lot) * 0.6);
              return (
                <div key={lot.lot} className="flex items-center gap-2 rounded-lg bg-white/[0.035] px-2.5 py-2">
                  <span
                    className="w-6 shrink-0 text-center text-sm font-bold text-white/25"
                    style={{ fontFamily: "var(--font-display)" }}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-white/90" style={{ fontFamily: "var(--font-cond)" }}>
                      <CountryFlag country={lot.country} size={12} />
                      <span className="truncate">{lot.name}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1">
                      <RoleBadge role={lot.role} compact />
                      <span className="text-[9px] uppercase tracking-wider text-white/30">set {lot.set}</span>
                      {bargain && (
                        <span className="chip text-[9px]" style={{ color: "#8fd694", borderColor: "rgba(143,214,148,.35)" }}>
                          bargain
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-bold text-amber-200/90" style={{ fontFamily: "var(--font-cond)" }}>
                      {fmtLakhs(sale.price)}
                    </div>
                    {sale.charge < sale.price && (
                      <div className="text-[9px] text-sky-300" title="Overseas purse charge is capped at ₹18 Cr">
                        {fmtLakhs(sale.charge)} charged
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {topBuys.length === 0 && (
              <p className="rounded-lg border border-dashed border-white/10 px-3 py-5 text-center text-xs text-white/35">
                No auction buys — this is the retained squad.
              </p>
            )}
          </div>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section className="plate p-4" aria-label="Final squad">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="plate-head text-sm text-white/80">Final squad</div>
              <p className="mt-0.5 text-[10px] text-white/35">
                Retained contracts plus auction buys · sorted by role.
              </p>
            </div>
            <span className="chip" style={{ color: "#e9edf5" }}>
              {squadRows.length}/{MAX_SQUAD} players
            </span>
          </div>
          <div className="mt-3 grid gap-1 sm:grid-cols-2">
            {squadRows.map((row) => (
              <div key={row.key} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2.5 py-1.5">
                <span className="min-w-0 flex-1 truncate text-xs text-white/80" style={{ fontFamily: "var(--font-cond)" }}>
                  {row.name} <CountryFlag country={row.country} size={11} />
                </span>
                <RoleBadge role={row.role} compact />
                <span
                  className="shrink-0 text-[9px] uppercase tracking-wider"
                  style={{
                    fontFamily: "var(--font-cond)",
                    color: row.source === "Auction" ? "#b9aeff" : "rgba(255,255,255,.3)",
                  }}>
                  {row.source}
                </span>
                <span className="w-14 shrink-0 text-right text-[10px] font-bold text-white/55" style={{ fontFamily: "var(--font-cond)" }}>
                  {row.price > 0 ? fmtLakhs(row.price) : "—"}
                </span>
              </div>
            ))}
            {squadRows.length === 0 && (
              <p className="rounded-lg border border-dashed border-white/10 px-3 py-5 text-center text-xs text-white/35">
                No players in the squad.
              </p>
            )}
          </div>
        </section>

        <section className="plate p-4" aria-label="Wanted players who went unsold">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="plate-head text-sm text-white/80">Wanted, went unsold</div>
              <p className="mt-0.5 text-[10px] text-white/35">
                Players you starred who were never sold — the ones to remember for next time.
              </p>
            </div>
            <span className="chip" style={{ color: wantedUnsold.length ? "#ffc75a" : "rgba(255,255,255,.35)" }}>
              ★ {wantedUnsold.length}
            </span>
          </div>
          <div className="mt-3 space-y-1.5">
            {wantedUnsold.map((lot) => (
              <div key={lot.lot} className="flex items-center gap-2 rounded-lg bg-white/[0.035] px-2.5 py-2">
                <span className="w-7 shrink-0 text-center text-[10px] font-bold text-white/25" style={{ fontFamily: "var(--font-cond)" }}>
                  #{lot.lot}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-white/85" style={{ fontFamily: "var(--font-cond)" }}>
                    {lot.name} <CountryFlag country={lot.country} size={11} />
                  </div>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <RoleBadge role={lot.role} compact />
                    <span className="text-[9px] uppercase tracking-wider text-white/30">set {lot.set}</span>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-[10px] font-bold text-amber-200/75" style={{ fontFamily: "var(--font-cond)" }}>
                    {fmtLakhs(lot.basePrice)}
                  </div>
                  <div className="text-[9px] text-white/25">rating {lot.rating}</div>
                </div>
              </div>
            ))}
            {wantedUnsold.length === 0 && (
              <p className="rounded-lg border border-dashed border-white/10 px-3 py-5 text-center text-xs text-white/35">
                {allUnsold.length > 0
                  ? `None of your starred players went unsold. ${allUnsold.length} other player${allUnsold.length === 1 ? "" : "s"} did.`
                  : "No players went unsold in this auction."}
              </p>
            )}
          </div>
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <AuctionShareCard data={cardData} fileName={`${team.short}-ipl-2027-auction.png`} />
        <div className="space-y-3">
          <AboutDataPanel defaultOpen />
          <div className="plate p-4">
            <div className="plate-head text-sm text-white/70">What happens next</div>
            <p className="mt-2 text-sm leading-relaxed text-white/55">
              <b className="text-white/80">Build Playing XI</b> copies every auction buy into the established
              auction-pick store for {team.short}. The XI builder already includes retained players, so you can go
              straight to the 11 slots, auto-pick around your captain, and share the final XI.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={buildXI}
                className="rounded-lg px-4 py-2.5 text-xs font-bold uppercase tracking-widest"
                style={{ fontFamily: "var(--font-cond)", background: "#8fd694", color: "#082012" }}>
                Build Playing XI →
              </button>
              <Link
                href="/auction"
                className="rounded-lg border border-white/15 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white/60 hover:bg-white/5"
                style={{ fontFamily: "var(--font-cond)" }}>
                Change franchise
              </Link>
              <Link
                href="/"
                className="rounded-lg border border-white/10 px-4 py-2.5 text-xs font-bold uppercase tracking-widest text-white/40 hover:bg-white/5"
                style={{ fontFamily: "var(--font-cond)" }}>
                All teams
              </Link>
            </div>
          </div>
          <p className="px-1 text-[10px] leading-relaxed text-white/30">
            Unofficial fan game — CPU bids and ratings are gameplay, not predictions of the real IPL 2027 auction.
            All money in the game is integer lakhs; results and the share card are generated in this browser.
          </p>
        </div>
      </div>
    </div>
  );
}
