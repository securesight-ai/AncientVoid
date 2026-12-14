import type { AccessInventory, AccessState, SecretHold } from "@ancientvoid/contracts";

/** Port: Access-HTTP ohne shared/api (T112.74). */
export interface AccessClient {
  accessState(): Promise<{ data: AccessState; cachedAt: string | null }>;
  accessInventory(): Promise<{ data: AccessInventory; cachedAt: string | null }>;
  accessScan(): Promise<AccessInventory>;
  notifications(after?: number): Promise<{ items: AccessNotice[]; lastId: number; cachedAt: string | null }>;
}

/** Benachrichtigung für offene Zugangs-Hinweise (Felder aus Hub-DTO). */
export interface AccessNotice {
  id: number;
  sessionId: string;
  title: string;
  detail: string | null;
  kind: string;
  messageKey?: string | null;
  params?: Record<string, string | number> | null;
}

/** Port: Pfad in Zwischenablage/Ablage (kein shared/clipboard-copy). */
export interface AccessCopyPort {
  copyPath(text: string): Promise<boolean>;
}

/** Port: Session-Hash aus app/route (kein Feature→app-Import). */
export interface AccessShell {
  sessionHash(sessionId: string, hostId?: string | null, seq?: number | null): string;
}

/** Port: Secret-Hold-Dialog (shared/secret-hold ist nicht allowlisted). */
export interface AccessSecretHoldPort {
  onSecretHold(handler: (held: SecretHold) => Promise<boolean>): () => void;
}
