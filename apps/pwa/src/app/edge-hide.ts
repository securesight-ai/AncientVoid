/**
 * EPIC-P128 T128.24: linker Rand (Seitenleiste, eingeklappte Sessionliste) blendet sich aus und kommt, wenn die Maus den
 * Fensterrand berührt (CSS in styles/71-edge-hide.css). Ab Werk aus, localStorage hält nur das ausdrückliche „1“.
 * Die Wahl gilt je Gerät und wirkt sofort, auch in anderen Fenstern dieses Browsers. Ohne Maus (Tablet) bleibt alles
 * sichtbar: dort gibt es kein Überfahren.
 */
const KEY = "ancientvoid.edgeHide";
const MOUSE = "(hover: hover) and (pointer: fine)";
const listeners = new Set<() => void>();

export function subscribeEdgeHide(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export const edgeHideOn = (): boolean => localStorage.getItem(KEY) === "1";

function paint(): void {
  document.documentElement.setAttribute("data-edge-hide", edgeHideOn() && matchMedia(MOUSE).matches ? "on" : "off");
  for (const fn of listeners) fn();
}

export function applyEdgeHide(on: boolean): void {
  if (on) localStorage.setItem(KEY, "1");
  else localStorage.removeItem(KEY);
  paint();
}

/** Vor dem ersten Zeichnen; danach folgt dieses Fenster dem Schalter der anderen. */
export function installEdgeHide(): void {
  paint();
  window.addEventListener("storage", (e) => {
    if (e.key === null || e.key === KEY) paint();
  });
  matchMedia(MOUSE).addEventListener("change", paint);
}
