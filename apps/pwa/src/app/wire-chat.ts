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
  chatHarness,
  chatRuntime,
  createChatProfileClient,
  createChatSettingsStore,
  createChatStyleStore,
  createConversation,
  createDraftStore,
  chatApi,
  chatTail,
  type ChatFeature,
} from "../features/chat/index.ts";
import type { ChatApprovalRenderPort } from "../features/chat/application/frame.ts";
import { appHttp } from "../shared/session/http.ts";
import { createChatAppearancePort } from "./chat-appearance.ts";
import { wireChatVoice } from "./wire-chat-voice.ts";


let lastClassicHash = "#/";

/** Jede Adresse außerhalb des Chats ist die Rückkehr-Adresse. */
export function rememberClassicHash(hash: string): void {
  if (!hash.startsWith("#/chat")) lastClassicHash = hash === "" ? "#/" : hash;
}

function openClassic(): void {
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

export function wireChatFeature(approvals: ChatApprovalRenderPort): ChatFeature {
  const profile = createChatProfileClient(appHttp);
  const voice = wireChatVoice();
  return createChatFeature({
    profile,
    draft: createDraftStore(),
    style: createChatStyleStore(),
    settings: createChatSettingsStore(),
    harness: chatHarness,
    runtime: chatRuntime,
    // WP3: die Unterhaltung kennt nur Ports — HTTP, WebSocket und Uhr kommen von außen.
    conversation: createConversation({
      profile,
      settings: createChatSettingsStore(),
      api: chatApi,
      tail: chatTail,
      clock: () => new Date().toISOString(),
      onSessionCreated: showSession,
    }),
    openClassic,
    newChat,
    showSession,
    appearance: createChatAppearancePort(),
    attachments: createChatAttachmentPort(),
    speech: voice.speech,
    read: voice.read,
    clipboard: voice.clipboard,
    approvals,
  });
}

export function loadChatProfile(feature: ChatFeature): Promise<ChatProfileView | null> {
  return feature.frame.profile.profile();
}
