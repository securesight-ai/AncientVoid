import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, truncateSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { FabricControlState, FabricControlStore } from "../application/ports.ts";
import type { MetricEvent } from "../domain/metrics.ts";

/**
 * EPIC-P96 T96.16 / K7: der Steuerzustand eines Fabric-Projekts (Grants, Budget-Reservierungen, Merge-Queue,
 * Evidence- und Capture-Status) als Journal + Snapshot, getrennt vom Projektdatensatz (`store.ts`).
 * Lage: `<root>/<projectId>/control.jsonl` + `control.json`. Append-before-effect: erst Journal, dann Snapshot.
 */

interface ControlLine {
  seq: number;
  at: string;
  state: FabricControlState;
}

const empty = (): FabricControlState => ({ admission: null, mergeQueue: [], evidence: [], intentDigest: null, dispatches: {}, capture: null });

export class FabricControlFileStore implements FabricControlStore {
  readonly root: string;
  private readonly cache = new Map<string, { seq: number; state: FabricControlState }>();

  constructor(root: string) {
    this.root = root;
  }

  private dir(projectId: string): string {
    return resolve(this.root, projectId);
  }

  load(projectId: string): FabricControlState {
    const cached = this.cache.get(projectId);
    if (cached) return structuredClone(cached.state);
    let seq = 0;
    let state: FabricControlState | null = null;
    const snapPath = resolve(this.dir(projectId), "control.json");
    if (existsSync(snapPath)) {
      try {
        const snap = JSON.parse(readFileSync(snapPath, "utf8")) as { appliedSeq?: number; state?: FabricControlState };
        if (typeof snap.appliedSeq === "number" && snap.state) {
          seq = snap.appliedSeq;
          state = snap.state;
        }
      } catch {
        seq = 0;
        state = null;
      }
    }
    const jPath = resolve(this.dir(projectId), "control.jsonl");
    if (existsSync(jPath)) {
      const contents = readFileSync(jPath, "utf8");
      const lines = contents.split("\n");
      let validBytes = 0;
      for (const [i, line] of lines.entries()) {
        if (!line.trim()) continue;
        let entry: ControlLine;
        try {
          entry = JSON.parse(line) as ControlLine;
        } catch {
          if (i === lines.length - 1 && !contents.endsWith("\n")) {
            truncateSync(jPath, validBytes);
            break;
          }
          throw new Error(`Fabric-Steuerjournal beschädigt (${projectId}), Zeile ${i + 1}`);
        }
        if (typeof entry.seq !== "number" || !entry.state) throw new Error(`Fabric-Steuerjournal: unbekannter Eintrag (${projectId}), Zeile ${i + 1}`);
        validBytes += Buffer.byteLength(`${line}\n`);
        if (entry.seq <= seq) continue;
        state = entry.state;
        seq = entry.seq;
      }
    }
    const loaded = { ...empty(), ...(state ?? {}) };
    this.cache.set(projectId, { seq, state: loaded });
    return structuredClone(loaded);
  }

  /** Ändert einen Teil des Zustands; geschrieben ist er, wenn die Methode zurückkehrt. */
  update(projectId: string, patch: Partial<FabricControlState>, at: string): void {
    const current = this.load(projectId);
    const state: FabricControlState = { ...current, ...structuredClone(patch) };
    const seq = (this.cache.get(projectId)?.seq ?? 0) + 1;
    const dir = this.dir(projectId);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const entry: ControlLine = { seq, at, state };
    appendFileSync(resolve(dir, "control.jsonl"), `${JSON.stringify(entry)}\n`, { mode: 0o600, flush: true });
    const tmp = resolve(dir, `.control-${process.pid}-${seq}.tmp`);
    writeFileSync(tmp, JSON.stringify({ appliedSeq: seq, state }), { mode: 0o600, flush: true });
    renameSync(tmp, resolve(dir, "control.json"));
    this.cache.set(projectId, { seq, state: structuredClone(state) });
  }

  appendMetric(projectId: string, event: MetricEvent): void {
    const dir = this.dir(projectId);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    appendFileSync(resolve(dir, "metrics.jsonl"), `${JSON.stringify(event)}\n`, { mode: 0o600, flush: true });
  }

  /** Alle Ereignisse in Reihenfolge; eine halb geschriebene Schlusszeile zählt nicht. */
  metrics(projectId: string): MetricEvent[] {
    const path = resolve(this.dir(projectId), "metrics.jsonl");
    if (!existsSync(path)) return [];
    const out: MetricEvent[] = [];
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        out.push(JSON.parse(line) as MetricEvent);
      } catch {
        /* halb geschriebene Schlusszeile */
      }
    }
    return out;
  }

  /** Frischer Store auf demselben Root (Restart-Simulation). */
  reopen(): FabricControlFileStore {
    return new FabricControlFileStore(this.root);
  }
}
