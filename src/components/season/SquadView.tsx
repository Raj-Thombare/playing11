"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Player } from "@/data/teams";
import { fmtPrice } from "@/lib/xi";
import {
  activeSquad,
  bestImpactPlayer,
  defaultSubstituteIds,
  defaultUserLineup,
  fullSquad,
  impactPlayerFitsXI,
  xiHasWicketkeeper,
  impactSwapKeepsOverseasCap,
  overseasCount,
  resolveUserLineup,
  validateLineup,
} from "@/lib/season/lineup";
import { playerRating, skillLabel } from "@/lib/season/ratings";
import {
  conditionLabel,
  injuredIdsForTeam,
  nextUserFixture,
  teamInjuries,
} from "@/lib/season/season";
import {
  IMPACT_RULES,
  type SeasonState,
  type UserLineup,
} from "@/lib/season/types";
import { Chip, PlayerHead, ROLE_CHIP, SectionHead, SkillBadge, seasonPlayerTypeLabel, teamOf } from "./shared";

type LineupSlot = string | null;

function slotsFromOrder(order: string[]): LineupSlot[] {
  return Array.from({ length: 11 }, (_, i) => order[i] ?? null);
}

interface LineupDraft {
  slots: LineupSlot[];
  impactId: string | null;
  substituteIds?: string[];
}

export function SquadView({
  season,
  onSave,
  onGoMatch,
  onDirtyChange,
  focusPlayerId,
}: {
  season: SeasonState;
  onSave: (lineup: UserLineup) => void;
  onGoMatch?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  focusPlayerId?: string | null;
}) {
  const teamId = season.userTeam;
  const team = teamOf(teamId);
  const postToss = season.activeMatch?.stage === "ready";
  const locked = !!season.activeMatch && !postToss;

  const injured = injuredIdsForTeam(season, teamId);
  const pool = activeSquad(teamId, injured);
  const byId = useMemo(() => new Map(pool.map((p) => [p.id, p])), [pool]);
  const savedResolved = resolveUserLineup(teamId, season.lineup, injured);
  const seasonInjuries = teamInjuries(season, teamId);
  const dataUnavailable = fullSquad(teamId).filter(
    (p) => p.status === "injured" && !injured.includes(p.id)
  );
  const signature = `${season.lineup.order.join(",")}|${season.lineup.impactId ?? ""}|${(season.lineup.substituteIds ?? []).join(",")}|${injured.join(",")}`;

  const [draft, setDraft] = useState<LineupDraft>({
    slots: slotsFromOrder(savedResolved.lineup.order),
    impactId: savedResolved.lineup.impactId,
    substituteIds: [...(savedResolved.lineup.substituteIds ?? [])],
  });
  const [pendingSwap, setPendingSwap] = useState<string | null>(null);
  const [pendingImpactSwap, setPendingImpactSwap] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropIdx, setDropIdx] = useState<number | "bench" | null>(null);
  const flashTimer = useRef<number | null>(null);

  useEffect(() => {
    const resolved = resolveUserLineup(
      teamId,
      season.lineup,
      injuredIdsForTeam(season, teamId)
    );
    setDraft({
      slots: slotsFromOrder(resolved.lineup.order),
      impactId: resolved.lineup.impactId,
      substituteIds: [...(resolved.lineup.substituteIds ?? [])],
    });
    setPendingSwap(null);
    setPendingImpactSwap(false);
    // Only re-sync when the saved lineup or injury list actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  useEffect(() => {
    return () => {
      if (flashTimer.current) window.clearTimeout(flashTimer.current);
    };
  }, []);

  const order = draft.slots.filter((id): id is string => !!id);
  const players = order
    .map((id) => byId.get(id))
    .filter((p): p is Player => !!p);
  const validation = validateLineup(players);
  const dirty =
    order.join(",") !== season.lineup.order.join(",") ||
    draft.impactId !== (season.lineup.impactId ?? null) ||
    (draft.substituteIds ?? []).join(",") !==
      (season.lineup.substituteIds ?? savedResolved.lineup.substituteIds ?? []).join(",");

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const bench = pool
    .filter((p) => !order.includes(p.id))
    .sort(
      (a, b) =>
        playerRating(b) - playerRating(a) || a.name.localeCompare(b.name)
    );

  function withImpact(action: {
    slots: LineupSlot[];
    impactId: string | null;
    substituteIds?: string[];
  }): LineupDraft {
    const actionOrder = action.slots.filter((id): id is string => !!id);
    const inXI = new Set(actionOrder);
    const xiPlayers = actionOrder
      .map((id) => byId.get(id))
      .filter((p): p is Player => !!p);
    const xiOverseas = overseasCount(xiPlayers);
    let substituteIds = (action.substituteIds ?? draft.substituteIds ?? []).filter(
      (id) => {
        const p = byId.get(id);
        if (!p || inXI.has(id)) return false;
        if (p.role === "WK" && xiHasWicketkeeper(xiPlayers)) return false;
        return true;
      }
    );
    if (substituteIds.length < IMPACT_RULES.maxSubstitutes) {
      const filled = defaultSubstituteIds(
        pool,
        [...inXI, ...substituteIds],
        xiOverseas,
        action.impactId
      );
      for (const id of filled) {
        if (substituteIds.length >= IMPACT_RULES.maxSubstitutes) break;
        if (!substituteIds.includes(id)) substituteIds.push(id);
      }
    }
    substituteIds = substituteIds.slice(0, IMPACT_RULES.maxSubstitutes);
    const current =
      action.impactId && substituteIds.includes(action.impactId)
        ? byId.get(action.impactId)
        : undefined;
    let impactId =
      current && impactPlayerFitsXI(xiPlayers, current) ? current.id : null;
    if (!impactId) {
      impactId =
        substituteIds.find((id) => {
          const p = byId.get(id);
          return !!p && impactPlayerFitsXI(xiPlayers, p);
        }) ??
        bestImpactPlayer(pool, actionOrder, xiOverseas)?.id ??
        null;
    }
    if (impactId && !substituteIds.includes(impactId)) {
      substituteIds = [impactId, ...substituteIds].slice(
        0,
        IMPACT_RULES.maxSubstitutes
      );
    }
    return { slots: action.slots, impactId, substituteIds };
  }

  const move = (idx: number, dir: -1 | 1) => {
    if (locked || !draft.slots[idx]) return;
    const j = idx + dir;
    if (j < 0 || j >= draft.slots.length) return;
    const slots = [...draft.slots];
    [slots[idx], slots[j]] = [slots[j], slots[idx]];
    setDraft(
      withImpact({
        slots,
        impactId: draft.impactId,
        substituteIds: draft.substituteIds,
      })
    );
  };

  const removeAt = (idx: number) => {
    if (locked || !draft.slots[idx]) return;
    const slots = [...draft.slots];
    slots[idx] = null;
    setDraft(
      withImpact({
        slots,
        impactId: draft.impactId,
        substituteIds: draft.substituteIds,
      })
    );
    setPendingSwap(null);
    setPendingImpactSwap(false);
  };

  const dropOnSlot = (idx: number, id: string) => {
    if (locked) return;
    const fromIdx = draft.slots.indexOf(id);
    const slots = [...draft.slots];
    if (fromIdx >= 0) {
      const swap = slots[idx];
      slots[idx] = id;
      slots[fromIdx] = swap;
      setDraft(
        withImpact({
          slots,
          impactId: draft.impactId,
          substituteIds: draft.substituteIds,
        })
      );
    } else if (!slots[idx]) {
      slots[idx] = id;
      setDraft(
        withImpact({
          slots,
          impactId: draft.impactId === id ? null : draft.impactId,
          substituteIds: (draft.substituteIds ?? []).filter((sid) => sid !== id),
        })
      );
    } else {
      swapIn(id, idx);
    }
    setPendingSwap(null);
    setPendingImpactSwap(false);
    setDragId(null);
    setDropIdx(null);
  };

  const dropOnBench = (id: string) => {
    if (locked) return;
    const idx = draft.slots.indexOf(id);
    if (idx >= 0) removeAt(idx);
    setDragId(null);
    setDropIdx(null);
  };

  const swapIn = (benchId: string, xiIdx: number) => {
    if (locked || !draft.slots[xiIdx]) return;
    const slots = [...draft.slots];
    slots[xiIdx] = benchId;
    setDraft(
      withImpact({
        slots,
        impactId: draft.impactId === benchId ? null : draft.impactId,
        substituteIds: (draft.substituteIds ?? []).filter((id) => id !== benchId),
      })
    );
    setPendingSwap(null);
    setPendingImpactSwap(false);
  };

  const canSwapImpactWith = (xiIdx: number) => {
    const impact = draft.impactId ? byId.get(draft.impactId) : undefined;
    const outgoingId = draft.slots[xiIdx];
    const outgoing = outgoingId ? byId.get(outgoingId) : undefined;
    if (!impact || !outgoing) return false;
    return impactSwapKeepsOverseasCap(players, outgoing, impact);
  };

  const swapImpactWith = (xiIdx: number) => {
    if (locked || !canSwapImpactWith(xiIdx) || !draft.impactId) return;
    const outgoingId = draft.slots[xiIdx];
    if (!outgoingId) return;
    const slots = [...draft.slots];
    slots[xiIdx] = draft.impactId;
    const substituteIds = (draft.substituteIds ?? []).map((id) =>
      id === draft.impactId ? outgoingId : id
    );
    if (!substituteIds.includes(outgoingId)) substituteIds.unshift(outgoingId);
    setDraft({
      slots,
      impactId: outgoingId,
      substituteIds: substituteIds.slice(0, IMPACT_RULES.maxSubstitutes),
    });
    setPendingSwap(null);
    setPendingImpactSwap(false);
  };

  const benchAction = (id: string) => {
    if (locked) return;
    const emptyIdx = draft.slots.findIndex((slot) => slot === null);
    if (emptyIdx >= 0) {
      const slots = [...draft.slots];
      slots[emptyIdx] = id;
      setDraft(
        withImpact({
          slots,
          impactId: draft.impactId === id ? null : draft.impactId,
          substituteIds: (draft.substituteIds ?? []).filter((sid) => sid !== id),
        })
      );
      setPendingSwap(null);
      setPendingImpactSwap(false);
      return;
    }
    setPendingImpactSwap(false);
    setPendingSwap((prev) => (prev === id ? null : id));
  };

  const autoPick = () => {
    if (locked) return;
    const next = defaultUserLineup(
      teamId,
      injured,
      nextUserFixture(season)?.venue
    );
    setDraft({
      slots: slotsFromOrder(next.order),
      impactId: next.impactId,
      substituteIds: [...(next.substituteIds ?? [])],
    });
    setPendingSwap(null);
    setPendingImpactSwap(false);
  };

  const resetDraft = () => {
    if (locked) return;
    setDraft({
      slots: slotsFromOrder(savedResolved.lineup.order),
      impactId: savedResolved.lineup.impactId,
      substituteIds: [...(savedResolved.lineup.substituteIds ?? [])],
    });
    setPendingSwap(null);
    setPendingImpactSwap(false);
  };

  const nominateImpact = (id: string) => {
    if (locked || order.includes(id)) return;
    const pick = byId.get(id);
    if (!pick || !impactPlayerFitsXI(players, pick)) return;
    const substituteIds = [...(draft.substituteIds ?? [])];
    if (!substituteIds.includes(id)) {
      if (substituteIds.length >= IMPACT_RULES.maxSubstitutes) substituteIds.pop();
      substituteIds.unshift(id);
    }
    setDraft({
      slots: [...draft.slots],
      impactId: id,
      substituteIds,
    });
    setPendingImpactSwap(false);
  };

  const toggleSubstitute = (id: string) => {
    if (locked || order.includes(id)) return;
    const pick = byId.get(id);
    if (pick?.role === "WK" && xiHasWicketkeeper(players)) return;
    const current = [...(draft.substituteIds ?? [])];
    let substituteIds: string[];
    if (current.includes(id)) {
      substituteIds = current.filter((sid) => sid !== id);
    } else {
      // If five substitutes are already named, swap the new pick in for the
      // last non-impact substitute so any bench player can be chosen in one click.
      const next = [...current];
      if (next.length >= IMPACT_RULES.maxSubstitutes) {
        let replaceIdx = -1;
        for (let i = next.length - 1; i >= 0; i--) {
          if (next[i] !== draft.impactId) {
            replaceIdx = i;
            break;
          }
        }
        if (replaceIdx < 0) replaceIdx = next.length - 1;
        if (replaceIdx >= 0) next.splice(replaceIdx, 1);
      }
      substituteIds = [...next, id];
    }
    let impactId =
      draft.impactId && substituteIds.includes(draft.impactId)
        ? draft.impactId
        : null;
    const currentImpact = impactId ? byId.get(impactId) : undefined;
    if (!currentImpact || !impactPlayerFitsXI(players, currentImpact)) {
      impactId =
        substituteIds.find((sid) => {
          const p = byId.get(sid);
          return !!p && impactPlayerFitsXI(players, p);
        }) ?? null;
    }
    setDraft({
      slots: [...draft.slots],
      impactId,
      substituteIds,
    });
    setPendingImpactSwap(false);
  };

  const impactPick = draft.impactId ? byId.get(draft.impactId) : undefined;
  const impactLegal = impactPlayerFitsXI(players, impactPick);
  const xiOverseas = overseasCount(players);
  const substituteIds = draft.substituteIds ?? [];
  const keeperInXI = xiHasWicketkeeper(players);
  const eligibleBench = bench.filter(
    (p) => !(keeperInXI && p.role === "WK")
  );
  const substitutesReady =
    substituteIds.length ===
    Math.min(IMPACT_RULES.maxSubstitutes, eligibleBench.length);

  const save = () => {
    if (
      locked ||
      !validation.valid ||
      !impactLegal ||
      !substitutesReady ||
      !dirty
    )
      return;
    onSave({
      order: [...order],
      impactId: draft.impactId,
      substituteIds: [...(draft.substituteIds ?? [])],
    });
    setFlash(
      postToss
        ? "Lineup saved — this XI and Impact Player will start the match."
        : "Lineup saved — this is your XI for matchday."
    );
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 3400);
  };

  const pendingPlayer = pendingSwap ? byId.get(pendingSwap) : undefined;

  return (
    <div className='sn-squad anim-up'>
      <SectionHead
        kicker='Team management'
        title={`${team.name} · Squad & XI`}
        right={
          <>
            <Chip tone='blue'>{pool.length} available</Chip>
            <Chip tone={seasonInjuries.length ? "red" : "green"}>
              {seasonInjuries.length
                ? `${seasonInjuries.length} injured`
                : "Treatment room empty"}
            </Chip>
            <Chip tone='muted'>Captain: {team.captain ?? "TBA"}</Chip>
          </>
        }
      />

      {locked && (
        <div className='sn-alert is-info'>
          <span className='sn-alert-icon' aria-hidden='true'>
            🔒
          </span>
          <div>
            <b>Matchday in progress — your XI is locked</b>
            <span>
              Finish the current match before changing your batting order,
              bench or substitutes.
            </span>
          </div>
          {onGoMatch && (
            <button type='button' className='sn-text-btn' onClick={onGoMatch}>
              Back to match →
            </button>
          )}
        </div>
      )}

      {postToss && (
        <div className='sn-alert is-info'>
          <span className='sn-alert-icon' aria-hidden='true'>
            🪙
          </span>
          <div>
            <b>Toss complete — you can still change the XI</b>
            <span>
              Reorder the batting line-up, swap players in or out, name the
              five substitutes, and pick who comes on as Impact Player. Save
              before the first ball.
            </span>
          </div>
        </div>
      )}

      {!locked && savedResolved.changed && savedResolved.notes.length > 0 && (
        <div className='sn-alert is-info'>
          <span className='sn-alert-icon' aria-hidden='true'>
            🩹
          </span>
          <div>
            <b>Lineup auto-repaired for availability</b>
            <span>{savedResolved.notes.join(" ")}</span>
          </div>
        </div>
      )}

      {flash && (
        <div className='sn-toast' role='status'>
          <span aria-hidden='true'>✓</span> {flash}
        </div>
      )}

      <div className='sn-squad-grid'>
        <div className='sn-squad-main'>
          <section className='sn-card sn-lineup-card'>
            <div className='sn-card-head'>
              <span>Batting order · Playing XI</span>
              <span className='sn-muted'>
                {players.length}/11 selected · {validation.overseas}/4 overseas
              </span>
            </div>

            {pendingSwap && pendingPlayer && (
              <div className='sn-swap-banner' role='status'>
                <span>
                  Bringing in <b>{pendingPlayer.name}</b> — choose the player he
                  replaces in the XI.
                </span>
                <button
                  type='button'
                  className='sn-text-btn'
                  onClick={() => setPendingSwap(null)}>
                  Cancel swap
                </button>
              </div>
            )}

            {pendingImpactSwap && impactPick && (
              <div className='sn-swap-banner' role='status'>
                <span>
                  Swapping Impact Player <b>{impactPick.name}</b> into the XI —
                  choose who he replaces.
                </span>
                <button
                  type='button'
                  className='sn-text-btn'
                  onClick={() => setPendingImpactSwap(false)}>
                  Cancel swap
                </button>
              </div>
            )}

            <ol className='sn-lineup-list'>
              {draft.slots.map((id, idx) => {
                const p = id ? byId.get(id) : undefined;
                if (!p) {
                  return (
                    <li
                      key={`empty-${idx}`}
                      className={`sn-lineup-row is-empty ${
                        dropIdx === idx ? "is-drop" : ""
                      }`}
                      aria-label={`Empty batting slot ${idx + 1}`}
                      onDragOver={(e) => {
                        if (locked || !dragId) return;
                        e.preventDefault();
                        setDropIdx(idx);
                      }}
                      onDragLeave={() => setDropIdx((cur) => (cur === idx ? null : cur))}
                      onDrop={(e) => {
                        e.preventDefault();
                        const dropped = e.dataTransfer.getData("text/plain") || dragId;
                        if (dropped) dropOnSlot(idx, dropped);
                      }}>
                      <span className='sn-order-num'>{idx + 1}</span>
                      <span className='sn-empty-slot-text'>
                        Empty slot — drop a player here or add from the bench
                      </span>
                    </li>
                  );
                }
                const isCaptain = team.captain === p.name;
                return (
                  <li
                    key={p.id}
                    draggable={!locked}
                    className={`sn-lineup-row ${
                      pendingSwap || pendingImpactSwap ? "is-swap-target" : ""
                    } ${dragId === p.id ? "is-dragging" : ""} ${
                      dropIdx === idx ? "is-drop" : ""
                    } ${focusPlayerId === p.id ? "is-focus" : ""}`}
                    onDragStart={(e) => {
                      if (locked) return;
                      e.dataTransfer.setData("text/plain", p.id);
                      e.dataTransfer.effectAllowed = "move";
                      setDragId(p.id);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setDropIdx(null);
                    }}
                    onDragOver={(e) => {
                      if (locked || !dragId) return;
                      e.preventDefault();
                      setDropIdx(idx);
                    }}
                    onDragLeave={() => setDropIdx((cur) => (cur === idx ? null : cur))}
                    onDrop={(e) => {
                      e.preventDefault();
                      const dropped = e.dataTransfer.getData("text/plain") || dragId;
                      if (dropped) dropOnSlot(idx, dropped);
                    }}>
                    <span className='sn-order-num'>{idx + 1}</span>
                    <PlayerHead
                      playerId={p.id}
                      teamId={teamId}
                      name={p.name}
                      size={38}
                    />
                    <div className='sn-player-cell'>
                      <div className='sn-player-name'>
                        {p.name}
                        {isCaptain && <em className='sn-cap-tag'>C</em>}
                        {p.overseas && (
                          <span className='sn-overseas' title={`Overseas · ${p.country}`}>
                            ✈
                          </span>
                        )}
                      </div>
                      <div className='sn-player-meta'>
                        <span className={`sn-role-chip is-${p.role.toLowerCase()}`}>
                          {ROLE_CHIP[p.role]}
                        </span>
                        <span>{seasonPlayerTypeLabel(p)}</span>
                        <span>{fmtPrice(p.price)}</span>
                        <span className='sn-hide-xs'>· {p.country}</span>
                        <span className='sn-formchip'>
                          {conditionLabel(season.playerCondition?.[p.id])}
                        </span>
                        {p.role === "AR" && (
                          <span className='sn-skill-split'>{skillLabel(p)}</span>
                        )}
                      </div>
                    </div>
                    <SkillBadge player={p} />
                    {pendingSwap ? (
                      <button
                        type='button'
                        className='sn-btn is-gold is-sm sn-swap-here'
                        disabled={locked}
                        onClick={() => swapIn(pendingSwap, idx)}>
                        Swap here
                      </button>
                    ) : pendingImpactSwap ? (
                      <button
                        type='button'
                        className='sn-btn is-gold is-sm sn-swap-here'
                        disabled={locked || !canSwapImpactWith(idx)}
                        title={
                          canSwapImpactWith(idx)
                            ? `Swap ${p.name} with the Impact Player`
                            : "An overseas Impact Player is not allowed when the XI has 4 overseas players"
                        }
                        onClick={() => swapImpactWith(idx)}>
                        Swap here
                      </button>
                    ) : (
                      <div className='sn-row-actions'>
                        <button
                          type='button'
                          className='sn-icon-btn'
                          aria-label={`Move ${p.name} up the order`}
                          title='Move up'
                          disabled={locked || idx === 0}
                          onClick={() => move(idx, -1)}>
                          ↑
                        </button>
                        <button
                          type='button'
                          className='sn-icon-btn'
                          aria-label={`Move ${p.name} down the order`}
                          title='Move down'
                          disabled={locked || idx === draft.slots.length - 1}
                          onClick={() => move(idx, 1)}>
                          ↓
                        </button>
                        <button
                          type='button'
                          className='sn-icon-btn is-danger'
                          aria-label={`Remove ${p.name} from the XI`}
                          title='Move to bench'
                          disabled={locked}
                          onClick={() => removeAt(idx)}>
                          ✕
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>

            {impactPick && (
              <div
                className={`sn-lineup-row sn-lineup-impact ${
                  pendingImpactSwap ? "is-swap-target" : ""
                }`}>
                <span className='sn-order-num is-impact'>IP</span>
                <PlayerHead
                  playerId={impactPick.id}
                  teamId={teamId}
                  name={impactPick.name}
                  size={38}
                />
                <div className='sn-player-cell'>
                  <div className='sn-player-name'>
                    {impactPick.name}
                    {impactPick.overseas && (
                      <span
                        className='sn-overseas'
                        title={`Overseas · ${impactPick.country}`}>
                        ✈
                      </span>
                    )}
                    <span className='sn-impact-tag'>IMPACT</span>
                  </div>
                  <div className='sn-player-meta'>
                    <span
                      className={`sn-role-chip is-${impactPick.role.toLowerCase()}`}>
                      {ROLE_CHIP[impactPick.role]}
                    </span>
                    <span>{seasonPlayerTypeLabel(impactPick)}</span>
                    <span>{fmtPrice(impactPick.price)}</span>
                    <span className='sn-hide-xs'>· {impactPick.country}</span>
                    <span className='sn-formchip'>
                      {conditionLabel(season.playerCondition?.[impactPick.id])}
                    </span>
                    {impactPick.role === "AR" && (
                      <span className='sn-skill-split'>{skillLabel(impactPick)}</span>
                    )}
                  </div>
                </div>
                <SkillBadge player={impactPick} />
                {pendingImpactSwap ? (
                  <button
                    type='button'
                    className='sn-btn is-ghost is-sm'
                    onClick={() => setPendingImpactSwap(false)}>
                    Cancel
                  </button>
                ) : (
                  <button
                    type='button'
                    className='sn-btn is-gold is-sm'
                    disabled={locked || order.length < 11}
                    onClick={() => {
                      setPendingSwap(null);
                      setPendingImpactSwap(true);
                    }}>
                    Swap with XI
                  </button>
                )}
              </div>
            )}

            <div className='sn-save-bar'>
              <div className='sn-checks' aria-label='XI rules'>
                {validation.count.map((c) => (
                  <span
                    key={c.key}
                    className={`sn-check ${c.ok ? "is-ok" : "is-bad"}`}
                    title={c.detail}>
                    <i aria-hidden='true'>{c.ok ? "✓" : "✕"}</i>
                    {c.label}
                  </span>
                ))}
              </div>
              <div className='sn-save-actions'>
                <button
                  type='button'
                  className='sn-btn is-ghost is-sm'
                  disabled={locked}
                  onClick={autoPick}>
                  Auto-pick best XI
                </button>
                <button
                  type='button'
                  className='sn-btn is-ghost is-sm'
                  disabled={locked || !dirty}
                  onClick={resetDraft}>
                  Reset
                </button>
                <button
                  type='button'
                  className='sn-btn is-primary'
                  disabled={
                    locked ||
                    !validation.valid ||
                    !impactLegal ||
                    !substitutesReady ||
                    !dirty
                  }
                  onClick={save}>
                  {dirty ? "Save lineup" : "Lineup saved"}
                </button>
              </div>
              {!validation.valid && (
                <p className='sn-validation-msg'>
                  Fix the highlighted rules above to save your XI.
                </p>
              )}
              {validation.valid && !impactLegal && (
                <p className='sn-validation-msg'>
                  With 4 overseas players in the XI, only an Indian substitute
                  can be the Impact Player.
                </p>
              )}
              {validation.valid && !substitutesReady && (
                <p className='sn-validation-msg'>
                  Name {Math.min(IMPACT_RULES.maxSubstitutes, eligibleBench.length)}{" "}
                  substitutes with the Playing XI.
                </p>
              )}
            </div>
          </section>

          <section className='sn-card sn-impact-card'>
            <div className='sn-card-head'>
              <span>Substitutes · Impact Player</span>
              <Chip tone={substitutesReady ? "gold" : "muted"}>
                {substituteIds.length}/{Math.min(IMPACT_RULES.maxSubstitutes, eligibleBench.length)} named
              </Chip>
            </div>
            <p className='sn-hint'>
              Name five substitutes with the Playing XI. Keep the
              wicketkeeper in the XI — a backup keeper stays on the bench.
              The first innings uses that XI, with the extra batter or bowler
              for the toss. In the second innings you can bring on one
              substitute as the
              Impact Player. He can bat and bowl a full quota, and the player
              who goes off cannot return. The swap is allowed at the innings
              break, the start of the second innings, the end of an over, or
              the fall of a wicket, and must happen by the end of the 14th
              over. Click a bench player to name him as a substitute, then
              click again to make him the default Impact Player. Once five are
              named, click another bench player to swap him in for the last
              substitute. Use{" "}
              <b>Swap with XI</b> in the batting order to put the default
              Impact Player into the Playing XI before the match.
            </p>
            {xiOverseas >= 4 && (
              <p className='sn-hint'>
                The Playing XI has 4 overseas players, so only an Indian
                substitute can be the Impact Player. Overseas substitutes are
                blocked from the Impact role.
              </p>
            )}
            {bench.length === 0 ? (
              <p className='sn-hint'>
                No available bench players — free a spot in the XI to name
                substitutes.
              </p>
            ) : (
              <div className='sn-impact-grid' role='group' aria-label='Substitute candidates'>
                {eligibleBench.map((p) => {
                  const named = substituteIds.includes(p.id);
                  const preferred = draft.impactId === p.id;
                  const eligibleAsImpact = impactPlayerFitsXI(players, p);
                  const full =
                    substituteIds.length >= IMPACT_RULES.maxSubstitutes;
                  return (
                    <button
                      key={p.id}
                      type='button'
                      className={`sn-impact-opt ${named ? "is-selected" : ""}`}
                      aria-pressed={named}
                      disabled={locked}
                      title={
                        named
                          ? preferred
                            ? "Remove from substitutes"
                            : !eligibleAsImpact
                              ? "Overseas substitutes cannot be the Impact Player when the XI has 4 overseas — click to remove from substitutes"
                              : "Make default Impact Player"
                          : full
                            ? "Name as a substitute (replaces the last named substitute)"
                            : "Name as a substitute"
                      }
                      onClick={() => {
                        if (!named) toggleSubstitute(p.id);
                        else if (preferred || !eligibleAsImpact)
                          toggleSubstitute(p.id);
                        else nominateImpact(p.id);
                      }}>
                      <PlayerHead
                        playerId={p.id}
                        teamId={teamId}
                        name={p.name}
                        size={34}
                      />
                      <span className='sn-impact-opt-info'>
                        <b>{p.name}</b>
                        <small>
                          {ROLE_CHIP[p.role]} · {seasonPlayerTypeLabel(p)} · {fmtPrice(p.price)}
                          {preferred
                            ? " · Default Impact"
                            : named
                              ? eligibleAsImpact
                                ? " · Sub"
                                : " · Sub (Impact blocked)"
                              : ""}
                        </small>
                      </span>
                      <SkillBadge player={p} />
                      <span className='sn-impact-opt-mark' aria-hidden='true'>
                        {preferred ? "★" : named ? "☆" : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside className='sn-squad-side'>
          <section className='sn-card'>
            <div className='sn-card-head'>
              <span>Available bench</span>
              <span className='sn-muted'>{bench.length} players</span>
            </div>
            <div
              className={`sn-bench-list ${dropIdx === "bench" ? "is-drop" : ""}`}
              onDragOver={(e) => {
                if (locked || !dragId) return;
                e.preventDefault();
                setDropIdx("bench");
              }}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer.getData("text/plain") || dragId;
                if (dropped) dropOnBench(dropped);
              }}>
              {bench.map((p) => (
                <div
                  key={p.id}
                  draggable={!locked}
                  className={`sn-bench-row ${dragId === p.id ? "is-dragging" : ""} ${
                    focusPlayerId === p.id ? "is-focus" : ""
                  }`}
                  onDragStart={(e) => {
                    if (locked) return;
                    e.dataTransfer.setData("text/plain", p.id);
                    e.dataTransfer.effectAllowed = "move";
                    setDragId(p.id);
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setDropIdx(null);
                  }}>
                  <PlayerHead
                    playerId={p.id}
                    teamId={teamId}
                    name={p.name}
                    size={36}
                  />
                  <div className='sn-bench-info'>
                    <b>
                      {p.name}
                      {draft.impactId === p.id && (
                        <span className='sn-impact-tag'>IMPACT</span>
                      )}
                      {draft.impactId !== p.id &&
                        (draft.substituteIds ?? []).includes(p.id) && (
                          <span className='sn-impact-tag'>SUB</span>
                        )}
                    </b>
                    <small>
                      {seasonPlayerTypeLabel(p)} · {fmtPrice(p.price)} ·{" "}
                      {skillLabel(p)}
                      {p.overseas ? ` · ✈ ${p.country}` : ""}
                    </small>
                  </div>
                  {order.length < 11 ? (
                    <button
                      type='button'
                      className='sn-btn is-gold is-sm'
                      disabled={locked}
                      onClick={() => benchAction(p.id)}>
                      Add to XI
                    </button>
                  ) : pendingSwap === p.id ? (
                    <button
                      type='button'
                      className='sn-btn is-ghost is-sm is-active'
                      onClick={() => setPendingSwap(null)}>
                      Cancel
                    </button>
                  ) : (
                    <button
                      type='button'
                      className='sn-btn is-ghost is-sm'
                      disabled={locked}
                      onClick={() => benchAction(p.id)}>
                      Swap in
                    </button>
                  )}
                </div>
              ))}
              {bench.length === 0 && (
                <p className='sn-hint'>
                  Every available player is already in the XI.
                </p>
              )}
            </div>
            <p className='sn-hint sn-bench-note'>
              Drag a bench player onto a batting slot to swap him in, drag XI
              names to reorder, or drop an XI player on the bench to take him
              out. You can still use <b>Swap in</b>, ↑ ↓ and ✕. Use{" "}
              <b>Swap with XI</b> on the default Impact Player row to put him
              into a batting slot.
            </p>
          </section>

          <section className='sn-card'>
            <div className='sn-card-head'>
              <span>Treatment room</span>
              <Chip tone={seasonInjuries.length ? "red" : "green"}>
                {seasonInjuries.length
                  ? `${seasonInjuries.length} out`
                  : "All fit"}
              </Chip>
            </div>
            {seasonInjuries.length === 0 ? (
              <p className='sn-hint'>
                No injuries in your squad. Players can pick up an injury after
                any match and miss 1–3 games; injured players are replaced in
                the XI automatically.
              </p>
            ) : (
              <ul className='sn-injury-list'>
                {seasonInjuries.map((inj) => (
                  <li key={inj.playerId}>
                    <PlayerHead
                      playerId={inj.playerId}
                      teamId={teamId}
                      name={inj.playerName}
                      size={34}
                    />
                    <div>
                      <b>{inj.playerName}</b>
                      <small>
                        {inj.description} · out for {inj.matchesOut} match
                        {inj.matchesOut === 1 ? "" : "es"}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {dataUnavailable.length > 0 && (
              <p className='sn-hint sn-unavailable-note'>
                Also unavailable in the squad data:{" "}
                {dataUnavailable.map((p) => p.name).join(", ")}.
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
