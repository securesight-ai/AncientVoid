import type { AttachmentsApiPort, AttachmentsFileViewerPort } from "./application/ports.ts";
import { resetAttachments, wireAttachments } from "./application/frame.ts";
import { AttachmentChips } from "./presentation/AttachmentChips.tsx";
import { AttachmentPicker } from "./presentation/AttachmentPicker.tsx";
import { AttachmentRouteView } from "./presentation/AttachmentRouteView.tsx";
import { LightboxShell } from "./presentation/LightboxShell.tsx";

/** D4: genau ein Parameter, alle Felder Pflicht. */
export interface AttachmentsFeatureDeps {
  api: AttachmentsApiPort;
  renderFileViewer: AttachmentsFileViewerPort;
}

export interface AttachmentsFeature {
  AttachmentPicker: typeof AttachmentPicker;
  AttachmentChips: typeof AttachmentChips;
  AttachmentRouteView: typeof AttachmentRouteView;
  LightboxShell: typeof LightboxShell;
}

export function createAttachmentsFeature(deps: AttachmentsFeatureDeps): AttachmentsFeature {
  resetAttachments();
  wireAttachments({
    api: deps.api,
    renderFileViewer: deps.renderFileViewer,
  });
  return { AttachmentPicker, AttachmentChips, AttachmentRouteView, LightboxShell };
}
