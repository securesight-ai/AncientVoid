import { parseTrials, type Result } from "../domain/harness-ranking.ts";

const cacheSlot = "ancientvoid.harness-results.v1";
type Snapshot = { rows: Result[]; date: string; source: string };

export function readSnapshot(): Snapshot | null {
  try {
    const data = JSON.parse(localStorage.getItem(cacheSlot) ?? "null") as Snapshot | null;
    return Array.isArray(data?.rows) ? data : null;
  } catch {
    return null;
  }
}

export async function importSnapshot(file: File): Promise<Snapshot> {
  const max = 128 * 1024 * 1024;
  if (file.size > max) throw new Error("size");
  const stream = file.name.endsWith(".gz") ? file.stream().pipeThrough(new DecompressionStream("gzip")) : file.stream();
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "", size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new Error("size");
    }
    text += decoder.decode(value, { stream: true });
  }
  const rows = parseTrials(text + decoder.decode());
  const snapshot = { rows, date: new Date().toISOString(), source: file.name };
  localStorage.setItem(cacheSlot, JSON.stringify(snapshot));
  return snapshot;
}
