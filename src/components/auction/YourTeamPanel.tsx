"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Player, Team } from "@/data/teams";
import {
  fmtLakhs,
  maxAffordableBid,
  teamSummary,
  type Buy,
} from "@/lib/auctionGame/engine";
import type { AuctionLot, AuctionState } from "@/lib/auctionGame/types";
import { TeamLogo } from "../TeamLogo";
import { SquadPanel } from "./SquadPanel";

export function YourTeamPanel({
  game,
  team,
  lot,
  buys,
  retained,
}: {
  game: AuctionState;
  team: Team;
  lot: AuctionLot;
  buys: Buy[];
  retained: Player[];
}) {
  const [open, setOpen] = useState(false);
  const summary = teamSummary(game, team.id);
  const safeTopBid = maxAffordableBid(game.teams[team.id], lot);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  return (
    <article className="ar-card ar-card--team" aria-labelledby="ar-your-team-heading">
      <div className="ar-card-head">
        <span className="ar-label" id="ar-your-team-heading">
          Your team
        </span>
        <TeamLogo team={team} size={28} bare />
      </div>

      <div className="ar-team-stats">
        <div className="ar-team-stat">
          <span>Purse left</span>
          <b className="is-green">{fmtLakhs(summary.purse)}</b>
        </div>
        <div className="ar-team-stat">
          <span>Open slots</span>
          <b>{summary.slotsLeft}</b>
        </div>
        <div className="ar-team-stat">
          <span>Overseas</span>
          <b>
            {summary.overseas}
            <small>/8</small>
          </b>
        </div>
      </div>

      <p className="ar-team-safe">
        {safeTopBid > 0 ? (
          <>
            Safe top bid on this player: <b>{fmtLakhs(safeTopBid)}</b>. The rest is held back so
            you can reach 18 players.
          </>
        ) : (
          <>
            No safe bid on this player — the purse and 18-player reserve don’t allow another
            signing.
          </>
        )}
      </p>

      <button type="button" onClick={() => setOpen(true)} className="ar-view-squad">
        View my squad <span aria-hidden>→</span>
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="ar-squad-modal"
            role="dialog"
            aria-modal="true"
            aria-label={`${team.name} squad`}>
            <div className="ar-squad-modal-backdrop" aria-hidden onClick={() => setOpen(false)} />
            <div className="ar-squad-modal-panel">
              <div className="ar-squad-modal-head">
                <span>Squad · {team.short}</span>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  autoFocus
                  className="ar-squad-modal-close"
                  aria-label="Close squad">
                  ✕ Close
                </button>
              </div>
              <SquadPanel team={team} game={game} buys={buys} retained={retained} />
            </div>
          </div>,
          document.body
        )}
    </article>
  );
}
