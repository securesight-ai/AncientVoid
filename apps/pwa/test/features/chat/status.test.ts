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
