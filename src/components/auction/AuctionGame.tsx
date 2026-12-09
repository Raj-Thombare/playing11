"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Player, Team } from "@/data/teams";
import { AUCTION_LOTS } from "@/lib/auctionGame/data";
import {
  checkBid,
  cpuTurn,
  createAuction,
  enterAccelerated,
  finishAuction,
  fmtLakhs,
  jumpToStar,
  nextStarredLot,
  passAndFastForward,
  peekNextLot,
  phaseLabel,
  placeBid,
  salesForTeam,
  settleLot,
  skipFinalRound,
  skipSet,
  startFinalRound,
  startNextLot,
  teamSummary,
  toggleStar,
} from "@/lib/auctionGame/engine";
import { retainedSquad } from "@/lib/auctionGame/seed";
import { clearGame, readGame, writeGame } from "@/lib/auctionGame/storage";
import type {
  AcceleratedMode,
  AuctionLot,
  AuctionState,
  TeamSeed,
} from "@/lib/auctionGame/types";
import { AcceleratedChoice } from "./AcceleratedChoice";
import { AuctionResults } from "./AuctionResults";
import { CurrentLotCard, type TablePhase } from "./CurrentLotCard";
import { FinalRoundPanel } from "./FinalRoundPanel";
import { PurseBoard } from "./PurseBoard";
import { RoundControls } from "./RoundControls";
import { SquadPanel } from "./SquadPanel";
import { UpcomingLots } from "./UpcomingLots";
import { SiteHeader } from "../SiteHeader";
import { TeamLogo } from "../TeamLogo";

function syntheticPlayer(lot: AuctionLot): Player {
  return {
    id: lot.playerId ?? `auction-${lot.lot}`,
    name: lot.name,
    role: lot.role,
    country: lot.country,
    overseas: lot.overseas,
    price: lot.basePrice / 100,
    status: "auction-list",
    stats: { m: 0, runs: 0, wkts: 0, avg: 0, sr: 0, econ: 0 },
  };
}

function freshGame(team: Team, seeds: TeamSeed[]): AuctionState {
  const game = createAuction({
    userTeam: team.id,
    teams: seeds,
    lots: AUCTION_LOTS,
    seed: Math.floor(Math.random() * 2_147_483_647),
  });
  return startNextLot(game, AUCTION_LOTS);
}

function resumeGame(state: AuctionState): AuctionState {
  if (
    !state.current &&
    (state.phase === "main" || state.phase === "accelerated" || state.phase === "final")
  ) {
    try {
      return startNextLot(state, AUCTION_LOTS);
    } catch {
      return state;
    }
  }
  return state;
}

function AuctionBackground() {
  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[1100px] stadium-rings" />
      <div className="pointer-events-none absolute inset-0 vignette" />
      <div className="pointer-events-none absolute inset-0 grain" />
    </>
  );
}

export function AuctionGame({
  team,
  teams,
  seeds,
  players,
  auctionDate,
}: {
  team: Team;
  teams: Team[];
  seeds: TeamSeed[];
  players: Player[];
  auctionDate: string;
}) {
  const auctionCount = players.filter((p) => p.onAuctionList).length;
  const router = useRouter();
  const [game, setGame] = useState<AuctionState | null>(null);
  const [conflict, setConflict] = useState<AuctionState | null>(null);
  const [ready, setReady] = useState(false);
  const [tablePhase, setTablePhase] = useState<TablePhase>("idle");
  const [toast, setToast] = useState("");
  const bootedTeam = useRef<string | null>(null);
  /** A pass settles the lot instantly, so show the result briefly rather than
   *  making the player wait out the full normal SOLD/UNSOLD reading time. */
  const fastForwardedPass = useRef(false);

  /* ---- boot: resume this team, offer to resume another team, or start new ---- */
  useEffect(() => {
    if (bootedTeam.current === team.id) return;
    bootedTeam.current = team.id;
    setGame(null);
    setConflict(null);
    const saved = readGame();
    if (saved && saved.userTeam !== team.id) {
      setConflict(saved);
      setReady(true);
      return;
    }
    if (saved) {
      setGame(resumeGame(saved));
    } else {
      setGame(freshGame(team, seeds));
    }
    setReady(true);
  }, [team, seeds]);

  /* ---- persistence ---- */
  useEffect(() => {
    if (!ready || !game) return;
    writeGame(game);
  }, [game, ready]);

  /* ---- toast times out ---- */
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(""), 3500);
    return () => window.clearTimeout(id);
  }, [toast]);

  const startNew = useCallback(() => {
    setConflict(null);
    setGame(freshGame(team, seeds));
    setTablePhase("idle");
  }, [team, seeds]);

  const restart = useCallback(() => {
    if (!window.confirm("Restart the auction? This clears the saved game for this browser.")) return;
    clearGame();
    startNew();
    setToast("New auction started.");
  }, [startNew]);

  const resumeOther = useCallback(() => {
    if (conflict) router.push(`/auction/${conflict.userTeam}`);
  }, [conflict, router]);

  const discardConflict = useCallback(() => {
    if (!window.confirm("Discard the saved auction and start a new one with this franchise?")) return;
    clearGame();
    startNew();
    setToast("Previous auction discarded — new game started.");
  }, [startNew]);

  /* ---- derived current card ---- */
  const currentLot = useMemo(
    () => (game?.current ? AUCTION_LOTS.find((l) => l.lot === game.current?.lot) : undefined),
    [game?.current?.lot]
  );
  const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const currentPlayer = useMemo(() => {
    if (!currentLot) return undefined;
    return (currentLot.playerId ? playerById.get(currentLot.playerId) : undefined) ?? syntheticPlayer(currentLot);
  }, [currentLot, playerById]);

  const retained = useMemo(() => retainedSquad(players, team.id), [players, team.id]);
  const buys = useMemo(
    () => (game ? salesForTeam(game, AUCTION_LOTS, team.id) : []),
    [game, team.id]
  );
  const check = useMemo(
    () => (game && currentLot ? checkBid(game, team.id, currentLot) : null),
    [game, currentLot, team.id]
  );
  const summary = game ? teamSummary(game, team.id) : null;
  const nextLotId = game ? peekNextLot(game) : undefined;
  const nextStar = game ? nextStarredLot(game) : undefined;
  const currentSet =
    currentLot?.set ??
    (nextLotId ? AUCTION_LOTS.find((l) => l.lot === nextLotId)?.set : undefined);
  const remainingInRound = game ? game.queue.length - game.queueIndex : 0;
  const progressLot = currentLot?.lot ?? nextLotId ?? 0;
  const roundTotal = game?.queue.length ?? 0;
  const roundDone = game ? Math.min(game.queueIndex, roundTotal) : 0;
  const progressPct =
    game?.phase === "complete"
      ? 100
      : roundTotal > 0
        ? Math.max(0, Math.min(100, (roundDone / roundTotal) * 100))
        : 0;

  /* ---- actions ---- */
  const onBid = useCallback(() => {
    if (!game || !currentLot) return;
    try {
      setGame(placeBid(game, team.id, AUCTION_LOTS));
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That bid could not be placed.");
    }
  }, [game, currentLot, team.id]);

  const onPass = useCallback(() => {
    if (!game) return;
    try {
      const next = passAndFastForward(game, team.id, AUCTION_LOTS);
      fastForwardedPass.current = true;
      setGame(next);
      setTablePhase("idle");
      setToast(
        next.lastResult?.kind === "sold"
          ? `Passed — lot sold to ${next.lastResult.team} for ${fmtLakhs(
              next.lastResult.price ?? 0
            )}.`
          : "Passed — lot went unsold."
      );
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That pass could not be recorded.");
    }
  }, [game, team.id]);

  const onToggleStar = useCallback((lotId: number) => {
    setGame((prev) => (prev ? toggleStar(prev, lotId) : prev));
  }, []);

  const onStar = useCallback(() => {
    if (!currentLot) return;
    onToggleStar(currentLot.lot);
  }, [currentLot, onToggleStar]);

  const onNext = useCallback(() => {
    setGame((prev) => {
      if (!prev) return prev;
      if (prev.current?.status === "live") return prev;
      if (prev.phase === "accelerated-choice" || prev.phase === "final-choice" || prev.phase === "complete") {
        return prev;
      }
      try {
        return startNextLot(prev, AUCTION_LOTS);
      } catch {
        return prev;
      }
    });
  }, []);

  const onSkipSet = useCallback(() => {
    if (!game || remainingInRound === 0) return;
    const setNo = currentSet ?? "current";
    const liveWarning =
      game.current?.status === "live"
        ? game.current.leader === team.id
          ? " Your leading bid on the live lot will be sold first."
          : " The live lot will settle first."
        : "";
    if (
      !window.confirm(
        `Skip the rest of Set ${setNo}?${liveWarning} Those lots move to the unsold pool.`
      )
    ) {
      return;
    }
    try {
      setGame(startNextLot(skipSet(game, AUCTION_LOTS), AUCTION_LOTS));
      setTablePhase("idle");
      setToast(`Skipped the rest of Set ${setNo}.`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That set could not be skipped.");
    }
  }, [game, remainingInRound, currentSet, team.id]);

  const onJumpStar = useCallback(() => {
    if (!game || !nextStar) return;
    const starLot = AUCTION_LOTS.find((l) => l.lot === nextStar);
    const liveWarning =
      game.current?.status === "live"
        ? game.current.leader === team.id
          ? " Your leading bid on the live lot will be sold first."
          : " The live lot will settle first."
        : "";
    if (
      !window.confirm(
        `Jump to starred lot ${nextStar}${starLot ? ` (${starLot.name})` : ""}? Every lot before it moves to the unsold pool.${liveWarning}`
      )
    ) {
      return;
    }
    try {
      setGame(startNextLot(jumpToStar(game, AUCTION_LOTS), AUCTION_LOTS));
      setTablePhase("idle");
      setToast(`Jumped to lot ${nextStar}.`);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "That jump could not be made.");
    }
  }, [game, nextStar, team.id]);

  const onFinish = useCallback(() => {
    if (!game) return;
    const message =
      game.phase === "final"
        ? "End the final round and complete the auction?"
        : "Finish the auction now? All uncalled players move to the unsold pool, then the final round opens.";
    if (!window.confirm(message)) return;
    try {
      const next = finishAuction(game, AUCTION_LOTS);
      setGame(next);
      setTablePhase("idle");
      setToast(
        next.phase === "complete"
          ? "Auction complete."
          : "Auction finished early — nominate unsold players for the final round."
      );
    } catch (e) {
      setToast(e instanceof Error ? e.message : "The auction could not be finished.");
    }
  }, [game]);

  const onChooseMode = useCallback(
    (mode: AcceleratedMode) => {
      if (!game) return;
      try {
        const started = startNextLot(enterAccelerated(game, mode, AUCTION_LOTS), AUCTION_LOTS);
        setGame(started);
        setTablePhase("idle");
        setToast(
          mode === "fast"
            ? "Fast accelerated round started."
            : "Full accelerated round started."
        );
      } catch (e) {
        setToast(e instanceof Error ? e.message : "That round could not be started.");
      }
    },
    [game]
  );

  const onSkipAccelerated = useCallback(() => {
    if (!game) return;
    if (
      !window.confirm(
        "Skip the accelerated round? All remaining players move to the unsold pool and the final round opens."
      )
    ) {
      return;
    }
    try {
      const next = finishAuction(game, AUCTION_LOTS);
      setGame(next);
      setTablePhase("idle");
      setToast(
        next.phase === "complete"
          ? "Auction complete — no final round was needed."
          : "Accelerated round skipped — final-round nominations are open."
      );
    } catch (e) {
      setToast(e instanceof Error ? e.message : "The accelerated round could not be skipped.");
    }
  }, [game]);

  const onStartFinal = useCallback(
    (nominations: number[]) => {
      if (!game) return;
      try {
        const finalState = startFinalRound(game, AUCTION_LOTS, nominations);
        setGame(startNextLot(finalState, AUCTION_LOTS));
        setTablePhase("idle");
        setToast(
          finalState.phase === "complete"
            ? "No legal recalls — auction complete."
            : `Final round started — ${finalState.queue.length} recall${
                finalState.queue.length === 1 ? "" : "s"
              }.`
        );
      } catch (e) {
        setToast(e instanceof Error ? e.message : "The final round could not be started.");
      }
    },
    [game]
  );

  const onSkipFinal = useCallback(() => {
    if (!game) return;
    if (!window.confirm("End the auction without a final round?")) return;
    try {
      setGame(skipFinalRound(game));
      setTablePhase("idle");
      setToast("Final round skipped — auction complete.");
    } catch (e) {
      setToast(e instanceof Error ? e.message : "The final round could not be skipped.");
    }
  }, [game]);

  /* ---- auto-advance after SOLD / UNSOLD ---- */
  useEffect(() => {
    if (!game?.lastResult) return;
    const delay = fastForwardedPass.current ? 1_200 : 2_400;
    fastForwardedPass.current = false;
    const id = window.setTimeout(() => {
      setGame((prev) => {
        if (!prev?.lastResult) return prev;
        if (prev.current?.status === "live") return prev;
        if (prev.phase === "accelerated-choice" || prev.phase === "final-choice" || prev.phase === "complete") {
          return prev;
        }
        try {
          return startNextLot(prev, AUCTION_LOTS);
        } catch {
          return prev;
        }
      });
    }, delay);
    return () => window.clearTimeout(id);
  }, [game?.lastResult, game?.phase]);

  /* ---- CPU bidding, one step at a time, plus the going-once/twice hammer ---- */
  useEffect(() => {
    const current = game?.current;
    if (!current || current.status !== "live") {
      setTablePhase("idle");
      return;
    }

    setTablePhase("cpu");
    let cancelled = false;
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
      timers.push(id);
    };

    later(() => {
      if (cancelled || !game?.current || game.current.status !== "live") return;

      const turn = cpuTurn(game, AUCTION_LOTS);
      if (turn.action === "bid") {
        setGame(turn.state);
        return;
      }

      if (game.current.leader) {
        setTablePhase("going1");
        later(() => {
          setTablePhase("going2");
          later(() => {
            setGame((prev) =>
              prev?.current?.status === "live" ? settleLot(prev, AUCTION_LOTS) : prev
            );
            setTablePhase("idle");
          }, 700);
        }, 700);
        return;
      }

      const lot = AUCTION_LOTS.find((l) => l.lot === game.current?.lot);
      const userCheck = lot ? checkBid(game, game.userTeam, lot) : null;
      const userOut = game.current.out.includes(game.userTeam);
      if (userOut || !userCheck?.ok) {
        later(() => {
          setGame((prev) =>
            prev?.current?.status === "live" ? settleLot(prev, AUCTION_LOTS) : prev
          );
          setTablePhase("idle");
        }, 750);
      } else {
        // no CPU wants to open — wait for the human to bid or pass
        setTablePhase("idle");
      }
    }, 850);

    return () => {
      cancelled = true;
      for (const id of timers) window.clearTimeout(id);
    };
    // Restarting on the whole state object makes every bid, pass, star and
    // round transition cancel pending timers, so a stale timer can never
    // overwrite a newer action.
  }, [game]);

  /* ---- loading / conflict screens ---- */
  if (!ready) {
    return (
      <main className="relative min-h-screen">
        <AuctionBackground />
        <div className="relative mx-auto max-w-[1400px] px-4 pb-16 pt-4 sm:px-6">
          <SiteHeader auctionCount={auctionCount} />
          <div className="flex min-h-[65vh] items-center justify-center">
            <div className="plate p-8 text-center">
              <div className="plate-head text-lg text-white/80">Opening the auction room…</div>
              <p className="mt-2 text-sm text-white/45">Loading your saved game and the 282-lot list.</p>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (conflict) {
    const conflictTeam = teams.find((t) => t.id === conflict.userTeam);
    return (
      <main className="relative min-h-screen">
        <AuctionBackground />
        <div className="relative mx-auto max-w-[1400px] px-4 pb-16 pt-4 sm:px-6">
          <SiteHeader auctionCount={auctionCount} />
          <div className="mx-auto flex min-h-[70vh] max-w-2xl items-center">
            <div className="plate w-full p-6 sm:p-8">
              <span className="chip" style={{ color: "#ffc75a" }}>
                Auction already in progress
              </span>
              <h1 className="mt-3 text-3xl font-bold uppercase tracking-wide text-white" style={{ fontFamily: "var(--font-display)" }}>
                Finish the {conflictTeam?.short ?? conflict.userTeam} auction first?
              </h1>
              <p className="mt-2 text-sm text-white/55">
                This browser has an unfinished game with {conflictTeam?.name ?? conflict.userTeam}. You can resume it or
                discard it and start a new auction with {team.name}.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={resumeOther}
                  className="rounded-lg px-4 py-2.5 text-sm font-bold uppercase tracking-widest"
                  style={{ fontFamily: "var(--font-cond)", background: "#8fd694", color: "#082012" }}>
                  Resume {conflictTeam?.short ?? conflict.userTeam} →
                </button>
                <button
                  type="button"
                  onClick={discardConflict}
                  className="rounded-lg border border-white/15 px-4 py-2.5 text-sm font-bold uppercase tracking-widest text-white/65 hover:bg-white/5"
                  style={{ fontFamily: "var(--font-cond)" }}>
                  Start new with {team.short}
                </button>
                <Link
                  href="/auction"
                  className="rounded-lg border border-white/10 px-4 py-2.5 text-sm font-bold uppercase tracking-widest text-white/45 hover:bg-white/5"
                  style={{ fontFamily: "var(--font-cond)" }}>
                  ← Team select
                </Link>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!game) {
    return (
      <main className="relative min-h-screen">
        <AuctionBackground />
        <div className="relative mx-auto max-w-[1400px] px-4 pb-16 pt-4 sm:px-6">
          <SiteHeader auctionCount={auctionCount} />
          <div className="flex min-h-[65vh] items-center justify-center">
            <div className="plate p-8 text-center text-sm text-white/50">Auction state could not be loaded.</div>
          </div>
        </div>
      </main>
    );
  }

  const userLeading = game.current?.leader === team.id;
  const activeRound = game.phase === "main" || game.phase === "accelerated" || game.phase === "final";
  const complete = game.phase === "complete";

  return (
    <main className="relative min-h-screen">
      <AuctionBackground />
      <div className="relative mx-auto max-w-[1400px] px-4 pb-24 pt-4 sm:px-6">
        <SiteHeader auctionCount={auctionCount} />

        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-white/50">
          <span className="chip" style={{ color: "#8fd694", borderColor: "rgba(143,214,148,.35)" }}>
            ● Auto-saved
          </span>
          <span className="chip ml-auto" style={{ color: "#ffc75a" }}>
            {auctionDate}
          </span>
        </div>

        <header className="plate mt-3 overflow-hidden">
          <div className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
            <TeamLogo team={team} size={52} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold uppercase leading-none tracking-wide text-white sm:text-2xl" style={{ fontFamily: "var(--font-display)" }}>
                  {team.name}
                </h1>
                <span className="chip" style={{ color: "#ffc75a" }}>
                  {phaseLabel(game)}
                </span>
              </div>
              <div className="mt-1 text-[11px] uppercase tracking-widest text-white/40" style={{ fontFamily: "var(--font-cond)" }}>
                {complete ? "All rounds complete" : `LOT ${progressLot ? `#${progressLot}` : "—"}`} · {roundDone}/{roundTotal}{" "}
                this round · {summary?.squadSize ?? 0}/25 squad · ✈ {summary?.overseas ?? 0}/8 overseas
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="text-right">
                <div className="text-[9px] font-bold uppercase tracking-[0.2em] text-white/35" style={{ fontFamily: "var(--font-cond)" }}>
                  Purse left
                </div>
                <div className="text-xl font-bold leading-none text-emerald-300" style={{ fontFamily: "var(--font-cond)" }}>
                  {summary ? fmtLakhs(summary.purse) : "—"}
                </div>
              </div>
              <button
                type="button"
                onClick={restart}
                className="rounded-lg border border-white/15 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-white/55 hover:bg-white/5"
                style={{ fontFamily: "var(--font-cond)" }}>
                Restart
              </button>
            </div>
          </div>
          <div className="h-1.5 w-full bg-white/5">
            <div
              className="h-full transition-[width] duration-500"
              style={{
                width: `${progressPct}%`,
                background: `linear-gradient(90deg, ${team.c1}, ${team.c2}, #f6cc1b)`,
              }}
            />
          </div>
        </header>

        {game.phase === "accelerated-choice" && (
          <AcceleratedChoice
            game={game}
            lots={AUCTION_LOTS}
            onChoose={onChooseMode}
            onSkip={onSkipAccelerated}
            onToggleStar={onToggleStar}
          />
        )}

        {game.phase === "final-choice" && (
          <FinalRoundPanel
            game={game}
            lots={AUCTION_LOTS}
            onStart={onStartFinal}
            onSkip={onSkipFinal}
            onToggleStar={onToggleStar}
          />
        )}

        {complete && (
          <AuctionResults
            game={game}
            team={team}
            lots={AUCTION_LOTS}
            players={players}
            auctionDate={auctionDate}
            onRestart={restart}
          />
        )}

        {activeRound && (
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_370px]">
            <div className="min-w-0 space-y-3">
              <RoundControls
                game={game}
                nextStar={nextStar}
                currentSet={currentSet}
                onSkipSet={onSkipSet}
                onJumpStar={onJumpStar}
                onFinish={onFinish}
              />

              {currentLot && currentPlayer && check ? (
                <CurrentLotCard
                  game={game}
                  lot={currentLot}
                  player={currentPlayer}
                  userTeam={team}
                  teams={teams}
                  check={check}
                  tablePhase={tablePhase}
                  onBid={onBid}
                  onPass={onPass}
                  onStar={onStar}
                  onNext={onNext}
                />
              ) : (
                <section className="plate p-6 text-center">
                  <div className="plate-head text-lg text-white/80">Calling the next lot…</div>
                  <p className="mt-1 text-sm text-white/45">
                    {nextLotId ? `Next up: lot ${nextLotId}.` : "The round is moving on."}
                  </p>
                  <button
                    type="button"
                    onClick={onNext}
                    className="mt-3 rounded-lg px-4 py-2.5 text-xs font-bold uppercase tracking-widest"
                    style={{ fontFamily: "var(--font-cond)", background: "#f6cc1b", color: "#0b2a55" }}>
                    Call next lot →
                  </button>
                </section>
              )}

              {userLeading && game.current?.status === "live" && (
                <p className="rounded-lg border border-emerald-300/25 bg-emerald-300/[0.07] px-3 py-2 text-xs text-emerald-200">
                  You are the leading bidder — no self-outbidding. The hammer will fall unless another team raises.
                </p>
              )}

              <UpcomingLots game={game} lots={AUCTION_LOTS} onToggleStar={onToggleStar} />

              <section className="plate p-3" aria-label="Auction live feed">
                <div className="flex items-center justify-between">
                  <span className="plate-head text-xs text-white/60">Auction live feed</span>
                  <span className="text-[10px] uppercase tracking-widest text-white/30" style={{ fontFamily: "var(--font-cond)" }}>
                    {game.log.length} events
                  </span>
                </div>
                <div className="mt-2 max-h-44 space-y-1 overflow-auto pr-1" aria-live="polite">
                  {game.log
                    .slice(-8)
                    .reverse()
                    .map((e, i) => (
                      <div key={`${e.at}-${i}`} className="flex gap-2 text-[11px] leading-snug">
                        <span
                          className="shrink-0 font-bold uppercase tracking-wider"
                          style={{
                            fontFamily: "var(--font-cond)",
                            color:
                              e.kind === "sold"
                                ? "#8fd694"
                                : e.kind === "unsold"
                                  ? "#ff8a8a"
                                  : e.kind === "bid"
                                    ? "#ffc75a"
                                    : "rgba(255,255,255,.35)",
                          }}>
                          {e.kind}
                        </span>
                        <span className="text-white/55">{e.text}</span>
                      </div>
                    ))}
                  {game.log.length === 0 && <div className="text-[11px] text-white/30">Waiting for the first lot.</div>}
                </div>
              </section>
            </div>

            <aside className="space-y-3">
              <PurseBoard game={game} teams={teams} />
              <SquadPanel team={team} game={game} buys={buys} retained={retained} />
              <p className="px-1 text-[10px] leading-relaxed text-white/30">
                Every bid is checked against the purse, the 25-player squad cap, the 8-overseas cap and the ₹30 L
                minimum-squad reserve. CPU bids are game play, not predictions.
              </p>
            </aside>
          </div>
        )}
      </div>

      {toast && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 z-50 w-[min(92vw,520px)] -translate-x-1/2 rounded-xl border border-amber-300/35 bg-[#1a1408] px-4 py-3 text-sm text-amber-100 shadow-2xl">
          {toast}
        </div>
      )}
    </main>
  );
}
