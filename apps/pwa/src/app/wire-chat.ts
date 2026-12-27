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
import { createChatFeature, createChatProfileClient, createChatStyleStore, createDraftStore, type ChatFeature } from "../features/chat/index.ts";
import { appHttp } from "../shared/session/http.ts";

let lastClassicHash = "#/";

/** Jede Adresse außerhalb des Chats ist die Rückkehr-Adresse. */
export function rememberClassicHash(hash: string): void {
  if (!hash.startsWith("#/chat")) lastClassicHash = hash === "" ? "#/" : hash;
}

function openClassic(): void {
  location.hash = lastClassicHash;
}

export function wireChatFeature(): ChatFeature {
  return createChatFeature({
    profile: createChatProfileClient(appHttp),
    draft: createDraftStore(),
    style: createChatStyleStore(),
    openClassic,
  });
}

export function loadChatProfile(feature: ChatFeature): Promise<ChatProfileView | null> {
  return feature.frame.profile.profile();
}
