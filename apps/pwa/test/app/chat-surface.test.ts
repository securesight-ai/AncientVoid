import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatProfileView } from "@ancientvoid/contracts";

vi.mock("preact/hooks", async () => (await import("../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../support/hook-runtime.ts");
const { useChatSurface } = await import("../../src/app/ChatView.tsx");
const ERNEUT_NACH_MS = 2000;
type ChatFeature = import("../../src/features/chat/index.ts").ChatFeature;

/** Fenster und Dokument als Ereignisziele: der Hook hört auf die Rückkehr ins Fenster und ins Netz. */
function fensterUndDokument(): EventTarget {
  const fenster = new EventTarget();
  vi.stubGlobal("window", fenster);
  vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
  return fenster;
}

const an: ChatProfileView = {
  enabled: true,
  adapter: "dummy",
  project: "/tmp/chat",
  model: null,
  workspaceMode: "worktree",
  capabilities: { followUp: true, interrupt: true, images: false, files: false },
};

function feature(profile: () => Promise<ChatProfileView | null>): ChatFeature {
  return { frame: { profile: { profile } } } as unknown as ChatFeature;
}

describe("useChatSurface: Profil erst nach der Anmeldung", () => {
  beforeEach(() => {
    vi.stubGlobal("location", { hash: "#/chat" });
    fensterUndDokument();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("fragt vor `ready` kein Profil und lädt nach dem Login neu, statt „kein Chat“ zu behalten", async () => {
    const { promise, resolve } = Promise.withResolvers<ChatProfileView | null>();
    const profile = vi.fn(() => promise);
    let ready = false;
    const view = renderHook(() => useChatSurface(feature(profile), { view: "chat" }, ready));
    expect(profile).not.toHaveBeenCalled();
    expect(view.result.chatStatus).toBe("unbekannt");
    ready = true;
    view.rerender();
    expect(profile).toHaveBeenCalledTimes(1);
    resolve(an);
    await settle();
    expect(view.rerender().chatStatus).toBe("an");
    expect(view.rerender().chatEntry).not.toBeNull();
  });

  it("ein abgeschaltetes Profil bleibt „aus“ und liefert keinen Umschalter", async () => {
    const profile = vi.fn(() => Promise.resolve(null));
    const view = renderHook(() => useChatSurface(feature(profile), { view: "list" }, true));
    await settle();
    expect(view.rerender().chatStatus).toBe("aus");
    expect(view.rerender().chatEntry).toBeNull();
  });
});

describe("useChatSurface: gescheiterter Profil-Abruf", () => {
  let fenster: EventTarget;

  beforeEach(() => {
    vi.stubGlobal("location", { hash: "#/" });
    fenster = fensterUndDokument();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("bleibt „unbekannt“ und wird beim Zurückkehren ins Fenster wiederholt", async () => {
    const profile = vi.fn<() => Promise<ChatProfileView | null>>().mockRejectedValueOnce(new Error("Netz weg")).mockResolvedValueOnce(an);
    const view = renderHook(() => useChatSurface(feature(profile), { view: "list" }, true));
    await settle();
    expect(view.rerender().chatStatus).toBe("unbekannt");
    expect(view.rerender().chatEntry).toBeNull();
    fenster.dispatchEvent(new Event("focus"));
    await settle();
    expect(profile).toHaveBeenCalledTimes(2);
    expect(view.rerender().chatStatus).toBe("an");
    view.unmount();
  });

  it("ist die Antwort da, fragt die Rückkehr nicht noch einmal", async () => {
    const profile = vi.fn().mockResolvedValue(an);
    const view = renderHook(() => useChatSurface(feature(profile), { view: "list" }, true));
    await settle();
    fenster.dispatchEvent(new Event("focus"));
    fenster.dispatchEvent(new Event("online"));
    await settle();
    expect(profile).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("wiederholt nach kurzer Zeit von selbst, danach erst wieder bei der Rückkehr", async () => {
    vi.useFakeTimers();
    const profile = vi.fn().mockRejectedValue(new Error("Netz weg"));
    const view = renderHook(() => useChatSurface(feature(profile), { view: "list" }, true));
    await vi.advanceTimersByTimeAsync(ERNEUT_NACH_MS - 1);
    expect(profile).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(profile).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(profile).toHaveBeenCalledTimes(2);
    fenster.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    expect(profile).toHaveBeenCalledTimes(3);
    view.unmount();
  });
});
