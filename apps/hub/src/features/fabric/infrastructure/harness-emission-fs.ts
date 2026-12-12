/**
 * EPIC-P96 T96.13b / REPAIR-3: Factory-Harness schreibt Evidence-Dateien,
 * Hub liest sie (ADR-0143 Rollengrenze). Kein Hook-Egress.
 * P112 T112.55: aufgeteilt (N11 ≤400).
 */

export { fabricEvidenceAttemptDir } from "./harness-emission-shared.ts";
export { writeFactoryHarnessFiles } from "./harness-emission-write.ts";
export { readFactoryHarnessFiles } from "./harness-emission-read.ts";
