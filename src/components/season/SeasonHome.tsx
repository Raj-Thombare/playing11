"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import type { Team } from "@/data/teams";
import { TEAMS } from "@/data/teams";
import { TEAM_CARD, CARD_WAVE_PATH } from "@/data/teamCard";
import { activeSquad, fullSquad } from "@/lib/season/lineup";
import { playerRating } from "@/lib/season/ratings";
import { clearSeason, readSeason, seasonProgress } from "@/lib/season/storage";
import type { SeasonState } from "@/lib/season/types";
import { MetaChip } from "../MetaChip";
import { SiteHeader } from "../SiteHeader";
import { Chip, TeamTag, teamOf } from "./shared";
import "./season.css";

interface TeamCardSummary {
  team: Team;
  rosterCount: number;
  overseas: number;
  averageRating: number;
  topRating: number;
}

function buildSummaries(): TeamCardSummary[] {
  return TEAMS.map((team) => {
    const full = fullSquad(team.id);
    const available = activeSquad(team.id);
    const ratings = available.map(playerRating);
    const total = ratings.reduce((sum, r) => sum + r, 0);
    return {
      team,
      rosterCount: full.length,
      overseas: full.filter((p) => p.overseas).length,
      averageRating: ratings.length ? Math.round(total / ratings.length) : 0,
      topRating: ratings.length ? Math.max(...ratings) : 0,
    };
  });
}

const HOW_IT_WORKS: Array<{ title: string; text: string }> = [
  {
    title: "Pick your XI & batting order",
    text: "Start from an auto-picked best XI built from the final 2027 squads, then reorder the batting line-up, swap in bench players and nominate an Impact Player.",
  },
  {
    title: "Win the toss, set your tactics",
    text: "Call heads or tails, choose to bat or bowl, and control batting approach or field settings and bowlers over by over.",
  },
  {
    title: "Play every ball or fast-sim",
    text: "Watch each delivery with live commentary, over-by-over charts and a full scorecard — or let the engine simulate the rest instantly.",
  },
  {
    title: "14 league matches, then the playoffs",
    text: "All 70 league fixtures are simulated round by round. The top four qualify for Qualifier 1, the Eliminator, Qualifier 2 and the Final in Ahmedabad.",
  },
  {
    title: "Injuries, table & leaderboards",
    text: "Players can pick up injuries and miss 1–3 matches. Track points, net run rate, Orange Cap, Purple Cap, MVP and season awards.",
  },
];

export function SeasonHome() {
  const [saved, setSaved] = useState<SeasonState | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [pendingTeam, setPendingTeam] = useState<Team | null>(null);

  useEffect(() => {
    setSaved(readSeason());
    setHydrated(true);
  }, []);

  const summaries = useMemo(buildSummaries, []);
  const savedTeam = saved ? teamOf(saved.userTeam) : null;
  const championName =
    saved?.champion ? teamOf(saved.champion).name : undefined;

  const discardSeason = () => {
    clearSeason();
    setSaved(null);
    setDiscardOpen(false);
  };

  const openTeam = (team: Team, event: MouseEvent) => {
    if (saved && saved.userTeam !== team.id) {
      event.preventDefault();
      setPendingTeam(team);
    }
  };

  return (
    <main className='season-room'>
      <div className='pointer-events-none absolute inset-x-0 top-0 h-[1100px] stadium-rings' />
      <div className='pointer-events-none absolute inset-0 vignette' />
      <div className='pointer-events-none absolute inset-0 grain' />

      <div className='sn-wrap'>
        <SiteHeader />

        <div className='sn-home-meta'>
          <MetaChip tone='accent'>
            <span className='sn-home-dot' aria-hidden='true' />
            Manager Mode IPL · 2027 season
          </MetaChip>
          <MetaChip>70 league matches · 14 per franchise</MetaChip>
          <MetaChip>Ball-by-ball or instant fast-sim</MetaChip>
          <MetaChip>Playoffs · Injuries · Season awards</MetaChip>
        </div>

        {/* ----------------------------------------------------- hero */}
        <section className='sn-home-hero anim-up'>
          <div className='sn-home-hero-copy'>
            <div className='sn-kicker'>Manager Mode IPL · 2027</div>
            <h1 className='sn-home-title'>Take charge of your franchise</h1>
            <p className='sn-home-lede'>
              Pick a squad from the final 2027 rosters, set your XI and batting
              order, call the toss and manage every match of a full IPL season
              — ball by ball or at fast-sim speed. Every fixture, score and
              injury is simulated by the game engine.
            </p>
            <div className='sn-home-facts'>
              <span className='sn-fact'>
                <b>14</b>
                <span>league matches per side</span>
              </span>
              <span className='sn-fact'>
                <b>70</b>
                <span>league fixtures simulated</span>
              </span>
              <span className='sn-fact'>
                <b>4</b>
                <span>playoff matches to the final</span>
              </span>
              <span className='sn-fact'>
                <b>20</b>
                <span>over innings — every ball live</span>
              </span>
            </div>
          </div>

          <div className='sn-home-hero-art' aria-hidden='true'>
            <div className='sn-pass'>
              <div className='sn-pass-top'>
                <span>IPL 2027</span>
                <b>Manager pass</b>
              </div>
              <div className='sn-pass-mid'>
                <strong>🏆</strong>
                <span>Road to Ahmedabad</span>
              </div>
              <div className='sn-pass-rows'>
                <span>
                  <i>League</i>
                  <b>14 matches</b>
                </span>
                <span>
                  <i>Squad</i>
                  <b>XI + Impact</b>
                </span>
                <span>
                  <i>Final</i>
                  <b>Narendra Modi Stadium</b>
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* -------------------------------------------------- resume */}
        {hydrated && saved && savedTeam && (
          <section className='sn-resume anim-up'>
            <TeamTag id={saved.userTeam} size={52} label='none' />
            <div className='sn-resume-main'>
              <div className='sn-kicker'>
                Season in progress · {savedTeam.name}
              </div>
              <div className='sn-resume-title'>
                {seasonProgress(saved, championName)}
              </div>
              <div className='sn-resume-sub'>
                Saved in this browser · {saved.userTeam} · Last updated{" "}
                {new Date(saved.updatedAt).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </div>
            </div>
            <div className='sn-resume-actions'>
              {discardOpen ? (
                <>
                  <span className='sn-resume-confirm'>
                    Discard this season for good?
                  </span>
                  <button
                    type='button'
                    className='sn-btn is-danger is-sm'
                    onClick={discardSeason}>
                    Yes, discard
                  </button>
                  <button
                    type='button'
                    className='sn-btn is-ghost is-sm'
                    onClick={() => setDiscardOpen(false)}>
                    Keep season
                  </button>
                </>
              ) : (
                <>
                  <button
                    type='button'
                    className='sn-btn is-ghost is-sm'
                    onClick={() => setDiscardOpen(true)}>
                    Discard
                  </button>
                  <Link
                    href={`/season/${saved.userTeam}`}
                    className='sn-btn is-primary'>
                    {saved.phase === "complete" ? "View season" : "Resume"} ·{" "}
                    {savedTeam.short} →
                  </Link>
                </>
              )}
            </div>
          </section>
        )}

        {/* -------------------------------------------------- picker */}
        <div className='sn-pick-head'>
          <div>
            <div className='sn-kicker'>Choose your franchise</div>
            <h2 className='sn-h2'>Manage one of ten IPL teams</h2>
          </div>
          <span className='sn-pick-note'>
            Squads from the final 2027 rosters · OVR ratings from career
            cricket records (MI, RCB and GT active squads: T20-only data)
          </span>
        </div>

        <div className='sn-pick-grid'>
          {summaries.map(({ team, rosterCount, overseas, averageRating, topRating }, i) => {
            const bar = TEAM_CARD[team.id]?.bar ?? team.c1;
            const ink = TEAM_CARD[team.id]?.ink ?? "#ffffff";
            const isSaved = saved?.userTeam === team.id;
            return (
              <Link
                key={team.id}
                href={`/season/${team.id}`}
                onClick={(e) => openTeam(team, e)}
                className={`sn-pick-card anim-up ${isSaved ? "is-saved" : ""}`}
                style={{
                  animationDelay: `${i * 0.04}s`,
                  boxShadow: `0 24px 60px -40px ${bar}`,
                }}>
                <div
                  className='sn-pick-art'
                  style={{
                    backgroundColor: `color-mix(in srgb, ${bar} 70%, transparent)`,
                  }}>
                  <img
                    src={`/api/team-card?team=${team.id}&kind=bg`}
                    alt=''
                    loading='lazy'
                    className='sn-pick-bg is-desktop'
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                  <img
                    src={`/api/team-card?team=${team.id}&kind=bgm`}
                    alt=''
                    loading='lazy'
                    className='sn-pick-bg is-mobile'
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                  <img
                    src={`/api/team-card?team=${team.id}&kind=logo`}
                    alt=''
                    width={240}
                    height={240}
                    loading='lazy'
                    className='sn-pick-logo'
                    onError={(e) => (e.currentTarget.style.display = "none")}
                  />
                  {isSaved && (
                    <span className='sn-pick-live'>
                      <i aria-hidden='true' /> In progress
                    </span>
                  )}
                  <svg
                    className='sn-pick-wave'
                    viewBox='0 0 332 30'
                    preserveAspectRatio='none'
                    aria-hidden='true'>
                    <path d={CARD_WAVE_PATH} fill={bar} />
                  </svg>
                </div>
                <div
                  className='sn-pick-namebar'
                  style={{ backgroundColor: bar, color: ink }}>
                  <span>{team.name}</span>
                </div>
                <div className='sn-pick-body'>
                  <div className='sn-pick-meta'>
                    <span>{team.city}</span>
                    {team.titles > 0 && (
                      <Chip tone='gold'>🏆 {team.titles}</Chip>
                    )}
                  </div>
                  <div className='sn-pick-rows'>
                    <div>
                      <span>Captain</span>
                      <b>{team.captain ?? "TBA"}</b>
                    </div>
                    <div>
                      <span>Squad</span>
                      <b>
                        {rosterCount} · {overseas} overseas
                      </b>
                    </div>
                    <div>
                      <span>Ratings</span>
                      <b>
                        Avg {averageRating} · Top {topRating}
                      </b>
                    </div>
                    <div>
                      <span>Home venue</span>
                      <b className='sn-pick-venue'>{team.venue}</b>
                    </div>
                  </div>
                  <div className='sn-pick-foot'>
                    <span className='sn-pick-coach'>Coach · {team.coach}</span>
                    <span className='sn-pick-cta'>
                      Manage {team.name} →
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {/* ---------------------------------------------- how / about */}
        <section className='sn-home-info'>
          <div className='sn-card'>
            <div className='sn-kicker'>Manager Mode IPL</div>
            <h3 className='sn-h3'>How it works</h3>
            <ol className='sn-how-list'>
              {HOW_IT_WORKS.map((step, i) => (
                <li key={step.title}>
                  <span className='sn-how-num' aria-hidden='true'>
                    {i + 1}
                  </span>
                  <div>
                    <b>{step.title}</b>
                    <span>{step.text}</span>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div className='sn-card sn-about-card'>
            <div className='sn-kicker'>Before you start</div>
            <h3 className='sn-h3'>Saved locally in your browser</h3>
            <p className='sn-hint'>
              Manager Mode IPL runs entirely in this browser — no account and no
              server writes. One active season is kept at a time, so if you
              start a new career with another franchise you&apos;ll be asked
              before replacing your current save. Refreshing the page resumes
              the season exactly where you left it, including a match in
              progress.
            </p>
            <p className='sn-hint'>
              Player ratings are derived from cricket records only — IPL career
              stats plus international and domestic records for other squads,
              and T20-only IPL, T20I and league records for the MI, RCB and GT
              active squads. Match results are weighted by those ratings, player
              roles,
              match phase and your tactics — chasing sides and favourites win
              more often, but every match is played out, not predicted.
            </p>
            <div className='sn-about-disclaimer'>
              <span className='sn-chip is-gold'>Unofficial fan game</span>
              <p>
                Not affiliated with the Indian Premier League, BCCI or any
                franchise. Fixtures, scores, injuries and awards are
                game-generated and saved in this browser only.
              </p>
            </div>
          </div>
        </section>

        <footer className='sn-foot'>
          <p>
            <b>Manager Mode IPL</b> — an unofficial fan game. Not affiliated
            with the Indian Premier League, BCCI or any franchise. Squads come
            from this site&apos;s IPL 2027 dataset; player ratings are derived
            from career cricket records only, and every fixture, score, injury
            and table is game-generated.
          </p>
        </footer>
      </div>

      {/* -------------------------------------------------- overwrite modal */}
      {pendingTeam && saved && savedTeam && (
        <div
          className='sn-modal-backdrop'
          role='presentation'
          onClick={() => setPendingTeam(null)}>
          <div
            className='sn-modal'
            role='dialog'
            aria-modal='true'
            aria-labelledby='sn-overwrite-title'
            onClick={(e) => e.stopPropagation()}>
            <div className='sn-kicker'>One career per browser</div>
            <h2 id='sn-overwrite-title' className='sn-modal-title'>
              Replace your {savedTeam.name} season?
            </h2>
            <div className='sn-overwrite-teams'>
              <TeamTag id={saved.userTeam} size={38} label='full' />
              <span className='sn-overwrite-vs'>vs</span>
              <TeamTag id={pendingTeam.id} size={38} label='full' />
            </div>
            <p className='sn-modal-copy'>
              Starting fresh as <b>{pendingTeam.name}</b> discards your{" "}
              {savedTeam.name} season — results, table, leaderboards, injuries
              and any match in progress. This cannot be undone.
            </p>
            <div className='sn-modal-actions'>
              <button
                type='button'
                className='sn-btn is-ghost'
                autoFocus
                onClick={() => setPendingTeam(null)}>
                Cancel
              </button>
              <Link
                href={`/season/${saved.userTeam}`}
                className='sn-btn is-gold'>
                Resume {savedTeam.short}
              </Link>
              <Link
                href={`/season/${pendingTeam.id}`}
                className='sn-btn is-danger'
                onClick={() => clearSeason()}>
                Discard &amp; manage {pendingTeam.short}
              </Link>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
