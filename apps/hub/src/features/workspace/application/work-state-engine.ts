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
 * Vor und zurück wird gegen `refs/remotes/origin/<Hauptzweig>` gezählt, bei losgelöstem Kopf gegen
 * die Basis der Session. Der Hub fetchet hier nicht: Gezählt wird gegen den letzten bekannten Stand
 * des Ferns. Was Git nicht hergibt, bleibt „unbekannt“ — nie 0.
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
    // Ein Zweig zählt gegen den Hauptzweig, ein losgelöster Kopf gegen die Basis der Session; ohne beides bleibt die Zählung offen.
    const baseRef = branch === null ? target.sessionBase : target.mainBranch === null ? null : `refs/remotes/origin/${target.mainBranch}`;
    const known = baseRef !== null && (await this.git(workdir, "rev-parse", "--verify", "--quiet", `${baseRef}^{commit}`)) !== null;
    const counts = known ? await this.git(workdir, "rev-list", "--left-right", "--count", `HEAD...${baseRef}`) : null;
    const [left, right] = (counts ?? "").trim().split(/\s+/);
    const ahead = Number.parseInt(left ?? "", 10);
    const behind = Number.parseInt(right ?? "", 10);
    return {
      outcome: "measured",
      reason: null,
      changedFiles: changed === null ? null : Math.min(changed, WORK_STATE_CHANGED_CAP),
      changedTruncated: (changed ?? 0) > WORK_STATE_CHANGED_CAP,
      ahead: counts === null ? null : Number.isFinite(ahead) ? ahead : 0,
      behind: counts === null || branch === null ? null : Number.isFinite(behind) ? behind : 0,
      base: counts === null ? null : branch === null ? "session-base" : "main",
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
