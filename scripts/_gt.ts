import { PLAYERS } from "../src/data/players";
import { TEAMS } from "../src/data/teams";
const gt = PLAYERS.filter(p => p.team === "GT");
let sum = 0;
console.log("GT all players:");
for (const p of gt) {
  console.log(`  ${p.name} | ${p.role} | ${p.country} | price=${p.price} | status=${p.status} | retired=${!!p.retired} | ov=${p.overseas} | onAuction=${!!p.onAuctionList} | ${p.note ?? ""}`);
  if (!p.retired && p.status !== "released" && p.status !== "auction-list") sum += p.price;
}
console.log("GT active sum:", sum);
for (const team of ["CSK","LSG","PBKS", "KKR", "DC", "SRH"]) {
  console.log(`\n${team} retired/non-active or notable:`);
  for (const p of PLAYERS.filter(p => p.team === team && (p.retired || p.status === "retired"))) {
    console.log(`  ${p.name} | price=${p.price} | status=${p.status} | retired=${!!p.retired} | ov=${p.overseas} | note=${p.note ?? ""}`);
  }
}
for (const n of ["Liam Livingstone","Mitchell Marsh","Marco Jansen"]) {
  const p = PLAYERS.find(x => x.name === n);
  console.log("LOOKUP", n, p);
}
