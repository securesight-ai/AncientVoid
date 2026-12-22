import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useConnections } = await import("../../../src/features/settings/application/use-connections.ts");

const vw = { id: "v1", name: "Nyx", endpoint: null, lastSeenAt: null };
const ep = { id: "e1", name: "Box", kind: "llm", baseUrl: "http://x", models: [], hasKey: false };

function frame(over: Record<string, unknown> = {}) {
  const api = {
    connections: vi.fn(async () => ({ voidwarden: [vw], endpoints: [ep], forge: { github: { tokenFile: "/t", present: true } } })),
    addVoidWarden: vi.fn(async () => ({ connection: vw, token: "tok" })),
    updateVoidWarden: vi.fn(),
    removeVoidWarden: vi.fn(async () => ({ ok: true })),
    addEndpoint: vi.fn(async () => ({ endpoint: ep })),
    updateEndpoint: vi.fn(),
    removeEndpoint: vi.fn(async () => ({ ok: true })),
    probeEndpoint: vi.fn(async () => ({ endpoint: { ...ep, probe: { ok: true, httpStatus: 200 } } })),
    connectionSetGitHubToken: vi.fn(async () => ({ ok: true, tokenFile: "/t", present: true })),
    ...over,
  };
  return { api, copy: { copyText: vi.fn(async () => true) } };
}

async function mounted(f: ReturnType<typeof frame>) {
  const view = renderHook(() => useConnections(), f);
  await settle();
  view.rerender();
  return view;
}

describe("useConnections", () => {
  it("lädt Registry und Forge-Stand beim Einhängen", async () => {
    const view = await mounted(frame());
    expect(view.result.voidwarden).toEqual([vw]);
    expect(view.result.endpoints).toEqual([ep]);
    expect(view.result.forgeGithub).toEqual({ tokenFile: "/t", present: true });
    view.unmount();
  });

  it("setzt beide Listen auf null, wenn das Laden scheitert", async () => {
    const view = await mounted(frame({ connections: vi.fn(async () => { throw new Error("x"); }) }));
    expect(view.result.voidwarden).toBeNull();
    expect(view.result.endpoints).toBeNull();
    view.unmount();
  });

  it("legt an, zeigt das Token einmalig, ruft onSaved vor dem Neuladen", async () => {
    const f = frame();
    const view = await mounted(f);
    const order: string[] = [];
    f.api.connections.mockImplementation(async () => (order.push("reload"), { voidwarden: [vw], endpoints: [], forge: undefined }) as never);
    expect(await view.result.saveVoidWarden(null, { name: "Nyx" }, () => order.push("saved"))).toBe(true);
    view.rerender();
    expect(order).toEqual(["saved", "reload"]);
    expect(view.result.issued).toEqual({ name: "Nyx", token: "tok" });
    expect(view.result.message).toEqual({ ok: true, text: "Verbindung angelegt." });
    expect(view.result.busy).toBe(false);
    view.result.clearIssued();
    view.rerender();
    expect(view.result.issued).toBeNull();
    view.unmount();
  });

  it("meldet Fehler beim Speichern und lässt das Formular stehen", async () => {
    const f = frame({ addEndpoint: vi.fn(async () => { throw new Error("kaputt"); }) });
    const view = await mounted(f);
    const onSaved = vi.fn();
    expect(await view.result.saveEndpoint(null, { name: "a", kind: "llm", baseUrl: "u", models: [] }, onSaved)).toBe(false);
    view.rerender();
    expect(onSaved).not.toHaveBeenCalled();
    expect(view.result.message).toEqual({ ok: false, text: "kaputt" });
    expect(view.result.busy).toBe(false);
    view.unmount();
  });

  it("löscht, prüft und speichert das GitHub-Token", async () => {
    const f = frame();
    const view = await mounted(f);
    await view.result.removeEndpoint("e1");
    expect(f.api.removeEndpoint).toHaveBeenCalledWith("e1");
    await view.result.removeVoidWarden("v1");
    view.rerender();
    expect(view.result.message?.text).toBe("Verbindung gelöscht, Token zurückgezogen.");
    await view.result.probe(ep as never);
    view.rerender();
    expect(view.result.message).toEqual({ ok: true, text: "„Box“ antwortet (HTTP 200)." });
    const onSaved = vi.fn();
    expect(await view.result.saveGitHubToken("ghp_x", onSaved)).toBe(true);
    expect(onSaved).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("meldet, ob das Kopieren erlaubt war", async () => {
    const f = frame();
    f.copy.copyText.mockResolvedValue(false);
    const view = await mounted(f);
    view.result.copyToken("tok");
    await settle();
    view.rerender();
    expect(view.result.message?.ok).toBe(false);
    view.unmount();
  });
});
