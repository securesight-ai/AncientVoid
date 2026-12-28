import type { RoutingRecord } from "./record.ts";
import { MAX_ESCALATIONS, type RoutingTier, type TaskClass } from "./task.ts";

/**
 * EPIC-P102 T102.5 (§3.6, AC-P102-5): Skill-Karte im Prompt, Skill-Treue und S-Stichprobe.
 * Reine Regeln; Karten lesen und Prüfbefehle ausführen ist Sache der Aufrufer.
 */

/** Die Karte je Klasse; `hard` und `design` haben Boden S und brauchen keine. */
const SKILL_CARDS: Readonly<Partial<Record<TaskClass, string>>> = {
  easy: ".agents/skills/_routing/einfach.md",
  medium: ".agents/skills/_routing/mittel.md",
};

/** Die Karte, die ein Prompt auf dieser Stufe tragen muss; null = keine Pflicht (S). */
export function skillCardPath(taskClass: TaskClass, tier: RoutingTier): string | null {
  return tier === "S" ? null : (SKILL_CARDS[taskClass] ?? null);
}

export interface SkillPrompt {
  prompt: string;
  taskClass: TaskClass;
  tier: RoutingTier;
  /** Inhalt der Datei aus `skillCardPath`. */
  card: string | null;
  check: string | null;
  /** Dateirahmen: Dateien oder Ordner, relativ zum Projekt. */
  allowedPaths: readonly string[];
}

/** Stellt L und G die Karte samt Rahmen und Prüfbefehl voran. Ohne Karte gibt es keinen Prompt. */
export function withSkillCard(input: SkillPrompt): string {
  if (skillCardPath(input.taskClass, input.tier) === null) return input.prompt;
  if (!input.card?.trim()) throw new Error(`Skill-Karte fehlt für Klasse ${input.taskClass} auf Stufe ${input.tier}`);
  const frame = input.allowedPaths.length ? input.allowedPaths.map((path) => `- ${path}`).join("\n") : "- keine (nur lesen)";
  const check = input.check ?? "keiner vorgegeben";
  return `${input.card.trim()}\n\nErlaubte Pfade:\n${frame}\n\nPrüfbefehl: ${check}\n\n## Aufgabe\n\n${input.prompt}`;
}

export type SkillViolation = "check_not_run" | "outside_frame";

export interface SkillRun {
  /** Verlangter Prüfbefehl; null = die Aufgabe hat keinen. */
  check: string | null;
  /** Was wirklich lief, vom Harness beobachtet — nicht die Aussage des Modells. */
  ran: { command: string; exitCode: number } | null;
  changedFiles: readonly string[];
  allowedPaths: readonly string[];
}

export interface SkillVerdict {
  check: "passed" | "failed";
  violations: SkillViolation[];
}

function inFrame(file: string, allowed: readonly string[]): boolean {
  if (file.split("/").includes("..")) return false;
  return allowed.some((path) => {
    const root = path.replace(/\/+$/, "");
    return file === root || file.startsWith(`${root}/`);
  });
}

/** Ein Verstoß zählt wie eine rote Prüfung. */
export function judgeSkillRun(run: SkillRun): SkillVerdict {
  const violations: SkillViolation[] = [];
  if (run.check !== null && run.ran?.command !== run.check) violations.push("check_not_run");
  if (run.changedFiles.some((file) => !inFrame(file, run.allowedPaths))) violations.push("outside_frame");
  const red = violations.length > 0 || (run.ran !== null && run.ran.exitCode !== 0);
  return { check: red ? "failed" : "passed", violations };
}

/** Eskalationszahl für den nächsten Versuch (ADR-0159 Regel 4). */
export function escalationsAfter(escalations: number, check: "passed" | "failed" | "no_result"): number {
  return check === "passed" ? escalations : Math.min(escalations + 1, MAX_ESCALATIONS);
}

/** Jedes wievielte L-Ergebnis S prüft. */
export const LOCAL_SAMPLE_EVERY = 10;

const TEST_FILE = /(^|\/)(test|tests|e2e)\/|\.(test|spec)\.[cm]?[jt]sx?$/;

export type SampleReason = "test_change" | "every_tenth";

/**
 * Ob S dieses Ergebnis prüft. `records` ist das Journal vor der Rückmeldung dieses Ergebnisses:
 * gezählt wird daraus, damit die Stichprobe einen Neustart übersteht (K7).
 */
export function sampleForReview(records: readonly RoutingRecord[], tier: RoutingTier, changedFiles: readonly string[]): SampleReason | null {
  if (tier !== "L") return null;
  if (changedFiles.some((file) => TEST_FILE.test(file))) return "test_change";
  const earlier = records.filter(({ entry, feedback }) => feedback !== null && entry.decision.outcome === "routed" && entry.decision.tier === "L").length;
  return (earlier + 1) % LOCAL_SAMPLE_EVERY === 0 ? "every_tenth" : null;
}
