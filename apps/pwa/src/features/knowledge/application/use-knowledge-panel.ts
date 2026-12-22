import { useEffect, useState } from "preact/hooks";
import type { KnowledgeHit, KnowledgeOverview, KnowledgeSourceView } from "@ancientvoid/contracts";
import { useKnowledgeFrame } from "./frame-context.ts";
import { useOnline } from "./use-online.ts";
import type { KnowledgeSnapshot } from "./ports.ts";
import type { KnowledgeDocument, KnowledgeNeighbors, PendingAdd } from "../domain/types.ts";

/**
 * EPIC-P74 T74.6: Zustand und Aktionen des Wissens-Panels — Quell-Auswahl, Suche, Lesen, Graph,
 * Schreiben als Freigabe. Offline gilt die zuletzt gespeicherte Übersicht (K10).
 */
export function useKnowledgePanel() {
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

  return { sources, activeId, overview, message, busy, cachedAt, online, query, setQuery, topK, setTopK, fusion, setFusion, minScore, setMinScore, hits, doc, graph, addText, setAddText, addRef, setAddRef, pending, reload, active, canGraph, canAdd, selectSource, search, open, neighbors, submitAdd, decide, offlineNote };
}
