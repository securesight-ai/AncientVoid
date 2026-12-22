import { t } from "../../../shared/i18n/index.ts";

import { remoteHost } from "../../../shared/session/host.ts";

import type { ComponentChildren } from "preact";

import { Button } from "../../../shared/ui/index.ts";

import { ChangesHead } from "./ChangesHead.tsx";

import { DiffReview } from "./DiffReview.tsx";

import { ReportPane } from "./ReportPane.tsx";

import { PcOpenNotice } from "./PcOpenNotice.tsx";

import { WorkspaceRuntimePane } from "./WorkspaceRuntimePane.tsx";

import { useViewModel } from "./use-view-model.ts";

import { SessionChatList } from "./SessionChatList.tsx";

import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";
import type { SessionViewKind } from "../application/frame.ts";


export function SessionTabPanels(props: {
  pc: { open: boolean };
  viewWindow: { id: string } | null | undefined;
  viewKind: SessionViewKind | null;
  detach: ComponentChildren;
  detachHead: ComponentChildren;
  diffWarning: ComponentChildren;
}) {
  const sessionFrame = useSessionFrame();
  const { GraphPane } = sessionFrame.graph;
  const { FileViewer } = sessionFrame.files;
  const v = useViewModel();
  const {
    session, tile, initialCode, activeTab, setActiveTab,
    setOpenFile, setOpenFileRendered, setGraphFull, openFile, openFileRendered,
    record, status, reportNumbersReal, diff, usage, liveContextFill, windowTokens,
    showChatTab, showDiffTab, jumpToSeq, adapterResume, workspacePossible, workspaceSeq,
    noChanges,
  } = v;
  const { viewWindow, viewKind, detach, detachHead, diffWarning } = props;
  const CodePane = sessionFrame.code.CodePane;
  const ForgePanel = sessionFrame.forge.ForgePanel;
  const SearchPane = sessionFrame.search.SearchPane;

  if (viewWindow && viewKind) {
    return (
      <div class="ui-empty detached-placeholder">
        <p>{sessionFrame.viewLabel[viewKind]} {tSession("session.runs_in_own_window")}</p>
        <div class="row">
          <Button onClick={() => sessionFrame.postWindowMessage({ type: "focus", id: viewWindow.id })}>
            {tSession("session.show_window")}
          </Button>
          <Button onClick={() => sessionFrame.postWindowMessage({ type: "recall", id: viewWindow.id })}>
            {t("common.unarchive")}
          </Button>
        </div>
      </div>
    );
  }
  if (activeTab === "bericht") {
    return (
      <>
        {detachHead}{diffWarning}
        <ReportPane record={record} createdAt={session.createdAt} status={status} numbersReal={reportNumbersReal} diff={diff} usage={usage} context={{ fill: liveContextFill, window: windowTokens }} />
      </>
    );
  }
  if (activeTab === "diff") {
    return (
      <>
        <ChangesHead diff={diff} record={record} status={status} detach={detach} />
        {diffWarning}
        {noChanges ? (
          <div class="ui-empty">
            <p>{tSession("session.nothing_changed_yet")}</p>
            <Button onClick={showChatTab}>{tSession("session.to_chat")}</Button>
          </div>
        ) : (
          <DiffReview diff={diff} session={session} />
        )}
        <section class="changes-report" aria-label={tSession("session.report")}>
          <h3 class="section-title">{tSession("session.report")}</h3>
          <ReportPane record={record} createdAt={session.createdAt} status={status} numbersReal={reportNumbersReal} diff={diff} usage={usage} context={{ fill: liveContextFill, window: windowTokens }} applyInHead />
        </section>
      </>
    );
  }
  if (activeTab === "forge") {
    return (
      <>
        {detachHead}
        <ForgePanel session={session} onOpenSession={(id: string) => { location.hash = sessionFrame.sessionHash(id, remoteHost(session.hostId)); }} />
      </>
    );
  }
  if (activeTab === "graph") {
    return (
      <>
        <div class="graph-pane-tools">
          <Button aria-label={tSession("session.graph_in_own_window")} title={t("session.in_own_window")} onClick={() => void sessionFrame.openPopout({ kind: "graph", sessionId: session.id, ...(remoteHost(session.hostId) ? { hostId: remoteHost(session.hostId)! } : {}) })}>
            {tSession("session.own_window")}
          </Button>
        </div>
        <GraphPane
          target={`session=${encodeURIComponent(session.id)}`}
          hostId={remoteHost(session.hostId) ?? null}
          onFullscreen={setGraphFull}
          onOpenFile={(path: string) => {
            if (sessionFrame.openContent({ sessionId: session.id, ...(remoteHost(session.hostId) ? { hostId: remoteHost(session.hostId)! } : {}), content: { kind: "session", tab: "datei", file: path } })) return;
            setOpenFile(path); setOpenFileRendered(false); setActiveTab("datei");
            if (matchMedia("(min-width: 700px)").matches) sessionFrame.shell.openLayer("files");
            location.hash = sessionFrame.fileHash(session.id, path, remoteHost(session.hostId));
          }}
        />
      </>
    );
  }
  if (activeTab === "git") {
    const { GitGraphPane } = sessionFrame.gitGraph;
    return (
      <GitGraphPane
        target={`session=${encodeURIComponent(session.id)}`}
        hostId={remoteHost(session.hostId) ?? null}
        sessionId={session.id}
        onOpenPath={(path: string, sha?: string) => sessionFrame.openFilesPath({ sessionId: session.id, path, hostId: remoteHost(session.hostId) ?? null, sha })}
      />
    );
  }
  if (activeTab === "datei") {
    return (
      <>
        {openFile && (
          <div class="graph-pane-tools">
            <Button aria-label={tSession("session.file_in_own_window")} title={t("session.in_own_window")} onClick={() => void sessionFrame.openPopout({ kind: "file", sessionId: session.id, path: openFile, ...(remoteHost(session.hostId) ? { hostId: remoteHost(session.hostId)! } : {}) })}>
              {tSession("session.own_window")}
            </Button>
          </div>
        )}
        {openFile ? (
          <FileViewer target={`session=${encodeURIComponent(session.id)}`} path={openFile} hostId={remoteHost(session.hostId) ?? null} sessionId={session.id} initialMode={openFileRendered ? "rendered" : undefined} />
        ) : (
          <CodePane active={tile?.active ?? true} sessionId={session.id} hostId={remoteHost(session.hostId) ?? null} onOpenDiff={showDiffTab} />
        )}
      </>
    );
  }
  if (activeTab === "suche") {
    return (
      <>
        {detachHead}
        <SearchPane project={session.project} sessionId={session.id} hostId={remoteHost(session.hostId) ?? null} onJumpToSeq={(seq: number) => void jumpToSeq(seq)} />
      </>
    );
  }
  if (activeTab === "code") {
    return (
      <>
        <div class="view-head">
          <Button aria-label={t("common.open_file_tree")} title={tSession("session.file_tree_shortcut")} onClick={() => sessionFrame.shell.openLayer("files")}>{t("session.file_tree")}</Button>
          {detach}
        </div>
        <CodePane active={tile?.active ?? true} sessionId={session.id} hostId={remoteHost(session.hostId) ?? null} {...(initialCode ? { initial: initialCode } : {})} onOpenDiff={showDiffTab} />
      </>
    );
  }
  if (activeTab === "umgebung") {
    return (
      <>
        {detachHead}
        <PcOpenNotice pc={props.pc} resume={adapterResume} />
        {(workspacePossible || !props.pc.open) && (
          <WorkspaceRuntimePane sessionId={session.id} refreshSeq={workspaceSeq} />
        )}
      </>
    );
  }
  return <SessionChatList />;
}
