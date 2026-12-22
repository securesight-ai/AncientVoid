// Tier A. EPIC-P112 T112.147 (N25): die Aktions-Hooks der Features reichen jeden Aufruf an den
// Client des Frames weiter — mit den Argumenten, dem Ergebnis und je Frame stabil (useMemo).
import { describe, expect, it, vi } from "vitest";

let frame: unknown;
vi.mock("preact/hooks", () => ({
  useMemo: <T,>(v: () => T) => v(),
  useContext: () => frame,
  useState: <T,>(v: T) => [v, () => undefined] as const,
  useEffect: () => undefined,
  useRef: <T,>(v: T) => ({ current: v }),
  useCallback: <T,>(v: T) => v,
}));

const { useDevicesActions } = await import("../../../src/features/devices/application/use-devices-actions.ts");
const { usePentestActions } = await import("../../../src/features/pentest/application/use-pentest-actions.ts");
const { useVaultActions } = await import("../../../src/features/vault/application/use-vault-actions.ts");
const { useSwarmActions } = await import("../../../src/features/swarm/application/use-swarm-actions.ts");
const { useNewSessionActions } = await import("../../../src/features/new-session/application/use-new-session-actions.ts");
const { useHostClient, useAutomationsActions } = await import("../../../src/features/automations/application/use-automations-actions.ts");

describe("Aktions-Hooks reichen an den Client durch", () => {
  it("devices", async () => {
    const api = { deviceLease: vi.fn(async () => ({ serial: "s", generation: 3 })), deviceStop: vi.fn(async () => ({})) };
    frame = { api };
    const actions = useDevicesActions();
    expect(await actions.deviceLease("emu-1", "sess")).toEqual({ serial: "s", generation: 3 });
    expect(api.deviceLease).toHaveBeenCalledWith("emu-1", "sess");
    await actions.deviceStop("emu-1");
    expect(api.deviceStop).toHaveBeenCalledWith("emu-1");
  });

  it("pentest", async () => {
    const api = { pentestJob: vi.fn(async (id: string) => ({ id })), setPentestSettings: vi.fn(async () => ({})) };
    frame = { api };
    const actions = usePentestActions();
    expect(await actions.pentestJob("j1")).toEqual({ id: "j1" });
    await actions.setPentestSettings({ backend: "b", llmProfile: null });
    expect(api.setPentestSettings).toHaveBeenCalledWith({ backend: "b", llmProfile: null });
  });

  it("vault", async () => {
    const api = { save: vi.fn(async () => ({ rev: "2" })), browse: vi.fn(async () => ({})) };
    frame = { api };
    const actions = useVaultActions();
    await actions.save("a.md", "x", "1");
    expect(api.save).toHaveBeenCalledWith("a.md", "x", "1");
    await actions.browse();
    expect(api.browse).toHaveBeenCalledWith(undefined);
  });

  it("swarm: bindet den Ausführungsrechner", async () => {
    const client = { swarmsScope: "scope-h", swarmCancel: vi.fn(async () => ({ id: "s" })) };
    const forHost = vi.fn(() => client);
    frame = { api: { forHost } };
    const actions = useSwarmActions("host-b");
    expect(forHost).toHaveBeenCalledWith("host-b");
    expect(actions.swarmsScope).toBe("scope-h");
    await actions.swarmCancel("s", "stop");
    expect(client.swarmCancel).toHaveBeenCalledWith("s", "stop");
  });

  it("new-session: bindet den Ausführungsrechner", async () => {
    const client = { workspacePreview: vi.fn(async () => ({ worktreePossible: true })) };
    const forHost = vi.fn(() => client);
    frame = { api: { forHost } };
    const actions = useNewSessionActions(null);
    expect(forHost).toHaveBeenCalledWith(null);
    await actions.workspacePreview("/p");
    expect(client.workspacePreview).toHaveBeenCalledWith("/p");
  });

  it("automations: Host-Client und Aktionen", async () => {
    const client = { automationsScope: "sc", automationRunNow: vi.fn(async () => ({})), automations: vi.fn(async () => []) };
    const forHost = vi.fn(() => client);
    frame = { api: { forHost } };
    expect(useHostClient("h")).toBe(client);
    expect(forHost).toHaveBeenCalledWith("h");
    frame = client;
    const actions = useAutomationsActions();
    expect(actions.automationsScope).toBe("sc");
    await actions.automationRunNow("a1", 4);
    expect(client.automationRunNow).toHaveBeenCalledWith("a1", 4);
  });
});
