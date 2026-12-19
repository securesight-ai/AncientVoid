import { useEffect, useState } from "preact/hooks";
import type { DesignPlan, MockupFidelity, MockupScreen, MockupSetSummary } from "@ancientvoid/contracts";
import { EmptyState } from "../../../shared/ui/index.ts";
import { useMockupsFrame } from "../application/frame-context.ts";
import { mockupTarget, CUSTOM_DEVICE, clampWidth, oriented, variantsOf, screenFile, fidelitiesOf, defaultVariant, renderPath, nextScreen, flowTrigger, readCheckReport, parseFindingKey } from "../domain/model.ts";
import type { MockupMode, MockupScheme, CheckReport } from "../domain/model.ts";
import { message } from "./message.ts";
import { ChecksPanel } from "./ChecksPanel.tsx";
import { ComponentsPanel } from "./ComponentsPanel.tsx";
import { DeviceStage } from "./DeviceStage.tsx";
import { NotesPanel } from "./NotesPanel.tsx";
import { tMockups, tMockupsDynamic } from "../i18n.ts";

export function MockupViewer({ project, summary, onBack }: { project: string; summary: MockupSetSummary; onBack: () => void }) {
  const mockupsFrame = useMockupsFrame();
  const [plan, setPlan] = useState<DesignPlan | null>(null);
  const [report, setReport] = useState<CheckReport | null>(null);
  const [problem, setProblem] = useState("");
  const [reload, setReload] = useState(0);
  const [screenId, setScreenId] = useState<string | null>(null);
  const [variant, setVariant] = useState("a");
  const [fidelity, setFidelity] = useState<MockupFidelity>("lo");
  const [device, setDevice] = useState("phone");
  const [custom, setCustom] = useState(600);
  const [landscape, setLandscape] = useState(false);
  const [mode, setMode] = useState<MockupMode>("frame");
  const [scheme, setScheme] = useState<MockupScheme>("auto");
  const [fontPct, setFontPct] = useState<number>(100);
  const [note, setNote] = useState("");
  /** Prototyp: besuchte Screens, der letzte ist der aktuelle. */
  const [trail, setTrail] = useState<string[]>([]);

  useEffect(() => {
    if (summary.status === "single") return;
    let alive = true;
    mockupsFrame.api
      .mockup(summary.id, mockupTarget(project))
      .then(({ data: r }) => {
        if (!alive) return;
        setPlan(r.plan);
        setReport(readCheckReport(r.report));
        setProblem("");
        if (r.plan) {
          const first = r.plan.screens[0];
          setScreenId((cur) => cur ?? first?.id ?? null);
          if (first && screenId === null) setVariant(defaultVariant(r.plan, first));
        }
      })
      .catch((e: unknown) => alive && setProblem(message(e)));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `screenId` nur beim ersten Laden gesetzt.
  }, [project, summary.id, summary.status, summary.updatedAt, reload]);

  const screen: MockupScreen | null = plan?.screens.find((s) => s.id === screenId) ?? null;
  const file = summary.status === "single" ? null : screen ? screenFile(screen, variant, fidelity) : null;
  const interactive = plan?.interactive === true;
  const path = summary.status === "single" ? "" : file ? renderPath(file) : null;

  const prototype = plan !== null && plan.interactive && plan.flow.length > 0;
  useEffect(() => {
    if (!prototype || !plan) return;
    const onMessage = (ev: MessageEvent): void => {
      // Nur Nachrichten der eigenen Entwurfs-Iframes zählen (Quelle prüfen, nie nach Herkunftsbehauptung).
      const frames = [...document.querySelectorAll<HTMLIFrameElement>('[data-testid="mk-iframe"]')];
      if (!frames.some((f) => f.contentWindow === ev.source)) return;
      const trigger = flowTrigger(ev.data);
      const to = screenId && trigger ? nextScreen(plan, screenId, trigger) : null;
      if (!to) return;
      setTrail((cur) => [...(cur.length === 0 && screenId ? [screenId] : cur), to]);
      setScreenId(to);
      const next = plan.screens.find((s) => s.id === to);
      if (next) setVariant(defaultVariant(plan, next));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [prototype, plan, screenId]);

  const back = (): void => {
    const prev = trail.at(-2);
    if (!prev || !plan) return;
    setTrail((cur) => cur.slice(0, -1));
    setScreenId(prev);
    const s2 = plan.screens.find((sc) => sc.id === prev);
    if (s2) setVariant(defaultVariant(plan, s2));
  };

  const pick = (id: string): void => {
    setTrail([]);
    setScreenId(id);
    const next = plan?.screens.find((s) => s.id === id);
    if (plan && next) setVariant(defaultVariant(plan, next));
  };

  const jump = (key: string | undefined): void => {
    const k = parseFindingKey(key);
    if (!k || !plan) return;
    setTrail([]);
    setScreenId(k.screen);
    setVariant(k.variant);
    setFidelity(k.fidelity);
  };

  const decide = (): void => {
    if (!screen) return;
    setNote("");
    mockupsFrame.api
      .mockupDecide(summary.id, mockupTarget(project), { variants: { [screen.id]: variant } })
      .then(() => {
        setNote(tMockups("mockups.decide_saved"));
        setReload((n) => n + 1);
      })
      .catch((e: unknown) => setNote(tMockups("mockups.decide_error", { error: message(e) })));
  };

  return (
    <div class="mk-viewer" data-testid="mk-viewer">
      <div class="mk-bar">
        <button type="button" class="mk-back" onClick={onBack}>
          ← {tMockups("mockups.back")}
        </button>
        <strong>{summary.title}</strong>
      </div>
      {summary.status === "single" && <p class="mk-hint">{tMockups("mockups.single_hint")}</p>}
      {summary.status !== "single" && problem && <EmptyState icon="⚠" text={tMockups("mockups.load_error", { error: problem })} />}
      {summary.status === "invalid" && (
        <div class="mk-problems-box" role="alert">
          <p>{tMockups("mockups.problems")}</p>
          <ul>
            {summary.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      {prototype && plan && (
        <p class="mk-trail" data-testid="mk-trail">
          <span>{tMockups("mockups.prototype")}</span>{" "}
          {(trail.length > 0 ? trail : screenId ? [screenId] : []).map((id) => plan.screens.find((s) => s.id === id)?.title ?? id).join(" → ")}
          {trail.length > 1 && (
            <button type="button" class="mk-chip" data-testid="mk-trail-back" onClick={back}>
              {tMockups("mockups.prototype_back")}
            </button>
          )}
        </p>
      )}
      {plan && screen && (
        <div class="mk-controls">
          <fieldset class="mk-group">
            <legend>{tMockups("mockups.screen")}</legend>
            {plan.screens.map((s) => (
              <button key={s.id} type="button" class="mk-chip" aria-pressed={s.id === screenId} data-testid="mk-screen" onClick={() => pick(s.id)}>
                {s.title}
              </button>
            ))}
          </fieldset>
          <fieldset class="mk-group">
            <legend>{tMockups("mockups.variant")}</legend>
            {variantsOf(screen).map((v) => (
              <button key={v} type="button" class="mk-chip" aria-pressed={v === variant} data-testid="mk-variant" onClick={() => setVariant(v)}>
                {v.toUpperCase()}
              </button>
            ))}
          </fieldset>
          <fieldset class="mk-group">
            <legend>{tMockups("mockups.fidelity")}</legend>
            {(["lo", "hi"] as const).map((f) => (
              <button key={f} type="button" class="mk-chip" aria-pressed={fidelity === f} disabled={!fidelitiesOf(screen, variant).includes(f)} onClick={() => setFidelity(f)}>
                {tMockupsDynamic(`mockups.fidelity_${f}`)}
              </button>
            ))}
          </fieldset>
        </div>
      )}
      {(plan || summary.status === "single") && (
        <DeviceStage
          key={summary.id}
          breakpoints={plan?.breakpoints ?? []}
          device={device}
          custom={custom}
          landscape={landscape}
          mode={mode}
          scheme={scheme}
          fontPct={fontPct}
          setDevice={setDevice}
          setCustom={setCustom}
          setLandscape={setLandscape}
          setMode={setMode}
          setScheme={setScheme}
          setFontPct={setFontPct}
          project={project}
          setId={summary.id}
          single={summary.status === "single"}
          variants={screen ? variantsOf(screen) : []}
          variant={variant}
          pathFor={(v) => (summary.status === "single" ? "" : screen ? (screenFile(screen, v, fidelity) ? renderPath(screenFile(screen, v, fidelity)!) : null) : null)}
          interactive={interactive}
          title={screen?.title ?? summary.title}
        />
      )}
      {plan && summary.status !== "single" && <ComponentsPanel project={project} plan={plan} />}
      {plan && screen && summary.status !== "single" && <ChecksPanel report={report} screenId={screen.id} onJump={jump} />}
      {plan && screen && (
        <NotesPanel
          setId={summary.id}
          title={summary.title}
          session={plan.session ?? null}
          screen={screen}
          variant={variant}
          width={noteWidth(plan, device, custom, landscape)}
        />
      )}
      {plan && screen && summary.status === "ok" && (
        <div class="mk-decide">
          <button type="button" class="mk-primary" data-testid="mk-decide" onClick={decide}>
            {tMockups("mockups.decide")} ({screen.title}: {variant.toUpperCase()})
          </button>
          {report && report.floor > 0 && (
            <span class="mk-note mk-floor-warn" data-testid="mk-decide-floor">
              {tMockups("mockups.decide_floor", { count: report.floor })}
            </span>
          )}
          {note && (
            <span role="status" class="mk-note">
              {note}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function noteWidth(plan: DesignPlan, device: string, custom: number, landscape: boolean): number {
  if (device === CUSTOM_DEVICE) return clampWidth(custom);
  const bp = plan.breakpoints.find((b) => b.name === device) ?? plan.breakpoints[0];
  return bp ? oriented(bp, landscape).width : 390;
}
