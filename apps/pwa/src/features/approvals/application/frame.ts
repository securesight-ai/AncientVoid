/** P112 T112.126 — Frame des Moduls approvals: injizierte Ports. Die Instanz entsteht in `createApprovalsFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { ApprovalsClient, ApprovalsTtsPort } from "./ports.ts";
export type ApprovalsFrame = {
  api: ApprovalsClient;
  tts: ApprovalsTtsPort;
};
