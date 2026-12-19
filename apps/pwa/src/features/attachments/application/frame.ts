/** P112 T112.126 — Frame des Moduls attachments: injizierte Ports. Die Instanz entsteht in `createAttachmentsFeature` und
 * erreicht die Komponenten über den Context der Präsentation (je App-Instanz, kein Modulzustand). */
import type { AttachmentsApiPort, AttachmentsFileViewerPort } from "./ports.ts";
export type AttachmentsFrame = {
  api: AttachmentsApiPort;
  renderFileViewer: AttachmentsFileViewerPort;
};
