"use client";

import Link from "next/link";
import { useMemo } from "react";
import { fmtOvers } from "@/lib/season/ratings";
import { computeTable, seasonAwards } from "@/lib/season/season";
import type { LeaderRow, LeagueStage, SeasonState } from "@/lib/season/types";
import { TablePanel } from "./TablePanel";
import { Chip, PlayerHead, TeamTag, teamOf } from "./shared";

const PO_ORDER: Array<{ stage: Exclude<LeagueStage, "league">; label: string }> = [
  { stage: "qualifier1", label: "Qualifier 1" },
  { stage: "eliminator", label: "Eliminator" },
  { stage: "qualifier2", label: "Qualifier 2" },
  { stage: "final", label: "Final" },
];

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}

function AwardCard({
  kicker,
  title,
  row,
  format,
  tone,
}: {
  kicker: string;
  title: string;
  row: LeaderRow | null;
  format: (value: number) => string;
  tone: "orange" | "purple" | "gold";
}) {
  if (!row) {
    return (
      <div className={`sn-award-card is-${tone}`}>
        <div className='sn-award-kicker'>{kicker}</div>
        <div className='sn-award-title'>{title}</div>
        <p className='sn-hint'>No qualifying player.</p>
      </div>
    );
  }
  return (
    <div className={`sn-award-card is-${tone}`}>
      <div className='sn-award-head'>
        <div>
          <div className='sn-award-kicker'>{kicker}</div>
          <div className='sn-award-title'>{title}</div>
        </div>
        <div className='sn-award-value'>{format(row.value)}</div>
      </div>
      <div className='sn-award-row'>
        <PlayerHead
          playerId={row.playerId}
          teamId={row.teamId}
          name={row.name}
          size={48}
        />
        <div className='sn-award-id'>
          <b>{row.name}</b>
          <span>
            <TeamTag id={row.teamId} size={20} />
            <small>OVR {row.rating}</small>
          </span>
        </div>
      </div>
      <div className='sn-award-detail'>{row.detail}</div>
    </div>
  );
}

export function SeasonEnd({
  season,
  onNewSeason,
}: {
  season: SeasonState;
  onNewSeason: () => void;
}) {
  const table = useMemo(() => computeTable(season), [season]);
  const awards = useMemo(() => seasonAwards(season), [season]);
  const champion = season.champion ? teamOf(season.champion) : null;
  const runnerUp = season.runnerUp ? teamOf(season.runnerUp) : null;
  const userTeam = teamOf(season.userTeam);
  const userRow = table.find((r) => r.teamId === season.userTeam);
  const userWon = season.champion === season.userTeam;
  const userRunnerUp = season.runnerUp === season.userTeam;
  const finalFixture = season.fixtures.find((f) => f.stage === "final");
  const finalRec = finalFixture ? season.results[finalFixture.id] : undefined;

  const playoffRows = PO_ORDER.map(({ stage, label }) => {
    const fixture = season.fixtures.find((f) => f.stage === stage);
    const rec = fixture ? season.results[fixture.id] : undefined;
    return { stage, label, fixture, rec };
  });

  const userCopy = userWon
    ? `You guided ${userTeam.name} all the way to the IPL 2027 title. Take a bow, champion.`
    : userRunnerUp
      ? `Heartbreak in the final — ${userTeam.name} finish as IPL 2027 runners-up.`
      : userRow
        ? `${userTeam.name} finished ${ordinal(userRow.position)} on ${userRow.points} points (${userRow.won}W–${userRow.lost}L, NRR ${userRow.nrr >= 0 ? "+" : ""}${userRow.nrr.toFixed(3)}). Go again next season.`
        : "";

  return (
    <div className='sn-end anim-up'>
      <section
        className='sn-end-hero'
        style={{
          background: champion
            ? `radial-gradient(640px 300px at 50% -10%, ${champion.c1}88, transparent 72%), linear-gradient(160deg, #131a2e 0%, #080d1a 60%, #050810 100%)`
            : undefined,
        }}>
        <div className='sn-end-trophy' aria-hidden='true'>
          🏆
        </div>
        <div className='sn-kicker'>IPL 2027 · Season complete</div>
        <h2 className='sn-end-title'>
          {champion ? `${champion.name} are champions` : "Season complete"}
        </h2>
        {champion && (
          <div className='sn-end-champ'>
            <TeamTag id={champion.id} size={56} label='none' />
            <div>
              <b>{champion.name}</b>
              <span>
                {runnerUp ? `Beat ${runnerUp.name} in the final` : "IPL 2027 winners"}
                {finalRec ? ` · ${finalRec.marginText === "Super Over" ? "Super Over" : finalRec.marginText}` : ""}
              </span>
            </div>
          </div>
        )}
        <p className='sn-end-copy'>{userCopy}</p>

        {finalRec && (
          <div className='sn-end-final-scores'>
            {finalRec.innings.map((inn, i) => (
              <div
                key={`${inn.team}-${i}`}
                className={`sn-end-final-score ${
                  inn.team === finalRec.winner ? "is-winner" : ""
                }`}>
                <TeamTag id={inn.team} size={26} label='full' />
                <b>
                  {inn.runs}/{inn.wickets}
                </b>
                <small>{fmtOvers(inn.balls)} ov</small>
              </div>
            ))}
            <Chip tone='gold'>Final · Narendra Modi Stadium</Chip>
          </div>
        )}

        {userRow && (
          <div className='sn-end-usercard'>
            <span>
              <i>Your finish</i>
              <b>{ordinal(userRow.position)}</b>
            </span>
            <span>
              <i>Record</i>
              <b>
                {userRow.won}W – {userRow.lost}L
              </b>
            </span>
            <span>
              <i>Points</i>
              <b>{userRow.points}</b>
            </span>
            <span>
              <i>NRR</i>
              <b>
                {userRow.nrr >= 0 ? "+" : ""}
                {userRow.nrr.toFixed(3)}
              </b>
            </span>
          </div>
        )}

        <div className='sn-end-actions'>
          <button type='button' className='sn-btn is-primary is-big' onClick={onNewSeason}>
            Start a new season →
          </button>
          <Link href='/season' className='sn-btn is-ghost'>
            Franchise picker
          </Link>
        </div>
      </section>

      <section className='sn-end-awards' aria-label='Season awards'>
        <AwardCard
          kicker='Orange Cap'
          title='Leading run-scorer'
          row={awards.orangeCap}
          format={(v) => `${v} runs`}
          tone='orange'
        />
        <AwardCard
          kicker='Purple Cap'
          title='Leading wicket-taker'
          row={awards.purpleCap}
          format={(v) => `${v} wkts`}
          tone='purple'
        />
        <AwardCard
          kicker='MVP'
          title='Most Valuable Player'
          row={awards.mvp}
          format={(v) => `${v} pts`}
          tone='gold'
        />
      </section>

      <div className='sn-end-grid'>
        <section className='sn-card sn-end-playoffs'>
          <div className='sn-card-head'>
            <span>Playoff results</span>
            <span className='sn-muted'>Road to the final</span>
          </div>
          <ol className='sn-end-po-list'>
            {playoffRows.map(({ stage, label, fixture, rec }) => (
              <li
                key={stage}
                className={`sn-end-po-item ${rec ? "is-done" : ""} ${
                  stage === "final" ? "is-final" : ""
                }`}>
                <div className='sn-end-po-label'>{label}</div>
                {fixture ? (
                  <div className='sn-end-po-teams'>
                    <TeamTag
                      id={fixture.homeTeam}
                      size={24}
                      you={fixture.homeTeam === season.userTeam}
                      className={rec?.winner === fixture.homeTeam ? "is-winner" : ""}
                    />
                    <span>v</span>
                    <TeamTag
                      id={fixture.awayTeam}
                      size={24}
                      you={fixture.awayTeam === season.userTeam}
                      className={rec?.winner === fixture.awayTeam ? "is-winner" : ""}
                    />
                    <span className='sn-end-po-res'>{rec ? rec.marginText : "TBD"}</span>
                  </div>
                ) : (
                  <div className='sn-end-po-teams sn-muted'>Yet to be decided</div>
                )}
                {rec && <p className='sn-end-po-summary'>{rec.summary}</p>}
                {rec && (
                  <p className='sn-end-po-scores'>
                    {rec.innings
                      .map(
                        (i) =>
                          `${teamOf(i.team).short} ${i.runs}/${i.wickets} (${fmtOvers(i.balls)})`
                      )
                      .join(" · ")}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </section>

        <TablePanel season={season} embedded />
      </div>
    </div>
  );
}
