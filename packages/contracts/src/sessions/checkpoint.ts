import { z } from "zod";
import { ProgressFilePath } from "./session-rules.ts";

/**
 * ADR-0174: Checkpoint einer Session — ein Punkt, an dem festgehalten ist, was fertig ist, woran gearbeitet
 * wird und was offen bleibt. Der Hub setzt ihn, wenn ein Plan fertig wird und vor einer Übergabe; der Agent
 * oder ein Mensch mit `hubctl checkpoint`. Ein einzelner Statuswechsel ist nie ein Checkpoint.
 */
export const SESSION_CHECKPOINT = "session.checkpoint";

/** Was gemeldet werden darf; `plan_completed` setzt nur der Hub. */
export const REPORTED_CHECKPOINT_REASONS = ["milestone", "validated", "handover", "end"] as const;
export const CHECKPOINT_REASONS = ["plan_completed", ...REPORTED_CHECKPOINT_REASONS] as const;

const note = z.string().trim().min(1).max(500);
/** Der Abschnitt der Fortschrittsdatei, den dieser Checkpoint auf den Stand gebracht hat. */
const ProgressSection = z.object({ path: ProgressFilePath, section: z.string().min(1).max(120) }).strict();

export const CheckpointReport = z.object({ reason: z.enum(REPORTED_CHECKPOINT_REASONS).default("milestone"), note, progress: ProgressSection.optional() }).strict();
export type CheckpointReport = z.infer<typeof CheckpointReport>;

/** Höchstens so viele Titel je Liste reisen im Ereignis (K5); `total` nennt immer die ganze Zahl. */
export const CHECKPOINT_TITLES_MAX = 10;
const titles = z.array(z.string().max(120)).max(CHECKPOINT_TITLES_MAX);

export const SessionCheckpoint = z.object({
  reason: z.enum(CHECKPOINT_REASONS),
  note: note.optional(),
  progress: ProgressSection.optional(),
  /** null: die Session hat keinen Plan — dann steht hier keine erfundene Null. */
  tasks: z.object({ total: z.number().int(), done: z.number().int(), running: titles, open: titles }).nullable(),
  at: z.number(),
  seq: z.number().int().nonnegative(),
});
export type SessionCheckpoint = z.infer<typeof SessionCheckpoint>;
