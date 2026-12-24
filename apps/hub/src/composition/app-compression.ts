/**
 * Composition: Antworten gepackt ausliefern. Der Hub schickte das Bundle (1,6 MB) und jede
 * Projektion ungepackt — am Handy über Tailscale die längste Strecke des Starts.
 */
import type { FastifyInstance } from "fastify";
import { Readable } from "node:stream";
import { promisify } from "node:util";
import { createGzip, gzip } from "node:zlib";

const gzipAsync = promisify(gzip);
/** Darunter spart das Packen kein Netzpaket. */
const MIN_BYTES = 2048;
/** Stufe 4: fast so klein wie die Voreinstellung 6, in rund der halben Zeit. */
const OPTIONS = { level: 4 };
/** Nur Text. Bilder und Schriften sind gepackt, Ereignisströme (SSE) dürfen nicht gepuffert werden. */
const PACKABLE = /^(?:application\/(?:json|javascript|manifest\+json)|text\/(?:html|css|javascript|plain|markdown)|image\/svg\+xml)\b/i;

function acceptsGzip(header: string | string[] | undefined): boolean {
  return String(header ?? "").split(",").some((part) => {
    const [name, ...params] = part.trim().toLowerCase().split(";").map((x) => x.trim());
    return name === "gzip" && !params.some((p) => /^q=0(?:\.0*)?$/.test(p));
  });
}

export function registerCompression(app: FastifyInstance): void {
  app.addHook("onSend", async (req, reply, payload) => {
    if (req.method === "HEAD" || reply.statusCode !== 200 || reply.hasHeader("content-encoding") || reply.hasHeader("content-range")) return payload;
    if (!PACKABLE.test(String(reply.getHeader("content-type") ?? ""))) return payload;
    const stream = payload instanceof Readable;
    if (!stream && typeof payload !== "string" && !Buffer.isBuffer(payload)) return payload;
    const size = stream ? Number(reply.getHeader("content-length") ?? Infinity) : Buffer.byteLength(payload);
    if (size < MIN_BYTES) return payload;
    reply.header("vary", [reply.getHeader("vary"), "accept-encoding"].filter(Boolean).join(", "));
    if (!acceptsGzip(req.headers["accept-encoding"])) return payload;
    reply.header("content-encoding", "gzip");
    // Teilabrufe gelten für die ungepackte Datei.
    reply.removeHeader("accept-ranges");
    reply.removeHeader("content-length");
    if (!stream) return gzipAsync(payload, OPTIONS);
    const packed = createGzip(OPTIONS);
    payload.on("error", (err) => packed.destroy(err));
    packed.on("close", () => payload.destroy());
    return payload.pipe(packed);
  });
}
