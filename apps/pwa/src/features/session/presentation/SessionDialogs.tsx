

import { stripChatStyleMarker } from "@ancientvoid/contracts";
import { InitialPrompt } from "./InitialPrompt.tsx";
import { t } from "../../../shared/i18n/index.ts";
import { projectName } from "../domain/project-name.ts";
import { ConfirmDialog, Modal } from "../../../shared/ui/index.ts";
import { MainSyncModal } from "./MainSyncModal.tsx";
import { useViewModel } from "./use-view-model.ts";
import { tSession } from "../i18n.ts";

export function SessionDialogs() {
  const v = useViewModel();
  const {
    session, api, record, deleteSession, title, titleModalOpen, setTitleModalOpen,
    mainSync, mainSyncModalOpen, setMainSyncModalOpen, refreshMainSync,
    deleteAsk, setDeleteAsk, leaveArchived, setReplyError,
    isLoop, harnessLabel, modelLabel, shownModel, loopView, hostLabel, quota,
  } = v;
  const origin = record.originIntent ? stripChatStyleMarker(record.originIntent) : null;
  return (
    <>
      <Modal
        open={titleModalOpen}
        onClose={() => setTitleModalOpen(false)}
        label={tSession("session.title_modal_label")}
        title={tSession("session.title_modal_label")}
        testid="session-title-modal"
      >
        <p class="session-title-modal-text">{title ?? projectName(session.project)}</p>
        {origin && (
          <p class="ui-modal-text">{t("session.origin_intent", { text: origin })}</p>
        )}
        {titleModalOpen && <InitialPrompt key={session.id} api={api} id={session.id} lastSeq={record.lastSeq} />}
        <dl class="kv-list session-title-details">
          {[
            [t("status.harness"), isLoop ? harnessLabel : `${record.adapter} · ${harnessLabel}`],
            [t("common.model"), isLoop && !modelLabel ? tSession("session.no_report") : shownModel],
            [t("loops.loop"), isLoop ? record.adapter.slice("loop:".length) : t("loops.no_loop")],
            ...(loopView
              ? [
                  [t("loops.mode"), loopView.mode ?? tSession("session.no_report")],
                  ...(loopView.line ? [[tSession("session.details_line"), loopView.line]] : []),
                ]
              : []),
            ...(record.permissionMode || !isLoop
              ? [[tSession("session.details_permission"), record.permissionMode ?? tSession("session.no_report")]]
              : []),
            [tSession("session.details_control"), record.controlMode],
            [tSession("session.quota_adapter_wide"), quota.level === "none" ? tSession("session.no_report") : quota.text],
            [t("common.host"), hostLabel],
          ].map(([label, value]) => (
            <div class="kv-row" key={label as string}>
              <dt class="k">{label}</dt>
              <dd class="v">{value}</dd>
            </div>
          ))}
        </dl>
      </Modal>
      <MainSyncModal
        open={mainSyncModalOpen}
        onClose={() => setMainSyncModalOpen(false)}
        api={api}
        sessionId={session.id}
        initial={mainSync}
        onDone={() => void refreshMainSync()}
      />
      <ConfirmDialog
        open={deleteAsk}
        onClose={() => setDeleteAsk(false)}
        onConfirm={() => {
          setDeleteAsk(false);
          deleteSession();
        }}
        title={t("common.delete")}
        body={tSession("session.delete_forever_q")}
        danger
        confirmLabel={t("common.delete")}
      />
    </>
  );
}
