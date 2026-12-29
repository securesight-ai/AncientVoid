import { describe, expect, it } from "vitest";
import { followUpsOf, MAX_FOLLOW_UPS } from "../../../src/features/chat/domain/followups.ts";
import { archivRows, historyRows, titleOf } from "../../../src/features/chat/domain/history.ts";
import { provenanceOf } from "../../../src/features/chat/domain/provenance.ts";
import { sourcesOf } from "../../../src/features/chat/domain/sources.ts";
import type { ChatAnswer, ChatQuestion } from "../../../src/features/chat/domain/transcript.ts";

const answer = (text: string): ChatAnswer => ({ kind: "answer", seq: 2, endSeq: 2, ts: "2026-12-27T10:00:02Z", text, blobRef: null });
const question = (text: string): ChatQuestion => ({ kind: "question", seq: 1, ts: "2026-12-27T10:00:00Z", text, attachments: [] });
const scope = { project: "/srv/hub/chat" };

describe("chat: Quellen (domain)", () => {
  it("findet nur echte Links aus der Antwort, je URL einmal", () => {
    const text = [
      "Laut [Wikipedia](https://de.wikipedia.org/wiki/Blu-ray) und erneut",
      "[Wikipedia](https://de.wikipedia.org/wiki/Blu-ray/) ist es regional.",
      "Siehe auch [Startseite](http://example.com/a).",
      "Ein Pfad wie /docs/hinweis ist keine Quelle.",
    ].join("\n");
    const sources = sourcesOf(text);
    expect(sources.map((s) => s.url)).toEqual(["https://de.wikipedia.org/wiki/Blu-ray", "http://example.com/a"]);
    expect(sources[0]).toMatchObject({ label: "Wikipedia", host: "de.wikipedia.org" });
  });

  it("eine Adresse in einer kaputt gebauten Klammer zählt als nackter Link", () => {
    const sources = sourcesOf("[Startseite](http://example.com/a, und weiter)");
    expect(sources.map((source) => source.url)).toEqual(["http://example.com/a"]);
  });

  it("ohne Link gibt es keine Quellen-Pills", () => {
    expect(sourcesOf("Ich habe keine Belege in dieser Antwort.")).toEqual([]);
  });

  it("ein nackter Link in einer Zeile zählt ebenfalls — Punkt am Ende ist nicht Teil der URL", () => {
    const sources = sourcesOf("AC führt erst im Bordlader zum Ziel.\n\nQuelle:\nhttps://wallbox.mennekes.de/wissen/ac-oder-dc-laden/.");
    expect(sources.map((source) => source.url)).toEqual(["https://wallbox.mennekes.de/wissen/ac-oder-dc-laden/"]);
    expect(sources[0]?.label).toBe("wallbox.mennekes.de");
  });

  it("ein nackter Link in spitzen Klammern zählt, sein Label ist die Domain", () => {
    expect(sourcesOf("Siehe <https://example.org/preis>")).toEqual([{ url: "https://example.org/preis", label: "example.org", host: "example.org" }]);
  });
});

describe("chat: Folgefragen (domain)", () => {
  it("richten sich nach der Antwortform", () => {
    expect(followUpsOf(answer("Hier der Code:\n```ts\nconst a = 1;\n```"), question("Mach Code"))).toEqual(["explain_code", "example"]);
    expect(followUpsOf(answer("Text mit [Quelle](https://example.org/x)."), null, 1)).toEqual(["summarize_sources", "deeper"]);
    expect(followUpsOf(answer("x".repeat(1500)), null)).toEqual(["shorter"]);
    // Punkt 7: ohne Inhalt kein Knopf — „Erklär es genauer" nach einer Floskel war der Fehlgriff.
    expect(followUpsOf(answer("Knapp."), null)).toEqual([]);
    expect(followUpsOf(answer("Die Tomate braucht sechs Stunden direktes Licht am Tag."), null)).toEqual(["deeper"]);
  });

  it("ohne Antwort keine Vorschläge, und nie mehr als drei", () => {
    expect(followUpsOf(null, question("Frage"))).toEqual([]);
    const many = followUpsOf(answer("```js\ncode\n``` und [Quelle](https://example.org) kurz"), question("F"), 2);
    expect(many.length).toBeLessThanOrEqual(MAX_FOLLOW_UPS);
    expect(new Set(many).size).toBe(many.length);
  });
});

describe("chat: Herkunft (domain)", () => {
  const belegt = {
    adapter: "claude-lokal",
    model: null,
    project: "/srv/hub/chat",
    sessionId: "3f1b9afd-f0f0-467a-8298-266f28036549",
    sessionTitle: "Ladetarife vergleichen",
    answeredAt: "2026-12-27T10:00:04Z",
    style: "ausfuehrlich",
    sourceCount: 2,
    neededApproval: true,
    questionCount: 3,
  };

  it("ordnet Belegtes den Alltagszeilen zu und das Übrige dahinter", () => {
    const herkunft = provenanceOf(belegt);
    expect(herkunft.facts.map((fact) => fact.id)).toEqual(["answered_at", "style", "sources", "approval"]);
    expect(herkunft.technical.map((fact) => fact.id)).toEqual(["adapter", "project", "session", "session_id", "turns"]);
    expect(herkunft.technical.find((fact) => fact.id === "session")?.value).toBe("Ladetarife vergleichen");
    expect(herkunft.technical.find((fact) => fact.id === "session_id")?.value).toBe("3f1b9afd-f0f0-467a-8298-266f28036549");
  });

  it("sagt in Alltagsworten, was der Zug getan hat", () => {
    const herkunft = provenanceOf({ ...belegt, work: { searched: true, read: true, ran: false } });
    expect(herkunft.summary).toEqual(["did_search", "did_read"]);
  });

  it("ohne Titel bleibt die Sitzungs-Id als Beleg, ohne Freigabe keine Freigabe-Zeile", () => {
    const herkunft = provenanceOf({
      adapter: "pi",
      model: "qwen3.8-flash-next",
      project: null,
      sessionId: "abc123",
      sessionTitle: null,
      answeredAt: null,
      style: null,
      sourceCount: 0,
      neededApproval: false,
      questionCount: 1,
    });
    expect(herkunft.facts).toEqual([]);
    expect(herkunft.technical.map((fact) => fact.id)).toEqual(["adapter", "model", "session", "turns"]);
    expect(herkunft.technical.map((fact) => fact.value)).toEqual(["pi", "qwen3.8-flash-next", "abc123", "1"]);
  });
});

describe("chat: Verlauf (domain)", () => {
  const sessions = [
    { id: "s3", title: "Älterer Chat", project: "/srv/hub/chat", adapter: "claude-lokal", status: "idle", updatedAt: "2026-12-25T09:00:00Z" },
    { id: "s1", title: "Ladetarife", project: "/srv/hub/chat", adapter: "claude-lokal", status: "working", updatedAt: "2026-12-27T10:00:00Z" },
    { id: "s2", title: "Agentenlauf", project: "/srv/hub/andere", adapter: "claude-lokal", status: "idle", updatedAt: "2026-12-27T11:00:00Z" },
    { id: "s4", title: "Archiviert", project: "/srv/hub/chat", adapter: "claude-lokal", status: "stopped", updatedAt: "2026-12-27T12:00:00Z", archived: true },
    { id: "s5", project: "/srv/hub/chat", adapter: "pi", status: "idle", updatedAt: "2026-12-27T13:00:00Z" },
  ];

  it("zeigt die Sitzungen dieses Chat-Arbeitsplatzes mit jedem Harness, neueste zuerst", () => {
    expect(historyRows(sessions, scope).map((row) => row.id)).toEqual(["s5", "s1", "s3"]);
  });

  it("ohne Profil kein Verlauf; archived bleibt draußen", () => {
    expect(historyRows(sessions, null)).toEqual([]);
    expect(historyRows(sessions, { project: "/srv/hub/chat" }).some((row) => row.id === "s4")).toBe(false);
  });

  it("abgelegte Gespräche stehen eigens da — sichtbar, also auch löschbar", () => {
    const scope = { project: "/srv/hub/chat" };
    expect(archivRows(sessions, scope).map((row) => row.id)).toEqual(["s4"]);
    expect(archivRows(sessions, null)).toEqual([]);
    expect(historyRows(sessions, scope).some((row) => row.id === "s4")).toBe(false);
  });

  it("Titel: eigener, sonst die Kurz-Id — nie ein erfundenes Thema", () => {
    expect(titleOf(sessions[4] ?? sessions[0])).toBe("s5");
    expect(titleOf({ id: "abcdefgh-1234", project: "/srv/hub/chat", status: "idle", updatedAt: "" })).toBe("abcdefgh");
  });
});
