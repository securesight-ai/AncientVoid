import { createSqliteTranscriptStore } from "../../../src/features/search/infrastructure/sqlite-transcript-store.ts";
import { beforeEach, afterEach } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { NormalizedEvent } from "@ancientvoid/contracts";
import { HubDatabase } from "../../../src/composition/db.ts";
import { EventStore } from "../../../src/features/sessions/infrastructure/eventstore.ts";
import { SessionTextIndex, defaultSearchIo } from "../../../src/features/search/index.ts";

/** Gemeinsamer Zustand der Testläufe (je Test frisch, siehe installFixture). */
export const fx = { dir: "", db: undefined as unknown as HubDatabase, store: undefined as unknown as EventStore };

export function idx(opts?: { fts?: boolean }): SessionTextIndex {
  return new SessionTextIndex(createSqliteTranscriptStore(fx.db), fx.dir, { ...opts, io: defaultSearchIo() });
}

export function addSessionRow(id: string, project: string, title: string | null, archived = false): void {
  fx.db.prepare(
    `INSERT INTO sessions (id, adapter, project, status, created_at, adapter_version, title, archived)
     VALUES (?, 'pi', ?, 'idle', '2026-11-22T08:00:00.000Z', '0.1.0', ?, ?)`,
  ).run(id, project, title, archived ? 1 : 0);
}

export async function seed(id: string, events: { seq: number; ts?: string; type: string; summary?: string; payload: Record<string, unknown> }[]): Promise<void> {
  await fx.store.initSession(id);
  await fx.store.append(
    id,
    events.map(
      (e): NormalizedEvent => ({
        seq: e.seq,
        ts: e.ts ?? `2026-11-22T08:0${e.seq % 10}:00.000Z`,
        sessionId: id,
        type: e.type as NormalizedEvent["type"],
        summary: e.summary ?? "",
        payload: e.payload,
        blobRef: null,
      }),
    ),
  );
  await fx.store.flush(id);
}



/** Registriert die Hooks: je Test ein frisches Verzeichnis, eine Datenbank und ein EventStore. */
export function installFixture(): void {
  beforeEach(async () => {
    fx.dir = await mkdtemp(join(tmpdir(), "ancientvoid-transcript-"));
    fx.db = new HubDatabase(join(fx.dir, "hub.db"));
    fx.store = new EventStore(fx.dir);
  });

  afterEach(async () => {
    fx.db.close();
    await rm(fx.dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
}
