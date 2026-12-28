import { ENTRY_SHORTCUT, Sidebar } from "./shell/Sidebar.tsx";
import { areaLabels, pageLabels, useSidebar } from "./shell/AreaLinks.tsx";
import { AppSheetSection } from "./shell/AppEntries.tsx";
import { pagesOf } from "./shell/areas.ts";
import { SIDEBAR_ENTRIES } from "./shell/sidebar.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { Sheet } from "../shared/ui/index.ts";
import { TabIcon } from "./TabIcon.tsx";
import { openLayer } from "./layers.ts";
import { WIDE, useWideStabil } from "./use-wide-stabil.ts";
import { registerShortcut } from "./shortcut-registry.ts";
export type { ListPage as Page } from "./route.ts";
import type { ListPage as Page } from "./route.ts";
import { tApp } from "./i18n.ts";

/**
 * EPIC-P115: Apps (Geräteliste, eigener Bereich) stehen am PC am Ende der Leiste, am Handy
 * zuletzt im Blatt „Mehr“. Ohne sichtbare Apps gibt es die Gruppe nicht.
 * Nutzerentscheid 21.12.2026: Am Handy stehen Start · Dateibaum · ＋ · Terminal · Mehr in der
 * Leiste (vorher T103.4: Start · Sessions · ＋ · Agenten · Mehr). Agenten, Wissen, System und
 * Konto liegen einen Tipp weiter im Blatt „Mehr“, in Katalogordnung. Die nach Projekt gruppierte
 * Liste „Sessions“ steht am Handy nirgends mehr — ihr Knopf unter der gleichnamigen Überschrift
 * im Blatt war eine Doppelung (zweiter Nutzerentscheid 21.12.2026); am Handy bleiben die Sessions
 * über die Übersicht (Start) mit ihrem Filterfeld erreichbar, am PC steht der Knopf in der Leiste.
 * Am PC (Leiste links, 21-icon-rail.css) stehen
 * die Ziele weiterhin einzeln, dort gibt es kein „Mehr“. „approvals“ wird aus der Übersicht erreicht.
 * `active` hebt nie etwas hervor, solange eine Seite offen ist, die kein Dock-Ziel ist.
 */
const MORE = ["agents", "knowledge", "system", "apps", "account"] as const;
/** Ziele, die am Handy direkt in der Leiste stehen — im Blatt nicht noch einmal. */
const IN_DOCK: readonly Page[] = ["terminal"];

export function GlobalDock({ active, onNavigate, activeApp = null, onOpenApp, onOpenChatWindow }: {
  active: Page | null;
  onNavigate: (page: Page) => void;
  /** EPIC-P115: die offene App-Seite; null, wenn keine. */
  activeApp?: string | null;
  onOpenApp: (appId: string) => void;
  /** Chat-Fläche als eigenes Fenster (nur am PC, nur wenn der Hub einen Chat anbietet). */
  onOpenChatWindow?: (() => void) | undefined;
}) {
  const prefs = useSidebar();
  // BUG-0409: dieselbe Grenze wie der `.split-list`-Rahmen in main.tsx — allein nach der Breite gefragt,
  // stand die Leiste links im Handy-Querformat (≤ 520 px hoch) fensterhoch über Glocke und Suche.
  const desktop = useWideStabil(WIDE);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!more) return;
    // EPIC-P51 T51.5: Esc über die Shortcut-Registry.
    return registerShortcut("dock.more-close", (e) => {
      e.preventDefault();
      setMore(false);
    });
  }, [more]);
  const go = (page: Page) => {
    setMore(false);
    onNavigate(page);
  };
  const inMore = activeApp !== null || MORE.some((area) => pagesOf(area).some((p) => p === active && !IN_DOCK.includes(p)));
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
  if (desktop) return <Sidebar active={active} onNavigate={onNavigate} activeApp={activeApp} onOpenApp={onOpenApp} onOpenChatWindow={onOpenChatWindow} />;
  return (
    <nav class="dock" aria-label={tApp("dock.nav")} ref={dockRef} onKeyDown={onDockKey}>
      <button class={`dock-item ${active === "dashboard" ? "active" : ""}`} type="button" data-shortcut="view.home" title={tApp("dock.start")} onClick={() => go("dashboard")}>
        <TabIcon name="uebersicht" /><span class="lb">{tApp("dock.start")}</span>
      </button>
      {/* Ohne offene Session: Dateibaum über alle Projekte (früher die Randlasche „Dateien“, dann im Blatt „Mehr“). */}
      <button class="dock-item" type="button" data-shortcut="files.toggle" title={tApp("dock.filetree")} onClick={() => { setMore(false); openLayer("files"); }}>
        <TabIcon name="baum" /><span class="lb">{tApp("dock.filetree")}</span>
      </button>
      <button class={`dock-item dock-main ${active === "new" ? "active" : ""}`} type="button" data-shortcut="view.new" title={tApp("dock.newSession")} aria-label={tApp("dock.newSession")} onClick={() => go("new")}>
        <TabIcon name="neu" />
      </button>
      <button class={`dock-item ${active === "terminal" ? "active" : ""}`} type="button" data-shortcut="view.terminal" title={tApp("dock.terminal")} onClick={() => go("terminal")}>
        <TabIcon name="terminal" /><span class="lb">{tApp("dock.terminal")}</span>
      </button>
      <button class={`dock-item dock-more ${inMore ? "active" : ""}`} type="button" title={tApp("dock.more")} aria-haspopup="dialog" aria-expanded={more} onClick={() => setMore((on) => !on)}>
        <TabIcon name="mehr" /><span class="lb">{tApp("dock.more")}</span>
      </button>
      {more && (
        <Sheet open onClose={() => setMore(false)} label={tApp("dock.more")} class="more-sheet">
            {MORE.map((area) => {
              if (area === "apps") return <AppSheetSection key={area} active={activeApp} onOpen={(appId) => { setMore(false); onOpenApp(appId); }} />;
              const pages = pagesOf(area).filter((p) => !IN_DOCK.includes(p) && (p === "settings" || !prefs.hidden.includes(p)));
              return pages.length > 0 && <section key={area} class="more-area">
                <h3>{areaLabels[area]}</h3>
                {pages.map((page) => (
                  <button key={page} data-shortcut={ENTRY_SHORTCUT[page]} class={`more-item ${active === page ? "active" : ""}`} type="button" onClick={() => go(page)}>
                    <TabIcon name={SIDEBAR_ENTRIES.find((entry) => entry.page === page)!.icon} />
                    <span>{pageLabels[page]}</span>
                  </button>
                ))}
              </section>;
            })}
        </Sheet>
      )}
    </nav>
  );
}
