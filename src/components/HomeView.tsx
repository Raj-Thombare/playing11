"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Player, Team, Trade } from "@/data/teams";
import { TEAM_CARD, CARD_WAVE_PATH } from "@/data/teamCard";
import { ROLE_LABEL, fmtPrice } from "@/lib/xi";
import { MetaChip } from "./MetaChip";
import { PlayerPhoto } from "./PlayerPhoto";
import { SiteHeader } from "./SiteHeader";
import { TeamLogo } from "./TeamLogo";

/* Client shell for the home page — the server page (src/app/page.tsx) reads
   teams, players, trades and season context from Neon and passes them down.
   Only browser state (saved-XI badges) lives here. */

interface SeasonContext {
  [key: string]: string;
}

function ArrowRight({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox='0 0 16 16'
      fill='none'
      stroke='currentColor'
      strokeWidth='1.6'
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'>
      <path d='M2.5 8h10.5M9 3.5 13.5 8 9 12.5' />
    </svg>
  );
}

function SavedBadge({ teamId }: { teamId: string }) {
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`iplxi:sel:${teamId}`);
      const arr = raw ? JSON.parse(raw) : null;
      // slots are sparse (length 11 with nulls) — count only real picks
      setSaved(Array.isArray(arr) && arr.filter(Boolean).length === 11);
    } catch {}
  }, [teamId]);
  return saved ? (
    <span className="chip" style={{ color: "#8fd694", borderColor: "rgba(143,214,148,.4)" }}>XI SET ✓</span>
  ) : (
    <span className="chip" style={{ color: "rgba(255,255,255,.55)" }}>BUILD XI →</span>
  );
}

export function HomeView({
  teams,
  players,
  trades,
  seasonContext,
}: {
  teams: Team[];
  players: Player[];
  trades: Trade[];
  seasonContext: SeasonContext;
}) {
  const auctionCount = players.filter((p) => p.onAuctionList).length;
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const playerByName = new Map(players.map((p) => [p.name, p]));
  const confirmedTrades = [...trades]
    .filter((t) => t.date >= "2026-06-01")
    .sort((a, b) => b.date.localeCompare(a.date));
  const tickerMoves = trades.flatMap((t) =>
    t.moves.map((m) => ({ ...m, date: t.date, trade: t.title })),
  );
  const moveCount = confirmedTrades.reduce((n, t) => n + t.moves.length, 0);
  // Players whose 2026 season was interrupted but who are still contracted.
  // (The DB status field tracks the 2027 contract, not the medical room.)
  const injuredPlayers = players.filter(
    (p) =>
      !p.retired &&
      p.status !== "released" &&
      !!p.note &&
      /injur|missed ipl|fitness|strain|ruled out/i.test(p.note),
  );
  const injuredTeams = [...injuredPlayers.reduce((map, p) => {
    if (!p.team) return map;
    map.set(p.team, (map.get(p.team) ?? 0) + 1);
    return map;
  }, new Map<string, number>())]
    .sort((a, b) => b[1] - a[1])
    .flatMap(([id, count]) => {
      const team = teamById.get(id as Team["id"]);
      return team ? [{ team, count }] : [];
    });
  const purseLeaders = [...teams]
    .map((team) => ({
      team,
      purse: Math.max(0, 130 - team.payroll),
    }))
    .sort((a, b) => b.purse - a.purse)
    .slice(0, 3);
  const maxPurse = purseLeaders[0]?.purse ?? 1;

  const retentionStories: {
    name: string;
    team?: Team["id"];
    from?: Team["id"];
    to?: Team["id"];
    tag: string;
    tagColor: string;
    note: string;
  }[] = [
    {
      name: "Marco Jansen",
      team: "PBKS",
      tag: "Retired",
      tagColor: "#ff8a8a",
      note: "30 Nov · ₹7 Cr refund pending",
    },
    {
      name: "Ajinkya Rahane",
      team: "KKR",
      tag: "Retired",
      tagColor: "#ff8a8a",
      note: "July 2026 · captaincy open",
    },
    {
      name: "Hardik Pandya",
      from: "MI",
      to: "PBKS",
      tag: "Captaincy",
      tagColor: "#ffc75a",
      note: "MI skipper leaves for Punjab",
    },
    {
      name: "Rishabh Pant",
      from: "LSG",
      to: "DC",
      tag: "Homecoming",
      tagColor: "#b9aeff",
      note: "Returns home; LSG captain TBD",
    },
  ];

  const keyDates = [
    {
      label: "Retention",
      value: seasonContext.retentionDeadline,
      live: false,
    },
    {
      label: "Registration",
      value: seasonContext.registrationClose,
      live: false,
    },
    {
      label: "Pruned list",
      value: seasonContext.prunedList,
      live: false,
    },
    {
      label: "Auction",
      value: `${seasonContext.auctionDate} · ${seasonContext.auctionVenue} · complete`,
      live: false,
    },
  ];

  return (
    <main className='relative'>
      <div className='pointer-events-none absolute inset-x-0 top-0 h-[1100px] stadium-rings' />
      <div className='pointer-events-none absolute inset-0 vignette' />
      <div className='pointer-events-none absolute inset-0 grain' />

      <div className='relative mx-auto max-w-[1400px] px-4 pb-20 pt-4 sm:px-6'>
        <SiteHeader auctionCount={auctionCount} />

        {/* season meta */}
        <div className='mt-5 flex flex-wrap items-center gap-2.5'>
          <MetaChip>2027 season</MetaChip>
          <MetaChip>
            Retention deadline {seasonContext.retentionDeadline}
          </MetaChip>
          <MetaChip tone='accent'>
            <span className='h-1.5 w-1.5 rounded-full bg-[#8fd694] shadow-[0_0_8px_rgba(143,214,148,.8)]' />
            Auction complete · {seasonContext.auctionVenue} ·{" "}
            {seasonContext.auctionDate}
          </MetaChip>
        </div>

        {/* trade feed ticker */}
        <div className='mt-6 overflow-hidden rounded-2xl border border-white/10 bg-[#0a0b10]/85'>
          <div className='flex flex-col sm:flex-row sm:items-stretch'>
            <span
              className='z-10 flex shrink-0 items-center justify-center gap-2 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.22em] sm:justify-start sm:py-0 sm:text-[11px]'
              style={{
                background: "linear-gradient(100deg, #8b3dff 0%, #6d28d9 100%)",
                color: "#fff",
                fontFamily: "var(--font-cond)",
                boxShadow: "0 0 26px -8px rgba(123,47,247,.9)",
              }}>
              <span className='h-1.5 w-1.5 rounded-full bg-white/90 shadow-[0_0_8px_rgba(255,255,255,.8)]' />
              Trade desk
            </span>
            <div className='relative min-w-0 flex-1 overflow-hidden'>
              <div
                className='ticker-track flex w-max items-center gap-2.5 py-2 pr-2.5'
                style={{ animationDuration: "90s" }}>
                {[0, 1].map((copy) => (
                  <span key={copy} className='flex items-center gap-2.5'>
                    {tickerMoves.map((m, idx) => {
                      const from = teamById.get(m.from);
                      const to = teamById.get(m.to);
                      const player = playerByName.get(m.name);
                      const photoTeam =
                        to ?? (player?.team ? teamById.get(player.team) : undefined);
                      return (
                        <span
                          key={`${copy}-${m.date}-${m.name}-${idx}`}
                          title={`${m.name}: ${from?.name ?? m.from} → ${to?.name ?? m.to} · ${m.trade}`}
                          className='inline-flex shrink-0 items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.035] py-1 pl-1 pr-2.5'>
                          {player && photoTeam ? (
                            <PlayerPhoto
                              player={player}
                              c1={photoTeam.c1}
                              c2={photoTeam.c2}
                              ink={photoTeam.ink}
                              size={24}
                              ring={false}
                            />
                          ) : (
                            <span className='inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-[9px] font-bold text-white/60'>
                              {m.name.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          <span className='text-[11px] font-semibold leading-none text-white/85'>
                            {m.name}
                          </span>
                          {from && to && (
                            <span className='inline-flex items-center gap-1'>
                              <TeamLogo team={from} size={18} bare />
                              <ArrowRight className='h-2.5 w-2.5 text-white/25' />
                              <TeamLogo team={to} size={18} bare />
                            </span>
                          )}
                          <span className='text-[10px] font-semibold leading-none text-emerald-300'>
                            {fmtPrice(m.fee)}
                          </span>
                        </span>
                      );
                    })}
                  </span>
                ))}
              </div>
              <div className='pointer-events-none absolute inset-y-0 left-0 w-5 bg-gradient-to-r from-[#0a0b10] to-transparent sm:w-8' />
              <div className='pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#0a0b10] to-transparent' />
            </div>
          </div>
        </div>

        {/* season mode banner */}
        <Link
          href='/season'
          className='group relative mt-6 flex flex-col gap-5 overflow-hidden rounded-2xl border border-[#f6cc1b]/25 p-5 transition-colors hover:border-[#f6cc1b]/50 sm:p-6 lg:flex-row lg:items-center lg:justify-between'
          style={{
            background:
              "radial-gradient(560px 240px at 0% 0%, rgba(246,204,27,.15), transparent 70%), linear-gradient(130deg, #111729 0%, #080c18 100%)",
            boxShadow: "0 30px 70px -50px rgba(0,0,0,.95), inset 0 1px 0 rgba(255,255,255,.05)",
          }}>
          <div className='min-w-0'>
            <div className='flex flex-wrap items-center gap-2'>
              <span
                className='rounded-full border border-[#8fd694]/35 bg-[#8fd694]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#a9e6ad]'
                style={{ fontFamily: "var(--font-cond)" }}>
                New · Manager mode
              </span>
              <span
                className='text-[10px] font-bold uppercase tracking-[0.3em] text-[#ffe28a]'
                style={{ fontFamily: "var(--font-cond)" }}>
                IPL 2027 Season
              </span>
            </div>
            <h2
              className='mt-2 text-2xl font-bold uppercase leading-none tracking-wide text-[#fff8e3] sm:text-3xl'
              style={{
                fontFamily: "var(--font-display)",
                textShadow: "0 10px 36px rgba(246,204,27,.18)",
              }}>
              Take charge of your franchise
            </h2>
            <p className='mt-2 max-w-[640px] text-sm leading-relaxed text-white/60'>
              Pick one of the ten final squads, set your XI and Impact Player,
              call the toss and play all 14 league matches plus the
              playoffs — ball by ball or fast-sim. Injuries, live table,
              leaderboards and season awards included.
            </p>
          </div>

          <div className='flex shrink-0 flex-wrap items-center gap-3 lg:flex-col lg:items-end'>
            <span
              className='inline-flex items-center gap-2 rounded-xl bg-gradient-to-b from-[#ffe268] to-[#f6cc1b] px-5 py-3 text-sm font-bold uppercase tracking-[0.08em] text-[#171204] shadow-[0_14px_34px_-16px_rgba(246,204,27,.85)] transition-transform group-hover:-translate-y-0.5'
              style={{ fontFamily: "var(--font-cond)" }}>
              Play season mode
              <ArrowRight className='h-4 w-4' />
            </span>
            <span
              className='text-[11px] uppercase tracking-[0.14em] text-white/40'
              style={{ fontFamily: "var(--font-cond)" }}>
              14 matches · 70 fixtures · 4 playoffs
            </span>
          </div>
        </Link>

        {/* team grid */}
        <h1
          id='franchises'
          className='mt-10 scroll-mt-6 text-lg font-bold uppercase tracking-[0.28em] text-white/90 sm:text-xl'
          style={{ fontFamily: "var(--font-display)" }}>
          Choose your franchise
        </h1>
        <div className='mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'>
          {teams.map((team, i) => {
            const squad = players.filter(
              (p) =>
                p.team === team.id && !p.retired && p.status !== "released",
            );
            const injured = squad.filter((p) => p.status === "injured").length;
            const ov = squad.filter((p) => p.overseas).length;
            const theme = TEAM_CARD[team.id];
            const bar = theme?.bar ?? team.c1;
            const ink = theme?.ink ?? "#ffffff";
            return (
              <Link
                key={team.id}
                href={`/team/${team.id}`}
                className='anim-up group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 transition-transform hover:-translate-y-1'
                style={{
                  animationDelay: `${i * 0.05}s`,
                  boxShadow: `0 20px 50px -30px ${bar}`,
                }}>
                {/* official iplt20-style card art: bg + centered logo + wave */}
                <div
                  className='relative aspect-[181/120] w-full overflow-hidden lg:aspect-[332/152]'
                  style={{
                    backgroundColor: `color-mix(in srgb, ${bar} 70%, transparent)`,
                  }}>
                  <img
                    src={`/api/team-card?team=${team.id}&kind=bg`}
                    alt=''
                    loading='lazy'
                    className='absolute inset-0 hidden h-full w-full object-cover lg:block'
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                  <img
                    src={`/api/team-card?team=${team.id}&kind=bgm`}
                    alt=''
                    loading='lazy'
                    className='absolute inset-0 block h-full w-full object-cover lg:hidden'
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                  <img
                    src={`/api/team-card?team=${team.id}&kind=logo`}
                    alt=''
                    width={240}
                    height={240}
                    loading='lazy'
                    className='absolute inset-0 m-auto h-24 w-24 object-contain lg:h-28 lg:w-28'
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                  <svg
                    className='absolute bottom-0 left-0 w-full translate-y-px'
                    viewBox='0 0 332 30'
                    preserveAspectRatio='none'
                    aria-hidden='true'>
                    <path d={CARD_WAVE_PATH} fill={bar} />
                  </svg>
                </div>
                {/* name bar */}
                <div
                  className='flex items-center justify-center px-3 pb-3 pt-1 text-center'
                  style={{ backgroundColor: bar, color: ink }}>
                  <span
                    className='text-[13px] font-bold uppercase tracking-wide lg:text-[15px]'
                    style={{ fontFamily: "var(--font-display)" }}>
                    {team.name}
                  </span>
                </div>
                <div className='flex flex-1 flex-col gap-2 bg-[#0a0c17] p-3'>
                  <div className='flex items-center justify-between'>
                    <span
                      className='text-[10px] uppercase tracking-[0.2em] text-white/45'
                      style={{ fontFamily: "var(--font-cond)" }}>
                      {team.city}
                    </span>
                    {team.titles > 0 && (
                      <span
                        className='chip'
                        style={{
                          background: "rgba(0,0,0,.35)",
                          color: team.ink,
                          borderColor: "transparent",
                        }}>
                        ★ {team.titles}
                      </span>
                    )}
                  </div>
                  <div className='space-y-1 text-xs text-white/75'>
                    <div className='flex justify-between'>
                      <span className='text-white/50'>Captain</span>
                      <span className='font-semibold'>
                        {team.captain ?? "TBA"}
                      </span>
                    </div>
                    <div className='flex justify-between'>
                      <span className='text-white/50'>Squad</span>
                      <span>
                        {squad.length} · {ov} OV
                      </span>
                    </div>
                    <div className='flex justify-between'>
                      <span className='text-white/50'>Purse left</span>
                      <span>{fmtPrice(Math.max(0, 130 - team.payroll))}</span>
                    </div>
                  </div>
                  <div className='mt-auto flex flex-wrap gap-1'>
                    {injured > 0 && (
                      <span
                        className='chip'
                        style={{
                          color: "#ffb84d",
                          borderColor: "rgba(255,184,77,.35)",
                        }}
                        title='Injured players — contracts held, not released'>
                        🩹 {injured}
                      </span>
                    )}
                    <SavedBadge teamId={team.id} />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {/* latest moves */}
        <div className='mt-12 flex flex-wrap items-end justify-between gap-3'>
          <div>
            <p
              className='text-[10px] font-bold uppercase tracking-[0.4em] text-[#c4a2ff]'
              style={{ fontFamily: "var(--font-cond)" }}>
              Off-season ledger
            </p>
            <h2
              id='trades'
              className='mt-1 scroll-mt-6 text-xl font-bold uppercase tracking-[0.14em] text-white/90 sm:text-2xl'
              style={{ fontFamily: "var(--font-display)" }}>
              Trades, retentions &amp; releases
            </h2>
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <MetaChip>
              <span style={{ color: "#c4a2ff" }}>⇄</span> {moveCount} moves
            </MetaChip>
            <MetaChip>10 squads locked</MetaChip>
          </div>
        </div>

        <div className='mt-6 grid items-start gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]'>
          {/* confirmed trades */}
          <div className='plate p-3 sm:p-4'>
            <div className='flex items-center justify-between gap-2 px-1'>
              <div>
                <div className='plate-head text-sm text-white/80'>
                  Confirmed 2027 trades
                </div>
                <p className='mt-1 hidden text-[10px] uppercase tracking-[0.16em] text-white/30 sm:block'>
                  Every completed deal, player by player
                </p>
              </div>
              <span className='chip text-[10px]'>
                {confirmedTrades.length} deals
              </span>
            </div>

            <div className='mt-3 gap-2.5 xl:columns-2'>
              {confirmedTrades.map((t) => (
                <article
                  key={`${t.date}-${t.title}`}
                  aria-label={t.title}
                  title={t.title}
                  className='mb-2.5 break-inside-avoid overflow-hidden rounded-xl border border-white/[0.07] bg-[#0a0c17]/80'>
                  <div className='flex items-center justify-between gap-2 border-b border-white/[0.05] bg-white/[0.02] px-3 py-2'>
                    <span className='inline-flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-[0.18em] text-white/40'>
                      <span className='h-1.5 w-1.5 rounded-full bg-[#7b2ff7] shadow-[0_0_8px_rgba(123,47,247,.8)]' />
                      {new Date(t.date).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "short",
                      })}
                    </span>
                    <span className='text-[9px] font-bold uppercase tracking-[0.18em] text-[#c4a2ff]'>
                      {t.moves.length === 1
                        ? "Trade"
                        : `${t.moves.length}-player deal`}
                    </span>
                  </div>

                  <div className='divide-y divide-white/[0.04]'>
                    {t.moves.map((m) => {
                      const from = teamById.get(m.from);
                      const to = teamById.get(m.to);
                      const player = playerByName.get(m.name);
                      const photoTeam = to ?? from;
                      return (
                        <div
                          key={m.name}
                          className='flex items-center gap-2.5 px-3 py-2.5'>
                          {player && photoTeam ? (
                            <PlayerPhoto
                              player={player}
                              c1={photoTeam.c1}
                              c2={photoTeam.c2}
                              ink={photoTeam.ink}
                              size={36}
                            />
                          ) : (
                            <span className='inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-bold text-white/55'>
                              {m.name.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          <div className='min-w-0 flex-1'>
                            <div className='flex items-center gap-1.5'>
                              <span className='truncate text-xs font-semibold text-white/90'>
                                {m.name}
                              </span>
                              {player?.overseas && (
                                <span
                                  className='text-[9px] text-[#9cc3ff]'
                                  title='Overseas player'>
                                  ✈
                                </span>
                              )}
                            </div>
                            <div className='mt-0.5 truncate text-[10px] text-white/40'>
                              {player
                                ? `${ROLE_LABEL[player.role]} · ${player.country}`
                                : "Player movement"}
                            </div>
                          </div>
                          {from && to && (
                            <div
                              className='flex shrink-0 items-center gap-1'
                              title={`${from.name} → ${to.name}`}>
                              <TeamLogo team={from} size={22} bare />
                              <ArrowRight className='h-3 w-3 text-white/25' />
                              <TeamLogo team={to} size={22} bare />
                            </div>
                          )}
                          <span
                            className='w-14 shrink-0 text-right text-[11px] font-semibold text-emerald-300'
                            title={m.feeNote}>
                            {fmtPrice(m.fee)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>
          </div>

          {/* retention, purse and dates */}
          <div className='flex flex-col gap-3'>
            <div className='plate p-4'>
              <div className='flex items-start justify-between gap-2'>
                <div>
                  <div className='plate-head text-sm text-white/80'>
                    Retention &amp; release
                  </div>
                  <p className='mt-1 text-[10px] uppercase tracking-[0.16em] text-white/30'>
                    The stories behind the squads
                  </p>
                </div>
                <span className='chip text-[9px]'>17 Nov</span>
              </div>

              <div className='mt-3 space-y-2'>
                {retentionStories.map((s) => {
                  const focusId = s.to ?? s.team ?? s.from;
                  const team = focusId ? teamById.get(focusId) : undefined;
                  const from = s.from ? teamById.get(s.from) : undefined;
                  const to = s.to ? teamById.get(s.to) : undefined;
                  const player = playerByName.get(s.name);
                  return (
                    <div
                      key={s.name}
                      className='flex items-center gap-2.5 rounded-lg border border-white/[0.05] bg-white/[0.02] p-2'>
                      {player && team ? (
                        <PlayerPhoto
                          player={player}
                          c1={team.c1}
                          c2={team.c2}
                          ink={team.ink}
                          size={38}
                        />
                      ) : (
                        <span className='inline-flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-bold text-white/55'>
                          {s.name.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                      <div className='min-w-0 flex-1'>
                        <div className='flex items-center gap-1.5'>
                          <span className='truncate text-xs font-semibold text-white/90'>
                            {s.name}
                          </span>
                          <span
                            className='shrink-0 rounded border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.14em]'
                            style={{
                              color: s.tagColor,
                              borderColor: `${s.tagColor}33`,
                              background: `${s.tagColor}14`,
                            }}>
                            {s.tag}
                          </span>
                        </div>
                        <div className='mt-0.5 truncate text-[10px] text-white/40'>
                          {s.note}
                        </div>
                      </div>
                      <div className='flex shrink-0 items-center gap-1'>
                        {from && <TeamLogo team={from} size={22} bare />}
                        {from && to && (
                          <ArrowRight className='h-2.5 w-2.5 text-white/25' />
                        )}
                        {to && <TeamLogo team={to} size={22} bare />}
                        {!from && !to && team && (
                          <TeamLogo team={team} size={22} bare />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {injuredPlayers.length > 0 && (
                <div className='mt-4 border-t border-white/[0.06] pt-3'>
                  <div className='flex items-center justify-between gap-2'>
                    <span className='text-[9px] font-bold uppercase tracking-[0.18em] text-white/40'>
                      Injured core stays contracted
                    </span>
                    <span className='text-[9px] font-bold uppercase tracking-[0.18em] text-[#ffb84d]'>
                      {injuredPlayers.length} players
                    </span>
                  </div>
                  <div className='mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5'>
                    {injuredTeams.map(({ team, count }) => (
                      <span
                        key={team.id}
                        title={`${count} ${team.name} player${count > 1 ? "s" : ""} carrying a 2026 injury`}
                        className='inline-flex items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.03] py-0.5 pl-0.5 pr-2'>
                        <TeamLogo team={team} size={20} bare />
                        <span className='text-[9px] font-bold uppercase tracking-[0.1em] text-white/50'>
                          {team.short}
                        </span>
                        <span className='text-[10px] font-bold text-[#ffb84d]'>
                          {count}
                        </span>
                      </span>
                    ))}
                    <span className='ml-auto max-w-[190px] text-right text-[9px] leading-snug text-white/30'>
                      Contracts held; only a voluntary cut returns the fee.
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className='plate p-4'>
              <div className='flex items-center justify-between gap-2'>
                <div className='plate-head text-sm text-white/80'>
                  Purse leaders
                </div>
                <span className='text-[9px] uppercase tracking-[0.18em] text-white/30'>
                  after auction
                </span>
              </div>
              <div className='mt-3 space-y-2.5'>
                {purseLeaders.map(({ team, purse }, i) => (
                  <div key={team.id} className='flex items-center gap-2.5'>
                    <span className='w-4 text-[9px] font-bold text-white/25'>
                      0{i + 1}
                    </span>
                    <TeamLogo team={team} size={24} bare />
                    <div className='min-w-0 flex-1'>
                      <div className='flex items-baseline justify-between gap-2'>
                        <span className='truncate text-[10px] uppercase tracking-[0.12em] text-white/45'>
                          {team.short}
                        </span>
                        <span className='text-[11px] font-semibold text-emerald-300'>
                          {fmtPrice(purse)}
                        </span>
                      </div>
                      <div className='mt-1 h-1.5 overflow-hidden rounded-full bg-white/[0.06]'>
                        <div
                          className='h-full rounded-full'
                          style={{
                            width: `${Math.max(
                              8,
                              (purse / Math.max(1, maxPurse)) * 100,
                            )}%`,
                            background: `linear-gradient(90deg, ${team.c1}, ${team.c2})`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className='plate p-4'>
              <div className='flex items-center justify-between gap-2'>
                <div className='plate-head text-sm text-white/80'>
                  Key dates
                </div>
                <span className='text-[9px] uppercase tracking-[0.18em] text-[#c4a2ff]'>
                  2027 cycle
                </span>
              </div>
              <div className='mt-3 grid grid-cols-2 gap-2'>
                {keyDates.map((d) => (
                  <div
                    key={d.label}
                    className='rounded-lg border border-white/[0.06] bg-white/[0.02] px-2.5 py-2'>
                    <div className='flex items-center gap-1.5 text-[8px] font-bold uppercase tracking-[0.16em] text-white/35'>
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          d.live
                            ? "bg-[#f6cc1b] shadow-[0_0_8px_rgba(246,204,27,.8)]"
                            : "bg-[#8fd694]"
                        }`}
                      />
                      {d.label}
                    </div>
                    <div className='mt-1 text-[10px] font-semibold text-white/75'>
                      {d.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <Link
              href='/released'
              className='plate group flex items-center gap-3 p-4 transition-colors hover:border-white/20'>
              <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#f6cc1b]/20 bg-[#f6cc1b]/10 text-lg'>
                🔨
              </span>
              <div className='min-w-0 flex-1'>
                <div className='text-sm font-semibold text-white/85'>
                  Unsold pool
                </div>
                <div className='text-[10px] uppercase tracking-[0.14em] text-white/35'>
                  {auctionCount} players unsold at auction
                </div>
              </div>
              <ArrowRight className='h-4 w-4 text-[#f6cc1b] transition-transform group-hover:translate-x-0.5' />
            </Link>
          </div>
        </div>

        <footer className='sheen mt-14 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#131a2b] via-[#0b0e16] to-[#131a2b] px-6 py-10 text-center'>
          <p
            className='text-[10px] font-bold uppercase tracking-[0.4em] text-white/35'
            style={{ fontFamily: "var(--font-cond)" }}>
            Built &amp; maintained by
          </p>
          <h2
            className='mt-3 text-5xl font-extrabold uppercase leading-none tracking-wide sm:text-7xl'
            style={{
              fontFamily: "var(--font-display)",
              backgroundImage:
                "linear-gradient(100deg, #f6cc1b 5%, #ff9d3f 30%, #ff4fa3 55%, #b02ff7 78%, #4f8dff 100%)",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              WebkitTextFillColor: "transparent",
              color: "#f6cc1b",
              filter: "drop-shadow(0 10px 34px rgba(176,47,247,.35))",
            }}>
            Raj Thombare
          </h2>
          <div className='mt-6 flex items-center justify-center gap-3 text-xs'>
            <a
              href='https://www.instagram.com/RajTh0mbare'
              target='_blank'
              rel='noopener noreferrer'
              className='inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1 text-white/50 transition-colors hover:border-white/30 hover:text-white/85'>
              <svg
                aria-hidden='true'
                width='13'
                height='13'
                viewBox='0 0 24 24'
                fill='currentColor'>
                <path d='M12 2.2c3.2 0 3.6 0 4.9.1 1.2.1 1.8.2 2.2.4.6.2 1 .5 1.4.9.4.4.7.8.9 1.4.1.4.3 1 .4 2.2.1 1.3.1 1.7.1 4.9s0 3.6-.1 4.9c-.1 1.2-.3 1.8-.4 2.2-.2.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.1-1 .3-2.2.4-1.3.1-1.7.1-4.9.1s-3.6 0-4.9-.1c-1.2-.1-1.8-.3-2.2-.4-.6-.2-1-.5-1.4-.9-.4-.4-.7-.8-.9-1.4-.1-.4-.3-1-.4-2.2-.1-1.3-.1-1.7-.1-4.9s0-3.6.1-4.9c.1-1.2.3-1.8.4-2.2.2-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.1 1-.3 2.2-.4 1.3-.1 1.7-.1 4.9-.1zm0 2a5.8 5.8 0 1 0 0 11.6 5.8 5.8 0 0 0 0-11.6zm0 2a3.8 3.8 0 1 1 0 7.6 3.8 3.8 0 0 1 0-7.6zm6.1-2.4a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z' />
              </svg>
              Instagram
            </a>
            <a
              href='https://x.com/RajTh0mbare'
              target='_blank'
              rel='noopener noreferrer'
              className='inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1 text-white/50 transition-colors hover:border-white/30 hover:text-white/85'>
              <svg
                aria-hidden='true'
                width='13'
                height='13'
                viewBox='0 0 24 24'
                fill='currentColor'>
                <path d='M18.9 2H22l-6.8 7.8L23.3 22h-7.3l-5-6.6L5.3 22H2.2l7.4-8.5L1.2 2h7.5l4.6 6.1L18.9 2zm-1.3 18h1.7L7 3.9H5.1L17.6 20z' />
              </svg>
              Twitter / X
            </a>
          </div>
        </footer>
      </div>
    </main>
  );
}
