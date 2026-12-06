/**
 * EPIC-P106 T106.10: was `push` von außen braucht, als Ports (ADR-0146).
 * DB-Griff und Einstellungen folgen dem Muster `identity`; die Meldungstexte
 * kommen über `ServerMessages` — notifications sitzt noch in core, dorthin
 * bindet die Composition-Schicht (der einzige direkte Pfad liegt in
 * `infrastructure/server-messages.ts` und fällt mit T106.56).
 */
import type { HubNotification, PushSubscribeInput, PushSubscriptionView } from "@ancientvoid/contracts";

/** Eine ausgeführte Schreibzeile — nur die Zahl geänderter Zeilen interessiert. */
interface PreparedRun {
  readonly changes: number | bigint;
}

/** Die vorbereiteten Statements, die `push` braucht (Lesendes und Schreibendes). */
interface PushStatement {
  run(...params: unknown[]): PreparedRun;
  all(...params: unknown[]): unknown[];
}

/** Der DB-Griff — für `HubDatabase` aus der Composition erfüllt. */
export interface PushDb {
  prepare(sql: string): PushStatement;
}

/** Der Einstellungsspeicher — für `SettingsStore` aus der Composition erfüllt. */
export interface PushSettings {
  get(key: string): string | null;
  set(key: string, value: string | null): void;
}

/** Was tatsächlich sendet — im Ernstfall web-push, im Test ein Fake. */
export type PushSender = (sub: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string, vapid: { subject: string; publicKey: string; privateKey: string }) => Promise<{ statusCode: number }>;

/** Das VAPID-Schlüsselpaar — wird beim Einschalten einmalig erzeugt. */
export interface PushVapid {
  generate(): { publicKey: string; privateKey: string };
}

/** Was `push` von `notifications` braucht: die gerenderten Katalogtexte pro Abo-Sprache. */
export interface ServerMessages {
  render(key: string, locale: "de" | "en", params: Record<string, string | number>): string;
}

/** Die Uhr — Tests geben ihre eigene. */
export type PushClock = () => Date;

/** Eine Zeile der Tabelle `push_subscriptions`, so wie der Dienst sie liest. */
export interface PushRow {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  device: string | null;
  created_at: string;
  quiet: string | null;
  done: number;
  last_ok_at: string | null;
  last_error: string | null;
  last_error_at: string | null;
  gone: number;
  last_notification_id: number;
  locale: string | null;
}

export interface PushOptions {
  sender?: PushSender;
  vapid?: PushVapid;
  render?: ServerMessages;
  hosts?: readonly string[];
  subject?: string;
  hostId?: string;
  now?: PushClock;
  /** Waits before re-sending after a transient failure (timeout, 429, 5xx); tests pass zeros. */
  retryDelaysMs?: readonly number[];
}

/** Was Routes und Hub von push sehen; der Dienst selbst erfüllt ihn. */
export interface PushApi {
  enabled(): boolean;
  setEnabled(on: boolean): void;
  publicKey(): string | null;
  subscribe(input: PushSubscribeInput, device: string | null): { ok: true } | { ok: false; detail: string };
  unsubscribe(endpoint: string): boolean;
  list(device: string | null): PushSubscriptionView[];
  notify(n: HubNotification): Promise<number>;
  test(device: string | null): Promise<{ sent: number; errors: string[] }>;
}
