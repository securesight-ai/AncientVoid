import type { DesktopApp } from "@ancientvoid/contracts";
import type { AppEntry, DesktopAppEntry } from "./types.ts";

/**
 * EPIC-P125: aus Einträgen des Starters Einträge der Geräteliste. Eine Kennung wird nur einmal
 * übernommen; was schon in der Liste steht, bleibt, wie es ist — auch umbenannt oder ausblendet.
 */
export function takeOverApps(
  entries: readonly AppEntry[],
  apps: readonly DesktopApp[],
  picked: readonly string[],
  deps: { newId: () => string; iconOf: (kind: DesktopApp["kind"]) => string },
): DesktopAppEntry[] {
  const present = new Set(entries.flatMap((entry) => (entry.kind === "desktop" ? [entry.desktopId] : [])));
  return apps
    .filter((app) => picked.includes(app.id) && !present.has(app.id))
    .map((app) => ({ id: deps.newId(), name: (app.name.trim() || app.id).slice(0, 64), icon: deps.iconOf(app.kind), visible: true, kind: "desktop", desktopId: app.id }));
}
