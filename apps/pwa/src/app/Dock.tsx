import { Sidebar } from "./shell/Sidebar.tsx";
import { areaLabels, pageLabels, useSidebar } from "./shell/AreaLinks.tsx";
import { pagesOf } from "./shell/areas.ts";
import { SIDEBAR_ENTRIES } from "./shell/sidebar.ts";
import { useEffect, useRef, useState } from "preact/hooks";
import { Sheet } from "../shared/ui/index.ts";
import { TabIcon } from "./TabIcon.tsx";
import { openLayer } from "./layers.ts";
import { registerShortcut } from "./shortcut-registry.ts";
import { DEPTH3D_KEY, depth3dAllowed, subscribeDepth3d } from "./depth3d.ts";
import { toggleDepth3d } from "./depth3d.ts";
export type { ListPage as Page } from "./route.ts";
import type { ListPage as Page } from "./route.ts";
import { tApp } from "./i18n.ts";

const MORE = ["knowledge", "system", "account"] as const;

export function GlobalDock({ active, onNavigate, onSessions }: {
  active: Page | null;
  onNavigate: (page: Page) => void;
  onSessions: () => void;
}) {
  const prefs = useSidebar();
  const agents = pagesOf("agents").filter((id) => !prefs.hidden.includes(id));
  // BUG-0409: dieselbe Grenze wie `WIDE` in main.tsx — die Leiste links bekommt ihre Regeln nur im
  // `.split-list`-Rahmen, den es erst ab 700 × 521 gibt. Allein nach der Breite gefragt, stand sie im
  // Querformat-Handy (700 breit, ≤ 520 hoch) fensterhoch über der Seite und verdeckte Glocke und Suche.
  const [desktop, setDesktop] = useState(() => matchMedia("(min-width: 700px) and (min-height: 521px)").matches);
  useEffect(() => {
    const mq = matchMedia("(min-width: 700px) and (min-height: 521px)");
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
  const inMore = MORE.some((area) => pagesOf(area).some((p) => p === active));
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
  if (desktop) return <Sidebar onSessions={onSessions} active={active} onNavigate={onNavigate} />;
  return (
    <nav class="dock" aria-label={tApp("dock.nav")} ref={dockRef} onKeyDown={onDockKey}>
      <button class={`dock-item ${active === "dashboard" ? "active" : ""}`} type="button" title={tApp("dock.start")} onClick={() => go("dashboard")}>
        <TabIcon name="uebersicht" /><span class="lb">{tApp("dock.start")}</span>
      </button>
      <button class="dock-item" type="button" aria-haspopup="dialog" onClick={onSessions}>
        <TabIcon name="chat" /><span class="lb">{areaLabels.sessions}</span>
      </button>
      <button class={`dock-item dock-main ${active === "new" ? "active" : ""}`} type="button" title={tApp("dock.newSession")} aria-label={tApp("dock.newSession")} onClick={() => go("new")}>
        <TabIcon name="neu" />
      </button>
      <button class={`dock-item ${pagesOf("agents").some((id) => id === active) ? "active" : ""}`} type="button" title={areaLabels.agents} disabled={!agents.length} onClick={() => go(agents[0]!)}>
        <TabIcon name="swarms" /><span class="lb">{areaLabels.agents}</span>
      </button>
      <button class={`dock-item dock-more ${inMore ? "active" : ""}`} type="button" title={tApp("dock.more")} aria-haspopup="dialog" aria-expanded={more} onClick={() => setMore((on) => !on)}>
        <TabIcon name="mehr" /><span class="lb">{tApp("dock.more")}</span>
      </button>
      {more && (
        <Sheet open onClose={() => setMore(false)} label={tApp("dock.more")} class="more-sheet">
            {MORE.map((area) => {
              const pages = pagesOf(area).filter((p) => p === "settings" || !prefs.hidden.includes(p));
              return pages.length > 0 && <section key={area} class="more-area">
                <h3>{areaLabels[area]}</h3>
                {pages.map((page) => (
                  <button key={page} class={`more-item ${active === page ? "active" : ""}`} type="button" onClick={() => go(page)}>
                    <TabIcon name={SIDEBAR_ENTRIES.find((entry) => entry.page === page)!.icon} />
                    <span>{pageLabels[page]}</span>
                  </button>
                ))}
              </section>;
            })}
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
