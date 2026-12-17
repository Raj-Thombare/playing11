"use client";

import type { AuctionState, Phase } from "@/lib/auctionGame/types";
import { AUCTION_DATA } from "@/lib/auctionGame/data";

const ROUND_STEPS: { key: "main" | "accelerated" | "final"; label: string }[] = [
  { key: "main", label: "Main · 1–87" },
  { key: "accelerated", label: `Accelerated · 88–${AUCTION_DATA.meta.totalLots}` },
  { key: "final", label: "Final recalls" },
];

function activeStep(phase: Phase): "main" | "accelerated" | "final" {
  if (phase === "main") return "main";
  if (phase === "accelerated" || phase === "accelerated-choice") return "accelerated";
  return "final";
}

export function RoundControls({
  game,
  nextStar,
  currentSet,
  onSkipSet,
  onJumpStar,
  onFinish,
}: {
  game: AuctionState;
  nextStar: number | undefined;
  currentSet: number | undefined;
  onSkipSet: () => void;
  onJumpStar: () => void;
  onFinish: () => void;
}) {
  const remaining = game.queue.length - game.queueIndex;
  const step = activeStep(game.phase);
  const finalRound = game.phase === "final";
  const jumpLabel = nextStar ? `Jump to lot ${nextStar}` : "No starred lot ahead";
  const skipLabel = currentSet ? `Skip rest of set ${currentSet}` : "Skip set";

  return (
    <section className="plate p-3" aria-label="Round controls">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="plate-head text-xs text-white/60">Round controls</span>
        <span className="text-[10px] uppercase tracking-widest text-white/30" style={{ fontFamily: "var(--font-cond)" }}>
          {remaining} lot{remaining === 1 ? "" : "s"} after this one · {game.starred.length} ★
        </span>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1">
        {ROUND_STEPS.map((s) => {
          const active = s.key === step;
          return (
            <span
              key={s.key}
              className="rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.14em]"
              style={{
                fontFamily: "var(--font-cond)",
                color: active ? "#0b2a55" : "rgba(255,255,255,.4)",
                background: active ? "#f6cc1b" : "rgba(255,255,255,.03)",
                borderColor: active ? "transparent" : "rgba(255,255,255,.1)",
              }}>
              {s.label}
            </span>
          );
        })}
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={onSkipSet}
          disabled={!currentSet || remaining === 0}
          className="rounded-lg border border-white/12 px-2 py-2.5 text-[10px] font-bold uppercase leading-tight tracking-[0.12em] text-white/60 transition-colors enabled:hover:bg-white/5 disabled:opacity-30"
          style={{ fontFamily: "var(--font-cond)" }}>
          ⏭ Skip set
        </button>
        <button
          type="button"
          onClick={onJumpStar}
          disabled={!nextStar}
          title={jumpLabel}
          className="rounded-lg border px-2 py-2.5 text-[10px] font-bold uppercase leading-tight tracking-[0.12em] transition-colors disabled:opacity-30"
          style={{
            fontFamily: "var(--font-cond)",
            color: nextStar ? "#ffc75a" : "rgba(255,255,255,.6)",
            borderColor: nextStar ? "rgba(255,199,90,.4)" : "rgba(255,255,255,.12)",
            background: nextStar ? "rgba(255,199,90,.07)" : "transparent",
          }}>
          ★ {nextStar ? `Jump to ${nextStar}` : "No star"}
        </button>
        <button
          type="button"
          onClick={onFinish}
          className="rounded-lg border border-rose-300/25 bg-rose-300/[0.06] px-2 py-2.5 text-[10px] font-bold uppercase leading-tight tracking-[0.12em] text-rose-200/80 transition-colors hover:bg-rose-300/10"
          style={{ fontFamily: "var(--font-cond)" }}>
          {finalRound ? "🏁 End auction" : "🏁 Finish early"}
        </button>
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-white/30">
        Skip and jump settle the live lot first. The final-round chooser opens when you finish early.
      </p>
    </section>
  );
}
