"use client";

import type { NewsItem } from "@/lib/season/types";
import { Chip } from "./shared";

const NEWS_TONE: Record<
  NewsItem["kind"],
  "gold" | "green" | "red" | "blue" | "purple"
> = {
  result: "blue",
  injury: "red",
  season: "gold",
  playoff: "purple",
  award: "green",
};

export function newsTargetLabel(item: NewsItem): string {
  if (item.fixtureId) return "Open fixture";
  if (item.playerId) return "Open player";
  if (item.kind === "playoff") return "Open table";
  if (item.kind === "award") return "Open leaders";
  return "Open";
}

export function NewsList({
  items,
  onOpen,
}: {
  items: NewsItem[];
  onOpen?: (item: NewsItem) => void;
}) {
  if (items.length === 0) {
    return <p className='sn-hint'>No dugout news yet.</p>;
  }
  return (
    <ul className='sn-news-list'>
      {items.map((n) => {
        const clickable = !!onOpen;
        const body = (
          <>
            <Chip tone={NEWS_TONE[n.kind]}>{n.kind}</Chip>
            <p>{n.text}</p>
            {clickable && (
              <span className='sn-news-go'>{newsTargetLabel(n)} →</span>
            )}
          </>
        );
        return (
          <li key={n.id} className={`sn-news-item ${clickable ? "is-link" : ""}`}>
            {clickable ? (
              <button
                type='button'
                className='sn-news-btn'
                onClick={() => onOpen(n)}>
                {body}
              </button>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}
