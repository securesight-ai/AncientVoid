import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook } = await import("../../support/hook-runtime.ts");
const hooks = [
  (await import("../../../src/features/session/application/use-online.ts")).useOnline,
  (await import("../../../src/features/knowledge/application/use-online.ts")).useOnline,
  (await import("../../../src/features/vault/presentation/use-online.ts")).useOnline,
];

describe("useOnline", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("bemerkt einen Netzverlust zwischen erstem Zeichnen und dem Anmelden der Listener", () => {
    for (const useOnline of hooks) {
      // Beim Zeichnen ist das Netz da, beim Effekt schon weg — das „offline“-Ereignis hat niemand gehört.
      let reads = 0;
      vi.stubGlobal("navigator", { get onLine() { return reads++ === 0; } });
      vi.stubGlobal("window", new EventTarget());
      const view = renderHook(() => useOnline());
      view.rerender();
      expect(view.result).toBe(false);
      view.unmount();
    }
  });
});
