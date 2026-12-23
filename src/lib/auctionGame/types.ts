import type { Role, TeamId } from "@/data/teams";

/* ====================================================================
 * IPL 2027 Auction Room — shared types and rule constants.
 *
 * All money is an INTEGER NUMBER OF LAKHS. ₹1 crore = 100. Never store
 * rupees or crore floats in the engine or in localStorage.
 * ==================================================================== */

export const AUCTION_GAME_VERSION = 2;
export const LAKHS_PER_CRORE = 100;

/** ₹130 crore for the whole squad. */
export const TOTAL_PURSE = 13_000;
export const MAX_SQUAD = 25;
export const MAX_OVERSEAS = 8;
/** From earlier auctions: minimum legal squad size. */
export const MIN_SQUAD = 18;
/** ₹30 lakh must remain for every slot needed to reach MIN_SQUAD. */
export const MIN_RESERVE_PER_NEEDED_SLOT = 30;
/** Reported, not official: overseas player pay limit. */
export const OVERSEAS_PAY_CAP = 1_800;
/** Reported, not official: accelerated round starts after lot 87. */
export const MAIN_ROUND_LAST_LOT = 87;
export const FINAL_ROUND_FIRST_LOT = 88;

export type RatingSource =
  | "career-record"
  | "ipl-only"
  | "role-baseline"
  | "manual";

export interface AuctionLot {
  lot: number;
  set: number;
  setName: string;
  setCode: string;
  name: string;
  role: Role;
  country: string;
  overseas: boolean;
  capped: boolean;
  /** Official base/reserve price, in lakhs. */
  basePrice: number;
  /** 1–100 game rating (see ratingSource). */
  rating: number;
  /** Existing Player.id when the name matched src/data/players.ts. */
  playerId?: string;
  ratingSource: RatingSource;
}

export interface AuctionData {
  meta: {
    title: string;
    source: string;
    officialListDate: string;
    auctionDate: string;
    totalLots: number;
    totalSets: number;
    moneyUnit: string;
    ratingScale: string;
    ratingMethod: string;
    ratingModelVersion: string;
    ratingCounts: Record<RatingSource, number>;
    lotOrder: string;
    ratingOverrideNote: string;
  };
  lots: AuctionLot[];
}

export type Phase =
  | "main"
  /** main round finished; waiting for the user to choose Fast/Full */
  | "accelerated-choice"
  | "accelerated"
  /** auction finished; waiting for final-round nominations */
  | "final-choice"
  | "final"
  | "complete";

export type AcceleratedMode = "fast" | "full";

export interface RoleCounts {
  BAT: number;
  WK: number;
  AR: number;
  PACE: number;
  SPIN: number;
}

export interface TeamSeed {
  id: TeamId;
  /** Purse left after retentions, in lakhs. */
  purse: number;
  squadSize: number;
  overseas: number;
  roles: RoleCounts;
}

export interface TeamState extends TeamSeed {
  /** Purse at the start of the game (after retentions), in lakhs. */
  initialPurse: number;
}

export interface Bid {
  team: TeamId;
  /** Bid amount in lakhs (nominal, before the overseas pay cap). */
  amount: number;
  at: number;
}

export interface Sale {
  lot: number;
  team: TeamId;
  /** Winning nominal bid, in lakhs. */
  price: number;
  /** Amount deducted from the purse (overseas pay capped at ₹18 Cr). */
  charge: number;
}

export type LotStatus = "live" | "sold" | "unsold";

export interface CurrentLot {
  lot: number;
  basePrice: number;
  /** 0 until the first bid. */
  currentBid: number;
  leader?: TeamId;
  /** Hidden CPU maximum per team, set before the lot is called. */
  hiddenMax: Partial<Record<TeamId, number>>;
  /** Teams that have passed on this player. */
  out: TeamId[];
  bidHistory: Bid[];
  status: LotStatus;
}

export interface LotResult {
  lot: number;
  kind: "sold" | "unsold";
  team?: TeamId;
  price?: number;
}

export type AuctionEventKind =
  | "call"
  | "bid"
  | "pass"
  | "sold"
  | "unsold"
  | "skip"
  | "mode"
  | "final"
  | "complete";

export interface AuctionEvent {
  kind: AuctionEventKind;
  at: number;
  text: string;
  lot?: number;
  team?: TeamId;
  amount?: number;
}

export interface AuctionState {
  version: typeof AUCTION_GAME_VERSION;
  seed: number;
  userTeam: TeamId;
  phase: Phase;
  mode: AcceleratedMode | null;
  /** Lot numbers still to be called, in order. */
  queue: number[];
  /** Index of the next lot in `queue`. */
  queueIndex: number;
  current: CurrentLot | null;
  teams: Record<TeamId, TeamState>;
  sold: Record<number, Sale>;
  /** Lots called/skipped that did not sell. */
  unsold: number[];
  /** Lots deliberately passed over (skip/jump/finish); subset of unsold. */
  skipped: number[];
  starred: number[];
  /** User's final-round nominations. */
  finalNominations: number[];
  /** CPU teams' final-round nominations (informational). */
  cpuFinalNominations: number[];
  log: AuctionEvent[];
  lastResult: LotResult | null;
  startedAt: number;
  finishedAt?: number;
}

export interface BidCheck {
  ok: boolean;
  /** The next valid bid amount (base price when there are no bids yet). */
  amount: number;
  reason?: string;
}

export interface TeamAuctionSummary {
  team: TeamId;
  purse: number;
  spent: number;
  squadSize: number;
  slotsLeft: number;
  overseas: number;
  overseasLeft: number;
}
