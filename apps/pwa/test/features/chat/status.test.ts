import { describe, expect, it } from "vitest";
import { compactingSince, dauerSeit, isBusy, statusOf } from "../../../src/features/chat/domain/status.ts";
import type { ChatEvent } from "../../../src/features/chat/domain/transcript.ts";
import { tChat } from "../../../src/features/chat/i18n.ts";

const event = (seq: number, type: string, payload: Record<string, unknown> = {}): ChatEvent => ({
  seq,
  ts: "2026-12-29T07:00:00.000Z",
  sessionId: "s",
  type,
  summary: "",
  payload,
  blobRef: null,
});

describe("Statuszeile der Chat-Fläche", () => {
  it("sagt, dass im Netz gesucht wird", () => {
    expect(statusOf([event(1, "user"), event(2, "tool_use", { name: "WebSearch" })], "sending")).toBe("searching");
  });

  it("sagt, dass in Unterlagen gelesen wird", () => {
    expect(statusOf([event(1, "user"), event(2, "tool_use", { name: "Read" })], "sending")).toBe("reading");
  });

  it("bleibt allgemein, wenn der Schritt nicht einzuordnen ist", () => {
    expect(statusOf([event(1, "user"), event(2, "tool_use", { name: "Mcp__Odd" })], "sending")).toBe("working");
  });

  it("gilt beim Suchen, Lesen und Ausführen als beschäftigt, damit eine neue Frage wartet", () => {
    for (const name of ["WebSearch", "Read", "Bash", "Mcp__Odd"]) {
      expect(isBusy(statusOf([event(1, "user"), event(2, "tool_use", { name })], "sending")), name).toBe(true);
    }
    expect(isBusy("done")).toBe(false);
  });
});

describe("Warten auf das Modell (ADR-0199)", () => {
  const wait = [event(1, "user"), event(2, "system", { kind: "inference.slot_wait", grund: "modell_startet" })];

  it("sagt, dass die Frage wartet und von selbst losgeht, und gilt als beschäftigt", () => {
    expect(statusOf(wait)).toBe("engine_starting");
    expect(isBusy("engine_starting")).toBe(true);
    expect(tChat("chat.status_engine_starting")).toContain("goes out by itself");
  });

  it("endet mit dem Start des Agenten oder damit, dass jemand die Frage zurücknimmt", () => {
    expect(statusOf([...wait, event(3, "system", { kind: "session.started" })])).toBe("sending");
    expect(statusOf([...wait, event(3, "user"), event(4, "assistant")])).toBe("writing");
    expect(statusOf([...wait, event(3, "system", { kind: "session.unqueued" })])).toBe("interrupted");
    expect(statusOf([...wait, event(3, "system", { kind: "session.stopped" })])).toBe("interrupted");
  });

  it("ein besetztes Modell ist kein startendes, und eine zurückgenommene Frage beendet keine laufende Antwort", () => {
    expect(statusOf([event(1, "user"), event(2, "system", { kind: "inference.slot_wait", grund: "modell_besetzt" })])).toBe("sending");
    expect(statusOf([event(1, "assistant"), event(2, "system", { kind: "session.unqueued" })])).toBe("writing");
  });
});

describe("Ein gescheiterter Zug (sim/P0082)", () => {
  const failed = (category: string | undefined, ...after: ChatEvent[]) =>
    statusOf([event(1, "user"), event(2, "system", { kind: "provider.error", ...(category ? { category } : {}) }), event(3, "system", { kind: "session.main_turn_end" }), event(4, "system", { kind: "session.turn_end", reason: "error", code: null }), ...after]);

  it("bleibt gescheitert, auch wenn danach das Zugende kommt, und nennt den Grund", () => {
    expect(failed("network")).toBe("failed_unreachable");
    expect(failed("server")).toBe("failed_unreachable");
    expect(failed("auth")).toBe("failed_refused");
    expect(failed("quota")).toBe("failed_limit");
    expect(failed("rate_limit")).toBe("failed_limit");
    expect(failed("context")).toBe("failed_context");
    expect(failed("unknown")).toBe("failed");
    expect(failed(undefined)).toBe("failed");
  });

  it("auch ohne eigene Fehlermeldung ist ein Zugende mit Fehler kein „Fertig“", () => {
    expect(statusOf([event(1, "user"), event(2, "system", { kind: "session.turn_end", reason: "error" })])).toBe("failed");
  });

  it("hält niemanden auf: die nächste Frage geht sofort raus und löst die Meldung ab", () => {
    expect(isBusy(failed("network"))).toBe(false);
    expect(failed("network", event(5, "user"), event(6, "assistant"), event(7, "system", { kind: "session.turn_end", code: 0 }))).toBe("done");
  });

  it("sagt in Alltagssprache, was los ist, nie den Schlüssel", () => {
    // Unter einer Teilantwort wäre „es kam keine Antwort“ gelogen.
    expect(tChat("chat.status_failed")).not.toMatch(/keine Antwort|no answer/i);
    for (const id of ["failed", "failed_unreachable", "failed_refused", "failed_limit", "failed_context"] as const) expect(tChat(`chat.status_${id}`)).not.toContain("chat.");
  });
});

describe("Zusammenfassung im Chat", () => {
  /** Die Harnesses melden verschieden; alle vier Varianten müssen dieselbe Zeile geben. */
  for (const kind of ["acp.compaction_start", "claude.compaction_start", "codex.compaction_start", "pi.auto_compaction_start"]) {
    it(`kennt ${kind}`, () => {
      expect(statusOf([event(1, "user"), event(2, "notice", { kind })], "writing")).toBe("compacting");
    });
  }

  it("endet mit der Meldung des Endes", () => {
    expect(statusOf([event(1, "notice", { kind: "claude.compaction_start" }), event(2, "notice", { kind: "claude.compaction_end" })], "idle")).toBe("writing");
  });

  it("weiß seit wann sie läuft — und dass sie nicht mehr läuft", () => {
    const start = { ...event(2, "notice", { kind: "pi.compaction_start" }), ts: "2026-12-29T07:01:00.000Z" };
    expect(compactingSince([event(1, "user"), start])).toBe("2026-12-29T07:01:00.000Z");
    expect(compactingSince([start, event(3, "notice", { kind: "pi.compaction_end" })])).toBeNull();
  });

  it("glättet die Dauer: zehnerweise, ab anderthalb Minuten in Minuten", () => {
    const Null = Date.parse("2026-12-29T07:00:00.000Z");
    const seit = (sekunden: number) => dauerSeit("2026-12-29T07:00:00.000Z", Null + sekunden * 1000);
    expect(seit(42)).toEqual({ key: "chat.status_seconds", n: 40 });
    expect(seit(4)).toEqual({ key: "chat.status_seconds", n: 10 });
    expect(seit(89)).toEqual({ key: "chat.status_seconds", n: 90 });
    expect(seit(100)).toEqual({ key: "chat.status_minutes", n: 2 });
    expect(seit(1200)).toEqual({ key: "chat.status_minutes", n: 20 });
  });

  it("zeigt für Lesen, Suchen und Ausführen einen Satz, nie den Schlüssel", () => {
    for (const id of ["reading", "searching", "running"] as const) expect(tChat(`chat.status_${id}`)).not.toContain("chat.");
  });
});
