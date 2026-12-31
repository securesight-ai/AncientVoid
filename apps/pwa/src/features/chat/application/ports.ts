import type { ApprovalRequest, ChatEnginesView, ChatProfileView, ConversationMeaningResponse, ConversationSearchResponse, SharedPosition, VerdichtungsMitte } from "@ancientvoid/contracts";
import type { ChatSpeechIssue } from "../domain/voice.ts";
import type { ChatEvent } from "../domain/transcript.ts";
import type { EmittedStreamFrame } from "@ancientvoid/contracts";
import type { ChatStyle } from "../domain/start.ts";
import type { ChatSortierung } from "../domain/history.ts";
import type { SttEngineStatus } from "@ancientvoid/contracts";

/**
 * Chat-Fassade WP2 — Ports der Chat-Fläche.
 *
 * Die Fläche weiß nichts über HTTP, Speicher oder Routen: alles kommt von außen herein
 * (die App reicht es durch). So bleibt das Feature austauschbar und die Präsentation testbar.
 */
export interface ChatProfileClient {
  /** `null` = der Hub hat geantwortet: kein Chat (abgeschaltet, 404, 501). Ein gescheiterter Abruf wirft. */
  profile(): Promise<ChatProfileView | null>;
}

export interface ChatDraftStore {
  read(): string;
  write(text: string): void;
}

export interface ChatStyleStore {
  get(): ChatStyle;
  set(style: ChatStyle): void;
}

/** Die gewählte Reihenfolge des Verlaufs — Gerätezustand wie der Antwortstil (P0079). */
export interface ChatSortStore {
  get(): ChatSortierung;
  set(sortierung: ChatSortierung): void;
}

/**
 * WP3 — die Sitzungssicht und die Zugänge, die der Chat braucht. Alles bestehende
 * Hub-Verträge: Sitzungsliste, Sitzung, Ereignisfenster, Blob, Anlegen, Steuern, Stopp.
 */
export interface ChatSessionView {
  id: string;
  title: string | null;
  status: string;
  project: string;
  adapter: string | null;
  model: string | null;
  permissionMode: string | null;
  /** Die gewählte Denkaufwand-Stufe dieser Sitzung; fehlt sie, gilt der Standard des Modells. */
  effort?: string | null;
  updatedAt: string;
  /** Die letzte Aktivität (`lastActivity.at`); übersteht anders als `updatedAt` einen Hub-Neustart (P0080). */
  activityAt?: string;
  /** Wann das Gespräch angelegt wurde; für die Sortierung „Zuletzt angelegt“. */
  createdAt?: string;
  lastSeq: number;
  /** true, wenn das Gespräch abgelegt ist — es bleibt sichtbar, damit es gelöscht werden kann. */
  archived?: boolean;
}

/** Die Antwort des Hubs auf Steuern/Anlegen — `ok:false` mit Grund, nie eine erfundene Antwort. */
export interface ChatAck {
  ok: boolean;
  detail?: string;
  /** Der HTTP-Status, falls die Oberfläche darauf reagieren muss (428, 409 …). */
  status?: number;
}

export interface ChatCreateInput {
  /** Adapter und Projekt kommen aus dem Hub-Profil; Modell/Freigabe können bewusst gewählt sein. */
  adapter: string;
  project: string;
  prompt: string;
  attachmentIds: readonly string[];
  model: string | null;
  permissionMode?: string | null;
  /** ADR-0158: Denkstufe ab der ersten Frage; null = Standard des Modells. */
  effort?: string | null;
  position?: SharedPosition;
}

export interface ChatSteerInput {
  text?: string;
  attachmentIds?: readonly string[];
  /** `true` = einreihen, weil noch ein Zug läuft. */
  queue?: boolean;
  /** `null` nimmt einen früher geteilten Standort zurück. */
  position?: SharedPosition | null;
}
export interface ChatHandoverDraft {
  prompt: string;
  adapter: string;
  model: string | null;
}

export interface ChatHandoverInput {
  adapter: string;
  model: string | null;
  prompt: string;
}

export interface ChatApi {
  sessions(): Promise<ChatSessionView[]>;
  session(id: string): Promise<ChatSessionView | null>;
  /** Ereignisfenster ab `afterSeq` (aufwärts). */
  events(id: string, afterSeq: number, limit: number): Promise<ChatEvent[]>;
  /** K5: der volle Text einer ausgelagerten Frage oder Antwort. */
  blob(id: string, hash: string): Promise<string | null>;
  /** WP4: offene Freigaben dieser Sitzung — bestehende Route `/api/approvals`, client-seitig gefiltert. */
  approvals(id: string): Promise<ApprovalRequest[]>;
  create(input: ChatCreateInput): Promise<ChatSessionView | ChatAck>;
  steer(id: string, input: ChatSteerInput): Promise<ChatAck>;
  configure(id: string, input: { model?: string; permissionMode?: string; effort?: string | null }): Promise<ChatAck>;
  handoverDraft(id: string): Promise<ChatHandoverDraft>;
  handover(id: string, input: ChatHandoverInput): Promise<ChatSessionView | ChatAck>;
  stop(id: string): Promise<ChatAck>;
  /** Ein Gespräch aus dem Verlauf löschen — der Hub entfernt Sitzung, Verlauf und Arbeitsort. */
  remove(id: string): Promise<ChatAck>;
}

/** Die lebende Leitung einer Sitzung; `close` macht sie zu, ohne den Hub zu verlassen. */
export interface ChatTailPort {
  open(
    sessionId: string,
    handlers: {
      onEvents(events: ChatEvent[]): void;
      /** Teiltexte des laufenden Blocks — für die wachsende Antwort (ADR-0083). */
      onFrames?(frames: EmittedStreamFrame[]): void;
      onState?(state: "connecting" | "live" | "reconnecting" | "closed"): void;
    },
  ): () => void;
}


/**
 * WP2.1 — gewählte Betriebsart des Chats. Nur Werte, die vom Adapter gemeldet werden,
 * dürfen gesetzt werden; ein leerer Wert bedeutet „Hub-/Adapter-Standard“.
 */
export interface ChatSettingsView {
  model: string | null;
  permissionMode: string | null;
}

export interface ChatSettingsStore {
  get(): ChatSettingsView;
  set(patch: Partial<ChatSettingsView>): void;
}

export interface ChatModelOption {
  id: string;
  label?: string;
  startupMs?: number;
  /** Die Denkaufwand-Stufen, die dieses Modell nachweislich annimmt (ADR-0158). */
  efforts?: readonly string[];
  /** Die Standardstufe des Anbieters — nur zur Anzeige, nie gesendet. */
  defaultEffort?: string;
}

/** Nur belegte Adapterangaben — nichts aus einer Modellliste erfunden. */
export interface ChatHarnessInfo {
  id: string;
  label: string;
  permissionModes: readonly string[];
  models: readonly ChatModelOption[];
  defaultModel: string | null;
  modelSwitch: boolean;
}

export interface ChatHarnessPort {
  info(adapterId: string): Promise<ChatHarnessInfo | null>;
  list(): Promise<ChatHarnessInfo[]>;
}

export interface ChatTurnMetric {
  adapter: string;
  model: string | null;
  turns: number;
  medianMs: number | null;
}

export interface ChatStartupMetric {
  adapter: string;
  engine: string;
  model: string;
  turns: number;
  medianMs: number;
}

/** Live-Ausgangspunkt der Betriebsanzeige: Sitzungsstatus und frühere Zugdauern. */
export interface ChatRuntimeSnapshot {
  sessions: ChatSessionView[];
  metrics: ChatTurnMetric[];
  startups: ChatStartupMetric[];
  serverTime: string;
}

/** ADR-0199: die lokalen Modelle des Hub-Rechners; `null` = nicht zu lesen (alter Hub, Funkloch). */
export interface ChatMachinePort {
  load(): Promise<ChatEnginesView | null>;
  start(id: string): Promise<ChatAck>;
}

export interface ChatRuntimePort {
  load(): Promise<ChatRuntimeSnapshot>;
}

/**
 * WP4 — die Optik-Ports der Chat-Schublade. Dieselben Werte wie in der klassischen
 * Oberfläche (`app/appearance.ts`, `app/theme.ts`): eine Änderung gilt in beiden Flächen.
 * Die Struktur ist bewusst flach und sprachneutral; die Verdrahtung der App reicht sie durch.
 */
export interface ChatAppearanceView {
  accentDark: string | null;
  accentLight: string | null;
  fontUi: string;
  fontScale: number;
}

export type ChatThemeChoice = "auto" | "light" | "dark";

export interface ChatAppearancePort {
  get(): ChatAppearanceView;
  set(patch: Partial<ChatAppearanceView>): void;
  subscribe(listener: (next: ChatAppearanceView) => void): () => void;
  theme(): ChatThemeChoice;
  setTheme(choice: ChatThemeChoice): void;
}

/**
 * WP4 — der Anhang-Port. Er nutzt die **bestehende** Hub-Route `POST /api/attachments` und
 * liefert die Id, die mit der Frage an `create`/`steer` geht. Ein Fehler kommt als ehrlicher
 * Grund zurück, nie als verschluckte Datei.
 */
export interface ChatAttachmentRef {
  id: string;
  name: string;
  mimeType: string;
  bytes: number;
}

export type ChatUploadOutcome =
  | { ok: true; ref: ChatAttachmentRef }
  | { ok: false; reason: "empty_file" | "too_big" | "failed" };

/**
 * WP5 — der Port für gemessene Verdichtungsläufe. Der Hub hat sie gezählt; die Fläche fragt sie
 * ab, um eine laufende Zusammenfassung einzuschätzen. Kein Port, keine Schätzung: dann bleibt
 * es bei der vergangenen Zeit.
 */
export interface ChatCompactionPort {
  compactions(): Promise<VerdichtungsMitte[]>;
}

export interface ChatAttachmentPort {
  upload(file: File): Promise<ChatUploadOutcome>;
}

/**
 * WP4 — Mikrofon und Erkennung. Ein Klick nimmt einmal auf, der Hub erkennt über
 * `POST /api/stt`; der Text landet als Rückruf in der Eingabe, nie als Auto-Send.
 * Ist die Erkennung nicht eingerichtet, sagt der Grund es ehrlich.
 */
export type ChatListenEvent =
  | { state: "listening" }
  | { state: "transcribing" }
  /** Was schon verstanden ist — die Vorschau wächst, während gesprochen wird. */
  | { state: "preview"; text: string }
  | { state: "text"; text: string }
  /** Das Zuhören ist zu Ende; `heard` sagt, ob überhaupt etwas angekommen ist. */
  | { state: "ended"; text: string; heard: boolean; reason: "stopped" | "fatal" | "restarted-out" | "no-source"; message?: string }
  | { state: "error"; reason: ChatSpeechIssue };

export interface ChatListenHandle {
  /** Beendet die Aufnahme und schickt sie an den Hub. */
  stop(): void;
  /** Bricht ab, ohne zu transkribieren. */
  cancel(): void;
}

export interface ChatSpeechPort {
  /** Frische Auskunft: kann dieses Gerät sprechen, und auf welchem Weg? */
  capability(): Promise<{ recordable: boolean; available: boolean; engine?: string }>;
  listen(onEvent: (event: ChatListenEvent) => void): ChatListenHandle;
}

/**
 * Die gemeinsame Spracherkennung der App — dieselbe Quelle und dieselbe Quellenwahl wie das
 * Diktat der Arbeitsfläche (ADR-0094). Der Chat baut kein zweites Mikrofon; er fragt diese
 * Stelle, was gerade spricht, und lässt sie hören.
 */
export interface ChatDictationPort {
  /** Welche Quelle beim Draufdrücken zum Zug kommt; `grund` der ehrliche Satz, wenn keine. */
  probe(): Promise<{ path: "lokal" | "browser" | "kein"; grund?: string }>;
  /**
   * Hören, bis selbst beendet wird — die Vorschau kommt, während gesprochen wird.
   * Der Chat baut kein zweites Zuhören; er fragt die gemeinsame Stelle der App.
   */
  listen(handlers: {
    onPreview(text: string): void;
    onSegment?(text: string): void;
    onEnd(info: { reason: "stopped" | "fatal" | "restarted-out" | "no-source"; message?: string; heard: boolean; text: string }): void;
  }): ChatListenHandle;
}

/** WP4 — Vorlesen über die bestehende Hub-Route `POST /api/tts` (kein Autoplay). */
export type ChatReadEvent =
  | { state: "loading" }
  | { state: "playing"; truncated: boolean }
  | { state: "done" }
  | { state: "error"; reason: "unavailable" | "busy" | "failed"; detail?: string };

export interface ChatReadHandle {
  stop(): void;
}

export interface ChatReadAloudPort {
  /** Frische Auskunft der Hub-Sprachausgabe (`GET /api/tts`). */
  status(): Promise<{ available: boolean; engine?: string; reason?: string }>;
  /** Spricht den Text; Ereignisse kommen über Rückruf. */
  speak(text: string, onEvent: (event: ChatReadEvent) => void): ChatReadHandle;
}

/** WP4 — Kopieren ohne erfundene Zwischenablage; der Rückruf sagt, ob es das System annahm. */
export interface ChatClipboardPort {
  copy(text: string): Promise<boolean>;
}

/** Gesprächssuche des Hubs (ADR-0191). Ein Ausfall wirft; `signal` bricht ab, sobald weitergetippt wird. */
export interface ChatSearchPort {
  words(asked: { project: string; q: string; from: Date | null; to: Date | null }, signal: AbortSignal): Promise<ConversationSearchResponse>;
  meaning(asked: { project: string; q: string }, signal: AbortSignal): Promise<ConversationMeaningResponse>;
}

/**
 * ADR-0195 — die eigene Spracherkennung des Hubs. Die Fläche weiß weder HTTP noch Pfade:
 * sie fragt den Stand ab und darf das Einrichten auftragen. `null` heißt: dieser Hub hat
 * dafür nichts anzubieten (kein Datenordner, alte Fassung).
 */
export interface ChatEnginePort {
  status(): Promise<SttEngineStatus | null>;
  install(): Promise<SttEngineStatus | null>;
  /** „Nicht jetzt" soll auch aufhören: der Wunsch wird zurückgenommen, ein laufendes Einrichten endet. */
  cancel(): Promise<void>;
}

/** Wie oft hier schon gesprochen wurde — davon hängt der Rhythmus des Hinweises ab. */
export interface ChatSpeechCountPort {
  reads(): number;
  bumps(): number;
}

/**
 * Die eigenen Eingaben dieser Unterhaltung — der Ring und der Rückgängig-Stapel des Felds.
 *
 * Beides wohnt beim Composer-Feature (es war dort schon, inklusive Geräte-Ring je Unterhaltung).
 * Der Chat kennt das Feature nicht: der App-Rahmen reicht die Funktionen durch, so bleibt die
 * Fläche austauschbar und es entsteht kein zweites Gedächtnis.
 */
export interface ChatEingabePorts {
  /** Den Ring dieser Unterhaltung vom Gerät lesen (leere Liste, wenn nichts da ist). */
  lese(sitzung: string): string[];
  /** Eine gesendete Frage einreihen und den Stand des Rings zurückgeben. */
  reiheEin(sitzung: string, text: string): string[];
  /** Darf der Pfeil blättern, oder gehört er dem Cursor? */
  pfeilErlaubt(richtung: "zurück" | "vor", wert: string, cursor: number, index: number): boolean;
  /** Den nächsten Eintrag des Rings holen. */
  blättere(liste: readonly string[], index: number, richtung: "zurück" | "vor", entwurf: string): { index: number; text: string };
  /** Kurzfassung eines Eintrags für die Liste. */
  kurz(text: string): string;
  /** Rückgängig/Wiederherstellen in Bewegungen an ein Textfeld hängen. */
  rückgängig(opts: { value: string; onChange(text: string): void; feld: { current: HTMLTextAreaElement | null } }): void;
}
