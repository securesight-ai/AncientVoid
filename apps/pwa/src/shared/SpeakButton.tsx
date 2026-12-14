import type { TtsStatus } from "./tts.ts";

/** UI-Entscheidung aus dem Hub-Status: nennt der Knopf einen Grund, ist er aus.
 * Der Knopf selbst lebt im Feature `approvals`; diese Datei bleibt bis T112.120. */
export function ttsBlockReason(status: TtsStatus): "tts.reason_unconfigured" | "tts.reason_unreachable" | null {
  if (status.available) return null;
  // Eine gelaufene Probe (checkedMsAgo) heißt: eingerichtet, aber nicht erreichbar.
  return status.checkedMsAgo !== undefined ? "tts.reason_unreachable" : "tts.reason_unconfigured";
}
