import { getLeagueStats, getPlayers, getSeasonContext, getTeams, getTrades, tryDb } from "@/lib/db";
import { DbErrorPanel } from "@/components/DbErrorPanel";
import { HomeView } from "@/components/HomeView";

/** every page reads reference data from Neon — never from static arrays */
export const dynamic = "force-dynamic";

export default async function Home() {
  const data = await tryDb(() =>
    Promise.all([getTeams(), getPlayers(), getTrades(), getSeasonContext()])
  );
  if (!data.ok) return <DbErrorPanel error={data.error} />;
  const [teams, players, trades, seasonContext] = data.data;

  return (
    <HomeView
      teams={teams}
      players={players}
      trades={trades}
      seasonContext={seasonContext}
      leagueStats={getLeagueStats(players)}
    />
  );
}
