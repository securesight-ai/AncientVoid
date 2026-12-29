import { useEffect, useState } from "preact/hooks";
import { useAppsFrame } from "../application/frame-context.ts";
import { obsidianUri } from "../domain/obsidian.ts";
import { useAppEntry, useAppWindow, type AppWindowNotice } from "../application/use-apps.ts";
import { t, tApps, type AppsI18nKey } from "../i18n.ts";
import { Button } from "../../../shared/ui/index.ts";
import { StudioPage } from "./StudioPage.tsx";
import { DesktopLaunchPage } from "./DesktopLaunchPage.tsx";
import { OPENS_TEXT, PROBLEM_TEXT } from "./texts.ts";

const LOAD_PROBLEM_TEXT = { invalid: "apps.error_invalid_list", unsupported: "apps.error_unsupported", unavailable: "apps.error_unavailable" } as const;
const WINDOW_NOTICE_TEXT = { focused: "apps.window_focused", blocked: "apps.window_blocked" } as const satisfies Record<AppWindowNotice, AppsI18nKey>;

/**
 * EPIC-P115 T115.3: eine App als Seite (`#/apps/<uuid>`). Erst prüfen, dann rendern: ein Rahmen entsteht
 * nur für ein freigegebenes Ziel, und nichts öffnet von selbst — ein externer Link erst nach dem Klick.
 * „Extern öffnen“ steht außerhalb des Rahmens und ist sofort bedienbar, auch wenn die Seite das
 * Einbetten verweigert (ein Ladeereignis des Rahmens belegt keinen Erfolg).
 *
 * T115.4: „In eigenes Fenster“ gilt nur für Einbettungen. Die Quelle (diese Ansicht) bleibt danach
 * erhalten, bis die Nutzerin entscheidet (AC-P115-1); „Hier weiter“ holt das Fenster zurück und liest
 * danach den gespeicherten Stand neu.
 */
export function AppPage({ appId, onRelease }: { appId: string; onRelease: () => void }) {
  const frame = useAppsFrame();
  const { state, entry } = useAppEntry(appId);
  const own = useAppWindow(appId);
  const [openFailed, setOpenFailed] = useState(false);
  // Ein Starter-Eintrag hat hier keinen Editor (EPIC-P125): er startet, wenn die Seite aufgeht.
  useEffect(() => (entry?.kind === "desktop" ? undefined : frame.claimEditor(appId)), [frame, appId, entry?.kind]);
  if (state.status !== "ok" && entry?.kind !== "studio") {
    return (
      <div class="app-view" data-testid="app-page">
        <p class="push-status warn" role="alert">{tApps(LOAD_PROBLEM_TEXT[state.status])}</p>
      </div>
    );
  }
  if (!entry) {
    return (
      <div class="app-view" data-testid="app-page">
        <p class="push-status warn" role="alert">{tApps("apps.page_removed")}</p>
      </div>
    );
  }
  // EPIC-P125 (AC-P125-6): Der Tipp, der diese Seite öffnet, startet den Eintrag am Rechner des Hubs.
  if (entry.kind === "desktop") return <DesktopLaunchPage entry={entry} />;
  const verdict = entry.kind === "studio" ? { kind: "embed" as const, problem: undefined } : frame.judge(entry);
  const url = entry.kind === "studio" || entry.kind === "obsidian" ? null : entry.url;
  // Eine App auf diesem Gerät (Obsidian): das Ziel ist ein Link, erst der Klick übergibt ihn.
  const device = entry.kind === "obsidian" ? obsidianUri({ vault: entry.vault }) : null;
  // Der externe Weg gilt für jedes gültige Ziel, auch wenn sein Ursprung nicht zum Einbetten freigegeben ist.
  const external = url !== null && !frame.judge({ ...entry, kind: "external", url }).problem;
  const embeddable = verdict.kind === "embed" && !verdict.problem && url !== null;
  return (
    <div class="app-view" data-testid="app-page" data-app-id={entry.id}>
      {verdict.problem && (
        <p class="push-status warn" role="alert">{tApps(PROBLEM_TEXT[verdict.problem])} {tApps("apps.page_fix")}</p>
      )}
      {device && !device.ok && <p class="push-status warn" role="alert">{tApps("apps.error_vault")}</p>}
      <div class="app-view-bar">
        <span class="dim">{entry.kind === "studio" ? entry.name : tApps("apps.opens_as") + ": " + tApps(OPENS_TEXT[verdict.kind])}</span>
        {external && url && (
          <Button variant="primary" onClick={() => setOpenFailed(!frame.openExternal(url))}>{tApps("apps.open_external")}</Button>
        )}
        {(entry.kind === "studio" || embeddable) && !frame.inAppWindow && (
          <Button onClick={own.openWindow}>{t("common.open_in_window")}</Button>
        )}
        {device?.ok && entry.kind === "obsidian" && (
          <a class="ui-button ui-button--primary device-app-link" href={device.uri} data-testid="app-device-link">{tApps("apps.open_obsidian")}</a>
        )}
      </div>
      {device?.ok && entry.kind === "obsidian" && <p class="dim">{tApps("apps.device_hint", { vault: entry.vault })}</p>}
      {own.notice && <p class="push-status warn" role="status" data-testid="app-window-notice">{tApps(WINDOW_NOTICE_TEXT[own.notice])}</p>}
      {openFailed && <p class="push-status warn" role="alert">{tApps("apps.open_failed")}</p>}
      {own.open && !frame.inAppWindow && (
        <div class="app-window-note" role="status" data-testid="app-window-note">
          <p>{tApps("apps.window_opened")}</p>
          <div class="app-view-bar">
            <Button onClick={own.takeBack}>{tApps("apps.window_take_back")}</Button>
            <Button variant="primary" onClick={onRelease}>{tApps("apps.window_take_over")}</Button>
          </div>
        </div>
      )}
      {entry.kind === "studio" && frame.launcher.studio && <StudioPage request={frame.launcher.studio} />}
      {embeddable && url && (
        <iframe key={own.generation} class="app-frame" title={entry.name} src={url} sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" />
      )}
    </div>
  );
}
