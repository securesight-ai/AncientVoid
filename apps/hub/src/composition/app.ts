/**
 * Composition: die App-Fabrik `createHubApp` (Fastify-Hülle, Hooks, Verdrahtung der Routen-Gruppen) (aus app.ts gelöst, EPIC-P106 T106.67).
 */
import { liveDeps, type HubAppDeps } from "./app-deps.ts";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import fastifyWebsocket from "@fastify/websocket";
import { REDACT_LOG_KEYS } from "@ancientvoid/contracts";
import { authHook } from "../shared/session/auth.ts";
import { policyHook } from "./policy.ts";
import { deriveWiring } from "./app-wiring.ts";
import { registerCoreRoutes } from "./app-routes-core.ts";
import { registerFeatureRoutes } from "./app-routes-features.ts";
import { registerStatic } from "./app-static.ts";


declare module "fastify" {
  interface FastifyInstance {
    /** EPIC-P106 T106.2: jede registrierte Route als `METHOD /pfad`, sortiert — liest der Snapshot-Test. */
    routeInventory(): string[];
  }
}

/** Masks credentials carried in a URL's query string. */
export function redactUrl(url: string): string {
  return url.replace(/([?&](?:token|access_token|ticket)=)[^&#]*/gi, "$1[redacted]");
}

export async function createHubApp(input: HubAppDeps): Promise<FastifyInstance> {
  // T112.116: abgeschaltete Dienste (laute Null-Objekte) fehlen hier; ihre Routen-Gruppen antworten 501.
  const deps = liveDeps(input);
  const app = Fastify({
    logger: {
      level: process.env.ANCIENTVOID_LOG ?? "info",
      ...(deps.logStream ? { stream: deps.logStream } : {}),
      // BUG-0028: Keep URL credentials out of the request log.
      serializers: {
        req: (req: FastifyRequest) => ({
          method: req.method,
          url: redactUrl(req.url ?? ""),
          host: req.hostname,
          remoteAddress: req.ip})},
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          ...REDACT_LOG_KEYS.map((key) => `*.${key}`),
        ]}}});
  await app.register(fastifyWebsocket);

  // EPIC-P106 T106.2: Inventar aller Routen, solange sie registriert werden — die Registry (onRoute)
  // muss vor der ersten Route stehen. Nur der Snapshot-Test liest es; kein HTTP darauf.
  const inventory: string[] = [];
  app.addHook("onRoute", (route) => {
    for (const method of typeof route.method === "string" ? [route.method] : route.method) inventory.push(`${method} ${route.url}`);
  });
  app.decorate("routeInventory", () => [...inventory].sort());

  // BUG-0115-Klasse: ein JSON-Content-Type ohne Body (DELETE/POST ohne Nutzlast) ist kein 400,
  // sondern „kein Body“ — sonst scheitern Aktionen still im Client.
  const defaultJson = app.getDefaultJsonParser("error", "error");
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (req, body, done) => {
    const text = body.toString();
    if (text === "") return done(null, undefined);
    defaultJson(req, text, done);
  });

  app.addHook("onRequest", authHook(deps.auth));
  // T7.4: after body parsing — a steer's kind decides park vs. prompt.
  app.addHook("preHandler", policyHook(deps.tokens));

  // T101.19/T101.22: Freigabe → Steer (Composition und Tests ohne wireSessions).
  if (deps.approvals) {
    deps.approvals.onDecision(async (request, decidedByLabel) => {
      if (request.status !== "approved" || request.action !== "steer.prompt") return;
      await deps.session.applyApprovedSteer(request.id, decidedByLabel);
    });
  }
  const w = await deriveWiring(app, deps);
  registerCoreRoutes(app, deps, w);
  registerFeatureRoutes(app, deps, w);
  await registerStatic(app, deps);
  return app;
}
