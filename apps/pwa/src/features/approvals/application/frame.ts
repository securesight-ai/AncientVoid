/** P112 T112.83 — injizierte API-/TTS-Ports für approvals. */
import type { ApprovalsClient, ApprovalsTtsPort } from "./ports.ts";

export type ApprovalsFrame = {
  api: ApprovalsClient;
  tts: ApprovalsTtsPort;
};

let wired: ApprovalsFrame | null = null;

export function wireApprovals(frame: ApprovalsFrame): void {
  if (wired) throw new Error("approvals already wired");
  wired = frame;
}

export function resetApprovals(): void {
  wired = null;
}

function requireFrame(): ApprovalsFrame {
  if (!wired) throw new Error("approvals not wired");
  return wired;
}

export function approvalsApi(): ApprovalsClient {
  return requireFrame().api;
}

export function approvalsTts(): ApprovalsTtsPort {
  return requireFrame().tts;
}
