import { request, type IncomingMessage } from "node:http";
import { join } from "node:path";

/** Nur der private Benutzersocket. Keine Clientheader, Umleitungen oder frei wählbare Ziele. */
export function studioRequest(method: "GET" | "POST", path: string, body?: string): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const dir = process.env.XDG_RUNTIME_DIR;
    if (!dir) return reject(new Error("Studio unavailable"));
    const req = request(
      {
        socketPath: join(dir, "ancientstudio-panel", "panel.sock"),
        headers: {
          ...(body ? { "content-type": "application/json" } : {}),
          host: "studio.local",
          origin: "http://studio.local",
        },
        method,
        path,
        agent: false,
      },
      resolve,
    );
    req.on("error", reject);
    req.setTimeout(15000, () => req.destroy(new Error("Studio timeout")));
    req.end(body);
  });
}
