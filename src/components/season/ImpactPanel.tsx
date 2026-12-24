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
import { impactPlayerFitsXI } from "@/lib/season/lineup";
import { skillLabel } from "@/lib/season/ratings";
import { IMPACT_RULES, type MatchState } from "@/lib/season/types";
import { Chip, ImpactBadge, PlayerHead, seasonPlayerTypeLabel, teamOf } from "./shared";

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
  const userXI = match.userIsHome ? match.homeXI : match.awayXI;
  const xiOverseas = userXI.filter((p) => p.overseas).length;
  const initialIncomingId =
    (match.impactPlayer &&
    incomingPool.some((p) => p.id === match.impactPlayer!.id)
      ? match.impactPlayer.id
      : incomingPool[0]?.id) ?? "";
  const [incomingId, setIncomingId] = useState(initialIncomingId);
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
    const nextId =
      (match.impactPlayer &&
      incomingPool.some((p) => p.id === match.impactPlayer!.id)
        ? match.impactPlayer.id
        : incomingPool[0]?.id) ?? "";
    setIncomingId(nextId);
  }, [incomingId, incomingPool, match.impactPlayer]);

  useEffect(() => {
    if (replaceId && candidates.some((p) => p.id === replaceId)) return;
    setReplaceId(suggestedId ?? candidates[0]?.id ?? "");
  }, [candidates, replaceId, suggestedId]);

  const legalSavedImpact =
    match.impactPlayer &&
    (match.impactUsed || impactPlayerFitsXI(userXI, match.impactPlayer))
      ? match.impactPlayer
      : null;
  if (!match.impactUsed && incomingPool.length === 0 && !legalSavedImpact) {
    return (
      <section className='sn-card sn-impact'>
        <div className='sn-card-head'>
          <span>Impact Player</span>
          <Chip tone='muted'>Unavailable</Chip>
        </div>
        <p className='sn-hint'>
          {xiOverseas >= IMPACT_RULES.maxOverseasOnField
            ? "Your XI has 4 overseas players, so only an Indian substitute can be the Impact Player. None of your named substitutes is eligible."
            : "None of your named substitutes is eligible to be the Impact Player."}
        </p>
      </section>
    );
  }

  const incoming =
    incomingPool.find((p) => p.id === incomingId) ??
    incomingPool[0] ??
    legalSavedImpact ??
    null;
  const selected = candidates.find((p) => p.id === replaceId) ?? null;
  const atBreak = match.stage === "break";
  const pending = match.pendingImpact;
  const usedSwap = impactSwapForTeam(match, match.userTeam);
  const battingSlot = usedSwap
    ? userXI.findIndex((p) => p.id === usedSwap.incoming.id)
    : -1;

  const selecting = !match.impactUsed && incomingPool.length > 0 && (canImpact || canQueue);
  const inn = match.innings[match.currentInnings];
  const currentOver = inn
    ? inn.balls <= 0
      ? 0
      : inn.balls % 6 === 0
        ? inn.balls / 6
        : Math.floor(inn.balls / 6) + 1
    : 0;
  const windowLabel = match.impactUsed
    ? "Used"
    : pending
      ? "Queued for the end of the over"
      : canImpact
        ? atBreak
          ? "Legal now · innings break"
          : "Legal now · start, over end or wicket"
        : canQueue
          ? "Queue now · applies at the end of the over"
          : match.currentInnings === 0
            ? "Closed in the first innings"
            : currentOver > IMPACT_RULES.impactCutoffOver
              ? `Closed after over ${IMPACT_RULES.impactCutoffOver}`
              : "Waiting for a legal window";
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
          ? "Bring the Impact Player on now, or during the second innings."
          : ""
        : canQueue
          ? "The over is in progress. Queue the swap for the end of the over."
          : match.currentInnings === 0 && match.stage === "live"
            ? "The first innings XI stays as named. Impact Player comes on in the second innings."
            : `Available in the second innings at the start, the end of an over, or a wicket, until the end of over ${IMPACT_RULES.impactCutoffOver}.`;

  const overseasHint =
    selecting && xiOverseas >= IMPACT_RULES.maxOverseasOnField
      ? "Your XI has 4 overseas players, so only an Indian substitute can be the Impact Player."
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
      <div className='sn-impact-window'>
        <b>{windowLabel}</b>
        <span>
          {match.stage === "live" && match.currentInnings === 1
            ? `Over ${currentOver} of ${IMPACT_RULES.impactCutoffOver} cutoff`
            : match.stage === "break"
              ? "Innings break window is open"
              : "Impact Player is a second-innings substitution"}
        </span>
        {incomingPool.length > 0 && !match.impactUsed && (
          <span>
            Can come on: {incomingPool.map((p) => p.name).join(", ")}
          </span>
        )}
        {selecting && candidates.length > 0 && (
          <span>
            Must go off: one of {candidates.map((p) => p.name).join(", ")}
          </span>
        )}
      </div>
      {selecting && incoming && selected ? (
        <div className='sn-impact-preview' aria-live='polite'>
          <div className='sn-impact-preview-side is-in'>
            <span>Comes on</span>
            <PlayerHead
              playerId={incoming.id}
              teamId={match.userTeam}
              name={incoming.name}
              size={36}
            />
            <b>{incoming.name}</b>
            <small>
              {seasonPlayerTypeLabel(incoming)} · {skillLabel(incoming)}
            </small>
          </div>
          <span className='sn-impact-preview-swap' aria-hidden='true'>
            ⇄
          </span>
          <div className='sn-impact-preview-side is-out'>
            <span>Goes off</span>
            <PlayerHead
              playerId={selected.id}
              teamId={match.userTeam}
              name={selected.name}
              size={36}
            />
            <b>{selected.name}</b>
            <small>
              {seasonPlayerTypeLabel(selected)} · {skillLabel(selected)}
            </small>
          </div>
        </div>
      ) : (
        incoming && (
          <div className='sn-impact-row'>
            <PlayerHead
              playerId={incoming.id}
              teamId={match.userTeam}
              name={incoming.name}
              size={42}
            />
            <div>
              <span className='sn-impact-row-name'>
                <b>{incoming.name}</b>
                {match.impactUsed && <ImpactBadge />}
              </span>
              <small>
                {seasonPlayerTypeLabel(incoming)} · {skillLabel(incoming)} ·{" "}
                {incoming.overseas ? "Overseas" : "Indian"}
              </small>
            </div>
          </div>
        )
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
            <span className='sn-impact-row-name'>
              <b>{usedSwap.outgoing.name}</b>
              <ImpactBadge tone='out' />
            </span>
            <small>
              Went off · {seasonPlayerTypeLabel(usedSwap.outgoing)} ·{" "}
              {skillLabel(usedSwap.outgoing)}
            </small>
          </div>
        </div>
      )}
      {match.impactUsed && !usedSwap?.outgoing && usedSwap?.outgoingName && (
        <p className='sn-hint'>Replaced {usedSwap.outgoingName}.</p>
      )}
      {(hint || overseasHint) && (
        <p className='sn-hint'>
          {hint}
          {hint && overseasHint ? " " : ""}
          {overseasHint}
        </p>
      )}
      {selecting && (
        <>
          <div className='sn-impact-pick'>
            <div className='sn-control-label'>Substitute</div>
            <div
              className='sn-impact-grid'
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
                      size={26}
                    />
                    <span className='sn-impact-opt-info'>
                      <b>{p.name}</b>
                      <small>
                        {seasonPlayerTypeLabel(p)} · {skillLabel(p)}
                        {p.overseas ? " · OS" : ""}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className='sn-impact-pick'>
            <div className='sn-control-label'>Playing XI</div>
            <div
              className='sn-impact-grid'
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
                      size={26}
                    />
                    <span className='sn-impact-opt-info'>
                      <b>{p.name}</b>
                      <small>
                        {seasonPlayerTypeLabel(p)} · {skillLabel(p)}
                        {p.overseas ? " · OS" : ""}
                      </small>
                    </span>
                  </button>
                );
              })}
            </div>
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
                : `Bring on ${incoming.name}`
              : "Activate Impact Player"}
          </button>
        </>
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
      : `${team.short} will bring in an Impact Player from their substitutes at the start of the second innings.`;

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
            <span className='sn-impact-row-name'>
              <b>{impact.name}</b>
              {used && <ImpactBadge />}
            </span>
            <small>
              {team.short} · {seasonPlayerTypeLabel(impact)} · {skillLabel(impact)} ·{" "}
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
            <span className='sn-impact-row-name'>
              <b>{usedSwap.outgoing.name}</b>
              <ImpactBadge tone='out' />
            </span>
            <small>
              Went off · {seasonPlayerTypeLabel(usedSwap.outgoing)} ·{" "}
              {skillLabel(usedSwap.outgoing)}
            </small>
          </div>
        </div>
      )}
      <p className='sn-hint'>{hint}</p>
    </section>
  );
}
