import { Sheet } from "../../shared/ui/index.ts";
import type { SessionRecord } from "../api.ts";
import { t } from "../i18n.ts";
import { areaLabels } from "./AreaLinks.tsx";

export function SessionPicker({ sessions, onOpen, onClose }: {
  sessions: SessionRecord[] | null;
  onOpen: (session: SessionRecord) => void;
  onClose: () => void;
}) {
  const groups = new Map<string, SessionRecord[]>();
  for (const session of sessions ?? []) {
    if (session.archived) continue;
    const project = session.hostId ? `${session.hostId} · ${session.project}` : session.project;
    if (!groups.has(project)) groups.set(project, []);
    groups.get(project)!.push(session);
  }
  return <Sheet open label={areaLabels.sessions} onClose={onClose} class="session-picker">
    {!groups.size && <p>{sessions ? t("common.no_sessions") : t("common.loading")}</p>}
    {[...groups].map(([project, rows]) => <section key={project}>
      <h3>{project}</h3>
      {rows.map((row) => <button key={row.id} type="button" class="more-item" onClick={() => onOpen(row)}>
        <span>{row.title || row.id}</span><small>{row.adapter}</small>
      </button>)}
    </section>)}
  </Sheet>;
}
