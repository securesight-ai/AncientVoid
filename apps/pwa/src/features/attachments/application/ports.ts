import type { ComponentChildren } from "preact";

/** Hub-Anhang wie shared/api — Feature-eigene Kopie (kein shared/api-Import). */
export interface AttachmentRecord {
  id: string;
  name: string;
  mimeType: string;
  bytes: number;
  kind: "image" | "pdf" | "office" | "text" | "audio" | "video" | "other";
  createdAt: string;
  extraction: {
    status: "pending" | "done" | "failed" | "none";
    method: string | null;
    chars: number;
    error: string | null;
  };
}

export interface AttachmentRef {
  id: string;
  name: string;
  mimeType: string;
  kind: string;
  bytes: number;
  method?: string | null;
}

/** Port: Hub-HTTP für Anhänge (T112.78). */
export interface AttachmentsClient {
  uploadAttachment(file: File): Promise<AttachmentRecord>;
  attachment(id: string): Promise<AttachmentRecord>;
  attachmentUrl(id: string): Promise<string>;
}

/** Port: Host-Routing für Anhänge (T112.78). */
export interface AttachmentsApiPort {
  forHost(hostId?: string | null): AttachmentsClient;
}

/** Port: Datei-Betrachter aus files (kein Feature→Feature-Import). */
export type AttachmentsFileViewerPort = (props: {
  target: string;
  path: string;
  displayName: string;
  hostId: string | null;
  source: "attachment";
  initialMode: "rendered";
}) => ComponentChildren;
