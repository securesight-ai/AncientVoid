import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);
const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useProviders } = await import("../../../src/features/status/application/use-providers.ts");

const adapter = (id: string, harness: string) => ({ id, harness, version: "1", capabilities: { reasoning: false, cost: false, features: {} } }) as never;
const endpoint = { id: "e1", name: "Bild", kind: "image", baseUrl: "https://x.example", hasKey: false, models: [], createdAt: "", probe: null };
const inventory = (...ids: string[]) => ({ items: ids.map((id) => ({ id, version: "2.0" })) });

function client(over: Record<string, unknown> = {}) {
  return {
    health: vi.fn(), inventory: vi.fn(async () => inventory("claude", "aider")), catalog: vi.fn(async () => ({ models: [] })),
    endpoints: vi.fn(async () => [endpoint]), probeEndpoint: vi.fn(async () => endpoint), engines: vi.fn(async () => ({ quellen: [] })), accounts: vi.fn(async () => []),
    hosts: vi.fn(async () => ({ generatedAt: "", hosts: [] })), powerHistory: vi.fn(async () => ({ key: "", range: "", stepSec: 0, points: [], days: [] })), ...over,
  };
}
const ADAPTERS = [adapter("konto-a", "claude"), adapter("konto-b", "claude")];
const NO_USAGE = {};
const mount = (api: ReturnType<typeof client>) => renderHook(() => useProviders(ADAPTERS, NO_USAGE, "hub", true), { api });
const load = async (view: ReturnType<typeof mount>) => { for (let i = 0; i < 4; i++) { await settle(); view.rerender(); } return view.result; };

beforeEach(() => { vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] }); });
afterEach(() => { vi.useRealTimers(); });

describe("useProviders", () => {
  it("führt zwei Konten desselben Programms getrennt und nennt nur das Uneingerichtete als fehlend", async () => {
    const api = client();
    const view = mount(api);
    await load(view);
    expect(api.inventory).not.toHaveBeenCalled();
    expect(api.catalog).not.toHaveBeenCalled();
    await view.result.checkModels("konto-b");
    expect(api.catalog).toHaveBeenCalledExactlyOnceWith("konto-b");
    await view.result.refresh();
    view.rerender();
    const result = await load(view);
    expect(result.providers.map((p) => p.key).sort()).toEqual(["hub/endpoint/e1", "hub/program/konto-a", "hub/program/konto-b"]);
    expect(result.providers.find((p) => p.id === "konto-b")?.harness).toBe("claude");
    expect(result.unused.map((item) => item.id)).toEqual(["aider"]);
    view.unmount();
  });

  it("behält beim Ausfall einer Quelle die Anbieter und nennt die Quelle", async () => {
    const api = client();
    const view = mount(api);
    await load(view);
    for (const name of ["inventory", "endpoints", "engines", "catalog"] as const) api[name].mockRejectedValue(new Error("aus"));
    await view.result.refresh();
    view.rerender();
    const result = await load(view);
    expect(api.probeEndpoint).toHaveBeenCalledWith("e1");
    expect(result.providers).toHaveLength(3);
    expect([...result.failed].sort()).toEqual(["endpoints", "engines", "inventory"]);
    view.unmount();
  });

  it("zeigt konfigurierte Programme auch, wenn von Anfang an keine Quelle antwortet", async () => {
    const off = () => vi.fn(async () => { throw new Error("aus"); });
    const view = mount(client({ inventory: off(), endpoints: off(), engines: off(), catalog: off() }));
    const result = await load(view);
    expect(result.providers.map((p) => p.id)).toEqual(["konto-a", "konto-b"]);
    expect(result.providers.flatMap((p) => p.facts).filter((f) => f.state === "ok")).toEqual([]);
    view.unmount();
  });

  it("nimmt die Version des Programms, das die Registrierung startet, nie die des Adapters (T128.7)", async () => {
    const adapters = [adapter("hermes", "hermes"), adapter("zweites-konto", "opencode"), adapter("cursor-clip", "cursor-clip")];
    const api = client({
      inventory: vi.fn(async () => ({
        items: [{ id: "hermes", version: "3.14" }, { id: "opencode", version: "2.6.6" }],
        programs: [
          { adapterId: "hermes", harness: "hermes", command: "/opt/venv/bin/hermes", version: "1.1.1", note: "Probe: 1.1.1." },
          { adapterId: "zweites-konto", harness: "opencode", command: "opencode", version: "2.6.6", note: "Probe: 2.6.6." },
          { adapterId: "cursor-clip", harness: null, command: null, version: null, note: "Probe: no binary for this target." },
        ],
      })),
    });
    const view = renderHook(() => useProviders(adapters, NO_USAGE, "hub", true), { api });
    await load(view);
    await view.result.refresh(); // die Versionsabfrage läuft erst auf „Neu prüfen“
    view.rerender();
    const result = await load(view);
    const reach = (id: string) => result.providers.find((p) => p.id === id)?.facts.find((f) => f.field === "reach");
    expect(reach("hermes")).toMatchObject({ state: "ok", params: { version: "1.1.1" } });
    expect(reach("zweites-konto")).toMatchObject({ state: "ok", params: { version: "2.6.6" } });
    expect(result.providers.find((p) => p.id === "zweites-konto")?.harness).toBe("opencode");
    expect(reach("cursor-clip")).toMatchObject({ state: "unknown", text: "status.reach_no_probe" });
    expect(reach("cursor-clip")?.params).toBeUndefined();
    view.unmount();
  });
});
