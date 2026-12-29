import { useEffect, useState } from "preact/hooks";
import { EmptyState, Select } from "../../../shared/ui/index.ts";
import { useNetzFrame } from "../application/frame-context.ts";
import { useNetzFilter, useNetzSeite } from "../application/use-netz.ts";
import { hostsGefiltert, type NetzFilter } from "../domain/netz-model.ts";
import { isNetzTab, type NetzTab } from "../domain/netz-tabs.ts";
import { tNetz } from "../i18n.ts";
import { BackupsTab } from "./BackupsTab.tsx";
import { DatenorteTab } from "./DatenorteTab.tsx";
import { DiensteTab } from "./DiensteTab.tsx";
import { HardwareTab } from "./HardwareTab.tsx";
import { NetzTabBar } from "./NetzTabBar.tsx";
import { quellenText } from "./netz-texte.ts";
import { TraeumeTab } from "./TraeumeTab.tsx";
import { UebersichtTab } from "./UebersichtTab.tsx";

function tabAusHash(base: string): NetzTab | null {
  const rest = location.hash.startsWith(`${base}/`) ? location.hash.slice(base.length + 1) : "";
  return isNetzTab(rest) ? rest : null;
}

/**
 * EPIC-P110 T110.8 (ADR-0154, ADR-0147): das Netz-Cockpit — Ampel je Host und fünf Reiter. Der Filter „Host“
 * bleibt über die Reiter stehen (P66, gerätelokal). Was der Bericht nicht lesen konnte, steht oben als
 * Hinweis: unvollständig ist nicht beruhigend.
 */
export function NetzPage() {
  const { hashes, jetzt, analysiere } = useNetzFrame();
  const [tab, setTab] = useState<NetzTab | null>(() => tabAusHash(hashes.netz));
  useEffect(() => {
    const onHash = () => setTab(tabAusHash(hashes.netz));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [hashes.netz]);

  const [gespeichert, setzeFilter] = useNetzFilter();
  const { zustand, dienste, datenorte, traum, traeume, klasse, setKlasse } = useNetzSeite(tab);

  // Ein gespeicherter Host, den der Bericht nicht (mehr) kennt, wirkt wie „alle“ — sonst stünde eine leere Seite da.
  const filter: NetzFilter = gespeichert.host !== null && zustand.wert?.hosts.some((h) => h.id === gespeichert.host) ? gespeichert : { host: null };
  const hosts = hostsGefiltert(zustand.wert?.hosts ?? [], filter);
  const jetztMs = jetzt();

  return (
    <section class="netz" data-testid="netz-page" aria-label={tNetz("netz.title")}>
      <header class="netz-kopf">
        <NetzTabBar active={tab} onSelect={(next) => (location.hash = next === null ? hashes.netz : hashes.tab(next))} />
        <Select
          value={filter.host ?? ""}
          label={tNetz("netz.host")}
          hideLabel
          options={[{ value: "", label: tNetz("netz.alle_hosts") }, ...(zustand.wert?.hosts ?? []).map((h) => ({ value: h.id, label: h.label }))]}
          onChange={(next) => setzeFilter({ host: next === "" ? null : next })}
        />
      </header>
      {zustand.wert && zustand.wert.fehlendeQuellen.length > 0 && (
        <p class="netz-hinweis" role="status" data-testid="netz-fehlende-quellen">
          {tNetz("netz.bericht_unvollstaendig", { quellen: quellenText(zustand.wert.fehlendeQuellen) })}
        </p>
      )}
      {zustand.fehler && <p class="netz-fehler" role="alert">{tNetz("netz.nicht_lesbar", { grund: zustand.fehler })}</p>}
      {!zustand.wert && !zustand.fehler && <EmptyState icon="▤" text={tNetz("netz.laedt")} />}

      {zustand.wert && tab === null && <UebersichtTab hosts={hosts} jetztMs={jetztMs} vaultDatei={hashes.vaultDatei} analysiere={analysiere} />}
      {zustand.wert && tab === "hardware" && <HardwareTab hosts={hosts} dienste={dienste.wert} diensteFehler={dienste.fehler} jetztMs={jetztMs} vaultDatei={hashes.vaultDatei} />}
      {zustand.wert && tab === "dienste" && <DiensteTab hosts={dienste.wert?.hosts ?? []} filter={filter} jetztMs={jetztMs} analysiere={analysiere} />}
      {zustand.wert && tab === "backups" && <BackupsTab hosts={hosts} jetztMs={jetztMs} />}
      {zustand.wert && tab === "datenorte" && (
        <DatenorteTab klasse={klasse} setKlasse={setKlasse} report={datenorte.wert} fehler={datenorte.fehler} filter={filter} jetztMs={jetztMs} vaultDatei={hashes.vaultDatei} />
      )}
      {zustand.wert && tab === "traeume" && <TraeumeTab pruefung={traum} protokoll={traeume.wert} filter={filter} />}
    </section>
  );
}
