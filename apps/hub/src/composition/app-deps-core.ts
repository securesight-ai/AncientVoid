import type { HubConfig } from "./config.ts";
/**
 * Eingabe der App-Fabrik `createHubApp` (EPIC-P106 T106.67: aus app.ts gelöst, damit die Routen-Registrierung
 * sie ohne Rückimport kennt). Jedes Feld gehört einem Feature; die Fabrik leitet nichts daraus ab, was sie
 * nicht selbst braucht.
 */
import type { HubSwarm } from "../features/swarm/index.ts";
import type { Pforte } from "../features/inference/application/pforte.ts";
import type { InferenceTracker } from "../features/inference/application/tracker.ts";
import type { PushFacade } from "../features/push/application/api.ts";
import type { HubDatabase } from "./db.ts";
import type { SettingsStore } from "../features/sessions/infrastructure/settings-store.ts";
import type { AdapterRegistry } from "./adapter-registry.ts";
import type { SessionsApi } from "../features/sessions/application/api.ts";
import type { MainSyncSettingsService } from "../features/workspace/application/main-sync-settings.ts";
import type { DarkFactory } from "../features/dark-factory/application/factory.ts";
import type { DarkTriggers } from "../features/dark-factory/application/triggers.ts";
import type { AutomationService } from "../features/automations/application/service.ts";
import type { KnowledgeService } from "../features/knowledge/application/knowledge.service.ts";
import type { ExternalJobsService } from "../features/automations/application/external-jobs.ts";
import type { TokenServiceApi } from "../features/identity/application/api.ts";
import type { AttachmentApi } from "../features/attachments/application/api.ts";
import type { DesktopFacade } from "../features/desktop/application/api.ts";
import type { AccessInventorySource, AccessProposalsSource, AccessStateSource } from "../features/access/application/ports.ts";
import type { SessionAuth } from "../shared/session/index.ts";
import type { TeamPairingService } from "../features/team/index.ts";
import type { ScanService } from "../features/scan/index.ts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AuthOptions } from "../shared/session/auth.ts";
import type { SttConfig, SttEngine } from "../features/voice/index.ts";
import type { ChatConfig, ChatEngines } from "../features/chat/index.ts";
import type { TerminalConfigEntry } from "../features/terminal/presentation/terminal.routes.ts";
import type { MediaRouteDeps } from "../features/media/presentation/media.routes.ts";
import type { FabricService } from "./fabric.ts";


/** Opaque Vault-HTTP (Composition liefert createVaultFeature); kein Feature-Import hier. */
export interface VaultHttpRegistration {
  registerRoutes(
    app: FastifyInstance,
    opts: { callerLabel(req: FastifyRequest): string | null },
  ): void;
}

import type { PlayerBridge } from "../features/player/index.ts";

/** Kern-Eingaben der App-Fabrik: Session, Identität, Datenbank, Auth, Persistenz. */
export interface AppDepsCore {
  /** T7.10: attachments and hub settings (Gemini key). */
  attachments: AttachmentApi;
  settings: SettingsStore;
  /** EPIC-P101 T101.14: verdrahtetes Vault-Feature; fehlt → 501. */
  vault: VaultHttpRegistration;
  /** EPIC-P97 (ADR-0137): the secrets file — without it the route answers 501. */
  access: AccessStateSource;
  accessWatch: AccessInventorySource;
  /** EPIC-P124 T124.4: die Vorschläge für einen Zugang — fehlt die Angabe, antworten ihre Routen 501. */
  accessProposals?: AccessProposalsSource | null | undefined;
  /** T67.3/T106.41: Main-Sync via Feature-Fabrik; ohne Angabe 501. */
  mainSync: MainSyncSettingsService;
  /** EPIC-P41 (ADR-0064): Automationen — ohne Angabe ehrliche Abschaltung (501). */
  automations: AutomationService;
  /** EPIC-P73 (ADR-0094): Forge-Token-Dateien aus der Config — die PWA darf
   * Tokens eintragen (Datei schreiben), sie aber nie zurücklesen. T112.134: Pflicht, immer ein Objekt
   * (`{}` ohne Token-Datei) — ein fehlendes Feld hatte für den einzigen Leser dieselbe Bedeutung wie `{}`. */
  reportServices?: HubConfig["reportServices"];
  forgeTokens: { githubTokenFile?: string };
  /** EPIC-P74 (ADR-0096): Wissensquellen (Tests injizieren hier ein fetch). */
  knowledge: KnowledgeService;
  /** EPIC-P73 (ADR-0094): externe Auto-Jobs (GitHub-Actions, Issue-Bridge). */
  externalJobs: ExternalJobsService;
  swarm: HubSwarm;
  /** EPIC-P83 (ADR-0118 §7): Kopplungsdienst — nur mit `team.listen` vorhanden. */
  teamPairing: TeamPairingService;
  /** EPIC-P80 (ADR-0118): Pentest-Scan — ohne Konfiguration erklären die Routen die Lage (K10). */
  scan: ScanService;
  /** EPIC-P91 (ADR-0129): Bremsen und Auslöser der Dark Factory — ohne Angabe 501. */
  darkFactory: DarkFactory;
  darkTriggers: DarkTriggers;
  /** EPIC-P96 T96.11: Fabric-Observability — ohne Angabe 501. */
  fabric: FabricService;
  /** EPIC-P101 T101.22 / T106.64: Sessions-API (Composition); Routen via bindSessionsFeature. */
  session: SessionsApi;
  /** EPIC-P101 T101.21: Auth-Port (E2). T112.134: Pflicht — `boot-app` übergibt `wireSessionAuth(tokens)`,
   * der Test-Builder `sessionAuthFrom(auth.tokens)`; die Fabrik fällt nie still auf die Tokens zurück. */
  sessionAuth: SessionAuth;
  tokens: TokenServiceApi;
  /** EPIC-P106 T106.42: der eine Datenbankgriff der Composition (fleet, Entwürfe, Auth). */
  db: HubDatabase;
  registry: AdapterRegistry;
  auth: AuthOptions;
  /** Bleibt optional (T112.134): nicht konfiguriert ist ein echter Zustand — ohne Verzeichnis dienen
   * `app-static.ts` und `deploymentIdentity` keine PWA-Dateien. */
  pwaDir?: string;
  /** T1.5-4: host paths to scan for git repos, offered as session projects. T112.134: Pflicht, `[]` statt fehlend. */
  projectRoots: string[];
  /** BUG-0388: Ordnernamen, die discoverProjects überspringt. T112.134: Pflicht, `[]` statt fehlend. */
  projectIgnore: string[];
  /** T8.3: Web Push (optional — off unless a person enables it). */
  push: PushFacade;
  /** T10.2: local speech-to-text (ADR-0028); `fetch` ist die Test-Attrappe — composition bindet sie als VoiceHttp. */
  stt?: SttConfig & { fetch?: typeof fetch };
  /** ADR-0195: die eigene Spracherkennung, die der Hub selbst einrichtet; fehlt nur in Tests. */
  sttEngine?: SttEngine;
  /** Bleibt optional (T112.134): Test-Schnittstelle — nur Tests injizieren hier einen Attrappen-`fetch` für die
   * TTS-Routen (EPIC-P75); fehlend nimmt die Route die globale `fetch`. */
  ttsFetch?: typeof fetch;
  /** Bleibt optional (T112.134): Test-Schnittstelle für die Inferenz-Modell-Routen (BUG-0258); fehlend ruft
   * `wireInference` die globale `fetch`. */
  inferenceFetch?: typeof fetch;
  inference: InferenceTracker; // EPIC-P79 / ADR-0125 Token-Tempo
  /** BUG-0272 (ADR-0116): Pforte pro Modell-Endpoint — nur gesetzt, wenn
   * `inference.gate` konfiguriert ist. Die Route zeigt, wer auf Strata wartet. */
  inferenzPforte: Pforte;
  /** ADR-0087: Allowlist für den PWA-Terminal-Tab. T112.134: Pflicht, `[]` statt fehlend. */
  terminals: readonly TerminalConfigEntry[];
  /** Chat-Fassade WP1: das `chat`-Feld aus `hub.config.json`; `null` = auf diesem Hub gibt es keinen Chat. */
  chat: ChatConfig | null;
  /** ADR-0199: die lokalen Modelle des Chats — dieselbe Auskunft, nach der sich die Warteschlange der Sessions richtet. */
  chatEngines: ChatEngines;
  /** EPIC-P11: desktop companion (ADR-0031). */
  desktop: DesktopFacade;
  /** EPIC-P10.5: video analysis (ADR-0030). */
  media: Omit<MediaRouteDeps, "settings" | "io">;
  /** EPIC-P104 (ADR-0147): Medien-Hub — cliamp-Brücke, ohne Angabe keine Routen. */
  player: { bridge: PlayerBridge };
}
