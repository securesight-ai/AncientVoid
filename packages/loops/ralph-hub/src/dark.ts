import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { AdapterContext, LoopDarkCriterion, LoopDarkGate, LoopDarkGateName, LoopDarkLimits, LoopDarkOutcome, LoopDarkPrevious, LoopSessionStarter } from "@ancientvoid/contracts";
import { evaluateChecks, parsePrList, parsePrView, PR_FIELDS, PR_VIEW_FIELDS, type Check, type PullRequest } from "./github.ts";
import { epicFileOf, gitSource, guardViolations, parseAllow, scriptChanges, testHitsAfterAllow, testWeakening, type Change } from "./guard.ts";
import { composeCriteria } from "./plan.ts";
import { runCommand, type CommandResult } from "./shell.ts";

/** ADR-0129: die Phasen eines Dark-Laufs. `done` ist endgültig (K7: nichts läuft erneut). */
export type DarkPhase = "prepare" | "work" | "review" | "publish" | "ci" | "merge" | "done";

/** ADR-0133: Rückmeldung eines roten Gates an den nächsten Arbeitszug. */
export interface DarkFeedback {
  gate: LoopDarkGateName;
  reason: string;
  /** Datei mit dem Protokoll roter CI-Checks. */
  log?: string;
  /** ADR-0133 Nachtrag: Name der Basis, die dieser Zug mit `git merge origin/<Basis>` in den Branch holt. */
  syncBase?: string;
}

/**
 * BUG-0338: derselbe begründete Block erneut → nicht noch einmal „reparieren“.
 * REPAIR-Anhänge und Whitespace zählen nicht als neuer Grund.
 */
export function sameBlockReason(previous: string, next: string): boolean {
  const norm = (s: string): string =>
    s
      .replace(/\s*·\s*REPAIR-\d+[\s\S]*$/i, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase()
      .slice(0, 160);
  const a = norm(previous);
  const b = norm(next);
  if (!a || !b) return false;
  return a === b || a.includes(b) || b.includes(a);
}

/** Teil des Loop-Cursors (K7). */
export interface DarkCursor {
  /** Aufgaben des Laufs (Kennungen aus dem Epic); der Connector setzt sie beim Start. */
  tasks?: string[];
  phase: DarkPhase;
  originalBranch?: string;
  /** Ohne Angabe `ralph/<Ziel>`. */
  branch?: string;
  /** ADR-0141: der eigene Worktree des Laufs (absolut). Fehlt bei Läufen von vorher, die im Projekt-Checkout arbeiteten. */
  workDir?: string;
  baseSha?: string;
  headSha?: string;
  /** Stände, die dieser Lauf selbst gepusht hat (oder beim Weiterführen vorfand). */
  pushed?: string[];
  /** Verbrauchte Reparaturversuche. */
  repairs?: number;
  feedback?: DarkFeedback;
  /** Auftragstext, gelesen vor dem ersten Zug (danach kann ihn der Lauf nicht ändern). */
  requirement?: string;
  /** Eingefrorene Abnahmekriterien: die Review prüft genau diese. */
  criteria?: LoopDarkCriterion[];
  /** Der frühere Lauf am Ziel, wie ihn der Hub bei der Zulassung nannte. */
  previous?: LoopDarkPrevious;
  review?: { nonce: string; sessionId: string; since: number };
  pr?: { number: number; url: string };
  /** ADR-0132: der Branch ist als Trail verknüpft. */
  trail?: true;
  /** ADR-0129 §7: Profil und Fingerprint (K7 — nach einem Neustart dieselbe Arbeitsweise). */
  profile?: string;
  fingerprint?: string;
  /** Beginn der laufenden Wartephase (Epoch-ms) für ihr Zeitlimit. */
  since?: number;
  /** T104.1: Aufgaben, deren Gate je Aufgabe schon grün war, und Fehlschläge je Aufgabe. */
  gated?: string[];
  taskFails?: Record<string, number>;
  /** Einmal neu angestoßene CI-Jobs: die alten Check-Seiten zählen nicht mehr als Urteil. */
  rerun?: string[];
  outcome?: LoopDarkOutcome;
}

interface ReviewVerdict {
  status: string;
  notes?: string;
  /** Die Review kam nicht zu einem Urteil (Turn-Limit). */
  noVerdict?: boolean;
  /** Urteil je Abnahmekriterium. */
  criteria: Record<string, boolean>;
}

export interface DarkHost {
  ctx: AdapterContext;
  gate: LoopDarkGate;
  startSession: LoopSessionStarter | undefined;
  project: string;
  target: string;
  command: string;
  reviewTurns: number;
  /** Verzeichnis der State-Dateien (absolut) und sein Name relativ zum Projekt. */
  stateDir: string;
  stateDirName: string;
  /** Laufverzeichnis: Befehls-Ausgaben, gh-Hilfsprogramm, Merge-Vermerk. */
  runDir: string;
  runId: string;
  /** ADR-0141: hier liegen die Worktrees der Läufe, je Lauf `worktreesDir/<runId>`. */
  worktreesDir: string;
  gh: string;
  pollMs: number;
  ciPollMs: number;
  cursor: DarkCursor;
  /** Erledigte Aufgaben laut State-Datei (Wahrheit des Laufs) — für den Beleg nach dem Merge. */
  doneTasks: () => string[];
  save(): void;
  closed(): boolean;
  note(kind: string, summary: string, payload: Record<string, unknown>): void;
  readReview(file: string): ReviewVerdict | null;
  tasksOpen(): string | null;
  /** Startvertrag am Basis-Stand (Sha): offene Punkte; leer = bereit. */
  readiness(ref: string): string[];
  /** T104.4: Aufgaben, die auf einen Menschen warten (`Deps=Mensch`), oder null. */
  waiting(): string | null;
  /** T104.1: erledigt gemeldete Aufgaben zurück auf offen, mit Grund in den notes. */
  reopenTasks(ids: string[], note: string): void;
  /** „neu beginnen“ statt einen früheren Branch weiterzuführen. */
  fresh: boolean;
  /** Gibt es einen Auftrag: Text vom Start oder Epic-/Bug-Datei auf der Basis? */
  hasAssignment(basePaths: readonly string[]): boolean;
  /** Der Branch ist ausgecheckt: Tasks, Auftrag und State von dort übernehmen. */
  branchReady(continued: boolean): void;
  /** Kriterien aus Epic oder Plan (samt Auftrag); leer, solange kein Plan da ist. */
  proposedCriteria(): LoopDarkCriterion[];
  /** Den Arbeits-State für einen weiteren Versuch öffnen. */
  reopen(feedback: DarkFeedback | undefined): void;
  /** Auftrag und Kriterien für die Review-Session ablegen. */
  writeBrief(nonce: string): void;
}

/** Was ein rotes Gate heilen kann: ein weiterer Arbeitszug oder eine neue Review. */
export type DarkRetry = "work" | "review";

/** Ein rotes Gate: benannt, nie still. Ohne `retry` endet der Lauf sofort. */
class Blocked extends Error {
  readonly gate: LoopDarkGateName;
  readonly retry: DarkRetry | undefined;
  readonly log: string | undefined;
  /** ADR-0133 Nachtrag: Name der Basis, die der nächste Zug in den Branch holt. */
  readonly syncBase: string | undefined;
  constructor(gate: LoopDarkGateName, reason: string, retry?: DarkRetry, log?: string, syncBase?: string) {
    super(reason);
    this.gate = gate;
    this.retry = retry;
    this.log = log;
    this.syncBase = syncBase;
  }
}
/** Die Session wurde getrennt: kein Ergebnis, der Cursor trägt den Stand. */
class Closed extends Error {}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const clip = (s: string, max = 200) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const firstLine = (s: string) => clip(s.trim().split("\n")[0] ?? "", 160);

/** Versuche für Netzbefehle, die ohne Schaden wiederholt werden dürfen. */
const NETWORK_TRIES = 3;
/** Protokolle liegen als Datei im Laufverzeichnis — lang genug für frühe Fehler eines langen Schritts. */
const LOG_CHARS = 1_000_000;
const COMMAND_TIMEOUT_MS = 120_000;
/** T104.1: der volle Gate-Lauf einer Aufgabe (Unit-Tests, Lint, Typecheck, check:*). */
const TASK_GATE_TIMEOUT_MS = 1_800_000;
const TASK_GATE_TRIES = 3;

/**
 * `.ralph-gates.json`: `{ "setup": [["npm","ci"]], "perTask": [["npm","test"], …] }` — argv-Listen, keine Shell.
 * `setup` läuft einmal vor dem Basis-Gate, `perTask` nach jeder Aufgabe (und einmal auf der Basis).
 */
function parseGates(text: string | null): { setup: string[][]; perTask: string[][] } {
  const empty = { setup: [], perTask: [] };
  if (!text) return empty;
  const list = (raw: unknown): string[][] => (Array.isArray(raw) ? raw.filter((a): a is string[] => Array.isArray(a) && a.length > 0 && a.every((x) => typeof x === "string")) : []);
  try {
    const doc = JSON.parse(text) as { setup?: unknown; perTask?: unknown };
    return { setup: list(doc.setup), perTask: list(doc.perTask) };
  } catch {
    return empty;
  }
}
/** `git push` fährt die Hooks des Projekts (hier Lint und Typecheck) mit. */
const PUSH_TIMEOUT_MS = 600_000;
/** Nummer des Actions-Laufs hinter einem Check; ohne sie gibt es weder Protokoll noch Neuanstoß. */
const runId = (check: Check): string | undefined => /\/actions\/runs\/(\d+)/.exec(check.url ?? "")?.[1];
/** Check-Run-ID aus der Job-Seite (GitHub: Job-ID = Check-Run-ID) — der Schlüssel für Annotationen. */
const checkRunId = (check: Check): string | undefined => /\/actions\/runs\/\d+\/job\/(\d+)/.exec(check.url ?? "")?.[1];

/**
 * Fehlerbild aus den Annotationen eines Checks. Seit ci.yml setzt jeder rote Guard eine
 * `::error::`-Zeile — GitHub speichert sie strukturiert, und sie benennt den Fehler in einer
 * Zeile statt in 9.000 Zeilen Test-Output. Die generische Abschlusszeile taucht nur auf,
 * wenn sonst nichts da ist; dann weiß der Agent immerhin, dass das Workflow-Layout alt ist.
 */
export function annotationsToText(raw: string, name: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "";
  }
  if (!Array.isArray(parsed)) return "";
  const messages = parsed.flatMap((a) => {
    const level = (a as { annotation_level?: unknown })?.annotation_level;
    const message = (a as { message?: unknown })?.message;
    return level === "failure" && typeof message === "string" ? [message.trim()] : [];
  });
  const named = messages.filter((m) => !/^Process completed with exit code \d+\.?$/.test(m));
  if (named.length === 0) return "";
  return `${name}:\n${[...new Set(named)].map((m) => `- ${m}`).join("\n")}\n`;
}
export const reviewFileName = (target: string, nonce: string): string => `${target}-review-${nonce}-state.json`;
export const mergeMarker = (runDir: string): string => join(runDir, "merge-attempt");

/** Wo gerade steht, benennt auch das Gate eines unerwarteten Fehlers. */
const GATE_OF: Record<Exclude<DarkPhase, "done">, LoopDarkGateName> = { prepare: "verify", work: "verify", review: "review", publish: "merge", ci: "ci", merge: "merge" };

export class DarkRun {
  private readonly h: DarkHost;
  private abandoned = false;
  constructor(host: DarkHost) {
    this.h = host;
  }

  get done(): boolean {
    return this.h.cursor.phase === "done";
  }

  get branch(): string {
    return this.h.cursor.branch ?? `ralph/${this.h.target}`;
  }

  /**
   * ADR-0141: Vor dem ersten Zug zieht der Lauf — `fetch`, dann seinen eigenen Worktree von der
   * Basis oder den Branch eines früheren Laufs. Der Checkout des Menschen bleibt, wie er ist:
   * unsauber, auf einem anderen Zweig, mitten in Arbeit. Der Lauf hängt an keinem davon.
   */
  async prepare(): Promise<boolean> {
    if (this.h.cursor.phase !== "prepare") return !this.done;
    return this.guarded(async () => {
      const limits = await this.allow("verify");
      await this.ignoreStateDir();
      await this.network("verify", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
      const listed = await this.out("verify", ["git", "ls-tree", "-r", "--name-only", `refs/remotes/origin/${limits.baseBranch}`, "--", "epics", "bugs"]);
      const previous = this.h.cursor.previous;
      const resume = previous && !previous.merged && !this.h.fresh ? previous : null;
      // ADR-0142: auch eine Aufgabe aus einem Epic der Basis ist ein Auftrag — sie steht nicht in der Pfadliste.
      if (!resume?.criteria?.length && !this.h.hasAssignment(listed.split("\n")) && !(await this.taskOnBase(`refs/remotes/origin/${limits.baseBranch}`, this.h.target)))
        throw new Blocked("verify", `Kein Auftrag: weder Anforderungstext noch Epic-, Bug- oder ADR-Datei noch Aufgabe zu ${this.h.target}`);
      if (resume && (await this.branchState(resume.branch)).exists) await this.continueBranch(resume);
      else await this.freshBranch(limits);
    });
  }

  /** ADR-0141: wo der Lauf arbeitet — sein eigener Worktree, bei Läufen von vorher der Projekt-Checkout. */
  private get work(): string {
    return this.h.cursor.workDir ?? this.h.ctx.workdir;
  }

  /**
   * Der Worktree des Branches: über Neustarts (K7) und über „Weiter“ in einer neuen Session derselbe —
   * der Branch liegt genau einmal ausgecheckt. `ralph/<Ziel>` wird zu `ralph_<Ziel>` (Ziele haben keinen Schrägstrich).
   */
  private worktreeOf(branch: string): string {
    return join(this.h.worktreesDir, branch.replaceAll("/", "_"));
  }

  /** Steht die Aufgabe (`T96.1`) als Zeile in einem Epic der Basis? Feste Zeichenkette, kein Muster. */
  private async taskOnBase(ref: string, task: string): Promise<boolean> {
    if (!/^T\d+\.\d+$/.test(task)) return false;
    return (await this.run(["git", "grep", "-q", "-F", `**${task}**`, ref, "--", "epics"])).code === 0;
  }

  /** Der Zweig, auf den ein Verzeichnis ausgecheckt ist. */
  private async branchAt(dir: string): Promise<string> {
    return this.out("verify", ["git", "rev-parse", "--abbrev-ref", "HEAD"], dir);
  }

  /** Der Stand eines lokalen Branches; leer, wenn es ihn nicht gibt. */
  private async headOf(branch: string): Promise<string> {
    const result = await this.run(["git", "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]);
    return result.code === 0 ? result.stdout.trim() : "";
  }

  /**
   * Die Verwaltung der Worktrees läuft immer aus dem Projekt-Checkout: `add` legt das Verzeichnis erst an,
   * `remove` löscht es — hineinwechseln darf die Hülle dort nie.
   */
  private worktreeCommand(argv: string[]): Promise<CommandResult> {
    return this.must("verify", argv, 1, this.h.ctx.workdir);
  }

  /** Worktree und seinen Branch entfernen — nur was dieser Lauf selbst angelegt hat. */
  private async clearWorktree(workDir: string, branch: string): Promise<void> {
    const project = this.h.ctx.workdir;
    await this.run(["git", "worktree", "remove", "--force", workDir], COMMAND_TIMEOUT_MS, project);
    await this.run(["git", "worktree", "prune"], COMMAND_TIMEOUT_MS, project);
    await this.run(["git", "branch", "-D", branch], COMMAND_TIMEOUT_MS, project);
  }

  private async branchState(branch: string): Promise<{ local: boolean; remote: string | null; exists: boolean }> {
    const local = (await this.run(["git", "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`])).code === 0;
    const listed = (await this.network("verify", ["git", "ls-remote", "--heads", "origin", `refs/heads/${branch}`])).stdout.trim();
    const remote = listed ? listed.split(/\s/)[0]! : null;
    return { local, remote, exists: local || remote !== null };
  }

  private async freshBranch(limits: LoopDarkLimits): Promise<void> {
    const baseSha = await this.out("verify", ["git", "rev-parse", `refs/remotes/origin/${limits.baseBranch}`]);
    let branch = `ralph/${this.h.target}`;
    const state = await this.branchState(branch);
    // Ein beim Anlegen unterbrochener Lauf (K7): sein Worktree und sein noch leerer Branch gehören ihm.
    let mine = this.h.cursor.workDir === this.worktreeOf(branch) && state.local && state.remote === null && (await this.headOf(branch)) === baseSha;
    if (mine && !existsSync(join(this.h.cursor.workDir!))) {
      await this.clearWorktree(this.h.cursor.workDir!, branch);
      mine = false;
    }
    if (state.exists && !mine) {
      if (!this.h.fresh && !this.h.cursor.previous) throw new Blocked("verify", `Branch ${branch} existiert bereits und stammt aus keinem Dark-Lauf dieses Hubs — mit „neu beginnen“ starten oder prüfen und löschen`);
      let free: string | null = null;
      for (let n = 2; n <= 20 && !free; n++) if (!(await this.branchState(`${branch}-${n}`)).exists) free = `${branch}-${n}`;
      if (!free) throw new Blocked("verify", `Kein freier Branch-Name für ${this.h.target} — alte Branches aufräumen`);
      branch = free;
    }
    this.requireReady(baseSha);
    this.h.cursor.branch = branch;
    const workDir = this.worktreeOf(branch);
    if (!mine) {
      this.h.cursor.workDir = workDir;
      this.h.save();
      await this.worktreeCommand(["git", "worktree", "add", "-b", branch, workDir, baseSha]);
    }
    this.h.cursor.baseSha = baseSha;
    await this.baseGate(baseSha);
    this.h.branchReady(false);
    this.ready(baseSha, `Branch ${branch} von origin/${limits.baseBranch} im eigenen Worktree`);
  }

  /** ADR-0133: Branch, Basis und Kriterien kommen vom Hub, nicht aus dem Projekt. */
  private async continueBranch(previous: LoopDarkPrevious): Promise<void> {
    const { branch, baseSha } = previous;
    const state = await this.branchState(branch);
    if (state.remote) await this.network("verify", ["git", "fetch", "--no-tags", "origin", branch]);
    const current = await this.out("verify", ["git", "rev-parse", "--abbrev-ref", "HEAD"]);
    // Ein Lauf von vor ADR-0141 arbeitete im Projekt-Checkout; steht der noch auf seinem Branch, bleibt es dabei.
    const inPlace = !this.h.cursor.workDir && current === branch;
    if (inPlace) {
      if (current !== "HEAD") this.h.cursor.originalBranch = current;
    } else {
      const workDir = this.worktreeOf(branch);
      // K7: fehlt der Worktree des Laufs (unterbrochen angelegt), wird er neu angelegt.
      if (!existsSync(join(workDir, ".git"))) await this.run(["git", "worktree", "prune"], COMMAND_TIMEOUT_MS, this.h.ctx.workdir);
      if (!existsSync(join(workDir, ".git")) || (await this.branchAt(workDir)) !== branch) {
        this.h.cursor.workDir = workDir;
        this.h.save();
        await this.worktreeCommand(state.local ? ["git", "worktree", "add", workDir, branch] : ["git", "worktree", "add", "-b", branch, workDir, state.remote!]);
      }
      // Ab hier arbeitet der Lauf dort — nach „Weiter“ und nach einem Neustart (K7) denselbe Worktree.
      this.h.cursor.workDir = workDir;
    }
    this.h.save();
    if (state.local && state.remote && (await this.run(["git", "merge-base", "--is-ancestor", state.remote, "HEAD"])).code !== 0) await this.must("verify", ["git", "merge", "--ff-only", state.remote]);
    if ((await this.run(["git", "merge-base", "--is-ancestor", baseSha, "HEAD"])).code !== 0) throw new Blocked("verify", `Branch ${branch} steht nicht mehr auf seiner Basis (umgeschrieben)`);
    this.h.cursor.branch = branch;
    this.h.cursor.pushed = state.remote ? [state.remote] : [];
    this.requireReady(baseSha);
    this.h.cursor.baseSha = baseSha;
    this.h.branchReady(true);
    // Die früher festgehaltenen Kriterien gelten weiter, auch wenn der Branch sein Epic geändert hat.
    const kept = composeCriteria(previous.criteria ?? [], this.h.cursor.requirement ?? null);
    if (kept.length > 0) this.h.cursor.criteria = kept;
    const feedback = previous.gate && previous.reason ? { gate: previous.gate, reason: previous.reason } : undefined;
    if (feedback) this.h.cursor.feedback = feedback;
    this.h.reopen(feedback);
    this.ready(baseSha, `Branch ${branch} eines früheren Laufs weitergeführt`);
  }

  /**
   * A7: Vor der ersten Aufgabe läuft die Basis einmal durch dieselben Gates wie später jede Aufgabe. Ist sie schon rot,
   * meldet der Start das, statt dass jede Aufgabe an einem fremden Fehler scheitert.
   */
  private async baseGate(baseSha: string): Promise<void> {
    const raw = await this.run(["git", "show", `${baseSha}:.ralph-gates.json`]);
    const { setup, perTask } = parseGates(raw.code === 0 ? raw.stdout : null);
    for (const argv of [...setup, ...perTask]) {
      const result = await this.run(argv, TASK_GATE_TIMEOUT_MS);
      if (result.code !== 0) throw new Blocked("verify", `Basis ist schon rot (${baseSha.slice(0, 8)}): ${clip(argv.join(" "), 60)} — ${firstLine(result.stderr || result.stdout)}; erst die Basis heilen, dann starten`);
    }
  }

  /** Startvertrag gegen den Basis-Stand, nicht gegen den Checkout: ein veralteter Arbeitsbaum entscheidet nichts. */
  private requireReady(baseSha: string): void {
    const open = this.h.readiness(baseSha);
    if (open.length > 0) throw new Blocked("verify", `Startvertrag nicht erfüllt (Basis ${baseSha.slice(0, 8)}): ${open.slice(0, 5).map((p) => clip(p, 120)).join("; ")}${open.length > 5 ? ` (+${open.length - 5})` : ""}`);
  }

  private ready(baseSha: string, detail: string): void {
    this.h.cursor.baseSha = baseSha;
    this.enter("work");
    this.freeze();
    this.record();
    const requirement = this.h.cursor.requirement;
    this.h.note("loop.info", `ralph-hub dark: Arbeit auf Branch ${this.branch}`, { source: "ralph-hub", epic: this.h.target, mode: "dark", branch: this.branch, ...(this.h.cursor.workDir ? { workDir: this.h.cursor.workDir } : {}), ...(requirement ? { requirement: clip(requirement, 600) } : {}) });
    this.gateEvent("verify", "running", detail);
  }

  private record(): void {
    const { baseSha, criteria, requirement } = this.h.cursor;
    if (baseSha) this.h.gate.record?.({ branch: this.branch, baseSha, ...(criteria ? { criteria } : {}), ...(requirement ? { requirement } : {}) });
  }

  /** Kriterien einfrieren, sobald es sie gibt; spätere Änderungen am State zählen nicht. */
  freezeCriteria(): void {
    if (!this.done && this.freeze()) this.record();
  }

  private freeze(): boolean {
    if (this.h.cursor.criteria?.length) return false;
    const criteria = this.h.proposedCriteria();
    if (criteria.length === 0) return false;
    this.h.cursor.criteria = criteria;
    this.h.save();
    this.h.note("loop.info", `ralph-hub dark: ${criteria.length} Abnahmekriterien festgehalten`, { source: "ralph-hub", epic: this.h.target, mode: "dark", criteria: criteria.map((c) => c.id).slice(0, 30) });
    return true;
  }

  /** Nach jedem Agenten-Zug: ein Merge-Versuch beendet den Lauf laut. */
  async afterTurn(): Promise<boolean> {
    return this.guarded(async () => {
      this.checkMarker();
      await this.taskGate();
    });
  }

  /**
   * T104.1: Jede neu als erledigt gemeldete Aufgabe besteht das volle Gate (`.ralph-gates.json`, gelesen aus dem
   * Basis-Stand), bevor der Lauf weitermacht. Rot: die Aufgabe ist wieder offen, der Grund steht in den notes.
   */
  private async taskGate(): Promise<void> {
    const cursor = this.h.cursor;
    const fresh = this.h.doneTasks().filter((t) => !(cursor.gated ?? []).includes(t));
    if (fresh.length === 0 || !cursor.baseSha) return;
    const raw = await this.run(["git", "show", `${cursor.baseSha}:.ralph-gates.json`]);
    const gates = parseGates(raw.code === 0 ? raw.stdout : null).perTask;
    if (gates.length === 0) {
      cursor.gated = [...(cursor.gated ?? []), ...fresh];
      this.h.save();
      return;
    }
    for (const argv of gates) {
      const result = await this.run(argv, TASK_GATE_TIMEOUT_MS);
      if (result.code === 0) continue;
      const why = `${clip(argv.join(" "), 60)} rot: ${firstLine(result.stderr || result.stdout)}`;
      const fails = { ...(cursor.taskFails ?? {}) };
      for (const t of fresh) fails[t] = (fails[t] ?? 0) + 1;
      cursor.taskFails = fails;
      this.h.save();
      if (fresh.some((t) => fails[t]! >= TASK_GATE_TRIES)) throw new Blocked("verify", `Gate je Aufgabe ${fresh.join(", ")} nach ${TASK_GATE_TRIES} Versuchen rot — ${why}`);
      this.h.reopenTasks(fresh, `${fresh.join(", ")} — Gate je Aufgabe: ${why}. Aufgabe ist wieder offen; erst beheben, dann erneut als erledigt melden.`);
      this.h.note("loop.info", `ralph-hub dark: Gate je Aufgabe rot (${fresh.join(", ")}): ${why}`, { source: "ralph-hub", epic: this.h.target, mode: "dark", tasks: fresh });
      return;
    }
    cursor.gated = [...(cursor.gated ?? []), ...fresh];
    this.h.save();
    this.h.note("loop.info", `ralph-hub dark: Gate je Aufgabe grün (${fresh.join(", ")})`, { source: "ralph-hub", epic: this.h.target, mode: "dark", tasks: fresh });
  }

  /**
   * Der Arbeitslauf endete ohne grünes Gate (blockiert, gestoppt, Turn-Limit,
   * State unlesbar). `retry`: ein weiterer Versuch kann es heilen.
   */
  async fail(gate: LoopDarkGateName, reason: string, retry?: DarkRetry): Promise<void> {
    await this.guarded(async () => {
      this.checkMarker();
      throw new Blocked(gate, reason, retry);
    });
  }

  /**
   * Ab grünem Arbeitsstand bis zum Merge; nach einem Neustart ab der
   * gespeicherten Phase. Kehrt zurück, wenn der Lauf beendet ist oder wieder
   * Arbeit braucht (Phase `work`).
   */
  async conclude(): Promise<void> {
    let go = true;
    while (go) {
      go = await this.guarded(async () => {
        if (this.h.cursor.phase === "work") await this.verify();
        if (this.h.cursor.phase === "review") await this.review();
        if (this.h.cursor.phase === "publish") await this.publish();
        if (this.h.cursor.phase === "ci") await this.waitForCi();
        if (this.h.cursor.phase === "merge") await this.merge();
      });
      // `true` heißt: ein Gate wird wiederholt. Neue Arbeit macht die Zug-Schleife.
      if (this.h.cursor.phase === "work") return;
    }
  }

  /** Mensch stoppt die Session: Auto-Merge zurücknehmen und das Ergebnis festhalten. */
  async abandon(reason: string): Promise<void> {
    const phase = this.h.cursor.phase;
    if (phase === "done" || this.abandoned) return;
    // Ab hier bricht die laufende Pipeline an ihrer nächsten Prüfung still ab.
    this.abandoned = true;
    if (phase === "merge") await this.revokeAutoMerge();
    this.settle({ result: "blocked", gate: GATE_OF[phase], reason, ...(this.h.cursor.pr ? { prUrl: this.h.cursor.pr.url } : {}) });
  }

  // ── Gates ────────────────────────────────────────────────────────────────

  private async verify(): Promise<void> {
    const limits = await this.allow("verify");
    this.checkMarker();
    const open = this.h.tasksOpen();
    if (open) throw new Blocked("verify", open, "work");
    this.freezeCriteria();
    if (!this.h.cursor.criteria?.length) throw new Blocked("verify", "Plan fehlt: keine Abnahmekriterien in der State-Datei (acceptance)", "work");
    const branch = this.branch;
    if ((await this.out("verify", ["git", "rev-parse", "--abbrev-ref", "HEAD"])) !== branch) throw new Blocked("verify", `Arbeitsstand liegt nicht auf ${branch}`, "work");
    if ((await this.out("verify", ["git", "status", "--porcelain"])) !== "") throw new Blocked("verify", "Nicht alles committet — der Arbeitsbaum ist nicht sauber", "work");
    const head = await this.out("verify", ["git", "rev-parse", "HEAD"]);
    const base = this.h.cursor.baseSha!;
    if ((await this.run(["git", "merge-base", "--is-ancestor", base, head])).code !== 0) throw new Blocked("verify", "Branch steht nicht mehr auf seiner Basis (umgeschrieben)");
    await this.network("verify", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
    const total = Number(await this.out("verify", ["git", "rev-list", "--count", `${base}..${head}`]));
    if (!(total > 0)) throw new Blocked("verify", "Keine Commits auf dem Branch — nichts zu mergen", "work");
    await this.notOnBase(limits, base, head);
    const diff = await this.must("verify", ["git", "diff", "--numstat", "--no-renames", "-z", `origin/${limits.baseBranch}...${head}`]);
    let lines = 0;
    for (const entry of diff.stdout.split("\0").filter(Boolean)) {
      const [added, deleted, ...rest] = entry.split("\t");
      const path = rest.join("\t");
      if (!path) throw new Blocked("verify", "git diff --numstat: unbekanntes Format");
      if (path.startsWith(".github/")) throw new Blocked("verify", `Änderung an der CI (${clip(path, 80)}) — ein Lauf ändert nicht, was ihn freigibt`, "work");
      if (path === this.h.stateDirName || path.startsWith(`${this.h.stateDirName}/`)) throw new Blocked("verify", `State-Datei im Commit (${clip(path, 80)})`, "work");
      if (added === "-" || deleted === "-") throw new Blocked("verify", `Binärdatei im Diff (${clip(path, 80)}) — Größe nicht prüfbar`, "work");
      lines += Number(added) + Number(deleted);
    }
    if (!(lines <= limits.maxDiffLines)) throw new Blocked("verify", `Diff zu groß: ${lines} Zeilen, erlaubt ${limits.maxDiffLines}`, "work");
    await this.guardFiles(limits, base, head);
    await this.noBaseConflict(limits, head);
    this.h.cursor.headSha = head;
    this.gateEvent("verify", "green", `${total} Commit(s), ${lines} Zeilen`);
    this.enter("review");
  }

  /**
   * Wächter-Dateien (guard.ts): Prüfskripte, Allowlist, Regeln, ADR-Status, Review-/Dark-Code und die
   * Epic-Datei des Ziels ändert kein Lauf. Ausnahmen stehen im Basis-Stand, nie im Lauf-Branch.
   */
  private async guardFiles(limits: LoopDarkLimits, base: string, head: string): Promise<void> {
    const raw = await this.must("verify", ["git", "diff", "--name-status", "--no-renames", "-z", `origin/${limits.baseBranch}...${head}`]);
    const parts = raw.stdout.split("\0").filter(Boolean);
    const changes: Change[] = [];
    for (let i = 0; i + 1 < parts.length; i += 2) changes.push({ status: parts[i]![0]!, path: parts[i + 1]! });
    const allowText = await this.run(["git", "show", `${base}:.ralph-guard-allow.json`]);
    const allow = parseAllow(allowText.code === 0 ? allowText.stdout : null);
    const hits = guardViolations(changes, this.h.target, allow, epicFileOf(gitSource(this.work, base), this.h.target));
    const testDiff = await this.must("verify", ["git", "-c", "core.quotePath=false", "diff", "-U0", "--no-renames", `origin/${limits.baseBranch}...${head}`]);
    const weak = testHitsAfterAllow(testWeakening(testDiff.stdout, changes), this.h.target, allow);
    if (weak.length) {
      throw new Blocked("verify", `Bestehende Tests geschwächt (${weak.slice(0, 5).map((h) => clip(h, 90)).join(", ")}${weak.length > 5 ? ` +${weak.length - 5}` : ""}) — Tests wachsen, sie werden nicht gelöscht, übersprungen oder lockerer (Freigabe nur im Basis-Stand)`);
    }
    if (changes.some((c) => c.path === "package.json")) {
      const baseScripts = await this.run(["git", "show", `${base}:package.json`]);
      const headScripts = await this.run(["git", "show", `${head}:package.json`]);
      const gatesText = await this.run(["git", "show", `${base}:.ralph-gates.json`]);
      const changed = scriptChanges(baseScripts.code === 0 ? baseScripts.stdout : null, headScripts.code === 0 ? headScripts.stdout : "", parseGates(gatesText.code === 0 ? gatesText.stdout : null).perTask);
      if (changed.length > 0 && !(allow[this.h.target] ?? []).includes("package.json#scripts")) hits.push(...changed.map((k) => `M package.json (Skript ${k})`));
    }
    if (hits.length) {
      throw new Blocked("verify", `Wächter-Dateien geändert (${hits.slice(0, 5).map((h) => clip(h, 80)).join(", ")}${hits.length > 5 ? ` +${hits.length - 5}` : ""}) — das gibt nur ein Mensch frei (.ralph-guard-allow.json im Basis-Stand)`);
    }
  }

  /** ADR-0129 §3: frische State-Datei, Zeitlimit, nur `wartend` ist grün. */
  private async review(): Promise<void> {
    const limits = await this.allow("review");
    let review = this.h.cursor.review;
    if (!review) {
      if (!this.h.startSession) throw new Blocked("review", "Kein Review-Starter — ohne Review-Rolle wird nicht gemergt");
      const nonce = randomBytes(8).toString("hex");
      this.h.writeBrief(nonce);
      // Geprüft wird, was der PR auf die Basis bringt: die Änderungen des Laufs gegenüber der aktuellen Basisspitze.
      await this.network("review", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
      const baseTip = await this.out("review", ["git", "rev-parse", "--verify", `refs/remotes/origin/${limits.baseBranch}`]);
      const started = await this.h.startSession({
        project: this.h.project,
        goal: `Ralph Dark-Review: ${this.h.target}`,
        options: {
          target: this.h.target,
          command: this.h.command,
          role: "review",
          maxTurns: String(this.h.reviewTurns),
          darkRun: this.h.runId,
          reviewRun: nonce,
          reviewRange: `${baseTip}...${this.h.cursor.headSha}`,
          ...(this.h.cursor.workDir ? { workDir: this.h.cursor.workDir } : {}),
        },
      });
      this.alive();
      if ("error" in started) throw new Blocked("review", `Review nicht startbar: ${firstLine(started.error)}`, "review");
      review = { nonce, sessionId: started.sessionId, since: Date.now() };
      this.h.cursor.review = review;
      this.h.save();
      this.h.note("loop.review", `ralph-hub dark: Review gestartet (Session ${started.sessionId.slice(0, 8)}…)`, { source: "ralph-hub", epic: this.h.target, reviewSession: started.sessionId });
      this.gateEvent("review", "running", "Review läuft");
    }
    const file = join(this.h.stateDir, reviewFileName(this.h.target, review.nonce));
    for (;;) {
      this.alive();
      this.checkMarker();
      const verdict = this.h.readReview(file);
      if (verdict) {
        const ids = (this.h.cursor.criteria ?? []).map((c) => c.id);
        const failed = ids.filter((id) => verdict.criteria[id] === false);
        const missing = ids.filter((id) => verdict.criteria[id] === undefined);
        const ok = verdict.status === "wartend" && !verdict.noVerdict && failed.length === 0 && missing.length === 0;
        const summary = verdict.notes ?? "ohne Fazit";
        this.h.note("loop.review", `ralph-hub dark: Review ${ok ? "grün" : `rot (${clip(verdict.status, 40)})`}: ${summary}`, { source: "ralph-hub", epic: this.h.target, reviewSession: review.sessionId, ok });
        if (verdict.noVerdict) throw new Blocked("review", `Review ohne Urteil: ${summary}`, "review");
        if (failed.length > 0) throw new Blocked("review", `Abnahmekriterien nicht erfüllt: ${clip(failed.join(", "), 80)} — ${summary}`, "work");
        if (verdict.status !== "wartend") throw new Blocked("review", `Review ${clip(verdict.status, 40)}: ${summary}`, verdict.status === "blocked" ? "work" : undefined);
        if (missing.length > 0) throw new Blocked("review", `Review ohne Urteil zu: ${clip(missing.join(", "), 100)}`, "review");
        break;
      }
      if (Date.now() - review.since > limits.reviewTimeoutMs) throw new Blocked("review", `Review ohne Fazit nach ${Math.round(limits.reviewTimeoutMs / 60_000)} min`, "review");
      await sleep(this.h.pollMs);
      await this.allow("review");
    }
    await this.unchanged();
    this.gateEvent("review", "green", "Review grün, Stand unverändert");
    this.enter("publish");
  }

  private async publish(): Promise<void> {
    const limits = await this.allow("merge");
    const head = this.h.cursor.headSha!;
    let pr = await this.findPr(limits);
    if (pr === "merged") return;
    if (!pr) {
      await this.unchanged();
      // Vor dem Push merken: nach einem Absturz gilt dieser Stand als eigener.
      this.h.cursor.pushed = [...new Set([...(this.h.cursor.pushed ?? []), head])];
      this.h.save();
      // Neuer Push, neue CI: der eine Neuanstoß steht wieder zur Verfügung.
      delete this.h.cursor.rerun;
      await this.push(head);
      // Nach einer Reparatur zeigt der offene PR jetzt auf den neuen Stand.
      pr = await this.findPr(limits);
      if (pr === "merged") return;
    }
    if (!pr) pr = await this.createPr(limits);
    if (pr === "merged") return;
    this.h.cursor.pr = { number: pr.number, url: pr.url };
    this.h.cursor.since = Date.now();
    this.enter("ci");
    this.gateEvent("ci", "running", `PR #${pr.number} wartet auf Checks`);
  }

  /**
   * Netzfehler werden wiederholt. Weist der pre-push-Hook oder ein erreichbares
   * Remote den Stand ab, ist das Arbeit: der Agent bekommt das Protokoll.
   */
  private async push(head: string): Promise<void> {
    const argv = ["git", "push", "origin", `${head}:refs/heads/${this.branch}`];
    let result = await this.run(argv, PUSH_TIMEOUT_MS);
    for (let attempt = 1; result.code !== 0 && attempt < NETWORK_TRIES; attempt++) {
      await this.backoff(attempt);
      await this.allow("merge");
      result = await this.run(argv, PUSH_TIMEOUT_MS);
    }
    if (result.code === 0) return;
    const reachable = (await this.run(["git", "ls-remote", "--heads", "origin"])).code === 0;
    const file = join(this.h.runDir, "push-log.txt");
    writeFileSync(file, `${result.stdout}${result.stderr}`.slice(-LOG_CHARS));
    throw new Blocked("merge", `git push fehlgeschlagen: ${firstLine(result.stderr || result.stdout)}`, reachable ? "work" : undefined, file);
  }

  private async createPr(limits: LoopDarkLimits): Promise<PullRequest | "merged"> {
    const body = [
      `Automatischer Dark-Lauf (ADR-0129) am Ziel ${this.h.target}.`,
      "",
      `- Geprüfter Stand: ${this.h.cursor.headSha}`,
      `- Review-Session: ${this.h.cursor.review?.sessionId ?? "?"}`,
      ...(this.h.cursor.criteria ?? []).map((c) => `- [x] ${c.id}: ${clip(c.text, 160)}`),
      "- Merge nur durch den Hub-Connector nach grünen Pflicht-Checks.",
    ].join("\n");
    for (let attempt = 1; ; attempt++) {
      const result = await this.run([this.h.gh, "pr", "create", "--head", this.branch, "--base", limits.baseBranch, "--title", this.title(), "--body", body]);
      // Auch nach einem Fehler nachsehen: die Antwort kann verloren gegangen sein.
      const pr = await this.findPr(limits);
      if (pr) return pr;
      if (attempt >= NETWORK_TRIES) throw new Blocked("merge", result.code !== 0 ? `gh pr create fehlgeschlagen: ${firstLine(result.stderr)}` : "PR nach dem Anlegen nicht auffindbar");
      await this.backoff(attempt);
    }
  }

  private async waitForCi(): Promise<void> {
    await this.linkTrail();
    for (;;) {
      const pr = await this.viewPr("ci", this.h.cursor.since!);
      if (await this.judgePr(pr)) return;
      const limits = await this.allow("ci");
      const verdict = evaluateChecks(pr.checks, limits.requiredChecks);
      if (verdict.state === "red") {
        const failed = pr.checks.filter((c) => c.result === "failed");
        // Direkt nach dem Neuanstoß zeigt GitHub noch das alte Ergebnis.
        const stale = failed.length > 0 && failed.every((c) => c.url && this.h.cursor.rerun?.includes(c.url));
        if (!stale && (await this.rerunCi(failed))) continue;
        if (!stale || Date.now() - this.h.cursor.since! > limits.ciTimeoutMs) {
          const log = await this.ciLog(pr, verdict.failed);
          throw new Blocked("ci", `CI rot: ${clip(verdict.failed.join(", "), 140)}${log.summary ? ` — ${clip(log.summary, 400)}` : ""}`, "work", log.file);
        }
      }
      if (verdict.state === "green") {
        this.gateEvent("ci", "green", `Pflicht-Checks grün: ${limits.requiredChecks.join(", ")}`);
        // T96.9: Shadow endet nach CI/PR ohne Merge (AC-P96-9 / Q20).
        if (limits.promotion === "shadowed") {
          await this.shadowed(this.h.cursor.pr?.url);
          return;
        }
        this.enter("merge");
        return;
      }
      if (verdict.state === "pending" && Date.now() - this.h.cursor.since! > limits.ciTimeoutMs) throw new Blocked("ci", `CI nicht grün nach ${Math.round(limits.ciTimeoutMs / 60_000)} min: ${clip(verdict.waiting.join(", "), 100)} offen`);
      await sleep(this.h.ciPollMs);
      this.alive();
    }
  }

  /**
   * Ein Wackler soll keinen Reparaturversuch kosten und keinen erfundenen Fix
   * auslösen: je Push werden die roten Jobs einmal neu angestoßen.
   */
  private async rerunCi(failed: readonly Check[]): Promise<boolean> {
    if (this.h.cursor.rerun) return false;
    const ids = failed.map((c) => runId(c));
    if (failed.length === 0 || ids.includes(undefined)) return false;
    // Vor dem Befehl merken: nach einem Absturz wird nicht zweimal angestoßen.
    this.h.cursor.rerun = failed.map((c) => c.url!);
    this.h.save();
    for (const id of new Set(ids as string[])) {
      const result = await this.run([this.h.gh, "run", "rerun", id, "--failed"]).catch((err: unknown) => {
        if (err instanceof Closed) throw err;
        return null;
      });
      if (result?.code !== 0) return false;
    }
    this.h.cursor.since = Date.now();
    this.h.save();
    this.gateEvent("ci", "running", `rot (${clip(failed.map((c) => c.name).join(", "), 100)}) — Jobs einmal neu angestoßen`, this.h.cursor.pr?.url);
    return true;
  }

  private async merge(): Promise<void> {
    this.checkMarker();
    // T96.9: Shadow nie in den Merge-Befehl (auch nach Restart in phase=merge).
    const limits = await this.allow("merge");
    if (limits.promotion === "shadowed") {
      await this.shadowed(this.h.cursor.pr?.url);
      return;
    }
    if (await this.judgePr(await this.viewPr("merge", Date.now()))) return;
    // Zweiter Versuch, solange der Branch sicher noch existiert.
    await this.linkTrail();
    const verdict = await this.h.gate.authorizeMerge();
    this.alive();
    if (!verdict.ok) throw new Blocked("merge", verdict.reason);
    // Unmittelbar vor dem Befehl: derselbe Stand und weiterhin grün.
    const pr = await this.viewPr("merge", Date.now());
    if (await this.judgePr(pr)) return;
    if (evaluateChecks(pr.checks, verdict.limits.requiredChecks).state !== "green") throw new Blocked("ci", "Checks vor dem Merge nicht mehr grün");
    this.gateEvent("merge", "running", `Merge-Befehl für PR #${pr.number}`);
    const result = await this.run([this.h.gh, "pr", "merge", String(pr.number), "--auto", "--merge", "--match-head-commit", this.h.cursor.headSha!, "--subject", this.title()]);
    const since = Date.now();
    for (;;) {
      if (await this.judgePr(await this.viewPr("merge", since))) return;
      if (result.code !== 0) throw new Blocked("merge", `gh pr merge abgelehnt: ${firstLine(result.stderr)}`);
      const limits = await this.allow("merge");
      if (Date.now() - since > limits.ciTimeoutMs) throw new Blocked("merge", `PR nicht gemergt nach ${Math.round(limits.ciTimeoutMs / 60_000)} min`);
      await sleep(this.h.ciPollMs);
      this.alive();
    }
  }

  // ── Prüfungen ────────────────────────────────────────────────────────────

  /**
   * Urteil über den PR-Zustand: `true`, wenn der Lauf damit gemergt beendet ist.
   * Alles, was der Connector nicht selbst freigegeben hat, ist rot.
   */
  private async judgePr(pr: PullRequest): Promise<boolean> {
    // Auch bei Not-Aus zählt ein zuvor freigegebener, vollzogener Merge als Ergebnis.
    const verdict = await this.h.gate.check();
    const known = verdict.mergeAuthorized;
    this.alive();
    if (pr.headRefOid !== this.h.cursor.headSha) throw new Blocked("review", "PR-Stand weicht vom geprüften Stand ab");
    if (pr.state === "MERGED") {
      if (!known) throw new Blocked("merge", "Merge außerhalb des Connectors: PR ist bereits gemergt");
      await this.merged(pr.url);
      return true;
    }
    if (pr.state === "CLOSED") throw new Blocked("merge", "PR wurde geschlossen");
    if (pr.autoMerge && !known) {
      this.h.cursor.pr = { number: pr.number, url: pr.url };
      await this.disableAutoMerge();
      throw new Blocked("merge", "Auto-Merge wurde außerhalb des Connectors aktiviert");
    }
    // ADR-0133 Nachtrag: passt der Stand nicht mehr auf die weitergelaufene Basis, ist das Arbeit.
    // Ob daraus ein Zug wird, entscheidet `repair` (Bremsen, Merge noch nicht freigegeben).
    if (verdict.ok && pr.mergeable === "CONFLICTING") throw new Blocked("merge", `PR #${pr.number} steht im Konflikt mit origin/${verdict.limits.baseBranch}`, "work", undefined, verdict.limits.baseBranch);
    return false;
  }

  private async findPr(limits: LoopDarkLimits): Promise<PullRequest | "merged" | null> {
    const result = await this.network("merge", [this.h.gh, "pr", "list", "--head", this.branch, "--base", limits.baseBranch, "--state", "all", "--limit", "30", "--json", PR_FIELDS]);
    this.alive();
    const list = parsePrList(result.stdout);
    // Ein offener PR auf einem Stand, den dieser Lauf selbst gepusht hat, wird beim Push nachgezogen.
    const ours = new Set([this.h.cursor.headSha, ...(this.h.cursor.pushed ?? [])]);
    const stale = list.find((p) => p.state === "OPEN" && !ours.has(p.headRefOid));
    if (stale) throw new Blocked("merge", `Offener PR mit anderem Stand: ${stale.url}`);
    const own = list.find((p) => p.headRefOid === this.h.cursor.headSha);
    if (!own) return null;
    this.h.cursor.pr = { number: own.number, url: own.url };
    return (await this.judgePr(own)) ? "merged" : own;
  }

  /** Netzfehler dürfen bis zum Zeitlimit warten; ein unbekanntes Format nicht (Regel 6). */
  private async viewPr(gate: LoopDarkGateName, since: number): Promise<PullRequest> {
    let lastError = "";
    for (;;) {
      let result: CommandResult | null = null;
      let failure = "";
      try {
        result = await this.run([this.h.gh, "pr", "view", String(this.h.cursor.pr!.number), "--json", PR_VIEW_FIELDS]);
        if (result.code !== 0) failure = `gh pr view fehlgeschlagen: ${firstLine(result.stderr)}`;
      } catch (err) {
        if (err instanceof Closed) throw err;
        failure = err instanceof Error ? firstLine(err.message) : "gh pr view fehlgeschlagen";
      }
      if (result && !failure) {
        if (lastError) this.h.note("loop.recovered", "ralph-hub dark: GitHub wieder erreichbar", { reason: lastError });
        return parsePrView(result.stdout);
      }
      if (failure !== lastError) this.h.note("loop.broken", `ralph-hub dark: ${failure}`, { reason: failure });
      lastError = failure;
      const limits = await this.allow(gate);
      if (Date.now() - since > limits.ciTimeoutMs) throw new Blocked(gate, `GitHub nicht erreichbar: ${failure}`);
      await sleep(this.h.ciPollMs);
      this.alive();
    }
  }

  /**
   * Commits dieses Laufs — die erste Elternlinie ohne Merge-Commits — liegen schon
   * auf der Basis → jemand hat am Connector vorbei gemergt. Die selbst geholte Basis
   * (Merge-Commit, ADR-0133 Nachtrag) ist kein Verstoß.
   */
  private async notOnBase(limits: LoopDarkLimits, base: string, head: string): Promise<void> {
    const own = ["--first-parent", "--no-merges"];
    const expected = Number(await this.out("verify", ["git", "rev-list", "--count", ...own, `${base}..${head}`]));
    const missing = Number(await this.out("verify", ["git", "rev-list", "--count", ...own, head, `^origin/${limits.baseBranch}`, `^${base}`]));
    if (missing < expected) throw new Blocked("merge", `Merge außerhalb des Connectors: Commits des Laufs liegen schon auf ${limits.baseBranch}`);
  }

  /**
   * ADR-0133 Nachtrag: Ist die Basis so weitergelaufen, dass der Branch nicht mehr
   * konfliktfrei hineinpasst, ist das Arbeit — der Agent holt sie in den Branch.
   * Der Merge-Probelauf rührt weder Branch noch Arbeitsbaum an. Meldet das git des
   * Hosts die Option nicht, entfällt die Vorprüfung; der PR sagt den Konflikt später.
   */
  private async noBaseConflict(limits: LoopDarkLimits, head: string): Promise<void> {
    const probe = await this.run(["git", "merge-tree", "--write-tree", "--name-only", `refs/remotes/origin/${limits.baseBranch}`, head]);
    if (probe.code === 0) return;
    if (probe.code !== 1) {
      this.h.ctx.log("warn", "dark: merge-tree nicht auswertbar", { code: probe.code, stderr: firstLine(probe.stderr) });
      return;
    }
    // Bis zur ersten Leerzeile stehen die Konfliktdateien; danach nur Meldungen zum Probelauf.
    const files = (probe.stdout.split("\n\n")[0] ?? "").split("\n").slice(1).filter(Boolean);
    throw new Blocked("verify", `Branch ${this.branch} steht im Konflikt mit origin/${limits.baseBranch}: ${clip(files.join(", "), 160) || "Dateien nicht genannt"}`, "work", undefined, limits.baseBranch);
  }

  private async unchanged(): Promise<void> {
    this.checkMarker();
    const head = await this.out("review", ["git", "rev-parse", "HEAD"]);
    const branch = await this.out("review", ["git", "rev-parse", "--abbrev-ref", "HEAD"]);
    const dirty = await this.out("review", ["git", "status", "--porcelain"]);
    if (head !== this.h.cursor.headSha || branch !== this.branch || dirty !== "") throw new Blocked("review", "Stand nach der Prüfung geändert — geprüft ist nicht, was gemergt würde", "work");
    const limits = await this.allow("review");
    await this.network("review", ["git", "fetch", "--no-tags", "origin", limits.baseBranch]);
    const base = this.h.cursor.baseSha!;
    await this.notOnBase(limits, base, head);
  }

  private checkMarker(): void {
    const marker = mergeMarker(this.h.runDir);
    if (!existsSync(marker)) return;
    const call = firstLine(readFileSync(marker, "utf8"));
    this.h.note("loop.broken", `ralph-hub dark: Agent hat einen Merge versucht (${call})`, { reason: "Merge-Versuch durch den Agenten" });
    throw new Blocked("merge", `Agent hat selbst gemergt bzw. es versucht: ${call}`);
  }

  // ── Ende ─────────────────────────────────────────────────────────────────

  private async merged(prUrl: string): Promise<void> {
    this.gateEvent("merge", "green", "gemergt", prUrl);
    const waiting = this.h.waiting();
    if (waiting) this.h.note("loop.info", `ralph-hub dark: gemergt — ${waiting}`, { source: "ralph-hub", epic: this.h.target, mode: "dark", waiting });
    // Erst aufräumen, dann buchen: mit dem Ergebnis ist der Checkout wieder frei.
    await this.restore(true);
    await this.setEvidence();
    this.settle({ result: "merged", prUrl });
  }

  /**
   * EPIC-P96 T96.9: Shadow-Abschluss nach grüner CI — Verdict/PR ja, Merge nie.
   * `loop.verdict` / `loop.shadow` für Watch/Parität; Worktree bleibt wie bei blocked.
   */
  private async shadowed(prUrl?: string): Promise<void> {
    const head = this.h.cursor.headSha;
    const detail = "Shadow-Promotion: Gates bis CI grün, Merge unterbleibt";
    this.h.note("loop.verdict", `ralph-hub dark: ${detail}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      kind: "loop.verdict",
      decision: "merge",
      promotion: "shadowed",
      ...(head ? { candidateSha: head } : {}),
      ...(prUrl ? { prUrl: clip(prUrl, 300) } : {}),
    });
    this.h.note("loop.shadow", "ralph-hub dark: Shadow-Parität — Merge unterbleibt", {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      kind: "loop.shadow",
      mergeAgreement: true,
      blockAgreement: true,
      unknownCount: 0,
      invalidatedByRevert: false,
      watchComplete: true,
      promotion: "shadowed",
      ...(head ? { candidateSha: head } : {}),
      ...(prUrl ? { prUrl: clip(prUrl, 300) } : {}),
    });
    this.gateEvent("merge", "green", "shadowed — kein Merge", prUrl);
    await this.restore(false);
    this.settle({
      result: "shadowed",
      reason: detail,
      ...(prUrl ? { prUrl } : {}),
    });
  }

  /**
   * Abschluss-Wächter (Nutzerauftrag 02.12.2026): die Checkbox ist Ausgabe des Gates. Nach dem
   * Merge setzt der Hub den Beleg im Epic (Docs-PR über scripts/finish-gate.mjs tick); der Agent
   * hakt selbst nichts ab (Regel K3 in check:epics). Fehlt das Skript im Projekt oder scheitert
   * der Aufruf, bleibt es laut bei einer Notiz — der Merge selbst steht.
   */
  private async setEvidence(): Promise<void> {
    const script = join(this.h.project, "scripts", "finish-gate.mjs");
    const pr = this.h.cursor.pr;
    const tasks = [...new Set(this.h.doneTasks())].filter((t) => (this.h.cursor.tasks ?? []).includes(t)).slice(0, 60);
    const base = { source: "ralph-hub", epic: this.h.target, mode: "dark" };
    if (!existsSync(script) || !pr || tasks.length === 0) {
      const reason = !existsSync(script) ? "finish-gate.mjs fehlt im Projekt" : !pr ? "kein PR" : "keine erledigte Aufgabe";
      this.h.note("loop.evidence", `ralph-hub dark: Beleg im Epic nicht gesetzt — ${reason}`, { ...base, ok: false, reason, tasks: tasks.length });
      return;
    }
    const result = await this.run(["env", `FINISH_GATE_GH=${this.h.gh}`, process.execPath, script, "tick", "--pr", String(pr.number), "--epic", this.h.target.replace(/^EPIC-/, ""), "--tasks", tasks.join(",")], COMMAND_TIMEOUT_MS * 2, this.h.project).catch((err: unknown) => {
      if (err instanceof Closed) throw err;
      return null;
    });
    if (result?.code === 0) this.h.note("loop.evidence", `ralph-hub dark: Beleg im Epic gesetzt für ${tasks.length} Aufgabe(n) — Docs-PR`, { ...base, ok: true, tasks: tasks.length, result: clip(firstLine(result.stdout), 300) });
    else this.h.note("loop.evidence", "ralph-hub dark: Beleg im Epic nicht gesetzt", { ...base, ok: false, tasks: tasks.length, reason: clip(firstLine(result?.stderr ?? "unbekannt"), 200) });
  }

  /**
   * ADR-0133: ein rotes Gate selbst heilen — begrenzt vom Hub, nie bei Not-Aus
   * und nie, nachdem der Merge freigegeben war.
   */
  private async repair(blocked: Blocked): Promise<boolean> {
    if (!blocked.retry) return false;
    const verdict = await this.h.gate.check();
    this.alive();
    const used = this.h.cursor.repairs ?? 0;
    if (!verdict.ok || verdict.mergeAuthorized || used >= verdict.limits.maxRepairs) return false;
    // BUG-0338: zweimal derselbe Block → sofort halten, kein weiteres REPAIR-Budget verbrennen.
    const previous = this.h.cursor.feedback;
    if (previous && previous.gate === blocked.gate && sameBlockReason(previous.reason, blocked.message)) return false;
    const attempt = used + 1;
    this.gateEvent(blocked.gate, "red", blocked.message, this.h.cursor.pr?.url);
    this.h.note("loop.repair", `ralph-hub dark: Versuch ${attempt} von ${verdict.limits.maxRepairs} (${blocked.retry === "review" ? "neue Review" : "nacharbeiten"}) — Gate ${blocked.gate}: ${clip(blocked.message, 90)}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      attempt,
      of: verdict.limits.maxRepairs,
      retry: blocked.retry,
      gate: blocked.gate,
      reason: clip(blocked.message),
    });
    this.h.cursor.repairs = attempt;
    delete this.h.cursor.review;
    delete this.h.cursor.since;
    if (blocked.retry === "work") {
      const feedback: DarkFeedback = { gate: blocked.gate, reason: clip(blocked.message, 600), ...(blocked.log ? { log: blocked.log } : {}), ...(blocked.syncBase ? { syncBase: blocked.syncBase } : {}) };
      this.h.cursor.feedback = feedback;
      this.h.reopen(feedback);
    }
    this.enter(blocked.retry);
    return true;
  }

  /**
   * Fehlerbild der roten Checks für den Agenten. Zuerst die Annotationen der Checks (eine
   * `::error::` je Guard seit ci.yml) — kurz, und sie landen im Grund des Blocks. Ohne
   * Annotationen (altes Workflow-Layout) das Protokoll-Ende wie bisher. Vorher bekam der
   * Agent die letzten 1 MB eines Compound-Steps, dessen Ende grüner Test-Output ist — der
   * eigentliche Fehler (zeile 299 von 9.284) lag außerhalb: REPAIR-3/4 am P96-Lauf.
   */
  private async ciLog(pr: PullRequest, failed: readonly string[]): Promise<{ file?: string; summary: string }> {
    const checks = pr.checks.filter((c) => c.result === "failed" && failed.includes(c.name));
    let text = "";
    for (const c of checks.slice(0, 4)) {
      const id = checkRunId(c);
      if (!id) continue;
      const result = await this.run([this.h.gh, "api", `repos/{owner}/{repo}/check-runs/${id}/annotations`]).catch((err: unknown) => {
        if (err instanceof Closed) throw err;
        return null;
      });
      if (result?.code === 0) text += annotationsToText(result.stdout, c.name);
    }
    if (text) {
      const file = join(this.h.runDir, "ci-log.txt");
      writeFileSync(file, text);
      return { file, summary: text.trim() };
    }
    const ids = [...new Set(checks.flatMap((c) => runId(c) ?? []))].slice(0, 3);
    let log = "";
    for (const id of ids) {
      const result = await this.run([this.h.gh, "run", "view", id, "--log-failed"]).catch((err: unknown) => {
        if (err instanceof Closed) throw err;
        return null;
      });
      if (result?.code === 0) log += result.stdout;
    }
    if (!log) return { summary: "" };
    const file = join(this.h.runDir, "ci-log.txt");
    writeFileSync(file, log.slice(-LOG_CHARS));
    return { file, summary: "" };
  }

  private async block(gate: LoopDarkGateName, reason: string): Promise<void> {
    if (this.h.cursor.phase === "merge") await this.revokeAutoMerge();
    const prUrl = this.h.cursor.pr?.url;
    this.gateEvent(gate, "red", reason, prUrl);
    await this.restore(false);
    this.settle({ result: "blocked", gate, reason: clip(reason, 300), ...(prUrl ? { prUrl } : {}) });
  }

  private settle(outcome: LoopDarkOutcome): void {
    this.h.cursor.outcome = outcome;
    this.h.cursor.phase = "done";
    this.h.save();
    this.h.gate.settle(outcome);
    this.report(outcome);
  }

  /** Das Endergebnis als Ereignis — auch beim Wiederanlauf eines beendeten Laufs. */
  report(outcome: LoopDarkOutcome): void {
    const reason =
      outcome.result === "merged"
        ? "Dark-Lauf gemergt"
        : outcome.result === "shadowed"
          ? `Dark-Lauf shadowed${outcome.reason ? `: ${outcome.reason}` : " — kein Merge"}`
          : `Dark-Lauf blockiert am Gate ${outcome.gate}: ${outcome.reason}`;
    this.h.note("loop.notify", `ralph-hub: ${reason}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      status: outcome.result,
      level: outcome.result === "merged" || outcome.result === "shadowed" ? "1" : "2",
      reason: clip(reason),
      ...(outcome.result === "blocked" ? { gate: outcome.gate } : {}),
      ...(outcome.prUrl ? { prUrl: clip(outcome.prUrl, 300) } : {}),
    });
    if (outcome.result === "merged" || outcome.result === "shadowed") return;
    // ADR-0133: ein blockierter Lauf ist angehalten, nicht verloren.
    const next = "„Weiter“ nimmt den Lauf wieder auf, „Übergeben“ reicht ihn weiter";
    this.h.note("loop.hold", `ralph-hub dark: angehalten — ${next}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      gate: outcome.gate,
      reason: clip(`Gate ${outcome.gate}: ${clip(outcome.reason, 120)} — ${next}`, 240),
      ...(this.h.cursor.baseSha ? { branch: this.branch } : {}),
      ...(this.h.cursor.workDir ? { workDir: this.h.cursor.workDir } : {}),
      ...(outcome.prUrl ? { prUrl: clip(outcome.prUrl, 300) } : {}),
    });
    this.h.note("loop.command", "ralph-hub dark: angehalten", { source: "ralph-hub", mode: "dark", command: "pause", paused: true });
  }

  /** Den Checkout zurückgeben; nach einem roten Gate bleibt der Branch zur Ansicht stehen. */
  private async restore(merged: boolean): Promise<void> {
    const workDir = this.h.cursor.workDir;
    // ADR-0141: der Projekt-Checkout wurde nie berührt. Nach dem Merge räumt der Lauf seinen Worktree weg;
    // nach einem roten Gate bleibt er für „Weiter“ und zur Ansicht stehen.
    if (workDir) {
      if (merged && !this.h.closed()) {
        try {
          await this.clearWorktree(workDir, this.branch);
        } catch (err) {
          this.h.ctx.log("warn", "dark: worktree not removed", { error: String(err) });
        }
      }
      return;
    }
    const original = this.h.cursor.originalBranch;
    if (!original || this.h.closed()) return;
    try {
      const status = await this.run(["git", "status", "--porcelain"]);
      if (status.code !== 0 || status.stdout.trim() !== "") return;
      if ((await this.run(["git", "checkout", original])).code !== 0) return;
      if (merged) await this.run(["git", "branch", "-D", this.branch]);
    } catch (err) {
      this.h.ctx.log("warn", "dark: checkout not restored", { error: String(err) });
    }
  }

  /** Nur nach erteilter Freigabe kann der eigene Merge-Befehl gelaufen sein. */
  private async revokeAutoMerge(): Promise<void> {
    if ((await this.h.gate.check()).mergeAuthorized) await this.disableAutoMerge();
  }

  private async disableAutoMerge(): Promise<void> {
    const pr = this.h.cursor.pr;
    if (!pr) return;
    const failure = await runCommand(this.h.ctx, this.h.runDir, [this.h.gh, "pr", "merge", String(pr.number), "--disable-auto"], 120_000).then(
      (r) => (r.code === 0 ? null : firstLine(r.stderr)),
      (err: unknown) => String(err),
    );
    if (failure !== null) this.h.note("loop.broken", `ralph-hub dark: Auto-Merge von PR #${pr.number} nicht abschaltbar — bitte prüfen (${clip(failure, 80)})`, { reason: `Auto-Merge #${pr.number} offen` });
  }

  /** ADR-0132: Sichtbarkeit neben Git, nie ein Gate. Übersprungen wird laut. */
  private async linkTrail(): Promise<void> {
    const pr = this.h.cursor.pr;
    if (this.h.cursor.trail || !this.h.gate.linkTrail || !pr) return;
    const result = await this.h.gate
      .linkTrail({ branch: this.branch, prUrl: pr.url })
      .catch((err: unknown) => ({ linked: false, detail: err instanceof Error ? firstLine(err.message) : "unbekannter Fehler" }));
    this.alive();
    if (result.linked) {
      this.h.cursor.trail = true;
      this.h.save();
    }
    this.h.note("loop.trail", `ralph-hub dark: ${result.linked ? "Entire-Trail" : "Entire-Trail übersprungen"} — ${clip(result.detail, 140)}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      linked: result.linked,
      detail: clip(result.detail),
    });
  }

  // ── Hilfen ───────────────────────────────────────────────────────────────

  private enter(phase: DarkPhase): void {
    this.h.cursor.phase = phase;
    this.h.save();
  }

  /** `.ralph/` bleibt lokal ausgeblendet, ohne die `.gitignore` des Projekts zu ändern. */
  private async ignoreStateDir(): Promise<void> {
    if (isAbsolute(this.h.stateDirName)) return;
    const path = resolve(this.h.ctx.workdir, await this.out("verify", ["git", "rev-parse", "--git-path", "info/exclude"]));
    const line = `/${this.h.stateDirName}/`;
    const current = existsSync(path) ? readFileSync(path, "utf8") : "";
    if (current.split("\n").includes(line)) return;
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(path, `${current && !current.endsWith("\n") ? "\n" : ""}${line}\n`);
  }

  private async allow(gate: LoopDarkGateName): Promise<LoopDarkLimits> {
    const verdict = await this.h.gate.check();
    this.alive();
    if (!verdict.ok) throw new Blocked(gate, verdict.reason);
    return verdict.limits;
  }

  private alive(): void {
    if (this.abandoned || this.h.closed()) throw new Closed();
  }

  private title(): string {
    return `! ${/^BUG-/i.test(this.h.target) ? "B" : "F"} ralph: Dark-Lauf ${this.h.target}`;
  }

  private async run(argv: string[], timeoutMs = COMMAND_TIMEOUT_MS, cwd: string = this.work): Promise<CommandResult> {
    this.alive();
    // ADR-0141: Befehle des Laufs laufen in seinem Worktree, solange er keinen hat im Projekt-Checkout.
    const result = await runCommand(this.h.ctx, this.h.runDir, argv, timeoutMs, cwd !== this.h.ctx.workdir ? cwd : undefined);
    this.alive();
    return result;
  }

  private async must(gate: LoopDarkGateName, argv: string[], tries = 1, cwd: string = this.work): Promise<CommandResult> {
    let result = await this.run(argv, COMMAND_TIMEOUT_MS, cwd);
    for (let attempt = 1; result.code !== 0 && attempt < tries; attempt++) {
      await this.backoff(attempt);
      await this.allow(gate);
      result = await this.run(argv, COMMAND_TIMEOUT_MS, cwd);
    }
    if (result.code !== 0) {
      const blob = await this.h.ctx.blob(result.stderr || result.stdout || "(keine Ausgabe)").catch(() => null);
      if (blob) this.h.note("loop.report", `ralph-hub dark: Ausgabe von ${argv[1] ?? argv[0]}`, { blob: blob.hash });
      throw new Blocked(gate, `${clip(argv.slice(0, 3).join(" "), 60)} fehlgeschlagen: ${firstLine(result.stderr)}`);
    }
    return result;
  }

  /** Ein wiederholbarer Netzbefehl: kurze Störungen beenden keinen Lauf. */
  private network(gate: LoopDarkGateName, argv: string[]): Promise<CommandResult> {
    return this.must(gate, argv, NETWORK_TRIES);
  }

  private async backoff(attempt: number): Promise<void> {
    await sleep(Math.min(this.h.ciPollMs, 5_000) * attempt);
    this.alive();
  }

  private async out(gate: LoopDarkGateName, argv: string[], cwd: string = this.work): Promise<string> {
    return (await this.must(gate, argv, 1, cwd)).stdout.trim();
  }

  private gateEvent(name: LoopDarkGateName, state: "running" | "green" | "red", detail: string, prUrl?: string): void {
    this.h.note("loop.progress", `ralph-hub dark: Gate ${name} ${state === "green" ? "grün" : state === "red" ? "rot" : "läuft"} — ${detail}`, {
      source: "ralph-hub",
      epic: this.h.target,
      mode: "dark",
      gate: { name, state, detail: clip(detail) },
      ...(prUrl ? { prUrl: clip(prUrl, 300) } : {}),
    });
  }

  /** Alles, was die Pipeline beendet, läuft hier durch: rotes Gate, Fehler, Trennung. */
  private async guarded(step: () => Promise<void> | void): Promise<boolean> {
    if (this.done) return false;
    try {
      await step();
      return !this.done;
    } catch (err) {
      if (err instanceof Closed || this.abandoned || this.h.closed()) return false;
      const phase = this.h.cursor.phase as Exclude<DarkPhase, "done">;
      const blocked = err instanceof Blocked ? err : new Blocked(GATE_OF[phase] ?? "merge", err instanceof Error ? firstLine(err.message) : "unbekannter Fehler");
      if (await this.repair(blocked).catch(() => false)) return true;
      if (this.abandoned || this.h.closed()) return false;
      await this.block(blocked.gate, blocked.message);
      return false;
    }
  }
}
