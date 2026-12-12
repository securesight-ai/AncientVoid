import type { FastifyReply } from "fastify";
import { attachmentsIo } from "../application/io-defaults.ts";
import type { AttachmentsIo } from "../application/ports.ts";

/**
 * EPIC-P92 (ADR-0130): Originalbytes einer Datei — die eine Hülle für Arbeitsordner-Dateien
 * (`/api/code/raw`, ADR-0058 §5) und Anhänge (`/api/attachments/:id/content`). Immer passiver
 * Inhalt: nosniff + Sandbox-CSP, Range/206 für Medien und PDF, ETag an die Revision gebunden.
 * EPIC-P112 T112.33: Datei-Strom über AttachmentsIo (kein node:fs in presentation).
 */
export interface RawFile {
  real: string;
  size: number;
  revision: string;
  /** Name für Disposition und Download. */
  name: string;
  /** MIME-Typ für `inline`; `download` erzwingt `application/octet-stream`. */
  mime: string;
}

export function sendRawFile(
  reply: FastifyReply,
  file: RawFile,
  opts: { download?: boolean; io?: AttachmentsIo } = {},
): FastifyReply {
  const io = opts.io ?? attachmentsIo();
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(reply.request.headers.range ?? ""));
  let start = 0;
  let end = file.size - 1;
  if (range) {
    if (range[1] !== "") {
      start = Number(range[1]);
      if (range[2] !== "") end = Math.min(Number(range[2]), file.size - 1);
    } else if (range[2] !== "") {
      start = Math.max(file.size - Number(range[2]), 0);
    }
    if (start > end || start >= file.size) return reply.code(416).header("content-range", `bytes */${file.size}`).send();
  }
  reply
    .code(range ? 206 : 200)
    .header("accept-ranges", "bytes")
    .header("x-content-type-options", "nosniff")
    .header("content-security-policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'")
    .header("etag", `"${file.revision}"`)
    .header("content-length", String(file.size === 0 ? 0 : end - start + 1))
    .header("content-type", opts.download ? "application/octet-stream" : file.mime)
    .header("content-disposition", `${opts.download ? "attachment" : "inline"}; filename*=UTF-8''${encodeURIComponent(file.name)}`);
  if (range) reply.header("content-range", `bytes ${start}-${end}/${file.size}`);
  return reply.send(file.size === 0 ? Buffer.alloc(0) : io.openByteRange(file.real, start, end).readable);
}
