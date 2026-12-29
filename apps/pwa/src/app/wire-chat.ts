/**
 * Chat-Fassade WP2 — die Verdrahtung der Chat-Fläche in der App (Composition, kein Feature).
 *
 * Zwei Aufgaben, beide klein gehalten:
 * - `wireChatFeature()` liefert den Frame der Fläche (Profil-Lesen, Entwurf, Antwortstil, Weg
 *   zurück); der Provider kommt in die App-Wurzel (`wire-frame.ts`).
 * - Merken, wo der Mensch zuletzt in der klassischen Oberfläche war, damit der Umschalter
 *   dorthin zurückführt und nicht auf die Übersicht fällt.
 *
 * Das Chat-Profil wird einmal beim Start gelesen. Kein Chat (ausgeschaltet, nicht erreichbar,
 * 501) bedeutet: der Umschalter erscheint nicht, die klassische Oberfläche bleibt wie sie war.
 */
import type { ChatProfileView } from "@ancientvoid/contracts";
import {
  createChatAttachmentPort,
  createChatFeature,
  createChatHarnessPort,
  createChatRuntimePort,
  createChatProfileClient,
  createChatSettingsStore,
  createChatStyleStore,
  createConversation,
  createDraftStore,
  createChatApi,
  createChatTail,
  type ChatFeature,
} from "../features/chat/index.ts";
import type { ChatApprovalRenderPort } from "../features/chat/application/frame.ts";
import type { ChatDictationPort } from "../features/chat/application/ports.ts";
import { appHttp } from "../shared/session/http.ts";
import { createSessionAwareApi } from "../features/session/infrastructure/session-api.ts";
import { fileHash } from "./route.ts";
import type { FileLinkContext } from "../shared/ui/Markdown.tsx";
import { createChatAppearancePort } from "./chat-appearance.ts";
import { wireChatVoice } from "./wire-chat-voice.ts";
import { isPopoutWindow } from "./windows/windows.ts";


let lastClassicHash = "#/";

/** Jede Adresse außerhalb des Chats ist die Rückkehr-Adresse. */
export function rememberClassicHash(hash: string): void {
  if (!hash.startsWith("#/chat")) lastClassicHash = hash === "" ? "#/" : hash;
}

function openClassic(): void {
  // Im eigenen Chat-Fenster ist die klassische Oberfläche das Hauptfenster: das Fenster geht zu.
  if (isPopoutWindow()) {
    window.close();
    return;
  }
  location.hash = lastClassicHash;
}

/** Eine neue Unterhaltung: die Chat-Adresse ohne Sitzung — nichts wird gelöscht. */
function newChat(): void {
  location.hash = "#/chat";
}

/** Die Adresse folgt der frisch angelegten Sitzung: Neuladen holen dieselben Antworten. */
function showSession(sessionId: string): void {
  location.hash = `#/chat/${sessionId}`;
}

export function wireChatFeature(approvals: ChatApprovalRenderPort, dictation: ChatDictationPort): ChatFeature {
  const profile = createChatProfileClient(appHttp);
  const voice = wireChatVoice(appHttp, dictation);
  return createChatFeature({
    profile,
    // Dateien und Bilder der Unterhaltung: derselbe Weg, den die klassische Fläche nutzt.
    files: (sessionId: string): FileLinkContext => {
      const api = createSessionAwareApi(appHttp)(null);
      return {
        sessionId,
        hrefFor: (path: string) => fileHash(sessionId, path),
        onOpen: (path: string) => { location.hash = fileHash(sessionId, path); },
        imageSrc: async (path: string) => { try { return await api.toolImageBlobUrl(`session=${encodeURIComponent(sessionId)}`, path); } catch { return null; } },
        anhangSrc: async (id: string) => { try { return await api.attachmentUrl(id); } catch { return null; } },
      };
    },
    draft: createDraftStore(),
    style: createChatStyleStore(),
    settings: createChatSettingsStore(),
    harness: createChatHarnessPort({ http: appHttp }),
    runtime: createChatRuntimePort({ http: appHttp }),
    // WP3: die Unterhaltung kennt nur Ports — HTTP, WebSocket und Uhr kommen von außen.
    conversation: createConversation({
      profile,
      settings: createChatSettingsStore(),
      api: createChatApi({ http: appHttp }),
      tail: createChatTail({
        origin: () => (typeof window === "undefined" ? "http://127.0.0.1" : window.location.origin),
        token: () => appHttp.token(),
      }),
      clock: () => new Date().toISOString(),
      onSessionCreated: showSession,
    }),
    openClassic,
    newChat,
    showSession,
    appearance: createChatAppearancePort(),
    attachments: createChatAttachmentPort({ http: appHttp }),
    speech: voice.speech,
    read: voice.read,
    clipboard: voice.clipboard,
    approvals,
  });
}

export function loadChatProfile(feature: ChatFeature): Promise<ChatProfileView | null> {
  return feature.frame.profile.profile();
}
