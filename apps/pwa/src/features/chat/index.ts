/**
 * Chat-Fassade WP2 — öffentliche Tür des PWA-Features `chat`.
 *
 * Konvention wie bei allen PWA-Features (T112.126): `createChatFeature(deps)` baut den
 * `ChatFrame` und liefert `Provider` und `frame`; die Verdrahtung der App setzt den Provider
 * an die Wurzel, die Präsentation liest den Frame über `useChatFrame()`. Kein Feature-Import,
 * kein Modul-Speicher: geteilt werden die bestehenden Bausteine der App (HTTP, Speicher),
 * nicht die Features.
 */
import type { ChatFolgefragen, ChatQuellen } from "@ancientvoid/contracts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { ChatApprovalRenderPort, ChatFrame } from "./application/frame.ts";
import { ChatFrameContext } from "./application/frame-context.ts";
import type { ChatConversation } from "./application/conversation.ts";
import type {
  ChatAppearancePort,
  ChatAttachmentPort,
  ChatCompactionPort,
  ChatClipboardPort,
  ChatDraftStore,
  ChatHarnessPort,
  ChatMachinePort,
  ChatRuntimePort,
  ChatSearchPort,
  ChatProfileClient,
  ChatReadAloudPort,
  ChatSettingsStore,
  ChatSpeechPort,
  ChatSortStore,
  ChatStyleStore,  ChatEingabePorts,
} from "./application/ports.ts";
import { ChatNotice, ChatSurface } from "./presentation/ChatSurface.tsx";
import type { InferenceFaehigkeiten } from "@ancientvoid/contracts";

/** D4: genau ein Parameter, alle Felder Pflicht — die Verdrahtung der App liefert sie. */
export interface ChatFeatureDeps {
  profile: ChatProfileClient;
  draft: ChatDraftStore;
  style: ChatStyleStore;
  historySort: ChatSortStore;
  settings: ChatSettingsStore;
  harness: ChatHarnessPort;
  runtime: ChatRuntimePort;
  /** ADR-0199: das lokale Modell wechseln. */
  machine: ChatMachinePort;
  conversation: ChatConversation;
  openClassic(): void;
  newChat(): void;
  showSession(sessionId: string, seq?: number): void;
  search: ChatSearchPort;
  place: ChatFrame["place"];
  appearance: ChatAppearancePort;
  /** WP4: Datei-Anhänge für die Frage (bestehende Hub-Route). */
  attachments: ChatAttachmentPort;
  /** Quellen einer Antwort (Plan Punkt 3) — das Fenster zwischen Frage und Antwort. */
  quellen: (sitzungsId: string, von: number, bis: number) => Promise<ChatQuellen>;
  /** Zusatzanfrage bei fehlenden Weiterfragen (Plan Schritt 9). */
  folgefragen: (sitzungsId: string) => Promise<ChatFolgefragen>;
  /** Bildfähigkeit je Modell, wie die Engine sie meldet (PR #2047) — fehlt sie, wird nichts verboten. */
  faehigkeiten: () => Promise<InferenceFaehigkeiten>;
  /** WP5: gemessene Verdichtungsläufe des Hub. */
  compactions: ChatCompactionPort;
  /** WP4: Mikrofon/Erkennung (Hub-STT), Vorlesen (Hub-TTS), Kopieren. */
  speech: ChatSpeechPort;
  /** ADR-0195: Stand und Auftrag der eigenen Spracherkennung, dazu der Zähler der Diktate. */
  engine: ChatFrame["engine"];
  speechCount: ChatFrame["speechCount"];
  read: ChatReadAloudPort;
  clipboard: ChatClipboardPort;
  /** WP4: injizierte Freigabe-Karte aus dem Approvals-Feature. */
  approvals: ChatApprovalRenderPort;
  /** Dateien und Bilder der Unterhaltung — der Weg kommt aus der App. */
  files: ChatFrame["files"];
  /** Großansicht für Bilder, aus dem Attachments-Feature. */
  renderLightbox: ChatFrame["renderLightbox"];
  /** Der gemeinsame Kopf aus dem Session-Feature. */
  head: ChatFrame["head"];
  /** Ring und Rückgängig-Stapel, vom App-Rahmen aus dem Composer-Feature gereicht. */
  eingabe: ChatEingabePorts;
}

export interface ChatFeature {
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: ChatFrame;
  Surface: typeof ChatSurface;
  Notice: typeof ChatNotice;
}

export function createChatFeature(deps: ChatFeatureDeps): ChatFeature {
  const frame: ChatFrame = {
    profile: deps.profile,
    draft: deps.draft,
    style: deps.style,
    historySort: deps.historySort,
    settings: deps.settings,
    harness: deps.harness,
    runtime: deps.runtime,
    machine: deps.machine,
    conversation: deps.conversation,
    openClassic: deps.openClassic,
    newChat: deps.newChat,
    showSession: deps.showSession,
    search: deps.search,
    place: deps.place,
    appearance: deps.appearance,
    attachments: deps.attachments,
    quellen: deps.quellen,
    folgefragen: deps.folgefragen,
    faehigkeiten: deps.faehigkeiten,
    compactions: deps.compactions,
    speech: deps.speech,
    engine: deps.engine,
    speechCount: deps.speechCount,
    eingabe: deps.eingabe,
    read: deps.read,
    clipboard: deps.clipboard,
    approvals: deps.approvals,
    files: deps.files,
    renderLightbox: deps.renderLightbox,
    head: deps.head,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(ChatFrameContext.Provider, { value: frame }, children) as VNode;
  return { Provider, frame, Surface: ChatSurface, Notice: ChatNotice };
}

export { ChatNotice, ChatSurface };

export { createChatProfileClient } from "./infrastructure/profile-api.ts";
export { createChatHarnessPort } from "./infrastructure/harness-api.ts";
export { createChatRuntimePort } from "./infrastructure/runtime-api.ts";
export { createChatMachinePort } from "./infrastructure/machine-api.ts";
export { createChatAttachmentPort } from "./infrastructure/attachments.ts";
export { createChatCompactionPort } from "./infrastructure/compactions.ts";
export { createChatSpeechPort } from "./infrastructure/speech.ts";
export { createChatReadAloudPort, withDeviceVoice } from "./infrastructure/read-aloud.ts";
export { createBrowserVoicePort } from "./infrastructure/read-aloud-browser.ts";
export { createChatEnginePort, createSpeechCountPort } from "./infrastructure/engine-offer.ts";
export type { ChatAppearancePort, ChatAppearanceView, ChatThemeChoice } from "./application/ports.ts";

export { createConversation } from "./application/conversation.ts";
export { createChatApi } from "./infrastructure/api.ts";
export { createChatSearchPort } from "./infrastructure/search-api.ts";
export { createChatPlace } from "./application/chat-place.ts";
export { createLocator, createPlaceStore } from "./infrastructure/locator.ts";
export { createChatTail } from "./infrastructure/tail.ts";
export { createChatSettingsStore, createChatSortStore, createChatStyleStore, createDraftStore } from "./infrastructure/storage.ts";
