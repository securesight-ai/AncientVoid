import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announceDataFreshness } from "../../src/shared/session/freshness.ts";
import { EMPTY_HUB_STATUS, getHubStatus, publishHubStatus, subscribeHubStatus } from "../../src/app/shell/hub-status.ts";
import { OVERVIEW_INTEREST, SHELL_INTEREST } from "../../src/app/hub-poll.ts";
import { classifyGateError } from "../../src/app/token-gate.ts";
import { createHubPoll, type HubPollApi } from "../../src/features/fleet/application/hub-poll.ts";

/** Der eine Abruf der Shell entscheidet über „verbunden / verbinde neu / getrennt“ — die Regeln dazu. */

const session = (id: string, status = "idle") => ({ id, status, metrics: { cost: "native" } }) as never;
const host = (state: string, lastSyncAt: string, self = false) => ({ hostId: self ? "ich" : "partner", self, state, lastSyncAt }) as never;
const httpError = (status: number) => Object.assign(new Error(String(status)), { status });
const STORED = "2026-12-20T08:00:00.000Z";

type Mode = "live" | "cached" | "down" | "hang";

function setup() {
  const net = { fleet: "live" as Mode, others: "live" as Mode, usageFails: false };
  const aborted = (init: RequestInit) =>
    new Promise<never>((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
  const live = <T>(value: T) => {
    announceDataFreshness(new Response("{}"));
    return value;
  };
  const other = async <T>(value: T, init: RequestInit): Promise<T> => {
    await null; // wie im Netz: keine Antwort im selben Schritt
    if (net.others === "hang") return aborted(init);
    if (net.others !== "live") throw httpError(503);
    return live(value);
  };
  const fleetData = { hosts: [] as never[], sessions: [session("s1")] };
  const api = {
    fleet: vi.fn(async (init: RequestInit) => {
      await null;
      if (net.fleet === "hang") return aborted(init);
      if (net.fleet === "down") throw new TypeError("Failed to fetch");
      if (net.fleet === "cached") return { data: fleetData, cachedAt: STORED };
      return live({ data: { ...fleetData }, cachedAt: null });
    }),
    sessions: vi.fn(async () => ({ data: [session("s1")], cachedAt: null })),
    approvals: vi.fn((init: RequestInit) => other([] as never[], init)),
    adapters: vi.fn((init: RequestInit) => other([{ id: "a" }, { id: "b" }] as never[], init)),
    usage: vi.fn(async (id: string) => {
      if (net.usageFails && id === "b") throw httpError(500);
      return { supported: id !== "a" } as never;
    }),
  } satisfies HubPollApi<never>;
  const recovered = vi.fn();
  return { net, api, recovered, fleetData, poll: createHubPoll<never>({
    api,
    status: { get: getHubStatus as never, publish: publishHubStatus, reset: () => publishHubStatus(EMPTY_HUB_STATUS) },
    isUnreachable: (err) => classifyGateError(err) === "unreachable",
    noteContact: () => undefined,
    onRecovered: recovered,
  }) };
}

const connection = () => getHubStatus().connection;
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
let doc: EventTarget & { visibilityState: string; documentElement: { dataset: Record<string, string> } };
let release: (() => void) | undefined;

beforeEach(() => {
  vi.useFakeTimers();
  doc = Object.assign(new EventTarget(), { visibilityState: "visible", documentElement: { dataset: {} } });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", new EventTarget());
});
afterEach(() => {
  release?.();
  release = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Verbindung: kein Fehlalarm", () => {
  it("ein einzelner Aussetzer warnt nicht, zwei in Folge schon", async () => {
    const { net, poll } = setup();
    release = poll.hold(OVERVIEW_INTEREST);
    await tick(10);
    net.fleet = net.others = "down";
    await tick(3000);
    expect(connection()).toBe("connected");
    net.fleet = net.others = "live";
    await tick(3000);
    net.fleet = net.others = "down";
    await tick(3000);
    expect(connection()).toBe("connected");
    await tick(3000);
    expect(connection()).toBe("disconnected");
    expect(getHubStatus().connected).toBe(false);
    expect(doc.documentElement.dataset["conn"]).toBe("off");
  });

  it("scheitern nur Kontingent-Abrufe, bleibt die Verbindung und der Rest der Zahlen", async () => {
    const { net, poll, api } = setup();
    net.usageFails = true;
    release = poll.hold(OVERVIEW_INTEREST);
    await tick(70_000);
    expect(api.usage).toHaveBeenCalled();
    expect(connection()).toBe("connected");
    expect(getHubStatus().error).toBe("");
    expect(getHubStatus().usage).toEqual({ a: { supported: false } });
  });

  it("eine gespeicherte Antwort ist kein Beleg für Verbindung, ihre Zeit bleibt der Stand (K10)", async () => {
    const { net, poll } = setup();
    net.fleet = "cached";
    net.others = "down";
    release = poll.hold(OVERVIEW_INTEREST);
    await tick(10);
    expect(getHubStatus().sessions).toHaveLength(1);
    await tick(3000);
    expect(connection()).toBe("disconnected");
    expect(getHubStatus().lastOkAt).toBe(Date.parse(STORED));
  });

  it("antwortet der Hub anderen Abrufen, ist eine hängende Flotten-Sicht ein Ladefehler, keine Trennung", async () => {
    const { net, poll } = setup();
    release = poll.hold(OVERVIEW_INTEREST);
    await tick(10);
    net.fleet = "hang";
    await tick(25_000);
    expect(connection()).toBe("connected");
    expect(getHubStatus().error).not.toBe("");
  });

  it("verdeckt gescheiterte Abrufe zählen nicht; beim Zurückkehren wird sofort neu gefragt", async () => {
    const { net, poll, api } = setup();
    release = poll.hold(OVERVIEW_INTEREST);
    await tick(10);
    doc.visibilityState = "hidden";
    net.fleet = net.others = "down";
    await tick(120_000);
    expect(connection()).toBe("connected");
    net.fleet = net.others = "live";
    doc.visibilityState = "visible";
    const before = api.fleet.mock.calls.length;
    doc.dispatchEvent(new Event("visibilitychange"));
    await tick(1);
    expect(api.fleet.mock.calls.length).toBe(before + 1);
    expect(connection()).toBe("connected");
  });
});

describe("Verbindung: neu verbinden", () => {
  async function lost() {
    const s = setup();
    release = s.poll.hold(OVERVIEW_INTEREST);
    await tick(10);
    s.net.fleet = s.net.others = "down";
    await tick(6000);
    expect(connection()).toBe("disconnected");
    return s;
  }

  it("fragt sofort, zeigt den Versuch und danach verbunden", async () => {
    const { net, poll, api, recovered } = await lost();
    net.fleet = net.others = "live";
    const before = api.fleet.mock.calls.length;
    void poll.retry();
    expect(connection()).toBe("reconnecting");
    expect(api.fleet.mock.calls.length).toBe(before + 1);
    await tick(100);
    // Auch ein sofortiges Ergebnis bleibt lange genug sichtbar, um gesehen zu werden.
    expect(connection()).toBe("reconnecting");
    await tick(700);
    expect(connection()).toBe("connected");
    expect(recovered).toHaveBeenCalledTimes(1);
  });

  it("ein hängender Versuch endet nach der Frist in getrennt", async () => {
    const { net, poll } = await lost();
    net.fleet = net.others = "hang";
    void poll.retry();
    await tick(5000);
    expect(connection()).toBe("reconnecting");
    await tick(1500);
    expect(connection()).toBe("disconnected");
  });

  it("eine Entscheidung während des Versuchs lässt seine Abrufe laufen und holt erst danach nach", async () => {
    const { net, poll, api } = await lost();
    net.fleet = net.others = "hang";
    void poll.retry();
    await tick(300);
    const asked = api.fleet.mock.calls.length;
    poll.refresh();
    await tick(3000);
    expect(api.fleet.mock.calls.length).toBe(asked);
    expect(connection()).toBe("reconnecting");
    net.fleet = net.others = "live";
    await tick(3000);
    expect(api.fleet.mock.calls.length).toBe(asked + 1);
    expect(connection()).toBe("connected");
  });

  it("„online“ verbindet ohne Zutun neu", async () => {
    const { net } = await lost();
    net.fleet = net.others = "live";
    window.dispatchEvent(new Event("online"));
    expect(connection()).toBe("reconnecting");
    await tick(800);
    expect(connection()).toBe("connected");
  });
});

describe("Last", () => {
  it("nie zwei Abrufe zugleich, auch wenn der Hub langsamer als der Takt ist", async () => {
    const { net, poll, api } = setup();
    let open = 0;
    let most = 0;
    api.fleet.mockImplementation(async () => {
      most = Math.max(most, ++open);
      await new Promise((r) => setTimeout(r, 5000));
      open -= 1;
      return { data: { hosts: [], sessions: [] }, cachedAt: null };
    });
    net.others = "live";
    release = poll.hold(OVERVIEW_INTEREST);
    await tick(60_000);
    expect(most).toBe(1);
  });

  it("Übersicht: höchstens 21 Flotten- und Freigabe-Abrufe je Minute, Kontingent alle 30 s, verdeckt gedrosselt", async () => {
    const { poll, api } = setup();
    release = poll.hold(OVERVIEW_INTEREST);
    await tick(59_900);
    expect(api.fleet.mock.calls.length).toBe(20);
    expect(api.approvals.mock.calls.length).toBe(20);
    expect(api.adapters.mock.calls.length).toBe(2);
    // „a“ kennt kein Kontingent und wird nicht noch einmal gefragt.
    expect(api.usage.mock.calls.map((c) => c[0])).toEqual(["a", "b", "b"]);
    doc.visibilityState = "hidden";
    await tick(3000);
    api.fleet.mockClear();
    await tick(60_000);
    expect(api.fleet.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it("eine offene Session allein fragt im ruhigen Takt und ohne Adapter", async () => {
    const { poll, api } = setup();
    release = poll.hold(SHELL_INTEREST);
    await tick(59_900);
    expect(api.fleet.mock.calls.length).toBe(6);
    expect(api.adapters).not.toHaveBeenCalled();
  });

  it("scheitert im ruhigen Takt ein Abruf, folgt der nächste zügig — auch wenn eine späte Antwort dazwischenkommt", async () => {
    const { net, poll } = setup();
    release = poll.hold(SHELL_INTEREST);
    await tick(10);
    net.fleet = net.others = "down";
    window.dispatchEvent(new Event("offline"));
    await tick(5);
    announceDataFreshness(new Response("{}"));
    await tick(7000);
    expect(connection()).toBe("disconnected");
  });

  it("nach dem letzten Halter ruht der Abruf und der Stand ist leer", async () => {
    const { poll, api } = setup();
    poll.hold(OVERVIEW_INTEREST)();
    await tick(10);
    api.fleet.mockClear();
    await tick(30_000);
    expect(api.fleet).not.toHaveBeenCalled();
    expect(getHubStatus().loaded).toBe(false);
  });

  it("ein Abruf ohne Neuigkeit zeichnet nichts neu — auch nicht wegen der Sync-Zeit eines Hosts", () => {
    publishHubStatus({ sessions: [session("s1")], hosts: [host("reachable", "1", true)], lastOkAt: 1 });
    const fn = vi.fn();
    const off = subscribeHubStatus(fn);
    const before = getHubStatus();
    publishHubStatus({ sessions: [session("s1")], hosts: [host("reachable", "2", true)], lastOkAt: 2 });
    expect(fn).not.toHaveBeenCalled();
    expect(getHubStatus().sessions).toBe(before.sessions);
    expect(getHubStatus().lastOkAt).toBe(2);
    publishHubStatus({ sessions: [session("s1", "working")] });
    expect(fn).toHaveBeenCalledTimes(1);
    off();
  });
});
