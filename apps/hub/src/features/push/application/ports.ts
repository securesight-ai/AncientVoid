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


/** Ein Abo, wie es gespeichert ist (Ruhezeiten als rohes JSON). */
export interface PushSubscriptionRecord {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  device: string | null;
  createdAt: string;
  quiet: string | null;
  done: boolean;
  lastOkAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  gone: boolean;
  lastNotificationId: number;
  locale: string | null;
  host: string | null;
}

interface PushSubscriptionWrite {
  endpoint: string;
  p256dh: string;
  auth: string;
  device: string | null;
  createdAt: string;
  quiet: string | null;
  done: boolean;
  locale: string;
  host: string | null;
}

/** Fachlicher Speicher der Push-Abos; SQLite liegt dahinter (T112.125). */
export interface PushSubscriptionRepository {
  /** Legt ein Abo an oder erneuert es; ein neues Abo startet beim jüngsten Hinweis (kein Nachsenden). */
  upsert(sub: PushSubscriptionWrite): void;
  /** true, wenn ein Abo entfernt wurde. */
  remove(endpoint: string): boolean;
  all(): PushSubscriptionRecord[];
  /** Aktive Abos, denen der Hinweis `notificationId` noch nicht zugestellt wurde. */
  pendingFor(notificationId: number): PushSubscriptionRecord[];
  active(): PushSubscriptionRecord[];
  /** Vor dem Senden beansprucht: ein zweites notify() für dieselbe Id sendet nichts. */
  claim(id: number, notificationId: number): void;
  markOk(id: number, at: string): void;
  markFailed(id: number, message: string, at: string, gone: boolean): void;
}
