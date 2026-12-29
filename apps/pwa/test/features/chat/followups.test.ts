import { describe, expect, it } from "vitest";
import { followUpsOf, ohneWiederholung } from "../../../src/features/chat/domain/followups.ts";
import type { ChatAnswer, ChatQuestion } from "../../../src/features/chat/domain/transcript.ts";

/** Punkt 7: die Ersatzknöpfe passen nur zu einer Antwort, die etwas enthält. */
const answer = (text: string): ChatAnswer =>
  ({ kind: "answer", seq: 1, ts: "2026-12-29T12:00:00Z", text, sources: [] }) as unknown as ChatAnswer;
const question = (text: string): ChatQuestion =>
  ({ kind: "question", seq: 0, ts: "2026-12-29T11:59:00Z", text, attachments: [] }) as unknown as ChatQuestion;

describe("Ersatz-Vorschläge (domain)", () => {
  it("greift nicht nach einer Rückfrage des Modells", () => {
    const got = followUpsOf(answer("Ich helfe dir gern weiter. Was soll es sein?"), question("Hallo"));
    expect(got).not.toContain("deeper");
  });

  it("greift nicht nach einer Begrüßung", () => {
    expect(followUpsOf(answer("Guten Morgen."), question("Hallo"))).not.toContain("deeper");
  });

  it("greift wohl bei einer knappen Antwort mit Inhalt", () => {
    const kurz = "Die Tomate braucht mindestens sechs Stunden direktes Licht am Tag.";
    expect(followUpsOf(answer(kurz), question("Warum trage ich sie?"))).toContain("deeper");
  });

  it("zeigt denselben Ersatzknopf nicht direkt zweimal", () => {
    const ids = ["summarize_sources", "deeper"];
    expect(ohneWiederholung(ids, "Erklär es genauer", "Erklär es genauer")).toEqual(["summarize_sources"]);
    expect(ohneWiederholung(ids, "Warum trage ich sie?", "Erklär es genauer")).toEqual(ids);
  });
});
