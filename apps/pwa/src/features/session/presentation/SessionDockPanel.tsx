
import { useState } from "preact/hooks";
import { t } from "../../../shared/i18n/index.ts";

import { remoteHost } from "../../../shared/session/host.ts";

import { HandoverBar } from "./Handover.tsx";

import { SessionConfigure } from "./SessionConfigure.tsx";

import { QueueList } from "./QueueList.tsx";

import { QuickConfirm } from "./QuickConfirm.tsx";
import { FollowUpChips } from "./FollowUpChips.tsx";

import { SessionApprovals } from "./SessionApprovals.tsx";

import { Button } from "../../../shared/ui/index.ts";





import { ChatLevelSwitch } from "./ChatLevelSwitch.tsx";

import { DeliveryGlyph, DeliverySwitch } from "./DeliveryGlyphs.tsx";
import { HeadIcon } from "./HeadIcon.tsx";

import { useViewModel } from "./use-view-model.ts";

import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";
import { useRestingDock } from "../application/use-resting-dock.ts";


export function SessionDockPanel(props: { showVerlaufFilterBar: boolean; pc: { open: boolean } }) {
  const [editing, setEditing] = useState(false);
  const sessionFrame = useSessionFrame();
  const v = useViewModel();
  const {
    session, tile, api, record, setRecord, refreshRecord, features, status,
    dockRef, controlsFolded, toggleControls, observerOnly, providerFailure,
    showReply, reply, setReply, replyBusy, replyError, replyAttachments, setReplyAttachments,
    midTurnInput, delivery, chooseDelivery, leaseHeld, online, adapterEnhance,
    adapterCommands, draft, sendText, sendReply, stop, promptVerlaufTick, queueRefresh, approvalsSeq, tailLive,
    turnRunning, running, agentQuestion, followUps, reviewDue, filter, setFilter, activeTab,
    chatLevel, setChatLevel, keepPlace,
    turnModel, setTurnModel,
  } = v;

  // BUG-0527: Ein Layoutwechsel unter dem ruhenden Zeiger darf das Dock nicht schließen.
  useRestingDock(dockRef);

  const modelOnly = features?.modelSwitch && !features.permissionModes?.length && features.turnModel !== "restart";
  const configure = !controlsFolded && !observerOnly && (
    <SessionConfigure
      session={record}
      features={features}
      api={api}
      onChanged={(patch: Record<string, unknown>) => setRecord((prev: Record<string, unknown>) => ({ ...prev, ...patch }))}
      turnModel={turnModel}
      onTurnModel={setTurnModel}
      online={online}
    />
  );

  // EPIC-P119 T119.2: steht der Composer, teilt sich die Steuerung eine Zeile mit dem Verlaufsknopf
  // (links die Wahlen, rechts „Verlauf“) — statt einer eigenen Zeile darunter. Ohne Composer bleibt sie, wo sie war.
  const composerDa = showReply;
  const sendLabel = replyBusy
    ? t("common.loading_dots")
    : running
      ? delivery === "now" ? tSession("session.steer_now") : tSession("session.queue_up")
      : status === "stopped" || status === "parked" ? tSession("session.next") : t("session.send");

  return !tile?.only ? (
    <div class="dock-stack" data-retract={showReply && !controlsFolded && !providerFailure && !agentQuestion && followUps.length === 0 && !reply && !replyAttachments.length ? "" : undefined} ref={dockRef}>
      <div class="chat-dock-head">
        {(activeTab === "chat" || activeTab === "verlauf") && (
          <ChatLevelSwitch
            level={chatLevel}
            onChange={(level) => {
              keepPlace();
              setChatLevel(level);
            }}
          />
        )}
        {modelOnly && !composerDa && configure}
        {/* BUG-0444: gefaltet ist dieser Balken der einzige Weg zurück zum Chatfeld — als
         * alleiniges ▴ in einer Symbolzeile (👁 ✕ ▴) hat ihn niemand auf einem Touch-Gerät
         * gefunden. Deshalb trägt er jetzt seinen Namen mit. */}
        <button
          class="dock-toggle"
          type="button"
          aria-label={controlsFolded ? tSession("session.show_controls") : tSession("session.hide_controls")}
          title={controlsFolded ? tSession("session.show_controls") : tSession("session.hide_controls")}
          aria-expanded={!controlsFolded}
          onClick={toggleControls}
        >
          <HeadIcon name="chevron" />
          {controlsFolded && tSession("session.show_controls")}
        </button>
      </div>
      {controlsFolded && observerOnly && status !== "stopped" && (
        <div class="composer-actions">
          <span class="observer-note">{tSession("session.observe_only")}</span>
          <Button onClick={() => void stop()}>{tSession("session.end_observation")}</Button>
        </div>
      )}
      {providerFailure && (
        <HandoverBar
          failure={providerFailure}
          session={record}
          api={api}
          onHandedOver={(created: { id: string }) => {
            location.hash = sessionFrame.sessionHash(created.id, remoteHost(session.hostId));
          }}
          onRepaired={refreshRecord}
        />
      )}
      <SessionApprovals sessionId={session.id} api={api} changeSeq={approvalsSeq} live={tailLive} />
      {!modelOnly && !composerDa && configure}
      {controlsFolded && turnModel && (
        <div class="composer-actions" data-testid="turn-model-prepared">
          <span class="badge waiting">{tSession("session.turn_model_prepared", { model: turnModel })}</span>
          <Button onClick={() => setTurnModel("")}>{tSession("session.turn_model_clear")}</Button>
        </div>
      )}
      {!controlsFolded && (showReply || status !== "stopped") && (
        <div
          class="dock-actions"
          data-editing={editing || undefined}
          onFocusIn={event => {
            if (event.target instanceof Element && event.target.matches(".composer-input")) setEditing(true);
          }}
          onFocusOut={event => {
            if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setEditing(false);
          }}
        >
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
                {draft.conflict.device ?? tSession("session.other_device")} {tSession("session.has_changed_draft")}{" "}
                <em>„{draft.conflict.text.slice(0, 160) || "(leer)"}"</em>
              </div>
              <div class="row">
                <Button onClick={draft.takeTheirs}>{tSession("session.accept_theirs")}</Button>
                <Button onClick={draft.keepMine} variant="primary">{tSession("session.keep_mine")}</Button>
              </div>
            </div>
          )}
          {showReply && (
            <QueueList sessionId={session.id} api={api} refresh={queueRefresh} working={turnRunning} steerable={midTurnInput} />
          )}
          {showReply && !draft.conflict && !reply.trim() && followUps.length > 0 && (
            <FollowUpChips suggestions={followUps} reviewDue={reviewDue} disabled={replyBusy || !online} onPick={(text: string) => void sendText(text)} />
          )}
          {showReply && !draft.conflict && !reply.trim() && agentQuestion && followUps.length === 0 && (
            <QuickConfirm disabled={replyBusy || !online} onAnswer={(text: string) => void sendText(text)} />
          )}
          {showReply && (
            <sessionFrame.composer.Composer
              value={reply}
              onChange={setReply}
              fieldId="reply"
              historyScope={session.id}
              historyTick={promptVerlaufTick}
              placeholder={tSession("session.answer_ph")}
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
              historyLead={configure}
              extraActions={
                <>
                  {running && midTurnInput && <DeliverySwitch now={delivery === "now"} onToggle={() => chooseDelivery(delivery === "now" ? "queue" : "now")} />}
                  <Button
                    icon
                    variant="primary"
                    class={`composer-send${replyBusy ? " busy" : ""}`}
                    aria-busy={replyBusy}
                    {...(running ? { "data-testid": delivery === "now" ? "send-now" : "send-queue" } : {})}
                    title={sendLabel}
                    onClick={() => void sendReply(false, running ? delivery === "queue" : undefined)}
                    disabled={replyBusy || !online || (!reply.trim() && replyAttachments.length === 0)}
                  >
                    <DeliveryGlyph name="senden" />
                    <span class="sr-only">{sendLabel}</span>
                  </Button>
                </>
              }
            />
          )}
          {!showReply && status !== "stopped" && (
            <div class="composer-actions">
              {observerOnly ? (
                <>
                  <span class="observer-note">{tSession("session.observe_only_multiline")}</span>
                  <Button onClick={stop}>{tSession("session.end_observation")}</Button>
                </>
              ) : null}
            </div>
          )}
        </div>
      )}
      {!controlsFolded && props.showVerlaufFilterBar && (
        <div class="filter-bar dock-filter-bar">
          <button type="button" class={`chip ${filter === "ueberwachen" ? "active" : ""}`}
            data-testid="hide-large-results" aria-pressed={filter === "ueberwachen"}
            onClick={() => setFilter(filter === "ueberwachen" ? "debuggen" : "ueberwachen")}>
            {tSession("session.hide_large")}
          </button>
        </div>
      )}
    </div>
  ) : null;
}
