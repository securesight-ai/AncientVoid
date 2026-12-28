import { describe, expect, it } from "vitest";
import { effectiveModelFromEvents } from "../../../src/features/chat/domain/model.ts";
import type { ChatEvent } from "../../../src/features/chat/domain/transcript.ts";

const ev = (seq: number, type: string, payload: Record<string, unknown>): ChatEvent => ({
  seq,
  ts: "2026-12-28T15:00:00Z",
  sessionId: "s1",
  type,
  summary: "",
  payload,
  blobRef: null,
});

describe("chat: effektiv gemeldetes Modell", () => {
  it("nutzt das vom Harness gemeldete Modell, wenn die Sitzung selbst keines wählt", () => {
    const events = [
      ev(1, "system", { kind: "claude.init", model: "qwen3.8-flash-next-iq3_s" }),
      ev(2, "system", { kind: "claude.result", model: "qwen3.8-flash-next-iq3_s" }),
    ];
    expect(effectiveModelFromEvents(events)).toBe("qwen3.8-flash-next-iq3_s");
  });

  it("hält eine ältere Modellmeldung, wenn ein späteres Ereignis keines nennt", () => {
    const events = [
      ev(1, "system", { kind: "pi.model", model: "alpha" }),
      ev(2, "system", { kind: "pi.context", contextWindowTokens: 128000 }),
    ];
    expect(effectiveModelFromEvents(events)).toBe("alpha");
  });
});
