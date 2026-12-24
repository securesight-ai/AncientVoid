import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { connectTail, wakeTails } from "../../src/shared/session/ws.ts";

class FakeSocket {
  static last: FakeSocket | undefined;
  sent: string[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((msg: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  constructor() {
    FakeSocket.last = this;
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {}
  push(events: number[], extra: Record<string, unknown> = {}) {
    const batch = events.map((seq) => ({ seq, ts: "", sessionId: "s", type: "system", summary: `#${seq}`, payload: {}, blobRef: null }));
    this.onmessage?.({ data: JSON.stringify({ type: "events", events: batch, highWater: events.at(-1), dropped: false, ...extra }) });
  }
}

describe("connectTail delivers each event once (BUG-0023)", () => {
  beforeEach(() => {
    FakeSocket.last = undefined;
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("fetch", async () => Response.json({ ticket: "one-time-ticket", expiresAt: Date.now() + 30_000 }));
  });

  afterEach(() => vi.unstubAllGlobals());

  it("drops the overlap of a resync or hello replay", async () => {
    const seen: number[] = [];
    const tail = connectTail({ url: "http://hub", token: "t", sessionId: "s", onEvents: (e) => seen.push(...e.map((x) => x.seq)), onState: () => undefined });
    await vi.waitFor(() => expect(FakeSocket.last?.onopen).toBeTypeOf("function"));
    FakeSocket.last!.onopen?.();
    FakeSocket.last!.push([1, 2, 3, 4]);
    FakeSocket.last!.push([3, 4, 5]);
    FakeSocket.last!.push([2]);
    expect(seen).toEqual([1, 2, 3, 4, 5]);
    tail.close();
  });

  it("ADR-0083: Live-Frames kommen getrennt an und stoeren die seq-Buchfuehrung nicht", async () => {
    const seen: number[] = [];
    const frames: { text: string; final: boolean }[] = [];
    const tail = connectTail({
      url: "http://hub",
      token: "t",
      sessionId: "s",
      onEvents: (e) => seen.push(...e.map((x) => x.seq)),
      onFrames: (f) => frames.push(...f.map((x) => ({ text: x.text, final: x.final }))),
      onState: () => undefined,
    });
    await vi.waitFor(() => expect(FakeSocket.last?.onopen).toBeTypeOf("function"));
    FakeSocket.last!.onopen?.();
    FakeSocket.last!.push([1]);
    FakeSocket.last!.onmessage?.({
      data: JSON.stringify({ type: "stream", sessionId: "s", frames: [{ turnId: "t1", stream: "assistant", seq: 0, text: "hal", final: false }, { turnId: "t1", stream: "assistant", seq: 1, text: "lo", final: true }] }),
    });
    FakeSocket.last!.push([2]);
    expect(frames).toEqual([{ text: "hal", final: false }, { text: "lo", final: true }]);
    expect(seen).toEqual([1, 2]); // kein Resync wegen eines Frames
    tail.close();
  });

  it("ADR-0083: ein Frame ohne Abo wirft nichts — Frames sind Wegwerfware", async () => {
    const seen: number[] = [];
    const tail = connectTail({ url: "http://hub", token: "t", sessionId: "s", onEvents: (e) => seen.push(...e.map((x) => x.seq)), onState: () => undefined });
    await vi.waitFor(() => expect(FakeSocket.last?.onopen).toBeTypeOf("function"));
    FakeSocket.last!.onopen?.();
    FakeSocket.last!.onmessage?.({ data: JSON.stringify({ type: "stream", sessionId: "s", frames: [{ turnId: "t1", stream: "assistant", seq: 0, text: "x", final: true }] }) });
    FakeSocket.last!.push([1]);
    expect(seen).toEqual([1]);
    tail.close();
  });

  it("BUG-0026: takes a baseline page as its start instead of resyncing", async () => {
    const seen: number[] = [];
    const tail = connectTail({ url: "http://hub", token: "t", sessionId: "s", onEvents: (e) => seen.push(...e.map((x) => x.seq)), onState: () => undefined });
    await vi.waitFor(() => expect(FakeSocket.last?.onopen).toBeTypeOf("function"));
    FakeSocket.last!.onopen?.();
    FakeSocket.last!.push([401, 402, 403], { baseline: true });
    FakeSocket.last!.push([404]);
    expect(seen).toEqual([401, 402, 403, 404]);
    expect(FakeSocket.last!.sent.some((m) => m.includes("resync"))).toBe(false);
    tail.close();
  });
});

describe("connectTail reports a gap that no resync closes (BUG-0404)", () => {
  beforeEach(() => {
    FakeSocket.last = undefined;
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("fetch", async () => Response.json({ ticket: "one-time-ticket", expiresAt: Date.now() + 30_000 }));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("hub never delivers seq 4: the accepted batch reports the gap exactly once", async () => {
    const seen: number[] = [];
    const gaps: { from: number; to: number }[] = [];
    const tail = connectTail({
      url: "http://hub",
      token: "t",
      sessionId: "s",
      onEvents: (e) => seen.push(...e.map((x) => x.seq)),
      onGap: (gap) => gaps.push(gap),
      onState: () => undefined,
    });
    await vi.waitFor(() => expect(FakeSocket.last?.onopen).toBeTypeOf("function"));
    FakeSocket.last!.onopen?.();
    FakeSocket.last!.push([1, 2, 3]);
    vi.useFakeTimers();
    let resyncs = 0;
    for (const delay of [0, 250, 750, 2000, 5000]) {
      FakeSocket.last!.push([5, 6]);
      expect(seen).toEqual([1, 2, 3]);
      await vi.advanceTimersByTimeAsync(delay);
      resyncs = FakeSocket.last!.sent.filter((m) => m.includes("resync")).length;
    }
    expect(resyncs).toBe(5);
    expect(gaps).toEqual([]);
    // Sixth answer, same gap: accepted — but no longer silently.
    FakeSocket.last!.push([5, 6]);
    expect(seen).toEqual([1, 2, 3, 5, 6]);
    expect(gaps).toEqual([{ from: 4, to: 5 }]);
    FakeSocket.last!.push([7]);
    expect(seen).toEqual([1, 2, 3, 5, 6, 7]);
    expect(gaps).toEqual([{ from: 4, to: 5 }]);
    tail.close();
  });
});

describe("connectTail merkt eine tote Leitung (Standby, Netzwechsel)", () => {
  class LiveSocket extends FakeSocket {
    static readonly OPEN = 1;
    readyState = 1;
  }
  let doc: EventTarget & { visibilityState: string };
  let tickets: number;

  beforeEach(() => {
    vi.useFakeTimers();
    tickets = 0;
    FakeSocket.last = undefined;
    doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("WebSocket", LiveSocket);
    vi.stubGlobal("fetch", async () => {
      tickets += 1;
      return Response.json({ ticket: "t", expiresAt: 0 });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function connected() {
    const states: string[] = [];
    const tail = connectTail({ url: "http://hub", token: "t", sessionId: "s", onEvents: () => undefined, onState: (s) => states.push(s) });
    await vi.advanceTimersByTimeAsync(1);
    FakeSocket.last!.onopen?.();
    answer("welcome");
    return { states, tail };
  }
  const answer = (type: string) => FakeSocket.last!.onmessage?.({ data: JSON.stringify({ type }) });
  const pings = () => FakeSocket.last!.sent.filter((m) => m.includes("ping")).length;

  it("ohne Antwort auf den Ping gilt der Socket als tot und wird ersetzt", async () => {
    const { states, tail } = await connected();
    const first = FakeSocket.last;
    await vi.advanceTimersByTimeAsync(25_000);
    expect(pings()).toBe(1);
    await vi.advanceTimersByTimeAsync(9000);
    expect(states).toEqual(["connecting", "live", "reconnecting"]);
    expect(FakeSocket.last).not.toBe(first);
    tail.close();
  });

  it("eine Antwort hält die Leitung", async () => {
    const { states, tail } = await connected();
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(25_000);
      answer("pong");
    }
    expect(states).toEqual(["connecting", "live"]);
    expect(tickets).toBe(1);
    tail.close();
  });

  it("verdeckt kein Ping; beim Sichtbarwerden sofort", async () => {
    const { tail } = await connected();
    doc.visibilityState = "hidden";
    doc.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(pings()).toBe(0);
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(pings()).toBe(1);
    tail.close();
  });

  it.each([
    ["online", () => window.dispatchEvent(new Event("online"))],
    ["der Hub wieder da ist", () => wakeTails()],
  ])("in der Wartezeit verbindet sie sofort, sobald %s", async (_name, wake) => {
    const { tail } = await connected();
    vi.stubGlobal("fetch", async () => {
      tickets += 1;
      throw new TypeError("Failed to fetch");
    });
    FakeSocket.last!.onclose?.();
    await vi.advanceTimersByTimeAsync(8000);
    const before = tickets;
    wake();
    expect(tickets).toBe(before + 1);
    tail.close();
  });
});
