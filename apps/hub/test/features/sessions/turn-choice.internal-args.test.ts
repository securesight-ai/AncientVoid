/**
 * EPIC-P117 T117.4 / ADR-0155 §3 — `args.turnModel` und `args.oneTurn` sind intern: Sie setzt nur
 * der Hub auf dem Wieder-Öffnen-Weg. Von außen — Session-Start (`POST /api/sessions`, hubctl,
 * Agenten-Antrag) und steer — werden sie mit 422 „interner Aufruf“ abgelehnt, bevor etwas entsteht.
 */
import { describe, expect, it } from "vitest";
import { httpFixture, inputRow, turnChoiceFixture, waitFor, type Fixture } from "./turn-choice.support.ts";

const INTERNER_AUFRUF = /interner Aufruf/;

async function idle(s: Fixture): Promise<number> {
  await waitFor(() => s.manager.get(s.id)?.status === "idle");
  return s.adapter.deliveries();
}

describe("interne Argumente sind gesperrt (ADR-0155, EPIC-P117 T117.4)", () => {
  it("Session-Start: args.turnModel und args.oneTurn werden abgelehnt, bevor etwas entsteht", async () => {
    const s = await turnChoiceFixture();
    try {
      for (const args of [{ turnModel: "b" }, { oneTurn: true }, { turnModel: "b", oneTurn: true }]) {
        await expect(s.manager.create({ adapter: "dummy", project: s.dir, prompt: "Von außen", args })).rejects.toThrow(INTERNER_AUFRUF);
      }
      expect(s.adapter.starts).toHaveLength(1); // nur der Start der Fixture
      expect(s.manager.list()).toHaveLength(1);
    } finally {
      await s.close();
    }
  });

  it("steer: eine Eingabe mit internen args wird abgelehnt, bevor die Session-Kette läuft", async () => {
    const s = await turnChoiceFixture();
    try {
      const n0 = await idle(s);
      const inputs = [
        { kind: "configure", args: { oneTurn: true } },
        { kind: "prompt", text: "Mit eingeschmuggeltem Argument", model: "b", args: { turnModel: "c" } },
      ];
      for (const input of inputs) {
        expect(await s.manager.steer(s.id, input as never, "phone", { inputId: "in-1" })).toEqual({ ok: false, detail: expect.stringMatching(INTERNER_AUFRUF) });
      }
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect(s.adapter.stopCount()).toBe(0);
      expect(inputRow(s.db, s.id, "in-1")).toBeUndefined();
    } finally {
      await s.close();
    }
  });

  it("HTTP: Start (Mensch und Agent) und steer enden mit 422 „interner Aufruf“ — andere args bleiben wie bisher", async () => {
    const f = await httpFixture({ approvals: true });
    try {
      for (const args of [{ turnModel: "b" }, { oneTurn: true }]) {
        const res = await f.call("POST", "/api/sessions", { adapter: "dummy", project: "/tmp", args });
        expect(res.statusCode).toBe(422);
        expect(res.json()).toMatchObject({ error: expect.stringMatching(INTERNER_AUFRUF) });
      }
      // Ein Agent beantragt nichts, was ohnehin abgelehnt wird — die Freigabe-Warteschlange bleibt leer.
      const requested = await f.call("POST", "/api/sessions", { adapter: "dummy", project: "/tmp", args: { turnModel: "b" } }, f.agentToken());
      expect(requested.statusCode).toBe(422);
      expect(requested.json()).toMatchObject({ error: expect.stringMatching(INTERNER_AUFRUF) });
      expect(((await f.call("GET", "/api/approvals?status=pending")).json() as unknown[]).length).toBe(0);
      expect(f.adapter.starts).toHaveLength(0);

      const id = await f.idleSession();
      const steer = await f.call("POST", `/api/sessions/${id}/steer`, { kind: "configure", args: { oneTurn: true } });
      expect(steer.statusCode).toBe(422);
      expect(steer.json()).toMatchObject({ ok: false, detail: expect.stringMatching(INTERNER_AUFRUF) });
      // Andere args waren nie Teil von steer: sie bleiben stimmlos weg, der Prompt geht den normalen Weg — hier in die Schritt-Freigabe.
      const other = await f.call("POST", `/api/sessions/${id}/steer`, { kind: "prompt", text: "weiter", args: { beliebig: 1 } });
      expect(other.statusCode).toBe(422);
      expect((other.json() as { detail: string }).detail).toMatch(/^pending approval /);
    } finally {
      await f.close();
    }
  });
});
