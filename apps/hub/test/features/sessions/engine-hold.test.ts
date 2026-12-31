import { describe, expect, it } from "vitest";
import type { EngineHold } from "../../../src/features/sessions/application/engine-hold.ts";
import { kinds, prompts, setup, waitFor } from "./session-queue.support.ts";

/** ADR-0199: Solange das Modell startet, geht keine Frage an den Agenten — und keine verloren. */
function engine(on = true) {
  let starting = on;
  let waiting: (() => void)[] = [];
  const hold: EngineHold = {
    starting: async () => starting,
    settled: () => (starting ? new Promise((resolve) => { waiting.push(resolve); }) : Promise.resolve()),
  };
  return { hold, begin: () => { starting = true; }, ready: () => { starting = false; const go = waiting; waiting = []; for (const fn of go) fn(); } };
}
const pause = () => new Promise((r) => setTimeout(r, 60));
const open = async (e: ReturnType<typeof engine>, midTurn = false) => {
  const f = await setup(undefined, undefined, false, undefined, midTurn, e.hold);
  return { ...f, ask: (id: string, text: string, queue?: boolean) => f.sessions.steer(id, { kind: "prompt", text }, "handy", queue === undefined ? undefined : { queue }) };
};

describe("Fragen warten auf das startende Modell (ADR-0199)", () => {
  it("eine neue Unterhaltung steht sofort da; ihr Agent beginnt mit genau dieser Frage, sobald das Modell antwortet", async () => {
    const e = engine();
    const f = await open(e);
    try {
      const s = await f.sessions.create({ adapter: "turny", project: f.dir, prompt: "Wie wird das Wetter?" });
      expect(s.status).toBe("starting");
      await pause();
      expect(f.started).toEqual([]);
      const wait = (await f.sessions.tail(s.id, 0)).find((x) => x.payload.kind === "inference.slot_wait");
      expect(wait?.payload.grund).toBe("modell_startet");
      // Eine zweite Frage reiht sich ein, statt einen zweiten Agenten zu starten.
      expect(await f.ask(s.id, "Und morgen?")).toMatchObject({ ok: true, detail: "queued" });
      e.ready();
      await waitFor(() => f.sessions.get(s.id)?.status === "working");
      expect(f.started).toEqual(["Wie wird das Wetter?"]);
      expect(prompts(f.steered)).toEqual([]);
      f.endTurn(s.id);
      await waitFor(() => prompts(f.steered).length === 1);
      expect(prompts(f.steered)).toEqual(["Und morgen?"]);
    } finally { await f.done(); }
  });

  it("in einer ruhenden Unterhaltung wartet die Frage in der Schlange und geht einmal los — auch als „sofort senden“", async () => {
    for (const queue of [undefined, false]) {
      const e = engine(false);
      const f = await open(e, true);
      try {
        const s = await f.sessions.create({ adapter: "turny", project: f.dir, prompt: "eins" });
        f.endTurn(s.id);
        await waitFor(() => f.sessions.get(s.id)?.status === "idle");
        e.begin();
        expect(await f.ask(s.id, "zwei", queue)).toMatchObject({ ok: true, detail: "queued" });
        await pause();
        expect(prompts(f.steered)).toEqual([]);
        const item = f.sessions.queued(s.id)[0]!;
        expect(await f.sessions.sendQueuedNow(s.id, item.id, "handy")).toMatchObject({ ok: false, detail: expect.stringContaining("startet gerade") });
        e.ready();
        await waitFor(() => prompts(f.steered).length === 1);
        await pause();
        expect(prompts(f.steered)).toEqual(["zwei"]);
        expect(f.sessions.queued(s.id)).toEqual([]);
      } finally { await f.done(); }
    }
  });

  it("eine beendete Unterhaltung öffnet sich danach von selbst; nur die erste Frage geht los, die zweite wartet auf das Zugende", async () => {
    const e = engine(false);
    const f = await open(e);
    try {
      const s = await f.sessions.create({ adapter: "turny", project: f.dir, prompt: "eins" });
      await f.sessions.stop(s.id);
      expect(f.sessions.get(s.id)?.status).toBe("stopped");
      e.begin();
      await f.ask(s.id, "zwei");
      await f.ask(s.id, "drei");
      await pause();
      expect(f.started).toEqual(["eins"]);
      expect(f.sessions.queued(s.id).map((q) => q.text)).toEqual(["zwei", "drei"]);
      e.ready();
      await waitFor(() => f.started.length === 2);
      await pause();
      expect(f.started[1]).toContain("zwei");
      expect(f.started).toHaveLength(2);
      expect(f.sessions.queued(s.id).map((q) => q.text)).toEqual(["drei"]);
      f.endTurn(s.id);
      await waitFor(() => f.sessions.queued(s.id).length === 0);
    } finally { await f.done(); }
  });

  it("ein Stopp nimmt die wartende Frage zurück: Nichts startet später ungefragt", async () => {
    const e = engine();
    const f = await open(e);
    try {
      const neu = await f.sessions.create({ adapter: "turny", project: f.dir, prompt: "neu" });
      await f.sessions.stop(neu.id);
      await f.ask(neu.id, "doch noch");
      expect(f.sessions.queued(neu.id)).toHaveLength(1);
      await f.sessions.stop(neu.id);
      expect(f.sessions.queued(neu.id)).toEqual([]);
      expect(await kinds(f.sessions, neu.id)).toContain("session.unqueued");
      e.ready();
      await pause();
      expect(f.started).toEqual([]);
      expect(f.sessions.get(neu.id)?.status).toBe("stopped");
    } finally { await f.done(); }
  });

  it("wer gerade arbeitet, bekommt die Schlange erst, wenn auch das Modell steht", async () => {
    const e = engine(false);
    const f = await open(e);
    try {
      const s = await f.sessions.create({ adapter: "turny", project: f.dir, prompt: "eins" });
      e.begin();
      await f.ask(s.id, "zwei");
      f.endTurn(s.id);
      await pause();
      expect(prompts(f.steered)).toEqual([]);
      e.ready();
      await waitFor(() => prompts(f.steered).length === 1);
    } finally { await f.done(); }
  });
});
