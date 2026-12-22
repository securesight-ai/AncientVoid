import { ProgressFilePath, type ProgressFileProjects, type SessionRulesView } from "@ancientvoid/contracts";
import { useEffect, useState } from "preact/hooks";
import { tSettings } from "../i18n.ts";
import { useSettingsFrame } from "./frame-context.ts";

export interface SessionRulesMessage {
  ok: boolean;
  text: string;
}

/** EPIC-P114 T114.5 / ADR-0153: Sitzungsregeln lesen, Fortschrittsdatei je Projekt speichern. */
export function useSessionRules() {
  const settingsFrame = useSettingsFrame();
  const [view, setView] = useState<SessionRulesView | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<SessionRulesMessage | null>(null);

  useEffect(() => {
    settingsFrame.api.sessionRules().then(setView).catch(() => setUnreachable(true));
    settingsFrame.api
      .projects()
      .then((p) => setNames(Object.fromEntries(p.projects.map((x) => [x.path, x.name]))))
      .catch(() => setNames({}));
  }, []);

  const save = async (projects: ProgressFileProjects) => {
    // Die Regel für den Dateinamen stammt aus dem Vertrag, derselben Stelle wie im Hub.
    const broken = Object.values(projects).find((entry) => !ProgressFilePath.safeParse(entry.path).success);
    if (broken) {
      setMessage({ ok: false, text: tSettings("settings.progress_file_invalid", { path: broken.path }) });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      setView(await settingsFrame.api.saveSessionRules({ projects }));
      setMessage({ ok: true, text: tSettings("settings.session_rules_saved") });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : tSettings("settings.settings.error") });
    } finally {
      setBusy(false);
    }
  };

  return { view, setView, unreachable, names, busy, message, save };
}
