"use client";

import {
  BOWLING_PLANS,
  battingHandOf,
  fieldZonePoint,
  isDeepZone,
  matchupNote,
  maxDeepFielders,
  momentumLabel,
  styleLabel,
} from "@/lib/season/tactics";
import { bowlingStyleOf } from "@/lib/season/ratings";
import type { TeamId } from "@/data/teams";
import type {
  BowlingPlan,
  FieldMap,
  MatchPlayer,
  MatchState,
  PitchReport,
} from "@/lib/season/types";
import { PlayerHead } from "./shared";

const SHORT_ZONE: Record<string, string> = {
  slip: "Slip",
  gully: "Gully",
  point: "Pt",
  cover: "Cov",
  midOff: "MO",
  midOn: "MN",
  midwicket: "MW",
  squareLeg: "Sq",
  fineLeg: "FL",
  thirdMan: "3rd",
  deepPoint: "DPt",
  deepCover: "DCv",
  longOff: "LO",
  longOn: "Ln",
  deepMidwicket: "DMW",
  deepSquare: "DSq",
  sweeper: "Swp",
};

export function PitchReportCard({
  pitch,
  dewLive = false,
}: {
  pitch?: PitchReport;
  dewLive?: boolean;
}) {
  if (!pitch) return null;
  return (
    <section className='sn-card sn-pitch-card'>
      <div className='sn-card-head'>
        <span>Pitch report</span>
        <span className='sn-muted'>{pitch.venue}</span>
      </div>
      <p className='sn-pitch-summary'>{pitch.summary}</p>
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

export function MomentumBar({ value = 0 }: { value?: number }) {
  const pct = Math.round(((value + 50) / 100) * 100);
  return (
    <div className='sn-momentum'>
      <div className='sn-momentum-head'>
        <span>Momentum</span>
        <b>{momentumLabel(value)}</b>
      </div>
      <div className='sn-momentum-track' aria-hidden='true'>
        <i style={{ left: `${pct}%` }} />
      </div>
    </div>
  );
}

export function MatchupStrip({
  batter,
  bowler,
  battingTeam,
  bowlingTeam,
}: {
  batter?: { name: string; playerId?: string } | null;
  bowler?: MatchPlayer | null;
  battingTeam?: TeamId;
  bowlingTeam?: TeamId;
}) {
  if (!batter || !bowler) return null;
  const note = matchupNote(batter, bowler);
  const hand = battingHandOf(batter.name);
  const style = styleLabel(bowlingStyleOf(bowler));
  const edgeLabel =
    note.edge === "batter"
      ? "Batter edge"
      : note.edge === "bowler"
        ? "Bowler edge"
        : "Even contest";
  return (
    <div className={`sn-matchup is-${note.edge}`}>
      <div className='sn-matchup-head'>
        <span>Matchup</span>
        <b>{edgeLabel}</b>
      </div>
      <div className='sn-matchup-duel'>
        <div className='sn-matchup-player is-batter'>
          {batter.playerId && battingTeam ? (
            <PlayerHead
              playerId={batter.playerId}
              teamId={battingTeam}
              name={batter.name}
              size={40}
            />
          ) : null}
          <div className='sn-matchup-id'>
            <strong>{batter.name}</strong>
            <small>Batter</small>
          </div>
          <span className='sn-matchup-tag'>{hand}</span>
        </div>
        <span className='sn-matchup-vs'>VS</span>
        <div className='sn-matchup-player is-bowler'>
          {bowlingTeam ? (
            <PlayerHead
              playerId={bowler.id}
              teamId={bowlingTeam}
              name={bowler.name}
              size={40}
            />
          ) : null}
          <div className='sn-matchup-id'>
            <strong>{bowler.name}</strong>
            <small>Bowler</small>
          </div>
          <span className='sn-matchup-tag'>{style}</span>
        </div>
      </div>
      <p className='sn-matchup-note'>{note.text}</p>
    </div>
  );
}

export function FieldMapBoard({
  map,
  balls,
  editable,
  compact = false,
  hand = "RHB",
  onCycle,
}: {
  map?: FieldMap;
  balls: number;
  editable: boolean;
  compact?: boolean;
  hand?: "LHB" | "RHB";
  onCycle?: (index: number) => void;
}) {
  if (!map) return null;
  const deep = map.posts.filter(isDeepZone).length;
  const maxDeep = maxDeepFielders(balls);
  const offSide = hand === "RHB" ? "left" : "right";
  return (
    <div className={`sn-fieldmap ${compact ? "is-compact" : ""}`}>
      <div className='sn-fieldmap-head'>
        <span>Field map</span>
        <small>
          {hand} · {deep}/{maxDeep} deep · {balls < 36 ? "PP" : "Open"}
          {map.custom ? " · custom" : ""}
        </small>
      </div>
      <div
        className='sn-fieldmap-ground'
        role='group'
        aria-label={`Field placements for a ${hand === "LHB" ? "left" : "right"}-handed batter`}>
        <span className='sn-fieldmap-end is-keeper'>Keeper</span>
        <span className='sn-fieldmap-end is-bowler'>Bowler</span>
        <span className={`sn-fieldmap-side is-off is-${offSide}`}>Off</span>
        <span className={`sn-fieldmap-side is-leg is-${offSide === "right" ? "left" : "right"}`}>
          Leg
        </span>
        <div className='sn-fieldmap-ring' />
        <div className='sn-fieldmap-pitch' />
        <div className='sn-fieldmap-keeper' title='Wicketkeeper' />
        {map.posts.map((zone, i) => {
          const pos = fieldZonePoint(zone, hand);
          if (!pos) return null;
          return (
            <button
              key={`${zone}-${i}`}
              type='button'
              className={`sn-fielder ${pos.deep ? "is-deep" : ""}`}
              style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              disabled={!editable}
              title={
                editable
                  ? `${pos.label} — click to move`
                  : pos.label
              }
              onClick={() => onCycle?.(i)}>
              {compact ? SHORT_ZONE[zone] ?? pos.label : pos.label}
            </button>
          );
        })}
      </div>
      {editable && (
        <p className='sn-hint'>
          {compact
            ? `Slip is on the off side, to the ${offSide} for a ${hand}. Tap a fielder to move them.`
            : "Tap a fielder to walk them to the next gap. Powerplay allows two fielders outside the ring."}
        </p>
      )}
    </div>
  );
}

export function BowlingPlanPicker({
  value,
  onChange,
}: {
  value: BowlingPlan;
  onChange: (plan: BowlingPlan) => void;
}) {
  const active = BOWLING_PLANS.find((p) => p.id === value) ?? BOWLING_PLANS[0];
  return (
    <div className='sn-plan-picker'>
      <div className='sn-control-label'>Bowling plan</div>
      <div className='sn-plan-grid'>
        {BOWLING_PLANS.map((plan) => (
          <button
            key={plan.id}
            type='button'
            className={`sn-plan-btn ${value === plan.id ? "is-active" : ""}`}
            onClick={() => onChange(plan.id)}>
            {plan.label}
          </button>
        ))}
      </div>
      <p className='sn-hint'>{active.hint}</p>
    </div>
  );
}

export function TimeoutButton({
  match,
  onCall,
}: {
  match: MatchState;
  onCall: () => void;
}) {
  const used = !!match.timeoutsUsed?.[match.currentInnings];
  const active = !!match.timeoutActive;
  return (
    <button
      type='button'
      className={`sn-btn ${active ? "is-gold" : "is-ghost"} sn-timeout-btn`}
      disabled={used && !active}
      onClick={onCall}>
      {active
        ? `Timeout live · ${match.timeoutBallsLeft ?? 0} ball${
            (match.timeoutBallsLeft ?? 0) === 1 ? "" : "s"
          }`
        : used
          ? "Timeout used this innings"
          : "Call strategic timeout"}
    </button>
  );
}
