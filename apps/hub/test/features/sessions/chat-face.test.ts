/**
 * Chat-Fassade: Gespräche starten in Alltagssprache.
 *
 * Bewiesen wird der Prompt, den der Adapter wirklich bekommt: ein Chat ohne
 * Werkstatt-Block (Regeln, Learning-Loop, Fortschrittsdatei, Plan-Meldung) und mit
 * der Alltags-Weisung; eine Arbeitssitzung im anderen Projekt behält beides.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { basicFeatures, chatFaceText, SESSION_RULES, type Adapter, type SessionRecord } from "@ancientvoid/contracts";
import { ProcessRunner } from "@ancientvoid/workers";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { chatFaceFor } from "../../../src/composition/chat-face.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SettingsStore } from "../../../src/features/sessions/infrastructure/settings-store.ts";
import { createSessionManager } from "../../support/session-manager.ts";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** Ein Hub mit aufzeichnendem Adapter; `chat` steht in der Config wie in `hub.config.json`. */
async function setup(chat = true, reviewSkill?: string) {
  const dir = await mkdtemp(join(tmpdir(), "chat-face-"));
  const chatDir = await mkdtemp(join(tmpdir(), "chat-face-projekt-"));
  const workDir = await mkdtemp(join(tmpdir(), "chat-face-arbeit-"));
  cleanups.push(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  cleanups.push(() => rm(chatDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  cleanups.push(() => rm(workDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const received: string[] = [];
  const adapter: Adapter = {
    id: "rec",
    version: "0.0.1",
    capabilities: () => ({ reasoning: false, tools: false, cost: false, steer: true, usage: false, nativeDiscovery: "none", nativeResume: "none", features: basicFeatures() }),
    start: async (spec) => { received.push(spec.prompt ?? ""); return { sessionId: "s" }; },
    steer: async (_handle, input) => { if (input.kind === "prompt") received.push(input.text); return { ok: true }; },
    status: async () => ({ state: "healthy" }),
    stop: async () => {},
  };
  const registry = new AdapterRegistry();
  registry.register("rec", () => adapter);
  const db = new HubDatabase(join(dir, "hub.db"));
  const sessions = createSessionManager({
    db,
    events: new EventStore(dir),
    adapters: registry,
    workers: new ProcessRunner(),
    sessionRules: { enabled: true, settings: new SettingsStore(db), ...(reviewSkill ? { reviewSkill } : {}) },
    learningLoop: (project) => ({ global: join(dir, "global-learning.md"), project: join(project, "docs", "learning-loop.md"), globalExists: true, projectExists: false }),
    ...(chat ? { chatFace: chatFaceFor({ enabled: true, project: chatDir }) } : {}),
  });
  cleanups.push(async () => { await sessions.shutdown(); db.close(); });
  return { dir, chatDir, workDir, received, sessions };
}

const create = (sessions: Awaited<ReturnType<typeof setup>>["sessions"], project: string, prompt: string) =>
  sessions.create({ adapter: "rec", project, workspaceMode: "direct", confirmSharedFolder: true, prompt });

describe("Chat-Fassade: Start in Alltagssprache", () => {
  it("ein Chat bekommt alle Vorgaben im Hintergrund, zuletzt die Weisung in Alltagssprache (ADR-0180)", async () => {
    const t = await setup();
    const chat = await create(t.sessions, t.chatDir, "Wie geht es meinem Garten?");
    const prompt = t.received[0]!;
    expect(prompt).toMatch(/^Wie geht es meinem Garten\?\n\n\[AncientVoid\] Die folgenden Vorgaben gelten im Hintergrund/);
    expect(prompt).toContain("Bei Begrüßung, Plauderei oder einer einfachen Frage lies nichts davon");
    for (const part of ["Learning-Loop: Lies zuerst", SESSION_RULES[0], "ist dein allererster Schritt die To-do-Liste"]) expect(prompt).toContain(part);
    expect(prompt.endsWith(chatFaceText())).toBe(true);
    // Die Vorgaben kommen einmal je Kontext, die Weisung bei jeder Frage.
    await t.sessions.steer(chat.id, { kind: "prompt", text: "Und jetzt?" });
    expect(t.received[1]).toBe(`Und jetzt?\n\n${chatFaceText()}`);
  });

  it("das Review-Angebot steht bei jeder Frage in der Weisung, nicht im Hintergrund-Block (ADR-0190)", async () => {
    const review = "/hub/abschluss-review/SKILL.md";
    const t = await setup(true, review);
    const chat = await create(t.sessions, t.chatDir, "Bau mir einen Rechner");
    await t.sessions.steer(chat.id, { kind: "prompt", text: "Prüf die Änderung noch einmal kritisch" });
    for (const prompt of t.received) {
      expect(prompt.endsWith(chatFaceText({ review }))).toBe(true);
      expect(prompt.split(review)).toHaveLength(2);
    }
    await create(t.sessions, t.workDir, "Repariere den Build");
    expect(t.received[2]).toContain("[AncientVoid] Review:");
  });

  it("erkannt wird das Projekt, nicht das Harness", () => {
    const isChat = chatFaceFor({ enabled: true, project: "/srv/chat" })!;
    const session = (adapter: string, project: string) => ({ adapter, project }) as SessionRecord;
    for (const adapter of ["freehand", "pi", "claude", "opencode"]) expect(isChat(session(adapter, "/srv/chat/"))).toBe(true);
    expect(isChat(session("freehand", "/srv/arbeit"))).toBe(false);
    expect(chatFaceFor({ enabled: false, project: "/srv/chat" })).toBeUndefined();
  });

  it("jede Frage bekommt die Weisung, eine Arbeitssitzung im anderen Projekt den Werkstatt-Block", async () => {
    const t = await setup();
    const chat = await create(t.sessions, t.chatDir, "erste Frage");
    await t.sessions.steer(chat.id, { kind: "prompt", text: "zweite Frage" });
    expect(t.received.filter((p) => p.includes(chatFaceText()))).toHaveLength(2);
    await create(t.sessions, t.workDir, "Repariere den Build");
    const work = t.received[t.received.length - 1]!;
    expect(work).not.toContain(chatFaceText());
    expect(work).toContain(SESSION_RULES[0]);
    expect(work).toContain("Learning-Loop");
  });

  it("ohne Chat in der Config bleibt jede Session unverändert", async () => {
    const t = await setup(false);
    await create(t.sessions, t.workDir, "Frage");
    expect(t.received[0]).not.toContain(chatFaceText());
    expect(t.received[0]).toContain(SESSION_RULES[0]);
  });
});
