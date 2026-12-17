import type { SecondOpinionRequest } from "@ancientvoid/contracts";
import type { SecondOpinionClaims } from "../domain/second-opinion-consent.ts";

/**
 * EPIC-P117 T117.9 / ADR-0155 §3 „Freigabe“: die Häfen der Zweitmeinung. Strukturell
 * im Feature; `application` bleibt ohne `node:*` — Signieren, Hashen und der Diff-Stand
 * liegen in `infrastructure/`, gebunden in der Composition. Tests besetzen sie mit Fakes.
 */

/** Signieren und Prüfen der Freigabe (Implementierung: HMAC-SHA256, Schlüssel je Hub-Lauf). */
export interface SecondOpinionConsent {
  sign(claims: SecondOpinionClaims, expiresAtMs: number): string;
  /** Eine geprüfte Freigabe: Form und MAC stimmen, die Ansprüche sind die des Hub-Laufs. null: gefälscht, verstümmelt oder von einem früheren Hub-Lauf. */
  verify(token: string): { claims: SecondOpinionClaims; expiresAtMs: number } | null;
}

/** Der Diff-Stand einer Quelle, wie der Entwurf ihn braucht (ADR-0155 §1: `{ baseRef, headSha }`). */
export interface SecondOpinionDiff {
  baseRef: string;
  headSha: string;
  patch: string;
  truncated: boolean;
}

/** Liest den Diff im Arbeitsort der Quelle; `base` ist ihre Basis. `{ error }` benennt, warum es keinen gibt. */
export type SecondOpinionDiffPort = (input: { workdir: string; base: string | null }) => Promise<SecondOpinionDiff | { error: string }>;

/** Was der Zielstart braucht: die journalisierte Absicht und der Prompt — wortgleich, nur im Speicher (K5). */
export interface SecondOpinionOrder {
  request: SecondOpinionRequest;
  prompt: string;
}

/**
 * Ein leeres Verzeichnis je Ziel (ADR-0155 §3 „Ziel“, T117.10): ohne Git, ohne Arbeitsbaum. Der Hub
 * legt es an und entfernt es nach dem Endzustand. Implementierung: `createSecondOpinionDirs`.
 */
export interface SecondOpinionDirs {
  /** Der Pfad für diese Anfrage — jedes Mal derselbe; wirft bei einer Anfrage-ID, die keine UUID ist. */
  make(requestId: string): Promise<string>;
  /** Entfernt das Verzeichnis; ein Fehlschlag oder ein fremder Pfad wird gemeldet, nie geworfen. */
  remove(path: string): Promise<void>;
}

/** Startet das technische Ziel (T117.11). Wirft, wenn nichts gestartet wurde. */
export interface SecondOpinionStarter {
  start(order: SecondOpinionOrder): Promise<void>;
}

/** Die Häfen der Zweitmeinung — fehlen sie, antworten die Routen 501. */
export interface SecondOpinionPorts {
  sha256(text: string): string;
  consent: SecondOpinionConsent;
  diff: SecondOpinionDiffPort;
  start: SecondOpinionStarter;
  /** EPIC-P117 T117.10: die Ziel-Verzeichnisse. */
  dirs: SecondOpinionDirs;
}

/** Der Zielstart ist an diesem Hub nicht umgesetzt (T117.11) — die Route antwortet 501, nach `vorbereitet`. */
export class SecondOpinionStartUnavailable extends Error {
  readonly status = 501;
  constructor() {
    super("Zweitmeinung starten ist an diesem Hub noch nicht umgesetzt (EPIC-P117 T117.11)");
    this.name = "SecondOpinionStartUnavailable";
  }
}
