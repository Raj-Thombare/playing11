import type { Role, TeamId } from "@/data/teams";
import { seasonCatalogReady, seasonPlayers } from "./catalog";
import {
  bowlingStyleOf,
  isSpinBowlingStyle,
  type BowlingStyle,
} from "./ratings";
import type {
  BowlingPlan,
  FieldMap,
  FieldPlacement,
  FieldSetting,
  FieldZone,
  MatchPlayer,
  MatchState,
  PitchReport,
  PlayerCondition,
} from "./types";

/** Top-down field: keeper at the top, bowler at the bottom. */
export const FIELD_CENTER = { x: 50, y: 50 };
export const FIELD_CIRCLE_RADIUS = 20;
export const FIELD_BOUNDARY_RADIUS = 46;
export const FIELD_BATTER_Y = 41;

/**
 * Canonical coordinates are for a right-hander: off side on the left,
 * leg side on the right. Left-handers mirror every x position.
 */
export const FIELD_ZONES: Array<{
  id: FieldZone;
  label: string;
  deep: boolean;
  x: number;
  y: number;
}> = [
  { id: "slip", label: "Slip", deep: false, x: 44, y: 33 },
  { id: "gully", label: "Gully", deep: false, x: 36, y: 36 },
  { id: "point", label: "Point", deep: false, x: 33, y: 48 },
  { id: "backwardPoint", label: "Backward point", deep: false, x: 34, y: 40 },
  { id: "cover", label: "Cover", deep: false, x: 35, y: 58 },
  { id: "midOff", label: "Mid-off", deep: false, x: 43, y: 66 },
  { id: "midOn", label: "Mid-on", deep: false, x: 57, y: 66 },
  { id: "midwicket", label: "Midwicket", deep: false, x: 65, y: 58 },
  { id: "shortMidwicket", label: "Short midwicket", deep: false, x: 62, y: 52 },
  { id: "squareLeg", label: "Square leg", deep: false, x: 67, y: 48 },
  { id: "fineLeg", label: "Fine leg", deep: false, x: 60, y: 33 },
  { id: "thirdMan", label: "Third man", deep: true, x: 26, y: 14 },
  { id: "deepPoint", label: "Deep point", deep: true, x: 8, y: 50 },
  { id: "deepCover", label: "Deep cover", deep: true, x: 14, y: 76 },
  { id: "longOff", label: "Long-off", deep: true, x: 42, y: 92 },
  { id: "longOn", label: "Long-on", deep: true, x: 58, y: 92 },
  { id: "deepMidwicket", label: "Deep midwicket", deep: true, x: 86, y: 76 },
  { id: "deepSquare", label: "Deep square", deep: true, x: 92, y: 50 },
  { id: "sweeper", label: "Sweeper", deep: true, x: 12, y: 62 },
];

const ZONE_BY_ID = new Map(FIELD_ZONES.map((z) => [z.id, z]));
const FINE_LEG_OUTSIDE = { x: 74, y: 12 };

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
  if (seasonCatalogReady()) {
    const player = seasonPlayers().find((p) => p.name === name);
    if (player?.batHand === "L") return "LHB";
    if (player?.batHand === "R") return "RHB";
  }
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

export function fieldDistance(x: number, y: number): number {
  const dx = x - FIELD_CENTER.x;
  const dy = y - FIELD_CENTER.y;
  return Math.hypot(dx, dy);
}

export function isOutsideCircle(x: number, y: number): boolean {
  return fieldDistance(x, y) > FIELD_CIRCLE_RADIUS;
}

export function displayFieldPoint(
  x: number,
  y: number,
  hand: "LHB" | "RHB" = "RHB"
): { x: number; y: number } {
  return { x: hand === "LHB" ? 100 - x : x, y };
}

export function canonicalFieldPoint(
  x: number,
  y: number,
  hand: "LHB" | "RHB" = "RHB"
): { x: number; y: number } {
  return displayFieldPoint(x, y, hand);
}

export function fieldZonePoint(
  zone: FieldZone,
  hand: "LHB" | "RHB" = "RHB"
): { x: number; y: number; label: string; deep: boolean } | null {
  const pos = ZONE_BY_ID.get(zone);
  if (!pos) return null;
  const shown = displayFieldPoint(pos.x, pos.y, hand);
  return {
    x: shown.x,
    y: shown.y,
    label: pos.label,
    deep: isOutsideCircle(pos.x, pos.y),
  };
}

export function powerplayBalls(inningsBalls = 120): number {
  return Math.max(1, Math.round(inningsBalls * 0.3));
}

export function deathStartBall(inningsBalls = 120): number {
  return Math.max(
    powerplayBalls(inningsBalls),
    inningsBalls - Math.round(inningsBalls * 0.25)
  );
}

export function fieldPhase(
  balls: number,
  inningsBalls = 120
): "powerplay" | "middle" | "death" {
  if (balls < powerplayBalls(inningsBalls)) return "powerplay";
  if (balls < deathStartBall(inningsBalls)) return "middle";
  return "death";
}

export function maxDeepFielders(balls: number, inningsBalls = 120): number {
  return fieldPhase(balls, inningsBalls) === "powerplay" ? 2 : 5;
}

function zonePlacement(
  zone: FieldZone,
  outside = isDeepZone(zone)
): FieldPlacement {
  if (zone === "fineLeg" && outside) {
    return { zone, x: FINE_LEG_OUTSIDE.x, y: FINE_LEG_OUTSIDE.y };
  }
  const pos = ZONE_BY_ID.get(zone);
  return { zone, x: pos?.x ?? 50, y: pos?.y ?? 50 };
}

export function defaultFieldPlacements(
  preset: FieldSetting,
  balls: number,
  inningsBalls = 120
): FieldPlacement[] {
  const phase = fieldPhase(balls, inningsBalls);
  if (preset === "powerplay" || (preset === "attack" && phase === "powerplay")) {
    return [
      zonePlacement("slip"),
      zonePlacement("gully"),
      zonePlacement("point"),
      zonePlacement("cover"),
      zonePlacement("midOff"),
      zonePlacement("midOn"),
      zonePlacement("midwicket"),
      zonePlacement("fineLeg", true),
      zonePlacement("thirdMan"),
    ];
  }
  if (phase === "powerplay") {
    if (preset === "defend" || preset === "death") {
      return [
        zonePlacement("point"),
        zonePlacement("cover"),
        zonePlacement("midOff"),
        zonePlacement("midOn"),
        zonePlacement("midwicket"),
        zonePlacement("squareLeg"),
        zonePlacement("backwardPoint"),
        zonePlacement("deepCover"),
        zonePlacement("deepMidwicket"),
      ];
    }
    if (preset === "ring") {
      return [
        zonePlacement("point"),
        zonePlacement("cover"),
        zonePlacement("midOff"),
        zonePlacement("midOn"),
        zonePlacement("midwicket"),
        zonePlacement("squareLeg"),
        zonePlacement("shortMidwicket"),
        zonePlacement("fineLeg", true),
        zonePlacement("thirdMan"),
      ];
    }
    if (preset === "spin") {
      return [
        zonePlacement("slip"),
        zonePlacement("point"),
        zonePlacement("cover"),
        zonePlacement("midOff"),
        zonePlacement("midOn"),
        zonePlacement("shortMidwicket"),
        zonePlacement("squareLeg"),
        zonePlacement("fineLeg", true),
        zonePlacement("thirdMan"),
      ];
    }
    return [
      zonePlacement("slip"),
      zonePlacement("point"),
      zonePlacement("cover"),
      zonePlacement("midOff"),
      zonePlacement("midOn"),
      zonePlacement("midwicket"),
      zonePlacement("squareLeg"),
      zonePlacement("fineLeg", true),
      zonePlacement("thirdMan"),
    ];
  }
  if (phase === "death" || preset === "death") {
    if (preset === "attack") {
      return [
        zonePlacement("point"),
        zonePlacement("cover"),
        zonePlacement("midOn"),
        zonePlacement("midwicket"),
        zonePlacement("longOff"),
        zonePlacement("longOn"),
        zonePlacement("deepMidwicket"),
        zonePlacement("deepPoint"),
        zonePlacement("fineLeg", true),
      ];
    }
    if (preset === "defend") {
      return [
        zonePlacement("backwardPoint"),
        zonePlacement("cover"),
        zonePlacement("midOn"),
        zonePlacement("squareLeg"),
        zonePlacement("longOff"),
        zonePlacement("longOn"),
        zonePlacement("deepMidwicket"),
        zonePlacement("deepCover"),
        zonePlacement("fineLeg", true),
      ];
    }
    return [
      zonePlacement("cover"),
      zonePlacement("midOn"),
      zonePlacement("squareLeg"),
      zonePlacement("backwardPoint"),
      zonePlacement("longOff"),
      zonePlacement("longOn"),
      zonePlacement("deepMidwicket"),
      zonePlacement("thirdMan"),
      zonePlacement("fineLeg", true),
    ];
  }
  if (preset === "attack") {
    return [
      zonePlacement("slip"),
      zonePlacement("point"),
      zonePlacement("cover"),
      zonePlacement("midOn"),
      zonePlacement("shortMidwicket"),
      zonePlacement("longOn"),
      zonePlacement("deepMidwicket"),
      zonePlacement("deepCover"),
      zonePlacement("fineLeg", true),
    ];
  }
  if (preset === "defend") {
    return [
      zonePlacement("backwardPoint"),
      zonePlacement("cover"),
      zonePlacement("midOn"),
      zonePlacement("squareLeg"),
      zonePlacement("longOff"),
      zonePlacement("longOn"),
      zonePlacement("deepMidwicket"),
      zonePlacement("deepCover"),
      zonePlacement("fineLeg", true),
    ];
  }
  if (preset === "ring") {
    return [
      zonePlacement("point"),
      zonePlacement("cover"),
      zonePlacement("midOff"),
      zonePlacement("midOn"),
      zonePlacement("squareLeg"),
      zonePlacement("longOff"),
      zonePlacement("longOn"),
      zonePlacement("deepCover"),
      zonePlacement("deepMidwicket"),
    ];
  }
  if (preset === "spin") {
    return [
      zonePlacement("slip"),
      zonePlacement("point"),
      zonePlacement("cover"),
      zonePlacement("midOn"),
      zonePlacement("shortMidwicket"),
      zonePlacement("longOn"),
      zonePlacement("deepMidwicket"),
      zonePlacement("deepCover"),
      zonePlacement("fineLeg", true),
    ];
  }
  return [
    zonePlacement("point"),
    zonePlacement("cover"),
    zonePlacement("midOn"),
    zonePlacement("squareLeg"),
    zonePlacement("longOff"),
    zonePlacement("longOn"),
    zonePlacement("deepMidwicket"),
    zonePlacement("deepCover"),
    zonePlacement("fineLeg", true),
  ];
}

export function defaultFieldPosts(
  preset: FieldSetting,
  balls: number,
  inningsBalls = 120
): FieldZone[] {
  return defaultFieldPlacements(preset, balls, inningsBalls).map((p) => p.zone);
}

export function placementsOf(
  map: FieldMap | undefined,
  balls: number,
  inningsBalls = 120
): FieldPlacement[] {
  if (map?.placements?.length === 9) return map.placements;
  if (map?.posts?.length === 9) {
    return map.posts.map((zone) => zonePlacement(zone));
  }
  return defaultFieldPlacements(map?.preset ?? "normal", balls, inningsBalls);
}

export function makeFieldMap(
  preset: FieldSetting,
  balls: number,
  custom = false,
  posts?: FieldZone[],
  inningsBalls = 120,
  placements?: FieldPlacement[]
): FieldMap {
  const nextPlacements =
    placements?.length === 9
      ? placements
      : posts?.length === 9
        ? posts.map((zone) => zonePlacement(zone))
        : defaultFieldPlacements(preset, balls, inningsBalls);
  return {
    preset,
    custom,
    posts: nextPlacements.map((p) => p.zone),
    placements: nextPlacements,
  };
}

export function nearestFieldZone(x: number, y: number): FieldZone {
  let best: FieldZone = "cover";
  let bestDist = Infinity;
  for (const zone of FIELD_ZONES) {
    const d = Math.hypot(zone.x - x, zone.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = zone.id;
    }
  }
  const fineOut = Math.hypot(FINE_LEG_OUTSIDE.x - x, FINE_LEG_OUTSIDE.y - y);
  if (fineOut < bestDist) return "fineLeg";
  return best;
}

export function clampToBoundary(x: number, y: number): { x: number; y: number } {
  const dx = x - FIELD_CENTER.x;
  const dy = y - FIELD_CENTER.y;
  const dist = Math.hypot(dx, dy);
  if (dist <= FIELD_BOUNDARY_RADIUS || dist === 0) {
    return {
      x: Math.max(2, Math.min(98, x)),
      y: Math.max(2, Math.min(98, y)),
    };
  }
  const scale = FIELD_BOUNDARY_RADIUS / dist;
  return {
    x: FIELD_CENTER.x + dx * scale,
    y: FIELD_CENTER.y + dy * scale,
  };
}

export interface FieldRuleReport {
  outside: number;
  outsideLimit: number;
  inside: number;
  legSide: number;
  behindSquareLeg: number;
  fielderCount: number;
  violations: string[];
}

export function validateFieldMap(
  map: FieldMap | undefined,
  balls: number,
  inningsBalls = 120
): FieldRuleReport {
  const placements = placementsOf(map, balls, inningsBalls);
  const outsideLimit = maxDeepFielders(balls, inningsBalls);
  const outside = placements.filter((p) => isOutsideCircle(p.x, p.y)).length;
  const inside = placements.length - outside;
  const legSide = placements.filter((p) => p.x > 50).length;
  const behindSquareLeg = placements.filter(
    (p) => p.x > 50 && p.y < FIELD_BATTER_Y
  ).length;
  const violations: string[] = [];
  if (placements.length !== 9) {
    violations.push(`${placements.length} fielders on the map (need 9)`);
  }
  if (outside > outsideLimit) {
    violations.push(
      fieldPhase(balls, inningsBalls) === "powerplay"
        ? `${outside} outside the circle in powerplay (max ${outsideLimit})`
        : `${outside} outside the circle (max ${outsideLimit})`
    );
  }
  if (inside < 9 - outsideLimit) {
    violations.push(
      `${inside} inside the circle (need at least ${9 - outsideLimit})`
    );
  }
  if (legSide > 5) {
    violations.push(`${legSide} fielders on the leg side (max 5)`);
  }
  if (behindSquareLeg > 2) {
    violations.push(
      `${behindSquareLeg} behind square on the leg side (max 2)`
    );
  }
  return {
    outside,
    outsideLimit,
    inside,
    legSide,
    behindSquareLeg,
    fielderCount: placements.length,
    violations,
  };
}

export function fieldEffect(
  map: FieldMap | undefined,
  balls: number,
  inningsBalls = 120
): {
  four: number;
  six: number;
  wicket: number;
  one: number;
} {
  const placements = placementsOf(map, balls, inningsBalls);
  const deep = placements.filter((p) => isOutsideCircle(p.x, p.y)).length;
  const catchers = placements.filter(
    (p) => p.zone === "slip" || p.zone === "gully"
  ).length;
  const coverOn = placements.some(
    (p) =>
      p.zone === "cover" ||
      p.zone === "deepCover" ||
      p.zone === "sweeper" ||
      (p.x < 42 && p.y > 50 && p.y < 80)
  );
  const legOn = placements.some(
    (p) =>
      p.zone === "midwicket" ||
      p.zone === "shortMidwicket" ||
      p.zone === "deepMidwicket" ||
      p.zone === "longOn"
  );
  return {
    four: (coverOn ? 0.93 : 1.12) * (deep >= 5 ? 0.97 : deep >= 4 ? 0.99 : 1.06),
    six: deep >= 5 ? 0.96 : deep >= 4 ? 0.99 : deep <= 2 ? 1.14 : 1,
    wicket: 1 + catchers * 0.08 + (deep <= 2 ? 0.04 : -0.03),
    one: deep >= 4 ? 1.08 : 0.97,
  };
}

export function cycleFieldPost(
  map: FieldMap,
  index: number,
  balls: number,
  inningsBalls = 120
): FieldMap {
  const placements = placementsOf(map, balls, inningsBalls).map((p) => ({ ...p }));
  const current = placements[index];
  if (!current) return map;
  const order = FIELD_ZONES.map((z) => z.id);
  let nextIdx = (order.indexOf(current.zone) + 1) % order.length;
  for (let n = 0; n < order.length; n++) {
    const candidate = order[nextIdx];
    const used = placements.some((p, i) => i !== index && p.zone === candidate);
    if (!used) {
      placements[index] = zonePlacement(
        candidate,
        candidate === "fineLeg" ? isOutsideCircle(current.x, current.y) : undefined
      );
      return makeFieldMap(map.preset, balls, true, undefined, inningsBalls, placements);
    }
    nextIdx = (nextIdx + 1) % order.length;
  }
  return map;
}

export function moveFieldPlacement(
  map: FieldMap,
  index: number,
  displayX: number,
  displayY: number,
  hand: "LHB" | "RHB",
  balls: number,
  inningsBalls = 120
): FieldMap {
  const placements = placementsOf(map, balls, inningsBalls).map((p) => ({ ...p }));
  if (!placements[index]) return map;
  const canonical = canonicalFieldPoint(displayX, displayY, hand);
  const clamped = clampToBoundary(canonical.x, canonical.y);
  placements[index] = {
    zone: nearestFieldZone(clamped.x, clamped.y),
    x: clamped.x,
    y: clamped.y,
  };
  return makeFieldMap(map.preset, balls, true, undefined, inningsBalls, placements);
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
  balls: number,
  pitch?: PitchReport
): BowlingPlan {
  const style = bowlingStyleOf(bowler);
  const spin = isSpinBowlingStyle(style);
  const spinTrack = (pitch?.spin ?? 0.5) >= 0.58;
  const paceTrack = (pitch?.pace ?? 0.5) >= 0.58;
  if (balls >= 96) return spin ? "spinChoke" : "yorkers";
  if (balls < 36) {
    if (spin) return spinTrack ? "spinChoke" : "stock";
    return bowler.role === "PACE" || paceTrack ? "attack" : "stock";
  }
  if (spin) return "spinChoke";
  if (spinTrack) return "stock";
  return paceTrack ? "shortBall" : "stock";
}

export function ensureMatchTactics(match: MatchState): void {
  if (!match.pitch) match.pitch = pitchReportFor(match.venue);
  if (!match.bowlingPlan) match.bowlingPlan = "stock";
  if (
    !match.fieldMap ||
    match.fieldMap.posts?.length !== 9 ||
    match.fieldMap.placements?.length !== 9
  ) {
    const balls = match.innings[match.currentInnings]?.balls ?? 0;
    match.fieldMap = makeFieldMap(
      match.fieldMap?.preset ?? match.field ?? "normal",
      balls,
      !!match.fieldMap?.custom,
      match.fieldMap?.posts
    );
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
