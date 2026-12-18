import type {
  KnowledgeOverview,
  KnowledgeReadResult,
  KnowledgeSearchResult,
  KnowledgeSourceView,
} from "@ancientvoid/contracts";
import type { Http } from "../../../shared/session/http.ts";
import type { KnowledgeClient } from "../application/ports.ts";

/**
 * Gleicher KEY wie shared/first-run — eine hier entschiedene Freigabe zählt fürs
 * Erststart-Signal (EPIC-P57 T57.9). Kopie aus shared/first-run.ts (EPIC-P112 T112.88).
 */
function noteApprovalDecided<T>(result: T): T {
  try {
    if (localStorage.getItem("ancientvoid.firstRun") === "armed") localStorage.setItem("ancientvoid.firstRun", "signal");
  } catch {
    /* Speicher voll: kein Signal */
  }
  return result;
}

/** Feature-eigene Wissens-HTTP (aus shared/api.ts herausgelöst, T112.88; EPIC-P74, ADR-0096). */
export function createKnowledgeHttpClient({ api }: Http): KnowledgeClient {
  return {
    /** EPIC-P74 (ADR-0096): Wissensquellen — Fehler kommen als 502, der Status steht danach in der Liste. */
    knowledgeSources: () => api<{ sources: KnowledgeSourceView[] }>("/api/knowledge/sources"),
    addKnowledgeSource: (body) =>
        api<{ source: KnowledgeSourceView }>("/api/knowledge/sources", { method: "POST", body: JSON.stringify(body) }),
    updateKnowledgeSource: (id, body) =>
        api<{ source: KnowledgeSourceView }>(`/api/knowledge/sources/${id}`, { method: "PUT", body: JSON.stringify(body) }),
    removeKnowledgeSource: (id) => api<{ ok: boolean }>(`/api/knowledge/sources/${id}`, { method: "DELETE", body: "{}" }),
    probeKnowledgeSource: (id) =>
        api<{ source: KnowledgeSourceView; overview: KnowledgeOverview }>(`/api/knowledge/sources/${id}/probe`, { method: "POST", body: "{}" }),
    /** T74.6: Suchen mit sichtbaren Retrieval-Parametern (EPIC-134 — nie hardcoded). */
    searchKnowledge: (id, query) =>
        api<{ source: KnowledgeSourceView; result: KnowledgeSearchResult }>(`/api/knowledge/sources/${id}/search`, { method: "POST", body: JSON.stringify(query) }),
    readKnowledge: (id, ref) =>
        api<{ source: KnowledgeSourceView; document: KnowledgeReadResult & { truncated: boolean } }>(`/api/knowledge/sources/${id}/read`, { method: "POST", body: JSON.stringify({ ref }) }),
    graphKnowledge: (id, seed) =>
        api<{ source: KnowledgeSourceView; graph: { nodes: { ref: string; title?: string }[]; edges: { from: string; to: string; kind?: string }[]; truncated: boolean } }>(
          `/api/knowledge/sources/${id}/graph`,
          { method: "POST", body: JSON.stringify({ seed }) },
        ),
    /** T74.6: Schreiben geht nur als Freigabe — 202 mit approvalId, entschieden wird in der Queue. */
    addKnowledge: (id, body) =>
        api<{ ok: boolean; detail: string; approvalId: string; summary: string }>(`/api/knowledge/sources/${id}/add`, { method: "POST", body: JSON.stringify(body) }),
    pendingApprovals: () => api<{ id: string; action: string; summary: string; timeoutAt: string }[]>("/api/approvals?status=pending"),
    decideApproval: (id, decision) => api<unknown>(`/api/approvals/${id}/decide`, { method: "POST", body: JSON.stringify({ decision }) }).then(noteApprovalDecided),
  };
}
