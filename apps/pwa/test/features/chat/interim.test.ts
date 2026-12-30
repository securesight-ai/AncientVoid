import { describe, expect, it } from "vitest";
import { transcriptOf, type ChatEvent } from "../../../src/features/chat/domain/transcript.ts";

/** Kai, 30.12.2026: kurze Ansagen mitten in der Arbeit bekamen Knöpfe und „Erklär es genauer“, als wären sie Antworten. */
let seq = 0;
const ev = (type: string, payload: Record<string, unknown>): ChatEvent => ({ seq: ++seq, ts: "2026-12-30T13:22:00.000Z", sessionId: "s1", type, summary: "", payload, blobRef: null });
const ask = (): ChatEvent => ev("user", { text: "Rechne die Versicherung zu Ende" });
const say = (text: string): ChatEvent => ev("assistant", { text });
const tool = (): ChatEvent => ev("tool_use", { name: "bash" });
const end = (kind = "session.turn_end"): ChatEvent => ev("system", { kind });
const marks = (events: ChatEvent[]) => transcriptOf(events).filter((entry) => entry.kind === "answer").map((entry) => [entry.text, entry.interim]);

describe("Zwischenansagen im laufenden Zug", () => {
  it("eine kurze Ansage vor einem Werkzeug ist keine Antwort", () => {
    expect(marks([ask(), say("Der Rechner steht noch offen — ich rechne jetzt zu Ende."), tool(), say("Der Preis ist da."), tool()])).toEqual([
      ["Der Rechner steht noch offen — ich rechne jetzt zu Ende.", true],
      ["Der Preis ist da.", true],
    ]);
  });

  it("die letzte kurze Meldung wird erst mit dem Zugende zur Antwort", () => {
    const start = [ask(), say("Fertig, 412 Euro im Jahr.")];
    expect(marks(start)).toEqual([["Fertig, 412 Euro im Jahr.", true]]);
    expect(marks([...start, end()])).toEqual([["Fertig, 412 Euro im Jahr.", false]]);
    expect(marks([...start, end("session.interrupted")])).toEqual([["Fertig, 412 Euro im Jahr.", false]]);
  });

  it("ein langes Ergebnis bleibt eine Antwort, auch wenn danach noch gearbeitet wird", () => {
    expect(marks([ask(), say("x".repeat(400)), tool()])).toEqual([["x".repeat(400), false]]);
  });
});
