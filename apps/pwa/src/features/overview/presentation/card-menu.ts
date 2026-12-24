/**
 * EPIC-P123 T123.5: das Menü einer Karte öffnet nach oben. Bei einer Karte am oberen Rand der Liste
 * schnitt das die ersten Einträge an der Listenkante ab — „Repo-Graph“ war am Handy nicht mehr erreichbar.
 * Nach unten öffnet es, wenn unter dem Knopf bis zur Kante der scrollenden Liste mehr Platz ist als darüber.
 */
export function cardMenuOpensBelow(button: HTMLElement | null): boolean {
  // Ohne gemessenes Layout (Mini-DOM der Unit-Tests) bleibt die Richtung: nach oben.
  if (!button || typeof button.getBoundingClientRect !== "function") return false;
  const bounds = button.getBoundingClientRect();
  let top = 0;
  let bottom = window.innerHeight;
  for (let parent = button.parentElement; parent; parent = parent.parentElement) {
    if (!/^(hidden|clip|auto|scroll)$/.test(getComputedStyle(parent).overflowY)) continue;
    const rect = parent.getBoundingClientRect();
    top = Math.max(top, rect.top);
    bottom = Math.min(bottom, rect.bottom);
  }
  return bottom - bounds.bottom > bounds.top - top;
}
