"use client";

import { useState } from "react";
import {
  bowlerPickerPlayers,
  callTimeout,
  cycleMatchFieldPost,
  impactSwapForTeam,
  lastOverBowlerId,
  selectBowler,
  setApproach,
  setAutoBowler,
  setBowlingPlan,
  setField,
} from "@/lib/season/engine";
import {
  fmtEcon,
  fmtOvers,
  fmtSr,
  ROLE_SHORT,
  splitBowlerChoices,
} from "@/lib/season/ratings";
import {
  MAX_OVERS_PER_BOWLER,
  type Approach,
  type BatterCard,
  type FieldSetting,
  type InningsState,
  type MatchPlayer,
  type MatchState,
  type SeasonState,
} from "@/lib/season/types";
import {
  BowlingPlanPicker,
  FieldMapBoard,
  MatchupStrip,
  MomentumBar,
  PitchReportCard,
  TimeoutButton,
} from "./Captaincy";
import { battingHandOf } from "@/lib/season/tactics";
import { ImpactPanel, OpponentImpactPanel } from "./ImpactPanel";
import { FullScorecard } from "./Scorecard";
import {
  Chip,
  PlayerHead,
  ROLE_CHIP,
  Segmented,
  TeamTag,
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
];

const KEY_KINDS = new Set([
  "wicket",
  "four",
  "six",
  "milestone",
  "innings",
  "match",
  "impact",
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
        <b>{player.name}</b>
        <small>
          {ROLE_SHORT[player.role]} · OVR {player.rating}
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
  if (!inn) return null;

  const battingTeam = teamOf(inn.battingTeam);
  const bowlingTeam = teamOf(inn.bowlingTeam);
  const userIsBatting = inn.battingTeam === match.userTeam;
  const userIsBowling = inn.bowlingTeam === match.userTeam;

  const striker = creaseBatter(inn, inn.strikerIdx);
  const nonStriker = creaseBatter(inn, inn.nonStrikerIdx);
  const bowlerCard = inn.bowlers.find(
    (b) => b.playerId === inn.currentBowlerId
  );
  const bowlingXI = inn.bowlingTeam === match.homeTeam ? match.homeXI : match.awayXI;
  const currentBowler =
    bowlingXI.find((p) => p.id === inn.currentBowlerId) ?? null;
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
  const activeField =
    FIELD_OPTIONS.find((o) => o.value === match.field) ?? FIELD_OPTIONS[1];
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
    if (match.awaitingBowler) return;
    setAutoPlay(true);
  };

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
          {/* --------------------------- at the crease --------------------------- */}
          <section className='sn-card sn-crease-card'>
            <div className='sn-card-head'>
              <span>At the crease</span>
              <span className='sn-muted'>
                {battingTeam.short} · {fmtOvers(inn.balls)} ov
              </span>
            </div>
            <div className='sn-batters'>
              {[striker, nonStriker].map((b, i) => {
                if (!b) return null;
                const onStrike =
                  i === 0 &&
                  inn.batters[inn.strikerIdx]?.playerId === b.playerId;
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
                        {onStrike && (
                          <span className='sn-onstrike' title='On strike'>
                            *
                          </span>
                        )}
                      </div>
                      <div className='sn-batter-role'>
                        {ROLE_CHIP[b.role]} · OVR {b.rating}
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
              })}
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
                      <b>{bowlerCard.name}</b>
                      <small>
                        {ROLE_SHORT[bowlerCard.role]} · {fmtOvers(bowlerCard.balls)} ov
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
            <MatchupStrip
              batter={striker}
              bowler={currentBowler}
              battingTeam={inn.battingTeam}
              bowlingTeam={inn.bowlingTeam}
            />
            <MomentumBar value={match.momentum ?? 0} />
          </section>

          {userIsBowling && match.awaitingBowler && (
            <section
              className='sn-card sn-bowler-pick'
              aria-label={`Choose bowler for over ${overNo}`}>
              <div className='sn-control-label'>
                Choose bowler for over {overNo}{" "}
                <span className='sn-muted'>· max {MAX_OVERS_PER_BOWLER} overs each</span>
              </div>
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
                <FieldMapBoard
                  map={match.fieldMap}
                  balls={inn.balls}
                  editable={false}
                  compact
                  hand={striker ? battingHandOf(striker.name) : "RHB"}
                />
              </>
            ) : (
              <>
                <div className='sn-control-label'>Field setting</div>
                <Segmented
                  value={match.field}
                  options={FIELD_OPTIONS.map(({ value, label }) => ({ value, label }))}
                  onChange={(f) => onApplyMatch(setField(match, f))}
                  ariaLabel='Field setting'
                />
                <p className='sn-hint'>{activeField.hint}</p>
                <FieldMapBoard
                  map={match.fieldMap}
                  balls={inn.balls}
                  editable
                  compact
                  hand={striker ? battingHandOf(striker.name) : "RHB"}
                  onCycle={(index) =>
                    onApplyMatch(cycleMatchFieldPost(match, index))
                  }
                />
                <BowlingPlanPicker
                  value={match.bowlingPlan ?? "stock"}
                  onChange={(plan) => onApplyMatch(setBowlingPlan(match, plan))}
                />
                <div className='sn-control-toggle'>
                  <div>
                    <b>
                      {match.autoBowler
                        ? "Captain will choose on auto"
                        : "Player will choose the bowler"}
                    </b>
                    <span>
                      {match.autoBowler
                        ? "The captain picks a bowler each over"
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

            <TimeoutButton
              match={match}
              onCall={() => onApplyMatch(callTimeout(match))}
            />

            <div className='sn-action-row'>
              <button
                type='button'
                className='sn-btn is-primary is-big'
                disabled={match.awaitingBowler}
                onClick={onAdvanceBall}>
                {match.awaitingBowler ? "Pick a bowler first" : "Bowl next ball"}
              </button>
              <div className='sn-action-sub'>
                <button
                  type='button'
                  className={`sn-btn is-ghost ${autoPlay ? "is-active" : ""}`}
                  disabled={match.awaitingBowler}
                  aria-pressed={autoPlay}
                  title={
                    match.awaitingBowler
                      ? "Pick a bowler to start auto-play"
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

          <PitchReportCard
            pitch={match.pitch}
            dewLive={match.currentInnings === 1 && !!match.pitch?.dew}
          />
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
    </div>
  );
}
