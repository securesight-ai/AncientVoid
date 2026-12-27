import type { AccessKind, AccessInventory, AccessProposalRecord, AccessState, SecretHold } from "@ancientvoid/contracts";

/** Port: Access-HTTP ohne shared/api (T112.74). */
export interface AccessClient {
  accessState(): Promise<{ data: AccessState; cachedAt: string | null }>;
  accessInventory(): Promise<{ data: AccessInventory; cachedAt: string | null }>;
  accessScan(): Promise<AccessInventory>;
  /** EPIC-P124 T124.5: die Vorschläge des Hubs — Ziel, Pfade und Zustand, nie ein Wert. */
  accessProposals(): Promise<{ data: AccessProposalRecord[]; cachedAt: string | null }>;
  /** Lehnt einen offenen Vorschlag ab; die Antwort ist der Datensatz mit seinem Zustand. */
  rejectProposal(id: string): Promise<AccessProposalRecord>;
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

/** Was die App von einem geöffneten Fenster braucht: ob es noch offen ist, und dass es sich schließen lässt. */
export interface AccessWindow {
  readonly closed: boolean;
  close(): void;
}

/** Port: Session-Hash aus app/route (kein Feature→app-Import). */
export interface AccessShell {
  sessionHash(sessionId: string, hostId?: string | null, seq?: number | null): string;
  /** EPIC-P124 T124.5: öffnet die Eingabe-Origin im eigenen Fenster; null, wenn der Browser es blockiert hat. */
  openWindow(url: string): AccessWindow | null;
}

/** Wofür das Fenster geöffnet wird: für einen Vorschlag des Hubs oder ohne (Einstellungen → Zugänge). */
export type AccessProposalTarget = { proposalId: string } | { blank: true } | { notice: string; access?: AccessKind; present?: boolean };

/**
 * EPIC-P124 T124.5: der Dialog, in dem der Mensch einen Vorschlag sieht und das Fenster der
 * Eingabe-Origin öffnet. Die Karte im Chat und die Einstellungen rufen `open`; die eine eingehängte
 * Dialogkomponente hört über `subscribe`.
 */
export interface AccessProposalDialogPort {
  open(target: AccessProposalTarget): void;
  close(): void;
  /** Ruft den Zuhörer sofort mit dem aktuellen Stand und bei jeder Änderung; die Rückgabe meldet ab. */
  subscribe(listener: (target: AccessProposalTarget | null) => void): () => void;
}

/** Port: Secret-Hold-Dialog (shared/secret-hold ist nicht allowlisted). */
export interface AccessSecretHoldPort {
  onSecretHold(handler: (held: SecretHold) => Promise<boolean>): () => void;
}
