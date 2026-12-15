import { t } from "../../../shared/i18n/index.ts";
import { Button } from "../../../shared/ui/index.ts";
import { tKnowledge } from "../i18n.ts";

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

export function KnowledgeDocView({ doc, canGraph, busy, onNeighbors, onOpen }: { doc: KnowledgeDocument; canGraph: boolean; busy: boolean; onNeighbors: (ref: string) => void; onOpen: (ref: string) => void }) {
  return (
    <article class="knowledge-doc" data-testid="knowledge-panel-doc">
      <header>
        <h3>{doc.title ?? doc.ref}</h3>
        <code>{doc.ref}</code>
        {canGraph && (
          <Button aria-label={tKnowledge("knowledge.show_neighbors")} onClick={() => onNeighbors(doc.ref)} disabled={busy}>
            {tKnowledge("knowledge.neighbors")}
          </Button>
        )}
      </header>
      {doc.truncated && <div class="knowledge-truncated">{tKnowledge("knowledge.doc_capped")}</div>}
      <pre>{doc.content}</pre>
      {(doc.outlinks?.length ?? 0) + (doc.backlinks?.length ?? 0) > 0 && (
        <div class="knowledge-links">
          {doc.outlinks?.map((r) => (
            <button type="button" key={`o${r}`} onClick={() => onOpen(r)} title={`Verlinkt: ${r}`}>
              → {r}
            </button>
          ))}
          {doc.backlinks?.map((r) => (
            <button type="button" key={`b${r}`} onClick={() => onOpen(r)} title={`Backlink: ${r}`}>
              ← {r}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

export function KnowledgeGraphView({ graph, onOpen }: { graph: KnowledgeNeighbors; onOpen: (ref: string) => void }) {
  return (
    <section class="knowledge-graph" data-testid="knowledge-panel-graph">
      <h3>{tKnowledge("knowledge.neighbors_of")} {graph.nodes[0]?.ref}</h3>
      {graph.truncated && <div class="knowledge-truncated">{tKnowledge("knowledge.graph_capped")}</div>}
      <ul class="knowledge-graph-nodes" role="list">
        {graph.nodes.map((n) => (
          <li key={n.ref}>
            <button type="button" class="knowledge-graph-node" onClick={() => onOpen(n.ref)}>
              {n.title ?? n.ref}
            </button>
          </li>
        ))}
      </ul>
      <p class="knowledge-graph-edges dim">{graph.edges.length} {tKnowledge("knowledge.edges")}</p>
    </section>
  );
}

interface AddProps {
  label: string;
  canAdd: boolean;
  offline: boolean;
  busy: boolean;
  text: string;
  onText: (value: string) => void;
  target: string;
  onTarget: (value: string) => void;
  pending: PendingAdd[];
  onSubmit: () => void;
  onDecide: (id: string, decision: "approve" | "reject") => void;
}

export function KnowledgeAdd({ label, canAdd, offline, busy, text, onText, target, onTarget, pending, onSubmit, onDecide }: AddProps) {
  return (
    <section class="knowledge-add">
      <h3>{tKnowledge("knowledge.note_to")}{label}{tKnowledge("knowledge.quote_approval")}</h3>
      {canAdd ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!offline) onSubmit();
          }}
        >
          <textarea
            data-testid="knowledge-add-text"
            rows={3}
            placeholder={tKnowledge("knowledge.note_text")}
            value={text}
            onInput={(e) => onText((e.currentTarget as HTMLTextAreaElement).value)}
            disabled={offline}
          />
          <input data-testid="knowledge-add-ref" type="text" placeholder={tKnowledge("knowledge.own_ref")} value={target} onInput={(e) => onTarget((e.currentTarget as HTMLInputElement).value)} disabled={offline} />
          <Button type="submit" disabled={busy || offline || !text.trim()} data-testid="knowledge-add-submit">
            {tKnowledge("knowledge.queue_approval")}
          </Button>
        </form>
      ) : (
        <p class="dim">{tKnowledge("knowledge.no_write_tool")}</p>
      )}
      {pending.length > 0 && (
        <ul class="knowledge-pending" role="list" data-testid="knowledge-pending">
          {pending.map((p) => (
            <li key={p.id}>
              <span>{p.summary}</span>
              <span class="knowledge-pending-actions">
                <Button onClick={() => onDecide(p.id, "approve")} disabled={busy} data-testid="knowledge-pending-approve">
                  {t("approvals.approve")}
                </Button>
                <Button variant="danger" onClick={() => onDecide(p.id, "reject")} disabled={busy} data-testid="knowledge-pending-reject">
                  {t("approvals.decline")}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
