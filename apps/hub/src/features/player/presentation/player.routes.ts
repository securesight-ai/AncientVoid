import type { FastifyInstance, FastifyReply } from "fastify";
import { PlayerSourceSchema, MEDIA_TAB_REGISTRY, PlayerCallRequestSchema, PlayerPasteRequestSchema, mediaTabRegistryProblems, type PlayerEvent } from "@ancientvoid/contracts";
import type { PlayerBridge } from "../application/api.ts";

/**
 * EPIC-P104 (ADR-0147): die Endpunkte des Medien-Hubs. Die Brücke entscheidet,
 * der HTTP-Rahmen spiegelt sie: Registry, Status, Befehle durchs Kontroll-Fenster,
 * Paste mit Historie und ein SSE-Kanal für die Ndjson-Pumpe. Fail loud: ungeeichte
 * Befehle werden abgewiesen, nie blind weitergereicht.
 */
export interface PlayerRouteDeps {
  bridge: PlayerBridge;
}

export function registerPlayerRoutes(app: FastifyInstance, deps: PlayerRouteDeps): void {
  const problems = mediaTabRegistryProblems(MEDIA_TAB_REGISTRY);
  if (problems.length) throw new Error(`MediaTab-Registry ungültig: ${problems.join(" ")}`);

  app.get("/api/player/tabs", async () => MEDIA_TAB_REGISTRY);

  app.get("/api/player", async () => ({ status: deps.bridge.status(), snapshot: await deps.bridge.state() }));

  app.post("/api/player/call", async (req, reply) => {
    const body = PlayerCallRequestSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? "ungültige Anfrage" });
    const res = await deps.bridge.call(body.data.op, body.data.params ?? {});
    if (!res.ok) return reply.code(422).send({ error: res.error });
    return { ok: true, result: res.result };
  });

  app.post("/api/player/source", async (req, reply) => {
    const source = PlayerSourceSchema.safeParse(req.body);
    if (!source.success) return reply.code(400).send({ error: "Ungültiger Sender oder Suchbegriff" });
    const res = await deps.bridge.playSource(source.data);
    if (!res.ok) return reply.code(422).send({ error: res.error });
    return { ok: true };
  });

  app.post("/api/player/paste", async (req, reply) => {
    const body = PlayerPasteRequestSchema.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? "ungültige Anfrage" });
    const res = await deps.bridge.paste(body.data.url);
    if (!res.ok) return reply.code(422).send({ error: "cliamp hat den Link nicht angenommen", record: res.record });
    return { ok: true, record: res.record };
  });

  app.get("/api/player/pastes", async () => deps.bridge.pastes());

  const clients = new Set<FastifyReply>();
  const send = (event: PlayerEvent | { event: string; seq: number; data: unknown }): void => {
    const frame = `event: player\ndata: ${JSON.stringify(event)}\n\n`;
    for (const client of clients) client.raw.write(frame);
  };
  deps.bridge.setEventSink(send);

  app.get("/api/player/events", async (req, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", connection: "keep-alive" });
    clients.add(reply);
    send({ event: "hello", seq: 0, data: deps.bridge.status() });
    req.raw.once("close", () => clients.delete(reply));
  });

  // T104.6: Visstream als SSE — der Roh-Strom der Brücke, pro client ein kind.
  app.get("/api/player/visstream", async (req, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", connection: "keep-alive" });
    const ac = new AbortController();
    req.raw.once("close", () => ac.abort());
    void deps.bridge.visstream((line) => reply.raw.write(`event: visstream\ndata: ${line}\n\n`), ac.signal);
  });

  app.addHook("onClose", async () => {
    deps.bridge.setEventSink(null);
    deps.bridge.stop();
    for (const client of clients) client.raw.end();
    clients.clear();
  });
}
