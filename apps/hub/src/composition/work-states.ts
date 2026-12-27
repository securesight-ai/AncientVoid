/**
 * EPIC-P123 T123.2 / ADR-0160: Composition-Bindung des Arbeitsstands. Die Liste liest aus dem Speicher;
 * gemessen wird im Hintergrund mit Git aus workspace — höchstens zwei gleichzeitig, je Session alle 30 s.
 * Der Hauptzweig kommt aus den Main-Sync-Einstellungen; ohne Einrichtung gilt der Name „main“.
 */
import { MAIN_SYNC_DEFAULTS, WORK_STATE_NOT_MEASURED, type WorkState } from "@ancientvoid/contracts";
import type { SessionsApi } from "../features/sessions/application/api.ts";
import { failedWorkState, SessionSampler } from "../features/sessions/index.ts";
import { resolveMainBranch, WorkStateEngine, type WorkspaceFeature } from "../features/workspace/index.ts";

export function wireWorkStates(deps: { sessions: SessionsApi; workspace: WorkspaceFeature }): SessionSampler<WorkState> {
  const { io } = deps.workspace;
  const settingsOf = deps.workspace.api.mainSync?.resolver() ?? (() => MAIN_SYNC_DEFAULTS);
  const engine = new WorkStateEngine({ io });
  return new SessionSampler({
    initial: WORK_STATE_NOT_MEASURED,
    failed: failedWorkState,
    sessions: () => deps.sessions.list(),
    workdirOf: (sessionId) => deps.sessions.workdirOf(sessionId),
    measure: async (record) => {
      const workdir = deps.sessions.workdirOf(record.id) ?? record.project;
      // Der Hauptzweig ist nicht auflösbar (kein Git, kein Fern): Dann bleibt die Zählung offen, der Rest wird gemessen.
      const mainBranch = await resolveMainBranch(workdir, settingsOf(record.project), io).catch(() => null);
      return engine.measure({ workdir, mainBranch, sessionBase: record.worktreeSha });
    },
  });
}
