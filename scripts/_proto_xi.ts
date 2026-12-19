import { TEAMS, type Player, type Role, type TeamId } from "@/data/teams";
import { activeSquad } from "@/lib/season/lineup";
import { playerRating } from "@/lib/season/ratings";

const OPENERS: Record<TeamId, string[]> = {
  MI: ["Rohit Sharma", "Quinton de Kock"],
  CSK: ["Ruturaj Gaikwad", "Sanju Samson"],
  RCB: ["Phil Salt", "Virat Kohli"],
  KKR: ["Sunil Narine", "Finn Allen"],
  DC: ["KL Rahul", "Prithvi Shaw"],
  PBKS: ["Prabhsimran Singh", "Priyansh Arya"],
  RR: ["Yashasvi Jaiswal", "Vaibhav Sooryavanshi"],
  SRH: ["Abhishek Sharma", "Ishan Kishan"],
  GT: ["Shubman Gill", "Jos Buttler"],
  LSG: ["Aiden Markram", "Uday Saharan"],
};

const ROLE_ORDER: Role[] = ["BAT", "WK", "AR", "PACE", "SPIN"];
const byRatingDesc = (a: Player, b: Player) => playerRating(b) - playerRating(a) || b.price - a.price || a.name.localeCompare(b.name);

function choose(pool: Player[], forced: Player[]) {
  const players = pool.filter((p) => !p.retired);
  const forcedSet = new Set(forced.map(p => p.id));
  const rest = players.filter(p => !forcedSet.has(p.id));
  const forcedOv = forced.filter(p => p.overseas).length;
  const fCounts: Record<Role, number> = { BAT:0, WK:0, AR:0, PACE:0, SPIN:0 };
  for (const p of forced) fCounts[p.role]++;
  const rolePools: Record<Role, { indian: Player[]; overseas: Player[] }> = {
    BAT: { indian: [], overseas: [] }, WK: { indian: [], overseas: [] }, AR: { indian: [], overseas: [] }, PACE: { indian: [], overseas: [] }, SPIN: { indian: [], overseas: [] },
  };
  for (const p of rest) (p.overseas ? rolePools[p.role].overseas : rolePools[p.role].indian).push(p);
  for (const r of ROLE_ORDER) { rolePools[r].indian.sort(byRatingDesc); rolePools[r].overseas.sort(byRatingDesc); }
  function rolePick(role: Role, quota: number, ov: number) {
    const rp = rolePools[role]; const inNeed = quota - ov;
    if (inNeed < 0 || ov < 0 || inNeed > rp.indian.length || ov > rp.overseas.length) return null;
    const picks = [...rp.indian.slice(0, inNeed), ...rp.overseas.slice(0, ov)];
    return { sum: picks.reduce((n,p)=>n+playerRating(p),0), picks };
  }
  let best: { sum:number; picks:Player[]; tie:number } | null = null;
  const counts: Record<Role, number> = { BAT:0, WK:0, AR:0, PACE:0, SPIN:0 };
  function evaluate() {
    if (counts.WK < 1 || counts.WK > 2) return;
    if (counts.AR > 3) return;
    if (counts.PACE + counts.SPIN < 4) return;
    if (counts.PACE + counts.SPIN + counts.AR < 5) return;
    if (counts.BAT + counts.WK + counts.AR < 5) return;
    if (counts.BAT + counts.WK < 4) return;
    if (counts.PACE + counts.SPIN + counts.AR < 5) return;
    // quotas after forced
    for (const r of ROLE_ORDER) if (counts[r] < fCounts[r]) return;
    let dp: Array<{sum:number;picks:Player[]} | null> = [{sum:0,picks:[]},null,null,null,null];
    for (const r of ROLE_ORDER) {
      const quota = counts[r] - fCounts[r];
      const fOv = forced.filter(p=>p.role===r && p.overseas).length;
      const next: typeof dp = [null,null,null,null,null];
      for (let used=0; used<=4; used++) {
        const st = dp[used]; if (!st) continue;
        for (let ov=0; ov <= Math.min(quota + fOv, 4 - used); ov++) {
          if (ov < fOv) continue;
          const pick = rolePick(r, quota + fOv, ov);
          if (!pick) continue;
          const idx = used + ov;
          const cand = { sum: st.sum + pick.sum, picks: [...st.picks, ...pick.picks] };
          if (!next[idx] || cand.sum > next[idx]!.sum) next[idx] = cand;
        }
      }
      dp = next;
    }
    // dp used counts overseas of non-forced? we handled ov includes fOv, used tracks total incl forced? Let's account forced overseas initially
  }
  // Simpler DP: start used = forcedOv and count forced sums, exclude forced roles from selections
  function evaluate2() {
    if (counts.WK < 1 || counts.WK > 2) return;
    if (counts.AR > 3) return;
    if (counts.PACE + counts.SPIN < 4) return;
    if (counts.PACE + counts.SPIN + counts.AR < 5) return;
    if (counts.BAT + counts.WK + counts.AR < 5) return;
    if (counts.BAT + counts.WK < 4) return;
    for (const r of ROLE_ORDER) if (counts[r] < fCounts[r]) return;
    if (forcedOv > 4) return;
    const dp: Array<{sum:number;picks:Player[]} | null> = [null,null,null,null,null];
    dp[forcedOv] = { sum: forced.reduce((n,p)=>n+playerRating(p),0), picks: [...forced] };
    for (const r of ROLE_ORDER) {
      const quota = counts[r] - fCounts[r];
      const next: Array<{sum:number;picks:Player[]} | null> = [null,null,null,null,null];
      for (let used=forcedOv; used<=4; used++) {
        const st = dp[used]; if (!st) continue;
        for (let ov=0; ov<=Math.min(quota, 4-used); ov++) {
          const pick = rolePick(r, quota, ov);
          if (!pick) continue;
          const idx = used + ov;
          const cand = { sum: st.sum + pick.sum, picks: [...st.picks, ...pick.picks] };
          if (!next[idx] || cand.sum > next[idx]!.sum) next[idx] = cand;
        }
      }
      for (let i=0;i<5;i++) dp[i]=next[i];
    }
    // Wait dp starts with forced players already; role loop adds all others; next array should reset each role but keep forced pre-loaded only before first role. Yes works because first iteration reads dp[forcedOv].
    const finals = dp.filter((x): x is {sum:number;picks:Player[]} => !!x);
    for (const f of finals) {
      const tie = f.picks.reduce((n,p)=>n+p.price,0);
      if (!best || f.sum > best.sum || (f.sum === best.sum && tie > best.tie)) best = { sum: f.sum, picks: f.picks, tie };
    }
  }
  function search(idx: number, remaining: number) {
    const role = ROLE_ORDER[idx];
    if (idx === ROLE_ORDER.length - 1) {
      const c = remaining;
      counts[role] = c;
      if (c < fCounts[role]) return;
      if (c > rolePools[role].indian.length + rolePools[role].overseas.length + fCounts[role]) return;
      evaluate2();
      return;
    }
    const min = Math.max(idx === 1 ? 1 : 0, fCounts[role]);
    const maxC = Math.min(remaining, rolePools[role].indian.length + rolePools[role].overseas.length + fCounts[role]);
    for (let c=min; c<=maxC; c++) { counts[role]=c; search(idx+1, remaining-c); }
  }
  search(0, 11);
  return best ? (best as {picks: Player[]}).picks : [];
}

const ORDER_MAP: Record<TeamId, string[]> = {
  MI: ["Rohit Sharma","Quinton de Kock","Suryakumar Yadav","Tilak Varma","Sherfane Rutherford","Naman Dhir","Will Jacks","Shardul Thakur","Mitchell Santner","Arshdeep Singh","Jasprit Bumrah","Matheesha Pathirana"],
  CSK: ["Ruturaj Gaikwad","Sanju Samson","Kartik Sharma","Shivam Dube","Dewald Brevis","Samant Jakhar","Anshul Kamboj","Rahul Chahar","Noor Ahmad","Avesh Khan","Tushar Deshpande","Gurjapneet Singh","Ayush Mhatre","Nitish Rana","Sarfaraz Khan"],
  RCB: ["Phil Salt","Virat Kohli","Rajat Patidar","Jitesh Sharma","Tim David","Venkatesh Iyer","Krunal Pandya","Rasikh Dar","Bhuvneshwar Kumar","Josh Hazlewood","Yash Dayal","Suyash Sharma","Devdutt Padikkal","Shahrukh Khan"],
  KKR: ["Sunil Narine","Finn Allen","Angkrish Raghuvanshi","Cameron Green","Rinku Singh","Ben Stokes","Ramandeep Singh","Rahul Tripathi","Harshit Rana","Varun Chakravarthy","Vaibhav Arora","Kartik Tyagi","Shamar Joseph","Nehal Wadhera","Dan Lawrence","Rovman Powell"],
  DC: ["KL Rahul","Prithvi Shaw","Tristan Stubbs","Rishabh Pant","Paul Walter","Ashutosh Sharma","David Miller","Axar Patel","Sonny Baker","Auqib Nabi","Mukesh Kumar","Mahli Beardman","Jaydev Unadkat","Kyle Jamieson","Lungi Ngidi","Vipraj Nigam"],
  PBKS: ["Prabhsimran Singh","Priyansh Arya","Shreyas Iyer","Marcus Stoinis","Shashank Singh","Hardik Pandya","Cooper Connolly","Akash Deep","Trent Boult","Ben Dwarshuis","Yuzvendra Chahal","Azmatullah Omarzai","Harpreet Brar","Vijaykumar Vyshak","Yash Thakur"],
  RR: ["Yashasvi Jaiswal","Vaibhav Sooryavanshi","Dhruv Jurel","Riyan Parag","Ravindra Jadeja","James Coles","Shubham Dubey","Ravi Bishnoi","Jofra Archer","Mohammed Shami","Nahid Rana","Sandeep Sharma","Nandre Burger","Manimaran Siddharth"],
  SRH: ["Abhishek Sharma","Ishan Kishan","Aniket Verma","Heinrich Klaasen","Nitish Kumar Reddy","Shimron Hetmyer","Rachin Ravindra","Pat Cummins","Bailapudi Yeswanth","T. Natarajan","Khaleel Ahmed","Nathan Ellis","Brydon Carse","Eshan Malinga"],
  GT: ["Shubman Gill","Jos Buttler","Sai Sudharsan","Jason Holder","Rahul Tewatia","Washington Sundar","Rashid Khan","Harshal Patel","Kagiso Rabada","Mohammed Siraj","Prasidh Krishna","Anrich Nortje","R Sai Kishore","Glenn Phillips"],
  LSG: ["Aiden Markram","Uday Saharan","Siddharth Joon","Nicholas Pooran","Ayush Badoni","Abdul Samad","Shahbaz Ahmed","Sam Curran","Kuldeep Yadav","Mayank Yadav","Deepak Chahar","Mohsin Khan","Spencer Johnson","Akshat Raghuwanshi","Josh Inglis"],
};

for (const t of TEAMS) {
  const pool = activeSquad(t.id);
  const forced = OPENERS[t.id].map(n => pool.find(p => p.name === n)).filter((p): p is Player => !!p);
  const xi = choose(pool, forced);
  const orderMap = ORDER_MAP[t.id];
  const ordered = [...xi].sort((a,b) => {
    const ia = orderMap.indexOf(a.name); const ib = orderMap.indexOf(b.name);
    return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib) || playerRating(b) - playerRating(a);
  });
  console.log("\n== " + t.id + " == os:" + ordered.filter(p=>p.overseas).length + " sum:" + ordered.reduce((n,p)=>n+playerRating(p),0));
  ordered.forEach((p,i) => console.log(`${i+1}. ${p.name} (${p.role}${p.overseas ? ", "+p.country : ""}, ${playerRating(p)})`));
  const rest = pool.filter(p=>!xi.some(x=>x.id===p.id)).sort(byRatingDesc).slice(0,5).map(p=>`${p.name}(${p.role},${playerRating(p)})`);
  console.log("bench top:", rest.join(", "));
}

