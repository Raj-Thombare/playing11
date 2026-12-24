import { AUTO_TRADES } from "./autoTrades";

export type TeamId = "MI" | "CSK" | "RCB" | "KKR" | "DC" | "PBKS" | "RR" | "SRH" | "GT" | "LSG";

export type Role = "BAT" | "WK" | "AR" | "PACE" | "SPIN";

export type BatHand = "L" | "R";

export type BowlStyle =
  | "fast"
  | "fast-medium"
  | "medium-fast"
  | "medium"
  | "left-arm-fast"
  | "left-arm-medium-fast"
  | "left-arm-medium"
  | "off-spin"
  | "leg-spin"
  | "left-arm-spin"
  | "chinaman";

export type Status =
  | "retained"
  | "trade-in"
  | "auction"
  | "replacement"
  | "injured"
  | "retired"
  | "released"
  /** named on the official auction list but not part of any IPL 2026 squad */
  | "auction-list";

export interface Stats {
  m: number;      // IPL matches
  runs: number;   // career IPL runs
  wkts: number;   // career IPL wickets
  avg: number;    // batting average
  sr: number;     // batting strike rate
  econ: number;   // bowling economy
}

export interface Player {
  id: string;
  name: string;
  /** current franchise — empty for auction-list players who were not with any
   *  IPL 2026 squad; filled in only when a franchise buys them */
  team?: TeamId;
  role: Role;
  /** Batting hand from the player profile. */
  batHand?: BatHand;
  /** Bowling type from the player profile. */
  bowlStyle?: BowlStyle;
  country: string;
  overseas: boolean;
  price: number; // crore — winning bid for auction signings, reserve for unsold list players
  status: Status;
  note?: string;
  releaseWatch?: string;
  retired?: boolean;
  /** named on the official TATA IPL 2027 Auction List (BCCI advisory, 3 Dec 2026) */
  onAuctionList?: boolean;
  /** capped/uncapped exactly as classified on that official list */
  capped?: boolean;
  /** official auction set number (1–39) — the order sets go under the hammer */
  set?: number;
  /** official set code from the list, e.g. "BA1" (batters) or "UFA3" (uncapped fast bowlers) */
  setCode?: string;
  /** previous franchise (trade-in players) — used as a photo-source fallback
   *  when the current team's iplt20.com squad page doesn't list the player yet */
  prevTeam?: TeamId;
  /** optional per-player photo override — wins over the scraped official photo.
   *  Use "/players/<player-id>.jpg" for files in public/players, an /api path,
   *  or any absolute image URL. */
  photo?: string;
  stats: Stats;
}

export interface TradePlayerMove {
  name: string;
  from: TeamId;
  to: TeamId;
  fee: number;       // crore, 2027 league fee
  feeNote?: string;
}

export interface Trade {
  date: string;      // ISO
  title: string;
  moves: TradePlayerMove[];
  summary: string;
}

/** A trade applied automatically by scripts/sync-trades.ts. Keyed by player
 *  name in src/data/tradeOverrides.ts (generated) and merged over the values
 *  hard-coded in players.ts, so a reseed reproduces auto-applied trades. */
export interface TradeOverride {
  team: TeamId;
  prevTeam?: TeamId;
  status?: Status;
  note?: string;
}

export interface Team {
  id: TeamId;
  name: string;
  /** Devanagari display name for the broadcast reveal graphic */
  nameHi?: string;
  short: string;
  city: string;
  venue: string;
  c1: string;   // primary color
  c2: string;   // secondary color
  ink: string;  // text color on primary
  titles: number;
  titleYears: number[];
  captain?: string;
  captainSince?: string;
  captainNote: string;   // captaincy status + latest franchise note
  coach: string;
  payroll: number;       // crore — known contracted payroll for 2027
  purse: 130;
  rosterSize: number;    // current roster (after the 16 Dec 2026 auction)
  overseasCount: number;
  statusLine: string;
}

export const OVERSEAS_CAP = 4;
export const PURSE = 130;

export const TEAMS: Team[] = [
  {
    id: "MI", name: "Mumbai Indians", nameHi: "मुंबई इंडियंस", short: "MI", city: "Mumbai", venue: "Wankhede Stadium",
    c1: "#0a3b8f", c2: "#1f74d6", ink: "#ffd769",
    titles: 5, titleYears: [2013, 2015, 2017, 2019, 2020],
    captain: "Rohit Sharma", captainSince: "2027",
    captainNote: "Rohit Sharma reappointed captain for IPL 2027 on Nov 27, 2026 — his first stint since 2023, taking over from Hardik Pandya (traded to PBKS).",
    coach: "Kieron Pollard",
    payroll: 129.85, purse: 130, rosterSize: 24, overseasCount: 7,
    statusLine: "Auction complete in Goa: bought Matheesha Pathirana (₹28 Cr) in a ₹30.10 Cr spree. Final squad 24 (7 overseas); ₹0.15 Cr left.",
  },
  {
    id: "CSK", name: "Chennai Super Kings", nameHi: "चेन्नई सुपर किंग्स", short: "CSK", city: "Chennai", venue: "M. A. Chidambaram Stadium",
    c1: "#d8a400", c2: "#f6cc1b", ink: "#123458",
    titles: 5, titleYears: [2010, 2011, 2018, 2021, 2023],
    captain: "Ruturaj Gaikwad", captainSince: "2024",
    captainNote: "Gaikwad retained as captain with Sanju Samson keeping. Dhoni retired from playing and moved into a mentor role (Nov 2026).",
    coach: "Stephen Fleming",
    payroll: 110.65, purse: 130, rosterSize: 25, overseasCount: 6,
    statusLine: "Auction complete in Goa: bought Samant Jakhar (₹5.2 Cr), Avesh Khan & Tushar Deshpande (₹3.2 Cr each) in a ₹14.70 Cr haul. Livingstone retired on 16 Dec (₹6 Cr refunded). Final squad 25 (6 overseas); ₹19.35 Cr left.",
  },
  {
    id: "RCB", name: "Royal Challengers Bengaluru", nameHi: "रॉयल चैलेंजर्स बेंगलुरु", short: "RCB", city: "Bengaluru", venue: "M. Chinnaswamy Stadium",
    c1: "#8f1129", c2: "#d51a35", ink: "#ffd7d7",
    titles: 2, titleYears: [2025, 2026],
    captain: "Rajat Patidar", captainSince: "2025",
    captainNote: "Defending champion captain after lifting back-to-back titles (beat GT by 5 wickets in the 2026 final).",
    coach: "Andy Flower",
    payroll: 120.35, purse: 130, rosterSize: 25, overseasCount: 8,
    statusLine: "Auction complete in Goa: bought Tom Curran (₹2 Cr) and Shahrukh Khan (₹1.6 Cr) among five buys totalling ₹4.50 Cr. Final squad 25 (8 overseas); ₹9.65 Cr left.",
  },
  {
    id: "KKR", name: "Kolkata Knight Riders", nameHi: "कोलकाता नाइट राइडर्स", short: "KKR", city: "Kolkata", venue: "Eden Gardens",
    c1: "#2c1750", c2: "#55308f", ink: "#f2c233",
    titles: 3, titleYears: [2012, 2014, 2024],
    captainNote: "Ajinkya Rahane captained 2026, then retired from IPL cricket in July 2026. New captain to be named.",
    coach: "Chandrakant Pandit",
    payroll: 119.75, purse: 130, rosterSize: 25, overseasCount: 8,
    statusLine: "Auction complete in Goa: bought Ben Stokes (₹14 Cr), Dan Lawrence (₹9 Cr) and Nehal Wadhera (₹6 Cr) in a ₹31.40 Cr haul. Final squad 25 (8 overseas); ₹10.25 Cr left.",
  },
  {
    id: "DC", name: "Delhi Capitals", nameHi: "दिल्ली कैपिटल्स", short: "DC", city: "Delhi", venue: "Arun Jaitley Stadium",
    c1: "#123a8f", c2: "#2f63d0", ink: "#ff5a5a",
    titles: 0, titleYears: [],
    captain: "Axar Patel", captainSince: "2025",
    captainNote: "Axar retained as captain. Rishabh Pant returned home via trade but no captaincy change announced.",
    coach: "Hemang Badani",
    payroll: 127.3, purse: 130, rosterSize: 25, overseasCount: 7,
    statusLine: "Auction complete in Goa: bought Sonny Baker (₹24 Cr), Paul Walter (₹5.2 Cr) and Mahli Beardman (₹4.4 Cr) in a ₹36.80 Cr haul. Final squad 25 (7 overseas); ₹2.70 Cr left.",
  },
  {
    id: "PBKS", name: "Punjab Kings", nameHi: "पंजाब किंग्स", short: "PBKS", city: "Chandigarh", venue: "Maharaja Yadavindra Singh Stadium, New Chandigarh",
    c1: "#a5121f", c2: "#dd2b3b", ink: "#f4f4f4",
    titles: 0, titleYears: [],
    captain: "Shreyas Iyer", captainSince: "2025",
    captainNote: "Iyer stays captain. 2025 finalists; 2026 runners-up again under Ricky Ponting.",
    coach: "Ricky Ponting",
    payroll: 118.05, purse: 130, rosterSize: 25, overseasCount: 8,
    statusLine: "Auction complete in Goa: bought Trent Boult (₹5.2 Cr) and Akash Deep (₹3.2 Cr) among seven buys totalling ₹12.65 Cr. Final squad 25 (8 overseas); ₹11.95 Cr left.",
  },
  {
    id: "RR", name: "Rajasthan Royals", nameHi: "राजस्थान रॉयल्स", short: "RR", city: "Jaipur", venue: "Sawai Mansingh Stadium",
    c1: "#b02c7d", c2: "#e4409a", ink: "#ffe3f2",
    titles: 1, titleYears: [2008],
    captain: "Riyan Parag", captainSince: "2026",
    captainNote: "Parag's first full season as captain in 2026 after Sanju Samson's trade to CSK. Continues into 2027.",
    coach: "Rahul Dravid",
    payroll: 128.65, purse: 130, rosterSize: 25, overseasCount: 8,
    statusLine: "Auction complete in Goa: bought Nahid Rana (₹15 Cr) and James Coles (₹7.2 Cr) among six buys totalling ₹25.70 Cr. Final squad 25 (8 overseas); ₹1.35 Cr left.",
  },
  {
    id: "SRH", name: "Sunrisers Hyderabad", nameHi: "सनराइजर्स हैदराबाद", short: "SRH", city: "Hyderabad", venue: "Rajiv Gandhi International Stadium",
    c1: "#c14a0c", c2: "#f26522", ink: "#ffe9d2",
    titles: 1, titleYears: [2016],
    captain: "Pat Cummins", captainSince: "2024",
    captainNote: "Cummins retained as captain; busy trade window rebuilt the pace attack around him.",
    coach: "Daniel Vettori",
    payroll: 119.4, purse: 130, rosterSize: 25, overseasCount: 8,
    statusLine: "Auction complete in Goa: bought Bailapudi Yeswanth (₹15.25 Cr) and Shai Hope (₹3.8 Cr) among seven buys totalling ₹29.55 Cr. Final squad 25 (8 overseas); ₹10.60 Cr left.",
  },
  {
    id: "GT", name: "Gujarat Titans", nameHi: "गुजरात टाइटन्स", short: "GT", city: "Ahmedabad", venue: "Narendra Modi Stadium",
    c1: "#12315e", c2: "#1f4d8f", ink: "#e8c766",
    titles: 1, titleYears: [2022],
    captain: "Shubman Gill", captainSince: "2024",
    captainNote: "Gill continues. GT lost the 2026 final to RCB by five wickets.",
    coach: "Ashish Nehra",
    payroll: 124.75, purse: 130, rosterSize: 25, overseasCount: 7,
    statusLine: "Auction complete in Goa: bought Anrich Nortje (₹3.2 Cr) plus two ₹0.3 Cr signings for ₹3.80 Cr. Final squad 25 (7 overseas); ₹5.25 Cr left.",
  },
  {
    id: "LSG", name: "Lucknow Super Giants", nameHi: "लखनऊ सुपर जायंट्स", short: "LSG", city: "Lucknow", venue: "Ekana Cricket Stadium",
    c1: "#005b96", c2: "#00a7e1", ink: "#ffffff",
    titles: 0, titleYears: [],
    captainNote: "Pant captained LSG in 2025-26, then was traded to DC. Next captain not yet announced — Pooran the natural pick.",
    coach: "Justin Langer",
    payroll: 113.2, purse: 130, rosterSize: 25, overseasCount: 6,
    statusLine: "Auction complete in Goa: bought Siddharth Joon (₹19.75 Cr) and Uday Saharan (₹6.4 Cr) among eight buys totalling ₹34.05 Cr. Final squad 25 (6 overseas); ₹16.80 Cr left.",
  },
];

/** Hand-maintained trades (README workflow). Auto-applied trades from
 *  scripts/sync-trades.ts live in AUTO_TRADES and are listed first. */
const STATIC_TRADES: Trade[] = [
  {
    date: "2026-11-17",
    title: "Shami & Siddharth to RR; Curran to LSG",
    moves: [
      { name: "Mohammed Shami", from: "LSG", to: "RR", fee: 8, feeNote: "revised from ₹10 Cr" },
      { name: "Manimaran Siddharth", from: "LSG", to: "RR", fee: 0.75, feeNote: "unchanged" },
      { name: "Sam Curran", from: "RR", to: "LSG", fee: 2.4, feeNote: "unchanged" },
    ],
    summary: "RR stacked a new-ball pairing of Archer and Shami on deadline day; Lucknow added Curran's all-round depth. Confirmed Nov 17, 2026.",
  },
  {
    date: "2026-11-17",
    title: "Harshal Patel to GT",
    moves: [
      { name: "Harshal Patel", from: "SRH", to: "GT", fee: 4, feeNote: "revised from ₹8 Cr" },
    ],
    summary: "The two-time Purple Cap winner joined the 2026 runners-up to spearhead the death overs alongside Rashid Khan. Confirmed Nov 17, 2026.",
  },
  {
    date: "2026-11-11",
    title: "Blockbuster swap: Hardik ↔ Arshdeep",
    moves: [
      { name: "Hardik Pandya", from: "MI", to: "PBKS", fee: 18, feeNote: "revised from ₹16.35 Cr" },
      { name: "Arshdeep Singh", from: "PBKS", to: "MI", fee: 18, feeNote: "unchanged" },
    ],
    summary: "MI's captain crossed to Punjab while India's left-arm new-ball spearhead joined Bumrah at Mumbai. Confirmed Nov 11, 2026.",
  },
  {
    date: "2026-11-05",
    title: "CSK ↔ SRH four-player exchange",
    moves: [
      { name: "Liam Livingstone", from: "SRH", to: "CSK", fee: 6, feeNote: "revised from ₹13 Cr" },
      { name: "Jack Edwards", from: "SRH", to: "CSK", fee: 3 },
      { name: "Khaleel Ahmed", from: "CSK", to: "SRH", fee: 4.8 },
      { name: "Nathan Ellis", from: "CSK", to: "SRH", fee: 2 },
    ],
    summary: "Chennai grabbed two overseas all-round options; Hyderabad stacked Indian pace depth around Cummins.",
  },
  {
    date: "2026-10-14",
    title: "Natarajan returns to SRH",
    moves: [
      { name: "T. Natarajan", from: "DC", to: "SRH", fee: 5, feeNote: "revised from ₹10.75 Cr" },
      { name: "Zeeshan Ansari", from: "SRH", to: "DC", fee: 0.4 },
    ],
    summary: "Yorker specialist rejoined Hyderabad at half his fee; Delhi added a domestic leg-spin option.",
  },
  {
    date: "2026-06-23",
    title: "Pant homecoming, Kuldeep to Lucknow",
    moves: [
      { name: "Rishabh Pant", from: "LSG", to: "DC", fee: 15, feeNote: "revised from ₹27 Cr (-44%)" },
      { name: "Kuldeep Yadav", from: "DC", to: "LSG", fee: 13.5 },
    ],
    summary: "The first mega-move of the window: Pant returned to the franchise he represented 2016-2024; Kuldeep became LSG's wrist-spin leader.",
  },
];

/** All trades in one list: auto-applied 2027-window deals (newest first,
 *  generated by scripts/sync-trades.ts) then the hand-maintained ones. */
export const TRADES: Trade[] = [...AUTO_TRADES, ...STATIC_TRADES];

export const SEASON_CONTEXT = {
  today: "2026-12-17",
  retentionDeadline: "17 Nov 2026",
  auctionDate: "16 Dec 2026",
  auctionVenue: "Goa",
  registrationClose: "23 Nov 2026",
  prunedList: "3 Dec 2026",
  lastChampion: "Royal Challengers Bengaluru (2026, defended 2025 title; beat GT by 5 wkts in final)",
  note:
    "TATA IPL 2027 auction completed in Goa on 16 Dec 2026: 68 players sold for ₹223.25 Cr across ten franchises (21 overseas, 43 uncapped); final squads and purses updated. Earlier: retentions locked 17 Nov 2026 — 184 players retained (55 overseas), 89 released; unlimited retentions inside the ₹130 Cr purse, exact contract fees deducted, no RTM cards. Squads cap at 25 players, 8 overseas.",
};

export function teamById(id: string): Team | undefined {
  return TEAMS.find((t) => t.id === id);
}
