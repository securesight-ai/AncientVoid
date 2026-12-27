import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { remoteHost } from "../../../shared/session/host.ts";
import { type SessionRecord } from "../domain/session-dto.ts";
import type { CodeTarget } from "../domain/session-link.ts";
import { sessionRefFor } from "../domain/tool-image.ts";
import type { SessionTab } from "../domain/session-tab.ts";
import type { TileContext } from "../application/tile-context.ts";
import { SessionTailModelContext } from "../application/session-tail-model.ts";
import { useMainSync } from "../application/useMainSync.ts";
import { useRecovery } from "../application/useRecovery.ts";
import { useSessionMetrics } from "../application/useSessionMetrics.ts";
import { useSessionMeta } from "../application/useSessionMeta.ts";
import { useSessionPanes } from "../application/useSessionPanes.ts";
import { useReply } from "../application/useReply.ts";
import { useTailEvents } from "../application/useTailEvents.ts";
import { useSessionTailDerived } from "./session-tail-derived.ts";
import { SessionTailView } from "./SessionTailView.tsx";
import { useSessionFrame } from "../application/frame-context.ts";


export type { TileContext } from "../application/tile-context.ts";

export function SessionTail(props: {
  session: SessionRecord;
  onNavigate: (page: "dashboard") => void;
  /** Archiviert (auch von einem anderen Gerät): die Kachel am PC räumt
   * ihre Session ab. Ohne Kachelkontext springt die Ansicht selbst in
   * die Übersicht zurück. */
  onArchived?: () => void;
  initialCode?: CodeTarget;
  /** Fundstelle aus der Hash-Route (`…/seq/474`): die Sitzung öffnet sich und der
   * Chat läuft zu der Nachricht, die den Fund trägt. */
  initialSeq?: number;
  /** Marke derselben Bitte: ein zweiter Tipp auf dieselbe Karte ist eine neue Bitte. */
  seqAt?: number;
  /** EPIC-P48 / ADR-0071: Graph-, Git- oder Datei-Tab (Hash-Routen). */
  initialTab?: "graph" | "git" | "datei" | "forge";
  initialFile?: string | null;
  workspaceTab?: SessionTab;
  tile?: TileContext;
}) {
  const sessionFrame = useSessionFrame();
  const {
    session,
    onNavigate,
    onArchived,
    initialCode,
    initialSeq,
    seqAt,
    initialTab,
    initialFile,
    workspaceTab,
    tile,
  } = props;
  // EPIC-P6: every call of this view goes to the session's own host.
  // T101.25: Session-HTTP kommt über den Frame; HubApi nur noch Rest + gemeinsame Methoden.
  const api = useMemo(() => sessionFrame.sessionApiFor(session.hostId), [session.hostId]);
  const tailCache = sessionFrame.device.tailCache;
  // Bildvorschau gelesener Bilder (Nutzerfund 2026-11-23): nur eigene Sitzungen,
  // weil die Rohroute die Projektwurzel dieses Hubs braucht. Fremde Sitzungen
  // zeigen deshalb keine Vorschau — auch keine falsche Fehlermeldung.
  const sessionRef = useMemo(
    () => sessionRefFor(session, remoteHost(session.hostId)),
    [session.hostId, session.id, session.project],
  );
  const tileActive = tile?.active ?? true;
  const ownsHere = tile?.active ?? true;

  const mainSync = useMainSync(api, session.id, tileActive);

  const statusBridge = useRef<(s: string) => void>(() => undefined);
  const replyErrorBridge = useRef<(s: string) => void>(() => undefined);
  // BUG-0357: die Brücken müssen stabile Identitäten sein — die Hooks nehmen
  // sie in Deps ihrer Poll-Effekte. Inline-Arrows würden bei jedem Rendertakt
  // (Sekunden-Tick der Metrics) den 3-Sekunden-Poll neu bewaffnen: er liefe nie.
  const bridgeStatus = useCallback((s: string) => statusBridge.current(s), []);
  const bridgeReplyError = useCallback((s: string) => replyErrorBridge.current(s), []);
  const wsStatusRef = useRef<{ status: string; at: number } | null>(null);
  const activeRef = useRef(tileActive);
  activeRef.current = tileActive;

  const [mirrorStatus, setMirrorStatus] = useState(session.status);

  const meta = useSessionMeta({
    api,
    session,
    ownsHere,
    setStatus: bridgeStatus,
    setReplyError: bridgeReplyError,
    onNavigate: onNavigate as (page: string) => void,
    onArchived,
    tile,
    wsStatusRef,
  });

  const metrics = useSessionMetrics(
    api,
    session.id,
    session.adapter,
    mirrorStatus,
  );

  const panes = useSessionPanes({
    api,
    sessionId: session.id,
    adapter: session.adapter,
    hostId: session.hostId,
    tile,
    workspaceTab,
    initialCode,
    initialTab,
    initialFile,
    status: mirrorStatus,
    activeRef,
    setUsage: metrics.setUsage,
  });

  const tail = useTailEvents({
    api,
    tailCache,
    session,
    tile,
    activeTab: panes.activeTab,
    setActiveTab: panes.setActiveTab,
    filter: panes.filter,
    showPreset: panes.showPreset,
    hashTick: panes.hashTick,
    setHashTick: panes.setHashTick,
    menuRef: meta.menuRef,
    wsStatusRef,
    initialSeq,
    seqAt,
  });

  // Status aus dem Tail-Hook für Hooks, die vor useTailEvents laufen müssen
  // (Metrics/Panes). Sync nach dem Render — kein setState während des Renders.
  useEffect(() => {
    setMirrorStatus(tail.status);
  }, [tail.status]);
  statusBridge.current = tail.setStatus;

  const recovery = useRecovery(api, tail.tailRef);

  const reply = useReply({
    api,
    session,
    online: tail.online,
    setPromptVerlaufTick: tail.setPromptVerlaufTick,
    setQueueTick: recovery.setQueueTick,
    setFeatures: recovery.setFeatures,
    setAdapterResume: recovery.setAdapterResume,
    setReportNumbersReal: metrics.setReportNumbersReal,
    setContextWindow: metrics.setContextWindow,
    lastSeqRef: tail.lastSeqRef,
    setOwnTurnChoice: tail.setOwnTurnChoice,
  });
  replyErrorBridge.current = reply.setReplyError;

  const model = {
    ...props,
    api,
    sessionRef,
    tileActive,
    ownsHere,
    ...mainSync,
    ...meta,
    ...panes,
    ...tail,
    ...recovery,
    ...metrics,
    ...reply,
    status: tail.status,
  };

  // Einmal je Zeichnen: ein Dutzend Bausteine liest die Ableitungen, jede läuft über alle Ereignisse.
  const view = { ...model, ...useSessionTailDerived(model) };

  return (
    <SessionTailModelContext.Provider value={view}>
      <SessionTailView />
    </SessionTailModelContext.Provider>
  );
}
