import type { ChatStatusId } from "./status.ts";
import { isBusy, isFailed } from "./status.ts";

/** Dieselben sechs Zustände wie im Kopf der Session-Ansicht. */
export type ChatHeadState = "working" | "asks" | "paused" | "done" | "quiet" | "error";

const FRESH_MS = 10 * 60_000;

export function chatHeadState(status: ChatStatusId, answeredAt: string | null, open: number, now: number = Date.now()): ChatHeadState {
  if (status === "approval") return "asks";
  if (isBusy(status)) return "working";
  if (status === "paused" || status === "interrupted") return "paused";
  if (isFailed(status)) return "error";
  return open === 0 && answeredAt !== null && now - Date.parse(answeredAt) < FRESH_MS ? "done" : "quiet";
}
