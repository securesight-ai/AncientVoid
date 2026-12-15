import type { GraphGroup, GraphReport } from "@ancientvoid/contracts";
import { Button } from "../../../shared/ui/index.ts";
import { systemLabel, type GalaxyLayout } from "../domain/galaxy-layout.ts";
import type { Camera } from "../domain/galaxy-view.ts";
import type { hitBoxes } from "../domain/geometry.ts";
import { GROUP_LABEL } from "./group-label.ts";
import { tGraph } from "../i18n.ts";

/** Canvas mit Klick-Flächen und Tooltip. */
export function MapSurface({ report, loadErr, layout, systemId, camera, hitNodes, hover, full, dragging, canvasRef, suppressClickRef, onExitFull, onEnterSystem, onOpenPath }: {
  report: GraphReport | null;
  loadErr: string;
  layout: GalaxyLayout | null;
  systemId: string | null;
  camera: Camera;
  hitNodes: ReturnType<typeof hitBoxes>;
  hover: { path: string; group: GraphGroup; in: number; out: number; x: number; y: number } | null;
  full: boolean;
  dragging: boolean;
  canvasRef: { current: HTMLCanvasElement | null };
  suppressClickRef: { current: boolean };
  onExitFull: () => void;
  onEnterSystem: (id: string) => void;
  onOpenPath: (path: string) => void;
}) {
  return (
    <>
      {full && (
        <Button aria-label={tGraph("graph.exit_fullscreen")} title={tGraph("graph.exit_fullscreen_esc")} onClick={onExitFull} class="graph-fullclose">
          {tGraph("graph.exit_fullscreen_x")}
        </Button>
      )}
      {!report && !loadErr && <div class="graph-state">{tGraph("graph.loading_graph")}</div>}
      {report && report.nodes.length === 0 && <div class="graph-state">{tGraph("graph.no_files_target")}</div>}
      <canvas ref={canvasRef} class="graph-canvas" />
      <div class={`graph-node-hits${dragging ? " graph-node-hits-dragging" : ""}`}>
        {!systemId && layout && layout.systems.map((s) => {
          const { scale, tx, ty } = camera;
          const side = 44;
          return (
            <button
              type="button"
              key={s.id}
              class="graph-system-hit"
              aria-label={`System ${systemLabel(s.id)}`}
              style={{ left: `${s.x * scale + tx - side / 2}px`, top: `${(s.y - s.radius) * scale + ty - side}px`, width: `${side}px`, height: `${side}px` }}
              onClick={() => {
                if (suppressClickRef.current) return;
                onEnterSystem(s.id);
              }}
            />
          );
        })}
        {hitNodes.map((h) => (
          <button
            type="button"
            key={h.path}
            class={`graph-node-hit${h.hasError ? " has-error" : ""}${h.dead ? " dead" : ""}`}
            aria-label={`Datei ${h.path} auswählen`}
            style={h.style}
            onClick={() => {
              if (suppressClickRef.current) return;
              onOpenPath(h.path);
            }}
          />
        ))}
      </div>
      {hover && (
        <div class="graph-tooltip" style={{ left: `${hover.x + 12}px`, top: `${hover.y + 12}px` }}>
          <div class="graph-tooltip-path">{hover.path}</div>
          <div>
            {GROUP_LABEL[hover.group]} {tGraph("graph.inflow_frag")} {hover.in} {tGraph("graph.outgoing_frag")} {hover.out}
          </div>
        </div>
      )}
    </>
  );
}
