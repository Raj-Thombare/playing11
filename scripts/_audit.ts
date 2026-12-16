import { PLAYERS } from "../src/data/players";
import { TEAMS } from "../src/data/teams";
for (const t of TEAMS) {
  const active = PLAYERS.filter(p => p.team === t.id && !p.retired && p.status !== "released" && p.status !== "auction-list");
  const sum = active.reduce((n,p)=>n+p.price,0);
  console.log(t.id, "TEAMS.payroll", t.payroll, "activeSum", +sum.toFixed(2), "roster", t.rosterSize, "activeCount", active.length, "ov", t.overseasCount, active.filter(p=>p.overseas).length, "purse", t.purse, "computedPurse", +(t.purse-sum).toFixed(2));
}
