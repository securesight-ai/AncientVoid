import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionHttpClient } from "../../../src/features/session/infrastructure/api.ts";
import { createSessionAwareApi } from "../../../src/features/session/infrastructure/session-api.ts";
import { appHttp } from "../../../src/shared/session/http.ts";

const sessionAwareApi = createSessionAwareApi(appHttp);

/**
 * T112.104 — die Aufrufe, die die Session-Fläche bisher aus HubApi (shared/api.ts) bezog,
 * leben im Session-Client: Pfade, Bodies und Fehlbehandlung unverändert, je Host.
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

const json = (body: unknown = {}, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function calls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.map((c) => [String(c[0]), c[1]?.method, c[1]?.body, (c[1]?.headers as Record<string, string> | undefined)?.authorization] as const);
}

describe("Session-HTTP eines Hosts (T112.104)", () => {
  beforeEach(() => {
    fakeStorage({ "ancientvoid.token": "test-token" });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test-1");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sessionAwareApi ist der Session-Client: genau die Aufrufe der Session-Fläche, kein ausgebreitetes HubApi", () => {
    // Ein neuer Endpunkt ist eine bewusste Entscheidung — die Liste hier nachziehen.
    expect(Object.keys(sessionAwareApi("peer")).sort()).toEqual([
      "adapterModels",
      "adapterUsage",
      "adapters",
      "applyToProject",
      "approvals",
      "attachment",
      "attachmentUrl",
      "codeMeta",
      "codeRawUrl",
      "createReviewNote",
      "createSession",
      "decideApproval",
      "decideApprovalBiometric",
      "deleteReviewNote",
      "deleteSession",
      "draft",
      "editQueued",
      "enhancePrompt",
      "eventBlob",
      "events",
      "fleet",
      "handover",
      "handoverDraft",
      "handoverLead",
      "handoverReclaim",
      "mainSyncApply",
      "mainSyncCheck",
      "previewReviewFeedback",
      "removeQueued",
      "repairSession",
      "requestBudgetTopUp",
      "resumeSession",
      "runEstimate",
      "saveDraft",
      "saveSessionArtifact",
      // EPIC-P117 T117.12: Zweitmeinung — lesen, vorschauen, senden, abbrechen.
      "secondOpinionAbort",
      "secondOpinionLinks",
      "secondOpinionPreview",
      "secondOpinionSend",
      "secondOpinionStand",
      "sendQueuedNow",
      "sendReviewFeedback",
      "session",
      "sessionDiff",
      "sessionDiffHunk",
      "sessionPc",
      "sessionQueue",
      "sessionReviews",
      "sessionTokens",
      "sessions",
      "setArchived",
      "setDone",
      "setReviewNoteStatus",
      "setSessionMeta",
      "shell",
      "shellStop",
      "steer",
      "stopSession",
      "suggestFocus",
      "toolImageBlobUrl",
      "updateReviewNote",
      "warmEvo",
      "webauthnAssertOptions",
      "webauthnRegisterOptions",
      "webauthnRegisterVerify",
      "webauthnStatus",
      "workplace",
      "workspacePreviewTicket",
      "workspaceProxyBase",
      "workspaceRetry",
      "workspaceServiceLogs",
      "workspaceStatus",
    ]);
  });

  it("Evo startet am eigenen Hub und reicht den Stream unverändert durch", async () => {
    const response = new Response('{"seconds":49}\n{"ready":true}\n');
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal("fetch", fetchMock);
    const api = createSessionHttpClient(appHttp);
    const { signal } = new AbortController();
    expect(await api.warmEvo("nemochonk-nano-95b-a7b", signal)).toBe(response);
    expect(calls(fetchMock)).toEqual([
      ["/api/inference/evo", "POST", '{"model":"nemochonk-nano-95b-a7b"}', "Bearer test-token"],
    ]);
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ signal }));
  });

  it("kein Vorladen über Fleet oder ersatzweise auf dem falschen Host", async () => {
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", fetchMock);
    const api = createSessionHttpClient(appHttp, "peer 1");
    expect(await api.warmEvo("gemma-4-12b", new AbortController().signal)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Flotte, Adapter, Anhänge und Code-Metadaten: GET mit Token im Header, auf dem Host", async () => {
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", fetchMock);
    const api = createSessionHttpClient(appHttp, "peer 1");
    await Promise.all([api.fleet(), api.adapters(), api.adapterModels("a/b"), api.adapterUsage("codex"), api.attachment("x 1"), api.codeMeta("session=s1", "pfad/a.ts")]);
    expect(calls(fetchMock)).toEqual([
      ["/api/hosts/peer%201/fleet", undefined, undefined, "Bearer test-token"],
      ["/api/hosts/peer%201/adapters", undefined, undefined, "Bearer test-token"],
      ["/api/hosts/peer%201/adapters/a%2Fb/models", undefined, undefined, "Bearer test-token"],
      ["/api/hosts/peer%201/adapters/codex/usage", undefined, undefined, "Bearer test-token"],
      ["/api/hosts/peer%201/attachments/x 1", undefined, undefined, "Bearer test-token"],
      ["/api/hosts/peer%201/code/meta?session=s1&path=pfad%2Fa.ts", undefined, undefined, "Bearer test-token"],
    ]);
  });

  it("enhancePrompt: POST mit Adapter, Projekt und Text", async () => {
    const fetchMock = vi.fn(async () => json({ enhanced: "besser" }));
    vi.stubGlobal("fetch", fetchMock);
    const api = createSessionHttpClient(appHttp);
    expect(await api.enhancePrompt("claude", "/p", "text")).toEqual({ enhanced: "besser" });
    expect(calls(fetchMock)).toEqual([["/api/prompt-enhance", "POST", JSON.stringify({ adapter: "claude", project: "/p", text: "text" }), "Bearer test-token"]]);
  });

  it("Hier weiterarbeiten: POST an derselben Route — neues Ziel als adapter/model, Rückkehr als target, Rückholen als lead reclaim (EPIC-P117 T117.15)", async () => {
    const fetchMock = vi.fn(async () => json({ requestId: "r", from: "s1", to: "s2", state: "arrived" }));
    vi.stubGlobal("fetch", fetchMock);
    const api = createSessionHttpClient(appHttp);
    const A = "b47a6c52-3d1e-4f7a-9b30-5c8e2d41a7f3";
    await api.handoverLead("s1", { requestId: A, target: { kind: "new", adapter: "claude", model: "opus" }, prompt: "weiter" });
    await api.handoverLead("s1", { requestId: A, target: { kind: "new", adapter: "claude", model: null }, prompt: "weiter" });
    await api.handoverLead("s1", { requestId: "c81d5f0a-1e2b-4c3d-9e8f-0a1b2c3d4e5f", target: { kind: "existing", sessionId: "s0" }, prompt: "zurück" });
    expect(await api.handoverReclaim("s1")).toEqual({ requestId: "r", from: "s1", to: "s2", state: "arrived" });
    expect(calls(fetchMock).map((c) => [c[0], c[1], c[2]])).toEqual([
      ["/api/sessions/s1/handover", "POST", JSON.stringify({ lead: true, requestId: A, prompt: "weiter", adapter: "claude", model: "opus" })],
      ["/api/sessions/s1/handover", "POST", JSON.stringify({ lead: true, requestId: A, prompt: "weiter", adapter: "claude" })],
      ["/api/sessions/s1/handover", "POST", JSON.stringify({ lead: true, requestId: "c81d5f0a-1e2b-4c3d-9e8f-0a1b2c3d4e5f", prompt: "zurück", target: { kind: "existing", sessionId: "s0" } })],
      ["/api/sessions/s1/handover", "POST", JSON.stringify({ lead: "reclaim" })],
    ]);
  });

  it("Objekt-URLs (Anhang, Code-Original, gelesenes Bild): roher fetch mit Token, Fehler mit Statuszahl", async () => {
    const fetchMock = vi.fn(async () => new Response(new Blob(["x"], { type: "image/png" })));
    vi.stubGlobal("fetch", fetchMock);
    const api = createSessionHttpClient(appHttp, "peer");
    expect(await api.attachmentUrl("a1")).toBe("blob:test-1");
    expect(await api.codeRawUrl("session=s1", "b.png", "abc")).toBe("blob:test-1");
    expect(await api.toolImageBlobUrl("session=s1", "b.png")).toBe("blob:test-1");
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual([
      "/api/hosts/peer/attachments/a1/content",
      "/api/hosts/peer/code/raw?session=s1&path=b.png&rev=abc",
      "/api/hosts/peer/code/raw?session=s1&path=b.png",
    ]);
    for (const c of fetchMock.mock.calls) expect((c[1]?.headers as Record<string, string>).authorization).toBe("Bearer test-token");

    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    await expect(api.attachmentUrl("a1")).rejects.toThrow("404");
    vi.stubGlobal("fetch", async () => new Response(null, { status: 409 }));
    // BUG-0204-Nachbar: die Datei hat sich zwischen Lesen und Holen geändert — ein Satz statt einer Zahl.
    await expect(api.codeRawUrl("session=s1", "b.png", "alt")).rejects.toThrow("Die Datei hat sich geändert — neu laden.");
  });

  it("Freigaben dieser Session: Lesen mit Filter, Entscheiden per POST", async () => {
    const fetchMock = vi.fn(async () => json([{ id: "r1" }]));
    vi.stubGlobal("fetch", fetchMock);
    const api = createSessionHttpClient(appHttp, "peer");
    expect(await api.approvals("pending")).toEqual([{ id: "r1" }]);
    expect(await api.approvals()).toEqual([{ id: "r1" }]);
    expect(await api.decideApproval("r1", "reject", "zu riskant", { q: "nein" })).toEqual([{ id: "r1" }]);
    await api.webauthnAssertOptions("r1");
    await api.decideApprovalBiometric("r1", "approve", { id: "x" });
    expect(calls(fetchMock).map((c) => [c[0], c[1], c[2]])).toEqual([
      ["/api/hosts/peer/approvals?status=pending", undefined, undefined],
      ["/api/hosts/peer/approvals", undefined, undefined],
      ["/api/hosts/peer/approvals/r1/decide", "POST", JSON.stringify({ decision: "reject", reason: "zu riskant", answers: { q: "nein" } })],
      ["/api/hosts/peer/approvals/r1/webauthn/assert-options", "POST", "{}"],
      ["/api/hosts/peer/approvals/r1/webauthn/decide", "POST", JSON.stringify({ decision: "approve", response: { id: "x" } })],
    ]);
  });

  it("eine hier entschiedene Freigabe zählt für das Erfolgssignal des Erststarts (EPIC-P57 T57.9)", async () => {
    const store = fakeStorage({ "ancientvoid.token": "test-token", "ancientvoid.firstRun": "armed" });
    vi.stubGlobal("fetch", async () => json({ id: "r1" }));
    const api = createSessionHttpClient(appHttp);
    await api.decideApproval("r1", "approve");
    expect(store.get("ancientvoid.firstRun")).toBe("signal");
    store.set("ancientvoid.firstRun", "armed");
    await api.decideApprovalBiometric("r1", "approve", {});
    expect(store.get("ancientvoid.firstRun")).toBe("signal");
    // Nur das Entscheiden, nicht das Lesen.
    store.set("ancientvoid.firstRun", "armed");
    await api.approvals("pending");
    expect(store.get("ancientvoid.firstRun")).toBe("armed");
  });

  it("Umgebung einer Session: Status, Logs, Retry und Preview-Ticket auf dem Host", async () => {
    const fetchMock = vi.fn(async () => json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    const api = createSessionHttpClient(appHttp, "peer");
    // Unverändert zur alten Routung: die Session-Id steht roh im Pfad, der Dienst kodiert.
    expect(api.workspaceProxyBase("s 1", "svc/x")).toBe("/api/hosts/peer/sessions/s 1/workspace/services/svc%2Fx/proxy");
    await Promise.all([api.workspaceStatus("s1"), api.workspaceServiceLogs("s1", "svc/x"), api.workspaceRetry("s1"), api.workspacePreviewTicket("s1", "svc/x")]);
    expect(calls(fetchMock).map((c) => [c[0], c[1], c[2]])).toEqual([
      ["/api/hosts/peer/sessions/s1/workspace", undefined, undefined],
      ["/api/hosts/peer/sessions/s1/workspace/services/svc%2Fx/logs", undefined, undefined],
      ["/api/hosts/peer/sessions/s1/workspace/retry", "POST", "{}"],
      ["/api/hosts/peer/sessions/s1/workspace/services/svc%2Fx/preview-ticket", "POST", "{}"],
    ]);
  });
});
