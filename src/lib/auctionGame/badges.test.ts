import assert from "node:assert/strict";
import test from "node:test";
import type { TeamId } from "@/data/teams";
import { computeAuctionBadges } from "./badges";
import { createAuction } from "./engine";
import type { AuctionLot, TeamSeed } from "./types";

const TEAM_IDS: TeamId[] = ["MI", "CSK", "RCB", "KKR", "DC", "PBKS", "RR", "SRH", "GT", "LSG"];

function seeds(): TeamSeed[] {
  return TEAM_IDS.map((id) => ({
    id,
    purse: 3_000,
    squadSize: 15,
    overseas: 3,
    roles: { BAT: 5, WK: 2, AR: 3, PACE: 3, SPIN: 2 },
  }));
}

function lot(n: number, overrides: Partial<AuctionLot> = {}): AuctionLot {
  return {
    lot: n,
    set: 1,
    setName: "Capped Batters",
    setCode: "BA1",
    name: `Player ${n}`,
    role: "BAT",
    country: "India",
    overseas: false,
    capped: true,
    basePrice: 50,
    rating: 100,
    playerId: `player-${n}`,
    ratingSource: "manual",
    ...overrides,
  };
}

function stateWithLots(lots: AuctionLot[]) {
  return createAuction({ userTeam: "MI", teams: seeds(), lots, seed: 5 });
}

test("all five badges have explicit, stable code criteria", () => {
  const state = stateWithLots([lot(1)]);
  const badges = computeAuctionBadges(state, [lot(1)], "MI");
  assert.equal(badges.length, 5);
  assert.deepEqual(
    badges.map((b) => b.name),
    ["Bargain Hunter", "Big Spender", "Balanced Squad", "Overseas Maxed", "Full House"]
  );
  assert.match(badges[0].criteria, /60%/);
  assert.match(badges[1].criteria, /15 Cr/);
  assert.match(badges[2].criteria, /4 BAT/);
  assert.match(badges[3].criteria, /8 overseas/);
  assert.match(badges[4].criteria, /25 players/);
});

test("the criteria earn every badge when the final squad meets them", () => {
  const lots = [lot(1), lot(2), lot(3), lot(4, { basePrice: 1_500, rating: 100 })];
  const state = stateWithLots(lots);
  state.sold = {
    1: { lot: 1, team: "MI", price: 50, charge: 50 },
    2: { lot: 2, team: "MI", price: 50, charge: 50 },
    3: { lot: 3, team: "MI", price: 50, charge: 50 },
    4: { lot: 4, team: "MI", price: 1_500, charge: 1_500 },
  };
  state.teams.MI.roles = { BAT: 5, WK: 5, AR: 5, PACE: 5, SPIN: 5 };
  state.teams.MI.squadSize = 25;
  state.teams.MI.overseas = 8;

  const badges = computeAuctionBadges(state, lots, "MI");
  assert.ok(badges.every((b) => b.earned), "all five badges should be earned");
});

test("the same criteria stay locked without bargains, spend, balance or limits", () => {
  const lots = [lot(1, { basePrice: 50, rating: 1 })];
  const state = stateWithLots(lots);
  // one expensive buy relative to its low model value: not a bargain, no big spend
  state.sold = { 1: { lot: 1, team: "MI", price: 100, charge: 100 } };
  state.teams.MI.roles = { BAT: 1, WK: 1, AR: 1, PACE: 1, SPIN: 1 };
  state.teams.MI.squadSize = 16;
  state.teams.MI.overseas = 4;

  const badges = computeAuctionBadges(state, lots, "MI");
  assert.ok(badges.every((b) => !b.earned), "no badge should be earned");
  assert.equal(badges[0].progress, "0/3 bargains");
});
