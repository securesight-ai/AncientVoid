import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import type { NormalizedEvent } from "@ancientvoid/contracts";
import type { SessionsApi } from "../../../src/features/sessions/application/api.ts";
import { createTailHandler } from "../../../src/features/sessions/presentation/ws.ts";

/** BUG-0501: Zwischen Verbinden und `hello` darf kein Live-Ereignis vor die Historie. */

const event = (seq: number) => ({ seq }) as NormalizedEvent;

function connect(stored: NormalizedEvent[]) {
  let push: (events: NormalizedEvent[]) => void = () => {};
  const sessions = {
    get: () => ({ lastSeq: stored.length }),
    subscribe: (_id: string, fn: typeof push) => ((push = fn), () => {}),
    subscribeFrames: () => () => {},
    tail: async (_id: string, after: number, limit: number) => stored.filter((e) => e.seq > after).slice(0, limit),
  } as unknown as SessionsApi;
  const seqs: number[] = [];
  const socket = Object.assign(new EventEmitter(), {
    OPEN: 1,
    readyState: 1,
    bufferedAmount: 0,
    close: () => {},
    send: (raw: string) => seqs.push(...((JSON.parse(raw) as { events?: { seq: number }[] }).events ?? []).map((e) => e.seq)),
  });
  createTailHandler(sessions)(socket as never, { params: { id: "s1" } });
  return {
    seqs,
    live: (seq: number) => {
      stored.push(event(seq));
      push([event(seq)]);
    },
    hello: async (lastSeq: number) => {
      socket.emit("message", Buffer.from(JSON.stringify({ type: "hello", lastSeq })));
      await new Promise((resolve) => setTimeout(resolve, 10));
    },
  };
}

describe("Session-Tail vor dem hello (BUG-0501)", () => {
  it("liefert erst die Historie, jedes Ereignis einmal", async () => {
    const tail = connect([event(1), event(2), event(3)]);
    tail.live(4);
    await tail.hello(0);
    expect(tail.seqs).toEqual([1, 2, 3, 4]);
  });

  it("überspringt beim Wiederverbinden keine Lücke", async () => {
    const tail = connect([event(1), event(2), event(3)]);
    tail.live(4);
    await tail.hello(2);
    expect(tail.seqs).toEqual([3, 4]);
  });
});
