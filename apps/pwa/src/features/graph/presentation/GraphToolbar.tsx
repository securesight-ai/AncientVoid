import type { GraphGroup, GraphReport } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { systemLabel, type GalaxyLayout } from "../domain/galaxy-layout.ts";
import { GROUP_LABEL } from "./group-label.ts";
import { tGraph } from "../i18n.ts";

/** Legende, Ort, Aktionen und Suche über der Karte. */
export function GraphToolbar({ report, layout, counts, systemId, simplified, checking, full, searchRef, query, onRoot, fitAll, onCheck, onFullscreen, onQuery, onSearchFocus }: {
  report: GraphReport | null;
  layout: GalaxyLayout | null;
  counts: { c: Record<GraphGroup, number>; dead: number };
  systemId: string | null;
  simplified: boolean;
  checking: boolean;
  full: boolean;
  searchRef: { current: HTMLInputElement | null };
  query: string;
  onRoot: () => void;
  fitAll: () => void;
  onCheck: () => void;
  onFullscreen: () => void;
  onQuery: (next: string) => void;
  onSearchFocus: () => void;
}) {
  return (
    <div class="graph-toolbar">
      {report && (
        <div class="graph-legend" data-testid="graph-legend">
          {(Object.keys(GROUP_LABEL) as GraphGroup[]).map((g) =>
            counts.c[g] > 0 ? (
              <span class="graph-chip" key={g}>
                <span class={`graph-dot graph-dot-${g}`} />
                {GROUP_LABEL[g]} {counts.c[g]}
              </span>
            ) : null,
          )}
          {counts.dead > 0 && (
            <span class="graph-chip graph-chip-dead">
              {tGraph("graph.dead_files")} {counts.dead}
            </span>
          )}
          {layout && (
            <span class="graph-chip" data-testid="graph-systems">
              {tGraph("graph.systems")} {layout.systems.length}
            </span>
          )}
          <nav class="graph-crumb" aria-label={tGraph("graph.location")}>
            <button type="button" onClick={() => { onRoot(); }}>{tGraph("graph.repo")}</button>
            {systemId && <span> › {systemLabel(systemId)}</span>}
          </nav>
          {simplified && (
            <span class="graph-chip graph-chip-simplified" data-testid="graph-simplified" title={tGraph("graph.low_framerate")}>
              {tGraph("graph.simplified")}
            </span>
          )}
        </div>
      )}
      {report && (
        <div class="graph-actions">
          <Button aria-label={tGraph("graph.show_entire")} onClick={fitAll} class="graph-fit">
            {tGraph("graph.fit")}
          </Button>
          <Button aria-label={tGraph("graph.check_graph")} onClick={onCheck} disabled={checking} class="graph-check">
            {checking ? "Prüfe …" : "Prüfen"}
          </Button>
          {!full && (
            <Button aria-label={tGraph("graph.fullscreen")} onClick={onFullscreen}>
              {tGraph("graph.fullscreen")}
            </Button>
          )}
          <input
            ref={searchRef}
            class="graph-search"
            type="search"
            aria-label={tGraph("graph.search_files")}
            placeholder={tGraph("graph.search_file")}
            value={query}
            onInput={(e) => onQuery((e.target as HTMLInputElement).value)}
            onFocus={onSearchFocus}
          />
        </div>
      )}
    </div>
  );
}
