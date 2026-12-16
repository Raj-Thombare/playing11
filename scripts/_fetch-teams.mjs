const url = "https://www.iplt20.com/auction/2027/teams";
const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36" } });
const html = await res.text();
console.log("status", res.status, "len", html.length);
for (const needle of ["soldPlayers", "teamPurse", "purse", "Gujarat Titans", "GT", "auctionData", "squads"]) {
  const i = html.indexOf(needle);
  console.log(needle, i, i >= 0 ? html.slice(Math.max(0, i-200), i+400).replace(/\s+/g," ").slice(0,600) : "");
}
