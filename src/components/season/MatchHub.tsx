"use client";

import type { TeamId } from "@/data/teams";
import { fmtPrice } from "@/lib/xi";
import { activeSquad, pickCpuXI, resolveUserLineup } from "@/lib/season/lineup";
import { playerRating } from "@/lib/season/ratings";
import { pitchReportFor } from "@/lib/season/tactics";
import {
  computeTable,
  injuredIdsForTeam,
  nextUserFixture,
  qualificationOutlook,
  teamInjuries,
  userFixtures,
} from "@/lib/season/season";
import type {
  NewsItem,
  SeasonFixture,
  SeasonState,
} from "@/lib/season/types";
import { NewsList } from "./NewsList";
import {
  Chip,
  FormPills,
  PlayerHead,
  ROLE_CHIP,
  TeamTag,
  seasonPlayerTypeLabel,
  teamOf,
} from "./shared";

export function fixtureHeading(
  fixture: SeasonFixture,
  userTeam: TeamId
): string {
  if (fixture.stage === "league") {
    const no = fixture.userMatchNo;
    return `Matchday ${no ?? "—"} of 14 · League match ${fixture.matchNo} · Round ${fixture.round}`;
  }
  const isFinal = fixture.stage === "final";
  return isFinal ? "IPL 2027 Final · Ahmedabad" : `IPL 2027 Playoffs · ${fixture.label}`;
}

export function MatchHub({
  season,
  onStart,
  onFastSimNext,
  onOpenSquad,
  onOpenNews,
}: {
  season: SeasonState;
  onStart: () => void;
  onFastSimNext: () => void;
  onOpenSquad: () => void;
  onOpenNews?: (item: NewsItem) => void;
}) {
  const fixture = nextUserFixture(season);
  const userTeam = season.userTeam;
  const team = teamOf(userTeam);
  const table = computeTable(season);
  const userRow = table.find((r) => r.teamId === userTeam)!;
  const userGames = userFixtures(season).filter(
    (f) => f.stage === "league" && !!season.results[f.id]
  ).length;
  const news = [...season.news].reverse().slice(0, 7);
  const injuries = teamInjuries(season, userTeam);
  const injuredIds = injuredIdsForTeam(season, userTeam);
  const resolved = resolveUserLineup(userTeam, season.lineup, injuredIds);
  const impact = resolved.lineup.impactId
    ? resolved.lineup.order.includes(resolved.lineup.impactId)
      ? null
      : activeSquad(userTeam, injuredIds).find(
          (p) => p.id === resolved.lineup.impactId
        ) ?? null
    : null;
  const substitutes = (resolved.lineup.substituteIds ?? [])
    .map((id) => activeSquad(userTeam, injuredIds).find((p) => p.id === id))
    .filter((p): p is NonNullable<typeof p> => !!p);

  if (!fixture) {
    return (
      <section className='sn-card sn-empty-card anim-up'>
        <div className='sn-kicker'>Season</div>
        <h2 className='sn-h2'>No fixtures remaining</h2>
        <p className='sn-hint'>
          There is nothing left to play in the league stage. Check the Table and
          Fixtures tabs for the playoff picture.
        </p>
      </section>
    );
  }

  const opponent = fixture.homeTeam === userTeam ? fixture.awayTeam : fixture.homeTeam;
  const oppTeam = teamOf(opponent);
  const isHome = fixture.homeTeam === userTeam;
  const top4 = table.slice(0, 4);
  const userInTop4 = userRow.position <= 4;
  const gamesLeft = 14 - userGames;
  const pitch = pitchReportFor(fixture.venue);
  const opponentInjuries = teamInjuries(season, opponent);
  const opponentXI = pickCpuXI(
    opponent,
    injuredIdsForTeam(season, opponent),
    fixture.venue
  );
  const outlook = qualificationOutlook(season);

  return (
    <div className='sn-hub anim-up'>
      <div className='sn-hub-grid'>
        <div className='sn-hub-col'>
          <section
            className='sn-next-card'
            style={{
              background: `radial-gradient(560px 260px at 100% 0%, ${oppTeam.c1}44, transparent 70%), radial-gradient(480px 240px at 0% 100%, ${team.c1}33, transparent 72%), linear-gradient(140deg, #0d1428 0%, #070c19 60%, #050810 100%)`,
            }}>
            <div className='sn-next-top'>
              <div>
                <div className='sn-kicker'>{fixtureHeading(fixture, userTeam)}</div>
                <div className='sn-next-venue'>{fixture.venue}</div>
              </div>
              <Chip tone='gold'>
                {fixture.stage === "league" ? "Next match" : fixture.label}
              </Chip>
            </div>

            <div className='sn-next-teams'>
              <div className='sn-next-team'>
                <TeamTag id={fixture.homeTeam} size={64} label='none' />
                <div className='sn-next-team-text'>
                  <div className='sn-next-teamname'>
                    {teamOf(fixture.homeTeam).name}
                    {fixture.homeTeam === userTeam && (
                      <span className='sn-you-chip'>You</span>
                    )}
                  </div>
                  <div className='sn-next-teamsub'>
                    {fixture.homeTeam === userTeam ? "Home" : "Away"} ·{" "}
                    {teamOf(fixture.homeTeam).captain ?? "Captain TBA"}
                  </div>
                </div>
              </div>
              <div className='sn-next-vs'>
                <span>VS</span>
                <small>{isHome ? `${team.short} host ${oppTeam.short}` : `${team.short} travel to ${oppTeam.short}`}</small>
              </div>
              <div className='sn-next-team is-away'>
                <TeamTag id={fixture.awayTeam} size={64} label='none' />
                <div className='sn-next-team-text'>
                  <div className='sn-next-teamname'>
                    {teamOf(fixture.awayTeam).name}
                    {fixture.awayTeam === userTeam && (
                      <span className='sn-you-chip'>You</span>
                    )}
                  </div>
                  <div className='sn-next-teamsub'>
                    {fixture.awayTeam === userTeam ? "Home" : "Away"} ·{" "}
                    {teamOf(fixture.awayTeam).captain ?? "Captain TBA"}
                  </div>
                </div>
              </div>
            </div>

            <div className='sn-next-meta'>
              <span className='sn-metachip'>
                <i>Venue</i> {fixture.venue}
              </span>
              <span className='sn-metachip'>
                <i>Pitch</i> {pitchReportFor(fixture.venue).dew ? "Dew likely" : "Dry night"}
              </span>
              <span className='sn-metachip'>
                <i>Your form</i>
                <FormPills form={userRow.form} />
              </span>
              <span className='sn-metachip'>
                <i>Table</i> {userRow.position}. {team.short} · {userRow.points} pts
              </span>
              {fixture.stage === "league" && (
                <span className='sn-metachip'>
                  <i>League games left</i> {gamesLeft}
                </span>
              )}
            </div>

            <div className='sn-next-actions'>
              <button
                type='button'
                className='sn-btn is-primary is-big'
                onClick={onStart}>
                {fixture.stage === "league" ? "Go to matchday" : `Play ${fixture.label}`} →
              </button>
              <button
                type='button'
                className='sn-btn is-ghost'
                onClick={onFastSimNext}>
                ⏩ Fast-sim match
              </button>
              <button
                type='button'
                className='sn-btn is-ghost sn-hub-xi-btn'
                onClick={onOpenSquad}>
                XI &amp; tactics
              </button>
            </div>
            <p className='sn-next-note'>
              Call the toss, set your tactics and play every ball — or fast-sim
              it instantly. Pick your XI in <b>My team</b> first; any injured
              player is replaced automatically.
            </p>
          </section>

          <section className='sn-card sn-briefing'>
            <div className='sn-card-head'>
              <span>Pre-match briefing</span>
              <Chip tone='gold'>{pitch.dew ? "Dew likely" : "Dry night"}</Chip>
            </div>
            <p className='sn-hint'>{pitch.summary}</p>
            <div className='sn-brief-grid'>
              <div>
                <div className='sn-control-label'>Pitch</div>
                <p className='sn-hint'>
                  Pace {Math.round(pitch.pace * 100)} · Spin {Math.round(pitch.spin * 100)} ·
                  Bounce {Math.round(pitch.bounce * 100)} · Batting{" "}
                  {Math.round(pitch.battingEase * 100)}
                </p>
              </div>
              <div>
                <div className='sn-control-label'>Qualification</div>
                <p className='sn-hint'>
                  <b>{outlook.headline}.</b> {outlook.detail}
                </p>
              </div>
            </div>
            {injuries.length > 0 && (
              <p className='sn-hint'>
                Your treatment room:{" "}
                {injuries.map((i) => i.playerName).join(", ")}.
              </p>
            )}
            {opponentInjuries.length > 0 && (
              <p className='sn-hint'>
                {oppTeam.short} injuries:{" "}
                {opponentInjuries.map((i) => i.playerName).join(", ")}.
              </p>
            )}
            <div className='sn-control-label'>Likely {oppTeam.short} XI</div>
            <ol className='sn-brief-xi'>
              {opponentXI.map((p, i) => (
                <li key={p.id}>
                  <span>{i + 1}</span>
                  <PlayerHead
                    playerId={p.id}
                    teamId={opponent}
                    name={p.name}
                    size={24}
                  />
                  <b>{p.name}</b>
                  <small>
                    {ROLE_CHIP[p.role]} · {p.rating}
                  </small>
                </li>
              ))}
            </ol>
            <p className='sn-hint'>
              Recommended XI is the probable batting order below. Edit it in My
              team before you go to matchday.
            </p>
          </section>

          {injuries.length > 0 && (
            <div className='sn-alert is-warn'>
              <span className='sn-alert-icon' aria-hidden='true'>
                🩹
              </span>
              <div>
                <b>
                  {injuries.length} player{injuries.length > 1 ? "s" : ""} in the
                  treatment room
                </b>
                <span>
                  {injuries
                    .map(
                      (i) =>
                        `${i.playerName} (${i.description}, out ${i.matchesOut} match${i.matchesOut > 1 ? "es" : ""})`
                    )
                    .join(" · ")}
                  . Your XI has been patched automatically.
                </span>
              </div>
              <button type='button' className='sn-text-btn' onClick={onOpenSquad}>
                Review XI
              </button>
            </div>
          )}

          <section className='sn-card'>
            <div className='sn-card-head'>
              <span>Probable XI · batting order</span>
              <button type='button' className='sn-text-btn' onClick={onOpenSquad}>
                Edit XI →
              </button>
            </div>
            <div className='sn-xi-preview'>
              {resolved.players.map((p, i) => (
                <div key={p.id} className='sn-xi-prev-row'>
                  <span className='sn-xi-num'>{i + 1}</span>
                  <PlayerHead
                    playerId={p.id}
                    teamId={userTeam}
                    name={p.name}
                    size={30}
                  />
                  <div className='sn-xi-prev-info'>
                    <span className='sn-xi-prev-name'>
                      {p.name}
                      {team.captain === p.name && <em className='sn-cap-tag'>C</em>}
                    </span>
                    <span className='sn-xi-prev-meta'>
                      {ROLE_CHIP[p.role]} · {seasonPlayerTypeLabel(p)} · {fmtPrice(p.price)}
                      {p.overseas ? " · ✈" : ""}
                    </span>
                  </div>
                  <span className='sn-xi-prev-ovr'>
                    OVR {playerRating(p)}
                  </span>
                </div>
              ))}
            </div>
            {impact && (
              <div className='sn-xi-impact'>
                <span className='sn-xi-impact-label'>Impact Player</span>
                <span className='sn-xi-impact-name'>
                  <PlayerHead
                    playerId={impact.id}
                    teamId={userTeam}
                    name={impact.name}
                    size={26}
                  />
                  {impact.name}
                  <small>
                    {ROLE_CHIP[impact.role]} · {seasonPlayerTypeLabel(impact)} ·{" "}
                    {impact.overseas ? "Overseas" : "Indian"}
                  </small>
                </span>
              </div>
            )}
            {substitutes.length > 0 && (
              <p className='sn-hint'>
                Substitutes: {substitutes.map((p) => p.name).join(", ")}
              </p>
            )}
          </section>
        </div>

        <aside className='sn-hub-col sn-hub-side'>
          <section className='sn-card'>
            <div className='sn-card-head'>
              <span>Points table</span>
              <span className='sn-muted'>Top 4 qualify</span>
            </div>
            <div className='sn-mini-table'>
              <div className='sn-mini-row is-head'>
                <span>#</span>
                <span>Team</span>
                <span>P</span>
                <span>Pts</span>
                <span>NRR</span>
              </div>
              {top4.map((r) => (
                <div
                  key={r.teamId}
                  className={`sn-mini-row ${r.teamId === userTeam ? "is-user" : ""}`}>
                  <span className='sn-mini-pos'>{r.position}</span>
                  <TeamTag id={r.teamId} size={22} />
                  <span>{r.played}</span>
                  <b>{r.points}</b>
                  <span
                    className={
                      r.nrr > 0 ? "sn-pos-nrr" : r.nrr < 0 ? "sn-neg-nrr" : ""
                    }>
                    {r.nrr >= 0 ? "+" : ""}
                    {r.nrr.toFixed(3)}
                  </span>
                </div>
              ))}
              {!userInTop4 && (
                <div className='sn-mini-row is-user is-user-below'>
                  <span className='sn-mini-pos'>{userRow.position}</span>
                  <TeamTag id={userTeam} size={22} />
                  <span>{userRow.played}</span>
                  <b>{userRow.points}</b>
                  <span
                    className={
                      userRow.nrr > 0
                        ? "sn-pos-nrr"
                        : userRow.nrr < 0
                          ? "sn-neg-nrr"
                          : ""
                    }>
                    {userRow.nrr >= 0 ? "+" : ""}
                    {userRow.nrr.toFixed(3)}
                  </span>
                </div>
              )}
            </div>
            <p className='sn-hint sn-mini-note'>
              {season.phase === "league"
                ? `${userRow.won}W · ${userRow.lost}L · ${userRow.points} pts from ${userRow.played} played${
                    userGames > 0 && userRow.played > 0
                      ? ` · NRR ${userRow.nrr >= 0 ? "+" : ""}${userRow.nrr.toFixed(3)}`
                      : ""
                  }`
                : season.phase === "playoffs"
                  ? "League stage done — playoff cricket begins."
                  : "Season complete."}
            </p>
          </section>

          <section className='sn-card'>
            <div className='sn-card-head'>
              <span>Dugout news</span>
            </div>
            <NewsList items={news} onOpen={onOpenNews} />
          </section>
        </aside>
      </div>
    </div>
  );
}
