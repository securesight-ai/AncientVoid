/**
 * Kopie aus shared/display-state.ts (EPIC-P112 T112.77).
 * Nur displayState — nyx braucht keine Labels.
 */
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
