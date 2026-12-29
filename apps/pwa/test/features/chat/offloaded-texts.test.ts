import { describe, expect, it } from "vitest";
import { createOffloadedTexts, offloadedOf } from "../../../src/features/chat/application/offloaded-texts.ts";
import type { ChatEvent } from "../../../src/features/chat/domain/transcript.ts";

const ev = (seq: number, blobRef: string | null): ChatEvent => ({
  seq,
  ts: "2026-12-29T10:00:00Z",
  sessionId: "s1",
  type: "assistant",
  summary: "Anfang",
  payload: {},
  blobRef,
});

describe("chat: ausgelagerte Volltexte (application)", () => {
  it("holt nur, was noch fehlt und nicht schon fehlgeschlagen ist", () => {
    const store = createOffloadedTexts();
    const events = [ev(1, "sha256:aaa"), ev(2, null), ev(3, "sha256:ccc")];
    expect(store.loadable(events).map((event) => event.seq)).toEqual([1, 3]);
    store.remember(1, "vollständig");
    store.markFailed(3);
    expect(store.worthFetching(events)).toBe(false);
    expect(store.text(1)).toBe("vollständig");
  });

  it("vergisst mit der Unterhaltung auch die Fehlversuche", () => {
    const store = createOffloadedTexts();
    store.markFailed(2);
    expect(store.worthFetching([ev(2, "sha256:bbb")])).toBe(false);
    store.clear();
    expect(store.worthFetching([ev(2, "sha256:bbb")])).toBe(true);
  });

  it("rechnet den Auslagerungsverweis ohne das Vorbild aus", () => {
    expect(offloadedOf(ev(1, "sha256:abc"))).toBe("abc");
    expect(offloadedOf(ev(1, null))).toBe("");
  });
});
