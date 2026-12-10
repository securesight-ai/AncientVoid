import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import type { FabricStore } from "../application/ports.ts";
import { normalizeFabricProjectRecord, type FabricProjectRecord } from "../domain/project-runtime.ts";

/**
 * EPIC-P96 T96.4 / ADR-0143 / K7: Fabric-Projektzustand als Journal + Snapshot.
 * Vorbild DarkLedger / SwarmStore — append-before-effect, Restart-Replay.
 * Lage: `<root>/<projectId>/journal.jsonl` + `snapshot.json`.
 */

interface JournalLine {
  seq: number;
  at: string;
  op: "put";
  record: FabricProjectRecord;
}

interface SnapshotFile {
  appliedSeq: number;
  record: FabricProjectRecord;
}

export class FabricProjectStore implements FabricStore {
  readonly root: string;
  private readonly byId = new Map<string, { seq: number; record: FabricProjectRecord }>();
  readonly broken: string | null;

  constructor(root: string) {
    this.root = root;
    this.broken = null;
  }

  private projectDir(projectId: string): string {
    return resolve(this.root, projectId);
  }

  private journalPath(projectId: string): string {
    return resolve(this.projectDir(projectId), "journal.jsonl");
  }

  private snapshotPath(projectId: string): string {
    return resolve(this.projectDir(projectId), "snapshot.json");
  }

  /** Lädt ein Projekt (Snapshot + Journal-Nachlauf). Kaputter Schluss wird getrimmt. */
  load(projectId: string): FabricProjectRecord | null {
    if (this.broken) throw new Error(this.broken);
    const cached = this.byId.get(projectId);
    if (cached) return structuredClone(cached.record);

    const dir = this.projectDir(projectId);
    if (!existsSync(dir)) return null;

    let seq = 0;
    let record: FabricProjectRecord | null = null;
    const snapPath = this.snapshotPath(projectId);
    if (existsSync(snapPath)) {
      try {
        const snap = JSON.parse(readFileSync(snapPath, "utf8")) as SnapshotFile;
        if (snap.record?.project?.id === projectId && typeof snap.appliedSeq === "number") {
          seq = snap.appliedSeq;
          record = snap.record;
        }
      } catch {
        seq = 0;
        record = null;
      }
    }

    const jPath = this.journalPath(projectId);
    if (existsSync(jPath)) {
      const contents = readFileSync(jPath, "utf8");
      const lines = contents.split("\n");
      let validBytes = 0;
      for (const [i, line] of lines.entries()) {
        if (!line.trim()) continue;
        let entry: JournalLine;
        try {
          entry = JSON.parse(line) as JournalLine;
        } catch {
          if (i === lines.length - 1 && !contents.endsWith("\n")) {
            truncateSync(jPath, validBytes);
            break;
          }
          throw new Error(`Fabric-Journal beschädigt (${projectId}), Zeile ${i + 1}`);
        }
        if (typeof entry.seq !== "number" || entry.op !== "put" || !entry.record?.project?.id) {
          throw new Error(`Fabric-Journal: unbekannter Eintrag (${projectId}), Zeile ${i + 1}`);
        }
        validBytes += Buffer.byteLength(`${line}\n`);
        if (entry.seq <= seq) continue;
        record = entry.record;
        seq = entry.seq;
      }
    }

    if (!record) return null;
    record = normalizeFabricProjectRecord(record);
    this.byId.set(projectId, { seq, record });
    return structuredClone(record);
  }

  /** Projekt-IDs unter dem Root (Verzeichnisse mit Snapshot oder Journal). */
  listProjectIds(): string[] {
    if (this.broken) throw new Error(this.broken);
    if (!existsSync(this.root)) return [];
    const ids: string[] = [];
    for (const name of readdirSync(this.root, { withFileTypes: true })) {
      if (!name.isDirectory()) continue;
      const id = name.name;
      if (existsSync(this.snapshotPath(id)) || existsSync(this.journalPath(id))) ids.push(id);
    }
    return ids.sort();
  }

  /** Persistiert den kompletten Record (K7 put, append-before-effect). */
  put(record: FabricProjectRecord): void {
    if (this.broken) throw new Error(this.broken);
    const projectId = record.project.id;
    if (!this.byId.has(projectId)) this.load(projectId);
    const seq = (this.byId.get(projectId)?.seq ?? 0) + 1;
    const dir = this.projectDir(projectId);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const entry: JournalLine = { seq, at: record.updatedAt, op: "put", record };
    appendFileSync(this.journalPath(projectId), `${JSON.stringify(entry)}\n`, {
      mode: 0o600,
      flush: true,
    });
    const snap: SnapshotFile = { appliedSeq: seq, record };
    const tmp = resolve(dir, `.snapshot-${process.pid}-${seq}.tmp`);
    writeFileSync(tmp, JSON.stringify(snap), { mode: 0o600, flush: true });
    renameSync(tmp, this.snapshotPath(projectId));
    this.byId.set(projectId, { seq, record: structuredClone(record) });
  }

  /** Frischer Store auf demselben Root (Restart-Simulation). */
  reopen(): FabricProjectStore {
    return new FabricProjectStore(this.root);
  }
}
