"use client";

import type { TeamId } from "@/data/teams";
import { momentumLabel } from "@/lib/season/tactics";
import {
  venueStatsFor,
  venueSummaryFor,
  venueTendency,
} from "@/lib/season/venues";
import type { PitchReport } from "@/lib/season/types";
import { teamOf } from "./shared";

export function PitchReportCard({
  pitch,
  dewLive = false,
}: {
  pitch?: PitchReport;
  dewLive?: boolean;
}) {
  if (!pitch) return null;
  const venueStats = venueStatsFor(pitch.venue);
  const venueTrend = venueTendency(venueStats);
  return (
    <section className='sn-card sn-pitch-card'>
      <div className='sn-card-head'>
        <span>Pitch report</span>
        <span className='sn-muted'>{pitch.venue}</span>
      </div>
      <p className='sn-pitch-summary'>{pitch.summary}</p>
      <div className='sn-pitch-venue-stats' title={venueSummaryFor(pitch.venue)}>
        <div className='sn-pitch-fact'>
          <span>Avg 1st-innings score</span>
          <b>{venueStats.averageScore}</b>
        </div>
        <div className='sn-pitch-fact'>
          <span>
            {venueTrend.side === "chasing"
              ? "Chasing side wins"
              : "Batting-first side wins"}
          </span>
          <b>{venueTrend.pct}%</b>
        </div>
      </div>
      <div className='sn-pitch-split' aria-hidden='true'>
        <i style={{ width: `${venueStats.chaseWinPct}%` }} />
      </div>
      <div className='sn-pitch-split-labels'>
        <span>Chasing {venueStats.chaseWinPct}%</span>
        <span>Batting first {venueStats.batFirstWinPct}%</span>
      </div>
      <div className='sn-pitch-meters'>
        <PitchMeter label='Pace' value={pitch.pace} />
        <PitchMeter label='Spin' value={pitch.spin} />
        <PitchMeter label='Bounce' value={pitch.bounce} />
        <PitchMeter label='Batting' value={pitch.battingEase} />
      </div>
      <div className='sn-pitch-dew'>
        {dewLive
          ? "Dew is on — the ball is skidding through."
          : pitch.dew
            ? "Dew expected under lights in the second innings."
            : "Dry night — grip should hold."}
      </div>
    </section>
  );
}

function PitchMeter({ label, value }: { label: string; value: number }) {
  return (
    <div className='sn-pitch-meter'>
      <span>{label}</span>
      <i style={{ width: `${Math.round(value * 100)}%` }} />
      <b>{Math.round(value * 100)}</b>
    </div>
  );
}

export function MomentumBar({
  value = 0,
  battingTeam,
  bowlingTeam,
}: {
  value?: number;
  battingTeam?: TeamId;
  bowlingTeam?: TeamId;
}) {
  const batting = battingTeam ? teamOf(battingTeam) : null;
  const bowling = bowlingTeam ? teamOf(bowlingTeam) : null;
  const pct = Math.round(((value + 50) / 100) * 100);
  const battingAhead = value >= 12;
  const bowlingAhead = value <= -12;
  const leader = battingAhead ? batting : bowlingAhead ? bowling : null;
  const headline =
    batting && bowling
      ? battingAhead
        ? `${batting.short} ahead`
        : bowlingAhead
          ? `${bowling.short} ahead`
          : "Even contest"
      : momentumLabel(value);
  const detail = momentumLabel(value);
  return (
    <div
      className='sn-momentum'
      title={`Momentum: ${detail}`}
      aria-label={`Momentum: ${headline}. ${detail}.`}>
      <div className='sn-momentum-head'>
        <span>Momentum</span>
        <b className='sn-momentum-lead'>
          {leader && <i style={{ background: leader.c2 }} aria-hidden='true' />}
          {headline}
        </b>
      </div>
      <div
        className='sn-momentum-track'
        aria-hidden='true'
        style={
          batting && bowling
            ? {
                background: `linear-gradient(90deg, ${bowling.c2} 0%, rgba(42, 49, 72, 0.95) 50%, ${batting.c2} 100%)`,
              }
            : undefined
        }>
        <i
          style={{
            left: `${pct}%`,
            background: leader?.c2 ?? "var(--sn-gold)",
          }}
        />
      </div>
      {batting && bowling && (
        <div className='sn-momentum-sides'>
          <span className={bowlingAhead ? "is-leading" : ""}>
            <i style={{ background: bowling.c2 }} aria-hidden='true' />
            {bowling.short}
          </span>
          <span className={battingAhead ? "is-leading" : ""}>
            <i style={{ background: batting.c2 }} aria-hidden='true' />
            {batting.short}
          </span>
        </div>
      )}
    </div>
  );
}

