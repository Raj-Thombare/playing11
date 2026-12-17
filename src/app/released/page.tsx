import { getPlayers, getSeasonContext, getTeams, tryDb } from "@/lib/db";
import { AuctionBoard } from "@/components/AuctionBoard";
import { DbErrorPanel } from "@/components/DbErrorPanel";
import { SiteHeader } from "@/components/SiteHeader";
import { fmtPrice } from "@/lib/xi";
import { preAuctionTeam } from "@/lib/auctionGame/seed";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Unsold Pool — TATA IPL 2027 Player Auction | IPL XI Builder",
  description:
    "The 215 players left unsold at the TATA IPL 2027 auction (BCCI list, 3 Dec 2026) — grouped by the official auction sets, with a local what-if auction.",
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
  const preAuctionTeams = teams.map((team) => preAuctionTeam(team, players));

  return (
    <main className='relative min-h-screen'>
      <div className='pointer-events-none absolute inset-x-0 top-0 h-[1100px] stadium-rings' />
      <div className='pointer-events-none absolute inset-0 vignette' />
      <div className='pointer-events-none absolute inset-0 grain' />

      <div className='relative mx-auto max-w-[1400px] px-4 pb-16 pt-4 sm:px-6'>
        <SiteHeader auctionCount={pool.length} />

        {/* hero */}
        <div className='sheen mt-5 overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-[#131a2b] via-[#0b0e16] to-[#131a2b] p-6 sm:p-9'>
          <span className='chip' style={{ color: "#ff8a8a", borderColor: "rgba(255,138,138,.4)" }}>
            🔨 TATA IPL 2027 Player Auction · Goa · {seasonContext.auctionDate} · Complete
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
            Unsold Pool
          </h1>
          <p className='mt-3 max-w-2xl text-sm text-white/60 sm:text-base'>
            The <b className='text-white/85'>{pool.length}</b> players who went unsold at the TATA IPL 2027 Player
            Auction in Goa (16 Dec 2026), from the official BCCI list published on 3 Dec 2026 — grouped by the{" "}
            <b className='text-white/85'>official BCCI auction sets</b> (Set 1 capped batters → Set 39 uncapped
            all-rounders), with capped / uncapped and overseas / Indian filters at their official reserve prices.
            The 68 players sold at the auction are already in their new squads and removed from this list. Sell
            anyone to a franchise in this what-if board and he joins that squad&apos;s XI builder.
          </p>
          <div className='mt-5 flex flex-wrap gap-2 text-sm'>
            <span className='plate px-3 py-2' style={{ fontFamily: "var(--font-cond)", color: "#ff8a8a" }}>
              🔨 {pool.length} unsold
            </span>
            <span className='plate px-3 py-2' style={{ fontFamily: "var(--font-cond)", color: "#9cc3ff" }}>
              ✈ {overseas} overseas
            </span>
            <span className='plate px-3 py-2' style={{ fontFamily: "var(--font-cond)", color: "#ffc75a" }}>
              💰 {fmtPrice(value)} combined reserve
            </span>
          </div>
        </div>

        <AuctionBoard pool={pool} teams={preAuctionTeams} />

        <p className='mt-8 text-center text-xs text-white/35'>
          Official list released by the BCCI on 3 Dec 2026 · Auction completed 16 Dec 2026: 68 players sold
          (₹223.25 Cr) · Career stats through IPL 2026 · What-if picks are saved in this browser only — not
          official IPL data.
        </p>
      </div>
    </main>
  );
}
