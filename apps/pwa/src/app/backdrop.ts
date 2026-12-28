/**
 * EPIC-P128 T128.15: Würfel und Farbverlauf hinter der ganzen App (CSS in styles/67-backdrop.css), einzeln abschaltbar.
 * Beide sind ab Werk an, localStorage hält nur das ausdrückliche „0“. Die Wahl gilt je Gerät und wirkt sofort,
 * auch in anderen Fenstern dieses Browsers.
 */
export type BackdropPart = "cube" | "gradient";

const BACKDROP_KEYS: Record<BackdropPart, string> = { cube: "ancientvoid.bgCube", gradient: "ancientvoid.bgGradient" };
const PARTS = Object.keys(BACKDROP_KEYS) as BackdropPart[];
const listeners = new Set<() => void>();

export function subscribeBackdrop(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

export function backdropOn(part: BackdropPart): boolean {
  return localStorage.getItem(BACKDROP_KEYS[part]) !== "0";
}

function paint(): void {
  for (const part of PARTS) document.documentElement.setAttribute(`data-bg-${part}`, backdropOn(part) ? "on" : "off");
  for (const fn of listeners) fn();
}

export function applyBackdrop(part: BackdropPart, on: boolean): void {
  if (on) localStorage.removeItem(BACKDROP_KEYS[part]);
  else localStorage.setItem(BACKDROP_KEYS[part], "0");
  paint();
}

/** Vor dem ersten Zeichnen; danach folgt dieses Fenster den Schaltern der anderen. */
export function installBackdrop(): void {
  paint();
  window.addEventListener("storage", (e) => {
    if (e.key === null || Object.values(BACKDROP_KEYS).includes(e.key)) paint();
  });
}
