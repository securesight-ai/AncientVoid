import type { ChatDictationPort, ChatListenHandle, ChatListenEvent, ChatSpeechPort } from "../application/ports.ts";

/**
 * Chat-Fassade WP4 — das Mikrofon der Chat-Fläche.
 *
 * Der Adapter ist bewusst dünn: Hören, Quellenwahl (Browser-Erkennung oder lokale am Hub) und
 * die Fehlergründe kommen aus der gemeinsamen Erkennung der App (ADR-0094) — dieselbe Quelle,
 * die das Diktat der Arbeitsfläche benutzt. Der Chat nimmt nichts selbst auf und schickt keine
 * Audiodatei; was verstanden wurde, landet als Rückruf in der Eingabe, nie als Auto-Send.
 */
export function createChatSpeechPort(deps: { dictation: ChatDictationPort }): ChatSpeechPort {
  const dictation = deps.dictation;
  return {
    async capability() {
      const probe = await dictation.probe();
      const usable = probe.path !== "kein";
      return { recordable: usable, available: usable, engine: probe.path };
    },
    listen(onEvent: (event: ChatListenEvent) => void): ChatListenHandle {
      // Die Quelle wählt im Hintergrund; bis sie antwortet, gilt das Mikrofon als offen.
      onEvent({ state: "listening" });
      const handle = dictation.listen({
        onPartial: () => onEvent({ state: "listening" }),
        onHeard: () => onEvent({ state: "transcribing" }),
        onText: (text) => onEvent({ state: "text", text }),
        onError: (_grund, code) => onEvent({ state: "error", reason: code ?? "failed" }),
      });
      return handle;
    },
  };
}
