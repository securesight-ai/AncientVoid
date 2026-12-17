import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "@ancientvoid/contracts";
import { onceSessionOf } from "../../../src/features/sessions/application/once-session.ts";
import { SessionOpen, type SessionOpenDeps } from "../../../src/features/sessions/application/session-open.ts";
import type { LiveSession } from "../../../src/features/sessions/domain/session-state.ts";
import { TECHNICAL_TARGET_DETAILS } from "../../../src/features/sessions/domain/technical-target.ts";

/**
 * Der Wächter der Einmal-Session an seinem letzten Ort (EPIC-P117 T117.10, ADR-0155 §3): jede
 * Zustellung mündet in `continueStopped` oder einen Adapter-Aufruf — hier wird geprüft, dass der
 * Wächter dort auch ohne prüfenden Aufrufer hält, und dass das Lesen aus dem Journal einmal je
 * Session genügt und im Fehlerfall sperrt.
 */
const A = "9f0c3d2e-6b1a-4c7e-8f0d-1a2b3c4d5e6f";

let seq = 0;
const ereignis = (payload: Record<string, unknown>): NormalizedEvent => ({
  seq: ++seq,
  ts: "2026-12-17T10:00:00.000Z",
  sessionId: "s",
  type: "system",
  summary: "",
  payload,
  blobRef: null,
});
const erstellt = (payload: Record<string, unknown> = {}) => ereignis({ kind: "session.created", adapter: "claude", ...payload });

function session(id = "s"): LiveSession {
  return {
    record: { id } as LiveSession["record"],
    adapter: {} as LiveSession["adapter"],
    handle: null,
    activities: new Map(),
    abort: new AbortController(),
    subscribers: new Set(),
    workdir: "/leer",
    worktreeIsolated: false,
    budgetWarned: false,
  };
}

describe("Wächter der Einmal-Session — letzter Ort und Lesen aus dem Journal (EPIC-P117 T117.10)", () => {
  it("continueStopped öffnet eine Einmal-Session nie wieder — auch wenn der Aufrufer nicht geprüft hat", async () => {
    const einmal = [erstellt({ technical: "second_opinion", requestId: A })];
    const gewoehnlich = [erstellt()];
    for (const [strom, erwartet] of [
      [einmal, { ok: false, detail: TECHNICAL_TARGET_DETAILS.einmalSession }],
      [gewoehnlich, { ok: false, detail: "gestoppt vom Test" }],
    ] as const) {
      // Was nach dem Wächter käme: für die Einmal-Session darf es nie gebraucht werden.
      let schritteDanach = 0;
      const open = new SessionOpen({
        store: { replay: async () => strom as NormalizedEvent[] },
        collaborators: { workspace: { foldWorkspaceState: () => null } },
        workspaceBlocked: () => {
          schritteDanach++;
          return "gestoppt vom Test";
        },
        // T117.14: der Führungswächter ist seit dem Merge mit T117.14 Pflicht-Hafen vor jedem Start — hier durchlässig, der Einmal-Wächter ist das Thema.
        lead: { guard: async () => null, refusal: () => null },
      } as unknown as SessionOpenDeps);
      const live = session();
      expect(await open.continueStopped(live, { kind: "prompt", text: "noch einmal" })).toEqual(erwartet);
      expect(live.technical).toBe(strom === einmal);
      expect(schritteDanach).toBe(strom === einmal ? 0 : 1);
    }
  });

  it("onceSessionOf liest das Journal einmal je Session und merkt sich auch das Nein", async () => {
    const lesungen: string[] = [];
    const once = onceSessionOf(async (id) => {
      lesungen.push(id);
      return id === "einmal" ? [erstellt({ technical: "second_opinion", requestId: A })] : [erstellt()];
    });
    const einmal = session("einmal");
    const gewoehnlich = session("gewoehnlich");
    expect([await once(einmal), await once(einmal), einmal.technical]).toEqual([true, true, true]);
    expect([await once(gewoehnlich), await once(gewoehnlich), gewoehnlich.technical]).toEqual([false, false, false]);
    expect(lesungen).toEqual(["einmal", "gewoehnlich"]);
  });

  it("ein Journal, das sich nicht lesen lässt, gilt als technische Session — zugestellt wird dann nichts", async () => {
    const once = onceSessionOf(async () => {
      throw new Error("Disk nicht lesbar");
    });
    const live = session();
    expect(await once(live)).toBe(true);
    expect(live.technical).toBe(true);
  });
});
