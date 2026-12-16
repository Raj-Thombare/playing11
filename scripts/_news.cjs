async function resolve(gnUrl) {
  const res = await fetch(gnUrl, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36" } });
  const html = await res.text();
  const id = html.match(/data-n-a-id="([^"]+)"/)?.[1];
  const ts = html.match(/data-n-a-ts="([^"]+)"/)?.[1];
  const sg = html.match(/data-n-a-sg="([^"]+)"/)?.[1];
  if (!id || !ts || !sg) return null;
  const inner = `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sg}"]`;
  const freq = JSON.stringify([[["Fbv4je", inner, null, "generic"]]]);
  const r = await fetch("https://news.google.com/_/DotsSplashUi/data/batchexecute?rpcids=Fbv4je", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36", "X-Same-Domain": "1", "Origin": "https://news.google.com", "Referer": gnUrl },
    body: "f.req=" + encodeURIComponent(freq),
  });
  const txt = await r.text();
  const m = txt.match(/\\"garturlres\\",\\"(https?:[^"\\]+)/);
  return m ? m[1].replace(/\\u003d/g, "=").replace(/\\u0026/g, "&") : null;
}
async function main() {
  const q = process.argv[2];
  const limit = Number(process.argv[3] || 15);
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`;
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  const xml = await r.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const b = m[1];
    return {
      title: (b.match(/<title>(.*?)<\/title>/)?.[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"'),
      link: b.match(/<link>(.*?)<\/link>/)?.[1] || "",
      date: b.match(/<pubDate>(.*?)<\/pubDate>/)?.[1] || "",
    };
  }).slice(0, limit);
  const out = [];
  for (const it of items) {
    let real = null;
    try { real = await resolve(it.link); } catch (e) {}
    out.push({ ...it, real });
    console.log(`${it.date}\n${it.title}\n  ${real || it.link}\n`);
  }
  require("fs").writeFileSync(require("os").tmpdir() + "/news_" + Date.now() + ".json", JSON.stringify(out, null, 2));
}
main();
