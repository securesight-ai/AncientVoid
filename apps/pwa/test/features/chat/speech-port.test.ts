import { describe, expect, it } from "vitest";
import { createChatSpeechPort } from "../../../src/features/chat/infrastructure/speech.ts";
import type { ChatDictationPort, ChatListenEvent, ChatListenHandle } from "../../../src/features/chat/application/ports.ts";

/** Das gemeinsame Zuhören der App — hier als Attrappe, die bis zum Stopp durchhört. */
function dictation(path: "lokal" | "browser" | "kein") {
  const calls: { stop: number; cancel: number } = { stop: 0, cancel: 0 };
  let handlers: Parameters<ChatDictationPort["listen"]>[0] | null = null;
  const port: ChatDictationPort = {
    probe: async () => (path === "kein" ? { path, grund: "keine Quelle" } : { path }),
    listen: (h) => {
      handlers = h;
      const handle: ChatListenHandle = {
        stop: () => {
          calls.stop += 1;
          handlers?.onEnd({ reason: "stopped", heard: true, text: "Ein ganzer Satz aus zwei Stücken" });
        },
        cancel: () => {
          calls.cancel += 1;
        },
      };
      return handle;
    },
  };
  return { port, calls, fire: () => handlers };
}

describe("chat: das Mikrofon der Fläche (infrastructure)", () => {
  it("meldet eine benutzbare Quelle und lässt das Zuhören bis zum Stopp laufen", async () => {
    const d = dictation("browser");
    const speech = createChatSpeechPort({ dictation: d.port });
    const cap = await speech.capability();
    expect(cap).toMatchObject({ recordable: true, available: true, engine: "browser" });
    const seen: ChatListenEvent[] = [];
    const handle = speech.listen((event) => seen.push(event));
    expect(seen[0]).toEqual({ state: "listening" });
    d.fire()?.onPreview("Was schon");
    d.fire()?.onSegment("Was schon verstanden ist");
    d.fire()?.onPreview("Was schon verstanden ist und weitergeht");
    // Kein Ende nach dem ersten Stück: beendet wird nur von Hand.
    expect(seen.filter((event) => event.state === "ended")).toHaveLength(0);
    handle.stop();
    expect(d.calls.stop).toBe(1);
    expect(seen.filter((event) => event.state === "preview").map((event) => (event as { text: string }).text)).toEqual([
      "Was schon",
      "Was schon verstanden ist",
      "Was schon verstanden ist und weitergeht",
    ]);
    expect(seen.at(-1)).toMatchObject({ state: "ended", heard: true, text: "Ein ganzer Satz aus zwei Stücken" });
  });

  it("gibt eine unbenutzbare Quelle ehrlich weiter", async () => {
    const d = dictation("kein");
    const speech = createChatSpeechPort({ dictation: d.port });
    expect(await speech.capability()).toMatchObject({ recordable: false, available: false });
    const seen: ChatListenEvent[] = [];
    speech.listen((event) => seen.push(event));
    d.fire()?.onEnd({ reason: "no-source", message: "keine Quelle", heard: false, text: "" });
    expect(seen.at(-1)).toMatchObject({ state: "ended", reason: "no-source", heard: false });
  });
});
