import assert from "node:assert/strict";
import test from "node:test";
import { PLAYERS } from "@/data/players";
import { TEAMS, type TeamId } from "@/data/teams";
import ratingsJson from "@/data/playerRatings.json";
import type { PlayerRatingsFile } from "@/lib/ratings/types";
import { validateXI } from "@/lib/xi";
import { hydrateSeasonCatalog } from "./catalog";
import {
  activeSquad,
  autoBattingOrder,
  battingBandFor,
  bestImpactPlayer,
  buildSquadImpactPlan,
  defaultUserLineup,
  impactPlayerAllowed,
  impactPlayerFitsXI,
  impactSwapKeepsOverseasCap,
  overseasCount,
  pickCpuXI,
  resolveUserLineup,
  selectBestXI,
  toMatchImpactPlan,
} from "./lineup";
import { generateLeagueFixtures } from "./schedule";
import {
  bowlingStyleOf,
  impactRoleFitsScenario,
  isBowlerRole,
  isSpinBowlingStyle,
  isWristSpinStyle,
  playerRating,
  replacementRoleFitsScenario,
  splitBowlerChoices,
  toMatchPlayer,
} from "./ratings";
import {
  activateImpact,
  autoSelectBatter,
  availableBatters,
  bowlNextBall,
  bowlNextBallAuto,
  bowlerPickerPlayers,
  callToss,
  canActivateImpact,
  canQueueImpact,
  chooseTossDecision,
  createMatch,
  defaultImpactReplaceId,
  eligibleBowlers,
  impactSwapForTeam,
  fastForwardInnings,
  fastSimMatch,
  impactIncomingCandidates,
  impactScenarioForTeam,
  impactSwapCandidates,
  impactWindow,
  requestImpact,
  selectBowler,
  selectNextBatter,
  selectOpeners,
  setApproach,
  setAutoBowler,
  setBowlingPlan,
  setField,
  callTimeout,
  cycleMatchFieldPost,
  moveMatchFielder,
  resetMatchField,
  simulateSuperOver,
  startMatch,
  startSecondInnings,
  superOverBattingOptions,
  superOverBowlerOptions,
} from "./engine";
import {
  battingHandOf,
  defaultFieldPlacements,
  defaultFieldPosts,
  fieldZonePoint,
  isOutsideCircle,
  matchupNote,
  maxDeepFielders,
  pitchReportFor,
  powerplayBalls,
  validateFieldMap,
  makeFieldMap,
} from "./tactics";
import { hashSeed } from "./rng";
import {
  acknowledgeUserResult,
  archivedUserMatch,
  computeTable,
  createSeason,
  fastForwardActiveInnings,
  fastSimActiveMatch,
  getPlayoffFixture,
  leadersFor,
  leagueFixtures,
  nextUserFixture,
  playoffFixtures,
  qualificationOutlook,
  seasonAwards,
  seasonRecap,
  setUserLineup,
  startNextMatch,
  teamInjuries,
  userFixtures,
} from "./season";
import {
  SEASON_KEY,
  clearSeason,
  readSeason,
  writeSeason,
} from "./storage";
import {
  venueBrief,
  venueStatsFor,
  venueTendency,
  winModeFor,
  winModeLabel,
} from "./venues";
import {
  BATTER_PICK_SECONDS,
  IMPACT_RULES,
  LEAGUE_MATCHES,
  LEAGUE_ROUNDS,
  type ImpactScenario,
  type MatchPlayer,
  type MatchState,
  type SeasonState,
} from "./types";

hydrateSeasonCatalog({
  teams: TEAMS,
  players: PLAYERS,
  ratings: (ratingsJson as PlayerRatingsFile).players,
});

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const TEAM_IDS = TEAMS.map((t) => t.id);

/* ------------------------------------------------------------------ */
/* schedule                                                            */
/* ------------------------------------------------------------------ */

test("schedule: 70 matches, 14 rounds of 5, every team plays 14", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const fixtures = generateLeagueFixtures(seed, "MI");
    assert.equal(fixtures.length, LEAGUE_MATCHES);
    assert.equal(new Set(fixtures.map((f) => f.id)).size, 70);
    assert.equal(new Set(fixtures.map((f) => f.matchNo)).size, 70);
    assert.deepEqual(
      [...new Set(fixtures.map((f) => f.matchNo))].sort((a, b) => a - b),
      Array.from({ length: 70 }, (_, i) => i + 1)
    );

    const byRound = new Map<number, number>();
    const played = new Map<string, number>();
    const home = new Map<string, number>();
    const pairs = new Map<string, { home: string; away: string }[]>();
    for (const f of fixtures) {
      byRound.set(f.round, (byRound.get(f.round) ?? 0) + 1);
      played.set(f.homeTeam, (played.get(f.homeTeam) ?? 0) + 1);
      played.set(f.awayTeam, (played.get(f.awayTeam) ?? 0) + 1);
      home.set(f.homeTeam, (home.get(f.homeTeam) ?? 0) + 1);
      assert.notEqual(f.homeTeam, f.awayTeam);
      assert.equal(f.stage, "league");
      assert.equal(f.userMatchNo, f.homeTeam === "MI" || f.awayTeam === "MI" ? f.round : undefined);
      const key = [f.homeTeam, f.awayTeam].sort().join("-");
      pairs.set(key, [...(pairs.get(key) ?? []), { home: f.homeTeam, away: f.awayTeam }]);
    }
    assert.equal(byRound.size, LEAGUE_ROUNDS);
    for (let r = 1; r <= LEAGUE_ROUNDS; r++) assert.equal(byRound.get(r), 5);
    for (const id of TEAM_IDS) {
      assert.equal(played.get(id), 14, `${id} should play 14 league games`);
      const h = home.get(id) ?? 0;
      assert.ok(h >= 6 && h <= 8, `${id} home games ${h} should be balanced`);
    }
    // Each pair meets once or twice; double meetings split home & away.
    let doubleCount = 0;
    for (const games of pairs.values()) {
      assert.ok(games.length === 1 || games.length === 2);
      if (games.length === 2) {
        doubleCount += 1;
        assert.notEqual(games[0].home, games[1].home);
      }
    }
    assert.equal(doubleCount, 25); // 5 double rounds × 5 games
    // Round 1 user fixture is tagged as user match 1.
    const userLeague = fixtures.filter((f) => f.homeTeam === "MI" || f.awayTeam === "MI");
    assert.equal(userLeague.length, 14);
    // Deterministic per seed.
    assert.deepEqual(
      generateLeagueFixtures(seed, "MI").map((f) => `${f.homeTeam}v${f.awayTeam}`),
      fixtures.map((f) => `${f.homeTeam}v${f.awayTeam}`)
    );
  }
});

test("schedule: different seeds produce different fixture lists", () => {
  const a = generateLeagueFixtures(11).map((f) => `${f.homeTeam}-${f.awayTeam}`).join(",");
  const b = generateLeagueFixtures(29).map((f) => `${f.homeTeam}-${f.awayTeam}`).join(",");
  assert.notEqual(a, b);
});

/* ------------------------------------------------------------------ */
/* squads & lineups                                                    */
/* ------------------------------------------------------------------ */

test("lineups: every franchise fields a legal XI and default lineup", () => {
  for (const id of TEAM_IDS) {
    const squad = activeSquad(id);
    assert.ok(squad.length >= 20, `${id} active squad too small (${squad.length})`);
    const xi = selectBestXI(squad);
    assert.equal(xi.length, 11);
    const check = validateXI(xi);
    assert.ok(check.valid, `${id} best XI invalid: ${JSON.stringify(check.count)}`);
    assert.ok(check.overseas <= 4);
    assert.ok(xi.some((p) => p.role === "WK"));

    const lineup = defaultUserLineup(id);
    assert.equal(new Set(lineup.order).size, 11);
    assert.ok(lineup.impactId);
    assert.ok(!lineup.order.includes(lineup.impactId!));
    assert.equal(lineup.substituteIds?.length, 5);
    assert.ok(lineup.substituteIds?.includes(lineup.impactId!));
    for (const subId of lineup.substituteIds ?? []) {
      assert.ok(!lineup.order.includes(subId));
    }
    const xiPlayers = lineup.order
      .map((pid) => squad.find((p) => p.id === pid))
      .filter((p): p is NonNullable<typeof p> => !!p);
    const impact = squad.find((p) => p.id === lineup.impactId);
    assert.ok(impact);
    assert.ok(
      impactPlayerAllowed(xiPlayers, impact),
      `${id} nominated an overseas Impact Player with 4 overseas in the XI`
    );
    const resolved = resolveUserLineup(id, lineup, []);
    assert.equal(resolved.changed, false);
    assert.equal(resolved.players.length, 11);
    assert.ok(resolved.notes.length === 0);

    const cpu = pickCpuXI(id);
    assert.equal(cpu.length, 11);
    assert.ok(cpu.some((p) => p.role === "WK"));
    assert.ok(cpu.filter((p) => p.overseas).length <= 4);
  }
});

test("lineups: auto-pick and CPU XIs follow the pitch", () => {
  const spinVenue = "M. A. Chidambaram Stadium";
  const paceVenue = "Wankhede Stadium";
  const spinWeight = (xi: MatchPlayer[]) =>
    xi.reduce((n, p) => {
      const style = bowlingStyleOf(p);
      if (p.role === "SPIN") return n + 2;
      if (isSpinBowlingStyle(style)) return n + 1;
      return n;
    }, 0);

  for (const id of TEAM_IDS) {
    for (const venue of [spinVenue, paceVenue, "M. Chinnaswamy Stadium"]) {
      const cpu = pickCpuXI(id, [], venue);
      assert.equal(cpu.length, 11, `${id} CPU XI at ${venue}`);
      assert.ok(cpu.some((p) => p.role === "WK"));
      assert.ok(cpu.filter((p) => p.overseas).length <= 4);
      const lineup = defaultUserLineup(id, [], venue);
      assert.equal(new Set(lineup.order).size, 11);
    }
  }

  const cskSpin = pickCpuXI("CSK", [], spinVenue);
  const cskPace = pickCpuXI("CSK", [], paceVenue);
  assert.ok(
    spinWeight(cskSpin) >= spinWeight(cskPace),
    "CSK should carry at least as much spin at Chepauk as at Wankhede"
  );

  const changed = TEAM_IDS.some((id) => {
    const a = pickCpuXI(id, [], spinVenue)
      .map((p) => p.id)
      .sort()
      .join(",");
    const b = pickCpuXI(id, [], paceVenue)
      .map((p) => p.id)
      .sort()
      .join(",");
    return a !== b;
  });
  assert.ok(changed, "a spin pitch and a pace pitch should not pick the same XI for every franchise");
});

test("lineups: injuries are removed and replaced with legal picks", () => {
  const lineup = defaultUserLineup("RCB");
  const topTwo = lineup.order.slice(0, 2);
  const resolved = resolveUserLineup("RCB", lineup, topTwo);
  assert.equal(resolved.changed, true);
  assert.equal(resolved.players.length, 11);
  assert.ok(resolved.notes.length > 0);
  for (const id of topTwo) {
    assert.ok(!resolved.lineup.order.includes(id), "injured player must be dropped");
  }
  assert.ok(validateXI(resolved.players).valid);
  assert.equal(resolved.lineup.order.length, 11);
  // A filled slot keeps the rest of the saved order in place.
  assert.deepEqual(resolved.lineup.order.slice(2), lineup.order.slice(2));
  // An impact player can never also be in the XI.
  const xi = new Set(resolved.lineup.order);
  for (const id of resolved.players) assert.ok(xi.has(id.id));
  if (resolved.lineup.impactId) assert.ok(!xi.has(resolved.lineup.impactId));
});

test("ratings: bowler picker keeps specialists in main and hides the wicketkeeper", () => {
  for (const team of TEAMS) {
    const xi = pickCpuXI(team.id);
    const { main, partTime } = splitBowlerChoices(xi);
    assert.ok(main.length >= 1, `${team.id} needs a main bowler`);
    assert.ok(main.every((p) => isBowlerRole(p.role)), `${team.id} main list`);
    assert.ok(partTime.every((p) => p.role === "BAT"), `${team.id} part-time list`);
    assert.ok(!main.some((p) => p.role === "WK"));
    assert.ok(!partTime.some((p) => p.role === "WK"));
    assert.deepEqual(
      [...main, ...partTime].map((p) => p.id).sort(),
      xi.filter((p) => p.role !== "WK").map((p) => p.id).sort()
    );
  }

  const raghu = activeSquad("MI")
    .map(toMatchPlayer)
    .find((p) => p.name === "Raghu Sharma");
  assert.ok(raghu);
  assert.equal(raghu!.role, "SPIN");
  const miXI = pickCpuXI("MI");
  const withImpact = [
    ...miXI.filter((p) => p.name !== "Rohit Sharma"),
    raghu!,
  ];
  const split = splitBowlerChoices(withImpact);
  assert.ok(split.main.some((p) => p.name === "Raghu Sharma"));
  assert.ok(!split.partTime.some((p) => p.name === "Raghu Sharma"));
  assert.ok(split.main.filter((p) => isBowlerRole(p.role)).length >= 6);
  assert.ok(split.partTime.every((p) => p.role === "BAT"));
});

test("lineups: overseas Impact Player is blocked when the XI already has 4 overseas", () => {
  const teamId: TeamId = "MI";
  const squad = activeSquad(teamId);
  const lineup = defaultUserLineup(teamId);
  while (
    overseasCount(lineup.order.map((id) => squad.find((p) => p.id === id)!)) < 4
  ) {
    const indianIdx = lineup.order.findIndex((id) => !squad.find((p) => p.id === id)?.overseas);
    const overseasBench = squad.find(
      (p) => p.overseas && !lineup.order.includes(p.id)
    );
    assert.ok(indianIdx >= 0 && overseasBench);
    lineup.order[indianIdx] = overseasBench!.id;
  }
  const filled = lineup.order.map((id) => squad.find((p) => p.id === id)!);
  assert.equal(overseasCount(filled), 4);
  const overseasBench = squad.find(
    (p) => p.overseas && !lineup.order.includes(p.id)
  );
  const indianBench = squad.find(
    (p) => !p.overseas && !lineup.order.includes(p.id)
  );
  assert.ok(overseasBench && indianBench);
  assert.equal(impactPlayerAllowed(filled, overseasBench), false);
  assert.equal(impactPlayerAllowed(filled, indianBench), true);
  const indianOut = filled.find((p) => !p.overseas)!;
  const overseasOut = filled.find((p) => p.overseas)!;
  assert.equal(
    impactSwapKeepsOverseasCap(filled, indianOut, overseasBench),
    false
  );
  // All overseas substitutes are blocked, even when an overseas XI player
  // would be the one going out.
  assert.equal(
    impactSwapKeepsOverseasCap(filled, overseasOut, overseasBench),
    false
  );
  assert.equal(
    impactSwapKeepsOverseasCap(filled, indianOut, indianBench),
    true
  );
  assert.equal(
    impactSwapKeepsOverseasCap(filled, overseasOut, indianBench),
    true
  );
  const bestBench = bestImpactPlayer(
    squad,
    lineup.order,
    overseasCount(filled)
  );
  assert.ok(bestBench);
  assert.equal(bestBench!.overseas, false);

  const resolved = resolveUserLineup(
    teamId,
    { order: lineup.order, impactId: overseasBench.id },
    []
  );
  assert.ok(resolved.lineup.impactId);
  assert.notEqual(resolved.lineup.impactId, overseasBench.id);
  const repaired = squad.find((p) => p.id === resolved.lineup.impactId);
  assert.ok(repaired);
  assert.equal(repaired!.overseas, false);
  assert.ok(impactPlayerAllowed(resolved.players, repaired));
});

test("lineups: overseas Impact Player is allowed with 3 or fewer overseas in the XI", () => {
  const teamId: TeamId = "MI";
  const squad = activeSquad(teamId);
  const lineup = defaultUserLineup(teamId);
  const playersFor = (order: string[]) =>
    order.map((id) => squad.find((p) => p.id === id)!);
  const order = [...lineup.order];
  while (overseasCount(playersFor(order)) > 3) {
    const xi = playersFor(order);
    const overseasId = xi.find((p) => p.overseas)!.id;
    const replacement = squad.find(
      (p) =>
        !p.overseas &&
        !order.includes(p.id) &&
        validateXI(
          xi.map((x) => (x.id === overseasId ? p : x))
        ).valid
    );
    assert.ok(replacement);
    const idx = order.indexOf(overseasId);
    order[idx] = replacement!.id;
  }
  const filled = playersFor(order);
  assert.ok(overseasCount(filled) <= 3);
  const overseasBench = squad.find(
    (p) => p.overseas && !order.includes(p.id)
  );
  assert.ok(overseasBench);
  assert.equal(impactPlayerAllowed(filled, overseasBench), true);
  assert.equal(
    impactSwapKeepsOverseasCap(
      filled,
      filled.find((p) => !p.overseas)!,
      overseasBench
    ),
    true
  );
  assert.equal(
    impactSwapKeepsOverseasCap(
      filled,
      filled.find((p) => p.overseas)!,
      overseasBench
    ),
    true
  );
  const resolved = resolveUserLineup(
    teamId,
    { order, impactId: overseasBench!.id },
    []
  );
  assert.equal(resolved.lineup.impactId, overseasBench!.id);
  assert.ok(impactPlayerAllowed(resolved.players, overseasBench));
});

test("lineups: invalid saved order is repaired to the best XI", () => {
  const lineup = defaultUserLineup("GT");
  const broken = {
    order: [...lineup.order.slice(0, 10), lineup.impactId!],
    impactId: lineup.impactId,
  };
  const resolved = resolveUserLineup("GT", broken, []);
  assert.equal(resolved.players.length, 11);
  assert.ok(validateXI(resolved.players).valid);
  // Impact cannot also be in the XI after repair.
  assert.ok(!resolved.lineup.order.includes(resolved.lineup.impactId!));
});

const EXPECTED_OPENERS: Record<TeamId, [string, string]> = {
  MI: ["Rohit Sharma", "Quinton de Kock"],
  CSK: ["Ruturaj Gaikwad", "Sanju Samson"],
  RCB: ["Phil Salt", "Virat Kohli"],
  KKR: ["Sunil Narine", "Finn Allen"],
  DC: ["KL Rahul", "Prithvi Shaw"],
  PBKS: ["Prabhsimran Singh", "Priyansh Arya"],
  RR: ["Yashasvi Jaiswal", "Vaibhav Sooryavanshi"],
  SRH: ["Abhishek Sharma", "Ishan Kishan"],
  GT: ["Shubman Gill", "Sai Sudharsan"],
  LSG: ["Aiden Markram", "Uday Saharan"],
};

test("lineups: designated openers bat 1-2 and XIs stay balanced", () => {
  for (const id of TEAM_IDS) {
    const lineup = defaultUserLineup(id);
    const resolved = resolveUserLineup(id, lineup, []);
    assert.equal(resolved.changed, false);
    assert.deepEqual(
      resolved.players.slice(0, 2).map((p) => p.name),
      EXPECTED_OPENERS[id],
      `${id} must open with its designated pair`
    );
    const wk = resolved.players.filter((p) => p.role === "WK").length;
    assert.ok(wk >= 1 && wk <= 2, `${id} fields ${wk} wicket-keepers`);
    const specialists = resolved.players.filter(
      (p) => p.role === "PACE" || p.role === "SPIN"
    ).length;
    assert.ok(specialists >= 4, `${id} has only ${specialists} specialist bowlers`);
    const battingOptions = resolved.players.filter(
      (p) => p.role === "BAT" || p.role === "WK" || p.role === "AR"
    ).length;
    assert.ok(
      battingOptions >= 6,
      `${id} has only ${battingOptions} batting options`
    );
    const allRounders = resolved.players.filter((p) => p.role === "AR").length;
    assert.ok(allRounders <= 3, `${id} fields ${allRounders} all-rounders`);
    const firstBowler = resolved.players.findIndex(
      (p, i) => i >= 2 && (p.role === "PACE" || p.role === "SPIN")
    );
    if (firstBowler >= 0) {
      assert.ok(
        resolved.players
          .slice(firstBowler)
          .every((p) => p.role === "PACE" || p.role === "SPIN"),
        `${id} bats a specialist batter or all-rounder behind a bowler`
      );
    }
    const xiPlayers = resolved.players;
    for (const subId of lineup.substituteIds ?? []) {
      const sub = activeSquad(id).find((p) => p.id === subId);
      assert.ok(sub);
      assert.notEqual(sub!.role, "WK", `${id} named a backup keeper as a substitute`);
    }
    assert.notEqual(
      activeSquad(id).find((p) => p.id === lineup.impactId)?.role,
      "WK",
      `${id} nominated a wicketkeeper as Impact Player`
    );
    assert.ok(xiPlayers.some((p) => p.role === "WK"));
    // CPU XIs use the same openers and sensible composition.
    const cpu = pickCpuXI(id);
    assert.deepEqual(
      cpu.slice(0, 2).map((p) => p.name),
      EXPECTED_OPENERS[id],
      `${id} CPU must open with its designated pair`
    );
    assert.ok(cpu.filter((p) => p.role === "WK").length <= 2);
  }
});

test("lineups: a backup wicketkeeper can be named as a substitute and Impact Player", () => {
  const base = defaultUserLineup("MI");
  const squad = activeSquad("MI");
  const prasad = squad.find((p) => p.name === "SDNV Prasad");
  assert.ok(prasad);
  assert.equal(prasad!.role, "WK");
  assert.ok(
    base.order.some((id) => squad.find((p) => p.id === id)?.role === "WK"),
    "MI XI already has a wicketkeeper"
  );
  const fiveSubs = [
    prasad!.id,
    ...(base.substituteIds ?? []).filter((id) => id !== prasad!.id),
  ].slice(0, 5);
  assert.equal(fiveSubs.length, 5);
  assert.equal(impactPlayerFitsXI(base.order.map((id) => squad.find((p) => p.id === id)!), prasad), true);

  const resolved = resolveUserLineup(
    "MI",
    { order: base.order, impactId: prasad!.id, substituteIds: fiveSubs },
    []
  );
  assert.equal(resolved.changed, false);
  assert.deepEqual(resolved.lineup.substituteIds, fiveSubs);
  assert.equal(resolved.lineup.impactId, prasad!.id);

  const plan = buildSquadImpactPlan(
    squad,
    base.order,
    overseasCount(resolved.players),
    prasad!.id
  );
  assert.equal(plan.chase?.id, prasad!.id);

  const xi = resolved.players.map(toMatchPlayer);
  const match = createMatch({
    fixtureId: "wk-impact",
    label: "WK Impact test",
    homeTeam: "MI",
    awayTeam: "CSK",
    venue: "Wankhede Stadium",
    userTeam: "MI",
    homeXI: xi,
    awayXI: pickCpuXI("CSK"),
    seed: hashSeed(1, "wk-impact"),
    userSubstitutes: fiveSubs.map(
      (id) => toMatchPlayer(squad.find((p) => p.id === id)!)
    ),
    userImpact: toMatchPlayer(prasad!),
  });
  assert.ok(match.userSubstitutes.some((p) => p.id === prasad!.id));
  assert.equal(match.impactPlayer?.id, prasad!.id);
});

test("lineups: an injured opener is replaced at the top and the XI stays legal", () => {
  const lineup = defaultUserLineup("RCB");
  const salt = activeSquad("RCB").find((p) => p.name === "Phil Salt");
  assert.ok(salt);
  const resolved = resolveUserLineup("RCB", lineup, [salt.id]);
  assert.equal(resolved.changed, true);
  // With Salt out, the next designated opener (Devdutt Padikkal) fills the
  // vacated opening slot; Virat Kohli stays at the top.
  assert.deepEqual(
    resolved.players.slice(0, 2).map((p) => p.name),
    ["Virat Kohli", "Devdutt Padikkal"]
  );
  assert.ok(validateXI(resolved.players).valid);
  assert.equal(resolved.lineup.order.length, 11);
  for (const id of resolved.lineup.order) assert.notEqual(id, salt.id);
});

test("lineups: autoBattingOrder keeps openers first regardless of input order", () => {
  for (const id of TEAM_IDS) {
    const squad = activeSquad(id);
    const reversed = autoBattingOrder(selectBestXI(squad)).slice().reverse();
    const ordered = autoBattingOrder(reversed);
    assert.deepEqual(
      ordered.slice(0, 2).map((p) => p.name),
      EXPECTED_OPENERS[id],
      `${id} openers must rise back to 1-2`
    );
  }
});

test("lineups: Impact plans cover both toss outcomes and honour a fitting nomination", () => {
  for (const id of TEAM_IDS) {
    const xi = pickCpuXI(id);
    const xiIds = new Set(xi.map((p) => p.id));
    const plan = buildSquadImpactPlan(activeSquad(id), xiIds, overseasCount(xi));
    assert.ok(plan.chase, `${id} needs a chasing Impact Player`);
    assert.ok(plan.defend, `${id} needs a defending Impact Player`);
    assert.ok(impactRoleFitsScenario(plan.chase!.role, "chase"));
    assert.ok(impactRoleFitsScenario(plan.defend!.role, "defend"));
    assert.ok(!xiIds.has(plan.chase!.id));
    assert.ok(!xiIds.has(plan.defend!.id));
  }

  const xi = pickCpuXI("MI");
  const xiIds = new Set(xi.map((p) => p.id));
  const pool = activeSquad("MI");
  const overseas = overseasCount(xi);
  const plan = buildSquadImpactPlan(pool, xiIds, overseas);
  assert.ok(
    plan.chase?.role === "BAT" || plan.chase?.role === "AR",
    "MI chase Impact Player should be a specialist batter or all-rounder"
  );
  assert.ok(
    plan.defend?.role === "PACE" || plan.defend?.role === "SPIN",
    "MI defend Impact Player should be a specialist bowler"
  );
  // A preferred specialist is kept for the scenario he fits, while the other
  // toss outcome falls back to the best role match.
  const preferred = buildSquadImpactPlan(pool, xiIds, overseas, plan.defend!.id);
  assert.equal(preferred.defend?.id, plan.defend!.id);
  assert.notEqual(preferred.chase?.id, plan.defend!.id);
  assert.equal(preferred.chase?.id, plan.chase?.id);
  // An all-rounder fits either scenario.
  const allRounder = pool.find(
    (p) =>
      !xiIds.has(p.id) &&
      p.role === "AR" &&
      (!p.overseas || overseas < 4)
  );
  assert.ok(allRounder);
  const arPlan = buildSquadImpactPlan(pool, xiIds, overseas, allRounder!.id);
  assert.equal(arPlan.chase?.id, allRounder!.id);
  assert.equal(arPlan.defend?.id, allRounder!.id);
});

/* ------------------------------------------------------------------ */
/* match engine                                                        */
/* ------------------------------------------------------------------ */

/** CPU XI, swapping Indian bench players in until overseas count is at most `maxOverseas`. */
function cpuXIWithMaxOverseas(team: TeamId, maxOverseas: number): MatchPlayer[] {
  const squad = activeSquad(team);
  const byId = new Map(squad.map((p) => [p.id, p]));
  const players = pickCpuXI(team).map((p) => byId.get(p.id)!);
  while (overseasCount(players) > maxOverseas) {
    let swapped = false;
    for (let i = 0; i < players.length; i++) {
      if (!players[i].overseas) continue;
      const replacement = squad.find(
        (p) =>
          !p.overseas &&
          !players.some((x) => x.id === p.id) &&
          validateXI(players.map((x, idx) => (idx === i ? p : x))).valid
      );
      if (!replacement) continue;
      players[i] = replacement;
      swapped = true;
      break;
    }
    assert.ok(swapped, `${team} could not field an XI with ${maxOverseas} or fewer overseas`);
  }
  return players.map(toMatchPlayer);
}

function buildMatch(home: TeamId, away: TeamId, seed: number, userTeam: TeamId = home) {
  return createMatch({
    fixtureId: `test-${seed}`,
    label: "Test match",
    homeTeam: home,
    awayTeam: away,
    venue: "Test Stadium",
    userTeam,
    homeXI: pickCpuXI(home),
    awayXI: pickCpuXI(away),
    seed: hashSeed(seed, "engine-test"),
  });
}

function impactPlanFor(teamId: TeamId, xi: MatchPlayer[]) {
  return toMatchImpactPlan(
    buildSquadImpactPlan(
      activeSquad(teamId),
      xi.map((p) => p.id),
      overseasCount(xi)
    )
  );
}

function toSecondInningsBreak(match: MatchState): MatchState {
  let next = match;
  if (next.stage === "ready") next = startMatch(next);
  if (next.stage === "live" && next.currentInnings === 0) {
    next = fastForwardInnings(next);
  }
  return next;
}

function startSecondInningsLive(match: MatchState): MatchState {
  const atBreak = toSecondInningsBreak(match);
  return atBreak.stage === "break" ? startSecondInnings(atBreak) : atBreak;
}

function substitutesFor(teamId: TeamId, xi: MatchPlayer[]): MatchPlayer[] {
  const xiIds = new Set(xi.map((p) => p.id));
  return activeSquad(teamId)
    .filter((p) => !xiIds.has(p.id))
    .slice(0, 5)
    .map(toMatchPlayer);
}

function userWonTossMatch(
  make: (seed: number) => MatchState,
  decision: "bat" | "bowl"
): MatchState {
  for (let seed = 1; seed < 200; seed++) {
    const tossed = callToss(make(seed), "heads");
    if (tossed.toss.userWon) return chooseTossDecision(tossed, decision);
  }
  throw new Error("No seed produced a user toss win");
}

test("engine: fast-simmed matches complete with coherent scorecards", () => {
  let totalRuns = 0;
  let totalInnings = 0;
  let firstInningsRuns = 0;
  let chasesWon = 0;
  let completed = 0;

  for (let i = 0; i < 120; i++) {
    const hi = i % TEAM_IDS.length;
    const home = TEAM_IDS[hi];
    let ai = (hi + 3 + Math.floor(i / 10)) % TEAM_IDS.length;
    if (ai === hi) ai = (ai + 1) % TEAM_IDS.length;
    const away = TEAM_IDS[ai];
    const start = buildMatch(home, away, i, "MI");
    const m = fastSimMatch(start);
    assert.equal(m.stage, "complete", `match ${i} did not complete`);
    assert.ok(m.result);
    assert.equal(m.innings.length, 2);
    completed += 1;

    for (const inn of m.innings) {
      totalRuns += inn.runs;
      totalInnings += 1;
      assert.ok(inn.closed);
      assert.ok(inn.balls <= 120);
      assert.ok(inn.wickets <= 10);
      assert.ok(inn.runs >= 35 && inn.runs <= 330, `unrealistic innings total ${inn.runs}`);
      assert.ok(inn.overRuns.length >= Math.ceil(inn.balls / 6));
      assert.ok(inn.overRuns.length <= 20);
      assert.equal(inn.overRuns.reduce((a, b) => a + b, 0), inn.runs);
      // batter runs + extras === team runs; every run is charged to a bowler
      const batRuns = inn.batters.reduce((n, b) => n + b.runs, 0);
      assert.equal(batRuns + inn.extras, inn.runs);
      const bowlRuns = inn.bowlers.reduce((n, b) => n + b.runs, 0);
      assert.equal(bowlRuns, inn.runs);
      assert.equal(inn.fallOfWickets.length, inn.wickets);
      for (const bw of inn.bowlers) {
        assert.ok(bw.balls <= 24, `${bw.name} bowled ${bw.balls} balls`);
        assert.ok(bw.balls >= 0 && bw.runs >= 0 && bw.wickets >= 0);
      }
      const sixes = inn.batters.reduce((n, b) => n + b.sixes, 0);
      const fours = inn.batters.reduce((n, b) => n + b.fours, 0);
      assert.ok(fours >= 0 && sixes >= 0);
      const batted = inn.batters.filter((b) => b.batted);
      assert.ok(batted.length >= 2);
      // Dismissed batters all have a dismissal string.
      for (const b of batted) {
        if (b.out) assert.ok(b.dismissal && b.dismissal.length > 0);
      }
    }
    const [inn1, inn2] = m.innings;
    firstInningsRuns += inn1.runs;
    if (m.result!.superOver) {
      assert.equal(inn1.runs, inn2.runs);
    } else {
      assert.notEqual(inn1.runs, inn2.runs);
      if (inn2.runs > inn1.runs) {
        assert.equal(m.result!.winnerTeam, inn2.battingTeam);
        chasesWon += 1;
        assert.ok(inn2.balls <= 120);
      } else {
        assert.equal(m.result!.winnerTeam, inn1.battingTeam);
        assert.ok(
          inn2.balls === 120 || inn2.wickets === 10,
          "chasing side should be all out or face 20 overs when short"
        );
      }
    }
    for (const s of m.result!.inningsSummaries) {
      assert.ok(s.balls >= 0 && s.balls <= 120);
    }
    assert.ok(m.result!.summary.length > 10);
    assert.ok(m.result!.playerOfMatch.name.length > 0);
    assert.ok(m.commentary.length > 80);
  }

  assert.equal(completed, 120);
  const avg = totalRuns / totalInnings;
  assert.ok(avg > 150 && avg < 192, `average innings score ${avg.toFixed(1)} out of range`);
  const avgFirst = firstInningsRuns / completed;
  assert.ok(avgFirst > 158 && avgFirst < 202, `average first innings ${avgFirst.toFixed(1)} out of range`);
  const chasePct = chasesWon / completed;
  assert.ok(chasePct > 0.35 && chasePct < 0.68, `chase win % ${(chasePct * 100).toFixed(1)} out of range`);
});

test("engine: tied match enters Super Over and uses the user's three batters and bowler", () => {
  let match: MatchState | null = null;
  for (let seed = 1; seed < 400 && !match; seed++) {
    let next = buildMatch("CSK", "DC", seed, "DC");
    next = callToss(next, "heads");
    if (next.stage === "toss" && next.toss.userWon && !next.toss.decision) {
      next = chooseTossDecision(next, "bat");
    }
    if (next.stage !== "ready") continue;
    next = startMatch(next);
    next = fastForwardInnings(next);
    if (next.stage !== "break") continue;
    next = startSecondInnings(next);
    next = fastForwardInnings(next);
    if (next.stage === "superOver") match = next;
  }
  assert.ok(match, "expected a tied CSK vs DC match to reach the Super Over");
  assert.equal(match.stage, "superOver");
  assert.equal(match.innings[0].runs, match.innings[1].runs);
  assert.ok(match.superOver);
  assert.equal(match.superOver!.awaitingPicks, true);
  assert.equal(match.superOver!.rounds.length, 0);

  const battingOptions = superOverBattingOptions(match, "DC");
  const bowlingOptions = superOverBowlerOptions(match, "DC");
  assert.equal(battingOptions.length, 11);
  assert.ok(bowlingOptions.length >= 5);
  assert.ok(!bowlingOptions.some((p) => p.role === "WK"));

  // Incomplete nominations are rejected and leave the match awaiting picks.
  const invalid = simulateSuperOver(match, {
    batterIds: battingOptions.slice(0, 2).map((p) => p.id),
    bowlerId: bowlingOptions[0].id,
  });
  assert.equal(invalid.stage, "superOver");
  assert.equal(invalid.superOver!.awaitingPicks, true);
  assert.equal(invalid.superOver!.rounds.length, 0);

  const pick = {
    batterIds: [battingOptions[2].id, battingOptions[0].id, battingOptions[4].id],
    bowlerId: bowlingOptions[0].id,
  };
  const after = simulateSuperOver(match, pick);
  assert.ok(after.superOver!.rounds.length >= 1);
  const userSide = after.superOver!.rounds[0].sides.find(
    (s) => s.team === "DC"
  );
  assert.ok(userSide);
  assert.deepEqual(
    userSide!.batters.map((b) => b.playerId),
    pick.batterIds,
    "user's chosen batters must bat in the selected order"
  );
  assert.equal(userSide!.bowler.playerId, pick.bowlerId);
  assert.ok(userSide!.balls <= 6);
  assert.ok(userSide!.wickets <= 2);

  const finished = after.stage === "complete" ? after : fastSimMatch(after);
  assert.equal(finished.stage, "complete");
  assert.ok(finished.result?.superOver);
  assert.equal(finished.result!.marginText, "Super Over");
  const finalRound =
    finished.superOver!.rounds[finished.superOver!.rounds.length - 1];
  const [f, s] = finalRound.sides;
  assert.equal(finalRound.sides.length, 2);
  // Each side's nominated bowler bowls at the other side and is credited with
  // exactly the balls and runs from that innings.
  assert.equal(f.bowler.balls, s.balls);
  assert.equal(f.bowler.runs, s.runs);
  assert.equal(s.bowler.balls, f.balls);
  assert.equal(s.bowler.runs, f.runs);
  assert.equal(f.bowler.wickets, s.wickets);
  assert.equal(s.bowler.wickets, f.wickets);
  assert.notEqual(f.runs, s.runs);
  assert.equal(finalRound.winner, f.runs > s.runs ? f.team : s.team);
  assert.equal(finished.result!.winnerTeam, finalRound.winner);
  assert.equal(finished.result!.loserTeam, finalRound.winner === "DC" ? "CSK" : "DC");
});

test("engine: fast-sim resolves a tied match through the Super Over", () => {
  let finished: MatchState | null = null;
  for (let seed = 1; seed < 400 && !finished; seed++) {
    const next = fastSimMatch(buildMatch("CSK", "DC", seed, "DC"));
    if (next.result?.superOver) finished = next;
  }
  assert.ok(finished, "expected a tied CSK vs DC match to resolve through the Super Over");
  assert.equal(finished.stage, "complete");
  assert.ok(finished.result);
  assert.equal(finished.result!.superOver, true);
  assert.equal(finished.result!.marginText, "Super Over");
  assert.equal(finished.innings[0].runs, finished.innings[1].runs);
  assert.ok((finished.superOver?.rounds.length ?? 0) >= 1);
  for (const round of finished.superOver!.rounds) {
    assert.equal(round.sides.length, 2);
    assert.ok(round.sides.every((s) => s.balls <= 6 && s.wickets <= 2));
  }
  const finalRound =
    finished.superOver!.rounds[finished.superOver!.rounds.length - 1];
  assert.equal(finalRound.sides.length, 2);
  assert.equal(finalRound.sides[0].bowler.balls, finalRound.sides[1].balls);
  assert.equal(finalRound.sides[1].bowler.balls, finalRound.sides[0].balls);
  assert.equal(finalRound.sides[0].bowler.runs, finalRound.sides[1].runs);
  assert.equal(finalRound.sides[1].bowler.runs, finalRound.sides[0].runs);
  assert.notEqual(finalRound.sides[0].runs, finalRound.sides[1].runs);
  assert.equal(
    finalRound.winner,
    finalRound.sides[0].runs > finalRound.sides[1].runs
      ? finalRound.sides[0].team
      : finalRound.sides[1].team
  );
  assert.equal(finished.result!.winnerTeam, finalRound.winner);
  assert.equal(finished.superOver!.awaitingPicks, false);
});

test("engine: user picks the openers at the start of the batting innings", () => {
  let match: MatchState | null = null;
  for (let seed = 1; seed < 150 && !match; seed++) {
    const base = buildMatch("MI", "CSK", seed, "MI");
    const tossed = callToss(base, "heads");
    if (tossed.stage !== "toss" || !tossed.toss.userWon) continue;
    const decided = chooseTossDecision(tossed, "bat");
    match = startMatch(decided);
  }
  assert.ok(match, "expected a user toss win");
  assert.equal(match!.stage, "live");
  assert.equal(match!.innings[0].battingTeam, "MI");
  assert.equal(match!.awaitingBatter, true);
  assert.equal(match!.batterPrompt, "openers");
  const options = availableBatters(match!);
  assert.equal(options.length, 11);
  assert.ok(match!.innings[0].batters.every((b) => !b.batted));

  // Invalid nominations are rejected and keep the prompt open.
  const same = selectOpeners(
    match!,
    options[0].playerId,
    options[0].playerId
  );
  assert.equal(same.awaitingBatter, true);
  assert.equal(same.batterPrompt, "openers");
  const unknown = selectOpeners(match!, options[0].playerId, "not-a-player");
  assert.equal(unknown.awaitingBatter, true);

  const striker = options[5];
  const nonStriker = options[2];
  const chosen = selectOpeners(match!, striker.playerId, nonStriker.playerId);
  assert.equal(chosen.awaitingBatter, false);
  assert.equal(chosen.batterPrompt, null);
  assert.equal(chosen.innings[0].strikerIdx, 5);
  assert.equal(chosen.innings[0].nonStrikerIdx, 2);
  assert.equal(chosen.innings[0].batters[5].batted, true);
  assert.equal(chosen.innings[0].batters[2].batted, true);
  assert.equal(chosen.innings[0].batters[0].batted, false);
  assert.equal(chosen.innings[0].nextBatterIdx, 0);

  const afterBall = bowlNextBall(chosen);
  const firstBall = [...afterBall.commentary].reverse().find((e) => e.batter);
  assert.equal(
    firstBall?.batter,
    striker.name,
    "the nominated striker faces the first ball"
  );

  // Starting with the prompt open and fast-forwarding auto-picks openers and
  // completes the innings without getting stuck.
  const auto = fastSimMatch(match!);
  assert.equal(auto.stage, "complete");
  assert.equal(auto.awaitingBatter, false);
  assert.ok(auto.innings[0].batters.filter((b) => b.batted).length >= 2);
});

test("engine: user chooses the next batter whenever a wicket falls", () => {
  let match: MatchState | null = null;
  for (let seed = 1; seed < 200 && !match; seed++) {
    const base = buildMatch("MI", "CSK", seed, "MI");
    const tossed = callToss(base, "heads");
    if (tossed.stage !== "toss" || !tossed.toss.userWon) continue;
    let live = startMatch(chooseTossDecision(tossed, "bat"));
    const openers = availableBatters(live);
    live = selectOpeners(live, openers[0].playerId, openers[1].playerId);
    let guard = 0;
    while (
      live.stage === "live" &&
      live.innings[0].wickets === 0 &&
      guard < 300
    ) {
      live = bowlNextBall(live);
      guard += 1;
    }
    if (
      live.stage === "live" &&
      live.awaitingBatter &&
      live.batterPrompt === "next" &&
      live.innings[0].wickets >= 1 &&
      availableBatters(live).length >= 1
    ) {
      match = live;
    }
  }
  assert.ok(match, "expected a user batting wicket in the first innings");
  const inn = match!.innings[0];
  const options = availableBatters(match!);
  const dismissed = inn.batters.find((b) => b.out);
  const alreadyBatted = inn.batters.find((b) => b.batted && !b.out);
  assert.ok(dismissed && alreadyBatted);

  // Out or already-batted players cannot be sent in again.
  const rejectedOut = selectNextBatter(match!, dismissed!.playerId);
  assert.equal(rejectedOut.awaitingBatter, true);
  assert.equal(rejectedOut.batterPrompt, "next");
  const rejectedBatted = selectNextBatter(match!, alreadyBatted!.playerId);
  assert.equal(rejectedBatted.awaitingBatter, true);

  const chosen = options[options.length - 1];
  const after = selectNextBatter(match!, chosen.playerId);
  assert.equal(after.awaitingBatter, false);
  assert.equal(after.batterPrompt, null);
  assert.equal(
    after.innings[0].batters.find((b) => b.playerId === chosen.playerId)
      ?.batted,
    true
  );
  const innAfter = after.innings[0];
  const atCrease = [
    innAfter.batters[innAfter.strikerIdx],
    innAfter.batters[innAfter.nonStrikerIdx],
  ];
  assert.ok(
    atCrease.every((b) => b && !b.out),
    "both batters at the crease should be not out"
  );
  assert.ok(
    atCrease.some((b) => b.playerId === chosen.playerId),
    "the chosen batter should take his place at the crease"
  );

  const strikerAfter = innAfter.batters[innAfter.strikerIdx];
  const next = bowlNextBall(after);
  const latest = [...next.commentary]
    .reverse()
    .find((e) => e.batter && e.inningsIndex === next.currentInnings);
  assert.equal(latest?.batter, strikerAfter.name);

  const done = fastForwardInnings(next);
  assert.equal(done.stage, "break");
  assert.equal(done.awaitingBatter, false);
});

test("engine: auto-select follows batting order for openers and next batter", () => {
  assert.equal(BATTER_PICK_SECONDS, 5);
  const ready = userWonTossMatch(
    (seed) => buildMatch("MI", "CSK", seed, "MI"),
    "bat"
  );
  const start = startMatch(ready);
  assert.equal(start.stage, "live");
  assert.equal(start.awaitingBatter, true);
  assert.equal(start.batterPrompt, "openers");
  const options = availableBatters(start);
  const before = JSON.stringify(start);
  const autoOpeners = autoSelectBatter(start);
  assert.equal(
    JSON.stringify(start),
    before,
    "autoSelectBatter must not mutate its input"
  );
  assert.equal(autoOpeners.awaitingBatter, false);
  assert.equal(autoOpeners.batterPrompt, null);
  assert.equal(autoOpeners.innings[0].strikerIdx, 0);
  assert.equal(autoOpeners.innings[0].nonStrikerIdx, 1);
  assert.equal(autoOpeners.innings[0].batters[0].playerId, options[0].playerId);
  assert.equal(autoOpeners.innings[0].batters[1].playerId, options[1].playerId);
  assert.equal(autoOpeners.innings[0].batters[0].batted, true);
  assert.equal(autoOpeners.innings[0].batters[1].batted, true);

  // No-op when no batting prompt is pending.
  const settled = autoSelectBatter(autoOpeners);
  assert.equal(settled.awaitingBatter, false);
  assert.equal(settled.innings[0].strikerIdx, 0);

  // Next batter after a wicket: first available batter in batting order.
  let live = autoOpeners;
  let guard = 0;
  while (
    live.stage === "live" &&
    !live.awaitingBatter &&
    !live.innings[0].closed &&
    guard < 400
  ) {
    live = bowlNextBall(live);
    guard += 1;
  }
  assert.equal(live.stage, "live");
  assert.equal(live.awaitingBatter, true);
  assert.equal(live.batterPrompt, "next");
  const nextOptions = availableBatters(live);
  assert.ok(nextOptions.length > 0);
  const afterWicket = JSON.stringify(live);
  const autoNext = autoSelectBatter(live);
  assert.equal(JSON.stringify(live), afterWicket);
  assert.equal(autoNext.awaitingBatter, false);
  assert.equal(autoNext.batterPrompt, null);
  assert.equal(
    autoNext.innings[0].batters.find(
      (b) => b.playerId === nextOptions[0].playerId
    )?.batted,
    true
  );
  const crease = [
    autoNext.innings[0].strikerIdx,
    autoNext.innings[0].nonStrikerIdx,
  ].map((i) => autoNext.innings[0].batters[i]);
  assert.ok(crease.some((b) => b?.playerId === nextOptions[0].playerId));
  assert.ok(crease.every((b) => b && !b.out));
});

test("engine: misfields and dropped catches appear in commentary", () => {
  let drops = 0;
  let misfields = 0;
  for (let i = 0; i < 40; i++) {
    const m = fastSimMatch(buildMatch("MI", "CSK", 1000 + i, "MI"));
    for (const e of m.commentary) {
      if (e.text.startsWith("DROPPED!")) drops += 1;
      if (e.detail?.startsWith("Misfield") || e.text.startsWith("Misfield"))
        misfields += 1;
    }
  }
  assert.ok(drops > 0, "expected dropped catches in simulation");
  assert.ok(misfields > 0, "expected misfields in simulation");
});

test("engine: same seed is deterministic, different seeds diverge", () => {
  const a = fastSimMatch(buildMatch("MI", "CSK", 7));
  const b = fastSimMatch(buildMatch("MI", "CSK", 7));
  const c = fastSimMatch(buildMatch("MI", "CSK", 8));
  assert.deepEqual(a.result, b.result);
  assert.deepEqual(
    a.innings.map((i) => [i.runs, i.wickets, i.balls]),
    b.innings.map((i) => [i.runs, i.wickets, i.balls])
  );
  const same =
    c.result!.summary === a.result!.summary &&
    c.innings[0].runs === a.innings[0].runs &&
    c.innings[1].runs === a.innings[1].runs;
  assert.equal(same, false);
});

test("engine: interactive toss -> live ball-by-ball -> break -> chase -> complete", () => {
  // Find a seed where the user wins the toss.
  let match: MatchState | null = null;
  for (let seed = 1; seed < 80 && !match; seed++) {
    const m = buildMatch("MI", "CSK", seed, "MI");
    const tossed = callToss(m, "heads");
    if (tossed.toss.userWon) match = tossed;
  }
  assert.ok(match, "expected a user toss win in 80 seeds");
  assert.equal(match!.toss.called, true);
  assert.equal(match!.toss.winner, "MI");
  assert.equal(match!.stage, "toss");

  // User chooses to bat first.
  match = chooseTossDecision(match!, "bat");
  assert.equal(match.stage, "ready");
  assert.equal(match.toss.decision, "bat");
  match = startMatch(match);
  assert.equal(match.stage, "live");
  assert.equal(match.toss.winner, "MI");
  assert.equal(match.innings[0].battingTeam, "MI");
  assert.equal(match.innings[0].bowlers.length > 0 || match.awaitingBowler, true);

  match = setApproach(match, "attack");
  assert.equal(match.approach, "attack");
  let guard = 0;
  while (match.stage === "live" && guard < 400) {
    const beforeBalls = match.innings[0].balls;
    const beforeRuns = match.innings[0].runs;
    const next = bowlNextBall(match);
    assert.ok(next.innings[0].balls >= beforeBalls);
    assert.ok(next.innings[0].runs >= beforeRuns);
    match = next;
    guard += 1;
  }
  assert.ok(guard > 20 && guard < 400);
  assert.ok(match.stage === "break" || match.stage === "live");
  // We don't await bowlers as user is batting; the innings ends via finish.
  assert.equal(match.stage, "break");
  assert.equal(match.innings[0].closed, true);
  assert.equal(match.target, match.innings[0].runs + 1);

  const afterBreak = startSecondInnings(match);
  match = afterBreak;
  assert.equal(match.stage, "live");
  assert.equal(match.innings.length, 2);
  assert.equal(match.innings[1].battingTeam, "CSK");
  assert.equal(match.innings[1].bowlingTeam, "MI");
  // User is now bowling: the engine waits for the captain's bowler choice.
  assert.equal(match.awaitingBowler, true);
  const pool = eligibleBowlers(match);
  assert.ok(pool.length >= 4);
  const picked = pool[0];
  match = selectBowler(match, picked.id);
  assert.equal(match.awaitingBowler, false);
  assert.equal(match.innings[1].currentBowlerId, picked.id);
  match = bowlNextBall(match);
  const card = match.innings[1].bowlers.find((b) => b.playerId === picked.id);
  assert.ok(card && card.balls + card.wides + card.noBalls >= 1);

  // Toggle auto-bowler and let a few balls pass, then fast-sim the finish.
  match = setAutoBowler(match, true);
  match = bowlNextBall(match);
  const finished = fastSimMatch(match);
  assert.equal(finished.stage, "complete");
  assert.ok(finished.result);
  assert.equal(finished.innings.length, 2);
  const result = finished.result!;
  assert.ok(
    finished.innings[0].runs !== finished.innings[1].runs || result.superOver
  );
  // Each bowler respected the 4-over cap across the chase.
  for (const inn of finished.innings) {
    for (const bw of inn.bowlers) assert.ok(bw.balls <= 24);
  }
});

test("engine: user bowling first must pick a bowler; auto-bowler works and field settings apply", () => {
  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const m = buildMatch("RCB", "RR", seed, "RCB");
    const tossed = callToss(m, "tails");
    if (tossed.toss.userWon) match = tossed;
  }
  assert.ok(match);
  match = chooseTossDecision(match!, "bowl");
  match = startMatch(match);
  assert.equal(match.toss.decision, "bowl");
  assert.equal(match.stage, "live");
  // RR bats first, user (RCB) bowls -> engine awaits bowler selection.
  assert.equal(match.innings[0].battingTeam, "RR");
  assert.equal(match.innings[0].bowlingTeam, "RCB");
  assert.equal(match.awaitingBowler, true);
  const eligible = eligibleBowlers(match);
  assert.ok(eligible.length >= 4);
  assert.ok(!eligible.some((p) => p.role === "WK"));
  // Balls cannot be bowled by the engine while awaiting the user's choice:
  // bowlNextBall has a safety auto-pick, so test explicit selection instead.
  const chosen = eligible[1];
  match = selectBowler(match, chosen.id);
  assert.equal(match.awaitingBowler, false);
  assert.equal(match.innings[0].currentBowlerId, chosen.id);
  // First over completes -> awaiting bowler again, and the same bowler cannot
  // bowl consecutive overs.
  let guard = 0;
  while (match.stage === "live" && match.innings[0].balls < 6 && guard < 30) {
    match = bowlNextBall(match);
    guard += 1;
  }
  assert.ok(match.innings[0].balls >= 6);
  if (match.stage === "live") {
    assert.equal(match.awaitingBowler, true);
    const nextPool = eligibleBowlers(match);
    assert.ok(!nextPool.some((p) => p.id === chosen.id), "same bowler cannot bowl back-to-back overs");
    const picker = bowlerPickerPlayers(match);
    assert.ok(picker.some((p) => p.id === chosen.id), "last-over bowler stays visible in the picker");
    const blocked = selectBowler(match, chosen.id);
    assert.equal(blocked.awaitingBowler, true);
    assert.equal(blocked.innings[0].currentBowlerId, null);
    match = setAutoBowler(match, true);
    assert.equal(match.awaitingBowler, false);
    assert.ok(match.innings[0].currentBowlerId);
  }
  const done = fastSimMatch(match);
  assert.equal(done.stage, "complete");
});

test("engine: impact player activates once and changes the XI for the user", () => {
  // User batting first -> Impact joins the batting order in a role slot.
  let match: MatchState | null = null;
  let impactBat: ReturnType<typeof pickCpuXI>[number] | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const base = buildMatch("MI", "CSK", seed, "MI");
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    const xi = pickCpuXI("MI");
    const benchPool = activeSquad("MI").filter((p) => !xi.some((x) => x.id === p.id));
    const impactPick =
      benchPool.find((p) => !p.overseas && (p.role === "BAT" || p.role === "WK" || p.role === "AR")) ??
      benchPool.find((p) => p.role === "BAT" || p.role === "WK" || p.role === "AR");
    if (!impactPick) continue;
    const impactMp = {
      id: impactPick.id,
      name: impactPick.name,
      role: impactPick.role,
      rating: 85,
      price: impactPick.price,
      overseas: impactPick.overseas,
      country: impactPick.country,
    };
    impactBat = impactMp;
    match = createMatch({
      fixtureId: `impact-${seed}`,
      label: "Impact test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: xi,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "impact"),
      userImpact: impactMp,
    });
    match = { ...tossed, homeXI: match.homeXI, awayXI: match.awayXI, impactPlayer: match.impactPlayer };
  }
  assert.ok(match && impactBat);
  match = chooseTossDecision(match!, "bat");
  match = startMatch(match);
  assert.equal(match.stage, "live");
  // Impact can be used in the first innings too.
  assert.equal(canActivateImpact(match), true);
  assert.equal(match.impactUsed, false);
  match = toSecondInningsBreak(match);
  assert.equal(match.stage, "break");
  assert.equal(canActivateImpact(match), true);
  const swapPool = impactSwapCandidates(match);
  assert.ok(swapPool.length > 0);
  const defaultOutId = defaultImpactReplaceId(match);
  const replaced =
    swapPool.find((p) => p.id === defaultOutId) ??
    swapPool.reduce((low, p) => (p.rating < low.rating ? p : low), swapPool[0]);
  const chosen = swapPool.find((p) => p.id !== replaced.id) ?? swapPool[0];
  const picked = activateImpact(match, chosen.id);
  assert.equal(picked.impactUsed, true);
  const pickedSwap = impactSwapForTeam(picked, "MI");
  assert.equal(pickedSwap?.incoming.id, impactBat!.id);
  assert.equal(pickedSwap?.outgoing?.id, chosen.id);
  assert.ok(!picked.homeXI.some((p) => p.id === chosen.id));
  assert.ok(picked.homeXI.some((p) => p.id === impactBat!.id));

  const activated = activateImpact(match);
  assert.equal(activated.impactUsed, true);
  const impactIdx = activated.homeXI.findIndex((p) => p.id === impactBat!.id);
  assert.ok(impactIdx >= 2);
  assert.ok(!activated.homeXI.some((p) => p.id === replaced.id));
  assert.equal(canActivateImpact(activated), false);
  const again = activateImpact(activated);
  assert.deepEqual(again.innings[0].batters, activated.innings[0].batters);
  assert.ok(activated.commentary.some((e) => e.kind === "impact"));
  // The replaced player is no longer in the XI.
  assert.ok(!activated.homeXI.some((p) => p.id === replaced.id));
  assert.ok(activated.homeXI.some((p) => p.id === impactBat!.id));
  const done = fastSimMatch(activated);
  assert.equal(done.stage, "complete");
});

test("engine: with 4 overseas in the XI only an Indian substitute can be the Impact Player", () => {
  const team: TeamId = "MI";
  const xi = pickCpuXI(team);
  assert.equal(overseasCount(xi), 4);
  const bench = activeSquad(team).filter(
    (p) => !xi.some((x) => x.id === p.id)
  );
  const overseasBench = bench.filter((p) => p.overseas);
  const indianBench = bench.filter((p) => !p.overseas);
  const overseasBatter = toMatchPlayer(
    overseasBench.find((p) => p.role === "BAT")!
  );
  const overseasBowler = toMatchPlayer(
    overseasBench.find((p) => p.role === "PACE" || p.role === "SPIN")!
  );
  const indianPacer = toMatchPlayer(
    indianBench.find((p) => p.role === "PACE")!
  );
  const indianBatter = toMatchPlayer(
    indianBench.find((p) => p.role === "BAT")!
  );
  const indianAllRounder = toMatchPlayer(
    indianBench.find((p) => p.role === "AR")!
  );
  const named = [
    overseasBatter,
    overseasBowler,
    indianPacer,
    indianBatter,
    indianAllRounder,
  ];
  const ready = userWonTossMatch(
    (seed) =>
      createMatch({
        fixtureId: `impact-overseas-block-${seed}`,
        label: "Overseas Impact block test",
        homeTeam: team,
        awayTeam: "CSK",
        venue: "Wankhede Stadium",
        userTeam: team,
        homeXI: xi,
        awayXI: pickCpuXI("CSK"),
        seed: hashSeed(seed, "impact-overseas-block"),
        userImpact: overseasBatter,
        userSubstitutes: named,
        userImpactPlan: {
          chase: overseasBatter,
          defend: overseasBowler,
        },
      }),
    "bat"
  );
  const match = fastForwardInnings(startMatch(ready));
  assert.equal(match.stage, "break");
  assert.ok(match.impactPlayer);
  assert.equal(
    match.impactPlayer!.overseas,
    false,
    "an overseas Impact nominee must not survive with 4 overseas in the XI"
  );
  const incoming = impactIncomingCandidates(match);
  assert.ok(incoming.length > 0);
  assert.ok(incoming.every((p) => !p.overseas));
  assert.deepEqual(
    incoming.map((p) => p.id).sort(),
    [indianPacer.id, indianBatter.id, indianAllRounder.id].sort()
  );
  assert.equal(impactSwapCandidates(match, overseasBatter.id).length, 0);

  const overseasOut = match.homeXI.find(
    (p) => p.overseas && p.role !== "WK"
  )!;
  const blocked = activateImpact(match, overseasOut.id, overseasBatter.id);
  assert.equal(blocked.impactUsed, false);
  assert.ok(blocked.homeXI.some((p) => p.id === overseasOut.id));
  assert.ok(!blocked.homeXI.some((p) => p.id === overseasBatter.id));
  const blockedQueue = requestImpact(
    match,
    overseasOut.id,
    overseasBatter.id
  );
  assert.equal(blockedQueue.impactUsed, false);
  assert.equal(blockedQueue.pendingImpact, null);

  // An Indian substitute remains eligible to replace an overseas XI player.
  assert.ok(
    impactSwapCandidates(match, indianPacer.id).some(
      (p) => p.id === overseasOut.id
    )
  );
  const swapped = activateImpact(match, overseasOut.id, indianPacer.id);
  assert.equal(swapped.impactUsed, true);
  assert.ok(swapped.homeXI.some((p) => p.id === indianPacer.id));
  assert.ok(!swapped.homeXI.some((p) => p.id === overseasOut.id));

  const auto = activateImpact(match, overseasOut.id);
  assert.equal(auto.impactUsed, true);
  const autoSwap = impactSwapForTeam(auto, team);
  assert.ok(autoSwap);
  assert.equal(autoSwap!.incoming.overseas, false);
  assert.ok(
    [indianPacer.id, indianBatter.id, indianAllRounder.id].includes(
      autoSwap!.incoming.id
    )
  );
});

test("engine: with 3 or fewer overseas an overseas substitute can be the Impact Player", () => {
  const team: TeamId = "RR";
  const xi = cpuXIWithMaxOverseas(team, 3);
  assert.ok(overseasCount(xi) <= 3);
  assert.equal(overseasCount(xi), 3);
  const bench = activeSquad(team).filter(
    (p) => !xi.some((x) => x.id === p.id)
  );
  const overseasPick = toMatchPlayer(
    bench.find((p) => p.overseas && p.role !== "WK")!
  );
  const indianSubs = bench
    .filter((p) => !p.overseas)
    .slice(0, 4)
    .map(toMatchPlayer);
  const named = [overseasPick, ...indianSubs];
  const ready = userWonTossMatch(
    (seed) =>
      createMatch({
        fixtureId: `impact-overseas-ok-${seed}`,
        label: "Overseas Impact allowed test",
        homeTeam: team,
        awayTeam: "MI",
        venue: "Sawai Mansingh Stadium",
        userTeam: team,
        homeXI: xi,
        awayXI: pickCpuXI("MI"),
        seed: hashSeed(seed, "impact-overseas-ok"),
        userImpact: overseasPick,
        userSubstitutes: named,
        userImpactPlan: {
          chase: overseasPick,
          defend: overseasPick,
        },
      }),
    "bowl"
  );
  const match = fastForwardInnings(startMatch(ready));
  assert.equal(match.stage, "break");
  assert.ok(
    impactIncomingCandidates(match).some(
      (p) => p.id === overseasPick.id && p.overseas
    )
  );
  const swapPool = impactSwapCandidates(match, overseasPick.id);
  const keeperLocked =
    match.homeXI.filter((p) => p.role === "WK").length === 1 &&
    overseasPick.role !== "WK";
  assert.equal(
    swapPool.length,
    keeperLocked ? match.homeXI.length - 1 : match.homeXI.length
  );
  if (keeperLocked) {
    assert.ok(!swapPool.some((p) => p.role === "WK"));
  }
  assert.ok(swapPool.some((p) => p.overseas));
  assert.ok(swapPool.some((p) => !p.overseas));

  const indianOut = match.homeXI.find((p) => !p.overseas)!;
  const swapped = activateImpact(match, indianOut.id, overseasPick.id);
  assert.equal(swapped.impactUsed, true);
  assert.ok(swapped.homeXI.some((p) => p.id === overseasPick.id));
  assert.ok(!swapped.homeXI.some((p) => p.id === indianOut.id));
  assert.equal(swapped.homeXI.filter((p) => p.overseas).length, 4);

  const overseasOut = match.homeXI.find((p) => p.overseas)!;
  const swappedForOverseas = activateImpact(
    match,
    overseasOut.id,
    overseasPick.id
  );
  assert.equal(swappedForOverseas.impactUsed, true);
  assert.ok(swappedForOverseas.homeXI.some((p) => p.id === overseasPick.id));
  assert.ok(!swappedForOverseas.homeXI.some((p) => p.id === overseasOut.id));
});

test("engine: Impact Player is used once and only from the five named substitutes", () => {
  const team: TeamId = "MI";
  const xi = pickCpuXI(team);
  const bench = activeSquad(team).filter(
    (p) => !xi.some((x) => x.id === p.id)
  );
  const named = bench
    .filter((p) => !p.overseas)
    .slice(0, 5)
    .map(toMatchPlayer);
  const outsider = toMatchPlayer(
    bench.find(
      (p) => !p.overseas && !named.some((n) => n.id === p.id)
    )!
  );
  const ready = userWonTossMatch(
    (seed) =>
      createMatch({
        fixtureId: `impact-named-${seed}`,
        label: "Named substitutes test",
        homeTeam: team,
        awayTeam: "CSK",
        venue: "Wankhede Stadium",
        userTeam: team,
        homeXI: xi,
        awayXI: pickCpuXI("CSK"),
        seed: hashSeed(seed, "impact-named"),
        userImpact: named[0],
        userSubstitutes: named,
      }),
    "bat"
  );
  const live = startMatch(ready);
  const queuedForeign = requestImpact(
    live,
    live.homeXI[0].id,
    outsider.id
  );
  assert.equal(queuedForeign.pendingImpact, null);
  const match = fastForwardInnings(live);
  assert.equal(match.stage, "break");
  const incomingIds = impactIncomingCandidates(match).map((p) => p.id);
  assert.ok(incomingIds.length > 0);
  assert.ok(incomingIds.every((id) => named.some((p) => p.id === id)));
  assert.ok(!incomingIds.includes(outsider.id));

  const outId = match.homeXI.find((p) => p.id !== named[0].id)!.id;
  const blocked = activateImpact(match, outId, outsider.id);
  assert.equal(blocked.impactUsed, false);
  assert.ok(blocked.homeXI.some((p) => p.id === outId));
  assert.ok(!blocked.homeXI.some((p) => p.id === outsider.id));

  const first = activateImpact(match, outId, named[0].id);
  assert.equal(first.impactUsed, true);
  assert.equal(impactSwapForTeam(first, team)?.incoming.id, named[0].id);
  assert.equal(impactSwapForTeam(first, team)?.outgoing?.id, outId);

  const secondIncoming = named.find(
    (p) => p.id !== named[0].id && !first.homeXI.some((x) => x.id === p.id)
  )!;
  const secondOut = first.homeXI.find(
    (p) => p.id !== named[0].id && p.id !== outId
  )!.id;
  const again = activateImpact(first, secondOut, secondIncoming.id);
  assert.equal(again.impactUsed, true);
  assert.deepEqual(
    again.homeXI.map((p) => p.id),
    first.homeXI.map((p) => p.id)
  );
  assert.equal(impactSwapForTeam(again, team)?.incoming.id, named[0].id);
  assert.equal(canActivateImpact(first), false);
});

test("engine: the replaced player takes no further part in the match", () => {
  const team: TeamId = "MI";
  const setup = (decision: "bat" | "bowl") => {
    const xi = pickCpuXI(team);
    const bench = activeSquad(team).filter(
      (p) => !xi.some((x) => x.id === p.id)
    );
    const named = bench
      .filter((p) => !p.overseas)
      .slice(0, 5)
      .map(toMatchPlayer);
    const impact = named[0];
    const ready = userWonTossMatch(
      (seed) =>
        createMatch({
          fixtureId: `impact-replaced-${decision}-${seed}`,
          label: "Replaced player test",
          homeTeam: team,
          awayTeam: "CSK",
          venue: "Wankhede Stadium",
          userTeam: team,
          homeXI: xi,
          awayXI: pickCpuXI("CSK"),
          seed: hashSeed(seed, `impact-replaced-${decision}`),
          userImpact: impact,
          userSubstitutes: named,
        }),
      decision
    );
    const atBreak = fastForwardInnings(startMatch(ready));
    assert.equal(atBreak.stage, "break");
    const outgoing =
      decision === "bowl"
        ? atBreak.homeXI.find((p) => p.role === "BAT" || p.role === "WK")!
        : atBreak.homeXI.find(
            (p) => p.role === "PACE" || p.role === "SPIN"
          )!;
    const swapped = activateImpact(atBreak, outgoing.id, impact.id);
    assert.equal(swapped.impactUsed, true);
    assert.ok(swapped.homeXI.some((p) => p.id === impact.id));
    assert.ok(!swapped.homeXI.some((p) => p.id === outgoing.id));
    assert.equal(impactSwapForTeam(swapped, team)?.outgoing?.id, outgoing.id);
    return { swapped, outgoing, impact, reserve: named[1] };
  };

  // User chases: the replaced player cannot bat in the second innings.
  const chasing = setup("bowl");
  const chase = startSecondInnings(chasing.swapped);
  assert.equal(chase.innings[1].battingTeam, team);
  assert.ok(
    !chase.innings[1].batters.some((b) => b.playerId === chasing.outgoing.id)
  );
  assert.ok(
    chase.innings[1].batters.some((b) => b.playerId === chasing.impact.id)
  );
  assert.ok(
    !availableBatters(chase).some((b) => b.playerId === chasing.outgoing.id)
  );
  const chaseDone = fastForwardInnings(chase);
  assert.equal(chaseDone.stage, "complete");
  assert.ok(
    !chaseDone.innings[1].batters.some(
      (b) => b.playerId === chasing.outgoing.id
    )
  );
  assert.ok(
    !superOverBattingOptions(chasing.swapped, team).some(
      (p) => p.id === chasing.outgoing.id
    )
  );
  assert.ok(
    superOverBattingOptions(chasing.swapped, team).some(
      (p) => p.id === chasing.impact.id
    )
  );

  // User defends: the replaced player cannot bowl or field in the second innings.
  const defending = setup("bat");
  const defence = startSecondInnings(defending.swapped);
  assert.equal(defence.innings[1].bowlingTeam, team);
  assert.ok(
    !eligibleBowlers(defence).some((p) => p.id === defending.outgoing.id)
  );
  assert.ok(!bowlerPickerPlayers(defence).some((p) => p.id === defending.outgoing.id));
  assert.ok(
    !superOverBowlerOptions(defending.swapped, team).some(
      (p) => p.id === defending.outgoing.id
    )
  );
  const defenceDone = fastForwardInnings(defence);
  assert.equal(defenceDone.stage, "complete");
  assert.ok(
    !defenceDone.innings[1].bowlers.some(
      (b) => b.playerId === defending.outgoing.id
    )
  );
});

test("engine: replacing the bowler due to start the next over removes him from the attack", () => {
  const team: TeamId = "MI";
  const xi = pickCpuXI(team);
  const bench = activeSquad(team).filter(
    (p) => !xi.some((x) => x.id === p.id)
  );
  const named = bench
    .filter((p) => !p.overseas)
    .slice(0, 5)
    .map(toMatchPlayer);
  const impact = named[0];
  const ready = userWonTossMatch(
    (seed) =>
      createMatch({
        fixtureId: `impact-bowler-${seed}`,
        label: "Replaced bowler test",
        homeTeam: team,
        awayTeam: "CSK",
        venue: "Wankhede Stadium",
        userTeam: team,
        homeXI: xi,
        awayXI: pickCpuXI("CSK"),
        seed: hashSeed(seed, "impact-bowler"),
        userImpact: impact,
        userSubstitutes: named,
      }),
    "bat"
  );
  const atBreak = fastForwardInnings(startMatch(ready));
  assert.equal(atBreak.stage, "break");
  const atStart = startSecondInnings(atBreak);
  assert.equal(atStart.innings[1].bowlingTeam, team);
  const withAuto = setAutoBowler(atStart, true);
  const scheduledBowler = withAuto.innings[1].currentBowlerId;
  assert.ok(scheduledBowler);
  assert.ok(withAuto.homeXI.some((p) => p.id === scheduledBowler));
  const swapped = activateImpact(withAuto, scheduledBowler!, impact.id);
  assert.equal(swapped.impactUsed, true);
  assert.ok(!swapped.homeXI.some((p) => p.id === scheduledBowler));
  assert.notEqual(swapped.innings[1].currentBowlerId, scheduledBowler);
  assert.ok(
    !swapped.innings[1].bowlers.some(
      (b) => b.playerId === scheduledBowler
    )
  );
  const bowled = bowlNextBallAuto(swapped);
  assert.equal(bowled.stage, "live");
  assert.ok(bowled.innings[1].balls >= 1);
  assert.notEqual(bowled.innings[1].currentBowlerId, scheduledBowler);
  assert.ok(
    bowled.homeXI.some((p) => p.id === bowled.innings[1].currentBowlerId)
  );
  assert.ok(
    !bowled.innings[1].bowlers.some(
      (b) => b.playerId === scheduledBowler
    )
  );
});

test("engine: opponent Impact Player obeys the four-overseas rule", () => {
  const userTeam: TeamId = "RR";
  const opponent: TeamId = "MI";
  const opponentXI = pickCpuXI(opponent);
  assert.equal(overseasCount(opponentXI), 4);
  const bench = activeSquad(opponent).filter(
    (p) => !opponentXI.some((x) => x.id === p.id)
  );
  const overseasBatter = toMatchPlayer(
    bench.find((p) => p.overseas && (p.role === "BAT" || p.role === "WK"))!
  );
  const overseasBowler = toMatchPlayer(
    bench.find(
      (p) =>
        p.overseas && (p.role === "PACE" || p.role === "SPIN" || p.role === "AR")
    )!
  );
  const indianSubs = bench
    .filter((p) => !p.overseas)
    .slice(0, 3)
    .map(toMatchPlayer);
  assert.ok(indianSubs.length === 3);
  const named = [overseasBatter, overseasBowler, ...indianSubs];

  for (const decision of ["bat", "bowl"] as const) {
    const ready = userWonTossMatch(
      (seed) =>
        createMatch({
          fixtureId: `opp-impact-os-${decision}-${seed}`,
          label: "Opponent overseas Impact test",
          homeTeam: opponent,
          awayTeam: userTeam,
          venue: "Wankhede Stadium",
          userTeam,
          homeXI: opponentXI,
          awayXI: pickCpuXI(userTeam),
          seed: hashSeed(seed, `opp-impact-os-${decision}`),
          opponentImpact: overseasBatter,
          opponentSubstitutes: named,
          opponentImpactPlan: {
            chase: overseasBatter,
            defend: overseasBowler,
          },
        }),
      decision
    );
    assert.equal(ready.stage, "ready");
    assert.ok(ready.opponentImpactPlayer);
    assert.equal(ready.opponentImpactPlayer!.overseas, false);
    assert.ok(indianSubs.some((p) => p.id === ready.opponentImpactPlayer!.id));
    const broken = fastForwardInnings(startMatch(ready));
    assert.equal(broken.stage, "break");
    const live = startSecondInnings(broken);
    assert.equal(live.opponentImpactUsed, true);
    assert.ok(live.opponentImpactPlayer);
    assert.equal(live.opponentImpactPlayer!.overseas, false);
    assert.ok(indianSubs.some((p) => p.id === live.opponentImpactPlayer!.id));
    assert.ok(live.homeXI.some((p) => p.id === live.opponentImpactPlayer!.id));
    const outgoing = broken.homeXI.find(
      (p) => !live.homeXI.some((x) => x.id === p.id)
    );
    assert.ok(outgoing);
    assert.ok(!live.homeXI.some((p) => p.id === outgoing!.id));
    assert.equal(live.homeXI.length, 11);
    assert.ok(live.homeXI.filter((p) => p.overseas).length <= 4);
    assert.ok(
      !live.homeXI.some(
        (p) => p.id === overseasBatter.id || p.id === overseasBowler.id
      )
    );
  }

  // All-overseas substitutes are blocked for a 4-overseas opponent XI: with
  // no eligible Indian substitute named, the opponent cannot use Impact.
  const blockedReady = userWonTossMatch(
    (seed) =>
      createMatch({
        fixtureId: `opp-impact-blocked-${seed}`,
        label: "Opponent blocked Impact test",
        homeTeam: opponent,
        awayTeam: userTeam,
        venue: "Wankhede Stadium",
        userTeam,
        homeXI: opponentXI,
        awayXI: pickCpuXI(userTeam),
        seed: hashSeed(seed, "opp-impact-blocked"),
        opponentImpact: overseasBatter,
        opponentSubstitutes: [overseasBatter, overseasBowler],
        opponentImpactPlan: {
          chase: overseasBatter,
          defend: overseasBowler,
        },
      }),
    "bat"
  );
  assert.equal(blockedReady.opponentImpactPlayer, null);
  const blockedBreak = fastForwardInnings(startMatch(blockedReady));
  const blockedLive = startSecondInnings(blockedBreak);
  assert.equal(blockedLive.opponentImpactUsed, false);
  assert.equal(blockedLive.opponentImpactPlayer, null);
  assert.ok(
    blockedLive.homeXI.every(
      (p) => p.id !== overseasBatter.id && p.id !== overseasBowler.id
    )
  );
});

test("engine: impact bowler replaces a batter when defending and joins the bowling options", () => {
  let found: MatchState | null = null;
  let impactMp: MatchPlayer | null = null;
  for (let seed = 1; seed < 120 && !found; seed++) {
    const base = buildMatch("KKR", "DC", seed, "KKR");
    const tossed = callToss(base, "tails");
    if (!tossed.toss.userWon) continue;
    const xi = pickCpuXI("KKR");
    const bench = activeSquad("KKR").filter(
      (p) =>
        !xi.some((x) => x.id === p.id) &&
        (p.role === "PACE" || p.role === "SPIN" || p.role === "AR")
    );
    const pick = [...bench].sort(
      (a, b) =>
        Number(a.overseas) - Number(b.overseas) ||
        playerRating(b) - playerRating(a) ||
        a.name.localeCompare(b.name)
    )[0];
    if (!pick) continue;
    impactMp = {
      id: pick.id,
      name: pick.name,
      role: pick.role,
      rating: 82,
      price: pick.price,
      overseas: pick.overseas,
      country: pick.country,
    };
    const withImpact = createMatch({
      fixtureId: `impact-bowl-${seed}`,
      label: "Impact bowl test",
      homeTeam: "KKR",
      awayTeam: "DC",
      venue: "Eden Gardens",
      userTeam: "KKR",
      homeXI: tossed.homeXI,
      awayXI: tossed.awayXI,
      seed: hashSeed(seed, "impact-bowl"),
      userImpact: impactMp,
    });
    found = { ...withImpact, rngState: tossed.rngState, toss: tossed.toss };
  }
  assert.ok(found && impactMp);
  // Batting first = defending: the Impact Player must be a bowler. He can be
  // used in either innings, though this test keeps him until the break.
  let m = chooseTossDecision(found!, "bat");
  m = startMatch(m);
  assert.equal(m.stage, "live");
  assert.equal(m.innings[0].battingTeam, "KKR");
  assert.equal(m.impactPlayer?.id, impactMp!.id);
  assert.equal(m.impactPlayer?.role, impactMp!.role);
  assert.equal(canActivateImpact(m), true);
  assert.equal(m.impactUsed, false);
  m = toSecondInningsBreak(m);
  assert.equal(m.stage, "break");
  assert.equal(canActivateImpact(m), true);
  const swapPool = impactSwapCandidates(m);
  assert.ok(swapPool.length > 0);
  const defaultOut = defaultImpactReplaceId(m);
  const defaultOutPlayer = m.homeXI.find((p) => p.id === defaultOut);
  assert.ok(defaultOutPlayer);
  if (
    swapPool.some((p) => p.role === "BAT" || p.role === "WK")
  ) {
    // Specialist batters are preferred over all-rounders as the outgoing player.
    assert.ok(
      defaultOutPlayer!.role === "BAT" || defaultOutPlayer!.role === "WK"
    );
  }
  const xiBefore = m.homeXI.map((p) => p.id);
  m = activateImpact(m);
  assert.equal(m.impactUsed, true);
  assert.equal(m.homeXI.length, 11);
  const impactId = impactMp!.id;
  assert.ok(m.homeXI.some((p) => p.id === impactId));
  assert.equal(m.homeXI.filter((p) => xiBefore.includes(p.id)).length, 10);
  assert.ok(!m.homeXI.some((p) => p.id === defaultOut));

  m = startSecondInnings(m);
  assert.equal(m.stage, "live");
  assert.equal(m.innings[1].bowlingTeam, "KKR");
  assert.equal(m.awaitingBowler, true);
  const pool = eligibleBowlers(m);
  assert.ok(pool.some((p) => p.id === impactId), "impact bowler should be selectable");
  m = selectBowler(m, impactId);
  assert.equal(m.innings[1].currentBowlerId, impactId);
  const afterBall = bowlNextBall(m);
  assert.ok(afterBall.innings[1].bowlers.some((b) => b.playerId === impactId));
});

test("engine: unused impact player auto-swaps in when the 2nd innings starts", () => {
  let match: MatchState | null = null;
  let impactMp: {
    id: string;
    name: string;
    role: ReturnType<typeof pickCpuXI>[number]["role"];
    rating: number;
    price: number;
    overseas: boolean;
    country: string;
  } | null = null;
  for (let seed = 1; seed < 80 && !match; seed++) {
    const base = buildMatch("MI", "CSK", seed, "MI");
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    const xi = pickCpuXI("MI");
    const benchPool = activeSquad("MI").filter((p) => !xi.some((x) => x.id === p.id));
    const impactPick =
      benchPool.find((p) => !p.overseas && (p.role === "PACE" || p.role === "SPIN" || p.role === "AR")) ??
      benchPool.find((p) => p.role === "PACE" || p.role === "SPIN" || p.role === "AR");
    if (!impactPick) continue;
    impactMp = {
      id: impactPick.id,
      name: impactPick.name,
      role: impactPick.role,
      rating: 84,
      price: impactPick.price,
      overseas: impactPick.overseas,
      country: impactPick.country,
    };
    match = createMatch({
      fixtureId: `impact-break-${seed}`,
      label: "Impact break test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: xi,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "impact-break"),
      userImpact: impactMp,
    });
    match = { ...tossed, homeXI: match.homeXI, awayXI: match.awayXI, impactPlayer: match.impactPlayer };
  }
  assert.ok(match && impactMp);
  match = chooseTossDecision(match!, "bat");
  match = startMatch(match);
  assert.equal(match.impactUsed, false);
  let guard = 0;
  while (match.stage === "live" && guard < 400) {
    match = bowlNextBall(match);
    guard += 1;
  }
  assert.equal(match.stage, "break");
  assert.equal(match.impactUsed, false);
  assert.equal(canActivateImpact(match), true);
  const candidates = impactSwapCandidates(match);
  assert.ok(candidates.length > 0);
  const keeperLocked =
    match.homeXI.filter((p) => p.role === "WK").length === 1 &&
    impactMp!.role !== "WK";
  assert.equal(
    candidates.length,
    keeperLocked ? match.homeXI.length - 1 : match.homeXI.length
  );
  if (keeperLocked) {
    assert.ok(!candidates.some((p) => p.role === "WK"));
  }
  const chosen = candidates.find((p) => p.role === "BAT") ?? candidates[0];
  const manual = activateImpact(match, chosen.id);
  assert.equal(manual.impactUsed, true);
  assert.ok(manual.homeXI.some((p) => p.id === impactMp!.id));
  assert.ok(!manual.homeXI.some((p) => p.id === chosen.id));
  const afterManual = startSecondInnings(manual);
  assert.equal(afterManual.impactUsed, true);
  assert.ok(afterManual.homeXI.some((p) => p.id === impactMp!.id));

  const second = startSecondInnings(match);
  assert.equal(second.stage, "live");
  assert.equal(second.currentInnings, 1);
  assert.equal(second.impactUsed, false);
  assert.equal(canActivateImpact(second), true);
  const auto = fastForwardInnings(second);
  assert.equal(auto.stage, "complete");
  assert.equal(auto.impactUsed, true);
  assert.ok(auto.homeXI.some((p) => p.id === impactMp!.id));
  assert.equal(auto.homeXI.length, 11);
  const autoOut = defaultImpactReplaceId(second);
  assert.ok(autoOut);
  const autoOutPlayer = second.homeXI.find((p) => p.id === autoOut);
  assert.ok(autoOutPlayer);
  assert.ok(!auto.homeXI.some((p) => p.id === autoOut));
  assert.equal(second.innings[1].bowlingTeam, "MI");
  const activated = activateImpact(second);
  const pool = eligibleBowlers(activated);
  assert.ok(
    pool.some((p) => p.id === impactMp!.id),
    "impact bowler should be in the second-innings bowling options"
  );
});

test("engine: CPU opponent holds the defending bowler until the second innings", () => {
  const opponent = "CSK" as const;
  const opponentXI = pickCpuXI(opponent);
  const opponentPlan = impactPlanFor(opponent, opponentXI);
  assert.ok(opponentPlan.chase && opponentPlan.defend);
  const defendBowler = opponentPlan.defend!;
  const chaseBatter = opponentPlan.chase!;
  assert.equal(impactRoleFitsScenario(defendBowler.role, "defend"), true);
  assert.equal(impactRoleFitsScenario(defendBowler.role, "chase"), false);
  assert.equal(impactRoleFitsScenario(chaseBatter.role, "chase"), true);
  assert.equal(impactRoleFitsScenario(chaseBatter.role, "defend"), false);

  // Make the user win the toss and bowl, so the opponent bats first.
  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const trial = createMatch({
      fixtureId: "opp-impact-defend",
      label: "Opponent impact defend test",
      homeTeam: opponent,
      awayTeam: "MI",
      venue: "Chepauk",
      userTeam: "MI",
      homeXI: opponentXI,
      awayXI: pickCpuXI("MI"),
      seed: hashSeed(seed, "opp-impact-defend"),
      opponentImpactPlan: opponentPlan,
    });
    const tossed = callToss(trial, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bowl");
  }
  assert.ok(match);
  assert.equal(match!.impactPlayer, null);
  assert.equal(match!.opponentImpactPlayer?.id, defendBowler.id);
  assert.equal(match!.opponentImpactUsed, false);
  assert.ok(!match!.homeXI.some((p) => p.id === defendBowler.id));

  const live = startMatch(match!);
  assert.equal(live.stage, "live");
  assert.equal(live.innings[0].battingTeam, opponent);
  assert.equal(live.innings[0].bowlingTeam, "MI");
  assert.equal(
    live.opponentImpactUsed,
    false,
    "batting first keeps the extra batter for the first innings"
  );
  assert.ok(!live.homeXI.some((p) => p.id === defendBowler.id));

  const atBreak = fastForwardInnings(live);
  assert.equal(atBreak.stage, "break");
  assert.equal(atBreak.opponentImpactUsed, false);

  const defence = startSecondInnings(atBreak);
  assert.equal(defence.stage, "live");
  assert.equal(defence.innings[1].bowlingTeam, opponent);
  assert.equal(defence.opponentImpactUsed, true);
  assert.equal(defence.opponentImpactPlayer?.id, defendBowler.id);
  assert.equal(defence.homeXI.length, 11);
  assert.ok(defence.homeXI.some((p) => p.id === defendBowler.id));
  assert.ok(!defence.homeXI.some((p) => p.id === chaseBatter.id));
  const replacedPlayer = opponentXI.find(
    (p) => !defence.homeXI.some((x) => x.id === p.id)
  );
  assert.ok(replacedPlayer);
  assert.ok(
    replacementRoleFitsScenario(replacedPlayer!.role, "defend"),
    "the outgoing player should be a batter, not a bowler"
  );
  assert.ok(
    defence.commentary.some(
      (e) => e.kind === "impact" && e.text.includes(defendBowler.name)
    )
  );

  const done = fastSimMatch(defence);
  assert.equal(done.stage, "complete");
  assert.equal(done.opponentImpactUsed, true);
  assert.ok(done.homeXI.some((p) => p.id === defendBowler.id));
});

test("engine: CPU opponent holds a chasing batter back until its chase begins", () => {
  const opponent = "CSK" as const;
  const opponentXI = pickCpuXI(opponent);
  const opponentPlan = impactPlanFor(opponent, opponentXI);
  assert.ok(opponentPlan.chase && opponentPlan.defend);
  const chaseBatter = opponentPlan.chase!;
  const defendBowler = opponentPlan.defend!;

  // Make the user win the toss and bat, so the opponent bowls first and chases.
  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const trial = createMatch({
      fixtureId: "opp-impact-chase",
      label: "Opponent impact chase test",
      homeTeam: opponent,
      awayTeam: "MI",
      venue: "Chepauk",
      userTeam: "MI",
      homeXI: opponentXI,
      awayXI: pickCpuXI("MI"),
      seed: hashSeed(seed, "opp-impact-chase"),
      opponentImpactPlan: opponentPlan,
    });
    const tossed = callToss(trial, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bat");
  }
  assert.ok(match);
  assert.equal(match!.opponentImpactPlayer?.id, chaseBatter.id);
  assert.equal(match!.opponentImpactUsed, false);

  const live = startMatch(match!);
  assert.equal(live.stage, "live");
  assert.equal(live.innings[0].battingTeam, "MI");
  assert.equal(live.innings[0].bowlingTeam, opponent);
  assert.equal(
    live.opponentImpactUsed,
    false,
    "chasing side keeps its full attack for the first innings"
  );
  assert.ok(!live.homeXI.some((p) => p.id === chaseBatter.id));

  const atBreak = fastForwardInnings(live);
  assert.equal(atBreak.stage, "break");
  assert.equal(atBreak.opponentImpactUsed, false);

  const chase = startSecondInnings(atBreak);
  assert.equal(chase.stage, "live");
  assert.equal(chase.innings[1].battingTeam, opponent);
  assert.equal(chase.opponentImpactUsed, true);
  assert.equal(chase.opponentImpactPlayer?.id, chaseBatter.id);
  assert.equal(chase.homeXI.length, 11);
  assert.ok(chase.homeXI.some((p) => p.id === chaseBatter.id));
  assert.ok(!chase.homeXI.some((p) => p.id === defendBowler.id));
  const card = chase.innings[1].batters.find(
    (b) => b.playerId === chaseBatter.id
  );
  assert.ok(card, "impact batter should enter the chase batting order");
  assert.equal(card!.batted, false);
  assert.equal(chase.innings[1].batters.length, 11);
  const impactSlot = chase.homeXI.findIndex((p) => p.id === chaseBatter.id);
  assert.ok(impactSlot >= 2);
  assert.ok(
    impactSlot < 8,
    "opponent batting Impact Player should not inherit a tail-end slot"
  );
  const replacedPlayer = opponentXI.find(
    (p) => !chase.homeXI.some((x) => x.id === p.id)
  );
  assert.ok(replacedPlayer);
  assert.ok(
    replacementRoleFitsScenario(replacedPlayer!.role, "chase"),
    "the outgoing player should be a bowler, not a batter"
  );
  assert.ok(
    chase.commentary.some(
      (e) => e.kind === "impact" && e.text.includes(chaseBatter.name)
    )
  );

  const done = fastForwardInnings(chase);
  assert.equal(done.stage, "complete");
  assert.ok(done.result);
  assert.equal(done.opponentImpactUsed, true);
  assert.ok(done.homeXI.some((p) => p.id === chaseBatter.id));
});

test("engine: user chasing brings in a batting Impact Player for a bowler", () => {
  const userXI = pickCpuXI("MI");
  const plan = impactPlanFor("MI", userXI);
  assert.ok(plan.chase && plan.defend);
  const chaseBatter = plan.chase!;
  const defendBowler = plan.defend!;
  assert.equal(impactRoleFitsScenario(chaseBatter.role, "chase"), true);
  assert.equal(impactRoleFitsScenario(chaseBatter.role, "defend"), false);
  assert.equal(impactRoleFitsScenario(defendBowler.role, "defend"), true);
  assert.equal(impactRoleFitsScenario(defendBowler.role, "chase"), false);

  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const base = createMatch({
      fixtureId: "user-plan-chase",
      label: "User plan chase test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: userXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "user-plan-chase"),
      userImpactPlan: plan,
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bowl");
  }
  assert.ok(match);
  assert.equal(match!.impactPlayer?.id, chaseBatter.id);
  assert.equal(match!.impactPlayer?.role, chaseBatter.role);
  assert.equal(match!.impactUsed, false);
  assert.equal(match!.opponentImpactPlayer, null);

  const live = startMatch(match!);
  assert.equal(live.stage, "live");
  assert.equal(live.innings[0].battingTeam, "CSK");
  assert.equal(live.innings[0].bowlingTeam, "MI");
  assert.equal(live.awaitingBowler, true);
  assert.equal(canActivateImpact(live), true);
  assert.equal(live.impactUsed, false);
  const atBreak = fastForwardInnings(live);
  assert.equal(atBreak.stage, "break");
  assert.equal(canActivateImpact(atBreak), true);
  const candidates = impactSwapCandidates(atBreak);
  assert.ok(candidates.length > 0);
  const defaultOut = defaultImpactReplaceId(atBreak);
  assert.ok(defaultOut);
  const defaultOutPlayer = atBreak.homeXI.find((p) => p.id === defaultOut);
  assert.ok(defaultOutPlayer);
  if (candidates.some((p) => p.role === "PACE" || p.role === "SPIN")) {
    // Specialist bowlers are preferred outgoing players over all-rounders.
    assert.ok(
      defaultOutPlayer!.role === "PACE" || defaultOutPlayer!.role === "SPIN"
    );
  }
  const beforeXI = atBreak.homeXI.map((p) => ({ ...p }));
  const activated = activateImpact(atBreak);
  assert.equal(activated.impactUsed, true);
  assert.equal(activated.homeXI.length, 11);
  assert.ok(activated.homeXI.some((p) => p.id === chaseBatter.id));
  const replaced = beforeXI.find(
    (p) => !activated.homeXI.some((x) => x.id === p.id)
  );
  assert.ok(replaced);
  assert.equal(replaced!.id, defaultOut);

  // The user bats second: the Impact batter takes a batting slot, not the
  // replaced bowler's No. 9–11 place.
  const impactSlot = activated.homeXI.findIndex((p) => p.id === chaseBatter.id);
  assert.ok(impactSlot >= 2, "Impact batter should not open unless needed");
  assert.ok(
    impactSlot < 8,
    "a batting Impact Player should not inherit a tail-end bowling slot"
  );
  const chase = startSecondInnings(activated);
  assert.equal(chase.stage, "live");
  assert.equal(chase.innings[1].battingTeam, "MI");
  assert.equal(chase.impactUsed, true);
  assert.equal(chase.innings[1].batters[impactSlot]?.playerId, chaseBatter.id);
  assert.ok(
    chase.innings[1].batters.some((b) => b.playerId === chaseBatter.id)
  );
  assert.ok(!chase.homeXI.some((p) => p.id === replaced!.id));
});

test("engine: chasing Impact batter does not inherit No. 11 after a bowler is swapped", () => {
  const userXI = pickCpuXI("MI");
  const plan = impactPlanFor("MI", userXI);
  assert.ok(plan.chase);
  const chaseBatter = plan.chase!;
  const tailBowler = [...userXI]
    .reverse()
    .find((p) => p.role === "PACE" || p.role === "SPIN");
  assert.ok(tailBowler);
  assert.ok(userXI.findIndex((p) => p.id === tailBowler!.id) >= 8);

  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const base = createMatch({
      fixtureId: "impact-batting-slot",
      label: "Impact batting slot test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: userXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "impact-batting-slot"),
      userImpactPlan: plan,
      userSubstitutes: [chaseBatter],
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bowl");
  }
  assert.ok(match);
  const live = startMatch(match!);
  const atBreak = fastForwardInnings(live);
  assert.equal(atBreak.stage, "break");
  assert.equal(canActivateImpact(atBreak), true);
  const swapped = activateImpact(atBreak, tailBowler!.id, chaseBatter.id);
  assert.equal(swapped.impactUsed, true);
  assert.ok(!swapped.homeXI.some((p) => p.id === tailBowler!.id));
  const slot = swapped.homeXI.findIndex((p) => p.id === chaseBatter.id);
  assert.ok(slot >= 2);
  assert.ok(slot <= 7, `Impact batter batted at ${slot + 1}, expected a batting slot`);
  assert.notEqual(slot, 10);
  const chase = startSecondInnings(swapped);
  assert.equal(chase.innings[1].batters[slot]?.playerId, chaseBatter.id);
  assert.notEqual(chase.innings[1].batters[10]?.playerId, chaseBatter.id);
});

test("engine: Impact batter replacing No. 11 does not stay at No. 11 after batting first", () => {
  const userXI = pickCpuXI("MI");
  const tailBowler = [...userXI]
    .reverse()
    .find((p) => p.role === "PACE" || p.role === "SPIN");
  assert.ok(tailBowler);
  const impactBatter =
    activeSquad("MI")
      .filter((p) => !userXI.some((x) => x.id === p.id))
      .map(toMatchPlayer)
      .find(
        (p) =>
          p.role === "BAT" &&
          // The best XI can already carry four overseas players; pick an
          // Indian bench batter so the Impact swap is legal.
          !p.overseas
      ) ?? null;
  assert.ok(impactBatter);
  assert.ok(tailBowler.role === "PACE" || tailBowler.role === "SPIN");

  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const base = createMatch({
      fixtureId: "impact-bat-first-slot",
      label: "Impact bat-first slot test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: userXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "impact-bat-first-slot"),
      userImpact: impactBatter!,
      userSubstitutes: [impactBatter!],
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bat");
  }
  assert.ok(match);
  const atBreak = fastForwardInnings(startMatch(match!));
  assert.equal(atBreak.stage, "break");
  const swapped = activateImpact(atBreak, tailBowler.id, impactBatter!.id);
  const slot = swapped.homeXI.findIndex((p) => p.id === impactBatter!.id);
  assert.ok(slot >= 0);
  assert.notEqual(slot, 10, "Impact batter should not inherit the No. 11 bowling slot");
  assert.ok(
    slot <= 7,
    `Impact batter batted at ${slot + 1}, expected a batting slot`
  );
});

test("lineup: backup batters listed after the tail keep a batting band", () => {
  const kushagra = activeSquad("GT").find((p) => p.name === "Kumar Kushagra");
  const phillips = activeSquad("GT").find((p) => p.name === "Glenn Phillips");
  assert.ok(kushagra && phillips);
  assert.equal(kushagra!.role, "WK");
  assert.equal(phillips!.role, "BAT");
  assert.equal(battingBandFor("GT", kushagra!), "middle");
  assert.equal(battingBandFor("GT", phillips!), "middle");
});

test("engine: GT chase Impact batter listed after the tail does not bat at No. 11", () => {
  const opponent = "GT" as const;
  const opponentXI = pickCpuXI(opponent);
  const opponentPlan = impactPlanFor(opponent, opponentXI);
  assert.ok(opponentPlan.chase);
  const chaseBatter = opponentPlan.chase!;
  assert.notEqual(chaseBatter.role, "WK");
  assert.equal(battingBandFor(opponent, chaseBatter), "middle");

  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const trial = createMatch({
      fixtureId: "gt-impact-chase-slot",
      label: "GT Impact chase slot test",
      homeTeam: opponent,
      awayTeam: "MI",
      venue: "Narendra Modi Stadium",
      userTeam: "MI",
      homeXI: opponentXI,
      awayXI: pickCpuXI("MI"),
      seed: hashSeed(seed, "gt-impact-chase-slot"),
      opponentImpactPlan: opponentPlan,
    });
    const tossed = callToss(trial, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bat");
  }
  assert.ok(match);
  const chase = startSecondInnings(fastForwardInnings(startMatch(match!)));
  assert.equal(chase.opponentImpactUsed, true);
  assert.equal(chase.opponentImpactPlayer?.id, chaseBatter.id);
  const impactSlot = chase.homeXI.findIndex((p) => p.id === chaseBatter.id);
  assert.ok(impactSlot >= 2, "Impact batter should not open unless needed");
  assert.ok(
    impactSlot <= 7,
    `GT Impact batter batted at ${impactSlot + 1}, expected a batting slot`
  );
  assert.notEqual(
    chase.innings[1].batters[10]?.playerId,
    chaseBatter.id,
    "GT Impact batter should not stay at No. 11"
  );
  assert.equal(chase.innings[1].batters[impactSlot]?.playerId, chaseBatter.id);
});

test("engine: user chase Impact batter listed after the tail takes a batting slot", () => {
  const userXI = pickCpuXI("GT");
  const kushagra = toMatchPlayer(
    activeSquad("GT").find(
      (p) =>
        !userXI.some((x) => x.id === p.id) &&
        (p.role === "BAT" || p.role === "AR") &&
        !p.overseas
    )!
  );
  const tailBowler = [...userXI]
    .reverse()
    .find((p) => p.role === "PACE" || p.role === "SPIN");
  assert.ok(tailBowler);
  assert.ok(!userXI.some((p) => p.id === kushagra.id));

  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const base = createMatch({
      fixtureId: "gt-user-impact-chase-slot",
      label: "GT user Impact chase slot test",
      homeTeam: "GT",
      awayTeam: "MI",
      venue: "Narendra Modi Stadium",
      userTeam: "GT",
      homeXI: userXI,
      awayXI: pickCpuXI("MI"),
      seed: hashSeed(seed, "gt-user-impact-chase-slot"),
      userImpact: kushagra,
      userSubstitutes: [kushagra],
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bowl");
  }
  assert.ok(match);
  const atBreak = fastForwardInnings(startMatch(match!));
  const swapped = activateImpact(atBreak, tailBowler!.id, kushagra.id);
  const slot = swapped.homeXI.findIndex((p) => p.id === kushagra.id);
  assert.ok(slot >= 2);
  assert.ok(
    slot <= 7,
    `Phillips batted at ${slot + 1}, expected a batting slot`
  );
  assert.notEqual(slot, 10);
  const chase = startSecondInnings(swapped);
  assert.equal(chase.innings[1].batters[slot]?.playerId, kushagra.id);
  assert.notEqual(chase.innings[1].batters[10]?.playerId, kushagra.id);
});

test("engine: Impact opener bats at 3 when two openers are already in", () => {
  const fullXI = pickCpuXI("RCB");
  const padikkal = toMatchPlayer(
    activeSquad("RCB").find((p) => p.name === "Devdutt Padikkal")!
  );
  const filler = activeSquad("RCB")
    .map(toMatchPlayer)
    .find(
      (p) =>
        p.id !== padikkal.id &&
        !p.overseas &&
        !fullXI.some((x) => x.id === p.id) &&
        battingBandFor("RCB", p) !== "opener" &&
        (p.role === "PACE" || p.role === "SPIN")
    );
  assert.ok(filler);
  const userXI = fullXI.some((p) => p.id === padikkal.id)
    ? [...fullXI.filter((p) => p.id !== padikkal.id), filler!]
    : fullXI;
  const tailBowler = userXI[userXI.length - 1];
  assert.equal(userXI.length, 11);
  assert.ok(!userXI.some((p) => p.id === padikkal.id));
  assert.equal(battingBandFor("RCB", padikkal), "opener");
  assert.equal(battingBandFor("RCB", userXI[0]), "opener");
  assert.equal(battingBandFor("RCB", userXI[1]), "opener");

  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const base = createMatch({
      fixtureId: "impact-opener-slot",
      label: "Impact opener slot test",
      homeTeam: "RCB",
      awayTeam: "CSK",
      venue: "M. Chinnaswamy Stadium",
      userTeam: "RCB",
      homeXI: userXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "impact-opener-slot"),
      userImpact: padikkal,
      userSubstitutes: [padikkal],
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bowl");
  }
  assert.ok(match);
  const atBreak = fastForwardInnings(startMatch(match!));
  const swapped = activateImpact(atBreak, tailBowler.id, padikkal.id);
  assert.equal(swapped.homeXI[0].name, userXI[0].name);
  assert.equal(swapped.homeXI[1].name, userXI[1].name);
  assert.equal(swapped.homeXI[2].id, padikkal.id);
});

test("engine: middle-order and lower-middle Impact Players keep those bands", () => {
  const fullXI = pickCpuXI("MI");
  const tilak = fullXI.find((p) => p.name === "Tilak Varma");
  const rutherford = toMatchPlayer(
    activeSquad("MI").find((p) => p.name === "Sherfane Rutherford")!
  );
  assert.ok(tilak && rutherford);
  assert.equal(battingBandFor("MI", tilak!), "middle");
  assert.equal(battingBandFor("MI", rutherford!), "lowerMiddle");

  const xiWithoutTilak = fullXI.filter((p) => p.id !== tilak!.id);
  const benchFiller = toMatchPlayer(
    activeSquad("MI").find((p) => p.name === "Raj Angad Bawa")!
  );
  const middleXI = [...xiWithoutTilak, benchFiller];
  const tailBowler = middleXI.find((p) => p.role === "PACE" || p.role === "SPIN")!;

  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const base = createMatch({
      fixtureId: "impact-middle-slot",
      label: "Impact middle slot test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: middleXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "impact-middle-slot"),
      userImpact: tilak,
      userSubstitutes: [tilak!],
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bowl");
  }
  assert.ok(match);
  const atBreak = fastForwardInnings(startMatch(match!));
  const swapped = activateImpact(atBreak, tailBowler.id, tilak!.id);
  const tilakSlot = swapped.homeXI.findIndex((p) => p.id === tilak!.id);
  assert.ok(tilakSlot >= 2 && tilakSlot <= 4, `Tilak batted at ${tilakSlot + 1}`);
  assert.equal(battingBandFor("MI", swapped.homeXI[0]), "opener");
  assert.equal(battingBandFor("MI", swapped.homeXI[1]), "opener");

  const lowerXI = fullXI.filter((p) => p.id !== rutherford!.id);
  if (lowerXI.length < fullXI.length) {
    lowerXI.push(benchFiller);
  }
  // Rutherford is overseas; keep the XI at three or fewer overseas so he is
  // an eligible Impact Player under the overseas rule.
  if (overseasCount(lowerXI) >= IMPACT_RULES.maxOverseasOnField) {
    const overseasIdx = lowerXI.findIndex((p) => p.overseas && p.role !== "WK");
    const indianBench = activeSquad("MI").find(
      (p) =>
        !p.overseas &&
        p.role !== "WK" &&
        !lowerXI.some((x) => x.id === p.id)
    );
    assert.ok(overseasIdx >= 0 && indianBench);
    lowerXI[overseasIdx] = toMatchPlayer(indianBench!);
  }
  assert.ok(overseasCount(lowerXI) <= 3);
  assert.equal(impactPlayerAllowed(lowerXI, rutherford), true);
  const lowerTail = [...lowerXI]
    .reverse()
    .find((p) => p.role === "PACE" || p.role === "SPIN")!;
  let lowerMatch: MatchState | null = null;
  for (let seed = 1; seed < 100 && !lowerMatch; seed++) {
    const base = createMatch({
      fixtureId: "impact-lower-middle-slot",
      label: "Impact lower middle slot test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: lowerXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "impact-lower-middle-slot"),
      userImpact: rutherford,
      userSubstitutes: [rutherford!],
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    lowerMatch = chooseTossDecision(tossed, "bowl");
  }
  assert.ok(lowerMatch);
  const lowerBreak = fastForwardInnings(startMatch(lowerMatch!));
  const lowerSwap = activateImpact(lowerBreak, lowerTail.id, rutherford!.id);
  const ruthSlot = lowerSwap.homeXI.findIndex((p) => p.id === rutherford!.id);
  assert.ok(
    ruthSlot >= 4 && ruthSlot <= 7,
    `Rutherford batted at ${ruthSlot + 1}`
  );
});

test("engine: Impact Player can replace any XI player regardless of role", () => {
  const userXI = pickCpuXI("MI");
  const plan = impactPlanFor("MI", userXI);
  assert.ok(plan.chase && plan.defend);
  const chaseBatter = plan.chase!;
  const defendBowler = plan.defend!;

  const inverted = createMatch({
    fixtureId: "impact-role-inverted",
    label: "Role rule test",
    homeTeam: "MI",
    awayTeam: "CSK",
    venue: "Wankhede Stadium",
    userTeam: "MI",
    homeXI: userXI,
    awayXI: pickCpuXI("CSK"),
    seed: hashSeed(3, "impact-role"),
    userImpactPlan: { chase: defendBowler, defend: chaseBatter },
    userSubstitutes: [defendBowler, chaseBatter],
  });
  assert.ok(inverted.userImpactPlan);
  assert.ok(inverted.impactPlayer);

  let wonForChase: MatchState | null = null;
  for (let seed = 1; seed < 100 && !wonForChase; seed++) {
    const base = createMatch({
      fixtureId: "impact-wrong-chase",
      label: "Any role chase test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: userXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "impact-wrong-chase"),
      userImpact: defendBowler,
      userSubstitutes: [defendBowler, chaseBatter],
    });
    const tossed = callToss(base, "heads");
    if (tossed.toss.userWon) {
      wonForChase = chooseTossDecision(tossed, "bowl");
    }
  }
  assert.ok(wonForChase);
  const liveChase = startMatch(wonForChase!);
  assert.equal(liveChase.stage, "live");
  assert.equal(liveChase.awaitingBowler, true);
  assert.equal(canActivateImpact(liveChase), true);
  const chaseBreak = toSecondInningsBreak(liveChase);
  assert.equal(chaseBreak.stage, "break");
  assert.ok(impactSwapCandidates(chaseBreak, defendBowler.id).length > 0);
  assert.equal(canActivateImpact(chaseBreak), true);
  const activatedChase = activateImpact(
    chaseBreak,
    impactSwapCandidates(chaseBreak, defendBowler.id)[0].id,
    defendBowler.id
  );
  assert.equal(activatedChase.impactUsed, true);
  assert.ok(activatedChase.homeXI.some((p) => p.id === defendBowler.id));
});

test("engine: Impact Player stays available past the 14th over", () => {
  let match: MatchState | null = null;
  const userXI = pickCpuXI("MI");
  for (let seed = 1; seed < 80 && !match; seed++) {
    const base = createMatch({
      fixtureId: `cutoff-${seed}`,
      label: "Late Impact test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: userXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "cutoff"),
      userSubstitutes: substitutesFor("MI", userXI),
      userImpact: substitutesFor("MI", userXI)[0],
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bat");
  }
  assert.ok(match);
  match = startMatch(match!);
  assert.equal(match.currentInnings, 0);
  assert.equal(canActivateImpact(match), true);
  match = startSecondInningsLive(match);
  assert.equal(match.currentInnings, 1);
  assert.equal(canActivateImpact(match), true);
  let guard = 0;
  while (match.stage === "live" && match.innings[1].balls < 84 && guard < 400) {
    if (match.awaitingBowler) {
      const pick = eligibleBowlers(match)[0];
      if (pick) match = selectBowler(match, pick.id);
    }
    match = bowlNextBall(match);
    guard += 1;
  }
  assert.equal(match.innings[1].balls, 84);
  assert.equal(canActivateImpact(match), true);
  guard = 0;
  while (match.stage === "live" && match.innings[1].balls < 90 && guard < 80) {
    if (match.awaitingBowler) {
      const pick = eligibleBowlers(match)[0];
      if (pick) match = selectBowler(match, pick.id);
    }
    match = bowlNextBall(match);
    guard += 1;
  }
  assert.ok((match.innings[1]?.balls ?? 0) >= 90 || match.stage !== "live");
  if (match.stage === "live" && match.currentInnings === 1) {
    assert.equal(canActivateImpact(match), true);
  }
  assert.equal("impactCutoffOver" in IMPACT_RULES, false);
  assert.equal(IMPACT_RULES.minOversForImpact, 10);
  assert.equal(IMPACT_RULES.maxSubstitutes, 5);
  assert.equal(IMPACT_RULES.superOverAllowsImpact, false);
});

test("engine: user can bring in a named batter as Impact during a first-innings collapse", () => {
  const userXI = pickCpuXI("MI");
  const plan = impactPlanFor("MI", userXI);
  assert.ok(plan.chase && plan.defend);
  const defendBowler = plan.defend!;
  const impactBatter = plan.chase!;
  assert.notEqual(defendBowler.id, impactBatter.id);
  assert.equal(impactRoleFitsScenario(defendBowler.role, "defend"), true);
  assert.equal(impactRoleFitsScenario(impactBatter.role, "chase"), true);

  const bench = activeSquad("MI")
    .filter((p) => !userXI.some((x) => x.id === p.id))
    .map(toMatchPlayer);
  const named: MatchPlayer[] = [];
  const addNamed = (p: MatchPlayer | null | undefined) => {
    if (
      p &&
      named.length < IMPACT_RULES.maxSubstitutes &&
      !named.some((x) => x.id === p.id)
    ) {
      named.push(p);
    }
  };
  addNamed(defendBowler);
  addNamed(impactBatter);
  for (const p of bench) addNamed(p);
  assert.equal(named.length, IMPACT_RULES.maxSubstitutes);

  let match: MatchState | null = null;
  let outgoing: MatchPlayer | null = null;
  for (let seed = 1; seed < 200 && !match; seed++) {
    const base = createMatch({
      fixtureId: `first-innings-impact-${seed}`,
      label: "First-innings Impact test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: userXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "first-innings-impact"),
      userImpactPlan: plan,
      userSubstitutes: named,
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    let trial = startMatch(chooseTossDecision(tossed, "bat"));
    assert.equal(trial.currentInnings, 0);
    assert.equal(trial.innings[0].battingTeam, "MI");
    assert.equal(trial.impactUsed, false);
    assert.equal(trial.impactPlayer?.id, defendBowler.id);
    let guard = 0;
    while (
      trial.stage === "live" &&
      trial.innings[0].balls < 96 &&
      guard < 400
    ) {
      trial = bowlNextBall(trial);
      guard += 1;
    }
    if (
      trial.stage !== "live" ||
      trial.currentInnings !== 0 ||
      trial.innings[0].balls !== 96
    ) {
      continue;
    }
    const candidates = impactSwapCandidates(trial, impactBatter.id);
    if (candidates.length === 0) continue;
    const battedIds = new Set(
      trial.innings[0].batters.filter((b) => b.batted).map((b) => b.playerId)
    );
    const yetToBat = candidates.find((p) => !battedIds.has(p.id));
    if (!yetToBat) continue;
    match = trial;
    outgoing = yetToBat;
  }
  assert.ok(
    match && outgoing,
    "expected a live first innings at over 16 with a batter to swap in"
  );
  assert.equal(match!.impactUsed, false);
  assert.equal(match!.impactPlayer?.id, defendBowler.id);
  assert.equal(match!.innings[0].balls, 96);
  assert.equal(impactWindow(match!), "overEnd");
  assert.equal(canActivateImpact(match!), true);

  const incomingIds = impactIncomingCandidates(match!).map((p) => p.id);
  assert.ok(
    incomingIds.includes(impactBatter.id),
    "the named batting substitute is selectable even though a bowler was pre-nominated"
  );
  assert.ok(
    incomingIds.every((id) => named.some((p) => p.id === id)),
    "only named substitutes are eligible"
  );

  const beforeXI = new Set(match!.homeXI.map((p) => p.id));
  const activated = activateImpact(match!, outgoing!.id, impactBatter.id);
  assert.equal(activated.impactUsed, true);
  assert.equal(activated.impactPlayer?.id, impactBatter.id);
  const swap = impactSwapForTeam(activated, "MI");
  assert.equal(swap?.incoming.id, impactBatter.id);
  assert.equal(swap?.outgoing?.id, outgoing!.id);
  assert.equal(activated.homeXI.length, 11);
  assert.ok(activated.homeXI.some((p) => p.id === impactBatter.id));
  assert.ok(!activated.homeXI.some((p) => p.id === outgoing!.id));
  assert.equal(
    activated.homeXI.filter((p) => beforeXI.has(p.id)).length,
    10
  );

  const card = activated.innings[0].batters.find(
    (b) => b.playerId === impactBatter.id
  );
  assert.ok(card, "the Impact batter has a first-innings batting card");
  assert.equal(card!.batted, false);
  assert.notEqual(card!.didNotBat, true);
  assert.ok(
    availableBatters(activated).some((b) => b.playerId === impactBatter.id),
    "the Impact batter is available to bat in the first innings"
  );
  assert.equal(canActivateImpact(activated), false);
  assert.equal(canQueueImpact(activated), false);
  assert.equal(impactIncomingCandidates(activated).length, 0);

  const atBreak = fastForwardInnings(activated);
  assert.equal(atBreak.stage, "break");
  const second = startSecondInnings(atBreak);
  assert.equal(second.impactUsed, true);
  assert.equal(second.impactPlayer?.id, impactBatter.id);
  assert.ok(second.homeXI.some((p) => p.id === impactBatter.id));
  assert.ok(!second.homeXI.some((p) => p.id === outgoing!.id));
});

test("engine: mid-over Impact request is queued until the over ends", () => {
  let match: MatchState | null = null;
  const userXI = pickCpuXI("MI");
  for (let seed = 1; seed < 80 && !match; seed++) {
    const base = createMatch({
      fixtureId: `queue-${seed}`,
      label: "Queue test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: userXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "queue"),
      userSubstitutes: substitutesFor("MI", userXI),
      userImpact: substitutesFor("MI", userXI)[0],
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bat");
  }
  assert.ok(match);
  match = startSecondInningsLive(startMatch(match!));
  match = bowlNextBall(match);
  assert.equal(canActivateImpact(match), match.innings[1].recentBalls.at(-1)?.kind === "wicket");
  if (canActivateImpact(match)) {
    match = bowlNextBall(match);
  }
  if (match.innings[1].balls % 6 === 0) {
    match = bowlNextBall(match);
  }
  const incoming = impactIncomingCandidates(match)[0];
  const outgoing = impactSwapCandidates(match, incoming.id, { ignoreWindow: true }).find(
    (p) => p.id !== match!.innings[1].batters[match!.innings[1].strikerIdx]?.playerId
  );
  assert.ok(incoming && outgoing);
  // An outgoing player who is not in the user's XI must not be queued.
  const invalidOutgoing =
    match.innings[1].batters[match.innings[1].strikerIdx]?.playerId;
  if (invalidOutgoing) {
    const rejected = requestImpact(match, invalidOutgoing, incoming.id);
    assert.equal(rejected.impactUsed, false);
    assert.equal(rejected.pendingImpact, null);
  }
  const queued = requestImpact(match, outgoing!.id, incoming.id);
  if (!canActivateImpact(match)) {
    assert.ok(queued.pendingImpact);
    assert.equal(queued.impactUsed, false);
  }
});

test("engine: auto-play leaves unused Impact for the user to choose", () => {
  let match: MatchState | null = null;
  const userXI = pickCpuXI("MI");
  for (let seed = 1; seed < 80 && !match; seed++) {
    const base = createMatch({
      fixtureId: `auto-impact-${seed}`,
      label: "Auto-play Impact test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: userXI,
      awayXI: pickCpuXI("CSK"),
      seed: hashSeed(seed, "auto-impact"),
      userSubstitutes: substitutesFor("MI", userXI),
      userImpact: substitutesFor("MI", userXI)[0],
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    match = chooseTossDecision(tossed, "bat");
  }
  assert.ok(match);
  match = startMatch(match!);
  assert.equal(match.impactUsed, false);
  match = bowlNextBallAuto(match);
  assert.equal(match.impactUsed, false);
  assert.equal(
    canActivateImpact(match) || canQueueImpact(match),
    true,
    "auto-play leaves the first-innings Impact available for the user to choose"
  );
  match = startSecondInningsLive(match);
  match = bowlNextBallAuto(match);
  assert.equal(match.impactUsed, false);
  assert.equal(match.homeXI.length, 11);
  assert.ok(match.innings[1].balls >= 1);
  assert.equal(canActivateImpact(match) || canQueueImpact(match), true);
  const chosenIncoming = impactIncomingCandidates(match)[0];
  const chosenOutgoing = impactSwapCandidates(match, chosenIncoming.id, {
    ignoreWindow: true,
  }).find(
    (p) =>
      p.id !== match!.innings[1].batters[match!.innings[1].strikerIdx]?.playerId
  );
  assert.ok(chosenIncoming && chosenOutgoing);
  const chosen = canActivateImpact(match)
    ? activateImpact(match, chosenOutgoing!.id, chosenIncoming.id)
    : requestImpact(match, chosenOutgoing!.id, chosenIncoming.id);
  if (canActivateImpact(match)) {
    assert.equal(chosen.impactUsed, true);
    assert.equal(chosen.impactPlayer?.id, chosenIncoming.id);
  } else {
    assert.equal(chosen.impactUsed, false);
    assert.ok(chosen.pendingImpact);
  }

  let queuedMatch: MatchState | null = null;
  for (let seed = 1; seed < 80 && !queuedMatch; seed++) {
    const tossed = callToss(
      createMatch({
        fixtureId: `auto-impact-queue-${seed}`,
        label: "Auto-play queued Impact",
        homeTeam: "MI",
        awayTeam: "CSK",
        venue: "Wankhede Stadium",
        userTeam: "MI",
        homeXI: userXI,
        awayXI: pickCpuXI("CSK"),
        seed: hashSeed(seed, "auto-impact-queue"),
        userSubstitutes: substitutesFor("MI", userXI),
        userImpact: substitutesFor("MI", userXI)[0],
      }),
      "heads"
    );
    if (!tossed.toss.userWon) continue;
    queuedMatch = startSecondInningsLive(
      startMatch(chooseTossDecision(tossed, "bat"))
    );
  }
  assert.ok(queuedMatch);
  queuedMatch = bowlNextBall(queuedMatch);
  if (canActivateImpact(queuedMatch)) queuedMatch = bowlNextBall(queuedMatch);
  if (queuedMatch.innings[1].balls % 6 === 0) queuedMatch = bowlNextBall(queuedMatch);
  const incoming = impactIncomingCandidates(queuedMatch)[0];
  const liveQueued = queuedMatch;
  const outgoing = impactSwapCandidates(liveQueued, incoming.id, {
    ignoreWindow: true,
  }).find(
    (p) =>
      p.id !== liveQueued.innings[1].batters[liveQueued.innings[1].strikerIdx]?.playerId
  );
  assert.ok(incoming && outgoing);
  queuedMatch = requestImpact(queuedMatch, outgoing!.id, incoming.id);
  assert.equal(queuedMatch.impactUsed, false);
  assert.ok(queuedMatch.pendingImpact);
  const queuedSeq = queuedMatch.eventSeq;
  queuedMatch = bowlNextBallAuto(queuedMatch);
  assert.ok(queuedMatch.eventSeq > queuedSeq);
  if (!queuedMatch.impactUsed) {
    assert.ok(
      queuedMatch.pendingImpact,
      "auto-play must keep a mid-over Impact queue until the over ends"
    );
  }
  let guard = 0;
  while (
    queuedMatch.stage === "live" &&
    !queuedMatch.impactUsed &&
    guard < 12
  ) {
    queuedMatch = bowlNextBallAuto(queuedMatch);
    guard += 1;
  }
  assert.equal(queuedMatch.impactUsed, true);
  assert.equal(queuedMatch.impactPlayer?.id, incoming.id);
  assert.ok(!queuedMatch.homeXI.some((p) => p.id === outgoing!.id));
});

test("engine: auto-play still brings in the opponent Impact Player", () => {
  let match: MatchState | null = null;
  const userXI = pickCpuXI("MI");
  for (let seed = 1; seed < 80 && !match; seed++) {
    const tossed = callToss(
      createMatch({
        fixtureId: `auto-opp-impact-${seed}`,
        label: "Auto-play opponent Impact",
        homeTeam: "MI",
        awayTeam: "CSK",
        venue: "Wankhede Stadium",
        userTeam: "MI",
        homeXI: userXI,
        awayXI: pickCpuXI("CSK"),
        seed: hashSeed(seed, "auto-opp-impact"),
        userSubstitutes: substitutesFor("MI", userXI),
        userImpact: substitutesFor("MI", userXI)[0],
        opponentSubstitutes: substitutesFor("CSK", pickCpuXI("CSK")),
      }),
      "heads"
    );
    if (!tossed.toss.userWon) continue;
    match = startMatch(chooseTossDecision(tossed, "bowl"));
  }
  assert.ok(match);
  assert.equal(match!.opponentImpactUsed, false);
  match = bowlNextBallAuto(match!);
  assert.equal(match.opponentImpactUsed, false);
  match = startSecondInningsLive(match);
  assert.equal(match.opponentImpactUsed, true);
  assert.ok(
    match.awayXI.some((p) => p.id === match!.opponentImpactPlayer?.id)
  );
});

test("engine: fast-forward innings stops at the break and finishes the chase", () => {
  const userXI = pickCpuXI("MI");
  const opponentXI = pickCpuXI("CSK");
  const userPlan = impactPlanFor("MI", userXI);
  const opponentPlan = impactPlanFor("CSK", opponentXI);
  assert.ok(userPlan.chase && opponentPlan.defend);

  let match: MatchState | null = null;
  for (let seed = 1; seed < 100 && !match; seed++) {
    const base = createMatch({
      fixtureId: "ff-innings",
      label: "Fast-forward innings test",
      homeTeam: "MI",
      awayTeam: "CSK",
      venue: "Wankhede Stadium",
      userTeam: "MI",
      homeXI: userXI,
      awayXI: opponentXI,
      seed: hashSeed(seed, "ff-innings"),
      userImpactPlan: userPlan,
      opponentImpactPlan: opponentPlan,
    });
    const tossed = callToss(base, "heads");
    if (!tossed.toss.userWon) continue;
    const decided = chooseTossDecision(tossed, "bowl");
    const first = fastForwardInnings(startMatch(decided));
    if (first.stage !== "break") continue;
    const chased = fastForwardInnings(startSecondInnings(first));
    if (chased.stage !== "complete") continue;
    match = decided;
  }
  assert.ok(match);
  const live = startMatch(match!);
  assert.equal(live.stage, "live");
  assert.equal(live.innings[0].battingTeam, "CSK");
  assert.equal(live.awaitingBowler, true);

  const atBreak = fastForwardInnings(live);
  assert.equal(atBreak.stage, "break");
  assert.equal(atBreak.currentInnings, 0);
  assert.equal(atBreak.innings.length, 1);
  assert.equal(atBreak.innings[0].closed, true);
  assert.ok(atBreak.innings[0].balls > 0);
  assert.ok(atBreak.innings[0].balls <= 120);
  assert.equal(atBreak.target, atBreak.innings[0].runs + 1);
  assert.equal(atBreak.result, undefined);
  // Fast-forward leaves unused Impact through the first innings.
  assert.equal(atBreak.impactUsed, false);
  assert.ok(!atBreak.homeXI.some((p) => p.id === userPlan.chase!.id));
  assert.equal(atBreak.opponentImpactUsed, false);
  assert.ok(!atBreak.awayXI.some((p) => p.id === opponentPlan.defend!.id));

  // Fast-forwarding outside a live innings is a no-op.
  const sameBreak = fastForwardInnings(atBreak);
  assert.equal(sameBreak.stage, "break");
  assert.deepEqual(sameBreak.innings, atBreak.innings);

  const chase = startSecondInnings(atBreak);
  assert.equal(chase.stage, "live");
  assert.equal(chase.innings.length, 2);
  assert.equal(chase.innings[1].battingTeam, "MI");
  assert.equal(chase.impactUsed, false);
  assert.equal(chase.opponentImpactUsed, true);
  assert.ok(chase.awayXI.some((p) => p.id === opponentPlan.defend!.id));
  const done = fastForwardInnings(chase);
  assert.equal(done.stage, "complete");
  assert.ok(done.result);
  assert.equal(done.innings.length, 2);
  assert.equal(done.innings[1].closed, true);
  assert.ok(done.innings[1].balls <= 120);
  assert.ok(
    done.result!.winnerTeam === done.homeTeam ||
      done.result!.winnerTeam === done.awayTeam
  );
  assert.equal(done.impactUsed, true);
  assert.equal(done.opponentImpactUsed, true);
});

test("engine: AI bowling plans phase overs, protects death bowlers and avoids early quotas", () => {
  let ppOvers = 0;
  let ppFinger = 0;
  let midOvers = 0;
  let midSpin = 0;
  let deathOvers = 0;
  let deathPace = 0;

  for (let i = 0; i < 40; i++) {
    const home = TEAM_IDS[i % TEAM_IDS.length];
    const away =
      TEAM_IDS[(i + 3 + Math.floor(i / TEAM_IDS.length)) % TEAM_IDS.length];
    assert.notEqual(home, away);
    const done = fastSimMatch(buildMatch(home, away, 100 + i, "MI"));
    assert.equal(done.stage, "complete");
    for (const inn of done.innings) {
      const xi =
        inn.bowlingTeam === done.homeTeam ? done.homeXI : done.awayXI;
      const overBowlers = inn.overBowlers;
      assert.ok(Array.isArray(overBowlers));
      assert.ok(overBowlers.length > 0);
      for (let o = 1; o < overBowlers.length; o++) {
        assert.notEqual(
          overBowlers[o],
          overBowlers[o - 1],
          "the same bowler should not bowl consecutive overs"
        );
      }
      const ppCount = new Map<string, number>();
      const lastOverByBowler = new Map<string, number>();
      for (let o = 0; o < overBowlers.length; o++) {
        const id = overBowlers[o];
        const p = xi.find((x) => x.id === id);
        assert.ok(p, `over bowler ${id} should be in the XI`);
        const style = bowlingStyleOf(p!);
        const spin = isSpinBowlingStyle(style);
        const wrist = isWristSpinStyle(style);
        lastOverByBowler.set(id, o);
        if (o < 6) {
          ppOvers += 1;
          assert.equal(
            wrist,
            false,
            `${p!.name} (${style}) must not bowl in the powerplay`
          );
          assert.ok(
            p!.role === "PACE" || p!.role === "SPIN" || p!.role === "AR",
            "powerplay overs go to genuine bowlers"
          );
          if (spin) ppFinger += 1;
          const n = (ppCount.get(id) ?? 0) + 1;
          ppCount.set(id, n);
          assert.ok(n <= 2, `${p!.name} bowled ${n} powerplay overs`);
        } else if (o < 16) {
          midOvers += 1;
          if (spin) midSpin += 1;
        } else {
          deathOvers += 1;
          if (!spin) deathPace += 1;
        }
      }
      for (const bw of inn.bowlers) {
        if (bw.balls >= 24) {
          const last = lastOverByBowler.get(bw.playerId);
          assert.ok(last !== undefined);
          assert.ok(
            last >= 10,
            `${bw.name} finished his full quota by over ${last + 1}`
          );
        }
      }
    }
  }

  assert.ok(ppOvers > 0 && midOvers > 0 && deathOvers > 0);
  assert.ok(ppFinger > 0, "finger spin should be used occasionally in the powerplay");
  assert.ok(midSpin / midOvers > 0.35, "spin should control the middle overs");
  assert.ok(deathPace / deathOvers > 0.6, "pace should close out the death overs");
});

test("engine: CPU bowler choice follows the pitch", () => {
  const middleSpinShare = (venue: string) => {
    let midOvers = 0;
    let midSpin = 0;
    for (let i = 0; i < 16; i++) {
      const home = TEAM_IDS[i % TEAM_IDS.length];
      const away =
        TEAM_IDS[(i + 3 + Math.floor(i / TEAM_IDS.length)) % TEAM_IDS.length];
      const done = fastSimMatch(
        createMatch({
          fixtureId: `pitch-bowl-${venue}-${i}`,
          label: "Pitch bowling",
          homeTeam: home,
          awayTeam: away,
          venue,
          userTeam: home,
          homeXI: pickCpuXI(home, [], venue),
          awayXI: pickCpuXI(away, [], venue),
          seed: hashSeed(400 + i, venue),
        })
      );
      for (const inn of done.innings) {
        const xi = inn.bowlingTeam === done.homeTeam ? done.homeXI : done.awayXI;
        for (let o = 6; o < Math.min(16, inn.overBowlers.length); o++) {
          const p = xi.find((x) => x.id === inn.overBowlers[o]);
          if (!p) continue;
          midOvers += 1;
          if (isSpinBowlingStyle(bowlingStyleOf(p))) midSpin += 1;
        }
      }
    }
    assert.ok(midOvers > 0);
    return midSpin / midOvers;
  };

  const chepauk = middleSpinShare("M. A. Chidambaram Stadium");
  const wankhede = middleSpinShare("Wankhede Stadium");
  assert.ok(
    chepauk > wankhede,
    `Chepauk middle-overs spin share ${chepauk.toFixed(2)} should exceed Wankhede ${wankhede.toFixed(2)}`
  );
});

test("engine: bowling auto-play updates field and bowling plan", () => {
  let match: MatchState | null = null;
  for (let seed = 1; seed < 80 && !match; seed++) {
    const m = buildMatch("RCB", "RR", seed, "RCB");
    const tossed = callToss(m, "tails");
    if (tossed.toss.userWon) match = tossed;
  }
  assert.ok(match);
  match = chooseTossDecision(match!, "bowl");
  match = startMatch(match);
  assert.equal(match.innings[0].bowlingTeam, "RCB");
  const chosen = eligibleBowlers(match)[0];
  match = selectBowler(match, chosen.id);
  match = setField(match, "defend");
  match = setBowlingPlan(match, "yorkers");
  assert.equal(match.field, "defend");
  assert.equal(match.bowlingPlan, "yorkers");

  const manual = bowlNextBall(match);
  assert.equal(manual.field, "defend");
  assert.equal(manual.bowlingPlan, "yorkers");

  const auto = bowlNextBallAuto(match);
  assert.equal(auto.field, "powerplay");
  assert.notEqual(auto.bowlingPlan, "yorkers");
  assert.ok(auto.innings[0].balls >= 1);
});

/* ------------------------------------------------------------------ */
/* season lifecycle                                                    */
/* ------------------------------------------------------------------ */

test("season: creation, lineup save, round-by-round progression & result flow", () => {
  let state = createSeason("MI", { seed: 2027, now: 1_800_000_000_000 });
  assert.equal(state.phase, "league");
  assert.equal(leagueFixtures(state).length, 70);
  assert.equal(userFixtures(state).length, 14);
  assert.ok(state.lineup.order.length === 11);
  assert.ok(state.news.length >= 1);
  const initialFixtures = clone(state.fixtures);

  // Saving a custom lineup persists.
  const swapped = {
    order: [...state.lineup.order.slice(0, 2), state.lineup.order[3], state.lineup.order[2], ...state.lineup.order.slice(4)],
    impactId: state.lineup.impactId,
  };
  state = setUserLineup(state, swapped);
  assert.deepEqual(state.lineup.order, swapped.order);

  // Match 1 starts at the toss, with an Impact Player nominated for both sides.
  const fixture1 = nextUserFixture(state)!;
  state = startNextMatch(state);
  assert.ok(state.activeMatch);
  assert.equal(state.activeMatch!.stage, "toss");
  assert.equal(state.activeMatch!.fixtureId, fixture1.id);
  assert.ok(state.activeMatch!.opponentImpactPlayer, "CPU opponent should nominate an Impact Player");
  const oppIsHome = state.activeMatch!.homeTeam !== state.userTeam;
  const oppXI = oppIsHome ? state.activeMatch!.homeXI : state.activeMatch!.awayXI;
  const oppImpactId = state.activeMatch!.opponentImpactPlayer!.id;
  assert.ok(!oppXI.some((p) => p.id === oppImpactId));
  // Changing the lineup during the toss is rejected.
  state = setUserLineup(state, { ...swapped, order: [...swapped.order].reverse() });
  assert.deepEqual(state.lineup.order, swapped.order);

  state = fastSimActiveMatch(state);
  assert.equal(state.activeMatch, null);
  assert.equal(state.results[fixture1.id] !== undefined, true);
  assert.equal(state.lastUserFixtureId, fixture1.id);
  assert.ok(state.lastUserMatch);
  assert.equal(state.lastUserMatch!.stage, "complete");
  assert.equal(state.lastUserMatch!.opponentImpactUsed, true);
  // The rest of round 1 (4 CPU fixtures) is simulated in the same round.
  const round1 = leagueFixtures(state).filter((f) => f.round === fixture1.round);
  assert.ok(round1.every((f) => !!state.results[f.id]));
  assert.equal(Object.keys(state.results).length, 5);

  // Starting another match is blocked until the result is acknowledged.
  const blocked = startNextMatch(state);
  assert.equal(blocked.activeMatch, null);
  assert.equal(blocked, state);

  state = acknowledgeUserResult(state);
  assert.equal(state.lastUserFixtureId, undefined);
  assert.equal(state.lastUserMatch, undefined);
  assert.equal(state.results[fixture1.id] !== undefined, true);

  // Round 2 begins; after the user's match the round is complete again.
  const fixture2 = nextUserFixture(state)!;
  assert.equal(fixture2.round, fixture1.round + 1);
  state = startNextMatch(state);
  assert.equal(state.activeMatch!.fixtureId, fixture2.id);
  state = fastSimActiveMatch(state);
  assert.equal(Object.keys(state.results).length, 10);
  state = acknowledgeUserResult(state);

  // Standings after two rounds: every team has played 2 games, 10 total wins.
  const table = computeTable(state);
  assert.equal(table.length, 10);
  let totalWins = 0;
  for (const row of table) {
    assert.equal(row.played, 2);
    assert.equal(row.won + row.lost, 2);
    assert.equal(row.points, row.won * 2);
    assert.ok(Number.isFinite(row.nrr));
    totalWins += row.won;
  }
  assert.equal(totalWins, 10);
  assert.deepEqual(table.map((r) => r.position), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  // Sorting: points desc then NRR desc.
  for (let i = 1; i < table.length; i++) {
    const prev = table[i - 1];
    const cur = table[i];
    assert.ok(
      prev.points > cur.points ||
        (prev.points === cur.points && prev.nrr >= cur.nrr - 1e-12),
      "table must be sorted by points then NRR"
    );
  }
  assert.equal(state.fixtures.length, initialFixtures.length);
});

test("season: complete simulated season, playoffs, auto-advance and awards", () => {
  for (const seed of [101, 202, 303]) {
    let state = createSeason("CSK", { seed, now: 1_800_000_000_000 });
    let userGames = 0;
    let steps = 0;
    while (state.phase !== "complete" && steps < 40) {
      steps += 1;
      if (state.lastUserFixtureId) {
        state = acknowledgeUserResult(state);
        continue;
      }
      if (!state.activeMatch) {
        const fixture = nextUserFixture(state);
        assert.ok(fixture, "a next user fixture should exist while the season is unfinished");
        state = startNextMatch(state);
        assert.equal(state.activeMatch!.fixtureId, fixture!.id);
        userGames += 1;
      }
      state = fastSimActiveMatch(state);
      assert.ok(state.lastUserFixtureId);
    }
    assert.equal(state.phase, "complete", `seed ${seed} should finish`);
    assert.ok(steps < 40);
    assert.ok(userGames >= 14 && userGames <= 17, `user should play 14–17 games, got ${userGames}`);

    // All 70 league matches + 4 playoff matches are recorded.
    const league = leagueFixtures(state);
    const playoffs = playoffFixtures(state);
    assert.equal(league.length, 70);
    assert.equal(league.filter((f) => !!state.results[f.id]).length, 70);
    assert.deepEqual(playoffs.map((f) => f.stage).sort(), [
      "eliminator",
      "final",
      "qualifier1",
      "qualifier2",
    ]);
    assert.ok(playoffs.every((f) => !!state.results[f.id]));
    assert.equal(getPlayoffFixture(state, "final")!.venue, "Narendra Modi Stadium, Ahmedabad");
    assert.equal(state.champion, state.results["po-final"].winner);
    assert.equal(state.runnerUp, state.results["po-final"].loser);
    assert.equal(state.playoffSeeded, true);
    assert.equal(state.userEliminated, state.champion !== state.userTeam);

    // Final table: every team played 14, 70 wins total, 140 points total.
    const table = computeTable(state);
    let wins = 0;
    for (const row of table) {
      assert.equal(row.played, 14);
      assert.equal(row.won + row.lost, 14);
      assert.equal(row.points, row.won * 2);
      assert.ok(row.form.length <= 5);
      assert.ok(Number.isFinite(row.nrr));
      wins += row.won;
    }
    assert.equal(wins, 70);

    // NRR recomputed independently matches the table.
    for (const row of table) {
      let rf = 0;
      let ra = 0;
      let bf = 0;
      let ba = 0;
      for (const f of league) {
        const rec = state.results[f.id];
        if (f.homeTeam !== row.teamId && f.awayTeam !== row.teamId) continue;
        const own = rec.innings.find((i) => i.team === row.teamId)!;
        const opp = rec.innings.find((i) => i.team !== row.teamId)!;
        rf += own.runs;
        ra += opp.runs;
        bf += own.wickets >= 10 ? 120 : own.balls;
        ba += opp.wickets >= 10 ? 120 : opp.balls;
      }
      const expected = rf / (bf / 6) - ra / (ba / 6);
      assert.ok(Math.abs(expected - row.nrr) < 1e-9, "NRR mismatch");
      assert.equal(row.runsFor, rf);
      assert.equal(row.runsAgainst, ra);
    }

    // Stats & leaderboards.
    const runs = leadersFor(state, "runs");
    const wkts = leadersFor(state, "wickets");
    const sixes = leadersFor(state, "sixes");
    const sr = leadersFor(state, "sr");
    const econ = leadersFor(state, "economy");
    const mvp = leadersFor(state, "mvp");
    assert.ok(runs.length > 0 && runs[0].value > 300);
    assert.ok(wkts.length > 0 && wkts[0].value >= 8);
    assert.ok(sixes.length > 0 && sixes[0].value >= 8);
    assert.ok(sr.length > 0 && sr[0].value > 100);
    assert.ok(econ.length > 0 && econ[0].value < 10);
    assert.ok(mvp.length > 0 && mvp[0].value > 250);
    assert.ok(runs.every((r, i) => i === 0 || runs[i - 1].value >= r.value));
    assert.ok(wkts.every((r, i) => i === 0 || wkts[i - 1].value >= r.value));
    const awards = seasonAwards(state);
    assert.equal(awards.orangeCap?.playerId, runs[0].playerId);
    assert.equal(awards.purpleCap?.playerId, wkts[0].playerId);
    assert.ok(awards.mvp);

    // Player stats sanity: matches count and runs consistency.
    const top = runs[0].stats;
    assert.ok(top.matches >= 10);
    assert.ok(top.ballsFaced >= top.runs * 0.35);
    assert.ok(top.fifties + top.hundreds <= top.innings);

    // Playoffs seeding matches final league table top 4.
    const q1 = getPlayoffFixture(state, "qualifier1")!;
    assert.equal(q1.homeTeam, table[0].teamId);
    assert.equal(q1.awayTeam, table[1].teamId);
    const elim = getPlayoffFixture(state, "eliminator")!;
    assert.equal(elim.homeTeam, table[2].teamId);
    assert.equal(elim.awayTeam, table[3].teamId);
    const q2 = getPlayoffFixture(state, "qualifier2")!;
    assert.equal(q2.homeTeam, state.results["po-q1"].loser);
    assert.equal(q2.awayTeam, state.results["po-elim"].winner);
    const final = getPlayoffFixture(state, "final")!;
    assert.equal(final.homeTeam, state.results["po-q1"].winner);
    assert.equal(final.awayTeam, state.results["po-q2"].winner);
  }
});

test("season: injury ticks down and excluded players get replaced", () => {
  // Simulate until at least one injury occurs, then verify decrement rules
  // directly through additional rounds.
  let state: SeasonState = createSeason("RR", { seed: 404 });
  let steps = 0;
  let sawInjury = false;
  while (state.phase !== "complete" && steps < 40) {
    steps += 1;
    if (state.lastUserFixtureId) {
      // Any injury reported before acknowledgment should be within 1–3 games.
      for (const inj of Object.values(state.injuries)) {
        assert.ok(inj.matchesOut >= 1 && inj.matchesOut <= 3);
        assert.ok(inj.description.length > 0);
        sawInjury = true;
      }
      state = acknowledgeUserResult(state);
      continue;
    }
    if (!state.activeMatch) state = startNextMatch(state);
    if (state.activeMatch) {
      // While a match is active, user XI must not include an injured player.
      const injured = Object.values(state.injuries)
        .filter((i) => i.matchesOut > 0 && i.teamId === "RR")
        .map((i) => i.playerId);
      const active = state.activeMatch;
      const userXI = active.userIsHome ? active.homeXI : active.awayXI;
      assert.equal(userXI.length, 11);
      for (const id of injured) {
        assert.ok(!userXI.some((p) => p.id === id), "injured player must not start");
      }
      state = fastSimActiveMatch(state);
    }
  }
  assert.equal(state.phase, "complete");
  assert.ok(sawInjury, "expected at least one injury across a full season");
  // No injury can survive beyond the season's last match.
  for (const rec of Object.values(state.injuries)) {
    assert.ok(rec.matchesOut >= 1 && rec.matchesOut <= 3);
  }
});

test("season: computeTable deems all-out sides to have batted 20 overs for NRR", () => {
  let state = createSeason("MI", { seed: 77 });
  const fixtures = leagueFixtures(state).sort((a, b) => a.matchNo - b.matchNo);
  const f = fixtures[0];
  const home = f.homeTeam;
  const away = f.awayTeam;
  state = clone(state);
  state.results[f.id] = {
    fixtureId: f.id,
    winner: home,
    loser: away,
    summary: `${home} beat ${away} by 20 runs`,
    marginText: "20 runs",
    playerOfMatch: { playerId: "x", name: "X", team: home, rating: 80, line: "50 (30)" },
    innings: [
      { team: home, runs: 200, wickets: 5, balls: 120 },
      { team: away, runs: 180, wickets: 10, balls: 102 },
    ],
  };
  const rows = computeTable(state);
  const h = rows.find((r) => r.teamId === home)!;
  const a = rows.find((r) => r.teamId === away)!;
  // Home: 200/20 - 180/20 = +1.000
  assert.ok(Math.abs(h.nrr - 1) < 1e-9, `home NRR ${h.nrr}`);
  // Away: 180/20 - 200/20 = -1.000 (all out after 17 overs counts as 20)
  assert.ok(Math.abs(a.nrr + 1) < 1e-9, `away NRR ${a.nrr}`);
  // If the side was not all out, 102 balls = 17 overs -> 180/17 - 10 = 0.588
  const second = clone(state);
  second.results[f.id].innings[1].wickets = 8;
  const rows2 = computeTable(second);
  const a2 = rows2.find((r) => r.teamId === away)!;
  assert.ok(Math.abs(a2.nrr - (180 / 17 - 200 / 20)) < 1e-9, `away NRR ${a2.nrr}`);
});

test("season: after the toss the user can edit the XI and Impact Player", () => {
  let state = createSeason("MI", { seed: 91, now: 1_800_000_000_000 });
  state = startNextMatch(state);
  assert.ok(state.activeMatch);
  let match = callToss(state.activeMatch!, "heads");
  if (match.toss.userWon) match = chooseTossDecision(match, "bowl");
  assert.equal(match.stage, "ready");
  state = { ...state, activeMatch: match };

  const originalOrder = [...state.lineup.order];
  const nextOrder = [...originalOrder];
  [nextOrder[2], nextOrder[3]] = [nextOrder[3], nextOrder[2]];
  const nextImpact =
    (state.lineup.substituteIds ?? []).find((id) => id !== state.lineup.impactId) ??
    state.lineup.impactId;
  assert.ok(nextImpact);
  state = setUserLineup(state, {
    order: nextOrder,
    impactId: nextImpact,
    substituteIds: [...(state.lineup.substituteIds ?? [])],
  });
  assert.deepEqual(state.lineup.order, nextOrder);
  assert.equal(state.lineup.impactId, nextImpact);
  const userXI = state.activeMatch!.userIsHome
    ? state.activeMatch!.homeXI
    : state.activeMatch!.awayXI;
  assert.deepEqual(
    userXI.map((p) => p.id),
    nextOrder
  );
  assert.equal(state.activeMatch!.impactPlayer?.id, nextImpact);

  const live = startMatch(state.activeMatch!);
  assert.equal(live.stage, "live");
  assert.equal(live.impactPlayer?.id, nextImpact);
  assert.deepEqual(
    (live.userIsHome ? live.homeXI : live.awayXI).map((p) => p.id),
    nextOrder
  );
  state = { ...state, activeMatch: live };
  const blocked = setUserLineup(state, {
    order: [...nextOrder].reverse(),
    impactId: nextImpact,
    substituteIds: [...(state.lineup.substituteIds ?? [])],
  });
  assert.deepEqual(blocked.lineup.order, nextOrder);
  assert.equal(blocked.activeMatch?.stage, "live");
});

test("season: toss flow from startNextMatch (user win pick + CPU decision)", () => {
  let sawWin = false;
  let sawLoss = false;
  let sawUserBat = false;
  let sawUserBowl = false;
  for (let seed = 1; seed <= 30 && !(sawWin && sawLoss && sawUserBat && sawUserBowl); seed++) {
    let state = createSeason("DC", { seed });
    state = startNextMatch(state);
    const m = state.activeMatch!;
    assert.equal(m.stage, "toss");
    assert.equal(m.toss.called, false);
    assert.equal(m.toss.winner, null);
    assert.ok(m.userImpactPlan?.chase && m.userImpactPlan.defend);
    assert.ok(m.opponentImpactPlan?.chase && m.opponentImpactPlan.defend);
    assert.ok(impactRoleFitsScenario(m.userImpactPlan!.chase!.role, "chase"));
    assert.ok(impactRoleFitsScenario(m.userImpactPlan!.defend!.role, "defend"));
    assert.ok(impactRoleFitsScenario(m.opponentImpactPlan!.chase!.role, "chase"));
    assert.ok(impactRoleFitsScenario(m.opponentImpactPlan!.defend!.role, "defend"));
    const opponentOf = (match: MatchState) =>
      match.userTeam === match.homeTeam ? match.awayTeam : match.homeTeam;
    const tossed = callToss(m, seed % 2 === 0 ? "heads" : "tails");
    assert.ok(tossed.toss.winner === tossed.homeTeam || tossed.toss.winner === tossed.awayTeam);
    assert.equal(tossed.toss.called, true);
    if (tossed.toss.userWon) {
      sawWin = true;
      assert.equal(tossed.stage, "toss");
      assert.equal(tossed.toss.decision, undefined);
      const decision = seed % 3 === 0 ? "bat" : "bowl";
      const decided = chooseTossDecision(tossed, decision);
      assert.equal(decided.stage, "ready");
      assert.equal(decided.toss.decision, decision);
      const userScenario = impactScenarioForTeam(decided, "DC");
      const oppScenario = impactScenarioForTeam(decided, opponentOf(decided));
      assert.equal(userScenario, decision === "bat" ? "defend" : "chase");
      assert.equal(
        decided.impactPlayer?.id,
        m.userImpactPlan![userScenario!]!.id
      );
      assert.equal(
        decided.opponentImpactPlayer?.id,
        m.opponentImpactPlan![oppScenario!]!.id
      );
      const live = startMatch(decided);
      assert.equal(live.stage, "live");
      const userBatsFirst =
        (decision === "bat" && tossed.toss.winner === "DC") ||
        (decision === "bowl" && tossed.toss.winner !== "DC");
      assert.equal(live.innings[0].battingTeam === "DC", userBatsFirst);
      assert.equal(
        live.opponentImpactUsed,
        false,
        "the opponent holds its Impact Player until the second innings"
      );
      if (userBatsFirst) sawUserBat = true;
      else {
        sawUserBowl = true;
        assert.equal(live.awaitingBowler, true);
      }
      state = { ...state, activeMatch: live };
    } else {
      sawLoss = true;
      assert.equal(tossed.stage, "ready");
      assert.ok(tossed.toss.decision === "bat" || tossed.toss.decision === "bowl");
      const userScenario = impactScenarioForTeam(tossed, "DC");
      const oppScenario = impactScenarioForTeam(tossed, opponentOf(tossed));
      assert.equal(
        tossed.impactPlayer?.id,
        m.userImpactPlan![userScenario!]!.id
      );
      assert.equal(
        tossed.opponentImpactPlayer?.id,
        m.opponentImpactPlan![oppScenario!]!.id
      );
      // The CPU has already decided; the user can just start the match.
      const live = startMatch(tossed);
      assert.equal(live.stage, "live");
      const winnerBats = tossed.toss.decision === "bat";
      const battingTeam = winnerBats
        ? tossed.toss.winner
        : tossed.toss.winner === tossed.homeTeam
          ? tossed.awayTeam
          : tossed.homeTeam;
      assert.equal(live.innings[0].battingTeam, battingTeam);
      assert.equal(live.opponentImpactUsed, false);
      if (battingTeam === "DC") sawUserBat = true;
      else {
        sawUserBowl = true;
        assert.equal(live.awaitingBowler, live.innings[0].bowlingTeam === "DC");
      }
    }
  }
  // Over 30 seeds both toss outcomes should show up.
  assert.ok(sawWin, "expected to see a user toss win");
  assert.ok(sawLoss, "expected to see a CPU toss win");
  assert.ok(sawUserBat && sawUserBowl, "expected both batting-first and bowling-first starts");
});

test("season: fast-forward innings simulates only the current innings and records the finish", () => {
  let state = createSeason("MI", { seed: 47 });
  state = startNextMatch(state);
  const fixture = nextUserFixture(state)!;
  assert.ok(state.activeMatch);
  const tossed = callToss(state.activeMatch!, "heads");
  const ready = tossed.toss.userWon
    ? chooseTossDecision(tossed, "bat")
    : tossed;
  const live = startMatch(ready);
  assert.equal(live.stage, "live");
  const userBatsFirst = live.innings[0].battingTeam === "MI";
  state = { ...state, activeMatch: live };

  const halfway = fastForwardActiveInnings(state);
  assert.equal(halfway.activeMatch?.stage, "break");
  assert.equal(halfway.activeMatch?.innings.length, 1);
  assert.equal(halfway.activeMatch?.innings[0].closed, true);
  assert.equal(halfway.activeMatch?.currentInnings, 0);
  assert.equal(halfway.activeMatch?.result, undefined);
  assert.equal(halfway.activeMatch?.impactUsed, false);
  assert.equal(
    halfway.activeMatch?.opponentImpactUsed,
    false,
    "both sides hold Impact through the first innings"
  );
  // The match is not recorded until the chase is complete.
  assert.equal(halfway.results[fixture.id], undefined);
  assert.equal(halfway.lastUserFixtureId, undefined);
  assert.equal(halfway.lastUserMatch, undefined);

  const second = startSecondInnings(halfway.activeMatch!);
  assert.equal(second.stage, "live");
  assert.equal(second.impactUsed, false);
  assert.equal(second.opponentImpactUsed, true);
  const done = fastForwardActiveInnings({ ...halfway, activeMatch: second });
  assert.equal(done.activeMatch, null);
  assert.ok(done.results[fixture.id]);
  assert.equal(done.lastUserFixtureId, fixture.id);
  assert.ok(done.lastUserMatch);
  assert.equal(done.lastUserMatch!.stage, "complete");
  assert.equal(done.lastUserMatch!.innings.length, 2);
  assert.equal(done.lastUserMatch!.impactUsed, true);
  assert.equal(done.lastUserMatch!.opponentImpactUsed, true);
  const opponentScenario = userBatsFirst ? "chase" : "defend";
  assert.equal(
    done.lastUserMatch!.opponentImpactPlayer?.id,
    done.lastUserMatch!.opponentImpactPlan![opponentScenario]!.id
  );
  // Finishing the user match also completes the rest of the round.
  assert.equal(Object.keys(done.results).length, 5);
  assert.equal(fastForwardActiveInnings(done), done);
});

/* ------------------------------------------------------------------ */
/* storage                                                             */
/* ------------------------------------------------------------------ */

test("storage: read/write/clear with validation and corruption safety", () => {
  const store = new Map<string, string>();
  const fakeWindow = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  };
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, "window");
  const previous = (globalThis as { window?: unknown }).window;
  Object.defineProperty(globalThis, "window", {
    value: fakeWindow,
    configurable: true,
    writable: true,
  });
  try {
    assert.equal(readSeason(), null);
    const state = createSeason("KKR", { seed: 9, now: 1 });
    writeSeason(state);
    assert.ok(store.has(SEASON_KEY));
    const loaded = readSeason();
    assert.equal(loaded?.userTeam, "KKR");
    assert.equal(loaded?.seed, 9);
    assert.equal(loaded?.fixtures.length, 70);

    // Corrupt JSON -> null.
    store.set(SEASON_KEY, "{not json");
    assert.equal(readSeason(), null);
    // Wrong shape / version -> null.
    store.set(SEASON_KEY, JSON.stringify({ ...state, version: 2 }));
    assert.equal(readSeason(), null);
    store.set(SEASON_KEY, JSON.stringify({ ...state, userTeam: "XYZ" }));
    assert.equal(readSeason(), null);
    store.set(SEASON_KEY, JSON.stringify({ ...state, fixtures: [] }));
    assert.equal(readSeason(), null);

    writeSeason(state);
    clearSeason();
    assert.equal(store.has(SEASON_KEY), false);
    assert.equal(readSeason(), null);
  } finally {
    if (hadWindow) {
      Object.defineProperty(globalThis, "window", {
        value: previous,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as { window?: unknown }).window;
    }
  }
});

test("storage: backfills opponent Impact plans for saves created before the feature", () => {
  const store = new Map<string, string>();
  const fakeWindow = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  };
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, "window");
  const previous = (globalThis as { window?: unknown }).window;
  Object.defineProperty(globalThis, "window", {
    value: fakeWindow,
    configurable: true,
    writable: true,
  });
  try {
    let state = createSeason("MI", { seed: 33 });
    state = startNextMatch(state);
    const active = state.activeMatch!;
    const tossed = callToss(active, "heads");
    const ready = tossed.toss.userWon
      ? chooseTossDecision(tossed, "bat")
      : tossed;
    assert.equal(ready.stage, "ready");

    const legacyActive = clone(ready) as Partial<MatchState> & Record<string, unknown>;
    delete legacyActive.opponentImpactPlayer;
    delete legacyActive.opponentImpactUsed;
    delete legacyActive.opponentImpactPlan;
    delete legacyActive.userImpactPlan;
    const legacyLast = clone(ready) as Partial<MatchState> & Record<string, unknown>;
    legacyLast.stage = "complete";
    delete legacyLast.opponentImpactPlayer;
    delete legacyLast.opponentImpactUsed;
    delete legacyLast.opponentImpactPlan;
    const legacySave = clone(state) as unknown as Record<string, unknown>;
    legacySave.activeMatch = legacyActive;
    legacySave.lastUserMatch = legacyLast;
    store.set(SEASON_KEY, JSON.stringify(legacySave));

    const loaded = readSeason();
    assert.ok(loaded?.activeMatch);
    const loadedActive = loaded!.activeMatch!;
    assert.ok(loadedActive.opponentImpactPlan);
    assert.ok(loadedActive.opponentImpactPlan.chase);
    assert.ok(loadedActive.opponentImpactPlan.defend);
    assert.ok(
      impactRoleFitsScenario(
        loadedActive.opponentImpactPlan.chase!.role,
        "chase"
      )
    );
    assert.ok(
      impactRoleFitsScenario(
        loadedActive.opponentImpactPlan.defend!.role,
        "defend"
      )
    );
    const opponent =
      loadedActive.userTeam === loadedActive.homeTeam
        ? loadedActive.awayTeam
        : loadedActive.homeTeam;
    const scenario = impactScenarioForTeam(loadedActive, opponent);
    assert.ok(scenario);
    assert.equal(
      loadedActive.opponentImpactPlayer?.id,
      loadedActive.opponentImpactPlan[scenario!]!.id
    );
    assert.equal(loadedActive.opponentImpactUsed, false);
    assert.equal(loaded!.lastUserMatch?.opponentImpactPlayer, null);
    assert.equal(loaded!.lastUserMatch?.opponentImpactUsed, false);
  } finally {
    if (hadWindow) {
      Object.defineProperty(globalThis, "window", {
        value: previous,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as { window?: unknown }).window;
    }
  }
});

test("storage: old saves repair ineligible overseas Impact nominees", () => {
  const store = new Map<string, string>();
  const fakeWindow = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  };
  const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, "window");
  const previous = (globalThis as { window?: unknown }).window;
  Object.defineProperty(globalThis, "window", {
    value: fakeWindow,
    configurable: true,
    writable: true,
  });
  try {
    let state = createSeason("MI", { seed: 33 });
    state = startNextMatch(state);
    const active = state.activeMatch!;
    const tossed = callToss(active, "heads");
    const ready = tossed.toss.userWon
      ? chooseTossDecision(tossed, "bat")
      : tossed;
    const userXI = ready.userIsHome ? ready.homeXI : ready.awayXI;
    const opponent = ready.userIsHome ? ready.awayTeam : ready.homeTeam;
    const opponentXI = ready.userIsHome ? ready.awayXI : ready.homeXI;
    assert.equal(overseasCount(userXI), 4);
    assert.equal(overseasCount(opponentXI), 4);
    const overseasUser = activeSquad(ready.userTeam).find(
      (p) => p.overseas && !userXI.some((x) => x.id === p.id)
    )!;
    const overseasOpp = activeSquad(opponent).find(
      (p) => p.overseas && !opponentXI.some((x) => x.id === p.id)
    )!;
    assert.ok(overseasUser && overseasOpp);

    // Pre-named-subs save: only a single overseas Impact nomination, with
    // overseas plan entries and no substitute arrays.
    const legacyActive = clone(ready) as Partial<MatchState> &
      Record<string, unknown>;
    legacyActive.impactPlayer = toMatchPlayer(overseasUser);
    legacyActive.impactUsed = false;
    legacyActive.userImpactPlan = {
      chase: toMatchPlayer(overseasUser),
      defend: toMatchPlayer(overseasUser),
    };
    delete legacyActive.userSubstitutes;
    legacyActive.opponentImpactPlayer = toMatchPlayer(overseasOpp);
    legacyActive.opponentImpactUsed = false;
    legacyActive.opponentImpactPlan = {
      chase: toMatchPlayer(overseasOpp),
      defend: toMatchPlayer(overseasOpp),
    };
    delete legacyActive.opponentSubstitutes;

    const legacyLast = clone(ready) as Partial<MatchState> &
      Record<string, unknown>;
    legacyLast.stage = "complete";
    legacyLast.impactPlayer = toMatchPlayer(overseasUser);
    legacyLast.impactUsed = false;
    legacyLast.userSubstitutes = [toMatchPlayer(overseasUser)];
    legacyLast.opponentImpactPlayer = toMatchPlayer(overseasOpp);
    legacyLast.opponentImpactUsed = false;
    legacyLast.opponentSubstitutes = [toMatchPlayer(overseasOpp)];

    const legacySave = clone(state) as unknown as Record<string, unknown>;
    legacySave.activeMatch = legacyActive;
    legacySave.lastUserMatch = legacyLast;
    store.set(SEASON_KEY, JSON.stringify(legacySave));

    const loaded = readSeason();
    assert.ok(loaded?.activeMatch && loaded.lastUserMatch);
    const loadedActive = loaded!.activeMatch!;
    assert.equal(loadedActive.userSubstitutes.length, 5);
    assert.ok(loadedActive.impactPlayer);
    assert.equal(loadedActive.impactPlayer!.overseas, false);
    assert.ok(
      loadedActive.userSubstitutes.some(
        (p) => p.id === loadedActive.impactPlayer!.id
      )
    );
    assert.ok(impactPlayerAllowed(userXI, loadedActive.impactPlayer));
    assert.equal(loadedActive.userImpactPlan?.chase ?? null, null);
    assert.equal(loadedActive.userImpactPlan?.defend ?? null, null);
    assert.equal(loadedActive.opponentSubstitutes.length, 5);
    assert.ok(loadedActive.opponentImpactPlayer);
    assert.equal(loadedActive.opponentImpactPlayer!.overseas, false);
    assert.ok(
      loadedActive.opponentSubstitutes.some(
        (p) => p.id === loadedActive.opponentImpactPlayer!.id
      )
    );
    assert.ok(
      impactPlayerAllowed(opponentXI, loadedActive.opponentImpactPlayer)
    );
    assert.equal(loadedActive.opponentImpactPlan?.chase ?? null, null);
    assert.equal(loadedActive.opponentImpactPlan?.defend ?? null, null);
    assert.equal(loaded!.lastUserMatch!.impactPlayer, null);
    assert.equal(loaded!.lastUserMatch!.opponentImpactPlayer, null);

    // When named substitutes exist, only they may be used: all-overseas
    // substitutes are blocked rather than replaced by an unlisted player.
    const strictActive = clone(legacyActive) as Partial<MatchState> &
      Record<string, unknown>;
    strictActive.userSubstitutes = [toMatchPlayer(overseasUser)];
    strictActive.opponentSubstitutes = [toMatchPlayer(overseasOpp)];
    const strictSave = clone(state) as unknown as Record<string, unknown>;
    strictSave.activeMatch = strictActive;
    store.set(SEASON_KEY, JSON.stringify(strictSave));
    const strictLoaded = readSeason();
    assert.ok(strictLoaded?.activeMatch);
    assert.equal(strictLoaded!.activeMatch!.userSubstitutes.length, 1);
    assert.equal(strictLoaded!.activeMatch!.impactPlayer, null);
    assert.equal(strictLoaded!.activeMatch!.opponentImpactPlayer, null);
  } finally {
    if (hadWindow) {
      Object.defineProperty(globalThis, "window", {
        value: previous,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as { window?: unknown }).window;
    }
  }
});

test("season: setUserLineup and acknowledge are pure (do not mutate inputs)", () => {
  const state = createSeason("SRH", { seed: 55 });
  const before = JSON.stringify(state);
  const next = setUserLineup(state, {
    order: [...state.lineup.order].reverse(),
    impactId: state.lineup.impactId,
  });
  assert.equal(JSON.stringify(state), before);
  assert.notDeepEqual(next.lineup.order, state.lineup.order);
  assert.equal(JSON.stringify(state), before);
  const acknowledged = acknowledgeUserResult(state);
  assert.equal(acknowledged, state);
  const unchanged = setUserLineup(state, state.lineup);
  assert.equal(JSON.stringify(state), before);
  assert.equal(unchanged.updatedAt >= state.updatedAt, true);
  // teamInjuries only returns active injuries for the requested team.
  assert.deepEqual(teamInjuries(state, "SRH"), []);
});

test("tactics: venue pitch, powerplay field cap, and left-hand matchups", () => {
  const chepauk = pitchReportFor("M. A. Chidambaram Stadium");
  const chinnaswamy = pitchReportFor("M. Chinnaswamy Stadium");
  assert.ok(chepauk.spin > chepauk.pace);
  assert.ok(chinnaswamy.battingEase > chepauk.battingEase);
  assert.equal(maxDeepFielders(12), 2);
  assert.equal(maxDeepFielders(40), 5);
  assert.equal(powerplayBalls(120), 36);
  assert.equal(powerplayBalls(48), 14);
  const pp = defaultFieldPosts("defend", 12);
  assert.equal(pp.length, 9);
  const rhbSlip = fieldZonePoint("slip", "RHB");
  const lhbSlip = fieldZonePoint("slip", "LHB");
  const rhbFine = fieldZonePoint("fineLeg", "RHB");
  const rhbGully = fieldZonePoint("gully", "RHB");
  const rhbThird = fieldZonePoint("thirdMan", "RHB");
  assert.ok(rhbSlip && rhbSlip.x < 50);
  assert.ok(lhbSlip && lhbSlip.x > 50);
  assert.ok(rhbFine && rhbSlip && rhbFine.x > rhbSlip.x);
  assert.ok(rhbGully && rhbGully.x < 50);
  assert.ok(rhbThird && rhbThird.x < 50);
  for (const preset of [
    "powerplay",
    "attack",
    "normal",
    "ring",
    "spin",
    "defend",
    "death",
  ] as const) {
    for (const balls of [12, 60, 90]) {
      const posts = defaultFieldPosts(preset, balls);
      const placements = defaultFieldPlacements(preset, balls);
      const report = validateFieldMap(makeFieldMap(preset, balls), balls);
      assert.equal(posts.length, 9);
      assert.equal(new Set(posts).size, 9);
      assert.equal(placements.length, 9);
      assert.equal(report.violations.length, 0, report.violations.join("; "));
      assert.ok(report.outside <= maxDeepFielders(balls));
      assert.equal(
        placements.filter((p) => isOutsideCircle(p.x, p.y)).length,
        report.outside
      );
    }
  }
  assert.equal(battingHandOf("Tilak Varma"), "LHB");
  assert.equal(battingHandOf("Rohit Sharma"), "RHB");
  const vsOff = matchupNote(
    { name: "Tilak Varma" },
    { name: "Sunil Narine", role: "AR" }
  );
  assert.equal(vsOff.edge, "bowler");
});

test("engine: timeout, bowling plan and field posts are captaincy actions", () => {
  let match = createMatch({
    fixtureId: "tac-1",
    label: "Tactics",
    homeTeam: "MI",
    awayTeam: "CSK",
    venue: "Wankhede Stadium",
    userTeam: "MI",
    homeXI: pickCpuXI("MI", []),
    awayXI: pickCpuXI("CSK", []),
    seed: 19,
  });
  assert.ok(match.pitch);
  assert.equal(match.fieldMap?.posts.length, 9);
  match = callToss(match, "heads");
  if (match.toss.userWon) match = chooseTossDecision(match, "bowl");
  match = startMatch(match);
  assert.equal(match.stage, "live");
  match = setBowlingPlan(match, "yorkers");
  assert.equal(match.bowlingPlan, "yorkers");
  match = setField(match, "attack");
  assert.equal(match.field, "attack");
  const before = match.fieldMap!.posts[0];
  match = cycleMatchFieldPost(match, 0);
  assert.equal(match.fieldMap?.custom, true);
  assert.notEqual(match.fieldMap?.posts[0], before);
  match = moveMatchFielder(match, 0, 20, 20, "RHB");
  assert.equal(match.fieldMap?.custom, true);
  match = resetMatchField(match);
  assert.equal(match.fieldMap?.custom, false);
  match = callTimeout(match);
  assert.equal(match.timeoutActive, true);
  assert.equal(match.timeoutsUsed?.[0], true);
  const again = callTimeout(match);
  assert.equal(again.timeoutsUsed?.[0], true);
  assert.equal(again.timeoutActive, true);
});

test("season: form and fatigue persist after a completed match", () => {
  let state = createSeason("MI", { seed: 808, now: 1_800_000_000_000 });
  state = startNextMatch(state);
  assert.ok(state.activeMatch);
  state = fastSimActiveMatch(state);
  assert.equal(state.activeMatch, null);
  assert.ok(state.playerCondition);
  assert.ok(Object.keys(state.playerCondition ?? {}).length > 0);
  const tired = Object.values(state.playerCondition ?? {}).some(
    (c) => c.fatigue > 0 || c.form !== 0
  );
  assert.equal(tired, true);
});

test("season: qualification outlook, recap and archived user scorecards", () => {
  let state = createSeason("MI", { seed: 909, now: 1_800_000_000_000 });
  const opening = qualificationOutlook(state);
  assert.equal(opening.remaining, 14);
  assert.match(opening.headline, /14 league matches/);

  state = startNextMatch(state);
  assert.ok(state.activeMatch);
  const fixtureId = state.activeMatch!.fixtureId;
  state = fastSimActiveMatch(state);
  assert.equal(state.activeMatch, null);
  const archived = archivedUserMatch(state, fixtureId);
  assert.ok(archived);
  assert.equal(archived!.fixtureId, fixtureId);
  assert.ok(archived!.innings.length >= 1);
  assert.equal(state.userMatchArchive?.[fixtureId]?.commentary.length, 0);

  const after = qualificationOutlook(state);
  assert.equal(after.played, 1);
  assert.equal(after.remaining, 13);
  assert.ok(after.headline.length > 0);

  const recap = seasonRecap(state);
  assert.ok(Array.isArray(recap.keyWins));
  assert.ok(Array.isArray(recap.orangeRace));
  const resultNews = state.news.find((n) => n.kind === "result" && n.fixtureId === fixtureId);
  assert.ok(resultNews);
});

test("venues: every IPL venue has average score and chase/bat-first tendency", () => {
  for (const team of TEAMS) {
    const stats = venueStatsFor(team.venue);
    assert.equal(stats.venue, team.venue);
    assert.ok(stats.averageScore >= 140 && stats.averageScore <= 210, team.venue);
    assert.ok(stats.chaseWinPct >= 10 && stats.chaseWinPct <= 90, team.venue);
    assert.equal(stats.chaseWinPct + stats.batFirstWinPct, 100);
    const trend = venueTendency(stats);
    assert.ok(trend.pct >= 50);
    assert.equal(trend.fullLabel.includes(`${trend.pct}%`), true);
    assert.ok(venueBrief(team.venue).includes(String(stats.averageScore)));
  }
  // Fallback venues still produce sensible numbers.
  const fallback = venueStatsFor("Neutral Venue");
  assert.equal(fallback.chaseWinPct + fallback.batFirstWinPct, 100);
  assert.ok(fallback.averageScore > 100);
});

test("venues: match outcome says whether the winner chased or batted first", () => {
  assert.equal(
    winModeFor("MI", [{ team: "MI" }, { team: "CSK" }]),
    "batting-first"
  );
  assert.equal(
    winModeFor("CSK", [{ team: "MI" }, { team: "CSK" }]),
    "chasing"
  );
  assert.equal(winModeFor("MI", [{ team: "MI" }]), null);
  assert.equal(
    winModeLabel(winModeFor("CSK", [{ team: "MI" }, { team: "CSK" }])),
    "Won chasing"
  );
  assert.equal(
    winModeLabel(winModeFor("MI", [{ team: "MI" }, { team: "CSK" }])),
    "Won batting first"
  );
  assert.equal(winModeLabel(null, true), "Won in Super Over");
});
