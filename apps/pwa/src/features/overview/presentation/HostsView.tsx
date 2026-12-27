import { fmtTime } from "../../../shared/i18n/format.ts";
import { t } from "../../../shared/i18n/index.ts";
import { Card } from "../../../shared/ui/index.ts";
import type { OverviewHost, OverviewSession } from "../application/ports.ts";
import { mergeSide } from "../domain/side-runs.ts";
import { SideMarks } from "./SideMarks.tsx";

const HOST_STATE_LABEL: Record<string, string> = {
  reachable: t("common.connected"),
  stale: "veraltet",
  offline: "offline",
  incompatible: "inkompatibel",
  unauthorized: "Zugriff entzogen",
};

export function HostsView({
  hosts,
  sessions,
  onPick,
}: {
  hosts: OverviewHost[];
  sessions: OverviewSession[];
  onPick: (hostId: string) => void;
}) {
  const list: OverviewHost[] =
    hosts.length > 0
      ? hosts
      : [{ hostId: "local", label: t("common.this_machine"), self: true, state: "reachable", lastSyncAt: null, detail: null, sessions: 0 }];
  return (
    <section class="session-section" aria-label={t("common.hosts")}>
      <h2 class="section-title">
        {t("common.hosts")} <span class="dim">{list.length}</span>
      </h2>
      {list.map((h) => {
        const own = sessions.filter((s) => s.archived !== true && (s.hostId ?? "local") === h.hostId);
        const n = own.length;
        return (
          <Card key={h.hostId} class="host-card">
            <button class="session-open" type="button" onClick={() => onPick(h.hostId)}>
              <div class="row">
                <strong class="session-title">{h.label ?? h.hostId}</strong>
                <span class={`pill ${h.state === "reachable" ? "ok" : h.state === "stale" || h.state === "unauthorized" ? "warn" : "err"}`}>
                  {HOST_STATE_LABEL[h.state] ?? h.state}
                </span>
              </div>
              <div class="session-where dim">
                {h.detail ?? (h.self ? t("common.this_machine") : "")}
                {h.state !== "reachable" && h.lastSyncAt ? t("common.stand_time", { time: fmtTime(h.lastSyncAt) }) : ""}
              </div>
              {/* EPIC-P123 T123.7: die Hintergrundläufe auf diesem Host — ohne Zustandspunkt sagt die Zeile selbst „arbeitet“. */}
              <SideMarks side={mergeSide(own.map((s) => s.sideStatus))} sayWorking showEnded={false} />
              <div class="session-activity">
                <span class="session-activity-text dim">{n > 0 ? `${n} Session${n === 1 ? "" : "s"} zeigen` : t("common.no_sessions")}</span>
              </div>
            </button>
          </Card>
        );
      })}
    </section>
  );
}
