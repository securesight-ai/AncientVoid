import type {
  AccessClient,
  AccessCopyPort,
  AccessSecretHoldPort,
  AccessShell,
} from "./ports.ts";

let client: AccessClient | null = null;
let copy: AccessCopyPort | null = null;
let shell: AccessShell | null = null;
let secretHold: AccessSecretHoldPort | null = null;

export function wireAccess(next: {
  api: AccessClient;
  copy: AccessCopyPort;
  shell: AccessShell;
  secretHold: AccessSecretHoldPort;
}): void {
  if (client) throw new Error("access already wired");
  client = next.api;
  copy = next.copy;
  shell = next.shell;
  secretHold = next.secretHold;
}

export function resetAccess(): void {
  client = null;
  copy = null;
  shell = null;
  secretHold = null;
}

export function accessApi(): AccessClient {
  if (!client) throw new Error("access: API nicht verdrahtet");
  return client;
}

export function accessCopyPath(text: string): Promise<boolean> {
  if (!copy) throw new Error("access: Copy nicht verdrahtet");
  return copy.copyPath(text);
}

export function accessSessionHash(
  sessionId: string,
  hostId?: string | null,
  seq?: number | null,
): string {
  if (!shell) throw new Error("access: Shell nicht verdrahtet");
  return shell.sessionHash(sessionId, hostId, seq);
}

export function accessOnSecretHold(
  handler: Parameters<AccessSecretHoldPort["onSecretHold"]>[0],
): () => void {
  if (!secretHold) throw new Error("access: SecretHold nicht verdrahtet");
  return secretHold.onSecretHold(handler);
}
