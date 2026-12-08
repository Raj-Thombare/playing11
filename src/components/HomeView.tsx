"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Player, Team, Trade } from "@/data/teams";
import { TEAM_CARD, CARD_WAVE_PATH } from "@/data/teamCard";
import { fmtPrice } from "@/lib/xi";

/* Client shell for the home page — the server page (src/app/page.tsx) reads
   teams, players, trades and season context from Neon and passes them down.
   Only browser state (countdown, saved-XI badges) lives here. */

interface SeasonContext {
  [key: string]: string;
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

  return (
    <main className='relative'>
      <div className='pointer-events-none absolute inset-0 stadium-rings' />
      <div className='pointer-events-none absolute inset-0 vignette' />
      <div className='pointer-events-none absolute inset-0 grain' />

      <div className='relative mx-auto max-w-[1400px] px-4 pb-20 pt-4 sm:px-6'>
        {/* app bar */}
        <header className='rounded-2xl border border-white/[0.08] bg-[#0b0c10]/95 px-5 py-4 shadow-[0_30px_70px_-50px_rgba(0,0,0,1)] sm:px-6'>
          <div className='flex flex-wrap items-center justify-between gap-4'>
            <Link
              href='/'
              aria-label='IPL Team and XI Builder home'
              className='shrink-0'>
              <span
                className='block text-xl font-bold uppercase leading-none tracking-wide sm:text-2xl'
                style={{
                  fontFamily: "var(--font-display)",
                  color: "#f6cc1b",
                  textShadow: "0 4px 24px rgba(246,204,27,.22)",
                }}>
                Dugout
              </span>
            </Link>
            <nav
              className='flex flex-wrap items-center gap-1.5'
              aria-label='Main'>
              <a
                href='#franchises'
                className='rounded-lg px-3 py-2 text-sm font-medium text-white/60 transition-colors hover:bg-white/[0.05] hover:text-white'>
                Franchises
              </a>
              <a
                href='#trades'
                className='rounded-lg px-3 py-2 text-sm font-medium text-white/60 transition-colors hover:bg-white/[0.05] hover:text-white'>
                Trades
              </a>
              <Link
                href='/released'
                className='inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm font-medium text-white/80 transition-colors hover:border-white/20 hover:bg-white/[0.06] hover:text-white'>
                Released players
                <span
                  className='rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-bold leading-none'
                  style={{ fontFamily: "var(--font-cond)", color: "#f6cc1b" }}>
                  {auctionCount}
                </span>
              </Link>
              <Link
                href='/auction'
                className='rounded-lg bg-[#f6cc1b] px-4 py-2 text-sm font-semibold text-[#111214] shadow-[0_10px_30px_-14px_rgba(246,204,27,.75)] transition-colors hover:bg-[#ffd84a]'>
                Auction
              </Link>
            </nav>
          </div>
        </header>

        {/* season meta */}
        <div className='mt-5 flex flex-wrap items-center gap-2.5'>
          <span
            className='inline-flex items-center rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-[13px] font-semibold tracking-wide text-white/70'
            style={{ fontFamily: "var(--font-cond)" }}>
            2027 season
          </span>
          <span
            className='inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold tracking-wide text-white/80'
            style={{
              fontFamily: "var(--font-cond)",
              borderColor: "rgba(246,204,27,.35)",
              background: "rgba(246,204,27,.04)",
            }}>
            <span className='h-1.5 w-1.5 rounded-full bg-[#ff5b5b] shadow-[0_0_8px_rgba(255,91,91,.8)]' />
            Retention deadline {seasonContext.retentionDeadline}
          </span>
          <span
            className='inline-flex items-center rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-[13px] font-semibold tracking-wide text-white/70'
            style={{ fontFamily: "var(--font-cond)" }}>
            Mini auction · {seasonContext.auctionVenue} ·{" "}
            {seasonContext.auctionDate}
          </span>
        </div>

        {/* trade feed ticker */}
        <div className='mt-6 overflow-hidden rounded-full border border-white/10 bg-[#0a0b10]/85'>
          <div className='flex items-center'>
            <span
              className='z-10 shrink-0 rounded-full px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em]'
              style={{
                background: "linear-gradient(100deg, #8b3dff 0%, #6d28d9 100%)",
                color: "#fff",
                fontFamily: "var(--font-cond)",
                boxShadow: "0 0 26px -8px rgba(123,47,247,.9)",
              }}>
              TRADE DESK
            </span>
            <div className='relative flex-1 overflow-hidden py-2'>
              <div
                className='ticker-track flex w-max gap-10 whitespace-nowrap text-xs uppercase tracking-wider text-white/60'
                style={{ fontFamily: "var(--font-cond)" }}>
                {[0, 1].map((k) => (
                  <span key={k} className='flex gap-10'>
                    {trades.map((t) => (
                      <span key={t.title}>
                        {t.moves
                          .map((m) => `${m.name} ${m.from}→${m.to}`)
                          .join(" · ")}{" "}
                        (
                        {new Date(t.date).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                        })}
                        )
                      </span>
                    ))}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* team grid */}
        <h2
          id='franchises'
          className='mt-10 scroll-mt-6 text-lg font-bold uppercase tracking-[0.28em] text-white/90 sm:text-xl'
          style={{ fontFamily: "var(--font-display)" }}>
          Choose your franchise
        </h2>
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
        <h2
          id='trades'
          className='mt-12 scroll-mt-6 text-lg font-bold uppercase tracking-[0.28em] text-white/90 sm:text-xl'
          style={{ fontFamily: "var(--font-display)" }}>
          Off-season ledger — trades, retentions &amp; releases
        </h2>
        <div className='mt-6 grid gap-3 lg:grid-cols-2'>
          <div className='plate p-4'>
            <div className='plate-head text-sm text-white/80'>
              Confirmed 2027 trades
            </div>
            <div className='mt-3 space-y-3'>
              {trades
                .filter((t) => t.date >= "2026-06-01")
                .map((t) => (
                  <div
                    key={t.date}
                    className='border-l-2 pl-3'
                    style={{ borderColor: "#7b2ff7" }}>
                    <div
                      className='text-sm font-bold uppercase tracking-wide'
                      style={{ fontFamily: "var(--font-cond)" }}>
                      {new Date(t.date).toLocaleDateString("en-IN", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}{" "}
                      — {t.title}
                    </div>
                    <div className='mt-1 flex flex-wrap gap-1.5'>
                      {t.moves.map((m) => (
                        <span key={m.name} className='chip'>
                          {m.name} {m.from}→{m.to} · {fmtPrice(m.fee)}
                        </span>
                      ))}
                    </div>
                    <p className='mt-1 text-xs text-white/50'>{t.summary}</p>
                  </div>
                ))}
            </div>
          </div>
          <div className='plate p-4'>
            <div className='plate-head text-sm text-white/80'>
              Retention &amp; release landscape
            </div>
            <ul className='mt-3 space-y-2 text-sm text-white/60'>
              <li>
                • <b className='text-white/85'>Marco Jansen (PBKS)</b> retired
                from IPL cricket on 30 Nov despite a ₹7 Cr retention — the BCCI
                must rule on Punjab&apos;s refund (₹17.60 → ₹24.60 Cr) and a
                possible two-year auction ban.
              </li>
              <li>
                • <b className='text-white/85'>Ajinkya Rahane (KKR)</b> retired
                from IPL cricket in July 2026 — KKR&apos;s next captain is
                pending.
              </li>
              <li>
                • <b className='text-white/85'>Hardik Pandya</b> leaves the MI
                captaincy for PBKS; MI yet to name a skipper (Rohit Sharma
                linked).
              </li>
              <li>
                • <b className='text-white/85'>Rishabh Pant</b> returns to DC;
                LSG must appoint a new captain (Pooran the front-runner).
              </li>
              <li>
                • Mini-auction purse table:{" "}
                <b className='text-white/85'>LSG ₹47.45 Cr</b> biggest, KKR
                ₹41.65 Cr next; MI trimmed to ₹30.25 Cr on 25 Nov. All 10 squads
                are set after the 17 Nov retention deadline.
              </li>
              <li>
                • <b className='text-white/85'>Injured core stays contracted</b>{" "}
                — de Kock (MI), Marsh &amp; Hasaranga (LSG), Pathirana, Harshit
                Rana &amp; Akash Deep (KKR), Duckett (DC), Carse (SRH), Banton
                (GT), Milne (RR), Mhatre &amp; Ghosh (CSK) were ruled out in
                2026 but are NOT released; if a franchise voluntarily cuts one
                before 17 Nov, it moves to the released pool and its fee returns
                to the purse.
              </li>
              <li>
                • Retention deadline{" "}
                <b className='text-white/85'>
                  {seasonContext.retentionDeadline}
                </b>{" "}
                · Registration closes {seasonContext.registrationClose} · Pruned
                list {seasonContext.prunedList} · Mini auction{" "}
                {seasonContext.auctionDate}, {seasonContext.auctionVenue}.
              </li>
            </ul>
            <p className='mt-3 text-xs text-white/40'>{seasonContext.note}</p>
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
