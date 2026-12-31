import type { ChatFolgefragen, ChatQuellen } from "@ancientvoid/contracts";
import type { ComponentChildren } from "preact";
import type { ApprovalRequest } from "@ancientvoid/contracts";
import type { ChatHeadState } from "../domain/head.ts";
import type { ChatConversation } from "./conversation.ts";
import type { ChatPlace } from "./chat-place.ts";
import type { InferenceFaehigkeiten } from "@ancientvoid/contracts";
import type {
  ChatAppearancePort,
  ChatAttachmentPort,
  ChatCompactionPort,
  ChatClipboardPort,
  ChatDraftStore,
  ChatEnginePort,
  ChatHarnessPort,
  ChatMachinePort,
  ChatProfileClient,
  ChatReadAloudPort,
  ChatSettingsStore,
  ChatSortStore,
  ChatSpeechCountPort,
  ChatSpeechPort,
  ChatStyleStore,
  ChatRuntimePort,
  ChatSearchPort,  ChatEingabePorts,
} from "./ports.ts";

/**
 * Chat-Fassade — der Frame je App-Instanz (PWA-Konvention T112.126): was die Fläche braucht,
 * kommt von der Verdrahtung der App, nie aus einem Modul-Speicher.
 */
/** WP4: Render-Port — die bestehende Freigabe-Karte kommt injiziert aus dem Approvals-Feature. */
export interface ChatApprovalRenderPort {
  ApprovalCard: (props: { req: ApprovalRequest; onDecided: () => void }) => ComponentChildren;
}

/** Objekt-URLs statt Adressen: Der Zugang bleibt im Header und steht nie in einem Link. */
export interface ChatFilesPort {
  url(sessionId: string, path: string, attachmentId: string | null): Promise<string>;
  attachmentUrl(id: string): Promise<string>;
  /** Die Datei-Route der klassischen Ansicht, damit ein kopierter Link irgendwohin führt. */
  hrefFor(sessionId: string, path: string): string;
  save(sessionId: string, file: { name: string; path: string; attachmentId: string | null }): Promise<void>;
}

export type ChatLightboxPort = (props: { title: string; onClose: () => void; download: { href: string; name: string }; children: ComponentChildren }) => ComponentChildren;

/** Der gemeinsame Kopf: gebaut im Session-Feature, von der App gereicht. */
interface ChatHeadProps {
  state: ChatHeadState;
  percent: number | null;
  mark?: ComponentChildren;
  action?: { label: string; run: () => void } | undefined;
  title: string;
  live: string;
  count?: { done: number; total: number } | null;
  open: boolean;
  onOpen: (open: boolean) => void;
  ask?: ComponentChildren;
  views?: ComponentChildren;
  lead: ComponentChildren;
  children: ComponentChildren;
}

export interface ChatHeadPort {
  Bar: (props: ChatHeadProps) => ComponentChildren;
  Actions: (props: { label: string; children: ComponentChildren }) => ComponentChildren;
  Action: (props: { icon: "aussehen" | "assistent" | "profi"; label: string; hint: string; onClick: () => void; "data-testid"?: string }) => ComponentChildren;
  Plan: (props: { tasks: readonly { id: string; title: string; status: string }[] }) => ComponentChildren;
}

export interface ChatFrame {
  /** Ring und Rückgängig-Stapel, vom App-Rahmen aus dem Composer-Feature gereicht. */
  eingabe: ChatEingabePorts;
  profile: ChatProfileClient;
  draft: ChatDraftStore;
  style: ChatStyleStore;
  /** Die gewählte Reihenfolge des Verlaufs (P0079). */
  historySort: ChatSortStore;
  settings: ChatSettingsStore;
  harness: ChatHarnessPort;
  runtime: ChatRuntimePort;
  /** ADR-0199: das lokale Modell wechseln. */
  machine: ChatMachinePort;
  /** Zurück in die klassische Oberfläche; die App entscheidet wohin (letzte Adresse). */
  openClassic(): void;
  /** WP3: die Unterhaltung — sie hält Sitzung, Ereignisse, Status und Verlauf. */
  conversation: ChatConversation;
  /** Eine neue Unterhaltung: dieselbe Adresse ohne Sitzungs-Id, nichts wird gelöscht. */
  newChat(): void;
  /** Ein Gespräch zeigen (`#/chat/<id>`), mit `seq` an dieser Nachricht (`…/seq/<n>`). */
  showSession(sessionId: string, seq?: number): void;
  /** Der Standort des Menschen, wenn er ihn teilt (ADR-0193). */
  place: ChatPlace;
  /** Gesprächssuche im Verlauf (ADR-0191). */
  search: ChatSearchPort;
  /** WP4: Aussehen (Akzent, Schrift, Größe, Hell/Dunkel) — gemeinsam mit der klassischen Fläche. */
  appearance: ChatAppearancePort;
  /** WP4: Datei-Anhänge für die Frage (bestehende Hub-Route). */
  attachments: ChatAttachmentPort;
  /** Bildfähigkeit je Modell, wie die Engine sie meldet (PR #2047) — fehlt sie, wird nichts verboten. */
  faehigkeiten: () => Promise<InferenceFaehigkeiten>;
  /** WP5: gemessene Verdichtungsläufe — die Grundlage der Zusammenfassungs-Schätzung. */
  compactions: ChatCompactionPort;
  /** WP4: Mikrofon/Erkennung (Hub-STT), Vorlesen (Hub-TTS), Kopieren. */
  speech: ChatSpeechPort;
  /** ADR-0195: Stand und Auftrag der eigenen Spracherkennung auf diesem Rechner. */
  engine: ChatEnginePort;
  /** Wie oft hier schon gesprochen wurde — davon hängt der Rhythmus des Hinweises ab. */
  speechCount: ChatSpeechCountPort;
  read: ChatReadAloudPort;
  clipboard: ChatClipboardPort;
  /** WP4: Freigabekarte (Render-Port) — Chat baut keine eigene Freigabe-/Passkey-Logik. */
  approvals: ChatApprovalRenderPort;
  /** Dateien und Bilder der eigenen Unterhaltung, über den bestehenden Session-Weg. */
  files: ChatFilesPort;
  /** Quellen einer Antwort (Plan Punkt 3) — das Fenster zwischen Frage und Antwort. */
  quellen: (sitzungsId: string, von: number, bis: number) => Promise<ChatQuellen>;
  /** Zusatzanfrage bei fehlenden Weiterfragen (Plan Schritt 9) — der Hub entscheidet über eine je Antwort. */
  folgefragen: (sitzungsId: string) => Promise<ChatFolgefragen>;
  /** Die Großansicht der App — dieselbe wie für Anhänge. */
  renderLightbox: ChatLightboxPort;
  head: ChatHeadPort;
}
