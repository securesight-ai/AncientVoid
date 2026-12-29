/**
 * Chat-Fassade WP1: Das Chat-Profil ist eine Lese-Ansicht aus Config und Adapterverzeichnis.
 * Geprüft wird beides — die Regel selbst (ohne Hub) und die Route (mit Fastify-Attrappe).
 */
import { describe, expect, it } from "vitest";
import Fastify from "fastify";
import { checkChat, createChatFeature, registerChatRoutes } from "../../src/features/chat/index.ts";
import type { ChatAdapterInfo, ChatConfig } from "../../src/features/chat/index.ts";

const adapter: ChatAdapterInfo = {
  id: "claude-lokal",
  followUp: true,
  interrupt: true,
  images: false,
  files: true,
  defaultModel: "claude-strata",
};

const base = {
  adapters: [adapter],
  projectRoots: ["/home/person/repos"],
  projectIsGit: true,
};

const on: ChatConfig = { enabled: true, adapter: "claude-lokal", project: "/home/person/repos/chat", model: null };

describe("chat: Profil-Regeln (domain)", () => {
  it("ohne chat-Feld gibt es keinen Chat — und das ist kein Fehler", () => {
    expect(checkChat({ ...base, config: null })).toEqual({ ok: true, profile: { enabled: false } });
    expect(checkChat({ ...base, config: undefined })).toEqual({ ok: true, profile: { enabled: false } });
    expect(checkChat({ ...base, config: { enabled: false } })).toEqual({ ok: true, profile: { enabled: false } });
  });

  it("eingeschaltet liefert Adapter, Projekt, Modell und was der Adapter kann", () => {
    const result = checkChat({ ...base, config: on });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.profile).toEqual({
      enabled: true,
      adapter: "claude-lokal",
      project: "/home/person/repos/chat",
      model: "claude-strata",
      workspaceMode: "worktree",
      capabilities: { followUp: true, interrupt: true, images: false, files: true },
    });
  });

  it("ein gewähltes Modell schlägt das Standardmodell des Adapters", () => {
    const result = checkChat({ ...base, config: { ...on, model: "andere-fassung" } });
    expect(result.ok && result.profile.enabled === true && result.profile.model).toBe("andere-fassung");
  });

  it("jeder Einschalt-Fehler nennt einen Grund in einem Satz", () => {
    const cases: Array<[string, ChatConfig, boolean, string]> = [
      ["adapter fehlt", { enabled: true, project: "/home/person/repos/chat" }, true, "adapter fehlt"],
      ["adapter unbekannt", { enabled: true, adapter: "fremd", project: "/home/person/repos/chat" }, true, "ist nicht registriert"],
      ["adapter ohne Folgefragen", { ...on }, true, "keine Folgefragen"],
      ["projekt fehlt", { enabled: true, adapter: "claude-lokal" }, true, "chat.project fehlt"],
      ["projekt außerhalb der projectRoots", { ...on, project: "/tmp/chat" }, true, "außerhalb von projectRoots"],
      ["projekt ohne git", { ...on }, false, "ist kein Git-Ordner"],
    ];
    for (const [name, config, projectIsGit, needle] of cases) {
      const result = checkChat({ ...base, config, ...(name === "adapter ohne Folgefragen" ? { adapters: [{ ...adapter, followUp: false }] } : {}), projectIsGit });
      expect(result.ok, name).toBe(false);
      if (result.ok) continue;
      expect(result.reason, name).toContain(needle);
    }
  });
});

/** Die Messtabelle ist Pflicht-Port, für die Profil-Route aber gleichgültig. */
const ohneMessung = { prepare: () => ({ run: () => undefined, all: () => [] as Record<string, unknown>[] }) };

describe("chat: Route GET /api/chat/profile", () => {
  it("antwortet ausgeschaltet mit enabled:false (HTTP 200, kein 501)", async () => {
    const app = Fastify();
    registerChatRoutes(app, { chat: createChatFeature({ startupSources: [], db: ohneMessung, verdichtungsQuellen: { sessions: () => [], events: async () => [] }, profile: { enabled: false } }) });
    const res = await app.inject({ method: "GET", url: "/api/chat/profile" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ enabled: false });
    await app.close();
  });

  it("antwortet eingeschaltet mit dem Profil aus der Composition", async () => {
    const profile = checkChat({ ...base, config: on });
    if (!profile.ok) throw new Error(profile.reason);
    const app = Fastify();
    registerChatRoutes(app, { chat: createChatFeature({ startupSources: [], db: ohneMessung, verdichtungsQuellen: { sessions: () => [], events: async () => [] }, profile: profile.profile }) });
    const res = await app.inject({ method: "GET", url: "/api/chat/profile" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ enabled: true, adapter: "claude-lokal", workspaceMode: "worktree" });
    await app.close();
  });
});
