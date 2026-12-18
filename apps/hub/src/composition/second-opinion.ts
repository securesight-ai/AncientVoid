/**
 * Composition: Häfen der Zweitmeinung (EPIC-P117 T117.9, ADR-0155 §3) — Hashen, Signieren,
 * Diff-Stand und die Ziel-Verzeichnisse aus der Infrastruktur, der Schlüssel der Freigabe je
 * Hub-Lauf. Den Zielstart bringt die Composition nicht: der Hub startet und begleitet das Ziel selbst (T117.11).
 */
import { randomBytes } from "node:crypto";
import type { SecondOpinionPorts } from "../features/sessions/application/second-opinion-ports.ts";
import { createSecondOpinionDirs } from "../features/sessions/infrastructure/second-opinion-dir.ts";
import { createHmacConsent, sha256Hex } from "../features/sessions/infrastructure/second-opinion-crypto.ts";
import { gitSecondOpinionDiff } from "../features/sessions/infrastructure/second-opinion-diff.ts";

/**
 * Einmal pro Hub-Lauf: der Schlüssel gehört zu diesem Lauf — nach einem Neustart trägt keine Freigabe mehr.
 * `dataDir`: die Ablage des Hubs; unter ihr liegen die leeren Ziel-Verzeichnisse (T117.10).
 */
export function wireSecondOpinion(dataDir: string, warn: (msg: string, fields: Record<string, unknown>) => void = () => undefined): SecondOpinionPorts {
  return {
    sha256: sha256Hex,
    consent: createHmacConsent(randomBytes(32)),
    diff: gitSecondOpinionDiff,
    dirs: createSecondOpinionDirs(dataDir, warn),
  };
}
