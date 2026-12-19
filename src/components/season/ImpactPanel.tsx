"use client";

import { useEffect, useMemo, useState } from "react";
import {
  activateImpact,
  canActivateImpact,
  defaultImpactReplaceId,
  impactSwapCandidates,
} from "@/lib/season/engine";
import { ROLE_SHORT } from "@/lib/season/ratings";
import type { MatchState } from "@/lib/season/types";
import { Chip, PlayerHead } from "./shared";

export function ImpactPanel({
  match,
  onApplyMatch,
}: {
  match: MatchState;
  onApplyMatch: (next: MatchState) => void;
}) {
  const impact = match.impactPlayer;
  const canImpact = canActivateImpact(match);
  const candidates = useMemo(() => impactSwapCandidates(match), [match]);
  const suggestedId = defaultImpactReplaceId(match);
  const [replaceId, setReplaceId] = useState(suggestedId ?? "");

  useEffect(() => {
    if (replaceId && candidates.some((p) => p.id === replaceId)) return;
    setReplaceId(suggestedId ?? candidates[0]?.id ?? "");
  }, [candidates, replaceId, suggestedId]);

  if (!impact) return null;

  const userIsBatting =
    match.stage === "live" &&
    match.innings[match.currentInnings]?.battingTeam === match.userTeam;
  const atBreak = match.stage === "break";
  const selected = candidates.find((p) => p.id === replaceId) ?? null;

  const hint = match.impactUsed
    ? "Your Impact Player has entered the match."
    : canImpact
      ? atBreak
        ? "Pick who leaves the Playing XI. Starting the 2nd innings also brings the Impact Player in automatically."
        : userIsBatting
          ? "Pick a batter yet to come in. The Impact Player takes that batting slot."
          : "Pick who leaves the Playing XI. The Impact Player can bowl straight away."
      : atBreak
        ? "Impact Player cannot be activated right now."
        : userIsBatting
          ? "No batter left who can be swapped for the Impact Player."
          : "Impact Player cannot be activated right now.";
  const overseasHint =
    impact.overseas && canImpact && candidates.every((p) => p.overseas)
      ? " Playing XI already has 4 overseas players, so an overseas player must leave."
      : "";

  return (
    <section
      className={`sn-card sn-impact ${match.impactUsed ? "is-used" : ""}`}>
      <div className='sn-card-head'>
        <span>Impact Player</span>
        {match.impactUsed ? (
          <Chip tone='muted'>Used</Chip>
        ) : canImpact ? (
          <Chip tone='gold'>Ready</Chip>
        ) : (
          <Chip tone='muted'>Waiting</Chip>
        )}
      </div>
      <div className='sn-impact-row'>
        <PlayerHead
          playerId={impact.id}
          teamId={match.userTeam}
          name={impact.name}
          size={42}
        />
        <div>
          <b>{impact.name}</b>
          <small>
            {ROLE_SHORT[impact.role]} · OVR {impact.rating} ·{" "}
            {impact.overseas ? "Overseas" : "Indian"}
          </small>
        </div>
      </div>
      <p className='sn-hint'>
        {hint}
        {overseasHint}
      </p>
      {canImpact && (
        <>
          <div
            className='sn-impact-swap'
            role='group'
            aria-label='Playing XI players who can be swapped out'>
            {candidates.map((p) => {
              const isSelected = p.id === replaceId;
              return (
                <button
                  key={p.id}
                  type='button'
                  className={`sn-impact-opt ${isSelected ? "is-selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => setReplaceId(p.id)}>
                  <PlayerHead
                    playerId={p.id}
                    teamId={match.userTeam}
                    name={p.name}
                    size={28}
                  />
                  <span className='sn-impact-opt-info'>
                    <b>{p.name}</b>
                    <small>
                      {ROLE_SHORT[p.role]} · OVR {p.rating}
                      {p.overseas ? " · OS" : ""}
                    </small>
                  </span>
                  <span className='sn-impact-opt-mark' aria-hidden='true'>
                    {isSelected ? "●" : ""}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type='button'
            className='sn-btn is-gold is-block'
            disabled={!selected}
            onClick={() =>
              selected && onApplyMatch(activateImpact(match, selected.id))
            }>
            {selected
              ? `Swap in for ${selected.name}`
              : "Activate Impact Player"}
          </button>
        </>
      )}
    </section>
  );
}
