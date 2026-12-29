import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useChatSpeech, SEND_GRACE_MS } = await import(
  "../../../src/features/chat/application/use-chat-speech.ts"
);
type ChatListenEvent = Parameters<Parameters<ChatSpeechPort["listen"]>[0]>[0];
type ChatSpeechPort = import("../../../src/features/chat/application/ports.ts").ChatSpeechPort;

/**
 * Punkt 5: Absenden beendet die Aufnahme. Was noch fehlt, hat eine feste Frist; was später
 * ankommt, geht in die Eingabe zurück und wird nie von selbst gesendet.
 */
function setup() {
  let emit: (event: ChatListenEvent) => void = () => {};
  const handle = { stop: vi.fn(), cancel: vi.fn() };
  const port = {
    capability: () => Promise.resolve({ recordable: true, available: true }),
    listen: vi.fn((onEvent: (event: ChatListenEvent) => void) => {
      emit = onEvent;
      return handle;
    }),
  };
  const feld: string[] = [];
  const angehaengt: string[] = [];
  const spaeter: string[] = [];
  const view = renderHook(() =>
    useChatSpeech(port as never, {
      onAppend: (text: string) => angehaengt.push(text),
      onField: (text: string) => feld.push(text),
      base: () => "",
      onLate: (text: string) => spaeter.push(text),
    }),
  );
  return {
    angehaengt,
    feld,
    handle,
    port,
    spaeter,
    view,
    sprechen: (text: string) => emit({ state: "preview", text } as ChatListenEvent),
    zuEnde: (text: string) =>
      emit({ state: "ended", text, heard: text.trim() !== "", reason: "stopped" } as ChatListenEvent),
    zuhoerig: () => emit({ state: "listening" } as ChatListenEvent),
  };
}

const warten = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function amReden(s: ReturnType<typeof setup>): Promise<void> {
  s.view.result.toggle();
  await settle();
  s.view.rerender();
  s.zuhoerig();
  s.view.rerender();
}

describe("Mikrofon und Absenden", () => {
  it("beendet die Aufnahme und liefert den endgültigen Text fürs Senden", async () => {
    const s = setup();
    await amReden(s);
    s.sprechen("Zeig mir die Sessions");
    const uebergabe = s.view.result.finishForSend();
    expect(s.handle.stop).toHaveBeenCalledTimes(1);
    s.zuEnde("Zeig mir die Sessions bitte");
    expect(await uebergabe).toBe("Zeig mir die Sessions bitte");
    expect(s.spaeter).toEqual([]);
    expect(s.angehaengt).toEqual([]);
  });

  it("nimmt nach der Frist den letzten bekannten Stand", async () => {
    const s = setup();
    await amReden(s);
    s.sprechen("Zeig mir die Sessions");
    const uebergabe = s.view.result.finishForSend();
    await warten(SEND_GRACE_MS + 40);
    expect(await uebergabe).toBe("Zeig mir die Sessions");
  });

  it("was nach dem Senden ankommt, geht in die Eingabe und wird nicht gesendet", async () => {
    const s = setup();
    await amReden(s);
    s.sprechen("Zeig mir die Sessions");
    const uebergabe = s.view.result.finishForSend(30);
    await warten(80);
    await uebergabe;
    s.zuEnde("Zeig mir die Sessions bitte");
    s.view.rerender();
    expect(s.spaeter).toEqual(["Zeig mir die Sessions bitte"]);
    expect(s.angehaengt).toEqual([]);
  });

  it("nichts Verstandenes ergibt keinen Sendetext", async () => {
    const s = setup();
    await amReden(s);
    const uebergabe = s.view.result.finishForSend();
    s.zuEnde("");
    expect(await uebergabe).toBe("");
    expect(s.spaeter).toEqual([]);
  });

  it("Absenden noch vor der Geräteprüfung startet die Aufnahme gar nicht", async () => {
    const s = setup();
    s.view.result.toggle();
    s.view.result.toggle(); // zweiter Druck während der Prüfung ändert nichts
    expect(await s.view.result.finishForSend()).toBe("");
    await settle();
    s.view.rerender();
    expect(s.port.listen).not.toHaveBeenCalled();
  });

  it("Chatwechsel beendet die Aufnahme und lässt den Text in der Eingabe", async () => {
    const s = setup();
    await amReden(s);
    s.sprechen("Zeig mir die Sessions");
    expect(s.feld.at(-1)).toBe("Zeig mir die Sessions");
    s.view.result.stopListening();
    expect(s.handle.stop).toHaveBeenCalledTimes(1);
    s.zuEnde("Zeig mir die Sessions");
    s.view.rerender();
    // Der Stand steht schon in der Eingabe — nichts wird später noch angehängt oder gesendet.
    expect(s.angehaengt).toEqual([]);
    expect(s.spaeter).toEqual([]);
    expect(s.feld).toHaveLength(1);
  });
});
