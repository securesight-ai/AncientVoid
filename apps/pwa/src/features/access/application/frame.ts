import type { AccessClient, AccessCopyPort, AccessProposalDialogPort, AccessSecretHoldPort, AccessShell } from "./ports.ts";

export type AccessFrame = {
  api: AccessClient;
  copy: AccessCopyPort;
  shell: AccessShell;
  secretHold: AccessSecretHoldPort;
  /** EPIC-P124 T124.5: der eine Zugang-Dialog dieser App-Instanz. */
  proposalDialog: AccessProposalDialogPort;
};
