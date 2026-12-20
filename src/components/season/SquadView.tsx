"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Player } from "@/data/teams";
import { fmtPrice } from "@/lib/xi";
import {
  activeSquad,
  bestImpactPlayer,
  defaultUserLineup,
  fullSquad,
  impactPlayerAllowed,
  overseasCount,
  resolveUserLineup,
  validateLineup,
} from "@/lib/season/lineup";
import { playerRating, ROLE_SHORT } from "@/lib/season/ratings";
import { injuredIdsForTeam, teamInjuries } from "@/lib/season/season";
import type { SeasonState, UserLineup } from "@/lib/season/types";
import { Chip, PlayerHead, ROLE_CHIP, SectionHead, teamOf } from "./shared";

export function SquadView({
  season,
  onSave,
  onGoMatch,
}: {
  season: SeasonState;
  onSave: (lineup: UserLineup) => void;
  onGoMatch?: () => void;
}) {
  const teamId = season.userTeam;
  const team = teamOf(teamId);
  const locked = !!season.activeMatch;

  const injured = injuredIdsForTeam(season, teamId);
  const pool = activeSquad(teamId, injured);
  const byId = useMemo(() => new Map(pool.map((p) => [p.id, p])), [pool]);
  const savedResolved = resolveUserLineup(teamId, season.lineup, injured);
  const seasonInjuries = teamInjuries(season, teamId);
  const dataUnavailable = fullSquad(teamId).filter(
    (p) => p.status === "injured" && !injured.includes(p.id)
  );
  const signature = `${season.lineup.order.join(",")}|${season.lineup.impactId ?? ""}|${injured.join(",")}`;

  const [draft, setDraft] = useState<UserLineup>({
    order: [...savedResolved.lineup.order],
    impactId: savedResolved.lineup.impactId,
  });
  const [pendingSwap, setPendingSwap] = useState<string | null>(null);
  const [pendingImpactSwap, setPendingImpactSwap] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const flashTimer = useRef<number | null>(null);

  useEffect(() => {
    const resolved = resolveUserLineup(
      teamId,
      season.lineup,
      injuredIdsForTeam(season, teamId)
    );
    setDraft({
      order: [...resolved.lineup.order],
      impactId: resolved.lineup.impactId,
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

  const players = draft.order
    .map((id) => byId.get(id))
    .filter((p): p is Player => !!p);
  const validation = validateLineup(players);
  const dirty =
    draft.order.join(",") !== season.lineup.order.join(",") ||
    draft.impactId !== (season.lineup.impactId ?? null);
  const bench = pool
    .filter((p) => !draft.order.includes(p.id))
    .sort(
      (a, b) =>
        playerRating(b) - playerRating(a) ||
        b.price - a.price ||
        a.name.localeCompare(b.name)
    );

  function withImpact(action: { order: string[]; impactId: string | null }): UserLineup {
    const inXI = new Set(action.order);
    const xiPlayers = action.order
      .map((id) => byId.get(id))
      .filter((p): p is Player => !!p);
    const current =
      action.impactId && !inXI.has(action.impactId)
        ? byId.get(action.impactId)
        : undefined;
    let impactId =
      current && impactPlayerAllowed(xiPlayers, current) ? current.id : null;
    if (!impactId) {
      const best = bestImpactPlayer(pool, action.order, overseasCount(xiPlayers));
      impactId = best?.id ?? null;
    }
    return { order: action.order, impactId };
  }

  const move = (idx: number, dir: -1 | 1) => {
    if (locked) return;
    const j = idx + dir;
    if (j < 0 || j >= draft.order.length) return;
    const order = [...draft.order];
    [order[idx], order[j]] = [order[j], order[idx]];
    setDraft(withImpact({ order, impactId: draft.impactId }));
  };

  const removeAt = (idx: number) => {
    if (locked) return;
    const order = draft.order.filter((_, i) => i !== idx);
    setDraft(withImpact({ order, impactId: draft.impactId }));
    setPendingSwap(null);
    setPendingImpactSwap(false);
  };

  const swapIn = (benchId: string, xiIdx: number) => {
    if (locked) return;
    const order = [...draft.order];
    order[xiIdx] = benchId;
    setDraft(
      withImpact({
        order,
        impactId: draft.impactId === benchId ? null : draft.impactId,
      })
    );
    setPendingSwap(null);
    setPendingImpactSwap(false);
  };

  const canSwapImpactWith = (xiIdx: number) => {
    const impact = draft.impactId ? byId.get(draft.impactId) : undefined;
    const outgoing = byId.get(draft.order[xiIdx]);
    if (!impact || !outgoing) return false;
    const nextOrder = [...draft.order];
    nextOrder[xiIdx] = impact.id;
    const nextXI = nextOrder
      .map((id) => byId.get(id))
      .filter((p): p is Player => !!p);
    return impactPlayerAllowed(nextXI, outgoing);
  };

  const swapImpactWith = (xiIdx: number) => {
    if (locked || !canSwapImpactWith(xiIdx) || !draft.impactId) return;
    const outgoingId = draft.order[xiIdx];
    const order = [...draft.order];
    order[xiIdx] = draft.impactId;
    setDraft({ order, impactId: outgoingId });
    setPendingSwap(null);
    setPendingImpactSwap(false);
  };

  const benchAction = (id: string) => {
    if (locked) return;
    if (draft.order.length < 11) {
      setDraft(
        withImpact({
          order: [...draft.order, id],
          impactId: draft.impactId === id ? null : draft.impactId,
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
    const next = defaultUserLineup(teamId, injured);
    setDraft(next);
    setPendingSwap(null);
    setPendingImpactSwap(false);
  };

  const resetDraft = () => {
    if (locked) return;
    setDraft({
      order: [...savedResolved.lineup.order],
      impactId: savedResolved.lineup.impactId,
    });
    setPendingSwap(null);
    setPendingImpactSwap(false);
  };

  const nominateImpact = (id: string) => {
    if (locked || draft.order.includes(id)) return;
    const pick = byId.get(id);
    if (!pick || !impactPlayerAllowed(players, pick)) return;
    setDraft({ order: [...draft.order], impactId: id });
    setPendingImpactSwap(false);
  };

  const impactPick = draft.impactId ? byId.get(draft.impactId) : undefined;
  const impactLegal = impactPlayerAllowed(players, impactPick);
  const xiOverseas = overseasCount(players);

  const save = () => {
    if (locked || !validation.valid || !impactLegal || !dirty) return;
    onSave({ order: [...draft.order], impactId: draft.impactId });
    setFlash("Lineup saved — this is your XI for matchday.");
    if (flashTimer.current) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(null), 3400);
  };

  const emptySlots = Math.max(0, 11 - draft.order.length);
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
              bench or Impact Player.
            </span>
          </div>
          {onGoMatch && (
            <button type='button' className='sn-text-btn' onClick={onGoMatch}>
              Back to match →
            </button>
          )}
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
              {draft.order.map((id, idx) => {
                const p = byId.get(id);
                if (!p) return null;
                const isCaptain = team.captain === p.name;
                return (
                  <li
                    key={id}
                    className={`sn-lineup-row ${
                      pendingSwap || pendingImpactSwap ? "is-swap-target" : ""
                    }`}>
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
                        <span>{fmtPrice(p.price)}</span>
                        <span className='sn-hide-xs'>· {p.country}</span>
                      </div>
                    </div>
                    <span className='sn-ovr' title='Game rating (derived from auction price)'>
                      {playerRating(p)}
                      <small>OVR</small>
                    </span>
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
                            : "This swap would put more than 4 overseas players in the XI"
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
                          disabled={locked || idx === draft.order.length - 1}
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
              {Array.from({ length: emptySlots }, (_, i) => (
                <li
                  key={`empty-${i}`}
                  className='sn-lineup-row is-empty'
                  aria-label='Empty batting slot'>
                  <span className='sn-order-num'>{draft.order.length + i + 1}</span>
                  <span className='sn-empty-slot-text'>
                    Empty slot — swap in a player from the bench
                  </span>
                </li>
              ))}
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
                    <span>{fmtPrice(impactPick.price)}</span>
                    <span className='sn-hide-xs'>· {impactPick.country}</span>
                  </div>
                </div>
                <span className='sn-ovr' title='Game rating (derived from auction price)'>
                  {playerRating(impactPick)}
                  <small>OVR</small>
                </span>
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
                    disabled={locked || draft.order.length < 11}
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
                  disabled={locked || !validation.valid || !impactLegal || !dirty}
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
                  Playing XI already has 4 overseas players, so the Impact
                  Player must be Indian.
                </p>
              )}
            </div>
          </section>

          <section className='sn-card sn-impact-card'>
            <div className='sn-card-head'>
              <span>Impact Player nomination</span>
              <Chip tone={draft.impactId ? "gold" : "muted"}>
                {draft.impactId ? "Nominated" : "None"}
              </Chip>
            </div>
            <p className='sn-hint'>
              Nominate one bench player for the Impact Player rule. If you bat
              first, a bowling Impact Player replaces a batter; if you bowl
              first, a batting Impact Player replaces a bowler. If your nominee
              does not fit the toss outcome, the best available bench player
              for that role is nominated automatically. Use{" "}
              <b>Swap with XI</b> in the batting order to put a player into the
              Playing XI. In a match you can activate him once; if he is still
              unused at the innings break, he comes in automatically for the
              2nd innings. Only 4 overseas players are allowed: if the Playing
              XI already has 4, the Impact Player must be Indian.
            </p>
            {xiOverseas >= 4 && (
              <p className='sn-hint'>
                Overseas slots are full, so overseas bench players cannot be
                nominated as Impact Player.
              </p>
            )}
            {bench.length === 0 ? (
              <p className='sn-hint'>
                No available bench players — free a spot in the XI to nominate
                an Impact Player.
              </p>
            ) : (
              <div className='sn-impact-grid' role='group' aria-label='Impact Player candidates'>
                {bench.map((p) => {
                  const selected = draft.impactId === p.id;
                  const blocked = !impactPlayerAllowed(players, p);
                  return (
                    <button
                      key={p.id}
                      type='button'
                      className={`sn-impact-opt ${selected ? "is-selected" : ""}`}
                      aria-pressed={selected}
                      disabled={locked || blocked}
                      title={
                        blocked
                          ? "Playing XI already has 4 overseas players"
                          : undefined
                      }
                      onClick={() => nominateImpact(p.id)}>
                      <PlayerHead
                        playerId={p.id}
                        teamId={teamId}
                        name={p.name}
                        size={34}
                      />
                      <span className='sn-impact-opt-info'>
                        <b>{p.name}</b>
                        <small>
                          {ROLE_CHIP[p.role]} · {ROLE_SHORT[p.role]} · {fmtPrice(p.price)}
                        </small>
                      </span>
                      <span className='sn-ovr'>{playerRating(p)}</span>
                      <span className='sn-impact-opt-mark' aria-hidden='true'>
                        {selected ? "★" : ""}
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
            <div className='sn-bench-list'>
              {bench.map((p) => (
                <div key={p.id} className='sn-bench-row'>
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
                    </b>
                    <small>
                      {ROLE_SHORT[p.role]} · {fmtPrice(p.price)} · OVR{" "}
                      {playerRating(p)}
                      {p.overseas ? ` · ✈ ${p.country}` : ""}
                    </small>
                  </div>
                  {draft.order.length < 11 ? (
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
              To swap a player in: press <b>Swap in</b>, then <b>Swap here</b>{" "}
              on the XI player to replace. Use <b>Swap with XI</b> on the Impact
              Player row to put him into a batting slot. Use ↑ ↓ to fine-tune
              the batting order, or ✕ to send a player to the bench.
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
