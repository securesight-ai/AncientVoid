import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { WebSocket } from "ws";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { AdapterRegistry } from "../../../src/composition/adapter-registry.ts";
import { ProcessRunner } from "@ancientvoid/workers";
import { createAdapter as createDummy } from "@ancientvoid/adapter-dummy";
import type { Adapter, AdapterContext, SessionSpec } from "@ancientvoid/contracts";
import { createTailHandler } from "../../../src/features/sessions/presentation/ws.ts";
import { createSessionManager } from "../../../../../apps/hub/test/support/session-manager.ts";

/**
 * BUG-0178 / ADR-0083: echtes Streaming darf keine erfundene Geschichte sein.
 * Bewiesen wird hier beides: (1) die Frames kommen beim Client an, (2) sie werden
 * NICHT persistiert — der Block bleibt das einzige dauerhafte Ereignis (K5/K7).
 */
/** BUG-0367: auf den Zustand warten statt ein festes Zeitfenster zu reißen — unter Last kommen Frames später. */
async function until(check: () => boolean | Promise<boolean>, label: string): Promise<void> {
  const stop = Date.now() + 10_000;
  while (!(await check())) {
    if (Date.now() > stop) throw new Error(`timeout: ${label}`);
    await new Promise((r) => setTimeout(r, 20));
  }
}
const streamFrames = (sent: unknown[]) =>
  sent.filter((m) => (m as { type?: string }).type === "stream").flatMap((m) => (m as { frames: { text: string; stream: string; final: boolean }[] }).frames);

function fakeSocket() {
  const sent: unknown[] = [];
  const handlers = new Map<string, ((...args: unknown[]) => void)[]>();
  const socket = {
    readyState: 1,
    OPEN: 1,
    bufferedAmount: 0,
    send: (data: string) => sent.push(JSON.parse(data)),
    close: () => undefined,
    on: (event: string, cb: (...args: unknown[]) => void) => handlers.set(event, [...(handlers.get(event) ?? []), cb]),
    emit: (event: string, ...args: unknown[]) => (handlers.get(event) ?? []).forEach((cb) => cb(...args)),
  };
  return { socket: socket as unknown as WebSocket, sent };
}

/** Tail wie ein echter Client öffnen: erst `hello` gibt den Strom frei (BUG-0501). */
function openTail(sessions: Parameters<typeof createTailHandler>[0], socket: WebSocket, id: string): void {
  createTailHandler(sessions)(socket, { params: { id } });
  (socket as unknown as { emit: (event: string, raw: Buffer) => void }).emit("message", Buffer.from(JSON.stringify({ type: "hello", lastSeq: 0 })));
}

function withOneBadFrame(inner: Adapter): Adapter {
  return {
    ...inner,
    start: async (spec: SessionSpec, ctx: AdapterContext) => {
      ctx.stream?.({ turnId: "kaputt", stream: "assistant", seq: 0, text: "", final: true });
      ctx.stream?.({ turnId: "kaputt", stream: "erfunden" as "assistant", seq: 0, text: "x", final: true });
      return inner.start(spec, ctx);
    },
  };
}

async function setup(opts: { liveFrames: boolean; bad?: boolean }) {
  const dir = await mkdtemp(join(tmpdir(), "ancientvoid-frames-"));
  const db = new HubDatabase(":memory:");
  const store = new EventStore(dir);
  const registry = new AdapterRegistry();
  const config = { liveFrames: opts.liveFrames, eventsPerSecond: 40, autoStopAfterEvents: 6, giantEvery: 0 };
  registry.register("dummy", opts.bad ? (c: Readonly<Record<string, unknown> | undefined>) => withOneBadFrame(createDummy(c)) : createDummy, config);
  const sessions = createSessionManager({ db: db, events: store, adapters: registry, workers: new ProcessRunner() });
  const record = await sessions.create({ adapter: "dummy", project: dir });
  return { sessions, record, cleanup: async () => { await sessions.shutdown(); await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } };
}

describe("Live-Frames im Hub (BUG-0178, ADR-0083)", () => {
  it("Frames erreichen den Client am ws-Tail", async () => {
    const { sessions, record, cleanup } = await setup({ liveFrames: true });
    try {
      const { socket, sent } = fakeSocket();
      openTail(sessions, socket, record.id);
      await until(() => streamFrames(sent).some((f) => f.stream === "assistant" && f.final), "finaler Assistenten-Frame");
      const frameMsgs = sent.filter((m) => (m as { type?: string }).type === "stream") as {
        sessionId: string;
        frames: { text: string; seq: number; final: boolean; stream: string }[];
      }[];
      expect(frameMsgs.length).toBeGreaterThan(0);
      expect(frameMsgs[0]!.sessionId).toBe(record.id);
      const all = frameMsgs.flatMap((m) => m.frames);
      expect(all.some((f) => f.stream === "assistant" && f.final)).toBe(true);
      expect(all.every((f) => f.text.length > 0)).toBe(true);
    } finally {
      await cleanup();
    }
  });

  it("Frames werden NICHT persistiert — der Block bleibt das einzige Ereignis", async () => {
    const { sessions, record, cleanup } = await setup({ liveFrames: true });
    try {
      const { socket, sent } = fakeSocket();
      openTail(sessions, socket, record.id);
      await until(async () => streamFrames(sent).length > 0 && (await sessions.tail(record.id, 0, 200)).some((e) => e.type === "assistant"), "Frames und gespeicherter Block");
      const stored = await sessions.tail(record.id, 0, 200);
      const assistant = stored.filter((e) => e.type === "assistant");
      expect(assistant.length).toBeGreaterThan(0);
      // Kein einziges Ereignis traegt Frame-Text als eigenen Payload-Wert.
      const frameTexts = sent
        .filter((m) => (m as { type?: string }).type === "stream")
        .flatMap((m) => (m as { frames: { text: string }[] }).frames.map((f) => f.text));
      expect(frameTexts.length).toBeGreaterThan(0);
      for (const text of frameTexts) {
        expect(stored.some((e) => JSON.stringify(e.payload) === JSON.stringify(text))).toBe(false);
      }
      // Der Block traegt den vollen Text (Frame 1 + Frame 2), nicht nur einen Teil.
      const withText = assistant.filter((e) => JSON.stringify(e.payload).includes("dummy assistant"));
      expect(withText.length).toBe(assistant.length);
    } finally {
      await cleanup();
    }
  });

  it("ein kaputter Frame wird abgelehnt, ohne die Session zu stoeren", async () => {
    const { sessions, record, cleanup } = await setup({ liveFrames: true, bad: true });
    try {
      const { socket, sent } = fakeSocket();
      openTail(sessions, socket, record.id);
      await until(async () => streamFrames(sent).length > 0 && (await sessions.tail(record.id, 0, 200)).some((e) => e.type === "assistant"), "gute Frames und gespeicherter Block");
      const all = sent
        .filter((m) => (m as { type?: string }).type === "stream")
        .flatMap((m) => (m as { frames: { text: string; stream: string; turnId: string }[] }).frames);
      expect(all.some((f) => f.turnId === "kaputt")).toBe(false); // leerer Text und Fremd-Stream kamen nie raus
      expect(all.length).toBeGreaterThan(0); // die guten Frames schon
      const stored = await sessions.tail(record.id, 0, 200);
      expect(stored.some((e) => e.type === "assistant")).toBe(true); // Session lief normal weiter
    } finally {
      await cleanup();
    }
  });

  it("ohne liveFrames sendet der Dummy keine Frames (nichts wird vorgetaeuscht)", async () => {
    const { sessions, record, cleanup } = await setup({ liveFrames: false });
    try {
      const { socket, sent } = fakeSocket();
      openTail(sessions, socket, record.id);
      await until(async () => (await sessions.tail(record.id, 0, 200)).some((e) => e.type === "assistant"), "Lauf beendet");
      await new Promise((r) => setTimeout(r, 200)); // Negativ: Abwesenheit lässt sich nur mit einer Frist belegen
      expect(sent.some((m) => (m as { type?: string }).type === "stream")).toBe(false);
      expect(sent.some((m) => (m as { type?: string }).type === "events")).toBe(true);
    } finally {
      await cleanup();
    }
  });
});
