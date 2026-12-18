import type { Http } from "../../../shared/session/http.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import type { AttachmentRecord, AttachmentsClient } from "../application/ports.ts";

/** Host-Pfad wie shared/api hostApi — lokal, ohne die zentrale api.ts. */
function hostPath(hostId: string | null | undefined, path: string): string {
  const remote = remoteHost(hostId);
  if (!remote) return path;
  return path.startsWith("/api/") ? `/api/hosts/${encodeURIComponent(remote)}/${path.slice(5)}` : path;
}

function clientFor({ api, apiResponse, token }: Http, hostId?: string | null): AttachmentsClient {
  const P = (path: string) => hostPath(hostId, path);
  return {
    uploadAttachment: async (file: File): Promise<AttachmentRecord> => {
      const res = await fetch(P("/api/attachments"), {
        method: "POST",
        headers: {
          "content-type": file.type || "application/octet-stream",
          "x-filename": encodeURIComponent(file.name),
          authorization: `Bearer ${token()}`,
        },
        body: file,
      });
      const body = (await res.json().catch(() => ({}))) as AttachmentRecord & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `${res.status} ${res.statusText}`);
      return body;
    },
    attachment: (id: string) => api<AttachmentRecord>(P(`/api/attachments/${id}`)),
    attachmentUrl: async (id: string): Promise<string> => {
      const res = await apiResponse(P(`/api/attachments/${id}/content`), {
        headers: { authorization: `Bearer ${token()}` },
      });
      return URL.createObjectURL(await res.blob());
    },
  };
}

/** Feature-eigene Attachments-HTTP (aus shared/api.ts herausgelöst, T112.78). */
export function createAttachmentsHttpClient(http: Http): {
  forHost(hostId?: string | null): AttachmentsClient;
} {
  return { forHost: (hostId) => clientFor(http, hostId) };
}
