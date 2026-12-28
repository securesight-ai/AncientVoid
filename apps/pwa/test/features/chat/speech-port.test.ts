import { describe, expect, it } from "vitest";
import { createChatSpeechPort } from "../../../src/features/chat/infrastructure/speech.ts";
import type { ChatDictationPort, ChatListenEvent } from "../../../src/features/chat/application/ports.ts";

/** Das gemeinsame Hören der App als Double: sagt eine Quelle zu und liefert Text oder Grund. */
function dictation(over: Partial<ChatDictationPort> = {}): { port: ChatDictationPort; heard: () => ChatListenEvent[] } {
  const events: ChatListenEvent[] = [];
  const port: ChatDictationPort = {
    probe: async () => ({ path: "browser" }),
    listen: (handlers) => {
      handlers.onHeard();
      handlers.onText("Vier Tomaten, zwei Tage");
      return { stop: () => undefined, cancel: () => undefined };
    },
    ...over,
  };
  return { port, heard: () => events };
}

describe("chat: das Mikrofon hört über die gemeinsame Erkennung (adapter)", () => {
  it("meldet eine benutzbare Quelle und gibt den verstandenen Text weiter", async () => {
    const { port } = dictation();
    const speech = createChatSpeechPort({ dictation: port });
    await expect(speech.capability()).resolves.toEqual({ recordable: true, available: true, engine: "browser" });
    const seen: ChatListenEvent[] = [];
    speech.listen((event) => seen.push(event));
    expect(seen.map((e) => e.state)).toEqual(["listening", "transcribing", "text"]);
    const text = seen.find((e) => e.state === "text");
    expect(text && text.state === "text" ? text.text : "").toBe("Vier Tomaten, zwei Tage");
  });

  it("sagt ehrlich ab, wenn keine Quelle spricht", async () => {
    const speech = createChatSpeechPort({
      dictation: { probe: async () => ({ path: "kein", grund: "Keine Erkennung erreichbar." }), listen: () => ({ stop: () => undefined, cancel: () => undefined }) },
    });
    await expect(speech.capability()).resolves.toEqual({ recordable: false, available: false, engine: "kein" });
  });

  it("gibt den Grund der Erkennung an die Fläche weiter", () => {
    const speech = createChatSpeechPort({
      dictation: {
        probe: async () => ({ path: "browser" }),
        listen: (handlers) => {
          handlers.onError("Mikrofon abgelehnt", "denied");
          return { stop: () => undefined, cancel: () => undefined };
        },
      },
    });
    const seen: ChatListenEvent[] = [];
    speech.listen((event) => seen.push(event));
    const error = seen.find((e) => e.state === "error");
    expect(error && error.state === "error" ? error.reason : "").toBe("denied");
  });
});
