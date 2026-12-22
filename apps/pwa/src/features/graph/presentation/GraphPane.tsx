import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useGraphFrame } from "../application/frame-context.ts";
import { galaxyLayout } from "../domain/galaxy-layout.ts";
import { categoriesOf, neighborsOf, searchFiles } from "../domain/galaxy-query.ts";
import { buildGeometry, countNodes, hitBoxes, type MapFocus } from "../domain/geometry.ts";
import { GalaxyPanel } from "./GalaxyPanel.tsx";
import { graphKeys } from "./graph-keys.ts";
import { GraphStatus } from "./GraphStatus.tsx";
import { GraphToolbar } from "./GraphToolbar.tsx";
import { MapSurface } from "./MapSurface.tsx";
import { useCamera } from "./use-camera.ts";
import { useGalaxyView } from "./use-galaxy-view.ts";
import { useGraphData } from "../application/use-graph-data.ts";
import { PHONE_MQ, useGraphEnv } from "./use-graph-env.ts";
import { useMapPointer } from "./use-map-pointer.ts";
import { useMapRenderer } from "./use-map-renderer.ts";

/** EPIC-P48 (ADR-0062 §3.4) + EPIC-P52: Repo-Graph als Galaxie auf einem Canvas.
 * Bereiche sind Sternsysteme, Dateien Sterne; je nach Zoom zeigt die Karte
 * Systeme und gebündelte Filamente, alle Sterne oder deren Namen. Layout wird
 * einmal pro Datenstand berechnet; ohne Motion gibt es genau ein statisches Bild. */

export function GraphPane({ target, hostId = null, onOpenFile, onFullscreen }: { target: string; hostId?: string | null; onOpenFile: (path: string) => void; onFullscreen?: (full: boolean) => void }) {
  const graphFrame = useGraphFrame();
  const { apiFor, views, motionAllowed } = graphFrame;
  const api = useMemo(() => apiFor(hostId), [hostId]);
  const { report, loadErr, diag, diagErr, checking, runCheck } = useGraphData(api, target);
  const { colorsTick, motionOn, narrow } = useGraphEnv(motionAllowed);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [simplified, setSimplified] = useState(false);
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState<"line" | "open">("line");
  const [full, setFull] = useState(() => matchMedia(PHONE_MQ).matches);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const focusRef = useRef<MapFocus>({ selected: null, bright: null, system: null, groups: [], cats: [], deadOnly: false, errorOnly: false });

  useEffect(() => {
    onFullscreen?.(full);
    return () => onFullscreen?.(false);
  }, [full, onFullscreen]);

  // Layout nur bei Datenwechsel — Größe und Kamera verschieben nie einen Stern.
  const layout = useMemo(() => (report ? galaxyLayout(report.nodes, report.edges) : null), [report]);
  const errorByPath = useMemo(() => new Map((diag?.byFile ?? []).filter((f) => f.errors > 0).map((f) => [f.path, f.errors])), [diag]);
  const geo = useMemo(() => (report && layout ? buildGeometry(report, layout) : null), [report, layout]);

  const view = useGalaxyView({ store: views, target, report, layout, size });
  const { selected, systemId, twoHop, groups, cats, deadOnly, errorOnly, viewRef, viewTick } = view;
  const drawRef = useMapRenderer({ canvasRef, viewRef, focusRef, layout, report, geo, size, motionOn, colorsTick, errorByPath, onSimplified: () => setSimplified(true) });

  const neighborList = useMemo(() => (selected && report ? neighborsOf(selected, report.edges, twoHop ? 2 : 1) : []), [selected, report, twoHop]);
  focusRef.current = { selected, bright: selected ? new Set([selected, ...neighborList.map((n) => n.path)]) : null, system: systemId, groups, cats, deadOnly, errorOnly };
  useEffect(() => {
    drawRef.current?.();
  }, [selected, systemId, twoHop, groups, cats, deadOnly, errorOnly, neighborList]);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const camera = useCamera({ view, layout, size, motionOn, drawRef, onSheetLine: () => setSheet("line"), onOpenFile });
  const { hover, dragging, suppressClickRef, handlers } = useMapPointer({ report, geo, canvasRef, viewRef, drawRef, setViewTick: view.setViewTick, stopFlight: camera.stopFlight, openPath: camera.openPath });

  const counts = useMemo(() => countNodes(report?.nodes ?? []), [report]);
  // BUG-0232: Kategorie-Bereiche dynamisch aus dem Datenstand — nicht einbrennen.
  const categories = useMemo(() => categoriesOf(report?.nodes ?? []), [report]);
  // Reines Overlay — Positionen werden nach Zoom/Pan-Ende nachgezogen, nicht pro Frame.
  const hitNodes = useMemo(() => (report && geo ? hitBoxes(report, geo, viewRef.current, size, errorByPath) : []), [report, geo, errorByPath, size.w, size.h, viewTick]);
  const hits = report ? searchFiles(report.nodes, query) : [];
  const selectedNode = report?.nodes.find((n) => n.path === selected) ?? null;
  const onKey = graphKeys({ report, layout, selected, systemId, narrow, sheet, full, searchRef, setSheet, setSelected: view.setSelected, setFull, exitSystem: camera.exitSystem, selectPath: camera.selectPath, onOpenFile });

  return (
    <div class="graph-pane" data-motion={motionOn ? "on" : "off"} data-fullscreen={full ? "1" : "0"} tabIndex={0} onKeyDown={onKey}>
      <GraphToolbar
        report={report}
        layout={layout}
        counts={counts}
        systemId={systemId}
        simplified={simplified}
        checking={checking}
        full={full}
        searchRef={searchRef}
        query={query}
        onRoot={() => {
          view.setSystemId(null);
          camera.fitAll();
        }}
        fitAll={camera.fitAll}
        onCheck={runCheck}
        onFullscreen={() => setFull(true)}
        onQuery={(next) => {
          setQuery(next);
          setSheet("open");
        }}
        onSearchFocus={() => setSheet("open")}
      />
      <GraphStatus
        report={report}
        query={query}
        hits={hits}
        diag={diag}
        loadErr={loadErr}
        diagErr={diagErr}
        onHit={(path) => {
          setQuery("");
          camera.selectPath(path);
        }}
      />
      <div class="graph-body">
      {/* Zoom an der ganzen Fläche: über einem Stern liegt dessen Klick-Knopf, nicht das Canvas. */}
      <div class="graph-wrap" ref={wrapRef} {...handlers}>
        <MapSurface
          report={report}
          loadErr={loadErr}
          layout={layout}
          systemId={systemId}
          camera={viewRef.current}
          hitNodes={hitNodes}
          hover={hover}
          full={full}
          dragging={dragging}
          canvasRef={canvasRef}
          suppressClickRef={suppressClickRef}
          onExitFull={() => setFull(false)}
          onEnterSystem={camera.enterSystem}
          onOpenPath={camera.openPath}
        />
      </div>
      {report && layout && (!narrow || sheet === "open" || !!view.selected || !!query.trim()) && (
        <GalaxyPanel
          narrow={narrow}
          sheet={sheet}
          onSheet={setSheet}
          systems={layout.systems}
          systemId={view.systemId}
          onEnterSystem={camera.enterSystem}
          selected={selectedNode}
          neighbors={neighborList}
          twoHop={view.twoHop}
          onTwoHop={view.setTwoHop}
          groups={view.groups}
          onToggleGroup={(g) => view.setGroups((cur) => (cur.includes(g) ? cur.filter((x) => x !== g) : [...cur, g]))}
          categories={categories}
          cats={view.cats}
          onToggleCategory={(c) => view.setCats((cur) => (cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]))}
          deadOnly={view.deadOnly}
          onDeadOnly={view.setDeadOnly}
          errorOnly={view.errorOnly}
          onErrorOnly={view.setErrorOnly}
          onSelect={camera.selectPath}
          onOpen={onOpenFile}
        />
      )}
      </div>
    </div>
  );
}
