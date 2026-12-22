import { beforeEach, describe, expect, it, vi } from "vitest";
import { fake, fakeApi, frameWith, stubBrowser } from "./hook-frame.ts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);
vi.mock("preact/compat", () => ({ useSyncExternalStore: (_sub: unknown, get: () => unknown) => get() }));

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useHandoverForm, useHandoverRepair } = await import("../../../src/features/session/application/use-handover.ts");
const { useLeadHandoverForm } = await import("../../../src/features/session/application/use-lead-handover.ts");
const { useSecondOpinionForm } = await import("../../../src/features/session/application/use-second-opinion-form.ts");
const { useSecondOpinionCard } = await import("../../../src/features/session/application/use-second-opinion.ts");
const { useSessionConfigure } = await import("../../../src/features/session/application/use-session-configure.ts");

const adapter = (id: string, features: Record<string, unknown> = {}) => ({ id, capabilities: { features } });

beforeEach(() => stubBrowser(true));

describe("useHandoverRepair", () => {
  it("repariert, lädt danach neu und meldet Ablehnung und Fehler als Text", async () => {
    const onRepaired = vi.fn(async () => undefined);
    const ok = renderHook(() => useHandoverRepair(fake({ repairSession: async () => ({ ok: true }) }), "s1", onRepaired));
    await ok.result.repair();
    expect(onRepaired).toHaveBeenCalledTimes(1);
    expect(ok.rerender()).toMatchObject({ repairing: false, error: null });

    const refused = renderHook(() => useHandoverRepair(fake({ repairSession: async () => ({ ok: false, detail: "Login fehlt" }) }), "s1", onRepaired));
    await refused.result.repair();
    expect(refused.rerender().error).toBe("Login fehlt");
    expect(onRepaired).toHaveBeenCalledTimes(1);

    const broken = renderHook(() => useHandoverRepair(fake({ repairSession: async () => Promise.reject(new Error("net")) }), "s1", onRepaired));
    await broken.result.repair();
    expect(broken.rerender()).toMatchObject({ repairing: false, error: "net" });
  });
});

describe("useHandoverForm", () => {
  const api = (over: Record<string, unknown> = {}) =>
    fake<Parameters<typeof useHandoverForm>[0]>({
      adapters: vi.fn(async () => [adapter("claude", { followUp: {} }), adapter("pi", { followUp: {}, modelChoice: "start" }), adapter("alt")]),
      handoverDraft: vi.fn(async () => ({ prompt: "Entwurf" })),
      adapterModels: vi.fn(async () => ({ models: [{ id: "m1" }] })),
      enhancePrompt: vi.fn(async () => ({ enhanced: "straff" })),
      handover: vi.fn(async () => ({ id: "neu" })),
      ...over,
    });
  const source = { id: "s1", adapter: "claude", project: "/p" };

  it("lädt Ziele ohne die Quelle und ohne Adapter ohne Folgeaufruf, dazu den Entwurf", async () => {
    const view = renderHook(() => useHandoverForm(api(), source, vi.fn()));
    await settle();
    const r = view.rerender();
    expect(r.adapters.map((a) => a.id)).toEqual(["pi"]);
    expect(r.prompt).toBe("Entwurf");
    view.unmount();
  });

  it("lädt Modelle erst für ein Ziel mit Startwahl und setzt die Wahl beim Wechsel zurück", async () => {
    const a = api();
    const view = renderHook(() => useHandoverForm(a, source, vi.fn()));
    await settle();
    view.rerender().setTarget("pi");
    view.rerender();
    await settle();
    expect(a.adapterModels).toHaveBeenCalledWith("pi");
    expect(view.rerender().models).toEqual([{ id: "m1" }]);
    view.unmount();
  });

  it("zeigt den Fehler des Entwurfs und räumt beim Unmount ab", async () => {
    const view = renderHook(() => useHandoverForm(api({ handoverDraft: async () => Promise.reject(new Error("kein Entwurf")) }), source, vi.fn()));
    await settle();
    expect(view.rerender().error).toBe("kein Entwurf");
    view.unmount();

    let release!: (v: { prompt: string }) => void;
    const late = renderHook(() => useHandoverForm(api({ handoverDraft: () => new Promise((r) => (release = r)) }), source, vi.fn()));
    late.unmount();
    release({ prompt: "zu spät" });
    await settle();
    expect(late.rerender().prompt).toBe("");
  });

  it("strafft den Text und stellt ihn mit „Rückgängig“ wieder her", async () => {
    const view = renderHook(() => useHandoverForm(api(), source, vi.fn()));
    await settle();
    view.rerender().setTarget("pi");
    await view.rerender().tighten();
    expect(view.rerender()).toMatchObject({ prompt: "straff", canUndo: true, tightening: false });
    view.result.undoTighten();
    expect(view.rerender()).toMatchObject({ prompt: "Entwurf", canUndo: false });
    view.unmount();
  });

  it("übergibt mit Modell und meldet einen Fehler als Text", async () => {
    const onHandedOver = vi.fn();
    const a = api();
    const view = renderHook(() => useHandoverForm(a, source, onHandedOver));
    await settle();
    view.rerender().setTarget("pi");
    view.rerender();
    await settle();
    view.rerender().setModel("m1");
    await view.rerender().go();
    expect(a.handover).toHaveBeenCalledWith("s1", { adapter: "pi", model: "m1", prompt: "Entwurf" });
    expect(onHandedOver).toHaveBeenCalledWith({ id: "neu" });

    const failing = renderHook(() => useHandoverForm(api({ handover: async () => Promise.reject(new Error("abgelehnt")) }), source, vi.fn()));
    await settle();
    await failing.rerender().go();
    expect(failing.rerender()).toMatchObject({ error: "abgelehnt", busy: false });
  });
});

describe("useLeadHandoverForm", () => {
  const source = { id: "s1", adapter: "claude", hostId: null };
  const api = (over: Record<string, unknown> = {}) =>
    fake<Parameters<typeof useLeadHandoverForm>[0]>({
      adapters: vi.fn(async () => [adapter("claude", { modelChoice: "start" }), adapter("pi")]),
      handoverDraft: vi.fn(async () => ({ prompt: "Stand" })),
      adapterModels: vi.fn(async () => ({ models: [{ id: "m" }] })),
      sessions: vi.fn(async () => []),
      handoverLead: vi.fn(async () => ({ to: "ziel" })),
      ...over,
    });

  it("lädt online Ziele und Entwurf und nimmt die Quelle als vorgewählten Adapter", async () => {
    const view = renderHook(() => useLeadHandoverForm(api(), source, vi.fn()));
    await settle();
    view.rerender();
    await settle();
    const r = view.rerender();
    expect(r.adapters).toHaveLength(2);
    expect(r.prompt).toBe("Stand");
    expect(r.models).toEqual([{ id: "m" }]);
    expect(r.ready).toBe(true);
    view.unmount();
  });

  it("lädt ohne Verbindung nichts und sendet nicht", async () => {
    stubBrowser(false);
    const a = api();
    const view = renderHook(() => useLeadHandoverForm(a, source, vi.fn()));
    await settle();
    expect(a.adapters).not.toHaveBeenCalled();
    await view.rerender().go();
    expect(a.handoverLead).not.toHaveBeenCalled();
  });

  it("verwendet für denselben Inhalt dieselbe Auftrags-ID und meldet das Ziel", async () => {
    const a = api();
    const onMoved = vi.fn();
    const view = renderHook(() => useLeadHandoverForm(a, source, onMoved));
    await settle();
    view.rerender();
    await settle();
    await view.rerender().go();
    await view.rerender().go();
    const calls = (a.handoverLead as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls[0]![1].requestId).toBe(calls[1]![1].requestId);
    expect(onMoved).toHaveBeenCalledWith("ziel");
    view.unmount();
  });

  it("zeigt den Fehler des Versands und gibt den Versand wieder frei", async () => {
    const view = renderHook(() => useLeadHandoverForm(api({ handoverLead: async () => Promise.reject(new Error("gesperrt")) }), source, vi.fn()));
    await settle();
    view.rerender();
    await settle();
    await view.rerender().go();
    expect(view.rerender().error).toBe("gesperrt");
  });
});

describe("useSecondOpinionForm", () => {
  const preview = { consent: "ok", bytes: 1, parts: [], missing: [], prompt: "p" };
  const api = (over: Record<string, unknown> = {}) =>
    fakeApi({
      adapters: vi.fn(async () => [adapter("codex", { isolatedReview: true }), adapter("claude")]),
      adapterModels: vi.fn(async () => ({ models: [] })),
      secondOpinionPreview: vi.fn(async () => preview),
      secondOpinionSend: vi.fn(async () => ({})),
      secondOpinionStand: vi.fn(() => ({ refresh: vi.fn(async () => undefined) })),
      ...over,
    });
  const form = (a: ReturnType<typeof api>, onClose = vi.fn()) => renderHook(() => useSecondOpinionForm("s1", "message", { eventSeq: 1 }, onClose), frameWith(a));

  it("bietet nur Adapter mit isolierter Prüfung an und meldet unerreichbare Ziele", async () => {
    const view = form(api());
    await settle();
    expect(view.rerender().adapters.map((x) => x.id)).toEqual(["codex"]);
    const down = form(api({ adapters: async () => Promise.reject(new Error("x")) }));
    await settle();
    expect(down.rerender().error).not.toBeNull();
  });

  it("sendet erst nach der Vorschau, mit deren Zustimmung, und schließt", async () => {
    const a = api();
    const onClose = vi.fn();
    const view = form(a, onClose);
    await settle();
    await view.rerender().send();
    expect(a.secondOpinionSend).not.toHaveBeenCalled();
    view.rerender().setTarget("codex");
    await view.rerender().showPreview();
    expect(view.rerender().preview).toEqual(preview);
    await view.rerender().send();
    expect((a.secondOpinionSend as ReturnType<typeof vi.fn>).mock.calls[0]![1]).toMatchObject({ consent: "ok", adapter: "codex" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("verwirft die Vorschau bei jeder Änderung und bei einem Konflikt des Hubs", async () => {
    const view = form(api());
    await settle();
    view.rerender().setTarget("codex");
    await view.rerender().showPreview();
    view.rerender().changed();
    expect(view.rerender().preview).toBeNull();

    const stale = form(api({ secondOpinionPreview: async () => Promise.reject({ status: 409, error: "revision_mismatch" }) }));
    await settle();
    stale.rerender().setTarget("codex");
    await stale.rerender().showPreview();
    expect(stale.rerender()).toMatchObject({ stale: true, preview: null, busy: "" });
  });
});

describe("useSecondOpinionCard", () => {
  const link = { requestId: "r1", state: "fertig", result: { blobRef: "b1" } };
  const stand = (refresh = vi.fn(async () => undefined)) => ({ getLinks: () => [link], getMeta: () => ({ fetchedAt: null, error: null }), subscribe: () => () => undefined, refresh });
  const card = (over: Record<string, unknown> = {}, refresh = vi.fn(async () => undefined)) => {
    const a = fakeApi({ secondOpinionStand: vi.fn(() => stand(refresh)), secondOpinionAbort: vi.fn(async () => ({})), eventBlob: vi.fn(async () => "Antwort"), ...over });
    return { a, refresh, view: renderHook(() => useSecondOpinionCard("s1", "r1"), frameWith(a)) };
  };

  it("bricht ab und liest den Stand der Quelle danach neu", async () => {
    const { a, refresh, view } = card();
    await view.result.abort();
    expect(a.secondOpinionAbort).toHaveBeenCalledWith("s1", "r1");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(view.rerender()).toMatchObject({ busy: false, error: null });
  });

  it("zeigt den Fehler beim Abbrechen", async () => {
    const { view } = card({ secondOpinionAbort: async () => Promise.reject(new Error("zu spät")) });
    await view.result.abort();
    expect(view.rerender()).toMatchObject({ busy: false, error: "zu spät" });
  });

  it("liest das Ergebnis, klappt es zu und zeigt Lesefehler", async () => {
    const { a, view } = card();
    await view.result.toggleResult();
    expect(a.eventBlob).toHaveBeenCalledWith("s1", "b1");
    expect(view.rerender()).toMatchObject({ show: "open", text: "Antwort" });
    await view.result.toggleResult();
    expect(view.rerender().show).toBe("");
    const failing = card({ eventBlob: async () => Promise.reject(new Error("weg")) });
    await failing.view.result.toggleResult();
    expect(failing.view.rerender()).toMatchObject({ show: "", error: "weg" });
  });
});

describe("useSessionConfigure", () => {
  const session = { id: "s1", adapter: "claude" };
  const make = (steer: ReturnType<typeof vi.fn>, onChanged = vi.fn()) =>
    renderHook(() => useSessionConfigure(fakeApi({ steer, adapterModels: async () => ({ models: [{ id: "m1" }] }) }), fake<Parameters<typeof useSessionConfigure>[1]>(session), true, onChanged));

  it("lädt die Modelle des Adapters und stellt um; ein neues Modell wird aufgewärmt", async () => {
    const steer = vi.fn(async () => ({ ok: true }));
    const onChanged = vi.fn();
    const view = make(steer, onChanged);
    await settle();
    expect(view.rerender().models).toEqual([{ id: "m1" }]);
    await view.result.change({ model: "av-evo/x" });
    expect(steer).toHaveBeenCalledWith("s1", { kind: "configure", model: "av-evo/x" });
    expect(onChanged).toHaveBeenCalledWith({ model: "av-evo/x" });
    expect(view.rerender()).toMatchObject({ warm: "av-evo/x", busy: false, error: "" });
    view.unmount();
  });

  it("zeigt Ablehnung und Fehler, ohne onChanged zu rufen", async () => {
    const onChanged = vi.fn();
    const refused = make(vi.fn(async () => ({ ok: false, detail: "nicht erlaubt" })), onChanged);
    await refused.result.change({ permissionMode: "plan" });
    expect(refused.rerender().error).toBe("nicht erlaubt");
    const broken = make(vi.fn(async () => Promise.reject(new Error("net"))), onChanged);
    await broken.result.change({ permissionMode: "plan" });
    expect(broken.rerender().error).toBe("net");
    expect(onChanged).not.toHaveBeenCalled();
  });
});
