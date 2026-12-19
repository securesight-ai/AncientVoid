import { Button } from "../../../shared/ui/index.ts";
import { useSearchFrame } from "../application/frame-context.ts";
import { hitsLabel, roleLabel } from "../application/labels.ts";
import type { useSearch } from "../application/use-search.ts";
import { hubStatusLine } from "../domain/hits.ts";
import { projectName } from "../domain/project-name.ts";
import { SessionHits, Snippet } from "./SessionHits.tsx";
import { tSearch, tSearchDynamic } from "../i18n.ts";

export interface DocTarget {
  path: string;
  snippet?: string;
  project?: string;
}

interface Props {
  search: ReturnType<typeof useSearch>;
  sessionId: string;
  onJumpToSeq?: (seq: number) => void;
  onView: (target: DocTarget) => void;
}

export function SearchResults({ search, sessionId, onJumpToSeq, onView }: Props) {
  const searchFrame = useSearchFrame();
  const { query, scope, crossHub, status, res, loaded, errorMsg, hidden, bothEmpty, groups, indexLine, request, type, includeHidden } = search;
  return (
    <>
      {res && res.hubs && res.hubs.length > 0 && (
        <div class="search-hubs dim">
          {res.hubs.map((hub) => {
            const line = hubStatusLine(hub);
            return (
              <span key={hub.hostId} class={`search-hub search-hub--${hub.state}`}>
                {tSearchDynamic(line.key, line.params)}
              </span>
            );
          })}
        </div>
      )}
      {res && crossHub && (res.peers ?? 0) === 0 && <div class="dim search-status">{tSearch("search.hubs_none")}</div>}

      {status === "error" && <div class="reply-error">{errorMsg}</div>}
      {res && <div class="search-index dim mono">{indexLine}</div>}
      {res && res.mode === "teil" && <div class="dim search-note">{tSearch("search.mode_part")}</div>}
      {res && res.mode === "or" && <div class="dim search-note">{tSearch("search.mode_or")}</div>}
      {res && res.mode === "typo" && (
        <div class="dim search-note">{tSearch("search.mode_typo", { terms: (res.corrected ?? []).join(", ") })}</div>
      )}
      {/* Der Fall, der am meisten wehtut: der getippte Begriff trifft bloß die
          eigene Frage, das echte Wort hätte zwanzig Fundstellen. Vorschlagen und
          mit einem Tippen nachsuchen — nicht das Ergebnis unterschlagen. */}
      {res?.suggest?.length ? (
        <div class="search-suggest">
          {res.suggest.map((s) => (
            <button key={s.term} type="button" class="search-suggest-chip" onClick={() => type(s.term)}>
              {tSearch("search.suggest", { term: s.term, hits: hitsLabel(s.count) })}
            </button>
          ))}
        </div>
      ) : null}
      {/* Auf dem Handy verschwindet die Doku hinter hunderten Sitzungs-Karten.
          Die drei Fundorte oben sind die Antwort auf „wo wohnt dieser Name?". */}
      {res && scope !== "sessions" && res.docs.length > 0 && (
        <div class="search-where">
          <span class="dim">{tSearch("search.where_docs")}</span>
          {res.docs.slice(0, 3).map((doc, i) => (
            <button
              key={`where-${doc.file}:${i}`}
              class="search-where-chip"
              onClick={() => onView({ path: doc.file, snippet: doc.snippet, ...(doc.project ? { project: doc.project } : {}) })}
            >
              <span class="mono">{`${doc.hub ? `${doc.hub}/` : ""}${doc.project ? `${projectName(doc.project)}/` : ""}${doc.file}`}</span>
            </button>
          ))}
        </div>
      )}

      {res && scope !== "docs" && (
        <section class="search-block">
          <div class="search-block-head">
            <span>{tSearch("search.head_sessions")}</span>
            <span class="dim">{hitsLabel(res.sessionTotal)}</span>
          </div>
          {res.sessionStatus === "unavailable" && <div class="dim search-status">{tSearch("search.sessions_unavailable")}</div>}
          {groups.length === 0 && res.sessionStatus !== "unavailable" && !bothEmpty && <div class="ui-empty">{tSearch("search.no_hits")}</div>}
          {groups.length === 0 && hidden.count > 0 && (
            <div class="search-hint">
              <span>{tSearch("search.hidden_roles", { count: hidden.count, roles: hidden.roles.map(roleLabel).join(", ") })}</span>
              <button class="ui-chip" onClick={includeHidden}>
                {tSearch("search.hidden_include")}
              </button>
            </div>
          )}
          {groups.length > 0 && (
            <SessionHits
              groups={groups}
              currentSessionId={sessionId}
              onJumpToSeq={onJumpToSeq}
              onOpenSession={(id, hubUrl) =>
                hubUrl ? window.open(`${hubUrl}/#/sessions/${id}`, "_blank", "noopener") : (window.location.hash = searchFrame.shell.sessionHash(id))
              }
            />
          )}
          {res.sessionTotal > loaded && (
            <Button class="search-more" onClick={() => void request(query.trim(), loaded)}>
              {tSearch("search.load_more")}
            </Button>
          )}
        </section>
      )}

      {res && scope !== "sessions" && (
        <section class="search-block">
          <div class="search-block-head">
            <span>{tSearch("search.head_docs")}</span>
            <span class="dim">{hitsLabel(res.docs.length)}</span>
          </div>
          {res.docStatus === "indexing" && <div class="dim search-status">{tSearch("search.doc_indexing")}</div>}
          {res.docStatus === "unavailable" && <div class="dim search-status">{tSearch("search.doc_no_project")}</div>}
          {res.docStatus === "error" && <div class="dim search-status">{tSearch("search.doc_error")}</div>}
          {res.docProjects && (
            <div class="dim search-status">
              {tSearch("search.docs_projects", { count: res.docProjects.length })}
              {res.docTruncated ? ` · ${tSearch("search.docs_more")}` : ""}
            </div>
          )}
          {res.docEngine === "local" && res.docs.length > 0 && (
            <div class="dim search-status">
              {tSearch("search.fulltext_unavailable")} <span class="mono">{tSearch("search.qmd")}</span> {tSearch("search.not_installed")}
            </div>
          )}
          {res.docs.length === 0 && !bothEmpty && res.docStatus !== "indexing" && res.docStatus !== "unavailable" && res.docStatus !== "error" && (
            <div class="ui-empty">{tSearch("search.no_hits")}</div>
          )}
          {res.docs.map((doc, i) => (
            <button
              key={`${doc.file}:${i}`}
              class="search-result-card"
              onClick={() => onView({ path: doc.file, snippet: doc.snippet, ...(doc.project ? { project: doc.project } : {}) })}
            >
              <div class="search-result-head">
                <span class="mono search-result-file">{doc.file}</span>
                <span class="dim">
                  {doc.project ? `${projectName(doc.project)} · ` : ""}
                  {tSearch("search.line")} {doc.line}
                </span>
              </div>
              <div class="search-result-title">{doc.title}</div>
              <Snippet snippet={doc.snippet} />
            </button>
          ))}
        </section>
      )}

      {res && scope !== "docs" && scope !== "sessions" && res.sessions.length === 0 && res.docs.length === 0 && status === "ready" && (
        <div class="ui-empty">{tSearch("search.no_hits_any")}</div>
      )}
    </>
  );
}
