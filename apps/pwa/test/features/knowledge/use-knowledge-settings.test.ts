import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useKnowledgeSettings } = await import("../../../src/features/knowledge/application/use-knowledge-settings.ts");

const source = { id: "k1", label: "Librarian", url: "http://x", auth: { kind: "bearer" }, hasSecret: false, tools: {}, status: { state: "ok" } };

function frame(failRemove = false) {
  const api = {
    knowledgeSources: vi.fn(async () => ({ sources: [source] })),
    removeKnowledgeSource: vi.fn(async () => {
      if (failRemove) throw new Error("gesperrt");
    }),
    addKnowledgeSource: vi.fn(async () => ({})),
    updateKnowledgeSource: vi.fn(async () => ({})),
    probeKnowledgeSource: vi.fn(),
  };
  return { api, value: { api, cache: {}, shell: {} } };
}

describe("useKnowledgeSettings", () => {
  it("Löschen ruft den Hub, meldet es und lädt die Quellen neu", async () => {
    const f = frame();
    const view = renderHook(() => useKnowledgeSettings(), f.value);
    await settle();
    const loads = f.api.knowledgeSources.mock.calls.length;
    await view.result.remove(source as never);
    view.rerender();
    expect(f.api.removeKnowledgeSource).toHaveBeenCalledWith("k1");
    expect(view.result.message).toEqual({ ok: true, text: "Quelle gelöscht." });
    expect(f.api.knowledgeSources.mock.calls.length).toBe(loads + 1);
    view.unmount();
  });

  it("ein Fehlschlag zeigt die Meldung des Hubs", async () => {
    const f = frame(true);
    const view = renderHook(() => useKnowledgeSettings(), f.value);
    await settle();
    await view.result.remove(source as never);
    view.rerender();
    expect(view.result.message).toEqual({ ok: false, text: "gesperrt" });
    view.unmount();
  });
});
