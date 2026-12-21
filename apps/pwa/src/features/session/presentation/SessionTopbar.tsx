
import { t } from "../../../shared/i18n/index.ts";

import { remoteHost } from "../../../shared/session/host.ts";

import { TabIcon } from "./TabIcon.tsx";

import { projectName } from "../domain/project-name.ts";

import { StatusNote } from "./StatusNote.tsx";

import { WorkplaceBadge } from "./WorkplaceBadge.tsx";

import { useState } from "preact/hooks";

import { createPortal } from "preact/compat";

import { Button, Sheet } from "../../../shared/ui/index.ts";

import { fitSessionMenu } from "../application/fit-session-menu.ts";

import { LiveStatus } from "./LiveStatus.tsx";
import { SideMarks } from "./SideMarks.tsx";

import { SessionTitleControl } from "./SessionTitleControl.tsx";

import { SessionTabButtons } from "./SessionTabButtons.tsx";

import { useViewModel } from "./use-view-model.ts";

import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


export function SessionTopbar(props: { pc: { open: boolean } }) {
  const sessionFrame = useSessionFrame();
  const { LoopBadge, loopPaused } = sessionFrame.loops;
  const v = useViewModel();
  const {
    session, onNavigate, tile, mainSync, setMainSync, mainSyncBusy, setMainSyncBusy,
    mainSyncResult, setMainSyncResult, setMainSyncModalOpen, api,
    record, pinned, archived, setRenaming, setTitleDraft, setDeleteAsk, suggestingFocus,
    renaming, menuRef, menuDo, togglePin, toggleArchive, suggestFocus, setRecord,
    features, observerOnly, status, conn, pause, stop, loopView, shownModel, hostLabel, title,
  } = v;

  const [controls, setControls] = useState(false);
  const canControl = !tile?.only && !observerOnly && status !== "stopped";
  const actions = <>
    {features?.interrupt && (status === "working" || status === "starting" || status === "waiting_approval") && (
      <Button onClick={() => { setControls(false); void pause(); }}>{tSession("session.pause")}</Button>
    )}
    <Button onClick={() => { setControls(false); stop(); }} variant="danger" class="stop-btn">{tSession("session.stop")}</Button>
  </>;

  return (
    <div data-connection={conn} class={`topbar session-topbar${tile ? " tile-top" : ""}`}>
      <div class="session-top-actions">
        {tile?.head?.start}
        <Button
          aria-label={t("app.to_overview")}
          title={t("app.to_overview")}
          onClick={() => onNavigate("dashboard")}
          class="back-btn"
        >
          <TabIcon name="uebersicht" />
        </Button>
        <div class="session-top-main">
          <div class="session-top-titlerow">
            {record.handoverFrom && (
              <a
                href={sessionFrame.sessionHash(record.handoverFrom, remoteHost(record.hostId))}
                aria-label={tSession("session.lead_open_source")}
                data-tip={tSession("session.lead_open_source")}
              >
                <span class="session-handover-mark" title={t("session.handover_badge")}>↪</span>
              </a>
            )}
            <LiveStatus sessionId={session.id} status={status} />
            <SideMarks side={record.sideStatus} />
          </div>
          {!renaming && <SessionTitleControl />}
        </div>
        {canControl && (tile ? actions : (
          <Button class="session-controls" onClick={() => setControls(true)}>{tSession("session.control")}</Button>
        ))}
        {canControl && !tile && controls && createPortal(
          <Sheet open label={tSession("session.control")} onClose={() => setControls(false)}>{actions}</Sheet>,
          document.body,
        )}
        {!tile?.only && (
          <details
            class="session-menu"
            ref={menuRef}
            onToggle={(e) => fitSessionMenu(e.currentTarget)}
          >
            <summary aria-label={tSession("session.more_actions")} title={tSession("session.more_actions")}>
              ⋮
            </summary>
            <div class="session-menu-items">
              <div role="group" aria-label={t("common.session_cap")}>
                <strong>{t("common.session_cap")}</strong>
                <StatusNote sessionId={session.id} />
                {!tile && <sessionFrame.PhoneWindowMenuItem run={menuDo} />}
                <button
                  type="button"
                  onClick={() =>
                    menuDo(() => {
                      setTitleDraft(title ?? "");
                      setRenaming(true);
                    })
                  }
                >
                  {tSession("session.rename")}
                </button>
                <button
                  type="button"
                  disabled={suggestingFocus}
                  onClick={() =>
                    menuDo(() => {
                      void suggestFocus().then((updated: unknown) => {
                        if (updated) setRecord(updated);
                      });
                    })
                  }
                >
                  {tSession("session.suggest_focus")}
                </button>
                <button type="button" onClick={() => menuDo(() => void togglePin())}>
                  {pinned ? t("common.detach") : t("common.pin")}
                </button>
              </div>
              {mainSync && (
                <div class="mainsync-menu" data-testid="mainsync-menu" role="group" aria-label={tSession("session.main_group")}>
                  <strong>{tSession("session.main_group")}</strong>
                  <button
                    type="button"
                    disabled={mainSyncBusy}
                    onClick={() =>
                      void (async () => {
                        setMainSyncBusy(true);
                        setMainSyncResult(null);
                        try {
                          const check = await api.mainSyncCheck(session.id);
                          setMainSync(check);
                          setMainSyncResult(
                            check.behind === 0
                              ? tSession("session.up_to_date", { branch: check.branch })
                              : check.conflicts && check.conflicts.length > 0
                                ? tSession("session.conflict_in_session", {
                                    behind: check.behind,
                                    branch: check.branch,
                                    conflicts: check.conflicts.join(", "),
                                  })
                                : tSession("session.dry_run_clean", {
                                    behind: check.behind,
                                    branch: check.branch,
                                  }),
                          );
                        } catch {
                          setMainSyncResult(tSession("session.check_failed"));
                        } finally {
                          setMainSyncBusy(false);
                        }
                      })()
                    }
                  >
                    {tSession("session.check_main")}
                  </button>
                  <button
                    type="button"
                    disabled={
                      mainSyncBusy ||
                      (mainSync.behind === 0 &&
                        mainSync.conflicts === null &&
                        !mainSyncResult)
                    }
                    onClick={() =>
                      void (async () => {
                        setMainSyncBusy(true);
                        setMainSyncResult(null);
                        try {
                          const result = await api.mainSyncApply(session.id);
                          if (result.outcome === "applied")
                            setMainSyncResult(tSession("session.merged_into_main", { to: result.to }));
                          else if (result.outcome === "conflict")
                            setMainSyncResult(
                              tSession("session.conflict_nothing", {
                                files: (result.files ?? []).join(", "),
                              }),
                            );
                          else if (result.outcome === "failed")
                            setMainSyncResult(tSession("session.failed_reason", { reason: result.reason }));
                          else
                            setMainSyncResult(
                              tSession("session.skipped_detail", {
                                reason: result.reason,
                                detail: result.detail ? `: ${result.detail}` : "",
                              }),
                            );
                          setMainSync(await api.mainSyncCheck(session.id));
                        } catch {
                          setMainSyncResult(tSession("session.merge_failed"));
                        } finally {
                          setMainSyncBusy(false);
                        }
                      })()
                    }
                  >
                    {tSession("session.merge_main")}
                  </button>
                  <span class="dim mainsync-last">
                    {tSession("session.last_reconciled")}{" "}
                    {mainSync.lastSyncedAt
                      ? new Date(mainSync.lastSyncedAt).toLocaleTimeString()
                      : t("common.never")}
                  </span>
                  {mainSyncResult && (
                    <p class="dim mainsync-result" role="status" data-testid="mainsync-result">
                      {mainSyncResult}
                    </p>
                  )}
                </div>
              )}
              <div role="group" class="session-danger" aria-label={tSession("session.danger")}>
                <strong>{tSession("session.danger")}</strong>
                <button type="button" onClick={() => menuDo(() => void toggleArchive())}>
                  {archived ? t("common.unarchive") : t("common.archive_btn")}
                </button>
                <button type="button" class="danger" onClick={() => menuDo(() => setDeleteAsk(true))}>
                  {t("common.delete")}
                </button>
              </div>
            </div>
          </details>
        )}
        {conn !== "live" && <div class={`conn-dot ${conn}`} title={conn} />}
        {tile?.head?.end}
      </div>
      {renaming && <SessionTitleControl />}
      <div class="dim session-top-meta">
        {mainSync && mainSync.behind > 0 && (
          <>
            <button
              type="button"
              class="mainsync-badge"
              data-testid="mainsync-behind"
              title={tSession("session.main_sync_badge_action")}
              onClick={() => setMainSyncModalOpen(true)}
            >
              {mainSync.behind} {tSession("session.behind_main")}
            </button>
          </>
        )}
        <span>{projectName(session.project)}</span>
        {loopView ? (
          <LoopBadge adapter={session.adapter} view={loopView} parked={loopPaused(loopView, status)} />
        ) : (
          <span>{session.adapter}{shownModel ? ` · ${shownModel}` : ""}</span>
        )}
        <span>{hostLabel}</span>
        {session.controlMode !== "mirror" && (
          <>
            <WorkplaceBadge session={record} />
          </>
        )}
      </div>
      {!tile?.only && (
        <nav class={tile ? "subtabs-wrap tile-tabs" : "subtabs-wrap"} aria-label={tSession("session.views")}>
          <SessionTabButtons pc={props.pc} />
        </nav>
      )}
    </div>
  );
}
