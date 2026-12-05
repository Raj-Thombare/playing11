import { NextResponse } from "next/server";
import { query } from "@/lib/db";

/**
 * Deployment diagnostics — GET /api/health
 *
 * Reports whether the DB layer can actually reach Neon, without ever
 * exposing the connection string. Deploy this when the deployed site
 * throws a server-side exception: the `db.error` field is the real cause.
 */
export const dynamic = "force-dynamic";

/** strip anything that could leak credentials from an error message */
function scrub(msg: string): string {
  return msg
    .replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, "postgresql://[redacted]")
    .replace(/password=[^\s&'"]+/gi, "password=[redacted]")
    .slice(0, 500);
}

export async function GET() {
  const hasEnv = !!process.env.DATABASE_URL;
  const body: Record<string, unknown> = {
    ok: false,
    node: process.version,
    env: { DATABASE_URL: hasEnv },
    db: { ok: false as boolean },
  };

  if (!hasEnv) {
    body.error =
      "DATABASE_URL is not set in this deployment — add it in Vercel → Settings → Environment Variables, then redeploy.";
    return NextResponse.json(body, { status: 503 });
  }

  try {
    const [players, teams, photos] = await Promise.all([
      query(`select count(*)::int n from players`),
      query(`select count(*)::int n from teams`),
      query(`select count(*)::int n from player_photos`),
    ]);
    body.ok = true;
    body.db = {
      ok: true,
      players: players[0]?.n,
      teams: teams[0]?.n,
      photoRows: photos[0]?.n,
    };
    return NextResponse.json(body);
  } catch (e) {
    body.db = { ok: false };
    body.error = scrub((e as Error).message || String(e));
    return NextResponse.json(body, { status: 503 });
  }
}
