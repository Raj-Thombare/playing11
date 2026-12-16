/**
 * Roster-anchored trade extraction.
 *
 * Wire copy names players a dozen different ways ("Mohd Shami",
 * "M. Siddharth", "Gurnoor brar", surname-only "Shedge"), so instead of
 * parsing free-form names we anchor on the known roster: find mentions of
 * *our* players in the headline/body, then look at the window around each
 * mention for a movement keyword ("traded to", "transfer to", "joins", …)
 * followed by a team alias.
 *
 * A detection is only trustworthy when the keyword is explicit trade
 * language — "joins" could be an auction signing — so confidence is carried
 * per move and validate() (apply.ts) refuses to auto-apply anything medium.
 */
import type { TeamId } from "../../data/teams";
import type { Article } from "./sources";

export interface RosterPlayer {
  id: string;
  name: string;
  team: TeamId;
  status: string;
  price: number;
  overseas: boolean;
}

export interface DetectedMove {
  /** canonical roster name (trades.moves must match players.name) */
  name: string;
  playerId: string;
  /** roster team at detection time = the team the player leaves */
  from: TeamId;
  /** team named after an explicit "from X" in the copy, when present */
  explicitFrom?: TeamId;
  to: TeamId;
  confidence: "high" | "medium";
  /** the keyword/pattern that matched — shown in reports */
  via: string;
}

export interface DetectedTrade {
  article: Article;
  /** ISO date attributed to the trade */
  date: string;
  title: string;
  moves: DetectedMove[];
  /** detection-level doubts (e.g. two patterns disagreed) → force review */
  warnings: string[];
}

/* ------------------------------------------------------------------ */
/* team aliases                                                        */
/* ------------------------------------------------------------------ */

const TEAM_ALIASES: Record<TeamId, string[]> = {
  CSK: ["chennai super kings", "chennai"],
  DC: ["delhi capitals", "delhi"],
  GT: ["gujarat titans", "gujarat"],
  KKR: ["kolkata knight riders", "kolkata"],
  LSG: ["lucknow super giants", "lucknow"],
  MI: ["mumbai indians", "mumbai"],
  PBKS: ["punjab kings", "punjab"],
  RR: ["rajasthan royals", "rajasthan"],
  RCB: ["royal challengers bengaluru", "royal challengers bangalore", "royal challengers", "rcb"],
  SRH: ["sunrisers hyderabad", "hyderabad"],
};

/** longest alias first so "punjab kings" wins over "punjab" at the same spot */
const ALIAS_MAP: Map<string, TeamId> = new Map(
  Object.entries(TEAM_ALIASES)
    .flatMap(([id, aliases]) => aliases.map((a) => [a, id as TeamId] as const))
    .sort((a, b) => b[0].length - a[0].length)
);

const TEAM_ALT = [...ALIAS_MAP.keys()]
  .sort((a, b) => b.length - a.length)
  .map((a) => a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  .join("|");

const TEAM_RE = new RegExp(`(?<![a-z])(?:${TEAM_ALT})(?![a-z])`);

/** first team named in lowercased text at/after `from`, with its span */
function teamAt(text: string, from: number): { id: TeamId; start: number; end: number } | null {
  if (from >= text.length) return null;
  const m = new RegExp(TEAM_RE.source, "g").exec(text.slice(from));
  if (!m) return null;
  return { id: ALIAS_MAP.get(m[0].toLowerCase())!, start: from + m.index, end: from + m.index + m[0].length };
}

/* ------------------------------------------------------------------ */
/* movement keywords                                                   */
/* ------------------------------------------------------------------ */

const HIGH_KEYWORDS =
  /\b(trad(?:e|es|ed|ing)|transfer(?:s|red|ring)?|swap(?:s|ped)?)\b/g;
const MED_KEYWORDS =
  /\b(joins?|joined|moves?|moved|returns?|returned|switch(?:es|ed)?|signs?|signed|heads?|headed|off to)\b/g;

/* ------------------------------------------------------------------ */
/* name matching                                                       */
/* ------------------------------------------------------------------ */

function lev(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[n];
}

/** how well the words before a surname match the player's first name */
function matchFirst(wordsBefore: string[], first: string): "exact" | "fuzzy" | "initial" | null {
  const e = first.toLowerCase().replace(/[^a-z]/g, "");
  if (!e) return null;
  for (const w of wordsBefore.slice(-3)) {
    const c = w.toLowerCase().replace(/[^a-z]/g, "");
    if (!c) continue;
    if (c === e) return "exact";
    if (e.length >= 7 && lev(c, e) <= 3) return "fuzzy"; // Mohd ~ Mohammed
    if (e.length >= 5 && lev(c, e) <= 2) return "fuzzy";
  }
  const last = wordsBefore[wordsBefore.length - 1];
  if (last && /^[a-z]\.?$/.test(last.toLowerCase()) && last[0].toLowerCase() === e[0]) {
    return "initial"; // "M. Siddharth"
  }
  return null;
}

function firstNameOf(p: RosterPlayer): string {
  return p.name.split(/\s+/)[0];
}

export type SurnameIndex = Map<string, RosterPlayer[]>;

export function buildSurnameIndex(roster: RosterPlayer[]): SurnameIndex {
  const idx: SurnameIndex = new Map();
  for (const p of roster) {
    const toks = p.name.split(/\s+/);
    if (toks.length < 2) continue; // single-word names need no anchoring
    const last = toks[toks.length - 1].toLowerCase();
    const arr = idx.get(last) ?? [];
    arr.push(p);
    idx.set(last, arr);
  }
  return idx;
}

interface Mention {
  player: RosterPlayer;
  start: number;
  end: number;
}

/** every place in the lowercased text where a roster player is named */
function findMentions(lower: string, surnames: SurnameIndex): Mention[] {
  const out: Mention[] = [];
  for (const [surname, players] of surnames) {
    const re = new RegExp(`(?<![a-z])${surname.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z])`, "g");
    for (const m of lower.matchAll(re)) {
      const before = lower.slice(Math.max(0, m.index - 45), m.index);
      const words = before.match(/[a-z][a-z.']*/g) ?? [];
      const tail = words.slice(-3);
      let player: RosterPlayer | null = null;
      if (players.length === 1) {
        player = players[0]; // unique surname: accept, quality decided by keyword window
      } else {
        const hits = players.filter((p) => matchFirst(tail, firstNameOf(p)) !== null);
        if (hits.length === 1) player = hits[0];
        // shared surname with no discriminator → skip the mention entirely
      }
      if (player) {
        // "Shubman Gill’s friend traded to PBKS" is about the friend, not Gill
        const after = lower.slice(m.index + m[0].length, m.index + m[0].length + 40);
        if (
          /^(?:'s|’s)\s+(?:friend|father|mother|brother|sister|wife|husband|son|daughter|coach|mentor|manager|agent|teammate|relative|cousin|uncle|aunt)\b/.test(
            after
          )
        ) {
          continue;
        }
        out.push({ player, start: m.index, end: m.index + m[0].length });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** resolve a bare name captured from a swap pattern ("Suryansh Shedge") */
function resolveName(raw: string, surnames: SurnameIndex): RosterPlayer | null {
  const toks = raw
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/^[^a-z]+|[^a-z.]+$/g, ""))
    .filter(Boolean);
  if (toks.length === 1) {
    const cands = surnames.get(toks[0]) ?? [];
    return cands.length === 1 ? cands[0] : null;
  }
  if (toks.length < 2 || toks.length > 4) return null;
  const last = toks[toks.length - 1];
  const cands = (surnames.get(last) ?? []).filter(
    (p) => matchFirst(toks.slice(0, -1), firstNameOf(p)) !== null
  );
  return cands.length === 1 ? cands[0] : null;
}

/* ------------------------------------------------------------------ */
/* per-article extraction                                               */
/* ------------------------------------------------------------------ */

/** "Punjab trade Shedge for Brar as Gujarat bolster …" — a straight swap */
const SWAP_RE =
  /\btrades?\s+([a-z][a-z.\s'-]{2,35}?)\s+for\s+([a-z][a-z.\s'-]{2,35}?)(?=\s+(?:as|to|in|and|with)\b|\s*[:;-]|[,;.!]|$)/g;

/** "… trade Suryansh Shedge to Gujarat Titans for Gurnoor Brar" — swap with a team in the middle */
const SWAP2_RE =
  /\btrades?\s+([a-z][a-z.\s'-]{2,35}?)\s+to\s+([a-z][a-z.\s'-]{2,30}?)\s+for\s+([a-z][a-z.\s'-]{2,35}?)(?=\s+(?:ahead|as|to|in|and|with|from)\b|\s*[:;-]|[,;.!]|$)/g;

function nearestKeyword(win: string, mentionStart: number, mentionEnd: number):
  | { kw: string; end: number; confidence: "high" | "medium" }
  | null {
  const found: { kw: string; end: number; confidence: "high" | "medium"; dist: number }[] = [];
  const collect = (m: RegExpExecArray, confidence: "high" | "medium") => {
    const s = m.index;
    const e = m.index + m[0].length;
    const dist = e <= mentionStart ? mentionStart - e : s >= mentionEnd ? s - mentionEnd : 0;
    if (dist <= 120) found.push({ kw: m[0], end: e, confidence, dist });
  };
  for (const m of win.matchAll(HIGH_KEYWORDS)) collect(m, "high");
  for (const m of win.matchAll(MED_KEYWORDS)) collect(m, "medium");
  let best: { kw: string; end: number; confidence: "high" | "medium"; dist: number } | null = null;
  for (const c of found) if (!best || c.dist < best.dist) best = c;
  return best ? { kw: best.kw, end: best.end, confidence: best.confidence } : null;
}

function analyzeMention(
  lower: string,
  mention: Mention
): { to: TeamId; explicitFrom?: TeamId; confidence: "high" | "medium"; via: string } | null {
  const winStart = Math.max(0, mention.start - 120);
  const winEnd = Math.min(lower.length, mention.end + 150);
  const win = lower.slice(winStart, winEnd);
  const relStart = mention.start - winStart;
  const relEnd = mention.end - winStart;
  const kw = nearestKeyword(win, relStart, relEnd);
  if (!kw) return null;

  // the team the keyword points at (… "traded to <TEAM>", "joins <TEAM>")
  const after = win.slice(kw.end, Math.min(win.length, kw.end + 150));
  const to = teamAt(after, 0);
  if (!to) return null;

  // …and an explicit origin, e.g. "to GT from SRH"
  let explicitFrom: TeamId | undefined;
  const fromM = new RegExp(`\\bfrom\\s+(?:the\\s+)?(?:${TEAM_ALT})(?![a-z])`).exec(
    win.slice(kw.end, Math.min(win.length, kw.end + 240))
  );
  if (fromM) explicitFrom = ALIAS_MAP.get(fromM[0].replace(/^\s*from\s+(?:the\s+)?/, "").toLowerCase());

  return { to: to.id, explicitFrom, confidence: kw.confidence, via: kw.kw };
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * All trades the article states, or null when no roster player is described
 * as moving anywhere.
 */
export function extractTrade(
  article: Article,
  roster: RosterPlayer[],
  surnames: SurnameIndex
): DetectedTrade | null {
  const lower = `${article.title} ${article.text}`.toLowerCase();
  const moves = new Map<string, DetectedMove>();
  const warnings: string[] = [];

  const add = (mv: DetectedMove) => {
    const prev = moves.get(mv.playerId);
    if (prev) {
      if (prev.to !== mv.to) {
        moves.delete(mv.playerId);
        warnings.push(
          `conflicting directions for ${mv.name}: ${prev.to} (${prev.via}) vs ${mv.to} (${mv.via})`
        );
      }
      return;
    }
    moves.set(mv.playerId, mv);
  };

  // 1) swap-shaped headlines first: they pin both directions explicitly
  for (const m of lower.matchAll(SAPsafe(SWAP_RE))) {
    if (moves.size >= 8) break;
    const a = resolveName(m[1], surnames);
    const b = resolveName(m[2], surnames);
    if (!a || !b || a.id === b.id || a.team === b.team) continue;
    add({ name: a.name, playerId: a.id, from: a.team, to: b.team, confidence: "high", via: `swap "${m[0].trim()}"` });
    add({ name: b.name, playerId: b.id, from: b.team, to: a.team, confidence: "high", via: `swap "${m[0].trim()}"` });
  }

  // …and the "trade X to TEAM for Y" shape
  // ("Punjab Kings set to trade Suryansh Shedge to Gujarat Titans for Gurnoor Brar")
  for (const m of lower.matchAll(SAPsafe(SWAP2_RE))) {
    if (moves.size >= 8) break;
    const team = ALIAS_MAP.get(m[2].trim());
    if (!team) continue;
    const a = resolveName(m[1], surnames);
    const b = resolveName(m[3], surnames);
    if (!a || a.team === team) continue;
    add({ name: a.name, playerId: a.id, from: a.team, to: team, confidence: "high", via: `swap "${m[0].trim()}"` });
    if (b && b.id !== a.id) {
      add({ name: b.name, playerId: b.id, from: b.team, to: a.team, confidence: "high", via: `swap "${m[0].trim()}"` });
    }
  }

  // 2) mention-by-mention direction analysis for everyone else
  for (const mention of findMentions(lower, surnames)) {
    if (moves.size >= 8) break;
    if (moves.has(mention.player.id)) continue;
    const r = analyzeMention(lower, mention);
    if (!r) continue;
    if (r.to === mention.player.team) continue; // "…already at GT" — noise
    add({
      name: mention.player.name,
      playerId: mention.player.id,
      from: mention.player.team,
      explicitFrom: r.explicitFrom,
      to: r.to,
      confidence: r.confidence,
      via: `"${r.via} → ${r.to}"`,
    });
  }

  if (!moves.size) return null;
  return {
    article,
    date: article.published ?? todayIso(),
    title: article.title,
    moves: [...moves.values()],
    warnings,
  };
}

/** matchAll needs a fresh regex (SWAP_RE is stateful via lastIndex) */
function SAPsafe(re: RegExp): RegExp {
  return new RegExp(re.source, re.flags.replace("g", "") + "g");
}
