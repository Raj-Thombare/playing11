import { TEAMS } from "@/data/teams";
import { activeSquad } from "@/lib/season/lineup";
for (const t of TEAMS) {
  console.log("\n== " + t.id + " (" + t.name + ")");
  const squad = activeSquad(t.id).sort((a,b) => b.price - a.price);
  for (const p of squad) {
    console.log(`${p.name} | ${p.role} | ₹${p.price} | M${p.stats.m} R${p.stats.runs} SR${p.stats.sr} W${p.stats.wkts} | ${p.overseas ? p.country : "IND"}`);
  }
}
