import { afterEach, describe, expect, it } from "vitest";
import { createBrowserVoicePort } from "../../../src/features/chat/infrastructure/read-aloud-browser.ts";
import { withDeviceVoice, type ChatReadAloudPort } from "../../../src/features/chat/index.ts";
import type { ChatReadHandle } from "../../../src/features/chat/application/ports.ts";

const noVoice: ChatReadAloudPort = {
  async status() {
    return { available: false, reason: "kein Sprachdienst" };
  },
  speak(_text, onEvent): ChatReadHandle {
    onEvent({ state: "error", reason: "unavailable" });
    return { stop: () => undefined };
  },
};

const spoken: string[] = [];
const synth = {
  speak(utterance: { text: string; onend: (() => void) | null; onerror: (() => void) | null }) {
    spoken.push(utterance.text);
    utterance.onend?.();
  },
  cancel() {},
  getVoices: () => [{ name: "Anna" }],
};

afterEach(() => {
  delete (globalThis as { speechSynthesis?: unknown }).speechSynthesis;
});

describe("Vorlesen ohne Sprachdienst am Hub", () => {
  it("holt die Auskunft beim Gerät und liest dort", async () => {
    (globalThis as { speechSynthesis?: unknown }).speechSynthesis = synth;
    const read = withDeviceVoice(noVoice, createBrowserVoicePort());
    expect((await read.status()).available).toBe(true);
    const events: string[] = [];
    read.speak("Draußen ist es kalt.", (event) => events.push(event.state));
    await Promise.resolve();
    expect(spoken).toEqual(["Draußen ist es kalt."]);
    expect(events).toContain("playing");
  });

  it("hält durch, wenn die Hauptstimme sich gar nicht meldet", async () => {
    (globalThis as { speechSynthesis?: unknown }).speechSynthesis = synth;
    const taub: ChatReadAloudPort = {
      async status() {
        throw new Error("Netz weg");
      },
      speak(_text, onEvent): ChatReadHandle {
        onEvent({ state: "error", reason: "unavailable" });
        return { stop: () => undefined };
      },
    };
    const read = withDeviceVoice(taub, createBrowserVoicePort());
    expect((await read.status()).available).toBe(true);
    const Ereignisse: string[] = [];
    read.speak("Guten Morgen.", (ereignis) => Ereignisse.push(ereignis.state));
    await Promise.resolve();
    expect(spoken).toContain("Guten Morgen.");
    expect(Ereignisse).toContain("playing");
  });

  it("sagt ehrlich, wenn das Gerät keine Stimme hat", async () => {
    const read = withDeviceVoice(noVoice, createBrowserVoicePort());
    const status = await read.status();
    expect(status.available).toBe(false);
    expect(status.reason).toBe("Dieses Gerät hat keine Stimme");
  });
});
