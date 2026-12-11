"use client";

import type { Team } from "@/data/teams";
import { fmtLakhs } from "@/lib/auctionGame/engine";
import type { AuctionLot, AuctionState, BidCheck } from "@/lib/auctionGame/types";
import { TeamLogo } from "../TeamLogo";
import type { TablePhase } from "./tablePhase";

function PauseIcon() {
  return (
    <svg viewBox='0 0 16 16' aria-hidden='true' focusable='false'>
      <rect x='3.2' y='2.4' width='3.6' height='11.2' rx='1.1' fill='currentColor' />
      <rect x='9.2' y='2.4' width='3.6' height='11.2' rx='1.1' fill='currentColor' />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox='0 0 16 16' aria-hidden='true' focusable='false'>
      <path d='M4.4 2.6v10.8L13 8z' fill='currentColor' />
    </svg>
  );
}

function SpeedIcon() {
  return (
    <svg viewBox='0 0 16 16' aria-hidden='true' focusable='false'>
      <path d='M1.8 3.2 8 8l-6.2 4.8zM8.2 3.2 14.4 8l-6.2 4.8z' fill='currentColor' />
    </svg>
  );
}

export function BidPanel({
  game,
  lot,
  teams,
  userTeam,
  check,
  tablePhase,
  paused,
  speed,
  onTogglePause,
  onCycleSpeed,
  onBid,
  onPass,
  onNext,
}: {
  game: AuctionState;
  lot: AuctionLot;
  teams: Team[];
  userTeam: Team;
  check: BidCheck;
  tablePhase: TablePhase;
  paused: boolean;
  speed: number;
  onTogglePause: () => void;
  onCycleSpeed: () => void;
  onBid: () => void;
  onPass: () => void;
  onNext: () => void;
}) {
  const current = game.current;
  const isLive = current?.status === "live";
  const isResult = current?.status === "sold" || current?.status === "unsold";
  const userLeading = current?.leader === userTeam.id;
  const userOut = current?.out.includes(userTeam.id) ?? false;
  const leaderTeam = current?.leader ? teams.find((t) => t.id === current.leader) : undefined;
  const price = current?.currentBid || lot.basePrice;
  const hammer =
    current?.status === "sold"
      ? "SOLD"
      : tablePhase === "going2"
        ? "GOING TWICE"
        : tablePhase === "going1"
          ? "GOING ONCE"
          : null;

  return (
    <article
      className={`ar-card ar-card--live ar-bid-panel${paused ? " is-paused" : ""}`}
      aria-labelledby='ar-live-bid-heading'>
      <div className='ar-card-head'>
        <span className='ar-label' id='ar-live-bid-heading'>
          Current bid
        </span>
        <span
          className={`ar-live-badge${paused ? " is-paused" : isLive ? " is-live" : ""}`}>
          {paused ? "Paused" : isLive ? "Live" : "Closed"}
        </span>
      </div>

      <div className='ar-live-amount' aria-live='polite' aria-atomic='true'>
        {fmtLakhs(price)}
      </div>

      <div className='ar-live-sub'>
        {leaderTeam ? (
          <span
            className='ar-leader-chip'
            style={{
              background: `${leaderTeam.c1}55`,
              borderColor: leaderTeam.c2,
              color: leaderTeam.ink,
            }}>
            <TeamLogo team={leaderTeam} size={18} />
            {leaderTeam.name}
          </span>
        ) : (
          <span className='ar-muted'>
            No bids yet <span aria-hidden>·</span> base {fmtLakhs(lot.basePrice)}
          </span>
        )}
        {hammer && <span className='ar-hammer-chip'>{hammer}</span>}
      </div>

      <div className='ar-bid-actions'>
        <button
          type='button'
          onClick={onPass}
          disabled={!isLive || userLeading || userOut}
          title={
            userOut
              ? "You already passed on this player."
              : userLeading
                ? "Wait for the hammer — you cannot pass while leading."
                : "Pass and finish the rest of this lot"
          }
          className='ar-action-btn ar-action-btn--pass'>
          {userOut ? "Passed" : userLeading ? "Wait" : "Pass"}
        </button>

        <button
          type='button'
          onClick={onBid}
          disabled={!check.ok}
          title={!check.ok ? check.reason : undefined}
          aria-describedby={!check.ok && isLive ? "ar-bid-reason" : undefined}
          className='ar-action-btn ar-action-btn--bid'>
          Bid {fmtLakhs(check.amount)}
        </button>
      </div>

      <div className='ar-utility-controls' role='group' aria-label='Auction playback controls'>
        <button
          type='button'
          onClick={onCycleSpeed}
          className={`ar-util-btn${speed > 1 ? " is-on" : ""}`}
          aria-label={`Auction speed ${speed} times. Change speed`}
          title={`Auction speed ${speed}× — tap for ${
            speed === 1 ? "2×" : speed === 2 ? "4×" : "1×"
          }`}>
          <span className='ar-util-icon' aria-hidden='true'>
            <SpeedIcon />
          </span>
          Speed {speed}×
        </button>

        <button
          type='button'
          onClick={onTogglePause}
          className={`ar-util-btn${paused ? " is-on" : ""}`}
          aria-pressed={paused}
          title={paused ? "Resume the auction" : "Pause CPU bidding and auto-advance"}>
          <span className='ar-util-icon' aria-hidden='true'>
            {paused ? <PlayIcon /> : <PauseIcon />}
          </span>
          {paused ? "Resume" : "Pause"}
        </button>
      </div>

      {isLive && !check.ok && (
        <p className='ar-reason' id='ar-bid-reason' role='status' aria-live='polite'>
          {check.reason ?? "This bid is not allowed."}
        </p>
      )}

      {isResult && (
        <div className='ar-result-line'>
          <button type='button' onClick={onNext} className='ar-next-btn'>
            Next player →
          </button>
          <span>{paused ? "Paused" : "Auto-advancing…"}</span>
        </div>
      )}
    </article>
  );
}
