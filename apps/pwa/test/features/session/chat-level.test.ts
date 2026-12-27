import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";
import { chatItemsForTab } from "../../../src/features/session/application/chat-items.ts";
import { chatItemsOf, levelOf, presetOf, presetOfStored, revealAt, tabForLevel } from "../../../src/features/session/domain/chat-level.ts";
import { messageStartsOf, placeOf } from "../../../src/features/session/domain/chat-place.ts";
import { activityOf, turnsOf, type ChatItem, type Work } from "../../../src/features/session/domain/turns.ts";

/** Nutzerauftrag 23.12.2026: drei Stufen — der Überblick zeigt Nachrichten und Fragen, nie das Denken. */

let seq = 0;
const ev = (type: string, payload: Record<string, unknown> = {}, summary = type): NormalizedEvent => {
  seq += 1;
  return { seq, ts: new Date(1_790_000_000_000 + seq * 1000).toISOString(), sessionId: "s", type, summary, payload, blobRef: null };
};
const user = (text = "mach") => ev("user", { kind: "session.prompt", text });
const think = (text = "geheimer Gedanke") => ev("thinking", { text }, text);
const say = (text: string) => ev("assistant", { text }, text);
const use = (id: string, name: string, input: Record<string, unknown>) => ev("tool_use", { id, name, input });
const done = (id: string, content = "ok") => ev("tool_result", { toolUseId: id, content });
const end = () => ev("system", { kind: "session.turn_end" });

const overview = (events: NormalizedEvent[], live = false) => chatItemsForTab("chat", events, live, false, undefined, null, "overview");
const kinds = (items: ChatItem[]) => items.map((i) => (i.kind === "event" ? i.event.type : i.kind));
const workOf = (items: ChatItem[]) => items.find((i): i is Work => i.kind === "work");

describe("Überblick: Denken steht nie im Chat", () => {
  it.each([
    ["ohne Arbeit davor", () => [user(), think(), say("Fertig."), end()], ["user", "assistant"]],
    ["nach dem letzten Schritt", () => [user(), use("a", "Read", { path: "a" }), done("a"), think(), say("Fertig."), end()], ["user", "work", "assistant"]],
    ["als letztes Ereignis des Zugs", () => [user(), use("a", "Read", { path: "a" }), done("a"), think(), end()], ["user", "work"]],
    ["vor dem ersten Schritt", () => [user(), think(), use("a", "Read", { path: "a" }), done("a"), say("Fertig."), end()], ["user", "work", "assistant"]],
  ])("%s", (_name, events, expected) => {
    expect(kinds(overview(events()))).toEqual(expected);
  });

  const FIXTURES = new URL("../../fixtures/turns/", import.meta.url);
  for (const name of readdirSync(FIXTURES).filter((f) => f.endsWith(".json"))) {
    it(`Mitschnitt ${name}: Auftrag, eine Arbeit, Antwort — kein Denken, kein Zwischentext`, () => {
      const events = JSON.parse(readFileSync(new URL(name, FIXTURES), "utf8")) as NormalizedEvent[];
      for (let n = 1; n <= events.length; n++) {
        const items = overview(events.slice(0, n), true);
        expect(items.some((i) => i.kind === "event" && i.event.type === "thinking"), `nach ${n} Ereignissen`).toBe(false);
        expect(items.filter((i) => i.kind === "work").length).toBeLessThanOrEqual(1);
      }
      expect(overview(events).at(-1)).toMatchObject({ kind: "event", event: { type: "assistant" } });
    });
  }
});

describe("Überblick: was bleibt", () => {
  it("Zwischentexte gehören zur Arbeit, die Antwort steht offen", () => {
    const events = [user(), use("a", "Read", { path: "a" }), done("a"), say("jetzt die Tests"), use("b", "Bash", { command: "npm test" }), done("b"), say("Alles grün."), end()];
    const items = overview(events);
    expect(kinds(items)).toEqual(["user", "work", "assistant"]);
    expect(items.at(-1)).toMatchObject({ event: { payload: { text: "Alles grün." } } });
  });

  it("eine eben fertige Antwort bleibt im laufenden Zug sichtbar, statt bis zum Zugende in der Arbeit zu verschwinden", () => {
    const events = [user(), use("a", "Read", { path: "a" }), done("a"), say("Soll ich das ändern?")];
    expect(kinds(overview(events, true))).toEqual(["user", "work", "assistant"]);
  });

  it("Fehler, Anbieterfehler, Zugänge, Ergebnisse und Unbekanntes stehen offen — auch mitten in der Arbeit", () => {
    const events = [
      user(), use("a", "Bash", { command: "ls" }), ev("error", { message: "kaputt" }), ev("system", { kind: "provider.error" }),
      ev("system", { kind: "access.needed", name: "TOKEN", path: "/x" }), ev("future_type"), say("Fertig."), end(),
      ev("system", { kind: "session.artifacts", artifacts: [], omitted: 1, reason: null }),
    ];
    expect(kinds(overview(events))).toEqual(["user", "work", "error", "system", "system", "unknown", "assistant", "artifacts"]);
  });

  it("eine Meldung nach der Antwort zieht die Antwort nicht in die Arbeit", () => {
    const events = [user(), use("a", "Read", { path: "a" }), done("a"), say("Die Antwort."), ev("system", { kind: "access.secret_seen", name: "K", path: "/x" }), end()];
    for (const level of ["overview", "details"] as const) expect(kinds(chatItemsForTab("chat", events, false, false, undefined, null, level))).toEqual(["user", "work", "assistant", "system"]);
  });

  it("eine Rückfrage als Werkzeugaufruf steht als Frage da, mit ihrem Wortlaut", () => {
    const events = [user(), use("q", "AskUserQuestion", { questions: [{ question: "Rot oder grün?", header: "Farbe" }] })];
    expect(overview(events, true).at(-1)).toMatchObject({ kind: "question", texts: ["Rot oder grün?"], answer: "" });
  });

  it("Verdichtung und Skill-Kette stehen erst in den Details", () => {
    const events = [user(), say("Fertig."), ev("system", { kind: "pi.compaction_start" }), ev("system", { kind: "pi.compaction_end" }), ev("system", { kind: "session.skill_chain" }), end()];
    expect(kinds(overview(events))).toEqual(["user", "assistant"]);
    expect(kinds(chatItemsOf(events, false, "details"))).toContain("kontext");
  });
});

describe("Überblick: die eine Zeile sagt, was gerade geschieht", () => {
  const now = (events: NormalizedEvent[], stream: "thinking" | "answering" | null = null) => activityOf(workOf(overview(events, true))!, stream);

  it("nennt den laufenden Schritt mit Ziel", () => {
    expect(now([user(), use("a", "Bash", { command: "npm test" })])).toEqual({ kind: "step", verb: "Führt aus", target: "npm test" });
  });

  it("reines Denken ist eine Zeile ohne Text und verschwindet mit dem Zugende", () => {
    const events = [user(), think()];
    expect(now(events)).toEqual({ kind: "thinking" });
    expect(kinds(overview([...events, end()]))).toEqual(["user"]);
  });

  it("Live-Denken zwischen zwei Schritten heißt „denkt“; ein laufender Schritt geht vor", () => {
    const events = [user(), use("a", "Read", { path: "a" }), done("a")];
    expect(now(events)).toMatchObject({ kind: "step", verb: "Liest" });
    expect(now(events, "thinking")).toEqual({ kind: "thinking" });
    expect(now(events, "answering")).toEqual({ kind: "answering" });
    expect(now([...events, use("b", "Write", { file_path: "b.ts" })], "thinking")).toMatchObject({ verb: "Schreibt", target: "b.ts" });
  });
});

describe("Details und Alles", () => {
  it("Details: Denken ist eine Notiz der Arbeit, nie offener Text — auch live", () => {
    const events = [user(), think("eins"), use("a", "Read", { path: "a" }), done("a"), think("zwei")];
    for (const live of [true, false]) {
      const items = chatItemsOf(events, live, "details");
      expect(kinds(items)).toEqual(["user", "work"]);
      expect(workOf(items)!.entries.map((e) => e.kind)).toEqual(["note", "step", "note"]);
    }
  });

  it("Text vor dem ersten Schritt steht offen vor der Arbeit, auch wenn sie mit Denken begann", () => {
    const events = [user(), think(), say("Ich schaue nach."), use("a", "Read", { path: "a" }), done("a"), end()];
    expect(kinds(turnsOf(events, false))).toEqual(["user", "assistant", "work"]);
  });
});

describe("Eine gespeicherte Wahl", () => {
  it("Bestandsgeräte: Lesen und nie gewählt → Überblick, gespeicherter Verlauf → Alles, Unsinn → Überblick", () => {
    expect(["lesen", null, "kaputt"].map((s) => levelOf(presetOfStored(s)))).toEqual(["overview", "overview", "overview"]);
    expect(["debuggen", "ueberwachen"].map((s) => levelOf(presetOfStored(s)))).toEqual(["all", "all"]);
    expect(presetOfStored("ueberwachen")).toBe("ueberwachen");
  });

  it("jede Stufe übersteht Speichern und Lesen; „Alles“ beginnt ungefiltert", () => {
    for (const level of ["overview", "details", "all"] as const) expect(levelOf(presetOfStored(presetOf(level)))).toBe(level);
    expect(presetOf("all")).toBe("debuggen");
  });

  it("die Stufe bestimmt, ob der Chat Züge oder den Verlauf zeigt; andere Reiter bleiben", () => {
    expect([tabForLevel("chat", "all"), tabForLevel("verlauf", "overview"), tabForLevel("diff", "all")]).toEqual(["verlauf", "chat", "diff"]);
  });
});

describe("Fundstellen werden sichtbar gemacht (Suche, Benachrichtigung)", () => {
  const events = [user(), think(), use("a", "Read", { path: "a" }), done("a"), say("zwischendurch"), use("b", "Bash", { command: "ls" }), done("b", "x".repeat(4000)), say("Fertig."), end()];
  const at = (i: number, preset: "lesen" | "details" | "ueberwachen" | "debuggen" = "lesen") => revealAt(events, events[i]!.seq, preset, false);

  it("Nachricht, Schritt und Zwischentext bleiben im Überblick; ein Ergebnis führt zu seinem Schritt", () => {
    expect(at(7)).toMatchObject({ preset: "lesen", place: { work: null } });
    expect(at(4)).toMatchObject({ preset: "lesen", place: { anchor: events[4]!.seq, work: expect.any(String) } });
    expect(at(3)).toMatchObject({ preset: "lesen", place: { anchor: events[2]!.seq } });
  });

  it("Denken braucht die Details, ein Ereignis ohne Platz im Chat den Verlauf", () => {
    expect(at(1)).toMatchObject({ preset: "details", place: { anchor: events[1]!.seq } });
    expect(at(8)).toEqual({ preset: "debuggen", place: null });
  });

  it("im Verlauf bleibt der Filter, solange er das Ziel zeigt; ein unbekanntes Ziel ändert nichts", () => {
    expect(at(3, "ueberwachen").preset).toBe("ueberwachen");
    expect(at(6, "ueberwachen").preset).toBe("debuggen");
    expect(revealAt(events, 999_999, "lesen", false)).toEqual({ preset: "lesen", place: null });
  });
});

describe("BUG-0471: Abschnitte einer Antwort sind eine Nachricht", () => {
  const antworten = (items: ChatItem[]) => items.flatMap((i) => (i.kind === "event" && i.event.type === "assistant" ? [i.event] : []));

  it("im Überblick und in den Details steht eine Antwort aus Abschnitten als eine Nachricht — auch mit Kontextmeldung dazwischen", () => {
    const events = [user(), use("a", "Bash", { command: "npm test" }), done("a", "grün"), say("Alles ist auf "), ev("system", { kind: "acp.context", contextInputTokens: 9, contextWindowTokens: 10 }), say("`main`."), end()];
    for (const level of ["overview", "details"] as const) {
      const items = chatItemsOf(events, false, level);
      expect(kinds(items), level).toEqual(["user", "work", "assistant"]);
      expect(antworten(items)[0]).toMatchObject({ seq: events[3]!.seq, endSeq: events[5]!.seq, summary: "Alles ist auf `main`.", payload: { text: "Alles ist auf `main`." } });
    }
  });

  it("während der Zug läuft wächst die Nachricht, statt eine zweite Zeile zu beginnen", () => {
    const events = [user(), use("a", "Bash", { command: "npm test" }), done("a", "grün"), say("Alles "), say("ist ")];
    expect(antworten(overview(events, true)).map((e) => e.payload.text)).toEqual(["Alles ist "]);
    expect(antworten(overview([...events, say("grün.")], true)).map((e) => e.payload.text)).toEqual(["Alles ist grün."]);
  });

  it("vor dem ersten Schritt gilt dieselbe Regel", () => {
    const events = [user(), think(), say("Ich schaue "), say("nach."), use("a", "Read", { path: "a" }), done("a"), end()];
    expect(kinds(overview(events))).toEqual(["user", "assistant", "work"]);
    expect(antworten(overview(events))[0]!.payload.text).toBe("Ich schaue nach.");
  });

  it("Denken, ein Fehler und ein neuer Prompt beenden die Nachricht", () => {
    const events = [user(), say("Erster Teil."), think(), say("Zweiter "), say("Teil."), ev("error", { message: "kaputt" }), say("Dritter Teil."), user("weiter"), say("Vierter Teil.")];
    expect(antworten(overview(events)).map((e) => e.payload.text)).toEqual(["Erster Teil.", "Zweiter Teil.", "Dritter Teil.", "Vierter Teil."]);
  });

  it("eine Fundstelle mitten in der Nachricht führt zu ihrem Anfang — die Zeile, die sie offen hält", () => {
    const events = [user(), use("a", "Read", { path: "a" }), done("a"), say("Alles "), say("ist "), say("fertig."), end()];
    const place = { anchor: events[3]!.seq, work: null, thinking: false };
    for (const level of ["overview", "details"] as const) expect(placeOf(chatItemsOf(events, false, level), place.anchor), level).toEqual(place);
    // Jeder Abschnitt der Nachricht — auch ihr letzter, wie eine Benachrichtigung ihn nennt.
    for (const abschnitt of events.slice(3, 6)) expect(revealAt(events, abschnitt.seq, "lesen", false)).toEqual({ preset: "lesen", place });
    // Die Kontextmeldung dazwischen bleibt, was sie war: kein Platz im Chat, also der Verlauf.
    const mitMeldung = [user(), say("Vermittler ist wi"), ev("system", { kind: "acp.context" }), say("eder da."), end()];
    expect(revealAt(mitMeldung, mitMeldung[2]!.seq, "debuggen", false)).toEqual({ preset: "debuggen", place: null });
  });

  it("BUG-0474: eine Nachricht, der noch ein Schritt folgt, steht im Überblick und in den Details — nur eine Einleitung gehört zur Arbeit", () => {
    const meldung = "Alles, was ich ohne dich erledigen kann, ist auf `main`: P124 ist abgeschlossen, P123 wartet auf deine Entscheidung zu ADR-0164. Der Rollout steht aus, ebenso die Sichtprüfung am Handy.";
    const events = [user(), use("a", "Bash", { command: "npm test" }), done("a", "grün"), say("jetzt mehr"), use("b", "Read", { path: "b" }), done("b"), say(meldung), use("c", "Read", { path: "c" }), end()];
    for (const level of ["overview", "details"] as const) {
      const items = chatItemsOf(events, false, level);
      expect(kinds(items), level).toEqual(["user", "work", "assistant"]);
      expect(antworten(items).map((e) => e.payload.text), level).toEqual([meldung]);
    }
    // Läuft der Zug noch, gilt dasselbe — der Leser sieht die Nachricht, bevor der Zug endet.
    expect(antworten(overview(events.slice(0, -1), true)).map((e) => e.payload.text)).toEqual([meldung]);
    expect(antworten(chatItemsOf(events.slice(0, -1), true, "details")).map((e) => e.payload.text)).toEqual([meldung]);
  });

  it("nach dem Strom ist nur der Anfang einer Nachricht ein Sprungziel — ihre späteren Abschnitte lassen den Leser, wo er ist", () => {
    const davor = [user(), use("a", "Read", { path: "a" }), done("a")];
    const texte = (stapel: NormalizedEvent[]) => messageStartsOf(davor, stapel).map((e) => e.payload.text);
    expect(texte([say("Alles "), say("ist ")])).toEqual(["Alles "]);
    expect(messageStartsOf([...davor, say("Alles ")], [say("ist ")])).toEqual([]);
    expect(texte([ev("system", { kind: "acp.context" }), say("Neu ")])).toEqual(["Neu "]);
  });
});
