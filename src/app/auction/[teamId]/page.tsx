import { notFound } from "next/navigation";
import { getPlayers, getSeasonContext, getTeams, tryDb } from "@/lib/db";
import { DbErrorPanel } from "@/components/DbErrorPanel";
import { AuctionGame } from "@/components/auction/AuctionGame";
import { buildTeamSeeds } from "@/lib/auctionGame/seed";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Auction Room — IPL 2027 | IPL XI Builder",
  description:
    "Bid against nine CPU teams across the 215 unsold players from the TATA IPL 2027 auction list. Purse, squad, overseas and reserve rules enforced live.",
};

export default async function AuctionTeamPage({
  params,
}: {
  params: Promise<{ teamId: string }>;
}) {
  const { teamId } = await params;
  const data = await tryDb(() =>
    Promise.all([getTeams(), getPlayers(), getSeasonContext()])
  );
  if (!data.ok) return <DbErrorPanel error={data.error} />;
  const [teams, players, seasonContext] = data.data;
  const team = teams.find((t) => t.id === teamId.toUpperCase());
  if (!team) notFound();

  const seeds = buildTeamSeeds(teams, players);

  return (
    <AuctionGame
      team={team}
      teams={teams}
      seeds={seeds}
      players={players}
      auctionDate={seasonContext.auctionDate ?? "16 Dec 2026"}
    />
  );
}
