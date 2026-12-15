import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { TranscriptRole, UnifiedSearchResponse } from "@ancientvoid/contracts";
import { DEFAULT_ROLES, ROLE_ORDER, groupHits, hiddenFacetRoles, toggleRole } from "../domain/hits.ts";
import type { ProjectDoc } from "../domain/docs.ts";
import type { SearchClient } from "./ports.ts";
import { tSearch } from "../i18n.ts";

/** Suchseite (Nachschärfe 2026-11-22): ein Feld für den ganzen Fundus — die
 * Sessiontexte des Hubs (Fragen, Antworten, Denk- und Werkzeugspuren) und die
 * Markdown-Doku des Projekts. Die Grenzen hier sind bewusst keine Konstanten
 * aus `@ancientvoid/contracts`: die Vertragsdatei zieht sonst zod in das
 * PWA-Bündel, weil sie Validierungen enthält. */
export const MIN_QUERY = 2;
const PAGE = 20;

export type Scope = "all" | "sessions" | "docs";
type Status = "idle" | "searching" | "ready" | "error";

export function useSearch(api: SearchClient, project: string) {
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<Scope>("all");
  const [roles, setRoles] = useState<readonly TranscriptRole[]>(DEFAULT_ROLES);
  const [sessionsHereOnly, setSessionsHereOnly] = useState(false);
  // Doku im aktuellen Projekt findet kein Tool, an dem man gerade nicht
  // arbeitet. Umschaltbar, weil beides berechtigte Fragen sind. Der Hub sagt
  // danach ehrlich, wie viele Projekte er tatsächlich angefasst hat.
  const [docsEverywhere, setDocsEverywhere] = useState(false);
  // Eine Sitzung, die auf einem anderen Rechner des Fleet lief, liegt in dessen
  // dataDir — hier ist sie nicht im Index. Einschaltbar, und was nicht antwortet
  // wird genannt.
  const [crossHub, setCrossHub] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const [res, setRes] = useState<UnifiedSearchResponse | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");
  const [docs, setDocs] = useState<ProjectDoc[] | null>(null);
  // Eine jüngere Suche muss eine ältere Antwort überholen können, ohne dass
  // die ältere später dazwischenfunkt (Tippen auf dem Handy ist schnell).
  const seqRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    // Die Dokumentübersicht braucht keinen Index — sie steht auch ohne Suche.
    api
      .searchDocs(project)
      .then((r) => alive && setDocs(r.docs))
      .catch(() => alive && setDocs([]));
    return () => {
      alive = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [project]);

  const request = useCallback(
    async (
      q: string,
      offset = 0,
      nextScope = scope,
      nextRoles = roles,
      hereOnly = sessionsHereOnly,
      allDocs = docsEverywhere,
      withHubs = crossHub,
    ) => {
      if (!q) return;
      const mine = ++seqRef.current;
      setStatus("searching");
      setErrorMsg("");
      try {
        const r = await api.searchAll({
          q,
          scope: nextScope,
          roles: [...nextRoles],
          limit: PAGE,
          offset,
          ...(allDocs ? { allProjects: true } : { project }),
          ...(withHubs ? { hubs: true } : {}),
          ...(hereOnly ? { sessionProject: project } : {}),
        });
        if (mine !== seqRef.current) return;
        setRes((prev) => (offset > 0 && prev ? { ...r, sessions: [...prev.sessions, ...r.sessions] } : r));
        setLoaded(offset + r.sessions.length);
        setStatus("ready");
      } catch (err) {
        if (mine !== seqRef.current) return;
        setStatus("error");
        setErrorMsg(err instanceof Error ? err.message : tSearch("search.doc_error"));
      }
    },
    [api, project, roles, scope, sessionsHereOnly, docsEverywhere, crossHub],
  );

  /** Tippen sucht: 350 ms Ruhe, dann läuft die Anfrage. Ein Ein-Wort-Rest
   * schickt nichts raus — die Trefferliste wäre Müll. */
  const type = (value: string) => {
    setQuery(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    const q = value.trim();
    if (q.length < MIN_QUERY) {
      seqRef.current += 1;
      setRes(null);
      setLoaded(0);
      setStatus("idle");
      return;
    }
    timerRef.current = setTimeout(() => void request(q), 350);
  };

  const changeScope = (next: Scope) => {
    setScope(next);
    const q = query.trim();
    if (q.length >= MIN_QUERY) void request(q, 0, next);
  };

  const changeRole = (role: TranscriptRole) => {
    const next = toggleRole(roles, role);
    setRoles(next);
    const q = query.trim();
    if (q.length >= MIN_QUERY) void request(q, 0, scope, next);
  };

  const changeHereOnly = (on: boolean) => {
    setSessionsHereOnly(on);
    const q = query.trim();
    if (q.length >= MIN_QUERY) void request(q, 0, scope, roles, on);
  };

  const changeDocsEverywhere = (on: boolean) => {
    setDocsEverywhere(on);
    const q = query.trim();
    if (q.length >= MIN_QUERY) void request(q, 0, scope, roles, sessionsHereOnly, on);
  };

  const changeCrossHub = (on: boolean) => {
    setCrossHub(on);
    const q = query.trim();
    if (q.length >= MIN_QUERY) void request(q, 0, scope, roles, sessionsHereOnly, docsEverywhere, on);
  };

  const hidden = res ? hiddenFacetRoles(res.facets, roles) : { roles: [], count: 0 };
  // „nichts gefunden“ dreimal untereinander ist Lärm, nicht Auskunft: wenn im
  // kombinierten Bereich beide Seiten leer sind, sagt die eine Zeile unten alles —
  // die Abschnitte behalten nur ihren Status (Index, Rollenhinweis, Fehler).
  const bothEmpty =
    !!res &&
    scope === "all" &&
    res.sessions.length === 0 &&
    res.docs.length === 0 &&
    res.docStatus !== "indexing" &&
    res.docStatus !== "unavailable" &&
    res.docStatus !== "error";
  const includeHidden = () => {
    const next = ROLE_ORDER.filter((r) => roles.includes(r) || hidden.roles.includes(r));
    setRoles(next);
    const q = query.trim();
    if (q.length >= MIN_QUERY) void request(q, 0, scope, next, sessionsHereOnly, docsEverywhere);
  };

  const groups = res ? groupHits(res.sessions) : [];
  const searching = status === "searching";
  const facetCount = (role: TranscriptRole) => res?.facets.find((f) => f.role === role)?.count ?? 0;
  const indexLine = res
    ? res.index.lines === 0
      ? tSearch("search.index_empty")
      : `${tSearch("search.index_line", { lines: res.index.lines, sessions: res.index.sessions })}${
          res.index.engine === "scan" ? ` · ${tSearch("search.engine_scan")}` : ""
        }`
    : "";

  return {
    query, scope, roles, sessionsHereOnly, docsEverywhere, crossHub, status, res, loaded, errorMsg, docs, hidden, bothEmpty, groups, searching, indexLine,
    facetCount, request, type, changeScope, changeRole, changeHereOnly, changeDocsEverywhere, changeCrossHub, includeHidden,
    submit: () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      const q = query.trim();
      if (q.length >= MIN_QUERY) void request(q);
    },
  };
}
