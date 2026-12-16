import { PLAYERS } from "../src/data/players";
import { TEAMS } from "../src/data/teams";
for (const t of TEAMS) {
  const all = PLAYERS.filter(p => p.team === t.id && !p.retired);
  const squad = all.filter(p => p.status !== "released" && p.status !== "auction-list");
  const rel = all.filter(p => p.status === "released");
  const retired = PLAYERS.filter(p => p.team === t.id && p.retired);
  console.log(t.id, "payroll", t.payroll, "roster", t.rosterSize, "ov", t.overseasCount, "| squad", squad.length, "ov", squad.filter(p=>p.overseas).length, "| released", rel.length, "| retired", retired.map(p=>p.name));
}
