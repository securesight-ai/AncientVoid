import type { AttachmentRecord } from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { ChatAttachmentPort, ChatUploadOutcome } from "../application/ports.ts";

/**
 * WP4 — Anhang-Upload über die **bestehende** Hub-Route `POST /api/attachments`.
 *
 * Dieselbe Route, dieselben Kopfzeilen wie in der bisherigen Oberfläche: rohe Bytes als Leib,
 * Name und Art in den Kopfzeilen, Token im Header. Die Chat-Fläche erfindet keinen neuen
 * Vertrag; die zurückgekommene Id geht mit der Frage an `create`/`steer`.
 */
export function createChatAttachmentPort(deps: { http: Http }): ChatAttachmentPort {
  const http = deps.http;
  return {
    async upload(file: File): Promise<ChatUploadOutcome> {
      if (file.size <= 0) return { ok: false, reason: "empty_file" };
      try {
        const res = await http.apiResponse("/api/attachments", {
          method: "POST",
          headers: {
            "content-type": file.type || "application/octet-stream",
            "x-filename": encodeURIComponent(file.name),
          },
          body: file,
        });
        const body = (await res.json().catch(() => ({}))) as AttachmentRecord & { error?: string };
        if (!res.ok || typeof body.id !== "string") return { ok: false, reason: "failed" };
        return {
          ok: true,
          ref: { id: body.id, name: body.name, mimeType: body.mimeType, bytes: body.bytes },
        };
      } catch {
        return { ok: false, reason: "failed" };
      }
    },
  };
}
