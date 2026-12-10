"use client";

import type { Phase } from "@/lib/auctionGame/types";

function roundName(phase: Phase): string {
  if (phase === "accelerated" || phase === "accelerated-choice") return "Accelerated";
  if (phase === "final" || phase === "final-choice") return "Final";
  return "Main";
}

/**
 * Sticky auction header. Progress and the destructive/round controls stay
 * visible while the hall scrolls; the bid and pass actions live beside the
 * player screen instead.
 */
export function AuctionProgressStrip({
  phase,
  phaseLabel,
  roundDone,
  roundTotal,
  progressPct,
  setNo,
  setName,
  nextStar,
  remainingInRound,
  onSkipSet,
  onJumpStar,
  onFinish,
}: {
  phase: Phase;
  phaseLabel: string;
  roundDone: number;
  roundTotal: number;
  progressPct: number;
  setNo?: number;
  setName?: string;
  nextStar?: number;
  remainingInRound: number;
  onSkipSet: () => void;
  onJumpStar: () => void;
  onFinish: () => void;
}) {
  const round = roundName(phase);
  const lot = Math.min(Math.max(roundDone, 1), roundTotal || 1);
  const setLabel = setName ?? (setNo ? `Set ${setNo}` : "Set —");
  const setTitle = setNo ? `Set ${setNo}${setName ? ` · ${setName}` : ""}` : "No set";
  const canSkip = Boolean(setNo) && remainingInRound > 0;

  return (
    <section
      className="ar-topstrip"
      aria-label={`Auction progress and controls — ${phaseLabel}`}>
      <div className="ar-topstrip-main">
        <span className="ar-topstrip-round">{round} round</span>
        <span className="ar-topstrip-lot">
          Lot <b>{roundTotal > 0 ? lot : "—"}</b> of <b>{roundTotal > 0 ? roundTotal : "—"}</b>
        </span>
        <div
          className="ar-topstrip-track"
          role="progressbar"
          aria-label={`${round} round progress`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progressPct)}>
          <div className="ar-topstrip-fill" style={{ width: `${progressPct}%` }} />
        </div>
        <span className="ar-topstrip-set" title={setTitle}>
          {setLabel}
        </span>
      </div>

      <div className="ar-topstrip-actions" aria-label="Auction controls">
        <button
          type="button"
          onClick={onSkipSet}
          disabled={!canSkip}
          title={
            canSkip
              ? `Skip the rest of ${setName ?? `set ${setNo}`}`
              : setNo
                ? "No lots left in this set"
                : "No set to skip"
          }>
          Skip set
        </button>
        <button
          type="button"
          onClick={onJumpStar}
          disabled={!nextStar}
          title={nextStar ? `Jump to starred lot ${nextStar}` : "No starred lot ahead"}>
          Next starred <span aria-hidden>★</span>
        </button>
        <button type="button" onClick={onFinish} className="is-danger">
          Finish auction
        </button>
      </div>
    </section>
  );
}
