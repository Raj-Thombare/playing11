"use client";

import { useState } from "react";
import {
  bowlNextBall,
  callToss,
  chooseTossDecision,
  setApproach,
  setBowlingPlan,
  setField,
  startMatch,
  startSecondInnings,
} from "@/lib/season/engine";
import { fmtEcon, fmtOvers } from "@/lib/season/ratings";
import type {
  MatchPlayer,
  MatchState,
  SeasonState,
  UserLineup,
} from "@/lib/season/types";
import { BowlingPlanPicker, PitchReportCard } from "./Captaincy";
import { ImpactPanel, OpponentImpactPanel } from "./ImpactPanel";
import { LiveMatch } from "./LiveMatch";
import { FullScorecard } from "./Scorecard";
import { SquadView } from "./SquadView";
import { Chip, PlayerHead, ROLE_CHIP, Segmented, TeamTag, teamOf } from "./shared";

function otherSide(match: MatchState, teamId: MatchState["userTeam"]) {
  return teamId === match.homeTeam ? match.awayTeam : match.homeTeam;
}

function TeamHero({
  teamId,
  you,
  captain,
  role,
}: {
  teamId: MatchState["userTeam"];
  you?: boolean;
  captain?: string;
  role?: string;
}) {
  const team = teamOf(teamId);
  return (
    <div className='sn-toss-team'>
      <TeamTag id={teamId} size={72} label='none' />
      <div className='sn-toss-team-text'>
        <div className='sn-toss-teamname'>
          {team.name}
          {you && <span className='sn-you-chip'>You</span>}
        </div>
        <div className='sn-toss-teamsub'>
          {role ? `${role} · ` : ""}Captain: {captain ?? "TBA"}
        </div>
      </div>
    </div>
  );
}

function XIList({
  players,
  teamId,
  you,
  impact,
  impactUsed = false,
}: {
  players: MatchPlayer[];
  teamId: MatchState["userTeam"];
  you?: boolean;
  impact?: MatchPlayer | null;
  impactUsed?: boolean;
}) {
  const team = teamOf(teamId);
  return (
    <section className='sn-card sn-xi-card'>
      <div className='sn-card-head'>
        <TeamTag id={teamId} size={26} label='full' you={you} />
        <span className='sn-muted'>{you ? "Your XI" : "Opponent XI"}</span>
      </div>
      <ol className='sn-xi-list'>
        {players.map((p, i) => (
          <li key={p.id} className='sn-xi-item'>
            <span className='sn-xi-num'>{i + 1}</span>
            <PlayerHead playerId={p.id} teamId={teamId} name={p.name} size={32} />
            <span className='sn-xi-info'>
              <span className='sn-xi-name'>
                {p.name}
                {team.captain === p.name && <em className='sn-cap-tag'>C</em>}
              </span>
              <span className='sn-xi-role'>
                {ROLE_CHIP[p.role]} · {p.overseas ? `${p.country} ✈` : "India"}
              </span>
            </span>
            <span className='sn-ovr' title='Game rating (derived from auction price)'>
              {p.rating}
            </span>
          </li>
        ))}
      </ol>
      <div className='sn-xi-impact'>
        <span className='sn-xi-impact-label'>Impact Player</span>
        {impact ? (
          <span className='sn-xi-impact-name'>
            <PlayerHead
              playerId={impact.id}
              teamId={teamId}
              name={impact.name}
              size={26}
            />
            {impact.name}
            <small>
              {ROLE_CHIP[impact.role]} · OVR {impact.rating}
              {impactUsed ? " · Used" : " · Impact"}
            </small>
          </span>
        ) : (
          <span className='sn-muted'>None nominated</span>
        )}
      </div>
    </section>
  );
}

function TossStage({
  match,
  onApplyMatch,
  onFastSim,
}: {
  match: MatchState;
  onApplyMatch: (next: MatchState) => void;
  onFastSim: () => void;
}) {
  const user = teamOf(match.userTeam);
  const opp = teamOf(otherSide(match, match.userTeam));
  const toss = match.toss;
  const waitingDecision = toss.called && toss.userWon && !toss.decision;

  return (
    <div className='sn-stage anim-up'>
      <div className='sn-stage-head'>
        <div>
          <div className='sn-kicker'>Toss · {match.label}</div>
          <h2 className='sn-stage-title'>
            {teamOf(match.homeTeam).name} <span>vs</span> {teamOf(match.awayTeam).name}
          </h2>
          <div className='sn-stage-sub'>{match.venue}</div>
        </div>
        <Chip tone='gold'>Toss</Chip>
      </div>

      <section className='sn-card sn-toss-card'>
        <div className='sn-toss-teams'>
          <TeamHero
            teamId={match.userTeam}
            you
            captain={user.captain}
            role='You'
          />
          <div className='sn-toss-vs'>
            <span>VS</span>
            <small>{match.label}</small>
          </div>
          <TeamHero
            teamId={opp.id}
            captain={opp.captain}
            role='Opponent'
          />
        </div>

        {!toss.called && (
          <div className='sn-toss-call'>
            <div className='sn-coin' aria-hidden='true'>
              <span>₹</span>
            </div>
            <h3 className='sn-toss-q'>Call it in the air</h3>
            <p className='sn-toss-hint'>
              {user.captain ?? "Your captain"} is out in the middle with the match
              referee. Call heads or tails — win it and you choose whether to bat
              or bowl.
            </p>
            <div className='sn-call-btns'>
              <button
                type='button'
                className='sn-call-btn'
                onClick={() => onApplyMatch(callToss(match, "heads"))}>
                <span className='sn-call-icon' aria-hidden='true'>
                  H
                </span>
                Heads
              </button>
              <button
                type='button'
                className='sn-call-btn is-tails'
                onClick={() => onApplyMatch(callToss(match, "tails"))}>
                <span className='sn-call-icon' aria-hidden='true'>
                  T
                </span>
                Tails
              </button>
            </div>
            <button type='button' className='sn-text-btn' onClick={onFastSim}>
              Skip the toss — fast-sim the whole match
            </button>
          </div>
        )}

        {waitingDecision && (
          <div className='sn-toss-call anim-pop'>
            <div className='sn-coin is-result' aria-hidden='true'>
              <span>{toss.coin === "heads" ? "H" : "T"}</span>
            </div>
            <div className='sn-toss-outcome'>
              <Chip tone='green'>You called {toss.call} — it&apos;s {toss.coin}!</Chip>
              <h3 className='sn-toss-q'>{user.name} won the toss</h3>
              <p className='sn-toss-hint'>
                What&apos;s the call, {user.captain ?? "skipper"}? Set a target or
                chase under lights at {match.venue}.
              </p>
            </div>
            <div className='sn-choice-grid'>
              <button
                type='button'
                className='sn-choice-card'
                onClick={() => onApplyMatch(chooseTossDecision(match, "bat"))}>
                <span className='sn-choice-icon' aria-hidden='true'>
                  🏏
                </span>
                <span className='sn-choice-title'>Bat first</span>
                <span className='sn-choice-desc'>
                  Post a total and squeeze {opp.short} with scoreboard pressure.
                </span>
                <span className='sn-choice-cta'>Choose to bat →</span>
              </button>
              <button
                type='button'
                className='sn-choice-card is-alt'
                onClick={() => onApplyMatch(chooseTossDecision(match, "bowl"))}>
                <span className='sn-choice-icon' aria-hidden='true'>
                  🎯
                </span>
                <span className='sn-choice-title'>Bowl first</span>
                <span className='sn-choice-desc'>
                  Chase with a target in front of you and the equation known.
                </span>
                <span className='sn-choice-cta'>Choose to bowl →</span>
              </button>
            </div>
          </div>
        )}
      </section>
      <PitchReportCard pitch={match.pitch} />
    </div>
  );
}

function ReadyStage({
  season,
  match,
  onApplyMatch,
  onFastSim,
  onSaveLineup,
}: {
  season: SeasonState;
  match: MatchState;
  onApplyMatch: (next: MatchState) => void;
  onFastSim: () => void;
  onSaveLineup: (lineup: UserLineup) => void;
}) {
  const [lineupDirty, setLineupDirty] = useState(false);
  const winner = match.toss.winner ? teamOf(match.toss.winner) : null;
  const userWonToss = match.toss.userWon;
  const decision = match.toss.decision;
  const user = teamOf(match.userTeam);
  const opp = teamOf(otherSide(match, match.userTeam));
  const oppXI = match.userIsHome ? match.awayXI : match.homeXI;
  const winnerBatsFirst = decision === "bat";
  const battingFirstId = winnerBatsFirst
    ? match.toss.winner!
    : otherSide(match, match.toss.winner!);
  const userBatsFirst = battingFirstId === match.userTeam;

  return (
    <div className='sn-stage anim-up'>
      <div className='sn-stage-head'>
        <div>
          <div className='sn-kicker'>Team sheets in · {match.label}</div>
          <h2 className='sn-stage-title'>
            {user.name} <span>vs</span> {opp.name}
          </h2>
          <div className='sn-stage-sub'>{match.venue}</div>
        </div>
        <Chip tone='gold'>Ready</Chip>
      </div>

      <div className='sn-toss-banner'>
        <span className='sn-toss-banner-icon' aria-hidden='true'>
          🪙
        </span>
        <div>
          <b>
            {winner?.name} won the toss and elected to {decision} first.
          </b>
          <span>
            {userWonToss
              ? `You called ${match.toss.call}; the coin landed ${match.toss.coin}.`
              : `Coin landed ${match.toss.coin}${match.toss.call ? ` (you called ${match.toss.call})` : ""}.`}{" "}
            {userBatsFirst
              ? `${user.short} bat first — set the total.`
              : `${opp.short} bat first — ${user.short} bowl first.`}
          </span>
        </div>
        <Chip tone={userBatsFirst ? "blue" : "gold"}>
          {userBatsFirst ? "You bat first" : "You bowl first"}
        </Chip>
      </div>

      <PitchReportCard pitch={match.pitch} />

      <div className='sn-ready-grid'>
        <XIList
          players={oppXI}
          teamId={opp.id}
          impact={match.opponentImpactPlayer}
          impactUsed={match.opponentImpactUsed}
        />
      </div>

      <div className='sn-ready-edit'>
        <SquadView
          season={season}
          onSave={onSaveLineup}
          onDirtyChange={setLineupDirty}
        />
      </div>

      <div className='sn-stage-actions'>
        <button
          type='button'
          className='sn-btn is-primary is-big'
          disabled={lineupDirty}
          onClick={() => onApplyMatch(startMatch(match))}>
          Start match →
        </button>
        <button
          type='button'
          className='sn-btn is-ghost'
          disabled={lineupDirty}
          onClick={onFastSim}>
          ⏩ Fast-sim match
        </button>
        <span className='sn-stage-note'>
          {lineupDirty
            ? "Save your XI and Impact Player before starting."
            : "You can still edit the XI, substitutes and Impact Player. After the first ball the team sheet locks."}
        </span>
      </div>
    </div>
  );
}

function BreakStage({
  match,
  onApplyMatch,
  onFastSim,
}: {
  match: MatchState;
  onApplyMatch: (next: MatchState) => void;
  onFastSim: () => void;
}) {
  const first = match.innings[0];
  const batTeam = teamOf(first.battingTeam);
  const bowlTeam = teamOf(first.bowlingTeam);
  const target = match.target ?? first.runs + 1;
  const userBowlingNext = first.battingTeam === match.userTeam;
  const userXI = match.userIsHome ? match.homeXI : match.awayXI;
  const topBat = [...first.batters]
    .filter((b) => b.batted)
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 3);
  const topBowl = [...first.bowlers]
    .filter((b) => b.balls > 0 || b.wides > 0 || b.noBalls > 0)
    .sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)
    .slice(0, 3);
  const rrr = (target / 20).toFixed(2);

  return (
    <div className='sn-stage anim-up'>
      <div className='sn-stage-head'>
        <div>
          <div className='sn-kicker'>Innings break · {match.label}</div>
          <h2 className='sn-stage-title'>
            {batTeam.name} post <span>{first.runs}/{first.wickets}</span>
          </h2>
          <div className='sn-stage-sub'>
            {fmtOvers(first.balls)} overs · {match.venue}
          </div>
        </div>
        <Chip tone='gold'>Innings break</Chip>
      </div>

      <div className='sn-break-grid'>
        <section
          className='sn-break-card'
          style={{
            background: `radial-gradient(520px 220px at 0% 0%, ${batTeam.c1}55, transparent 70%), linear-gradient(140deg, rgba(14,20,38,.98), rgba(6,10,20,.98))`,
          }}>
          <div className='sn-break-top'>
            <TeamTag id={first.battingTeam} size={46} label='full' />
            <div className='sn-break-score'>
              {first.runs}
              <span>/{first.wickets}</span>
              <small>
                {fmtOvers(first.balls)} ov · RR {(first.runs / Math.max(1, first.balls / 6)).toFixed(2)}
              </small>
            </div>
          </div>
          <div className='sn-break-performers'>
            <div>
              <div className='sn-control-label'>Top batters</div>
              {topBat.map((b) => (
                <div key={b.playerId} className='sn-break-perf-row'>
                  <PlayerHead
                    playerId={b.playerId}
                    teamId={first.battingTeam}
                    name={b.name}
                    size={26}
                  />
                  <span className='sn-break-perf-name'>{b.name}</span>
                  <b>
                    {b.runs}
                    <small>
                      ({b.balls})
                    </small>
                  </b>
                </div>
              ))}
            </div>
            <div>
              <div className='sn-control-label'>Top bowlers</div>
              {topBowl.map((b) => (
                <div key={b.playerId} className='sn-break-perf-row'>
                  <PlayerHead
                    playerId={b.playerId}
                    teamId={first.bowlingTeam}
                    name={b.name}
                    size={26}
                  />
                  <span className='sn-break-perf-name'>{b.name}</span>
                  <b>
                    {b.wickets}/{b.runs}
                    <small> ({fmtOvers(b.balls)})</small>
                  </b>
                </div>
              ))}
            </div>
          </div>
          <PitchReportCard
            pitch={match.pitch}
            dewLive={!!match.pitch?.dew}
          />
          <div className='sn-break-plan'>
            <div className='sn-control-label'>Innings-break call</div>
            {userBowlingNext ? (
              <>
                <Segmented
                  value={match.field}
                  options={[
                    { value: "defend", label: "Defend" },
                    { value: "normal", label: "Normal" },
                    { value: "attack", label: "Attack" },
                  ]}
                  onChange={(f) => onApplyMatch(setField(match, f))}
                  ariaLabel='Second innings field'
                />
                <BowlingPlanPicker
                  value={match.bowlingPlan ?? "stock"}
                  onChange={(plan) => onApplyMatch(setBowlingPlan(match, plan))}
                />
              </>
            ) : (
              <>
                <Segmented
                  value={match.approach}
                  options={[
                    { value: "steady", label: "Steady" },
                    { value: "normal", label: "Normal" },
                    { value: "attack", label: "Attack" },
                  ]}
                  onChange={(a) => onApplyMatch(setApproach(match, a))}
                  ariaLabel='Chase approach'
                />
                <p className='sn-hint'>
                  Set the chase intent before the first ball of the second innings.
                </p>
              </>
            )}
          </div>
          <div className='sn-break-chase'>
            <div>
              <span className='sn-kicker'>The chase</span>
              <b>
                {bowlTeam.name} need {target} run{target === 1 ? "" : "s"} from 120
                balls
              </b>
              <small>
                Required rate {rrr} · Target {target}
                {userBowlingNext ? " · You are defending" : " · You are chasing"}
              </small>
            </div>
            <Chip tone={userBowlingNext ? "gold" : "blue"}>
              {userBowlingNext ? "Bowling 2nd" : "Batting 2nd"}
            </Chip>
          </div>
          <div className='sn-break-actions'>
            <button
              type='button'
              className='sn-btn is-primary is-big'
              onClick={() => onApplyMatch(startSecondInnings(match))}>
              Start 2nd innings →
            </button>
            <button type='button' className='sn-btn is-ghost' onClick={onFastSim}>
              ⏩ Fast-sim rest of match
            </button>
          </div>
        </section>

        <div className='sn-break-side'>
          <ImpactPanel match={match} onApplyMatch={onApplyMatch} />
          <OpponentImpactPanel match={match} />
          {!userBowlingNext && (
            <XIList
              players={userXI}
              teamId={match.userTeam}
              you
              impact={match.impactPlayer}
              impactUsed={match.impactUsed}
            />
          )}
          <section className='sn-card'>
            <details className='sn-details'>
              <summary>1st innings full scorecard</summary>
              <FullScorecard match={match} className='is-embedded' />
            </details>
          </section>
          <section className='sn-card sn-break-note'>
            <div className='sn-card-head'>
              <span>Dugout notes</span>
            </div>
            <p className='sn-hint'>
              {bowlTeam.short} conceded {first.extras} extras ({first.wides} wides,{" "}
              {first.noBalls} no-balls).{" "}
              {first.wickets >= 6
                ? "The bowling side will fancy this chase."
                : "The batting side will back themselves to defend it."}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

export function MatchCentre({
  season,
  match,
  onApplyMatch,
  onFastSim,
  onFastForwardInnings,
  onSaveLineup,
  autoPlay,
  setAutoPlay,
}: {
  season: SeasonState;
  match: MatchState;
  onApplyMatch: (next: MatchState) => void;
  onFastSim: () => void;
  onFastForwardInnings: () => void;
  onSaveLineup: (lineup: UserLineup) => void;
  autoPlay: boolean;
  setAutoPlay: (value: boolean) => void;
}) {
  const [view, setView] = useState<"commentary" | "scorecard">("commentary");
  const [feedFilter, setFeedFilter] = useState<"all" | "key">("all");
  const [feedLimit, setFeedLimit] = useState(60);

  if (match.stage === "toss") {
    return (
      <TossStage match={match} onApplyMatch={onApplyMatch} onFastSim={onFastSim} />
    );
  }
  if (match.stage === "ready") {
    return (
      <ReadyStage
        season={season}
        match={match}
        onApplyMatch={onApplyMatch}
        onFastSim={onFastSim}
        onSaveLineup={onSaveLineup}
      />
    );
  }
  if (match.stage === "break") {
    return (
      <BreakStage match={match} onApplyMatch={onApplyMatch} onFastSim={onFastSim} />
    );
  }
  if (match.stage === "live") {
    return (
      <LiveMatch
        season={season}
        match={match}
        autoPlay={autoPlay}
        setAutoPlay={setAutoPlay}
        onApplyMatch={onApplyMatch}
        onAdvanceBall={() => onApplyMatch(bowlNextBall(match))}
        onFastSim={onFastSim}
        onFastForwardInnings={onFastForwardInnings}
        view={view}
        setView={setView}
        feedFilter={feedFilter}
        setFeedFilter={setFeedFilter}
        feedLimit={feedLimit}
        setFeedLimit={setFeedLimit}
      />
    );
  }
  return null;
}
