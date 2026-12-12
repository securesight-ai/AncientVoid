/**
 * Besitz der approvals-Instanzen (EPIC-P106 T106.46, Weg B1): eine Freigabe-Warteschlange und ein
 * Operations-Protokoll je Hub. Beide hängen an derselben Datenbank, und das Operations-Protokoll
 * wird von `sessions`, `scan` und `knowledge` geteilt — deshalb hier und nicht irgendwo sonst.
 */
import {
  createApprovalsFeature,
  defaultApprovalsCrypto,
  defaultPermissionBridgeFiles,
  type ApprovalsApi,
  type OperationsApi,
} from "../features/approvals/index.ts";
import { createPermissionBridge } from "../features/approvals/presentation/permission-bridge.ts";
import type { ApprovalsDb } from "../features/approvals/application/ports.ts";

export interface ApprovalsWiring {
  db: ApprovalsDb;
}

export interface ApprovalsFeatureWiring {
  approvals: ApprovalsApi;
  operations: OperationsApi;
}

export function wireApprovals(wiring: ApprovalsWiring): ApprovalsFeatureWiring {
  // Die Fabrik der Fläche ist die einzige Stelle, die ihre Dienste kennt (EPIC-P106 T106.46).
  return createApprovalsFeature({ ...wiring, ...defaultApprovalsCrypto() });
}

/** Der MCP-Brief-Träger der Fläche: Freigabe aus Agenten-Sicht (EPIC-P64, Besitz liegt bei approvals). */
export function wirePermissionBridge(opts: { tokens: Parameters<typeof createPermissionBridge>[0]["tokens"]; hubUrl: string; dir: string }) {
  return createPermissionBridge({ ...opts, files: defaultPermissionBridgeFiles() });
}
