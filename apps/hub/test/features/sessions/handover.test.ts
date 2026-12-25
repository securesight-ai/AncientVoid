import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Adapter, NormalizedEvent } from "@ancientvoid/contracts";
import { basicFeatures } from "@ancientvoid/contracts";
import type { ResumableAdapter } from "../../../src/features/sessions/application/ports.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { buildHandoverPrompt, HANDOVER_PROMPT_MAX, redactSecrets } from "../../../src/features/sessions/domain/handover.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { LEAD_REQUEST_ID, leadSetup } from "./handover-lead.support.ts";

let seq = 0;
const ev = (type: NormalizedEvent["type"], payload: Record<string, unknown> = {}, summary = type as string): NormalizedEvent => ({
  seq: ++seq, ts: "2026-10-27T10:00:00.000Z", sessionId: "s1", type, summary, payload, blobRef: null,
});

describe("buildHandoverPrompt", () => {
  it("nennt Auftrag, letzte Eingabe, letzte Antworten, Werkzeuge und den Grund", () => {
    seq = 0;
    const events = [
      ev("user", { kind: "session.prompt", text: "Baue die Suche um" }),
      ev("tool_use", { name: "Edit" }), ev("tool_use", { name: "Edit" }), ev("tool_use", { name: "Bash" }),
      ev("assistant", { text: "Ich habe die Suche umgebaut" }),
      ev("user", { kind: "session.prompt", text: "Und jetzt die Tests" }),
      ev("assistant", { text: "Tests laufen" }),
    ];
    const text = buildHandoverPrompt(events, { adapter: "claude", model: "opus", reason: { title: "Rate-Limit des Providers", detail: "Zu viele Anfragen." } });
    expect(text).toContain("claude (opus)");
    expect(text).toContain("Grund: Rate-Limit des Providers");
    expect(text).toMatch(/Ursprünglicher Auftrag:\nBaue die Suche um/);
    expect(text).toMatch(/Letzte Eingabe:\nUnd jetzt die Tests/);
    expect(text).toContain("- Tests laufen");
    expect(text).toContain("Edit ×2, Bash ×1");
    expect(text).toContain("git status");
  });

  it("BUG-0467: „Zuletzt gesagt“ sind Nachrichten, nicht Abschnitte", () => {
    seq = 0;
    const events = [
      ev("user", { kind: "session.prompt", text: "Baue die Suche um" }),
      ev("assistant", { text: "Die Suche steht: " }),
      ev("assistant", { text: '"ein Index je Sitzung".' }),
      ev("user", { kind: "session.prompt", text: "Und jetzt die Tests" }),
      ev("assistant", { text: "Tests laufen" }),
      ev("assistant", { text: " grün." }),
    ];
    const text = buildHandoverPrompt(events, { adapter: "omp", model: null });
    expect(text).toContain('Zuletzt gesagt:\n- Die Suche steht: "ein Index je Sitzung".\n- Tests laufen grün.');
  });

  it("kennzeichnet Quell-Worktree und Basis, ohne den Ziel-Checkout vorwegzunehmen", () => {
    const text = buildHandoverPrompt([], {
      adapter: "dummy", model: null,
      source: { id: "s1", workspaceMode: "worktree", worktreeSha: "abc123456789" + "0".repeat(28), project: "/repo" },
    });
    expect(text).toContain("Quell-Session: s1");
    expect(text).toContain("Worktree-ID: s1");
    expect(text).toContain("Basis: abc123456789");
    expect(text).not.toContain("00000000");
    expect(text).toContain("nicht automatisch");
    expect(text).not.toContain("enthält schon");
  });

  it("bleibt unter 4 KB und schwärzt Schlüssel", () => {
    seq = 0;
    const events = [
      ev("user", { kind: "session.prompt", text: `Nutze sk-abcdefghijklmnop1234567890 und token=geheim12345678 ${"x".repeat(5000)}` }),
      ...Array.from({ length: 10 }, () => ev("assistant", { text: "y".repeat(2000) })),
    ];
    const text = buildHandoverPrompt(events, { adapter: "codex", model: null });
    expect(text.length).toBeLessThanOrEqual(HANDOVER_PROMPT_MAX);
    expect(text).not.toContain("sk-abcdefghijklmnop1234567890");
    expect(text).not.toContain("geheim12345678");
    expect(text).toContain("[entfernt]");
  });

  it("ADR-0133: ein Dark-Lauf wird mit Anforderung, Branch, PR und Halt übergeben", () => {
    seq = 0;
    const loop = (kind: string, payload: Record<string, unknown>) => ev("system", { loop: "ralph-hub", kind, mode: "dark", ...payload });
    const halted = [
      ev("user", { kind: "session.prompt", text: "Baue den Export" }),
      loop("loop.info", { epic: "export-csv", branch: "ralph/export-csv", requirement: "Der Export enthält Umlaute" }),
      loop("loop.info", { epic: "export-csv", criteria: ["AC-1", "REQ"] }),
      loop("loop.progress", { epic: "export-csv", prUrl: "https://github.test/o/r/pull/7" }),
      loop("loop.notify", { epic: "export-csv", status: "blocked", gate: "ci", reason: "Dark-Lauf blockiert am Gate ci: CI rot: verify" }),
    ];
    const text = buildHandoverPrompt(halted, { adapter: "loop:ralph-hub", model: null });
    expect(text).toContain("Dark-Lauf am Ziel export-csv (ohne Menschen, Merge sonst nur durch den Hub) — angehalten am Gate ci.");
    expect(text).toContain("CI rot: verify");
    expect(text).toContain("Anforderung: Der Export enthält Umlaute");
    expect(text).toContain("Abnahmekriterien: AC-1, REQ");
    expect(text).toContain("Pull Request: https://github.test/o/r/pull/7");
    expect(text).toContain("git switch ralph/export-csv");
    expect(text).toContain("Merge nur mit ausdrücklichem Auftrag");
    expect(text.length).toBeLessThanOrEqual(HANDOVER_PROMPT_MAX);
    // Nach „Weiter“ ist der alte Halt überholt.
    const running = buildHandoverPrompt([...halted, loop("loop.command", { command: "resume" })], { adapter: "loop:ralph-hub", model: null });
    expect(running).toContain("— unterbrochen.");
  });

  it("ADR-0141: ein Dark-Lauf mit eigenem Worktree übergibt dessen Pfad — der Branch liegt dort ausgecheckt", () => {
    seq = 0;
    const loop = (kind: string, payload: Record<string, unknown>) => ev("system", { loop: "ralph-hub", kind, mode: "dark", ...payload });
    const halted = [
      loop("loop.info", { epic: "EPIC-X", branch: "ralph/EPIC-X", workDir: "/wt/ralph_EPIC-X" }),
      loop("loop.notify", { epic: "EPIC-X", status: "blocked", gate: "verify", reason: "1 Aufgabe(n) offen: T1.1" }),
    ];
    const text = buildHandoverPrompt(halted, { adapter: "loop:ralph-hub", model: null });
    expect(text).toContain("Worktree: /wt/ralph_EPIC-X");
    expect(text).toContain("cd /wt/ralph_EPIC-X");
    // Ein zweiter Checkout desselben Branches scheitert an git — die Übergabe rät nicht mehr dazu.
    expect(text).not.toContain("git switch ralph/EPIC-X");
  });

  it("redactSecrets lässt normalen Text unberührt", () => {
    expect(redactSecrets("Bearer abcdefghijklmnopqrstuvwxyz0123")).toBe("[entfernt]");
    expect(redactSecrets("keine Geheimnisse, nur Text 12345")).toBe("keine Geheimnisse, nur Text 12345");
  });
});

const quiet = (id: string): Adapter => ({
  id,
  version: "0.0.1",
  capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures({ followUp: true, interrupt: true, modelChoice: "start" }) }),
  async start(_spec, ctx) {
    ctx.emit({ type: "system", summary: "codex: Rate-Limit des Providers", payload: { kind: "provider.error", category: "rate_limit", title: "Rate-Limit des Providers", detail: "Zu viele Anfragen." } });
    await ctx.spawnWorker(["sh", "-c", "sleep 0.1"]);
    return { sessionId: ctx.sessionId };
  },
  async steer() {
    return { ok: true };
  },
  async status() {
    return { state: "healthy" };
  },
  async stop() {},
});

describe("SessionManager.handover (EPIC-P21 T21.2)", () => {
  it("startet die neue Session beim anderen Adapter, verlinkt beide und schlägt den Grund vor", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-handover-"));
    const registry = new AdapterRegistry();
    registry.register("alt", () => quiet("alt"));
    registry.register("neu", () => quiet("neu"));
    const manager = createSessionManager({
                                         db: new HubDatabase(":memory:"),
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       });
    try {
      const source = await manager.create({ adapter: "alt", project: dir, prompt: "Aufgabe X" });
      const draft = await manager.handoverDraft(source.id);
      expect(draft.reason).toMatchObject({ category: "rate_limit", title: "Rate-Limit des Providers" });
      expect(draft.prompt).toContain("Aufgabe X");
      expect(draft.prompt).toContain(`Quell-Session: ${source.id}`);
      expect(draft.prompt).toContain("Projekt direkt");
      expect(draft.prompt).not.toContain("Worktree-ID:");
      expect(draft.prompt).toContain("Grund: Rate-Limit des Providers");

      const target = await manager.handover(source.id, { adapter: "neu", model: "m1", prompt: draft.prompt }, "tester");
      expect(target).toMatchObject({ adapter: "neu", model: "m1", project: dir });
      expect(target.id).not.toBe(source.id);

      const out = (await manager.tail(source.id, 0)).find((e) => (e.payload as { kind?: string }).kind === "session.handover_out");
      expect(out?.payload).toMatchObject({ toSessionId: target.id, adapter: "neu" });
      const inn = (await manager.tail(target.id, 0)).find((e) => (e.payload as { kind?: string }).kind === "session.handover_in");
      expect(inn?.payload).toMatchObject({ fromSessionId: source.id, adapter: "alt" });
      expect((await manager.tail(target.id, 0)).some((e) => e.type === "user" && String(e.summary).includes("Aufgabe X"))).toBe(true);

      // 2026-11-12: die Quelle pausiert sauber (manuell) — kein doppeltes
      // Weiterlaufen und Doppelkosten, während das Ziel arbeitet.
      expect(manager.get(source.id)?.status).toBe("parked");
      expect(manager.get(source.id)?.parkReason).toBe("manual");
      expect(manager.get(target.id)?.status).not.toBe("parked");

      await expect(manager.handover(source.id, { adapter: "neu", prompt: "" })).rejects.toThrow(/1–3500/);
      await expect(manager.handover(source.id, { adapter: "gibt-es-nicht", prompt: "x" })).rejects.toThrow();
      await expect(manager.handoverDraft("unbekannt")).rejects.toThrow(/unknown session/);
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("ADR-0133: eine Quelle, die mit der Übergabe endet, wird vor dem Start des Ziels gestoppt", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-handover-dark-"));
    const order: string[] = [];
    const dark: ResumableAdapter = { ...quiet("alt"), endsOnHandover: async () => true, stop: async () => void order.push("Quelle gestoppt") };
    const next: Adapter = { ...quiet("neu"), start: async (spec, ctx) => { order.push("Ziel gestartet"); return quiet("neu").start(spec, ctx); } };
    const registry = new AdapterRegistry();
    registry.register("alt", () => dark);
    registry.register("neu", () => next);
    const manager = createSessionManager({
                                         db: new HubDatabase(":memory:"),
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       });
    try {
      const source = await manager.create({ adapter: "alt", project: dir, prompt: "Dark" });
      await manager.handover(source.id, { adapter: "neu", prompt: "Übernimm" });
      expect(order).toEqual(["Quelle gestoppt", "Ziel gestartet"]);
      expect(manager.get(source.id)?.status).toBe("stopped");
    } finally {
      await manager.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("BUG-0149: Cursor-Kontingent beendet den Zug als Fehler und die Quelle lässt sich übergeben", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-handover-quota-"));
    const quota: Adapter = {
      ...quiet("alt"),
      async start(_spec, ctx) {
        ctx.emit({
          type: "system",
          summary: "cursor: Usage-Limit erreicht (Cursor-Konto)",
          payload: {
            kind: "cursor.usage_limit",
            line: "ActionRequiredError: You've hit your usage limit for Opus Your usage limits will reset when your monthly cycle ends on 12/5/2026.",
          },
        });
        await ctx.spawnWorker(["sh", "-c", "exit 1"]);
        return { sessionId: ctx.sessionId };
      },
    };
    const registry = new AdapterRegistry();
    registry.register("alt", () => quota);
    registry.register("neu", () => quiet("neu"));
    const manager = createSessionManager({
                                         db: new HubDatabase(":memory:"),
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       });
    try {
      const source = await manager.create({ adapter: "alt", project: dir, prompt: "Galaxie fertigstellen" });
      for (let i = 0; i < 50 && manager.get(source.id)?.status !== "error"; i++) await new Promise((r) => setTimeout(r, 20));
      expect(manager.get(source.id)?.status).toBe("error");
      const draft = await manager.handoverDraft(source.id);
      expect(draft.reason).toMatchObject({ category: "quota", title: "Kontingent erschöpft (Opus)" });
      expect(draft.prompt).toContain("Grund: Kontingent erschöpft (Opus)");
      const target = await manager.handover(source.id, { adapter: "neu", prompt: draft.prompt }, "tester");
      expect(target.adapter).toBe("neu");
      expect(manager.get(source.id)?.status).toBe("parked");
      expect(manager.get(source.id)?.parkReason).toBe("manual");
    } finally {
      await manager.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });

  it("BUG-0126: eine verlorene Provider-Session wird als Grund „session“ erkannt", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-handover-lost-"));
    let lost = false;
    const flaky: Adapter = {
      ...quiet("flaky"),
      async start(spec, ctx) {
        const resume = ((spec.args ?? {}) as { resumeSessionId?: unknown }).resumeSessionId;
        if (lost && resume === "native_weg") {
          ctx.emit({ type: "system", summary: "flaky: Start fehlgeschlagen", payload: { kind: "session.start_failed", error: "Resource not found: not found: native_weg" } });
          throw new Error("Resource not found: not found: native_weg");
        }
        ctx.emit({ type: "system", summary: "flaky · Session", payload: { kind: "acp.native_session", nativeSessionId: "native_weg" } });
        return { sessionId: ctx.sessionId };
      },
    };
    const registry = new AdapterRegistry();
    registry.register("flaky", () => flaky);
    const manager = createSessionManager({
                                         db: new HubDatabase(":memory:"),
                                         events: new EventStore(dir),
                                         adapters: registry,
                                         workers: new ProcessRunner(),
                                       });
    try {
      const source = await manager.create({ adapter: "flaky", project: dir, prompt: "Aufgabe Y" });
      await manager.stop(source.id, "tester");
      lost = true;
      await manager.steer(source.id, { kind: "prompt", text: "Bitte setze die unterbrochene Arbeit fort." }, "jan-pixel");
      const draft = await manager.handoverDraft(source.id);
      expect(draft.reason).toMatchObject({ category: "session", title: "Provider-Session verloren" });
      expect(draft.prompt).toContain("Grund: Provider-Session verloren");
      expect(draft.prompt).toContain("Aufgabe Y");
    } finally {
      await manager.shutdown();
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});

/**
 * EPIC-P117 T117.13 (ADR-0155 §4): der manuelle Führungswechsel — derselbe Aufruf, aber mit
 * `program: "lead"` und Auftrags-ID. Die fünf Stufen des Wechsels sind T117.14; hier steht am Port
 * ein Zähler (`handover-lead.support.ts`): eine abgelehnte Übergabe ruft ihn nie, P21 nie überhaupt.
 */
describe("SessionManager.handover — manueller Führungswechsel (EPIC-P117 T117.13)", () => {
  const actor = "tester";
  const neu = { kind: "new", adapter: "haltbar", model: null } as const;

  it("T117.13/1 lehnt bei laufendem Zug ab: kein Stop, kein Parken, kein Port-Aufruf", async () => {
    const t = await leadSetup();
    try {
      const source = await t.worked("Baue die Suche um");
      await t.working(source);
      expect(t.sessions.get(source)?.status).toBe("working");
      await expect(t.lead(source, neu)).rejects.toThrow(/arbeitet noch/);
      expect(t.calls).toEqual([]);
      expect(t.stops).toEqual([]);
      expect(t.sessions.get(source)).toMatchObject({ status: "working", parkReason: null });
      expect((await t.kinds(source)).filter((kind) => kind.startsWith("session.lead_"))).toEqual([]);
      expect(t.sessions.list()).toHaveLength(1);
    } finally {
      await t.done();
    }
  });

  it("T117.13/2 lehnt bei nicht leerer Warteschlange ab — auch ohne laufenden Zug", async () => {
    const t = await leadSetup();
    try {
      const source = await t.quiet();
      await t.working(source);
      await t.sessions.steer(source, { kind: "prompt", text: "später" }, "jan", { queue: true });
      expect(await t.sessions.queued(source)).toHaveLength(1);
      await t.sessions.park(source, "jan");
      expect(t.sessions.get(source)?.status).toBe("parked");
      await expect(t.lead(source, neu)).rejects.toThrow(/Warteschlange/);
      expect(t.calls).toEqual([]);
      expect(await t.sessions.queued(source)).toHaveLength(1);
    } finally {
      await t.done();
    }
  });

  it("T117.13/3 ruft den Port genau einmal — manuell, ohne Providerfehler im Journal", async () => {
    const t = await leadSetup();
    try {
      const source = await t.worked("Baue die Suche um");
      expect(await t.kinds(source)).not.toContain("provider.error");
      await t.lead(source, { kind: "new", adapter: "haltbar", model: "m1" }, "Mach mit der Suche weiter");
      expect(t.calls).toEqual([
        { sourceId: source, request: { requestId: LEAD_REQUEST_ID, target: { kind: "new", adapter: "haltbar", model: "m1" }, prompt: "Mach mit der Suche weiter" }, actor },
      ]);
      // P21 läuft nicht mit: kein neues Ziel, keine geparkte Quelle, kein Übergabe-Ereignis.
      expect(t.sessions.list()).toHaveLength(1);
      expect(t.sessions.get(source)).toMatchObject({ status: "idle", parkReason: null });
      expect(await t.kinds(source)).not.toContain("session.handover_out");
    } finally {
      await t.done();
    }
  });

  it("T117.13/4 ist serialisiert mit Prompts: eine Übergabe wartet, bis ein Prompt in Zustellung fertig ist", async () => {
    const t = await leadSetup();
    try {
      const source = await t.quiet();
      const { ack: delivering } = await t.hold(source, "ersal");
      expect(t.pending(source)).toBe(1);
      // Der Ausgang der nebenher laufenden Übergabe wird geprüft, nicht als „unhandled“ gemeldet.
      const moving = t.lead(source, neu).then(
        () => null,
        (err: unknown) => err,
      );
      for (let i = 0; i < 5; i++) await new Promise<void>((resolve) => setImmediate(resolve));
      expect(t.calls).toEqual([]); // die Zustellung ist noch offen — die Übergabe hat gewartet
      t.accept(source);
      const [delivered, failed] = await Promise.all([delivering, moving]);
      expect(failed).toBeNull();
      expect(delivered.ok).toBe(true);
      expect(t.order).toEqual(["prompt", "lead"]);
      expect(t.calls).toHaveLength(1);
    } finally {
      await t.done();
    }
  });

  it("T117.13/5 ohne lead bleibt es P21: neue Session, Quelle geparkt — der Port wird nie gerufen", async () => {
    const t = await leadSetup();
    try {
      const source = await t.quiet();
      const target = await t.sessions.handover(source, { adapter: "haltbar", model: "m1", prompt: "Weiter geht es" }, actor);
      expect(target).toMatchObject({ adapter: "haltbar", model: "m1", handoverFrom: source });
      expect(t.sessions.get(source)).toMatchObject({ status: "parked", parkReason: "manual" });
      expect(t.calls).toEqual([]);
      expect(t.order).toEqual([]);
    } finally {
      await t.done();
    }
  });
});
