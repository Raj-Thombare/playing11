import { notFound } from "next/navigation";
import { getPlayers, getTeams, getTrades, tryDb } from "@/lib/db";
import { DbErrorPanel } from "@/components/DbErrorPanel";
import { SiteHeader } from "@/components/SiteHeader";
import { TeamWorkspace } from "@/components/TeamWorkspace";

/** read squads, teams and trades from Neon on every request */
export const dynamic = "force-dynamic";

export default async function TeamPage({ params }: { params: Promise<{ teamId: string }> }) {
  const { teamId } = await params;
  const data = await tryDb(() => Promise.all([getTeams(), getPlayers(), getTrades()]));
  if (!data.ok) return <DbErrorPanel error={data.error} />;
  const [teams, players, trades] = data.data;
  const team = teams.find((t) => t.id === teamId.toUpperCase());
  if (!team) notFound();

  const squad = players.filter((p) => p.team === team.id);

  return (
    <main className="relative min-h-screen">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[1100px] stadium-rings" />
      <div className="pointer-events-none absolute inset-0 vignette" />
      <div className="pointer-events-none absolute inset-0 grain" />

      <div className="relative mx-auto max-w-[1400px] px-4 pb-16 pt-4 sm:px-6">
        <SiteHeader auctionCount={players.filter((p) => p.onAuctionList).length} />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="chip" style={{ color: "#ffc75a" }}>
            Squads: 16 Dec 2026 auction complete · Unsold list: 3 Dec 2026
          </span>
        </div>
        <div className="mt-4">
          <TeamWorkspace team={team} squad={squad} trades={trades} players={players} />
        </div>
      </div>
    </main>
  );
}
