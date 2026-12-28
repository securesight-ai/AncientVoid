

import { ApiContext } from "../application/api-context.ts";

import { remoteHost } from "../../../shared/session/host.ts";

import { type SessionAwareApi } from "../application/ports.ts";

import type { PopoutTarget as WindowTarget } from "../application/frame.ts";

import { usePcState } from "../application/use-pc-state.ts";

import { useSessionTailModel } from "../application/session-tail-model.ts";

import { SessionTailChrome } from "./SessionTailChrome.tsx";

import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


export function SessionTailView() {
  const sessionFrame = useSessionFrame();
  const m = useSessionTailModel();
  const { session, tile, api, showReply, activeTab, diff, diffErrorId } = m;
  const showVerlaufFilterBar = activeTab === "verlauf";
  const pc = usePcState(
    api,
    showReply && (!tile?.only || tile.only === "umgebung") ? session.id : null,
  );
  const openWindows = sessionFrame.useOpenWindows();
  const viewKind = tile && !tile.only ? sessionFrame.viewKindOfTab(activeTab) : null;
  const sessionHost = remoteHost(session.hostId);
  const viewTarget: WindowTarget | null = viewKind
    ? {
        kind: viewKind,
        sessionId: session.id,
        ...(sessionHost ? { hostId: sessionHost } : {}),
      }
    : null;
  const viewWindow = viewTarget ? sessionFrame.windowFor(openWindows, viewTarget) : null;
  const detach =
    !viewWindow && viewKind && viewTarget ? (
      <sessionFrame.DetachButton target={viewTarget} onDetached={() => m.menuDo(() => {})} label={sessionFrame.viewLabel[viewKind]} />
    ) : null;
  const diffWarning =
    diffErrorId === session.id ? (
      <p class="dim" role="status" aria-label={tSession("session.diff_state")}>
        {diff ? tSession("session.stale_loaded") : tSession("session.changes_load_failed")}
      </p>
    ) : null;

  return (
    <ApiContext.Provider value={api as SessionAwareApi}>
      <SessionTailChrome
        pc={pc}
        viewWindow={viewWindow}
        viewKind={viewKind}
        detach={detach}
        diffWarning={diffWarning}
        showVerlaufFilterBar={showVerlaufFilterBar}
      />
    </ApiContext.Provider>
  );
}
