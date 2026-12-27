/** P112 T112.126 — Frame des Moduls approvals: injizierte Ports. Die Instanz entsteht in `createApprovalsFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { ApprovalsClient, ApprovalsTtsPort } from "./ports.ts";
export type ApprovalsFrame = {
  api: ApprovalsClient;
  tts: ApprovalsTtsPort;
  /** Port: die Shell fragt die offenen Anfragen ohnehin ab und meldet jede Änderung. */
  onPendingChange: (fn: () => void) => () => void;
};
