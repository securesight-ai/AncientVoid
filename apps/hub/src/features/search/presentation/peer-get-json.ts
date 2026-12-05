import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";

/**
 * ADR-0146 T101.27: Kopie der Fleet-Peer-GET-Hilfe (kein features/fleet-Import).
 * Nur JSON-GET für die Such-Fächerung.
 */
const FORWARD_TIMEOUT_MS = 10_000;
const MAX_FORWARD_BYTES = 16 * 1024 * 1024;

async function forwardGet(url: string, token: string, timeoutMs: number): Promise<{ status: number; contentType: string; body: Buffer }> {
  const target = new URL(url);
  const request = target.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = request(
      target,
      {
        method: "GET",
        agent: false,
        headers: { authorization: `Bearer ${token}` },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_FORWARD_BYTES) req.destroy(new Error("response too large"));
          else chunks.push(chunk);
        });
        res.on("end", () => {
          clearTimeout(deadline);
          resolve({
            status: res.statusCode ?? 502,
            contentType: String(res.headers["content-type"] ?? "application/json"),
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    const deadline = setTimeout(() => req.destroy(new Error(`no answer within ${timeoutMs / 1000} s`)), timeoutMs);
    req.on("error", (err) => {
      clearTimeout(deadline);
      reject(err);
    });
    req.end();
  });
}

export async function peerGetJson(
  peer: { url: string; token: string },
  pathWithQuery: string,
  timeoutMs = FORWARD_TIMEOUT_MS,
): Promise<{ status: number; json: unknown } | { status: number; json: null; note: string }> {
  const target = new URL(pathWithQuery, peer.url);
  const res = await forwardGet(target.toString(), peer.token, timeoutMs);
  if (res.contentType.includes("json")) {
    try {
      return { status: res.status, json: JSON.parse(res.body.toString("utf8")) as unknown };
    } catch {
      return { status: res.status, json: null, note: "antwort war kein json" };
    }
  }
  return { status: res.status, json: null, note: `antwort: ${res.contentType || "unbekannt"}` };
}
