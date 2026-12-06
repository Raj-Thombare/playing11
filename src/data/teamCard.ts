/**
 * Official iplt20.com team-card artwork coordinates + name-bar theme.
 *
 * Scraped from https://www.iplt20.com/teams (each card = team bg art +
 * centered logo + wave + solid name bar). Shared by:
 *   - scripts/seed-team-cards.ts → downloads the 3 SVGs per team into the
 *     `team_assets` table (served by /api/team-card)
 *   - HomeView → wave fill + name-bar colors for the card chrome
 */

export interface TeamCardTheme {
  /** iplt20 internal team id (CDN folder under static/teams/) */
  iplId: number;
  /** filename prefix of the bg art (e.g. `pk` for Punjab Kings) */
  prefix: string;
  /** name-bar background = wave fill = bg-art accent */
  bar: string;
  /** name-bar text colour */
  ink: string;
}

export const TEAM_CARD: Record<string, TeamCardTheme> = {
  MI: { iplId: 1854, prefix: "mi", bar: "#EDCE83", ink: "#000000" },
  CSK: { iplId: 1622, prefix: "csk", bar: "#0668B3", ink: "#FFFFFF" },
  RCB: { iplId: 2138, prefix: "rcb", bar: "#001F61", ink: "#FFFFFF" },
  KKR: { iplId: 1873, prefix: "kkr", bar: "#F2C028", ink: "#000000" },
  DC: { iplId: 1396, prefix: "dc", bar: "#F04945", ink: "#FFFFFF" },
  PBKS: { iplId: 2040, prefix: "pk", bar: "#FFDEAD", ink: "#000000" },
  RR: { iplId: 1558, prefix: "rr", bar: "#26235E", ink: "#FFFFFF" },
  SRH: { iplId: 1153, prefix: "srh", bar: "#FF7D19", ink: "#000000" },
  GT: { iplId: 2879, prefix: "gt", bar: "#BD9E5E", ink: "#000000" },
  LSG: { iplId: 2880, prefix: "lsg", bar: "#F1A348", ink: "#000000" },
};

/** the wave path sitting between the card art and the name bar (official markup) */
export const CARD_WAVE_PATH =
  "M332 30H0V20.9021C33.4819 24.2096 70.6964 26.0532 109.898 26.0532C133.191 26.0532 155.782 25.4006 177.306 24.1787C202.38 23.1937 226.123 21.0574 247.781 17.6844C281.566 13.2203 310.379 7.16568 332 0V30Z";
