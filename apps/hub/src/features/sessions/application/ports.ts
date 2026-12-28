/**
 * EPIC-P101 T101.22 / P106 T106.61–63 — Häfen der Sessions-Fläche.
 * Kein `@ancientvoid/core`: strukturelle Häfen statt Platform-Klassen
 * (EventStore-Klasse bleibt bis T106.65 in core/platform).
 */
import type {
  AccessNeed,
  AccessProposalCard,
  AccessProposalRecord,
  AccessState,
  Adapter,
  AdapterContext,
  ArtifactRef,
  BlobRef,
  DiscoveredSession,
  EmittedEvent,
  EvalResult,
  EvalRunInput,
  HarnessFeatures,
  HubNotification,
  MainSyncSettings,
  NormalizedEvent,
  NotificationAction,
  NotificationDraft,
  RunEstimate,
  SecretHoldReport,
  SessionRecord,
  SessionSpec,
  SteerInput,
  TurnMetric,
  WorkerRunner,
} from "@ancientvoid/contracts";
import type {
  CheckoutLeases,
  CheckoutZustand,
  MainSyncMaschine,
  ManifestAufloesung,
  ManifestPforte,
  ManifestZustimmungen,
  OperationsJournal,
  WorkspaceDienste,
  WorkspaceGefaltet,
  WorkspaceLaufzeit,
} from "./workspace-ports.ts";
import type { Clock } from "../domain/clock.ts";
import type { LiveSession } from "../domain/session-state.ts";
import type { DiffHunk, SessionDiffResult } from "../domain/session-diff.ts";
import type { InputRow } from "../domain/turn-choice.ts";
export type { Clock };
export type { OperationsJournal } from "./workspace-ports.ts";

/** EPIC-P106 T106.37: wer sieht, ob eine Sitzung am PC offen ist (Bindung: discovery `claude agents`). */
export interface PcLiveLookup {
  find(nativeSessionId: string): Promise<{ kind: "interactive" | "background"; name: string | null; state: string | null } | null>;
}

/** Pfadprüfung aus workspace, gebunden in composition (P112 T112.10: Port lokal, features-isoliert). */
export type ProjectPathGuard = (projectPath: string, roots: readonly string[]) => Promise<boolean>;

/** Änderungsdiff einer Session (git), gebunden in composition (P112 T112.11). */
export interface SessionDiff {
  diff(projectPath: string, worktreeBaseSha?: string | null): Promise<SessionDiffResult>;
  fileHunks(projectPath: string, filePath: string, worktreeBaseSha?: string | null, commitSha?: string): Promise<DiffHunk[]>;
  /** EPIC-P117 T117.12: HEAD des Arbeitsorts (oder null) — der Stand, den eine Zweitmeinung des Diffs nennt (ADR-0155 §1). */
  headSha?(projectPath: string): Promise<string | null>;
}

/** Datenbankgriff — HubDatabase erfüllt das strukturell (`bigint` bei changes). */
export interface SessionsDb {
  prepare(sql: string): {
    run(...params: unknown[]): { changes: number | bigint; lastInsertRowid?: number | bigint };
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  };
}

/** Persistenz der Session-Zeilen (Tabelle `sessions`). */
export interface SessionRepository {
  list(): SessionRecord[];
  get(sessionId: string): SessionRecord | undefined;
  persist(record: SessionRecord): void;
  /** Wie `persist`, für den Ereignisstrom: übersteht einen Absturz des Hubs, wartet aber nicht bei jedem Ereignis auf die Platte. */
  persistProgress(record: SessionRecord): void;
  /** Die Session-Zeile selbst löschen (nach dem Aufräumen der Begleitzeilen). */
  remove(sessionId: string): void;
  /** SQL-Zeilen, die sonst nach dem Löschen als Orphans wachsen (Dienste, Entwürfe, Statistik …). */
  purgeSidecars(sessionId: string): void;
  /** Setzt die Herkunft einmalig; eine schon gesetzte bleibt. */
  claimOriginIntent(sessionId: string, origin: string): void;
}

/** Ein gespeicherter Entwurf (Anhänge als JSON-Liste). */
export interface DraftRecord {
  text: string;
  attachmentIds: string;
  revision: number;
  updatedAt: string;
  device: string | null;
}

/** Fachlicher Speicher der Entwürfe je Session (T112.125). */
export interface DraftRepository {
  find(sessionId: string): DraftRecord | undefined;
  /** Legt den Entwurf an oder ersetzt ihn; die Zeile bleibt, damit die Revision weiterzählt. */
  upsert(sessionId: string, draft: DraftRecord): void;
}

interface NotificationWrite {
  sessionId: string;
  level: string;
  title: string;
  detail: string | null;
  kind: string;
  createdAt: string;
  /** JSON der Aktion oder null. */
  action: string | null;
  messageKey: string | null;
  /** JSON der Parameter oder null. */
  params: string | null;
}

export interface NotificationRow {
  id: number;
  sessionId: string;
  level: HubNotification["level"];
  title: string;
  detail: string | null;
  kind: string;
  createdAt: string;
  action: string | null;
  messageKey: string | null;
  params: string | null;
}

/** Fachlicher Speicher der Hub-Meldungen (T112.125). */
export interface NotificationRepository {
  /** Liefert die neue Id. */
  insert(n: NotificationWrite): number;
  prune(olderThan: string): void;
  /** Neueste zuerst, nur nach `afterId` und ab `since`. */
  recent(afterId: number, since: string, limit: number): NotificationRow[];
  lastId(): number | null;
  /** Wurde zu diesem Namen schon eine Meldung dieser Art gesendet? */
  told(sessionId: string, kind: string, name: string): boolean;
}

/**
 * EPIC-P117 T117.4: die Auftrags-IDs einer Session (Tabelle `session_inputs`) — gesehen, und für
 * die Einmalwahl Hash und Stand (ADR-0155 §2). Erfüllt von `createSessionInputs` (infrastructure).
 */
export interface SessionInputs {
  seen(sessionId: string, inputId: string): boolean;
  /** Trägt eine angesehene Eingabe nach positivem Ack nach — ohne Hash, `accepted` (Alter Bestand, normaler Prompt). */
  commit(sessionId: string, inputId: string): void;
  row(sessionId: string, inputId: string): InputRow | undefined;
  /** Der Anspruch einer Einmalwahl: nur eine neue oder gescheiterte Auftrags-ID wird `pending`. */
  claim(sessionId: string, inputId: string, contentHash: string): boolean;
  settle(sessionId: string, inputId: string, state: "accepted" | "failed"): void;
}

/**
 * JSONL-/Blob-Ereignisspeicher aus Sicht von sessions.
 * Erfüllt von EventStore (core/platform); Migrationen bleiben bis T106.65 dort.
 */
export interface EventLog {
  directory(): string;
  initSession(sessionId: string): Promise<void>;
  writeBlob(sessionId: string, data: string | Uint8Array): Promise<BlobRef>;
  readBlob(sessionId: string, hash: string): Promise<Buffer>;
  append(sessionId: string, events: NormalizedEvent[]): Promise<NormalizedEvent[]>;
  flush(sessionId?: string): Promise<void>;
  replay(sessionId: string): Promise<NormalizedEvent[]>;
  tail(sessionId: string, afterSeq: number, limit?: number): Promise<NormalizedEvent[]>;
  /** Alles nach `afterSeq` in einem Durchlauf, stapelweise — für Auswertungen über die ganze Historie. */
  scan(sessionId: string, afterSeq: number, batchSize?: number): AsyncIterable<NormalizedEvent[]>;
  saveSnapshot(sessionId: string, snapshot: unknown): Promise<void>;
  loadSnapshot<T>(sessionId: string): Promise<T | null>;
  destroySession(sessionId: string): Promise<void>;
}

/** Worker-Laufzeit (tmux/process) — Composition reicht WorkerRunner. */
export type WorkerPort = WorkerRunner;

/** Ein registrierter Adapter, wie sessions ihn liest (erfüllt von AdapterRegistry). */
interface AdapterEintrag {
  id: string;
  module: string;
  adapter: Adapter;
  capabilities: ReturnType<Adapter["capabilities"]>;
  config?: Readonly<Record<string, unknown>>;
}

/** Registrierte Adapter — Composition bindet AdapterRegistry. */
export interface AdapterPort {
  get(id: string): AdapterEintrag | undefined;
  require(id: string): AdapterEintrag;
}

/** Gespeicherte Hub-Benachrichtigungen an Nebenkanäle (z. B. Web Push). */
export interface Notifier {
  notify(n: HubNotification): unknown;
}

/** Ein Antrag an die Modell-Pforte (nur die Felder, die sessions füllt). */
interface PforteAntrag {
  readonly endpoint: string;
  readonly inhaber: string;
  readonly priorität: "interaktiv" | "hintergrund";
  readonly warum: string;
  readonly promptToken: number | null;
  readonly maxToken: number | null;
}

/**
 * EPIC-P106 T106.4 — die Modell-Pforte aus Sicht von sessions (Implementierung: inference,
 * gebunden in der Composition). Nur die Methoden, die sessions nutzt.
 */
export interface InferenzPforte {
  durchlassen<T>(antrag: PforteAntrag, fn: () => Promise<T>): Promise<T>;
  frei(endpoint: string, inhaber: string): boolean;
  reservieren(antrag: PforteAntrag): boolean;
  freigeben(endpoint: string, inhaber: string): void;
  schluessel(endpoint: string): string | null;
  /** Weckruf, wenn ein Platz frei wird (setzt der SessionManager auf sich selbst). */
  setzeWeckruf(fn: ((endpoint: string, inhaber: string) => void) | null): void;
}

/** EPIC-P106 T106.4 — Modell für Sitzungstitel (EPIC-P15 T15.5); erfüllt von der Planner-Konfiguration. */
export interface TitleModelConfig {
  url: string;
  model: string;
  apiKey?: string | undefined;
  /** Die Netzfunktion — gebunden in `composition/` (T112.150, N26), nie der globale `fetch`. */
  fetch: typeof fetch;
  timeoutMs?: number;
  pforte?: InferenzPforte | undefined;
}

/** Ergebnisse eines Zugs sammeln und sichern (EPIC-P92; erfüllt von artifacts). */
/** Die Form liegt in contracts (T106.56) — sessions nutzt sie als Hafen-Signatur. */
export type { NotificationDraft } from "@ancientvoid/contracts";

export interface ArtifactSammler {
  collect(input: {
    root: string;
    sessionId: string;
    sinceMs: number;
    untilMs: number;
    written?: readonly string[];
    named?: readonly string[];
    knownHashes?: ReadonlySet<string>;
    addedSinceRef?: string | null;
  }): Promise<{ artifacts: ArtifactRef[]; omitted: number; reason: string | null }>;
  snapshot?(input: { sessionId: string; root: string; path: string; name?: string }): Promise<{ attachmentId: string } | { error: string; detail: string }>;
  /** BUG-0383: gesicherte Ergebnisse der Session aus der Ablage nehmen (Löschen einer Session). */
  purgeSession?(sessionId: string): Promise<void>;
}

/** BUG-0384: Geräte-Token widerrufen — sessions kennt nur diesen Griff, die Ablage liegt in identity. */
export interface TokenWiderruf {
  revoke(label: string): number;
}

/** Ein gespiegeltes OpenCode-Ereignis (discovery). */
interface MirrorEreignis {
  type: "user" | "assistant" | "thinking" | "tool_use" | "tool_result";
  summary: string;
  payload: Record<string, unknown>;
  ts: string;
}

/**
 * EPIC-P106 T106.4 — was sessions von anderen core-Modulen braucht (Kai: Interfaces mit
 * Dependency Injection, Weg A). Gebunden nur in apps/hub/src/composition/session-collaborators.ts;
 * Tests bauen den SessionManager über test/support/session-manager.ts.
 */
export interface SessionCollaborators {
  discovery: {
    dedupeDiscovered(items: readonly DiscoveredSession[]): DiscoveredSession[];
    filterDiscovered(items: readonly DiscoveredSession[], query: { q?: string; adapter?: string }): DiscoveredSession[];
    pageDiscovered(items: readonly DiscoveredSession[], cursor: number, limit: number): { items: DiscoveredSession[]; nextCursor: number | null };
    defaultOpencodeDataDir(): string;
    readOpenCodeMirrorDelta(
      dataDir: string,
      nativeId: string,
      sinceMs: number,
    ): { info: { title: string | null; project: string | null; lastActivityMs: number | null }; watermark: number; events: MirrorEreignis[] } | null;
  };
  skills: {
    resolveSkillChain(projectPath: string, skillName: string): Promise<{ names: string[]; block: string; agentsOnly?: boolean } | null>;
    withSkillChain(prompt: string, block: string): string;
  };
  notifications: {
    notificationHorizonCutoff(now?: Date): string;
    notificationFor(event: NormalizedEvent, ctx: { adapter: string; project: string }): NotificationDraft | null;
    projectName(project: string): string;
    parseNotificationAction(raw: string | null | undefined): NotificationAction | null;
    parseNotificationParams(raw: string | null | undefined): Record<string, string | number> | undefined;
  };
  artifacts: {
    namedPathsOfText(text: string): string[];
    writtenPathsOfToolUse(event: { type: string; payload: Record<string, unknown> }): string[];
    relativeHint(root: string, hint: string): string | null;
  };
  harness: {
    refuseSteer(features: HarnessFeatures, adapter: string, input: SteerInput): string | null;
    refuseSpec(features: HarnessFeatures, adapter: string, spec: Pick<SessionSpec, "model" | "args" | "attachments">): string | null;
  };
  /** EPIC-P106 T106.4 Teil 3: Zugänge und Geheimnis-Wacht (Implementierung: access). */
  access: {
    secretHold(path: string, input: unknown): GeheimnisGehalten | null;
    accessHint(state: AccessState, command: string): string | null;
    notices(options: { file: { state(): AccessState }; told(sessionId: string, kind: string, name: string): boolean; proposals?: { cardFor: AccessVorschlaege["cardFor"] } }): AccessHinweise;
  };
  /** EPIC-P106 T106.4 Teil 3b (B1): Instanzen bindet die Composition einmal (geteilte
   * Identität zählt), die Funktionen sind Aufrufe in approvals/workspace. */
  approvals: { operations: OperationsJournal };
  workspace: {
    runtime: WorkspaceLaufzeit;
    services: WorkspaceDienste;
    manifestApprovals: ManifestZustimmungen;
    checkoutLeases: CheckoutLeases;
    mainSyncEngine(): MainSyncMaschine;
    resolveManifest(projectPath: string, baseSha: string | null): Promise<ManifestAufloesung>;
    gateManifest(resolved: ManifestAufloesung, project: string, baseSha: string | null): ManifestPforte;
    foldWorkspaceState(events: readonly { payload?: unknown }[]): WorkspaceGefaltet | null;
    canonicalCheckout(project: string): Promise<{ checkoutId: string; isGit: boolean }>;
    /** BUG-0362: Checkout ohne benutzbaren Arbeitsbaum — kein Nicht-Git-Ordner, der Fehler geht durch. */
    isUnusableCheckout(err: unknown): boolean;
    checkoutState(checkoutId: string): Promise<CheckoutZustand>;
    resolveMainBranch(projectPath: string, settings: Pick<MainSyncSettings, "defaultBranch">): Promise<string>;
    fetchMainBranch(projectPath: string, branch: string, timeoutSec: number): Promise<void>;
    classifyFetchError(err: unknown): { reason: "timeout" | "auth" | "offline" | "unknown"; detail: string };
    originRemoteUrl(projectPath: string): Promise<string | null>;
  };
  /** EPIC-P106 T106.4 Teil 3: Zug-Messwerte und Auswertung (Implementierung: runs). */
  runs: {
    turnMetrics(db: SessionsDb): TurnMesswerte;
    /** EPIC-P117 T117.16: the third argument resolves texts the store offloaded (K5) — null = unreadable. */
    deriveTurnMetrics(events: readonly NormalizedEvent[], who: { sessionId: string; adapter: string; model: string | null }, offloadedTextSize?: (blobRef: string) => number | null): TurnMetric[];
    readEvaluation(store: EventLog, sessionId: string): Promise<EvalResult | null>;
    measureEvaluationPhase(phase: EvalRunInput["phases"][number], session: SessionRecord, events: readonly NormalizedEvent[], outcome?: EvalRunInput["outcome"]): EvalResult["phases"][number];
  };
}

/**
 * EPIC-P106 T106.4 Teil 3: die Antwort „nichts übergeben“ — Pfad, Namen, Code und Text,
 * nie der Wert. Implementierung: `access.SecretHeldError`.
 */
export interface GeheimnisGehalten extends SecretHoldReport {
  readonly code: string;
  readonly message: string;
}

/** Zugangs-Meldungen aus den Ereignissen eines Zugs. Implementierung: `access.AccessNotices`. */
export interface AccessHinweise {
  for(sessionId: string, events: readonly EmittedEvent[]): EmittedEvent[];
}

/**
 * EPIC-P124 T124.4: die Vorschläge für einen Zugang, wie sessions sie braucht (Implementierung:
 * `access.AccessProposals`). Eine Karte entsteht im Zug (`cardFor`), ihr Ergebnis kommt von außen.
 */
export interface AccessVorschlaege {
  /** Eine Karte, wenn der Vorschlag neu ist; der offene Datensatz, wenn er schon gemeldet war. */
  cardFor(sessionId: string, need: AccessNeed): { card: AccessProposalCard } | { record: AccessProposalRecord } | null;
  bind(sink: { tell(sessionId: string, event: { type: "system"; summary: string; payload: Record<string, unknown> }): Promise<void> }): void;
}

/** Zug-Messwerte lesen und fortschreiben. Implementierung: `runs.TurnMetricStore`. */
export interface TurnMesswerte {
  estimate(adapter: string, model: string | null, sessionId?: string): RunEstimate;
  listBySession(sessionId: string): TurnMetric[];
  summary(): TurnZusammenfassung[];
  hasSession(sessionId: string): boolean;
  replaceSession(sessionId: string, turns: readonly TurnMetric[]): void;
}

/** Zugdauer je Adapter und Modell — die Liste der Übersichtsseite. */
export interface TurnZusammenfassung {
  adapter: string;
  model: string | null;
  turns: number;
  medianMs: number | null;
}


/** Adapter mit Idle-Resume (strukturell; früher core/platform). */
export type ResumableAdapter = Adapter & {
  resumesWhileIdle?(sessionId: string): Promise<boolean>;
  detach?(sessionId: string): Promise<void>;
  endsOnHandover?(sessionId: string): Promise<boolean>;
};

/** Event-Redaktion (Composition bindet core/platform redactEvent). */
export type EventRedactor = <E extends Pick<NormalizedEvent, "type" | "summary" | "payload">>(event: E) => E;

/** Factory für AdapterContext — Composition/Tests injizieren (früher makeContext in der Kette). */
export type AdapterContextFactory = (session: LiveSession) => AdapterContext;
