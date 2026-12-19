import { TEAMS } from "@/data/teams";
import { activeSquad, selectBestXI, autoBattingOrder } from "@/lib/season/lineup";
for (const t of TEAMS) {
  const pool = activeSquad(t.id);
  const xi = selectBestXI(pool);
  const order = autoBattingOrder(xi);
  console.log("\n==", t.id, t.name, "==");
  order.forEach((p, i) => console.log(`${i + 1}. ${p.name} [${p.role}] price=${p.price} runs=${p.stats.runs} sr=${p.stats.sr} wkts=${p.stats.wkts} note=${p.note ?? ""}`));
  console.log("bench:", pool.filter(p => !xi.some(x => x.id === p.id)).map(p => `${p.name}[${p.role}]`).join(", "));
}
