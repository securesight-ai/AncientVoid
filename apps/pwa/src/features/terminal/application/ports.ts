/** Port-Typen für terminal (T112.96). */
import type { TerminalList, TerminalTicket } from "@ancientvoid/contracts";

/** Der Ausschnitt der Datenstrecke, den die Seite braucht. */
export interface TerminalStream {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: "open" | "close" | "error" | "message", listener: (event: { data?: unknown }) => void): void;
}

export interface TerminalApiPort {
  terminals(): Promise<TerminalList>;
  terminalTicket(id: string): Promise<TerminalTicket>;
  /** Öffnet die Ticket-Datenstrecke des Ziels. */
  openStream(id: string, ticket: string, cols: number, rows: number, session?: string): TerminalStream;
}

export type LastSession = { target: string; session: string };

/** Letzte Hub-Sitzung: Tab verlassen trennt nur, Zurückkommen hängt wieder an. */
export interface LastSessionPort {
  read(): LastSession | null;
  write(value: LastSession | null): void;
}

/** Zwischenablage; `copy` legt zusätzlich in die Ablage der App. */
export interface TerminalClipboardPort {
  /** False, wenn der Text nicht in der Zwischenablage des Geräts ankam. */
  copy(text: string): Promise<boolean>;
  /** null: dieser Browser kann nicht lesen. */
  read: (() => Promise<string>) | null;
}
