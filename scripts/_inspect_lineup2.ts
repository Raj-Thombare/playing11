import { TEAMS } from "@/data/teams";
import { activeSquad, selectBestXI, autoBattingOrder, defaultUserLineup } from "@/lib/season/lineup";
for (const t of TEAMS) {
  const pool = activeSquad(t.id);
  const xi = selectBestXI(pool);
  const order = autoBattingOrder(xi);
  console.log("\n== " + t.id + " ==");
  order.forEach((p, i) => console.log(`${i + 1}. ${p.name} (${p.role}, ${p.overseas ? p.country : "IND"}, ₹${p.price}, R${p.stats.runs} SR${p.stats.sr} W${p.stats.wkts})`));
  const bench = pool.filter(p => !xi.some(x => x.id === p.id)).slice(0, 8).map(p => `${p.name}(${p.role},₹${p.price})`).join(", ");
  console.log("bench top:", bench);
}
