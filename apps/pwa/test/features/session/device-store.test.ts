import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** BUG-0405 — Gerätespeicher je Sitzung: Lesen legt nichts an, Leeren löscht, Tokenwechsel räumt alle drei Arten. */

function storage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    // Wie Storage im Browser: Object.keys(storage) listet die Schlüssel.
    api: new Proxy({}, {
      get: (_t, prop) =>
        prop === "getItem" ? (k: string) => store.get(k) ?? null
        : prop === "setItem" ? (k: string, v: string) => void store.set(k, v)
        : prop === "removeItem" ? (k: string) => void store.delete(k)
        : undefined,
      ownKeys: () => [...store.keys()],
      getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true, writable: true, value: undefined }),
    }) as unknown as Storage,
  };
}

const local = storage();
const session = storage();
// Dynamischer Import: der Storage-Stub muss vor dem Modul-Import stehen (ESM hoistet statische Imports).
const { sessionDeviceStore: device } = await import("../../../src/features/session/infrastructure/device-store.ts");
const { loadFilter } = await import("../../../src/features/session/infrastructure/event-filter.ts");
const { setToken } = await import("../../../src/shared/session/token.ts");

const keys = (prefix: string) => [...local.store.keys()].filter((k) => k.startsWith(prefix));

beforeEach(() => {
  vi.stubGlobal("localStorage", local.api);
  vi.stubGlobal("sessionStorage", session.api);
  vi.stubGlobal("caches", { delete: async () => true });
  local.store.clear();
  session.store.clear();
  local.store.set("ancientvoid.token", "alt");
});
afterEach(() => vi.unstubAllGlobals());

describe("session device-store (BUG-0405)", () => {
  it("reines Lesen von Entwurf, Statusnotiz und Ausgangskorb legt keinen Schlüssel an", () => {
    device.readDraft("ancientvoid.draft.s1");
    device.readStatusNote("s1");
    expect(device.readReviewOutbox("s1")).toEqual([]);
    expect([...local.store.keys()]).toEqual(["ancientvoid.token"]);
  });

  it("ein leerer Ausgangskorb löscht den Schlüssel", () => {
    device.writeReviewOutbox("s1", [{ id: "e1", kind: "status", noteId: "n1", status: "open", queuedAt: "2026-12-16T00:00:00.000Z" }]);
    expect(keys("av-review-outbox-")).toEqual(["av-review-outbox-s1"]);
    device.writeReviewOutbox("s1", []);
    expect(keys("av-review-outbox-")).toEqual([]);
    expect(device.readReviewOutbox("s1")).toEqual([]);
  });

  it("30 geleerte Sitzungen hinterlassen je Art höchstens die nicht geleerten Einträge", () => {
    const ids = Array.from({ length: 30 }, (_, i) => `s${i}`);
    const draft = { text: "x", attachmentIds: [], revision: 0, dirty: false };
    for (const id of ids) {
      device.writeDraft(`ancientvoid.draft.${id}`, draft);
      device.writeStatusNote(id, "Notiz");
      device.writeReviewOutbox(id, [{ id: "e", kind: "status", noteId: "n", status: "open", queuedAt: "2026-12-16T00:00:00.000Z" }]);
    }
    expect(keys("ancientvoid.draft.")).toHaveLength(30);
    expect(keys("ancientvoid.status-note.")).toHaveLength(30);
    expect(keys("av-review-outbox-")).toHaveLength(30);
    for (const id of ids) {
      device.writeDraft(`ancientvoid.draft.${id}`, { text: "", attachmentIds: [], revision: 0, dirty: false });
      device.writeStatusNote(id, "  ");
      device.writeReviewOutbox(id, []);
    }
    expect(keys("ancientvoid.draft.")).toEqual([]);
    expect(keys("ancientvoid.status-note.")).toEqual([]);
    expect(keys("av-review-outbox-")).toEqual([]);
  });

  it("Tokenwechsel räumt Entwurf, Statusnotiz und Ausgangskorb; Geräte-Einstellungen bleiben", () => {
    local.store.set("ancientvoid.draft.s1", "{}");
    local.store.set("ancientvoid.status-note.s1", "Notiz");
    local.store.set("av-review-outbox-s1", "[]");
    local.store.set("ancientvoid.tailScroll.s1", "5");
    local.store.set("ancientvoid.filter", "f");
    local.store.set("ancientvoid.controlsHidden", "1");
    setToken("neu");
    expect(keys("ancientvoid.draft.")).toEqual([]);
    expect(keys("ancientvoid.status-note.")).toEqual([]);
    expect(keys("av-review-outbox-")).toEqual([]);
    expect(keys("ancientvoid.tailScroll.")).toEqual([]);
    expect(local.store.get("ancientvoid.filter")).toBe("f");
    expect(local.store.get("ancientvoid.controlsHidden")).toBe("1");
    expect(local.store.get("ancientvoid.token")).toBe("neu");
  });

  it("dasselbe Token erneut setzen räumt nichts", () => {
    local.store.set("ancientvoid.status-note.s1", "Notiz");
    setToken("alt");
    expect(keys("ancientvoid.status-note.")).toEqual(["ancientvoid.status-note.s1"]);
  });

  it("die Chat-Stufe bleibt gespeichert; neue Kacheln öffnen für beide Chat-Stufen den Chat", () => {
    device.saveChatPreset("details");
    expect(device.loadChatPreset()).toBe("details");
    expect(loadFilter()).toBe("lesen");
    device.saveChatPreset("ueberwachen");
    expect(loadFilter()).toBe("ueberwachen");
  });
});
