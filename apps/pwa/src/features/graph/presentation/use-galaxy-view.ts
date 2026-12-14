import type { GraphGroup, GraphReport } from "@ancientvoid/contracts";
import { useEffect, useRef, useState } from "preact/hooks";
import type { GalaxyViewStore } from "../application/ports.ts";
import type { GalaxyLayout } from "../domain/galaxy-layout.ts";
import { ROOT_CATEGORY } from "../domain/galaxy-query.ts";
import { fitCircle, type Camera } from "../domain/galaxy-view.ts";
import type { MapSize } from "../domain/geometry.ts";

/** Kamera, Auswahl und Filter — je Ziel gemerkt. */
export function useGalaxyView({ store, target, report, layout, size }: { store: GalaxyViewStore; target: string; report: GraphReport | null; layout: GalaxyLayout | null; size: MapSize }) {
  const [viewTick, setViewTick] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [systemId, setSystemId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [twoHop, setTwoHop] = useState(false);
  const [groups, setGroups] = useState<GraphGroup[]>([]);
  // BUG-0232: aktive Kategorie-Filter (dynamisch aus dem Repo erkannt).
  const [cats, setCats] = useState<string[]>([]);
  const [deadOnly, setDeadOnly] = useState(false);
  const [errorOnly, setErrorOnly] = useState(false);
  const viewRef = useRef<Camera>({ scale: 1, tx: 0, ty: 0 });
  const fittedRef = useRef<object | null>(null);
  const persistReady = useRef(false);
  const skipSave = useRef(true);

  // Erste Ansicht je Datenstand: gespeicherte Kamera, sonst die ganze Galaxie.
  useEffect(() => {
    if (!layout || !report || size.w === 0 || size.h === 0 || fittedRef.current === report) return;
    fittedRef.current = report;
    const saved = store.load(target);
    const star = (path: string | null) => !!path && layout.stars.has(path);
    if (saved) {
      viewRef.current = saved.camera;
      setSelected(star(saved.selected) ? saved.selected : null);
      setSystemId(saved.system && layout.systems.some((s) => s.id === saved.system) ? saved.system : null);
      setTwoHop(saved.twoHop);
      setGroups(saved.groups);
      // BUG-0232: nur Kategorien restaurieren, die es im aktuellen Repo noch gibt — sonst dimmt ein Relikt alles.
      const present = new Set(report.nodes.map((n) => n.category ?? ROOT_CATEGORY));
      setCats(saved.cats.filter((c) => present.has(c)));
      setDeadOnly(saved.deadOnly);
      setErrorOnly(saved.errorOnly);
      skipSave.current = true;
    } else {
      viewRef.current = fitCircle(0, 0, layout.radius, size.w, size.h);
      skipSave.current = false;
    }
    persistReady.current = true;
    setViewTick((t) => t + 1);
  }, [layout, report, size.w, size.h, target]);

  useEffect(() => {
    if (!persistReady.current || !report) return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    store.save(target, { camera: viewRef.current, selected, system: systemId, twoHop, groups, cats, deadOnly, errorOnly });
  }, [viewTick, selected, systemId, twoHop, groups, cats, deadOnly, errorOnly, target, report]);

  return {
    viewRef, viewTick, setViewTick,
    selected, setSelected, systemId, setSystemId, twoHop, setTwoHop, groups, setGroups,
    cats, setCats, deadOnly, setDeadOnly, errorOnly, setErrorOnly,
  };
}

export type GalaxyViewModel = ReturnType<typeof useGalaxyView>;
