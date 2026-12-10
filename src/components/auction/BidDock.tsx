"use client";

import type { Player, Team } from "@/data/teams";
import type { Buy } from "@/lib/auctionGame/engine";
import { fmtLakhs, reserveAfterSigning, teamSummary } from "@/lib/auctionGame/engine";
import { MIN_SQUAD } from "@/lib/auctionGame/types";
import type { AuctionLot, AuctionState, BidCheck } from "@/lib/auctionGame/types";
import { CountryFlag } from "../CountryFlag";
import { PlayerPhoto } from "../PlayerPhoto";
import { TeamLogo } from "../TeamLogo";
import { playerColours, playerForLot } from "./auctionPlayer";
import type { TablePhase } from "./tablePhase";

export function BidPanel({
  game,
  lot,
  teams,
  userTeam,
  check,
  tablePhase,
  onBid,
  onPass,
  onNext,
}: {
  game: AuctionState;
  lot: AuctionLot;
  teams: Team[];
  userTeam: Team;
  check: BidCheck;
  tablePhase: TablePhase;
  onBid: () => void;
  onPass: () => void;
  onNext: () => void;
}) {
  const current = game.current;
  const isLive = current?.status === "live";
  const isResult = current?.status === "sold" || current?.status === "unsold";
  const userLeading = current?.leader === userTeam.id;
  const userOut = current?.out.includes(userTeam.id) ?? false;
  const leaderTeam = current?.leader ? teams.find((t) => t.id === current.leader) : undefined;
  const price = current?.currentBid || lot.basePrice;
  const hammer =
    current?.status === "sold"
      ? "SOLD"
      : tablePhase === "going2"
        ? "GOING TWICE"
        : tablePhase === "going1"
          ? "GOING ONCE"
          : null;

  return (
    <article className="ar-card ar-card--live ar-bid-panel" aria-labelledby="ar-live-bid-heading">
      <div className="ar-card-head">
        <span className="ar-label" id="ar-live-bid-heading">
          Current bid
        </span>
        <span className={`ar-live-badge${isLive ? " is-live" : ""}`}>{isLive ? "Live" : "Closed"}</span>
      </div>

      <div className="ar-live-amount" aria-live="polite" aria-atomic="true">
        {fmtLakhs(price)}
      </div>

      <div className="ar-live-sub">
        {leaderTeam ? (
          <span
            className="ar-leader-chip"
            style={{
              background: `${leaderTeam.c1}55`,
              borderColor: leaderTeam.c2,
              color: leaderTeam.ink,
            }}>
            <TeamLogo team={leaderTeam} size={18} />
            {leaderTeam.short} leading
          </span>
        ) : (
          <span className="ar-muted">
            No bids yet <span aria-hidden>·</span> base {fmtLakhs(lot.basePrice)}
          </span>
        )}
        {hammer && <span className="ar-hammer-chip">{hammer}</span>}
      </div>

      <div className="ar-live-actions">
        <button
          type="button"
          onClick={onBid}
          disabled={!check.ok}
          title={!check.ok ? check.reason : undefined}
          aria-describedby={!check.ok && isLive ? "ar-bid-reason" : undefined}
          className="ar-bid-btn">
          Bid {fmtLakhs(check.amount)}
        </button>
        <button
          type="button"
          onClick={onPass}
          disabled={!isLive || userLeading || userOut}
          title={
            userOut
              ? "You already passed on this player."
              : userLeading
                ? "Wait for the hammer — you cannot pass while leading."
                : "Pass and finish the rest of this lot"
          }
          className="ar-pass-btn">
          {userOut ? "Passed" : userLeading ? "Wait" : "Pass"}
        </button>
      </div>

      {isLive && !check.ok && (
        <p className="ar-reason" id="ar-bid-reason" role="status" aria-live="polite">
          {check.reason ?? "This bid is not allowed."}
        </p>
      )}

      {isResult && (
        <div className="ar-result-line">
          <button type="button" onClick={onNext} className="ar-next-btn">
            Next player →
          </button>
          <span>Auto-advancing…</span>
        </div>
      )}
    </article>
  );
}

export function YourTeamCard({ game, team }: { game: AuctionState; team: Team }) {
  const s = teamSummary(game, team.id);
  // The engine keeps ₹30 L for every slot still needed after this signing
  // (see checkBid/maxAffordableBid), so show the same reserve here.
  const reserve = reserveAfterSigning(s.squadSize + 1);
  const need = Math.max(0, MIN_SQUAD - (s.squadSize + 1));

  return (
    <article className="ar-card ar-card--team" aria-labelledby="ar-your-team-heading">
      <div className="ar-card-head">
        <span className="ar-label" id="ar-your-team-heading">
          Your team
        </span>
        <span
          className="ar-team-pill"
          style={{ background: team.c1, color: team.ink, borderColor: team.c2 }}>
          {team.short}
        </span>
      </div>

      <div className="ar-team-stats">
        <div className="ar-team-stat">
          <span>Slots left</span>
          <b>{s.slotsLeft}</b>
        </div>
        <div className="ar-team-stat">
          <span>Overseas</span>
          <b>
            {s.overseas}
            <small>/8</small>
          </b>
        </div>
        <div className="ar-team-stat">
          <span>Purse left</span>
          <b className="is-green">{fmtLakhs(s.purse)}</b>
        </div>
        <div className="ar-team-stat">
          <span>Need for 18</span>
          <b>{fmtLakhs(reserve)}</b>
        </div>
      </div>

      <p className="ar-card-note">
        {need > 0
          ? `Winning this lot still leaves ${need} slot${need === 1 ? "" : "s"} to reach 18 — keep ₹30 L for each.`
          : "Winning this lot secures the 18-player minimum — reserve rule satisfied."}
      </p>
    </article>
  );
}

export function YourSquadCard({
  team,
  buys,
  retained,
  teams,
  playerById,
}: {
  team: Team;
  buys: Buy[];
  retained: Player[];
  teams: Team[];
  playerById: ReadonlyMap<string, Player>;
}) {
  return (
    <article className="ar-card ar-card--squad" aria-labelledby="ar-your-squad-heading">
      <div className="ar-card-head">
        <span className="ar-label" id="ar-your-squad-heading">
          Your squad
        </span>
        <span className="ar-count">{buys.length} bought</span>
      </div>

      <div className="ar-squad-list" aria-label="Players bought at this auction">
        {buys.map(({ lot, sale }) => {
          const player = playerForLot(lot, playerById);
          const colours = playerColours(player, teams);
          return (
            <div key={lot.lot} className="ar-squad-row">
              <span aria-hidden className="shrink-0">
                <PlayerPhoto
                  player={player}
                  c1={colours.c1}
                  c2={colours.c2}
                  ink={colours.ink}
                  size={26}
                  ring={false}
                />
              </span>
              <div className="ar-squad-player">
                <span className="ar-squad-name">{lot.name}</span>
                <span className="ar-squad-role">
                  {lot.role} <span aria-hidden>·</span> #{lot.lot}{" "}
                  <CountryFlag country={lot.country} size={11} />
                </span>
              </div>
              <span className="ar-squad-price">{fmtLakhs(sale.price)}</span>
            </div>
          );
        })}
        {buys.length === 0 && (
          <p className="ar-empty">No buys yet — win a bid to add a player.</p>
        )}
      </div>

      <details className="ar-retained">
        <summary>
          <span>Retained squad · {retained.length}</span>
          <span aria-hidden>View</span>
        </summary>
        <div className="ar-retained-list">
          {retained.map((player) => {
            const colours = playerColours(player, teams);
            return (
              <div key={player.id} className="ar-retained-row">
                <span aria-hidden className="shrink-0">
                  <PlayerPhoto
                    player={player}
                    c1={colours.c1}
                    c2={colours.c2}
                    ink={colours.ink}
                    size={22}
                    ring={false}
                  />
                </span>
                <span className="ar-retained-name">{player.name}</span>
                <span className="ar-retained-role">{player.role}</span>
                <CountryFlag country={player.country} size={11} />
                <span className="ar-retained-price">
                  {player.price > 0 ? fmtLakhs(Math.round(player.price * 100)) : "—"}
                </span>
              </div>
            );
          })}
          {retained.length === 0 && <p className="ar-empty">No retained players.</p>}
        </div>
      </details>

      <p className="ar-card-note">
        {team.short} · squad size includes retained and injured contracts.
      </p>
    </article>
  );
}
