import type { ChatItem } from "./turns.ts";

export function itemFirstSeq(item: ChatItem): number {
  if (item.kind === "event") return item.event.seq;
  if (item.kind === "unknown") return item.firstSeq;
  if (item.kind !== "work") return item.seq;
  const first = item.entries[0];
  if (!first) return 0;
  return first.kind === "note" ? first.event.seq : Math.min(first.step.use?.seq ?? Infinity, first.step.result?.seq ?? Infinity);
}

export function itemLastSeq(item: ChatItem): number {
  if (item.kind === "event") return item.event.seq;
  if (item.kind === "unknown") return item.firstSeq + item.count - 1;
  if (item.kind !== "work") return item.seq;
  const last = item.entries.at(-1);
  if (!last) return 0;
  return last.kind === "note" ? last.event.seq : Math.max(last.step.use?.seq ?? 0, last.step.result?.seq ?? 0);
}

/** Wo ein Ereignis im Chat steht: `anchor` ist die `data-seq` seiner Zeile, `work` die Arbeit, die dafür offen sein muss. */
export interface Place {
  anchor: number;
  work: string | null;
  thinking: boolean;
}

export function placeOf(items: readonly ChatItem[], seq: number): Place | null {
  let inWork: Place | null = null;
  for (const item of items) {
    if (item.kind === "work") {
      for (const entry of item.entries) {
        if (entry.kind === "note" ? entry.event.seq === seq : entry.step.use?.seq === seq || entry.step.result?.seq === seq)
          inWork = { anchor: entry.kind === "note" ? seq : entry.step.key, work: item.key, thinking: entry.kind === "note" && entry.event.type === "thinking" };
      }
    } else if (item.kind === "unknown" ? item.firstSeq === seq : itemFirstSeq(item) === seq) return { anchor: seq, work: null, thinking: false };
  }
  return inWork;
}
