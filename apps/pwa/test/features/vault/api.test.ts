import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appHttp } from "../../../src/shared/session/http.ts";

function fakeStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
}

describe("vault infrastructure api (T101.15)", () => {
  beforeEach(() => {
    fakeStorage({ "ancientvoid.token": "test-token" });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("state() GETs /api/vault/state with auth", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ configured: false, root: null, label: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { createVaultHttpClient } = await import("../../../src/features/vault/infrastructure/api.ts");
    const client = createVaultHttpClient(appHttp);
    const state = await client.state();
    expect(state.configured).toBe(false);
    expect(fetchMock).toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain("/api/vault/state");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer test-token");
  });

  it("save() PUTs path, rev and body", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ path: "a.md", text: "hi", revision: "r2", bytes: 2 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { createVaultHttpClient } = await import("../../../src/features/vault/infrastructure/api.ts");
    const client = createVaultHttpClient(appHttp);
    await client.save("a.md", "hi", "r1");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain("/api/vault/file?path=a.md&rev=r1");
    expect(init.method).toBe("PUT");
    expect(init.body).toBe(JSON.stringify({ text: "hi" }));
  });
});
