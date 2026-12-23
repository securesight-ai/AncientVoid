import { z } from "zod";

/**
 * EPIC-P102 (ADR-0159): Eingabe der Entscheidungsfunktion. Die Bezeichner sind Englisch wie im
 * übrigen Vertrag; die deutschen Entwurfsnamen des Epics stehen in ADR-0159 gegenüber.
 * Im Code steht kein Modellname (AC-P102-1) — welche Modelle eine Stufe bilden, sagt allein die Policy.
 */

/** Die Stufen als Level, aufsteigend: L lokal, G günstig in der Cloud, S stark. */
export const ROUTING_TIERS = ["L", "G", "S"] as const;
export type RoutingTier = (typeof ROUTING_TIERS)[number];
export const RoutingTier = z.enum(ROUTING_TIERS);

/** Level einer Stufe (0 = L, 1 = G, 2 = S) — die Regeln rechnen mit dem Level, nicht mit dem Zeichen. */
export const TIER_LEVEL: Readonly<Record<RoutingTier, number>> = { L: 0, G: 1, S: 2 };

/** Die Stufe eines Levels; außerhalb liegende Werte liegen an den Enden, höher als S gibt es nicht. */
export function tierAtLevel(level: number): RoutingTier {
  const index = Math.min(Math.max(Math.trunc(level), 0), ROUTING_TIERS.length - 1);
  return ROUTING_TIERS[index]!;
}

/** Aufgabenklasse (P87): easy = einfach, medium = mittel, hard = schwer, design = gestaltung. */
export const TASK_CLASSES = ["easy", "medium", "hard", "design"] as const;
export const TaskClass = z.enum(TASK_CLASSES);
export type TaskClass = (typeof TASK_CLASSES)[number];

/** safety = sicherheit, write-path = schreibpfad; contract bleibt contract, design = gestaltung. */
export const TASK_RISKS = ["safety", "write-path", "contract", "design"] as const;
export const TaskRisk = z.enum(TASK_RISKS);
export type TaskRisk = (typeof TASK_RISKS)[number];

/** Die Risiken, die den Boden mindestens auf S heben (Regel 1). */
export const FLOOR_RISKS: readonly TaskRisk[] = ["safety", "write-path"];

/** Herkunft der Klasse: note = Vermerk im Epic, coordinator = Koordinator, rule = Regelschätzung, router = Router-Modell. */
export const TASK_CLASS_ORIGINS = ["note", "coordinator", "rule", "router"] as const;
export const TaskClassOrigin = z.enum(TASK_CLASS_ORIGINS);
export type TaskClassOrigin = (typeof TASK_CLASS_ORIGINS)[number];

/** Höchstzahl der Eskalationen je Aufgabe (Regel 4): L → G → S, weiter gibt es nicht. */
export const MAX_ESCALATIONS = 2;

/**
 * Die Aufgabe, wie Swarm und ralph sie stellen. `escalations` zählt die bisherigen Eskalationen
 * dieser Aufgabe (roter Prüfbefehl, rotes Gate, Worker ohne Ergebnis) — der Aufrufer führt die
 * Zahl, die Funktion bleibt rein.
 */
export const RoutingTask = z
  .object({
    class: TaskClass,
    risks: z.array(TaskRisk).max(TASK_RISKS.length),
    /** Prüfbefehl oder null — ohne gilt mindestens Stufe G. */
    check: z.string().trim().min(1).max(200).nullable(),
    skills: z.array(z.string().trim().min(1).max(64)).max(16),
    classOrigin: TaskClassOrigin,
    escalations: z.number().int().min(0).max(MAX_ESCALATIONS),
  })
  .strict();
export type RoutingTask = z.infer<typeof RoutingTask>;
