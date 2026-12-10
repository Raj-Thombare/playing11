"use client";

import type { CSSProperties } from "react";
import type { Team } from "@/data/teams";
import { fmtLakhs, teamSummary } from "@/lib/auctionGame/engine";
import type { AuctionState } from "@/lib/auctionGame/types";
import { TeamLogo } from "../TeamLogo";

/** Clearly-marked fallback only used if a team record is missing a colour. */
const PLACEHOLDER_C1 = "#ff00ff";
const PLACEHOLDER_C2 = "#ff66ff";
const PLACEHOLDER_INK = "#ffffff";

function coloursOf(team: Team) {
  return {
    c1: team.c1 || PLACEHOLDER_C1,
    c2: team.c2 || PLACEHOLDER_C2,
    ink: team.ink || PLACEHOLDER_INK,
  };
}

function TeamTable({
  team,
  game,
  isLeader,
  isUser,
}: {
  team: Team;
  game: AuctionState;
  isLeader: boolean;
  isUser: boolean;
}) {
  const s = teamSummary(game, team.id);
  const { c1, c2, ink } = coloursOf(team);
  const label = [
    `${team.name} table.`,
    `${fmtLakhs(s.purse)} purse left.`,
    `Squad ${s.squadSize} of 25, ${s.overseas} of 8 overseas.`,
    isUser ? "This is your team." : "",
    isLeader ? "Currently leading the bid." : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <figure
      className={`ar-table${isLeader ? " is-leader" : ""}${isUser ? " is-user" : ""}`}
      style={
        {
          "--team": c2,
          "--team-primary": c1,
          "--team-ink": ink,
        } as CSSProperties
      }
      aria-label={label}>
      {isUser && <span className="ar-you">YOU</span>}
      {isLeader && (
        <span className="ar-lead-tag" aria-hidden>
          LEADING
        </span>
      )}

      <div className="ar-table-visual" aria-hidden="true">
        <span className="ar-table-figure ar-table-figure--left" />
        <span className="ar-table-figure ar-table-figure--centre" />
        <span className="ar-table-figure ar-table-figure--right" />
        <span className="ar-table-desk" />
        <span className="ar-table-crest">
          <TeamLogo team={team} size={46} bare />
        </span>
        {isLeader && (
          <span className="ar-table-paddle">
            <span>{team.short}</span>
          </span>
        )}
      </div>

      <figcaption className="ar-table-copy">
        <div className="ar-table-code">{team.short}</div>
        <div className="ar-table-purse">{fmtLakhs(s.purse)}</div>
        <div className="ar-table-meta">
          {s.squadSize}/25 squad <span aria-hidden>·</span> {s.overseas} OS
        </div>
      </figcaption>
    </figure>
  );
}

export function TeamTables({ game, teams }: { game: AuctionState; teams: Team[] }) {
  const leader = game.current?.leader;

  return (
    <section className="ar-floor" aria-label="Franchise team tables">
      <ul className="ar-tables">
        {teams.map((team) => (
          <li key={team.id}>
            <TeamTable
              team={team}
              game={game}
              isLeader={leader === team.id}
              isUser={game.userTeam === team.id}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
