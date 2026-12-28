import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChatProfileView } from "@ancientvoid/contracts";

vi.mock("preact/hooks", async () => (await import("../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../support/hook-runtime.ts");
const { useChatSurface } = await import("../../src/app/ChatView.tsx");
type ChatFeature = import("../../src/features/chat/index.ts").ChatFeature;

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
  beforeEach(() => vi.stubGlobal("location", { hash: "#/chat" }));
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
