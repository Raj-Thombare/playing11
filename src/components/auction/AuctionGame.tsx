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
  passAndFastForward,
  peekNextLot,
  placeBid,
  salesForTeam,
  settleLot,
  skipFinalRound,
  startFinalRound,
  startNextLot,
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
import { AuctionHall } from "./AuctionHall";
import { AuctionResults } from "./AuctionResults";
import { BidPanel } from "./BidDock";
import { FinalRoundPanel } from "./FinalRoundPanel";
import { SoldPlayersFeed } from "./SoldPlayers";
import { UpcomingLots } from "./UpcomingLots";
import { YourTeamPanel } from "./YourTeamPanel";
import type { TablePhase } from "./tablePhase";
import "./auction-room.css";

/** CPU bidding and result pauses run faster as the multiplier climbs. */
type AuctionSpeed = 1 | 2 | 4;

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
    (state.phase === "main" ||
      state.phase === "accelerated" ||
      state.phase === "final")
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
      <div className='pointer-events-none absolute inset-x-0 top-0 h-[1100px] stadium-rings' />
      <div className='pointer-events-none absolute inset-0 vignette' />
      <div className='pointer-events-none absolute inset-0 grain' />
    </>
  );
}

function ExitAuction() {
  return (
    <div className='mb-3 flex items-center'>
      <Link
        href='/auction'
        className='ar-ghost-btn inline-flex items-center gap-1.5'>
        <span aria-hidden>←</span> Exit auction
      </Link>
    </div>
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
  const router = useRouter();
  const [game, setGame] = useState<AuctionState | null>(null);
  const [conflict, setConflict] = useState<AuctionState | null>(null);
  const [ready, setReady] = useState(false);
  const [tablePhase, setTablePhase] = useState<TablePhase>("idle");
  const [toast, setToast] = useState("");
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<AuctionSpeed>(1);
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
    setPaused(false);
    setSpeed(1);
    setGame(freshGame(team, seeds));
    setTablePhase("idle");
  }, [team, seeds]);

  const restart = useCallback(() => {
    if (
      !window.confirm(
        "Restart the auction? This clears the saved game for this browser.",
      )
    )
      return;
    clearGame();
    startNew();
    setToast("New auction started.");
  }, [startNew]);

  const resumeOther = useCallback(() => {
    if (conflict) router.push(`/auction/${conflict.userTeam}`);
  }, [conflict, router]);

  const discardConflict = useCallback(() => {
    if (
      !window.confirm(
        "Discard the saved auction and start a new one with this franchise?",
      )
    )
      return;
    clearGame();
    startNew();
    setToast("Previous auction discarded — new game started.");
  }, [startNew]);

  /* ---- derived current card ---- */
  const currentLot = useMemo(
    () =>
      game?.current
        ? AUCTION_LOTS.find((l) => l.lot === game.current?.lot)
        : undefined,
    [game?.current?.lot],
  );
  const playerById = useMemo(
    () => new Map(players.map((p) => [p.id, p])),
    [players],
  );
  const currentPlayer = useMemo(() => {
    if (!currentLot) return undefined;
    return (
      (currentLot.playerId ? playerById.get(currentLot.playerId) : undefined) ??
      syntheticPlayer(currentLot)
    );
  }, [currentLot, playerById]);

  const check = useMemo(
    () => (game && currentLot ? checkBid(game, team.id, currentLot) : null),
    [game, currentLot, team.id],
  );
  const retained = useMemo(
    () => retainedSquad(players, team.id),
    [players, team.id],
  );
  const buys = useMemo(
    () => (game ? salesForTeam(game, AUCTION_LOTS, team.id) : []),
    [game, team.id],
  );
  const nextLotId = game ? peekNextLot(game) : undefined;

  /* ---- actions ---- */
  const onBid = useCallback(() => {
    if (!game || !currentLot) return;
    try {
      setGame(placeBid(game, team.id, AUCTION_LOTS));
    } catch (e) {
      setToast(
        e instanceof Error ? e.message : "That bid could not be placed.",
      );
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
              next.lastResult.price ?? 0,
            )}.`
          : "Passed — lot went unsold.",
      );
    } catch (e) {
      setToast(
        e instanceof Error ? e.message : "That pass could not be recorded.",
      );
    }
  }, [game, team.id]);

  const onToggleStar = useCallback((lotId: number) => {
    setGame((prev) => (prev ? toggleStar(prev, lotId) : prev));
  }, []);

  const onStar = useCallback(() => {
    if (!currentLot) return;
    onToggleStar(currentLot.lot);
  }, [currentLot, onToggleStar]);

  const onTogglePause = useCallback(() => {
    setPaused((value) => !value);
  }, []);

  const onCycleSpeed = useCallback(() => {
    setSpeed((value) => (value === 1 ? 2 : value === 2 ? 4 : 1));
  }, []);

  const onNext = useCallback(() => {
    setGame((prev) => {
      if (!prev) return prev;
      if (prev.current?.status === "live") return prev;
      if (
        prev.phase === "accelerated-choice" ||
        prev.phase === "final-choice" ||
        prev.phase === "complete"
      ) {
        return prev;
      }
      try {
        return startNextLot(prev, AUCTION_LOTS);
      } catch {
        return prev;
      }
    });
  }, []);

  const onChooseMode = useCallback(
    (mode: AcceleratedMode) => {
      if (!game) return;
      try {
        const started = startNextLot(
          enterAccelerated(game, mode, AUCTION_LOTS),
          AUCTION_LOTS,
        );
        setGame(started);
        setTablePhase("idle");
        setToast(
          mode === "fast"
            ? "Fast accelerated round started."
            : "Full accelerated round started.",
        );
      } catch (e) {
        setToast(
          e instanceof Error ? e.message : "That round could not be started.",
        );
      }
    },
    [game],
  );

  const onSkipAccelerated = useCallback(() => {
    if (!game) return;
    if (
      !window.confirm(
        "Skip the accelerated round? All remaining players move to the unsold pool and the final round opens.",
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
          : "Accelerated round skipped — final-round nominations are open.",
      );
    } catch (e) {
      setToast(
        e instanceof Error
          ? e.message
          : "The accelerated round could not be skipped.",
      );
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
              }.`,
        );
      } catch (e) {
        setToast(
          e instanceof Error
            ? e.message
            : "The final round could not be started.",
        );
      }
    },
    [game],
  );

  const onSkipFinal = useCallback(() => {
    if (!game) return;
    if (!window.confirm("End the auction without a final round?")) return;
    try {
      setGame(skipFinalRound(game));
      setTablePhase("idle");
      setToast("Final round skipped — auction complete.");
    } catch (e) {
      setToast(
        e instanceof Error
          ? e.message
          : "The final round could not be skipped.",
      );
    }
  }, [game]);

  /* ---- auto-advance after SOLD / UNSOLD ---- */
  useEffect(() => {
    if (!game?.lastResult || paused) return;
    const delay = (fastForwardedPass.current ? 1_200 : 2_400) / speed;
    fastForwardedPass.current = false;
    const id = window.setTimeout(() => {
      setGame((prev) => {
        if (!prev?.lastResult) return prev;
        if (prev.current?.status === "live") return prev;
        if (
          prev.phase === "accelerated-choice" ||
          prev.phase === "final-choice" ||
          prev.phase === "complete"
        ) {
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
  }, [game?.lastResult, game?.phase, paused, speed]);

  /* ---- CPU bidding, one step at a time, plus the going-once/twice hammer ---- */
  useEffect(() => {
    const current = game?.current;
    if (!current || current.status !== "live" || paused) {
      setTablePhase("idle");
      return;
    }

    setTablePhase("cpu");
    let cancelled = false;
    const timers: number[] = [];
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        if (!cancelled) fn();
      }, ms / speed);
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
              prev?.current?.status === "live"
                ? settleLot(prev, AUCTION_LOTS)
                : prev,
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
            prev?.current?.status === "live"
              ? settleLot(prev, AUCTION_LOTS)
              : prev,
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
    // overwrite a newer action. Pause and speed also restart the loop so
    // holds and multiplier changes take effect immediately.
  }, [game, paused, speed]);

  /* ---- loading / conflict screens ---- */
  if (!ready) {
    return (
      <main className='auction-room relative min-h-screen'>
        <AuctionBackground />
        <div className='ar-shell relative mx-auto max-w-[1440px] px-4 pb-16 pt-4 sm:px-6'>
          <ExitAuction />
          <div className='flex min-h-[65vh] items-center justify-center'>
            <div className='plate p-8 text-center'>
              <div className='plate-head text-lg text-white/80'>
                Opening the auction room…
              </div>
              <p className='mt-2 text-sm text-white/45'>
                Loading your saved game and the {AUCTION_LOTS.length}-lot list.
              </p>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (conflict) {
    const conflictTeam = teams.find((t) => t.id === conflict.userTeam);
    return (
      <main className='auction-room relative min-h-screen'>
        <AuctionBackground />
        <div className='ar-shell relative mx-auto max-w-[1440px] px-4 pb-16 pt-4 sm:px-6'>
          <ExitAuction />
          <div className='mx-auto flex min-h-[70vh] max-w-2xl items-center'>
            <div className='plate w-full p-6 sm:p-8'>
              <span className='chip' style={{ color: "#ffc75a" }}>
                Auction already in progress
              </span>
              <h1
                className='mt-3 text-3xl font-bold uppercase tracking-wide text-white'
                style={{ fontFamily: "var(--font-display)" }}>
                Finish the {conflictTeam?.short ?? conflict.userTeam} auction
                first?
              </h1>
              <p className='mt-2 text-sm text-white/55'>
                This browser has an unfinished game with{" "}
                {conflictTeam?.name ?? conflict.userTeam}. You can resume it or
                discard it and start a new auction with {team.name}.
              </p>
              <div className='mt-5 flex flex-wrap gap-2'>
                <button
                  type='button'
                  onClick={resumeOther}
                  className='rounded-lg px-4 py-2.5 text-sm font-bold uppercase tracking-widest'
                  style={{
                    fontFamily: "var(--font-cond)",
                    background: "#8fd694",
                    color: "#082012",
                  }}>
                  Resume {conflictTeam?.short ?? conflict.userTeam} →
                </button>
                <button
                  type='button'
                  onClick={discardConflict}
                  className='rounded-lg border border-white/15 px-4 py-2.5 text-sm font-bold uppercase tracking-widest text-white/65 hover:bg-white/5'
                  style={{ fontFamily: "var(--font-cond)" }}>
                  Start new with {team.short}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>
    );
  }

  if (!game) {
    return (
      <main className='auction-room relative min-h-screen'>
        <AuctionBackground />
        <div className='ar-shell relative mx-auto max-w-[1440px] px-4 pb-16 pt-4 sm:px-6'>
          <ExitAuction />
          <div className='flex min-h-[65vh] items-center justify-center'>
            <div className='plate p-8 text-center text-sm text-white/50'>
              Auction state could not be loaded.
            </div>
          </div>
        </div>
      </main>
    );
  }

  const activeRound =
    game.phase === "main" ||
    game.phase === "accelerated" ||
    game.phase === "final";
  const complete = game.phase === "complete";

  return (
    <main className='auction-room relative min-h-screen'>
      <AuctionBackground />
      <div className='ar-shell relative mx-auto max-w-[1440px] px-4 pb-24 pt-4 sm:px-6'>
        {/* <ExitAuction /> */}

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
          <>
            {currentLot && currentPlayer && check ? (
              <>
                <AuctionHall
                  game={game}
                  lot={currentLot}
                  player={currentPlayer}
                  teams={teams}
                  onStar={onStar}
                  bidPanel={
                    <BidPanel
                      game={game}
                      lot={currentLot}
                      teams={teams}
                      userTeam={team}
                      check={check}
                      tablePhase={tablePhase}
                      paused={paused}
                      speed={speed}
                      onTogglePause={onTogglePause}
                      onCycleSpeed={onCycleSpeed}
                      onBid={onBid}
                      onPass={onPass}
                      onNext={onNext}
                    />
                  }
                  leftRail={
                    <div className='ar-rail-stack'>
                      <UpcomingLots
                        game={game}
                        lots={AUCTION_LOTS}
                        teams={teams}
                        playerById={playerById}
                        onToggleStar={onToggleStar}
                      />
                    </div>
                  }
                  rightRail={
                    <div className='ar-rail-stack'>
                      <YourTeamPanel
                        game={game}
                        team={team}
                        lot={currentLot}
                        buys={buys}
                        retained={retained}
                      />
                      <SoldPlayersFeed
                        game={game}
                        teams={teams}
                        lots={AUCTION_LOTS}
                        playerById={playerById}
                      />
                    </div>
                  }
                />
              </>
            ) : (
              <section
                className='ar-empty-hall'
                aria-label='Calling the next lot'>
                <h2>Calling the next lot…</h2>
                <p>
                  {nextLotId
                    ? `Lot ${nextLotId} is next.`
                    : "The round is moving on."}
                </p>
                <button type='button' onClick={onNext}>
                  Call next lot →
                </button>
              </section>
            )}

            <p className='ar-footnote'>
              Every bid is checked against the purse, the 25-player squad cap,
              the 8-overseas cap and the ₹30 L minimum-squad reserve. CPU bids
              are game play, not predictions.
            </p>
          </>
        )}
      </div>

      {toast && (
        <div role='status' className='ar-toast'>
          {toast}
        </div>
      )}
    </main>
  );
}
