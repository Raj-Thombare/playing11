"use client";

import { useState } from "react";
import { fmtOvers } from "@/lib/season/ratings";
import { nextUserFixture, userTableRow } from "@/lib/season/season";
import { winModeFor } from "@/lib/season/venues";
import type {
  MatchResult,
  MatchState,
  NewsItem,
  SeasonFixture,
  SeasonState,
} from "@/lib/season/types";
import { FullScorecard } from "./Scorecard";
import { NewsList } from "./NewsList";
import {
  Chip,
  PlayerHead,
  TeamTag,
  VenueFacts,
  teamOf,
} from "./shared";

function postHeading(fixture: SeasonFixture | undefined, match: MatchState): string {
  if (!fixture) return match.label;
  if (fixture.stage === "league") {
    return `Matchday ${fixture.userMatchNo ?? "—"} of 14 · Round ${fixture.round} · ${match.venue}`;
  }
  return `IPL 2027 Playoffs · ${fixture.label} · ${match.venue}`;
}

export function PostMatch({
  season,
  match,
  onContinue,
  onOpenNews,
}: {
  season: SeasonState;
  match: MatchState;
  onContinue: () => void;
  onOpenNews?: (item: NewsItem) => void;
}) {
  const [showCard, setShowCard] = useState(false);
  const result: MatchResult | undefined = match.result;
  if (!result) return null;

  const userTeam = season.userTeam;
  const userWon = result.winnerTeam === userTeam;
  const fixture = season.fixtures.find((f) => f.id === match.fixtureId);
  const winner = teamOf(result.winnerTeam);
  const userRow = userTableRow(season);
  const nextFixture = nextUserFixture(season);
  const seasonDone = season.phase === "complete";
  const pom = result.playerOfMatch;
  const pomTeam = teamOf(pom.team);
  const winMode = result.superOver
    ? null
    : winModeFor(result.winnerTeam, result.inningsSummaries);
  const outcomeText = result.superOver
    ? `${winner.short} won the Super Over`
    : winMode === "chasing"
      ? `${winner.short} won chasing`
      : winMode === "batting-first"
        ? `${winner.short} won batting first`
        : null;

  const sameStage = fixture
    ? season.fixtures.filter(
        (f) =>
          f.id !== fixture.id &&
          f.stage === fixture.stage &&
          (fixture.stage !== "league" || f.round === fixture.round)
      )
    : [];
  const otherResults = sameStage
    .map((f) => ({ fixture: f, rec: season.results[f.id] }))
    .filter((x): x is { fixture: SeasonFixture; rec: NonNullable<typeof x.rec> } => !!x.rec);
  const news = [...season.news].reverse().slice(0, 6);

  const inningsView = result.inningsSummaries
    .map((inn, i) => ({ ...inn, index: i }))
    .sort((a, b) => a.index - b.index);

  return (
    <div className='sn-post anim-up'>
      <section
        className='sn-post-hero'
        style={{
          background: `radial-gradient(620px 280px at 0% 0%, ${winner.c1}66, transparent 72%), radial-gradient(520px 260px at 100% 100%, ${teamOf(result.loserTeam).c1}33, transparent 72%), linear-gradient(140deg, #101830 0%, #070c19 62%, #050810 100%)`,
        }}>
        <div className='sn-post-topline'>
          <span className='sn-kicker'>{postHeading(fixture, match)}</span>
          <Chip tone={userWon ? "green" : "red"}>
            {userWon ? "Victory" : "Defeat"}
          </Chip>
        </div>

        <div className='sn-post-verdict'>
          <div className='sn-post-winnerline'>
            <TeamTag id={result.winnerTeam} size={54} label='none' />
            <h2 className='sn-post-title'>
              {userWon ? `${teamOf(userTeam).name} win!` : `${winner.name} win`}
            </h2>
          </div>
          <p className='sn-post-margin'>
            {result.superOver
              ? `${winner.name} beat ${teamOf(result.loserTeam).name} in a Super Over`
              : `${winner.name} beat ${teamOf(result.loserTeam).name} by ${result.marginText}`}
          </p>
          <p className='sn-post-sub'>
            {userWon
              ? `A big result for your ${teamOf(userTeam).short} side${
                  fixture && fixture.stage !== "league" ? ` in the ${fixture.label}` : ""
                }.`
              : `Tough night for ${teamOf(userTeam).short} — regroup for the next one.`}
          </p>
        </div>

        <div className='sn-post-scores'>
          {inningsView.map((inn) => {
            const t = teamOf(inn.team);
            const isWinner = inn.team === result.winnerTeam;
            const isUser = inn.team === userTeam;
            return (
              <div
                key={`${inn.team}-${inn.index}`}
                className={`sn-post-score ${isWinner ? "is-winner" : ""} ${
                  isUser ? "is-user" : ""
                }`}>
                <div className='sn-post-score-head'>
                  <TeamTag id={inn.team} size={30} label='full' you={isUser} />
                  <span>
                    {inn.index === 0 ? "1st innings" : "2nd innings"}
                  </span>
                </div>
                <div className='sn-post-score-main'>
                  <b>
                    {inn.runs}
                    <span>/{inn.wickets}</span>
                  </b>
                  <small>{fmtOvers(inn.balls)} overs</small>
                </div>
                {isWinner && (
                  <span className='sn-post-score-win'>★ Winning side</span>
                )}
              </div>
            );
          })}
        </div>

        {result.superOver &&
          match.superOver &&
          match.superOver.rounds.length > 0 && (
            <div className='sn-post-superover'>
              <span className='sn-post-superover-kicker'>Super Over</span>
              {match.superOver.rounds[
                match.superOver.rounds.length - 1
              ].sides.map((s) => (
                <div key={s.team} className='sn-post-so-team'>
                  <TeamTag
                    id={s.team}
                    size={24}
                    label='short'
                    you={s.team === userTeam}
                  />
                  <b>
                    {s.runs}/{s.wickets}
                  </b>
                  <small>{s.balls} balls</small>
                </div>
              ))}
            </div>
          )}

        <div className='sn-post-hero-foot'>
          <span>
            Toss:{" "}
            {match.toss.winner
              ? `${teamOf(match.toss.winner).short} won and chose to ${match.toss.decision}`
              : "—"}
          </span>
          {outcomeText && <span>{outcomeText}</span>}
          <VenueFacts venue={match.venue} />
          <span>
            {userRow.position}
            {userRow.position === 1 ? "st" : userRow.position === 2 ? "nd" : userRow.position === 3 ? "rd" : "th"} in the table ·{" "}
            {userRow.points} pts · NRR {userRow.nrr >= 0 ? "+" : ""}
            {userRow.nrr.toFixed(3)}
          </span>
        </div>
      </section>

      <div className='sn-post-grid'>
        <div className='sn-post-main'>
          <section
            className='sn-card sn-pom-card'
            style={{
              background: `linear-gradient(110deg, ${pomTeam.c1}33, rgba(10,15,30,.96) 55%)`,
            }}>
            <div className='sn-card-head'>
              <span>Player of the Match</span>
              <Chip tone='gold'>★ {pom.rating} OVR</Chip>
            </div>
            <div className='sn-pom-row'>
              <PlayerHead
                playerId={pom.playerId}
                teamId={pom.team}
                name={pom.name}
                size={58}
              />
              <div className='sn-pom-id'>
                <b>{pom.name}</b>
                <span>
                  <TeamTag id={pom.team} size={20} />
                  {pom.team === userTeam && <span className='sn-you-chip'>You</span>}
                </span>
              </div>
              <div className='sn-pom-line'>{pom.line}</div>
            </div>
          </section>

          <div className='sn-post-actions'>
            <button
              type='button'
              className='sn-btn is-primary is-big'
              onClick={onContinue}>
              {seasonDone ? "Continue to season awards →" : "Continue →"}
            </button>
            <button
              type='button'
              className={`sn-btn is-ghost ${showCard ? "is-active" : ""}`}
              aria-expanded={showCard}
              onClick={() => setShowCard((v) => !v)}>
              {showCard ? "Hide full scorecard" : "View full scorecard"}
            </button>
          </div>

          {showCard && <FullScorecard match={match} />}
        </div>

        <aside className='sn-post-side'>
          <section className='sn-card sn-post-next'>
            <div className='sn-card-head'>
              <span>{seasonDone ? "Season complete" : "Up next"}</span>
              {seasonDone && <Chip tone='gold'>Final done</Chip>}
            </div>
            {seasonDone ? (
              <>
                <p className='sn-post-next-title'>
                  {season.champion
                    ? `${teamOf(season.champion).name} are the IPL 2027 champions.`
                    : "The season is in the books."}
                </p>
                <p className='sn-hint'>
                  Hit continue for the awards, final standings and playoff
                  results — or stay on the tabs to review your season.
                </p>
              </>
            ) : nextFixture ? (
              <>
                <div className='sn-post-next-teams'>
                  <TeamTag id={nextFixture.homeTeam} size={34} label='none' />
                  <span>vs</span>
                  <TeamTag id={nextFixture.awayTeam} size={34} label='none' />
                  <div>
                    <b>
                      {nextFixture.stage === "league"
                        ? `Matchday ${nextFixture.userMatchNo} · Round ${nextFixture.round}`
                        : nextFixture.label}
                    </b>
                    <small>
                      {teamOf(nextFixture.homeTeam).short} v{" "}
                      {teamOf(nextFixture.awayTeam).short} · {nextFixture.venue}
                    </small>
                  </div>
                </div>
                <p className='sn-hint'>
                  {nextFixture.homeTeam === userTeam || nextFixture.awayTeam === userTeam
                    ? `You face ${teamOf(
                        nextFixture.homeTeam === userTeam
                          ? nextFixture.awayTeam
                          : nextFixture.homeTeam
                      ).name}. Check the treatment room and tweak your XI in My team.`
                    : ""}
                </p>
              </>
            ) : (
              <p className='sn-hint'>No further fixtures are scheduled.</p>
            )}
          </section>

          {otherResults.length > 0 && (
            <section className='sn-card'>
              <div className='sn-card-head'>
                <span>Around the grounds</span>
                <span className='sn-muted'>{otherResults.length} results</span>
              </div>
              <ul className='sn-other-results'>
                {otherResults.map(({ fixture: f, rec }) => (
                  <li key={f.id}>
                    <TeamTag id={rec.winner} size={22} />
                    <div>
                      <b>{rec.summary}</b>
                      <small>
                        {rec.innings
                          .map(
                            (i) =>
                              `${teamOf(i.team).short} ${i.runs}/${i.wickets} (${fmtOvers(i.balls)})`
                          )
                          .join(" · ")}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {news.length > 0 && (
            <section className='sn-card'>
              <div className='sn-card-head'>
                <span>Dugout news</span>
              </div>
              <NewsList items={news} onOpen={onOpenNews} />
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
