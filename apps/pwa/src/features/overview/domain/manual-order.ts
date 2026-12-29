/**
 * Overview — the order a person set by hand.
 *
 * Sorting takes the saved places first, everything unknown keeps its turn behind them. Moving one
 * entry in front of another is the same rule the other way round: pull it out, put it back at the
 * target. Pure, so the rule is verifiable without a browser.
 */
export function applyOrder<T>(list: readonly T[], stored: readonly string[], keyOf: (item: T) => string): T[] {
  if (stored.length === 0) return [...list];
  const rank = new Map(stored.map((key, place) => [key, place]));
  return [...list].sort((a, b) => (rank.get(keyOf(a)) ?? Number.MAX_SAFE_INTEGER) - (rank.get(keyOf(b)) ?? Number.MAX_SAFE_INTEGER));
}

export function movedOrder(places: readonly string[], dragged: string, target: string): string[] {
  if (dragged === "" || dragged === target) return [...places];
  const next = [...places];
  const from = next.indexOf(dragged);
  if (from === -1) return next;
  next.splice(from, 1);
  const before = next.indexOf(target);
  next.splice(before === -1 ? next.length : before, 0, dragged);
  return next;
}
