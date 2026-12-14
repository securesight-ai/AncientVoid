import type { GraphGroup, GraphReport } from "@ancientvoid/contracts";
import { useRef, useState } from "preact/hooks";
import { pinchStep, zoomAt, type Camera } from "../domain/galaxy-view.ts";
import { hitTest, type MapGeometry } from "../domain/geometry.ts";

/** Zeiger auf der Karte: Zoomen, Schwenken, Pinch, Hover und Klick auf einen Stern. */
export function useMapPointer({ report, geo, canvasRef, viewRef, drawRef, setViewTick, stopFlight, openPath }: {
  report: GraphReport | null;
  geo: MapGeometry | null;
  canvasRef: { current: HTMLCanvasElement | null };
  viewRef: { current: Camera };
  drawRef: { current: (() => void) | null };
  setViewTick: (next: (t: number) => number) => void;
  stopFlight: () => void;
  openPath: (path: string) => void;
}) {
  const [hover, setHover] = useState<{ path: string; group: GraphGroup; in: number; out: number; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const hoverRef = useRef<string | null>(null);
  const hitAt = (mx: number, my: number) => (report && geo ? hitTest(report, geo, viewRef.current, mx, my) : -1);

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas || !report) return;
    stopFlight();
    const rect = canvas.getBoundingClientRect();
    const v = viewRef.current;
    viewRef.current = zoomAt(v, e.clientX - rect.left, e.clientY - rect.top, v.scale * Math.exp(-e.deltaY * 0.0015));
    drawRef.current?.();
    setViewTick((t) => t + 1);
  };

  const dragRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  // BUG-0231: aktive Zeiger für Pinch (zwei Finger = Zoom + Schwenk um den Mittelpunkt).
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number; mx: number; my: number } | null>(null);
  const pinchGeom = () => {
    const [a, b] = [...pointersRef.current.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };
  // Nach einem Pan darf der browser-eigene Klick auf dem Stern-Knopf nicht mehr als Auswahl zählen.
  const suppressClickRef = useRef(false);
  const onPointerDown = (e: PointerEvent) => {
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      pinchRef.current = pinchGeom();
      if (dragRef.current) dragRef.current.moved = true;
      return;
    }
    // BUG-0229: Capture nur außerhalb der Treffer-Knöpfe — sonst schluckt sie der Wrap-Klick.
    if (!(e.target as Element).closest?.("button")) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    stopFlight();
    dragRef.current = { x: e.clientX, y: e.clientY, moved: false };
    suppressClickRef.current = false;
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent) => {
    const canvas = canvasRef.current;
    if (!canvas || !report) return;
    if (pointersRef.current.has(e.pointerId)) pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // BUG-0231: zwei Zeiger = Pinch — Zoom um den Mittelpunkt, Schwenk um dessen Bewegung.
    if (pointersRef.current.size >= 2) {
      const geom = pinchGeom();
      if (pinchRef.current) {
        viewRef.current = pinchStep(viewRef.current, pinchRef.current, geom);
        drawRef.current?.();
      }
      pinchRef.current = geom;
      if (dragRef.current) dragRef.current.moved = true;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const drag = dragRef.current;
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      if (drag.moved) {
        const v = viewRef.current;
        viewRef.current = { scale: v.scale, tx: v.tx + dx, ty: v.ty + dy };
        drag.x = e.clientX;
        drag.y = e.clientY;
        drawRef.current?.();
      }
      return;
    }
    const idx = hitAt(e.clientX - rect.left, e.clientY - rect.top);
    if (idx >= 0) {
      const n = report.nodes[idx];
      hoverRef.current = n.path;
      setHover({ path: n.path, group: n.group, in: n.in, out: n.out, x: e.clientX - rect.left, y: e.clientY - rect.top });
    } else if (hoverRef.current !== null) {
      hoverRef.current = null;
      setHover(null);
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    pointersRef.current.delete(e.pointerId);
    pinchRef.current = null;
    if (pointersRef.current.size === 1) {
      // Pinch wird Ein-Finger-Pan: Anker auf den verbleibenden Finger, ohne Klick.
      const [p] = [...pointersRef.current.values()];
      dragRef.current = { x: p.x, y: p.y, moved: true };
      return;
    }
    const drag = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    if (drag?.moved) setViewTick((t) => t + 1);
    suppressClickRef.current = drag?.moved === true;
    if (!drag || drag.moved || !report) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const idx = hitAt(e.clientX - rect.left, e.clientY - rect.top);
    if (idx >= 0) openPath(report.nodes[idx].path);
  };
  const onPointerLeave = () => {
    hoverRef.current = null;
    setHover(null);
    // Drag ohne Capture (Start auf einem Treffer-Knopf): beim Verlassen der Fläche sauber enden.
    if (dragRef.current) {
      dragRef.current = null;
      setDragging(false);
    }
  };

  return { hover, dragging, suppressClickRef, handlers: { onWheel, onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onPointerLeave } };
}
