import { loopBadge, type LoopView } from "../domain/loop-view.ts";

/** Kopf-Abzeichen der Session: Loop, Name, Betriebsart — Störung und Halt fallen sofort auf. */
export function LoopBadge({ adapter, view, parked = false }: { adapter: string; view: LoopView; parked?: boolean }) {
  const badge = loopBadge(adapter, parked ? { ...view, paused: true } : view);
  return <span class={`loop-badge ${badge.tone}`}>{badge.text}</span>;
}
