/**
 * EPIC-P106 T106.73: die Häfen des Push-Features. Die Feature-Schicht sieht keine Kern-Klassen und
 * keinen Kern-Textbaustein (Regel 3, G4): Datenbank und Einstellungen kommen als Griffe der
 * Composition (Weg B1, ADR-0146), der Meldungstext als Funktion, der Versand als austauschbare Näht.
 */
interface PushStatement {
  run(...params: unknown[]): { changes: number | bigint };
  get(...params: unknown[]): unknown;
  all(...params: unknown[]): unknown[];
}

export interface PushDb {
  prepare(sql: string): PushStatement;
}

export interface SettingsStore {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}

export type PushSender = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string, vapid: { subject: string; publicKey: string; privateKey: string }) => Promise<{ statusCode: number }>;

/** Die i18n-Näht der Server-Meldungen: kommt aus `notifications`, hier als Funktion hereingereicht. */
export type ServerMessageRenderer = (key: string, locale: "de" | "en", params: Record<string, string | number>) => string;

