import type { Metadata } from "next";
import { DbErrorPanel } from "@/components/DbErrorPanel";
import { SeasonCatalogProvider } from "@/components/season/SeasonCatalogProvider";
import { SeasonHome } from "@/components/season/SeasonHome";
import { tryDb } from "@/lib/db";
import { loadSeasonCatalog } from "@/lib/season/loadCatalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Manager Mode IPL — IPL 2027 | IPL XI Builder",
  description:
    "Pick an IPL 2027 franchise from the final squads, set your XI, call the toss and manage all 14 league matches plus the playoffs — ball by ball or fast-sim. Your Manager Mode IPL save stays in your browser.",
};

export default async function SeasonPage() {
  const data = await tryDb(() => loadSeasonCatalog());
  if (!data.ok) return <DbErrorPanel error={data.error} />;
  return (
    <SeasonCatalogProvider catalog={data.data}>
      <SeasonHome />
    </SeasonCatalogProvider>
  );
}
