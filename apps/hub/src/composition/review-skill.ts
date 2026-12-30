/**
 * ADR-0190: wo die Review-Anleitung auf diesem Rechner liegt. Sie kommt mit dem Hub, deshalb braucht kein Projekt und kein
 * Harness eine Kopie: Der Hub nennt jeder Session diesen Pfad.
 */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** undefined = die Datei fehlt in dieser Installation; dann gibt es kein Angebot statt eines Verweises ins Leere. */
export function reviewSkillPath(): string | undefined {
  return hubSkillPath("abschluss-review");
}

/** ADR-0192: dasselbe für die Planvorgabe; die beiden Prüfungen liegen neben `plan-vor-code` im Repo des Hubs. */
export function planGuidePath(): string | undefined {
  return hubSkillPath("plan-vor-code");
}

function hubSkillPath(name: string): string | undefined {
  const path = fileURLToPath(new URL(`../../../../.claude/skills/${name}/SKILL.md`, import.meta.url));
  return existsSync(path) ? path : undefined;
}
