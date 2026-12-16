const url = "https://www.iplt20.com/auction/2027/teams?team=GT";
const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36" } });
const html = await res.text();
console.log("status", res.status, "len", html.length);
const idx = html.indexOf("Shubman");
console.log("Shubman idx", idx);
if (idx >= 0) console.log(html.slice(Math.max(0, idx-1500), idx+2500));
const idx2 = html.indexOf("Shedge");
console.log("Shedge idx", idx2, html.slice(Math.max(0, idx2-800), idx2+800));
