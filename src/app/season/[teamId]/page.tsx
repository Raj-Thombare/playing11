import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TEAMS } from "@/data/teams";
import { SeasonGame } from "@/components/season/SeasonGame";

export function generateStaticParams() {
  return TEAMS.map((team) => ({ teamId: team.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ teamId: string }>;
}): Promise<Metadata> {
  const { teamId } = await params;
  const team = TEAMS.find((t) => t.id === teamId.toUpperCase());
  return {
    title: team
      ? `Manage ${team.name} — IPL 2027 Season Mode | IPL XI Builder`
      : "IPL 2027 Season Mode | IPL XI Builder",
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
  const team = TEAMS.find((t) => t.id === teamId.toUpperCase());
  if (!team) notFound();
  return <SeasonGame teamId={team.id} />;
}
