import { PLAYERS } from "../src/data/players";
const gt = PLAYERS.filter(p => p.team === "GT");
let sum = 0;
for (const p of gt) {
  const active = !p.retired && p.status !== "released" && p.status !== "auction-list";
  if (active) { sum += p.price; console.log(p.name, p.price, p.status, p.overseas ? "OV" : ""); }
}
console.log("SUM", sum, "count", gt.filter(p=>!p.retired && p.status!=="released" && p.status!=="auction-list").length);
console.log("with Shedge at 1.0:", sum - 0.3 + 1.0);
