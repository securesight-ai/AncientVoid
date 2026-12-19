import { useEffect, useState } from "preact/hooks";
import type { MockupSetSummary, MockupWorktree } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { EmptyState } from "../../../shared/ui/index.ts";
import { useMockupsFrame } from "../application/frame-context.ts";
import { SESSION_TARGET_PREFIX, mockupTarget, targetFromHash } from "../domain/model.ts";
import { message } from "./message.ts";
import { worktreeLabel } from "./worktree-label.ts";
import { MockupViewer } from "./MockupViewer.tsx";
import { tMockups, tMockupsDynamic } from "../i18n.ts";

const REFRESH_MS = 30_000;

/**
 * EPIC-P99 (ADR-0144): Entwürfe — Wireframes und Mockups eines Projekts in Handy-, Tablet- und PC-Breite.
 * Liste der Sätze aus `docs/mockups/`, darunter der Betrachter mit echten Geräte-Breiten.
 */
export function MockupsPage() {
  const mockupsFrame = useMockupsFrame();
  const [project, setProject] = useState<string | null>(() => targetFromHash(location.hash) ?? mockupsFrame.device.loadProject());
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
    mockupsFrame.api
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
    mockupsFrame.api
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
      mockupsFrame.api
        .mockups(mockupTarget(source))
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
    mockupsFrame.device.saveProject(path);
    setOpen(null);
  };
  const label = (path: string): string => projects.find((p) => p.path === path)?.name ?? path;
  const opened = sets?.find((s) => s.id === open) ?? null;

  return (
    <section class="mk-page" data-testid="mockups-page" aria-label={t("mockups.title")}>
      <header class="mk-head">
        <h2>{t("mockups.title")}</h2>
        <label class="mk-project">
          <span>{tMockups("mockups.project")}</span>
          <select data-testid="mk-project" value={project ?? ""} onChange={(e) => choose((e.currentTarget as HTMLSelectElement).value || null)}>
            <option value="" disabled>
              {tMockups("mockups.choose_project_option")}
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
            <span>{tMockups("mockups.stand")}</span>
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

      {!project && <EmptyState icon="▤" text={tMockups("mockups.choose_project")} />}
      {project && cachedAt && (
        <p class="mk-hint" role="status" data-testid="mk-stale">
          {tMockups("mockups.stale", { time: new Date(cachedAt).toLocaleString("de-DE") })}
        </p>
      )}
      {project && error && <EmptyState icon="⚠" text={tMockups("mockups.load_error", { error })} />}
      {project && !error && !sets && <EmptyState icon="▤" text={tMockups("mockups.loading")} />}
      {project && sets && sets.length === 0 && <EmptyState icon="▤" text={tMockups("mockups.none")} />}
      {source && sets && opened && <MockupViewer project={source} summary={opened} onBack={() => setOpen(null)} />}
      {project && sets && sets.length > 0 && !opened && (
        <ul class="mk-list" data-testid="mk-list">
          {sets.map((s) => (
            <li key={s.id}>
              <button type="button" class="mk-card" data-testid="mockup-set" data-status={s.status} onClick={() => setOpen(s.id)}>
                <span class="mk-card-title">{s.title}</span>
                <span class="mk-card-meta">
                  <span class={`mk-badge mk-${s.status}`}>{tMockupsDynamic(`mockups.status_${s.status}`)}</span>
                  {s.status !== "single" && <span>{tMockups("mockups.screens", { count: s.screens })}</span>}
                  {s.status !== "single" && <span>{tMockups("mockups.variants", { count: s.variants })}</span>}
                  {s.status === "ok" && <span>{s.decided ? tMockups("mockups.decided") : tMockups("mockups.open_decision")}</span>}
                  {s.status !== "single" && <span>{s.floorFindings === null ? tMockups("mockups.not_verified") : tMockups("mockups.floor", { count: s.floorFindings })}</span>}
                </span>
                {s.problems.length > 0 && <span class="mk-problems">{s.problems.slice(0, 2).join(" · ")}</span>}
                {s.unknownFields.length > 0 && <span class="mk-unknown">{tMockups("mockups.unknown_fields", { fields: s.unknownFields.join(", ") })}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
