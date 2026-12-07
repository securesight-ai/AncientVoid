/**
 * Die approvals-Klassen für Kern-Tests (EPIC-P106 T106.46).
 *
 * Die Fläche wohnt im Hub (`apps/hub/src/features/approvals`); Kern-Module importieren sie nicht
 * (Regel D1) — aber Tests von `sessions`, `workspace`, `knowledge` und `scan` brauchen die echten,
 * datbankgestützten Klassen, um Freigabe-Abläufe durchzuspielen. Genau dafür steht diese Hilfe
 * (Muster `buildSessionSummary` aus T106.9, `createSessionManager`): ein Ort, beschriftet, nur
 * Tests. Ein Kern-Modul, das sie importiert, wäre ein Regelverstoß und fällt in `check:arch` auf.
 */
import { ApprovalService } from "../../../../apps/hub/src/features/approvals/application/approval-service.ts";
import { OperationStore } from "../../../../apps/hub/src/features/approvals/application/operation-store.ts";

/** Die eine Freigabe-Fläche für Tests: Warteschlange und Protokoll an derselben Datenbank. */
export function hubApprovals(db: HubDatabaseLike) {
  return { approvals: new ApprovalService(db), operations: new OperationStore(db) };
}

type HubDatabaseLike = ConstructorParameters<typeof ApprovalService>[0];
