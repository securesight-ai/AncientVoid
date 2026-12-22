import { beforeEach, describe, expect, it, vi } from "vitest";

/** T112.147: das Laden und Speichern der Verdichtung liegt im Hook, nicht in der Anzeige.
 * `preact/hooks` ist gestubbt: Zustand als Slots, Effekte laufen sofort. */
const slots: unknown[] = [];
let cursor = 0;
vi.mock("preact/hooks", () => ({
  useState: (initial: unknown) => {
    const i = cursor++;
    if (!(i in slots)) slots[i] = initial;
    return [slots[i], (v: unknown) => { slots[i] = v; }] as const;
  },
  useEffect: (fn: () => void) => fn(),
}));
const api = { compactionSettings: vi.fn(), setCompactionSettings: vi.fn() };
vi.mock("../../../src/features/settings/application/frame-context.ts", () => ({ useSettingsFrame: () => ({ api }) }));

const { useCompactionSetting } = await import("../../../src/features/settings/application/use-compaction-setting.ts");
const render = () => { cursor = 0; return useCompactionSetting(); };

describe("useCompactionSetting", () => {
  beforeEach(() => { slots.length = 0; vi.clearAllMocks(); });

  it("lädt den Stand beim Einhängen", async () => {
    api.compactionSettings.mockResolvedValue({ enabled: true });
    render();
    await Promise.resolve();
    await Promise.resolve();
    expect(render().enabled).toBe(true);
  });

  it("speichert und übernimmt den vom Hub bestätigten Wert", async () => {
    api.compactionSettings.mockResolvedValue({ enabled: false });
    api.setCompactionSettings.mockResolvedValue({ enabled: true });
    await render().save(true);
    expect(api.setCompactionSettings).toHaveBeenCalledWith({ enabled: true });
    const after = render();
    expect(after.enabled).toBe(true);
    expect(after.saving).toBe(false);
    expect(after.error).toBeNull();
  });

  it("meldet den Fehlertext, wenn das Speichern scheitert", async () => {
    api.compactionSettings.mockResolvedValue({ enabled: false });
    api.setCompactionSettings.mockRejectedValue(new Error("kaputt"));
    await render().save(true);
    expect(render().error).toBe("kaputt");
  });
});
