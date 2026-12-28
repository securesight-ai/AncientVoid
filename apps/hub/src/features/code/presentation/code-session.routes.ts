import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { FILE_EDIT_MAX_BYTES, FormatRequest, SHELL_COMMAND_MAX_CHARS, ShellCommandRequest, type ActionDefinition } from "@ancientvoid/contracts";
import {
  BUILTIN_ACTIONS,
  FEEDBACK_MAX_ITEMS,
  FEEDBACK_NOTE_MAX_CHARS,
  composeFileFeedback,
  detectedActions,
  resolveFeedbackItems,
  workspaceIdentity,
  type ActionRunner,
  type CodeApi,
} from "../index.ts";
import type { CodeRouteDeps } from "./route-deps.ts";
import type { CodeTarget } from "./code-target.ts";

/**
 * EPIC-P112 T112.29: Diagnosen, Datei-Feedback und Session-Aktionen —
 * aus code.routes.ts gesplittet (≤400 Z.).
 */
export function registerCodeSessionRoutes(
  app: FastifyInstance,
  ctx: CodeRouteDeps,
  opts: {
    code: CodeApi;
    runner: ActionRunner;
    target: (req: FastifyRequest, reply: FastifyReply) => Promise<CodeTarget | null>;
  },
): void {
  const { deps, callerLabel, sessions } = ctx;
  const { code, runner, target } = opts;

  async function trustKey(t: CodeTarget): Promise<string> {
    const project = t.identity.sessionId ? sessions.get(t.identity.sessionId)?.project : undefined;
    return code.canonicalPath(project ?? t.root);
  }

  app.get("/api/diagnostics/trust", async (req, reply) => {
    const t = await target(req, reply);
    if (!t) return;
    const key = await trustKey(t);
    return deps.trust ? deps.trust.get(key) : { trusted: false, project: key, by: null, at: null };
  });

  app.post("/api/diagnostics/trust", async (req, reply) => {
    if (req.policy?.decision === "approve") return reply.code(403).send({ error: "Projekte gibt ein Mensch frei." });
    const body = z.object({ trusted: z.boolean() }).safeParse(req.body);
    if (!body.success) return reply.code(400).send({ error: "trusted (boolean) required" });
    if (!deps.trust) return reply.code(501).send({ error: "Projekt-Freigaben sind auf diesem Hub nicht eingerichtet." });
    const t = await target(req, reply);
    if (!t) return;
    return deps.trust.set(await trustKey(t), body.data.trusted, callerLabel(req) ?? null);
  });

  /** Prüfen nur auf ausdrückliche Anfrage — das bloße Öffnen einer Datei startet keinen Prüfer. */
  app.post("/api/diagnostics/run", async (req, reply) => {
    const q = req.query as { path?: string };
    if (!q.path) return reply.code(400).send({ error: "path required" });
    const t = await target(req, reply);
    if (!t) return;
    const trusted = deps.trust ? deps.trust.get(await trustKey(t)).trusted : false;
    const result = await deps.diagnostics.runDiagnostics(t.root, q.path, { trusted });
    return result ?? reply.code(404).send({ error: "file not found, not a regular file, or outside the workspace" });
  });

  /** EPIC-P128 T128.21: Text aus dem Editor prüfen und formatieren. Schreibt nichts; Projektwerkzeuge nur nach Freigabe. */
  app.post("/api/code/format", { bodyLimit: 12 * FILE_EDIT_MAX_BYTES + 1024 }, async (req, reply) => {
    const q = req.query as { path?: string };
    const body = FormatRequest.safeParse(req.body);
    if (!q.path || !body.success) return reply.code(400).send({ error: "Dateipfad, Text und gespeicherter Stand erforderlich." });
    const t = await target(req, reply);
    if (!t) return;
    const trusted = deps.trust ? deps.trust.get(await trustKey(t)).trusted : false;
    const result = await deps.diagnostics.formatText(t.root, q.path, body.data, { trusted });
    return result ?? reply.code(404).send({ error: "Datei nicht gefunden oder außerhalb des Arbeitsordners." });
  });

  const FeedbackBody = z.object({
    items: z
      .array(
        z.object({
          path: z.string().min(1),
          revision: z.string().min(1),
          startLine: z.number().int().positive(),
          endLine: z.number().int().positive(),
          note: z.string().max(FEEDBACK_NOTE_MAX_CHARS),
          diagnostic: z.object({ code: z.string().nullable(), message: z.string().max(2000), source: z.string().max(100) }).optional(),
        }),
      )
      .min(1)
      .max(FEEDBACK_MAX_ITEMS),
    targetSessionId: z.string().min(1).optional(),
    operationId: z.string().min(8).max(128).optional(),
  });

  async function feedbackPrepare(req: FastifyRequest, reply: FastifyReply) {
    const { id } = req.params as { id: string };
    if (req.policy?.decision === "approve") {
      await reply.code(403).send({ error: "Datei-Feedback versendet ein Mensch." });
      return null;
    }
    const record = sessions.get(id);
    const root = record ? sessions.workdirOf(id) : undefined;
    if (!record || !root) {
      await reply.code(404).send({ error: "unknown session" });
      return null;
    }
    const body = FeedbackBody.safeParse(req.body);
    if (!body.success) {
      await reply.code(400).send({ error: "invalid feedback input", issues: body.error.issues });
      return null;
    }
    const identity = await workspaceIdentity(root, { id, base: record.worktreeSha });
    const items = await resolveFeedbackItems(root, identity, body.data.items.map((i) => ({ ...i, diagnostic: i.diagnostic })));
    return { body: body.data, items, prompt: composeFileFeedback(items, identity.head), id };
  }

  app.post("/api/sessions/:id/files/feedback/preview", async (req, reply) => {
    const prep = await feedbackPrepare(req, reply);
    if (!prep) return;
    return { prompt: prep.prompt, stale: prep.items.filter((i) => i.stale).map((i) => ({ path: i.path, reason: i.staleReason })) };
  });

  app.post("/api/sessions/:id/files/feedback/send", async (req, reply) => {
    const prep = await feedbackPrepare(req, reply);
    if (!prep) return;
    const stale = prep.items.filter((i) => i.stale);
    if (stale.length > 0) {
      return reply.code(422).send({ ok: false, detail: `Veraltete Befunde zuerst neu auswählen: ${stale.map((s) => `${s.path} (${s.staleReason})`).join("; ")}` });
    }
    if (!prep.body.operationId) return reply.code(400).send({ error: "operationId required" });
    const empfaenger = prep.body.targetSessionId ?? prep.id;
    if (!sessions.get(empfaenger)) return reply.code(404).send({ ok: false, detail: "Empfänger-Session unbekannt" });
    try {
      const ack = await sessions.steer(empfaenger, { kind: "prompt", text: prep.prompt }, callerLabel(req) ?? undefined, {
        inputId: prep.body.operationId,
        allowSecrets: true,
      });
      return ack.ok ? { ok: true } : reply.code(422).send({ ok: false, detail: ack.detail ?? "Versand fehlgeschlagen" });
    } catch (err) {
      return reply.code(422).send({ ok: false, detail: err instanceof Error ? err.message : "Versandfehler" });
    }
  });

  async function actionsFor(sessionId: string): Promise<{ root: string; actions: ActionDefinition[] } | null> {
    const root = sessions.workdirOf(sessionId);
    if (!root || !sessions.get(sessionId)) return null;
    const configured = deps.actions ?? [];
    const seen = new Set<string>();
    const actions = [...configured, ...(await detectedActions(root)), ...BUILTIN_ACTIONS].filter((a) => !seen.has(a.id) && seen.add(a.id));
    return { root, actions };
  }

  app.get("/api/sessions/:id/actions", async (req, reply) => {
    const { id } = req.params as { id: string };
    const found = await actionsFor(id);
    if (!found) return reply.code(404).send({ error: "unknown session" });
    return { actions: found.actions, runs: runner.list(id) };
  });

  app.get("/api/sessions/:id/actions/runs/:runId", async (req, reply) => {
    const { id, runId } = req.params as { id: string; runId: string };
    const run = runner.get(id, runId);
    return run ?? reply.code(404).send({ error: "unknown run" });
  });

  app.post("/api/sessions/:id/actions/runs/:runId/stop", async (req, reply) => {
    const { id, runId } = req.params as { id: string; runId: string };
    if (!runner.get(id, runId)) return reply.code(404).send({ error: "unknown run" });
    if (!runner.stop(id, runId)) return reply.code(409).send({ error: "Der Befehl läuft nicht mehr." });
    return reply.code(202).send(runner.get(id, runId));
  });

  app.post("/api/sessions/:id/actions/:action", async (req, reply) => {
    const { id, action } = req.params as { id: string; action: string };
    const body = (req.body ?? {}) as { params?: Record<string, unknown> };
    const found = await actionsFor(id);
    if (!found) return reply.code(404).send({ error: "unknown session" });
    const def = found.actions.find((a) => a.id === action);
    if (!def) return reply.code(404).send({ error: "unknown action" });
    const params: Record<string, string> = {};
    for (const [k, v] of Object.entries(body.params ?? {})) {
      if (typeof v !== "string") return reply.code(400).send({ error: `Parameter „${k}“ muss Text sein.` });
      if (v !== "") params[k] = v;
    }
    try {
      const run = await runner.start(id, found.root, def, params, callerLabel(req));
      return reply.code(202).send(run);
    } catch (err) {
      return reply.code(409).send({ error: err instanceof Error ? err.message : "Aktion nicht gestartet" });
    }
  });

  // EPIC-P126 (ADR-0168): ein Befehl, den ein Mensch im Chat getippt hat. Eigene Route und
  // eigene Policy (`shell.run`): Registrierte Aktionen prüfen ihre Parameter gegen ein Muster,
  // dieser Text ist absichtlich frei — die Policy lässt nur einen Menschen durch.
  app.post("/api/sessions/:id/shell", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = ShellCommandRequest.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: `Der Befehl muss 1 bis ${SHELL_COMMAND_MAX_CHARS} Zeichen ohne NUL haben.` });
    const root = sessions.workdirOf(id);
    if (!root || !sessions.get(id)) return reply.code(404).send({ error: "unknown session" });
    try {
      const run = await runner.startShell(id, root, parsed.data.command, callerLabel(req));
      return reply.code(202).send(run);
    } catch (err) {
      return reply.code(409).send({ error: err instanceof Error ? err.message : "Befehl nicht gestartet" });
    }
  });
}
