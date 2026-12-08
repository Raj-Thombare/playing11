import type { Role, TeamId } from "@/data/teams";
import {
  AUCTION_GAME_VERSION,
  FINAL_ROUND_FIRST_LOT,
  MAIN_ROUND_LAST_LOT,
  MAX_OVERSEAS,
  MAX_SQUAD,
  MIN_RESERVE_PER_NEEDED_SLOT,
  MIN_SQUAD,
  OVERSEAS_PAY_CAP,
  type AcceleratedMode,
  type AuctionLot,
  type AuctionState,
  type BidCheck,
  type CurrentLot,
  type LotResult,
  type Phase,
  type Sale,
  type TeamAuctionSummary,
  type TeamSeed,
  type TeamState,
} from "./types";

/* ====================================================================
 * Pure auction engine. No React, no browser, no localStorage.
 * Every exported transition returns a new state object.
 * ==================================================================== */

export class AuctionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuctionError";
  }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** deterministic 32-bit PRNG — same seed → same CPU maxima */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const part of parts) {
    const s = String(part);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 0x9e3779b9;
  }
  return h >>> 0;
}

/** ₹1 crore = 100 lakhs. Display only — the engine stores lakhs. */
export function fmtLakhs(lakhs: number): string {
  if (lakhs >= 100) {
    const cr = lakhs / 100;
    return `₹${cr.toFixed(cr % 1 === 0 ? 0 : 2)} Cr`;
  }
  return `₹${Math.round(lakhs)} L`;
}

export function clampRating(rating: number): number {
  return clamp(Math.round(rating), 1, 100);
}

/** Bid ladder: ₹5 L below ₹1 Cr, ₹10 L from ₹1–2 Cr, ₹20 L above ₹2 Cr.
 *  Returns the next legal bid after `current` (base when there are no bids). */
export function nextBidAmount(current: number, base: number): number {
  if (current <= 0) return base;
  let step = current < 100 ? 5 : current < 200 ? 10 : 20;
  let next = current + step;
  // do not jump over a threshold (e.g. 95 → 100, 195 → 200)
  if (current < 100 && next > 100) next = 100;
  else if (current < 200 && next > 200) next = 200;
  return next;
}

/** Rounds DOWN to a legal bid-step boundary. */
export function floorBidStep(amount: number): number {
  if (amount < 100) return Math.floor(amount / 5) * 5;
  if (amount < 200) return Math.floor(amount / 10) * 10;
  return Math.floor(amount / 20) * 20;
}

/** Overseas players are paid at most ₹18 Cr; the purse is only reduced by
 *  the capped amount. Non-overseas bids reduce the purse by the full bid. */
export function bidCharge(amount: number, overseas: boolean): number {
  return overseas ? Math.min(amount, OVERSEAS_PAY_CAP) : amount;
}

/** ₹30 L for each slot still needed to reach a legal 18-player squad. */
export function reserveAfterSigning(squadAfter: number): number {
  return Math.max(0, MIN_SQUAD - squadAfter) * MIN_RESERVE_PER_NEEDED_SLOT;
}

/** Highest nominal bid a team can make for a player while keeping the
 *  minimum-squad reserve. Returns 0 when the team cannot bid. */
export function maxAffordableBid(team: TeamState, lot: AuctionLot): number {
  if (team.squadSize >= MAX_SQUAD) return 0;
  if (lot.overseas && team.overseas >= MAX_OVERSEAS) return 0;
  const reserve = reserveAfterSigning(team.squadSize + 1);
  const available = team.purse - reserve;
  if (available <= 0) return 0;
  // The pay cap is an effective maximum bid for this game (a higher bid has
  // no extra cost, but capping keeps the CPU and UI sensible).
  return lot.overseas ? Math.min(available, OVERSEAS_PAY_CAP) : available;
}

/** A clean market value from base price + rating — used by the CPU and by
 *  the Bargain Hunter badge so the criterion is inspectable. */
export function modelValue(lot: AuctionLot): number {
  const rating = clamp(lot.rating, 1, 100) / 100;
  const multiplier = 0.8 + Math.pow(rating, 2.2) * 6;
  return Math.max(lot.basePrice, floorBidStep(Math.round(lot.basePrice * multiplier)));
}

/** Ideal 25-player composition, used to measure role gaps. */
const IDEAL_ROLES: Record<Role, number> = { BAT: 7, WK: 2, AR: 5, PACE: 7, SPIN: 4 };

/** Before a lot is called, every CPU team sets a hidden maximum. Based on
 *  rating/role, squad gaps, remaining purse and a deterministic random
 *  factor. It NEVER reads the current bid. */
export function computeCpuMax(
  state: AuctionState,
  teamId: TeamId,
  lot: AuctionLot,
  rng?: () => number
): number {
  const team = state.teams[teamId];
  if (!team) return 0;
  const affordable = maxAffordableBid(team, lot);
  if (affordable <= 0) return 0;

  const value = modelValue(lot);
  const roleGap = IDEAL_ROLES[lot.role] - (team.roles[lot.role] ?? 0);
  const need = roleGap > 0 ? 1 + Math.min(0.45, roleGap * 0.12) : 0.72;
  const purseFactor = 0.6 + 0.5 * clamp(team.purse / 5_000, 0, 1);
  const random = rng ? rng() : mulberry32(hashSeed(state.seed, lot.lot, teamId))();
  const randomFactor = 0.78 + random * 0.44;

  const raw = value * need * purseFactor * randomFactor;
  const stepped = floorBidStep(raw);
  if (stepped < lot.basePrice) return 0;
  return Math.min(stepped, affordable);
}

export function findLot(lots: AuctionLot[], lotId: number): AuctionLot {
  const lot = lots.find((l) => l.lot === lotId);
  if (!lot) throw new AuctionError(`Unknown auction lot ${lotId}.`);
  return lot;
}

function isCpu(state: AuctionState, teamId: TeamId): boolean {
  return teamId !== state.userTeam;
}

function cpuTeamIds(state: AuctionState): TeamId[] {
  return (Object.keys(state.teams) as TeamId[]).filter((id) => isCpu(state, id));
}

function simulatedNow(): number {
  return Date.now();
}

function pushLog(
  state: AuctionState,
  event: Omit<AuctionState["log"][number], "at">
): void {
  state.log = [...state.log.slice(-199), { ...event, at: simulatedNow() }];
}

function uniqueNums(list: number[]): number[] {
  return [...new Set(list)];
}

/** Whether a team can make the next bid. */
export function checkBid(state: AuctionState, teamId: TeamId, lot: AuctionLot): BidCheck {
  const current = state.current;
  const amount = current
    ? nextBidAmount(current.currentBid, lot.basePrice)
    : lot.basePrice;

  if (!current || current.lot !== lot.lot) {
    return { ok: false, amount, reason: "This lot is not open for bidding." };
  }
  if (current.status !== "live") {
    return { ok: false, amount, reason: "Bidding is closed for this player." };
  }
  if (current.leader === teamId) {
    return {
      ok: false,
      amount,
      reason: "You are the leading bidder — you cannot raise your own bid.",
    };
  }
  if (current.out.includes(teamId)) {
    return { ok: false, amount, reason: "You passed on this player." };
  }

  const team = state.teams[teamId];
  if (!team) return { ok: false, amount, reason: "Unknown team." };
  if (team.squadSize >= MAX_SQUAD) {
    return { ok: false, amount, reason: `Squad full (${MAX_SQUAD}/${MAX_SQUAD}).` };
  }
  if (lot.overseas && team.overseas >= MAX_OVERSEAS) {
    return {
      ok: false,
      amount,
      reason: `Overseas limit reached (${MAX_OVERSEAS}/${MAX_OVERSEAS}).`,
    };
  }
  if (lot.overseas && amount > OVERSEAS_PAY_CAP) {
    return {
      ok: false,
      amount,
      reason: `Overseas pay is capped at ${fmtLakhs(OVERSEAS_PAY_CAP)}.`,
    };
  }

  const reserve = reserveAfterSigning(team.squadSize + 1);
  const charge = bidCharge(amount, lot.overseas);
  if (charge + reserve > team.purse) {
    const slotsNeeded = Math.max(0, MIN_SQUAD - (team.squadSize + 1));
    return {
      ok: false,
      amount,
      reason:
        slotsNeeded > 0
          ? `Not enough purse: this bid must still leave ${fmtLakhs(
              reserve
            )} for the ${slotsNeeded} slot${slotsNeeded === 1 ? "" : "s"} needed to reach ${MIN_SQUAD}.`
          : "Not enough purse for this bid.",
    };
  }

  const max = maxAffordableBid(team, lot);
  if (amount > max) {
    return {
      ok: false,
      amount,
      reason: `The bid ${fmtLakhs(amount)} exceeds your safe maximum of ${fmtLakhs(max)}.`,
    };
  }

  return { ok: true, amount };
}

/** Create a new game. `teams` are the ten post-retention purse/squad snapshots. */
export function createAuction(opts: {
  userTeam: TeamId;
  teams: TeamSeed[];
  lots: AuctionLot[];
  seed?: number;
}): AuctionState {
  const { userTeam, teams, lots } = opts;
  if (!teams.some((t) => t.id === userTeam)) {
    throw new AuctionError(`Unknown user team ${userTeam}.`);
  }
  if (teams.length !== 10) {
    throw new AuctionError(`Expected 10 teams, received ${teams.length}.`);
  }

  const teamRecord = Object.fromEntries(
    teams.map((t) => [t.id, { ...t, initialPurse: t.purse }])
  ) as Record<TeamId, TeamState>;

  const queue = lots
    .filter((l) => l.lot <= MAIN_ROUND_LAST_LOT)
    .sort((a, b) => a.lot - b.lot)
    .map((l) => l.lot);

  const state: AuctionState = {
    version: AUCTION_GAME_VERSION,
    seed: opts.seed ?? Date.now() % 2_147_483_647,
    userTeam,
    phase: "main",
    mode: null,
    queue,
    queueIndex: 0,
    current: null,
    teams: teamRecord,
    sold: {},
    unsold: [],
    skipped: [],
    starred: [],
    finalNominations: [],
    cpuFinalNominations: [],
    log: [],
    lastResult: null,
    startedAt: simulatedNow(),
  };

  const team = teamRecord[userTeam];
  pushLog(state, {
    kind: "call",
    text: `Auction room opened for ${userTeam} — ${fmtLakhs(
      team.purse
    )} purse, ${team.squadSize} retained.`,
  });
  return state;
}

function makeCurrentLot(state: AuctionState, lot: AuctionLot): CurrentLot {
  const hiddenMax: Partial<Record<TeamId, number>> = {};
  for (const teamId of cpuTeamIds(state)) {
    hiddenMax[teamId] = computeCpuMax(state, teamId, lot);
  }
  return {
    lot: lot.lot,
    basePrice: lot.basePrice,
    currentBid: 0,
    hiddenMax,
    out: [],
    bidHistory: [],
    status: "live",
  };
}

/** Move to the next callable lot. Settle the current lot first. */
export function startNextLot(state: AuctionState, lots: AuctionLot[]): AuctionState {
  if (state.phase === "complete") return state;
  if (state.phase === "accelerated-choice" || state.phase === "final-choice") {
    throw new AuctionError("Choose the next round before calling another lot.");
  }

  const next = structuredClone(state);
  if (next.current) {
    if (next.current.status === "live") {
      throw new AuctionError("Settle the current lot before calling the next player.");
    }
    next.current = null;
    next.lastResult = null;
  }

  if (next.queueIndex >= next.queue.length) {
    return advancePhase(next, lots);
  }

  const lot = findLot(lots, next.queue[next.queueIndex]);
  next.queueIndex += 1;
  next.current = makeCurrentLot(next, lot);
  next.lastResult = null;
  pushLog(next, {
    kind: "call",
    text: `Lot ${lot.lot} — ${lot.name} (${lot.setName}) at ${fmtLakhs(lot.basePrice)}.`,
    lot: lot.lot,
  });
  return next;
}

function advancePhase(state: AuctionState, lots: AuctionLot[]): AuctionState {
  if (state.phase === "main") {
    state.phase = "accelerated-choice";
    pushLog(state, {
      kind: "mode",
      text: "Main round complete — choose Fast or Full for the accelerated round.",
    });
    return state;
  }
  if (state.phase === "accelerated") {
    if (hasFinalCandidates(state, lots)) {
      state.phase = "final-choice";
      pushLog(state, {
        kind: "final",
        text: "Accelerated round complete — unsold players can be recalled in the final round.",
      });
    } else {
      state.phase = "complete";
      state.finishedAt = simulatedNow();
      pushLog(state, { kind: "complete", text: "Auction complete." });
    }
    return state;
  }
  if (state.phase === "final") {
    state.phase = "complete";
    state.finishedAt = simulatedNow();
    pushLog(state, { kind: "complete", text: "Final round complete — auction over." });
  }
  return state;
}

/** Place the next one-step bid for a team. Throws with a human reason if illegal. */
export function placeBid(state: AuctionState, teamId: TeamId, lots: AuctionLot[]): AuctionState {
  const current = state.current;
  if (!current) throw new AuctionError("There is no live lot.");
  const lot = findLot(lots, current.lot);
  const check = checkBid(state, teamId, lot);
  if (!check.ok) throw new AuctionError(check.reason ?? "Bid not allowed.");

  const next = structuredClone(state);
  const c = next.current as CurrentLot;
  c.currentBid = check.amount;
  c.leader = teamId;
  c.bidHistory = [...c.bidHistory, { team: teamId, amount: check.amount, at: simulatedNow() }];
  pushLog(next, {
    kind: "bid",
    text: `${teamId} bids ${fmtLakhs(check.amount)}.`,
    lot: lot.lot,
    team: teamId,
    amount: check.amount,
  });
  return next;
}

/** A team withdraws from the current player. The leading bidder cannot pass. */
export function passLot(state: AuctionState, teamId: TeamId): AuctionState {
  const current = state.current;
  if (!current || current.status !== "live") {
    throw new AuctionError("There is no live lot.");
  }
  if (current.leader === teamId) {
    throw new AuctionError("The leading bidder cannot pass — wait for the hammer.");
  }
  if (current.out.includes(teamId)) return state;

  const next = structuredClone(state);
  const c = next.current as CurrentLot;
  c.out = [...c.out, teamId];
  pushLog(next, {
    kind: "pass",
    text: `${teamId} passes on lot ${c.lot}.`,
    lot: c.lot,
    team: teamId,
  });
  return next;
}

/** Close the lot: sold to the leader, or unsold when there were no bids. */
export function settleLot(state: AuctionState, lots: AuctionLot[]): AuctionState {
  const current = state.current;
  if (!current || current.status !== "live") return state;

  const next = structuredClone(state);
  const c = next.current as CurrentLot;

  if (!c.leader) {
    c.status = "unsold";
    next.unsold = uniqueNums([...next.unsold, c.lot]);
    next.lastResult = { lot: c.lot, kind: "unsold" };
    pushLog(next, {
      kind: "unsold",
      text: `Lot ${c.lot} unsold.`,
      lot: c.lot,
    });
    return next;
  }

  const lot = findLot(lots, c.lot);
  const team = next.teams[c.leader];
  const sale: Sale = {
    lot: c.lot,
    team: c.leader,
    price: c.currentBid,
    charge: bidCharge(c.currentBid, lot.overseas),
  };

  team.purse -= sale.charge;
  team.squadSize += 1;
  team.overseas += lot.overseas ? 1 : 0;
  team.roles[lot.role] = (team.roles[lot.role] ?? 0) + 1;

  next.sold[c.lot] = sale;
  next.unsold = next.unsold.filter((id) => id !== c.lot);
  next.skipped = next.skipped.filter((id) => id !== c.lot);
  c.status = "sold";
  next.lastResult = {
    lot: c.lot,
    kind: "sold",
    team: sale.team,
    price: sale.price,
  };
  pushLog(next, {
    kind: "sold",
    text: `SOLD — ${lot.name} to ${sale.team} for ${fmtLakhs(sale.price)}.`,
    lot: c.lot,
    team: sale.team,
    amount: sale.price,
  });
  return next;
}

/** One CPU bid. Returns `action: "none"` when no CPU can raise.
 *  The highest hidden maximum bids first; the next-highest then responds. */
export function cpuTurn(
  state: AuctionState,
  lots: AuctionLot[]
): { state: AuctionState; action: "bid" | "none"; team?: TeamId; amount?: number } {
  const current = state.current;
  if (!current || current.status !== "live") return { state, action: "none" };
  const lot = findLot(lots, current.lot);
  const amount = nextBidAmount(current.currentBid, current.basePrice);

  const contenders: { team: TeamId; max: number }[] = [];
  for (const teamId of cpuTeamIds(state)) {
    if (current.leader === teamId) continue;
    if (current.out.includes(teamId)) continue;
    const max = current.hiddenMax[teamId] ?? 0;
    if (max < amount) continue;
    const check = checkBid(state, teamId, lot);
    if (!check.ok) continue;
    contenders.push({ team: teamId, max });
  }

  if (contenders.length === 0) return { state, action: "none" };

  contenders.sort((a, b) => {
    if (b.max !== a.max) return b.max - a.max;
    return hashSeed(state.seed, current.lot, a.team) - hashSeed(state.seed, current.lot, b.team);
  });

  const winner = contenders[0];
  const after = placeBid(state, winner.team, lots);
  return { state: after, action: "bid", team: winner.team, amount };
}

/** The user passes, then the rest of the lot is played out without UI delays:
 *  every remaining CPU bid is applied in one go and the lot is settled.
 *
 *  Without this a pass only adds the user to `out`, leaving the animated CPU
 *  ticker to run one step at a time. The user sees the completed SOLD/UNSOLD
 *  result instead, and the normal auto-advance opens the next player. */
export function passAndFastForward(
  state: AuctionState,
  teamId: TeamId,
  lots: AuctionLot[]
): AuctionState {
  let next = passLot(state, teamId);

  // A lot can be raised at most a few dozen times on the bid ladder; the guard
  // keeps a malformed saved state from ever locking the room up.
  for (let guard = 0; guard < 1_000; guard += 1) {
    if (next.current?.status !== "live") break;
    const turn = cpuTurn(next, lots);
    if (turn.action !== "bid") break;
    next = turn.state;
  }

  return settleLot(next, lots);
}

/** Fast mode calls a player only if a CPU team would bid at the base price,
 *  or the user starred him. */
export function wouldAnyCpuBid(state: AuctionState, lot: AuctionLot): boolean {
  for (const teamId of cpuTeamIds(state)) {
    if (computeCpuMax(state, teamId, lot) >= lot.basePrice) return true;
  }
  return false;
}

/** Reported-not-official: accelerated round starts after lot 87. */
export function enterAccelerated(
  state: AuctionState,
  mode: AcceleratedMode,
  lots: AuctionLot[]
): AuctionState {
  if (state.phase !== "accelerated-choice") {
    throw new AuctionError("The accelerated round can only start after the main round.");
  }

  const next = structuredClone(state);
  next.mode = mode;
  next.phase = "accelerated";
  next.current = null;
  next.lastResult = null;

  const candidates = lots
    .filter((l) => l.lot >= FINAL_ROUND_FIRST_LOT && !next.sold[l.lot])
    .sort((a, b) => a.lot - b.lot);

  next.queue =
    mode === "full"
      ? candidates.map((l) => l.lot)
      : candidates
          .filter((l) => next.starred.includes(l.lot) || wouldAnyCpuBid(next, l))
          .map((l) => l.lot);

  next.queueIndex = 0;
  pushLog(next, {
    kind: "mode",
    text:
      mode === "fast"
        ? `Accelerated round — Fast mode. ${next.queue.length} lots have a CPU bidder or a user star.`
        : `Accelerated round — Full mode. All ${next.queue.length} remaining lots will be called.`,
  });
  return next;
}

/** Lot numbers still to be called, from the current queue position. */
export function remainingQueue(state: AuctionState): number[] {
  return state.queue.slice(state.queueIndex);
}

export function nextStarredLot(state: AuctionState): number | undefined {
  return state.queue.slice(state.queueIndex).find((id) => state.starred.includes(id));
}

function markUnsold(state: AuctionState, lotIds: number[]): void {
  for (const id of lotIds) {
    if (state.sold[id]) continue;
    if (!state.unsold.includes(id)) state.unsold.push(id);
    if (!state.skipped.includes(id)) state.skipped.push(id);
  }
  state.unsold = uniqueNums(state.unsold);
  state.skipped = uniqueNums(state.skipped);
}

/** Skip every remaining player in the current set. The current lot is
 *  settled first (honouring any bid already made). */
export function skipSet(state: AuctionState, lots: AuctionLot[]): AuctionState {
  let next = state;
  if (next.current?.status === "live") next = settleLot(next, lots);
  next = structuredClone(next);

  const anchorLotId = next.current?.lot ?? next.queue[next.queueIndex];
  if (anchorLotId == null) return next;
  const set = findLot(lots, anchorLotId).set;

  const suffix = next.queue.slice(next.queueIndex);
  const removing = suffix.filter((id) => findLot(lots, id).set === set);
  next.queue = [
    ...next.queue.slice(0, next.queueIndex),
    ...suffix.filter((id) => findLot(lots, id).set !== set),
  ];
  markUnsold(next, removing);
  next.current = null;
  next.lastResult = null;
  pushLog(next, {
    kind: "skip",
    text: `Skipped the rest of Set ${set} — ${removing.length} lot${
      removing.length === 1 ? "" : "s"
    } moved to the unsold pool.`,
  });
  return next;
}

/** Jump to the user's next starred player, marking everything in between
 *  unsold. The current lot is settled first. */
export function jumpToStar(state: AuctionState, lots: AuctionLot[]): AuctionState {
  let next = state;
  if (next.current?.status === "live") next = settleLot(next, lots);
  next = structuredClone(next);

  const start = next.queueIndex;
  const target = next.queue.slice(start).findIndex((id) => next.starred.includes(id));
  if (target === -1) {
    pushLog(next, { kind: "skip", text: "No starred players left in the queue." });
    return next;
  }

  const skippedIds = next.queue.slice(start, start + target);
  next.queue = [...next.queue.slice(0, start), ...next.queue.slice(start + target)];
  markUnsold(next, skippedIds);
  next.current = null;
  next.lastResult = null;
  pushLog(next, {
    kind: "skip",
    text: `Jumped to the next starred player — ${skippedIds.length} lot${
      skippedIds.length === 1 ? "" : "s"
    } moved to the unsold pool.`,
  });
  return next;
}

/** Unsold lots that could still be recalled — at least one team has a slot
 *  and can afford the base price. */
export function hasFinalCandidates(state: AuctionState, lots: AuctionLot[]): boolean {
  const unsoldLots = lots.filter(
    (l) => state.unsold.includes(l.lot) && !state.sold[l.lot]
  );
  if (unsoldLots.length === 0) return false;
  return Object.values(state.teams).some(
    (team) =>
      team.squadSize < MAX_SQUAD &&
      unsoldLots.some((lot) => maxAffordableBid(team, lot) >= lot.basePrice)
  );
}

/** Finish at any time: settle the live lot, move every uncalled lot to the
 *  unsold pool, then offer the final round. During the final round the finish
 *  control ends the auction instead of looping back to the nomination screen. */
export function finishAuction(state: AuctionState, lots: AuctionLot[]): AuctionState {
  if (state.phase === "complete") return state;
  const wasFinal = state.phase === "final";

  let next = state;
  if (next.current?.status === "live") next = settleLot(next, lots);
  next = structuredClone(next);

  const remaining = next.queue.slice(next.queueIndex);
  // Finishing ends the whole auction, so every player not already sold —
  // including future-round lots that were never queued — becomes unsold and
  // eligible for a final-round recall.
  const calledUnsold = new Set(next.unsold);
  const uncalled = lots
    .filter((l) => !next.sold[l.lot] && !calledUnsold.has(l.lot))
    .map((l) => l.lot);
  markUnsold(next, [...remaining, ...uncalled]);
  next.queue = next.queue.slice(0, next.queueIndex);
  next.queueIndex = next.queue.length;
  next.current = null;
  next.lastResult = null;

  pushLog(next, {
    kind: "skip",
    text: `Auction finished early — ${uncalled.length} uncalled lot${
      uncalled.length === 1 ? "" : "s"
    } moved to the unsold pool.`,
  });

  if (wasFinal) {
    next.phase = "complete";
    next.finishedAt = simulatedNow();
    pushLog(next, { kind: "complete", text: "Final round ended early — auction complete." });
    return next;
  }

  if (hasFinalCandidates(next, lots)) {
    next.phase = "final-choice";
  } else {
    next.phase = "complete";
    next.finishedAt = simulatedNow();
    pushLog(next, { kind: "complete", text: "Auction complete — no final round needed." });
  }
  return next;
}

/** Skip the final round after the auction has already been finished. */
export function skipFinalRound(state: AuctionState): AuctionState {
  if (state.phase !== "final-choice") {
    throw new AuctionError("There is no final-round choice to skip.");
  }
  const next = structuredClone(state);
  next.phase = "complete";
  next.current = null;
  next.lastResult = null;
  next.finishedAt = simulatedNow();
  pushLog(next, { kind: "complete", text: "Final round skipped — auction complete." });
  return next;
}

/** CPU teams pick their own final-round recalls (up to 2 each). */
export function cpuFinalNominations(state: AuctionState, lots: AuctionLot[]): number[] {
  const unsoldLots = lots.filter(
    (l) => state.unsold.includes(l.lot) && !state.sold[l.lot]
  );
  const picks: number[] = [];

  for (const teamId of cpuTeamIds(state)) {
    const team = state.teams[teamId];
    const slotsLeft = MAX_SQUAD - team.squadSize;
    if (slotsLeft <= 0) continue;

    const wanted = unsoldLots
      .filter((lot) => maxAffordableBid(team, lot) >= lot.basePrice)
      .map((lot) => ({ lot, max: computeCpuMax(state, teamId, lot) }))
      .filter((x) => x.max >= x.lot.basePrice)
      .sort((a, b) => b.max - a.max || a.lot.lot - b.lot.lot)
      .slice(0, Math.min(2, slotsLeft))
      .map((x) => x.lot.lot);

    picks.push(...wanted);
  }
  return uniqueNums(picks).sort((a, b) => a - b);
}

/** Start the final round with the user's nominations plus the CPU picks. */
export function startFinalRound(
  state: AuctionState,
  lots: AuctionLot[],
  nominations: number[]
): AuctionState {
  if (state.phase !== "final-choice") {
    throw new AuctionError("The final round can only start after the auction finishes.");
  }

  const next = structuredClone(state);
  const eligible = new Set(
    lots
      .filter((l) => next.unsold.includes(l.lot) && !next.sold[l.lot])
      .map((l) => l.lot)
  );
  const userPicks = uniqueNums(nominations.filter((id) => eligible.has(id)));
  const cpuPicks = cpuFinalNominations(next, lots);
  const queue = uniqueNums([...userPicks, ...cpuPicks])
    .filter((id) => eligible.has(id))
    .sort((a, b) => a - b);

  next.finalNominations = userPicks;
  next.cpuFinalNominations = cpuPicks;

  if (queue.length === 0) {
    next.phase = "complete";
    next.finishedAt = simulatedNow();
    next.current = null;
    pushLog(next, {
      kind: "complete",
      text: "No final-round nominations — auction complete.",
    });
    return next;
  }

  next.phase = "final";
  next.queue = queue;
  next.queueIndex = 0;
  next.current = null;
  next.lastResult = null;
  pushLog(next, {
    kind: "final",
    text: `Final round — ${userPicks.length} user pick${
      userPicks.length === 1 ? "" : "s"
    } and ${cpuPicks.length} CPU nomination${cpuPicks.length === 1 ? "" : "s"}.`,
  });
  return next;
}

export function toggleStar(state: AuctionState, lotId: number): AuctionState {
  const next = structuredClone(state);
  next.starred = next.starred.includes(lotId)
    ? next.starred.filter((id) => id !== lotId)
    : [...next.starred, lotId].sort((a, b) => a - b);
  return next;
}

export interface Buy {
  lot: AuctionLot;
  sale: Sale;
}

export function salesForTeam(
  state: AuctionState,
  lots: AuctionLot[],
  teamId: TeamId
): Buy[] {
  return Object.values(state.sold)
    .filter((s) => s.team === teamId)
    .map((sale) => ({ sale, lot: findLot(lots, sale.lot) }))
    .sort((a, b) => a.lot.lot - b.lot.lot);
}

export function unsoldLots(state: AuctionState, lots: AuctionLot[]): AuctionLot[] {
  return lots
    .filter((l) => state.unsold.includes(l.lot) && !state.sold[l.lot])
    .sort((a, b) => a.lot - b.lot);
}

export function starredUnsoldLots(state: AuctionState, lots: AuctionLot[]): AuctionLot[] {
  return unsoldLots(state, lots).filter((l) => state.starred.includes(l.lot));
}

export function teamSummary(state: AuctionState, teamId: TeamId): TeamAuctionSummary {
  const t = state.teams[teamId];
  return {
    team: teamId,
    purse: t.purse,
    spent: t.initialPurse - t.purse,
    squadSize: t.squadSize,
    slotsLeft: MAX_SQUAD - t.squadSize,
    overseas: t.overseas,
    overseasLeft: MAX_OVERSEAS - t.overseas,
  };
}

export function phaseLabel(state: AuctionState): string {
  if (state.phase === "main") return "Main round";
  if (state.phase === "accelerated-choice") return "Main round complete";
  if (state.phase === "accelerated")
    return state.mode === "fast" ? "Accelerated · Fast" : "Accelerated · Full";
  if (state.phase === "final-choice") return "Auction complete";
  if (state.phase === "final") return "Final round";
  return "Results";
}

/** Convenience for the UI: the next callable lot number, if any. */
export function peekNextLot(state: AuctionState): number | undefined {
  if (state.phase === "complete") return undefined;
  if (state.phase === "accelerated-choice" || state.phase === "final-choice") return undefined;
  return state.queue[state.queueIndex];
}

/** Export for tests/UI that need the current phase without importing types. */
export type { AuctionState, Phase };
