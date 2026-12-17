/**
 * BUG-0397 — ein Flush, der die Festplatte nicht erreicht, darf nicht wie ein gespeicherter aussehen.
 * Der Weg ist real (append → flushOne mit echtem open/write/close); nur die eine Systemcall-Naht
 * wird zum Scheitern gebracht: `sync` über den FileHandle-Prototyp, `close` über das offene Handle.
 */
import { mkdtemp, open, rm } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { NormalizedEvent } from "@ancientvoid/contracts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";

/** Debounce des Stores (dort privat) — die Tests stellen die Uhr darauf. */
const FSYNC_INTERVAL_MS = 100;

function ev(sessionId: string, seq: number): NormalizedEvent {
  return { seq, ts: new Date().toISOString(), sessionId, type: "assistant", summary: `event ${seq}`, payload: {}, blobRef: null };
}

const codeOf = (err: unknown): string => (err instanceof Error && "code" in err ? String(err.code) : "?");

/** Testsonde: die bis zum Flush offenen Einträge — im Store privat, sonst nirgends sichtbar. */
interface OpenEntries {
  pending: Map<string, { handle: FileHandle }>;
}

/** Lässt `FileHandle.sync()` für jedes Handle mit `code` ablehnen und zählt jeden Aufruf — auch den echten nach `recover`. */
async function failSync(dir: string, code: string): Promise<{ attempts: () => number; recover: () => void; restore: () => void }> {
  const probe = await open(join(dir, "probe"), "a");
  const prototype = Object.getPrototypeOf(probe) as { sync: (this: FileHandle) => Promise<void> };
  await probe.close();
  const real = prototype.sync;
  let failing = true;
  let attempts = 0;
  prototype.sync = async function (this: FileHandle) {
    attempts++;
    if (failing) throw Object.assign(new Error(`${code}: i/o error, fsync 'events.jsonl'`), { code });
    return real.call(this);
  };
  return {
    attempts: () => attempts,
    recover: () => void (failing = false),
    restore: () => void (prototype.sync = real),
  };
}

/** Wartet (begrenzt), bis `check` gilt — Nachgeben an die Ereignisschleife statt festem Schlaf. */
async function until(check: () => boolean, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) throw new Error("bis zur Frist nicht erfüllt");
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

describe("EventStore — Flush erreicht die Platte nicht (BUG-0397)", () => {
  const dirs: string[] = [];
  afterEach(async () => {
    vi.useRealTimers();
    await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })));
  });
  const tmp = async () => {
    const dir = await mkdtemp(join(tmpdir(), "ancientvoid-fsync-"));
    dirs.push(dir);
    return dir;
  };

  it("sync() lehnt mit EIO ab: gemeldet mit Session-ID, flush löst weiter auf, der nächste flush versucht es erneut", async () => {
    const dir = await tmp();
    const reported: { sessionId: string; code: string }[] = [];
    const store = new EventStore(dir, {
      onFlushError: (sessionId, err) => void reported.push({ sessionId, code: codeOf(err) }),
    });
    await store.initSession("s1");
    const sync = await failSync(dir, "EIO");
    try {
      await store.append("s1", [ev("s1", 1), ev("s1", 2)]);
      await expect(store.flush("s1")).resolves.toBeUndefined();
      expect(reported).toEqual([{ sessionId: "s1", code: "EIO" }]);
      const failedAttempts = sync.attempts();

      sync.recover();
      await expect(store.flush("s1")).resolves.toBeUndefined();
      expect(sync.attempts()).toBe(failedAttempts + 1);
      expect(reported).toHaveLength(1);
      expect((await store.replay("s1")).map((e) => e.seq)).toEqual([1, 2]);
    } finally {
      sync.restore();
    }
  });

  it("ein Fehlschlag plant keinen eigenen Wiederholungsversuch — erst der nächste Append führt wieder zum Flush", async () => {
    // Nur die Debounce-Uhr: Datei-I/O bleibt echt, die Versuche bleiben abzählbar.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const dir = await tmp();
    const reported: { sessionId: string; code: string }[] = [];
    const store = new EventStore(dir, {
      onFlushError: (sessionId, err) => void reported.push({ sessionId, code: codeOf(err) }),
    });
    await store.initSession("s1");
    const sync = await failSync(dir, "EIO");
    try {
      await store.append("s1", [ev("s1", 1)]);
      await vi.advanceTimersByTimeAsync(FSYNC_INTERVAL_MS);
      await until(() => reported.length === 1);
      expect(sync.attempts()).toBe(1);

      await vi.advanceTimersByTimeAsync(FSYNC_INTERVAL_MS * 50);
      expect(sync.attempts()).toBe(1);

      await store.append("s1", [ev("s1", 2)]);
      expect(sync.attempts()).toBe(1);
      await vi.advanceTimersByTimeAsync(FSYNC_INTERVAL_MS);
      await until(() => reported.length === 2);
      expect(sync.attempts()).toBe(2);
      expect(reported).toEqual([
        { sessionId: "s1", code: "EIO" },
        { sessionId: "s1", code: "EIO" },
      ]);
    } finally {
      sync.restore();
      await store.flush("s1");
    }
  });

  it("nur close() scheitert: gemeldet, danach ist der Eintrag frei — das Journal war schon durable", async () => {
    const dir = await tmp();
    const reported: { sessionId: string; code: string }[] = [];
    const store = new EventStore(dir, {
      onFlushError: (sessionId, err) => void reported.push({ sessionId, code: codeOf(err) }),
    });
    await store.initSession("s2");
    await store.append("s2", [ev("s2", 1)]);
    // `close` ist in Node eine Eigenschaft des einzelnen Handles (nicht des Prototyps) — also dort versetzt.
    const entry = (store as unknown as OpenEntries).pending.get("s2");
    if (!entry) throw new Error("kein offener Eintrag — der Append bleibt bis zum Flush offen");
    const close = vi.spyOn(entry.handle, "close").mockRejectedValue(Object.assign(new Error("EIO: i/o error, close"), { code: "EIO" }));
    try {
      await store.flush("s2");
      expect(reported).toEqual([{ sessionId: "s2", code: "EIO" }]);
      expect(close).toHaveBeenCalledTimes(1);

      // Node gibt das Handle auch bei diesem Fehler frei (danach EBADF): ein zweiter Versuch könnte
      // nur scheitern und würde denselben Fehler erneut melden.
      await store.flush("s2");
      expect(close).toHaveBeenCalledTimes(1);
      expect(reported).toHaveLength(1);
    } finally {
      close.mockRestore();
      await entry.handle.close();
    }
  });
});
