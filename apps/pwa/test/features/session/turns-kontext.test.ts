import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";
import { chatItemsForTab } from "../../../src/features/session/application/chat-items.ts";
import { turnsOf } from "../../../src/features/session/domain/turns.ts";

/**
 * BUG-0346. Nach einer langen Recherche-Antwort (Sitzung „Web Recherche“, seq
 * 6690–6698) standen im Chat die Verdichtungs-Meldungen der Hub-Richtlinie
 * „ab 70 % verdichten“. Diese Systemzeilen haben den offenen Agententext in den
 * zugeklappten „Arbeit“-Block zurückgeworfen, deshalb war die letzte sichtbare
 * Zeile des Zugs: „pi: Kontext verdichtet“ — die Antwort war verschwunden.
 */
function ereignis(partial: Partial<NormalizedEvent> & Pick<NormalizedEvent, "type">): NormalizedEvent {
  return {
    seq: 1,
    ts: "2026-12-03T06:40:00.000Z",
    sessionId: "webrecherche",
    summary: "",
    payload: {},
    blobRef: null,
    ...partial,
  };
}

const nachRichFolge = (): NormalizedEvent[] => [
  ereignis({ seq: 6600, type: "user", summary: "prompt", payload: { kind: "session.prompt", text: "Was heißt der Post für meine Karte?" } }),
  ereignis({ seq: 6601, type: "tool_use", summary: "bash(...)", payload: { id: "t1", name: "bash", input: { command: "ls" } } }),
  ereignis({ seq: 6602, type: "tool_result", summary: "output", payload: { id: "t1", toolUseId: "t1", output: "ok" } }),
  ereignis({ seq: 6690, type: "assistant", summary: "Kurzantwort", payload: { text: "Kurzantwort: Basalt kannst du vergessen." } }),
  ereignis({ seq: 6691, type: "system", summary: "pi: 199446 Tokens", payload: { kind: "pi.usage", usage: { input: 196655, output: 2791 } } }),
  ereignis({ seq: 6692, type: "system", summary: "pi: Kontextfenster aktualisiert", payload: { kind: "pi.context", contextInputTokens: 199446, contextWindowTokens: 262144 } }),
  ereignis({ seq: 6693, type: "system", summary: "pi: verdichtet den Kontext (von Hand ausgelöst)", payload: { kind: "pi.compaction_start", reason: "manual" } }),
  ereignis({ seq: 6694, type: "system", summary: "pi: Kontext verdichtet", payload: { kind: "pi.compaction_end", reason: "manual", aborted: false } }),
  ereignis({ seq: 6695, type: "system", summary: "pi: Kontextfenster aktualisiert", payload: { kind: "pi.context", contextInputTokens: null, contextWindowTokens: 262144 } }),
  ereignis({ seq: 6696, type: "system", summary: "pi: Kontext bei mindestens 70 % verdichtet", payload: { kind: "pi.early_compaction", success: true, threshold: 70 } }),
  ereignis({ seq: 6697, type: "system", summary: "session.turn_end", payload: { kind: "session.turn_end" } }),
];

describe("turnsOf — BUG-0346: die Antwort bleibt die Antwort", () => {
  it("die Antwort steht als offenes Ereignis da, nicht im Arbeits-Block", () => {
    const items = turnsOf(nachRichFolge(), false);
    const antwort = items.find((item) => item.kind === "event" && item.event.seq === 6690);
    expect(antwort).toBeTruthy();
    const arbeiten = items.filter((item) => item.kind === "work");
    for (const work of arbeiten) {
      if (work.kind !== "work") continue;
      expect(work.entries.filter((e) => e.kind === "note").map((e) => (e.kind === "note" ? e.event.seq : 0))).not.toContain(6690);
    }
  });

  it("nach der Antwort kommt genau eine Sammelzeile, keine Verdichtungs-Karte", () => {
    const items = turnsOf(nachRichFolge(), false);
    const letzter = items.at(-1);
    expect(letzter?.kind).toBe("kontext");
    const einzeln = items.filter((item) => item.kind === "event" && String((item.event.payload as { kind?: unknown }).kind ?? "").includes("compaction"));
    expect(einzeln).toHaveLength(0);
  });

  it("die Sammelzeile nennt Fenster und, was messbar ist — hier ohne Nachwert", () => {
    const items = turnsOf(nachRichFolge(), false);
    const notiz = items.at(-1);
    expect(notiz?.kind === "kontext" ? notiz.text : "").toBe("Kontext verdichtet · Fenster 262 K");
  });

  it("mit Messung vor und nach der Verdichtung zeigt die Zeile den Sprung", () => {
    const items = turnsOf(
      [
        ereignis({ seq: 10, type: "assistant", summary: "Antwort", payload: { text: "fertig" } }),
        ereignis({ seq: 11, type: "system", payload: { kind: "pi.context", contextInputTokens: 199446, contextWindowTokens: 262144 } }),
        ereignis({ seq: 12, type: "system", payload: { kind: "pi.compaction_start", reason: "threshold" } }),
        ereignis({ seq: 13, type: "system", payload: { kind: "pi.compaction_end", reason: "threshold" } }),
        ereignis({ seq: 14, type: "system", payload: { kind: "pi.context", contextInputTokens: 112000, contextWindowTokens: 262144 } }),
        ereignis({ seq: 15, type: "system", payload: { kind: "session.turn_end" } }),
      ],
      false,
    );
    const notiz = items.at(-1);
    expect(notiz?.kind === "kontext" ? notiz.text : "").toBe("Kontext verdichtet · 199 K → 112 K · Fenster 262 K");
  });

  it("reine Messwerte ohne Verdichtung erzeugen keine Zeile — die Kontextleiste zeigt sie schon", () => {
    const items = turnsOf(
      [
        ereignis({ seq: 20, type: "assistant", summary: "Antwort", payload: { text: "fertig" } }),
        ereignis({ seq: 21, type: "system", payload: { kind: "pi.usage", usage: { input: 4000, output: 100 } } }),
        ereignis({ seq: 22, type: "system", payload: { kind: "pi.context", contextInputTokens: 4100, contextWindowTokens: 262144 } }),
        ereignis({ seq: 23, type: "system", payload: { kind: "session.turn_end" } }),
      ],
      false,
    );
    expect(items.some((item) => item.kind === "kontext")).toBe(false);
  });

  it("ein Zug ohne Tools verliert seine Antwort ebenfalls nicht an die Verdichtung", () => {
    const items = turnsOf(
      [
        ereignis({ seq: 30, type: "assistant", summary: "Antwort", payload: { text: "die eigentliche Antwort" } }),
        ...nachRichFolge().slice(4).filter((e) => e.seq >= 6691 && e.seq <= 6696),
        ereignis({ seq: 31, type: "system", payload: { kind: "session.turn_end" } }),
      ],
      false,
    );
    expect(items.at(-1)?.kind).toBe("kontext");
    expect(items.some((item) => item.kind === "event" && item.event.seq === 30)).toBe(true);
  });

  it("die Sammelzeile hat eine Sequenznummer (Sprungmarken im Chat funktionieren)", () => {
    const items = turnsOf(nachRichFolge(), false);
    const notiz = items.at(-1);
    expect(notiz?.kind === "kontext" ? notiz.seq : 0).toBe(6696);
  });
});

describe("P113 – Chat nach Ansichtswechsel", () => {
  it("liest außerhalb des Chats keine Ereignisse für die Zugbildung", () => {
    const events = new Proxy(nachRichFolge(), {
      get() { throw new Error("unnötige Zugbildung"); },
    });
    expect(chatItemsForTab("bericht", events, false, true, 6600, null, "details")).toEqual([]);
  });

  it("behält Tool-Paar und Antwort auch vor einem späten Folgeprompt", () => {
    const events = [...nachRichFolge(), ereignis({ seq: 6698, type: "user", payload: { kind: "session.prompt", text: "Weiter?" } })];
    expect(chatItemsForTab("chat", events, true, true, 6698, null, "details")).toEqual(turnsOf(events, true));
  });
});
