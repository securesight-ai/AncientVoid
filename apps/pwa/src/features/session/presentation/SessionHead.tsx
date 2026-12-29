import type { ComponentChildren } from "preact";
import { useCallback, useEffect, useState } from "preact/hooks";
import { planCounts, stripChatStyleMarker, type UsageWindow } from "@ancientvoid/contracts";
import { fmtDateTime, fmtNumber, fmtTime } from "../../../shared/i18n/format.ts";
import { t } from "../../../shared/i18n/index.ts";
import { remoteHost } from "../../../shared/session/host.ts";
import { Button } from "../../../shared/ui/index.ts";
import { useHubStatus, useSessionFrame } from "../application/frame-context.ts";
import { ago } from "../domain/ago.ts";
import { contextTight, headState, liveActivity } from "../domain/head-state.ts";
import { projectName } from "../domain/project-name.ts";
import { statusLabel } from "../domain/status-label.ts";
import { tSession } from "../i18n.ts";
import { HeadAction, HeadActions, HeadBar, HeadFact, HeadMeter, HeadPlan } from "./HeadBar.tsx";
import { estimateText, formatMinutes } from "./run-progress-text.ts";
import { SessionTabButtons } from "./SessionTabButtons.tsx";
import { SessionTitleControl } from "./SessionTitleControl.tsx";
import { SideStoryList } from "./SideStories.tsx";
import { StatusNote } from "./StatusNote.tsx";
import { statusLineParts } from "./StatusLine.tsx";
import { useViewModel } from "./use-view-model.ts";
import { WorkplaceBadge } from "./WorkplaceBadge.tsx";

/** Der Kopf der Session-Ansicht. Alles, was früher in neun Zeilen stand, ist hier: das Wichtige in der Zeile, der Rest aufgeklappt. */
export function SessionHead(props: { detach: ComponentChildren; pc: { open: boolean } }) {
  const sessionFrame = useSessionFrame();
  const hub = useHubStatus();
  const v = useViewModel();
  const {
    session, record, tile, status, conn, title, plan, checkpoint, progress, features, observerOnly, pause, stop, resumeFromHead, adapterResume,
    sendText, onNavigate, renaming, liveContextFill, windowTokens, quota, providerFailure, estimate, activeBackground, onlyBackground,
  } = v;
  const [open, setOpen] = useState(false);
  const [noteAsked, setNoteAsked] = useState(false);
  const toggle = useCallback((on: boolean) => { setOpen(on); if (!on) setNoteAsked(false); }, []);

  // „Notiz öffnen“ von der Karte oder per Befehl: Der Kopf klappt auf, die Notiz bekommt den Fokus.
  useEffect(() => {
    const ask = (): void => {
      if (!sessionFrame.device.takeOpenStatusNote(session.id)) return;
      setNoteAsked(true);
      setOpen(true);
    };
    ask();
    return sessionFrame.statusNotes.subscribeOpen(ask);
  }, [session.id]);

  const counts = plan ? planCounts(plan.tasks) : null;
  const left = counts ? counts.total - counts.done : 0;
  const since = record.lastActivity?.at ?? record.updatedAt ?? null;
  const state = headState({ status, since, open: left, failed: providerFailure != null });
  const pending = hub.approvals.find((one) => one.sessionId === session.id);
  const canControl = !tile?.only && !observerOnly && status !== "stopped";
  const canPause = canControl && features?.interrupt === true && ["working", "starting", "waiting_approval"].includes(status);
  const showApproval = (): void => {
    toggle(false);
    document.querySelector(tile ? `.tile:focus-within .session-approvals, .tile.focused .session-approvals` : ".session-approvals")?.querySelector<HTMLElement>("button, input, textarea")?.focus();
  };
  const resume = (): void => {
    if (status === "parked") sendText(tSession("session.head_continue_text"));
    else void resumeFromHead();
  };
  const action =
    state === "asks" ? { label: tSession("session.head_show_request"), run: showApproval }
    : canPause ? { label: tSession("session.pause"), run: () => void pause() }
    : canControl && (status === "parked" || (state === "error" && adapterResume?.hub === true)) ? { label: tSession("session.head_continue"), run: resume }
    : undefined;

  const now = plan?.tasks.find((task: { status: string }) => task.status === "in_progress")?.title;
  // Läuft nur noch etwas nebenher, ist das die Nachricht, nicht der letzte Satz des beendeten Zugs.
  const beside = !onlyBackground ? null
    : activeBackground.length === 1 ? tSession("session.head_background_one") : tSession("session.head_background", { n: activeBackground.length });
  const live =
    conn !== "live" && conn !== undefined && !v.online ? tSession("session.head_offline")
    : state === "asks" ? (pending?.summary ?? statusLabel(status))
    : state === "working" ? (beside ?? now ?? liveActivity(record.lastActivity) ?? statusLabel(status))
    : state === "error" && providerFailure ? providerFailure.title
    : state === "paused" || state === "error" || status === "stopped" ? statusLabel(status)
    : left > 0 ? tSession("session.head_ready_open", { n: left })
    : since ? tSession("session.head_done_since", { ago: ago(since) }) : statusLabel(status);

  const tight = contextTight(liveContextFill, windowTokens);
  const quotaTight = quota.level === "warn" || quota.level === "err";
  const hint = (tight !== null || quotaTight) && (
    <button class="head-hint" type="button" title={tSession("session.head_tight")} data-level={quota.level === "err" || (tight ?? 0) >= 90 ? "err" : "warn"} onClick={() => toggle(true)}>
      {tight !== null ? <><HeadMeter percent={tight} /><span class="is-long">{tSession("session.context_pct_short", { pct: tight })}</span><span class="is-short">{tight} %</span></> : quota.short}
    </button>
  );

  return (
    <>
      <HeadBar
        state={state}
        connection={conn}
        status={status}
        percent={counts?.percent ?? null}
        action={action}
        title={title ?? projectName(session.project)}
        live={live}
        count={state === "working" || state === "paused" ? (counts && counts.total > 0 ? { done: counts.done, total: counts.total } : null) : null}
        open={open}
        onOpen={toggle}
        back={tile ? undefined : { label: t("app.to_overview"), run: () => onNavigate("dashboard") }}
        start={tile?.head?.start}
        hint={hint}
        ask={state === "asks" && <Button class="head-ask-btn" onClick={showApproval}>{tSession("session.head_show_request")}</Button>}
        views={!tile?.only && <SessionTabButtons pc={props.pc} />}
        end={tile?.head?.end}
        lead={<>
          {canControl && (
            <div class="head-acts">
              {canPause && <Button onClick={() => { toggle(false); void pause(); }}>{tSession("session.pause")}</Button>}
              <Button class="stop-btn" onClick={() => { toggle(false); void stop(); }}>{tSession("session.stop")}</Button>
            </div>
          )}
          {progress && (progress.etaMs !== null || progress.elapsedMs >= 60_000) && (
            <p>{progress.etaMs !== null ? (progress.etaMs < 60_000 ? tSession("session.head_eta_soon") : tSession("session.head_eta", { eta: formatMinutes(progress.etaMs) })) : tSession("session.head_running", { elapsed: formatMinutes(progress.elapsedMs) })}</p>
          )}
          {progress && progress.etaMs === null && estimate?.state === "ok" && <p class="head-estimate">{estimateText(estimate, progress.elapsedMs)}</p>}
        </>}
      >
        {plan && counts && counts.total > 0 ? <HeadPlan tasks={plan.tasks} note={checkpoint?.note ? tSession("session.plan_checkpoint", { at: fmtDateTime(checkpoint.at) }) + ` · ${checkpoint.note}` : null} /> : <section class="head-plan"><h2>{tSession("session.head_tasks")}</h2><p class="dim">{tSession("session.head_no_plan")}</p></section>}
        <SessionFacts />
        {!tile?.only && <SessionHeadActions detach={props.detach} focusNote={noteAsked} close={() => toggle(false)} />}
      </HeadBar>
      {renaming && <div class="head-rename"><SessionTitleControl /></div>}
    </>
  );
}

const WINDOW: Partial<Record<string, "session.head_window_5h" | "session.head_window_7d">> = { five_hour: "session.head_window_5h", seven_day: "session.head_window_7d" };
/** Heute reicht die Uhrzeit, sonst gehört der Tag dazu. */
const resetAt = (iso: string): string => (new Date(iso).toDateString() === new Date().toDateString() ? fmtTime(iso) : fmtDateTime(iso, { weekday: "short", hour: "2-digit", minute: "2-digit" }));

function SessionFacts() {
  const sessionFrame = useSessionFrame();
  const { LoopBadge, loopPaused } = sessionFrame.loops;
  const { session, record, status, statusLine, quota, activeBackground, shownModel, hostLabel, loopView, mainSync, mainSyncBusy, mainSyncResult, checkMainSyncNow, applyMainSyncNow, setMainSyncModalOpen, quotaUsage } = useViewModel();
  const windows: UsageWindow[] = quotaUsage?.supported ? (quotaUsage.quota?.windows ?? []) : [];
  const parts = statusLineParts(statusLine);
  const { fill, windowTokens } = statusLine;
  const used = fill !== null && windowTokens ? Math.min(100, Math.round((fill / windowTokens) * 100)) : null;
  const running = (status === "working" || status === "waiting_approval") && activeBackground.length > 0;
  const stories = record.sideStatus?.stories ?? [];
  const source = record.handoverFrom && sessionFrame.getHubStatus().sessions.find((s) => s.id === record.handoverFrom && remoteHost(s.hostId) === remoteHost(record.hostId));
  return (
    <section class="head-facts" aria-label={tSession("session.head_glance")}>
      <h2>{tSession("session.head_glance")}</h2>
      <dl>
        {(used !== null || parts.contextTexts.length > 0) && (
          <HeadFact label={tSession("session.head_context")}>
            <span class="run-tokens">{used !== null ? tSession("session.head_context_used", { pct: used }) : parts.contextTexts.join(" · ")}</span>
            {used !== null && <HeadMeter percent={used} />}
            {used !== null && <small>{tSession("session.head_context_free", { free: fmtNumber(Math.max(0, windowTokens! - fill!)), window: fmtNumber(windowTokens!) })}</small>}
          </HeadFact>
        )}
        {quota.level !== "none" && <HeadFact label={tSession("session.head_quota")}>{windows.length > 0 ? windows.map((one) => (
          <span class={`run-quota ${one.utilization >= 0.9 ? "err" : ""}`} key={one.id}>
            {tSession("session.head_quota_free", { pct: Math.max(0, Math.round((1 - one.utilization) * 100)) })}
            <small>{tSession("session.head_quota_reset", { window: WINDOW[one.id] ? tSession(WINDOW[one.id]!) : one.id, at: resetAt(one.resetsAt) })}</small>
          </span>
        )) : <span class={`run-quota ${quota.level}`} title={quota.hint}>{quota.text}</span>}</HeadFact>}
        {(running || stories.length > 0) && (
          <HeadFact label={tSession("session.head_beside")}>
            {running && (
              <ul aria-label={tSession("session.active_background_tasks")}>
                {activeBackground.map(({ id, label, startedAt }: { id: string; label: string; startedAt: string }) => (
                  <li key={id}>{label}<small>{tSession("session.since_dash")} <time dateTime={startedAt}>{fmtTime(startedAt)}</time></small></li>
                ))}
              </ul>
            )}
            <SideStoryList stories={stories} />
          </HeadFact>
        )}
        <HeadFact label={tSession("session.head_works_with")}>
          {loopView ? <LoopBadge adapter={session.adapter} view={loopView} parked={loopPaused(loopView, status)} /> : `${session.adapter}${shownModel ? ` · ${shownModel}` : ""}`}
          <small>{projectName(session.project)} · {hostLabel}</small>
          {session.controlMode !== "mirror" && <WorkplaceBadge session={record} />}
        </HeadFact>
        {record.handoverFrom && (
          <HeadFact label={tSession("session.head_from")}>
            <a href={sessionFrame.sessionHash(record.handoverFrom, remoteHost(record.hostId))} aria-label={tSession("session.lead_open_source")}>{source ? (source.title ?? projectName(source.project)) : tSession("session.lead_open_source")}</a>
          </HeadFact>
        )}
        {mainSync && (
          <HeadFact label={tSession("session.head_state_of")}>
            <span class="head-sync" data-testid="mainsync-menu" role="group" aria-label={tSession("session.main_group")}>
              {mainSync.behind > 0 && <button type="button" class="mainsync-badge" data-testid="mainsync-behind" title={tSession("session.main_sync_badge_action")} onClick={() => setMainSyncModalOpen(true)}>{mainSync.behind} {tSession("session.behind_main")}</button>}
              <button type="button" disabled={mainSyncBusy} onClick={() => void checkMainSyncNow()}>{tSession("session.check_main")}</button>
              <button type="button" disabled={mainSyncBusy || (mainSync.behind === 0 && mainSync.conflicts === null && !mainSyncResult)} onClick={() => void applyMainSyncNow()}>{tSession("session.merge_main")}</button>
            </span>
            <small>{tSession("session.last_reconciled")} {mainSync.lastSyncedAt ? fmtDateTime(mainSync.lastSyncedAt) : t("common.never")}</small>
            {mainSyncResult && <small role="status" data-testid="mainsync-result">{mainSyncResult}</small>}
          </HeadFact>
        )}
        {(parts.tokenTexts.length > 0 || parts.outputLimit !== null) && (
          <HeadFact label={tSession("session.head_tokens")}><small>{[...parts.tokenTexts, ...(parts.outputLimit === null ? [] : [parts.outputLimit])].join(" · ")}</small></HeadFact>
        )}
      </dl>
    </section>
  );
}

function SessionHeadActions({ detach, focusNote, close }: { detach: ComponentChildren; focusNote: boolean; close: () => void }) {
  const sessionFrame = useSessionFrame();
  const { session, record, tile, title, pinned, archived, setTitleDraft, setRenaming, setTitleModalOpen, suggestingFocus, suggestFocus, setRecord, togglePin, toggleDone, toggleArchive, setDeleteAsk } = useViewModel();
  const then = (run: () => void) => (): void => { close(); run(); };
  const origin = record.originIntent ? stripChatStyleMarker(record.originIntent) : null;
  return (
    <div class="head-foot">
      <div class="head-about">
        <button type="button" class="head-origin" aria-haspopup="dialog" title={tSession("session.show_full_title")} onClick={then(() => setTitleModalOpen(true))}>
          <small>{origin ? tSession("session.head_origin") : tSession("session.head_details")}</small>
          <span>{origin ?? title ?? projectName(session.project)}</span>
        </button>
        <StatusNote sessionId={session.id} focus={focusNote} />
      </div>
      <HeadActions label={t("common.session_cap")}>
        <HeadAction icon="stift" label={tSession("session.rename")} onClick={then(() => { setTitleDraft(title ?? ""); setRenaming(true); })} />
        <HeadAction icon="idee" label={tSession("session.head_suggest")} title={tSession("session.suggest_focus")} disabled={suggestingFocus} onClick={then(() => void suggestFocus(setRecord))} />
        <HeadAction icon="nadel" label={pinned ? t("common.detach") : t("common.pin")} onClick={then(() => void togglePin())} />
        {!archived && <HeadAction icon="erledigt" label={record.doneAt ? t("common.undo_done") : t("common.mark_done")} data-testid="session-done-toggle" onClick={then(() => void toggleDone())} />}
        {detach}
        {tile?.head?.popout && <HeadAction icon="fenster" label={tSession("session.head_window")} title={t("common.open_in_window")} onClick={then(tile.head.popout)} />}
        {!tile && <sessionFrame.PhoneWindowMenuItem item={(label: string, run: () => void) => <HeadAction icon="fenster" label={label} onClick={then(run)} />} />}
        {sessionFrame.chatEntry?.((label: string, run: () => void) => <HeadAction icon="chat" label={label} onClick={then(run)} />)}
        <HeadAction icon="archiv" label={archived ? t("common.unarchive") : t("common.archive_btn")} onClick={then(() => void toggleArchive())} />
        <HeadAction icon="papierkorb" label={t("common.delete")} danger onClick={then(() => setDeleteAsk(true))} />
      </HeadActions>
    </div>
  );
}
