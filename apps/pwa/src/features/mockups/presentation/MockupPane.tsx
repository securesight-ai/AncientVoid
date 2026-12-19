import { useEffect, useMemo, useState } from "preact/hooks";
import { EmptyState } from "../../../shared/ui/index.ts";
import { useMockupsFrame } from "../application/frame-context.ts";
import { mediaBreakpoints, activeBreakpoints, applyScheme, applyFontFactor, mockupTarget } from "../domain/model.ts";
import { message } from "./message.ts";
import type { PaneSpec, StageProps } from "./stage-types.ts";
import { tMockups } from "../i18n.ts";

export function MockupPane({ pane, scale, real, p }: { pane: PaneSpec; scale: number; real: boolean; p: StageProps }) {
  const mockupsFrame = useMockupsFrame();
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [unresolved, setUnresolved] = useState(0);
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setHtml(null);
    setError("");
    mockupsFrame.api
      .mockupRender(p.setId, mockupTarget(p.project), pane.path)
      .then((r) => {
        if (!alive) return;
        setHtml(r.html);
        setUnresolved(r.unresolved);
        setCachedAt(r.cachedAt);
      })
      .catch((e: unknown) => alive && setError(message(e)));
    return () => {
      alive = false;
    };
  }, [p.project, p.setId, pane.path]);

  const doc = useMemo(() => (html === null ? null : applyFontFactor(applyScheme(html, p.scheme), p.fontPct)), [html, p.scheme, p.fontPct]);
  const limits = useMemo(() => (html === null ? [] : mediaBreakpoints(html)), [html]);
  const active = useMemo(() => (html === null ? [] : activeBreakpoints(html, pane.size.width)), [html, pane.size.width]);
  const { size } = pane;

  return (
    <figure class="mk-pane" data-testid="mk-pane">
      {pane.label && <figcaption class="mk-pane-label">{pane.label}</figcaption>}
      {error && <EmptyState icon="⚠" text={tMockups("mockups.render_error", { error })} />}
      {!error && doc === null && <EmptyState icon="▤" text={tMockups("mockups.rendering")} />}
      {cachedAt && (
        <p class="mk-hint" role="status">
          {tMockups("mockups.stale", { time: new Date(cachedAt).toLocaleString("de-DE") })}
        </p>
      )}
      {unresolved > 0 && (
        <p class="mk-hint" role="status">
          {tMockups("mockups.render_unresolved", { count: unresolved })}
        </p>
      )}
      {doc !== null && (
        <>
          {!real && <p class="mk-size">{tMockups("mockups.frame_size", { width: size.width, height: size.height, percent: Math.round(scale * 100) })}</p>}
          <div class="mk-frame" style={real ? undefined : { width: `${size.width * scale}px`, height: `${size.height * scale}px` }}>
            <iframe
              data-testid="mk-iframe"
              title={tMockups("mockups.iframe_title", { name: p.title })}
              sandbox={p.interactive ? "allow-scripts" : ""}
              referrerPolicy="no-referrer"
              srcDoc={doc}
              style={real ? undefined : { width: `${size.width}px`, height: `${size.height}px`, transform: `scale(${scale})`, transformOrigin: "0 0" }}
            />
          </div>
          {limits.length > 0 && (
            <p class="mk-limits" data-testid="mk-limits">
              {tMockups("mockups.limits", { limits: limits.join(", "), active: active.length > 0 ? active.join(", ") : tMockups("mockups.limits_none") })}
            </p>
          )}
        </>
      )}
    </figure>
  );
}
