import type { GraphReport } from "@ancientvoid/contracts";
import { useEffect, useRef } from "preact/hooks";
import { systemLabel, type GalaxyLayout } from "../domain/galaxy-layout.ts";
import { backingScale, baseName, detailLevel, placeLabels, type Camera, type LabelCandidate, type PlacedLabel } from "../domain/galaxy-view.ts";
import { hashOf, isDimmed, type MapFocus, type MapGeometry, type MapSize } from "../domain/geometry.ts";
import { paintLabels, paintLinks, paintNebulae, paintSelectionEdges, paintSelectionRing, paintStars, type Paint } from "./map-paint.ts";
import { createPulses } from "./map-pulses.ts";
import { mapTheme, uiZoom } from "./map-theme.ts";

/** Über diesem gleitenden Mittel (ms pro Bild) schaltet die Karte sichtbar auf die vereinfachte Darstellung. */
const FRAME_BUDGET_MS = 16;
const LABEL_FONT_PX = 11;

/** Schätzung statt measureText — pro Bild hunderte Namen, und die Schrift ist schmal genug. */
const textWidth = (text: string, px: number) => text.length * px * 0.58;

export interface MapRendererInput {
  canvasRef: { current: HTMLCanvasElement | null };
  viewRef: { current: Camera };
  focusRef: { current: MapFocus };
  layout: GalaxyLayout | null;
  report: GraphReport | null;
  geo: MapGeometry | null;
  size: MapSize;
  motionOn: boolean;
  colorsTick: number;
  errorByPath: ReadonlyMap<string, number>;
  onSimplified: () => void;
}

/** Zeichnet die Galaxie; liefert einen Ref zum Neuzeichnen ohne Animation. */
export function useMapRenderer({ canvasRef, viewRef, focusRef, layout, report, geo, size, motionOn, colorsTick, errorByPath, onSimplified }: MapRendererInput) {
  const drawRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !layout || !report || !geo) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const nodes = report.nodes;
    const { xs, ys, radii, core } = geo;
    const w = size.w;
    const h = size.h;
    // BUG-0231: Backing-Store in Gerätepixeln × UI-Zoom — sonst zeichnet die Karte
    // bei erhöhtem UI-Zoom hochskaliert und wirkt unscharf.
    const dpr = backingScale(window.devicePixelRatio || 1, uiZoom());
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const theme = mapTheme();

    // Puls-Phasen deterministisch aus dem Pfad — kein Flackern bei Neulayout.
    const phases = new Float32Array(nodes.length);
    const speeds = new Float32Array(nodes.length);
    for (let i = 0; i < nodes.length; i++) {
      const hash = hashOf(nodes[i].path);
      phases[i] = ((hash % 997) / 997) * Math.PI * 2;
      speeds[i] = 0.5 + ((hash >>> 10) % 997) / 997; // 0.5–1.5
    }
    const errIdx = new Set<number>();
    for (let i = 0; i < nodes.length; i++) if (errorByPath.has(nodes[i].path)) errIdx.add(i);
    const paintPulses = createPulses(report.edges.length, () => focusRef.current.selected);
    let frameMs = 0;
    let slow = false;
    // Namen nur neu platzieren, wenn sich die Kamera bewegt hat.
    let labelKey = "";
    let labels: PlacedLabel[] = [];

    const placeFor = (cam: Camera, detail: ReturnType<typeof detailLevel>, inView: (i: number) => boolean) => {
      const key = `${cam.scale}:${cam.tx}:${cam.ty}:${detail}`;
      if (key === labelKey) return labels;
      labelKey = key;
      const candidates: LabelCandidate[] = [];
      const sx = (x: number) => x * cam.scale + cam.tx;
      const sy = (y: number) => y * cam.scale + cam.ty;
      for (const s of layout.systems) {
        const top = sy(s.y - s.radius) - 4;
        candidates.push({ text: `${systemLabel(s.id)} (${s.files.length})`, x: sx(s.x), y: detail === "far" ? sy(s.y) - 8 : top, priority: 1e9 + s.files.length });
      }
      if (detail !== "far") {
        for (let i = 0; i < nodes.length; i++) {
          if (!inView(i)) continue;
          // mittel: nur Kernsterne beschriften, nah: alle sichtbaren.
          if (detail === "mid" && !core[i]) continue;
          candidates.push({ text: baseName(nodes[i].path), x: sx(xs[i]), y: sy(ys[i]) - radii[i] * cam.scale - 3, priority: nodes[i].in + nodes[i].out });
        }
      }
      labels = placeLabels(candidates, (t) => textWidth(t, LABEL_FONT_PX), LABEL_FONT_PX + 2);
      return labels;
    };

    const draw = (now: number | null) => {
      const t0 = performance.now();
      const cam = viewRef.current;
      const { scale, tx, ty } = cam;
      const detail = slow ? "far" : detailLevel(scale);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * tx, dpr * ty);
      // Viewport in Weltkoordinaten (plus Rand) — Cull vor dem Zeichnen.
      const pad = 20 / scale;
      const box = { x0: -tx / scale - pad, y0: -ty / scale - pad, x1: (w - tx) / scale + pad, y1: (h - ty) / scale + pad };
      const inView = (i: number) => xs[i] >= box.x0 && xs[i] <= box.x1 && ys[i] >= box.y0 && ys[i] <= box.y1;
      const paint: Paint = { ctx, report, layout, geo, theme, detail, scale, px: 1 / scale, box, inView };
      const fade = (i: number, alpha: number) => (nodes[i] && isDimmed(focusRef.current, nodes[i], layout, errIdx.has(i)) ? alpha * 0.15 : alpha);
      const sel = focusRef.current.selected;
      const animate = now !== null && motionOn && !slow;

      paintNebulae(paint);
      paintLinks(paint);
      paintSelectionEdges(paint, sel);
      paintStars(paint, errIdx, fade, animate ? { now, speeds, phases } : null);
      if (animate && detail !== "far") paintPulses(paint, now);
      paintSelectionRing(paint, sel);
      // Namen in Bildschirmkoordinaten — gleich groß bei jedem Zoom, nie überdeckt.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintLabels(ctx, placeFor(cam, detail, inView), theme);

      // Leistungsdeckel: gleitendes Mittel, Umschalten sichtbar statt still ruckeln.
      frameMs = frameMs * 0.9 + (performance.now() - t0) * 0.1;
      if (!slow && now !== null && frameMs > FRAME_BUDGET_MS) {
        slow = true;
        onSimplified();
      }
    };
    drawRef.current = () => draw(null);

    let raf = 0;
    let running = false;
    const frame = (now: number) => {
      draw(now);
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (running || !motionOn || document.hidden) return;
      running = true;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      if (!running) return;
      running = false;
      cancelAnimationFrame(raf);
    };
    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };
    if (motionOn) {
      start();
      document.addEventListener("visibilitychange", onVisibility);
    } else {
      draw(null);
    }
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
      drawRef.current = null;
    };
  }, [layout, report, geo, size.w, size.h, motionOn, colorsTick, errorByPath]);
  return drawRef;
}
