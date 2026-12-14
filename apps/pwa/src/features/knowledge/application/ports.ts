/** Port-Typen für knowledge (T112.88) — kein shared/api-Import. */
import type {
  KnowledgeHit,
  KnowledgeOverview,
  KnowledgeReadResult,
  KnowledgeSearchResult,
  KnowledgeSourceInputRaw,
  KnowledgeSourceView,
} from "@ancientvoid/contracts";

export interface KnowledgeSnapshot {
  at: string;
  sources: KnowledgeSourceView[];
  overview?: KnowledgeOverview;
  query?: { q: string; topK?: number; fusion?: "sequential" | "rrf"; minScore?: number };
  hits?: { items: KnowledgeHit[]; truncated: boolean };
}

interface KnowledgeGraph {
  nodes: { ref: string; title?: string }[];
  edges: { from: string; to: string; kind?: string }[];
  truncated: boolean;
}

/** Offene Freigabe, soweit das Wissens-Panel sie zeigt. */
interface KnowledgeApproval {
  id: string;
  action: string;
  summary: string;
  timeoutAt: string;
}

export interface KnowledgeClient {
  knowledgeSources(): Promise<{ sources: KnowledgeSourceView[] }>;
  addKnowledgeSource(body: KnowledgeSourceInputRaw): Promise<unknown>;
  updateKnowledgeSource(id: string, body: KnowledgeSourceInputRaw): Promise<unknown>;
  removeKnowledgeSource(id: string): Promise<unknown>;
  probeKnowledgeSource(id: string): Promise<{ source: KnowledgeSourceView; overview: KnowledgeOverview }>;
  searchKnowledge(
    id: string,
    query: { q: string; topK?: number; fusion?: "sequential" | "rrf"; minScore?: number },
  ): Promise<{ source: KnowledgeSourceView; result: KnowledgeSearchResult }>;
  readKnowledge(id: string, ref: string): Promise<{ source: KnowledgeSourceView; document: KnowledgeReadResult & { truncated: boolean } }>;
  graphKnowledge(id: string, seed: string): Promise<{ source: KnowledgeSourceView; graph: KnowledgeGraph }>;
  addKnowledge(id: string, body: { text: string; ref?: string }): Promise<{ detail: string }>;
  pendingApprovals(): Promise<KnowledgeApproval[]>;
  decideApproval(id: string, decision: "approve" | "reject"): Promise<unknown>;
}

/** K10: Offline-Kopie (Gerätespeicher in infrastructure/). */
export interface KnowledgeCache {
  read(): KnowledgeSnapshot | null;
  write(snapshot: KnowledgeSnapshot): void;
}

export interface KnowledgeShell {
  vaultKnowledgeHash(): string;
}
