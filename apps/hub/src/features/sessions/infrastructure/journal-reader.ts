import { NormalizedEvent } from "@ancientvoid/contracts";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";

const SEQ_PREFIX = /^\{"seq":(\d+),/;
/** Abstand der Sprungmarken. 256 KB liest die Platte in etwa einer Millisekunde. */
const MARK_EVERY_BYTES = 256 * 1024;
const NEWLINE = 0x0a;

/** Alles vor `offset` trägt eine seq ≤ `maxSeq`. */
interface Mark {
  offset: number;
  maxSeq: number;
}

/**
 * Liest ein Ereignisjournal ab einer seq, ohne jedes Mal vorn anzufangen. Beim Lesen
 * entstehen Sprungmarken im Speicher; sie sind nur eine Abkürzung und gehen beim
 * Neustart verloren (K7: die Datei bleibt die einzige Wahrheit).
 *
 * Eine Marke nennt die **höchste** seq davor, nicht die letzte: Altbestand liegt
 * stellenweise unsortiert, und kein Ereignis darf durch den Sprung verschwinden.
 */
export class JournalReader {
  private readonly marks = new Map<string, { ino: number; list: Mark[] }>();

  /** Ereignisse mit seq > `afterSeq` in Dateireihenfolge; ungültige Zeilen entfallen. */
  async *after(path: string, afterSeq: number): AsyncGenerator<NormalizedEvent> {
    const file = await stat(path);
    let known = this.marks.get(path);
    // Ausgetauschte oder gekürzte Datei: die Marken gehören zu einem anderen Inhalt.
    if (!known || known.ino !== file.ino || (known.list.at(-1)?.offset ?? 0) > file.size) {
      known = { ino: file.ino, list: [] };
      this.marks.set(path, known);
    }
    const { list } = known;
    const from = list.findLast((mark) => mark.maxSeq <= afterSeq) ?? { offset: 0, maxSeq: 0 };
    let offset = from.offset;
    let maxSeq = from.maxSeq;
    let rest: Buffer | null = null;
    const input = createReadStream(path, { start: offset, highWaterMark: MARK_EVERY_BYTES });
    try {
      for await (const chunk of input as AsyncIterable<Buffer>) {
        const data: Buffer = rest ? Buffer.concat([rest, chunk]) : chunk;
        let start = 0;
        for (let end = data.indexOf(NEWLINE); end >= 0; end = data.indexOf(NEWLINE, start)) {
          const seq = seqOf(data, start);
          // Der Zeilenanfang nennt die seq: Altes wird ohne JSON und Schema übersprungen.
          if (seq === null || seq > afterSeq) {
            const event = parse(data.toString("utf8", start, end));
            if (event) {
              maxSeq = Math.max(maxSeq, event.seq);
              if (event.seq > afterSeq) yield event;
            }
          } else maxSeq = Math.max(maxSeq, seq);
          offset += end + 1 - start;
          start = end + 1;
          if (offset - (list.at(-1)?.offset ?? 0) >= MARK_EVERY_BYTES) list.push({ offset, maxSeq });
        }
        rest = start < data.length ? data.subarray(start) : null;
      }
      // Letzte Zeile ohne Zeilenende: lesen, aber keine Marke dahinter — sie wächst vielleicht noch.
      const event = rest ? parse(rest.toString("utf8")) : null;
      if (event && event.seq > afterSeq) yield event;
    } finally {
      input.destroy();
    }
  }

  forget(path: string): void {
    this.marks.delete(path);
  }
}

function seqOf(data: Buffer, start: number): number | null {
  const m = SEQ_PREFIX.exec(data.toString("latin1", start, start + 28));
  return m ? Number(m[1]) : null;
}

function parse(line: string): NormalizedEvent | null {
  if (!line.trim()) return null;
  try {
    const parsed = NormalizedEvent.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : null;
  } catch {
    return null; // torn write (kill -9) — line incomplete, skip
  }
}
