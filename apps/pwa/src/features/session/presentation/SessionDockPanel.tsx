
import { t } from "../../../shared/i18n/index.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { sessionHash } from "../application/frame.ts";
import { HandoverBar } from "./Handover.tsx";

import { Composer } from "../application/composer-facade.ts";
import { SessionConfigure } from "./SessionConfigure.tsx";
import { QueueList } from "./QueueList.tsx";
import { QuickConfirm } from "./QuickConfirm.tsx";
import { SessionApprovals } from "./SessionApprovals.tsx";
import { Button, Chip } from "../../../shared/ui/index.ts";
import { FILTERS } from "../domain/event-filter.ts";
import { BoltGlyph, WaitGlyph } from "./DeliveryGlyphs.tsx";
import { SessionTabButtons } from "./SessionTabButtons.tsx";
import { useViewModel } from "./use-view-model.ts";

export function SessionDockPanel(props: { showVerlaufFilterBar: boolean; pc: { open: boolean } }) {
  const v = useViewModel();
  const {
    session, tile, api, record, setRecord, features, status, setStatus,
    dockRef, controlsFolded, toggleControls, observerOnly, providerFailure,
    showReply, reply, setReply, replyBusy, replyError, replyAttachments, setReplyAttachments,
    midTurnInput, delivery, chooseDelivery, leaseHeld, online, adapterEnhance,
    adapterCommands, draft, sendText, sendReply, stop, promptVerlaufTick, queueTick,
    turnRunning, running, agentQuestion, filter, setFilter,
  } = v;

  return !tile?.only ? (
    <div class="dock-stack" ref={dockRef}>
      <button
        class="dock-toggle"
        type="button"
        aria-label={controlsFolded ? t("session.show_controls") : t("session.hide_controls")}
        title={controlsFolded ? t("session.show_controls") : t("session.hide_controls")}
        aria-expanded={!controlsFolded}
        onClick={toggleControls}
      >
        {controlsFolded ? "▴" : "▾"}
      </button>
      {controlsFolded && observerOnly && status !== "stopped" && (
        <div class="composer-actions">
          <span class="observer-note">{t("session.observe_only")}</span>
          <Button onClick={() => void stop()}>{t("session.end_observation")}</Button>
        </div>
      )}
      {providerFailure && (
        <HandoverBar
          failure={providerFailure}
          session={record}
          api={api}
          onHandedOver={(created: { id: string }) => {
            location.hash = sessionHash(created.id, remoteHost(session.hostId));
          }}
          onRepaired={async () => {
            const updated = await api.session(session.id);
            setStatus(updated.status);
            setRecord(updated);
          }}
        />
      )}
      <SessionApprovals sessionId={session.id} api={api} />
      {!controlsFolded && !observerOnly && (
        <SessionConfigure
          session={record}
          features={features}
          api={api}
          onChanged={(patch: Record<string, unknown>) => setRecord((prev: Record<string, unknown>) => ({ ...prev, ...patch }))}
        />
      )}
      {!controlsFolded && (showReply || status !== "stopped") && (
        <div class="dock-actions">
          {replyError && (
            <div class="reply-error">
              {replyError}
              {leaseHeld && (
                <Button onClick={() => void sendReply(true)} disabled={replyBusy}>{t("common.apply")}</Button>
              )}
              {!leaseHeld && online && (reply.trim() || replyAttachments.length > 0) && (
                <Button onClick={() => void sendReply()} disabled={replyBusy}>{t("common.retry")}</Button>
              )}
            </div>
          )}
          {showReply && draft.conflict && (
            <div class="draft-conflict" role="alert">
              <div>
                {draft.conflict.device ?? t("session.other_device")} {t("session.has_changed_draft")}{" "}
                <em>„{draft.conflict.text.slice(0, 160) || "(leer)"}"</em>
              </div>
              <div class="row">
                <Button onClick={draft.takeTheirs}>{t("session.accept_theirs")}</Button>
                <Button onClick={draft.keepMine} variant="primary">{t("session.keep_mine")}</Button>
              </div>
            </div>
          )}
          {showReply && (
            <QueueList sessionId={session.id} api={api} refreshKey={queueTick} working={turnRunning} steerable={midTurnInput} />
          )}
          {showReply && !draft.conflict && !reply.trim() && agentQuestion && (
            <QuickConfirm disabled={replyBusy || !online} onAnswer={(text: string) => void sendText(text)} />
          )}
          {showReply && (
            <Composer
              value={reply}
              onChange={setReply}
              fieldId="reply"
              historyScope={session.id}
              historyTick={promptVerlaufTick}
              placeholder={t("session.answer_ph")}
              disabled={replyBusy}
              adapter={session.adapter}
              project={session.project}
              adapterEnhance={adapterEnhance}
              commands={adapterCommands}
              commandScope="steer"
              onSubmit={
                !replyBusy && online && (reply.trim() || replyAttachments.length > 0)
                  ? () => void sendReply(false, running ? delivery === "queue" : undefined)
                  : undefined
              }
              attachments={replyAttachments}
              onAttachmentsChange={setReplyAttachments}
              hostId={session.hostId}
              sourceTarget={session.id}
              extraActions={
                <>
                  {running ? (
                    <div class="composer-delivery">
                      <Button
                        aria-busy={replyBusy}
                        data-testid={delivery === "now" ? "send-now" : "send-queue"}
                        onClick={() => void sendReply(false, delivery === "queue")}
                        disabled={replyBusy || !online || (!reply.trim() && replyAttachments.length === 0)}
                        variant="primary"
                        class={replyBusy ? "busy" : undefined}
                      >
                        {replyBusy ? t("common.loading_dots") : delivery === "now" ? t("session.steer_now") : t("session.queue_up")}
                      </Button>
                      {midTurnInput && (
                        <Chip
                          class="delivery-choice"
                          data-testid="delivery-toggle"
                          active={delivery === "now"}
                          aria-label={delivery === "now" ? t("session.delivery_steer_now") : t("session.delivery_wait")}
                          title={delivery === "now" ? t("session.steer_now_hint") : t("session.wait_hint")}
                          onClick={() => chooseDelivery(delivery === "now" ? "queue" : "now")}
                        >
                          {delivery === "now" ? <BoltGlyph /> : <WaitGlyph />}
                          {delivery === "now" ? "lenken" : t("session.at_turn_end")}
                        </Chip>
                      )}
                    </div>
                  ) : (
                    <Button
                      aria-busy={replyBusy}
                      onClick={() => void sendReply()}
                      disabled={replyBusy || !online || (!reply.trim() && replyAttachments.length === 0)}
                      variant="primary"
                      class={replyBusy ? "busy" : undefined}
                    >
                      {replyBusy
                        ? t("common.loading_dots")
                        : status === "stopped" || status === "parked"
                          ? t("session.next")
                          : t("session.send")}
                    </Button>
                  )}
                </>
              }
            />
          )}
          {!showReply && status !== "stopped" && (
            <div class="composer-actions">
              {observerOnly ? (
                <>
                  <span class="observer-note">{t("session.observe_only_multiline")}</span>
                  <Button onClick={stop}>{t("session.end_observation")}</Button>
                </>
              ) : null}
            </div>
          )}
        </div>
      )}
      {!controlsFolded && props.showVerlaufFilterBar && (
        <div class="filter-bar dock-filter-bar">
          {FILTERS.filter((f) => f.id !== "lesen").map((f) => (
            <button key={f.id} class={`chip ${filter === f.id ? "active" : ""}`} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      )}
      {!tile && (
        <nav class="subtabs-wrap" aria-label={t("session.views")}>
          <SessionTabButtons pc={props.pc} />
        </nav>
      )}
    </div>
  ) : null;
}
