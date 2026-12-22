import { t } from "../../../shared/i18n/index.ts";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { useKnowledgePanel } from "../application/use-knowledge-panel.ts";
import { ago } from "../domain/ago.ts";
import { statusText } from "../domain/status-text.ts";
import { KnowledgeAdd, KnowledgeDocView, KnowledgeGraphView } from "./KnowledgeViews.tsx";
import { tKnowledge } from "../i18n.ts";

/**
 * EPIC-P74 T74.6 (ADR-0096 + Nachtrag): die Arbeitsfläche für angebundene
 * Wissens-Quellen im Notizen-Bereich — Quell-Auswahl, Suche mit sichtbaren
 * Fusion-Parametern (EPIC-134: nie hardcoded), Lesen, Graph, Schreiben nur als
 * Freigabe. Treffer und Dokumente sind fremder Text: nur angezeigt, nie als
 * Anweisung weitergegeben (PRD §8.5). Offline gilt die letzte Übersicht (K10).
 */

export function KnowledgePanel() {
  const { sources, activeId, overview, message, busy, cachedAt, online, query, setQuery, topK, setTopK, fusion, setFusion, minScore, setMinScore, hits, doc, graph, addText, setAddText, addRef, setAddRef, pending, reload, active, canGraph, canAdd, selectSource, search, open, neighbors, submitAdd, decide, offlineNote } = useKnowledgePanel();

  return (
    <div class="knowledge-panel" data-testid="knowledge-panel">
      <div class="knowledge-toolbar">
        <select
          class="knowledge-source"
          data-testid="knowledge-panel-source"
          aria-label={tKnowledge("knowledge.knowledge_source")}
          value={activeId ?? ""}
          onChange={(e) => {
            const id = (e.currentTarget as HTMLSelectElement).value;
            if (id) void selectSource(id);
          }}
        >
          <option value="" disabled>
            {tKnowledge("knowledge.choose_source")}
          </option>
          {(sources ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        {active && (
          <span class={`knowledge-status st-${active.status.state}`} data-testid="knowledge-panel-status">
            {statusText(active.status).text}
          </span>
        )}
        <Button aria-label={tKnowledge("knowledge.reload_sources")} onClick={() => void reload()} disabled={busy}>
          {tKnowledge("knowledge.reload")}
        </Button>
      </div>

      {offlineNote && (
        <div class="knowledge-offline" data-testid="knowledge-offline" role="status">
          {tKnowledge("knowledge.offline_saved")}{cachedAt ? ` vom ${ago(cachedAt)}` : ""}{tKnowledge("knowledge.connect_needed")}
        </div>
      )}
      {message && (
        <div class={message.ok ? "knowledge-msg ok" : "knowledge-msg err"} role="status" data-testid="knowledge-msg">
          {message.text}
        </div>
      )}

      {overview && active && (
        <p class="knowledge-overview" data-testid="knowledge-panel-overview">
          {active.label}: {overview.summary}
          {overview.protocol ? ` — ${overview.protocol}` : ""}
        </p>
      )}

      {active && (
        <form
          class="knowledge-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!offlineNote) void search();
          }}
        >
          <input class="knowledge-query" data-testid="knowledge-panel-query" type="search" placeholder={tKnowledge("knowledge.search_brain")} value={query} onInput={(e) => setQuery((e.currentTarget as HTMLInputElement).value)} />
          <label class="knowledge-field">
            {tKnowledge("knowledge.topK")}
            <input data-testid="knowledge-panel-topk" type="number" min={1} max={20} value={topK} onInput={(e) => setTopK((e.currentTarget as HTMLInputElement).value)} />
          </label>
          <label class="knowledge-field">
            {tKnowledge("knowledge.fusion")}
            <select data-testid="knowledge-panel-fusion" value={fusion} onChange={(e) => setFusion((e.currentTarget as HTMLSelectElement).value as "" | "sequential" | "rrf" /* i18n-ignore: Daten-Key */)}>
              <option value="">{t("common.standard")}</option>
              <option value="sequential">{tKnowledge("knowledge.sequential")}</option>
              <option value="rrf">{tKnowledge("knowledge.rrf")}</option>
            </select>
          </label>
          <label class="knowledge-field">
            {tKnowledge("knowledge.minScore")}
            <input data-testid="knowledge-panel-minscore" type="number" min={0} max={1} step={0.05} value={minScore} onInput={(e) => setMinScore((e.currentTarget as HTMLInputElement).value)} />
          </label>
          <Button type="submit" aria-busy={busy} disabled={busy || !query.trim()} data-testid="knowledge-panel-search">
            {t("knowledge.search")}
          </Button>
        </form>
      )}

      {hits && (
        <div class="knowledge-hits">
          {hits.truncated && <div class="knowledge-truncated">{tKnowledge("knowledge.result_capped")}</div>}
          {hits.items.length === 0 ? (
            <EmptyState text={tKnowledge("knowledge.no_match")} />
          ) : (
            <ul role="list">
              {hits.items.map((h) => (
                <li key={h.ref}>
                  <button type="button" class="knowledge-panel-hit" data-testid="knowledge-panel-hit" onClick={() => void open(h.ref)}>
                    <span class="knowledge-hit-title">{h.title}</span>
                    <span class="knowledge-hit-snippet">{h.snippet}</span>
                    {h.score !== undefined && <span class="knowledge-hit-score">{h.score.toFixed(2)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {doc && <KnowledgeDocView doc={doc} canGraph={canGraph} busy={busy} onNeighbors={(ref) => void neighbors(ref)} onOpen={(ref) => void open(ref)} />}

      {graph && <KnowledgeGraphView graph={graph} onOpen={(ref) => void open(ref)} />}

      {active && (
        <KnowledgeAdd
          label={active.label}
          canAdd={canAdd}
          offline={offlineNote}
          busy={busy}
          text={addText}
          onText={setAddText}
          target={addRef}
          onTarget={setAddRef}
          pending={pending}
          onSubmit={() => void submitAdd()}
          onDecide={(id, decision) => void decide(id, decision)}
        />
      )}

      {sources !== null && sources.length === 0 && (
        <EmptyState text={tKnowledge("knowledge.no_source_yet")} />
      )}
    </div>
  );
}
