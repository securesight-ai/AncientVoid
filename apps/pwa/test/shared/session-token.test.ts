import { afterEach, describe, expect, it } from "vitest";

const data: Record<string, string> = Object.create(null);
const localStorageMock = {
  getItem: (k: string) => (k in data ? data[k]! : null),
  setItem: (k: string, v: string) => {
    data[k] = String(v);
  },
  removeItem: (k: string) => {
    delete data[k];
  },
  clear: () => {
    for (const k of Object.keys(data)) delete data[k];
  },
  key: (i: number) => Object.keys(data)[i] ?? null,
  get length() {
    return Object.keys(data).length;
  },
};
// Object.keys(localStorage) must list stored keys (wie Storage im Browser).
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: new Proxy(localStorageMock, {
    ownKeys: () => Reflect.ownKeys(data),
    getOwnPropertyDescriptor: (_t, prop) =>
      Object.prototype.hasOwnProperty.call(data, prop)
        ? { configurable: true, enumerable: true, value: data[prop as string], writable: true }
        : Reflect.getOwnPropertyDescriptor(localStorageMock, prop),
    get: (t, prop, receiver) => {
      if (prop in t) return Reflect.get(t, prop, receiver);
      return data[prop as string];
    },
  }),
});
Object.defineProperty(globalThis, "caches", {
  configurable: true,
  value: { delete: async () => true },
});

const { getToken, setToken } = await import("../../src/_p101_extract/session/token.ts");
const { clientId, steerRejectText } = await import("../../src/_p101_extract/session/device.ts");

describe("shared/session token + device lease (P101 T101.10)", () => {
  afterEach(() => {
    for (const k of Object.keys(data)) delete data[k];
  });

  it("speichert und liest das Token", () => {
    expect(getToken()).toBe("");
    setToken("abc");
    expect(getToken()).toBe("abc");
  });

  it("löscht Drafts bei Tokenwechsel", () => {
    data["ancientvoid.draft.s1"] = "x";
    data["ancientvoid.token"] = "old";
    setToken("new");
    expect(data["ancientvoid.draft.s1"]).toBeUndefined();
    expect(getToken()).toBe("new");
  });

  it("vergibt eine stabile Geräte-Id (Lease)", () => {
    const a = clientId();
    const b = clientId();
    expect(a).toBe(b);
    expect(a.length).toBeGreaterThan(8);
  });

  it("übersetzt writer-lease-Ablehnung", () => {
    expect(steerRejectText("writer lease held")).toMatch(/anderes Gerät/i);
  });
});
