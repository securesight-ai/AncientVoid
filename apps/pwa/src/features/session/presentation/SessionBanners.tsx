

import { useState } from "preact/hooks";

import { fmtDateTime } from "../../../shared/i18n/format.ts";

import { remoteHost } from "../../../shared/session/host.ts";

import { InterruptedBanner } from "./InterruptedBanner.tsx";

import { LeadBanner } from "./LeadBanner.tsx";

import { RecoveryHandover } from "./RecoveryHandover.tsx";

import { PinnedPrompt } from "./PinnedPrompt.tsx";

import { useViewModel } from "./use-view-model.ts";

import { tSession } from "../i18n.ts";
import { useSessionFrame } from "../application/frame-context.ts";


const entry = import.meta.env.VITE_AV_ENTRY_ORIGIN as string | undefined;

export function SessionBanners() {
  const sessionFrame = useSessionFrame();
  const { LoopPanel } = sessionFrame.loops;
  const [showEntry, setShowEntry] = useState(false);
  const v = useViewModel();
  const {
    session, api, events, status, setStatus, record, setRecord, setArchived,
    leaveArchived, stop, adapterResume, recoveryHandover, setRecoveryHandover,
    factoryLink, loopView, observerOnly, activeBackground, setReplyError,
    activeTab, lastPrompt, stickRef, awayRef, userInputAt, tailRef,
    chat, recoveredPrompt, shownModel,
  } = v;
  // viewWindow check for pinned prompt is done in scroll area; here show banners
  return (
    <>
      <LeadBanner />
      {entry && activeTab === "chat" && !observerOnly && !remoteHost(session.hostId) &&
        /^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/.test(entry) && entry !== location.origin && (
        <details onToggle={event => setShowEntry(event.currentTarget.open)}>
          <summary>{tSession("session.access_entry")}</summary>
          {showEntry && <iframe title={tSession("session.access_entry")} src={entry} loading="lazy"
            referrerPolicy="no-referrer" width="100%" height="210" />}
        </details>
      )}
      {factoryLink?.partner && (
        <div>
          {tSession("session.factory_dash")}{" "}
          {factoryLink.role === "driver" ? tSession("session.driver_chat") : tSession("session.observer_progress")} ·{" "}
          <a href={sessionFrame.sessionHash(factoryLink.partner, remoteHost(session.hostId))}>
            {factoryLink.role === "driver" ? tSession("session.open_progress") : tSession("session.open_driver_chat")}
          </a>
        </div>
      )}
      {(() => {
        // Poll aktualisiert `record` direkt; WS/`status` kann hinterherhinken
        // (T101.24-Bridge). Banner an beidem: Hub-Stand im Record gewinnt.
        const failed = record.status === "error" || (status === "error" && record.status !== "working" && record.status !== "idle");
        const interrupted =
          record.status === "interrupted" ||
          (status === "interrupted" && record.status !== "working" && record.status !== "idle" && record.status !== "starting" && record.status !== "stopped");
        if (!failed && !interrupted) return null;
        return (
        <InterruptedBanner
          failed={failed}
          events={events}
          since={record.updatedAt}
          nativeResume={adapterResume?.hub === true}
          autoResumeOnLimit={record.autoResumeOnLimit === true}
          onAutoResumeLimit={async (on: boolean) => {
            const updated = await api.setSessionMeta(session.id, { autoResumeOnLimit: on });
            setStatus(updated.status);
            setRecord(updated);
          }}
          onStop={async () => { await stop(); }}
          onHandover={() => setRecoveryHandover(true)}
          onResume={async (release) => {
            const ack = await api.resumeSession(session.id, release);
            if (!ack.ok) throw new Error(ack.detail ?? tSession("session.resume_failed"));
            const updated = await api.session(session.id);
            setStatus(updated.status);
            setRecord(updated);
          }}
          onArchive={async () => {
            const updated = await api.setArchived(session.id, true);
            setArchived(updated.archived === true);
            setStatus(updated.status);
            leaveArchived();
          }}
        />
        );
      })()}
      {recoveryHandover && (
        <RecoveryHandover
          session={record}
          api={api}
          onClose={() => setRecoveryHandover(false)}
          onHandedOver={(created: { id: string }) => {
            location.hash = sessionFrame.sessionHash(created.id, remoteHost(session.hostId));
          }}
        />
      )}
      {(status === "working" || status === "waiting_approval") && activeBackground.length > 0 && (
        <div class="dim">
          <p role="status">
            {tSession("session.background_work_active")} {activeBackground.length} {tSession("session.open_activity")}
            {activeBackground.length === 1 ? "" : "en"}
          </p>
          <ul aria-label={tSession("session.active_background_tasks")}>
            {activeBackground.map(({ id, label, startedAt }: { id: string; label: string; startedAt: string }) => (
              <li key={id}>
                {label} {tSession("session.since_dash")}{" "}
                <time dateTime={startedAt}>{fmtDateTime(startedAt, { dateStyle: "short", timeStyle: "short" })}</time>
              </li>
            ))}
          </ul>
        </div>
      )}
      {loopView && (
        <LoopPanel
          sessionId={session.id}
          adapter={session.adapter}
          view={loopView}
          sessionStatus={status}
          disabled={observerOnly || status === "stopped"}
          api={api}
          onError={setReplyError}
          factory={
            factoryLink?.role && factoryLink.partner
              ? { role: factoryLink.role, partner: factoryLink.partner }
              : null
          }
          hostId={remoteHost(session.hostId) ?? null}
        />
      )}
      {activeTab === "chat" && lastPrompt && (
        <PinnedPrompt
          event={lastPrompt}
          onJump={() => {
            stickRef.current = false;
            awayRef.current = true;
            userInputAt.current = Date.now();
            tailRef.current
              ?.querySelector(`[data-seq="${lastPrompt.seq}"]`)
              ?.scrollIntoView({ behavior: "auto", block: "start" });
          }}
        />
      )}
      {activeTab === "chat" && chat.failed && (
        <div class="chat-load-warning" role="status">
          {tSession("session.some_step_details_unloadable")}{" "}
          <button type="button" class="link-btn" onClick={chat.retry}>{tSession("session.reload")}</button>
        </div>
      )}
      {activeTab === "chat" && recoveredPrompt.failed && (
        <div class="chat-load-warning" role="status">
          {tSession("session.last_prompt_unloadable")}{" "}
          <button type="button" class="link-btn" onClick={recoveredPrompt.retry}>{tSession("session.reload")}</button>
        </div>
      )}
    </>
  );
}
