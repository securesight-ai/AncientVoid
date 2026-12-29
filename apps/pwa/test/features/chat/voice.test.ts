import { describe, expect, it, vi } from "vitest";
import type { ChatListenEvent, ChatReadAloudPort, ChatReadEvent, ChatSpeechPort } from "../../../src/features/chat/application/ports.ts";
import { clipForReading, speakableText, withDictation, withTranscript } from "../../../src/features/chat/domain/voice.ts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
function rerendered<T>(view: { rerender(): void; result: T }): T {
  view.rerender();
  return view.result;
}
const { useChatSpeech } = await import("../../../src/features/chat/application/use-chat-speech.ts");
const { useChatRead } = await import("../../../src/features/chat/application/use-chat-read.ts");
const { useChatCopy } = await import("../../../src/features/chat/application/use-chat-copy.ts");

describe("chat: Sprache (domain)", () => {
  it("hängt erkannten Text an den Entwurf, ohne Wörter zu verkleben", () => {
    expect(withTranscript("", "  Wie viel   kostet Laden? ")).toBe("Wie viel kostet Laden?");
    expect(withTranscript("Und", "nachts?")).toBe("Und nachts?");
    expect(withTranscript("Und ", "nachts?")).toBe("Und nachts?");
    expect(withTranscript("Und\n", "nachts?")).toBe("Und\nnachts?");
    expect(withTranscript("bleibt", "   ")).toBe("bleibt");
  });

  it("kürzt Vorlesetexte an der Vertragsgrenze und meldet es ehrlich", () => {
    expect(clipForReading("Kurz")).toEqual({ text: "Kurz", truncated: false });
    const long = "ä".repeat(2500); // 2 Bytes je Zeichen → über 4000 Bytes
    const clipped = clipForReading(long);
    expect(clipped.truncated).toBe(true);
    expect(new TextEncoder().encode(clipped.text).length).toBeLessThanOrEqual(4000);
    expect(clipped.text.length).toBeLessThan(long.length);
  });

  it("spricht den Inhalt ohne Markdown-Sterne", () => {
    expect(speakableText("**AC** und *DC* sind [verschieden](https://x.test) — `22 kW`.")).toBe(
      "AC und DC sind verschieden — 22 kW.",
    );
    expect(speakableText("## Laden\n- AC ist langsam\n- DC ist schnell")).toBe("Laden AC ist langsam DC ist schnell");
  });
});

describe("chat: Mikrofon (Ablauf)", () => {
  it("hört bis zum Knopfdruck und schreibt den Text mitlaufend in die Eingabe", async () => {
    const fields: string[] = [];
    const appended: string[] = [];
    let sink: ((event: ChatListenEvent) => void) | null = null;
    const stops = { n: 0 };
    const port: ChatSpeechPort = {
      capability: async () => ({ recordable: true, available: true }),
      listen: (onEvent) => {
        sink = onEvent;
        return {
          stop: () => {
            stops.n += 1;
          },
          cancel: () => undefined,
        };
      },
    };
    const h = renderHook(() =>
      useChatSpeech(port, {
        onAppend: (text) => appended.push(text),
        onField: (text) => fields.push(text),
        base: () => "Ich habe schon ",
      }),
    );
    h.result.toggle();
    expect(rerendered(h).phase).toBe("checking");
    await settle();
    sink?.({ state: "listening" });
    expect(rerendered(h).phase).toBe("listening");
    sink?.({ state: "preview", text: "ein Wort" });
    sink?.({ state: "preview", text: "ein Wort und ein zweites" });
    // Die Eingabe zeigt den Grundtext plus den gesprochenen Stand — immer neu gesetzt.
    expect(fields).toEqual(["Ich habe schon ein Wort", "Ich habe schon ein Wort und ein zweites"]);
    // Von selbst endet nichts: das Zuhören bleibt, bis die Person es beendet.
    expect(rerendered(h).phase).toBe("listening");
    h.result.toggle();
    expect(stops.n).toBe(1);
    sink?.({ state: "ended", heard: true, text: "ein Wort und ein zweites", reason: "stopped" });
    expect(rerendered(h)).toMatchObject({ phase: "idle", issue: null });
    // Nichts wird ein zweites Mal geschrieben.
    expect(appended).toEqual([]);
  });

  it("sagt ehrlich, wenn kein Wort angekommen ist", async () => {
    let sink: ((event: ChatListenEvent) => void) | null = null;
    const port: ChatSpeechPort = {
      capability: async () => ({ recordable: true, available: true }),
      listen: (onEvent) => {
        sink = onEvent;
        return { stop: () => undefined, cancel: () => undefined };
      },
    };
    const h = renderHook(() => useChatSpeech(port, { onAppend: () => undefined, onField: () => undefined, base: () => "" }));
    h.result.toggle();
    await settle();
    sink?.({ state: "ended", heard: false, text: "", reason: "stopped" });
    expect(rerendered(h)).toMatchObject({ phase: "idle", issue: "failed" });
  });

  it("sagt ehrlich, wenn die Hub-Erkennung fehlt oder das Mikrofon verweigert wird", async () => {
    let listened = 0;
    const off: ChatSpeechPort = {
      capability: async () => ({ recordable: true, available: false }),
      listen: () => {
        listened += 1;
        return { stop: () => undefined, cancel: () => undefined };
      },
    };
    const a = renderHook(() => useChatSpeech(off, { onAppend: () => undefined, onField: () => undefined, base: () => "" }));
    a.result.toggle();
    await settle();
    expect(rerendered(a)).toMatchObject({ phase: "error", issue: "unavailable" });
    expect(listened).toBe(0);

    let sink: ((event: ChatListenEvent) => void) | null = null;
    const denied: ChatSpeechPort = {
      capability: async () => ({ recordable: true, available: true }),
      listen: (onEvent) => {
        sink = onEvent;
        return { stop: () => undefined, cancel: () => undefined };
      },
    };
    const b = renderHook(() => useChatSpeech(denied, { onAppend: () => undefined, onField: () => undefined, base: () => "" }));
    b.result.toggle();
    await settle();
    sink?.({ state: "error", reason: "denied" });
    expect(rerendered(b)).toMatchObject({ phase: "error", issue: "denied" });

    const unsupported: ChatSpeechPort = {
      capability: async () => ({ recordable: false, available: true }),
      listen: () => ({ stop: () => undefined, cancel: () => undefined }),
    };
    const c = renderHook(() => useChatSpeech(unsupported, { onAppend: () => undefined, onField: () => undefined, base: () => "" }));
    c.result.toggle();
    await settle();
    expect(rerendered(c)).toMatchObject({ phase: "error", issue: "unsupported" });

    let failedSink: ((event: ChatListenEvent) => void) | null = null;
    const failed: ChatSpeechPort = {
      capability: async () => ({ recordable: true, available: true }),
      listen: (onEvent) => {
        failedSink = onEvent;
        return { stop: () => undefined, cancel: () => undefined };
      },
    };
    const d = renderHook(() => useChatSpeech(failed, { onAppend: () => undefined, onField: () => undefined, base: () => "" }));
    d.result.toggle();
    await settle();
    failedSink?.({ state: "error", reason: "failed" });
    expect(rerendered(d)).toMatchObject({ phase: "error", issue: "failed" });
  });
});

describe("chat: Vorlesen (Ablauf)", () => {
  it("spielt erst nach Klick, stoppt beim zweiten und meldet fehlende Ausgabe", async () => {
    let sink: ((event: ChatReadEvent) => void) | null = null;
    let stops = 0;
    const port: ChatReadAloudPort = {
      status: async () => ({ available: true }),
      speak: (_text, onEvent) => {
        sink = onEvent;
        return {
          stop: () => {
            stops += 1;
          },
        };
      },
    };
    const h = renderHook(() => useChatRead(port));
    expect(h.result.phase).toBe("idle");
    h.result.toggle(7, "Hallo");
    expect(rerendered(h).phase).toBe("loading");
    await settle();
    sink?.({ state: "playing", truncated: false });
    expect(rerendered(h)).toMatchObject({ phase: "playing", activeSeq: 7 });
    h.result.toggle(7, "Hallo"); // zweiter Klick stoppt
    expect(stops).toBe(1);
    expect(rerendered(h).phase).toBe("idle");
    h.unmount();

    const missing: ChatReadAloudPort = {
      status: async () => ({ available: false, reason: "nicht eingerichtet" }),
      speak: () => ({ stop: () => undefined }),
    };
    const m = renderHook(() => useChatRead(missing));
    m.result.toggle(9, "Hallo");
    await settle();
    expect(rerendered(m)).toMatchObject({ phase: "idle", activeSeq: null, problem: { seq: 9, reason: "unavailable" } });
    m.unmount();

    let errorSink: ((event: ChatReadEvent) => void) | null = null;
    const errors: ChatReadAloudPort = {
      status: async () => ({ available: true }),
      speak: (_text, onEvent) => {
        errorSink = onEvent;
        return { stop: () => undefined };
      },
    };
    const e = renderHook(() => useChatRead(errors));
    e.result.toggle(11, "Hallo");
    await settle();
    errorSink?.({ state: "error", reason: "busy" });
    expect(rerendered(e)).toMatchObject({ phase: "idle", activeSeq: null, problem: { seq: 11, reason: "busy" } });
    e.result.toggle(12, "Hallo");
    await settle();
    errorSink?.({ state: "error", reason: "failed", detail: "TTS kaputt" });
    expect(rerendered(e)).toMatchObject({ problem: { seq: 12, reason: "failed", detail: "TTS kaputt" } });
    e.unmount();
  });
});

describe("chat: Kopieren (Ablauf)", () => {
  it("meldet Erfolg und Fehlschlag ehrlich", async () => {
    const ok = renderHook(() => useChatCopy({ copy: async () => true }));
    ok.result.copy(3, "Antworttext");
    await settle();
    expect(rerendered(ok).copiedSeq).toBe(3);
    ok.unmount();

    const bad = renderHook(() => useChatCopy({ copy: async () => false }));
    bad.result.copy(4, "Antworttext");
    await settle();
    expect(rerendered(bad).failedSeq).toBe(4);
    bad.unmount();
  });

  it("setzt das mitlaufende Diktat neu, statt es anzuhängen", () => {
    expect(withDictation("Ich habe schon ", "ein Wort")).toBe("Ich habe schon ein Wort");
    expect(withDictation("Ich habe schon", "ein Wort")).toBe("Ich habe schon ein Wort");
    // Dieselbe Folge, vollständiger: der Stand wird ersetzt, nicht angehängt.
    expect(withDictation("Ich habe schon", "ein Wort ein zweites Wort")).toBe("Ich habe schon ein Wort ein zweites Wort");
    expect(withDictation("Ich habe schon", "")).toBe("Ich habe schon");
  });
});

