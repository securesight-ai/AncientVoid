import { useEffect, useState } from "preact/hooks";
import { Button } from "../../../shared/ui/index.ts";
import { t, tTerminal } from "../i18n.ts";

type Page = typeof import("./TerminalPage.tsx").TerminalPage;

let loading: Promise<Page> | null = null;

/**
 * Lädt den Terminal-Teil einmal je App-Lauf. Ein gescheiterter Versuch wird vergessen, damit der nächste neu fragt.
 * Die App ruft das im Leerlauf nach dem Start (sim/P0036): Ein Tab, der vor einem Hub-Update geöffnet wurde,
 * hat das Terminal dann schon im Speicher, und der Service Worker hält es für offline vor.
 */
export function preloadTerminal(): Promise<Page> {
  loading ??= import("./TerminalPage.tsx").then(
    (module) => module.TerminalPage,
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

/** sim/P0036: nach dem Start im Leerlauf vorladen. Laufende Animationen lassen den Browser nie ganz ruhen, deshalb spätestens nach 3 s. */
export function preloadTerminalWhenIdle(): void {
  const preload = () => void preloadTerminal().catch(() => undefined);
  if (window.requestIdleCallback) window.requestIdleCallback(preload, { timeout: 3000 });
  else window.setTimeout(preload, 2000);
}

const RELOAD_KEY = "ancientvoid.terminal.reloadAt";
/** Innerhalb dieser Frist lädt die Seite nicht noch einmal selbst neu: kein Kreislauf, wenn der Hub wirklich fehlt. */
const RELOAD_GUARD_MS = 60_000;

/**
 * Nach einem Hub-Update fehlt die Datei des alten Builds. Ein Neuladen holt den neuen Einstieg; das geschieht einmal
 * von selbst, wenn das Gerät online ist. Gibt true zurück, wenn neu geladen wird.
 */
function reloadOnce(): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return false; // ohne sessionStorage keine Sperre, also auch kein selbsttätiges Neuladen
  }
  location.reload();
  return true;
}

export function TerminalPage() {
  const [page, setPage] = useState<Page | "failed" | null>(null);
  useEffect(() => {
    let active = true;
    preloadTerminal().then(
      (loaded) => { if (active) setPage(() => loaded); },
      () => { if (active && !reloadOnce()) setPage("failed"); },
    );
    return () => { active = false; };
  }, []);

  if (page === null) return <p role="status">{t("common.loading")}</p>;
  if (page === "failed") return (
    <div role="alert">
      <p>{tTerminal("terminal.load_failed")}</p>
      <Button onClick={() => location.reload()}>{tTerminal("terminal.reload")}</Button>
    </div>
  );
  const Loaded = page;
  return <Loaded />;
}
