import { describe, expect, it } from "vitest";
import { exitState, isSafeOrigin, journalState, seriesName } from "../../../src/features/runs/domain/evaluation-launch.ts";

/** EPIC-P112 T112.142: die reinen Entscheidungen des Eval-Launchers, unabhängig von zod und I/O. */
describe("evaluation-launch rules (T112.142)", () => {
  it("ordnet jeden Exit-Code des Runners einem Zustand zu", () => {
    expect([0, 2, 1, null].map(exitState)).toEqual(["finished", "partial", "failed", "failed"]);
  });

  it("ein als running journalisierter Lauf, der nicht mehr aktiv ist, gilt als unterbrochen", () => {
    expect(journalState("running", "eval-1-aaaaaaaa", "eval-1-aaaaaaaa")).toBe("running");
    expect(journalState("running", "eval-1-aaaaaaaa", "eval-2-bbbbbbbb")).toBe("interrupted");
    expect(journalState("running", "eval-1-aaaaaaaa", null)).toBe("interrupted");
    expect(journalState("queued", "next", "active", "next")).toBe("queued");
    expect(journalState("queued", "next", null)).toBe("interrupted");
    expect(journalState("failed", "eval-1-aaaaaaaa", null)).toBe("failed");
  });

  it("die Serie trägt Millisekunden und acht Zeichen der Zufalls-ID — so heißt auch ihr Journal", () => {
    expect(seriesName(17, "0123456789abcdef")).toBe("eval-17-01234567");
  });

  it("nur Loopback-http ohne Pfad, Zugangsdaten, Query oder Fragment ist ein sicherer Ursprung", () => {
    expect(["http://127.0.0.1:8080/", "http://localhost/", "http://[::1]/"].filter(isSafeOrigin)).toHaveLength(3);
    expect(["https://127.0.0.1/", "http://example.com/", "http://127.0.0.1/api", "http://u:p@127.0.0.1/", "http://127.0.0.1/?x=1", "http://127.0.0.1/#f"].some(isSafeOrigin)).toBe(false);
  });
});
