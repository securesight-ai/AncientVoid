/**
 * EPIC-P112 T112.52 — I/O-Ports für SessionsService (composition/Scripts/Tests).
 * Application importiert keine Infra; hier bündeln wir session-fs für alle Aufrufer.
 */
import { releaseCodexWriter } from "../features/sessions/infrastructure/codex-writer.ts";
import { sha256Hex } from "../features/sessions/infrastructure/content-hash.ts";
import { join } from "node:path";
import { createUsageSnapshotFile } from "../features/sessions/infrastructure/usage-snapshot-file.ts";
import { createSessionInputs } from "../features/sessions/infrastructure/sqlite-session-inputs.ts";
import {
  hubPathExists,
  nativeIdFromWorkerLog,
  purgeSessionFiles,
} from "../features/sessions/infrastructure/session-fs.ts";
import { terminateSessionWorktreeProcesses } from "@ancientvoid/workers";
import type { SessionInputs, SessionsDb } from "../features/sessions/application/ports.ts";
import type { UsageSnapshotStore } from "../features/sessions/application/session-queries.ts";

export function sessionIoPorts(eventsDirectory: string, dataDir?: string): {
  releaseWriter: ((id: string, native: string, cwd: string) => Promise<string | null>) | undefined;
  pathExists: typeof hubPathExists;
  createId: () => string;
  purgeSessionFiles: (sessionId: string) => Promise<void>;
  readNativeIdFromWorkerLog: typeof nativeIdFromWorkerLog;
  terminateSessionProcesses: typeof terminateSessionWorktreeProcesses;
  sha256Hex: typeof sha256Hex;
  sessionInputs: (db: SessionsDb) => SessionInputs;
  usageSnapshots: UsageSnapshotStore | undefined;
} {
  return {
    releaseWriter: dataDir ? (id, native, cwd) => releaseCodexWriter(dataDir, id, native, cwd) : undefined,
    pathExists: hubPathExists,
    sha256Hex,
    sessionInputs: createSessionInputs,
    createId: () => crypto.randomUUID(),
    purgeSessionFiles: (sessionId) => purgeSessionFiles(eventsDirectory, sessionId),
    readNativeIdFromWorkerLog: nativeIdFromWorkerLog,
    terminateSessionProcesses: terminateSessionWorktreeProcesses,
    // EPIC-P95 AC-P95-10: letzter Kontingentstand je Adapter überlebt den Neustart.
    usageSnapshots: dataDir
      ? createUsageSnapshotFile(join(dataDir, "usage-snapshots.json"), (msg) => console.warn(msg))
      : undefined,
  };
}
