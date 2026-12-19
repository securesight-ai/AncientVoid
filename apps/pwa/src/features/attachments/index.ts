import type { AttachmentsApiPort, AttachmentsFileViewerPort } from "./application/ports.ts";
import { h, type ComponentChildren, type VNode } from "preact";
import type { AttachmentsFrame } from "./application/frame.ts";
import { AttachmentsFrameContext } from "./application/frame-context.ts";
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
  /** Setzt den Frame dieser App-Instanz für alle Komponenten des Moduls darunter. */
  Provider: (props: { children?: ComponentChildren }) => VNode;
  frame: AttachmentsFrame;
}

export function createAttachmentsFeature(deps: AttachmentsFeatureDeps): AttachmentsFeature {
  const frame: AttachmentsFrame = {
    api: deps.api,
    renderFileViewer: deps.renderFileViewer,
  };
  const Provider = ({ children }: { children?: ComponentChildren }) => h(AttachmentsFrameContext.Provider, { value: frame }, children) as VNode;
  return { AttachmentPicker, AttachmentChips, AttachmentRouteView, LightboxShell, Provider, frame };
}
