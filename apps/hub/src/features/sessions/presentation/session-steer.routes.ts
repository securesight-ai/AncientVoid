/**
 * EPIC-P112 T112.52 — Steer, Queue, Tool-Permissions, PC-Live (aus routes.ts gesplittet).
 */
import { ToolPermissionRequest, type PromptAttachment, type SteerInput } from "@ancientvoid/contracts";
import type { FastifyInstance } from "fastify";
import { blindAblehnung } from "../application/bildfaehigkeit.ts";
import type { PcLiveLookup } from "../application/ports.ts";
import type { SessionsApi } from "../application/api.ts";
import { allowsSecrets, sendHold } from "./secret-hold.ts";
import { internalArgsRefusal } from "../domain/technical-target.ts";
import { QueueEditRequest, SteerBody } from "./route-bodies.ts";
import type { SessionsRouteDeps } from "./route-deps.ts";

export function registerSessionSteerRoutes(
  app: FastifyInstance,
  api: SessionsApi,
  ctx: SessionsRouteDeps,
  pcLive: PcLiveLookup | undefined,
  resolveAttachments: (ids: string[]) => Promise<PromptAttachment[]>,
  bindAttachments?: (ids: string[], sessionId: string) => Promise<void>,
): void {
  const { callerLabel } = ctx;

  // T7.2 / ADR-0018 §3: a provider asks before a tool runs (called by the
  // permission bridge with its session-bound token). Answer by polling:
  // survives a hub restart, and no HTTP request is held for minutes.
  app.post("/api/sessions/:id/tool-permissions", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = ToolPermissionRequest.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid tool permission request" });
    const res = await api.requestToolPermission(id, parsed.data);
    return res.ok ? reply.code(201).send({ id: res.id }) : reply.code(422).send({ error: res.detail });
  });

  app.get("/api/sessions/:id/tool-permissions/:pid", async (req, reply) => {
    const { id, pid } = req.params as { id: string; pid: string };
    const waitMs = Math.min(Math.max(Number((req.query as { waitMs?: string }).waitMs ?? 0) || 0, 0), 25_000);
    const deadline = Date.now() + waitMs;
    for (;;) {
      const poll = await api.pollToolPermission(id, pid);
      if (!poll) return reply.code(404).send({ error: "unknown tool permission request" });
      if (poll.state === "answered" || Date.now() >= deadline) return poll;
      await new Promise((r) => setTimeout(r, 250));
    }
  });

  app.post("/api/sessions/:id/steer", async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = SteerBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "invalid steer input" });
    }
    const { inputId, revision, clientId, takeover, queue, args, position, ...raw } = parsed.data;
    // ADR-0155 §3: interne Argumente (`turnModel`, `oneTurn`) setzt nur der Hub selbst.
    const internal = internalArgsRefusal(args);
    if (internal) return reply.code(422).send({ ok: false, detail: internal });
    let input: SteerInput;
    if (raw.kind === "prompt") {
      const { attachmentIds, model, ...prompt } = raw;
      // Bildfähigkeit je Modell (Engine-Meldung, PR #2047): die gewählte oder die Gesprächs-Modell.
      if (attachmentIds?.length) {
        const blind = await blindAblehnung(ctx.deps.faehigkeiten, model ?? api.get(id)?.model);
        if (blind) return reply.code(422).send({ ok: false, detail: blind });
      }
      // ADR-0155 §2: `model` ist die Einmalwahl für genau diesen Zug — fehlt das Feld, bleibt der Prompt, wie er war.
      const chosen = model === undefined ? {} : { model };
      if (!prompt.text.trim() && !attachmentIds?.length) return reply.code(400).send({ error: "invalid steer input" });
      try {
        const typed = { ...prompt, ...chosen };
        input = attachmentIds?.length ? { ...typed, attachments: await resolveAttachments(attachmentIds) } : typed;
        // Gebrauch bindet: nur so fällt der Anhang, wenn das Gespräch gelöscht wird (BUG-0383, Folge).
        if (attachmentIds?.length) await bindAttachments?.(attachmentIds, id);
      } catch (err) {
        return reply.code(422).send({ ok: false, detail: err instanceof Error ? err.message : "Anhang fehlt" });
      }
    } else if (raw.kind === "configure") {
      input = { kind: "configure", ...(raw.model !== undefined ? { model: raw.model } : {}), ...(raw.permissionMode !== undefined ? { permissionMode: raw.permissionMode } : {}), ...(raw.effort !== undefined ? { effort: raw.effort } : {}) };
    } else input = raw;
    if (req.policy?.decision === "approve") {
      if (!api.get(id)) return reply.code(404).send({ ok: false, detail: "unknown session" });
      const ack =
        input.kind === "prompt"
          ? await api.requestAgentAction("steer.prompt", id, { input, typed: input.text }, req.policy.actor)
          : input.kind === "park" || input.kind === "stop"
            ? await api.requestAgentAction(input.kind === "park" ? "session.park" : "session.stop", id, {}, req.policy.actor)
            : { ok: false, detail: "Agenten können eine Session nur mit einem Prompt fortsetzen." };
      return reply.code("approvalId" in ack && ack.approvalId ? 202 : 422).send(ack);
    }
    if (position !== undefined && api.get(id)) ctx.deps.sharePosition?.(id, position);
    const held = input.kind === "prompt" && !allowsSecrets(req) ? api.secretHold(input.text) : null;
    if (held) return sendHold(reply, held);
    const ack = await api.steer(id, input, callerLabel(req) ?? undefined, {
      allowSecrets: true,
      ...(inputId !== undefined ? { inputId } : {}),
      ...(revision !== undefined ? { revision } : {}),
      ...(clientId !== undefined ? { clientId } : {}),
      ...(takeover ? { takeover } : {}),
      // ADR-0085: `false` ist eine Aussage ("nicht vormerken, jetzt lenken") — sie darf nicht
      // wie "nicht angegeben" verschwinden.
      ...(queue !== undefined ? { queue } : {}),
    });
    return ack.ok ? ack : reply.code(422).send(ack);
  });

  /**
   * EPIC-P15 T15.4: is this session open in a terminal at the PC? The interactive
   * Claude Code does not re-read its transcript, so what the phone sends shows there
   * only after reopening — the app says so instead of leaving the PC looking stale.
   */
  app.get("/api/sessions/:id/pc", async (req, reply) => {
    const { id } = req.params as { id: string };
    const record = api.get(id);
    if (!record) return reply.code(404).send({ error: "unknown session" });
    if (!record.nativeSessionId || !pcLive) return { open: false };
    const live = await pcLive.find(record.nativeSessionId);
    if (!live) return { open: false };
    return { open: true, kind: live.kind, name: live.name, state: live.state, nativeSessionId: record.nativeSessionId };
  });

  /** EPIC-P15 T15.3: prompts waiting for the running turn. */
  app.get("/api/sessions/:id/queue", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    return api.queued(id).map(({ id: queueId, text, createdAt, actor, attachments, delivery, position }) => ({ id: queueId, text, createdAt, actor, position, attachments: attachments?.length ?? 0, ...(delivery ? { delivery } : {}) }));
  });

  app.delete("/api/sessions/:id/queue/:queueId", async (req, reply) => {
    const { id, queueId } = req.params as { id: string; queueId: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    return (await api.unqueue(id, queueId, callerLabel(req) ?? undefined))
      ? { ok: true }
      : reply.code(404).send({ ok: false, detail: "nicht mehr in der Warteschlange" });
  });

  /** BUG-0114: einen vorgemerkten Prompt sofort steuern — in die laufende Unterhaltung. */
  app.post("/api/sessions/:id/queue/:queueId/send", async (req, reply) => {
    const { id, queueId } = req.params as { id: string; queueId: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    const ack = await api.sendQueuedNow(id, queueId, callerLabel(req) ?? undefined);
    return ack.ok ? ack : reply.code(422).send(ack);
  });

  /** ADR-0085: eine vorgemerkte Meldung nachtraeglich aendern — Text und/oder Stelle. */
  app.patch("/api/sessions/:id/queue/:queueId", async (req, reply) => {
    const { id, queueId } = req.params as { id: string; queueId: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    const parsed = QueueEditRequest.safeParse(req.body ?? {});
    if (!parsed.success) return reply.code(422).send({ ok: false, detail: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") });
    if (parsed.data.text === undefined && !parsed.data.move) return reply.code(422).send({ ok: false, detail: "weder Text noch Stelle angegeben" });
    const held = allowsSecrets(req) ? null : api.secretHold(parsed.data.text);
    if (held) return sendHold(reply, held);
    const ack = await api.editQueued(id, queueId, parsed.data, callerLabel(req) ?? undefined, { allowSecrets: true });
    return ack.ok ? ack : reply.code(422).send(ack);
  });
}
