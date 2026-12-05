import Link from "next/link";
import { getPlayers, getSeasonContext, getTeams, tryDb } from "@/lib/db";
import { AuctionBoard } from "@/components/AuctionBoard";
import { DbErrorPanel } from "@/components/DbErrorPanel";
import { fmtPrice } from "@/lib/xi";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Auction List — TATA IPL 2027 Player Auction | IPL XI Builder",
  description:
    "All 282 players on the official TATA IPL 2027 Auction List (BCCI, 3 Dec 2026) — grouped into the 39 official auction sets, with a local what-if auction.",
};

export default async function ReleasedPage() {
  /* the official auction list, read from the DB — not just the
     retention-deadline releases */
  const data = await tryDb(() =>
    Promise.all([getPlayers(), getTeams(), getSeasonContext()])
  );
  if (!data.ok) return <DbErrorPanel error={data.error} />;
  const [players, teams, seasonContext] = data.data;
  const pool = players.filter((p) => p.onAuctionList);
  const overseas = pool.filter((p) => p.overseas).length;
  const value = pool.reduce((sum, p) => sum + p.price, 0);

  return (
    <main className='relative min-h-screen'>
      <div className='pointer-events-none absolute inset-0 beams' />
      <div className='pointer-events-none absolute inset-0 vignette' />
      <div className='pointer-events-none absolute inset-0 grain' />

      <div className='relative mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6'>
        <nav className='mb-5 flex flex-wrap items-center gap-2 text-sm text-white/50'>
          <Link
            href='/'
            className='rounded-lg border border-white/10 px-3 py-1.5 font-semibold uppercase tracking-widest hover:bg-white/5'
            style={{ fontFamily: "var(--font-cond)" }}>
            ← All Teams
          </Link>
          <span className='chip' style={{ color: "#ff8a8a", borderColor: "rgba(255,138,138,.35)" }}>
            ● Official auction list · 3 Dec 2026
          </span>
        </nav>

        {/* hero */}
        <div className='sheen overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#131a2b] via-[#0b0e16] to-[#131a2b] p-6 sm:p-9'>
          <span className='chip' style={{ color: "#ff8a8a", borderColor: "rgba(255,138,138,.4)" }}>
            🔨 TATA IPL 2027 Player Auction · Goa · {seasonContext.auctionDate}
          </span>
          <h1
            className='mt-4 text-4xl font-extrabold uppercase leading-none tracking-wide sm:text-6xl'
            style={{
              fontFamily: "var(--font-display)",
              backgroundImage: "linear-gradient(100deg, #ff8a8a 5%, #ff4fa3 45%, #b02ff7 85%)",
              WebkitBackgroundClip: "text",
              backgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}>
            Auction List
          </h1>
          <p className='mt-3 max-w-2xl text-sm text-white/60 sm:text-base'>
            All <b className='text-white/85'>{pool.length}</b> players on the official TATA IPL 2027 Auction List
            published by the BCCI on 3 Dec 2026 — grouped in the <b className='text-white/85'>39 official auction
            sets</b> (Set 1 capped batters → Set 39 uncapped all-rounders), the order they go under the hammer in Goa,
            with capped / uncapped and overseas / Indian filters at their official reserve prices. Sell anyone to a
            franchise and he joins that squad&apos;s XI builder.
          </p>
          <div className='mt-5 flex flex-wrap gap-2 text-sm'>
            <span className='plate px-3 py-2' style={{ fontFamily: "var(--font-cond)", color: "#ff8a8a" }}>
              🔨 {pool.length} on the list
            </span>
            <span className='plate px-3 py-2' style={{ fontFamily: "var(--font-cond)", color: "#9cc3ff" }}>
              ✈ {overseas} overseas
            </span>
            <span className='plate px-3 py-2' style={{ fontFamily: "var(--font-cond)", color: "#ffc75a" }}>
              💰 {fmtPrice(value)} combined reserve
            </span>
          </div>
        </div>

        <AuctionBoard pool={pool} teams={teams} />

        <p className='mt-8 text-center text-xs text-white/35'>
          Official list released by the BCCI on 3 Dec 2026 · 66 slots (25 overseas) across ten franchises · Career
          stats through IPL 2026 · Auction picks are saved in this browser only — they are a what-if tool, not official
          IPL data.
        </p>
      </div>
    </main>
  );
}
