/**
 * EPIC-P112 T112.43c — hier und nur hier spricht knowledge mit node:crypto.
 */
import { randomUUID } from "node:crypto";
import type { KnowledgeIo } from "../application/ports.ts";

export function createNodeKnowledgeIo(): KnowledgeIo {
  return { randomUUID };
}
