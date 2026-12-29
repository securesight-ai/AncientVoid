import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { it } from "vitest";
import { InferenceSnapshot as SnapshotSchema, InferenceSourceList as SourceListSchema } from "@ancientvoid/contracts";
import { type EngineAdapter, STANDARD_ADAPTER } from "../../../src/features/inference/application/adapters.ts";
import { createInferenceTracker } from "../../../src/features/inference/application/tracker.ts";
import { attrappen } from "./inference.support.ts";

/**
 * EPIC-P131 T131.2 (ADR-0184): Die Grenze für alle Engines. Nur der Adapter kennt seine
 * Engine; der Tracker kennt nur Adapter. Diese drei Fälle halten die Grenze fest:
 * ein Adapter unter neuer Art, der Startfehler bei unbekannter Art, der Wächter gegen
 * den Zweig auf die Art außerhalb der Adapter.
 */

const NO_HISTORY = { decodeTokS: [], prefillTokS: [], ramUsedBytes: [] };

/** Der simpelste denkbare Adapter: eine Quelle, die nichts malt als ihren Namen. */
function testAdapter(art: string): EngineAdapter {
  return {
    art,
    async lese(_quelle, _hol, umgebung) {
      return {
        engine: {
          model: `Modell der Art ${art}`, version: null, context: null, kvTokens: null, kvResident: null, expertCacheMib: null,
          maxContext: null, kvQuant: null, expertSlots: null, expertsTotal: null, arenaMib: null, batchSlots: null, drafting: null,
          spec: null, pcieFrac: null, poolWorkers: null, prefillCap: null, conversationCacheMib: null,
        },
        features: { perRequest: false, hardware: false, history: false, totals: false },
        live: { state: "bereit", phase: null, queued: null, decodeTokS: null, prefillTokS: null, ttftS: null, output: null, prompt: null, read: null, reused: null, elapsedS: null, parallel: null, waiting: null, admitting: null, heldTokens: null },
        totals: null,
        cache: null,
        hardware: null,
        history: NO_HISTORY,
        requests: [],
        hints: [`gelesen vom Test-Adapter „${art}“ um ${umgebung.now().toISOString()}`],
      };
    },
  };
}

it("Grenze: ein Adapter unter neuer Art liefert Quellen und Snapshot — ohne Tracker, Vertrag oder Seite zu ändern", async () => {
  const tracker = createInferenceTracker(attrappen().deps, [{ id: "neu", kind: "testart", url: "http://neu/metrics" }], {
    adapter: { testart: testAdapter("testart") },
  });
  await tracker.tickNow();
  const liste = SourceListSchema.parse(tracker.sources());
  assert.deepEqual(liste.quellen.map((q) => [q.id, q.kind, q.status.ok]), [["neu", "testart", true]], "Quelle mit neuer Art ist da und grün");
  const snap = SnapshotSchema.parse(tracker.snapshot("neu"));
  assert.equal(snap.kind, "testart");
  assert.equal(snap.engine.model, "Modell der Art testart");
  assert.ok(snap.hinweise[0]?.startsWith("gelesen vom Test-Adapter"));
  assert.deepEqual(STANDARD_ADAPTER.testart, undefined, "die neue Art ist nicht Teil der Standard-Registry — nur des Tests");
});

it("Grenze: eine unbekannte Art scheitert beim Start und nennt die bekannten", () => {
  assert.throws(
    () => createInferenceTracker(attrappen().deps, [{ id: "x", kind: "halgon", url: "http://x/metrics" }]),
    (err: unknown) => err instanceof Error
      && /^inference: unbekannte Engine-Art „halgon“ \(Quelle „x“\); bekannt: halogen, llamacpp, pool, strata$/.test(err.message),
    "Startfehler mit einem Satz, der die bekannten Arten nennt",
  );
});

it("Wächter: kein Vergleich auf die Engine-Art außerhalb der Adapter (ADR-0184 Regel 3)", () => {
  const root = join(import.meta.dirname, "../../../../../");
  const dateien = (ordner: string): string[] =>
    readdirSync(join(root, ordner)).flatMap((n) => {
      const p = join(ordner, n);
      return statSync(join(root, p)).isDirectory() ? dateien(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
    });
  // Der Vergleich auf die Art gehört in die Adapter (`application/adapters.ts`, `domain/*`).
  // Überall sonst im Feature und in der Seite ist er ein Rückfall in die alte Kopplung.
  const verdacht = [
    ...dateien("apps/hub/src/features/inference"),
    ...dateien("apps/pwa/src/features/statistics"),
  ].filter((p) => !p.includes("/application/adapters.ts") && !p.includes("/domain/"));
  const funde: string[] = [];
  for (const pfad of verdacht) {
    // aimetrics (P59) sortiert seine Quellen nach Art — nicht Teil dieser Grenze.
    if (pfad.endsWith("StatisticsTab.tsx")) continue;
    readFileSync(join(root, pfad), "utf8").split("\n").forEach((zeile, i) => {
      if (/\bkind\s*[!=]==?\s*["'`]/.test(zeile)) funde.push(`${pfad}:${i + 1}: ${zeile.trim()}`);
    });
  }
  assert.deepEqual(funde, [], "Vergleich auf die Art außerhalb der Adapter:\n" + funde.join("\n"));
});
