import { describe, expect, it } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter, type NormalizedEvent } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { collectArtifacts, namedPathsOfText, relativeHint, writtenPathsOfToolUse } from "../../../src/composition/artifacts.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { HubDatabase } from "../../../src/composition/db.ts";

/**
 * EPIC-P92 T92.3 (ADR-0130): Der Hub sucht **nach** `session.turn_end` im Arbeitsordner —
 * ohne Zutun des Agenten. Der Adapter hier ist ein persistenter Worker, der sein Zugende
 * selbst meldet (ctx.turn) und dabei eine Datei ins Arbeitsverzeichnis schreibt.
 */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");
const kindOf = (e: NormalizedEvent): unknown => (e.payload as { kind?: unknown }).kind;

/** Schreibt je nach Prompt eine Datei, nennt sie in der Antwort — und meldet das Zugende. */
function schreiberAdapter(): Adapter {
  const zug = (ctx: Parameters<Adapter["start"]>[1], prompt: string): void => {
    ctx.turn?.("working");
    if (prompt.includes("NICHTS")) {
      ctx.turn?.("idle");
      return;
    }
    const pfad = prompt.includes("NEU") ? "output/zweites.png" : "output/chart.png";
    mkdirSync(join(ctx.workdir, pfad, ".."), { recursive: true });
    writeFileSync(join(ctx.workdir, pfad), PNG);
    ctx.emit({ type: "tool_use", summary: "Write", payload: { name: "Write", input: { file_path: pfad } } });
    // OHNE_LINK: die Antwort nennt die Datei nicht — Benennung würde das „schon gezeigt" aufheben.
    ctx.emit({ type: "assistant", summary: "Fertig", payload: { text: prompt.includes("OHNE_LINK") ? "Fertig." : `Fertig: [Chart](${pfad})` } });
    ctx.turn?.("idle");
  };
  return {
    id: "schreiber",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: true, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true }) }),
    async start(spec, ctx) {
      zug(ctx, spec.prompt ?? "");
      return { sessionId: ctx.sessionId };
    },
    async steer(_handle, input, ctx) {
      if (input.kind === "prompt") zug(ctx, input.text);
      return { ok: true };
    },
    async status() {
      return { state: "healthy" };
    },
    async stop() {},
  };
}

async function bis<T>(holen: () => T | undefined | Promise<T | undefined>, was: string): Promise<T> {
  const ende = Date.now() + 5000;
  for (;;) {
    const wert = await holen();
    if (wert !== undefined) return wert;
    if (Date.now() > ende) throw new Error(`Timeout: ${was}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe("Ergebnis-Suche am Zugende (EPIC-P92 T92.3)", () => {
  it("journalisiert session.artifacts nach dem Zugende — nur wenn es etwas zu zeigen gibt, dieselbe Datei nur einmal", async () => {
    const dir = await mkdtemp(join(tmpdir(), "av-p92-turn-"));
    const db = new HubDatabase(":memory:");
    const store = new EventStore(dir);
    const registry = new AdapterRegistry();
    registry.register("schreiber", () => schreiberAdapter(), {});
    // Mitlaufender Sammler: so wartet der Test auf „Suche beendet", nicht auf die Wanduhr.
    let suchlaeufe = 0;
    let offen = 0;
    const sessions = createSessionManager({
      db,
      events: store,
      adapters: registry,
      workers: new ProcessRunner(),
      artifactHelpers: { namedPathsOfText, writtenPathsOfToolUse, relativeHint },
      artifacts: {
        collect: async (input) => {
          suchlaeufe += 1;
          offen += 1;
          try {
            return await collectArtifacts(input);
          } finally {
            offen -= 1;
          }
        },
      },
    });
    try {
      const projekt = join(dir, "projekt");
      await mkdir(projekt, { recursive: true });
      const record = await sessions.create({ adapter: "schreiber", project: projekt, prompt: "Erstell mir ein Chart" });
      const ereignisse = async (): Promise<NormalizedEvent[]> => store.tail(record.id, 0, 1000);
      const artefakte = async (): Promise<NormalizedEvent[]> => (await ereignisse()).filter((e) => kindOf(e) === "session.artifacts");

      const erst = await bis(async () => (await artefakte())[0], "session.artifacts");
      expect(erst.payload).toMatchObject({ kind: "session.artifacts", omitted: 0, reason: null });
      expect((erst.payload as { artifacts: Record<string, unknown>[] }).artifacts).toEqual([expect.objectContaining({ path: "output/chart.png", origin: "named", family: "image", name: "chart.png" })]);
      // Reihenfolge: erst das Zugende, dann die Suche — das Zugende wartet nicht darauf.
      const zugende = (await ereignisse()).find((e) => kindOf(e) === "session.turn_end");
      expect(zugende?.seq).toBeLessThan(erst.seq);

      // Zweiter Zug, dieselbe Datei, derselbe Inhalt: schon gezeigt → kein zweites Ereignis.
      await sessions.steer(record.id, { kind: "prompt", text: "Noch eins OHNE_LINK" });
      await bis(async () => (suchlaeufe >= 2 && offen === 0 ? true : undefined), "zweite Suche");
      expect(await artefakte()).toHaveLength(1);

      // Dritter Zug mit neuer Datei: ein Ereignis mit genau dem neuen Fund.
      await sessions.steer(record.id, { kind: "prompt", text: "NEU" });
      const zweites = await bis(async () => (await artefakte())[1], "zweites session.artifacts");
      expect((zweites.payload as { artifacts: { path: string }[] }).artifacts.map((a) => a.path)).toEqual(["output/zweites.png"]);

      // Vierter Zug ohne Datei: kein Ereignis — nichts erfunden.
      await sessions.steer(record.id, { kind: "prompt", text: "NICHTS" });
      await bis(async () => (suchlaeufe >= 4 && offen === 0 ? true : undefined), "vierte Suche");
      expect(await artefakte()).toHaveLength(2);
      expect(suchlaeufe).toBe(4);
    } finally {
      await sessions.shutdown();
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
