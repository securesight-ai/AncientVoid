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
import { wireProjectMemory } from "./project-memory.ts";
import { registerStatic } from "./app-static.ts";
import { registerCompression } from "./app-compression.ts";


declare module "fastify" {
  interface FastifyInstance {
    /** EPIC-P106 T106.2: jede registrierte Route als `METHOD /pfad`, sortiert — liest der Snapshot-Test. */
    routeInventory(): string[];
    /** BUG-0494: beendet laufende Befehle — beim Hub-Stopp alle, beim Archivieren/Löschen die der Session. */
    stopActions?(sessionId?: string): Promise<void>;
  }
}

/** Query keys whose value the URL may carry as a credential — compared decoded, as the query parser sees them. */
const SENSITIVE_QUERY_KEYS = new Set(["token", "access_token", "ticket"]);

function decodeComponent(text: string): string | null {
  try { return decodeURIComponent(text.replace(/\+/g, " ")); } catch { return null; }
}

/**
 * Masks credentials carried in a URL's query string. The query parser decodes keys and values before the
 * auth hook reads them (`%74oken=` is `token=`), so redaction decides on the decoded key — never on the
 * raw text (BUG-0402). Fails closed: a part that cannot be decoded safely costs the whole query.
 */
export function redactUrl(url: string): string {
  const start = url.indexOf("?");
  if (start === -1) return url;
  const hash = url.indexOf("#", start);
  const query = url.slice(start + 1, hash === -1 ? undefined : hash);
  const tail = hash === -1 ? "" : url.slice(hash);
  const parts: string[] = [];
  for (const part of query.split("&")) {
    const eq = part.indexOf("=");
    const key = decodeComponent(eq === -1 ? part : part.slice(0, eq));
    if (key === null) return url.slice(0, start);
    if (!SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      parts.push(part);
      continue;
    }
    const value = eq === -1 ? "" : decodeComponent(part.slice(eq + 1));
    if (value === null) return url.slice(0, start);
    parts.push(`${part.slice(0, eq === -1 ? part.length : eq + 1)}[redacted]`);
  }
  return `${url.slice(0, start)}?${parts.join("&")}${tail}`;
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
  registerCompression(app);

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
  // EPIC-P132: Projektgedächtnis — nur lesen, nur unter den Projekt-Wurzeln.
  wireProjectMemory((msg, fields) => app.log.warn(fields, msg)).registerRoutes(app, { projectRoots: w.projectRoots, isProjectPathAllowed: w.isProjectPathAllowed });
  await registerStatic(app, deps);
  return app;
}
