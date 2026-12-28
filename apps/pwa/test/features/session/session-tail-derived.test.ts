import { describe, expect, it, vi } from "vitest";
import type { NormalizedEvent } from "../../../src/shared/session/ws.ts";
import { fake } from "./hook-frame.ts";

// Muster der Hook-Tests dieser Mappe: der Hook und das Modul unter Test laden erst nach der Attrappe von `preact/hooks`.
vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook } = await import("../../support/hook-runtime.ts");
const { useSessionTailDerived } = await import("../../../src/features/session/presentation/session-tail-derived.ts");

/**
 * BUG-0486 (ADR-0155 §5, K10): die Führung einer Session, die ohne Verbindung geöffnet wird. Die Live-Ereignisse
 * (`events`) sind dann leer; gezeigt wird der gespeicherte Verlauf des Geräts (`shownEvents`) — die Ableitung der
 * Ansicht muss Führung und Zeit des Stands aus genau diesem Verlauf lesen, wie die T117.21-Fälle aus den Live-Ereignissen.
 */
const system = (seq: number, kind: string, payload: Record<string, unknown> = {}): NormalizedEvent =>
  fake<NormalizedEvent>({ seq, ts: `2026-12-23T12:59:${String(seq).padStart(2, "0")}.000Z`, type: "system", payload: { kind, ...payload } });

/** Der gespeicherte Verlauf der Quelle: sie hat die Führung abgegeben, die Führungs-Ereignisse stehen am Ende. */
const QUELLE: NormalizedEvent[] = [
  system(1, "session.created", { adapter: "dummy" }),
  fake<NormalizedEvent>({ seq: 2, ts: "2026-12-23T12:59:02.000Z", type: "user", payload: { kind: "session.prompt", text: "Wanderstab Führung" } }),
  system(22, "session.lead_moving", { requestId: "r1", target: { kind: "new", adapter: "dummy", model: null } }),
  system(23, "session.stopped"),
  system(24, "session.lead_moved", { requestId: "r1", to: "b" }),
];
/** Der gespeicherte Verlauf des Ziels: mit Führung geboren, die Führung ist angekommen. */
const ZIEL: NormalizedEvent[] = [
  system(1, "session.created", { adapter: "dummy", lead: { requestId: "r1" } }),
  system(2, "session.lead_arrived", { requestId: "r1", from: "a" }),
];

/** Die Ableitung einer Session ohne Live-Ereignisse: `shownEvents` ist der gespeicherte Verlauf. */
function abgeleitet(shownEvents: NormalizedEvent[], handoverFrom: string | null) {
  return renderHook(
    () =>
      useSessionTailDerived(
        fake({
          events: [],
          shownEvents,
          status: "stopped",
          record: { handoverFrom },
          tokenTotals: { input: 0, output: 0, total: 0 },
          contextWindow: null,
          quotaUsage: null,
          estimate: null,
          now: 0,
          observerOnly: false,
          session: { adapter: "dummy", project: "alpha" },
          hostNames: new Map(),
          diff: null,
        }),
      ),
    {},
  ).result;
}

describe("Führung ohne Verbindung geöffnet (BUG-0486, ADR-0155 §5)", () => {
  it("die abgegebene Quelle zeigt „abgegeben“ mit dem Ziel, und der Stand trägt die Hub-Zeit ihres letzten Ereignisses", () => {
    const { lead, standVon } = abgeleitet(QUELLE, null);
    expect(lead).toMatchObject({ state: "moved", movedTo: "b", chain: true });
    expect(standVon).toBe("2026-12-23T12:59:24.000Z");
  });

  it("das Ziel zeigt „führt“ und bleibt mit der Quelle verknüpft", () => {
    const { lead } = abgeleitet(ZIEL, "a");
    expect(lead).toMatchObject({ state: "leading", chain: true, linked: true });
  });

  it("ohne gespeicherten Verlauf gibt es weder Führung noch Stand — nichts wird geraten", () => {
    expect(abgeleitet([], null)).toMatchObject({ lead: { state: "leading", chain: false }, standVon: null });
  });
});
