/**
 * Composition: Häfen der Zweitmeinung (EPIC-P117 T117.9, ADR-0155 §3) — Hashen, Signieren,
 * Diff-Stand und die Ziel-Verzeichnisse aus der Infrastruktur, der Schlüssel der Freigabe je
 * Hub-Lauf. Der Zielstart ist bis T117.11 eine laute 501: nach `vorbereitet` im Journal, nie still.
 */
import { randomBytes } from "node:crypto";
import {
  SecondOpinionStartUnavailable,
  type SecondOpinionPorts,
  type SecondOpinionStarter,
} from "../features/sessions/application/second-opinion-ports.ts";
import { createSecondOpinionDirs } from "../features/sessions/infrastructure/second-opinion-dir.ts";
import { createHmacConsent, sha256Hex } from "../features/sessions/infrastructure/second-opinion-crypto.ts";
import { gitSecondOpinionDiff } from "../features/sessions/infrastructure/second-opinion-diff.ts";

/** T117.11 startet das Ziel; bis dahin wirft jeder Aufruf, und die Route antwortet 501. */
export const secondOpinionStartUnavailable: SecondOpinionStarter = {
  async start() {
    throw new SecondOpinionStartUnavailable();
  },
};

/**
 * Einmal pro Hub-Lauf: der Schlüssel gehört zu diesem Lauf — nach einem Neustart trägt keine Freigabe mehr.
 * `dataDir`: die Ablage des Hubs; unter ihr liegen die leeren Ziel-Verzeichnisse (T117.10).
 */
export function wireSecondOpinion(dataDir: string, warn: (msg: string, fields: Record<string, unknown>) => void = () => undefined): SecondOpinionPorts {
  return {
    sha256: sha256Hex,
    consent: createHmacConsent(randomBytes(32)),
    diff: gitSecondOpinionDiff,
    start: secondOpinionStartUnavailable,
    dirs: createSecondOpinionDirs(dataDir, warn),
  };
}
