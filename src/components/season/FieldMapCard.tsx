"use client";

import { useRef, useState } from "react";
import {
  cycleMatchFieldPost,
  moveMatchFielder,
  resetMatchField,
} from "@/lib/season/engine";
import {
  FIELD_BOUNDARY_RADIUS,
  FIELD_CENTER,
  FIELD_CIRCLE_RADIUS,
  battingHandOf,
  displayFieldPoint,
  placementsOf,
  validateFieldMap,
} from "@/lib/season/tactics";
import type { MatchState } from "@/lib/season/types";

export function FieldMapCard({
  match,
  onApplyMatch,
}: {
  match: MatchState;
  onApplyMatch: (next: MatchState) => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const dragged = useRef(false);
  const inn = match.innings[match.currentInnings];
  const balls = inn?.balls ?? 0;
  const striker = inn?.batters[inn.strikerIdx];
  const hand = battingHandOf(striker?.name ?? "");
  const placements = placementsOf(match.fieldMap, balls);
  const rules = validateFieldMap(match.fieldMap, balls);

  const pointFromEvent = (e: React.PointerEvent) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    return { x, y };
  };

  return (
    <section className='sn-card sn-field-card'>
      <div className='sn-card-head'>
        <span>Custom field</span>
        <span className='sn-muted'>
          {match.fieldMap?.custom ? "Custom" : "Preset"} · {hand}
        </span>
      </div>
      <p className='sn-hint'>
        Drag a fielder to a new spot, or tap one to cycle the next free zone.
        Powerplay allows {rules.outsideLimit} outside the circle.
      </p>
      <svg
        ref={svgRef}
        className='sn-field-map'
        viewBox='0 0 100 100'
        role='img'
        aria-label='Field map. Drag fielders to set a custom field.'
        onPointerMove={(e) => {
          if (dragIdx == null) return;
          const pt = pointFromEvent(e);
          if (!pt) return;
          dragged.current = true;
          onApplyMatch(moveMatchFielder(match, dragIdx, pt.x, pt.y, hand));
        }}
        onPointerUp={() => setDragIdx(null)}
        onPointerLeave={() => setDragIdx(null)}>
        <ellipse
          cx={FIELD_CENTER.x}
          cy={FIELD_CENTER.y}
          rx={FIELD_BOUNDARY_RADIUS}
          ry={FIELD_BOUNDARY_RADIUS}
          className='sn-field-rope'
        />
        <ellipse
          cx={FIELD_CENTER.x}
          cy={FIELD_CENTER.y}
          rx={FIELD_CIRCLE_RADIUS}
          ry={FIELD_CIRCLE_RADIUS}
          className='sn-field-circle'
        />
        <rect x='47.2' y='36' width='5.6' height='18' className='sn-field-pitch' />
        {placements.map((p, i) => {
          const shown = displayFieldPoint(p.x, p.y, hand);
          return (
            <g
              key={`${p.zone}-${i}`}
              className='sn-field-post'
              onPointerDown={(e) => {
                e.preventDefault();
                dragged.current = false;
                svgRef.current?.setPointerCapture?.(e.pointerId);
                setDragIdx(i);
              }}
              onClick={() => {
                if (dragged.current) return;
                onApplyMatch(cycleMatchFieldPost(match, i));
              }}>
              <circle cx={shown.x} cy={shown.y} r='3.1' />
              <text x={shown.x} y={shown.y + 6.4}>
                {p.zone.replace(/[A-Z]/g, (m) => ` ${m.toLowerCase()}`).trim()}
              </text>
            </g>
          );
        })}
      </svg>
      <div className='sn-field-rules'>
        <span>
          {rules.outside}/{rules.outsideLimit} outside
        </span>
        <span>{rules.legSide}/5 leg side</span>
        <span>{rules.behindSquareLeg}/2 behind square</span>
      </div>
      {rules.violations.length > 0 && (
        <p className='sn-validation-msg'>{rules.violations.join(" · ")}</p>
      )}
      <button
        type='button'
        className='sn-btn is-ghost is-sm'
        onClick={() => onApplyMatch(resetMatchField(match))}>
        Reset to {match.field} field
      </button>
    </section>
  );
}
