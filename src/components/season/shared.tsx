"use client";

import type { ReactNode } from "react";
import type { Role, TeamId } from "@/data/teams";
import { TEAMS } from "@/data/teams";
import { playerById } from "@/data/players";
import { initials } from "@/lib/xi";
import { PlayerPhoto } from "../PlayerPhoto";
import { TeamLogo } from "../TeamLogo";

export const ROLE_CHIP: Record<Role, string> = {
  BAT: "BAT",
  WK: "WK",
  AR: "AR",
  PACE: "PACE",
  SPIN: "SPIN",
};

export function teamOf(id: TeamId) {
  return TEAMS.find((t) => t.id === id) ?? TEAMS[0];
}

export function TeamTag({
  id,
  size = 24,
  label = "short",
  you = false,
  className = "",
}: {
  id: TeamId;
  size?: number;
  label?: "short" | "full" | "none";
  you?: boolean;
  className?: string;
}) {
  const team = teamOf(id);
  return (
    <span className={`sn-teamtag ${className}`}>
      <TeamLogo team={team} size={size} bare />
      {label !== "none" && (
        <span className='sn-teamtag-name'>
          {label === "full" ? team.name : team.short}
        </span>
      )}
      {you && <span className='sn-you-chip'>You</span>}
    </span>
  );
}

export function PlayerHead({
  playerId,
  teamId,
  name,
  size = 34,
  shape = "circle",
  className = "",
}: {
  playerId: string;
  teamId: TeamId;
  name: string;
  size?: number;
  shape?: "circle" | "card";
  className?: string;
}) {
  const team = teamOf(teamId);
  const player = playerById(playerId);
  if (!player) {
    return (
      <span
        className={`sn-avatar-fallback ${className}`}
        aria-hidden
        style={{
          width: size,
          height: size,
          fontSize: Math.max(9, size * 0.32),
          background: `linear-gradient(140deg, ${team.c2}, ${team.c1})`,
          color: team.ink,
          borderRadius: shape === "card" ? "0.45rem" : "50%",
        }}>
        {initials(name)}
      </span>
    );
  }
  return (
    <PlayerPhoto
      player={player}
      c1={team.c1}
      c2={team.c2}
      ink={team.ink}
      size={size}
      shape={shape}
      ring={false}
      className={className}
    />
  );
}

export function FormPills({ form }: { form: ("W" | "L")[] }) {
  if (form.length === 0) {
    return <span className='sn-form-empty'>—</span>;
  }
  return (
    <span className='sn-form' aria-label={`Recent form: ${form.join(" ")}`}>
      {form.map((r, i) => (
        <span
          key={i}
          className={`sn-form-pill ${r === "W" ? "is-w" : "is-l"}`}
          title={r === "W" ? "Won" : "Lost"}>
          {r}
        </span>
      ))}
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  disabled = false,
  size = "md",
}: {
  value: T;
  options: Array<{ value: T; label: string; hint?: string }>;
  onChange: (value: T) => void;
  ariaLabel: string;
  disabled?: boolean;
  size?: "sm" | "md";
}) {
  return (
    <div
      className={`sn-seg ${size === "sm" ? "is-sm" : ""}`}
      role='group'
      aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type='button'
            disabled={disabled}
            aria-pressed={active}
            title={opt.hint}
            className={`sn-seg-btn ${active ? "is-active" : ""}`}
            onClick={() => onChange(opt.value)}>
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function Chip({
  children,
  tone = "default",
  title,
  className = "",
}: {
  children: ReactNode;
  tone?:
    | "default"
    | "gold"
    | "green"
    | "red"
    | "blue"
    | "purple"
    | "muted";
  title?: string;
  className?: string;
}) {
  return (
    <span className={`sn-chip is-${tone} ${className}`} title={title}>
      {children}
    </span>
  );
}

export function SectionHead({
  kicker,
  title,
  right,
}: {
  kicker?: string;
  title: string;
  right?: ReactNode;
}) {
  return (
    <div className='sn-secthead'>
      <div>
        {kicker && <div className='sn-kicker'>{kicker}</div>}
        <h2 className='sn-h2'>{title}</h2>
      </div>
      {right && <div className='sn-secthead-right'>{right}</div>}
    </div>
  );
}
