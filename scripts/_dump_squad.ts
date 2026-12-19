import { TEAMS } from "@/data/teams";
import { activeSquad } from "@/lib/season/lineup";
import { playerRating } from "@/lib/season/ratings";
for (const t of TEAMS) {
  console.log("\n== " + t.id + " " + t.name + " ==");
  const pool = activeSquad(t.id).sort((a,b) => playerRating(b)-playerRating(a));
  for (const p of pool) console.log(`${p.name} | ${p.role} | ${p.overseas ? p.country : "IND"} | ₹${p.price} | OVR ${playerRating(p)} | M${p.stats.m} R${p.stats.runs} SR${p.stats.sr} W${p.stats.wkts}`);
}
