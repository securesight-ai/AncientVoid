import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Ack, PromptAttachment, ReviewNote, ReviewNoteView, SteerInput } from "@ancientvoid/contracts";
import { CreateReviewNoteInput, REVIEW_NOTE_MAX_CHARS, SetReviewNoteStatusInput, SendReviewFeedbackInput } from "@ancientvoid/contracts";
import { composeFeedbackPackage, composeFeedbackPrompt, promptNeedsAttachment } from "../application/api.ts";
import type { ReviewsFeature } from "../index.ts";

/**
 * EPIC-P36 / ADR-0055: Review-Notizen zur Diff-Ansicht. Kanonischer Zustand
 * liegt im ReviewStore (Journal+Snapshot, K7); diese Routen falten
 * Status und versenden gesammelt über den bestehenden Steer-Pfad
 * (Operations-ID = Steer-inputId, kein zweites Queue-System).
 * T106.67: schmales Deps-Interface statt RouteContext (P112 N5).
 */

/** Session-Record, soweit die Routen ihn lesen. */
interface ReviewSessionRecord {
  project: string;
  worktreeSha: string | null;
}

export interface ReviewsRouteDeps {
  /** Journal + Anker-Urteile (inkl. Diff-/HEAD-Cache) — die Composition bindet `createReviewsFeature`. */
  reviews: ReviewsFeature | undefined;
  attachments:
    | {
        save(bytes: Uint8Array, name: string, mimeType: string): Promise<{ id: string }>;
        resolve(ids: readonly string[]): Promise<PromptAttachment[]>;
      }
    | undefined;
  sessions: {
    get(id: string): ReviewSessionRecord | undefined;
    workdirOf(id: string): string | undefined;
    steer(
      sessionId: string,
      input: SteerInput,
      actor?: string,
      meta?: { inputId?: string; allowSecrets?: boolean },
    ): Promise<Ack>;
  };
  callerLabel: (req: FastifyRequest) => string | null;
}

const UpdateReviewNoteInput = z.object({ text: z.string().min(1).max(REVIEW_NOTE_MAX_CHARS) });

/** Ohne konfigurierte Anhänge darf der Inline-Prompt nicht unbegrenzt wachsen. */
const SEND_INLINE_HARD_CAP_CHARS = 30_000;

export function registerReviewsRoutes(app: FastifyInstance, deps: ReviewsRouteDeps): void {
  const { reviews, attachments: attachmentStore, callerLabel, sessions } = deps;
  if (!reviews) {
    // Gleiches Muster wie Approvals/WebAuthn: ohne Store keine Halbfabrikate.
    app.get("/api/sessions/:id/reviews", async () => ({ error: "Reviews sind auf diesem Hub nicht eingerichtet." }));
    return;
  }

  // Notizen erst nach dem Diff lesen (Reihenfolge wie vor T112.136): liest man sie vorher,
  // ändert ein nebenläufiger Write die Antwortmenge.
  const viewsFor = async (id: string, record: ReviewSessionRecord): Promise<ReviewNoteView[]> => {
    const context = await reviews.diffContext(id, sessions.workdirOf(id) ?? record.project, record.worktreeSha);
    return reviews.anchorViews(reviews.store.list(id), context);
  };

  app.get("/api/sessions/:id/reviews", async (req, reply) => {
    const { id } = req.params as { id: string };
    const record = sessions.get(id);
    if (!record) return reply.code(404).send({ error: "unknown session" });
    return { items: await viewsFor(id, record), journalSkippedLines: reviews.store.recoveryReport(id).skippedLines };
  });

  app.post("/api/sessions/:id/reviews", async (req, reply) => {
    if (req.policy?.decision === "approve") return reply.code(403).send({ error: "Review-Notizen sind menschliche Eingaben." });
    const { id } = req.params as { id: string };
    const record = sessions.get(id);
    if (!record) return reply.code(404).send({ error: "unknown session" });
    const parsed = CreateReviewNoteInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid review note", issues: parsed.error.issues });
    const input = parsed.data;
    // headSha ergänzt der Hub (ADR-0055 §1): die Identität des uncommitteten
    // Rests ist Server-Wissen, die PWA kennt nur baseRef.
    if (input.basis.scope.kind === "uncommitted" && (input.basis.headSha === null || input.basis.headSha === undefined)) {
      input.basis.headSha = (await reviews.diffContext(id, sessions.workdirOf(id) ?? record.project, record.worktreeSha)).head;
    }
    const note = reviews.store.create(id, input);
    return reply.code(201).send({ note });
  });

  app.patch("/api/sessions/:id/reviews/:noteId", async (req, reply) => {
    if (req.policy?.decision === "approve") return reply.code(403).send({ error: "Review-Notizen sind menschliche Eingaben." });
    const { id, noteId } = req.params as { id: string; noteId: string };
    const parsed = UpdateReviewNoteInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid review note", issues: parsed.error.issues });
    const note = reviews.store.updateText(id, noteId, parsed.data.text);
    if (!note) return reply.code(404).send({ error: "unknown review note" });
    return { note };
  });

  app.delete("/api/sessions/:id/reviews/:noteId", async (req, reply) => {
    if (req.policy?.decision === "approve") return reply.code(403).send({ error: "Review-Notizen sind menschliche Eingaben." });
    const { id, noteId } = req.params as { id: string; noteId: string };
    const removed = reviews.store.delete(id, noteId);
    return removed ? reply.code(200).send({ ok: true }) : reply.code(404).send({ error: "unknown review note" });
  });

  app.post("/api/sessions/:id/reviews/:noteId/status", async (req, reply) => {
    if (req.policy?.decision === "approve") return reply.code(403).send({ error: "Review-Status setzt ein Mensch." });
    const { id, noteId } = req.params as { id: string; noteId: string };
    const parsed = SetReviewNoteStatusInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid status", issues: parsed.error.issues });
    const note = reviews.store.setStatus(id, noteId, parsed.data.status);
    if (!note) return reply.code(404).send({ error: "unknown review note" });
    return { note };
  });

  /** Vorschau des gebündelten Prompts — dieselbe Komposition, die der
   * Versand später tatsächlich abschickt (keine zweite Formatierung). */
  app.post("/api/sessions/:id/reviews/preview", async (req, reply) => {
    if (req.policy?.decision === "approve") return reply.code(403).send({ error: "Vorschau ist für Menschen." });
    const { id } = req.params as { id: string };
    if (!sessions.get(id)) return reply.code(404).send({ error: "unknown session" });
    const parsed = z.object({ noteIds: z.array(z.string().uuid()).min(1) }).safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid preview input", issues: parsed.error.issues });
    const selected = parsed.data.noteIds
      .map((nid) => reviews.store.get(id, nid))
      .filter((n): n is ReviewNote => Boolean(n));
    if (selected.length === 0) return reply.code(404).send({ error: "unknown review notes" });
    return { prompt: composeFeedbackPrompt(selected), needsAttachment: promptNeedsAttachment(selected) };
  });

  app.post("/api/sessions/:id/reviews/send", async (req, reply) => {
    if (req.policy?.decision === "approve") return reply.code(403).send({ error: "Review-Feedback versendet ein Mensch." });
    const { id } = req.params as { id: string };
    const record = sessions.get(id);
    if (!record) return reply.code(404).send({ error: "unknown session" });
    const parsed = SendReviewFeedbackInput.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: "invalid send input", issues: parsed.error.issues });
    const { noteIds, targetSessionId, operationId } = parsed.data;

    const target = targetSessionId ?? id;
    if (!sessions.get(target)) return reply.code(404).send({ ok: false, detail: "Empfänger-Session unbekannt" });

    const selected: ReviewNote[] = noteIds.map((nid) => reviews.store.get(id, nid)).filter((n): n is ReviewNote => Boolean(n));
    const missing = noteIds.filter((nid) => !reviews.store.get(id, nid));
    if (missing.length > 0) return reply.code(422).send({ ok: false, detail: `Unbekannte Notizen: ${missing.join(", ")}` });

    // Veraltete Anker nicht versenden — der Bezug wäre nicht mehr nachvollziehbar (AC-P36-2).
    const views = await viewsFor(id, record);
    const stale = views.filter((v) => v.anchorState === "stale" && noteIds.includes(v.id));
    if (stale.length > 0) {
      const detail = `Veraltete Anker zuerst neu verankern oder entfernen: ${stale.map((s) => `${s.anchor.path} (${s.staleReason})`).join("; ")}`;
      // Auch der abgewiesene Versand ist ein Befund an der Notiz (AC-P36-5).
      reviews.store.recordSend(id, { operationId, noteIds, ok: false, detail });
      return reply.code(422).send({ ok: false, detail });
    }

    const prompt = composeFeedbackPrompt(selected);
    let packed: { data: Uint8Array; name: string; mimeType: string } | null = null;
    if (promptNeedsAttachment(selected)) {
      if (attachmentStore) {
        packed = { data: new TextEncoder().encode(composeFeedbackPackage(selected)), name: "review-feedback.md", mimeType: "text/markdown" };
      } else if (prompt.length > SEND_INLINE_HARD_CAP_CHARS) {
        return reply.code(422).send({ ok: false, detail: "Feedback-Paket zu groß und keine Anhänge konfiguriert." });
      }
    }

    let promptToSend = prompt;
    let attachmentIds: string[] | undefined;
    if (packed) {
      try {
        const record = await attachmentStore!.save(packed.data, packed.name, packed.mimeType);
        attachmentIds = [record.id];
        promptToSend = `${prompt}\n\n(Vollständiges Feedback-Paket im Anhang review-feedback.md)`;
      } catch (err) {
        return reply.code(422).send({ ok: false, detail: err instanceof Error ? err.message : "Anhang fehlgeschlagen" });
      }
    }

    let ack: Awaited<ReturnType<typeof sessions.steer>>;
    try {
      ack = await sessions.steer(
        target,
        attachmentIds
          ? { kind: "prompt", text: promptToSend, attachments: await attachmentStore!.resolve(attachmentIds) }
          : { kind: "prompt", text: promptToSend },
        callerLabel(req) ?? undefined,
        // EPIC-P97: composed from review notes that quote code — redacted, not held.
        { inputId: operationId, allowSecrets: true },
      );
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Versandfehler";
      reviews.store.recordSend(id, { operationId, noteIds, ok: false, detail });
      return reply.code(422).send({ ok: false, detail });
    }
    reviews.store.recordSend(id, { operationId, noteIds, ok: ack.ok, detail: "detail" in ack && typeof ack.detail === "string" ? ack.detail : null });
    if (!ack.ok) {
      // Notizen bleiben Entwurf mit Ursache (AC-P36-5) — nie still, nie doppelt blind retryen.
      return reply.code(422).send({ ok: false, detail: ack.detail ?? "Versand fehlgeschlagen" });
    }
    return { ok: true, prompt, attachmentIds: attachmentIds ?? [] };
  });
}
