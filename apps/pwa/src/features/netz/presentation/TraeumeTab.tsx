import type { NetzTraeumeReport, NetzTraumReport } from "@ancientvoid/contracts";
import { EmptyState } from "../../../shared/ui/index.ts";
import type { NetzBericht } from "../application/use-netz.ts";
import type { NetzFilter } from "../domain/netz-model.ts";
import { tNetz } from "../i18n.ts";
import { reiheText, stufeText, uhrzeit, vorhabenText, zustandText } from "./netz-texte.ts";

/**
 * EPIC-P110 T110.14: „Träume“ — was der Prüflauf heute findet und was aus den Vorhaben der Läufe wurde.
 * Entschieden wird unter „Freigaben“; diese Seite führt nichts aus. Menschenfläche: ein Agenten-Token
 * bekommt 403, und die Meldung sagt das.
 */
export function TraeumeTab({ pruefung, protokoll, filter }: { pruefung: NetzBericht<NetzTraumReport>; protokoll: NetzTraeumeReport | null; filter: NetzFilter }) {
  const { wert, fehler } = pruefung;
  if (!wert) return <EmptyState icon={fehler ? "⚠" : "▤"} text={fehler ? tNetz("netz.nicht_lesbar", { grund: fehler }) : tNetz("netz.laedt")} />;
  const befunde = wert.befunde.filter((b) => filter.host === null || b.host === filter.host);
  const ungeprueft = wert.ohneNachtlauf.filter((h) => filter.host === null || h === filter.host);
  const aktionen = protokoll?.aktionen ?? [];
  return (
    <div class="netz">
      {fehler && <p class="netz-fehler" role="alert">{tNetz("netz.nicht_lesbar", { grund: fehler })}</p>}
      {ungeprueft.length > 0 && <p class="netz-hinweis" role="status">{tNetz("netz.ohne_nachtlauf", { hosts: ungeprueft.join(", ") })}</p>}
      <h2>{tNetz("netz.befunde")}</h2>
      {befunde.length === 0 ? (
        <EmptyState icon="▤" text={tNetz("netz.keine_befunde")} />
      ) : (
        <div class="netz-tabellen-scroll">
          <table class="netz-tabelle" data-testid="netz-befunde">
            <thead>
              <tr>
                <th>{tNetz("netz.zustand")}</th>
                <th>{tNetz("netz.reihe")}</th>
                <th>{tNetz("netz.host")}</th>
                <th>{tNetz("netz.gegenstand")}</th>
                <th>{tNetz("netz.befund")}</th>
              </tr>
            </thead>
            <tbody>
              {befunde.map((b) => (
                <tr key={`${b.host}:${b.reihe}:${b.gegenstand}:${b.befund}`} data-testid="netz-befund">
                  <td>
                    <span class="netz-stufe" data-level={b.stufe === "info" ? undefined : b.stufe}>
                      {stufeText(b.stufe)}
                    </span>
                  </td>
                  <td>{reiheText(b.reihe)}</td>
                  <td>{b.host}</td>
                  <td class="netz-code">{b.gegenstand}</td>
                  <td>{b.befund}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(protokoll?.laeufe.length ?? 0) > 0 && (
        <p class="netz-dim" data-testid="netz-laeufe">
          {tNetz("netz.letzte_laeufe", { laeufe: protokoll!.laeufe.slice(0, 7).map((l) => `${l.datum} (${l.befunde})`).join(", ") })}
        </p>
      )}
      <h2>{tNetz("netz.protokoll")}</h2>
      {aktionen.length === 0 ? (
        <EmptyState icon="▤" text={tNetz("netz.kein_protokoll")} />
      ) : (
        <div class="netz-tabellen-scroll">
          <table class="netz-tabelle" data-testid="netz-protokoll">
            <thead>
              <tr>
                <th>{tNetz("netz.zeit")}</th>
                <th>{tNetz("netz.vorhaben")}</th>
                <th>{tNetz("netz.gegenstand")}</th>
                <th>{tNetz("netz.status")}</th>
              </tr>
            </thead>
            <tbody>
              {aktionen.map((a) => (
                <tr key={`${a.zeit}:${a.art}:${a.ziel}`} data-testid="netz-aktion">
                  <td>{uhrzeit(a.zeit)}</td>
                  <td>{vorhabenText(a.art)}</td>
                  <td class="netz-code">{a.ziel}</td>
                  <td>{a.zustand === "offen" || a.zustand === "pending" ? <a href="#/freigaben">{zustandText(a.zustand)}</a> : zustandText(a.zustand)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
