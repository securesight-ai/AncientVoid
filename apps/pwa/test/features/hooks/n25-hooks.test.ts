// Tier A. T112.147 (N25): die Hub-Aufrufe liegen in Hooks der application/. Hooks laufen hier ohne DOM:
// useState/useContext sind Attrappen, die Zellen halten; Effekte laufen nicht.
import { describe, expect, it, vi } from "vitest";

const frame = vi.hoisted(() => ({ current: null as unknown }));
const cells = vi.hoisted(() => ({ values: [] as unknown[], index: 0 }));

vi.mock("preact/hooks", () => ({
  useContext: () => frame.current,
  useEffect: () => undefined,
  useLayoutEffect: () => undefined,
  useRef: <T,>(v: T) => ({ current: v }),
  useCallback: <T,>(v: T) => v,
  useMemo: <T,>(v: () => T) => v(),
  useState: <T,>(initial: T) => {
    const i = cells.index++;
    if (!(i in cells.values)) cells.values[i] = initial;
    return [cells.values[i] as T, (next: T | ((prev: T) => T)) => {
      cells.values[i] = typeof next === "function" ? (next as (prev: T) => T)(cells.values[i] as T) : next;
    }] as const;
  },
}));
vi.mock("@simplewebauthn/browser", () => ({ startAuthentication: async () => ({ id: "assertion" }) }));

const { useApprovalDecision } = await import("../../../src/features/approvals/application/use-approval-decision.ts");
const { useFleetPeers } = await import("../../../src/features/fleet/application/use-fleet-peers.ts");
const { useTeamPairing } = await import("../../../src/features/team/application/use-team-pairing.ts");
const { useCommandCalls } = await import("../../../src/features/commands/application/use-command-calls.ts");
const { skillArtifactCalls } = await import("../../../src/features/composer/application/skill-artifact-calls.ts");

/** Ein Render: Zellen von vorn, damit setState-Werte des Vorlaufs sichtbar werden. */
function render<T>(hook: () => T): T {
  cells.index = 0;
  return hook();
}
const reset = () => {
  cells.values = [];
  cells.index = 0;
};

describe("useApprovalDecision", () => {
  it("entscheidet über den Client und meldet danach onDecided", async () => {
    reset();
    const client = { decideApproval: vi.fn(async () => ({})), webauthnAssertOptions: vi.fn(), decideApprovalBiometric: vi.fn() };
    frame.current = { api: {} };
    const onDecided = vi.fn();
    const h = render(() => useApprovalDecision(onDecided, client as never));
    await h.decide("a1", "approve", "weil", { q: "ja" });
    // BUG-0483: die Optionen (etwa `withoutPasskey`) bleiben hier ungesetzt.
    expect(client.decideApproval).toHaveBeenCalledWith("a1", "approve", "weil", { q: "ja" }, undefined);
    expect(onDecided).toHaveBeenCalledOnce();
    expect(render(() => useApprovalDecision(onDecided, client as never)).busy).toBe(false);
  });

  it("zeigt den Fehler und bleibt nicht busy", async () => {
    reset();
    const client = { decideApproval: vi.fn(async () => { throw new Error("abgelehnt"); }) };
    frame.current = { api: {} };
    const onDecided = vi.fn();
    const h = render(() => useApprovalDecision(onDecided, client as never));
    await h.decide("a1", "reject");
    const after = render(() => useApprovalDecision(onDecided, client as never));
    expect(onDecided).not.toHaveBeenCalled();
    expect(after.error).toBe("abgelehnt");
    expect(after.busy).toBe(false);
  });

  it("biometrisch: Optionen holen, Assertion senden", async () => {
    reset();
    const client = {
      webauthnAssertOptions: vi.fn(async () => ({ challenge: "c" })),
      decideApprovalBiometric: vi.fn(async () => ({})),
    };
    frame.current = { api: {} };
    const onDecided = vi.fn();
    const h = render(() => useApprovalDecision(onDecided, client as never));
    await h.decideBiometric("a1", "approve", "grund");
    expect(client.webauthnAssertOptions).toHaveBeenCalledWith("a1");
    expect(client.decideApprovalBiometric).toHaveBeenCalledWith("a1", "approve", { id: "assertion" }, "grund");
    expect(onDecided).toHaveBeenCalledOnce();
  });

  it("keepBusyOnSuccess lässt busy nach Erfolg gesetzt (Übersichtskarte)", async () => {
    reset();
    const client = { decideApproval: vi.fn(async () => ({})) };
    frame.current = { api: {} };
    const h = render(() => useApprovalDecision(() => undefined, client as never, true));
    await h.decide("a1", "approve");
    expect(render(() => useApprovalDecision(() => undefined, client as never, true)).busy).toBe(true);
  });
});

describe("useFleetPeers", () => {
  it("addPeer trimmt, meldet Erfolg und lädt die Partner neu", async () => {
    reset();
    const api = {
      fleetPeers: vi.fn(async () => []),
      fleetHello: vi.fn(),
      fleetAddPeer: vi.fn(async () => ({ hostId: "h2" })),
      fleetRemovePeer: vi.fn(async () => ({ ok: true })),
    };
    frame.current = { api };
    const h = render(() => useFleetPeers());
    expect(await h.addPeer(" http://x ", " ABC ")).toBe(true);
    expect(api.fleetAddPeer).toHaveBeenCalledWith("http://x", "ABC");
    expect(api.fleetPeers).toHaveBeenCalledOnce();
    expect(render(() => useFleetPeers()).message).toEqual({ ok: true, text: "Verbunden mit h2." });
  });

  it("removePeer meldet false mit Meldung, wenn der Hub ablehnt", async () => {
    reset();
    const api = { fleetRemovePeer: vi.fn(async () => { throw new Error("nein"); }), fleetPeers: vi.fn(), fleetHello: vi.fn() };
    frame.current = { api };
    const h = render(() => useFleetPeers());
    expect(await h.removePeer("h2")).toBe(false);
    expect(render(() => useFleetPeers()).message).toEqual({ ok: false, text: "nein" });
  });
});

describe("useTeamPairing", () => {
  it("confirm nimmt Code B auf der einladenden Seite, sonst Code A", async () => {
    reset();
    const api = {
      pairingStatus: vi.fn(async () => ({ inviteText: "x" })),
      pins: vi.fn(async () => []),
      confirmCodeA: vi.fn(async () => ({})),
      confirmCodeB: vi.fn(async () => ({})),
    };
    frame.current = { api };
    const joiner = render(() => useTeamPairing());
    expect(await joiner.confirm(" 123 ")).toBe(true);
    expect(api.confirmCodeA).toHaveBeenCalledWith("123");
    reset();
    api.confirmCodeA.mockClear();
    render(() => useTeamPairing());
    // Stand der einladenden Seite: Status mit inviteText
    cells.values[0] = { inviteText: "x", state: "waiting" };
    const inviter = render(() => useTeamPairing());
    expect(await inviter.confirm("456")).toBe(true);
    expect(api.confirmCodeB).toHaveBeenCalledWith("456");
  });
});

describe("useCommandCalls", () => {
  it("hängt den Kontext der Shell an Plan und Ausführung", async () => {
    reset();
    const api = {
      commandPlan: vi.fn(async () => ({})),
      commandExecute: vi.fn(async () => ({})),
      commandTransform: vi.fn(async () => ({})),
    };
    frame.current = { api, shell: { commandContext: () => ({ page: "dashboard" }) } };
    const calls = render(() => useCommandCalls());
    await calls.plan("öffne", { a: "b" });
    await calls.execute("p1");
    await calls.transform("text", "shorten");
    expect(api.commandPlan).toHaveBeenCalledWith("öffne", { page: "dashboard" }, { a: "b" });
    expect(api.commandExecute).toHaveBeenCalledWith("p1", { page: "dashboard" });
    expect(api.commandTransform).toHaveBeenCalledWith("text", "shorten");
  });
});

describe("skillArtifactCalls", () => {
  it("ordnet Projekt, Art und Name den Client-Aufrufen zu", async () => {
    const api = {
      skillArtifact: vi.fn(async () => ({})),
      reviseArtifact: vi.fn(async () => ({})),
      updateArtifact: vi.fn(async () => ({})),
    };
    const calls = skillArtifactCalls(api as never, "/p");
    await calls.load("skill", "s");
    await calls.revise("skill", "s", "prompt", "claude");
    await calls.save("skill", "s", "draft", "hash");
    expect(api.skillArtifact).toHaveBeenCalledWith("/p", "skill", "s");
    expect(api.reviseArtifact).toHaveBeenCalledWith({ project: "/p", kind: "skill", name: "s", prompt: "prompt", adapter: "claude" });
    expect(api.updateArtifact).toHaveBeenCalledWith({ project: "/p", kind: "skill", name: "s", draft: "draft", baseHash: "hash" });
  });
});
