import { NETZ_TABS, type NetzTab } from "../domain/netz-tabs.ts";
import { tNetz, type NetzI18nKey } from "../i18n.ts";

const LABEL: Record<NetzTab | "uebersicht", NetzI18nKey> = {
  uebersicht: "netz.uebersicht",
  hardware: "netz.tab_hardware",
  dienste: "netz.tab_dienste",
  backups: "netz.tab_backups",
  datenorte: "netz.tab_datenorte",
  traeume: "netz.tab_traeume",
};

/**
 * Die Reiterleiste des Netz-Cockpits — Rollenspiel wie beim Medien-Hub: tablist/role=tab, der aktive Reiter
 * trägt aria-selected. `null` ist die Übersicht (die Seite selbst).
 */
export function NetzTabBar({ active, onSelect }: { active: NetzTab | null; onSelect: (tab: NetzTab | null) => void }) {
  const gewaehlt = active ?? "uebersicht";
  return (
    <nav class="netz-tabbar" role="tablist" aria-label={tNetz("netz.reiter")}>
      {(["uebersicht", ...NETZ_TABS] as const).map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          class={`netz-tab${tab === gewaehlt ? " active" : ""}`}
          aria-selected={tab === gewaehlt}
          data-testid={`netz-tab-${tab}`}
          onClick={() => onSelect(tab === "uebersicht" ? null : tab)}
        >
          {tNetz(LABEL[tab])}
        </button>
      ))}
    </nav>
  );
}
