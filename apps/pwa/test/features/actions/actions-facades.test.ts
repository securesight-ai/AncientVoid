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

const { useVaultActions } = await import("../../../src/features/vault/application/use-vault-actions.ts");
const { useSwarmClient } = await import("../../../src/features/swarm/application/use-swarms.ts");
const { useNewSessionActions } = await import("../../../src/features/new-session/application/use-new-session-actions.ts");
const { useHostClient } = await import("../../../src/features/automations/application/use-automations-workspace.ts");

describe("Aktions-Hooks reichen an den Client durch", () => {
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
    const actions = useSwarmClient("host-b");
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

  it("automations: Host-Client", async () => {
    const client = { automationsScope: "sc" };
    const forHost = vi.fn(() => client);
    frame = { api: { forHost } };
    expect(useHostClient("h")).toBe(client);
    expect(forHost).toHaveBeenCalledWith("h");
  });
});
