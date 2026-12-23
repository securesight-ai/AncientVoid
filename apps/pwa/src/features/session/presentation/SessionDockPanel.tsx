
import { t } from "../../../shared/i18n/index.ts";

import { remoteHost } from "../../../shared/session/host.ts";

import { HandoverBar } from "./Handover.tsx";

import { SessionConfigure } from "./SessionConfigure.tsx";

import { QueueList } from "./QueueList.tsx";

import { QuickConfirm } from "./QuickConfirm.tsx";

import { SessionApprovals } from "./SessionApprovals.tsx";

import { Button, Chip } from "../../../shared/ui/index.ts";

import { FILTERS } from "../domain/event-filter.ts";

import { BoltGlyph, WaitGlyph } from "./DeliveryGlyphs.tsx";

import { useViewModel } from "./use-view-model.ts";

import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


export function SessionDockPanel(props: { showVerlaufFilterBar: boolean; pc: { open: boolean } }) {
  const sessionFrame = useSessionFrame();
  const v = useViewModel();
  const {
    session, tile, api, record, setRecord, refreshRecord, features, status,
    dockRef, controlsFolded, toggleControls, observerOnly, providerFailure,
    showReply, reply, setReply, replyBusy, replyError, replyAttachments, setReplyAttachments,
    midTurnInput, delivery, chooseDelivery, leaseHeld, online, adapterEnhance,
    adapterCommands, draft, sendText, sendReply, stop, promptVerlaufTick, queueTick,
    turnRunning, running, agentQuestion, filter, setFilter, activeTab, setActiveTab,
    turnModel, setTurnModel,
  } = v;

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

  return !tile?.only ? (
    <div class="dock-stack" ref={dockRef}>
      <div class="chat-dock-head">
        {(activeTab === "chat" || activeTab === "verlauf") && (
          <button type="button" class="chat-stream-toggle" data-testid="chat-stream-toggle"
            aria-label={tSession("session.show_stream")} title={tSession("session.show_stream")}
            aria-pressed={activeTab === "verlauf"}
            onClick={() => {
              const stream = activeTab === "chat";
              setFilter(stream ? "debuggen" : "lesen");
              setActiveTab(stream ? "verlauf" : "chat");
            }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {activeTab === "chat" && <path d="M4 3L20 21" />}
            </svg>
          </button>
        )}
        {activeTab === "chat" && (
          <button type="button" class="chat-stream-toggle" data-testid="chat-last-toggle"
            aria-label={tSession("session.fold_latest")} title={tSession("session.fold_latest")}
            aria-pressed={v.foldLatest} onClick={() => v.setFoldLatest(!v.foldLatest)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <path d={v.foldLatest ? "M6 9l6-6 6 6M6 15l6 6 6-6" : "M6 3l6 6 6-6M6 21l6-6 6 6"} />
            </svg>
          </button>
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
          {controlsFolded ? `▴ ${tSession("session.show_controls")}` : "▾"}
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
      <SessionApprovals sessionId={session.id} api={api} />
      {!modelOnly && !composerDa && configure}
      {controlsFolded && turnModel && (
        <div class="composer-actions" data-testid="turn-model-prepared">
          <span class="badge waiting">{tSession("session.turn_model_prepared", { model: turnModel })}</span>
          <Button onClick={() => setTurnModel("")}>{tSession("session.turn_model_clear")}</Button>
        </div>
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
            <QueueList sessionId={session.id} api={api} refreshKey={queueTick} working={turnRunning} steerable={midTurnInput} />
          )}
          {showReply && !draft.conflict && !reply.trim() && agentQuestion && (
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
                        {replyBusy ? t("common.loading_dots") : delivery === "now" ? tSession("session.steer_now") : tSession("session.queue_up")}
                      </Button>
                      {midTurnInput && (
                        <Chip
                          class="delivery-choice"
                          data-testid="delivery-toggle"
                          active={delivery === "now"}
                          aria-label={delivery === "now" ? tSession("session.delivery_steer_now") : tSession("session.delivery_wait")}
                          title={delivery === "now" ? tSession("session.steer_now_hint") : tSession("session.wait_hint")}
                          onClick={() => chooseDelivery(delivery === "now" ? "queue" : "now")}
                        >
                          {delivery === "now" ? <BoltGlyph /> : <WaitGlyph />}
                          {delivery === "now" ? "lenken" : tSession("session.at_turn_end")}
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
                          ? tSession("session.next")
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
          {FILTERS.filter((f) => f.id !== "lesen").map((f) => (
            <button key={f.id} class={`chip ${filter === f.id ? "active" : ""}`} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      )}
    </div>
  ) : null;
}
