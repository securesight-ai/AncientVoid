import { z } from "zod";

/**
 * EPIC-P114 T114.8 (§3.5): Skill-Vorschläge je Projekt. Der Hub findet wiederkehrende Befehlsfolgen
 * in den Journalen; angelegt wird nur auf Wunsch über einen vorbereiteten Auftrag, der Hub schreibt
 * keine Skills. Dauerhaft gespeichert ist nur die Ablehnung.
 */
export const skillSuggestionsPath = "/api/skills/suggestions";
export const skillSuggestionDismissPath = "/api/skills/suggestions/dismiss";

/** Die Kennung einer Folge: sha256 aus Projekt und normalisierter Folge, frei von Geheimnissen. */
export const SkillSuggestionId = z.string().regex(/^[0-9a-f]{64}$/);

export const SkillSuggestion = z
  .object({
    id: SkillSuggestionId,
    /** Die Folge in normalisierter Form: Pfade, Zahlen und Strings sind Platzhalter. */
    commands: z.array(z.string().min(1)).min(2).max(4),
    /** Aufrufe der Folge in den ausgewerteten Sessions. */
    hits: z.number().int().positive(),
    /** Sessions, in denen die Folge lief. */
    sessions: z.number().int().positive(),
    /** Zeit des jüngsten Aufrufs; null, wenn das Journal keine Zeit trägt. */
    lastSeenAt: z.string().min(1).nullable(),
    /** Namensvorschlag für ein Skript, aus dem ersten Schritt der Folge. */
    scriptName: z.string().min(1),
    /** `extend` = ein vorhandener Skill passt nach Name oder Beschreibung. */
    action: z.enum(["create", "extend"]),
    /** Der passende Skill bei `extend`, sonst null. */
    skill: z.string().min(1).nullable(),
  })
  .strict();
export type SkillSuggestion = z.infer<typeof SkillSuggestion>;

export const SkillSuggestionsView = z
  .object({
    project: z.string().min(1),
    /** Zahl der ausgewerteten Sessions: die jüngsten des Projekts. */
    scannedSessions: z.number().int().nonnegative(),
    suggestions: z.array(SkillSuggestion),
  })
  .strict();
export type SkillSuggestionsView = z.infer<typeof SkillSuggestionsView>;

export const SkillSuggestionDismiss = z.object({ project: z.string().min(1).max(4096), id: SkillSuggestionId }).strict();
export type SkillSuggestionDismiss = z.infer<typeof SkillSuggestionDismiss>;
