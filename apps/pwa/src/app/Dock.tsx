import { Sidebar } from "./shell/Sidebar.tsx";
// EPIC-P43 T43.3: das Dock hat vier Ziele und eine Haupttaste — Start, Suchen, ＋, Teams, Mehr.
// Alles Übrige (Medien, Notizen, Automationen, Einstellungen, Provider-Status) liegt einen
// Tipp weiter im Blatt „Mehr“; am PC (Leiste links, 21-icon-rail.css) stehen diese Ziele weiterhin
// einzeln in der Leiste, dort gibt es kein „Mehr“. „approvals“ wird aus der Übersicht erreicht,
// „Entdeckt“ ist seit EPIC-P47 ein Umschalt-State der Übersicht (kein eigener Menüpunkt mehr).
// `active` hebt nie etwas hervor, solange eine Seite offen ist, die kein Dock-Ziel ist.
import { useEffect, useRef, useState } from "preact/hooks";
import { Sheet } from "../shared/ui/index.ts";
import { TabIcon, type TabIconName } from "./TabIcon.tsx";
import { openCommandBar } from "../features/commands/index.ts";
import { openLayer } from "./layers.ts";
import { ariaCombo, comboLabel, registerShortcut } from "./shortcut-registry.ts";
import { t } from "../shared/i18n/index.ts";
import { DEPTH3D_KEY, depth3dAllowed, subscribeDepth3d } from "./depth3d.ts";
import { toggleDepth3d } from "./depth3d.ts";
export type { ListPage as Page } from "./route.ts";
import type { ListPage as Page } from "./route.ts";
import { tApp } from "./i18n.ts";

const MORE: readonly { page: Page; icon: TabIconName; label: string; title: string }[] = [
  { page: "media", icon: "medien", label: tApp("dock.media"), title: tApp("dock.mediaTitle") },
  { page: "analyse", icon: "graph", label: tApp("dock.analyse"), title: tApp("dock.analyseTitle") },
  { page: "vault", icon: "notizen", label: tApp("dock.vault"), title: tApp("dock.vaultTitle") },
  { page: "fabric", icon: "fabric", label: tApp("dock.fabric"), title: tApp("dock.fabricTitle") },
  { page: "automationen", icon: "automationen", label: tApp("dock.automations"), title: tApp("dock.automationsTitle") },
  { page: "settings", icon: "einstellungen", label: tApp("dock.settings"), title: tApp("dock.settingsTitle") },
  { page: "statistics", icon: "bericht", label: t("dock.statistics"), title: t("dock.statisticsTitle") },
  { page: "terminal", icon: "terminal", label: tApp("dock.terminal"), title: tApp("dock.terminalTitle") },
  { page: "releasenotes", icon: "verlauf", label: tApp("dock.releasenotes"), title: tApp("dock.releasenotesTitle") },
  { page: "mockups", icon: "entwuerfe", label: t("mockups.title"), title: t("mockups.dock_title") },
  { page: "pentest", icon: "scan", label: tApp("dock.pentest"), title: tApp("dock.pentestTitle") },
];

/**
 * Die eine globale Navigation. Am Handy und Tablet eine Reihe unten, am PC die Leiste links.
 */
export function GlobalDock({ active, onNavigate }: { active: Page | null; onNavigate: (page: Page) => void }) {
  const [desktop, setDesktop] = useState(() => matchMedia("(min-width: 700px)").matches);
  useEffect(() => {
    const mq = matchMedia("(min-width: 700px)");
    const sync = () => setDesktop(mq.matches);
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!more) return;
    // EPIC-P51 T51.5: Esc über die Shortcut-Registry.
    return registerShortcut("dock.more-close", (e) => {
      e.preventDefault();
      setMore(false);
    });
  }, [more]);
  // EPIC-P86 T86.2: 3D-Schalter im „Mehr“-Blatt; der Zustand ist der
  // effektive (Kaskade: Bewegung/reduced-motion schlagen 3D) und folgt
  // Änderungen von anderen Flächen und Tabs.
  const [depth3d, setDepth3d] = useState(depth3dAllowed);
  useEffect(() => {
    const sync = () => setDepth3d(depth3dAllowed());
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-ctx-3d", "data-ctx-motion"] });
    const storage = (e: StorageEvent) => { if (e.key === DEPTH3D_KEY || e.key === null) sync(); };
    const off = subscribeDepth3d(() => sync());
    window.addEventListener("storage", storage);
    return () => { obs.disconnect(); off(); window.removeEventListener("storage", storage); };
  }, []);
  const go = (page: Page) => {
    setMore(false);
    onNavigate(page);
  };
  const inMore = MORE.some((m) => m.page === active) || active === "status";
  // EPIC-P51 T51.6: Roving-Navigation — Pfeiltasten bewegen den Fokus durchs
  // Dock (PC: Leiste links ↑/↓, Handy: Leiste unten ←/→; beide Achsen wirken).
  const dockRef = useRef<HTMLElement>(null);
  const onDockKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const items = [...(dockRef.current?.querySelectorAll<HTMLButtonElement>("button.dock-item:not([disabled])") ?? [])];
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (idx === -1) return;
    const forward = e.key === "ArrowDown" || e.key === "ArrowRight";
    const next = items[(idx + (forward ? 1 : items.length - 1)) % items.length];
    e.preventDefault();
    next.focus();
  };
  if (desktop) return <Sidebar active={active} onNavigate={onNavigate} />;
  return (
    <nav class="dock" aria-label={tApp("dock.nav")} ref={dockRef} onKeyDown={onDockKey}>
      <button class={`dock-item ${active === "dashboard" ? "active" : ""}`} type="button" title={tApp("dock.start")} onClick={() => go("dashboard")}>
        <TabIcon name="uebersicht" /><span class="lb">{tApp("dock.start")}</span>
      </button>
      <button class="dock-item" type="button" title={tApp("dock.searchTitle", { combo: comboLabel("command.toggle") })} aria-keyshortcuts={ariaCombo("command.toggle")} data-shortcut="command.toggle" onClick={() => { setMore(false); openCommandBar(); }}>
        <TabIcon name="suche" /><span class="lb">{tApp("dock.search")}</span>
      </button>
      <button class={`dock-item dock-main ${active === "new" ? "active" : ""}`} type="button" title={tApp("dock.newSession")} aria-label={tApp("dock.newSession")} onClick={() => go("new")}>
        <TabIcon name="neu" />
      </button>
      <button class={`dock-item ${active === "swarms" ? "active" : ""}`} type="button" title={tApp("dock.swarms")} onClick={() => go("swarms")}>
        <TabIcon name="swarms" /><span class="lb">{t("app.swarms")}</span>
      </button>
      <button class={`dock-item dock-more ${inMore ? "active" : ""}`} type="button" title={tApp("dock.more")} aria-haspopup="dialog" aria-expanded={more} onClick={() => setMore((on) => !on)}>
        <TabIcon name="mehr" /><span class="lb">{tApp("dock.more")}</span>
      </button>
      {MORE.map((m) => (
        <button key={m.page} class={`dock-item dock-extra ${active === m.page ? "active" : ""}`} type="button" title={m.title} onClick={() => go(m.page)}>
          <TabIcon name={m.icon} /><span class="lb">{m.label}</span>
        </button>
      ))}
      <button class="dock-item dock-extra" type="button" title={tApp("dock.filetreeTitle", { combo: comboLabel("files.toggle") })} aria-keyshortcuts={ariaCombo("files.toggle")} data-shortcut="files.toggle" onClick={() => openLayer("files")}>
        <TabIcon name="baum" /><span class="lb">{tApp("dock.filetree")}</span>
      </button>
      {more && (
        <Sheet open onClose={() => setMore(false)} label={tApp("dock.more")} class="more-sheet">
            {MORE.map((m) => (
              <button key={m.page} class={`more-item ${active === m.page ? "active" : ""}`} type="button" onClick={() => go(m.page)}>
                <TabIcon name={m.icon} />
                <span>{m.label}</span>
              </button>
            ))}
            <button class={`more-item ${active === "status" ? "active" : ""}`} type="button" onClick={() => go("status")}>
              <TabIcon name="bericht" />
              <span>{tApp("dock.providerStatus")}</span>
            </button>
            {/* Ohne offene Session: Dateibaum über alle Projekte (früher die Randlasche „Dateien“). */}
            <button class="more-item" type="button" onClick={() => { setMore(false); openLayer("files"); }}>
              <TabIcon name="baum" />
              <span>{tApp("dock.filetree")}</span>
            </button>
            {/* EPIC-P86 T86.2: 3D-Tiefe im „Mehr“-Blatt; am PC liegt der Schalter in der Sidebar. */}
            <button class={`more-item ${depth3d ? "active" : ""}`} type="button" aria-pressed={depth3d} onClick={() => toggleDepth3d()}>
              <TabIcon name="tiefe" />
              <span>{tApp("dock.depth3d")}</span>
            </button>
        </Sheet>
      )}
    </nav>
  );
}
