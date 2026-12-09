"use client";

import { useState } from "react";
import type { Team } from "@/data/teams";

/* Small club badge used across the app. Renders the same official crest as the
   franchise cards inside the team-colour tile, with the old text mark kept as
   an offline / missing-artwork fallback. Use `bare` for a plain crest when the
   logo sits directly on a dark surface (trade ledger, ticker, leaderboards). */
export function TeamLogo({
  team,
  size = 44,
  bare = false,
}: {
  team: Team;
  size?: number;
  bare?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (bare) {
    return failed ? (
      <span
        className='inline-flex shrink-0 items-center justify-center rounded-md font-bold'
        style={{
          width: size,
          height: size,
          background: `linear-gradient(140deg, ${team.c2}, ${team.c1})`,
          color: team.ink,
          fontSize: size * 0.36,
          letterSpacing: "0.02em",
        }}
        aria-label={team.name}
        title={team.name}>
        {team.short}
      </span>
    ) : (
      <img
        src={`/api/team-card?team=${team.id}&kind=logo`}
        alt={team.name}
        width={size}
        height={size}
        loading='lazy'
        onError={() => setFailed(true)}
        className='shrink-0 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,.55)]'
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <span
      className='relative inline-flex shrink-0 items-center justify-center overflow-hidden font-display font-bold'
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: `linear-gradient(140deg, ${team.c2} 0%, ${team.c1} 70%)`,
        color: team.ink,
        boxShadow: `inset 0 0 0 1.5px rgba(255,255,255,.25), 0 6px 18px -6px ${team.c1}cc`,
        fontSize: size * 0.38,
        letterSpacing: "0.02em",
        textShadow: "0 1px 2px rgba(0,0,0,.35)",
      }}
      aria-label={team.name}
      title={team.name}>
      {failed ? (
        team.short
      ) : (
        <img
          src={`/api/team-card?team=${team.id}&kind=logo`}
          alt=''
          width={size}
          height={size}
          loading='lazy'
          onError={() => setFailed(true)}
          style={{ width: "92%", height: "92%", objectFit: "contain" }}
        />
      )}
    </span>
  );
}
