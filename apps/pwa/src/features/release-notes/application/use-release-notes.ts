import { useEffect, useState } from "preact/hooks";
import type { ReleaseNotesDetail, ReleaseNotesListReport } from "@ancientvoid/contracts";
import { t } from "../../../shared/i18n/index.ts";
import { useReleaseNotesFrame } from "./frame-context.ts";

/** Release-Notes eines Projekts: Projektliste, Bericht und die lazy geladenen Details je Merge. */
export function useReleaseNotes(project: string | null) {
  const { api } = useReleaseNotesFrame();
  const [projects, setProjects] = useState<{ name: string; path: string }[]>([]);
  const [report, setReport] = useState<ReleaseNotesListReport | null>(null);
  const [error, setError] = useState("");
  /** mergeSha → Detail (lazy geladen) oder Fehlerzeile. */
  const [details, setDetails] = useState<Map<string, ReleaseNotesDetail | string>>(new Map());

  useEffect(() => {
    let alive = true;
    api
      .projects()
      .then((r) => alive && setProjects(r.projects.map((p) => ({ name: p.name, path: p.path }))))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [api]);

  useEffect(() => {
    if (!project) return;
    let alive = true;
    setReport(null);
    setError("");
    api
      .releaseNotes(`project=${encodeURIComponent(project)}`)
      .then((r) => alive && setReport(r))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      alive = false;
    };
  }, [api, project]);

  const loadDetail = (sha: string): void => {
    if (details.has(sha) || !project) return;
    setDetails((cur) => new Map(cur).set(sha, t("common.loading_short")));
    api
      .releaseNotesDetail(`project=${encodeURIComponent(project)}`, sha)
      .then((d) => setDetails((cur) => new Map(cur).set(sha, d)))
      .catch((e: unknown) =>
        setDetails((cur) => new Map(cur).set(sha, `Detail nicht ladbar: ${e instanceof Error ? e.message : String(e)}`)),
      );
  };

  return { projects, report, error, details, loadDetail };
}
