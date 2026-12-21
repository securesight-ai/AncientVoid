import type { ExternalJobInfo } from "@ancientvoid/contracts";

// Regel 7: Typkopier statt Querkante — das Original liegt seit T106.21 in features/issues.
export interface WorkflowRunView {
  workflow: string;
  runName: string;
  status: string;
  conclusion: string | null;
  event: string;
  url: string;
  atUtc: string;
}

export function workflowStatus(run: Pick<WorkflowRunView, "status" | "conclusion">): ExternalJobInfo["status"] {
  if (run.status === "in_progress") return "running";
  if (run.status === "queued" || run.status === "waiting" || run.status === "pending") return "queued";
  if (run.status !== "completed") return "unknown";
  switch (run.conclusion) {
    case "success":
      return "succeeded";
    case "failure":
      return "failed";
    case "cancelled":
      return "cancelled";
    case "skipped":
      return "skipped";
    default:
      return "unknown";
  }
}
