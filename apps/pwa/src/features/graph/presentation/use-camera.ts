import { useEffect, useRef } from "preact/hooks";
import type { GalaxyLayout } from "../domain/galaxy-layout.ts";
import { FLIGHT_MS, fitCircle, flightAt, type Camera } from "../domain/galaxy-view.ts";
import type { MapSize } from "../domain/geometry.ts";
import type { GalaxyViewModel } from "./use-galaxy-view.ts";

/** Flüge der Kamera: alles zeigen, Datei anwählen, System betreten und verlassen. */
export function useCamera({ view, layout, size, motionOn, drawRef, onSheetLine, onOpenFile }: {
  view: GalaxyViewModel;
  layout: GalaxyLayout | null;
  size: MapSize;
  motionOn: boolean;
  drawRef: { current: (() => void) | null };
  onSheetLine: () => void;
  onOpenFile: (path: string) => void;
}) {
  const { viewRef, setViewTick, setSelected, setSystemId } = view;
  const flightRef = useRef(0);
  const stopFlight = () => cancelAnimationFrame(flightRef.current);
  useEffect(() => stopFlight, []);

  /** Kamera fliegt zum Ziel; ohne Motion springt sie. */
  const flyTo = (to: Camera) => {
    cancelAnimationFrame(flightRef.current);
    const from = { ...viewRef.current };
    if (!motionOn) {
      viewRef.current = to;
      drawRef.current?.();
      setViewTick((t) => t + 1);
      return;
    }
    const t0 = performance.now();
    const step = (now: number) => {
      const t = (now - t0) / FLIGHT_MS;
      viewRef.current = flightAt(from, to, t, size.w, size.h);
      if (t < 1) flightRef.current = requestAnimationFrame(step);
      else setViewTick((v) => v + 1);
    };
    flightRef.current = requestAnimationFrame(step);
  };
  const fitAll = () => {
    setSystemId(null);
    if (layout && size.w > 0) flyTo(fitCircle(0, 0, layout.radius, size.w, size.h));
  };
  const selectPath = (path: string) => {
    setSelected(path);
    onSheetLine();
    const star = layout?.stars.get(path);
    if (!star || size.w === 0) return;
    const scale = Math.max(viewRef.current.scale, 1.2);
    flyTo({ scale, tx: size.w / 2 - star.x * scale, ty: size.h / 2 - star.y * scale });
  };
  /** BUG-0233: Datei anklicken heißt anschauen — Auswahl plus Viewer/Editor. */
  const openPath = (path: string) => {
    selectPath(path);
    onOpenFile(path);
  };
  const enterSystem = (id: string) => {
    const s = layout?.systems.find((x) => x.id === id);
    if (!s || size.w === 0) return;
    setSystemId(id);
    setSelected(null);
    flyTo(fitCircle(s.x, s.y, s.radius, size.w, size.h));
  };
  const exitSystem = () => {
    setSystemId(null);
    fitAll();
  };

  return { stopFlight, fitAll, selectPath, openPath, enterSystem, exitSystem };
}
