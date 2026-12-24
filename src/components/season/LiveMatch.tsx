"use client";

import { useEffect, useState } from "react";
import {
  availableBatters,
  bowlerPickerPlayers,
  impactSwapForTeam,
  lastOverBowlerId,
  selectBowler,
  selectNextBatter,
  selectOpeners,
  setApproach,
  setAutoBowler,
  setBowlingPlan,
  setField,
  callTimeout,
} from "@/lib/season/engine";
import {
  fmtEcon,
  fmtOvers,
  fmtSr,
  skillLabel,
  splitBowlerChoices,
} from "@/lib/season/ratings";
import {
  BATTER_PICK_SECONDS,
  MAX_OVERS_PER_BOWLER,
  type Approach,
  type BatterCard,
  type BowlingPlan,
  type FieldSetting,
  type InningsState,
  type MatchPlayer,
  type MatchState,
  type SeasonState,
} from "@/lib/season/types";
import { BOWLING_PLANS } from "@/lib/season/tactics";
import { conditionLabel } from "@/lib/season/season";
import { FieldMapCard } from "./FieldMapCard";
import { MomentumBar, PitchReportCard } from "./Captaincy";
import { ImpactPanel, OpponentImpactPanel } from "./ImpactPanel";
import { FullScorecard } from "./Scorecard";
import {
  Chip,
  ImpactBadge,
  impactMarkFor,
  PlayerHead,
  ROLE_CHIP,
  Segmented,
  TeamTag,
  seasonPlayerTypeLabel,
  teamOf,
} from "./shared";

const APPROACH_OPTIONS: Array<{ value: Approach; label: string; hint: string }> = [
  { value: "steady", label: "Steady", hint: "Rotate strike, protect wickets — fewer boundaries and less risk." },
  { value: "normal", label: "Normal", hint: "Balanced T20 intent — take what the bowlers offer." },
  { value: "attack", label: "Attack", hint: "Take the attack on — more boundaries, but more risk." },
];

const FIELD_OPTIONS: Array<{ value: FieldSetting; label: string; hint: string }> = [
  { value: "defend", label: "Defend", hint: "Spread the field, cut boundaries and concede singles." },
  { value: "normal", label: "Normal", hint: "Balanced ring and outfield — standard T20 plan." },
  { value: "attack", label: "Attack", hint: "Catchers in — hunt wickets, but boundaries are available." },
  { value: "powerplay", label: "Powerplay", hint: "Catchers up and only two men out — hunt early wickets." },
  { value: "ring", label: "Ring", hint: "Save the single and make them hit over the infield." },
  { value: "spin", label: "Spin", hint: "Catchers in the ring for a spinner, with sweepers out." },
  { value: "death", label: "Death", hint: "Boundary riders out, yorker length, protect the rope." },
];

export type AutoPlaySpeed = "slow" | "normal" | "fast";
export const AUTO_PLAY_MS: Record<AutoPlaySpeed, number> = {
  slow: 900,
  normal: 460,
  fast: 220,
};

function conditionChip(
  season: SeasonState,
  playerId: string
): string {
  return conditionLabel(season.playerCondition?.[playerId]);
}

const KEY_KINDS = new Set([
  "wicket",
  "four",
  "six",
  "milestone",
  "innings",
  "match",
  "impact",
  "fielding",
]);

function BowlerPickButton({
  player,
  inn,
  match,
  onApplyMatch,
  setAutoPlay,
}: {
  player: MatchPlayer;
  inn: InningsState;
  match: MatchState;
  onApplyMatch: (next: MatchState) => void;
  setAutoPlay: (value: boolean) => void;
}) {
  const card = inn.bowlers.find((b) => b.playerId === player.id);
  const balls = card?.balls ?? 0;
  const oversLeft = MAX_OVERS_PER_BOWLER - balls / 6;
  const bowledLastOver = lastOverBowlerId(match) === player.id;
  const mark = impactMarkFor(match, inn.bowlingTeam, player.id);
  return (
    <button
      type='button'
      className={`sn-bowler-btn${bowledLastOver ? " is-disabled" : ""}`}
      disabled={bowledLastOver}
      title={bowledLastOver ? "Bowled the last over" : undefined}
      onClick={() => {
        if (bowledLastOver) return;
        const next = selectBowler(match, player.id);
        onApplyMatch(next);
        // Picking a bowler starts ball-by-ball auto-play
        // for this over; it stops again at the next
        // awaitingBowler boundary.
        if (next.stage === "live" && !next.awaitingBowler) {
          setAutoPlay(true);
        }
      }}>
      <PlayerHead
        playerId={player.id}
        teamId={inn.bowlingTeam}
        name={player.name}
        size={30}
      />
      <span className='sn-bowler-info'>
        <span className='sn-bowler-name-row'>
          <b>{player.name}</b>
          {mark && <ImpactBadge tone={mark} compact />}
        </span>
        <small>
          {skillLabel(player, "bowl")} · {seasonPlayerTypeLabel(player)}
          {` · ${conditionLabel(match.playerCondition?.[player.id])}`}
          {card && (card.balls > 0 || card.wickets > 0 || card.runs > 0)
            ? ` · ${fmtOvers(card.balls)} ov · ${card.wickets}/${card.runs}`
            : " · yet to bowl"}
          {bowledLastOver ? " · bowled the last over" : ""}
        </small>
      </span>
      <span className='sn-bowler-left'>
        {bowledLastOver
          ? "Last over"
          : `${oversLeft % 1 === 0 ? oversLeft.toFixed(0) : oversLeft.toFixed(1)} ov`}
      </span>
    </button>
  );
}

function eventOverLabel(kind: string, over: number, ballLabel: string): string {
  if (kind === "over") return `After over ${over}`;
  if (kind === "innings") return "Innings";
  if (kind === "match") return "Result";
  if (kind === "milestone") return `Ov ${ballLabel}`;
  if (kind === "impact") return `Ov ${ballLabel}`;
  return `Ov ${ballLabel}`;
}

function OverChart({
  inn,
  c1,
  c2,
}: {
  inn: InningsState;
  c1: string;
  c2: string;
}) {
  const maxRuns = Math.max(10, ...(inn.overRuns.length ? inn.overRuns : [0]));
  const current = inn.overRuns.length - 1;
  return (
    <section className='sn-card sn-chart-card' aria-label='Over-by-over run chart'>
      <div className='sn-card-head'>
        <span>Over-by-over</span>
        <span className='sn-muted'>Runs per over · W = wicket</span>
      </div>
      <div
        className='sn-overchart'
        role='img'
        aria-label={`Runs per over so far: ${
          inn.overRuns.length ? inn.overRuns.join(", ") : "none"
        }`}>
        {Array.from({ length: 20 }, (_, i) => {
          const has = i < inn.overRuns.length;
          const runs = has ? inn.overRuns[i] : 0;
          const wkt = has && !!inn.overWickets[i];
          const pct = has ? Math.max(8, (runs / maxRuns) * 100) : 0;
          return (
            <div
              key={i}
              className={`sn-overcol ${has ? "has" : "is-empty"} ${
                i === current && !inn.closed ? "is-current" : ""
              } ${wkt ? "is-wicket" : ""}`}
              title={
                has
                  ? `Over ${i + 1}: ${runs} run${runs === 1 ? "" : "s"}${
                      wkt ? ", wicket" : ""
                    }`
                  : `Over ${i + 1}: yet to bowl`
              }>
              <span className='sn-overval'>{has ? runs : "·"}</span>
              <div className='sn-overcol-track'>
                {has && (
                  <span
                    className='sn-overbar'
                    style={{
                      height: `${pct}%`,
                      background: `linear-gradient(180deg, ${c2}, ${c1})`,
                    }}
                  />
                )}
                {wkt && <span className='sn-overwkt' aria-hidden />}
              </div>
              <span className='sn-overcol-num'>{i + 1}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function creaseBatter(
  inn: InningsState,
  idx: number
): BatterCard | undefined {
  const b = inn.batters[idx];
  if (b && !b.out) return b;
  return inn.batters.find((x) => x.batted && !x.out) ?? b;
}

export function LiveMatch({
  season,
  match,
  autoPlay,
  setAutoPlay,
  autoPlaySpeed,
  setAutoPlaySpeed,
  batterSecondsLeft,
  onApplyMatch,
  onAdvanceBall,
  onFastSim,
  onFastForwardInnings,
  view,
  setView,
  feedFilter,
  setFeedFilter,
  feedLimit,
  setFeedLimit,
}: {
  season: SeasonState;
  match: MatchState;
  autoPlay: boolean;
  setAutoPlay: (value: boolean) => void;
  autoPlaySpeed: AutoPlaySpeed;
  setAutoPlaySpeed: (value: AutoPlaySpeed) => void;
  batterSecondsLeft: number | null;
  onApplyMatch: (next: MatchState) => void;
  onAdvanceBall: () => void;
  onFastSim: () => void;
  onFastForwardInnings: () => void;
  view: "commentary" | "scorecard";
  setView: (value: "commentary" | "scorecard") => void;
  feedFilter: "all" | "key";
  setFeedFilter: (value: "all" | "key") => void;
  feedLimit: number;
  setFeedLimit: (n: number) => void;
}) {
  const inn = match.innings[match.currentInnings];
  const [partTimeOpen, setPartTimeOpen] = useState(false);
  const [openerPicks, setOpenerPicks] = useState<
    [string | null, string | null]
  >([null, null]);
  useEffect(() => {
    setOpenerPicks([null, null]);
  }, [
    match.fixtureId,
    match.currentInnings,
    match.batterPrompt,
    match.awaitingBatter,
  ]);
  if (!inn) return null;

  const battingTeam = teamOf(inn.battingTeam);
  const bowlingTeam = teamOf(inn.bowlingTeam);
  const userIsBatting = inn.battingTeam === match.userTeam;
  const userIsBowling = inn.bowlingTeam === match.userTeam;

  const awaitingBatter = userIsBatting && !!match.awaitingBatter;
  const awaitingOpeners = awaitingBatter && match.batterPrompt === "openers";
  const awaitingNextBatter = awaitingBatter && !awaitingOpeners;
  const batterOptions = awaitingBatter ? availableBatters(match) : [];
  const batterTimerSeconds = Math.max(
    0,
    batterSecondsLeft ?? BATTER_PICK_SECONDS
  );
  const autoOpeners = batterOptions.slice(0, 2);
  const autoOpenersLabel = autoOpeners.map((p) => p.name).join(" & ");
  const autoNextBatter = batterOptions[0] ?? null;
  const openerStriker =
    batterOptions.find((p) => p.playerId === openerPicks[0]) ?? null;
  const openerNonStriker =
    batterOptions.find((p) => p.playerId === openerPicks[1]) ?? null;
  const openerReady = !!openerStriker && !!openerNonStriker;
  const toggleOpener = (id: string) => {
    setOpenerPicks(() => {
      if (openerStriker?.playerId === id) {
        return [null, openerNonStriker?.playerId ?? null];
      }
      if (openerNonStriker?.playerId === id) {
        return [openerStriker?.playerId ?? null, null];
      }
      if (!openerStriker) {
        return [id, openerNonStriker?.playerId ?? null];
      }
      if (!openerNonStriker) {
        return [openerStriker.playerId, id];
      }
      return [openerStriker.playerId, openerNonStriker.playerId];
    });
  };

  const striker = creaseBatter(inn, inn.strikerIdx);
  const nonStriker = creaseBatter(inn, inn.nonStrikerIdx);
  const creaseList: Array<BatterCard | undefined> = awaitingOpeners
    ? []
    : awaitingNextBatter
      ? [inn.batters[inn.strikerIdx], inn.batters[inn.nonStrikerIdx]].filter(
          (b): b is BatterCard => !!b && !b.out
        )
      : [striker, nonStriker];
  const lastFall = awaitingNextBatter
    ? inn.fallOfWickets[inn.fallOfWickets.length - 1] ?? null
    : null;
  const dismissed =
    (lastFall
      ? inn.batters.find((b) => b.out && b.name === lastFall.player)
      : null) ??
    (awaitingNextBatter
      ? [inn.batters[inn.strikerIdx], inn.batters[inn.nonStrikerIdx]].find(
          (b) => b?.out
        )
      : null) ??
    null;
  const bowlerCard = inn.bowlers.find(
    (b) => b.playerId === inn.currentBowlerId
  );
  const dismissedMark = dismissed
    ? impactMarkFor(match, inn.battingTeam, dismissed.playerId)
    : null;
  const bowlerMark = bowlerCard
    ? impactMarkFor(match, inn.bowlingTeam, bowlerCard.playerId)
    : null;
  const crr = inn.balls > 0 ? inn.runs / (inn.balls / 6) : 0;
  const overNo = Math.min(20, Math.floor(inn.balls / 6) + 1);
  const phase = overNo <= 6 ? "Powerplay" : overNo <= 16 ? "Middle overs" : "Death overs";
  const isChase = match.currentInnings === 1 && match.target != null;
  const need = isChase ? Math.max(0, (match.target as number) - inn.runs) : 0;
  const ballsLeft = Math.max(0, 120 - inn.balls);
  const rrr = isChase && ballsLeft > 0 ? (need / ballsLeft) * 6 : 0;
  const overRunsNow =
    inn.overRuns.length > 0 ? inn.overRuns[inn.overRuns.length - 1] : 0;
  const pickerPlayers = userIsBowling ? bowlerPickerPlayers(match) : [];
  const userImpactSwap = impactSwapForTeam(match, match.userTeam);
  const opponentTeam =
    match.userTeam === match.homeTeam ? match.awayTeam : match.homeTeam;
  const opponentImpactSwap = impactSwapForTeam(match, opponentTeam);
  const { main: mainBowlers, partTime: partTimeBowlers } =
    splitBowlerChoices(pickerPlayers);
  const showPartTime = partTimeOpen || mainBowlers.length === 0;
  const bowlerChoices = showPartTime
    ? [...mainBowlers, ...partTimeBowlers]
    : mainBowlers;
  const activeApproach =
    APPROACH_OPTIONS.find((o) => o.value === match.approach) ?? APPROACH_OPTIONS[1];
  const firstInn = match.innings[0];

  const events = match.commentary
    .filter((e) => feedFilter === "all" || KEY_KINDS.has(e.kind))
    .slice()
    .reverse();
  const shownEvents = events.slice(0, feedLimit);

  const toggleAutoPlay = () => {
    if (autoPlay) {
      setAutoPlay(false);
      return;
    }
    if (match.awaitingBowler || awaitingBatter) return;
    setAutoPlay(true);
  };

  const actionLocked = match.awaitingBowler || awaitingBatter;
  const actionLabel = awaitingBatter
    ? match.batterPrompt === "openers"
      ? "Pick your openers first"
      : "Pick the next batter first"
    : match.awaitingBowler
      ? "Pick a bowler first"
      : "Bowl next ball";

  return (
    <div className='sn-live'>
      {/* ---------------------------------------------------------- */}
      {/* scoreboard                                                 */}
      {/* ---------------------------------------------------------- */}
      <section
        className='sn-scoreboard'
        aria-label={`${battingTeam.name} ${inn.runs} for ${inn.wickets} after ${fmtOvers(inn.balls)} overs`}
        style={{
          background: `radial-gradient(620px 240px at 0% 0%, ${battingTeam.c1}55, transparent 70%), linear-gradient(135deg, ${battingTeam.c1}26 0%, rgba(9,14,28,.96) 50%, rgba(5,9,19,.98) 100%)`,
        }}>
        <div className='sn-sb-top'>
          <div className='sn-sb-team'>
            <TeamTag id={inn.battingTeam} size={52} label='none' />
            <div className='sn-sb-team-text'>
              <div className='sn-sb-name'>
                {battingTeam.name}
                {userIsBatting && <span className='sn-you-chip'>You</span>}
                <span className={`sn-rolechip ${userIsBatting ? "is-bat" : "is-bowl"}`}>
                  {userIsBatting ? "Batting" : "Bowling"}
                </span>
              </div>
              <div className='sn-sb-sub'>
                {match.label} · {match.venue}
              </div>
            </div>
          </div>
          <div className='sn-sb-score'>
            <span className='sn-sb-runs'>
              {inn.runs}
              <span>/{inn.wickets}</span>
            </span>
            <span className='sn-sb-overs'>
              {fmtOvers(inn.balls)} <small>/ 20 ov</small>
            </span>
          </div>
        </div>

        <div className='sn-sb-stats'>
          <div className='sn-sb-stat'>
            <span>CRR</span>
            <b>{crr.toFixed(2)}</b>
          </div>
          <div className='sn-sb-stat'>
            <span>Over</span>
            <b>{overNo} / 20</b>
          </div>
          <div className='sn-sb-stat'>
            <span>Phase</span>
            <b>{phase}</b>
          </div>
          <div className='sn-sb-stat'>
            <span>Extras</span>
            <b>{inn.extras}</b>
          </div>
          <div className='sn-sb-stat'>
            <span>Partnership</span>
            <b>
              {inn.partnershipRuns} <small>({inn.partnershipBalls})</small>
            </b>
          </div>
          {isChase && (
            <div className='sn-sb-stat is-highlight'>
              <span>Required rate</span>
              <b>{rrr.toFixed(2)}</b>
            </div>
          )}
        </div>

        {isChase ? (
          <div className='sn-sb-chase'>
            <b>
              {battingTeam.short} need {need} run{need === 1 ? "" : "s"} from{" "}
              {ballsLeft} ball{ballsLeft === 1 ? "" : "s"}
            </b>
            <span>
              Target {match.target} · {need <= 0 ? "Chased!" : `RRR ${rrr.toFixed(2)}`}
            </span>
          </div>
        ) : (
          <div className='sn-sb-chase is-first'>
            <b>{battingTeam.short} batting first</b>
            <span>
              Setting a total for {bowlingTeam.short}
              {match.toss.winner && match.toss.decision
                ? ` · ${teamOf(match.toss.winner).short} won the toss and chose to ${match.toss.decision}`
                : ""}
            </span>
          </div>
        )}

        {isChase && firstInn && (
          <div className='sn-sb-inningsbar'>
            <span>
              1st innings: {teamOf(firstInn.battingTeam).short} {firstInn.runs}/
              {firstInn.wickets} ({fmtOvers(firstInn.balls)} ov)
            </span>
            <span>Target {match.target}</span>
          </div>
        )}
      </section>

      <div className='sn-live-grid'>
        <div className='sn-live-col'>
          {awaitingBatter && (
            <section
              className='sn-card sn-batter-pick'
              aria-label={
                awaitingOpeners
                  ? "Choose your opening batters"
                  : "Choose the next batter"
              }>
              <div className='sn-card-head'>
                <span>
                  {awaitingOpeners ? "Choose your openers" : "Who comes in next?"}
                </span>
                <span className='sn-batter-head-chips'>
                  <Chip
                    tone='blue'
                    className={`sn-batter-timer ${
                      batterTimerSeconds <= 2 ? "is-urgent" : ""
                    }`}
                    title='If you do not choose in time, the batting order decides.'>
                    {batterTimerSeconds > 0
                      ? `Auto in ${batterTimerSeconds}s`
                      : "Auto-picking…"}
                  </Chip>
                  <Chip tone='gold'>{battingTeam.short}</Chip>
                </span>
              </div>
              {awaitingOpeners ? (
                <>
                  <p className='sn-hint'>
                    Pick the striker who faces the first ball, then his partner
                    at the non-striker&apos;s end.
                  </p>
                  <p className='sn-hint sn-auto-pick-note'>
                    If not picked in {BATTER_PICK_SECONDS}s,{" "}
                    {autoOpeners.length === 2
                      ? `${autoOpenersLabel} will open in batting order.`
                      : "the first two in the batting order will open."}
                  </p>
                  <div className='sn-opener-slots'>
                    {[
                      { label: "Striker", pick: openerStriker, hint: "Faces first ball" },
                      {
                        label: "Non-striker",
                        pick: openerNonStriker,
                        hint: "Takes the other end",
                      },
                    ].map((slot) => (
                      <div
                        key={slot.label}
                        className={`sn-opener-slot ${
                          slot.pick ? "is-filled" : ""
                        }`}>
                        <span className='sn-opener-role'>{slot.label}</span>
                        {slot.pick ? (
                          <span className='sn-opener-name'>
                            <PlayerHead
                              playerId={slot.pick.playerId}
                              teamId={inn.battingTeam}
                              name={slot.pick.name}
                              size={26}
                            />
                            {slot.pick.name}
                          </span>
                        ) : (
                          <span className='sn-opener-empty'>{slot.hint}</span>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className='sn-action-row'>
                    <button
                      type='button'
                      className='sn-btn is-primary is-big'
                      disabled={!openerReady}
                      onClick={() => {
                        if (openerStriker && openerNonStriker) {
                          onApplyMatch(
                            selectOpeners(
                              match,
                              openerStriker.playerId,
                              openerNonStriker.playerId
                            )
                          );
                        }
                      }}>
                      Start innings →
                    </button>
                    <p className='sn-hint'>
                      {openerReady
                        ? `${openerStriker.name} faces the first ball; ${openerNonStriker.name} is at the other end.`
                        : "Choose two batters to open the innings."}
                    </p>
                  </div>
                  <div className='sn-bowler-group'>
                    <div className='sn-bowler-group-label'>Available batters</div>
                    <div className='sn-bowler-grid'>
                      {batterOptions.map((p) => {
                        const order =
                          openerStriker?.playerId === p.playerId
                            ? 0
                            : openerNonStriker?.playerId === p.playerId
                              ? 1
                              : -1;
                        const selected = order >= 0;
                        const mark = impactMarkFor(match, inn.battingTeam, p.playerId);
                        return (
                          <button
                            key={p.playerId}
                            type='button'
                            className={`sn-bowler-btn ${
                              selected ? "is-selected" : ""
                            }`}
                            aria-pressed={selected}
                            disabled={!selected && openerReady}
                            onClick={() => toggleOpener(p.playerId)}>
                            <PlayerHead
                              playerId={p.playerId}
                              teamId={inn.battingTeam}
                              name={p.name}
                              size={30}
                            />
                            <span className='sn-bowler-info'>
                              <span className='sn-bowler-name-row'>
                                <b>{p.name}</b>
                                {mark && <ImpactBadge tone={mark} compact />}
                              </span>
                              <small>
                                {ROLE_CHIP[p.role]} ·{" "}
                                {skillLabel(
                                  { id: p.playerId, role: p.role, rating: p.rating },
                                  "bat"
                                )}{" "}
                                · {conditionChip(season, p.playerId)}
                              </small>
                            </span>
                            {selected && (
                              <span className='sn-bowler-left'>
                                {order === 0 ? "Striker" : "Non-striker"}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <p className='sn-hint'>
                    Wicket down. Choose the next batter to walk out to the
                    middle.
                  </p>
                  <p className='sn-hint sn-auto-pick-note'>
                    If not picked in {BATTER_PICK_SECONDS}s,{" "}
                    {autoNextBatter
                      ? `${autoNextBatter.name} will bat next in batting order.`
                      : "the next batter in the batting order will walk out."}
                  </p>
                  {dismissed && (
                    <div className='sn-dismissed'>
                      <PlayerHead
                        playerId={dismissed.playerId}
                        teamId={inn.battingTeam}
                        name={dismissed.name}
                        size={40}
                      />
                      <div className='sn-dismissed-info'>
                        <div className='sn-dismissed-name'>
                          <b>{dismissed.name}</b>
                          {dismissedMark && (
                            <ImpactBadge tone={dismissedMark} compact />
                          )}
                          <span className='sn-dismissed-tag'>Out</span>
                        </div>
                        <small className='sn-dismissed-how'>
                          {dismissed.dismissal ?? "Out"}
                        </small>
                        <div className='sn-dismissed-meta'>
                          <span>{dismissed.fours} fours</span>
                          <span>{dismissed.sixes} sixes</span>
                          <span>
                            SR {fmtSr(dismissed.runs, dismissed.balls)}
                          </span>
                          {lastFall && (
                            <span>
                              FOW {lastFall.score}/{inn.wickets} ·{" "}
                              {lastFall.over} ov
                            </span>
                          )}
                        </div>
                      </div>
                      <div className='sn-dismissed-score'>
                        <b>{dismissed.runs}</b>
                        <small>({dismissed.balls} balls)</small>
                      </div>
                    </div>
                  )}
                  {batterOptions.length === 0 ? (
                    <div className='sn-await-note'>
                      No batters available.
                    </div>
                  ) : (
                    <div className='sn-bowler-grid'>
                      {batterOptions.map((p) => {
                        const mark = impactMarkFor(
                          match,
                          inn.battingTeam,
                          p.playerId
                        );
                        return (
                          <button
                            key={p.playerId}
                            type='button'
                            className='sn-bowler-btn'
                            onClick={() =>
                              onApplyMatch(selectNextBatter(match, p.playerId))
                            }>
                            <PlayerHead
                              playerId={p.playerId}
                              teamId={inn.battingTeam}
                              name={p.name}
                              size={30}
                            />
                            <span className='sn-bowler-info'>
                              <span className='sn-bowler-name-row'>
                                <b>{p.name}</b>
                                {mark && <ImpactBadge tone={mark} compact />}
                              </span>
                              <small>
                                {ROLE_CHIP[p.role]} ·{" "}
                                {skillLabel(
                                  { id: p.playerId, role: p.role, rating: p.rating },
                                  "bat"
                                )}{" "}
                                · {conditionChip(season, p.playerId)}
                              </small>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* --------------------------- at the crease --------------------------- */}
          <section className='sn-card sn-crease-card'>
            <div className='sn-card-head'>
              <span>At the crease</span>
              <span className='sn-muted'>
                {battingTeam.short} · {fmtOvers(inn.balls)} ov
              </span>
            </div>
            <div className='sn-batters'>
              {awaitingOpeners ? (
                <div className='sn-await-note'>
                  Openers yet to be chosen — pick them above.
                </div>
              ) : (
                creaseList.map((b, i) => {
                  if (!b) return null;
                  const onStrike =
                    inn.batters[inn.strikerIdx]?.playerId === b.playerId &&
                    !inn.batters[inn.strikerIdx]?.out;
                  const mark = impactMarkFor(match, inn.battingTeam, b.playerId);
                  return (
                    <div
                      key={`${b.playerId}-${i}`}
                      className={`sn-batter ${onStrike ? "is-striker" : ""}`}>
                    <PlayerHead
                      playerId={b.playerId}
                      teamId={inn.battingTeam}
                      name={b.name}
                      size={38}
                    />
                    <div className='sn-batter-id'>
                      <div className='sn-batter-name'>
                        {b.name}
                        {mark && <ImpactBadge tone={mark} compact />}
                        {onStrike && (
                          <span className='sn-onstrike' title='On strike'>
                            *
                          </span>
                        )}
                      </div>
                      <div className='sn-batter-role'>
                        {ROLE_CHIP[b.role]} ·{" "}
                        {skillLabel(
                          { id: b.playerId, role: b.role, rating: b.rating },
                          "bat"
                        )}
                      </div>
                    </div>
                    <div className='sn-batter-nums'>
                      <div className='sn-batter-runs'>
                        {b.runs}
                        <small>({b.balls})</small>
                      </div>
                      <div className='sn-batter-mini'>
                        4s {b.fours} · 6s {b.sixes} · SR {fmtSr(b.runs, b.balls)}
                      </div>
                    </div>
                  </div>
                );
                })
              )}
              {awaitingNextBatter && (
                <div className='sn-batter sn-batter-placeholder'>
                  <span className='sn-await-note'>
                    Next batter incoming — choose above.
                  </span>
                </div>
              )}
            </div>

            <div className='sn-crease-meta'>
              <div className='sn-bowler-line'>
                <div className='sn-bowler-label'>
                  <span>Bowling</span>
                  <TeamTag id={inn.bowlingTeam} size={18} label='short' you={userIsBowling} />
                </div>
                {bowlerCard ? (
                  <div className='sn-bowler-current'>
                    <PlayerHead
                      playerId={bowlerCard.playerId}
                      teamId={inn.bowlingTeam}
                      name={bowlerCard.name}
                      size={34}
                    />
                    <div className='sn-bowler-id'>
                      <div className='sn-bowler-name-line'>
                        <b>{bowlerCard.name}</b>
                        {bowlerMark && (
                          <ImpactBadge tone={bowlerMark} compact />
                        )}
                      </div>
                      <small>
                        {seasonPlayerTypeLabel({
                          id: bowlerCard.playerId,
                          role: bowlerCard.role,
                        })} · {fmtOvers(bowlerCard.balls)} ov
                        · {bowlerCard.runs} runs · {bowlerCard.wickets} wkt · Econ{" "}
                        {fmtEcon(bowlerCard.runs, bowlerCard.balls)}
                      </small>
                    </div>
                    <span className='sn-figure'>
                      {bowlerCard.wickets}/{bowlerCard.runs}
                    </span>
                  </div>
                ) : (
                  <div className='sn-bowler-empty'>
                    {userIsBowling
                      ? "Choose your bowler for the next over"
                      : "Next bowler warming up…"}
                  </div>
                )}
              </div>

              <div className='sn-thisover'>
                <div className='sn-thisover-head'>
                  <span>This over</span>
                  <span className='sn-muted'>
                    {inn.recentBalls.length === 0
                      ? "New over"
                      : `${overRunsNow} run${overRunsNow === 1 ? "" : "s"} so far`}
                  </span>
                </div>
                <div className='sn-balls'>
                  {inn.recentBalls.length === 0 ? (
                    <span className='sn-ball-empty'>First ball coming up…</span>
                  ) : (
                    inn.recentBalls.map((c, i) => (
                      <span
                        key={i}
                        className={`sn-ball is-${c.kind}`}
                        title={
                          c.kind === "wicket"
                            ? "Wicket"
                            : c.kind === "extra"
                              ? "Extra"
                              : c.kind === "dot"
                                ? "Dot ball"
                                : `${c.label} run${c.label === "1" ? "" : "s"}`
                        }>
                        {c.label}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
            <MomentumBar
              value={match.momentum ?? 0}
              battingTeam={inn.battingTeam}
              bowlingTeam={inn.bowlingTeam}
            />
          </section>

          {userIsBowling && match.awaitingBowler && (
            <section
              className='sn-card sn-bowler-pick'
              aria-label={`Choose bowler for over ${overNo}`}>
              <div className='sn-control-label'>
                Choose bowler for over {overNo}{" "}
                <span className='sn-muted'>· max {MAX_OVERS_PER_BOWLER} overs each</span>
              </div>
              <p className='sn-hint'>
                Bowl is bowling skill. An all-rounder&apos;s overall rating is not
                his bowling rating.
              </p>
              {match.autoBowler ? (
                <div className='sn-await-note'>
                  The captain is choosing the bowler for this over.
                </div>
              ) : pickerPlayers.length === 0 ? (
                <div className='sn-await-note'>
                  No eligible bowlers available.
                </div>
              ) : (
                <div className='sn-bowler-group'>
                  <div className='sn-bowler-group-label'>Main bowlers</div>
                  <div className='sn-bowler-grid'>
                    {bowlerChoices.map((p) => (
                      <BowlerPickButton
                        key={p.id}
                        player={p}
                        inn={inn}
                        match={match}
                        onApplyMatch={onApplyMatch}
                        setAutoPlay={setAutoPlay}
                      />
                    ))}
                  </div>
                  {partTimeBowlers.length > 0 && mainBowlers.length > 0 && (
                    <div className='sn-bowler-part-bar'>
                      <button
                        type='button'
                        className='sn-bowler-part-toggle'
                        aria-expanded={partTimeOpen}
                        onClick={() => setPartTimeOpen((open) => !open)}>
                        {partTimeOpen ? "Hide part-time" : "Show part-time"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          <OverChart inn={inn} c1={battingTeam.c1} c2={battingTeam.c2} />

          <PitchReportCard
            pitch={match.pitch}
            dewLive={match.currentInnings === 1 && !!match.pitch?.dew}
          />

          {/* --------------------------- commentary / scorecard --------------------------- */}
          <section className='sn-card sn-feed-card'>
            <div className='sn-feed-head'>
              <div className='sn-feed-tabs' role='tablist' aria-label='Match detail view'>
                <button
                  type='button'
                  role='tab'
                  aria-selected={view === "commentary"}
                  className={view === "commentary" ? "is-active" : ""}
                  onClick={() => setView("commentary")}>
                  Commentary
                </button>
                <button
                  type='button'
                  role='tab'
                  aria-selected={view === "scorecard"}
                  className={view === "scorecard" ? "is-active" : ""}
                  onClick={() => setView("scorecard")}>
                  Full scorecard
                </button>
              </div>
              {view === "commentary" && (
                <Segmented
                  size='sm'
                  value={feedFilter}
                  options={[
                    { value: "all", label: "All balls" },
                    { value: "key", label: "Key moments" },
                  ]}
                  onChange={setFeedFilter}
                  ariaLabel='Commentary filter'
                />
              )}
            </div>

            {view === "scorecard" ? (
              <FullScorecard match={match} className='is-embedded' />
            ) : shownEvents.length === 0 ? (
              <p className='sn-empty-note'>
                No key moments yet — switch to “All balls” to see every delivery.
              </p>
            ) : (
              <>
                <ol className='sn-commentary'>
                  {shownEvents.map((e) => (
                    <li
                      key={e.id}
                      className={`sn-comment is-${e.kind} ${
                        e.big ? "is-big" : ""
                      }`}>
                      <span className='sn-comment-badge'>{e.short}</span>
                      <div className='sn-comment-body'>
                        <p className='sn-comment-text'>{e.text}</p>
                        {e.detail && (
                          <p className='sn-comment-detail'>{e.detail}</p>
                        )}
                      </div>
                      <div className='sn-comment-meta'>
                        <span>{eventOverLabel(e.kind, e.over, e.ballLabel)}</span>
                        <b>{e.scoreAfter}</b>
                      </div>
                    </li>
                  ))}
                </ol>
                {events.length > feedLimit && (
                  <button
                    type='button'
                    className='sn-more'
                    onClick={() => setFeedLimit(feedLimit + 40)}>
                    Show earlier moments ({events.length - feedLimit} more)
                  </button>
                )}
              </>
            )}
          </section>
        </div>

        {/* --------------------------- controls sidebar --------------------------- */}
        <aside className='sn-live-side'>
          <section className='sn-card sn-controls'>
            <div className='sn-card-head'>
              <span>Captain&apos;s controls</span>
              <Chip tone={userIsBatting ? "blue" : "gold"}>
                {userIsBatting ? "You are batting" : "You are bowling"}
              </Chip>
            </div>

            {userIsBatting ? (
              <>
                <div className='sn-control-label'>Batting approach</div>
                <Segmented
                  value={match.approach}
                  options={APPROACH_OPTIONS.map(({ value, label }) => ({ value, label }))}
                  onChange={(a) => onApplyMatch(setApproach(match, a))}
                  ariaLabel='Batting approach'
                />
                <p className='sn-hint'>{activeApproach.hint}</p>
              </>
            ) : (
              <>
                <div className='sn-control-label'>Field setting</div>
                <div className='sn-plan-grid' role='group' aria-label='Field presets'>
                  {FIELD_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type='button'
                      className={`sn-plan-btn ${
                        match.field === opt.value && !match.fieldMap?.custom
                          ? "is-active"
                          : ""
                      }`}
                      onClick={() => onApplyMatch(setField(match, opt.value))}>
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className='sn-control-label'>Bowling plan</div>
                <div className='sn-plan-grid' role='group' aria-label='Bowling plan'>
                  {BOWLING_PLANS.map((plan) => (
                    <button
                      key={plan.id}
                      type='button'
                      className={`sn-plan-btn ${
                        (match.bowlingPlan ?? "stock") === plan.id ? "is-active" : ""
                      }`}
                      title={plan.hint}
                      onClick={() =>
                        onApplyMatch(setBowlingPlan(match, plan.id as BowlingPlan))
                      }>
                      {plan.label}
                    </button>
                  ))}
                </div>
                <p className='sn-hint'>
                  {BOWLING_PLANS.find((p) => p.id === (match.bowlingPlan ?? "stock"))
                    ?.hint}
                </p>
                <div className='sn-control-toggle'>
                  <div>
                    <b>
                      {match.autoBowler
                        ? "Captain will choose on auto"
                        : "Player will choose the bowler"}
                    </b>
                    <span>
                      {match.autoBowler
                        ? "The captain picks a bowler, field and plan each over"
                        : "Captain will choose on auto"}
                    </span>
                  </div>
                  <button
                    type='button'
                    role='switch'
                    aria-checked={match.autoBowler}
                    aria-label='Captain will choose on auto'
                    className={`sn-switch ${match.autoBowler ? "is-on" : ""}`}
                    onClick={() =>
                      onApplyMatch(setAutoBowler(match, !match.autoBowler))
                    }>
                    <span />
                  </button>
                </div>
              </>
            )}

            <div className='sn-timeout-row'>
              <div>
                <b>Strategic timeout</b>
                <span>
                  {match.timeoutsUsed?.[match.currentInnings]
                    ? match.timeoutActive
                      ? `Active · ${match.timeoutBallsLeft ?? 0} balls left`
                      : "Already used this innings"
                    : "One timeout per innings. Next six balls play under a reset."}
                </span>
              </div>
              <button
                type='button'
                className='sn-btn is-gold is-sm'
                disabled={
                  !!match.timeoutsUsed?.[match.currentInnings] ||
                  !!match.timeoutActive ||
                  match.stage !== "live"
                }
                onClick={() => onApplyMatch(callTimeout(match))}>
                Take timeout
              </button>
            </div>

            <div className='sn-control-label'>Auto-play speed</div>
            <Segmented
              size='sm'
              value={autoPlaySpeed}
              options={[
                { value: "slow", label: "Slow" },
                { value: "normal", label: "Normal" },
                { value: "fast", label: "Fast" },
              ]}
              onChange={setAutoPlaySpeed}
              ariaLabel='Auto-play speed'
            />

            <div className='sn-action-row'>
              <button
                type='button'
                className='sn-btn is-primary is-big'
                disabled={actionLocked}
                onClick={onAdvanceBall}>
                {actionLabel}
              </button>
              <div className='sn-action-sub'>
                <button
                  type='button'
                  className={`sn-btn is-ghost ${autoPlay ? "is-active" : ""}`}
                  disabled={actionLocked}
                  aria-pressed={autoPlay}
                  title={
                    awaitingBatter
                      ? match.batterPrompt === "openers"
                        ? "Pick your openers to start auto-play"
                        : "Pick the next batter to start auto-play"
                      : match.awaitingBowler
                        ? "Pick a bowler to start auto-play"
                        : match.innings[match.currentInnings]?.bowlingTeam ===
                            match.userTeam
                          ? "Auto-play also sets the field and bowling plan"
                          : "Bowl one ball every half second"
                  }
                  onClick={toggleAutoPlay}>
                  {autoPlay ? "❚❚ Pause auto-play" : "▶ Auto-play"}
                </button>
                <button
                  type='button'
                  className='sn-btn is-ghost'
                  onClick={onFastForwardInnings}
                  title='Simulate the rest of this innings instantly'>
                  ⏭ Fast-forward innings
                </button>
                <button
                  type='button'
                  className='sn-btn is-ghost'
                  onClick={onFastSim}
                  title='Simulate the rest of this match instantly'>
                  ⏩ Fast-sim to end
                </button>
              </div>
            </div>
          </section>

          {userIsBowling && (
            <FieldMapCard match={match} onApplyMatch={onApplyMatch} />
          )}

          <ImpactPanel match={match} onApplyMatch={onApplyMatch} />
          <OpponentImpactPanel match={match} />

          <section className='sn-card sn-matchinfo'>
            <div className='sn-card-head'>
              <span>Match info</span>
            </div>
            <div className='sn-info-row'>
              <span>Toss</span>
              <b>
                {match.toss.winner
                  ? `${teamOf(match.toss.winner).short} won${
                      match.toss.decision
                        ? ` · chose to ${match.toss.decision}`
                        : ""
                    }`
                  : "Pending"}
              </b>
            </div>
            <div className='sn-info-row'>
              <span>Venue</span>
              <b>{match.venue}</b>
            </div>
            <div className='sn-info-row'>
              <span>Your Impact</span>
              <b>
                {match.impactPlayer
                  ? `${match.impactPlayer.name}${
                      match.impactUsed
                        ? userImpactSwap?.outgoingName
                          ? ` · Used for ${userImpactSwap.outgoingName}`
                          : " · Used"
                        : ` · ${(match.userSubstitutes ?? []).length || 1} subs`
                    }`
                  : "Not nominated"}
              </b>
            </div>
            <div className='sn-info-row'>
              <span>Opponent Impact</span>
              <b>
                {match.opponentImpactPlayer
                  ? `${match.opponentImpactPlayer.name}${
                      match.opponentImpactUsed
                        ? opponentImpactSwap?.outgoingName
                          ? ` · Used for ${opponentImpactSwap.outgoingName}`
                          : " · Used"
                        : ""
                    }`
                  : "Not nominated"}
              </b>
            </div>
            <div className='sn-info-row'>
              <span>Season</span>
              <b>
                {season.userTeam} · {season.phase === "playoffs" ? "Playoffs" : "League"}
              </b>
            </div>
          </section>
        </aside>
      </div>

      <div className='sn-live-dock' role='toolbar' aria-label='Live match controls'>
        <div className='sn-live-dock-score'>
          <b>
            {inn.runs}/{inn.wickets}
          </b>
          <span>{fmtOvers(inn.balls)} ov</span>
        </div>
        <button
          type='button'
          className='sn-btn is-primary'
          disabled={actionLocked}
          onClick={onAdvanceBall}>
          {actionLocked ? "Pick first" : "Next ball"}
        </button>
        <button
          type='button'
          className={`sn-btn is-ghost ${autoPlay ? "is-active" : ""}`}
          disabled={actionLocked}
          aria-pressed={autoPlay}
          onClick={toggleAutoPlay}>
          {autoPlay ? "Pause" : "Auto"}
        </button>
      </div>
    </div>
  );
}
