// Tier A. EPIC-P112 T112.147 (Vertiefung): Laden, Speichern, Abbruch und Fehlertexte der übrigen Features
// stecken in Hooks der application/ — die Komponenten zeigen nur an. Laufzeit: test/support/hook-runtime.ts.
import { describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook, settle } = await import("../../support/hook-runtime.ts");
const { useFleetPeers } = await import("../../../src/features/fleet/application/use-fleet-peers.ts");
const { useTeamPairing } = await import("../../../src/features/team/application/use-team-pairing.ts");
const { useDesktopState } = await import("../../../src/features/desktop/application/use-desktop-state.ts");
const { useCopyId } = await import("../../../src/features/discovery/application/use-copy-id.ts");
const { useBrowserViewport } = await import("../../../src/features/browser/application/use-browser-viewport.ts");
const { useMockupNotes } = await import("../../../src/features/mockups/application/use-mockup-notes.ts");
const { useMockupDecide } = await import("../../../src/features/mockups/application/use-mockups.ts");
const { useLoopSteer, useFactoryCommand } = await import("../../../src/features/loops/application/use-loop-session.ts");
const { useSpeak } = await import("../../../src/features/approvals/application/use-speak.ts");
const { useCommandRun } = await import("../../../src/features/commands/application/use-command-run.ts");
const { useSkillRecommend } = await import("../../../src/features/composer/application/use-skill-recommend.ts");

describe("fleet und team: onDone nur bei Erfolg", () => {
  it("addPeer und removePeer rufen onDone, wenn der Hub annimmt, sonst nicht", async () => {
    const api = {
      fleetPeers: vi.fn(async () => []),
      fleetHello: vi.fn(async () => ({ hostId: "h1" })),
      fleetAddPeer: vi.fn(async () => ({ hostId: "h2" })),
      fleetRemovePeer: vi.fn(async () => ({ ok: true })),
    };
    const view = renderHook(() => useFleetPeers(), { api });
    const done = vi.fn();
    await view.result.addPeer("u", "c", done);
    expect(done).toHaveBeenCalledTimes(1);
    api.fleetRemovePeer.mockRejectedValueOnce(new Error("nein"));
    await view.result.removePeer("h2", done);
    expect(done).toHaveBeenCalledTimes(1);
    await view.result.removePeer("h2", done);
    expect(done).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("join und confirm rufen onDone nur bei Erfolg; der Takt endet beim Unmount", async () => {
    vi.useFakeTimers();
    const api = {
      pairingStatus: vi.fn(async () => ({ configured: true, state: "idle" })),
      pins: vi.fn(async () => []),
      join: vi.fn(async () => ({})),
      confirmCodeA: vi.fn(async () => ({})),
      confirmCodeB: vi.fn(async () => ({})),
    };
    const view = renderHook(() => useTeamPairing(), { api });
    const done = vi.fn();
    await vi.advanceTimersByTimeAsync(0);
    await view.result.join(" x ", done);
    api.confirmCodeA.mockRejectedValueOnce(new Error("falsch"));
    await view.result.confirm("12345678", done);
    expect(done).toHaveBeenCalledTimes(1);
    view.unmount();
    const calls = api.pairingStatus.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.pairingStatus.mock.calls.length).toBe(calls);
    vi.useRealTimers();
  });
});

describe("useDesktopState", () => {
  it("leert den Text erst, wenn der PC ihn getippt hat, und meldet Ablehnung als error", async () => {
    vi.useFakeTimers();
    const typed = vi.fn();
    let status = "pending";
    const api = {
      state: vi.fn(async () => ({ companions: [], actions: [{ id: "a1", status }] })),
      action: vi.fn(async () => ({ id: "a1", status: "pending" })),
      cancel: vi.fn(),
    };
    const view = renderHook(() => useDesktopState(typed), { api });
    await vi.advanceTimersByTimeAsync(0);
    view.rerender();
    await view.result.send({ companion: "pc", kind: "insert", text: "hi" } as never, "hi");
    view.rerender();
    expect(typed).not.toHaveBeenCalled();
    status = "done";
    await vi.advanceTimersByTimeAsync(1000);
    view.rerender();
    expect(typed).toHaveBeenCalledWith("hi");
    api.action.mockRejectedValueOnce(new Error("Fokus gewechselt"));
    await view.result.send({ companion: "pc", kind: "key", key: "Tab" } as never, "");
    view.rerender();
    expect(view.result.error).toBe("Fokus gewechselt");
    expect(view.result.busy).toBe(false);
    view.unmount();
    vi.useRealTimers();
  });
});

describe("useCopyId", () => {
  it("zeigt die Rückmeldung nur bei Erfolg", async () => {
    const copy = { copyId: vi.fn(async () => false) };
    const view = renderHook(() => useCopyId("abc"), { copy });
    view.result.copyId();
    await settle();
    view.rerender();
    expect(view.result.copied).toBe(false);
    copy.copyId.mockResolvedValueOnce(true);
    view.result.copyId();
    await settle();
    view.rerender();
    expect(view.result.copied).toBe(true);
    view.unmount();
  });
});

describe("useBrowserViewport.pickAt", () => {
  it("liefert die Auswahl an den Aufrufer und meldet Fehler", async () => {
    const api = { browserFrame: vi.fn(), browserPick: vi.fn(async () => ({ selector: "a" })) };
    const onError = vi.fn();
    const view = renderHook(() => useBrowserViewport("s1", false, vi.fn(), onError), { api });
    const picked = vi.fn();
    await view.result.pickAt(1, 2, picked);
    expect(api.browserPick).toHaveBeenCalledWith("s1", 1, 2);
    expect(picked).toHaveBeenCalledWith({ selector: "a" });
    api.browserPick.mockRejectedValueOnce(new Error("kein Element"));
    await view.result.pickAt(1, 2, picked);
    expect(onError).toHaveBeenCalledWith("kein Element");
    expect(picked).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});

describe("mockups", () => {
  const screen = { id: "s", title: "Start" };
  it("Anmerkungen: Senden leert sie, Ablehnung lässt sie und zeigt den Grund", async () => {
    const sendPrompt = vi.fn(async () => ({ ok: true }));
    const frame = { api: {}, device: { copy: vi.fn() }, sendPrompt };
    const view = renderHook(() => useMockupNotes("set", "Titel", "sess", screen as never, "a", 390), frame);
    view.result.setDraft("Knopf größer");
    view.rerender();
    view.result.add();
    view.rerender();
    expect(view.result.notes).toHaveLength(1);
    sendPrompt.mockResolvedValueOnce({ ok: false, detail: "gesperrt" } as never);
    view.result.send();
    await settle();
    view.rerender();
    expect(view.result.notes).toHaveLength(1);
    expect(view.result.status).toContain("gesperrt");
    view.result.send();
    await settle();
    view.rerender();
    expect(view.result.notes).toHaveLength(0);
    expect(view.result.busy).toBe(false);
    view.unmount();
  });

  it("Entscheidung: Erfolg lädt neu, Fehler steht in note", async () => {
    const api = { mockupDecide: vi.fn(async () => ({})) };
    const saved = vi.fn();
    const view = renderHook(() => useMockupDecide(saved), { api });
    view.result.decide("set", "/p", "s1", "b");
    await settle();
    view.rerender();
    expect(api.mockupDecide).toHaveBeenCalledWith("set", expect.anything(), { variants: { s1: "b" } });
    expect(saved).toHaveBeenCalledTimes(1);
    api.mockupDecide.mockRejectedValueOnce(new Error("abgelehnt"));
    view.result.decide("set", "/p", "s1", "b");
    await settle();
    view.rerender();
    expect(view.result.note).toContain("abgelehnt");
    expect(saved).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});

describe("loops", () => {
  it("useLoopSteer meldet Ablehnung und Fehler als Text", async () => {
    const api = { steer: vi.fn(async () => ({ ok: false, detail: "nein" })) };
    const onError = vi.fn();
    const steer = renderHook(() => useLoopSteer(api as never, "s1", onError)).result;
    await steer({ kind: "park" });
    expect(onError).toHaveBeenLastCalledWith("nein");
    api.steer.mockRejectedValueOnce(new Error("Netz"));
    await steer({ kind: "park" });
    expect(onError).toHaveBeenLastCalledWith("Netz");
  });

  it("useFactoryCommand setzt busy und meldet eine Ablehnung", async () => {
    const client = { factoryCommand: vi.fn(async () => ({ ok: false })) };
    const onError = vi.fn();
    const view = renderHook(() => useFactoryCommand(client, "s1", onError));
    await view.result.run({ command: "resume" });
    view.rerender();
    expect(client.factoryCommand).toHaveBeenCalledWith("s1", { command: "resume" });
    expect(onError).toHaveBeenCalledWith("Der Befehl wurde abgelehnt.");
    expect(view.result.busy).toBe(false);
  });
});

describe("useSpeak", () => {
  const tts = (speak: () => Promise<{ ended: Promise<void> }>) => ({
    tts: {
      clipToTtsCap: (text: string) => ({ text, truncated: false }),
      ttsStatus: vi.fn(async () => ({ available: false })),
      ttsPlayer: { speak, stop: vi.fn() },
    },
  });

  it("sperrt den Knopf nach dem Hub-Status und spielt bis zum Ende", async () => {
    const view = renderHook(() => useSpeak("Hallo"), tts(async () => ({ ended: Promise.resolve() })));
    await settle();
    view.rerender();
    expect(view.result.blocked).toBe("tts.reason_unconfigured");
    await view.result.toggle();
    view.rerender();
    expect(view.result.phase).toBe("idle");
    view.unmount();
  });

  it("zeigt den Fehler der Wiedergabe", async () => {
    const view = renderHook(() => useSpeak("Hallo"), tts(async () => { throw new Error("Lautsprecher weg"); }));
    await view.result.toggle();
    view.rerender();
    expect(view.result.phase).toBe("error");
    expect(view.result.error).toBe("Lautsprecher weg");
    view.unmount();
  });
});

describe("useCommandRun", () => {
  const frame = (plan: unknown, execute: unknown) => ({
    api: { commandPlan: vi.fn(async () => plan), commandExecute: vi.fn(async () => execute), commandTransform: vi.fn() },
    shell: { commandContext: () => ({}), field: () => null },
  });
  const read = { id: "p1", steps: [{ op: "nav.open", risk: "read", args: {} }], question: null, refusal: null };

  it("führt einen reinen Lese-Plan sofort aus und meldet das Ende an die Leiste", async () => {
    const f = frame(read, { results: [{ op: "nav.open", ok: true, detail: "", client: { op: "nav.open" } }] });
    const onReadDone = vi.fn();
    const runClient = vi.fn(() => "geöffnet");
    const view = renderHook(() => useCommandRun(false, runClient, onReadDone), f);
    await view.result.submit("öffne x");
    view.rerender();
    expect(runClient).toHaveBeenCalled();
    expect(view.result.results?.[0]?.detail).toBe("geöffnet");
    expect(onReadDone).toHaveBeenCalledTimes(1);
    expect(view.result.busy).toBe(false);
  });

  it("wartet bei Schreib-Plänen und zeigt Planfehler als message", async () => {
    const write = { ...read, steps: [{ op: "x", risk: "write", args: {} }] };
    const f = frame(write, { results: [] });
    const view = renderHook(() => useCommandRun(true, () => "", vi.fn()), f);
    await view.result.submit("lösche x");
    view.rerender();
    expect(f.api.commandExecute).not.toHaveBeenCalled();
    expect(view.result.plan).toBe(write);
    f.api.commandPlan.mockRejectedValueOnce(new Error("Hub weg"));
    await view.result.submit("nochmal");
    view.rerender();
    expect(view.result.message).toBe("Hub weg");
    view.result.reset();
    view.rerender();
    expect(view.result.plan).toBeNull();
  });
});

describe("useSkillRecommend", () => {
  const rec = { mode: "match", kind: "skill", name: "review", description: "d", reason: "r", draft: null };
  const artifact = { path: "p/SKILL.md", content: "alt", hash: "h1", layer: "project" };

  it("lädt die vorhandene Datei, speichert gegen den Hash und fällt bei 409 auf Lesen zurück", async () => {
    const api = {
      skillArtifact: vi.fn(async () => artifact),
      reviseArtifact: vi.fn(),
      updateArtifact: vi.fn(async () => ({ hash: "h2", path: "p/SKILL.md" })),
    };
    const view = renderHook(() => useSkillRecommend(rec as never, "/p", "claude", "Auftrag", api as never));
    await settle();
    view.rerender();
    expect(view.result.artifact).toEqual(artifact);
    view.result.startEdit();
    view.rerender();
    view.result.setDraft("neu");
    view.rerender();
    await view.result.save();
    view.rerender();
    expect(api.updateArtifact).toHaveBeenCalledWith({ project: "/p", kind: "skill", name: "review", draft: "neu", baseHash: "h1" });
    expect(view.result.artifact?.hash).toBe("h2");
    expect(view.result.editing).toBe(false);
    view.result.startEdit();
    view.rerender();
    api.updateArtifact.mockRejectedValueOnce(Object.assign(new Error("Konflikt"), { status: 409 }));
    await view.result.save();
    view.rerender();
    expect(view.result.cardError).not.toBe("");
    expect(api.skillArtifact).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("zeigt den Lesefehler", async () => {
    const api = { skillArtifact: vi.fn(async () => { throw new Error("weg"); }) };
    const view = renderHook(() => useSkillRecommend(rec as never, "/p", "claude", "x", api as never));
    await settle();
    view.rerender();
    expect(view.result.loadError).toBe("weg");
    view.unmount();
  });
});
