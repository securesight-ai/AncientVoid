import { describe, expect, it } from "vitest";
import { chatHeadState } from "../../../src/features/chat/domain/head.ts";
import { contextTight, headState, liveActivity } from "../../../src/features/session/domain/head-state.ts";

const now = Date.parse("2026-12-29T12:00:00Z");
const before = (minutes: number): string => new Date(now - minutes * 60_000).toISOString();

describe("Kopf: ein Zeichen für den Zustand", () => {
  it("ordnet jeden Status des Hubs einem Zeichen zu; Unbekanntes ist ein Fehler, nie „fertig“", () => {
    const of = (status: string) => headState({ status, since: before(1), open: 0, now });
    expect(["starting", "working", "stopping"].map(of)).toEqual(["working", "working", "working"]);
    expect(["waiting_approval", "parked", "stopped"].map(of)).toEqual(["asks", "paused", "quiet"]);
    expect(["error", "interrupted", "kaputt"].map(of)).toEqual(["error", "error", "error"]);
  });

  it("das Häkchen steht nur, wenn nichts offen ist, und wird nach zehn Minuten still", () => {
    const idle = (minutes: number, open: number) => headState({ status: "idle", since: before(minutes), open, now });
    expect([idle(1, 0), idle(11, 0), idle(1, 2)]).toEqual(["done", "quiet", "quiet"]);
    expect(headState({ status: "idle", since: null, open: 0, now })).toBe("quiet");
  });

  it("Kontext meldet sich erst ab 70 %", () => {
    expect([contextTight(690, 1000), contextTight(700, 1000), contextTight(null, 1000), contextTight(5, null)]).toEqual([null, 70, null, null]);
  });

  it("der Satz nennt die letzte Regung ohne Vorsilbe, nie die eigene Frage", () => {
    expect(liveActivity({ text: "Werkzeug: Tests laufen", type: "tool_use" })).toBe("Tests laufen");
    expect(liveActivity({ text: "Du: Mach das", type: "user" })).toBeNull();
    expect(liveActivity(null)).toBeNull();
  });

  it("der einfache Chat folgt denselben Regeln", () => {
    expect(chatHeadState("approval", null, 0, now)).toBe("asks");
    expect(chatHeadState("searching", null, 0, now)).toBe("working");
    expect(chatHeadState("interrupted", null, 0, now)).toBe("paused");
    expect(chatHeadState("done", before(2), 0, now)).toBe("done");
    expect(chatHeadState("done", before(2), 3, now)).toBe("quiet");
  });
});
