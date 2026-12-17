import { getPlayers, getSeasonContext, getTeams, tryDb } from "@/lib/db";
import { DbErrorPanel } from "@/components/DbErrorPanel";
import { TeamSelect } from "@/components/auction/TeamSelect";
import { buildTeamSeeds } from "@/lib/auctionGame/seed";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "IPL 2027 Auction Room — Play the Auction | IPL XI Builder",
  description:
    "Pick a franchise, rewind to its retention-deadline purse and squad, and bid against nine CPU teams across the 215 unsold players from the TATA IPL 2027 auction list.",
};

export default async function AuctionHome() {
  const data = await tryDb(() =>
    Promise.all([getTeams(), getPlayers(), getSeasonContext()])
  );
  if (!data.ok) return <DbErrorPanel error={data.error} />;
  const [teams, players, seasonContext] = data.data;
  const seeds = buildTeamSeeds(teams, players);

  return (
    <TeamSelect
      teams={teams}
      seeds={seeds}
      auctionDate={seasonContext.auctionDate ?? "16 Dec 2026"}
      auctionCount={players.filter((p) => p.onAuctionList).length}
    />
  );
}
