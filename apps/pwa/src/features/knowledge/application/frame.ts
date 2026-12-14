/** P112 T112.88 — injizierte Ports für knowledge. */
import type { KnowledgeCache, KnowledgeClient, KnowledgeShell } from "./ports.ts";

export type KnowledgeFrame = { api: KnowledgeClient; cache: KnowledgeCache; shell: KnowledgeShell };

let wired: KnowledgeFrame | null = null;

export function wireKnowledge(frame: KnowledgeFrame): void {
  if (wired) throw new Error("knowledge already wired");
  wired = frame;
}

export function resetKnowledge(): void {
  wired = null;
}

export function knowledgeFrame(): KnowledgeFrame {
  if (!wired) throw new Error("knowledge not wired");
  return wired;
}
