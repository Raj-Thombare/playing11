"use client";

import { useState } from "react";
import { PURSE } from "@/data/teams";
import { AUCTION_DATA } from "@/lib/auctionGame/data";
import {
  MAIN_ROUND_LAST_LOT,
  MAX_OVERSEAS,
  MAX_SQUAD,
  MIN_RESERVE_PER_NEEDED_SLOT,
  MIN_SQUAD,
  OVERSEAS_PAY_CAP,
} from "@/lib/auctionGame/types";

interface Fact {
  label: string;
  value: string;
}

const GROUPS: { key: string; title: string; tone: string; facts: Fact[] }[] = [
  {
    key: "official",
    title: "Official",
    tone: "#f6cc1b",
    facts: [
      { label: "Purse", value: `₹${PURSE} Cr per franchise` },
      { label: "Squad limit", value: `${MAX_SQUAD} players` },
      { label: "Overseas limit", value: `${MAX_OVERSEAS} players` },
      { label: "Player list", value: `${AUCTION_DATA.meta.totalLots} unsold players (68 sold at the 16 Dec 2026 auction removed)` },
      { label: "Sets", value: `${AUCTION_DATA.meta.totalSets} official sets` },
      { label: "Base prices", value: "Official reserve prices, ₹30 L – ₹2 Cr" },
      { label: "Auction date", value: "16 Dec 2026" },
      { label: "Franchises", value: "10 teams" },
      { label: "Squads dated", value: "16 Dec 2026 auction complete (68 players sold, ₹223.25 Cr)" },
    ],
  },
  {
    key: "reported",
    title: "Reported — not official",
    tone: "#ffc75a",
    facts: [
      { label: "Accelerated round", value: `Starts after player ${MAIN_ROUND_LAST_LOT}` },
      { label: "Overseas pay limit", value: "₹18 Cr cap reported for 2027" },
    ],
  },
  {
    key: "earlier",
    title: "From earlier auctions",
    tone: "#9cc3ff",
    facts: [
      { label: "Minimum squad", value: `${MIN_SQUAD} players` },
      {
        label: "Bid steps",
        value: "₹5 L below ₹1 Cr · ₹10 L from ₹1–2 Cr · ₹20 L above ₹2 Cr",
      },
    ],
  },
  {
    key: "game",
    title: "This game only",
    tone: "#8fd694",
    facts: [
      { label: "Fast mode", value: "Calls only CPU-wanted or user-starred players" },
      { label: "CPU teams", value: "9 computer bidders plus you" },
      { label: "Starting point", value: "Retention-deadline purse and squad — 16 Dec 2026 auction buys rewound" },
      {
        label: "List order inside a set",
        value: "Base price descending, then name — official intra-set order is not available",
      },
      {
        label: "Ratings",
        value:
          `1–100 OVR from cricket records only · ${AUCTION_DATA.meta.ratingCounts["career-record"]} career records · ` +
          `${AUCTION_DATA.meta.ratingCounts["ipl-only"]} IPL-only · ${AUCTION_DATA.meta.ratingCounts["role-baseline"]} role baselines`,
      },
      {
        label: "Minimum-squad reserve",
        value: `₹${MIN_RESERVE_PER_NEEDED_SLOT} L kept for every slot needed to reach ${MIN_SQUAD}`,
      },
      { label: "Final round", value: "Unsold players can be recalled once" },
      { label: "Overseas charge", value: "Purse is charged at most ₹18 Cr for an overseas buy" },
    ],
  },
];

export function AboutDataPanel({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className="plate overflow-hidden" aria-label="About this auction game and its data">
      <details
        open={open}
        onToggle={(e) => setOpen(e.currentTarget.open)}
        className="group">
        <summary
          className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3"
          style={{ fontFamily: "var(--font-cond)" }}>
          <span className="text-sm font-bold uppercase tracking-[0.18em] text-white/70">
            About &amp; data — where each fact comes from
          </span>
          <span className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-white/35">
            {open ? "Hide" : "Show"}
            <span aria-hidden className="transition-transform group-open:rotate-180">▾</span>
          </span>
        </summary>

        <div className="grid gap-3 border-t border-white/10 p-4 sm:grid-cols-2">
          {GROUPS.map((group) => (
            <div key={group.key} className="rounded-lg border border-white/10 bg-black/20 p-3">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: group.tone }}
                  aria-hidden
                />
                <h3
                  className="text-[11px] font-bold uppercase tracking-[0.16em]"
                  style={{ fontFamily: "var(--font-cond)", color: group.tone }}>
                  {group.title}
                </h3>
              </div>
              <dl className="mt-2 space-y-1.5">
                {group.facts.map((fact) => (
                  <div key={fact.label} className="text-[11px] leading-snug">
                    <dt className="font-bold uppercase tracking-wider text-white/55">{fact.label}</dt>
                    <dd className="text-white/65">{fact.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>

        <p className="border-t border-white/10 px-4 py-3 text-[10px] leading-relaxed text-white/35">
          Player names, roles, countries, capped/uncapped status, sets and base prices come from the app’s
          official-list data. Ratings and the intra-set lot order are game-defined. The “Reported” and “This game
          only” labels are not claims of official rules. Unofficial fan project — CPU bids are gameplay, not
          predictions.
        </p>
      </details>
    </section>
  );
}
