import assert from "node:assert/strict";
import test from "node:test";
import { PLAYERS } from "@/data/players";
import { TEAMS, type Player, type Role } from "@/data/teams";
import { hydrateSeasonCatalog } from "@/lib/season/catalog";
import careerJson from "@/data/careerRecords.json";
import ratingsJson from "@/data/playerRatings.json";
import t20Json from "@/data/t20Records.json";
import { autoPickXI } from "@/lib/autoPick";
import { activeSquad, selectBestXI } from "@/lib/season/lineup";
import {
  battingAptitude,
  bowlingAptitude,
  fieldingAptitude,
  playerRating,
  playerSkills,
  ratingProfileOf,
  skillLabel,
  toMatchPlayer,
} from "@/lib/season/ratings";
import type { MatchPlayer } from "@/lib/season/types";
import { roleBaselineProfile } from "./baseline";
import { RATING_MODEL_VERSION, buildPlayerRatingProfile } from "./model";
import {
  T20_FORMAT_WEIGHTS,
  T20_MODEL_TEAMS,
  T20_MODEL_VERSION,
  T20_RECENCY_DECAY,
  T20_REFERENCE_SEASON,
  buildT20PlayerRatingProfile,
} from "./t20Model";
import type {
  CareerRecordsFile,
  PlayerRatingsFile,
  RatingModelPlayer,
  T20FormatKey,
  T20FormatRecord,
  T20PhaseKey,
  T20PlayerRecord,
  T20RecordsFile,
  T20SeasonRecord,
} from "./types";

const RATINGS = ratingsJson as PlayerRatingsFile;
const CAREERS = careerJson as CareerRecordsFile;
const T20 = t20Json as T20RecordsFile;

hydrateSeasonCatalog({
  teams: TEAMS,
  players: PLAYERS,
  ratings: RATINGS.players,
});

/** Active squads for every franchise — the scope of the T20-only model. */
const T20_SCOPE_IDS = new Set(
  PLAYERS.filter(
    (p) =>
      p.team != null &&
      T20_MODEL_TEAMS.includes(p.team) &&
      !p.retired &&
      p.status !== "released"
  ).map((p) => p.id)
);

function withoutPrice(matchPlayer: MatchPlayer): Omit<MatchPlayer, "price"> {
  const { price, ...rest } = matchPlayer;
  void price;
  return rest;
}

function modelInput(p: Player): RatingModelPlayer {
  return { id: p.id, role: p.role, stats: p.stats };
}

function t20ModelInput(p: Player) {
  return {
    id: p.id,
    role: p.role,
    birthDate: CAREERS.players[p.id]?.birthDate ?? null,
  };
}

function expectedProfile(p: Player) {
  if (T20_SCOPE_IDS.has(p.id)) {
    return buildT20PlayerRatingProfile(
      t20ModelInput(p),
      (T20.players[p.id] as T20PlayerRecord | undefined) ?? null
    );
  }
  return buildPlayerRatingProfile(
    modelInput(p),
    CAREERS.players[p.id] ?? null
  );
}

const zeroBatting = () => ({
  runs: 0,
  balls: 0,
});
const zeroBowling = () => ({
  balls: 0,
  runs: 0,
  wickets: 0,
});

interface SeasonOptions {
  matches?: number;
  runs?: number;
  ballsFaced?: number;
  dismissals?: number;
  bowlingBalls?: number;
  runsConceded?: number;
  wickets?: number;
  catches?: number;
  stumpings?: number;
  battingPhases?: Partial<Record<T20PhaseKey, { runs: number; balls: number }>>;
  bowlingPhases?: Partial<
    Record<T20PhaseKey, { balls: number; runs: number; wickets: number }>
  >;
}

function makeSeason(opts: SeasonOptions): T20SeasonRecord {
  const phasesBat = {
    powerplay: opts.battingPhases?.powerplay ?? zeroBatting(),
    middle: opts.battingPhases?.middle ?? zeroBatting(),
    death: opts.battingPhases?.death ?? zeroBatting(),
  };
  const phasesBowl = {
    powerplay: opts.bowlingPhases?.powerplay ?? zeroBowling(),
    middle: opts.bowlingPhases?.middle ?? zeroBowling(),
    death: opts.bowlingPhases?.death ?? zeroBowling(),
  };
  const runs = opts.runs ?? 0;
  const balls = opts.ballsFaced ?? 0;
  const dismissals = opts.dismissals ?? 0;
  const bBalls = opts.bowlingBalls ?? 0;
  const bRuns = opts.runsConceded ?? 0;
  const wickets = opts.wickets ?? 0;
  return {
    matches: opts.matches ?? 1,
    batting: {
      inns: balls > 0 ? (opts.matches ?? 1) : 0,
      runs,
      balls,
      dismissals,
      phases: phasesBat,
    },
    bowling: {
      inns: bBalls > 0 ? (opts.matches ?? 1) : 0,
      balls: bBalls,
      runs: bRuns,
      wickets,
      phases: phasesBowl,
    },
    fielding: {
      catches: opts.catches ?? 0,
      stumpings: opts.stumpings ?? 0,
    },
  };
}

function makeFormat(
  seasons: Record<string, T20SeasonRecord>
): T20FormatRecord {
  return { seasons };
}

function makeT20Record(
  role: Role,
  formats: Partial<Record<T20FormatKey, T20FormatRecord>>
): T20PlayerRecord {
  return {
    name: "Synthetic Player",
    role,
    cricsheetNames: [],
    formats,
  };
}

test("ratings: checked-in profiles are reproducible from cricket records only", () => {
  assert.equal(RATINGS.meta.modelVersion, RATING_MODEL_VERSION);
  assert.equal(Object.keys(RATINGS.players).length, PLAYERS.length);
  assert.equal(RATINGS.meta.t20Model?.version, T20_MODEL_VERSION);
  assert.deepEqual(T20_MODEL_TEAMS, [
    "MI",
    "CSK",
    "RCB",
    "KKR",
    "DC",
    "PBKS",
    "RR",
    "SRH",
    "GT",
    "LSG",
  ]);
  assert.equal(T20_SCOPE_IDS.size, 249);
  assert.equal(RATINGS.meta.t20Model?.players, T20_SCOPE_IDS.size);
  assert.deepEqual(RATINGS.meta.t20Model?.formatWeights, T20_FORMAT_WEIGHTS);
  assert.equal(RATINGS.meta.t20Model?.recencyDecay, T20_RECENCY_DECAY);
  assert.equal(RATINGS.meta.t20Model?.referenceSeason, T20_REFERENCE_SEASON);

  const sourceCounts = { "career-record": 0, "ipl-only": 0, "role-baseline": 0 };
  const confidenceCounts = { low: 0, medium: 0, high: 0 };

  for (const player of PLAYERS) {
    const profile = RATINGS.players[player.id];
    assert.ok(profile, `${player.name} should have a checked-in rating profile`);
    const built = expectedProfile(player);
    assert.deepEqual(
      built,
      profile,
      `${player.name} should reproduce exactly from the rating model`
    );

    // An auction/contract price passed alongside the model input must never
    // change any rating field.
    const withPrice =
      T20_SCOPE_IDS.has(player.id)
        ? { ...t20ModelInput(player), price: 123.45 }
        : { ...modelInput(player), price: 123.45 };
    const builtWithPrice = T20_SCOPE_IDS.has(player.id)
      ? buildT20PlayerRatingProfile(
          withPrice,
          (T20.players[player.id] as T20PlayerRecord | undefined) ?? null
        )
      : buildPlayerRatingProfile(
          withPrice as RatingModelPlayer,
          CAREERS.players[player.id] ?? null
        );
    assert.deepEqual(
      builtWithPrice,
      profile,
      `${player.name} rating must ignore a price field`
    );

    assert.ok(profile.ovr >= 1 && profile.ovr <= 100);
    assert.ok(profile.potential >= profile.ovr, `${player.name} potential < OVR`);
    for (const key of [
      "batting",
      "bowling",
      "fielding",
      "potential",
      "xFactor",
      "consistency",
      "bigMatch",
      "adaptability",
    ] as const) {
      assert.ok(profile[key] >= 1 && profile[key] <= 100, `${player.name}.${key}`);
    }
    assert.ok(
      profile.experience >= 0 && profile.experience <= 100,
      `${player.name}.experience`
    );
    assert.equal(profile.ageKnown, profile.age !== null);
    if (profile.source === "role-baseline") {
      const baseline = roleBaselineProfile(player.role);
      assert.equal(profile.confidence, "low");
      assert.equal(profile.sampleMatches, 0);
      assert.deepEqual(profile.formats, []);
      assert.equal(profile.ovr, baseline.ovr);
      assert.equal(profile.experience, baseline.experience);
      const t20 = T20.players[player.id];
      const t20Matches = t20
        ? Object.values(t20.formats).reduce(
            (sum, format) =>
              sum +
              Object.values(format?.seasons ?? {}).reduce(
                (seasonSum, season) => seasonSum + season.matches,
                0
              ),
            0
          )
        : 0;
      // Empty samples stay at or below the role baseline. A player can still
      // be role-baseline with off-role T20 evidence (e.g. a spinner who has
      // batted but not yet bowled a usable sample).
      if (t20Matches === 0) {
        assert.ok(profile.batting <= baseline.batting);
        assert.ok(profile.bowling <= baseline.bowling);
      }
    }
    if (T20_SCOPE_IDS.has(player.id)) {
      assert.equal(profile.model, T20_MODEL_VERSION);
      assert.ok(
        profile.formats.every((f) => f === "ipl" || f === "t20i" || f === "t20"),
        `${player.name} T20 model must only list T20 format evidence`
      );
    } else {
      assert.equal(profile.model, undefined);
    }

    sourceCounts[profile.source] += 1;
    confidenceCounts[profile.confidence] += 1;
  }

  assert.deepEqual(RATINGS.meta.bySource, sourceCounts);
  assert.deepEqual(RATINGS.meta.byConfidence, confidenceCounts);
  assert.ok(sourceCounts["career-record"] > 0);
  assert.ok(sourceCounts["ipl-only"] > 0);
  assert.ok(sourceCounts["role-baseline"] > 0);
  assert.equal(RATINGS.meta.careerRecords, Object.keys(CAREERS.players).length);
});

test("ratings: T20-only profiles ignore non-T20 career format records", () => {
  // The checked-in active-squad profiles are built from T20 records + birth date
  // only. A player's ODI/Test/FC/List A numbers never enter the T20 builder.
  for (const team of T20_MODEL_TEAMS) {
    const sample = PLAYERS.find(
      (p) =>
        p.team === team &&
        !p.retired &&
        p.status !== "released" &&
        p.role === "BAT"
    );
    assert.ok(sample, `${team} should have an active batter`);
    const formats = T20.players[sample!.id]?.formats ?? {};
    const t20Only = Object.fromEntries(
      Object.entries(formats).filter(([key]) =>
        key === "ipl" || key === "t20i" || key === "otherT20"
      )
    );
    const before = buildT20PlayerRatingProfile(
      t20ModelInput(sample!),
      T20.players[sample!.id]
    );
    const after = buildT20PlayerRatingProfile(t20ModelInput(sample!), {
      ...T20.players[sample!.id],
      formats: t20Only as T20PlayerRecord["formats"],
    });
    assert.deepEqual(after, before);
    // Non-T20 career records exist for these internationals but are ignored.
    assert.ok(
      Object.keys(CAREERS.players[sample!.id]?.formats ?? {}).some((k) =>
        ["test", "odi", "fc", "listA"].includes(k)
      ),
      `${sample!.name} should carry non-T20 career records that stay out`
    );
    const stored = RATINGS.players[sample!.id];
    assert.equal(stored.model, T20_MODEL_VERSION);
    assert.deepEqual(stored, before);
  }

  // MI players with T20 phases carry valid stored phase rates.
  const bumrah = RATINGS.players["MI-jasprit-bumrah"];
  assert.ok(bumrah.phases?.bowling.death);
  assert.ok(bumrah.phases?.bowling.powerplay);
  assert.ok(bumrah.phases?.bowling.middle);
  assert.ok(
    typeof bumrah.phases?.bowling.death?.economy === "number" &&
      (bumrah.phases?.bowling.death?.economy ?? 0) > 0
  );
  assert.ok(bumrah.formatScores?.ipl);
  assert.ok(bumrah.formatScores?.t20i);

  // RCB/GT stars also carry T20-only format scores and phases.
  const kohli = RATINGS.players["RCB-virat-kohli"];
  assert.equal(kohli.model, T20_MODEL_VERSION);
  assert.ok(kohli.formatScores?.ipl?.batting);
  assert.ok(kohli.formatScores?.t20i?.batting);
  assert.ok(kohli.phases?.batting.powerplay);
  const rashid = RATINGS.players["GT-rashid-khan"];
  assert.equal(rashid.model, T20_MODEL_VERSION);
  assert.ok(rashid.formatScores?.ipl?.bowling);
  assert.ok(rashid.formatScores?.otherT20?.bowling);
  assert.ok(rashid.phases?.bowling.death);

  // No usable T20 record => role baseline with no invented phases.
  for (const id of ["MI-rahul-kumar", "GT-kumar-kushagra"]) {
    const baseline = RATINGS.players[id];
    assert.equal(baseline.source, "role-baseline");
    assert.equal(baseline.model, T20_MODEL_VERSION);
    assert.equal(baseline.phases, undefined);
    assert.equal(baseline.formatScores, undefined);
  }
});

test("ratings: T20 records cover every active squad and guard identities", () => {
  for (const team of T20_MODEL_TEAMS) {
    const active = PLAYERS.filter(
      (p) => p.team === team && !p.retired && p.status !== "released"
    );
    assert.equal(
      active.length,
      team === "MI" ? 24 : 25,
      `${team} active squad size`
    );
  }
  assert.deepEqual(
    Object.keys(T20.players).sort(),
    [...T20_SCOPE_IDS].sort(),
    "t20Records.json should contain exactly the active-squad players"
  );
  assert.equal(T20.meta.players, T20_SCOPE_IDS.size);
  assert.equal(RATINGS.meta.t20Model?.recordsFile, "src/data/t20Records.json");
  assert.equal(Object.keys(RATINGS.players).filter((id) => RATINGS.players[id].model === T20_MODEL_VERSION).length, 249);

  // Same-name players are separated by Cricsheet registry ID: Rashid Khan
  // (5f547c8b) excludes the Nepal and Belgium namesakes, and Cricsheet's
  // withheld Afghanistan matches leave his T20I sample below the threshold.
  const rashid = T20.players["GT-rashid-khan"];
  assert.deepEqual(rashid.cricsheetNames, ["Rashid Khan"]);
  assert.ok(rashid.identityNote?.includes("Afghanistan"));
  const rashidMatches = Object.values(rashid.formats).reduce(
    (sum, f) => sum + Object.values(f.seasons).reduce((s, x) => s + x.matches, 0),
    0
  );
  assert.equal(rashidMatches, 384);
  assert.equal(rashid.formats.t20i?.seasons["2018"]?.matches, 1);
  assert.equal(RATINGS.players["GT-rashid-khan"].formatScores?.t20i, undefined);
  assert.ok(T20.meta.notes.includes("withholds 166 Afghanistan"));

  // Arshad Khan appears under two scorecard names for the same registry ID.
  const arshad = T20.players["GT-arshad-khan"];
  assert.deepEqual(arshad.cricsheetNames, ["Arshad Khan", "Arshad Khan (2)"]);
  const arshadMatches = Object.values(arshad.formats).reduce(
    (sum, f) => sum + Object.values(f.seasons).reduce((s, x) => s + x.matches, 0),
    0
  );
  assert.equal(arshadMatches, 29);
});

test("ratings: OVR is current ability and stays separate from potential and traits", () => {
  const young = PLAYERS.find((p) => p.name === "Vaibhav Sooryavanshi");
  assert.ok(young);
  const profile = ratingProfileOf(young!);
  assert.equal(playerRating(young!), profile.ovr);
  assert.ok(
    profile.potential > profile.ovr,
    "a high-upside young player should have potential above current OVR"
  );
  assert.equal(profile.trajectory, "rising");

  const baseline = roleBaselineProfile("BAT");
  assert.equal(baseline.ovr, 48);
  assert.equal(baseline.potential, 48);
  assert.equal(baseline.confidence, "low");
  assert.equal(baseline.source, "role-baseline");

  const unknown = { id: "NO-unknown-player", role: "SPIN" as const };
  assert.deepEqual(ratingProfileOf(unknown), roleBaselineProfile("SPIN"));
  assert.equal(playerRating(unknown), 47);

  for (const role of ["BAT", "WK", "AR", "PACE", "SPIN"] as const) {
    const empty = buildT20PlayerRatingProfile({ id: "empty", role }, null);
    const base = roleBaselineProfile(role);
    assert.equal(empty.ovr, base.ovr, `${role} default OVR`);
    assert.equal(empty.confidence, "low");
    assert.equal(empty.source, "role-baseline");
    assert.deepEqual(empty.formats, []);
    assert.equal(empty.sampleMatches, 0);
    assert.equal(empty.phases, undefined);
    assert.equal(empty.formatScores, undefined);
    assert.equal(empty.model, T20_MODEL_VERSION);
  }
});

test("ratings: T20 model applies 60/25/15 starting weights and redistributes missing formats", () => {
  const huge = makeSeason({
    matches: 120,
    runs: 6000,
    ballsFaced: 4000,
    dismissals: 100,
    bowlingBalls: 4000,
    runsConceded: 5000,
    wickets: 140,
    catches: 30,
  });
  const all = makeT20Record("AR", {
    ipl: makeFormat({ "2026": huge }),
    t20i: makeFormat({ "2026": huge }),
    otherT20: makeFormat({ "2026": huge }),
  });
  const profile = buildT20PlayerRatingProfile({ id: "all", role: "AR" }, all);
  const shares = profile.formatScores!;
  assert.ok(Math.abs((shares.ipl?.share ?? 0) - T20_FORMAT_WEIGHTS.ipl) < 0.002);
  assert.ok(Math.abs((shares.t20i?.share ?? 0) - T20_FORMAT_WEIGHTS.t20i) < 0.002);
  assert.ok(
    Math.abs((shares.otherT20?.share ?? 0) - T20_FORMAT_WEIGHTS.otherT20) < 0.002
  );
  assert.ok(
    Math.abs(
      Object.values(shares).reduce((s, v) => s + (v?.share ?? 0), 0) - 1
    ) < 0.002
  );

  const noIpl = makeT20Record("AR", {
    t20i: makeFormat({ "2026": huge }),
    otherT20: makeFormat({ "2026": huge }),
  });
  const noIplProfile = buildT20PlayerRatingProfile(
    { id: "no-ipl", role: "AR" },
    noIpl
  );
  const noIplShares = noIplProfile.formatScores!;
  assert.equal(noIplShares.ipl, undefined);
  assert.ok(Math.abs((noIplShares.t20i?.share ?? 0) - 0.625) < 0.002);
  assert.ok(Math.abs((noIplShares.otherT20?.share ?? 0) - 0.375) < 0.002);
});

test("ratings: T20 format shares list only usable blend formats", () => {
  const record = makeT20Record("PACE", {
    ipl: makeFormat({
      "2026": makeSeason({
        matches: 20,
        bowlingBalls: 480,
        runsConceded: 600,
        wickets: 20,
        catches: 4,
      }),
    }),
    otherT20: makeFormat({
      "2026": makeSeason({
        matches: 2,
        bowlingBalls: 24,
        runsConceded: 36,
        wickets: 2,
      }),
    }),
  });
  const profile = buildT20PlayerRatingProfile(
    { id: "pace-threshold", role: "PACE" },
    record
  );
  assert.deepEqual(Object.keys(profile.formatScores ?? {}), ["ipl"]);
  const ipl = profile.formatScores?.ipl;
  assert.ok(ipl);
  assert.equal(ipl.share, 1);
  assert.ok(typeof ipl.bowling === "number");
  assert.equal(profile.formatScores?.otherT20, undefined);
  assert.deepEqual(profile.formats, ["ipl"]);
  assert.equal(profile.source, "ipl-only");

  // Checked-in MI profiles follow the same rule: Ashwani Kumar's 9
  // recency-weighted otherT20 balls stay out of his IPL-only share.
  const bumrah = RATINGS.players["MI-jasprit-bumrah"];
  assert.deepEqual(Object.keys(bumrah.formatScores ?? {}), ["ipl", "t20i"]);
  const ashwani = RATINGS.players["MI-ashwani-kumar"];
  assert.deepEqual(Object.keys(ashwani.formatScores ?? {}), ["ipl"]);
  assert.equal(ashwani.formatScores?.ipl?.share, 1);
  for (const [id, p] of Object.entries(RATINGS.players)) {
    if (p.model !== T20_MODEL_VERSION || !p.formatScores) continue;
    const total = Object.values(p.formatScores).reduce(
      (s, f) => s + (f?.share ?? 0),
      0
    );
    assert.ok(
      Math.abs(total - 1) < 0.001,
      `${id} format shares should sum to 1, got ${total}`
    );
  }
});

test("ratings: T20 model favours recent seasons over older ones", () => {
  const strong = makeSeason({
    matches: 20,
    runs: 900,
    ballsFaced: 600,
    dismissals: 16,
    catches: 10,
  });
  const weak = makeSeason({
    matches: 20,
    runs: 240,
    ballsFaced: 400,
    dismissals: 18,
    catches: 10,
  });
  const recent = buildT20PlayerRatingProfile(
    { id: "recent", role: "BAT" },
    makeT20Record("BAT", {
      ipl: makeFormat({ "2026": strong, "2022": weak }),
    })
  );
  const older = buildT20PlayerRatingProfile(
    { id: "older", role: "BAT" },
    makeT20Record("BAT", {
      ipl: makeFormat({ "2026": weak, "2022": strong }),
    })
  );
  assert.ok(
    recent.batting > older.batting && recent.ovr > older.ovr,
    "latest season should outweigh an older season of the same size"
  );
});

test("ratings: T20 small samples are shrunk and cannot outrank proven players", () => {
  const upstart = buildT20PlayerRatingProfile(
    { id: "upstart", role: "BAT" },
    makeT20Record("BAT", {
      ipl: makeFormat({
        "2026": makeSeason({
          matches: 2,
          runs: 80,
          ballsFaced: 40,
          dismissals: 2,
          catches: 1,
        }),
      }),
    })
  );
  const proven = buildT20PlayerRatingProfile(
    { id: "proven", role: "BAT" },
    makeT20Record("BAT", {
      ipl: makeFormat({
        "2024": makeSeason({
          matches: 15,
          runs: 600,
          ballsFaced: 440,
          dismissals: 14,
          catches: 8,
        }),
        "2025": makeSeason({
          matches: 15,
          runs: 600,
          ballsFaced: 430,
          dismissals: 13,
          catches: 8,
        }),
        "2026": makeSeason({
          matches: 15,
          runs: 600,
          ballsFaced: 420,
          dismissals: 12,
          catches: 8,
        }),
      }),
    })
  );
  assert.ok(
    proven.batting > upstart.batting && proven.ovr > upstart.ovr,
    "2 innings at 200 SR must not outrank a proven batter"
  );
  assert.equal(upstart.confidence, "low");
  assert.ok(proven.batting >= 75);
});

test("ratings: T20 phase stats store powerplay/middle/death batting and bowling rates", () => {
  const record = makeT20Record("AR", {
    ipl: makeFormat({
      "2026": makeSeason({
        matches: 4,
        runs: 130,
        ballsFaced: 90,
        dismissals: 2,
        catches: 2,
        battingPhases: {
          powerplay: { runs: 30, balls: 20 },
          middle: { runs: 60, balls: 50 },
          death: { runs: 40, balls: 20 },
        },
        bowlingBalls: 48,
        runsConceded: 64,
        wickets: 3,
        bowlingPhases: {
          powerplay: { balls: 24, runs: 30, wickets: 1 },
          middle: { balls: 12, runs: 14, wickets: 0 },
          death: { balls: 12, runs: 20, wickets: 2 },
        },
      }),
    }),
  });
  const profile = buildT20PlayerRatingProfile({ id: "phases", role: "AR" }, record);
  const phases = profile.phases;
  assert.ok(phases);
  assert.deepEqual(phases!.batting.powerplay, {
    runs: 30,
    balls: 20,
    strikeRate: 150,
  });
  assert.deepEqual(phases!.batting.middle, {
    runs: 60,
    balls: 50,
    strikeRate: 120,
  });
  assert.deepEqual(phases!.batting.death, {
    runs: 40,
    balls: 20,
    strikeRate: 200,
  });
  assert.deepEqual(phases!.bowling.powerplay, {
    runs: 30,
    balls: 24,
    wickets: 1,
    economy: 7.5,
  });
  assert.deepEqual(phases!.bowling.middle, {
    runs: 14,
    balls: 12,
    wickets: 0,
    economy: 7,
  });
  assert.deepEqual(phases!.bowling.death, {
    runs: 20,
    balls: 12,
    wickets: 2,
    economy: 10,
  });
});

test("ratings: price changes never affect player ratings, traits or selections", () => {
  for (const player of PLAYERS) {
    const profile = ratingProfileOf(player);
    const normal = toMatchPlayer(player);
    const repriced = toMatchPlayer({
      ...player,
      price: player.price === 0 ? 99 : 0,
    });
    assert.equal(normal.rating, profile.ovr);
    assert.equal(repriced.rating, profile.ovr);
    assert.equal(normal.batting, profile.batting);
    assert.equal(normal.bowling, profile.bowling);
    assert.equal(normal.fielding, profile.fielding);
    assert.equal(normal.potential, profile.potential);
    assert.equal(normal.xFactor, profile.xFactor);
    assert.equal(normal.source, profile.source);
    assert.equal(normal.confidence, profile.confidence);
    assert.deepEqual(withoutPrice(normal), withoutPrice(repriced));
  }

  const pool = activeSquad("MI");
  const repricedPool = pool.map((p) => ({
    ...p,
    price: p.price === 0 ? 50 : p.price * 11 + 7,
  }));
  assert.deepEqual(
    selectBestXI(repricedPool).map((p) => p.id),
    selectBestXI(pool).map((p) => p.id),
    "best XI must not depend on contract/auction price"
  );
  const autoBase = autoPickXI(pool, "MI", "Rohit Sharma", { seed: 7 });
  const autoRepriced = autoPickXI(repricedPool, "MI", "Rohit Sharma", { seed: 7 });
  assert.deepEqual(
    autoRepriced.xi.map((p) => p.id),
    autoBase.xi.map((p) => p.id),
    "auto-pick must not depend on contract/auction price"
  );
});

test("ratings: engine aptitudes use component skills with legacy fallbacks", () => {
  const modelled: MatchPlayer = {
    id: "test-modelled",
    name: "Modelled Player",
    role: "PACE",
    rating: 60,
    price: 100,
    overseas: false,
    country: "India",
    batting: 38,
    bowling: 76,
    fielding: 72,
  };
  assert.equal(battingAptitude(modelled), 38);
  assert.equal(bowlingAptitude(modelled), 76);
  assert.equal(fieldingAptitude(modelled), 72);
  assert.equal(battingAptitude(modelled, 65), 43);
  assert.equal(bowlingAptitude(modelled, 65), 81);

  // Handcrafted legacy fixtures without component fields keep working.
  const legacy: MatchPlayer = {
    id: "test-legacy",
    name: "Legacy Bowler",
    role: "PACE",
    rating: 60,
    price: 100,
    overseas: false,
    country: "India",
  };
  assert.equal(battingAptitude(legacy), 34);
  assert.equal(bowlingAptitude(legacy), 60);
  assert.equal(battingAptitude(legacy, 65), 39);
  assert.equal(bowlingAptitude(legacy, 65), 65);
  assert.equal(fieldingAptitude(legacy), 60);

  // toMatchPlayer carries the model's components for real players.
  const bumrah = PLAYERS.find((p) => p.name === "Jasprit Bumrah");
  assert.ok(bumrah);
  const mp = toMatchPlayer(bumrah!);
  const profile = ratingProfileOf(bumrah!);
  assert.equal(mp.rating, profile.ovr);
  assert.equal(mp.batting, profile.batting);
  assert.equal(mp.bowling, profile.bowling);
  assert.equal(mp.fielding, profile.fielding);
  assert.equal(fieldingAptitude(mp), profile.fielding);
});

test("ratings: all-rounder labels show batting and bowling separately from OVR", () => {
  const dhir = PLAYERS.find((p) => p.name === "Naman Dhir");
  assert.ok(dhir);
  const skills = playerSkills(dhir!);
  assert.equal(skills.ovr, 83);
  assert.equal(skills.batting, 83);
  assert.equal(skills.bowling, 51);
  assert.equal(skillLabel(dhir!), "OVR 83 · Bat 83 · Bowl 51");
  assert.equal(skillLabel(dhir!, "bowl"), "Bowl 51 · Bat 83");
  assert.equal(skillLabel(dhir!, "bat"), "Bat 83 · Bowl 51");
  const bumrah = PLAYERS.find((p) => p.name === "Jasprit Bumrah");
  assert.ok(bumrah);
  assert.equal(skillLabel(bumrah!, "bowl"), `Bowl ${playerSkills(bumrah!).bowling}`);
});
