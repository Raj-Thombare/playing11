"use client";

import type { ReactNode } from "react";
import type { Role, TeamId } from "@/data/teams";
import { playerTypeLabel } from "@/lib/playerType";
import { seasonPlayer, seasonTeams } from "@/lib/season/catalog";
import {
  playerSkills,
  skillLabel,
  type SkillPlayer,
} from "@/lib/season/ratings";
import type { MatchPlayer } from "@/lib/season/types";
import { impactSwapForTeam } from "@/lib/season/engine";
import type { MatchState } from "@/lib/season/types";
import {
  venueStatsFor,
  venueSummaryFor,
  venueTendency,
  winModeFor,
  winModeLabel,
} from "@/lib/season/venues";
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

export function seasonPlayerTypeLabel(
  player: Pick<MatchPlayer, "id" | "role" | "batHand" | "bowlStyle">
): string {
  return playerTypeLabel(seasonPlayer(player.id) ?? player);
}

export function teamOf(id: TeamId) {
  const teams = seasonTeams();
  return teams.find((t) => t.id === id) ?? teams[0];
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
  const player = seasonPlayer(playerId);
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

export type ImpactMark = "in" | "out";

/** Whether a player is the incoming Impact Player or the player swapped out. */
export function impactMarkFor(
  match: MatchState,
  teamId: TeamId,
  playerId: string
): ImpactMark | null {
  const swap = impactSwapForTeam(match, teamId);
  if (!swap) return null;
  if (swap.incoming.id === playerId) return "in";
  if (swap.outgoing?.id === playerId) return "out";
  const replacedIds =
    teamId === match.userTeam
      ? match.userReplacedIds ?? []
      : match.opponentReplacedIds ?? [];
  return replacedIds.includes(playerId) ? "out" : null;
}

export function ImpactBadge({
  tone = "in",
  compact = false,
  className = "",
}: {
  tone?: ImpactMark;
  compact?: boolean;
  className?: string;
}) {
  const label = tone === "in" ? "Impact Player" : "Substituted out";
  return (
    <span
      className={`sn-impact-badge is-${tone} ${
        compact ? "is-compact" : ""
      } ${className}`.trim()}
      role='img'
      title={label}
      aria-label={label}>
      <svg
        viewBox='0 0 24 24'
        fill='none'
        stroke='currentColor'
        strokeWidth='2.6'
        strokeLinecap='round'
        strokeLinejoin='round'
        aria-hidden='true'
        focusable='false'>
        <path d='M4 8h14' />
        <path d='m14 4 4 4-4 4' />
        <path d='M20 16H6' />
        <path d='m10 12-4 4 4 4' />
      </svg>
      {!compact && <span>{tone === "in" ? "Impact" : "Sub out"}</span>}
    </span>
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

export function VenueFacts({
  venue,
  className = "",
}: {
  venue: string;
  className?: string;
}) {
  const stats = venueStatsFor(venue);
  const trend = venueTendency(stats);
  return (
    <span
      className={`sn-venue-facts ${className}`.trim()}
      title={venueSummaryFor(venue)}>
      <span>
        Avg score <b>{stats.averageScore}</b>
      </span>
      <span>
        {trend.label} <b>{trend.pct}%</b>
      </span>
    </span>
  );
}

export function WinModePill({
  winner,
  innings,
  superOver = false,
}: {
  winner: TeamId;
  innings: ReadonlyArray<{ team: TeamId }>;
  superOver?: boolean;
}) {
  const mode = superOver ? null : winModeFor(winner, innings);
  const label = winModeLabel(mode, superOver);
  if (!label) return null;
  const tone = superOver ? "purple" : mode === "chasing" ? "blue" : "gold";
  return (
    <Chip tone={tone} className='sn-win-mode'>
      {label}
    </Chip>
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

export function SkillText({
  player,
  focus = "ovr",
}: {
  player: SkillPlayer;
  focus?: "ovr" | "bat" | "bowl";
}) {
  return <>{skillLabel(player, focus)}</>;
}

/** Squad badge: all-rounders show Bat and Bowl; others keep OVR. */
export function SkillBadge({ player }: { player: SkillPlayer }) {
  const skills = playerSkills(player);
  if (player.role === "AR") {
    return (
      <span
        className='sn-ovr is-split'
        title={`All-rounder · batting ${skills.batting} · bowling ${skills.bowling} · overall ${skills.ovr}`}>
        <span>
          {skills.batting}
          <small>BAT</small>
        </span>
        <span>
          {skills.bowling}
          <small>BOWL</small>
        </span>
      </span>
    );
  }
  return (
    <span
      className='sn-ovr'
      title='OVR — current ability from career cricket records'>
      {skills.ovr}
      <small>OVR</small>
    </span>
  );
}
