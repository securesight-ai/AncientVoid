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
  /** Erkennt das Verzeichnis eines Ziels (T117.11): der Wiederanlauf liest nur die Journale von Zielen und ihren Quellen. */
  istZiel(path: string): boolean;
}

/**
 * Startet das technische Ziel eines Auftrags (T117.11). Optional: fehlt er, startet der Hub das Ziel selbst und
 * begleitet es (`SecondOpinionLife`); Tests setzen einen Zähler oder Fake, der nichts journalisiert.
 */
export interface SecondOpinionStarter {
  start(order: SecondOpinionOrder): Promise<void>;
}

/** Die Häfen der Zweitmeinung — fehlen sie, antworten die Routen 501. Der Zielstart (T117.11) fehlt nur in Tests, die ihn zählen. */
export interface SecondOpinionPorts {
  sha256(text: string): string;
  consent: SecondOpinionConsent;
  diff: SecondOpinionDiffPort;
  start?: SecondOpinionStarter | undefined;
  /** EPIC-P117 T117.10: die Ziel-Verzeichnisse. */
  dirs: SecondOpinionDirs;
}
