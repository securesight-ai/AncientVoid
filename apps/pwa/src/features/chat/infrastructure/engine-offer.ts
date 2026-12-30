/**
 * ADR-0195 — die Kante der Chat-Fläche zur eigenen Spracherkennung des Hubs.
 *
 * Die Fläche kennt weder Routen noch Zähler: hier ist beides. Ein Hub, der dazu nichts sagt
 * (kein Datenordner, alte Fassung), antwortet mit `null` — dann fragt die Fläche nie.
 */
import type { SttEngineStatus } from "@ancientvoid/contracts";
import type { ChatEnginePort, ChatSpeechCountPort } from "../application/ports.ts";
import type { Http } from "../../../shared/session/http.ts";

/** Wie oft hier schon gesprochen wurde — je Gerät, damit der Hinweis nicht jedem alles verdirbt. */
const COUNT_KEY = "ancientvoid.chat.dictations";

export function createChatEnginePort(http: Http): ChatEnginePort {
  const ask = (path: string, init?: RequestInit): Promise<SttEngineStatus | null> =>
    http.api<SttEngineStatus>(path, init).catch(() => null);
  return {
    status: () => ask("/api/stt/engine"),
    install: () => ask("/api/stt/engine/install", { method: "POST", body: "{}" }),
    cancel: () => ask("/api/stt/engine/cancel", { method: "POST", body: "{}" }).then(() => undefined),
  };
}

export function createSpeechCountPort(): ChatSpeechCountPort {
  const reads = (): number => {
    const stored = Number(localStorage.getItem(COUNT_KEY) ?? "0");
    return Number.isFinite(stored) && stored > 0 ? Math.floor(stored) : 0;
  };
  return {
    reads,
    bumps(): number {
      const next = reads() + 1;
      try {
        localStorage.setItem(COUNT_KEY, String(next));
      } catch {
        // Kein Speicher (privater Modus): der Zähler bleibt in dieser Seite stehen.
      }
      return next;
    },
  };
}
