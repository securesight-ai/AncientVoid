import { createHash } from "node:crypto";

/**
 * EPIC-P114 T114.8: Kennung eines Skill-Vorschlags. Sie hängt nur an Projekt und normalisierter
 * Folge, nicht am Geheimnis im ursprünglichen Befehl — die Ablehnung speichert deshalb nichts,
 * was aus einem Befehl stammt.
 */
export function suggestionId(project: string, gram: string): string {
  return createHash("sha256").update(`${project}\n${gram}`).digest("hex");
}
