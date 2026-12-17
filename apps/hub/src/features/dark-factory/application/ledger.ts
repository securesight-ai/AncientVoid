import { resolve } from "node:path";
import type { LoopDarkBranch, LoopDarkOutcome, LoopDarkTrail } from "@ancientvoid/contracts";
import { darkFactoryIo } from "./io-defaults.ts";
import type { DarkFactoryIo } from "./ports.ts";

/**
 * ADR-0129 §4: die Laufhistorie der Dark Factory als Journal (K7). Aus ihr
 * folgen Tageslimits, Dedupe und die Merge-Freigabe — deshalb wird jede Zeile
 * vor der Wirkung auf die Platte geschrieben.
 */
export type DarkRefusalCode = "off" | "limit" | "duplicate" | "state";

export type DarkEntry =
  | { type: "admitted"; at: string; sessionId: string; project: string; target: string }
  | { type: "refused"; at: string; sessionId?: string; project: string; target: string; code: DarkRefusalCode; reason: string }
  /** `pr` fehlt in Journalen von vor EPIC-P105 (ein Lauf, ein Merge). */
  | { type: "merge_authorized"; at: string; sessionId: string; pr?: number }
  | { type: "settled"; at: string; sessionId: string; outcome: LoopDarkOutcome }
  | ({ type: "branch"; at: string; sessionId: string } & LoopDarkBranch)
  | ({ type: "trail"; at: string; sessionId: string } & LoopDarkTrail);

export interface DarkRunRecord {
  sessionId: string;
  project: string;
  target: string;
  admittedAt: string;
  mergeAuthorizedAt?: string;
  /** EPIC-P105: die PRs dieses Laufs, deren Merge freigegeben wurde — je PR eine Freigabe. */
  mergeAuthorizedPrs?: number[];
  settledAt?: string;
  outcome?: LoopDarkOutcome;
  /** ADR-0133: Arbeitsstand zum Weiterführen. */
  branch?: string;
  baseSha?: string;
  criteria?: LoopDarkBranch["criteria"];
  requirement?: string;
  /** ADR-0132: letzter Stand der Verknüpfung mit Entire. */
  trail?: LoopDarkTrail;
}

export type DarkRefusal = Extract<DarkEntry, { type: "refused" }>;

const TYPES: Record<string, true> = { admitted: true, refused: true, merge_authorized: true, settled: true, branch: true, trail: true };

export class DarkLedger {
  private readonly root: string;
  private readonly io: DarkFactoryIo;
  private readonly byId = new Map<string, DarkRunRecord>();
  private readonly refused: DarkRefusal[] = [];
  private readonly admitted: string[] = [];
  private readonly mergeAuthorizations: string[] = [];
  /** Gesetzt, wenn die Historie nicht lesbar ist: dann startet und merged nichts. */
  readonly broken: string | null;

  constructor(root: string, io: DarkFactoryIo = darkFactoryIo()) {
    this.root = root;
    this.io = io;
    this.broken = this.replay();
  }

  private get path(): string {
    return resolve(this.root, "journal.jsonl");
  }

  private replay(): string | null {
    const io = this.io;
    if (!io.existsSync(this.path)) return null;
    const contents = io.readFileSyncUtf8(this.path);
    const lines = contents.split("\n");
    let validBytes = 0;
    for (const [i, line] of lines.entries()) {
      if (!line.trim()) continue;
      let entry: DarkEntry;
      try {
        entry = JSON.parse(line) as DarkEntry;
      } catch {
        // Ein beim Absturz halb geschriebener Schluss hatte noch keine Wirkung.
        if (i === lines.length - 1 && !contents.endsWith("\n")) {
          io.truncateSync(this.path, validBytes);
          return null;
        }
        return `Dark-Journal beschädigt, Zeile ${i + 1}`;
      }
      if (!TYPES[entry.type]) return `Dark-Journal: unbekannter Eintrag in Zeile ${i + 1}`;
      validBytes += io.byteLength(`${line}\n`);
      this.apply(entry);
    }
    return null;
  }

  private apply(entry: DarkEntry): void {
    if (entry.type === "refused") {
      this.refused.push(entry);
      return;
    }
    if (entry.type === "admitted") {
      const { sessionId, project, target, at } = entry;
      // Eine Neuzulassung (ADR-0133) behält den Arbeitsstand ihres Vorgängers.
      const { branch, baseSha, criteria, requirement } = this.byId.get(sessionId) ?? {};
      this.byId.delete(sessionId);
      this.byId.set(sessionId, { sessionId, project, target, admittedAt: at, ...(branch ? { branch } : {}), ...(baseSha ? { baseSha } : {}), ...(criteria ? { criteria } : {}), ...(requirement ? { requirement } : {}) });
      this.admitted.push(at);
      return;
    }
    const run = this.byId.get(entry.sessionId);
    if (!run) return;
    if (entry.type === "merge_authorized") {
      run.mergeAuthorizedAt ??= entry.at;
      if (entry.pr !== undefined) (run.mergeAuthorizedPrs ??= []).push(entry.pr);
      this.mergeAuthorizations.push(entry.at);
    }
    else if (entry.type === "trail") run.trail = { linked: entry.linked, detail: entry.detail };
    else if (entry.type === "branch") {
      run.branch = entry.branch;
      run.baseSha = entry.baseSha;
      if (entry.criteria) run.criteria = entry.criteria;
      if (entry.requirement) run.requirement = entry.requirement;
    }
    else {
      run.settledAt = entry.at;
      run.outcome = entry.outcome;
    }
  }

  append(entry: DarkEntry): void {
    if (this.broken) throw new Error(this.broken);
    const io = this.io;
    io.mkdirSync(this.root, { recursive: true, mode: 0o700 });
    io.appendFileSync(this.path, `${JSON.stringify(entry)}\n`, { mode: 0o600, flush: true });
    this.apply(entry);
  }

  run(sessionId: string): DarkRunRecord | undefined {
    return this.byId.get(sessionId);
  }

  runs(): DarkRunRecord[] {
    return [...this.byId.values()];
  }

  mergeAuthorizedFor(sessionId: string, pr: number): boolean {
    return this.run(sessionId)?.mergeAuthorizedPrs?.includes(pr) === true;
  }

  /** Zeitpunkte aller Merge-Freigaben — jede zählt für das Tageslimit. */
  mergeAuthorizationsOf(): readonly string[] {
    return this.mergeAuthorizations;
  }

  /** Zeitpunkte aller Zulassungen — jede zählt für das Tageslimit. */
  admissions(): readonly string[] {
    return this.admitted;
  }

  openRuns(): DarkRunRecord[] {
    return this.runs().filter((r) => !r.settledAt);
  }

  refusals(): readonly DarkRefusal[] {
    return this.refused;
  }
}
