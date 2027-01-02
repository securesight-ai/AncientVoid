/**
 * EPIC-P106 T106.73: öffentliche Seite des Push-Features (D2). Routen und Komposition halten sich an
 * diese Typen — nie an die Klasse in `push.service.ts`.
 */
import type { HubNotification, PushSubscribeInput, PushSubscriptionView } from "@ancientvoid/contracts";
import type { PushSender } from "./ports.ts";

/**
 * ADR-0026 Nachtrag: Kontakt des Absenders (VAPID `sub`), wenn die Config keinen nennt. Apple weist jede
 * localhost-Angabe mit 403 `BadJwtToken` ab — dann kommt auf keinem iPhone eine Meldung an.
 */
export const DEFAULT_PUSH_SUBJECT = "https://github.com/securesight-ai/AncientVoid";

export interface PushOptions {
  sender?: PushSender;
  hosts?: readonly string[];
  subject?: string;
  preferredHosts?: readonly string[];
  hostId?: string;
  now?: () => Date;
  /** Waits before re-sending after a transient failure (timeout, 429, 5xx); tests pass zeros. */
  retryDelaysMs?: readonly number[];
}

/** T8.3 / ADR-0026: Push als Hinweis — An/Aus, Registrierung, Ansicht, Einzeltest, Rundruf. */
export interface PushFacade {
  enabled(): boolean;
  setEnabled(on: boolean): void;
  publicKey(): string | null;
  subscribe(input: PushSubscribeInput, device: string | null, host?: string | null): { ok: true } | { ok: false; detail: string };
  unsubscribe(endpoint: string): boolean;
  list(device: string | null): PushSubscriptionView[];
  /** `chat`: die Session ist ein Gespräch der Chat-Fläche — eigener Text, und ein Tipp führt dorthin. */
  notify(n: HubNotification, opts?: { chat?: boolean }): Promise<number>;
  test(device: string | null): Promise<{ sent: number; errors: string[] }>;
}
