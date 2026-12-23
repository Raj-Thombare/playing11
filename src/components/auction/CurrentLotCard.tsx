"use client";

import type { Player, Team } from "@/data/teams";
import { fmtLakhs } from "@/lib/auctionGame/engine";
import type { AuctionLot, AuctionState, BidCheck } from "@/lib/auctionGame/types";
import { PlayerPhoto } from "../PlayerPhoto";
import { RoleBadge, OverseasChip } from "../Badges";
import { TeamLogo } from "../TeamLogo";

export type TablePhase = "idle" | "cpu" | "going1" | "going2";

export function CurrentLotCard({
  game,
  lot,
  player,
  userTeam,
  teams,
  check,
  tablePhase,
  onBid,
  onPass,
  onStar,
  onNext,
}: {
  game: AuctionState;
  lot: AuctionLot;
  player: Player;
  userTeam: Team;
  teams: Team[];
  check: BidCheck;
  tablePhase: TablePhase;
  onBid: () => void;
  onPass: () => void;
  onStar: () => void;
  onNext: () => void;
}) {
  const current = game.current;
  const leaderTeam = current?.leader
    ? teams.find((t) => t.id === current.leader)
    : undefined;
  const starred = game.starred.includes(lot.lot);
  const isLive = current?.status === "live";
  const isResult = current?.status === "sold" || current?.status === "unsold";
  const userLeading = current?.leader === userTeam.id;
  const userOut = current?.out.includes(userTeam.id) ?? false;
  const soldToUser =
    current?.status === "sold" && game.lastResult?.team === userTeam.id;

  const price = current?.currentBid || lot.basePrice;
  const recentBids = current?.bidHistory.slice(-6) ?? [];
  const hammerStep =
    current?.status === "sold" ? 2 : tablePhase === "going2" ? 1 : tablePhase === "going1" ? 0 : -1;

  return (
    <section className="plate overflow-hidden" aria-label={`Auction lot ${lot.lot}`}>
      {/* card header */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 px-3 py-2.5">
        <span className="chip" style={{ background: "#f6cc1b", color: "#0b2a55", borderColor: "transparent" }}>
          LOT {lot.lot}
        </span>
        <span className="chip" style={{ color: "#ffc75a" }}>
          SET {lot.set} · {lot.setName}
        </span>
        <span className="chip text-white/50">{lot.setCode}</span>
        <button
          type="button"
          onClick={onStar}
          aria-pressed={starred}
          aria-label={starred ? `Unstar ${lot.name}` : `Star ${lot.name}`}
          className="ml-auto flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold uppercase tracking-widest transition-colors"
          style={{
            fontFamily: "var(--font-cond)",
            color: starred ? "#ffc75a" : "rgba(255,255,255,.55)",
            borderColor: starred ? "rgba(255,199,90,.55)" : "rgba(255,255,255,.12)",
            background: starred ? "rgba(255,199,90,.1)" : "rgba(255,255,255,.03)",
          }}>
          <span aria-hidden>{starred ? "★" : "☆"}</span>
          {starred ? "STARRED" : "STAR"}
        </button>
      </div>

      {/* player + price */}
      <div className="grid gap-4 p-3 sm:grid-cols-[132px_minmax(0,1fr)] sm:p-4">
        <div className="flex justify-center sm:block">
          <PlayerPhoto
            player={player}
            c1={userTeam.c1}
            c2={userTeam.c2}
            ink={userTeam.ink}
            size={126}
            shape="card"
            className="shadow-2xl"
          />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-start gap-2">
            <h2
              className="text-3xl font-bold uppercase leading-none tracking-wide text-white sm:text-4xl"
              style={{ fontFamily: "var(--font-display)" }}>
              {lot.name}
            </h2>
            <span className="chip" style={{ color: "#9cc3ff" }}>
              {lot.country}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <RoleBadge role={lot.role} />
            <OverseasChip overseas={lot.overseas} />
            <span className="chip">{lot.capped ? "Capped" : "Uncapped"}</span>
            <span
              className="chip"
              title={
                lot.ratingSource === "career-record"
                  ? "OVR from IPL career stats plus international/domestic records"
                  : lot.ratingSource === "ipl-only"
                    ? "OVR from IPL career stats only (no other career records available)"
                    : lot.ratingSource === "manual"
                      ? "Manually supplied rating"
                      : "Low-confidence role baseline — no career records available"
              }
              style={{
                color: lot.ratingSource === "role-baseline" ? "#ffb84d" : "#8fd694",
                borderColor:
                  lot.ratingSource === "role-baseline"
                    ? "rgba(255,184,77,.35)"
                    : "rgba(143,214,148,.35)",
              }}>
              ★ {lot.rating}/100{lot.ratingSource === "role-baseline" ? " est." : ""}
            </span>
          </div>
          <div className="mt-4 flex flex-wrap items-end gap-x-5 gap-y-2">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40" style={{ fontFamily: "var(--font-cond)" }}>
                Base price
              </div>
              <div className="text-xl font-bold text-amber-300" style={{ fontFamily: "var(--font-cond)" }}>
                {fmtLakhs(lot.basePrice)}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40" style={{ fontFamily: "var(--font-cond)" }}>
                {current?.currentBid ? "Current bid" : "Opening price"}
              </div>
              <div
                key={price}
                className="anim-pop text-xl font-bold text-white"
                style={{ fontFamily: "var(--font-cond)" }}>
                {fmtLakhs(price)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* live bidding */}
      <div className="border-t border-white/10 bg-black/30 px-3 py-3 sm:px-4">
        {isLive && (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div aria-live="polite">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="text-sm font-bold uppercase tracking-[0.18em] text-white/45"
                  style={{ fontFamily: "var(--font-cond)" }}>
                  {leaderTeam ? "Leading" : "No bids yet"}
                </span>
                {leaderTeam && (
                  <span
                    className="flex items-center gap-1.5 rounded-full px-2 py-0.5"
                    style={{ background: `${leaderTeam.c1}66`, border: `1px solid ${leaderTeam.c2}88` }}>
                    <TeamLogo team={leaderTeam} size={18} />
                    <span className="text-xs font-bold uppercase tracking-wider" style={{ fontFamily: "var(--font-cond)" }}>
                      {leaderTeam.short}
                    </span>
                  </span>
                )}
                {!leaderTeam && tablePhase === "idle" && (
                  <span className="chip" style={{ color: "#8fd694" }}>
                    YOUR CALL
                  </span>
                )}
                {tablePhase === "cpu" && (
                  <span className="chip glow" style={{ color: "#ffc75a" }}>
                    BIDDING…
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {recentBids.map((b, i) => {
                  const latest = i === recentBids.length - 1;
                  return (
                    <span
                      key={`${b.team}-${b.at}-${i}`}
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        latest ? "anim-pop" : ""
                      }`}
                      style={{
                        fontFamily: "var(--font-cond)",
                        color: latest ? "#ffe7a3" : "rgba(255,255,255,.55)",
                        borderColor: latest ? "rgba(246,204,27,.45)" : "rgba(255,255,255,.1)",
                        background: latest ? "rgba(246,204,27,.1)" : "rgba(255,255,255,.04)",
                      }}>
                      {b.team} {fmtLakhs(b.amount)}
                      {latest && <span className="ml-1 text-[8px] text-amber-300/70">BID</span>}
                    </span>
                  );
                })}
                {recentBids.length === 0 && (
                  <span className="text-[11px] text-white/35">The auctioneer is waiting for the first bid.</span>
                )}
              </div>

              {hammerStep >= 0 && (
                <>
                  <span className="sr-only" aria-live="polite">
                    {hammerStep === 0 ? "Going once" : hammerStep === 1 ? "Going twice" : "Sold"}
                  </span>
                  <div className="mt-2 flex items-center gap-1.5" aria-hidden>
                    {["GOING ONCE", "GOING TWICE", "SOLD"].map((label, i) => {
                      const active = i === hammerStep;
                      return (
                        <span
                          key={label}
                          className={`rounded-full border px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.16em] ${
                            active ? "anim-pop" : ""
                          }`}
                          style={{
                            fontFamily: "var(--font-cond)",
                            color: active ? "#0b2a55" : "rgba(255,255,255,.3)",
                            borderColor: active
                              ? "transparent"
                              : "rgba(255,255,255,.08)",
                            background: active
                              ? i === 2
                                ? "#8fd694"
                                : i === 1
                                  ? "#ff8a4d"
                                  : "#f6cc1b"
                              : "rgba(255,255,255,.03)",
                          }}>
                          🔨 {label}
                        </span>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:w-[290px]">
              <button
                type="button"
                onClick={onBid}
                disabled={!check.ok}
                className="rounded-xl px-3 py-3 text-sm font-bold uppercase tracking-widest transition-transform enabled:hover:scale-[1.02] disabled:opacity-40"
                style={{
                  fontFamily: "var(--font-cond)",
                  background: check.ok ? "linear-gradient(100deg,#f6cc1b,#ffb020)" : "rgba(255,255,255,.08)",
                  color: check.ok ? "#0b2a55" : "rgba(255,255,255,.55)",
                  boxShadow: check.ok ? "0 10px 28px -14px #f6cc1b" : undefined,
                }}>
                {userLeading ? "LEADING" : `BID ${fmtLakhs(check.amount)}`}
              </button>
              <button
                type="button"
                onClick={onPass}
                disabled={!isLive || userLeading || userOut}
                title={!userOut && !userLeading ? "Pass and immediately finish the rest of this lot" : undefined}
                className="rounded-xl border border-white/15 px-3 py-3 text-sm font-bold uppercase tracking-widest text-white/65 transition-colors enabled:hover:bg-white/5 disabled:opacity-35"
                style={{ fontFamily: "var(--font-cond)" }}>
                {userOut ? "PASSED" : userLeading ? "WAIT" : "PASS & FINISH"}
              </button>
            </div>
          </div>
        )}

        {isLive && !check.ok && (
          <p className="mt-2 rounded-lg border border-amber-300/25 bg-amber-300/10 px-3 py-2 text-xs text-amber-100">
            <span className="font-bold uppercase tracking-wider" style={{ fontFamily: "var(--font-cond)" }}>
              Can&apos;t bid:
            </span>{" "}
            {check.reason ?? "This bid is not allowed."}
          </p>
        )}

        {isResult && (
          <div className="anim-pop flex flex-wrap items-center gap-3" aria-live="polite">
            <span
              className="rounded-lg px-3 py-1.5 text-2xl font-extrabold uppercase tracking-[0.16em]"
              style={{
                fontFamily: "var(--font-display)",
                background: current.status === "sold" ? "#1f8f4e" : "rgba(255,255,255,.1)",
                color: current.status === "sold" ? "#eaffef" : "rgba(255,255,255,.65)",
                transform: "rotate(-2deg)",
              }}>
              {current.status === "sold" ? "SOLD" : "UNSOLD"}
            </span>
            {current.status === "sold" && leaderTeam && (
              <span className="flex items-center gap-2">
                <TeamLogo team={leaderTeam} size={30} />
                <span className="text-sm text-white/80">
                  {leaderTeam.name} for{" "}
                  <b className="text-amber-300">{fmtLakhs(current.currentBid)}</b>
                </span>
              </span>
            )}
            {current.status === "unsold" && (
              <span className="text-sm text-white/50">No team bid at the base price.</span>
            )}
            <button
              type="button"
              onClick={onNext}
              className="ml-auto rounded-lg border border-white/15 px-3 py-2 text-xs font-bold uppercase tracking-widest text-white/70 hover:bg-white/5"
              style={{ fontFamily: "var(--font-cond)" }}>
              NEXT PLAYER →
            </button>
            <span className="text-[10px] text-white/30">auto-advances</span>
            {soldToUser && (
              <span className="w-full text-xs font-bold uppercase tracking-widest text-emerald-300" style={{ fontFamily: "var(--font-cond)" }}>
                ✓ Added to your squad
              </span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
