import type { GraphReport } from "@ancientvoid/contracts";
import type { GalaxyLayout } from "../domain/galaxy-layout.ts";
import { neighborInDirection, type Compass } from "../domain/galaxy-query.ts";

/** Tastatur der Karte: Suche, Zurück, Öffnen und Nachbarsterne. */
export function graphKeys({ report, layout, selected, systemId, narrow, sheet, full, searchRef, setSheet, setSelected, setFull, exitSystem, selectPath, onOpenFile }: {
  report: GraphReport | null;
  layout: GalaxyLayout | null;
  selected: string | null;
  systemId: string | null;
  narrow: boolean;
  sheet: "line" | "open";
  full: boolean;
  searchRef: { current: HTMLInputElement | null };
  setSheet: (next: "line" | "open") => void;
  setSelected: (next: string | null) => void;
  setFull: (next: boolean) => void;
  exitSystem: () => void;
  selectPath: (path: string) => void;
  onOpenFile: (path: string) => void;
}) {
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") {
      if (e.key === "Escape") (e.target as HTMLElement).blur();
      return;
    }
    if (e.key === "/") {
      e.preventDefault();
      searchRef.current?.focus();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (narrow && sheet === "open") setSheet("line");
      else if (selected) setSelected(null);
      else if (systemId) exitSystem();
      else if (full) setFull(false);
      return;
    }
    if (e.key === "Enter" && selected && e.target === e.currentTarget) {
      e.preventDefault();
      onOpenFile(selected);
      return;
    }
    const arrow: Record<string, Compass> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down" };
    const dir = arrow[e.key];
    if (dir && selected && report && layout) {
      e.preventDefault();
      const next = neighborInDirection(selected, report.edges, (p) => {
        const s = layout.stars.get(p);
        return s ? { x: s.x, y: s.y } : undefined;
      }, dir);
      if (next) selectPath(next);
    }
  };
  return onKey;
}
