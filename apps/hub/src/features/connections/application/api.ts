/**
 * EPIC-P106 T106.71: öffentliche Seite des Verbindungs-Features (D2). Routen und Komposition halten
 * sich an diese Typen — nie an `infrastructure/*`. Die gespeicherten Formen wohnen hier, damit die
 * Schicht darunter sie importieren kann, ohne dass ein Typzyklus entsteht.
 */
import type {
  CustomModel,
  CustomModelInput,
  EndpointEntryView,
  EndpointEntryInput,
  EndpointProbe,
  ModelOption,
  PiProviderInput,
  VoidWardenConnectionInput,
} from "@ancientvoid/contracts";

/** Gespeicherte VoidWarden-Instanz — das Token selbst kennt nur die Token-Tabelle (als Hash). */
export interface StoredVoidWarden {
  id: string;
  name: string;
  endpoint?: string;
  tokenLabel: string;
  createdAt: string;
}

/** Gespeicherter Endpoint — vom Schlüssel liegt hier nur der sha256-Hash, nie der Klartext. */
export interface StoredEndpoint {
  id: string;
  name: string;
  kind: EndpointEntryView["kind"];
  baseUrl: string;
  apiKeyHash: string | null;
  models: string[];
  createdAt: string;
  probe: EndpointProbe | null;
}

export type ProviderWriteResult = { ok: true; created: boolean; backup: string | null } | { ok: false; status: 409 | 422; detail: string };

/** VoidWarden-Instanzen und Modell-/Tool-Endpoints: die Registry des Optionsbereichs. */
interface ConnectionRegistry {
  listVoidWarden(): StoredVoidWarden[];
  addVoidWarden(input: VoidWardenConnectionInput, tokenLabel: string, now?: () => Date): StoredVoidWarden;
  updateVoidWarden(id: string, input: VoidWardenConnectionInput, tokenLabel?: string): StoredVoidWarden | null;
  removeVoidWarden(id: string): StoredVoidWarden | null;
  selectedReport(owner: string): string | null;
  selectReport(owner: string, id: string | null): void;
  listEndpoints(): StoredEndpoint[];
  addEndpoint(input: EndpointEntryInput, now?: () => Date): StoredEndpoint;
  updateEndpoint(id: string, input: EndpointEntryInput): StoredEndpoint | null;
  removeEndpoint(id: string): boolean;
  recordProbe(id: string, probe: EndpointProbe): StoredEndpoint | null;
}

/** ADR-0060: eigenes Modellregister — ergänzt den Adapter-Katalog, ersetzt ihn nie. */
interface CustomModelRegistry {
  list(): CustomModel[];
  add(input: CustomModelInput): CustomModel;
  remove(id: string): boolean;
  merge(adapterId: string, catalog: ModelOption[] | null): { models: ModelOption[]; customIds: string[] };
}

/** ADR-0094: Status der GitHub-Token-Datei — Token selbst nie im Ergebnis. */
export type GithubTokenStatus = { tokenFile: string | null; present: boolean };

/** Was die Composition durchreicht: beides Registry-Objekte, keine Klassen, kein Kern-Import. */
export interface ConnectionsApi {
  /** Kurze Zufallskennung (8 Zeichen) für das Label eines VoidWarden-Tokens. */
  newShortId(): string;
  /** Pfad der models.json von pi (PI_CODING_AGENT_DIR oder ~/.pi/agent). */
  piModelsFile(): string;
  registry: ConnectionRegistry;
  /** Prüfung eines Endpoints: nur HEAD auf die Grund-URL, nie ein Schlüssel im Ergebnis. */
  probe(baseUrl: string, fetchImpl?: typeof fetch): Promise<EndpointProbe>;
  models: CustomModelRegistry;
  writePi(file: string, input: PiProviderInput, opts?: { replace?: boolean; now?: () => Date }): Promise<ProviderWriteResult>;
  /** Pfad aus Hub-Config; I/O in infrastructure (P112 N15/N16). */
  githubTokenStatus(tokenFile: string | null): GithubTokenStatus;
  writeGithubToken(tokenFile: string, token: string): void;
}
