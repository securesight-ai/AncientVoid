/**
 * EPIC-P112 T112.52 — I/O-Ports für SessionsService (composition/Scripts/Tests).
 * Application importiert keine Infra; hier bündeln wir session-fs für alle Aufrufer.
 */
import { sha256Hex } from "../features/sessions/infrastructure/content-hash.ts";
import { createSessionInputs } from "../features/sessions/infrastructure/sqlite-session-inputs.ts";
import {
  hubPathExists,
  nativeIdFromWorkerLog,
  purgeSessionFiles,
} from "../features/sessions/infrastructure/session-fs.ts";
import { terminateSessionWorktreeProcesses } from "@ancientvoid/workers";
import type { SessionInputs, SessionsDb } from "../features/sessions/application/ports.ts";

export function sessionIoPorts(eventsDirectory: string): {
  pathExists: typeof hubPathExists;
  createId: () => string;
  purgeSessionFiles: (sessionId: string) => Promise<void>;
  readNativeIdFromWorkerLog: typeof nativeIdFromWorkerLog;
  terminateSessionProcesses: typeof terminateSessionWorktreeProcesses;
  sha256Hex: typeof sha256Hex;
  sessionInputs: (db: SessionsDb) => SessionInputs;
} {
  return {
    pathExists: hubPathExists,
    sha256Hex,
    sessionInputs: createSessionInputs,
    createId: () => crypto.randomUUID(),
    purgeSessionFiles: (sessionId) => purgeSessionFiles(eventsDirectory, sessionId),
    readNativeIdFromWorkerLog: nativeIdFromWorkerLog,
    terminateSessionProcesses: terminateSessionWorktreeProcesses,
  };
}
