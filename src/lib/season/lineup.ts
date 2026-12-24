import type { Player, Role, TeamId } from "@/data/teams";
import { seasonPlayers } from "./catalog";
import { validateXI, type XIState } from "@/lib/xi";
import {
  bowlingStyleOf,
  impactRoleFitsScenario,
  impactRolePreference,
  isSpinBowlingStyle,
  playerRating,
  ratingProfileOf,
  toMatchPlayer,
} from "./ratings";
import { pitchReportFor } from "./tactics";
import {
  IMPACT_RULES,
  type ImpactPlan,
  type ImpactScenario,
  type MatchPlayer,
  type PitchReport,
  type UserLineup,
} from "./types";

/** Venue name or a full pitch report used when picking a matchday XI. */
export type PitchContext = string | PitchReport | null | undefined;

function resolvePitch(pitch?: PitchContext): PitchReport | null {
  if (!pitch) return null;
  if (typeof pitch === "string") return pitchReportFor(pitch);
  return pitch;
}

function pitchFitBonus(player: Player, pitch: PitchReport): number {
  const style = bowlingStyleOf(player);
  const spinLean = pitch.spin - 0.5;
  const paceLean = pitch.pace - 0.5;
  const batLean = pitch.battingEase - 0.62;
  let bonus = 0;
  if (player.role === "SPIN" || isSpinBowlingStyle(style)) {
    bonus += spinLean * 18;
  }
  if (player.role === "PACE" || style === "pace") {
    bonus += paceLean * 16;
  }
  if (player.role === "BAT" || player.role === "WK") {
    bonus += batLean * 10;
  }
  if (player.role === "AR") {
    if (isSpinBowlingStyle(style)) bonus += spinLean * 12;
    else if (style === "pace") bonus += paceLean * 10;
    bonus += batLean * 4;
  }
  return bonus;
}

function selectionRating(player: Player, pitch: PitchReport | null): number {
  const base = playerRating(player);
  return pitch ? base + pitchFitBonus(player, pitch) : base;
}

function byPitchRating(pitch: PitchReport | null) {
  return (a: Player, b: Player): number =>
    selectionRating(b, pitch) - selectionRating(a, pitch) ||
    a.name.localeCompare(b.name);
}
/** Active (final-squad) players for a franchise, with optional unavailable ids. */
export function activeSquad(teamId: TeamId, unavailable?: Iterable<string>): Player[] {
  const out = new Set(unavailable ?? []);
  return seasonPlayers().filter(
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
  return seasonPlayers().filter(
    (p) =>
      p.team === teamId &&
      !p.retired &&
      p.status !== "released" &&
      p.status !== "auction-list"
  );
}

const ROLE_ORDER: Role[] = ["BAT", "WK", "AR", "PACE", "SPIN"];

function byRatingDesc(a: Player, b: Player): number {
  return playerRating(b) - playerRating(a) || a.name.localeCompare(b.name);
}

interface TeamLineupPlan {
  /**
   * Designated openers in preference order. The first two available players
   * from this list are forced into the XI and bat in slots 1 and 2.
   */
  openers: string[];
  /** Preferred batting order for players who are not the two openers. */
  order: string[];
}

/**
 * Curated T20 roles for every final-squad roster. Ratings alone cannot tell a
 * specialist opener from a finisher or a wicket-keeper batter, so each
 * franchise carries its own opener pair and batting-order priorities.
 */
const TEAM_PLANS: Partial<Record<TeamId, TeamLineupPlan>> = {
  MI: {
    openers: ["Rohit Sharma", "Quinton de Kock", "Ryan Rickelton", "Will Jacks"],
    order: [
      "Rohit Sharma",
      "Quinton de Kock",
      "Suryakumar Yadav",
      "Tilak Varma",
      "Naman Dhir",
      "Sherfane Rutherford",
      "Will Jacks",
      "Shardul Thakur",
      "Mitchell Santner",
      "Arshdeep Singh",
      "Jasprit Bumrah",
      "Matheesha Pathirana",
      "Ryan Rickelton",
      "Raj Angad Bawa",
      "Corbin Bosch",
      "Ashwani Kumar",
    ],
  },
  CSK: {
    openers: ["Ruturaj Gaikwad", "Sanju Samson", "Ayush Mhatre", "Dewald Brevis"],
    order: [
      "Ruturaj Gaikwad",
      "Sanju Samson",
      "Kartik Sharma",
      "Shivam Dube",
      "Dewald Brevis",
      "Samant Jakhar",
      "Anshul Kamboj",
      "Rahul Chahar",
      "Noor Ahmad",
      "Avesh Khan",
      "Tushar Deshpande",
      "Gurjapneet Singh",
      "Ayush Mhatre",
      "Jamie Overton",
      "Jack Edwards",
      "Akeal Hosein",
      "Nitish Rana",
      "Sarfaraz Khan",
    ],
  },
  RCB: {
    openers: ["Phil Salt", "Virat Kohli", "Devdutt Padikkal", "Rajat Patidar"],
    order: [
      "Phil Salt",
      "Virat Kohli",
      "Rajat Patidar",
      "Venkatesh Iyer",
      "Jitesh Sharma",
      "Tim David",
      "Krunal Pandya",
      "Rasikh Dar",
      "Bhuvneshwar Kumar",
      "Josh Hazlewood",
      "Yash Dayal",
      "Suyash Sharma",
      "Devdutt Padikkal",
      "Shahrukh Khan",
      "Jacob Duffy",
      "Tom Curran",
      "Romario Shepherd",
    ],
  },
  KKR: {
    openers: ["Sunil Narine", "Finn Allen", "Angkrish Raghuvanshi", "Tim Seifert"],
    order: [
      "Sunil Narine",
      "Finn Allen",
      "Angkrish Raghuvanshi",
      "Cameron Green",
      "Ben Stokes",
      "Rinku Singh",
      "Ramandeep Singh",
      "Harshit Rana",
      "Varun Chakravarthy",
      "Vaibhav Arora",
      "Kartik Tyagi",
      "Prashant Solanki",
      "Nehal Wadhera",
      "Rovman Powell",
      "Manish Pandey",
      "Tim Seifert",
      "Rahul Tripathi",
    ],
  },
  DC: {
    openers: ["KL Rahul", "Prithvi Shaw", "Sahil Parakh", "Ashwin Hebbar"],
    order: [
      "KL Rahul",
      "Prithvi Shaw",
      "Tristan Stubbs",
      "Rishabh Pant",
      "Paul Walter",
      "Ashutosh Sharma",
      "Axar Patel",
      "Sonny Baker",
      "Auqib Nabi",
      "Mukesh Kumar",
      "Mahli Beardman",
      "Vipraj Nigam",
      "David Miller",
      "Sameer Rizvi",
      "Kyle Jamieson",
      "Lungi Ngidi",
      "Jaydev Unadkat",
      "Sahil Parakh",
      "Ashwin Hebbar",
    ],
  },
  PBKS: {
    openers: ["Prabhsimran Singh", "Priyansh Arya", "Vishnu Vinod", "Harnoor Singh"],
    order: [
      "Prabhsimran Singh",
      "Priyansh Arya",
      "Shreyas Iyer",
      "Marcus Stoinis",
      "Hardik Pandya",
      "Shashank Singh",
      "Cooper Connolly",
      "Akash Deep",
      "Trent Boult",
      "Ben Dwarshuis",
      "Yuzvendra Chahal",
      "Azmatullah Omarzai",
      "Vijaykumar Vyshak",
      "Yash Thakur",
      "Harpreet Brar",
      "Vishnu Vinod",
      "Harnoor Singh",
    ],
  },
  RR: {
    openers: [
      "Yashasvi Jaiswal",
      "Vaibhav Sooryavanshi",
      "Lhuan-dre Pretorius",
      "Shubham Dubey",
    ],
    order: [
      "Yashasvi Jaiswal",
      "Vaibhav Sooryavanshi",
      "Dhruv Jurel",
      "Riyan Parag",
      "Ravindra Jadeja",
      "James Coles",
      "Ravi Bishnoi",
      "Jofra Archer",
      "Mohammed Shami",
      "Nahid Rana",
      "Sandeep Sharma",
      "Nandre Burger",
      "Shubham Dubey",
      "Donovan Ferreira",
      "Manimaran Siddharth",
      "Lhuan-dre Pretorius",
    ],
  },
  SRH: {
    openers: ["Abhishek Sharma", "Ishan Kishan", "Aniket Verma", "Shai Hope"],
    order: [
      "Abhishek Sharma",
      "Ishan Kishan",
      "Aniket Verma",
      "Heinrich Klaasen",
      "Nitish Kumar Reddy",
      "Shimron Hetmyer",
      "Pat Cummins",
      "Bailapudi Yeswanth",
      "T. Natarajan",
      "Khaleel Ahmed",
      "Brydon Carse",
      "Nathan Ellis",
      "Eshan Malinga",
      "Shai Hope",
      "Rachin Ravindra",
      "Harsh Dubey",
      "Ravi Singh",
      "Abhishek Porel",
    ],
  },
  GT: {
    openers: ["Shubman Gill", "Sai Sudharsan", "Jos Buttler", "Tom Banton"],
    order: [
      "Shubman Gill",
      "Sai Sudharsan",
      "Jos Buttler",
      "Jason Holder",
      "Rahul Tewatia",
      "Washington Sundar",
      "Rashid Khan",
      "Harshal Patel",
      "Kagiso Rabada",
      "Mohammed Siraj",
      "Prasidh Krishna",
      "Anrich Nortje",
      "R Sai Kishore",
      "Glenn Phillips",
      "Kumar Kushagra",
      "Tom Banton",
    ],
  },
  LSG: {
    openers: ["Aiden Markram", "Uday Saharan", "Siddharth Joon", "Akshat Raghuwanshi"],
    order: [
      "Aiden Markram",
      "Uday Saharan",
      "Siddharth Joon",
      "Nicholas Pooran",
      "Ayush Badoni",
      "Abdul Samad",
      "Shahbaz Ahmed",
      "Kuldeep Yadav",
      "Mayank Yadav",
      "Deepak Chahar",
      "Mohsin Khan",
      "Josh Inglis",
      "Sam Curran",
      "Akshat Raghuwanshi",
      "Mukul Choudhary",
      "Spencer Johnson",
    ],
  },
};

/** Return the team's curated plan only when every player belongs to one team. */
function planFor(players: Player[]): TeamLineupPlan | undefined {
  if (players.length === 0) return undefined;
  const team = players[0]?.team;
  if (!team) return undefined;
  if (!players.every((p) => p.team === team)) return undefined;
  return TEAM_PLANS[team];
}

/** First two available designated openers (in preference order). */
function plannedOpeners(
  players: Player[],
  plan: TeamLineupPlan | undefined
): Player[] {
  if (!plan) return [];
  const picked: Player[] = [];
  for (const name of plan.openers) {
    if (picked.length >= 2) break;
    const p = players.find((x) => x.name === name);
    if (p && !picked.some((x) => x.id === p.id)) picked.push(p);
  }
  return picked;
}

interface SelectionState {
  sum: number;
  picks: Player[];
}

/**
 * Select the strongest legal XI from an available pool, respecting realistic
 * T20 composition: 1–2 wicket-keepers, at most 3 all-rounders, at least 4
 * specialist bowlers, at least 5 bowling and 5 batting options, and no more
 * than 4 overseas players. Available designated openers are forced into the
 * XI. Enumerates role-count templates and solves each with a tiny dynamic
 * program over the overseas cap.
 */
export function selectBestXI(pool: Player[], pitch?: PitchContext): Player[] {
  const players = pool.filter((p) => !p.retired);
  if (players.length === 0) return [];

  const plan = planFor(players);
  const forced = plannedOpeners(players, plan);
  const report = resolvePitch(pitch);

  if (players.length <= 11) return autoBattingOrder(players);

  const best =
    solveBestXI(players, forced, true, report) ??
    solveBestXI(players, forced, false, report);
  if (best && best.length === 11 && validateXI(best).valid) {
    return autoBattingOrder(best);
  }

  // Extremely defensive fallback for tiny / unusual pools.
  const sorted = [...players].sort(byRatingDesc);
  const fallback: Player[] = [];
  for (const p of sorted) {
    if (fallback.length >= 11) break;
    if (p.overseas && fallback.filter((x) => x.overseas).length >= 4) continue;
    fallback.push(p);
  }
  return autoBattingOrder(fallback.length ? fallback : sorted.slice(0, 11));
}

function solveBestXI(
  players: Player[],
  forced: Player[],
  realistic: boolean,
  pitch: PitchReport | null = null
): Player[] | null {
  const forcedIds = new Set(forced.map((p) => p.id));
  const rest = players.filter((p) => !forcedIds.has(p.id));
  const rank = byPitchRating(pitch);

  const forcedCount: Record<Role, number> = {
    BAT: 0,
    WK: 0,
    AR: 0,
    PACE: 0,
    SPIN: 0,
  };
  let forcedOverseas = 0;
  let forcedSum = 0;
  for (const p of forced) {
    forcedCount[p.role] += 1;
    if (p.overseas) forcedOverseas += 1;
    forcedSum += selectionRating(p, pitch);
  }
  if (forcedOverseas > 4) return null;

  const rolePools: Record<Role, { indian: Player[]; overseas: Player[] }> = {
    BAT: { indian: [], overseas: [] },
    WK: { indian: [], overseas: [] },
    AR: { indian: [], overseas: [] },
    PACE: { indian: [], overseas: [] },
    SPIN: { indian: [], overseas: [] },
  };
  for (const p of rest) {
    const bucket = p.overseas
      ? rolePools[p.role].overseas
      : rolePools[p.role].indian;
    bucket.push(p);
  }
  const availableByRole: Record<Role, number> = {
    BAT: 0,
    WK: 0,
    AR: 0,
    PACE: 0,
    SPIN: 0,
  };
  for (const role of ROLE_ORDER) {
    rolePools[role].indian.sort(rank);
    rolePools[role].overseas.sort(rank);
    availableByRole[role] =
      rolePools[role].indian.length + rolePools[role].overseas.length;
  }

  /** Best `quota` non-forced players of a role using exactly `ov` overseas. */
  function rolePick(
    role: Role,
    quota: number,
    ov: number
  ): { sum: number; picks: Player[] } | null {
    const rp = rolePools[role];
    const indianNeed = quota - ov;
    if (indianNeed < 0 || ov < 0) return null;
    if (indianNeed > rp.indian.length || ov > rp.overseas.length) return null;
    const picks = [
      ...rp.indian.slice(0, indianNeed),
      ...rp.overseas.slice(0, ov),
    ];
    return {
      sum: picks.reduce((n, p) => n + selectionRating(p, pitch), 0),
      picks,
    };
  }

  const results: Array<
    SelectionState & { battingOptions: number; batters: number }
  > = [];
  const counts: Record<Role, number> = {
    BAT: 0,
    WK: 1,
    AR: 0,
    PACE: 0,
    SPIN: 0,
  };

  function evaluateTemplate(): void {
    // DP over overseas players used (0..4) for this role-count template.
    let dp: Array<SelectionState | null> = [null, null, null, null, null];
    dp[forcedOverseas] = {
      sum: forcedSum,
      picks: [...forced],
    };
    for (const role of ROLE_ORDER) {
      const quota = counts[role] - forcedCount[role];
      const next: Array<SelectionState | null> = [null, null, null, null, null];
      for (let used = 0; used <= 4; used++) {
        const state = dp[used];
        if (!state) continue;
        for (let ov = 0; ov <= Math.min(quota, 4 - used); ov++) {
          const pick = rolePick(role, quota, ov);
          if (!pick) continue;
          const idx = used + ov;
          const cand: SelectionState = {
            sum: state.sum + pick.sum,
            picks: [...state.picks, ...pick.picks],
          };
          const existing = next[idx];
          if (!existing || cand.sum > existing.sum) {
            next[idx] = cand;
          }
        }
      }
      dp = next;
    }
    const battingOptions = counts.BAT + counts.WK + counts.AR;
    for (const state of dp) {
      if (state) {
        results.push({
          ...state,
          battingOptions,
          batters: counts.BAT,
        });
      }
    }
  }

  function searchTemplates(idx: number, remaining: number): void {
    const role = ROLE_ORDER[idx];
    if (idx === ROLE_ORDER.length - 1) {
      const c = remaining;
      counts[role] = c;
      const minC = forcedCount[role];
      const maxC = forcedCount[role] + availableByRole[role];
      if (c < minC || c > maxC) return;
      if (counts.WK < 1) return;
      if (realistic) {
        if (counts.WK > 2) return;
        if (counts.AR > 3) return;
        if (counts.PACE + counts.SPIN < 4) return;
        const paceAvailable = forcedCount.PACE + availableByRole.PACE;
        const spinAvailable = forcedCount.SPIN + availableByRole.SPIN;
        if (paceAvailable >= 2 && counts.PACE < 2) return;
        if (spinAvailable >= 1 && counts.SPIN < 1) return;
        const batAvailable =
          forcedCount.BAT +
          forcedCount.WK +
          forcedCount.AR +
          availableByRole.BAT +
          availableByRole.WK +
          availableByRole.AR;
        if (batAvailable >= 6 && counts.BAT + counts.WK + counts.AR < 6) return;
      }
      const bowlOpts = counts.PACE + counts.SPIN + counts.AR;
      const batOpts = counts.BAT + counts.WK + counts.AR;
      if (bowlOpts < 5 || batOpts < 5) return;
      evaluateTemplate();
      return;
    }

    const minC = forcedCount[role];
    const maxC = Math.min(remaining, forcedCount[role] + availableByRole[role]);
    for (let c = minC; c <= maxC; c++) {
      counts[role] = c;
      searchTemplates(idx + 1, remaining - c);
    }
  }

  searchTemplates(0, 11);

  if (results.length === 0) return null;
  const templateScore = (cand: SelectionState & { battingOptions: number; batters: number }) => {
    const roleCount = (role: Role) => cand.picks.filter((p) => p.role === role).length;
    const wk = roleCount("WK");
    const bat = roleCount("BAT");
    const ar = roleCount("AR");
    const pace = roleCount("PACE");
    const spin = roleCount("SPIN");
    let bonus = 0;
    if (wk === 1) bonus += 10;
    if (bat >= 3) bonus += 6;
    if (pace >= 2) bonus += 8;
    if (spin >= 1) bonus += 6;
    if (ar >= 1 && ar <= 3) bonus += 4;
    if (cand.battingOptions >= 6) bonus += 6;
    if (pitch) {
      if (pitch.spin >= 0.6) {
        if (spin >= 2) bonus += 8;
        if (spin >= 3) bonus += 5;
      }
      if (pitch.pace >= 0.58) {
        if (pace >= 3) bonus += 8;
        if (pace >= 4) bonus += 4;
      }
      if (pitch.battingEase >= 0.7 && cand.battingOptions >= 7) bonus += 4;
      if (pitch.battingEase <= 0.52 && pace + spin >= 5) bonus += 4;
    }
    return cand.sum + bonus;
  };
  let best = results[0];
  for (const cand of results) {
    const candScore = templateScore(cand);
    const bestScore = templateScore(best);
    const better =
      candScore > bestScore ||
      (candScore === bestScore &&
        (cand.battingOptions > best.battingOptions ||
          (cand.battingOptions === best.battingOptions &&
            cand.batters > best.batters)));
    if (better) best = cand;
  }
  return best.picks;
}

/**
 * A realistic T20 batting order for an XI: the franchise's designated openers
 * bat 1–2, followed by its curated middle order, with a role/rating fallback
 * for any unlisted players.
 */
function battingGroup(role: Role): number {
  if (role === "BAT" || role === "WK") return 0;
  if (role === "AR") return 1;
  return 2;
}

function battingSkill(player: Player): number {
  return ratingProfileOf(player).batting;
}

export function autoBattingOrder(xi: Player[]): Player[] {
  const plan = planFor(xi);
  const remaining = [...xi];
  const ordered: Player[] = [];
  const take = (player: Player | undefined) => {
    if (!player) return;
    const idx = remaining.findIndex((p) => p.id === player.id);
    if (idx < 0) return;
    remaining.splice(idx, 1);
    ordered.push(player);
  };

  // Designated openers in slots 1 and 2 (first two available from the plan).
  if (plan) {
    for (const name of plan.openers) {
      if (ordered.length >= 2) break;
      take(remaining.find((p) => p.name === name));
    }
  }

  const planPos = (player: Player): number => {
    const idx = plan?.order.indexOf(player.name) ?? -1;
    return idx < 0 ? 999 : idx;
  };

  // Batters and keepers first, then all-rounders, then specialist bowlers.
  // Backup batters listed after the tail in the franchise plan still bat in
  // the top/middle, not at 8–11 behind the bowlers.
  remaining.sort(
    (a, b) =>
      battingGroup(a.role) - battingGroup(b.role) ||
      planPos(a) - planPos(b) ||
      battingSkill(b) - battingSkill(a) ||
      playerRating(b) - playerRating(a) ||
      a.name.localeCompare(b.name)
  );
  ordered.push(...remaining);
  return ordered;
}

export type BattingBand = "opener" | "middle" | "lowerMiddle" | "lower";

/**
 * Batting band from the franchise plan: designated openers, then the curated
 * order (3–5 middle, 6–7 lower middle, 8+ lower), with a role fallback.
 * Backup batters are listed after the bowling tail in the squad plan; they
 * still take a batting band from their role so an Impact batter is not left
 * at No. 11.
 */
export function battingBandFor(
  teamId: TeamId,
  player: { name: string; role: Role }
): BattingBand {
  const plan = TEAM_PLANS[teamId];
  if (plan?.openers.includes(player.name)) return "opener";
  const idx = plan?.order.indexOf(player.name) ?? -1;
  if (idx >= 0 && idx <= 6) {
    if (idx <= 1) return "opener";
    if (idx <= 4) return "middle";
    return "lowerMiddle";
  }
  if (player.role === "BAT" || player.role === "WK") return "middle";
  if (player.role === "AR") return "lowerMiddle";
  return "lower";
}

export function battingPlanIndex(teamId: TeamId, name: string): number {
  const idx = TEAM_PLANS[teamId]?.order.indexOf(name) ?? -1;
  return idx;
}

export function battingBandRank(band: BattingBand): number {
  switch (band) {
    case "opener":
      return 0;
    case "middle":
      return 1;
    case "lowerMiddle":
      return 2;
    case "lower":
      return 3;
  }
}

export function overseasCount(players: Array<{ overseas: boolean }>): number {
  return players.filter((p) => p.overseas).length;
}

/**
 * IPL Impact Player overseas rule: if the Playing XI already has 4 overseas
 * players, only an Indian substitute can be the Impact Player. An overseas
 * Impact Player is blocked even if the player going out is also overseas.
 * With 3 or fewer overseas in the XI, an overseas Impact Player is allowed.
 */
export function impactPlayerAllowed(
  xi: Array<{ overseas: boolean }>,
  impact: { overseas: boolean } | null | undefined
): boolean {
  if (!impact) return true;
  if (!impact.overseas) return true;
  return overseasCount(xi) < IMPACT_RULES.maxOverseasOnField;
}

export function impactSwapKeepsOverseasCap(
  xi: Array<{ id?: string; overseas: boolean }>,
  outgoing: { overseas: boolean },
  incoming: { overseas: boolean }
): boolean {
  if (!impactPlayerAllowed(xi, incoming)) return false;
  const next =
    overseasCount(xi) - (outgoing.overseas ? 1 : 0) + (incoming.overseas ? 1 : 0);
  return next <= IMPACT_RULES.maxOverseasOnField;
}

export function xiHasWicketkeeper(xi: Array<{ role: Role }>): boolean {
  return xi.some((p) => p.role === "WK");
}

/** A backup keeper cannot come on while the XI already has a wicketkeeper. */
export function impactKeepsWicketkeeper(
  xi: Array<{ id?: string; role: Role }>,
  outgoing: { id?: string; role: Role },
  incoming: { role: Role }
): boolean {
  const keepers = xi.filter((p) => p.role === "WK").length;
  const next =
    keepers - (outgoing.role === "WK" ? 1 : 0) + (incoming.role === "WK" ? 1 : 0);
  return next >= 1;
}

export function impactPlayerFitsXI(
  xi: Array<{ overseas: boolean; role: Role }>,
  impact: { overseas: boolean; role: Role } | null | undefined
): boolean {
  if (!impact) return true;
  if (!impactPlayerAllowed(xi, impact)) return false;
  if (impact.role === "WK" && xiHasWicketkeeper(xi)) return false;
  return true;
}

function benchHasWicketkeeper(pool: Player[], excludeIds: Iterable<string>): boolean {
  const excluded = new Set(excludeIds);
  return pool.some((p) => excluded.has(p.id) && p.role === "WK");
}

/** Pick the best unused bench player to nominate as Impact Player. */
export function bestImpactPlayer(
  pool: Player[],
  excludeIds: Iterable<string>,
  xiOverseas = 0
): Player | null {
  const excluded = new Set(excludeIds);
  const xiHasKeeper = benchHasWicketkeeper(pool, excluded);
  const candidates = pool.filter(
    (p) =>
      !excluded.has(p.id) &&
      (!p.overseas || xiOverseas < IMPACT_RULES.maxOverseasOnField) &&
      !(xiHasKeeper && p.role === "WK")
  );
  if (candidates.length === 0) return null;
  const impactScore = (p: Player) =>
    playerRating(p) + (p.role === "AR" ? 3 : p.role === "PACE" || p.role === "SPIN" ? 2 : 0);
  candidates.sort(
    (a, b) =>
      impactScore(b) - impactScore(a) || a.name.localeCompare(b.name)
  );
  return candidates[0];
}

/**
 * Best available bench player whose role fits an Impact Player scenario:
 *  - chase  (bowled first): a batter to strengthen the chase;
 *  - defend (batted first): a bowler to protect the total.
 */
export function bestScenarioImpactPlayer(
  pool: Player[],
  excludeIds: Iterable<string>,
  xiOverseas: number,
  scenario: ImpactScenario
): Player | null {
  const excluded = new Set(excludeIds);
  const xiHasKeeper = benchHasWicketkeeper(pool, excluded);
  const candidates = pool.filter(
    (p) =>
      !excluded.has(p.id) &&
      (!p.overseas || xiOverseas < IMPACT_RULES.maxOverseasOnField) &&
      impactRoleFitsScenario(p.role, scenario) &&
      !(xiHasKeeper && p.role === "WK")
  );
  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) =>
      impactRolePreference(b.role, scenario) -
        impactRolePreference(a.role, scenario) ||
      playerRating(b) - playerRating(a) ||
      a.name.localeCompare(b.name)
  );
  return candidates[0];
}

export interface SquadImpactPlan {
  chase: Player | null;
  defend: Player | null;
}

/**
 * Nominate a role-appropriate bench option for both toss outcomes. A specific
 * preferred bench nominee is honoured in every scenario where his role fits;
 * the other scenario falls back to the best available role match.
 */
export function buildSquadImpactPlan(
  pool: Player[],
  excludeIds: Iterable<string>,
  xiOverseas: number,
  preferredId?: string | null
): SquadImpactPlan {
  const excluded = new Set(excludeIds);
  const xiHasKeeper = benchHasWicketkeeper(pool, excluded);
  const preferred = preferredId
    ? pool.find(
        (p) =>
          p.id === preferredId &&
          !excluded.has(p.id) &&
          (!p.overseas || xiOverseas < IMPACT_RULES.maxOverseasOnField) &&
          !(xiHasKeeper && p.role === "WK")
      )
    : undefined;
  const pick = (scenario: ImpactScenario): Player | null =>
    preferred && impactRoleFitsScenario(preferred.role, scenario)
      ? preferred
      : bestScenarioImpactPlayer(pool, excludeIds, xiOverseas, scenario);
  return { chase: pick("chase"), defend: pick("defend") };
}

export function toMatchImpactPlan(plan: SquadImpactPlan): ImpactPlan {
  return {
    chase: plan.chase ? toMatchPlayer(plan.chase) : null,
    defend: plan.defend ? toMatchPlayer(plan.defend) : null,
  };
}

/** Pick five bench substitutes: both toss-role Impact options, then the best rest. */
export function defaultSubstituteIds(
  pool: Player[],
  excludeIds: Iterable<string>,
  xiOverseas: number,
  preferredId?: string | null
): string[] {
  const excluded = new Set(excludeIds);
  const picked: Player[] = [];
  const xiHasKeeper = benchHasWicketkeeper(pool, excluded);
  const take = (player: Player | null | undefined) => {
    if (!player || excluded.has(player.id)) return;
    if (picked.some((p) => p.id === player.id)) return;
    if (picked.length >= IMPACT_RULES.maxSubstitutes) return;
    if (xiHasKeeper && player.role === "WK") return;
    picked.push(player);
  };
  const preferred = preferredId
    ? pool.find((p) => p.id === preferredId)
    : undefined;
  take(
    preferred &&
      (!preferred.overseas || xiOverseas < IMPACT_RULES.maxOverseasOnField) &&
      !(xiHasKeeper && preferred.role === "WK")
      ? preferred
      : undefined
  );
  const plan = buildSquadImpactPlan(pool, excludeIds, xiOverseas, preferredId);
  take(plan.chase);
  take(plan.defend);
  const rest = pool
    .filter(
      (p) =>
        !excluded.has(p.id) &&
        !picked.some((s) => s.id === p.id) &&
        !(xiHasKeeper && p.role === "WK")
    )
    .sort(byRatingDesc);
  for (const p of rest) take(p);
  if (picked.length < IMPACT_RULES.maxSubstitutes) {
    const leftover = pool
      .filter((p) => !excluded.has(p.id) && !picked.some((s) => s.id === p.id))
      .sort(byRatingDesc);
    for (const p of leftover) take(p);
  }
  return picked.map((p) => p.id);
}

export function defaultUserLineup(
  teamId: TeamId,
  injuredIds: Iterable<string> = [],
  pitch?: PitchContext
): UserLineup {
  const pool = activeSquad(teamId, injuredIds);
  const xi = selectBestXI(pool, pitch);
  const order = autoBattingOrder(xi).map((p) => p.id);
  const xiOverseas = overseasCount(xi);
  const impact = bestImpactPlayer(pool, order, xiOverseas);
  const substituteIds = defaultSubstituteIds(pool, order, xiOverseas, impact?.id);
  return {
    order,
    impactId: impact?.id ?? substituteIds[0] ?? null,
    substituteIds,
  };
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
 *  - fills the vacated batting slots from the best available bench players
 *    (preferring designated openers when slots 1–2 are vacated),
 *  - repairs an illegal combination by falling back to the best XI,
 *  - ensures an eligible Impact Player is nominated.
 */
/** The old auto-pick order (role bucket, then rating) used before team plans. */
function legacyAutoOrder(players: Player[]): Player[] {
  const bucket = (p: Player): number => {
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
  return [...players].sort(
    (a, b) =>
      bucket(a) - bucket(b) ||
      playerRating(b) - playerRating(a) ||
      a.name.localeCompare(b.name)
  );
}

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

  // Migrate auto-picked lineups saved by an older build: their order was a
  // pure role/rating sort with no opener plan. Leave deliberate custom orders
  // untouched, but refresh anything that still matches the legacy auto-sort.
  const savedPlayers = saved.order
    .map((id) => byId.get(id))
    .filter((p): p is Player => !!p);
  const legacyIds = legacyAutoOrder(savedPlayers).map((p) => p.id);
  const looksLikeLegacyAutoOrder =
    saved.order.length === 11 &&
    savedPlayers.length === 11 &&
    new Set(saved.order).size === 11 &&
    saved.order.every((id, i) => id === legacyIds[i]);
  if (looksLikeLegacyAutoOrder) {
    const fresh = defaultUserLineup(teamId, injuredIds);
    const differs =
      fresh.order.length !== saved.order.length ||
      fresh.order.some((id, i) => id !== saved.order[i]) ||
      fresh.impactId !== saved.impactId;
    if (differs) {
      const freshPlayers = fresh.order
        .map((id) => byId.get(id))
        .filter((p): p is Player => !!p);
      return {
        lineup: fresh,
        players: freshPlayers,
        changed: true,
        notes: ["Batting order refreshed to your franchise's matchday plan."],
      };
    }
  }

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

  const bestOrdered = autoBattingOrder(selectBestXI(pool));
  const bestIds = new Set(bestOrdered.map((p) => p.id));
  const allSorted = [...pool].sort(byRatingDesc);

  const plan = planFor(pool);
  const openerRank = new Map<string, number>();
  plan?.openers.forEach((name, idx) => {
    if (!openerRank.has(name)) openerRank.set(name, idx);
  });
  const openingGroup = (p: Player): number =>
    p.role === "BAT" || p.role === "WK" ? 0 : p.role === "AR" ? 1 : 2;
  const openingSort = (a: Player, b: Player): number => {
    const oa = openerRank.get(a.name);
    const ob = openerRank.get(b.name);
    if (oa !== undefined || ob !== undefined) {
      if (oa === undefined) return 1;
      if (ob === undefined) return -1;
      if (oa !== ob) return oa - ob;
    }
    const ga = openingGroup(a);
    const gb = openingGroup(b);
    if (ga !== gb) return ga - gb;
    return byRatingDesc(a, b);
  };

  for (let i = 0; i < 11; i++) {
    if (slots[i]) continue;
    const usedNow = new Set(
      slots.filter((s): s is Player => !!s).map((s) => s.id)
    );
    const overseasUsed = slots.reduce(
      (n, s) => n + (s?.overseas ? 1 : 0),
      0
    );
    const eligible = pool.filter(
      (p) => !usedNow.has(p.id) && (!p.overseas || overseasUsed < 4)
    );
    if (eligible.length === 0) continue;
    let cand: Player | undefined;
    if (i < 2) {
      cand = [...eligible].sort(openingSort)[0];
    } else {
      const preferred = [
        ...bestOrdered.filter((p) => !usedNow.has(p.id)),
        ...allSorted.filter((p) => !bestIds.has(p.id) && !usedNow.has(p.id)),
      ];
      cand = preferred.find((p) =>
        eligible.some((e) => e.id === p.id)
      );
    }
    if (cand) {
      slots[i] = cand;
      used.add(cand.id);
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
      lineup: {
        order,
        impactId: saved.impactId,
        substituteIds: saved.substituteIds ?? [],
      },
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

  const xiIds = new Set(chosen.map((p) => p.id));
  const xiOverseas = overseasCount(chosen);
  const savedSubs = Array.isArray(saved.substituteIds) ? saved.substituteIds : [];
  const substituteIds: string[] = [];
  for (const id of savedSubs) {
    if (substituteIds.length >= IMPACT_RULES.maxSubstitutes) break;
    if (!id || xiIds.has(id) || substituteIds.includes(id)) continue;
    const savedSub = byId.get(id);
    if (!savedSub) continue;
    if (savedSub.role === "WK" && xiHasWicketkeeper(chosen)) continue;
    substituteIds.push(id);
  }
  if (saved.impactId && !xiIds.has(saved.impactId) && byId.has(saved.impactId)) {
    const savedImpact = byId.get(saved.impactId);
    if (
      savedImpact &&
      impactPlayerFitsXI(chosen, savedImpact) &&
      !substituteIds.includes(saved.impactId)
    ) {
      substituteIds.unshift(saved.impactId);
      if (substituteIds.length > IMPACT_RULES.maxSubstitutes) substituteIds.pop();
    }
  }
  if (substituteIds.length < IMPACT_RULES.maxSubstitutes) {
    const filled = defaultSubstituteIds(
      pool,
      [...xiIds, ...substituteIds],
      xiOverseas,
      saved.impactId
    );
    for (const id of filled) {
      if (substituteIds.length >= IMPACT_RULES.maxSubstitutes) break;
      if (!substituteIds.includes(id) && !xiIds.has(id)) substituteIds.push(id);
    }
  }
  if (
    substituteIds.length !== savedSubs.length ||
    substituteIds.some((id, i) => id !== savedSubs[i])
  ) {
    changed = true;
    if (savedSubs.length > 0) {
      notes.push("Substitutes refreshed for availability.");
    }
  }

  let impactId: string | null = saved.impactId;
  const impactPlayer = impactId ? byId.get(impactId) : undefined;
  const impactIllegal =
    !impactPlayer ||
    xiIds.has(impactId!) ||
    !substituteIds.includes(impactId!) ||
    !impactPlayerFitsXI(chosen, impactPlayer);
  if (impactIllegal) {
    const nextImpact =
      substituteIds
        .map((id) => byId.get(id))
        .find((p): p is Player => !!p && impactPlayerFitsXI(chosen, p)) ??
      bestImpactPlayer(pool, xiIds, xiOverseas);
    const nextId = nextImpact?.id ?? null;
    if (nextId && !substituteIds.includes(nextId)) {
      substituteIds.unshift(nextId);
      if (substituteIds.length > IMPACT_RULES.maxSubstitutes) substituteIds.pop();
    }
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
    lineup: { order, impactId, substituteIds },
    players: chosen,
    changed,
    notes,
  };
}

export function toMatchPlayers(players: Player[]): MatchPlayer[] {
  return players.map(toMatchPlayer);
}

/** Deterministic CPU XI (batting order) from its available squad. */
export function pickCpuXI(
  teamId: TeamId,
  injuredIds: Iterable<string> = [],
  pitch?: PitchContext
): MatchPlayer[] {
  const pool = activeSquad(teamId, injuredIds);
  const xi = autoBattingOrder(selectBestXI(pool, pitch));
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
