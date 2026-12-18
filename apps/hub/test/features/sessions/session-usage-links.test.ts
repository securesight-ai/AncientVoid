import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { basicFeatures, type Adapter, type NormalizedEvent } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../support/session-manager.ts";
import { deriveTurnMetrics } from "../../../src/features/runs/application/derive.ts";

/**
 * EPIC-P117 T117.16 (ADR-0155 §6, AC-P117-9, PM117-8): je Zug einmal Modellquelle, Tokens, Dauer und
 * übertragene Bytes — aus dem Journal, nie aus dem aktuellen Record. Ein an die Quelle gespiegeltes
 * Ergebnis ist ein Rückverweis und zählt dort nicht erneut; fehlende Werte bleiben null; das Replay
 * (K7) liefert dieselben Zeilen.
 */

const utf8 = (text: string): number => Buffer.byteLength(text, "utf8");
let seq = 0;
let t0 = 0;
let sitzung = "s";

function ev(offsetS: number, type: NormalizedEvent["type"], payload: Record<string, unknown>, extra: Partial<NormalizedEvent> = {}): NormalizedEvent {
  return { seq: ++seq, ts: new Date(t0 + offsetS * 1000).toISOString(), sessionId: sitzung, type, summary: typeof payload.kind === "string" ? payload.kind : type, payload, blobRef: null, ...extra };
}
const system = (offsetS: number, payload: Record<string, unknown>, extra?: Partial<NormalizedEvent>) => ev(offsetS, "system", payload, extra);
const created = (model: string | null) => system(0, { kind: "session.created", adapter: "claude", project: "/p", model });
const configured = (offsetS: number, model: string | null) => system(offsetS, { kind: "session.configured", model, permissionMode: "default", actor: "jan" });
const prompt = (offsetS: number, text: string) => ev(offsetS, "user", { kind: "session.prompt", text, actor: "jan" });
const answer = (offsetS: number, text: string, extra: Partial<NormalizedEvent> = {}) => ev(offsetS, "assistant", { text }, extra);
const turnEnd = (offsetS: number) => system(offsetS, { kind: "session.turn_end", code: 0 });
/** Die Init-Zeile von Claude: was das CLI wirklich fährt (ADR-0033). */
const reported = (offsetS: number, model: string) => system(offsetS, { subtype: "init", model });
const neu = (base = Date.parse("2026-12-18T10:00:00.000Z")) => {
  seq = 0;
  t0 = base;
  sitzung = "s";
};
const wer = { sessionId: "s", adapter: "claude", model: null };

/** Meldet nichts, beendet jeden Zug nach einer kurzen Laufzeit — die Messwerte kommen allein aus dem Journal. */
const stumm: Adapter = {
  id: "stumm",
  version: "0.0.1",
  capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ modelChoice: "start" }) }),
  async start(_spec, ctx) {
    await ctx.spawnWorker(["sh", "-c", "sleep 0.2"]);
    return { sessionId: ctx.sessionId };
  },
  async steer() {
    return { ok: true };
  },
  async status() {
    return { state: "healthy" };
  },
  async stop() {},
};

async function waitFor(check: () => Promise<boolean>, was: string, timeoutMs = 8000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out: ${was}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe("Zug-Messwerte aus dem Journal (EPIC-P117 T117.16)", () => {
  it("Spiegelung: das Ergebnis an der Quelle ist ein Rückverweis — die Quelle zählt nur ihre eigenen Nutzungsdaten", () => {
    neu();
    const R = "9f0c3d2e-6b1a-4c7e-8f0d-1a2b3c4d5e6f";
    const zielAntwort = "Ganz andere Antwort des Ziels";
    const quelle = deriveTurnMetrics(
      [
        created("opus"),
        prompt(1, "Prüfe die Suche"),
        answer(2, "Die Suche steht", { tokensEst: 120, tokensSource: "native", costUsd: 0.01 }),
        system(3, { kind: "session.second_opinion", requestId: R, state: "gestartet", targetSessionId: "ziel" }),
        // Das Ziel ist fertig: die Quelle erhält den Verweis. Stehen dort Nutzungsdaten, sind es die des Ziels.
        system(4, { kind: "session.second_opinion", requestId: R, state: "fertig", targetSessionId: "ziel", result: { blobRef: "b".repeat(64), bytes: utf8(zielAntwort), seq: 7 } }, { tokensEst: 900, tokensSource: "native", costUsd: 2 }),
        turnEnd(5),
      ],
      wer,
    )[0]!;
    const ziel = deriveTurnMetrics([created("opus"), prompt(1, "Was sagst du?"), answer(2, zielAntwort), turnEnd(3)], wer)[0]!;

    // Die bekannten Werte der Quelle stehen — die Antwort des Ziels nur in dessen eigenem Zug.
    expect(quelle).toMatchObject({ tokens: 120, tokensSource: "native", costUsd: 0.01, bytes: utf8("Prüfe die Suche") + utf8("Die Suche steht") });
    expect(ziel).toMatchObject({ tokens: null, bytes: utf8("Was sagst du?") + utf8(zielAntwort) });
  });

  it("fehlende Werte bleiben null: nichts gemeldet ist unbekannt, nie 0 — Tokens, Bytes und Modell", () => {
    neu();
    const [nurPrompt, keinText] = deriveTurnMetrics([created(null), prompt(1, "eins"), turnEnd(2), system(3, { kind: "session.resumed", actor: "auto-resume" }), turnEnd(4)], wer);
    expect(nurPrompt).toMatchObject({ tokens: null, tokensSource: null, costUsd: null, bytes: 4, model: null, modelSource: "unknown" });
    // Ein Zug ohne Prompt und ohne Antwort hat keinen Messwert für übertragene Bytes.
    expect(keinText).toMatchObject({ bytes: null, modelSource: "unknown" });
  });

  it("ein ausgelagerter Text (K5) zählt mit seinem gelesenen Text — ungelesen bleibt die Bytezahl unbekannt, nicht die Größe des Ankers", () => {
    neu();
    const strom = [created("opus"), prompt(1, "eins"), answer(2, "", { payload: { truncated: true, bytes: 9000, preview: "…" }, blobRef: "a".repeat(64) }), turnEnd(3)];
    expect(deriveTurnMetrics(strom, wer)[0]).toMatchObject({ bytes: null });
    expect(deriveTurnMetrics(strom, wer, () => 5120)[0]).toMatchObject({ bytes: 4 + 5120 });
    expect(deriveTurnMetrics(strom, wer, () => null)[0]).toMatchObject({ bytes: null });
  });

  it("Modell je Zug aus dem Journal: dauerhafte Wahl zum Zugbeginn, Einmalwahl, Meldung des Adapters — ein Wechsel benennt frühere Züge nicht um", () => {
    neu();
    const strom = [
      created("opus"),
      prompt(1, "eins"), answer(2, "A1"), turnEnd(3),
      configured(4, "sonnet"),
      prompt(5, "zwei"), answer(6, "A2"), turnEnd(7),
      prompt(8, "drei"), system(9, { kind: "session.turn_model", inputId: null, model: "haiku" }), answer(10, "A3"), turnEnd(11),
      prompt(12, "vier"), reported(13, "claude-wirklich"), answer(14, "A4"), turnEnd(15),
    ];
    // `model` ist das heutige `record.model` — es darf keinen früheren Zug erreichen.
    const turns = deriveTurnMetrics(strom, { ...wer, model: "sonnet" });
    expect(turns.map((t) => [t.turn, t.model, t.modelSource])).toEqual([
      [1, "opus", "requested"],
      [2, "sonnet", "requested"],
      [3, "haiku", "requested"],
      [4, "claude-wirklich", "reported"],
    ]);
  });

  it("ohne Aussage im Journal gilt die Wahl des Aufrufers; eine gescheiterte Einmalwahl färbt keinen Zug", () => {
    neu();
    const [vomAufrufer] = deriveTurnMetrics([prompt(1, "eins"), answer(2, "A"), turnEnd(3)], { ...wer, model: "opus" });
    expect(vomAufrufer).toMatchObject({ model: "opus", modelSource: "requested" });
    neu();
    const [ohneAlles] = deriveTurnMetrics([prompt(1, "eins"), answer(2, "A"), turnEnd(3)], wer);
    expect(ohneAlles).toMatchObject({ model: null, modelSource: "unknown" });

    // Schritt 1 der Einmalwahl ist journalisiert, Schritt 2 (Stopp) scheitert — nichts wurde gesendet.
    neu();
    const [nachFehler] = deriveTurnMetrics(
      [
        created("opus"),
        prompt(1, "eins"),
        system(2, { kind: "session.turn_model", inputId: null, model: "haiku" }),
        system(3, { kind: "session.steer", steerKind: "prompt", ok: false, actor: "jan", model: "haiku", detail: "Stopp fehlgeschlagen" }),
        answer(4, "A"), turnEnd(5),
      ],
      wer,
    );
    expect(nachFehler).toMatchObject({ model: "opus", modelSource: "requested" });
  });

  it("Replay (K7): dieselben Zeilen aus dem Journal — ein gelesenes Blob zählt, ein fehlendes lässt die Bytezahl unbekannt", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-usage-links-"));
    const db = new HubDatabase(":memory:");
    const aufbauen = (store: EventStore) => {
      const registry = new AdapterRegistry();
      registry.register("stumm", () => stumm);
      return createSessionManager({ db, events: store, adapters: registry, workers: new ProcessRunner() });
    };
    try {
      const sessionId = await (async () => {
        const store = new EventStore(dir);
        const manager = aufbauen(store);
        try {
          const record = await manager.create({ adapter: "stumm", project: dir, prompt: "eins", model: "opus" });
          await waitFor(async () => manager.turnMetrics(record.id).length === 1, "erster Zug gemessen");
          // Der erste Zug: nichts gemeldet — Tokens unbekannt, das Modell die dauerhafte Wahl, Bytes der ausgelieferte Prompt.
          expect(manager.turnMetrics(record.id)[0]).toMatchObject({ turn: 1, model: "opus", modelSource: "requested", tokens: null, bytes: 4 });

          // Die späteren Züge trägt das Journal allein: ein Wechsel, ein großer Text (K5 lagert aus), eine Meldung des Adapters.
          const journal = await store.replay(record.id);
          seq = journal[journal.length - 1]!.seq;
          t0 = Date.now();
          sitzung = record.id;
          const gross = "ä".repeat(5000);
          await store.append(record.id, [configured(1, "sonnet"), prompt(2, "zwei"), answer(3, gross), turnEnd(4), prompt(5, "drei"), reported(6, "claude-wirklich"), answer(7, "A3"), turnEnd(8)]);
          const zeilen = () => manager.turnMetrics(record.id).map((t) => [t.turn, t.model, t.modelSource, t.bytes]);
          const erwartet = [
            [1, "opus", "requested", 4],
            [2, "sonnet", "requested", utf8("zwei") + utf8(gross)],
            [3, "claude-wirklich", "reported", utf8("drei") + utf8("A3")],
          ];
          db.prepare("DELETE FROM turn_metrics").run();
          expect(await manager.backfillTurnMetrics()).toBe(1);
          expect(zeilen()).toEqual(erwartet);
          // Replay: Tabelle weg, dieselben Zeilen aus dem Journal.
          db.prepare("DELETE FROM turn_metrics").run();
          expect(await manager.backfillTurnMetrics()).toBe(1);
          expect(zeilen()).toEqual(erwartet);
          return record.id;
        } finally {
          await manager.shutdown();
        }
      })();

      // Neustart, und der Blob des großen Texts ist weg: dieser Zug nennt seine Bytezahl nicht mehr — die anderen bleiben.
      const anker = (await new EventStore(dir).replay(sessionId)).find((e) => e.type === "assistant" && e.blobRef !== null);
      expect(anker).toBeDefined();
      await rm(join(dir, "sessions", sessionId, "blobs", anker!.blobRef!.replace(/^sha256:/, "")));
      const manager = aufbauen(new EventStore(dir));
      try {
        db.prepare("DELETE FROM turn_metrics").run();
        await manager.backfillTurnMetrics();
        expect(manager.turnMetrics(sessionId).map((t) => [t.turn, t.bytes])).toEqual([[1, 4], [2, null], [3, utf8("drei") + utf8("A3")]]);
      } finally {
        await manager.shutdown();
      }
    } finally {
      db.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
