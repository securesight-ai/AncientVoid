import { describe, expect, it, vi } from "vitest";
import { WORK_STATE_NOT_MEASURED, type SessionRecord, type WorkState } from "@ancientvoid/contracts";
import { SessionSampler, failedWorkState } from "../../../src/features/sessions/application/session-samples.ts";

/** EPIC-P123 T123.2 / ADR-0160 (AC-P123-11): Arbeitsstand je Session — im Hintergrund gemessen, ohne Wartezeit gelesen. */
const rec = (id: string, extra: Partial<SessionRecord> = {}) => ({ id, project: `/srv/${id}`, status: "idle", archived: false, ...extra }) as unknown as SessionRecord;
const measured = (changedFiles: number): WorkState => ({ outcome: "measured", reason: null, changedFiles, changedTruncated: false, ahead: 0, behind: 0, base: "main", staleError: null, measuredAt: "2026-12-24T12:00:00.000Z" });

/** Ein Leser, der erst auf Zuruf fertig wird: jede Messung zählt als gleichzeitig, bis der Test sie löst. */
function slowReader() {
  const open = new Map<string, { resolve: () => void; reject: (err: unknown) => void }>();
  const started: string[] = [];
  let inFlight = 0;
  let peak = 0;
  return {
    started,
    peak: () => peak,
    measure: (session: { id: string }) => {
      // Executor-Form: lib ist ES2023, Promise.withResolvers noch nicht typisiert.
      const promise = new Promise<WorkState>((resolve, reject) => {
        started.push(session.id);
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        open.set(session.id, {
          resolve: () => { open.delete(session.id); inFlight -= 1; resolve(measured(session.id.length)); },
          reject: (err) => { open.delete(session.id); inFlight -= 1; reject(err); },
        });
      });
      return promise;
    },
    finish: (...ids: string[]) => { for (const id of ids) open.get(id)?.resolve(); },
    fail: (id: string, err: unknown) => open.get(id)?.reject(err),
  };
}

function harness(sessions: SessionRecord[], opts: { workdirs?: Record<string, string | undefined>; intervalMs?: number; wallClock?: boolean } = {}) {
  const reader = slowReader();
  let clock = Date.parse("2026-12-24T12:00:00.000Z");
  const states = new SessionSampler({
    initial: WORK_STATE_NOT_MEASURED,
    failed: failedWorkState,
    ...(opts.intervalMs === undefined ? {} : { intervalMs: opts.intervalMs }),
    now: opts.wallClock ? () => new Date() : () => new Date(clock),
    sessions: () => sessions,
    workdirOf: (id) => (opts.workdirs ?? Object.fromEntries(sessions.map((session) => [session.id, `/srv/${session.id}`])))[id],
    measure: reader.measure,
  });
  return { reader, states, advance: (ms: number) => { clock += ms; } };
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("SessionSampler — Arbeitsstand (EPIC-P123 T123.2)", () => {
  it("20 Sessions, ein langsamer Leser: refresh kehrt sofort zurück, höchstens zwei messen gleichzeitig, alle werden gemessen", async () => {
    const sessions = Array.from({ length: 20 }, (_, i) => rec(`s${String(i).padStart(2, "0")}`));
    const { reader, states } = harness(sessions);
    states.refresh();
    expect(reader.started).toEqual(["s00", "s01"]);
    while (reader.started.length < sessions.length) {
      reader.finish(...reader.started.slice(-2));
      await flush();
    }
    reader.finish("s18", "s19");
    await flush();
    expect(reader.peak()).toBe(2);
    expect(sessions.filter((session) => states.get(session.id).outcome === "measured")).toHaveLength(20);
  });

  it("je Session höchstens alle 30 Sekunden eine Messung", async () => {
    const { reader, states, advance } = harness([rec("s0")]);
    states.refresh();
    reader.finish("s0");
    await flush();
    expect(states.get("s0")).toMatchObject({ outcome: "measured", changedFiles: 2 });
    states.refresh();
    advance(29_999);
    states.refresh();
    expect(reader.started).toEqual(["s0"]);
    advance(1);
    states.refresh();
    expect(reader.started).toEqual(["s0", "s0"]);
  });

  it("eine laufende Messung wird nicht ein zweites Mal gestartet", () => {
    const { reader, states } = harness([rec("s0")]);
    states.refresh();
    states.refresh();
    expect(reader.started).toEqual(["s0"]);
  });

  it("Fehler sichtbar: der letzte gute Wert bleibt und trägt die Klasse des Fehlers", async () => {
    const { reader, states, advance } = harness([rec("s0")]);
    states.refresh();
    reader.finish("s0");
    await flush();
    advance(30_000);
    states.refresh();
    reader.fail("s0", new Error("git verweigert"));
    await flush();
    expect(states.get("s0")).toEqual({ ...measured(2), staleError: "failed" });
    advance(30_000);
    states.refresh();
    reader.fail("s0", Object.assign(new Error("Zeitlimit"), { killed: true }));
    await flush();
    expect(states.get("s0")).toEqual({ ...measured(2), staleError: "timeout" });
    advance(30_000);
    states.refresh();
    reader.finish("s0");
    await flush();
    expect(states.get("s0")).toEqual(measured(2));
  });

  it("ohne früheren Wert heißt eine misslungene Messung „unbekannt“, nie 0", async () => {
    const { reader, states } = harness([rec("s0")]);
    states.refresh();
    reader.fail("s0", new Error("git verweigert"));
    await flush();
    expect(states.get("s0")).toEqual({ ...WORK_STATE_NOT_MEASURED, reason: "measure-failed" });
  });

  it("archivierte Sessions werden nicht gemessen; eine ohne Arbeitsordner bleibt „noch nicht gemessen“", async () => {
    const { reader, states } = harness([rec("alt", { archived: true }), rec("ohne")], { workdirs: { ohne: undefined } });
    states.refresh();
    await flush();
    expect(reader.started).toEqual([]);
    expect(states.get("alt")).toEqual(WORK_STATE_NOT_MEASURED);
    expect(states.get("ohne")).toEqual(WORK_STATE_NOT_MEASURED);
    expect(states.get("nie-gesehen")).toEqual(WORK_STATE_NOT_MEASURED);
  });

  it("der Takt misst nach, auch wenn niemand liest; stop beendet ihn", async () => {
    const { reader, states } = harness([rec("s0")], { intervalMs: 15, wallClock: true });
    states.start();
    reader.finish(...reader.started);
    await vi.waitFor(() => expect(reader.started.length).toBeGreaterThanOrEqual(2));
    states.stop();
    reader.finish(...reader.started);
    await flush();
    const after = reader.started.length;
    for (let i = 0; i < 5; i++) await flush();
    expect(reader.started).toHaveLength(after);
  });

    const sessions = [rec("s0"), rec("s1")];
  it("eine gelöschte Session wird vergessen", async () => {
    const { reader, states } = harness(sessions);
    states.refresh();
    reader.finish("s0", "s1");
    await flush();
    sessions.splice(1, 1);
    states.refresh();
    reader.finish("s0");
    await flush();
    expect(states.get("s1")).toEqual(WORK_STATE_NOT_MEASURED);
  });

  it("nach stop startet eine fertig gewordene Messung keine weitere und speichert nichts mehr", async () => {
    const { reader, states } = harness([rec("s0"), rec("s1"), rec("s2")]);
    states.refresh();
    states.stop();
    reader.finish("s0", "s1");
    await flush();
    expect(reader.started).toEqual(["s0", "s1"]);
    expect(states.get("s0")).toEqual(WORK_STATE_NOT_MEASURED);
    states.refresh();
    await flush();
    expect(reader.started).toHaveLength(2);
  });

  it("ein Fehler beim Lesen der Sessions wird zum Stand der Session, nicht zur unbehandelten Ablehnung", async () => {
    let reads = 0;
    const reader = slowReader();
    const states = new SessionSampler({
      initial: WORK_STATE_NOT_MEASURED,
      failed: failedWorkState,
      sessions: () => {
        // Die Liste kam noch durch; beim Messen ist die Datenbank schon zu.
        if ((reads += 1) > 1) throw new Error("database is not open");
        return [rec("s0")];
      },
      workdirOf: () => "/srv/s0",
      measure: reader.measure,
    });
    states.refresh();
    await flush();
    expect(states.get("s0")).toEqual({ ...WORK_STATE_NOT_MEASURED, reason: "measure-failed" });
    expect(reader.started).toEqual([]);
  });
});
