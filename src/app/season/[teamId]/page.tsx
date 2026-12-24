import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DbErrorPanel } from "@/components/DbErrorPanel";
import { SeasonCatalogProvider } from "@/components/season/SeasonCatalogProvider";
import { SeasonGame } from "@/components/season/SeasonGame";
import { getTeam, tryDb } from "@/lib/db";
import { loadSeasonCatalog } from "@/lib/season/loadCatalog";
import type { TeamId } from "@/data/teams";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ teamId: string }>;
}): Promise<Metadata> {
  const { teamId } = await params;
  const team = await getTeam(teamId).catch(() => undefined);
  return {
    title: team
      ? `Manage ${team.name} — Manager Mode IPL | IPL XI Builder`
      : "Manager Mode IPL | IPL XI Builder",
    description: team
      ? `Manage ${team.name} through the IPL 2027 season: pick your XI, win the toss, play every ball and chase the title.`
      : "Manage an IPL 2027 franchise through a full simulated season.",
  };
}

export default async function SeasonTeamPage({
  params,
}: {
  params: Promise<{ teamId: string }>;
}) {
  const { teamId } = await params;
  const data = await tryDb(() => loadSeasonCatalog());
  if (!data.ok) return <DbErrorPanel error={data.error} />;
  const team = data.data.teams.find((t) => t.id === teamId.toUpperCase());
  if (!team) notFound();
  return (
    <SeasonCatalogProvider catalog={data.data}>
      <SeasonGame teamId={team.id as TeamId} />
    </SeasonCatalogProvider>
  );
}
