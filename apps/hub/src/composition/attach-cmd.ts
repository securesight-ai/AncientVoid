/**
 * Composition: `tmux attach`-Befehl und Provider-Öffnung je Session (aus route-context.ts gelöst, EPIC-P106 T106.67).
 *
 * Nutzerwunsch (2026-09-19): „dieselbe Session auf dem Handy und im Desktop-Terminal“. Der Panename ist
 * deterministisch (Session-Id), also braucht es keine Durchleitung durch SessionHandle/Adapter. Der
 * attach-Befehl erscheint nur für eine wirklich laufende Session auf einem wirklich tmux-gestützten Hub — eine
 * beendete Session hat keinen Pane mehr, ein `process`-Runner hat nie einen. Seit ADR-0013 heißt `working`
 * wirklich „ein Zug läuft“.
 */
import { DEFAULT_HOST_ID, type SessionRecord } from "@ancientvoid/contracts";
import { TMUX_PREFIX } from "@ancientvoid/workers";
import { nativeOpenCommand } from "../features/harness/application/api.ts";
import type { SessionContext } from "../shared/session/index.ts";

export interface AttachCmdInput {
  sessionCtx: Pick<SessionContext, "workdirOf" | "hasLiveWorker">;
  hostId?: string | undefined;
  workerRunnerKind?: string | undefined;
}

export function wireAttachCmd({ sessionCtx, hostId = DEFAULT_HOST_ID, workerRunnerKind }: AttachCmdInput) {
  return async function withAttachCmd<T extends SessionRecord>(
    session: T,
  ): Promise<T & { attachCmd?: string; openCmd?: string; worktree?: { path: string; branch: string } }> {
    // T5.5: dieselbe Provider-Session in der eigenen Terminal-UI öffnen — nur solange hier kein Zug läuft,
    // damit Hub und Terminal nie gleichzeitig schreiben.
    const idle = session.status !== "working" && session.status !== "starting";
    const workdir = sessionCtx.workdirOf(session.id);
    const openCmd = idle ? nativeOpenCommand(session.adapter, session.nativeSessionId, workdir ?? session.project) : null;
    // Wo die Dateien der Session wirklich liegen — ihr eigener Worktree, nicht der Projekt-Checkout im Editor.
    const worktree =
      session.worktreeSha !== null && workdir && workdir !== session.project
        ? { path: workdir, branch: `ancientvoid/${session.id}` }
        : null;
    // ADR-0017: jede Session dieses Hubs trägt dessen Host-Id.
    const withOpen = { ...session, hostId, ...(openCmd ? { openCmd } : {}), ...(worktree ? { worktree } : {}) };
    if (workerRunnerKind !== "tmux" || session.status !== "working") return withOpen;
    if (!(await sessionCtx.hasLiveWorker(session.id))) return withOpen;
    return { ...withOpen, attachCmd: `tmux attach -t ${TMUX_PREFIX}${session.id}` };
  };
}
