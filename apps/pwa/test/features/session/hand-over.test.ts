import { afterEach, describe, expect, it, vi } from "vitest";
import { takeHandOver } from "../../../src/features/session/infrastructure/hand-over.ts";
import { handOver } from "../../../src/features/media/infrastructure/hand-over.ts";

/**
 * T112.104 — die Leseseite der Medien-Übergabe (aus shared/media.ts in die Session).
 * Vertrag mit dem Medien-Feature ist der sessionStorage-Schlüssel; media.spec.ts prüft den Weg.
 */

function fakeSessionStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

const attachments = [{ id: "a1", name: "shot.png", mimeType: "image/png", bytes: 3, kind: "image" as const, createdAt: "2026-12-14T00:00:00Z", extraction: { status: "none" as const, method: null, chars: 0, error: null } }];

afterEach(() => vi.unstubAllGlobals());

describe("takeHandOver — ein Ergebnis geht genau einmal an sein Ziel", () => {
  it("ohne Eintrag: leer", () => {
    fakeSessionStorage();
    expect(takeHandOver("new")).toEqual([]);
  });

  it("für ein anderes Ziel bleibt die Übergabe liegen", () => {
    const store = fakeSessionStorage({ "ancientvoid.pendingAttachments": JSON.stringify({ target: "s1", attachments }) });
    expect(takeHandOver("new")).toEqual([]);
    expect(store.has("ancientvoid.pendingAttachments")).toBe(true);
  });

  it("für das eigene Ziel: liefert und löscht — ein zweiter Aufruf bekommt nichts mehr", () => {
    fakeSessionStorage({ "ancientvoid.pendingAttachments": JSON.stringify({ target: "s1", attachments }) });
    expect(takeHandOver("s1")).toEqual(attachments);
    expect(takeHandOver("s1")).toEqual([]);
  });

  it("ein kaputter Eintrag ist keine Übergabe", () => {
    fakeSessionStorage({ "ancientvoid.pendingAttachments": "{kaputt" });
    expect(takeHandOver("s1")).toEqual([]);
  });

  it("liest, was das Medien-Feature ablegt — derselbe Schlüssel, dieselbe Form", () => {
    fakeSessionStorage();
    handOver("s1", { ...attachments[0]!, id: "a9" });
    expect(takeHandOver("s1").map((a) => a.id)).toEqual(["a9"]);
  });
});
