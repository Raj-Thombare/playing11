const fs = require("fs");
const file = process.argv[2];
const c = fs.readFileSync(file, "utf8");
const pushes = [...c.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => {
  try { return JSON.parse('"' + m[1] + '"'); } catch { return ""; }
});
const all = pushes.join("\n");
fs.writeFileSync(file + ".all.txt", all);
function extract(key) {
  const i = all.indexOf(`"${key}":`);
  if (i < 0) return undefined;
  let s = i + key.length + 3;
  const open = all[s];
  if (open !== "[" && open !== "{") return undefined;
  let depth = 0, inStr = false, esc = false;
  for (let j = s; j < all.length; j++) {
    const ch = all[j];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === "[" || ch === "{") depth++;
      else if (ch === "]" || ch === "}") { depth--; if (depth === 0) { return JSON.parse(all.slice(s, j + 1)); } }
    }
  }
}
const keys = process.argv.slice(3);
for (const k of keys) {
  const arr = extract(k);
  console.log(`\n=== ${k} ===`, arr ? (Array.isArray(arr) ? arr.length : Object.keys(arr)) : "NOT FOUND");
  if (arr) {
    fs.writeFileSync(`${file}.${k}.json`, JSON.stringify(arr, null, 2));
    if (Array.isArray(arr)) {
      for (const x of arr) {
        if (typeof x === "object" && x) {
          console.log(JSON.stringify(x));
        } else console.log(x);
      }
    } else console.log(JSON.stringify(arr, null, 2).slice(0, 4000));
  }
}
