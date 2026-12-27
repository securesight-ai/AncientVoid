import { afterEach, describe, expect, it, vi } from "vitest";
import type { NormalizedEvent } from "@ancientvoid/contracts";
import { cleanup, fixture } from "./interrupted-session.integration.support.ts";

afterEach(async () => { for (const dispose of cleanup.splice(0).reverse()) await dispose(); });

const job = (id: string, state: "running" | "completed" | "failed" = "running") => ({ id, kind: "job" as const, state, label: id });
/** Ende-Meldungen im Journal, in Reihenfolge: nur Kennung und Ergebnis. */
const ends = (events: readonly NormalizedEvent[]) =>
  events.filter((e) => e.payload.kind === "session.activity_end").map((e) => ({ id: e.payload.id, code: e.payload.code }));

/**
 * „Ende und Unterbrechung“ am Aktivitätsregister (ADR-0074/0076): Feststellungen aus
 * EPIC-P123 T123.1, die Schranke für Herzschläge seit T123.6 aufgehoben.
 */
describe("Aktivitätsregister: Ende und Unterbrechung (EPIC-P123)", () => {
  it("Running wird nur an einer arbeitenden, bereiten oder wartenden Session angenommen", async () => {
    const f = await fixture({ persistent: true });
    expect(f.manager.get(f.record.id)?.status).toBe("working");
    expect((await f.manager.activity(f.record.id, job("eins"))).ok).toBe(true);
    expect((await f.manager.activity(f.record.id, job("eins", "completed"))).ok).toBe(true);
    f.context().turn?.("idle");
    await f.wait(async () => f.manager.get(f.record.id)?.status === "idle");
    expect((await f.manager.activity(f.record.id, job("zwei"))).ok).toBe(true);
    expect(f.manager.get(f.record.id)?.status).toBe("working");
    expect((await f.manager.activity(f.record.id, job("zwei", "completed"))).ok).toBe(true);
    await f.wait(async () => f.manager.get(f.record.id)?.status === "idle");
  });
  it("eine neue Running-Meldung ist an einer unterbrochenen Session abgewiesen, Enden werden weiter angenommen", async () => {
    const f = await fixture({ persistent: true });
    await f.interrupt();
    expect(f.manager.get(f.record.id)?.status).toBe("interrupted");
    expect(await f.manager.activity(f.record.id, job("spät"))).toEqual({ ok: false, detail: "Session nimmt keine Hintergrundarbeit an." });
    expect((await f.manager.activity(f.record.id, job("spät", "completed"))).ok).toBe(true);
    expect(ends(await f.events())).toEqual([]);
    expect((await f.manager.activity(f.record.id, job("spät", "failed"))).ok).toBe(true);
  });

  // T123.6: Die Statusschranke in `SessionActivities.report` gilt nur für eine neue Running-Meldung.
  // Der Herzschlag einer schon geführten Arbeit ist in jedem Status willkommen — auch an einer
  // unterbrochenen Session bleibt der Job geführt und hält die Wiederaufnahme nicht auf.
  it("ein laufender Job übersteht die Unterbrechung, solange er sich meldet", async () => {
    const f = await fixture({ persistent: true });
    await f.manager.activity(f.record.id, job("wächter"));
    await f.interrupt();
    for (const offset of [80_000, 160_000]) {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(Date.now() + offset);
        expect((await f.manager.activity(f.record.id, job("wächter"))).ok).toBe(true);
        await f.manager.runHeartbeat();
      } finally { vi.useRealTimers(); }
      expect(ends(await f.events())).toEqual([]);
    }
    expect((await f.events()).filter((e) => e.payload.kind === "session.activity_begin")).toHaveLength(1);
    expect(f.manager.get(f.record.id)?.status).toBe("interrupted");
    expect((await f.events()).some((e) => e.payload.kind === "session.recovery_blocked")).toBe(false);
    expect((await f.manager.activity(f.record.id, job("wächter", "completed"))).ok).toBe(true);
    expect(ends(await f.events())).toEqual([{ id: "job:wächter", code: 0 }]);
  });

  it("ein Job ohne Lebenszeichen fällt an einer unterbrochenen Session nach der Frist auf fehlgeschlagen; die Session bleibt unterbrochen", async () => {
    const f = await fixture({ persistent: true });
    await f.manager.activity(f.record.id, job("wächter"));
    await f.interrupt();
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.now() + 100_000);
      await f.manager.runHeartbeat();
    } finally { vi.useRealTimers(); }
    const events = await f.events();
    expect(ends(events)).toEqual([{ id: "job:wächter", code: 1 }]);
    expect(events.some((e) => e.payload.kind === "session.recovery_blocked")).toBe(true);
    expect(f.manager.get(f.record.id)?.status).toBe("interrupted");
    expect(events.filter((e) => e.payload.kind === "session.turn_end")).toHaveLength(1);
  });

  it("an einer laufenden Session fällt ein Job ohne Lebenszeichen nach der Frist auf fehlgeschlagen und die Session auf Fehler", async () => {
    const f = await fixture({ persistent: true });
    await f.manager.activity(f.record.id, job("wächter"));
    f.context().turn?.("idle");
    await f.wait(async () => (await f.events()).some((e) => e.payload.kind === "session.main_turn_end") || f.manager.get(f.record.id)?.status === "idle");
    expect(f.manager.get(f.record.id)?.status).toBe("working");
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.now() + 100_000);
      await f.manager.runHeartbeat();
    } finally { vi.useRealTimers(); }
    expect(ends(await f.events())).toEqual([{ id: "job:wächter", code: 1 }]);
    expect(f.manager.get(f.record.id)?.status).toBe("error");
  });

  it("von zwei Jobs schließt nur das Ende des letzten den Lauf: ein fehlgeschlagener früher Job lässt den Lauf trotzdem erfolgreich enden", async () => {
    const f = await fixture({ persistent: true });
    await f.manager.activity(f.record.id, job("gate"));
    await f.manager.activity(f.record.id, job("messreihe"));
    f.context().turn?.("idle");
    await f.wait(async () => (await f.events()).some((e) => e.payload.kind === "session.main_turn_end") || f.manager.get(f.record.id)?.status === "idle");
    expect(f.manager.get(f.record.id)?.status).toBe("working");
    expect((await f.manager.activity(f.record.id, job("gate", "failed"))).ok).toBe(true);
    expect(f.manager.get(f.record.id)?.status).toBe("working");
    expect((await f.events()).some((e) => e.payload.kind === "session.turn_end")).toBe(false);
    expect((await f.manager.activity(f.record.id, job("messreihe", "completed"))).ok).toBe(true);
    await f.wait(async () => f.manager.get(f.record.id)?.status === "idle" && (await f.events()).some((e) => e.payload.kind === "session.turn_end"));
    const events = await f.events();
    const turnEnds = events.filter((e) => e.payload.kind === "session.turn_end");
    expect(ends(events)).toEqual([{ id: "job:gate", code: 1 }, { id: "job:messreihe", code: 0 }]);
    expect(turnEnds).toHaveLength(1);
    expect(turnEnds[0]?.payload).toMatchObject({ code: 0 });
  });
});
