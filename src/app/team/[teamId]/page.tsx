import Link from "next/link";
import { notFound } from "next/navigation";
import { getPlayers, getTeams, getTrades, tryDb } from "@/lib/db";
import { DbErrorPanel } from "@/components/DbErrorPanel";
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
    <div className="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:px-6">
      <nav className="mb-4 flex items-center gap-2 text-sm text-white/50">
        <Link href="/" className="rounded-lg border border-white/10 px-3 py-1.5 font-semibold uppercase tracking-widest hover:bg-white/5" style={{ fontFamily: "var(--font-cond)" }}>
          ← All Teams
        </Link>
        <Link href="/released" className="rounded-lg border border-white/10 px-3 py-1.5 font-semibold uppercase tracking-widest text-[#ffc75a] hover:bg-white/5" style={{ fontFamily: "var(--font-cond)" }}>
          🔨 2027 Auction List
        </Link>
        <span className="chip" style={{ color: "#ffc75a" }}>Squads: 17 Nov 2026 · Auction list: 3 Dec 2026</span>
      </nav>
      <TeamWorkspace team={team} squad={squad} trades={trades} players={players} />
    </div>
  );
}
