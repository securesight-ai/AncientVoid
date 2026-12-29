import type { FastifyInstance, FastifyReply } from "fastify";
import type { IncomingMessage } from "node:http";

type Send = (method: "GET" | "POST", path: string, body?: string) => Promise<IncomingMessage>;

export function registerStudioRoutes(app: FastifyInstance, send: Send, enabled: boolean): void {
  const base = "/api/apps/studio/";
  app.get(base + "installed", (_, reply) => reply.header("cache-control", "no-store").send({ enabled }));

  async function forward(reply: FastifyReply, method: "GET" | "POST", path: string, mime: string, body?: string) {
    if (!enabled) return reply.code(404).send();
    reply.header("cache-control", "private, no-store").header("x-content-type-options", "nosniff");
    try {
      const response = await send(method, "/" + path, body);
      if (response.statusCode !== (method === "GET" ? 200 : 202)) {
        response.destroy();
        return reply
          .code([400, 404, 409, 413, 415, 422].includes(response.statusCode ?? 0) ? response.statusCode! : 502)
          .send();
      }
      return reply.code(response.statusCode).type(mime).send(response);
    } catch {
      return reply.code(503).send({ error: "Studio offline" });
    }
  }
  for (const path of ["stand", "filme", "film", "poster", "projekt", "animatic", "motiv", "szene"]) {
    app.get(base + path, (_, reply) =>
      forward(
        reply,
        "GET",
        path,
        ["film", "szene", "animatic"].includes(path)
          ? "video/mp4"
          : path === "motiv"
            ? "image/png"
            : path === "poster"
              ? "image/jpeg"
              : "application/json",
      ),
    );
  }
  app.get<{ Params: { rev: string } }>(base + "schnitt/:rev", (req, reply) => {
    if (!/^[1-9][0-9]{0,8}$/.test(req.params.rev)) return reply.code(404).send();
    return forward(reply, "GET", "schnitt/" + req.params.rev, "video/mp4");
  });
  for (const path of ["clip", "artikel"]) {
    app.get<{ Params: { id: string } }>(base + path + "/:id", (req, reply) => {
      if (!/^[a-z0-9-]{1,80}-[a-f0-9]{16}$/.test(req.params.id)) return reply.code(404).send();
      return forward(
        reply,
        "GET",
        path + "/" + req.params.id,
        path === "clip" ? "video/mp4" : "text/plain;charset=utf-8",
      );
    });
  }
  for (const action of ["status", "inventar", "start", "stop", "platz"]) {
    app.post(base + action, (_, reply) => forward(reply, "POST", action, "text/plain"));
  }
  for (const action of ["projekt", "version", "abgleich", "pruefen", "montage", "animatic", "bild", "video", "kino"]) {
    app.post(base + action, { bodyLimit: 24576 }, (req, reply) => {
      if (!req.body || typeof req.body !== "object") return reply.code(400).send();
      return forward(reply, "POST", action, "application/json", JSON.stringify(req.body));
    });
  }
}
