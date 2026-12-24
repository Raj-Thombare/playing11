/**
 * Fetch batting hand and bowling style from Wikipedia infoboxes.
 * Writes src/data/playerStyles.json — seed copies these fields into Neon.
 *
 *   npx tsx scripts/build-player-styles.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { PLAYERS } from "../src/data/players";
import careerJson from "../src/data/careerRecords.json";

type BatHand = "L" | "R";
type BowlStyle =
  | "fast"
  | "fast-medium"
  | "medium-fast"
  | "medium"
  | "left-arm-fast"
  | "left-arm-medium-fast"
  | "left-arm-medium"
  | "off-spin"
  | "leg-spin"
  | "left-arm-spin"
  | "chinaman";

interface StyleRow {
  batHand?: BatHand;
  bowlStyle?: BowlStyle;
  wikiTitle?: string;
  wikiBatting?: string;
  wikiBowling?: string;
}

const careers = careerJson as {
  players: Record<string, { sourceTitle?: string }>;
};

const UA = "playing11-style-fetch/1.0 (local IPL squad app)";

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function wikiFetch(url: URL): Promise<Response> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.status !== 429) return res;
    const wait = 2000 * (attempt + 1);
    console.log(`Wikipedia 429, waiting ${wait}ms`);
    await sleep(wait);
  }
  throw new Error("Wikipedia 429");
}

async function wikiQuery(titles: string[]): Promise<Record<string, string>> {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("prop", "revisions");
  url.searchParams.set("rvprop", "content");
  url.searchParams.set("rvslots", "main");
  url.searchParams.set("format", "json");
  url.searchParams.set("formatversion", "2");
  url.searchParams.set("redirects", "1");
  url.searchParams.set("titles", titles.join("|"));
  const res = await wikiFetch(url);
  if (!res.ok) throw new Error(`Wikipedia ${res.status}`);
  const json = (await res.json()) as {
    query?: {
      pages?: Array<{
        title: string;
        missing?: boolean;
        revisions?: Array<{ slots?: { main?: { content?: string } } }>;
      }>;
      redirects?: Array<{ from: string; to: string }>;
      normalized?: Array<{ from: string; to: string }>;
    };
  };
  const out: Record<string, string> = {};
  for (const page of json.query?.pages ?? []) {
    const text = page.revisions?.[0]?.slots?.main?.content;
    if (text) out[page.title] = text;
  }
  for (const redir of json.query?.redirects ?? []) {
    if (out[redir.to]) out[redir.from] = out[redir.to];
  }
  for (const norm of json.query?.normalized ?? []) {
    if (out[norm.to]) out[norm.from] = out[norm.to];
  }
  return out;
}

async function wikiSearch(name: string): Promise<string | undefined> {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("list", "search");
  url.searchParams.set("srsearch", `${name} cricketer`);
  url.searchParams.set("srlimit", "5");
  url.searchParams.set("format", "json");
  const res = await wikiFetch(url);
  if (!res.ok) return undefined;
  const json = (await res.json()) as {
    query?: { search?: Array<{ title: string }> };
  };
  const hits = json.query?.search ?? [];
  const lower = name.toLowerCase();
  const personLike = hits.filter(
    (h) =>
      !/season|premier league|under-19|personnel|list of/i.test(h.title)
  );
  return (
    personLike.find((h) => h.title.toLowerCase() === lower)?.title ??
    personLike.find((h) => h.title.toLowerCase().startsWith(lower))?.title ??
    personLike.find((h) => h.title.toLowerCase().includes(lower))?.title
  );
}

function infoboxField(wikitext: string, key: string): string | undefined {
  const re = new RegExp(`\\|\\s*${key}\\s*=\\s*([^\\n|]*)`, "i");
  const m = wikitext.match(re);
  if (!m) return undefined;
  const value = m[1]
    .replace(/\{\{[^}]+\}\}/g, " ")
    .replace(/\[\[(?:[^|\]]*\|)?([^\]]+)\]\]/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/[{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return value || undefined;
}

export function parseBatHand(raw: string | undefined): BatHand | undefined {
  if (!raw) return undefined;
  const s = raw.toLowerCase();
  if (s.includes("left")) return "L";
  if (s.includes("right")) return "R";
  return undefined;
}

export function parseBowlStyle(raw: string | undefined): BowlStyle | undefined {
  if (!raw) return undefined;
  const s = raw.toLowerCase();
  if (!s || s === "-" || s === "none" || s.includes("does not bowl")) return undefined;
  const left = s.includes("left");
  if (s.includes("chinaman") || (left && (s.includes("wrist") || s.includes("unorthodox")))) {
    return "chinaman";
  }
  const leg = s.includes("leg") || s.includes("googly");
  const off =
    s.includes("off break") ||
    s.includes("off-break") ||
    s.includes("off spin") ||
    s.includes("off-spin") ||
    (s.includes("off") && s.includes("spin"));
  if (leg && !off) return "leg-spin";
  if (off && !leg) return "off-spin";
  if (leg && off) return "leg-spin";
  if (left && (s.includes("orthodox") || s.includes("slow left") || (s.includes("spin") && !s.includes("fast") && !s.includes("medium")))) {
    return "left-arm-spin";
  }
  if (s.includes("spin") && left) return "left-arm-spin";
  if (s.includes("spin") && !left) return s.includes("leg") ? "leg-spin" : "off-spin";
  if (left && (s.includes("fast") || s.includes("medium") || s.includes("seam") || s.includes("pace"))) {
    if ((s.includes("fast") && s.includes("medium")) || s.includes("seam")) {
      return "left-arm-medium-fast";
    }
    if (s.includes("fast")) return "left-arm-fast";
    return "left-arm-medium";
  }
  if (s.includes("fast-medium") || s.includes("fast medium")) return "fast-medium";
  if (s.includes("medium-fast") || s.includes("medium fast")) return "medium-fast";
  if (s.includes("fast")) return "fast";
  if (s.includes("medium")) return "medium";
  if (s.includes("seam") || s.includes("pace")) return "medium-fast";
  return undefined;
}

async function main(): Promise<void> {
  const squad = PLAYERS.filter(
    (p) =>
      p.team &&
      !p.retired &&
      p.status !== "released" &&
      p.status !== "auction-list"
  );

  const titleById = new Map<string, string>();
  for (const p of squad) {
    const known = careers.players[p.id]?.sourceTitle;
    titleById.set(p.id, known ?? p.name);
  }

  const titles = [...new Set(titleById.values())];
  const pages: Record<string, string> = {};
  for (let i = 0; i < titles.length; i += 10) {
    const batch = titles.slice(i, i + 10);
    Object.assign(pages, await wikiQuery(batch));
    await sleep(1500);
    console.log(`fetched ${Math.min(i + 10, titles.length)}/${titles.length}`);
  }

  const styles: Record<string, StyleRow> = {};
  const unresolved: string[] = [];
  for (const p of squad) {
    const title = titleById.get(p.id)!;
    const text = pages[title];
    const wikiBatting = text ? infoboxField(text, "batting") : undefined;
    const wikiBowling = text ? infoboxField(text, "bowling") : undefined;
    const batHand = parseBatHand(wikiBatting);
    const bowlStyle = parseBowlStyle(wikiBowling);
    styles[p.id] = {
      batHand,
      bowlStyle,
      wikiTitle: text ? title : undefined,
      wikiBatting,
      wikiBowling,
    };
    const needsBowl = p.role === "AR" || p.role === "PACE" || p.role === "SPIN";
    if (!batHand || (needsBowl && !bowlStyle)) {
      unresolved.push(
        `${p.id}\t${p.role}\t${p.name}\thand=${batHand ?? "?"} bowl=${bowlStyle ?? "?"} wiki=${wikiBatting ?? "-"} / ${wikiBowling ?? "-"} title=${title}`
      );
    }
  }

  const out = {
    meta: {
      source: "Wikipedia cricket infobox batting and bowling fields",
      generatedAt: new Date().toISOString().slice(0, 10),
      players: Object.keys(styles).length,
    },
    players: styles,
  };
  const path = resolve(process.cwd(), "src", "data", "playerStyles.json");
  writeFileSync(path, JSON.stringify(out, null, 2) + "\n");
  console.log(`wrote ${path}`);
  console.log(`unresolved ${unresolved.length}`);
  for (const line of unresolved) console.log(line);
}

const isDirectRun = process.argv[1]?.includes("build-player-styles");
if (isDirectRun) void main();
