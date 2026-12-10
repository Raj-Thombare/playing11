"use client";

import type { CSSProperties } from "react";
import type { Team, TeamId } from "@/data/teams";
import type { AuctionEvent, AuctionLot, AuctionState } from "@/lib/auctionGame/types";
import { fmtLakhs } from "@/lib/auctionGame/engine";

function teamFor(teams: Team[], id?: TeamId): Team | undefined {
  return id ? teams.find((team) => team.id === id) : undefined;
}

function lotFor(lots: AuctionLot[], event: AuctionEvent): AuctionLot | undefined {
  return event.lot ? lots.find((lot) => lot.lot === event.lot) : undefined;
}

function formatEvent(
  event: AuctionEvent,
  teams: Team[],
  lots: AuctionLot[],
  userTeam: TeamId
): { text: string; team?: Team; user?: boolean } {
  const team = teamFor(teams, event.team);
  const lot = lotFor(lots, event);

  if (event.kind === "bid") {
    return {
      text:
        event.team === userTeam
          ? `You bid ${fmtLakhs(event.amount ?? 0)}`
          : `${team?.short ?? event.team ?? "Team"} bids ${fmtLakhs(event.amount ?? 0)}`,
      team,
      user: event.team === userTeam,
    };
  }

  if (event.kind === "pass") {
    return {
      text: event.team === userTeam ? "You passed" : `${team?.short ?? event.team ?? "Team"} passed`,
      team,
      user: event.team === userTeam,
    };
  }

  if (event.kind === "sold") {
    return {
      text: `SOLD · ${lot?.name ?? `Lot ${event.lot ?? "—"}`} to ${
        team?.short ?? event.team ?? "TEAM"
      } for ${fmtLakhs(event.amount ?? 0)}`,
      team,
    };
  }

  if (event.kind === "unsold") {
    return { text: `UNSOLD · ${lot?.name ?? `Lot ${event.lot ?? "—"}`}` };
  }

  if (event.kind === "call" && lot) {
    return { text: `Lot ${lot.lot} · ${lot.name} up for ${fmtLakhs(lot.basePrice)}` };
  }

  return { text: event.text };
}

export function LiveFeed({
  game,
  teams,
  lots,
  userTeam,
}: {
  game: AuctionState;
  teams: Team[];
  lots: AuctionLot[];
  userTeam: TeamId;
}) {
  const entries = game.log.slice(-40).reverse();
  const isLive = game.current?.status === "live";
  const newest = entries[0]
    ? formatEvent(entries[0], teams, lots, userTeam).text
    : "Waiting for the first lot.";

  return (
    <section className="ar-card ar-card--feed" aria-labelledby="ar-live-feed-heading">
      <div className="ar-card-head">
        <span className="ar-label" id="ar-live-feed-heading">
          Live feed
        </span>
        <span className={`ar-feed-live${isLive ? " is-live" : ""}`}>
          {isLive ? "Live" : "Feed"}
        </span>
      </div>

      <p className="ar-sr-only" role="status" aria-live="polite">
        {newest}
      </p>

      <ol className="ar-feed-list" aria-label="Auction events, newest first" tabIndex={0}>
        {entries.map((event, index) => {
          const formatted = formatEvent(event, teams, lots, userTeam);
          const style = formatted.team
            ? ({ "--feed-team": formatted.team.c2 } as CSSProperties)
            : undefined;

          return (
            <li
              key={`${event.at}-${event.kind}-${event.lot ?? "event"}-${index}`}
              className={[
                "ar-feed-row",
                `ar-feed-row--${event.kind}`,
                formatted.user ? "is-user" : "",
                index === 0 ? "is-newest" : "",
              ]
                .filter(Boolean)
                .join(" ")}
              style={style}>
              <span className="ar-feed-dot" aria-hidden />
              <span>{formatted.text}</span>
            </li>
          );
        })}
        {entries.length === 0 && (
          <li className="ar-feed-row ar-feed-row--empty">Waiting for the first lot.</li>
        )}
      </ol>
    </section>
  );
}
