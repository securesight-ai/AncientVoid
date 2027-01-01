import { t } from "../../shared/i18n/index.ts";
import { remoteHost } from "../../shared/session/host.ts";
import { StatusDot } from "../StatusDot.tsx";
import { displayLabel } from "../../features/session/domain/display-state.ts";
import type { TileRef } from "../workspace/tiles.ts";
import { useHubStatus } from "./hub-status.ts";
import { connDotClass, connectionLabel, ReconnectButton } from "./ConnectionBadge.tsx";
import { usePanelWindows } from "../windows/windows.ts";
import { countSessions, fleetSummary } from "./status-summary.ts";
import { projectName } from "../project-name.ts";
import { tApp } from "../i18n.ts";

export function HubStatusDetails({ focused, onOpenApprovals, onOpenStatus }: {
  focused: TileRef | null;
  onOpenApprovals: () => void;
  onOpenStatus: () => void;
}) {
  const hub = useHubStatus(100);
  const counts = countSessions(hub.sessions);
  // EPIC-P43 T43.7 (ADR-0068): wie viele eigene Fenster gerade leben.
  const windows = Object.keys(usePanelWindows()).length;
  const fleet = fleetSummary(hub.hosts);
  const session = focused ? hub.sessions.find((s) => s.id === focused.sessionId && remoteHost(s.hostId) === (focused.hostId ?? null)) : undefined;
  // Voller Fokus-Text für den Tooltip — die Leiste selbst behält die Ellipsis aus Platzgründen.
  const focusName = session?.title ?? (session ? projectName(session.project) : undefined);
  const focusText = session
    ? `${focusName ?? ""} · ${session.adapter}${session.model ? ` · ${session.model}` : ""} · ${displayLabel({ status: session.status, question: hub.questionSessions.includes(session.id) })}`
    : "";
  return (
    <div class="hub-status-details" role="status" aria-live="off" aria-label={tApp("shell.status_bar")}>
      {hub.connected ? (
        <span class="status-item" title={connectionLabel(hub)}>
          <span class={connDotClass(hub)} />
          {t("common.connected")}
        </span>
      ) : (
        <ReconnectButton hub={hub} testId="nyx-reconnect" />
      )}
      <span class={`status-item ${fleet.problem ? "bad" : ""}`} title={t("shell.fleet")}>
        {fleet.text}
      </span>
      <span class="status-item" title={tApp("shell.sessions_by_state")}>
        {counts.working} {t("common.running_dot")} {counts.waiting} {t("common.waiting_dot")} {counts.error} {counts.error === 1 ? tApp("shell.error_dot") : t("common.errors_dot")} {counts.idle} {t("common.ready")}
      </span>
      {hub.pendingApprovals > 0 && (
        <button class="status-item status-link" type="button" onClick={onOpenApprovals} aria-live="polite">
          {hub.pendingApprovals} {hub.pendingApprovals === 1 ? t("common.approval") : t("common.approvals")} {t("common.open_count")}
        </button>
      )}
      {windows > 0 && (
        <span class="status-item status-windows" title={tApp("shell.own_windows")}>
          ⧉ {windows} {t("common.windows")}
        </span>
      )}
      <button type="button" class="status-link" onClick={onOpenStatus}>{tApp("dock.providerStatus")}</button>
      {session && (
        <span class="status-item status-focus" title={focusText} data-tip={focusText}>
          {focusName} · {session.adapter}
          {session.model ? ` · ${session.model}` : ""} · <StatusDot status={session.status} question={hub.questionSessions.includes(session.id)} />
        </span>
      )}
    </div>
  );
}
