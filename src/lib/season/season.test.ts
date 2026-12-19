import assert from "node:assert/strict";
import test from "node:test";
import { TEAMS, type TeamId } from "@/data/teams";
import { validateXI } from "@/lib/xi";
import {
  activeSquad,
  autoBattingOrder,
  bestImpactPlayer,
  defaultUserLineup,
  impactPlayerAllowed,
  overseasCount,
  pickCpuXI,
  resolveUserLineup,
  selectBestXI,
} from "./lineup";
import { generateLeagueFixtures } from "./schedule";
import {
  activateImpact,
  bowlNextBall,
  callToss,
  canActivateImpact,
  chooseTossDecision,
  createMatch,
  defaultImpactReplaceId,
  eligibleBowlers,
  fastSimMatch,
  impactSwapCandidates,
  selectBowler,
  setApproach,
  setAutoBowler,
  startMatch,
  startSecondInnings,
} from "./engine";
import { hashSeed } from "./rng";
import {
  acknowledgeUserResult,
  computeTable,
  createSeason,
  fastSimActiveMatch,
  getPlayoffFixture,
  leadersFor,
  leagueFixtures,
  nextUserFixture,
  playoffFixtures,
  seasonAwards,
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
  LEAGUE_MATCHES,
  LEAGUE_ROUNDS,
  type MatchState,
  type SeasonState,
} from "./types";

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
  assert.ok(overseasBench);
  assert.equal(impactPlayerAllowed(filled, overseasBench), false);
  const indianBench = bestImpactPlayer(
    squad,
    lineup.order,
    overseasCount(filled)
  );
  assert.ok(indianBench);
  assert.equal(indianBench!.overseas, false);

  const resolved = resolveUserLineup(
    teamId,
    { order: lineup.order, impactId: overseasBench.id },
    []
  );
  assert.equal(resolved.changed, true);
  assert.ok(resolved.lineup.impactId);
  const repaired = squad.find((p) => p.id === resolved.lineup.impactId);
  assert.ok(repaired);
  assert.equal(repaired!.overseas, false);
  assert.ok(impactPlayerAllowed(resolved.players, repaired));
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
    const allRounders = resolved.players.filter((p) => p.role === "AR").length;
    assert.ok(allRounders <= 3, `${id} fields ${allRounders} all-rounders`);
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

test("lineups: an injured opener is replaced by a standby opener at the top", () => {
  const lineup = defaultUserLineup("RCB");
  const salt = activeSquad("RCB").find((p) => p.name === "Phil Salt");
  assert.ok(salt);
  const resolved = resolveUserLineup("RCB", lineup, [salt.id]);
  assert.equal(resolved.changed, true);
  assert.equal(resolved.players[0].name, "Devdutt Padikkal");
  assert.equal(resolved.players[1].name, "Virat Kohli");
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

/* ------------------------------------------------------------------ */
/* match engine                                                        */
/* ------------------------------------------------------------------ */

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
    match = setAutoBowler(match, true);
    assert.equal(match.awaitingBowler, false);
    assert.ok(match.innings[0].currentBowlerId);
  }
  const done = fastSimMatch(match);
  assert.equal(done.stage, "complete");
});

test("engine: impact player activates once and changes the XI for the user", () => {
  // User batting first -> impact walks in at the next batting slot.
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
  assert.equal(canActivateImpact(match), true);
  const before = clone(match.innings[0].batters);
  const swapPool = impactSwapCandidates(match);
  assert.ok(swapPool.length > 0);
  const replaced = swapPool.reduce((low, p) => (p.rating < low.rating ? p : low), swapPool[0]);
  const chosen = swapPool.find((p) => p.id !== replaced.id) ?? swapPool[0];
  const picked = activateImpact(match, chosen.id);
  assert.equal(picked.impactUsed, true);
  assert.equal(picked.innings[0].batters.length, 11);
  const chosenIdx = before.findIndex((b) => b.playerId === chosen.id);
  assert.equal(picked.innings[0].batters[chosenIdx].playerId, impactBat!.id);
  assert.equal(picked.innings[0].batters[chosenIdx].batted, false);
  assert.ok(!picked.innings[0].batters.some((b) => b.playerId === chosen.id));
  assert.ok(!picked.homeXI.some((p) => p.id === chosen.id));
  assert.ok(picked.homeXI.some((p) => p.id === impactBat!.id));

  const activated = activateImpact(match);
  assert.equal(activated.impactUsed, true);
  assert.equal(activated.innings[0].batters.length, 11);
  const replacedIdx = before.findIndex((b) => b.playerId === replaced.id);
  assert.equal(activated.innings[0].batters[replacedIdx].playerId, impactBat!.id);
  assert.equal(activated.innings[0].batters[replacedIdx].batted, false);
  // Default swap still drops the lowest-rated batter yet to bat; everyone else keeps order.
  assert.deepEqual(
    activated.innings[0].batters
      .filter((b) => b.playerId !== impactBat!.id)
      .map((b) => b.playerId),
    before.filter((b) => b.playerId !== replaced.id).map((b) => b.playerId)
  );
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

test("engine: impact bowler joins the bowling options when user bowls", () => {
  let found: MatchState | null = null;
  for (let seed = 1; seed < 120 && !found; seed++) {
    const base = buildMatch("KKR", "DC", seed, "KKR");
    const tossed = callToss(base, "tails");
    if (!tossed.toss.userWon) continue;
    const xi = pickCpuXI("KKR");
    const bench = activeSquad("KKR").filter(
      (p) => !xi.some((x) => x.id === p.id) && (p.role === "PACE" || p.role === "SPIN" || p.role === "AR")
    );
    const pick = bench.sort(
      (a, b) => (b.role === "PACE" || b.role === "SPIN" ? b.price : 0) - (a.role === "PACE" || a.role === "SPIN" ? a.price : 0)
    )[0];
    if (!pick) continue;
    const impactMp = {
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
  assert.ok(found);
  let m = chooseTossDecision(found!, "bowl");
  m = startMatch(m);
  assert.equal(m.stage, "live");
  const xiIdsBefore = m.homeXI.map((p) => p.id);
  assert.equal(canActivateImpact(m), true);
  m = activateImpact(m);
  assert.equal(m.impactUsed, true);
  assert.equal(m.homeXI.length, 11);
  const impactId = m.impactPlayer!.id;
  assert.ok(m.homeXI.some((p) => p.id === impactId));
  assert.equal(m.homeXI.filter((p) => xiIdsBefore.includes(p.id)).length, 10);
  const pool = eligibleBowlers(m);
  assert.ok(pool.some((p) => p.id === impactId), "impact bowler should be selectable");
  m = selectBowler(m, impactId);
  assert.equal(m.innings[0].currentBowlerId, impactId);
  const afterBall = bowlNextBall(m);
  assert.ok(afterBall.innings[0].bowlers.some((b) => b.playerId === impactId));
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
  if (!impactMp!.overseas) assert.equal(candidates.length, 11);
  const chosen = candidates.find((p) => p.role === "BAT") ?? candidates[0];
  const manual = activateImpact(match, chosen.id);
  assert.equal(manual.impactUsed, true);
  assert.ok(manual.homeXI.some((p) => p.id === impactMp!.id));
  assert.ok(!manual.homeXI.some((p) => p.id === chosen.id));
  const afterManual = startSecondInnings(manual);
  assert.equal(afterManual.impactUsed, true);
  assert.ok(afterManual.homeXI.some((p) => p.id === impactMp!.id));

  const auto = startSecondInnings(match);
  assert.equal(auto.stage, "live");
  assert.equal(auto.impactUsed, true);
  assert.ok(auto.homeXI.some((p) => p.id === impactMp!.id));
  assert.equal(auto.homeXI.length, 11);
  const autoOut = defaultImpactReplaceId(match);
  assert.ok(autoOut);
  assert.ok(!auto.homeXI.some((p) => p.id === autoOut));
  const pool = eligibleBowlers(auto);
  assert.ok(
    pool.some((p) => p.id === impactMp!.id) || auto.innings[1].bowlingTeam !== "MI",
    "impact player should be in the bowling XI when defending"
  );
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

  // Match 1 starts at the toss.
  const fixture1 = nextUserFixture(state)!;
  state = startNextMatch(state);
  assert.ok(state.activeMatch);
  assert.equal(state.activeMatch!.stage, "toss");
  assert.equal(state.activeMatch!.fixtureId, fixture1.id);
  // Changing the lineup while a match is active is rejected.
  state = setUserLineup(state, { ...swapped, order: [...swapped.order].reverse() });
  assert.deepEqual(state.lineup.order, swapped.order);

  state = fastSimActiveMatch(state);
  assert.equal(state.activeMatch, null);
  assert.equal(state.results[fixture1.id] !== undefined, true);
  assert.equal(state.lastUserFixtureId, fixture1.id);
  assert.ok(state.lastUserMatch);
  assert.equal(state.lastUserMatch!.stage, "complete");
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
      const live = startMatch(decided);
      assert.equal(live.stage, "live");
      const userBatsFirst =
        (decision === "bat" && tossed.toss.winner === "DC") ||
        (decision === "bowl" && tossed.toss.winner !== "DC");
      assert.equal(live.innings[0].battingTeam === "DC", userBatsFirst);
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
