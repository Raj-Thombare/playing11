import type { Role, TeamId } from "@/data/teams";
import {
  bowlingStyleOf,
  isSpinBowlingStyle,
  type BowlingStyle,
} from "./ratings";
import type {
  BowlingPlan,
  FieldMap,
  FieldSetting,
  FieldZone,
  MatchPlayer,
  MatchState,
  PitchReport,
  PlayerCondition,
} from "./types";

/**
 * Field coordinates are drawn with the keeper at the top and the bowler
 * at the bottom. For a right-hander the off side is on the left, so slip
 * sits to the left of the keeper. Left-handers mirror every x position.
 */
export const FIELD_ZONES: Array<{
  id: FieldZone;
  label: string;
  deep: boolean;
  x: number;
  y: number;
}> = [
  { id: "slip", label: "Slip", deep: false, x: 63, y: 13 },
  { id: "gully", label: "Gully", deep: false, x: 76, y: 22 },
  { id: "point", label: "Point", deep: false, x: 84, y: 42 },
  { id: "cover", label: "Cover", deep: false, x: 76, y: 58 },
  { id: "midOff", label: "Mid-off", deep: false, x: 60, y: 70 },
  { id: "midOn", label: "Mid-on", deep: false, x: 40, y: 70 },
  { id: "midwicket", label: "Midwicket", deep: false, x: 24, y: 58 },
  { id: "squareLeg", label: "Square leg", deep: false, x: 16, y: 42 },
  { id: "fineLeg", label: "Fine leg", deep: false, x: 26, y: 16 },
  { id: "thirdMan", label: "Third man", deep: true, x: 80, y: 8 },
  { id: "deepPoint", label: "Deep point", deep: true, x: 93, y: 42 },
  { id: "deepCover", label: "Deep cover", deep: true, x: 88, y: 68 },
  { id: "longOff", label: "Long-off", deep: true, x: 62, y: 91 },
  { id: "longOn", label: "Long-on", deep: true, x: 38, y: 91 },
  { id: "deepMidwicket", label: "Deep midwicket", deep: true, x: 12, y: 68 },
  { id: "deepSquare", label: "Deep square", deep: true, x: 7, y: 42 },
  { id: "sweeper", label: "Sweeper", deep: true, x: 90, y: 56 },
];

const ZONE_BY_ID = new Map(FIELD_ZONES.map((z) => [z.id, z]));

export const BOWLING_PLANS: Array<{
  id: BowlingPlan;
  label: string;
  hint: string;
}> = [
  { id: "stock", label: "Stock", hint: "Hit the good length and let the field do the work." },
  { id: "attack", label: "Attack", hint: "Hunt the edge and the stumps — more wickets, more risk." },
  { id: "spinChoke", label: "Spin choke", hint: "Dry up the singles and invite a false shot." },
  { id: "yorkers", label: "Yorkers", hint: "Death-over blockhole plan. Harder to hit, easier to miss." },
  { id: "shortBall", label: "Short ball", hint: "Bang it in. Can hurry a batter or get pulled for six." },
];

const LEFT_HAND_BATTERS = new Set([
  "Quinton de Kock",
  "Tilak Varma",
  "Ryan Rickelton",
  "Ravindra Jadeja",
  "Axar Patel",
  "Shivam Dube",
  "Rinku Singh",
  "Yashasvi Jaiswal",
  "Travis Head",
  "David Miller",
  "Nicholas Pooran",
  "Mitchell Santner",
  "Abhishek Sharma",
  "Heinrich Klaasen",
  "Phil Salt",
  "Rachin Ravindra",
  "Shimron Hetmyer",
  "Sunil Narine",
  "Krunal Pandya",
  "Sai Sudharsan",
  "Ishan Kishan",
  "Devdutt Padikkal",
  "Priyansh Arya",
  "Shahbaz Ahmed",
  "Venkatesh Iyer",
  "Ben Stokes",
  "David Warner",
  "Shai Hope",
  "Aiden Markram",
]);

const VENUE_PITCH: Record<
  string,
  Omit<PitchReport, "venue" | "dew" | "summary">
> = {
  "Wankhede Stadium": { pace: 0.62, spin: 0.38, bounce: 0.58, battingEase: 0.72 },
  "M. A. Chidambaram Stadium": { pace: 0.34, spin: 0.78, bounce: 0.36, battingEase: 0.48 },
  "M. Chinnaswamy Stadium": { pace: 0.55, spin: 0.4, bounce: 0.6, battingEase: 0.82 },
  "Eden Gardens": { pace: 0.5, spin: 0.58, bounce: 0.46, battingEase: 0.6 },
  "Arun Jaitley Stadium": { pace: 0.52, spin: 0.5, bounce: 0.5, battingEase: 0.64 },
  "Maharaja Yadavindra Singh Stadium, New Chandigarh": {
    pace: 0.6,
    spin: 0.42,
    bounce: 0.62,
    battingEase: 0.66,
  },
  "Sawai Mansingh Stadium": { pace: 0.48, spin: 0.62, bounce: 0.44, battingEase: 0.58 },
  "Rajiv Gandhi International Stadium": {
    pace: 0.58,
    spin: 0.44,
    bounce: 0.64,
    battingEase: 0.7,
  },
  "Narendra Modi Stadium": { pace: 0.54, spin: 0.5, bounce: 0.52, battingEase: 0.68 },
  "Narendra Modi Stadium, Ahmedabad": {
    pace: 0.54,
    spin: 0.5,
    bounce: 0.52,
    battingEase: 0.68,
  },
  "Ekana Cricket Stadium": { pace: 0.46, spin: 0.6, bounce: 0.42, battingEase: 0.52 },
};

export function battingHandOf(name: string): "LHB" | "RHB" {
  return LEFT_HAND_BATTERS.has(name) ? "LHB" : "RHB";
}

export function pitchReportFor(venue: string, dewLikely = true): PitchReport {
  const base = VENUE_PITCH[venue] ?? {
    pace: 0.52,
    spin: 0.5,
    bounce: 0.5,
    battingEase: 0.62,
  };
  const dew = dewLikely;
  const bits: string[] = [];
  if (base.battingEase >= 0.7) bits.push("a good batting surface");
  else if (base.battingEase <= 0.52) bits.push("a slower, holding pitch");
  else bits.push("a fair contest between bat and ball");
  if (base.spin >= 0.6) bits.push("spin should grip as the game goes on");
  if (base.pace >= 0.58) bits.push("the new ball can hurry the batters");
  if (dew) bits.push("dew is expected in the second innings");
  return {
    venue,
    ...base,
    dew,
    summary: `${venue}: ${bits.join("; ")}.`,
  };
}

export function isDeepZone(zone: FieldZone): boolean {
  return ZONE_BY_ID.get(zone)?.deep ?? false;
}

export function fieldZonePoint(
  zone: FieldZone,
  hand: "LHB" | "RHB" = "RHB"
): { x: number; y: number; label: string; deep: boolean } | null {
  const pos = ZONE_BY_ID.get(zone);
  if (!pos) return null;
  return {
    x: hand === "RHB" ? 100 - pos.x : pos.x,
    y: pos.y,
    label: pos.label,
    deep: pos.deep,
  };
}

export function maxDeepFielders(balls: number): number {
  return balls < 36 ? 2 : 5;
}

export function defaultFieldPosts(
  preset: FieldSetting,
  balls: number
): FieldZone[] {
  const death = balls >= 96;
  const powerplay = balls < 36;
  if (preset === "attack") {
    // Catching field: slip cordon in, ring up, few boundary riders.
    return powerplay
      ? ["slip", "gully", "point", "cover", "midOff", "midOn", "midwicket", "squareLeg", "fineLeg"]
      : death
        ? ["slip", "point", "cover", "midwicket", "fineLeg", "deepCover", "longOff", "longOn", "deepSquare"]
        : ["slip", "gully", "point", "cover", "midOff", "midwicket", "squareLeg", "deepCover", "longOn"];
  }
  if (preset === "defend") {
    // Saving field: no slip. A man on the rope replaces the matching ring fielder.
    return powerplay
      ? ["point", "cover", "midOff", "midOn", "midwicket", "squareLeg", "fineLeg", "deepSquare", "deepMidwicket"]
      : death
        ? ["point", "midwicket", "squareLeg", "fineLeg", "deepCover", "longOff", "longOn", "deepMidwicket", "deepSquare"]
        : ["point", "midOff", "midwicket", "squareLeg", "fineLeg", "deepPoint", "deepCover", "longOn", "deepMidwicket"];
  }
  return powerplay
    ? ["slip", "point", "cover", "midOff", "midOn", "midwicket", "squareLeg", "fineLeg", "deepSquare"]
    : death
      ? ["point", "midwicket", "squareLeg", "fineLeg", "deepCover", "longOff", "longOn", "deepMidwicket", "deepSquare"]
      : ["point", "midOff", "midOn", "midwicket", "squareLeg", "fineLeg", "deepPoint", "deepCover", "sweeper"];
}

export function makeFieldMap(
  preset: FieldSetting,
  balls: number,
  custom = false,
  posts?: FieldZone[]
): FieldMap {
  return {
    preset,
    custom,
    posts: posts?.length === 9 ? posts : defaultFieldPosts(preset, balls),
  };
}

export function fieldEffect(map: FieldMap | undefined, balls: number): {
  four: number;
  six: number;
  wicket: number;
  one: number;
} {
  const posts = map?.posts ?? defaultFieldPosts(map?.preset ?? "normal", balls);
  const deep = posts.filter(isDeepZone).length;
  const catchers = posts.filter((z) => z === "slip" || z === "gully").length;
  const coverOn = posts.includes("cover") || posts.includes("deepCover") || posts.includes("sweeper");
  const legOn =
    posts.includes("midwicket") ||
    posts.includes("deepMidwicket") ||
    posts.includes("longOn");
  return {
    four: (coverOn ? 0.92 : 1.12) * (deep >= 4 ? 0.9 : 1.06),
    six: deep >= 4 ? 0.86 : deep <= 2 ? 1.14 : 1,
    wicket: 1 + catchers * 0.08 + (deep <= 2 ? 0.04 : -0.03),
    one: deep >= 4 ? 1.08 : 0.97,
  };
}

export function cycleFieldPost(
  map: FieldMap,
  index: number,
  balls: number
): FieldMap {
  const posts = [...map.posts];
  const current = posts[index];
  if (!current) return map;
  const order = FIELD_ZONES.map((z) => z.id);
  let nextIdx = (order.indexOf(current) + 1) % order.length;
  for (let n = 0; n < order.length; n++) {
    const candidate = order[nextIdx];
    const trial = posts.map((z, i) => (i === index ? candidate : z));
    const unique = new Set(trial).size === trial.length;
    const deep = trial.filter(isDeepZone).length;
    if (unique && deep <= maxDeepFielders(balls)) {
      posts[index] = candidate;
      return { preset: map.preset, custom: true, posts };
    }
    nextIdx = (nextIdx + 1) % order.length;
  }
  return map;
}

export function matchupNote(
  batter: { name: string },
  bowler: { name: string; role: Role }
): { edge: "batter" | "bowler" | "even"; text: string } {
  const hand = battingHandOf(batter.name);
  const style = bowlingStyleOf(bowler);
  if (style === "off-spin" && hand === "LHB") {
    return { edge: "bowler", text: `${bowler.name} turns it away from the left-hander.` };
  }
  if (style === "left-arm-spin" && hand === "RHB") {
    return { edge: "bowler", text: `${bowler.name} turns it away from the right-hander.` };
  }
  if (style === "leg-spin" || style === "wrist-spin") {
    return {
      edge: hand === "RHB" ? "bowler" : "batter",
      text:
        hand === "RHB"
          ? `${bowler.name} is turning it into the right-hander.`
          : `${batter.name} can use the feet against ${bowler.name}.`,
    };
  }
  if (style === "pace" && bowler.role === "PACE") {
    return { edge: "even", text: `${bowler.name} vs ${batter.name}: pace on a length.` };
  }
  return { edge: "even", text: `${batter.name} vs ${bowler.name}.` };
}

export function matchupWeights(
  batter: { name: string },
  bowler: { name: string; role: Role }
): { four: number; six: number; wicket: number; dot: number } {
  const note = matchupNote(batter, bowler);
  if (note.edge === "bowler") return { four: 0.94, six: 0.92, wicket: 1.12, dot: 1.06 };
  if (note.edge === "batter") return { four: 1.08, six: 1.1, wicket: 0.92, dot: 0.96 };
  return { four: 1, six: 1, wicket: 1, dot: 1 };
}

export function planWeights(
  plan: BowlingPlan,
  bowler: { name: string; role: Role },
  balls: number
): { four: number; six: number; wicket: number; dot: number; wide: number } {
  const death = balls >= 96;
  const spin = isSpinBowlingStyle(bowlingStyleOf(bowler));
  if (plan === "attack") return { four: 1.08, six: 1.06, wicket: 1.16, dot: 0.96, wide: 1.05 };
  if (plan === "spinChoke") {
    return spin
      ? { four: 0.88, six: 0.84, wicket: 1.08, dot: 1.14, wide: 0.95 }
      : { four: 0.96, six: 0.94, wicket: 1.02, dot: 1.06, wide: 1 };
  }
  if (plan === "yorkers") {
    return death
      ? { four: 0.9, six: 0.72, wicket: 1.1, dot: 1.12, wide: 1.18 }
      : { four: 0.96, six: 0.88, wicket: 1.04, dot: 1.04, wide: 1.1 };
  }
  if (plan === "shortBall") return { four: 1.1, six: 1.18, wicket: 1.12, dot: 0.94, wide: 1.08 };
  return { four: 1, six: 1, wicket: 1, dot: 1, wide: 1 };
}

export function pitchWeights(
  pitch: PitchReport | undefined,
  bowler: { name: string; role: Role },
  inningsIndex: number
): { four: number; six: number; wicket: number; dot: number } {
  if (!pitch) return { four: 1, six: 1, wicket: 1, dot: 1 };
  const spin = isSpinBowlingStyle(bowlingStyleOf(bowler));
  const dewBoost = pitch.dew && inningsIndex === 1 ? 1.08 : 1;
  const surface = 0.9 + pitch.battingEase * 0.2;
  return {
    four: surface * dewBoost,
    six: surface * dewBoost * (pitch.bounce > 0.55 ? 1.04 : 0.97),
    wicket: spin ? 0.9 + pitch.spin * 0.28 : 0.92 + pitch.pace * 0.2,
    dot: spin ? 0.94 + pitch.spin * 0.12 : 1,
  };
}

export function conditionDelta(condition?: PlayerCondition): number {
  if (!condition) return 0;
  return condition.form - condition.fatigue * 0.45;
}

export function blankCondition(): PlayerCondition {
  return { form: 0, fatigue: 0 };
}

export function nextCondition(
  current: PlayerCondition | undefined,
  perf: { runs: number; balls: number; wickets: number; overs: number; played: boolean }
): PlayerCondition {
  const prev = current ?? blankCondition();
  let form = prev.form * 0.72;
  if (perf.played) {
    if (perf.runs >= 50) form += 3.2;
    else if (perf.runs >= 30) form += 1.8;
    else if (perf.balls >= 10 && perf.runs <= 8) form -= 1.6;
    if (perf.wickets >= 3) form += 2.6;
    else if (perf.wickets >= 2) form += 1.4;
    else if (perf.overs >= 3 && perf.wickets === 0) form -= 1.1;
  }
  let fatigue = Math.max(0, prev.fatigue - 1.4);
  if (perf.played) fatigue += 1.1 + perf.overs * 0.35 + (perf.balls >= 20 ? 0.6 : 0);
  return {
    form: Math.max(-8, Math.min(8, form)),
    fatigue: Math.max(0, Math.min(10, fatigue)),
  };
}

export function momentumLabel(value: number): string {
  if (value >= 28) return "Batting side on top";
  if (value <= -28) return "Bowling side on top";
  if (value >= 12) return "Batters building pressure";
  if (value <= -12) return "Bowlers squeezing";
  return "Even contest";
}

export function aiBowlingPlan(
  bowler: MatchPlayer,
  balls: number
): BowlingPlan {
  if (balls >= 96) return bowlingStyleOf(bowler) === "pace" ? "yorkers" : "spinChoke";
  if (balls < 36) return bowler.role === "PACE" ? "attack" : "stock";
  if (isSpinBowlingStyle(bowlingStyleOf(bowler))) return "spinChoke";
  return "stock";
}

export function ensureMatchTactics(match: MatchState): void {
  if (!match.pitch) match.pitch = pitchReportFor(match.venue);
  if (!match.bowlingPlan) match.bowlingPlan = "stock";
  if (!match.fieldMap || match.fieldMap.posts?.length !== 9) {
    const balls = match.innings[match.currentInnings]?.balls ?? 0;
    match.fieldMap = makeFieldMap(match.field ?? "normal", balls);
  }
  if (!match.timeoutsUsed) match.timeoutsUsed = [false, false];
  if (match.timeoutActive === undefined) match.timeoutActive = false;
  if (match.momentum === undefined) match.momentum = 0;
  if (!match.playerCondition) match.playerCondition = {};
}

export function styleLabel(style: BowlingStyle): string {
  if (style === "pace") return "Pace";
  if (style === "off-spin") return "Off-spin";
  if (style === "left-arm-spin") return "Left-arm spin";
  if (style === "leg-spin") return "Leg-spin";
  return "Wrist-spin";
}

export function teamIdForPlayer(
  match: MatchState,
  playerId: string
): TeamId | null {
  if (match.homeXI.some((p) => p.id === playerId)) return match.homeTeam;
  if (match.awayXI.some((p) => p.id === playerId)) return match.awayTeam;
  return null;
}
