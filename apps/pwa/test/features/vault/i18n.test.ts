import { afterEach, describe, expect, it, vi } from "vitest";

function fakeStorage() {
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe("vault i18n (T101.15)", () => {
  it("tv resolves de and en catalogs via shared runtime", async () => {
    fakeStorage();
    const { setLanguageSetting } = await import("../../../src/shared/i18n/index.ts");
    const { tv } = await import("../../../src/features/vault/i18n.ts");
    setLanguageSetting("de");
    expect(tv("vault.create")).toBe("Anlegen");
    setLanguageSetting("en");
    expect(tv("vault.create")).toBe("Create");
  });
});
