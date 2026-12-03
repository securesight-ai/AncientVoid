import { t } from "../../shared/i18n/index.ts";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ComponentSearchResult, DesignPlan, MockupFidelity, MockupScreen, MockupSetSummary, MockupWorktree } from "@ancientvoid/contracts";
import { hubApi } from "../../shared/api.ts";
import { EmptyState } from "../../shared/ui/index.ts";
import { CUSTOM_DEVICE, FONT_FACTORS, findingsOfScreen, parseFindingKey, readCheckReport, addNote, flowTrigger, nextScreen, notesPrompt, WIDTH_MAX, WIDTH_MIN, activeBreakpoints, applyFontFactor, applyScheme, clampWidth, defaultVariant, fidelitiesOf, fitRow, mediaBreakpoints, multiDevices, oriented, renderPath, screenFile, variantsOf } from "./mockups-model.ts";
import { SESSION_TARGET_PREFIX, mockupTarget, targetFromHash, worktreeLabel } from "./mockups-model.ts";
import type { CheckReport, DeviceSize, MockupMode, MockupNote, MockupScheme } from "./mockups-model.ts";

const KEY = "ancientvoid.mockups.v1";
const REFRESH_MS = 30_000;

const loadProject = (): string | null => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "{}") as { project?: string }).project ?? null;
  } catch {
    return null;
  }
};
const saveProject = (project: string | null): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ project }));
  } catch {
    /* Speicher gesperrt: die Wahl gilt nur für diese Sitzung. */
  }
};
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const target = mockupTarget;

/**
 * EPIC-P99 (ADR-0144): Entwürfe — Wireframes und Mockups eines Projekts in Handy-, Tablet- und PC-Breite.
 * Liste der Sätze aus `docs/mockups/`, darunter der Betrachter mit echten Geräte-Breiten.
 */
export function MockupsPage() {
  const [project, setProject] = useState<string | null>(() => targetFromHash(location.hash) ?? loadProject());
  const [projects, setProjects] = useState<{ name: string; path: string }[]>([]);
  /** Stände des Projekts (Haupt-Checkout + Worktrees mit Entwürfen); `stand` null = Haupt-Checkout. */
  const [worktrees, setWorktrees] = useState<MockupWorktree[]>([]);
  const [stand, setStand] = useState<string | null>(null);
  const source = stand ?? project;
  const [sets, setSets] = useState<MockupSetSummary[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  /** K10: gesetzt, wenn der Service Worker die gespeicherte Liste liefert. */
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    hubApi
      .projects()
      .then((r) => alive && setProjects(r.projects.map((p) => ({ name: p.name, path: p.path }))))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    setStand(null);
    setWorktrees([]);
    if (!project || project.startsWith(SESSION_TARGET_PREFIX)) return;
    let alive = true;
    hubApi
      .mockupWorktrees(project)
      .then((r) => alive && setWorktrees(r.worktrees))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [project]);

  useEffect(() => {
    if (!source) return;
    let alive = true;
    const load = (): void => {
      hubApi
        .mockups(target(source))
        .then((r) => {
          if (!alive) return;
          setSets(r.data.sets);
          setCachedAt(r.cachedAt);
          setError("");
        })
        .catch((e: unknown) => alive && setError(message(e)));
    };
    setSets(null);
    setError("");
    load();
    const timer = setInterval(() => document.visibilityState === "visible" && load(), REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [source]);

  const choose = (path: string | null): void => {
    setProject(path);
    saveProject(path);
    setOpen(null);
  };
  const label = (path: string): string => projects.find((p) => p.path === path)?.name ?? path;
  const opened = sets?.find((s) => s.id === open) ?? null;

  return (
    <section class="mk-page" data-testid="mockups-page" aria-label={t("mockups.title")}>
      <header class="mk-head">
        <h2>{t("mockups.title")}</h2>
        <label class="mk-project">
          <span>{t("mockups.project")}</span>
          <select data-testid="mk-project" value={project ?? ""} onChange={(e) => choose((e.currentTarget as HTMLSelectElement).value || null)}>
            <option value="" disabled>
              {t("mockups.choose_project_option")}
            </option>
            {projects.map((p) => (
              <option key={p.path} value={p.path}>
                {label(p.path)}
              </option>
            ))}
            {project && !projects.some((p) => p.path === project) && <option value={project}>{label(project)}</option>}
          </select>
        </label>
        {worktrees.length > 1 && (
          <label class="mk-project">
            <span>{t("mockups.stand")}</span>
            <select data-testid="mk-stand" value={stand ?? ""} onChange={(e) => { setStand((e.currentTarget as HTMLSelectElement).value || null); setOpen(null); }}>
              {worktrees.map((w) => (
                <option key={w.path} value={w.main ? "" : w.path}>
                  {worktreeLabel(w)}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>

      {!project && <EmptyState icon="▤" text={t("mockups.choose_project")} />}
      {project && cachedAt && (
        <p class="mk-hint" role="status" data-testid="mk-stale">
          {t("mockups.stale", { time: new Date(cachedAt).toLocaleString("de-DE") })}
        </p>
      )}
      {project && error && <EmptyState icon="⚠" text={t("mockups.load_error", { error })} />}
      {project && !error && !sets && <EmptyState icon="▤" text={t("mockups.loading")} />}
      {project && sets && sets.length === 0 && <EmptyState icon="▤" text={t("mockups.none")} />}
      {source && sets && opened && <MockupViewer project={source} summary={opened} onBack={() => setOpen(null)} />}
      {project && sets && sets.length > 0 && !opened && (
        <ul class="mk-list" data-testid="mk-list">
          {sets.map((s) => (
            <li key={s.id}>
              <button type="button" class="mk-card" data-testid="mockup-set" data-status={s.status} onClick={() => setOpen(s.id)}>
                <span class="mk-card-title">{s.title}</span>
                <span class="mk-card-meta">
                  <span class={`mk-badge mk-${s.status}`}>{t(`mockups.status_${s.status}`)}</span>
                  {s.status !== "single" && <span>{t("mockups.screens", { count: s.screens })}</span>}
                  {s.status !== "single" && <span>{t("mockups.variants", { count: s.variants })}</span>}
                  {s.status === "ok" && <span>{s.decided ? t("mockups.decided") : t("mockups.open_decision")}</span>}
                  {s.status !== "single" && <span>{s.floorFindings === null ? t("mockups.not_verified") : t("mockups.floor", { count: s.floorFindings })}</span>}
                </span>
                {s.problems.length > 0 && <span class="mk-problems">{s.problems.slice(0, 2).join(" · ")}</span>}
                {s.unknownFields.length > 0 && <span class="mk-unknown">{t("mockups.unknown_fields", { fields: s.unknownFields.join(", ") })}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MockupViewer({ project, summary, onBack }: { project: string; summary: MockupSetSummary; onBack: () => void }) {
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
    hubApi
      .mockup(summary.id, target(project))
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
    hubApi
      .mockupDecide(summary.id, target(project), { variants: { [screen.id]: variant } })
      .then(() => {
        setNote(t("mockups.decide_saved"));
        setReload((n) => n + 1);
      })
      .catch((e: unknown) => setNote(t("mockups.decide_error", { error: message(e) })));
  };

  return (
    <div class="mk-viewer" data-testid="mk-viewer">
      <div class="mk-bar">
        <button type="button" class="mk-back" onClick={onBack}>
          ← {t("mockups.back")}
        </button>
        <strong>{summary.title}</strong>
      </div>
      {summary.status === "single" && <p class="mk-hint">{t("mockups.single_hint")}</p>}
      {summary.status !== "single" && problem && <EmptyState icon="⚠" text={t("mockups.load_error", { error: problem })} />}
      {summary.status === "invalid" && (
        <div class="mk-problems-box" role="alert">
          <p>{t("mockups.problems")}</p>
          <ul>
            {summary.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      {prototype && plan && (
        <p class="mk-trail" data-testid="mk-trail">
          <span>{t("mockups.prototype")}</span>{" "}
          {(trail.length > 0 ? trail : screenId ? [screenId] : []).map((id) => plan.screens.find((s) => s.id === id)?.title ?? id).join(" → ")}
          {trail.length > 1 && (
            <button type="button" class="mk-chip" data-testid="mk-trail-back" onClick={back}>
              {t("mockups.prototype_back")}
            </button>
          )}
        </p>
      )}
      {plan && screen && (
        <div class="mk-controls">
          <fieldset class="mk-group">
            <legend>{t("mockups.screen")}</legend>
            {plan.screens.map((s) => (
              <button key={s.id} type="button" class="mk-chip" aria-pressed={s.id === screenId} data-testid="mk-screen" onClick={() => pick(s.id)}>
                {s.title}
              </button>
            ))}
          </fieldset>
          <fieldset class="mk-group">
            <legend>{t("mockups.variant")}</legend>
            {variantsOf(screen).map((v) => (
              <button key={v} type="button" class="mk-chip" aria-pressed={v === variant} data-testid="mk-variant" onClick={() => setVariant(v)}>
                {v.toUpperCase()}
              </button>
            ))}
          </fieldset>
          <fieldset class="mk-group">
            <legend>{t("mockups.fidelity")}</legend>
            {(["lo", "hi"] as const).map((f) => (
              <button key={f} type="button" class="mk-chip" aria-pressed={fidelity === f} disabled={!fidelitiesOf(screen, variant).includes(f)} onClick={() => setFidelity(f)}>
                {t(`mockups.fidelity_${f}`)}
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
            {t("mockups.decide")} ({screen.title}: {variant.toUpperCase()})
          </button>
          {report && report.floor > 0 && (
            <span class="mk-note mk-floor-warn" data-testid="mk-decide-floor">
              {t("mockups.decide_floor", { count: report.floor })}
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

function ComponentsPanel({ project, plan }: { project: string; plan: DesignPlan }) {
  const [text, setText] = useState("");
  const [res, setRes] = useState<ComponentSearchResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const search = (e: Event): void => {
    e.preventDefault();
    setBusy(true);
    setError("");
    hubApi
      .mockupComponents(target(project), text)
      .then((r) => setRes(r))
      .catch((err: unknown) => setError(message(err)))
      .finally(() => setBusy(false));
  };
  return (
    <details class="mk-components" data-testid="mk-components">
      <summary>{t("mockups.components")}</summary>
      {plan.components.length > 0 && (
        <p class="mk-hint" data-testid="mk-components-chosen">
          {t("mockups.components_chosen")} {plan.components.map((c) => `${c.source}:${c.name}${c.version ? `@${c.version}` : ""}`).join(", ")}
        </p>
      )}
      <form onSubmit={search} class="mk-components-form">
        <label>
          <span>{t("mockups.components_query")}</span>
          <input type="search" value={text} data-testid="mk-components-q" onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)} />
        </label>
        <button type="submit" class="mk-chip" disabled={busy} data-testid="mk-components-go">
          {t("mockups.components_search")}
        </button>
      </form>
      {error && <p class="mk-floor-warn" role="alert">{t("mockups.components_error", { error })}</p>}
      {res && (
        <>
          {res.sources.filter((s) => !s.ok).map((s) => (
            <p key={s.id} class="mk-hint" data-testid="mk-components-note">
              {s.id}: {s.note ?? ""}
              {s.cachedAt ? ` (${t("mockups.components_cached", { at: new Date(s.cachedAt).toLocaleString() })})` : ""}
            </p>
          ))}
          {res.results.length === 0 ? (
            <p class="mk-hint">{t("mockups.components_none")}</p>
          ) : (
            <ul class="mk-findings">
              {res.results.map((c) => (
                <li key={`${c.ref.source}:${c.ref.name}`} data-testid="mk-component">
                  <strong>{c.ref.source}:{c.ref.name}</strong> {c.framework ? `[${c.framework}] ` : ""}
                  {c.license ?? t("mockups.components_license_unknown")} — {c.title || c.description}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </details>
  );
}

function ChecksPanel({ report, screenId, onJump }: { report: CheckReport | null; screenId: string; onJump: (key: string | undefined) => void }) {
  if (!report) {
    return (
      <p class="mk-hint" data-testid="mk-checks-none">
        {t("mockups.checks_none")}
      </p>
    );
  }
  const own = findingsOfScreen(report, screenId);
  return (
    <section class="mk-checks" data-testid="mk-checks" aria-label={t("mockups.checks")}>
      <h3>{t("mockups.checks")}</h3>
      <p class="mk-checks-counts">
        <span class={`mk-tier mk-tier-floor${report.floor > 0 ? " on" : ""}`} data-testid="mk-checks-floor">
          {t("mockups.tier_floor", { count: report.floor })}
        </span>
        <span class="mk-tier mk-tier-reflex">{t("mockups.tier_reflex", { count: report.reflex })}</span>
        <span class="mk-tier mk-tier-finish">{t("mockups.tier_finish", { count: report.finish })}</span>
        <span class="mk-checks-age">{t("mockups.checks_age", { at: new Date(report.generatedAt).toLocaleString() })}</span>
      </p>
      {report.renderMissing !== null && (
        <p class="mk-floor-warn" role="alert" data-testid="mk-checks-render-missing">
          {t("mockups.checks_render_missing", { reason: report.renderMissing })}
        </p>
      )}
      {report.review && (
        <p class="mk-hint" data-testid="mk-checks-review">
          {t("mockups.checks_review", { floor: report.review.floor, reflex: report.review.reflex, finish: report.review.finish })}
        </p>
      )}
      {own.length === 0 ? (
        <p class="mk-hint">{t("mockups.checks_screen_clean")}</p>
      ) : (
        <ul class="mk-findings">
          {own.map((f, i) => (
            <li key={`${f.rule}${f.at ?? ""}${i}`} class={`mk-finding mk-finding-${f.tier}`} data-testid="mk-finding">
              <button type="button" class="mk-chip" disabled={parseFindingKey(f.screen) === null} onClick={() => onJump(f.screen)}>
                {f.screen ?? screenId}
              </button>{" "}
              <strong>{f.title}</strong> — {f.message}
              {f.at ? <code> {f.at}</code> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface StageProps {
  breakpoints: DesignPlan["breakpoints"];
  device: string;
  custom: number;
  landscape: boolean;
  mode: MockupMode;
  scheme: MockupScheme;
  fontPct: number;
  setDevice: (v: string) => void;
  setCustom: (v: number) => void;
  setLandscape: (v: boolean) => void;
  setMode: (v: MockupMode) => void;
  setScheme: (v: MockupScheme) => void;
  setFontPct: (v: number) => void;
  project: string;
  setId: string;
  single: boolean;
  variants: string[];
  variant: string;
  /** Pfad der Datei für eine Variante; null = keine Datei; "" = Einzeldatei. */
  pathFor: (variant: string) => string | null;
  interactive: boolean;
  title: string;
}

interface PaneSpec {
  key: string;
  label: string;
  path: string;
  size: DeviceSize;
}

const MODES: readonly MockupMode[] = ["frame", "multi", "compare", "real"];

function DeviceStage(p: StageProps) {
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
          <legend>{t("mockups.device")}</legend>
          {p.breakpoints.map((b) => (
            <button key={b.name} type="button" class="mk-chip" aria-pressed={p.device === b.name} disabled={p.mode === "multi"} data-testid="mk-device" data-device={b.name} onClick={() => p.setDevice(b.name)}>
              {b.name} · {b.width}
            </button>
          ))}
          <button type="button" class="mk-chip" aria-pressed={p.device === CUSTOM_DEVICE} disabled={p.mode === "multi"} onClick={() => p.setDevice(CUSTOM_DEVICE)}>
            {t("mockups.device_custom")}
          </button>
        </fieldset>
        {p.device === CUSTOM_DEVICE && p.mode !== "multi" && (
          <label class="mk-group">
            <span>{t("mockups.width")}</span>
            <input type="range" min={WIDTH_MIN} max={WIDTH_MAX} value={p.custom} data-testid="mk-width" onInput={(e) => p.setCustom(Number((e.currentTarget as HTMLInputElement).value))} />
            <output>{clampWidth(p.custom)}</output>
          </label>
        )}
        <fieldset class="mk-group">
          <legend>{t("mockups.mode")}</legend>
          {MODES.map((m) => (
            <button key={m} type="button" class="mk-chip" aria-pressed={p.mode === m} data-testid={`mk-mode-${m}`} disabled={m === "compare" && p.variants.length < 2} onClick={() => p.setMode(m)}>
              {t(`mockups.mode_${m}`)}
            </button>
          ))}
          {(p.mode === "frame" || p.mode === "compare") && p.device !== CUSTOM_DEVICE && (
            <button type="button" class="mk-chip" aria-pressed={p.landscape} onClick={() => p.setLandscape(!p.landscape)}>
              {t("mockups.rotate")}
            </button>
          )}
        </fieldset>
        <fieldset class="mk-group">
          <legend>{t("mockups.scheme")}</legend>
          {(["auto", "light", "dark"] as const).map((sc) => (
            <button key={sc} type="button" class="mk-chip" aria-pressed={p.scheme === sc} data-testid={`mk-scheme-${sc}`} onClick={() => p.setScheme(sc)}>
              {t(`mockups.scheme_${sc}`)}
            </button>
          ))}
        </fieldset>
        <fieldset class="mk-group">
          <legend>{t("mockups.font")}</legend>
          {FONT_FACTORS.map((f) => (
            <button key={f} type="button" class="mk-chip" aria-pressed={p.fontPct === f} onClick={() => p.setFontPct(f)}>
              {f} %
            </button>
          ))}
        </fieldset>
      </div>
      {real && <p class="mk-hint">{t("mockups.mode_real_hint")}</p>}
      {!real && (
        <p class="mk-hint" data-testid="mk-open-hint">
          {t("mockups.open_on_device", { url: `${location.origin}${location.pathname}#/entwuerfe` })}
        </p>
      )}
      {panes.length === 0 && <EmptyState icon="▤" text={t("mockups.no_file")} />}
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

function MockupPane({ pane, scale, real, p }: { pane: PaneSpec; scale: number; real: boolean; p: StageProps }) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [unresolved, setUnresolved] = useState(0);
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setHtml(null);
    setError("");
    hubApi
      .mockupRender(p.setId, target(p.project), pane.path)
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
      {error && <EmptyState icon="⚠" text={t("mockups.render_error", { error })} />}
      {!error && doc === null && <EmptyState icon="▤" text={t("mockups.rendering")} />}
      {cachedAt && (
        <p class="mk-hint" role="status">
          {t("mockups.stale", { time: new Date(cachedAt).toLocaleString("de-DE") })}
        </p>
      )}
      {unresolved > 0 && (
        <p class="mk-hint" role="status">
          {t("mockups.render_unresolved", { count: unresolved })}
        </p>
      )}
      {doc !== null && (
        <>
          {!real && <p class="mk-size">{t("mockups.frame_size", { width: size.width, height: size.height, percent: Math.round(scale * 100) })}</p>}
          <div class="mk-frame" style={real ? undefined : { width: `${size.width * scale}px`, height: `${size.height * scale}px` }}>
            <iframe
              data-testid="mk-iframe"
              title={t("mockups.iframe_title", { name: p.title })}
              sandbox={p.interactive ? "allow-scripts" : ""}
              referrerPolicy="no-referrer"
              srcDoc={doc}
              style={real ? undefined : { width: `${size.width}px`, height: `${size.height}px`, transform: `scale(${scale})`, transformOrigin: "0 0" }}
            />
          </div>
          {limits.length > 0 && (
            <p class="mk-limits" data-testid="mk-limits">
              {t("mockups.limits", { limits: limits.join(", "), active: active.length > 0 ? active.join(", ") : t("mockups.limits_none") })}
            </p>
          )}
        </>
      )}
    </figure>
  );
}

function noteWidth(plan: DesignPlan, device: string, custom: number, landscape: boolean): number {
  if (device === CUSTOM_DEVICE) return clampWidth(custom);
  const bp = plan.breakpoints.find((b) => b.name === device) ?? plan.breakpoints[0];
  return bp ? oriented(bp, landscape).width : 390;
}

/** Anmerkungen sammeln, Vorschau des Sendetextes zeigen, an die verknüpfte Session schicken. */
function NotesPanel({ setId, title, session, screen, variant, width }: { setId: string; title: string; session: string | null; screen: MockupScreen; variant: string; width: number }) {
  const [notes, setNotes] = useState<MockupNote[]>([]);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const prompt = notesPrompt(setId, title, notes);

  const add = (): void => {
    setNotes((cur) => addNote(cur, { screenId: screen.id, screenTitle: screen.title, variant, width, text: draft }));
    setDraft("");
    setStatus("");
  };
  const send = (): void => {
    if (!session) return;
    setBusy(true);
    hubApi
      .steer(session, { kind: "prompt", text: prompt }, crypto.randomUUID())
      .then((ack) => {
        if (ack.ok === false) throw new Error(ack.detail ?? "abgelehnt");
        setNotes([]);
        setStatus(t("mockups.notes_sent"));
      })
      .catch((e: unknown) => setStatus(t("mockups.notes_error", { error: message(e) })))
      .finally(() => setBusy(false));
  };
  const copy = (): void => {
    void navigator.clipboard?.writeText(prompt);
  };

  return (
    <section class="mk-notes" data-testid="mk-notes" aria-label={t("mockups.notes")}>
      <h3>{t("mockups.notes")}</h3>
      <textarea
        data-testid="mk-note-text"
        rows={2}
        maxLength={600}
        placeholder={t("mockups.note_placeholder")}
        value={draft}
        onInput={(e) => setDraft((e.currentTarget as HTMLTextAreaElement).value)}
      />
      <button type="button" class="mk-chip" data-testid="mk-note-add" disabled={!draft.trim()} onClick={add}>
        {t("mockups.note_add")}
      </button>
      {notes.length > 0 && (
        <>
          <ul class="mk-note-list">
            {notes.map((n, i) => (
              <li key={`${i}:${n.text}`} data-testid="mk-note">
                <span>
                  <em>{t("mockups.note_context", { screen: n.screenTitle, variant: n.variant.toUpperCase(), width: n.width })}</em> — {n.text}
                </span>
                <button type="button" class="mk-chip" aria-label={t("mockups.note_remove")} onClick={() => setNotes(notes.filter((_, k) => k !== i))}>
                  ×
                </button>
              </li>
            ))}
          </ul>
          <details open>
            <summary>{t("mockups.notes_preview")}</summary>
            <pre class="mk-prompt" data-testid="mk-note-preview">{prompt}</pre>
          </details>
          {session ? (
            <button type="button" class="mk-primary" data-testid="mk-note-send" disabled={busy} onClick={send}>
              {t("mockups.notes_send")}
            </button>
          ) : (
            <>
              <p class="mk-hint">{t("mockups.notes_no_session")}</p>
              <button type="button" class="mk-chip" onClick={copy}>
                {t("mockups.notes_copy")}
              </button>
            </>
          )}
        </>
      )}
      {status && (
        <p class="mk-note" role="status">
          {status}
        </p>
      )}
    </section>
  );
}
