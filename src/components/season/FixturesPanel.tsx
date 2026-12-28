"use client";

import { useEffect, useMemo, useState } from "react";
import type { TeamId } from "@/data/teams";
import { fmtOvers } from "@/lib/season/ratings";
import {
  archivedUserMatch,
  computeTable,
  currentLeagueRound,
  getPlayoffFixture,
  leagueFixtures,
  nextUserFixture,
  playoffFixtures,
  roundFixtures,
  userFixtures,
} from "@/lib/season/season";
import { FullScorecard } from "./Scorecard";
import {
  LEAGUE_ROUNDS,
  type MatchResultRecord,
  type PlayoffStage,
  type SeasonFixture,
  type SeasonState,
} from "@/lib/season/types";
import {
  Chip,
  SectionHead,
  TeamTag,
  VenueFacts,
  WinModePill,
  teamOf,
} from "./shared";

type SubTab = "mine" | "rounds" | "playoffs";

function scoreLine(rec: MatchResultRecord, teamId: TeamId): string {
  const inn = rec.innings.find((i) => i.team === teamId);
  if (!inn) return "";
  return `${inn.runs}/${inn.wickets} (${fmtOvers(inn.balls)})`;
}

function FixtureRow({
  fixture,
  season,
  focused,
  onOpenScorecard,
}: {
  fixture: SeasonFixture;
  season: SeasonState;
  focused?: boolean;
  onOpenScorecard?: (fixtureId: string) => void;
}) {
  const rec = season.results[fixture.id];
  const userTeam = season.userTeam;
  const isUser = fixture.homeTeam === userTeam || fixture.awayTeam === userTeam;
  const isNext = !rec && nextUserFixture(season)?.id === fixture.id;
  const userWon = rec && isUser ? rec.winner === userTeam : null;

  return (
    <article
      id={`fixture-${fixture.id}`}
      className={`sn-fixture ${isUser ? "is-user" : ""} ${
        rec ? "is-played" : ""
      } ${isNext ? "is-next" : ""} ${focused ? "is-focus" : ""}`}>
      <div className='sn-fixture-meta'>
        <span className='sn-fixture-tag'>
          {fixture.stage === "league"
            ? `Match ${fixture.matchNo} · Round ${fixture.round}`
            : fixture.label}
        </span>
        <span className='sn-fixture-venue'>{fixture.venue}</span>
        {isNext ? (
          <Chip tone='gold'>Up next</Chip>
        ) : userWon === true ? (
          <Chip tone='green'>You won</Chip>
        ) : userWon === false ? (
          <Chip tone='red'>You lost</Chip>
        ) : rec ? (
          <Chip tone='muted'>Result</Chip>
        ) : (
          <Chip tone='muted'>Scheduled</Chip>
        )}
      </div>

      <div className='sn-fixture-body'>
        <div
          className={`sn-fx-team ${
            rec?.winner === fixture.homeTeam ? "is-winner" : ""
          }`}>
          <TeamTag id={fixture.homeTeam} size={32} you={fixture.homeTeam === userTeam} />
          <span className='sn-fx-score'>
            {rec ? scoreLine(rec, fixture.homeTeam) : "—"}
          </span>
        </div>
        <div className='sn-fx-mid'>
          {rec ? (
            <>
              <b>{rec.marginText === "Super Over" ? "Super Over" : rec.winner === fixture.homeTeam ? `${teamOf(fixture.homeTeam).short} won` : `${teamOf(fixture.awayTeam).short} won`}</b>
              <small>{rec.marginText === "Super Over" ? "Tied" : rec.marginText}</small>
            </>
          ) : (
            <>
              <b>vs</b>
              <small>{isNext ? "Your next match" : "Yet to play"}</small>
            </>
          )}
        </div>
        <div
          className={`sn-fx-team is-away ${
            rec?.winner === fixture.awayTeam ? "is-winner" : ""
          }`}>
          <TeamTag id={fixture.awayTeam} size={32} you={fixture.awayTeam === userTeam} />
          <span className='sn-fx-score'>
            {rec ? scoreLine(rec, fixture.awayTeam) : "—"}
          </span>
        </div>
      </div>

      <VenueFacts venue={fixture.venue} className='sn-fixture-facts' />

      {rec && (
        <div className='sn-fixture-result'>
          <div className='sn-fixture-result-top'>
            <span>{rec.summary}</span>
            <WinModePill
              winner={rec.winner}
              innings={rec.innings}
              superOver={!!rec.superOver}
            />
          </div>
          <span className='sn-muted'>
            PoM: {rec.playerOfMatch.name} ({rec.playerOfMatch.line})
          </span>
          {onOpenScorecard && (
            <button
              type='button'
              className='sn-text-btn'
              onClick={() => onOpenScorecard(fixture.id)}>
              View scorecard →
            </button>
          )}
        </div>
      )}
    </article>
  );
}

function BracketTeam({
  teamId,
  placeholder,
  winner,
  score,
}: {
  teamId?: TeamId;
  placeholder: string;
  winner?: boolean;
  score?: string;
}) {
  if (!teamId) {
    return (
      <div className='sn-bracket-team is-tbd'>
        <span className='sn-bracket-dot' aria-hidden='true' />
        <span className='sn-bracket-name'>{placeholder}</span>
      </div>
    );
  }
  return (
    <div className={`sn-bracket-team ${winner ? "is-winner" : ""}`}>
      <TeamTag id={teamId} size={26} />
      <span className='sn-bracket-name'>{teamOf(teamId).name}</span>
      {score && <span className='sn-bracket-score'>{score}</span>}
    </div>
  );
}

function BracketNode({
  label,
  matchNo,
  note,
  fixture,
  rec,
  placeholders,
}: {
  label: string;
  matchNo: string;
  note: string;
  fixture?: SeasonFixture;
  rec?: MatchResultRecord;
  placeholders: [string, string];
}) {
  return (
    <div className={`sn-bracket-node ${rec ? "is-done" : ""}`}>
      <div className='sn-bracket-node-head'>
        <span className='sn-bracket-label'>{label}</span>
        <small>{matchNo}</small>
      </div>
      <div className='sn-bracket-teams'>
        <BracketTeam
          teamId={fixture?.homeTeam}
          placeholder={placeholders[0]}
          winner={rec?.winner === fixture?.homeTeam}
          score={rec && fixture ? scoreLine(rec, fixture.homeTeam) : undefined}
        />
        <BracketTeam
          teamId={fixture?.awayTeam}
          placeholder={placeholders[1]}
          winner={rec?.winner === fixture?.awayTeam}
          score={rec && fixture ? scoreLine(rec, fixture.awayTeam) : undefined}
        />
      </div>
      <div className='sn-bracket-node-foot'>
        <div className='sn-bracket-result-line'>
          <span>{rec ? rec.summary : note}</span>
          {rec && (
            <WinModePill
              winner={rec.winner}
              innings={rec.innings}
              superOver={!!rec.superOver}
            />
          )}
        </div>
        {fixture && <span className='sn-bracket-venue'>{fixture.venue}</span>}
        {fixture && (
          <VenueFacts venue={fixture.venue} className='sn-bracket-facts' />
        )}
      </div>
    </div>
  );
}

export function FixturesPanel({
  season,
  focusFixtureId,
}: {
  season: SeasonState;
  focusFixtureId?: string | null;
}) {
  const [subTab, setSubTab] = useState<SubTab>("mine");
  const currentRound = currentLeagueRound(season);
  const [selectedRound, setSelectedRound] = useState(currentRound);
  const [scorecardId, setScorecardId] = useState<string | null>(null);
  const userTeam = season.userTeam;

  useEffect(() => {
    if (!focusFixtureId) return;
    const fixture = season.fixtures.find((f) => f.id === focusFixtureId);
    if (!fixture) return;
    if (fixture.stage !== "league") setSubTab("playoffs");
    else if (fixture.homeTeam === userTeam || fixture.awayTeam === userTeam) {
      setSubTab("mine");
    } else {
      setSubTab("rounds");
      setSelectedRound(fixture.round);
    }
    if (season.results[fixture.id]) setScorecardId(fixture.id);
    window.setTimeout(() => {
      document.getElementById(`fixture-${fixture.id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 50);
  }, [focusFixtureId, season.fixtures, season.results, userTeam]);

  const scorecardMatch = scorecardId
    ? archivedUserMatch(season, scorecardId)
    : null;
  const scorecardRec = scorecardId ? season.results[scorecardId] : undefined;
  const scorecardFixture = scorecardId
    ? season.fixtures.find((f) => f.id === scorecardId)
    : undefined;

  const myFixtures = useMemo(() => userFixtures(season), [season]);
  const minePlayed = myFixtures.filter((f) => !!season.results[f.id]).length;
  const league = useMemo(() => leagueFixtures(season), [season]);
  const leaguePlayed = league.filter((f) => !!season.results[f.id]).length;
  const playoffs = useMemo(() => playoffFixtures(season), [season]);
  const table = useMemo(() => computeTable(season), [season]);

  const roundList = roundFixtures(season, selectedRound);
  const roundDone = roundList.length > 0 && roundList.every((f) => !!season.results[f.id]);

  const poFixture = (stage: PlayoffStage) => getPlayoffFixture(season, stage);
  const poRec = (stage: PlayoffStage) => {
    const f = poFixture(stage);
    return f ? season.results[f.id] : undefined;
  };
  const finalFixture = poFixture("final");
  const finalRec = poRec("final");

  const roundsWithResults = new Set(
    league.filter((f) => !!season.results[f.id]).map((f) => f.round)
  );

  return (
    <div className='sn-fixtures anim-up'>
      <SectionHead
        kicker='Schedule & results'
        title='IPL 2027 Fixtures'
        right={
          <>
            <Chip tone='gold'>{leaguePlayed}/70 league matches played</Chip>
            {playoffs.length > 0 && (
              <Chip tone='purple'>{playoffs.filter((f) => !!season.results[f.id]).length}/4 playoffs</Chip>
            )}
          </>
        }
      />

      <div className='sn-subtabs' role='tablist' aria-label='Fixtures view'>
        {(
          [
            { id: "mine", label: "My fixtures", count: `${minePlayed}/${myFixtures.length}` },
            { id: "rounds", label: "By round", count: `R${currentRound}` },
            { id: "playoffs", label: "Playoffs", count: season.playoffSeeded ? "Live" : "Top 4" },
          ] as Array<{ id: SubTab; label: string; count: string }>
        ).map((t) => (
          <button
            key={t.id}
            type='button'
            role='tab'
            aria-selected={subTab === t.id}
            className={`sn-subtab ${subTab === t.id ? "is-active" : ""}`}
            onClick={() => setSubTab(t.id)}>
            {t.label}
            <span className='sn-subtab-count'>{t.count}</span>
          </button>
        ))}
      </div>

      {subTab === "mine" && (
        <div className='sn-fixture-section'>
          <div className='sn-fixture-list'>
            {myFixtures.map((f) => (
              <FixtureRow
                key={f.id}
                fixture={f}
                season={season}
                focused={focusFixtureId === f.id}
                onOpenScorecard={setScorecardId}
              />
            ))}
          </div>
          {myFixtures.length === 0 && (
            <p className='sn-empty-note'>No fixtures found for {teamOf(userTeam).name}.</p>
          )}
          <p className='sn-hint sn-fixture-note'>
            Your season is 14 league matches — five opponents home and away and
            four once — before the playoffs. Matches are played round by round.
          </p>
        </div>
      )}

      {subTab === "rounds" && (
        <div className='sn-fixture-section'>
          <div className='sn-round-pills' role='group' aria-label='Select round'>
            {Array.from({ length: LEAGUE_ROUNDS }, (_, i) => i + 1).map((r) => {
              const fixtures = league.filter((f) => f.round === r);
              const done = fixtures.length > 0 && fixtures.every((f) => !!season.results[f.id]);
              const started = roundsWithResults.has(r) && !done;
              const hasUser = fixtures.some(
                (f) => f.homeTeam === userTeam || f.awayTeam === userTeam
              );
              return (
                <button
                  key={r}
                  type='button'
                  aria-pressed={selectedRound === r}
                  className={`sn-round-pill ${selectedRound === r ? "is-active" : ""} ${
                    done ? "is-done" : started ? "is-started" : ""
                  } ${hasUser ? "has-user" : ""}`}
                  onClick={() => setSelectedRound(r)}>
                  <b>R{r}</b>
                  <span>{done ? "Done" : started ? "Live" : r === currentRound ? "Next" : "—"}</span>
                </button>
              );
            })}
          </div>
          <div className='sn-round-head'>
            <div>
              <h3 className='sn-h3'>Round {selectedRound}</h3>
              <p className='sn-hint'>
                {roundDone
                  ? "All five matches in this round are complete."
                  : selectedRound === currentRound
                    ? "The current round — your match is simulated first, then the other four finish instantly."
                    : "This round has not started yet. Rounds are played in order."}
              </p>
            </div>
            {roundDone ? (
              <Chip tone='green'>Complete</Chip>
            ) : selectedRound === currentRound ? (
              <Chip tone='gold'>Current round</Chip>
            ) : (
              <Chip tone='muted'>Upcoming</Chip>
            )}
          </div>
          <div className='sn-fixture-list'>
            {roundList.map((f) => (
              <FixtureRow
                key={f.id}
                fixture={f}
                season={season}
                focused={focusFixtureId === f.id}
                onOpenScorecard={setScorecardId}
              />
            ))}
          </div>
        </div>
      )}

      {subTab === "playoffs" && (
        <div className='sn-fixture-section'>
          {!season.playoffSeeded && (
            <div className='sn-alert'>
              <span className='sn-alert-icon' aria-hidden='true'>
                🏆
              </span>
              <div>
                <b>Playoffs unlock after all 70 league matches</b>
                <span>
                  The top four qualify: 1st plays 2nd in Qualifier 1, 3rd plays
                  4th in the Eliminator. Current 4th spot:{" "}
                  {teamOf(table[3].teamId).name} ({table[3].points} pts).
                </span>
              </div>
            </div>
          )}

          <div className='sn-bracket'>
            <div className='sn-bracket-col'>
              <div className='sn-bracket-col-head'>Qualifier 1 &amp; Eliminator</div>
              <BracketNode
                label='Qualifier 1'
                matchNo='Match 71'
                note='Winner goes straight to the Final'
                fixture={poFixture("qualifier1")}
                rec={poRec("qualifier1")}
                placeholders={["League 1st", "League 2nd"]}
              />
              <BracketNode
                label='Eliminator'
                matchNo='Match 72'
                note='Knockout — loser is out'
                fixture={poFixture("eliminator")}
                rec={poRec("eliminator")}
                placeholders={["League 3rd", "League 4th"]}
              />
            </div>
            <div className='sn-bracket-col is-mid'>
              <div className='sn-bracket-col-head'>Qualifier 2</div>
              <BracketNode
                label='Qualifier 2'
                matchNo='Match 73'
                note='Winner meets the Q1 winner in the Final'
                fixture={poFixture("qualifier2")}
                rec={poRec("qualifier2")}
                placeholders={[
                  poRec("qualifier1")
                    ? `${teamOf(poRec("qualifier1")!.loser).short} (Q1 loser)`
                    : "Q1 loser",
                  poRec("eliminator")
                    ? `${teamOf(poRec("eliminator")!.winner).short} (Elim winner)`
                    : "Eliminator winner",
                ]}
              />
            </div>
            <div className='sn-bracket-col'>
              <div className='sn-bracket-col-head'>Final · Ahmedabad</div>
              <BracketNode
                label='Final'
                matchNo='Match 74'
                note='IPL 2027 trophy decider'
                fixture={finalFixture}
                rec={finalRec}
                placeholders={[
                  poRec("qualifier1")
                    ? `${teamOf(poRec("qualifier1")!.winner).short} (Q1 winner)`
                    : "Q1 winner",
                  poRec("qualifier2")
                    ? `${teamOf(poRec("qualifier2")!.winner).short} (Q2 winner)`
                    : "Q2 winner",
                ]}
              />
              {season.champion ? (
                <div className='sn-champion-box'>
                  <div className='sn-kicker'>IPL 2027 Champions</div>
                  <div className='sn-champion-team'>
                    <TeamTag id={season.champion} size={46} label='full' />
                  </div>
                  <div className='sn-champion-trophy' aria-hidden='true'>
                    🏆
                  </div>
                </div>
              ) : (
                <div className='sn-champion-box is-empty'>
                  <div className='sn-kicker'>IPL 2027 Champions</div>
                  <span className='sn-champion-tbd'>To be crowned</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {scorecardId && scorecardRec && (
        <div
          className='sn-modal-backdrop'
          role='dialog'
          aria-modal='true'
          aria-labelledby='sn-scorecard-title'
          onClick={() => setScorecardId(null)}>
          <div
            className='sn-modal sn-scorecard-modal'
            onClick={(e) => e.stopPropagation()}>
            <div className='sn-kicker'>
              {scorecardFixture
                ? scorecardFixture.stage === "league"
                  ? `Match ${scorecardFixture.matchNo}`
                  : scorecardFixture.label
                : "Scorecard"}
            </div>
            <h2 id='sn-scorecard-title' className='sn-modal-title'>
              {scorecardRec.summary}
            </h2>
            {scorecardMatch ? (
              <FullScorecard match={scorecardMatch} />
            ) : (
              <div className='sn-modal-copy'>
                <p>
                  {scorecardRec.innings
                    .map(
                      (inn) =>
                        `${teamOf(inn.team).short} ${inn.runs}/${inn.wickets} (${fmtOvers(inn.balls)})`
                    )
                    .join(" · ")}
                </p>
                <p>
                  Player of the Match: {scorecardRec.playerOfMatch.name} (
                  {scorecardRec.playerOfMatch.line}). Full ball-by-ball cards
                  are kept for your own matches.
                </p>
              </div>
            )}
            <div className='sn-modal-actions'>
              <button
                type='button'
                className='sn-btn is-ghost'
                onClick={() => setScorecardId(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
