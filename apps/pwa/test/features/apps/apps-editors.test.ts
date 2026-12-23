import { describe, expect, it } from "vitest";
import { createEditorIndex } from "../../../src/features/apps/application/editors.ts";

/** EPIC-P115 T115.4: Eine App „läuft“, wenn ihre Seite irgendwo eingebunden ist oder ihr eigenes Fenster offen ist. */
const A = "3f2a9c1e-7b4d-4e6a-9f10-2c8d5b7a1e90";
const B = "4c9e3d81-0d5a-4b26-9f58-2e4d0c7b1f33";

describe("laufende Editoren einer App", () => {
  it("ein offenes Fenster oder eine eingebundene Seite heißt: die App läuft", () => {
    const windows: Record<string, string> = {};
    const editors = createEditorIndex((appId) => windows[appId] ?? null);
    expect(editors.isRunning(A)).toBe(false);
    windows[A] = "w1";
    expect(editors.isRunning(A)).toBe(true);
    expect(editors.isRunning(B)).toBe(false);
    delete windows[A];
    expect(editors.isRunning(A)).toBe(false);
    const release = editors.claim(A);
    expect(editors.isRunning(A)).toBe(true);
    release();
    expect(editors.isRunning(A)).toBe(false);
  });

  it("zwei Stellen binden dieselbe App ein: erst die letzte Freigabe beendet den Editor", () => {
    const editors = createEditorIndex(() => null);
    const first = editors.claim(A);
    const second = editors.claim(A);
    first();
    expect(editors.isRunning(A)).toBe(true);
    second();
    expect(editors.isRunning(A)).toBe(false);
  });
});
