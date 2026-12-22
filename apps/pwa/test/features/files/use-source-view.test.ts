import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);
const highlightLines = vi.fn(async () => ["<b>a</b>", "b"]);
vi.mock("../../../src/features/files/application/highlight.ts", () => ({ createHighlighter: () => highlightLines }));

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useSourceView } = await import("../../../src/features/files/application/use-source-view.ts");

const meta = { path: "a.ts", revision: "r1", language: "typescript", bomBytes: 0, bytes: 100, encoding: "utf-8" } as never;
const range = { offset: 0, length: 4, text: "a\nb\n", nextOffset: null, startLine: 1 };

function api(over: Record<string, unknown> = {}) {
  return {
    codeRange: vi.fn(async () => range),
    codeLine: vi.fn(async (_t: string, _p: string, line: number) => ({ revision: "r1", offset: line * 10, line })),
    codeFind: vi.fn(async () => ({ found: true, revision: "r1", lineOffset: 40, line: 3, column: 2, length: 1 })),
    ...over,
  } as never;
}

afterEach(() => vi.unstubAllGlobals());

async function mount(a: ReturnType<typeof api>, jump: { line: number; nonce: number } | null = null) {
  vi.stubGlobal("navigator", { onLine: true });
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  const view = renderHook(() => useSourceView({ api: a, target: "p=x", meta, onStale: vi.fn(), jump }));
  await settle();
  view.rerender();
  await settle();
  view.rerender();
  return view;
}

describe("useSourceView", () => {
  it("lädt den Abschnitt, teilt Zeilen und färbt sie", async () => {
    const view = await mount(api());
    expect(view.result.lines).toEqual(["a", "b"]);
    expect(view.result.colored).toEqual(["<b>a</b>", "b"]);
    view.unmount();
  });

  it("meldet einen Lesefehler als error", async () => {
    const view = await mount(api({ codeRange: vi.fn(async () => { throw new Error("kaputt"); }) }));
    expect(view.result.error).toBe("kaputt");
    expect(view.result.page).toBeNull();
    view.unmount();
  });

  it("Suche springt auf den Treffer, merkt ihn und legt den Rückweg an", async () => {
    const a = api();
    const view = await mount(a);
    await view.result.find("x", false, "start");
    view.rerender();
    expect(view.result.findNote).toContain("Zeile 3, Spalte 2");
    expect(view.result.focus).toEqual({ line: 3, column: 2, length: 1 });
    expect(view.result.hasFind()).toBe(true);
    expect(view.result.trail).toEqual([0]);
    view.result.prev();
    view.rerender();
    expect(view.result.trail).toEqual([]);
    expect(view.result.focus).toBeNull();
    view.unmount();
  });

  it("meldet, wenn nichts gefunden wird, und vergisst den letzten Treffer", async () => {
    const view = await mount(api({ codeFind: vi.fn(async () => ({ found: false, revision: "r1" })) }));
    await view.result.find("x", true, "start");
    view.rerender();
    expect(view.result.findNote).toBe("Kein Treffer in der ganzen Datei.");
    expect(view.result.hasFind()).toBe(false);
    view.unmount();
  });

  it("Zeilensprung außerhalb des Abschnitts lädt nach; Fehler landen in findNote", async () => {
    const a = api();
    const view = await mount(a, { line: 50, nonce: 1 });
    expect((a as unknown as { codeLine: { mock: { calls: unknown[][] } } }).codeLine.mock.calls[0]![2]).toBe(50);
    expect(view.result.focus).toEqual({ line: 50 });
    const bad = await mount(api({ codeLine: vi.fn(async () => { throw new Error("weg"); }) }));
    await bad.result.jumpTo(9);
    bad.rerender();
    expect(bad.result.findNote).toBe("weg");
    view.unmount();
    bad.unmount();
  });

  it("goToOffset springt und merkt den Rückweg", async () => {
    const view = await mount(api());
    view.result.goToOffset(30);
    view.rerender();
    expect(view.result.trail).toEqual([0]);
    view.unmount();
  });
});
