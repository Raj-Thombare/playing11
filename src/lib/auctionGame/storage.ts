import { AUCTION_GAME_VERSION, type AuctionState } from "./types";

/** One in-progress auction game per browser. The existing manual auction board
 *  uses `iplxi:auction:v1`; this key is deliberately separate. */
export const AUCTION_GAME_KEY = "iplxi:auctiongame:v1";

function isAuctionState(value: unknown): value is AuctionState {
  if (!value || typeof value !== "object") return false;
  const s = value as Partial<AuctionState>;
  return (
    s.version === AUCTION_GAME_VERSION &&
    typeof s.userTeam === "string" &&
    typeof s.phase === "string" &&
    typeof s.seed === "number" &&
    Array.isArray(s.queue) &&
    typeof s.queueIndex === "number" &&
    !!s.teams &&
    typeof s.teams === "object"
  );
}

export function readGame(): AuctionState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUCTION_GAME_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isAuctionState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeGame(state: AuctionState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUCTION_GAME_KEY, JSON.stringify(state));
  } catch {
    /* private mode / storage full — the current session still works */
  }
}

export function clearGame(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUCTION_GAME_KEY);
  } catch {
    /* ignore */
  }
}

/** Short human summary used by the team-select resume banner. */
export function gameProgress(state: AuctionState): string {
  const sold = Object.keys(state.sold).length;
  const round =
    state.phase === "main"
      ? "Main round"
      : state.phase === "accelerated"
        ? "Accelerated round"
        : state.phase === "final"
          ? "Final round"
          : state.phase === "complete"
            ? "Complete"
            : "Awaiting next round";
  return `${round} · ${sold} player${sold === 1 ? "" : "s"} sold · auto-saved`;
}
