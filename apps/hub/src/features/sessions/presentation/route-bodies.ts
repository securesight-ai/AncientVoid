/**
 * EPIC-P112 T112.52 — Zod-Bodies der Sessions-HTTP-Fläche (aus routes.ts gesplittet).
 */
import { AttachmentId, ENV_VAR_NAME, LoopSpec, SharedPosition, WorkspaceMode } from "@ancientvoid/contracts";
import { z } from "zod";

export const CreateSessionBody = z.object({
  // Mit `loop` bestimmt der Loop den internen Adapter; ohne `loop` ist `adapter` Pflicht (unten geprüft).
  adapter: z.string().min(1).optional(),
  project: z.string().min(1),
  prompt: z.string().optional(),
  model: z.string().optional(),
  budgetUsd: z.number().positive().nullable().optional(),
  // ENV_VAR_NAME (@ancientvoid/contracts): rejects a malicious env KEY here,
  // early, with a clean 400 — see SessionSpec's own doc comment and
  // TmuxRunner.spawn()'s matching runtime guard (defense in depth, same
  // pattern, same regex, single source of truth).
  env: z.record(z.string().regex(ENV_VAR_NAME), z.string()).optional(),
  args: z.record(z.string(), z.unknown()).optional(),
  /** Adoption (ADR-0011): continue an externally discovered session. */
  adoptNativeSessionId: z.string().min(1).optional(),
  /** ADR-0040: continue as a copy with its own id; overview title of the adoption. */
  adoptFork: z.boolean().optional(),
  title: z.string().min(1).max(120).optional(),
  /** Read-only mirror (ADR-0011 Erweiterung): show an observed opencode
   * session's conversation without adopting or running anything. */
  mirrorNativeSessionId: z.string().min(1).optional(),
  /** T7.10: uploaded files for the first prompt. */
  attachmentIds: z.array(AttachmentId).max(20).optional(),
  /** ADR-0057: Arbeitsort; ohne Angabe eigener Worktree. `confirmDirty` bestätigt einen Start in ungesicherten Änderungen. */
  workspaceMode: WorkspaceMode.optional(),
  confirmDirty: z.boolean().optional(),
  /** ADR-0081: bestätigt paralleles Schreiben in einem Nicht-Git-Ordner. */
  confirmSharedFolder: z.boolean().optional(),
  /** EPIC-P19: Loop / Dark Factory. Ohne Angabe verhält sich der Start wie vorher. */
  loop: LoopSpec.optional(),
  /** ADR-0193: freigegebener Standort zur ersten Frage; geht nie in Prompt oder Journal. */
  position: SharedPosition.optional(),
});

export const SteerBody = z.intersection(
  z.discriminatedUnion("kind", [
    /** ADR-0155 §2: `model` ist die Einmalwahl für genau diesen Zug — prüft der Vertrag (`refuseSteer`), Ablehnung als 422. */
    z.object({ kind: z.literal("prompt"), text: z.string(), attachmentIds: z.array(AttachmentId).max(20).optional(), model: z.string().optional() }),
    z.object({ kind: z.literal("stop") }),
    z.object({ kind: z.literal("park") }),
    z.object({ kind: z.literal("resume") }),
    z.object({ kind: z.literal("configure"), model: z.string().min(1).max(200).optional(), permissionMode: z.string().min(1).max(60).optional(), effort: z.string().min(1).max(16).nullable().optional() }),
  ]),
  z.object({
    inputId: z.string().min(1).optional(),
    revision: z.number().int().nonnegative().optional(),
    clientId: z.string().min(1).optional(),
    takeover: z.boolean().optional(),
    /** EPIC-P15 T15.3: hold a prompt back until the running turn ends. ADR-0085: aus-
     * druecklich `false` heisst "nicht vormerken, sondern jetzt lenken" — erlaubt bei
     * Adaptern mit steer (Pi), auch wenn sie Meldungen erst im naechsten Zug annehmen. */
    queue: z.boolean().optional(),
    /** ADR-0155 §3: `args` war nie Teil von steer. Es wird nur gelesen, um interne Schlüssel mit 422 abzulehnen — der Rest bleibt stimmlos weg. */
    args: z.record(z.string(), z.unknown()).optional(),
    /** ADR-0193: freigegebener Standort zu dieser Frage; `null` nimmt den alten zurück. */
    position: SharedPosition.nullable().optional(),
  }),
);

/** ADR-0085: was an einer vorgemerkten Meldung geaendert werden darf — Wortwahl und Stelle. */
export const QueueEditRequest = z
  .object({
    text: z.string().min(1).max(20_000).optional(),
    move: z.enum(["front", "back"]).optional(),
  })
  .strict();
