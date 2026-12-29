import type { NetzDiensteReport, NetzDiensteHost, NetzRaid, NetzStateHost } from "@ancientvoid/contracts";
import { EmptyState } from "../../../shared/ui/index.ts";
import { hostStufe, plattenStufe } from "../domain/netz-model.ts";
import { tNetz } from "../i18n.ts";
import { Ampel } from "./Ampel.tsx";
import { seitText, uhrzeit } from "./netz-texte.ts";
import { WarumLink } from "./WarumLink.tsx";

/**
 * Hardware je Host: Platten mit Belegung, Swap und die RAID-Arrays aus dem Abzug. SMART-Werte erhebt der Hub
 * noch nicht (T110.21) — das steht hier als Satz, nicht als leere Spalte.
 */
export function HardwareTab({
  hosts,
  dienste,
  diensteFehler,
  jetztMs,
  vaultDatei,
}: {
  hosts: readonly NetzStateHost[];
  dienste: NetzDiensteReport | null;
  diensteFehler: string;
  jetztMs: number;
  vaultDatei: (pfad: string) => string;
}) {
  if (hosts.length === 0) return <EmptyState icon="▤" text={tNetz("netz.keine_hosts")} />;
  return (
    <div class="netz">
      <p class="netz-dim">{tNetz("netz.smart_hinweis")}</p>
      {diensteFehler && <p class="netz-fehler" role="alert">{tNetz("netz.nicht_lesbar", { grund: diensteFehler })}</p>}
      {hosts.map((host) => {
        const abzug: NetzDiensteHost | undefined = dienste?.hosts.find((h) => h.id === host.id);
        return (
          <article key={host.id} class="netz-karte" data-testid="netz-hardware">
            <div class="netz-zeile">
              <Ampel level={hostStufe(host)} />
              <h3 class="netz-titel">{host.label}</h3>
              <WarumLink pfad={host.warumd} href={vaultDatei} />
            </div>
            <h4>{tNetz("netz.platten")}</h4>
            {host.disks.length === 0 ? (
              <p class="netz-dim">{tNetz("netz.nicht_gemeldet")}</p>
            ) : (
              <table class="netz-tabelle">
                <tbody>
                  {host.disks.map((d) => (
                    <tr key={d.mount}>
                      <td class="netz-code">{d.mount}</td>
                      <td>
                        <span class="netz-bar" data-level={plattenStufe(d.usedPercent)}>
                          <span style={{ width: `${d.usedPercent}%` }} />
                        </span>
                      </td>
                      <td class="netz-zahl">{Math.round(d.usedPercent)} %</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <p class="netz-dim">
              {tNetz("netz.swap")}: {host.swapUsedPercent === null ? tNetz("netz.nicht_gemeldet") : `${Math.round(host.swapUsedPercent)} %`}
            </p>
            <h4>{tNetz("netz.raid")}</h4>
            {abzug?.fehler && <p class="netz-dim">{tNetz("netz.abzug_nicht_aktuell", { grund: abzug.fehler })}</p>}
            <RaidListe raid={abzug?.raid ?? []} jetztMs={jetztMs} />
          </article>
        );
      })}
    </div>
  );
}

function RaidListe({ raid, jetztMs }: { raid: readonly NetzRaid[]; jetztMs: number }) {
  if (raid.length === 0) return <p class="netz-dim">{tNetz("netz.kein_raid")}</p>;
  return (
    <ul class="netz-liste">
      {raid.map((r) => (
        <li key={r.name}>
          <span class="netz-code">{r.name}</span>
          {r.ebene && ` (${r.ebene})`}:{" "}
          {r.aktive === null || r.mitglieder === null
            ? tNetz("netz.raid_unbekannt")
            : tNetz("netz.raid_zaehlung", { aktiv: r.aktive, mitglieder: r.mitglieder })}
          {r.seit && ` · ${seitText(r.seit, jetztMs)} (${uhrzeit(r.seit)})`}
        </li>
      ))}
    </ul>
  );
}
