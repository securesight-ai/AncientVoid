const ZOOM_KEY = "ancientvoid.pinch-zoom";

/**
 * Nutzerwunsch 2026-09-28: nie Fokus-Zoom beim Antippen, nie horizontales
 * Scrollen — aber Pinch-Zoom soll bleiben, wenn man ihn will. Der Schalter
 * lebt in den Einstellungen und schreibt die viewport-Meta um.
 */
export function pinchZoomAllowed(): boolean {
  return localStorage.getItem(ZOOM_KEY) !== "0";
}

export function applyPinchZoom(allowed: boolean): void {
  localStorage.setItem(ZOOM_KEY, allowed ? "1" : "0");
  const meta = document.querySelector('meta[name="viewport"]');
  if (!meta) return;
  // Nur die Zoom-Parameter ersetzen, den Rest bewahren (z. B.
  // interactive-widget=resizes-content aus der index.html — ADR-0087
  // Nachtrag 2026-11-28): sonst wirft jeder Zoom-Schalter sie still weg.
  const parts = (meta.getAttribute("content") ?? "width=device-width, initial-scale=1.0, viewport-fit=cover")
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !p.startsWith("maximum-scale") && !p.startsWith("user-scalable"));
  if (!allowed) parts.push("maximum-scale=1", "user-scalable=no");
  meta.setAttribute("content", parts.join(", "));
}
