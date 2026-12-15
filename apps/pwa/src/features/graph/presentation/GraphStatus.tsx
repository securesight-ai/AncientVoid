import type { GraphDiagnosis, GraphReport } from "@ancientvoid/contracts";
import type { SearchHit } from "../domain/galaxy-query.ts";
import { tGraph } from "../i18n.ts";

/** Treffer der Suche, Deckel-Hinweis, Prüfergebnis und Fehler. */
export function GraphStatus({ report, query, hits, diag, loadErr, diagErr, onHit }: {
  report: GraphReport | null;
  query: string;
  hits: SearchHit[];
  diag: GraphDiagnosis | null;
  loadErr: string;
  diagErr: string;
  onHit: (path: string) => void;
}) {
  const errorTotal = diag ? diag.byFile.reduce((sum, f) => sum + f.errors, 0) : 0;
  return (
    <>
      {query.trim() && hits.length === 0 && <p class="graph-empty">{tGraph("graph.no_match")}</p>}
      {hits.length > 0 && (
        <ul class="graph-results">
          {hits.map((h) => (
            <li key={h.path}>
              <button type="button" aria-label={`Treffer ${h.path}`} onClick={() => onHit(h.path)}>
                {h.path}
              </button>
            </li>
          ))}
        </ul>
      )}
      {report?.meta.truncated && (
        <div class="graph-banner">
          {tGraph("graph.graph_capped")} {report.meta.files}/{report.meta.maxFiles} {tGraph("graph.files_shown")}
          {report.meta.unresolved > 0 && ` (${report.meta.unresolved} Spezifikatoren unaufgelöst)`}
        </div>
      )}
      {diag && (
        <div class="graph-diag">
          <div>
            {diag.sources.map((s) => (
              <div class={`graph-diag-source-${s.state}`} key={s.name}>
                {s.name}: {s.state}
                {s.detail ? ` — ${s.detail}` : ""}
              </div>
            ))}
          </div>
          <div data-testid="graph-errors">{errorTotal} {tGraph("graph.errors_in")} {diag.byFile.filter((f) => f.errors > 0).length} {tGraph("graph.files")}</div>
        </div>
      )}
      {loadErr && <div class="files-error">{tGraph("graph.graph_not_loadable")} {loadErr}</div>}
      {diagErr && <div class="files-error">{tGraph("graph.check_failed")} {diagErr}</div>}
    </>
  );
}
