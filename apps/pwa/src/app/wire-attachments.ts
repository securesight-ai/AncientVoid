/**
 * P112 T112.78 — Attachments-Verdrahtung aus wire-frame ausgegliedert (max-lines).
 */
import { h } from "preact";
import { FileViewer } from "../features/files/presentation/FileViewer.tsx";
import { createAttachmentsFeature } from "../features/attachments/index.ts";
import { appHttp } from "../shared/session/http.ts";
import { createAttachmentsHttpClient } from "../features/attachments/infrastructure/api.ts";

const http = createAttachmentsHttpClient(appHttp);

/** Einmal aus wirePwaFrame; liefert die Presentation-Komponenten. */
export function wireAttachmentsFeature(): ReturnType<typeof createAttachmentsFeature> {
  return createAttachmentsFeature({
    api: { forHost: http.forHost },
    renderFileViewer: (props) =>
      h(FileViewer, {
        target: props.target,
        path: props.path,
        displayName: props.displayName,
        hostId: props.hostId,
        source: props.source,
        initialMode: props.initialMode,
      }),
  });
}
