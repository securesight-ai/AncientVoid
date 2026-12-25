import { describe, expect, it } from "vitest";
import { assistantMessages, type AssistantMessage } from "../../src/sessions/assistant-message.ts";
import { MAX_SUMMARY_CHARS } from "../../src/sessions/event.ts";

type Ereignis = { seq: number; type: string; summary: string; payload: Record<string, unknown>; blobRef: string | null; tokensEst?: number };

let seq = 0;
const ev = (type: string, payload: Record<string, unknown> = {}, rest: Partial<Ereignis> = {}): Ereignis => {
  seq += 1;
  return { seq, type, summary: String(payload.text ?? payload.kind ?? type).slice(0, 20), payload, blobRef: null, ...rest };
};
const satz = (type: string, value: string) => ev(type, { text: value });
const texte = (events: readonly AssistantMessage<Ereignis>[]) => events.filter((e) => e.type === "assistant").map((e) => e.payload.text);

describe("assistantMessages (BUG-0467)", () => {
  it("fasst aufeinanderfolgende Abschnitte zu einer Nachricht zusammen: Anfang, Zeit und Felder des ersten, Text aller", () => {
    const first = { ...satz("assistant", "Alles ist auf "), tokensEst: 12 };
    const events = [ev("user", { kind: "session.prompt" }), first, satz("assistant", "`main`.")];
    const messages = assistantMessages(events);
    expect(texte(messages)).toEqual(["Alles ist auf `main`."]);
    expect(messages[1]).toMatchObject({ seq: first.seq, summary: "Alles ist auf `main`.", endSeq: events[2]!.seq, tokensEst: 12 });
    expect(messages.map((e) => e.seq)).toEqual([events[0]!.seq, first.seq]);
    // Das Ereignis im Strom bleibt, wie es der Adapter gemeldet hat.
    expect(first).toMatchObject({ payload: { text: "Alles ist auf " } });
    expect(Object.hasOwn(first, "endSeq")).toBe(false);
  });

  it("setzt die Zusammenfassung aus dem ganzen Text in einer Zeile, höchstens 200 Zeichen", () => {
    const lang = "x".repeat(300);
    const message = assistantMessages([satz("assistant", `  Erster\nAbschnitt ${lang}`), satz("assistant", ` zweiter ${lang}`)])[0]!;
    expect(message.summary).toBe(`Erster Abschnitt ${"x".repeat(MAX_SUMMARY_CHARS - "Erster Abschnitt ".length - 1)}…`);
    expect(message.summary.length).toBe(MAX_SUMMARY_CHARS);
  });

  it("lässt die Kontextmeldung des Agenten zwischen zwei Abschnitten: sie beendet die Nachricht nicht", () => {
    const events = [satz("assistant", "Vermittler ist wi"), ev("system", { kind: "acp.context", contextInputTokens: 9, contextWindowTokens: 10 }), satz("assistant", "eder da.")];
    const messages = assistantMessages(events);
    expect(texte(messages)).toEqual(["Vermittler ist wieder da."]);
    // Die Nachricht steht am Platz ihres ersten Abschnitts, die Meldung danach; nichts geht verloren.
    expect(messages.map((e) => [e.seq, e.endSeq ?? null])).toEqual([[events[0]!.seq, events[2]!.seq], [events[1]!.seq, null]]);
  });

  it("beendet die Nachricht: Denken, Werkzeug, Fehler, Prompt, Zugende und jede andere Systemzeile", () => {
    const grenzen: [string, Ereignis[]][] = [
      ["Denken", [satz("thinking", "noch mal nachgedacht")]],
      ["Werkzeugaufruf", [ev("tool_use", { id: "a", name: "Bash" })]],
      ["Werkzeugergebnis", [ev("tool_result", { toolUseId: "a" })]],
      ["Fehler", [ev("error", { message: "kaputt" })]],
      ["Prompt", [ev("user", { kind: "session.prompt", text: "weiter" })]],
      ["Zugende", [ev("system", { kind: "session.turn_end" })]],
      ["andere Systemzeile", [ev("system", { kind: "session.activity_begin" })]],
      ["Verdichtung", [ev("system", { kind: "acp.compaction_end" })]],
    ];
    for (const [name, between] of grenzen) {
      const events = [satz("assistant", "Erster Teil."), ...between, satz("assistant", "Zweiter Teil.")];
      expect(texte(assistantMessages(events)), name).toEqual(["Erster Teil.", "Zweiter Teil."]);
    }
  });

  it("lässt stehen, was kein Abschnitt ist: ausgelagerten Text, Text mit weiteren Angaben", () => {
    const ausgelagert = ev("assistant", { truncated: true, bytes: 9000, preview: "Lange…" }, { summary: "Lange Antwort", blobRef: "sha256:abc" });
    const frage = ev("assistant", { text: "Welches?", kind: "cursor.interaction_query", queryType: "choice" });
    const events = [satz("assistant", "Vorweg "), ausgelagert, frage, satz("assistant", " Danach.")];
    const messages = assistantMessages(events);
    expect(messages.map((e) => e.seq)).toEqual(events.map((e) => e.seq));
    expect(messages[0]!.endSeq).toBeUndefined();
  });

  it("gibt ohne etwas zu fügen den Strom selbst zurück", () => {
    const events = [ev("user", { kind: "session.prompt" }), satz("assistant", "Fertig."), ev("system", { kind: "session.turn_end" })];
    expect(assistantMessages(events)).toBe(events);
  });

  it("ergibt für gleiche Ereignisobjekte gleiche Nachrichtenobjekte — auch wenn die Nachricht wächst oder der Stromausschnitt rückt", () => {
    const [a, b, c] = [satz("assistant", "Alles "), satz("assistant", "ist "), satz("assistant", "fertig.")];
    const drei = assistantMessages([a!, b!, c!])[0]!;
    expect(assistantMessages([a!, b!, c!])[0]).toBe(drei);
    // Der Strom wächst: die Nachricht ist eine andere (ihr Inhalt ist neuer), die alte bleibt, was sie war.
    const vier = assistantMessages([a!, b!, c!, satz("assistant", " Wirklich.")])[0]!;
    expect(vier).not.toBe(drei);
    expect(vier.payload.text).toBe("Alles ist fertig. Wirklich.");
    expect(drei.payload.text).toBe("Alles ist fertig.");
    // Der Anfang fällt aus dem Fenster: was bleibt, ist die Nachricht der übrigen Abschnitte.
    expect(assistantMessages([b!, c!])[0]).toMatchObject({ seq: b!.seq, endSeq: c!.seq, payload: { text: "ist fertig." } });
    // Ein nachgeladener Abschnitt ist ein neues Objekt: die Nachricht wird neu gefügt.
    const cGeladen = { ...c!, payload: { text: "fertig." } };
    const geladen = assistantMessages([a!, b!, cGeladen])[0]!;
    expect(geladen).not.toBe(drei);
    expect(geladen.payload.text).toBe("Alles ist fertig.");
  });
});
