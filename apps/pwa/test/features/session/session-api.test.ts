import { appHttp } from "../../../src/shared/session/http.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function fakeStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

describe("session infrastructure api (T101.25)", () => {
  beforeEach(() => {
    fakeStorage({ "ancientvoid.token": "test-token" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("session() GETs /api/sessions/:id with auth", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ id: "s1", adapter: "claude", project: "/p", status: "idle" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { createSessionHttpClient } = await import("../../../src/features/session/infrastructure/api.ts");
    const client = createSessionHttpClient(appHttp);
    const rec = await client.session("s1");
    expect(rec.id).toBe("s1");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain("/api/sessions/s1");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer test-token");
  });

  it("eventBlob() GETs blob text by sha256 ref", async () => {
    const fetchMock = vi.fn(async () => new Response("full-payload", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const { createSessionHttpClient } = await import("../../../src/features/session/infrastructure/api.ts");
    const client = createSessionHttpClient(appHttp);
    const text = await client.eventBlob("s1", "sha256:abc");
    expect(text).toBe("full-payload");
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(String(url)).toContain("/api/sessions/s1/blobs/abc");
  });

  it("tail-cache load/save roundtrip", async () => {
    const store = fakeStorage();
    const { loadTail, saveTail } = await import("../../../src/features/session/infrastructure/tail-cache.ts");
    expect(loadTail("local", "s1")).toBeNull();
    saveTail("local", "s1", [
      { seq: 1, type: "user", summary: "hi", ts: "2026-01-01T00:00:00Z", payload: {}, blobRef: null, sessionId: "s1" },
    ]);
    const hit = loadTail("local", "s1");
    expect(hit?.events).toHaveLength(1);
    expect(hit?.events[0]?.summary).toBe("hi");
    expect([...store.keys()].some((k) => k.includes("ancientvoid.tail."))).toBe(true);
  });
});
