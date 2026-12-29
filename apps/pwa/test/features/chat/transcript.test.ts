import { describe, expect, it } from "vitest";
import { stripStyleMarker, withStyleMarker } from "../../../src/features/chat/domain/prompt-marker.ts";
import { lastAnswerOf, transcriptOf, type ChatEvent } from "../../../src/features/chat/domain/transcript.ts";
import { isBusy, statusFromSession, statusOf } from "../../../src/features/chat/domain/status.ts";

const ev = (seq: number, type: string, payload: Record<string, unknown>, extra: Partial<ChatEvent> = {}): ChatEvent => ({
  seq,
  ts: `2026-12-27T10:00:${String(seq).padStart(2, "0")}Z`,
  sessionId: "s1",
  type,
  summary: typeof payload.text === "string" ? String(payload.text).slice(0, 200) : "",
  payload,
  blobRef: null,
  ...extra,
});

describe("chat: Stil-Marker (domain)", () => {
  it("hängt den Marker an und entfernt ihn wieder — mitten im Text bleibt er stehen", () => {
    const ausf = withStyleMarker("Was kostet Laden in Köln?", "ausfuehrlich");
    expect(ausf.startsWith("Was kostet Laden in Köln?")).toBe(true);
    expect(ausf).toContain("Bitte antworte ausführlich");
    expect(ausf).toContain("[[av-chat-stil:ausfuehrlich]]");
    expect(stripStyleMarker(withStyleMarker("  Was kostet Laden?  ", "kurz"))).toBe("Was kostet Laden?");
    expect(stripStyleMarker("Der Marker [[av-chat-stil:kurz]] steht mitten im Text")).toBe("Der Marker [[av-chat-stil:kurz]] steht mitten im Text");
  });

  it("ohne Text entsteht kein Prompt", () => {
    expect(withStyleMarker("   ", "standard")).toBe("");
  });
});

describe("chat: Transcript (domain)", () => {
  it("zeigt Frage und Antwort; Denken und Werkzeuge erscheinen nie als Text", () => {
    const entries = transcriptOf([
      ev(1, "user", { kind: "session.prompt", text: withStyleMarker("Erklär mir Blu-ray-Regionen", "standard") }),
      ev(2, "thinking", { text: "Ich überlege…" }),
      ev(3, "tool_use", { name: "web_search", command: "curl https://…" }),
      ev(4, "assistant", { text: "Regionen sind eine Vertriebs-" }),
      ev(5, "assistant", { text: "entscheidung der Anbieter." }),
      ev(6, "system", { kind: "session.turn_end" }),
    ]);
    expect(entries.map((entry) => entry.kind)).toEqual(["question", "answer"]);
    expect(entries[0]).toMatchObject({ text: "Erklär mir Blu-ray-Regionen", attachments: [] });
    expect(entries[1]).toMatchObject({ text: "Regionen sind eine Vertriebs-entscheidung der Anbieter.", seq: 4, endSeq: 5 });
    expect(JSON.stringify(entries)).not.toContain("web_search");
    expect(JSON.stringify(entries)).not.toContain("Ich überlege");
    expect(JSON.stringify(entries)).not.toContain("av-chat-stil");
  });

  it("eine kurze Ankündigung vor einem Werkzeug weicht der Antwort; Ergebnisse und die letzte Meldung bleiben (ADR-0180)", () => {
    const zug = (...texte: string[]) => transcriptOf([ev(1, "user", { text: "Frage" }), ...texte.flatMap((text, i) => [ev(2 + i * 2, "assistant", { text }), ev(3 + i * 2, i < texte.length - 1 ? "tool_use" : "system", {})])]).slice(1).map((entry) => entry.text);
    const antwort = "Der Bus fährt um 14:05 Uhr ab Bahnhof, Steig 3, und braucht 12 Minuten.";
    expect(zug("Ich lese kurz die Learning-Loop.", antwort)).toEqual([antwort]);
    // Solange nichts folgt, steht die Meldung da — sonst wäre die Fläche leer.
    expect(zug("Ich lese kurz die Learning-Loop.")).toEqual(["Ich lese kurz die Learning-Loop."]);
    // Erst die Antwort, dann noch ein Schritt im Hintergrund: die Antwort geht nicht verloren.
    expect(zug(antwort, "Fertig.")).toEqual([antwort, "Fertig."]);
    const lang = "Ergebnis. ".repeat(40).trim();
    expect(zug(lang, `${lang} Und mehr.`)).toHaveLength(2);
  });

  it("entfernt den Stil-Marker auch aus der Antwort am Ende — mitten im Text bleibt er stehen", () => {
    expect(transcriptOf([ev(1, "assistant", { text: withStyleMarker("Kurz und klar", "kurz") })])[0]).toMatchObject({ text: "Kurz und klar" });
    expect(transcriptOf([ev(1, "assistant", { text: "Der Marker [[av-chat-stil:kurz]] steht mitten im Text" })])[0]).toMatchObject({
      text: "Der Marker [[av-chat-stil:kurz]] steht mitten im Text",
    });
  });

  it("Anhänge werden zu Chips, ihr Text erscheint nicht im Prompt", () => {
    const entries = transcriptOf([
      ev(1, "user", {
        kind: "session.prompt",
        text: "Was sagst du zum Foto?",
        attachments: [{ id: "a1", name: "zettel.jpg", mimeType: "image/jpeg", bytes: 20480, kind: "image", method: "upload" }],
      }),
    ]);
    expect(entries[0]).toMatchObject({ text: "Was sagst du zum Foto?", attachments: [{ id: "a1", name: "zettel.jpg", bytes: 20480 }] });
  });

  it("eine ausgelagerte Antwort (K5) bleibt als Vorschau mit Blob-Verweis markiert", () => {
    const entries = transcriptOf([ev(9, "assistant", { preview: "erste Zeilen…" }, { summary: "erste Zeilen…", blobRef: "sha256:abc" })]);
    expect(entries[0]).toMatchObject({ kind: "answer", text: "erste Zeilen…", blobRef: "sha256:abc" });
    const answer = lastAnswerOf(entries);
    expect(answer?.blobRef).toBe("sha256:abc");
  });

  it("leere Ereignisse und Systemzeilen lassen das Gespräch leer", () => {
    expect(transcriptOf([ev(1, "system", { kind: "session.prompt" }), ev(2, "assistant", {}), ev(3, "user", { text: "   " })])).toEqual([]);
    expect(lastAnswerOf([])).toBeNull();
  });
});

describe("chat: Statuszeile (domain)", () => {
  it("wechselt mit den Ereignissen in Alltagssprache-Ids", () => {
    const base = [ev(1, "user", { kind: "session.prompt", text: "Frage" })];
    expect(statusOf(base)).toBe("sending");
    expect(statusOf([...base, ev(2, "thinking", { text: "…" })])).toBe("thinking");
    expect(statusOf([...base, ev(2, "tool_use", { name: "read" })])).toBe("reading");
    expect(statusOf([...base, ev(2, "assistant", { text: "Antwort" })])).toBe("writing");
    expect(statusOf([...base, ev(2, "assistant", { text: "Antwort" }), ev(3, "system", { kind: "session.turn_end" })])).toBe("done");
    expect(statusOf([...base, ev(2, "system", { kind: "session.interrupted" })])).toBe("interrupted");
    expect(statusOf([...base, ev(2, "gate", { question: "Darf ich das ausführen?" })])).toBe("approval");
    expect(statusOf([...base, ev(2, "gate", {}), ev(3, "system", { kind: "session.approval_decided", status: "approved" })])).toBe("working");
    expect(statusOf([...base, ev(2, "gate", {}), ev(3, "system", { kind: "session.approval_decided", status: "rejected" })])).toBe("interrupted");
    expect(statusOf([...base, ev(2, "error", { detail: "Anbieterfehler" })])).toBe("failed");
    expect(statusOf([...base, ev(2, "system", { kind: "session.start_failed", error: "Modell nicht angeboten" })])).toBe("failed");
    expect(statusOf([...base, ev(2, "system", { kind: "session.resume_failed" })])).toBe("failed");
    expect(statusOf([...base, ev(2, "system", { kind: "provider.error" })])).toBe("failed");
  });

  it("ohne Ereignis gilt der Anker; ungeordnete Ereignisse zählen in ihrer Folge", () => {
    expect(statusOf([])).toBe("idle");
    expect(statusOf([], "done")).toBe("done");
    const shuffled = [ev(3, "system", { kind: "session.turn_end" }), ev(1, "user", { kind: "session.prompt" }), ev(2, "assistant", { text: "a" })];
    expect(statusOf(shuffled)).toBe("done");
  });

  it("Sitzungszustand und Busy-Regel", () => {
    expect(statusFromSession({ status: "waiting_approval" })).toBe("approval");
    // Der Sitzungsstatus allein weiß nichts über Werkzeuge: ohne Werkzeugereignis schreibt die Sitzung.
    expect(statusFromSession({ status: "working" })).toBe("writing");
    expect(statusFromSession({ status: "parked" })).toBe("paused");
    expect(statusFromSession({ status: "stopped" }, "done")).toBe("interrupted");
    expect(statusFromSession({ status: "idle" }, "done")).toBe("done");
    expect(statusFromSession(null)).toBe("idle");
    expect([isBusy("working"), isBusy("done"), isBusy("approval")]).toEqual([true, false, true]);
  });
});
