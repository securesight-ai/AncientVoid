import { describe, expect, it, vi } from "vitest";
import { createPollLoop } from "../../../src/features/fleet/application/poll-loop.ts";
import { createFilesApiFor } from "../../../src/features/files/infrastructure/api.ts";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook } = await import("../../support/hook-runtime.ts");
const { useFolderListing } = await import("../../../src/features/files/application/use-folder-listing.ts");

describe("Client je Host", () => {
  it("ist je Host derselbe — neues Zeichnen des Dateibaums fragt nicht neu", async () => {
    vi.stubGlobal("document", Object.assign(new EventTarget(), { visibilityState: "visible" }));
    const api = vi.fn(async () => ({ entries: [], nextOffset: null }));
    const apiFor = createFilesApiFor({ api } as never);
    // Wie FileTree.tsx: der Client wird bei jedem Zeichnen neu geholt.
    const view = renderHook(() => useFolderListing(apiFor("partner"), "t", "", false), { createPollLoop });
    for (let i = 0; i < 5; i += 1) {
      await new Promise((r) => setTimeout(r, 0));
      view.rerender();
    }
    expect(api).toHaveBeenCalledTimes(1);
    expect(apiFor("anderer")).not.toBe(apiFor("partner"));
    view.unmount();
    vi.unstubAllGlobals();
  });
});
