import { tMedia, tMediaDynamic, type MediaI18nPattern } from "../i18n.ts";

/**
 * EPIC-P104 (ADR-0147): die Tab-Leiste des Medien-Hubs — eine Leiste, ein
 * Eintrag pro Registry-Zeile (rein, damit der Test sie ohne Hub prüfen kann).
 * Rollenspiel wie VaultTabs: tablist/role=tab, der aktive Reiter trägt
 * aria-selected.
 */
export function MediaTabBar({ tabs, active, onSelect }: { tabs: { id: string; labelKey: string }[]; active: string; onSelect: (id: string) => void }) {
  return (
    <nav class="media-tabbar" role="tablist" aria-label={tMedia("media.hub_area")}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" role="tab" class={`media-tab${tab.id === active ? " active" : ""}`} aria-selected={tab.id === active} onClick={() => onSelect(tab.id)}>
          {tMediaDynamic(tab.labelKey as MediaI18nPattern)}
        </button>
      ))}
    </nav>
  );
}
