import { NETZ_ALARM_LEVELS, type NetzStateHost } from "@ancientvoid/contracts";
import { useState } from "preact/hooks";
import { EmptyState, Segmented } from "../../../shared/ui/index.ts";
import { backupZustand, type BackupZustand } from "../domain/netz-model.ts";
import { tNetz } from "../i18n.ts";
import { alterText, uhrzeit } from "./netz-texte.ts";

const KEIN = "";
const ZUSTAENDE: readonly BackupZustand[] = ["ok", "veraltet", "ohne"];
const zustandText = (z: BackupZustand): string => tNetz(z === "ok" ? "netz.zustand_ok" : z === "veraltet" ? "netz.zustand_veraltet" : "netz.zustand_ohne");
const STUFE: Record<BackupZustand, (typeof NETZ_ALARM_LEVELS)[number] | null> = { ok: null, veraltet: "crit", ohne: "warn" };

/** Backups je Host: letzter Erfolg, Alter, Zustand — veraltet sagt der Bericht (älter als das Zweifache des Takts). */
export function BackupsTab({ hosts, jetztMs }: { hosts: readonly NetzStateHost[]; jetztMs: number }) {
  const [zustand, setZustand] = useState<BackupZustand | null>(null);
  const zeilen = hosts.flatMap((host) => host.backups.map((b) => ({ host, backup: b, zustand: backupZustand(host, b.id) }))).filter((z) => zustand === null || z.zustand === zustand);
  return (
    <div class="netz">
      <div class="netz-filter">
        <Segmented
          label={tNetz("netz.zustand")}
          value={zustand ?? KEIN}
          options={[{ value: KEIN, label: tNetz("netz.alle") }, ...ZUSTAENDE.map((z) => ({ value: z, label: zustandText(z) }))]}
          onChange={(next) => setZustand(next === KEIN ? null : (next as BackupZustand))}
        />
      </div>
      {zeilen.length === 0 ? (
        <EmptyState icon="▤" text={tNetz("netz.keine_backups")} />
      ) : (
        <div class="netz-tabellen-scroll">
          <table class="netz-tabelle" data-testid="netz-backups">
            <thead>
              <tr>
                <th>{tNetz("netz.host")}</th>
                <th>{tNetz("netz.backup")}</th>
                <th>{tNetz("netz.letzter_erfolg")}</th>
                <th>{tNetz("netz.alter")}</th>
                <th>{tNetz("netz.zustand")}</th>
              </tr>
            </thead>
            <tbody>
              {zeilen.map(({ host, backup, zustand: z }) => (
                <tr key={`${host.id}:${backup.id}`} data-testid="netz-backup" data-zustand={z}>
                  <td>{host.label}</td>
                  <td class="netz-code">{backup.id}</td>
                  <td>{backup.lastOk === null ? tNetz("netz.stempel_fehlt") : uhrzeit(backup.lastOk)}</td>
                  <td>{alterText(backup.lastOk, jetztMs)}</td>
                  <td>
                    <span class="netz-stufe" data-level={STUFE[z]}>
                      {zustandText(z)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
