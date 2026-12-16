const fs = require("fs");
const file = process.argv[2];
const c = fs.readFileSync(file, "utf8");
// Find escaped JSON blobs inside RSC payload: self.__next_f.push([1,"..."])
const pushes = [...c.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => {
  try { return JSON.parse('"' + m[1] + '"'); } catch { return ""; }
});
const all = pushes.join("\n");
console.log("pushes:", pushes.length, "joined len:", all.length);
const keys = ["soldPlayers", "topBuys", "teamPurses", "squads", "players", "summary"];
for (const k of keys) {
  const i = all.indexOf('"' + k + '"');
  console.log(k, "->", i);
}
fs.writeFileSync(file + ".rsc.txt", all);
// print area around soldPlayers
const i = all.indexOf('"soldPlayers"');
if (i >= 0) {
  console.log(all.slice(Math.max(0, i - 1500), i + 500));
}
// save raw html text for searching escaped strings
const i2 = c.indexOf('soldPlayers');
fs.writeFileSync(file + ".around.txt", c.slice(Math.max(0, i2 - 3000), i2 + 200));
