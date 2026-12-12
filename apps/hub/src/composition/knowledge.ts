/**
 * EPIC-P106 T106.19 — Besitz der Wissensquellen-Instanz: eine `KnowledgeService` je Hub.
 *
 * Sie teilt sich Warteschlange und Operations-Protokoll mit der approvals-Fläche (Weg B1): der
 * Freigabe-Antrag und seine Ausführung müssen dieselbe Instanz sehen (ADR-0019, T74.6).
 * EPIC-P112 T112.43c: KnowledgeIo (node:crypto) über die Feature-Tür.
 */
import { createKnowledgeFeature, defaultKnowledgeIo, type KnowledgeFeature } from "../features/knowledge/index.ts";
import type { KnowledgePorts } from "../features/knowledge/index.ts";
import type { KnowledgeIo } from "../features/knowledge/application/ports.ts";

export function wireKnowledge(
  ports: Omit<KnowledgePorts, "io"> & { io?: KnowledgeIo },
): KnowledgeFeature {
  return createKnowledgeFeature({ ...ports, io: ports.io ?? defaultKnowledgeIo() });
}
