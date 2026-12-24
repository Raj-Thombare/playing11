"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TeamId } from "@/data/teams";
import { autoSelectBatter, bowlNextBallAuto } from "@/lib/season/engine";
import {
  acknowledgeUserResult,
  computeTable,
  createSeason,
  fastForwardActiveInnings,
  fastSimActiveMatch,
  finishMatch,
  leagueMatchesPlayed,
  setUserLineup,
  startNextMatch,
  teamInjuries,
} from "@/lib/season/season";
import {
  clearSeason,
  readSeason,
  seasonProgress,
  writeSeason,
} from "@/lib/season/storage";
import {
  BATTER_PICK_SECONDS,
  type MatchState,
  type SeasonState,
  type UserLineup,
} from "@/lib/season/types";
import { SiteHeader } from "../SiteHeader";
import { ConfirmSkip, type SkipKind } from "./ConfirmSkip";
import { FixturesPanel } from "./FixturesPanel";
import { LeadersPanel } from "./LeadersPanel";
import { MatchCentre } from "./MatchCentre";
import { MatchHub } from "./MatchHub";
import { PostMatch } from "./PostMatch";
import { SeasonEnd } from "./SeasonEnd";
import { SquadView } from "./SquadView";
import { TablePanel } from "./TablePanel";
import { TeamTag, teamOf } from "./shared";
import { AUTO_PLAY_MS, type AutoPlaySpeed } from "./LiveMatch";
import type { NewsItem } from "@/lib/season/types";
import "./season.css";

type Tab = "match" | "squad" | "table" | "fixtures" | "leaders";

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: "match", label: "Matchday", icon: "🏏" },
  { id: "squad", label: "My team", icon: "👥" },
  { id: "table", label: "Table", icon: "📊" },
  { id: "fixtures", label: "Fixtures", icon: "📅" },
  { id: "leaders", label: "Leaders", icon: "🏆" },
];

export function SeasonGame({ teamId }: { teamId: TeamId }) {
  const router = useRouter();
  const team = teamOf(teamId);

  const [state, setState] = useState<SeasonState | null>(null);
  const stateRef = useRef<SeasonState | null>(null);
  const [savedOther, setSavedOther] = useState<SeasonState | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<Tab>("match");
  const [autoPlay, setAutoPlay] = useState(false);
  const [autoPlaySpeed, setAutoPlaySpeed] = useState<AutoPlaySpeed>("normal");
  const [batterSecondsLeft, setBatterSecondsLeft] = useState<number | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [skipConfirm, setSkipConfirm] = useState<SkipKind | null>(null);
  const [focusFixtureId, setFocusFixtureId] = useState<string | null>(null);
  const [focusPlayerId, setFocusPlayerId] = useState<string | null>(null);

  /* ---------------------------------------------------------------- */
  /* hydration & persistence                                          */
  /* ---------------------------------------------------------------- */

  useEffect(() => {
    const saved = readSeason();
    if (saved && saved.userTeam !== teamId) {
      stateRef.current = null;
      setState(null);
      setSavedOther(saved);
      setHydrated(true);
      return;
    }
    if (saved) {
      stateRef.current = saved;
      setState(saved);
      setSavedOther(null);
      setHydrated(true);
      return;
    }
    const fresh = createSeason(teamId);
    writeSeason(fresh);
    stateRef.current = fresh;
    setState(fresh);
    setSavedOther(null);
    setHydrated(true);
  }, [teamId]);

  const commit = useCallback((next: SeasonState) => {
    stateRef.current = next;
    setState(next);
    writeSeason(next);
  }, []);

  /* ---------------------------------------------------------------- */
  /* match lifecycle                                                  */
  /* ---------------------------------------------------------------- */

  const applyMatch = useCallback(
    (next: MatchState) => {
      const cur = stateRef.current;
      if (!cur) return;
      const live = cur.activeMatch;
      if (live && next.fixtureId === live.fixtureId) {
        if (next.eventSeq < live.eventSeq) return;
        if (live.impactUsed && !next.impactUsed) return;
        if (
          live.pendingImpact &&
          !next.pendingImpact &&
          !next.impactUsed &&
          next.eventSeq <= live.eventSeq
        ) {
          return;
        }
        if (live.opponentImpactUsed && !next.opponentImpactUsed) return;
      }
      if (next.stage === "complete") {
        setAutoPlay(false);
        commit(finishMatch(cur, next));
        return;
      }
      // Once the user picks an opener or the next batter, resume batting
      // automatically instead of making them press Auto-play again.
      if (
        live &&
        next.fixtureId === live.fixtureId &&
        live.awaitingBatter &&
        !next.awaitingBatter &&
        next.stage === "live" &&
        !next.awaitingBowler
      ) {
        setAutoPlay(true);
      }
      if (next.stage !== "live" || next.awaitingBowler || next.awaitingBatter) {
        setAutoPlay(false);
      }
      commit({ ...cur, activeMatch: next, updatedAt: Date.now() });
    },
    [commit]
  );

  const liveStage = state?.activeMatch?.stage;
  const awaitingBowler = state?.activeMatch?.awaitingBowler ?? false;
  const awaitingBatter = state?.activeMatch?.awaitingBatter ?? false;
  const liveInnings = state?.activeMatch?.currentInnings;
  const liveFixtureId = state?.activeMatch?.fixtureId;
  const batterPromptKey =
    state?.activeMatch &&
    state.activeMatch.stage === "live" &&
    state.activeMatch.awaitingBatter
      ? `${state.activeMatch.fixtureId}:${state.activeMatch.currentInnings}:${state.activeMatch.batterPrompt}`
      : null;

  useEffect(() => {
    if (!autoPlay) return;
    if (liveStage !== "live" || awaitingBowler || awaitingBatter) return;
    const id = window.setInterval(() => {
      const cur = stateRef.current;
      const m = cur?.activeMatch;
      if (
        !cur ||
        !m ||
        m.stage !== "live" ||
        m.awaitingBowler ||
        m.awaitingBatter
      ) {
        return;
      }
      applyMatch(bowlNextBallAuto(m));
    }, AUTO_PLAY_MS[autoPlaySpeed]);
    return () => window.clearInterval(id);
  }, [
    autoPlay,
    liveStage,
    awaitingBowler,
    awaitingBatter,
    liveInnings,
    liveFixtureId,
    applyMatch,
    autoPlaySpeed,
  ]);

  // Defensive: never keep the auto-play clock running once the match ends.
  useEffect(() => {
    if (autoPlay && liveStage && liveStage !== "live") setAutoPlay(false);
  }, [autoPlay, liveStage]);

  // Five-second countdown on batting choices. If the user does not pick the
  // openers or next batter in time, follow the innings batting order.
  useEffect(() => {
    if (!batterPromptKey) {
      setBatterSecondsLeft(null);
      return;
    }
    setBatterSecondsLeft(BATTER_PICK_SECONDS);
    const startedAt = Date.now();
    const tick = window.setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      setBatterSecondsLeft(
        Math.max(0, Math.ceil(BATTER_PICK_SECONDS - elapsed))
      );
    }, 200);
    const auto = window.setTimeout(() => {
      const cur = stateRef.current;
      const m = cur?.activeMatch;
      if (!cur || !m || m.stage !== "live" || !m.awaitingBatter) return;
      const key = `${m.fixtureId}:${m.currentInnings}:${m.batterPrompt}`;
      if (key !== batterPromptKey) return;
      applyMatch(autoSelectBatter(m));
    }, BATTER_PICK_SECONDS * 1000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(auto);
    };
  }, [batterPromptKey, applyMatch]);

  const startMatchday = () => {
    const cur = stateRef.current;
    if (!cur) return;
    setAutoPlay(false);
    setTab("match");
    commit(startNextMatch(cur));
  };

  const fastSimNext = () => setSkipConfirm("next");
  const handleFastSim = () => setSkipConfirm("match");
  const handleFastForwardInnings = () => setSkipConfirm("innings");

  const confirmSkip = () => {
    const cur = stateRef.current;
    const kind = skipConfirm;
    setSkipConfirm(null);
    if (!cur || !kind) return;
    setAutoPlay(false);
    if (kind === "next") {
      commit(fastSimActiveMatch(startNextMatch(cur)));
      return;
    }
    if (kind === "innings") {
      commit(fastForwardActiveInnings(cur));
      return;
    }
    commit(fastSimActiveMatch(cur));
  };

  const openNews = (item: NewsItem) => {
    if (item.fixtureId) {
      setFocusFixtureId(item.fixtureId);
      setFocusPlayerId(item.playerId ?? null);
      setTab("fixtures");
      return;
    }
    if (item.playerId) {
      setFocusPlayerId(item.playerId);
      setTab(item.kind === "award" ? "leaders" : "squad");
      return;
    }
    if (item.kind === "playoff" || item.kind === "season") {
      setTab("table");
      return;
    }
    if (item.kind === "award") {
      setTab("leaders");
      return;
    }
    if (item.kind === "result") {
      setTab("fixtures");
      return;
    }
    if (item.kind === "injury") {
      setTab("squad");
    }
  };

  const handleAcknowledge = () => {
    const cur = stateRef.current;
    if (!cur) return;
    setAutoPlay(false);
    commit(acknowledgeUserResult(cur));
  };

  const handleSaveLineup = (lineup: UserLineup) => {
    const cur = stateRef.current;
    if (!cur) return;
    commit(setUserLineup(cur, lineup));
  };

  const handleNewSeason = () => {
    clearSeason();
    stateRef.current = null;
    setState(null);
    setSavedOther(null);
    router.push("/season");
  };

  const confirmReset = () => {
    setResetOpen(false);
    setAutoPlay(false);
    setTab("match");
    commit(createSeason(teamId));
  };

  const handleDiscardOtherAndStart = () => {
    clearSeason();
    const fresh = createSeason(teamId);
    setSavedOther(null);
    commit(fresh);
  };

  /* ---------------------------------------------------------------- */
  /* render: boot / conflict                                          */
  /* ---------------------------------------------------------------- */

  if (!hydrated) {
    return (
      <main className='season-room'>
        <div className='sn-wrap'>
          <SiteHeader />
          <div className='sn-boot' role='status'>
            <span className='sn-spinner' aria-hidden='true' />
            Loading your IPL 2027 season…
          </div>
        </div>
      </main>
    );
  }

  if (savedOther) {
    const savedTeam = teamOf(savedOther.userTeam);
    const savedProgress = seasonProgress(savedOther, savedOther.champion ? teamOf(savedOther.champion).name : undefined);
    return (
      <main className='season-room'>
        <div className='pointer-events-none absolute inset-x-0 top-0 h-[900px] stadium-rings' />
        <div className='pointer-events-none absolute inset-0 vignette' />
        <div className='sn-wrap'>
          <SiteHeader />
          <section className='sn-conflict anim-up' role='dialog' aria-labelledby='sn-conflict-title'>
            <div className='sn-kicker'>One career per browser</div>
            <h1 id='sn-conflict-title' className='sn-conflict-title'>
              You already have a {savedTeam.name} season saved
            </h1>
            <div className='sn-conflict-team'>
              <TeamTag id={savedOther.userTeam} size={62} label='full' />
              <div>
                <b>{savedProgress}</b>
                <span>
                  Started {new Date(savedOther.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}{" "}
                  · You are managing {savedTeam.name}
                </span>
              </div>
            </div>
            <p className='sn-conflict-copy'>
              Manager Mode IPL keeps one active save at a time. Resume your{" "}
              {savedTeam.short} career, or discard it to start fresh as{" "}
              {team.name}. Discarding wipes results, the table, leaderboards
              and any match in progress.
            </p>
            <div className='sn-conflict-actions'>
              <button
                type='button'
                className='sn-btn is-primary is-big'
                onClick={() => router.push(`/season/${savedOther.userTeam}`)}>
                Resume with {savedTeam.name} →
              </button>
              <button
                type='button'
                className='sn-btn is-danger'
                onClick={handleDiscardOtherAndStart}>
                Discard &amp; manage {team.name}
              </button>
              <Link href='/season' className='sn-btn is-ghost'>
                Back to franchise picker
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  }

  if (!state) return null;

  /* ---------------------------------------------------------------- */
  /* render: dashboard                                                */
  /* ---------------------------------------------------------------- */

  const table = computeTable(state);
  const row = table.find((r) => r.teamId === teamId) ?? table[0];
  const injuries = teamInjuries(state, teamId);
  const played = leagueMatchesPlayed(state);
  const pct = Math.round((played / 70) * 100);
  const inMatch = !!state.activeMatch;
  const phaseLabel =
    state.phase === "complete"
      ? "Season complete"
      : state.phase === "playoffs"
        ? "Playoffs"
        : `Round ${Math.min(14, Math.max(1, row.played + 1))} of 14`;

  return (
    <main className='season-room'>
      <div className='pointer-events-none absolute inset-x-0 top-0 h-[950px] stadium-rings' />
      <div className='pointer-events-none absolute inset-0 vignette' />
      <div className='pointer-events-none absolute inset-0 grain' />

      <div className={`sn-wrap ${inMatch ? "is-in-match" : ""}`}>
        {!inMatch && <SiteHeader />}

        {/* ------------------------------------------------ dashboard header */}
        {!inMatch && (
        <header className='sn-dash-head anim-up'>
          <div className='sn-dash-team'>
            <TeamTag id={teamId} size={62} label='none' />
            <div className='sn-dash-team-text'>
              <div className='sn-kicker'>
                Manager Mode IPL · {phaseLabel}
              </div>
              <h1 className='sn-dash-name'>{team.name}</h1>
              <div className='sn-dash-sub'>
                {team.captain ? `Captain: ${team.captain}` : "Captain: TBA"} ·
                Coach: {team.coach} · {team.venue}
              </div>
            </div>
          </div>

          <div className='sn-dash-meta'>
            <div className='sn-dash-stat'>
              <span>Position</span>
              <b>{row.position}</b>
              <small>of 10</small>
            </div>
            <div className='sn-dash-stat'>
              <span>Points</span>
              <b>{row.points}</b>
              <small>
                {row.won}W · {row.lost}L
              </small>
            </div>
            <div className='sn-dash-stat'>
              <span>NRR</span>
              <b
                className={
                  row.nrr > 0 ? "sn-pos-nrr" : row.nrr < 0 ? "sn-neg-nrr" : ""
                }>
                {row.nrr >= 0 ? "+" : ""}
                {row.nrr.toFixed(2)}
              </b>
              <small>run rate</small>
            </div>
          </div>

          <div className='sn-dash-actions'>
            <button
              type='button'
              className='sn-btn is-ghost is-sm'
              onClick={() => setResetOpen(true)}>
              Reset season
            </button>
            <Link href='/season' className='sn-btn is-ghost is-sm'>
              Change team
            </Link>
          </div>

          <div className='sn-dash-progress'>
            <div className='sn-progress-line'>
              <span>
                {seasonProgress(state, state.champion ? teamOf(state.champion).name : undefined)}
              </span>
              <b>{played}/70 league games</b>
            </div>
            <div
              className='sn-progress-track'
              role='progressbar'
              aria-valuemin={0}
              aria-valuemax={70}
              aria-valuenow={played}
              aria-label='League matches completed'>
              <div
                className='sn-progress-fill'
                style={{
                  width: `${pct}%`,
                  background: `linear-gradient(90deg, ${team.c1}, ${team.c2} 60%, #ffe08a)`,
                }}
              />
            </div>
          </div>
        </header>
        )}

        {/* ------------------------------------------------------- tab bar */}
        {!inMatch && (
        <nav className='sn-tabs' role='tablist' aria-label='Season manager sections'>
          {TABS.map((t) => (
            <button
              key={t.id}
              type='button'
              role='tab'
              aria-selected={tab === t.id}
              className={`sn-tab ${tab === t.id ? "is-active" : ""}`}
              onClick={() => {
                setTab(t.id);
                if (t.id !== "match") setAutoPlay(false);
              }}>
              <span className='sn-tab-ico' aria-hidden='true'>
                {t.icon}
              </span>
              <span>{t.label}</span>
              {t.id === "squad" && injuries.length > 0 && (
                <span className='sn-tab-badge' title={`${injuries.length} injured`}>
                  {injuries.length}
                </span>
              )}
            </button>
          ))}
        </nav>
        )}

        {/* ---------------------------------------------------- tab content */}
        <div className={`sn-tab-panel ${inMatch ? "is-in-match" : ""}`} role='tabpanel'>
          {inMatch ? (
            <MatchCentre
              key={state.activeMatch!.fixtureId}
              season={state}
              match={state.activeMatch!}
              onApplyMatch={applyMatch}
              onFastSim={handleFastSim}
              onFastForwardInnings={handleFastForwardInnings}
              onSaveLineup={handleSaveLineup}
              autoPlay={autoPlay}
              setAutoPlay={setAutoPlay}
              autoPlaySpeed={autoPlaySpeed}
              setAutoPlaySpeed={setAutoPlaySpeed}
              batterSecondsLeft={batterSecondsLeft}
            />
          ) : tab === "match" ? (
            state.lastUserFixtureId && state.lastUserMatch ? (
              <PostMatch
                season={state}
                match={state.lastUserMatch}
                onContinue={handleAcknowledge}
                onOpenNews={openNews}
              />
            ) : state.phase === "complete" ? (
              <SeasonEnd season={state} onNewSeason={handleNewSeason} />
            ) : (
              <MatchHub
                season={state}
                onStart={startMatchday}
                onFastSimNext={fastSimNext}
                onOpenSquad={() => setTab("squad")}
                onOpenNews={openNews}
              />
            )
          ) : tab === "squad" ? (
            <SquadView
              season={state}
              onSave={handleSaveLineup}
              onGoMatch={() => setTab("match")}
              focusPlayerId={focusPlayerId}
            />
          ) : tab === "table" ? (
            <TablePanel season={state} />
          ) : tab === "fixtures" ? (
            <FixturesPanel
              season={state}
              focusFixtureId={focusFixtureId}
            />
          ) : (
            <LeadersPanel season={state} />
          )}
        </div>

        <footer className='sn-foot'>
          <p>
            <b>Manager Mode IPL</b> — an unofficial fan game. Not affiliated
            with the Indian Premier League, BCCI or any franchise. Squads come
            from this site&apos;s IPL 2027 dataset; player ratings are derived
            from career cricket records only, and every fixture, score, injury
            and table is game-generated and saved in your browser.
          </p>
        </footer>
      </div>

      {/* -------------------------------------------------- reset dialog */}
      {skipConfirm && (
        <ConfirmSkip
          kind={skipConfirm}
          onCancel={() => setSkipConfirm(null)}
          onConfirm={confirmSkip}
        />
      )}

      {resetOpen && (
        <div
          className='sn-modal-backdrop'
          role='dialog'
          aria-modal='true'
          aria-labelledby='sn-reset-title'
          onClick={() => setResetOpen(false)}>
          <div className='sn-modal' onClick={(e) => e.stopPropagation()}>
            <div className='sn-kicker'>Reset season</div>
            <h2 id='sn-reset-title' className='sn-modal-title'>
              Start over with {team.name}?
            </h2>
            <p className='sn-modal-copy'>
              This wipes your current IPL 2027 season — results, table,
              leaderboards, injuries and any match in progress — and generates
              a fresh fixture list. This cannot be undone.
            </p>
            <div className='sn-modal-actions'>
              <button
                type='button'
                className='sn-btn is-ghost'
                autoFocus
                onClick={() => setResetOpen(false)}>
                Cancel
              </button>
              <button
                type='button'
                className='sn-btn is-danger'
                onClick={confirmReset}>
                Reset season
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
