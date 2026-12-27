import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hubApi, hostApi } from "../../src/app/api.ts";
import { setSelfHostId } from "../../src/shared/session/host.ts";

/**
 * T112.104 — app/api.ts trägt die HTTP, die app/ selbst tätigt, herausgelöst aus
 * shared/api.ts. createHubApi mit allen Endpunkten wird nicht kopiert: Die Menge ist
 * hier festgezurrt, damit ein neuer Aufruf eine bewusste Entscheidung bleibt.
 */

function fakeStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

const json = (body: unknown = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

function urls(fetchMock: ReturnType<typeof vi.fn>): string[] {
  return fetchMock.mock.calls.map((c) => String(c[0]));
}

function authHeaders(fetchMock: ReturnType<typeof vi.fn>): (string | undefined)[] {
  return fetchMock.mock.calls.map((c) => (c[1]?.headers as Record<string, string> | undefined)?.authorization);
}

describe("app/api.ts — die HTTP der App (T112.104)", () => {
  beforeEach(() => {
    fakeStorage({ "ancientvoid.token": "test-token" });
    setSelfHostId(null);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setSelfHostId(null);
  });

  it("stellt genau die Aufrufe bereit, die app/ tätigt oder Features übergibt — nicht das alte HubApi mit allem", () => {
    expect(Object.keys(hubApi).sort()).toEqual([
      "adapterModels",
      "adapterUsage",
      "adapters",
      "approvals",
      "enhancePrompt",
      "fleet",
      "fleetHello",
      "handover",
      "handoverDraft",
      "push",
      "pushSubscribe",
      "pushUnsubscribe",
      "repairSession",
      "session",
      "sessions",
      "steer",
    ]);
  });

  it("Lese-Aufrufe: GET auf dem eigenen Hub, Token im Header", async () => {
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", fetchMock);
    await Promise.all([
      hubApi.sessions(),
      hubApi.session("s 1"),
      hubApi.fleet(),
      hubApi.fleetHello(),
      hubApi.adapters(),
      hubApi.adapterModels("a/b"),
      hubApi.adapterUsage("codex"),
      hubApi.approvals("pending"),
      hubApi.approvals(),
      hubApi.push(),
    ]);
    expect(urls(fetchMock)).toEqual([
      "/api/sessions",
      "/api/sessions/s 1",
      "/api/fleet",
      "/api/fleet/hello",
      "/api/adapters",
      "/api/adapters/a%2Fb/models",
      "/api/adapters/codex/usage",
      "/api/approvals?status=pending",
      "/api/approvals",
      "/api/push",
    ]);
    for (const header of authHeaders(fetchMock)) expect(header).toBe("Bearer test-token");
  });

  it("hostApi leitet auf /api/hosts/<id>/… um; der eigene Host und „kein Host“ bleiben kurz", async () => {
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", fetchMock);
    expect(hostApi(null)).toBe(hubApi);
    expect(hostApi(undefined)).toBe(hubApi);
    expect(hostApi("partner"), "je Host derselbe Client").toBe(hostApi("partner"));
    expect(hostApi("partner")).not.toBe(hostApi("anderer"));
    await hostApi("peer 1").session("s1");
    await hostApi("peer 1").fleetHello();
    expect(urls(fetchMock)).toEqual(["/api/hosts/peer%201/sessions/s1", "/api/hosts/peer%201/fleet/hello"]);
    // EPIC-P6: die eigene, per fleetHello gelernte Id braucht keinen Umweg.
    setSelfHostId("self");
    expect(hostApi("self")).toBe(hubApi);
    expect(hostApi("peer 1")).not.toBe(hubApi);
  });

  it("Schreib-Aufrufe: POST bzw. DELETE mit JSON-Body und Token im Header", async () => {
    const fetchMock = vi.fn(async () => json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    await hubApi.enhancePrompt("claude", "/p", "text");
    await hubApi.handoverDraft("s1");
    await hubApi.handover("s1", { adapter: "codex", model: "m", prompt: "weiter" });
    await hubApi.repairSession("s1");
    await hubApi.pushSubscribe({ endpoint: "https://e", keys: { p256dh: "p", auth: "a" }, done: true });
    await hubApi.pushUnsubscribe("https://e");
    expect(fetchMock.mock.calls.map((c) => [String(c[0]), c[1]?.method, c[1]?.body])).toEqual([
      ["/api/prompt-enhance", "POST", JSON.stringify({ adapter: "claude", project: "/p", text: "text" })],
      ["/api/sessions/s1/handover", undefined, undefined],
      ["/api/sessions/s1/handover", "POST", JSON.stringify({ adapter: "codex", model: "m", prompt: "weiter" })],
      ["/api/sessions/s1/repair", "POST", "{}"],
      ["/api/push/subscriptions", "POST", JSON.stringify({ endpoint: "https://e", keys: { p256dh: "p", auth: "a" }, done: true })],
      ["/api/push/subscriptions", "DELETE", JSON.stringify({ endpoint: "https://e" })],
    ]);
    for (const header of authHeaders(fetchMock)) expect(header).toBe("Bearer test-token");
  });

  it("steer (Entwürfe): sendet Geräte- und Eingabe-Kennung, takeover nur auf Verlangen", async () => {
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      return json({ ok: true });
    });
    expect(await hubApi.steer("s1", { kind: "prompt", text: "a" }, "in-1")).toEqual({ ok: true });
    expect(await hubApi.steer("s1", { kind: "prompt", text: "a" }, "in-1", true)).toEqual({ ok: true });
    expect(bodies[0]).toMatchObject({ kind: "prompt", text: "a", inputId: "in-1" });
    expect(typeof bodies[0]?.clientId).toBe("string");
    expect(bodies[0]).not.toHaveProperty("takeover");
    expect(bodies[1]).toMatchObject({ inputId: "in-1", clientId: bodies[0]?.clientId, takeover: true });
  });

  it("steer: eine Abweisung und ein Validierungsfehler werden dasselbe Ack, Gehalten bleibt im Entwurf", async () => {
    vi.stubGlobal("fetch", async () => json({ ok: false, detail: "writer lease held" }));
    expect(await hubApi.steer("s1", { kind: "prompt", text: "a" })).toEqual({ ok: false, detail: "writer lease held" });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error: "text required" }), { status: 400 }));
    expect(await hubApi.steer("s1", { kind: "prompt", text: "" })).toEqual({ ok: false, detail: "text required" });
    // 428 (Secret-Hold ohne Freigabe): der Text bleibt im Composer; ein unbekannter Code
    // zeigt den Hub-Text unverändert, ohne Text die Statuszahl.
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ detail: "geheim" }), { status: 428 }));
    expect(await hubApi.steer("s1", { kind: "prompt", text: "a" })).toEqual({ ok: false, detail: "geheim" });
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ code: "t112_104_unbekannt" }), { status: 428 }));
    expect(await hubApi.steer("s1", { kind: "prompt", text: "a" })).toEqual({ ok: false, detail: "428" });
  });
});
