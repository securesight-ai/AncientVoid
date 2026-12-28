import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useFileEditor } = await import("../../../src/features/files/application/use-file-editor.ts");
const { indentOf, lineDiff } = await import("../../../src/features/files/domain/line-diff.ts");

vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
afterEach(() => vi.clearAllMocks());

async function open(draft: { text: string; revision: string } | null = null) {
  const disk = { text: "a\r\nb\r\n", revision: "r1" };
  const store = { draft };
  const api = {
    codeMeta: vi.fn(async () => ({ revision: disk.revision, encoding: "utf-8" })),
    codeRange: vi.fn(async () => ({ eof: true, text: disk.text })),
    saveText: vi.fn(async (_t: string, _p: string, revision: string) => {
      if (revision !== disk.revision) throw Object.assign(new Error("geändert"), { status: 409 });
    }),
  };
  const format = vi.fn(async (_t: string, _p: string, text: string, _base: string): Promise<Record<string, unknown>> => ({ state: "unsupported", text: null, applyOnSave: false, tool: null, error: null, sent: text }));
  Object.assign(api, { formatText: format, diagnosticsSetTrust: vi.fn(async () => ({ trusted: true })) });
  const drafts = { read: () => store.draft, write: (_: string, next: typeof draft) => { store.draft = next; } };
  const onSaved = vi.fn();
  const view = renderHook(() => useFileEditor(api as never, drafts, "session=s", "a.txt", { revision: "r1", encoding: "utf-8" } as never, true, onSaved));
  await settle();
  view.rerender();
  return { disk, store, api, format, onSaved, view };
}

describe("useFileEditor", () => {
  it("speichert auf der gelesenen Revision und räumt den Entwurf", async () => {
    const s = await open();
    s.view.result.setText("a\nc\n");
    s.view.rerender();
    expect(s.store.draft).toEqual({ text: "a\nc\n", revision: "r1" });
    await s.view.result.save();
    expect(s.api.saveText).toHaveBeenCalledWith("session=s", "a.txt", "r1", "a\nc\n");
    expect(s.onSaved).toHaveBeenCalled();
    expect(s.store.draft).toBeNull();
  });

  it("externe Änderung: beide Fassungen bleiben, gespeichert wird erst nach der Wahl (AC-P128-4)", async () => {
    const s = await open();
    s.view.result.setText("meins");
    s.view.rerender();
    Object.assign(s.disk, { text: "fremd", revision: "r2" });
    await s.view.result.save();
    s.view.rerender();
    expect(s.view.result).toMatchObject({ conflict: true, text: "meins", original: "fremd" });
    await s.view.result.save();
    expect(s.api.saveText).toHaveBeenCalledTimes(1);
    s.view.result.keepMine();
    s.view.rerender();
    await s.view.result.save();
    expect(s.api.saveText).toHaveBeenLastCalledWith("session=s", "a.txt", "r2", "meins");
    expect(s.onSaved).toHaveBeenCalled();
  });

  it("saubere Datei bleibt beim Speichern sauber, eine unsaubere wird nicht umgebaut (AC-P128-18)", async () => {
    for (const [applyOnSave, saved] of [[true, "FORMATIERT\n"], [false, "getippt"]] as const) {
      const s = await open();
      s.format.mockResolvedValue({ state: "ok", text: "FORMATIERT\n", applyOnSave });
      s.view.result.setText("getippt");
      s.view.rerender();
      await s.view.result.save();
      expect(s.format).toHaveBeenCalledWith("session=s", "a.txt", "getippt", "a\nb\n");
      expect(s.api.saveText).toHaveBeenCalledWith("session=s", "a.txt", "r1", saved);
    }
  });

  it("Syntaxfehler hält das Speichern an, „Trotzdem speichern“ schreibt den getippten Text", async () => {
    const s = await open();
    s.format.mockResolvedValue({ state: "syntax", error: { line: 2, column: 1, message: "x" } });
    s.view.result.setText("{");
    s.view.rerender();
    await s.view.result.save();
    s.view.rerender();
    expect(s.api.saveText).not.toHaveBeenCalled();
    expect(s.view.result).toMatchObject({ busy: false, check: { state: "syntax" } });
    await s.view.result.save(true);
    expect(s.api.saveText).toHaveBeenCalledWith("session=s", "a.txt", "r1", "{");
  });

  it("fällt die Prüfung aus, wird trotzdem gespeichert", async () => {
    const s = await open();
    s.format.mockRejectedValue(new Error("404"));
    s.view.result.setText("neu");
    s.view.rerender();
    await s.view.result.save();
    expect(s.api.saveText).toHaveBeenCalledWith("session=s", "a.txt", "r1", "neu");
  });

  it("Formatieren ändert nur den Entwurf und lässt sich zurücknehmen", async () => {
    const s = await open();
    s.format.mockResolvedValue({ state: "ok", text: "schön\n", applyOnSave: false, tool: "JSON" });
    await s.view.result.format();
    s.view.rerender();
    expect(s.view.result).toMatchObject({ text: "schön\n", dirty: true, check: { state: "ok" } });
    expect(s.api.saveText).not.toHaveBeenCalled();
    s.view.result.undoFormat!();
    s.view.rerender();
    expect(s.view.result).toMatchObject({ text: "a\nb\n", dirty: false, check: null, undoFormat: null });
  });

  it("andere Fassung übernehmen verwirft den Entwurf", async () => {
    const s = await open({ text: "alt", revision: "r0" });
    expect(s.view.result.conflict).toBe(true);
    expect(s.view.result.text).toBe("alt");
    s.view.result.takeTheirs();
    s.view.rerender();
    expect(s.view.result).toMatchObject({ conflict: false, dirty: false, text: "a\nb\n" });
    expect(s.store.draft).toBeNull();
  });

  it("nimmt einen Entwurf auf gleichem Stand ohne Nachfrage wieder auf", async () => {
    const s = await open({ text: "weiter", revision: "r1" });
    expect(s.view.result).toMatchObject({ conflict: false, dirty: true, text: "weiter" });
  });
});

describe("lineDiff", () => {
  const show = (a: string, b: string) => lineDiff(a, b).map((l) => `${{ same: " ", add: "+", del: "-", gap: "~" }[l.kind]}${l.text}`);
  it("zeigt Änderungen mit drei Zeilen Umgebung, gleiche Texte ergeben nichts", () => {
    expect(show("a", "a")).toEqual([]);
    expect(show("1\n2\n3\n4\n5\n6", "1\n2\n3\n4\nx\n6")).toEqual(["~", " 2", " 3", " 4", "-5", "+x", " 6"]);
    expect(show("a\nb\nc", "a\nc\nd")).toEqual([" a", "-b", " c", "+d"]);
  });
  it("bleibt bei sehr großen Blöcken bezahlbar", () => {
    const big = (p: string) => Array.from({ length: 3000 }, (_, i) => p + i).join("\n");
    expect(lineDiff(big("a"), big("b"))).toHaveLength(6000);
  });
});

describe("indentOf", () => {
  it("erkennt Tabs, Leerzeichen und keine Einrückung", () => {
    expect(indentOf("a\n\tb")).toBe("tab");
    expect(indentOf("a\n    b\n  c")).toBe(2);
    expect(indentOf("a\nb")).toBeNull();
  });
});
