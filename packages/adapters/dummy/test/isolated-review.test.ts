import { describe, expect, it } from "vitest";
import { IsolatedReviewEvent, type SessionSpec } from "@ancientvoid/contracts";
import { assertContractGreen, makeRecordingContext, runContractTests } from "@ancientvoid/adapter-testkit";
import { createAdapter } from "../src/index.ts";

/**
 * EPIC-P117 T117.10 — das isolierte Review im Dummy (ADR-0155 §3 „Isolation“). Der Dummy hat keinen
 * Worker, keine Datei, keine Shell: nichts ist ausführbar, die Form ist von Natur aus gegeben. Er
 * meldet `isolatedReview`, nimmt `args.secondOpinion` an und bestätigt den Start mit einem Ereignis.
 */
const ID = "9f0c3d2e-6b1a-4c7e-8f0d-1a2b3c4d5e6f";
const SPEC: SessionSpec = { adapter: "dummy", project: process.cwd() };
const CONFIG = { eventsPerSecond: 100, autoStopAfterEvents: 1 };
const secondOpinion = { secondOpinion: { requestId: ID, sourceSessionId: "quelle" } };

describe("Isolierte Zweitmeinung im Dummy (ADR-0155 §3, EPIC-P117 T117.10)", () => {
  it("capabilities: meldet isolatedReview in jeder Konfiguration — nichts im Dummy ist ausführbar", () => {
    expect(createAdapter().capabilities().features.isolatedReview).toBe(true);
    expect(createAdapter({ turnModel: true, hubResume: true, ...CONFIG }).capabilities().features.isolatedReview).toBe(true);
  });

  it("start mit args.secondOpinion: bestätigt die Form als erstes Ereignis, mit der Anfrage", async () => {
    const ctx = makeRecordingContext();
    await createAdapter(CONFIG).start({ ...SPEC, prompt: "Zweite Meinung", args: secondOpinion }, ctx);
    expect(ctx.events.map((event) => event.payload)).toEqual([{ kind: "dummy.isolated_review", requestId: ID, confirmed: true }]);
    expect(IsolatedReviewEvent.parse(ctx.events[0]!.payload)).toEqual({ kind: "dummy.isolated_review", requestId: ID, confirmed: true });
  });

  it("start ohne secondOpinion bleibt, wie es war — kein Bestätigungs-Ereignis", async () => {
    const ctx = makeRecordingContext();
    await createAdapter(CONFIG).start({ ...SPEC, prompt: "Gewöhnlicher Zug", args: { permissionMode: "plan" } }, ctx);
    expect(ctx.events).toEqual([]);
  });

  it("ein verstümmeltes args.secondOpinion startet nichts — laut, bevor ein Handle entsteht", async () => {
    const ctx = makeRecordingContext();
    for (const kaputt of [{ requestId: "x" }, { requestId: ID }, { requestId: ID, sourceSessionId: "q", workdir: "/quelle" }, "zweitmeinung"]) {
      await expect(createAdapter(CONFIG).start({ ...SPEC, prompt: "Zweite Meinung", args: { secondOpinion: kaputt } }, ctx), JSON.stringify(kaputt)).rejects.toThrow(/secondOpinion/);
    }
    expect(ctx.events).toEqual([]);
  });

  it("besteht die Vertrags-Suite des Hubs", async () => {
    const results = await runContractTests(createAdapter, { config: { ...CONFIG, eventsPerSecond: 50, autoStopAfterEvents: 3 } });
    for (const r of results) if (!r.ok) console.error(`  ✗ ${r.name}: ${r.detail}`);
    assertContractGreen(results);
  });
});
