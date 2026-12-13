/**
 * Kopie aus shared/display-state.ts (EPIC-P112 T112.66).
 * statusLabel lokal, damit overview shared/status nicht braucht.
 */
const STATUS_LABEL: Record<string, string> = {
  starting: "startet",
  working: "arbeitet",
  idle: "bereit",
  waiting_approval: "Freigabe nötig",
  parked: "pausiert",
  stopped: "beendet",
  error: "Fehler",
  interrupted: "unterbrochen",
};

function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status;
}

export type DisplayState = "working" | "approval" | "question" | "done" | "error" | "quiet";

export interface DisplayInput {
  status: string;
  question?: boolean;
  unseen?: boolean;
}

export function displayState({ status, question = false, unseen = false }: DisplayInput): DisplayState {
  switch (status) {
    case "starting":
    case "working":
    case "stopping":
      return "working";
    case "waiting_approval":
      return question ? "question" : "approval";
    case "error":
    case "interrupted":
      return "error";
    case "idle":
      return unseen ? "done" : "quiet";
    case "parked":
    case "stopped":
      return "quiet";
    default:
      return "error";
  }
}

export function displayLabel(input: DisplayInput): string {
  const state = displayState(input);
  if (state === "question") return "Frage";
  if (state === "done") return "fertig";
  return statusLabel(input.status);
}

export function needsYou(state: DisplayState): boolean {
  return state === "approval" || state === "question" || state === "done" || state === "error";
}
