import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { basicFeatures, PLAN_RULE, SESSION_RULES, SESSION_RULES_DELIVERED, SESSION_RULES_VERSION, type Adapter, type AdapterContext } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { createSessionManager } from "../../support/session-manager.ts";
import { hubApprovals } from "../../support/approvals-hub.ts";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Ein Hub mit aufzeichnendem Adapter; `boot` startet ihn auf denselben Daten neu. */
async function setup({ enabled = true, native = false, approvals = false, learning = false, reviewSkill = undefined as string | undefined, planGuide = undefined as string | undefined } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "p114-rules-"));
  const learningLoop = learning
    ? (project: string) => ({
        global: join(dir, "global-learning.md"),
        project: join(project, "docs", "learning-loop.md"),
        globalExists: true,
        projectExists: false,
      })
    : undefined;
  cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const received: string[] = [];
  const behavior = { accept: true, during: async () => {} };
  let ctx!: AdapterContext;
  const adapter: Adapter = {
    id: "rec",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: native ? "native" : "none", features: basicFeatures() }),
    start: async (spec, context) => {
      ctx = context;
      received.push(spec.prompt ?? "");
      if (native) context.emit({ type: "system", summary: "nativ", payload: { kind: "rec.native_session", nativeSessionId: "n-1" } });
      return { sessionId: context.sessionId };
    },
    steer: async (_handle, input, context) => {
      ctx = context;
      if (input.kind === "prompt") received.push(input.text);
      await behavior.during();
      return behavior.accept ? { ok: true } : { ok: false, detail: "abgelehnt" };
    },
    status: async () => ({ state: "healthy" }),
    stop: async () => {},
  };
  const boot = () => {
    const registry = new AdapterRegistry();
    registry.register("rec", () => adapter);
    const db = new HubDatabase(join(dir, "hub.db"));
    const store = new EventStore(dir);
    const gate = approvals ? hubApprovals(db).approvals : undefined;
    const sessions = createSessionManager({
      db, events: store, adapters: registry, workers: new ProcessRunner(),
      ...(gate ? { approvals: gate } : {}),
      sessionRules: { enabled, settings: new SettingsStore(db), ...(reviewSkill ? { reviewSkill } : {}), ...(planGuide ? { planGuide } : {}) },
      ...(learningLoop ? { learningLoop } : {}),
    });
    let open = true;
    const close = async () => {
      if (!open) return;
      open = false;
      await sessions.shutdown();
      db.close();
    };
    cleanups.push(close);
    return { sessions, store, close, gate };
  };
  const compact = (payload: Record<string, unknown> = {}) =>
    ctx.emit({ type: "system", summary: "verdichtet", payload: { kind: "rec.compaction_end", ...payload } });
  return { dir, received, behavior, boot, compact, learningLoop };
}

type Hub = ReturnType<Awaited<ReturnType<typeof setup>>["boot"]>;
const create = (hub: Hub, project: string, prompt?: string) =>
  hub.sessions.create({ adapter: "rec", project, workspaceMode: "direct", confirmSharedFolder: true, ...(prompt ? { prompt } : {}) });
const say = (hub: Hub, id: string, text: string) => hub.sessions.steer(id, { kind: "prompt", text });
const delivered = async (hub: Hub, id: string) =>
  (await hub.sessions.tail(id, 0)).filter((e) => e.payload.kind === SESSION_RULES_DELIVERED).map((e) => e.payload);
const hasRules = (text: string | undefined) => Boolean(text?.includes(SESSION_RULES[0]));
const hasPlan = (text: string | undefined) => Boolean(text?.includes(PLAN_RULE));

describe("To-do-Liste gilt immer (ADR-0180)", () => {
  it("steht bei ausgeschalteten Regeln einmal je Kontext in der Nachricht, die Regelliste nicht", async () => {
    const t = await setup({ enabled: false });
    const hub = t.boot();
    const { id } = await create(hub, t.dir, "a");
    await say(hub, id, "b");
    t.compact();
    await say(hub, id, "c");
    expect(t.received.map(hasPlan)).toEqual([true, false, true]);
    expect(t.received.some(hasRules)).toBe(false);
    expect(await delivered(hub, id)).toEqual([expect.objectContaining({ rules: false, plan: true, reason: "start" }), expect.objectContaining({ plan: true, reason: "compaction" })]);
  });

  it("setzt der Anbieter nativ fort, kommt sie samt Learning-Loop nach dem Hub-Neustart nicht doppelt (K7)", async () => {
    const t = await setup({ enabled: false, native: true, learning: true });
    const first = t.boot();
    const { id } = await create(first, t.dir, "a");
    await first.sessions.stop(id);
    await first.store.flush();
    await first.close();
    const second = t.boot();
    await second.sessions.recoverAll();
    expect((await say(second, id, "b")).ok).toBe(true);
    expect(hasPlan(t.received[0])).toBe(true);
    expect(t.received[1]).toBe("b");
  });
});

describe("Planvorgabe zustellen (ADR-0192)", () => {
  const planGuide = "/hub/.claude/skills/plan-vor-code/SKILL.md";
  const names = (text: string | undefined) => Boolean(text?.includes(planGuide));

  it("steht bei ausgeschalteten Regeln einmal je Kontext in der Nachricht, nach dem Verdichten wieder", async () => {
    const t = await setup({ enabled: false, planGuide });
    const hub = t.boot();
    const { id } = await create(hub, t.dir, "a");
    await say(hub, id, "b");
    t.compact();
    await say(hub, id, "c");
    expect(t.received.map(names)).toEqual([true, false, true]);
    expect((await delivered(hub, id))[0]).toMatchObject({ planGuide });
  });

  it("kommt nach dem Hub-Neustart nicht doppelt (K7) und fehlt ohne Anleitung ganz", async () => {
    const t = await setup({ enabled: false, native: true, planGuide });
    const first = t.boot();
    const { id } = await create(first, t.dir, "a");
    await first.sessions.stop(id);
    await first.store.flush();
    await first.close();
    const second = t.boot();
    await second.sessions.recoverAll();
    expect((await say(second, id, "b")).ok).toBe(true);
    expect(names(t.received[0])).toBe(true);
    expect(t.received[1]).toBe("b");

    const ohne = await setup({ enabled: false });
    await create(ohne.boot(), ohne.dir, "a");
    expect(ohne.received[0]).not.toContain("Plan vor Code");
  });
});

describe("Review-Angebot zustellen (ADR-0190)", () => {
  const reviewSkill = "/hub/abschluss-review/SKILL.md";
  const names = (text: string | undefined) => Boolean(text?.includes(reviewSkill));

  it("steht bei ausgeschalteten Regeln einmal je Kontext in der Nachricht, nach dem Verdichten wieder", async () => {
    const t = await setup({ enabled: false, reviewSkill });
    const hub = t.boot();
    const { id } = await create(hub, t.dir, "a");
    await say(hub, id, "b");
    t.compact();
    await say(hub, id, "c");
    expect(t.received.map(names)).toEqual([true, false, true]);
    expect((await delivered(hub, id))[0]).toMatchObject({ review: reviewSkill });
  });

  it("kommt nach dem Hub-Neustart nicht doppelt (K7) und fehlt ohne Anleitung ganz", async () => {
    const t = await setup({ enabled: false, native: true, reviewSkill });
    const first = t.boot();
    const { id } = await create(first, t.dir, "a");
    await first.sessions.stop(id);
    await first.store.flush();
    await first.close();
    const second = t.boot();
    await second.sessions.recoverAll();
    expect((await say(second, id, "b")).ok).toBe(true);
    expect(names(t.received[0])).toBe(true);
    expect(t.received[1]).toBe("b");

    const ohne = await setup({ enabled: false });
    await create(ohne.boot(), ohne.dir, "a");
    expect(ohne.received[0]).not.toContain("Review:");
  });
});

describe("Learning-Loop zustellen (EPIC-P130)", () => {
  it("nennt globale und projektindividuelle Loop auch ohne Sitzungsregeln, getrennt je Projekt", async () => {
    const secondDir = await mkdtemp(join(tmpdir(), "p130-project-"));
    cleanups.push(() => rm(secondDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
    const t = await setup({ enabled: false, learning: true });
    const hub = t.boot();
    const first = await create(hub, t.dir, "erste Aufgabe");
    await say(hub, first.id, "weitere");
    const second = await create(hub, secondDir, "anderes Projekt");
    expect(second.id).toBeTruthy();
    expect(t.received[0]).toContain(`Lies zuerst \`${join(t.dir, "global-learning.md")}\``);
    expect(t.received[0]).toContain(join(t.dir, "docs", "learning-loop.md"));
    expect(t.received[0]).toContain("Fehlt eine Datei");
    expect(t.received[2]).toContain(join(secondDir, "docs", "learning-loop.md"));
    expect(t.received[2]).not.toContain(join(t.dir, "docs", "learning-loop.md"));
    expect(await delivered(hub, first.id)).toEqual([expect.objectContaining({
      version: SESSION_RULES_VERSION,
      rules: false,
      progressFile: null,
      learning: { global: join(t.dir, "global-learning.md"), project: join(t.dir, "docs", "learning-loop.md"), globalExists: true, projectExists: false },
      reason: "start",
    })]);
  });
});

describe("Sitzungsregeln zustellen (EPIC-P114, ADR-0153)", () => {
  it("einmal beim Start, nicht im Nutzerereignis (AC-P114-3)", async () => {
    const t = await setup();
    const hub = t.boot();
    const { id } = await create(hub, t.dir, "Erster");
    await say(hub, id, "Zweiter");
    expect(t.received[0]).toMatch(/^Erster\n\n\[AncientVoid\] Regeln/);
    expect(t.received[1]).toBe("Zweiter");
    expect(await delivered(hub, id)).toEqual([expect.objectContaining({ version: SESSION_RULES_VERSION, rules: true, progressFile: null, reason: "start" })]);
    const prompts = (await hub.sessions.tail(id, 0)).filter((e) => e.type === "user");
    expect(prompts).toHaveLength(2);
    expect(JSON.stringify(prompts)).not.toContain("[AncientVoid]");
  });

  it("nach erfolgreicher Verdichtung genau einmal erneut, nach gescheiterter nicht (AC-P114-3)", async () => {
    const t = await setup();
    const hub = t.boot();
    const { id } = await create(hub, t.dir, "a");
    t.compact({ success: false });
    await say(hub, id, "b");
    t.compact();
    await say(hub, id, "c");
    await say(hub, id, "d");
    expect(t.received.map(hasRules)).toEqual([true, false, true, false]);
    expect((await delivered(hub, id)).map((p) => p.reason)).toEqual(["start", "compaction"]);
  });

  it("verdichtet der Anbieter während der Übergabe, kommt der Text noch einmal", async () => {
    const t = await setup();
    const hub = t.boot();
    const { id } = await create(hub, t.dir, "a");
    t.compact();
    t.behavior.during = async () => {
      t.compact();
      const ends = async () => (await hub.sessions.tail(id, 0)).filter((e) => e.payload.kind === "rec.compaction_end").length;
      await vi.waitFor(async () => expect(await ends()).toBe(2));
    };
    await say(hub, id, "b");
    t.behavior.during = async () => {};
    await say(hub, id, "c");
    expect(t.received.map(hasRules)).toEqual([true, true, true]);
  });

  it("lehnt der Adapter ab, gilt nichts als zugestellt", async () => {
    const t = await setup();
    const hub = t.boot();
    const { id } = await create(hub, t.dir);
    t.behavior.accept = false;
    await say(hub, id, "a");
    expect(await delivered(hub, id)).toEqual([]);
    t.behavior.accept = true;
    await say(hub, id, "b");
    await say(hub, id, "c");
    expect(t.received.slice(1).map(hasRules)).toEqual([true, true, false]);
  });

  it("Slash-Befehle bleiben unverändert, die nächste Nachricht trägt die Regeln", async () => {
    const t = await setup();
    const hub = t.boot();
    const { id } = await create(hub, t.dir);
    await say(hub, id, "/befehl");
    await say(hub, id, "a");
    expect(t.received.slice(0, 2)).toEqual(["", "/befehl"]);
    expect(hasRules(t.received[2])).toBe(true);
  });

  it("eine freigegebene Nachricht trägt die Regeln ebenfalls", async () => {
    const t = await setup({ approvals: true });
    const hub = t.boot();
    const { id } = await create(hub, t.dir);
    const ack = await say(hub, id, "Nur mit Freigabe");
    const approvalId = /pending approval (\S+)/.exec(ack.detail ?? "")![1]!;
    hub.gate!.decide(approvalId, "approve", "raw-token", "pc");
    expect((await hub.sessions.applyApprovedSteer(approvalId, "pc")).ok).toBe(true);
    expect(t.received.at(-1)).toMatch(/^Nur mit Freigabe\n\n\[AncientVoid\] Regeln/);
  });

  it.each([
    { native: true, again: false, name: "setzt der Anbieter nativ fort, kommt nach dem Hub-Neustart nichts doppelt" },
    { native: false, again: true, name: "beginnt der Anbieter neu, kommen die Regeln wieder" },
  ])("$name (AC-P114-4, K7)", async ({ native, again }) => {
    const t = await setup({ native });
    const first = t.boot();
    const { id } = await create(first, t.dir, "a");
    await first.sessions.stop(id);
    await first.store.flush();
    await first.close();
    const second = t.boot();
    await second.sessions.recoverAll();
    expect((await say(second, id, "b")).ok).toBe(true);
    expect(t.received).toHaveLength(2);
    expect(hasRules(t.received[1])).toBe(again);
  });

  it("Fortschrittsdatei gilt je Projekt, auch ohne Regeln; Abschalten wird einmal gemeldet (AC-P114-5)", async () => {
    const t = await setup({ enabled: false });
    const hub = t.boot();
    const { id } = await create(hub, t.dir, "a");
    hub.sessions.rules.setProjects({ [t.dir]: { enabled: true, path: "docs/stand.md" }, "/anderes": { enabled: true, path: "X.md" } });
    await say(hub, id, "b");
    await say(hub, id, "c");
    hub.sessions.rules.setProjects({ [t.dir]: { enabled: false, path: "docs/stand.md" } });
    await say(hub, id, "d");
    await say(hub, id, "e");
    expect(t.received[0]).not.toContain("docs/stand.md");
    expect(t.received[1]).toContain("`docs/stand.md`");
    expect(hasRules(t.received[1])).toBe(false);
    expect(t.received[2]).toBe("c");
    expect(t.received[3]).toContain("nicht mehr");
    expect(t.received[4]).toBe("e");
  });

  it("ein beschädigter Speichereintrag gilt nicht und wird genannt", async () => {
    const t = await setup({ enabled: false });
    const hub = t.boot();
    const values = new Map([["sessionRules.progressFiles", JSON.stringify({ "/a": { enabled: true, path: "../x" }, "/b": { enabled: true, path: "b.md" } })]]);
    const { SessionRules } = await import("../../../src/features/sessions/application/session-rules.ts");
    const rules = new SessionRules({
      options: { enabled: false, settings: { get: (k) => values.get(k) ?? null, set: (k, v) => void values.set(k, v) } },
      planReport: () => false, replay: async () => [], emit: async () => {}, warn: () => {},
    });
    expect(rules.view()).toMatchObject({ projects: { "/b": { enabled: true, path: "b.md" } }, invalid: ["/a"] });
    values.set("sessionRules.progressFiles", "{kaputt");
    expect(rules.view()).toMatchObject({ projects: {}, invalid: ["*"] });
    expect(hub.sessions.rules.view()).toMatchObject({ enabled: false, invalid: [] });
  });
});
