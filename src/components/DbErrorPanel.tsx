import { SiteHeader } from "./SiteHeader";

/**
 * Shown instead of Next's opaque "Application error" when the DB layer
 * can't be reached — tells the operator exactly what to fix.
 */
export function DbErrorPanel({ error }: { error: string }) {
  return (
    <main className="relative min-h-screen">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[1100px] stadium-rings" />
      <div className="pointer-events-none absolute inset-0 vignette" />
      <div className="pointer-events-none absolute inset-0 grain" />
      <div className="relative mx-auto max-w-[1400px] px-4 pb-20 pt-4 sm:px-6">
        <SiteHeader />
        <div
          className="sheen mx-auto mt-10 max-w-3xl overflow-hidden rounded-2xl border border-white/10 p-6 sm:p-9"
          style={{ background: "linear-gradient(160deg, #2a1420 0%, #0b0e16 60%)" }}>
          <span
            className="chip"
            style={{ color: "#ff8a8a", borderColor: "rgba(255,138,138,.4)" }}>
            ● DATABASE UNAVAILABLE
          </span>
          <h1
            className="mt-4 text-3xl font-bold uppercase leading-tight tracking-wide sm:text-4xl"
            style={{ fontFamily: "var(--font-display)" }}>
            Can&apos;t load squad data
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-white/65">
            The page could not read from Neon Postgres. All squads, the auction
            list, trades and photos live in the database, so nothing renders
            without it.
          </p>

          <div className="plate mt-5 p-4">
            <div className="plate-head text-sm text-white/80">Error</div>
            <p
              className="mt-2 break-words text-xs text-red-300/90"
              style={{ fontFamily: "var(--font-cond)" }}>
              {error}
            </p>
          </div>

          <ol className="mt-5 space-y-2 text-sm text-white/60">
            <li>
              1. In Vercel: <b className="text-white/85">Project → Settings →
              Environment Variables</b> — add{" "}
              <code className="text-[#ffc75a]">DATABASE_URL</code> with the
              Neon connection string (same value as the local{" "}
              <code className="text-[#ffc75a]">.env.local</code>).
            </li>
            <li>
              2. Make sure it&apos;s scoped to{" "}
              <b className="text-white/85">Production, Preview and
              Development</b>, then <b className="text-white/85">redeploy</b> —
              env vars are baked in at deploy time.
            </li>
            <li>
              3. Verify with{" "}
              <a
                className="text-[#ffc75a] underline underline-offset-2"
                href="/api/health">
                /api/health
              </a>{" "}
              — it reports the exact DB status without exposing credentials.
            </li>
          </ol>
        </div>
      </div>
    </main>
  );
}
