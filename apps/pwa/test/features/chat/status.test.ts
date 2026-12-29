import { describe, expect, it } from "vitest";
import { isBusy, statusOf } from "../../../src/features/chat/domain/status.ts";
import type { ChatEvent } from "../../../src/features/chat/domain/transcript.ts";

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
