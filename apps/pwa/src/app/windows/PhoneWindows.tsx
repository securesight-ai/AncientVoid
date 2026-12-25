import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { t } from "../../shared/i18n/index.ts";
import { parseAppHash, type ListPage } from "../route.ts";
import { useHubStatus, type HubStatus } from "../shell/hub-status.ts";
import { TITLES } from "../shell/ToolPane.tsx";
import { projectName } from "../project-name.ts";
import { statusLabel } from "../../features/session/domain/status-label.ts";
import { SideMarks } from "../../features/overview/presentation/SideMarks.tsx";
import { isPopoutWindow } from "./windows.ts";
import { closeAllWindows, closeWindow, cycle, followAddress, pinCurrent, setSwitcherOpen, snapshotOf, switchTo, useWindows, type SwitchDir } from "./phone-windows-store.ts";
import { describe } from "./phone-card.ts";
import { useApps } from "../../features/apps/application/use-apps.ts";
import { AppIcon } from "../../features/apps/index.ts";
import { useDockGestures } from "./phone-dock-gestures.ts";
import { tApp } from "../i18n.ts";

/**
 * Fenster am Handy (Entwurf 2026-12-03_fenster, Variante A ohne Griff): ⧉ im Kopf legt die Ansicht ab,
 * Wischen auf der unteren Leiste wechselt, Hochwischen zeigt alle Fenster als Karten.
 * Am PC und Tablet bleiben Kacheln und echte Fenster (ADR-0053) — dort rendert hier nichts.
 */

/** Dieselbe Grenze wie `WIDE` in main.tsx: darunter ist es das Handy-Layout. */
const PHONE = "(max-width: 699px), (max-height: 520px)";

function usePhone(): boolean {
  const [phone, setPhone] = useState(() => typeof matchMedia !== "undefined" && matchMedia(PHONE).matches && !isPopoutWindow());
  useEffect(() => {
    const mq = matchMedia(PHONE);
    const sync = () => setPhone(mq.matches && !isPopoutWindow());
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return phone;
}

/** ⧉ und Fensterzahl im Kopf jeder Seite (App-Kopf und Session-Kopf). */
export function PhoneWindowControls() {
  const phone = usePhone();
  const { windows } = useWindows();
  const [flash, setFlash] = useState(false);
  if (!phone) return null;
  const inWindow = windows.active !== null;
  const count = windows.windows.length;
  return (
    <span class="pw-controls">
      {!inWindow && (
        <button
          type="button"
          class="pw-pin"
          aria-label={tApp("windows.pin")}
          title={tApp("windows.pin")}
          onClick={() => {
            pinCurrent();
            setFlash(true);
            setTimeout(() => setFlash(false), 700);
          }}
        >
          <span aria-hidden="true">⧉</span>
        </button>
      )}
      {count > 0 && (
        <button
          type="button"
          class={`pw-count${inWindow ? " in-window" : ""}${flash ? " flash" : ""}`}
          aria-label={tApp("windows.open_switcher", { count })}
          title={tApp("windows.open_switcher", { count })}
          onClick={() => setSwitcherOpen(true)}
        >
          <span aria-hidden="true" class="pw-stack" />
          <span class="pw-num">{count}</span>
        </button>
      )}
    </span>
  );
}

/**
 * Im Session-Kopf ist am Handy kein Platz für zwei weitere Knöpfe (Pause, Stop und ⋮ teilen sich die
 * Zeile mit Titel und Zustand) — dort steht das Ablegen als erster Eintrag im ⋮-Menü.
 */
export function PhoneWindowMenuItem({ run }: { run: (fn: () => void) => void }) {
  const phone = usePhone();
  const { windows } = useWindows();
  if (!phone) return null;
  if (windows.active === null) {
    return (
      <button type="button" onClick={() => run(pinCurrent)}>
        ⧉ {tApp("windows.pin")}
      </button>
    );
  }
  return (
    <button type="button" onClick={() => run(() => setSwitcherOpen(true))}>
      {tApp("windows.open_switcher", { count: windows.windows.length })}
    </button>
  );
}

/** Verkleinerte Momentaufnahme des Fensters; die Skalierung folgt der Kartenbreite. */
function Thumb({ id }: { id: string | null }) {
  const host = useRef<HTMLDivElement>(null);
  const [has, setHas] = useState(false);
  useLayoutEffect(() => {
    const el = host.current;
    const shot = snapshotOf(id);
    if (!el || !shot) return;
    const copy = shot.cloneNode(true) as HTMLElement;
    copy.className = "pw-thumb-page";
    el.replaceChildren(copy);
    el.style.setProperty("--pw-scale", String(el.clientWidth / Math.max(1, window.innerWidth)));
    setHas(true);
  }, [id]);
  return <div class={`pw-thumb${has ? " has" : ""}`} ref={host} inert aria-hidden="true" />;
}

function WindowCard({ id, hash, current, main, onOpen, onClose }: { id: string | null; hash: string; current: boolean; main: boolean; onOpen: () => void; onClose?: () => void }) {
  const hub = useHubStatus();
  const { state: apps } = useApps();
  const entries = apps.status === "ok" ? apps.entries : [];
  const card = describe(hash, hub, entries);
  // EPIC-P125 T125.5: Die Karte eines Starter-Eintrags zeigt dessen Symbol aus dem Starter — wie Menü, Einstellungen und Übernahme.
  const route = parseAppHash(hash || "#/");
  const shown = route.view === "app" ? (entries.find((entry) => entry.id === route.appId) ?? null) : null;
  const desktopId = shown?.kind === "desktop" ? shown.desktopId : null;
  const ref = useRef<HTMLElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);
  // Ohne Inline-Stilobjekt (CSS-Ratchet): die Hebung läuft über eine CSS-Variable.
  const setLift = (px: number) => {
    ref.current?.style.setProperty("--pw-lift", `${px}px`);
    ref.current?.classList.toggle("lifting", px !== 0);
  };
  // Karte nach oben wischen schließt das Fenster — wie in der Android-Übersicht.
  const touchStart = (e: TouchEvent) => {
    if (!onClose) return;
    drag.current = { y: e.touches[0]!.clientY, dy: 0 };
  };
  const touchMove = (e: TouchEvent) => {
    if (!drag.current) return;
    drag.current.dy = Math.min(0, e.touches[0]!.clientY - drag.current.y);
    setLift(drag.current.dy);
  };
  const touchEnd = () => {
    const dy = drag.current?.dy ?? 0;
    drag.current = null;
    if (dy < -90 && onClose) {
      setLift(-600);
      setTimeout(onClose, 160);
    } else setLift(0);
  };
  return (
    <article
      ref={ref}
      class={`pw-card${current ? " current" : ""}${card.call ? " call" : ""}${main ? " main" : ""}`}
      onTouchStart={touchStart}
      onTouchMove={touchMove}
      onTouchEnd={touchEnd}
    >
      <header class="pw-card-head">
        <AppIcon desktopId={desktopId} icon={card.icon} />
        <span class="pw-card-kind">{main ? tApp("windows.main") : card.kind}</span>
        <span class="pw-grow" />
        {onClose && (
          <button type="button" class="pw-card-close" aria-label={tApp("windows.close", { title: card.title })} title={tApp("windows.close", { title: card.title })} onClick={onClose}>
            ×
          </button>
        )}
      </header>
      <button type="button" class="pw-card-body" onClick={onOpen} aria-current={current ? "true" : undefined}>
        <Thumb id={id} />
        <span class="pw-card-title">{card.title}</span>
        {card.state && <span class={`pw-card-state${card.call ? " call" : ""}`}>{card.state}</span>}
        {/* EPIC-P123 T123.7: Hintergrundläufe der Session — Marke mit Herkunft, Name und Laufzeit, beendete Läufe. */}
        {card.side && (
          <span class="pw-card-side">
            <SideMarks side={card.side} />
          </span>
        )}
        {card.line && <span class="pw-card-line">{card.line}</span>}
        <span class="pw-card-glyph" aria-hidden="true">
          <AppIcon desktopId={desktopId} icon={card.icon} />
        </span>
      </button>
    </article>
  );
}

function WindowSwitcher() {
  const { windows } = useWindows();
  const railRef = useRef<HTMLDivElement>(null);
  const close = () => setSwitcherOpen(false);
  useEffect(() => {
    // Die aktuelle Karte steht beim Öffnen in der Mitte.
    railRef.current?.querySelector(".pw-card.current")?.scrollIntoView({ inline: "center", block: "nearest" });
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const open = (id: string | null) => {
    close();
    switchTo(id);
  };
  // Was dich braucht, steht vorn — sonst die Ablage-Reihenfolge.
  const hub = useHubStatus();
  const { state: apps } = useApps();
  const entries = apps.status === "ok" ? apps.entries : [];
  const sorted = [...windows.windows].sort((a, b) => Number(describe(b.hash, hub, entries).call) - Number(describe(a.hash, hub, entries).call));
  return (
    <div class="pw-switcher" role="dialog" aria-modal="true" aria-label={tApp("windows.switcher")} onClick={(e) => e.target === e.currentTarget && close()}>
      <div class="pw-switcher-head">
        <h2>{tApp("windows.switcher")}</h2>
        <span class="pw-badge">{windows.windows.length}</span>
        <span class="pw-grow" />
        {windows.windows.length > 0 && (
          <button type="button" class="pw-ghost" onClick={() => closeAllWindows()}>
            {tApp("windows.close_all")}
          </button>
        )}
        <button type="button" class="pw-ghost" aria-label={t("common.close")} onClick={close}>
          ✕
        </button>
      </div>
      <div class="pw-rail" ref={railRef}>
        <WindowCard id={null} hash={windows.mainHash} main current={windows.active === null} onOpen={() => open(null)} />
        {sorted.map((w) => (
          <WindowCard key={w.id} id={w.id} hash={w.hash} main={false} current={windows.active === w.id} onOpen={() => open(w.id)} onClose={() => closeWindow(w.id)} />
        ))}
      </div>
      <p class="pw-hint">{windows.windows.length === 0 ? tApp("windows.empty") : tApp("windows.hint")}</p>
    </div>
  );
}

/** Gleiten aus der Wischrichtung: ein Attribut am Wurzelelement, kurz gesetzt. Keine Hülle um den
 * Inhalt — Stile und Messungen hängen an `#app > .session-live` bzw. `#app > .app-page`. */
function useSlide(active: string | null, dir: SwitchDir): void {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (dir === "none") return;
    const root = document.documentElement;
    root.removeAttribute("data-pw-dir");
    void root.offsetWidth; // Animation neu starten
    root.setAttribute("data-pw-dir", dir);
    const done = setTimeout(() => root.removeAttribute("data-pw-dir"), 320);
    return () => clearTimeout(done);
  }, [active, dir]);
}

/**
 * Fenster-Steuerung am Handy: folgt der Adresse, hört auf Gesten, lässt den Inhalt gleiten und
 * hält den Wechsler. Am PC/Tablet reicht sie den Inhalt unverändert durch.
 */
export function PhoneWindowStage({ children }: { children: ComponentChildren }) {
  const phone = usePhone();
  const { windows, dir, switcherOpen } = useWindows();
  useEffect(() => (phone ? followAddress() : undefined), [phone]);
  useDockGestures(phone);
  useSlide(phone ? windows.active : null, dir);
  return (
    <>
      {children}
      {phone && switcherOpen && <WindowSwitcher />}
    </>
  );
}
