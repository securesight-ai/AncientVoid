import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { TokenServiceApi, WebAuthnStoreApi } from "../application/api.ts";
import type { createWebAuthnRoutes } from "./webauthn.ts";

/**
 * Device tokens and passkey registration (T2.5).
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 */
export interface IdentityRouteDeps {
  tokens: TokenServiceApi;
  callerLabel: (req: FastifyRequest) => string | null;
  webauthnRoutes: ReturnType<typeof createWebAuthnRoutes> | null;
  webauthn: { store: WebAuthnStoreApi } | undefined;
}

export function registerIdentityRoutes(app: FastifyInstance, { tokens, callerLabel, webauthnRoutes, webauthn }: IdentityRouteDeps): void {
  app.get("/api/tokens", async () => tokens.list());

  app.post("/api/tokens", async (req, reply) => {
    const body = z.object({ label: z.string().min(1) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "label required" });
    return reply.code(201).send(tokens.issue(body.data.label));
  });

  app.delete("/api/tokens/:label", async (req, _reply) => {
    const { label } = req.params as { label: string };
    const revoked = tokens.revoke(label);
    return { revoked };
  });

  // T2.5 (EPIC-P2 §3): WebAuthn passkey registration + the biometric
  // decide path for `destructive` approvals. Identity is always the
  // caller's own bearer device token (identify()d fresh each call) — a
  // device can only ever register/use a passkey for itself, never for
  // another device's label. ADR-0150: je Zugangsweg (Adresse) ein eigener Passkey.
  app.get("/api/webauthn/status", async (req, reply) => {
    if (!webauthnRoutes) return reply.code(501).send({ error: "webauthn not configured" });
    const label = callerLabel(req);
    if (!label) return reply.code(401).send({ error: "invalid device token" });
    const rp = webauthnRoutes.relyingParty(req);
    if (!rp) return reply.code(403).send({ error: "origin not allowed for webauthn" });
    return { registered: webauthn!.store.getCredential(label, rp.rpId) !== undefined };
  });

  app.post("/api/webauthn/register/options", async (req, reply) => {
    if (!webauthnRoutes) return reply.code(501).send({ error: "webauthn not configured" });
    const label = callerLabel(req);
    if (!label) return reply.code(401).send({ error: "invalid device token" });
    const rp = webauthnRoutes.relyingParty(req);
    if (!rp) return reply.code(403).send({ error: "origin not allowed for webauthn" });
    return webauthnRoutes.registerOptions(label, rp);
  });

  app.post("/api/webauthn/register/verify", async (req, reply) => {
    if (!webauthnRoutes) return reply.code(501).send({ error: "webauthn not configured" });
    const label = callerLabel(req);
    if (!label) return reply.code(401).send({ error: "invalid device token" });
    const rp = webauthnRoutes.relyingParty(req);
    if (!rp) return reply.code(403).send({ error: "origin not allowed for webauthn" });
    const result = await webauthnRoutes.registerVerify(label, rp, req.body as never);
    return result.ok ? result : reply.code(422).send(result);
  });
}
