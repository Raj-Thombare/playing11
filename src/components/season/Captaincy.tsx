"use client";

import { BOWLING_PLANS, momentumLabel } from "@/lib/season/tactics";
import type { BowlingPlan, PitchReport } from "@/lib/season/types";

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

