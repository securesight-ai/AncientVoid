/** approvals-Fläche: Freigabe-Warteschlange (ADR-0007) und Protokoll freigegebener Operationen. */
import { ApprovalService } from "./application/approval-service.ts";
import { OperationStore } from "./application/operation-store.ts";
import type { ApprovalsApi, OperationsApi } from "./application/api.ts";
import type { Hasher } from "./application/hasher.ts";
import type { Ids } from "./application/ids.ts";
import { createSqliteApprovalRepository } from "./infrastructure/sqlite-approval-repository.ts";
import { createSqliteOperationRepository } from "./infrastructure/sqlite-operation-repository.ts";
import type { ApprovalsDb, SecureFiles } from "./application/ports.ts";
import { nodeApprovalsHasher, nodeApprovalsIds } from "./infrastructure/crypto.ts";
import { nodeSecureFiles } from "./infrastructure/secure-files.ts";

export type { ApprovalsApi, OperationsApi } from "./application/api.ts";
export type { ApprovalsDb, SecureFiles } from "./application/ports.ts";
export { ApprovalService } from "./application/approval-service.ts";
export { OperationStore } from "./application/operation-store.ts";

/** Genau die Pflicht-Häfen (D4): DB plus Ids/Hasher (node:crypto in infrastructure). */
export interface ApprovalsPorts {
  db: ApprovalsDb;
  ids: Ids;
  hasher: Hasher;
}

export interface ApprovalsBundle {
  approvals: ApprovalsApi;
  operations: OperationsApi;
}

export function defaultApprovalsCrypto(): { ids: Ids; hasher: Hasher } {
  return { ids: nodeApprovalsIds(), hasher: nodeApprovalsHasher() };
}

/** Test-/Script-Fabrik: ApprovalService mit node:crypto hinter den Ports. */
export function createApprovalService(db: ApprovalsDb, timeoutMs?: number): ApprovalService {
  return new ApprovalService(createSqliteApprovalRepository(db), timeoutMs, nodeApprovalsIds(), nodeApprovalsHasher());
}

/** Test-/Script-Fabrik: OperationStore mit node:crypto hinter dem Hasher-Port. */
export function createOperationStore(db: ApprovalsDb): OperationStore {
  return new OperationStore(createSqliteOperationRepository(db), nodeApprovalsHasher());
}

export function createApprovalsFeature(ports: ApprovalsPorts): ApprovalsBundle {
  const ids = ports.ids;
  const hasher = ports.hasher;
  return {
    approvals: new ApprovalService(createSqliteApprovalRepository(ports.db), undefined, ids, hasher),
    operations: new OperationStore(createSqliteOperationRepository(ports.db), hasher),
  };
}

/** Composition verdrahtet SecureFiles; Tests können denselben Default nutzen. */
export function defaultPermissionBridgeFiles(): SecureFiles {
  return nodeSecureFiles();
}
