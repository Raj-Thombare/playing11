"use client";

import { Fragment, useMemo } from "react";
import { computeTable, qualificationOutlook } from "@/lib/season/season";
import type { SeasonState } from "@/lib/season/types";
import { Chip, FormPills, SectionHead, TeamTag, teamOf } from "./shared";

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

export function TablePanel({
  season,
  embedded = false,
}: {
  season: SeasonState;
  embedded?: boolean;
}) {
  const table = useMemo(() => computeTable(season), [season]);
  const userTeam = season.userTeam;
  const userRow = table.find((r) => r.teamId === userTeam) ?? table[0];
  const anyPlayed = table.some((r) => r.played > 0);
  const leagueDone =
    table.every((r) => r.played >= 14) || season.phase !== "league";
  const outlook = useMemo(() => qualificationOutlook(season), [season]);

  return (
    <section className={`sn-table-panel ${embedded ? "is-embedded" : "anim-up"}`}>
      {!embedded && (
        <SectionHead
          kicker='Standings'
          title='IPL 2027 Points Table'
          right={
            <>
              <Chip tone='gold'>Top 4 → Playoffs</Chip>
              <Chip tone='blue'>2 pts per win</Chip>
            </>
          }
        />
      )}

      {!embedded && (
        <div className='sn-table-summary'>
          <div className='sn-stat-tile'>
            <span>Your position</span>
            <b>{ordinal(userRow.position)}</b>
            <small>{teamOf(userTeam).name}</small>
          </div>
          <div className='sn-stat-tile'>
            <span>Points</span>
            <b>{userRow.points}</b>
            <small>
              {userRow.won}W · {userRow.lost}L from {userRow.played}
            </small>
          </div>
          <div className='sn-stat-tile'>
            <span>Net run rate</span>
            <b className={userRow.nrr > 0 ? "sn-pos-nrr" : userRow.nrr < 0 ? "sn-neg-nrr" : ""}>
              {userRow.nrr >= 0 ? "+" : ""}
              {userRow.nrr.toFixed(3)}
            </b>
            <small>
              {userRow.runsFor} for · {userRow.runsAgainst} against
            </small>
          </div>
          <div className='sn-stat-tile'>
            <span>Recent form</span>
            <b>
              <FormPills form={userRow.form} />
            </b>
            <small>Last {userRow.form.length || 0} completed</small>
          </div>
        </div>
      )}

      <section className='sn-card sn-qualify-card'>
        <div className='sn-card-head'>
          <span>Qualification tracker</span>
          <Chip tone={outlook.locked || outlook.inTop4 ? "green" : outlook.eliminated ? "red" : "gold"}>
            {outlook.headline}
          </Chip>
        </div>
        <p className='sn-hint'>{outlook.detail}</p>
        {outlook.playoffPath && <p className='sn-hint'>{outlook.playoffPath}</p>}
        {season.phase === "league" && outlook.remaining > 0 && (
          <p className='sn-qualify-meta'>
            {outlook.points} pts · {outlook.played} played · {outlook.remaining}{" "}
            left
            {outlook.winsNeeded != null && !outlook.inTop4
              ? ` · need ${outlook.winsNeeded} win${outlook.winsNeeded === 1 ? "" : "s"}`
              : ""}
          </p>
        )}
      </section>

      <div className='sn-card sn-table-card'>
        <div className='sn-tablewrap'>
          <table className='sn-standings'>
            <caption className='sn-sr-only'>
              IPL 2027 league standings with points and net run rate
            </caption>
            <thead>
              <tr>
                <th scope='col' className='sn-st-pos'>
                  #
                </th>
                <th scope='col' className='sn-st-team'>
                  Team
                </th>
                <th scope='col' title='Played'>
                  P
                </th>
                <th scope='col' title='Won'>
                  W
                </th>
                <th scope='col' title='Lost'>
                  L
                </th>
                <th scope='col' title='Points'>
                  Pts
                </th>
                <th scope='col' title='Net run rate'>
                  NRR
                </th>
                <th scope='col' className='sn-st-form'>
                  Form
                </th>
              </tr>
            </thead>
            <tbody>
              {table.map((row) => {
                const top4 = row.position <= 4;
                const isUser = row.teamId === userTeam;
                return (
                  <Fragment key={row.teamId}>
                    <tr
                      className={`${top4 ? "is-top4" : ""} ${isUser ? "is-user" : ""}`}>
                      <td className='sn-st-pos'>
                        <span className={`sn-pos-badge ${top4 ? "is-top4" : ""}`}>
                          {row.position}
                        </span>
                      </td>
                      <th scope='row' className='sn-st-team'>
                        <TeamTag
                          id={row.teamId}
                          size={28}
                          label='full'
                          you={isUser}
                        />
                      </th>
                      <td className='sn-num'>{row.played}</td>
                      <td className='sn-num'>{row.won}</td>
                      <td className='sn-num'>{row.lost}</td>
                      <td className='sn-num sn-strong sn-st-pts'>{row.points}</td>
                      <td
                        className={`sn-num sn-st-nrr ${
                          row.nrr > 0
                            ? "sn-pos-nrr"
                            : row.nrr < 0
                              ? "sn-neg-nrr"
                              : "sn-muted"
                        }`}>
                        {row.played === 0
                          ? "—"
                          : `${row.nrr >= 0 ? "+" : ""}${row.nrr.toFixed(3)}`}
                      </td>
                      <td className='sn-st-form'>
                        <FormPills form={row.form} />
                      </td>
                    </tr>
                    {row.position === 4 && table.length > 4 && (
                      <tr className='sn-cutline' aria-hidden='true'>
                        <td colSpan={8}>
                          <span>Playoff qualification line</span>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className='sn-table-note'>
          {anyPlayed
            ? leagueDone
              ? "League stage complete — the top four have been seeded into the playoffs."
              : "Two points for a win. Teams level on points are separated by net run rate."
            : "No matches played yet. Standings update after every completed fixture."}{" "}
          <span className='sn-muted'>
            NRR: a side bowled out is deemed to have faced its full 20 overs.
          </span>
        </p>
      </div>
    </section>
  );
}
