import type { Player, Role, TeamId } from "@/data/teams";
import { PLAYERS } from "@/data/players";
import { validateXI, type XIState } from "@/lib/xi";
import { playerRating, toMatchPlayer } from "./ratings";
import type { MatchPlayer, UserLineup } from "./types";

/** Active (final-squad) players for a franchise, with optional unavailable ids. */
export function activeSquad(teamId: TeamId, unavailable?: Iterable<string>): Player[] {
  const out = new Set(unavailable ?? []);
  return PLAYERS.filter(
    (p) =>
      p.team === teamId &&
      !p.retired &&
      p.status !== "released" &&
      p.status !== "auction-list" &&
      p.status !== "injured" &&
      !out.has(p.id)
  );
}

/** Every contracted player, including currently injured ones (for squad lists). */
export function fullSquad(teamId: TeamId): Player[] {
  return PLAYERS.filter(
    (p) =>
      p.team === teamId &&
      !p.retired &&
      p.status !== "released" &&
      p.status !== "auction-list"
  );
}

const ROLE_ORDER: Role[] = ["BAT", "WK", "AR", "PACE", "SPIN"];

function byRatingDesc(a: Player, b: Player): number {
  return (
    playerRating(b) - playerRating(a) ||
    b.price - a.price ||
    a.name.localeCompare(b.name)
  );
}

/**
 * Select the strongest legal XI from an available pool.
 *
 * Enumerates every role-count template that satisfies the official XI rules
 * (1+ keeper, 5+ bowling options, 5+ batting options) and solves the best
 * selection under the 4-overseas cap with a tiny dynamic program. Deterministic
 * and optimal for the game's price-derived ratings.
 */
export function selectBestXI(pool: Player[]): Player[] {
  const players = pool.filter((p) => !p.retired);
  if (players.length <= 11) return [...players].sort(byRatingDesc);

  const rolePools: Record<Role, { indian: Player[]; overseas: Player[] }> = {
    BAT: { indian: [], overseas: [] },
    WK: { indian: [], overseas: [] },
    AR: { indian: [], overseas: [] },
    PACE: { indian: [], overseas: [] },
    SPIN: { indian: [], overseas: [] },
  };
  for (const p of players) {
    const bucket = p.overseas ? rolePools[p.role].overseas : rolePools[p.role].indian;
    bucket.push(p);
  }
  const roleOf = new Map<string, Role>();
  for (const role of ROLE_ORDER) {
    rolePools[role].indian.sort(byRatingDesc);
    rolePools[role].overseas.sort(byRatingDesc);
    for (const p of [...rolePools[role].indian, ...rolePools[role].overseas]) {
      roleOf.set(p.id, role);
    }
  }

  /** Get the best `quota` players from a role using exactly `ov` overseas players. */
  function rolePick(role: Role, quota: number, ov: number): { sum: number; picks: Player[] } | null {
    const rp = rolePools[role];
    const indianNeed = quota - ov;
    if (indianNeed < 0 || ov < 0) return null;
    if (indianNeed > rp.indian.length || ov > rp.overseas.length) return null;
    const picks = [...rp.indian.slice(0, indianNeed), ...rp.overseas.slice(0, ov)];
    return { sum: picks.reduce((n, p) => n + playerRating(p), 0), picks };
  }

  let best: { sum: number; picks: Player[]; tie: number } | null = null;

  const counts: Record<Role, number> = { BAT: 0, WK: 1, AR: 0, PACE: 0, SPIN: 0 };

  function searchTemplates(idx: number, remaining: number): void {
    const role = ROLE_ORDER[idx];
    if (idx === ROLE_ORDER.length - 1) {
      const c = remaining;
      if (role === "WK" && c < 1) return;
      const maxAvail = rolePools[role].indian.length + rolePools[role].overseas.length;
      if (c > maxAvail) return;
      counts[role] = c;
      const bowlOpts = counts.PACE + counts.SPIN + counts.AR;
      const batOpts = counts.BAT + counts.WK + counts.AR;
      if (bowlOpts < 5 || batOpts < 5 || counts.WK < 1) return;
      evaluateTemplate();
      return;
    }

    const maxAvail = rolePools[role].indian.length + rolePools[role].overseas.length;
    const minC = role === "WK" ? 1 : 0;
    const maxC = Math.min(remaining, maxAvail);
    for (let c = minC; c <= maxC; c++) {
      counts[role] = c;
      searchTemplates(idx + 1, remaining - c);
    }
  }

  function evaluateTemplate(): void {
    // DP: overseas used (0..4) -> { sum, picks }
    let dp: Array<{ sum: number; picks: Player[] } | null> = [
      { sum: 0, picks: [] },
      null,
      null,
      null,
      null,
    ];
    for (const role of ROLE_ORDER) {
      const quota = counts[role];
      const next: Array<{ sum: number; picks: Player[] } | null> = [null, null, null, null, null];
      for (let used = 0; used <= 4; used++) {
        const state = dp[used];
        if (!state) continue;
        for (let ov = 0; ov <= Math.min(quota, 4 - used); ov++) {
          const pick = rolePick(role, quota, ov);
          if (!pick) continue;
          const idx = used + ov;
          const cand = { sum: state.sum + pick.sum, picks: [...state.picks, ...pick.picks] };
          if (!next[idx] || cand.sum > next[idx]!.sum) next[idx] = cand;
        }
      }
      dp = next;
    }
    const finals = dp.filter((x): x is { sum: number; picks: Player[] } => !!x);
    if (finals.length === 0) return;
    let bestForTemplate = finals[0];
    for (const f of finals) {
      if (
        f.sum > bestForTemplate.sum ||
        (f.sum === bestForTemplate.sum &&
          f.picks.reduce((n, p) => n + p.price, 0) >
            bestForTemplate.picks.reduce((n, p) => n + p.price, 0))
      ) {
        bestForTemplate = f;
      }
    }
    const tie = bestForTemplate.picks.reduce((n, p) => n + p.price, 0);
    if (
      !best ||
      bestForTemplate.sum > best.sum ||
      (bestForTemplate.sum === best.sum && tie > best.tie)
    ) {
      best = { sum: bestForTemplate.sum, picks: [...bestForTemplate.picks], tie };
    }
  }

  searchTemplates(0, 11);

  if (best && validateXI((best as { picks: Player[] }).picks).valid) {
    return (best as { picks: Player[] }).picks;
  }

  // Extremely defensive fallback for tiny / unusual pools.
  const sorted = [...players].sort(byRatingDesc);
  const fallback: Player[] = [];
  for (const p of sorted) {
    if (fallback.length >= 11) break;
    if (p.overseas && fallback.filter((x) => x.overseas).length >= 4) continue;
    fallback.push(p);
  }
  return fallback.length ? fallback : sorted.slice(0, 11);
}

/** A sensible T20 batting order for an XI: top-order batters/keepers first. */
export function autoBattingOrder(xi: Player[]): Player[] {
  const rank = (p: Player): number => {
    switch (p.role) {
      case "BAT":
        return 0;
      case "WK":
        return 1;
      case "AR":
        return 2;
      case "PACE":
        return 3;
      case "SPIN":
        return 4;
    }
  };
  return [...xi].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      playerRating(b) - playerRating(a) ||
      b.price - a.price ||
      a.name.localeCompare(b.name)
  );
}

/** Pick the best unused bench player to nominate as Impact Player. */
export function bestImpactPlayer(pool: Player[], excludeIds: Iterable<string>): Player | null {
  const excluded = new Set(excludeIds);
  const candidates = pool.filter((p) => !excluded.has(p.id));
  if (candidates.length === 0) return null;
  const impactScore = (p: Player) =>
    playerRating(p) + (p.role === "AR" ? 3 : p.role === "PACE" || p.role === "SPIN" ? 2 : 0);
  candidates.sort(
    (a, b) =>
      impactScore(b) - impactScore(a) ||
      b.price - a.price ||
      a.name.localeCompare(b.name)
  );
  return candidates[0];
}

export function defaultUserLineup(teamId: TeamId, injuredIds: Iterable<string> = []): UserLineup {
  const pool = activeSquad(teamId, injuredIds);
  const xi = selectBestXI(pool);
  const order = autoBattingOrder(xi).map((p) => p.id);
  const impact = bestImpactPlayer(pool, order);
  return { order, impactId: impact?.id ?? null };
}

export function validateLineup(
  players: Player[]
): XIState & { impactOk: boolean; totalPlayers: number } {
  const base = validateXI(players);
  return {
    ...base,
    totalPlayers: players.length,
    impactOk: players.length === 11,
  };
}

export interface ResolvedUserLineup {
  lineup: UserLineup;
  players: Player[];
  changed: boolean;
  notes: string[];
}

/**
 * Turn a saved user lineup into a legal XI for matchday:
 *  - drops injured / departed players,
 *  - fills the vacated batting slots from the best available bench players,
 *  - repairs an illegal combination by falling back to the best XI,
 *  - ensures an eligible Impact Player is nominated.
 */
export function resolveUserLineup(
  teamId: TeamId,
  saved: UserLineup,
  injuredIds: Iterable<string> = []
): ResolvedUserLineup {
  const injuredSet = new Set(injuredIds);
  const pool = activeSquad(teamId, injuredSet);
  const byId = new Map(pool.map((p) => [p.id, p]));
  const notes: string[] = [];
  const removed: string[] = [];
  let changed = false;

  const slots: (Player | null)[] = Array.from({ length: 11 }, () => null);
  const used = new Set<string>();
  for (let i = 0; i < 11; i++) {
    const id = saved.order[i];
    if (!id) {
      changed = true;
      continue;
    }
    const p = byId.get(id);
    if (!p) {
      changed = true;
      removed.push(id);
      continue;
    }
    if (used.has(id)) {
      changed = true;
      continue;
    }
    slots[i] = p;
    used.add(id);
  }

  const best = selectBestXI(pool);
  const bestIds = new Set(best.map((p) => p.id));
  const allSorted = [...pool].sort(byRatingDesc);
  // Prefer players from the optimal XI, then the rest of the available pool.
  const fillPool = [
    ...best.filter((p) => !used.has(p.id)),
    ...allSorted.filter((p) => !bestIds.has(p.id) && !used.has(p.id)),
  ];

  for (let i = 0; i < 11; i++) {
    if (slots[i]) continue;
    while (fillPool.length > 0) {
      const cand = fillPool.shift()!;
      if (used.has(cand.id)) continue;
      if (cand.overseas && slots.filter((s) => s?.overseas).length >= 4) continue;
      slots[i] = cand;
      used.add(cand.id);
      break;
    }
  }

  let chosen = slots.filter((p): p is Player => !!p);
  let valid = chosen.length === 11 && validateXI(chosen).valid;

  if (!valid) {
    chosen = autoBattingOrder(selectBestXI(pool));
    valid = chosen.length === 11 && validateXI(chosen).valid;
    if (valid) {
      notes.push("Lineup didn't meet XI rules — best available XI selected.");
      changed = true;
    }
  }

  if (chosen.length < 11) {
    // Pool itself is too small (should never happen with 24-man squads).
    notes.push("Not enough available players to fill a legal XI.");
    const order = chosen.map((p) => p.id);
    return {
      lineup: { order, impactId: saved.impactId },
      players: chosen,
      changed: true,
      notes,
    };
  }

  const order = chosen.map((p) => p.id);
  if (order.some((id, i) => saved.order[i] !== id) || order.length !== saved.order.length) {
    changed = true;
  }
  if (changed) {
    const replacedCount = removed.length;
    if (replacedCount > 0) {
      notes.push(
        `${replacedCount} unavailable player${replacedCount > 1 ? "s were" : " was"} replaced in the XI.`
      );
    }
    if (notes.length === 0) notes.push("Batting order and XI refreshed for matchday.");
  }

  let impactId: string | null = saved.impactId;
  const impactPlayer = impactId ? byId.get(impactId) : undefined;
  if (!impactPlayer || used.has(impactId!)) {
    const nextImpact = bestImpactPlayer(pool, used);
    const nextId = nextImpact?.id ?? null;
    if (nextId !== impactId) {
      changed = true;
      impactId = nextId;
      notes.push(
        nextImpact
          ? `Impact Player updated to ${nextImpact.name}.`
          : "No available Impact Player on the bench."
      );
    }
  }

  return {
    lineup: { order, impactId },
    players: chosen,
    changed,
    notes,
  };
}

export function toMatchPlayers(players: Player[]): MatchPlayer[] {
  return players.map(toMatchPlayer);
}

/** Deterministic CPU XI (batting order) from its available squad. */
export function pickCpuXI(teamId: TeamId, injuredIds: Iterable<string> = []): MatchPlayer[] {
  const pool = activeSquad(teamId, injuredIds);
  const xi = autoBattingOrder(selectBestXI(pool));
  return toMatchPlayers(xi);
}

/** Resolve a saved user lineup directly into MatchPlayer objects (batting order). */
export function resolveUserMatchPlayers(
  teamId: TeamId,
  saved: UserLineup,
  injuredIds: Iterable<string> = []
): { lineup: UserLineup; players: MatchPlayer[]; changed: boolean; notes: string[] } {
  const resolved = resolveUserLineup(teamId, saved, injuredIds);
  return {
    lineup: resolved.lineup,
    players: toMatchPlayers(resolved.players),
    changed: resolved.changed,
    notes: resolved.notes,
  };
}
