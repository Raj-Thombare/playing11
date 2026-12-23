import assert from "node:assert/strict";
import test from "node:test";
import type { Role, TeamId } from "@/data/teams";
import { PLAYERS } from "@/data/players";
import auctionJson from "@/data/auction2027.json";
import playerRatings from "@/data/playerRatings.json";
import type { PlayerRatingsFile } from "@/lib/ratings/types";
import {
  AuctionError,
  bidCharge,
  checkBid,
  computeCpuMax,
  createAuction,
  cpuTurn,
  enterAccelerated,
  finishAuction,
  fmtLakhs,
  jumpToStar,
  modelValue,
  nextBidAmount,
  nextStarredLot,
  passAndFastForward,
  placeBid,
  reserveAfterSigning,
  salesForTeam,
  settleLot,
  skipFinalRound,
  skipSet,
  startFinalRound,
  startNextLot,
  teamSummary,
  toggleStar,
  wouldAnyCpuBid,
  type AuctionState,
} from "./engine";
import {
  MAIN_ROUND_LAST_LOT,
  type AuctionData,
  type AuctionLot,
  type Phase,
  type TeamSeed,
} from "./types";

const DATA = auctionJson as AuctionData;
const RATINGS = playerRatings as PlayerRatingsFile;
const ratingsSource = (playerId?: string) =>
  playerId ? RATINGS.players[playerId] : undefined;
const TEAM_IDS: TeamId[] = ["MI", "CSK", "RCB", "KKR", "DC", "PBKS", "RR", "SRH", "GT", "LSG"];
const ROLES: Role[] = ["BAT", "WK", "AR", "PACE", "SPIN"];

function makeSeed(id: TeamId, overrides: Partial<TeamSeed> = {}): TeamSeed {
  return {
    id,
    purse: 3_000,
    squadSize: 15,
    overseas: 4,
    roles: { BAT: 5, WK: 2, AR: 3, PACE: 3, SPIN: 2 },
    ...overrides,
  };
}

function makeTeams(overrides: Partial<Record<TeamId, Partial<TeamSeed>>> = {}): TeamSeed[] {
  return TEAM_IDS.map((id) => makeSeed(id, overrides[id]));
}

function makeLot(n: number, overrides: Partial<AuctionLot> = {}): AuctionLot {
  return {
    lot: n,
    set: n <= 2 ? 1 : 2,
    setName: "Capped Batters",
    setCode: "BA1",
    name: `Player ${n}`,
    role: "BAT",
    country: "India",
    overseas: false,
    capped: true,
    basePrice: 100,
    rating: 70,
    playerId: `player-${n}`,
    ratingSource: "manual",
    ...overrides,
  };
}

function makeState(opts: {
  lots: AuctionLot[];
  teamOverrides?: Partial<Record<TeamId, Partial<TeamSeed>>>;
  userTeam?: TeamId;
  seed?: number;
}): AuctionState {
  return createAuction({
    userTeam: opts.userTeam ?? "MI",
    teams: makeTeams(opts.teamOverrides),
    lots: opts.lots,
    seed: opts.seed ?? 42,
  });
}

test("bid ladder follows the official-looking steps and boundaries", () => {
  assert.equal(nextBidAmount(0, 75), 75);
  assert.equal(nextBidAmount(75, 75), 80);
  assert.equal(nextBidAmount(95, 75), 100);
  assert.equal(nextBidAmount(100, 75), 110);
  assert.equal(nextBidAmount(190, 75), 200);
  assert.equal(nextBidAmount(195, 75), 200);
  assert.equal(nextBidAmount(200, 75), 220);
  assert.equal(nextBidAmount(2_000, 75), 2_020);
});

test("money stays in integer lakhs and formats rupees", () => {
  assert.equal(fmtLakhs(30), "₹30 L");
  assert.equal(fmtLakhs(100), "₹1 Cr");
  assert.equal(fmtLakhs(125), "₹1.25 Cr");
  assert.equal(bidCharge(2_500, true), 1_800);
  assert.equal(bidCharge(2_500, false), 2_500);
  assert.equal(reserveAfterSigning(18), 0);
  assert.equal(reserveAfterSigning(10), 240);
  assert.equal(reserveAfterSigning(17), 30);
});

test("model value is higher for a higher rating", () => {
  const low = makeLot(1, { rating: 45, basePrice: 50 });
  const high = makeLot(2, { rating: 90, basePrice: 50 });
  assert.ok(modelValue(high) > modelValue(low));
});

test("createAuction starts with the main round and ten real team states", () => {
  const lots = [makeLot(1), makeLot(2), makeLot(3)];
  const state = makeState({ lots });
  assert.equal(state.phase, "main");
  assert.deepEqual(state.queue, [1, 2, 3]);
  assert.equal(Object.keys(state.teams).length, 10);
  assert.equal(state.teams.MI.initialPurse, 3_000);
  assert.equal(state.current, null);
});

test("startNextLot creates a live lot and computes hidden CPU maxima", () => {
  const lots = [makeLot(1, { rating: 85, basePrice: 100 })];
  const state = startNextLot(makeState({ lots }), lots);
  assert.ok(state.current);
  assert.equal(state.current.basePrice, 100);
  assert.equal(state.current.currentBid, 0);
  assert.equal(state.current.status, "live");
  assert.equal(state.current.hiddenMax.MI, undefined, "the user has no hidden CPU max");
  assert.equal(Object.keys(state.current.hiddenMax).length, 9);
});

test("a team cannot bid against itself", () => {
  const lots = [makeLot(1)];
  let state = startNextLot(makeState({ lots }), lots);
  state = placeBid(state, "MI", lots);
  const check = checkBid(state, "MI", lots[0]);
  assert.equal(check.ok, false);
  assert.match(check.reason ?? "", /leading bidder/i);
  assert.throws(() => placeBid(state, "MI", lots), AuctionError);
});

test("passing blocks that team for the lot", () => {
  const lots = [makeLot(1)];
  let state = startNextLot(makeState({ lots }), lots);
  state = {
    ...state,
    current: state.current ? { ...state.current, out: ["MI"] } : null,
  };
  const check = checkBid(state, "MI", lots[0]);
  assert.equal(check.ok, false);
  assert.match(check.reason ?? "", /passed/i);
});

test("squad limit of 25 blocks a bid", () => {
  const lots = [makeLot(1)];
  const state = startNextLot(
    makeState({ lots, teamOverrides: { MI: { squadSize: 25 } } }),
    lots
  );
  const check = checkBid(state, "MI", lots[0]);
  assert.equal(check.ok, false);
  assert.match(check.reason ?? "", /squad full/i);
});

test("overseas limit of 8 blocks a bid", () => {
  const lots = [makeLot(1, { overseas: true, country: "Australia" })];
  const state = startNextLot(
    makeState({ lots, teamOverrides: { MI: { overseas: 8 } } }),
    lots
  );
  const check = checkBid(state, "MI", lots[0]);
  assert.equal(check.ok, false);
  assert.match(check.reason ?? "", /overseas limit/i);
});

test("bid must leave ₹30 L for every slot needed to reach 18", () => {
  const lots = [makeLot(1, { basePrice: 100 })];
  let state = startNextLot(
    makeState({ lots, teamOverrides: { MI: { purse: 400, squadSize: 10 } } }),
    lots
  );
  assert.equal(checkBid(state, "MI", lots[0]).ok, true, "100 + 7×30 = 310 ≤ 400");

  state = {
    ...state,
    current: state.current ? { ...state.current, currentBid: 200 } : null,
  };
  const check = checkBid(state, "MI", lots[0]);
  assert.equal(check.ok, false);
  assert.match(check.reason ?? "", /Not enough purse/i);
  assert.match(check.reason ?? "", /7 slots/i);
});

test("overseas pay is capped at ₹18 Cr while the nominal bid can be higher", () => {
  const lots = [makeLot(1, { overseas: true, country: "Australia", basePrice: 1_000 })];
  let state = startNextLot(makeState({ lots, seed: 7 }), lots);
  state = {
    ...state,
    current: state.current
      ? { ...state.current, currentBid: 1_900, leader: "MI" }
      : null,
  };
  state = settleLot(state, lots);
  assert.equal(state.sold[1].price, 1_900);
  assert.equal(state.sold[1].charge, 1_800);
  assert.equal(state.teams.MI.purse, 3_000 - 1_800);
});

test("passing fast-forwards the CPU bidding war and settles the lot at once", () => {
  const lots = [makeLot(1), makeLot(2)];
  let state = startNextLot(makeState({ lots, seed: 99 }), lots);
  // Only these two CPU teams are interested; the user is out after passing.
  state.current!.hiddenMax = { CSK: 300, RCB: 200 };

  state = passAndFastForward(state, "MI", lots);

  assert.ok(state.current?.out.includes("MI"), "user pass is recorded");
  assert.equal(state.current?.status, "sold");
  assert.notEqual(state.lastResult?.team, "MI", "the user cannot win after passing");
  assert.equal(state.lastResult?.team, "CSK");
  assert.equal(state.lastResult?.price, 200, "CPU bids ran up the ladder in one go");
  assert.ok(state.current!.bidHistory.length > 1, "both CPU teams bid");

  state = startNextLot(state, lots);
  assert.equal(state.current?.lot, 2, "the next player is ready immediately after the result");
});

test("passing with no CPU interest settles the lot unsold and advances", () => {
  const lots = [makeLot(1), makeLot(2)];
  let state = startNextLot(makeState({ lots, seed: 7 }), lots);
  state.current!.hiddenMax = {};

  state = passAndFastForward(state, "MI", lots);

  assert.equal(state.current?.status, "unsold");
  assert.deepEqual(state.lastResult, { lot: 1, kind: "unsold" });
  state = startNextLot(state, lots);
  assert.equal(state.current?.lot, 2);
});

test("settling a sale updates purse, squad, overseas and role counts", () => {
  const lots = [makeLot(1, { overseas: true, country: "Australia" })];
  let state = startNextLot(makeState({ lots }), lots);
  state = placeBid(state, "MI", lots);
  state = settleLot(state, lots);
  assert.equal(state.sold[1].team, "MI");
  assert.equal(state.sold[1].price, 100);
  assert.equal(state.teams.MI.purse, 2_900);
  assert.equal(state.teams.MI.squadSize, 16);
  assert.equal(state.teams.MI.overseas, 5);
  assert.equal(state.teams.MI.roles.BAT, 6);
  assert.equal(state.current?.status, "sold");
  assert.equal(state.lastResult?.kind, "sold");
  assert.equal(salesForTeam(state, lots, "MI").length, 1);
  assert.equal(teamSummary(state, "MI").spent, 100);
});

test("an empty lot goes unsold and can be recalled later", () => {
  const lots = [makeLot(1)];
  let state = startNextLot(makeState({ lots }), lots);
  state = settleLot(state, lots);
  assert.equal(state.sold[1], undefined);
  assert.deepEqual(state.unsold, [1]);
  assert.equal(state.current?.status, "unsold");
  assert.equal(state.lastResult?.kind, "unsold");
});

test("CPU hidden maximum is deterministic and does not react to bids", () => {
  const lots = [makeLot(1, { rating: 90, basePrice: 100 })];
  const a = startNextLot(makeState({ lots, seed: 99 }), lots);
  const b = startNextLot(makeState({ lots, seed: 99 }), lots);
  assert.deepEqual(a.current?.hiddenMax, b.current?.hiddenMax);

  const before = computeCpuMax(a, "CSK", lots[0]);
  const afterUserBid = placeBid(a, "MI", lots);
  assert.equal(computeCpuMax(afterUserBid, "CSK", lots[0]), before);
  assert.equal(afterUserBid.current?.hiddenMax.CSK, a.current?.hiddenMax.CSK);
});

test("CPU bids one step at a time and never above its hidden maximum", () => {
  const lots = [makeLot(1, { rating: 95, basePrice: 100 })];
  let state = startNextLot(makeState({ lots, seed: 5 }), lots);
  const max = state.current?.hiddenMax.CSK ?? 0;
  assert.ok(max >= 100, "a strong lot should attract at least one CPU");
  const turn = cpuTurn(state, lots);
  assert.equal(turn.action, "bid");
  assert.equal(turn.state.current?.currentBid, 100);
  state = turn.state;
  assert.ok((state.current?.currentBid ?? 0) <= max);
});

test("skipSet marks the remaining lots in the set unsold", () => {
  const lots = [makeLot(1, { set: 1 }), makeLot(2, { set: 1 }), makeLot(3, { set: 2 })];
  let state = startNextLot(makeState({ lots }), lots);
  state = settleLot(state, lots);
  state = skipSet(state, lots);
  assert.deepEqual(state.unsold.sort(), [1, 2]);
  assert.equal(state.current, null);
  assert.deepEqual(state.queue.slice(state.queueIndex), [3]);
});

test("jumpToStar marks intervening lots unsold and leaves the starred lot next", () => {
  const lots = [
    makeLot(1, { set: 1 }),
    makeLot(2, { set: 1 }),
    makeLot(3, { set: 1 }),
    makeLot(4, { set: 2 }),
  ];
  let state = makeState({ lots });
  state = toggleStar(state, 4);
  state = startNextLot(state, lots);
  state = settleLot(state, lots);
  state = jumpToStar(state, lots);
  assert.deepEqual(state.unsold.sort(), [1, 2, 3]);
  assert.equal(nextStarredLot(state), 4);
  state = startNextLot(state, lots);
  assert.equal(state.current?.lot, 4);
});

test("after the main round the engine waits for the Fast/Full choice", () => {
  const lots = [makeLot(1), makeLot(2)];
  let state = startNextLot(makeState({ lots }), lots);
  state = settleLot(state, lots);
  state = startNextLot(state, lots);
  state = settleLot(state, lots);
  state = startNextLot(state, lots);
  assert.equal(state.phase, "accelerated-choice");
});

test("Fast mode calls CPU-wanted or starred lots; Full calls everything", () => {
  const lots = [
    makeLot(88, { set: 20, basePrice: 10_000, rating: 1 }),
    makeLot(89, { set: 20, basePrice: 50, rating: 95 }),
    makeLot(90, { set: 20, basePrice: 10_000, rating: 1 }),
  ];
  const base = makeState({ lots });
  const choice: AuctionState = {
    ...base,
    phase: "accelerated-choice",
    queue: [],
    queueIndex: 0,
  };
  const starred = toggleStar(choice, 90);
  const fast = enterAccelerated(starred, "fast", lots);
  assert.ok(fast.queue.includes(89), "CPU-wanted lot included");
  assert.ok(fast.queue.includes(90), "starred lot included");
  assert.ok(!fast.queue.includes(88), "unwanted, unstarred lot excluded");
  assert.equal(wouldAnyCpuBid(starred, lots[1]), true);

  const full = enterAccelerated(starred, "full", lots);
  assert.deepEqual(full.queue, [88, 89, 90]);
});

test("the full main → accelerated → final → complete flow runs without a dead end", () => {
  const lots = [
    makeLot(1, { set: 1 }),
    makeLot(2, { set: 1 }),
    makeLot(88, { set: 20, basePrice: 200, rating: 90 }),
    makeLot(89, { set: 20, basePrice: 30, rating: 40 }),
  ];
  let state = createAuction({
    userTeam: "MI",
    teams: makeTeams(),
    lots,
    seed: 77,
  });

  // main round: call and settle both lots
  state = startNextLot(state, lots);
  state = settleLot(state, lots);
  state = startNextLot(state, lots);
  state = settleLot(state, lots);
  state = startNextLot(state, lots);
  assert.equal(state.phase, "accelerated-choice");

  state = enterAccelerated(state, "full", lots);
  assert.equal(state.phase, "accelerated");
  assert.deepEqual(state.queue, [88, 89]);

  // call every accelerated lot so the round can close
  while (state.phase === "accelerated") {
    state = startNextLot(state, lots);
    if (state.current?.status === "live") state = settleLot(state, lots);
  }
  assert.equal(state.phase, "final-choice");

  state = startFinalRound(state, lots, [88]);
  assert.equal(state.phase, "final");
  state = startNextLot(state, lots);
  assert.ok(state.current);
  state = finishAuction(state, lots);
  assert.equal(state.phase, "complete");
});

test("finish moves uncalled lots unsold, then the final round can recall them", () => {
  const lots = [makeLot(1), makeLot(2), makeLot(3)];
  let state = startNextLot(makeState({ lots }), lots);
  state = placeBid(state, "MI", lots);
  state = settleLot(state, lots);
  state = finishAuction(state, lots);
  assert.equal(state.phase, "final-choice");
  assert.deepEqual(state.unsold.sort(), [2, 3]);

  state = startFinalRound(state, lots, [3]);
  assert.equal(state.phase, "final");
  assert.ok(state.queue.includes(3));
  assert.equal(state.current, null);
});

test("finishing inside the final round ends the auction", () => {
  const lots = [makeLot(1), makeLot(2), makeLot(3)];
  let state = startNextLot(makeState({ lots }), lots);
  state = settleLot(state, lots);
  state = finishAuction(state, lots);
  assert.equal(state.phase, "final-choice");
  state = startFinalRound(state, lots, [2, 3]);
  state = startNextLot(state, lots);
  assert.equal(state.phase, "final");
  assert.ok(state.current);

  state = finishAuction(state, lots);
  assert.equal(state.phase, "complete");
  assert.ok(state.finishedAt);
});

test("finishing early also marks future-round lots unsold for the final recall", () => {
  const lots = [
    makeLot(1, { set: 1 }),
    makeLot(88, { set: 20, basePrice: 30 }),
  ];
  let state = startNextLot(makeState({ lots }), lots);
  state = settleLot(state, lots);
  state = finishAuction(state, lots);
  assert.equal(state.phase, "final-choice");
  assert.deepEqual(state.unsold.sort((a, b) => a - b), [1, 88]);
  state = startFinalRound(state, lots, [88]);
  assert.ok(state.queue.includes(88));
});

test("skipFinalRound closes a final-choice auction without nominations", () => {
  const lots = [makeLot(1), makeLot(2)];
  let state = startNextLot(makeState({ lots }), lots);
  state = settleLot(state, lots);
  state = finishAuction(state, lots);
  assert.equal(state.phase, "final-choice");
  state = skipFinalRound(state);
  assert.equal(state.phase, "complete");
  assert.throws(() => skipFinalRound(state), AuctionError);
});

test("CPU teams add their own picks to the final round", () => {
  const lots = [makeLot(1, { rating: 70 }), makeLot(2, { rating: 70 }), makeLot(3, { rating: 70 })];
  let state = startNextLot(makeState({ lots }), lots);
  state = settleLot(state, lots); // lot 1 unsold
  state = finishAuction(state, lots);
  assert.equal(state.phase, "final-choice");

  state = startFinalRound(state, lots, [2]);
  const cpuPicks = state.cpuFinalNominations;
  assert.ok(cpuPicks.length > 0, "at least one CPU team nominates an unsold player");
  assert.ok(state.queue.includes(2), "user nomination is in the final queue");
  assert.ok(
    cpuPicks.every((id) => state.queue.includes(id)),
    "every CPU nomination is in the final queue"
  );
});

test("final round completes when there are no nominations", () => {
  const lots = [makeLot(1)];
  let state = startNextLot(makeState({ lots }), lots);
  state = settleLot(state, lots);
  state = finishAuction(state, lots);
  assert.equal(state.phase, "final-choice");

  // every team is full, so there is no legal final-round nomination
  const fullTeams = makeTeams();
  for (const t of fullTeams) t.squadSize = 25;
  const fullState = createAuction({
    userTeam: "MI",
    teams: fullTeams,
    lots,
    seed: 11,
  });
  let s = startNextLot(fullState, lots);
  s = settleLot(s, lots);
  s = finishAuction(s, lots);
  assert.equal(s.phase, "complete");
});

test("the real data file has 215 unsold lots across 39 official sets with marked rating sources", () => {
  assert.equal(DATA.lots.length, 215);
  assert.equal(DATA.meta.totalLots, 215);
  assert.equal(DATA.meta.totalSets, 39);
  assert.equal(new Set(DATA.lots.map((l) => l.set)).size, 38);
  assert.equal(DATA.lots.filter((l) => l.set === 4).length, 0);
  assert.equal(DATA.lots.filter((l) => l.ratingSource === "career-record").length, 96);
  assert.equal(DATA.lots.filter((l) => l.ratingSource === "ipl-only").length, 3);
  assert.equal(DATA.lots.filter((l) => l.ratingSource === "role-baseline").length, 116);
  assert.equal(
    DATA.lots.filter(
      (l) => l.ratingSource === "career-record" || l.ratingSource === "ipl-only" || l.ratingSource === "role-baseline"
    ).length,
    DATA.lots.length
  );
  assert.deepEqual(DATA.meta.ratingCounts, {
    "career-record": 96,
    "ipl-only": 3,
    "role-baseline": 116,
    manual: 0,
  });
  for (const lot of DATA.lots) {
    const profile = ratingsSource(lot.playerId);
    assert.ok(profile, `${lot.name} should have a checked-in rating profile`);
    assert.equal(lot.rating, profile.ovr, `${lot.name} rating must come from the stats model`);
    assert.equal(lot.ratingSource, profile.source, `${lot.name} ratingSource must match the stats model`);
  }
  assert.equal(Math.max(...DATA.lots.map((l) => l.basePrice)), 200);
  assert.equal(DATA.lots[0].lot, 1);
  assert.equal(DATA.lots[214].lot, 215);
  const sold = PLAYERS.filter((p) => p.status === "auction");
  assert.equal(sold.length, 68);
  const lotIds = new Set(DATA.lots.map((l) => l.playerId));
  for (const player of sold) {
    assert.equal(lotIds.has(player.id), false, player.name + " should be off the auction list");
    assert.equal(player.onAuctionList, undefined, player.name + " should be off the auction list");
  }
  const phases: Phase[] = ["main", "accelerated-choice", "accelerated", "final-choice", "final", "complete"];
  assert.equal(new Set(phases).size, 6);
  assert.equal(MAIN_ROUND_LAST_LOT, 87);
});

test("a full real-data smoke test reaches the accelerated-choice screen", () => {
  const lots = DATA.lots;
  let state = createAuction({
    userTeam: "MI",
    teams: makeTeams(),
    lots,
    seed: 123,
  });

  for (let i = 0; i < 96; i += 1) {
    if (state.phase !== "main") break;
    state = startNextLot(state, lots);
    if (state.current?.status === "live") {
      // CPUs may bid; close the lot to keep the smoke test fast
      state = settleLot(state, lots);
    }
  }
  assert.equal(state.phase, "accelerated-choice");
  assert.equal(state.current, null);
});

test("bidding throws with a readable reason when blocked", () => {
  const lots = [makeLot(1)];
  const state = startNextLot(
    makeState({ lots, teamOverrides: { MI: { squadSize: 25 } } }),
    lots
  );
  assert.throws(() => placeBid(state, "MI", lots), /Squad full/);
});

test("roles in the fixture cover all five buckets", () => {
  assert.equal(ROLES.length, 5);
});
