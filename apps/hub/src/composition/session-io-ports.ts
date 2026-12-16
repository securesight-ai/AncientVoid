/**
 * EPIC-P112 T112.52 — I/O-Ports für SessionsService (composition/Scripts/Tests).
 * Application importiert keine Infra; hier bündeln wir session-fs für alle Aufrufer.
 */
import {
  hubPathExists,
  nativeIdFromWorkerLog,
  purgeSessionFiles,
} from "../features/sessions/infrastructure/session-fs.ts";
import { terminateSessionWorktreeProcesses } from "@ancientvoid/workers";

export function sessionIoPorts(eventsDirectory: string): {
  pathExists: typeof hubPathExists;
  createId: () => string;
  purgeSessionFiles: (sessionId: string) => Promise<void>;
  readNativeIdFromWorkerLog: typeof nativeIdFromWorkerLog;
  terminateSessionProcesses: typeof terminateSessionWorktreeProcesses;
} {
  return {
    pathExists: hubPathExists,
    createId: () => crypto.randomUUID(),
    purgeSessionFiles: (sessionId) => purgeSessionFiles(eventsDirectory, sessionId),
    readNativeIdFromWorkerLog: nativeIdFromWorkerLog,
    terminateSessionProcesses: terminateSessionWorktreeProcesses,
  };
}
