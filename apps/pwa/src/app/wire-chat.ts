/**
 * Chat-Fassade WP2 — die Verdrahtung der Chat-Fläche in der App (Composition, kein Feature).
 *
 * Zwei Aufgaben, beide klein gehalten:
 * - `wireChatFeature()` liefert den Frame der Fläche (Profil-Lesen, Entwurf, Antwortstil, Weg
 *   zurück); der Provider kommt in die App-Wurzel (`wire-frame.ts`).
 * - Merken, wo der Mensch zuletzt in der klassischen Oberfläche war, damit der Umschalter
 *   dorthin zurückführt und nicht auf die Übersicht fällt.
 *
 * Das Chat-Profil lesen die Einstiege nach der Anmeldung (`useChatStatus`). Ein Hub ohne Chat
 * (abgeschaltet, 404, 501) bedeutet: der Umschalter erscheint nicht, die klassische Oberfläche
 * bleibt wie sie war.
 */
import type { ChatFolgefragen, ChatQuellen } from "@ancientvoid/contracts";
import {
  createChatCompactionPort,
  createChatAttachmentPort,
  createChatFeature,
  createChatHarnessPort,
  createChatMachinePort,
  createChatRuntimePort,
  createChatPlace,
  createChatEnginePort,
  createChatSearchPort,
  createLocator,
  createPlaceStore,
  createChatProfileClient,
  createChatSettingsStore,
  createChatSortStore,
  createChatStyleStore,
  createConversation,
  createDraftStore,
  createChatApi,
  createChatTail,
  type ChatFeature,
  createSpeechCountPort,
} from "../features/chat/index.ts";
import type { ChatApprovalRenderPort, ChatHeadPort, ChatLightboxPort } from "../features/chat/application/frame.ts";
import type { ChatDictationPort } from "../features/chat/application/ports.ts";
import { appHttp } from "../shared/session/http.ts";
// Die eigenen Eingaben wohnen beim Composer-Feature (Ring je Unterhaltung, Rückgängig in Bewegungen).
// Die App reicht sie dem Chat durch — kein Feature importiert das andere, es bleibt ein Ring.
import {
  leseVerlauf,
  pfeilErlaubt,
  useEntwurfRückgängig,
  verlaufBlättern,
  verlaufErweitern,
  verlaufKurz,
} from "../features/composer/index.ts";
import { createConversationFiles } from "../features/session/infrastructure/conversation-files.ts";
import { chatHash, fileHash } from "./route.ts";
import { createChatAppearancePort } from "./chat-appearance.ts";
import { wireChatVoice } from "./wire-chat-voice.ts";
import { isPopoutWindow, leaveWindow } from "./windows/windows.ts";
import type { InferenceFaehigkeiten } from "@ancientvoid/contracts";


let lastClassicHash = "#/";

/** Jede Adresse außerhalb des Chats ist die Rückkehr-Adresse. */
export function rememberClassicHash(hash: string): void {
  if (!hash.startsWith("#/chat")) lastClassicHash = hash === "" ? "#/" : hash;
}

function openClassic(): void {
  // Im eigenen Chat-Fenster ist die klassische Oberfläche das Hauptfenster: das Fenster geht zu.
  if (isPopoutWindow()) {
    leaveWindow("#/");
    return;
  }
  location.hash = lastClassicHash;
}

/** Eine neue Unterhaltung: die Chat-Adresse ohne Sitzung — nichts wird gelöscht. */
function newChat(): void {
  location.hash = "#/chat";
}

/** Die Adresse folgt der frisch angelegten Sitzung: Neuladen holen dieselben Antworten. */
function showSession(sessionId: string, seq?: number): void {
  location.hash = chatHash(sessionId, seq);
}

export function wireChatFeature(approvals: ChatApprovalRenderPort, dictation: ChatDictationPort, renderLightbox: ChatLightboxPort, head: ChatHeadPort): ChatFeature {
  const profile = createChatProfileClient(appHttp);
  const voice = wireChatVoice(appHttp, dictation);
  const place = createChatPlace({ locator: createLocator(), store: createPlaceStore(), now: () => Date.now() });
  return createChatFeature({
    eingabe: {
      lese: leseVerlauf,
      reiheEin: verlaufErweitern,
      pfeilErlaubt,
      blättere: verlaufBlättern,
      kurz: verlaufKurz,
      rückgängig: (opts) => useEntwurfRückgängig({ value: opts.value, onChange: opts.onChange, inputRef: opts.feld }),
    },
    profile,
    // Dateien und Bilder der Unterhaltung: derselbe Weg, den die klassische Fläche nutzt.
    files: createConversationFiles(appHttp, fileHash),
    renderLightbox,
    head,
    draft: createDraftStore(),
    style: createChatStyleStore(),
    historySort: createChatSortStore(),
    settings: createChatSettingsStore(),
    harness: createChatHarnessPort({ http: appHttp }),
    runtime: createChatRuntimePort({ http: appHttp }),
    machine: createChatMachinePort(appHttp),
    // WP3: die Unterhaltung kennt nur Ports — HTTP, WebSocket und Uhr kommen von außen.
    conversation: createConversation({
      // Scheitert der Abruf hier, bleibt es beim ehrlichen „kein Chat“ der Fläche; die Einstiege
      // wiederholen ihn (`useChatStatus`, BUG-0515).
      profile: { profile: () => profile.profile().catch(() => null) },
      settings: createChatSettingsStore(),
      api: createChatApi({ http: appHttp }),
      tail: createChatTail({
        origin: () => (typeof window === "undefined" ? "http://127.0.0.1" : window.location.origin),
        token: () => appHttp.token(),
      }),
      clock: () => new Date().toISOString(),
      position: () => place.forQuestion(),
      onSessionCreated: (sessionId) => showSession(sessionId),
    }),
    openClassic,
    newChat,
    showSession,
    search: createChatSearchPort({ http: appHttp }),
    place,
    appearance: createChatAppearancePort(),
    attachments: createChatAttachmentPort({ http: appHttp }),
    faehigkeiten: () => appHttp.api<InferenceFaehigkeiten>("/api/inference/faehigkeiten"),
    folgefragen: (sitzungsId) =>
      appHttp.api<ChatFolgefragen>(`/api/sessions/${encodeURIComponent(sitzungsId)}/followups`, { method: "POST" }),
    quellen: (sitzungsId, von, bis) =>
      appHttp.api<ChatQuellen>(`/api/sessions/${encodeURIComponent(sitzungsId)}/sources?von=${von}&bis=${bis}`),
    compactions: createChatCompactionPort({ http: appHttp }),
    speech: voice.speech,
    engine: createChatEnginePort(appHttp),
    speechCount: createSpeechCountPort(),
    read: voice.read,
    clipboard: voice.clipboard,
    approvals,
  });
}
