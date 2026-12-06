/**
 * Sources for the trade-sync pipeline. There is no official IPL trade API —
 * trade news lives on press-release pages and wire headlines — so we read:
 *
 *   1. iplt20.com press releases (official, but lag the wire by hours)
 *   2. Google News RSS ("IPL trade") — PTI wire copy via aggregators
 *   3. Bing News RSS — second headline source with direct publisher links
 *
 * Articles are reduced to { title, text, date } — extraction from them lives
 * in ./extract.ts. Used only by scripts/sync-trades.ts (Node), never the app.
 */

export interface Article {
  source: "iplt20" | "google-news" | "bing-news";
  url: string;
  title: string;
  /** ISO date (YYYY-MM-DD) when the publication date is known */
  published?: string;
  /** full article text for iplt20, headline alone for RSS items */
  text: string;
  official: boolean;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const FETCH_MS = 15_000;

async function fetchText(url: string): Promise<string | null> {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), FETCH_MS);
    const r = await fetch(url, {
      headers: { "user-agent": UA, "accept-language": "en-IN,en;q=0.9" },
      signal: c.signal,
      redirect: "follow",
    });
    clearTimeout(t);
    if (!r.ok) return null;
    return await r.text();
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* html / xml helpers                                                  */
/* ------------------------------------------------------------------ */

const AMP = String.fromCharCode(38); // "&" — built at runtime so this file
                                     // never needs literal entity sequences
const NAMED: Record<string, string> = {
  [AMP + "nbsp;"]: " ",
  [AMP + "amp;"]: AMP,
  [AMP + "quot;"]: '"',
  [AMP + "apos;"]: "'",
  [AMP + "lt;"]: "<",
  [AMP + "gt;"]: ">",
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&[a-z]+;/gi, (e) => NAMED[e.toLowerCase()] ?? e);
}

/** visible text of an html document, noise-free enough for anchored matching */
export function stripHtml(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<\/(p|div|h[1-6]|li|br|tr)>/gi, ". ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function tagValue(item: string, tag: string): string | undefined {
  const m = item.match(new RegExp(`<${tag}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${tag}>`));
  return m ? decodeEntities(m[1].trim()) : undefined;
}

function isoDate(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = Date.parse(s);
  if (Number.isNaN(t)) return undefined;
  return new Date(t).toISOString().slice(0, 10);
}

const MAX_AGE_MS = 5 * 24 * 3600 * 1000; // RSS headlines older than this are ignored

/** headline fallbacks when <meta datePublished> is absent ("17 Nov 2026", "December 3, 2026") */
function bodyDate(text: string): string | undefined {
  const d1 = /(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})/.exec(text);
  if (d1) {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const m = months.indexOf(d1[2].slice(0, 3));
    if (m >= 0) return `${d1[3]}-${String(m + 1).padStart(2, "0")}-${String(d1[1]).padStart(2, "0")}`;
  }
  const d2 = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2}),\s+(\d{4})/.exec(text);
  if (d2) {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const m = months.indexOf(d2[1].slice(0, 3));
    if (m >= 0) return `${d2[3]}-${String(m + 1).padStart(2, "0")}-${String(d2[2]).padStart(2, "0")}`;
  }
  return undefined;
}

/** trailing link farms ("Related Stories" etc.) re-state OLD trades and would
 *  be extracted as fresh news — cut them before the text is analysed */
function cutLinkFarm(html: string): string {
  const cut = html.search(/Related Stories|More News|Also Read|You may also like/i);
  return cut > 0 ? html.slice(0, cut) : html;
}

/* ------------------------------------------------------------------ */
/* 1. iplt20.com — official press releases                             */
/* ------------------------------------------------------------------ */

export async function fetchIplt20News(seenUrls: Set<string>): Promise<Article[]> {
  const listHtml = await fetchText("https://www.iplt20.com/news");
  if (!listHtml) throw new Error("iplt20.com/news unreachable");
  const slugs = [
    ...new Set(
      [...listHtml.matchAll(/\/news\/article\/([a-z0-9-]+)/g)].map((m) => m[1])
    ),
  ].filter((s) => /trade|transfer|swap|deal/.test(s));

  const out: Article[] = [];
  for (const slug of slugs.slice(0, 8)) {
    const url = `https://www.iplt20.com/news/article/${slug}`;
    if (seenUrls.has(url)) continue;
    const page = await fetchText(url);
    if (!page) continue;
    const title =
      decodeEntities(
        (page.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) ?? [])[1]?.replace(/<[^>]+>/g, "").trim() ?? ""
      ) || slug.replace(/-/g, " ");
    const published =
      isoDate((page.match(/"datePublished"\s*:\s*"([^"]+)"/) ?? [])[1]) ??
      isoDate((page.match(/<meta[^>]+property="article:published_time"[^>]+content="([^"]+)"/) ?? [])[1]) ??
      bodyDate(cutLinkFarm(page).replace(/<[^>]+>/g, " "));
    out.push({ source: "iplt20", url, title, published, text: stripHtml(cutLinkFarm(page)), official: true });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 2 & 3. news RSS feeds — headline-level signals                      */
/* ------------------------------------------------------------------ */

const TRADE_HEADLINE = /(trade|traded|transfer|swap|joins?|moves? to|signs?|set to)/i;
const IPL_CONTEXT = /\b(ipl|indian premier league|tata ipl)\b/i;

async function fetchRss(
  url: string,
  source: Article["source"]
): Promise<Article[]> {
  const xml = await fetchText(url);
  if (!xml) throw new Error(`${source} unreachable`);
  const out: Article[] = [];
  for (const item of [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1])) {
    const publisher = tagValue(item, "source");
    let title = tagValue(item, "title") ?? "";
    if (publisher && title.endsWith(` - ${publisher}`)) title = title.slice(0, -publisher.length - 3);
    const link = tagValue(item, "link") ?? "";
    const published = isoDate(tagValue(item, "pubDate"));
    if (!title || !link) continue;
    if (!IPL_CONTEXT.test(title)) continue;
    if (!TRADE_HEADLINE.test(title)) continue;
    if (published && Date.now() - Date.parse(published) > MAX_AGE_MS) continue;
    out.push({ source, url: link, title, published, text: title, official: false });
  }
  return out;
}

export function fetchGoogleNews(): Promise<Article[]> {
  const q = encodeURIComponent("IPL trade");
  return fetchRss(
    `https://news.google.com/rss/search?q=${q}&hl=en-IN&gl=IN&ceid=IN:en`,
    "google-news"
  );
}

export function fetchBingNews(): Promise<Article[]> {
  const q = encodeURIComponent("IPL trade");
  return fetchRss(`https://www.bing.com/news/search?q=${q}&format=rss`, "bing-news");
}

/* ------------------------------------------------------------------ */

/** all sources in parallel; results are tagged so a total failure is visible */
export async function fetchAll(
  seenUrls: Set<string>
): Promise<{ articles: Article[]; failed: string[] }> {
  const [iplt20, google, bing] = await Promise.allSettled([
    fetchIplt20News(seenUrls),
    fetchGoogleNews(),
    fetchBingNews(),
  ]);
  const failed: string[] = [];
  const articles: Article[] = [];
  if (iplt20.status === "fulfilled") articles.push(...iplt20.value);
  else failed.push("iplt20");
  if (google.status === "fulfilled") articles.push(...google.value);
  else failed.push("google-news");
  if (bing.status === "fulfilled") articles.push(...bing.value);
  else failed.push("bing-news");
  // note: fulfilled-but-empty (blocked upstream returning nothing) is not an
  // error we can see here — fetchIplt20News etc. return [] on failure too
  return { articles, failed };
}
