import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { EmptyState } from "../../../shared/ui/index.ts";
import { WIDTH_MIN, WIDTH_MAX, CUSTOM_DEVICE, clampWidth, oriented, FONT_FACTORS, fitRow, multiDevices } from "../domain/model.ts";
import type { DeviceSize, MockupMode, MockupScheme } from "../domain/model.ts";
import { MockupPane } from "./MockupPane.tsx";
import type { PaneSpec, StageProps } from "./stage-types.ts";
import { tMockups, tMockupsDynamic } from "../i18n.ts";

const MODES: readonly MockupMode[] = ["frame", "multi", "compare", "real"];

export function DeviceStage(p: StageProps) {
  const stage = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(0);
  const real = p.mode === "real";

  useEffect(() => {
    const el = stage.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setAvail(el.clientWidth));
    ro.observe(el);
    setAvail(el.clientWidth);
    return () => ro.disconnect();
  }, [p.mode]);

  const single = useMemo<DeviceSize>(() => {
    if (p.device === CUSTOM_DEVICE) return { name: CUSTOM_DEVICE, width: clampWidth(p.custom), height: Math.round(clampWidth(p.custom) * 1.6) };
    const bp = p.breakpoints.find((b) => b.name === p.device) ?? p.breakpoints[0] ?? { name: "phone", width: 390, height: 844 };
    return oriented(bp, p.landscape);
  }, [p.device, p.custom, p.landscape, p.breakpoints]);

  const panes = useMemo<PaneSpec[]>(() => {
    const own = p.pathFor(p.variant);
    if (p.mode === "multi") return own === null ? [] : multiDevices(p.breakpoints.length > 0 ? p.breakpoints : [{ name: "phone", width: 390, height: 844 }]).map((d) => ({ key: d.name, label: `${d.name} · ${d.width}`, path: own, size: d }));
    if (p.mode === "compare") return p.variants.slice(0, 3).flatMap((v) => (p.pathFor(v) === null ? [] : [{ key: v, label: `${p.variant === v ? "▶ " : ""}${v.toUpperCase()}`, path: p.pathFor(v)!, size: single }]));
    return own === null ? [] : [{ key: "one", label: "", path: own, size: single }];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pathFor` ist je Render neu, die Eingaben stehen oben.
  }, [p.mode, p.variant, p.variants, p.breakpoints, single, p.setId, p.variants.map((v) => p.pathFor(v)).join("|")]);

  const scale = real ? 1 : fitRow(panes.map((x) => x.size.width), avail);

  return (
    <div class="mk-stage-wrap">
      <div class="mk-controls">
        <fieldset class="mk-group">
          <legend>{tMockups("mockups.device")}</legend>
          {p.breakpoints.map((b) => (
            <button key={b.name} type="button" class="mk-chip" aria-pressed={p.device === b.name} disabled={p.mode === "multi"} data-testid="mk-device" data-device={b.name} onClick={() => p.setDevice(b.name)}>
              {b.name} · {b.width}
            </button>
          ))}
          <button type="button" class="mk-chip" aria-pressed={p.device === CUSTOM_DEVICE} disabled={p.mode === "multi"} onClick={() => p.setDevice(CUSTOM_DEVICE)}>
            {tMockups("mockups.device_custom")}
          </button>
        </fieldset>
        {p.device === CUSTOM_DEVICE && p.mode !== "multi" && (
          <label class="mk-group">
            <span>{tMockups("mockups.width")}</span>
            <input type="range" min={WIDTH_MIN} max={WIDTH_MAX} value={p.custom} data-testid="mk-width" onInput={(e) => p.setCustom(Number((e.currentTarget as HTMLInputElement).value))} />
            <output>{clampWidth(p.custom)}</output>
          </label>
        )}
        <fieldset class="mk-group">
          <legend>{tMockups("mockups.mode")}</legend>
          {MODES.map((m) => (
            <button key={m} type="button" class="mk-chip" aria-pressed={p.mode === m} data-testid={`mk-mode-${m}`} disabled={m === "compare" && p.variants.length < 2} onClick={() => p.setMode(m)}>
              {tMockupsDynamic(`mockups.mode_${m}`)}
            </button>
          ))}
          {(p.mode === "frame" || p.mode === "compare") && p.device !== CUSTOM_DEVICE && (
            <button type="button" class="mk-chip" aria-pressed={p.landscape} onClick={() => p.setLandscape(!p.landscape)}>
              {tMockups("mockups.rotate")}
            </button>
          )}
        </fieldset>
        <fieldset class="mk-group">
          <legend>{tMockups("mockups.scheme")}</legend>
          {(["auto", "light", "dark"] as const).map((sc) => (
            <button key={sc} type="button" class="mk-chip" aria-pressed={p.scheme === sc} data-testid={`mk-scheme-${sc}`} onClick={() => p.setScheme(sc)}>
              {tMockupsDynamic(`mockups.scheme_${sc}`)}
            </button>
          ))}
        </fieldset>
        <fieldset class="mk-group">
          <legend>{tMockups("mockups.font")}</legend>
          {FONT_FACTORS.map((f) => (
            <button key={f} type="button" class="mk-chip" aria-pressed={p.fontPct === f} onClick={() => p.setFontPct(f)}>
              {f} %
            </button>
          ))}
        </fieldset>
      </div>
      {real && <p class="mk-hint">{tMockups("mockups.mode_real_hint")}</p>}
      {!real && (
        <p class="mk-hint" data-testid="mk-open-hint">
          {tMockups("mockups.open_on_device", { url: `${location.origin}${location.pathname}#/entwuerfe` })}
        </p>
      )}
      {panes.length === 0 && <EmptyState icon="▤" text={tMockups("mockups.no_file")} />}
      {panes.length > 0 && (
        <div class={`mk-stage${real ? " mk-real" : ""}${panes.length > 1 ? " mk-multi" : ""}`} ref={stage} data-testid="mk-stage">
          {panes.map((pane) => (
            <MockupPane key={`${pane.key}:${pane.path}`} pane={pane} scale={scale} real={real} p={p} />
          ))}
        </div>
      )}
    </div>
  );
}
