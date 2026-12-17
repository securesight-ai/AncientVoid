/**
 * EPIC-P117 T117.4 / ADR-0155 §2 — die übrigen Ablehnungen der Einmalwahl vor dem Queue-Zweig:
 * belegter Modell-Endpunkt, laufender Stopp, unlesbarer Katalog, Kommandos. Jeder Fall zählt
 * Zustellungen (0) und prüft, dass nichts vorgemerkt oder belegt wird.
 */
import { describe, expect, it } from "vitest";
import { belegtePforte, eventsOf, inputRow, turnChoiceFixture, waitFor, type Fixture } from "./turn-choice.support.ts";

const TURN_MODEL = "session.turn_model";
const EINMAL = (text: string, model = "b") => ({ kind: "prompt" as const, text, model });

async function idle(s: Fixture): Promise<number> {
  await waitFor(() => s.manager.get(s.id)?.status === "idle");
  return s.adapter.deliveries();
}

describe("Einmalwahl: Ablehnung statt Einreihen (ADR-0155 §2, EPIC-P117 T117.4)", () => {
  it("3d · belegter Modell-Endpunkt → abgelehnt, 0 Zustellungen, nicht vorgemerkt — ein normaler Prompt wird wie bisher vorgemerkt", async () => {
    const s = await turnChoiceFixture({ config: { model: "strata/qwen-test" }, pforte: belegtePforte() });
    try {
      const n0 = await idle(s);
      const ack = await s.manager.steer(s.id, EINMAL("An b"), "phone", { inputId: "in-1" });
      expect(ack.ok).toBe(false);
      expect(ack.detail).toMatch(/Modell-Endpunkt ist gerade belegt/);
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect(s.manager.queued(s.id)).toHaveLength(0);
      expect(inputRow(s.db, s.id, "in-1")).toBeUndefined();

      expect(await s.manager.steer(s.id, { kind: "prompt", text: "ganz normal" }, "phone", { inputId: "in-2" })).toEqual({ ok: true, detail: "queued" });
      expect(s.manager.queued(s.id)).toHaveLength(1);
      expect(await eventsOf(s.manager, s.id, "inference.slot_wait")).toHaveLength(1);
      expect(s.adapter.deliveries() - n0).toBe(0);
    } finally {
      await s.close();
    }
  });

  it("3e · Session wird gerade beendet → abgelehnt, 0 Zustellungen — kein zweiter Prozess neben dem laufenden Stopp", async () => {
    const s = await turnChoiceFixture();
    try {
      const n0 = await idle(s);
      s.adapter.holdStop();
      const stopping = s.manager.stop(s.id);
      await waitFor(() => s.manager.get(s.id)?.status === "stopping");
      const ack = await s.manager.steer(s.id, EINMAL("Während des Stopps"), "phone", { inputId: "in-1" });
      expect(ack.ok).toBe(false);
      expect(ack.detail).toMatch(/wird gerade beendet/);
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect(inputRow(s.db, s.id, "in-1")).toBeUndefined();
      expect(await eventsOf(s.manager, s.id, TURN_MODEL)).toHaveLength(0);

      s.adapter.releaseStop();
      await stopping;
      expect(s.manager.get(s.id)?.status).toBe("stopped");
    } finally {
      await s.close();
    }
  });

  it("5b·2 · Katalog nicht lesbar → abgelehnt (unbekannt ist nicht angeboten), 0 Zustellungen", async () => {
    const s = await turnChoiceFixture({ catalog: "unlesbar" });
    try {
      const n0 = await idle(s);
      const ack = await s.manager.steer(s.id, EINMAL("Trotzdem"), "phone", { inputId: "in-1" });
      expect(ack.ok).toBe(false);
      expect(ack.detail).toMatch(/nicht abrufbar/);
      expect(s.adapter.deliveries() - n0).toBe(0);
    } finally {
      await s.close();
    }
  });

  it("5e · /compact mit Modell → abgelehnt (kein Neustart für ein Kommando), 0 Zustellungen", async () => {
    const s = await turnChoiceFixture();
    try {
      const n0 = await idle(s);
      const ack = await s.manager.steer(s.id, EINMAL("/compact"), "phone", { inputId: "in-1" });
      expect(ack.ok).toBe(false);
      expect(ack.detail).toMatch(/compact läuft ohne Modellwahl/);
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect(s.adapter.stopCount()).toBe(0);
    } finally {
      await s.close();
    }
  });
});
