import type { ReportChoices } from "@ancientvoid/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { EndpointEntryInput, VoidWardenConnectionInput, CONNECTIONS_MAX_ENDPOINTS, CONNECTIONS_MAX_VOIDWARDEN } from "@ancientvoid/contracts";
import type { ConnectionsApi, StoredEndpoint, StoredVoidWarden } from "../application/api.ts";

/**
 * Verbindungs-Registry (Optionsbereich der PWA): VoidWarden-Instanzen und
 * Modell-/Tool-Endpoints. Ganzes Modul ist eine Menschenfläche — die Policy
 * mappt /api/connections auf settings.manage (Muster Vault, ADR-0063 §4).
 * VoidWarden bekommt pro Eintrag ein eigenes read-only-Token (`agent:vw-…`),
 * einmalig sichtbar bei Anlegen/Erneuern — gespeichert wird nur der Hash
 * (TokenService). Endpoint-Schlüssel liegen nur als Hash im ConnectionStore
 * und werden nie zurückgegeben.
 */
const UNWIRED = [
  ["GET", "/api/connections"],
  ["GET", "/api/connections/reports"],
  ["PUT", "/api/connections/reports"],
  ["POST", "/api/connections/reports/probe"],
  ["POST", "/api/connections/voidwarden"],
  ["PUT", "/api/connections/voidwarden/:id"],
  ["DELETE", "/api/connections/voidwarden/:id"],
  ["POST", "/api/connections/endpoints"],
  ["PUT", "/api/connections/endpoints/:id"],
  ["DELETE", "/api/connections/endpoints/:id"],
  ["POST", "/api/connections/endpoints/:id/probe"],
  ["PUT", "/api/connections/forge/github"],
] as const;

/** Ohne Einstellungs-Tabelle am Hub gibt es keine Verbindung: alle Routen antworten ehrlich 501 (Fail loud, nie still). */
export function registerUnwiredConnectionRoutes(app: FastifyInstance): void {
  for (const [method, path] of UNWIRED) {
    app.route({
      method,
      url: path,
      handler: async (_req, reply) => reply.code(501).send({ error: "Verbindungen nicht konfiguriert" }),
    });
  }
}

/**
 * EPIC-P106 T106.71: die API kommt als Parameter herein — die Sperrklinke aus #875 lässt die
 * Sammelkiste der Routen (`ctx.deps`) nicht weiterwachsen. `conn` fehlt nur, wenn am Hub gar keine
 * Einstellungs-Tabelle hängt.
 */
/** T106.67: schmales Deps statt RouteContext (P112 N5). */
export interface ConnectionsRouteDeps {
  callerLabel: (request: FastifyRequest) => string | null;
  services: (ReportChoices["choices"][number] & { owner: string; statusUrl: string; reportsUrl: string })[];
  deps: {
    tokens: {
      list(): { label: string; lastUsedAt: string | null }[];
      issue(label: string): { token: string };
      revoke(label: string): unknown;
    };
    forgeTokens?: { githubTokenFile?: string };
  };
}

export function registerConnectionRoutes(app: FastifyInstance, ctx: ConnectionsRouteDeps, conn: ConnectionsApi | undefined): void {
  const { deps } = ctx;
  if (!conn) {
    registerUnwiredConnectionRoutes(app);
    return;
  }

  const store = conn.registry;
  const path = "/api/connections/reports";
  const services = (owner: string) => ctx.services.filter((entry) => entry.owner === owner);
  const selected = (owner: string) => {
    const id = store.selectedReport(owner);
    return services(owner).find((entry) => entry.id === id);
  };
  app.get(path, async (req, reply) => {
    const owner = ctx.callerLabel(req);
    if (!owner) return reply.code(403).send({ error: "identity" });
    const current = selected(owner);
    reply.header("cache-control", "no-store");
    return {
      choices: services(owner).map(({ id, kind }) => ({ id, kind })),
      selected: current?.id ?? null,
      reportsUrl: current?.reportsUrl ?? null,
    } satisfies ReportChoices;
  });
  app.put(path, async (req, reply) => {
    const owner = ctx.callerLabel(req);
    const input = z.strictObject({ id: z.string().min(1).nullable() }).safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: "id" });
    const id = input.data.id;
    if (!owner || (id && !services(owner).some((entry) => entry.id === id))) return reply.code(403).send({ error: "service" });
    store.selectReport(owner, id);
    return { ok: true };
  });
  app.post(path + "/probe", async (req, reply) => {
    const owner = ctx.callerLabel(req);
    const current = owner && selected(owner);
    if (!current) return reply.code(403).send({ error: "service" });
    const { at, httpStatus } = await conn.probe(current.statusUrl);
    return { at, httpStatus, id: current.id };
  });
  /** Frisch aus der Token-Tabelle — last_used_at ändert sich mit jeder VoidWarden-Meldung. */
  const lastSeenOf = (label: string): string | null => deps.tokens.list().find((t) => t.label === label)?.lastUsedAt ?? null;
  /** Eigenes read-only-Token pro Verbindung (actorKind „agent“: lesen ja, lenken nein). */
  const issueVoidWardenToken = (): { label: string; token: string } => {
    const label = `agent:vw-${conn.newShortId()}`;
    return { label, token: deps.tokens.issue(label).token };
  };

  const voidWardenView = (e: StoredVoidWarden) => ({
    id: e.id,
    name: e.name,
    ...(e.endpoint ? { endpoint: e.endpoint } : {}),
    tokenLabel: e.tokenLabel,
    createdAt: e.createdAt,
    lastSeenAt: lastSeenOf(e.tokenLabel),
  });

  const endpointView = (e: StoredEndpoint) => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    baseUrl: e.baseUrl,
    hasKey: e.apiKeyHash !== null,
    models: e.models,
    createdAt: e.createdAt,
    probe: e.probe,
  });

  app.get("/api/connections", async () => ({
    voidwarden: store.listVoidWarden().map(voidWardenView),
    endpoints: store.listEndpoints().map(endpointView),
    forge: { github: conn.githubTokenStatus(deps.forgeTokens?.githubTokenFile ?? null) },
  }));

  /** EPIC-P73 (ADR-0094): GitHub-Token über die UI eintragen — die Datei wird
   * geschrieben, der Token selbst nie zurückgegeben (write-only wie Endpoint-Schlüssel). */
  app.put("/api/connections/forge/github", async (req, reply) => {
    const tokenFile = deps.forgeTokens?.githubTokenFile;
    if (!tokenFile) return reply.code(422).send({ error: "forge.github.tokenFile ist nicht konfiguriert — Pfad zuerst in der Hub-Config eintragen." });
    const body = z.object({ token: z.string().trim().min(10, "Token ist zu kurz").max(400) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? "ungültiger Token" });
    try {
      conn.writeGithubToken(tokenFile, body.data.token);
      return { ok: true, ...conn.githubTokenStatus(tokenFile) };
    } catch (err) {
      return reply.code(500).send({ error: `Token-Datei nicht schreibbar (${tokenFile}): ${err instanceof Error ? err.message : String(err)}` });
    }
  });

  app.post("/api/connections/voidwarden", async (req, reply) => {
    const body = VoidWardenConnectionInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? "ungültige Verbindung" });
    if (store.listVoidWarden().length >= CONNECTIONS_MAX_VOIDWARDEN) return reply.code(422).send({ error: `maximal ${CONNECTIONS_MAX_VOIDWARDEN} VoidWarden-Verbindungen` });
    const issued = issueVoidWardenToken();
    const entry = store.addVoidWarden(body.data, issued.label);
    return reply.code(201).send({ connection: voidWardenView(entry), token: issued.token });
  });

  const voidWardenId = (params: unknown) => z.string().uuid().safeParse((params as { id?: string }).id);

  app.put("/api/connections/voidwarden/:id", async (req, reply) => {
    const id = voidWardenId(req.params);
    if (!id.success) return reply.code(400).send({ error: "ungültige Id" });
    const body = VoidWardenConnectionInput.extend({ rotate: z.boolean().default(false) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? "ungültige Verbindung" });
    const current = store.listVoidWarden().find((e) => e.id === id.data);
    if (!current) return reply.code(404).send({ error: "unbekannte Verbindung" });
    let token: string | undefined;
    if (body.data.rotate) {
      deps.tokens.revoke(current.tokenLabel);
      const issued = issueVoidWardenToken();
      token = issued.token;
      store.updateVoidWarden(id.data, body.data, issued.label);
    } else {
      store.updateVoidWarden(id.data, body.data);
    }
    const entry = store.listVoidWarden().find((e) => e.id === id.data);
    return { connection: voidWardenView(entry!), ...(token ? { token } : {}) };
  });

  app.delete("/api/connections/voidwarden/:id", async (req, reply) => {
    const id = voidWardenId(req.params);
    if (!id.success) return reply.code(400).send({ error: "ungültige Id" });
    const removed = store.removeVoidWarden(id.data);
    if (!removed) return reply.code(404).send({ error: "unbekannte Verbindung" });
    deps.tokens.revoke(removed.tokenLabel);
    return { ok: true };
  });

  app.post("/api/connections/endpoints", async (req, reply) => {
    const body = EndpointEntryInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? "ungültiger Endpoint" });
    if (store.listEndpoints().length >= CONNECTIONS_MAX_ENDPOINTS) return reply.code(422).send({ error: `maximal ${CONNECTIONS_MAX_ENDPOINTS} Endpoints` });
    return reply.code(201).send({ endpoint: endpointView(store.addEndpoint(body.data)) });
  });

  const endpointId = (params: unknown) => z.string().uuid().safeParse((params as { id?: string }).id);

  app.put("/api/connections/endpoints/:id", async (req, reply) => {
    const id = endpointId(req.params);
    if (!id.success) return reply.code(400).send({ error: "ungültige Id" });
    const body = EndpointEntryInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? "ungültiger Endpoint" });
    const updated = store.updateEndpoint(id.data, body.data);
    if (!updated) return reply.code(404).send({ error: "unbekannter Endpoint" });
    return { endpoint: endpointView(updated) };
  });

  app.delete("/api/connections/endpoints/:id", async (req, reply) => {
    const id = endpointId(req.params);
    if (!id.success) return reply.code(400).send({ error: "ungültige Id" });
    return store.removeEndpoint(id.data) ? { ok: true } : reply.code(404).send({ error: "unbekannter Endpoint" });
  });

  app.post("/api/connections/endpoints/:id/probe", async (req, reply) => {
    const id = endpointId(req.params);
    if (!id.success) return reply.code(400).send({ error: "ungültige Id" });
    const entry = store.listEndpoints().find((e) => e.id === id.data);
    if (!entry) return reply.code(404).send({ error: "unbekannter Endpoint" });
    const probe = await conn.probe(entry.baseUrl);
    return { endpoint: endpointView(store.recordProbe(id.data, probe)!) };
  });
}
