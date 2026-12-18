import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { SecondOpinionKind, SecondOpinionSubject } from "@ancientvoid/contracts";
import type { SessionsService } from "../application/sessions-service.ts";
import { SecondOpinionRefused } from "../application/second-opinion.ts";
import { isSecretHeld, sendHold } from "./secret-hold.ts";

/**
 * EPIC-P117 T117.9 / ADR-0155 §3 „Freigabe" und „Rollen": Vorschau und Versand der
 * Zweitmeinung. Die Policy-Operationen (`sessions.second_opinion.preview` für Mensch und
 * Fleet, `sessions.second_opinion.send` nur für den Menschen) entscheidet der Hook; hier
 * gibt es keinen `ALLOW_SECRETS`-Weg — ein Treffer hält an, ohne Ausnahme.
 */

const GewaehlterTeil = z.object({
  name: z.string().min(1).max(200),
  label: z.string().min(1).max(200),
  ref: z.string().min(1).max(200),
  text: z.string(),
});

/** Die Felder einer Anfrage — Vorschau und Versand teilen sie; der Versand trägt dazu die Freigabe. */
const WunschFelder = {
  requestId: z.uuid(),
  kind: SecondOpinionKind,
  subject: SecondOpinionSubject,
  adapter: z.string().min(1).max(200),
  // Pflicht, auch als null: eine fehlende Wahl wird nicht still zum Standardmodell.
  model: z.string().min(1).max(200).nullable(),
  blind: z.boolean(),
  /** Vom Menschen ausdrücklich gewählte Zusatzteile (Epic §3.3.1) — jeder unter dem Hash der Freigabe. */
  chosen: z.array(GewaehlterTeil).max(50).optional(),
};

const WunschForm = z.object(WunschFelder);

/** Die Art muss zum Bezug passen — sonst stünde im Entwurf eine Nachricht, obwohl ein Diff gemeint war. */
function bezugPasst(wunsch: z.output<typeof WunschForm>, ctx: z.RefinementCtx): void {
  if ((wunsch.kind === "message") !== ("seq" in wunsch.subject)) {
    ctx.addIssue({ code: "custom", message: `Bezug passt nicht zur Art ${wunsch.kind}`, path: ["subject"] });
  }
}

const SecondOpinionWunsch = WunschForm.superRefine(bezugPasst);
const SecondOpinionVersand = z.object({ ...WunschFelder, consent: z.string().min(1).max(4096) }).superRefine(bezugPasst);

/** Der Akteur aus dem Policy-Hook — die Freigabe gilt für ihn; ohne gibt es nichts zu signieren. */
function akteur(req: FastifyRequest): string | null {
  return req.policy?.actor ?? null;
}

/** Ablehnungen werden Antwort; ein Geheimnis hält an (428); was der Start wirft, bleibt laut (und hat den Auftrag vorher beendet). */
function antwort(reply: FastifyReply, err: unknown): FastifyReply {
  if (err instanceof SecondOpinionRefused) return reply.code(err.status).send(err.body);
  if (isSecretHeld(err)) return sendHold(reply, err);
  throw err;
}

export function registerSecondOpinionRoutes(app: FastifyInstance, api: SessionsService): void {
  // T117.11: die Aufträge der Quelle — Policy `read` (Lesen). Das Ergebnis selbst liest der Blob-Weg der Quelle (`GET …/blobs/:hash`).
  app.get("/api/sessions/:id/second-opinion", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    try {
      return await api.secondOpinionLinks(id);
    } catch (err) {
      return antwort(reply, err);
    }
  });

  // T117.11 (ADR-0155 §3 „Lebenszyklus"): nur diesen Auftrag abbrechen — die Quelle bleibt unberührt. Nur der Mensch (`sessions.second_opinion.abort`).
  app.post("/api/sessions/:id/second-opinion/:requestId/abort", async (req, reply) => {
    const { id, requestId } = req.params as { id: string; requestId: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    const actor = akteur(req);
    if (actor === null) return reply.code(403).send({ error: "Akteur unbekannt — der Abbruch braucht ein Gerätetoken" });
    try {
      return await api.secondOpinionAbort(id, requestId, actor);
    } catch (err) {
      return antwort(reply, err);
    }
  });

  app.post("/api/sessions/:id/second-opinion/preview", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    const parsed = SecondOpinionWunsch.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid second opinion", issues: parsed.error.issues });
    const actor = akteur(req);
    if (actor === null) return reply.code(403).send({ error: "Akteur unbekannt — die Vorschau braucht ein Gerätetoken" });
    try {
      return await api.secondOpinionPreview(id, parsed.data, actor);
    } catch (err) {
      return antwort(reply, err);
    }
  });

  app.post("/api/sessions/:id/second-opinion", async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!api.get(id)) return reply.code(404).send({ error: "unknown session" });
    const parsed = SecondOpinionVersand.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid second opinion", issues: parsed.error.issues });
    const { consent, ...wunsch } = parsed.data;
    const actor = akteur(req);
    if (actor === null) return reply.code(403).send({ error: "Akteur unbekannt — der Versand braucht ein Gerätetoken" });
    try {
      const versand = await api.secondOpinionSend(id, wunsch, actor, consent);
      return reply.code(versand.duplicate ? 200 : 202).send(versand);
    } catch (err) {
      return antwort(reply, err);
    }
  });
}
