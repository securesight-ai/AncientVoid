/**
 * EPIC-P106 T106.19 — Besitz der Wissensquellen-Instanz: eine `KnowledgeService` je Hub.
 *
 * Sie teilt sich Warteschlange und Operations-Protokoll mit der approvals-Fläche (Weg B1): der
 * Freigabe-Antrag und seine Ausführung müssen dieselbe Instanz sehen (ADR-0019, T74.6).
 */
import { createKnowledgeFeature, type KnowledgeFeature } from "../features/knowledge/index.ts";
import type { KnowledgePorts } from "../features/knowledge/index.ts";

export function wireKnowledge(ports: KnowledgePorts): KnowledgeFeature {
  return createKnowledgeFeature(ports);
}
