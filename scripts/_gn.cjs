async function decode(gnUrl) {
  const res = await fetch(gnUrl, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36" } });
  const html = await res.text();
  const id = html.match(/data-n-a-id="([^"]+)"/)?.[1];
  const ts = html.match(/data-n-a-ts="([^"]+)"/)?.[1];
  const sg = html.match(/data-n-a-sg="([^"]+)"/)?.[1];
  const inner = `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${ts},"${sg}"]`;
  const freq = JSON.stringify([[["Fbv4je", inner, null, "generic"]]]);
  const body = "f.req=" + encodeURIComponent(freq);
  console.log("inner len", inner.length, inner.slice(-120));
  const r = await fetch("https://news.google.com/_/DotsSplashUi/data/batchexecute?rpcids=Fbv4je", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36", "X-Same-Domain": "1", "Origin": "https://news.google.com", "Referer": gnUrl },
    body,
  });
  const txt = await r.text();
  console.log("status", r.status, "len", txt.length);
  console.log(txt.slice(0, 1000));
}
decode(process.argv[2]);
