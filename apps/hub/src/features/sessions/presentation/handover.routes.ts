import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { LeadMoveConflictError, LeadMoveUnavailableError, type HandoverLeadInput, type HandoverProgram, type HandoverReclaimInput } from "../application/handover-lead.ts";
import { allowsSecrets, sendHold } from "./secret-hold.ts";
import type { SessionsRouteDeps } from "./route-deps.ts";

const HandoverBody = z.object({
  adapter: z.string().min(1),
  model: z.string().min(1).optional(),
  prompt: z.string().min(1),
});

/** EPIC-P117 T117.13: die Rückkehr trägt ihr Ziel statt `adapter`/`model` — die bestehende Form (ADR-0155 §4 „Ziel“). */
const ExistingTarget = z.object({ kind: z.literal("existing"), sessionId: z.string().min(1) });

/** EPIC-P117 T117.13 (ADR-0155 §4 „Anlass“): der manuelle Weg — `lead: true`, Auftrags-ID und ein Ziel. */
const LeadBody = z
  .object({
    lead: z.literal(true),
    requestId: z.uuid(),
    prompt: z.string().min(1),
    target: ExistingTarget.optional(),
    adapter: z.string().min(1).optional(),
    model: z.string().min(1).optional(),
  })
  .superRefine((body, ctx) => {
    // Entweder die Rückkehr oder ein neues Ziel — das Schema allein ließe beides und keines zu.
    if (body.target === undefined && body.adapter === undefined) {
      ctx.addIssue({ code: "custom", path: ["adapter"], message: "Ziel fehlt: adapter für ein neues Ziel oder target für die Rückkehr" });
    }
    if (body.target !== undefined && body.adapter !== undefined) {
      ctx.addIssue({ code: "custom", path: ["target"], message: "entweder target oder adapter und model — nicht beides" });
    }
  })
  .transform((body): HandoverLeadInput => ({
    program: "lead",
    requestId: body.requestId,
    prompt: body.prompt,
    target: body.target ?? { kind: "new", adapter: body.adapter!, model: body.model ?? null },
  }));

/**
 * Nur der Anlass entscheidet: `lead: true` wählt den Führungsweg, sonst parst P21 mit seinem unveränderten
 * Schema. `requestId` und `target` gehören allein zum Führungsweg — ohne `lead: true` sind sie ein
 * unvollständiger Auftrag (400), nicht ein P21, dem das Schema sie still weg nähme.
 */
const LeadSwitch = z.object({ lead: z.union([z.boolean(), z.literal("reclaim")]).optional(), requestId: z.unknown().optional(), target: z.unknown().optional() });
const LEAD_FIELDS = ["requestId", "target"] as const;

/** EPIC-P117 T117.14 (ADR-0155, Crashfälle „Status unklar"): `lead: "reclaim"` holt die Führung an einer abgegebenen Quelle zurück — nur der Mensch, ohne weitere Felder. */
const ReclaimBody = z.object({ lead: z.literal("reclaim") }).strict().transform((): HandoverReclaimInput => ({ program: "reclaim" }));

type ParsedHandover = { success: true; data: HandoverProgram } | { success: false; error: z.ZodError };

function parseHandover(body: unknown): ParsedHandover {
  const probe = LeadSwitch.safeParse(body);
  if (!probe.success) return probe;
  if (probe.data.lead === true) return LeadBody.safeParse(body);
  if (probe.data.lead === "reclaim") return ReclaimBody.safeParse(body);
  const stray = LEAD_FIELDS.find((field) => probe.data[field] !== undefined);
  if (stray !== undefined) {
    return {
      success: false,
      error: new z.ZodError([{ code: "custom", path: [stray], message: `${stray} gehört zum Führungsweg — lead: true fehlt` }]),
    };
  }
  return HandoverBody.safeParse(body);
}

/** EPIC-P21 T21.2 (ADR-0039): hand a session over to another provider, harness or model. */
export function registerHandoverRoutes(app: FastifyInstance, ctx: SessionsRouteDeps): void {
  const { sessions, callerLabel, hostId } = ctx;

  app.get("/api/sessions/:id/handover", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!sessions.get(id)) return reply.code(404).send({ error: "unknown session" });
    return sessions.handoverDraft(id);
  });

  app.post("/api/sessions/:id/handover", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!sessions.get(id)) return reply.code(404).send({ error: "unknown session" });
    // An agent never moves work between providers on its own — that is a person's call.
    if (req.policy?.decision === "approve") return reply.code(403).send({ error: "Übergabe braucht einen Menschen, nicht einen Agenten" });
    const parsed = parseHandover(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid handover", issues: parsed.error.issues });
    const held = parsed.data.program === "reclaim" || allowsSecrets(req) ? null : sessions.secretHold(parsed.data.prompt);
    if (held) return sendHold(reply, held);
    try {
      // EPIC-P117 T117.13: der Führungsweg legt keine Session an — die Antwort ist der Auftrag, den der Port ausgeführt hat.
      if (parsed.data.program === "lead") {
        const outcome = await sessions.handover(id, parsed.data, callerLabel(req) ?? undefined, { allowSecrets: true });
        // EPIC-P117 T117.14: die Umsetzung meldet die Session, die jetzt führt; ein Port, der nur zählt, meldet nichts.
        return reply.code(200).send({ requestId: parsed.data.requestId, from: id, target: parsed.data.target, ...(outcome ? { to: outcome.to, state: outcome.state } : {}) });
      }
      if (parsed.data.program === "reclaim") return reply.code(200).send(await sessions.handover(id, parsed.data, callerLabel(req) ?? undefined));
      const record = await sessions.handover(id, parsed.data, callerLabel(req) ?? undefined, { allowSecrets: true });
      return reply.code(201).send({ ...record, hostId });
    } catch (err) {
      // Ohne gebundenen Wechsel ist die Route ehrlich: 501 — nie ein P21 daneben.
      if (err instanceof LeadMoveUnavailableError) return reply.code(501).send({ error: err.message });
      // EPIC-P117 T117.14: Konflikt am Zustand der Quelle — zweiter Wechsel, anderer Inhalt unter derselber Auftrags-ID, nicht führend, unklar.
      if (err instanceof LeadMoveConflictError) return reply.code(409).send({ error: err.message });
      return reply.code(422).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });
}
