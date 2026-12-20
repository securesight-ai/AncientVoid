import type { AccessClient, AccessCopyPort, AccessSecretHoldPort, AccessShell } from "./ports.ts";

export type AccessFrame = { api: AccessClient; copy: AccessCopyPort; shell: AccessShell; secretHold: AccessSecretHoldPort };
