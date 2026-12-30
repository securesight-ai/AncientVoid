import type { ReviewsFeature } from "../features/reviews/index.ts";
/**
 * Eingabe der App-Fabrik `createHubApp` (EPIC-P106 T106.67: aus app.ts gelöst, damit die Routen-Registrierung
 * sie ohne Rückimport kennt). Jedes Feld gehört einem Feature; die Fabrik leitet nichts daraus ab, was sie
 * nicht selbst braucht.
 */
import type { AccountQuotaReader } from "../features/harness/index.ts";
import type { ApprovalsApi, OperationsApi } from "../features/approvals/application/api.ts";
import type { ActionDefinition } from "@ancientvoid/contracts";
import type { SessionTextIndex } from "../features/search/application/session-text-index.ts";
import type { Conversations } from "../features/search/index.ts";
import type { Nearby } from "../features/nearby/index.ts";
import type { LoopRegistry } from "../features/loops/application/registry.ts";
import type { ForgeServiceApi } from "../features/forge/application/ports.ts";
import type { DiagnosticsApi, ProjectTrustPort } from "../features/diagnostics/application/api.ts";
import type { PlannerModelConfig } from "../features/commands/application/model.ts";
import type { ProbeRunner } from "../features/harness/application/api.ts";
import type { StatisticsService } from "../features/statistics/application/statistics-report.ts";
import type { HubMetrics, DiscoverySource } from "@ancientvoid/contracts";
import type { RelyingPartiesConfig, WebAuthnStoreApi } from "../features/identity/application/api.ts";
import type { ClaudeLiveApi } from "../features/discovery/application/api.ts";
import type { FleetApi } from "../features/fleet/application/ports.ts";
import type { BrowserService } from "./browser.ts";
import type { DeviceService } from "./devices.ts";
import type { HostMetricsService } from "./hostmetrics.ts";
import type { AiMetricsSampler } from "./aimetrics.ts";
import type { NetzFeature } from "./netz.ts";
import type { PullRequestLookup, WorkStateLookup } from "../features/sessions/index.ts";


/** Feature-Eingaben der App-Fabrik: je optionaler Dienst, den ein Feature beisteuert. */
export interface AppDepsFeatures {
  /** T9.2: local model for text commands (ADR-0027). Bleibt optional (T112.134): nicht konfiguriert ist ein
   * echter Zustand — ohne Modell gibt es keinen lokalen Umbenenner, die Medien-Analyse ohne Zusammenfassung. */
  assistantModel?: PlannerModelConfig;
  /** T7.6: registered actions from the config. T112.134: Pflicht, `[]` statt fehlend. */
  actions: ActionDefinition[];
  /** Aktionen, die eine Automation als Skript-Ziel wählen darf: die konfigurierten und die des Hubs. */
  automationActions: ActionDefinition[];
  /** EPIC-P19: Loops / Dark Factories. T112.134: Pflicht — `boot-app` reicht die Registry des Boot-Pfads,
   * der Test-Builder eine leere; die Fabrik baut keine eigene mehr. */
  loops: LoopRegistry;
  /** EPIC-P36: Review-Notizen (Journal+Snapshot, ADR-0055). Ohne Angabe
   * bleiben die Review-Routen aus (501-Muster wie Approvals/WebAuthn). */
  reviews: ReviewsFeature;
  /** EPIC-P46 (ADR-0058 §9): Projekt-Freigaben für Diagnose-Prüfer. */
  trust: ProjectTrustPort;
  /** EPIC-P106 T106.43: die Diagnoseverfahren, an die Häfen der Composition gebunden. T112.134: Pflicht —
   * `boot-app` und der Test-Builder übergeben `wireDiagnostics(db)`. */
  diagnostics: DiagnosticsApi;
  /** EPIC-P39 (ADR-0059): Browser-Arbeitsplatz. */
  browser: BrowserService;
  /** EPIC-P42 (ADR-0067): Android-Testgeräte — ohne Angabe ehrliche Abschaltung (501). */
  devices: DeviceService;
  /** EPIC-P37 (ADR-0056): Forge-Dienst — ohne Angabe ehrliche Abschaltung. */
  forge: ForgeServiceApi;
  /** T2.4: optional, mirrors SessionManager's own optional approvals —
   * omitting it disables the /api/approvals routes (501), not a crash. */
  approvals: ApprovalsApi;
  /** T74.6/EPIC-P106 T106.4 (B1): OperationStore der Hub-Laufzeit — sessions hält
   * ihn nicht mehr; knowledge und scan bekommen genau diese Instanz. */
  operations: OperationsApi;
  /** T2.5: optional — omitting it disables the /api/webauthn/* and
   * /api/approvals/:id/webauthn/* routes (501, not a crash). */
  webauthn: { store: WebAuthnStoreApi; config: RelyingPartiesConfig };
  /** T3.9: local-only storage root for the prompt-optimizer learning-loop
   * feedback file. Omitting it disables POST /api/prompt-optimizer/
   * feedback (501) — same optional pattern as approvals/webauthn above.
   * Bleibt optional (T112.134): Routen behandeln „kein dataDir“ ausdrücklich anders als jeden Wert
   * (Runs- und Entire-Dienst aus, 501 statt Dateien unter einem ersetzten Verzeichnis). */
  dataDir?: string;
  /** Real user request (2026-09-19): "same session on the phone and my
   * desktop terminal" — already true today for every tmux-backed worker
   * (ADR-P0-3: workers run in tmux specifically so they're attachable),
   * just never surfaced. `WorkerRunner.kind` ("tmux" | "process") decides
   * whether `GET /api/sessions[/:id]` includes a real `attachCmd` —
   * omitting it (or a non-tmux runner) simply omits the field, never a
   * fabricated command for a runner that has no attachable pane. T112.134: Pflicht — der Test-Builder
   * gibt `"process"`, für den einzigen Leser (`wireAttachCmd`) derselbe Fall wie bisher fehlend. */
  workerRunnerKind: string;
  /** ADR-0010: EventStore probe for /api/health and /api/ready. */
  store: { probe(): Promise<void> };
  /** T112.134: Pflicht — `bootRuntime` baut den Zähler immer, `boot-app` reicht ihn durch; fehlend ist nie ein
   * Produktionszustand und würde eine gerissene Leitung verstecken (leerer Schnappschuss). Wer ohne Zähler
   * prüft, übergibt `disabled("metrics")`: `liveDeps` wirft es vor jedem Leser weg — dieselbe Wirkung wie
   * früher das fehlende Feld. */
  metrics: HubMetrics;
  /** T112.134: Pflicht — `boot-app` übergibt den Start der Laufzeit, der Test-Builder `Date.now()`. */
  startedAt: number;
  /** T112.134: Pflicht, `[]` statt fehlend. */
  discoverySources: DiscoverySource[];
  /** EPIC-P15 T15.4: which Claude sessions are open at the PC. */
  claudeLive: ClaudeLiveApi;
  /** Bleibt optional (T112.134): Test-Schnittstelle — nur Tests geben eine Sonde vor; fehlend nimmt `wireHarness`
   * `spawnProbeRunner()`. */
  probeRunner?: ProbeRunner;
  /** Bleibt optional (T112.134): Test-Schnittstelle für die Liste `/api/sessions` (EPIC-P123 T123.2) — nur Tests geben
   * einen Leser für den Arbeitsstand vor; fehlend misst `wireWorkStates` mit Git im Hintergrund. */
  workStates?: WorkStateLookup;
  /** Bleibt optional (T112.134): Test-Schnittstelle für die Liste `/api/sessions` (EPIC-P123 T123.3) — nur Tests geben
   * einen Leser für den PR-Zustand vor; fehlend liest `wirePullRequests` am Forge im Hintergrund. */
  pullRequests?: PullRequestLookup;
  /** Bleibt optional (T112.134): `forge.gitlab.host` aus der Config — `boot-app` übergibt ihn, der Test-Builder nichts;
   * er nennt den zweiten GitLab-Host neben `gitlab.com`. */
  forgeGitlabHost?: string;
  /** EPIC-P6: this hub's host id in the fleet. T112.134: Pflicht — `boot-app` rechnet `toHostId(hostname())`,
   * der Test-Builder gibt `DEFAULT_HOST_ID`; die Fabrik hat keinen stillen Default mehr. */
  hostId: string;
  /** 2026-10-26: readable host name for fleet views. Bleibt optional (T112.134): fehlend heißt für die
   * Fleet-Routen `hostname()`, für Aimetrics `hostId`, für die System-Route „kein Label“ — drei Wirkungen,
   * die kein Builder-Wert zugleich nachbildet. */
  hostLabel?: string;
  /** EPIC-P6: invites and paired peers. EPIC-P106 T106.6: die API des Features fleet. T112.134: Pflicht —
   * `boot-app` und der Test-Builder übergeben `wireFleet({ db, tokens }).api`, ein Test einen Store mit Attrappen-Peers. */
  fleet: FleetApi;
  /** EPIC-P56 T56.3: Statistik-Rollup der Statistik-Seite (ohne Angabe 501). */
  statistics: StatisticsService;
  /** Suche (Nachschärfe 2026-11-22): Volltextindex über die Sessiontexte.
   * Ohne Angabe antwortet die Session-Suche 501 statt so zu tun, als gäbe es
   * nichts zu finden. */
  /** Orte in der Nähe (ADR-0193); ohne Angabe antwortet die Route 501. */
  nearby?: Nearby;
  search: { transcript: SessionTextIndex; /** Gesprächssuche des Chats (ADR-0191). */ conversations?: Conversations };
  /** EPIC-P81 (ADR-0117): Host-Metriken; ohne Angabe leere Host-Liste. */
  hostMetrics: HostMetricsService;
  /** Peer-Reports mergen (Default true). T112.134: Pflicht, `true` statt fehlend. */
  hostMetricsMergePeers: boolean;
  /** EPIC-P95: Anbieterkonten (GLM, DeepSeek). Optional: fehlend ist „keine eingetragen“. */
  accountQuota?: AccountQuotaReader;
  /** EPIC-P59 (ADR-0078): Sampler für die Metrik-Seite; ohne Angabe leere Quelle-Liste. */
  aimetrics: AiMetricsSampler;
  /** Peer-Reports mergen (Default true, wenn aiMetrics gesetzt). Bleibt optional (T112.134): gehört zur
   * Konfiguration `aiMetrics`; ohne Sampler ist der Schalter bedeutungslos, `wireAiMetrics` liest `?? false`. */
  aimetricsMergePeers?: boolean;
  /** EPIC-P110 (ADR-0154): Netz-Zustand — ohne Angabe 501. */
  netz: NetzFeature;
  /** Tests only: where the request log goes (default stdout). Bleibt optional (T112.134): fehlend ist Fastifys
   * Standard-Ausgabe, die kein Wert des Builders nachbildet. */
  logStream?: { write(message: string): void };
}
