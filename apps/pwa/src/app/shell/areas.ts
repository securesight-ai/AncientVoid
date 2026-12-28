import type { ListPage } from "../route.ts";

/** Sessions sind eine gruppierte Ansicht des Dashboards. Konto bleibt separat. Apps (EPIC-P115) sind der
 *  letzte Bereich: Seine Einträge kommen aus der Geräteliste, nicht aus dem Katalog, daher ohne Seite hier. */
export const AREAS = ["start", "sessions", "agents", "knowledge", "system", "apps"] as const;
export type Area = typeof AREAS[number] | "account";
type Destination = Exclude<ListPage, "new" | "approvals">;

const pages = {
  dashboard: "start",
  swarms: "agents",
  fabric: "agents",
  automationen: "agents",
  vault: "knowledge",
  media: "knowledge",
  analyse: "knowledge",
  mockups: "knowledge",
  statistics: "system",
  terminal: "system",
  pentest: "system",
  releasenotes: "system",
  status: "system",
  pc: "system",
  netz: "system",
  settings: "account",
} satisfies Record<Destination, Area>;

export function pagesOf(area: Area): Destination[] {
  return (Object.keys(pages) as Destination[]).filter((page) => pages[page] === area);
}
