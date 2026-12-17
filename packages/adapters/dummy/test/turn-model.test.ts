import { describe, expect, it } from "vitest";
import { assertContractGreen, makeRecordingContext, runContractTests, waitFor, type RecordingContext } from "@ancientvoid/adapter-testkit";
import { MAX_EVENT_PAYLOAD_BYTES, MAX_SUMMARY_CHARS, SteerInput, type EmittedEvent, type SessionSpec } from "@ancientvoid/contracts";
import { createAdapter } from "../src/index.ts";

/**
 * EPIC-P117 T117.3 — Einmalwahl im Dummy (ADR-0155 §2, AC-P117-1 / PM117-1).
 *
 * Die Wahl gilt für genau einen Zug und wird nie gespeichert. Was nicht
 * gespeichert ist, kann nach einem Fehler nicht hängen bleiben: auch hinter
 * einem gescheiterten Zug mit B meldet der nächste Zug wieder die dauerhafte
 * Wahl (beim Dummy: keine, `null`). Der Dummy ist Träger der Tests — kein
 * Provider, kein Prozess, kein CLI-Stand-in wird gerufen.
 */

const SPEC: SessionSpec = { adapter: "dummy", project: process.cwd() };
/** 100 Ereignisse/s ist der kürzeste Takt des Dummy (10 ms) — ein Einmalzug endet zügig. */
const CONFIG = { turnModel: true, eventsPerSecond: 100 };
/** Ruhiges Fenster nach dem Einmalzug: bei weiterlaufender Generation kämen ~10 Ereignisse. */
const QUIET_MS = 100;

/** Die Modellmeldung jedes Zuges in Reihenfolge — `null` heißt dauerhafte Wahl. */
function turnModels(ctx: RecordingContext): (string | null)[] {
  return ctx.events.flatMap((ev) => {
    if (ev.payload.kind !== "dummy.model") return [];
    return [typeof ev.payload.model === "string" ? ev.payload.model : null];
  });
}

/** Positionen der Modellmeldungen im Strom — Zugbeginn je Zug. */
function turnStarts(ctx: RecordingContext): number[] {
  return ctx.events.flatMap((ev, i) => (ev.payload.kind === "dummy.model" ? [i] : []));
}

function promptAt(text: string): (ev: EmittedEvent) => boolean {
  return (ev) => ev.payload.kind === "dummy.prompt" && ev.payload.text === text;
}

describe("Einmalwahl im Dummy (ADR-0155, EPIC-P117 T117.3)", () => {
  it("capabilities: `restart` nur mit Schalter; Modellwahl und Modellwechsel bleiben, wie sie sind", () => {
    const off = createAdapter().capabilities().features;
    const on = createAdapter(CONFIG).capabilities().features;
    expect(off).not.toHaveProperty("turnModel");
    expect(on).toMatchObject({ turnModel: "restart" });
    expect(on.modelChoice).toBe(off.modelChoice);
    expect(on.modelSwitch).toBe(off.modelSwitch);
  });

  it("A/B/A über steer: nur der mittlere Zug meldet das Einmalmodell, am Zugbeginn", async () => {
    const adapter = createAdapter(CONFIG);
    const ctx = makeRecordingContext();
    const handle = await adapter.start(SPEC, ctx);
    expect(turnModels(ctx)).toEqual([null]);

    await adapter.steer(handle, SteerInput.prompt("A: erste Frage"), ctx);
    await adapter.steer(handle, SteerInput.prompt("B: genau eine Frage", "b"), ctx);
    await adapter.steer(handle, SteerInput.prompt("A: und weiter"), ctx);

    // Start, A, B, A: die dauerhafte Wahl vor und nach der Einmalwahl.
    expect(turnModels(ctx)).toEqual([null, null, "b", null]);
    const [start, a, b, aAgain] = turnStarts(ctx) as [number, number, number, number];
    const first = ctx.events.findIndex(promptAt("A: erste Frage"));
    expect(start).toBeLessThan(first);
    expect(a).toBeLessThan(first);
    expect(b).toBeGreaterThan(first);
    expect(b).toBeLessThan(ctx.events.findIndex(promptAt("B: genau eine Frage")));
    expect(aAgain).toBeLessThan(ctx.events.findIndex(promptAt("A: und weiter")));
    expect(ctx.events[a]?.type).toBe("system");
    expect(ctx.events[a]?.payload).toEqual({ kind: "dummy.model", model: null, scope: "turn" });
    expect(ctx.events[b]?.payload).toEqual({ kind: "dummy.model", model: "b", scope: "turn" });
    await adapter.stop(handle, ctx);
  });

  it("Fehler im Zug B: der Zug endet mit einem Fehler, der nächste Zug meldet wieder die dauerhafte Wahl", async () => {
    const adapter = createAdapter(CONFIG);
    const turns: string[] = [];
    const ctx = makeRecordingContext({ turn: (state) => turns.push(state) });
    const handle = await adapter.start(SPEC, ctx);
    expect((await adapter.status(handle)).state).toBe("healthy");

    await adapter.steer(handle, SteerInput.prompt("A: erste Frage"), ctx);
    await adapter.steer(handle, SteerInput.prompt("Bitte FEHLER auslösen", "b"), ctx);

    // Der Fehler gehört zum Zug B: nach dessen Beginn, und der Zug ist zu Ende.
    expect(turnModels(ctx)).toEqual([null, null, "b"]);
    const failed = ctx.events.findIndex((ev) => ev.payload.kind === "provider.error");
    const b = turnStarts(ctx)[2];
    expect(failed).toBeGreaterThan(b!);
    expect(turns.at(-1)).toBe("idle");
    expect((await adapter.status(handle)).state).toBe("degraded");

    await adapter.steer(handle, SteerInput.prompt("A: und weiter"), ctx);
    expect(turnModels(ctx)).toEqual([null, null, "b", null]);
    expect(failed).toBeLessThan(turnStarts(ctx)[3]!);
    expect(ctx.events.filter((ev) => ev.payload.kind === "provider.error")).toHaveLength(1);
    await adapter.stop(handle, ctx);
  });

  it("Hub-Weg: start mit args.turnModel und oneTurn — ein Zug mit b, dann Ruhe; ein neuer start meldet die dauerhafte Wahl", async () => {
    const adapter = createAdapter(CONFIG);
    const turns: string[] = [];
    const ctx = makeRecordingContext({ turn: (state) => turns.push(state) });
    const handle = await adapter.start(
      { ...SPEC, prompt: "Frage an b", args: { turnModel: "b", oneTurn: true, unbekannt: "wird ignoriert" } },
      ctx,
    );

    await waitFor(() => turns.includes("idle"));
    expect(turnModels(ctx)).toEqual(["b"]);
    const settled = ctx.events.length;
    await new Promise((resolve) => setTimeout(resolve, QUIET_MS));
    expect(ctx.events).toHaveLength(settled);
    expect(turnModels(ctx)).toEqual(["b"]);
    await adapter.stop(handle, ctx);

    // Stopp und Wieder-Öffnen: gleiche Session, neuer Kontext (sessionId "test-session").
    const reopened = makeRecordingContext();
    const again = await adapter.start({ ...SPEC, prompt: "A: und weiter" }, reopened);
    expect(turnModels(reopened)).toEqual([null]);
    await adapter.stop(again, reopened);
  });

  it("Hub-Weg ohne oneTurn: die Generation läuft weiter, der nächste Prompt meldet die dauerhafte Wahl", async () => {
    const adapter = createAdapter(CONFIG);
    const ctx = makeRecordingContext();
    const handle = await adapter.start({ ...SPEC, prompt: "Frage an b", args: { turnModel: "b" } }, ctx);
    expect(turnModels(ctx)).toEqual(["b"]);
    expect((await adapter.status(handle)).state).toBe("healthy");
    await adapter.steer(handle, SteerInput.prompt("A: und weiter"), ctx);
    expect(turnModels(ctx)).toEqual(["b", null]);
    await adapter.stop(handle, ctx);
  });

  it("Hub-Weg: nach dem Einmalzug bleibt die Session für einen Prompt-Ruf verwendbar", async () => {
    const adapter = createAdapter(CONFIG);
    const turns: string[] = [];
    const ctx = makeRecordingContext({ turn: (state) => turns.push(state) });
    const handle = await adapter.start({ ...SPEC, prompt: "Frage an b", args: { turnModel: "b", oneTurn: true } }, ctx);
    await waitFor(() => turns.includes("idle"));

    expect(await adapter.steer(handle, SteerInput.prompt("A: und weiter"), ctx)).toEqual({ ok: true });
    expect(turnModels(ctx)).toEqual(["b", null]);
    await adapter.stop(handle, ctx);
  });

  it("Hub-Weg mit Fehler: der Einmalzug scheitert sichtbar und endet, ohne dass die Generation anläuft", async () => {
    const adapter = createAdapter(CONFIG);
    const turns: string[] = [];
    const ctx = makeRecordingContext({ turn: (state) => turns.push(state) });
    const handle = await adapter.start({ ...SPEC, prompt: "Bitte FEHLER auslösen", args: { turnModel: "b", oneTurn: true } }, ctx);

    expect(turnModels(ctx)).toEqual(["b"]);
    expect(ctx.events.filter((ev) => ev.payload.kind === "provider.error")).toHaveLength(1);
    expect(turns).toEqual(["idle"]);
    expect((await adapter.status(handle)).state).toBe("degraded");
    const settled = ctx.events.length;
    await new Promise((resolve) => setTimeout(resolve, QUIET_MS));
    expect(ctx.events).toHaveLength(settled);
    await adapter.stop(handle, ctx);
  });

  it("ohne Schalter: Fähigkeit abwesend, eine Einmalwahl wird an keinem der beiden Wege gebucht", async () => {
    const adapter = createAdapter();
    expect(adapter.capabilities().features).not.toHaveProperty("turnModel");

    const ctx = makeRecordingContext();
    const handle = await adapter.start(SPEC, ctx);
    // Ohne Fähigkeit kein stiller Ersatz durch die dauerhafte Wahl: der Prompt wird abgelehnt, mit Satz.
    const ack = await adapter.steer(handle, SteerInput.prompt("Frage an b", "b"), ctx);
    expect(ack.ok).toBe(false);
    expect(ack.detail).toMatch(/einzelnen Zug/);
    expect(turnModels(ctx)).toEqual([]);
    await adapter.stop(handle, ctx);

    const started = makeRecordingContext();
    const again = await adapter.start({ ...SPEC, prompt: "Frage an b", args: { turnModel: "b", oneTurn: true } }, started);
    expect(turnModels(started)).toEqual([]);
    await adapter.stop(again, started);
  });

  it("args.turnModel muss eine Modell-ID sein — kein stilles „keine Wahl“", async () => {
    const adapter = createAdapter(CONFIG);
    const ctx = makeRecordingContext();
    await expect(adapter.start({ ...SPEC, args: { turnModel: 42 } }, ctx)).rejects.toThrow(/turnModel/);
    expect(turnModels(ctx)).toEqual([]);
  });

  it("lange Modell-ID: die Meldung bleibt ein kleines Ereignis (K5) mit erlaubter Zusammenfassungslänge", async () => {
    const adapter = createAdapter(CONFIG);
    const ctx = makeRecordingContext();
    const handle = await adapter.start(SPEC, ctx);
    const long = "x".repeat(300);
    await adapter.steer(handle, SteerInput.prompt("Frage", long), ctx);
    const ev = ctx.events.find((e) => e.payload.kind === "dummy.model" && e.payload.model === long)!;
    expect(ev.payload.model).toBe(long);
    expect(ev.summary.length).toBeLessThanOrEqual(MAX_SUMMARY_CHARS);
    expect(JSON.stringify(ev).length).toBeLessThanOrEqual(MAX_EVENT_PAYLOAD_BYTES);
    await adapter.stop(handle, ctx);
  });

  it("besteht die Vertrags-Suite auch mit Schalter", async () => {
    const results = await runContractTests(createAdapter, { config: { ...CONFIG, autoStopAfterEvents: 3 } });
    for (const r of results) {
      if (!r.ok) console.error(`  ✗ ${r.name}: ${r.detail}`);
    }
    assertContractGreen(results);
  });
});
