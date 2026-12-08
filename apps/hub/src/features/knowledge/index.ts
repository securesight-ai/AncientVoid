/**
 * EPIC-P106 T106.19: öffentliche Tür der Wissensquellen-Fläche — nur für Hub-Komposition und Routen.
 */
import { KnowledgeService } from "./application/knowledge.service.ts";
import type { KnowledgeApprovals, KnowledgeOperations, KnowledgeSettings } from "./application/ports.ts";

export interface KnowledgeFeature {
  api: KnowledgeService;
}

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface KnowledgePorts {
  settings: KnowledgeSettings;
  approvals: KnowledgeApprovals;
  operations: KnowledgeOperations;
}
export function createKnowledgeFeature(ports: KnowledgePorts): KnowledgeFeature {
  const api = new KnowledgeService(ports.settings, { approvals: ports.approvals, operations: ports.operations });
  return { api };
}
