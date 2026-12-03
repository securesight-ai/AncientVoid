import { readFile } from "node:fs/promises";
import { join } from "node:path";

export {
  WRITER_LEASE_MS,
  DEFAULT_STEER_WAIT_MS,
  TURN_END_SETTLE_MS,
  DEFAULT_HEARTBEAT_MS,
  VALID_TRANSITIONS,
  foldActivities,
  originFromPrompt,
  sessionTitle,
  activityOf,
  readSkillName,
  skillNameFromEvents,
  nativeIdFromEvents,
  limitWindow,
  limitFailureInEvents,
  type SteerMeta,
  type PendingErrorDraft,
  type LiveSession,
  type SessionCreateOptions,
} from "./domain/session-state.ts";

/** Worker-Log lesen — I/O, deshalb außerhalb der Domain (T101.18). */
export async function nativeIdFromWorkerLog(dataDir: string, sessionId: string): Promise<string | undefined> {
  try {
    const text = await readFile(join(dataDir, "workers", `ancientvoid-${sessionId}.log`), "utf8");
    const ids = [...text.matchAll(/"session(?:ID|_id)"\s*:\s*"([^"]+)"/g)];
    return ids.at(-1)?.[1];
  } catch {
    return undefined;
  }
}
