"use client";

import { useLayoutEffect, type ReactNode } from "react";
import { hydrateSeasonCatalog, type SeasonCatalog } from "@/lib/season/catalog";

/**
 * Puts the database roster into the season catalog before any child renders.
 * Manager Mode reads teams, players and ratings from this catalog only.
 */
export function SeasonCatalogProvider({
  catalog,
  children,
}: {
  catalog: SeasonCatalog;
  children: ReactNode;
}) {
  hydrateSeasonCatalog(catalog);
  useLayoutEffect(() => {
    hydrateSeasonCatalog(catalog);
  }, [catalog]);
  return children;
}
