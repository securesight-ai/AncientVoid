import { join } from "node:path";
import {
  MAX_EVENT_PAYLOAD_BYTES,
  RoutingFeedback,
  RoutingRecord,
  secretGuard,
} from "@ancientvoid/contracts";
import type { RoutingJournalIo } from "./ports.ts";

/**
 * EPIC-P102 T102.4 (ADR-0159 §8): das Entscheidungs-Journal, `routing/journal.jsonl` unter dem
 * Hub-Datenverzeichnis. Nur angehängt: eine Zeile je Entscheidung, eine je Rückmeldung; die
 * letzte Rückmeldung gilt. Der Stand entsteht allein aus der Datei (K7).
 */

type NewRoutingRecord = Omit<RoutingRecord, "id" | "feedback">;

type JournalLine =
  | ({ op: "decision"; id: string } & NewRoutingRecord)
  | { op: "feedback"; id: string; feedback: RoutingFeedback };

export class RoutingJournal {
  private readonly dir: string;
  private readonly path: string;
  private readonly io: RoutingJournalIo;
  private readonly records = new Map<string, RoutingRecord>();
  /** Die Datei endet mitten in einer Zeile (Abbruch beim Schreiben). */
  private tornTail = false;
  /** Zeilen, die beim Laden nicht lesbar waren — gezählt, nie versteckt. */
  skippedLines = 0;

  constructor(dataDir: string, io: RoutingJournalIo) {
    this.dir = join(dataDir, "routing");
    this.path = join(this.dir, "journal.jsonl");
    this.io = io;
    this.replay();
  }

  list(): RoutingRecord[] {
    return [...this.records.values()];
  }

  /** Schreibt die Entscheidung und liefert die Kennung für die Rückmeldung. */
  record(input: NewRoutingRecord): string {
    const id = this.io.randomUUID();
    const record = RoutingRecord.parse(secretGuard.redactValue({ ...input, id, feedback: null }));
    const { feedback: _none, ...line } = record;
    this.append({ op: "decision", ...line });
    this.records.set(id, record);
    return id;
  }

  /** false = unbekannte Entscheidung, nichts geschrieben. */
  feedback(id: string, feedback: RoutingFeedback): boolean {
    const record = this.records.get(id);
    if (!record) return false;
    const parsed = RoutingFeedback.parse(feedback);
    this.append({ op: "feedback", id, feedback: parsed });
    this.records.set(id, { ...record, feedback: parsed });
    return true;
  }

  private append(line: JournalLine): void {
    const text = `${JSON.stringify(line)}\n`;
    if (Buffer.byteLength(text) > MAX_EVENT_PAYLOAD_BYTES) {
      throw new Error("Routing-Journalzeile überschreitet K5 (4 KiB)");
    }
    this.io.mkdirSync(this.dir);
    this.io.appendLine(this.path, this.tornTail ? `\n${text}` : text);
    this.tornTail = false;
  }

  private replay(): void {
    if (!this.io.existsSync(this.path)) return;
    const contents = this.io.readFileUtf8(this.path);
    this.tornTail = contents !== "" && !contents.endsWith("\n");
    for (const raw of contents.split("\n")) {
      if (raw.trim() !== "" && !this.apply(raw)) this.skippedLines++;
    }
  }

  private apply(raw: string): boolean {
    let line: JournalLine;
    try {
      line = JSON.parse(raw) as JournalLine;
    } catch {
      return false;
    }
    if (line?.op === "decision") {
      const { op: _op, ...rest } = line;
      const record = RoutingRecord.safeParse({ ...rest, feedback: null });
      if (record.success) this.records.set(record.data.id, record.data);
      return record.success;
    }
    if (line?.op !== "feedback") return false;
    const record = this.records.get(line.id);
    const feedback = RoutingFeedback.safeParse(line.feedback);
    if (!record || !feedback.success) return false;
    this.records.set(line.id, { ...record, feedback: feedback.data });
    return true;
  }
}
