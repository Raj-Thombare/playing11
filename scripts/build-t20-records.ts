/**
 * Build `src/data/t20Records.json` for every active IPL squad from
 * Cricsheet ball-by-ball JSON (IPL, men's T20Is and other men's T20 leagues).
 *
 * The output is raw, unweighted career evidence keyed by format and season:
 *   - batting / bowling / fielding totals
 *   - powerplay (overs 1-6), middle (7-15) and death (16-20) splits
 *   - Super Overs excluded
 *
 * The T20 rating model (`src/lib/ratings/t20Model.ts`) applies recency,
 * sample-size shrinkage and format weights (IPL 60 / T20I 25 / other 15).
 *
 * Data is cached under CRICSHEET_CACHE (default OS temp dir) and downloaded
 * from https://cricsheet.org/downloads/ on demand. Only derived active-squad
 * records are checked in; raw Cricsheet archives are not committed.
 *
 * Three-state player identities are matched by scorecard name AND Cricsheet
 * registry ID, so same-name players (e.g. the three Rashid Khans) are never
 * merged. Cricsheet withholds Afghanistan men's-team and Afghanistan Premier
 * League matches, so that coverage gap is documented in the metadata.
 *
 * Run with: npm run build:t20
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { PLAYERS } from "../src/data/players";
import type { Player, Role } from "../src/data/teams";
import { T20_MODEL_TEAMS } from "../src/lib/ratings/t20Model";
import type {
  T20BattingRecord,
  T20BowlingRecord,
  T20FieldingRecord,
  T20FormatKey,
  T20FormatRecord,
  T20PhaseKey,
  T20PlayerRecord,
  T20RecordsFile,
  T20SeasonRecord,
} from "../src/lib/ratings/types";

const CACHE_DIR =
  process.env.CRICSHEET_CACHE ||
  path.join(os.tmpdir(), "iplxi-cricsheet");

interface Dataset {
  format: T20FormatKey;
  /** Directory name inside the cache. */
  dir: string;
  /** Zip filename on cricsheet.org/downloads/. */
  zip: string;
  /** Competition code used for the otherT20 breakdown. */
  code: string;
  label: string;
}

const OTHER_T20: Dataset[] = [
  { code: "bbl", label: "Big Bash League", dir: "bbl_male", zip: "bbl_male_json.zip" },
  { code: "bpl", label: "Bangladesh Premier League", dir: "bpl_male", zip: "bpl_male_json.zip" },
  { code: "cpl", label: "Caribbean Premier League", dir: "cpl_male", zip: "cpl_male_json.zip" },
  { code: "ctc", label: "CSA T20 Challenge", dir: "ctc_male", zip: "ctc_male_json.zip" },
  { code: "etpl", label: "European T20 Premier League", dir: "etpl_male", zip: "etpl_male_json.zip" },
  { code: "ilt", label: "International League T20", dir: "ilt_male", zip: "ilt_male_json.zip" },
  { code: "ipt", label: "Cricket Ireland Inter-Provincial Twenty20 Trophy", dir: "ipt_male", zip: "ipt_male_json.zip" },
  { code: "lpl", label: "Lanka Premier League", dir: "lpl_male", zip: "lpl_male_json.zip" },
  { code: "mct", label: "Major Clubs T20 Tournament", dir: "mct_male", zip: "mct_male_json.zip" },
  { code: "mlc", label: "Major League Cricket", dir: "mlc_male", zip: "mlc_male_json.zip" },
  { code: "msl", label: "Mzansi Super League", dir: "msl_male", zip: "msl_male_json.zip" },
  { code: "npl", label: "Nepal Premier League", dir: "npl_male", zip: "npl_male_json.zip" },
  { code: "ntb", label: "T20 Blast", dir: "ntb_male", zip: "ntb_male_json.zip" },
  { code: "pro20", label: "CSA Pro20", dir: "pro20_male", zip: "pro20_male_json.zip" },
  { code: "psl", label: "Pakistan Super League", dir: "psl_male", zip: "psl_male_json.zip" },
  { code: "sat", label: "SA20", dir: "sat_male", zip: "sat_male_json.zip" },
  { code: "sma", label: "Syed Mushtaq Ali Trophy", dir: "sma_male", zip: "sma_male_json.zip" },
  { code: "ssm", label: "Super Smash", dir: "ssm_male", zip: "ssm_male_json.zip" },
].map((d) => ({ ...d, format: "otherT20" as const }));

const DATASETS: Dataset[] = [
  {
    format: "ipl",
    dir: "ipl_json",
    zip: "ipl_male_json.zip",
    code: "ipl",
    label: "Indian Premier League",
  },
  {
    format: "t20i",
    dir: "t20s_male_json",
    zip: "t20s_male_json.zip",
    code: "t20i",
    label: "Men's T20 Internationals",
  },
  ...OTHER_T20,
];

interface CricsheetIdentity {
  /** Scorecard name as printed in Cricsheet JSON. */
  name: string;
  /** Cricsheet registry ID, used to separate same-name players. */
  registryId: string;
}

/** Verified Cricsheet scorecard names + registry IDs for active squad players. */
const CRICSHEET_IDENTITIES: Record<string, CricsheetIdentity[]> = {
  "MI-jasprit-bumrah": [{ name: "JJ Bumrah", registryId: "462411b3" }],
  "MI-arshdeep-singh": [{ name: "Arshdeep Singh", registryId: "244048f6" }],
  "MI-suryakumar-yadav": [{ name: "SA Yadav", registryId: "271f83cd" }],
  "MI-rohit-sharma": [{ name: "RG Sharma", registryId: "740742ef" }],
  "MI-tilak-varma": [{ name: "Tilak Varma", registryId: "b0482a1d" }],
  "MI-naman-dhir": [{ name: "Naman Dhir", registryId: "fffa744b" }],
  "MI-will-jacks": [{ name: "WG Jacks", registryId: "9caf69a1" }],
  "MI-sherfane-rutherford": [{ name: "SE Rutherford", registryId: "d014d5ac" }],
  "MI-shardul-thakur": [{ name: "SN Thakur", registryId: "1abb78f8" }],
  "MI-mitchell-santner": [{ name: "MJ Santner", registryId: "e4a0deae" }],
  "MI-ryan-rickelton": [{ name: "RD Rickelton", registryId: "e66732f8" }],
  "MI-corbin-bosch": [{ name: "C Bosch", registryId: "172dff15" }],
  "MI-ashwani-kumar": [{ name: "Ashwani Kumar", registryId: "d45c29b1" }],
  "MI-krish-bhagat": [{ name: "Krish Bhagat", registryId: "e48a4814" }],
  "MI-raghu-sharma": [{ name: "Raghu Sharma", registryId: "5b615e7c" }],
  "MI-quinton-de-kock": [{ name: "Q de Kock", registryId: "372455c4" }],
  "MI-raj-angad-bawa": [{ name: "RA Bawa", registryId: "ba6b2f91" }],
  "MI-matheesha-pathirana": [{ name: "M Pathirana", registryId: "64839cb3" }],
  "MI-sdnv-prasad": [{ name: "SDNV Prasad", registryId: "5b7c8d40" }],
  "MI-jhathavedh-subramanyan": [{ name: "J Subramanyan", registryId: "eb19d010" }],
  "MI-kartik-yadav": [{ name: "Kartik Yadav", registryId: "3f906330" }],
  "MI-navpreet-singh": [],
  "MI-divyansh-joshi": [],
  "MI-rahul-kumar": [],
  "RCB-virat-kohli": [{ name: "V Kohli", registryId: "ba607b88" }],
  "RCB-josh-hazlewood": [{ name: "JR Hazlewood", registryId: "03806cf8" }],
  "RCB-phil-salt": [{ name: "PD Salt", registryId: "3d284ca3" }],
  "RCB-rajat-patidar": [{ name: "RM Patidar", registryId: "c740ea83" }],
  "RCB-jitesh-sharma": [{ name: "JM Sharma", registryId: "800d2d97" }],
  "RCB-bhuvneshwar-kumar": [{ name: "B Kumar", registryId: "2e81a32d" }],
  "RCB-venkatesh-iyer": [{ name: "VR Iyer", registryId: "a24be938" }],
  "RCB-rasikh-dar": [{ name: "Rasikh Salam", registryId: "b8527c3d" }],
  "RCB-krunal-pandya": [{ name: "KH Pandya", registryId: "5b8c830e" }],
  "RCB-yash-dayal": [{ name: "Yash Dayal", registryId: "7210d461" }],
  "RCB-tim-david": [{ name: "TH David", registryId: "f1f99156" }],
  "RCB-suyash-sharma": [{ name: "Suyash Sharma", registryId: "9440ef41" }],
  "RCB-devdutt-padikkal": [{ name: "D Padikkal", registryId: "2c25d4f5" }],
  "RCB-jacob-duffy": [{ name: "JA Duffy", registryId: "dadbdb68" }],
  "RCB-nuwan-thushara": [{ name: "N Thushara", registryId: "ee1b6c27" }],
  "RCB-romario-shepherd": [{ name: "R Shepherd", registryId: "c5aef772" }],
  "RCB-jordan-cox": [{ name: "JM Cox", registryId: "ff154ecd" }],
  "RCB-kanishk-chouhan": [{ name: "K Chouhan", registryId: "4014f320" }],
  "RCB-vicky-ostwal": [{ name: "VK Ostwal", registryId: "996e8568" }],
  "RCB-abhinandan-singh": [{ name: "Abhinandan Singh", registryId: "82c10dac" }],
  "RCB-shahrukh-khan": [{ name: "M Shahrukh Khan", registryId: "7dcb9bc9" }],
  "RCB-manvanth-kumar": [{ name: "L Manvanth Kumar", registryId: "73aee6dd" }],
  "RCB-pratyush-kumar": [{ name: "Pratyush Kumar", registryId: "87657dc6" }],
  "RCB-badal-rawat": [{ name: "Badal Rawat", registryId: "5b437ef5" }],
  "RCB-tom-curran": [{ name: "TK Curran", registryId: "e86754b2" }],
  "GT-suryansh-shedge": [{ name: "Suryansh Shedge", registryId: "970ddd24" }],
  "GT-rashid-khan": [{ name: "Rashid Khan", registryId: "5f547c8b" }],
  "GT-shubman-gill": [{ name: "Shubman Gill", registryId: "b4b99816" }],
  "GT-jos-buttler": [{ name: "JC Buttler", registryId: "99b75528" }],
  "GT-mohammed-siraj": [{ name: "Mohammed Siraj", registryId: "2f49c897" }],
  "GT-kagiso-rabada": [{ name: "K Rabada", registryId: "e62dd25d" }],
  "GT-prasidh-krishna": [{ name: "M Prasidh Krishna", registryId: "85e0cf10" }],
  "GT-harshal-patel": [{ name: "HV Patel", registryId: "f986ca1a" }],
  "GT-sai-sudharsan": [{ name: "B Sai Sudharsan", registryId: "d5130a30" }],
  "GT-jason-holder": [{ name: "JO Holder", registryId: "0f721006" }],
  "GT-rahul-tewatia": [{ name: "R Tewatia", registryId: "39a2dfa8" }],
  "GT-washington-sundar": [{ name: "Washington Sundar", registryId: "f19ccfad" }],
  "GT-glenn-phillips": [{ name: "GD Phillips", registryId: "9a46c4e5" }],
  "GT-r-sai-kishore": [{ name: "R Sai Kishore", registryId: "c7a995d3" }],
  "GT-arshad-khan": [
    { name: "Arshad Khan", registryId: "12314277" },
    { name: "Arshad Khan (2)", registryId: "12314277" },
  ],
  "GT-ashok-sharma": [{ name: "Ashok Sharma", registryId: "50c09020" }],
  "GT-jayant-yadav": [{ name: "J Yadav", registryId: "81049310" }],
  "GT-kumar-kushagra": [{ name: "Kumar Kushagra", registryId: "57ca01b3" }],
  "GT-anuj-rawat": [{ name: "Anuj Rawat", registryId: "c8f5f961" }],
  "GT-nishant-sindhu": [{ name: "N Sindhu", registryId: "3cea23da" }],
  "GT-manav-suthar": [{ name: "MJ Suthar", registryId: "025c4400" }],
  "GT-tom-banton": [{ name: "T Banton", registryId: "25f7b7d6" }],
  "GT-anrich-nortje": [{ name: "A Nortje", registryId: "acdc62f5" }],
  "GT-md-kounain-quraishi": [
    { name: "Md Kounain Quraishi", registryId: "26d4bd85" },
  ],
  "GT-yash-rathod": [{ name: "YV Rathod", registryId: "5e941faa" }],
  "CSK-ruturaj-gaikwad": [{ name: "RD Gaikwad", registryId: "45a43fe2" }],
  "CSK-sanju-samson": [{ name: "SV Samson", registryId: "a4cc73aa" }],
  "CSK-kartik-sharma": [{ name: "Kartik Sharma", registryId: "7b679de5" }],
  "CSK-prashant-veer": [{ name: "PR Veer", registryId: "e148e6bd" }],
  "CSK-shivam-dube": [{ name: "S Dube", registryId: "a4e37e47" }],
  "CSK-noor-ahmad": [{ name: "Noor Ahmad", registryId: "efc04be7" }],
  "CSK-rahul-chahar": [{ name: "RD Chahar", registryId: "2ed569a0" }],
  "CSK-akeal-hosein": [{ name: "AJ Hosein", registryId: "4d7f517e" }],
  "CSK-jamie-overton": [{ name: "J Overton", registryId: "59559bc2" }],
  "CSK-sarfaraz-khan": [{ name: "SN Khan", registryId: "f088b960" }],
  "CSK-urvil-patel": [{ name: "Urvil Patel", registryId: "cf59b3f0" }],
  "CSK-mukesh-choudhary": [{ name: "Mukesh Choudhary", registryId: "765a4731" }],
  "CSK-shreyas-gopal": [{ name: "S Gopal", registryId: "7a8bd078" }],
  "CSK-ayush-mhatre": [{ name: "A Mhatre", registryId: "b2b4f545" }],
  "CSK-ramakrishna-ghosh": [{ name: "RS Ghosh", registryId: "dee07622" }],
  "CSK-jack-edwards": [{ name: "J Edwards", registryId: "f787e0eb" }],
  "CSK-anshul-kamboj": [{ name: "A Kamboj", registryId: "fcc21ace" }],
  "CSK-dewald-brevis": [{ name: "D Brevis", registryId: "844e79d1" }],
  "CSK-gurjapneet-singh": [{ name: "Gurjapneet Singh", registryId: "cc61ee8f" }],
  "CSK-daksh-kamra": [],
  "CSK-nitish-rana": [{ name: "N Rana", registryId: "fb2d1dda" }],
  "CSK-tushar-deshpande": [{ name: "TU Deshpande", registryId: "46a9bea1" }],
  "CSK-avesh-khan": [{ name: "Avesh Khan", registryId: "eef2536f" }],
  "CSK-nathan-smith": [{ name: "NG Smith", registryId: "05b1aef8" }],
  "CSK-samant-jakhar": [{ name: "SD Jakhar", registryId: "ec181c76" }],
  "KKR-cameron-green": [
    { name: "CJ Green", registryId: "19b9f399" },
    { name: "C Green", registryId: "eaa76d3c" },
  ],
  "KKR-rinku-singh": [{ name: "RK Singh", registryId: "0a509d6b" }],
  "KKR-sunil-narine": [{ name: "SP Narine", registryId: "9d430b40" }],
  "KKR-varun-chakravarthy": [{ name: "CV Varun", registryId: "5b7ab5a9" }],
  "KKR-ramandeep-singh": [{ name: "Ramandeep Singh", registryId: "be24ead0" }],
  "KKR-angkrish-raghuvanshi": [{ name: "A Raghuvanshi", registryId: "d7017798" }],
  "KKR-finn-allen": [{ name: "FH Allen", registryId: "bf74b130" }],
  "KKR-vaibhav-arora": [{ name: "VG Arora", registryId: "7c3b3b78" }],
  "KKR-rovman-powell": [{ name: "R Powell", registryId: "650d5e49" }],
  "KKR-tim-seifert": [{ name: "TL Seifert", registryId: "4663bd23" }],
  "KKR-manish-pandey": [{ name: "MK Pandey", registryId: "93b4fc78" }],
  "KKR-rahul-tripathi": [{ name: "RA Tripathi", registryId: "77255a9e" }],
  "KKR-anukul-roy": [{ name: "AS Roy", registryId: "e4cdf230" }],
  "KKR-sarthak-ranjan": [{ name: "Sarthak Ranjan", registryId: "d7cdefa9" }],
  "KKR-kartik-tyagi": [{ name: "Kartik Tyagi", registryId: "5d2eea49" }],
  "KKR-saurabh-dubey": [{ name: "SR Dubey", registryId: "11061889" }],
  "KKR-prashant-solanki": [{ name: "PH Solanki", registryId: "c695b423" }],
  "KKR-harshit-rana": [{ name: "Harshit Rana", registryId: "77b1aa15" }],
  "KKR-nehal-wadhera": [{ name: "N Wadhera", registryId: "d1a60072" }],
  "KKR-yudhvir-singh": [{ name: "Yudhvir Singh", registryId: "4885bbe6" }],
  "KKR-onkar-tarmale": [],
  "KKR-ben-stokes": [{ name: "BA Stokes", registryId: "e087956b" }],
  "KKR-dan-lawrence": [{ name: "DW Lawrence", registryId: "4b685e2d" }],
  "KKR-shamar-joseph": [{ name: "S Joseph", registryId: "97290faf" }],
  "KKR-sairaj-patil": [{ name: "Sairaj Patil", registryId: "79b35258" }],
  "DC-axar-patel": [{ name: "AR Patel", registryId: "2e171977" }],
  "DC-rishabh-pant": [{ name: "RR Pant", registryId: "919a3be2" }],
  "DC-kl-rahul": [{ name: "KL Rahul", registryId: "b17e2f24" }],
  "DC-tristan-stubbs": [{ name: "T Stubbs", registryId: "85b3fab2" }],
  "DC-auqib-nabi": [{ name: "Auqib Nabi", registryId: "7c3c0337" }],
  "DC-mukesh-kumar": [{ name: "Mukesh Kumar", registryId: "2cffab74" }],
  "DC-ashutosh-sharma": [{ name: "Ashutosh Sharma", registryId: "84d9c311" }],
  "DC-david-miller": [{ name: "DA Miller", registryId: "d67d5f00" }],
  "DC-kyle-jamieson": [{ name: "KA Jamieson", registryId: "68c56d09" }],
  "DC-lungi-ngidi": [{ name: "L Ngidi", registryId: "f834dcfc" }],
  "DC-sameer-rizvi": [{ name: "Sameer Rizvi", registryId: "f89d3b11" }],
  "DC-prithvi-shaw": [{ name: "PP Shaw", registryId: "8b3e9c7c" }],
  "DC-vipraj-nigam": [{ name: "V Nigam", registryId: "5ffc0565" }],
  "DC-madhav-tiwari": [{ name: "M Tiwari", registryId: "fb5f69e4" }],
  "DC-tripurana-vijay": [{ name: "T Vijay", registryId: "51ec3919" }],
  "DC-sahil-parakh": [{ name: "SU Parakh", registryId: "926c7443" }],
  "DC-zeeshan-ansari": [{ name: "Zeeshan Ansari", registryId: "36619795" }],
  "DC-jaydev-unadkat": [{ name: "JD Unadkat", registryId: "1e66c162" }],
  "DC-sukhdeep-singh-bajwa": [{ name: "SS Bajwa", registryId: "889e817b" }],
  "DC-mahli-beardman": [{ name: "M Beardman", registryId: "b5a12740" }],
  "DC-sonny-baker": [{ name: "S Baker", registryId: "78c12883" }],
  "DC-ashwin-hebbar": [{ name: "Ashwin Hebbar", registryId: "b11d8647" }],
  "DC-vivek-shelar": [{ name: "Vivek Shelar", registryId: "386a79ff" }],
  "DC-paul-walter": [{ name: "PI Walter", registryId: "57590dbb" }],
  "DC-aryaman-singh": [{ name: "Aryaman Singh", registryId: "29d8f4f5" }],
  "PBKS-trent-boult": [{ name: "TA Boult", registryId: "a818c1be" }],
  "PBKS-aman-hakim-khan": [{ name: "Aman Hakim Khan", registryId: "378daa89" }],
  "PBKS-richard-gleeson": [{ name: "RJ Gleeson", registryId: "402f8494" }],
  "PBKS-tejasvi-singh": [],
  "PBKS-akash-deep": [{ name: "Akash Deep", registryId: "0a67aec0" }],
  "PBKS-shreyas-iyer": [{ name: "SS Iyer", registryId: "85ec8e33" }],
  "PBKS-yuzvendra-chahal": [{ name: "YS Chahal", registryId: "57ee1fde" }],
  "PBKS-hardik-pandya": [{ name: "HH Pandya", registryId: "dbe50b21" }],
  "PBKS-marcus-stoinis": [{ name: "MP Stoinis", registryId: "d9273ee7" }],
  "PBKS-shashank-singh": [{ name: "Shashank Singh", registryId: "26989d80" }],
  "PBKS-ben-dwarshuis": [{ name: "BJ Dwarshuis", registryId: "e1b9f3a9" }],
  "PBKS-prabhsimran-singh": [{ name: "P Simran Singh", registryId: "9418198b" }],
  "PBKS-priyansh-arya": [{ name: "Priyansh Arya", registryId: "b5797845" }],
  "PBKS-cooper-connolly": [{ name: "C Connolly", registryId: "fe366f34" }],
  "PBKS-azmatullah-omarzai": [{ name: "Azmatullah Omarzai", registryId: "8f6dd463" }],
  "PBKS-vijaykumar-vyshak": [{ name: "Vijaykumar Vyshak", registryId: "54e52590" }],
  "PBKS-yash-thakur": [{ name: "Yash Thakur", registryId: "4b31f3a3" }],
  "PBKS-harpreet-brar": [{ name: "Harpreet Brar", registryId: "c05edf8e" }],
  "PBKS-vishnu-vinod": [{ name: "Vishnu Vinod", registryId: "0494fa6e" }],
  "PBKS-xavier-bartlett": [{ name: "XC Bartlett", registryId: "3b53243a" }],
  "PBKS-harnoor-singh": [],
  "PBKS-musheer-khan": [{ name: "Musheer Khan", registryId: "d621b427" }],
  "PBKS-gurnoor-brar": [{ name: "Gurnoor Brar", registryId: "99258814" }],
  "PBKS-kartik-chadha": [{ name: "K Chadha", registryId: "a0b59259" }],
  "PBKS-nikhil-chaudhary": [{ name: "Nikhil Chaudhary", registryId: "1f84183a" }],
  "RR-yashasvi-jaiswal": [{ name: "YBK Jaiswal", registryId: "6c19c6e5" }],
  "RR-dhruv-jurel": [{ name: "Dhruv Jurel", registryId: "bcf325d2" }],
  "RR-ravindra-jadeja": [{ name: "RA Jadeja", registryId: "fe93fd9d" }],
  "RR-riyan-parag": [{ name: "R Parag", registryId: "04a418e8" }],
  "RR-jofra-archer": [{ name: "JC Archer", registryId: "5574750c" }],
  "RR-mohammed-shami": [{ name: "Mohammed Shami", registryId: "8cf9814c" }],
  "RR-ravi-bishnoi": [{ name: "Ravi Bishnoi", registryId: "df064e1a" }],
  "RR-sandeep-sharma": [{ name: "Sandeep Sharma", registryId: "ce820073" }],
  "RR-nandre-burger": [{ name: "N Burger", registryId: "465aa633" }],
  "RR-dasun-shanaka": [{ name: "MD Shanaka", registryId: "3ff033bb" }],
  "RR-vaibhav-sooryavanshi": [{ name: "V Suryavanshi", registryId: "470f446b" }],
  "RR-donovan-ferreira": [{ name: "D Ferreira", registryId: "f0af99a7" }],
  "RR-sushant-mishra": [{ name: "SS Mishra", registryId: "92500ad5" }],
  "RR-shubham-dubey": [{ name: "SB Dubey", registryId: "6b2ff18f" }],
  "RR-aman-rao": [{ name: "Aman Rao", registryId: "d25e7bb5" }],
  "RR-lhuan-dre-pretorius": [{ name: "LG Pretorius", registryId: "60aa2db3" }],
  "RR-brijesh-sharma": [{ name: "Brijesh Sharma", registryId: "133bbd61" }],
  "RR-yash-raj-punja": [{ name: "Yash Raj Punja", registryId: "02dfebbe" }],
  "RR-manimaran-siddharth": [{ name: "M Siddharth", registryId: "cf0ccafa" }],
  "RR-pukhraj-mann": [{ name: "Pukhraj Mann", registryId: "4a9a8c3d" }],
  "RR-vikalp-tiwari": [{ name: "Vikalp Tiwari", registryId: "16e94e65" }],
  "RR-james-coles": [{ name: "JM Coles", registryId: "9c643d7b" }],
  "RR-kodimela-himateja": [{ name: "KM Himateja", registryId: "7bdcc4d2" }],
  "RR-jj-basson": [],
  "RR-nahid-rana": [{ name: "Nahid Rana", registryId: "5318ee68" }],
  "SRH-rachin-ravindra": [{ name: "R Ravindra", registryId: "ba5e1069" }],
  "SRH-abhishek-porel": [{ name: "Abishek Porel", registryId: "ad3b6e95" }],
  "SRH-shimron-hetmyer": [{ name: "SO Hetmyer", registryId: "48a1d7b7" }],
  "SRH-heinrich-klaasen": [{ name: "H Klaasen", registryId: "235c2bb6" }],
  "SRH-pat-cummins": [{ name: "PJ Cummins", registryId: "ded9240e" }],
  "SRH-abhishek-sharma": [{ name: "Abhishek Sharma", registryId: "f29185a1" }],
  "SRH-ishan-kishan": [{ name: "Ishan Kishan", registryId: "752f7486" }],
  "SRH-nitish-kumar-reddy": [{ name: "Nithish Kumar Reddy", registryId: "aad0c365" }],
  "SRH-salil-arora": [
    { name: "S Arora", registryId: "d7423da1" },
    { name: "Salil Arora", registryId: "d7423da1" },
  ],
  "SRH-eshan-malinga": [{ name: "E Malinga", registryId: "5750bcb4" }],
  "SRH-aniket-verma": [{ name: "Aniket Verma", registryId: "a3b0600d" }],
  "SRH-harsh-dubey": [{ name: "Harsh Dubey", registryId: "25228673" }],
  "SRH-krains-fuletra": [{ name: "KB Fuletra", registryId: "49c05e35" }],
  "SRH-shivang-kumar": [{ name: "Shivang Kumar", registryId: "7b44eb3e" }],
  "SRH-praful-hinge": [{ name: "PP Hinge", registryId: "ece7b6b3" }],
  "SRH-sakib-hussain": [{ name: "Sakib Hussain", registryId: "280fff14" }],
  "SRH-smaran-ravichandran": [{ name: "R Smaran", registryId: "c1e53c3f" }],
  "SRH-brydon-carse": [{ name: "BA Carse", registryId: "cad40f5e" }],
  "SRH-t-natarajan": [{ name: "T Natarajan", registryId: "ce794613" }],
  "SRH-khaleel-ahmed": [{ name: "KK Ahmed", registryId: "a2f46292" }],
  "SRH-nathan-ellis": [{ name: "NT Ellis", registryId: "9eb1455b" }],
  "SRH-ravi-singh": [{ name: "Ravi Singh", registryId: "548516a6" }],
  "SRH-shai-hope": [{ name: "SD Hope", registryId: "1fc6ef83" }],
  "SRH-abhilash-shetty": [{ name: "Abhilash Shetty", registryId: "6b3fb8f8" }],
  "SRH-bailapudi-yeswanth": [{ name: "B Yeswanth", registryId: "13343b2e" }],
  "LSG-deepak-chahar": [{ name: "DL Chahar", registryId: "23eeb873" }],
  "LSG-spencer-johnson": [{ name: "SH Johnson", registryId: "83c3e8e3" }],
  "LSG-dushmantha-chameera": [{ name: "PVD Chameera", registryId: "327b58d3" }],
  "LSG-emanjot-chahal": [{ name: "Emanjot Singh Chahal", registryId: "1a4900b4" }],
  "LSG-nicholas-pooran": [{ name: "N Pooran", registryId: "3241e3fd" }],
  "LSG-kuldeep-yadav": [{ name: "Kuldeep Yadav", registryId: "8d2c70ad" }],
  "LSG-mayank-yadav": [{ name: "MP Yadav", registryId: "b1ad996b" }],
  "LSG-josh-inglis": [{ name: "JP Inglis", registryId: "989889ff" }],
  "LSG-abdul-samad": [{ name: "Abdul Samad", registryId: "8e514b4c" }],
  "LSG-ayush-badoni": [{ name: "A Badoni", registryId: "872b03f7" }],
  "LSG-mohsin-khan": [
    { name: "Mohsin Khan", registryId: "c33d8116" },
    { name: "Mohsin Khan (2)", registryId: "c33d8116" },
  ],
  "LSG-mukul-choudhary": [{ name: "MD Choudhary", registryId: "1c84109e" }],
  "LSG-shahbaz-ahmed": [{ name: "Shahbaz Ahmed", registryId: "f9e6e7ef" }],
  "LSG-akshat-raghuwanshi": [{ name: "Akshat Raghuwanshi", registryId: "d8d67045" }],
  "LSG-aiden-markram": [{ name: "AK Markram", registryId: "6a26221c" }],
  "LSG-sam-curran": [{ name: "SM Curran", registryId: "e94915e6" }],
  "LSG-arshin-kulkarni": [{ name: "AA Kulkarni", registryId: "2d140b79" }],
  "LSG-prince-yadav": [{ name: "Prince Yadav", registryId: "80b2fb19" }],
  "LSG-akash-singh": [{ name: "Akash Singh", registryId: "b483905d" }],
  "LSG-arjun-tendulkar": [{ name: "Arjun Tendulkar", registryId: "44aac2f0" }],
  "LSG-digvesh-rathi": [{ name: "DS Rathi", registryId: "13fc5c6d" }],
  "LSG-uday-saharan": [{ name: "UP Saharan", registryId: "09919b95" }],
  "LSG-siddharth-joon": [],
  "LSG-raj-limbani": [{ name: "R Limbani", registryId: "04d1cdd2" }],
  "LSG-rohan-rana": [],
};

/**
 * Known same-name players that share a scorecard name with a mapped target.
 * Any other registry ID for a mapped scorecard name fails the build.
 */
const ALLOWED_NAMESAKE_REGISTRY_IDS: Record<string, string[]> = {
  "Rashid Khan": [
    "69cccff3", // Rashid Khan (Nepal)
    "1eaac48d", // Rashid Khan (Belgium)
  ],
  "RK Singh": ["6e974d8f"],
  "Shashank Singh": ["df962d7e"],
  "S Arora": ["7aa74830"],
  "Abdul Samad": ["21dbacff", "8e554b6b"],
  "Mohsin Khan": ["2669d6b7"],
};

const IDENTITY_NOTES: Record<string, string> = {
  "MI-jhathavedh-subramanyan":
    "Matched J Subramanyan (Tamil Nadu, Syed Mushtaq Ali Trophy 2026/27): one match, below the minimum sample so the model returns the role baseline.",
  "MI-kartik-yadav":
    "Matched Kartik Yadav (Uttar Pradesh, Syed Mushtaq Ali Trophy 2026/27): one match, below the minimum sample so the model returns the role baseline.",
  "MI-navpreet-singh":
    "No matching Cricsheet scorecard record found; model returns the role baseline.",
  "MI-divyansh-joshi":
    "No matching Cricsheet scorecard record found; model returns the role baseline.",
  "MI-rahul-kumar":
    "Cricsheet's only Rahul Kumar (Bihar, Syed Mushtaq Ali Trophy 2020/21) bowled in both matches; probable namesake of this uncapped batter, so excluded and left on the role baseline.",
  "RCB-rasikh-dar":
    "Cricsheet scorecards list him as Rasikh Salam (registry ID b8527c3d); the same player, matched by registry ID.",
  "RCB-kanishk-chouhan":
    "Matched K Chouhan (Haryana, Syed Mushtaq Ali Trophy 2026/27) by Cricsheet registry ID 4014f320.",
  "RCB-vicky-ostwal":
    "Matched VK Ostwal (Maharashtra, Syed Mushtaq Ali Trophy 2026/27) by Cricsheet registry ID 996e8568.",
  "RCB-manvanth-kumar":
    "Matched L Manvanth Kumar (Karnataka, Syed Mushtaq Ali Trophy 2026/27) by Cricsheet registry ID 73aee6dd.",
  "RCB-pratyush-kumar":
    "Matched Pratyush Kumar (Jharkhand, Syed Mushtaq Ali Trophy 2026/27; born 10 Sep 2007) by Cricsheet registry ID 87657dc6.",
  "RCB-badal-rawat":
    "Matched Badal Rawat (Puducherry, Syed Mushtaq Ali Trophy 2026/27) by Cricsheet registry ID 5b437ef5.",
  "GT-rashid-khan":
    "Cricsheet registry ID 5f547c8b excludes same-name players Rashid Khan of Nepal (69cccff3) and Belgium (1eaac48d). Cricsheet withholds 166 Afghanistan men's-team/Afghanistan Premier League matches, so his Afghanistan T20Is are absent from the source data; only non-withheld IPL, league and ICC World XI T20 matches are counted.",
  "GT-arshad-khan":
    "Cricsheet scorecards use both Arshad Khan and Arshad Khan (2) for the same player (registry ID 12314277); both names are mapped and filtered by registry ID.",
  "GT-md-kounain-quraishi":
    "Matched Md Kounain Quraishi (Jharkhand, Syed Mushtaq Ali Trophy 2026/27) by Cricsheet registry ID 26d4bd85.",
  "GT-yash-rathod":
    "Matched YV Rathod (Vidarbha, Syed Mushtaq Ali Trophy 2021/22 and 2026/27) by Cricsheet registry ID 5e941faa.",
  "CSK-jack-edwards":
    "Matched J Edwards (Australia / Sydney Sixers / Washington Freedom) by Cricsheet registry ID f787e0eb.",
  "CSK-daksh-kamra":
    "No matching Cricsheet scorecard record found; model returns the role baseline.",
  "CSK-nathan-smith":
    "Matched NG Smith (New Zealand / Otago / Wellington) by Cricsheet registry ID 05b1aef8. Cricsheet's Nathan Smith (Northern Knights, 2017) is a different player and is excluded.",
  "KKR-cameron-green":
    "Cricsheet splits this player across CJ Green (19b9f399) and C Green (eaa76d3c); both registry IDs are mapped.",
  "KKR-rinku-singh":
    "Cricsheet registry ID 0a509d6b excludes the same-name RK Singh (6e974d8f).",
  "KKR-varun-chakravarthy":
    "Cricsheet scorecards list him as CV Varun (registry ID 5b7ab5a9).",
  "KKR-saurabh-dubey":
    "Matched SR Dubey (Kolkata Knight Riders / Vidarbha) by Cricsheet registry ID 11061889. Cricsheet's Saurabh Dubey (Uttar Pradesh, 2016) is a different player and is excluded.",
  "KKR-onkar-tarmale":
    "No matching Cricsheet scorecard record found; model returns the role baseline.",
  "PBKS-tejasvi-singh":
    "No matching Cricsheet scorecard record found; model returns the role baseline.",
  "PBKS-prabhsimran-singh":
    "Cricsheet scorecards list him as P Simran Singh (registry ID 9418198b).",
  "PBKS-shashank-singh":
    "Cricsheet registry ID 26989d80 excludes the same-name Shashank Singh (df962d7e).",
  "PBKS-harnoor-singh":
    "No matching Cricsheet scorecard record found; model returns the role baseline.",
  "RR-vaibhav-sooryavanshi":
    "Cricsheet scorecards list him as V Suryavanshi (registry ID 470f446b).",
  "RR-jj-basson":
    "Cricsheet's only Basson hit is L Basson (Namibia), a different player; left on the role baseline.",
  "SRH-abhishek-porel":
    "Cricsheet scorecards list him as Abishek Porel (registry ID ad3b6e95).",
  "SRH-nitish-kumar-reddy":
    "Cricsheet scorecards list him as Nithish Kumar Reddy (registry ID aad0c365).",
  "SRH-salil-arora":
    "Cricsheet scorecards use both S Arora and Salil Arora for the same player (registry ID d7423da1); both names are mapped and filtered by registry ID. Same-name S Arora (7aa74830) is excluded.",
  "SRH-smaran-ravichandran":
    "Cricsheet scorecards list him as R Smaran (registry ID c1e53c3f).",
  "LSG-abdul-samad":
    "Cricsheet registry ID 8e514b4c excludes same-name Abdul Samad players 8e554b6b and 21dbacff.",
  "LSG-mohsin-khan":
    "Cricsheet scorecards use both Mohsin Khan and Mohsin Khan (2) for the same player (registry ID c33d8116); both names are mapped and filtered by registry ID. Same-name Mohsin Khan (2669d6b7) is excluded.",
  "LSG-siddharth-joon":
    "No matching Cricsheet scorecard record found; model returns the role baseline.",
  "LSG-rohan-rana":
    "No matching Cricsheet scorecard record found; model returns the role baseline.",
};

const PHASE_KEYS: T20PhaseKey[] = ["powerplay", "middle", "death"];
const BOWLER_WICKET_KINDS = new Set([
  "bowled",
  "caught",
  "caught and bowled",
  "lbw",
  "stumped",
  "hit wicket",
]);

function emptyBatting(): T20BattingRecord {
  return {
    inns: 0,
    runs: 0,
    balls: 0,
    dismissals: 0,
    phases: {
      powerplay: { runs: 0, balls: 0 },
      middle: { runs: 0, balls: 0 },
      death: { runs: 0, balls: 0 },
    },
  };
}

function emptyBowling(): T20BowlingRecord {
  return {
    inns: 0,
    balls: 0,
    runs: 0,
    wickets: 0,
    phases: {
      powerplay: { balls: 0, runs: 0, wickets: 0 },
      middle: { balls: 0, runs: 0, wickets: 0 },
      death: { balls: 0, runs: 0, wickets: 0 },
    },
  };
}

function emptyFielding(): T20FieldingRecord {
  return { catches: 0, stumpings: 0 };
}

function emptySeason(): T20SeasonRecord {
  return {
    matches: 0,
    batting: emptyBatting(),
    bowling: emptyBowling(),
    fielding: emptyFielding(),
  };
}

/** Extract only *.json entries from a zip buffer using stored/deflate methods. */
function extractZip(zipPath: string, destDir: string): void {
  const buf = fs.readFileSync(zipPath);
  let eocd = -1;
  const minPos = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= minPos; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error(`Not a zip archive: ${zipPath}`);
  const entries = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  let p = cdOffset;
  fs.mkdirSync(destDir, { recursive: true });
  let written = 0;
  for (let i = 0; i < entries; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) {
      throw new Error(`Corrupt central directory in ${zipPath}`);
    }
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    p += 46 + nameLen + extraLen + commentLen;
    if (!name.endsWith(".json")) continue;
    if (buf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`Corrupt local header in ${zipPath}`);
    }
    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const compressed = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? compressed : zlib.inflateRawSync(compressed);
    fs.writeFileSync(path.join(destDir, path.basename(name)), data);
    written += 1;
  }
  if (!written) throw new Error(`No JSON files found in ${zipPath}`);
}

async function ensureDataset(ds: Dataset): Promise<string> {
  const dir = path.join(CACHE_DIR, ds.dir);
  if (
    fs.existsSync(dir) &&
    fs.readdirSync(dir).some((f) => f.endsWith(".json"))
  ) {
    return dir;
  }
  const zipPath = path.join(CACHE_DIR, ds.zip);
  if (!fs.existsSync(zipPath)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    const url = `https://cricsheet.org/downloads/${ds.zip}`;
    console.log(`Downloading ${url} ...`);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to download ${url}: HTTP ${res.status}`);
    }
    fs.writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
  }
  fs.mkdirSync(dir, { recursive: true });
  extractZip(zipPath, dir);
  return dir;
}

function targetPlayers(): Player[] {
  // Active squads for every T20-model team (retired/released excluded), in T20 scope order.
  return T20_MODEL_TEAMS.flatMap((team) =>
    PLAYERS.filter(
      (p) => p.team === team && !p.retired && p.status !== "released"
    )
  );
}

function ensureFormat(
  record: T20PlayerRecord,
  key: T20FormatKey
): T20FormatRecord {
  if (!record.formats[key]) record.formats[key] = { seasons: {} };
  return record.formats[key]!;
}

function ensureSeason(
  format: T20FormatRecord,
  year: number
): T20SeasonRecord {
  const key = String(year);
  if (!format.seasons[key]) format.seasons[key] = emptySeason();
  return format.seasons[key];
}

function phaseForOver(overIndex: number): T20PhaseKey {
  if (overIndex < 6) return "powerplay";
  if (overIndex < 15) return "middle";
  return "death";
}

function matchYear(info: Record<string, unknown>): number | null {
  const dates = info.dates;
  if (Array.isArray(dates) && typeof dates[0] === "string") {
    const y = Number(dates[0].slice(0, 4));
    if (Number.isFinite(y) && y > 2000) return y;
  }
  const season = String(info.season ?? "");
  const m = season.match(/(\d{4})(?:\/(\d{2,4}))?/);
  if (!m) return null;
  const first = Number(m[1]);
  const second = m[2]
    ? Number(m[2].length === 2 ? `${m[1].slice(0, 2)}${m[2]}` : m[2])
    : first;
  return Math.max(first, second);
}

function sortFormatRecord(fr: T20FormatRecord): T20FormatRecord {
  const seasons: Record<string, T20SeasonRecord> = {};
  for (const key of Object.keys(fr.seasons).sort((a, b) => Number(a) - Number(b))) {
    const s = fr.seasons[key];
    const sortedPhases = <T>(phases: Record<T20PhaseKey, T>): Record<T20PhaseKey, T> => ({
      powerplay: phases.powerplay,
      middle: phases.middle,
      death: phases.death,
    });
    seasons[key] = {
      matches: s.matches,
      batting: { ...s.batting, phases: sortedPhases(s.batting.phases) },
      bowling: { ...s.bowling, phases: sortedPhases(s.bowling.phases) },
      fielding: { ...s.fielding },
    };
  }
  const out: T20FormatRecord = { seasons };
  if (fr.competitions) {
    out.competitions = {};
    for (const c of Object.keys(fr.competitions).sort()) {
      out.competitions[c] = fr.competitions[c];
    }
  }
  return out;
}

async function main(): Promise<void> {
  const squad = targetPlayers();
  if (squad.length !== 249) {
    console.warn(
      `Expected 249 active-squad players, found ${squad.length}. Update expectations if the rosters changed.`
    );
  }
  const byId = new Map(squad.map((p) => [p.id, p]));
  const identitiesByName = new Map<
    string,
    Array<{ playerId: string; registryId: string }>
  >();
  const registryOwner = new Map<string, string>();
  const players: Record<string, T20PlayerRecord> = {};
  for (const p of squad) {
    const identities = CRICSHEET_IDENTITIES[p.id];
    if (!identities) {
      throw new Error(
        `No Cricsheet identity mapping for active T20-scope player ${p.id} (${p.name}) — verify and add it to CRICSHEET_IDENTITIES in scripts/build-t20-records.ts`
      );
    }
    for (const identity of identities) {
      const { name, registryId } = identity;
      if (!name || !registryId) {
        throw new Error(
          `Incomplete Cricsheet identity for ${p.id} (${p.name}): both scorecard name and registry ID are required`
        );
      }
      const owner = registryOwner.get(registryId);
      if (owner && owner !== p.id) {
        throw new Error(
          `Cricsheet registry ID ${registryId} is mapped to both ${owner} and ${p.id} — resolve the namesake conflict`
        );
      }
      registryOwner.set(registryId, p.id);
      const list = identitiesByName.get(name) ?? [];
      if (
        list.some(
          (e) => e.playerId === p.id && e.registryId === registryId
        )
      ) {
        throw new Error(
          `Duplicate Cricsheet identity entry: ${p.id} ${name} ${registryId}`
        );
      }
      list.push({ playerId: p.id, registryId });
      identitiesByName.set(name, list);
    }
    const rec: T20PlayerRecord = {
      name: p.name,
      role: p.role as Role,
      cricsheetNames: identities.map((identity) => identity.name),
      formats: {},
    };
    if (IDENTITY_NOTES[p.id]) rec.identityNote = IDENTITY_NOTES[p.id];
    players[p.id] = rec;
  }

  const competitionCounts: Record<string, number> = {};
  const seenMatchIds = new Set<string>();
  let matchesScanned = 0;
  let matchesMatched = 0;
  let namesakeSightings = 0;

  for (const ds of DATASETS) {
    const dir = await ensureDataset(ds);
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .sort();
    competitionCounts[ds.dir] = files.length;
    for (const file of files) {
      const matchId = file.replace(/\.json$/, "");
      if (seenMatchIds.has(matchId)) {
        console.warn(`Duplicate Cricsheet match id ${matchId} (${ds.dir}); skipped.`);
        continue;
      }
      let j: any;
      try {
        j = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      } catch {
        continue;
      }
      matchesScanned += 1;
      const info = j.info || {};
      const playersByTeam: Record<string, string[]> = info.players || {};
      const registryPeople: Record<string, string> =
        info.registry?.people && typeof info.registry.people === "object"
          ? info.registry.people
          : {};

      // Find target players in either XI by scorecard name AND registry ID.
      // Same-name players with a different registry ID are namesakes and are
      // skipped; only explicitly documented namesake IDs are tolerated.
      const present = new Map<string, string>(); // playerId -> scorecard name
      for (const teamPlayers of Object.values(playersByTeam)) {
        for (const name of teamPlayers || []) {
          const candidates = identitiesByName.get(name);
          if (!candidates) continue;
          const registryId = registryPeople[name];
          if (!registryId) {
            throw new Error(
              `Cricsheet scorecard name "${name}" has no registry ID in ${ds.dir}/${file} — cannot verify identity`
            );
          }
          const match = candidates.find((c) => c.registryId === registryId);
          if (match) {
            if (!present.has(match.playerId)) {
              present.set(match.playerId, name);
            }
            continue;
          }
          const allowedNamesakes = ALLOWED_NAMESAKE_REGISTRY_IDS[name] ?? [];
          if (!allowedNamesakes.includes(registryId)) {
            throw new Error(
              `Unexpected Cricsheet registry ID ${registryId} for scorecard name "${name}" in ${ds.dir}/${file} (mapped to ${candidates.map((c) => c.registryId).join(", ")})`
            );
          }
          namesakeSightings += 1;
        }
      }
      if (!present.size) continue;

      const innings = Array.isArray(j.innings) ? j.innings : [];
      const playingInnings = innings.filter(
        (inn: any) =>
          !inn.super_over &&
          Array.isArray(inn.overs) &&
          inn.overs.some(
            (ov: any) => Array.isArray(ov.deliveries) && ov.deliveries.length > 0
          )
      );
      if (!playingInnings.length) continue; // abandoned / no play

      const year = matchYear(info);
      if (year == null) continue;
      seenMatchIds.add(matchId);
      matchesMatched += 1;

      for (const [playerId, cricsheetName] of present) {
        const rec = players[playerId];
        if (!rec || !byId.has(playerId)) continue;
        const fr = ensureFormat(rec, ds.format);
        if (ds.format === "otherT20") {
          fr.competitions ??= {};
          fr.competitions[ds.code] = (fr.competitions[ds.code] || 0) + 1;
        }
        const season = ensureSeason(fr, year);
        season.matches += 1;

        for (const inn of playingInnings) {
          let battedInInnings = false;
          let bowledInInnings = false;
          const overs: any[] = inn.overs || [];
          for (let oi = 0; oi < overs.length; oi++) {
            const ov = overs[oi];
            const overIndex =
              typeof ov.over === "number" ? ov.over : oi;
            const phase = phaseForOver(overIndex);
            const deliveries: any[] = ov.deliveries || [];
            for (const d of deliveries) {
              const extras = d.extras || {};
              if (d.batter === cricsheetName || d.non_striker === cricsheetName) {
                battedInInnings = true;
              }
              if (d.batter === cricsheetName) {
                const runs = Number(d.runs?.batter || 0);
                season.batting.runs += runs;
                season.batting.phases[phase].runs += runs;
                if (!extras.wides) {
                  season.batting.balls += 1;
                  season.batting.phases[phase].balls += 1;
                }
              }
              if (d.bowler === cricsheetName) {
                bowledInInnings = true;
                const runsConceded =
                  Number(d.runs?.batter || 0) +
                  Number(extras.wides || 0) +
                  Number(extras.noballs || 0);
                season.bowling.runs += runsConceded;
                season.bowling.phases[phase].runs += runsConceded;
                if (!extras.wides && !extras.noballs) {
                  season.bowling.balls += 1;
                  season.bowling.phases[phase].balls += 1;
                }
              }
              for (const w of d.wickets || []) {
                const kind = String(w.kind || "");
                if (w.player_out === cricsheetName && kind !== "retired hurt") {
                  season.batting.dismissals += 1;
                }
                // Fielding credit (catches and stumpings; run-outs omitted).
                if (kind === "caught" || kind === "stumped") {
                  for (const f of w.fielders || []) {
                    if (f?.name === cricsheetName) {
                      if (kind === "caught") season.fielding.catches += 1;
                      else season.fielding.stumpings += 1;
                    }
                  }
                } else if (kind === "caught and bowled" && d.bowler === cricsheetName) {
                  season.fielding.catches += 1;
                }
                // Bowler wickets (excludes run-outs, retired, obstruction).
                if (d.bowler === cricsheetName && BOWLER_WICKET_KINDS.has(kind)) {
                  season.bowling.wickets += 1;
                  season.bowling.phases[phase].wickets += 1;
                }
              }
            }
          }
          if (battedInInnings) season.batting.inns += 1;
          if (bowledInInnings) season.bowling.inns += 1;
        }
      }
    }
  }

  // Normalise key order for a stable checked-in file.
  const orderedPlayers: Record<string, T20PlayerRecord> = {};
  for (const p of squad) {
    const rec = players[p.id];
    const formats: T20PlayerRecord["formats"] = {};
    for (const key of ["ipl", "t20i", "otherT20"] as const) {
      if (rec.formats[key]) {
        formats[key] = sortFormatRecord(rec.formats[key]!);
      }
    }
    rec.formats = formats;
    orderedPlayers[p.id] = rec;
  }

  const payload: T20RecordsFile = {
    meta: {
      title: "T20 career records for every active IPL squad",
      source:
        "Cricsheet ball-by-ball JSON (https://cricsheet.org): IPL, men's T20 internationals and men's T20 competitions listed below. Super Overs excluded.",
      generatedAt: new Date().toISOString().slice(0, 10),
      referenceDate: "2027-04-01",
      phaseDefinition:
        "powerplay = overs 1-6 (over index 0-5); middle = overs 7-15 (6-14); death = overs 16-20 (15-19). Batting balls faced exclude wides; bowling balls exclude wides and no-balls, and runs conceded exclude byes, leg-byes and penalties.",
      competitions: {
        ipl: "Indian Premier League",
        t20i: "Men's T20 Internationals",
        otherT20: Object.fromEntries(OTHER_T20.map((d) => [d.code, d.label])),
      },
      players: squad.length,
      notes:
        "Raw, unweighted career evidence stored by format and calendar season for every active IPL squad. Recency weighting, sample-shrinkage and the 60/25/15 format blend live in the T20 rating model. Players are matched by scorecard name and Cricsheet registry ID; namesakes are excluded and identity/coverage notes are recorded per player. Cricsheet withholds 166 Afghanistan men's-team and Afghanistan Premier League matches, so Afghanistan T20Is (including Rashid Khan's) and Afghan-opposition matches are absent from the source data and are not fabricated.",
    },
    players: orderedPlayers,
  };

  const outPath = path.join(process.cwd(), "src", "data", "t20Records.json");
  fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(
    `Scanned ${matchesScanned} matches, matched ${matchesMatched} active-squad matches across ${DATASETS.length} T20 datasets (skipped ${namesakeSightings} namesake sightings).`
  );
  console.log(
    `Wrote T20 records for ${squad.length} active-squad players to ${outPath}.`
  );
  for (const p of squad) {
    const rec = orderedPlayers[p.id];
    const bits: string[] = [];
    for (const key of ["ipl", "t20i", "otherT20"] as const) {
      const fr = rec.formats[key];
      if (!fr) continue;
      const seasons = Object.keys(fr.seasons);
      let matches = 0;
      let ballsFaced = 0;
      let ballsBowled = 0;
      for (const s of Object.values(fr.seasons)) {
        matches += s.matches;
        ballsFaced += s.batting.balls;
        ballsBowled += s.bowling.balls;
      }
      bits.push(
        `${key}:${matches}m/${seasons[0] ?? "-"}-${seasons[seasons.length - 1] ?? "-"}(${ballsFaced}bf,${ballsBowled}bb)`
      );
    }
    console.log(`  ${p.name}: ${bits.join(" | ") || "no matching T20 record"}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
