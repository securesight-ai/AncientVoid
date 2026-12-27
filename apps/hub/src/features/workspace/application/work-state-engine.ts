import type { WorkState } from "@ancientvoid/contracts";
import { currentGitBranch } from "./main-sync-git.ts";
import type { WorkspaceIo } from "./ports.ts";

/** Was der Hub zählt: bis hier jede geänderte Datei, darüber nur „gestutzt“ (K5: Kurzform für die Liste). */
export const WORK_STATE_CHANGED_CAP = 500;
const GIT_TIMEOUT_MS = 10_000;
const GIT_MAX_BUFFER = 4 * 1024 * 1024;

export interface WorkStateTarget {
  workdir: string;
  /** Name des Hauptzweigs des Ferns, falls aufgelöst. */
  mainBranch: string | null;
  /** Basis der Session (`worktreeSha`) — Bezug für einen losgelösten Kopf. */
  sessionBase: string | null;
}

const noCounts = { changedFiles: null, changedTruncated: false, ahead: null, behind: null, base: null } as const;

/**
 * EPIC-P123 T123.2 / ADR-0160: Arbeitsstand einer Session aus Git — nur lesen, nur zählen.
 * Vor und zurück wird gegen `refs/remotes/origin/<Hauptzweig>` gezählt — auf einem Zweig und, kennt
 * der Fern einen Hauptzweig, auch an einem losgelösten Kopf. Dort sind die eigenen Commits die seit
 * der Basis der Session, die nicht im Hauptzweig liegen (T123.9: ein Ordner, der nur auf einen
 * neueren Stand des Hauptzweigs gewechselt hatte, zeigte sonst dessen Commits als „vor main“).
 * Ohne Hauptzweig zählt ein losgelöster Kopf gegen die Basis der Session. Der Hub fetchet hier
 * nicht: Gezählt wird gegen den letzten bekannten Stand des Ferns. Was Git nicht hergibt, bleibt
 * „unbekannt“ — nie 0.
 */
export class WorkStateEngine {
  private readonly now: () => Date;
  private readonly io: WorkspaceIo;

  constructor(deps: { now?: () => Date; io: WorkspaceIo }) {
    this.now = deps.now ?? (() => new Date());
    this.io = deps.io;
  }

  async measure(target: WorkStateTarget): Promise<WorkState> {
    const measuredAt = this.now().toISOString();
    const workdir = target.workdir;
    const present = await this.io.stat(workdir).then(() => true, () => false);
    if (!present) return { outcome: "workdir-missing", reason: null, ...noCounts, staleError: null, measuredAt };
    if ((await this.git(workdir, "rev-parse", "--is-inside-work-tree")) === null) {
      return { outcome: "unknown", reason: "no-git", ...noCounts, staleError: null, measuredAt: null };
    }
    const status = await this.git(workdir, "status", "--porcelain");
    const changed = status === null ? null : status.split("\n").filter((line) => line !== "").length;
    const branch = await currentGitBranch(workdir, this.io);
    const exists = async (ref: string): Promise<boolean> => (await this.git(workdir, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`)) !== null;
    const mainRef = target.mainBranch === null ? null : `refs/remotes/origin/${target.mainBranch}`;
    const mainKnown = mainRef !== null && (await exists(mainRef));
    const baseKnown = target.sessionBase !== null && (await exists(target.sessionBase));
    // Mit Hauptzweig des Ferns zählt ein Zweig gegen ihn. Ein losgelöster Kopf braucht die Basis der Session: mit
    // Hauptzweig sind seine eigenen Commits die seit der Basis, die nicht im Hauptzweig liegen; ohne Hauptzweig
    // ist sie sein Bezug. Ohne beides ist die Zählung offen.
    const againstBase = branch === null && !mainKnown && baseKnown;
    const ownCommits = branch === null && mainKnown && baseKnown;
    const baseRef = branch !== null ? (mainKnown ? mainRef : null) : baseKnown ? (mainKnown ? mainRef : target.sessionBase) : null;
    const counts = baseRef === null ? null : await this.git(workdir, "rev-list", "--left-right", "--count", `HEAD...${baseRef}`);
    const parts = counts === null ? [] : counts.trim().split(/\s+/);
    let left: string | undefined = parts[0];
    let right: string | undefined = parts[1];
    if (ownCommits) {
      // Die Basis geht nur von „vor“ ab. „Zurück“ zählt bis zum Hauptzweig, auch wenn der Kopf vor der Basis steht.
      left = await this.git(workdir, "rev-list", "--count", "HEAD", `^${mainRef}`, `^${target.sessionBase}`) ?? undefined;
      right = await this.git(workdir, "rev-list", "--count", `${mainRef}`, "^HEAD") ?? undefined;
    }
    const ahead = Number.parseInt((left ?? "").trim(), 10);
    const behind = Number.parseInt((right ?? "").trim(), 10);
    return {
      outcome: "measured",
      reason: null,
      changedFiles: changed === null ? null : Math.min(changed, WORK_STATE_CHANGED_CAP),
      changedTruncated: (changed ?? 0) > WORK_STATE_CHANGED_CAP,
      ahead: left === undefined ? null : Number.isFinite(ahead) ? ahead : 0,
      // Gegen die Basis der Session gibt es kein „zurück“; gegen den Hauptzweig schon, auch an einem losgelösten Kopf.
      behind: right === undefined || againstBase ? null : Number.isFinite(behind) ? behind : 0,
      base: counts === null ? null : againstBase ? "session-base" : "main",
      staleError: null,
      measuredAt,
    };
  }

  /** `null`, wenn git den Befehl verweigert (kein Git, Ref fehlt, leerer Kopf); das Zeitlimit wirft. */
  private async git(workdir: string, ...args: string[]): Promise<string | null> {
    try {
      const { stdout } = await this.io.execFile("git", ["-C", workdir, ...args], { timeout: GIT_TIMEOUT_MS, maxBuffer: GIT_MAX_BUFFER });
      return stdout;
    } catch (err) {
      if (err instanceof Error && "killed" in err && err.killed === true) throw err;
      return null;
    }
  }
}
