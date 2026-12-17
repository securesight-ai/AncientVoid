/**
 * EPIC-P106 T106.19 / EPIC-P112 T112.43c: öffentliche Tür der Wissensquellen-Fläche —
 * nur für Hub-Komposition und Routen.
 */
import { KnowledgeService } from "./application/knowledge.service.ts";
import type { KnowledgeApprovals, KnowledgeIo, KnowledgeOperations, KnowledgeSettings } from "./application/ports.ts";
import { createNodeKnowledgeIo } from "./infrastructure/node-io.ts";

export type { KnowledgeIo } from "./application/ports.ts";

export interface KnowledgeFeature {
  api: KnowledgeService;
}

export function defaultKnowledgeIo(): KnowledgeIo {
  return createNodeKnowledgeIo();
}

/** Genau ein Pflicht-Parameter (D4): alles, was das Feature braucht, kommt aus diesem einen Objekt. */
export interface KnowledgePorts {
  settings: KnowledgeSettings;
  approvals: KnowledgeApprovals;
  operations: KnowledgeOperations;
  /** Crypto-I/O — infrastructure liefert `createNodeKnowledgeIo()`. */
  io: KnowledgeIo;
}

export function createKnowledgeFeature(ports: KnowledgePorts): KnowledgeFeature {
  const api = new KnowledgeService(ports.settings, {
    approvals: ports.approvals,
    operations: ports.operations,
    io: ports.io,
  });
  return { api };
}
