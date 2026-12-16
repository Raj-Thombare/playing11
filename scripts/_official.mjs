const res = await fetch("https://www.iplt20.com/auction/2027/teams", { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36" } });
const html = await res.text();
for (const needle of ["5.85", "25.65", "remainingPurse", "purseRemaining", "playersCount", "teamPurses", "totalPurse", "overseasCount", "slots"]) {
  let idx = -1, count = 0, first = -1;
  while ((idx = html.indexOf(needle, idx+1)) !== -1) { count++; if (first < 0) first = idx; }
  console.log(needle, "count", count, "first", first, first>=0 ? html.slice(Math.max(0,first-300), first+500).replace(/\s+/g," ") : "");
}
const sp = html.indexOf("soldPlayers");
const arrayStart = html.indexOf("[", sp);
let depth = 0, end = -1; let inStr = false, esc = false;
for (let i = arrayStart; i < html.length; i++) {
  const c = html[i];
  if (inStr) { if (esc) esc = false; else if (c === "\\") esc = true; else if (c === '"') inStr = false; continue; }
  if (c === '"') { inStr = true; continue; }
  if (c === "[") depth++;
  if (c === "]") { depth--; if (depth === 0) { end = i+1; break; } }
}
const raw = html.slice(arrayStart, end);
// The RSC payload escapes quotes (\"); unescape
const jsonStr = raw.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
const sold = JSON.parse(jsonStr);
console.log("SOLD COUNT", sold.length);
for (const p of sold) console.log(p.displayName, "|", p.team?.name, "| bid", p.winningBid, "| base", p.basePrice, "| overseas", p.isOverseas, "| capped", p.capped, "| status", p.status, "| squadStatus", p.squadStatus);
