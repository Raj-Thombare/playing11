import { getLeagueStats, getPlayers, getSeasonContext, getTeams, getTrades } from "@/lib/db";
import { HomeView } from "@/components/HomeView";

/** every page reads reference data from Neon — never from static arrays */
export const dynamic = "force-dynamic";

export default async function Home() {
  const [teams, players, trades, seasonContext] = await Promise.all([
    getTeams(),
    getPlayers(),
    getTrades(),
    getSeasonContext(),
  ]);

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
