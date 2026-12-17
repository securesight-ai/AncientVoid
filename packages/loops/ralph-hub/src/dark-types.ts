import type { AdapterContext, LoopDarkCriterion, LoopDarkGate, LoopDarkGateName, LoopDarkOutcome, LoopDarkPrevious, LoopSessionStarter } from "@ancientvoid/contracts";

/**
 * Ein Slice (EPIC-P105 T105.2): der Stand einer Aufgabe (oder Aufgabengruppe) des Laufs auf seinem eigenen
 * Zweig — ein PR, eine Review, ein Merge. `from` ist der Stand des Slices davor (die Basis beim ersten).
 */
export interface Slice {
  /** Kennung für den Zweignamen: die Aufgaben, begrenzt auf Zeichen von Zweignamen. */
  id: string;
  tasks: string[];
  branch: string;
  from: string;
  head: string;
  /** `verify` prüft und reviewt, `publish` schiebt und legt den PR an, `ci` wartet auf Checks, `merge` ist bereit. */
  phase: "verify" | "publish" | "ci" | "merge" | "merged";
  /** T105.1: Rot an diesem Slice → der nächste Zug arbeitet ihn nach; `cut` zieht ihn auf den neuen Stand. */
  rework?: true;
  /** War der Merge-Befehl schon freigegeben (K7) — dann wird dieser Slice nie mehr repariert. */
  authorized?: true;
  /** Geprüfter Stand der Review; ein anderer Stand heißt neue Review. */
  review?: { nonce: string; sessionId: string; since: number; head: string };
  pr?: { number: number; url: string };
  /** Beginn von CI-/Merge-Wartephase, neu angestoßene CI-Jobs, Trail (ADR-0132). */
  since?: number;
  rerun?: string[];
  trail?: true;
}

/** ADR-0129: die Phasen eines Dark-Laufs. `done` ist endgültig (K7: nichts läuft erneut).
 * `review`/`publish`/`ci`/`merge` tragen nur Läufe von vor EPIC-P105 (ein PR je Lauf); `conclude` macht daraus einen Slice. */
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
  /** EPIC-P105: die Slices des Laufs in Reihenfolge. */
  slices?: Slice[];
  /** EPIC-P105: der Lauf wartet, weil der offene Slice `id` Dateien ändert, die der nächste Zug braucht. */
  hold?: string;
  /** T105.1: Aufgaben, deren Gate je Aufgabe schon grün war, und Fehlschläge je Aufgabe. */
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
  /** T105.4: Aufgaben, die auf einen Menschen warten (`Deps=Mensch`), oder null. */
  waiting(): string | null;
  /** T105.1: erledigt gemeldete Aufgaben zurück auf offen, mit Grund in den notes. */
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
  /** Auftrag und die Kriterien eines Slices für die Review-Session ablegen. */
  writeBrief(nonce: string, criteria: readonly LoopDarkCriterion[]): void;
}

/** Was ein rotes Gate heilen kann: ein weiterer Arbeitszug oder eine neue Review. */
export type DarkRetry = "work" | "review";
