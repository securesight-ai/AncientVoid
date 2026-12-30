import { t } from "../../../shared/i18n/index.ts";

import { projectName } from "../domain/project-name.ts";

import { createPlanState, foldPlan, type PlanState, pendingReviewTimer } from "@ancientvoid/contracts";

import { useMemo } from "preact/hooks";

import { formatMinutes, quotaSummary } from "./run-progress-text.ts";

import { runProgress } from "../domain/run-progress.ts";

import { statusLineParts } from "./StatusLine.tsx";

import { changeSummary } from "./ChangesHead.tsx";

import { turnTokenStats, sessionContext, type SessionTokenStats } from "../domain/run-stats.ts";

import { contextText } from "./run-stats-text.ts";

import { backgroundActivities } from "../domain/background-activities.ts";

import { liveRefreshOf } from "../domain/live-refresh.ts";

import { currentProviderFailure } from "../domain/handover.ts";

import { lastKnownAt, leadOf } from "../domain/lead.ts";
import { isTurnEnd } from "../domain/turns.ts";
import type { SessionEvent } from "../domain/session-event.ts";

import { lastAssistantQuestion } from "./QuickConfirm.tsx";
import { lastAssistantFollowUps } from "./FollowUpChips.tsx";

import { workspaceKindOf } from "../application/workspace-kind.ts";

import type { SessionTailModel } from "../application/session-tail-model.ts";
import { tSession } from "../i18n.ts";
import type { SessionFrame } from "../application/frame.ts";
import { useSessionFrame } from "../application/frame-context.ts";


/** Pure derived view fields from the SessionTail model (no new state). */
function deriveSessionTailView(m: SessionTailModel, sessionFrame: SessionFrame, tokenStats: SessionTokenStats, { plan, checkpoint }: PlanState) {
  const {
    events,
    shownEvents,
    status,
    record,
    tokenTotals,
    contextWindow,
    quotaUsage,
    estimate,
    now,
    observerOnly,
    session,
    hostNames,
    diff,
  } = m;

  const progress = runProgress(events, status, now);
  const activeBackground =
    record.openActivities?.filter(({ id }: { id: string }) => !id.startsWith("tool:")) ??
    backgroundActivities(events);
  // Der Zug ist zu Ende, die Session arbeitet aber weiter: Dann läuft nur noch etwas im Hintergrund.
  const lastTurnMark = events.findLast((e: SessionEvent) => e.type === "user" || isTurnEnd(e));
  const onlyBackground = activeBackground.length > 0 && lastTurnMark !== undefined && isTurnEnd(lastTurnMark);
  const providerFailure = observerOnly ? null : currentProviderFailure(events);
  // EPIC-P117 T117.15: die Führung aus dem gezeigten Verlauf (führt, wechselt, abgegeben, gesperrt) — ohne Verbindung
  // ist das der gespeicherte des Geräts, nicht die leeren Live-Ereignisse (BUG-0486).
  const lead = leadOf(shownEvents, record);
  // EPIC-P117 T117.21: die Zeit des jüngsten bekannten Ereignisses — offline der Zeitstempel des gezeigten Stands.
  const standVon = lastKnownAt(shownEvents);
  let factoryLink: { role?: string; partner?: string } | null = null;
  for (const e of events) {
    const p = e.payload as {
      kind?: string;
      factory?: { role?: string; partner?: string };
    };
    if (
      p.kind === "factory.linkage" &&
      typeof p.factory?.partner === "string" &&
      ["driver", "observer"].includes(p.factory.role ?? "")
    ) {
      factoryLink = p.factory;
      break;
    }
  }
  const isLoop = session.adapter.startsWith("loop:");
  const loopView = isLoop ? sessionFrame.loops.deriveLoopView(events) : null;
  let workspaceSeq = 0;
  for (const e of events) {
    const kind = (e.payload as { kind?: unknown }).kind;
    if (typeof kind === "string" && kind.startsWith("workspace.")) workspaceSeq = e.seq;
  }
  const workspacePossible =
    (events[0]?.seq ?? 1) > 1 ||
    events.some((e: { payload: unknown }) => {
      const kind = workspaceKindOf(e.payload);
      return (
        kind !== null &&
        kind.startsWith("workspace.") &&
        !kind.startsWith("workspace.main_sync_")
      );
    });
  const quota = quotaSummary(
    quotaUsage,
    events,
    // Nur geschätzte Kosten (Preisliste des Adapters = ausdrücklich eingerichtete Token-Abrechnung): ein vom
    // Provider gemeldeter Betrag (opencode u. a.) sagt bei Abo-Tarifen nichts über den Verbrauch.
    record.costUsd > 0 && record.metrics?.cost === "estimated" ? { usd: record.costUsd, estimated: true } : null,
  );
  const tokensKnown =
    (record.metrics?.tokens ?? "unknown") !== "unknown" || record.tokensEst > 0;
  const { fill: liveContextFill, metadata: contextMetadata } = sessionContext(
    shownEvents,
    tokenTotals,
  );
  const windowTokens = contextMetadata ? contextMetadata.windowTokens : contextWindow;
  const context = contextText(liveContextFill, windowTokens);
  const statusLine = {
    totals: tokenTotals,
    processedFallback: tokensKnown ? record.tokensEst : null,
    fill: liveContextFill,
    windowTokens,
    maxOutputTokens: contextMetadata?.maxOutputTokens ?? null,
    quota,
  };
  const title = record.focus?.text ?? record.title;
  const modelLabel = contextMetadata?.model ?? record.model;
  const shownModel = modelLabel || t("common.default_model");
  const hostLabel =
    record.hostId && record.hostId !== "local"
      ? (hostNames.get(record.hostId) ?? record.hostId.slice(0, 8))
      : t("common.this_machine");
  const harnessLabel =
    record.harness === "ide"
      ? "IDE"
      : record.harness === "desktop-app"
        ? tSession("session.details_desktop_app")
        : "CLI";
  const agentQuestion = lastAssistantQuestion(shownEvents);
  // ADR-0194: Folgefragen als Knöpfe; am Review-Angebot die Frist des Hubs.
  const followUps = lastAssistantFollowUps(shownEvents);
  const reviewDue = pendingReviewTimer(shownEvents);
  const changed = changeSummary(diff);
  const noChanges = changed?.files === 0;
  const turnRunning = status === "working" || status === "starting";
  const running =
    status === "working" ||
    status === "starting" ||
    status === "waiting_approval";

  return {
    progress,
    plan,
    checkpoint,
    activeBackground,
    onlyBackground,
    providerFailure,
    lead,
    standVon,
    factoryLink,
    isLoop,
    loopView,
    workspaceSeq,
    workspacePossible,
    quota,
    tokenStats,
    liveContextFill,
    contextMetadata,
    windowTokens,
    context,
    statusLine,
    title,
    modelLabel,
    shownModel,
    hostLabel,
    harnessLabel,
    agentQuestion,
    followUps,
    reviewDue,
    changed,
    noChanges,
    turnRunning,
    running,
    projectLabel: projectName(session.project),
    formatMinutes,
  };
}

export function useSessionTailDerived(m: SessionTailModel) {
  const sessionFrame = useSessionFrame();
  // Eigene Merkstelle: `m.now` tickt jede Sekunde, die Zugzahlen hängen nur am Strom — und mit ihnen die Chatliste.
  const tokenStats = useMemo(() => turnTokenStats(m.shownEvents), [m.shownEvents]);
  // ADR-0174: der Stand des Hubs plus alles, was seither live kam. Ohne Verbindung gilt der gespeicherte Verlauf des Geräts.
  const plan = useMemo(
    () => foldPlan(createPlanState(m.session.id, m.record.plan ?? null, m.record.checkpoint ?? null), m.shownEvents),
    [m.session.id, m.record.plan, m.record.checkpoint, m.shownEvents],
  );
  const { approvalsSeq, queueSeq } = useMemo(() => liveRefreshOf(m.events), [m.events]);
  const tailLive = m.conn === "live";
  const view = useMemo(() => deriveSessionTailView(m, sessionFrame, tokenStats, plan), [sessionFrame, tokenStats, plan,
    m.events,
    m.shownEvents,
    m.status,
    m.record,
    m.tokenTotals,
    m.contextWindow,
    m.quotaUsage,
    m.estimate,
    m.now,
    m.observerOnly,
    m.session,
    m.hostNames,
    m.diff,
  ]);
  return { ...view, approvalsSeq, tailLive, queueRefresh: { key: `${m.queueTick}:${queueSeq}`, live: tailLive } };
}
