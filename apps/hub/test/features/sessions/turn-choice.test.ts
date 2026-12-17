/**
 * EPIC-P117 T117.4 / ADR-0155 §2 — Einmalwahl durch den Hub (AC-P117-1, AC-P117-2, AC-P117-4, PM117-1/2).
 *
 * Jeder Fall zählt Zustellungen: ein Prompt, der den Adapter erreicht. Die Wahl läuft durch den
 * bestehenden Prompt-Pfad (`steer` mit `model`), wird vor dem Queue-Zweig geprüft und atomar
 * zugestellt: Absicht dauerhaft → Stopp → Wieder-Öffnen mit `args.turnModel`/`oneTurn` → Ack.
 */
import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { eventsOf, inputRow, turnChoiceFixture, waitFor, type Fixture } from "./turn-choice.support.ts";

const CONFLICT = "input conflict — dieselbe Anfrage-ID mit anderem Inhalt";
const IN_FLIGHT = "input in flight — outcome of the earlier attempt is unknown";
const DUPLICATE = { ok: true, detail: "duplicate input ignored" };
const TURN_MODEL = "session.turn_model";
/** Ein Prompt mit Modell für genau diesen Zug. */
const EINMAL = (text: string, model = "b") => ({ kind: "prompt" as const, text, model });

async function idle(s: Fixture): Promise<number> {
  await waitFor(() => s.manager.get(s.id)?.status === "idle");
  return s.adapter.deliveries();
}

/** Die Stelle einer Ereignisart im Journal — die Absicht muss vor jeder Wirkung stehen. */
async function position(s: Fixture, kind: string): Promise<number> {
  const kinds = (await s.manager.tail(s.id, 0)).map((e) => String(e.payload.kind ?? e.type));
  return kinds.indexOf(kind);
}

describe("Einmalwahl durch den Hub (ADR-0155 §2, EPIC-P117 T117.4)", () => {
  it("1 · Doppelklick: dieselbe Anfrage zweimal → genau 1 Zustellung, die zweite Antwort ist der bekannte Stand", async () => {
    const s = await turnChoiceFixture();
    try {
      const n0 = await idle(s);
      const acks = await Promise.all([
        s.manager.steer(s.id, EINMAL("Genau diese Frage"), "phone", { inputId: "in-1" }),
        s.manager.steer(s.id, EINMAL("Genau diese Frage"), "phone", { inputId: "in-1" }),
      ]);
      expect(acks[1]).toEqual(DUPLICATE);
      expect(acks[0]?.ok).toBe(true);
      expect(await s.manager.steer(s.id, EINMAL("Genau diese Frage"), "phone", { inputId: "in-1" })).toEqual(DUPLICATE);
      expect(s.adapter.deliveries() - n0).toBe(1);

      // Der Weg ist der Neustart: Stopp über den Hub, dann ein Einmal-Prozess — nie ein Prompt an den lebenden Prozess.
      expect(s.adapter.steers).toHaveLength(0);
      expect(s.adapter.stopCount()).toBe(1);
      expect(s.adapter.starts.at(-1)).toMatchObject({
        prompt: expect.stringContaining("Genau diese Frage"),
        args: { resumeSessionId: s.id, turnModel: "b", oneTurn: true },
      });
      expect(s.adapter.starts.at(-1)).not.toHaveProperty("model"); // record.model bleibt die dauerhafte Wahl
      expect(s.manager.get(s.id)?.model).toBeNull();
      expect(inputRow(s.db, s.id, "in-1")).toMatchObject({ state: "accepted", content_hash: expect.stringMatching(/^[a-f0-9]{64}$/) });
      expect(await eventsOf(s.manager, s.id, TURN_MODEL)).toEqual([{ kind: TURN_MODEL, inputId: "in-1", model: "b" }]);
      expect(await eventsOf(s.manager, s.id, "session.steer")).toEqual([{ kind: "session.steer", steerKind: "prompt", ok: true, actor: "phone", model: "b" }]);
      const intent = await position(s, TURN_MODEL);
      const continued = await position(s, "session.continued");
      expect(intent).toBeGreaterThanOrEqual(0);
      expect(intent).toBeLessThan(await position(s, "session.stopped"));
      expect(intent).toBeLessThan(continued);
      expect(continued).toBeLessThan(await position(s, "session.steer"));
    } finally {
      await s.close();
    }
  });

  it("2 · Anderer Inhalt unter gleicher ID → input conflict, keine weitere Zustellung", async () => {
    const s = await turnChoiceFixture();
    try {
      const n0 = await idle(s);
      expect((await s.manager.steer(s.id, EINMAL("Frage"), "phone", { inputId: "in-1" })).ok).toBe(true);
      const hash = inputRow(s.db, s.id, "in-1")?.content_hash;
      const otherText = await s.manager.steer(s.id, EINMAL("Anderer Text"), "phone", { inputId: "in-1" });
      const otherModel = await s.manager.steer(s.id, EINMAL("Frage", "c"), "phone", { inputId: "in-1" });
      expect(otherText).toEqual({ ok: false, detail: CONFLICT });
      expect(otherModel).toEqual({ ok: false, detail: CONFLICT }); // das Modell gehört zum Hash
      expect(s.adapter.deliveries() - n0).toBe(1);
      expect(s.adapter.stopCount()).toBe(1);
      expect(inputRow(s.db, s.id, "in-1")?.content_hash).toBe(hash);
      expect(await eventsOf(s.manager, s.id, TURN_MODEL)).toHaveLength(1);
    } finally {
      await s.close();
    }
  });

  it("3a · Queue: laufender Zug → abgelehnt, 0 Zustellungen, nichts eingereiht", async () => {
    const s = await turnChoiceFixture({ config: { autoStopAfterEvents: 0 } });
    try {
      const n0 = s.adapter.deliveries();
      expect(s.manager.get(s.id)?.status).toBe("working");
      const ack = await s.manager.steer(s.id, EINMAL("Mitten im Zug"), "phone", { inputId: "in-1" });
      expect(ack.ok).toBe(false);
      expect(ack.detail).toMatch(/läuft gerade ein Zug/);
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect(s.manager.queued(s.id)).toHaveLength(0);
      expect(inputRow(s.db, s.id, "in-1")).toBeUndefined();
      expect(await eventsOf(s.manager, s.id, TURN_MODEL)).toHaveLength(0);
      expect(s.adapter.stopCount()).toBe(0);
    } finally {
      await s.close();
    }
  });

  it("3b · Queue: nicht leere Warteschlange (bei ruhiger Session) → abgelehnt, 0 Zustellungen, nichts eingereiht", async () => {
    const s = await turnChoiceFixture();
    try {
      const n0 = await idle(s);
      s.queue.add(s.id, "vorgemerkt", undefined, "phone"); // Stand ohne laufenden Zug: nur die Warteschlange ist es nicht leer
      const ack = await s.manager.steer(s.id, EINMAL("An b"), "phone", { inputId: "in-1" });
      expect(ack.ok).toBe(false);
      expect(ack.detail).toMatch(/leere Warteschlange/);
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect(s.manager.queued(s.id).map((q) => q.text)).toEqual(["vorgemerkt"]);
    } finally {
      await s.close();
    }
  });

  it("3c · Queue: wantsNow („jetzt senden“) → abgelehnt, 0 Zustellungen", async () => {
    const s = await turnChoiceFixture({ midTurnInput: true });
    try {
      const n0 = await idle(s);
      const ack = await s.manager.steer(s.id, EINMAL("Sofort an b"), "phone", { inputId: "in-1", queue: false });
      expect(ack.ok).toBe(false);
      expect(ack.detail).toMatch(/„jetzt“/);
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect(s.manager.queued(s.id)).toHaveLength(0);
    } finally {
      await s.close();
    }
  });

  it("4 · Archiv: archivierte Session → abgelehnt, 0 Zustellungen", async () => {
    const s = await turnChoiceFixture();
    try {
      const n0 = await idle(s);
      await s.manager.archive(s.id, true);
      const ack = await s.manager.steer(s.id, EINMAL("Trotzdem"), "phone", { inputId: "in-1" });
      expect(ack).toEqual({ ok: false, detail: "Session ist archiviert — zuerst aus dem Archiv holen." });
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect(inputRow(s.db, s.id, "in-1")).toBeUndefined();
      expect(await eventsOf(s.manager, s.id, TURN_MODEL)).toHaveLength(0);
    } finally {
      await s.close();
    }
  });

  it("5a · Ablehnung: Fähigkeit fehlt, ungültige ID → 0 Zustellungen", async () => {
    const ohne = await turnChoiceFixture({ config: { turnModel: false } });
    const mit = await turnChoiceFixture();
    try {
      const n0 = await idle(ohne);
      expect(await ohne.manager.steer(ohne.id, EINMAL("Ohne Fähigkeit"), "phone", { inputId: "in-1" })).toEqual({
        ok: false,
        detail: "dummy kann das Modell nicht für einen einzelnen Zug wählen.",
      });
      expect(ohne.adapter.deliveries() - n0).toBe(0);

      const n1 = await idle(mit);
      const invalid = await mit.manager.steer(mit.id, EINMAL("Ungültige ID", "op\nus"), "phone", { inputId: "in-1" });
      expect(invalid.ok).toBe(false);
      expect(invalid.detail).toMatch(/Modell-ID ist ungültig/);
      expect(mit.adapter.deliveries() - n1).toBe(0);
      expect(await eventsOf(mit.manager, mit.id, TURN_MODEL)).toHaveLength(0);
    } finally {
      await ohne.close();
      await mit.close();
    }
  });

  it("5b · Ablehnung: nicht angebotene ID (Katalog-Fake) → 0 Zustellungen; angebotene ID geht durch", async () => {
    const s = await turnChoiceFixture({ catalog: ["a", "b"] });
    try {
      const n0 = await idle(s);
      const ack = await s.manager.steer(s.id, EINMAL("Nicht im Katalog", "c"), "phone", { inputId: "in-1" });
      expect(ack.ok).toBe(false);
      expect(ack.detail).toMatch(/wird dort nicht angeboten/);
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect((await s.manager.steer(s.id, EINMAL("Im Katalog"), "phone", { inputId: "in-2" })).ok).toBe(true);
      expect(s.adapter.deliveries() - n0).toBe(1);
    } finally {
      await s.close();
    }
  });

  it("5c · Ablehnung: technisches Ziel (Zweitmeinung, gesperrte Führung) → 0 Zustellungen", async () => {
    for (const marker of [{ technical: "second_opinion" }, { lead: { requestId: "9f0c1d2e-3b4a-4c5d-8e6f-708192a3b4c5" } }]) {
      const s = await turnChoiceFixture();
      try {
        const n0 = await idle(s);
        await s.manager.recordHubEvents(s.id, [{ type: "system", summary: "session.created", payload: { kind: "session.created", ...marker } }]);
        const ack = await s.manager.steer(s.id, EINMAL("An das Ziel"), "phone", { inputId: "in-1" });
        expect(ack.ok).toBe(false);
        expect(ack.detail).toMatch(/technisches Ziel/);
        expect(s.adapter.deliveries() - n0).toBe(0);
      } finally {
        await s.close();
      }
    }
  });

  it("5d · Ablehnung: Aufrufer kein Mensch (fleet, agent) → 0 Zustellungen, nichts erreicht die Session", async () => {
    const s = await turnChoiceFixture();
    try {
      const n0 = await idle(s);
      for (const actor of ["fleet:home", "agent:bot"]) {
        const ack = await s.manager.steer(s.id, EINMAL("Von jemand anderem"), actor, { inputId: `in-${actor}` });
        expect(ack.ok).toBe(false);
        expect(ack.detail).toMatch(/trifft nur ein Mensch/);
        expect(inputRow(s.db, s.id, `in-${actor}`)).toBeUndefined();
      }
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect(await eventsOf(s.manager, s.id, TURN_MODEL)).toHaveLength(0);
    } finally {
      await s.close();
    }
  });

  it("6 · A/B/A durch den Hub: nach dem Zug mit B läuft der nächste normale Prompt wieder auf der dauerhaften Wahl", async () => {
    const s = await turnChoiceFixture();
    try {
      await idle(s);
      expect((await s.manager.steer(s.id, EINMAL("Frage an b"), "phone", { inputId: "in-1" })).ok).toBe(true);
      await waitFor(() => s.manager.get(s.id)?.status === "idle");
      expect((await s.manager.steer(s.id, { kind: "prompt", text: "und weiter mit A" }, "phone", { inputId: "in-2" })).ok).toBe(true);

      const models = (await s.manager.tail(s.id, 0)).flatMap((e) =>
        e.payload.kind === "dummy.model" ? [typeof e.payload.model === "string" ? e.payload.model : null] : []);
      expect(models).toEqual([null, "b", null]);
      expect(s.adapter.starts.at(-1)?.args).toMatchObject({ turnModel: "b", oneTurn: true });
      expect(s.adapter.steers.map((i) => (i as { model?: string }).model ?? null)).toEqual([null]); // der letzte Zug: normal, ohne Modell
      expect(s.manager.get(s.id)?.model).toBeNull();
    } finally {
      await s.close();
    }
  });

  it("7 · Crash zwischen Versand und Ack: Zeile pending überlebt den Neustart — Wiederholung heißt „in flight“, andere Inhalte Konflikt, keine zweite Zustellung", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-turnchoice-crash-"));
    const dbFile = join(dir, "hub.db");
    const first = await turnChoiceFixture({ eventsDir: dir, dbFile, steerWaitMs: 60, config: { resumeOnRecover: false } });
    const id = first.id;
    try {
      await waitFor(() => first.manager.get(id)?.status === "idle");
      first.adapter.holdOneTurn();
      expect((await first.manager.steer(id, EINMAL("Frage ohne Ack"), "phone", { inputId: "in-1" })).ok).toBe(false); // Submit-Wait endet, der Ack steht aus
      expect(first.adapter.deliveries()).toBe(2); // Start + der Einmal-Zug
      const hash = inputRow(first.db, id, "in-1")?.content_hash;
      expect(inputRow(first.db, id, "in-1")?.state).toBe("pending");
      await first.crash();

      // Neustart an derselben DB und demselben Journal.
      const second = await turnChoiceFixture({ eventsDir: dir, dbFile, record: { id }, autoResumeInterrupted: false, config: { resumeOnRecover: false } });
      try {
        await second.manager.recoverAll();
        expect(inputRow(second.db, id, "in-1")).toMatchObject({ state: "pending", content_hash: hash });
        expect(await second.manager.steer(id, EINMAL("Frage ohne Ack"), "phone", { inputId: "in-1" })).toEqual({ ok: false, detail: IN_FLIGHT });
        expect(await second.manager.steer(id, EINMAL("Anderer Text"), "phone", { inputId: "in-1" })).toEqual({ ok: false, detail: CONFLICT });
        expect(second.adapter.deliveries()).toBe(0); // keine automatische Wiederholung, kein zweiter Versand
        expect(await eventsOf(second.manager, id, TURN_MODEL)).toHaveLength(1);
      } finally {
        await second.close();
      }
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  });

  it("8 · Scheitert der Stopp: Zeile failed, nichts wird gesendet — dieselbe Anfrage darf es erneut versuchen", async () => {
    const s = await turnChoiceFixture({ failStop: true });
    try {
      const n0 = await idle(s);
      const ack = await s.manager.steer(s.id, EINMAL("Nach gescheitertem Stopp"), "phone", { inputId: "in-1" });
      expect(ack.ok).toBe(false);
      expect(ack.detail).toMatch(/Stopp fehlgeschlagen/);
      expect(s.adapter.deliveries() - n0).toBe(0);
      expect(inputRow(s.db, s.id, "in-1")?.state).toBe("failed");
      expect(await eventsOf(s.manager, s.id, "session.steer")).toEqual([
        expect.objectContaining({ kind: "session.steer", steerKind: "prompt", ok: false, model: "b", detail: expect.stringContaining("Stopp fehlgeschlagen") }),
      ]);

      s.adapter.allowStop();
      const retry = await s.manager.steer(s.id, EINMAL("Nach gescheitertem Stopp"), "phone", { inputId: "in-1" });
      expect(retry.ok).toBe(true);
      expect(s.adapter.deliveries() - n0).toBe(1);
      expect(inputRow(s.db, s.id, "in-1")?.state).toBe("accepted");
    } finally {
      await s.close();
    }
  });

  it("9 · Zeitpunkt des Acks offen: pending heißt „in flight“, der verspätete Ack trägt accepted nach", async () => {
    const s = await turnChoiceFixture({ steerWaitMs: 60 });
    try {
      const n0 = await idle(s);
      s.adapter.holdOneTurn();
      expect((await s.manager.steer(s.id, EINMAL("Am Gate"), "phone", { inputId: "in-1" })).ok).toBe(false);
      expect(inputRow(s.db, s.id, "in-1")?.state).toBe("pending");
      expect(await s.manager.steer(s.id, EINMAL("Am Gate"), "phone", { inputId: "in-1" })).toEqual({ ok: false, detail: IN_FLIGHT });
      expect(s.adapter.deliveries() - n0).toBe(1);

      s.adapter.release();
      await waitFor(async () => inputRow(s.db, s.id, "in-1")?.state === "accepted" && (await eventsOf(s.manager, s.id, "session.steer")).length === 1);
      expect(await s.manager.steer(s.id, EINMAL("Am Gate"), "phone", { inputId: "in-1" })).toEqual(DUPLICATE);
      expect(s.adapter.deliveries() - n0).toBe(1);
      expect(await eventsOf(s.manager, s.id, "session.steer")).toEqual([{ kind: "session.steer", steerKind: "prompt", ok: true, actor: "phone", model: "b" }]);
    } finally {
      await s.close();
    }
  });
});
