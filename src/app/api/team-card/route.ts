import { NextRequest, NextResponse } from "next/server";
import { getTeamAsset } from "@/lib/db";

/**
 * Official team-card artwork stored in the `team_assets` table
 * (seeded by scripts/seed-team-cards.ts from iplt20.com).
 *
 *   GET /api/team-card?team=MI&kind=bg    → desktop bg SVG
 *   GET /api/team-card?team=MI&kind=bgm   → mobile bg SVG
 *   GET /api/team-card?team=MI&kind=logo  → centered logo SVG
 */
export async function GET(req: NextRequest): Promise<NextResponse> {
  const team = req.nextUrl.searchParams.get("team") ?? "";
  const kind = req.nextUrl.searchParams.get("kind") ?? "bg";

  if (!team || !["bg", "bgm", "logo"].includes(kind)) {
    return new NextResponse("expected ?team=…&kind=bg|bgm|logo", {
      status: 400,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  let asset;
  try {
    asset = await getTeamAsset(team);
  } catch (e) {
    return new NextResponse(`team_assets read failed: ${(e as Error).message}`, {
      status: 500,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  if (!asset) {
    return new NextResponse(`no artwork for ${team} — run \`npm run seed:cards\``, {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const svg = kind === "bgm" ? asset.bgMobile : kind === "logo" ? asset.logo : asset.bgDesktop;

  return new NextResponse(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      // artwork changes rarely; refresh on the next deploy / reseed
      "cache-control": "public, max-age=43200, stale-while-revalidate=604800",
      "x-content-type-options": "nosniff",
    },
  });
}
