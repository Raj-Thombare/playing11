const fs = require("fs");
const file = process.argv[2];
const c = fs.readFileSync(file, "utf8");
const pushes = [...c.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => {
  try { return JSON.parse('"' + m[1] + '"'); } catch { return ""; }
});
const all = pushes.join("\n");
const key = process.argv[3] || "soldPlayers";
const idx = all.indexOf(`"${key}"`);
if (idx < 0) { console.log("key not found"); process.exit(1); }
// walk back to find the start of the enclosing object
let start = all.lastIndexOf("{", idx);
let depth = 0, inStr = false, esc = false, end = -1;
for (let i = start; i < all.length; i++) {
  const ch = all[i];
  if (inStr) {
    if (esc) esc = false;
    else if (ch === "\\") esc = true;
    else if (ch === '"') inStr = false;
  } else {
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) { end = i + 1; break; } }
  }
}
console.log("start", start, "end", end, "len", end - start);
const snippet = all.slice(start, start + 200);
console.log("snippet:", snippet);
try {
  const obj = JSON.parse(all.slice(start, end));
  console.log("keys:", Object.keys(obj));
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    console.log(k, Array.isArray(v) ? `array(${v.length})` : typeof v === "object" && v ? `object(${Object.keys(v).slice(0,10).join(",")})` : JSON.stringify(v)?.slice(0, 100));
  }
  fs.writeFileSync(file + ".parsed.json", JSON.stringify(obj, null, 2));
} catch (e) {
  console.log("parse fail:", e.message);
  fs.writeFileSync(file + ".slice.txt", all.slice(start, end));
}
