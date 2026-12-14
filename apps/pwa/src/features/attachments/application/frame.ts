/** P112 T112.78 — injizierte API-/FileViewer-Ports für attachments. */
import type { AttachmentsApiPort, AttachmentsFileViewerPort } from "./ports.ts";

export type AttachmentsFrame = {
  api: AttachmentsApiPort;
  renderFileViewer: AttachmentsFileViewerPort;
};

let wired: AttachmentsFrame | null = null;

export function wireAttachments(frame: AttachmentsFrame): void {
  if (wired) throw new Error("attachments already wired");
  wired = frame;
}

export function resetAttachments(): void {
  wired = null;
}

function requireFrame(): AttachmentsFrame {
  if (!wired) throw new Error("attachments not wired");
  return wired;
}

export function attachmentsApi(): AttachmentsApiPort {
  return requireFrame().api;
}

export function renderAttachmentFileViewer(
  props: Parameters<AttachmentsFileViewerPort>[0],
): ReturnType<AttachmentsFileViewerPort> {
  return requireFrame().renderFileViewer(props);
}
