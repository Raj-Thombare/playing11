"use client";

import { useEffect, useMemo, useState } from "react";
import {
  activateImpact,
  canActivateImpact,
  canQueueImpact,
  defaultImpactReplaceId,
  impactIncomingCandidates,
  impactSwapCandidates,
  impactSwapForTeam,
  impactWindow,
  requestImpact,
} from "@/lib/season/engine";
import { ROLE_SHORT } from "@/lib/season/ratings";
import { IMPACT_RULES, type MatchState } from "@/lib/season/types";
import { Chip, PlayerHead, teamOf } from "./shared";

export function ImpactPanel({
  match,
  onApplyMatch,
}: {
  match: MatchState;
  onApplyMatch: (next: MatchState) => void;
}) {
  const incomingPool = useMemo(() => impactIncomingCandidates(match), [match]);
  const canImpact = canActivateImpact(match);
  const canQueue = canQueueImpact(match);
  const windowOpen = !!impactWindow(match);
  const [incomingId, setIncomingId] = useState(
    match.impactPlayer?.id ?? incomingPool[0]?.id ?? ""
  );
  const candidates = useMemo(
    () =>
      impactSwapCandidates(match, incomingId, {
        ignoreWindow: canQueue,
      }),
    [match, incomingId, canQueue]
  );
  const suggestedId = defaultImpactReplaceId(match, incomingId);
  const [replaceId, setReplaceId] = useState(suggestedId ?? "");

  useEffect(() => {
    if (incomingId && incomingPool.some((p) => p.id === incomingId)) return;
    setIncomingId(match.impactPlayer?.id ?? incomingPool[0]?.id ?? "");
  }, [incomingId, incomingPool, match.impactPlayer?.id]);

  useEffect(() => {
    if (replaceId && candidates.some((p) => p.id === replaceId)) return;
    setReplaceId(suggestedId ?? candidates[0]?.id ?? "");
  }, [candidates, replaceId, suggestedId]);

  if (!match.impactUsed && incomingPool.length === 0 && !match.impactPlayer) {
    return null;
  }

  const incoming =
    incomingPool.find((p) => p.id === incomingId) ??
    match.impactPlayer ??
    incomingPool[0] ??
    null;
  const selected = candidates.find((p) => p.id === replaceId) ?? null;
  const atBreak = match.stage === "break";
  const pending = match.pendingImpact;
  const usedSwap = impactSwapForTeam(match, match.userTeam);
  const userXI = match.userIsHome ? match.homeXI : match.awayXI;
  const battingSlot = usedSwap
    ? userXI.findIndex((p) => p.id === usedSwap.incoming.id)
    : -1;

  const hint = match.impactUsed
    ? usedSwap?.outgoingName
      ? `${usedSwap.incoming.name} came on as Impact Player for ${usedSwap.outgoingName}${
          battingSlot >= 0 ? ` and bats at No. ${battingSlot + 1}` : ""
        }. The player who went off cannot return.`
      : "Your Impact Player has entered the match. The player who went off cannot return."
    : pending
      ? "Impact substitution queued — it will be applied at the end of this over."
      : canImpact
        ? atBreak
          ? "Start of the 2nd innings: pick one of your five substitutes and who leaves the Playing XI. If you leave him unused, the default Impact Player comes in automatically."
          : "Choose when to use Impact. Pick a substitute and who leaves the XI at the start of an innings, the end of an over, or the fall of a wicket, up to the end of the 14th over. Openers open, or bat at 3 if two openers are already in; middle-order and lower-middle Impact Players bat in those slots."
        : canQueue
          ? "The over is in progress. Queue the swap and it will happen at the end of the over."
          : "Impact Player can come on at the start of an innings, the end of an over, or the fall of a wicket, and only until the end of the 14th over.";

  const overseasHint =
    incoming?.overseas &&
    (canImpact || canQueue) &&
    candidates.every((p) => p.overseas)
      ? " An overseas substitute can only replace an overseas player while 4 overseas players are already on the field."
      : "";

  return (
    <section
      className={`sn-card sn-impact ${match.impactUsed ? "is-used" : ""}`}>
      <div className='sn-card-head'>
        <span>Impact Player</span>
        {match.impactUsed ? (
          <Chip tone='muted'>Used</Chip>
        ) : pending ? (
          <Chip tone='gold'>Queued</Chip>
        ) : canImpact ? (
          <Chip tone='gold'>Ready</Chip>
        ) : (
          <Chip tone='muted'>Waiting</Chip>
        )}
      </div>
      {incoming && (
        <div className='sn-impact-row'>
          <PlayerHead
            playerId={incoming.id}
            teamId={match.userTeam}
            name={incoming.name}
            size={42}
          />
          <div>
            <b>{incoming.name}</b>
            <small>
              {ROLE_SHORT[incoming.role]} · OVR {incoming.rating} ·{" "}
              {incoming.overseas ? "Overseas" : "Indian"}
            </small>
          </div>
        </div>
      )}
      {match.impactUsed && usedSwap?.outgoing && (
        <div className='sn-impact-row is-out'>
          <PlayerHead
            playerId={usedSwap.outgoing.id}
            teamId={match.userTeam}
            name={usedSwap.outgoing.name}
            size={36}
          />
          <div>
            <b>{usedSwap.outgoing.name}</b>
            <small>
              Went off · {ROLE_SHORT[usedSwap.outgoing.role]} · OVR{" "}
              {usedSwap.outgoing.rating}
            </small>
          </div>
        </div>
      )}
      {match.impactUsed && !usedSwap?.outgoing && usedSwap?.outgoingName && (
        <p className='sn-hint'>Replaced {usedSwap.outgoingName}.</p>
      )}
      <p className='sn-hint'>
        {hint}
        {overseasHint}
      </p>
      {!match.impactUsed && incomingPool.length > 0 && (canImpact || canQueue) && (
        <>
          <div
            className='sn-impact-swap'
            role='group'
            aria-label='Named substitutes who can come on as Impact Player'>
            {incomingPool.map((p) => {
              const isSelected = p.id === incomingId;
              return (
                <button
                  key={p.id}
                  type='button'
                  className={`sn-impact-opt ${isSelected ? "is-selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => setIncomingId(p.id)}>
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
            disabled={!selected || !incoming}
            onClick={() => {
              if (!selected || !incoming) return;
              onApplyMatch(
                windowOpen
                  ? activateImpact(match, selected.id, incoming.id)
                  : requestImpact(match, selected.id, incoming.id)
              );
            }}>
            {selected && incoming
              ? canQueue
                ? `Queue ${incoming.name} for ${selected.name}`
                : `Swap ${incoming.name} in for ${selected.name}`
              : "Activate Impact Player"}
          </button>
        </>
      )}
      {!match.impactUsed && (
        <p className='sn-hint'>
          Cut-off: end of over {IMPACT_RULES.impactCutoffOver}. Not used if a
          match is reduced below {IMPACT_RULES.minOversForImpact} overs a side.
          Super Over uses the XI as it stands — no extra substitution.
        </p>
      )}
    </section>
  );
}

export function OpponentImpactPanel({ match }: { match: MatchState }) {
  const impact = match.opponentImpactPlayer;
  const subs = match.opponentSubstitutes ?? [];
  if (!impact && subs.length === 0) return null;
  const opponent =
    match.userTeam === match.homeTeam ? match.awayTeam : match.homeTeam;
  const team = teamOf(opponent);
  const used = match.opponentImpactUsed;
  const nominated = match.stage === "toss" || match.stage === "ready";
  const usedSwap = impactSwapForTeam(match, opponent);
  const hint = used
    ? usedSwap?.outgoingName
      ? `${team.short}'s Impact Player ${usedSwap.incoming.name} came on for ${usedSwap.outgoingName}.`
      : `${team.short}'s Impact Player has entered the match.`
    : nominated
      ? `${team.short} named ${subs.length || 1} substitute${(subs.length || 1) === 1 ? "" : "s"} and can use one as Impact Player.`
      : `${team.short} will bring in an Impact Player from their substitutes when they bat.`;

  return (
    <section
      className={`sn-card sn-impact ${used ? "is-used" : ""}`}>
      <div className='sn-card-head'>
        <span>Opponent Impact</span>
        {used ? (
          <Chip tone='muted'>Used</Chip>
        ) : (
          <Chip tone='gold'>{nominated ? "Nominated" : "Ready"}</Chip>
        )}
      </div>
      {impact && (
        <div className='sn-impact-row'>
          <PlayerHead
            playerId={impact.id}
            teamId={opponent}
            name={impact.name}
            size={42}
          />
          <div>
            <b>{impact.name}</b>
            <small>
              {team.short} · {ROLE_SHORT[impact.role]} · OVR {impact.rating} ·{" "}
              {impact.overseas ? "Overseas" : "Indian"}
            </small>
          </div>
        </div>
      )}
      {used && usedSwap?.outgoing && (
        <div className='sn-impact-row is-out'>
          <PlayerHead
            playerId={usedSwap.outgoing.id}
            teamId={opponent}
            name={usedSwap.outgoing.name}
            size={36}
          />
          <div>
            <b>{usedSwap.outgoing.name}</b>
            <small>
              Went off · {ROLE_SHORT[usedSwap.outgoing.role]} · OVR{" "}
              {usedSwap.outgoing.rating}
            </small>
          </div>
        </div>
      )}
      <p className='sn-hint'>{hint}</p>
    </section>
  );
}
