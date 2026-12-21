"use client";

import { Fragment } from "react";
import { fmtEcon, fmtOvers, fmtSr } from "@/lib/season/ratings";
import type { InningsState, MatchState } from "@/lib/season/types";
import {
  ImpactBadge,
  impactMarkFor,
  PlayerHead,
  TeamTag,
  teamOf,
} from "./shared";

function ImpactMarkBadge({
  match,
  teamId,
  playerId,
}: {
  match: MatchState;
  teamId: InningsState["battingTeam"];
  playerId: string;
}) {
  const mark = impactMarkFor(match, teamId, playerId);
  if (!mark) return null;
  return <ImpactBadge tone={mark} compact />;
}

function InningsCard({
  inn,
  index,
  match,
}: {
  inn: InningsState;
  index: number;
  match: MatchState;
}) {
  const team = teamOf(inn.battingTeam);
  const batters = inn.batters.filter((b) => b.batted);
  const dnb = inn.batters.filter((b) => !b.batted);
  const bowlers = inn.bowlers.filter(
    (b) =>
      b.balls > 0 ||
      b.runs > 0 ||
      b.wickets > 0 ||
      b.wides > 0 ||
      b.noBalls > 0 ||
      (!inn.closed && b.playerId === inn.currentBowlerId)
  );
  const status = !inn.closed
    ? "Batting"
    : inn.closeReason === "allOut"
      ? "All out"
      : inn.closeReason === "target"
        ? "Target chased"
        : "20 overs";
  return (
    <section
      className='sn-card sn-innings-card'
      aria-label={`${team.name} innings scorecard`}>
      <header
        className='sn-innings-head'
        style={{
          background: `linear-gradient(100deg, ${team.c1}55, ${team.c1}12 55%, transparent)`,
        }}>
        <div className='sn-innings-head-team'>
          <TeamTag id={inn.battingTeam} size={34} label='full' />
          <span className={`sn-innings-status ${inn.closed ? "is-closed" : "is-live"}`}>
            {status}
          </span>
        </div>
        <div className='sn-innings-head-score'>
          <span className='sn-innings-score'>
            {inn.runs}
            <span>/{inn.wickets}</span>
          </span>
          <span className='sn-innings-overs'>
            {fmtOvers(inn.balls)} ov
            <small> · {index === 0 ? "1st innings" : "2nd innings"}</small>
          </span>
        </div>
      </header>

      <div className='sn-tablewrap'>
        <table className='sn-sc-table'>
          <caption className='sn-sr-only'>
            {team.name} batting
          </caption>
          <thead>
            <tr>
              <th scope='col' className='sn-col-name'>
                Batter
              </th>
              <th scope='col' className='sn-col-how'>
                How out
              </th>
              <th scope='col'>R</th>
              <th scope='col'>B</th>
              <th scope='col'>4s</th>
              <th scope='col'>6s</th>
              <th scope='col'>SR</th>
            </tr>
          </thead>
          <tbody>
            {batters.map((b, i) => {
              const striker =
                !inn.closed &&
                inn.batters[inn.strikerIdx]?.playerId === b.playerId &&
                !b.out;
              const nonStriker =
                !inn.closed &&
                inn.batters[inn.nonStrikerIdx]?.playerId === b.playerId &&
                !b.out;
              return (
                <tr
                  key={b.playerId}
                  className={
                    striker ? "is-striker" : nonStriker ? "is-nonstriker" : ""
                  }>
                  <th scope='row' className='sn-col-name'>
                    <span className='sn-sc-player'>
                      <PlayerHead
                        playerId={b.playerId}
                        teamId={inn.battingTeam}
                        name={b.name}
                        size={26}
                      />
                      <span className='sn-sc-player-name'>
                        {b.name}
                        <ImpactMarkBadge
                          match={match}
                          teamId={inn.battingTeam}
                          playerId={b.playerId}
                        />
                        {striker && <span className='sn-sc-star'>*</span>}
                      </span>
                    </span>
                  </th>
                  <td className='sn-col-how'>
                    {b.out ? (
                      <span className='sn-out'>{b.dismissal}</span>
                    ) : (
                      <span className='sn-notout'>
                        {striker ? "batting" : "not out"}
                      </span>
                    )}
                  </td>
                  <td className='sn-num sn-strong'>{b.runs}</td>
                  <td className='sn-num'>{b.balls}</td>
                  <td className='sn-num'>{b.fours}</td>
                  <td className='sn-num'>{b.sixes}</td>
                  <td className='sn-num'>{fmtSr(b.runs, b.balls)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className='sn-sc-extras'>
              <td colSpan={2}>
                Extras{" "}
                <span className='sn-muted'>
                  (wd {inn.wides}, nb {inn.noBalls})
                </span>
              </td>
              <td colSpan={5} className='sn-num sn-strong'>
                {inn.extras}
              </td>
            </tr>
            <tr className='sn-sc-total'>
              <td colSpan={2}>
                Total <span className='sn-muted'>({fmtOvers(inn.balls)} ov)</span>
              </td>
              <td colSpan={5} className='sn-num'>
                {inn.runs}/{inn.wickets}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {dnb.length > 0 && (
        <p className='sn-dnb'>
          <span>Did not bat:</span>{" "}
          {dnb.map((b, i) => (
            <Fragment key={b.playerId}>
              {i > 0 && ", "}
              {b.name}
              <ImpactMarkBadge
                match={match}
                teamId={inn.battingTeam}
                playerId={b.playerId}
              />
            </Fragment>
          ))}
        </p>
      )}

      {inn.fallOfWickets.length > 0 && (
        <p className='sn-fow'>
          <span>Fall of wickets:</span>{" "}
          {inn.fallOfWickets
            .map((f, i) => `${i + 1}-${f.score} (${f.player}, ${f.over} ov)`)
            .join(" · ")}
        </p>
      )}

      <div className='sn-tablewrap sn-bowl-wrap'>
        <table className='sn-sc-table sn-bowl-table'>
          <caption className='sn-sr-only'>
            {teamOf(inn.bowlingTeam).name} bowling
          </caption>
          <thead>
            <tr>
              <th scope='col' className='sn-col-name'>
                Bowling
              </th>
              <th scope='col'>O</th>
              <th scope='col'>R</th>
              <th scope='col'>W</th>
              <th scope='col'>Econ</th>
              <th scope='col'>wd</th>
              <th scope='col'>nb</th>
            </tr>
          </thead>
          <tbody>
            {bowlers.map((b) => {
              const isCurrent =
                !inn.closed && b.playerId === inn.currentBowlerId;
              return (
                <tr key={b.playerId} className={isCurrent ? "is-current" : ""}>
                  <th scope='row' className='sn-col-name'>
                    <span className='sn-sc-player'>
                      <PlayerHead
                        playerId={b.playerId}
                        teamId={inn.bowlingTeam}
                        name={b.name}
                        size={26}
                      />
                      <span className='sn-sc-player-name'>
                        {b.name}
                        <ImpactMarkBadge
                          match={match}
                          teamId={inn.bowlingTeam}
                          playerId={b.playerId}
                        />
                        {isCurrent && <span className='sn-bowl-live'> ●</span>}
                      </span>
                    </span>
                  </th>
                  <td className='sn-num'>{fmtOvers(b.balls)}</td>
                  <td className='sn-num'>{b.runs}</td>
                  <td className='sn-num sn-strong'>{b.wickets}</td>
                  <td className='sn-num'>{fmtEcon(b.runs, b.balls)}</td>
                  <td className='sn-num'>{b.wides}</td>
                  <td className='sn-num'>{b.noBalls}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {match.result?.superOver && index === 1 && (
        <p className='sn-superover-note'>
          Scores level — {match.result.winnerName ?? match.result.winnerTeam} won
          the Super Over
          {match.superOver && match.superOver.rounds.length > 0
            ? ` (${match.superOver.rounds[
                match.superOver.rounds.length - 1
              ].sides
                .map(
                  (s) =>
                    `${teamOf(s.team).short} ${s.runs}/${s.wickets}`
                )
                .join(" · ")})`
            : ""}
          .
        </p>
      )}
    </section>
  );
}

export function FullScorecard({
  match,
  className = "",
}: {
  match: MatchState;
  className?: string;
}) {
  return (
    <div className={`sn-scorecards ${className}`}>
      {match.innings.map((inn, i) => (
        <InningsCard key={i} inn={inn} index={i} match={match} />
      ))}
    </div>
  );
}
