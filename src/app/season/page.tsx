import type { Metadata } from "next";
import { SeasonHome } from "@/components/season/SeasonHome";

export const metadata: Metadata = {
  title: "Manager Mode IPL — IPL 2027 | IPL XI Builder",
  description:
    "Pick an IPL 2027 franchise from the final squads, set your XI, call the toss and manage all 14 league matches plus the playoffs — ball by ball or fast-sim. Your Manager Mode IPL save stays in your browser.",
};

export default function SeasonPage() {
  return <SeasonHome />;
}
