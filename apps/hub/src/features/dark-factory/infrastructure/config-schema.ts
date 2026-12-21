import { z } from "zod";

/**
 * EPIC-P91 / ADR-0129 §4: Bremsen der Dark Factory. Der Hub liest den
 * Abschnitt bei jeder Frage frisch aus der Datei; unlesbar heißt aus.
 * Streng: ein vertippter Schlüssel fällt auf, statt still die Vorgabe zu nehmen.
 */
export const DarkFactoryConfig = z.strictObject({
  /** Not-Aus: `false` verhindert Start, Push und Merge — auch laufender Läufe. */
  enabled: z.boolean().default(false),
  /** Allowlist der Projektpfade, die der Akteur `automation` starten darf. */
  projects: z.array(z.string().min(1)).default([]),
  maxRunsPerDay: z.number().int().min(0).max(100).default(3),
  maxMergesPerDay: z.number().int().min(0).max(100).default(3),
  maxDiffLines: z.number().int().min(1).max(100_000).default(800),
  /** ADR-0133: Reparaturversuche je Lauf, bevor er als blockiert endet. */
  maxRepairAttempts: z.number().int().min(0).max(10).default(3),
  requiredChecks: z.array(z.string().min(1).max(100)).min(1).max(20).default(["verify"]),
  baseBranch: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,100}$/).default("main"),
  ciTimeoutMinutes: z.number().int().min(1).max(1_440).default(60),
  reviewTimeoutMinutes: z.number().int().min(1).max(1_440).default(120),
  triggerPollSeconds: z.number().int().min(10).max(3_600).default(60),
  /**
   * EPIC-P96 T96.9: Promotion. Explizit gesetzt schlägt Legacy-`merge`.
   * Ohne beides bleibt Verhalten wie bisher (`auto`).
   */
  promotion: z.enum(["auto", "shadowed", "ask"]).optional(),
  /**
   * Legacy (vor Fabric-Promotion): `true`≈auto-merge, `false`≈shadow.
   * Migrationspfad Q21 — kein stiller Bruch bestehender Installationen.
   */
  merge: z.boolean().optional(),
  /**
   * EPIC-P96 T96.14: die Agenten-CLI, mit der Fabric-Tasks als Dark-Läufe starten (`{prompt}` oder letztes Argument).
   * Betreiber-Einstellung — nie Teil eines API-Auftrags. Ohne sie startet die Fabric keinen Task.
   */
  agentCommand: z.string().min(1).max(500).optional(),
});
export type DarkFactoryConfig = z.infer<typeof DarkFactoryConfig>;
