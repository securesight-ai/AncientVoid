/** Was das Wissens-Panel von einer Quelle zeigt (Dokument, Nachbarn, offene Freigabe). */
export interface KnowledgeDocument {
  ref: string;
  title?: string;
  content: string;
  outlinks?: string[];
  backlinks?: string[];
  truncated: boolean;
}

export interface KnowledgeNeighbors {
  nodes: { ref: string; title?: string }[];
  edges: { from: string; to: string }[];
  truncated: boolean;
}

export interface PendingAdd {
  id: string;
  summary: string;
  timeoutAt: string;
}
