import { useEffect, useState } from "preact/hooks";
import type { KnowledgeHit, KnowledgeOverview, KnowledgeSourceView } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { Button, EmptyState } from "../../../shared/ui/index.ts";
import { useKnowledgeFrame } from "../application/frame-context.ts";
import { useOnline } from "../application/use-online.ts";
import type { KnowledgeSnapshot } from "../application/ports.ts";
import { ago } from "../domain/ago.ts";
import { statusText } from "../domain/status-text.ts";
import { KnowledgeAdd, KnowledgeDocView, KnowledgeGraphView, type KnowledgeDocument, type KnowledgeNeighbors, type PendingAdd } from "./KnowledgeViews.tsx";
import { tKnowledge } from "../i18n.ts";

/**
 * EPIC-P74 T74.6 (ADR-0096 + Nachtrag): die Arbeitsfläche für angebundene
 * Wissens-Quellen im Notizen-Bereich — Quell-Auswahl, Suche mit sichtbaren
 * Fusion-Parametern (EPIC-134: nie hardcoded), Lesen, Graph, Schreiben nur als
 * Freigabe. Treffer und Dokumente sind fremder Text: nur angezeigt, nie als
 * Anweisung weitergegeben (PRD §8.5). Offline gilt die letzte Übersicht (K10).
 */

export function KnowledgePanel() {
  const knowledgeFrame = useKnowledgeFrame();
  const [sources, setSources] = useState<KnowledgeSourceView[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overview, setOverview] = useState<KnowledgeOverview | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const online = useOnline();

  const [query, setQuery] = useState("");
  const [topK, setTopK] = useState("8");
  const [fusion, setFusion] = useState<"" | "sequential" | "rrf">("") /* i18n-ignore: Daten-Key */;
  const [minScore, setMinScore] = useState("");
  const [hits, setHits] = useState<{ items: KnowledgeHit[]; truncated: boolean } | null>(null);
  const [doc, setDoc] = useState<KnowledgeDocument | null>(null);
  const [graph, setGraph] = useState<KnowledgeNeighbors | null>(null);

  const [addText, setAddText] = useState("");
  const [addRef, setAddRef] = useState("");
  const [pending, setPending] = useState<PendingAdd[]>([]);

  /** K10: gespeicherten Stand sofort zeigen, dann frisch versuchen. */
  const snapshot = knowledgeFrame.cache.read();
  useEffect(() => {
    if (snapshot) {
      setSources(snapshot.sources);
      setCachedAt(snapshot.at);
      if (snapshot.overview) setOverview(snapshot.overview);
      if (snapshot.hits) setHits(snapshot.hits);
    }
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const persist = (next: Partial<KnowledgeSnapshot>) => {
    const merged: KnowledgeSnapshot = {
      at: new Date().toISOString(),
      sources: next.sources ?? sources ?? [],
      ...(next.overview !== undefined ? { overview: next.overview } : overview ? { overview } : {}),
      ...(next.query !== undefined || next.hits !== undefined ? { query: next.query, hits: next.hits } : {}),
    };
    knowledgeFrame.cache.write(merged);
    setCachedAt(merged.at);
  };

  const reload = () => {
    knowledgeFrame
      .api.knowledgeSources()
      .then((r) => {
        setSources(r.sources);
        setCachedAt(new Date().toISOString());
        knowledgeFrame.cache.write({ at: new Date().toISOString(), sources: r.sources });
        void reloadPending();
      })
      .catch(() => {
        setCachedAt((at) => at ?? null);
      });
  };

  const reloadPending = () => {
    knowledgeFrame
      .api.pendingApprovals()
      .then((list) => setPending(list.filter((a) => a.action === "knowledge.add").map((a) => ({ id: a.id, summary: a.summary, timeoutAt: a.timeoutAt }))))
      .catch(() => undefined);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Aktion scheiterte." });
      reload();
    } finally {
      setBusy(false);
    }
  };

  const active = (sources ?? []).find((s) => s.id === activeId) ?? null;
  const canGraph = overview?.tools.includes(active?.tools.graph ?? "kb_graph") ?? false;
  const canAdd = overview?.tools.includes(active?.tools.add ?? "kb_add") ?? false;

  const selectSource = (id: string) =>
    run(async () => {
      setActiveId(id);
      setOverview(null);
      setHits(null);
      setDoc(null);
      setGraph(null);
      const res = await knowledgeFrame.api.probeKnowledgeSource(id);
      setOverview(res.overview);
      setSources((prev) => (prev ? prev.map((s) => (s.id === id ? res.source : s)) : prev));
      persist({ overview: res.overview });
    });

  const search = () =>
    run(async () => {
      if (!activeId) return;
      const parsedTopK = Number.parseInt(topK, 10);
      const parsedMin = Number.parseFloat(minScore);
      const res = await knowledgeFrame.api.searchKnowledge(activeId, {
        q: query,
        ...(Number.isFinite(parsedTopK) ? { topK: parsedTopK } : {}),
        ...(fusion ? { fusion } : {}),
        ...(Number.isFinite(parsedMin) ? { minScore: parsedMin } : {}),
      });
      setHits({ items: res.result.hits, truncated: res.result.truncated });
      setDoc(null);
      setGraph(null);
      setSources((prev) => (prev ? prev.map((s) => (s.id === activeId ? res.source : s)) : prev));
      persist({ hits: { items: res.result.hits, truncated: res.result.truncated } });
    });

  const open = (ref: string) =>
    run(async () => {
      if (!activeId) return;
      const res = await knowledgeFrame.api.readKnowledge(activeId, ref);
      setDoc({ ...res.document });
      setGraph(null);
      setSources((prev) => (prev ? prev.map((s) => (s.id === activeId ? res.source : s)) : prev));
    });

  const neighbors = (ref: string) =>
    run(async () => {
      if (!activeId) return;
      const res = await knowledgeFrame.api.graphKnowledge(activeId, ref);
      setGraph({ nodes: res.graph.nodes, edges: res.graph.edges, truncated: res.graph.truncated });
      setSources((prev) => (prev ? prev.map((s) => (s.id === activeId ? res.source : s)) : prev));
    });

  const submitAdd = () =>
    run(async () => {
      if (!activeId || !addText.trim()) return;
      const res = await knowledgeFrame.api.addKnowledge(activeId, { text: addText.trim(), ...(addRef.trim() ? { ref: addRef.trim() } : {}) });
      setAddText("");
      setAddRef("");
      setMessage({ ok: true, text: `Zur Freigabe vorgemerkt — ${res.detail}` });
      reloadPending();
    });

  const decide = (id: string, decision: "approve" | "reject") =>
    run(async () => {
      await knowledgeFrame.api.decideApproval(id, decision);
      reloadPending();
      setMessage({ ok: decision === "approve", text: decision === "approve" ? "Freigegeben und geschrieben." : "Abgelehnt." });
    });

  const offlineNote = !online || (sources === null && cachedAt !== null);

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
