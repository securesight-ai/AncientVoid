/**
 * Die approvals-Klassen für Kern-Tests (EPIC-P106 T106.46).
 *
 * Die Fläche wohnt im Hub (`apps/hub/src/features/approvals`); Kern-Module importieren sie nicht
 * (Regel D1) — aber Tests von `sessions`, `workspace`, `knowledge` und `scan` brauchen die echten,
 * datbankgestützten Klassen, um Freigabe-Abläufe durchzuspielen. Genau dafür steht diese Hilfe
 * (Muster `buildSessionSummary` aus T106.9, `createSessionManager`): ein Ort, beschriftet, nur
 * Tests. Ein Kern-Modul, das sie importiert, wäre ein Regelverstoß und fällt in `check:arch` auf.
 */
import { createApprovalService, createOperationStore } from "../../src/features/approvals/index.ts";

/** Die eine Freigabe-Fläche für Tests: Warteschlange und Protokoll an derselben Datenbank. */
export function hubApprovals(db: Parameters<typeof createApprovalService>[0]) {
  return { approvals: createApprovalService(db), operations: createOperationStore(db) };
}
