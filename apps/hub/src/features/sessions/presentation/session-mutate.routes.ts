/**
 * EPIC-P112 T112.52 — Apply/Resume/Stop/Archive/Draft/Meta/Budget/Artifacts
 * (aus routes.ts gesplittet, ≤400 Z.).
 */
import { SaveDraftInput } from "@ancientvoid/contracts";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { DraftStore } from "../application/draft-store.ts";
import type { DraftRepository } from "../application/ports.ts";
import type { SessionsApi } from "../application/api.ts";
import type { SessionsRouteDeps } from "./route-deps.ts";

export function registerSessionMutateRoutes(
  app: FastifyInstance,
  api: SessionsApi,
  ctx: SessionsRouteDeps,
  draftRepo: DraftRepository,
): void {
  const { hostId, callerLabel } = ctx;

  // "Ins Projekt übernehmen": commit the session worktree and merge it
  // into the project checkout. 409 with a reason the user can act on.
  app.post("/api/sessions/:id/apply", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!api.get(id)) return reply.code(404).send({ ok: false, detail: "unknown session" });
    const result = await api.applyToProject(id, callerLabel(req) ?? undefined);
    return result.ok ? result : reply.code(409).send(result);
  });

  app.post("/api/sessions/:id/resume", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!api.get(id)) return reply.code(404).send({ ok: false, detail: "unknown session" });
    const release = (req.body as { releaseWriter?: unknown } | null)?.releaseWriter === true;
    if (release && req.policy?.decision === "approve") return reply.code(403).send({ error: "Reparatur braucht einen Menschen" });
    const ack = await api.resume(id, callerLabel(req) ?? undefined, release);
    return ack.ok ? ack : reply.code(422).send(ack);
  });

  /** BUG-0126 (ADR-0070): repair a session whose native binding went stale —
   * drop the binding, rebuild the agent context from the hub tail. */
  app.post("/api/sessions/:id/repair", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!api.get(id)) return reply.code(404).send({ ok: false, detail: "unknown session" });
    // An agent never rewrites its own binding silently — that is a person's call.
    if (req.policy?.decision === "approve") return reply.code(403).send({ error: "Reparieren braucht einen Menschen, nicht einen Agenten" });
    const ack = await api.repair(id, callerLabel(req) ?? undefined);
    return ack.ok ? ack : reply.code(422).send(ack);
  });

  app.post("/api/sessions/:id/stop", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (req.policy?.decision === "approve") {
      if (!api.get(id)) return reply.code(404).send({ ok: false, detail: "unknown session" });
      const pending = await api.requestAgentAction("session.stop", id, {}, req.policy.actor);
      return reply.code(pending.approvalId ? 202 : 422).send(pending);
    }
    const ack = await api.stop(id, callerLabel(req) ?? undefined);
    return ack.ok ? ack : reply.code(422).send(ack);
  });

  app.post("/api/sessions/:id/archive", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z.object({ archived: z.boolean() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "archived boolean required" });
    try {
      const record = await api.archive(id, body.data.archived, callerLabel(req) ?? undefined);
      // BUG-0494: Befehle einer archivierten Session erreicht kein „Stoppen“ mehr.
      if (body.data.archived) await app.stopActions?.(id);
      return { ...record, hostId };
    } catch (err) {
      const message = err instanceof Error ? err.message : "archive failed";
      if (message.startsWith("unknown session")) return reply.code(404).send({ error: message });
      throw err;
    }
  });

  // ADR-0162: „erledigt“ setzt und hebt nur ein Mensch. Ein Agent kommt bis hierher und wird
  // abgewiesen — der Versuch steht als Ereignis im Journal, statt still an der Policy zu scheitern.
  app.post("/api/sessions/:id/done", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    if (req.policy?.decision === "approve") {
      await api.noteDoneAttempt(id, req.policy.actor);
      return reply.code(403).send({ error: "Erledigt setzt nur ein Mensch, nicht einen Agenten" });
    }
    const body = z.object({ done: z.boolean() }).strict().safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "done boolean required" });
    return { ...await api.setDone(id, body.data.done, callerLabel(req) ?? undefined), hostId };
  });

  // Delete for good — events, worktree, row. The PWA asks before calling.
  app.delete("/api/sessions/:id", async (req, reply) => {
    const { id } = req.params as { id: string };
    const ack = await api.delete(id, callerLabel(req) ?? undefined);
    if (!ack.ok) return reply.code(409).send({ error: ack.detail ?? "delete refused" });
    await app.stopActions?.(id);
    return reply.code(204).send();
  });

  // T8.4 (ADR-0025): the shared, revisioned draft of a session.
  const drafts = new DraftStore(draftRepo);
  app.get("/api/sessions/:id/draft", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    return drafts.get(id);
  });
  app.put("/api/sessions/:id/draft", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    const body = SaveDraftInput.safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "text, attachmentIds, baseRevision required" });
    const result = drafts.save(id, body.data, callerLabel(req));
    return result.ok ? result.draft : reply.code(409).send({ error: "Ein anderes Gerät hat den Entwurf inzwischen geändert.", current: result.conflict });
  });

  // T8.6: rename and pin — overview metadata, same class as archive.
  app.post("/api/sessions/:id/meta", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z.object({ title: z.string().max(200).nullable().optional(), pinned: z.boolean().optional(), autoResumeOnLimit: z.boolean().optional() }).strict().safeParse(req.body);
    if (!body.success || (body.data.title === undefined && body.data.pinned === undefined && body.data.autoResumeOnLimit === undefined)) return reply.code(400).send({ error: "title, pinned or autoResumeOnLimit required" });
    try {
      // ADR-0076 Nachtrag: die Limit-Wiederaufnahme ist eine Verhaltens-
      // entscheidung — der Manager lehnt Agenten-Akteure ab (403-artig).
      if (body.data.autoResumeOnLimit !== undefined) {
        const record = await api.setAutoResumeOnLimit(id, body.data.autoResumeOnLimit, callerLabel(req) ?? undefined);
        return { ...record, hostId };
      }
      return { ...await api.setMeta(id, { ...(body.data.title !== undefined ? { title: body.data.title } : {}), ...(body.data.pinned !== undefined ? { pinned: body.data.pinned } : {}) }), hostId };
    } catch (err) {
      const message = err instanceof Error ? err.message : "update failed";
      if (message.startsWith("unknown session")) return reply.code(404).send({ error: message });
      if (message.startsWith("Nur Menschen")) return reply.code(403).send({ error: message });
      throw err;
    }
  });
  app.post<{ Params: { id: string } }>("/api/sessions/:id/focus", async (req, reply) => {
    const { id } = req.params;
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    try {
      return { ...await api.suggestFocus(id, callerLabel(req) ?? undefined), hostId };
    } catch (err) {
      const message = err instanceof Error ? err.message : "focus update failed";
      return reply.code(message.startsWith("Nur Menschen") ? 403 : 422).send({ error: message });
    }
  });

  app.post("/api/sessions/:id/budget", async (req, reply) => {
    // T2.7 (EPIC-P2 §3 "Budget-Top-up (write-Klasse)"). Same shape as
    // /steer: 422 (not 200) when it's parked pending approval, since
    // ack.ok is false in that case too — the client already knows how to
    // handle that from the steer route.
    const { id } = req.params as { id: string };
    const body = z.object({ budgetUsd: z.number().positive(), reason: z.string().min(1).optional() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid budget" });
    if (req.policy?.decision === "approve") {
      const pending = await api.requestAgentAction("budget.increase", id, { newBudgetUsd: body.data.budgetUsd, reason: body.data.reason ?? null }, req.policy.actor);
      return reply.code(pending.approvalId ? 202 : 422).send(pending);
    }
    const ack = await api.requestBudgetTopUp(id, body.data.budgetUsd, body.data.reason, callerLabel(req) ?? undefined);
    return ack.ok ? ack : reply.code(422).send(ack);
  });

  // EPIC-P92 (ADR-0130): ein Ergebnis dauerhaft sichern — der Mensch über die Karte, ein Agent
  // per Antrag (Policy artifacts.save: approve). Nur Dateien im Arbeitsordner dieser Session.
  app.post("/api/sessions/:id/artifacts", async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = z.object({ path: z.string().min(1).max(4096) }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "invalid artifact path" });
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    if (req.policy?.decision === "approve") {
      const pending = await api.requestAgentAction("artifacts.save", id, { path: body.data.path }, req.policy.actor);
      return reply.code(pending.approvalId ? 202 : 422).send(pending);
    }
    const ack = await api.saveArtifact(id, body.data.path, callerLabel(req) ?? undefined);
    return ack.ok ? ack : reply.code(422).send(ack);
  });
}
