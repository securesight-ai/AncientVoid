import type { NetzStateHost } from "@ancientvoid/contracts";
import { EmptyState } from "../../../shared/ui/index.ts";
import { tNetz } from "../i18n.ts";
import { Ampel } from "./Ampel.tsx";
import { alarmText, seitText } from "./netz-texte.ts";
import { WarumLink } from "./WarumLink.tsx";

/**
 * Die Übersicht: eine Karte je Host — Ampel, der höchste Plattenstand, Swap, die Backups und die Alarme
 * mit „seit wann“. Was nicht gemeldet wurde, steht als „nicht gemeldet“ da, nicht als 0 (ADR-0023).
 */
export function UebersichtTab({ hosts, jetztMs, vaultDatei }: { hosts: readonly NetzStateHost[]; jetztMs: number; vaultDatei: (pfad: string) => string }) {
  if (hosts.length === 0) return <EmptyState icon="▤" text={tNetz("netz.keine_hosts")} />;
  return (
    <div class="netz-raster">
      {hosts.map((host) => {
        const veraltet = host.alarms.filter((a) => a.kind === "backup_stale").length;
        return (
          <article key={host.id} class="netz-karte" data-level={host.level} data-testid="netz-host">
            <div class="netz-zeile">
              <Ampel level={host.level} />
              <h3 class="netz-titel">{host.label}</h3>
              <WarumLink pfad={host.warumd} href={vaultDatei} />
            </div>
            {host.error && <p class="netz-dim">{host.error}</p>}
            <dl class="netz-fakten">
              <dt>{tNetz("netz.platte_max")}</dt>
              <dd>{host.disks.length === 0 ? tNetz("netz.nicht_gemeldet") : `${Math.max(...host.disks.map((d) => d.usedPercent))} %`}</dd>
              <dt>{tNetz("netz.swap")}</dt>
              <dd>{host.swapUsedPercent === null ? tNetz("netz.nicht_gemeldet") : `${Math.round(host.swapUsedPercent)} %`}</dd>
              <dt>{tNetz("netz.backups")}</dt>
              <dd>{host.backups.length === 0 ? tNetz("netz.keine_backups_kurz") : tNetz("netz.backup_stand", { n: host.backups.length, veraltet })}</dd>
            </dl>
            {host.alarms.length === 0 ? (
              <p class="netz-dim">{tNetz("netz.ohne_alarm")}</p>
            ) : (
              <ul class="netz-liste">
                {host.alarms.map((a) => (
                  <li key={`${a.kind}:${a.subject}`} data-testid="netz-alarm">
                    <span class="netz-stufe" data-level={a.level}>
                      {alarmText(a.kind)}
                    </span>{" "}
                    <span class="netz-code">{a.subject}</span> · {seitText(a.since, jetztMs)}
                  </li>
                ))}
              </ul>
            )}
            {host.truncated > 0 && <p class="netz-dim">{tNetz("netz.abgeschnitten", { n: host.truncated })}</p>}
          </article>
        );
      })}
    </div>
  );
}
