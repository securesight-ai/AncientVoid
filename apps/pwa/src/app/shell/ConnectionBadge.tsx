import { fmtDate, fmtDateTime, fmtTime } from "../../shared/i18n/format.ts";
import { tApp } from "../i18n.ts";
import { retryHub } from "../hub-poll.ts";
import { useHubStatus, type HubStatus } from "./hub-status.ts";

/** So schnell folgt die Anzeige dem Zustand — ein Tipp soll sofort etwas bewegen. */
const FOLLOW_MS = 50;

export const connDotClass = (hub: Pick<HubStatus, "connection">): string =>
  `conn-dot ${{ connected: "live", reconnecting: "reconnecting", disconnected: "closed" }[hub.connection]}`;

export function connectionLabel(hub: Pick<HubStatus, "connection">): string {
  if (hub.connection === "connected") return tApp("shell.hub_connected");
  return tApp(hub.connection === "reconnecting" ? "shell.reconnecting" : "shell.disconnected");
}

/** Kurzform des Stands für den schmalen Platz neben den Session-Reitern: heute die Uhrzeit, sonst der Tag. */
const shortStamp = (at: number) =>
  new Date(at).toDateString() === new Date().toDateString() ? fmtTime(at) : fmtDate(at, { day: "2-digit", month: "2-digit" });

/** Getrennt oder „verbinde neu …“ — als Knopf: ein Tipp verbindet sofort, ohne die Seite neu zu laden. */
export function ReconnectButton({ hub, testId }: { hub: HubStatus; testId: string }) {
  const busy = hub.connection === "reconnecting";
  return (
    <button type="button" class="conn-retry" data-testid={testId} data-state={hub.connection} aria-busy={busy} title={tApp("shell.reconnect_now")} onClick={() => void retryHub()}>
      <span class={busy ? "conn-spinner" : connDotClass(hub)} aria-hidden="true" />
      <span class="conn-retry-text">
        <b>{connectionLabel(hub)}</b>
        <span>{hub.lastOkAt === null ? tApp("shell.no_data_yet") : tApp("shell.data_as_of", { time: fmtDateTime(new Date(hub.lastOkAt)) })}</span>
      </span>
      <span class="conn-retry-short" aria-hidden="true">
        {!busy && <b>{tApp("shell.disconnected_short")}</b>}
        <span>↻ {hub.lastOkAt === null ? "–" : shortStamp(hub.lastOkAt)}</span>
      </span>
      {!busy && <span class="conn-retry-do">{tApp("shell.reconnect")}</span>}
    </button>
  );
}

/** K10: schwebt über dem Inhalt, damit weder Trennung noch Rückkehr das Layout verschieben.
 * Der Behälter steht immer da, sonst sagen Screenreader den neuen Inhalt nicht an — ohne `role="status"`, denn
 * solange die Verbindung steht, gibt es keinen Status zu melden. */
export function ConnectionBadge() {
  const hub = useHubStatus(FOLLOW_MS);
  return (
    <div class="conn-badge" aria-live="polite" aria-atomic="true">
      {hub.connection !== "connected" && <ReconnectButton hub={hub} testId="badge-refresh" />}
    </div>
  );
}
