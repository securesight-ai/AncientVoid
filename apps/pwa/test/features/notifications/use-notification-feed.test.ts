import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("preact/hooks", async () => (await import("../../support/hook-runtime.ts")).hooks);

const { renderHook } = await import("../../support/hook-runtime.ts");
const { useNotificationFeed } = await import("../../../src/features/notifications/application/use-notification-feed.ts");

type Connection = "connected" | "reconnecting" | "disconnected";
const note = (id: number, kind = "session.turn_end") => ({ id, sessionId: "s1", level: "info", title: `M${id}`, detail: null, kind, createdAt: `2026-12-20T08:00:0${id}.000Z` });

function setup() {
  const hub = { connection: "connected" as Connection, peers: ["tot"], pending: [] as string[] };
  const subs = new Set<() => void>();
  const asked: string[] = [];
  let ownId = 0;
  const own = vi.fn(async () => ({ items: ownId ? [note(ownId)] : [], lastId: ownId, cachedAt: null }));
  // Ein toter Partner antwortet wie im Betrieb erst nach 10 s, mit 502.
  const peer = vi.fn(() => new Promise<never>((_, reject) => setTimeout(() => reject(new Error("502")), 10_000)));
  const sound = { playCategory: vi.fn(), isMuted: () => false, setMuted: () => undefined };
  const pendingApprovals = vi.fn(async () => []);
  const runAction = vi.fn(async () => undefined);
  const frame = {
    api: {
      forHost: (hostId: string | null) => {
        asked.push(hostId ?? "");
        return { notifications: hostId ? peer : own, pendingApprovals, runNotificationAction: runAction };
      },
    },
    hub: {
      connection: () => hub.connection,
      reachablePeers: () => hub.peers,
      pendingSessions: () => hub.pending,
      subscribe: (fn: () => void) => (subs.add(fn), () => subs.delete(fn)),
    },
    sound,
  };
  const change = (next: Partial<typeof hub>) => {
    Object.assign(hub, next);
    subs.forEach((fn) => fn());
  };
  const view = renderHook(() => useNotificationFeed({ current: false }), frame);
  return { runAction, view, own, peer, pendingApprovals, sound, change, arrive: () => (ownId += 1) };
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
let doc: EventTarget & { visibilityState: string };

beforeEach(() => {
  vi.useFakeTimers();
  doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  vi.stubGlobal("document", doc);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Glocke: tote Partner", () => {
  it("eigene Meldungen warten nicht auf einen Partner, der nicht antwortet", async () => {
    const s = setup();
    await tick(30_000);
    // Alle 4 s, trotz 10 s Wartezeit beim Partner.
    expect(s.own.mock.calls.length).toBeGreaterThanOrEqual(7);
    s.view.unmount();
  });

  it("ein abwesender Partner wird nicht gefragt, nach seiner Rückkehr sofort", async () => {
    const s = setup();
    s.change({ peers: [] });
    await tick(12_000);
    s.peer.mockClear();
    await tick(40_000);
    expect(s.peer).not.toHaveBeenCalled();
    s.change({ peers: ["tot"] });
    await tick(1);
    expect(s.peer).toHaveBeenCalledTimes(1);
    s.view.unmount();
  });

  it("scheitert ein angeblich erreichbarer Partner, pausiert er", async () => {
    const s = setup();
    await tick(60_000);
    // Vorher: ohne Pause sechs Abrufe zu je 10 s.
    expect(s.peer.mock.calls.length).toBeLessThanOrEqual(2);
    s.view.unmount();
  });
});

describe("Glocke: Verbindung und verdecktes Fenster", () => {
  const levels = (s: ReturnType<typeof setup>) => (s.view.rerender(), s.view.result.toasts.map((t) => t.level));

  it("die Trennung zeigt der Verbindungshinweis: kein Toast dazu, nach längerer Trennung nur die Entwarnung", async () => {
    const s = setup();
    await tick(10);
    s.change({ connection: "disconnected" });
    await tick(3000);
    s.change({ connection: "connected" });
    await tick(6000);
    expect(levels(s)).toEqual([]);
    s.change({ connection: "disconnected" });
    await tick(20_000);
    expect(levels(s)).toEqual([]);
    s.change({ connection: "connected" });
    expect(levels(s)).toEqual(["success"]);
    s.view.unmount();
  });

  it("scheitert eine Aktion des Nutzers während der Trennung, wird das gemeldet", async () => {
    const s = setup();
    await tick(10);
    s.change({ connection: "disconnected" });
    await tick(10);
    s.runAction.mockRejectedValueOnce(new Error("503"));
    const done = vi.fn();
    await s.view.result.runAction({ ...note(1), hostId: null, key: "#1", action: { path: "/x" } } as never, done);
    expect(levels(s)).toEqual(["error"]);
    expect(done).not.toHaveBeenCalled();
    s.view.unmount();
  });

  it("verdeckt gedrosselt, aber der Ton kommt weiter", async () => {
    const s = setup();
    await tick(10);
    doc.visibilityState = "hidden";
    await tick(5000);
    s.own.mockClear();
    s.arrive();
    await tick(60_000);
    expect(s.own.mock.calls.length).toBe(5);
    expect(s.sound.playCategory).toHaveBeenCalledWith("done");
    s.view.unmount();
  });

  it("offene Fragen des eigenen Hubs kommen aus dem Stand der Shell, ohne eigenen Abruf", async () => {
    const s = setup();
    s.change({ peers: [], pending: ["s1"] });
    await tick(10);
    s.view.result.refreshPending();
    await tick(10);
    s.view.rerender();
    expect([...s.view.result.pendingApprovals]).toEqual(["#s1"]);
    expect(s.pendingApprovals).not.toHaveBeenCalled();
    s.view.unmount();
  });
});
