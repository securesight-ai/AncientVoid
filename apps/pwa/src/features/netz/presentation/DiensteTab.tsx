import { NETZ_DIENST_ARTEN, NETZ_DIENST_STATUS, type NetzDiensteHost } from "@ancientvoid/contracts";
import { useState } from "preact/hooks";
import { EmptyState, Field, Segmented } from "../../../shared/ui/index.ts";
import { diensteGefiltert, type DiensteFilter, type NetzFilter } from "../domain/netz-model.ts";
import { tNetz } from "../i18n.ts";
import { alterText, analyseAuftrag, artText, statusText, uhrzeit } from "./netz-texte.ts";

const KEIN = "";

/**
 * Dienste je Host (ADR-0173): Zustand, Art und Wortsuche filtern die Liste; der Host-Filter kommt von der
 * Seite. Fehlgeschlagene stehen vor laufenden — so liefert sie der Hub.
 */
export function DiensteTab({ hosts, filter, jetztMs, analysiere }: { hosts: readonly NetzDiensteHost[]; filter: NetzFilter; jetztMs: number; analysiere: (auftrag: string) => void }) {
  const [status, setStatus] = useState<(typeof NETZ_DIENST_STATUS)[number] | null>(null);
  const [art, setArt] = useState<(typeof NETZ_DIENST_ARTEN)[number] | null>(null);
  const [suche, setSuche] = useState("");
  const lokal: DiensteFilter = { host: filter.host, status, art, suche };
  return (
    <div class="netz">
      <div class="netz-filter">
        <Segmented
          label={tNetz("netz.status")}
          value={status ?? KEIN}
          options={[{ value: KEIN, label: tNetz("netz.alle") }, ...NETZ_DIENST_STATUS.map((s) => ({ value: s, label: statusText(s) }))]}
          onChange={(next) => setStatus(next === KEIN ? null : next)}
        />
        <Segmented
          label={tNetz("netz.art")}
          value={art ?? KEIN}
          options={[{ value: KEIN, label: tNetz("netz.art_alle") }, ...NETZ_DIENST_ARTEN.map((a) => ({ value: a, label: artText(a) }))]}
          onChange={(next) => setArt(next === KEIN ? null : next)}
        />
        <Field label={tNetz("netz.suche")} hideLabel value={suche} placeholder={tNetz("netz.suche_platzhalter")} onInput={setSuche} />
      </div>
      <DiensteListe hosts={diensteGefiltert(hosts, lokal)} jetztMs={jetztMs} analysiere={analysiere} />
    </div>
  );
}

function DiensteListe({ hosts, jetztMs, analysiere }: { hosts: readonly NetzDiensteHost[]; jetztMs: number; analysiere: (auftrag: string) => void }) {
  if (hosts.length === 0) return <EmptyState icon="▤" text={tNetz("netz.keine_dienste")} />;
  return (
    <div class="netz">
      {hosts.map((host) => (
        <article key={host.id} class="netz-karte" data-testid="netz-dienste-host">
          <div class="netz-zeile">
            <h3 class="netz-titel">{host.label}</h3>
            {host.gesammeltUm && <span class="netz-dim">{tNetz("netz.gesammelt", { zeit: uhrzeit(host.gesammeltUm) })}</span>}
          </div>
          {host.fehler && <p class="netz-dim">{host.fehler}</p>}
          {host.dienste.length === 0 ? (
            <p class="netz-dim">{tNetz("netz.keine_dienste_host")}</p>
          ) : (
            <div class="netz-tabellen-scroll">
              <table class="netz-tabelle">
                <thead>
                  <tr>
                    <th>{tNetz("netz.dienst")}</th>
                    <th>{tNetz("netz.art")}</th>
                    <th>{tNetz("netz.status")}</th>
                    <th>{tNetz("netz.seit_spalte")}</th>
                    <th>{tNetz("netz.ram")}</th>
                    <th>{tNetz("netz.cpu")}</th>
                  </tr>
                </thead>
                <tbody>
                  {host.dienste.map((d) => (
                    <tr key={d.id} data-testid="netz-dienst" data-status={d.status}>
                      <td>
                        <span class="netz-code">{d.id}</span>
                        <br />
                        <span class="netz-dim">{d.name}</span>
                        {d.soll && <span class="netz-soll">{tNetz("netz.im_soll", { name: d.soll })}</span>}
                      </td>
                      <td>{artText(d.art)}</td>
                      <td>
                        <span class="netz-status" data-status={d.status}>
                          {statusText(d.status)}
                        </span>
                        {d.status === "failed" && (
                          <button type="button" class="netz-los" data-testid="netz-analysieren" onClick={() => analysiere(analyseAuftrag(host, statusText(d.status), d.id, d.seit))}>
                            {tNetz("netz.analysieren")}
                          </button>
                        )}
                      </td>
                      <td>{d.seit === null ? tNetz("netz.nicht_gemeldet") : alterText(d.seit, jetztMs)}</td>
                      <td class="netz-zahl">{d.ramMb === null ? tNetz("netz.nicht_gemessen") : `${d.ramMb} MB`}</td>
                      <td class="netz-zahl">{d.cpuPercent === null ? tNetz("netz.nicht_gemessen") : `${d.cpuPercent} %`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {host.truncated > 0 && <p class="netz-dim">{tNetz("netz.abgeschnitten", { n: host.truncated })}</p>}
        </article>
      ))}
    </div>
  );
}
