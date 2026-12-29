import type { FastifyInstance } from "fastify";
import { accessInventoryPath, accessPath, accessProposalsPath, accessScanPath, AccessProposalInput, AccessProposalCreate } from "@ancientvoid/contracts";
import type { AccessInventorySource, AccessProposalsSource, AccessStateSource } from "../application/ports.ts";

/** Without the file or the watch, its routes answer 501. */
export interface AccessRouteDeps {
  file: AccessStateSource | null;
  watch: AccessInventorySource | null;
  proposals: AccessProposalsSource | null;
  /** A proposal is always for a session: its card has to have a place. */
  sessionExists(id: string): boolean;
}

/** EPIC-P97: where secrets are entered and which names exist — never a value. */
export function registerAccessRoutes(app: FastifyInstance, { file, watch, proposals, sessionExists }: AccessRouteDeps): void {
  app.get(accessPath, async (_req, reply) => {
    if (!file) return reply.code(501).send({ error: "secrets file not configured" });
    return file.state();
  });

  // T97.4: what the watch found on this machine; the POST runs it right away.
  app.get(accessInventoryPath, async (_req, reply) => {
    if (!watch) return reply.code(501).send({ error: "access watch is off" });
    return watch.inventory();
  });
  app.post(accessScanPath, async (_req, reply) => {
    if (!watch) return reply.code(501).send({ error: "access watch is off" });
    await watch.run();
    return watch.inventory();
  });

  // EPIC-P124 T124.4: the proposals — what an agent proposes, what the person refuses. Never a value.
  app.get(accessProposalsPath, async (_req, reply) => {
    if (!proposals) return reply.code(501).send({ error: "access proposals not configured" });
    return proposals.list();
  });
  // Session-ID ausschließlich aus dem vom Reporter geprüften Pfad. Keine fremden Kartendaten zurückgeben.
  app.post<{ Params: { sessionId: string } }>("/api/sessions/:sessionId/access-proposal", async (req, reply) => {
    const input = AccessProposalInput.safeParse(req.body);
    if (!input.success) return reply.code(400).send({ error: "invalid_proposal" });
    if (!proposals?.entryReady()) return reply.code(400).send({ error: "entry_not_ready" });
    if (!sessionExists(req.params.sessionId)) return reply.code(404).send({ error: "session_not_found" });
    const { created, record } = await proposals.propose(req.params.sessionId, input.data);
    return { created, state: record.state };
  });
  app.post(accessProposalsPath, async (req, reply) => {
    if (!proposals) return reply.code(501).send({ error: "access proposals not configured" });
    const parsed = AccessProposalCreate.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid_proposal", detail: parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ").slice(0, 400) });
    // Without an entry origin that answers there is no way for the person but the editor (AC-P124-5).
    if (!proposals.entryReady()) return reply.code(400).send({ error: "entry_not_ready", detail: "Die Eingabe-Origin ist nicht eingerichtet oder antwortet nicht." });
    if (!sessionExists(parsed.data.sessionId)) return reply.code(404).send({ error: "session_not_found" });
    const { created, record } = await proposals.propose(parsed.data.sessionId, parsed.data.proposal);
    return { ok: true, created, record };
  });
  app.post<{ Params: { id: string } }>(`${accessProposalsPath}/:id/reject`, async (req, reply) => {
    if (!proposals) return reply.code(501).send({ error: "access proposals not configured" });
    const record = await proposals.reject(req.params.id);
    return record ? record : reply.code(404).send({ error: "proposal_not_found" });
  });
}
