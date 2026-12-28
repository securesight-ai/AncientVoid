import { NETZ_KLASSEN, type NetzDatenorteReport, type NetzKlasse } from "@ancientvoid/contracts";
import { EmptyState, Segmented } from "../../../shared/ui/index.ts";
import { hostsGefiltert, type NetzFilter } from "../domain/netz-model.ts";
import { tNetz } from "../i18n.ts";
import { alterText, grossText, klasseText } from "./netz-texte.ts";
import { WarumLink } from "./WarumLink.tsx";

const KEIN = "";

/**
 * Datenorte: Soll × Ist aus der Soll-Datei (AC-P110-2). Die Klasse wählt die Abfrage — der Rest filtert die
 * Liste. Menschenfläche wie der Vault: liest ein Agenten-Token hier, antwortet der Hub mit 403, und die
 * Meldung sagt das.
 */
export function DatenorteTab({
  klasse,
  setKlasse,
  report,
  fehler,
  filter,
  jetztMs,
  vaultDatei,
}: {
  klasse: NetzKlasse | null;
  setKlasse: (next: NetzKlasse | null) => void;
  report: NetzDatenorteReport | null;
  fehler: string;
  filter: NetzFilter;
  jetztMs: number;
  vaultDatei: (pfad: string) => string;
}) {
  const orte = report ? hostsGefiltert(report.orte, filter) : [];
  return (
    <div class="netz">
      <div class="netz-filter">
        <Segmented
          label={tNetz("netz.klasse")}
          value={klasse ?? KEIN}
          options={[{ value: KEIN, label: tNetz("netz.klasse_alle") }, ...NETZ_KLASSEN.map((k) => ({ value: k, label: klasseText(k) }))]}
          onChange={(next) => setKlasse(next === KEIN ? null : next)}
        />
        {report && <p class="netz-dim">{tNetz("netz.soll_stand", { stand: report.stand, quelle: report.quelle })}</p>}
      </div>
      {fehler && !report && <EmptyState icon="⚠" text={tNetz("netz.nicht_lesbar", { grund: fehler })} />}
      {fehler && report && <p class="netz-fehler" role="alert">{tNetz("netz.nicht_lesbar", { grund: fehler })}</p>}
      {!fehler && !report && <EmptyState icon="▤" text={tNetz("netz.laedt")} />}
      {report && orte.length === 0 && <EmptyState icon="▤" text={tNetz("netz.keine_orte")} />}
      {report && orte.length > 0 && (
        <div class="netz-tabellen-scroll">
          <table class="netz-tabelle" data-testid="netz-orte">
            <thead>
              <tr>
                <th>{tNetz("netz.klasse")}</th>
                <th>{tNetz("netz.pfad")}</th>
                <th>{tNetz("netz.host")}</th>
                <th>{tNetz("netz.zugriff")}</th>
                <th>{tNetz("netz.groesse")}</th>
                <th>{tNetz("netz.backup")}</th>
                <th>{tNetz("netz.warum")}</th>
              </tr>
            </thead>
            <tbody>
              {orte.map((ort) => (
                <tr key={ort.id} data-testid="netz-ort" data-geraet={ort.geraet ?? undefined}>
                  <td>{klasseText(ort.klasse)}</td>
                  <td>
                    <span class="netz-code">{ort.pfad}</span>
                    {ort.geraet && <span class="netz-dim"> · {ort.geraet}</span>}
                  </td>
                  <td>{ort.host}</td>
                  <td>{ort.zugriff}</td>
                  <td class="netz-zahl">{ort.ist.existiert === null ? tNetz("netz.nicht_gemeldet") : ort.ist.bytes === null ? tNetz("netz.nicht_gemessen") : grossText(ort.ist.bytes)}</td>
                  <td>
                    {ort.ist.backup === null ? (
                      tNetz("netz.backup_keins")
                    ) : (
                      <>
                        <span class="netz-code">{ort.ist.backup.pfad}</span>
                        <br />
                        <span class="netz-dim">
                          {ort.ist.backup.lastOk === null ? tNetz("netz.stempel_fehlt") : alterText(ort.ist.backup.lastOk, jetztMs)}
                        </span>
                      </>
                    )}
                  </td>
                  <td>
                    <WarumLink pfad={ort.warumd} href={vaultDatei} />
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
