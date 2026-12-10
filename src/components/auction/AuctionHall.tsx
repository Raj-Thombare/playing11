"use client";

import type { ReactNode } from "react";
import type { Player, Team } from "@/data/teams";
import type { AuctionLot, AuctionState } from "@/lib/auctionGame/types";
import { fmtLakhs } from "@/lib/auctionGame/engine";
import { ROLE_LABEL } from "@/lib/xi";
import { PlayerPhoto } from "../PlayerPhoto";
import { CountryFlag } from "../CountryFlag";
import { TeamLogo } from "../TeamLogo";
import { Auctioneer } from "./Auctioneer";
import { TeamTables } from "./TeamTables";
import type { TablePhase } from "./tablePhase";

/* ------------------------------------------------------------------ */
/* hall atmosphere                                                     */
/* ------------------------------------------------------------------ */

function AuctionArches() {
  return (
    <div className="ar-arches" aria-hidden="true">
      <svg viewBox="0 0 1200 760" preserveAspectRatio="none">
        <g fill="none" strokeLinecap="round">
          <path
            className="ar-arch ar-arch--outer"
            d="M 54 760 V 354 A 546 300 0 0 1 1146 354 V 760"
            vectorEffect="non-scaling-stroke"
          />
          <path
            className="ar-arch ar-arch--middle"
            d="M 132 760 V 388 A 468 258 0 0 1 1068 388 V 760"
            vectorEffect="non-scaling-stroke"
          />
          <path
            className="ar-arch ar-arch--inner"
            d="M 212 760 V 424 A 388 218 0 0 1 988 424 V 760"
            vectorEffect="non-scaling-stroke"
          />
          <path
            className="ar-arch ar-arch--ghost"
            d="M 54 760 V 354 A 546 300 0 0 1 1146 354 V 760"
            vectorEffect="non-scaling-stroke"
          />
        </g>
      </svg>
      <div className="ar-side-rail ar-side-rail--left">
        <span>TATA IPL</span>
        <span>AUCTION 2027</span>
      </div>
      <div className="ar-side-rail ar-side-rail--right">
        <span>PLAYER AUCTION</span>
        <span>GOA · 2027</span>
      </div>
    </div>
  );
}

function fallbackPortraitColours(player: Player, teams: Team[]) {
  const clubId = player.team ?? player.prevTeam;
  const club = clubId ? teams.find((t) => t.id === clubId) : undefined;
  if (club) return { c1: club.c1, c2: club.c2, ink: club.ink };
  return { c1: "#08152f", c2: "#173d78", ink: "#ffc72c" };
}

/* ------------------------------------------------------------------ */
/* player screen                                                       */
/* ------------------------------------------------------------------ */

function PlayerScreen({
  game,
  lot,
  player,
  teams,
  tablePhase,
  starred,
  onStar,
  bidPanel,
}: {
  game: AuctionState;
  lot: AuctionLot;
  player: Player;
  teams: Team[];
  tablePhase: TablePhase;
  starred: boolean;
  onStar: () => void;
  bidPanel: ReactNode;
}) {
  const current = game.current;
  const status = current?.status ?? "live";
  const result = status === "sold" || status === "unsold";
  const portrait = fallbackPortraitColours(player, teams);
  const leaderTeam = current?.leader ? teams.find((t) => t.id === current.leader) : undefined;
  const winnerTeam =
    current?.status === "sold"
      ? teams.find((t) => t.id === (game.lastResult?.team ?? current.leader))
      : undefined;
  const soldPrice = game.lastResult?.price ?? current?.currentBid ?? 0;

  const callText =
    status === "sold"
      ? "Sold"
      : status === "unsold"
        ? "Unsold"
        : tablePhase === "going1"
          ? "Going once…"
          : tablePhase === "going2"
            ? "Going twice…"
            : leaderTeam
              ? `${leaderTeam.short} at ${fmtLakhs(current?.currentBid ?? lot.basePrice)}`
              : `Opening at ${fmtLakhs(lot.basePrice)}`;

  const swingKey = `${lot.lot}-${current?.bidHistory.length ?? 0}-${tablePhase}-${status}`;

  return (
    <>
      <div className="ar-stage-kicker" aria-hidden="true">
        <span>TATA IPL 2027</span>
        <span>Player Auction</span>
      </div>

      <div className="ar-screen-wrap">
        <div className="ar-screen-frame">
          <button
            type="button"
            className={`ar-star${starred ? " is-on" : ""}`}
            onClick={onStar}
            aria-pressed={starred}
            aria-label={starred ? `Remove ${lot.name} from shortlist` : `Add ${lot.name} to shortlist`}
            title={starred ? "Remove from shortlist" : "Add to shortlist"}>
            <span aria-hidden="true">{starred ? "★" : "☆"}</span>
          </button>

          <div className="ar-screen-inner">
            <div className="ar-screen-content">
              <div className="ar-portrait-block">
                <div className="ar-portrait" role="img" aria-label={`Portrait of ${player.name}`}>
                  <div className="ar-portrait-inner">
                    <PlayerPhoto
                      player={player}
                      c1={portrait.c1}
                      c2={portrait.c2}
                      ink={portrait.ink}
                      size={150}
                      fill
                      ring={false}
                      className="h-full w-full"
                    />
                  </div>
                </div>
              </div>

              <div className="ar-player-copy">
                <div className="ar-lot">Lot {String(lot.lot).padStart(3, "0")}</div>
                <h2 className="ar-player-name">{lot.name}</h2>

                <div className="ar-chip-row">
                  <span className="ar-chip ar-chip--gold">{ROLE_LABEL[lot.role]}</span>
                  <span className={`ar-chip${lot.overseas ? " ar-chip--cyan" : ""}`}>
                    <CountryFlag country={lot.country} size={15} />
                    {lot.country}
                  </span>
                  <span className="ar-chip">
                    Set {lot.set} · {lot.setName}
                  </span>
                </div>

                <dl className="ar-stats">
                  <div className="ar-stat">
                    <dt>Base price</dt>
                    <dd className="is-gold">{fmtLakhs(lot.basePrice)}</dd>
                  </div>
                  <div className="ar-stat">
                    <dt>Rating</dt>
                    <dd title={lot.ratingSource === "placeholder" ? "Placeholder estimate" : "Rating from auction data"}>
                      ★ {lot.rating}
                      {lot.ratingSource === "placeholder" && <span className="ar-est">EST</span>}
                    </dd>
                  </div>
                  <div className="ar-stat">
                    <dt>Status</dt>
                    <dd className="is-small">{lot.capped ? "Capped" : "Uncapped"}</dd>
                  </div>
                </dl>
              </div>
            </div>

            {result && (
              <div
                key={`${lot.lot}-${status}`}
                className={`ar-result-overlay${status === "unsold" ? " ar-result-overlay--unsold" : ""}`}
                role="status"
                aria-live="assertive"
                aria-atomic="true">
                <span className="ar-result-kicker">
                  Lot {lot.lot} · {status === "sold" ? "Hammer down" : "No sale"}
                </span>
                <strong className="ar-result-word">{status === "sold" ? "Sold" : "Unsold"}</strong>
                {status === "sold" && winnerTeam ? (
                  <div className="ar-result-winner">
                    <TeamLogo team={winnerTeam} size={28} />
                    <span>{winnerTeam.name}</span>
                    <b>{fmtLakhs(soldPrice)}</b>
                  </div>
                ) : (
                  <p className="ar-result-note">No team bid at the base price.</p>
                )}
                <span className="ar-result-next">Next lot coming up…</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="ar-stage-floor-glow" aria-hidden="true" />
      <div className="ar-call-row">
        <Auctioneer
          callText={callText}
          swingKey={swingKey}
          status={status === "sold" ? "sold" : status === "unsold" ? "unsold" : "live"}
        />
        <div className="ar-call-bid">{bidPanel}</div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* hall                                                                */
/* ------------------------------------------------------------------ */

export function AuctionHall({
  game,
  lot,
  player,
  teams,
  tablePhase,
  onStar,
  bidPanel,
  leftRail,
  rightRail,
}: {
  game: AuctionState;
  lot: AuctionLot;
  player: Player;
  teams: Team[];
  tablePhase: TablePhase;
  onStar: () => void;
  bidPanel: ReactNode;
  leftRail: ReactNode;
  rightRail: ReactNode;
}) {
  return (
    <section className="ar-hall" aria-label={`Auction hall — lot ${lot.lot}, ${lot.name}`}>
      <div className="ar-hall-grid">
        <div className="ar-stage">
          <AuctionArches />
          <PlayerScreen
            game={game}
            lot={lot}
            player={player}
            teams={teams}
            tablePhase={tablePhase}
            starred={game.starred.includes(lot.lot)}
            onStar={onStar}
            bidPanel={bidPanel}
          />
        </div>

        <aside className="ar-hall-side ar-hall-side--right" aria-label="Auction live feed">
          {rightRail}
        </aside>

        <aside className="ar-hall-side ar-hall-side--left" aria-label="Your team and squad">
          {leftRail}
        </aside>
      </div>

      <TeamTables game={game} teams={teams} />
    </section>
  );
}
