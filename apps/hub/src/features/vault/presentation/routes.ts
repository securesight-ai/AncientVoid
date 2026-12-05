import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { VaultApi } from "../application/ports.ts";
import { VaultError } from "../domain/vault-error.ts";

export interface VaultRouteOpts {
  callerLabel(req: FastifyRequest): string | null;
}

/**
 * EPIC-P49 (ADR-0063): Knowledge Vault — Notizen des Menschen in einem gewählten Ordner.
 * Alle Routen lehnen Agenten ab; die Root-Wahl braucht zusätzlich `settings.manage`.
 */
export function registerVaultRoutes(app: FastifyInstance, vault: VaultApi, opts: VaultRouteOpts): void {
  const refuseAgents = (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (req.policy?.decision === "deny") {
      reply.code(403).send({ error: "Der Knowledge Vault ist eine Menschenfläche." });
      return true;
    }
    return false;
  };
  const fail = (reply: FastifyReply, err: unknown): FastifyReply => {
    if (err instanceof VaultError) return reply.code(err.status).send({ error: err.message });
    return reply.code(500).send({ error: err instanceof Error ? err.message : "Vault-Fehler" });
  };

  app.get("/api/vault/state", async (req, reply) => {
    if (refuseAgents(req, reply)) return;
    return vault.state();
  });

  app.get("/api/vault/browse", async (req, reply) => {
    if (refuseAgents(req, reply)) return;
    const q = req.query as { path?: string };
    try {
      return await vault.browse(q.path ?? null);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.put("/api/vault/root", async (req, reply) => {
    if (refuseAgents(req, reply)) return;
    if (req.policy?.decision !== "allow" || !opts.callerLabel(req)) {
      return reply.code(403).send({ error: "Die Vault-Ordnerwahl braucht Einstellungsrechte." });
    }
    const body = z.object({ path: z.string().min(1).max(1024) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "path required" });
    try {
      return await vault.setRoot(body.data.path);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get("/api/vault/files", async (req, reply) => {
    if (refuseAgents(req, reply)) return;
    try {
      return await vault.list();
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.post("/api/vault/files", async (req, reply) => {
    if (refuseAgents(req, reply)) return;
    const body = z.object({ name: z.string().min(1).max(200) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "name required" });
    try {
      return reply.code(201).send(await vault.create(body.data.name));
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.get("/api/vault/file", async (req, reply) => {
    if (refuseAgents(req, reply)) return;
    const q = req.query as { path?: string };
    if (!q.path) return reply.code(400).send({ error: "path required" });
    try {
      return await vault.read(q.path);
    } catch (err) {
      return fail(reply, err);
    }
  });

  app.put("/api/vault/file", async (req, reply) => {
    if (refuseAgents(req, reply)) return;
    const q = req.query as { path?: string; rev?: string };
    const body = z.object({ text: z.string().max(1024 * 1024) }).safeParse(req.body);
    if (!q.path || !q.rev) return reply.code(400).send({ error: "path and rev required" });
    if (!body.success) return reply.code(400).send({ error: "text required (max 1 MiB)" });
    try {
      return await vault.write(q.path, body.data.text, q.rev);
    } catch (err) {
      return fail(reply, err);
    }
  });
}
