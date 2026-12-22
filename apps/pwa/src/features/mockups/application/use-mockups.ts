import { useEffect, useState } from "preact/hooks";
import type { ComponentSearchResult, DesignPlan, MockupSetSummary, MockupWorktree } from "@ancientvoid/contracts";
import { useMockupsFrame } from "./frame-context.ts";
import { message } from "./message.ts";
import { tMockups } from "../i18n.ts";
import { mockupTarget, readCheckReport } from "../domain/model.ts";
import type { CheckReport } from "../domain/model.ts";

const REFRESH_MS = 30_000;

/** Die Projekte für die Auswahl der Entwürfe-Seite. */
export function useMockupProjects(): { name: string; path: string }[] {
  const { api } = useMockupsFrame();
  const [projects, setProjects] = useState<{ name: string; path: string }[]>([]);
  useEffect(() => {
    let alive = true;
    api
      .projects()
      .then((r) => alive && setProjects(r.projects.map((p) => ({ name: p.name, path: p.path }))))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return projects;
}

/** Stände des Projekts (Haupt-Checkout + Worktrees mit Entwürfen); leer, solange das Ziel eine Session ist. */
export function useMockupWorktrees(project: string | null, sessionPrefix: string, onReset: () => void): MockupWorktree[] {
  const { api } = useMockupsFrame();
  const [worktrees, setWorktrees] = useState<MockupWorktree[]>([]);
  useEffect(() => {
    onReset();
    setWorktrees([]);
    if (!project || project.startsWith(sessionPrefix)) return;
    let alive = true;
    api
      .mockupWorktrees(project)
      .then((r) => alive && setWorktrees(r.worktrees))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [project]);
  return worktrees;
}

/** Die Sätze des gewählten Standes, alle 30 s frisch. `cachedAt` ist gesetzt, wenn der Service Worker die
 * gespeicherte Liste liefert (K10). */
export function useMockupSets(source: string | null) {
  const { api } = useMockupsFrame();
  const [sets, setSets] = useState<MockupSetSummary[] | null>(null);
  const [error, setError] = useState("");
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  useEffect(() => {
    if (!source) return;
    let alive = true;
    const load = (): void => {
      api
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
  return { sets, error, cachedAt };
}

/** Plan und Prüfbericht eines Satzes. `onLoaded` läuft bei jedem Laden mit dem Plan (erster Screen setzen). */
export function useMockupSet(
  project: string,
  summary: MockupSetSummary,
  reload: number,
  onLoaded: (plan: DesignPlan | null) => void,
) {
  const { api } = useMockupsFrame();
  const [plan, setPlan] = useState<DesignPlan | null>(null);
  const [report, setReport] = useState<CheckReport | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (summary.status === "single") return;
    let alive = true;
    api
      .mockup(summary.id, mockupTarget(project))
      .then(({ data: r }) => {
        if (!alive) return;
        setPlan(r.plan);
        setReport(readCheckReport(r.report));
        setProblem("");
        onLoaded(r.plan);
      })
      .catch((e: unknown) => alive && setProblem(message(e)));
    return () => {
      alive = false;
    };
  }, [project, summary.id, summary.status, summary.updatedAt, reload]);
  return { plan, report, problem };
}

/** Die gewählte Variante eines Screens als Entscheidung festhalten; `note` trägt Erfolg oder Ablehnung,
 * `onSaved` läuft nach dem Speichern (die Ansicht lädt den Satz neu). */
export function useMockupDecide(onSaved: () => void) {
  const { api } = useMockupsFrame();
  const [note, setNote] = useState("");
  const decide = (setId: string, project: string, screenId: string, variant: string): void => {
    setNote("");
    api
      .mockupDecide(setId, mockupTarget(project), { variants: { [screenId]: variant } })
      .then(() => {
        setNote(tMockups("mockups.decide_saved"));
        onSaved();
      })
      .catch((e: unknown) => setNote(tMockups("mockups.decide_error", { error: message(e) })));
  };
  return { note, decide };
}

/** Komponentensuche eines Projekts. */
export function useComponentSearch(project: string) {
  const { api } = useMockupsFrame();
  const [res, setRes] = useState<ComponentSearchResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const search = (text: string): void => {
    setBusy(true);
    setError("");
    api
      .mockupComponents(mockupTarget(project), text)
      .then((r) => setRes(r))
      .catch((err: unknown) => setError(message(err)))
      .finally(() => setBusy(false));
  };
  return { res, error, busy, search };
}

/** Rendert einen Screen auf dem Hub; `cachedAt` gesetzt, wenn die gespeicherte Fassung kommt. */
export function useMockupRender(setId: string, project: string, path: string) {
  const { api } = useMockupsFrame();
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [unresolved, setUnresolved] = useState(0);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setHtml(null);
    setError("");
    api
      .mockupRender(setId, mockupTarget(project), path)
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
  }, [project, setId, path]);
  return { html, error, unresolved, cachedAt };
}
