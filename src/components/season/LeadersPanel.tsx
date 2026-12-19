"use client";

import { useMemo, useState } from "react";
import {
  leadersFor,
  seasonAwards,
  type LeaderCategory,
} from "@/lib/season/season";
import type { LeaderRow, SeasonState } from "@/lib/season/types";
import { Chip, PlayerHead, SectionHead, TeamTag, teamOf } from "./shared";

const CATEGORIES: Array<{
  id: LeaderCategory;
  label: string;
  short: string;
  valueLabel: string;
  format: (v: number) => string;
  note: string;
}> = [
  {
    id: "runs",
    label: "Most runs",
    short: "Runs",
    valueLabel: "runs",
    format: (v) => String(v),
    note: "Runs scored across the season.",
  },
  {
    id: "wickets",
    label: "Most wickets",
    short: "Wickets",
    valueLabel: "wkts",
    format: (v) => String(v),
    note: "Wickets taken across the season.",
  },
  {
    id: "sixes",
    label: "Most sixes",
    short: "Sixes",
    valueLabel: "sixes",
    format: (v) => String(v),
    note: "Maximums hit across the season.",
  },
  {
    id: "sr",
    label: "Best strike rate",
    short: "Strike rate",
    valueLabel: "SR",
    format: (v) => v.toFixed(1),
    note: "Minimum 20 balls faced.",
  },
  {
    id: "economy",
    label: "Best economy",
    short: "Economy",
    valueLabel: "econ",
    format: (v) => v.toFixed(2),
    note: "Minimum 12 balls bowled.",
  },
  {
    id: "mvp",
    label: "Most Valuable Player",
    short: "MVP",
    valueLabel: "pts",
    format: (v) => String(v),
    note: "Batting, boundary and bowling impact points.",
  },
];

function CapCard({
  tone,
  kicker,
  row,
  value,
  teamId,
}: {
  tone: "orange" | "purple" | "gold";
  kicker: string;
  row: LeaderRow | null;
  value: string;
  teamId: SeasonState["userTeam"];
}) {
  if (!row) {
    return (
      <div className={`sn-cap-card is-${tone}`}>
        <div className='sn-cap-kicker'>{kicker}</div>
        <div className='sn-cap-empty'>Leaderboard opens after the first match</div>
      </div>
    );
  }
  const isUser = row.teamId === teamId;
  return (
    <div className={`sn-cap-card is-${tone}`}>
      <div className='sn-cap-kicker'>{kicker}</div>
      <div className='sn-cap-row'>
        <PlayerHead
          playerId={row.playerId}
          teamId={row.teamId}
          name={row.name}
          size={52}
        />
        <div className='sn-cap-id'>
          <b>{row.name}</b>
          <span>
            <TeamTag id={row.teamId} size={20} label='short' you={isUser} />
            <small>{row.detail.split(" · ")[0]}</small>
          </span>
        </div>
        <div className='sn-cap-value'>{value}</div>
      </div>
    </div>
  );
}

export function LeadersPanel({ season }: { season: SeasonState }) {
  const [category, setCategory] = useState<LeaderCategory>("runs");
  const awards = useMemo(() => seasonAwards(season), [season]);
  const rows = useMemo(() => leadersFor(season, category), [season, category]);
  const meta = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0];
  const userTeam = season.userTeam;
  const hasStats = Object.keys(season.stats).length > 0;

  return (
    <div className='sn-leaders anim-up'>
      <SectionHead
        kicker='Stats centre'
        title='IPL 2027 Leaderboards'
        right={
          <>
            <Chip tone='gold'>Updated after every match</Chip>
            <Chip tone='muted'>All 10 franchises</Chip>
          </>
        }
      />

      <div className='sn-cap-cards'>
        <CapCard
          tone='orange'
          kicker='Orange Cap · Leading run-scorer'
          row={awards.orangeCap}
          value={awards.orangeCap ? `${awards.orangeCap.value} runs` : "—"}
          teamId={userTeam}
        />
        <CapCard
          tone='purple'
          kicker='Purple Cap · Leading wicket-taker'
          row={awards.purpleCap}
          value={awards.purpleCap ? `${awards.purpleCap.value} wkts` : "—"}
          teamId={userTeam}
        />
        <CapCard
          tone='gold'
          kicker='MVP · Most valuable player'
          row={awards.mvp}
          value={awards.mvp ? `${awards.mvp.value} pts` : "—"}
          teamId={userTeam}
        />
      </div>

      <div className='sn-cat-tabs' role='tablist' aria-label='Leaderboard category'>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            type='button'
            role='tab'
            aria-selected={category === c.id}
            className={`sn-cat-tab ${category === c.id ? "is-active" : ""}`}
            onClick={() => setCategory(c.id)}>
            {c.label}
          </button>
        ))}
      </div>

      <section className='sn-card sn-leader-card'>
        <div className='sn-leader-head'>
          <div>
            <h3 className='sn-h3'>{meta.label}</h3>
            <p className='sn-hint'>{meta.note}</p>
          </div>
          <Chip tone='blue'>Top {rows.length || 12}</Chip>
        </div>

        {!hasStats || rows.length === 0 ? (
          <div className='sn-empty-state'>
            <span aria-hidden='true'>📊</span>
            <b>No qualifying players yet</b>
            <p>
              Leaderboards fill up as matches are played. Start your next
              matchday and the runs, wickets and MVP points will appear here.
            </p>
          </div>
        ) : (
          <ol className='sn-leader-list'>
            {rows.map((row, i) => {
              const isUser = row.teamId === userTeam;
              const rank = i + 1;
              return (
                <li
                  key={row.playerId}
                  className={`sn-leader-row ${isUser ? "is-user" : ""} ${
                    rank <= 3 ? `is-top is-rank-${rank}` : ""
                  }`}>
                  <span className={`sn-rank ${rank <= 3 ? `is-rank-${rank}` : ""}`}>
                    {rank}
                  </span>
                  <PlayerHead
                    playerId={row.playerId}
                    teamId={row.teamId}
                    name={row.name}
                    size={42}
                  />
                  <div className='sn-leader-id'>
                    <div className='sn-leader-name'>
                      {row.name}
                      {isUser && <span className='sn-you-chip'>You</span>}
                    </div>
                    <div className='sn-leader-sub'>
                      <TeamTag id={row.teamId} size={18} label='short' />
                      <span>{teamOf(row.teamId).name}</span>
                    </div>
                  </div>
                  <div className='sn-leader-val'>
                    <b className={category === "economy" ? "is-good" : ""}>
                      {meta.format(row.value)}
                    </b>
                    <small>{meta.valueLabel}</small>
                  </div>
                  <div className='sn-leader-detail'>{row.detail}</div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <p className='sn-hint sn-leader-note'>
        Player ratings are derived from this game&apos;s auction and retention
        prices; every run and wicket above is simulated by the match engine.
      </p>
    </div>
  );
}
